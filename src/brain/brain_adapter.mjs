// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 3: Brain-Agnostic Async Tactical & Creative Adapter
 * Supports:
 *   1. Local Ollama (Wishsmith-GameCoder-4B-v0.4 / 7B / 14B, Qwen3-4B, qwen2.5-coder:7b, llama3.1)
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
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?horses?\b/i, id: 'animal_horse' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?llamas?\b/i, id: 'animal_llama' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?pigs?\b/i, id: 'animal_pig' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?pugs?\b/i, id: 'animal_pug' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?zebras?\b/i, id: 'animal_zebra' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?axolotls?\b/i, id: 'animal_axolotl' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?red\s*pandas?\b/i, id: 'animal_red_panda' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?waddling\s+penguins?\b/i, id: 'anim_penguin_waddle' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?penguins?\b/i, id: 'animal_penguin' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?bees?\b/i, id: 'animal_bee' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?deer\b/i, id: 'animal_deer' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:baby\s*)?dragons?\b/i, id: 'animal_dragon_baby' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:earth)?worms?\b/i, id: 'animal_earthworm' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?octopus(?:es)?\b/i, id: 'animal_octopus' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?spiders?\b/i, id: 'animal_spider' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?otters?\b/i, id: 'animal_otter' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?hedgehogs?\b/i, id: 'animal_hedgehog' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:bunn(?:y|ies)|rabbits?)\b/i, id: 'animal_bunny' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?corgis?\b/i, id: 'animal_corgi' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:calico\s*)?cats?\b/i, id: 'animal_cat_calico' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:giant\s+pandas?|(?<!red\s+)pandas?)\b/i, id: 'animal_panda_giant' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?turtles?\b/i, id: 'animal_turtle' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?flamingos?\b/i, id: 'animal_flamingo' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:ducklings?|ducks?)\b/i, id: 'animal_duckling' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?sloths?\b/i, id: 'animal_sloth' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?squirrels?\b/i, id: 'animal_squirrel' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?ladybugs?\b/i, id: 'animal_ladybug' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?butterfl(?:y|ies)\b/i, id: 'animal_butterfly' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?dolphins?\b/i, id: 'animal_dolphin' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:baby\s*)?whales?\b/i, id: 'animal_whale_baby' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:baby\s*)?unicorns?\b/i, id: 'animal_unicorn_baby' },
  { rx: /\b(?:(\d+|a|an|one|two|three|four)\s+)?(?:baby\s*)?t-?rex(?:es)?\b/i, id: 'anim_baby_trex' },
];

const PROP_PATTERNS = [
  { rx: /\blanterns?\b/i, id: 'prop_lantern' },
  { rx: /\boak\s*trees?\b|\btrees?\b/i, id: 'prop_oak_tree' },
  { rx: /\bgolf\s*windmills?\b/i, id: 'prop_golf_windmill' },
  { rx: /\bcozy\s*mansions?\b/i, id: 'prop_cozy_mansion' },
  { rx: /\bkart\s*racers?\b|\bkarts?\b/i, id: 'vehicle_kart_racer' },
  { rx: /\bcozy\s*treehouses?\b/i, id: 'prop_treehouse_cozy' },
  { rx: /\bcoastal\s*lighthouses?\b/i, id: 'prop_lighthouse_coastal' },
  { rx: /\bpirate\s*ships?\b/i, id: 'prop_pirate_ship' },
  { rx: /\bhot\s*air\s*balloons?\b/i, id: 'prop_hot_air_balloon' },
  { rx: /\banimated\s+knights?\b/i, id: 'anim_hero_knight' },
  { rx: /\b(?:cozy\s+)?knights?\b/i, id: 'human_knight_cozy' },
  { rx: /\bwizard\s+sages?\b|\bwizards?(?!\s+towers?)\b/i, id: 'human_wizard_sage' },
  { rx: /\bastronaut(?:\s+kids?)?\b/i, id: 'human_astronaut_kid' },
  { rx: /\bpirate\s+captains?\b/i, id: 'human_pirate_captain' },
  { rx: /\bbouncy\s+mushrooms?\b/i, id: 'plat_bouncy_mushroom' },
  { rx: /\btroph(?:y|ies)(?:\s+cups?)?\b/i, id: 'party_trophy_cup' },
  { rx: /\b(?:race\s+)?boost\s+pads?\b/i, id: 'race_boost_pad' },
];

function parseFirstProp(text) {
  for (const pat of PROP_PATTERNS) {
    if (pat.rx.test(text)) return pat.id;
  }
  return null;
}

const VALID_BUILD_ACTIONS = new Set(['execute_skill', 'patch_blueprint', 'rollback', 'compose_village', 'multi_step']);
const VALID_VILLAGE_THEMES = new Set(['cozy_meadow', 'medieval_keep', 'harbor_town', 'enchanted_sanctuary', 'wildwood_frontier', 'storybook_hamlet']);
const VALID_RACE_LINES = new Set(['inside', 'apex_hug', 'center', 'outside']);
const VALID_DRIFT_STYLES = new Set(['early', 'late', 'smooth', 'tight']);

