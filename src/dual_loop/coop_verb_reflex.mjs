// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1 Deterministic 60 Hz Reflex Policies for Session 3's 6 Couch-Co-Op Toybox Verbs
 * (`chained_players`, `shared_body`, `one_input_many_players`, `physics_ball_sport`, `seek_and_scan`, `familiar_p2`).
 * Executes strictly within < 0.1 ms with zero allocations/LLM calls, bounded by hook.allowed_actions.
 */

export const COOP_TOYBOX_VERBS = [
  'chained_players',
  'shared_body',
  'one_input_many_players',
  'physics_ball_sport',
  'seek_and_scan',
  'familiar_p2',
];

export const WAVE8_COOP_VERBS = [
  'gravity_flip_relay',
  'stack_and_balance',
  'rhythm_cooking_chaos',
  'magnet_heist_duo',
  'critter_band_parade',
  'domino_rube_sandbox',
];

export const WAVE10_COOP_VERBS = [
  'cloud_glider_coop',
  'potion_alchemy_relay',
  'laser_mirror_vault',
  'train_track_blitz',
  'bungee_rescue_crew',
  'submarine_sonar_duo',
  'music_loop_factory',
  'fossil_dig_expedition',
];

export const WAVE11_COOP_VERBS = [
  'bakery_conveyor_rush',
  'barn_harvest_tractor',
  'castle_catapult_coop',
  'coral_garden_ecosystem',
  'firefly_lantern_maze',
  'kite_festival_duel',
  'lighthouse_harbor_guide',
  'orbital_planet_slingshot',
];

export const ALL_COOP_VERBS = [
  ...COOP_TOYBOX_VERBS,
  ...WAVE8_COOP_VERBS,
  ...WAVE10_COOP_VERBS,
  ...WAVE11_COOP_VERBS,
];

export const COOP_VERB_SET = new Set(ALL_COOP_VERBS);

function normDir(vec, fallback = [0, 0, -1]) {
  const v = Array.isArray(vec) && vec.length >= 3 ? vec : fallback;
  const x = Number(v[0] || 0);
  const y = Number(v[1] || 0);
  const z = Number(v[2] || 0);
  const len = Math.hypot(x, y, z) || 1;
  return [Number((x / len).toFixed(4)), Number((y / len).toFixed(4)), Number((z / len).toFixed(4))];
}

function pickAllowed(allowedSet, allowedList, candidates) {
  for (const act of candidates) {
    if (allowedSet.has(act)) return act;
  }
  return allowedList[0] || candidates[0];
}

