/**
 * Layer 3: Brain-Agnostic Async Tactical & Creative Adapter
 * Supports:
 *   1. Local Ollama (qwen2.5-coder, llama3.1, Wishsmith-GameCoder)
 *   2. Claude Code CLI (-p --model ... --json-schema ...) with automatic ToS/403/rate-limit circuit breaker
 *   3. OpenAI-compatible HTTP endpoint (runtime env PASSPORT_LLM_API_KEY / PASSPORT_LLM_BASE_URL only)
 *   4. Deterministic Local Spatial Intent Planner (zero-latency offline fallback)
 */

import { spawnSync } from 'node:child_process';

const ANIMAL_PATTERNS = [
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?cows?\b/i, id: 'animal_cow' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?koalas?\b/i, id: 'animal_koala' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:rain\s*)?frogs?\b/i, id: 'animal_rain_frog' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?capybaras?\b/i, id: 'animal_capybara' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?sheep\b/i, id: 'animal_sheep' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?fox(?:es)?\b/i, id: 'animal_fox' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?owls?\b/i, id: 'animal_owl' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?chickens?\b/i, id: 'animal_chicken' },
];

const WORD_COUNTS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };

function parseCount(token) {
  if (!token) return 1;
  const low = String(token).toLowerCase();
  if (WORD_COUNTS[low] !== undefined) return WORD_COUNTS[low];
  const n = Number.parseInt(low, 10);
  return Number.isFinite(n) ? Math.max(1, Math.min(6, n)) : 1;
}

function vectorToCardinalFacing(dx, dz) {
  if (Math.abs(dz) >= Math.abs(dx)) {
    return dz >= 0 ? 'south' : 'north';
  }
  return dx >= 0 ? 'east' : 'west';
}

function parseAnimalList(text) {
  const out = [];
  for (const pat of ANIMAL_PATTERNS) {
    const m = pat.rx.exec(text);
    if (m) {
      const count = parseCount(m[1]);
      for (let i = 0; i < count; i++) out.push(pat.id);
    }
  }
  return out;
}

