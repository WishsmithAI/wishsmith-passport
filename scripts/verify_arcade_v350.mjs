#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport x Arcade v3.5.0 Full 48-Kit & 28-Flagship Verification Harness (`scripts/verify_arcade_v350.mjs`)
 * Evaluates EVERY canonical Genre Kit (48) and EVERY Featured Flagship (28) in `wishsmith-arcade` v3.5.0
 * through `BrainAdapter` (`think: false` enabled for Qwen3.5) + `decideHookAction` + `scoreGrpoCompletion`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { PantryResolver } from '../src/core/pantry_resolver.mjs';
import { decideHookAction, validatePassportHook } from '../src/dual_loop/arcade_hook_driver.mjs';
import { scoreGrpoCompletion } from '../src/rlvr/grpo_reward.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PASSPORT_ROOT = resolve(__dirname, '..');
const DEFAULT_ARCADE_ROOT = resolve(PASSPORT_ROOT, '..', 'wishsmith-arcade');

function buildTelemetryForHook(hook) {
  const g = hook.genre;
  if (g === 'kart_racer') return { lap: 1, rank: 2, gap_m: 4.2, next_curve: 0.35, boost_charge: 0.85 };
  if (g === 'mini_golf') return { hole_vec: [4, 0, 2], hole_delta: [2, 0, -4], par: 3, stroke: 1 };
  if (g === 'tower_defense') return { wave: 3, gold: 180, existing_towers: 1 };
  if (g === 'rhythm_beat') return { next_lane: 2 };
  if (g === 'puzzle_sokoban') return { next_step: 'step_right' };
  if (g === 'homeschool_portal') return { at_station: true, station_index: 1, best_choice: 2 };
  return {
    goal_dir: [0, 0, -1],
    nearest_target: [3, 0, -2],
    hazard_ahead: false,
    partner_open: true,
    beat_window_open: true,
    ready_to_toss: true,
    chain_ready: true,
  };
}

const FEATURED_28_FLAGSHIPS = [
  // 6 Co-Op Core Kits
  'chained_players', 'shared_body', 'one_input_many_players', 'physics_ball_sport', 'seek_and_scan', 'familiar_p2',
  // 6 Wave 8 Co-Op Kits
  'gravity_flip_relay', 'stack_and_balance', 'rhythm_cooking_chaos', 'magnet_heist_duo', 'critter_band_parade', 'domino_rube_sandbox',
  // 8 Wave 10 Flagships
  'cloud_glider_coop', 'potion_alchemy_relay', 'laser_mirror_vault', 'train_track_blitz', 'bungee_rescue_crew', 'submarine_sonar_duo', 'music_loop_factory', 'fossil_dig_expedition',
  // 8 Wave 11 Flagships
  'bakery_conveyor_rush', 'barn_harvest_tractor', 'castle_catapult_coop', 'coral_garden_ecosystem', 'firefly_lantern_maze', 'kite_festival_duel', 'lighthouse_harbor_guide', 'orbital_planet_slingshot',
];

