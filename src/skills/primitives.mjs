// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 2: Voyager Executable Spatial Skill Primitives
 * Composable, deterministic, unit-verified architectural primitives that compile
 * into grounded voxel operations + Pantry 3D entity spawns.
 */

import { MATERIAL_BY_NAME } from '../core/voxel_world.mjs';
import { PantryResolver } from '../core/pantry_resolver.mjs';

function resolveMat(mat, fallback = 2) {
  if (typeof mat === 'number' && Number.isInteger(mat)) return mat;
  if (typeof mat === 'string' && MATERIAL_BY_NAME[mat] !== undefined) return MATERIAL_BY_NAME[mat];
  return fallback;
}

function dedupeBlocks(blocks) {
  const map = new Map();
  for (const b of blocks) {
    map.set(`${b.x},${b.y},${b.z}`, { x: Math.trunc(b.x), y: Math.trunc(b.y), z: Math.trunc(b.z), kind: Math.trunc(b.kind) });
  }
  return [...map.values()];
}

export function lay_foundation({ origin = [27, 0, 26], w = 10, d = 8, mat = 'stone' } = {}) {
  const [ox, oy, oz] = origin.map(Math.trunc);
  const kind = resolveMat(mat, 1);
  const blocks = [];
  for (let z = oz; z < oz + d; z++) {
    for (let x = ox; x < ox + w; x++) {
      blocks.push({ x, y: oy, z, kind });
    }
  }
  return {
    skill: 'lay_foundation',
    blocks,
    entities: [],
    bounds: { min: [ox, oy, oz], max: [ox + w - 1, oy, oz + d - 1] },
  };
}

export function build_walled_room({
  origin = [27, 1, 26],
  w = 10,
  h = 4,
  d = 8,
  wall_mat = 'oak_wall',
  trim_mat = 'dark_trim',
  floor_mat = 'porch_plank',
  door_side = 'south',
  has_door = true,
  windows = true,
  include_floor = false,
  interior_pillars = false,
} = {}) {
  const [ox, baseY, oz] = origin.map(Math.trunc);
  const wallKind = resolveMat(wall_mat, 2);
  const trimKind = resolveMat(trim_mat, 3);
  const floorKind = resolveMat(floor_mat, 9);
  const glassKind = resolveMat('glass', 5);
  const doorKind = resolveMat('door', 6);
  const blocks = [];

  if (include_floor) {
    for (let z = oz + 1; z < oz + d - 1; z++) {
      for (let x = ox + 1; x < ox + w - 1; x++) {
        blocks.push({ x, y: baseY, z, kind: floorKind });
      }
    }
  }

  if (interior_pillars && w >= 7 && d >= 7) {
    const insetX = Math.floor(w / 3);
    const p1x = ox + insetX;
    const p2x = ox + w - 1 - insetX;
    const pz = oz + Math.floor(d / 2);
    for (let y = baseY; y < baseY + h; y++) {
      blocks.push({ x: p1x, y, z: pz, kind: trimKind });
      blocks.push({ x: p2x, y, z: pz, kind: trimKind });
    }
  }

  const midX = ox + Math.floor(w / 2);
  const midZ = oz + Math.floor(d / 2);

  for (let y = baseY; y < baseY + h; y++) {
    const relY = y - baseY;
    for (let z = oz; z < oz + d; z++) {
      for (let x = ox; x < ox + w; x++) {
        const onLeft = x === ox;
        const onRight = x === ox + w - 1;
        const onNorth = z === oz;
        const onSouth = z === oz + d - 1;
        if (!onLeft && !onRight && !onNorth && !onSouth) continue;

        const isCorner = (onLeft || onRight) && (onNorth || onSouth);
        if (isCorner) {
          blocks.push({ x, y, z, kind: trimKind });
          continue;
        }

        const isDoorCol =
          has_door &&
          ((door_side === 'south' && onSouth && (x === midX || x === midX - 1)) ||
            (door_side === 'north' && onNorth && (x === midX || x === midX - 1)) ||
            (door_side === 'west' && onLeft && (z === midZ || z === midZ - 1)) ||
            (door_side === 'east' && onRight && (z === midZ || z === midZ - 1)));

        if (isDoorCol && relY <= 1) {
          // Leave lower entrance clear or place wooden door panels at top/frame
          if (relY === 1 && ((door_side === 'south' || door_side === 'north') ? x === midX : z === midZ)) {
            blocks.push({ x, y, z, kind: doorKind });
          }
          continue;
        }

        const isWindowRow = windows && relY === 1 && relY < h - 1;
        const isWindowCol =
          ((onNorth || onSouth) && (x === ox + 2 || x === ox + w - 3)) ||
          ((onLeft || onRight) && (z === oz + 2 || z === oz + d - 3));

        if (isWindowRow && isWindowCol && !isDoorCol) {
          blocks.push({ x, y, z, kind: glassKind });
        } else if (relY === h - 1) {
          blocks.push({ x, y, z, kind: trimKind });
        } else {
          blocks.push({ x, y, z, kind: wallKind });
        }
      }
    }
  }

  return {
    skill: 'build_walled_room',
    blocks: dedupeBlocks(blocks),
    entities: [],
    bounds: { min: [ox, baseY, oz], max: [ox + w - 1, baseY + h - 1, oz + d - 1] },
  };
}