export function planSpatialIntentLocal(promptText, worldContext = {}) {
  const text = String(promptText || '').trim();
  const low = text.toLowerCase();
  const playerPos = worldContext.player_pos || [32, 0, 44];
  const lookDir = worldContext.look_dir || [0, 0, -1];
  const blueprints = Array.isArray(worldContext.blueprints) ? worldContext.blueprints : [];
  const lastBp = blueprints.length > 0 ? blueprints[blueprints.length - 1] : null;

  if (/^(undo|rollback|revert|restore)\b/i.test(low)) {
    return { action: 'rollback', model_id: 'local/spatial-planner-v0.1' };
  }

  // Detect live follow-up edit on existing blueprint
  const isPatchCue =
    lastBp &&
    /\b(roof|taller|balcony|porch|add|make\s+the|expand|facing\s+me|change|update|modify)\b/i.test(low) &&
    !/\b(build\s+me\s+a|new\s+mansion|build\s+a\s+\d*-?\s*story)\b/i.test(low);

  if (isPatchCue) {
    const patch = {};
    if (/\b(taller\s+roof|roof\s+taller|higher\s+roof|steeper\s+roof|raise\s+the\s+roof)\b/i.test(low) || (low.includes('roof') && low.includes('taller'))) {
      patch.taller_roof = true;
      patch.roof_pitch_delta = 1;
    }
    if (/\bbalcony\b/i.test(low)) {
      patch.balcony = true;
      if (/\bfacing\s+me\b/i.test(low) && lastBp.bounds) {
        const cx = (lastBp.bounds.min[0] + lastBp.bounds.max[0]) / 2;
        const cz = (lastBp.bounds.min[2] + lastBp.bounds.max[2]) / 2;
        patch.balcony_side = vectorToCardinalFacing(playerPos[0] - cx, playerPos[2] - cz);
      } else {
        patch.balcony_side = 'south';
      }
    }
    // Check animals requested by porch vs yard
    const porchIdx = low.indexOf('porch');
    if (porchIdx >= 0) {
      const porchClause = low.slice(Math.max(0, porchIdx - 40), porchIdx + 25);
      const porchAnimals = parseAnimalList(porchClause);
      if (porchAnimals.length > 0) {
        patch.add_porch_animals = porchAnimals;
      }
    }
    const allAnimals = parseAnimalList(low);
    const nonPorchAnimals = patch.add_porch_animals
      ? allAnimals.filter((a) => !patch.add_porch_animals.includes(a))
      : allAnimals;
    if (nonPorchAnimals.length > 0) {
      patch.add_animals = nonPorchAnimals;
    }

    return {
      action: 'patch_blueprint',
      blueprint_id: lastBp.id,
      patch,
      model_id: 'local/spatial-planner-v0.1',
    };
  }

  // Community skill requests (20 total Voyager skills)
  for (const [rx, skill] of [
    [/\bwindmill\b/i, 'build_windmill'],
    [/\btree\s*house\b/i, 'build_treehouse'],
    [/\bbridge\b/i, 'build_bridge'],
    [/\bgazebo\b/i, 'build_garden_gazebo'],
    [/\bbarn\b/i, 'build_barn'],
    [/\blighthouse\b/i, 'build_lighthouse'],
    [/\bwatchtower\b/i, 'build_watchtower'],
    [/\bcottage\b/i, 'build_cottage'],
    [/\b(?:castle|keep)\b/i, 'build_castle_keep'],
    [/\bgreenhouse\b/i, 'build_greenhouse'],
    [/\bbakery\b/i, 'build_bakery'],
    [/\b(?:water\s*)?well\b/i, 'build_water_well'],
    [/\b(?:pier|dock)\b/i, 'build_pier_dock'],
  ]) {
    if (rx.test(low)) {
      const distMatch = /(\d+)\s*(?:blocks?|meters?|m)\b/i.exec(low);
      const dist = distMatch ? Math.max(4, Math.min(24, Number.parseInt(distMatch[1], 10))) : 10;
      const tx = Math.round(playerPos[0] + lookDir[0] * dist) - 3;
      const tz = Math.round(playerPos[2] + lookDir[2] * dist) - 5;
      return {
        action: 'execute_skill',
        skill,
        params: { origin: [Math.max(2, tx), 0, Math.max(2, tz)] },
        model_id: 'local/spatial-planner-v0.2',
      };
    }
  }

  // Mansion / house / cottage skill request
  const distMatch = /(\d+)\s*(?:blocks?|meters?|m)\b/i.exec(low);
  const dist = distMatch ? Math.max(4, Math.min(24, Number.parseInt(distMatch[1], 10))) : 10;
  const storiesMatch = /(\d+)\s*-?\s*stor(?:y|ies)\b/i.exec(low);
  const stories = storiesMatch ? Math.max(1, Math.min(3, Number.parseInt(storiesMatch[1], 10))) : 2;
  const style = /\bstone\b/i.test(low) ? 'stone' : 'wooden';
  const porch = /\bporch\b/i.test(low) || !/\bno\s+porch\b/i.test(low);
  const balcony = /\bbalcony\b/i.test(low);
  const yard = /\b(yard|fence|fenced|pasture|paddock)\b/i.test(low);
  const animals = parseAnimalList(low);

  const width = 10;
  const depth = 8;
  const targetX = Math.round(playerPos[0] + lookDir[0] * dist);
  const targetZ = Math.round(playerPos[2] + lookDir[2] * dist);

  // Place mansion so its front porch/facade sits around target point facing the player
  const facing = vectorToCardinalFacing(-lookDir[0], -lookDir[2]);
  let ox = targetX - Math.floor(width / 2);
  let oz = targetZ - depth;
  if (facing === 'north') {
    oz = targetZ + 1;
  } else if (facing === 'west') {
    ox = targetX + 1;
    oz = targetZ - Math.floor(depth / 2);
  } else if (facing === 'east') {
    ox = targetX - width;
    oz = targetZ - Math.floor(depth / 2);
  }

  ox = Math.max(2, Math.min(40, ox));
  oz = Math.max(2, Math.min(48, oz));

  return {
    action: 'execute_skill',
    skill: 'build_mansion',
    params: {
      origin: [ox, 0, oz],
      stories,
      width,
      depth,
      style,
      porch,
      balcony,
      balcony_side: facing,
      yard,
      animals,
      facing,
    },
    model_id: 'local/spatial-planner-v0.1',
  };
}

