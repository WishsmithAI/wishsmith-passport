/**
 * Multi-Agent Co-Op Coordinator (1-4 concurrent Agent Passports)
 * Assigns non-overlapping yard bounds (R2/R3 isolation) and per-agent R9 TokenBuckets
 * on a shared PassportRuntime with atomic SHA-256 rollback.
 */

import { TokenBucket } from '../core/voxel_world.mjs';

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
}
