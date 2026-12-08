// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wave 8 Co-Op Mechanics + Pantry v2.1.1 Range-206 Streaming + 2-Tab `#room=WAVE8` Chrome CDP Proof
 * When PASSPORT_PANTRY_PACK_MANIFEST + PASSPORT_PANTRY_PACKS_DIR are set (Pantry v2.1.1 packs),
 * verifies real animated Wave 8 heroes & critters stream directly from Range-206 binary packs
 * with `X-Passport-Omi-Collider-Valid: true`. Also runs cleanly with fallback meshes in CI!
 * Captures `docs/images/demo1_wave8_coop_pantry_range206.png` & `docs/images/demo1_multi_room_coop.png`.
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

async function waitForBrowserWs(port, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) {
        const info = await r.json();
        if (info.webSocketDebuggerUrl) return info.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('CDP /json/version timeout');
}

function connectCdp(wsUrl, { jsErrors, failedHttp, packResponses }) {
  return new Promise((resolveConn, rejectConn) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;
    const pending = new Map();

    ws.addEventListener('open', () => {
      const call = (method, params = {}) =>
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
      const evalJs = async (expression) =>
        (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
      resolveConn({ ws, call, evalJs });
    }, { once: true });

    ws.addEventListener('error', rejectConn, { once: true });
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
            packResponses.push({
              url: resp.url,
              source: resp.headers?.['x-passport-glb-source'] || resp.headers?.['X-Passport-Glb-Source'] || null,
              omiValid: resp.headers?.['x-passport-omi-collider-valid'] || resp.headers?.['X-Passport-Omi-Collider-Valid'] || null,
            });
          }
          if (resp.status >= 400 && !/favicon\.ico/i.test(resp.url || '')) {
            failedHttp.push(`${resp.status} ${resp.url}`);
          }
        }
      }
    });
  });
}

async function waitForTabReady(tab, roomUrl) {
  await tab.call('Page.enable');
  await tab.call('Runtime.enable');
  await tab.call('Network.enable');
  await tab.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await tab.call('Page.navigate', { url: roomUrl });
  for (let i = 0; i < 40; i++) {
    if (await tab.evalJs('Boolean(window.__PASSPORT_SANDBOX__)')) break;
    await sleep(120);
  }
}

async function waitForSettled(tabA, tabB) {
  for (let i = 0; i < 80; i++) {
    const [a, b] = await Promise.all([
      tabA.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
      tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
    ]);
    if (a && b && a.pendingOps === 0 && b.pendingOps === 0 && !a.building && !b.building) {
      return [a, b];
    }
    await sleep(100);
  }
  return Promise.all([
    tabA.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
    tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
  ]);
}

