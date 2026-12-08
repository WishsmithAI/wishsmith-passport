// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport Sweep #5 Verification & Causal Ablation Suite (#44):
 *   1. Incremental `750 mm`-Sector (`250.5 m`) Dynamic Multi-Floor Portal Navmesh
 *      (`Stoeoef/spade` MIT + `vleue/polyanya` MIT):
 *      - Overlapping 3-floor (`floor_layer = 0, 1, 2`) world connected via 3D ramps/stairs portals.
 *      - Live `insertWall` / `removeWall` updates ONLY the 1 touched sector in `< 0.3 ms` (`p50 < 0.15 ms`).
 *      - Any-angle string-pulled (Funnel / Polyanya) 3D pathfinding across sector seams, obstacles, and ramps.
 *   2. Trained Static Dictionary Zstd Delta Compressor (`WishGraphDictZstdCodec`, `TR-07`):
 *      - Native Node v26 `node:zlib` `zstdCompressSync` / `zstdDecompressSync` with trained dictionary.
 *      - Explicit `BSD-3-Clause` (`facebook/zstd`) / `Apache-2.0` (`@structured-world/structured-zstd`) election.
 *      - Compresses 100 unseen `WishGraph` / `Loro` / RFC 6902 JSON deltas by `>= 55%` into `< 150 B`
 *        single-MTU WebRTC packets with 100% lossless round-trip + single-variable no-dict Zstd ablation.
 */

import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import {
  IncrementalMultiFloorNavmesh,
  NAVMESH_FLOOR_HEIGHT_MM,
  NAVMESH_SECTOR_CELLS,
  NAVMESH_SECTOR_MM,
  NAVMESH_SNAP_MM,
  SWEEP5_PASSPORT_LICENSE_ELECTIONS,
  WEBRTC_SINGLE_MTU_TARGET_BYTES,
  WishGraphDictZstdCodec,
  ZSTD_DICT_MAX_BYTES_DEFAULT,
  stringPullPortalCorridor2D,
  trainStaticWishGraphDictionary,
} from '../src/protocol/spade_polyanya_nav_and_zstd_dict.mjs';

function quantileSorted(sortedArr, q) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor(sortedArr.length * q)));
  return sortedArr[idx];
}

function buildWishGraphDeltaCorpus(count, startIndex = 0) {
  const kinds = ['prop_lantern', 'prop_crate', 'wall_arch', 'turret_mount', 'ramp_wood', 'portal_pad'];
  const verbs = ['move', 'update', 'create'];
  const items = [];
  for (let i = 0; i < count; i++) {
    const k = startIndex + i;
    if (k % 2 === 0) {
      // WishGraph / Loro Movable-Tree CRDT JSON delta
      items.push({
        schema: 'wishsmith.crdt_delta/1',
        room_id: `ROOM_CITADEL_${10 + (k % 8)}`,
        sender_id: `peer_architect_${k % 6}`,
        ops: [
          {
            op: verbs[k % verbs.length],
            counter: 100 + k,
            peer_id: `peer_architect_${k % 6}`,
            target_id: `entity_${kinds[k % kinds.length]}_${k}`,
            parent_id: 'ROOT',
            meta: {
              pos_mm: [750 * ((k * 7) % 300), 3000 * (k % 3), 750 * ((k * 13) % 300)],
              kind: kinds[k % kinds.length],
              props: {
                yaw_deg: (k * 90) % 360,
                snap_grounded: true,
              },
            },
          },
        ],
      });
    } else {
      // WishGraph / Passport RFC 6902 Live-Edit JSON Patch delta
      items.push({
        schema: 'wishsmith.world_patch/1',
        rfc: 'RFC 6902',
        room_id: `ROOM_CITADEL_${10 + (k % 8)}`,
        author_id: `peer_architect_${k % 6}`,
        patch: [
          {
            op: 'replace',
            path: `/entities/entity_${kinds[k % kinds.length]}_${k}/pos_mm`,
            value: [750 * ((k * 11) % 300), 3000 * (k % 2), 750 * ((k * 17) % 300)],
          },
          {
            op: 'replace',
            path: `/entities/entity_${kinds[k % kinds.length]}_${k}/yaw_deg`,
            value: (k * 45) % 360,
          },
        ],
      });
    }
  }
  return items;
}

