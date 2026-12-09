// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport — Synchronized 40-Kit Arcade Catalog (`src/dual_loop/arcade_kit_catalog.mjs`)
 *
 * Registers and validates all 40 core Wishsmith Arcade kits:
 *   - 20 Canonical Genres (`G01`..`G20`)
 *   - 20 Core Starter / Co-Op / STEM Kits (`K21`..`K40`):
 *       * 6 Couch-Co-Op Core Kits (`K21`..`K26`)
 *       * 6 Wave 8 Co-Op Kits (`K27`..`K32`)
 *       * 8 Wave 10 Co-Op & STEM Flagship Kits (`K33`..`K40`)
 *
 * Also exposes `WAVE11_EXTENDED_KITS` (8 Wave 11 flagships) so Passport covers
 * both the canonical 40-kit specification and full Arcade v3.5.0 (48 kits).
 */

export const CANONICAL_G01_G20_GENRES = Object.freeze([
  {
    code: 'G01',
    kit: 'kart_racer',
    tier: 'canonical_genre',
    category: 'racing',
    sample_game_id: 'meadow_gp_kart',
    mode: 'dual_loop_realtime',
    allowed_actions: ['set_race_strategy', 'steer_target', 'trigger_boost', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G02',
    kit: 'party_minigame',
    tier: 'canonical_genre',
    category: 'party',
    sample_game_id: 'barnyard_bash_party',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'dash_bump', 'target_coin', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G03',
    kit: 'platformer_3d',
    tier: 'canonical_genre',
    category: 'action',
    sample_game_id: 'astronaut_orbit_hop',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'jump', 'stomp_target', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G04',
    kit: 'mini_golf',
    tier: 'canonical_genre',
    category: 'sports',
    sample_game_id: 'glacier_bank_golf',
    mode: 'turn_based_tactical',
    allowed_actions: ['aim_angle', 'putt_power', 'reset_hole', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G05',
    kit: 'cozy_animal_farm',
    tier: 'canonical_genre',
    category: 'cozy',
    sample_game_id: 'axolotl_lagoon_sanctuary',
    mode: 'world_builder',
    allowed_actions: ['move_to', 'pet_animal', 'tend_crop', 'chat_callout'],
    rollback_supported: true,
  },
  {
    code: 'G06',
    kit: 'tower_defense',
    tier: 'canonical_genre',
    category: 'strategy',
    sample_game_id: 'canyon_bridge_defense',
    mode: 'turn_based_tactical',
    allowed_actions: ['place_tower', 'upgrade_tower', 'select_pad', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G07',
    kit: 'physics_bowling',
    tier: 'canonical_genre',
    category: 'sports',
    sample_game_id: 'barnyard_alley_bowl',
    mode: 'turn_based_tactical',
    allowed_actions: ['aim_lane_x', 'set_spin', 'roll_ball', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G08',
    kit: 'maze_adventure',
    tier: 'canonical_genre',
    category: 'adventure',
    sample_game_id: 'amber_temple_maze',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'seek_key', 'seek_exit', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G09',
    kit: 'fishing_pond',
    tier: 'canonical_genre',
    category: 'cozy',
    sample_game_id: 'arctic_ice_fishing',
    mode: 'turn_based_tactical',
    allowed_actions: ['cast_line', 'reel_in', 'move_dock', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G10',
    kit: 'rhythm_beat',
    tier: 'canonical_genre',
    category: 'music',
    sample_game_id: 'campfire_drum_beat',
    mode: 'dual_loop_realtime',
    allowed_actions: ['hit_lane_0', 'hit_lane_1', 'hit_lane_2', 'hit_lane_3'],
    rollback_supported: false,
  },
  {
    code: 'G11',
    kit: 'puzzle_sokoban',
    tier: 'canonical_genre',
    category: 'puzzle',
    sample_game_id: 'bakery_pantry_sokoban',
    mode: 'turn_based_tactical',
    allowed_actions: ['step_up', 'step_down', 'step_left', 'step_right', 'undo'],
    rollback_supported: true,
  },
  {
    code: 'G12',
    kit: 'space_shooter',
    tier: 'canonical_genre',
    category: 'arcade',
    sample_game_id: 'asteroid_belt_shooter',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'fire_laser', 'dodge_threat', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G13',
    kit: 'glider_rings',
    tier: 'canonical_genre',
    category: 'flight',
    sample_game_id: 'aurora_sky_glider',
    mode: 'dual_loop_realtime',
    allowed_actions: ['pitch_up', 'pitch_down', 'boost_glide', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G14',
    kit: 'soccer_brawl',
    tier: 'canonical_genre',
    category: 'sports',
    sample_game_id: 'glacier_rink_soccer',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'dash_kick', 'defend_goal', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G15',
    kit: 'voxel_builder_mini',
    tier: 'canonical_genre',
    category: 'sandbox',
    sample_game_id: 'castle_fortress_voxel',
    mode: 'world_builder',
    allowed_actions: ['place_block', 'break_block', 'select_material', 'rollback_snapshot'],
    rollback_supported: true,
  },
  {
    code: 'G16',
    kit: 'homeschool_portal',
    tier: 'canonical_genre',
    category: 'stem',
    sample_game_id: 'biology_food_web_portal',
    mode: 'turn_based_tactical',
    allowed_actions: ['walk_to_station', 'submit_choice', 'celebrate', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G17',
    kit: 'snake_garden',
    tier: 'canonical_genre',
    category: 'arcade',
    sample_game_id: 'berry_patch_snake',
    mode: 'dual_loop_realtime',
    allowed_actions: ['turn_up', 'turn_down', 'turn_left', 'turn_right'],
    rollback_supported: false,
  },
  {
    code: 'G18',
    kit: 'breakout_paddle',
    tier: 'canonical_genre',
    category: 'arcade',
    sample_game_id: 'castle_gate_breakout',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_paddle_x', 'launch_ball', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G19',
    kit: 'dodge_meteor',
    tier: 'canonical_genre',
    category: 'arcade',
    sample_game_id: 'comet_storm_dodge',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'dash_evade', 'grab_star', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'G20',
    kit: 'memory_match',
    tier: 'canonical_genre',
    category: 'stem',
    sample_game_id: 'cosmic_planet_memory',
    mode: 'turn_based_tactical',
    allowed_actions: ['move_cursor', 'flip_card', 'chat_callout'],
    rollback_supported: false,
  },
]);

export const CORE_20_COOP_STEM_KITS = Object.freeze([
  // 6 Couch-Co-Op Core Kits (K21..K26)
  {
    code: 'K21',
    kit: 'chained_players',
    tier: 'coop_core',
    category: 'coop',
    sample_game_id: 'chained_players',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'jump', 'anchor_reel', 'toggle_ai', 'reset', 'chat_callout'],
    rollback_supported: false,
  },
  {
    code: 'K22',
    kit: 'shared_body',
    tier: 'coop_core',
    category: 'coop',
    sample_game_id: 'shared_body',
    mode: 'dual_loop_realtime',
    allowed_actions: ['steer_drive', 'boost_dash', 'turbo_stomp', 'aim_turret', 'fire_cannon', 'toggle_ai_copilot', 'reset_arena'],
    rollback_supported: false,
  },
  {
    code: 'K23',
    kit: 'one_input_many_players',
    tier: 'coop_core',
    category: 'coop',
    sample_game_id: 'one_input_many_players',
    mode: 'dual_loop_realtime',
    allowed_actions: ['p1_tap', 'p1_hold', 'p1_release', 'p2_tap', 'p3_tap', 'p4_tap', 'restart'],
    rollback_supported: false,
  },
  {
    code: 'K24',
    kit: 'physics_ball_sport',
    tier: 'coop_core',
    category: 'coop',
    sample_game_id: 'physics_ball_sport',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'dash_kick', 'toggle_p2_ai', 'reset_match'],
    rollback_supported: false,
  },
  {
    code: 'K25',
    kit: 'seek_and_scan',
    tier: 'coop_core',
    category: 'stem_coop',
    sample_game_id: 'seek_and_scan',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_p1', 'move_p2', 'dig_p1', 'dig_p2', 'toggle_ai_p2', 'reset_hunt'],
    rollback_supported: false,
  },
  {
    code: 'K26',
    kit: 'familiar_p2',
    tier: 'coop_core',
    category: 'coop',
    sample_game_id: 'familiar_p2',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'jump', 'p2_move', 'p2_place', 'p2_cycle_tool', 'toggle_ai', 'restart'],
    rollback_supported: false,
  },
  // 6 Wave 8 Co-Op Kits (K27..K32)
  {
    code: 'K27',
    kit: 'gravity_flip_relay',
    tier: 'coop_wave8',
    category: 'stem_coop',
    sample_game_id: 'gravity_flip_relay',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_flip_gravity', 'p2_flip_gravity', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K28',
    kit: 'stack_and_balance',
    tier: 'coop_wave8',
    category: 'stem_coop',
    sample_game_id: 'stack_and_balance',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_toss_or_prop', 'p2_toss_or_prop', 'toggle_ai_helper'],
    rollback_supported: false,
  },
  {
    code: 'K29',
    kit: 'rhythm_cooking_chaos',
    tier: 'coop_wave8',
    category: 'coop',
    sample_game_id: 'rhythm_cooking_chaos',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_chop', 'p2_catch', 'toggle_ai_helper'],
    rollback_supported: false,
  },
  {
    code: 'K30',
    kit: 'magnet_heist_duo',
    tier: 'coop_wave8',
    category: 'stem_coop',
    sample_game_id: 'magnet_heist_duo',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_magnet_toggle', 'p2_magnet_toggle', 'jump', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K31',
    kit: 'critter_band_parade',
    tier: 'coop_wave8',
    category: 'music_coop',
    sample_game_id: 'critter_band_parade',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_jump', 'p2_jump', 'toggle_ai_partner', 'hop_on_beat'],
    rollback_supported: false,
  },
  {
    code: 'K32',
    kit: 'domino_rube_sandbox',
    tier: 'coop_wave8',
    category: 'stem_coop',
    sample_game_id: 'domino_rube_sandbox',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_place_piece', 'p2_place_piece', 'cycle_piece', 'start_chain_run', 'select_level', 'toggle_ai_helper', 'toggle_blueprint', 'clear_pieces'],
    rollback_supported: false,
  },
  // 8 Wave 10 Starter / Co-Op / STEM Flagship Kits (K33..K40)
  {
    code: 'K33',
    kit: 'cloud_glider_coop',
    tier: 'coop_wave10',
    category: 'coop',
    sample_game_id: 'cloud_glider_coop',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'boost', 'sail_trim', 'grapple_hook', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K34',
    kit: 'potion_alchemy_relay',
    tier: 'coop_wave10',
    category: 'stem_coop',
    sample_game_id: 'potion_alchemy_relay',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_grab_drop', 'p2_crystal_stir_zap', 'toggle_ai_helper'],
    rollback_supported: false,
  },
  {
    code: 'K35',
    kit: 'laser_mirror_vault',
    tier: 'coop_wave10',
    category: 'stem_coop',
    sample_game_id: 'laser_mirror_vault',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_turn_mirror', 'p2_turn_mirror', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K36',
    kit: 'train_track_blitz',
    tier: 'coop_wave10',
    category: 'stem_coop',
    sample_game_id: 'train_track_blitz',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_flip_or_bridge', 'p2_boost', 'p2_brake', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K37',
    kit: 'bungee_rescue_crew',
    tier: 'coop_wave10',
    category: 'coop',
    sample_game_id: 'bungee_rescue_crew',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset'],
    rollback_supported: false,
  },
  {
    code: 'K38',
    kit: 'submarine_sonar_duo',
    tier: 'coop_wave10',
    category: 'stem_coop',
    sample_game_id: 'submarine_sonar_duo',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K39',
    kit: 'music_loop_factory',
    tier: 'coop_wave10',
    category: 'stem_music',
    sample_game_id: 'music_loop_factory',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset'],
    rollback_supported: false,
  },
  {
    code: 'K40',
    kit: 'fossil_dig_expedition',
    tier: 'coop_wave10',
    category: 'stem_coop',
    sample_game_id: 'fossil_dig_expedition',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset'],
    rollback_supported: false,
  },
]);

export const WAVE11_EXTENDED_KITS = Object.freeze([
  {
    code: 'K41',
    kit: 'bakery_conveyor_rush',
    tier: 'coop_wave11',
    category: 'coop',
    sample_game_id: 'bakery_conveyor_rush',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K42',
    kit: 'barn_harvest_tractor',
    tier: 'coop_wave11',
    category: 'coop',
    sample_game_id: 'barn_harvest_tractor',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_drive_tractor', 'p1_toggle_gear', 'p2_ring_bell', 'p2_toss_bale', 'p2_deliver_crate', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K43',
    kit: 'castle_catapult_coop',
    tier: 'coop_wave11',
    category: 'coop',
    sample_game_id: 'castle_catapult_coop',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset'],
    rollback_supported: false,
  },
  {
    code: 'K44',
    kit: 'coral_garden_ecosystem',
    tier: 'coop_wave11',
    category: 'stem_coop',
    sample_game_id: 'coral_garden_ecosystem',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K45',
    kit: 'firefly_lantern_maze',
    tier: 'coop_wave11',
    category: 'coop',
    sample_game_id: 'firefly_lantern_maze',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'p1_light_shrine', 'p2_light_shrine', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K46',
    kit: 'kite_festival_duel',
    tier: 'coop_wave11',
    category: 'coop',
    sample_game_id: 'kite_festival_duel',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'reel_kite', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K47',
    kit: 'lighthouse_harbor_guide',
    tier: 'coop_wave11',
    category: 'stem_coop',
    sample_game_id: 'lighthouse_harbor_guide',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'toggle_ai_partner'],
    rollback_supported: false,
  },
  {
    code: 'K48',
    kit: 'orbital_planet_slingshot',
    tier: 'coop_wave11',
    category: 'stem_coop',
    sample_game_id: 'orbital_planet_slingshot',
    mode: 'dual_loop_realtime',
    allowed_actions: ['move_vector', 'primary_action', 'p2_action', 'reset', 'toggle_ai_partner'],
    rollback_supported: false,
  },
]);

/**
 * Exact 40-Kit Arcade Core Catalog: 20 canonical G01..G20 genres + 20 core starter/co-op/STEM kits.
 */
export const ARCADE_40_KITS = Object.freeze([...CANONICAL_G01_G20_GENRES, ...CORE_20_COOP_STEM_KITS]);

/**
 * Full synchronized Arcade catalog (40 core kits + 8 Wave 11 extended flagships = 48 kits).
 */
export const ARCADE_ALL_KITS = Object.freeze([...ARCADE_40_KITS, ...WAVE11_EXTENDED_KITS]);

const KIT_BY_ID = new Map(ARCADE_ALL_KITS.map((k) => [k.kit, k]));
const KIT_BY_CODE = new Map(ARCADE_ALL_KITS.map((k) => [k.code, k]));

export const WAVE10_COOP_VERBS = Object.freeze(CORE_20_COOP_STEM_KITS.slice(12).map((k) => k.kit));
export const WAVE11_COOP_VERBS = Object.freeze(WAVE11_EXTENDED_KITS.map((k) => k.kit));

export function getArcadeKit(idOrCode) {
  const key = String(idOrCode || '').trim();
  return KIT_BY_ID.get(key) || KIT_BY_CODE.get(key.toUpperCase()) || null;
}

export function listArcadeKits({ includeExtended = false } = {}) {
  return includeExtended ? [...ARCADE_ALL_KITS] : [...ARCADE_40_KITS];
}

export function buildPassportHookForKit(kitEntry, overrides = {}) {
  const entry = typeof kitEntry === 'string' ? getArcadeKit(kitEntry) : kitEntry;
  if (!entry) return null;
  return {
    schema: 'wishsmith.passport_hook/1',
    game_id: overrides.game_id || entry.sample_game_id || entry.kit,
    genre: entry.kit,
    kit_code: entry.code,
    mode: overrides.mode || entry.mode,
    ws_port_default: overrides.ws_port_default ?? 47812,
    telemetry_hz: overrides.telemetry_hz ?? 2,
    reflex_hz: overrides.reflex_hz ?? 60,
    allowed_actions: overrides.allowed_actions || [...entry.allowed_actions],
    rollback_supported: overrides.rollback_supported ?? Boolean(entry.rollback_supported),
  };
}

/**
 * Validates all 40 core Arcade kits (and optionally Wave 11 extended kits):
 *   - Exact 20 canonical G01..G20 genres + 20 core starter/co-op/STEM kits
 *   - Unique kit IDs and codes
 *   - Valid wishsmith.passport_hook/1 structure and non-empty allowed_actions
 */
export function validateArcadeKitCatalog({ includeExtended = false } = {}) {
  const kits = listArcadeKits({ includeExtended });
  const errors = [];
  const seenIds = new Set();
  const seenCodes = new Set();
  const validModes = new Set(['dual_loop_realtime', 'world_builder', 'turn_based', 'turn_based_tactical']);

  if (CANONICAL_G01_G20_GENRES.length !== 20) {
    errors.push(`Expected 20 canonical G01..G20 genres, found ${CANONICAL_G01_G20_GENRES.length}`);
  }
  if (CORE_20_COOP_STEM_KITS.length !== 20) {
    errors.push(`Expected 20 core starter/co-op/STEM kits, found ${CORE_20_COOP_STEM_KITS.length}`);
  }
  if (ARCADE_40_KITS.length !== 40) {
    errors.push(`Expected exactly 40 Arcade kits in ARCADE_40_KITS, found ${ARCADE_40_KITS.length}`);
  }

  for (let i = 0; i < 20; i++) {
    const expectedCode = `G${String(i + 1).padStart(2, '0')}`;
    if (CANONICAL_G01_G20_GENRES[i]?.code !== expectedCode) {
      errors.push(`Missing canonical genre code ${expectedCode}`);
    }
  }

  for (const entry of kits) {
    if (!entry.kit || typeof entry.kit !== 'string') {
      errors.push(`Invalid kit id on ${entry.code}`);
    } else if (seenIds.has(entry.kit)) {
      errors.push(`Duplicate kit id '${entry.kit}'`);
    } else {
      seenIds.add(entry.kit);
    }

    if (!entry.code || seenCodes.has(entry.code)) {
      errors.push(`Missing or duplicate kit code '${entry.code}'`);
    } else {
      seenCodes.add(entry.code);
    }

    if (!validModes.has(entry.mode)) {
      errors.push(`Invalid mode '${entry.mode}' for kit '${entry.kit}'`);
    }
    if (!Array.isArray(entry.allowed_actions) || entry.allowed_actions.length === 0) {
      errors.push(`Empty allowed_actions for kit '${entry.kit}'`);
    }
  }

  return {
    ok: errors.length === 0,
    total_kits: kits.length,
    canonical_genres_count: CANONICAL_G01_G20_GENRES.length,
    core_coop_stem_count: CORE_20_COOP_STEM_KITS.length,
    extended_wave11_count: includeExtended ? WAVE11_EXTENDED_KITS.length : 0,
    errors,
  };
}
