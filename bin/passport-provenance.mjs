#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport SPDX Clean-Room License Firewall CLI
 * Verifies SPDX compliance, blocks NC/GPL dependencies, enforces zero external
 * MCP/frontier trace leakage, and writes PROVENANCE.json when requested.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepoProvenance } from '../src/core/license_firewall.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function runSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'passport-prov-'));
  try {
    const cleanDir = join(tmp, 'clean');
    mkdirSync(join(cleanDir, 'traces'), { recursive: true });
    writeFileSync(join(cleanDir, 'LICENSE'), 'MIT\n', 'utf8');
    writeFileSync(join(cleanDir, 'package.json'), JSON.stringify({ name: 'clean-passport', version: '3.7.0', license: 'MIT' }), 'utf8');
    writeFileSync(join(cleanDir, 'licenses.yaml'), 'spdx: MIT\n', 'utf8');
    writeFileSync(join(cleanDir, 'model.mjs'), 'export const MODEL = "Qwen/Qwen3-4B-Instruct-2507";\n', 'utf8');
    writeFileSync(join(cleanDir, 'traces', 'passport_traces.jsonl'), JSON.stringify({ schema: 'wishsmith.passport_trace/1', model_id: 'local/spatial-planner-v0.1', actions: [{ skill: 'lay_foundation' }] }) + '\n', 'utf8');
    const cleanRes = auditRepoProvenance(cleanDir, { writeProvenance: true });

    const badDir = join(tmp, 'bad');
    mkdirSync(join(badDir, 'traces'), { recursive: true });
    writeFileSync(join(badDir, 'LICENSE'), 'MIT\n', 'utf8');
    writeFileSync(join(badDir, 'package.json'), JSON.stringify({ name: 'bad-passport', version: '3.7.0', license: 'MIT' }), 'utf8');
    writeFileSync(join(badDir, 'licenses.yaml'), 'spdx: MIT\n', 'utf8');
    const blockedModelSlug = ['Qwen', 'Qwen2.5-Coder-3B-Instruct'].join('/');
    writeFileSync(join(badDir, 'bad.mjs'), `export const BAD = "${blockedModelSlug}";\n`, 'utf8');
    writeFileSync(join(badDir, 'traces', 'passport_traces.jsonl'), JSON.stringify({ schema: 'wishsmith.passport_trace/1', model_id: 'mcp/external-agent', source_channel: 'mcp', actions: [{ skill: 'lay_foundation' }] }) + '\n', 'utf8');
    const badRes = auditRepoProvenance(badDir);

    const ok =
      cleanRes.ok &&
      existsSync(join(cleanDir, 'PROVENANCE.json')) &&
      !badRes.ok &&
      badRes.provenance.violations.length === 2;
    console.log(JSON.stringify({ ok, clean_ok: cleanRes.ok, bad_violations: badRes.provenance.violations.length }));
    process.exit(ok ? 0 : 1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  runSelfTest();
}
const target = args.find((a) => !a.startsWith('-')) || ROOT;
const writeProvenance = args.includes('--write-provenance');
const asJson = args.includes('--json');
const res = auditRepoProvenance(target, { writeProvenance });

if (asJson) {
  console.log(JSON.stringify(res.provenance, null, 2));
} else {
  console.log(
    `PROVENANCE ${res.ok ? 'ok' : 'BLOCKED'} pkg=${res.provenance.package}@${res.provenance.version} spdx=${res.provenance.spdx_license} files=${res.provenance.files_scanned} rows=${res.provenance.dataset_rows_checked} voices=${res.provenance.voice_clips_checked} violations=${res.provenance.violations.length}`
  );
  for (const v of res.provenance.violations) {
    console.log(`  VIOLATION ${v.file}${v.line ? `:${v.line}` : ''} [${v.rule}] ${v.detail}`);
  }
}
process.exit(res.ok ? 0 : 1);
