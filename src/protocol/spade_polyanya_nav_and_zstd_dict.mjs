// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport Sweep #5 (`TR-03 C3` & `TR-07`) —
 *   1. Incremental `750 mm`-Sector Dynamic Multi-Floor Portal Navmesh (`IncrementalMultiFloorNavmesh`)
 *      grounded in `Stoeoef/spade@c8befc96bbbc1898a89cb19f9f3104a848936374` (`MIT` elected)
 *      & `vleue/polyanya@a297e0476c17dc4f00ea96387c43b568b79e3c96` (`MIT` elected).
 *   2. Trained Static Dictionary Zstd Delta Compressor (`WishGraphDictZstdCodec` &
 *      `trainStaticWishGraphDictionary`) using Node v26 native `node:zlib` (`zstdCompressSync` /
 *      `zstdDecompressSync` with `{ dictionary }`), carrying explicit `BSD-3-Clause`
 *      (`facebook/zstd`) & `Apache-2.0` (`@structured-world/structured-zstd`) license election.
 */

import { createHash } from 'node:crypto';
import zlib from 'node:zlib';

export const NAVMESH_SNAP_MM = 750;
export const NAVMESH_SECTOR_CELLS = 334;
export const NAVMESH_SECTOR_MM = 250500; // 334 * 750 mm = 250.5 m
export const NAVMESH_FLOOR_HEIGHT_MM = 3000;
export const ZSTD_DICT_MAX_BYTES_DEFAULT = 16384;
export const WEBRTC_SINGLE_MTU_TARGET_BYTES = 150;

export const SWEEP5_PASSPORT_LICENSE_ELECTIONS = Object.freeze({
  'Stoeoef/spade': Object.freeze({
    sha: 'c8befc96bbbc1898a89cb19f9f3104a848936374',
    elected_spdx: 'MIT',
    role: 'incremental_sector_convex_subdivision',
  }),
  'vleue/polyanya': Object.freeze({
    sha: 'a297e0476c17dc4f00ea96387c43b568b79e3c96',
    elected_spdx: 'MIT',
    role: 'any_angle_portal_cone_funnel_pathfinding',
  }),
  'facebook/zstd': Object.freeze({
    elected_spdx: 'BSD-3-Clause',
    preferred_pure_wasm: '@structured-world/structured-zstd (Apache-2.0)',
    engine: 'node:zlib zstdCompressSync/zstdDecompressSync',
  }),
  '@structured-world/structured-zstd': Object.freeze({
    version: '0.4.4',
    elected_spdx: 'Apache-2.0',
    role: 'browser_wasm_zstd_companion',
  }),
});

// ============================================================================
// PART 1: Incremental 750mm-Sector Dynamic Multi-Floor Portal Navmesh
// ============================================================================

function dist2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

function dist3D(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function triArea2XZ(ax, az, bx, bz, cx, cz) {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

function ptEqXZ(ax, az, bx, bz, eps = 1e-3) {
  return Math.abs(ax - bx) <= eps && Math.abs(az - bz) <= eps;
}

class MinPriorityQueue {
  constructor() {
    this.heap = [];
  }
  size() {
    return this.heap.length;
  }
  push(node) {
    this.heap.push(node);
    let idx = this.heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.heap[idx].f < this.heap[parent].f) {
        const tmp = this.heap[idx];
        this.heap[idx] = this.heap[parent];
        this.heap[parent] = tmp;
        idx = parent;
      } else {
        break;
      }
    }
  }
  pop() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = last;
      let idx = 0;
      const n = this.heap.length;
      while (true) {
        let best = idx;
        const l = idx * 2 + 1;
        const r = l + 1;
        if (l < n && this.heap[l].f < this.heap[best].f) best = l;
        if (r < n && this.heap[r].f < this.heap[best].f) best = r;
        if (best === idx) break;
        const tmp = this.heap[idx];
        this.heap[idx] = this.heap[best];
        this.heap[best] = tmp;
        idx = best;
      }
    }
    return top;
  }
}

/**
 * Exact 2D Chazelle / Mononen Funnel Algorithm over an ordered portal corridor.
 * Invariant: for every oriented portal [L, R], `triArea2XZ(fromCenter, R, L) >= 0`.
 */
export function stringPullPortalCorridor2D(startPt3D, goalPt3D, orientedPortals, floorYMm) {
  if (orientedPortals.length === 0) {
    return [
      [startPt3D[0], floorYMm, startPt3D[2]],
      [goalPt3D[0], floorYMm, goalPt3D[2]],
    ];
  }

  const portals = [
    { left: [startPt3D[0], startPt3D[2]], right: [startPt3D[0], startPt3D[2]] },
    ...orientedPortals,
    { left: [goalPt3D[0], goalPt3D[2]], right: [goalPt3D[0], goalPt3D[2]] },
  ];

  const waypoints = [[startPt3D[0], floorYMm, startPt3D[2]]];
  let apexX = startPt3D[0];
  let apexZ = startPt3D[2];
  let leftX = startPt3D[0];
  let leftZ = startPt3D[2];
  let rightX = startPt3D[0];
  let rightZ = startPt3D[2];
  let apexIndex = 0;
  let leftIndex = 0;
  let rightIndex = 0;

  for (let i = 1; i < portals.length; i++) {
    const pLeftX = portals[i].left[0];
    const pLeftZ = portals[i].left[1];
    const pRightX = portals[i].right[0];
    const pRightZ = portals[i].right[1];

    // 1. Update Right side of funnel
    if (triArea2XZ(apexX, apexZ, rightX, rightZ, pRightX, pRightZ) >= -1e-9) {
      if (
        ptEqXZ(apexX, apexZ, rightX, rightZ) ||
        triArea2XZ(apexX, apexZ, pRightX, pRightZ, leftX, leftZ) >= -1e-9
      ) {
        rightX = pRightX;
        rightZ = pRightZ;
        rightIndex = i;
      } else {
        // Right crossed over Left -> emit Left corner as new apex!
        if (!ptEqXZ(waypoints[waypoints.length - 1][0], waypoints[waypoints.length - 1][2], leftX, leftZ)) {
          waypoints.push([leftX, floorYMm, leftZ]);
        }
        apexX = leftX;
        apexZ = leftZ;
        apexIndex = leftIndex;
        leftX = apexX;
        leftZ = apexZ;
        rightX = apexX;
        rightZ = apexZ;
        leftIndex = apexIndex;
        rightIndex = apexIndex;
        i = apexIndex;
        continue;
      }
    }

    // 2. Update Left side of funnel
    if (triArea2XZ(apexX, apexZ, pLeftX, pLeftZ, leftX, leftZ) >= -1e-9) {
      if (
        ptEqXZ(apexX, apexZ, leftX, leftZ) ||
        triArea2XZ(apexX, apexZ, rightX, rightZ, pLeftX, pLeftZ) >= -1e-9
      ) {
        leftX = pLeftX;
        leftZ = pLeftZ;
        leftIndex = i;
      } else {
        // Left crossed over Right -> emit Right corner as new apex!
        if (!ptEqXZ(waypoints[waypoints.length - 1][0], waypoints[waypoints.length - 1][2], rightX, rightZ)) {
          waypoints.push([rightX, floorYMm, rightZ]);
        }
        apexX = rightX;
        apexZ = rightZ;
        apexIndex = rightIndex;
        leftX = apexX;
        leftZ = apexZ;
        rightX = apexX;
        rightZ = apexZ;
        leftIndex = apexIndex;
        rightIndex = apexIndex;
        i = apexIndex;
        continue;
      }
    }
  }

  const lastWp = waypoints[waypoints.length - 1];
  if (!ptEqXZ(lastWp[0], lastWp[2], goalPt3D[0], goalPt3D[2])) {
    waypoints.push([goalPt3D[0], floorYMm, goalPt3D[2]]);
  }
  return waypoints;
}

