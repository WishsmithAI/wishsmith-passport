// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport v1.8.0 — `#room=` QR Guest Pass & Pre-Arrival Snapshot Manager (`src/protocol/guest_pass_manager.mjs`)
 * Enforces Blueprint Phase C (`v1.8.0`) Co-Play Safety Guarantees:
 *   1. Ephemeral `#room=<ROOM>&pass=<TOKEN>` invite with compact deterministic QR matrix metadata.
 *   2. Explicit Host-Side Consent Queue (`pending_host_consent` -> guest has ZERO write/room privileges until approved).
 *   3. Automatic Pre-Arrival `BackupManager` SHA-256 + Zobrist world snapshot BEFORE admitting any guest.
 *   4. Dual-Xbox / multi-gamepad `device` slot isolation (`host = device 0`, `guest 1 = device 1`, ...).
 *   5. 1-Click Instant Revocation evicting the guest AND atomically rolling back to the pre-arrival world snapshot.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BackupManager } from '../core/backup_manager.mjs';
import { generatePassportId, isValidPassportId } from '../core/byos_vault.mjs';
import { VoxelWorld } from '../core/voxel_world.mjs';
import { RoomManager } from './room_manager.mjs';

/**
 * Generates a deterministic visual SVG QR-style finder + data matrix badge for local LAN/Tailnet `#room=` sharing
 * with zero external network calls or third-party dependencies.
 */
