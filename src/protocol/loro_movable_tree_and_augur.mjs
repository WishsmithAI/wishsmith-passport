// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport TR-07 — Schema-Validated Loro/Kleppmann Movable-Tree CRDT
 * & Augur <= 35 KB Integer-Only Bitwise-AND Reservoir Sector Prefetcher.
 *
 * Grounded in:
 *   1. Kleppmann et al. total-order Lamport (counter, peerId) Movable-Tree CRDT
 *      with cycle-preventing log-undo/redo and time-travel checkpoints
 *      (loro-dev/loro@17b4b406c56eceda3b73189b2e74d0b98ce392dd, MIT).
 *   2. Augur <= 35 KB Integer-Only Bitwise-AND Next-Generation Reservoir Predictor
 *      (arXiv:2611.10929, Nov 2026) — strict zero-float, zero-multiply integer ops.
 */

import { createHash } from 'node:crypto';

export const CRDT_ROOT_ID = 'ROOT';
export const CRDT_TRASH_ID = 'TRASH';
export const CRDT_SNAP_MM = 750;
export const CRDT_SECTOR_CELLS = 334;
export const CRDT_SECTOR_MM = 250500;
export const CRDT_MAX_DELTA_BYTES = 4096;
export const CRDT_MAX_OPS_PER_DELTA = 64;
export const CRDT_MAX_COORD_MM = 750000000;
export const AUGUR_MAX_STATE_BYTES = 35840;

const DELTA_MAGIC_0 = 0x57; // 'W'
const DELTA_MAGIC_1 = 0x4c; // 'L'
const DELTA_MAGIC_2 = 0x54; // 'T'
const DELTA_MAGIC_3 = 0x52; // 'R'
const DELTA_VERSION = 1;

const PEER_ID_RE = /^[A-Za-z0-9_:-]{2,64}$/;
const ROOM_ID_RE = /^[A-Za-z0-9_-]{2,32}$/;
const NODE_ID_RE = /^[A-Za-z0-9_.:/-]{1,64}$/;
const KIND_ID_RE = /^[A-Za-z0-9_:-]{1,40}$/;
const FORBIDDEN_PROP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const VALID_OP_TYPES = new Set(['move', 'create', 'delete', 'update']);
const OP_TYPE_TO_CODE = { move: 0, create: 1, delete: 2, update: 3 };
const CODE_TO_OP_TYPE = ['move', 'create', 'delete', 'update'];

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function compareLamport(aCounter, aPeer, bCounter, bPeer) {
  if (aCounter !== bCounter) return aCounter < bCounter ? -1 : 1;
  if (aPeer === bPeer) return 0;
  return aPeer < bPeer ? -1 : 1;
}

function cloneMeta(meta) {
  if (!meta) {
    return { pos_mm: [0, 0, 0], kind: 'entity', props: {} };
  }
  const propsCopy = {};
  if (meta.props && typeof meta.props === 'object') {
    for (const k of Object.keys(meta.props).sort()) {
      propsCopy[k] = meta.props[k];
    }
  }
  return {
    pos_mm: [meta.pos_mm[0], meta.pos_mm[1], meta.pos_mm[2]],
    kind: meta.kind || 'entity',
    props: propsCopy,
  };
}

/**
 * Validates and normalizes 750 mm integer-snapped coordinates and scalar props.
 */
export function validateCrdtNodeMeta(rawMeta) {
  if (rawMeta === undefined || rawMeta === null) {
    return { ok: true, value: null };
  }
  if (typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return { ok: false, code: 'CRDT_INVALID_META', error: 'meta must be a plain object' };
  }

  let posMm = null;
  if (rawMeta.pos_mm !== undefined) {
    if (!Array.isArray(rawMeta.pos_mm) || rawMeta.pos_mm.length !== 3) {
      return { ok: false, code: 'CRDT_INVALID_750MM_COORD', error: 'pos_mm must be a 3-integer array' };
    }
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const v = rawMeta.pos_mm[i];
      if (typeof v !== 'number' || !Number.isSafeInteger(v) || Math.abs(v) > CRDT_MAX_COORD_MM || v % CRDT_SNAP_MM !== 0) {
        return {
          ok: false,
          code: 'CRDT_INVALID_750MM_COORD',
          error: `pos_mm[${i}] must be a safe integer multiple of 750 mm`,
        };
      }
      out[i] = Object.is(v, -0) ? 0 : v;
    }
    posMm = out;
  } else if (rawMeta.cell !== undefined) {
    if (!Array.isArray(rawMeta.cell) || rawMeta.cell.length !== 3) {
      return { ok: false, code: 'CRDT_INVALID_750MM_COORD', error: 'cell must be a 3-integer array' };
    }
    const maxCells = CRDT_MAX_COORD_MM / CRDT_SNAP_MM;
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const c = rawMeta.cell[i];
      if (typeof c !== 'number' || !Number.isSafeInteger(c) || Math.abs(c) > maxCells) {
        return {
          ok: false,
          code: 'CRDT_INVALID_750MM_COORD',
          error: `cell[${i}] must be a bounded safe integer`,
        };
      }
      const mm = c * CRDT_SNAP_MM;
      out[i] = Object.is(mm, -0) ? 0 : mm;
    }
    posMm = out;
  }

  let kind = null;
  if (rawMeta.kind !== undefined && rawMeta.kind !== null) {
    if (typeof rawMeta.kind !== 'string' || !KIND_ID_RE.test(rawMeta.kind)) {
      return { ok: false, code: 'CRDT_INVALID_KIND', error: 'meta.kind has invalid format' };
    }
    kind = rawMeta.kind;
  }

  let props = null;
  if (rawMeta.props !== undefined && rawMeta.props !== null) {
    if (typeof rawMeta.props !== 'object' || Array.isArray(rawMeta.props)) {
      return { ok: false, code: 'CRDT_INVALID_PROPS', error: 'meta.props must be a plain object' };
    }
    const rawProto = Object.getPrototypeOf(rawMeta.props);
    if (rawProto !== Object.prototype && rawProto !== null) {
      return { ok: false, code: 'CRDT_INVALID_PROPS', error: 'meta.props prototype rejected' };
    }
    if (
      Object.prototype.hasOwnProperty.call(rawMeta.props, '__proto__') ||
      Object.prototype.hasOwnProperty.call(rawMeta.props, 'constructor') ||
      Object.prototype.hasOwnProperty.call(rawMeta.props, 'prototype')
    ) {
      return { ok: false, code: 'CRDT_FORBIDDEN_PROP_KEY', error: 'Forbidden prototype key in props' };
    }
    const keys = Object.keys(rawMeta.props).sort();
    if (keys.length > 16) {
      return { ok: false, code: 'CRDT_TOO_MANY_PROPS', error: 'meta.props exceeds 16 keys' };
    }
    props = {};
    for (const k of keys) {
      if (FORBIDDEN_PROP_KEYS.has(k) || !/^[A-Za-z0-9_]{1,32}$/.test(k)) {
        return { ok: false, code: 'CRDT_INVALID_PROP_KEY', error: `Invalid prop key "${k}"` };
      }
      const pv = rawMeta.props[k];
      const pt = typeof pv;
      if (pt === 'boolean') {
        props[k] = pv;
      } else if (pt === 'number') {
        if (!Number.isSafeInteger(pv) || Math.abs(pv) > 1000000000) {
          return { ok: false, code: 'CRDT_FLOAT_PROP_REJECTED', error: `Prop "${k}" must be a bounded integer` };
        }
        props[k] = Object.is(pv, -0) ? 0 : pv;
      } else if (pt === 'string') {
        if (pv.length > 64) {
          return { ok: false, code: 'CRDT_PROP_TOO_LONG', error: `Prop "${k}" exceeds 64 chars` };
        }
        props[k] = pv;
      } else {
        return { ok: false, code: 'CRDT_INVALID_PROP_VALUE', error: `Unsupported prop value type for "${k}"` };
      }
    }
  }

  return {
    ok: true,
    value: { pos_mm: posMm, kind, props },
  };
}

