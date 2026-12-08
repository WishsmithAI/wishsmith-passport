// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Multi-Tab Live `#room=` Co-Op Chrome CDP E2E Verification
 * Opens two independent browser tabs in the same `#room=COOP88` session:
 *   1. Verifies both tabs auto-join `COOP88` (`room.members.length === 2`)
 *   2. Tab A runs a Voyager build ("Build a cottage 10 blocks ahead") -> both tabs sync identical Zobrist & blockCount
 *   3. Tab A sends `sendRoomEvent('coop_ping', { verb: 'chained_players' })` -> Tab B receives `room_event` + triggers Kokoro audio
 *   4. Tab B triggers RFC 6902 `undoPatch()` -> both tabs revert cleanly to `0000000000000000`
 *   5. Tab A triggers RFC 6902 `redoPatch()` -> both tabs restore the exact build & capture docs/images/demo1_multi_room_coop.png
 *   6. Verifies 0 JS errors and 0 HTTP >= 400 errors across both tabs.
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

function connectCdp(wsUrl, { jsErrors, failedHttp }) {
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
        if (resp && resp.status >= 400 && !/favicon\.ico/i.test(resp.url || '')) {
          failedHttp.push(`${resp.status} ${resp.url}`);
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
  assert.ok(chromeBin, 'Chrome binary required for multi-tab CDP E2E');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-room-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-room-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });

  const srv = await startPassportServer({ port: 0, baseDir: workDir, brain: 'local' });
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
    const browserWsUrl = await waitForBrowserWs(cdpPort);
    const browserCdp = await connectCdp(browserWsUrl, { jsErrors, failedHttp });
    socketsToClose.push(browserCdp.ws);

    await browserCdp.call('Target.createTarget', { url: 'about:blank' });
    await sleep(250);
    const listResp = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const pages = listResp.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    assert.ok(pages.length >= 2, `Expected >=2 Chrome tabs, got ${pages.length}`);

    const tabA = await connectCdp(pages[0].webSocketDebuggerUrl, { jsErrors, failedHttp });
    const tabB = await connectCdp(pages[1].webSocketDebuggerUrl, { jsErrors, failedHttp });
    socketsToClose.push(tabA.ws, tabB.ws);

    const roomUrl = `${srv.url}#room=COOP88`;
    await waitForTabReady(tabA, roomUrl);
    await waitForTabReady(tabB, roomUrl);

    let [stA, stB] = [null, null];
    for (let i = 0; i < 40; i++) {
      [stA, stB] = await Promise.all([
        tabA.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
        tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()'),
      ]);
      if (stA?.room?.id === 'COOP88' && stB?.room?.id === 'COOP88' && stA.room.members.length === 2 && stB.room.members.length === 2) {
        break;
      }
      await sleep(100);
    }
    assert.equal(stA.room.id, 'COOP88');
    assert.equal(stB.room.id, 'COOP88');
    assert.equal(stA.room.members.length, 2, `Expected 2 members in Tab A, got ${JSON.stringify(stA.room)}`);
    assert.equal(stB.room.members.length, 2, `Expected 2 members in Tab B, got ${JSON.stringify(stB.room)}`);

    // 1. Tab A builds -> both Tab A & Tab B sync identical blocks & Zobrist
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.sendPrompt("Build a cottage 10 blocks ahead")');
    await sleep(400);
    [stA, stB] = await waitForSettled(tabA, tabB);
    assert.notEqual(stA.zobrist, '0000000000000000');
    assert.equal(stA.zobrist, stB.zobrist);
    assert.ok(stA.blockCount > 20);
    assert.equal(stA.blockCount, stB.blockCount);
    const builtZobrist = stA.zobrist;
    const builtBlocks = stA.blockCount;

    // 2. Tab A sends Couch-Co-Op verb room_event -> Tab B receives it
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.sendRoomEvent("coop_ping", { verb: "chained_players", note: "Hold tether!" })');
    for (let i = 0; i < 30; i++) {
      stB = await tabB.evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (stB.room?.events?.some((e) => e.event === 'coop_ping')) break;
      await sleep(100);
    }
    const pingEvt = stB.room?.events?.find((e) => e.event === 'coop_ping');
    assert.ok(pingEvt, 'Expected Tab B to receive coop_ping room_event');
    assert.equal(pingEvt.payload.verb, 'chained_players');

    // 3. Tab B triggers RFC 6902 undo -> both tabs revert
    await tabB.evalJs('window.__PASSPORT_SANDBOX__.undoPatch()');
    await sleep(300);
    [stA, stB] = await waitForSettled(tabA, tabB);
    assert.equal(stA.zobrist, '0000000000000000');
    assert.equal(stB.zobrist, '0000000000000000');
    assert.equal(stA.blockCount, 0);
    assert.equal(stB.blockCount, 0);

    // 4. Tab A triggers RFC 6902 redo -> both tabs restore exact build
    await tabA.evalJs('window.__PASSPORT_SANDBOX__.redoPatch()');
    await sleep(300);
    [stA, stB] = await waitForSettled(tabA, tabB);
    assert.equal(stA.zobrist, builtZobrist);
    assert.equal(stB.zobrist, builtZobrist);
    assert.equal(stA.blockCount, builtBlocks);
    assert.equal(stB.blockCount, builtBlocks);

    // Verify Kokoro Apache-2.0 voice trigger fired
    assert.equal(stB.voice?.clipsCount, 36);
    assert.equal(stB.voice?.spdx, 'Apache-2.0');
    assert.ok(stB.voice?.lastClip, 'Expected Kokoro voice clip trigger on room_event');

    // Capture proof screenshot from Tab B
    await tabB.call('Page.bringToFront');
    await sleep(250);
    const shot = await tabB.call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_multi_room_coop.png'), Buffer.from(shot.data, 'base64'));

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected HTTP errors: ${failedHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      room: 'COOP88',
      members: stB.room.members.length,
      builtZobrist,
      builtBlocks,
      tabB_events: stB.room.events.map((e) => e.event),
      voice_last_clip: stB.voice.lastClip,
      screenshot: 'docs/images/demo1_multi_room_coop.png',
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
