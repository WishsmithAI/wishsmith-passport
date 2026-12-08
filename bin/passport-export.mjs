#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport Procedural Skill-to-GLB/OBJ CLI (`wishsmith-passport-export`)
 * Compiles any Voyager executable spatial skill, verifies DoubtKitGuard (100/100 PASS),
 * exports face-culled binary glTF 2.0 (.glb) or Wavefront (.obj + .mtl), and proves
 * Godot 4.4.1 GLB compatibility via inspectGlbBuffer().
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { VoxelWorld } from '../src/core/voxel_world.mjs';
import { validateBuildPlan } from '../src/core/doubt_kit_guard.mjs';
import { inspectGlbBuffer } from '../src/core/glb_inspector.mjs';
import { exportWorldToGlb, exportWorldToObj } from '../src/core/mesh_exporter.mjs';
import { PantryResolver } from '../src/core/pantry_resolver.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { VILLAGE_THEMES } from '../src/protocol/coop_coordinator.mjs';

export function exportSkillToMesh(skillName, options = {}) {
  const format = String(options.format || 'glb').toLowerCase();
  if (format !== 'glb' && format !== 'obj') {
    throw new Error(`Unsupported format '${format}' (expected glb or obj)`);
  }
  const origin = Array.isArray(options.origin) ? options.origin : [14, 0, 14];
  const reg = options.registry || new SkillRegistry({ resolver: new PantryResolver() });
  const params =
    skillName === 'spawn_pantry_asset'
      ? { asset_id: options.assetId || 'animal_cow', pos: origin }
      : { origin, ...(options.params || {}) };

  const world = new VoxelWorld();
  const compiled = reg.executeSkill(skillName, params);
  const guard = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
  if (guard.verdict !== 'PASS') {
    return {
      ok: false,
      skill: skillName,
      format,
      verdict: guard.verdict,
      findings: guard.findings,
    };
  }
  for (const op of compiled.blocks || []) {
    world.setBlock(op.x, op.y, op.z, op.kind);
  }

  if (format === 'glb') {
    const res = exportWorldToGlb(world, {
      objectName: skillName,
      centerXZ: options.centerXZ !== false,
      groundToZero: options.groundToZero !== false,
    });
    const inspector = inspectGlbBuffer(res.glbBuffer);
    const ok = Boolean(inspector.ok && inspector.godot4_compatible && inspector.grounded_y0);
    if (options.outPath) {
      const absOut = resolve(options.outPath);
      mkdirSync(dirname(absOut), { recursive: true });
      writeFileSync(absOut, res.glbBuffer);
    }
    return {
      ok,
      skill: skillName,
      format: 'glb',
      outPath: options.outPath ? resolve(options.outPath) : null,
      stats: res.stats,
      inspector,
      glbBuffer: options.keepBuffer ? res.glbBuffer : undefined,
    };
  }

  const outAbs = options.outPath ? resolve(options.outPath) : null;
  const mtlName = outAbs ? `${outAbs.replace(/\.obj$/i, '')}.mtl` : 'passport_world.mtl';
  const mtlBasename = mtlName.split(/[\\/]/).pop();
  const objRes = exportWorldToObj(world, {
    mtllib: mtlBasename,
    objectName: skillName,
    centerXZ: options.centerXZ === true,
    groundToZero: options.groundToZero !== false,
  });
  if (outAbs) {
    mkdirSync(dirname(outAbs), { recursive: true });
    writeFileSync(outAbs, objRes.objText, 'utf8');
    writeFileSync(mtlName, objRes.mtlText, 'utf8');
  }
  return {
    ok: true,
    skill: skillName,
    format: 'obj',
    outPath: outAbs,
    mtlPath: outAbs ? mtlName : null,
    stats: objRes.stats,
    objText: options.keepBuffer ? objRes.objText : undefined,
    mtlText: options.keepBuffer ? objRes.mtlText : undefined,
  };
}

export function exportAllSkills(outDir = null, { format = 'glb', origin = [14, 0, 14] } = {}) {
  const reg = new SkillRegistry({ resolver: new PantryResolver() });
  const skills = reg.listSkills();
  const absOut = outDir ? resolve(outDir) : null;
  if (absOut) mkdirSync(absOut, { recursive: true });

  const results = [];
  const failures = [];
  for (const sk of skills) {
    const ext = format === 'obj' ? '.obj' : '.glb';
    const targetFile = absOut ? join(absOut, `${sk.name}${ext}`) : null;
    const res = exportSkillToMesh(sk.name, { format, origin, outPath: targetFile, registry: reg });
    results.push({
      skill: sk.name,
      ok: res.ok,
      blocks: res.stats?.blockCount ?? 0,
      triangles: res.stats?.triangles ?? 0,
      culledFaces: res.stats?.culledFaces ?? 0,
      bytes: res.stats?.bytes ?? null,
      godot4_compatible: res.inspector?.godot4_compatible ?? true,
      grounded_y0: res.inspector?.grounded_y0 ?? true,
    });
    if (!res.ok) failures.push({ skill: sk.name, error: res.findings || res.inspector });
  }
  return {
    ok: failures.length === 0,
    total: skills.length,
    passed: results.filter((r) => r.ok).length,
    failed: failures.length,
    failures,
    format,
    outDir: absOut,
    results,
  };
}

