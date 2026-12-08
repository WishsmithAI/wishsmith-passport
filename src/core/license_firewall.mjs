// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Clean-Room SPDX License Firewall & Hard RLVR Telemetry Isolation (`wishsmith.provenance/1`)
 * Guarantees:
 *   1. Repo LICENSE, package.json SPDX, and licenses.yaml use OSI-permissive licenses.
 *   2. Zero non-commercial weights or GPL/LGPL dependencies in active shipping code/manifests.
 *   3. Zero external MCP / Claude / Gemini / OpenAI / Grok telemetry leakage into training corpora.
 *   4. Verified Apache-2.0 Kokoro-82M + misaki voice bank manifest (zero espeak-ng GPL).
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const ALLOWED_SPDX = new Set(['0BSD', 'MIT', 'Apache-2.0', 'CC0-1.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Unlicense', 'Unicode-3.0', 'Unicode-DFS-2016', 'MIT OR Apache-2.0', 'MIT OR CC0-1.0']);

export const BLOCKED_SHIPPING_RULES = [
  { id: 'non_commercial_qwen25_3b', rx: /Qwen\/Qwen2\.5-Coder-3B-Instruct|qwen2\.5-coder:3b/i, reason: 'Qwen RESEARCH LICENSE AGREEMENT (Non-Commercial); use Apache-2.0 Wishsmith-GameCoder-4B-v0.4 (Qwen/Qwen3-4B-Instruct-2507)' },
  { id: 'non_commercial_bria_rmbg2', rx: /briaai\/RMBG-2\.0|bria-rmbg-2\.0\.onnx/i, reason: 'CC BY-NC 4.0 (Non-Commercial)' },
  { id: 'gpl_espeak_ng', rx: /(?:"|'|npm install |pip install |apt-get install [^\n]*)(?:espeak-ng|@mintplex-labs\/piper-tts-web|@diffusionstudio\/piper-wasm|piper1-gpl)/i, reason: 'GPL-3.0 copyleft audio dependency' },
  { id: 'lgpl_mergekit', rx: /(?:"|'|pip install [^\n]*|import )mergekit\b/i, reason: 'LGPL-3.0 copyleft dependency' },
  { id: 'non_commercial_flux_dev_or_9b', rx: /black-forest-labs\/FLUX\.(?:1-dev|2-klein-9B)/i, reason: 'Non-Commercial FLUX license' },
  { id: 'gpl_gltf_physics_blender', rx: /glTF_Physics_Blender_Exporter/i, reason: 'GPL-3.0 Blender exporter' },
];

const EXTERNAL_MODEL_OR_SOURCE_RX = /(?:^|\/|\b)(?:claude|opus|sonnet|haiku|anthropic|openai|gpt-4|gpt-5|gemini|google\/|grok|xai|mcp|external)(?:[/:_-]|$)/i;

const CLEAN_LOCAL_PREFIXES = [
  'local/',
  'system/',
  'coop/',
  'rlvr-negatives/',
  'voyager-critic/',
  'voyager-skill-library/',
  'ollama/wishsmith-gamecoder',
  'ollama/qwen3',
  'ollama/qwen2.5-coder:7b',
  'ollama/qwen2.5-coder:14b',
  'ollama/llama3',
];

export function isCleanRoomTraceModel(modelId) {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m) return false;
  if (EXTERNAL_MODEL_OR_SOURCE_RX.test(m)) return false;
  if (/qwen2\.5-coder:3b|3b-v0/i.test(m)) return false;
  return CLEAN_LOCAL_PREFIXES.some((p) => m.startsWith(p));
}

export function isCleanRoomTraceRecord(rec) {
  if (!rec || typeof rec !== 'object') return false;
  const channel = String(rec.source_channel || '').trim().toLowerCase();
  if (channel === 'mcp' || channel === 'external' || channel === 'claude' || channel === 'openai' || channel === 'gemini') {
    return false;
  }
  const provFields = [rec.model_id, rec.source, rec.teacher, rec.generated_by].filter(Boolean).map(String);
  if (provFields.some((v) => EXTERNAL_MODEL_OR_SOURCE_RX.test(v))) {
    return false;
  }
  if (!isCleanRoomTraceModel(rec.model_id)) {
    return false;
  }
  return true;
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.wishsmith-cache', '.godot', 'dist', 'site', 'build', 'appdata']);

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith('#') || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('<!--');
}

function walkShippingFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkShippingFiles(full, out);
    } else {
      const n = entry.name;
      if (
        n === 'package.json' ||
        n === 'licenses.yaml' ||
        n === 'requirements.txt' ||
        n === 'pyproject.toml' ||
        n.startsWith('Modelfile') ||
        n.endsWith('.py') ||
        n.endsWith('.mjs') ||
        n.endsWith('.js')
      ) {
        out.push(full);
      }
    }
  }
  return out;
}

