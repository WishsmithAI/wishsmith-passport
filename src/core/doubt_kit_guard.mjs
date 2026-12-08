// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1: Doubt Kit Pre-Commit Spatial Grounding & Safety Guard
 * Validates simulated world mutations BEFORE committing to live world:
 *  - DK-NAN-01: NaN / non-finite coordinates
 *  - DK-R1-BOUNDS: Out-of-plot bounds
 *  - DK-R7-PLAYER-COLUMN: Player personal-space column violation
 *  - DK-R8-SPAWN-PAD: Spawn pad obstruction
 *  - DK-FLOAT-01: Floating blocks unreachable from y=0 via 6-neighbor BFS
 *  - DK-OVERHANG-01: Unsupported cantilevers (>2 blocks from grounded support column)
 *  - DK-R6-UNSUPPORTED: Progressive placement order cannot satisfy R6 step-by-step
 *  - DK-ENTITY-GROUND-01 / DK-ENTITY-CLIP-01: Pantry animal/prop grounding & clipping
 */

const ROOF_KINDS = new Set([4, 12]);

function key3(x, y, z) {
  return `${x},${y},${z}`;
}

export function orderOpsBottomUpSupported(addOps, baseWorld) {
  const sim = baseWorld.clone();
  const pending = new Map();
  for (const op of addOps) {
    if (op.kind !== 0) pending.set(key3(op.x, op.y, op.z), op);
  }

  const ordered = [];
  let progressed = true;
  while (pending.size > 0 && progressed) {
    progressed = false;
    for (const [k, op] of pending) {
      if (op.y === 0 || sim.hasFaceNeighbor(op.x, op.y, op.z)) {
        sim.setBlock(op.x, op.y, op.z, op.kind);
        ordered.push(op);
        pending.delete(k);
        progressed = true;
      }
    }
  }

  return {
    ok: pending.size === 0,
    ordered,
    unsupported: [...pending.values()],
  };
}