/**
 * Strict Schema Firewall for incoming untrusted #room= WebRTC / WS CRDT delta envelopes.
 */
export function validateCrdtDeltaEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    return { ok: false, code: 'CRDT_BAD_ENVELOPE', error: 'Delta envelope must be a plain object' };
  }
  if (
    Object.prototype.hasOwnProperty.call(envelope, '__proto__') ||
    Object.prototype.hasOwnProperty.call(envelope, 'constructor')
  ) {
    return { ok: false, code: 'CRDT_PROTO_POLLUTION', error: 'Forbidden key on envelope' };
  }
  const roomId = envelope.room_id;
  if (typeof roomId !== 'string' || !ROOM_ID_RE.test(roomId)) {
    return { ok: false, code: 'CRDT_BAD_ROOM_ID', error: 'Invalid room_id format' };
  }
  const senderId = envelope.sender_id;
  if (typeof senderId !== 'string' || !PEER_ID_RE.test(senderId)) {
    return { ok: false, code: 'CRDT_BAD_PEER_ID', error: 'Invalid sender_id format' };
  }
  if (!Array.isArray(envelope.ops) || envelope.ops.length === 0 || envelope.ops.length > CRDT_MAX_OPS_PER_DELTA) {
    return { ok: false, code: 'CRDT_BAD_OPS_ARRAY', error: 'ops must be a non-empty array <= 64 entries' };
  }

  const normalizedOps = [];
  for (let i = 0; i < envelope.ops.length; i++) {
    const raw = envelope.ops[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, code: 'CRDT_BAD_OP', error: `ops[${i}] is not an object` };
    }
    const counter = raw.counter;
    if (typeof counter !== 'number' || !Number.isSafeInteger(counter) || counter < 1 || counter > 0x7fffffff) {
      return { ok: false, code: 'CRDT_BAD_COUNTER', error: `ops[${i}].counter must be a positive 31-bit integer` };
    }
    const peerId = raw.peer_id ?? senderId;
    if (typeof peerId !== 'string' || !PEER_ID_RE.test(peerId)) {
      return { ok: false, code: 'CRDT_BAD_PEER_ID', error: `ops[${i}].peer_id invalid` };
    }
    const opType = raw.op_type;
    if (typeof opType !== 'string' || !VALID_OP_TYPES.has(opType)) {
      return { ok: false, code: 'CRDT_BAD_OP_TYPE', error: `ops[${i}].op_type invalid` };
    }
    const targetId = raw.target_id;
    if (
      typeof targetId !== 'string' ||
      !NODE_ID_RE.test(targetId) ||
      targetId === CRDT_ROOT_ID ||
      targetId === CRDT_TRASH_ID
    ) {
      return { ok: false, code: 'CRDT_BAD_TARGET_ID', error: `ops[${i}].target_id invalid or reserved root` };
    }

    let newParentId = raw.new_parent_id;
    if (opType === 'delete') {
      newParentId = CRDT_TRASH_ID;
    } else if (opType === 'update' && (newParentId === undefined || newParentId === null || newParentId === '__KEEP__')) {
      newParentId = '__KEEP__';
    } else {
      if (typeof newParentId !== 'string' || !NODE_ID_RE.test(newParentId)) {
        return { ok: false, code: 'CRDT_BAD_PARENT_ID', error: `ops[${i}].new_parent_id invalid` };
      }
    }

    const metaCheck = validateCrdtNodeMeta(raw.meta);
    if (!metaCheck.ok) {
      return metaCheck;
    }

    normalizedOps.push({
      counter,
      peer_id: peerId,
      op_type: opType,
      target_id: targetId,
      new_parent_id: newParentId,
      meta: metaCheck.value,
    });
  }

  return {
    ok: true,
    value: {
      schema: 'wishsmith.loro_tree_delta/1',
      room_id: roomId,
      sender_id: senderId,
      ops: normalizedOps,
    },
  };
}

function pushVarUint(bytes, value) {
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v & 0x7f);
}

function pushZigZag(bytes, signedInt) {
  const n = signedInt | 0;
  const zz = ((n << 1) ^ (n >> 31)) >>> 0;
  pushVarUint(bytes, zz);
}

function readVarUint(buf, state) {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < 5; i++) {
    if (state.offset >= buf.length) return null;
    const b = buf[state.offset++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result >>> 0;
    shift += 7;
  }
  return null;
}

function readZigZag(buf, state) {
  const zz = readVarUint(buf, state);
  if (zz === null) return null;
  return (zz >>> 1) ^ -(zz & 1);
}

function pushShortStr(bytes, str) {
  const enc = utf8Encoder.encode(str);
  bytes.push(enc.length & 0xff);
  for (let i = 0; i < enc.length; i++) bytes.push(enc[i]);
}

function readShortStr(buf, state, maxLen = 64) {
  if (state.offset >= buf.length) return null;
  const len = buf[state.offset++];
  if (len > maxLen || state.offset + len > buf.length) return null;
  try {
    const s = utf8Decoder.decode(buf.subarray(state.offset, state.offset + len));
    state.offset += len;
    return s;
  } catch {
    return null;
  }
}

/**
 * Encodes a validated CRDT delta envelope into a compact sub-256B Uint8Array packet.
 */
export function encodeCompactDelta(envelope) {
  const checked = validateCrdtDeltaEnvelope(envelope);
  if (!checked.ok) {
    throw new Error(`Cannot encode invalid CRDT delta: ${checked.error}`);
  }
  const env = checked.value;
  const bytes = [DELTA_MAGIC_0, DELTA_MAGIC_1, DELTA_MAGIC_2, DELTA_MAGIC_3, DELTA_VERSION];
  pushShortStr(bytes, env.room_id);
  pushShortStr(bytes, env.sender_id);
  pushVarUint(bytes, env.ops.length);

  for (const op of env.ops) {
    const typeCode = OP_TYPE_TO_CODE[op.op_type] & 0x03;
    const hasPos = Boolean(op.meta && op.meta.pos_mm);
    const hasKind = Boolean(op.meta && op.meta.kind);
    const hasProps = Boolean(op.meta && op.meta.props && Object.keys(op.meta.props).length > 0);
    const samePeer = op.peer_id === env.sender_id;

    const flags =
      typeCode |
      (hasPos ? 4 : 0) |
      (hasKind ? 8 : 0) |
      (hasProps ? 16 : 0) |
      (samePeer ? 32 : 0);
    bytes.push(flags);
    pushVarUint(bytes, op.counter);
    if (!samePeer) {
      pushShortStr(bytes, op.peer_id);
    }
    pushShortStr(bytes, op.target_id);

    if (op.new_parent_id === CRDT_ROOT_ID) {
      bytes.push(0);
    } else if (op.new_parent_id === CRDT_TRASH_ID) {
      bytes.push(1);
    } else if (op.new_parent_id === '__KEEP__') {
      bytes.push(2);
    } else {
      bytes.push(3);
      pushShortStr(bytes, op.new_parent_id);
    }

    if (hasPos) {
      pushZigZag(bytes, (op.meta.pos_mm[0] / CRDT_SNAP_MM) | 0);
      pushZigZag(bytes, (op.meta.pos_mm[1] / CRDT_SNAP_MM) | 0);
      pushZigZag(bytes, (op.meta.pos_mm[2] / CRDT_SNAP_MM) | 0);
    }
    if (hasKind) {
      pushShortStr(bytes, op.meta.kind);
    }
    if (hasProps) {
      const propJson = utf8Encoder.encode(JSON.stringify(op.meta.props));
      pushVarUint(bytes, propJson.length);
      for (let i = 0; i < propJson.length; i++) bytes.push(propJson[i]);
    }
  }

  return Uint8Array.from(bytes);
}

