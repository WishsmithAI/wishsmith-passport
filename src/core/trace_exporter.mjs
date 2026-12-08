// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Contract 3: wishsmith.passport_trace/1 Trace Exporter
 * Writes anonymized build, edit, rollback, and Doubt-Kit-blocked trajectories
 * to traces/passport_traces.jsonl for Session 2's RLVR Wishsmith-GameCoder pipeline.
 */

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isCleanRoomTraceRecord } from './license_firewall.mjs';

export class TraceExporter {
  constructor(baseDir, { allowTrainingTraces = true } = {}) {
    this.baseDir = resolve(baseDir);
    this.tracePath = join(this.baseDir, 'traces', 'passport_traces.jsonl');
    this.allowTrainingTraces = Boolean(allowTrainingTraces);
    this.blockedExternalCount = 0;
    mkdirSync(dirname(this.tracePath), { recursive: true });
  }

  exportTrace(record) {
    if (!this.allowTrainingTraces || !isCleanRoomTraceRecord(record)) {
      this.blockedExternalCount++;
      return {
        exported: false,
        isolated: true,
        reason: 'EXTERNAL_TELEMETRY_ISOLATED',
        model_id: record?.model_id || 'unknown',
      };
    }
    const entry = {
      schema: 'wishsmith.passport_trace/1',
      ts: new Date().toISOString(),
      mode: record.mode || 'world_builder',
      model_id: record.model_id || 'local/spatial-planner-v0.1',
      user_prompt: String(record.user_prompt || ''),
      world_context: record.world_context || {},
      actions: Array.isArray(record.actions) ? record.actions : [],
      backup_verified: Boolean(record.backup_verified),
      doubt_kit_verdict: record.doubt_kit_verdict || 'PASS',
      doubt_kit_score: Number(record.doubt_kit_score ?? 100),
      ...(Array.isArray(record.findings) && record.findings.length > 0 ? { findings: record.findings } : {}),
      rollback_tested: Boolean(record.rollback_tested),
      ...(record.user_followup_edit ? { user_followup_edit: String(record.user_followup_edit) } : {}),
      ...(record.zobrist_before ? { zobrist_before: record.zobrist_before } : {}),
      ...(record.zobrist_after ? { zobrist_after: record.zobrist_after } : {}),
    };
    appendFileSync(this.tracePath, `${JSON.stringify(entry)}\n`, 'utf8');
    return entry;
  }

  readTraces() {
    if (!existsSync(this.tracePath)) return [];
    return readFileSync(this.tracePath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l));
  }

  dropCopy(targetPath) {
    const absTarget = resolve(targetPath);
    mkdirSync(dirname(absTarget), { recursive: true });
    if (existsSync(this.tracePath)) {
      copyFileSync(this.tracePath, absTarget);
      return true;
    }
    return false;
  }
}
