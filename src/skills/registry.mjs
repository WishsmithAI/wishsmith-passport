// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 2: Voyager Executable Spatial Skill Registry
 * Loads built-in primitives + declarative community skills (skills/community/*.json).
 * Newly invented skills MUST pass Doubt Kit pre-commit grounding before saving.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  lay_foundation,
  build_walled_room,
  build_gable_roof,
  add_porch_or_balcony,
  fence_pasture,
  spawn_pantry_asset,
  build_mansion,
} from './primitives.mjs';
import { validateBuildPlan } from '../core/doubt_kit_guard.mjs';
import { VoxelWorld } from '../core/voxel_world.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_COMMUNITY_DIR = resolve(__dirname, 'community');

const BUILTIN_DESCRIPTORS = [
  {
    name: 'lay_foundation',
    kind: 'builtin',
    description: 'Lay a grounded stone/masonry foundation slab at y=0.',
    params: ['origin', 'w', 'd', 'mat'],
    verified: true,
  },
  {
    name: 'build_walled_room',
    kind: 'builtin',
    description: 'Build a framed room with corner beams, door opening, and windows.',
    params: ['origin', 'w', 'h', 'd', 'wall_mat', 'door_side', 'windows'],
    verified: true,
  },
  {
    name: 'build_gable_roof',
    kind: 'builtin',
    description: 'Build a pitched gable roof with grounded gable walls and optional brick chimney.',
    params: ['origin', 'w', 'd', 'base_y', 'pitch', 'roof_mat'],
    verified: true,
  },
  {
    name: 'add_porch_or_balcony',
    kind: 'builtin',
    description: 'Attach a ground porch or grounded-column upper balcony to an existing structure.',
    params: ['bounds', 'side', 'depth', 'floor_level'],
    verified: true,
  },
  {
    name: 'fence_pasture',
    kind: 'builtin',
    description: 'Build a fenced grassy pasture with an entry gate for Pantry animals.',
    params: ['origin', 'w', 'd', 'gate_side'],
    verified: true,
  },
  {
    name: 'spawn_pantry_asset',
    kind: 'builtin',
    description: 'Spawn an auto-grounded CC0 Pantry 3D animal or prop using bbox_m.',
    params: ['asset_id', 'pos', 'yaw'],
    verified: true,
  },
  {
    name: 'build_mansion',
    kind: 'builtin',
    description: 'Compose foundation, multi-story rooms, gable roof, porch, balcony, yard, and Pantry animals.',
    params: ['origin', 'stories', 'width', 'depth', 'roof_pitch', 'style', 'porch', 'balcony', 'yard', 'animals'],
    verified: true,
  },
];

export const BUILTIN_PRIMITIVES = {
  lay_foundation,
  build_walled_room,
  build_gable_roof,
  add_porch_or_balcony,
  fence_pasture,
  spawn_pantry_asset,
  build_mansion,
};

export class SkillRegistry {
  constructor({ communityDir = DEFAULT_COMMUNITY_DIR, saveDir = null, resolver = null } = {}) {
    this.communityDir = resolve(communityDir);
    this.saveDir = saveDir ? resolve(saveDir) : (process.env.PASSPORT_SKILLS_DIR ? resolve(process.env.PASSPORT_SKILLS_DIR) : this.communityDir);
    this.resolver = resolver;
    mkdirSync(this.communityDir, { recursive: true });
    this.communitySkills = new Map();
    this.reloadCommunity();
  }

  reloadCommunity() {
    this.communitySkills.clear();
    const dirs = this.saveDir !== this.communityDir ? [this.communityDir, this.saveDir] : [this.communityDir];
    for (const dir of dirs) {
      if (!existsSync(dir)) continue;
      for (const fname of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
        try {
          const spec = JSON.parse(readFileSync(join(dir, fname), 'utf8'));
          if (spec && spec.name && Array.isArray(spec.steps)) {
            this.communitySkills.set(spec.name, spec);
          }
        } catch {
          // ignore invalid json
        }
      }
    }
  }

  listSkills() {
    const community = [...this.communitySkills.values()].map((s) => ({
      name: s.name,
      kind: 'community',
      description: s.description || 'Verified community spatial skill',
      params: Object.keys(s.defaults || {}),
      verified: Boolean(s.doubt_kit_verified),
    }));
    return [...BUILTIN_DESCRIPTORS, ...community];
  }

  executeSkill(skillName, params = {}, blueprintId = null) {
    if (BUILTIN_PRIMITIVES[skillName]) {
      const out = BUILTIN_PRIMITIVES[skillName]({
        ...params,
        ...(blueprintId ? { blueprint_id: blueprintId } : {}),
        resolver: this.resolver,
      });
      if (skillName === 'spawn_pantry_asset') {
        return {
          skill: skillName,
          blueprint_id: blueprintId || out.id,
          params,
          blocks: [],
          entities: [out],
          bounds: { min: out.pos, max: out.pos },
        };
      }
      return {
        blueprint_id: blueprintId || out.blueprint_id || `bp_${skillName}_${Date.now()}`,
        params,
        ...out,
      };
    }

    const comm = this.communitySkills.get(skillName);
    if (!comm) {
      throw new Error(`Unknown spatial skill '${skillName}'`);
    }
    return this.compileDeclarativeSkill(comm, params, blueprintId);
  }

  compileDeclarativeSkill(spec, params = {}, blueprintId = null) {
    const merged = { ...(spec.defaults || {}), ...params };
    const [ox, oy, oz] = (merged.origin || [24, 0, 24]).map(Math.trunc);
    const blocks = [];
    const entities = [];

    for (const step of spec.steps || []) {
      if (step.primitive && BUILTIN_PRIMITIVES[step.primitive]) {
        const p = { ...(step.args || {}) };
        if (Array.isArray(p.offset)) {
          const translated = [ox + p.offset[0], oy + (p.offset[1] || 0), oz + p.offset[2]];
          p.origin = translated;
          if (step.primitive === 'spawn_pantry_asset') p.pos = translated;
          delete p.offset;
        } else if (!p.origin) {
          p.origin = [ox, oy, oz];
          if (step.primitive === 'spawn_pantry_asset' && !p.pos) p.pos = [ox, oy, oz];
        }
        const res = BUILTIN_PRIMITIVES[step.primitive]({ ...p, resolver: this.resolver });
        if (res.blocks) blocks.push(...res.blocks);
        if (res.entities) entities.push(...res.entities);
        if (step.primitive === 'spawn_pantry_asset') entities.push(res);
      } else if (step.box) {
        const [bx, by, bz] = step.box.offset || [0, 0, 0];
        const [bw, bh, bd] = step.box.size || [1, 1, 1];
        const kind = Number(step.box.kind ?? 2);
        for (let y = oy + by; y < oy + by + bh; y++) {
          for (let z = oz + bz; z < oz + bz + bd; z++) {
            for (let x = ox + bx; x < ox + bx + bw; x++) {
              blocks.push({ x, y, z, kind });
            }
          }
        }
      }
    }

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const b of blocks) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.z < minZ) minZ = b.z;
      if (b.x > maxX) maxX = b.x;
      if (b.y > maxY) maxY = b.y;
      if (b.z > maxZ) maxZ = b.z;
    }
    if (!Number.isFinite(minX)) {
      for (const e of entities) {
        const [ex, ey, ez] = (e.pos || [ox, oy, oz]).map(Math.trunc);
        if (ex < minX) minX = ex;
        if (ey < minY) minY = ey;
        if (ez < minZ) minZ = ez;
        if (ex > maxX) maxX = ex;
        if (ey > maxY) maxY = ey;
        if (ez > maxZ) maxZ = ez;
      }
    }
    if (!Number.isFinite(minX)) {
      minX = ox; minY = oy; minZ = oz;
      maxX = ox; maxY = oy; maxZ = oz;
    }

    return {
      skill: spec.name,
      blueprint_id: blueprintId || `bp_${spec.name}_${Date.now()}`,
      params: merged,
      blocks,
      entities,
      bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
    };
  }

  saveCommunitySkill(spec, testOrigin = [12, 0, 12]) {
    if (!spec || typeof spec.name !== 'string' || !/^[a-z0-9_]{3,48}$/.test(spec.name)) {
      return { ok: false, error: 'Skill name must match ^[a-z0-9_]{3,48}$' };
    }
    if (!Array.isArray(spec.steps) || spec.steps.length === 0) {
      return { ok: false, error: 'Skill must define at least one declarative step' };
    }

    const compiled = this.compileDeclarativeSkill(spec, { origin: testOrigin });
    const cleanWorld = new VoxelWorld();
    const guard = validateBuildPlan(cleanWorld, compiled.blocks, compiled.entities);
    if (guard.verdict !== 'PASS') {
      return {
        ok: false,
        verdict: 'BLOCK',
        score: guard.score,
        findings: guard.findings,
        error: 'Skill rejected by Doubt Kit pre-commit grounding guard',
      };
    }

    const savedSpec = {
      schema: 'wishsmith.passport_skill/1',
      name: spec.name,
      description: String(spec.description || ''),
      defaults: spec.defaults || { origin: testOrigin },
      steps: spec.steps,
      doubt_kit_verified: true,
      doubt_kit_score: guard.score,
      saved_at: new Date().toISOString(),
    };
    mkdirSync(this.saveDir, { recursive: true });
    const filePath = join(this.saveDir, `${spec.name}.json`);
    writeFileSync(filePath, `${JSON.stringify(savedSpec, null, 2)}\n`, 'utf8');
    this.communitySkills.set(spec.name, savedSpec);

    return {
      ok: true,
      name: spec.name,
      path: filePath,
      doubt_kit_score: guard.score,
      block_count: compiled.blocks.length,
    };
  }
}