export function build_gable_roof({
  origin = [27, 9, 26],
  w = 10,
  d = 8,
  base_y = null,
  pitch = 1,
  roof_mat = 'cedar_roof',
  gable_mat = 'oak_wall',
  chimney = true,
} = {}) {
  const ox = Math.trunc(origin[0]);
  const oy = Math.trunc(base_y !== null ? base_y : origin[1]);
  const oz = Math.trunc(origin[2]);
  const roofKind = resolveMat(roof_mat, 4);
  const gableKind = resolveMat(gable_mat, 2);
  const chimneyKind = resolveMat('chimney_brick', 10);
  const stepsPerHalf = Math.ceil(d / 2);
  const stepH = Math.max(1, Math.trunc(pitch));
  const blocks = [];

  for (let t = 0; t < stepsPerHalf; t++) {
    const zMin = oz + t;
    const zMax = oz + d - 1 - t;
    for (let sub = 0; sub < stepH; sub++) {
      const y = oy + t * stepH + sub;
      // Gable end triangles on east & west walls (filled directly up from outer walls)
      for (let z = zMin; z <= zMax; z++) {
        const isSlopeEdge = z === zMin || z === zMax;
        blocks.push({ x: ox, y, z, kind: isSlopeEdge ? roofKind : gableKind });
        blocks.push({ x: ox + w - 1, y, z, kind: isSlopeEdge ? roofKind : gableKind });
      }
      // Sloped roof courses along the full width
      for (let x = ox; x < ox + w; x++) {
        blocks.push({ x, y, z: zMin, kind: roofKind });
        blocks.push({ x, y, z: zMax, kind: roofKind });
      }
    }
  }

  const topY = oy + stepsPerHalf * stepH - 1;
  if (chimney && w >= 6 && d >= 6) {
    const cx = ox + w - 3;
    const cz = oz + 1;
    // Grounded brick chimney stack rising cleanly alongside the roof slope
    for (let y = oy; y <= topY + 2; y++) {
      blocks.push({ x: cx, y, z: cz, kind: chimneyKind });
    }
  }

  return {
    skill: 'build_gable_roof',
    blocks: dedupeBlocks(blocks),
    entities: [],
    bounds: { min: [ox, oy, oz], max: [ox + w - 1, topY + (chimney ? 2 : 0), oz + d - 1] },
  };
}

