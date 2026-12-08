#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport — Zero-Dependency stdio MCP Server (JSON-RPC 2.0)
 * Strictly <= 6 scoped tools (6 tools total) with <= 24 KB reply payload cap.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';
import { diffWorldStates, VoxelWorld } from '../src/core/voxel_world.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PKG_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const MAX_REPLY_BYTES = 24 * 1024;
const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: 'wishsmith-passport', version: PKG_VERSION };

const TOOLS = [
  {
    name: 'passport_world_state',
    description:
      'Get current VoxelWorld Zobrist hash, block/entity counts, player pose, active blueprints, and latest SHA-256 backup.',
    inputSchema: {
      type: 'object',
      properties: {
        include_blocks: { type: 'boolean', default: false },
        diff_from: { type: 'string', description: 'Optional backup ID, "latest", or "empty" to include compact world diff stats.' },
        save_snapshot_name: { type: 'string', description: 'Optional snake_case name to save a tamper-proof snapshot into saves/snapshots/.' },
        list_snapshots: { type: 'boolean', default: false, description: 'If true, include saved snapshot summaries.' },
      },
    },
  },
  {
    name: 'passport_list_skills',
    description:
      'List all verified Voyager built-in & community spatial skills plus optionally search CC0/MIT Pantry 3D assets.',
    inputSchema: {
      type: 'object',
      properties: {
        pantry_query: { type: 'string', description: 'Optional keyword search against CC0/MIT Pantry assets.' },
        pantry_category: { type: 'string', description: 'Optional asset category filter (e.g. animals, props).' },
        pantry_license: { type: 'string', description: 'Optional asset license filter (e.g. MIT, CC0-1.0).' },
        pantry_limit: { type: 'number', default: 15, description: 'Max Pantry matches to return (1..30).' },
      },
    },
  },
  {
    name: 'passport_execute_skill',
    description:
      'Execute or dry-run a Voyager spatial skill (e.g. build_mansion, fence_pasture, spawn_pantry_asset) with automatic SHA-256 backup and Doubt Kit pre-commit grounding guard.',
    inputSchema: {
      type: 'object',
      properties: {
        skill: { type: 'string', description: 'Skill name from passport_list_skills.' },
        params: { type: 'object', description: 'Skill parameters (origin, stories, width, depth, porch, yard, animals, etc.).' },
        prompt: { type: 'string', description: 'Optional natural-language prompt (used if skill is omitted).' },
        dry_run: { type: 'boolean', default: false, description: 'If true, preview & validate through Doubt Kit without mutating the world.' },
      },
    },
  },
  {
    name: 'passport_patch_blueprint',
    description:
      'Live-edit an existing blueprint_id in place (e.g. taller roof, second-floor balcony facing player, add porch animals) with atomic SHA-256 backup and Doubt Kit check.',
    inputSchema: {
      type: 'object',
      properties: {
        blueprint_id: { type: 'string', description: 'Target blueprint_id from passport_world_state.' },
        patch: { type: 'object', description: 'Patch fields (taller_roof, balcony, balcony_side, add_porch_animals, add_animals).' },
        user_prompt: { type: 'string' },
      },
      required: ['blueprint_id', 'patch'],
    },
  },
  {
    name: 'passport_rollback',
    description:
      'Restore the world byte-identically to a verified SHA-256 pre-agent snapshot and return the restored Zobrist hash.',
    inputSchema: {
      type: 'object',
      properties: {
        backup_id: { type: 'string', default: 'latest', description: 'Backup ID or "latest".' },
        snapshot_name: { type: 'string', description: 'Optional named snapshot from saves/snapshots/ to restore with SHA-256 + DoubtKit verification.' },
      },
    },
  },
  {
    name: 'passport_save_skill',
    description:
      'Validate a newly invented declarative spatial skill through the Doubt Kit grounding guard and save it to skills/community/.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Snake_case skill name.' },
        description: { type: 'string' },
        defaults: { type: 'object' },
        steps: { type: 'array', description: 'Array of primitive or box steps.' },
      },
      required: ['name', 'steps'],
    },
  },
];

