// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Session 2 Forge Batch 1 (20/20 MIT PBR Animals with EXT_texture_webp) E2E Chrome CDP Proof
 * When PASSPORT_FORGE_CATALOG & PASSPORT_FORGE_ROOT are set, verifies that Demo 1:
 *   1. Connects with pantry_glb_enabled: true over WebSocket
 *   2. Spawns a 2-story mansion + porch + fenced yard with real forged MIT animals
 *      (cow, koala, axolotl, red_panda, dragon_baby, rain_frog)
 *   3. Streams all 6 WebP-textured GLBs via /api/pantry-glb/:id (HTTP 200)
 *   4. Uploads all 6 decoded WebP GPU textures (`st.texturedGlbs` contains all 6)
 *   5. Captures docs/images/demo1_forged_mit_animals.png with 0 JS & 0 HTTP errors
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
  const forgeCatalog = process.env.PASSPORT_FORGE_CATALOG;
  const forgeRoot = process.env.PASSPORT_FORGE_ROOT;
  if (!forgeCatalog || !forgeRoot || !existsSync(forgeCatalog) || !existsSync(forgeRoot)) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'PASSPORT_FORGE_CATALOG/ROOT not set' }));
    return;
  }

  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome binary required');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-forge-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-forge-'));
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

    const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
    const evalAsync = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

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

    await evalJs(`(() => {
      const inp = document.getElementById('prompt-input');
      inp.value = 'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows, a koala, an axolotl, a red panda, and a baby dragon in a fenced yard';
      document.getElementById('btn-send').click();
    })()`);

    for (let i = 0; i < 90; i++) {
      const st = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (st && st.pendingOps === 0 && !st.building && st.blockCount >= 300) break;
      await sleep(120);
    }

    await evalJs(`(() => {
      const inp = document.getElementById('prompt-input');
      inp.value = 'Add a rain frog by the porch';
      document.getElementById('btn-send').click();
    })()`);

    const requiredAnimals = [
      'animal_cow',
      'animal_koala',
      'animal_axolotl',
      'animal_red_panda',
      'animal_dragon_baby',
      'animal_rain_frog',
    ];

    let finalState = null;
    for (let i = 0; i < 100; i++) {
      finalState = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      const readySet = new Set(finalState?.texturedGlbs || []);
      if (finalState && finalState.pendingOps === 0 && !finalState.building && requiredAnimals.every((a) => readySet.has(a))) {
        break;
      }
      await sleep(120);
    }

    await evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.48, 0.34, 27);');
    await sleep(450);

    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_forged_mit_animals.png'), Buffer.from(shot.data, 'base64'));

    const texturedSet = new Set(finalState?.texturedGlbs || []);
    for (const animalId of requiredAnimals) {
      assert.ok(texturedSet.has(animalId), `Expected textured WebP GLB ready for ${animalId}, got ${JSON.stringify(finalState?.texturedGlbs)}`);
      assert.ok([...glbOkResponses].some((u) => u.includes(animalId)), `Expected HTTP 200 /api/pantry-glb/${animalId}`);
    }

    // Also prove Quick-Spawner searchPantry + 7th live WebP Forge MIT spawn (animal_capybara)
    const mitCatalogRes = await evalAsync(`window.__PASSPORT_SANDBOX__.searchPantry('', { license: 'MIT', limit: 30 })`);
    assert.ok(mitCatalogRes?.ok && Array.isArray(mitCatalogRes.assets) && mitCatalogRes.assets.length >= 17, `Expected >=17 MIT Forge assets in searchPantry, got ${mitCatalogRes?.assets?.length}`);
    await evalJs(`window.__PASSPORT_SANDBOX__.spawnPantryAsset('animal_capybara')`);
    let postCapyState = null;
    for (let i = 0; i < 80; i++) {
      postCapyState = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (Array.isArray(postCapyState?.texturedGlbs) && postCapyState.texturedGlbs.includes('animal_capybara')) {
        break;
      }
      await sleep(120);
    }
    assert.ok(postCapyState?.texturedGlbs?.includes('animal_capybara'), `Expected 7th live WebP GLB animal_capybara, got ${JSON.stringify(postCapyState?.texturedGlbs)}`);

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected failed HTTP requests: ${failedHttp.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      blockCount: postCapyState.blockCount,
      entityCount: postCapyState.entityCount,
      texturedGlbs: postCapyState.texturedGlbs,
      glbUrlsCount: glbOkResponses.size,
      screenshot: 'docs/images/demo1_forged_mit_animals.png',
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