/**
 * TR-01 Locked Default LLM Request Config:
 *   - think: false (prevents Qwen3/3.5 hidden thinking latency & token bloat)
 *   - useGbnf: false (prevents recursive-GBNF 98.9% -> 45.7% structured output collapse)
 *   - response_format: { type: "json_object" } (clean JSON mode without recursive GBNF grammar)
 */
export const DEFAULT_LLM_REQUEST_CONFIG = Object.freeze({
  think: false,
  useGbnf: false,
  response_format: Object.freeze({ type: 'json_object' }),
});

export function buildLockedLlmRequestConfig(overrides = {}) {
  const allowUnsafe = Boolean(overrides?.allowUnsafeGbnfOrThink);
  return Object.freeze({
    think: allowUnsafe && typeof overrides?.think === 'boolean' ? overrides.think : false,
    useGbnf: allowUnsafe && typeof overrides?.useGbnf === 'boolean' ? overrides.useGbnf : false,
    response_format:
      allowUnsafe && overrides?.response_format && typeof overrides.response_format === 'object'
        ? { ...overrides.response_format }
        : { type: 'json_object' },
  });
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isLocalhostUrl(urlStr) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(String(urlStr || '').trim());
}

/**
 * Validates and normalizes external Layer 3 build/patch/rollback JSON intents.
 * Returns null when malformed or when an unknown skill is proposed.
 */
export function sanitizeBuildIntent(raw, validSkillNames = []) {
  if (!isPlainObject(raw)) return null;
  const action = String(raw.action || '').trim();
  if (!VALID_BUILD_ACTIONS.has(action)) return null;

  if (action === 'execute_skill') {
    const skill = String(raw.skill || '').trim();
    if (!skill) return null;
    if (Array.isArray(validSkillNames) && validSkillNames.length > 0 && !validSkillNames.includes(skill)) {
      return null;
    }
    if (raw.params !== undefined && !isPlainObject(raw.params)) return null;
    return {
      action,
      skill,
      params: raw.params ? { ...raw.params } : {},
    };
  }

  if (action === 'patch_blueprint') {
    if (raw.patch !== undefined && !isPlainObject(raw.patch)) return null;
    return {
      action,
      ...(raw.blueprint_id ? { blueprint_id: String(raw.blueprint_id) } : {}),
      patch: raw.patch ? { ...raw.patch } : {},
    };
  }

  if (action === 'compose_village') {
    const rawTheme = String(raw.theme || 'cozy_meadow').trim();
    const theme = VALID_VILLAGE_THEMES.has(rawTheme) ? rawTheme : 'cozy_meadow';
    return { action, theme };
  }

  if (action === 'multi_step') {
    if (!Array.isArray(raw.steps) || raw.steps.length === 0 || raw.steps.length > 6) return null;
    const steps = [];
    for (const st of raw.steps) {
      const cleanStep = sanitizeBuildIntent(st, validSkillNames);
      if (!cleanStep || cleanStep.action === 'multi_step' || cleanStep.action === 'rollback') return null;
      steps.push(cleanStep);
    }
    return { action, steps };
  }

  return { action: 'rollback' };
}

/**
 * Validates and clamps external Layer 3 race coaching JSON decisions.
 */
export function sanitizeRaceStrategy(raw) {
  if (!isPlainObject(raw)) return null;
  const line = String(raw.line || '').trim();
  if (!VALID_RACE_LINES.has(line)) return null;
  const rawDrift = String(raw.drift_style || 'smooth').trim();
  const drift_style = VALID_DRIFT_STYLES.has(rawDrift) ? rawDrift : 'smooth';
  const rawAgg = Number(raw.aggression);
  const aggression = Number.isFinite(rawAgg) ? Math.max(0.2, Math.min(1.0, rawAgg)) : 0.75;
  const boost_now = Boolean(raw.boost_now);
  const banter = typeof raw.banter === 'string' ? raw.banter.trim().slice(0, 140) : '';
  return { line, aggression, drift_style, boost_now, banter };
}

/**
 * Validates and clamps external Layer 3 20-genre Arcade hook JSON decisions.
 */
export function sanitizeHookDecision(raw, allowedActions = []) {
  if (!isPlainObject(raw)) return null;
  const action = String(raw.action || '').trim();
  if (!action || !Array.isArray(allowedActions) || !allowedActions.includes(action)) return null;
  const callout = typeof raw.callout === 'string' ? raw.callout.trim().slice(0, 120) : '';
  return { action, ...(callout ? { callout } : {}) };
}

const WORD_COUNTS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };

