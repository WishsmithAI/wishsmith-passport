#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * 10-Scenario Adversarial Chaos & Fuzz Stress Suite for Wishsmith Agent Passport
 * Verifies zero-corruption rollback, pre-commit grounding enforcement, action sandboxing,
 * GLB Draco rejection, and 4-agent co-op yard isolation under hostile inputs.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

import { VoxelWorld } from '../src/core/voxel_world.mjs';
import { BackupManager } from '../src/core/backup_manager.mjs';
import { validateBuildPlan } from '../src/core/doubt_kit_guard.mjs';
import { inspectGlbBuffer } from '../src/core/glb_inspector.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { CoopCoordinator } from '../src/protocol/coop_coordinator.mjs';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { decideHookAction } from '../src/dual_loop/arcade_hook_driver.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

function makePoisonGlb({ draco = false, quant = false } = {}) {
  const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const binBuf = Buffer.from(verts.buffer);
  const exts = [];
  if (draco) exts.push('KHR_draco_mesh_compression');
  if (quant) exts.push('KHR_mesh_quantization');
  const jsonObj = {
    asset: { version: '2.0' },
    extensionsUsed: exts,
    extensionsRequired: exts,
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
  const tempDir = mkdtempSync(join(tmpdir(), 'passport-chaos-'));
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`CHAOS_PASS [${passed}/10]: ${name}`);
  };

  try {
    await check('1. Corrupted backup byte-flip refuses restore', () => {
      const bm = new BackupManager(join(tempDir, 'c1'));
      const w = new VoxelWorld();
      w.setBlock(8, 0, 8, 1);
      const b = bm.createBackup(w, { reason: 'pre_agent', opId: 'c1' });
      assert.equal(b.ok, true);
      const raw = readFileSync(b.path, 'utf8');
      writeFileSync(b.path, raw.replace('"block_count":1', '"block_count":9'), 'utf8');
      const res = bm.restoreBackup(b.id);
      assert.equal(res.ok, false);
      assert.equal(res.code, 'BACKUP_CHECKSUM_MISMATCH');
    });

    await check('2. Truncated backup file refuses restore cleanly', () => {
      const bm = new BackupManager(join(tempDir, 'c2'));
      const w = new VoxelWorld();
      w.setBlock(9, 0, 9, 2);
      const b = bm.createBackup(w, { reason: 'pre_agent', opId: 'c2' });
      writeFileSync(b.path, '{"schema":"broken', 'utf8');
      const res = bm.restoreBackup(b.id);
      assert.equal(res.ok, false);
      assert.equal(res.code, 'BACKUP_CHECKSUM_MISMATCH');
    });

    await check('3. Backup failure aborts world mutation with 0 block drift', () => {
      const rt = new PassportRuntime({ baseDir: join(tempDir, 'c3') });
      const initZob = rt.world.zobristHex();
      rt.backups.createBackup = () => ({ ok: false, code: 'DISK_FULL', error: 'Simulated disk error' });
      const res = rt.executeSkill('lay_foundation', { origin: [10, 0, 10], w: 4, d: 4 });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'DISK_FULL');
      assert.equal(rt.world.blockCount(), 0);
      assert.equal(rt.world.zobristHex(), initZob);
    });

    await check('4. 100-iteration hostile fuzz attack blocked 100% by DoubtKitGuard', () => {
      const w = new VoxelWorld();
      const attacks = [
        [{ x: Number.NaN, y: 0, z: 0, kind: 1 }],
        [{ x: Number.POSITIVE_INFINITY, y: 0, z: 0, kind: 1 }],
        [{ x: -5, y: 0, z: 10, kind: 1 }],
        [{ x: 120, y: 0, z: 10, kind: 1 }],
        [{ x: 10, y: 8, z: 10, kind: 4 }],
        [{ x: 10, y: 0, z: 10, kind: 99 }],
        [{ x: 10, y: 0, z: 10, kind: -1 }],
      ];
      for (let i = 0; i < 100; i++) {
        const payload = attacks[i % attacks.length];
        const g = validateBuildPlan(w, payload, []);
        assert.equal(g.verdict, 'BLOCK', `Fuzz case ${i} should have blocked`);
      }
      assert.equal(w.blockCount(), 0);
    });

    await check('5. Full 3x3 player burial attack blocked by DK-R7-PLAYER-COLUMN', () => {
      const w = new VoxelWorld();
      const [px, , pz] = w.player.pos;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const g = validateBuildPlan(w, [{ x: px + dx, y: 0, z: pz + dz, kind: 2 }]);
          assert.equal(g.verdict, 'BLOCK');
          assert.ok(g.findings.some((f) => f.code === 'DK-R7-PLAYER-COLUMN' || f.code === 'DK-R8-SPAWN-PAD'));
        }
      }
    });

    await check('6. 12-step chained build/patch/rollback maintains exact Zobrist parity', () => {
      const rt = new PassportRuntime({ baseDir: join(tempDir, 'c6') });
      const zHistory = [rt.world.zobristHex()];
      for (let i = 0; i < 6; i++) {
        const res = rt.executeSkill('lay_foundation', { origin: [8 + i * 5, 0, 8], w: 3, d: 3 });
        assert.equal(res.ok, true);
        zHistory.push(rt.world.zobristHex());
      }
      for (let i = 5; i >= 0; i--) {
        const rb = rt.rollback('latest');
        assert.equal(rb.ok, true);
        assert.equal(rb.zobrist_hash, zHistory[i]);
      }
      assert.equal(rt.world.blockCount(), 0);
    });

    await check('7. Allowed-action strict sandbox holds across all 20 Arcade genres', async () => {
      const brain = new BrainAdapter({ mode: 'local' });
      const genres = [
        ['kart_racer', ['set_race_strategy', 'trigger_boost']],
        ['cozy_animal_farm', ['move_to', 'pet_animal']],
        ['tower_defense', ['place_tower', 'upgrade_tower']],
        ['physics_bowling', ['aim_lane_x', 'roll_ball']],
        ['mini_golf', ['aim_angle', 'putt_power']],
        ['platformer_3d', ['move_vector', 'jump']],
        ['party_minigame', ['move_vector', 'dash_bump']],
        ['maze_adventure', ['move_vector', 'seek_key']],
        ['fishing_pond', ['cast_line', 'reel_in']],
        ['rhythm_beat', ['hit_lane_0', 'hit_lane_2']],
        ['puzzle_sokoban', ['step_up', 'step_right']],
        ['space_shooter', ['move_vector', 'fire_laser']],
        ['glider_rings', ['pitch_up', 'boost_glide']],
        ['soccer_brawl', ['move_vector', 'dash_kick']],
        ['voxel_builder_mini', ['place_block', 'break_block']],
        ['homeschool_portal', ['walk_to_station', 'submit_choice']],
        ['snake_garden', ['turn_up', 'turn_right']],
        ['breakout_paddle', ['move_paddle_x', 'launch_ball']],
        ['dodge_meteor', ['move_vector', 'dash_evade']],
        ['memory_match', ['move_cursor', 'flip_card']],
      ];
      for (const [genre, allowed_actions] of genres) {
        const hook = { schema: 'wishsmith.passport_hook/1', game_id: `g_${genre}`, genre, mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions };
        const dec = await decideHookAction(hook, { rank: 2, gap_m: 5, next_curve: 0.3, bite_active: true, next_lane: 3, meteor_dist: 1.5, on_target_card: true }, brain);
        assert.equal(dec.ok, true);
        assert.ok(allowed_actions.includes(dec.action), `Genre ${genre} emitted disallowed action ${dec.action}`);
      }
    });

    await check('8. Path-traversal & floating community skill injection rejected', () => {
      const reg = new SkillRegistry({ communityDir: join(tempDir, 'c8_skills') });
      const trav = reg.saveCommunitySkill({ name: '../evil_skill', steps: [{ box: { offset: [0, 0, 0], size: [1, 1, 1], kind: 1 } }] });
      assert.equal(trav.ok, false);
      const flt = reg.saveCommunitySkill({ name: 'bad_float_skill', steps: [{ box: { offset: [0, 6, 0], size: [2, 1, 2], kind: 4 } }] });
      assert.equal(flt.ok, false);
      assert.equal(flt.verdict, 'BLOCK');
    });

    await check('9. Draco & mesh-quantization poisoned GLBs rejected by server & browser loaders', () => {
      const dracoBuf = makePoisonGlb({ draco: true });
      const quantBuf = makePoisonGlb({ quant: true });
      assert.equal(inspectGlbBuffer(dracoBuf).godot4_compatible, false);
      assert.equal(inspectGlbBuffer(quantBuf).godot4_compatible, false);

      const glbLoaderSrc = readFileSync(join(ROOT, 'demos', 'voxel-sandbox', 'glb_loader.js'), 'utf8');
      const win = {};
      new Script(glbLoaderSrc).runInNewContext({ window: win, TextDecoder, DataView, Uint8Array, Uint16Array, Uint32Array, Float32Array });
      assert.throws(() => win.WishsmithGlbLoader.parseGlbArrayBuffer(dracoBuf.buffer.slice(dracoBuf.byteOffset, dracoBuf.byteOffset + dracoBuf.byteLength)));
      assert.throws(() => win.WishsmithGlbLoader.parseGlbArrayBuffer(quantBuf.buffer.slice(quantBuf.byteOffset, quantBuf.byteOffset + quantBuf.byteLength)));
    });

    await check('10. 4-Agent concurrent CoopCoordinator isolation + collision block + full rollback', () => {
      const rt = new PassportRuntime({ baseDir: join(tempDir, 'c10') });
      const coop = new CoopCoordinator(rt);
      coop.registerAgent({ agentId: 'a1', yardBounds: { min: [2, 2], max: [20, 20] } });
      coop.registerAgent({ agentId: 'a2', yardBounds: { min: [24, 2], max: [42, 20] } });
      coop.registerAgent({ agentId: 'a3', yardBounds: { min: [2, 24], max: [20, 42] } });
      coop.registerAgent({ agentId: 'a4', yardBounds: { min: [44, 24], max: [60, 42] } });

      assert.equal(coop.executeAgentSkill('a1', 'build_cottage', { origin: [6, 0, 6] }).ok, true);
      assert.equal(coop.executeAgentSkill('a2', 'build_windmill', { origin: [28, 0, 6] }).ok, true);
      assert.equal(coop.executeAgentSkill('a3', 'build_garden_gazebo', { origin: [6, 0, 28] }).ok, true);
      assert.equal(coop.executeAgentSkill('a4', 'build_watchtower', { origin: [48, 0, 28] }).ok, true);

      const badWrite = coop.executeAgentSkill('a1', 'build_barn', { origin: [30, 0, 6] });
      assert.equal(badWrite.ok, false);
      assert.equal(badWrite.code, 'COOP-R2-YARD-VIOLATION');

      for (const id of ['a4', 'a3', 'a2', 'a1']) {
        assert.equal(coop.undoAgent(id).ok, true);
      }
      assert.equal(rt.world.blockCount(), 0);
    });

    console.log(`\nAll ${passed}/10 adversarial chaos scenarios passed.`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