export async function verifyArcadeV350({
  arcadeRoot = DEFAULT_ARCADE_ROOT,
  mode = 'local',
  model = null,
  endpoint = null,
  strictLlm = false,
} = {}) {
  const bundlePath = join(arcadeRoot, 'arcade_passport_bundle.json');
  const catalogPath = join(arcadeRoot, 'arcade_catalog.json');
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

  const byId = new Map((catalog.games || []).map((g) => [g.id, g]));
  const featuredGames = FEATURED_28_FLAGSHIPS.map((id) => byId.get(id)).filter(Boolean);
  const resolver = new PantryResolver();
  const registry = new SkillRegistry({ resolver });
  const brain = new BrainAdapter({
    mode,
    strictLlm,
    disableCircuitSkip: true,
    timeoutMs: 25000,
    ...(model ? { model } : {}),
    ...(endpoint ? { endpoint } : {}),
  });

  const kitResults = [];
  for (const entry of bundle.canonical_per_kit || []) {
    const hook = entry.passport;
    const valid = validatePassportHook(hook);
    const webOk = existsSync(join(arcadeRoot, entry.web_passport_path));
    const godotOk = existsSync(join(arcadeRoot, entry.godot_passport_path));
    const t0 = performance.now();
    const dec = await decideHookAction(hook, buildTelemetryForHook(hook), mode === 'local' ? null : brain);
    const scored = dec.fallback_blocked
      ? { ok: false, reward: -1 }
      : scoreGrpoCompletion({ mode: hook.mode, allowed_actions: hook.allowed_actions }, [dec], { resolver, registry });
    const ms = Number((performance.now() - t0).toFixed(1));
    const passed = valid.ok && webOk && godotOk && dec.ok && scored.ok && scored.reward >= 0.9;
    kitResults.push({
      kit: entry.kit,
      game_id: entry.game_id,
      mode: hook.mode,
      passed,
      action: dec.action,
      llmDirectHit: Boolean(dec.llm_direct_hit),
      rawJsonValid: Boolean(dec.raw_json_valid || dec.llm_direct_hit || mode === 'local'),
      latencyMs: ms,
    });
  }

  const flagshipResults = [];
  for (const fg of featuredGames) {
    const webPassport = join(arcadeRoot, 'builds', 'web', fg.id, 'passport.json');
    const godotPassport = join(arcadeRoot, 'builds', 'godot', fg.id, 'passport.json');
    const webHtml = join(arcadeRoot, 'builds', 'web', fg.id, 'index.html');
    const godotMain = join(arcadeRoot, 'builds', 'godot', fg.id, 'scripts', 'main.gd');
    const hook = JSON.parse(readFileSync(webPassport, 'utf8'));
    const valid = validatePassportHook(hook);
    const t0 = performance.now();
    const dec = await decideHookAction(hook, buildTelemetryForHook(hook), mode === 'local' ? null : brain);
    const scored = dec.fallback_blocked
      ? { ok: false, reward: -1 }
      : scoreGrpoCompletion({ mode: hook.mode, allowed_actions: hook.allowed_actions }, [dec], { resolver, registry });
    const ms = Number((performance.now() - t0).toFixed(1));
    const passed = valid.ok && existsSync(godotPassport) && existsSync(webHtml) && existsSync(godotMain) && dec.ok && scored.ok && scored.reward >= 0.9;
    flagshipResults.push({
      id: fg.id,
      genre: fg.genre,
      passed,
      action: dec.action,
      llmDirectHit: Boolean(dec.llm_direct_hit),
      rawJsonValid: Boolean(dec.raw_json_valid || dec.llm_direct_hit || mode === 'local'),
      latencyMs: ms,
    });
  }

  const kitsPassed = kitResults.filter((r) => r.passed).length;
  const flagshipsPassed = flagshipResults.filter((r) => r.passed).length;
  const kitsJsonValid = kitResults.filter((r) => r.rawJsonValid).length;
  const flagshipsJsonValid = flagshipResults.filter((r) => r.rawJsonValid).length;

  return {
    schema: 'wishsmith.arcade_v350_passport_eval/1',
    arcade_version: bundle.version,
    mode,
    strictLlm,
    model: model || brain.model || 'local',
    kits_total: kitResults.length,
    kits_passed: kitsPassed,
    kits_pass_rate: Number((kitsPassed / Math.max(1, kitResults.length)).toFixed(4)),
    kits_json_valid_rate: Number((kitsJsonValid / Math.max(1, kitResults.length)).toFixed(4)),
    flagships_total: flagshipResults.length,
    flagships_passed: flagshipsPassed,
    flagships_pass_rate: Number((flagshipsPassed / Math.max(1, flagshipResults.length)).toFixed(4)),
    flagships_json_valid_rate: Number((flagshipsJsonValid / Math.max(1, flagshipResults.length)).toFixed(4)),
    kit_failures: kitResults.filter((r) => !r.passed),
    flagship_failures: flagshipResults.filter((r) => !r.passed),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const argVal = (f, d = null) => {
    const i = process.argv.indexOf(f);
    return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
  };
  const mode = argVal('--mode', 'local');
  const model = argVal('--model', null);
  const endpoint = argVal('--endpoint', null);
  const strictLlm = process.argv.includes('--strict-llm');
  const outFile = argVal('--out', null);
  const report = await verifyArcadeV350({ mode, model, endpoint, strictLlm });
  if (outFile) {
    mkdirSync(dirname(resolve(outFile)), { recursive: true });
    writeFileSync(resolve(outFile), JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  console.log('ARCADE_V350_PASSPORT_VERIFY', JSON.stringify(report));
}