/**
 * Decodes and strictly schema-validates an untrusted binary CRDT delta packet.
 * Never throws on malformed/fuzzed bytes; returns { ok: false, code, error }.
 */
export function decodeCompactDelta(packetBytes) {
  try {
    if (!(packetBytes instanceof Uint8Array)) {
      return { ok: false, code: 'CRDT_NOT_UINT8ARRAY', error: 'Binary delta must be a Uint8Array' };
    }
    if (packetBytes.byteLength < 10 || packetBytes.byteLength > CRDT_MAX_DELTA_BYTES) {
      return { ok: false, code: 'CRDT_PACKET_BOUNDS', error: 'Packet size outside [10, 4096] byte bounds' };
    }
    if (
      packetBytes[0] !== DELTA_MAGIC_0 ||
      packetBytes[1] !== DELTA_MAGIC_1 ||
      packetBytes[2] !== DELTA_MAGIC_2 ||
      packetBytes[3] !== DELTA_MAGIC_3
    ) {
      return { ok: false, code: 'CRDT_BAD_MAGIC', error: 'Invalid WLTR packet magic' };
    }
    if (packetBytes[4] !== DELTA_VERSION) {
      return { ok: false, code: 'CRDT_BAD_VERSION', error: `Unsupported delta version ${packetBytes[4]}` };
    }

    const state = { offset: 5 };
    const roomId = readShortStr(packetBytes, state, 32);
    const senderId = readShortStr(packetBytes, state, 64);
    if (!roomId || !senderId) {
      return { ok: false, code: 'CRDT_TRUNCATED_HEADER', error: 'Truncated header strings' };
    }
    const opCount = readVarUint(packetBytes, state);
    if (opCount === null || opCount < 1 || opCount > CRDT_MAX_OPS_PER_DELTA) {
      return { ok: false, code: 'CRDT_BAD_OP_COUNT', error: 'Invalid op count in binary delta' };
    }

    const ops = [];
    for (let i = 0; i < opCount; i++) {
      if (state.offset >= packetBytes.length) {
        return { ok: false, code: 'CRDT_TRUNCATED_OP', error: `Truncated op at index ${i}` };
      }
      const flags = packetBytes[state.offset++];
      if ((flags & 0xc0) !== 0) {
        return { ok: false, code: 'CRDT_BAD_FLAGS', error: 'Reserved flag bits set' };
      }
      const opType = CODE_TO_OP_TYPE[flags & 0x03];
      const hasPos = (flags & 4) !== 0;
      const hasKind = (flags & 8) !== 0;
      const hasProps = (flags & 16) !== 0;
      const samePeer = (flags & 32) !== 0;

      const counter = readVarUint(packetBytes, state);
      if (counter === null || counter < 1) {
        return { ok: false, code: 'CRDT_BAD_COUNTER', error: 'Invalid varint counter' };
      }
      const peerId = samePeer ? senderId : readShortStr(packetBytes, state, 64);
      const targetId = readShortStr(packetBytes, state, 64);
      if (!peerId || !targetId || state.offset >= packetBytes.length) {
        return { ok: false, code: 'CRDT_TRUNCATED_IDS', error: 'Truncated peerId or targetId' };
      }

      const parentTag = packetBytes[state.offset++];
      let newParentId = null;
      if (parentTag === 0) newParentId = CRDT_ROOT_ID;
      else if (parentTag === 1) newParentId = CRDT_TRASH_ID;
      else if (parentTag === 2) newParentId = '__KEEP__';
      else if (parentTag === 3) newParentId = readShortStr(packetBytes, state, 64);
      else return { ok: false, code: 'CRDT_BAD_PARENT_TAG', error: 'Unknown parent tag' };
      if (!newParentId) {
        return { ok: false, code: 'CRDT_TRUNCATED_PARENT', error: 'Truncated parentId' };
      }

      let meta = undefined;
      if (hasPos || hasKind || hasProps) {
        meta = {};
        if (hasPos) {
          const cx = readZigZag(packetBytes, state);
          const cy = readZigZag(packetBytes, state);
          const cz = readZigZag(packetBytes, state);
          if (cx === null || cy === null || cz === null) {
            return { ok: false, code: 'CRDT_TRUNCATED_COORDS', error: 'Truncated coordinates' };
          }
          meta.cell = [cx, cy, cz];
        }
        if (hasKind) {
          const kind = readShortStr(packetBytes, state, 40);
          if (!kind) return { ok: false, code: 'CRDT_TRUNCATED_KIND', error: 'Truncated kind' };
          meta.kind = kind;
        }
        if (hasProps) {
          const propLen = readVarUint(packetBytes, state);
          if (propLen === null || propLen > 1024 || state.offset + propLen > packetBytes.length) {
            return { ok: false, code: 'CRDT_BAD_PROPS_LEN', error: 'Invalid props byte length' };
          }
          const jsonStr = utf8Decoder.decode(packetBytes.subarray(state.offset, state.offset + propLen));
          state.offset += propLen;
          meta.props = JSON.parse(jsonStr);
        }
      }

      ops.push({
        counter,
        peer_id: peerId,
        op_type: opType,
        target_id: targetId,
        new_parent_id: newParentId,
        ...(meta ? { meta } : {}),
      });
    }

    if (state.offset !== packetBytes.length) {
      return { ok: false, code: 'CRDT_TRAILING_BYTES', error: 'Unexpected trailing bytes in packet' };
    }

    return validateCrdtDeltaEnvelope({
      room_id: roomId,
      sender_id: senderId,
      ops,
    });
  } catch (err) {
    return {
      ok: false,
      code: 'CRDT_DECODE_REJECTED',
      error: err instanceof Error ? err.message : 'Malformed binary delta',
    };
  }
}

function zobristWord64(text) {
  const digest = createHash('sha256').update(text, 'utf8').digest();
  return digest.readBigUInt64LE(0);
}

/**
 * Schema-Validated Kleppmann Movable-Tree CRDT for #room= WebRTC WishGraph sector trees.
 */
export class WishGraphLoroTreeCrdt {
  constructor({ peerId = 'peer_local', roomId = 'COOP1' } = {}) {
    if (!PEER_ID_RE.test(peerId)) {
      throw new Error(`Invalid CRDT peerId "${peerId}"`);
    }
    if (!ROOM_ID_RE.test(roomId)) {
      throw new Error(`Invalid CRDT roomId "${roomId}"`);
    }
    this.peerId = peerId;
    this.roomId = roomId;
    this.clock = 0;
    this.tree = new Map();
    this.opLog = [];
    this.seenOpIds = new Set();
    this.appliedCursor = 0;
    this.pinnedCheckpoint = null; // null = HEAD, else { counter, peerId }
    this._initRoots();
  }

  _initRoots() {
    this.tree.clear();
    this.tree.set(CRDT_ROOT_ID, {
      id: CRDT_ROOT_ID,
      parentId: null,
      meta: { pos_mm: [0, 0, 0], kind: 'root', props: {} },
    });
    this.tree.set(CRDT_TRASH_ID, {
      id: CRDT_TRASH_ID,
      parentId: null,
      meta: { pos_mm: [0, 0, 0], kind: 'trash', props: {} },
    });
  }

  isAncestor(candidateAncestorId, nodeId) {
    let cur = nodeId;
    let hops = 0;
    const limit = this.tree.size + 2;
    while (cur !== null && cur !== undefined && hops <= limit) {
      if (cur === candidateAncestorId) return true;
      const node = this.tree.get(cur);
      cur = node ? node.parentId : null;
      hops++;
    }
    return false;
  }