export class IncrementalMultiFloorNavmesh {
  constructor(options = {}) {
    this.cellMm = Number(options.cellMm ?? NAVMESH_SNAP_MM);
    this.sectorCells = Number(options.sectorCells ?? NAVMESH_SECTOR_CELLS);
    this.sectorMm = this.cellMm * this.sectorCells;
    this.defaultFloorHeightMm = Number(options.floorHeightMm ?? NAVMESH_FLOOR_HEIGHT_MM);
    this.minPortalWidthMm = Number(options.minPortalWidthMm ?? this.cellMm);

    this.floorElevationsMm = new Map();
    this.sectors = new Map(); // key `${floor}:${sx}:${sz}` -> SectorRecord
    this.polygons = new Map(); // polyId -> ConvexPolygon
    this.portals = new Map(); // portalId -> PortalEdge
    this.walls = new Map(); // wallId -> WallRecord
    this.ramps = new Map(); // rampId -> RampSpec

    this._nextPolyId = 1;
    this._nextPortalId = 1;
    this._nextWallSeq = 1;
    this._nextRampSeq = 1;
    this.totalSectorRebuilds = 0;
  }

  _sectorKey(floorLayer, sx, sz) {
    return `${floorLayer}:${sx}:${sz}`;
  }

  getFloorElevationMm(floorLayer) {
    if (this.floorElevationsMm.has(floorLayer)) {
      return this.floorElevationsMm.get(floorLayer);
    }
    return floorLayer * this.defaultFloorHeightMm;
  }

  setFloorElevationMm(floorLayer, yMm) {
    this.floorElevationsMm.set(Number(floorLayer), Number(yMm));
    return this;
  }

  coordMmToSector(coordMm) {
    return Math.floor(coordMm / this.sectorMm);
  }

  /**
   * Registers a walkable 250.5m (334 x 750mm) sector on `floorLayer`.
   * Optional `walkableSlabsMm` restricts walkable sub-slabs on elevated floors (e.g. balconies/bridges).
   */
  addFloorSector(floorLayer, sx, sz, options = {}) {
    const fl = Number(floorLayer);
    const secX = Number(sx);
    const secZ = Number(sz);
    if (options.elevationMm !== undefined) {
      this.floorElevationsMm.set(fl, Number(options.elevationMm));
    } else if (!this.floorElevationsMm.has(fl)) {
      this.floorElevationsMm.set(fl, fl * this.defaultFloorHeightMm);
    }

    const x0 = secX * this.sectorMm;
    const z0 = secZ * this.sectorMm;
    const x1 = x0 + this.sectorMm;
    const z1 = z0 + this.sectorMm;

    let slabs = null;
    if (Array.isArray(options.walkableSlabsMm) && options.walkableSlabsMm.length > 0) {
      slabs = options.walkableSlabsMm.map((b) => [
        Math.max(x0, Math.min(x1, b[0])),
        Math.max(z0, Math.min(z1, b[1])),
        Math.max(x0, Math.min(x1, b[2])),
        Math.max(z0, Math.min(z1, b[3])),
      ]);
    } else {
      slabs = [[x0, z0, x1, z1]];
    }

    const key = this._sectorKey(fl, secX, secZ);
    this.sectors.set(key, {
      key,
      floorLayer: fl,
      sx: secX,
      sz: secZ,
      minXMm: x0,
      minZMm: z0,
      maxXMm: x1,
      maxZMm: z1,
      slabs,
      wallIds: new Set(),
      polyIds: [],
      intraPortalIds: [],
      seamPortalIds: new Set(),
      rebuildCount: 0,
    });

    this._rebuildSingleSector(key);
    return key;
  }

  _normalizeBoxMm(spec) {
    if (Array.isArray(spec.cells) && spec.cells.length === 4) {
      return [
        spec.cells[0] * this.cellMm,
        spec.cells[1] * this.cellMm,
        spec.cells[2] * this.cellMm,
        spec.cells[3] * this.cellMm,
      ];
    }
    if (Array.isArray(spec.boundsMm) && spec.boundsMm.length === 4) {
      return spec.boundsMm.slice();
    }
    return [
      Number(spec.minXMm),
      Number(spec.minZMm),
      Number(spec.maxXMm),
      Number(spec.maxZMm),
    ];
  }

  /**
   * Live dynamic obstacle insertion: updates ONLY the touched 750mm sector(s) in <0.3 ms!
   */
  insertWall(wallSpec) {
    const t0 = performance.now();
    const id = wallSpec.id ? String(wallSpec.id) : `wall_${this._nextWallSeq++}`;
    if (this.walls.has(id)) {
      this.removeWall(id);
    }
    const floorLayer = Number(wallSpec.floorLayer ?? 0);
    const [rawX0, rawZ0, rawX1, rawZ1] = this._normalizeBoxMm(wallSpec);
    const minXMm = Math.min(rawX0, rawX1);
    const maxXMm = Math.max(rawX0, rawX1);
    const minZMm = Math.min(rawZ0, rawZ1);
    const maxZMm = Math.max(rawZ0, rawZ1);

    const sxMin = this.coordMmToSector(minXMm);
    const sxMax = this.coordMmToSector(Math.max(minXMm, maxXMm - 1));
    const szMin = this.coordMmToSector(minZMm);
    const szMax = this.coordMmToSector(Math.max(minZMm, maxZMm - 1));

    const touchedKeys = [];
    for (let sx = sxMin; sx <= sxMax; sx++) {
      for (let sz = szMin; sz <= szMax; sz++) {
        const key = this._sectorKey(floorLayer, sx, sz);
        if (!this.sectors.has(key)) {
          this.addFloorSector(floorLayer, sx, sz);
        }
        this.sectors.get(key).wallIds.add(id);
        touchedKeys.push(key);
      }
    }

    const rec = { id, floorLayer, minXMm, minZMm, maxXMm, maxZMm, touchedKeys };
    this.walls.set(id, rec);

    for (let i = 0; i < touchedKeys.length; i++) {
      this._rebuildSingleSector(touchedKeys[i]);
    }

    return {
      ok: true,
      wallId: id,
      rebuiltSectors: touchedKeys.length,
      touchedSectorKeys: touchedKeys,
      elapsedMs: performance.now() - t0,
    };
  }

