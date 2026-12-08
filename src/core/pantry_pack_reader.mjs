// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Pantry v2.1.1 Immutable Range-206 Binary Pack Reader (`wishsmith.pantry_packs/1`)
 * Reads 16-byte-aligned GLB slices from local `pantry_pack_01..08.bin` archives or
 * streams byte ranges over HTTP `206 Partial Content` with strict SHA-256 verification.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promises as fsPromises } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

export class PantryPackReader {
  constructor({ manifestPath = null, manifest = null, packsDir = null, baseUrl = null, maxCacheEntries = 32 } = {}) {
    this.manifestPath = manifestPath ? resolve(String(manifestPath)) : null;
    this.manifest = manifest || (this.manifestPath && existsSync(this.manifestPath) ? JSON.parse(readFileSync(this.manifestPath, 'utf8')) : null);
    this.packsDir = packsDir
      ? resolve(String(packsDir))
      : this.manifestPath
      ? dirname(this.manifestPath)
      : null;
    this.baseUrl = baseUrl ? String(baseUrl).trim().replace(/\/+$/, '') : null;
    this.maxCacheEntries = Math.max(1, Number(maxCacheEntries) || 32);
    this.cache = new Map();
  }

  isLoaded() {
    return Boolean(this.manifest && this.manifest.assets && typeof this.manifest.assets === 'object');
  }

  hasAsset(assetId) {
    return Boolean(this.getAssetMeta(assetId));
  }

  getAssetMeta(assetId) {
    if (!this.isLoaded() || !assetId) return null;
    return this.manifest.assets[String(assetId)] || null;
  }

  listAssets() {
    if (!this.isLoaded()) return [];
    return Object.entries(this.manifest.assets).map(([id, meta]) => ({ id, ...meta }));
  }

  _resolvePackPath(packName) {
    if (!this.packsDir || !packName) return null;
    const absDir = resolve(this.packsDir);
    const absPack = resolve(absDir, String(packName));
    if (absPack !== absDir && !absPack.startsWith(absDir + sep)) {
      return null;
    }
    return absPack;
  }

  hasLocalPacks() {
    if (!this.isLoaded() || !this.packsDir) return false;
    const packs = Array.isArray(this.manifest.packs) ? this.manifest.packs : [];
    return packs.some((p) => {
      const full = this._resolvePackPath(p.name);
      return Boolean(full && existsSync(full));
    });
  }

  hasReadablePacks() {
    if (!this.isLoaded()) return false;
    return Boolean(this.baseUrl) || this.hasLocalPacks();
  }

  summary() {
    if (!this.isLoaded()) {
      return { enabled: false, schema: 'wishsmith.pantry_packs/1', pack_count: 0, total_assets: 0, packs: [] };
    }
    const packs = Array.isArray(this.manifest.packs) ? this.manifest.packs : [];
    return {
      enabled: this.hasReadablePacks(),
      schema: this.manifest.schema || 'wishsmith.pantry_packs/1',
      version: this.manifest.version || '2.1.1',
      pack_count: packs.length,
      total_assets: Number(this.manifest.total_assets || Object.keys(this.manifest.assets || {}).length),
      packs: packs.map((p) => ({
        name: p.name,
        bytes: p.bytes,
        asset_count: p.asset_count,
        sha256: p.sha256,
        local_present: Boolean(this._resolvePackPath(p.name) && existsSync(this._resolvePackPath(p.name))),
      })),
      base_url: this.baseUrl,
      local_packs_present: this.hasLocalPacks(),
    };
  }