  hasCycle() {
    const limit = this.tree.size + 1;
    for (const [id, node] of this.tree.entries()) {
      let cur = node.parentId;
      let hops = 0;
      while (cur !== null && cur !== undefined) {
        if (cur === id || hops > limit) return true;
        const p = this.tree.get(cur);
        cur = p ? p.parentId : null;
        hops++;
      }
    }
    return false;
  }

  _doOp(entry) {
    const targetId = entry.target_id;
    const existing = this.tree.get(targetId);
    const targetExisted = Boolean(existing);
    const prevParentId = targetExisted ? existing.parentId : null;
    const prevMeta = targetExisted ? cloneMeta(existing.meta) : null;

    let resolvedParent = entry.new_parent_id;
    if (entry.op_type === 'delete') {
      resolvedParent = CRDT_TRASH_ID;
    } else if (resolvedParent === '__KEEP__') {
      resolvedParent = targetExisted ? existing.parentId : CRDT_ROOT_ID;
    }

    // Cycle-prevention invariant: skip move if targetId === resolvedParent or targetId is an ancestor of resolvedParent
    if (
      targetId === CRDT_ROOT_ID ||
      targetId === CRDT_TRASH_ID ||
      targetId === resolvedParent ||
      (resolvedParent !== null && this.isAncestor(targetId, resolvedParent))
    ) {
      entry._effect = {
        applied: false,
        cycleSkipped: true,
        targetExisted,
        prevParentId,
        prevMeta,
        parentAutoCreated: false,
        autoParentId: null,
      };
      return;
    }

    let parentAutoCreated = false;
    if (resolvedParent !== null && !this.tree.has(resolvedParent)) {
      this.tree.set(resolvedParent, {
        id: resolvedParent,
        parentId: null,
        meta: { pos_mm: [0, 0, 0], kind: 'sector', props: {} },
      });
      parentAutoCreated = true;
    }

    const baseMeta = prevMeta ? cloneMeta(prevMeta) : { pos_mm: [0, 0, 0], kind: 'entity', props: {} };
    if (entry.meta) {
      if (entry.meta.pos_mm) {
        baseMeta.pos_mm = [entry.meta.pos_mm[0], entry.meta.pos_mm[1], entry.meta.pos_mm[2]];
      }
      if (entry.meta.kind) {
        baseMeta.kind = entry.meta.kind;
      }
      if (entry.meta.props) {
        for (const k of Object.keys(entry.meta.props).sort()) {
          baseMeta.props[k] = entry.meta.props[k];
        }
      }
    }

    this.tree.set(targetId, {
      id: targetId,
      parentId: resolvedParent,
      meta: baseMeta,
    });

    entry._effect = {
      applied: true,
      cycleSkipped: false,
      targetExisted,
      prevParentId,
      prevMeta,
      parentAutoCreated,
      autoParentId: parentAutoCreated ? resolvedParent : null,
    };
  }

  _undoOp(entry) {
    const eff = entry._effect;
    if (!eff || !eff.applied) return;

    if (eff.targetExisted) {
      this.tree.set(entry.target_id, {
        id: entry.target_id,
        parentId: eff.prevParentId,
        meta: cloneMeta(eff.prevMeta),
      });
    } else {
      this.tree.delete(entry.target_id);
    }

    if (eff.parentAutoCreated && eff.autoParentId) {
      this.tree.delete(eff.autoParentId);
    }
  }

  _targetCursorForCheckpoint(checkpoint) {
    if (checkpoint === null || checkpoint === undefined) {
      return this.opLog.length;
    }
    const maxCounter = typeof checkpoint === 'number' ? checkpoint : checkpoint.counter;
    const maxPeer = typeof checkpoint === 'number' ? '\uffff' : (checkpoint.peerId ?? '\uffff');
    let idx = 0;
    while (
      idx < this.opLog.length &&
      compareLamport(this.opLog[idx].counter, this.opLog[idx].peer_id, maxCounter, maxPeer) <= 0
    ) {
      idx++;
    }
    return idx;
  }

  _insertValidatedOp(op) {
    const opKey = `${op.counter}:${op.peer_id}`;
    if (this.seenOpIds.has(opKey)) {
      return { duplicate: true, cycleSkipped: false };
    }
    this.seenOpIds.add(opKey);
    if (op.counter > this.clock) {
      this.clock = op.counter;
    }

    // Binary search insertion point in ascending Lamport (counter, peer_id) order
    let lo = 0;
    let hi = this.opLog.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const cmp = compareLamport(
        this.opLog[mid].counter,
        this.opLog[mid].peer_id,
        op.counter,
        op.peer_id
      );
      if (cmp < 0) lo = mid + 1;
      else hi = mid;
    }
    const insertIdx = lo;

    // Unwind any applied operations after insertIdx
    while (this.appliedCursor > insertIdx) {
      this.appliedCursor--;
      this._undoOp(this.opLog[this.appliedCursor]);
    }

    const logEntry = {
      counter: op.counter,
      peer_id: op.peer_id,
      op_type: op.op_type,
      target_id: op.target_id,
      new_parent_id: op.new_parent_id,
      meta: op.meta,
      _effect: null,
    };
    this.opLog.splice(insertIdx, 0, logEntry);

    const desiredCursor = this._targetCursorForCheckpoint(this.pinnedCheckpoint);
    while (this.appliedCursor < desiredCursor) {
      this._doOp(this.opLog[this.appliedCursor]);
      this.appliedCursor++;
    }