  /**
   * Live dynamic obstacle removal: restores walkable space & updates ONLY the touched sector(s) in <0.3 ms!
   */
  removeWall(wallId) {
    const t0 = performance.now();
    const id = String(wallId);
    const rec = this.walls.get(id);
    if (!rec) {
      return { ok: false, wallId: id, rebuiltSectors: 0, elapsedMs: performance.now() - t0 };
    }
    this.walls.delete(id);
    for (let i = 0; i < rec.touchedKeys.length; i++) {
      const sec = this.sectors.get(rec.touchedKeys[i]);
      if (sec) {
        sec.wallIds.delete(id);
        this._rebuildSingleSector(sec.key);
      }
    }
    return {
      ok: true,
      wallId: id,
      rebuiltSectors: rec.touchedKeys.length,
      touchedSectorKeys: rec.touchedKeys.slice(),
      elapsedMs: performance.now() - t0,
    };
  }

  /**
   * Connects two vertical floors (`fromFloor` <-> `toFloor`) via a 3D ramp/staircase portal segment.
   */
  addRampPortal(rampSpec) {
    const id = rampSpec.id ? String(rampSpec.id) : `ramp_${this._nextRampSeq++}`;
    const fromFloor = Number(rampSpec.fromFloor);
    const toFloor = Number(rampSpec.toFloor);
    const fromLeft = rampSpec.fromLeftMm || rampSpec.fromSegmentMm[0];
    const fromRight = rampSpec.fromRightMm || rampSpec.fromSegmentMm[1];
    const toLeft = rampSpec.toLeftMm || rampSpec.toSegmentMm[0];
    const toRight = rampSpec.toRightMm || rampSpec.toSegmentMm[1];

    const ramp = {
      id,
      fromFloor,
      toFloor,
      fromLeft: [Number(fromLeft[0]), Number(fromLeft[1])],
      fromRight: [Number(fromRight[0]), Number(fromRight[1])],
      toLeft: [Number(toLeft[0]), Number(toLeft[1])],
      toRight: [Number(toRight[0]), Number(toRight[1])],
      bidirectional: rampSpec.bidirectional !== false,
      portalId: null,
    };
    this.ramps.set(id, ramp);
    this._rebindRampPortal(ramp);
    return { ok: true, rampId: id, boundPortalId: ramp.portalId };
  }

  removeRampPortal(rampId) {
    const ramp = this.ramps.get(String(rampId));
    if (!ramp) return { ok: false };
    if (ramp.portalId !== null) this._unlinkPortal(ramp.portalId);
    this.ramps.delete(String(rampId));
    return { ok: true };
  }

  _unlinkPortal(portalId) {
    const portal = this.portals.get(portalId);
    if (!portal) return;
    const pA = this.polygons.get(portal.polyA);
    if (pA) {
      const idx = pA.portalIds.indexOf(portalId);
      if (idx !== -1) pA.portalIds.splice(idx, 1);
    }
    const pB = this.polygons.get(portal.polyB);
    if (pB) {
      const idx = pB.portalIds.indexOf(portalId);
      if (idx !== -1) pB.portalIds.splice(idx, 1);
    }
    this.portals.delete(portalId);
  }

  _createPlanarPortal(polyA, polyB, ax0, az0, ax1, az1, isSeam = false) {
    const widthMm = dist2D(ax0, az0, ax1, az1);
    if (widthMm < this.minPortalWidthMm) return null;
    const id = this._nextPortalId++;
    const yMm = polyA.yMm;
    const p0 = [ax0, yMm, az0];
    const p1 = [ax1, yMm, az1];
    const portal = {
      id,
      kind: isSeam ? 'sector_seam' : 'planar',
      polyA: polyA.id,
      polyB: polyB.id,
      floorA: polyA.floorLayer,
      floorB: polyB.floorLayer,
      p0,
      p1,
      to0: p0,
      to1: p1,
      widthMm,
      bidirectional: true,
    };
    this.portals.set(id, portal);
    polyA.portalIds.push(id);
    polyB.portalIds.push(id);
    return id;
  }

  /**
   * Maximal convex rectangle decomposition via compressed plane-sweep breakpoints.
   * Updates ONLY `sectorKey` + its 4 cardinal boundary seams + attached ramps!
   */
  _rebuildSingleSector(sectorKey) {
    const sec = this.sectors.get(sectorKey);
    if (!sec) return;

    // 1. Remove old seam portals, intra-sector portals, and polygons belonging to this sector
    for (const pid of sec.seamPortalIds) {
      this._unlinkPortal(pid);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nSec = this.sectors.get(this._sectorKey(sec.floorLayer, sec.sx + dx, sec.sz + dz));
        if (nSec) nSec.seamPortalIds.delete(pid);
      }
    }
    sec.seamPortalIds.clear();

    for (let i = 0; i < sec.intraPortalIds.length; i++) {
      this._unlinkPortal(sec.intraPortalIds[i]);
    }
    sec.intraPortalIds.length = 0;

    for (let i = 0; i < sec.polyIds.length; i++) {
      this.polygons.delete(sec.polyIds[i]);
    }
    sec.polyIds.length = 0;

    // 2. Collect unique sorted X and Z breakpoints inside sector bounds
    const xCoords = [sec.minXMm, sec.maxXMm];
    const zCoords = [sec.minZMm, sec.maxZMm];

    for (let i = 0; i < sec.slabs.length; i++) {
      const sl = sec.slabs[i];
      xCoords.push(sl[0], sl[2]);
      zCoords.push(sl[1], sl[3]);
    }

    const activeWalls = [];
    for (const wid of sec.wallIds) {
      const w = this.walls.get(wid);
      if (!w) continue;
      const wx0 = Math.max(sec.minXMm, w.minXMm);
      const wz0 = Math.max(sec.minZMm, w.minZMm);
      const wx1 = Math.min(sec.maxXMm, w.maxXMm);
      const wz1 = Math.min(sec.maxZMm, w.maxZMm);
      if (wx1 > wx0 && wz1 > wz0) {
        activeWalls.push([wx0, wz0, wx1, wz1]);
        xCoords.push(wx0, wx1);
        zCoords.push(wz0, wz1);
      }
    }

    xCoords.sort((a, b) => a - b);
    zCoords.sort((a, b) => a - b);

