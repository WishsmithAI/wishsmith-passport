// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Universal wishsmith.passport_hook/1 Driver
 * Validates genre sidecars (kart_racer, party_minigame, platformer_3d, mini_golf, world_builder)
 * and enforces strict allowed_actions filtering on every Layer 3 decision.
 */

import { COOP_VERB_SET, stepCoopVerbReflex } from './coop_verb_reflex.mjs';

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
          llm_direct_hit: false,
          fallback_used: false,
        };

    if (brainAdapter && strat === null) {
      return {
        ok: false,
        game_id: hook.game_id,
        genre,
        action: 'llm_failed',
        fallback_blocked: true,
        llm_direct_hit: false,
        fallback_used: false,
        raw_json_valid: false,
        error: 'LLM failed to emit valid sanitized race strategy (--strict-llm)',
      };
    }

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
      llm_direct_hit: Boolean(strat.llm_direct_hit),
      fallback_used: Boolean(strat.fallback_used),
      raw_json_valid: Boolean(strat.raw_json_valid),
      ...(allowed.has('chat_callout') ? { callout: strat.banter } : {}),
    };
  }

  const hasExternalBrain = Boolean(brainAdapter && brainAdapter.mode && brainAdapter.mode !== 'local');
  if (hasExternalBrain && typeof brainAdapter.planHookAction === 'function') {
    const llmDec = await brainAdapter.planHookAction(hook, telemetry);
    if (llmDec?.fallback_blocked) {
      return { ok: false, game_id: hook.game_id, genre, ...llmDec };
    }
    if (llmDec?.ok) {
      return { ok: true, game_id: hook.game_id, genre, ...llmDec };
    }
  }

  const det = decideDeterministicGenreAction(hook, telemetry, allowed, genre);
  return {
    ...det,
    llm_direct_hit: false,
    fallback_used: hasExternalBrain,
  };
}

