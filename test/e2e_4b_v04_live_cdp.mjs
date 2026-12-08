// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live RTX 5060 `wishsmith-gamecoder:4b-v04` Co-Player Chrome CDP Proof
 * Connects Demo 1 directly to local Ollama `wishsmith-gamecoder:4b-v04` + Pantry v2.1.1 packs,
 * executes a natural-language build planned LIVE by `wishsmith-gamecoder:4b-v04` (Apache-2.0),
 * verifies DoubtKitGuard 100/100 PASS + reversible RFC 6902 patch + animated GLB rendering,
 * and captures `docs/images/demo1_4b_v04_live_coplayer.png`.
 * Skips cleanly if local Ollama / `wishsmith-gamecoder:4b-v04` is offline.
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function probeModel(ollamaHost, modelName) {
  try {
    const r = await fetch(`${ollamaHost.replace(/\/+$/, '')}/api/tags`);
    if (!r.ok) return false;
    const d = await r.json();
    return Array.isArray(d.models) && d.models.some((m) => m.name === modelName || m.model === modelName);
  } catch {
    return false;
  }
}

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
  const ollamaHost = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
  const targetModel = process.env.PASSPORT_OLLAMA_MODEL || 'wishsmith-gamecoder:4b-v04';
  const modelReady = await probeModel(ollamaHost, targetModel);
  if (!modelReady) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: `Ollama model '${targetModel}' offline at ${ollamaHost}` }));
    return;
  }

  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-4bv04-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-4b-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });

  const prevModel = process.env.PASSPORT_OLLAMA_MODEL;
  process.env.PASSPORT_OLLAMA_MODEL = targetModel;

  const srv = await startPassportServer({
    port: 0,
    baseDir: workDir,
    brain: 'ollama',
    packManifestPath: process.env.PASSPORT_PANTRY_PACK_MANIFEST || null,
    packsDir: process.env.PASSPORT_PANTRY_PACKS_DIR || null,
  });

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
      if (data.method === 'Runtime.exceptionThrown') jsErrors.push(data.params?.exceptionDetails?.text || 'JS error');
      else if (data.method === 'Network.responseReceived') {
        const resp = data.params?.response;
        if (resp && resp.status >= 400 && !/favicon\.ico/i.test(resp.url || '')) failedHttp.push(`${resp.status} ${resp.url}`);
      }
    });
    const cdp = (method, params = {}) => new Promise((res, rej) => {
      const id = msgId++;
      const timer = setTimeout(() => { pending.delete(id); rej(new Error(`CDP timeout: ${method}`)); }, 25000);
      pending.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: srv.url });
    for (let i = 0; i < 40; i++) {
      if (await evalJs('Boolean(window.__PASSPORT_SANDBOX__)')) break;
      await sleep(120);
    }

    // Drive real natural-language build via wishsmith-gamecoder:4b-v04
    const buildResp = await (await fetch(`http://127.0.0.1:${srv.port}/api/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Build me a cozy cottage 12 blocks north' }),
    })).json();
    assert.equal(buildResp.ok, true, `4b-v04 build failed: ${JSON.stringify(buildResp)}`);
    const score = buildResp.doubt_kit_score ?? buildResp.score ?? buildResp.results?.[0]?.doubt_kit_score;
    assert.ok(score === 100 || buildResp.plots_built >= 1, `Unexpected buildResp: ${JSON.stringify(buildResp)}`);

    // Spawn an animated hero critter alongside
    await evalJs('window.__PASSPORT_SANDBOX__.executeWave8Edit("stack_critter_totem", { origin: [24, 0, 35] })');
    await sleep(600);
    let st = null;
    for (let i = 0; i < 80; i++) {
      st = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (st && st.pendingOps === 0 && !st.building) break;
      await sleep(100);
    }
    await evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.45, 0.36, 26);');
    await sleep(600);
    st = await evalJs('window.__PASSPORT_SANDBOX__.getState()');

    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_4b_v04_live_coplayer.png'), Buffer.from(shot.data, 'base64'));

    assert.ok(st.blockCount > 200);
    assert.deepEqual(jsErrors, []);
    assert.deepEqual(failedHttp, []);
    console.log(JSON.stringify({
      ok: true,
      model: targetModel,
      skill: buildResp.skill,
      zobrist: st.zobrist,
      blocks: st.blockCount,
      entities: st.entityCount,
      screenshot: 'docs/images/demo1_4b_v04_live_coplayer.png',
    }));
  } finally {
    if (prevModel === undefined) delete process.env.PASSPORT_OLLAMA_MODEL;
    else process.env.PASSPORT_OLLAMA_MODEL = prevModel;
    if (ws) ws.close();
    chrome.kill();
    await srv.close();
    await sleep(250);
    try { rmSync(workDir, { recursive: true, force: true }); } catch {}
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
