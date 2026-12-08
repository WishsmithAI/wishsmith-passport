#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport RLVR Training Dataset Compiler (`wishsmith-passport-rlvr`)
 * Converts verified `wishsmith.passport_trace/1` JSONL trajectories into Unsloth / TRL
 * ready ChatML SFT, DPO preference pairs, and GRPO online-reward prompt JSONL files
 * for training Apache-2.0 Wishsmith-GameCoder-4B-v0.4 (Qwen/Qwen3-4B-Instruct-2507) & 7B/14B on Colab / GPU clusters.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isCleanRoomTraceRecord } from '../src/core/license_firewall.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const DEFAULT_TRACE_FILE = join(ROOT, 'traces', 'passport_traces.jsonl');

export const PASSPORT_SYSTEM_PROMPT =
  'You are Wishsmith-GameCoder (wishsmith.passport/1), an embodied 3-layer spatial & real-time co-play agent. ' +
  'Respond strictly with valid grounded Voyager spatial skills or dual-loop allowed_actions JSON that pass DoubtKitGuard (100/100), ' +
  'respect player personal space (R7) and spawn pads (R8), and stay within plot bounds (R1).';

function formatUserPrompt(trace) {
  const ctx = trace.world_context && typeof trace.world_context === 'object' ? trace.world_context : {};
  const parts = [`[mode=${trace.mode}]`, String(trace.user_prompt || '').trim()];
  if (Object.keys(ctx).length > 0) {
    parts.push(`world_context=${JSON.stringify(ctx)}`);
  }
  return parts.join('\n');
}

function serializeActions(actions) {
  const arr = Array.isArray(actions) ? actions : [];
  return JSON.stringify(arr);
}

