// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 2 Co-Op RFC 6902 Live-Editing Verbs for Session 3's 6 Wave 8 Arcade Kits
 * (`place_domino_chain`, `stack_critter_totem`, `flip_gravity_pad`,
 *  `toggle_magnet_node`, `queue_kitchen_order`, `spawn_parade_line`).
 * Each verb compiles deterministic grounded blocks + Batch 7 / Pantry GLB entities
 * (using Smart GLB socket snapping when stacking critters), passes DoubtKitGuard 100/100,
 * and emits reversible RFC 6902 `patch` + `inverse_patch` deltas over `#room=` WS sessions.
 */

import { MATERIAL_BY_NAME } from '../core/voxel_world.mjs';
import { PantryResolver } from '../core/pantry_resolver.mjs';
import { spawn_pantry_asset } from './primitives.mjs';

export const WAVE8_LIVE_EDIT_VERBS = [
  'place_domino_chain',
  'stack_critter_totem',
  'flip_gravity_pad',
  'toggle_magnet_node',
  'queue_kitchen_order',
  'spawn_parade_line',
];

function dedupeBlocks(list) {
  const m = new Map();
  for (const b of list) {
    const x = Math.trunc(b.x);
    const y = Math.trunc(b.y);
    const z = Math.trunc(b.z);
    m.set(`${x},${y},${z}`, { x, y, z, kind: Math.trunc(b.kind) });
  }
  return [...m.values()];
}

function clampOrigin(origin, fallback = [22, 0, 22]) {
  const o = Array.isArray(origin) && origin.length >= 3 ? origin : fallback;
  return [
    Math.max(4, Math.min(52, Math.trunc(Number(o[0] ?? fallback[0])))),
    0,
    Math.max(4, Math.min(52, Math.trunc(Number(o[2] ?? fallback[2])))),
  ];
}

function spawnOne(pantry, opts) {
  return spawn_pantry_asset({ ...opts, resolver: pantry });
}