export function exportVillageToMesh(theme = 'cozy_meadow', options = {}) {
  const format = String(options.format || 'glb').toLowerCase();
  if (format !== 'glb' && format !== 'obj') {
    throw new Error(`Unsupported format '${format}' (expected glb or obj)`);
  }
  const workDir = mkdtempSync(join(tmpdir(), 'passport-export-village-'));
  try {
    const rt = new PassportRuntime({ baseDir: workDir, brainMode: 'local' });
    const vRes = rt.coop.composeVillage({ theme });
    if (!vRes.ok) {
      return { ok: false, theme, format, error: vRes.error || vRes.code || 'Village compose failed' };
    }
    if (format === 'glb') {
      const res = exportWorldToGlb(rt.world, {
        objectName: `village_${theme}`,
        centerXZ: options.centerXZ !== false,
        groundToZero: options.groundToZero !== false,
      });
      const inspector = inspectGlbBuffer(res.glbBuffer);
      const ok = Boolean(inspector.ok && inspector.godot4_compatible && inspector.grounded_y0);
      if (options.outPath) {
        const absOut = resolve(options.outPath);
        mkdirSync(dirname(absOut), { recursive: true });
        writeFileSync(absOut, res.glbBuffer);
      }
      return {
        ok,
        theme,
        format: 'glb',
        plots_built: vRes.plots_built,
        outPath: options.outPath ? resolve(options.outPath) : null,
        stats: res.stats,
        inspector,
        glbBuffer: options.keepBuffer ? res.glbBuffer : undefined,
      };
    }

    const outAbs = options.outPath ? resolve(options.outPath) : null;
    const mtlName = outAbs ? `${outAbs.replace(/\.obj$/i, '')}.mtl` : `village_${theme}.mtl`;
    const mtlBasename = mtlName.split(/[\\/]/).pop();
    const objRes = exportWorldToObj(rt.world, {
      mtllib: mtlBasename,
      objectName: `village_${theme}`,
      centerXZ: options.centerXZ === true,
      groundToZero: options.groundToZero !== false,
    });
    if (outAbs) {
      mkdirSync(dirname(outAbs), { recursive: true });
      writeFileSync(outAbs, objRes.objText, 'utf8');
      writeFileSync(mtlName, objRes.mtlText, 'utf8');
    }
    return {
      ok: true,
      theme,
      format: 'obj',
      plots_built: vRes.plots_built,
      outPath: outAbs,
      mtlPath: outAbs ? mtlName : null,
      stats: objRes.stats,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function exportSnapshotToMesh(snapshotOrPath, options = {}) {
  const format = String(options.format || 'glb').toLowerCase();
  if (format !== 'glb' && format !== 'obj') {
    throw new Error(`Unsupported format '${format}' (expected glb or obj)`);
  }
  let rawSnapshot = snapshotOrPath;
  if (typeof snapshotOrPath === 'string') {
    const absIn = resolve(snapshotOrPath);
    if (!existsSync(absIn)) {
      return { ok: false, format, code: 'SNAPSHOT_NOT_FOUND', error: `Snapshot file not found: ${snapshotOrPath}` };
    }
    rawSnapshot = JSON.parse(readFileSync(absIn, 'utf8'));
  }
  const workDir = mkdtempSync(join(tmpdir(), 'passport-export-snap-'));
  try {
    const rt = new PassportRuntime({ baseDir: workDir, brainMode: 'local' });
    const imp = rt.importSnapshot(rawSnapshot);
    if (!imp.ok) {
      return { ok: false, format, code: imp.code || 'SNAPSHOT_INVALID', error: imp.error, expected: imp.expected, actual: imp.actual };
    }
    if (format === 'glb') {
      const res = exportWorldToGlb(rt.world, {
        objectName: 'passport_snapshot',
        centerXZ: options.centerXZ !== false,
        groundToZero: options.groundToZero !== false,
      });
      const inspector = inspectGlbBuffer(res.glbBuffer);
      const ok = Boolean(inspector.ok && inspector.godot4_compatible && inspector.grounded_y0);
      if (options.outPath) {
        const absOut = resolve(options.outPath);
        mkdirSync(dirname(absOut), { recursive: true });
        writeFileSync(absOut, res.glbBuffer);
      }
      return {
        ok,
        format: 'glb',
        zobrist_hash: imp.zobrist_hash,
        canonical_sha256: imp.canonical_sha256,
        outPath: options.outPath ? resolve(options.outPath) : null,
        stats: res.stats,
        inspector,
        glbBuffer: options.keepBuffer ? res.glbBuffer : undefined,
      };
    }

    const outAbs = options.outPath ? resolve(options.outPath) : null;
    const mtlName = outAbs ? `${outAbs.replace(/\.obj$/i, '')}.mtl` : 'passport_snapshot.mtl';
    const mtlBasename = mtlName.split(/[\\/]/).pop();
    const objRes = exportWorldToObj(rt.world, {
      mtllib: mtlBasename,
      objectName: 'passport_snapshot',
      centerXZ: options.centerXZ === true,
      groundToZero: options.groundToZero !== false,
    });
    if (outAbs) {
      mkdirSync(dirname(outAbs), { recursive: true });
      writeFileSync(outAbs, objRes.objText, 'utf8');
      writeFileSync(mtlName, objRes.mtlText, 'utf8');
    }
    return {
      ok: true,
      format: 'obj',
      zobrist_hash: imp.zobrist_hash,
      canonical_sha256: imp.canonical_sha256,
      outPath: outAbs,
      mtlPath: outAbs ? mtlName : null,
      stats: objRes.stats,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const out = {
    skill: null,
    theme: null,
    fromSnapshot: null,
    allSkills: false,
    verifyAll: false,
    format: 'glb',
    outPath: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--skill' && argv[i + 1]) out.skill = argv[++i];
    else if (a === '--theme' && argv[i + 1]) out.theme = argv[++i];
    else if (a === '--from-snapshot' && argv[i + 1]) out.fromSnapshot = argv[++i];
    else if (a === '--all-skills') out.allSkills = true;
    else if (a === '--verify-all') out.verifyAll = true;
    else if (a === '--format' && argv[i + 1]) out.format = argv[++i].toLowerCase();
    else if (a === '--out' && argv[i + 1]) out.outPath = argv[++i];
    else if (a === '--json') out.json = true;
    else if (a === '-h' || a === '--help') out.help = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: wishsmith-passport-export (--skill <name> | --theme <theme> | --from-snapshot <path> | --all-skills | --verify-all) [--format glb|obj] [--out <path>] [--json]');
    process.exit(0);
  }
  if (args.verifyAll || args.allSkills) {
    const outDir = args.verifyAll ? null : (args.outPath || './exports');
    const summary = exportAllSkills(outDir, { format: args.format });
    const themeResults = Object.keys(VILLAGE_THEMES).map((t) =>
      exportVillageToMesh(t, {
        format: args.format,
        outPath: outDir ? join(outDir, `village_${t}.${args.format === 'obj' ? 'obj' : 'glb'}`) : null,
      })
    );
    const themesPassed = themeResults.filter((r) => r.ok).length;
    const themesFailed = themeResults.length - themesPassed;
    const overallOk = summary.ok && themesFailed === 0;
    console.log(
      JSON.stringify(
        args.json
          ? { ...summary, ok: overallOk, themes_passed: themesPassed, themes_failed: themesFailed, themeResults }
          : {
              ok: overallOk,
              total: summary.total,
              passed: summary.passed,
              failed: summary.failed,
              themes_total: themeResults.length,
              themes_passed: themesPassed,
              themes_failed: themesFailed,
              format: summary.format,
              outDir: summary.outDir,
            }
      )
    );
    if (!overallOk) process.exit(1);
    return;
  }

  if (args.fromSnapshot) {
    const ext = args.format === 'obj' ? '.obj' : '.glb';
    const outPath = args.outPath || `./passport_snapshot${ext}`;
    const res = exportSnapshotToMesh(args.fromSnapshot, { format: args.format, outPath });
    console.log(JSON.stringify(res));
    if (!res.ok) process.exit(1);
    return;
  }

  if (args.theme) {
    const ext = args.format === 'obj' ? '.obj' : '.glb';
    const outPath = args.outPath || `./village_${args.theme}${ext}`;
    const res = exportVillageToMesh(args.theme, { format: args.format, outPath });
    console.log(JSON.stringify(res));
    if (!res.ok) process.exit(1);
    return;
  }

  const skillName = args.skill || 'build_mansion';
  const ext = args.format === 'obj' ? '.obj' : '.glb';
  const outPath = args.outPath || `./${skillName}${ext}`;
  const res = exportSkillToMesh(skillName, { format: args.format, outPath });
  console.log(JSON.stringify(res));
  if (!res.ok) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
