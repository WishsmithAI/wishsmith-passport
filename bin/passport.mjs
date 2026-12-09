#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport Unified Umbrella CLI (`wishsmith-passport <subcommand>`)
 * Dispatches subcommands cleanly: serve, mcp, init, doctor, replay, export, rlvr, score, --version, --help.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreGrpoBatch, scoreGrpoCompletion } from '../src/rlvr/grpo_reward.mjs';
import { PantryResolver } from '../src/core/pantry_resolver.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';
import { VILLAGE_THEMES } from '../src/protocol/coop_coordinator.mjs';
import { DEFAULT_LLM_REQUEST_CONFIG } from '../src/brain/brain_adapter.mjs';
import { ARCADE_40_KITS, ARCADE_ALL_KITS, CANONICAL_G01_G20_GENRES } from '../src/dual_loop/arcade_kit_catalog.mjs';
import { PREVIEW_IFRAME_SANDBOX_ATTR } from '../src/core/preview_sandbox.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const PKG_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const SUBCOMMANDS = {
  serve: join(__dirname, 'passport-server.mjs'),
  server: join(__dirname, 'passport-server.mjs'),
  mcp: join(__dirname, 'passport-mcp.mjs'),
  init: join(__dirname, 'passport-init.mjs'),
  doctor: join(__dirname, 'passport-doctor.mjs'),
  replay: join(__dirname, 'passport-replay.mjs'),
  export: join(__dirname, 'passport-export.mjs'),
  rlvr: join(__dirname, 'passport-rlvr-export.mjs'),
  eval: join(__dirname, 'passport-eval.mjs'),
  provenance: join(__dirname, 'passport-provenance.mjs'),
  bench: join(ROOT, 'scripts', 'bench_passport.mjs'),
  site: join(ROOT, 'scripts', 'build_site.mjs'),
};

function printHelp() {
  console.log(`Wishsmith Agent Passport CLI v${PKG_VERSION} (wishsmith.passport/1)

Usage: wishsmith-passport <command> [options]

Commands:
  serve    [--port 47812]               Start HTTP + WebSocket Passport server
  mcp                                   Run scoped 6-tool stdio JSON-RPC MCP server
  init     <dir> [--ci]                 Drop-in adapter + passport.json (+ CI yml)
  info                                  Print runtime capabilities JSON
  doctor   [--dir <dir>] [--strict]     Validate hooks, adapters & Godot 4 GLBs
  export   (--skill S | --theme T)      Export Voyager skill/settlement to .GLB or .OBJ
  rlvr     (--format all | --verify-all) Compile Unsloth SFT/DPO/GRPO datasets
  eval     [--mode local|ollama]        Run 80-task RLVR model eval & --compare
  provenance [dir] [--write-provenance] Run SPDX clean-room license & trace firewall
  replay   [--in traces.jsonl]          Audit & deterministically replay RLVR traces
  bench                                 Run Layer 1-3 latency benchmark suite
  site                                  Build zero-CDN GitHub Pages showcase in site/
  score    [--self-test | --in file]    Run deterministic GRPO verifiable reward oracle
  --version                             Print CLI version
  --help                                Show this help message`);
}

