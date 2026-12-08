// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Core Wishsmith Passport Runtime (wishsmith.passport/1)
 * Connects Layer 1 (VoxelWorld + BackupManager + DoubtKitGuard + TraceExporter),
 * Layer 2 (SkillRegistry + patch_blueprint), and Layer 3 (BrainAdapter).
 * Enforces mandatory atomic SHA-256 backup BEFORE mutation and Doubt Kit grounding guard.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BackupManager } from '../core/backup_manager.mjs';
import { validateBuildPlan } from '../core/doubt_kit_guard.mjs';
import { applyWorldJsonPatch, buildWorldJsonPatch } from '../core/json_patch.mjs';
import { PantryResolver } from '../core/pantry_resolver.mjs';
import { TraceExporter } from '../core/trace_exporter.mjs';
import { VoxelWorld } from '../core/voxel_world.mjs';
import { patch_blueprint } from '../skills/primitives.mjs';
import { compileWave8Edit } from '../skills/wave8_coop_edits.mjs';
import { SkillRegistry } from '../skills/registry.mjs';
import { BrainAdapter } from '../brain/brain_adapter.mjs';
import { decideHookAction, validatePassportHook } from '../dual_loop/arcade_hook_driver.mjs';
import { CoopCoordinator } from './coop_coordinator.mjs';

