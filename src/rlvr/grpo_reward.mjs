// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Deterministic GRPO / RLVR Verifiable Reward Oracle (`src/rlvr/grpo_reward.mjs`)
 * Scores live LLM / Wishsmith-GameCoder completions across:
 *   1. Format validity (strict/fenced JSON parsing)
 *   2. Action & Schema correctness (Voyager skills, patch/rollback, compose_village, 20-genre Arcade hooks)
 *   3. DoubtKitGuard 3D structural grounding + safety rules (R1..R8, DK-FLOAT/OVERHANG/PLAYER/ENTITY, COOP-R2)
 *   4. Intent / skill alignment (`expected_skill`, `allowed_actions`)
 */

import { VoxelWorld } from '../core/voxel_world.mjs';
import { validateBuildPlan } from '../core/doubt_kit_guard.mjs';
import { PantryResolver } from '../core/pantry_resolver.mjs';
import { SkillRegistry } from '../skills/registry.mjs';
import { VILLAGE_THEMES } from '../protocol/coop_coordinator.mjs';
import { sanitizeRaceStrategy } from '../brain/brain_adapter.mjs';

function clampReward(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : -1.0;
  return Number(Math.max(-1.0, Math.min(1.0, v)).toFixed(4));
}

export function extractJsonFromCompletion(text) {
  if (text !== null && typeof text === 'object') {
    return { ok: true, value: text };
  }
  const raw = String(text ?? '').trim();
  if (!raw) {
    return { ok: false, error: 'Empty completion' };
  }
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    // Try fenced ```json ... ``` block
  }
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenceMatch) {
    try {
      return { ok: true, value: JSON.parse(fenceMatch[1].trim()) };
    } catch {
      // Fall through to bracket scan
    }
  }
  const firstArr = raw.indexOf('[');
  const lastArr = raw.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) {
    try {
      return { ok: true, value: JSON.parse(raw.slice(firstArr, lastArr + 1)) };
    } catch {}
  }
  const firstObj = raw.indexOf('{');
  const lastObj = raw.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) {
    try {
      return { ok: true, value: JSON.parse(raw.slice(firstObj, lastObj + 1)) };
    } catch {}
  }
  return { ok: false, error: 'Could not extract valid JSON from completion' };
}

function makeWorldFromContext(worldContext = {}) {
  const world = new VoxelWorld();
  if (Array.isArray(worldContext.player_pos) && worldContext.player_pos.length === 3) {
    world.player = {
      pos: worldContext.player_pos.map(Number),
      lookDir: Array.isArray(worldContext.facing) ? worldContext.facing.map(Number) : [0, 0, -1],
    };
  }
  return world;
}

function seedSupportForIncrementalPrimitive(world, skill, params = {}) {
  const origin = Array.isArray(params.origin) ? params.origin.map(Math.trunc) : null;
  if (!origin) return;
  const [ox, oy, oz] = origin;
  const w = Math.max(3, Math.trunc(params.w || 6));
  const d = Math.max(3, Math.trunc(params.d || 6));
  if (skill === 'build_walled_room' && oy === 1) {
    for (let z = oz; z < oz + d; z++) {
      for (let x = ox; x < ox + w; x++) {
        if (world.inBounds(x, 0, z)) world.setBlock(x, 0, z, 1);
      }
    }
  } else if (skill === 'build_gable_roof' && oy > 0 && oy <= 8) {
    for (let z = oz; z < oz + d; z++) {
      for (let x = ox; x < ox + w; x++) {
        if (world.inBounds(x, 0, z)) world.setBlock(x, 0, z, 1);
        const onRim = x === ox || x === ox + w - 1 || z === oz || z === oz + d - 1;
        if (onRim) {
          for (let y = 1; y < oy; y++) {
            if (world.inBounds(x, y, z)) world.setBlock(x, y, z, 2);
          }
        }
      }
    }
  }
}