export function compileRlvrDatasets(traceFile = DEFAULT_TRACE_FILE) {
  const absSource = resolve(traceFile);
  if (!existsSync(absSource)) {
    throw new Error(`Trace file not found: ${absSource}`);
  }
  const lines = readFileSync(absSource, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rawTraces = lines.map((line, i) => {
    try {
      return JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSON at trace line ${i + 1}: ${err.message}`);
    }
  });

  const traces = [];
  let quarantinedExternalCount = 0;
  for (const t of rawTraces) {
    if (isCleanRoomTraceRecord(t)) {
      traces.push(t);
    } else {
      quarantinedExternalCount++;
    }
  }

  const passTraces = traces.filter((t) => t.doubt_kit_verdict === 'PASS' && Array.isArray(t.actions) && t.actions.length > 0);
  const blockTraces = traces.filter((t) => t.doubt_kit_verdict === 'BLOCK');

  const chatml = passTraces.map((t) => ({
    messages: [
      { role: 'system', content: PASSPORT_SYSTEM_PROMPT },
      { role: 'user', content: formatUserPrompt(t) },
      { role: 'assistant', content: serializeActions(t.actions) },
    ],
    metadata: {
      schema: 'wishsmith.passport_sft/1',
      mode: t.mode,
      model_id: t.model_id || 'unknown',
      score: Number(t.doubt_kit_score ?? 100),
      rollback_tested: Boolean(t.rollback_tested),
    },
  }));

  const worldPass = passTraces.filter((t) => t.mode === 'world_builder');
  const dpo = blockTraces.map((b, idx) => {
    const rejected = serializeActions(b.actions);
    const sameMode = passTraces.filter((p) => p.mode === b.mode);
    const pool = sameMode.length > 0 ? sameMode : worldPass.length > 0 ? worldPass : passTraces;
    let chosenTrace = pool.find((p) => serializeActions(p.actions) !== rejected && String(p.model_id || '').includes('critic'))
      || pool[(idx * 3) % pool.length];
    if (pool.length > 1 && serializeActions(chosenTrace.actions) === rejected) {
      chosenTrace = pool.find((p) => serializeActions(p.actions) !== rejected) || chosenTrace;
    }
    const chosen = serializeActions(chosenTrace.actions);
    const blockedCodes = Array.isArray(b.findings) && b.findings.length > 0
      ? [...new Set(b.findings.map((f) => String(f.code || 'DOUBT_KIT_BLOCKED')))]
      : ['DOUBT_KIT_BLOCKED'];
    return {
      prompt: formatUserPrompt(b),
      chosen,
      rejected,
      metadata: {
        schema: 'wishsmith.passport_dpo/1',
        mode: b.mode,
        blocked_codes: blockedCodes,
        chosen_model_id: chosenTrace.model_id || 'local',
        chosen_score: Number(chosenTrace.doubt_kit_score ?? 100),
      },
    };
  });

  const seenPrompts = new Set();
  const grpo = [];
  for (const t of traces) {
    const key = `${t.mode}::${t.user_prompt}`;
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    const firstAct = Array.isArray(t.actions) && t.actions[0] ? t.actions[0] : {};
    const expectedVerdict = t.doubt_kit_verdict === 'BLOCK' ? 'BLOCK' : 'PASS';
    const fallbackChosen = expectedVerdict === 'BLOCK' && worldPass.length > 0
      ? worldPass[grpo.length % worldPass.length].actions
      : t.actions || [];
    grpo.push({
      schema: 'wishsmith.passport_grpo/1',
      prompt: formatUserPrompt(t),
      mode: t.mode,
      expected_verdict: expectedVerdict,
      expected_skill: firstAct.skill || null,
      expected_genre: t.world_context?.genre || null,
      guard_codes: Array.isArray(t.findings) ? t.findings.map((f) => f.code).filter(Boolean) : [],
      world_context: t.world_context || {},
      reference_actions: fallbackChosen,
    });
  }

  return {
    ok: true,
    sourceFile: absSource,
    counts: {
      source: traces.length,
      quarantined_external: quarantinedExternalCount,
      chatml: chatml.length,
      dpo: dpo.length,
      grpo: grpo.length,
    },
    chatml,
    dpo,
    grpo,
  };
}

function toJsonl(rows) {
  return rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length > 0 ? '\n' : '');
}

function parseArgs(argv) {
  const out = {
    inFile: DEFAULT_TRACE_FILE,
    format: 'all',
    outPath: null,
    verifyAll: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--in' && argv[i + 1]) out.inFile = argv[++i];
    else if (a === '--format' && argv[i + 1]) out.format = argv[++i].toLowerCase();
    else if (a === '--out' && argv[i + 1]) out.outPath = argv[++i];
    else if (a === '--verify-all') out.verifyAll = true;
    else if (a === '--json') out.json = true;
    else if (a === '-h' || a === '--help') out.help = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: wishsmith-passport-rlvr [--in <traces.jsonl>] [--format chatml|dpo|grpo|all] [--out <file-or-dir>] [--verify-all] [--json]');
    process.exit(0);
  }
  const compiled = compileRlvrDatasets(args.inFile);
  if (args.verifyAll) {
    const ok =
      compiled.counts.quarantined_external === 0 &&
      compiled.counts.chatml >= 150 &&
      compiled.counts.dpo >= 20 &&
      compiled.counts.grpo >= 150 &&
      compiled.dpo.every((d) => d.chosen !== d.rejected && d.metadata.blocked_codes.length > 0);
    console.log(JSON.stringify({ ok, sourceFile: compiled.sourceFile, counts: compiled.counts }));
    if (!ok) process.exit(1);
    return;
  }

  const outTarget = args.outPath ? resolve(args.outPath) : resolve(ROOT, 'traces', 'datasets');
  if (args.format === 'all') {
    mkdirSync(outTarget, { recursive: true });
    writeFileSync(join(outTarget, 'passport_sft_chatml.jsonl'), toJsonl(compiled.chatml), 'utf8');
    writeFileSync(join(outTarget, 'passport_dpo.jsonl'), toJsonl(compiled.dpo), 'utf8');
    writeFileSync(join(outTarget, 'passport_grpo.jsonl'), toJsonl(compiled.grpo), 'utf8');
    console.log(JSON.stringify({ ok: true, format: 'all', outDir: outTarget, counts: compiled.counts }));
    return;
  }

  if (!['chatml', 'dpo', 'grpo'].includes(args.format)) {
    throw new Error(`Invalid --format '${args.format}' (expected chatml, dpo, grpo, or all)`);
  }
  const rows = compiled[args.format];
  const filePath = args.outPath ? outTarget : join(ROOT, 'traces', 'datasets', `passport_${args.format}.jsonl`);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, toJsonl(rows), 'utf8');
  console.log(JSON.stringify({ ok: true, format: args.format, outFile: filePath, count: rows.length }));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