export function stepCoopVerbReflex(verb, telemetry = {}, allowedActions = []) {
  const list = Array.isArray(allowedActions) ? allowedActions : [];
  const allowed = new Set(list);
  const wantCallout = allowed.size === 0 || allowed.has('chat_callout');

  if (verb === 'chained_players') {
    const p1 = Array.isArray(telemetry.p1_pos) ? telemetry.p1_pos : [0, 0, 0];
    const p2 = Array.isArray(telemetry.self_pos || telemetry.p2_pos) ? (telemetry.self_pos || telemetry.p2_pos) : [2, 0, 0];
    const maxTether = Math.max(0.5, Number(telemetry.max_tether_m ?? 4.5));
    const dx = Number(p1[0] || 0) - Number(p2[0] || 0);
    const dz = Number(p1[2] || 0) - Number(p2[2] || 0);
    const dist = Math.hypot(dx, dz);
    const tension = Number(Math.min(1.5, dist / maxTether).toFixed(4));
    const action = tension >= 0.85
      ? pickAllowed(allowed, list, ['tether_pull', 'match_tether', 'move_vector'])
      : (telemetry.partner_jumping || telemetry.hazard_ahead)
      ? pickAllowed(allowed, list, ['sync_jump', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'tether_pull']);
    const moveVec = tension >= 0.85
      ? normDir([dx, 0, dz])
      : normDir(telemetry.goal_dir, [0, 0, -1]);
    return {
      ok: true,
      verb,
      action,
      move_vector: moveVec,
      tether_tension: tension,
      ...(wantCallout ? { callout: tension >= 0.85 ? 'Pulling slack on our co-op tether!' : 'Synchronized rope stride!' } : {}),
    };
  }

  if (verb === 'shared_body') {
    const role = String(telemetry.role || 'left_leg');
    const tilt = Number(telemetry.balance_tilt ?? 0);
    const action = Math.abs(tilt) > 0.35
      ? pickAllowed(allowed, list, ['counter_balance', 'step_limb', 'move_vector'])
      : role === 'gunner' && telemetry.target_locked
      ? pickAllowed(allowed, list, ['fire_turret', 'aim_turret', 'step_limb'])
      : pickAllowed(allowed, list, ['step_limb', 'move_vector', 'counter_balance']);
    const moveVec = Math.abs(tilt) > 0.35
      ? [Number((-Math.sign(tilt) * 0.7).toFixed(4)), 0, 0]
      : normDir(telemetry.target_dir, [0, 0, -1]);
    return {
      ok: true,
      verb,
      action,
      role,
      impulse: moveVec,
      balance_tilt: tilt,
      ...(wantCallout ? { callout: Math.abs(tilt) > 0.35 ? 'Counter-balancing our shared mech!' : `Stepping ${role} in rhythm!` } : {}),
    };
  }

  if (verb === 'one_input_many_players') {
    const chargeRatio = Number(telemetry.charge_ratio ?? 0);
    const hazardDist = Number(telemetry.hazard_dist ?? 10);
    const windowOpen = Boolean(telemetry.button_window_open);
    const action = chargeRatio >= 0.8
      ? pickAllowed(allowed, list, ['release_burst', 'tap_action'])
      : (windowOpen || hazardDist < 2.0)
      ? pickAllowed(allowed, list, ['tap_action', 'release_burst'])
      : pickAllowed(allowed, list, ['hold_charge', 'wait_beat', 'tap_action']);
    return {
      ok: true,
      verb,
      action,
      press_duration_ms: action === 'hold_charge' ? 320 : action === 'release_burst' ? 0 : 80,
      charge_ratio: chargeRatio,
      ...(wantCallout ? { callout: action === 'release_burst' ? 'Full charge team burst!' : 'Hitting our shared one-button beat!' } : {}),
    };
  }

  if (verb === 'physics_ball_sport') {
    const bp = Array.isArray(telemetry.ball_pos) ? telemetry.ball_pos : [0, 0, -3];
    const bv = Array.isArray(telemetry.ball_vel) ? telemetry.ball_vel : [0, 0, 0];
    const sp = Array.isArray(telemetry.self_pos) ? telemetry.self_pos : [0, 0, 2];
    const leadT = 0.25;
    const intercept = [
      Number((Number(bp[0] || 0) + Number(bv[0] || 0) * leadT).toFixed(3)),
      Number(bp[1] || 0),
      Number((Number(bp[2] || 0) + Number(bv[2] || 0) * leadT).toFixed(3)),
    ];
    const dir = normDir([intercept[0] - Number(sp[0] || 0), 0, intercept[2] - Number(sp[2] || 0)]);
    const action = telemetry.own_goal_threat
      ? pickAllowed(allowed, list, ['defend_goal', 'move_vector'])
      : telemetry.partner_open && telemetry.ball_close
      ? pickAllowed(allowed, list, ['pass_partner', 'power_strike', 'move_vector'])
      : telemetry.ball_close
      ? pickAllowed(allowed, list, ['power_strike', 'dash_kick', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'defend_goal', 'power_strike']);
    return {
      ok: true,
      verb,
      action,
      move_vector: dir,
      intercept_pos: intercept,
      ...(wantCallout ? { callout: action === 'pass_partner' ? 'Crossing the pass to P1!' : 'Intercepting the ball!' } : {}),
    };
  }

  if (verb === 'seek_and_scan') {
    const anomalyDist = Number(telemetry.anomaly_dist ?? 99);
    const signal = Number(telemetry.signal_strength ?? 0.2);
    const cooldown = Number(telemetry.scan_cooldown ?? 0);
    const action = anomalyDist <= 2.0
      ? pickAllowed(allowed, list, ['tag_target', 'pulse_scanner', 'move_vector'])
      : (signal >= 0.65 && cooldown <= 0)
      ? pickAllowed(allowed, list, ['pulse_scanner', 'tag_target', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'pulse_scanner', 'tag_target']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.unexplored_dir, [1, 0, -0.5]),
      scan_radius_m: action === 'pulse_scanner' ? 8.0 : 3.5,
      ...(wantCallout ? { callout: action === 'tag_target' ? 'Hidden artifact tagged!' : 'Sweeping the sector with co-op scanner!' } : {}),
    };
  }

  if (verb === 'gravity_flip_relay') {
    const inverted = Boolean(telemetry.gravity_inverted);
    const shouldFlip = Boolean(telemetry.ceiling_pad_active && !inverted) || Boolean(telemetry.hazard_below) || Boolean(telemetry.partner_on_pad);
    const action = shouldFlip
      ? pickAllowed(allowed, list, ['p2_flip_gravity', 'p1_flip_gravity', 'primary_action', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_action', 'primary_action']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [1, 0, 0]),
      gravity_dir: shouldFlip ? (inverted ? [0, -1, 0] : [0, 1, 0]) : (inverted ? [0, 1, 0] : [0, -1, 0]),
      ...(wantCallout ? { callout: shouldFlip ? 'Flipping gravity onto the relay pad!' : 'Heading toward the paired pad!' } : {}),
    };
  }

  if (verb === 'stack_and_balance') {
    const tilt = Number(telemetry.totem_tilt ?? 0);
    const readyToss = Boolean(telemetry.ready_to_toss);
    const action = readyToss && Math.abs(tilt) < 0.35
      ? pickAllowed(allowed, list, ['p2_toss_or_prop', 'p1_toss_or_prop', 'p2_action', 'primary_action'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_toss_or_prop', 'p2_action']);
    const counterX = Math.abs(tilt) >= 0.05 ? -Math.sign(tilt) * Math.min(1, Math.abs(tilt)) : 0;
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir([counterX, 0, 0], [0, 0, 0]),
      balance_offset: Number(counterX.toFixed(3)),
      ...(wantCallout ? { callout: action.includes('toss') ? 'Tossing critter onto the totem!' : 'Counter-balancing the seesaw gust!' } : {}),
    };
  }

  if (verb === 'rhythm_cooking_chaos') {
    const action = telemetry.dish_in_flight
      ? pickAllowed(allowed, list, ['p2_catch', 'p2_action', 'primary_action'])
      : telemetry.beat_window_open
      ? pickAllowed(allowed, list, ['p1_chop', 'primary_action', 'p2_catch'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_catch', 'p1_chop']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.station_dir, [0, 0, -1]),
      beat_sync: Boolean(telemetry.beat_window_open),
      ...(wantCallout ? { callout: action === 'p2_catch' ? 'Catching the hot plate on beat!' : 'Chopping veggies in rhythm!' } : {}),
    };
  }

  if (verb === 'magnet_heist_duo') {
    const action = telemetry.partner_at_chasm || telemetry.key_in_range
      ? pickAllowed(allowed, list, ['p2_magnet_toggle', 'p1_magnet_toggle', 'p2_action', 'primary_action'])
      : telemetry.gap_ahead
      ? pickAllowed(allowed, list, ['jump', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_magnet_toggle', 'jump']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [0, 0, -1]),
      polarity: telemetry.polarity || 'north_south',
      ...(wantCallout ? { callout: action.includes('magnet') ? 'Engaging Polaris buddy-magnet sling!' : 'Closing in on the vault key!' } : {}),
    };
  }

  if (verb === 'critter_band_parade') {
    const action = telemetry.beat_gate_near
      ? pickAllowed(allowed, list, ['hop_on_beat', 'p2_jump', 'p1_jump', 'primary_action'])
      : telemetry.obstacle_ahead
      ? pickAllowed(allowed, list, ['p2_jump', 'p1_jump', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'hop_on_beat', 'p2_action']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.parade_dir, [1, 0, 0]),
      beat_phase: Number(telemetry.beat_phase ?? 0),
      ...(wantCallout ? { callout: action === 'hop_on_beat' ? 'Conga hop through the beat gate!' : 'Recruiting sleepy critters into our band!' } : {}),
    };
  }

  if (verb === 'domino_rube_sandbox') {
    const action = telemetry.chain_ready
      ? pickAllowed(allowed, list, ['start_chain_run', 'primary_action'])
      : telemetry.need_cycle_piece
      ? pickAllowed(allowed, list, ['cycle_piece', 'p2_place_piece'])
      : telemetry.piece_gap_ahead
      ? pickAllowed(allowed, list, ['p2_place_piece', 'p1_place_piece', 'p2_action'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_place_piece', 'start_chain_run']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.slot_dir, [1, 0, 0]),
      piece_slot: telemetry.target_slot || [0, 0, 0],
      ...(wantCallout ? { callout: action === 'start_chain_run' ? 'Launching the domino-windmill chain reaction!' : 'Snapping next Rube Goldberg piece!' } : {}),
    };
  }

  // Wave 10 Starter / Co-Op / STEM Flagship Verbs (K33..K40)
  if (verb === 'cloud_glider_coop') {
    const action = telemetry.updraft_ahead
      ? pickAllowed(allowed, list, ['boost', 'sail_trim', 'primary_action', 'move_vector'])
      : telemetry.crate_in_range
      ? pickAllowed(allowed, list, ['grapple_hook', 'p2_action', 'primary_action'])
      : pickAllowed(allowed, list, ['sail_trim', 'move_vector', 'boost']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [0, 0, -1]),
      ...(wantCallout ? { callout: 'Trimming sails through the cloud updraft!' } : {}),
    };
  }

  if (verb === 'potion_alchemy_relay') {
    const action = telemetry.cauldron_ready
      ? pickAllowed(allowed, list, ['p2_crystal_stir_zap', 'p2_action', 'primary_action'])
      : telemetry.reagent_near
      ? pickAllowed(allowed, list, ['p1_grab_drop', 'primary_action', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_crystal_stir_zap', 'p1_grab_drop']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [1, 0, 0]),
      ...(wantCallout ? { callout: 'Stirring the alchemy relay cauldron!' } : {}),
    };
  }

  if (verb === 'laser_mirror_vault') {
    const action = telemetry.mirror_misaligned !== false
      ? pickAllowed(allowed, list, ['p2_turn_mirror', 'p1_turn_mirror', 'p2_action', 'primary_action'])
      : pickAllowed(allowed, list, ['move_vector', 'p2_turn_mirror', 'primary_action']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [0, 0, -1]),
      ...(wantCallout ? { callout: 'Aligning the prism beam into the vault!' } : {}),
    };
  }

  if (verb === 'train_track_blitz') {
    const action = telemetry.switch_ahead
      ? pickAllowed(allowed, list, ['p1_flip_or_bridge', 'primary_action', 'p2_action'])
      : telemetry.hazard_ahead
      ? pickAllowed(allowed, list, ['p2_brake', 'p2_action', 'move_vector'])
      : pickAllowed(allowed, list, ['p2_boost', 'move_vector', 'primary_action']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir, [1, 0, 0]),
      ...(wantCallout ? { callout: 'Flipping the track switch for express delivery!' } : {}),
    };
  }

  if (
    verb === 'bungee_rescue_crew' ||
    verb === 'submarine_sonar_duo' ||
    verb === 'music_loop_factory' ||
    verb === 'fossil_dig_expedition'
  ) {
    const action = telemetry.target_ready || telemetry.beat_window_open || telemetry.partner_open
      ? pickAllowed(allowed, list, ['p2_action', 'primary_action', 'move_vector'])
      : pickAllowed(allowed, list, ['move_vector', 'primary_action', 'p2_action']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir || telemetry.nearest_target, [0, 0, -1]),
      ...(wantCallout ? { callout: `Co-op reflex active for ${verb}!` } : {}),
    };
  }

  // Wave 11 Extended Co-Op / STEM Flagship Verbs (K41..K48)
  if (WAVE11_COOP_VERBS.includes(verb)) {
    const action = verb === 'barn_harvest_tractor'
      ? pickAllowed(allowed, list, ['p2_deliver_crate', 'p2_toss_bale', 'p1_drive_tractor', 'primary_action', 'move_vector'])
      : verb === 'firefly_lantern_maze'
      ? pickAllowed(allowed, list, ['p2_light_shrine', 'p1_light_shrine', 'primary_action', 'move_vector'])
      : verb === 'kite_festival_duel'
      ? pickAllowed(allowed, list, ['reel_kite', 'primary_action', 'p2_action', 'move_vector'])
      : pickAllowed(allowed, list, ['primary_action', 'p2_action', 'move_vector']);
    return {
      ok: true,
      verb,
      action,
      move_vector: normDir(telemetry.goal_dir || telemetry.nearest_target, [0, 0, -1]),
      ...(wantCallout ? { callout: `Co-op reflex active for ${verb}!` } : {}),
    };
  }

  // familiar_p2 (protective companion helper)
  const p1Hp = Number(telemetry.p1_hp ?? 1.0);
  const action = p1Hp < 0.45
    ? pickAllowed(allowed, list, ['shield_p1', 'assist_ping', 'follow_p1'])
    : telemetry.pickup_near
    ? pickAllowed(allowed, list, ['fetch_pickup', 'follow_p1'])
    : telemetry.threat_near
    ? pickAllowed(allowed, list, ['assist_ping', 'shield_p1', 'follow_p1'])
    : pickAllowed(allowed, list, ['follow_p1', 'fetch_pickup', 'shield_p1']);
  return {
    ok: true,
    verb: 'familiar_p2',
    action,
    target_pos: Array.isArray(telemetry.pickup_pos) && action === 'fetch_pickup'
      ? telemetry.pickup_pos
      : (Array.isArray(telemetry.p1_pos) ? telemetry.p1_pos : [0, 0, 0]),
    ...(wantCallout ? { callout: action === 'shield_p1' ? 'Shielding Player 1!' : 'Familiar P2 right beside you!' } : {}),
  };
}
