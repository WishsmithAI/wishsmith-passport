/**
 * Live Headless Godot 4.4.1 GLTFDocument + AnimationPlayer Verification (20/20 Batch 7 Assets)
 * Loads all 20 rigged/animated Batch 7 GLBs in Godot 4.4.1, verifies ERR_OK parse,
 * locates AnimationPlayer + Skeleton3D, verifies baked clips, and advances AnimationPlayer live.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function main() {
  const godotBin = process.env.GODOT_BIN || process.env.GODOT;
  const dropsDir = process.env.PASSPORT_FORGE_DROPS_DIR;
  const b7AssetsDir = dropsDir
    ? join(dropsDir, 'batch_7_living_rigged_animated_creatures_heroes_and_props', 'assets')
    : null;

  if (!godotBin || !existsSync(godotBin) || !b7AssetsDir || !existsSync(b7AssetsDir)) {
    console.log(JSON.stringify({ ok: true, skipped: true, reason: 'GODOT_BIN or PASSPORT_FORGE_DROPS_DIR Batch 7 not set' }));
    return;
  }

  const glbs = readdirSync(b7AssetsDir).filter((f) => f.endsWith('.glb')).sort();
  assert.equal(glbs.length, 20, `Expected 20 Batch 7 GLBs, got ${glbs.length}`);

  const projDir = mkdtempSync(join(tmpdir(), 'passport-gd-anim-'));
  try {
    writeFileSync(
      join(projDir, 'project.godot'),
      'config_version=5\n\n[application]\nconfig/name="PassportAnimProbe"\nconfig/features=PackedStringArray("4.4", "GL Compatibility")\n',
      'utf8'
    );
    const outPath = join(projDir, 'anim_probe.json').replace(/\\/g, '/');
    const dirEsc = b7AssetsDir.replace(/\\/g, '/');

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

func _initialize() -> void:
	var dir := DirAccess.open("${dirEsc}")
	var passed := 0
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
					var clips := Array(ap.get_animation_list()) if ap != null else []
					var played := false
					if ap != null and clips.size() > 0:
						var chosen := "idle" if clips.has("idle") else str(clips[0])
						ap.play(chosen)
						ap.advance(0.15)
						played = ap.current_animation == chosen
					if err == OK and ap != null and sk != null and clips.has("idle") and played:
						passed += 1
						rows[fn] = {"clips": clips, "bones": sk.get_bone_count(), "played": played}
					else:
						failed.append({"file": fn, "ap": ap != null, "sk": sk != null, "clips": clips, "played": played})
					if scene != null:
						scene.free()
			fn = dir.get_next()
		dir.list_dir_end()
	var f := FileAccess.open("${outPath}", FileAccess.WRITE)
	f.store_string(JSON.stringify({"ok": failed.size() == 0 and passed == 20, "passed": passed, "failed": failed, "assets": rows}))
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
    console.log(JSON.stringify({ ok: true, passed: out.passed, sample: out.assets['anim_koala_cute.glb'] }));
  } finally {
    try { rmSync(projDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
