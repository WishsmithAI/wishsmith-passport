#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport Project Doctor CLI (`wishsmith-passport-doctor`)
 * Validates `passport.json` (`wishsmith.passport_hook/1`), Dual-Loop action dispatch,
 * engine adapter presence (`PassportClient.gd/.mjs/.cs`), GLB 4.4.1 compatibility
 * (rejecting Draco/quantization), and code cleanliness in any game directory.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectGlbFile } from '../src/core/glb_inspector.mjs';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { decideHookAction, validatePassportHook } from '../src/dual_loop/arcade_hook_driver.mjs';
import { detectEngine } from './passport-init.mjs';

const IGNORE_DIRS = new Set(['.git', 'node_modules', '.godot', 'appdata', 'site', 'backups']);
const ADAPTER_BY_ENGINE = {
  godot4: ['PassportClient.gd', 'scripts/PassportClient.gd'],
  web: ['passport-client.mjs', 'scripts/passport-client.mjs'],
  unity: ['PassportClient.cs', 'Scripts/PassportClient.cs'],
};

const CODE_EXTS = new Set(['.js', '.mjs', '.gd', '.cs', '.html']);

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (IGNORE_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function sampleTelemetryForGenre(genre) {
  if (genre === 'kart_racer') {
    return { lap: 1, rank: 2, gap_m: 4.5, next_curve: 0.12, boost_charge: 0.9, speed_mps: 32 };
  }
  if (genre === 'party_minigame') {
    return { nearest_target: [3, 0, -2], rival_dist: 4.2, score: 5 };
  }
  if (genre === 'platformer_3d') {
    return { hazard_ahead: true, checkpoint_dist: 6.0 };
  }
  if (genre === 'mini_golf') {
    return { hole_vec: [4, 0, 2], par: 3, stroke: 1 };
  }
  return { player_pos: [24, 0, 24], look_dir: [0, 0, 1] };
}

function findAdapterLocally(dir, engine) {
  const candidates = ADAPTER_BY_ENGINE[engine] || [];
  for (const rel of candidates) {
    if (existsSync(join(dir, rel))) return rel;
  }
  return null;
}

export async function diagnoseProject(targetDir = '.', { strictAdapter = false } = {}) {
  const absDir = resolve(targetDir);
  const errors = [];
  const warnings = [];
  const checks = [];

  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) {
    return {
      ok: false,
      dir: absDir,
      engine: 'unknown',
      errors: [`Directory does not exist: ${absDir}`],
      warnings,
      checks,
    };
  }

  const engine = detectEngine(absDir);
  const hookPath = join(absDir, 'passport.json');
  let hook = null;

  if (!existsSync(hookPath)) {
    errors.push('Missing passport.json sidecar');
    checks.push({ id: 'passport_json', ok: false, detail: 'missing passport.json' });
  } else {
    try {
      hook = JSON.parse(readFileSync(hookPath, 'utf8'));
      const hookCheck = validatePassportHook(hook);
      if (!hookCheck.ok) {
        errors.push(...hookCheck.errors.map((e) => `passport.json: ${e}`));
        checks.push({ id: 'passport_json', ok: false, detail: hookCheck.errors.join('; ') });
      } else {
        checks.push({
          id: 'passport_json',
          ok: true,
          detail: `${hook.game_id} (${hook.genre}, mode=${hook.mode}, ws=${hook.ws_port_default})`,
        });
      }
    } catch (err) {
      errors.push(`Invalid JSON in passport.json: ${err.message}`);
      checks.push({ id: 'passport_json', ok: false, detail: err.message });
    }
  }

  if (hook && checks.find((c) => c.id === 'passport_json')?.ok) {
    const brain = new BrainAdapter({ mode: 'local' });
    const decision = await decideHookAction(hook, sampleTelemetryForGenre(hook.genre), brain);
    const allowedSet = new Set(hook.allowed_actions || []);
    if (!decision.ok || !allowedSet.has(decision.action)) {
      const detail = `Action dispatch invalid (ok=${decision.ok}, action=${decision.action})`;
      errors.push(detail);
      checks.push({ id: 'hook_dispatch', ok: false, detail });
    } else {
      checks.push({ id: 'hook_dispatch', ok: true, detail: `action=${decision.action}` });
    }
  }

  const localAdapter = findAdapterLocally(absDir, engine);
  if (localAdapter) {
    checks.push({ id: 'engine_adapter', ok: true, detail: `${engine}: ${localAdapter}` });
  } else if (strictAdapter) {
    const detail = `Missing local ${engine} adapter (${(ADAPTER_BY_ENGINE[engine] || []).join(' or ')})`;
    errors.push(detail);
    checks.push({ id: 'engine_adapter', ok: false, detail });
  } else {
    warnings.push(`No local ${engine} adapter copy found (run wishsmith-passport-init --dir "${absDir}" to bundle one)`);
    checks.push({ id: 'engine_adapter', ok: true, detail: `${engine}: optional locally (warning emitted)` });
  }

  const allFiles = walkFiles(absDir);
  const glbFiles = allFiles.filter((f) => extname(f).toLowerCase() === '.glb');
  const badGlbs = [];
  for (const glb of glbFiles) {
    const info = inspectGlbFile(glb);
    if (!info.ok || !info.godot4_compatible) {
      badGlbs.push(`${relative(absDir, glb)} (${info.error || `draco=${info.hasDraco}, quant=${info.hasQuantization}`})`);
    }
  }
  if (badGlbs.length > 0) {
    errors.push(`Incompatible GLB asset(s): ${badGlbs.join('; ')}`);
    checks.push({ id: 'glb_assets', ok: false, detail: `${badGlbs.length}/${glbFiles.length} failed` });
  } else {
    checks.push({ id: 'glb_assets', ok: true, detail: `${glbFiles.length} GLB(s) Godot-compatible` });
  }

  const evalPat = new RegExp('\\b' + 'ev' + 'al\\s*\\(|new ' + 'Func' + 'tion\\s*\\(');
  const secretPrefixes = ['sk-pr' + 'oj-', 'gh' + 'o_', 'AIz' + 'aSy'];
  const hygieneIssues = [];
  for (const f of allFiles) {
    if (!CODE_EXTS.has(extname(f).toLowerCase())) continue;
    const text = readFileSync(f, 'utf8');
    if (evalPat.test(text) || secretPrefixes.some((p) => text.includes(p))) {
      hygieneIssues.push(relative(absDir, f));
    }
  }
  if (hygieneIssues.length > 0) {
    errors.push(`Code safety scan flagged: ${hygieneIssues.join(', ')}`);
    checks.push({ id: 'code_safety', ok: false, detail: `${hygieneIssues.length} flagged` });
  } else {
    checks.push({ id: 'code_safety', ok: true, detail: '0 eval/secret violations' });
  }

  return {
    ok: errors.length === 0,
    schema: 'wishsmith.passport_doctor/1',
    dir: absDir,
    engine,
    game_id: hook?.game_id || null,
    genre: hook?.genre || null,
    checks,
    warnings,
    errors,
  };
}