  _touchCache(key, entry) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, entry);
  }

  async readAssetBytes(assetId, { verifySha256 = true, allowRemote = false, fetchImpl = globalThis.fetch } = {}) {
    const id = String(assetId || '');
    const meta = this.getAssetMeta(id);
    if (!meta) {
      return { ok: false, code: 'PACK_ASSET_NOT_FOUND', error: `Asset '${id}' not found in pack manifest` };
    }

    const byteOffset = Number(meta.byte_offset ?? 0);
    const byteLength = Number(meta.byte_length ?? 0);
    if (!Number.isFinite(byteOffset) || byteOffset < 0 || !Number.isFinite(byteLength) || byteLength <= 0) {
      return { ok: false, code: 'PACK_INVALID_RANGE', error: `Invalid byte range for '${id}'` };
    }

    const cached = this.cache.get(id);
    if (cached && (!verifySha256 || !meta.sha256 || cached.sha256 === meta.sha256)) {
      this._touchCache(id, cached);
      return {
        ok: true,
        asset_id: id,
        pack: meta.pack,
        byte_offset: byteOffset,
        byte_length: byteLength,
        sha256: cached.sha256,
        verified_sha256: Boolean(verifySha256 && meta.sha256),
        source: 'memory_cache',
        buffer: cached.buffer,
      };
    }

    let buf = null;
    let source = null;

    const packPath = this._resolvePackPath(meta.pack);
    if (packPath && existsSync(packPath)) {
      const fh = await fsPromises.open(packPath, 'r');
      try {
        const tmp = Buffer.allocUnsafe(byteLength);
        const { bytesRead } = await fh.read(tmp, 0, byteLength, byteOffset);
        if (bytesRead !== byteLength) {
          return {
            ok: false,
            code: 'PACK_SHORT_READ',
            error: `Expected ${byteLength} bytes from ${meta.pack}@${byteOffset}, got ${bytesRead}`,
          };
        }
        buf = tmp;
        source = 'local_pack';
      } finally {
        await fh.close();
      }
    } else if (this.baseUrl && (allowRemote || !this.hasLocalPacks())) {
      if (typeof fetchImpl !== 'function') {
        return { ok: false, code: 'PACK_FETCH_UNAVAILABLE', error: 'Fetch API unavailable for HTTP Range streaming' };
      }
      const rangeHeader = `bytes=${byteOffset}-${byteOffset + byteLength - 1}`;
      const targetUrl = `${this.baseUrl}/${encodeURIComponent(meta.pack)}`;
      const resp = await fetchImpl(targetUrl, { headers: { Range: rangeHeader } });
      if (resp.status !== 206 && resp.status !== 200) {
        return {
          ok: false,
          code: 'PACK_HTTP_ERROR',
          status: resp.status,
          error: `HTTP ${resp.status} streaming ${meta.pack} (${rangeHeader})`,
        };
      }
      const ab = await resp.arrayBuffer();
      const raw = Buffer.from(ab);
      if (resp.status === 206) {
        if (raw.length !== byteLength) {
          return {
            ok: false,
            code: 'PACK_RANGE_SIZE_MISMATCH',
            error: `Expected 206 slice of ${byteLength} bytes, got ${raw.length}`,
          };
        }
        buf = raw;
      } else {
        buf = raw.subarray(byteOffset, byteOffset + byteLength);
        if (buf.length !== byteLength) {
          return {
            ok: false,
            code: 'PACK_RANGE_SIZE_MISMATCH',
            error: `200 fallback slice out of bounds (${byteOffset}+${byteLength} > ${raw.length})`,
          };
        }
      }
      source = 'http_range_206';
    } else {
      return {
        ok: false,
        code: 'PACK_UNAVAILABLE',
        error: `Pack '${meta.pack}' not present locally and no baseUrl configured`,
      };
    }

    const actualSha = createHash('sha256').update(buf).digest('hex');
    if (verifySha256 && meta.sha256 && actualSha !== String(meta.sha256).toLowerCase()) {
      return {
        ok: false,
        code: 'PACK_SHA256_MISMATCH',
        asset_id: id,
        expected: meta.sha256,
        actual: actualSha,
        error: `SHA-256 mismatch for '${id}' in ${meta.pack}`,
      };
    }

    this._touchCache(id, { sha256: actualSha, buffer: buf });
    return {
      ok: true,
      asset_id: id,
      pack: meta.pack,
      byte_offset: byteOffset,
      byte_length: byteLength,
      sha256: actualSha,
      verified_sha256: Boolean(verifySha256 && meta.sha256),
      source,
      buffer: buf,
    };
  }
}

export function createPantryPackArchive(
  entries,
  outDir,
  { packName = 'pantry_pack_01.bin', alignmentBytes = 16, version = '2.1.1' } = {}
) {
  const absOut = resolve(String(outDir));
  mkdirSync(absOut, { recursive: true });
  const align = Math.max(4, Number(alignmentBytes) || 16);

  const chunks = [];
  const assets = {};
  let cursor = 0;

  for (const item of entries) {
    const id = String(item.id);
    const buf = Buffer.isBuffer(item.buffer) ? item.buffer : Buffer.from(item.buffer);
    const padLen = (align - (cursor % align)) % align;
    if (padLen > 0) {
      chunks.push(Buffer.alloc(padLen, 0));
      cursor += padLen;
    }
    const sha256 = createHash('sha256').update(buf).digest('hex');
    assets[id] = {
      pack: packName,
      byte_offset: cursor,
      byte_length: buf.length,
      sha256,
      category: item.category || 'props',
      license: item.license || 'MIT',
      triangles: Number(item.triangles ?? 0),
      rigged: Boolean(item.rigged),
      animations: Array.isArray(item.animations) ? item.animations : [],
    };
    chunks.push(buf);
    cursor += buf.length;
  }

  const tailPad = (align - (cursor % align)) % align;
  if (tailPad > 0) {
    chunks.push(Buffer.alloc(tailPad, 0));
    cursor += tailPad;
  }

  const packBuf = Buffer.concat(chunks);
  const packSha = createHash('sha256').update(packBuf).digest('hex');
  const packPath = join(absOut, packName);
  writeFileSync(packPath, packBuf);

  const manifest = {
    schema: 'wishsmith.pantry_packs/1',
    version,
    total_assets: entries.length,
    pack_count: 1,
    alignment_bytes: align,
    packs: [
      {
        name: packName,
        sha256: packSha,
        bytes: packBuf.length,
        asset_count: entries.length,
      },
    ],
    assets,
  };
  const manifestPath = join(absOut, 'pack_manifest.json');
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return { ok: true, manifestPath, packPath, manifest };
}
