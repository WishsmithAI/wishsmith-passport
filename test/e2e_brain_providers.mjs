#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Live Mock-HTTP Provider & Voyager Critic Self-Repair E2E Test
 * Verifies:
 *   1. Ollama mode + Voyager 1-turn Critic Self-Repair (DK-R7-PLAYER-COLUMN -> PASS)
 *   2. Ollama race strategy sanitization (aggression clamp + valid enum checks)
 *   3. OpenAI-compatible runtime env adapter (PASSPORT_LLM_API_KEY / BASE_URL)
 *   4. Claude CLI automatic circuit breaker on 403/rate-limit warnings
 *   5. Graceful zero-crash offline local fallback when providers are unreachable
 */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrainAdapter } from '../src/brain/brain_adapter.mjs';
import { PassportRuntime } from '../src/protocol/passport_runtime.mjs';

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'passport-provider-e2e-'));
  let ollamaCalls = 0;
  let openaiCalls = 0;

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    const replyJson = (obj) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    if (req.url === '/api/chat') {
      ollamaCalls++;
      assert.equal(body.think, false, 'Expected think:false in Ollama /api/chat payload for Qwen3.5');
      const sys = body.messages?.[0]?.content || '';
      if (sys.includes('apex_hug')) {
        return replyJson({
          message: {
            content: JSON.stringify({
              line: 'apex_hug',
              aggression: 9.5,
              drift_style: 'early',
              boost_now: 1,
              banter: 'Mock Ollama hugging the inside apex cleanly!',
            }),
          },
        });
      }
      const userPayload = JSON.parse(body.messages?.[1]?.content || '{}');
      const findings = userPayload?.worldContext?.doubt_kit_findings;
      if (Array.isArray(findings) && findings.some((f) => f.code === 'DK-R7-PLAYER-COLUMN')) {
        return replyJson({
          message: {
            content: JSON.stringify({
              action: 'execute_skill',
              skill: 'build_cottage',
              params: { origin: [10, 0, 10] },
            }),
          },
        });
      }
      // First attempt deliberately overlaps player column at [32, 0, 44]
      return replyJson({
        message: {
          content: JSON.stringify({
            action: 'execute_skill',
            skill: 'build_cottage',
            params: { origin: [30, 0, 42] },
          }),
        },
      });
    }

    if (req.url === '/v1/chat/completions') {
      openaiCalls++;
      const sys = body.messages?.[0]?.content || '';
      const content = sys.includes('apex_hug')
        ? JSON.stringify({
            line: 'inside',
            aggression: 0.91,
            drift_style: 'tight',
            boost_now: true,
            banter: 'OpenAI-compat dive inside!',
          })
        : JSON.stringify({
            action: 'execute_skill',
            skill: 'build_bakery',
            params: { origin: [12, 0, 12] },
          });
      return replyJson({ choices: [{ message: { content } }] });
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const origKey = process.env.PASSPORT_LLM_API_KEY;
  const origBase = process.env.PASSPORT_LLM_BASE_URL;
  const origModel = process.env.PASSPORT_LLM_MODEL;

  try {
    // 1. Ollama + Voyager 1-Turn Critic Self-Repair
    const rt = new PassportRuntime({ baseDir: join(workDir, 'ollama_rt'), brainMode: 'ollama' });
    rt.brain.ollamaUrl = `http://127.0.0.1:${port}`;
    rt.brain.ollamaModel = 'Wishsmith-GameCoder-7B';

    const repaired = await rt.handlePrompt('Build a cozy cottage near me', {
      playerPos: [32, 0, 44],
      lookDir: [0, 0, -1],
    });
    assert.equal(repaired.ok, true, `Expected repaired build ok, got ${JSON.stringify(repaired)}`);
    assert.equal(repaired.critic_repaired, true, 'Expected Voyager Critic self-repair flag');
    assert.ok(repaired.repaired_from_findings.includes('DK-R7-PLAYER-COLUMN'));
    assert.equal(ollamaCalls, 2);
    console.log('PROVIDER_PASS [1/5]: Ollama Voyager Critic self-repair (DK-R7-PLAYER-COLUMN -> PASS)');

    // 2. Ollama Race Strategy + Sanitizer Clamping
    const raceStrat = await rt.brain.planRaceStrategy({ lap: 1, rank: 2, gap_m: 4.5, next_curve: 0.4 });
    assert.equal(raceStrat.line, 'apex_hug');
    assert.equal(raceStrat.aggression, 1.0, 'Aggression must clamp to <= 1.0');
    assert.equal(raceStrat.boost_now, true);
    assert.equal(raceStrat.model_id, 'ollama/Wishsmith-GameCoder-7B');
    console.log('PROVIDER_PASS [2/5]: Ollama race strategy + sanitizer clamping verified');

    // 3. OpenAI-Compatible Runtime Adapter (build + race)
    process.env.PASSPORT_LLM_API_KEY = 'ephemeral-test-token';
    process.env.PASSPORT_LLM_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.PASSPORT_LLM_MODEL = 'gpt-4o-mini-test';

    const rtOai = new PassportRuntime({ baseDir: join(workDir, 'oai_rt'), brainMode: 'openai' });
    const oaiBuild = await rtOai.handlePrompt('Build a bakery in town');
    assert.equal(oaiBuild.ok, true);
    assert.equal(oaiBuild.skill, 'build_bakery');
    const oaiRace = await rtOai.brain.planRaceStrategy({ rank: 3, gap_m: 8.0 });
    assert.equal(oaiRace.line, 'inside');
    assert.equal(oaiRace.model_id, 'openai/gpt-4o-mini-test');
    assert.equal(openaiCalls, 2);
    console.log('PROVIDER_PASS [3/5]: OpenAI-compatible runtime build & race adapter verified');

    // 4. Claude CLI Circuit Breaker on 403/Rate-Limit
    const claudeStub = join(workDir, 'fake_claude.mjs');
    writeFileSync(claudeStub, 'console.error("Error 403: rate_limit exceeded"); process.exit(1);\n', 'utf8');
    const claudeBrain = new BrainAdapter({ mode: 'claude', claudeBin: claudeStub, claudeModel: 'opus' });
    const fallback1 = await claudeBrain.planBuildIntent('Build a windmill 10 blocks ahead', {}, [{ name: 'build_windmill' }]);
    assert.equal(fallback1.skill, 'build_windmill');
    assert.ok(claudeBrain.claudeDisabledReason, 'Circuit breaker should trip on 403/rate_limit');
    const fallback2 = await claudeBrain.planBuildIntent('Build a bakery 10 blocks ahead', {}, [{ name: 'build_bakery' }]);
    assert.equal(fallback2.skill, 'build_bakery');
    console.log('PROVIDER_PASS [4/5]: Claude CLI circuit breaker trips safely & falls back');

    // 5. Graceful Offline Fallback on Closed Port
    delete process.env.PASSPORT_LLM_API_KEY;
    delete process.env.PASSPORT_LLM_BASE_URL;
    const closedBrain = new BrainAdapter({ mode: 'ollama', ollamaUrl: 'http://127.0.0.1:9' });
    const localPlan = await closedBrain.planBuildIntent('Build a castle keep 10 blocks ahead', {}, [{ name: 'build_castle_keep' }]);
    assert.equal(localPlan.skill, 'build_castle_keep');
    const localRace = await closedBrain.planRaceStrategy({ rank: 1, next_curve: 0.05 });
    assert.equal(localRace.line, 'center');
    console.log('PROVIDER_PASS [5/5]: Offline closed-port fallback returns clean local plans');
  } finally {
    if (origKey === undefined) delete process.env.PASSPORT_LLM_API_KEY;
    else process.env.PASSPORT_LLM_API_KEY = origKey;
    if (origBase === undefined) delete process.env.PASSPORT_LLM_BASE_URL;
    else process.env.PASSPORT_LLM_BASE_URL = origBase;
    if (origModel === undefined) delete process.env.PASSPORT_LLM_MODEL;
    else process.env.PASSPORT_LLM_MODEL = origModel;
    await new Promise((r) => server.close(r));
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