export function add_porch_or_balcony({
  bounds,
  origin,
  w,
  d,
  side = 'south',
  depth = 2,
  floor_level = 0,
  story_height = 4,
  mat = 'porch_plank',
  pillar_mat = 'dark_trim',
  rail_mat = 'fence_post',
  roof_mat = 'cedar_roof',
  lantern = true,
} = {}) {
  const bMin = bounds?.min || origin || [27, 0, 26];
  const bMax = bounds?.max || [bMin[0] + (w || 10) - 1, bMin[1] + 8, bMin[2] + (d || 8) - 1];
  const ox = Math.trunc(bMin[0]);
  const oz = Math.trunc(bMin[2]);
  const bw = bMax[0] - bMin[0] + 1;
  const bd = bMax[2] - bMin[2] + 1;

  const deckKind = resolveMat(mat, 9);
  const pillarKind = resolveMat(pillar_mat, 3);
  const railKind = resolveMat(rail_mat, 7);
  const roofKind = resolveMat(roof_mat, 4);
  const lanternKind = resolveMat('lantern', 11);
  const blocks = [];

  const isGroundPorch = floor_level === 0;
  const deckY = isGroundPorch ? 0 : 1 + floor_level * story_height;
  const spanShrink = isGroundPorch ? 1 : 2;
  const pDepth = Math.max(2, Math.min(3, Math.trunc(depth)));

  let x0 = ox + spanShrink;
  let x1 = ox + bw - 1 - spanShrink;
  let z0 = oz + bd;
  let z1 = oz + bd + pDepth - 1;

  if (side === 'north') {
    z0 = oz - pDepth;
    z1 = oz - 1;
  } else if (side === 'west') {
    x0 = ox - pDepth;
    x1 = ox - 1;
    z0 = oz + spanShrink;
    z1 = oz + bd - 1 - spanShrink;
  } else if (side === 'east') {
    x0 = ox + bw;
    x1 = ox + bw + pDepth - 1;
    z0 = oz + spanShrink;
    z1 = oz + bd - 1 - spanShrink;
  }

  // Deck blocks
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      blocks.push({ x, y: deckY, z, kind: deckKind });
    }
  }

  const corners =
    side === 'south'
      ? [[x0, z1], [x1, z1]]
      : side === 'north'
      ? [[x0, z0], [x1, z0]]
      : side === 'west'
      ? [[x0, z0], [x0, z1]]
      : [[x1, z0], [x1, z1]];

  const midX = Math.floor((x0 + x1) / 2);
  const midZ = Math.floor((z0 + z1) / 2);

  // Add flanking entry columns beside the center opening so wide porches/balconies have zero cantilever sag
  const supportCols = [...corners];
  if (side === 'south' || side === 'north') {
    const edgeZ = side === 'south' ? z1 : z0;
    if (x1 - x0 >= 5) {
      supportCols.push([midX - 2, edgeZ], [midX + 1, edgeZ]);
    }
  } else {
    const edgeX = side === 'west' ? x0 : x1;
    if (z1 - z0 >= 5) {
      supportCols.push([edgeX, midZ - 2], [edgeX, midZ + 1]);
    }
  }

  // Grounded structural columns for porch roof or upper balcony support
  const colTopY = isGroundPorch ? 4 : deckY;
  for (const [cx, cz] of supportCols) {
    for (let y = 0; y <= colTopY; y++) {
      blocks.push({ x: cx, y, z: cz, kind: pillarKind });
    }
  }

  // Perimeter railings (leaving 2-block doorway gap on ground porch)
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const onOuter =
        (side === 'south' && z === z1) ||
        (side === 'north' && z === z0) ||
        (side === 'west' && x === x0) ||
        (side === 'east' && x === x1) ||
        ((side === 'south' || side === 'north') && (x === x0 || x === x1)) ||
        ((side === 'west' || side === 'east') && (z === z0 || z === z1));
      if (!onOuter) continue;

      const isSupportCol = supportCols.some(([cx, cz]) => cx === x && cz === z);
      if (isSupportCol) continue;

      const isStepOpening =
        isGroundPorch &&
        ((side === 'south' && z === z1 && (x === midX || x === midX - 1)) ||
          (side === 'north' && z === z0 && (x === midX || x === midX - 1)) ||
          (side === 'west' && x === x0 && (z === midZ || z === midZ - 1)) ||
          (side === 'east' && x === x1 && (z === midZ || z === midZ - 1)));

      if (!isStepOpening) {
        blocks.push({ x, y: deckY + 1, z, kind: railKind });
      }
    }
  }

  if (isGroundPorch) {
    // Porch awning roof at y=4
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        blocks.push({ x, y: 4, z, kind: roofKind });
      }
    }
    if (lantern) {
      const [lx, lz] = corners[0];
      blocks.push({ x: lx, y: 3, z: lz === z1 ? lz - 1 : lz + 1, kind: lanternKind });
    }
  } else if (lantern) {
    const [lx, lz] = corners[1];
    blocks.push({ x: lx, y: deckY + 1, z: lz, kind: lanternKind });
  }

  return {
    skill: 'add_porch_or_balcony',
    blocks: dedupeBlocks(blocks),
    entities: [],
    bounds: {
      min: [x0, 0, z0],
      max: [x1, isGroundPorch ? 4 : deckY + 1, z1],
    },
  };
}