function parseCount(token) {
  if (!token) return 1;
  const low = String(token).toLowerCase();
  if (WORD_COUNTS[low] !== undefined) return WORD_COUNTS[low];
  const n = Number.parseInt(low, 10);
  return Number.isFinite(n) ? Math.max(1, Math.min(6, n)) : 1;
}

export function resolveSpatialDirection(promptOrLow, lookDir = [0, 0, -1]) {
  const low = String(promptOrLow || '').toLowerCase();
  const cleanZero = (n) => (n === 0 ? 0 : n);
  const lx = cleanZero(Number(lookDir?.[0] ?? 0));
  const lz = cleanZero(Number(lookDir?.[2] ?? -1));
  if (/\bnorth\b/.test(low)) return [0, 0, -1];
  if (/\bsouth\b/.test(low)) return [0, 0, 1];
  if (/\beast\b/.test(low)) return [1, 0, 0];
  if (/\bwest\b/.test(low)) return [-1, 0, 0];
  if (/\bbehind\b/.test(low)) return [cleanZero(-lx), 0, cleanZero(-lz)];
  if (/\b(?:to\s+the|on\s+(?:my|the))\s+left\b/.test(low)) return [cleanZero(lz), 0, cleanZero(-lx)];
  if (/\b(?:to\s+the|on\s+(?:my|the))\s+right\b/.test(low)) return [cleanZero(-lz), 0, cleanZero(lx)];
  return [lx, 0, lz];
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

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function planSpatialIntentLocal(promptText, worldContext = {}, skills = [], _opts = {}) {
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

  // Compound multi-step prompts (e.g. "Build a cottage 10 blocks west and build a koi pond 10 blocks east")
  if (!_opts.noSplit) {
    const parts = text
      .split(/\s*(?:,\s*then\s+|;\s*|\band\s+(?:also\s+)?(?=(?:build|make|create|compose|spawn|place|summon|drop|put)\b)|\bthen\s+(?=(?:build|make|create|compose|spawn|place|summon|drop|put)\b))/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2 && parts.length <= 4) {
      const steps = parts.map((p) => planSpatialIntentLocal(p, worldContext, skills, { noSplit: true }));
      if (steps.every((st) => st && (st.action === 'execute_skill' || st.action === 'compose_village'))) {
        return {
          action: 'multi_step',
          steps,
          model_id: 'local/spatial-planner-v0.4',
        };
      }
    }
  }

  // Multi-building settlement / themed village composition cues
  if (
    /\b(?:compose|build|create|make)\b.*\b(?:village|settlement|town|hamlet)\b/i.test(low) ||
    /\b(?:cozy\s*meadow|medieval\s*keep\s*village|harbor\s*town|enchanted\s*sanctuary(?:\s*village)?|wildwood\s*frontier(?:\s*village)?|storybook\s*hamlet(?:\s*village)?)\b/i.test(low)
  ) {
    const theme = /\b(medieval|keep|fortress|castle|dungeon|wizard)\b/i.test(low)
      ? 'medieval_keep'
      : /\b(harbor|port|coastal|boat|lighthouse)\b/i.test(low)
      ? 'harbor_town'
      : /\b(sanctuary|enchanted|wildlife|creature|critter)\b/i.test(low)
      ? 'enchanted_sanctuary'
      : /\b(wildwood|frontier|woodland|grotto|reef)\b/i.test(low)
      ? 'wildwood_frontier'
      : /\b(storybook|hamlet|fable|panda|bunny|otter)\b/i.test(low)
      ? 'storybook_hamlet'
      : 'cozy_meadow';
    return {
      action: 'compose_village',
      theme,
      model_id: 'local/spatial-planner-v0.3',
    };
  }

  // Community skill requests (50 total Voyager skills)
  for (const [rx, skill] of [
    [/\bbamboo\s*pavilion\b/i, 'build_bamboo_pavilion'],
    [/\botter\s*dock\b/i, 'build_otter_dock'],
    [/\b(?:bunny|rabbit)\s*warren\b/i, 'build_bunny_warren'],
    [/\bcat\s*cafe\b/i, 'build_cat_cafe'],
    [/\bflamingo\s*lagoon\b/i, 'build_flamingo_lagoon'],
    [/\b(?:reef\s*cove|tidal\s*cove)\b/i, 'build_reef_cove'],
    [/\b(?:woodland\s*lodge|ranger\s*lodge)\b/i, 'build_woodland_lodge'],
    [/\bowl\s*(?:roost|tower)\b/i, 'build_owl_roost'],
    [/\b(?:spider|forest)\s*grotto\b/i, 'build_spider_grotto'],
    [/\b(?:compost|botanical)\s*garden\b/i, 'build_compost_garden'],
    [/\b(?:animal\s*)?sanctuary\b/i, 'build_animal_sanctuary'],
    [/\bdragon\s*roost\b/i, 'build_dragon_roost'],
    [/\bkoi\s*pond\b|\bgarden\s*pond\b/i, 'build_koi_pond'],
    [/\b(?:bee\s*hive|apiary)\b/i, 'build_beehive_apiary'],
    [/\b(?:ice\s*)?igloo\b/i, 'build_ice_igloo'],
    [/\b(?:stone\s+)?arch\s+bridge\b|\bstone\s+bridge\b/i, 'build_stone_arch_bridge'],
    [/\bdungeon\s*gate\b|\bfortress\s*gate\b/i, 'build_dungeon_gate'],
    [/\b(?:food\s*)?(?:cafe|bistro|coffee\s*shop|patisserie)\b/i, 'build_food_cafe'],
    [/\b(?:wizard|mage|arcane)\s*tower\b/i, 'build_wizard_tower'],
    [/\bboat\s*house\b/i, 'build_boat_house'],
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
    [/\btavern\b/i, 'build_tavern'],
    [/\bclock\s*tower\b/i, 'build_clocktower'],
    [/\bstable\b/i, 'build_stable'],
    [/\bpagoda\b/i, 'build_pagoda'],
    [/\bamphitheater\b/i, 'build_amphitheater'],
    [/\b(?:launch\s*pad|space\s*port)\b/i, 'build_space_launchpad'],
    [/\bobservatory\b/i, 'build_observatory'],
    [/\blibrary\b/i, 'build_library'],
    [/\bmarket(?:\s*stall)?\b/i, 'build_market_stall'],
    [/\b(?:fountain|plaza)\b/i, 'build_courtyard_fountain'],
  ]) {
    if (rx.test(low)) {
      const distMatch = /(\d+)\s*(?:blocks?|meters?|m)\b/i.exec(low);
      const dist = distMatch ? Math.max(4, Math.min(24, Number.parseInt(distMatch[1], 10))) : 10;
      const dir = resolveSpatialDirection(low, lookDir);
      let tx = Math.max(2, Math.min(44, Math.round(playerPos[0] + dir[0] * dist) - 3));
      let tz = Math.max(2, Math.min(46, Math.round(playerPos[2] + dir[2] * dist) - 5));
      if (tx <= playerPos[0] + 2 && tx + 13 >= playerPos[0] - 2 && tz <= playerPos[2] + 2 && tz + 9 >= playerPos[2] - 2) {
        tz = Math.max(2, playerPos[2] - 12);
      }
      return {
        action: 'execute_skill',
        skill,
        params: { origin: [tx, 0, tz] },
        model_id: 'local/spatial-planner-v0.2',
      };
    }
  }

  // Dynamic lookup for newly-learned community Voyager skills saved at runtime
  if (Array.isArray(skills) && skills.length > 0) {
    const dynamicSkills = skills
      .filter((s) => s && typeof s.name === 'string' && s.kind === 'community')
      .sort((a, b) => b.name.length - a.name.length);
    for (const s of dynamicSkills) {
      const human = s.name.replace(/^build_/, '').replace(/_/g, ' ');
      const dynRx = new RegExp(`\\b(?:${escapeRegExp(s.name)}|${escapeRegExp(human).replace(/\\ /g, '\\s+')})\\b`, 'i');
      if (dynRx.test(low)) {
        const distMatch = /(\d+)\s*(?:blocks?|meters?|m)\b/i.exec(low);
        const dist = distMatch ? Math.max(4, Math.min(24, Number.parseInt(distMatch[1], 10))) : 10;
        const dir = resolveSpatialDirection(low, lookDir);
        let tx = Math.max(2, Math.min(44, Math.round(playerPos[0] + dir[0] * dist) - 3));
        let tz = Math.max(2, Math.min(46, Math.round(playerPos[2] + dir[2] * dist) - 5));
        if (tx <= playerPos[0] + 2 && tx + 13 >= playerPos[0] - 2 && tz <= playerPos[2] + 2 && tz + 9 >= playerPos[2] - 2) {
          tz = Math.max(2, playerPos[2] - 12);
        }
        return {
          action: 'execute_skill',
          skill: s.name,
          params: { origin: [tx, 0, tz] },
          model_id: 'local/spatial-planner-v0.4',
        };
      }
    }
  }

  // Standalone Pantry / Forge asset spawning ("spawn a red panda 6 blocks east", "drop an oak tree 6 blocks west")
  if (
    /\b(spawn|place|summon|drop|put)\b/i.test(low) &&
    !/\b(mansion|house|home|villa|cabin|building|story|stories|porch|yard|fence|fenced|pasture|paddock)\b/i.test(low)
  ) {
    const matchedAssetId = parseAnimalList(low)[0] || parseFirstProp(low);
    if (matchedAssetId) {
      const distMatch = /(\d+)\s*(?:blocks?|meters?|m)\b/i.exec(low);
      const dist = distMatch ? Math.max(3, Math.min(20, Number.parseInt(distMatch[1], 10))) : 5;
      const dir = resolveSpatialDirection(low, lookDir);
      let sx = Math.max(2, Math.min(61, Math.round(playerPos[0] + dir[0] * dist)));
      let sz = Math.max(2, Math.min(61, Math.round(playerPos[2] + dir[2] * dist)));
      const inPlayerCol = Math.abs(sx - playerPos[0]) <= 2 && Math.abs(sz - playerPos[2]) <= 2;
      const onSpawnPad = Math.hypot(sx - 32, sz - 44) <= 2.5;
      if (inPlayerCol || onSpawnPad) {
        sz = Math.max(2, Math.round(playerPos[2] - 6));
        if (Math.hypot(sx - 32, sz - 44) <= 2.5) {
          sx = Math.min(61, sx + 4);
        }
      }
      return {
        action: 'execute_skill',
        skill: 'spawn_pantry_asset',
        params: { asset_id: matchedAssetId, pos: [sx, 0, sz], yaw: 0 },
        model_id: 'local/spatial-planner-v0.3',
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

  const dir = resolveSpatialDirection(low, lookDir);
  const width = 10;
  const depth = 8;
  const targetX = Math.round(playerPos[0] + dir[0] * dist);
  const targetZ = Math.round(playerPos[2] + dir[2] * dist);

  // Place mansion so its front porch/facade sits around target point facing the player
  const facing = vectorToCardinalFacing(-dir[0], -dir[2]);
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
  if (ox <= playerPos[0] + 2 && ox + width + 11 >= playerPos[0] - 2 && oz <= playerPos[2] + 2 && oz + depth + 2 >= playerPos[2] - 2) {
    oz = Math.max(2, playerPos[2] - depth - 4);
  }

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

export function parseLlmJson(rawText) {
  let txt = String(rawText || '').trim();
  if (!txt) return { ok: false, value: null };
  // Strip Qwen3/reasoning <think>...</think> blocks if present
  txt = txt.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(txt);
  if (fence && fence[1]) txt = fence[1].trim();
  try {
    const direct = JSON.parse(txt);
    if (direct && typeof direct === 'object') return { ok: true, value: direct };
  } catch {}
  const first = txt.indexOf('{');
  if (first !== -1) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = first; i < txt.length; i++) {
      const ch = txt[i];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            const sub = JSON.parse(txt.slice(first, i + 1));
            if (sub && typeof sub === 'object') return { ok: true, value: sub };
          } catch {}
          break;
        }
      }
    }
  }
  return { ok: false, value: null };
}

