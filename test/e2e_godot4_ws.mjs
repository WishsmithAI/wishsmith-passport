// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Headless Godot 4.4.1 <-> passport-server.mjs 6-Stage WebSocket Integration E2E Test
 * Tests our real `adapters/godot4/PassportClient.gd` over localhost TCP WebSockets inside Godot 4.4.1:
 *   1. Connects & receives `passport_connected`
 *   2. Calls `preview_skill("build_observatory")` -> verifies `preview_received` (dry_run=true, ok=true)
 *   3. Calls `send_prompt` -> verifies `build_started`, `block_batch_received` (>= 600 ops), `entity_spawned` (3 animals), `build_completed`
 *   4. Calls `request_rollback` -> verifies `rollback_requested` restores Zobrist `0000000000000000`
 *   5. Calls `coop_register` + out-of-yard `coop_execute` -> verifies `coop_result_received` catches `COOP-R2-YARD-VIOLATION`
 *   6. Calls `send_telemetry` -> verifies `race_strategy_received` returns `apex_hug`
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPassportServer } from '../bin/passport-server.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');

async function main() {
  const godotBin = process.env.GODOT_BIN || process.env.GODOT;
  if (!godotBin || !existsSync(godotBin)) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'GODOT_BIN not set' }));
    return;
  }

  const srvWork = mkdtempSync(join(tmpdir(), 'passport-gd-srv-'));
  const gdProj = mkdtempSync(join(tmpdir(), 'passport-gd-proj-'));
  const skillsDir = join(srvWork, 'skills');
  mkdirSync(skillsDir, { recursive: true });
  const srv = await startPassportServer({ port: 0, baseDir: srvWork, skillsDir });

  try {
    mkdirSync(join(gdProj, 'scripts'), { recursive: true });
    copyFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), join(gdProj, 'scripts', 'PassportClient.gd'));
    writeFileSync(
      join(gdProj, 'project.godot'),
      'config_version=5\n\n[application]\nconfig/name="PassportWSProbe"\nconfig/features=PackedStringArray("4.4", "GL Compatibility")\n',
      'utf8'
    );

    const snapBuilderDir = join(srvWork, 'snap_builder');
    mkdirSync(snapBuilderDir, { recursive: true });
    const snapRt = new PassportRuntime({ baseDir: snapBuilderDir, brainMode: 'local' });
    const wellRes = snapRt.executeSkill('build_water_well', { origin: [18, 0, 18] });
    assert.equal(wellRes.ok, true);
    const portableWellSnap = snapRt.exportSnapshot();
    writeFileSync(join(gdProj, 'portable_well.json'), JSON.stringify(portableWellSnap), 'utf8');

    const outJsonPath = join(gdProj, 'ws_probe_result.json').replace(/\\/g, '/');
    const wsUrl = srv.wsUrl;

    const gdScript = `extends SceneTree

var client: Node
var stage: int = 0
var start_ms: int = 0
var blocks_received: int = 0
var entities_received: int = 0
var rollback_zobrist: String = ""
var race_line: String = ""
var connected_ok: bool = false
var preview_ok: bool = false
var build_ok: bool = false
var coop_guard_code: String = ""
var village_plots: int = 0
var village_blocks: int = 0
var village_rollback_zobrist: String = ""
var state_entity_count: int = -1
var state_first_asset: String = ""
var learned_skill: String = ""
var learned_skills_total: int = 0
var learned_skill_built: String = ""
var learned_blocks: int = 0
var snapshot_zobrist: String = ""
var snapshot_blocks: int = 0
var final_rollback_zobrist: String = ""
var room_members: int = 0
var patch_undone_zobrist: String = ""
var patch_redone_zobrist: String = ""

func _initialize() -> void:
	start_ms = Time.get_ticks_msec()
	var ClientScript = load("res://scripts/PassportClient.gd")
	client = ClientScript.new()
	client.ws_url = "${wsUrl}"
	client.passport_connected.connect(_on_connected)
	client.preview_received.connect(_on_preview)
	client.block_batch_received.connect(_on_blocks)
	client.entity_spawned.connect(_on_entity)
	client.build_completed.connect(_on_built)
	client.rollback_requested.connect(_on_rollback)
	client.coop_result_received.connect(_on_coop)
	client.race_strategy_received.connect(_on_race)
	client.state_received.connect(_on_state)
	client.skill_saved.connect(_on_skill_saved)
	client.snapshot_imported.connect(_on_snapshot_imported)
	client.patch_undone.connect(_on_patch_undone)
	client.patch_redone.connect(_on_patch_redone)
	client.room_state_received.connect(_on_room_state)
	get_root().add_child(client)
	client.connect_passport("${wsUrl}")

func _on_connected(_info: Dictionary) -> void:
	connected_ok = true
	if stage == 0:
		stage = 1
		client.preview_skill("build_observatory", {"origin": [14, 0, 14]})

func _on_preview(res: Dictionary) -> void:
	preview_ok = bool(res.get("ok", false)) and bool(res.get("dry_run", false))
	if stage == 1:
		stage = 2
		client.send_prompt("Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard", Vector3(32, 0, 44), Vector3(0, 0, -1))

func _on_blocks(ops: Array, _bp: String) -> void:
	blocks_received += ops.size()

func _on_entity(_ent: Dictionary) -> void:
	entities_received += 1

func _on_built(res: Dictionary) -> void:
	build_ok = bool(res.get("ok", false))
	if stage == 2:
		stage = 3
		client.request_rollback("latest")
	elif stage == 9:
		stage = 10
		client.request_state()
	elif stage == 13:
		learned_skill_built = str(res.get("skill", ""))
		learned_blocks = int(res.get("blocks_changed", 0))
		stage = 14
		client.request_rollback("latest")

func _on_rollback(snap: Dictionary) -> void:
	var z: String = str(snap.get("zobrist_hash", ""))
	if stage == 3:
		rollback_zobrist = z
		stage = 4
		client.coop_register("gd_mason", {"min": [4, 4], "max": [24, 24]})
	elif stage == 8:
		village_rollback_zobrist = z
		stage = 9
		client.execute_skill("spawn_pantry_asset", {"asset_id": "animal_red_panda", "pos": [20, 0, 20], "yaw": 0})
	elif stage == 11:
		stage = 12
		client.save_skill({
			"name": "build_gd_shrine",
			"description": "Godot invented lantern shrine",
			"defaults": {"origin": [18, 0, 18]},
			"steps": [
				{"primitive": "lay_foundation", "args": {"offset": [0, 0, 0], "w": 3, "d": 3, "mat": "stone"}},
				{"box": {"offset": [1, 1, 1], "size": [1, 2, 1], "kind": 1}},
				{"box": {"offset": [1, 3, 1], "size": [1, 1, 1], "kind": 11}}
			]
		})
	elif stage == 14:
		stage = 15
		var snap_raw := FileAccess.get_file_as_string("res://portable_well.json")
		var parsed_snap: Variant = JSON.parse_string(snap_raw)
		if typeof(parsed_snap) == TYPE_DICTIONARY:
			client.import_snapshot(parsed_snap)
		else:
			_finish(false, "Failed to parse portable_well.json")
	elif stage == 16:
		final_rollback_zobrist = z
		stage = 17
		client.join_room("GD42", "gd_probe_1", "co_builder")

func _on_room_state(info: Dictionary) -> void:
	if stage == 17:
		var rm: Variant = info.get("room", info)
		if typeof(rm) == TYPE_DICTIONARY:
			room_members = int(rm.get("member_count", 0))
		stage = 18
		client.request_undo_patch()

func _on_patch_undone(info: Dictionary) -> void:
	if stage == 18:
		patch_undone_zobrist = str(info.get("zobrist_hash", ""))
		stage = 19
		client.request_redo()

func _on_patch_redone(info: Dictionary) -> void:
	if stage == 19:
		patch_redone_zobrist = str(info.get("zobrist_hash", ""))
		_finish(true, "")

func _on_snapshot_imported(info: Dictionary) -> void:
	if stage == 15:
		snapshot_zobrist = str(info.get("zobrist_hash", ""))
		snapshot_blocks = int(info.get("block_count", 0))
		stage = 16
		client.request_rollback("latest")

func _on_skill_saved(info: Dictionary) -> void:
	if stage == 12:
		learned_skill = str(info.get("skill", ""))
		var skills_arr: Variant = info.get("skills", [])
		if typeof(skills_arr) == TYPE_ARRAY:
			learned_skills_total = skills_arr.size()
		stage = 13
		client.send_prompt("Build a gd shrine 10 blocks ahead", Vector3(32, 0, 44), Vector3(0, 0, -1))

func _on_state(st: Dictionary) -> void:
	if stage == 10:
		state_entity_count = int(st.get("entity_count", -1))
		var ents: Array = st.get("entities", [])
		if ents.size() > 0 and typeof(ents[0]) == TYPE_DICTIONARY:
			state_first_asset = str(ents[0].get("asset_id", ""))
		stage = 11
		client.request_rollback("latest")

func _on_coop(res: Dictionary) -> void:
	var act: String = str(res.get("action", ""))
	if act == "register" and stage == 4:
		stage = 5
		client.coop_execute("gd_mason", "build_market_stall", {"origin": [38, 0, 10]})
	elif act == "execute" and stage == 5:
		coop_guard_code = str(res.get("code", ""))
		stage = 6
		client.send_telemetry({
			"game_id": "turbo_meadow_kart",
			"genre": "kart_racer",
			"kart_id": "ai_1",
			"lap": 1,
			"rank": 2,
			"gap_m": 6.0,
			"next_curve": 0.42,
			"boost_charge": 0.8
		})
	elif act == "compose_village" and stage == 7:
		village_plots = int(res.get("plots_built", 0))
		village_blocks = int(res.get("total_blocks", 0))
		var pre_backup: String = str(res.get("pre_village_backup_id", "latest"))
		stage = 8
		client.request_rollback(pre_backup)

func _on_race(msg: Dictionary) -> void:
	var strat: Dictionary = msg.get("strategy", {})
	race_line = str(strat.get("line", ""))
	if stage == 6:
		stage = 7
		client.compose_village("enchanted_sanctuary")

func _process(_delta: float) -> bool:
	if Time.get_ticks_msec() - start_ms > 15000:
		_finish(false, "Timed out at stage %d (peer_state=%s)" % [stage, str(client._peer.get_ready_state())])
		return true
	return false

func _finish(ok: bool, err: String) -> void:
	var f := FileAccess.open("${outJsonPath}", FileAccess.WRITE)
	f.store_string(JSON.stringify({
		"ok": ok,
		"error": err,
		"connected_ok": connected_ok,
		"preview_ok": preview_ok,
		"build_ok": build_ok,
		"blocks_received": blocks_received,
		"entities_received": entities_received,
		"rollback_zobrist": rollback_zobrist,
		"coop_guard_code": coop_guard_code,
		"race_line": race_line,
		"village_plots": village_plots,
		"village_blocks": village_blocks,
		"village_rollback_zobrist": village_rollback_zobrist,
		"state_entity_count": state_entity_count,
		"state_first_asset": state_first_asset,
		"learned_skill": learned_skill,
		"learned_skills_total": learned_skills_total,
		"learned_skill_built": learned_skill_built,
		"learned_blocks": learned_blocks,
		"snapshot_zobrist": snapshot_zobrist,
		"snapshot_blocks": snapshot_blocks,
		"final_rollback_zobrist": final_rollback_zobrist,
		"room_members": room_members,
		"patch_undone_zobrist": patch_undone_zobrist,
		"patch_redone_zobrist": patch_redone_zobrist
	}))
	f.close()
	quit(0 if ok else 1)
`;
    writeFileSync(join(gdProj, 'probe_ws.gd'), gdScript, 'utf8');

    const res = await new Promise((resolveRun, rejectRun) => {
      const child = spawn(godotBin, ['--headless', '--path', gdProj, '--script', 'res://probe_ws.gd'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { stdout += String(d); });
      child.stderr.on('data', (d) => { stderr += String(d); });
      const timer = setTimeout(() => {
        child.kill();
        rejectRun(new Error(`Godot WS probe timed out\n${stdout}\n${stderr}`));
      }, 30000);
      child.on('exit', (code) => {
        clearTimeout(timer);
        resolveRun({ status: code, stdout, stderr });
      });
    });
    const probeJsonPath = join(gdProj, 'ws_probe_result.json');
    const probeRaw = existsSync(probeJsonPath) ? readFileSync(probeJsonPath, 'utf8') : '{}';
    assert.equal(res.status, 0, `Godot WS probe exited ${res.status}: ${probeRaw}\n${res.stdout}\n${res.stderr}`);
    const out = JSON.parse(probeRaw);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(out.connected_ok, true);
    assert.equal(out.preview_ok, true);
    assert.equal(out.build_ok, true);
    assert.equal(out.blocks_received >= 600, true, `Expected >= 600 blocks, got ${out.blocks_received}`);
    assert.equal(out.entities_received, 12);
    assert.equal(out.rollback_zobrist, '0000000000000000');
    assert.equal(out.coop_guard_code, 'COOP-R2-YARD-VIOLATION');
    assert.equal(out.race_line, 'apex_hug');
    assert.equal(out.village_plots, 4);
    assert.ok(out.village_blocks > 350, `Expected >350 village blocks, got ${out.village_blocks}`);
    assert.equal(out.village_rollback_zobrist, '0000000000000000');
    assert.equal(out.state_entity_count, 1);
    assert.equal(out.state_first_asset, 'animal_red_panda');
    assert.equal(out.learned_skill, 'build_gd_shrine');
    assert.ok(out.learned_skills_total >= 51, `Expected >=51 learned skills, got ${out.learned_skills_total}`);
    assert.equal(out.learned_skill_built, 'build_gd_shrine');
    assert.ok(out.learned_blocks >= 12, `Expected >=12 blocks for learned skill, got ${out.learned_blocks}`);
    assert.equal(out.snapshot_zobrist, portableWellSnap.zobrist_hash);
    assert.equal(out.snapshot_blocks, portableWellSnap.block_count);
    assert.equal(out.final_rollback_zobrist, '0000000000000000');
    assert.equal(out.room_members, 1);
    assert.equal(out.patch_undone_zobrist, '0000000000000000');
    assert.ok(out.patch_redone_zobrist && out.patch_redone_zobrist !== '0000000000000000');

    console.log(JSON.stringify(out));
  } finally {
    await srv.close();
    await new Promise((r) => setTimeout(r, 150));
    try { rmSync(srvWork, { recursive: true, force: true }); } catch {}
    try { rmSync(gdProj, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
