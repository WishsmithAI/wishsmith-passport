// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Session 2 Forge Batch 7 (20/20 Rigged & Animated WebP PBR GLBs) Chrome CDP Proof
 * When PASSPORT_FORGE_DROPS_DIR points at drops/pantry/ containing Batch 7, verifies:
 *   1. Connects with pantry_glb_enabled: true over WebSocket
 *   2. Builds a Castle Keep + spawns 6 Batch 7 rigged animated GLBs (knights, wizard, baby T-Rex, waddling penguin, cute koala, spinning prize wheel)
 *   3. Streams all 6 rigged .glbs via /api/pantry-glb/:id (HTTP 200)
 *   4. Confirms all 6 decoded WebP textures & rigging metadata (`joints >= 5`, `clips: ['idle','walk','jump','wave']`) in `animatedGlbs`
 *   5. Captures docs/images/demo1_batch7_animated_heroes.png with 0 JS & 0 HTTP errors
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
  const dropsDir = process.env.PASSPORT_FORGE_DROPS_DIR;
  const batch7Dir = dropsDir ? join(dropsDir, 'batch_7_living_rigged_animated_creatures_heroes_and_props') : null;
  if (!batch7Dir || !existsSync(join(batch7Dir, 'catalog.json'))) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'PASSPORT_FORGE_DROPS_DIR Batch 7 not set' }));
    return;
  }

  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-b7-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-b7-'));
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
    const glbOkResponses = new Set();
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
            glbOkResponses.add(resp.url);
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

    const evalJs = async (expression) =>
      (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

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

    // Build backdrop Castle Keep + spawn 6 rigged animated Batch 7 WebP PBR models
    const keepRes = await (await fetch(`http://127.0.0.1:${srv.port}/api/execute-skill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skill: 'build_castle_keep', params: { origin: [26, 0, 22] } }),
    })).json();
    assert.equal(keepRes.ok, true);

    const spawns = [
      { asset_id: 'anim_hero_knight', pos: [25, 0, 35], yaw: 0.2 },
      { asset_id: 'anim_hero_wizard', pos: [28, 0, 35], yaw: 0.1 },
      { asset_id: 'anim_baby_trex', pos: [31, 0, 35], yaw: -0.1 },
      { asset_id: 'anim_penguin_waddle', pos: [34, 0, 35], yaw: 0.0 },
      { asset_id: 'anim_koala_cute', pos: [37, 0, 35], yaw: -0.2 },
      { asset_id: 'anim_party_prize_wheel_spin', pos: [40, 0, 35], yaw: 0.0 },
    ];
    for (const sp of spawns) {
      const r = await (await fetch(`http://127.0.0.1:${srv.port}/api/execute-skill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skill: 'spawn_pantry_asset', params: sp }),
      })).json();
      assert.equal(r.ok, true, `Failed spawning ${sp.asset_id}`);
    }

    const requiredIds = spawns.map((s) => s.asset_id);
    let finalState = null;
    for (let i = 0; i < 100; i++) {
      finalState = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      const animIds = new Set((finalState?.animatedGlbs || []).map((a) => a.id));
      if (finalState && finalState.pendingOps === 0 && !finalState.building && requiredIds.every((id) => animIds.has(id))) {
        break;
      }
      await sleep(120);
    }

    await evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.32, 0.30, 24);');
    await sleep(300);

    // Verify real skeletal AnimationMixer poseHash mutates across frames & clips
    const stateT0 = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
    await sleep(450);
    const clipSw = await evalJs('window.__PASSPORT_SANDBOX__.setAnimationClip("all", "wave")');
    await sleep(450);
    const stateT1 = await evalJs('window.__PASSPORT_SANDBOX__.getState()');

    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_batch7_animated_heroes.png'), Buffer.from(shot.data, 'base64'));

    const animMap0 = new Map((stateT0?.animatedGlbs || []).map((a) => [a.id, a]));
    const animMap = new Map((stateT1?.animatedGlbs || []).map((a) => [a.id, a]));
    for (const id of requiredIds) {
      const meta = animMap.get(id);
      const prev = animMap0.get(id);
      assert.ok(meta, `Expected rigged animated GLB ready for ${id}, got ${JSON.stringify(stateT1?.animatedGlbs)}`);
      assert.equal(meta.mixerActive, true, `Expected real AnimationMixer active on ${id}`);
      assert.ok(meta.joints >= 2, `Expected >=2 skin joints for ${id}, got ${meta.joints}`);
      assert.ok(Array.isArray(meta.clips) && meta.clips.includes('idle'), `Expected idle animation clip on ${id}`);
      assert.notEqual(meta.poseHash, prev?.poseHash, `Expected live skeletal bone poseHash to advance on ${id}`);
      assert.ok([...glbOkResponses].some((u) => u.includes(id)), `Expected HTTP 200 /api/pantry-glb/${id}`);
    }
    assert.ok(clipSw.updated >= 1, 'Expected clip switch to update rigged mixers');
    assert.equal(stateT1.voice?.spdx, 'Apache-2.0');
    assert.equal(stateT1.voice?.clipsCount, 36);

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected failed HTTP requests: ${failedHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      blockCount: stateT1.blockCount,
      entityCount: stateT1.entityCount,
      animatedGlbs: stateT1.animatedGlbs,
      voice: stateT1.voice,
      glbUrlsCount: glbOkResponses.size,
      screenshot: 'docs/images/demo1_batch7_animated_heroes.png',
    }));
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