function runScoreSelfTest() {
  const positives = [
    {
      name: 'valid_mansion',
      promptSpec: { mode: 'world_builder', expected_skill: 'build_mansion' },
      completion: JSON.stringify([{ skill: 'build_mansion', params: { origin: [24, 0, 22], stories: 2, porch: true, yard: true } }]),
    },
    {
      name: 'valid_cottage_fenced',
      promptSpec: { mode: 'world_builder', expected_skill: 'build_cottage' },
      completion: '```json\n[{"skill":"build_cottage","params":{"origin":[14,0,14]}}]\n```',
    },
    {
      name: 'valid_kart_strategy',
      promptSpec: { mode: 'dual_loop_realtime', allowed_actions: ['set_race_strategy', 'trigger_boost'] },
      completion: JSON.stringify([{ action: 'set_race_strategy', strategy: { line: 'apex_hug', aggression: 0.85, drift_style: 'early', boost_now: true } }]),
    },
  ];
  const negatives = [
    {
      name: 'floating_roof',
      promptSpec: { mode: 'world_builder' },
      completion: JSON.stringify([{ skill: 'negative_probe', params: { ops: [{ x: 18, y: 7, z: 18, kind: 4 }] } }]),
    },
    {
      name: 'player_burial',
      promptSpec: { mode: 'world_builder', world_context: { player_pos: [32, 0, 44] } },
      completion: JSON.stringify([{ skill: 'negative_probe', params: { ops: [{ x: 32, y: 0, z: 44, kind: 2 }] } }]),
    },
    {
      name: 'unknown_skill',
      promptSpec: { mode: 'world_builder' },
      completion: JSON.stringify([{ skill: 'nonexistent_magic_box', params: {} }]),
    },
    {
      name: 'invalid_json',
      promptSpec: { mode: 'world_builder' },
      completion: 'not json at all',
    },
  ];

  const posRes = positives.map((p) => ({ name: p.name, ...scoreGrpoCompletion(p.promptSpec, p.completion) }));
  const negRes = negatives.map((n) => ({ name: n.name, ...scoreGrpoCompletion(n.promptSpec, n.completion) }));
  const ok = posRes.every((r) => r.ok && r.reward >= 0.9) && negRes.every((r) => !r.ok && r.reward < 0);
  console.log(JSON.stringify({ ok, positives: posRes.length, negatives: negRes.length, meanPos: posRes[0].reward, minNeg: negRes[3].reward }));
  process.exit(ok ? 0 : 1);
}

function handleScore(args) {
  if (args.includes('--self-test')) {
    return runScoreSelfTest();
  }
  const inIdx = args.indexOf('--in');
  let raw = '';
  if (inIdx >= 0 && args[inIdx + 1]) {
    raw = readFileSync(resolve(args[inIdx + 1]), 'utf8');
  } else {
    raw = readFileSync(0, 'utf8');
  }
  const trimmed = raw.trim();
  const payload = trimmed.startsWith('[') ? JSON.parse(trimmed) : trimmed.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const summary = scoreGrpoBatch(payload);
  console.log(JSON.stringify(summary));
}

const args = process.argv.slice(2);
const cmd = args[0];

if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
  printHelp();
  process.exit(0);
}
if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
  console.log(`wishsmith-passport v${PKG_VERSION}`);
  process.exit(0);
}
if (cmd === 'score') {
  handleScore(args.slice(1));
  process.exit(0);
}
if (cmd === 'info') {
  const pantry = new PantryResolver();
  const registry = new SkillRegistry({ resolver: pantry });
  const themes = Object.keys(VILLAGE_THEMES);
  console.log(JSON.stringify({
    ok: true,
    schema: 'wishsmith.passport/1',
    version: PKG_VERSION,
    skills_count: registry.listSkills().length,
    arcade_kits_count: ARCADE_40_KITS.length,
    arcade_extended_kits_count: ARCADE_ALL_KITS.length,
    canonical_genres_count: CANONICAL_G01_G20_GENRES.length,
    llm_request_defaults: DEFAULT_LLM_REQUEST_CONFIG,
    preview_iframe_sandbox: PREVIEW_IFRAME_SANDBOX_ATTR,
    village_themes: themes,
    village_themes_count: themes.length,
    mcp_tools: 6,
    pantry_count: pantry.assets.size,
    adapters: ['web', 'godot4', 'unity'],
  }, null, 2));
  process.exit(0);
}

const scriptPath = SUBCOMMANDS[cmd];
if (!scriptPath) {
  console.error(`Unknown subcommand '${cmd}'. Run 'wishsmith-passport --help' for usage.`);
  process.exit(1);
}

const child = spawnSync(process.execPath, [scriptPath, ...args.slice(1)], { stdio: 'inherit' });
if (child.error) {
  console.error(child.error.message);
  process.exit(1);
}
process.exit(child.status ?? 0);
