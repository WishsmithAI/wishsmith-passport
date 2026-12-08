#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport — One-Command Drop-In Bootstrapper (`passport-init`)
 * Auto-detects Godot 4, HTML5/Web, or Unity projects and installs:
 *   1. Engine PassportClient adapter (Godot4 / Web / Unity)
 *   2. Valid wishsmith.passport_hook/1 `passport.json` sidecar (if missing)
 *   3. `.mcp.json` configuring the 6-tool `wishsmith-passport` stdio MCP server
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

export function detectEngine(targetDir) {
  if (existsSync(join(targetDir, 'project.godot'))) return 'godot4';
  if (existsSync(join(targetDir, 'Assets')) || existsSync(join(targetDir, 'ProjectSettings'))) return 'unity';
  if (existsSync(join(targetDir, 'index.html'))) return 'web';
  const entries = existsSync(targetDir) ? readdirSync(targetDir) : [];
  if (entries.some((e) => e.endsWith('.html'))) return 'web';
  if (entries.some((e) => e.endsWith('.tscn') || e.endsWith('.gd'))) return 'godot4';
  return 'web';
}

export function initPassportInProject(targetDir, { engine = 'auto', genre = 'world_builder', dryRun = false, withCi = false } = {}) {
  const absTarget = resolve(targetDir);
  if (!existsSync(absTarget)) {
    throw new Error(`Target game directory does not exist: ${absTarget}`);
  }

  const resolvedEngine = engine === 'auto' ? detectEngine(absTarget) : engine;
  const gameSlug = basename(absTarget).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'my_game';
  const actionsWritten = [];

  // 1. Copy matching adapter
  let adapterSrc;
  let adapterDst;
  if (resolvedEngine === 'godot4') {
    adapterSrc = join(ROOT, 'adapters', 'godot4', 'PassportClient.gd');
    const scriptsDir = join(absTarget, 'scripts');
    if (!dryRun) mkdirSync(scriptsDir, { recursive: true });
    adapterDst = join(scriptsDir, 'PassportClient.gd');
  } else if (resolvedEngine === 'unity') {
    adapterSrc = join(ROOT, 'adapters', 'unity', 'PassportClient.cs');
    const scriptsDir = join(absTarget, 'Assets', 'Scripts');
    if (!dryRun) mkdirSync(scriptsDir, { recursive: true });
    adapterDst = join(scriptsDir, 'PassportClient.cs');
  } else {
    adapterSrc = join(ROOT, 'adapters', 'web', 'passport-client.mjs');
    adapterDst = join(absTarget, 'passport-client.mjs');
  }
  if (!dryRun) copyFileSync(adapterSrc, adapterDst);
  actionsWritten.push({ type: 'adapter', path: adapterDst });

  // 2. Write passport.json sidecar if not already present
  const hookPath = join(absTarget, 'passport.json');
  if (!existsSync(hookPath)) {
    const isBuilder = genre === 'world_builder' || genre === 'voxel_sandbox' || genre === 'cozy_animal_farm';
    const hookJson = {
      schema: 'wishsmith.passport_hook/1',
      game_id: gameSlug,
      genre,
      mode: isBuilder ? 'world_builder' : 'dual_loop_realtime',
      ws_port_default: 47812,
      telemetry_hz: 2,
      reflex_hz: 60,
      allowed_actions: isBuilder
        ? ['execute_skill', 'patch_blueprint', 'rollback_backup', 'spawn_pantry_asset', 'chat_callout']
        : ['move_vector', 'set_race_strategy', 'trigger_boost', 'chat_callout'],
      rollback_supported: isBuilder,
      ...(isBuilder ? { atomic_backup_required: true } : {}),
    };
    if (!dryRun) writeFileSync(hookPath, `${JSON.stringify(hookJson, null, 2)}\n`, 'utf8');
    actionsWritten.push({ type: 'passport_hook', path: hookPath });
  }

  // 3. Merge .mcp.json (portable command, zero user-specific paths)
  const mcpPath = join(absTarget, '.mcp.json');
  let mcpConfig = { mcpServers: {} };
  if (existsSync(mcpPath)) {
    try {
      const existing = JSON.parse(readFileSync(mcpPath, 'utf8'));
      if (existing && typeof existing === 'object') {
        mcpConfig = { ...existing, mcpServers: { ...(existing.mcpServers || {}) } };
      }
    } catch {
      // start fresh if invalid
    }
  }
  mcpConfig.mcpServers['wishsmith-passport'] = {
    command: 'npx',
    args: ['-y', 'wishsmith-passport-mcp'],
  };
  if (!dryRun) writeFileSync(mcpPath, `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8');
  actionsWritten.push({ type: 'mcp_config', path: mcpPath });

  // 4. Optional GitHub Actions CI workflow (--ci)
  if (withCi) {
    const wfDir = join(absTarget, '.github', 'workflows');
    const ciPath = join(wfDir, 'passport-check.yml');
    const ciYml = [
      'name: Wishsmith Passport Verification',
      '',
      'on:',
      '  push:',
      '    branches: [main]',
      '  pull_request:',
      '    branches: [main]',
      '',
      'jobs:',
      '  passport-doctor:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '      - uses: actions/setup-node@v4',
      '        with:',
      "          node-version: '22'",
      '      - name: Run Wishsmith Passport Doctor',
      '        run: npx -y wishsmith-passport-doctor --dir . --strict',
      '',
    ].join('\n');
    if (!dryRun) {
      mkdirSync(wfDir, { recursive: true });
      writeFileSync(ciPath, ciYml, 'utf8');
    }
    actionsWritten.push({ type: 'ci_workflow', path: ciPath });
  }

  return {
    ok: true,
    targetDir: absTarget,
    engine: resolvedEngine,
    genre,
    withCi,
    dryRun,
    written: actionsWritten,
  };
}

function parseCli(argv) {
  const out = { target: '.', engine: 'auto', genre: 'world_builder', dryRun: false, withCi: false };
  const positional = [];
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--engine' && argv[i + 1]) out.engine = argv[++i];
    else if (a === '--genre' && argv[i + 1]) out.genre = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--ci') out.withCi = true;
    else if (!a.startsWith('-')) positional.push(a);
  }
  if (positional[0]) out.target = positional[0];
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCli(process.argv);
  const res = initPassportInProject(opts.target, opts);
  console.log(JSON.stringify(res, null, 2));
}