export class BrainAdapter {
  constructor({
    mode = process.env.PASSPORT_BRAIN || 'auto',
    ollamaUrl = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434',
    ollamaModel = process.env.PASSPORT_OLLAMA_MODEL || 'qwen2.5-coder:7b',
    claudeBin = process.env.PASSPORT_CLAUDE_BIN || 'claude',
    claudeModel = process.env.PASSPORT_CLAUDE_MODEL || 'opus',
  } = {}) {
    this.mode = mode;
    this.ollamaUrl = ollamaUrl;
    this.ollamaModel = ollamaModel;
    this.claudeBin = claudeBin;
    this.claudeModel = claudeModel;
    this.claudeDisabledReason = null;
  }

  async planBuildIntent(promptText, worldContext = {}, skills = []) {
    const requestedMode = this.mode;

    if (requestedMode === 'ollama') {
      const res = await this._tryOllama(promptText, worldContext, skills);
      if (res) return res;
    } else if (requestedMode === 'claude') {
      const res = this._tryClaudeCli(promptText, worldContext, skills);
      if (res) return res;
    } else if (requestedMode === 'openai') {
      const res = await this._tryOpenAiCompat(promptText, worldContext, skills);
      if (res) return res;
    }

    return planSpatialIntentLocal(promptText, worldContext);
  }