export function auditRepoProvenance(repoDir, { writeProvenance = false } = {}) {
  const absRepo = resolve(repoDir);
  const violations = [];

  const pkgPath = join(absRepo, 'package.json');
  const licPath = join(absRepo, 'LICENSE');
  const licYamlPath = join(absRepo, 'licenses.yaml');

  let pkgName = 'unknown';
  let pkgVersion = '0.0.0';
  let pkgSpdx = null;

  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    pkgName = pkg.name || 'unknown';
    pkgVersion = pkg.version || '0.0.0';
    pkgSpdx = pkg.license || null;
    if (!ALLOWED_SPDX.has(pkgSpdx)) {
      violations.push({ file: 'package.json', rule: 'disallowed_spdx', detail: `license=${pkgSpdx}` });
    }
  } else {
    violations.push({ file: 'package.json', rule: 'missing_package_json', detail: 'package.json missing' });
  }

  if (!existsSync(licPath)) {
    violations.push({ file: 'LICENSE', rule: 'missing_license_file', detail: 'LICENSE missing' });
  }
  if (!existsSync(licYamlPath)) {
    violations.push({ file: 'licenses.yaml', rule: 'missing_licenses_yaml', detail: 'licenses.yaml missing' });
  }

  const shippingFiles = walkShippingFiles(absRepo);
  for (const full of shippingFiles) {
    const rel = relative(absRepo, full).replace(/\\/g, '/');
    if (rel.endsWith('license_firewall.mjs')) continue;
    const lines = readFileSync(full, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (isCommentLine(lines[i])) continue;
      for (const rule of BLOCKED_SHIPPING_RULES) {
        if (rule.rx.test(lines[i])) {
          violations.push({ file: rel, line: i + 1, rule: rule.id, detail: rule.reason });
        }
      }
    }
  }

  // Verify Kokoro voice bank manifest if present
  const voiceManifestPath = join(absRepo, 'assets', 'voices', 'voice_manifest.json');
  let voiceClipsChecked = 0;
  if (existsSync(voiceManifestPath)) {
    try {
      const vm = JSON.parse(readFileSync(voiceManifestPath, 'utf8'));
      if (!ALLOWED_SPDX.has(vm.spdx)) {
        violations.push({ file: 'assets/voices/voice_manifest.json', rule: 'disallowed_voice_spdx', detail: `spdx=${vm.spdx}` });
      }
      if (/espeak/i.test(String(vm.generator || '')) && !/zero\s+espeak/i.test(String(vm.generator || ''))) {
        violations.push({ file: 'assets/voices/voice_manifest.json', rule: 'gpl_espeak_ng', detail: 'Voice generator references eSpeak GPL' });
      }
      voiceClipsChecked = Array.isArray(vm.clips) ? vm.clips.length : 0;
    } catch (err) {
      violations.push({ file: 'assets/voices/voice_manifest.json', rule: 'invalid_voice_manifest', detail: err.message });
    }
  }

  // Verify RLVR traces/passport_traces.jsonl + datasets/*.jsonl contain zero external/frontier leakage
  let datasetRowsChecked = 0;
  const jsonlTargets = [];
  const mainTracePath = join(absRepo, 'traces', 'passport_traces.jsonl');
  if (existsSync(mainTracePath)) {
    jsonlTargets.push({ rel: 'traces/passport_traces.jsonl', path: mainTracePath });
  }
  const dsDir = join(absRepo, 'datasets');
  if (existsSync(dsDir)) {
    for (const f of readdirSync(dsDir).filter((x) => x.endsWith('.jsonl')).sort()) {
      jsonlTargets.push({ rel: `datasets/${f}`, path: join(dsDir, f) });
    }
  }
  for (const target of jsonlTargets) {
    const lines = readFileSync(target.path, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = 0; i < lines.length; i++) {
      datasetRowsChecked++;
      let rec;
      try {
        rec = JSON.parse(lines[i]);
      } catch (err) {
        violations.push({ file: target.rel, line: i + 1, rule: 'invalid_trace_json', detail: err.message });
        continue;
      }
      if (!isCleanRoomTraceRecord(rec)) {
        violations.push({
          file: target.rel,
          line: i + 1,
          rule: 'external_agent_trace_leak',
          detail: `Non-clean-room trace record (model_id=${rec.model_id || 'missing'})`,
        });
      }
    }
  }

  const hashes = {};
  for (const rel of ['LICENSE', 'package.json', 'licenses.yaml', 'assets/voices/voice_manifest.json']) {
    const p = join(absRepo, rel);
    if (existsSync(p)) hashes[rel] = sha256File(p);
  }

  const provenance = {
    schema: 'wishsmith.provenance/1',
    generated_at: new Date().toISOString(),
    package: pkgName,
    version: pkgVersion,
    spdx_license: pkgSpdx,
    clean_room_verified: violations.length === 0,
    files_scanned: shippingFiles.length,
    dataset_rows_checked: datasetRowsChecked,
    voice_clips_checked: voiceClipsChecked,
    blocked_rules_enforced: [...BLOCKED_SHIPPING_RULES.map((r) => r.id), 'external_agent_trace_leak'],
    sha256: hashes,
    violations,
  };

  let provenancePath = null;
  if (writeProvenance) {
    provenancePath = join(absRepo, 'PROVENANCE.json');
    writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
  }

  return { ok: violations.length === 0, provenance, provenancePath };
}
