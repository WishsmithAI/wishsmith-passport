#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Full 6-Tool Stdio JSON-RPC 2.0 MCP Server E2E Test
 * Tests initialize, tools/list (strictly 6 tools), ping, unknown-method error handling,
 * passport_list_skills (+ Pantry search), passport_execute_skill (NL prompt),
 * passport_world_state (include_blocks=true <= 24 KB VALID JSON check),
 * passport_patch_blueprint, passport_rollback (0000000000000000),
 * and passport_save_skill (PASS in isolated PASSPORT_SKILLS_DIR + BLOCK on floating skill).
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'passport-mcp-full-'));
  const baseDir = join(workDir, 'base');
  const skillsDir = join(workDir, 'community_skills');

  const child = spawn(process.execPath, [join(ROOT, 'bin', 'passport-mcp.mjs')], {
    env: {
      ...process.env,
      PASSPORT_BASE_DIR: baseDir,
      PASSPORT_SKILLS_DIR: skillsDir,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const rl = createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 1;

  rl.on('line', (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });

  const rpc = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++;
      const timer = setTimeout(() => rej(new Error(`MCP RPC timeout: ${method}`)), 10000);
      pending.set(id, (resp) => {
        clearTimeout(timer);
        res(resp);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  const callTool = async (name, args = {}) => {
    const resp = await rpc('tools/call', { name, arguments: args });
    assert.ok(resp.result?.content?.[0]?.text, `Empty tool reply for ${name}`);
    const raw = resp.result.content[0].text;
    assert.ok(Buffer.byteLength(raw, 'utf8') <= 24 * 1024, `${name} exceeded 24 KB MCP cap`);
    return { raw, data: JSON.parse(raw) };
  };

  try {
    // 1. initialize
    const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'mcp-full-e2e', version: '1.0' } });
    assert.equal(init.result?.serverInfo?.name, 'wishsmith-passport');
    assert.equal(init.result?.serverInfo?.version, PKG.version);
    console.log('MCP_PASS [1/10]: initialize & version match verified');

    // 2. tools/list strictly <= 6 tools (6 tools)
    const listed = await rpc('tools/list');
    assert.equal(listed.result?.tools?.length, 6);
    console.log('MCP_PASS [2/10]: tools/list returned exact 6-tool budget');

    // 3. ping
    const ping = await rpc('ping');
    assert.deepEqual(ping.result, {});
    console.log('MCP_PASS [3/10]: ping verified');

    // 4. unknown method -> -32601
    const unknown = await rpc('wishsmith/nonexistent_method');
    assert.equal(unknown.error?.code, -32601);
    console.log('MCP_PASS [4/10]: unknown JSON-RPC method returns -32601');

    // 5. passport_list_skills + Pantry query
    const { data: skillsData } = await callTool('passport_list_skills', { pantry_query: 'cow' });
    assert.ok(skillsData.skills.length >= 30, `Expected >= 30 skills, got ${skillsData.skills.length}`);
    assert.ok(skillsData.pantry_matches.some((a) => a.id === 'animal_cow'));
    console.log(`MCP_PASS [5/10]: passport_list_skills (${skillsData.skills.length} skills + cow Pantry match)`);

    // 6. passport_execute_skill via natural-language prompt
    const { data: built } = await callTool('passport_execute_skill', {
      prompt: 'Build me a 2-story wooden mansion 10 blocks ahead with a porch and 2 cows + a koala in a fenced yard',
    });
    assert.equal(built.ok, true);
    assert.equal(built.doubt_kit_verdict, 'PASS');
    assert.equal(built.doubt_kit_score, 100);
    assert.ok(built.blueprint_id);
    console.log(`MCP_PASS [6/10]: passport_execute_skill NL prompt (${built.blocks_changed} blocks, PASS 100/100)`);

    // 7. passport_world_state with include_blocks=true stays valid JSON <= 24 KB
    const { raw: stRaw, data: stData } = await callTool('passport_world_state', { include_blocks: true });
    assert.ok(stData.block_count > 250);
    assert.ok(Buffer.byteLength(stRaw, 'utf8') <= 24 * 1024);
    console.log(`MCP_PASS [7/10]: passport_world_state include_blocks (${Buffer.byteLength(stRaw, 'utf8')} bytes valid JSON <= 24 KB)`);

    // 8. passport_patch_blueprint
    const { data: patched } = await callTool('passport_patch_blueprint', {
      blueprint_id: built.blueprint_id,
      patch: { taller_roof: true, balcony: true, balcony_side: 'south', add_porch_animals: ['animal_rain_frog'] },
      user_prompt: 'Make roof taller, add balcony facing me, add rain frog by porch',
    });
    assert.equal(patched.ok, true);
    assert.equal(patched.blueprint_id, built.blueprint_id);
    console.log('MCP_PASS [8/10]: passport_patch_blueprint updated same blueprint_id in place');

    // 9. passport_rollback back to initial pre-agent empty world
    const { data: rb } = await callTool('passport_rollback', { backup_id: built.backup_id });
    assert.equal(rb.ok, true);
    assert.equal(rb.zobrist_hash, '0000000000000000');
    assert.equal(rb.block_count, 0);
    console.log('MCP_PASS [9/11]: passport_rollback restored Zobrist 0000000000000000');

    // 10. Named snapshot save/list/restore via existing MCP tools (<= 24 KB, path-safe)
    const { data: badNamed } = await callTool('passport_world_state', { save_snapshot_name: '../escape' });
    assert.equal(badNamed.saved_snapshot?.ok, false);
    assert.equal(badNamed.saved_snapshot?.code, 'SNAPSHOT_NAME_INVALID');

    const { data: rebuiltForSnap } = await callTool('passport_execute_skill', { skill: 'build_cottage', params: { origin: [20, 0, 20] } });
    assert.equal(rebuiltForSnap.ok, true);
    const { data: savedSnapRes } = await callTool('passport_world_state', {
      save_snapshot_name: 'mcp_cottage',
      list_snapshots: true,
    });
    assert.equal(savedSnapRes.saved_snapshot?.ok, true);
    assert.ok(savedSnapRes.snapshots?.some((s) => s.name === 'mcp_cottage'));

    const { data: cleared } = await callTool('passport_rollback', { backup_id: rebuiltForSnap.backup_id });
    assert.equal(cleared.zobrist_hash, '0000000000000000');

    const { data: loadedSnap } = await callTool('passport_rollback', { snapshot_name: 'mcp_cottage' });
    assert.equal(loadedSnap.ok, true);
    assert.equal(loadedSnap.zobrist_hash, rebuiltForSnap.zobrist_after);
    const { data: cleanedUp } = await callTool('passport_rollback', { backup_id: loadedSnap.backup_id });
    assert.equal(cleanedUp.zobrist_hash, '0000000000000000');
    console.log('MCP_PASS [10/11]: named snapshot save/list/restore + path safety verified within 24 KB');

    // 11. passport_save_skill PASS (isolated dir) + BLOCK (floating tower)
    const { data: saved } = await callTool('passport_save_skill', {
      name: 'build_mcp_shrine',
      description: 'Verified shrine saved via MCP tool into isolated PASSPORT_SKILLS_DIR.',
      defaults: { origin: [14, 0, 14] },
      steps: [
        { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 3, d: 3, mat: 'stone' } },
        { box: { offset: [1, 1, 1], size: [1, 2, 1], kind: 3 } },
        { box: { offset: [1, 3, 1], size: [1, 1, 1], kind: 11 } },
      ],
    });
    assert.equal(saved.ok, true);
    assert.equal(existsSync(join(skillsDir, 'build_mcp_shrine.json')), true, 'Should persist into PASSPORT_SKILLS_DIR');
    assert.equal(existsSync(join(ROOT, 'src', 'skills', 'community', 'build_mcp_shrine.json')), false, 'Must NOT dirty repo community dir');

    const { data: badSaved } = await callTool('passport_save_skill', {
      name: 'bad_float_tower',
      description: 'Floating block test',
      steps: [{ box: { offset: [0, 6, 0], size: [2, 2, 2], kind: 4 } }],
    });
    assert.equal(badSaved.ok, false);
    assert.equal(badSaved.verdict, 'BLOCK');
    console.log('MCP_PASS [11/11]: passport_save_skill PASS (isolated) + BLOCK (floating) verified');
  } finally {
    child.kill();
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
