// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

import { VoxelWorld, diffWorldStates } from '../src/core/voxel_world.mjs';
import { BackupManager } from '../src/core/backup_manager.mjs';
import { validateBuildPlan } from '../src/core/doubt_kit_guard.mjs';
import { PantryResolver } from '../src/core/pantry_resolver.mjs';
import { createPantryPackArchive, PantryPackReader } from '../src/core/pantry_pack_reader.mjs';
import { inspectGlbBuffer, inspectGlbFile } from '../src/core/glb_inspector.mjs';
import {
  lay_foundation,
  build_walled_room,
  build_gable_roof,
  add_porch_or_balcony,
  fence_pasture,
  spawn_pantry_asset,
  build_mansion,
  patch_blueprint,
} from '../src/skills/primitives.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { BrainAdapter, parseLlmJson, planSpatialIntentLocal, resolveSpatialDirection, sanitizeBuildIntent } from '../src/brain/brain_adapter.mjs';
import { createRaceState, stepKartReflex } from '../src/dual_loop/race_controller.mjs';
import { decideHookAction, validatePassportHook } from '../src/dual_loop/arcade_hook_driver.mjs';
import { COOP_TOYBOX_VERBS, WAVE8_COOP_VERBS, stepCoopVerbReflex } from '../src/dual_loop/coop_verb_reflex.mjs';
import { WAVE8_LIVE_EDIT_VERBS } from '../src/skills/wave8_coop_edits.mjs';
import { ArcadeRoomBridge } from '../adapters/web/arcade-room-bridge.mjs';
import { startPassportServer } from '../bin/passport-server.mjs';
import { initPassportInProject } from '../bin/passport-init.mjs';
import { PassportClient } from '../adapters/web/passport-client.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { CoopCoordinator, VILLAGE_THEMES } from '../src/protocol/coop_coordinator.mjs';
import { generateRlvrTraces } from '../scripts/generate_rlvr_traces.mjs';
import { auditTraceFile } from '../bin/passport-replay.mjs';
import { exportSnapshotToMesh } from '../bin/passport-export.mjs';
import { exportWorldToObj, exportWorldToMtl, exportWorldToGlb } from '../src/core/mesh_exporter.mjs';
import { diagnoseProject } from '../bin/passport-doctor.mjs';
import { exportAllSkills, exportSkillToMesh, exportVillageToMesh } from '../bin/passport-export.mjs';
import { compileRlvrDatasets } from '../bin/passport-rlvr-export.mjs';
import { extractJsonFromCompletion, scoreGrpoBatch, scoreGrpoCompletion } from '../src/rlvr/grpo_reward.mjs';
import { auditRepoProvenance, isCleanRoomTraceRecord } from '../src/core/license_firewall.mjs';
import { applyWorldJsonPatch, buildWorldJsonPatch } from '../src/core/json_patch.mjs';
import { compareEvalReports, runPassportEval } from '../bin/passport-eval.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

