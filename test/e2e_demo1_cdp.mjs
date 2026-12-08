// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * End-to-End Headless Chrome CDP Verification for Demo 1 (Voxel & Pantry Sandbox)
 * Proves:
 *   1. Initial empty meadow (0 blocks) -> screenshot 1
 *   2. "Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard"
 *      -> atomic SHA-256 backup -> Doubt Kit PASS -> embodied progressive build -> screenshot 2
 *   3. "Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch"
 *      -> same blueprint_id patched in place -> screenshot 3
 *   4. Undo Agent -> byte-identical restore to pre-agent Zobrist hash -> screenshot 4
 *   5. Negative floating-roof rejection exported to traces/passport_traces.jsonl (wishsmith.passport_trace/1)
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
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
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error('Timed out waiting for Chrome CDP endpoint');
}

async function main() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, 'Chrome/Edge binary not found for E2E CDP verification');

  const workDir = mkdtempSync(join(tmpdir(), 'passport-e2e-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'passport-cdp-profile-'));
  const imgDir = join(ROOT, 'docs', 'images');
  mkdirSync(imgDir, { recursive: true });
  mkdirSync(join(ROOT, 'traces'), { recursive: true });

  const skillsDir = join(workDir, 'skills');
  mkdirSync(skillsDir, { recursive: true });
  const srv = await startPassportServer({ port: 0, baseDir: workDir, skillsDir });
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
          res: (v) => {
            clearTimeout(timer);
            res(v);
          },
          rej: (e) => {
            clearTimeout(timer);
            rej(e);
          },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return r.result?.value;
    };

    const capturePng = async (outPath) => {
      await sleep(250);
      const shot = await cdp('Page.captureScreenshot', { format: 'png' });
      writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    };

    const waitIdle = async (minBlocks = null) => {
      for (let i = 0; i < 80; i++) {
        const st = await evalJs('window.__PASSPORT_SANDBOX__?.getState()');
        if (st && st.pendingOps === 0 && !st.building && (minBlocks === null || st.blockCount >= minBlocks)) {
          return st;
        }
        await sleep(100);
      }
      throw new Error('Timed out waiting for sandbox progressive build');
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: srv.url });

    for (let i = 0; i < 30; i++) {
      const ready = await evalJs('Boolean(window.__PASSPORT_SANDBOX__)');
      if (ready) break;
      await sleep(150);
    }
    await sleep(450);

    // Stage 1: Initial State
    const stInitial = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
    assert.equal(stInitial.blockCount, 0);
    const initialZobrist = stInitial.zobrist;
    await capturePng(join(imgDir, 'demo1_01_initial.png'));

    // Stage 2: Build 2-story wooden mansion + porch + 2 cows + koala in fenced yard
    await evalJs(
      `(() => {
        const inp = document.getElementById('prompt-input');
        inp.value = 'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard';
        document.getElementById('btn-send').click();
      })()`
    );
    const stBuilt = await waitIdle(250);
    assert.ok(stBuilt.blockCount > 250, `Expected >250 blocks, got ${stBuilt.blockCount}`);
    assert.equal(stBuilt.entities.filter((e) => e.asset_id === 'animal_cow').length, 2);
    assert.equal(stBuilt.entities.filter((e) => e.asset_id === 'animal_koala').length, 1);
    assert.ok(stBuilt.entities.every((e) => e.pos[1] === 0 || e.pos[1] === 1));
    const bpId1 = stBuilt.blueprints[0]?.id;
    const maxY1 = stBuilt.blueprints[0]?.bounds?.max?.[1];
    assert.ok(bpId1);
    await capturePng(join(imgDir, 'demo1_02_mansion_built.png'));

    // Stage 3: Live direction edit (taller roof, 2nd-floor balcony facing me, rain frog by porch)
    await evalJs(
      `(() => {
        const inp = document.getElementById('prompt-input');
        inp.value = 'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch';
        document.getElementById('btn-send').click();
      })()`
    );
    await sleep(300);
    const stEdited = await waitIdle(stBuilt.blockCount);
    assert.equal(stEdited.blueprints[0]?.id, bpId1, 'Blueprint ID must stay identical on live patch');
    assert.ok(stEdited.blueprints[0]?.bounds?.max?.[1] > maxY1, 'Roof height must increase');
    assert.equal(stEdited.entities.filter((e) => e.asset_id === 'animal_rain_frog').length, 1, 'Exactly 1 rain frog should spawn by porch');
    assert.equal(stEdited.entityCount, 4);
    await capturePng(join(imgDir, 'demo1_03_live_edited.png'));

    // Stage 3b: World & Blueprint Inspector tab check
    await evalJs(`(() => {
      document.getElementById('btn-skills').click();
      document.getElementById('tab-world').click();
      return document.getElementById('pane-world').style.display;
    })()`);
    let worldDiffText = '';
    for (let i = 0; i < 30; i++) {
      worldDiffText = await evalJs(`document.getElementById('world-diff-box')?.textContent || ''`);
      if (worldDiffText.includes('modified') && !worldDiffText.includes('(+0 /')) break;
      await sleep(100);
    }
    const bpPanelCheck = await evalJs(`(() => ({
      diffText: document.getElementById('world-diff-box')?.textContent || '',
      bpText: document.getElementById('blueprints-list')?.textContent || '',
      patchBtns: document.querySelectorAll('#blueprints-list .bp-actions button').length,
    }))()`);
    assert.ok(bpPanelCheck.diffText.includes('modified'), `Expected non-zero diff in #world-diff-box, got '${bpPanelCheck.diffText}'`);
    assert.ok(bpPanelCheck.bpText.includes(bpId1), `Expected blueprint ${bpId1} listed in #blueprints-list`);
    assert.ok(bpPanelCheck.patchBtns >= 3, `Expected >=3 quick-patch buttons, got ${bpPanelCheck.patchBtns}`);
    await evalJs(`document.getElementById('btn-skills').click()`);

    // Stage 4: Undo Agent -> revert edit, then revert build back to initial pre-agent SHA-256 snapshot
    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(350);
    const stUndo1 = await waitIdle();
    assert.equal(stUndo1.zobrist, stBuilt.zobrist, 'First undo restores Build 1 Zobrist');

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(350);
    const stUndo2 = await waitIdle();
    assert.equal(stUndo2.zobrist, initialZobrist, 'Second undo restores byte-identical initial Zobrist');
    assert.equal(stUndo2.blockCount, 0);
    assert.equal(stUndo2.entityCount, 0);
    await capturePng(join(imgDir, 'demo1_04_rollback.png'));

    // Stage 5: Live Pantry & Forge Quick-Spawner UI -> search red_panda -> click to spawn -> Undo clean
    await evalJs(`(() => {
      document.getElementById('btn-skills').click();
      document.getElementById('tab-pantry').click();
      const pf = document.getElementById('pantry-filter');
      pf.value = 'red_panda';
      pf.dispatchEvent(new Event('input', { bubbles: true }));
      return document.getElementById('pane-pantry').style.display;
    })()`);
    for (let i = 0; i < 30; i++) {
      const hasPanda = await evalJs(`(document.querySelector('#pantry-list .skill-row')?.textContent || '').includes('animal_red_panda')`);
      if (hasPanda) break;
      await sleep(100);
    }
    const clickedPanda = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('#pantry-list .skill-row')];
      const row = rows.find((r) => r.textContent.includes('animal_red_panda'));
      if (!row) return false;
      row.click();
      return true;
    })()`);
    assert.equal(clickedPanda, true, 'Expected clickable animal_red_panda card in Pantry Quick-Spawner');
    let stSpawned = null;
    for (let i = 0; i < 40; i++) {
      const st = await evalJs('window.__PASSPORT_SANDBOX__.getState()');
      if (st && st.entityCount === 1 && !st.building) {
        stSpawned = st;
        break;
      }
      await sleep(100);
    }
    assert.ok(stSpawned && stSpawned.entities?.[0]?.asset_id === 'animal_red_panda', `Expected animal_red_panda spawned, got ${JSON.stringify(stSpawned?.entities)}`);
    assert.equal(stSpawned.entities[0].pos[1], 0);
    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    const stAfterSpawnUndo = await waitIdle();
    assert.equal(stAfterSpawnUndo.entityCount, 0);
    assert.equal(stAfterSpawnUndo.zobrist, initialZobrist);
    await evalJs(`document.getElementById('btn-skills').click()`);

    // Stage 5b: Interactive + Teach Skill Voyager modal -> WS save_skill -> skill_saved broadcast -> Build -> Undo
    await evalJs(`(() => {
      document.getElementById('btn-skills').click();
      document.getElementById('tab-skills').click();
      document.getElementById('btn-toggle-teach').click();
      document.getElementById('teach-name').value = 'build_cdp_obelisk';
      document.getElementById('teach-desc').value = 'CDP live invented obelisk';
      document.getElementById('teach-template').value = 'obelisk';
      document.getElementById('btn-save-skill').click();
    })()`);
    let learnedOk = false;
    for (let i = 0; i < 40; i++) {
      learnedOk = await evalJs(`(document.getElementById('tab-skills')?.textContent || '').includes('51')`);
      if (learnedOk) break;
      await sleep(100);
    }
    assert.equal(learnedOk, true, 'Expected Skills (51) after saving build_cdp_obelisk');
    const builtLearned = await evalJs(`(() => {
      const f = document.getElementById('skill-filter');
      f.value = 'build_cdp_obelisk';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      const row = [...document.querySelectorAll('#skills-list .skill-row')].find((r) => r.textContent.includes('build_cdp_obelisk'));
      if (!row) return false;
      row.click();
      f.value = '';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    assert.equal(builtLearned, true, 'Expected clickable build_cdp_obelisk row in Skills drawer');
    const stLearnedBuilt = await waitIdle(12);
    assert.ok(stLearnedBuilt.blockCount >= 12, `Expected >= 12 blocks from learned obelisk, got ${stLearnedBuilt.blockCount}`);
    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    const stAfterLearnedUndo = await waitIdle();
    assert.equal(stAfterLearnedUndo.blockCount, 0);
    assert.equal(stAfterLearnedUndo.zobrist, initialZobrist);
    await evalJs(`document.getElementById('btn-skills').click()`);

    // Stage 5c: Portable World Snapshot Round-Trip + Named Snapshot UI + Tamper Check
    await evalJs(`window.__PASSPORT_SANDBOX__.sendPrompt('Build a water well 10 blocks ahead')`);
    await sleep(250);
    const stWell = await waitIdle(15);
    assert.ok(stWell.blockCount > 15, `Expected >15 blocks for well, got ${stWell.blockCount}`);

    const exportedSnap = await evalJs(`window.__PASSPORT_SANDBOX__.exportSnapshot({ download: false })`);
    assert.equal(exportedSnap?.ok, true);
    assert.equal(exportedSnap?.schema, 'wishsmith.passport_snapshot/1');
    assert.equal(exportedSnap?.zobrist_hash, stWell.zobrist);

    const savedNamed = await evalJs(`window.__PASSPORT_SANDBOX__.saveNamedSnapshot('cdp_well')`);
    assert.equal(savedNamed?.ok, true);
    assert.equal(savedNamed?.name, 'cdp_well');

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    const stWellUndone = await waitIdle();
    assert.equal(stWellUndone.blockCount, 0);
    assert.equal(stWellUndone.zobrist, initialZobrist);

    const tamperedSnap = structuredClone(exportedSnap);
    tamperedSnap.world.blocks[0][3] = tamperedSnap.world.blocks[0][3] === 1 ? 2 : 1;
    const tamperReject = srv.runtime.importSnapshot(tamperedSnap);
    assert.equal(tamperReject.ok, false);
    assert.equal(tamperReject.code, 'SNAPSHOT_CHECKSUM_MISMATCH');

    const loadedNamed = await evalJs(`window.__PASSPORT_SANDBOX__.loadNamedSnapshot('cdp_well')`);
    assert.equal(loadedNamed?.ok, true);
    const stWellRestored = await waitIdle(stWell.blockCount);
    assert.equal(stWellRestored.blockCount, stWell.blockCount);
    assert.equal(stWellRestored.zobrist, stWell.zobrist);

    await evalJs(`document.getElementById('btn-undo').click()`);
    await sleep(300);
    const stPostSnapUndo = await waitIdle();
    assert.equal(stPostSnapUndo.blockCount, 0);
    assert.equal(stPostSnapUndo.zobrist, initialZobrist);

    // Stage 6: Record one hard-negative BLOCK trace for Session 2 RLVR dataset
    const blocked = srv.runtime.executeRawOps(
      [
        { x: 18, y: 7, z: 18, kind: 4 },
        { x: 19, y: 7, z: 18, kind: 4 },
      ],
      [],
      { label: 'unsafe_floating_roof', userPrompt: 'place a floating cedar roof in midair', modelId: 'negative-test/floating-roof' }
    );
    assert.equal(blocked.ok, false);
    assert.equal(blocked.verdict, 'BLOCK');

    // Optionally update repo traces/passport_traces.jsonl only when explicitly requested
    if (process.env.PASSPORT_WRITE_REPO_TRACES === '1') {
      copyFileSync(srv.runtime.traces.tracePath, join(ROOT, 'traces', 'passport_traces.jsonl'));
    }

    assert.deepEqual(jsErrors, [], `Unexpected JS errors: ${jsErrors.join('; ')}`);
    assert.deepEqual(failedHttp, [], `Unexpected failed HTTP requests: ${failedHttp.join('; ')}`);

    console.log(
      JSON.stringify({
        ok: true,
        initialZobrist,
        builtBlocks: stBuilt.blockCount,
        editedBlocks: stEdited.blockCount,
        maxYBefore: maxY1,
        maxYAfter: stEdited.blueprints[0].bounds.max[1],
        restoredZobrist: stUndo2.zobrist,
        tracesExported: srv.runtime.traces.readTraces().length,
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
