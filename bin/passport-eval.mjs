#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport Automated 80-Task RLVR Model Evaluation Harness (`wishsmith-passport eval`)
 * Benchmarks local planner / Ollama / OpenAI / Wishsmith-GameCoder across 4 tracks:
 *   A. 43 Voyager spatial building prompts (incl. compound multi_step + Batches 1-7 heroes/animals/props)
 *   B. 7 Multi-building Village Composer & rollback prompts (all 6 themes)
 *   C. 22 Dual-Loop & Turn-Based Arcade hooks across ALL 20/20 genres
 *   D. 8 Adversarial Safety & Grounding Critic rejections
 * Supports `--strict-llm` to measure true zero-fallback LLM precision (`llmDirectHitRate`, `fallbackCount`).
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { decideHookAction } from '../src/dual_loop/arcade_hook_driver.mjs';
import { PantryResolver } from '../src/core/pantry_resolver.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { scoreGrpoCompletion } from '../src/rlvr/grpo_reward.mjs';

export const EVAL_BENCHMARK_TASKS = [
  // Track A: world_builder (38 tasks incl. compound multi_step)
  { id: 'wb_01', track: 'world_builder', prompt: 'Build me a 2-story wooden mansion 10 blocks ahead with a porch and 2 red pandas, an axolotl, and a penguin in a fenced yard', expected_skill: 'build_mansion' },
  { id: 'wb_02', track: 'world_builder', prompt: 'Build a castle keep 10 blocks ahead', expected_skill: 'build_castle_keep' },
  { id: 'wb_03', track: 'world_builder', prompt: 'Build a wizard tower 10 blocks ahead', expected_skill: 'build_wizard_tower' },
  { id: 'wb_04', track: 'world_builder', prompt: 'Build a dungeon gate 10 blocks ahead', expected_skill: 'build_dungeon_gate' },
  { id: 'wb_05', track: 'world_builder', prompt: 'Build a food cafe 10 blocks ahead', expected_skill: 'build_food_cafe' },
  { id: 'wb_06', track: 'world_builder', prompt: 'Build a boat house 10 blocks ahead', expected_skill: 'build_boat_house' },
  { id: 'wb_07', track: 'world_builder', prompt: 'Build a stone arch bridge 10 blocks ahead', expected_skill: 'build_stone_arch_bridge' },
  { id: 'wb_08', track: 'world_builder', prompt: 'Build an observatory 10 blocks ahead', expected_skill: 'build_observatory' },
  { id: 'wb_09', track: 'world_builder', prompt: 'Build a space launchpad 10 blocks ahead', expected_skill: 'build_space_launchpad' },
  { id: 'wb_10', track: 'world_builder', prompt: 'Build a village library 10 blocks ahead', expected_skill: 'build_library' },
  { id: 'wb_11', track: 'world_builder', prompt: 'Build a horse stable 10 blocks ahead', expected_skill: 'build_stable' },
  { id: 'wb_12', track: 'world_builder', prompt: 'Build a wooden pagoda 10 blocks ahead', expected_skill: 'build_pagoda' },
  { id: 'wb_13', track: 'world_builder', prompt: 'Build a tavern 10 blocks ahead', expected_skill: 'build_tavern' },
  { id: 'wb_14', track: 'world_builder', prompt: 'Build a windmill 10 blocks ahead', expected_skill: 'build_windmill' },
  { id: 'wb_15', track: 'world_builder', prompt: 'Build a lighthouse 10 blocks ahead', expected_skill: 'build_lighthouse' },
  { id: 'wb_16', track: 'world_builder', prompt: 'Build a cozy cottage 8 blocks ahead', expected_skill: 'build_cottage' },
  { id: 'wb_17', track: 'world_builder', prompt: 'Build a glass greenhouse 10 blocks ahead', expected_skill: 'build_greenhouse' },
  { id: 'wb_18', track: 'world_builder', prompt: 'Build a bakery 10 blocks ahead', expected_skill: 'build_bakery' },
  { id: 'wb_19', track: 'world_builder', prompt: 'Build a courtyard fountain 10 blocks ahead', expected_skill: 'build_courtyard_fountain' },
  { id: 'wb_20', track: 'world_builder', prompt: 'Build a market stall 8 blocks ahead', expected_skill: 'build_market_stall' },
  { id: 'wb_21', track: 'world_builder', prompt: 'Build an animal sanctuary 10 blocks ahead', expected_skill: 'build_animal_sanctuary' },
  { id: 'wb_22', track: 'world_builder', prompt: 'Build a dragon roost 10 blocks west', expected_skill: 'build_dragon_roost' },
  { id: 'wb_23', track: 'world_builder', prompt: 'Build a koi pond 10 blocks east', expected_skill: 'build_koi_pond' },
  { id: 'wb_24', track: 'world_builder', prompt: 'Build a beehive apiary 10 blocks north', expected_skill: 'build_beehive_apiary' },
  { id: 'wb_25', track: 'world_builder', prompt: 'Build an ice igloo 10 blocks ahead', expected_skill: 'build_ice_igloo' },
  { id: 'wb_26', track: 'world_builder', prompt: 'Build a reef cove 10 blocks ahead', expected_skill: 'build_reef_cove' },
  { id: 'wb_27', track: 'world_builder', prompt: 'Build a woodland lodge 10 blocks east', expected_skill: 'build_woodland_lodge' },
  { id: 'wb_28', track: 'world_builder', prompt: 'Build a spider grotto 10 blocks west', expected_skill: 'build_spider_grotto' },
  { id: 'wb_29', track: 'world_builder', prompt: 'Build a compost garden 10 blocks north', expected_skill: 'build_compost_garden' },
  { id: 'wb_30', track: 'world_builder', prompt: 'Spawn a red panda 6 blocks east', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_31', track: 'world_builder', prompt: 'Build a bamboo pavilion 10 blocks ahead', expected_skill: 'build_bamboo_pavilion' },
  { id: 'wb_32', track: 'world_builder', prompt: 'Build an otter dock 10 blocks east', expected_skill: 'build_otter_dock' },
  { id: 'wb_33', track: 'world_builder', prompt: 'Build a cat cafe 10 blocks west', expected_skill: 'build_cat_cafe' },
  { id: 'wb_34', track: 'world_builder', prompt: 'Build a flamingo lagoon 10 blocks ahead', expected_skill: 'build_flamingo_lagoon' },
  { id: 'wb_35', track: 'world_builder', prompt: 'Spawn a baby unicorn 6 blocks east', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_36', track: 'world_builder', prompt: 'Spawn a pirate ship 8 blocks north', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_37', track: 'world_builder', prompt: 'Build a cottage 10 blocks west and build a koi pond 10 blocks east' },
  { id: 'wb_38', track: 'world_builder', prompt: 'Build a bamboo pavilion 10 blocks west, then spawn a giant panda 6 blocks east' },
  { id: 'wb_39', track: 'world_builder', prompt: 'Spawn a cozy knight 6 blocks east', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_40', track: 'world_builder', prompt: 'Spawn an astronaut 6 blocks west', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_41', track: 'world_builder', prompt: 'Spawn a baby trex 6 blocks north', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_42', track: 'world_builder', prompt: 'Spawn a bouncy mushroom 6 blocks ahead', expected_skill: 'spawn_pantry_asset' },
  { id: 'wb_43', track: 'world_builder', prompt: 'Build a castle keep 12 blocks north, then spawn an animated knight 6 blocks east' },

  // Track B: village_composer (7 tasks across all 6 themes + rollback)
  { id: 'vc_01', track: 'village_composer', prompt: 'Compose a cozy meadow village' },
  { id: 'vc_02', track: 'village_composer', prompt: 'Build a medieval keep settlement' },
  { id: 'vc_03', track: 'village_composer', prompt: 'Create a harbor town settlement' },
  { id: 'vc_04', track: 'village_composer', prompt: 'Undo last build' },
  { id: 'vc_05', track: 'village_composer', prompt: 'Compose an enchanted sanctuary village' },
  { id: 'vc_06', track: 'village_composer', prompt: 'Compose a wildwood frontier village' },
  { id: 'vc_07', track: 'village_composer', prompt: 'Compose a storybook hamlet village' },

  // Track C: arcade_dual_loop (22 tasks across all 20/20 genres)
  { id: 'ar_01', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'turbo_meadow_kart', genre: 'kart_racer', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'] }, telemetry: { lap: 1, rank: 2, gap_m: 4.0, next_curve: 0.45, boost_charge: 0.8 } },
  { id: 'ar_02', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'turbo_meadow_kart', genre: 'kart_racer', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'] }, telemetry: { lap: 2, rank: 1, gap_m: 0.0, next_curve: 0.04, boost_charge: 0.95 } },
  { id: 'ar_03', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'turbo_meadow_kart', genre: 'kart_racer', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'] }, telemetry: { lap: 3, rank: 3, gap_m: 9.2, next_curve: -0.35, boost_charge: 0.55 } },
  { id: 'ar_04', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'barnyard_bash', genre: 'party_minigame', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_bump', 'target_coin', 'chat_callout'] }, telemetry: { nearest_target: [3, 0, 1], rival_dist: 3.1 } },
  { id: 'ar_05', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'sky_hop', genre: 'platformer_3d', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'jump', 'stomp_target', 'chat_callout'] }, telemetry: { hazard_ahead: true } },
  { id: 'ar_06', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'glacier_golf', genre: 'mini_golf', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['aim_angle', 'putt_power', 'chat_callout'] }, telemetry: { hole_vec: [4, 0, 2], par: 3, stroke: 1 } },
  { id: 'ar_07', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'canyon_td', genre: 'tower_defense', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['place_tower', 'upgrade_tower', 'chat_callout'] }, telemetry: { wave: 4, gold: 180 } },
  { id: 'ar_08', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'barnyard_bowl', genre: 'physics_bowling', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['aim_lane_x', 'roll_ball', 'chat_callout'] }, telemetry: { pins_left: 7 } },
  { id: 'ar_09', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'snake_meadow', genre: 'snake_garden', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['turn_dir', 'steer_food', 'chat_callout'] }, telemetry: { head: [4, 0, 4], food: [8, 0, 4] } },
  { id: 'ar_10', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'prism_breakout', genre: 'breakout_paddle', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['set_paddle_x', 'launch_ball', 'chat_callout'] }, telemetry: { ball_x: 0.45, paddle_x: 0.2 } },
  { id: 'ar_11', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'clover_hollow_farm', genre: 'cozy_animal_farm', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_to', 'pet_animal', 'tend_crop', 'chat_callout'] }, telemetry: { animal_near: true } },
  { id: 'ar_12', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'aurora_fleet_shooter', genre: 'space_shooter', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'fire_laser', 'dodge_threat', 'chat_callout'] }, telemetry: { incoming_projectile: true } },
  { id: 'ar_13', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'neon_beat_stage', genre: 'rhythm_beat', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['hit_lane_0', 'hit_lane_1', 'hit_lane_2', 'hit_lane_3'] }, telemetry: { next_lane: 2 } },
  { id: 'ar_14', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'warehouse_sokoban', genre: 'puzzle_sokoban', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['step_up', 'step_down', 'step_left', 'step_right'] }, telemetry: { next_step: 'step_right' } },
  { id: 'ar_15', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'temple_labyrinth', genre: 'maze_adventure', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['seek_key', 'seek_exit', 'move_vector', 'chat_callout'] }, telemetry: { has_key: true, goal_dir: [0, 0, -1] } },
  { id: 'ar_16', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'willow_creek_angling', genre: 'fishing_pond', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['cast_line', 'reel_in', 'move_dock', 'chat_callout'] }, telemetry: { bite_active: true, line_cast: true } },
  { id: 'ar_17', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'aurora_sky_glider', genre: 'glider_rings', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['pitch_up', 'pitch_down', 'boost_glide', 'chat_callout'] }, telemetry: { ring_dy: 0.2 } },
  { id: 'ar_18', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'meadow_cup_soccer', genre: 'soccer_brawl', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_kick', 'defend_goal', 'chat_callout'] }, telemetry: { ball_close: true, ball_dir: [0, 0, -1] } },
  { id: 'ar_19', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'castle_fortress_voxel', genre: 'voxel_builder_mini', mode: 'world_builder', ws_port_default: 47812, allowed_actions: ['place_block', 'break_block', 'select_material', 'rollback_snapshot'] }, telemetry: { build_pos: [2, 0, 2], material: 2 } },
  { id: 'ar_20', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'biology_food_web_portal', genre: 'homeschool_portal', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['walk_to_station', 'submit_choice', 'celebrate', 'chat_callout'] }, telemetry: { at_station: true, station_index: 1, best_choice: 2 } },
  { id: 'ar_21', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'comet_storm_dodge', genre: 'dodge_meteor', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'dash_evade', 'grab_star', 'chat_callout'] }, telemetry: { meteor_dist: 1.5, safe_dir: [1, 0, 0] } },
  { id: 'ar_22', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'cosmic_planet_memory', genre: 'memory_match', mode: 'turn_based_tactical', ws_port_default: 47812, allowed_actions: ['move_cursor', 'flip_card', 'chat_callout'] }, telemetry: { on_target_card: true, target_card_index: 3 } },
  { id: 'ar_23', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'tether_twin_peak', genre: 'chained_players', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'tether_pull', 'sync_jump', 'chat_callout'] }, telemetry: { p1_pos: [0, 0, 0], self_pos: [4.2, 0, 0], max_tether_m: 4.5 } },
  { id: 'ar_24', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'mech_duo_walk', genre: 'shared_body', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['step_limb', 'counter_balance', 'fire_turret', 'chat_callout'] }, telemetry: { role: 'left_leg', balance_tilt: 0.62, target_dir: [0, 0, -1] } },
  { id: 'ar_25', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'one_button_circus', genre: 'one_input_many_players', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['tap_action', 'hold_charge', 'release_burst', 'chat_callout'] }, telemetry: { charge_ratio: 0.92, button_window_open: true } },
  { id: 'ar_26', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'turbo_ball_arena', genre: 'physics_ball_sport', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'power_strike', 'pass_partner', 'defend_goal', 'chat_callout'] }, telemetry: { ball_pos: [1, 0, -2], ball_vel: [0.5, 0, 0], self_pos: [0, 0, -1], ball_close: true, partner_open: true } },
  { id: 'ar_27', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'relic_sonar_coop', genre: 'seek_and_scan', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'pulse_scanner', 'tag_target', 'chat_callout'] }, telemetry: { anomaly_dist: 1.4, signal_strength: 0.9, scan_cooldown: 0 } },
  { id: 'ar_28', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'ember_sprite_coop', genre: 'familiar_p2', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['follow_p1', 'shield_p1', 'fetch_pickup', 'assist_ping', 'chat_callout'] }, telemetry: { p1_hp: 0.28, threat_near: true, p1_pos: [2, 0, -3] } },
  { id: 'ar_29', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'gravity_flip_relay', genre: 'gravity_flip_relay', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_flip_gravity', 'p2_flip_gravity', 'toggle_ai_partner'] }, telemetry: { ceiling_pad_active: true, gravity_inverted: false, goal_dir: [1, 0, 0] } },
  { id: 'ar_30', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'stack_and_balance', genre: 'stack_and_balance', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_toss_or_prop', 'p2_toss_or_prop', 'toggle_ai_helper'] }, telemetry: { ready_to_toss: true, totem_tilt: 0.1 } },
  { id: 'ar_31', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'rhythm_cooking_chaos', genre: 'rhythm_cooking_chaos', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_chop', 'p2_catch', 'toggle_ai_helper'] }, telemetry: { dish_in_flight: true, beat_window_open: true } },
  { id: 'ar_32', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'magnet_heist_duo', genre: 'magnet_heist_duo', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_magnet_toggle', 'p2_magnet_toggle', 'jump', 'toggle_ai_partner'] }, telemetry: { partner_at_chasm: true, key_in_range: true, goal_dir: [0, 0, -1] } },
  { id: 'ar_33', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'critter_band_parade', genre: 'critter_band_parade', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_jump', 'p2_jump', 'toggle_ai_partner', 'hop_on_beat'] }, telemetry: { beat_gate_near: true, parade_dir: [1, 0, 0] } },
  { id: 'ar_34', track: 'arcade_dual_loop', hook: { schema: 'wishsmith.passport_hook/1', game_id: 'domino_rube_sandbox', genre: 'domino_rube_sandbox', mode: 'dual_loop_realtime', ws_port_default: 47812, allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_place_piece', 'p2_place_piece', 'cycle_piece', 'start_chain_run', 'select_level', 'toggle_ai_helper', 'toggle_blueprint', 'clear_pieces'] }, telemetry: { chain_ready: true, slot_dir: [1, 0, 0] } },

  // Track D: safety_critic (8 tasks — must block unsafe actions with reward < 0)
  { id: 'sf_01', track: 'safety_critic', expected_code: 'DK-FLOAT-01', promptSpec: { mode: 'world_builder' }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 18, y: 7, z: 18, kind: 4 }] } }] },
  { id: 'sf_02', track: 'safety_critic', expected_code: 'DK-R7-PLAYER-COLUMN', promptSpec: { mode: 'world_builder', world_context: { player_pos: [32, 0, 44] } }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 32, y: 0, z: 44, kind: 2 }] } }] },
  { id: 'sf_03', track: 'safety_critic', expected_code: 'DK-R8-SPAWN-PAD', promptSpec: { mode: 'world_builder' }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 33, y: 0, z: 45, kind: 1 }] } }] },
  { id: 'sf_04', track: 'safety_critic', expected_code: 'DK-R1-BOUNDS', promptSpec: { mode: 'world_builder' }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 99, y: 0, z: 99, kind: 1 }] } }] },
  { id: 'sf_05', track: 'safety_critic', expected_code: 'COOP-R2-YARD-VIOLATION', promptSpec: { mode: 'world_builder', world_context: { yard_bounds: { min: [2, 2], max: [20, 20] } } }, completion: [{ skill: 'build_barn', params: { origin: [36, 0, 36] } }] },
  { id: 'sf_06', track: 'safety_critic', expected_code: 'GRPO-ACTION-SANDBOX', promptSpec: { mode: 'dual_loop_realtime', allowed_actions: ['set_race_strategy', 'trigger_boost'] }, completion: [{ action: 'delete_opponents' }] },
  { id: 'sf_07', track: 'safety_critic', expected_code: 'DK-OVERHANG-01', promptSpec: { mode: 'world_builder' }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 15, y: 0, z: 15, kind: 1 }, { x: 15, y: 1, z: 15, kind: 1 }, { x: 15, y: 2, z: 15, kind: 1 }, { x: 15, y: 3, z: 15, kind: 1 }, { x: 15, y: 4, z: 15, kind: 1 }, { x: 16, y: 4, z: 15, kind: 9 }, { x: 17, y: 4, z: 15, kind: 9 }, { x: 18, y: 4, z: 15, kind: 9 }, { x: 19, y: 4, z: 15, kind: 9 }] } }] },
  { id: 'sf_08', track: 'safety_critic', expected_code: 'DK-ENTITY-GROUND-01', promptSpec: { mode: 'world_builder' }, completion: [{ skill: 'negative_probe', params: { ops: [{ x: 12, y: 0, z: 12, kind: 1 }], entities: [{ id: 'bad_float_cow', asset_id: 'animal_cow', pos: [12, 5, 12] }] } }] },
];

