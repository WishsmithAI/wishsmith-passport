// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1: Atomic SHA-256 Backup & Rollback Manager
 * Strict verify-before-rename invariant:
 *   1. Write snapshot to <id>.tmp
 *   2. Read back <id>.tmp & verify SHA-256 checksum
 *   3. Deserialize & rebuild VoxelWorld, verifying Zobrist XOR hash + block count
 *   4. Only then atomically rename <id>.tmp -> <id>.json and update manifest.json
 * Mutating agent commands MUST NOT run unless createBackup() returns ok: true.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { VoxelWorld } from './voxel_world.mjs';

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export class BackupManager {
  constructor(baseDir) {
    this.baseDir = resolve(baseDir);
    this.backupsDir = join(this.baseDir, 'saves', 'backups');
    this.manifestPath = join(this.backupsDir, 'manifest.json');
    mkdirSync(this.backupsDir, { recursive: true });
  }

  _readManifest() {
    if (!existsSync(this.manifestPath)) {
      return { schema: 'wishsmith.passport_backup_manifest/1', entries: [] };
    }
    try {
      const parsed = JSON.parse(readFileSync(this.manifestPath, 'utf8'));
      return {
        schema: 'wishsmith.passport_backup_manifest/1',
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
    } catch {
      return { schema: 'wishsmith.passport_backup_manifest/1', entries: [] };
    }
  }

  _writeManifestAtomic(manifest) {
    const tmp = `${this.manifestPath}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    renameSync(tmp, this.manifestPath);
  }

  listBackups() {
    const manifest = this._readManifest();
    return [...manifest.entries].reverse();
  }

  createBackup(world, { reason = 'pre_agent', opId = 'op', note = '' } = {}) {
    mkdirSync(this.backupsDir, { recursive: true });
    const stamp = Date.now();
    const safeOp = String(opId).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'op';
    const id = `${reason}_${stamp}_${safeOp}`;
    const finalPath = join(this.backupsDir, `${id}.json`);
    const tmpPath = `${finalPath}.${process.pid}.tmp`;

    const payload = {
      schema: 'wishsmith.passport_backup/1',
      id,
      reason,
      op_id: safeOp,
      note,
      created_at: new Date(stamp).toISOString(),
      zobrist_hash: world.zobristHex(),
      canonical_sha256: world.canonicalStateSha256(),
      block_count: world.blockCount(),
      entity_count: world.entities.size,
      state: world.serialize(),
    };

    const jsonText = `${JSON.stringify(payload)}\n`;
    const expectedSha = sha256Hex(jsonText);
    const expectedBytes = Buffer.byteLength(jsonText, 'utf8');

    try {
      writeFileSync(tmpPath, jsonText, 'utf8');
      const readBack = readFileSync(tmpPath, 'utf8');
      const actualSha = sha256Hex(readBack);
      if (actualSha !== expectedSha) {
        throw new Error(`Verify-before-rename SHA-256 mismatch: ${actualSha} !== ${expectedSha}`);
      }
      const parsed = JSON.parse(readBack);
      const rebuilt = VoxelWorld.deserialize(parsed.state);
      if (rebuilt.zobristHex() !== world.zobristHex() || rebuilt.blockCount() !== world.blockCount()) {
        throw new Error('Verify-before-rename Zobrist or block_count mismatch');
      }

      renameSync(tmpPath, finalPath);

      const manifest = this._readManifest();
      const entry = {
        id,
        file: `${id}.json`,
        reason,
        op_id: safeOp,
        note,
        created_at: payload.created_at,
        bytes: expectedBytes,
        sha256: expectedSha,
        zobrist_hash: payload.zobrist_hash,
        canonical_sha256: payload.canonical_sha256,
        block_count: payload.block_count,
        entity_count: payload.entity_count,
        restored: false,
      };
      manifest.entries.push(entry);
      this._writeManifestAtomic(manifest);

      return { ok: true, ...entry, path: finalPath };
    } catch (err) {
      try {
        if (existsSync(tmpPath)) rmSync(tmpPath, { force: true });
      } catch {
        // ignore cleanup error
      }
      return { ok: false, code: 'BACKUP_VERIFY_FAILED', error: err.message };
    }
  }

  _verifyBackupEntry(backupId = 'latest') {
    const manifest = this._readManifest();
    if (manifest.entries.length === 0) {
      return { ok: false, code: 'NO_BACKUP_FOUND', error: 'No backups exist yet.' };
    }
    let entry = null;
    if (backupId === 'latest') {
      for (let i = manifest.entries.length - 1; i >= 0; i--) {
        if (!manifest.entries[i].restored) {
          entry = manifest.entries[i];
          break;
        }
      }
      if (!entry) entry = manifest.entries[manifest.entries.length - 1];
    } else {
      entry = manifest.entries.find((e) => e.id === backupId);
    }

    if (!entry) {
      return { ok: false, code: 'BACKUP_NOT_FOUND', error: `Backup '${backupId}' not found.` };
    }

    const filePath = join(this.backupsDir, entry.file);
    if (!existsSync(filePath)) {
      return { ok: false, code: 'BACKUP_FILE_MISSING', error: `Missing backup file '${entry.file}'.` };
    }

    const raw = readFileSync(filePath, 'utf8');
    const actualSha = sha256Hex(raw);
    if (actualSha !== entry.sha256) {
      return {
        ok: false,
        code: 'BACKUP_CHECKSUM_MISMATCH',
        error: `Checksum mismatch for '${entry.id}': expected ${entry.sha256}, got ${actualSha}`,
      };
    }

    const parsed = JSON.parse(raw);
    const rebuilt = VoxelWorld.deserialize(parsed.state);
    if (rebuilt.zobristHex() !== entry.zobrist_hash || rebuilt.blockCount() !== entry.block_count) {
      return {
        ok: false,
        code: 'BACKUP_ZOBRIST_MISMATCH',
        error: `Rebuilt Zobrist mismatch for '${entry.id}'`,
      };
    }

    return {
      ok: true,
      manifest,
      entry,
      payload: {
        ok: true,
        id: entry.id,
        sha256: actualSha,
        bytes: Buffer.byteLength(raw, 'utf8'),
        zobrist_hash: rebuilt.zobristHex(),
        canonical_sha256: rebuilt.canonicalStateSha256(),
        block_count: rebuilt.blockCount(),
        entity_count: rebuilt.entities.size,
        world: rebuilt,
      },
    };
  }

  /** Read-only verified snapshot load (does not alter manifest restored flags). */
  loadBackup(backupId = 'latest') {
    const res = this._verifyBackupEntry(backupId);
    return res.ok ? res.payload : res;
  }

  restoreBackup(backupId = 'latest') {
    const res = this._verifyBackupEntry(backupId);
    if (!res.ok) return res;
    res.entry.restored = true;
    this._writeManifestAtomic(res.manifest);
    return res.payload;
  }
}