export class BrainAdapter {
  constructor({
    mode = process.env.PASSPORT_BRAIN || 'auto',
    model = null,
    endpoint = null,
    ollamaUrl = endpoint || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434',
    ollamaModel = model || process.env.PASSPORT_OLLAMA_MODEL || 'qwen2.5-coder:7b',
    claudeBin = process.env.PASSPORT_CLAUDE_BIN || 'claude',
    claudeModel = model || process.env.PASSPORT_CLAUDE_MODEL || 'opus',
    openaiBaseUrl = endpoint || process.env.PASSPORT_LLM_BASE_URL || null,
    openaiModel = model || process.env.PASSPORT_LLM_MODEL || 'gpt-4o-mini',
    strictLlm = false,
    disableCircuitSkip = false,
    timeoutMs = null,
  } = {}) {
    this.mode = mode;
    this.ollamaUrl = ollamaUrl;
    this.ollamaModel = ollamaModel;
    this.claudeBin = claudeBin;
    this.claudeModel = claudeModel;
    this.openaiBaseUrl = openaiBaseUrl;
    this.openaiModel = openaiModel;
    this.strictLlm = Boolean(strictLlm);
    this.disableCircuitSkip = Boolean(disableCircuitSkip);
    this.llmRequestConfig = buildLockedLlmRequestConfig();
    this.think = this.llmRequestConfig.think;
    this.useGbnf = this.llmRequestConfig.useGbnf;
    this.responseFormat = { ...this.llmRequestConfig.response_format };
    this.buildTimeoutMs = Number(timeoutMs) > 0 ? Number(timeoutMs) : (this.strictLlm ? 18000 : 3500);
    this.hookTimeoutMs = Number(timeoutMs) > 0 ? Number(timeoutMs) : (this.strictLlm ? 8000 : 1500);
    this.model = model || (mode === 'ollama' ? ollamaModel : mode === 'openai' ? openaiModel : mode === 'claude' ? claudeModel : null);
    this.claudeDisabledReason = null;
    this._ollamaSkipUntil = 0;
  }

