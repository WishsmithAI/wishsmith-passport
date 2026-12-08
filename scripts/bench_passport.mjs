#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport Performance Benchmark Harness (v1.0.0)
 * Measures Layer 1 reflex latency, Zobrist throughput, SHA-256 atomic backup/restore,
 * Layer 2 Voyager skill compilation + DoubtKitGuard, and Layer 3 intent planning.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VoxelWorld } from '../src/core/voxel_world.mjs';
import { BackupManager } from '../src/core/backup_manager.mjs';
import { validateBuildPlan } from '../src/core/doubt_kit_guard.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { planSpatialIntentLocal, planRaceStrategyLocal } from '../src/brain/brain_adapter.mjs';
import { createRaceState, stepKartReflex } from '../src/dual_loop/race_controller.mjs';

const tempDir = mkdtempSync(join(tmpdir(), 'passport-bench-'));
try {
  // 1. Layer 1: 60 Hz Kart Reflex (5,000 ticks x 4 karts)
  const { circuit, karts } = createRaceState();
  const tRace0 = performance.now();
  for (let i = 0; i < 5000; i++) {
    for (let k = 0; k < karts.length; k++) {
      stepKartReflex(karts[k], circuit, { line: 'apex_hug', aggression: 0.85, drift_style: 'early' }, 1 / 60, karts);
    }
  }
  const racePerTickMs = (performance.now() - tRace0) / 5000;

  // 2. Layer 1: Zobrist XOR throughput (10,000 block edits)
  const world = new VoxelWorld();
  const tZob0 = performance.now();
  for (let i = 0; i < 10000; i++) {
    world.setBlock(i % 40, (i >> 6) % 10, (i >> 3) % 40, (i % 12) + 1);
  }
  const zobMs = performance.now() - tZob0;

  // 3. Layer 1: Atomic SHA-256 Backup + Verify + Restore (build_mansion world)
  const reg = new SkillRegistry();
  const mansion = reg.executeSkill('build_mansion', { origin: [27, 0, 26], stories: 2, porch: true, yard: true });
  const bmWorld = new VoxelWorld();
  for (const b of mansion.blocks) bmWorld.setBlock(b.x, b.y, b.z, b.kind);
  const bm = new BackupManager(tempDir);
  const tBak0 = performance.now();
  const bak = bm.createBackup(bmWorld, { reason: 'pre_agent', opId: 'bench' });
  const rest = bm.restoreBackup(bak.id);
  const backupRestoreMs = performance.now() - tBak0;

  // 4. Layer 2: All Voyager skills compile + DoubtKitGuard verification
  const cleanWorld = new VoxelWorld();
  const allSkills = reg.listSkills();
  const tSkill0 = performance.now();
  let guardPasses = 0;
  for (const sk of allSkills) {
    const res = reg.executeSkill(sk.name, sk.name === 'spawn_pantry_asset' ? { asset_id: 'animal_cow', pos: [14, 0, 14] } : { origin: [14, 0, 14] });
    const g = validateBuildPlan(cleanWorld, res.blocks, res.entities);
    if (g.verdict === 'PASS') guardPasses++;
  }
  const skillsTotalMs = performance.now() - tSkill0;

  // 5. Layer 3: Local intent + racing tactical planning
  const tBrain0 = performance.now();
  for (let i = 0; i < 500; i++) {
    planSpatialIntentLocal('Build me a 2-story wooden mansion 10 blocks over there with 2 cows + a koala', { player_pos: [32, 0, 44], look_dir: [0, 0, -1] });
    planRaceStrategyLocal({ rank: 2, gap_m: 6.0, next_curve: 0.4, boost_charge: 0.8 });
  }
  const brainPerCallMs = (performance.now() - tBrain0) / 1000;

  console.log(
    JSON.stringify({
      ok: rest.ok && guardPasses === allSkills.length,
      race_4kart_tick_ms: Number(racePerTickMs.toFixed(4)),
      zobrist_10k_edits_ms: Number(zobMs.toFixed(2)),
      sha256_backup_and_restore_ms: Number(backupRestoreMs.toFixed(2)),
      voyager_skills_count: allSkills.length,
      voyager_skills_guard_passed: guardPasses,
      voyager_all_skills_verify_ms: Number(skillsTotalMs.toFixed(2)),
      layer3_local_plan_ms: Number(brainPerCallMs.toFixed(4)),
    })
  );
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