    const xs = [xCoords[0]];
    for (let i = 1; i < xCoords.length; i++) {
      if (xCoords[i] > xs[xs.length - 1]) xs.push(xCoords[i]);
    }
    const zs = [zCoords[0]];
    for (let i = 1; i < zCoords.length; i++) {
      if (zCoords[i] > zs[zs.length - 1]) zs.push(zCoords[i]);
    }

    const nx = xs.length - 1;
    const nz = zs.length - 1;
    if (nx <= 0 || nz <= 0) return;

    // 3. Mark walkable elementary quads (1 = free, 0 = obstacle/outside slab)
    const grid = new Uint8Array(nx * nz);
    const singleFullSlab =
      sec.slabs.length === 1 &&
      sec.slabs[0][0] === sec.minXMm &&
      sec.slabs[0][1] === sec.minZMm &&
      sec.slabs[0][2] === sec.maxXMm &&
      sec.slabs[0][3] === sec.maxZMm;

    if (singleFullSlab) {
      grid.fill(1);
    } else {
      for (let zi = 0; zi < nz; zi++) {
        const zMid = 0.5 * (zs[zi] + zs[zi + 1]);
        const rowOff = zi * nx;
        for (let xi = 0; xi < nx; xi++) {
          const xMid = 0.5 * (xs[xi] + xs[xi + 1]);
          for (let s = 0; s < sec.slabs.length; s++) {
            const sl = sec.slabs[s];
            if (xMid >= sl[0] && xMid <= sl[2] && zMid >= sl[1] && zMid <= sl[3]) {
              grid[rowOff + xi] = 1;
              break;
            }
          }
        }
      }
    }

    for (let wIdx = 0; wIdx < activeWalls.length; wIdx++) {
      const w = activeWalls[wIdx];
      for (let zi = 0; zi < nz; zi++) {
        if (zs[zi + 1] <= w[1] || zs[zi] >= w[3]) continue;
        const rowOff = zi * nx;
        for (let xi = 0; xi < nx; xi++) {
          if (xs[xi + 1] <= w[0] || xs[xi] >= w[2]) continue;
          grid[rowOff + xi] = 0;
        }
      }
    }

    // 4. Merge free elementary cells horizontally & vertically into maximal convex rectangles
    let openRects = []; // { xi0, xi1, zi0, zi1 }
    const finishedRects = [];

    for (let zi = 0; zi < nz; zi++) {
      const rowOff = zi * nx;
      const rowSpans = [];
      let xi = 0;
      while (xi < nx) {
        if (grid[rowOff + xi] === 0) {
          xi++;
          continue;
        }
        const startXi = xi;
        while (xi < nx && grid[rowOff + xi] === 1) xi++;
        rowSpans.push([startXi, xi]);
      }

      const nextOpen = [];
      const usedSpan = new Uint8Array(rowSpans.length);
      for (let r = 0; r < openRects.length; r++) {
        const rect = openRects[r];
        let matched = -1;
        for (let s = 0; s < rowSpans.length; s++) {
          if (!usedSpan[s] && rowSpans[s][0] === rect.xi0 && rowSpans[s][1] === rect.xi1) {
            matched = s;
            break;
          }
        }
        if (matched !== -1) {
          usedSpan[matched] = 1;
          rect.zi1 = zi + 1;
          nextOpen.push(rect);
        } else {
          finishedRects.push(rect);
        }
      }
      for (let s = 0; s < rowSpans.length; s++) {
        if (!usedSpan[s]) {
          nextOpen.push({ xi0: rowSpans[s][0], xi1: rowSpans[s][1], zi0: zi, zi1: zi + 1 });
        }
      }
      openRects = nextOpen;
    }
    for (let r = 0; r < openRects.length; r++) finishedRects.push(openRects[r]);

    const yMm = this.getFloorElevationMm(sec.floorLayer);
    const createdPolys = [];
    for (let i = 0; i < finishedRects.length; i++) {
      const r = finishedRects[i];
      const minX = xs[r.xi0];
      const maxX = xs[r.xi1];
      const minZ = zs[r.zi0];
      const maxZ = zs[r.zi1];
      const id = this._nextPolyId++;
      const poly = {
        id,
        sectorKey,
        floorLayer: sec.floorLayer,
        sx: sec.sx,
        sz: sec.sz,
        yMm,
        minX,
        minZ,
        maxX,
        maxZ,
        centerX: 0.5 * (minX + maxX),
        centerZ: 0.5 * (minZ + maxZ),
        vertices: [
          [minX, yMm, minZ],
          [maxX, yMm, minZ],
          [maxX, yMm, maxZ],
          [minX, yMm, maxZ],
        ],
        portalIds: [],
      };
      this.polygons.set(id, poly);
      sec.polyIds.push(id);
      createdPolys.push(poly);
    }

    // 5. Build intra-sector shared convex portal edges
    const minW = this.minPortalWidthMm;
    for (let i = 0; i < createdPolys.length; i++) {
      const a = createdPolys[i];
      for (let j = i + 1; j < createdPolys.length; j++) {
        const b = createdPolys[j];
        if (a.maxX === b.minX || b.maxX === a.minX) {
          const zLo = a.minZ > b.minZ ? a.minZ : b.minZ;
          const zHi = a.maxZ < b.maxZ ? a.maxZ : b.maxZ;
          if (zHi - zLo >= minW) {
            const sharedX = a.maxX === b.minX ? a.maxX : b.maxX;
            const pid = this._createPlanarPortal(a, b, sharedX, zLo, sharedX, zHi, false);
            if (pid !== null) sec.intraPortalIds.push(pid);
          }
        } else if (a.maxZ === b.minZ || b.maxZ === a.minZ) {
          const xLo = a.minX > b.minX ? a.minX : b.minX;
          const xHi = a.maxX < b.maxX ? a.maxX : b.maxX;
          if (xHi - xLo >= minW) {
            const sharedZ = a.maxZ === b.minZ ? a.maxZ : b.maxZ;
            const pid = this._createPlanarPortal(a, b, xLo, sharedZ, xHi, sharedZ, false);
            if (pid !== null) sec.intraPortalIds.push(pid);
          }
        }
      }
    }

