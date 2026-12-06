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

export const COOP_VERB_SET = new Set(COOP_TOYBOX_VERBS);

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