function parseArgs(argv) {
  const out = { dirs: [], strict: false, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) {
      out.dirs.push(argv[++i]);
    } else if (a === '--strict') {
      out.strict = true;
    } else if (a === '--json') {
      out.json = true;
    } else if (a === '-h' || a === '--help') {
      out.help = true;
    } else if (!a.startsWith('-')) {
      out.dirs.push(a);
    }
  }
  if (out.dirs.length === 0) out.dirs.push('.');
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: wishsmith-passport-doctor [--dir <path>]... [--strict] [--json]');
    process.exit(0);
  }
  const results = [];
  for (const d of args.dirs) {
    results.push(await diagnoseProject(d, { strictAdapter: args.strict }));
  }
  const allOk = results.every((r) => r.ok);
  if (args.json) {
    console.log(JSON.stringify({ ok: allOk, reports: results }, null, 2));
  } else {
    for (const r of results) {
      const badge = r.ok ? 'PASS' : 'FAIL';
      console.log(`[${badge}] ${r.game_id || r.dir} (${r.engine}${r.genre ? `/${r.genre}` : ''})`);
      for (const c of r.checks) {
        console.log(`  - ${c.ok ? 'OK  ' : 'ERR '} ${c.id}: ${c.detail}`);
      }
      for (const w of r.warnings) {
        console.log(`  ! WARN ${w}`);
      }
      for (const e of r.errors) {
        console.log(`  x ERR  ${e}`);
      }
    }
  }
  if (!allOk) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