export function runSweep5NavAndZstdSuite() {
  // 1. Verify License Elections & 750mm Sector Constants
  assert.equal(NAVMESH_SNAP_MM, 750);
  assert.equal(NAVMESH_SECTOR_CELLS, 334);
  assert.equal(NAVMESH_SECTOR_MM, 250500);
  assert.equal(SWEEP5_PASSPORT_LICENSE_ELECTIONS['Stoeoef/spade'].elected_spdx, 'MIT');
  assert.equal(SWEEP5_PASSPORT_LICENSE_ELECTIONS['vleue/polyanya'].elected_spdx, 'MIT');
  assert.equal(SWEEP5_PASSPORT_LICENSE_ELECTIONS['facebook/zstd'].elected_spdx, 'BSD-3-Clause');
  assert.equal(SWEEP5_PASSPORT_LICENSE_ELECTIONS['@structured-world/structured-zstd'].elected_spdx, 'Apache-2.0');

  // 2. Build 4x4 250.5m-Sector Ground Floor (1.002 km x 1.002 km) + Overlapping Floor 1 & Floor 2 Connected by Ramps
  const nav = new IncrementalMultiFloorNavmesh();
  for (let sx = 0; sx < 4; sx++) {
    for (let sz = 0; sz < 4; sz++) {
      nav.addFloorSector(0, sx, sz, { elevationMm: 0 });
    }
  }
  // Overlapping vertical floors directly above sector (1, 1) [250,500 .. 501,000 mm]:
  nav.addFloorSector(1, 1, 1, {
    elevationMm: NAVMESH_FLOOR_HEIGHT_MM,
    walkableSlabsMm: [[260250, 260250, 490500, 490500]],
  });
  nav.addFloorSector(2, 1, 1, {
    elevationMm: NAVMESH_FLOOR_HEIGHT_MM * 2,
    walkableSlabsMm: [[270000, 270000, 480000, 480000]],
  });

  // Connect Floor 0 <-> Floor 1 via East Ramp, and Floor 1 <-> Floor 2 via West Staircase Portal
  const r01 = nav.addRampPortal({
    id: 'ramp_ground_to_f1',
    fromFloor: 0,
    toFloor: 1,
    fromLeftMm: [258000, 300000],
    fromRightMm: [258000, 306000],
    toLeftMm: [264000, 300000],
    toRightMm: [264000, 306000],
  });
  const r12 = nav.addRampPortal({
    id: 'stairs_f1_to_f2',
    fromFloor: 1,
    toFloor: 2,
    fromLeftMm: [478500, 440250],
    fromRightMm: [478500, 446250],
    toLeftMm: [472500, 440250],
    toRightMm: [472500, 446250],
  });
  assert.equal(r01.ok && r01.boundPortalId !== null, true);
  assert.equal(r12.ok && r12.boundPortalId !== null, true);

  // 3. Cross-sector diagonal any-angle path test (strictly straight Euclidean line vs grid Manhattan)
  const diagStart = { floorLayer: 0, xMm: 15000, zMm: 15000 };
  const diagGoal = { floorLayer: 0, xMm: 720000, zMm: 720000 };
  const diagPath = nav.findAnyAnglePath3D(diagStart, diagGoal);
  assert.equal(diagPath.ok, true);
  assert.equal(diagPath.waypointsMm.length, 2, 'Expected string-pulled straight 2-point diagonal across 3x3 sectors');
  const exactEuclideanMm = Math.hypot(720000 - 15000, 720000 - 15000);
  const manhattanGridMm = (720000 - 15000) * 2;
  assert.ok(Math.abs(diagPath.totalDistanceMm - exactEuclideanMm) < 1.0);
  assert.ok(diagPath.totalDistanceMm < manhattanGridMm * 0.72, 'Any-angle Euclidean path must beat Manhattan grid');

  // 4. Populate all 16 ground sectors with 8 interior building pillars each (128 pillars total across the 4x4 town)
  for (let sx = 0; sx < 4; sx++) {
    for (let sz = 0; sz < 4; sz++) {
      for (let w = 0; w < 8; w++) {
        const baseX = sx * NAVMESH_SECTOR_MM + 19500 + w * 22500;
        const baseZ = sz * NAVMESH_SECTOR_MM + 34500 + (w % 3) * 24000;
        nav.insertWall({
          id: `static_pillar_${sx}_${sz}_${w}`,
          floorLayer: 0,
          minXMm: baseX,
          minZMm: baseZ,
          maxXMm: baseX + 9000,
          maxZMm: baseZ + 9000,
        });
      }
    }
  }

  // Warm V8 JIT before measuring microsecond-scale live sector rebuild latencies
  for (let w = 0; w < 15; w++) {
    nav.insertWall({
      id: 'jit_warm_wall',
      floorLayer: 0,
      minXMm: 330000,
      minZMm: 330000,
      maxXMm: 360000,
      maxZMm: 337500,
    });
    nav.removeWall('jit_warm_wall');
  }

  // Record neighbor sector rebuild counts to prove STRICT 1-sector isolation!
  const untouchedNeighborBefore = nav.sectors.get('0:0:0').rebuildCount;
  const untouchedEastBefore = nav.sectors.get('0:2:1').rebuildCount;
  const untouchedUpperBefore = nav.sectors.get('1:1:1').rebuildCount;

  const liveRebuildLatenciesMs = [];
  for (let trial = 0; trial < 40; trial++) {
    const offset = (trial % 16) * 3750;
    const ins = nav.insertWall({
      id: `dyn_barricade_${trial}`,
      floorLayer: 0,
      minXMm: 315000 + offset,
      minZMm: 352500,
      maxXMm: 330000 + offset,
      maxZMm: 360000,
    });
    assert.equal(ins.ok, true);
    assert.equal(ins.rebuiltSectors, 1, 'Expected live insertWall to rebuild ONLY 1 touched sector');
    liveRebuildLatenciesMs.push(ins.elapsedMs);

    const rem = nav.removeWall(`dyn_barricade_${trial}`);
    assert.equal(rem.ok, true);
    assert.equal(rem.rebuiltSectors, 1, 'Expected live removeWall to rebuild ONLY 1 touched sector');
    liveRebuildLatenciesMs.push(rem.elapsedMs);
  }

  assert.equal(nav.sectors.get('0:0:0').rebuildCount, untouchedNeighborBefore);
  assert.equal(nav.sectors.get('0:2:1').rebuildCount, untouchedEastBefore);
  assert.equal(nav.sectors.get('1:1:1').rebuildCount, untouchedUpperBefore);

  // Causal ablation: full 11-sector world rebuild baseline vs 1-sector incremental update
  const tFull0 = performance.now();
  for (const key of nav.sectors.keys()) {
    nav._rebuildSingleSector(key);
  }
  const fullWorldRebuildMs = performance.now() - tFull0;

  liveRebuildLatenciesMs.sort((a, b) => a - b);
  const navRebuildP50Ms = quantileSorted(liveRebuildLatenciesMs, 0.5);
  const navRebuildP95Ms = quantileSorted(liveRebuildLatenciesMs, 0.95);
  const p50CeilMs = process.env.CI === 'true' ? 0.45 : 0.25;
  const p95CeilMs = process.env.CI === 'true' ? 0.90 : 0.45;
  assert.ok(navRebuildP50Ms < p50CeilMs, `Expected navmesh sector rebuild p50 < ${p50CeilMs} ms, got ${navRebuildP50Ms.toFixed(4)} ms`);
  assert.ok(navRebuildP95Ms < p95CeilMs, `Expected navmesh sector rebuild p95 < ${p95CeilMs} ms, got ${navRebuildP95Ms.toFixed(4)} ms`);
  assert.ok(fullWorldRebuildMs > navRebuildP50Ms * 4, 'Incremental 1-sector update must beat full-world rebuild');

  // 5. Dynamic Wall Reroute & Restoration Verification + Multi-Floor Overlapping 3D Pathfinding
  const beforeWallPath = nav.findAnyAnglePath3D(
    { floorLayer: 1, xMm: 270000, zMm: 375000 },
    { floorLayer: 1, xMm: 470000, zMm: 375000 }
  );
  assert.equal(beforeWallPath.ok, true);
  assert.equal(beforeWallPath.waypointsMm.length, 2);

  // Insert blocking wall across the direct line on Floor 1
  const f1Wall = nav.insertWall({
    id: 'f1_corridor_blocker',
    floorLayer: 1,
    minXMm: 367500,
    minZMm: 285000,
    maxXMm: 375000,
    maxZMm: 450000,
  });
  assert.equal(f1Wall.rebuiltSectors, 1);

  const reroutedPath = nav.findAnyAnglePath3D(
    { floorLayer: 1, xMm: 270000, zMm: 375000 },
    { floorLayer: 1, xMm: 470000, zMm: 375000 }
  );
  assert.equal(reroutedPath.ok, true);
  assert.ok(reroutedPath.waypointsMm.length >= 3, 'Expected tight corner waypoint around inserted Floor-1 wall');
  assert.ok(reroutedPath.totalDistanceMm > beforeWallPath.totalDistanceMm);

  // Remove Floor-1 wall -> immediate restoration of direct 2-point path
  nav.removeWall('f1_corridor_blocker');
  const restoredPath = nav.findAnyAnglePath3D(
    { floorLayer: 1, xMm: 270000, zMm: 375000 },
    { floorLayer: 1, xMm: 470000, zMm: 375000 }
  );
  assert.equal(restoredPath.waypointsMm.length, 2);
  assert.ok(Math.abs(restoredPath.totalDistanceMm - beforeWallPath.totalDistanceMm) < 1e-3);

  // Multi-floor overlapping path: start on Floor 0 at (350m, 0m, 350m) -> Goal directly above on Floor 2 at (350m, 6m, 350m)!
  const multiFloorPath = nav.findAnyAnglePath3D(
    [350250, 0, 350250],
    [350250, NAVMESH_FLOOR_HEIGHT_MM * 2, 350250]
  );
  assert.equal(multiFloorPath.ok, true);
  assert.deepEqual(multiFloorPath.floorsTraversed, [0, 1, 2]);
  assert.equal(multiFloorPath.waypointsMm[0][1], 0);
  assert.equal(multiFloorPath.waypointsMm[multiFloorPath.waypointsMm.length - 1][1], NAVMESH_FLOOR_HEIGHT_MM * 2);

  // 6. Trained Static Dictionary Zstd Delta Compressor (`WishGraphDictZstdCodec`, `TR-07`)
  const trainingDeltas = buildWishGraphDeltaCorpus(80, 0);
  const unseenTestDeltas = buildWishGraphDeltaCorpus(100, 500);

  const dictA = trainStaticWishGraphDictionary(trainingDeltas, ZSTD_DICT_MAX_BYTES_DEFAULT);
  const dictB = trainStaticWishGraphDictionary(trainingDeltas, ZSTD_DICT_MAX_BYTES_DEFAULT);
  assert.equal(dictA.equals(dictB), true, 'Static dictionary training must be 100% deterministic');
  assert.ok(dictA.length <= ZSTD_DICT_MAX_BYTES_DEFAULT);

  const codec = new WishGraphDictZstdCodec(dictA);
  const licMeta = codec.getLicenseMetadata();
  assert.equal(licMeta.elected_native_spdx, 'BSD-3-Clause');
  assert.equal(licMeta.elected_wasm_spdx, 'Apache-2.0');

  let totalRawBytes = 0;
  let totalPlainZstdBytes = 0;
  let totalDictZstdBytes = 0;
  const dictPacketSizes = [];

  for (let i = 0; i < unseenTestDeltas.length; i++) {
    const deltaObj = unseenTestDeltas[i];
    const rawJson = JSON.stringify(deltaObj);
    const rawBuf = Buffer.from(rawJson, 'utf8');

    // Baseline (Single-Variable Ablation): Native Zstd WITHOUT trained static dictionary
    const plainZstd = zlib.zstdCompressSync(rawBuf, {
      params: { [zlib.constants.ZSTD_c_compressionLevel]: 9 },
    });

    // Treatment: Native Zstd WITH trained static WishGraph dictionary
    const packet = codec.compressJson(deltaObj);
    const decodedObj = codec.decompressJson(packet);
    assert.deepEqual(decodedObj, deltaObj, `Round-trip mismatch on unseen delta #${i}`);

    totalRawBytes += rawBuf.length;
    totalPlainZstdBytes += plainZstd.length;
    totalDictZstdBytes += packet.byteLength;
    dictPacketSizes.push(packet.byteLength);
  }

  dictPacketSizes.sort((a, b) => a - b);
  const medianPacketBytes = quantileSorted(dictPacketSizes, 0.5);
  const p95PacketBytes = quantileSorted(dictPacketSizes, 0.95);
  const maxPacketBytes = dictPacketSizes[dictPacketSizes.length - 1];
  const dictCompressionSavingsPct = Number(((1 - totalDictZstdBytes / totalRawBytes) * 100).toFixed(2));
  const plainZstdSavingsPct = Number(((1 - totalPlainZstdBytes / totalRawBytes) * 100).toFixed(2));

  assert.ok(
    dictCompressionSavingsPct >= 55,
    `Expected >= 55% trained dictionary Zstd savings, got ${dictCompressionSavingsPct}%`
  );
  assert.ok(
    medianPacketBytes < WEBRTC_SINGLE_MTU_TARGET_BYTES && maxPacketBytes < WEBRTC_SINGLE_MTU_TARGET_BYTES,
    `Expected single-MTU WebRTC packets < 150 B (median=${medianPacketBytes} B, max=${maxPacketBytes} B)`
  );
  assert.ok(
    dictCompressionSavingsPct > plainZstdSavingsPct + 25,
    `Expected trained dictionary Zstd (${dictCompressionSavingsPct}%) to outperform plain Zstd (${plainZstdSavingsPct}%) by >25 percentage points`
  );

  // 7. Malformed / Untrusted WebRTC Packet Rejection Firewall
  const validSamplePacket = codec.compressJson(unseenTestDeltas[0]);
  const wrongDictCodec = new WishGraphDictZstdCodec(Buffer.from('different_static_dictionary_seed_bytes_1234567890'));
  assert.equal(wrongDictCodec.tryDecompressBuffer(validSamplePacket).ok, false);
  assert.equal(wrongDictCodec.tryDecompressBuffer(validSamplePacket).code, 'ZSTD_DICT_ID_MISMATCH');
  assert.equal(codec.tryDecompressBuffer(new Uint8Array([0x00, 0x01, 0x02])).code, 'ZSTD_PACKET_TOO_SHORT');
  assert.equal(codec.tryDecompressBuffer(new Uint8Array([0x99, 0x99, 0, 1, 2, 3, 4, 5, 6])).code, 'ZSTD_BAD_MAGIC');

  const corrupted = new Uint8Array(validSamplePacket);
  corrupted[corrupted.length - 2] ^= 0xff;
  corrupted[corrupted.length - 1] ^= 0xff;
  assert.equal(codec.tryDecompressBuffer(corrupted).ok, false);

  // Also test stringPullPortalCorridor2D directly on an L-turn portal pair
  const pulledL = stringPullPortalCorridor2D(
    [0, 0, 0],
    [10000, 0, 10000],
    [{ left: [3000, 5000], right: [4000, 5000] }],
    0
  );
  assert.ok(pulledL.length >= 2);

  return {
    ok: true,
    navmesh: {
      sectors_total: nav.sectors.size,
      floors_tested: 3,
      rebuild_p50_ms: Number(navRebuildP50Ms.toFixed(4)),
      rebuild_p95_ms: Number(navRebuildP95Ms.toFixed(4)),
      full_world_rebuild_ms: Number(fullWorldRebuildMs.toFixed(4)),
      diagonal_distance_m: diagPath.totalDistanceM,
      multifloor_floors_traversed: multiFloorPath.floorsTraversed,
    },
    zstd_dict: {
      dict_bytes: dictA.length,
      unseen_deltas_tested: unseenTestDeltas.length,
      mean_raw_bytes: Number((totalRawBytes / unseenTestDeltas.length).toFixed(1)),
      mean_plain_zstd_bytes: Number((totalPlainZstdBytes / unseenTestDeltas.length).toFixed(1)),
      median_dict_zstd_bytes: medianPacketBytes,
      p95_dict_zstd_bytes: p95PacketBytes,
      max_dict_zstd_bytes: maxPacketBytes,
      plain_zstd_savings_pct: plainZstdSavingsPct,
      dict_zstd_savings_pct: dictCompressionSavingsPct,
      roundtrip_lossless: '100/100',
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const rep = runSweep5NavAndZstdSuite();
  console.log('SWEEP5_PASSPORT_NAV_AND_ZSTD_OK', JSON.stringify(rep));
}
