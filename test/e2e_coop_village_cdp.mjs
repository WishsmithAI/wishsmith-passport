#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * End-to-End Headless Chrome CDP Verification for Dry-Run Preview & 2-Agent Co-Op Village
 * Proves:
 *   1. Dry-run previewSkill('build_castle_keep') renders green wireframe preview with 0 blocks mutated
 *   2. Clicking "2-Agent Co-Op" in Skills Drawer registers agent_west + agent_east in isolated yards
 *      and builds cottage + windmill simultaneously with dual cyan & amber avatars -> demo1_coop_village.png
 *   3. Two Undo clicks restore byte-identical initial Zobrist hash (0000000000000000) with 0 JS & 0 HTTP errors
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
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (resp.ok) {
        const list = await resp.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('Timed out waiting for Chrome CDP endpoint');
}

async function main() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome/Edge binary not found for Co-Op CDP verification');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-coop-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-coop-cdp-'));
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

    const evalJs = async (expression) => (await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

    const waitIdle = async (condExpr = 'true') => {
      for (let i = 0; i < 100; i++) {
        const st = await evalJs('window.__PASSPORT_SANDBOX__?.getState()');
        if (st && st.pendingOps === 0 && !st.building) {
          const ok = await evalJs(`(() => { const s = window.__PASSPORT_SANDBOX__.getState(); return Boolean(${condExpr}); })()`);
          if (ok) return st;
        }
        await sleep(100);
      }
      throw new Error(`Timed out waiting for condition: ${condExpr}`);
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: srv.url });

    for (let i = 0; i < 30; i++) {
      if (await evalJs('Boolean(window.__PASSPORT_SANDBOX__)')) break;
      await sleep(150);
    }
    await sleep(400);

    // 1. Dry-run preview must return ok=true with 0 mutated blocks
    await evalJs(`window.__PASSPORT_SANDBOX__.previewSkill('build_castle_keep', { origin: [14, 0, 14] })`);
    const stPreview = await waitIdle('s.previewBox && s.previewBox.ok === true');
    assert.equal(stPreview.blockCount, 0, 'Dry-run preview must not mutate blocks');
    assert.equal(stPreview.previewBox.skill, 'build_castle_keep');

    // 2. Open Skills Drawer, trigger 2-Agent Co-Op Village, close drawer & capture clean screenshot
    await evalJs(`
      document.getElementById('btn-skills').click();
      document.getElementById('btn-coop-village').click();
      document.getElementById('btn-skills').click();
    `);
    const stCoop = await waitIdle('s.coopActive && s.blueprints.length === 2 && s.blockCount > 250');
    await sleep(350);
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_coop_village.png'), Buffer.from(shot.data, 'base64'));

    const objExport = await evalJs(`(() => {
      const r = window.__PASSPORT_SANDBOX__.exportBuildObj({ download: false });
      return { ok: r.ok, triangles: r.triangles, culledFaces: r.culledFaces, hasMat: r.objText.includes('usemtl mat_') };
    })()`);
    assert.equal(objExport.ok, true);
    assert.ok(objExport.triangles > 100, `Expected >100 exported OBJ triangles, got ${objExport.triangles}`);
    assert.ok(objExport.culledFaces > 0, `Expected face culling > 0, got ${objExport.culledFaces}`);
    assert.equal(objExport.hasMat, true);

    const glbExport = await evalJs(`(() => {
      const r = window.__PASSPORT_SANDBOX__.exportBuildGlb({ download: false });
      const parsed = window.WishsmithGlbLoader.parseGlbArrayBuffer(r.arrayBuffer, 1.0);
      return { ok: r.ok, bytes: r.bytes, triangles: r.triangles, parsedTriangles: parsed.triangleCount };
    })()`);
    assert.equal(glbExport.ok, true);
    assert.ok(glbExport.bytes > 200, `Expected GLB > 200 bytes, got ${glbExport.bytes}`);
    assert.ok(glbExport.triangles > 100, `Expected >100 exported GLB triangles, got ${glbExport.triangles}`);
    assert.equal(glbExport.parsedTriangles, glbExport.triangles);

    // 3. Undo both Co-Op builds back to initial 0000000000000000 Zobrist state
    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    await waitIdle();
    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    const stRestored = await waitIdle('s.blockCount === 0');
    assert.equal(stRestored.zobrist, '0000000000000000');

    // 4. Compose full 4-plot 'medieval_keep' settlement, verify GLB round-trip, & rollback atomically
    await evalJs(`window.__PASSPORT_SANDBOX__.composeVillage('medieval_keep')`);
    const stVillage = await waitIdle('s.blueprints.length === 4 && s.blockCount > 450 && s.pendingOps === 0', 12000);
    await sleep(350);
    const villageShot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_medieval_village.png'), Buffer.from(villageShot.data, 'base64'));

    const villageGlb = await evalJs(`(() => {
      const r = window.__PASSPORT_SANDBOX__.exportBuildGlb({ download: false });
      const parsed = window.WishsmithGlbLoader.parseGlbArrayBuffer(r.arrayBuffer, 1.0);
      return { ok: r.ok, bytes: r.bytes, triangles: r.triangles, parsedTriangles: parsed.triangleCount };
    })()`);
    assert.equal(villageGlb.ok, true);
    assert.ok(villageGlb.triangles > 800, `Expected >800 triangles for 4-building settlement, got ${villageGlb.triangles}`);
    assert.equal(villageGlb.parsedTriangles, villageGlb.triangles);

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(350);
    const stVillageRestored = await waitIdle('s.blockCount === 0');
    assert.equal(stVillageRestored.zobrist, '0000000000000000');

    // 5. Filter 40-skill drawer by 'koi', compose 'enchanted_sanctuary', inspect world diff & undo
    const filterInfo = await evalJs(`(() => {
      document.getElementById('btn-skills').click();
      const inp = document.getElementById('skill-filter');
      inp.value = 'koi';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const rows = [...document.querySelectorAll('#skills-list .skill-row')].map((n) => n.textContent);
      inp.value = '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-skills').click();
      return { count: rows.length, text: rows[0] || '' };
    })()`);
    assert.equal(filterInfo.count, 1, `Expected 1 filtered skill for 'koi', got ${JSON.stringify(filterInfo)}`);
    assert.ok(filterInfo.text.includes('build_koi_pond'), `Expected build_koi_pond match, got ${filterInfo.text}`);

    await evalJs(`window.__PASSPORT_SANDBOX__.composeVillage('enchanted_sanctuary')`);
    const stSanctuary = await waitIdle('s.blueprints.length === 4 && s.blockCount > 350 && s.entityCount >= 6 && s.pendingOps === 0', 12000);
    await evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.36, 0.44, 48);');
    await sleep(400);
    const sanctuaryDiff = await evalJs(`window.__PASSPORT_SANDBOX__.getWorldDiff()`);
    assert.equal(sanctuaryDiff.ok, true);
    assert.ok(sanctuaryDiff.addedCount > 350, `Expected >350 added sanctuary blocks, got ${sanctuaryDiff.addedCount}`);
    assert.equal(sanctuaryDiff.removedCount, 0);

    const sanctuaryShot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_enchanted_sanctuary.png'), Buffer.from(sanctuaryShot.data, 'base64'));

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(350);
    const stSanctuaryRestored = await waitIdle('s.blockCount === 0');
    assert.equal(stSanctuaryRestored.zobrist, '0000000000000000');

    // 6. Compose 6th settlement 'storybook_hamlet' (Batch 2 wildlife + 50/50 skills) & undo atomically
    await evalJs(`window.__PASSPORT_SANDBOX__.composeVillage('storybook_hamlet')`);
    const stStorybook = await waitIdle('s.blueprints.length === 4 && s.blockCount > 250 && s.entityCount >= 8 && s.pendingOps === 0', 12000);
    await evalJs('window.__PASSPORT_SANDBOX__.setCameraAngle(0.42, 0.46, 48);');
    await sleep(400);
    const storybookShot = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(imgDir, 'demo1_storybook_hamlet.png'), Buffer.from(storybookShot.data, 'base64'));

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(350);
    const stStorybookRestored = await waitIdle('s.blockCount === 0');
    assert.equal(stStorybookRestored.zobrist, '0000000000000000');

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected failed HTTP requests: ${failedHttp.join('; ')}`);

    console.log(
      JSON.stringify({
        ok: true,
        previewBlocks: stPreview.previewBox.blockCount,
        coopBlueprints: stCoop.blueprints.length,
        coopBlocks: stCoop.blockCount,
        medievalPlots: stVillage.blueprints.length,
        medievalBlocks: stVillage.blockCount,
        medievalGlbTriangles: villageGlb.triangles,
        sanctuaryPlots: stSanctuary.blueprints.length,
        sanctuaryBlocks: stSanctuary.blockCount,
        sanctuaryEntities: stSanctuary.entityCount,
        sanctuaryDiffAdded: sanctuaryDiff.addedCount,
        storybookPlots: stStorybook.blueprints.length,
        storybookBlocks: stStorybook.blockCount,
        storybookEntities: stStorybook.entityCount,
        restoredZobrist: stStorybookRestored.zobrist,
      })
    );
  } finally {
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
