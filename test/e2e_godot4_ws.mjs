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
  const srv = await startPassportServer({ port: 0, baseDir: srvWork });

  try {
    mkdirSync(join(gdProj, 'scripts'), { recursive: true });
    copyFileSync(join(ROOT, 'adapters', 'godot4', 'PassportClient.gd'), join(gdProj, 'scripts', 'PassportClient.gd'));
    writeFileSync(
      join(gdProj, 'project.godot'),
      'config_version=5\n\n[application]\nconfig/name="PassportWSProbe"\nconfig/features=PackedStringArray("4.4", "GL Compatibility")\n',
      'utf8'
    );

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

func _on_rollback(snap: Dictionary) -> void:
	rollback_zobrist = str(snap.get("zobrist_hash", ""))
	if stage == 3:
		stage = 4
		client.coop_register("gd_mason", {"min": [4, 4], "max": [24, 24]})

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

func _on_race(msg: Dictionary) -> void:
	var strat: Dictionary = msg.get("strategy", {})
	race_line = str(strat.get("line", ""))
	_finish(true, "")

func _process(_delta: float) -> bool:
	if Time.get_ticks_msec() - start_ms > 10000:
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
		"race_line": race_line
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
    assert.ok(out.blocks_received >= 600, `Expected >= 600 blocks, got ${out.blocks_received}`);
    assert.equal(out.entities_received, 3);
    assert.equal(out.rollback_zobrist, '0000000000000000');
    assert.equal(out.coop_guard_code, 'COOP-R2-YARD-VIOLATION');
    assert.equal(out.race_line, 'apex_hug');

    console.log(JSON.stringify(out));
  } finally {
    await srv.close();
    rmSync(srvWork, { recursive: true, force: true });
    rmSync(gdProj, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
