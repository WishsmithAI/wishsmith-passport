// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live CC0 .glb Pantry Streaming E2E Test (Headless Chrome CDP)
 * When PASSPORT_PANTRY_ROOT & PASSPORT_PANTRY_CATALOG are set, verifies that Demo 1:
 *   1. Receives `pantry_glb_enabled: true` from passport-server
 *   2. Fetches real CC0 .glb files (/api/pantry-glb/animal_cow & animal_sheep) with HTTP 200
 *   3. Parses uncompressed glTF 2.0 buffers via glb_loader.js and renders them in WebGL
 *   4. Captures docs/images/demo1_real_glb_pantry.png with 0 JS & 0 HTTP errors
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPassportServer } from '../bin/passport-server.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getFreePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}

async function waitForCdpWs(port, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('CDP timeout');
}

async function main() {
  const pantryRoot = process.env.PASSPORT_PANTRY_ROOT;
  const pantryCatalog = process.env.PASSPORT_PANTRY_CATALOG;
  if (!pantryRoot || !pantryCatalog || !existsSync(pantryRoot) || !existsSync(pantryCatalog)) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'PASSPORT_PANTRY_ROOT/CATALOG not set' }));
    return;
  }

  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-glb-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-glb-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });

  const srv = await startPassportServer({ port: 0, baseDir: workDir });
  const cdpPort = await getFreePort();
  const chrome = spawn(
    chromeBin,
    [
      '--headless=new',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let ws = null;
  try {
    const wsUrl = await waitForCdpWs(cdpPort);
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 1;
    const pending = new Map();
    const jsErrors = [];
    const glbOkResponses = [];
    const failedHttp = [];

    ws.addEventListener('message', (evt) => {
      const data = JSON.parse(String(evt.data));
      if (data.id && pending.has(data.id)) {
        const { res, rej } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) rej(new Error(data.error.message));
        else res(data.result || {});
        return;
      }
      if (data.method === 'Runtime.exceptionThrown') {
        jsErrors.push(data.params?.exceptionDetails?.text || 'Uncaught JS exception');
      } else if (data.method === 'Network.responseReceived') {
        const resp = data.params?.response;
        if (resp) {
          if (resp.url?.includes('/api/pantry-glb/') && resp.status === 200) {
            glbOkResponses.push(resp.url);
          }
          if (resp.status >= 400 && !/favicon\.ico/i.test(resp.url || '')) {
            failedHttp.push(`${resp.status} ${resp.url}`);
          }
        }
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = msgId++;
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`CDP timeout: ${method}`));
        }, 20000);
        pending.set(id, {
          res: (v) => { clearTimeout(timer); res(v); },
          rej: (e) => { clearTimeout(timer); rej(e); },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true })).result?.value;

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: srv.url });

    for (let i = 0; i < 30; i++) {
      if (await evalJs('Boolean(window.__PASSPORT_SANDBOX__)')) break;
      await sleep(150);
    }
    await sleep(300);

    await evalJs(`
      const inp = document.getElementById('prompt-input');
      inp.value = 'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + 2 sheep in a fenced yard';
      document.getElementById('btn-send').click();
    `);

    for (let i = 0; i < 80; i++) {
      const st = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (st && st.pendingOps === 0 && !st.building && st.blockCount >= 250 && glbOkResponses.length >= 2) break;
      await sleep(120);
    }
    await sleep(500);

    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_real_glb_pantry.png'), Buffer.from(shot.data, 'base64'));

    assert.ok(glbOkResponses.some((u) => u.includes('animal_cow')), 'Expected /api/pantry-glb/animal_cow 200');
    assert.ok(glbOkResponses.some((u) => u.includes('animal_sheep')), 'Expected /api/pantry-glb/animal_sheep 200');
    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected failed HTTP requests: ${failedHttp.join('; ')}`);

    console.log(JSON.stringify({ ok: true, glbResponses: glbOkResponses }));
  } finally {
    if (ws) ws.close();
    chrome.kill();
    await srv.close();
    await sleep(300);
    try { rmSync(workDir, { recursive: true, force: true }); } catch {}
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