  /**
   * Builds an Ollama /api/chat payload with TR-01 locks enforced:
   *   think: false, useGbnf: false (format: 'json' string only — never recursive GBNF grammar/schema).
   */
  buildOllamaChatPayload({ messages, options = {} }) {
    const cfg = this.llmRequestConfig || DEFAULT_LLM_REQUEST_CONFIG;
    return {
      model: this.ollamaModel,
      stream: false,
      think: cfg.think,
      format: 'json',
      options: { temperature: 0.1, num_predict: 384, ...options },
      messages,
    };
  }

  /**
   * Builds an OpenAI-compatible /chat/completions payload with TR-01 locks enforced:
   *   think: false (chat_template_kwargs.enable_thinking=false on local servers),
   *   useGbnf: false (no grammar/json_schema GBNF), response_format: { type: 'json_object' }.
   */
  buildOpenAiChatPayload({ model, messages, baseUrl, temperature = undefined, maxTokens = undefined }) {
    const cfg = this.llmRequestConfig || DEFAULT_LLM_REQUEST_CONFIG;
    return {
      model,
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
      response_format: { ...cfg.response_format },
      ...(isLocalhostUrl(baseUrl) ? { chat_template_kwargs: { enable_thinking: cfg.think } } : {}),
      messages,
    };
  }

