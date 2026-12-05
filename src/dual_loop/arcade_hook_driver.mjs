/**
 * Universal wishsmith.passport_hook/1 Driver
 * Validates genre sidecars (kart_racer, party_minigame, platformer_3d, mini_golf, world_builder)
 * and enforces strict allowed_actions filtering on every Layer 3 decision.
 */

const VALID_MODES = new Set(['dual_loop_realtime', 'world_builder', 'turn_based', 'turn_based_tactical']);

export function validatePassportHook(hook) {
  const errors = [];
  if (!hook || typeof hook !== 'object') {
    return { ok: false, errors: ['Hook must be a JSON object'] };
  }
  if (hook.schema !== 'wishsmith.passport_hook/1') {
    errors.push(`Invalid schema '${hook.schema}' (expected wishsmith.passport_hook/1)`);
  }
  if (!hook.game_id || typeof hook.game_id !== 'string') {
    errors.push('Missing string game_id');
  }
  if (!hook.genre || typeof hook.genre !== 'string') {
    errors.push('Missing string genre');
  }
  if (!VALID_MODES.has(hook.mode)) {
    errors.push(`Invalid mode '${hook.mode}'`);
  }
  if (!Array.isArray(hook.allowed_actions) || hook.allowed_actions.length === 0) {
    errors.push('allowed_actions must be a non-empty array');
  }
  if (!Number.isFinite(Number(hook.ws_port_default))) {
    errors.push('ws_port_default must be a finite port number');
  }
  return { ok: errors.length === 0, errors };
}

export async function decideHookAction(hook, telemetry = {}, brainAdapter = null) {
  const check = validatePassportHook(hook);
  if (!check.ok) {
    return { ok: false, errors: check.errors };
  }

  const allowed = new Set(hook.allowed_actions);
  const genre = hook.genre;

  if (genre === 'kart_racer') {
    const strat = brainAdapter
      ? await brainAdapter.planRaceStrategy(telemetry)
      : {
          line: 'apex_hug',
          aggression: 0.78,
          drift_style: 'early',
          boost_now: Boolean(telemetry.boost_charge >= 0.45 && Math.abs(telemetry.next_curve || 0) < 0.25),
          banter: 'Taking the clean racing line!',
          model_id: 'local/tactical-racer-v0.2',
        };

    const action = allowed.has('set_race_strategy')
      ? 'set_race_strategy'
      : allowed.has('trigger_boost') && strat.boost_now
      ? 'trigger_boost'
      : hook.allowed_actions[0];

    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      strategy: strat,
      ...(allowed.has('chat_callout') ? { callout: strat.banter } : {}),
    };
  }

  if (genre === 'party_minigame') {
    const target = telemetry.nearest_target || [1, 0, 0];
    const len = Math.hypot(target[0] || 0, target[2] || 0) || 1;
    const action = telemetry.rival_dist < 1.8 && allowed.has('dash_bump')
      ? 'dash_bump'
      : allowed.has('target_coin')
      ? 'target_coin'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: [(target[0] || 0) / len, 0, (target[2] || 0) / len],
      ...(allowed.has('chat_callout') ? { callout: 'Going for the gold coin!' } : {}),
    };
  }

  if (genre === 'platformer_3d') {
    const action = telemetry.hazard_ahead && allowed.has('jump')
      ? 'jump'
      : telemetry.hazard_ahead && allowed.has('jump_trigger')
      ? 'jump_trigger'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: telemetry.goal_dir || [0, 0, -1],
      jump: Boolean(telemetry.hazard_ahead || telemetry.gap_ahead),
      ...(allowed.has('chat_callout') ? { callout: 'Clearing the next platform!' } : {}),
    };
  }

  if (genre === 'mini_golf') {
    const dx = Number(telemetry.hole_delta?.[0] ?? 0);
    const dz = Number(telemetry.hole_delta?.[2] ?? -5);
    const dist = Math.hypot(dx, dz) || 1;
    const action = allowed.has('aim_angle')
      ? 'aim_angle'
      : allowed.has('aim_putt')
      ? 'aim_putt'
      : allowed.has('putt_power')
      ? 'putt_power'
      : allowed.has('stroke_power')
      ? 'stroke_power'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      aim_dir: [dx / dist, 0, dz / dist],
      power: Math.min(1.0, Math.max(0.2, dist / 18)),
      ...(allowed.has('chat_callout') ? { callout: 'Lining up the birdie putt!' } : {}),
    };
  }

  if (genre === 'cozy_animal_farm') {
    const action = telemetry.crop_ready && allowed.has('tend_crop')
      ? 'tend_crop'
      : telemetry.animal_near && allowed.has('pet_animal')
      ? 'pet_animal'
      : allowed.has('move_to')
      ? 'move_to'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      target_pos: telemetry.animal_pos || [4, 0, -2],
      ...(allowed.has('chat_callout') ? { callout: 'Checking on the animals and watering crops!' } : {}),
    };
  }

  if (genre === 'tower_defense') {
    const action = telemetry.gold >= 100 && telemetry.existing_towers > 0 && allowed.has('upgrade_tower')
      ? 'upgrade_tower'
      : allowed.has('place_tower')
      ? 'place_tower'
      : allowed.has('select_pad')
      ? 'select_pad'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      pad_index: Number(telemetry.best_pad_index ?? 0),
      tower_type: telemetry.wave > 2 ? 'frost_turret' : 'arrow_keep',
      ...(allowed.has('chat_callout') ? { callout: 'Fortifying the choke point!' } : {}),
    };
  }

  if (genre === 'physics_bowling') {
    const action = allowed.has('aim_lane_x')
      ? 'aim_lane_x'
      : allowed.has('set_spin')
      ? 'set_spin'
      : allowed.has('roll_ball')
      ? 'roll_ball'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      lane_x: Number(telemetry.pocket_offset_x ?? 0.12),
      spin: Number(telemetry.recommended_spin ?? -0.25),
      power: 0.88,
      ...(allowed.has('chat_callout') ? { callout: 'Aiming for the 1-3 strike pocket!' } : {}),
    };
  }

  return {
    ok: true,
    game_id: hook.game_id,
    genre,
    action: hook.allowed_actions[0],
    telemetry_ack: true,
  };
}
