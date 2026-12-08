// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Multi-Agent Co-Op Coordinator (1-4 concurrent Agent Passports)
 * Assigns non-overlapping yard bounds (R2/R3 isolation) and per-agent R9 TokenBuckets
 * on a shared PassportRuntime with atomic SHA-256 rollback.
 */

import { TokenBucket } from '../core/voxel_world.mjs';

export const VILLAGE_THEMES = {
  cozy_meadow: [
    { agent_id: 'north_west', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_cottage', params: { origin: [6, 0, 8] } },
    { agent_id: 'north_east', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_windmill', params: { origin: [28, 0, 8] } },
    { agent_id: 'east_plaza', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_bakery', params: { origin: [48, 0, 8] } },
    { agent_id: 'west_square', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_courtyard_fountain', params: { origin: [6, 0, 28] } },
  ],
  medieval_keep: [
    { agent_id: 'keep_mason', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_castle_keep', params: { origin: [6, 0, 8] } },
    { agent_id: 'gate_warden', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_dungeon_gate', params: { origin: [26, 0, 10] } },
    { agent_id: 'mage_guild', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_wizard_tower', params: { origin: [48, 0, 8] } },
    { agent_id: 'inn_keeper', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_tavern', params: { origin: [6, 0, 26] } },
  ],
  harbor_town: [
    { agent_id: 'beacon_builder', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_lighthouse', params: { origin: [6, 0, 8] } },
    { agent_id: 'dock_wright', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_boat_house', params: { origin: [28, 0, 8] } },
    { agent_id: 'cafe_chef', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_food_cafe', params: { origin: [48, 0, 8] } },
    { agent_id: 'bridge_mason', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_stone_arch_bridge', params: { origin: [6, 0, 28] } },
  ],
  enchanted_sanctuary: [
    { agent_id: 'sanctuary_keeper', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_animal_sanctuary', params: { origin: [5, 0, 8] } },
    { agent_id: 'dragon_tamer', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_dragon_roost', params: { origin: [28, 0, 8] } },
    { agent_id: 'pond_gardener', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_koi_pond', params: { origin: [48, 0, 8] } },
    { agent_id: 'apiary_keeper', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_beehive_apiary', params: { origin: [6, 0, 28] } },
  ],
  wildwood_frontier: [
    { agent_id: 'reef_keeper', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_reef_cove', params: { origin: [6, 0, 8] } },
    { agent_id: 'forest_ranger', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_woodland_lodge', params: { origin: [27, 0, 8] } },
    { agent_id: 'grotto_warden', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_spider_grotto', params: { origin: [48, 0, 8] } },
    { agent_id: 'garden_botanist', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_compost_garden', params: { origin: [6, 0, 28] } },
  ],
  storybook_hamlet: [
    { agent_id: 'bamboo_host', yard_bounds: { min: [2, 4], max: [20, 22] }, skill: 'build_bamboo_pavilion', params: { origin: [6, 0, 8] } },
    { agent_id: 'otter_keeper', yard_bounds: { min: [24, 4], max: [42, 22] }, skill: 'build_otter_dock', params: { origin: [28, 0, 8] } },
    { agent_id: 'warren_tender', yard_bounds: { min: [44, 4], max: [61, 22] }, skill: 'build_bunny_warren', params: { origin: [48, 0, 8] } },
    { agent_id: 'cat_barista', yard_bounds: { min: [2, 24], max: [20, 40] }, skill: 'build_cat_cafe', params: { origin: [6, 0, 28] } },
  ],
};

export class CoopCoordinator {
  constructor(runtime) {
    this.runtime = runtime;
    this.agents = new Map();
  }

  registerAgent({ agentId, yardBounds, ratePerSec = 4, burst = 8 } = {}) {
    if (!agentId || typeof agentId !== 'string') {
      throw new Error('agentId is required');
    }
    if (!yardBounds || !Array.isArray(yardBounds.min) || !Array.isArray(yardBounds.max)) {
      throw new Error('yardBounds { min: [x0, z0], max: [x1, z1] } is required');
    }
    const [minX, minZ] = yardBounds.min.map(Math.trunc);
    const [maxX, maxZ] = yardBounds.max.map(Math.trunc);
    const rec = {
      agentId,
      yardBounds: { min: [minX, minZ], max: [maxX, maxZ] },
      rateLimiter: new TokenBucket(ratePerSec, burst),
      historyBackupIds: [],
    };
    this.agents.set(agentId, rec);
    return rec;
  }

  listAgents() {
    return [...this.agents.values()].map((a) => ({
      agentId: a.agentId,
      yardBounds: a.yardBounds,
      opsCount: a.historyBackupIds.length,
    }));
  }

  executeAgentSkill(agentId, skillName, params = {}, opts = {}) {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return { ok: false, code: 'COOP-AGENT-UNKNOWN', error: `Agent '${agentId}' is not registered` };
    }

    const compiled = this.runtime.skills.executeSkill(skillName, params);
    const [minX, minZ] = agent.yardBounds.min;
    const [maxX, maxZ] = agent.yardBounds.max;

    const violations = [];
    for (const b of compiled.blocks || []) {
      if (b.x < minX || b.x > maxX || b.z < minZ || b.z > maxZ) {
        violations.push([b.x, b.y, b.z]);
      }
    }

    if (violations.length > 0) {
      const findings = [
        {
          severity: 'error',
          code: 'COOP-R2-YARD-VIOLATION',
          detail: `Agent '${agentId}' attempted ${violations.length} block(s) outside assigned yard [${minX}..${maxX}, ${minZ}..${maxZ}] (first at ${JSON.stringify(violations[0])})`,
          location: violations[0],
        },
      ];
      this.runtime.traces.exportTrace({
        mode: 'world_builder',
        model_id: opts.modelId || `coop/${agentId}`,
        user_prompt: opts.userPrompt || `${agentId}:${skillName}`,
        world_context: { agent_id: agentId, yard_bounds: agent.yardBounds },
        actions: [{ agent_id: agentId, skill: skillName, params }],
        backup_verified: false,
        doubt_kit_verdict: 'BLOCK',
        doubt_kit_score: 0,
        findings,
        rollback_tested: false,
      });
      return {
        ok: false,
        code: 'COOP-R2-YARD-VIOLATION',
        verdict: 'BLOCK',
        findings,
      };
    }

    const res = this.runtime.executeSkill(skillName, params, {
      blueprintId: opts.blueprintId || `bp_${agentId}_${Date.now()}`,
      userPrompt: opts.userPrompt || `${agentId}:${skillName}`,
      modelId: opts.modelId || `coop/${agentId}`,
    });

    if (res.ok && res.backup_id) {
      agent.historyBackupIds.push(res.backup_id);
    }
    return { ...res, agent_id: agentId };
  }

  undoAgent(agentId) {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return { ok: false, code: 'COOP-AGENT-UNKNOWN', error: `Agent '${agentId}' is not registered` };
    }
    const targetId = agent.historyBackupIds.pop() || 'latest';
    const rb = this.runtime.rollback(targetId);
    return { ...rb, agent_id: agentId };
  }

  composeVillage({ theme = 'cozy_meadow', plots = null } = {}) {
    const chosenPlots = Array.isArray(plots) && plots.length > 0 ? plots : VILLAGE_THEMES[theme];
    if (!Array.isArray(chosenPlots) || chosenPlots.length === 0) {
      return {
        ok: false,
        code: 'COOP-UNKNOWN-THEME',
        error: `Unknown village theme '${theme}'. Available: ${Object.keys(VILLAGE_THEMES).join(', ')}`,
      };
    }

    const preBackup = this.runtime.backups.createBackup(this.runtime.world, {
      reason: 'pre_village',
      opId: `village_${theme}_${Date.now()}`,
    });

    const results = [];
    let totalBlocks = 0;
    for (let i = 0; i < chosenPlots.length; i++) {
      const plot = chosenPlots[i];
      try {
        this.registerAgent({
          agentId: plot.agent_id,
          yardBounds: plot.yard_bounds,
        });
      } catch (err) {
        this.runtime.rollback(preBackup.id);
        return { ok: false, code: 'COOP-PLOT-INVALID', error: err.message, rolled_back_to: preBackup.id };
      }

      const res = this.executeAgentSkill(plot.agent_id, plot.skill, plot.params || {}, {
        blueprintId: `bp_village_${plot.agent_id}_${Date.now()}_${i}`,
        userPrompt: `compose_village:${theme}:${plot.skill}`,
        modelId: `coop/village_${theme}`,
      });
      if (!res.ok) {
        this.runtime.rollback(preBackup.id);
        return {
          ok: false,
          theme,
          failed_agent: plot.agent_id,
          failed_skill: plot.skill,
          error: res.error || res.code || 'Village plot execution failed',
          findings: res.findings || [],
          rolled_back_to: preBackup.id,
          zobrist_hash: this.runtime.world.zobristHex(),
        };
      }
      const changed = Number(res.blocks_changed ?? res.blocks_placed ?? 0);
      totalBlocks += changed;
      results.push({
        agent_id: plot.agent_id,
        skill: plot.skill,
        blueprint_id: res.blueprint_id,
        blocks_changed: changed,
      });
    }

    return {
      ok: true,
      theme,
      pre_village_backup_id: preBackup.id,
      plots_built: results.length,
      total_blocks: totalBlocks,
      world_block_count: this.runtime.world.blockCount(),
      zobrist_hash: this.runtime.world.zobristHex(),
      results,
    };
  }
}