  async planBuildIntent(promptText, worldContext = {}, skills = []) {
    const requestedMode = this.mode;
    const validSkillNames = Array.isArray(skills) ? skills.map((s) => s.name).filter(Boolean) : [];
    this._lastBuildJsonValid = false;
    let res = null;
    const externalMode = requestedMode === 'ollama' || requestedMode === 'claude' || requestedMode === 'openai';

    if (requestedMode === 'ollama') {
      res = await this._tryOllama(promptText, worldContext, skills, validSkillNames);
    } else if (requestedMode === 'claude') {
      res = this._tryClaudeCli(promptText, worldContext, skills, validSkillNames);
    } else if (requestedMode === 'openai') {
      res = await this._tryOpenAiCompat(promptText, worldContext, skills, validSkillNames);
    } else if (requestedMode === 'auto') {
      if (process.env.PASSPORT_LLM_API_KEY && process.env.PASSPORT_LLM_BASE_URL) {
        res = await this._tryOpenAiCompat(promptText, worldContext, skills, validSkillNames);
      } else if (process.env.PASSPORT_OLLAMA_MODEL && (this.disableCircuitSkip || Date.now() >= this._ollamaSkipUntil)) {
        res = await this._tryOllama(promptText, worldContext, skills, validSkillNames);
      }
    }

    if (res) {
      return { ...res, llm_direct_hit: true, fallback_used: false, raw_json_valid: true };
    }
    if (this.strictLlm && externalMode) {
      return {
        ok: false,
        action: 'llm_failed',
        fallback_blocked: true,
        llm_direct_hit: false,
        fallback_used: false,
        raw_json_valid: Boolean(this._lastBuildJsonValid),
        error: 'LLM failed to emit valid sanitized Passport JSON (--strict-llm)',
        model_id: `${requestedMode}/${this.model || 'unknown'}`,
      };
    }

    const localRes = planSpatialIntentLocal(promptText, worldContext, skills);
    return {
      ...localRes,
      llm_direct_hit: false,
      fallback_used: externalMode,
      raw_json_valid: Boolean(this._lastBuildJsonValid),
    };
  }

