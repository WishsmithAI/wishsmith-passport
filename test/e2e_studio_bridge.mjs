// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Cross-Process `3D Wishsmith Studio` <-> Passport Server <-> Godot 4.4.1 / Web Client Bridge E2E
 * - When PASSPORT_STUDIO_SERVER points to Session 2's `studio/server.mjs`, boots the REAL Studio server!
 * - Otherwise runs an in-process Studio protocol fixture (`wishsmith.studio_status/1`) for CI portability.
 * - When GODOT_BIN / GODOT is set, also spawns headless Godot 4.4.1 with `adapters/godot4/PassportClient.gd`
 *   joined to room `STUDIO1` and verifies live block batches, entity socket snapping, room events & RFC 6902 undo/redo!
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PassportClient } from '../adapters/web/passport-client.mjs';
import { startPassportServer } from '../bin/passport-server.mjs';
import { isCleanRoomTraceRecord } from '../src/core/license_firewall.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

function startFixtureStudioServer() {
  const srv = createServer(async (req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && cleanUrl === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ schema: 'wishsmith.studio_status/1', studio: 'FixtureStudio', ollama_online: false }));
      return;
    }
    if (req.method === 'POST' && cleanUrl === '/api/coplay') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ mode: 'offline_fallback', ok: false, reason: 'ollama_offline' }));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  return new Promise((resListen) => {
    srv.listen(0, '127.0.0.1', () => {
      resListen({
        port: srv.address().port,
        mode: 'fixture',
        close: () => new Promise((r) => srv.close(() => r())),
      });
    });
  });
}

async function bootStudioServer() {
  const studioPath = process.env.PASSPORT_STUDIO_SERVER;
  if (studioPath && existsSync(studioPath)) {
    const mod = await import(pathToFileURL(resolve(studioPath)).href);
    if (typeof mod.createStudioServer === 'function') {
      const srv = mod.createStudioServer({ ollamaUrl: 'http://127.0.0.1:1' });
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      return {
        port: srv.address().port,
        mode: 'real_session2_studio',
        close: () => new Promise((r) => srv.close(() => r())),
      };
    }
  }
  return startFixtureStudioServer();
}