export function fence_pasture({
  origin = [39, 0, 26],
  w = 9,
  d = 8,
  gate_side = 'south',
  mat = 'fence_post',
  turf_mat = 'garden_turf',
} = {}) {
  const [ox, oy, oz] = origin.map(Math.trunc);
  const fenceKind = resolveMat(mat, 7);
  const turfKind = resolveMat(turf_mat, 8);
  const blocks = [];
  const midX = ox + Math.floor(w / 2);
  const midZ = oz + Math.floor(d / 2);

  for (let z = oz; z < oz + d; z++) {
    for (let x = ox; x < ox + w; x++) {
      blocks.push({ x, y: oy, z, kind: turfKind });
      const onEdge = x === ox || x === ox + w - 1 || z === oz || z === oz + d - 1;
      if (!onEdge) continue;
      const isGate =
        (gate_side === 'south' && z === oz + d - 1 && (x === midX || x === midX - 1)) ||
        (gate_side === 'north' && z === oz && (x === midX || x === midX - 1)) ||
        (gate_side === 'west' && x === ox && (z === midZ || z === midZ - 1)) ||
        (gate_side === 'east' && x === ox + w - 1 && (z === midZ || z === midZ - 1));
      if (!isGate) {
        blocks.push({ x, y: oy + 1, z, kind: fenceKind });
      }
    }
  }

  return {
    skill: 'fence_pasture',
    blocks: dedupeBlocks(blocks),
    entities: [],
    bounds: { min: [ox, oy, oz], max: [ox + w - 1, oy + 1, oz + d - 1] },
  };
}

export function spawn_pantry_asset({
  asset_id,
  pos = [42, 0, 30],
  yaw = 0,
  blueprint_id = null,
  entity_id = null,
  resolver = null,
  snap_to_block = null,
  snap_to_entity = null,
  target_socket = 'top',
  child_socket = 'floor',
  anim_clip = null,
} = {}) {
  const pantry = resolver || new PantryResolver();
  const asset = pantry.getAsset(asset_id);
  const resolvedId = asset ? asset.id : String(asset_id);
  const bbox = asset?.bbox_m || [0.8, 0.9, 0.8];
  const socketInfo = pantry.getAssetSockets(resolvedId);
  const groundOffset = Number(asset?.pivot_grounded_y ?? 0);

  let gx = Number(pos[0]);
  let gy = Math.max(0, Number(pos[1] ?? 0) + groundOffset);
  let gz = Number(pos[2]);
  let snappedTo = null;
  let snapErrorM = 0;

  if (snap_to_block || snap_to_entity) {
    const snapRes = pantry.computeSocketSnapPosition(resolvedId, {
      targetBlock: snap_to_block,
      targetEntity: snap_to_entity,
      targetSocket: target_socket,
      childSocket: child_socket,
    });
    if (snapRes.ok) {
      [gx, gy, gz] = snapRes.pos;
      snappedTo = snapRes.snapped_to;
      snapErrorM = snapRes.snap_error_m;
    }
  }

  return {
    id: entity_id || `${resolvedId}_${Math.round(gx)}_${Math.round(gz)}`,
    asset_id: resolvedId,
    pos: [gx, gy, gz],
    yaw: Number(yaw || 0),
    bbox_m: [...bbox],
    pivot_grounded_y: 0.0,
    has_glb: Boolean(asset?.glb_path || (asset?.pack && pantry.packReader?.hasReadablePacks())),
    license: asset?.license || 'CC0-1.0',
    sockets: socketInfo.sockets,
    dual_physics_ready: socketInfo.dual_physics_ready,
    ...(snappedTo ? { snapped_to: snappedTo, snap_error_m: snapErrorM } : {}),
    ...(anim_clip ? { anim_clip: String(anim_clip) } : {}),
    ...(blueprint_id ? { blueprint_id } : {}),
  };
}