  async _tryOllama(promptText, worldContext, skills, validSkillNames = []) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.buildTimeoutMs);
      const criticCue = Array.isArray(worldContext?.doubt_kit_findings) && worldContext.doubt_kit_findings.length > 0
        ? ' Your prior proposal failed Doubt Kit grounding/safety checks in worldContext.doubt_kit_findings; fix the coordinates/params cleanly.'
        : '';
      const sys = [
        'You are Wishsmith Agent Passport Layer 3 Brain. Output ONLY one JSON object (no prose/markdown).',
        'Valid forms:',
        '1) {"action":"execute_skill","skill":"<name>","params":{"origin":[x,0,z]}} (for spawn_pantry_asset use params:{"asset_id":"<id>","pos":[x,0,z],"yaw":0})',
        '2) {"action":"compose_village","theme":"cozy_meadow"|"medieval_keep"|"harbor_town"|"enchanted_sanctuary"|"wildwood_frontier"|"storybook_hamlet"}',
        '3) {"action":"rollback"}',
        '4) {"action":"multi_step","steps":[{"action":"execute_skill","skill":"<name>","params":{...}}, ...]}',
        `Available skills: ${skills.map((s) => s.name).join(', ')}.${criticCue}`,
      ].join('\n');
      const resp = await fetch(`${this.ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(
          this.buildOllamaChatPayload({
            options: { temperature: 0.1, num_predict: 384 },
            messages: [
              { role: 'system', content: sys },
              { role: 'user', content: JSON.stringify({ prompt: promptText, worldContext }) },
            ],
          }),
        ),
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      const content = data?.message?.content;
      if (!content) return null;
      const parsed = parseLlmJson(content);
      this._lastBuildJsonValid = parsed.ok;
      if (!parsed.ok) return null;
      const clean = sanitizeBuildIntent(parsed.value, validSkillNames);
      if (clean) {
        return { ...clean, model_id: `ollama/${this.ollamaModel}` };
      }
      return null;
    } catch {
      if (!this.disableCircuitSkip) {
        this._ollamaSkipUntil = Date.now() + 30000;
      }
      return null;
    }
  }

  _tryClaudeCli(promptText, worldContext, skills, validSkillNames = []) {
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
      const criticCue = Array.isArray(worldContext?.doubt_kit_findings) && worldContext.doubt_kit_findings.length > 0
        ? ` Fix prior Doubt Kit findings: ${JSON.stringify(worldContext.doubt_kit_findings)}.`
        : '';
      const prompt = `Convert player request into Wishsmith Passport skill JSON. Skills: ${skills.map((s) => s.name).join(', ')}.${criticCue} Context: ${JSON.stringify(worldContext)}. Request: ${promptText}`;
      const claudeArgs = ['-p', prompt, '--model', this.claudeModel, '--effort', 'high', '--output-format', 'json', '--json-schema', schema];
      const useNodeScript = /\.mjs$/i.test(this.claudeBin);
      const res = spawnSync(
        useNodeScript ? process.execPath : this.claudeBin,
        useNodeScript ? [this.claudeBin, ...claudeArgs] : claudeArgs,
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
      const clean = sanitizeBuildIntent(structured, validSkillNames);
      if (clean) {
        return { ...clean, model_id: `claude/${this.claudeModel}` };
      }
      return null;
    } catch {
      return null;
    }
  }

  async _tryOpenAiCompat(promptText, worldContext, skills, validSkillNames = []) {
    const apiKey = process.env.PASSPORT_LLM_API_KEY;
    const baseUrl = this.openaiBaseUrl || process.env.PASSPORT_LLM_BASE_URL;
    const modelName = this.openaiModel || process.env.PASSPORT_LLM_MODEL || 'gpt-4o-mini';
    if (!apiKey || !baseUrl) return null;
    try {
      const criticCue = Array.isArray(worldContext?.doubt_kit_findings) && worldContext.doubt_kit_findings.length > 0
        ? ' Fix prior Doubt Kit findings present in worldContext.doubt_kit_findings.'
        : '';
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(
          this.buildOpenAiChatPayload({
            model: modelName,
            baseUrl,
            messages: [
              {
                role: 'system',
                content: `Return JSON skill call for Wishsmith Passport (actions: execute_skill, patch_blueprint, rollback, compose_village, multi_step; themes: cozy_meadow, medieval_keep, harbor_town, enchanted_sanctuary, wildwood_frontier, storybook_hamlet). Skills: ${skills.map((s) => s.name).join(', ')}.${criticCue}`,
              },
              { role: 'user', content: JSON.stringify({ prompt: promptText, worldContext }) },
            ],
          }),
        ),
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) return null;
      const clean = sanitizeBuildIntent(JSON.parse(text), validSkillNames);
      return clean ? { ...clean, model_id: `openai/${modelName || 'compat'}` } : null;
    } catch {
      return null;
    }
  }

  async planRaceStrategy(telemetry = {}) {
    let res = null;
    const externalMode = this.mode === 'ollama' || this.mode === 'openai';
    if (this.mode === 'ollama') {
      res = await this._tryOllamaRace(telemetry);
    } else if (this.mode === 'openai') {
      res = await this._tryOpenAiRace(telemetry);
    } else if (this.mode === 'auto') {
      if (process.env.PASSPORT_LLM_API_KEY && process.env.PASSPORT_LLM_BASE_URL) {
        res = await this._tryOpenAiRace(telemetry);
      } else if (process.env.PASSPORT_OLLAMA_MODEL && (this.disableCircuitSkip || Date.now() >= this._ollamaSkipUntil)) {
        res = await this._tryOllamaRace(telemetry);
      }
    }
    if (res) {
      return { ...res, llm_direct_hit: true, fallback_used: false };
    }
    if (this.strictLlm && externalMode) {
      return null;
    }
    return {
      ...planRaceStrategyLocal(telemetry),
      llm_direct_hit: false,
      fallback_used: externalMode,
    };
  }

  async planHookAction(hook, telemetry = {}) {
    const allowed = Array.isArray(hook?.allowed_actions) ? hook.allowed_actions : [];
    const sys = `Return strictly JSON {"action": "<one of allowed_actions>", "callout": string} for Wishsmith Passport ${hook?.genre || 'arcade'} hook.`;
    const payload = {
      game_id: hook?.game_id,
      genre: hook?.genre,
      mode: hook?.mode,
      allowed_actions: allowed,
      telemetry,
    };
    let clean = null;
    let rawJsonValid = false;
    let modelId = null;
    const externalMode = this.mode === 'ollama' || this.mode === 'openai';

    if (this.mode === 'ollama' || (this.mode === 'auto' && process.env.PASSPORT_OLLAMA_MODEL && (this.disableCircuitSkip || Date.now() >= this._ollamaSkipUntil))) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.hookTimeoutMs);
        const resp = await fetch(`${this.ollamaUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(
            this.buildOllamaChatPayload({
              options: { temperature: 0.1, num_predict: 128 },
              messages: [
                { role: 'system', content: sys },
                { role: 'user', content: JSON.stringify(payload) },
              ],
            }),
          ),
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const parsed = parseLlmJson(data?.message?.content || '');
          rawJsonValid = parsed.ok;
          if (parsed.ok) {
            clean = sanitizeHookDecision(parsed.value, allowed);
          }
          modelId = `ollama/${this.ollamaModel}`;
        }
      } catch {
        if (!this.disableCircuitSkip) {
          this._ollamaSkipUntil = Date.now() + 30000;
        }
      }
    } else if ((this.mode === 'openai' || (this.mode === 'auto' && process.env.PASSPORT_LLM_API_KEY && process.env.PASSPORT_LLM_BASE_URL)) && process.env.PASSPORT_LLM_API_KEY && (this.openaiBaseUrl || process.env.PASSPORT_LLM_BASE_URL)) {
      try {
        const apiKey = process.env.PASSPORT_LLM_API_KEY;
        const baseUrl = this.openaiBaseUrl || process.env.PASSPORT_LLM_BASE_URL;
        const modelName = this.openaiModel || process.env.PASSPORT_LLM_MODEL || 'gpt-4o-mini';
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.hookTimeoutMs);
        const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
          body: JSON.stringify(
            this.buildOpenAiChatPayload({
              model: modelName,
              baseUrl,
              temperature: 0.1,
              maxTokens: 128,
              messages: [
                { role: 'system', content: sys },
                { role: 'user', content: JSON.stringify(payload) },
              ],
            }),
          ),
        });
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const parsed = parseLlmJson(data?.choices?.[0]?.message?.content || '');
          rawJsonValid = parsed.ok;
          if (parsed.ok) {
            clean = sanitizeHookDecision(parsed.value, allowed);
          }
          modelId = `openai/${modelName || 'compat'}`;
        }
      } catch {}
    }

    if (clean) {
      return { ok: true, ...clean, llm_direct_hit: true, fallback_used: false, raw_json_valid: true, model_id: modelId };
    }
    if (this.strictLlm && externalMode) {
      return {
        ok: false,
        action: 'llm_failed',
        fallback_blocked: true,
        llm_direct_hit: false,
        fallback_used: false,
        raw_json_valid: rawJsonValid,
        error: 'LLM failed to emit valid allowed_action (--strict-llm)',
      };
    }
    return null;
  }

  async _tryOllamaRace(telemetry) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.hookTimeoutMs);
      const resp = await fetch(`${this.ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(
          this.buildOllamaChatPayload({
            options: { temperature: 0.1, num_predict: 160 },
            messages: [
              {
                role: 'system',
                content:
                  'Return strictly JSON: {"line":"inside"|"apex_hug"|"center"|"outside","aggression":0.2..1.0,"drift_style":"early"|"late"|"smooth"|"tight","boost_now":boolean,"banter":string}.',
              },
              { role: 'user', content: JSON.stringify(telemetry) },
            ],
          }),
        ),
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      const parsed = parseLlmJson(data?.message?.content || '');
      if (!parsed.ok) return null;
      const clean = sanitizeRaceStrategy(parsed.value);
      if (clean) {
        return { ...clean, model_id: `ollama/${this.ollamaModel}`, raw_json_valid: true };
      }
      return null;
    } catch {
      this._ollamaSkipUntil = Date.now() + 30000;
      return null;
    }
  }

  async _tryOpenAiRace(telemetry) {
    const apiKey = process.env.PASSPORT_LLM_API_KEY;
    const baseUrl = this.openaiBaseUrl || process.env.PASSPORT_LLM_BASE_URL;
    const modelName = this.openaiModel || process.env.PASSPORT_LLM_MODEL || 'gpt-4o-mini';
    if (!apiKey || !baseUrl) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.hookTimeoutMs);
      const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify(
          this.buildOpenAiChatPayload({
            model: modelName,
            baseUrl,
            temperature: 0.1,
            maxTokens: 160,
            messages: [
              {
                role: 'system',
                content:
                  'Return strictly JSON: {"line":"inside"|"apex_hug"|"center"|"outside","aggression":0.2..1.0,"drift_style":"early"|"late"|"smooth"|"tight","boost_now":boolean,"banter":string}.',
              },
              { role: 'user', content: JSON.stringify(telemetry) },
            ],
          }),
        ),
      });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) return null;
      const clean = sanitizeRaceStrategy(JSON.parse(text));
      return clean ? { ...clean, model_id: `openai/${modelName || 'compat'}` } : null;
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