  async _tryOllama(promptText, worldContext, skills) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const sys = `You are Wishsmith Agent Passport Layer 3 Brain. Return strictly JSON with {"action":"execute_skill"|"patch_blueprint"|"rollback","skill":string,"blueprint_id":string,"params":object,"patch":object}. Available skills: ${skills.map((s) => s.name).join(', ')}.`;
      const resp = await fetch(`${this.ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.ollamaModel,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: JSON.stringify({ prompt: promptText, worldContext }) },
          ],
        }),
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      const content = data?.message?.content;
      if (!content) return null;
      const parsed = JSON.parse(content);
      if (parsed && parsed.action) {
        return { ...parsed, model_id: `ollama/${this.ollamaModel}` };
      }
      return null;
    } catch {
      return null;
    }
  }

  _tryClaudeCli(promptText, worldContext, skills) {
    if (this.claudeDisabledReason) return null;
    try {
      const schema = JSON.stringify({
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['execute_skill', 'patch_blueprint', 'rollback'] },
          skill: { type: 'string' },
          blueprint_id: { type: 'string' },
          params: { type: 'object' },
          patch: { type: 'object' },
        },
        required: ['action'],
      });
      const prompt = `Convert player request into Wishsmith Passport skill JSON. Skills: ${skills.map((s) => s.name).join(', ')}. Context: ${JSON.stringify(worldContext)}. Request: ${promptText}`;
      const res = spawnSync(
        this.claudeBin,
        ['-p', prompt, '--model', this.claudeModel, '--effort', 'high', '--output-format', 'json', '--json-schema', schema],
        { encoding: 'utf8', timeout: 25000 }
      );
      const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
      if (/\b(403|rate[_ -]?limit|terms of service|tos|unauthorized|quota)\b/i.test(combined)) {
        this.claudeDisabledReason = 'Circuit breaker tripped on CLI warning';
        return null;
      }
      if (res.status !== 0 || !res.stdout) return null;
      const parsed = JSON.parse(res.stdout.trim());
      const structured = parsed.structured_output || parsed.result || parsed;
      if (structured && structured.action) {
        return { ...structured, model_id: `claude/${this.claudeModel}` };
      }
      return null;
    } catch {
      return null;
    }
  }

  async _tryOpenAiCompat(promptText, worldContext, skills) {
    const apiKey = process.env.PASSPORT_LLM_API_KEY;
    const baseUrl = process.env.PASSPORT_LLM_BASE_URL;
    if (!apiKey || !baseUrl) return null;
    try {
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.PASSPORT_LLM_MODEL || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `Return JSON skill call for Wishsmith Passport. Skills: ${skills.map((s) => s.name).join(', ')}.`,
            },
            { role: 'user', content: JSON.stringify({ prompt: promptText, worldContext }) },
          ],
        }),
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) return null;
      const parsed = JSON.parse(text);
      return parsed?.action ? { ...parsed, model_id: `openai/${process.env.PASSPORT_LLM_MODEL || 'compat'}` } : null;
    } catch {
      return null;
    }
  }

  async planRaceStrategy(telemetry = {}) {
    if (this.mode === 'ollama') {
      const res = await this._tryOllamaRace(telemetry);
      if (res) return res;
    }
    return planRaceStrategyLocal(telemetry);
  }

  async _tryOllamaRace(telemetry) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1200);
      const resp = await fetch(`${this.ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.ollamaModel,
          stream: false,
          format: 'json',
          messages: [
            {
              role: 'system',
              content:
                'Return strictly JSON: {"line":"inside"|"apex_hug"|"center"|"outside","aggression":0.2..1.0,"drift_style":"early"|"late"|"smooth"|"tight","boost_now":boolean,"banter":string}.',
            },
            { role: 'user', content: JSON.stringify(telemetry) },
          ],
        }),
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      const parsed = JSON.parse(data?.message?.content || '{}');
      if (parsed && parsed.line) {
        return { ...parsed, model_id: `ollama/${this.ollamaModel}` };
      }
      return null;
    } catch {
      return null;
    }
  }
}

export function planRaceStrategyLocal(telemetry = {}) {
  const rank = Number(telemetry.rank ?? 2);
  const gapM = Number(telemetry.gap_m ?? 0);
  const nextCurve = Number(telemetry.next_curve ?? 0);
  const boostCharge = Number(telemetry.boost_charge ?? 0.5);
  const curveMag = Math.abs(nextCurve);

  if (curveMag >= 0.25) {
    return {
      line: 'apex_hug',
      aggression: rank > 1 ? 0.88 : 0.72,
      drift_style: curveMag > 0.38 ? 'early' : 'tight',
      boost_now: false,
      banter: nextCurve > 0 ? 'Clipping the inside apex!' : 'Power-sliding through the chicane!',
      model_id: 'local/tactical-racer-v0.2',
    };
  }
  if (rank > 1 && gapM >= 3.0) {
    return {
      line: 'inside',
      aggression: 0.94,
      drift_style: 'smooth',
      boost_now: boostCharge >= 0.35,
      banter: boostCharge >= 0.35 ? 'Nitro boost engaged — closing the gap!' : 'Drafting inside for the pass!',
      model_id: 'local/tactical-racer-v0.2',
    };
  }
  if (rank === 1) {
    return {
      line: 'center',
      aggression: 0.62,
      drift_style: 'smooth',
      boost_now: boostCharge >= 0.78 && curveMag < 0.14,
      banter: 'Holding clean defensive line in P1!',
      model_id: 'local/tactical-racer-v0.2',
    };
  }
  return {
    line: 'outside',
    aggression: 0.80,
    drift_style: 'late',
    boost_now: boostCharge >= 0.55 && curveMag < 0.15,
    banter: 'Carrying exit speed down the straight!',
    model_id: 'local/tactical-racer-v0.2',
  };
}