export function validateBuildPlan(world, ops = [], entityOps = [], opts = {}) {
  const findings = [];
  const addFinding = (severity, code, detail, location = null) => {
    findings.push({ severity, code, detail, ...(location ? { location } : {}) });
  };

  const sim = world.clone();
  const removeOps = [];
  const addOps = [];

  for (const op of ops) {
    if (!op || !Number.isFinite(op.x) || !Number.isFinite(op.y) || !Number.isFinite(op.z)) {
      addFinding('error', 'DK-NAN-01', `Non-finite block coordinate: ${JSON.stringify(op)}`);
      continue;
    }
    const x = Math.trunc(op.x);
    const y = Math.trunc(op.y);
    const z = Math.trunc(op.z);
    if (!sim.inBounds(x, y, z)) {
      addFinding('error', 'DK-R1-BOUNDS', `Block (${x},${y},${z}) is outside world bounds [0..${sim.width - 1}, 0..${sim.height - 1}, 0..${sim.depth - 1}]`, [x, y, z]);
      continue;
    }
    const kind = Math.trunc(op.kind ?? 0);
    if (kind < 0 || kind > 12) {
      addFinding('error', 'DK-R5-MATERIAL', `Invalid material kind ${kind} at (${x},${y},${z})`, [x, y, z]);
      continue;
    }
    if (kind === 0) {
      removeOps.push({ x, y, z, kind: 0 });
    } else {
      if (sim.isInPlayerColumn(x, z)) {
        addFinding('error', 'DK-R7-PLAYER-COLUMN', `Block (${x},${y},${z}) violates player personal-space column`, [x, y, z]);
      }
      if (sim.isOnSpawnPad(x, z)) {
        addFinding('error', 'DK-R8-SPAWN-PAD', `Block (${x},${y},${z}) obstructs spawn pad`, [x, y, z]);
      }
      addOps.push({ x, y, z, kind });
    }
  }

  for (const op of removeOps) {
    sim.setBlock(op.x, op.y, op.z, 0);
  }

  const baseAfterRemovals = sim.clone();

  for (const op of addOps) {
    sim.setBlock(op.x, op.y, op.z, op.kind);
  }

  // 1. Structural 6-neighbor BFS from y=0 to catch ANY floating islands / floating roofs
  const visited = new Uint8Array(sim.width * sim.depth * sim.height);
  const queue = [];
  for (let z = 0; z < sim.depth; z++) {
    for (let x = 0; x < sim.width; x++) {
      if (sim.getBlock(x, 0, z) !== 0) {
        const idx = (0 * sim.depth + z) * sim.width + x;
        visited[idx] = 1;
        queue.push([x, 0, z]);
      }
    }
  }

  const dirs = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  let qHead = 0;
  while (qHead < queue.length) {
    const [cx, cy, cz] = queue[qHead++];
    for (const [dx, dy, dz] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nz = cz + dz;
      if (!sim.inBounds(nx, ny, nz)) continue;
      if (sim.getBlock(nx, ny, nz) === 0) continue;
      const idx = (ny * sim.depth + nz) * sim.width + nx;
      if (visited[idx]) continue;
      visited[idx] = 1;
      queue.push([nx, ny, nz]);
    }
  }

  const floatingSamples = [];
  for (const [x, y, z] of sim.getNonAirBlocks()) {
    const idx = (y * sim.depth + z) * sim.width + x;
    if (!visited[idx]) floatingSamples.push([x, y, z]);
  }
  if (floatingSamples.length > 0) {
    addFinding(
      'error',
      'DK-FLOAT-01',
      `${floatingSamples.length} floating block(s) disconnected from y=0 (first at ${JSON.stringify(floatingSamples[0])})`,
      floatingSamples[0]
    );
  }

  // 2. Overhang / cantilever check for elevated blocks (y >= 2)
  // Vertical column height grounded continuously from y=0 at each (x,z)
  const groundedColHeight = new Int16Array(sim.width * sim.depth);
  for (let z = 0; z < sim.depth; z++) {
    for (let x = 0; x < sim.width; x++) {
      let h = 0;
      while (h < sim.height && sim.getBlock(x, h, z) !== 0) h++;
      groundedColHeight[z * sim.width + x] = h;
    }
  }

  const overhangSamples = [];
  for (const op of addOps) {
    const { x, y, z, kind } = op;
    if (y < 2) continue;
    const below = sim.getBlock(x, y - 1, z);
    if (below !== 0) continue;

    if (ROOF_KINDS.has(kind)) {
      // Pitched gable roofs transfer load diagonally down to a lower tier or wall
      const diagSupported =
        sim.getBlock(x - 1, y - 1, z) !== 0 ||
        sim.getBlock(x + 1, y - 1, z) !== 0 ||
        sim.getBlock(x, y - 1, z - 1) !== 0 ||
        sim.getBlock(x, y - 1, z + 1) !== 0;
      if (diagSupported) continue;
    }

    // Check distance to nearest grounded column reaching at least y-1
    let nearestSupported = false;
    for (let dz = -2; dz <= 2 && !nearestSupported; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 2) continue;
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nx >= sim.width || nz < 0 || nz >= sim.depth) continue;
        if (groundedColHeight[nz * sim.width + nx] >= y) {
          nearestSupported = true;
          break;
        }
      }
    }
    if (!nearestSupported) {
      overhangSamples.push([x, y, z]);
    }
  }

  if (overhangSamples.length > 0) {
    addFinding(
      'error',
      'DK-OVERHANG-01',
      `${overhangSamples.length} unsupported overhang/cantilever block(s) >2 blocks from grounded support column (first at ${JSON.stringify(overhangSamples[0])})`,
      overhangSamples[0]
    );
  }

  // 3. Progressive R6 build-order check
  const orderResult = orderOpsBottomUpSupported(addOps, baseAfterRemovals);
  if (!orderResult.ok) {
    const first = orderResult.unsupported[0];
    addFinding(
      'error',
      'DK-R6-UNSUPPORTED',
      `${orderResult.unsupported.length} block(s) cannot be placed sequentially with R6 face support (first at (${first.x},${first.y},${first.z}))`,
      [first.x, first.y, first.z]
    );
  }

  // 4. Pantry entity grounding & anti-clipping validation
  for (const ent of entityOps) {
    if (!ent || !Array.isArray(ent.pos) || ent.pos.length !== 3 || !ent.pos.every(Number.isFinite)) {
      addFinding('error', 'DK-NAN-01', `Invalid entity position: ${JSON.stringify(ent)}`);
      continue;
    }
    const [ex, ey, ez] = ent.pos;
    const gx = Math.round(ex);
    const gy = Math.round(ey);
    const gz = Math.round(ez);
    if (!sim.inBounds(gx, Math.max(0, gy), gz)) {
      addFinding('error', 'DK-R1-BOUNDS', `Entity '${ent.asset_id}' outside bounds at (${ex},${ey},${ez})`, [ex, ey, ez]);
      continue;
    }
    if (ey < 0) {
      addFinding('error', 'DK-ENTITY-GROUND-01', `Entity '${ent.asset_id}' below ground y=${ey}`, [ex, ey, ez]);
      continue;
    }
    if (ey > 0) {
      const belowBlockY = Math.max(0, Math.floor(ey - 0.001));
      const hasBlockSupport = sim.getBlock(gx, belowBlockY, gz) !== 0;
      let hasEntitySocketSupport = false;
      if (!hasBlockSupport && ent.snapped_to?.kind === 'entity' && ent.snapped_to?.entity_id) {
        const parent =
          sim.entities.get(ent.snapped_to.entity_id) ||
          entityOps.find((e) => e && e.id === ent.snapped_to.entity_id);
        if (parent && Array.isArray(parent.pos)) {
          const horizDist = Math.hypot(ex - parent.pos[0], ez - parent.pos[2]);
          const expectedY = Number(ent.snapped_to.surface_y ?? ey);
          hasEntitySocketSupport = horizDist <= 1.25 && Math.abs(ey - expectedY) <= 0.06;
        }
      }
      if (!hasBlockSupport && !hasEntitySocketSupport) {
        addFinding('error', 'DK-ENTITY-GROUND-01', `Entity '${ent.asset_id}' floating at y=${ey} with air below`, [ex, ey, ez]);
        continue;
      }
    }
    const checkY = Math.floor(ey);
    const occupied = sim.getBlock(gx, checkY, gz);
    if (occupied !== 0 && occupied !== 8) {
      addFinding('error', 'DK-ENTITY-CLIP-01', `Entity '${ent.asset_id}' overlaps solid block kind=${occupied} at (${gx},${checkY},${gz})`, [gx, checkY, gz]);
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warnCount = findings.filter((f) => f.severity === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 35 - warnCount * 5);

  return {
    verdict: errorCount === 0 ? 'PASS' : 'BLOCK',
    score,
    findings,
    orderedAddOps: orderResult.ok ? orderResult.ordered : addOps,
    removeOps,
    stats: {
      total_ops: ops.length,
      add_ops: addOps.length,
      remove_ops: removeOps.length,
      entity_ops: entityOps.length,
      resulting_blocks: sim.blockCount(),
    },
  };
}