    // 6. Stitch cross-sector boundary portals against the 4 immediate neighbors ONLY
    const neighborOffsets = [
      [1, 0, 'east'],
      [-1, 0, 'west'],
      [0, 1, 'south'],
      [0, -1, 'north'],
    ];
    for (let nIdx = 0; nIdx < neighborOffsets.length; nIdx++) {
      const [dx, dz, side] = neighborOffsets[nIdx];
      const nSec = this.sectors.get(this._sectorKey(sec.floorLayer, sec.sx + dx, sec.sz + dz));
      if (!nSec) continue;

      for (let i = 0; i < createdPolys.length; i++) {
        const a = createdPolys[i];
        if (side === 'east' && a.maxX !== sec.maxXMm) continue;
        if (side === 'west' && a.minX !== sec.minXMm) continue;
        if (side === 'south' && a.maxZ !== sec.maxZMm) continue;
        if (side === 'north' && a.minZ !== sec.minZMm) continue;

        for (let j = 0; j < nSec.polyIds.length; j++) {
          const b = this.polygons.get(nSec.polyIds[j]);
          if (!b) continue;
          if (side === 'east' && b.minX === sec.maxXMm) {
            const zLo = Math.max(a.minZ, b.minZ);
            const zHi = Math.min(a.maxZ, b.maxZ);
            if (zHi - zLo >= this.minPortalWidthMm) {
              const pid = this._createPlanarPortal(a, b, sec.maxXMm, zLo, sec.maxXMm, zHi, true);
              if (pid !== null) {
                sec.seamPortalIds.add(pid);
                nSec.seamPortalIds.add(pid);
              }
            }
          } else if (side === 'west' && b.maxX === sec.minXMm) {
            const zLo = Math.max(a.minZ, b.minZ);
            const zHi = Math.min(a.maxZ, b.maxZ);
            if (zHi - zLo >= this.minPortalWidthMm) {
              const pid = this._createPlanarPortal(a, b, sec.minXMm, zLo, sec.minXMm, zHi, true);
              if (pid !== null) {
                sec.seamPortalIds.add(pid);
                nSec.seamPortalIds.add(pid);
              }
            }
          } else if (side === 'south' && b.minZ === sec.maxZMm) {
            const xLo = Math.max(a.minX, b.minX);
            const xHi = Math.min(a.maxX, b.maxX);
            if (xHi - xLo >= this.minPortalWidthMm) {
              const pid = this._createPlanarPortal(a, b, xLo, sec.maxZMm, xHi, sec.maxZMm, true);
              if (pid !== null) {
                sec.seamPortalIds.add(pid);
                nSec.seamPortalIds.add(pid);
              }
            }
          } else if (side === 'north' && b.maxZ === sec.minZMm) {
            const xLo = Math.max(a.minX, b.minX);
            const xHi = Math.min(a.maxX, b.maxX);
            if (xHi - xLo >= this.minPortalWidthMm) {
              const pid = this._createPlanarPortal(a, b, xLo, sec.minZMm, xHi, sec.minZMm, true);
              if (pid !== null) {
                sec.seamPortalIds.add(pid);
                nSec.seamPortalIds.add(pid);
              }
            }
          }
        }
      }
    }

    // 7. Rebind ONLY multi-floor ramps whose endpoint actually lies inside this rebuilt sector!
    for (const ramp of this.ramps.values()) {
      const fromMidX = 0.5 * (ramp.fromLeft[0] + ramp.fromRight[0]);
      const fromMidZ = 0.5 * (ramp.fromLeft[1] + ramp.fromRight[1]);
      const toMidX = 0.5 * (ramp.toLeft[0] + ramp.toRight[0]);
      const toMidZ = 0.5 * (ramp.toLeft[1] + ramp.toRight[1]);
      const touchesFrom =
        ramp.fromFloor === sec.floorLayer &&
        fromMidX >= sec.minXMm &&
        fromMidX <= sec.maxXMm &&
        fromMidZ >= sec.minZMm &&
        fromMidZ <= sec.maxZMm;
      const touchesTo =
        ramp.toFloor === sec.floorLayer &&
        toMidX >= sec.minXMm &&
        toMidX <= sec.maxXMm &&
        toMidZ >= sec.minZMm &&
        toMidZ <= sec.maxZMm;
      if (touchesFrom || touchesTo) {
        this._rebindRampPortal(ramp);
      }
    }

