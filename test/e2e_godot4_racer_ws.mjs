#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Headless Godot 4.4.1 Dual-Loop Kart Racer WebSocket E2E Test
 * Instantiates the real `demos/godot4-kart-racer/scripts/main.gd` + `PassportClient.gd`,
 * auto-connects via `PASSPORT_WS_URL` -> registers `turbo_meadow_kart` hook ->
 * streams `2 Hz` kart telemetry while stepping 60 Hz spline reflex ticks ->
 * verifies live `race_strategy` & `boost_now` updates with zero blocking!
 */

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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

  const srvWork = mkdtempSync(join(tmpdir(), 'passport-gd-racer-srv-'));
  const gdProj = mkdtempSync(join(tmpdir(), 'passport-gd-racer-proj-'));
  const srv = await startPassportServer({ port: 0, baseDir: srvWork });

  try {
    mkdirSync(join(gdProj, 'scripts'), { recursive: true });
    copyFileSync(join(ROOT, 'demos', 'godot4-kart-racer', 'project.godot'), join(gdProj, 'project.godot'));
    copyFileSync(join(ROOT, 'demos', 'godot4-kart-racer', 'scripts', 'PassportClient.gd'), join(gdProj, 'scripts', 'PassportClient.gd'));
    copyFileSync(join(ROOT, 'demos', 'godot4-kart-racer', 'scripts', 'main.gd'), join(gdProj, 'scripts', 'main.gd'));
    // Register class_name PassportClient in headless temp project's .godot cache
    spawnSync(godotBin, ['--headless', '--path', gdProj, '--editor', '--quit'], { timeout: 10000, stdio: 'ignore' });

    const outJsonPath = join(gdProj, 'racer_probe_result.json').replace(/\\/g, '/');
    const probeScript = `extends SceneTree

var racer: Node3D
var start_ms: int = 0
var done: bool = false

func _initialize() -> void:
	start_ms = Time.get_ticks_msec()
	var RacerScript = load("res://scripts/main.gd")
	racer = RacerScript.new()
	get_root().add_child(racer)

func _physics_process(_delta: float) -> bool:
	if done:
		return true
	var elapsed := Time.get_ticks_msec() - start_ms
	if bool(racer.ws_connected) and int(racer.strategy_updates) >= 2:
		_finish(true, "")
		return true
	if elapsed > 10000:
		_finish(false, "Timed out waiting for racer WS telemetry loop (connected=%s updates=%d)" % [str(racer.ws_connected), int(racer.strategy_updates)])
		return true
	return false

func _finish(ok: bool, err: String) -> void:
	done = true
	var f := FileAccess.open("${outJsonPath}", FileAccess.WRITE)
	f.store_string(JSON.stringify({
		"ok": ok,
		"error": err,
		"ws_connected": bool(racer.ws_connected),
		"strategy_updates": int(racer.strategy_updates),
		"reflex_ms": float(racer.reflex_ms),
		"ai1_line": str(racer.ai_karts[0]["line"]),
		"ai2_line": str(racer.ai_karts[1]["line"]),
		"last_banter": str(racer.last_banter),
	}))
	f.close()
	quit(0 if ok else 1)
`;
    writeFileSync(join(gdProj, 'probe_racer.gd'), probeScript, 'utf8');

    const res = await new Promise((resolveRun, rejectRun) => {
      const child = spawn(godotBin, ['--headless', '--path', gdProj, '--script', 'res://probe_racer.gd'], {
        env: { ...process.env, PASSPORT_WS_URL: srv.wsUrl },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { stdout += String(d); });
      child.stderr.on('data', (d) => { stderr += String(d); });
      const timer = setTimeout(() => {
        child.kill();
        rejectRun(new Error(`Godot Racer WS probe timed out\n${stdout}\n${stderr}`));
      }, 25000);
      child.on('exit', (code) => {
        clearTimeout(timer);
        resolveRun({ status: code, stdout, stderr });
      });
    });

    const outFile = join(gdProj, 'racer_probe_result.json');
    const raw = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '{}';
    assert.equal(res.status, 0, `Godot Racer WS probe exited ${res.status}: ${raw}\n${res.stdout}\n${res.stderr}`);
    const out = JSON.parse(raw);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(out.ws_connected, true);
    assert.ok(out.strategy_updates >= 2, `Expected >=2 strategy updates, got ${out.strategy_updates}`);
    assert.ok(out.reflex_ms < 5.0, `Expected <5ms reflex tick, got ${out.reflex_ms}`);
    assert.equal(srv.runtime.hooks.has('turbo_meadow_kart'), true, 'Expected live hook registration for turbo_meadow_kart');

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