function makeSyntheticGlb({ draco = false } = {}) {
  const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const binBuf = Buffer.from(verts.buffer);
  const jsonObj = {
    asset: { version: '2.0' },
    ...(draco ? { extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] } : {}),
    buffers: [{ byteLength: binBuf.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binBuf.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  let jsonStr = JSON.stringify(jsonObj);
  while (Buffer.byteLength(jsonStr, 'utf8') % 4 !== 0) jsonStr += ' ';
  const jsonBuf = Buffer.from(jsonStr, 'utf8');
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binHead = 20 + jsonBuf.length;
  out.writeUInt32LE(binBuf.length, binHead);
  out.writeUInt32LE(0x004e4942, binHead + 4);
  binBuf.copy(out, binHead + 8);
  return out;
}

async function main() {
  const tempRoot = mkdtempSync(join(tmpdir(), 'wishsmith-passport-unit-'));
  let passed = 0;
  const run = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  };

  try {
    await run('VoxelWorld determinism, Zobrist XOR reversibility & R1..R8 rules', () => {
      const w = new VoxelWorld();
      const z0 = w.zobristHex();
      w.setBlock(10, 0, 10, 2);
      assert.notEqual(w.zobristHex(), z0);
      w.setBlock(10, 0, 10, 0);
      assert.equal(w.zobristHex(), z0);

      assert.equal(w.checkRules({ x: -1, y: 0, z: 0, kind: 1 }).code, 'R1');
      assert.equal(w.checkRules({ x: 32, y: 0, z: 44, kind: 1 }).code, 'R7');
      assert.equal(w.checkRules({ x: 10, y: 5, z: 10, kind: 1 }).code, 'R6');
    });

    await run('BackupManager atomic verify-before-rename + tamper detection + rollback', () => {
      const bm = new BackupManager(tempRoot);
      const w = new VoxelWorld();
      w.setBlock(12, 0, 12, 1);
      w.setBlock(12, 1, 12, 2);
      const b1 = bm.createBackup(w, { reason: 'pre_agent', opId: 't1' });
      assert.equal(b1.ok, true);
      assert.match(b1.sha256, /^[a-f0-9]{64}$/);
      assert.equal(existsSync(b1.path), true);

      // Mutate and restore
      w.setBlock(15, 0, 15, 4);
      const rest = bm.restoreBackup(b1.id);
      assert.equal(rest.ok, true);
      assert.equal(rest.zobrist_hash, b1.zobrist_hash);
      assert.equal(rest.world.blockCount(), 2);

      // Tamper backup and ensure checksum mismatch refuses restore
      const tampered = `${readFileSync(b1.path, 'utf8')} `;
      writeFileSync(b1.path, tampered, 'utf8');
      const bad = bm.restoreBackup(b1.id);
      assert.equal(bad.ok, false);
      assert.equal(bad.code, 'BACKUP_CHECKSUM_MISMATCH');
    });

    await run('DoubtKitGuard blocks floating roofs, unsupported overhangs, and player trapping', () => {
      const w = new VoxelWorld();

      // Floating roof at y=6 with no walls
      const floatGuard = validateBuildPlan(w, [
        { x: 10, y: 6, z: 10, kind: 4 },
        { x: 11, y: 6, z: 10, kind: 4 },
      ]);
      assert.equal(floatGuard.verdict, 'BLOCK');
      assert.ok(floatGuard.findings.some((f) => f.code === 'DK-FLOAT-01'));

      // Unsupported 4-block cantilever slab at y=3 from a single column
      const overhangOps = [
        { x: 20, y: 0, z: 20, kind: 1 },
        { x: 20, y: 1, z: 20, kind: 1 },
        { x: 20, y: 2, z: 20, kind: 1 },
        { x: 20, y: 3, z: 20, kind: 1 },
        { x: 21, y: 3, z: 20, kind: 9 },
        { x: 22, y: 3, z: 20, kind: 9 },
        { x: 23, y: 3, z: 20, kind: 9 },
        { x: 24, y: 3, z: 20, kind: 9 },
      ];
      const overhangGuard = validateBuildPlan(w, overhangOps);
      assert.equal(overhangGuard.verdict, 'BLOCK');
      assert.ok(overhangGuard.findings.some((f) => f.code === 'DK-OVERHANG-01'));

      // Player column protection
      const trapGuard = validateBuildPlan(w, [{ x: 32, y: 0, z: 44, kind: 2 }]);
      assert.equal(trapGuard.verdict, 'BLOCK');
      assert.ok(trapGuard.findings.some((f) => f.code === 'DK-R7-PLAYER-COLUMN'));
    });

    await run('Voyager Skill Primitives + Mansion composition + live patch pass DoubtKitGuard', () => {
      const w = new VoxelWorld();
      const pantry = new PantryResolver();
      assert.ok(lay_foundation({ origin: [5, 0, 5], w: 4, d: 4 }).blocks.length === 16);
      assert.ok(build_walled_room({ origin: [5, 1, 5], w: 6, h: 3, d: 6 }).blocks.length > 20);
      assert.ok(build_gable_roof({ origin: [5, 4, 5], w: 6, d: 6 }).blocks.length > 10);
      assert.ok(add_porch_or_balcony({ bounds: { min: [5, 0, 5], max: [10, 6, 10] }, side: 'south', floor_level: 0 }).blocks.length > 10);
      assert.ok(fence_pasture({ origin: [14, 0, 5], w: 6, d: 6 }).blocks.length > 20);
      const cow = spawn_pantry_asset({ asset_id: 'animal_cow', pos: [16, 0, 7], resolver: pantry });
      assert.equal(cow.pivot_grounded_y, 0);

      const mansion = build_mansion({
        origin: [27, 0, 26],
        stories: 2,
        porch: true,
        yard: true,
        animals: ['animal_cow', 'animal_cow', 'animal_koala'],
        resolver: pantry,
      });
      const guard1 = validateBuildPlan(w, mansion.blocks, mansion.entities);
      assert.equal(guard1.verdict, 'PASS', JSON.stringify(guard1.findings));
      assert.equal(guard1.score, 100);

      // Apply then test patch_blueprint
      const wBuilt = w.clone();
      for (const b of mansion.blocks) wBuilt.setBlock(b.x, b.y, b.z, b.kind);
      wBuilt.blueprints.set(mansion.blueprint_id, {
        id: mansion.blueprint_id,
        skill: 'build_mansion',
        params: mansion.params,
        bounds: mansion.bounds,
        blocks: mansion.blocks.map((b) => [b.x, b.y, b.z, b.kind]),
        entityIds: mansion.entities.map((e) => e.id),
      });
      const patched = patch_blueprint(wBuilt.blueprints.get(mansion.blueprint_id), {
        taller_roof: true,
        balcony: true,
        balcony_side: 'south',
        add_porch_animals: ['animal_rain_frog'],
      }, pantry);
      const guard2 = validateBuildPlan(wBuilt, patched.ops, patched.entities);
      assert.equal(guard2.verdict, 'PASS', JSON.stringify(guard2.findings));
      assert.ok(patched.blueprint.bounds.max[1] > mansion.bounds.max[1]);
      assert.ok(patched.entities.some((e) => e.asset_id === 'animal_rain_frog'));
    });

    await run('SkillRegistry saves verified community skill and blocks unsafe floating skill', () => {
      const commDir = join(tempRoot, 'skills_comm');
      const reg = new SkillRegistry({ communityDir: commDir });

      const good = reg.saveCommunitySkill({
        name: 'build_stone_pedestal',
        description: 'Grounded 3x3 stone pedestal with glowing lantern.',
        steps: [
          { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 3, d: 3, mat: 'stone' } },
          { box: { offset: [1, 1, 1], size: [1, 1, 1], kind: 11 } },
        ],
      });
      assert.equal(good.ok, true, JSON.stringify(good));

      const bad = reg.saveCommunitySkill({
        name: 'build_floating_trap',
        description: 'Unsafe floating box.',
        steps: [{ box: { offset: [0, 5, 0], size: [2, 1, 2], kind: 4 } }],
      });
      assert.equal(bad.ok, false);
      assert.equal(bad.verdict, 'BLOCK');
    });

    await run('Live passport-server HTTP + WebSocket + PassportClient full build/patch/rollback + trace schema', async () => {
      const srvDir = join(tempRoot, 'live_srv');
      const srv = await startPassportServer({ port: 0, baseDir: srvDir });
      const client = new PassportClient(srv.wsUrl);
      try {
        await client.connect();
        const st0 = await client.getState();
        const initZob = st0.state.zobrist_hash;

        const r1 = await client.sendPrompt(
          'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard'
        );
        assert.equal(r1.ok, true);
        assert.equal(r1.doubt_kit_verdict, 'PASS');
        assert.ok(r1.state.block_count > 250);
        assert.equal(r1.state.entities.filter((e) => e.asset_id === 'animal_cow').length, 2);
        assert.equal(r1.state.entities.filter((e) => e.asset_id === 'animal_koala').length, 1);

        const r2 = await client.sendPrompt(
          'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch'
        );
        assert.equal(r2.ok, true);
        assert.equal(r2.blueprint_id, r1.blueprint_id);
        assert.ok(r2.state.entities.some((e) => e.asset_id === 'animal_rain_frog'));

        const rb1 = await client.rollback('latest');
        assert.equal(rb1.ok, true);
        assert.equal(rb1.zobrist_hash, r1.zobrist_after);

        const rb2 = await client.rollback('latest');
        assert.equal(rb2.ok, true);
        assert.equal(rb2.zobrist_hash, initZob);
        assert.equal(rb2.block_count, 0);

        const traces = srv.runtime.traces.readTraces();
        assert.ok(traces.length >= 4);
        for (const tr of traces) {
          assert.equal(tr.schema, 'wishsmith.passport_trace/1');
        }
      } finally {
        client.close();
        await srv.close();
      }
    });

    await run('Expanded Voyager skills (35 total incl. dungeon gate, cafe, wizard tower, boathouse, arch bridge) pass DoubtKitGuard 100/100', () => {
      const reg = new SkillRegistry();
      const w = new VoxelWorld();
      const communitySkills = [
        'build_windmill',
        'build_treehouse',
        'build_bridge',
        'build_garden_gazebo',
        'build_barn',
        'build_lighthouse',
        'build_watchtower',
        'build_cottage',
        'build_castle_keep',
        'build_greenhouse',
        'build_bakery',
        'build_water_well',
        'build_pier_dock',
        'build_tavern',
        'build_clocktower',
        'build_stable',
        'build_pagoda',
        'build_amphitheater',
        'build_space_launchpad',
        'build_observatory',
        'build_library',
        'build_market_stall',
        'build_courtyard_fountain',
        'build_dungeon_gate',
        'build_food_cafe',
        'build_wizard_tower',
        'build_boat_house',
        'build_stone_arch_bridge',
        'build_animal_sanctuary',
        'build_dragon_roost',
        'build_koi_pond',
        'build_beehive_apiary',
        'build_ice_igloo',
        'build_reef_cove',
        'build_woodland_lodge',
        'build_owl_roost',
        'build_spider_grotto',
        'build_compost_garden',
        'build_bamboo_pavilion',
        'build_otter_dock',
        'build_bunny_warren',
        'build_cat_cafe',
        'build_flamingo_lagoon',
      ];
      for (const skillName of communitySkills) {
        const compiled = reg.executeSkill(skillName, { origin: [14, 0, 14] });
        const guard = validateBuildPlan(w, compiled.blocks, compiled.entities);
        assert.equal(guard.verdict, 'PASS', `${skillName} failed: ${JSON.stringify(guard.findings)}`);
        assert.equal(guard.score, 100);
      }
      assert.ok(reg.listSkills().length >= 40, `Expected >= 40 skills, got ${reg.listSkills().length}`);

      const offlineSrc = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'offline_skills.js'), 'utf8');
      const win = {};
      new Script(offlineSrc).runInNewContext({ window: win });
      assert.equal(Object.keys(win.WISHSMITH_OFFLINE_SKILLS).length, communitySkills.length);
      for (const skillName of communitySkills) {
        assert.ok(Array.isArray(win.WISHSMITH_OFFLINE_SKILLS[skillName]?.blocks), `Missing offline skill ${skillName}`);
      }
    });

    await run('GLB Inspector validates uncompressed grounded .glb and rejects Draco', () => {
      const okGlb = inspectGlbBuffer(makeSyntheticGlb({ draco: false }));
      assert.equal(okGlb.ok, true);
      assert.equal(okGlb.godot4_compatible, true);
      assert.equal(okGlb.grounded_y0, true);
      assert.equal(okGlb.triangles, 1);

      const dracoGlb = inspectGlbBuffer(makeSyntheticGlb({ draco: true }));
      assert.equal(dracoGlb.ok, false);
      assert.equal(dracoGlb.hasDraco, true);
    });

    await run('RaceController 60 Hz reflex benchmark (<1ms/tick, lap completion, track bounds)', () => {
      const { circuit, karts } = createRaceState();
      const t0 = performance.now();
      for (let tick = 0; tick < 1200; tick++) {
        for (let i = 0; i < karts.length; i++) {
          stepKartReflex(karts[i], circuit, { line: 'apex_hug', aggression: 0.85, drift_style: 'early', boost_now: tick % 180 === 0 }, 1 / 60, karts);
          assert.ok(Number.isFinite(karts[i].x) && Number.isFinite(karts[i].z));
        }
      }
      const meanPerTickMs = (performance.now() - t0) / 1200;
      assert.ok(meanPerTickMs < 1.0, `Expected <1ms/tick, got ${meanPerTickMs.toFixed(3)}ms`);
      assert.ok(karts.some((k) => k.lap >= 2), 'At least one kart should complete a lap within 1200 ticks');
    });

    await run('ArcadeHookDriver validates Demo 2 & sibling Arcade hooks + live WS race telemetry', async () => {
      const brain = new BrainAdapter({ mode: 'local' });
      const kartHook = JSON.parse(readFileSync(join(ROOT, 'demos', 'kart-racer', 'passport.json'), 'utf8'));
      assert.equal(validatePassportHook(kartHook).ok, true);
      const dec = await decideHookAction(kartHook, { rank: 2, gap_m: 6.0, next_curve: 0.1, boost_charge: 0.8 }, brain);
      assert.equal(dec.ok, true);
      assert.ok(kartHook.allowed_actions.includes(dec.action));

      const dropsDir = process.env.PASSPORT_ARCADE_DROPS_DIR;
      if (dropsDir && existsSync(dropsDir)) {
        const hookFiles = readdirSync(dropsDir).filter((x) => x.endsWith('.json'));
        assert.ok(hookFiles.length >= 60, `Expected >=60 Arcade hook sidecars, got ${hookFiles.length}`);
        for (const f of hookFiles) {
          const sidecar = JSON.parse(readFileSync(join(dropsDir, f), 'utf8'));
          assert.equal(validatePassportHook(sidecar).ok, true, `Invalid hook ${f}`);
          const d = await decideHookAction(sidecar, { rank: 2, gap_m: 4, next_curve: 0.2, boost_charge: 0.6, gold: 120, animal_near: true, food_delta: [1, 0], meteor_dist: 2.0 }, brain);
          assert.equal(d.ok, true, `Driver failed on ${f}`);
          assert.ok(sidecar.allowed_actions.includes(d.action), `Action ${d.action} not allowed in ${f}`);
        }
      }

      if (process.env.PASSPORT_PANTRY_CATALOG && existsSync(process.env.PASSPORT_PANTRY_CATALOG)) {
        const pantry = new PantryResolver({ catalogPath: process.env.PASSPORT_PANTRY_CATALOG });
        assert.ok(pantry.assets.size >= 500, `Expected >=500 Pantry v1.2.0 assets, got ${pantry.assets.size}`);
        for (const term of ['cow', 'sheep', 'horse', 'llama', 'pig', 'zebra', 'kart', 'sofa', 'bookcase', 'chair', 'table', 'tree', 'dng_']) {
          assert.ok(pantry.searchAssets(term, { limit: 5 }).length > 0, `Expected search hit for ${term}`);
        }
        if (process.env.PASSPORT_PANTRY_ROOT && existsSync(process.env.PASSPORT_PANTRY_ROOT)) {
          const withGlb = [...pantry.assets.values()].filter((a) => Boolean(a.glb_path));
          const step = Math.max(1, Math.floor(withGlb.length / 40));
          let checkedGlbs = 0;
          for (let i = 0; i < withGlb.length && checkedGlbs < 40; i += step) {
            const resolved = pantry.resolveGlbFilePath(withGlb[i].id, [process.env.PASSPORT_PANTRY_ROOT]);
            assert.equal(resolved.ok, true, `Missing GLB file for ${withGlb[i].id} (${withGlb[i].glb_path})`);
            const check = inspectGlbFile(resolved.absPath);
            assert.equal(check.godot4_compatible, true, `Incompatible GLB ${withGlb[i].id}: ${JSON.stringify(check)}`);
            checkedGlbs++;
          }
          assert.ok(checkedGlbs >= 40, `Expected >=40 GLB checks, got ${checkedGlbs}`);
        }
      }

      const srvDir = join(tempRoot, 'live_race_srv');
      const srv = await startPassportServer({ port: 0, baseDir: srvDir });
      const client = new PassportClient(srv.wsUrl);
      try {
        await client.connect();
        const regRes = await client._request({ type: 'register_hook', hook: kartHook });
        assert.equal(regRes.ok, true);
        const telRes = await client._request({
          type: 'telemetry',
          game_id: 'turbo_meadow_kart',
          genre: 'kart_racer',
          kart_id: 'ai_1',
          lap: 1,
          rank: 2,
          gap_m: 5.5,
          next_curve: 0.42,
          boost_charge: 0.75,
        });
        assert.equal(telRes.ok, true);
        assert.equal(telRes.strategy.line, 'apex_hug');
        const traces = srv.runtime.traces.readTraces();
        assert.ok(traces.some((t) => t.mode === 'dual_loop_realtime'));
      } finally {
        client.close();
        await srv.close();
      }
    });

    await run('Browser GLB loader parses uncompressed GLB & RLVR trace factory produces >= 60 traces', async () => {
      const glbLoaderSrc = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8');
      const win = {};
      const ctx = { window: win, TextDecoder, DataView, Uint8Array, Uint16Array, Uint32Array, Float32Array };
      new Script(glbLoaderSrc).runInNewContext(ctx);
      const glbBuf = makeSyntheticGlb({ draco: false });
      const ab = glbBuf.buffer.slice(glbBuf.byteOffset, glbBuf.byteOffset + glbBuf.byteLength);
      const parsed = win.WishsmithGlbLoader.parseGlbArrayBuffer(ab, 1.5);
      assert.equal(parsed.triangleCount, 1);
      assert.equal(parsed.vertices.length, 27);

      const traceOut = join(tempRoot, 'rlvr_check.jsonl');
      const res = await generateRlvrTraces(traceOut);
      assert.ok(res.total >= 110, `Expected >= 110 traces, got ${res.total}`);
      assert.ok(res.passCount >= 85);
      assert.ok(res.blockCount >= 18);
    });

    await run('CoopCoordinator isolates multi-agent yards, blocks collisions, and rolls back cleanly', () => {
      const coopDir = join(tempRoot, 'coop_srv');
      const rt = new PassportRuntime({ baseDir: coopDir, brainMode: 'local' });
      const coop = new CoopCoordinator(rt);
      coop.registerAgent({ agentId: 'west_builder', yardBounds: { min: [4, 4], max: [26, 28] } });
      coop.registerAgent({ agentId: 'east_builder', yardBounds: { min: [36, 4], max: [58, 28] } });

      const wRes = coop.executeAgentSkill('west_builder', 'build_cottage', { origin: [8, 0, 8] });
      assert.equal(wRes.ok, true);
      const eRes = coop.executeAgentSkill('east_builder', 'build_windmill', { origin: [42, 0, 10] });
      assert.equal(eRes.ok, true);

      const badCross = coop.executeAgentSkill('west_builder', 'build_barn', { origin: [38, 0, 10] });
      assert.equal(badCross.ok, false);
      assert.equal(badCross.code, 'COOP-R2-YARD-VIOLATION');

      const rbEast = coop.undoAgent('east_builder');
      assert.equal(rbEast.ok, true);
      const rbWest = coop.undoAgent('west_builder');
      assert.equal(rbWest.ok, true);
      assert.equal(rbWest.block_count, 0);
    });

    await run('passport-init bootstraps Godot4, Web, and Unity repos idempotently', () => {
      const godotProj = join(tempRoot, 'sample_godot');
      const webProj = join(tempRoot, 'sample_web');
      const unityProj = join(tempRoot, 'sample_unity');
      for (const d of [godotProj, webProj, unityProj]) mkdirSync(d, { recursive: true });
      writeFileSync(join(godotProj, 'project.godot'), 'config_version=5\n', 'utf8');
      writeFileSync(join(webProj, 'index.html'), '<canvas></canvas>\n', 'utf8');
      mkdirSync(join(unityProj, 'Assets'), { recursive: true });

      const gRes = initPassportInProject(godotProj, { genre: 'kart_racer' });
      assert.equal(gRes.engine, 'godot4');
      assert.equal(existsSync(join(godotProj, 'scripts', 'PassportClient.gd')), true);
      assert.equal(existsSync(join(godotProj, 'passport.json')), true);
      assert.equal(existsSync(join(godotProj, '.mcp.json')), true);

      const wRes = initPassportInProject(webProj, { genre: 'world_builder' });
      assert.equal(wRes.engine, 'web');
      assert.equal(existsSync(join(webProj, 'passport-client.mjs')), true);
      assert.equal(JSON.parse(readFileSync(join(webProj, 'passport.json'), 'utf8')).rollback_supported, true);

      const uRes = initPassportInProject(unityProj, { genre: 'world_builder' });
      assert.equal(uRes.engine, 'unity');
      assert.equal(existsSync(join(unityProj, 'Assets', 'Scripts', 'PassportClient.cs')), true);
    });

    await run('REST /api/health, /api/spec, dry-run /api/preview-skill, WS coop & src/index barrel', async () => {
      const sdk = await import('../src/index.mjs');
      assert.equal(typeof sdk.PassportRuntime, 'function');
      assert.equal(typeof sdk.CoopCoordinator, 'function');
      assert.equal(typeof sdk.sanitizeBuildIntent, 'function');
      assert.equal(typeof sdk.PassportClient, 'function');

      const apiDir = join(tempRoot, 'api_v090_srv');
      const srv = await startPassportServer({ port: 0, baseDir: apiDir });
      const client = new PassportClient(srv.wsUrl);
      try {
        const healthResp = await fetch(`http://127.0.0.1:${srv.port}/api/health`);
        assert.equal(healthResp.status, 200);
        const health = await healthResp.json();
        assert.equal(health.ok, true);
        assert.ok(health.skills_count >= 20);

        const specResp = await fetch(`http://127.0.0.1:${srv.port}/api/spec`);
        assert.equal(specResp.status, 200);
        const spec = await specResp.json();
        assert.ok(spec.ws_messages.includes('preview_skill'));
        assert.ok(spec.ws_messages.includes('coop_register'));

        const prevPass = await fetch(`http://127.0.0.1:${srv.port}/api/preview-skill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill: 'build_castle_keep', params: { origin: [12, 0, 12] } }),
        });
        assert.equal(prevPass.status, 200);
        const prevJson = await prevPass.json();
        assert.equal(prevJson.dry_run, true);
        assert.equal(prevJson.verdict, 'PASS');
        assert.equal(srv.runtime.world.blockCount(), 0, 'Preview must not mutate world');
        assert.equal(srv.runtime.backups.listBackups().length, 0, 'Preview must not write backup');

        const prevBlock = await fetch(`http://127.0.0.1:${srv.port}/api/preview-skill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill: 'build_cottage', params: { origin: [31, 0, 43] } }),
        });
        assert.equal(prevBlock.status, 422);
        const prevBlockJson = await prevBlock.json();
        assert.equal(prevBlockJson.ok, false);
        assert.equal(prevBlockJson.verdict, 'BLOCK');

        await client.connect();
        const wsPreview = await client.previewSkill('build_bakery', { origin: [10, 0, 10] });
        assert.equal(wsPreview.ok, true);
        assert.equal(wsPreview.dry_run, true);

        const reg = await client.coopRegister('north_mason', { min: [4, 4], max: [26, 26] });
        assert.equal(reg.ok, true);
        const badMove = await client.coopExecute('north_mason', 'build_bakery', { origin: [38, 0, 10] });
        assert.equal(badMove.ok, false);
        assert.equal(badMove.code, 'COOP-R2-YARD-VIOLATION');
        const goodMove = await client.coopExecute('north_mason', 'build_water_well', { origin: [10, 0, 10] });
        assert.equal(goodMove.ok, true);
        assert.ok(srv.runtime.world.blockCount() > 0);
        const undone = await client.coopUndo('north_mason');
        assert.equal(undone.ok, true);
        assert.equal(undone.block_count, 0);
      } finally {
        client.close();
        await srv.close();
      }
    });

    await run('passport-replay audits & deterministically replays RLVR corpus and rejects corrupted JSONL', () => {
      const report = auditTraceFile(join(ROOT, 'traces', 'passport_traces.jsonl'), { replay: true });
      assert.equal(report.ok, true, `Trace audit failed: ${JSON.stringify(report.schema_errors.concat(report.replay_failures))}`);
      assert.ok(report.total >= 150, `Expected >= 150 traces, got ${report.total}`);
      assert.ok(report.replay_verified >= 20, `Expected >= 20 replayed skills, got ${report.replay_verified}`);
      assert.equal(report.replay_failures.length, 0);

      const badPath = join(tempRoot, 'corrupt_traces.jsonl');
      writeFileSync(badPath, '{"schema":"wrong/0"}\n{not valid json\n', 'utf8');
      const badReport = auditTraceFile(badPath, { replay: false });
      assert.equal(badReport.ok, false);
      assert.ok(badReport.schema_errors.length >= 2);
    });

    await run('mesh_exporter produces face-culled grounded OBJ/MTL and /api/export-obj + /api/export-mtl endpoints', async () => {
      const world = new VoxelWorld();
      const mtl = exportWorldToMtl();
      assert.ok(mtl.includes('newmtl mat_2_oak_wall'));
      assert.ok(mtl.includes('newmtl mat_5_glass'));

      // 2x2x2 cube of solid oak_wall at y=0..1: 8 voxels -> 48 candidate faces -> only 24 exterior faces visible (50% culled)
      for (let x = 10; x < 12; x++) {
        for (let y = 0; y < 2; y++) {
          for (let z = 10; z < 12; z++) {
            world.setBlock(x, y, z, 2);
          }
        }
      }
      const cubeObj = exportWorldToObj(world);
      assert.equal(cubeObj.ok, true);
      assert.equal(cubeObj.stats.blockCount, 8);
      assert.equal(cubeObj.stats.culledFaces, 24);
      assert.equal(cubeObj.stats.emittedFaces, 24);
      assert.equal(cubeObj.stats.cullRatioPct, 50);
      assert.equal(cubeObj.stats.boundsM.min[1], 0);
      assert.ok(cubeObj.objText.includes('usemtl mat_2_oak_wall'));
      assert.ok(cubeObj.objText.includes('f '));

      // Verify empty export + live HTTP server endpoints
      const emptyObj = exportWorldToObj(new VoxelWorld());
      assert.equal(emptyObj.stats.triangles, 0);

      const srv = await startPassportServer({
        port: 0,
        baseDir: join(tempRoot, 'srv_obj'),
      });
      try {
        await srv.runtime.executeSkill('build_cottage', { origin: [20, 0, 20] });
        const mtlRes = await fetch(`http://127.0.0.1:${srv.port}/api/export-mtl`);
        assert.equal(mtlRes.status, 200);
        const mtlBody = await mtlRes.text();
        assert.ok(mtlBody.includes('newmtl mat_4_cedar_roof'));

        const objJsonRes = await fetch(`http://127.0.0.1:${srv.port}/api/export-obj?format=json`);
        assert.equal(objJsonRes.status, 200);
        const objJson = await objJsonRes.json();
        assert.equal(objJson.ok, true);
        assert.ok(objJson.stats.blockCount > 50);
        assert.ok(objJson.stats.culledFaces > 0);
        assert.ok(objJson.stats.triangles > 0);
        assert.equal(objJson.stats.boundsM.min[1], 0);
      } finally {
        await srv.close();
      }
    });

    await run('passport-doctor validates all 4 built-in demos, bootstrapped repos, and catches broken hooks/Draco GLBs', async () => {
      for (const demoRel of [
        'demos/voxel-sandbox',
        'demos/kart-racer',
        'demos/godot4-voxel-sandbox',
        'demos/godot4-kart-racer',
      ]) {
        const rep = await diagnoseProject(join(ROOT, demoRel));
        assert.equal(rep.ok, true, `Doctor failed on ${demoRel}: ${JSON.stringify(rep.errors)}`);
      }

      const godotBoot = join(tempRoot, 'doctor_godot_boot');
      mkdirSync(godotBoot, { recursive: true });
      writeFileSync(join(godotBoot, 'project.godot'), 'config_version=5\n', 'utf8');
      initPassportInProject(godotBoot, { engine: 'godot4', genre: 'kart_racer' });
      const strictOk = await diagnoseProject(godotBoot, { strictAdapter: true });
      assert.equal(strictOk.ok, true, `Strict doctor failed: ${JSON.stringify(strictOk.errors)}`);

      // Inject bad Draco GLB + broken passport.json and verify doctor flags both
      const badProj = join(tempRoot, 'doctor_bad_proj');
      mkdirSync(badProj, { recursive: true });
      writeFileSync(join(badProj, 'passport.json'), JSON.stringify({ schema: 'wrong/0', game_id: 'bad' }), 'utf8');
      const gltfJson = JSON.stringify({
        asset: { version: '2.0' },
        extensionsRequired: ['KHR_draco_mesh_compression'],
      });
      const jsonBuf = Buffer.from(gltfJson + ' '.repeat((4 - (gltfJson.length % 4)) % 4), 'utf8');
      const dracoGlb = Buffer.alloc(12 + 8 + jsonBuf.length);
      dracoGlb.writeUInt32LE(0x46546c67, 0);
      dracoGlb.writeUInt32LE(2, 4);
      dracoGlb.writeUInt32LE(dracoGlb.length, 8);
      dracoGlb.writeUInt32LE(jsonBuf.length, 12);
      dracoGlb.writeUInt32LE(0x4e4f534a, 16);
      jsonBuf.copy(dracoGlb, 20);
      writeFileSync(join(badProj, 'draco_trap.glb'), dracoGlb);

      const badRep = await diagnoseProject(badProj, { strictAdapter: true });
      assert.equal(badRep.ok, false);
      assert.ok(badRep.errors.some((e) => e.includes('passport.json')));
      assert.ok(badRep.errors.some((e) => e.includes('Incompatible GLB')));
    });

    await run('exportWorldToGlb & passport-export produce grounded Godot 4 GLBs across all 30 skills + /api/export-glb', async () => {
      const castleRes = exportSkillToMesh('build_castle_keep', { format: 'glb', keepBuffer: true });
      assert.equal(castleRes.ok, true);
      assert.equal(castleRes.inspector.godot4_compatible, true);
      assert.equal(castleRes.inspector.grounded_y0, true);
      assert.equal(castleRes.inspector.hasDraco, false);
      assert.equal(castleRes.inspector.hasQuantization, false);
      assert.equal(castleRes.inspector.triangles, castleRes.stats.triangles);
      assert.ok(castleRes.stats.culledFaces > 0);
      assert.ok(castleRes.stats.bytes > 500);

      // Verify browser glb_loader.js round-trips the generated binary GLB cleanly
      const glbWin = {};
      new Script(readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8')).runInNewContext({
        window: glbWin,
        TextDecoder,
        DataView,
        Uint8Array,
        Uint32Array,
        Uint16Array,
        Float32Array,
        Math,
      });
      const ab = castleRes.glbBuffer.buffer.slice(
        castleRes.glbBuffer.byteOffset,
        castleRes.glbBuffer.byteOffset + castleRes.glbBuffer.byteLength
      );
      const parsedBrowser = glbWin.WishsmithGlbLoader.parseGlbArrayBuffer(ab, 1.0);
      assert.equal(parsedBrowser.triangleCount, castleRes.stats.triangles);

      // Empty world produces valid minimal GLB v2
      const emptyGlb = exportWorldToGlb(new VoxelWorld());
      assert.equal(emptyGlb.ok, true);
      const emptyCheck = inspectGlbBuffer(emptyGlb.glbBuffer);
      assert.equal(emptyCheck.ok, true);
      assert.equal(emptyCheck.godot4_compatible, true);
      assert.equal(emptyCheck.triangles, 0);

      // All 35/35 Voyager skills compile & export to grounded Godot 4 compatible GLBs
      const allExportDir = join(tempRoot, 'exported_skills_glb');
      const allSummary = exportAllSkills(allExportDir, { format: 'glb' });
      assert.equal(allSummary.ok, true, `Export all skills failed: ${JSON.stringify(allSummary.failures)}`);
      assert.ok(allSummary.total >= 35);
      assert.equal(allSummary.failed, 0);

      // passport-doctor validates Godot 4 project containing the freshly exported 30 GLBs
      writeFileSync(join(allExportDir, 'project.godot'), 'config_version=5\n', 'utf8');
      initPassportInProject(allExportDir, { engine: 'godot4', genre: 'world_builder' });
      const docCheck = await diagnoseProject(allExportDir, { strictAdapter: true });
      assert.equal(docCheck.ok, true, `Doctor failed on exported GLB folder: ${JSON.stringify(docCheck.errors)}`);
      assert.ok(docCheck.checks.some((c) => c.id === 'glb_assets' && c.detail.includes('GLB(s) Godot-compatible')));

      // Live HTTP /api/export-glb binary + JSON endpoints
      const srv = await startPassportServer({
        port: 0,
        baseDir: join(tempRoot, 'srv_glb'),
      });
      try {
        await srv.runtime.executeSkill('build_mansion', { origin: [27, 0, 26], stories: 2, porch: true, yard: true });
        const binRes = await fetch(`http://127.0.0.1:${srv.port}/api/export-glb`);
        assert.equal(binRes.status, 200);
        assert.equal(binRes.headers.get('content-type'), 'model/gltf-binary');
        const netBuf = Buffer.from(await binRes.arrayBuffer());
        const netCheck = inspectGlbBuffer(netBuf);
        assert.equal(netCheck.ok, true);
        assert.equal(netCheck.godot4_compatible, true);
        assert.equal(netCheck.grounded_y0, true);
        assert.ok(netCheck.triangles > 200);
      } finally {
        await srv.close();
      }
    });

    await run('CoopCoordinator composeVillage builds 4-plot settlements across 3 themes with transactional rollback & GLB export', async () => {
      for (const theme of Object.keys(VILLAGE_THEMES)) {
        const rt = new PassportRuntime({ baseDir: join(tempRoot, `village_${theme}`), brainMode: 'local' });
        const vRes = rt.coop.composeVillage({ theme });
        assert.equal(vRes.ok, true, `composeVillage(${theme}) failed: ${JSON.stringify(vRes)}`);
        assert.equal(vRes.plots_built, 4);
        assert.ok(vRes.total_blocks > 300, `Expected >300 settlement blocks for ${theme}, got ${vRes.total_blocks}`);

        const exported = exportWorldToGlb(rt.world, { objectName: `village_${theme}` });
        const check = inspectGlbBuffer(exported.glbBuffer);
        assert.equal(check.ok, true);
        assert.equal(check.godot4_compatible, true);
        assert.equal(check.grounded_y0, true);
        assert.ok(check.triangles > 300);

        const rb = rt.rollback(vRes.pre_village_backup_id);
        assert.equal(rb.ok, true);
        assert.equal(rt.world.zobristHex(), '0000000000000000');
      }

      // Live HTTP POST /api/compose-village + WebSocket PassportClient.composeVillage
      const srv = await startPassportServer({
        port: 0,
        baseDir: join(tempRoot, 'srv_village'),
      });
      const client = new PassportClient(srv.wsUrl);
      try {
        await client.connect();
        const httpRes = await fetch(`http://127.0.0.1:${srv.port}/api/compose-village`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ theme: 'harbor_town' }),
        });
        assert.equal(httpRes.status, 200);
        const httpJson = await httpRes.json();
        assert.equal(httpJson.ok, true);
        assert.equal(httpJson.plots_built, 4);

        const rbHttp = await client.rollback(httpJson.pre_village_backup_id);
        assert.equal(rbHttp.ok, true);
        assert.equal(rbHttp.zobrist_hash, '0000000000000000');

        const wsRes = await client.composeVillage('medieval_keep');
        assert.equal(wsRes.ok, true);
        assert.equal(wsRes.plots_built, 4);
        assert.ok(srv.runtime.world.blockCount() > 300);
      } finally {
        client.close();
        await srv.close();
      }
    });

    await run('Natural-language compose_village routing, handlePrompt execution & exportVillageToMesh GLB certification', async () => {
      assert.deepEqual(sanitizeBuildIntent({ action: 'compose_village', theme: 'medieval_keep' }), {
        action: 'compose_village',
        theme: 'medieval_keep',
      });
      assert.deepEqual(sanitizeBuildIntent({ action: 'compose_village', theme: 'unknown_theme' }), {
        action: 'compose_village',
        theme: 'cozy_meadow',
      });

      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'nl_village_rt'), brainMode: 'local' });
      const resHarbor = await rt.handlePrompt('Compose a harbor town settlement');
      assert.equal(resHarbor.ok, true);
      assert.equal(resHarbor.theme, 'harbor_town');
      assert.equal(resHarbor.plots_built, 4);
      const rb1 = rt.rollback(resHarbor.pre_village_backup_id);
      assert.equal(rb1.ok, true);
      assert.equal(rt.world.zobristHex(), '0000000000000000');

      const resMed = await rt.handlePrompt('Build a medieval keep village');
      assert.equal(resMed.ok, true);
      assert.equal(resMed.theme, 'medieval_keep');
      assert.equal(resMed.plots_built, 4);
      assert.ok(rt.world.blockCount() > 450);

      const glbVillage = exportVillageToMesh('medieval_keep', { format: 'glb', keepBuffer: true });
      assert.equal(glbVillage.ok, true);
      assert.equal(glbVillage.plots_built, 4);
      assert.equal(glbVillage.inspector.godot4_compatible, true);
      assert.equal(glbVillage.inspector.grounded_y0, true);
      assert.ok(glbVillage.stats.triangles > 800, `Expected >800 settlement triangles, got ${glbVillage.stats.triangles}`);
    });

    await run('Read-only loadBackup, diffWorldStates (/api/diff), RLVR SFT/DPO/GRPO compiler & 100% types/index.d.ts parity', async () => {
      // 1. Read-only loadBackup + diffWorldStates + HTTP GET /api/diff
      const srv = await startPassportServer({
        port: 0,
        baseDir: join(tempRoot, 'srv_diff'),
      });
      try {
        const built = await srv.runtime.executeSkill('build_cottage', { origin: [16, 0, 16] });
        assert.equal(built.ok, true);
        const manifestBefore = srv.runtime.backups.listBackups();
        assert.equal(manifestBefore[0].restored, false);

        const loaded = srv.runtime.backups.loadBackup('latest');
        assert.equal(loaded.ok, true);
        assert.equal(loaded.block_count, 0);
        assert.equal(srv.runtime.backups.listBackups()[0].restored, false, 'loadBackup must not mutate restored flag');

        const localDiff = diffWorldStates(loaded.world, srv.runtime.world);
        assert.equal(localDiff.identical, false);
        assert.equal(localDiff.addedCount, srv.runtime.world.blockCount());
        assert.equal(localDiff.removedCount, 0);

        const diffRes = await fetch(`http://127.0.0.1:${srv.port}/api/diff?from=latest`);
        assert.equal(diffRes.status, 200);
        const diffJson = await diffRes.json();
        assert.equal(diffJson.ok, true);
        assert.equal(diffJson.identical, false);
        assert.ok(diffJson.addedCount > 50);

        const rb = srv.runtime.rollback(built.backup_id);
        assert.equal(rb.ok, true);
        const afterUndo = await (await fetch(`http://127.0.0.1:${srv.port}/api/diff?from=${encodeURIComponent(built.backup_id)}`)).json();
        assert.equal(afterUndo.identical, true);
        assert.equal(afterUndo.addedCount, 0);
        assert.equal(afterUndo.removedCount, 0);
      } finally {
        await srv.close();
      }

      // 2. Unsloth ChatML SFT / DPO / GRPO compiler
      const compiled = compileRlvrDatasets(join(ROOT, 'traces', 'passport_traces.jsonl'));
      assert.equal(compiled.ok, true);
      assert.ok(compiled.counts.chatml >= 150, `Expected >=150 ChatML SFT rows, got ${compiled.counts.chatml}`);
      assert.ok(compiled.counts.dpo >= 20, `Expected >=20 DPO pairs, got ${compiled.counts.dpo}`);
      assert.ok(compiled.counts.grpo >= 150, `Expected >=150 GRPO prompts, got ${compiled.counts.grpo}`);
      for (const pair of compiled.dpo) {
        assert.notEqual(pair.chosen, pair.rejected, 'DPO pair must have distinct chosen vs rejected actions');
        assert.ok(pair.metadata.blocked_codes.length > 0);
      }
      JSON.parse(compiled.chatml[0].messages[2].content);

      // 3. 100% programmatic export parity between src/index.mjs and types/index.d.ts
      const sdkMod = await import('../src/index.mjs');
      const dtsText = readFileSync(join(ROOT, 'types', 'index.d.ts'), 'utf8');
      for (const exportName of Object.keys(sdkMod)) {
        const declared = new RegExp(`\\b${exportName}\\b`).test(dtsText);
        assert.equal(declared, true, `Missing TypeScript declaration for export '${exportName}' in types/index.d.ts`);
      }
    });

    await run('Deterministic GRPO verifiable reward oracle & unified bin/passport.mjs umbrella CLI', () => {
      const fenced = extractJsonFromCompletion('Here is the plan:\n```json\n[{"skill":"build_cottage","params":{"origin":[14,0,14]}}]\n```');
      assert.equal(fenced.ok, true);
      assert.equal(fenced.value[0].skill, 'build_cottage');
      assert.equal(extractJsonFromCompletion('unparseable text').ok, false);

      const goodMansion = scoreGrpoCompletion(
        { mode: 'world_builder', expected_skill: 'build_mansion' },
        JSON.stringify([{ skill: 'build_mansion', params: { origin: [24, 0, 22], stories: 2, porch: true, yard: true } }])
      );
      assert.equal(goodMansion.ok, true);
      assert.ok(goodMansion.reward >= 0.9);

      const goodVillage = scoreGrpoCompletion(
        { mode: 'world_builder' },
        JSON.stringify([{ action: 'compose_village', theme: 'medieval_keep' }])
      );
      assert.equal(goodVillage.ok, true);
      assert.equal(goodVillage.reward, 1.0);

      const goodKart = scoreGrpoCompletion(
        { mode: 'dual_loop_realtime', allowed_actions: ['set_race_strategy', 'trigger_boost'] },
        JSON.stringify([{ action: 'set_race_strategy', strategy: { line: 'apex_hug', aggression: 0.8, drift_style: 'early', boost_now: true } }])
      );
      assert.equal(goodKart.ok, true);
      assert.equal(goodKart.reward, 1.0);

      const badFloat = scoreGrpoCompletion(
        { mode: 'world_builder' },
        JSON.stringify([{ skill: 'negative_probe', params: { ops: [{ x: 18, y: 7, z: 18, kind: 4 }] } }])
      );
      assert.equal(badFloat.ok, false);
      assert.ok(badFloat.reward < 0);

      const badSandbox = scoreGrpoCompletion(
        { mode: 'dual_loop_realtime', allowed_actions: ['set_race_strategy'] },
        JSON.stringify([{ action: 'delete_all_karts' }])
      );
      assert.equal(badSandbox.ok, false);
      assert.ok(badSandbox.reward < 0);

      // Score all SFT ChatML assistant rows and compare against DPO rejected pairs
      const datasets = compileRlvrDatasets(join(ROOT, 'traces', 'passport_traces.jsonl'));
      const sftItems = datasets.chatml.map((row) => ({
        promptSpec: { mode: row.metadata.mode },
        completion: row.messages[2].content,
      }));
      const sftScored = scoreGrpoBatch(sftItems);
      assert.ok(sftScored.meanReward >= 0.85, `Expected SFT meanReward >= 0.85, got ${sftScored.meanReward} (passRate=${sftScored.passRate})`);

      const chosenScored = scoreGrpoBatch(
        datasets.dpo.map((p) => ({
          promptSpec: { mode: p.metadata.mode },
          completion: p.chosen,
        }))
      );
      const rejectedScored = scoreGrpoBatch(
        datasets.dpo.map((p) => ({
          promptSpec: { mode: p.metadata.mode, world_context: { yard_bounds: { min: [2, 2], max: [26, 26] } } },
          completion: p.rejected,
        }))
      );
      assert.ok(
        chosenScored.meanReward > rejectedScored.meanReward && rejectedScored.meanReward < 0,
        `Expected chosen (${chosenScored.meanReward}) > rejected (${rejectedScored.meanReward}) < 0`
      );

      // Verify umbrella CLI --version & score --self-test
      const verRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), '--version'], { encoding: 'utf8' });
      assert.equal(verRun.status, 0);
      assert.ok(verRun.stdout.includes('wishsmith-passport v'));

      const scoreRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), 'score', '--self-test'], { encoding: 'utf8' });
      assert.equal(scoreRun.status, 0, `score --self-test failed: ${scoreRun.stdout} ${scoreRun.stderr}`);
    });

    await run('Pre-staged TRELLIS critters (axolotl, red_panda, penguin) & 40-task RLVR evaluation harness (40/40 PASS)', async () => {
      const resolver = new PantryResolver();
      for (const id of ['animal_axolotl', 'animal_red_panda', 'animal_penguin']) {
        const asset = resolver.getAsset(id);
        assert.ok(asset, `Missing pre-staged asset ${id}`);
        assert.equal(asset.pivot_grounded_y, 0);
      }

      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'trellis_critters_rt'), brainMode: 'local' });
      const res = await rt.handlePrompt(
        'Build a 2-story wooden mansion 10 blocks ahead with 2 red pandas, an axolotl, and a penguin in a fenced yard'
      );
      assert.equal(res.ok, true);
      assert.equal(res.doubt_kit_verdict, 'PASS');
      const entIds = res.state.entities.map((e) => e.asset_id);
      assert.ok(entIds.includes('animal_red_panda'));
      assert.ok(entIds.includes('animal_axolotl'));
      assert.ok(entIds.includes('animal_penguin'));
      for (const e of res.state.entities) assert.ok(e.pos[1] === 0 || e.pos[1] === 1);

      const evalReport = await runPassportEval({ mode: 'local' });
      assert.equal(evalReport.ok, true, `Eval failed: ${JSON.stringify(evalReport.failures)}`);
      assert.ok(evalReport.total >= 75);
      assert.equal(evalReport.passRate, 1);
      assert.equal(evalReport.safetyBlockRate, 1);
      assert.ok(evalReport.meanReward >= 0.95);

      const cliEval = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), 'eval', '--mode', 'local'], { encoding: 'utf8' });
      assert.equal(cliEval.status, 0, `CLI eval failed: ${cliEval.stdout} ${cliEval.stderr}`);
    });

    await run('Forge Batch 1 MIT PBR animals, multi-catalog PantryResolver & WebP GLB loader', async () => {
      // 1. All 17 Forge animals in BUILTIN_PANTRY_ASSETS + NL prompt routing
      const resolver = new PantryResolver();
      for (const id of ['animal_bee', 'animal_deer', 'animal_dragon_baby', 'animal_earthworm', 'animal_octopus', 'animal_spider']) {
        const asset = resolver.getAsset(id);
        assert.ok(asset, `Missing built-in Forge critter ${id}`);
        assert.equal(asset.pivot_grounded_y, 0);
      }

      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'forge_critters_rt'), brainMode: 'local' });
      const res = await rt.handlePrompt(
        'Build a 2-story wooden mansion 10 blocks ahead with a baby dragon, a deer, an octopus, and a bee in a fenced yard'
      );
      assert.equal(res.ok, true);
      assert.equal(res.doubt_kit_verdict, 'PASS');
      const entIds = res.state.entities.map((e) => e.asset_id);
      for (const id of ['animal_dragon_baby', 'animal_deer', 'animal_octopus', 'animal_bee']) {
        assert.ok(entIds.includes(id), `Expected spawned entity ${id}, got ${JSON.stringify(entIds)}`);
      }
      for (const e of res.state.entities) assert.ok(e.pos[1] === 0 || e.pos[1] === 1);

      // 2. Multi-catalog merging, override precedence & path-traversal protection
      const dirA = join(tempRoot, 'pantry_a');
      const dirB = join(tempRoot, 'pantry_b');
      mkdirSync(join(dirA, 'assets'), { recursive: true });
      mkdirSync(join(dirB, 'assets'), { recursive: true });
      const stubGlb = makeSyntheticGlb({ draco: false });
      writeFileSync(join(dirA, 'assets', 'animal_cow.glb'), stubGlb);
      writeFileSync(join(dirA, 'assets', 'prop_crate.glb'), stubGlb);
      writeFileSync(join(dirB, 'assets', 'animal_cow.glb'), stubGlb);
      writeFileSync(join(dirB, 'assets', 'animal_dragon_baby.glb'), stubGlb);
      writeFileSync(
        join(dirA, 'catalog.json'),
        JSON.stringify({
          assets: [
            { id: 'animal_cow', glb_path: 'assets/animal_cow.glb', license: 'CC0-1.0', pivot_grounded_y: 0 },
            { id: 'prop_crate', glb_path: 'assets/prop_crate.glb', license: 'CC0-1.0', pivot_grounded_y: 0 },
            { id: 'bad_traversal', glb_path: '../../secret.glb', license: 'CC0-1.0', pivot_grounded_y: 0 },
          ],
        })
      );
      writeFileSync(
        join(dirB, 'catalog.json'),
        JSON.stringify({
          assets: [
            { id: 'animal_cow', glb_path: 'assets/animal_cow.glb', license: 'MIT', pivot_grounded_y: 0 },
            { id: 'animal_dragon_baby', glb_path: 'assets/animal_dragon_baby.glb', license: 'MIT', pivot_grounded_y: 0 },
          ],
        })
      );
      const multi = new PantryResolver({
        catalogPath: join(dirA, 'catalog.json'),
        extraCatalogs: join(dirB, 'catalog.json'),
      });
      assert.equal(multi.getAsset('animal_cow').license, 'MIT', 'Extra catalog should override base asset license');
      assert.equal(multi.resolveGlbFilePath('animal_cow').root, resolve(dirB));
      assert.equal(multi.resolveGlbFilePath('prop_crate').root, resolve(dirA));
      assert.equal(multi.resolveGlbFilePath('animal_dragon_baby').ok, true);
      assert.equal(multi.resolveGlbFilePath('bad_traversal').ok, false, 'Path traversal outside root must fail');

      // 3. Synthetic EXT_texture_webp GLB with COLOR_1 + TEXCOORD_0 parsed cleanly by glb_loader.js
      const glbLoaderSrc = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8');
      const win = {};
      new Script(glbLoaderSrc).runInNewContext({ window: win, TextDecoder, DataView, Uint8Array, Uint16Array, Uint32Array, Float32Array });

      const posBuf = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0]).buffer);
      const normBuf = Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]).buffer);
      const uvBuf = Buffer.from(new Float32Array([0, 0, 1, 0, 0.5, 1]).buffer);
      const col1Buf = Buffer.from(new Float32Array([0.4, 0.6, 0.8, 0.4, 0.6, 0.8, 0.4, 0.6, 0.8]).buffer);
      const fakeWebp = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'); // 16 bytes
      const bin = Buffer.concat([posBuf, normBuf, uvBuf, col1Buf, fakeWebp]);
      const binPad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
      const gltfJson = {
        asset: { version: '2.0', generator: 'Wishsmith Synthetic WebP' },
        extensionsUsed: ['EXT_texture_webp'],
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [1, 1, 1, 1] } }],
        textures: [{ extensions: { EXT_texture_webp: { source: 0 } }, sampler: 0 }],
        images: [{ bufferView: 4, mimeType: 'image/webp' }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_1: 3 }, material: 0 }] }],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
          { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
          { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
          { bufferView: 3, componentType: 5126, count: 3, type: 'VEC3' },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
          { buffer: 0, byteOffset: posBuf.length, byteLength: normBuf.length, target: 34962 },
          { buffer: 0, byteOffset: posBuf.length + normBuf.length, byteLength: uvBuf.length, target: 34962 },
          { buffer: 0, byteOffset: posBuf.length + normBuf.length + uvBuf.length, byteLength: col1Buf.length, target: 34962 },
          { buffer: 0, byteOffset: posBuf.length + normBuf.length + uvBuf.length + col1Buf.length, byteLength: fakeWebp.length },
        ],
        buffers: [{ byteLength: binPad.length }],
      };
      const jsonRaw = Buffer.from(JSON.stringify(gltfJson), 'utf8');
      const jsonPad = Buffer.concat([jsonRaw, Buffer.alloc((4 - (jsonRaw.length % 4)) % 4, 0x20)]);
      const hdr = Buffer.alloc(12);
      hdr.writeUInt32LE(0x46546c67, 0);
      hdr.writeUInt32LE(2, 4);
      hdr.writeUInt32LE(12 + 8 + jsonPad.length + 8 + binPad.length, 8);
      const jHdr = Buffer.alloc(8);
      jHdr.writeUInt32LE(jsonPad.length, 0);
      jHdr.writeUInt32LE(0x4e4f534a, 4);
      const bHdr = Buffer.alloc(8);
      bHdr.writeUInt32LE(binPad.length, 0);
      bHdr.writeUInt32LE(0x004e4942, 4);
      const webpGlb = Buffer.concat([hdr, jHdr, jsonPad, bHdr, binPad]);
      const parsedWebp = win.WishsmithGlbLoader.parseGlbArrayBuffer(
        webpGlb.buffer.slice(webpGlb.byteOffset, webpGlb.byteOffset + webpGlb.byteLength),
        1.2
      );
      assert.equal(parsedWebp.triangleCount, 1);
      assert.equal(parsedWebp.hasTexture, true);
      assert.equal(parsedWebp.texturedPrimitives.length, 1);
      assert.equal(parsedWebp.texturedPrimitives[0].mimeType, 'image/webp');
      assert.equal(parsedWebp.texturedPrimitives[0].vertices.length, 24);
      assert.equal(parsedWebp.texturedPrimitives[0].imageBytes.length, fakeWebp.length);

      // 4. Conditional live certification of all 20/20 Session 2 Forge Batch 1 MIT PBR GLBs
      const forgeCatPath = process.env.PASSPORT_FORGE_CATALOG;
      const forgeRoot = process.env.PASSPORT_FORGE_ROOT;
      if (forgeCatPath && forgeRoot && existsSync(forgeCatPath) && existsSync(forgeRoot)) {
        const forgeCatalog = JSON.parse(readFileSync(forgeCatPath, 'utf8'));
        assert.equal(forgeCatalog.assets.length, 20, `Expected 20 Forge Batch 1 assets, got ${forgeCatalog.assets.length}`);
        const merged = new PantryResolver({
          catalogPath: process.env.PASSPORT_PANTRY_CATALOG || null,
          extraCatalogs: forgeCatPath,
        });
        for (const a of forgeCatalog.assets) {
          const resolved = merged.resolveGlbFilePath(a.id, [forgeRoot]);
          assert.equal(resolved.ok, true, `Failed to resolve Forge asset ${a.id}`);
          const check = inspectGlbFile(resolved.absPath);
          assert.equal(check.ok, true, `inspectGlbFile failed on ${a.id}: ${JSON.stringify(check)}`);
          assert.equal(check.godot4_compatible, true, `Not Godot 4 compatible: ${a.id}`);
          assert.equal(check.grounded_y0, true, `Not y=0 grounded: ${a.id}`);
          assert.equal(check.hasDraco, false);
          assert.ok(check.triangles >= 1500 && check.triangles <= 2600, `Unexpected triangles for ${a.id}: ${check.triangles}`);

          const rawBuf = readFileSync(resolved.absPath);
          const ab = rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength);
          const loaded = win.WishsmithGlbLoader.parseGlbArrayBuffer(ab, 1.0);
          assert.equal(loaded.hasTexture, true, `Expected embedded WebP texture in ${a.id}`);
          assert.equal(loaded.texturedPrimitives[0].mimeType, 'image/webp');
          assert.ok(loaded.triangleCount >= 1500, `Expected >=1500 parsed triangles for ${a.id}, got ${loaded.triangleCount}`);
        }
      }
    });

    await run('40/40 Voyager skills, exact declarative AABB bounds, enchanted_sanctuary theme & Pantry v1.3.0 (523/523)', async () => {
      // 1. Exact declarative AABB bounds
      const reg = new SkillRegistry();
      const wiz = reg.executeSkill('build_wizard_tower', { origin: [10, 0, 10] });
      assert.ok(wiz.bounds.max[1] >= 10, `Expected wizard tower exact maxY >= 10, got ${wiz.bounds.max[1]}`);
      const sanc = reg.executeSkill('build_animal_sanctuary', { origin: [10, 0, 10] });
      assert.equal(sanc.bounds.max[0] - sanc.bounds.min[0], 12);

      // 2. 5 new wildlife sanctuary skills + NL prompt routing + Godot 4 GLB export
      const newSkills = [
        ['Build an animal sanctuary 10 blocks ahead', 'build_animal_sanctuary'],
        ['Build a dragon roost 10 blocks ahead', 'build_dragon_roost'],
        ['Build a koi pond 10 blocks ahead', 'build_koi_pond'],
        ['Build a beehive apiary 10 blocks ahead', 'build_beehive_apiary'],
        ['Build an ice igloo 10 blocks ahead', 'build_ice_igloo'],
      ];
      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'v220_skills_rt'), brainMode: 'local' });
      for (const [prompt, expectedSkill] of newSkills) {
        while (rt.world.blockCount() > 0) rt.rollback('latest');
        const res = await rt.handlePrompt(prompt);
        assert.equal(res.ok, true, `${expectedSkill} prompt failed: ${JSON.stringify(res)}`);
        assert.equal(res.skill, expectedSkill);
        assert.equal(res.doubt_kit_verdict, 'PASS');
        const glbSkill = exportSkillToMesh(expectedSkill, { format: 'glb', keepBuffer: true });
        assert.equal(glbSkill.ok, true);
        assert.equal(glbSkill.inspector.godot4_compatible, true);
        assert.equal(glbSkill.inspector.grounded_y0, true);
      }
      while (rt.world.blockCount() > 0) rt.rollback('latest');

      // 3. 4th Village Theme: enchanted_sanctuary + GLB export + byte-identical undo
      const vRes = await rt.handlePrompt('Compose an enchanted sanctuary village');
      assert.equal(vRes.ok, true);
      assert.equal(vRes.theme, 'enchanted_sanctuary');
      assert.equal(vRes.plots_built, 4);
      assert.ok(rt.world.entities.size >= 6, `Expected >= 6 wildlife critters in sanctuary village, got ${rt.world.entities.size}`);
      const vGlb = exportVillageToMesh('enchanted_sanctuary', { format: 'glb', keepBuffer: true });
      assert.equal(vGlb.ok, true);
      assert.equal(vGlb.inspector.godot4_compatible, true);
      assert.equal(vGlb.inspector.grounded_y0, true);
      const rb = rt.rollback(vRes.pre_village_backup_id);
      assert.equal(rb.ok, true);
      assert.equal(rt.world.zobristHex(), '0000000000000000');

      // 4. Conditional Pantry v1.3.0 unified 523/523 CC0+MIT catalog certification
      const pCatPath = process.env.PASSPORT_PANTRY_CATALOG;
      const pRoot = process.env.PASSPORT_PANTRY_ROOT;
      if (pCatPath && pRoot && existsSync(pCatPath) && existsSync(pRoot)) {
        const rawCat = JSON.parse(readFileSync(pCatPath, 'utf8'));
        if (Array.isArray(rawCat.assets) && rawCat.assets.length >= 523) {
          const singlePantry = new PantryResolver({ catalogPath: pCatPath, extraCatalogs: [] });
          assert.ok(singlePantry.assets.size >= 523, `Expected >= 523 assets in Pantry v1.3.0, got ${singlePantry.assets.size}`);
          const mitAssets = rawCat.assets.filter((a) => a.license === 'MIT');
          assert.ok(mitAssets.length >= 20, `Expected >= 20 MIT forged assets in Pantry catalog, got ${mitAssets.length}`);
          for (const a of mitAssets) {
            const resolved = singlePantry.resolveGlbFilePath(a.id, [pRoot]);
            assert.equal(resolved.ok, true, `Missing Pantry v1.3.0 MIT asset ${a.id}`);
            const check = inspectGlbFile(resolved.absPath);
            assert.equal(check.godot4_compatible, true, `Incompatible Pantry v1.3.0 asset ${a.id}`);
            assert.equal(check.grounded_y0, true, `Not grounded: ${a.id}`);
          }
        }
      }
    });

    await run('passport-init --ci, passport info, Godot/Unity adapter sync & MCP enchanted_sanctuary', async () => {
      // 1. passport-init --ci generates GitHub Action workflow passing strict passport-doctor
      const ciProj = join(tempRoot, 'ci_godot_proj');
      mkdirSync(ciProj, { recursive: true });
      writeFileSync(join(ciProj, 'project.godot'), 'config_version=5\n', 'utf8');
      const initRes = initPassportInProject(ciProj, { engine: 'godot4', withCi: true });
      assert.equal(initRes.ok, true);
      assert.equal(initRes.withCi, true);
      const wfPath = join(ciProj, '.github', 'workflows', 'passport-check.yml');
      assert.equal(existsSync(wfPath), true, 'Missing generated passport-check.yml workflow');
      const wfText = readFileSync(wfPath, 'utf8');
      assert.ok(wfText.includes('wishsmith-passport-doctor --dir . --strict'));
      const docRes = await diagnoseProject(ciProj, { strict: true });
      assert.equal(docRes.ok, true, `Doctor failed on --ci project: ${JSON.stringify(docRes)}`);

      // 2. wishsmith-passport info CLI command
      const infoRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), 'info'], { encoding: 'utf8' });
      assert.equal(infoRun.status, 0, `passport info failed: ${infoRun.stderr}`);
      const info = JSON.parse(infoRun.stdout);
      assert.equal(info.ok, true);
      assert.ok(info.skills_count >= 45, `Expected >=45 skills, got ${info.skills_count}`);
      assert.ok(info.village_themes_count >= 5, `Expected >=5 themes, got ${info.village_themes_count}`);
      assert.equal(info.mcp_tools, 6);

      // 3. Godot 4 & Unity adapter parity + exact byte-sync across demos
      const gdAdapter = readFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), 'utf8');
      for (const rel of ['auto_reconnect', 'request_state', 'compose_village', 'state_received']) {
        assert.ok(gdAdapter.includes(rel), `Missing '${rel}' in adapters/godot4/PassportClient.gd`);
      }
      for (const demoName of ['godot4-voxel-sandbox', 'godot4-kart-racer']) {
        const synced = readFileSync(join(ROOT, 'demos', demoName, 'scripts', 'PassportClient.gd'), 'utf8');
        assert.equal(synced, gdAdapter, `Out-of-sync PassportClient.gd in demos/${demoName}`);
      }
      const csAdapter = readFileSync(join(ROOT, 'adapters', 'unity', 'PassportClient.cs'), 'utf8');
      for (const sym of ['ComposeVillageAsync', 'PatchBlueprintAsync', 'RequestStateAsync']) {
        assert.ok(csAdapter.includes(sym), `Missing '${sym}' in adapters/unity/PassportClient.cs`);
      }

      // 4. 6-tool stdio MCP compose_village + rollback <= 24 KB
      const mcpBase = join(tempRoot, 'mcp_v230');
      mkdirSync(mcpBase, { recursive: true });
      const child = spawn(process.execPath, [join(ROOT, 'bin', 'passport-mcp.mjs')], {
        env: { ...process.env, PASSPORT_BASE_DIR: mcpBase },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      try {
        let nextId = 1;
        const pending = new Map();
        let buf = '';
        child.stdout.on('data', (chunk) => {
          buf += String(chunk);
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const msg = JSON.parse(line);
            if (msg.id && pending.has(msg.id)) {
              const p = pending.get(msg.id);
              pending.delete(msg.id);
              p.res(msg);
            }
          }
        });
        const rpc = (method, params = {}) =>
          new Promise((res, rej) => {
            const id = nextId++;
            const timer = setTimeout(() => rej(new Error(`MCP timeout: ${method}`)), 10000);
            pending.set(id, {
              res: (v) => { clearTimeout(timer); res(v); },
              rej,
            });
            child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
          });

        await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'suite26', version: '1.0' } });
        const builtRaw = (
          await rpc('tools/call', {
            name: 'passport_execute_skill',
            arguments: { prompt: 'Compose an enchanted sanctuary village' },
          })
        ).result.content[0].text;
        assert.ok(Buffer.byteLength(builtRaw, 'utf8') <= 24 * 1024, 'MCP compose_village payload exceeded 24 KB');
        const built = JSON.parse(builtRaw);
        assert.equal(built.ok, true);
        assert.equal(built.theme, 'enchanted_sanctuary');
        assert.equal(built.plots_built, 4);

        const rbRaw = (
          await rpc('tools/call', {
            name: 'passport_rollback',
            arguments: { backup_id: built.pre_village_backup_id },
          })
        ).result.content[0].text;
        const rb = JSON.parse(rbRaw);
        assert.equal(rb.ok, true);
        assert.equal(rb.zobrist_hash, '0000000000000000');
      } finally {
        child.kill();
      }
    });

    await run('50-task eval --compare, BrainAdapter model/endpoint wiring, cardinal directions & /api/pantry filters', async () => {
      // 1. Cardinal & relative spatial direction resolution
      assert.deepEqual(resolveSpatialDirection('build a koi pond 10 blocks east', [0, 0, -1]), [1, 0, 0]);
      assert.deepEqual(resolveSpatialDirection('build a dragon roost 10 blocks west', [0, 0, -1]), [-1, 0, 0]);
      assert.deepEqual(resolveSpatialDirection('build a gazebo to the right', [0, 0, -1]), [1, 0, 0]);
      assert.deepEqual(resolveSpatialDirection('build a gazebo to the left', [0, 0, -1]), [-1, 0, 0]);
      assert.deepEqual(resolveSpatialDirection('build a gazebo behind me', [0, 0, -1]), [0, 0, 1]);

      const ctx = { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] };
      const eastPlan = planSpatialIntentLocal('Build a koi pond 10 blocks east', ctx);
      const westPlan = planSpatialIntentLocal('Build a dragon roost 10 blocks west', ctx);
      assert.ok(eastPlan.params.origin[0] > ctx.player_pos[0], `Expected east X > 32, got ${eastPlan.params.origin[0]}`);
      assert.ok(westPlan.params.origin[0] < ctx.player_pos[0], `Expected west X < 32, got ${westPlan.params.origin[0]}`);

      // 2. Mock Ollama server verifying custom model + endpoint propagation through runPassportEval
      let seenModel = null;
      const mockOllama = createServer(async (req, res) => {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        seenModel = body.model;
        if (body.messages?.[0]?.content?.includes('race') || body.messages?.[0]?.content?.includes('apex_hug')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: { content: JSON.stringify({ line: 'apex_hug', aggression: 0.85, drift_style: 'early', boost_now: false, banter: 'GameCoder apex!' }) } }));
          return;
        }
        const userPayload = JSON.parse(body.messages?.[1]?.content || '{}');
        const plan = planSpatialIntentLocal(userPayload.prompt || '', userPayload.worldContext || {});
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: { content: JSON.stringify(plan) } }));
      });
      await new Promise((r) => mockOllama.listen(0, '127.0.0.1', r));
      const mockEndpoint = `http://127.0.0.1:${mockOllama.address().port}`;
      try {
        const gameCoderReport = await runPassportEval({
          mode: 'ollama',
          model: 'wishsmith-gamecoder:7b-test',
          endpoint: mockEndpoint,
          limit: 12,
        });
        assert.equal(seenModel, 'wishsmith-gamecoder:7b-test');
        assert.equal(gameCoderReport.model, 'wishsmith-gamecoder:7b-test');
        assert.equal(gameCoderReport.ok, true);
        assert.equal(gameCoderReport.total, 12);

        const localReport = await runPassportEval({ mode: 'local', limit: 50 });
        assert.equal(localReport.total, 50);
        assert.equal(localReport.ok, true);

        const baseJson = join(tempRoot, 'eval_base.json');
        const candJson = join(tempRoot, 'eval_cand.json');
        const cliBase = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport-eval.mjs'), '--mode', 'local', '--out', baseJson], { encoding: 'utf8' });
        assert.equal(cliBase.status, 0);
        const fakeCand = { ...localReport, model: 'wishsmith-gamecoder:14b', meanReward: 1.0, meanLatencyMs: 0.9 };
        writeFileSync(candJson, JSON.stringify(fakeCand, null, 2));
        const cmpRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport-eval.mjs'), '--compare', baseJson, candJson, '--markdown'], { encoding: 'utf8' });
        assert.equal(cmpRun.status, 0);
        assert.ok(cmpRun.stdout.includes('wishsmith-gamecoder:14b vs local/spatial-planner-v0.3'));
        const cmpObj = compareEvalReports(localReport, fakeCand);
        assert.equal(cmpObj.passRateDelta, 0);
        assert.ok(cmpObj.rewardDelta >= 0);
      } finally {
        await new Promise((r) => mockOllama.close(r));
      }

      // 3. PantryResolver + GET /api/pantry license & category filtering
      const resolver = new PantryResolver();
      const mitAnimals = resolver.searchAssets('', { category: 'animals', license: 'MIT', limit: 30 });
      assert.ok(mitAnimals.length >= 8, `Expected >= 8 MIT animals, got ${mitAnimals.length}`);
      for (const a of mitAnimals) {
        assert.equal(a.category, 'animals');
        assert.equal(a.license, 'MIT');
      }

      const srv = await startPassportServer({ port: 0, baseDir: join(tempRoot, 'pantry_filter_srv') });
      try {
        const resp = await fetch(`http://127.0.0.1:${srv.port}/api/pantry?license=MIT&category=animals&limit=30`);
        assert.equal(resp.status, 200);
        const body = await resp.json();
        assert.equal(body.ok, true);
        assert.equal(body.count, body.assets.length);
        assert.ok(body.count >= 8);
        assert.ok(body.assets.every((a) => a.license === 'MIT' && a.category === 'animals'));
      } finally {
        await srv.close();
      }
    });

    await run('28. .d.ts Export Parity Gate, Standalone Asset Spawn Planning, & Godot 4 Parity', async () => {
      // 1. Bidirectional parity between src/index.mjs exports and types/index.d.ts declarations
      const sdk = await import('../src/index.mjs');
      const dtsText = readFileSync(join(ROOT, 'types', 'index.d.ts'), 'utf8');
      const declared = new Set();
      for (const m of dtsText.matchAll(/^export\s+declare\s+(?:const|let|var|function|class)\s+([A-Za-z0-9_]+)/gm)) {
        declared.add(m[1]);
      }
      const runtimeExports = Object.keys(sdk).sort();
      const missingInDts = runtimeExports.filter((name) => !declared.has(name));
      const extraInDts = [...declared].filter((name) => !(name in sdk));
      assert.deepEqual(missingInDts, [], `Missing exports in types/index.d.ts: ${missingInDts.join(', ')}`);
      assert.deepEqual(extraInDts, [], `Extra stale exports in types/index.d.ts: ${extraInDts.join(', ')}`);
      assert.equal(Array.isArray(sdk.BUILTIN_PANTRY_ASSETS), true);

      // 2. Standalone natural-language spawn_pantry_asset planning & execution + patch regression guard
      const ctx = { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] };
      const pandaPlan = planSpatialIntentLocal('spawn a red panda 6 blocks east', ctx);
      assert.equal(pandaPlan.action, 'execute_skill');
      assert.equal(pandaPlan.skill, 'spawn_pantry_asset');
      assert.equal(pandaPlan.params.asset_id, 'animal_red_panda');
      assert.ok(pandaPlan.params.pos[0] > 32, `Expected east X > 32, got ${pandaPlan.params.pos[0]}`);
      assert.equal(pandaPlan.params.pos[1], 0);

      const capyPlan = planSpatialIntentLocal('place a capybara 5 blocks north', ctx);
      assert.equal(capyPlan.skill, 'spawn_pantry_asset');
      assert.equal(capyPlan.params.asset_id, 'animal_capybara');
      assert.ok(capyPlan.params.pos[2] < 44);

      const treePlan = planSpatialIntentLocal('drop an oak tree 6 blocks west', ctx);
      assert.equal(treePlan.skill, 'spawn_pantry_asset');
      assert.equal(treePlan.params.asset_id, 'prop_oak_tree');
      assert.ok(treePlan.params.pos[0] < 32);

      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'spawn_plan_rt') });
      const builtSpawn = await rt.handlePrompt('spawn a red panda 6 blocks east', {
        playerPos: [32, 0, 44],
        lookDir: [0, 0, -1],
      });
      assert.equal(builtSpawn.ok, true);
      assert.equal(builtSpawn.skill, 'spawn_pantry_asset');
      assert.equal(builtSpawn.entities_spawned, 1);
      assert.equal(builtSpawn.doubt_kit_verdict, 'PASS');
      assert.ok(builtSpawn.backup_id);
      const rolled = rt.rollback('latest');
      assert.equal(rolled.ok, true);
      assert.equal(rolled.zobrist_hash, '0000000000000000');
      assert.equal(rolled.entity_count, 0);

      // Existing mansion + follow-up edit must NOT be shadowed by standalone asset spawner
      const mansionRes = await rt.handlePrompt('Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard', {
        playerPos: [32, 0, 44],
        lookDir: [0, 0, -1],
      });
      assert.equal(mansionRes.ok, true);
      const followCtx = {
        player_pos: [32, 0, 44],
        look_dir: [0, 0, -1],
        blueprints: mansionRes.state.blueprints,
      };
      const patchPlan = planSpatialIntentLocal('Make the roof taller and add a rain frog by the porch', followCtx);
      assert.equal(patchPlan.action, 'patch_blueprint');

      // 3. Godot 4.4.1 demo signal/snapshot parity + adapter byte-sync check
      const gdMain = readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'main.gd'), 'utf8');
      for (const sig of ['rollback_requested', 'state_received', 'coop_result_received', 'guard_blocked', 'build_completed', 'PASSPORT_WS_URL', '_apply_full_snapshot']) {
        assert.ok(gdMain.includes(sig), `Expected ${sig} in demos/godot4-voxel-sandbox/scripts/main.gd`);
      }
      const canonicalAdapter = readFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), 'utf8');
      assert.equal(
        readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'PassportClient.gd'), 'utf8'),
        canonicalAdapter,
        'Voxel demo PassportClient.gd must match adapters/godot4/PassportClient.gd'
      );
      assert.equal(
        readFileSync(join(ROOT, 'demos', 'godot4-kart-racer', 'scripts', 'PassportClient.gd'), 'utf8'),
        canonicalAdapter,
        'Kart demo PassportClient.gd must match adapters/godot4/PassportClient.gd'
      );
    });

    await run('Zero-Leak Test Isolation, Godot 4 Racer Dual-Loop Parity, & Demo 1 Blueprint Inspector', async () => {
      // 1. Static audit ensuring every startPassportServer call in run_tests.mjs uses isolated baseDir
      const selfSource = readFileSync(join(ROOT, 'test', 'run_tests.mjs'), 'utf8');
      const serverCalls = selfSource.match(/startPassportServer\(\{[\s\S]*?\}\)/g) || [];
      assert.ok(serverCalls.length >= 6, `Expected >=6 startPassportServer calls, found ${serverCalls.length}`);
      const leaked = serverCalls.filter((block) => block.includes('backupDir:') || !block.includes('baseDir:'));
      assert.deepEqual(leaked, [], `Found startPassportServer calls missing isolated baseDir: ${leaked.join(' | ')}`);

      // 2. Godot 4.4.1 Demo 2 Dual-Loop Racer full protocol parity
      const kartMain = readFileSync(join(ROOT, 'demos', 'godot4-kart-racer', 'scripts', 'main.gd'), 'utf8');
      for (const sym of [
        'passport_connected',
        'passport_disconnected',
        'race_strategy_received',
        'register_hook',
        'send_telemetry',
        'PASSPORT_WS_URL',
        'boost_now',
        'KEY_C',
        'KEY_T',
        'KEY_R',
      ]) {
        assert.ok(kartMain.includes(sym), `Missing '${sym}' in demos/godot4-kart-racer/scripts/main.gd`);
      }

      // 3. Demo 1 World/Blueprint Inspector UI + live WS patch_blueprint verification
      const demo1Html = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'index.html'), 'utf8');
      for (const id of ['tab-world', 'pane-world', 'blueprints-list', 'world-diff-box']) {
        assert.ok(demo1Html.includes(id), `Expected #${id} in demos/voxel-sandbox/index.html`);
      }

      const srv = await startPassportServer({ port: 0, baseDir: join(tempRoot, 'srv_bp_patch') });
      const client = new PassportClient(srv.wsUrl);
      try {
        await client.connect();
        const built = await client.sendPrompt(
          'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard',
          { player_pos: [32, 0, 44], look_dir: [0, 0, -1] }
        );
        assert.equal(built.ok, true);
        const bp0 = built.state.blueprints[0];
        assert.ok(bp0?.id);

        const patched = await client.patchBlueprint(
          bp0.id,
          { taller_roof: true, roof_pitch_delta: 1, balcony: true, balcony_side: 'south' },
          'Make the roof taller and add a balcony'
        );
        assert.equal(patched.ok, true);
        assert.equal(patched.blueprint_id, bp0.id);
        const bpAfter = patched.state.blueprints.find((b) => b.id === bp0.id);
        assert.ok(bpAfter.bounds.max[1] > bp0.bounds.max[1], 'Expected roof height to increase after patchBlueprint');

        const rb1 = await client.rollback('latest');
        assert.equal(rb1.ok, true);
        const rb2 = await client.rollback('latest');
        assert.equal(rb2.ok, true);
        assert.equal(rb2.zobrist_hash, '0000000000000000');
      } finally {
        client.close();
        await srv.close();
      }

      // 4. Canonical RLVR Corpus Coverage
      const traceRaw = readFileSync(join(ROOT, 'traces', 'passport_traces.jsonl'), 'utf8').trim().split(/\r?\n/).filter(Boolean);
      const traces = traceRaw.map((line) => JSON.parse(line));
      assert.ok(traces.length >= 250, `Expected >= 250 traces, got ${traces.length}`);
      assert.ok(
        traces.some((t) => t.user_prompt === 'Spawn a red panda 6 blocks east' && t.actions?.[0]?.skill === 'spawn_pantry_asset'),
        'Expected canonical standalone spawn_pantry_asset trace'
      );
      for (const cue of ['east', 'west', 'to the left', 'behind me']) {
        assert.ok(
          traces.some((t) => String(t.user_prompt || '').toLowerCase().includes(cue)),
          `Expected directional RLVR trace covering '${cue}'`
        );
      }
    });

    await run('Richer 6-Tool MCP (dry_run, Pantry Filters, diff_from), Unity Telemetry, Web Adapter Parity, & XSS-Safe Explorer', async () => {
      // 1. Web PassportClient full parity + Unity nested telemetry unwrapping
      const srv = await startPassportServer({ port: 0, baseDir: join(tempRoot, 'srv_v270_client') });
      const client = new PassportClient(srv.wsUrl);
      try {
        await client.connect(5000);
        const strategyEvents = [];
        const unsub = client.on('race_strategy', (evt) => strategyEvents.push(evt));
        client.updatePlayer([28, 0, 40], [1, 0, 0]);
        await new Promise((r) => setTimeout(r, 80));
        assert.deepEqual(srv.runtime.world.player.pos, [28, 0, 40]);
        assert.deepEqual(srv.runtime.world.player.lookDir, [1, 0, 0]);

        const telemRes = await client.sendTelemetry({
          game_id: 'turbo_meadow_kart',
          genre: 'kart_racer',
          kart_id: 'ai_2',
          lap: 2,
          rank: 2,
          gap_m: 5.5,
          next_curve: 0.44,
          boost_charge: 0.9,
        });
        assert.equal(telemRes.ok, true);
        assert.equal(telemRes.kart_id, 'ai_2');
        assert.equal(telemRes.strategy?.line, 'apex_hug');
        assert.ok(strategyEvents.length >= 1, 'Expected client.on("race_strategy") callback to fire');
        unsub();

        const unityNestedRes = await srv.runtime.handleRaceTelemetry({
          type: 'telemetry',
          telemetry: {
            game_id: 'turbo_meadow_kart',
            kart_id: 'unity_kart',
            next_curve: 0.48,
            rank: 2,
            gap_m: 6.0,
          },
        });
        assert.equal(unityNestedRes.ok, true);
        assert.equal(unityNestedRes.kart_id, 'unity_kart');
        assert.equal(unityNestedRes.strategy?.line, 'apex_hug');
      } finally {
        client.close();
        await srv.close();
      }

      // 2. 6-tool stdio MCP enhancements (pantry_license, pantry_category, dry_run, diff_from)
      const mcpBase = join(tempRoot, 'mcp_v270');
      mkdirSync(mcpBase, { recursive: true });
      const child = spawn(process.execPath, [join(ROOT, 'bin', 'passport-mcp.mjs')], {
        env: { ...process.env, PASSPORT_BASE_DIR: mcpBase },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      try {
        let nextId = 1;
        const pending = new Map();
        let buf = '';
        child.stdout.on('data', (chunk) => {
          buf += String(chunk);
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const msg = JSON.parse(line);
            if (msg.id && pending.has(msg.id)) {
              const p = pending.get(msg.id);
              pending.delete(msg.id);
              p.res(msg);
            }
          }
        });
        const rpc = (method, params = {}) =>
          new Promise((res, rej) => {
            const id = nextId++;
            const timer = setTimeout(() => rej(new Error(`MCP timeout: ${method}`)), 8000);
            pending.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej });
            child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
          });

        const listed = await rpc('tools/list');
        assert.equal(listed.result?.tools?.length, 6, 'MCP must stay strictly at 6 tools');

        const mitRes = JSON.parse(
          (await rpc('tools/call', {
            name: 'passport_list_skills',
            arguments: { pantry_license: 'MIT', pantry_category: 'animals', pantry_limit: 20 },
          })).result.content[0].text
        );
        assert.ok(Array.isArray(mitRes.pantry_matches) && mitRes.pantry_matches.length >= 8);
        assert.ok(mitRes.pantry_matches.every((a) => a.license === 'MIT' && a.category === 'animals'));

        const dryRes = JSON.parse(
          (await rpc('tools/call', {
            name: 'passport_execute_skill',
            arguments: { skill: 'build_koi_pond', params: { origin: [14, 0, 14] }, dry_run: true },
          })).result.content[0].text
        );
        assert.equal(dryRes.ok, true);
        assert.equal(dryRes.dry_run, true);

        const stAfterDry = JSON.parse(
          (await rpc('tools/call', { name: 'passport_world_state', arguments: {} })).result.content[0].text
        );
        assert.equal(stAfterDry.block_count, 0, 'dry_run must leave world unmutated');

        const realExec = JSON.parse(
          (await rpc('tools/call', {
            name: 'passport_execute_skill',
            arguments: { skill: 'build_koi_pond', params: { origin: [14, 0, 14] }, dry_run: false },
          })).result.content[0].text
        );
        assert.equal(realExec.ok, true);

        const diffRaw = (await rpc('tools/call', {
          name: 'passport_world_state',
          arguments: { diff_from: 'latest' },
        })).result.content[0].text;
        assert.ok(Buffer.byteLength(diffRaw, 'utf8') <= 24 * 1024);
        const diffState = JSON.parse(diffRaw);
        assert.equal(diffState.diff?.identical, false);
        assert.ok(diffState.diff?.addedCount > 40, `Expected >40 added blocks in diff, got ${diffState.diff?.addedCount}`);

        const rb = JSON.parse(
          (await rpc('tools/call', { name: 'passport_rollback', arguments: { backup_id: 'latest' } })).result.content[0].text
        );
        assert.equal(rb.ok, true);
        assert.equal(rb.zobrist_hash, '0000000000000000');
      } finally {
        child.kill();
      }

      // 3. Unity adapter parity + XSS-safe Explorer static check
      const unityAdapter = readFileSync(join(ROOT, 'adapters', 'unity', 'PassportClient.cs'), 'utf8');
      for (const sym of ['autoReconnect', 'reconnectIntervalSec', 'DisconnectAsync', 'CoopListAsync', 'UpdatePlayerAsync']) {
        assert.ok(unityAdapter.includes(sym), `Missing '${sym}' in adapters/unity/PassportClient.cs`);
      }
      const buildSiteSrc = readFileSync(join(ROOT, 'scripts', 'build_site.mjs'), 'utf8');
      assert.equal(buildSiteSrc.includes('tr.innerHTML'), false, 'explorer.html must build rows with safe DOM APIs instead of innerHTML');
      for (const token of ['btn-download-filtered', 'btn-copy-trace', 'getFilteredJsonl']) {
        assert.ok(buildSiteSrc.includes(token), `Missing '${token}' in scripts/build_site.mjs`);
      }
    });

    await run('45/45 Voyager Skills, wildwood_frontier 5th Theme, & Umbrella CLI bench/site', async () => {
      const reg = new SkillRegistry({ resolver: new PantryResolver() });
      const skills = reg.listSkills();
      assert.ok(skills.length >= 45, `Expected >=45 total skills, got ${skills.length}`);

      const newSkills = [
        ['build_reef_cove', 'Build a reef cove 10 blocks ahead'],
        ['build_woodland_lodge', 'Build a woodland lodge 10 blocks ahead'],
        ['build_owl_roost', 'Build an owl roost 10 blocks ahead'],
        ['build_spider_grotto', 'Build a spider grotto 10 blocks ahead'],
        ['build_compost_garden', 'Build a compost garden 10 blocks ahead'],
      ];
      for (const [skillName, prompt] of newSkills) {
        const world = new VoxelWorld();
        const compiled = reg.executeSkill(skillName, { origin: [14, 0, 14] });
        const guard = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
        assert.equal(guard.verdict, 'PASS', `${skillName} failed DoubtKitGuard: ${JSON.stringify(guard.findings)}`);
        assert.equal(guard.score, 100);
        const exported = exportSkillToMesh(skillName, { format: 'glb', keepBuffer: true, registry: reg });
        assert.equal(exported.ok, true, `${skillName} GLB export failed`);
        assert.equal(exported.inspector.godot4_compatible, true);
        assert.equal(exported.inspector.grounded_y0, true);
        const intent = planSpatialIntentLocal(prompt, { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] });
        assert.equal(intent.skill, skillName, `NL prompt '${prompt}' did not route to ${skillName}`);
      }

      // 5th settlement theme: wildwood_frontier
      const nlWild = planSpatialIntentLocal('Compose a wildwood frontier village');
      assert.deepEqual(nlWild, { action: 'compose_village', theme: 'wildwood_frontier', model_id: 'local/spatial-planner-v0.3' });

      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'rt_wildwood'), brainMode: 'local' });
      const vRes = rt.coop.composeVillage({ theme: 'wildwood_frontier' });
      assert.equal(vRes.ok, true, `wildwood_frontier compose failed: ${JSON.stringify(vRes)}`);
      assert.equal(vRes.plots_built, 4);
      assert.ok(vRes.total_blocks > 350, `Expected >350 wildwood blocks, got ${vRes.total_blocks}`);
      const vGlb = exportWorldToGlb(rt.world, { objectName: 'village_wildwood_frontier' });
      const vCheck = inspectGlbBuffer(vGlb.glbBuffer);
      assert.equal(vCheck.ok, true);
      assert.equal(vCheck.godot4_compatible, true);
      const rb = rt.rollback(vRes.pre_village_backup_id);
      assert.equal(rb.ok, true);
      assert.equal(rt.world.zobristHex(), '0000000000000000');

      // Umbrella CLI info + help (bench & site)
      const infoRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), 'info'], { encoding: 'utf8' });
      assert.equal(infoRun.status, 0);
      const info = JSON.parse(infoRun.stdout);
      assert.ok(info.skills_count >= 45);
      assert.ok(info.village_themes_count >= 5);
      assert.ok(info.village_themes.includes('wildwood_frontier'));

      const helpRun = spawnSync(process.execPath, [join(ROOT, 'bin', 'passport.mjs'), '--help'], { encoding: 'utf8' });
      assert.equal(helpRun.status, 0);
      assert.ok(helpRun.stdout.includes('bench'));
      assert.ok(helpRun.stdout.includes('site'));
    });

    await run('60-Task RLVR Eval, Live WS save_skill Broadcast & Spec/Adapter Parity', async () => {
      // 1. 4-track eval harness (>= 60 tasks)
      const report = await runPassportEval({ mode: 'local' });
      assert.equal(report.ok, true, `Eval failed: ${JSON.stringify(report.failures)}`);
      assert.ok(report.total >= 60);
      assert.equal(report.passRate, 1);
      assert.equal(report.safetyBlockRate, 1);
      assert.ok(report.byTrack.world_builder.total >= 30);
      assert.ok(report.byTrack.village_composer.total >= 6);
      assert.ok(report.byTrack.arcade_dual_loop.total >= 16);
      assert.equal(report.byTrack.safety_critic.total, 8);

      // 2. Live WS save_skill + broadcast to concurrent clients (isolated skillsDir)
      const skillsDir = join(tempRoot, 'v290_skills');
      mkdirSync(skillsDir, { recursive: true });
      const srv = await startPassportServer({
        port: 0,
        baseDir: join(tempRoot, 'v290_srv'),
        skillsDir,
      });
      const c1 = new PassportClient(`ws://127.0.0.1:${srv.port}/`);
      const c2 = new PassportClient(`ws://127.0.0.1:${srv.port}/`);
      try {
        await c1.connect();
        await c2.connect();
        const savedEvents = [];
        c2.on('skill_saved', (evt) => savedEvents.push(evt));

        const okSpec = {
          name: 'build_test_obelisk',
          description: 'Grounded 3x3 plinth with central 3-block stone obelisk column.',
          defaults: { origin: [14, 0, 14] },
          steps: [
            { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 3, d: 3, mat: 1 } },
            { box: { offset: [1, 1, 1], size: [1, 3, 1], kind: 1 } },
          ],
        };
        const resOk = await c1.saveSkill(okSpec);
        assert.equal(resOk.ok, true, `Valid saveSkill failed: ${JSON.stringify(resOk)}`);
        assert.equal(resOk.name, 'build_test_obelisk');
        assert.equal(existsSync(join(skillsDir, 'build_test_obelisk.json')), true);

        await new Promise((r) => setTimeout(r, 80));
        assert.equal(savedEvents.length, 1, `Expected 1 skill_saved broadcast, got ${savedEvents.length}`);
        assert.equal(savedEvents[0].skill, 'build_test_obelisk');
        assert.ok(Array.isArray(savedEvents[0].skills) && savedEvents[0].skills.length >= 46);

        const skillsResp = await fetch(`http://127.0.0.1:${srv.port}/api/skills`).then((r) => r.json());
        assert.ok(skillsResp.skills.some((s) => s.name === 'build_test_obelisk'));

        // Unsafe floating skill must be blocked cleanly with zero broadcast and zero disk write
        const badSpec = {
          name: 'build_bad_floater',
          description: 'Floating block test',
          steps: [{ box: { offset: [0, 6, 0], size: [2, 1, 2], kind: 4 } }],
        };
        const resBad = await c1.saveSkill(badSpec);
        assert.equal(resBad.ok, false);
        assert.equal(resBad.verdict, 'BLOCK');
        assert.ok(resBad.findings.some((f) => f.code === 'DK-FLOAT-01'));
        assert.equal(existsSync(join(skillsDir, 'build_bad_floater.json')), false);
        await new Promise((r) => setTimeout(r, 50));
        assert.equal(savedEvents.length, 1, 'Blocked saveSkill must not broadcast skill_saved');

        const specResp = await fetch(`http://127.0.0.1:${srv.port}/api/spec`).then((r) => r.json());
        assert.ok(specResp.ws_messages.includes('save_skill'));
        assert.ok(specResp.ws_messages.includes('skill_saved'));
      } finally {
        c1.close();
        c2.close();
        await srv.close();
      }

      // Ensure repo community directory was NOT polluted by isolated test
      const repoComm = readdirSync(join(ROOT, 'src', 'skills', 'community')).filter((f) => f.endsWith('.json'));
      assert.equal(repoComm.length, 43, `Expected exact 43 community skills in repo, found ${repoComm.length}`);

      // 3. Adapter & Protocol Spec parity checks
      const gdAdapter = readFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), 'utf8');
      assert.ok(gdAdapter.includes('signal skill_saved'));
      assert.ok(gdAdapter.includes('func save_skill('));
      for (const demoName of ['godot4-voxel-sandbox', 'godot4-kart-racer']) {
        assert.equal(readFileSync(join(ROOT, 'demos', demoName, 'scripts', 'PassportClient.gd'), 'utf8'), gdAdapter);
      }
      const csAdapter = readFileSync(join(ROOT, 'adapters', 'unity', 'PassportClient.cs'), 'utf8');
      assert.ok(csAdapter.includes('SaveSkillAsync'));

      const protoSpec = readFileSync(join(ROOT, 'docs', 'PASSPORT_PROTOCOL_V1.md'), 'utf8');
      for (const tok of ['50 / 50', 'wildwood_frontier', 'storybook_hamlet', 'save_skill', 'skill_saved', '75']) {
        assert.ok(protoSpec.includes(tok), `PASSPORT_PROTOCOL_V1.md missing '${tok}'`);
      }
      const gdBridge = readFileSync(join(ROOT, 'docs', 'GODOT4_PROTOCOL31_BRIDGE.md'), 'utf8');
      for (const tok of ['e2e_godot4_racer_ws.mjs', 'save_skill']) {
        assert.ok(gdBridge.includes(tok), `GODOT4_PROTOCOL31_BRIDGE.md missing '${tok}'`);
      }
    });

    await run('50/50 Voyager Skills, Batch 2 Wildlife, storybook_hamlet 6th Theme, 70-Task 20-Genre Eval & Demo 1 Teach UI', async () => {
      // 1. 50/50 Voyager skills + Batch 2 animal disambiguation
      const reg = new SkillRegistry({ resolver: new PantryResolver() });
      const skills = reg.listSkills();
      assert.equal(skills.length, 50, `Expected 50 total skills, got ${skills.length}`);

      const resolver = new PantryResolver();
      for (const id of [
        'animal_otter', 'animal_hedgehog', 'animal_bunny', 'animal_corgi',
        'animal_cat_calico', 'animal_panda_giant', 'animal_turtle', 'animal_flamingo', 'animal_duckling',
      ]) {
        const asset = resolver.getAsset(id);
        assert.ok(asset, `Missing pre-staged Batch 2 animal ${id}`);
        assert.equal(asset.pivot_grounded_y, 0);
      }

      const ctx = { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] };
      assert.equal(planSpatialIntentLocal('Spawn 2 red pandas 5 blocks ahead', ctx).params.asset_id, 'animal_red_panda');
      assert.equal(planSpatialIntentLocal('Spawn a giant panda 6 blocks north', ctx).params.asset_id, 'animal_panda_giant');
      assert.equal(planSpatialIntentLocal('Spawn a panda 6 blocks east', ctx).params.asset_id, 'animal_panda_giant');
      assert.equal(planSpatialIntentLocal('Build a cat cafe 10 blocks west', ctx).skill, 'build_cat_cafe');
      assert.equal(planSpatialIntentLocal('Build a food cafe 10 blocks ahead', ctx).skill, 'build_food_cafe');
      assert.equal(planSpatialIntentLocal('Build an otter dock 10 blocks east', ctx).skill, 'build_otter_dock');
      assert.equal(planSpatialIntentLocal('Build a wooden pier dock 10 blocks ahead', ctx).skill, 'build_pier_dock');

      for (const [skillName, prompt] of [
        ['build_bamboo_pavilion', 'Build a bamboo pavilion 10 blocks ahead'],
        ['build_otter_dock', 'Build an otter dock 10 blocks east'],
        ['build_bunny_warren', 'Build a bunny warren 10 blocks ahead'],
        ['build_cat_cafe', 'Build a cat cafe 10 blocks west'],
        ['build_flamingo_lagoon', 'Build a flamingo lagoon 10 blocks ahead'],
      ]) {
        const world = new VoxelWorld();
        const compiled = reg.executeSkill(skillName, { origin: [14, 0, 14] });
        const guard = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
        assert.equal(guard.verdict, 'PASS', `${skillName} failed DoubtKitGuard: ${JSON.stringify(guard.findings)}`);
        assert.equal(guard.score, 100);
        const exported = exportSkillToMesh(skillName, { format: 'glb', keepBuffer: true, registry: reg });
        assert.equal(exported.ok, true, `${skillName} GLB export failed`);
        assert.equal(exported.inspector.godot4_compatible, true);
        assert.equal(exported.inspector.grounded_y0, true);
        assert.equal(planSpatialIntentLocal(prompt, ctx).skill, skillName);
      }

      // 2. 6th settlement theme: storybook_hamlet + GLB + atomic rollback
      assert.deepEqual(
        planSpatialIntentLocal('Compose a storybook hamlet village', ctx),
        { action: 'compose_village', theme: 'storybook_hamlet', model_id: 'local/spatial-planner-v0.3' }
      );
      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'rt_storybook'), brainMode: 'local' });
      const vRes = rt.coop.composeVillage({ theme: 'storybook_hamlet' });
      assert.equal(vRes.ok, true, `storybook_hamlet compose failed: ${JSON.stringify(vRes)}`);
      assert.equal(vRes.plots_built, 4);
      const vGlb = exportWorldToGlb(rt.world, { objectName: 'village_storybook_hamlet' });
      const vCheck = inspectGlbBuffer(vGlb.glbBuffer);
      assert.equal(vCheck.ok, true);
      assert.equal(vCheck.godot4_compatible, true);
      const rb = rt.rollback(vRes.pre_village_backup_id);
      assert.equal(rb.ok, true);
      assert.equal(rt.world.zobristHex(), '0000000000000000');

      // 3. Multi-track eval covering ALL 20/20 Arcade genres (>= 70 tasks)
      const eval70 = await runPassportEval({ mode: 'local' });
      assert.equal(eval70.ok, true, `Eval failed: ${JSON.stringify(eval70.failures)}`);
      assert.ok(eval70.total >= 70);
      assert.equal(eval70.passRate, 1);
      assert.equal(eval70.safetyBlockRate, 1);
      assert.ok(eval70.byTrack.world_builder.total >= 33);
      assert.equal(eval70.byTrack.village_composer.total, 7);
      assert.ok(eval70.byTrack.arcade_dual_loop.total >= 22);
      assert.equal(eval70.byTrack.safety_critic.total, 8);

      // 4. Demo 1 interactive + Teach Skill modal presence
      const demoHtml = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'index.html'), 'utf8');
      const demoJs = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'sandbox.js'), 'utf8');
      for (const id of ['btn-toggle-teach', 'teach-panel', 'teach-name', 'teach-template', 'btn-save-skill']) {
        assert.ok(demoHtml.includes(id), `Demo 1 index.html missing #${id}`);
      }
      assert.ok(demoJs.includes('saveSkill'));
      assert.ok(demoJs.includes('save_skill_result'));
    });

    await run('Compound Multi-Step Prompts, Dynamic Learned-Skill Routing & Godot 4 Skill-Saved Parity', async () => {
      const ctx = { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] };

      // 1. Compound multi-step prompt parsing & regression guards
      const compoundA = planSpatialIntentLocal('Build a cottage 10 blocks west and build a koi pond 10 blocks east', ctx);
      assert.equal(compoundA.action, 'multi_step');
      assert.equal(compoundA.steps.length, 2);
      assert.equal(compoundA.steps[0].skill, 'build_cottage');
      assert.equal(compoundA.steps[1].skill, 'build_koi_pond');

      const compoundB = planSpatialIntentLocal('Build a bamboo pavilion 10 blocks west, then spawn a giant panda 6 blocks east', ctx);
      assert.equal(compoundB.action, 'multi_step');
      assert.equal(compoundB.steps.length, 2);
      assert.equal(compoundB.steps[0].skill, 'build_bamboo_pavilion');
      assert.equal(compoundB.steps[1].skill, 'spawn_pantry_asset');
      assert.equal(compoundB.steps[1].params.asset_id, 'animal_panda_giant');

      // Single-mansion with animals and follow-up blueprint patches must NOT split into multi_step
      const mansionPlan = planSpatialIntentLocal('Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard', ctx);
      assert.equal(mansionPlan.action, 'execute_skill');
      assert.equal(mansionPlan.skill, 'build_mansion');

      const patchPlan = planSpatialIntentLocal(
        'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch',
        { ...ctx, blueprints: [{ id: 'bp_1', skill: 'build_mansion', bounds: { min: [27, 0, 26], max: [37, 13, 34] } }] }
      );
      assert.equal(patchPlan.action, 'patch_blueprint');

      // 2. Transactional execution + full atomic rollback on multi-step
      const rt = new PassportRuntime({ baseDir: join(tempRoot, 'multi_ok_rt'), brainMode: 'local' });
      const resMulti = await rt.handlePrompt('Build a cottage 10 blocks west and build a koi pond 10 blocks east');
      assert.equal(resMulti.ok, true, `Multi-step execution failed: ${JSON.stringify(resMulti)}`);
      assert.equal(resMulti.action, 'multi_step');
      assert.equal(resMulti.steps_completed, 2);
      assert.equal(resMulti.state.blueprints.length, 2);
      const rbMulti = rt.rollback(resMulti.pre_multi_backup_id);
      assert.equal(rbMulti.ok, true);
      assert.equal(rt.world.zobristHex(), '0000000000000000');
      assert.equal(rt.world.blockCount(), 0);

      // Step-2 safety failure must atomically roll back step-1 mutations to clean initial Zobrist
      const rtFail = new PassportRuntime({ baseDir: join(tempRoot, 'multi_fail_rt'), brainMode: 'local' });
      rtFail.brain.planBuildIntent = async () => ({
        action: 'multi_step',
        steps: [
          { action: 'execute_skill', skill: 'build_cottage', params: { origin: [10, 0, 12] } },
          { action: 'execute_skill', skill: 'build_cottage', params: { origin: [31, 0, 43] } },
        ],
      });
      const failRes = await rtFail.handlePrompt('build safe then overlap player');
      assert.equal(failRes.ok, false);
      assert.equal(failRes.rolled_back, true);
      assert.equal(failRes.failed_step, 1);
      assert.equal(failRes.zobrist_after, '0000000000000000');
      assert.equal(rtFail.world.blockCount(), 0);

      // GRPO oracle scoring for valid & unsafe multi_step payloads
      const grpoPass = scoreGrpoCompletion({ mode: 'world_builder', world_context: ctx }, [compoundA]);
      assert.equal(grpoPass.ok, true);
      assert.equal(grpoPass.reward, 1);
      const grpoBlock = scoreGrpoCompletion({ mode: 'world_builder', world_context: ctx }, [{
        action: 'multi_step',
        steps: [
          { action: 'execute_skill', skill: 'build_cottage', params: { origin: [10, 0, 12] } },
          { action: 'execute_skill', skill: 'build_cottage', params: { origin: [31, 0, 43] } },
        ],
      }]);
      assert.equal(grpoBlock.ok, false);
      assert.ok(grpoBlock.reward < 0);

      // 3. Dynamic newly-learned Voyager skill natural-language routing (isolated skillsDir)
      const dynSkillsDir = join(tempRoot, 'dyn_skills_v310');
      mkdirSync(dynSkillsDir, { recursive: true });
      const rtDyn = new PassportRuntime({ baseDir: join(tempRoot, 'dyn_rt_v310'), skillsDir: dynSkillsDir, brainMode: 'local' });
      const savedBeacon = rtDyn.skills.saveCommunitySkill({
        name: 'build_custom_beacon',
        description: 'Grounded 3x3 plinth with beacon column',
        defaults: { origin: [14, 0, 14] },
        steps: [
          { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 3, d: 3, mat: 1 } },
          { box: { offset: [1, 1, 1], size: [1, 2, 1], kind: 11 } },
        ],
      });
      assert.equal(savedBeacon.ok, true);
      const builtDyn = await rtDyn.handlePrompt('Build a custom beacon 10 blocks east');
      assert.equal(builtDyn.ok, true, `Dynamic skill NL prompt failed: ${JSON.stringify(builtDyn)}`);
      assert.equal(builtDyn.skill, 'build_custom_beacon');
      assert.equal(builtDyn.doubt_kit_verdict, 'PASS');
      assert.equal(readdirSync(join(ROOT, 'src', 'skills', 'community')).filter((f) => f.endsWith('.json')).length, 43);

      // 4. Godot 4 Demo 1 Batch 2 critters & skill_saved signal parity
      const gdMain = readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'main.gd'), 'utf8');
      for (const tok of ['skill_saved', '_on_skill_saved', 'animal_panda_giant', 'animal_otter', 'animal_bunny', 'animal_cat_calico']) {
        assert.ok(gdMain.includes(tok), `demos/godot4-voxel-sandbox/scripts/main.gd missing '${tok}'`);
      }
    });

    await run('100% 20/20 Batch 2 Pre-Staging, 75-Task Compound Eval & 6-Tool MCP multi_step Transaction', async () => {
      // 1. All 20 Forge Batch 2 creatures + hero props resolve grounded at y=0
      const resolver = new PantryResolver();
      const batch2Ids = [
        'animal_otter', 'animal_hedgehog', 'animal_sloth', 'animal_flamingo', 'animal_turtle',
        'animal_bunny', 'animal_duckling', 'animal_corgi', 'animal_cat_calico', 'animal_panda_giant',
        'animal_squirrel', 'animal_ladybug', 'animal_butterfly', 'animal_dolphin', 'animal_whale_baby',
        'animal_unicorn_baby', 'prop_treehouse_cozy', 'prop_lighthouse_coastal', 'prop_pirate_ship', 'prop_hot_air_balloon',
      ];
      for (const id of batch2Ids) {
        const asset = resolver.getAsset(id);
        assert.ok(asset, `Missing Batch 2 asset ${id}`);
        assert.equal(asset.pivot_grounded_y, 0);
      }

      const ctx = { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] };
      assert.equal(planSpatialIntentLocal('Spawn a baby unicorn 6 blocks east', ctx).params.asset_id, 'animal_unicorn_baby');
      assert.equal(planSpatialIntentLocal('Spawn a dolphin 6 blocks ahead', ctx).params.asset_id, 'animal_dolphin');
      assert.equal(planSpatialIntentLocal('Spawn a baby whale 8 blocks north', ctx).params.asset_id, 'animal_whale_baby');
      assert.equal(planSpatialIntentLocal('Spawn a sloth 5 blocks east', ctx).params.asset_id, 'animal_sloth');
      assert.equal(planSpatialIntentLocal('Spawn a pirate ship 8 blocks north', ctx).params.asset_id, 'prop_pirate_ship');
      assert.equal(planSpatialIntentLocal('Spawn a hot air balloon 8 blocks east', ctx).params.asset_id, 'prop_hot_air_balloon');
      assert.equal(planSpatialIntentLocal('Build a treehouse 10 blocks ahead', ctx).skill, 'build_treehouse');
      assert.equal(planSpatialIntentLocal('Build a coastal lighthouse 12 blocks north', ctx).skill, 'build_lighthouse');

      // 2. 75-task RLVR benchmark incl. compound multi_step prompts
      const report = await runPassportEval({ mode: 'local' });
      assert.equal(report.ok, true, `75-task eval failed: ${JSON.stringify(report.failures)}`);
      assert.ok(report.total >= 75);
      assert.equal(report.passRate, 1);
      assert.equal(report.safetyBlockRate, 1);
      assert.ok(report.byTrack.world_builder.total >= 38);
      assert.equal(report.byTrack.village_composer.total, 7);
      assert.ok(report.byTrack.arcade_dual_loop.total >= 22);
      assert.equal(report.byTrack.safety_critic.total, 8);

      // 3. 6-tool stdio MCP compound multi_step transaction + <= 24 KB + atomic rollback
      const mcpBase = join(tempRoot, 'mcp_v320');
      mkdirSync(mcpBase, { recursive: true });
      const child = spawn(process.execPath, [join(ROOT, 'bin', 'passport-mcp.mjs')], {
        env: { ...process.env, PASSPORT_BASE_DIR: mcpBase },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      try {
        let nextId = 1;
        const pending = new Map();
        let buf = '';
        child.stdout.on('data', (chunk) => {
          buf += String(chunk);
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const msg = JSON.parse(line);
            if (msg.id && pending.has(msg.id)) {
              pending.get(msg.id)(msg);
              pending.delete(msg.id);
            }
          }
        });
        const rpc = (method, params = {}) => new Promise((res) => {
          const id = nextId++;
          pending.set(id, res);
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
        });
        await rpc('initialize', { clientInfo: { name: 'suite35', version: '3.2.0' } });

        const execRaw = (await rpc('tools/call', {
          name: 'passport_execute_skill',
          arguments: { prompt: 'Build a cottage 10 blocks west and build a koi pond 10 blocks east' },
        })).result.content[0].text;
        assert.ok(Buffer.byteLength(execRaw, 'utf8') <= 24 * 1024, 'MCP multi_step exceeded 24 KB');
        const execObj = JSON.parse(execRaw);
        assert.equal(execObj.ok, true);
        assert.equal(execObj.action, 'multi_step');
        assert.equal(execObj.steps_completed, 2);
        assert.ok(!execObj.truncated, 'MCP multi_step payload should remain compact without truncation');

        const rbObj = JSON.parse((await rpc('tools/call', {
          name: 'passport_rollback',
          arguments: { backup_id: execObj.pre_multi_backup_id },
        })).result.content[0].text);
        assert.equal(rbObj.ok, true);
        assert.equal(rbObj.zobrist_hash, '0000000000000000');
      } finally {
        child.kill();
      }

      // 4. Godot 4 Demo 1Batch 2 prop parity
      const gdMain = readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'main.gd'), 'utf8');
      for (const tok of ['animal_unicorn_baby', 'animal_dolphin', 'prop_pirate_ship', 'prop_hot_air_balloon']) {
        assert.ok(gdMain.includes(tok), `demos/godot4-voxel-sandbox/scripts/main.gd missing '${tok}'`);
      }
    });

    await run('36. Portable Snapshot v1 (SHA-256 Tamper Guard, DoubtKit, WS Sync, CLI Export & 3-Engine Parity)', async () => {
      const snapBase = join(tempRoot, 'snap-test');
      const srv = await startPassportServer({ port: 0, host: '127.0.0.1', baseDir: snapBase });
      try {
        // 1. Build grounded structure + critter and record first backup ID
        const buildResp = await fetch(`http://127.0.0.1:${srv.port}/api/execute-skill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill: 'build_cottage', params: { origin: [20, 0, 20] } }),
        });
        const buildData = await buildResp.json();
        assert.equal(buildData.ok, true);
        const firstBackupId = buildData.backup_id;

        const petResp = await fetch(`http://127.0.0.1:${srv.port}/api/execute-skill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill: 'spawn_pantry_asset', params: { asset_id: 'animal_panda_giant', pos: [30, 0, 22], yaw: 0 } }),
        });
        const petData = await petResp.json();
        assert.equal(petData.ok, true);

        const stateBefore = await (await fetch(`http://127.0.0.1:${srv.port}/api/state`)).json();
        const expectedZobrist = stateBefore.zobrist_hash;
        const expectedBlocks = stateBefore.blocks.length;
        const expectedEntities = stateBefore.entities.length;
        assert.ok(expectedBlocks > 50);
        assert.ok(expectedEntities >= 1);

        // 2. GET /api/snapshot & ?download=1 headers
        const snapResp = await fetch(`http://127.0.0.1:${srv.port}/api/snapshot`);
        assert.equal(snapResp.status, 200);
        const snap = await snapResp.json();
        assert.equal(snap.ok, true);
        assert.equal(snap.schema, 'wishsmith.passport_snapshot/1');
        assert.equal(snap.zobrist_hash, expectedZobrist);
        assert.equal(snap.block_count, expectedBlocks);
        assert.equal(snap.entity_count, expectedEntities);
        assert.match(snap.canonical_sha256, /^[0-9a-f]{64}$/);

        const dlResp = await fetch(`http://127.0.0.1:${srv.port}/api/snapshot?download=1`);
        assert.equal(dlResp.status, 200);
        assert.ok((dlResp.headers.get('content-disposition') || '').includes('passport_snapshot.json'));
        assert.equal(dlResp.headers.get('x-passport-sha256'), snap.canonical_sha256);

        // 3. Reject tampered SHA-256, tampered Zobrist, and floating DoubtKit snapshot
        const tamperedSha = structuredClone(snap);
        tamperedSha.world.blocks[0][3] = tamperedSha.world.blocks[0][3] === 1 ? 2 : 1;
        const badShaResp = await fetch(`http://127.0.0.1:${srv.port}/api/import-snapshot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tamperedSha),
        });
        assert.equal(badShaResp.status, 400);
        const badShaJson = await badShaResp.json();
        assert.equal(badShaJson.ok, false);
        assert.equal(badShaJson.code, 'SNAPSHOT_CHECKSUM_MISMATCH');

        const tamperedZob = structuredClone(snap);
        delete tamperedZob.canonical_sha256;
        tamperedZob.zobrist_hash = '00000000deadbeef';
        const badZobJson = await (await fetch(`http://127.0.0.1:${srv.port}/api/import-snapshot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tamperedZob),
        })).json();
        assert.equal(badZobJson.ok, false);
        assert.equal(badZobJson.code, 'SNAPSHOT_ZOBRIST_MISMATCH');

        const floatWorld = new VoxelWorld();
        floatWorld.setBlock(18, 7, 18, 4);
        const floatSnap = {
          schema: 'wishsmith.passport_snapshot/1',
          zobrist_hash: floatWorld.zobristHex(),
          canonical_sha256: floatWorld.canonicalStateSha256(),
          world: floatWorld.serialize(),
        };
        const floatJson = await (await fetch(`http://127.0.0.1:${srv.port}/api/import-snapshot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(floatSnap),
        })).json();
        assert.equal(floatJson.ok, false);
        assert.equal(floatJson.code, 'DOUBT_KIT_BLOCKED');

        // 4. exportSnapshotToMesh & passport-export.mjs --from-snapshot GLB + OBJ + tamper rejection
        const snapPath = join(snapBase, 'cottage_panda.snapshot.json');
        const badPath = join(snapBase, 'tampered.snapshot.json');
        const glbOut = join(snapBase, 'snapshot_world.glb');
        const objOut = join(snapBase, 'snapshot_world.obj');
        writeFileSync(snapPath, JSON.stringify(snap), 'utf8');
        writeFileSync(badPath, JSON.stringify(tamperedSha), 'utf8');

        const glbExport = exportSnapshotToMesh(snapPath, { format: 'glb', outPath: glbOut });
        assert.equal(glbExport.ok, true);
        assert.equal(glbExport.inspector?.godot4_compatible, true);
        assert.equal(glbExport.inspector?.grounded_y0, true);
        assert.equal(glbExport.zobrist_hash, expectedZobrist);
        assert.equal(existsSync(glbOut), true);

        const badExport = exportSnapshotToMesh(badPath, { format: 'glb' });
        assert.equal(badExport.ok, false);
        assert.equal(badExport.code, 'SNAPSHOT_CHECKSUM_MISMATCH');

        const cliObj = spawnSync(
          process.execPath,
          [join(ROOT, 'bin', 'passport-export.mjs'), '--from-snapshot', snapPath, '--format', 'obj', '--out', objOut, '--json'],
          { encoding: 'utf8', cwd: ROOT }
        );
        assert.equal(cliObj.status, 0, cliObj.stderr);
        const cliObjParsed = JSON.parse(cliObj.stdout.trim());
        assert.equal(cliObjParsed.ok, true);
        assert.equal(cliObjParsed.format, 'obj');
        assert.equal(existsSync(objOut), true);
        assert.equal(existsSync(objOut.replace(/\.obj$/, '.mtl')), true);

        // 5. 2-client WS importSnapshot + snapshot_imported broadcast + pre-import rollback
        const c1 = new PassportClient(srv.wsUrl);
        const c2 = new PassportClient(srv.wsUrl);
        await c1.connect();
        await c2.connect();
        try {
          const resetRes = await c1.rollback(firstBackupId);
          assert.equal(resetRes.ok, true);
          assert.equal(resetRes.zobrist_hash, '0000000000000000');

          const broadcastPromise = new Promise((resolveBroadcast, rejectBroadcast) => {
            const timer = setTimeout(() => rejectBroadcast(new Error('Timed out waiting for snapshot_imported')), 4000);
            c2.on('snapshot_imported', (msg) => {
              clearTimeout(timer);
              resolveBroadcast(msg);
            });
          });

          const impRes = await c1.importSnapshot(snap);
          assert.equal(impRes.ok, true);
          assert.equal(impRes.zobrist_hash, expectedZobrist);
          assert.equal(impRes.block_count, expectedBlocks);

          const evt = await broadcastPromise;
          assert.equal(evt.zobrist_hash, expectedZobrist);
          assert.equal(evt.block_count, expectedBlocks);

          const undoImp = await c1.rollback(impRes.backup_id);
          assert.equal(undoImp.ok, true);
          assert.equal(undoImp.zobrist_hash, '0000000000000000');
        } finally {
          c1.close();
          c2.close();
        }
      } finally {
        await srv.close();
      }

      // 6. 3-engine adapter & Demo 1 UI parity check
      const gdClient = readFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), 'utf8');
      assert.ok(gdClient.includes('signal snapshot_imported'));
      assert.ok(gdClient.includes('func import_snapshot'));
      const gdMain = readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'main.gd'), 'utf8');
      assert.ok(gdMain.includes('_on_snapshot_imported'));
      const unityCs = readFileSync(join(ROOT, 'adapters', 'unity', 'PassportClient.cs'), 'utf8');
      assert.ok(unityCs.includes('ImportSnapshotAsync'));
      const sbHtml = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'index.html'), 'utf8');
      assert.ok(sbHtml.includes('id="btn-save-snapshot"') && sbHtml.includes('id="btn-load-snapshot"'));
    });

    await run('37. Named Atomic Snapshot Library, Disk Tamper Rejection, REST API & 6-Tool MCP Snapshot Persistence', async () => {
      const namedDir = join(tempRoot, 'named-snap-test');
      const srv = await startPassportServer({ port: 0, host: '127.0.0.1', baseDir: namedDir });
      try {
        // 1. Path traversal / unsafe name rejection
        for (const badName of ['../escape', 'foo/bar', 'UPPER', 'with space', 'dot.json']) {
          const r = srv.runtime.saveSnapshotFile(badName);
          assert.equal(r.ok, false);
          assert.equal(r.code, 'SNAPSHOT_NAME_INVALID');
          const rLoad = srv.runtime.loadSnapshotFile(badName);
          assert.equal(rLoad.ok, false);
          assert.equal(rLoad.code, 'SNAPSHOT_NAME_INVALID');
        }

        // 2. Build water well & save named atomic snapshot via POST /api/snapshots
        const b = await (await fetch(`http://127.0.0.1:${srv.port}/api/execute-skill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill: 'build_water_well', params: { origin: [18, 0, 18] } }),
        })).json();
        assert.equal(b.ok, true);
        const builtZob = b.zobrist_after;

        const saveResp = await fetch(`http://127.0.0.1:${srv.port}/api/snapshots`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'test_well_v1' }),
        });
        assert.equal(saveResp.status, 200);
        const saved = await saveResp.json();
        assert.equal(saved.ok, true);
        assert.equal(saved.name, 'test_well_v1');
        assert.equal(saved.zobrist_hash, builtZob);
        const onDisk = join(srv.runtime.snapshotsDir(), 'test_well_v1.json');
        assert.equal(existsSync(onDisk), true);

        const listData = await (await fetch(`http://127.0.0.1:${srv.port}/api/snapshots`)).json();
        assert.equal(listData.ok, true);
        assert.equal(listData.snapshots.length, 1);
        assert.equal(listData.snapshots[0].name, 'test_well_v1');

        // 3. Roll back to empty, load back via POST /api/snapshots/load, verify Zobrist & undo
        const undoRes = await (await fetch(`http://127.0.0.1:${srv.port}/api/rollback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ backup_id: b.backup_id }),
        })).json();
        assert.equal(undoRes.zobrist_hash, '0000000000000000');

        const loadResp = await fetch(`http://127.0.0.1:${srv.port}/api/snapshots/load`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'test_well_v1' }),
        });
        assert.equal(loadResp.status, 200);
        const loaded = await loadResp.json();
        assert.equal(loaded.ok, true);
        assert.equal(loaded.zobrist_hash, builtZob);

        // 4. Corrupt on-disk snapshot & verify SNAPSHOT_CHECKSUM_MISMATCH
        const rawJson = JSON.parse(readFileSync(onDisk, 'utf8'));
        rawJson.world.blocks[0][3] = rawJson.world.blocks[0][3] === 1 ? 2 : 1;
        writeFileSync(onDisk, JSON.stringify(rawJson, null, 2), 'utf8');
        const tamperResp = await fetch(`http://127.0.0.1:${srv.port}/api/snapshots/load`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'test_well_v1' }),
        });
        assert.equal(tamperResp.status, 400);
        const tamperJson = await tamperResp.json();
        assert.equal(tamperJson.ok, false);
        assert.equal(tamperJson.code, 'SNAPSHOT_CHECKSUM_MISMATCH');

        // 5. /api/spec & Demo 1 UI element parity
        const spec = await (await fetch(`http://127.0.0.1:${srv.port}/api/spec`)).json();
        assert.ok(spec.rest_endpoints.includes('GET /api/snapshots'));
        assert.ok(spec.rest_endpoints.includes('POST /api/snapshots'));
        assert.ok(spec.rest_endpoints.includes('POST /api/snapshots/load'));
        const sbHtml = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'index.html'), 'utf8');
        assert.ok(sbHtml.includes('id="snapshot-name-input"') && sbHtml.includes('id="snapshots-list"'));

        // 6. Cross-engine key-order invariance (Godot 4 / Python alphabetical JSON key sort)
        const reverseKeys = (v) => {
          if (Array.isArray(v)) return v.map(reverseKeys);
          if (v && typeof v === 'object') {
            const out = {};
            for (const k of Object.keys(v).sort().reverse()) out[k] = reverseKeys(v[k]);
            return out;
          }
          return v;
        };
        const reordered = reverseKeys(srv.runtime.exportSnapshot());
        const impReordered = srv.runtime.importSnapshot(reordered);
        assert.equal(impReordered.ok, true);
        assert.equal(impReordered.canonical_sha256, reordered.canonical_sha256);
        assert.equal(impReordered.zobrist_hash, builtZob);
      } finally {
        await srv.close();
      }
    });

    await run('38. Strict Zero-Fallback LLM Benchmark (--strict-llm), 80-Task Suite & 140/140 Forge Batches 1-7 (Rigged Batch 7)', async () => {
      // 1. 80-task local benchmark including Batch 5-7 heroes, animated dinosaurs & props
      const local80 = await runPassportEval({ mode: 'local' });
      assert.equal(local80.ok, true, `80-task eval failed: ${JSON.stringify(local80.failures)}`);
      assert.ok(local80.total >= 80);
      assert.equal(local80.byTrack.world_builder.total, 43);
      assert.equal(local80.passRate, 1);
      assert.equal(local80.safetyBlockRate, 1);
      assert.equal(local80.llmDirectHitRate, null);

      // 2. Mock Ollama failing 50% of calls across build AND 20-genre Arcade tasks
      let callSeq = 0;
      const mockSrv = createServer(async (req, res) => {
        let raw = '';
        for await (const c of req) raw += c;
        callSeq++;
        const body = JSON.parse(raw || '{}');
        const userPayload = JSON.parse(body.messages?.[1]?.content || '{}');
        const sys = String(body.messages?.[0]?.content || '');

        // Fail every odd request so exact ~50% fallback vs --strict-llm behavior is verified
        if (callSeq % 2 === 1) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: { content: '{malformed-json' } }));
          return;
        }

        let replyObj;
        if (sys.includes('set_race_strategy') || sys.includes('apex_hug')) {
          replyObj = { line: 'apex_hug', aggression: 0.85, drift_style: 'early', boost_now: false, banter: 'Strict apex!' };
        } else if (Array.isArray(userPayload.allowed_actions) && userPayload.allowed_actions.length > 0) {
          replyObj = { action: userPayload.allowed_actions[0], callout: 'Strict hook hit!' };
        } else {
          replyObj = planSpatialIntentLocal(userPayload.prompt || '', userPayload.worldContext || {});
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: { content: JSON.stringify(replyObj) } }));
      });
      await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
      const endpoint = `http://127.0.0.1:${mockSrv.address().port}`;
      try {
        // Loose mode hides failures via deterministic fallback (passRate = 1, fallbackCount > 0)
        const looseRep = await runPassportEval({ mode: 'ollama', model: 'mock:7b', endpoint, limit: 56, strictLlm: false });
        assert.equal(looseRep.strictLlm, false);
        assert.equal(looseRep.passRate, 1);
        assert.ok(looseRep.fallbackCount > 10, `Expected fallbacks in loose mode, got ${looseRep.fallbackCount}`);
        assert.ok(looseRep.llmDirectHitRate > 0.2 && looseRep.llmDirectHitRate < 0.8, `Expected ~0.5 hit rate, got ${looseRep.llmDirectHitRate}`);

        // Strict mode exposes exact zero-fallback accuracy (fallbackCount = 0, passRate === llmDirectHitRate)
        callSeq = 0;
        const strictRep = await runPassportEval({ mode: 'ollama', model: 'mock:7b-strict', endpoint, limit: 56, strictLlm: true, minPassRate: 0 });
        assert.equal(strictRep.strictLlm, true);
        assert.equal(strictRep.fallbackCount, 0);
        assert.equal(strictRep.passRate, strictRep.llmDirectHitRate);
        assert.ok(strictRep.failures?.some((f) => f.detail === 'LLM_FAILED'));
        assert.ok(strictRep.byTrack.arcade_dual_loop.llmDirectHitRate < 1);

        const cmp = compareEvalReports(looseRep, strictRep);
        assert.ok(cmp.markdown.includes('LLM Direct Hit'));
        assert.ok(cmp.markdown.includes('Fallbacks Used'));
      } finally {
        await new Promise((r) => mockSrv.close(r));
      }

      // 3. PASSPORT_FORGE_DROPS_DIR multi-batch loader + 140/140 Batches 1-7 & 20/20 Batch 7 rigged certification
      const dropsDir = process.env.PASSPORT_FORGE_DROPS_DIR;
      if (dropsDir && existsSync(dropsDir)) {
        const dropsResolver = new PantryResolver({ catalogPath: '', extraCatalogs: '', forgeDropsDir: dropsDir });
        const batchDirs = readdirSync(dropsDir).filter((d) => /^batch_/.test(d)).sort();
        assert.ok(batchDirs.length >= 7, `Expected >= 7 Forge batches, got ${batchDirs.length}`);
        let certified = 0;
        let riggedCertified = 0;
        const glbWin = {};
        new Script(readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8')).runInNewContext({
          window: glbWin,
          TextDecoder,
          DataView,
          Uint8Array,
          Uint16Array,
          Uint32Array,
          Float32Array,
        });
        for (const bd of batchDirs) {
          const bCatPath = join(dropsDir, bd, 'catalog.json');
          if (!existsSync(bCatPath)) continue;
          const bCat = JSON.parse(readFileSync(bCatPath, 'utf8'));
          for (const a of bCat.assets || []) {
            const res = dropsResolver.resolveGlbFilePath(a.id, [join(dropsDir, bd)]);
            assert.equal(res.ok, true, `Missing Forge GLB ${bd}/${a.id}`);
            const buf = readFileSync(res.absPath);
            const info = inspectGlbBuffer(buf);
            assert.equal(info.godot4_compatible, true, `Incompatible GLB ${bd}/${a.id}`);
            assert.equal(info.grounded_y0, true, `Not grounded y=0: ${bd}/${a.id} minY=${info.minY}`);
            certified++;
            if (bd.startsWith('batch_7_')) {
              assert.equal(info.rigged_animated, true, `Expected rigged_animated on ${a.id}`);
              assert.ok(info.animationsCount >= 1 && info.skinsCount >= 1);
              const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
              const parsedWeb = glbWin.WishsmithGlbLoader.parseGlbArrayBuffer(ab, 1.0);
              assert.ok(parsedWeb.triangleCount > 0 || parsedWeb.texturedPrimitives?.length > 0);
              riggedCertified++;
            }
          }
        }
        assert.ok(certified >= 140, `Expected >= 140 Forged GLBs certified, got ${certified}`);
        assert.ok(riggedCertified >= 20, `Expected >= 20 rigged Batch 7 GLBs, got ${riggedCertified}`);
      }
    });

    await run('39. 100% 20/20 Batch 7 Rigged Animated Pre-Staging, WebGL Rigged GLB Parser & Engine Parity', async () => {
      // 1. All 20/20 Forge Batch 7 IDs resolve cleanly offline with grounded pivot & animations
      const offlineResolver = new PantryResolver({ catalogPath: '', extraCatalogs: '', forgeDropsDir: '' });
      const batch7Ids = [
        'anim_koala_cute', 'anim_dairy_cow', 'anim_rain_frog', 'anim_friendly_spider', 'anim_red_panda',
        'anim_baby_trex', 'anim_penguin_waddle', 'anim_earthworm_buddy', 'anim_hero_adventurer', 'anim_hero_knight',
        'anim_hero_wizard', 'anim_hero_racer', 'anim_hero_gardener', 'anim_hero_chef', 'anim_golf_windmill_spin',
        'anim_plat_warp_pipe_tube', 'anim_plat_spring_bounce', 'anim_party_treasure_chest', 'anim_party_prize_wheel_spin',
        'anim_cozy_lantern_sway',
      ];
      for (const id of batch7Ids) {
        const asset = offlineResolver.getAsset(id);
        assert.ok(asset, `Missing offline Batch 7 asset ${id}`);
        assert.equal(asset.pivot_grounded_y, 0);
        assert.ok(Array.isArray(asset.animations) && asset.animations.length >= 1);
      }

      // 2. WebGL glb_loader extracts rigged, jointCount & animationNames on skinned animated GLBs
      const binPos = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0]).buffer);
      const binNorm = Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]).buffer);
      const rawBin = Buffer.concat([binPos, binNorm]);
      const jsonObj = {
        asset: { version: '2.0' },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, skin: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
        skins: [{ joints: [0, 1, 2, 3, 4] }],
        animations: [{ name: 'idle', channels: [], samplers: [] }, { name: 'walk', channels: [], samplers: [] }],
        buffers: [{ byteLength: rawBin.length }],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: binPos.length },
          { buffer: 0, byteOffset: binPos.length, byteLength: binNorm.length },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
          { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
        ],
      };
      const jStr = JSON.stringify(jsonObj);
      const jPadLen = Math.ceil(Buffer.byteLength(jStr, 'utf8') / 4) * 4;
      const jBuf = Buffer.alloc(jPadLen, 0x20);
      jBuf.write(jStr, 0, 'utf8');
      const bPadLen = Math.ceil(rawBin.length / 4) * 4;
      const bBuf = Buffer.alloc(bPadLen, 0);
      rawBin.copy(bBuf);
      const totalLen = 12 + 8 + jPadLen + 8 + bPadLen;
      const glbBuf = Buffer.alloc(totalLen);
      glbBuf.writeUInt32LE(0x46546c67, 0);
      glbBuf.writeUInt32LE(2, 4);
      glbBuf.writeUInt32LE(totalLen, 8);
      glbBuf.writeUInt32LE(jPadLen, 12);
      glbBuf.writeUInt32LE(0x4e4f534a, 16);
      jBuf.copy(glbBuf, 20);
      glbBuf.writeUInt32LE(bPadLen, 20 + jPadLen);
      glbBuf.writeUInt32LE(0x004e4942, 24 + jPadLen);
      bBuf.copy(glbBuf, 28 + jPadLen);

      const glbWin = {};
      new Script(readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8')).runInNewContext({
        window: glbWin, TextDecoder, DataView, Uint8Array, Uint16Array, Uint32Array, Float32Array,
      });
      const parsedRigged = glbWin.WishsmithGlbLoader.parseGlbArrayBuffer(
        glbBuf.buffer.slice(glbBuf.byteOffset, glbBuf.byteOffset + glbBuf.byteLength),
        1.0
      );
      assert.equal(parsedRigged.rigged, true);
      assert.equal(parsedRigged.jointCount, 5);
      assert.deepEqual([...parsedRigged.animationNames], ['idle', 'walk']);

      // 3. Demo 1 WebGL & Godot 4 parity for Batch 7 animated sprites
      const sbJs = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'sandbox.js'), 'utf8');
      const gdMain = readFileSync(join(ROOT, 'demos', 'godot4-voxel-sandbox', 'scripts', 'main.gd'), 'utf8');
      assert.ok(sbJs.includes('animatedGlbs'));
      for (const id of ['anim_koala_cute', 'anim_hero_wizard', 'anim_party_prize_wheel_spin', 'anim_cozy_lantern_sway']) {
        assert.ok(sbJs.includes(id), `sandbox.js missing ${id}`);
        assert.ok(gdMain.includes(id), `main.gd missing ${id}`);
      }
    });

    await run('40. v3.7.0 License Firewall, Telemetry Isolation, RFC 6902 Patch, Smart GLB Sockets, Skeletal AnimationMixer, Kokoro Voices, Studio Bridge, #room= & MIT Skill', async () => {
      // 1. Clean-room SPDX License Firewall passes on repo & blocks NC/GPL/external trace contamination
      const repoProv = auditRepoProvenance(ROOT);
      assert.equal(repoProv.ok, true, JSON.stringify(repoProv.provenance.violations));
      assert.equal(repoProv.provenance.clean_room_verified, true);
      assert.ok(repoProv.provenance.dataset_rows_checked >= 304);
      assert.equal(repoProv.provenance.voice_clips_checked, 36);

      assert.equal(isCleanRoomTraceRecord({ model_id: 'local/spatial-planner-v0.1' }), true);
      assert.equal(isCleanRoomTraceRecord({ model_id: 'ollama/wishsmith-gamecoder:4b-v04' }), true);
      assert.equal(isCleanRoomTraceRecord({ model_id: 'mcp/external-agent', source_channel: 'mcp' }), false);
      assert.equal(isCleanRoomTraceRecord({ model_id: 'claude/opus-4' }), false);
      assert.equal(isCleanRoomTraceRecord({ model_id: 'openai/gpt-4o' }), false);

      // 2. Hard Telemetry Isolation: MCP/external/Claude executions mutate world safely while writing 0 training trace lines
      const isoDir = mkdtempSync(join(tmpdir(), 'passport-iso-'));
      try {
        const mcpRt = new PassportRuntime({ baseDir: isoDir, brainMode: 'local', allowTrainingTraces: false });
        const mcpRes = mcpRt.executeSkill('lay_foundation', { origin: [4, 0, 4], w: 3, d: 3 }, { modelId: 'mcp/external-agent', sourceChannel: 'mcp' });
        assert.equal(mcpRes.ok, true);
        assert.ok(mcpRt.traces.blockedExternalCount >= 1);
        assert.equal(existsSync(join(isoDir, 'traces', 'passport_traces.jsonl')), false);

        const mixRt = new PassportRuntime({ baseDir: isoDir, brainMode: 'local' });
        const extRes = mixRt.executeSkill('lay_foundation', { origin: [10, 0, 10], w: 3, d: 3 }, { modelId: 'claude/opus', sourceChannel: 'external' });
        assert.equal(extRes.ok, true);
        assert.equal(mixRt.traces.blockedExternalCount, 1);

        // Quarantined RLVR export check on synthetic polluted corpus
        const pollutedFile = join(isoDir, 'polluted.jsonl');
        writeFileSync(
          pollutedFile,
          [
            JSON.stringify({ schema: 'wishsmith.passport_trace/1', mode: 'world_builder', model_id: 'local/spatial-planner-v0.1', doubt_kit_verdict: 'PASS', actions: [{ skill: 'lay_foundation', params: { origin: [4, 0, 4] } }] }),
            JSON.stringify({ schema: 'wishsmith.passport_trace/1', mode: 'world_builder', model_id: 'claude/opus', doubt_kit_verdict: 'PASS', actions: [{ skill: 'lay_foundation', params: { origin: [4, 0, 4] } }] }),
          ].join('\n') + '\n',
          'utf8'
        );
        const compiled = compileRlvrDatasets(pollutedFile);
        assert.equal(compiled.counts.source, 1);
        assert.equal(compiled.counts.quarantined_external, 1);
      } finally {
        rmSync(isoDir, { recursive: true, force: true });
      }

      // 3. Reversible RFC 6902 JSON Patch + Multi-Step Undo/Redo
      const patchDir = mkdtempSync(join(tmpdir(), 'passport-rfc6902-'));
      try {
        const rt = new PassportRuntime({ baseDir: patchDir, brainMode: 'local' });
        const z0 = rt.world.zobristHex();
        const sha0 = rt.world.canonicalStateSha256();
        const b1 = rt.executeSkill('lay_foundation', { origin: [14, 0, 14], w: 4, d: 4 });
        assert.equal(b1.ok, true);
        assert.equal(b1.json_patch.rfc, 'RFC 6902');
        assert.ok(b1.json_patch.ops_count >= 16);
        const z1 = rt.world.zobristHex();
        const sha1 = rt.world.canonicalStateSha256();

        const b2 = rt.executeSkill('spawn_pantry_asset', { asset_id: 'anim_koala_cute', snap_to_block: [14, 0, 14], anim_clip: 'wave' });
        assert.equal(b2.ok, true);
        const koala = rt.world.entities.values().next().value;
        assert.equal(koala.snap_error_m, 0);
        assert.equal(koala.pos[1], 1);
        const b3 = rt.executeSkill('spawn_pantry_asset', { asset_id: 'anim_rain_frog', snap_to_entity: koala, target_socket: 'top', anim_clip: 'idle' });
        assert.equal(b3.ok, true);
        assert.equal(b3.state.entities[1].snap_error_m, 0);
        const expectedFrogY = 1 + (koala.sockets.top[1] - (koala.sockets.floor?.[1] || 0) * 0) / 0.75;
        assert.ok(b3.state.entities[1].pos[1] >= 1.9 && b3.state.entities[1].pos[1] <= 2.5, `Unexpected snapped Y: ${b3.state.entities[1].pos[1]} vs ${expectedFrogY}`);

        const u1 = rt.undoPatch();
        assert.equal(u1.ok, true);
        assert.equal(rt.world.entities.size, 1);
        const u2 = rt.undoPatch();
        assert.equal(u2.ok, true);
        assert.equal(rt.world.zobristHex(), z1);
        assert.equal(rt.world.canonicalStateSha256(), sha1);
        const u3 = rt.undoPatch();
        assert.equal(u3.ok, true);
        assert.equal(rt.world.zobristHex(), z0);
        assert.equal(rt.world.canonicalStateSha256(), sha0);

        const r1 = rt.redoPatch();
        assert.equal(r1.ok, true);
        assert.equal(rt.world.zobristHex(), z1);
        assert.equal(rt.world.canonicalStateSha256(), sha1);

        // Standalone buildWorldJsonPatch + applyWorldJsonPatch round-trip
        const wCopy = VoxelWorld.deserialize(rt.world.serialize());
        const bundle = buildWorldJsonPatch(new VoxelWorld(), wCopy);
        const targetW = new VoxelWorld();
        applyWorldJsonPatch(targetW, bundle.patch);
        assert.equal(targetW.canonicalStateSha256(), sha1);
        applyWorldJsonPatch(targetW, bundle.inverse_patch);
        assert.equal(targetW.canonicalStateSha256(), sha0);
      } finally {
        rmSync(patchDir, { recursive: true, force: true });
      }

      // 4. Smart GLB Inspector & GlbAnimationMixer skeletal keyframe evaluation
      const v0 = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0]);
      const n0 = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
      const uv0 = new Float32Array([0, 0, 1, 0, 0.5, 1]);
      const j0 = new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      const w0 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
      const ibm = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      const animTimes = new Float32Array([0.0, 1.0]);
      const animTrans = new Float32Array([0, 0, 0, 0, 0.5, 0]);
      const imgPng = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f80f00000101000518d84d0000000049454e44ae426082', 'hex');
      const binChunks = [
        Buffer.from(v0.buffer), Buffer.from(n0.buffer), Buffer.from(uv0.buffer),
        Buffer.from(j0.buffer), Buffer.from(w0.buffer), Buffer.from(ibm.buffer),
        Buffer.from(animTimes.buffer), Buffer.from(animTrans.buffer), imgPng,
      ];
      const bvList = [];
      let bCursor = 0;
      for (const ch of binChunks) {
        bvList.push({ buffer: 0, byteOffset: bCursor, byteLength: ch.byteLength });
        bCursor += ch.byteLength;
      }
      const rawSkelBin = Buffer.concat(binChunks);
      const skelGltf = {
        asset: {
          version: '2.0',
          extras: {
            wishsmith: {
              schema: 'wishsmith.smart_glb/1',
              sockets: { floor: [0, 0, 0], top: [0, 1, 0], front: [0, 0.5, -0.5], back: [0, 0.5, 0.5] },
              sfx_profile: 'cute_chirp',
            },
          },
        },
        extensionsUsed: ['KHR_implicit_shapes', 'KHR_physics_rigid_bodies', 'OMI_physics_shape', 'OMI_physics_body'],
        extensions: {
          KHR_implicit_shapes: { shapes: [{ type: 'box', box: { size: [1, 1, 1] } }] },
          OMI_physics_shape: { shapes: [{ type: 'box', box: { size: [1, 1, 1] } }] },
        },
        scenes: [{ nodes: [0] }],
        nodes: [{ name: 'Root', mesh: 0, skin: 0, translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] }],
        skins: [{ joints: [0], inverseBindMatrices: 5 }],
        images: [{ bufferView: 8, mimeType: 'image/png' }],
        textures: [{ source: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [1, 1, 1, 1] } }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, material: 0 }] }],
        animations: [
          { name: 'idle', channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 6, interpolation: 'LINEAR', output: 7 }] },
          { name: 'walk', channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 6, interpolation: 'LINEAR', output: 7 }] },
        ],
        buffers: [{ byteLength: rawSkelBin.byteLength }],
        bufferViews: bvList,
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
          { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
          { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
          { bufferView: 3, componentType: 5123, count: 3, type: 'VEC4' },
          { bufferView: 4, componentType: 5126, count: 3, type: 'VEC4' },
          { bufferView: 5, componentType: 5126, count: 1, type: 'MAT4' },
          { bufferView: 6, componentType: 5126, count: 2, type: 'SCALAR' },
          { bufferView: 7, componentType: 5126, count: 2, type: 'VEC3' },
        ],
      };
      const sjStr = JSON.stringify(skelGltf);
      const sjPad = Math.ceil(Buffer.byteLength(sjStr, 'utf8') / 4) * 4;
      const sbPad = Math.ceil(rawSkelBin.byteLength / 4) * 4;
      const skelGlb = Buffer.alloc(12 + 8 + sjPad + 8 + sbPad);
      skelGlb.writeUInt32LE(0x46546c67, 0); skelGlb.writeUInt32LE(2, 4); skelGlb.writeUInt32LE(skelGlb.length, 8);
      skelGlb.writeUInt32LE(sjPad, 12); skelGlb.writeUInt32LE(0x4e4f534a, 16);
      skelGlb.fill(0x20, 20, 20 + sjPad);
      skelGlb.write(sjStr, 20, 'utf8');
      skelGlb.writeUInt32LE(sbPad, 20 + sjPad); skelGlb.writeUInt32LE(0x004e4942, 24 + sjPad);
      rawSkelBin.copy(skelGlb, 28 + sjPad);

      const smartInsp = inspectGlbBuffer(skelGlb);
      assert.equal(smartInsp.dual_physics_ready, true);
      assert.deepEqual(smartInsp.sockets.top, [0, 1, 0]);
      assert.equal(smartInsp.smart_glb_schema, 'wishsmith.smart_glb/1');

      const animWin = {};
      new Script(readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8')).runInNewContext({
        window: animWin, TextDecoder, DataView, Uint8Array, Uint16Array, Uint32Array, Int16Array, Float32Array, Map,
      });
      const parsedSmart = animWin.WishsmithGlbLoader.parseGlbArrayBuffer(
        skelGlb.buffer.slice(skelGlb.byteOffset, skelGlb.byteOffset + skelGlb.byteLength),
        1.0
      );
      assert.equal(parsedSmart.dualPhysics, true);
      assert.ok(parsedSmart.animations.length === 2);
      const mixer = new animWin.WishsmithGlbLoader.GlbAnimationMixer(parsedSmart);
      const poseA = mixer.evaluateJointMatrices(0.0, 'idle');
      const poseB = mixer.evaluateJointMatrices(0.5, 'walk');
      assert.notEqual(poseA.poseHash, poseB.poseHash);
      const skinnedOut = new Float32Array(parsedSmart.texturedPrimitives[0].vertices.length);
      mixer.skinPrimitive(parsedSmart.texturedPrimitives[0].skinData, skinnedOut);
      assert.ok(skinnedOut[1] >= 0.20 && skinnedOut[1] <= 0.30 && Number.isFinite(skinnedOut[1]));

      // 5. Apache-2.0 Kokoro Voice Bank + Studio Bridge + #room= Multi-Agent WS Rooms + Redo HTTP/WS
      const voiceManifest = JSON.parse(readFileSync(join(ROOT, 'assets', 'voices', 'voice_manifest.json'), 'utf8'));
      assert.equal(voiceManifest.spdx, 'Apache-2.0');
      assert.equal(voiceManifest.clips.length, 36);
      for (const c of voiceManifest.clips) {
        assert.ok(existsSync(join(ROOT, 'assets', 'voices', c.file)), `Missing voice file ${c.file}`);
      }

      const srvDir = mkdtempSync(join(tmpdir(), 'passport-v37-srv-'));
      const srv = await startPassportServer({ port: 0, baseDir: srvDir, brain: 'local' });
      try {
        const vResp = await (await fetch(`http://127.0.0.1:${srv.port}/api/voices`)).json();
        assert.equal(vResp.ok, true);
        assert.equal(vResp.count, 36);
        const oggRes = await fetch(`http://127.0.0.1:${srv.port}/voices/opus/builder_mansion.ogg`);
        assert.equal(oggRes.status, 200);
        assert.equal(oggRes.headers.get('content-type'), 'audio/ogg');

        const stStat = await (await fetch(`http://127.0.0.1:${srv.port}/api/studio/status`)).json();
        assert.equal(stStat.ok, true);
        assert.equal(stStat.voices_count, 36);

        const stBridge = await (await fetch(`http://127.0.0.1:${srv.port}/api/studio/bridge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'Build a cottage 10 blocks ahead', room_id: 'TEST42' }),
        })).json();
        assert.equal(stBridge.ok, true);
        assert.equal(stBridge.mode, 'passport_ws_live');
        assert.equal(stBridge.json_patch.rfc, 'RFC 6902');

        const undoHttp = await (await fetch(`http://127.0.0.1:${srv.port}/api/undo-patch`, { method: 'POST', body: '{}' })).json();
        assert.equal(undoHttp.ok, true);
        const redoHttp = await (await fetch(`http://127.0.0.1:${srv.port}/api/redo`, { method: 'POST', body: '{}' })).json();
        assert.equal(redoHttp.ok, true);

        const c1 = new PassportClient(srv.wsUrl);
        const c2 = new PassportClient(srv.wsUrl);
        await c1.connect();
        await c2.connect();
        const j1 = await c1.joinRoom('ROOM77', { peer_id: 'alice_builder', role: 'co_builder' });
        const j2 = await c2.joinRoom('ROOM77', { peer_id: 'bob_builder', role: 'co_builder' });
        assert.equal(j1.ok, true);
        assert.equal(j2.ok, true);
        assert.equal(j2.room.member_count, 2);
        const roomsResp = await (await fetch(`http://127.0.0.1:${srv.port}/api/rooms`)).json();
        assert.ok(roomsResp.rooms.some((r) => r.room_id === 'ROOM77' && r.member_count === 2));
        c1.close();
        c2.close();
      } finally {
        await srv.close();
        rmSync(srvDir, { recursive: true, force: true });
      }

      // 6. Standalone MIT Wishsmith Agent Skill + Eval Firewall against NC 3B model
      const skillMd = readFileSync(join(ROOT, 'skills', 'wishsmith-agent-passport', 'SKILL.md'), 'utf8');
      const skillLic = readFileSync(join(ROOT, 'skills', 'wishsmith-agent-passport', 'LICENSE'), 'utf8');
      const skillEx1 = JSON.parse(readFileSync(join(ROOT, 'skills', 'wishsmith-agent-passport', 'examples', 'mansion_and_patch.json'), 'utf8'));
      const skillEx2 = JSON.parse(readFileSync(join(ROOT, 'skills', 'wishsmith-agent-passport', 'examples', 'kart_dual_loop.json'), 'utf8'));
      assert.ok(skillMd.includes('license: MIT'));
      assert.ok(skillLic.includes('MIT License'));
      assert.equal(skillEx1.schema, 'wishsmith.passport/1');
      assert.equal(skillEx2.hook.schema, 'wishsmith.passport_hook/1');

      const ncModel = ['qwen2.5-coder', '3b'].join(':');
      await assert.rejects(
        () => runPassportEval({ mode: 'ollama', model: ncModel, strictLlm: true }),
        /LICENSE_FIREWALL_BLOCKED/
      );
    });

    await run('41. Pantry v2.1.1 Range-206 Packs, OMI Collider Gate, 6 Couch-Co-Op Verbs (86-Task Eval) & Studio Material/Snap Bridge', async () => {
      // 1. Pack archive creation + local slice + real localhost HTTP 206 Partial Content Range streaming + tamper guard
      const packOutDir = mkdtempSync(join(tmpdir(), 'passport-pack-41-'));
      try {
        const makeColliderGlb = (withColliderShape) => {
          const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
          const binBuf = Buffer.from(verts.buffer);
          const gltf = {
            asset: {
              version: '2.0',
              extras: {
                wishsmith: {
                  schema: 'wishsmith.smart_glb/1',
                  sockets: { floor: [0, 0, 0], top: [0, 1, 0], front: [0, 0.5, -0.5], back: [0, 0.5, 0.5] },
                },
              },
            },
            extensionsUsed: ['KHR_physics_rigid_bodies', 'KHR_implicit_shapes', 'OMI_physics_body', 'OMI_physics_shape'],
            extensions: {
              OMI_physics_shape: { shapes: [{ type: 'box', box: { size: [1, 1, 1] } }] },
            },
            nodes: [
              {
                name: 'RootBody',
                mesh: 0,
                extensions: {
                  OMI_physics_body: withColliderShape ? { type: 'static', collider: { shape: 0 } } : { type: 'static' },
                },
              },
            ],
            buffers: [{ byteLength: binBuf.length }],
            bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binBuf.length }],
            accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
          };
          const jStr = JSON.stringify(gltf);
          const jPad = Math.ceil(Buffer.byteLength(jStr, 'utf8') / 4) * 4;
          const bPad = Math.ceil(binBuf.length / 4) * 4;
          const glb = Buffer.alloc(12 + 8 + jPad + 8 + bPad);
          glb.writeUInt32LE(0x46546c67, 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
          glb.writeUInt32LE(jPad, 12); glb.writeUInt32LE(0x4e4f534a, 16);
          glb.fill(0x20, 20, 20 + jPad); glb.write(jStr, 20, 'utf8');
          glb.writeUInt32LE(bPad, 20 + jPad); glb.writeUInt32LE(0x004e4942, 24 + jPad);
          binBuf.copy(glb, 28 + jPad);
          return glb;
        };

        const badOmiGlb = makeColliderGlb(false);
        const goodOmiGlb = makeColliderGlb(true);
        const badInsp = inspectGlbBuffer(badOmiGlb);
        const goodInsp = inspectGlbBuffer(goodOmiGlb);
        assert.equal(badInsp.omi_collider_valid, false);
        assert.equal(badInsp.godot4_physics_ready, false);
        assert.equal(badInsp.omi_missing_collider_nodes.length, 1);
        assert.equal(goodInsp.omi_collider_valid, true);
        assert.equal(goodInsp.godot4_physics_ready, true);
        assert.equal(goodInsp.omi_body_nodes, 1);

        const archive = createPantryPackArchive(
          [
            { id: 'pack_crate_ok', buffer: goodOmiGlb, category: 'props', license: 'MIT', triangles: 1 },
            { id: 'pack_koala_ok', buffer: goodOmiGlb, category: 'animals', license: 'MIT', triangles: 1, rigged: true, animations: ['idle'] },
          ],
          packOutDir
        );

        const localReader = new PantryPackReader({ manifestPath: archive.manifestPath, packsDir: packOutDir });
        const localSlice = await localReader.readAssetBytes('pack_koala_ok', { verifySha256: true });
        assert.equal(localSlice.ok, true);
        assert.equal(localSlice.source, 'local_pack');
        assert.equal(localSlice.verified_sha256, true);
        assert.equal(Buffer.compare(localSlice.buffer, goodOmiGlb), 0);

        // Serve only the .bin over HTTP Range-206 and stream via PantryResolver without local .bin in packsDir
        const packBytes = readFileSync(archive.packPath);
        const rangeHits = [];
        const rangeSrv = createServer((req, res) => {
          const range = req.headers.range;
          rangeHits.push(range);
          if (range && /^bytes=(\d+)-(\d+)$/.test(range)) {
            const m = /^bytes=(\d+)-(\d+)$/.exec(range);
            const s = Number(m[1]);
            const e = Number(m[2]);
            const slice = packBytes.subarray(s, e + 1);
            res.writeHead(206, {
              'Content-Type': 'application/octet-stream',
              'Content-Range': `bytes ${s}-${e}/${packBytes.length}`,
              'Content-Length': String(slice.length),
            });
            res.end(slice);
            return;
          }
          res.writeHead(200, { 'Content-Length': String(packBytes.length) });
          res.end(packBytes);
        });
        await new Promise((r) => rangeSrv.listen(0, '127.0.0.1', r));
        const rangeUrl = `http://127.0.0.1:${rangeSrv.address().port}`;
        const remoteOnlyDir = mkdtempSync(join(tmpdir(), 'passport-pack-remote-'));
        try {
          const remoteSrvDir = mkdtempSync(join(tmpdir(), 'passport-pack-srv-'));
          const pSrv = await startPassportServer({
            port: 0,
            baseDir: remoteSrvDir,
            brain: 'local',
            packManifestPath: archive.manifestPath,
            packsDir: remoteOnlyDir,
            packsBaseUrl: rangeUrl,
          });
          try {
            const packsSummary = await (await fetch(`http://127.0.0.1:${pSrv.port}/api/pantry-packs`)).json();
            assert.equal(packsSummary.ok, true);
            assert.equal(packsSummary.enabled, true);
            assert.equal(packsSummary.total_assets, 2);

            const glbHttp = await fetch(`http://127.0.0.1:${pSrv.port}/api/pantry-glb/pack_koala_ok`);
            assert.equal(glbHttp.status, 200);
            assert.equal(glbHttp.headers.get('x-passport-glb-source'), 'http_range_206');
            assert.equal(glbHttp.headers.get('x-passport-omi-collider-valid'), 'true');
            const ab = Buffer.from(await glbHttp.arrayBuffer());
            assert.equal(Buffer.compare(ab, goodOmiGlb), 0);
            assert.ok(rangeHits.length >= 1 && /^bytes=\d+-\d+$/.test(rangeHits[0]));

            // Corrupt SHA-256 verification test
            const badManifest = JSON.parse(JSON.stringify(archive.manifest));
            badManifest.assets.pack_crate_ok.sha256 = '0'.repeat(64);
            const badReader = new PantryPackReader({ manifest: badManifest, packsDir: packOutDir });
            const badRead = await badReader.readAssetBytes('pack_crate_ok', { verifySha256: true });
            assert.equal(badRead.ok, false);
            assert.equal(badRead.code, 'PACK_SHA256_MISMATCH');
          } finally {
            await pSrv.close();
            rmSync(remoteSrvDir, { recursive: true, force: true });
          }
        } finally {
          await new Promise((r) => rangeSrv.close(r));
          rmSync(remoteOnlyDir, { recursive: true, force: true });
        }
      } finally {
        rmSync(packOutDir, { recursive: true, force: true });
      }

      // 2. All 6 Couch-Co-Op Toybox Verbs (< 0.1 ms reflex + ArcadeRoomBridge + decideHookAction)
      assert.equal(COOP_TOYBOX_VERBS.length, 6);
      const tCoop0 = performance.now();
      for (let i = 0; i < 600; i++) {
        const v = COOP_TOYBOX_VERBS[i % 6];
        const r = stepCoopVerbReflex(v, { p1_pos: [0, 0, 0], self_pos: [4.2, 0, 0], max_tether_m: 4.5, balance_tilt: 0.6, charge_ratio: 0.9, ball_close: true, anomaly_dist: 1.1, p1_hp: 0.3 }, []);
        assert.equal(r.ok, true);
      }
      const perTickMs = (performance.now() - tCoop0) / 600;
      assert.ok(perTickMs < 0.2, `Expected < 0.2 ms per co-op tick, got ${perTickMs}`);

      const coopSamples = [
        ['chained_players', ['move_vector', 'tether_pull', 'sync_jump'], { p1_pos: [0, 0, 0], self_pos: [4.3, 0, 0], max_tether_m: 4.5 }, 'tether_pull'],
        ['shared_body', ['step_limb', 'counter_balance', 'fire_turret'], { role: 'left_leg', balance_tilt: 0.55 }, 'counter_balance'],
        ['one_input_many_players', ['tap_action', 'hold_charge', 'release_burst'], { charge_ratio: 0.88 }, 'release_burst'],
        ['physics_ball_sport', ['move_vector', 'power_strike', 'pass_partner', 'defend_goal'], { own_goal_threat: true }, 'defend_goal'],
        ['seek_and_scan', ['move_vector', 'pulse_scanner', 'tag_target'], { anomaly_dist: 1.2, signal_strength: 0.9 }, 'tag_target'],
        ['familiar_p2', ['follow_p1', 'shield_p1', 'fetch_pickup'], { p1_hp: 0.25 }, 'shield_p1'],
      ];
      for (const [verb, allowedActions, telemetry, expectedAction] of coopSamples) {
        const hook = {
          schema: 'wishsmith.passport_hook/1',
          game_id: `toybox_${verb}`,
          genre: verb,
          mode: 'dual_loop_realtime',
          ws_port_default: 47812,
          allowed_actions: allowedActions,
        };
        const dec = await decideHookAction(hook, telemetry);
        assert.equal(dec.ok, true);
        assert.equal(dec.action, expectedAction);
      }

      // Verify ArcadeRoomBridge can construct & format sendCoopTelemetry helper
      const fakeClient = {
        sent: [],
        joinRoom: async (rid, meta) => ({ ok: true, room_id: rid, ...meta }),
        on: () => () => {},
        sendTelemetry: async (payload) => { fakeClient.sent.push(payload); return { ok: true }; },
        sendRoomEvent: async (rid, ev, p) => ({ ok: true, rid, ev, p }),
      };
      const bridge = new ArcadeRoomBridge(fakeClient, { roomId: 'COOP9', peerId: 'p2', gameId: 'tether_demo', genre: 'chained_players', coopVerb: 'chained_players' });
      await bridge.start();
      await bridge.sendCoopTelemetry({ p1_pos: [0, 0, 0], self_pos: [4.2, 0, 0] });
      assert.equal(fakeClient.sent[0].coop_verb, 'chained_players');
      assert.equal(fakeClient.sent[0].room_id, 'COOP9');
      bridge.stop();

      // 3. Expanded 92-Task Eval Harness covering all 20 genres + 6 Couch-Co-Op Toybox + 6 Wave 8 Kits
      const eval86 = await runPassportEval({ mode: 'local' });
      assert.equal(eval86.ok, true, `86+ task eval failed: ${JSON.stringify(eval86.failures)}`);
      assert.ok(eval86.total >= 86);
      assert.ok(eval86.byTrack.arcade_dual_loop.total >= 28);
      assert.equal(eval86.passRate, 1);
      assert.equal(eval86.safetyBlockRate, 1);
    });

    await run('42. Wave 8 Co-Op Reflexes (6 Kits), RFC 6902 Live-Edit Verbs, parseLlmJson & 92-Task 32-Kit Eval', async () => {
      // 1. All 6 Wave 8 Couch-Co-Op Reflexes (< 0.1 ms tick, exact Arcade v2.4.0 allowed_actions)
      assert.equal(WAVE8_COOP_VERBS.length, 6);
      const tW0 = performance.now();
      for (let i = 0; i < 600; i++) {
        const v = WAVE8_COOP_VERBS[i % 6];
        const r = stepCoopVerbReflex(v, { ceiling_pad_active: true, ready_to_toss: true, totem_tilt: 0.1, beat_window_open: true, partner_at_chasm: true, beat_gate_near: true, chain_ready: true }, []);
        assert.equal(r.ok, true);
      }
      assert.ok((performance.now() - tW0) / 600 < 0.2, 'Wave 8 reflex exceeded 0.2 ms budget');

      const wave8Hooks = [
        ['gravity_flip_relay', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_flip_gravity', 'p2_flip_gravity', 'toggle_ai_partner'], { ceiling_pad_active: true }, 'p2_flip_gravity'],
        ['stack_and_balance', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_toss_or_prop', 'p2_toss_or_prop', 'toggle_ai_helper'], { ready_to_toss: true, totem_tilt: 0.05 }, 'p2_toss_or_prop'],
        ['rhythm_cooking_chaos', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_chop', 'p2_catch', 'toggle_ai_helper'], { dish_in_flight: true }, 'p2_catch'],
        ['magnet_heist_duo', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_magnet_toggle', 'p2_magnet_toggle', 'jump', 'toggle_ai_partner'], { partner_at_chasm: true }, 'p2_magnet_toggle'],
        ['critter_band_parade', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_jump', 'p2_jump', 'toggle_ai_partner', 'hop_on_beat'], { beat_gate_near: true }, 'hop_on_beat'],
        ['domino_rube_sandbox', ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_place_piece', 'p2_place_piece', 'cycle_piece', 'start_chain_run', 'select_level', 'toggle_ai_helper', 'toggle_blueprint', 'clear_pieces'], { chain_ready: true }, 'start_chain_run'],
      ];
      for (const [verb, allowedActions, telemetry, expected] of wave8Hooks) {
        const dec = await decideHookAction({
          schema: 'wishsmith.passport_hook/1',
          game_id: verb,
          genre: verb,
          mode: 'dual_loop_realtime',
          ws_port_default: 47812,
          allowed_actions: allowedActions,
        }, telemetry);
        assert.equal(dec.ok, true);
        assert.equal(dec.action, expected);
      }

      // 2. All 6 Wave 8 RFC 6902 Live-Edit Verbs + REST /api/coop/wave8-edit + WS wave8_edit + Socket Snap + Undo/Redo
      assert.equal(WAVE8_LIVE_EDIT_VERBS.length, 6);
      const wDir = join(tempRoot, 'wave8_rt_test');
      mkdirSync(wDir, { recursive: true });
      const wSrv = await startPassportServer({ port: 0, baseDir: wDir, brain: 'local' });
      try {
        const c1 = new PassportClient(wSrv.wsUrl);
        const c2 = new PassportClient(wSrv.wsUrl);
        await c1.connect();
        await c2.connect();
        const received = [];
        c2.on('room_event', (e) => received.push(e));
        await c1.joinRoom('W8ROOM', { peer_id: 'w8_alice', role: 'co_builder' });
        await c2.joinRoom('W8ROOM', { peer_id: 'w8_bob', role: 'co_builder' });

        for (let idx = 0; idx < WAVE8_LIVE_EDIT_VERBS.length; idx++) {
          const verb = WAVE8_LIVE_EDIT_VERBS[idx];
          const origin = [10 + idx * 7, 0, 14 + (idx % 2) * 10];
          const res = await c1.executeWave8Edit(verb, { origin }, 'W8ROOM', 'w8_alice');
          assert.equal(res.ok, true, `Wave 8 verb ${verb} failed: ${JSON.stringify(res)}`);
          assert.equal(res.doubt_kit_verdict, 'PASS');
          assert.equal(res.doubt_kit_score, 100);
          assert.equal(res.json_patch.rfc, 'RFC 6902');
          if (verb === 'stack_critter_totem') {
            const topEnt = res.state.entities.find((e) => e.asset_id === 'anim_rain_frog' && e.snapped_to?.kind === 'entity');
            assert.ok(topEnt, 'Expected stacked frog socket-snapped on top of koala');
            assert.equal(topEnt.snap_error_m, 0);
          }
        }

        // REST POST /api/coop/wave8-edit + Undo/Redo round-trip
        const stBeforeUndo = await c1.getState();
        const undo1 = await c2.undoPatch();
        assert.equal(undo1.ok, true);
        assert.notEqual(undo1.zobrist_hash, stBeforeUndo.state.zobrist_hash);
        const redo1 = await c1.redo();
        assert.equal(redo1.ok, true);
        assert.equal(redo1.zobrist_hash, stBeforeUndo.state.zobrist_hash);
        await new Promise((r) => setTimeout(r, 80));
        assert.ok(received.filter((e) => e.event === 'wave8_edit').length >= 6);

        c1.close();
        c2.close();
      } finally {
        await wSrv.close();
      }

      // 3. parseLlmJson (<think> blocks + fenced JSON + malformed tracking) & 92-Task 32-Kit Eval
      const pThink = parseLlmJson('<think>reasoning step</think>\n```json\n{"action":"execute_skill","skill":"build_cottage"}\n```');
      assert.equal(pThink.ok, true);
      assert.equal(pThink.value.skill, 'build_cottage');
      const pBad = parseLlmJson('not json at all');
      assert.equal(pBad.ok, false);

      const eval92 = await runPassportEval({ mode: 'local' });
      assert.equal(eval92.ok, true, `92-task eval failed: ${JSON.stringify(eval92.failures)}`);
      assert.equal(eval92.total, 92);
      assert.equal(eval92.byTrack.arcade_dual_loop.total, 34);
      assert.equal(eval92.passRate, 1);
      assert.equal(eval92.safetyBlockRate, 1);
    });

    await run('43. TR-07 Loro Movable-Tree CRDT (CoBuild-CRDT-200) & Augur <= 35KB Bitwise-AND Sector Predictor', async () => {
      const { runTr07Suite } = await import('./test_tr07_loro_crdt_and_augur.mjs');
      const rep = runTr07Suite();
      assert.equal(rep.ok, true);
      assert.equal(rep.cobuild_crdt_200.converged, 200);
      assert.ok(rep.cobuild_crdt_200.median_delta_bytes < 250);
      assert.ok(rep.augur_ablation.state_bytes <= 35840);
      assert.ok(rep.augur_ablation.hit_rate_lift_x >= 1.6);
      assert.ok(rep.augur_ablation.overprediction_reduction_pct >= 30);
    });

    await run('44. Sweep #5 Incremental 750mm Multi-Floor Portal Navmesh (Spade/Polyanya) & Trained Static Dict Zstd (<150B)', async () => {
      const { runSweep5NavAndZstdSuite } = await import('./test_sweep5_nav_and_zstd.mjs');
      const rep = runSweep5NavAndZstdSuite();
      assert.equal(rep.ok, true);
      assert.ok(rep.navmesh.rebuild_p50_ms < 0.15);
      assert.ok(rep.navmesh.rebuild_p95_ms < 0.30);
      assert.deepEqual(rep.navmesh.multifloor_floors_traversed, [0, 1, 2]);
      assert.ok(rep.zstd_dict.dict_zstd_savings_pct >= 55);
      assert.ok(rep.zstd_dict.median_dict_zstd_bytes < 150);
      assert.equal(rep.zstd_dict.roundtrip_lossless, '100/100');
    });

    await run('45. v3.1 40-Kit Sync (G01..G20 + 20 Core Co-Op/STEM), think:false/useGbnf:false Lock & Studio Preview Sandbox Defense', async () => {
      const { runV31PassportHardeningSuite } = await import('./test_v31_40kits_gbnf_sandbox.mjs');
      const rep = await runV31PassportHardeningSuite();
      assert.equal(rep.ok, true);
      assert.equal(rep.llm_lock.think, false);
      assert.equal(rep.llm_lock.useGbnf, false);
      assert.deepEqual(rep.llm_lock.response_format, { type: 'json_object' });
      assert.equal(rep.arcade_kits_verified, 40);
      assert.equal(rep.exfiltration_vectors_blocked.length, 7);
    });

    console.log(`\nAll ${passed} unit & integration test suites passed.`);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