    return {
      duplicate: false,
      cycleSkipped: Boolean(logEntry._effect && logEntry._effect.cycleSkipped),
    };
  }

  _emitLocalOp(opType, targetId, newParentId, rawMeta) {
    if (this.pinnedCheckpoint !== null) {
      this.timeTravelToHead();
    }
    const nextCounter = this.clock + 1;
    const envelope = {
      room_id: this.roomId,
      sender_id: this.peerId,
      ops: [
        {
          counter: nextCounter,
          peer_id: this.peerId,
          op_type: opType,
          target_id: targetId,
          new_parent_id: newParentId,
          ...(rawMeta !== undefined ? { meta: rawMeta } : {}),
        },
      ],
    };
    const checked = validateCrdtDeltaEnvelope(envelope);
    if (!checked.ok) {
      return checked;
    }
    const op = checked.value.ops[0];
    const res = this._insertValidatedOp(op);
    const binaryDelta = encodeCompactDelta(checked.value);
    return {
      ok: true,
      op,
      envelope: checked.value,
      deltaBytes: binaryDelta,
      byteLength: binaryDelta.byteLength,
      cycleSkipped: res.cycleSkipped,
      lamport: { counter: op.counter, peerId: op.peer_id },
    };
  }

  createNode(targetId, parentId = CRDT_ROOT_ID, meta = { pos_mm: [0, 0, 0], kind: 'entity' }) {
    return this._emitLocalOp('create', targetId, parentId, meta);
  }

  move(targetId, newParentId, meta = undefined) {
    return this._emitLocalOp('move', targetId, newParentId, meta);
  }

  updateNode(targetId, meta) {
    return this._emitLocalOp('update', targetId, '__KEEP__', meta);
  }

  deleteNode(targetId) {
    return this._emitLocalOp('delete', targetId, CRDT_TRASH_ID, undefined);
  }

  /**
   * Applies an untrusted P2P delta (binary Uint8Array or JSON object) behind the strict Schema Firewall.
   */
  applyRemoteDelta(rawPacketOrEnvelope) {
    try {
      const checked =
        rawPacketOrEnvelope instanceof Uint8Array
          ? decodeCompactDelta(rawPacketOrEnvelope)
          : validateCrdtDeltaEnvelope(rawPacketOrEnvelope);
      if (!checked.ok) {
        return checked;
      }
      if (checked.value.room_id !== this.roomId) {
        return {
          ok: false,
          code: 'CRDT_ROOM_MISMATCH',
          error: `Delta room "${checked.value.room_id}" != local room "${this.roomId}"`,
        };
      }

      let appliedCount = 0;
      let duplicateCount = 0;
      let cycleSkippedCount = 0;
      for (const op of checked.value.ops) {
        const r = this._insertValidatedOp(op);
        if (r.duplicate) duplicateCount++;
        else appliedCount++;
        if (r.cycleSkipped) cycleSkippedCount++;
      }

      return {
        ok: true,
        appliedCount,
        duplicateCount,
        cycleSkippedCount,
        clock: this.clock,
      };
    } catch (err) {
      return {
        ok: false,
        code: 'CRDT_REMOTE_REJECTED',
        error: err instanceof Error ? err.message : 'Untrusted delta rejected',
      };
    }
  }

  /**
   * Time-travel undo/redo to any Lamport checkpoint t (number counter or { counter, peerId }).
   */
  timeTravelTo(checkpoint) {
    if (checkpoint === null || checkpoint === undefined) {
      return this.timeTravelToHead();
    }
    if (typeof checkpoint === 'number') {
      if (!Number.isSafeInteger(checkpoint) || checkpoint < 0) {
        return { ok: false, code: 'CRDT_BAD_CHECKPOINT', error: 'Checkpoint counter must be >= 0 integer' };
      }
      this.pinnedCheckpoint = { counter: checkpoint, peerId: '\uffff' };
    } else if (typeof checkpoint === 'object' && Number.isSafeInteger(checkpoint.counter) && checkpoint.counter >= 0) {
      this.pinnedCheckpoint = {
        counter: checkpoint.counter,
        peerId: typeof checkpoint.peerId === 'string' ? checkpoint.peerId : '\uffff',
      };
    } else {
      return { ok: false, code: 'CRDT_BAD_CHECKPOINT', error: 'Invalid checkpoint descriptor' };
    }

    const targetCursor = this._targetCursorForCheckpoint(this.pinnedCheckpoint);
    while (this.appliedCursor > targetCursor) {
      this.appliedCursor--;
      this._undoOp(this.opLog[this.appliedCursor]);
    }
    while (this.appliedCursor < targetCursor) {
      this._doOp(this.opLog[this.appliedCursor]);
      this.appliedCursor++;
    }
    return {
      ok: true,
      appliedOps: this.appliedCursor,
      totalOps: this.opLog.length,
      treeHash: this.treeHashSha256(),
      zobristHex: this.treeZobristHex(),
    };
  }

  timeTravelToHead() {
    this.pinnedCheckpoint = null;
    while (this.appliedCursor < this.opLog.length) {
      this._doOp(this.opLog[this.appliedCursor]);
      this.appliedCursor++;
    }
    return {
      ok: true,
      appliedOps: this.appliedCursor,
      totalOps: this.opLog.length,
      treeHash: this.treeHashSha256(),
      zobristHex: this.treeZobristHex(),
    };
  }

  _rootDomainOf(nodeId) {
    let cur = nodeId;
    let hops = 0;
    const limit = this.tree.size + 1;
    while (cur !== null && cur !== undefined && hops <= limit) {
      if (cur === CRDT_ROOT_ID) return CRDT_ROOT_ID;
      if (cur === CRDT_TRASH_ID) return CRDT_TRASH_ID;
      const n = this.tree.get(cur);
      cur = n ? n.parentId : null;
      hops++;
    }
    return 'DETACHED';
  }

  snapshotCanonical() {
    const ids = [...this.tree.keys()].sort();
    const nodes = [];
    for (const id of ids) {
      if (id === CRDT_ROOT_ID || id === CRDT_TRASH_ID) continue;
      const n = this.tree.get(id);
      const sortedProps = {};
      for (const k of Object.keys(n.meta.props || {}).sort()) {
        sortedProps[k] = n.meta.props[k];
      }
      nodes.push({
        id: n.id,
        parent_id: n.parentId,
        domain: this._rootDomainOf(n.id),
        kind: n.meta.kind,
        pos_mm: [n.meta.pos_mm[0], n.meta.pos_mm[1], n.meta.pos_mm[2]],
        props: sortedProps,
      });
    }
    return nodes;
  }

  getActiveNodes() {
    return this.snapshotCanonical().filter((n) => n.domain === CRDT_ROOT_ID);
  }

  treeZobristHex() {
    let acc = 0n;
    for (const n of this.snapshotCanonical()) {
      acc ^= zobristWord64(
        `${n.id}|${n.parent_id}|${n.domain}|${n.kind}|${n.pos_mm[0]},${n.pos_mm[1]},${n.pos_mm[2]}|${JSON.stringify(n.props)}`
      );
    }
    return acc.toString(16).padStart(16, '0');
  }

  treeHashSha256() {
    const canonical = JSON.stringify(this.snapshotCanonical());
    return createHash('sha256').update(canonical, 'utf8').digest('hex');
  }
}

// ============================================================================
// DELIVERABLE 1B: Augur <= 35 KB Integer-Only Bitwise-AND Reservoir Predictor
// STRICT ZERO-FLOAT & ZERO-MULTIPLY SECTION:
// Only Int32Array / Int16Array / Uint32Array / Uint8Array, +, -, <<, >>, >>>, ^, &, |
// ============================================================================

const CLASS_DGX = new Int32Array([
  0,  0,  1,  1,  1,  0, -1, -1, -1,  0,  2,  0, -2,  2,  2, -2,
]);
const CLASS_DGZ = new Int32Array([
  0, -1, -1,  0,  1,  1,  1,  0, -1, -2,  0,  2,  0, -1,  1, -1,
]);

function rotl32Int(x, r) {
  return ((x << r) | (x >>> (32 - r))) >>> 0;
}

function xorshift32Int(seed) {
  let h = seed | 0;
  if (h === 0) h = 0x6d2b79f5;
  h ^= h << 13;
  h ^= h >>> 17;
  h ^= h << 5;
  return h >>> 0;
}

function divFloor334Int(cellCoord) {
  let rem = cellCoord | 0;
  let q = 0;
  if (rem >= 0) {
    for (let k = 14; k >= 0; k = (k - 1) | 0) {
      const step = 334 << k;
      if (rem >= step) {
        rem = (rem - step) | 0;
        q = (q + (1 << k)) | 0;
      }
    }
  } else {
    let neg = -rem;
    for (let k = 14; k >= 0; k = (k - 1) | 0) {
      const step = 334 << k;
      if (neg > step) {
        neg = (neg - step) | 0;
        q = (q - (1 << k)) | 0;
      }
    }
    q = (q - 1) | 0;
    rem = (334 - neg) | 0;
  }
  return { q, rem };
}

function divFloor750Int(mmCoord) {
  let rem = mmCoord | 0;
  let q = 0;
  if (rem >= 0) {
    for (let k = 20; k >= 0; k = (k - 1) | 0) {
      const step = 750 << k;
      if (rem >= step) {
        rem = (rem - step) | 0;
        q = (q + (1 << k)) | 0;
      }
    }
  } else {
    let neg = -rem;
    for (let k = 20; k >= 0; k = (k - 1) | 0) {
      const step = 750 << k;
      if (neg > step) {
        neg = (neg - step) | 0;
        q = (q - (1 << k)) | 0;
      }
    }
    q = (q - 1) | 0;
  }
  return q;
}

function quantizeVelBucketInt(vCells) {
  if (vCells < -54) return 0;
  if (vCells < -18) return 1;
  if (vCells < -3) return 2;
  if (vCells <= 3) return 3;
  if (vCells <= 18) return 4;
  if (vCells <= 54) return 5;
  return 6;
}

