// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live E2E HTTP Verification for Wishsmith Passport v1.8.0:
 *   - Zero-Knowledge BYOS Encrypted Vault envelope verification (`POST /api/byos/verify-envelope`)
 *   - `#room=` QR Guest Pass consent queue, pre-arrival backup, controller device isolation,
 *     and 1-click instant revocation + atomic Zobrist world rollback (`/api/guest-pass/*`).
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { startPassportServer } from '../bin/passport-server.mjs';
import {
  BYOS_VAULT_SCHEMA,
  decryptByosPassportVault,
  encryptByosPassportVault,
  generatePassportId,
} from '../src/core/byos_vault.mjs';
import { isCleanRoomTraceRecord } from '../src/core/license_firewall.mjs';

async function postJson(baseUrl, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function getJson(baseUrl, path) {
  const res = await fetch(`${baseUrl}${path}`);
  const json = await res.json();
  return { status: res.status, json };
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'ws-v18-guest-pass-http-'));
  const srv = await startPassportServer({ port: 0, baseDir: workDir, brain: 'local' });
  const baseUrl = `http://127.0.0.1:${srv.port}`;

  try {
    // 0. Verify /api/spec advertises v1.8.0 contracts & REST routes
    const spec = await getJson(baseUrl, '/api/spec');
    assert.equal(spec.status, 200);
    assert.ok(spec.json.contracts.includes('wishsmith.byos_vault/1'));
    assert.ok(spec.json.contracts.includes('wishsmith.guest_pass/1'));
    for (const route of [
      'POST /api/byos/verify-envelope',
      'POST /api/guest-pass/create',
      'POST /api/guest-pass/request',
      'POST /api/guest-pass/approve',
      'POST /api/guest-pass/revoke',
    ]) {
      assert.ok(spec.json.rest_endpoints.includes(route), `Missing ${route} in /api/spec`);
    }

    // 1. Encrypt BYOS profiles client-side -> verify zero-knowledge envelope over HTTP
    const hostId = generatePassportId();
    const guestId = generatePassportId();
    const hostEnvelope = encryptByosPassportVault(
      {
        passport_id: hostId,
        callsign: 'HostRanger',
        avatar: 'voxel_ranger',
        companion_pet: 'ember_fox',
        trophies: ['shelter_architect_01'],
        genre_progress: { voxel_survival: 4, kart_racer: 2 },
      },
      'host-client-only-passphrase-99'
    );
    const guestEnvelope = encryptByosPassportVault(
      {
        passport_id: guestId,
        callsign: 'CousinMaya',
        avatar: 'kart_sprinter',
        companion_pet: 'starlight_otter',
        trophies: ['meadow_cup_gold'],
      },
      'guest-client-only-passphrase-77'
    );
    assert.equal(decryptByosPassportVault(hostEnvelope, 'host-client-only-passphrase-99').passport_id, hostId);

    const verifyHost = await postJson(baseUrl, '/api/byos/verify-envelope', hostEnvelope);
    assert.equal(verifyHost.status, 200);
    assert.equal(verifyHost.json.ok, true);
    assert.equal(verifyHost.json.verified, true);
    assert.equal(verifyHost.json.stored, false);
    assert.equal(verifyHost.json.schema, BYOS_VAULT_SCHEMA);
    assert.equal(verifyHost.json.retention, 'zero_server_knowledge');
    assert.equal(verifyHost.json.cipher, 'aes-256-gcm');
    assert.equal(verifyHost.json.passport_id, hostId);
    assert.equal(verifyHost.json.iv_bytes, 12);
    assert.equal(verifyHost.json.tag_bytes, 16);

    const verifyGuestWrapped = await postJson(baseUrl, '/api/byos/verify-envelope', { envelope: guestEnvelope });
    assert.equal(verifyGuestWrapped.status, 200);
    assert.equal(verifyGuestWrapped.json.ok, true);
    assert.equal(verifyGuestWrapped.json.passport_id, guestId);

    // Zero-knowledge firewall: server must reject any passphrase or plaintext fields
    const rejectPassphrase = await postJson(baseUrl, '/api/byos/verify-envelope', {
      ...hostEnvelope,
      passphrase: 'host-client-only-passphrase-99',
    });
    assert.equal(rejectPassphrase.status, 400);
    assert.equal(rejectPassphrase.json.ok, false);
    assert.equal(rejectPassphrase.json.code, 'ZERO_KNOWLEDGE_VIOLATION');

    const rejectPlaintext = await postJson(baseUrl, '/api/byos/verify-envelope', {
      envelope: hostEnvelope,
      plaintext: '{"callsign":"HostRanger"}',
    });
    assert.equal(rejectPlaintext.status, 400);
    assert.equal(rejectPlaintext.json.code, 'ZERO_KNOWLEDGE_VIOLATION');

    const rejectBadIv = await postJson(baseUrl, '/api/byos/verify-envelope', {
      ...hostEnvelope,
      iv_b64: randomBytes(8).toString('base64'),
    });
    assert.equal(rejectBadIv.status, 400);
    assert.equal(rejectBadIv.json.code, 'INVALID_GCM_IV_LENGTH');

    const rejectBadTag = await postJson(baseUrl, '/api/byos/verify-envelope', {
      ...hostEnvelope,
      tag_b64: randomBytes(12).toString('base64'),
    });
    assert.equal(rejectBadTag.status, 400);
    assert.equal(rejectBadTag.json.code, 'INVALID_GCM_TAG_LENGTH');

    const rejectBadRetention = await postJson(baseUrl, '/api/byos/verify-envelope', {
      ...hostEnvelope,
      retention: 'server_retained',
    });
    assert.equal(rejectBadRetention.status, 400);
    assert.equal(rejectBadRetention.json.code, 'INVALID_RETENTION_POLICY');

    // 2. Build host's pre-arrival world baseline
    const hostBuild = await postJson(baseUrl, '/api/execute-skill', {
      skill: 'build_cottage',
      params: { origin: [6, 0, 8] },
      user_prompt: 'Host pre-arrival cottage',
    });
    assert.equal(hostBuild.status, 200);
    assert.equal(hostBuild.json.ok, true);

    const preState = (await getJson(baseUrl, '/api/state')).json;
    const preArrivalZobrist = preState.zobrist_hash;
    const preArrivalBlocks = preState.block_count;
    assert.ok(preArrivalBlocks > 40);
    assert.equal(srv.runtime.world.zobristHex(), preArrivalZobrist);

    // 3. Host creates `#room=` QR Guest Pass
    const created = await postJson(baseUrl, '/api/guest-pass/create', {
      roomId: 'COOP_V18',
      hostPassportId: hostId,
      gameId: 'voxel_survival',
      ttlMs: 60000,
    });
    assert.equal(created.status, 200);
    assert.equal(created.json.ok, true);
    assert.equal(created.json.room_id, 'COOP_V18');
    assert.equal(created.json.host_controller_device_index, 0);
    assert.ok(created.json.fragment.startsWith('#room=COOP_V18&pass=gp_'));
    assert.ok(created.json.qr_svg.startsWith('<svg'));
    const token = created.json.token;

    // 4. Guest requests join -> strictly pending_host_consent (room still has only 1 member, zero write access)
    const reqJoin = await postJson(baseUrl, '/api/guest-pass/request', {
      token,
      guestPassportId: guestId,
      callsign: 'CousinMaya',
    });
    assert.equal(reqJoin.status, 200);
    assert.equal(reqJoin.json.ok, true);
    assert.equal(reqJoin.json.status, 'pending_host_consent');
    assert.equal(reqJoin.json.admitted, false);

    const roomsPending = (await getJson(baseUrl, '/api/rooms')).json;
    const coopRoomPending = roomsPending.rooms.find((r) => r.room_id === 'COOP_V18');
    assert.ok(coopRoomPending);
    assert.equal(coopRoomPending.member_count, 1, 'Pending guest must NOT be admitted to RoomManager before host consent');
    assert.equal(coopRoomPending.members[0].peer_id, hostId);

    const unapprovedWrite = await postJson(baseUrl, '/api/coop/execute', {
      agent_id: guestId,
      skill: 'build_water_well',
      params: { origin: [28, 0, 8] },
    });
    assert.equal(unapprovedWrite.status, 400);
    assert.equal(unapprovedWrite.json.code, 'COOP-AGENT-UNKNOWN');
    assert.equal(srv.runtime.world.zobristHex(), preArrivalZobrist);

    // 5. Host approves guest -> verified pre-arrival snapshot taken + isolated device 1 assigned + admitted to room
    const badHostApprove = await postJson(baseUrl, '/api/guest-pass/approve', {
      token,
      hostPassportId: guestId,
      guestPassportId: guestId,
    });
    assert.equal(badHostApprove.status, 400);
    assert.equal(badHostApprove.json.code, 'HOST_AUTH_MISMATCH');

    const approved = await postJson(baseUrl, '/api/guest-pass/approve', {
      token,
      hostPassportId: hostId,
      guestPassportId: guestId,
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.json.ok, true);
    assert.equal(approved.json.status, 'admitted');
    assert.equal(approved.json.admitted, true);
    assert.equal(approved.json.controller_device_index, 1);
    assert.equal(approved.json.host_controller_device_index, 0);
    assert.equal(approved.json.pre_arrival_zobrist, preArrivalZobrist);
    assert.ok(String(approved.json.pre_arrival_backup_id).startsWith('pre_guest_arrival_'));

    const roomsAdmitted = (await getJson(baseUrl, '/api/rooms')).json;
    const coopRoomAdmitted = roomsAdmitted.rooms.find((r) => r.room_id === 'COOP_V18');
    assert.equal(coopRoomAdmitted.member_count, 2);

    const backupsList = (await getJson(baseUrl, '/api/backups')).json.backups;
    assert.ok(backupsList.some((b) => b.id === approved.json.pre_arrival_backup_id && b.zobrist_hash === preArrivalZobrist));

    // 6. Guest mutates world blocks inside their isolated yard during co-play
    const guestMutation = await postJson(baseUrl, '/api/coop/execute', {
      agent_id: guestId,
      skill: 'build_water_well',
      params: { origin: [28, 0, 8] },
      user_prompt: 'Guest builds well in yard 1',
    });
    assert.equal(guestMutation.status, 200);
    assert.equal(guestMutation.json.ok, true);
    const mutatedZobrist = srv.runtime.world.zobristHex();
    assert.notEqual(mutatedZobrist, preArrivalZobrist);
    assert.ok(srv.runtime.world.blockCount() > preArrivalBlocks);

    // 7. 1-Click Instant Revocation -> evicts guest AND atomically restores server's live VoxelWorld to pre-arrival Zobrist state
    const revoked = await postJson(baseUrl, '/api/guest-pass/revoke', {
      token,
      hostPassportId: hostId,
    });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.ok, true);
    assert.equal(revoked.json.rolled_back, true);
    assert.equal(revoked.json.invite_revoked, true);
    assert.deepEqual(revoked.json.revoked_guests, [guestId]);
    assert.equal(revoked.json.restored_backup_id, approved.json.pre_arrival_backup_id);
    assert.equal(revoked.json.restored_zobrist_hash, preArrivalZobrist);
    assert.equal(revoked.json.active_zobrist_hash, preArrivalZobrist);

    // Verify server's live VoxelWorld instance & /api/state match exact pre-arrival Zobrist hash & block count
    assert.equal(srv.runtime.world.zobristHex(), preArrivalZobrist);
    assert.equal(srv.runtime.world.blockCount(), preArrivalBlocks);
    const postRevokeState = (await getJson(baseUrl, '/api/state')).json;
    assert.equal(postRevokeState.zobrist_hash, preArrivalZobrist);
    assert.equal(postRevokeState.block_count, preArrivalBlocks);

    // Verify guest is evicted from RoomManager, CoopCoordinator, and revoked pass cannot be reused
    const roomsAfterRevoke = (await getJson(baseUrl, '/api/rooms')).json;
    const coopRoomAfter = roomsAfterRevoke.rooms.find((r) => r.room_id === 'COOP_V18');
    assert.equal(coopRoomAfter.member_count, 1);
    assert.equal(coopRoomAfter.members[0].peer_id, hostId);

    const postRevokeWrite = await postJson(baseUrl, '/api/coop/execute', {
      agent_id: guestId,
      skill: 'build_water_well',
      params: { origin: [28, 0, 8] },
    });
    assert.equal(postRevokeWrite.status, 400);
    assert.equal(postRevokeWrite.json.code, 'COOP-AGENT-UNKNOWN');

    const reuseRevoked = await postJson(baseUrl, '/api/guest-pass/request', {
      token,
      guestPassportId: generatePassportId(),
    });
    assert.equal(reuseRevoked.status, 400);
    assert.equal(reuseRevoked.json.code, 'GUEST_PASS_REVOKED_OR_INVALID');

    // 8. Verify rollbackWorld: false option evicts guest while preserving collaborative edits when desired
    const guest2Id = generatePassportId();
    const pass2 = (
      await postJson(baseUrl, '/api/guest-pass/create', {
        roomId: 'COOP_KEEP',
        hostPassportId: hostId,
        gameId: 'voxel_survival',
      })
    ).json;
    await postJson(baseUrl, '/api/guest-pass/request', { token: pass2.token, guestPassportId: guest2Id });
    await postJson(baseUrl, '/api/guest-pass/approve', {
      token: pass2.token,
      hostPassportId: hostId,
      guestPassportId: guest2Id,
    });
    await postJson(baseUrl, '/api/coop/execute', {
      agent_id: guest2Id,
      skill: 'build_water_well',
      params: { origin: [30, 0, 10] },
    });
    const keptZobrist = srv.runtime.world.zobristHex();
    assert.notEqual(keptZobrist, preArrivalZobrist);

    const revokeKeep = await postJson(baseUrl, '/api/guest-pass/revoke', {
      token: pass2.token,
      hostPassportId: hostId,
      rollbackWorld: false,
    });
    assert.equal(revokeKeep.status, 200);
    assert.equal(revokeKeep.json.ok, true);
    assert.equal(revokeKeep.json.rolled_back, false);
    assert.equal(srv.runtime.world.zobristHex(), keptZobrist);

    // 9. Verify clean-room trace firewall on all emitted traces
    const traceFile = join(workDir, 'traces', 'passport_traces.jsonl');
    if (existsSync(traceFile)) {
      const lines = readFileSync(traceFile, 'utf8').trim().split('\n').filter(Boolean);
      for (const ln of lines) {
        assert.equal(isCleanRoomTraceRecord(JSON.parse(ln)), true, `Trace failed clean-room check: ${ln}`);
      }
    }

    console.log(
      'E2E_V18_GUEST_PASS_HTTP_OK',
      JSON.stringify({
        ok: true,
        host_passport_id: hostId,
        guest_passport_id: guestId,
        guest_device_index: approved.json.controller_device_index,
        pre_arrival_zobrist: preArrivalZobrist,
        mutated_zobrist: mutatedZobrist,
        restored_zobrist: revoked.json.restored_zobrist_hash,
      })
    );
  } finally {
    await srv.close();
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