function capPayload(obj) {
  let text = JSON.stringify(obj);
  if (Buffer.byteLength(text, 'utf8') <= MAX_REPLY_BYTES) return text;

  const trimmed = { ...obj, truncated: true };
  if (trimmed.blocks !== undefined) {
    trimmed.block_count = Array.isArray(trimmed.blocks) ? trimmed.blocks.length : trimmed.block_count;
    delete trimmed.blocks;
    trimmed.blocks_omitted_for_cap = true;
  }
  if (trimmed.state && typeof trimmed.state === 'object') {
    trimmed.state = { ...trimmed.state, blocks: undefined, blocks_omitted_for_cap: true };
  }
  text = JSON.stringify(trimmed);
  if (Buffer.byteLength(text, 'utf8') <= MAX_REPLY_BYTES) return text;

  for (const heavyKey of ['entities', 'blueprints', 'skills', 'pantry_matches', 'actions']) {
    if (Array.isArray(trimmed[heavyKey]) && trimmed[heavyKey].length > 5) {
      trimmed[`${heavyKey}_count`] = trimmed[heavyKey].length;
      trimmed[heavyKey] = trimmed[heavyKey].slice(0, 5);
    }
  }
  if (trimmed.state && typeof trimmed.state === 'object') {
    for (const heavyKey of ['entities', 'blueprints']) {
      if (Array.isArray(trimmed.state[heavyKey]) && trimmed.state[heavyKey].length > 5) {
        trimmed.state[`${heavyKey}_count`] = trimmed.state[heavyKey].length;
        trimmed.state[heavyKey] = trimmed.state[heavyKey].slice(0, 5);
      }
    }
  }
  text = JSON.stringify(trimmed);
  if (Buffer.byteLength(text, 'utf8') <= MAX_REPLY_BYTES) return text;

  return JSON.stringify({
    ok: Boolean(obj?.ok ?? true),
    truncated: true,
    note: 'Payload trimmed to 24 KB MCP budget',
  });
}

function createRuntime() {
  const baseDir = process.env.PASSPORT_BASE_DIR ? resolve(process.env.PASSPORT_BASE_DIR) : ROOT;
  return new PassportRuntime({ baseDir, allowTrainingTraces: false });
}

function stripBlocks(res) {
  if (res?.state) delete res.state.blocks;
  if (Array.isArray(res?.results)) {
    for (const stepRes of res.results) {
      if (stepRes?.state) delete stepRes.state.blocks;
    }
  }
  return res;
}