function quantizeSubZoneInt(subCell) {
  if (subCell < 56) return 0;
  if (subCell < 112) return 1;
  if (subCell < 222) return 2;
  if (subCell < 278) return 3;
  return 4;
}

function quantizeAccBucketInt(dv) {
  if (dv < -6) return 0;
  if (dv > 6) return 2;
  return 1;
}

function clampDeltaSectorInt(d) {
  if (d < -2) return 0;
  if (d > 2) return 4;
  return (d + 2) | 0;
}

function matchClassIndexInt(dGx, dGz) {
  for (let c = 1; c < 16; c = (c + 1) | 0) {
    if (CLASS_DGX[c] === dGx && CLASS_DGZ[c] === dGz) {
      return c;
    }
  }
  return -1;
}

export class AugurBitwiseSectorPredictor {
  constructor() {
    // Total TypedArray memory = 32768 + 32 + 256 + 1024 + 128 + 128 + 64 + 64 + 64 = 34,528 bytes (<= 35,840 B)
    this.readoutWeights = new Int16Array(1 << 14);
    this.classBias = new Int16Array(16);
    this.rawLagPlanes = new Uint32Array(1 << 6);
    this.delayedResRing = new Uint32Array(1 << 8);
    this.activeResPlane = new Uint32Array(32);
    this.historyCoords = new Int32Array(1 << 5);
    this.scratchScores = new Int32Array(16);
    this.scratchOrder = new Int32Array(16);
    this.regs = new Int32Array(16);
    this.reset();
  }

  reset() {
    this.readoutWeights.fill(0);
    this.classBias.fill(0);
    this.rawLagPlanes.fill(0);
    this.delayedResRing.fill(0);
    this.activeResPlane.fill(0);
    this.historyCoords.fill(0);
    this.scratchScores.fill(0);
    this.scratchOrder.fill(0);
    this.regs.fill(0);
    this._seedKinematicPriors();
  }

  _seedKinematicPriors() {
    // Class 0 is stay-in-sector baseline; classes 1..8 are 8-neighbors
    this.classBias[0] = 72;
    for (let c = 1; c < 9; c = (c + 1) | 0) {
      this.classBias[c] = -24;
    }
    for (let c = 9; c < 16; c = (c + 1) | 0) {
      this.classBias[c] = -96;
    }

    // Words 0..1 encode X-axis (subX in 0..4, vxB in 0..6) -> bit index in [0..63]
    for (let sx = 0; sx < 5; sx = (sx + 1) | 0) {
      for (let vxB = 0; vxB < 7; vxB = (vxB + 1) | 0) {
        const bitX = ((sx << 3) + vxB) & 63;
        const rowX = bitX << 4;
        if (vxB >= 5 && sx >= 3) {
          this.readoutWeights[rowX + 3] = 150;
          this.readoutWeights[rowX + 2] = 44;
          this.readoutWeights[rowX + 4] = 44;
          this.readoutWeights[rowX + 0] = -80;
        } else if (vxB <= 1 && sx <= 1) {
          this.readoutWeights[rowX + 7] = 150;
          this.readoutWeights[rowX + 6] = 44;
          this.readoutWeights[rowX + 8] = 44;
          this.readoutWeights[rowX + 0] = -80;
        } else if (vxB === 3 && sx === 2) {
          this.readoutWeights[rowX + 0] = 64;
        }
      }
    }

    // Words 2..3 encode Z-axis (subZ in 0..4, vzB in 0..6) -> bit index in [64..127]
    for (let sz = 0; sz < 5; sz = (sz + 1) | 0) {
      for (let vzB = 0; vzB < 7; vzB = (vzB + 1) | 0) {
        const bitZ = (64 + (sz << 3) + vzB) | 0;
        const rowZ = bitZ << 4;
        if (vzB >= 5 && sz >= 3) {
          this.readoutWeights[rowZ + 5] = 150;
          this.readoutWeights[rowZ + 4] = 44;
          this.readoutWeights[rowZ + 6] = 44;
          this.readoutWeights[rowZ + 0] = -80;
        } else if (vzB <= 1 && sz <= 1) {
          this.readoutWeights[rowZ + 1] = 150;
          this.readoutWeights[rowZ + 2] = 44;
          this.readoutWeights[rowZ + 8] = 44;
          this.readoutWeights[rowZ + 0] = -80;
        } else if (vzB === 3 && sz === 2) {
          this.readoutWeights[rowZ + 0] = 64;
        }
      }
    }
  }

  byteLength() {
    let sum = 0;
    sum = (sum + this.readoutWeights.byteLength) | 0;
    sum = (sum + this.classBias.byteLength) | 0;
    sum = (sum + this.rawLagPlanes.byteLength) | 0;
    sum = (sum + this.delayedResRing.byteLength) | 0;
    sum = (sum + this.activeResPlane.byteLength) | 0;
    sum = (sum + this.historyCoords.byteLength) | 0;
    sum = (sum + this.scratchScores.byteLength) | 0;
    sum = (sum + this.scratchOrder.byteLength) | 0;
    sum = (sum + this.regs.byteLength) | 0;
    return sum;
  }

  stateChecksumHex() {
    let acc = 0x811c9dc5 >>> 0;
    for (let i = 0; i < this.readoutWeights.length; i = (i + 1) | 0) {
      acc = xorshift32Int((acc ^ (this.readoutWeights[i] & 0xffff)) + i);
    }
    for (let i = 0; i < this.classBias.length; i = (i + 1) | 0) {
      acc = xorshift32Int(acc ^ (this.classBias[i] & 0xffff));
    }
    for (let i = 0; i < this.rawLagPlanes.length; i = (i + 1) | 0) {
      acc = xorshift32Int(acc ^ this.rawLagPlanes[i]);
    }
    for (let i = 0; i < this.activeResPlane.length; i = (i + 1) | 0) {
      acc = xorshift32Int(acc ^ this.activeResPlane[i]);
    }
    for (let i = 0; i < this.regs.length; i = (i + 1) | 0) {
      acc = xorshift32Int(acc ^ (this.regs[i] >>> 0));
    }
    const hexChars = '0123456789abcdef';
    let out = '';
    for (let s = 28; s >= 0; s = (s - 4) | 0) {
      const nib = (acc >>> s) & 15;
      out += hexChars[nib];
    }
    return out;
  }

  _scorePlaneIntoScratch(planeWords, baseOffset) {
    for (let c = 0; c < 16; c = (c + 1) | 0) {
      this.scratchScores[c] = this.classBias[c];
    }
    for (let w = 0; w < 32; w = (w + 1) | 0) {
      let word = planeWords[(baseOffset + w) | 0] >>> 0;
      const wordBitBase = w << 5;
      for (let b = 0; b < 32 && word !== 0; b = (b + 1) | 0) {
        if ((word & 1) !== 0) {
          const wRow = (wordBitBase + b) << 4;
          for (let c = 0; c < 16; c = (c + 1) | 0) {
            this.scratchScores[c] = (this.scratchScores[c] + this.readoutWeights[(wRow + c) | 0]) | 0;
          }
        }
        word >>>= 1;
      }
    }
  }

