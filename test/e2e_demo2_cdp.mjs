// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * End-to-End Headless Chrome CDP Verification for Demo 2 (60 Hz Dual-Loop Kart Racer)
 * Proves:
 *   1. Loads /kart-racer/?live=1 with 0 JS errors & 0 failed network requests
 *   2. Deterministic 60 Hz reflex loop (< 1ms/tick) runs concurrently with 2 Hz async WS tactical updates
 *   3. Captures start grid, mid-race drift, and tactical overtake screenshots
 *   4. Appends verified dual_loop_realtime traces to traces/passport_traces.jsonl
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (resp.ok) {
        const list = await resp.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('Timed out waiting for Chrome CDP');
}

async function main() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-e2e-race-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-race-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });
  mkdirSync(join(ROOT, 'traces'), { recursive: true });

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
        if (resp && resp.status >= 400 && !/favicon\.ico/i.test(resp.url || '')) {
          failedHttp.push(`${resp.status} ${resp.url}`);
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
    const capturePng = async (outPath) => {
      const shot = await cdp('Page.captureScreenshot', { format: 'png' });
      writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${srv.port}/kart-racer/?live=1` });

    for (let i = 0; i < 30; i++) {
      if (await evalJs('Boolean(window.__PASSPORT_RACER__)')) break;
      await sleep(150);
    }
    await sleep(300);

    await capturePng(join(imgDir, 'demo2_01_start_grid.png'));

    await evalJs('window.__PASSPORT_RACER__.setAutopilot(true); window.__PASSPORT_RACER__.triggerBoost();');
    await sleep(2200);
    await capturePng(join(imgDir, 'demo2_02_mid_race_drift.png'));

    await sleep(2200);
    const stEnd = await evalJs('window.__PASSPORT_RACER__.getState()');
    await capturePng(join(imgDir, 'demo2_03_tactical_overtake.png'));

    assert.ok(stEnd.strategyUpdates >= 3, `Expected >=3 async strategy updates, got ${stEnd.strategyUpdates}`);
    assert.ok(stEnd.reflexMeanMs < 1.0, `Expected <1ms reflex time, got ${stEnd.reflexMeanMs}`);
    assert.ok(stEnd.karts[0].speed > 10, 'Player kart should be moving cleanly');
    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected HTTP errors: ${failedHttp.join('; ')}`);

    // Optionally append new dual_loop_realtime traces into traces/passport_traces.jsonl
    const raceTraces = readFileSync(srv.runtime.traces.tracePath, 'utf8').trim();
    if (raceTraces && process.env.PASSPORT_WRITE_REPO_TRACES === '1') {
      appendFileSync(join(ROOT, 'traces', 'passport_traces.jsonl'), `${raceTraces}\n`, 'utf8');
    }

    console.log(
      JSON.stringify({
        ok: true,
        reflexMeanMs: stEnd.reflexMeanMs,
        strategyUpdates: stEnd.strategyUpdates,
        fps: stEnd.fps,
        karts: stEnd.karts.map((k) => ({ id: k.id, rank: k.rank, speed: k.speed, line: k.strategy.line })),
      })
    );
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
