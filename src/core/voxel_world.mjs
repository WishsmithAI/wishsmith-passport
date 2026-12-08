// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1: Deterministic Integer Voxel World + 64-bit Zobrist XOR State Hash
 * Aligns cleanly with 0.75m voxel plots, KIND_MAX=12 materials, R1..R9 safety rules,
 * and token-bucket rate limiting (4 edits/sec, burst 8).
 */

import { createHash } from 'node:crypto';

export const GRID_W = 64;
export const GRID_D = 64;
export const GRID_H = 24;
export const VOXEL_SIZE_M = 0.75;
export const KIND_MAX = 12;

export const MATERIALS = {
  0: { id: 0, name: 'air', color: '#000000' },
  1: { id: 1, name: 'stone', color: '#8d99ae' },
  2: { id: 2, name: 'oak_wall', color: '#c88d55' },
  3: { id: 3, name: 'dark_trim', color: '#6b4423' },
  4: { id: 4, name: 'cedar_roof', color: '#b55239' },
  5: { id: 5, name: 'glass', color: '#8ecae6' },
  6: { id: 6, name: 'door', color: '#5c3416' },
  7: { id: 7, name: 'fence_post', color: '#a47148' },
  8: { id: 8, name: 'garden_turf', color: '#52b788' },
  9: { id: 9, name: 'porch_plank', color: '#ddb892' },
  10: { id: 10, name: 'chimney_brick', color: '#9e3b33' },
  11: { id: 11, name: 'lantern', color: '#ffd166' },
  12: { id: 12, name: 'slate_roof', color: '#4a5759' },
};

