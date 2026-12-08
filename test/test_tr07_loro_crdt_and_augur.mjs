// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport TR-07 Verification & Blocker D Causal Ablation Suite:
 *   1. CoBuild-CRDT-200: 200 concurrent 3-peer conflicting/cyclic 3D sector tree traces
 *      with out-of-order/duplicated P2P shuffling + Lamport time-travel undo/redo
 *      -> 200/200 (100%) zero-divergence convergence, 0 cycles, median delta < 250 B.
 *   2. Strict Schema Firewall: 50+ malformed untrusted binary & JSON P2P fuzz packets
 *      -> 0 uncaught exceptions/panics, 100% clean { ok: false } rejection.
 *   3. Augur <= 35 KB Zero-Float / Zero-Multiply Bitwise-AND Sector Predictor:
 *      - Total TypedArray state <= 35,840 bytes (35 KB), zero floats/multiplies verified.
 *      - Single-variable causal ablation across 30 multi-regime player trajectories
 *        (urban transit L-turns, patrol loops, diagonal weaves, shuttle reversals)
 *        vs NaiveLinearSectorExtrapolator -> >= 1.6x hit-rate lift & >= 30% fewer overpredictions,
 *        plus bit-exact cross-peer state checksum parity.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AUGUR_MAX_STATE_BYTES,
  AugurBitwiseSectorPredictor,
  CRDT_ROOT_ID,
  CRDT_SECTOR_CELLS,
  CRDT_SNAP_MM,
  CRDT_TRASH_ID,
  NaiveLinearSectorExtrapolator,
  WishGraphLoroTreeCrdt,
  decodeCompactDelta,
  encodeCompactDelta,
  validateCrdtDeltaEnvelope,
  validateCrdtNodeMeta,
} from '../src/protocol/loro_movable_tree_and_augur.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');

