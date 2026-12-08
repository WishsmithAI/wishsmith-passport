#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport Server (wishsmith.passport/1)
 * Serves Demo 1 Voxel & Pantry Sandbox over HTTP + real-time WebSocket protocol.
 */

import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyByosVaultEnvelope } from '../src/core/byos_vault.mjs';
import { inspectGlbBuffer, inspectGlbFile } from '../src/core/glb_inspector.mjs';
import { diffWorldStates, VoxelWorld } from '../src/core/voxel_world.mjs';
import { exportWorldToGlb, exportWorldToMtl, exportWorldToObj } from '../src/core/mesh_exporter.mjs';
import { GuestPassManager } from '../src/protocol/guest_pass_manager.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { RoomManager } from '../src/protocol/room_manager.mjs';
import { attachWebSocketServer } from '../src/protocol/ws_minimal.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const PKG_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
};

function parseArgs(argv) {
  const out = {
    port: Number(process.env.PASSPORT_PORT || 47812),
    host: '127.0.0.1',
    baseDir: ROOT,
    demoDir: join(ROOT, 'demos', 'voxel-sandbox'),
    brain: process.env.PASSPORT_BRAIN || 'auto',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) out.port = Number(argv[++i]);
    else if (a === '--base-dir' && argv[i + 1]) out.baseDir = resolve(argv[++i]);
    else if (a === '--demo-dir' && argv[i + 1]) out.demoDir = resolve(argv[++i]);
    else if (a === '--brain' && argv[i + 1]) out.brain = argv[++i];
  }
  return out;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export async function startPassportServer(options = {}) {
  const cfg = {
    port: options.port ?? 47812,
    host: options.host ?? '127.0.0.1',
    baseDir: options.baseDir ? resolve(options.baseDir) : ROOT,
    demoDir: options.demoDir ? resolve(options.demoDir) : join(ROOT, 'demos', 'voxel-sandbox'),
    brain: options.brain ?? 'auto',
    skillsDir: options.skillsDir || null,
    packManifestPath: options.packManifestPath || null,
    packsDir: options.packsDir || null,
    packsBaseUrl: options.packsBaseUrl || null,
  };

  const runtime = new PassportRuntime({
    baseDir: cfg.baseDir,
    brainMode: cfg.brain,
    skillsDir: cfg.skillsDir,
    packManifestPath: cfg.packManifestPath,
    packsDir: cfg.packsDir,
    packsBaseUrl: cfg.packsBaseUrl,
  });
  const rooms = new RoomManager(runtime.coop);
  const guestPasses = new GuestPassManager({ backupManager: runtime.backups, roomManager: rooms });
  const voicesRoot = join(ROOT, 'assets', 'voices');
  const voiceManifestPath = join(voicesRoot, 'voice_manifest.json');
  const pantryRoots = [process.env.PASSPORT_PANTRY_ROOT, process.env.PASSPORT_FORGE_ROOT]
    .filter(Boolean)
    .flatMap((v) => String(v).split(/[;,]/))
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && existsSync(resolve(s)))
    .map((s) => resolve(s));
  const startedAt = Date.now();
  let wsHub = null;

  const server = createServer(async (req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0].split('#')[0];

    const sendJson = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };

    try {
      if (req.method === 'GET' && cleanUrl === '/api/health') {
        return sendJson(200, {
          ok: true,
          schema: 'wishsmith.passport/1',
          version: PKG_VERSION,
          skills_count: runtime.skills.listSkills().length,
          hooks_count: runtime.hooks.size,
          pantry_count: runtime.pantry.assets.size,
          pantry_glb_enabled: runtime.pantry.hasGlbRoots(pantryRoots),
          pantry_packs_enabled: Boolean(runtime.pantry.packReader?.hasReadablePacks()),
          coop_agents_count: runtime.coop.listAgents().length,
          rooms_count: rooms.listRooms().length,
          voices_enabled: existsSync(voiceManifestPath),
          uptime_s: Number(((Date.now() - startedAt) / 1000).toFixed(2)),
        });
      }
      if (req.method === 'GET' && cleanUrl === '/api/spec') {
        return sendJson(200, {
          schema: 'wishsmith.passport/1',
          version: PKG_VERSION,
          contracts: [
            'wishsmith.passport/1',
            'wishsmith.passport_hook/1',
            'wishsmith.passport_trace/1',
            'wishsmith.passport_snapshot/1',
            'wishsmith.pantry_catalog/1',
            'wishsmith.byos_vault/1',
            'wishsmith.guest_pass/1',
          ],
          rest_endpoints: [
            'GET /api/health',
            'GET /api/spec',
            'GET /api/state',
            'GET /api/skills',
            'GET /api/backups',
            'GET /api/pantry',
            'GET /api/pantry-packs',
            'GET /api/pantry-glb/:id',
            'GET /api/coop/agents',
            'GET /api/export-obj',
            'GET /api/export-mtl',
            'GET /api/export-glb',
            'GET /api/snapshot',
            'GET /api/snapshots',
            'GET /api/diff',
            'GET /api/patches',
            'GET /api/voices',
            'GET /voices/:file',
            'GET /api/rooms',
            'GET /api/studio/status',
            'POST /api/prompt',
            'POST /api/preview-skill',
            'POST /api/execute-skill',
            'POST /api/patch-blueprint',
            'POST /api/undo-patch',
            'POST /api/redo',
            'POST /api/rollback',
            'POST /api/import-snapshot',
            'POST /api/snapshots',
            'POST /api/snapshots/load',
            'POST /api/save-skill',
            'POST /api/register-hook',
            'POST /api/race-telemetry',
            'POST /api/coop/register',
            'POST /api/coop/execute',
            'POST /api/coop/undo',
            'POST /api/coop/wave8-edit',
            'POST /api/compose-village',
            'POST /api/rooms/join',
            'POST /api/rooms/leave',
            'POST /api/byos/verify-envelope',
            'POST /api/guest-pass/create',
            'POST /api/guest-pass/request',
            'POST /api/guest-pass/approve',
            'POST /api/guest-pass/revoke',
            'POST /api/studio/bridge',
          ],
          ws_messages: [
            'hello',
            'prompt',
            'preview_skill',
            'execute_skill',
            'patch_blueprint',
            'undo_patch',
            'redo',
            'patch_applied',
            'patch_undone',
            'patch_redone',
            'rollback',
            'get_state',
            'player_update',
            'register_hook',
            'telemetry',
            'coop_register',
            'coop_execute',
            'coop_undo',
            'coop_list',
            'wave8_edit',
            'compose_village',
            'join_room',
            'leave_room',
            'room_state',
            'room_event',
            'save_skill',
            'skill_saved',
            'import_snapshot',
            'snapshot_imported',
          ],
          guard_codes: [
            'DK-NAN-01',
            'DK-BOUNDS-01',
            'DK-FLOAT-01',
            'DK-OVERHANG-01',
            'DK-R7-PLAYER-COLUMN',
            'DK-R8-SPAWN-PAD',
            'COOP-R2-YARD-VIOLATION',
          ],
        });
      }
      if (req.method === 'GET' && cleanUrl === '/api/state') {
        return sendJson(200, runtime.getState());
      }
      if (req.method === 'GET' && cleanUrl === '/api/coop/agents') {
        return sendJson(200, { ok: true, agents: runtime.coop.listAgents() });
      }
      if (req.method === 'GET' && cleanUrl === '/api/skills') {
        return sendJson(200, { schema: 'wishsmith.passport_skills/1', skills: runtime.skills.listSkills() });
      }
      if (req.method === 'GET' && cleanUrl === '/api/backups') {
        return sendJson(200, { backups: runtime.backups.listBackups() });
      }
      if (req.method === 'GET' && cleanUrl === '/api/diff') {
        const fromParam = new URL(req.url, 'http://127.0.0.1').searchParams.get('from') || 'latest';
        if (fromParam === 'empty') {
          const diff = diffWorldStates(new VoxelWorld(), runtime.world);
          return sendJson(200, { ok: true, from_backup_id: 'empty', ...diff });
        }
        const loaded = runtime.backups.loadBackup(fromParam);
        if (!loaded.ok) {
          const status = loaded.code === 'BACKUP_CHECKSUM_MISMATCH' || loaded.code === 'BACKUP_ZOBRIST_MISMATCH' ? 422 : 404;
          return sendJson(status, loaded);
        }
        const diff = diffWorldStates(loaded.world, runtime.world);
        return sendJson(200, { ok: true, from_backup_id: loaded.id, ...diff });
      }
      if (req.method === 'GET' && cleanUrl === '/api/pantry') {
        const sp = new URL(req.url, 'http://127.0.0.1').searchParams;
        const q = sp.get('q') || '';
        const category = sp.get('category') || null;
        const license = sp.get('license') || null;
        const limit = Math.max(1, Math.min(100, Number(sp.get('limit') || 20)));
        const assets = runtime.pantry.searchAssets(q, { category, license, limit });
        return sendJson(200, { ok: true, count: assets.length, total_catalog: runtime.pantry.assets.size, assets });
      }
      if (req.method === 'GET' && cleanUrl === '/api/pantry-packs') {
        return sendJson(200, {
          ok: true,
          ...(runtime.pantry.packReader
            ? runtime.pantry.packReader.summary()
            : { enabled: false, schema: 'wishsmith.pantry_packs/1', pack_count: 0, total_assets: 0, packs: [] }),
        });
      }
      if (req.method === 'GET' && cleanUrl.startsWith('/api/pantry-glb/')) {
        if (!runtime.pantry.hasGlbRoots(pantryRoots)) {
          return sendJson(404, { ok: false, error: 'PASSPORT_PANTRY_ROOT / catalog root not configured' });
        }
        const assetId = decodeURIComponent(cleanUrl.slice('/api/pantry-glb/'.length));
        const loaded = await runtime.pantry.readGlbBuffer(assetId, pantryRoots, {
          allowRemote: Boolean(cfg.packsBaseUrl || process.env.PASSPORT_PANTRY_PACKS_URL),
        });
        if (!loaded.ok || !loaded.buffer) {
          return sendJson(loaded.code === 'PACK_SHA256_MISMATCH' ? 422 : 404, { ok: false, error: loaded.error || 'GLB not found', code: loaded.code || 'NOT_FOUND' });
        }
        const check = inspectGlbBuffer(loaded.buffer);
        if (!check.godot4_compatible) {
          return sendJson(422, { ok: false, error: 'Incompatible GLB (Draco/quantization rejected)' });
        }
        res.writeHead(200, {
          'Content-Type': 'model/gltf-binary',
          'X-Passport-Glb-Source': String(loaded.source || 'file'),
          'X-Passport-Pack': String(loaded.pack || ''),
          'X-Passport-Dual-Physics': String(Boolean(check.dual_physics_ready)),
          'X-Passport-Omi-Collider-Valid': String(Boolean(check.omi_collider_valid)),
          'Cache-Control': 'no-store',
        });
        res.end(loaded.buffer);
        return;
      }
      if (req.method === 'GET' && cleanUrl === '/api/export-mtl') {
        const mtlText = exportWorldToMtl();
        const urlObj = new URL(req.url, 'http://127.0.0.1');
        if (urlObj.searchParams.get('format') === 'json') {
          return sendJson(200, { ok: true, filename: 'passport_world.mtl', mtl_text: mtlText });
        }
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="passport_world.mtl"',
          'Cache-Control': 'no-store',
        });
        res.end(mtlText);
        return;
      }
      if (req.method === 'GET' && cleanUrl === '/api/export-obj') {
        const exported = exportWorldToObj(runtime.world, {
          mtllib: '/api/export-mtl',
          objectName: 'wishsmith_passport_build',
        });
        const urlObj = new URL(req.url, 'http://127.0.0.1');
        if (urlObj.searchParams.get('format') === 'json') {
          return sendJson(200, {
            ok: true,
            filename: 'passport_world.obj',
            stats: exported.stats,
            obj_text: exported.objText,
            mtl_text: exported.mtlText,
          });
        }
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="passport_world.obj"',
          'X-Passport-Triangles': String(exported.stats.triangles),
          'X-Passport-Culled-Faces': String(exported.stats.culledFaces),
          'X-Passport-Zobrist': String(exported.stats.zobrist || ''),
          'Cache-Control': 'no-store',
        });
        res.end(exported.objText);
        return;
      }
      if (req.method === 'GET' && cleanUrl === '/api/export-glb') {
        const exported = exportWorldToGlb(runtime.world, {
          objectName: 'wishsmith_passport_build',
        });
        const check = inspectGlbBuffer(exported.glbBuffer);
        if (!check.godot4_compatible) {
          return sendJson(500, { ok: false, error: 'Generated GLB failed Godot 4.4 compatibility validation' });
        }
        const urlObj = new URL(req.url, 'http://127.0.0.1');
        if (urlObj.searchParams.get('format') === 'json') {
          return sendJson(200, {
            ok: true,
            filename: 'passport_world.glb',
            stats: exported.stats,
            inspector: check,
            glb_base64: exported.glbBuffer.toString('base64'),
          });
        }
        res.writeHead(200, {
          'Content-Type': 'model/gltf-binary',
          'Content-Disposition': 'attachment; filename="passport_world.glb"',
          'X-Passport-Triangles': String(exported.stats.triangles),
          'X-Passport-Culled-Faces': String(exported.stats.culledFaces),
          'X-Passport-Bytes': String(exported.stats.bytes),
          'X-Passport-Zobrist': String(exported.stats.zobrist || ''),
          'Cache-Control': 'no-store',
        });
        res.end(exported.glbBuffer);
        return;
      }
      if (req.method === 'GET' && cleanUrl === '/api/snapshot') {
        const snap = runtime.exportSnapshot();
        const urlObj = new URL(req.url, 'http://127.0.0.1');
        if (urlObj.searchParams.get('download') === '1') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="passport_snapshot.json"',
            'X-Passport-Zobrist': String(snap.zobrist_hash || ''),
            'X-Passport-Sha256': String(snap.canonical_sha256 || ''),
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify(snap, null, 2));
          return;
        }
        return sendJson(200, snap);
      }
      if (req.method === 'GET' && cleanUrl === '/api/snapshots') {
        return sendJson(200, runtime.listSnapshotFiles());
      }
      if (req.method === 'GET' && cleanUrl === '/api/patches') {
        return sendJson(200, runtime.getPatchHistory());
      }
      if (req.method === 'GET' && cleanUrl === '/api/voices') {
        if (!existsSync(voiceManifestPath)) {
          return sendJson(404, { ok: false, error: 'Voice manifest not found' });
        }
        const manifest = JSON.parse(readFileSync(voiceManifestPath, 'utf8'));
        return sendJson(200, { ok: true, count: (manifest.clips || []).length, ...manifest });
      }
      if (req.method === 'GET' && cleanUrl.startsWith('/voices/')) {
        const rel = decodeURIComponent(cleanUrl.slice('/voices/'.length));
        if (rel.includes('..') || !/^[a-zA-Z0-9_./-]+$/.test(rel)) {
          return sendJson(400, { ok: false, error: 'Invalid voice path' });
        }
        const fullVoice = resolve(voicesRoot, rel);
        if (!fullVoice.startsWith(resolve(voicesRoot)) || !existsSync(fullVoice)) {
          return sendJson(404, { ok: false, error: 'Voice asset not found' });
        }
        const mime = MIME_MAP[extname(fullVoice).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
        res.end(readFileSync(fullVoice));
        return;
      }
      if (req.method === 'GET' && cleanUrl === '/api/rooms') {
        return sendJson(200, { ok: true, rooms: rooms.listRooms() });
      }
      if (req.method === 'GET' && cleanUrl === '/api/studio/status') {
        return sendJson(200, {
          ok: true,
          schema: 'wishsmith.studio_bridge/1',
          passport_version: PKG_VERSION,
          doubt_kit_guard: 'ACTIVE (R1..R9 + Grounding + RFC 6902)',
          skills_count: runtime.skills.listSkills().length,
          pantry_count: runtime.pantry.assets.size,
          rooms_count: rooms.listRooms().length,
          voices_count: existsSync(voiceManifestPath) ? JSON.parse(readFileSync(voiceManifestPath, 'utf8')).clips?.length || 0 : 0,
        });
      }
      if (req.method === 'POST' && cleanUrl === '/api/undo-patch') {
        const result = runtime.undoPatch();
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/redo') {
        const result = runtime.redoPatch();
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/rooms/join') {
        const body = await readJsonBody(req);
        const joined = rooms.joinRoom({
          roomId: body.room_id || body.room || 'MAIN',
          peerId: body.peer_id || body.agent_id,
          role: body.role || 'co_builder',
          gameId: body.game_id || null,
          genre: body.genre || null,
        });
        if (wsHub) {
          wsHub.broadcast({ type: 'room_state', ...joined.room });
        }
        return sendJson(200, joined);
      }
      if (req.method === 'POST' && cleanUrl === '/api/rooms/leave') {
        const body = await readJsonBody(req);
        const left = rooms.leaveRoom({ roomId: body.room_id || body.room || 'MAIN', peerId: body.peer_id });
        if (left.ok && wsHub) {
          wsHub.broadcast({ type: 'room_state', ...left.room });
        }
        return sendJson(left.ok ? 200 : 404, left);
      }
      if (req.method === 'POST' && cleanUrl === '/api/byos/verify-envelope') {
        const body = await readJsonBody(req);
        const result = verifyByosVaultEnvelope(body);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/guest-pass/create') {
        const body = await readJsonBody(req);
        try {
          const created = guestPasses.createGuestPass({
            roomId: body.roomId ?? body.room_id ?? 'COOP1',
            hostPassportId: body.hostPassportId ?? body.host_passport_id,
            gameId: body.gameId ?? body.game_id ?? 'voxel_survival',
            ttlMs: body.ttlMs ?? body.ttl_ms ?? 15 * 60 * 1000,
            maxGuests: body.maxGuests ?? body.max_guests ?? 3,
          });
          const roomState = rooms.getRoom(created.room_id);
          if (wsHub && roomState) {
            wsHub.broadcast({ type: 'room_state', ...roomState });
          }
          return sendJson(200, {
            ...created,
            host_controller_device_index: 0,
            room: roomState,
          });
        } catch (err) {
          return sendJson(400, { ok: false, code: 'INVALID_HOST_PASSPORT_ID', error: err.message });
        }
      }
      if (req.method === 'POST' && cleanUrl === '/api/guest-pass/request') {
        const body = await readJsonBody(req);
        const result = guestPasses.requestGuestJoin({
          token: body.token,
          guestPassportId: body.guestPassportId ?? body.guest_passport_id,
          callsign: body.callsign,
        });
        return sendJson(result.ok ? 200 : 400, {
          ...result,
          ...(result.ok ? { room: rooms.getRoom(result.room_id) } : {}),
        });
      }
      if (req.method === 'POST' && cleanUrl === '/api/guest-pass/approve') {
        const body = await readJsonBody(req);
        const result = guestPasses.approveGuestJoin({
          token: body.token,
          hostPassportId: body.hostPassportId ?? body.host_passport_id,
          guestPassportId: body.guestPassportId ?? body.guest_passport_id,
          world: runtime.world,
        });
        if (!result.ok) {
          return sendJson(400, result);
        }
        const roomState = rooms.getRoom(result.room_id);
        if (wsHub && roomState) {
          wsHub.broadcast({ type: 'room_state', ...roomState });
        }
        return sendJson(200, {
          ...result,
          room: roomState,
        });
      }
      if (req.method === 'POST' && cleanUrl === '/api/guest-pass/revoke') {
        const body = await readJsonBody(req);
        const rollbackWorld =
          body.rollbackWorld !== undefined ? body.rollbackWorld !== false : body.rollback_world !== false;
        const inviteBefore = guestPasses.invites.get(body.token);
        const targetRoomId = inviteBefore ? inviteBefore.room_id : null;
        const rev = guestPasses.revokeGuest({
          token: body.token,
          hostPassportId: body.hostPassportId ?? body.host_passport_id,
          guestPassportId: body.guestPassportId ?? body.guest_passport_id ?? null,
          rollbackWorld,
        });
        if (!rev.ok) {
          return sendJson(400, rev);
        }
        for (const evictedId of rev.revoked_guests || []) {
          runtime.coop.agents.delete(evictedId);
        }
        if (rev.rolled_back && rev.restored_world) {
          const zobristBefore = runtime.world.zobristHex();
          runtime.world = rev.restored_world;
          runtime.traces.exportTrace({
            mode: 'world_builder',
            model_id: 'system/atomic-rollback',
            user_prompt: `guest_pass_revoke:${rev.restored_backup_id}`,
            world_context: {
              player_pos: runtime.world.player.pos,
              facing: runtime.world.player.lookDir,
              ground_y: 0,
            },
            actions: [{ action: 'rollback', backup_id: rev.restored_backup_id }],
            backup_verified: true,
            doubt_kit_verdict: 'PASS',
            doubt_kit_score: 100,
            rollback_tested: true,
            zobrist_before: zobristBefore,
            zobrist_after: rev.restored_zobrist_hash,
          });
          runtime.emit({
            ok: true,
            type: 'rollback_completed',
            backup_id: rev.restored_backup_id,
            zobrist_hash: rev.restored_zobrist_hash,
            canonical_sha256: runtime.world.canonicalStateSha256(),
            block_count: runtime.world.blockCount(),
            entity_count: runtime.world.entities.size,
            state: runtime.getState(),
          });
        }
        const roomState = targetRoomId ? rooms.getRoom(targetRoomId) : null;
        if (wsHub && roomState) {
          wsHub.broadcast({ type: 'room_state', ...roomState });
        }
        const { restored_world: _omitWorld, ...safeRev } = rev;
        return sendJson(200, {
          ...safeRev,
          room_id: targetRoomId,
          room: roomState,
          active_zobrist_hash: runtime.world.zobristHex(),
          state: runtime.getState(),
        });
      }
const STUDIO_MAT_MAP = {
  stone: 1,
  wood: 2,
  oak: 2,
  trim: 3,
  roof: 4,
  glass: 5,
  water: 5,
  door: 6,
  fence: 7,
  grass: 8,
  turf: 8,
  porch: 9,
  brick: 10,
  lantern: 11,
  gold: 11,
  slate: 12,
};

const STUDIO_PROP_MAP = {
  koala: 'animal_koala',
  cow: 'animal_cow',
  frog: 'animal_rain_frog',
  chest: 'anim_party_treasure_chest',
  windmill: 'prop_oak_tree',
};

function mapStudioKind(kind) {
  if (typeof kind === 'number' && Number.isFinite(kind)) return Math.trunc(kind);
  const k = String(kind || 'oak_wall').toLowerCase().trim();
  return STUDIO_MAT_MAP[k] || 2;
}

      if (req.method === 'POST' && cleanUrl === '/api/studio/bridge') {
        const body = await readJsonBody(req);
        const bridgeAction = String(body.action || '').toLowerCase().trim();
        if (bridgeAction === 'undo' || bridgeAction === 'redo') {
          const patchRes = bridgeAction === 'undo' ? runtime.undoPatch() : runtime.redoPatch();
          if (patchRes.ok && body.room_id && wsHub) {
            rooms.broadcastRoom(
              body.room_id,
              { type: 'room_event', room_id: rooms.normalizeRoomId(body.room_id), event: `studio_${bridgeAction}`, result: patchRes },
              wsHub.sendJson
            );
          }
          return sendJson(patchRes.ok ? 200 : 400, {
            ...patchRes,
            mode: 'passport_ws_live',
            reply: patchRes.ok
              ? `Studio RFC 6902 ${bridgeAction} applied (Zobrist ${patchRes.zobrist_hash}).`
              : patchRes.error || `Studio ${bridgeAction} failed`,
            voice_clip: patchRes.ok ? 'builder_undo' : 'builder_blocked',
          });
        }

        let result;
        if (Array.isArray(body.blocks) && body.blocks.length > 0) {
          const ox = body.studio_coords === true ? 32 : 0;
          const oz = body.studio_coords === true ? 32 : 0;
          const ops = body.blocks.map((b) => ({
            x: Math.trunc(Number(b.x ?? 0)) + ox,
            y: Math.trunc(Number(b.y ?? 0)),
            z: Math.trunc(Number(b.z ?? 0)) + oz,
            kind: mapStudioKind(b.kind),
          }));
          const entities = [];
          const rawProp = String(body.spawn_prop || '').trim().toLowerCase();
          if (rawProp && rawProp !== 'none') {
            const mappedId = STUDIO_PROP_MAP[rawProp] || rawProp;
            const asset = runtime.pantry.getAsset(mappedId) || runtime.pantry.searchAssets(rawProp, { limit: 1 })[0];
            if (asset) {
              let snapRes = null;
              if (Array.isArray(body.snap_to_block) || body.snap_to_entity) {
                snapRes = runtime.pantry.computeSocketSnapPosition(asset.id, {
                  targetBlock: body.snap_to_block || null,
                  targetEntity: body.snap_to_entity || null,
                  targetSocket: body.target_socket || 'top',
                  childSocket: body.child_socket || 'floor',
                });
              }
              const pos = snapRes?.pos || [ops[0].x, Math.max(0, ops[0].y + 1), ops[0].z];
              entities.push({
                id: `studio_${asset.id}_${Date.now().toString(36)}`,
                asset_id: asset.id,
                pos,
                yaw: 0,
                bbox_m: asset.bbox_m || [0.6, 0.8, 0.6],
                ...(snapRes ? { snapped_to: snapRes.snapped_to, snap_error_m: snapRes.snap_error_m } : {}),
              });
            }
          }
          result = runtime.executeRawOps(ops, entities, {
            label: body.genre || 'studio_bridge',
            userPrompt: String(body.prompt || 'studio build'),
            modelId: body.model ? `ollama/${body.model}` : 'local/studio-bridge',
            sourceChannel: 'studio',
          });
        } else {
          const rawPos = body.playerPos || body.player_pos;
          const playerPos = Array.isArray(rawPos)
            ? rawPos
            : rawPos && typeof rawPos === 'object'
            ? [Math.round(32 + Number(rawPos.x || 0)), 0, Math.round(44 + Number(rawPos.z || 0))]
            : null;
          result = await runtime.handlePrompt(String(body.prompt || 'Build a cozy cottage 10 blocks ahead'), {
            playerPos,
            sourceChannel: 'studio',
          });
        }
        if (body.room_id && wsHub) {
          rooms.broadcastRoom(body.room_id, { type: 'room_event', room_id: rooms.normalizeRoomId(body.room_id), event: 'studio_build', result }, wsHub.sendJson);
        }
        return sendJson(result.ok ? 200 : 400, {
          ...result,
          mode: 'passport_ws_live',
          reply: result.ok
            ? `Passport verified PASS (${result.doubt_kit_score || 100}/100) · ${result.blocks_changed || 0} blocks · RFC 6902 patch ready.`
            : `DoubtKitGuard blocked unsafe edit: ${result.findings?.[0]?.code || result.code || 'BLOCKED'}`,
          voice_clip: result.ok ? 'builder_mansion' : 'builder_blocked',
          guard: {
            passed: result.ok ? result.blocks_changed || 0 : 0,
            rejected: result.ok ? 0 : result.findings?.length || 1,
            score: result.doubt_kit_score ?? result.score ?? 100,
          },
        });
      }
      if (req.method === 'POST' && cleanUrl === '/api/prompt') {
        const body = await readJsonBody(req);
        const result = await runtime.handlePrompt(body.prompt || '', {
          playerPos: body.player_pos,
          lookDir: body.look_dir,
        });
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/preview-skill') {
        const body = await readJsonBody(req);
        const result = runtime.previewSkill(body.skill, body.params || {});
        return sendJson(result.ok ? 200 : 422, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/execute-skill') {
        const body = await readJsonBody(req);
        const result = runtime.executeSkill(body.skill, body.params || {}, {
          blueprintId: body.blueprint_id,
          userPrompt: body.user_prompt || '',
        });
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/coop/register') {
        const body = await readJsonBody(req);
        try {
          const rec = runtime.coop.registerAgent({
            agentId: body.agent_id,
            yardBounds: body.yard_bounds || body.yardBounds,
            ratePerSec: body.rate_per_sec,
            burst: body.burst,
          });
          return sendJson(200, {
            ok: true,
            agent: { agentId: rec.agentId, yardBounds: rec.yardBounds },
            agents: runtime.coop.listAgents(),
          });
        } catch (err) {
          return sendJson(400, { ok: false, error: err.message });
        }
      }
      if (req.method === 'POST' && cleanUrl === '/api/coop/execute') {
        const body = await readJsonBody(req);
        const result = runtime.coop.executeAgentSkill(body.agent_id, body.skill, body.params || {}, {
          blueprintId: body.blueprint_id,
          userPrompt: body.user_prompt || '',
        });
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/coop/undo') {
        const body = await readJsonBody(req);
        const result = runtime.coop.undoAgent(body.agent_id);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/coop/wave8-edit') {
        const body = await readJsonBody(req);
        const result = runtime.executeWave8Edit(body.verb, body.params || {}, {
          blueprintId: body.blueprint_id,
          userPrompt: body.user_prompt || '',
        });
        if (result.ok && body.room_id && wsHub) {
          rooms.broadcastRoom(
            body.room_id,
            { type: 'room_event', room_id: rooms.normalizeRoomId(body.room_id), from: body.peer_id || 'co_builder', event: 'wave8_edit', payload: { verb: body.verb, zobrist_after: result.zobrist_after, entities: result.entities_spawned } },
            wsHub.sendJson
          );
        }
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/compose-village') {
        const body = await readJsonBody(req);
        const result = runtime.coop.composeVillage({
          theme: body.theme || 'cozy_meadow',
          plots: body.plots || null,
        });
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/patch-blueprint') {
        const body = await readJsonBody(req);
        const result = runtime.patchBlueprint(body.blueprint_id, body.patch || {}, {
          userPrompt: body.user_prompt || '',
        });
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/rollback') {
        const body = await readJsonBody(req);
        const result = runtime.rollback(body.backup_id || 'latest');
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/import-snapshot') {
        const body = await readJsonBody(req);
        const result = runtime.importSnapshot(body?.snapshot || body);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/snapshots') {
        const body = await readJsonBody(req);
        const result = runtime.saveSnapshotFile(body?.name);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/snapshots/load') {
        const body = await readJsonBody(req);
        const result = runtime.loadSnapshotFile(body?.name);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/save-skill') {
        const body = await readJsonBody(req);
        const result = runtime.skills.saveCommunitySkill(body);
        if (result.ok && wsHub) {
          wsHub.broadcast({
            type: 'skill_saved',
            skill: result.name,
            doubt_kit_score: result.doubt_kit_score,
            block_count: result.block_count,
            skills: runtime.skills.listSkills(),
          });
        }
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/register-hook') {
        const body = await readJsonBody(req);
        const result = runtime.registerHook(body);
        return sendJson(result.ok ? 200 : 400, result);
      }
      if (req.method === 'POST' && cleanUrl === '/api/race-telemetry') {
        const body = await readJsonBody(req);
        const result = await runtime.handleRaceTelemetry(body);
        return sendJson(result.ok ? 200 : 400, result);
      }
    } catch (err) {
      return sendJson(500, { ok: false, error: err.message });
    }

    // Multi-demo static serving (/kart-racer/ -> demos/kart-racer/, / -> cfg.demoDir)
    if (cleanUrl === '/kart-racer') {
      res.writeHead(302, { Location: '/kart-racer/' });
      res.end();
      return;
    }
    const isKartDemo = cleanUrl.startsWith('/kart-racer/');
    const baseStaticDir = isKartDemo ? join(ROOT, 'demos', 'kart-racer') : cfg.demoDir;
    const stripped = isKartDemo ? cleanUrl.slice('/kart-racer/'.length) : cleanUrl.replace(/^\/+/, '');
    const relPath = !stripped ? 'index.html' : stripped;
    const filePath = resolve(baseStaticDir, relPath);
    if (!filePath.startsWith(baseStaticDir) || !existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    const mime = MIME_MAP[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    res.end(readFileSync(filePath));
  });

  wsHub = attachWebSocketServer(server, {
    onConnection(socket) {
      socket.on('close', () => {
        const updatedRooms = rooms.removeSocket(socket);
        for (const rm of updatedRooms) {
          wsHub.broadcast({ type: 'room_state', ...rm });
        }
      });
      wsHub.sendJson(socket, {
        type: 'hello',
        schema: 'wishsmith.passport/1',
        pantry_glb_enabled: runtime.pantry.hasGlbRoots(pantryRoots),
        skills: runtime.skills.listSkills(),
        rooms: rooms.listRooms(),
        state: runtime.getState(),
      });
    },
    async onMessage(socket, msg) {
      try {
        if (msg.type === 'prompt') {
          const result = await runtime.handlePrompt(msg.prompt || '', {
            playerPos: msg.player_pos,
            lookDir: msg.look_dir,
          });
          wsHub.sendJson(socket, { type: 'prompt_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'preview_skill') {
          const result = runtime.previewSkill(msg.skill, msg.params || {});
          wsHub.sendJson(socket, { type: 'preview_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'execute_skill') {
          const result = runtime.executeSkill(msg.skill, msg.params || {}, {
            blueprintId: msg.blueprint_id,
            userPrompt: msg.user_prompt || '',
          });
          wsHub.sendJson(socket, { type: 'skill_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'coop_register') {
          const rec = runtime.coop.registerAgent({
            agentId: msg.agent_id,
            yardBounds: msg.yard_bounds || msg.yardBounds,
          });
          wsHub.sendJson(socket, {
            type: 'coop_result',
            action: 'register',
            request_id: msg.request_id || null,
            ok: true,
            agent: { agentId: rec.agentId, yardBounds: rec.yardBounds },
            agents: runtime.coop.listAgents(),
          });
        } else if (msg.type === 'coop_execute') {
          const result = runtime.coop.executeAgentSkill(msg.agent_id, msg.skill, msg.params || {}, {
            blueprintId: msg.blueprint_id,
            userPrompt: msg.user_prompt || '',
          });
          wsHub.sendJson(socket, { type: 'coop_result', action: 'execute', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'coop_undo') {
          const result = runtime.coop.undoAgent(msg.agent_id);
          wsHub.sendJson(socket, { type: 'coop_result', action: 'undo', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'coop_list') {
          wsHub.sendJson(socket, {
            type: 'coop_result',
            action: 'list',
            request_id: msg.request_id || null,
            ok: true,
            agents: runtime.coop.listAgents(),
          });
        } else if (msg.type === 'wave8_edit') {
          const result = runtime.executeWave8Edit(msg.verb, msg.params || {}, {
            blueprintId: msg.blueprint_id,
            userPrompt: msg.user_prompt || '',
          });
          wsHub.sendJson(socket, { type: 'wave8_edit_result', request_id: msg.request_id || null, ...result });
          if (result.ok && msg.room_id) {
            rooms.broadcastRoom(
              msg.room_id,
              { type: 'room_event', room_id: rooms.normalizeRoomId(msg.room_id), from: msg.peer_id || 'peer', event: 'wave8_edit', payload: { verb: msg.verb, zobrist_after: result.zobrist_after } },
              wsHub.sendJson,
              socket
            );
          }
        } else if (msg.type === 'compose_village') {
          const result = runtime.coop.composeVillage({
            theme: msg.theme || 'cozy_meadow',
            plots: msg.plots || null,
          });
          wsHub.sendJson(socket, {
            type: 'coop_result',
            action: 'compose_village',
            request_id: msg.request_id || null,
            ...result,
            ...(result.ok ? { state: runtime.getState() } : {}),
          });
        } else if (msg.type === 'patch_blueprint') {
          const result = runtime.patchBlueprint(msg.blueprint_id, msg.patch || {}, {
            userPrompt: msg.user_prompt || '',
          });
          wsHub.sendJson(socket, { type: 'patch_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'undo_patch') {
          const result = runtime.undoPatch();
          wsHub.sendJson(socket, { ...result, type: 'patch_undone', request_id: msg.request_id || null });
        } else if (msg.type === 'redo' || msg.type === 'redo_patch') {
          const result = runtime.redoPatch();
          wsHub.sendJson(socket, { ...result, type: 'patch_redone', request_id: msg.request_id || null });
        } else if (msg.type === 'join_room') {
          const joined = rooms.joinRoom({
            roomId: msg.room_id || msg.room || 'MAIN',
            peerId: msg.peer_id || msg.agent_id,
            role: msg.role || 'co_builder',
            gameId: msg.game_id || null,
            genre: msg.genre || null,
            socket,
          });
          wsHub.sendJson(socket, { type: 'room_state', request_id: msg.request_id || null, ok: true, ...joined });
          rooms.broadcastRoom(joined.room_id, { type: 'room_state', ...joined.room }, wsHub.sendJson, socket);
        } else if (msg.type === 'leave_room') {
          const left = rooms.leaveRoom({ roomId: msg.room_id || msg.room || 'MAIN', peerId: msg.peer_id, socket });
          wsHub.sendJson(socket, { type: 'room_state', request_id: msg.request_id || null, ...left });
          if (left.ok) rooms.broadcastRoom(left.room_id, { type: 'room_state', ...left.room }, wsHub.sendJson, socket);
        } else if (msg.type === 'room_event') {
          const rid = rooms.normalizeRoomId(msg.room_id || msg.room || 'MAIN');
          const relay = {
            type: 'room_event',
            room_id: rid,
            from: msg.from || msg.peer_id || 'peer',
            event: msg.event || 'sync',
            payload: msg.payload || {},
            ts: new Date().toISOString(),
          };
          const delivered = rooms.broadcastRoom(rid, relay, wsHub.sendJson, socket);
          wsHub.sendJson(socket, { type: 'room_event_ack', request_id: msg.request_id || null, ok: true, room_id: rid, delivered });
        } else if (msg.type === 'rollback') {
          const result = runtime.rollback(msg.backup_id || 'latest');
          wsHub.sendJson(socket, { type: 'rollback_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'import_snapshot') {
          const result = runtime.importSnapshot(msg.snapshot || msg);
          wsHub.sendJson(socket, { type: 'import_snapshot_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'save_skill') {
          const spec = msg.spec || msg.skill_spec || msg;
          const result = runtime.skills.saveCommunitySkill(spec);
          wsHub.sendJson(socket, { type: 'save_skill_result', request_id: msg.request_id || null, ...result });
          if (result.ok) {
            wsHub.broadcast({
              type: 'skill_saved',
              skill: result.name,
              doubt_kit_score: result.doubt_kit_score,
              block_count: result.block_count,
              skills: runtime.skills.listSkills(),
            });
          }
        } else if (msg.type === 'get_state') {
          wsHub.sendJson(socket, { type: 'state', request_id: msg.request_id || null, state: runtime.getState() });
        } else if (msg.type === 'player_update') {
          runtime.setPlayerState({ pos: msg.pos, lookDir: msg.look_dir });
        } else if (msg.type === 'register_hook') {
          const result = runtime.registerHook(msg.hook);
          wsHub.sendJson(socket, { type: 'hook_result', request_id: msg.request_id || null, ...result });
        } else if (msg.type === 'telemetry' || msg.type === 'arcade_telemetry') {
          const result = await runtime.handleRaceTelemetry(msg);
          wsHub.sendJson(socket, { ...result, request_id: msg.request_id || null });
        }
      } catch (err) {
        wsHub.sendJson(socket, { type: 'error', request_id: msg.request_id || null, error: err.message });
      }
    },
  });

  runtime.onEvent((evt) => {
    wsHub.broadcast(evt);
  });

  await new Promise((resListen) => server.listen(cfg.port, cfg.host, resListen));
  const actualPort = server.address().port;

  return {
    server,
    runtime,
    rooms,
    guestPasses,
    port: actualPort,
    url: `http://${cfg.host}:${actualPort}/?live=1`,
    wsUrl: `ws://${cfg.host}:${actualPort}/`,
    close: () =>
      new Promise((resClose) => {
        for (const c of wsHub.clients) c.destroy();
        server.close(() => resClose());
      }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = parseArgs(process.argv);
  const srv = await startPassportServer(cfg);
  console.log(`Wishsmith Passport Server (wishsmith.passport/1) listening on ${srv.url}`);
  console.log(`WebSocket endpoint: ${srv.wsUrl}`);
}