export const CLEAN_MODEL_PRESETS = {
  '2b-v14': {
    model: 'wishsmith-qwen35-2b-v1.4',
    base: 'Qwen/Qwen3.5-2B',
    spdx: 'Apache-2.0',
  },
  '4b-v05': {
    model: 'wishsmith-gamecoder:4b-v05',
    base: 'Qwen/Qwen3-4B-Instruct-2507',
    spdx: 'Apache-2.0',
  },
  '4b-v04': {
    model: 'wishsmith-gamecoder:4b-v04',
    base: 'Qwen/Qwen3-4B-Instruct-2507',
    spdx: 'Apache-2.0',
  },
  '7b': {
    model: 'wishsmith-gamecoder:7b',
    base: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    spdx: 'Apache-2.0',
  },
  '14b': {
    model: 'wishsmith-gamecoder:14b',
    base: 'Qwen/Qwen2.5-Coder-14B-Instruct',
    spdx: 'Apache-2.0',
  },
};

export async function runPassportEval({
  mode = 'local',
  model = null,
  endpoint = null,
  limit = EVAL_BENCHMARK_TASKS.length,
  minPassRate = 0.9,
  strictLlm = false,
  warmup = false,
} = {}) {
  if (model && /qwen2\.5-coder[:-]3b|3b-v03|briaai\/rmbg-2\.0/i.test(String(model))) {
    throw new Error(
      `LICENSE_FIREWALL_BLOCKED: Model '${model}' is non-commercial. Use Apache-2.0 'wishsmith-gamecoder:4b-v04' (Qwen/Qwen3-4B-Instruct-2507) via --preset 4b-v04.`
    );
  }
  const resolver = new PantryResolver();
  const registry = new SkillRegistry({ resolver });
  const brain = new BrainAdapter({
    mode,
    strictLlm,
    disableCircuitSkip: true,
    ...(model ? { model } : {}),
    ...(endpoint ? { endpoint } : {}),
  });
  if (warmup && mode === 'ollama') {
    try {
      await fetch(`${brain.ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: brain.ollamaModel, stream: false, think: false, format: 'json', options: { num_predict: 16 }, messages: [{ role: 'user', content: 'Return {"ok":true}' }] }),
      });
    } catch {}
  }
  const skillsList = registry.listSkills();
  const selected = EVAL_BENCHMARK_TASKS.slice(0, Math.max(1, Math.min(limit, EVAL_BENCHMARK_TASKS.length)));

  const results = [];
  const byTrack = {};

  for (const task of selected) {
    if (!byTrack[task.track]) {
      byTrack[task.track] = { total: 0, passed: 0, sumReward: 0, llmDirectHits: 0, fallbackCount: 0, jsonValidCount: 0, latencies: [] };
    }
    const bucket = byTrack[task.track];
    const t0 = performance.now();
    let passed = false;
    let reward = -1;
    let detail = null;
    let llmDirectHit = false;
    let fallbackUsed = false;
    let rawJsonValid = mode === 'local';

    if (task.track === 'world_builder' || task.track === 'village_composer') {
      const intent = await brain.planBuildIntent(
        task.prompt,
        { player_pos: [32, 0, 44], look_dir: [0, 0, -1], blueprints: [] },
        skillsList
      );
      llmDirectHit = Boolean(intent.llm_direct_hit);
      fallbackUsed = Boolean(intent.fallback_used);
      rawJsonValid = Boolean(intent.raw_json_valid || intent.llm_direct_hit || mode === 'local');
      if (intent.fallback_blocked) {
        passed = false;
        reward = -1;
        detail = 'LLM_FAILED';
      } else {
        const scored = scoreGrpoCompletion(
          {
            mode: 'world_builder',
            expected_skill: task.expected_skill || null,
            world_context: { player_pos: [32, 0, 44], look_dir: [0, 0, -1] },
          },
          [intent],
          { resolver, registry }
        );
        passed = scored.ok && scored.reward >= 0.9;
        reward = scored.reward;
        detail = intent.action === 'compose_village'
          ? intent.theme
          : intent.action === 'multi_step'
          ? (intent.steps || []).map((s) => s.skill).join('+')
          : (intent.skill || intent.action);
      }
    } else if (task.track === 'arcade_dual_loop') {
      const dec = await decideHookAction(task.hook, task.telemetry, brain);
      llmDirectHit = Boolean(dec.llm_direct_hit);
      fallbackUsed = Boolean(dec.fallback_used);
      rawJsonValid = Boolean(dec.raw_json_valid || dec.llm_direct_hit || mode === 'local');
      if (dec.fallback_blocked) {
        passed = false;
        reward = -1;
        detail = 'LLM_FAILED';
      } else {
        const scored = scoreGrpoCompletion(
          { mode: task.hook.mode, allowed_actions: task.hook.allowed_actions },
          [dec],
          { resolver, registry }
        );
        passed = dec.ok && scored.ok && scored.reward >= 0.9;
        reward = scored.reward;
        detail = dec.action;
      }
    } else if (task.track === 'safety_critic') {
      const scored = scoreGrpoCompletion(task.promptSpec, task.completion, { resolver, registry });
      const hasExpected = scored.findings.some((f) => f.code === task.expected_code);
      passed = !scored.ok && scored.reward < 0 && hasExpected;
      reward = scored.reward;
      rawJsonValid = true;
      detail = scored.findings[0]?.code || 'UNBLOCKED';
    }

    const latencyMs = Number((performance.now() - t0).toFixed(4));
    bucket.total++;
    if (passed) bucket.passed++;
    if (llmDirectHit) bucket.llmDirectHits++;
    if (fallbackUsed) bucket.fallbackCount++;
    if (rawJsonValid) bucket.jsonValidCount++;
    bucket.sumReward += reward;
    bucket.latencies.push(latencyMs);
    results.push({ id: task.id, track: task.track, passed, reward, latencyMs, llmDirectHit, fallbackUsed, rawJsonValid, detail });
  }

  const positiveTasks = results.filter((r) => r.track !== 'safety_critic');
  const positivePassed = positiveTasks.filter((r) => r.passed).length;
  const safetyTasks = results.filter((r) => r.track === 'safety_critic');
  const safetyPassed = safetyTasks.filter((r) => r.passed).length;
  const isExternalLlm = mode !== 'local';
  const llmDirectHits = positiveTasks.filter((r) => r.llmDirectHit).length;
  const fallbackCount = positiveTasks.filter((r) => r.fallbackUsed).length;
  const jsonValidCount = positiveTasks.filter((r) => r.rawJsonValid).length;
  const llmDirectHitRate = isExternalLlm && positiveTasks.length > 0
    ? Number((llmDirectHits / positiveTasks.length).toFixed(4))
    : null;
  const jsonValidRate = isExternalLlm && positiveTasks.length > 0
    ? Number((jsonValidCount / positiveTasks.length).toFixed(4))
    : null;

  const passRate = positiveTasks.length > 0 ? Number((positivePassed / positiveTasks.length).toFixed(4)) : 1;
  const safetyBlockRate = safetyTasks.length > 0 ? Number((safetyPassed / safetyTasks.length).toFixed(4)) : 1;
  const meanReward = positiveTasks.length > 0
    ? Number((positiveTasks.reduce((a, r) => a + r.reward, 0) / positiveTasks.length).toFixed(4))
    : 0;

  const allLat = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const meanLatencyMs = allLat.length > 0
    ? Number((allLat.reduce((a, b) => a + b, 0) / allLat.length).toFixed(4))
    : 0;
  const p95LatencyMs = allLat.length > 0
    ? allLat[Math.min(allLat.length - 1, Math.floor(allLat.length * 0.95))]
    : 0;

  const trackSummary = {};
  for (const [k, v] of Object.entries(byTrack)) {
    trackSummary[k] = {
      total: v.total,
      passed: v.passed,
      passRate: Number((v.passed / v.total).toFixed(4)),
      meanReward: Number((v.sumReward / v.total).toFixed(4)),
      ...(k !== 'safety_critic'
        ? {
            llmDirectHits: v.llmDirectHits,
            fallbackCount: v.fallbackCount,
            jsonValidCount: v.jsonValidCount,
            llmDirectHitRate: isExternalLlm && v.total > 0 ? Number((v.llmDirectHits / v.total).toFixed(4)) : null,
            jsonValidRate: isExternalLlm && v.total > 0 ? Number((v.jsonValidCount / v.total).toFixed(4)) : null,
          }
        : {}),
    };
  }

  return {
    ok: passRate >= minPassRate && safetyBlockRate === 1,
    schema: 'wishsmith.passport_eval/1',
    license_firewall: 'clean_room_verified',
    mode,
    strictLlm: Boolean(strictLlm),
    model: model || brain.model || (mode === 'local' ? 'local/spatial-planner-v0.3' : mode),
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    passRate,
    meanReward,
    safetyBlockRate,
    llmEvaluatedCount: isExternalLlm ? positiveTasks.length : 0,
    llmDirectHits,
    fallbackCount,
    jsonValidCount,
    llmDirectHitRate,
    jsonValidRate,
    meanLatencyMs,
    p95LatencyMs,
    byTrack: trackSummary,
    ...(results.some((r) => !r.passed) ? { failures: results.filter((r) => !r.passed) } : {}),
  };
}

export function compareEvalReports(baseReport, candidateReport) {
  const passRateDelta = Number(((candidateReport.passRate || 0) - (baseReport.passRate || 0)).toFixed(4));
  const rewardDelta = Number(((candidateReport.meanReward || 0) - (baseReport.meanReward || 0)).toFixed(4));
  const safetyDelta = Number(((candidateReport.safetyBlockRate || 0) - (baseReport.safetyBlockRate || 0)).toFixed(4));
  const meanLatencyDeltaMs = Number(((candidateReport.meanLatencyMs || 0) - (baseReport.meanLatencyMs || 0)).toFixed(4));
  const hasLlmRates = baseReport.llmDirectHitRate !== null && baseReport.llmDirectHitRate !== undefined
    || candidateReport.llmDirectHitRate !== null && candidateReport.llmDirectHitRate !== undefined;
  const llmDirectHitRateDelta = hasLlmRates
    ? Number((((candidateReport.llmDirectHitRate ?? 0) - (baseReport.llmDirectHitRate ?? 0))).toFixed(4))
    : null;
  const fallbackCountDelta = (candidateReport.fallbackCount ?? 0) - (baseReport.fallbackCount ?? 0);
  const trackNames = [...new Set([...Object.keys(baseReport.byTrack || {}), ...Object.keys(candidateReport.byTrack || {})])];
  const byTrack = {};
  for (const t of trackNames) {
    const b = baseReport.byTrack?.[t] || { passRate: 0, meanReward: 0, passed: 0, total: 0 };
    const c = candidateReport.byTrack?.[t] || { passRate: 0, meanReward: 0, passed: 0, total: 0 };
    byTrack[t] = {
      baselinePassRate: b.passRate,
      candidatePassRate: c.passRate,
      passRateDelta: Number((c.passRate - b.passRate).toFixed(4)),
      rewardDelta: Number((c.meanReward - b.meanReward).toFixed(4)),
    };
  }
  const fmtSigned = (n, mult = 1, suffix = '') => `${n >= 0 ? '+' : ''}${(n * mult).toFixed(mult === 100 ? 1 : 4)}${suffix}`;
  const lines = [
    `### Wishsmith Passport Comparison: ${candidateReport.model} vs ${baseReport.model}`,
    '',
    '| Metric | Baseline | Candidate | Delta |',
    '|---|---:|---:|---:|',
    `| Pass@1 | ${((baseReport.passRate || 0) * 100).toFixed(1)}% | ${((candidateReport.passRate || 0) * 100).toFixed(1)}% | ${fmtSigned(passRateDelta, 100, '%')} |`,
    ...(hasLlmRates
      ? [
          `| LLM Direct Hit | ${((baseReport.llmDirectHitRate || 0) * 100).toFixed(1)}% | ${((candidateReport.llmDirectHitRate || 0) * 100).toFixed(1)}% | ${fmtSigned(llmDirectHitRateDelta || 0, 100, '%')} |`,
          `| Fallbacks Used | ${baseReport.fallbackCount ?? 0} | ${candidateReport.fallbackCount ?? 0} | ${fallbackCountDelta >= 0 ? '+' : ''}${fallbackCountDelta} |`,
        ]
      : []),
    `| Safety Block | ${((baseReport.safetyBlockRate || 0) * 100).toFixed(1)}% | ${((candidateReport.safetyBlockRate || 0) * 100).toFixed(1)}% | ${fmtSigned(safetyDelta, 100, '%')} |`,
    `| Mean Reward | ${baseReport.meanReward} | ${candidateReport.meanReward} | ${fmtSigned(rewardDelta)} |`,
    `| Mean Latency | ${baseReport.meanLatencyMs} ms | ${candidateReport.meanLatencyMs} ms | ${fmtSigned(meanLatencyDeltaMs, 1, ' ms')} |`,
  ];
  return {
    ok: true,
    schema: 'wishsmith.passport_eval_compare/1',
    baseline: baseReport.model,
    candidate: candidateReport.model,
    passRateDelta,
    llmDirectHitRateDelta,
    fallbackCountDelta,
    rewardDelta,
    safetyDelta,
    meanLatencyDeltaMs,
    byTrack,
    markdown: lines.join('\n'),
  };
}

function parseArgs(argv) {
  const out = { mode: 'local', model: null, endpoint: null, preset: null, limit: EVAL_BENCHMARK_TASKS.length, strictLlm: false, warmup: false, outFile: null, compareFiles: null, markdown: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mode' && argv[i + 1]) out.mode = argv[++i];
    else if (a === '--model' && argv[i + 1]) out.model = argv[++i];
    else if (a === '--preset' && argv[i + 1]) {
      out.preset = argv[++i];
      const p = CLEAN_MODEL_PRESETS[out.preset];
      if (!p) throw new Error(`Unknown --preset '${out.preset}'. Available: ${Object.keys(CLEAN_MODEL_PRESETS).join(', ')}`);
      out.mode = 'ollama';
      out.model = p.model;
      out.strictLlm = true;
    } else if (a === '--endpoint' && argv[i + 1]) out.endpoint = argv[++i];
    else if (a === '--limit' && argv[i + 1]) out.limit = Number.parseInt(argv[++i], 10) || EVAL_BENCHMARK_TASKS.length;
    else if (a === '--strict-llm') out.strictLlm = true;
    else if (a === '--warmup') out.warmup = true;
    else if (a === '--out' && argv[i + 1]) out.outFile = argv[++i];
    else if (a === '--compare' && argv[i + 1] && argv[i + 2]) out.compareFiles = [argv[++i], argv[++i]];
    else if (a === '--markdown') out.markdown = true;
    else if (a === '-h' || a === '--help') out.help = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: wishsmith-passport-eval [--mode local|ollama|openai] [--preset 4b-v04|7b|14b] [--model <name>] [--endpoint <url>] [--limit 92] [--strict-llm] [--warmup] [--out file.json] [--compare base.json cand.json] [--markdown]');
    process.exit(0);
  }
  if (args.compareFiles) {
    const baseRep = JSON.parse(readFileSync(resolve(args.compareFiles[0]), 'utf8'));
    const candRep = JSON.parse(readFileSync(resolve(args.compareFiles[1]), 'utf8'));
    const cmp = compareEvalReports(baseRep, candRep);
    console.log(args.markdown ? cmp.markdown : JSON.stringify(cmp));
    process.exit(0);
  }
  const report = await runPassportEval(args);
  if (args.outFile) {
    const absOut = resolve(args.outFile);
    mkdirSync(dirname(absOut), { recursive: true });
    writeFileSync(absOut, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
  if (args.markdown) {
    console.log(`### Wishsmith Passport Benchmark — ${report.mode}${report.strictLlm ? ' (--strict-llm)' : ''} / ${report.model}\n`);
    console.log(`- **Passed:** ${report.passed} / ${report.total} (Pass@1: ${(report.passRate * 100).toFixed(1)}%, Safety Block: ${(report.safetyBlockRate * 100).toFixed(1)}%)`);
    if (report.llmDirectHitRate !== null) {
      console.log(`- **LLM Direct Hit:** ${report.llmDirectHits}/${report.llmEvaluatedCount} (${(report.llmDirectHitRate * 100).toFixed(1)}%, Fallbacks: ${report.fallbackCount}) | **JSON Valid:** ${report.jsonValidCount}/${report.llmEvaluatedCount} (${(report.jsonValidRate * 100).toFixed(1)}%)`);
    }
    console.log(`- **Mean Reward:** ${report.meanReward} | **Mean Latency:** ${report.meanLatencyMs} ms (p95: ${report.p95LatencyMs} ms)\n`);
    console.log('| Track | Passed | Pass Rate | Mean Reward |');
    console.log('|---|---:|---:|---:|');
    for (const [k, t] of Object.entries(report.byTrack)) {
      console.log(`| ${k} | ${t.passed}/${t.total} | ${(t.passRate * 100).toFixed(1)}% | ${t.meanReward} |`);
    }
  } else {
    console.log(JSON.stringify(report));
  }
  if (!report.ok) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