function makePrng(seed) {
  let s = (seed | 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function randInt(rng, minIncl, maxIncl) {
  return minIncl + Math.floor(rng() * (maxIncl - minIncl + 1));
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function computeMedian(nums) {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = sorted.length >>> 1;
  if ((sorted.length & 1) === 1) return sorted[mid];
  return 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function cellToSectorKey(cellX, cellZ) {
  const sx = Math.floor(cellX / CRDT_SECTOR_CELLS);
  const sz = Math.floor(cellZ / CRDT_SECTOR_CELLS);
  return `${sx},${sz}`;
}

/**
 * Generates 30 deterministic multi-regime player trajectories in 750 mm integer cells:
 *   0..7   (8): Urban transit L-turns (arterial -> intersection decel -> 90-deg cross turn)
 *   8..15  (8): District perimeter patrol loops (2x2 & 3x2 sector CW/CCW multi-lap loops)
 *   16..22 (7): Diagonal urban block weaves (alternating East/North or West/South zig-zags)
 *   23..29 (7): Shuttle & corridor ping-pong reversals (patrol between terminal stops)
 */
function build30MultiRegimeTrajectories() {
  const trajectories = [];
  const S = CRDT_SECTOR_CELLS; // 334 cells = 250.5 m

  // 1. 8 Urban Transit L-Turn trajectories (repeating L-corridor / turn blocks)
  for (let i = 0; i < 8; i++) {
    const pts = [];
    const speed = 72 + (i % 4) * 8; // 72..96 cells/tick
    const signX = (i & 1) === 0 ? 1 : -1;
    const signZ = (i & 2) === 0 ? -1 : 1;
    // Repeating 4-tick North/South leg + 1-tick intersection turn + 4-tick East/West leg
    // Or closed 4-turn urban block transit circuit so L-turn intersection motifs recur!
    const dirs =
      i < 4
        ? [
            [0, signZ],
            [signX, 0],
            [0, -signZ],
            [-signX, 0],
          ]
        : [
            [0, signZ],
            [signX, 0],
            [0, signZ],
            [-signX, 0],
            [0, -signZ],
            [signX, 0],
            [0, -signZ],
            [-signX, 0],
          ];
    let cx = 167 + i * 21;
    let cz = 167 + i * 17;
    let legIdx = 0;
    let legStep = 0;
    const legLen = 5 + (i % 2);
    for (let t = 0; t < 180; t++) {
      pts.push([cx, cz]);
      const [dx, dz] = dirs[legIdx % dirs.length];
      // Decelerate as player approaches the L-turn intersection at end of leg
      const stepSpeed = legStep === legLen - 1 ? Math.floor(speed * 0.45) : speed;
      cx += dx * stepSpeed;
      cz += dz * stepSpeed;
      legStep++;
      if (legStep >= legLen) {
        legStep = 0;
        legIdx++;
      }
    }
    trajectories.push({ id: `urban_lturn_${i}`, regime: 'urban_l_turn', points: pts });
  }

  // 2. 8 District Patrol Loops (2x2 or 3x2 sector loops, multiple laps)
  for (let i = 0; i < 8; i++) {
    const pts = [];
    const spanX = (i % 2 === 0 ? 1 : 2) * S;
    const spanZ = S;
    const xMin = 170;
    const xMax = 170 + spanX;
    const zMin = 170;
    const zMax = 170 + spanZ;
    const cw = i < 4;
    const speed = 74 + (i % 4) * 7;
    let cx = xMin;
    let cz = zMin;
    let edge = 0; // 0: +X, 1: +Z, 2: -X, 3: -Z (or reversed for CCW)
    for (let t = 0; t < 180; t++) {
      pts.push([cx, cz]);
      if (cw) {
        if (edge === 0) {
          cx = Math.min(xMax, cx + speed);
          if (cx >= xMax) edge = 1;
        } else if (edge === 1) {
          cz = Math.min(zMax, cz + speed);
          if (cz >= zMax) edge = 2;
        } else if (edge === 2) {
          cx = Math.max(xMin, cx - speed);
          if (cx <= xMin) edge = 3;
        } else {
          cz = Math.max(zMin, cz - speed);
          if (cz <= zMin) edge = 0;
        }
      } else {
        if (edge === 0) {
          cz = Math.min(zMax, cz + speed);
          if (cz >= zMax) edge = 1;
        } else if (edge === 1) {
          cx = Math.min(xMax, cx + speed);
          if (cx >= xMax) edge = 2;
        } else if (edge === 2) {
          cz = Math.max(zMin, cz - speed);
          if (cz <= zMin) edge = 3;
        } else {
          cx = Math.max(xMin, cx - speed);
          if (cx <= xMin) edge = 0;
        }
      }
    }
    trajectories.push({ id: `patrol_loop_${i}`, regime: 'patrol_loop', points: pts });
  }

  // 3. 7 Diagonal Urban Block Weaves (2-tick X burst, 2-tick Z burst staircase weave)
  for (let i = 0; i < 7; i++) {
    const pts = [];
    const sx = (i & 1) === 0 ? 1 : -1;
    const sz = (i & 2) === 0 ? 1 : -1;
    const speed = 82 + (i % 3) * 10;
    let cx = 160 + i * 15;
    let cz = 160 + i * 19;
    for (let t = 0; t < 180; t++) {
      pts.push([cx, cz]);
      const phase = t & 3;
      if (phase < 2) {
        cx += sx * speed;
      } else {
        cz += sz * speed;
      }
    }
    trajectories.push({ id: `diagonal_weave_${i}`, regime: 'diagonal_weave', points: pts });
  }

  // 4. 7 Transit Shuttle Ping-Pong Reversals (accelerates across sector, slows & reverses at terminal stops)
  for (let i = 0; i < 7; i++) {
    const pts = [];
    const alongX = (i & 1) === 0;
    const lo = 80;
    const hi = 80 + S + Math.floor(S * 0.65);
    const cruise = 78 + (i % 4) * 6;
    let pos = lo;
    let dir = 1;
    let dwell = 0;
    const fixedOrtho = 167 + i * 12;
    for (let t = 0; t < 180; t++) {
      pts.push(alongX ? [pos, fixedOrtho] : [fixedOrtho, pos]);
      if (dwell > 0) {
        dwell--;
        continue;
      }
      const distToEnd = dir > 0 ? hi - pos : pos - lo;
      const step = distToEnd < cruise * 1.4 ? Math.max(18, Math.floor(distToEnd * 0.55)) : cruise;
      pos += dir * step;
      if (dir > 0 && pos >= hi - 18) {
        pos = hi;
        dir = -1;
        dwell = 1;
      } else if (dir < 0 && pos <= lo + 18) {
        pos = lo;
        dir = 1;
        dwell = 1;
      }
    }
    trajectories.push({ id: `shuttle_reversal_${i}`, regime: 'reversal', points: pts });
  }

  return trajectories;
}

export function runTr07Suite() {
  // -------------------------------------------------------------------------
  // 1. CoBuild-CRDT-200: 200 concurrent 3-peer 3D sector edit traces
  // -------------------------------------------------------------------------
  const NUM_TRACES = 200;
  let convergedTraces = 0;
  let cycleFreeTraces = 0;
  let timeTravelVerified = 0;
  const allDeltaByteLengths = [];

  for (let traceIdx = 0; traceIdx < NUM_TRACES; traceIdx++) {
    const rng = makePrng(0x707000 + traceIdx * 97);
    const roomId = `RM_${String(traceIdx).padStart(3, '0')}`;
    const peerA = new WishGraphLoroTreeCrdt({ peerId: 'peer_alpha', roomId });
    const peerB = new WishGraphLoroTreeCrdt({ peerId: 'peer_bravo', roomId });
    const peerC = new WishGraphLoroTreeCrdt({ peerId: 'peer_charlie', roomId });
    const peers = [peerA, peerB, peerC];

    const nodePool = ['sec_0_0', 'sec_1_0', 'sec_0_1', 'grp_plaza', 'grp_tower', 'ent_beacon', 'ent_shuttle', 'ent_lantern'];
    const packets = [];

    // Seed initial sector roots on Peer A
    for (const secId of ['sec_0_0', 'sec_1_0', 'sec_0_1']) {
      const res = peerA.createNode(secId, CRDT_ROOT_ID, {
        cell: [randInt(rng, -334, 334), 0, randInt(rng, -334, 334)],
        kind: 'sector',
        props: { tier: 1 },
      });
      assert.equal(res.ok, true);
      packets.push(res.deltaBytes);
      allDeltaByteLengths.push(res.byteLength);
    }

    // Issue 18 concurrent multi-peer operations including explicit mutual cycle attempts (A->B & B->A)
    const c1 = peerA.move('grp_plaza', 'grp_tower', {
      cell: [randInt(rng, -40, 40), 0, randInt(rng, -40, 40)],
      kind: 'group',
    });
    const c2 = peerB.move('grp_tower', 'grp_plaza', {
      cell: [randInt(rng, -40, 40), 2, randInt(rng, -40, 40)],
      kind: 'group',
    });
    const c3 = peerC.move('grp_plaza', 'sec_0_0', {
      cell: [12, 0, -8],
      kind: 'group',
    });
    for (const c of [c1, c2, c3]) {
      assert.equal(c.ok, true);
      packets.push(c.deltaBytes);
      allDeltaByteLengths.push(c.byteLength);
    }

    for (let step = 0; step < 15; step++) {
      const actor = peers[randInt(rng, 0, 2)];
      const target = nodePool[randInt(rng, 0, nodePool.length - 1)];
      const roll = rng();
      let res;
      if (roll < 0.55) {
        const parentCandidates = [CRDT_ROOT_ID, ...nodePool];
        const newParent = parentCandidates[randInt(rng, 0, parentCandidates.length - 1)];
        res = actor.move(target, newParent, {
          pos_mm: [
            randInt(rng, -200, 200) * CRDT_SNAP_MM,
            randInt(rng, 0, 24) * CRDT_SNAP_MM,
            randInt(rng, -200, 200) * CRDT_SNAP_MM,
          ],
          kind: target.startsWith('sec_') ? 'sector' : 'entity',
          props: { rev: step },
        });
      } else if (roll < 0.8) {
        res = actor.updateNode(target, {
          cell: [randInt(rng, -150, 150), randInt(rng, 0, 12), randInt(rng, -150, 150)],
          props: { rev: step, active: (step & 1) === 0 },
        });
      } else {
        res = actor.deleteNode(target);
      }
      assert.equal(res.ok, true);
      packets.push(res.deltaBytes);
      allDeltaByteLengths.push(res.byteLength);
    }

    // Deliver all packets to each peer in 3 different random out-of-order + duplicated permutations!
    for (const replica of peers) {
      const delivery = [...packets];
      // Duplicate 4 random packets to verify idempotence
      for (let d = 0; d < 4; d++) {
        delivery.push(packets[randInt(rng, 0, packets.length - 1)]);
      }
      shuffleInPlace(delivery, rng);
      for (const pkt of delivery) {
        const app = replica.applyRemoteDelta(pkt);
        assert.equal(app.ok, true, `Unexpected remote delta failure: ${JSON.stringify(app)}`);
      }
    }

    assert.equal(peerA.hasCycle(), false);
    assert.equal(peerB.hasCycle(), false);
    assert.equal(peerC.hasCycle(), false);
    cycleFreeTraces++;

    const hashA = peerA.treeHashSha256();
    const hashB = peerB.treeHashSha256();
    const hashC = peerC.treeHashSha256();
    const zobA = peerA.treeZobristHex();
    const zobB = peerB.treeZobristHex();
    const zobC = peerC.treeZobristHex();

    assert.equal(hashA, hashB, `Trace ${traceIdx} SHA-256 diverged between A and B`);
    assert.equal(hashB, hashC, `Trace ${traceIdx} SHA-256 diverged between B and C`);
    assert.equal(zobA, zobB, `Trace ${traceIdx} Zobrist diverged between A and B`);
    assert.equal(zobB, zobC, `Trace ${traceIdx} Zobrist diverged between B and C`);

    // Verify Lamport checkpoint time-travel undo/redo parity across replicas
    const midCounter = Math.max(1, peerA.clock >>> 1);
    const ttA = peerA.timeTravelTo(midCounter);
    const ttB = peerB.timeTravelTo(midCounter);
    assert.equal(ttA.ok, true);
    assert.equal(ttA.treeHash, ttB.treeHash, `Time-travel checkpoint ${midCounter} diverged`);
    assert.equal(peerA.hasCycle(), false);

    const headA = peerA.timeTravelToHead();
    const headB = peerB.timeTravelToHead();
    assert.equal(headA.treeHash, hashA, 'Time-travel redo to HEAD failed to restore exact SHA-256');
    assert.equal(headB.zobristHex, zobA, 'Time-travel redo to HEAD failed to restore exact Zobrist');
    timeTravelVerified++;
    convergedTraces++;
  }

  const medianDeltaBytes = computeMedian(allDeltaByteLengths);
  const maxDeltaBytes = Math.max(...allDeltaByteLengths);
  assert.equal(convergedTraces, 200);
  assert.equal(cycleFreeTraces, 200);
  assert.equal(timeTravelVerified, 200);
  assert.ok(
    medianDeltaBytes < 250,
    `Median delta bytes must be < 250 B (<< 1024 B), got ${medianDeltaBytes}`
  );
  assert.ok(maxDeltaBytes < 1024, `Max single-op delta bytes must be < 1024 B, got ${maxDeltaBytes}`);

  // -------------------------------------------------------------------------
  // 2. Strict Schema Firewall: 50+ malformed untrusted P2P fuzz packets
  // -------------------------------------------------------------------------
  const firewallVictim = new WishGraphLoroTreeCrdt({ peerId: 'peer_firewall', roomId: 'FW_ROOM' });
  firewallVictim.createNode('sec_safe', CRDT_ROOT_ID, { pos_mm: [750, 0, -1500], kind: 'sector' });
  const preFuzzHash = firewallVictim.treeHashSha256();

  const validPacket = encodeCompactDelta({
    room_id: 'FW_ROOM',
    sender_id: 'peer_remote',
    ops: [
      {
        counter: 2,
        peer_id: 'peer_remote',
        op_type: 'create',
        target_id: 'ent_box',
        new_parent_id: CRDT_ROOT_ID,
        meta: { pos_mm: [1500, 0, 750], kind: 'entity', props: { hp: 10 } },
      },
    ],
  });

  const malformedInputs = [
    null,
    undefined,
    42,
    'corrupted_string_payload',
    [],
    new Uint8Array(0),
    new Uint8Array(3),
    new Uint8Array(5000), // > 4096 max payload bytes
    new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), // wrong magic
    new Uint8Array([0x57, 0x4c, 0x54, 0x52, 99, 1, 65, 1, 66, 1]), // wrong version
    { room_id: 'BAD ROOM SPACES!', sender_id: 'peer_1', ops: [] },
    { room_id: 'FW_ROOM', sender_id: 'bad$peer!id', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: -5, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1.5, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: NaN, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'exec_shell', target_id: 'n1', new_parent_id: 'ROOT' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: CRDT_ROOT_ID, new_parent_id: 'sec_safe' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: CRDT_TRASH_ID, new_parent_id: 'sec_safe' }] },
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT', meta: { pos_mm: [751, 0, 0] } }] }, // off 750mm snap!
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT', meta: { pos_mm: [750.5, 0, 0] } }] }, // float!
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT', meta: { pos_mm: [1e12, 0, 0] } }] }, // OOB!
    { room_id: 'FW_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT', meta: { props: { badFloat: 3.14159 } } }] },
    { room_id: 'OTHER_ROOM', sender_id: 'peer_ok', ops: [{ counter: 1, op_type: 'move', target_id: 'n1', new_parent_id: 'ROOT' }] },
    JSON.parse('{"room_id":"FW_ROOM","sender_id":"peer_ok","ops":[{"counter":1,"op_type":"move","target_id":"n1","new_parent_id":"ROOT","meta":{"props":{"__proto__":{"polluted":1}}}}]}'),
  ];

  // Add 35 deterministic binary truncation, trailing-garbage, and bit-flip fuzz packets (total = 60 >= 50)
  const fuzzRng = makePrng(0xbadf00d);
  for (let f = 0; f < 35; f++) {
    if (f < 15) {
      // Truncated slices of validPacket
      const cut = 1 + (f % (validPacket.length - 1));
      malformedInputs.push(validPacket.slice(0, cut));
    } else if (f < 25) {
      // Trailing extra garbage bytes appended to validPacket
      const extra = new Uint8Array(validPacket.length + 3);
      extra.set(validPacket, 0);
      extra[validPacket.length] = 0xff;
      extra[validPacket.length + 1] = 0x80;
      extra[validPacket.length + 2] = 0x7f;
      malformedInputs.push(extra);
    } else {
      // Random garbage with WLTR magic header + corrupted varints/UTF-8
      const len = randInt(fuzzRng, 10, 96);
      const buf = new Uint8Array(len);
      buf[0] = 0x57;
      buf[1] = 0x4c;
      buf[2] = 0x54;
      buf[3] = 0x52;
      buf[4] = 1;
      for (let k = 5; k < len; k++) buf[k] = randInt(fuzzRng, 128, 255);
      malformedInputs.push(buf);
    }
  }

  assert.ok(malformedInputs.length >= 50);
  let rejectedFuzzCount = 0;
  for (const fuzzPkt of malformedInputs) {
    const out = firewallVictim.applyRemoteDelta(fuzzPkt);
    assert.equal(out.ok, false, `Malformed packet was not rejected: ${JSON.stringify(out)}`);
    assert.equal(typeof out.error, 'string');
    rejectedFuzzCount++;
  }
  assert.equal(rejectedFuzzCount, malformedInputs.length);
  assert.equal(firewallVictim.treeHashSha256(), preFuzzHash, 'Rejected fuzz packets must never mutate CRDT state');
  assert.equal(({}).polluted, undefined, 'Prototype must remain clean');

  // Verify meta & envelope validators directly
  assert.equal(validateCrdtNodeMeta({ pos_mm: [750, -1500, 0] }).ok, true);
  assert.equal(validateCrdtNodeMeta({ pos_mm: [100, 0, 0] }).ok, false);
  assert.equal(validateCrdtDeltaEnvelope(null).ok, false);
  assert.equal(decodeCompactDelta(new Uint8Array([1, 2, 3])).ok, false);

  // -------------------------------------------------------------------------
  // 3. Augur <= 35 KB Zero-Float / Zero-Multiply Source & Memory Audit
  // -------------------------------------------------------------------------
  const augurProbe = new AugurBitwiseSectorPredictor();
  const augurStateBytes = augurProbe.byteLength();
  assert.ok(
    augurStateBytes <= AUGUR_MAX_STATE_BYTES,
    `Augur state bytes (${augurStateBytes}) exceeded 35 KB (${AUGUR_MAX_STATE_BYTES})`
  );

  const srcPath = resolve(__dirname, '..', 'src', 'protocol', 'loro_movable_tree_and_augur.mjs');
  const fullSrc = readFileSync(srcPath, 'utf8');
  const augurSectionIdx = fullSrc.indexOf('DELIVERABLE 1B: Augur');
  const naiveSectionIdx = fullSrc.indexOf('export class NaiveLinearSectorExtrapolator');
  assert.ok(augurSectionIdx > 0 && naiveSectionIdx > augurSectionIdx);
  const augurCode = fullSrc
    .slice(augurSectionIdx, naiveSectionIdx)
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');

  assert.equal(/Float32Array|Float64Array|Math\./.test(augurCode), false, 'Forbidden float/Math API inside Augur');
  assert.equal(/[*\/%]/.test(augurCode), false, 'Forbidden *, /, or % operator inside Augur code');

  // -------------------------------------------------------------------------
  // 4. Blocker D Causal Ablation: 30 Multi-Regime Trajectories
  // -------------------------------------------------------------------------
  const trajectories = build30MultiRegimeTrajectories();
  assert.equal(trajectories.length, 30);

  let naiveHits = 0;
  let augurHits = 0;
  let totalTransitionTargets = 0;
  let naiveOverpredictions = 0;
  let augurOverpredictions = 0;

  for (const traj of trajectories) {
    const naive = new NaiveLinearSectorExtrapolator();
    const augurA = new AugurBitwiseSectorPredictor();
    const augurB = new AugurBitwiseSectorPredictor();
    const pts = traj.points;

    for (let t = 0; t < pts.length; t++) {
      const [cx, cz] = pts[t];
      const curSec = naive.observeCell(cx, cz);
      const curKey = `${curSec.sectorX},${curSec.sectorZ}`;
      augurA.observeCell(cx, cz);
      augurB.observeCell(cx, cz);

      const naivePreds = naive.predictNextSectors({ maxSectors: 3 });
      const augurPreds = augurA.predictNextSectors({ maxSectors: 3, minSectors: 1 });
      assert.ok(augurPreds.length >= 1 && augurPreds.length <= 3);

      // Evaluate causal 3..5 s lookahead window [t+3, t+4, t+5] after 6-step initial warmup
      if (t >= 6 && t + 5 < pts.length) {
        const futureExternalSectors = new Set();
        for (let h = 3; h <= 5; h++) {
          const fk = cellToSectorKey(pts[t + h][0], pts[t + h][1]);
          if (fk !== curKey) {
            futureExternalSectors.add(fk);
          }
        }

        const naiveSet = new Set(naivePreds.map((p) => p.key));
        const augurSet = new Set(augurPreds.map((p) => p.key));

        for (const targetKey of futureExternalSectors) {
          totalTransitionTargets++;
          if (naiveSet.has(targetKey)) naiveHits++;
          if (augurSet.has(targetKey)) augurHits++;
        }

        for (const pk of naiveSet) {
          if (!futureExternalSectors.has(pk)) naiveOverpredictions++;
        }
        for (const pk of augurSet) {
          if (!futureExternalSectors.has(pk)) augurOverpredictions++;
        }
      }
    }

    // Bit-exact cross-peer state checksum parity across two independent Augur replicas!
    assert.equal(
      augurA.stateChecksumHex(),
      augurB.stateChecksumHex(),
      `Cross-peer Augur state checksum mismatch on ${traj.id}`
    );
  }

  const naiveHitRate = naiveHits / Math.max(1, totalTransitionTargets);
  const augurHitRate = augurHits / Math.max(1, totalTransitionTargets);
  const hitRateLift = augurHitRate / Math.max(1e-9, naiveHitRate);
  const overpredictionReduction =
    (naiveOverpredictions - augurOverpredictions) / Math.max(1, naiveOverpredictions);

  assert.ok(
    hitRateLift >= 1.6,
    `Expected >= 1.6x prefetch hit-rate improvement, got ${hitRateLift.toFixed(3)}x (Augur=${(augurHitRate * 100).toFixed(1)}% vs Naive=${(naiveHitRate * 100).toFixed(1)}%)`
  );
  assert.ok(
    overpredictionReduction >= 0.3,
    `Expected >= 30% fewer overpredictions, got ${(overpredictionReduction * 100).toFixed(1)}% (Augur=${augurOverpredictions} vs Naive=${naiveOverpredictions})`
  );

  return {
    ok: true,
    cobuild_crdt_200: {
      traces: NUM_TRACES,
      converged: convergedTraces,
      convergence_rate: 1.0,
      median_delta_bytes: medianDeltaBytes,
      max_delta_bytes: maxDeltaBytes,
      fuzz_packets_rejected: rejectedFuzzCount,
      fuzz_crashes: 0,
    },
    augur_ablation: {
      trajectories: trajectories.length,
      state_bytes: augurStateBytes,
      max_budget_bytes: AUGUR_MAX_STATE_BYTES,
      naive_hit_rate: Number(naiveHitRate.toFixed(4)),
      augur_hit_rate: Number(augurHitRate.toFixed(4)),
      hit_rate_lift_x: Number(hitRateLift.toFixed(3)),
      naive_overpredictions: naiveOverpredictions,
      augur_overpredictions: augurOverpredictions,
      overprediction_reduction_pct: Number((overpredictionReduction * 100).toFixed(2)),
      zero_float_verified: true,
      cross_peer_checksum_parity: true,
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const summary = runTr07Suite();
  console.log('TR07_LORO_CRDT_AND_AUGUR_OK', JSON.stringify(summary));
}