function launchGodotWatcher(godotBin, wsUrl, outJsonPath) {
  const projDir = mkdtempSync(join(tmpdir(), 'passport-gd-studio-'));
  mkdirSync(join(projDir, 'scripts'), { recursive: true });
  copyFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), join(projDir, 'scripts', 'PassportClient.gd'));
  writeFileSync(
    join(projDir, 'project.godot'),
    'config_version=5\n\n[application]\nconfig/name="PassportStudioWatch"\nconfig/features=PackedStringArray("4.4", "GL Compatibility")\n',
    'utf8'
  );
  const outEsc = outJsonPath.replace(/\\/g, '/');
  const gd = `extends SceneTree

var client: Node
var connected: bool = false
var joined_room: bool = false
var batch_blocks: int = 0
var entities_seen: Array = []
var room_events: Array = []
var undo_zobrist: String = ""
var redo_zobrist: String = ""

func _initialize() -> void:
	var ClientScript = load("res://scripts/PassportClient.gd")
	client = ClientScript.new()
	client.passport_connected.connect(_on_connected)
	client.room_state_received.connect(_on_room_state)
	client.block_batch_received.connect(_on_blocks)
	client.entity_spawned.connect(_on_entity)
	client.patch_undone.connect(_on_undone)
	client.patch_redone.connect(_on_redone)
	client.room_event_received.connect(_on_room_event)
	get_root().add_child(client)
	client.connect_passport("${wsUrl}")

func _on_connected(_info: Dictionary) -> void:
	connected = true
	client.join_room("STUDIO1", "godot_studio_peer", "godot_viewer")

func _on_room_state(info: Dictionary) -> void:
	if str(info.get("room_id", "")) == "STUDIO1":
		joined_room = true

func _on_blocks(ops: Array, _bp: String) -> void:
	batch_blocks += ops.size()

func _on_entity(ent: Dictionary) -> void:
	entities_seen.append(str(ent.get("asset_id", "")))

func _on_undone(res: Dictionary) -> void:
	undo_zobrist = str(res.get("zobrist_hash", ""))

func _on_redone(res: Dictionary) -> void:
	redo_zobrist = str(res.get("zobrist_hash", ""))
	if redo_zobrist != "":
		_finish(0)

func _on_room_event(evt: Dictionary) -> void:
	room_events.append(str(evt.get("event", "")))

func _finish(code: int) -> void:
	var f := FileAccess.open("${outEsc}", FileAccess.WRITE)
	f.store_string(JSON.stringify({
		"ok": connected and joined_room and batch_blocks > 0 and entities_seen.size() >= 1 and undo_zobrist != "" and redo_zobrist != "",
		"connected": connected,
		"joined_room": joined_room,
		"batch_blocks": batch_blocks,
		"entities_seen": entities_seen,
		"room_events": room_events,
		"undo_zobrist": undo_zobrist,
		"redo_zobrist": redo_zobrist
	}))
	f.close()
	quit(code)
`;
  writeFileSync(join(projDir, 'watch.gd'), gd, 'utf8');
  const child = spawn(godotBin, ['--headless', '--path', projDir, '--script', 'res://watch.gd'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += String(d); });
  child.stderr.on('data', (d) => { logs += String(d); });
  const done = new Promise((resExit) => {
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      resExit({ timedOut: true, code: -1, logs });
    }, 20000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resExit({ timedOut: false, code, logs });
    });
  });
  return {
    projDir,
    done,
    cleanup: () => { try { rmSync(projDir, { recursive: true, force: true }); } catch {} },
  };
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'passport-studio-bridge-'));
  const studio = await bootStudioServer();
  const passport = await startPassportServer({ port: 0, baseDir: workDir, brain: 'local' });
  const jsClient = new PassportClient(passport.wsUrl);
  const godotBin = process.env.GODOT_BIN || process.env.GODOT;
  const useGodot = Boolean(godotBin && existsSync(godotBin));
  const gdOutPath = join(workDir, 'godot_studio_out.json');
  let godotWatcher = null;

  try {
    // 1. Verify Studio + Passport health endpoints
    const studioStat = await (await fetch(`http://127.0.0.1:${studio.port}/api/status`)).json();
    assert.equal(studioStat.schema, 'wishsmith.studio_status/1');
    const bridgeStat = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/status`)).json();
    assert.equal(bridgeStat.ok, true);
    assert.equal(bridgeStat.schema, 'wishsmith.studio_bridge/1');
    assert.equal(bridgeStat.voices_count, 36);

    // 2. Connect JS client + optional live Godot 4.4.1 into STUDIO1
    await jsClient.connect();
    const receivedEvents = [];
    jsClient.on('*', (msg) => receivedEvents.push(msg));
    const joined = await jsClient.joinRoom('STUDIO1', { peer_id: 'js_studio_viewer', role: 'co_builder' });
    assert.equal(joined.ok, true);

    if (useGodot) {
      godotWatcher = launchGodotWatcher(godotBin, passport.wsUrl, gdOutPath);
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const rm = await (await fetch(`http://127.0.0.1:${passport.port}/api/rooms`)).json();
        const stRoom = rm.rooms?.find((r) => r.room_id === 'STUDIO1');
        if (stRoom && stRoom.member_count >= 2) break;
        await new Promise((r) => setTimeout(r, 80));
      }
    }

    // 3. Probe Studio /api/coplay (offline_fallback) -> forward via Passport POST /api/studio/bridge
    const coplayResp = await (await fetch(`http://127.0.0.1:${studio.port}/api/coplay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Build a cottage 10 blocks ahead', genre: 'voxel' }),
    })).json();
    assert.equal(coplayResp.mode, 'offline_fallback');

    const buildRes = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Build a cottage 10 blocks ahead', room_id: 'STUDIO1', genre: 'voxel' }),
    })).json();
    assert.equal(buildRes.ok, true);
    assert.equal(buildRes.mode, 'passport_ws_live');
    assert.equal(buildRes.json_patch?.rfc, 'RFC 6902');
    assert.equal(buildRes.voice_clip, 'builder_mansion');

    // 4. Forward raw Studio string-kind blocks + grounded socket-snapped koala
    const rawBlockRes = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Place stone plinth + lantern + koala on top',
        room_id: 'STUDIO1',
        studio_coords: false,
        blocks: [
          { x: 18, y: 0, z: 18, kind: 'stone' },
          { x: 19, y: 0, z: 18, kind: 'lantern' },
        ],
        spawn_prop: 'koala',
        snap_to_block: [18, 0, 18],
      }),
    })).json();
    assert.equal(rawBlockRes.ok, true);
    const koalaEnt = (rawBlockRes.state?.entities || []).find((e) => e.asset_id === 'animal_koala');
    assert.ok(koalaEnt, `Expected animal_koala entity in state, got ${JSON.stringify(rawBlockRes.state?.entities)}`);
    assert.equal(koalaEnt.pos?.[1], 1);
    assert.equal(koalaEnt.snap_error_m, 0);
    const zobristBuilt = rawBlockRes.zobrist_after;

    // 5. Unsafe floating edit from Studio blocked by DoubtKitGuard (DK-FLOAT-01)
    const blockedRes = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Floating block test',
        blocks: [{ x: 12, y: 6, z: 12, kind: 'stone' }],
      }),
    }));
    assert.equal(blockedRes.status, 400);
    const blockedJson = await blockedRes.json();
    assert.equal(blockedJson.ok, false);
    assert.equal(blockedJson.voice_clip, 'builder_blocked');
    assert.equal(blockedJson.findings?.[0]?.code, 'DK-FLOAT-01');

    // 6. Reversible Studio RFC 6902 Undo & Redo
    const undoRes = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'undo', room_id: 'STUDIO1' }),
    })).json();
    assert.equal(undoRes.ok, true);
    assert.notEqual(undoRes.zobrist_hash, zobristBuilt);

    const redoRes = await (await fetch(`http://127.0.0.1:${passport.port}/api/studio/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'redo', room_id: 'STUDIO1' }),
    })).json();
    assert.equal(redoRes.ok, true);
    assert.equal(redoRes.zobrist_hash, zobristBuilt);

    // Allow broadcasts to settle & verify trace isolation
    await new Promise((r) => setTimeout(r, 120));
    const roomEventsJs = receivedEvents.filter((e) => e.type === 'room_event' && e.room_id === 'STUDIO1').map((e) => e.event);
    assert.ok(roomEventsJs.includes('studio_build'));

    const traceFile = join(workDir, 'traces', 'passport_traces.jsonl');
    if (existsSync(traceFile)) {
      const lines = readFileSync(traceFile, 'utf8').trim().split('\n').filter(Boolean);
      for (const ln of lines) {
        const row = JSON.parse(ln);
        assert.equal(isCleanRoomTraceRecord(row), true, `Unexpected polluted trace: ${ln}`);
      }
    }

    let godotResult = { skipped: true };
    if (godotWatcher) {
      const exitInfo = await godotWatcher.done;
      assert.equal(exitInfo.code, 0, `Godot watcher failed (${exitInfo.code}): ${exitInfo.logs}`);
      godotResult = JSON.parse(readFileSync(gdOutPath, 'utf8'));
      assert.equal(godotResult.ok, true, `Godot watcher assertions failed: ${JSON.stringify(godotResult)}`);
      assert.equal(godotResult.undo_zobrist, undoRes.zobrist_hash);
      assert.equal(godotResult.redo_zobrist, zobristBuilt);
    }

    console.log(JSON.stringify({
      ok: true,
      studio_mode: studio.mode,
      zobrist_built: zobristBuilt,
      undo_zobrist: undoRes.zobrist_hash,
      redo_zobrist: redoRes.zobrist_hash,
      room_events_js: roomEventsJs,
      godot: godotResult,
    }));
  } finally {
    if (godotWatcher) godotWatcher.cleanup();
    jsClient.close();
    await passport.close();
    await studio.close();
    try { rmSync(workDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
