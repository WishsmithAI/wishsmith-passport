#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Passport RLVR Trajectory Auditor & Deterministic Replay CLI
 * Audits traces/passport_traces.jsonl (wishsmith.passport_trace/1), verifies
 * schema invariants across all records, and deterministically replays standalone
 * Voyager spatial skills through DoubtKitGuard.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBuildPlan } from '../src/core/doubt_kit_guard.mjs';
import { isCleanRoomTraceRecord } from '../src/core/license_firewall.mjs';
import { VoxelWorld } from '../src/core/voxel_world.mjs';
import { SkillRegistry } from '../src/skills/registry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DEFAULT_TRACE_PATH = join(ROOT, 'traces', 'passport_traces.jsonl');
const NON_STANDALONE_PRIMITIVES = new Set(['build_walled_room', 'build_gable_roof', 'add_porch_or_balcony', 'patch_blueprint']);

export function auditTraceFile(filePath = DEFAULT_TRACE_PATH, { replay = true } = {}) {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return {
      ok: false,
      file: absPath,
      total: 0,
      pass: 0,
      block: 0,
      replay_verified: 0,
      schema_errors: [`Trace file not found: ${absPath}`],
      replay_failures: [],
    };
  }

  const rawLines = readFileSync(absPath, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const schemaErrors = [];
  const replayFailures = [];
  const byMode = {};
  const skillsSet = new Set();
  const genresSet = new Set();
  const findingCounts = {};
  let passCount = 0;
  let blockCount = 0;
  let rollbacksTested = 0;
  let replayVerified = 0;

  const reg = replay ? new SkillRegistry() : null;
  const cleanWorld = replay ? new VoxelWorld() : null;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    let rec;
    try {
      rec = JSON.parse(rawLines[i]);
    } catch (err) {
      schemaErrors.push(`Line ${lineNo}: invalid JSON (${err.message})`);
      continue;
    }

    if (rec?.schema !== 'wishsmith.passport_trace/1') {
      schemaErrors.push(`Line ${lineNo}: invalid schema '${rec?.schema}'`);
      continue;
    }
    if (!rec.mode || typeof rec.mode !== 'string') {
      schemaErrors.push(`Line ${lineNo}: missing string mode`);
    } else {
      byMode[rec.mode] = (byMode[rec.mode] || 0) + 1;
    }
    if (!rec.model_id || typeof rec.model_id !== 'string') {
      schemaErrors.push(`Line ${lineNo}: missing model_id`);
    } else if (!isCleanRoomTraceRecord(rec)) {
      schemaErrors.push(`Line ${lineNo}: non-clean-room external/frontier trace '${rec.model_id}' rejected`);
    }
    if (rec.doubt_kit_verdict !== 'PASS' && rec.doubt_kit_verdict !== 'BLOCK') {
      schemaErrors.push(`Line ${lineNo}: invalid doubt_kit_verdict '${rec.doubt_kit_verdict}'`);
    } else if (rec.doubt_kit_verdict === 'PASS') {
      passCount++;
    } else {
      blockCount++;
    }
    if (!Array.isArray(rec.actions) || rec.actions.length === 0) {
      schemaErrors.push(`Line ${lineNo}: missing non-empty actions array`);
      continue;
    }

    if (rec.rollback_tested) rollbacksTested++;
    if (Array.isArray(rec.findings)) {
      for (const f of rec.findings) {
        const code = String(f?.code || 'UNKNOWN');
        findingCounts[code] = (findingCounts[code] || 0) + 1;
      }
    }

    const firstAct = rec.actions[0];
    if (firstAct?.skill) skillsSet.add(firstAct.skill);
    if (rec.mode !== 'world_builder' && typeof rec.user_prompt === 'string' && rec.user_prompt.includes(':')) {
      const prefix = rec.user_prompt.split(':')[0];
      if (prefix && prefix !== 'race_telemetry') genresSet.add(prefix);
    }

    if (replay && rec.mode === 'world_builder' && rec.doubt_kit_verdict === 'PASS' && firstAct?.skill) {
      const skill = firstAct.skill;
      const params = firstAct.params || {};
      const originY = Number(params.origin?.[1] ?? 0);
      const posY = Number(params.pos?.[1] ?? 0);
      const isSelfContained =
        !NON_STANDALONE_PRIMITIVES.has(skill) &&
        (skill === 'spawn_pantry_asset' ? posY === 0 : originY === 0);

      if (isSelfContained) {
        try {
          const compiled = reg.executeSkill(skill, params);
          const guard = validateBuildPlan(cleanWorld, compiled.blocks || [], compiled.entities || []);
          if (guard.verdict === 'PASS' && guard.score === 100) {
            replayVerified++;
          } else {
            replayFailures.push(`Line ${lineNo} (${skill}): expected PASS 100, got ${guard.verdict} (${guard.score})`);
          }
        } catch (err) {
          replayFailures.push(`Line ${lineNo} (${skill}): ${err.message}`);
        }
      }
    }
  }

  return {
    ok: schemaErrors.length === 0 && replayFailures.length === 0 && rawLines.length > 0,
    file: absPath,
    total: rawLines.length,
    pass: passCount,
    block: blockCount,
    by_mode: byMode,
    skills_covered: [...skillsSet].sort(),
    genres_covered: [...genresSet].sort(),
    guard_findings: findingCounts,
    rollbacks_tested: rollbacksTested,
    replay_verified: replayVerified,
    clean_room_verified: schemaErrors.every((e) => !e.includes('external/frontier')),
    schema_errors: schemaErrors,
    replay_failures: replayFailures,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let target = DEFAULT_TRACE_PATH;
  let replay = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--no-replay') replay = false;
    else if (!args[i].startsWith('--')) target = resolve(args[i]);
  }
  const report = auditTraceFile(target, { replay });
  console.log(JSON.stringify(report));
  process.exit(report.ok ? 0 : 1);
}