export function buildCompactQrBadgeSvg(inviteFragment, sizePx = 132) {
  const cells = 11;
  const digest = createHash('sha256').update(String(inviteFragment), 'utf8').digest();
  const cellPx = Math.floor(sizePx / cells);
  const rects = [];

  const isFinder = (r, c) =>
    (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);

  let bitIdx = 0;
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      let dark = false;
      if (isFinder(r, c)) {
        const lr = r >= cells - 3 ? r - (cells - 3) : r;
        const lc = c >= cells - 3 ? c - (cells - 3) : c;
        dark = lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1);
      } else {
        const byte = digest[Math.floor(bitIdx / 8) % digest.length];
        dark = ((byte >> (bitIdx % 8)) & 1) === 1;
        bitIdx++;
      }
      if (dark) {
        rects.push(`<rect x="${c * cellPx}" y="${r * cellPx}" width="${cellPx}" height="${cellPx}" fill="#0f172a"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cells * cellPx} ${cells * cellPx}" width="${sizePx}" height="${sizePx}"><rect width="100%" height="100%" fill="#f8fafc"/>${rects.join('')}</svg>`;
}

export class GuestPassManager {
  constructor({ backupManager, roomManager = new RoomManager() } = {}) {
    if (!backupManager) throw new Error('GuestPassManager requires a BackupManager instance');
    this.backupManager = backupManager;
    this.roomManager = roomManager;
    this.invites = new Map(); // token -> invite record
  }

  createGuestPass({ roomId = 'COOP1', hostPassportId, gameId = 'voxel_survival', ttlMs = 15 * 60 * 1000, maxGuests = 3 } = {}) {
    if (!isValidPassportId(hostPassportId)) {
      throw new Error(`Host must have a valid scoped pp_{26} passport_id, got "${hostPassportId}"`);
    }
    const normRoom = this.roomManager.normalizeRoomId(roomId);
    const token = `gp_${randomBytes(16).toString('hex')}`;
    const now = Date.now();
    const fragment = `#room=${normRoom}&pass=${token}`;

    // Ensure host occupies controller device 0 in the room
    this.roomManager.joinRoom({
      roomId: normRoom,
      peerId: hostPassportId,
      role: 'host_device_0',
      gameId,
    });

    const invite = {
      schema: 'wishsmith.guest_pass/1',
      token,
      room_id: normRoom,
      host_passport_id: hostPassportId,
      game_id: gameId,
      fragment,
      qr_svg: buildCompactQrBadgeSvg(fragment),
      created_at_ms: now,
      expires_at_ms: now + Math.max(5000, Number(ttlMs)),
      max_guests: Math.min(3, Math.max(1, Number(maxGuests))),
      revoked: false,
      pending_requests: new Map(), // guestPassportId -> { guestPassportId, callsign, requestedAt }
      approved_guests: new Map(),  // guestPassportId -> { guestPassportId, deviceIndex, preArrivalBackupId, yardBounds }
    };
    this.invites.set(token, invite);
    return {
      ok: true,
      token,
      room_id: normRoom,
      fragment,
      qr_svg: invite.qr_svg,
      expires_at: new Date(invite.expires_at_ms).toISOString(),
    };
  }

  requestGuestJoin({ token, guestPassportId, callsign = 'GuestExplorer', nowMs = Date.now() } = {}) {
    const invite = this.invites.get(token);
    if (!invite || invite.revoked) {
      return { ok: false, code: 'GUEST_PASS_REVOKED_OR_INVALID' };
    }
    if (nowMs > invite.expires_at_ms) {
      return { ok: false, code: 'GUEST_PASS_EXPIRED' };
    }
    if (!isValidPassportId(guestPassportId) || guestPassportId === invite.host_passport_id) {
      return { ok: false, code: 'INVALID_GUEST_PASSPORT_ID' };
    }
    if (invite.approved_guests.size >= invite.max_guests) {
      return { ok: false, code: 'ROOM_AT_CAPACITY' };
    }

    const safeCallsign = String(callsign || 'Guest').replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 20) || 'Guest';
    invite.pending_requests.set(guestPassportId, {
      guest_passport_id: guestPassportId,
      callsign: safeCallsign,
      requested_at: new Date(nowMs).toISOString(),
    });

    return {
      ok: true,
      status: 'pending_host_consent',
      admitted: false,
      room_id: invite.room_id,
      guest_passport_id: guestPassportId,
    };
  }

  /**
   * Host explicitly consents to guest arrival:
   *   1. Takes mandatory atomic SHA-256 + Zobrist pre-arrival world backup BEFORE admitting guest.
   *   2. Assigns isolated gamepad device index (device 1..3, never colliding with host device 0).
   *   3. Admits guest to RoomManager with isolated R2/R3 yard bounds.
   */
  approveGuestJoin({ token, hostPassportId, guestPassportId, world } = {}) {
    const invite = this.invites.get(token);
    if (!invite || invite.revoked) return { ok: false, code: 'GUEST_PASS_REVOKED_OR_INVALID' };
    if (hostPassportId !== invite.host_passport_id) return { ok: false, code: 'HOST_AUTH_MISMATCH' };
    if (!invite.pending_requests.has(guestPassportId)) return { ok: false, code: 'NO_PENDING_GUEST_REQUEST' };
    if (!world || typeof world.serialize !== 'function') return { ok: false, code: 'WORLD_INSTANCE_REQUIRED' };

    const backup = this.backupManager.createBackup(world, {
      reason: 'pre_guest_arrival',
      opId: guestPassportId.slice(0, 16),
      note: `Pre-arrival snapshot before admitting ${guestPassportId} to ${invite.room_id}`,
    });
    if (!backup.ok) {
      return { ok: false, code: 'PRE_ARRIVAL_BACKUP_FAILED', error: backup.error };
    }

    const deviceIndex = invite.approved_guests.size + 1; // Host = device 0, Guest 1 = device 1, ...
    const joined = this.roomManager.joinRoom({
      roomId: invite.room_id,
      peerId: guestPassportId,
      role: `guest_device_${deviceIndex}`,
      gameId: invite.game_id,
    });

    invite.pending_requests.delete(guestPassportId);
    const record = {
      guest_passport_id: guestPassportId,
      controller_device_index: deviceIndex,
      host_controller_device_index: 0,
      pre_arrival_backup_id: backup.id,
      pre_arrival_zobrist: backup.zobrist_hash,
      assigned_yard: joined.assigned_yard,
      approved_at: new Date().toISOString(),
    };
    invite.approved_guests.set(guestPassportId, record);

    return {
      ok: true,
      status: 'admitted',
      admitted: true,
      room_id: invite.room_id,
      ...record,
    };
  }

  /**
   * 1-Click Instant Revocation: invalidates invite/guest, evicts from RoomManager, and optionally
   * restores the exact verified pre-arrival BackupManager VoxelWorld snapshot.
   */
  revokeGuest({ token, hostPassportId, guestPassportId = null, rollbackWorld = true } = {}) {
    const invite = this.invites.get(token);
    if (!invite) return { ok: false, code: 'INVITE_NOT_FOUND' };
    if (hostPassportId !== invite.host_passport_id) return { ok: false, code: 'HOST_AUTH_MISMATCH' };

    const targets = guestPassportId
      ? [invite.approved_guests.get(guestPassportId)].filter(Boolean)
      : [...invite.approved_guests.values()];

    if (!guestPassportId) {
      invite.revoked = true;
      invite.pending_requests.clear();
    } else {
      invite.pending_requests.delete(guestPassportId);
    }

    for (const t of targets) {
      this.roomManager.leaveRoom({ roomId: invite.room_id, peerId: t.guest_passport_id });
      invite.approved_guests.delete(t.guest_passport_id);
    }

    let restoredSnapshot = null;
    if (rollbackWorld && targets.length > 0) {
      // Restore the earliest pre-arrival backup among evicted targets
      const earliestBackupId = targets[0].pre_arrival_backup_id;
      const restored = this.backupManager.restoreBackup(earliestBackupId);
      if (!restored.ok) {
        return { ok: false, code: 'ROLLBACK_FAILED', error: restored.error };
      }
      restoredSnapshot = restored;
    }

    return {
      ok: true,
      revoked_guests: targets.map((t) => t.guest_passport_id),
      invite_revoked: invite.revoked,
      rolled_back: Boolean(restoredSnapshot),
      restored_backup_id: restoredSnapshot?.id || null,
      restored_zobrist_hash: restoredSnapshot?.zobrist_hash || null,
      restored_world: restoredSnapshot?.world || null,
    };
  }
}

function runSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'ws_guest_pass_'));
  try {
    const bm = new BackupManager(tmp);
    const rm = new RoomManager();
    const gpm = new GuestPassManager({ backupManager: bm, roomManager: rm });

    const hostId = generatePassportId();
    const guestId = generatePassportId();
    const world = new VoxelWorld();
    world.setBlock(6, 0, 6, 1);
    world.setBlock(6, 1, 6, 2);
    const preArrivalHash = world.zobristHex();

    const pass = gpm.createGuestPass({ roomId: ' LAN_PARTY ', hostPassportId: hostId, gameId: 'voxel_survival' });
    assert.equal(pass.ok, true);
    assert.ok(pass.fragment.startsWith('#room=LAN_PARTY&pass=gp_'));
    assert.ok(pass.qr_svg.startsWith('<svg'));

    // 1. Guest requests arrival -> strictly pending_host_consent (NOT yet in RoomManager!)
    const req = gpm.requestGuestJoin({ token: pass.token, guestPassportId: guestId, callsign: 'CousinLeo' });
    assert.equal(req.status, 'pending_host_consent');
    assert.equal(rm.getRoom('LAN_PARTY').member_count, 1); // Only host is in room!

    // 2. Host approves -> pre-arrival backup created automatically + device 1 assigned (isolated from host device 0)
    const adm = gpm.approveGuestJoin({ token: pass.token, hostPassportId: hostId, guestPassportId: guestId, world });
    assert.equal(adm.ok, true);
    assert.equal(adm.controller_device_index, 1);
    assert.equal(adm.host_controller_device_index, 0);
    assert.equal(adm.pre_arrival_zobrist, preArrivalHash);
    assert.equal(rm.getRoom('LAN_PARTY').member_count, 2);

    // 3. Guest mutates world -> Host clicks 1-click Revoke & Rollback -> world returns to exact pre-arrival Zobrist hash!
    world.setBlock(25, 0, 10, 4);
    assert.notEqual(world.zobristHex(), preArrivalHash);

    const rev = gpm.revokeGuest({ token: pass.token, hostPassportId: hostId, rollbackWorld: true });
    assert.equal(rev.ok, true);
    assert.equal(rev.rolled_back, true);
    assert.equal(rev.restored_zobrist_hash, preArrivalHash);
    assert.equal(rev.restored_world.zobristHex(), preArrivalHash);
    assert.equal(rm.getRoom('LAN_PARTY').member_count, 1); // Guest evicted!
    assert.equal(gpm.requestGuestJoin({ token: pass.token, guestPassportId: generatePassportId() }).code, 'GUEST_PASS_REVOKED_OR_INVALID');

    console.log(
      'GUEST_PASS_SELFTEST_OK',
      JSON.stringify({
        room: pass.room_id,
        host_device: 0,
        guest_device: adm.controller_device_index,
        pre_arrival_zobrist: preArrivalHash,
        restored_zobrist: rev.restored_zobrist_hash,
      })
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runSelfTest();
}