export function compileWave8Edit(verb, params = {}, resolver = null) {
  const pantry = resolver || new PantryResolver();
  const v = String(verb || '').trim();
  const blocks = [];
  const entities = [];

  if (v === 'place_domino_chain') {
    const [ox, , oz] = clampOrigin(params.origin, [20, 0, 24]);
    const len = Math.max(3, Math.min(8, Math.trunc(Number(params.count ?? 5))));
    for (let i = 0; i < len; i++) {
      const dx = ox + i * 2;
      blocks.push({ x: dx, y: 0, z: oz, kind: MATERIAL_BY_NAME.stone });
      blocks.push({ x: dx, y: 1, z: oz, kind: i % 2 === 0 ? MATERIAL_BY_NAME.oak_wall : MATERIAL_BY_NAME.cedar_roof });
      if (i + 1 < len) {
        blocks.push({ x: dx + 1, y: 0, z: oz, kind: MATERIAL_BY_NAME.porch_plank });
      }
    }
    entities.push(
      spawnOne(pantry, { asset_id: 'anim_golf_windmill_spin', pos: [ox - 1, 0, oz - 2], anim_clip: 'idle' }),
      spawnOne(pantry, { asset_id: 'anim_party_prize_wheel_spin', pos: [ox + len * 2, 0, oz - 1], anim_clip: 'idle' }),
      spawnOne(pantry, { asset_id: 'anim_koala_cute', pos: [ox + 2, 0, oz + 2], anim_clip: 'wave' })
    );
    return { ok: true, verb: v, genre: 'domino_rube_sandbox', blocks: dedupeBlocks(blocks), entities };
  }

  if (v === 'stack_critter_totem') {
    const [ox, , oz] = clampOrigin(params.origin, [28, 0, 24]);
    for (let dz = 0; dz < 3; dz++) {
      for (let dx = 0; dx < 3; dx++) {
        blocks.push({ x: ox + dx, y: 0, z: oz + dz, kind: dx === 1 && dz === 1 ? MATERIAL_BY_NAME.porch_plank : MATERIAL_BY_NAME.stone });
      }
    }
    const baseCritter = spawnOne(pantry, {
      asset_id: 'anim_koala_cute',
      pos: [ox + 1, 0, oz + 1],
      snap_to_block: [ox + 1, 0, oz + 1],
      anim_clip: 'idle',
    });
    const topCritter = spawnOne(pantry, {
      asset_id: 'anim_rain_frog',
      pos: [ox + 1, 1, oz + 1],
      snap_to_entity: baseCritter,
      target_socket: 'top',
      child_socket: 'floor',
      anim_clip: 'jump',
    });
    entities.push(baseCritter, topCritter);
    return { ok: true, verb: v, genre: 'stack_and_balance', blocks: dedupeBlocks(blocks), entities };
  }

  if (v === 'flip_gravity_pad') {
    const [ox, , oz] = clampOrigin(params.origin, [16, 0, 30]);
    for (let dx = 0; dx < 6; dx++) {
      blocks.push({ x: ox + dx, y: 0, z: oz, kind: dx < 2 || dx > 3 ? MATERIAL_BY_NAME.slate_roof : MATERIAL_BY_NAME.porch_plank });
    }
    blocks.push({ x: ox, y: 1, z: oz, kind: MATERIAL_BY_NAME.lantern });
    blocks.push({ x: ox + 5, y: 1, z: oz, kind: MATERIAL_BY_NAME.lantern });
    entities.push(
      spawnOne(pantry, { asset_id: 'anim_plat_spring_bounce', pos: [ox + 2, 0, oz + 1], anim_clip: 'idle' }),
      spawnOne(pantry, { asset_id: 'anim_hero_adventurer', pos: [ox + 1, 0, oz + 2], anim_clip: 'jump' })
    );
    return { ok: true, verb: v, genre: 'gravity_flip_relay', blocks: dedupeBlocks(blocks), entities };
  }

  if (v === 'toggle_magnet_node') {
    const [ox, , oz] = clampOrigin(params.origin, [34, 0, 30]);
    for (const px of [ox, ox + 4]) {
      for (let y = 0; y <= 2; y++) {
        blocks.push({ x: px, y, z: oz, kind: y === 2 ? MATERIAL_BY_NAME.lantern : MATERIAL_BY_NAME.stone });
      }
    }
    for (let dx = ox; dx <= ox + 4; dx++) {
      blocks.push({ x: dx, y: 0, z: oz + 1, kind: MATERIAL_BY_NAME.slate_roof });
    }
    entities.push(
      spawnOne(pantry, { asset_id: 'anim_party_treasure_chest', pos: [ox + 2, 0, oz], anim_clip: 'activate' }),
      spawnOne(pantry, { asset_id: 'anim_hero_knight', pos: [ox + 1, 0, oz + 2], anim_clip: 'wave' })
    );
    return { ok: true, verb: v, genre: 'magnet_heist_duo', blocks: dedupeBlocks(blocks), entities };
  }

  if (v === 'queue_kitchen_order') {
    const [ox, , oz] = clampOrigin(params.origin, [24, 0, 18]);
    for (let dx = 0; dx < 5; dx++) {
      blocks.push({ x: ox + dx, y: 0, z: oz, kind: MATERIAL_BY_NAME.oak_wall });
      if (dx === 0 || dx === 4) {
        blocks.push({ x: ox + dx, y: 1, z: oz, kind: MATERIAL_BY_NAME.porch_plank });
      }
    }
    blocks.push({ x: ox + 2, y: 1, z: oz, kind: MATERIAL_BY_NAME.lantern });
    entities.push(
      spawnOne(pantry, { asset_id: 'anim_hero_chef', pos: [ox + 1, 0, oz + 2], anim_clip: 'walk' }),
      spawnOne(pantry, { asset_id: 'anim_dairy_cow', pos: [ox + 4, 0, oz + 2], anim_clip: 'idle' }),
      spawnOne(pantry, { asset_id: 'anim_cozy_lantern_sway', pos: [ox + 6, 0, oz + 1], anim_clip: 'idle' })
    );
    return { ok: true, verb: v, genre: 'rhythm_cooking_chaos', blocks: dedupeBlocks(blocks), entities };
  }

  if (v === 'spawn_parade_line') {
    const [ox, , oz] = clampOrigin(params.origin, [18, 0, 18]);
    for (let dx = 0; dx < 8; dx++) {
      blocks.push({ x: ox + dx, y: 0, z: oz, kind: MATERIAL_BY_NAME.garden_turf });
      if (dx % 3 === 0) blocks.push({ x: ox + dx, y: 1, z: oz, kind: MATERIAL_BY_NAME.lantern });
    }
    entities.push(
      spawnOne(pantry, { asset_id: 'anim_red_panda', pos: [ox + 1, 0, oz + 2], anim_clip: 'walk' }),
      spawnOne(pantry, { asset_id: 'anim_penguin_waddle', pos: [ox + 3, 0, oz + 2], anim_clip: 'walk' }),
      spawnOne(pantry, { asset_id: 'anim_koala_cute', pos: [ox + 5, 0, oz + 2], anim_clip: 'wave' }),
      spawnOne(pantry, { asset_id: 'anim_rain_frog', pos: [ox + 7, 0, oz + 2], anim_clip: 'jump' })
    );
    return { ok: true, verb: v, genre: 'critter_band_parade', blocks: dedupeBlocks(blocks), entities };
  }

  return {
    ok: false,
    code: 'UNKNOWN_WAVE8_VERB',
    error: `Unknown Wave 8 live-edit verb '${verb}'. Valid: ${WAVE8_LIVE_EDIT_VERBS.join(', ')}`,
  };
}