export const MATERIAL_BY_NAME = Object.fromEntries(
  Object.values(MATERIALS).map((m) => [m.name, m.id])
);

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const k of keys) {
      if (value[k] === undefined) continue;
      parts.push(`${JSON.stringify(k)}:${canonicalJson(value[k])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value);
}

const MASK_64 = (1n << 64n) - 1n;

function buildZobristTable() {
  const totalCells = GRID_W * GRID_D * GRID_H;
  const table = new BigUint64Array(totalCells * (KIND_MAX + 1));
  let seed = 0x57495348534d4954n; // "WISHSMIT"
  for (let i = 0; i < table.length; i++) {
    seed = (seed + 0x9e3779b97f4a7c15n) & MASK_64;
    let z = seed;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK_64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK_64;
    z = (z ^ (z >> 31n)) & MASK_64;
    table[i] = z;
  }
  return table;
}

const ZOBRIST_TABLE = buildZobristTable();

export class TokenBucket {
  constructor(ratePerSec = 4, burst = 8) {
    this.ratePerSec = ratePerSec;
    this.burst = burst;
    this.tokens = burst;
    this.lastMs = Date.now();
  }

  refill(nowMs = Date.now()) {
    const elapsedSec = Math.max(0, (nowMs - this.lastMs) / 1000);
    this.tokens = Math.min(this.burst, this.tokens + elapsedSec * this.ratePerSec);
    this.lastMs = nowMs;
  }

  tryConsume(count = 1, nowMs = Date.now()) {
    this.refill(nowMs);
    if (this.tokens >= count) {
      this.tokens -= count;
      return true;
    }
    return false;
  }
}

export class VoxelWorld {
  constructor({ width = GRID_W, depth = GRID_D, height = GRID_H } = {}) {
    this.width = width;
    this.depth = depth;
    this.height = height;
    this.cells = new Uint8Array(width * depth * height);
    this.zobrist = 0n;
    this.nonAirCount = 0;
    this.player = { pos: [32, 0, 44], lookDir: [0, 0, -1] };
    this.spawnPads = [{ x: 32, z: 44, radius: 1 }];
    this.blueprints = new Map();
    this.entities = new Map();
    this.rateLimiter = new TokenBucket(4, 8);
  }

  inBounds(x, y, z) {
    return (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      Number.isInteger(z) &&
      x >= 0 &&
      x < this.width &&
      y >= 0 &&
      y < this.height &&
      z >= 0 &&
      z < this.depth
    );
  }

  _idx(x, y, z) {
    return (y * this.depth + z) * this.width + x;
  }

  getBlock(x, y, z) {
    if (!this.inBounds(x, y, z)) return 0;
    return this.cells[this._idx(x, y, z)];
  }

  _toggleZobrist(idx, kind) {
    if (kind > 0 && kind <= KIND_MAX && idx * (KIND_MAX + 1) + kind < ZOBRIST_TABLE.length) {
      this.zobrist = (this.zobrist ^ ZOBRIST_TABLE[idx * (KIND_MAX + 1) + kind]) & MASK_64;
    }
  }

  setBlock(x, y, z, kind) {
    if (!this.inBounds(x, y, z)) {
      throw new Error(`R1 out of bounds: (${x}, ${y}, ${z})`);
    }
    if (!Number.isInteger(kind) || kind < 0 || kind > KIND_MAX) {
      throw new Error(`R5 invalid block kind: ${kind}`);
    }
    const idx = this._idx(x, y, z);
    const prev = this.cells[idx];
    if (prev === kind) return false;
    if (prev !== 0) {
      this._toggleZobrist(idx, prev);
      this.nonAirCount--;
    }
    this.cells[idx] = kind;
    if (kind !== 0) {
      this._toggleZobrist(idx, kind);
      this.nonAirCount++;
    }
    return true;
  }

  hasFaceNeighbor(x, y, z) {
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      if (this.getBlock(x + dx, y + dy, z + dz) !== 0) return true;
    }
    return false;
  }

  isInPlayerColumn(x, z) {
    const px = Math.round(this.player.pos[0]);
    const pz = Math.round(this.player.pos[2]);
    return Math.abs(x - px) <= 1 && Math.abs(z - pz) <= 1;
  }

  isOnSpawnPad(x, z) {
    for (const pad of this.spawnPads) {
      if (Math.abs(x - pad.x) <= pad.radius && Math.abs(z - pad.z) <= pad.radius) {
        return true;
      }
    }
    return false;
  }

  checkRules(op, { ignoreR6 = false } = {}) {
    const { x, y, z, kind } = op;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { ok: false, code: 'DK-NAN-01', detail: 'Non-finite coordinate' };
    }
    if (!this.inBounds(x, y, z)) {
      return { ok: false, code: 'R1', detail: `Out of bounds (${x},${y},${z})` };
    }
    if (!Number.isInteger(kind) || kind < 0 || kind > KIND_MAX) {
      return { ok: false, code: 'R5', detail: `Invalid material kind ${kind}` };
    }
    if (kind !== 0) {
      if (this.isInPlayerColumn(x, z)) {
        return { ok: false, code: 'R7', detail: `Cannot place in player personal-space column (${x},${z})` };
      }
      if (this.isOnSpawnPad(x, z)) {
        return { ok: false, code: 'R8', detail: `Cannot place on spawn pad (${x},${z})` };
      }
      if (!ignoreR6 && y > 0 && !this.hasFaceNeighbor(x, y, z)) {
        return { ok: false, code: 'R6', detail: `Unsupported placement at (${x},${y},${z})` };
      }
    }
    return { ok: true };
  }

  blockCount() {
    return this.nonAirCount;
  }

  zobristHex() {
    return this.zobrist.toString(16).padStart(16, '0');
  }

  getNonAirBlocks() {
    const out = [];
    for (let y = 0; y < this.height; y++) {
      for (let z = 0; z < this.depth; z++) {
        for (let x = 0; x < this.width; x++) {
          const kind = this.cells[this._idx(x, y, z)];
          if (kind !== 0) out.push([x, y, z, kind]);
        }
      }
    }
    return out;
  }

  serialize() {
    const blueprints = [...this.blueprints.values()]
      .map((bp) => ({ ...bp }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const entities = [...this.entities.values()]
      .map((e) => ({ ...e }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    return {
      width: this.width,
      depth: this.depth,
      height: this.height,
      zobrist_hash: this.zobristHex(),
      player: {
        pos: [...this.player.pos],
        lookDir: [...this.player.lookDir],
      },
      spawnPads: this.spawnPads.map((p) => ({ ...p })),
      blocks: this.getNonAirBlocks(),
      blueprints,
      entities,
    };
  }

  canonicalStateSha256() {
    return createHash('sha256').update(canonicalJson(this.serialize())).digest('hex');
  }

  static deserialize(data) {
    const w = new VoxelWorld({
      width: data.width || GRID_W,
      depth: data.depth || GRID_D,
      height: data.height || GRID_H,
    });
    if (data.player) {
      w.player = {
        pos: [...(data.player.pos || [32, 0, 44])],
        lookDir: [...(data.player.lookDir || [0, 0, -1])],
      };
    }
    if (Array.isArray(data.spawnPads)) {
      w.spawnPads = data.spawnPads.map((p) => ({ ...p }));
    }
    for (const [x, y, z, kind] of data.blocks || []) {
      w.setBlock(x, y, z, kind);
    }
    for (const bp of data.blueprints || []) {
      w.blueprints.set(bp.id, structuredClone(bp));
    }
    for (const ent of data.entities || []) {
      w.entities.set(ent.id, structuredClone(ent));
    }
    return w;
  }

  clone() {
    return VoxelWorld.deserialize(this.serialize());
  }
}

function normalizeStateForDiff(worldOrSnap) {
  if (!worldOrSnap) {
    return { blocks: new Map(), entities: new Map(), zobrist: '0000000000000000' };
  }
  const blocks = new Map();
  const rawBlocks = typeof worldOrSnap.getNonAirBlocks === 'function'
    ? worldOrSnap.getNonAirBlocks()
    : (worldOrSnap.blocks || []);
  for (const b of rawBlocks) {
    const [x, y, z, kind] = Array.isArray(b) ? b : [b.x, b.y, b.z, b.kind];
    if (kind > 0) blocks.set(`${x},${y},${z}`, [x, y, z, kind]);
  }
  const entities = new Map();
  const rawEnts = worldOrSnap.entities instanceof Map
    ? [...worldOrSnap.entities.values()]
    : (worldOrSnap.entities || []);
  for (const ent of rawEnts) {
    if (ent?.id) entities.set(ent.id, ent);
  }
  const zobrist = typeof worldOrSnap.zobristHex === 'function'
    ? worldOrSnap.zobristHex()
    : (worldOrSnap.zobrist_hash || '0000000000000000');
  return { blocks, entities, zobrist };
}

/** Computes a bounded, deterministic block + entity diff between two world states. */
export function diffWorldStates(beforeWorldOrSnap, afterWorldOrSnap, { sampleLimit = 64 } = {}) {
  const before = normalizeStateForDiff(beforeWorldOrSnap);
  const after = normalizeStateForDiff(afterWorldOrSnap);
  let addedCount = 0;
  let removedCount = 0;
  let changedCount = 0;
  const sampleOps = [];

  for (const [key, [x, y, z, kindAfter]] of after.blocks) {
    const prev = before.blocks.get(key);
    if (!prev) {
      addedCount++;
      if (sampleOps.length < sampleLimit) sampleOps.push({ op: 'add', x, y, z, from: 0, to: kindAfter });
    } else if (prev[3] !== kindAfter) {
      changedCount++;
      if (sampleOps.length < sampleLimit) sampleOps.push({ op: 'replace', x, y, z, from: prev[3], to: kindAfter });
    }
  }
  for (const [key, [x, y, z, kindBefore]] of before.blocks) {
    if (!after.blocks.has(key)) {
      removedCount++;
      if (sampleOps.length < sampleLimit) sampleOps.push({ op: 'remove', x, y, z, from: kindBefore, to: 0 });
    }
  }

  const entitiesAdded = [...after.entities.keys()].filter((id) => !before.entities.has(id));
  const entitiesRemoved = [...before.entities.keys()].filter((id) => !after.entities.has(id));
  const netDelta = after.blocks.size - before.blocks.size;
  const identical =
    addedCount === 0 &&
    removedCount === 0 &&
    changedCount === 0 &&
    entitiesAdded.length === 0 &&
    entitiesRemoved.length === 0;

  return {
    identical,
    beforeBlocks: before.blocks.size,
    afterBlocks: after.blocks.size,
    addedCount,
    removedCount,
    changedCount,
    netDelta,
    zobristFrom: before.zobrist,
    zobristTo: after.zobrist,
    entitiesAdded,
    entitiesRemoved,
    sampleOps,
  };
}