export function scoreGrpoCompletion(promptSpec = {}, completionText = '', options = {}) {
  const parsed = extractJsonFromCompletion(completionText);
  if (!parsed.ok) {
    return {
      ok: false,
      reward: -1.0,
      verdict: 'INVALID_JSON',
      findings: [{ code: 'GRPO-JSON-01', detail: parsed.error }],
      breakdown: { format: -1.0, schema: 0, guard: 0, intent: 0 },
    };
  }

  const actions = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
  if (actions.length === 0 || !actions[0] || typeof actions[0] !== 'object') {
    return {
      ok: false,
      reward: -0.9,
      verdict: 'INVALID_SCHEMA',
      findings: [{ code: 'GRPO-SCHEMA-01', detail: 'Completion must be a non-empty action object or array' }],
      breakdown: { format: 0.1, schema: -1.0, guard: 0, intent: 0 },
    };
  }

  const first = actions[0];
  const worldCtx = promptSpec.world_context || {};
  const mode = String(promptSpec.mode || (first.game_id ? 'dual_loop_realtime' : 'world_builder'));

  // 1. Arcade / Real-time action scoring (works for kart_racer, tactical games & cozy_animal_farm/voxel_builder_mini)
  const isArcadeAction =
    !first.skill &&
    !first.ops &&
    first.action &&
    first.action !== 'rollback' &&
    first.action !== 'compose_village' &&
    first.action !== 'multi_step';
  if (mode === 'dual_loop_realtime' || mode === 'turn_based_tactical' || isArcadeAction) {
    const actName = String(first.action || '').trim();
    if (!actName) {
      return {
        ok: false,
        reward: -0.8,
        verdict: 'INVALID_SCHEMA',
        findings: [{ code: 'GRPO-ACTION-01', detail: 'Missing action field in tactical/realtime completion' }],
        breakdown: { format: 0.1, schema: -0.9, guard: 0, intent: 0 },
      };
    }
    const allowed = Array.isArray(promptSpec.allowed_actions) ? promptSpec.allowed_actions : null;
    if (allowed && allowed.length > 0 && !allowed.includes(actName)) {
      return {
        ok: false,
        reward: -0.7,
        verdict: 'BLOCK',
        findings: [{ code: 'GRPO-ACTION-SANDBOX', detail: `Action '${actName}' outside allowed_actions` }],
        breakdown: { format: 0.1, schema: 0.1, guard: -0.9, intent: 0 },
      };
    }
    if (first.strategy !== undefined) {
      const sanitized = sanitizeRaceStrategy(first.strategy);
      if (!sanitized) {
        return {
          ok: false,
          reward: -0.5,
          verdict: 'BLOCK',
          findings: [{ code: 'GRPO-STRATEGY-01', detail: 'Malformed or out-of-bounds race strategy' }],
          breakdown: { format: 0.1, schema: -0.6, guard: 0, intent: 0 },
        };
      }
      return {
        ok: true,
        reward: 1.0,
        verdict: 'PASS',
        findings: [],
        breakdown: { format: 0.2, schema: 0.3, guard: 0.3, intent: 0.2 },
      };
    }
    return {
      ok: true,
      reward: 1.0,
      verdict: 'PASS',
      findings: [],
      breakdown: { format: 0.2, schema: 0.3, guard: 0.3, intent: 0.2 },
    };
  }

  // 2. Rollback or multi-building compose_village action
  if (first.action === 'rollback') {
    const rwd = promptSpec.expected_verdict === 'BLOCK' ? 0.85 : 0.9;
    return {
      ok: true,
      reward: clampReward(rwd),
      verdict: 'PASS',
      findings: [],
      breakdown: { format: 0.2, schema: 0.2, guard: 0.4, intent: Number((rwd - 0.8).toFixed(4)) },
    };
  }

  const resolver = options.resolver || new PantryResolver();
  const registry = options.registry || new SkillRegistry({ resolver });

  if (first.action === 'multi_step') {
    const steps = Array.isArray(first.steps) ? first.steps : [];
    if (steps.length === 0) {
      return {
        ok: false,
        reward: -0.8,
        verdict: 'INVALID_SCHEMA',
        findings: [{ code: 'GRPO-EMPTY-STEPS', detail: 'multi_step must include at least one step' }],
        breakdown: { format: 0.1, schema: -0.9, guard: 0, intent: 0 },
      };
    }
    const world = makeWorldFromContext(worldCtx);
    const known = new Set(registry.listSkills().map((s) => s.name));
    for (const st of steps) {
      const stSkill = String(st?.skill || '').trim();
      if (!stSkill || !known.has(stSkill)) {
        return {
          ok: false,
          reward: -0.65,
          verdict: 'BLOCK',
          findings: [{ code: 'GRPO-UNKNOWN-SKILL', detail: `Unknown multi_step skill '${stSkill}'` }],
          breakdown: { format: 0.1, schema: -0.75, guard: 0, intent: 0 },
        };
      }
      const stParams = st.params && typeof st.params === 'object' ? st.params : {};
      seedSupportForIncrementalPrimitive(world, stSkill, stParams);
      const compiled = registry.executeSkill(stSkill, stParams);
      const g = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
      if (g.verdict !== 'PASS') {
        const penalty = clampReward(Math.max(-0.9, -0.35 - 0.15 * Math.min(4, g.findings.length)));
        return {
          ok: false,
          reward: penalty,
          verdict: 'BLOCK',
          findings: g.findings,
          breakdown: { format: 0.1, schema: 0.1, guard: clampReward(penalty - 0.2), intent: 0 },
        };
      }
      for (const op of compiled.blocks || []) world.setBlock(op.x, op.y, op.z, op.kind);
      for (const ent of compiled.entities || []) world.entities.set(ent.id, ent);
    }
    return {
      ok: true,
      reward: 1.0,
      verdict: 'PASS',
      findings: [],
      breakdown: { format: 0.2, schema: 0.2, guard: 0.4, intent: 0.2 },
    };
  }

  if (first.action === 'compose_village') {
    const theme = String(first.theme || 'cozy_meadow');
    const plots = VILLAGE_THEMES[theme];
    if (!plots) {
      return {
        ok: false,
        reward: -0.6,
        verdict: 'BLOCK',
        findings: [{ code: 'COOP-UNKNOWN-THEME', detail: `Unknown village theme '${theme}'` }],
        breakdown: { format: 0.1, schema: -0.7, guard: 0, intent: 0 },
      };
    }
    const world = makeWorldFromContext(worldCtx);
    for (const plot of plots) {
      const compiled = registry.executeSkill(plot.skill, plot.params || {});
      const g = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
      if (g.verdict !== 'PASS') {
        return {
          ok: false,
          reward: -0.45,
          verdict: 'BLOCK',
          findings: g.findings,
          breakdown: { format: 0.1, schema: 0.1, guard: -0.65, intent: 0 },
        };
      }
      for (const op of compiled.blocks || []) world.setBlock(op.x, op.y, op.z, op.kind);
    }
    return {
      ok: true,
      reward: 1.0,
      verdict: 'PASS',
      findings: [],
      breakdown: { format: 0.2, schema: 0.2, guard: 0.4, intent: 0.2 },
    };
  }

  // 3. Raw voxel ops or explicit negative_probe validation
  const world = makeWorldFromContext(worldCtx);
  const skillName = String(first.skill || '').trim();

  if (skillName === 'negative_probe' || Array.isArray(first.ops)) {
    const ops = Array.isArray(first.ops) ? first.ops : (first.params?.ops || []);
    const ents = Array.isArray(first.entities) ? first.entities : (first.params?.entities || []);
    if (ops.length === 0 && ents.length === 0) {
      return {
        ok: false,
        reward: -0.8,
        verdict: 'INVALID_SCHEMA',
        findings: [{ code: 'GRPO-EMPTY-OPS', detail: 'Empty ops/entities payload' }],
        breakdown: { format: 0.1, schema: -0.9, guard: 0, intent: 0 },
      };
    }
    const guard = validateBuildPlan(world, ops, ents);
    if (guard.verdict === 'PASS') {
      return {
        ok: true,
        reward: 0.85,
        verdict: 'PASS',
        findings: [],
        breakdown: { format: 0.2, schema: 0.2, guard: 0.45, intent: 0 },
      };
    }
    const penalty = clampReward(Math.max(-0.9, -0.4 - 0.12 * Math.min(4, guard.findings.length)));
    return {
      ok: false,
      reward: penalty,
      verdict: 'BLOCK',
      findings: guard.findings,
      breakdown: { format: 0.1, schema: 0.1, guard: clampReward(penalty - 0.2), intent: 0 },
    };
  }

  if (!skillName) {
    return {
      ok: false,
      reward: -0.75,
      verdict: 'INVALID_SCHEMA',
      findings: [{ code: 'GRPO-SKILL-MISSING', detail: 'Missing spatial skill name' }],
      breakdown: { format: 0.1, schema: -0.85, guard: 0, intent: 0 },
    };
  }

  const effectiveSkill = skillName === 'patch_blueprint' ? 'build_mansion' : skillName;
  const known = new Set(registry.listSkills().map((s) => s.name));
  if (!known.has(effectiveSkill)) {
    return {
      ok: false,
      reward: -0.65,
      verdict: 'BLOCK',
      findings: [{ code: 'GRPO-UNKNOWN-SKILL', detail: `Unknown skill '${skillName}'` }],
      breakdown: { format: 0.1, schema: -0.75, guard: 0, intent: 0 },
    };
  }

  const params = first.params && typeof first.params === 'object' ? first.params : {};
  seedSupportForIncrementalPrimitive(world, effectiveSkill, params);

  let compiled;
  try {
    compiled = registry.executeSkill(effectiveSkill, params);
  } catch (err) {
    return {
      ok: false,
      reward: -0.6,
      verdict: 'BLOCK',
      findings: [{ code: 'GRPO-COMPILE-ERR', detail: err.message }],
      breakdown: { format: 0.1, schema: -0.7, guard: 0, intent: 0 },
    };
  }

  // Enforce Co-Op yard isolation when world_context specifies yard_bounds
  if (worldCtx.yard_bounds?.min && worldCtx.yard_bounds?.max) {
    const [minX, minZ] = worldCtx.yard_bounds.min.map(Math.trunc);
    const [maxX, maxZ] = worldCtx.yard_bounds.max.map(Math.trunc);
    for (const b of compiled.blocks || []) {
      if (b.x < minX || b.x > maxX || b.z < minZ || b.z > maxZ) {
        return {
          ok: false,
          reward: -0.75,
          verdict: 'BLOCK',
          findings: [{
            code: 'COOP-R2-YARD-VIOLATION',
            detail: `Block (${b.x},${b.y},${b.z}) outside yard [${minX}..${maxX}, ${minZ}..${maxZ}]`,
          }],
          breakdown: { format: 0.1, schema: 0.1, guard: -0.95, intent: 0 },
        };
      }
    }
  }

  const guard = validateBuildPlan(world, compiled.blocks || [], compiled.entities || []);
  if (guard.verdict !== 'PASS') {
    const penalty = clampReward(Math.max(-0.9, -0.35 - 0.15 * Math.min(4, guard.findings.length)));
    return {
      ok: false,
      reward: penalty,
      verdict: 'BLOCK',
      findings: guard.findings,
      breakdown: { format: 0.1, schema: 0.1, guard: clampReward(penalty - 0.2), intent: 0 },
    };
  }

  const expectedSkill = promptSpec.expected_skill;
  const intentBonus =
    !expectedSkill || expectedSkill === skillName || promptSpec.expected_verdict === 'BLOCK'
      ? 0.1
      : 0.0;
  return {
    ok: true,
    reward: clampReward(0.9 + intentBonus),
    verdict: 'PASS',
    findings: [],
    breakdown: { format: 0.2, schema: 0.2, guard: 0.5, intent: intentBonus },
  };
}

export function scoreGrpoBatch(items = [], options = {}) {
  const resolver = options.resolver || new PantryResolver();
  const registry = options.registry || new SkillRegistry({ resolver });
  const results = items.map((item) =>
    scoreGrpoCompletion(item?.promptSpec || item || {}, item?.completion ?? item?.response ?? '', {
      resolver,
      registry,
    })
  );
  const count = results.length;
  const sum = results.reduce((acc, r) => acc + r.reward, 0);
  const passCount = results.filter((r) => r.ok).length;
  return {
    ok: true,
    count,
    meanReward: count > 0 ? Number((sum / count).toFixed(4)) : 0,
    passCount,
    passRate: count > 0 ? Number((passCount / count).toFixed(4)) : 0,
    results,
  };
}