  _applySaturatingUpdate(ringBase, targetMask, posStep, negStep) {
    this._scorePlaneIntoScratch(this.delayedResRing, ringBase);

    for (let c = 0; c < 16; c = (c + 1) | 0) {
      const isPos = (targetMask >>> c) & 1;
      const sc = this.scratchScores[c];
      let delta = 0;
      if (isPos === 1) {
        if (sc < 380) delta = posStep;
      } else {
        if (sc > 0) delta = -((negStep + (negStep >> 1)) | 0);
        else if (sc > -220) delta = -negStep;
      }
      if (delta === 0) continue;

      let nextBias = (this.classBias[c] + (delta >> 2)) | 0;
      if (nextBias > 2048) nextBias = 2048;
      if (nextBias < -2048) nextBias = -2048;
      this.classBias[c] = nextBias;

      for (let w = 0; w < 32; w = (w + 1) | 0) {
        let word = this.delayedResRing[(ringBase + w) | 0] >>> 0;
        const wordBitBase = w << 5;
        for (let b = 0; b < 32 && word !== 0; b = (b + 1) | 0) {
          if ((word & 1) !== 0) {
            const idx = (((wordBitBase + b) << 4) + c) | 0;
            let nw = (this.readoutWeights[idx] + delta) | 0;
            if (nw > 4096) nw = 4096;
            if (nw < -4096) nw = -4096;
            this.readoutWeights[idx] = nw;
          }
          word >>>= 1;
        }
      }
    }
    this.regs[8] = (this.regs[8] + 1) | 0;
  }

  observePositionMm(xMm, zMm) {
    const cellX = divFloor750Int(xMm | 0);
    const cellZ = divFloor750Int(zMm | 0);
    return this.observeCell(cellX, cellZ);
  }

  // Observes an integer 750 mm global grid cell (cellX, cellZ), runs causal delayed
  // reservoir updates, advances the 4-lag bitwise-AND planes, and returns current state.
  observeCell(rawCellX, rawCellZ) {
    const cellX = rawCellX | 0;
    const cellZ = rawCellZ | 0;
    const divX = divFloor334Int(cellX);
    const divZ = divFloor334Int(cellZ);
    const gx = divX.q;
    const gz = divZ.q;
    const subX = divX.rem;
    const subZ = divZ.rem;

    const tick = this.regs[0];
    const isInit = this.regs[1];

    const prevGx = isInit === 1 ? this.regs[2] : gx;
    const prevGz = isInit === 1 ? this.regs[3] : gz;
    const prevCellX = isInit === 1 ? this.regs[4] : cellX;
    const prevCellZ = isInit === 1 ? this.regs[5] : cellZ;
    const prevVx = isInit === 1 ? this.regs[6] : 0;
    const prevVz = isInit === 1 ? this.regs[7] : 0;

    const vx = (cellX - prevCellX) | 0;
    const vz = (cellZ - prevCellZ) | 0;
    const ax = (vx - prevVx) | 0;
    const az = (vz - prevVz) | 0;

    const slotNow = tick & 7;
    const histBaseNow = slotNow << 2;
    this.historyCoords[histBaseNow] = gx;
    this.historyCoords[(histBaseNow + 1) | 0] = gz;
    this.historyCoords[(histBaseNow + 2) | 0] = cellX;
    this.historyCoords[(histBaseNow + 3) | 0] = cellZ;

    // 1. Causal delayed supervision for origin t0 = tick - 5 over window [t0+3, t0+4, t0+5]
    if (tick >= 5) {
      const t0 = (tick - 5) | 0;
      const slot0 = t0 & 7;
      const hb0 = slot0 << 2;
      const baseGx = this.historyCoords[hb0];
      const baseGz = this.historyCoords[(hb0 + 1) | 0];
      let mask = 0;
      for (let h = 3; h <= 5; h = (h + 1) | 0) {
        const th = (t0 + h) | 0;
        const hbh = (th & 7) << 2;
        const dGx = (this.historyCoords[hbh] - baseGx) | 0;
        const dGz = (this.historyCoords[(hbh + 1) | 0] - baseGz) | 0;
        if (dGx !== 0 || dGz !== 0) {
          const cls = matchClassIndexInt(dGx, dGz);
          if (cls > 0) {
            mask |= 1 << cls;
          }
        }
      }
      if (mask === 0) {
        mask = 1;
      }
      this._applySaturatingUpdate(slot0 << 5, mask, 14, 10);
    }

    // Fast 3-step causal reinforcement when a sector crossing has already occurred at t - 3
    if (tick >= 3) {
      const tFast = (tick - 3) | 0;
      const slotF = tFast & 7;
      const hbF = slotF << 2;
      const fDx = (gx - this.historyCoords[hbF]) | 0;
      const fDz = (gz - this.historyCoords[(hbF + 1) | 0]) | 0;
      if (fDx !== 0 || fDz !== 0) {
        const clsF = matchClassIndexInt(fDx, fDz);
        if (clsF > 0) {
          this._applySaturatingUpdate(slotF << 5, 1 << clsF, 6, 2);
        }
      }
    }

    // 2. Quantize kinematic & sub-sector tokens
    const dGxTok = clampDeltaSectorInt((gx - prevGx) | 0);
    const dGzTok = clampDeltaSectorInt((gz - prevGz) | 0);
    const vxB = quantizeVelBucketInt(vx);
    const vzB = quantizeVelBucketInt(vz);
    const sxB = quantizeSubZoneInt(subX);
    const szB = quantizeSubZoneInt(subZ);
    const axB = quantizeAccBucketInt(ax);
    const azB = quantizeAccBucketInt(az);
    const locGx = gx & 3;
    const locGz = gz & 3;

    // Shift rawLagPlanes down: lag3 <- lag2 <- lag1 <- lag0 (each lag slot has 16 words: 8 P + 8 Q)
    for (let idx = 47; idx >= 0; idx = (idx - 1) | 0) {
      this.rawLagPlanes[(idx + 16) | 0] = this.rawLagPlanes[idx];
    }

    const packedKin =
      (dGxTok ^
        (dGzTok << 3) ^
        (vxB << 6) ^
        (vzB << 9) ^
        (sxB << 12) ^
        (szB << 15) ^
        (axB << 18) ^
        (azB << 20)) |
      0;
    const packedSpatial =
      (locGx ^
        (locGz << 2) ^
        (sxB << 4) ^
        (szB << 7) ^
        (vxB << 10) ^
        (vzB << 13) ^
        (dGxTok << 16) ^
        (dGzTok << 19)) |
      0;

    let seedP = (packedKin ^ 0x9e3779b9) | 0;
    let seedQ = (packedSpatial ^ 0x517cc1b7) | 0;
    for (let w = 0; w < 8; w = (w + 1) | 0) {
      seedP = xorshift32Int((seedP + (w << 8) + 0x1357) | 0);
      seedQ = xorshift32Int((seedQ + (w << 9) + 0x2468) | 0);
      this.rawLagPlanes[w] = seedP;
      this.rawLagPlanes[(8 + w) | 0] = seedQ;
    }

    // 3. Construct 1024-bit (32-word) reservoir state via sparse projections + multi-lag Bitwise-AND
    this.activeResPlane.fill(0);

    // Words 0..3: Direct axis-boundary sparse bits
    const bitX = ((sxB << 3) + vxB) & 63;
    const bitZ = ((szB << 3) + vzB) & 63;
    this.activeResPlane[bitX >>> 5] |= (1 << (bitX & 31)) >>> 0;
    this.activeResPlane[(2 + (bitZ >>> 5)) | 0] |= (1 << (bitZ & 31)) >>> 0;

    // Words 4..7: Joint 2D sub-zone + velocity + acceleration sparse shift-XOR hashes (8 active bits)
    let jointH = xorshift32Int((packedKin ^ 0x27d4eb2f) | 0);
    for (let j = 0; j < 8; j = (j + 1) | 0) {
      jointH = xorshift32Int((jointH + j + 17) | 0);
      const bIdx = jointH & 127;
      this.activeResPlane[(4 + (bIdx >>> 5)) | 0] |= (1 << (bIdx & 31)) >>> 0;
    }

    // Words 8..15: Order-2 quadratic lag Bitwise-AND (plane_t & rot(plane_{t-1}))
    for (let w = 0; w < 8; w = (w + 1) | 0) {
      const p0 = this.rawLagPlanes[w];
      const p1 = this.rawLagPlanes[(16 + w) | 0];
      const p0Next = this.rawLagPlanes[(w + 1) & 7];
      this.activeResPlane[(8 + w) | 0] = (p0 & rotl32Int(p1, 5) & rotl32Int(p0Next, 11)) >>> 0;
    }

    // Words 16..23: Order-3 cubic lag Bitwise-AND (plane_t & plane_{t-1} & plane_{t-2})
    for (let w = 0; w < 8; w = (w + 1) | 0) {
      const p0 = this.rawLagPlanes[w];
      const p1 = this.rawLagPlanes[(16 + w) | 0];
      const p2 = this.rawLagPlanes[(32 + w) | 0];
      this.activeResPlane[(16 + w) | 0] = (p0 & rotl32Int(p1, 7) & rotl32Int(p2, 15)) >>> 0;
    }

    // Words 24..27: Order-4 quartic lag Bitwise-AND (k = 1, 2, 3, 4)
    for (let w = 0; w < 4; w = (w + 1) | 0) {
      const p0 = this.rawLagPlanes[w];
      const p1 = this.rawLagPlanes[(16 + w) | 0];
      const p2 = this.rawLagPlanes[(32 + w) | 0];
      const p3 = this.rawLagPlanes[(48 + w) | 0];
      this.activeResPlane[(24 + w) | 0] =
        (p0 & rotl32Int(p1, 3) & rotl32Int(p2, 9) & rotl32Int(p3, 19)) >>> 0;
    }

    // Words 28..31: Order-3 spatial-regime Bitwise-AND (Q_t & Q_{t-1} & Q_{t-2})
    for (let w = 0; w < 4; w = (w + 1) | 0) {
      const q0 = this.rawLagPlanes[(8 + w) | 0];
      const q1 = this.rawLagPlanes[(24 + w) | 0];
      const q2 = this.rawLagPlanes[(40 + w) | 0];
      this.activeResPlane[(28 + w) | 0] = (q0 & rotl32Int(q1, 7) & rotl32Int(q2, 17)) >>> 0;
    }

    const ringOutBase = slotNow << 5;
    for (let w = 0; w < 32; w = (w + 1) | 0) {
      this.delayedResRing[(ringOutBase + w) | 0] = this.activeResPlane[w];
    }

    this.regs[0] = (tick + 1) | 0;
    this.regs[1] = 1;
    this.regs[2] = gx;
    this.regs[3] = gz;
    this.regs[4] = cellX;
    this.regs[5] = cellZ;
    this.regs[6] = vx;
    this.regs[7] = vz;

    return { sectorX: gx, sectorZ: gz, subCellX: subX, subCellZ: subZ };
  }