function decideDeterministicGenreAction(hook, telemetry, allowed, genre) {
  const coopVerb = COOP_VERB_SET.has(genre)
    ? genre
    : COOP_VERB_SET.has(hook.coop_verb)
    ? hook.coop_verb
    : COOP_VERB_SET.has(telemetry.coop_verb)
    ? telemetry.coop_verb
    : null;
  if (coopVerb) {
    const res = stepCoopVerbReflex(coopVerb, telemetry, hook.allowed_actions || []);
    return {
      ...res,
      game_id: hook.game_id,
      genre,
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

  if (genre === 'maze_adventure') {
    const action = telemetry.has_key && allowed.has('seek_exit')
      ? 'seek_exit'
      : !telemetry.has_key && allowed.has('seek_key')
      ? 'seek_key'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: telemetry.goal_dir || [0, 0, -1],
      ...(allowed.has('chat_callout') ? { callout: telemetry.has_key ? 'Heading for the exit gate!' : 'Searching for the temple key!' } : {}),
    };
  }

  if (genre === 'fishing_pond') {
    const action = telemetry.bite_active && allowed.has('reel_in')
      ? 'reel_in'
      : !telemetry.line_cast && allowed.has('cast_line')
      ? 'cast_line'
      : allowed.has('move_dock')
      ? 'move_dock'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      cast_power: 0.72,
      ...(allowed.has('chat_callout') ? { callout: telemetry.bite_active ? 'Fish on the line — reeling in!' : 'Casting toward the ripples!' } : {}),
    };
  }

  if (genre === 'rhythm_beat') {
    const laneIdx = Math.max(0, Math.min(3, Math.trunc(telemetry.next_lane ?? 1)));
    const laneAct = `hit_lane_${laneIdx}`;
    const action = allowed.has(laneAct) ? laneAct : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      lane: laneIdx,
    };
  }

  if (genre === 'puzzle_sokoban') {
    const dir = String(telemetry.next_step || 'step_up');
    const action = allowed.has(dir)
      ? dir
      : allowed.has('step_up')
      ? 'step_up'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      step: action,
    };
  }

  if (genre === 'space_shooter') {
    const action = telemetry.incoming_projectile && allowed.has('dodge_threat')
      ? 'dodge_threat'
      : telemetry.enemy_in_sight !== false && allowed.has('fire_laser')
      ? 'fire_laser'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: telemetry.dodge_vec || [0.8, 0, 0],
      ...(allowed.has('chat_callout') ? { callout: 'Evasive roll & laser barrage!' } : {}),
    };
  }

  if (genre === 'glider_rings') {
    const dy = Number(telemetry.ring_dy ?? 1.2);
    const action = Math.abs(dy) < 0.4 && allowed.has('boost_glide')
      ? 'boost_glide'
      : dy >= 0 && allowed.has('pitch_up')
      ? 'pitch_up'
      : allowed.has('pitch_down')
      ? 'pitch_down'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      pitch_delta: dy >= 0 ? 0.35 : -0.35,
      ...(allowed.has('chat_callout') ? { callout: 'Threading the next sky ring!' } : {}),
    };
  }

  if (genre === 'soccer_brawl') {
    const action = telemetry.own_goal_threat && allowed.has('defend_goal')
      ? 'defend_goal'
      : telemetry.ball_close && allowed.has('dash_kick')
      ? 'dash_kick'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: telemetry.ball_dir || [0, 0, -1],
      ...(allowed.has('chat_callout') ? { callout: 'Lining up the power shot!' } : {}),
    };
  }

  if (genre === 'voxel_builder_mini') {
    const action = allowed.has('place_block')
      ? 'place_block'
      : allowed.has('select_material')
      ? 'select_material'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      pos: telemetry.build_pos || [2, 0, 2],
      material: Number(telemetry.material ?? 2),
    };
  }

  if (genre === 'homeschool_portal') {
    const action = telemetry.at_station && allowed.has('submit_choice')
      ? 'submit_choice'
      : allowed.has('walk_to_station')
      ? 'walk_to_station'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      station_index: Number(telemetry.station_index ?? 0),
      choice_index: Number(telemetry.best_choice ?? 0),
      ...(allowed.has('chat_callout') ? { callout: 'Let us solve the next learning station!' } : {}),
    };
  }

  if (genre === 'snake_garden') {
    const fd = telemetry.food_delta || [1, 0];
    const desired = Math.abs(fd[0]) >= Math.abs(fd[1])
      ? (fd[0] >= 0 ? 'turn_right' : 'turn_left')
      : (fd[1] >= 0 ? 'turn_down' : 'turn_up');
    const action = allowed.has(desired) ? desired : hook.allowed_actions[0];
    return { ok: true, game_id: hook.game_id, genre, action };
  }

  if (genre === 'breakout_paddle') {
    const action = telemetry.ball_stuck && allowed.has('launch_ball')
      ? 'launch_ball'
      : allowed.has('move_paddle_x')
      ? 'move_paddle_x'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      target_x: Number(telemetry.ball_x ?? 0),
      ...(allowed.has('chat_callout') ? { callout: 'Tracking the rebound angle!' } : {}),
    };
  }

  if (genre === 'dodge_meteor') {
    const action = Number(telemetry.meteor_dist ?? 5) < 2.5 && allowed.has('dash_evade')
      ? 'dash_evade'
      : telemetry.star_near && allowed.has('grab_star')
      ? 'grab_star'
      : allowed.has('move_vector')
      ? 'move_vector'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      move_vector: telemetry.safe_dir || [0.7, 0, -0.7],
      ...(allowed.has('chat_callout') ? { callout: 'Dodging the incoming meteor shower!' } : {}),
    };
  }

  if (genre === 'memory_match') {
    const action = telemetry.on_target_card && allowed.has('flip_card')
      ? 'flip_card'
      : allowed.has('move_cursor')
      ? 'move_cursor'
      : hook.allowed_actions[0];
    return {
      ok: true,
      game_id: hook.game_id,
      genre,
      action,
      card_index: Number(telemetry.target_card_index ?? 0),
      ...(allowed.has('chat_callout') ? { callout: 'Found a matching pair!' } : {}),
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