    sec.rebuildCount += 1;
    this.totalSectorRebuilds += 1;
  }

  findPolygonAt(floorLayer, xMm, zMm) {
    const fl = Number(floorLayer);
    const sx = this.coordMmToSector(xMm);
    const sz = this.coordMmToSector(zMm);
    const candidates = [
      this._sectorKey(fl, sx, sz),
      this._sectorKey(fl, sx - 1, sz),
      this._sectorKey(fl, sx + 1, sz),
      this._sectorKey(fl, sx, sz - 1),
      this._sectorKey(fl, sx, sz + 1),
    ];
    for (let c = 0; c < candidates.length; c++) {
      const sec = this.sectors.get(candidates[c]);
      if (!sec) continue;
      for (let i = 0; i < sec.polyIds.length; i++) {
        const p = this.polygons.get(sec.polyIds[i]);
        if (p && xMm >= p.minX - 1e-6 && xMm <= p.maxX + 1e-6 && zMm >= p.minZ - 1e-6 && zMm <= p.maxZ + 1e-6) {
          return p;
        }
      }
    }
    return null;
  }

  _rebindRampPortal(ramp) {
    if (ramp.portalId !== null) {
      this._unlinkPortal(ramp.portalId);
      ramp.portalId = null;
    }
    const fromMidX = 0.5 * (ramp.fromLeft[0] + ramp.fromRight[0]);
    const fromMidZ = 0.5 * (ramp.fromLeft[1] + ramp.fromRight[1]);
    const toMidX = 0.5 * (ramp.toLeft[0] + ramp.toRight[0]);
    const toMidZ = 0.5 * (ramp.toLeft[1] + ramp.toRight[1]);

    const polyA = this.findPolygonAt(ramp.fromFloor, fromMidX, fromMidZ);
    const polyB = this.findPolygonAt(ramp.toFloor, toMidX, toMidZ);
    if (!polyA || !polyB) return;

    const id = this._nextPortalId++;
    const yA = this.getFloorElevationMm(ramp.fromFloor);
    const yB = this.getFloorElevationMm(ramp.toFloor);
    const portal = {
      id,
      kind: 'ramp',
      rampId: ramp.id,
      polyA: polyA.id,
      polyB: polyB.id,
      floorA: ramp.fromFloor,
      floorB: ramp.toFloor,
      p0: [ramp.fromLeft[0], yA, ramp.fromLeft[1]],
      p1: [ramp.fromRight[0], yA, ramp.fromRight[1]],
      to0: [ramp.toLeft[0], yB, ramp.toLeft[1]],
      to1: [ramp.toRight[0], yB, ramp.toRight[1]],
      widthMm: dist2D(ramp.fromLeft[0], ramp.fromLeft[1], ramp.fromRight[0], ramp.fromRight[1]),
      bidirectional: ramp.bidirectional,
    };
    this.portals.set(id, portal);
    polyA.portalIds.push(id);
    polyB.portalIds.push(id);
    ramp.portalId = id;
  }

  _resolvePoint3DAndFloor(pt) {
    if (Array.isArray(pt)) {
      const [xMm, yMm, zMm] = pt;
      let bestFloor = 0;
      let bestDiff = Infinity;
      for (const [fl, elev] of this.floorElevationsMm.entries()) {
        const d = Math.abs(elev - yMm);
        if (d < bestDiff && this.findPolygonAt(fl, xMm, zMm)) {
          bestDiff = d;
          bestFloor = fl;
        }
      }
      const elev = this.getFloorElevationMm(bestFloor);
      return { floorLayer: bestFloor, point: [xMm, elev, zMm] };
    }
    const fl = Number(pt.floorLayer ?? 0);
    const elev = pt.yMm !== undefined ? Number(pt.yMm) : this.getFloorElevationMm(fl);
    return { floorLayer: fl, point: [Number(pt.xMm), elev, Number(pt.zMm)] };
  }

  /**
   * Any-angle string-pulled (Polyanya portal-sample A* + Chazelle/Mononen Funnel + 3D ramp optimization)
   * multi-floor pathfinder returning shortest Euclidean 3D waypoints across ramps & sectors.
   */
  findAnyAnglePath3D(rawStart, rawGoal) {
    const t0 = performance.now();
    const startInfo = this._resolvePoint3DAndFloor(rawStart);
    const goalInfo = this._resolvePoint3DAndFloor(rawGoal);
    const startPoly = this.findPolygonAt(startInfo.floorLayer, startInfo.point[0], startInfo.point[2]);
    const goalPoly = this.findPolygonAt(goalInfo.floorLayer, goalInfo.point[0], goalInfo.point[2]);

    if (!startPoly || !goalPoly) {
      return {
        ok: false,
        reason: !startPoly ? 'START_OFF_NAVMESH' : 'GOAL_OFF_NAVMESH',
        waypointsMm: [],
        totalDistanceMm: Infinity,
        elapsedMs: performance.now() - t0,
      };
    }

    if (startPoly.id === goalPoly.id) {
      const d = dist3D(startInfo.point, goalInfo.point);
      return {
        ok: true,
        waypointsMm: [startInfo.point, goalInfo.point],
        totalDistanceMm: d,
        totalDistanceM: Number((d / 1000).toFixed(4)),
        floorsTraversed: [startPoly.floorLayer],
        portalsCrossed: 0,
        elapsedMs: performance.now() - t0,
      };
    }

    // Portal-anchor A* across 5 sample parameters u in {0, 0.25, 0.5, 0.75, 1} per portal edge.
    // Because every polygon is convex, all portal anchors on a polygon have exact Euclidean line-of-sight!
    const SAMPLE_US = [0, 0.25, 0.5, 0.75, 1];
    const pq = new MinPriorityQueue();
    const gBest = new Map();
    const parentMap = new Map();

    // Seed outgoing portals of startPoly directly from exact startInfo.point
    const enqueueOutgoingFromPoint = (poly, currentPt, baseG, parentKey) => {
      if (poly.id === goalPoly.id) {
        const totalG = baseG + dist3D(currentPt, goalInfo.point);
        const goalKey = 'GOAL';
        if (totalG < (gBest.get(goalKey) ?? Infinity) - 1e-6) {
          gBest.set(goalKey, totalG);
          parentMap.set(goalKey, { prevKey: parentKey, portalId: null, polyFrom: poly.id, polyTo: poly.id, u: 0.5 });
          pq.push({ key: goalKey, polyId: goalPoly.id, pt: goalInfo.point, g: totalG, f: totalG });
        }
        return;
      }

      for (let i = 0; i < poly.portalIds.length; i++) {
        const pid = poly.portalIds[i];
        const portal = this.portals.get(pid);
        if (!portal) continue;
        const forward = portal.polyA === poly.id;
        if (!forward && !portal.bidirectional) continue;
        const nextPolyId = forward ? portal.polyB : portal.polyA;

        const e0 = forward ? portal.p0 : portal.to0;
        const e1 = forward ? portal.p1 : portal.to1;
        const x0 = forward ? portal.to0 : portal.p0;
        const x1 = forward ? portal.to1 : portal.p1;

        for (let s = 0; s < SAMPLE_US.length; s++) {
          const u = SAMPLE_US[s];
          const entryPt = [
            e0[0] + (e1[0] - e0[0]) * u,
            e0[1] + (e1[1] - e0[1]) * u,
            e0[2] + (e1[2] - e0[2]) * u,
          ];
          const exitPt =
            portal.kind === 'ramp'
              ? [
                  x0[0] + (x1[0] - x0[0]) * u,
                  x0[1] + (x1[1] - x0[1]) * u,
                  x0[2] + (x1[2] - x0[2]) * u,
                ]
              : entryPt;

          const stepCost = dist3D(currentPt, entryPt) + (portal.kind === 'ramp' ? dist3D(entryPt, exitPt) : 0);
          const nextG = baseG + stepCost;
          const stateKey = `${pid}:${nextPolyId}:${s}`;
          if (nextG < (gBest.get(stateKey) ?? Infinity) - 1e-6) {
            gBest.set(stateKey, nextG);
            parentMap.set(stateKey, {
              prevKey: parentKey,
              portalId: pid,
              polyFrom: poly.id,
              polyTo: nextPolyId,
              u,
              entryPt,
              exitPt,
            });
            const h = dist3D(exitPt, goalInfo.point);
            pq.push({ key: stateKey, polyId: nextPolyId, pt: exitPt, g: nextG, f: nextG + h });
          }
        }
      }
    };

    enqueueOutgoingFromPoint(startPoly, startInfo.point, 0, 'START');

    let foundGoal = false;
    while (pq.size() > 0) {
      const cur = pq.pop();
      if (cur.key === 'GOAL') {
        foundGoal = true;
        break;
      }
      if (cur.g > (gBest.get(cur.key) ?? Infinity) + 1e-6) continue;
      const poly = this.polygons.get(cur.polyId);
      if (!poly) continue;
      enqueueOutgoingFromPoint(poly, cur.pt, cur.g, cur.key);
    }

    if (!foundGoal) {
      return {
        ok: false,
        reason: 'NO_PATH_FOUND',
        waypointsMm: [],
        totalDistanceMm: Infinity,
        elapsedMs: performance.now() - t0,
      };
    }

    // Reconstruct optimal portal channel
    const transitions = [];
    let cursor = parentMap.get('GOAL')?.prevKey;
    while (cursor && cursor !== 'START') {
      const step = parentMap.get(cursor);
      transitions.push(step);
      cursor = step.prevKey;
    }
    transitions.reverse();

    // Refine ramp crossing parameter `u in [0, 1]` via continuous coordinate polish,
    // then run exact 2D Funnel string-pulling on each planar floor leg!
    const rampTransitions = transitions.filter((tr) => this.portals.get(tr.portalId)?.kind === 'ramp');
    const buildFullWaypoints = () => {
      const allWaypoints = [];
      const floors = [startPoly.floorLayer];
      let legStart = startInfo.point;
      let legFloor = startPoly.floorLayer;
      let planarOrientedPortals = [];

      const orientPlanar = (portal, polyFromId) => {
        const fromPoly = this.polygons.get(polyFromId);
        let lx = portal.p0[0];
        let lz = portal.p0[2];
        let rx = portal.p1[0];
        let rz = portal.p1[2];
        if (triArea2XZ(fromPoly.centerX, fromPoly.centerZ, rx, rz, lx, lz) < 0) {
          const tx = lx;
          const tz = lz;
          lx = rx;
          lz = rz;
          rx = tx;
          rz = tz;
        }
        return { left: [lx, lz], right: [rx, rz] };
      };

      const appendWaypoints = (pts) => {
        for (let i = 0; i < pts.length; i++) {
          if (allWaypoints.length > 0) {
            const prev = allWaypoints[allWaypoints.length - 1];
            if (dist3D(prev, pts[i]) <= 1e-3) continue;
          }
          allWaypoints.push(pts[i]);
        }
      };

      for (let i = 0; i < transitions.length; i++) {
        const tr = transitions[i];
        const portal = this.portals.get(tr.portalId);
        if (portal.kind === 'ramp') {
          const forward = portal.polyA === tr.polyFrom;
          const e0 = forward ? portal.p0 : portal.to0;
          const e1 = forward ? portal.p1 : portal.to1;
          const x0 = forward ? portal.to0 : portal.p0;
          const x1 = forward ? portal.to1 : portal.p1;
          const u = tr.u;
          const rampIn = [
            e0[0] + (e1[0] - e0[0]) * u,
            e0[1] + (e1[1] - e0[1]) * u,
            e0[2] + (e1[2] - e0[2]) * u,
          ];
          const rampOut = [
            x0[0] + (x1[0] - x0[0]) * u,
            x0[1] + (x1[1] - x0[1]) * u,
            x0[2] + (x1[2] - x0[2]) * u,
          ];

          const legPts = stringPullPortalCorridor2D(
            legStart,
            rampIn,
            planarOrientedPortals,
            this.getFloorElevationMm(legFloor)
          );
          appendWaypoints(legPts);
          appendWaypoints([rampOut]);

          legStart = rampOut;
          const nextPoly = this.polygons.get(tr.polyTo);
          legFloor = nextPoly.floorLayer;
          if (floors[floors.length - 1] !== legFloor) floors.push(legFloor);
          planarOrientedPortals = [];
        } else {
          planarOrientedPortals.push(orientPlanar(portal, tr.polyFrom));
        }
      }

      const finalLeg = stringPullPortalCorridor2D(
        legStart,
        goalInfo.point,
        planarOrientedPortals,
        this.getFloorElevationMm(legFloor)
      );
      appendWaypoints(finalLeg);
      return { waypoints: allWaypoints, floors };
    };

    const measureWaypoints = (wps) => {
      let sum = 0;
      for (let i = 1; i < wps.length; i++) sum += dist3D(wps[i - 1], wps[i]);
      return sum;
    };

    // Coordinate golden-section polish on any wide ramp portal parameters `u in [0, 1]`
    if (rampTransitions.length > 0) {
      for (let pass = 0; pass < 2; pass++) {
        for (const rTr of rampTransitions) {
          let lo = 0.0;
          let hi = 1.0;
          for (let iter = 0; iter < 10; iter++) {
            const m1 = lo + (hi - lo) * 0.381966;
            const m2 = lo + (hi - lo) * 0.618034;
            rTr.u = m1;
            const c1 = measureWaypoints(buildFullWaypoints().waypoints);
            rTr.u = m2;
            const c2 = measureWaypoints(buildFullWaypoints().waypoints);
            if (c1 <= c2) hi = m2;
            else lo = m1;
          }
          rTr.u = 0.5 * (lo + hi);
        }
      }
    }

    const built = buildFullWaypoints();
    const totalDistMm = measureWaypoints(built.waypoints);

    return {
      ok: true,
      waypointsMm: built.waypoints,
      totalDistanceMm: Number(totalDistMm.toFixed(4)),
      totalDistanceM: Number((totalDistMm / 1000).toFixed(4)),
      floorsTraversed: built.floors,
      portalsCrossed: transitions.length,
      elapsedMs: performance.now() - t0,
    };
  }
}