  // Predicts the next 1..3 upcoming 250.5 m sectors (3-5 s ahead) using pure integer scores.
  // When allowDwellAbstain is true, returns [] if the dwell counter strongly dominates.
  predictNextSectors({ maxSectors = 3, minSectors = 1, allowDwellAbstain = false } = {}) {
    const gx = this.regs[2];
    const gz = this.regs[3];
    const cap = maxSectors < 1 ? 1 : maxSectors > 3 ? 3 : maxSectors | 0;
    const floorCount = allowDwellAbstain ? 0 : minSectors < 1 ? 1 : minSectors > cap ? cap : minSectors | 0;

    this._scorePlaneIntoScratch(this.activeResPlane, 0);
    const dwellScore = this.scratchScores[0];

    for (let i = 0; i < 15; i = (i + 1) | 0) {
      this.scratchOrder[i] = (i + 1) | 0;
    }
    // Simple integer insertion sort over classes 1..15 descending by score
    for (let i = 1; i < 15; i = (i + 1) | 0) {
      const keyCls = this.scratchOrder[i];
      const keyScore = this.scratchScores[keyCls];
      let j = (i - 1) | 0;
      while (j >= 0 && this.scratchScores[this.scratchOrder[j]] < keyScore) {
        this.scratchOrder[(j + 1) | 0] = this.scratchOrder[j];
        j = (j - 1) | 0;
      }
      this.scratchOrder[(j + 1) | 0] = keyCls;
    }

    const results = [];
    for (let rank = 0; rank < 15 && results.length < cap; rank = (rank + 1) | 0) {
      const cls = this.scratchOrder[rank];
      const sc = this.scratchScores[cls];
      const mustTake = results.length < floorCount;
      const confident =
        rank === 0
          ? sc > -16 && (sc + 48) >= dwellScore
          : sc > 64 && (sc + 16) >= dwellScore;
      if (mustTake || confident) {
        const px = (gx + CLASS_DGX[cls]) | 0;
        const pz = (gz + CLASS_DGZ[cls]) | 0;
        results.push({
          sectorX: px,
          sectorZ: pz,
          key: `${px},${pz}`,
          score: sc,
        });
      }
    }
    return results;
  }
}

// Baseline Naive Instantaneous Linear Extrapolation Sector Prefetcher (for Blocker D ablation).
// Extrapolates instantaneous velocity linearly across 3..5 s horizons plus forward heading fan.
export class NaiveLinearSectorExtrapolator {
  constructor() {
    this.initialized = false;
    this.prevCellX = 0;
    this.prevCellZ = 0;
    this.curCellX = 0;
    this.curCellZ = 0;
    this.vx = 0;
    this.vz = 0;
  }

  observeCell(cellX, cellZ) {
    const cx = cellX | 0;
    const cz = cellZ | 0;
    if (!this.initialized) {
      this.initialized = true;
      this.prevCellX = cx;
      this.prevCellZ = cz;
      this.curCellX = cx;
      this.curCellZ = cz;
      this.vx = 0;
      this.vz = 0;
    } else {
      this.prevCellX = this.curCellX;
      this.prevCellZ = this.curCellZ;
      this.curCellX = cx;
      this.curCellZ = cz;
      this.vx = cx - this.prevCellX;
      this.vz = cz - this.prevCellZ;
    }
    const dx = divFloor334Int(cx);
    const dz = divFloor334Int(cz);
    return { sectorX: dx.q, sectorZ: dz.q };
  }

  predictNextSectors({ maxSectors = 3 } = {}) {
    const curGx = divFloor334Int(this.curCellX).q;
    const curGz = divFloor334Int(this.curCellZ).q;
    const seen = new Set();
    const out = [];

    const addCandidate = (sx, sz) => {
      if (out.length >= maxSectors) return;
      if (sx === curGx && sz === curGz) return;
      const k = `${sx},${sz}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ sectorX: sx, sectorZ: sz, key: k });
    };

    for (const h of [3, 4, 5, 6]) {
      const projX = this.curCellX + this.vx * h;
      const projZ = this.curCellZ + this.vz * h;
      addCandidate(divFloor334Int(projX).q, divFloor334Int(projZ).q);
    }

    const dirX = this.vx > 2 ? 1 : this.vx < -2 ? -1 : 0;
    const dirZ = this.vz > 2 ? 1 : this.vz < -2 ? -1 : 0;
    if (dirX !== 0 || dirZ !== 0) {
      addCandidate(curGx + dirX, curGz + dirZ);
      if (dirX !== 0 && dirZ === 0) {
        addCandidate(curGx + dirX * 2, curGz);
        addCandidate(curGx + dirX, curGz + 1);
      } else if (dirZ !== 0 && dirX === 0) {
        addCandidate(curGx, curGz + dirZ * 2);
        addCandidate(curGx + 1, curGz + dirZ);
      } else {
        addCandidate(curGx + dirX, curGz);
        addCandidate(curGx, curGz + dirZ);
      }
    } else {
      addCandidate(curGx + 1, curGz);
    }

    return out;
  }
}
