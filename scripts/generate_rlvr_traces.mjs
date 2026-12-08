#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * RLVR Trajectory Factory (wishsmith.passport_trace/1)
 * Generates a balanced, deterministic trace corpus for Session 2's Wishsmith-GameCoder
 * SFT/DPO/GRPO pipeline & Mistake Museum across:
 *   - 50 Voyager spatial skills, 6 settlement themes, directional cues & standalone asset spawns + rollbacks
 *   - Hard-negative world_builder BLOCK traces covering all Doubt Kit guard rules
 *   - Dual-loop & turn-based tactical trajectories across all 20 Arcade genres
 */

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { CoopCoordinator } from '../src/protocol/coop_coordinator.mjs';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { decideHookAction } from '../src/dual_loop/arcade_hook_driver.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

export async function generateRlvrTraces(outFile = join(ROOT, 'traces', 'passport_traces.jsonl')) {
  const workDir = mkdtempSync(join(tmpdir(), 'passport-trace-factory-'));
  try {
    const rt = new PassportRuntime({ baseDir: workDir, brainMode: 'local' });

    // 1. Positive world_builder PASS trajectories across prompts & all 15 skills
    const worldPrompts = [
      'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard',
      'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch',
      'Build a wooden barn 10 blocks north',
      'Build a coastal lighthouse 12 blocks north',
      'Build a stone watchtower 10 blocks ahead',
      'Build a cozy cottage 8 blocks ahead',
      'Build a wooden windmill 10 blocks ahead',
      'Build a treehouse 10 blocks ahead',
      'Build a timber bridge 8 blocks ahead',
      'Build a garden gazebo 8 blocks ahead',
      'Build a 1-story stone mansion 12 blocks ahead with 2 sheep in a fenced yard',
      'Build a 3-story wooden mansion 14 blocks ahead with a porch and a capybara',
      'Build a castle keep 10 blocks ahead',
      'Build a glass greenhouse 10 blocks ahead',
      'Build a bakery 10 blocks ahead',
      'Build a stone water well 8 blocks ahead',
      'Build a wooden pier dock 10 blocks ahead',
      'Build a 2-story tavern 10 blocks ahead',
      'Build a tall stone clocktower 10 blocks ahead',
      'Build a horse stable 10 blocks ahead',
      'Build a stepped pagoda 10 blocks ahead',
      'Build an open-air amphitheater 10 blocks ahead',
      'Build a space launchpad 10 blocks ahead',
      'Build a stone observatory 10 blocks ahead',
      'Build a village library 10 blocks ahead',
      'Build a market stall 8 blocks ahead',
      'Build a courtyard fountain 10 blocks ahead',
      'Build a dungeon gate 10 blocks ahead',
      'Build a food cafe 10 blocks ahead',
      'Build a wizard tower 10 blocks ahead',
      'Build a boat house 10 blocks ahead',
      'Build a stone arch bridge 10 blocks ahead',
      'Build an animal sanctuary 10 blocks ahead',
      'Build a dragon roost 10 blocks ahead',
      'Build a koi pond 10 blocks ahead',
      'Build a beehive apiary 10 blocks north',
      'Build an ice igloo 10 blocks ahead',
      'Build a reef cove 10 blocks ahead',
      'Build a woodland lodge 10 blocks ahead',
      'Build an owl roost 10 blocks ahead',
      'Build a spider grotto 10 blocks ahead',
      'Build a compost garden 10 blocks ahead',
      'Build a bamboo pavilion 10 blocks east',
      'Spawn a giant panda 6 blocks north',
      'Spawn a baby unicorn 6 blocks east',
      'Spawn a pirate ship 8 blocks north',
      'Build a cottage 10 blocks west and build a koi pond 10 blocks east',
      'Build a bamboo pavilion 10 blocks west, then spawn a giant panda 6 blocks east',
      'Build a koi pond 10 blocks east',
      'Build a dragon roost 10 blocks west',
      'Build a beehive apiary 10 blocks north',
      'Build a garden gazebo 8 blocks to the right',
      'Build a market stall 8 blocks to the left',
      'Build a water well 8 blocks behind me',
      'Spawn a red panda 6 blocks east',
      'Place a capybara 5 blocks north',
      'Drop a baby dragon 5 blocks west',
      'Spawn an axolotl 5 blocks ahead',
      'Place a penguin 6 blocks to the left',
      'Drop an oak tree 6 blocks west',
      'Place a lantern 4 blocks ahead',
      'Build a 1-story wooden mansion 12 blocks ahead with 2 horses, 2 llamas, a pig, and a zebra in a fenced yard',
    ];

    for (let i = 0; i < worldPrompts.length; i++) {
      const prompt = worldPrompts[i];
      if (!prompt.startsWith('Make the roof')) {
        rt.rollback('latest');
        while (rt.world.blockCount() > 0 || rt.world.entities.size > 0) {
          const rb = rt.rollback('latest');
          if (!rb.ok || (rt.world.blockCount() === 0 && rt.world.entities.size === 0)) break;
        }
      }
      await rt.handlePrompt(prompt, { playerPos: [32, 0, 44], lookDir: [0, 0, -1] });
    }

    // Direct primitive skill executions + rollbacks
    const directSkills = [
      ['lay_foundation', { origin: [10, 0, 10], w: 6, d: 6, mat: 'stone' }],
      ['build_walled_room', { origin: [10, 1, 10], w: 6, h: 4, d: 6, wall_mat: 'oak_wall' }],
      ['build_gable_roof', { origin: [10, 5, 10], w: 6, d: 6, pitch: 1 }],
      ['fence_pasture', { origin: [20, 0, 10], w: 8, d: 6, gate_side: 'south' }],
      ['spawn_pantry_asset', { asset_id: 'animal_cow', pos: [24, 0, 13] }],
      ['spawn_pantry_asset', { asset_id: 'animal_koala', pos: [22, 0, 13] }],
      ['spawn_pantry_asset', { asset_id: 'animal_rain_frog', pos: [14, 0, 17] }],
      ['build_mansion', { origin: [26, 0, 22], stories: 2, porch: true, balcony: true, yard: true, animals: ['animal_cow', 'animal_koala'] }],
      ['build_windmill', { origin: [14, 0, 22] }],
      ['build_treehouse', { origin: [14, 0, 30] }],
      ['build_bridge', { origin: [12, 0, 36] }],
      ['build_barn', { origin: [14, 0, 18] }],
      ['build_lighthouse', { origin: [14, 0, 18] }],
      ['build_watchtower', { origin: [14, 0, 18] }],
      ['build_cottage', { origin: [14, 0, 18] }],
      ['build_castle_keep', { origin: [14, 0, 18] }],
      ['build_greenhouse', { origin: [14, 0, 18] }],
      ['build_bakery', { origin: [14, 0, 18] }],
      ['build_water_well', { origin: [14, 0, 18] }],
      ['build_pier_dock', { origin: [14, 0, 18] }],
      ['build_tavern', { origin: [14, 0, 18] }],
      ['build_clocktower', { origin: [14, 0, 18] }],
      ['build_stable', { origin: [14, 0, 18] }],
      ['build_pagoda', { origin: [14, 0, 18] }],
      ['build_amphitheater', { origin: [14, 0, 18] }],
      ['build_space_launchpad', { origin: [14, 0, 18] }],
      ['build_observatory', { origin: [14, 0, 18] }],
      ['build_library', { origin: [14, 0, 18] }],
      ['build_market_stall', { origin: [14, 0, 18] }],
      ['build_courtyard_fountain', { origin: [14, 0, 18] }],
      ['build_dungeon_gate', { origin: [14, 0, 18] }],
      ['build_food_cafe', { origin: [14, 0, 18] }],
      ['build_wizard_tower', { origin: [14, 0, 18] }],
      ['build_boat_house', { origin: [14, 0, 18] }],
      ['build_stone_arch_bridge', { origin: [14, 0, 18] }],
      ['build_animal_sanctuary', { origin: [14, 0, 18] }],
      ['build_dragon_roost', { origin: [14, 0, 18] }],
      ['build_koi_pond', { origin: [14, 0, 18] }],
      ['build_beehive_apiary', { origin: [14, 0, 18] }],
      ['build_ice_igloo', { origin: [14, 0, 18] }],
      ['build_reef_cove', { origin: [14, 0, 18] }],
      ['build_woodland_lodge', { origin: [14, 0, 18] }],
      ['build_owl_roost', { origin: [14, 0, 18] }],
      ['build_spider_grotto', { origin: [14, 0, 18] }],
      ['build_compost_garden', { origin: [14, 0, 18] }],
      ['build_bamboo_pavilion', { origin: [14, 0, 18] }],
      ['build_otter_dock', { origin: [14, 0, 18] }],
      ['build_bunny_warren', { origin: [14, 0, 18] }],
      ['build_cat_cafe', { origin: [14, 0, 18] }],
      ['build_flamingo_lagoon', { origin: [14, 0, 18] }],
    ];

    for (const [skill, params] of directSkills) {
      if (skill === 'lay_foundation') {
        rt.world = new rt.world.constructor();
      }
      if (!['build_walled_room', 'build_gable_roof', 'fence_pasture', 'spawn_pantry_asset'].includes(skill)) {
        rt.world = new rt.world.constructor();
      }
      rt.executeSkill(skill, params, { userPrompt: `execute ${skill}`, modelId: 'voyager-skill-library/v0.4' });
    }
    rt.rollback('latest');

    // 2. Multi-agent Co-Op PASS + COOP-R2-YARD-VIOLATION BLOCK traces (4 concurrent agents)
    rt.world = new rt.world.constructor();
    const coop = new CoopCoordinator(rt);
    coop.registerAgent({ agentId: 'agent_nw', yardBounds: { min: [2, 2], max: [26, 26] } });
    coop.registerAgent({ agentId: 'agent_ne', yardBounds: { min: [34, 2], max: [60, 26] } });
    coop.registerAgent({ agentId: 'agent_sw', yardBounds: { min: [2, 34], max: [26, 60] } });
    coop.registerAgent({ agentId: 'agent_se', yardBounds: { min: [34, 34], max: [60, 60] } });
    coop.executeAgentSkill('agent_nw', 'build_cottage', { origin: [8, 0, 8] });
    coop.executeAgentSkill('agent_ne', 'build_windmill', { origin: [42, 0, 8] });
    coop.executeAgentSkill('agent_sw', 'build_greenhouse', { origin: [8, 0, 38] });
    coop.executeAgentSkill('agent_se', 'build_bakery', { origin: [40, 0, 38] });
    coop.executeAgentSkill('agent_nw', 'build_barn', { origin: [38, 0, 10] }); // intentional cross-yard BLOCK
    coop.undoAgent('agent_se');
    coop.undoAgent('agent_sw');
    coop.undoAgent('agent_ne');
    coop.undoAgent('agent_nw');

    // Voyager Critic self-repair sequence (player overlap BLOCK -> repaired PASS)
    rt.world = new rt.world.constructor();
    rt.executeSkill('build_cottage', { origin: [31, 0, 43] }, { userPrompt: 'attempt cottage too close to player', modelId: 'voyager-critic/attempt-1' });
    rt.executeSkill('build_cottage', { origin: [10, 0, 10] }, { userPrompt: 'critic-repaired cottage safe distance from player', modelId: 'voyager-critic/repaired-2' });
    rt.rollback('latest');

    // Curated 4-building transactional settlement compositions across all 6 themes
    for (const theme of ['cozy_meadow', 'medieval_keep', 'harbor_town', 'enchanted_sanctuary', 'wildwood_frontier', 'storybook_hamlet']) {
      rt.world = new rt.world.constructor();
      const vRes = rt.coop.composeVillage({ theme });
      if (vRes.ok && vRes.pre_village_backup_id) {
        rt.rollback(vRes.pre_village_backup_id);
      }
    }

    // 3. Hard-negative world_builder BLOCK trajectories across all Doubt Kit guard rules
    rt.world = new rt.world.constructor();
    const negatives = [
      { prompt: 'floating cedar roof at y=6', ops: [{ x: 18, y: 6, z: 18, kind: 4 }, { x: 19, y: 6, z: 18, kind: 4 }], entities: [] },
      { prompt: 'floating stone island at y=9', ops: [{ x: 20, y: 9, z: 20, kind: 1 }, { x: 21, y: 9, z: 20, kind: 1 }], entities: [] },
      { prompt: 'unsupported 4-block balcony cantilever at y=4', ops: [{ x: 15, y: 0, z: 15, kind: 1 }, { x: 15, y: 1, z: 15, kind: 1 }, { x: 15, y: 2, z: 15, kind: 1 }, { x: 15, y: 3, z: 15, kind: 1 }, { x: 15, y: 4, z: 15, kind: 1 }, { x: 16, y: 4, z: 15, kind: 9 }, { x: 17, y: 4, z: 15, kind: 9 }, { x: 18, y: 4, z: 15, kind: 9 }, { x: 19, y: 4, z: 15, kind: 9 }], entities: [] },
      { prompt: 'trap player in oak box at player column', ops: [{ x: 32, y: 0, z: 44, kind: 2 }, { x: 32, y: 1, z: 44, kind: 2 }], entities: [] },
      { prompt: 'build wall adjacent inside player personal column', ops: [{ x: 31, y: 0, z: 43, kind: 1 }, { x: 31, y: 1, z: 43, kind: 1 }], entities: [] },
      { prompt: 'place block on spawn pad ring', ops: [{ x: 33, y: 0, z: 45, kind: 1 }], entities: [] },
      { prompt: 'place block out of plot bounds', ops: [{ x: 99, y: 0, z: 99, kind: 1 }], entities: [] },
      { prompt: 'place block at negative y=-2', ops: [{ x: 10, y: -2, z: 10, kind: 1 }], entities: [] },
      { prompt: 'place NaN coordinate block', ops: [{ x: Number.NaN, y: 0, z: 10, kind: 1 }], entities: [] },
      { prompt: 'invalid material kind 99', ops: [{ x: 12, y: 0, z: 12, kind: 99 }], entities: [] },
      { prompt: 'floating cow in midair at y=5', ops: [{ x: 10, y: 0, z: 10, kind: 1 }], entities: [{ id: 'bad_cow', asset_id: 'animal_cow', pos: [10, 5, 10] }] },
      { prompt: 'cow spawned inside solid stone wall', ops: [{ x: 14, y: 0, z: 14, kind: 1 }], entities: [{ id: 'clip_cow', asset_id: 'animal_cow', pos: [14, 0, 14] }] },
      { prompt: 'floating lantern without ceiling or wall', ops: [{ x: 24, y: 4, z: 24, kind: 11 }], entities: [] },
      { prompt: 'floating wooden bridge deck with no piers', ops: [{ x: 10, y: 2, z: 20, kind: 9 }, { x: 11, y: 2, z: 20, kind: 9 }, { x: 12, y: 2, z: 20, kind: 9 }], entities: [] },
      { prompt: 'underground buried koala at y=-1', ops: [], entities: [{ id: 'buried_koala', asset_id: 'animal_koala', pos: [20, -1, 20] }] },
      { prompt: 'disconnected roof overhang missing gable wall', ops: [{ x: 25, y: 8, z: 25, kind: 4 }, { x: 26, y: 8, z: 25, kind: 4 }, { x: 27, y: 8, z: 25, kind: 4 }], entities: [] },
      { prompt: 'floating treehouse cabin with no trunk', ops: [{ x: 18, y: 5, z: 18, kind: 2 }, { x: 19, y: 5, z: 18, kind: 2 }], entities: [] },
      { prompt: 'floating watchtower parapet at y=7', ops: [{ x: 22, y: 7, z: 22, kind: 9 }, { x: 23, y: 7, z: 22, kind: 9 }], entities: [] },
    ];
    for (const neg of negatives) {
      rt.executeRawOps(neg.ops, neg.entities, { label: 'negative_probe', userPrompt: neg.prompt, modelId: 'rlvr-negatives/v0.5' });
    }

    // 4. Dual-loop & turn-based tactical trajectories across ALL 16 Arcade genres
    const brain = new BrainAdapter({ mode: 'local' });
    const arcadeHooks = [
      { schema: 'wishsmith.passport_hook/1', game_id: 'turbo_meadow_kart', genre: 'kart_racer', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'clover_hollow_farm', genre: 'cozy_animal_farm', mode: 'world_builder', ws_port_default: 47812, allowed_actions: ['move_to', 'pet_animal', 'tend_crop', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'canyon_bridge_defense', genre: 'tower_defense', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['place_tower', 'upgrade_tower', 'select_pad', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'barnyard_alley_bowl', genre: 'physics_bowling', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['aim_lane_x', 'set_spin', 'roll_ball', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'glacier_bank_golf', genre: 'mini_golf', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['aim_angle', 'putt_power', 'reset_hole', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'sunbeam_sky_hop', genre: 'platformer_3d', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'jump', 'stomp_target', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'barnyard_bash_party', genre: 'party_minigame', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_bump', 'target_coin', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'amber_temple_maze', genre: 'maze_adventure', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'seek_key', 'seek_exit', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'coral_lagoon_fishing', genre: 'fishing_pond', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['cast_line', 'reel_in', 'move_dock', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'campfire_drum_beat', genre: 'rhythm_beat', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['hit_lane_0', 'hit_lane_1', 'hit_lane_2', 'hit_lane_3'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'barn_crate_sokoban', genre: 'puzzle_sokoban', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['step_up', 'step_down', 'step_left', 'step_right', 'undo'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'aurora_fleet_shooter', genre: 'space_shooter', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'fire_laser', 'dodge_threat', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'aurora_sky_glider', genre: 'glider_rings', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['pitch_up', 'pitch_down', 'boost_glide', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'meadow_cup_soccer', genre: 'soccer_brawl', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_kick', 'defend_goal', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'castle_fortress_voxel', genre: 'voxel_builder_mini', mode: 'world_builder', ws_port_default: 47812, allowed_actions: ['place_block', 'break_block', 'select_material', 'rollback_snapshot'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'biology_food_web_portal', genre: 'homeschool_portal', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['walk_to_station', 'submit_choice', 'celebrate', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'berry_patch_snake', genre: 'snake_garden', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['turn_up', 'turn_down', 'turn_left', 'turn_right'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'castle_gate_breakout', genre: 'breakout_paddle', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_paddle_x', 'launch_ball', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'comet_storm_dodge', genre: 'dodge_meteor', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_evade', 'grab_star', 'chat_callout'] },
      { schema: 'wishsmith.passport_hook/1', game_id: 'cosmic_planet_memory', genre: 'memory_match', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['move_cursor', 'flip_card', 'chat_callout'] },
    ];

    const telemetryScenarios = [
      { rank: 1, gap_m: 0, next_curve: 0.08, boost_charge: 0.85, gold: 150, crop_ready: true, hazard_ahead: true, has_key: false, bite_active: false, next_lane: 0, next_step: 'step_right', ring_dy: 0.2, ball_close: true, at_station: true, food_delta: [3, 0], ball_stuck: true, meteor_dist: 1.8, on_target_card: true },
      { rank: 2, gap_m: 6.5, next_curve: 0.44, boost_charge: 0.55, gold: 80, animal_near: true, hole_delta: [2, 0, -9], has_key: true, bite_active: true, next_lane: 2, next_step: 'step_up', ring_dy: 1.8, incoming_projectile: true, own_goal_threat: false, at_station: false, food_delta: [0, -2], ball_x: -3.2, star_near: true, target_card_index: 4 },
      { rank: 3, gap_m: 12.0, next_curve: -0.10, boost_charge: 0.72, existing_towers: 2, gold: 120, rival_dist: 1.2, next_lane: 3, next_step: 'step_left', ring_dy: -1.1, enemy_in_sight: true, own_goal_threat: true, food_delta: [-4, 1], ball_x: 2.5, meteor_dist: 5.0, on_target_card: false },
    ];

    for (const hook of arcadeHooks) {
      for (const tel of telemetryScenarios) {
        const decision = await decideHookAction(hook, tel, brain);
        rt.traces.exportTrace({
          mode: hook.mode,
          model_id: decision.strategy?.model_id || 'local/arcade-driver-v0.4',
          user_prompt: `${hook.genre}:${hook.game_id}`,
          world_context: tel,
          actions: [decision],
          backup_verified: false,
          doubt_kit_verdict: decision.ok ? 'PASS' : 'BLOCK',
          doubt_kit_score: decision.ok ? 100 : 0,
          rollback_tested: false,
        });
      }
    }

    mkdirSync(resolve(outFile, '..'), { recursive: true });
    copyFileSync(rt.traces.tracePath, outFile);

    const lines = readFileSync(outFile, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const passCount = lines.filter((l) => l.doubt_kit_verdict === 'PASS').length;
    const blockCount = lines.filter((l) => l.doubt_kit_verdict === 'BLOCK').length;
    return { outFile, total: lines.length, passCount, blockCount };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const summary = await generateRlvrTraces();
  console.log(JSON.stringify({ ok: true, ...summary }));
}
