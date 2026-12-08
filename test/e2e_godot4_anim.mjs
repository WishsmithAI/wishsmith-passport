// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Headless Godot 4.4.1 GLTFDocument + AnimationPlayer + OMI_physics_body Collider Verification (20/20 Batch 7 Assets)
 * Loads all 20 rigged/animated Batch 7 GLBs in Godot 4.4.1 from EITHER:
 *   - PASSPORT_PANTRY_PACK_MANIFEST + PASSPORT_PANTRY_PACKS_DIR (Pantry v2.1.1 Range-206 binary packs), OR
 *   - PASSPORT_FORGE_DROPS_DIR (loose Batch 7 Smart GLBs)
 * Verifies ERR_OK parse, AnimationPlayer + Skeleton3D baked clips, live playback, and CollisionObject3D -> CollisionShape3D children.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectGlbBuffer } from '../src/core/glb_inspector.mjs';
import { PantryPackReader } from '../src/core/pantry_pack_reader.mjs';

async function main() {
  const godotBin = process.env.GODOT_BIN || process.env.GODOT;
  const packManifestPath = process.env.PASSPORT_PANTRY_PACK_MANIFEST;
  const packsDir = process.env.PASSPORT_PANTRY_PACKS_DIR || null;
  const dropsDir = process.env.PASSPORT_FORGE_DROPS_DIR;
  const b7AssetsDir = dropsDir
    ? join(dropsDir, 'batch_7_living_rigged_animated_creatures_heroes_and_props', 'assets')
    : null;

  const hasPacks = Boolean(packManifestPath && existsSync(packManifestPath));
  const hasDrops = Boolean(b7AssetsDir && existsSync(b7AssetsDir));

  if (!godotBin || !existsSync(godotBin) || (!hasPacks && !hasDrops)) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'GODOT_BIN or Batch 7 pack/drops not set' }));
    return;
  }

  const projDir = mkdtempSync(join(tmpdir(), 'passport-gd-anim-'));
  try {
    const probeAssetsDir = hasPacks ? join(projDir, 'extracted_anim_assets') : b7AssetsDir;
    let sourceMode = hasPacks ? 'pantry_v211_packs' : 'forge_batch7_dir';
    let omiValidCount = 0;

    if (hasPacks) {
      const reader = new PantryPackReader({ manifestPath: packManifestPath, packsDir });
      const animEntries = reader
        .listAssets()
        .filter((a) => a.id.startsWith('anim_') && a.rigged)
        .sort((a, b) => a.id.localeCompare(b.id));
      assert.equal(animEntries.length, 20, `Expected 20 rigged anim_* entries in pack_manifest.json, got ${animEntries.length}`);
      mkdirSync(probeAssetsDir, { recursive: true });
      for (const entry of animEntries) {
        const slice = await reader.readAssetBytes(entry.id, { verifySha256: true });
        assert.equal(slice.ok, true, `Failed reading ${entry.id}: ${slice.error}`);
        assert.equal(slice.verified_sha256, true);
        const insp = inspectGlbBuffer(slice.buffer);
        assert.equal(insp.godot4_compatible, true, `${entry.id} not Godot 4 compatible`);
        assert.equal(insp.omi_collider_valid, true, `${entry.id} failed OMI_physics_body.collider check: ${JSON.stringify(insp.omi_missing_collider_nodes)}`);
        if (insp.omi_collider_valid) omiValidCount++;
        writeFileSync(join(probeAssetsDir, `${entry.id}.glb`), slice.buffer);
      }
    } else {
      const glbs = readdirSync(b7AssetsDir).filter((f) => f.endsWith('.glb')).sort();
      assert.equal(glbs.length, 20, `Expected 20 Batch 7 GLBs, got ${glbs.length}`);
      for (const f of glbs) {
        const insp = inspectGlbBuffer(readFileSync(join(b7AssetsDir, f)));
        if (insp.omi_collider_valid) omiValidCount++;
      }
    }

    writeFileSync(
      join(projDir, 'project.godot'),
      'config_version=5\n\n[application]\nconfig/name="PassportAnimProbe"\nconfig/features=PackedStringArray("4.4", "GL Compatibility")\n',
      'utf8'
    );
    const outPath = join(projDir, 'anim_probe.json').replace(/\\/g, '/');
    const dirEsc = probeAssetsDir.replace(/\\/g, '/');

    const gd = `extends SceneTree

func _find_anim_player(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n
	for c in n.get_children():
		var f := _find_anim_player(c)
		if f != null:
			return f
	return null

func _find_skeleton(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var f := _find_skeleton(c)
		if f != null:
			return f
	return null

func _audit_colliders(root: Node) -> Dictionary:
	var bodies := 0
	var missing := 0
	var stack: Array[Node] = [root]
	while stack.size() > 0:
		var node: Node = stack.pop_back()
		if node is CollisionObject3D:
			bodies += 1
			var has_shape := false
			for ch in node.get_children():
				if ch is CollisionShape3D:
					has_shape = true
					break
			if not has_shape:
				missing += 1
		for ch in node.get_children():
			stack.append(ch)
	return {"bodies": bodies, "missing": missing}

func _initialize() -> void:
	var dir := DirAccess.open("${dirEsc}")
	var passed := 0
	var total_bodies := 0
	var total_missing_colliders := 0
	var failed: Array = []
	var rows: Dictionary = {}
	if dir != null:
		dir.list_dir_begin()
		var fn := dir.get_next()
		while fn != "":
			if fn.ends_with(".glb"):
				var doc := GLTFDocument.new()
				var st := GLTFState.new()
				var err := doc.append_from_file("${dirEsc}/" + fn, st)
				if err != OK:
					failed.append({"file": fn, "err": err})
				else:
					var scene := doc.generate_scene(st)
					var ap := _find_anim_player(scene)
					var sk := _find_skeleton(scene)
					var col := _audit_colliders(scene)
					total_bodies += int(col["bodies"])
					total_missing_colliders += int(col["missing"])
					var clips := Array(ap.get_animation_list()) if ap != null else []
					var played := false
					if ap != null and clips.size() > 0:
						var chosen := "idle" if clips.has("idle") else str(clips[0])
						ap.play(chosen)
						ap.advance(0.15)
						played = ap.current_animation == chosen
					if err == OK and ap != null and sk != null and clips.has("idle") and played:
						passed += 1
						rows[fn] = {"clips": clips, "bones": sk.get_bone_count(), "played": played, "collision_bodies": col["bodies"], "missing_colliders": col["missing"]}
					else:
						failed.append({"file": fn, "ap": ap != null, "sk": sk != null, "clips": clips, "played": played, "colliders": col})
					if scene != null:
						scene.free()
			fn = dir.get_next()
		dir.list_dir_end()
	var f := FileAccess.open("${outPath}", FileAccess.WRITE)
	f.store_string(JSON.stringify({
		"ok": failed.size() == 0 and passed == 20,
		"passed": passed,
		"colliders_ok": total_missing_colliders == 0,
		"collision_bodies": total_bodies,
		"missing_colliders": total_missing_colliders,
		"failed": failed,
		"assets": rows
	}))
	f.close()
	quit(0 if (failed.size() == 0 and passed == 20) else 1)
`;
    writeFileSync(join(projDir, 'probe_anim.gd'), gd, 'utf8');

    const res = await new Promise((resolveRun, rejectRun) => {
      const child = spawn(godotBin, ['--headless', '--path', projDir, '--script', 'res://probe_anim.gd'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { stdout += String(d); });
      child.stderr.on('data', (d) => { stderr += String(d); });
      const timer = setTimeout(() => { child.kill(); rejectRun(new Error('Godot anim probe timeout')); }, 30000);
      child.on('exit', (code) => { clearTimeout(timer); resolveRun({ status: code, stdout, stderr }); });
    });

    const out = JSON.parse(readFileSync(join(projDir, 'anim_probe.json'), 'utf8'));
    assert.equal(res.status, 0, `Godot exited ${res.status}: ${res.stdout}\n${res.stderr}\n${JSON.stringify(out)}`);
    assert.equal(out.ok, true);
    assert.equal(out.passed, 20);
    if (sourceMode === 'pantry_v211_packs') {
      assert.equal(out.colliders_ok, true, `Godot 4.4.1 reported missing colliders: ${JSON.stringify(out)}`);
    }
    console.log(JSON.stringify({
      ok: true,
      source: sourceMode,
      passed: out.passed,
      omi_valid_glb: omiValidCount,
      colliders_ok: out.colliders_ok,
      collision_bodies: out.collision_bodies,
      missing_colliders: out.missing_colliders,
      sample: out.assets['anim_koala_cute.glb'],
    }));
  } finally {
    try { rmSync(projDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