export function build_mansion({
  origin = [27, 0, 26],
  stories = 2,
  width = 10,
  depth = 8,
  story_height = 4,
  roof_pitch = 1,
  style = 'wooden',
  porch = true,
  balcony = false,
  balcony_side = 'south',
  yard = true,
  animals = ['animal_cow', 'animal_cow', 'animal_koala'],
  porch_animals = [],
  facing = 'south',
  blueprint_id = 'bp_mansion_1',
  resolver = null,
} = {}) {
  const pantry = resolver || new PantryResolver();
  const [ox, , oz] = origin.map(Math.trunc);
  const nStories = Math.max(1, Math.min(4, Math.trunc(stories)));
  const w = Math.max(6, Math.trunc(width));
  const d = Math.max(6, Math.trunc(depth));
  const sh = Math.max(3, Math.trunc(story_height));

  const wallMat = style === 'stone' ? 'stone' : 'oak_wall';
  const roofMat = style === 'stone' ? 'slate_roof' : 'cedar_roof';
  const blocks = [];
  const subskills = [];

  const found = lay_foundation({ origin: [ox, 0, oz], w, d, mat: 'stone' });
  blocks.push(...found.blocks);
  subskills.push('lay_foundation');

  for (let s = 0; s < nStories; s++) {
    const baseY = 1 + s * sh;
    const room = build_walled_room({
      origin: [ox, baseY, oz],
      w,
      h: sh,
      d,
      wall_mat: wallMat,
      trim_mat: 'dark_trim',
      floor_mat: 'porch_plank',
      door_side: s === 0 ? facing : balcony_side,
      has_door: s === 0 || (s === 1 && balcony),
      windows: true,
      include_floor: s > 0,
      interior_pillars: s === 0 && nStories >= 2,
    });
    blocks.push(...room.blocks);
    subskills.push(`build_walled_room(story=${s + 1})`);
  }

  const roofBaseY = 1 + nStories * sh;
  const roof = build_gable_roof({
    origin: [ox, roofBaseY, oz],
    w,
    d,
    base_y: roofBaseY,
    pitch: roof_pitch,
    roof_mat: roofMat,
    gable_mat: wallMat,
    chimney: true,
  });
  blocks.push(...roof.blocks);
  subskills.push(`build_gable_roof(pitch=${roof_pitch})`);

  const houseBounds = {
    min: [ox, 0, oz],
    max: [ox + w - 1, roof.bounds.max[1], oz + d - 1],
  };

  let porchBounds = null;
  if (porch) {
    const porchBuild = add_porch_or_balcony({
      bounds: houseBounds,
      side: facing,
      depth: 2,
      floor_level: 0,
      story_height: sh,
      roof_mat: roofMat,
    });
    blocks.push(...porchBuild.blocks);
    porchBounds = porchBuild.bounds;
    subskills.push(`add_porch_or_balcony(level=0,side=${facing})`);
  }

  if (balcony && nStories >= 2) {
    const balcBuild = add_porch_or_balcony({
      bounds: houseBounds,
      side: balcony_side,
      depth: 2,
      floor_level: 1,
      story_height: sh,
      roof_mat: roofMat,
    });
    blocks.push(...balcBuild.blocks);
    subskills.push(`add_porch_or_balcony(level=1,side=${balcony_side})`);
  }

  const entities = [];
  const yardOrigin = [ox + w + 2, 0, oz];
  const yardW = 9;
  const yardD = d;

  if (yard) {
    const pasture = fence_pasture({
      origin: yardOrigin,
      w: yardW,
      d: yardD,
      gate_side: facing,
    });
    blocks.push(...pasture.blocks);
    subskills.push('fence_pasture');

    const interiorSlots = [
      [yardOrigin[0] + 2, 1, yardOrigin[2] + 2],
      [yardOrigin[0] + 6, 1, yardOrigin[2] + 2],
      [yardOrigin[0] + 4, 1, yardOrigin[2] + 5],
      [yardOrigin[0] + 2, 1, yardOrigin[2] + 5],
      [yardOrigin[0] + 6, 1, yardOrigin[2] + 5],
    ];
    animals.forEach((assetId, idx) => {
      const slot = interiorSlots[idx % interiorSlots.length];
      entities.push(
        spawn_pantry_asset({
          asset_id: assetId,
          pos: slot,
          yaw: (idx * 1.1) % (Math.PI * 2),
          blueprint_id,
          entity_id: `${blueprint_id}_${assetId}_${idx + 1}`,
          resolver: pantry,
        })
      );
      subskills.push(`spawn_pantry_asset(${assetId})`);
    });
  } else {
    animals.forEach((assetId, idx) => {
      entities.push(
        spawn_pantry_asset({
          asset_id: assetId,
          pos: [ox + w + 2 + (idx % 3) * 2, 0, oz + 2 + Math.floor(idx / 3) * 2],
          yaw: 0.4 * idx,
          blueprint_id,
          entity_id: `${blueprint_id}_${assetId}_${idx + 1}`,
          resolver: pantry,
        })
      );
      subskills.push(`spawn_pantry_asset(${assetId})`);
    });
  }

  porch_animals.forEach((assetId, idx) => {
    const px = porchBounds ? porchBounds.min[0] - 1 - idx : ox - 1 - idx;
    const pz = porchBounds ? porchBounds.max[2] + 1 : oz + d + 1;
    entities.push(
      spawn_pantry_asset({
        asset_id: assetId,
        pos: [px, 0, pz],
        yaw: 0.25,
        blueprint_id,
        entity_id: `${blueprint_id}_porch_${assetId}_${idx + 1}`,
        resolver: pantry,
      })
    );
    subskills.push(`spawn_pantry_asset(${assetId}@porch)`);
  });

  const deduped = dedupeBlocks(blocks);
  let maxY = 0;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const b of deduped) {
    if (b.x < minX) minX = b.x;
    if (b.z < minZ) minZ = b.z;
    if (b.x > maxX) maxX = b.x;
    if (b.y > maxY) maxY = b.y;
    if (b.z > maxZ) maxZ = b.z;
  }

  return {
    skill: 'build_mansion',
    blueprint_id,
    params: {
      origin: [ox, 0, oz],
      stories: nStories,
      width: w,
      depth: d,
      story_height: sh,
      roof_pitch,
      style,
      porch,
      balcony,
      balcony_side,
      yard,
      animals: [...animals],
      porch_animals: [...porch_animals],
      facing,
    },
    bounds: { min: [minX, 0, minZ], max: [maxX, maxY, maxZ] },
    blocks: deduped,
    entities,
    subskills_used: subskills,
  };
}