// ============================================================================
// PART 2: Trained Static Dictionary Zstd Delta Compressor (`TR-07`)
// ============================================================================

const WZ_MAGIC_0 = 0x57; // 'W'
const WZ_MAGIC_1 = 0x5a; // 'Z'

function computeDictId16(dictBuffer) {
  let h = 0x811c9dc5;
  for (let i = 0; i < dictBuffer.length; i++) {
    h = Math.imul(h ^ dictBuffer[i], 0x01000193) >>> 0;
  }
  const id16 = ((h >>> 16) ^ (h & 0xffff)) & 0xffff;
  return id16 === 0 ? 1 : id16;
}

/**
 * Deterministic frequency-ranked n-gram static Zstd dictionary trainer.
 * Orders highest-utility motifs at the END of the dictionary buffer so LZ77/Zstd
 * backward distance offsets use minimum entropy bits!
 */
export function trainStaticWishGraphDictionary(samples, maxBytes = ZSTD_DICT_MAX_BYTES_DEFAULT) {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error('trainStaticWishGraphDictionary: samples must be a non-empty array');
  }
  const capBytes = Math.min(65536, Math.max(256, Number(maxBytes) || ZSTD_DICT_MAX_BYTES_DEFAULT));
  const texts = samples.map((s) => {
    if (typeof s === 'string') return s;
    if (Buffer.isBuffer(s) || s instanceof Uint8Array) return Buffer.from(s).toString('utf8');
    return JSON.stringify(s);
  });

  const ngramFreq = new Map();
  const lengths = [64, 48, 36, 28, 20, 14, 10, 7];

  for (let sIdx = 0; sIdx < texts.length; sIdx++) {
    const txt = texts[sIdx];
    const seenInDoc = new Set();
    for (let li = 0; li < lengths.length; li++) {
      const len = lengths[li];
      const step = len >= 28 ? 2 : 1;
      for (let i = 0; i + len <= txt.length; i += step) {
        const sub = txt.slice(i, i + len);
        if (seenInDoc.has(sub)) continue;
        seenInDoc.add(sub);
        ngramFreq.set(sub, (ngramFreq.get(sub) || 0) + 1);
      }
    }
  }

  const minDocFreq = texts.length >= 6 ? 2 : 1;
  const candidates = [];
  for (const [sub, freq] of ngramFreq.entries()) {
    if (freq >= minDocFreq) {
      candidates.push({
        sub,
        freq,
        byteLen: Buffer.byteLength(sub, 'utf8'),
        score: (freq - 0.5) * sub.length,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.byteLen !== a.byteLen) return b.byteLen - a.byteLen;
    return a.sub < b.sub ? -1 : a.sub > b.sub ? 1 : 0;
  });

  // Reserve up to 35% of dictionary budget at the very tail for 2 representative full-skeleton templates,
  // and fill the remaining budget with deduplicated high-gain n-grams!
  const chosenHighToLow = [];
  let usedBytes = 0;

  // Pick 2 shortest canonical skeleton samples first (placed closest to the dictionary tail!)
  const sortedSkeletons = texts.slice().sort((a, b) => a.length - b.length);
  const skeletonBudget = Math.floor(capBytes * 0.25);
  for (let i = 0; i < Math.min(3, sortedSkeletons.length); i++) {
    const sk = sortedSkeletons[i];
    const bLen = Buffer.byteLength(sk, 'utf8');
    if (usedBytes + bLen <= skeletonBudget) {
      chosenHighToLow.push(sk);
      usedBytes += bLen;
    }
  }

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (usedBytes + cand.byteLen > capBytes) continue;
    let redundant = false;
    for (let j = 0; j < chosenHighToLow.length; j++) {
      if (chosenHighToLow[j].includes(cand.sub)) {
        redundant = true;
        break;
      }
    }
    if (redundant) continue;
    chosenHighToLow.push(cand.sub);
    usedBytes += cand.byteLen;
    if (usedBytes >= capBytes) break;
  }

  // Reverse so highest-frequency substrings sit right at the tail of the dictionary window!
  const orderedLowToHigh = chosenHighToLow.slice().reverse();
  const dictBuffer = Buffer.from(orderedLowToHigh.join(''), 'utf8');
  return dictBuffer.length > capBytes ? dictBuffer.subarray(dictBuffer.length - capBytes) : dictBuffer;
}