export class PassportRuntime {
  constructor({
    baseDir,
    pantryCatalog = null,
    packManifestPath = null,
    packsDir = null,
    packsBaseUrl = null,
    brainMode = 'auto',
    skillsDir = null,
    allowTrainingTraces = true,
  } = {}) {
    this.baseDir = baseDir;
    this.world = new VoxelWorld();
    this.backups = new BackupManager(baseDir);
    this.pantry = new PantryResolver({
      catalogPath: pantryCatalog,
      packManifestPath,
      packsDir,
      packsBaseUrl,
    });
    this.traces = new TraceExporter(baseDir, { allowTrainingTraces });
    this.skills = new SkillRegistry({ resolver: this.pantry, saveDir: skillsDir });
    this.brain = new BrainAdapter({ mode: brainMode });
    this.coop = new CoopCoordinator(this);
    this.hooks = new Map();
    this.listeners = new Set();
    this.opCounter = 0;
    this.raceTraceCount = 0;
    this.undoStack = [];
    this.redoStack = [];
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) {
      try {
        fn(event);
      } catch {
        // ignore listener failure
      }
    }
  }

  getState() {
    const backups = this.backups.listBackups();
    return {
      schema: 'wishsmith.passport_state/1',
      zobrist_hash: this.world.zobristHex(),
      canonical_sha256: this.world.canonicalStateSha256(),
      block_count: this.world.blockCount(),
      entity_count: this.world.entities.size,
      player: this.world.player,
      blocks: this.world.getNonAirBlocks(),
      entities: [...this.world.entities.values()],
      blueprints: [...this.world.blueprints.values()].map((bp) => ({
        id: bp.id,
        skill: bp.skill,
        bounds: bp.bounds,
        params: bp.params,
        block_count: (bp.blocks || []).length,
        entity_count: (bp.entityIds || []).length,
      })),
      latest_backup: backups[0] || null,
      backup_count: backups.length,
    };
  }

  setPlayerState({ pos, lookDir } = {}) {
    if (Array.isArray(pos) && pos.length === 3 && pos.every(Number.isFinite)) {
      this.world.player.pos = pos.map(Number);
    }
    if (Array.isArray(lookDir) && lookDir.length === 3 && lookDir.every(Number.isFinite)) {
      this.world.player.lookDir = lookDir.map(Number);
    }
  }

  _commitBuild({
    opId,
    blueprintId,
    skillName,
    params,
    bounds,
    ops,
    entities,
    removeEntityIds = [],
    userPrompt = '',
    followupEdit = null,
    modelId = 'local/spatial-planner-v0.1',
    sourceChannel = null,
  }) {
    const zobristBefore = this.world.zobristHex();
    const canonicalBefore = this.world.canonicalStateSha256();
    const beforeSnapshot = this.world.serialize();

    // 1. Doubt Kit pre-commit grounding & safety guard
    const guard = validateBuildPlan(this.world, ops, entities);
    if (guard.verdict !== 'PASS') {
      this.traces.exportTrace({
        mode: 'world_builder',
        model_id: modelId,
        ...(sourceChannel ? { source_channel: sourceChannel } : {}),
        user_prompt: userPrompt || skillName,
        world_context: {
          player_pos: this.world.player.pos,
          facing: this.world.player.lookDir,
          ground_y: 0,
        },
        actions: [{ skill: skillName, params }],
        backup_verified: false,
        doubt_kit_verdict: 'BLOCK',
        doubt_kit_score: guard.score,
        findings: guard.findings,
        rollback_tested: false,
        zobrist_before: zobristBefore,
        zobrist_after: zobristBefore,
      });
      this.emit({ type: 'guard_blocked', op_id: opId, verdict: 'BLOCK', score: guard.score, findings: guard.findings });
      return {
        ok: false,
        code: 'DOUBT_KIT_BLOCKED',
        verdict: 'BLOCK',
        score: guard.score,
        findings: guard.findings,
      };
    }

    // 2. Mandatory Atomic SHA-256 Backup BEFORE World Mutation
    const backup = this.backups.createBackup(this.world, {
      reason: 'pre_agent',
      opId,
      note: userPrompt || `${skillName}:${blueprintId}`,
    });
    if (!backup.ok) {
      return {
        ok: false,
        code: backup.code || 'BACKUP_FAILED',
        error: backup.error || 'Atomic backup failed; mutation aborted.',
      };
    }

    // 3. Apply removals then R6-ordered progressive additions
    this.emit({
      type: 'build_started',
      op_id: opId,
      blueprint_id: blueprintId,
      skill: skillName,
      backup_id: backup.id,
      backup_sha256: backup.sha256,
      total_ops: guard.removeOps.length + guard.orderedAddOps.length,
    });

    for (const op of guard.removeOps) {
      this.world.setBlock(op.x, op.y, op.z, 0);
    }
    for (const op of guard.orderedAddOps) {
      this.world.setBlock(op.x, op.y, op.z, op.kind);
    }

    for (const oldEntId of removeEntityIds) {
      this.world.entities.delete(oldEntId);
    }
    for (const ent of entities) {
      this.world.entities.set(ent.id, structuredClone(ent));
    }

    const storedBp = this.world.blueprints.get(blueprintId);
    const bpBlocks =
      storedBp && skillName === 'patch_blueprint'
        ? storedBp.newFullBlocks
        : guard.orderedAddOps.map((b) => [b.x, b.y, b.z, b.kind]);

    this.world.blueprints.set(blueprintId, {
      id: blueprintId,
      skill: skillName === 'patch_blueprint' && storedBp ? storedBp.skill : skillName,
      params,
      bounds,
      blocks: bpBlocks,
      entityIds: entities.map((e) => e.id),
    });

    const zobristAfter = this.world.zobristHex();
    const canonicalAfter = this.world.canonicalStateSha256();
    const patchBundle = buildWorldJsonPatch(beforeSnapshot, this.world.serialize());
    const historyEntry = {
      op_id: opId,
      skill: skillName,
      blueprint_id: blueprintId,
      backup_id: backup.id,
      zobrist_before: zobristBefore,
      zobrist_after: zobristAfter,
      canonical_before: canonicalBefore,
      canonical_after: canonicalAfter,
      patch: patchBundle.patch,
      inverse_patch: patchBundle.inverse_patch,
      summary: patchBundle.summary,
    };
    this.undoStack.push(historyEntry);
    if (this.undoStack.length > 64) this.undoStack.shift();
    this.redoStack = [];

    this.emit({
      type: 'patch_applied',
      op_id: opId,
      blueprint_id: blueprintId,
      rfc: 'RFC 6902',
      ops_count: patchBundle.patch.length,
      inverse_ops_count: patchBundle.inverse_patch.length,
      summary: patchBundle.summary,
      patch: patchBundle.patch.slice(0, 128),
      undo_depth: this.undoStack.length,
      redo_depth: this.redoStack.length,
      zobrist_before: zobristBefore,
      zobrist_after: zobristAfter,
    });

    // Stream blocks in deterministic batches for 60 Hz embodied avatar placement
    const allOps = [...guard.removeOps, ...guard.orderedAddOps];
    const BATCH_SIZE = 64;
    for (let i = 0; i < allOps.length; i += BATCH_SIZE) {
      this.emit({
        type: 'block_batch',
        op_id: opId,
        blueprint_id: blueprintId,
        ops: allOps.slice(i, i + BATCH_SIZE),
      });
    }
    for (const ent of entities) {
      this.emit({ type: 'entity_spawned', op_id: opId, entity: ent });
    }

    this.traces.exportTrace({
      mode: 'world_builder',
      model_id: modelId,
      ...(sourceChannel ? { source_channel: sourceChannel } : {}),
      user_prompt: userPrompt || `${skillName} ${JSON.stringify(params)}`,
      world_context: {
        player_pos: this.world.player.pos,
        facing: this.world.player.lookDir,
        ground_y: 0,
      },
      actions: [{ skill: skillName, blueprint_id: blueprintId, params }],
      backup_verified: true,
      doubt_kit_verdict: 'PASS',
      doubt_kit_score: guard.score,
      rollback_tested: false,
      ...(followupEdit ? { user_followup_edit: followupEdit } : {}),
      zobrist_before: zobristBefore,
      zobrist_after: zobristAfter,
    });

    const result = {
      ok: true,
      op_id: opId,
      blueprint_id: blueprintId,
      skill: skillName,
      backup_id: backup.id,
      backup_sha256: backup.sha256,
      doubt_kit_verdict: 'PASS',
      doubt_kit_score: guard.score,
      blocks_changed: allOps.length,
      entities_spawned: entities.length,
      zobrist_before: zobristBefore,
      zobrist_after: zobristAfter,
      json_patch: {
        rfc: 'RFC 6902',
        ops_count: patchBundle.patch.length,
        inverse_ops_count: patchBundle.inverse_patch.length,
        summary: patchBundle.summary,
        ops: patchBundle.patch.slice(0, 64),
      },
      undo_depth: this.undoStack.length,
      redo_depth: this.redoStack.length,
      state: this.getState(),
    };

    this.emit({ type: 'build_completed', ...result });
    return result;
  }

  previewSkill(skillName, params = {}) {
    const compiled = this.skills.executeSkill(skillName, params, 'preview_dryrun');
    const ops = compiled.blocks || [];
    const entities = compiled.entities || [];
    const guard = validateBuildPlan(this.world, ops, entities);
    return {
      ok: guard.verdict === 'PASS',
      dry_run: true,
      skill: skillName,
      verdict: guard.verdict,
      score: guard.score,
      findings: guard.findings,
      bounds: compiled.bounds,
      block_count: ops.length,
      entity_count: entities.length,
    };
  }

  executeSkill(skillName, params = {}, { blueprintId = null, userPrompt = '', modelId = 'local/spatial-planner-v0.1', sourceChannel = null } = {}) {
    const opId = `op_${++this.opCounter}`;
    const compiled = this.skills.executeSkill(skillName, params, blueprintId || `bp_${++this.opCounter}`);
    return this._commitBuild({
      opId,
      blueprintId: compiled.blueprint_id,
      skillName,
      params: compiled.params,
      bounds: compiled.bounds,
      ops: compiled.blocks || [],
      entities: compiled.entities || [],
      userPrompt,
      modelId,
      sourceChannel,
    });
  }

  executeWave8Edit(verb, params = {}, { blueprintId = null, userPrompt = '', modelId = 'local/wave8-coop-v0.1', sourceChannel = null } = {}) {
    const compiled = compileWave8Edit(verb, params, this.pantry);
    if (!compiled.ok) return compiled;
    const opId = `op_${++this.opCounter}`;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const b of compiled.blocks || []) {
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y); minZ = Math.min(minZ, b.z);
      maxX = Math.max(maxX, b.x); maxY = Math.max(maxY, b.y); maxZ = Math.max(maxZ, b.z);
    }
    const bounds = Number.isFinite(minX) ? { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] } : { min: [0, 0, 0], max: [0, 0, 0] };
    return this._commitBuild({
      opId,
      blueprintId: blueprintId || `bp_wave8_${compiled.verb}_${opId}`,
      skillName: compiled.verb,
      params,
      bounds,
      ops: compiled.blocks,
      entities: compiled.entities,
      userPrompt: userPrompt || `wave8:${compiled.verb}`,
      modelId,
      sourceChannel,
    });
  }

  executeRawOps(ops = [], entities = [], { label = 'raw_build', userPrompt = '', modelId = 'external/agent', sourceChannel = null } = {}) {
    const opId = `op_${++this.opCounter}`;
    const blueprintId = `bp_${label}_${opId}`;
    return this._commitBuild({
      opId,
      blueprintId,
      skillName: label,
      params: {
        ...(Array.isArray(ops) && ops.length > 0 ? { ops } : {}),
        ...(Array.isArray(entities) && entities.length > 0 ? { entities } : {}),
      },
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
      ops,
      entities,
      userPrompt,
      modelId,
      sourceChannel,
    });
  }

  patchBlueprint(blueprintId, patch = {}, { userPrompt = '', modelId = 'local/spatial-planner-v0.1', sourceChannel = null } = {}) {
    const existing = this.world.blueprints.get(blueprintId);
    if (!existing) {
      return { ok: false, code: 'BLUEPRINT_NOT_FOUND', error: `Blueprint '${blueprintId}' not found.` };
    }
    const opId = `op_${++this.opCounter}`;
    const patched = patch_blueprint(existing, patch, this.pantry);

    // Temporarily keep track of full block list so stored blueprint stays exact
    existing.newFullBlocks = patched.blueprint.blocks.map((b) => [b.x, b.y, b.z, b.kind]);

    const res = this._commitBuild({
      opId,
      blueprintId: existing.id,
      skillName: 'patch_blueprint',
      params: patched.blueprint.params,
      bounds: patched.blueprint.bounds,
      ops: patched.ops,
      entities: patched.entities,
      removeEntityIds: existing.entityIds || [],
      userPrompt,
      followupEdit: userPrompt || JSON.stringify(patch),
      modelId,
      sourceChannel,
    });

    if (!res.ok) {
      delete existing.newFullBlocks;
    }
    return res;
  }

  getPatchHistory() {
    return {
      ok: true,
      rfc: 'RFC 6902',
      undo_depth: this.undoStack.length,
      redo_depth: this.redoStack.length,
      undo_stack: this.undoStack.map((e) => ({
        op_id: e.op_id,
        skill: e.skill,
        blueprint_id: e.blueprint_id,
        ops_count: e.patch.length,
        zobrist_before: e.zobrist_before,
        zobrist_after: e.zobrist_after,
      })),
      redo_stack: this.redoStack.map((e) => ({
        op_id: e.op_id,
        skill: e.skill,
        blueprint_id: e.blueprint_id,
        ops_count: e.patch.length,
        zobrist_before: e.zobrist_before,
        zobrist_after: e.zobrist_after,
      })),
    };
  }

  undoPatch() {
    if (this.undoStack.length === 0) {
      return { ok: false, code: 'NOTHING_TO_UNDO', error: 'RFC 6902 undo stack is empty' };
    }
    const entry = this.undoStack.pop();
    const applied = applyWorldJsonPatch(this.world, entry.inverse_patch);
    if (!applied.ok) {
      this.undoStack.push(entry);
      return { ok: false, code: 'PATCH_UNDO_FAILED', error: applied.error };
    }
    this.redoStack.push(entry);
    const payload = {
      ok: true,
      type: 'patch_undone',
      rfc: 'RFC 6902',
      op_id: entry.op_id,
      skill: entry.skill,
      blueprint_id: entry.blueprint_id,
      ops_applied: applied.applied,
      zobrist_hash: applied.zobrist_hash,
      canonical_sha256: applied.canonical_sha256,
      undo_depth: this.undoStack.length,
      redo_depth: this.redoStack.length,
      state: this.getState(),
    };
    this.emit(payload);
    return payload;
  }

  redoPatch() {
    if (this.redoStack.length === 0) {
      return { ok: false, code: 'NOTHING_TO_REDO', error: 'RFC 6902 redo stack is empty' };
    }
    const entry = this.redoStack.pop();
    const applied = applyWorldJsonPatch(this.world, entry.patch);
    if (!applied.ok) {
      this.redoStack.push(entry);
      return { ok: false, code: 'PATCH_REDO_FAILED', error: applied.error };
    }
    this.undoStack.push(entry);
    const payload = {
      ok: true,
      type: 'patch_redone',
      rfc: 'RFC 6902',
      op_id: entry.op_id,
      skill: entry.skill,
      blueprint_id: entry.blueprint_id,
      ops_applied: applied.applied,
      zobrist_hash: applied.zobrist_hash,
      canonical_sha256: applied.canonical_sha256,
      undo_depth: this.undoStack.length,
      redo_depth: this.redoStack.length,
      state: this.getState(),
    };
    this.emit(payload);
    return payload;
  }

  redo() {
    return this.redoPatch();
  }

  rollback(backupId = 'latest') {
    const restored = this.backups.restoreBackup(backupId);
    if (!restored.ok) {
      return restored;
    }
    const zobristBefore = this.world.zobristHex();
    this.world = restored.world;

    this.traces.exportTrace({
      mode: 'world_builder',
      model_id: 'system/atomic-rollback',
      user_prompt: `rollback:${restored.id}`,
      world_context: { player_pos: this.world.player.pos, facing: this.world.player.lookDir, ground_y: 0 },
      actions: [{ action: 'rollback', backup_id: restored.id }],
      backup_verified: true,
      doubt_kit_verdict: 'PASS',
      doubt_kit_score: 100,
      rollback_tested: true,
      zobrist_before: zobristBefore,
      zobrist_after: restored.zobrist_hash,
    });

    const payload = {
      ok: true,
      type: 'rollback_completed',
      backup_id: restored.id,
      sha256: restored.sha256,
      zobrist_hash: restored.zobrist_hash,
      canonical_sha256: restored.canonical_sha256,
      block_count: restored.block_count,
      entity_count: restored.entity_count,
      state: this.getState(),
    };
    this.emit(payload);
    return payload;
  }

  exportSnapshot() {
    return {
      ok: true,
      schema: 'wishsmith.passport_snapshot/1',
      exported_at: new Date().toISOString(),
      zobrist_hash: this.world.zobristHex(),
      canonical_sha256: this.world.canonicalStateSha256(),
      block_count: this.world.blockCount(),
      entity_count: this.world.entities.size,
      world: this.world.serialize(),
    };
  }

  importSnapshot(rawSnapshot) {
    if (!rawSnapshot || typeof rawSnapshot !== 'object') {
      return { ok: false, code: 'SNAPSHOT_INVALID', error: 'Snapshot must be a JSON object' };
    }
    if (rawSnapshot.schema && rawSnapshot.schema !== 'wishsmith.passport_snapshot/1') {
      return {
        ok: false,
        code: 'SNAPSHOT_SCHEMA_INVALID',
        error: `Unsupported snapshot schema: ${rawSnapshot.schema}`,
      };
    }
    const worldData = rawSnapshot.world || (Array.isArray(rawSnapshot.blocks) ? rawSnapshot : null);
    if (!worldData || typeof worldData !== 'object') {
      return { ok: false, code: 'SNAPSHOT_INVALID', error: 'Snapshot missing world payload' };
    }

    let candidate;
    try {
      candidate = VoxelWorld.deserialize(worldData);
    } catch (err) {
      return { ok: false, code: 'SNAPSHOT_INVALID', error: err.message };
    }

    const actualSha = candidate.canonicalStateSha256();
    const actualZobrist = candidate.zobristHex();
    if (rawSnapshot.canonical_sha256 && rawSnapshot.canonical_sha256 !== actualSha) {
      return {
        ok: false,
        code: 'SNAPSHOT_CHECKSUM_MISMATCH',
        expected: rawSnapshot.canonical_sha256,
        actual: actualSha,
        error: 'Snapshot canonical SHA-256 checksum mismatch',
      };
    }
    if (rawSnapshot.zobrist_hash && rawSnapshot.zobrist_hash !== actualZobrist) {
      return {
        ok: false,
        code: 'SNAPSHOT_ZOBRIST_MISMATCH',
        expected: rawSnapshot.zobrist_hash,
        actual: actualZobrist,
        error: 'Snapshot Zobrist hash mismatch',
      };
    }

    const checkWorld = new VoxelWorld({
      plotMin: candidate.plotMin,
      plotMax: candidate.plotMax,
      playerPos: candidate.player?.pos || [0, 0, -4],
    });
    const ops = candidate
      .getNonAirBlocks()
      .map(([x, y, z, kind]) => ({ action: 'set_block', x, y, z, kind }));
    const entities = [...candidate.entities.values()];
    const guard = validateBuildPlan(checkWorld, ops, entities);
    if (guard.verdict !== 'PASS') {
      return {
        ok: false,
        code: 'DOUBT_KIT_BLOCKED',
        error: guard.findings?.[0]?.detail || guard.findings?.[0]?.message || 'Snapshot blocked by Doubt Kit grounding guard',
        doubt_kit: guard,
      };
    }

    const backup = this.backups.createBackup(this.world, { reason: 'pre_import', label: 'import_snapshot' });
    this.world = candidate;

    const payload = {
      ok: true,
      type: 'snapshot_imported',
      backup_id: backup.id,
      zobrist_hash: actualZobrist,
      canonical_sha256: actualSha,
      block_count: candidate.blockCount(),
      entity_count: candidate.entities.size,
      state: this.getState(),
    };
    this.emit(payload);
    return payload;
  }

  _validateSnapshotName(name) {
    return typeof name === 'string' && /^[a-z0-9_-]{1,48}$/.test(name);
  }

  snapshotsDir() {
    return join(this.baseDir, 'saves', 'snapshots');
  }

  saveSnapshotFile(name) {
    if (!this._validateSnapshotName(name)) {
      return {
        ok: false,
        code: 'SNAPSHOT_NAME_INVALID',
        error: 'Snapshot name must match /^[a-z0-9_-]{1,48}$/',
      };
    }
    const dir = this.snapshotsDir();
    mkdirSync(dir, { recursive: true });
    const targetPath = resolve(dir, `${name}.json`);
    if (!targetPath.startsWith(resolve(dir))) {
      return { ok: false, code: 'SNAPSHOT_NAME_INVALID', error: 'Snapshot path escapes saves/snapshots/' };
    }
    const snap = this.exportSnapshot();
    snap.name = name;
    const jsonText = JSON.stringify(snap, null, 2);
    const expectedDigest = createHash('sha256').update(jsonText, 'utf8').digest('hex');
    const tmpPath = `${targetPath}.tmp`;
    writeFileSync(tmpPath, jsonText, 'utf8');
    const diskBytes = readFileSync(tmpPath);
    const actualDigest = createHash('sha256').update(diskBytes).digest('hex');
    const verified = JSON.parse(diskBytes.toString('utf8'));
    if (actualDigest !== expectedDigest || verified.canonical_sha256 !== snap.canonical_sha256) {
      throw new Error('Atomic snapshot verification failed before rename');
    }
    renameSync(tmpPath, targetPath);
    return {
      ok: true,
      name,
      file: `${name}.json`,
      exported_at: snap.exported_at,
      zobrist_hash: snap.zobrist_hash,
      canonical_sha256: snap.canonical_sha256,
      block_count: snap.block_count,
      entity_count: snap.entity_count,
      bytes: diskBytes.byteLength,
    };
  }

  listSnapshotFiles() {
    const dir = this.snapshotsDir();
    if (!existsSync(dir)) return { ok: true, snapshots: [] };
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.json') && !f.endsWith('.tmp'))
      .sort();
    const snapshots = [];
    for (const file of files) {
      try {
        const fullPath = join(dir, file);
        const st = statSync(fullPath);
        const data = JSON.parse(readFileSync(fullPath, 'utf8'));
        const name = file.slice(0, -5);
        snapshots.push({
          name: data.name || name,
          file,
          exported_at: data.exported_at || null,
          zobrist_hash: data.zobrist_hash || null,
          canonical_sha256: data.canonical_sha256 || null,
          block_count: data.block_count ?? data.world?.blocks?.length ?? 0,
          entity_count: data.entity_count ?? data.world?.entities?.length ?? 0,
          bytes: st.size,
        });
      } catch {
        // skip unreadable snapshot file
      }
    }
    return { ok: true, snapshots };
  }

  loadSnapshotFile(name) {
    if (!this._validateSnapshotName(name)) {
      return {
        ok: false,
        code: 'SNAPSHOT_NAME_INVALID',
        error: 'Snapshot name must match /^[a-z0-9_-]{1,48}$/',
      };
    }
    const dir = this.snapshotsDir();
    const targetPath = resolve(dir, `${name}.json`);
    if (!targetPath.startsWith(resolve(dir)) || !existsSync(targetPath)) {
      return { ok: false, code: 'SNAPSHOT_NOT_FOUND', error: `Saved snapshot '${name}' not found` };
    }
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(targetPath, 'utf8'));
    } catch (err) {
      return { ok: false, code: 'SNAPSHOT_INVALID', error: err.message };
    }
    return this.importSnapshot(parsed);
  }

  async handlePrompt(promptText, { playerPos = null, lookDir = null, sourceChannel = null } = {}) {
    if (playerPos || lookDir) {
      this.setPlayerState({ pos: playerPos, lookDir });
    }
    const worldContext = {
      player_pos: this.world.player.pos,
      look_dir: this.world.player.lookDir,
      blueprints: [...this.world.blueprints.values()].map((bp) => ({
        id: bp.id,
        skill: bp.skill,
        bounds: bp.bounds,
        params: bp.params,
      })),
    };
    const skillsList = this.skills.listSkills();
    const runIntent = (intent) => {
      if (intent.action === 'rollback') {
        return this.rollback('latest');
      }
      if (intent.action === 'compose_village') {
        return this.coop.composeVillage({ theme: intent.theme || 'cozy_meadow' });
      }
      if (intent.action === 'patch_blueprint') {
        return this.patchBlueprint(intent.blueprint_id, intent.patch, {
          userPrompt: promptText,
          modelId: intent.model_id,
          sourceChannel,
        });
      }
      if (intent.action === 'multi_step') {
        const preBackup = this.backups.createBackup(this.world, { reason: 'pre_multi_step', label: 'multi_step' });
        if (!preBackup.ok) {
          return { ok: false, action: 'multi_step', error: preBackup.error || 'Backup failed before multi_step' };
        }
        const results = [];
        for (let i = 0; i < (intent.steps || []).length; i++) {
          const stepRes = runIntent(intent.steps[i]);
          if (!stepRes.ok) {
            this.rollback(preBackup.id);
            return {
              ok: false,
              action: 'multi_step',
              failed_step: i,
              error: stepRes.error || stepRes.code || 'MULTI_STEP_FAILED',
              findings: stepRes.findings || [],
              rolled_back: true,
              pre_multi_backup_id: preBackup.id,
              zobrist_after: this.world.zobristHex(),
            };
          }
          results.push(stepRes);
        }
        return {
          ok: true,
          action: 'multi_step',
          steps_completed: results.length,
          pre_multi_backup_id: preBackup.id,
          results,
          zobrist_after: this.world.zobristHex(),
          state: this.getState(),
        };
      }
      return this.executeSkill(intent.skill || 'build_mansion', intent.params || {}, {
        userPrompt: promptText,
        modelId: intent.model_id,
        sourceChannel,
      });
    };

    const intent = await this.brain.planBuildIntent(promptText, worldContext, skillsList);
    let res = runIntent(intent);

    // Voyager 1-turn Critic Self-Repair when an external brain hits a Doubt Kit safety block
    if (!res.ok && res.code === 'DOUBT_KIT_BLOCKED' && intent.model_id && !intent.model_id.startsWith('local/')) {
      const repaired = await this.brain.planBuildIntent(
        promptText,
        {
          ...worldContext,
          prior_attempt: intent,
          doubt_kit_findings: res.findings,
        },
        skillsList
      );
      if (repaired) {
        const priorFindings = (res.findings || []).map((f) => f.code);
        const retryRes = runIntent(repaired);
        res = {
          ...retryRes,
          critic_repaired: Boolean(retryRes.ok),
          repaired_from_findings: priorFindings,
        };
      }
    }

    return res;
  }

  registerHook(hookJson) {
    const check = validatePassportHook(hookJson);
    if (!check.ok) {
      return { ok: false, errors: check.errors };
    }
    this.hooks.set(hookJson.game_id, hookJson);
    this.emit({ type: 'hook_registered', game_id: hookJson.game_id, genre: hookJson.genre, mode: hookJson.mode });
    return { ok: true, game_id: hookJson.game_id, genre: hookJson.genre };
  }

  async handleRaceTelemetry(rawTelemetry = {}) {
    const telemetry =
      rawTelemetry && typeof rawTelemetry.telemetry === 'object' && rawTelemetry.telemetry !== null
        ? { ...rawTelemetry, ...rawTelemetry.telemetry }
        : rawTelemetry || {};
    const t0 = performance.now();
    const gameId = telemetry.game_id || 'turbo_meadow_kart';
    const hook = this.hooks.get(gameId) || {
      schema: 'wishsmith.passport_hook/1',
      game_id: gameId,
      genre: telemetry.genre || 'kart_racer',
      mode: 'dual_loop_realtime',
      ws_port_default: 47812,
      allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'],
    };
    const decision = await decideHookAction(hook, telemetry, this.brain);
    const latencyMs = Number((performance.now() - t0).toFixed(3));
    const kartId = telemetry.kart_id || 'ai_1';

    if (decision.ok && this.raceTraceCount < 20) {
      this.raceTraceCount++;
      this.traces.exportTrace({
        mode: 'dual_loop_realtime',
        model_id: decision.strategy?.model_id || 'local/tactical-racer-v0.2',
        user_prompt: `race_telemetry:${gameId}:${kartId}`,
        world_context: {
          lap: telemetry.lap ?? 1,
          rank: telemetry.rank ?? 2,
          gap_m: telemetry.gap_m ?? 0,
          next_curve: telemetry.next_curve ?? 0,
        },
        actions: [{ action: decision.action, strategy: decision.strategy }],
        backup_verified: false,
        doubt_kit_verdict: 'PASS',
        doubt_kit_score: 100,
        rollback_tested: false,
      });
    }

    const evt = {
      type: 'race_strategy',
      game_id: gameId,
      kart_id: kartId,
      action: decision.action,
      strategy: decision.strategy || null,
      decision,
      latency_ms: latencyMs,
    };
    this.emit(evt);
    return { ok: Boolean(decision.ok), ...evt };
  }
}