async function main() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-w8-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-w8-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });

  const srv = await startPassportServer({
    port: 0,
    baseDir: workDir,
    brain: 'local',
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

  const socketsToClose = [];
  try {
    const jsErrors = [];
    const failedHttp = [];
    const packResponses = [];
    const browserWsUrl = await waitForBrowserWs(cdpPort);
    const browserCdp = await connectCdp(browserWsUrl, { jsErrors, failedHttp, packResponses });
    socketsToClose.push(browserCdp.ws);

    await browserCdp.call('Target.createTarget', { url: 'about:blank' });
    await sleep(250);
    const listResp = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const pages = listResp.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    assert.ok(pages.length >= 2, 'Expected 2 Chrome tabs');

    const tabA = await connectCdp(pages[0].webSocketDebuggerUrl, { jsErrors, failedHttp, packResponses });
    const tabB = await connectCdp(pages[1].webSocketDebuggerUrl, { jsErrors, failedHttp, packResponses });
    socketsToClose.push(tabA.ws, tabB.ws);

    const roomUrl = `${srv.url}#room=WAVE8`;
    await waitForTabReady(tabA, roomUrl);
    await waitForTabReady(tabB, roomUrl);

    let [stA, stB] = [null, null];
    for (let i = 0; i < 40; i++) {
      [stA, stB] = await Promise.all([
        tabA.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
        tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
      ]);
      if (stA?.room?.id === 'WAVE8' && stB?.room?.id === 'WAVE8' && stA.room.members.length === 2 && stB.room.members.length === 2) break;
      await sleep(100);
    }
    assert.equal(stA.room.members.length, 2);
    assert.equal(stB.room.members.length, 2);

    // Execute Wave 8 RFC 6902 live edits showcasing Pantry v2.1.1 critters & heroes in Wave 8 co-op setpieces
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.executeWave8Edit("queue_kitchen_order", { origin: [24, 0, 24] })');
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.executeWave8Edit("place_domino_chain", { origin: [20, 0, 30] })');
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.executeWave8Edit("stack_critter_totem", { origin: [32, 0, 30] })');
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.executeWave8Edit("spawn_parade_line", { origin: [22, 0, 35] })');
    await sleep(600);
    [stA, stB] = await waitForSettled(tabA, tabB);

    const builtZobrist = stA.zobrist;
    assert.notEqual(builtZobrist, '0000000000000000');
    assert.equal(stA.zobrist, stB.zobrist);
    assert.equal(stA.blockCount, stB.blockCount);
    assert.ok(stA.entityCount >= 10, `Expected >=10 Wave 8 entities, got ${stA.entityCount}`);
    assert.ok(stB.room.events.some((e) => e.event === 'wave8_edit'));

    // Bring Tab B to front, adjust camera & wait for Range-206 GLB skinning if packs configured
    await tabB.call('Page.bringToFront');
    await tabB.evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.35, 0.36, 23);');
    await sleep(900);
    stB = await tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()');

    const shotW8 = await tabB.call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_wave8_coop_pantry_range206.png'), Buffer.from(shotW8.data, 'base64'));
    writeFileSync(join(imgDir, 'demo1_multi_room_coop.png'), Buffer.from(shotW8.data, 'base64'));

    // Verify undo & redo sync cleanly across both tabs
    await tabB.evalJs('window.__PASSPORT_SANDBOX__.undoPatch()');
    await sleep(250);
    const [undoA, undoB] = await waitForSettled(tabA, tabB);
    assert.notEqual(undoA.zobrist, builtZobrist);
    assert.equal(undoA.zobrist, undoB.zobrist);

    await tabA.evalJs('window.__PASSPORT_SANDBOX__.redoPatch()');
    await sleep(250);
    const [redoA, redoB] = await waitForSettled(tabA, tabB);
    assert.equal(redoA.zobrist, builtZobrist);
    assert.equal(redoB.zobrist, builtZobrist);

    const health = await (await fetch(`http://127.0.0.1:${srv.port}/api/health`)).json();
    if (health.pantry_packs_enabled) {
      assert.ok(packResponses.length >= 4, `Expected Range-206 pack GLBs streamed, got ${packResponses.length}`);
      assert.ok(packResponses.every((r) => r.source === 'local_pack' || r.source === 'http_range_206' || r.source === 'memory_cache'));
      assert.ok(packResponses.every((r) => r.omiValid === 'true'));
      assert.ok((stB.animatedGlbs || []).length >= 4, `Expected animated Batch 7 GLBs active, got ${(stB.animatedGlbs || []).length}`);
    }

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected HTTP errors: ${failedHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      room: 'WAVE8',
      pantry_packs_enabled: health.pantry_packs_enabled,
      builtZobrist,
      blocks: stB.blockCount,
      entities: stB.entityCount,
      animatedGlbs: (stB.animatedGlbs || []).length,
      packResponsesCount: packResponses.length,
      screenshots: ['docs/images/demo1_wave8_coop_pantry_range206.png', 'docs/images/demo1_multi_room_coop.png'],
    }));
  } finally {
    for (const s of socketsToClose) {
      try { s.close(); } catch {}
    }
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