async function handleToolCall(runtime, name, args = {}) {
  switch (name) {
    case 'passport_world_state': {
      const st = runtime.getState();
      if (!args.include_blocks) delete st.blocks;
      if (args.diff_from) {
        if (args.diff_from === 'empty') {
          const d = diffWorldStates(new VoxelWorld(), runtime.world, { sampleLimit: 0 });
          st.diff = {
            ok: true,
            from_backup_id: 'empty',
            identical: d.identical,
            beforeBlocks: d.beforeBlocks,
            afterBlocks: d.afterBlocks,
            addedCount: d.addedCount,
            removedCount: d.removedCount,
            changedCount: d.changedCount,
            netDelta: d.netDelta,
            entitiesAdded: d.entitiesAdded,
            entitiesRemoved: d.entitiesRemoved,
          };
        } else {
          const loaded = runtime.backups.loadBackup(args.diff_from);
          if (!loaded.ok) {
            st.diff = { ok: false, error: loaded.error || loaded.code || 'Backup not found' };
          } else {
            const d = diffWorldStates(loaded.world, runtime.world, { sampleLimit: 0 });
            st.diff = {
              ok: true,
              from_backup_id: loaded.id,
              identical: d.identical,
              beforeBlocks: d.beforeBlocks,
              afterBlocks: d.afterBlocks,
              addedCount: d.addedCount,
              removedCount: d.removedCount,
              changedCount: d.changedCount,
              netDelta: d.netDelta,
              entitiesAdded: d.entitiesAdded,
              entitiesRemoved: d.entitiesRemoved,
            };
          }
        }
      }
      if (args.save_snapshot_name) {
        st.saved_snapshot = runtime.saveSnapshotFile(args.save_snapshot_name);
      }
      if (args.list_snapshots) {
        st.snapshots = runtime.listSnapshotFiles().snapshots;
      }
      return st;
    }
    case 'passport_list_skills': {
      const skills = runtime.skills.listSkills();
      const hasPantryFilter = Boolean(args.pantry_query || args.pantry_category || args.pantry_license);
      const limit = Math.max(1, Math.min(30, Number(args.pantry_limit || 15)));
      const assets = hasPantryFilter
        ? runtime.pantry.searchAssets(args.pantry_query || '', {
            category: args.pantry_category || null,
            license: args.pantry_license || null,
            limit,
          })
        : [];
      return { schema: 'wishsmith.passport_skills/1', skills, ...(assets.length ? { pantry_matches: assets } : {}) };
    }
    case 'passport_execute_skill': {
      if (args.dry_run === true && args.skill) {
        return runtime.previewSkill(args.skill, args.params || {});
      }
      let res;
      if (args.prompt && !args.skill) {
        res = await runtime.handlePrompt(args.prompt, { sourceChannel: 'mcp' });
      } else {
        res = runtime.executeSkill(args.skill || 'build_mansion', args.params || {}, {
          userPrompt: args.prompt || '',
          modelId: 'mcp/external-agent',
          sourceChannel: 'mcp',
        });
      }
      return stripBlocks(res);
    }
    case 'passport_patch_blueprint': {
      const res = runtime.patchBlueprint(args.blueprint_id, args.patch || {}, {
        userPrompt: args.user_prompt || '',
        modelId: 'mcp/external-agent',
        sourceChannel: 'mcp',
      });
      return stripBlocks(res);
    }
    case 'passport_rollback': {
      const res = args.snapshot_name
        ? runtime.loadSnapshotFile(args.snapshot_name)
        : runtime.rollback(args.backup_id || 'latest');
      return stripBlocks(res);
    }
    case 'passport_save_skill': {
      return runtime.skills.saveCommunitySkill(args);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

async function runSelfTest() {
  const tempBase = mkdtempSync(join(tmpdir(), 'passport-mcp-test-'));
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    env: { ...process.env, PASSPORT_BASE_DIR: tempBase },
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
    new Promise((resolveReq, rejectReq) => {
      const id = nextId++;
      const timer = setTimeout(() => rejectReq(new Error(`Timeout waiting for ${method}`)), 8000);
      pending.set(id, (resp) => {
        clearTimeout(timer);
        resolveReq(resp);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  try {
    const init = await rpc('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'self-test', version: '1.0' } });
    if (!init.result?.serverInfo?.name) throw new Error('MCP initialize failed');

    const listed = await rpc('tools/list');
    const tools = listed.result?.tools || [];
    if (tools.length !== 6) throw new Error(`Expected exactly 6 MCP tools, got ${tools.length}`);

    const st0 = JSON.parse((await rpc('tools/call', { name: 'passport_world_state', arguments: {} })).result.content[0].text);
    const initialZob = st0.zobrist_hash;

    const built = JSON.parse(
      (
        await rpc('tools/call', {
          name: 'passport_execute_skill',
          arguments: {
            skill: 'build_mansion',
            params: { origin: [27, 0, 26], stories: 2, porch: true, yard: true, animals: ['animal_cow', 'animal_cow', 'animal_koala'] },
          },
        })
      ).result.content[0].text
    );
    if (!built.ok || built.doubt_kit_verdict !== 'PASS') throw new Error(`MCP build failed: ${JSON.stringify(built)}`);

    const patched = JSON.parse(
      (
        await rpc('tools/call', {
          name: 'passport_patch_blueprint',
          arguments: {
            blueprint_id: built.blueprint_id,
            patch: { taller_roof: true, balcony: true, balcony_side: 'south', add_porch_animals: ['animal_rain_frog'] },
          },
        })
      ).result.content[0].text
    );
    if (!patched.ok) throw new Error(`MCP patch failed: ${JSON.stringify(patched)}`);

    // Rollback twice (back past patch -> initial empty world)
    await rpc('tools/call', { name: 'passport_rollback', arguments: { backup_id: 'latest' } });
    const rb2 = JSON.parse(
      (await rpc('tools/call', { name: 'passport_rollback', arguments: { backup_id: built.backup_id } })).result.content[0].text
    );
    if (!rb2.ok || rb2.zobrist_hash !== initialZob || rb2.block_count !== 0) {
      throw new Error(`MCP rollback mismatch: expected ${initialZob}, got ${rb2.zobrist_hash}`);
    }

    console.log(JSON.stringify({ ok: true, tools: tools.length, initialZob, built_blocks: built.blocks_changed, restoredZob: rb2.zobrist_hash }));
  } finally {
    child.kill();
    rmSync(tempBase, { recursive: true, force: true });
  }
}

if (process.argv.includes('--self-test')) {
  await runSelfTest();
  process.exit(0);
}

const runtime = createRuntime();
const rl = createInterface({ input: process.stdin });

function reply(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function replyErr(id, code, message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = req;
  if (id === undefined || id === null) return; // notification

  try {
    if (method === 'initialize') {
      return reply(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      });
    }
    if (method === 'tools/list') {
      return reply(id, { tools: TOOLS });
    }
    if (method === 'tools/call') {
      const data = await handleToolCall(runtime, params?.name, params?.arguments || {});
      return reply(id, { content: [{ type: 'text', text: capPayload(data) }] });
    }
    if (method === 'ping') {
      return reply(id, {});
    }
    return replyErr(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    return replyErr(id, -32000, err.message);
  }
});