export function patch_blueprint(existingBlueprint, patch = {}, resolver = null) {
  const nextParams = structuredClone(existingBlueprint.params || {});
  if (patch.taller_roof || patch.roof_pitch_delta) {
    nextParams.roof_pitch = Math.min(3, (nextParams.roof_pitch || 1) + Number(patch.roof_pitch_delta || 1));
  }
  if (typeof patch.roof_pitch === 'number') nextParams.roof_pitch = patch.roof_pitch;
  if (typeof patch.balcony === 'boolean') nextParams.balcony = patch.balcony;
  if (patch.balcony_side) nextParams.balcony_side = patch.balcony_side;
  if (typeof patch.porch === 'boolean') nextParams.porch = patch.porch;
  if (typeof patch.stories === 'number') nextParams.stories = patch.stories;
  if (Array.isArray(patch.add_porch_animals) && patch.add_porch_animals.length > 0) {
    nextParams.porch_animals = [...(nextParams.porch_animals || []), ...patch.add_porch_animals];
  }
  if (Array.isArray(patch.add_animals) && patch.add_animals.length > 0) {
    nextParams.animals = [...(nextParams.animals || []), ...patch.add_animals];
  }

  const rebuilt = build_mansion({
    ...nextParams,
    blueprint_id: existingBlueprint.id,
    resolver,
  });

  const oldMap = new Map((existingBlueprint.blocks || []).map(([x, y, z, kind]) => [`${x},${y},${z}`, { x, y, z, kind }]));
  const newMap = new Map(rebuilt.blocks.map((b) => [`${b.x},${b.y},${b.z}`, b]));

  const ops = [];
  for (const [k, oldB] of oldMap) {
    if (!newMap.has(k)) {
      ops.push({ x: oldB.x, y: oldB.y, z: oldB.z, kind: 0 });
    }
  }
  for (const [k, newB] of newMap) {
    const prev = oldMap.get(k);
    if (!prev || prev.kind !== newB.kind) {
      ops.push(newB);
    }
  }

  return {
    blueprint: rebuilt,
    ops,
    entities: rebuilt.entities,
  };
}