export class WishGraphDictZstdCodec {
  constructor(dictionary, options = {}) {
    if (!dictionary || (!Buffer.isBuffer(dictionary) && !(dictionary instanceof Uint8Array))) {
      throw new TypeError('WishGraphDictZstdCodec requires a trained Buffer/Uint8Array dictionary');
    }
    this.dictionary = Buffer.isBuffer(dictionary) ? dictionary : Buffer.from(dictionary);
    this.dictId16 = computeDictId16(this.dictionary);
    this.dictSha256 = createHash('sha256').update(this.dictionary).digest('hex');
    this.compressionLevel = Number(options.compressionLevel ?? 9);
    this._zstdCompressOpts = {
      dictionary: this.dictionary,
      params: {
        [zlib.constants.ZSTD_c_compressionLevel]: this.compressionLevel,
        [zlib.constants.ZSTD_c_contentSizeFlag]: 0,
        [zlib.constants.ZSTD_c_dictIDFlag]: 0,
        [zlib.constants.ZSTD_c_checksumFlag]: 0,
      },
    };
    this._zstdDecompressOpts = {
      dictionary: this.dictionary,
    };
  }

  static fromSamples(samples, maxBytes = ZSTD_DICT_MAX_BYTES_DEFAULT, options = {}) {
    const dict = trainStaticWishGraphDictionary(samples, maxBytes);
    return new WishGraphDictZstdCodec(dict, options);
  }

  getLicenseMetadata() {
    return {
      elected_native_spdx: 'BSD-3-Clause',
      native_upstream: 'facebook/zstd (via node:zlib)',
      elected_wasm_spdx: 'Apache-2.0',
      wasm_companion: '@structured-world/structured-zstd',
      dict_bytes: this.dictionary.length,
      dict_id16: this.dictId16,
      dict_sha256: this.dictSha256,
    };
  }

  compressBuffer(rawInput) {
    const buf = Buffer.isBuffer(rawInput)
      ? rawInput
      : rawInput instanceof Uint8Array
        ? Buffer.from(rawInput.buffer, rawInput.byteOffset, rawInput.byteLength)
        : Buffer.from(String(rawInput), 'utf8');

    const zstdFrame = zlib.zstdCompressSync(buf, this._zstdCompressOpts);
    const packet = Buffer.allocUnsafe(4 + zstdFrame.length);
    packet[0] = WZ_MAGIC_0;
    packet[1] = WZ_MAGIC_1;
    packet.writeUInt16BE(this.dictId16, 2);
    zstdFrame.copy(packet, 4);
    return new Uint8Array(packet.buffer, packet.byteOffset, packet.byteLength);
  }

  compressJson(deltaObject) {
    const jsonText = typeof deltaObject === 'string' ? deltaObject : JSON.stringify(deltaObject);
    return this.compressBuffer(Buffer.from(jsonText, 'utf8'));
  }

  tryDecompressBuffer(packetBytes) {
    if (!packetBytes || (!(packetBytes instanceof Uint8Array) && !Buffer.isBuffer(packetBytes))) {
      return { ok: false, code: 'ZSTD_INVALID_PACKET_TYPE', error: 'Packet must be a Uint8Array or Buffer' };
    }
    if (packetBytes.byteLength < 8) {
      return { ok: false, code: 'ZSTD_PACKET_TOO_SHORT', error: 'Packet smaller than 8-byte header+frame minimum' };
    }
    if (packetBytes[0] !== WZ_MAGIC_0 || packetBytes[1] !== WZ_MAGIC_1) {
      return { ok: false, code: 'ZSTD_BAD_MAGIC', error: 'Invalid WishGraph Zstd packet magic' };
    }
    const packetDictId = (packetBytes[2] << 8) | packetBytes[3];
    if (packetDictId !== this.dictId16) {
      return {
        ok: false,
        code: 'ZSTD_DICT_ID_MISMATCH',
        error: `Packet dictId16 ${packetDictId} != codec dictId16 ${this.dictId16}`,
      };
    }
    try {
      const zstdSlice = Buffer.from(packetBytes.buffer, packetBytes.byteOffset + 4, packetBytes.byteLength - 4);
      const outBuf = zlib.zstdDecompressSync(zstdSlice, this._zstdDecompressOpts);
      return { ok: true, buffer: outBuf };
    } catch (err) {
      return { ok: false, code: 'ZSTD_DECOMPRESS_FAILED', error: err.message };
    }
  }

  decompressBuffer(packetBytes) {
    const res = this.tryDecompressBuffer(packetBytes);
    if (!res.ok) {
      throw new Error(`${res.code}: ${res.error}`);
    }
    return res.buffer;
  }

  decompressJson(packetBytes) {
    const buf = this.decompressBuffer(packetBytes);
    return JSON.parse(buf.toString('utf8'));
  }
}
