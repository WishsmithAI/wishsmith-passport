// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Reversible RFC 6902 JSON Patch Engine for Wishsmith Agent Passport
 * Produces bidirectional RFC 6902 patch & inverse_patch arrays across
 * /blocks/<x>,<y>,<z>, /entities/<id>, and /blueprints/<id> so live edits
 * stream deterministically over WebSocket/HTTP and undo/redo bit-identically.
 */

export function escapeJsonPointer(token) {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function unescapeJsonPointer(token) {
  return String(token).replace(/~1/g, '/').replace(/~0/g, '~');
}

function normalizeSnapshot(worldOrSnap) {
  if (!worldOrSnap) {
    return { blocks: new Map(), entities: new Map(), blueprints: new Map() };
  }
  const blocks = new Map();
  const rawBlocks = typeof worldOrSnap.getNonAirBlocks === 'function'
    ? worldOrSnap.getNonAirBlocks()
    : (worldOrSnap.blocks || []);
  for (const b of rawBlocks) {
    const [x, y, z, kind] = Array.isArray(b) ? b : [b.x, b.y, b.z, b.kind];
    if (kind > 0) blocks.set(`${x},${y},${z}`, kind);
  }

  const entities = new Map();
  const rawEnts = worldOrSnap.entities instanceof Map
    ? [...worldOrSnap.entities.values()]
    : (worldOrSnap.entities || []);
  for (const ent of rawEnts) {
    if (ent?.id) entities.set(String(ent.id), structuredClone(ent));
  }

  const blueprints = new Map();
  const rawBps = worldOrSnap.blueprints instanceof Map
    ? [...worldOrSnap.blueprints.values()]
    : (worldOrSnap.blueprints || []);
  for (const bp of rawBps) {
    if (bp?.id) blueprints.set(String(bp.id), structuredClone(bp));
  }

  return { blocks, entities, blueprints };
}

function deepEqualJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Computes reversible RFC 6902 `patch` and `inverse_patch` between two VoxelWorld states.
 */
export function buildWorldJsonPatch(beforeWorldOrSnap, afterWorldOrSnap) {
  const before = normalizeSnapshot(beforeWorldOrSnap);
  const after = normalizeSnapshot(afterWorldOrSnap);
  const patch = [];
  const inverse_patch = [];
  const summary = { blocksAdded: 0, blocksRemoved: 0, blocksReplaced: 0, entitiesChanged: 0, blueprintsChanged: 0 };

  const allBlockKeys = [...new Set([...before.blocks.keys(), ...after.blocks.keys()])].sort();
  for (const k of allBlockKeys) {
    const prev = before.blocks.get(k);
    const next = after.blocks.get(k);
    const path = `/blocks/${k}`;
    if (prev === undefined && next !== undefined) {
      patch.push({ op: 'add', path, value: next });
      inverse_patch.push({ op: 'remove', path });
      summary.blocksAdded++;
    } else if (prev !== undefined && next === undefined) {
      patch.push({ op: 'remove', path });
      inverse_patch.push({ op: 'add', path, value: prev });
      summary.blocksRemoved++;
    } else if (prev !== next) {
      patch.push({ op: 'replace', path, value: next });
      inverse_patch.push({ op: 'replace', path, value: prev });
      summary.blocksReplaced++;
    }
  }

  const allEntityIds = [...new Set([...before.entities.keys(), ...after.entities.keys()])].sort();
  for (const id of allEntityIds) {
    const prev = before.entities.get(id);
    const next = after.entities.get(id);
    const path = `/entities/${escapeJsonPointer(id)}`;
    if (!prev && next) {
      patch.push({ op: 'add', path, value: next });
      inverse_patch.push({ op: 'remove', path });
      summary.entitiesChanged++;
    } else if (prev && !next) {
      patch.push({ op: 'remove', path });
      inverse_patch.push({ op: 'add', path, value: prev });
      summary.entitiesChanged++;
    } else if (!deepEqualJson(prev, next)) {
      patch.push({ op: 'replace', path, value: next });
      inverse_patch.push({ op: 'replace', path, value: prev });
      summary.entitiesChanged++;
    }
  }

  const allBpIds = [...new Set([...before.blueprints.keys(), ...after.blueprints.keys()])].sort();
  for (const id of allBpIds) {
    const prev = before.blueprints.get(id);
    const next = after.blueprints.get(id);
    const path = `/blueprints/${escapeJsonPointer(id)}`;
    if (!prev && next) {
      patch.push({ op: 'add', path, value: next });
      inverse_patch.push({ op: 'remove', path });
      summary.blueprintsChanged++;
    } else if (prev && !next) {
      patch.push({ op: 'remove', path });
      inverse_patch.push({ op: 'add', path, value: prev });
      summary.blueprintsChanged++;
    } else if (!deepEqualJson(prev, next)) {
      patch.push({ op: 'replace', path, value: next });
      inverse_patch.push({ op: 'replace', path, value: prev });
      summary.blueprintsChanged++;
    }
  }

  return {
    schema: 'wishsmith.rfc6902_patch/1',
    rfc: 'RFC 6902',
    patch,
    inverse_patch,
    summary,
  };
}

/**
 * Applies a RFC 6902 patch array in-place onto a VoxelWorld instance.
 */
export function applyWorldJsonPatch(world, ops = []) {
  if (!world || !Array.isArray(ops)) {
    return { ok: false, error: 'Invalid world or RFC 6902 ops array' };
  }
  let applied = 0;
  for (const op of ops) {
    if (!op || typeof op.path !== 'string' || !op.path.startsWith('/')) {
      return { ok: false, error: `Invalid JSON Pointer path: ${op?.path}` };
    }
    const parts = op.path.slice(1).split('/').map(unescapeJsonPointer);
    const [root, key] = parts;
    if (!key) {
      return { ok: false, error: `Incomplete target path: ${op.path}` };
    }
    if (root === 'blocks') {
      const coords = key.split(',').map((n) => Number.parseInt(n, 10));
      if (coords.length !== 3 || coords.some((n) => !Number.isInteger(n))) {
        return { ok: false, error: `Invalid block pointer key: ${key}` };
      }
      const [x, y, z] = coords;
      if (op.op === 'remove') {
        world.setBlock(x, y, z, 0);
      } else if (op.op === 'add' || op.op === 'replace') {
        world.setBlock(x, y, z, Math.trunc(op.value));
      } else {
        return { ok: false, error: `Unsupported RFC 6902 op: ${op.op}` };
      }
      applied++;
    } else if (root === 'entities') {
      if (op.op === 'remove') {
        world.entities.delete(key);
      } else if (op.op === 'add' || op.op === 'replace') {
        world.entities.set(key, structuredClone(op.value));
      } else {
        return { ok: false, error: `Unsupported RFC 6902 op: ${op.op}` };
      }
      applied++;
    } else if (root === 'blueprints') {
      if (op.op === 'remove') {
        world.blueprints.delete(key);
      } else if (op.op === 'add' || op.op === 'replace') {
        world.blueprints.set(key, structuredClone(op.value));
      } else {
        return { ok: false, error: `Unsupported RFC 6902 op: ${op.op}` };
      }
      applied++;
    } else {
      return { ok: false, error: `Unsupported world patch root '${root}'` };
    }
  }
  return {
    ok: true,
    applied,
    zobrist_hash: world.zobristHex(),
    canonical_sha256: world.canonicalStateSha256(),
  };
}

/**
 * Generic RFC 6902 object patch helper (add/remove/replace on plain JSON objects).
 */
export function applyJsonObjectPatch(doc, ops = []) {
  const out = structuredClone(doc || {});
  for (const op of ops) {
    const segs = String(op.path || '').replace(/^\//, '').split('/').map(unescapeJsonPointer);
    if (segs.length === 0 || !segs[0]) continue;
    let cur = out;
    for (let i = 0; i < segs.length - 1; i++) {
      const s = segs[i];
      if (!cur[s] || typeof cur[s] !== 'object') cur[s] = {};
      cur = cur[s];
    }
    const last = segs[segs.length - 1];
    if (op.op === 'remove') {
      delete cur[last];
    } else if (op.op === 'add' || op.op === 'replace') {
      cur[last] = structuredClone(op.value);
    }
  }
  return out;
}
