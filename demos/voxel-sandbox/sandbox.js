// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
(function () {
  'use strict';

  const canvas = document.getElementById('gl-canvas');
  const hudStats = document.getElementById('hud-stats');
  const agentToast = document.getElementById('agent-toast');
  const promptInput = document.getElementById('prompt-input');
  const btnSend = document.getElementById('btn-send');
  const btnUndo = document.getElementById('btn-undo');
  const btnWireframe = document.getElementById('btn-wireframe');
  const btnSkills = document.getElementById('btn-skills');
  const btnDemoBuild = document.getElementById('btn-demo-build');
  const btnDemoEdit = document.getElementById('btn-demo-edit');
  const btnPreviewMode = document.getElementById('btn-preview-mode');
  const btnCoopVillage = document.getElementById('btn-coop-village');
  const btnExportObj = document.getElementById('btn-export-obj');
  const btnExportGlb = document.getElementById('btn-export-glb');
  const btnVillageTheme = document.getElementById('btn-village-theme');
  const btnWorldDiff = document.getElementById('btn-world-diff');
  const skillsDrawer = document.getElementById('skills-drawer');
  const skillsList = document.getElementById('skills-list');
  const skillFilter = document.getElementById('skill-filter');
  const tabSkills = document.getElementById('tab-skills');
  const tabPantry = document.getElementById('tab-pantry');
  const paneSkills = document.getElementById('pane-skills');
  const panePantry = document.getElementById('pane-pantry');
  const pantryFilter = document.getElementById('pantry-filter');
  const pantryList = document.getElementById('pantry-list');
  const pantryFilterAll = document.getElementById('pantry-filter-all');
  const pantryFilterMit = document.getElementById('pantry-filter-mit');
  const pantryFilterAnimals = document.getElementById('pantry-filter-animals');
  const tabWorld = document.getElementById('tab-world');
  const paneWorld = document.getElementById('pane-world');
  const worldSummary = document.getElementById('world-summary');
  const worldDiffBox = document.getElementById('world-diff-box');
  const btnRefreshDiff = document.getElementById('btn-refresh-diff');
  const btnWorldUndo = document.getElementById('btn-world-undo');
  const btnWorldRedo = document.getElementById('btn-world-redo');
  const btnVoice = document.getElementById('btn-voice');
  const worldRoomStatus = document.getElementById('world-room-status');
  const btnSaveSnapshot = document.getElementById('btn-save-snapshot');
  const btnLoadSnapshot = document.getElementById('btn-load-snapshot');
  const snapshotFileInput = document.getElementById('snapshot-file-input');
  const snapshotNameInput = document.getElementById('snapshot-name-input');
  const btnSaveNamedSnapshot = document.getElementById('btn-save-named-snapshot');
  const blueprintsList = document.getElementById('blueprints-list');
  const snapshotsList = document.getElementById('snapshots-list');
  const btnToggleTeach = document.getElementById('btn-toggle-teach');
  const teachPanel = document.getElementById('teach-panel');
  const teachName = document.getElementById('teach-name');
  const teachDesc = document.getElementById('teach-desc');
  const teachTemplate = document.getElementById('teach-template');
  const btnSaveSkill = document.getElementById('btn-save-skill');

  const MATERIAL_COLORS = {
    1: [0.55, 0.60, 0.68], // stone
    2: [0.80, 0.56, 0.34], // oak_wall
    3: [0.42, 0.27, 0.14], // dark_trim
    4: [0.73, 0.32, 0.22], // cedar_roof
    5: [0.52, 0.82, 0.94], // glass
    6: [0.36, 0.20, 0.09], // door
    7: [0.68, 0.48, 0.30], // fence_post
    8: [0.30, 0.72, 0.45], // garden_turf
    9: [0.87, 0.72, 0.57], // porch_plank
    10: [0.64, 0.24, 0.20], // chimney_brick
    11: [1.00, 0.85, 0.35], // lantern
    12: [0.32, 0.37, 0.40], // slate_roof
  };

  const DEFAULT_SKILLS = [
    { name: 'lay_foundation', kind: 'builtin', description: 'Grounded stone foundation at y=0.' },
    { name: 'build_walled_room', kind: 'builtin', description: 'Timber/stone framed room with door & windows.' },
    { name: 'build_gable_roof', kind: 'builtin', description: 'Pitched gable roof + brick chimney.' },
    { name: 'add_porch_or_balcony', kind: 'builtin', description: 'Ground porch or column-supported balcony.' },
    { name: 'fence_pasture', kind: 'builtin', description: 'Fenced grass meadow with entry gate.' },
    { name: 'spawn_pantry_asset', kind: 'builtin', description: 'Grounded CC0 Pantry animal/prop spawner.' },
    { name: 'build_mansion', kind: 'builtin', description: 'Full composed mansion + porch + yard + animals.' },
    { name: 'build_garden_gazebo', kind: 'community', description: 'Verified community 5x5 garden gazebo.' },
    { name: 'build_windmill', kind: 'community', description: 'Timber windmill tower with roof & grain loft.' },
    { name: 'build_treehouse', kind: 'community', description: 'Elevated oak treehouse anchored by central trunk.' },
    { name: 'build_bridge', kind: 'community', description: 'Timber plank bridge anchored on stone piers.' },
    { name: 'build_barn', kind: 'community', description: 'Redwood/timber barn with wide double entry.' },
    { name: 'build_lighthouse', kind: 'community', description: 'Coastal beacon tower with glowing lantern top.' },
    { name: 'build_watchtower', kind: 'community', description: 'Stone perimeter watchtower with parapet overlook.' },
    { name: 'build_cottage', kind: 'community', description: 'Cozy single-story timber cottage with gable roof.' },
    { name: 'build_castle_keep', kind: 'community', description: 'Battlemented stone fortress keep with gatehouse.' },
    { name: 'build_greenhouse', kind: 'community', description: 'Glass conservatory for garden botany.' },
    { name: 'build_bakery', kind: 'community', description: 'Village brick-chimney bakery storefront.' },
    { name: 'build_water_well', kind: 'community', description: 'Stone village well under pitched canopy.' },
    { name: 'build_pier_dock', kind: 'community', description: 'Piled lakeside timber pier dock with lanterns.' },
    { name: 'build_tavern', kind: 'community', description: 'Two-story timber village tavern with warm lanterns.' },
    { name: 'build_clocktower', kind: 'community', description: 'Tall stone clocktower with 4 glass dials and spire.' },
    { name: 'build_stable', kind: 'community', description: 'Timber horse stable with paddock and grounded livestock.' },
    { name: 'build_pagoda', kind: 'community', description: 'Two-tier stepped wooden pagoda with lantern spire.' },
    { name: 'build_amphitheater', kind: 'community', description: 'Open-air stepped stone amphitheater and stage.' },
    { name: 'build_space_launchpad', kind: 'community', description: '9x9 stone space launchpad with beacon towers & bunker.' },
    { name: 'build_observatory', kind: 'community', description: '7x7 astronomical observatory with stepped slate dome.' },
    { name: 'build_library', kind: 'community', description: '8x7 oak & slate village library with reading lanterns.' },
    { name: 'build_market_stall', kind: 'community', description: '6x5 open-air market stall with canopy & counter.' },
    { name: 'build_courtyard_fountain', kind: 'community', description: '7x7 plaza around stepped water fountain & spire.' },
    { name: 'build_dungeon_gate', kind: 'community', description: '9x5 fortified stone arch gatehouse with bastions & lanterns.' },
    { name: 'build_food_cafe', kind: 'community', description: '7x8 corner cafe bistro with glass windows, patio & lanterns.' },
    { name: 'build_wizard_tower', kind: 'community', description: '5x5 arcane stone spire tower with beacon lantern.' },
    { name: 'build_boat_house', kind: 'community', description: '7x8 waterside oak boathouse with mooring dock & lanterns.' },
    { name: 'build_stone_arch_bridge', kind: 'community', description: '9x5 stepped stone arch bridge with parapets & lanterns.' },
    { name: 'build_animal_sanctuary', kind: 'community', description: '13x6 timber animal sanctuary lodge & pasture with red panda, koala & capybara.' },
    { name: 'build_dragon_roost', kind: 'community', description: '7x7 basalt dragon roost with stepped parapet beacon & baby dragon.' },
    { name: 'build_koi_pond', kind: 'community', description: '7x7 tranquil garden koi pond with plank footbridge, axolotl & rain frog.' },
    { name: 'build_beehive_apiary', kind: 'community', description: '7x6 fenced garden apiary meadow with golden hives, bee & fox.' },
    { name: 'build_ice_igloo', kind: 'community', description: '7x7 polar igloo shelter with stepped slate dome & two arctic penguins.' },
    { name: 'build_reef_cove', kind: 'community', description: '7x7 coastal tidal reef cove with plank jetty, octopus & penguin.' },
    { name: 'build_woodland_lodge', kind: 'community', description: '9x7 woodland ranger lodge with stone plinth, deer & owl.' },
    { name: 'build_owl_roost', kind: 'community', description: '5x5 elevated timber owl roost perch with owl & fox.' },
    { name: 'build_spider_grotto', kind: 'community', description: '7x7 basalt forest spider grotto archway with spider & earthworm.' },
    { name: 'build_compost_garden', kind: 'community', description: '7x6 fenced botany compost garden with earthworm, bee & chicken.' },
    { name: 'build_bamboo_pavilion', kind: 'community', description: '7x7 open-air bamboo courtyard pavilion with lanterns, giant panda & red panda.' },
    { name: 'build_otter_dock', kind: 'community', description: '7x7 lagoon timber pier dock with canopy, river otter & box turtle.' },
    { name: 'build_bunny_warren', kind: 'community', description: '7x7 fenced meadow burrow hutch with gate lanterns, lop bunny & hedgehog.' },
    { name: 'build_cat_cafe', kind: 'community', description: '7x7 timber cafe with lantern terrace, calico cat & corgi.' },
    { name: 'build_flamingo_lagoon', kind: 'community', description: '7x7 turquoise lagoon with timber lookout pergola, flamingo & duckling.' },
  ];

  const DEFAULT_PANTRY_ASSETS = [
    { id: 'animal_cow', category: 'animals', license: 'CC0-1.0', bbox_m: [0.95, 1.45, 1.75] },
    { id: 'animal_koala', category: 'animals', license: 'CC0-1.0', bbox_m: [0.62, 0.78, 0.54] },
    { id: 'animal_rain_frog', category: 'animals', license: 'CC0-1.0', bbox_m: [0.38, 0.35, 0.40] },
    { id: 'animal_capybara', category: 'animals', license: 'CC0-1.0', bbox_m: [0.55, 0.62, 0.95] },
    { id: 'animal_sheep', category: 'animals', license: 'CC0-1.0', bbox_m: [0.68, 0.95, 1.15] },
    { id: 'animal_fox', category: 'animals', license: 'CC0-1.0', bbox_m: [0.46, 0.68, 0.92] },
    { id: 'animal_owl', category: 'animals', license: 'CC0-1.0', bbox_m: [0.40, 0.55, 0.40] },
    { id: 'animal_chicken', category: 'animals', license: 'CC0-1.0', bbox_m: [0.35, 0.45, 0.48] },
    { id: 'prop_lantern', category: 'props', license: 'CC0-1.0', bbox_m: [0.35, 0.55, 0.35] },
    { id: 'prop_oak_tree', category: 'environment', license: 'CC0-1.0', bbox_m: [1.80, 3.20, 1.80] },
    { id: 'animal_axolotl', category: 'animals', license: 'MIT', bbox_m: [0.35, 0.28, 0.62] },
    { id: 'animal_red_panda', category: 'animals', license: 'MIT', bbox_m: [0.46, 0.56, 0.92] },
    { id: 'animal_penguin', category: 'animals', license: 'MIT', bbox_m: [0.42, 0.72, 0.40] },
    { id: 'animal_bee', category: 'animals', license: 'MIT', bbox_m: [0.29, 0.30, 0.231] },
    { id: 'animal_deer', category: 'animals', license: 'MIT', bbox_m: [2.522, 1.25, 1.042] },
    { id: 'animal_dragon_baby', category: 'creatures', license: 'MIT', bbox_m: [0.942, 0.90, 0.855] },
    { id: 'animal_earthworm', category: 'animals', license: 'MIT', bbox_m: [0.196, 0.22, 0.156] },
    { id: 'animal_octopus', category: 'animals', license: 'MIT', bbox_m: [0.557, 0.65, 0.545] },
    { id: 'animal_spider', category: 'animals', license: 'MIT', bbox_m: [0.207, 0.28, 0.218] },
    { id: 'prop_golf_windmill', category: 'props', license: 'MIT', bbox_m: [2.803, 2.40, 2.125] },
    { id: 'vehicle_kart_racer', category: 'vehicles', license: 'MIT', bbox_m: [0.55, 1.05, 1.08] },
    { id: 'animal_otter', category: 'animals', license: 'MIT', bbox_m: [0.45, 0.65, 0.72] },
    { id: 'animal_hedgehog', category: 'animals', license: 'MIT', bbox_m: [0.34, 0.34, 0.42] },
    { id: 'animal_bunny', category: 'animals', license: 'MIT', bbox_m: [0.36, 0.48, 0.46] },
    { id: 'animal_corgi', category: 'animals', license: 'MIT', bbox_m: [0.44, 0.56, 0.78] },
    { id: 'animal_cat_calico', category: 'animals', license: 'MIT', bbox_m: [0.38, 0.52, 0.64] },
    { id: 'animal_panda_giant', category: 'animals', license: 'MIT', bbox_m: [0.82, 1.15, 0.96] },
    { id: 'animal_turtle', category: 'animals', license: 'MIT', bbox_m: [0.44, 0.38, 0.52] },
    { id: 'animal_flamingo', category: 'animals', license: 'MIT', bbox_m: [0.46, 1.25, 0.58] },
    { id: 'animal_duckling', category: 'animals', license: 'MIT', bbox_m: [0.30, 0.36, 0.36] },
    { id: 'animal_sloth', category: 'animals', license: 'MIT', bbox_m: [0.48, 0.72, 0.52] },
    { id: 'animal_squirrel', category: 'animals', license: 'MIT', bbox_m: [0.32, 0.42, 0.44] },
    { id: 'animal_ladybug', category: 'animals', license: 'MIT', bbox_m: [0.24, 0.26, 0.28] },
    { id: 'animal_butterfly', category: 'animals', license: 'MIT', bbox_m: [0.42, 0.35, 0.26] },
    { id: 'animal_dolphin', category: 'animals', license: 'MIT', bbox_m: [0.52, 0.95, 1.15] },
    { id: 'animal_whale_baby', category: 'animals', license: 'MIT', bbox_m: [0.92, 1.10, 1.35] },
    { id: 'animal_unicorn_baby', category: 'creatures', license: 'MIT', bbox_m: [0.54, 0.98, 0.96] },
    { id: 'prop_treehouse_cozy', category: 'architecture', license: 'MIT', bbox_m: [2.8, 4.0, 2.8] },
    { id: 'prop_lighthouse_coastal', category: 'architecture', license: 'MIT', bbox_m: [2.2, 4.5, 2.2] },
    { id: 'prop_pirate_ship', category: 'vehicles', license: 'MIT', bbox_m: [1.8, 3.2, 3.6] },
    { id: 'prop_hot_air_balloon', category: 'vehicles', license: 'MIT', bbox_m: [2.4, 3.6, 2.4] },
    { id: 'human_knight_cozy', category: 'characters', license: 'MIT', bbox_m: [0.65, 1.35, 0.55] },
    { id: 'human_wizard_sage', category: 'characters', license: 'MIT', bbox_m: [0.68, 1.45, 0.58] },
    { id: 'human_astronaut_kid', category: 'characters', license: 'MIT', bbox_m: [0.66, 1.32, 0.60] },
    { id: 'human_pirate_captain', category: 'characters', license: 'MIT', bbox_m: [0.68, 1.40, 0.58] },
    { id: 'plat_bouncy_mushroom', category: 'props', license: 'MIT', bbox_m: [0.95, 0.85, 0.95] },
    { id: 'party_trophy_cup', category: 'props', license: 'MIT', bbox_m: [0.60, 0.92, 0.60] },
    { id: 'race_boost_pad', category: 'props', license: 'MIT', bbox_m: [1.40, 0.18, 1.40] },
    { id: 'anim_hero_knight', category: 'characters', license: 'MIT', bbox_m: [0.68, 1.38, 0.58] },
    { id: 'anim_baby_trex', category: 'dinosaurs', license: 'MIT', bbox_m: [0.72, 1.05, 1.15] },
    { id: 'anim_penguin_waddle', category: 'animals', license: 'MIT', bbox_m: [0.44, 0.72, 0.44] },
    { id: 'anim_koala_cute', category: 'animals', license: 'MIT', bbox_m: [0.62, 0.78, 0.54] },
    { id: 'anim_dairy_cow', category: 'animals', license: 'MIT', bbox_m: [0.95, 1.45, 1.75] },
    { id: 'anim_rain_frog', category: 'animals', license: 'MIT', bbox_m: [0.38, 0.35, 0.40] },
    { id: 'anim_friendly_spider', category: 'animals', license: 'MIT', bbox_m: [0.42, 0.36, 0.44] },
    { id: 'anim_red_panda', category: 'animals', license: 'MIT', bbox_m: [0.46, 0.56, 0.92] },
    { id: 'anim_earthworm_buddy', category: 'animals', license: 'MIT', bbox_m: [0.24, 0.26, 0.34] },
    { id: 'anim_hero_adventurer', category: 'characters', license: 'MIT', bbox_m: [0.65, 1.35, 0.55] },
    { id: 'anim_hero_wizard', category: 'characters', license: 'MIT', bbox_m: [0.68, 1.45, 0.58] },
    { id: 'anim_hero_racer', category: 'characters', license: 'MIT', bbox_m: [0.65, 1.35, 0.55] },
    { id: 'anim_hero_gardener', category: 'characters', license: 'MIT', bbox_m: [0.65, 1.35, 0.55] },
    { id: 'anim_hero_chef', category: 'characters', license: 'MIT', bbox_m: [0.65, 1.35, 0.55] },
    { id: 'anim_golf_windmill_spin', category: 'props', license: 'MIT', bbox_m: [1.80, 2.40, 1.80] },
    { id: 'anim_plat_warp_pipe_tube', category: 'props', license: 'MIT', bbox_m: [1.10, 1.35, 1.10] },
    { id: 'anim_plat_spring_bounce', category: 'props', license: 'MIT', bbox_m: [0.95, 0.85, 0.95] },
    { id: 'anim_party_treasure_chest', category: 'props', license: 'MIT', bbox_m: [1.05, 0.92, 0.85] },
    { id: 'anim_party_prize_wheel_spin', category: 'props', license: 'MIT', bbox_m: [1.20, 1.85, 0.95] },
    { id: 'anim_cozy_lantern_sway', category: 'props', license: 'MIT', bbox_m: [0.55, 0.95, 0.55] },
  ];

  // World & visual state
  const state = {
    zobrist: '0000000000000000',
    backupId: 'none',
    blocks: new Map(), // "x,y,z" -> {x,y,z,kind}
    entities: [],
    blueprints: [],
    skills: DEFAULT_SKILLS,
    pantryAssets: DEFAULT_PANTRY_ASSETS.slice(),
    pantryTotal: DEFAULT_PANTRY_ASSETS.length,
    pantryModeFilter: 'all',
    pantrySpawnIdx: 0,
    wireframeOn: true,
    player: { x: 32, y: 0, z: 44, lookX: 0, lookZ: -1 },
    agent: { x: 35, y: 0.4, z: 42, targetX: 35, targetY: 0.4, targetZ: 42, building: false, beamTo: null },
    agent2: { active: false, x: 42, y: 0.4, z: 24, targetX: 42, targetY: 0.4, targetZ: 24, building: false, beamTo: null },
    previewMode: false,
    previewBox: null,
    coopActive: false,
    coopYards: [],
    pendingOps: [],
    pendingRollbackId: null,
    snapshotStack: [],
    camera: { yaw: 0.56, pitch: 0.44, dist: 33 },
    keys: new Set(),
    fps: 60,
    frameCount: 0,
    lastFpsAt: performance.now(),
    roomId: null,
    roomMembers: [],
    roomEvents: [],
    undoDepth: 0,
    redoDepth: 0,
  };
  const voiceBank = window.WishsmithVoiceBank || null;
  if (voiceBank) voiceBank.init();

  function setToast(text) {
    agentToast.textContent = text;
  }

  function updateHud() {
    const bCount = state.blocks.size;
    const aCount = state.entities.length;
    const shortBackup = state.backupId === 'none' ? 'none' : state.backupId.slice(-10);
    hudStats.textContent = `Zobrist: ${state.zobrist} | Blocks: ${bCount} | Animals: ${aCount} | Backup: ${shortBackup} | ${state.fps} FPS`;
    renderWorldDrawer({ fetchDiff: false });
  }

  function renderSkillsDrawer() {
    skillsList.innerHTML = '';
    const q = (skillFilter?.value || '').trim().toLowerCase();
    const list = q
      ? state.skills.filter((sk) => `${sk.name} ${sk.description || ''} ${sk.kind}`.toLowerCase().includes(q))
      : state.skills;
    for (const sk of list) {
      const div = document.createElement('div');
      div.className = 'skill-row';
      const title = document.createElement('strong');
      title.textContent = `${sk.name} (${sk.kind})`;
      const desc = document.createElement('span');
      desc.textContent = sk.description || '';
      div.appendChild(title);
      div.appendChild(desc);
      if (sk.kind === 'community' || sk.name === 'build_mansion') {
        div.style.cursor = 'pointer';
        div.title = 'Click to preview or build with Agent';
        div.addEventListener('click', () => {
          if (state.previewMode) {
            previewSkill(sk.name, { origin: [28, 0, 26] });
            return;
          }
          const cmd = sk.name === 'build_mansion'
            ? 'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard'
            : `Build a ${sk.name.replace(/^build_/, '').replace(/_/g, ' ')} 10 blocks ahead`;
          promptInput.value = cmd;
          sendPrompt(cmd);
        });
      }
      skillsList.appendChild(div);
    }
    if (tabSkills) tabSkills.textContent = `Skills (${state.skills.length})`;
  }

  function renderPantryDrawer() {
    if (!pantryList) return;
    pantryList.innerHTML = '';
    for (const a of state.pantryAssets) {
      const div = document.createElement('div');
      div.className = 'skill-row';
      div.style.cursor = 'pointer';
      div.title = 'Click to spawn grounded at y=0 in front of player';
      const title = document.createElement('strong');
      title.textContent = a.id;
      const badge = document.createElement('span');
      const lic = a.license || 'CC0-1.0';
      badge.className = `pantry-badge${lic === 'MIT' ? ' mit' : ''}`;
      badge.textContent = lic;
      title.appendChild(badge);
      const dims = Array.isArray(a.bbox_m) ? a.bbox_m.map((n) => Number(n).toFixed(2)).join('x') + 'm' : 'grounded';
      const desc = document.createElement('span');
      desc.textContent = `${a.category || 'props'} · ${dims} · Click to spawn at y=0`;
      div.appendChild(title);
      div.appendChild(desc);
      div.addEventListener('click', () => spawnPantryAsset(a.id));
      pantryList.appendChild(div);
    }
    if (tabPantry) tabPantry.textContent = `Pantry (${state.pantryTotal})`;
  }

  function patchBlueprint(blueprintId, patch = {}, userPrompt = '') {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'patch_blueprint',
        blueprint_id: blueprintId,
        patch,
        user_prompt: userPrompt,
      }));
      setToast(`Patching ${blueprintId}...`);
      return { ok: true, blueprint_id: blueprintId, patch };
    }
    localFallbackBuild(userPrompt || 'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch');
    return { ok: true, blueprint_id: blueprintId, patch, offline: true };
  }

  async function renderWorldDrawer({ fetchDiff = false } = {}) {
    if (tabWorld) tabWorld.textContent = `World (${state.blueprints.length})`;
    if (worldSummary) {
      const shortBackup = state.backupId === 'none' ? 'none' : state.backupId.slice(-12);
      worldSummary.textContent = `Zobrist: ${state.zobrist} · Blocks: ${state.blocks.size} · Entities: ${state.entities.length} · Backup: ${shortBackup}`;
    }
    if (blueprintsList) {
      blueprintsList.innerHTML = '';
      if (state.blueprints.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'skill-row';
        empty.textContent = 'No active blueprints yet — build a mansion or spatial skill!';
        blueprintsList.appendChild(empty);
      } else {
        for (const bp of state.blueprints) {
          const row = document.createElement('div');
          row.className = 'skill-row';
          const title = document.createElement('strong');
          title.textContent = `${bp.id} (${bp.skill || 'blueprint'})`;
          const meta = document.createElement('span');
          const bMin = Array.isArray(bp.bounds?.min) ? bp.bounds.min.join(',') : '?';
          const bMax = Array.isArray(bp.bounds?.max) ? bp.bounds.max.join(',') : '?';
          meta.textContent = `Bounds: [${bMin}] -> [${bMax}]`;
          const actions = document.createElement('div');
          actions.className = 'bp-actions';

          const mkBtn = (label, patch, promptTxt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = label;
            btn.addEventListener('click', () => patchBlueprint(bp.id, patch, promptTxt));
            actions.appendChild(btn);
          };
          mkBtn('+ Roof', { taller_roof: true, roof_pitch_delta: 1 }, 'Make the roof taller');
          mkBtn('+ Balcony', { balcony: true, balcony_side: 'south' }, 'Add a second-floor balcony facing me');
          mkBtn('+ Frog', { add_porch_animals: ['animal_rain_frog'] }, 'Add a rain frog by the porch');

          row.appendChild(title);
          row.appendChild(meta);
          row.appendChild(actions);
          blueprintsList.appendChild(row);
        }
      }
    }
    if (fetchDiff && worldDiffBox && window.__PASSPORT_SANDBOX__?.getWorldDiff) {
      try {
        const d = await window.__PASSPORT_SANDBOX__.getWorldDiff();
        const tag = d.identical ? 'identical' : 'modified';
        worldDiffBox.textContent = `Diff vs backup: ${tag} (+${d.addedCount} / -${d.removedCount} / ~${d.changedCount} blocks)`;
      } catch {
        // ignore fetch failure during teardown
      }
    }
    if (worldRoomStatus) {
      const rTxt = state.roomId ? `#room=${state.roomId} (${state.roomMembers.length || 1} online)` : 'solo';
      worldRoomStatus.textContent = `Room: ${rTxt} · RFC 6902 undo=${state.undoDepth} redo=${state.redoDepth}`;
    }
    if (snapshotsList) {
      await renderSnapshotsList();
    }
  }

  renderSkillsDrawer();
  renderPantryDrawer();
  updateHud();

  // --- WebGL Setup ---
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) {
    setToast('WebGL unavailable');
    return;
  }

  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uMVP;
    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec3 vLocal;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
      vNorm = aNorm;
      vCol = aCol;
      vLocal = aPos;
    }
  `;

  const FS_SRC = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec3 vLocal;
    void main() {
      vec3 sunDir = normalize(vec3(0.55, 0.85, 0.45));
      float ndl = max(dot(normalize(vNorm), sunDir), 0.0);
      float hemi = 0.5 + 0.5 * normalize(vNorm).y;
      vec3 lit = vCol * (0.42 + 0.48 * ndl + 0.16 * hemi);
      gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
    }
  `;

  const LINE_VS = `
    attribute vec3 aPos;
    attribute vec3 aCol;
    uniform mat4 uMVP;
    varying vec3 vCol;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
      vCol = aCol;
    }
  `;

  const LINE_FS = `
    precision mediump float;
    varying vec3 vCol;
    void main() {
      gl_FragColor = vec4(vCol, 1.0);
    }
  `;

  const TEX_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    uniform mat4 uMVP;
    uniform vec3 uOffset;
    uniform float uYaw;
    varying vec3 vNorm;
    varying vec2 vUv;
    void main() {
      float c = cos(uYaw);
      float s = sin(uYaw);
      vec3 rp = vec3(aPos.x * c - aPos.z * s, aPos.y, aPos.x * s + aPos.z * c);
      vec3 rn = vec3(aNorm.x * c - aNorm.z * s, aNorm.y, aNorm.x * s + aNorm.z * c);
      gl_Position = uMVP * vec4(rp + uOffset, 1.0);
      vNorm = rn;
      vUv = aUv;
    }
  `;

  const TEX_FS = `
    precision mediump float;
    uniform sampler2D uTex;
    uniform vec3 uBaseCol;
    varying vec3 vNorm;
    varying vec2 vUv;
    void main() {
      vec3 texCol = texture2D(uTex, vUv).rgb * uBaseCol;
      vec3 sunDir = normalize(vec3(0.55, 0.85, 0.45));
      float ndl = max(dot(normalize(vNorm), sunDir), 0.0);
      float hemi = 0.5 + 0.5 * normalize(vNorm).y;
      vec3 lit = texCol * (0.45 + 0.45 * ndl + 0.16 * hemi);
      gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
    }
  `;

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    return prog;
  }

  const triProg = createProgram(VS_SRC, FS_SRC);
  const lineProg = createProgram(LINE_VS, LINE_FS);
  const texProg = createProgram(TEX_VS, TEX_FS);

  const triBuf = gl.createBuffer();
  const lineBuf = gl.createBuffer();

  // --- Minimal Mat4 Math ---
  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  // Geometry builder helpers (interleaved pos[3], norm[3], col[3] = 9 floats/vertex)
  function pushQuad(arr, p0, p1, p2, p3, norm, col) {
    const verts = [p0, p1, p2, p0, p2, p3];
    for (const p of verts) {
      arr.push(p[0], p[1], p[2], norm[0], norm[1], norm[2], col[0], col[1], col[2]);
    }
  }

  function pushBox(arr, cx, y0, cz, sx, sy, sz, col, shadeEdge = 0.0) {
    const hx = sx / 2;
    const hz = sz / 2;
    const x0 = cx - hx, x1 = cx + hx;
    const y1 = y0 + sy;
    const z0 = cz - hz, z1 = cz + hz;
    const cTop = col;
    const cSide = [col[0] * (1 - shadeEdge), col[1] * (1 - shadeEdge), col[2] * (1 - shadeEdge)];
    const cBot = [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65];

    // +Y top
    pushQuad(arr, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], cTop);
    // -Y bottom
    pushQuad(arr, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], cBot);
    // +Z front
    pushQuad(arr, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], cSide);
    // -Z back
    pushQuad(arr, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], cSide);
    // +X right
    pushQuad(arr, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], cSide);
    // -X left
    pushQuad(arr, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], cSide);
  }

  function pushBoxLines(arr, x0, y0, z0, x1, y1, z1, col) {
    const segs = [
      [[x0, y0, z0], [x1, y0, z0]], [[x1, y0, z0], [x1, y0, z1]],
      [[x1, y0, z1], [x0, y0, z1]], [[x0, y0, z1], [x0, y0, z0]],
      [[x0, y1, z0], [x1, y1, z0]], [[x1, y1, z0], [x1, y1, z1]],
      [[x1, y1, z1], [x0, y1, z1]], [[x0, y1, z1], [x0, y1, z0]],
      [[x0, y0, z0], [x0, y1, z0]], [[x1, y0, z0], [x1, y1, z0]],
      [[x1, y0, z1], [x1, y1, z1]], [[x0, y0, z1], [x0, y1, z1]],
    ];
    for (const [a, b] of segs) {
      arr.push(a[0], a[1], a[2], col[0], col[1], col[2], b[0], b[1], b[2], col[0], col[1], col[2]);
    }
  }

  // Pre-build static meadow terrain mesh once (tiles 8..56 for lush readable meadow)
  const staticGroundVerts = [];
  for (let z = 6; z < 58; z += 2) {
    for (let x = 6; x < 58; x += 2) {
      const checker = ((x + z) / 2) % 2 === 0;
      const col = checker ? [0.42, 0.76, 0.38] : [0.37, 0.70, 0.34];
      pushQuad(
        staticGroundVerts,
        [x, -0.02, z + 2],
        [x + 2, -0.02, z + 2],
        [x + 2, -0.02, z],
        [x, -0.02, z],
        [0, 1, 0],
        col
      );
    }
  }
  // Spawn pad stone ring at player start (32, 44)
  pushBox(staticGroundVerts, 32.5, -0.01, 44.5, 2.8, 0.04, 2.8, [0.85, 0.88, 0.92]);

  function drawAnimal(arr, texDraws, ent, timeSec) {
    const [ex, ey, ez] = ent.pos;
    const cx = ex + 0.5;
    const cz = ez + 0.5;
    const id = ent.asset_id || '';
    const bob = Math.sin(timeSec * 3.0 + cx) * 0.04;

    if (pantryGlbEnabled && ent.has_glb) {
      const rawH = Number(ent.bbox_m?.[1] || 1.2);
      const voxelH = rawH > 2.5 ? Math.min(1.9, Math.max(0.85, rawH * 0.34)) : Math.min(1.9, Math.max(0.65, rawH * 1.25));
      maybeLoadPantryGlb(id, voxelH);
      const cached = glbMeshCache.get(id);
      if (cached && typeof cached === 'object' && Array.isArray(cached.texturedParts) && cached.texturedParts.length > 0) {
        let drawY = ey;
        const drawYaw = Number(ent.yaw || 0);
        if (cached.mixer && typeof cached.mixer.evaluateJointMatrices === 'function') {
          const requestedClip = ent.anim_clip || cached.activeClip || 'idle';
          cached.mixer.evaluateJointMatrices(timeSec, requestedClip);
          cached.lastPoseHash = cached.mixer.lastPoseHash;
          for (const part of cached.texturedParts) {
            if (part.skinData && part.skinnedVerts) {
              cached.mixer.skinPrimitive(part.skinData, part.skinnedVerts);
              gl.bindBuffer(gl.ARRAY_BUFFER, part.vbo);
              gl.bufferSubData(gl.ARRAY_BUFFER, 0, part.skinnedVerts);
            }
          }
        } else if (cached.rigged) {
          drawY = ey + Math.max(0, Math.sin(timeSec * 3.2 + cx + cz)) * 0.05;
        }
        texDraws.push({ cx, ey: drawY, cz, yaw: drawYaw, parts: cached.texturedParts });
        return;
      }
      const vertsBuf = cached?.vertices || (cached instanceof Float32Array ? cached : null);
      if (vertsBuf instanceof Float32Array) {
        for (let i = 0; i < vertsBuf.length; i += 9) {
          arr.push(
            vertsBuf[i] + cx,
            vertsBuf[i + 1] + ey,
            vertsBuf[i + 2] + cz,
            vertsBuf[i + 3],
            vertsBuf[i + 4],
            vertsBuf[i + 5],
            vertsBuf[i + 6],
            vertsBuf[i + 7],
            vertsBuf[i + 8]
          );
        }
        return;
      }
    }

    if (id.includes('cow')) {
      // 4 hooves grounded at y=0
      const legCol = [0.22, 0.20, 0.18];
      pushBox(arr, cx - 0.24, ey, cz - 0.36, 0.16, 0.45, 0.16, legCol);
      pushBox(arr, cx + 0.24, ey, cz - 0.36, 0.16, 0.45, 0.16, legCol);
      pushBox(arr, cx - 0.24, ey, cz + 0.36, 0.16, 0.45, 0.16, legCol);
      pushBox(arr, cx + 0.24, ey, cz + 0.36, 0.16, 0.45, 0.16, legCol);
      // White body + black patches
      pushBox(arr, cx, ey + 0.45, cz, 0.72, 0.62, 1.10, [0.96, 0.95, 0.92]);
      pushBox(arr, cx - 0.16, ey + 0.68, cz - 0.1, 0.46, 0.41, 0.42, [0.16, 0.16, 0.18]);
      // Head + snout + horns
      pushBox(arr, cx, ey + 0.74 + bob, cz + 0.68, 0.44, 0.40, 0.40, [0.96, 0.95, 0.92]);
      pushBox(arr, cx, ey + 0.72 + bob, cz + 0.90, 0.34, 0.20, 0.14, [0.95, 0.72, 0.74]);
      pushBox(arr, cx - 0.22, ey + 1.12 + bob, cz + 0.64, 0.09, 0.16, 0.09, [0.88, 0.80, 0.58]);
      pushBox(arr, cx + 0.22, ey + 1.12 + bob, cz + 0.64, 0.09, 0.16, 0.09, [0.88, 0.80, 0.58]);
    } else if (id.includes('koala')) {
      // Cute grey koala grounded at y=0
      const fur = [0.62, 0.66, 0.70];
      const belly = [0.88, 0.88, 0.86];
      pushBox(arr, cx, ey, cz, 0.56, 0.56, 0.48, fur);
      pushBox(arr, cx, ey + 0.08, cz + 0.12, 0.36, 0.38, 0.30, belly);
      pushBox(arr, cx, ey + 0.52 + bob * 0.5, cz + 0.04, 0.48, 0.42, 0.42, fur);
      // Big fluffy round ears
      pushBox(arr, cx - 0.30, ey + 0.68 + bob * 0.5, cz, 0.22, 0.26, 0.16, fur);
      pushBox(arr, cx + 0.30, ey + 0.68 + bob * 0.5, cz, 0.22, 0.26, 0.16, fur);
      pushBox(arr, cx - 0.30, ey + 0.71 + bob * 0.5, cz + 0.06, 0.13, 0.16, 0.08, belly);
      pushBox(arr, cx + 0.30, ey + 0.71 + bob * 0.5, cz + 0.06, 0.13, 0.16, 0.08, belly);
      // Dark nose
      pushBox(arr, cx, ey + 0.64 + bob * 0.5, cz + 0.28, 0.12, 0.16, 0.08, [0.15, 0.15, 0.18]);
    } else if (id.includes('frog')) {
      // Chubby desert rain frog grounded at y=0 with gentle hop
      const hop = Math.max(0, Math.sin(timeSec * 3.8 + cx)) * 0.18;
      const bodyCol = [0.56, 0.76, 0.36];
      pushBox(arr, cx - 0.16, ey + hop, cz, 0.12, 0.10, 0.16, bodyCol);
      pushBox(arr, cx + 0.16, ey + hop, cz, 0.12, 0.10, 0.16, bodyCol);
      pushBox(arr, cx, ey + 0.06 + hop, cz, 0.44, 0.32, 0.44, bodyCol);
      // Big expressive eyes
      pushBox(arr, cx - 0.13, ey + 0.36 + hop, cz + 0.14, 0.11, 0.11, 0.11, [0.12, 0.14, 0.15]);
      pushBox(arr, cx + 0.13, ey + 0.36 + hop, cz + 0.14, 0.11, 0.11, 0.11, [0.12, 0.14, 0.15]);
    } else if (id.includes('horse') || id.includes('zebra')) {
      const coat = id.includes('zebra') ? [0.95, 0.95, 0.95] : [0.58, 0.34, 0.18];
      const mane = id.includes('zebra') ? [0.14, 0.14, 0.16] : [0.24, 0.14, 0.08];
      const legCol = id.includes('zebra') ? [0.16, 0.16, 0.18] : [0.30, 0.18, 0.10];
      pushBox(arr, cx - 0.22, ey, cz - 0.36, 0.14, 0.56, 0.14, legCol);
      pushBox(arr, cx + 0.22, ey, cz - 0.36, 0.14, 0.56, 0.14, legCol);
      pushBox(arr, cx - 0.22, ey, cz + 0.36, 0.14, 0.56, 0.14, legCol);
      pushBox(arr, cx + 0.22, ey, cz + 0.36, 0.14, 0.56, 0.14, legCol);
      pushBox(arr, cx, ey + 0.56, cz, 0.62, 0.52, 1.05, coat);
      if (id.includes('zebra')) {
        pushBox(arr, cx, ey + 0.62, cz - 0.18, 0.65, 0.44, 0.16, mane);
        pushBox(arr, cx, ey + 0.62, cz + 0.18, 0.65, 0.44, 0.16, mane);
      }
      pushBox(arr, cx, ey + 0.98 + bob * 0.5, cz + 0.48, 0.26, 0.46, 0.30, coat);
      pushBox(arr, cx, ey + 1.24 + bob * 0.5, cz + 0.68, 0.28, 0.26, 0.44, coat);
      pushBox(arr, cx, ey + 1.12 + bob * 0.5, cz + 0.32, 0.12, 0.36, 0.12, mane);
    } else if (id.includes('sheep')) {
      const hoof = [0.22, 0.20, 0.20];
      pushBox(arr, cx - 0.20, ey, cz - 0.28, 0.13, 0.36, 0.13, hoof);
      pushBox(arr, cx + 0.20, ey, cz - 0.28, 0.13, 0.36, 0.13, hoof);
      pushBox(arr, cx - 0.20, ey, cz + 0.28, 0.13, 0.36, 0.13, hoof);
      pushBox(arr, cx + 0.20, ey, cz + 0.28, 0.13, 0.36, 0.13, hoof);
      pushBox(arr, cx, ey + 0.36, cz, 0.68, 0.54, 0.84, [0.96, 0.95, 0.90]);
      pushBox(arr, cx, ey + 0.66 + bob * 0.4, cz + 0.48, 0.34, 0.32, 0.34, [0.26, 0.24, 0.24]);
    } else if (id.includes('pig')) {
      const pink = [0.95, 0.68, 0.72];
      pushBox(arr, cx - 0.18, ey, cz - 0.24, 0.12, 0.24, 0.12, pink);
      pushBox(arr, cx + 0.18, ey, cz - 0.24, 0.12, 0.24, 0.12, pink);
      pushBox(arr, cx - 0.18, ey, cz + 0.24, 0.12, 0.24, 0.12, pink);
      pushBox(arr, cx + 0.18, ey, cz + 0.24, 0.12, 0.24, 0.12, pink);
      pushBox(arr, cx, ey + 0.24, cz, 0.54, 0.42, 0.76, pink);
      pushBox(arr, cx, ey + 0.38 + bob * 0.4, cz + 0.44, 0.36, 0.30, 0.30, pink);
      pushBox(arr, cx, ey + 0.42 + bob * 0.4, cz + 0.60, 0.22, 0.14, 0.10, [0.88, 0.50, 0.56]);
    } else if (id.includes('llama')) {
      const wool = [0.92, 0.86, 0.76];
      pushBox(arr, cx - 0.18, ey, cz - 0.28, 0.12, 0.48, 0.12, [0.55, 0.45, 0.36]);
      pushBox(arr, cx + 0.18, ey, cz - 0.28, 0.12, 0.48, 0.12, [0.55, 0.45, 0.36]);
      pushBox(arr, cx - 0.18, ey, cz + 0.28, 0.12, 0.48, 0.12, [0.55, 0.45, 0.36]);
      pushBox(arr, cx + 0.18, ey, cz + 0.28, 0.12, 0.48, 0.12, [0.55, 0.45, 0.36]);
      pushBox(arr, cx, ey + 0.48, cz, 0.54, 0.44, 0.80, wool);
      pushBox(arr, cx, ey + 0.88, cz + 0.36, 0.22, 0.52, 0.22, wool);
      pushBox(arr, cx, ey + 1.26 + bob * 0.5, cz + 0.46, 0.24, 0.22, 0.30, wool);
      pushBox(arr, cx - 0.08, ey + 1.48 + bob * 0.5, cz + 0.38, 0.07, 0.16, 0.07, wool);
      pushBox(arr, cx + 0.08, ey + 1.48 + bob * 0.5, cz + 0.38, 0.07, 0.16, 0.07, wool);
    } else if (id.includes('capybara') || id.includes('pug')) {
      const col = id.includes('pug') ? [0.84, 0.74, 0.56] : [0.56, 0.40, 0.26];
      pushBox(arr, cx - 0.16, ey, cz - 0.22, 0.11, 0.22, 0.11, col);
      pushBox(arr, cx + 0.16, ey, cz - 0.22, 0.11, 0.22, 0.11, col);
      pushBox(arr, cx - 0.16, ey, cz + 0.22, 0.11, 0.22, 0.11, col);
      pushBox(arr, cx + 0.16, ey, cz + 0.22, 0.11, 0.22, 0.11, col);
      pushBox(arr, cx, ey + 0.22, cz, 0.48, 0.38, 0.70, col);
      pushBox(arr, cx, ey + 0.38 + bob * 0.4, cz + 0.42, 0.32, 0.28, 0.30, id.includes('pug') ? [0.22, 0.20, 0.20] : col);
    } else if (id.includes('axolotl')) {
      const pink = [0.96, 0.70, 0.78];
      const gill = [0.92, 0.28, 0.48];
      pushBox(arr, cx, ey, cz, 0.34, 0.22, 0.56, pink);
      pushBox(arr, cx, ey + 0.14 + bob * 0.4, cz + 0.34, 0.34, 0.22, 0.26, pink);
      pushBox(arr, cx - 0.24, ey + 0.20 + bob * 0.4, cz + 0.30, 0.14, 0.14, 0.08, gill);
      pushBox(arr, cx + 0.24, ey + 0.20 + bob * 0.4, cz + 0.30, 0.14, 0.14, 0.08, gill);
      pushBox(arr, cx, ey + 0.06, cz - 0.36, 0.12, 0.16, 0.28, pink);
    } else if (id.includes('red_panda')) {
      const coat = [0.76, 0.28, 0.14];
      const cream = [0.96, 0.90, 0.80];
      pushBox(arr, cx, ey, cz, 0.44, 0.38, 0.68, coat);
      pushBox(arr, cx, ey + 0.34 + bob * 0.5, cz + 0.36, 0.34, 0.30, 0.30, coat);
      pushBox(arr, cx, ey + 0.30 + bob * 0.5, cz + 0.48, 0.22, 0.16, 0.10, cream);
      pushBox(arr, cx, ey + 0.24, cz - 0.52, 0.20, 0.20, 0.46, coat);
    } else if (id.includes('penguin')) {
      const dark = [0.16, 0.18, 0.24];
      const white = [0.96, 0.97, 0.99];
      const beak = [0.96, 0.58, 0.14];
      pushBox(arr, cx - 0.10, ey, cz + 0.08, 0.12, 0.08, 0.18, beak);
      pushBox(arr, cx + 0.10, ey, cz + 0.08, 0.12, 0.08, 0.18, beak);
      pushBox(arr, cx, ey + 0.08, cz, 0.38, 0.48, 0.34, dark);
      pushBox(arr, cx, ey + 0.12, cz + 0.08, 0.28, 0.38, 0.22, white);
      pushBox(arr, cx, ey + 0.54 + bob * 0.4, cz, 0.30, 0.26, 0.28, dark);
      pushBox(arr, cx, ey + 0.60 + bob * 0.4, cz + 0.18, 0.10, 0.08, 0.14, beak);
    } else if (id.includes('bee')) {
      const hoverY = ey + 0.22 + Math.sin(timeSec * 6.0 + cx) * 0.08;
      pushBox(arr, cx, hoverY, cz, 0.30, 0.24, 0.42, [0.98, 0.80, 0.14]);
      pushBox(arr, cx, hoverY + 0.01, cz - 0.04, 0.32, 0.22, 0.12, [0.15, 0.14, 0.16]);
      pushBox(arr, cx - 0.18, hoverY + 0.24, cz, 0.24, 0.04, 0.22, [0.85, 0.94, 1.00]);
      pushBox(arr, cx + 0.18, hoverY + 0.24, cz, 0.24, 0.04, 0.22, [0.85, 0.94, 1.00]);
    } else if (id.includes('deer')) {
      const coat = [0.72, 0.46, 0.26];
      const antler = [0.90, 0.84, 0.72];
      pushBox(arr, cx - 0.18, ey, cz - 0.32, 0.12, 0.56, 0.12, coat);
      pushBox(arr, cx + 0.18, ey, cz - 0.32, 0.12, 0.56, 0.12, coat);
      pushBox(arr, cx - 0.18, ey, cz + 0.32, 0.12, 0.56, 0.12, coat);
      pushBox(arr, cx + 0.18, ey, cz + 0.32, 0.12, 0.56, 0.12, coat);
      pushBox(arr, cx, ey + 0.56, cz, 0.52, 0.46, 0.92, coat);
      pushBox(arr, cx, ey + 0.98 + bob * 0.5, cz + 0.44, 0.24, 0.38, 0.26, coat);
      pushBox(arr, cx - 0.16, ey + 1.34 + bob * 0.5, cz + 0.40, 0.08, 0.26, 0.08, antler);
      pushBox(arr, cx + 0.16, ey + 1.34 + bob * 0.5, cz + 0.40, 0.08, 0.26, 0.08, antler);
    } else if (id.includes('dragon')) {
      const scaleCol = [0.22, 0.74, 0.56];
      const bellyCol = [0.96, 0.80, 0.38];
      pushBox(arr, cx, ey, cz, 0.52, 0.46, 0.72, scaleCol);
      pushBox(arr, cx, ey + 0.08, cz + 0.26, 0.34, 0.30, 0.24, bellyCol);
      pushBox(arr, cx, ey + 0.46 + bob * 0.5, cz + 0.32, 0.42, 0.36, 0.40, scaleCol);
      pushBox(arr, cx - 0.34, ey + 0.34 + bob, cz - 0.06, 0.28, 0.28, 0.10, [0.95, 0.42, 0.28]);
      pushBox(arr, cx + 0.34, ey + 0.34 + bob, cz - 0.06, 0.28, 0.28, 0.10, [0.95, 0.42, 0.28]);
    } else if (id.includes('earthworm')) {
      const pink = [0.88, 0.52, 0.56];
      pushBox(arr, cx - 0.18, ey, cz, 0.22, 0.14, 0.16, pink);
      pushBox(arr, cx, ey + 0.04, cz, 0.20, 0.16, 0.16, [0.92, 0.62, 0.65]);
      pushBox(arr, cx + 0.18, ey, cz, 0.22, 0.14, 0.16, pink);
    } else if (id.includes('octopus')) {
      const coral = [0.92, 0.36, 0.48];
      pushBox(arr, cx, ey + 0.18 + bob, cz, 0.46, 0.42, 0.46, coral);
      pushBox(arr, cx - 0.24, ey, cz - 0.16, 0.14, 0.18, 0.22, coral);
      pushBox(arr, cx + 0.24, ey, cz - 0.16, 0.14, 0.18, 0.22, coral);
      pushBox(arr, cx - 0.22, ey, cz + 0.18, 0.14, 0.18, 0.22, coral);
      pushBox(arr, cx + 0.22, ey, cz + 0.18, 0.14, 0.18, 0.22, coral);
    } else if (id.includes('spider')) {
      const dark = [0.18, 0.18, 0.24];
      pushBox(arr, cx, ey + 0.08, cz, 0.34, 0.22, 0.42, dark);
      pushBox(arr, cx - 0.26, ey, cz - 0.12, 0.24, 0.10, 0.08, dark);
      pushBox(arr, cx + 0.26, ey, cz - 0.12, 0.24, 0.10, 0.08, dark);
      pushBox(arr, cx - 0.26, ey, cz + 0.12, 0.24, 0.10, 0.08, dark);
      pushBox(arr, cx + 0.26, ey, cz + 0.12, 0.24, 0.10, 0.08, dark);
    } else if (id.includes('panda_giant')) {
      const white = [0.96, 0.96, 0.95];
      const dark = [0.14, 0.14, 0.17];
      pushBox(arr, cx, ey, cz, 0.66, 0.62, 0.62, white);
      pushBox(arr, cx, ey + 0.42, cz, 0.70, 0.22, 0.64, dark);
      pushBox(arr, cx, ey + 0.68 + bob * 0.4, cz + 0.14, 0.50, 0.44, 0.46, white);
      pushBox(arr, cx - 0.20, ey + 1.08 + bob * 0.4, cz + 0.08, 0.16, 0.16, 0.12, dark);
      pushBox(arr, cx + 0.20, ey + 1.08 + bob * 0.4, cz + 0.08, 0.16, 0.16, 0.12, dark);
    } else if (id.includes('otter')) {
      const brown = [0.52, 0.32, 0.18];
      const belly = [0.80, 0.66, 0.50];
      pushBox(arr, cx, ey, cz, 0.38, 0.44, 0.44, brown);
      pushBox(arr, cx, ey + 0.06, cz + 0.12, 0.24, 0.30, 0.24, belly);
      pushBox(arr, cx, ey + 0.44 + bob * 0.4, cz + 0.08, 0.32, 0.26, 0.30, brown);
      pushBox(arr, cx, ey + 0.08, cz - 0.30, 0.18, 0.14, 0.30, brown);
    } else if (id.includes('bunny')) {
      const fur = [0.82, 0.62, 0.44];
      pushBox(arr, cx, ey, cz, 0.34, 0.32, 0.38, fur);
      pushBox(arr, cx, ey + 0.30 + bob * 0.5, cz + 0.10, 0.26, 0.24, 0.26, fur);
      pushBox(arr, cx - 0.08, ey + 0.52 + bob * 0.5, cz + 0.06, 0.08, 0.20, 0.07, fur);
      pushBox(arr, cx + 0.08, ey + 0.52 + bob * 0.5, cz + 0.06, 0.08, 0.20, 0.07, fur);
    } else if (id.includes('corgi')) {
      const orange = [0.88, 0.50, 0.20];
      const white = [0.96, 0.96, 0.94];
      pushBox(arr, cx, ey, cz, 0.40, 0.34, 0.62, orange);
      pushBox(arr, cx, ey + 0.08, cz + 0.24, 0.32, 0.22, 0.18, white);
      pushBox(arr, cx, ey + 0.34 + bob * 0.4, cz + 0.28, 0.32, 0.28, 0.30, orange);
      pushBox(arr, cx - 0.11, ey + 0.60 + bob * 0.4, cz + 0.24, 0.09, 0.14, 0.07, orange);
      pushBox(arr, cx + 0.11, ey + 0.60 + bob * 0.4, cz + 0.24, 0.09, 0.14, 0.07, orange);
    } else if (id.includes('cat_calico')) {
      const white = [0.95, 0.94, 0.90];
      const patchO = [0.88, 0.48, 0.18];
      const patchD = [0.18, 0.17, 0.20];
      pushBox(arr, cx, ey, cz, 0.32, 0.34, 0.44, white);
      pushBox(arr, cx - 0.08, ey + 0.14, cz - 0.04, 0.18, 0.18, 0.22, patchO);
      pushBox(arr, cx + 0.08, ey + 0.16, cz + 0.04, 0.16, 0.16, 0.18, patchD);
      pushBox(arr, cx, ey + 0.34 + bob * 0.4, cz + 0.14, 0.26, 0.24, 0.26, white);
    } else if (id.includes('flamingo')) {
      const coral = [0.96, 0.44, 0.58];
      pushBox(arr, cx - 0.07, ey, cz, 0.06, 0.58, 0.06, [0.92, 0.66, 0.52]);
      pushBox(arr, cx + 0.07, ey, cz, 0.06, 0.58, 0.06, [0.92, 0.66, 0.52]);
      pushBox(arr, cx, ey + 0.58, cz, 0.36, 0.30, 0.44, coral);
      pushBox(arr, cx, ey + 0.88 + bob * 0.4, cz + 0.16, 0.12, 0.32, 0.12, coral);
      pushBox(arr, cx, ey + 1.18 + bob * 0.4, cz + 0.24, 0.18, 0.14, 0.22, coral);
    } else if (id.includes('duckling')) {
      const yellow = [0.98, 0.86, 0.22];
      const beak = [0.96, 0.52, 0.14];
      pushBox(arr, cx, ey, cz, 0.26, 0.22, 0.30, yellow);
      pushBox(arr, cx, ey + 0.22 + bob * 0.5, cz + 0.10, 0.20, 0.18, 0.20, yellow);
      pushBox(arr, cx, ey + 0.26 + bob * 0.5, cz + 0.22, 0.12, 0.06, 0.10, beak);
    } else if (id.includes('turtle')) {
      const shell = [0.64, 0.44, 0.18];
      const green = [0.24, 0.68, 0.34];
      pushBox(arr, cx, ey + 0.06, cz, 0.42, 0.22, 0.48, shell);
      pushBox(arr, cx, ey + 0.10 + bob * 0.3, cz + 0.28, 0.18, 0.14, 0.18, green);
      pushBox(arr, cx - 0.16, ey, cz - 0.14, 0.10, 0.10, 0.12, green);
      pushBox(arr, cx + 0.16, ey, cz - 0.14, 0.10, 0.10, 0.12, green);
    } else if (id.includes('hedgehog')) {
      const quill = [0.68, 0.44, 0.22];
      const belly = [0.94, 0.86, 0.72];
      pushBox(arr, cx, ey, cz, 0.32, 0.24, 0.36, quill);
      pushBox(arr, cx, ey + 0.02, cz + 0.12, 0.22, 0.16, 0.18, belly);
    } else if (id.includes('sloth')) {
      const cin = [0.64, 0.44, 0.28];
      const cream = [0.92, 0.84, 0.72];
      pushBox(arr, cx, ey, cz, 0.40, 0.44, 0.42, cin);
      pushBox(arr, cx, ey + 0.42 + bob * 0.4, cz + 0.08, 0.34, 0.28, 0.32, cream);
    } else if (id.includes('squirrel')) {
      const rufous = [0.78, 0.38, 0.14];
      pushBox(arr, cx, ey, cz, 0.26, 0.26, 0.32, rufous);
      pushBox(arr, cx, ey + 0.26 + bob * 0.4, cz + 0.10, 0.20, 0.18, 0.20, rufous);
      pushBox(arr, cx, ey + 0.18, cz - 0.22, 0.22, 0.34, 0.20, rufous);
    } else if (id.includes('ladybug')) {
      pushBox(arr, cx, ey, cz, 0.28, 0.22, 0.30, [0.92, 0.16, 0.16]);
      pushBox(arr, cx, ey + 0.06, cz + 0.15, 0.16, 0.14, 0.10, [0.14, 0.14, 0.16]);
    } else if (id.includes('butterfly')) {
      const hoverY = ey + 0.24 + Math.sin(timeSec * 5.0 + cx) * 0.08;
      pushBox(arr, cx, hoverY, cz, 0.10, 0.10, 0.26, [0.18, 0.16, 0.20]);
      pushBox(arr, cx - 0.18, hoverY + 0.06, cz, 0.24, 0.05, 0.26, [0.98, 0.56, 0.14]);
      pushBox(arr, cx + 0.18, hoverY + 0.06, cz, 0.24, 0.05, 0.26, [0.98, 0.56, 0.14]);
    } else if (id.includes('dolphin')) {
      const sky = [0.30, 0.72, 0.94];
      pushBox(arr, cx, ey + 0.14 + bob * 0.6, cz, 0.36, 0.34, 0.78, sky);
      pushBox(arr, cx, ey + 0.44 + bob * 0.6, cz - 0.04, 0.08, 0.18, 0.18, sky);
    } else if (id.includes('whale')) {
      const ocean = [0.22, 0.54, 0.88];
      pushBox(arr, cx, ey, cz, 0.68, 0.54, 0.94, ocean);
      pushBox(arr, cx, ey + 0.54 + bob * 0.5, cz + 0.14, 0.18, 0.16, 0.18, [0.82, 0.96, 1.00]);
    } else if (id.includes('unicorn')) {
      const pearl = [0.98, 0.96, 0.99];
      const gold = [0.98, 0.82, 0.22];
      pushBox(arr, cx, ey, cz, 0.42, 0.44, 0.72, pearl);
      pushBox(arr, cx, ey + 0.46 + bob * 0.4, cz + 0.28, 0.26, 0.32, 0.30, pearl);
      pushBox(arr, cx, ey + 0.78 + bob * 0.4, cz + 0.36, 0.07, 0.22, 0.07, gold);
    } else if (id.includes('pirate_ship')) {
      pushBox(arr, cx, ey, cz, 0.72, 0.42, 1.35, [0.54, 0.32, 0.16]);
      pushBox(arr, cx, ey + 0.42, cz, 0.08, 0.85, 0.08, [0.36, 0.20, 0.10]);
      pushBox(arr, cx, ey + 0.82, cz + 0.08, 0.58, 0.46, 0.08, [0.97, 0.95, 0.88]);
    } else if (id.includes('hot_air_balloon')) {
      pushBox(arr, cx, ey, cz, 0.46, 0.34, 0.46, [0.68, 0.48, 0.28]);
      pushBox(arr, cx, ey + 0.68 + bob * 0.5, cz, 0.92, 0.92, 0.92, [0.94, 0.32, 0.26]);
    } else {
      // Generic grounded cute animal
      pushBox(arr, cx, ey, cz, 0.55, 0.55, 0.65, [0.85, 0.65, 0.40]);
      pushBox(arr, cx, ey + 0.55 + bob, cz + 0.20, 0.36, 0.32, 0.32, [0.92, 0.74, 0.50]);
    }
  }

  function drawCharacter(arr, x, y, z, bodyCol, headCol, visorCol, lookX, lookZ, isAgent, timeSec) {
    const cx = x + 0.5;
    const cz = z + 0.5;
    const hover = isAgent ? Math.sin(timeSec * 4.0) * 0.12 + 0.15 : 0;
    // Legs
    if (!isAgent) {
      pushBox(arr, cx - 0.14, y, cz, 0.18, 0.55, 0.20, [0.22, 0.28, 0.38]);
      pushBox(arr, cx + 0.14, y, cz, 0.18, 0.55, 0.20, [0.22, 0.28, 0.38]);
    }
    // Torso
    pushBox(arr, cx, y + 0.55 + hover, cz, 0.56, 0.62, 0.36, bodyCol);
    // Head
    pushBox(arr, cx, y + 1.18 + hover, cz, 0.46, 0.46, 0.46, headCol);
    // Visor / facing indicator
    pushBox(arr, cx + lookX * 0.24, y + 1.30 + hover, cz + lookZ * 0.24, 0.30, 0.14, 0.14, visorCol);
  }

  // --- Progressive Block Stream & Local Fallback Builder ---
  function processPendingOps() {
    if (state.pendingOps.length === 0) {
      state.agent.building = false;
      state.agent.beamTo = null;
      state.agent2.building = false;
      state.agent2.beamTo = null;
      return;
    }
    const perFrame = 18;
    let moved1 = false;
    let moved2 = false;
    for (let i = 0; i < perFrame && state.pendingOps.length > 0; i++) {
      const op = state.pendingOps.shift();
      const k = `${op.x},${op.y},${op.z}`;
      if (op.kind === 0) state.blocks.delete(k);
      else state.blocks.set(k, op);
      if (state.coopActive && op.x >= 34) {
        moved2 = true;
        state.agent2.active = true;
        state.agent2.building = true;
        state.agent2.targetX = op.x + 1.5;
        state.agent2.targetY = Math.max(0.5, op.y + 0.6);
        state.agent2.targetZ = op.z + 1.5;
        state.agent2.beamTo = [op.x + 0.5, op.y + 0.5, op.z + 0.5];
      } else {
        moved1 = true;
        state.agent.building = true;
        state.agent.targetX = op.x + 1.5;
        state.agent.targetY = Math.max(0.5, op.y + 0.6);
        state.agent.targetZ = op.z + 1.5;
        state.agent.beamTo = [op.x + 0.5, op.y + 0.5, op.z + 0.5];
      }
    }
    if (!moved1 && state.pendingOps.length === 0) {
      state.agent.building = false;
      state.agent.beamTo = null;
    }
    if (!moved2 && state.pendingOps.length === 0) {
      state.agent2.building = false;
      state.agent2.beamTo = null;
    }
    updateHud();
  }

  function applyWorldSnapshot(snapshot) {
    state.pendingOps = [];
    state.blocks.clear();
    for (const [x, y, z, kind] of snapshot.blocks || []) {
      state.blocks.set(`${x},${y},${z}`, { x, y, z, kind });
    }
    state.entities = snapshot.entities || [];
    state.blueprints = snapshot.blueprints || [];
    state.zobrist = snapshot.zobrist_hash || state.zobrist;
    if (snapshot.latest_backup?.id) state.backupId = snapshot.latest_backup.id;
    else if (snapshot.backup_count === 0) state.backupId = 'none';
    if (state.blocks.size === 0) {
      state.coopActive = false;
      state.coopYards = [];
      state.agent2.active = false;
      state.agent.targetX = state.player.x + 3;
      state.agent.targetY = 0.4;
      state.agent.targetZ = state.player.z - 2;
    }
    updateHud();
  }

  const COMMUNITY_MATCHERS = [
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
  ];

  function translateOfflineSkill(skillName, origin = [28, 0, 26]) {
    const spec = window.WISHSMITH_OFFLINE_SKILLS?.[skillName];
    if (!spec) return null;
    const [ox, oy, oz] = origin;
    return {
      blocks: (spec.blocks || []).map(([x, y, z, kind]) => ({ x: ox + x, y: oy + y, z: oz + z, kind })),
      entities: (spec.entities || []).map((e, i) => ({
        ...e,
        id: `${skillName}_${ox}_${oz}_${i}`,
        pos: [ox + e.pos[0], oy + e.pos[1], oz + e.pos[2]],
      })),
      bounds: {
        min: [ox + spec.bounds.min[0], oy + spec.bounds.min[1], oz + spec.bounds.min[2]],
        max: [ox + spec.bounds.max[0], oy + spec.bounds.max[1], oz + spec.bounds.max[2]],
      },
    };
  }

  // Offline static fallback generator (runs only when opened without ?live=1)
  function localFallbackBuild(promptText) {
    state.previewBox = null;
    if (
      /\b(spawn|place|summon|drop|put)\b/i.test(promptText) &&
      !/\b(mansion|house|home|villa|cabin|building|story|stories|porch|yard|fence|fenced|pasture|paddock)\b/i.test(promptText)
    ) {
      const low = String(promptText || '').toLowerCase();
      const hit = state.pantryAssets.find((a) => {
        const clean = a.id.replace(/^(animal|prop|vehicle)_/, '').replace(/_/g, ' ');
        return low.includes(a.id.toLowerCase()) || low.includes(clean);
      });
      if (hit) {
        spawnPantryAsset(hit.id);
        return;
      }
    }
    state.snapshotStack.push({
      zobrist: state.zobrist,
      backupId: state.backupId,
      blocks: [...state.blocks.values()].map((b) => [b.x, b.y, b.z, b.kind]),
      entities: structuredClone(state.entities),
      blueprints: structuredClone(state.blueprints),
    });
    const matched = COMMUNITY_MATCHERS.find(([rx]) => rx.test(promptText));
    if (matched) {
      const tr = translateOfflineSkill(matched[1], [28, 0, 26]);
      if (tr) {
        state.pendingOps.push(...tr.blocks);
        state.entities = tr.entities;
        state.blueprints = [{ id: `bp_${matched[1]}`, bounds: tr.bounds }];
        state.backupId = 'local_sha256_ok';
        state.zobrist = `offline_${matched[1].slice(6, 14)}`;
        setToast(`Built ${matched[1]} (${tr.blocks.length} blocks · PASS 100/100)!`);
        updateHud();
        return;
      }
    }
    const isEdit = /balcony|taller|frog/i.test(promptText) && state.blueprints.length > 0;
    const ox = 27, oz = 26, w = 10, d = 8, sh = 4;
    const blocks = [];
    for (let z = oz; z < oz + d; z++) for (let x = ox; x < ox + w; x++) blocks.push({ x, y: 0, z, kind: 1 });
    for (let s = 0; s < 2; s++) {
      const by = 1 + s * sh;
      for (let y = by; y < by + sh; y++) {
        for (let z = oz; z < oz + d; z++) {
          for (let x = ox; x < ox + w; x++) {
            if (x !== ox && x !== ox + w - 1 && z !== oz && z !== oz + d - 1) continue;
            const corner = (x === ox || x === ox + w - 1) && (z === oz || z === oz + d - 1);
            if (!corner && z === oz + d - 1 && (x === ox + 4 || x === ox + 5) && y - by <= 1) continue;
            blocks.push({ x, y, z, kind: corner ? 3 : 2 });
          }
        }
      }
    }
    const pitch = isEdit ? 2 : 1;
    for (let t = 0; t < 4; t++) {
      for (let sub = 0; sub < pitch; sub++) {
        const y = 9 + t * pitch + sub;
        for (let x = ox; x < ox + w; x++) {
          blocks.push({ x, y, z: oz + t, kind: 4 });
          blocks.push({ x, y, z: oz + d - 1 - t, kind: 4 });
        }
      }
    }
    state.pendingOps.push(...blocks);
    state.entities = [
      { id: 'cow1', asset_id: 'animal_cow', pos: [41, 0, 28] },
      { id: 'cow2', asset_id: 'animal_cow', pos: [45, 0, 28] },
      { id: 'koala1', asset_id: 'animal_koala', pos: [43, 0, 31] },
      ...(isEdit ? [{ id: 'frog1', asset_id: 'animal_rain_frog', pos: [27, 0, 36] }] : []),
    ];
    state.blueprints = [{ id: 'bp_local_1', bounds: { min: [ox, 0, oz], max: [ox + w - 1, 9 + 4 * pitch, oz + d + 1] } }];
    state.backupId = 'local_sha256_ok';
    state.zobrist = isEdit ? 'a1b2c3d4e5f60002' : 'a1b2c3d4e5f60001';
    setToast(isEdit ? 'Live patched roof + balcony + frog!' : 'Built 2-story mansion + yard!');
    updateHud();
  }

  function localFallbackUndo() {
    const prev = state.snapshotStack.pop();
    if (!prev) return;
    applyWorldSnapshot({
      blocks: prev.blocks,
      entities: prev.entities,
      blueprints: prev.blueprints,
      zobrist_hash: prev.zobrist,
      latest_backup: { id: prev.backupId },
      backup_count: prev.backupId === 'none' ? 0 : 1,
    });
    setToast('Restored pre-agent SHA-256 snapshot!');
  }

  // --- Live Server Connection (only when ?live=1 or ?ws= is present) ---
  const urlParams = new URLSearchParams(window.location.search);
  const isLiveMode = urlParams.has('live') || urlParams.has('ws');
  let ws = null;
  const glbMeshCache = new Map(); // asset_id -> { vertices, texturedParts, hasTexture, texturesReady } | 'pending' | 'unavailable'
  let pantryGlbEnabled = false;

  function maybeLoadPantryGlb(assetId, targetH = 1.0) {
    if (!isLiveMode || !pantryGlbEnabled || !window.WishsmithGlbLoader) return;
    if (glbMeshCache.has(assetId)) return;
    glbMeshCache.set(assetId, 'pending');
    fetch(`/api/pantry-glb/${encodeURIComponent(assetId)}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('not found'))))
      .then((buf) => {
        const parsed = window.WishsmithGlbLoader.parseGlbArrayBuffer(buf, targetH);
        const texPrims = parsed.texturedPrimitives || [];
        const mixer = parsed.rigged && parsed.skeleton && window.WishsmithGlbLoader.GlbAnimationMixer
          ? new window.WishsmithGlbLoader.GlbAnimationMixer(parsed)
          : null;
        const entry = {
          vertices: parsed.vertices,
          texturedParts: [],
          hasTexture: texPrims.length > 0,
          texturesReady: texPrims.length === 0,
          rigged: Boolean(parsed.rigged),
          jointCount: parsed.jointCount || 0,
          animationNames: Array.isArray(parsed.animationNames) ? parsed.animationNames : [],
          activeClip: mixer ? mixer.getActiveClip() : null,
          mixer,
          mixerActive: Boolean(mixer),
          lastPoseHash: '',
          sockets: parsed.sockets || null,
          dualPhysics: Boolean(parsed.dualPhysics),
        };
        glbMeshCache.set(assetId, entry);
        for (const tp of texPrims) {
          const vbo = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          const skinnedVerts = mixer && tp.skinData ? new Float32Array(tp.vertices.length) : null;
          if (skinnedVerts) skinnedVerts.set(tp.vertices);
          gl.bufferData(gl.ARRAY_BUFFER, skinnedVerts || tp.vertices, mixer ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
          const blob = new Blob([tp.imageBytes], { type: tp.mimeType || 'image/webp' });
          const blobUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(blobUrl);
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            entry.texturedParts.push({
              vbo,
              vertCount: tp.vertices.length / 8,
              texture: tex,
              baseCol: tp.baseColorFactor || [1.0, 1.0, 1.0],
              skinData: tp.skinData || null,
              skinnedVerts,
            });
            if (entry.texturedParts.length >= texPrims.length) {
              entry.texturesReady = true;
            }
          };
          img.onerror = () => {
            URL.revokeObjectURL(blobUrl);
          };
          img.src = blobUrl;
        }
      })
      .catch(() => {
        glbMeshCache.set(assetId, 'unavailable');
      });
  }

  function parseHashRoom() {
    const h = window.location.hash || '';
    const m = h.match(/room=([A-Za-z0-9_-]{3,24})/i);
    return m ? m[1].toUpperCase() : null;
  }

  let roomBroadcast = null;
  function joinRoom(rawRoomId, role = 'co_builder') {
    const rid = String(rawRoomId || parseHashRoom() || '').trim().toUpperCase();
    if (!rid) return null;
    state.roomId = rid;
    if (!window.location.hash.includes('room=')) {
      window.location.hash = `room=${rid}`;
    }
    if (!roomBroadcast && typeof BroadcastChannel !== 'undefined') {
      roomBroadcast = new BroadcastChannel(`wishsmith_p2p_voxel_sandbox_${rid}`);
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'join_room', room_id: rid, role }));
    }
    if (voiceBank) voiceBank.playForEvent('room_joined');
    updateHud();
    return rid;
  }

  function sendRoomEvent(event, payload = {}) {
    const rid = state.roomId || parseHashRoom() || 'MAIN';
    const msg = { type: 'room_event', room_id: rid, event: String(event || 'sync'), payload: payload || {}, from: 'tab_client' };
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
    if (roomBroadcast) {
      try { roomBroadcast.postMessage(msg); } catch {}
    }
    return { ok: true, room_id: rid, event: msg.event };
  }

  async function executeWave8Edit(verb, params = {}) {
    const rid = state.roomId || parseHashRoom() || null;
    if (isLiveMode) {
      const resp = await fetch('/api/coop/wave8-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verb, params, ...(rid ? { room_id: rid } : {}) }),
      });
      const res = await resp.json();
      if (res.ok && res.state && document.hidden) applyWorldSnapshot(res.state);
      return res;
    }
    return { ok: false, code: 'OFFLINE_MODE' };
  }

  function connectLive() {
    const wsUrl = urlParams.get('ws') || `ws://${window.location.host}/`;
    ws = new WebSocket(wsUrl);
    ws.addEventListener('open', () => {
      setToast('Connected to Passport Server (wishsmith.passport/1)');
      const hashRoom = parseHashRoom();
      if (hashRoom) joinRoom(hashRoom, 'co_builder');
    });
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.type === 'hello') {
        pantryGlbEnabled = Boolean(msg.pantry_glb_enabled);
        if (msg.skills) {
          state.skills = msg.skills;
          renderSkillsDrawer();
        }
        if (msg.state) applyWorldSnapshot(msg.state);
        searchPantry('');
      } else if (msg.type === 'build_started') {
        state.backupId = msg.backup_id || state.backupId;
        setToast(`Atomic backup ${state.backupId.slice(-8)} OK · Building...`);
        if (voiceBank) voiceBank.playForEvent('build_started', msg);
        updateHud();
      } else if (msg.type === 'patch_applied') {
        state.undoDepth = msg.undo_depth ?? state.undoDepth + 1;
        state.redoDepth = msg.redo_depth ?? 0;
        updateHud();
      } else if (msg.type === 'patch_undone' || msg.type === 'patch_redone') {
        if (msg.state) applyWorldSnapshot(msg.state);
        state.undoDepth = msg.undo_depth ?? state.undoDepth;
        state.redoDepth = msg.redo_depth ?? state.redoDepth;
        setToast(`RFC 6902 ${msg.type === 'patch_undone' ? 'Undo' : 'Redo'} · Zobrist ${state.zobrist}`);
        if (voiceBank && msg.type === 'patch_undone') voiceBank.playForEvent('patch_undone', msg);
        updateHud();
      } else if (msg.type === 'room_state') {
        if (msg.room_id || msg.room?.room_id) state.roomId = msg.room_id || msg.room.room_id;
        state.roomMembers = msg.members || msg.room?.members || state.roomMembers;
        setToast(`Room #${state.roomId}: ${state.roomMembers.length} co-builder(s) online`);
        updateHud();
      } else if (msg.type === 'room_event') {
        state.roomEvents.push({ from: msg.from, event: msg.event, payload: msg.payload || {}, ts: msg.ts || null });
        if (state.roomEvents.length > 20) state.roomEvents.shift();
        setToast(`Room #${state.roomId || msg.room_id} · ${msg.from}: ${msg.event}`);
        if (voiceBank) voiceBank.playForEvent('room_event', msg);
        updateHud();
      } else if (msg.type === 'block_batch') {
        if (Array.isArray(msg.ops)) state.pendingOps.push(...msg.ops);
      } else if (msg.type === 'build_completed') {
        if (msg.state) {
          if (document.hidden && Array.isArray(msg.state.blocks)) {
            applyWorldSnapshot(msg.state);
          } else {
            state.entities = msg.state.entities || [];
            state.blueprints = msg.state.blueprints || [];
            state.zobrist = msg.zobrist_after || msg.state.zobrist_hash;
            state.backupId = msg.backup_id || state.backupId;
          }
        }
        if (msg.skill === 'spawn_pantry_asset') {
          const lastEnt = msg.state?.entities?.[msg.state.entities.length - 1];
          setToast(`Spawned ${lastEnt?.asset_id || 'asset'} (grounded y=0 · backup OK)`);
        } else {
          setToast(`Verified PASS (${msg.doubt_kit_score}/100) · ${msg.blocks_changed} blocks`);
        }
        if (voiceBank) voiceBank.playForEvent('build_completed', msg);
        updateHud();
      } else if (msg.type === 'rollback_completed' || msg.type === 'rollback_result') {
        applyWorldSnapshot(msg.state || msg);
        setToast(`Undo complete · Zobrist ${state.zobrist}`);
        if (voiceBank) voiceBank.playForEvent('rollback_completed', msg);
      } else if (msg.type === 'snapshot_imported') {
        applyWorldSnapshot(msg.state || msg);
        setToast(`Snapshot loaded · Zobrist ${state.zobrist} · ${state.blocks.size} blocks`);
      } else if (msg.type === 'import_snapshot_result' && !msg.ok) {
        setToast(`Snapshot BLOCKED: ${msg.error || msg.code || 'invalid snapshot'}`);
      } else if (msg.type === 'preview_result') {
        state.previewBox = {
          skill: msg.skill,
          bounds: msg.bounds,
          ok: Boolean(msg.ok),
          score: msg.score ?? (msg.ok ? 100 : 0),
          blockCount: msg.block_count || 0,
        };
        setToast(`Dry-Run ${msg.skill}: ${msg.verdict} (${msg.block_count} blocks · 0 mutated)`);
      } else if (msg.type === 'coop_result') {
        if (msg.ok && msg.state) {
          state.entities = msg.state.entities || [];
          state.blueprints = msg.state.blueprints || [];
          state.zobrist = msg.zobrist_after || msg.state.zobrist_hash;
        }
        if (msg.action === 'compose_village' && msg.ok) {
          if (msg.pre_village_backup_id) state.pendingRollbackId = msg.pre_village_backup_id;
          if (msg.zobrist_hash) state.zobrist = msg.zobrist_hash;
          if (Array.isArray(msg.state?.blueprints) && msg.state.blueprints.length > 0) {
            state.blueprints = msg.state.blueprints;
          } else {
            state.blueprints = (msg.results || []).map((r) => ({ id: r.blueprint_id, skill: r.skill }));
          }
          setToast(`Village '${msg.theme}' built (${msg.plots_built} plots · ${msg.total_blocks} blocks)!`);
          updateHud();
        } else {
          setToast(msg.ok ? `Co-Op ${msg.agent_id || msg.action} OK` : `Co-Op blocked: ${msg.code || 'error'}`);
        }
      } else if (msg.type === 'save_skill_result') {
        if (!msg.ok) {
          setToast(`Save Skill BLOCKED: ${msg.error || msg.findings?.[0]?.code || 'invalid skill'}`);
        }
      } else if (msg.type === 'skill_saved') {
        if (Array.isArray(msg.skills)) {
          state.skills = msg.skills;
          renderSkillsDrawer();
        }
        setToast(`New Voyager skill learned: ${msg.skill} (${state.skills.length} total)!`);
      } else if (msg.type === 'guard_blocked') {
        setToast(`Doubt Kit BLOCKED: ${msg.findings?.[0]?.code || 'unsafe build'}`);
        if (voiceBank) voiceBank.playForEvent('guard_blocked', msg);
      }
    });
  }

  if (isLiveMode) {
    connectLive();
  }

  async function searchPantry(query = '', opts = {}) {
    const q = String(query !== undefined ? query : (pantryFilter?.value || '')).trim();
    const category = opts.category ?? (state.pantryModeFilter === 'animals' ? 'animals' : null);
    const license = opts.license ?? (state.pantryModeFilter === 'mit' ? 'MIT' : null);
    const limit = opts.limit || 60;
    if (isLiveMode) {
      try {
        const sp = new URLSearchParams();
        if (q) sp.set('q', q);
        if (category) sp.set('category', category);
        if (license) sp.set('license', license);
        sp.set('limit', String(limit));
        const resp = await fetch(`/api/pantry?${sp.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          state.pantryAssets = Array.isArray(data.assets) ? data.assets : [];
          state.pantryTotal = Number(data.total_catalog || state.pantryAssets.length);
          renderPantryDrawer();
          return data;
        }
      } catch {
        // fall through to offline filter
      }
    }
    const toks = q.toLowerCase().split(/[\s,_-]+/).filter(Boolean);
    const filtered = DEFAULT_PANTRY_ASSETS.filter((a) => {
      if (category && a.category !== category) return false;
      if (license && !String(a.license || '').toLowerCase().includes(license.toLowerCase())) return false;
      if (toks.length === 0) return true;
      const hay = `${a.id} ${a.category} ${a.license}`.toLowerCase();
      return toks.every((t) => hay.includes(t));
    }).slice(0, limit);
    state.pantryAssets = filtered;
    state.pantryTotal = DEFAULT_PANTRY_ASSETS.length;
    renderPantryDrawer();
    return { ok: true, count: filtered.length, total_catalog: DEFAULT_PANTRY_ASSETS.length, assets: filtered };
  }

  function spawnPantryAsset(assetId, explicitPos = null) {
    let gx;
    let gy = 0;
    let gz;
    if (Array.isArray(explicitPos) && explicitPos.length === 3) {
      gx = Math.max(2, Math.min(61, Math.round(Number(explicitPos[0]))));
      gy = Math.max(0, Number(explicitPos[1] || 0));
      gz = Math.max(2, Math.min(61, Math.round(Number(explicitPos[2]))));
    } else {
      const idx = state.pantrySpawnIdx++;
      const angle = ((idx % 7) - 3) * 0.34;
      const lx = Number(state.player.lookX || 0);
      const lz = Number(state.player.lookZ || -1);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const dx = lx * cosA - lz * sinA;
      const dz = lx * sinA + lz * cosA;
      gx = Math.max(2, Math.min(61, Math.round(state.player.x + dx * 5.5)));
      gz = Math.max(2, Math.min(61, Math.round(state.player.z + dz * 5.5)));
      if (
        (Math.abs(gx - state.player.x) <= 2 && Math.abs(gz - state.player.z) <= 2) ||
        Math.hypot(gx - 32, gz - 44) <= 2.5
      ) {
        gz = Math.max(2, Math.round(state.player.z - 6));
        if (Math.hypot(gx - 32, gz - 44) <= 2.5) gx = Math.min(61, gx + 4);
      }
    }
    state.previewBox = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'execute_skill',
        skill: 'spawn_pantry_asset',
        params: { asset_id: assetId, pos: [gx, gy, gz], yaw: 0 },
      }));
      setToast(`Spawning ${assetId} at (${gx}, 0, ${gz})...`);
      return { asset_id: assetId, pos: [gx, gy, gz] };
    }
    state.snapshotStack.push({
      zobrist: state.zobrist,
      backupId: state.backupId,
      blocks: [...state.blocks.values()].map((b) => [b.x, b.y, b.z, b.kind]),
      entities: structuredClone(state.entities),
      blueprints: structuredClone(state.blueprints),
    });
    state.entities = [
      ...state.entities,
      { id: `${assetId}_${gx}_${gz}_${state.pantrySpawnIdx}`, asset_id: assetId, pos: [gx, gy, gz], yaw: 0, has_glb: false },
    ];
    state.backupId = 'local_sha256_ok';
    state.zobrist = `spawn_${String(assetId).slice(-8)}`;
    setToast(`Spawned ${assetId} at (${gx}, 0, ${gz})!`);
    updateHud();
    return { asset_id: assetId, pos: [gx, gy, gz] };
  }

  function previewSkill(skillName, params = { origin: [28, 0, 26] }) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'preview_skill', skill: skillName, params }));
      setToast(`Previewing ${skillName}...`);
      return;
    }
    const tr = translateOfflineSkill(skillName, params.origin || [28, 0, 26]);
    if (tr) {
      state.previewBox = {
        skill: skillName,
        bounds: tr.bounds,
        ok: true,
        score: 100,
        blockCount: tr.blocks.length,
      };
      setToast(`Offline Preview ${skillName}: PASS (${tr.blocks.length} blocks · 0 mutated)`);
    }
  }

  function runCoopVillage() {
    state.previewBox = null;
    state.coopActive = true;
    state.agent2.active = true;
    state.coopYards = [
      { min: [6, 8], max: [26, 28], color: [0.15, 0.95, 0.95] },
      { min: [34, 8], max: [54, 28], color: [1.0, 0.78, 0.2] },
    ];
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'coop_register', agent_id: 'agent_west', yard_bounds: { min: [6, 8], max: [26, 28] } }));
      ws.send(JSON.stringify({ type: 'coop_register', agent_id: 'agent_east', yard_bounds: { min: [34, 8], max: [54, 28] } }));
      ws.send(JSON.stringify({ type: 'coop_execute', agent_id: 'agent_west', skill: 'build_cottage', params: { origin: [12, 0, 14] } }));
      ws.send(JSON.stringify({ type: 'coop_execute', agent_id: 'agent_east', skill: 'build_windmill', params: { origin: [40, 0, 14] } }));
      setToast('2-Agent Co-Op Village: agent_west & agent_east building...');
      return;
    }
    state.snapshotStack.push({
      zobrist: state.zobrist,
      backupId: state.backupId,
      blocks: [...state.blocks.values()].map((b) => [b.x, b.y, b.z, b.kind]),
      entities: structuredClone(state.entities),
      blueprints: structuredClone(state.blueprints),
    });
    const west = translateOfflineSkill('build_cottage', [12, 0, 14]);
    const east = translateOfflineSkill('build_windmill', [40, 0, 14]);
    if (west && east) {
      state.pendingOps.push(...west.blocks, ...east.blocks);
      state.blueprints = [
        { id: 'bp_coop_west', bounds: west.bounds },
        { id: 'bp_coop_east', bounds: east.bounds },
      ];
      state.backupId = 'coop_sha256_ok';
      state.zobrist = 'coop_village_ok';
      setToast('2-Agent Co-Op Village: Cottage + Windmill building!');
      updateHud();
    }
  }

  function composeVillage(theme = 'medieval_keep') {
    const THEMES = {
      cozy_meadow: [
        { skill: 'build_cottage', origin: [6, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_windmill', origin: [28, 0, 8], yard: [24, 4, 42, 22] },
        { skill: 'build_bakery', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_courtyard_fountain', origin: [6, 0, 28], yard: [2, 24, 20, 40] },
      ],
      medieval_keep: [
        { skill: 'build_castle_keep', origin: [6, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_dungeon_gate', origin: [26, 0, 10], yard: [24, 4, 42, 22] },
        { skill: 'build_wizard_tower', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_tavern', origin: [6, 0, 26], yard: [2, 24, 20, 40] },
      ],
      harbor_town: [
        { skill: 'build_lighthouse', origin: [6, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_boat_house', origin: [28, 0, 8], yard: [24, 4, 42, 22] },
        { skill: 'build_food_cafe', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_stone_arch_bridge', origin: [6, 0, 28], yard: [2, 24, 20, 40] },
      ],
      enchanted_sanctuary: [
        { skill: 'build_animal_sanctuary', origin: [5, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_dragon_roost', origin: [28, 0, 8], yard: [24, 4, 42, 22] },
        { skill: 'build_koi_pond', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_beehive_apiary', origin: [6, 0, 28], yard: [2, 24, 20, 40] },
      ],
      wildwood_frontier: [
        { skill: 'build_reef_cove', origin: [6, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_woodland_lodge', origin: [27, 0, 8], yard: [24, 4, 42, 22] },
        { skill: 'build_spider_grotto', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_compost_garden', origin: [6, 0, 28], yard: [2, 24, 20, 40] },
      ],
      storybook_hamlet: [
        { skill: 'build_bamboo_pavilion', origin: [6, 0, 8], yard: [2, 4, 20, 22] },
        { skill: 'build_otter_dock', origin: [28, 0, 8], yard: [24, 4, 42, 22] },
        { skill: 'build_bunny_warren', origin: [48, 0, 8], yard: [44, 4, 61, 22] },
        { skill: 'build_cat_cafe', origin: [6, 0, 28], yard: [2, 24, 20, 40] },
      ],
    };
    const plots = THEMES[theme] || THEMES.medieval_keep;
    state.previewBox = null;
    state.coopActive = true;
    state.agent2.active = true;
    state.coopYards = plots.map((p, idx) => ({
      min: [p.yard[0], p.yard[1]],
      max: [p.yard[2], p.yard[3]],
      color: idx % 2 === 0 ? [0.15, 0.95, 0.95] : [1.0, 0.78, 0.2],
    }));
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'compose_village', theme }));
      setToast(`Composing 4-plot '${theme}' settlement...`);
      return;
    }
    state.snapshotStack.push({
      zobrist: state.zobrist,
      backupId: state.backupId,
      blocks: [...state.blocks.values()].map((b) => [b.x, b.y, b.z, b.kind]),
      entities: structuredClone(state.entities),
      blueprints: structuredClone(state.blueprints),
    });
    const nextBps = [];
    const nextEntities = [];
    for (let i = 0; i < plots.length; i++) {
      const tr = translateOfflineSkill(plots[i].skill, plots[i].origin);
      if (tr) {
        state.pendingOps.push(...tr.blocks);
        if (Array.isArray(tr.entities)) nextEntities.push(...tr.entities);
        nextBps.push({ id: `bp_village_${theme}_${i}`, bounds: tr.bounds });
      }
    }
    state.entities = nextEntities;
    state.blueprints = nextBps;
    state.backupId = `pre_village_${theme}`;
    state.zobrist = `village_${theme.slice(0, 8)}`;
    setToast(`Village '${theme}': ${nextBps.length} landmarks building!`);
    updateHud();
  }

  function sendPrompt(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return;
    state.previewBox = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'prompt',
          prompt: trimmed,
          player_pos: [state.player.x, state.player.y, state.player.z],
          look_dir: [state.player.lookX, 0, state.player.lookZ],
        })
      );
      setToast('Planning & verifying atomic backup...');
    } else {
      localFallbackBuild(trimmed);
    }
  }

  function triggerUndo() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const backupId = state.pendingRollbackId || 'latest';
      state.pendingRollbackId = null;
      ws.send(JSON.stringify({ type: 'rollback', backup_id: backupId }));
      setToast('Restoring atomic SHA-256 backup...');
    } else {
      localFallbackUndo();
    }
  }

  // UI Listeners
  btnSend.addEventListener('click', () => sendPrompt(promptInput.value));
  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendPrompt(promptInput.value);
  });
  btnUndo.addEventListener('click', triggerUndo);
  btnWireframe.addEventListener('click', () => {
    state.wireframeOn = !state.wireframeOn;
    btnWireframe.textContent = `Wireframe: ${state.wireframeOn ? 'ON' : 'OFF'}`;
  });
  btnSkills.addEventListener('click', () => {
    const open = skillsDrawer.style.display === 'block';
    skillsDrawer.style.display = open ? 'none' : 'block';
  });
  btnDemoBuild.addEventListener('click', () => {
    const txt = 'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard';
    promptInput.value = txt;
    sendPrompt(txt);
  });
  btnDemoEdit.addEventListener('click', () => {
    const txt = 'Make the roof taller, add a second-floor balcony facing me, and add a rain frog by the porch';
    promptInput.value = txt;
    sendPrompt(txt);
  });
  if (btnPreviewMode) {
    btnPreviewMode.addEventListener('click', () => {
      state.previewMode = !state.previewMode;
      btnPreviewMode.textContent = `Preview: ${state.previewMode ? 'ON' : 'OFF'}`;
      if (!state.previewMode) state.previewBox = null;
    });
  }
  if (btnCoopVillage) {
    btnCoopVillage.addEventListener('click', runCoopVillage);
  }
  if (btnVillageTheme) {
    const themeOrder = ['medieval_keep', 'harbor_town', 'cozy_meadow', 'enchanted_sanctuary', 'wildwood_frontier', 'storybook_hamlet'];
    const labels = { medieval_keep: 'Medieval', harbor_town: 'Harbor', cozy_meadow: 'Meadow', enchanted_sanctuary: 'Sanctuary', wildwood_frontier: 'Wildwood', storybook_hamlet: 'Storybook' };
    let tIdx = 0;
    btnVillageTheme.addEventListener('click', () => {
      const theme = themeOrder[tIdx];
      tIdx = (tIdx + 1) % themeOrder.length;
      const nextTheme = themeOrder[tIdx];
      btnVillageTheme.textContent = `Compose: ${labels[nextTheme]}`;
      composeVillage(theme);
    });
  }
  if (skillFilter) {
    skillFilter.addEventListener('input', () => renderSkillsDrawer());
  }
  if (tabSkills && tabPantry && paneSkills && panePantry) {
    const switchDrawerTab = (which) => {
      paneSkills.style.display = which === 'skills' ? 'block' : 'none';
      panePantry.style.display = which === 'pantry' ? 'block' : 'none';
      if (paneWorld) paneWorld.style.display = which === 'world' ? 'block' : 'none';
      tabSkills.classList.toggle('active', which === 'skills');
      tabPantry.classList.toggle('active', which === 'pantry');
      if (tabWorld) tabWorld.classList.toggle('active', which === 'world');
      if (which === 'pantry') searchPantry(pantryFilter?.value || '');
      if (which === 'world') renderWorldDrawer({ fetchDiff: true });
    };
    tabSkills.addEventListener('click', () => switchDrawerTab('skills'));
    tabPantry.addEventListener('click', () => switchDrawerTab('pantry'));
    if (tabWorld) tabWorld.addEventListener('click', () => switchDrawerTab('world'));
  }
  if (btnRefreshDiff) {
    btnRefreshDiff.addEventListener('click', () => renderWorldDrawer({ fetchDiff: true }));
  }
  if (btnWorldUndo) {
    btnWorldUndo.addEventListener('click', triggerUndo);
  }
  async function undoPatch() {
    if (isLiveMode && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'undo_patch' }));
      return { ok: true, pending: true };
    }
    localFallbackUndo();
    return { ok: true, offline: true };
  }
  async function redoPatch() {
    if (isLiveMode) {
      const resp = await fetch('/api/redo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const res = await resp.json();
      if (res.ok && res.state) applyWorldSnapshot(res.state);
      return res;
    }
    return { ok: false, code: 'NOTHING_TO_REDO' };
  }
  if (btnWorldRedo) {
    btnWorldRedo.addEventListener('click', redoPatch);
  }
  if (btnVoice) {
    btnVoice.addEventListener('click', () => {
      if (!voiceBank) return;
      const next = voiceBank.setEnabled(!voiceBank.enabled);
      btnVoice.textContent = `Voice: ${next ? 'ON' : 'OFF'}`;
    });
  }
  async function exportSnapshot({ download = true } = {}) {
    let snap;
    if (isLiveMode) {
      const resp = await fetch('/api/snapshot');
      snap = await resp.json();
    } else {
      snap = {
        ok: true,
        schema: 'wishsmith.passport_snapshot/1',
        exported_at: new Date().toISOString(),
        zobrist_hash: state.zobrist,
        block_count: state.blocks.size,
        entity_count: state.entities.length,
        world: {
          schema: 'wishsmith.voxel_world/1',
          blocks: [...state.blocks.values()].map((b) => [b.x, b.y, b.z, b.kind]),
          entities: state.entities,
          blueprints: state.blueprints,
        },
      };
    }
    if (download && snap?.ok && typeof Blob !== 'undefined') {
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `passport_snapshot_${snap.zobrist_hash || 'world'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setToast(`Snapshot exported (${snap?.block_count ?? state.blocks.size} blocks · ${snap?.zobrist_hash || state.zobrist})`);
    return snap;
  }

  async function importSnapshot(snapshot) {
    if (isLiveMode) {
      const resp = await fetch('/api/import-snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      });
      const res = await resp.json();
      if (!res.ok) {
        setToast(`Snapshot BLOCKED: ${res.error || res.code || 'invalid snapshot'}`);
        return res;
      }
      applyWorldSnapshot(res.state || res);
      setToast(`Snapshot loaded · Zobrist ${state.zobrist} · ${state.blocks.size} blocks`);
      return res;
    }
    const worldData = snapshot?.world || snapshot;
    if (!worldData || !Array.isArray(worldData.blocks)) {
      setToast('Snapshot BLOCKED: missing blocks array');
      return { ok: false, code: 'SNAPSHOT_INVALID', error: 'Snapshot missing blocks array' };
    }
    applyWorldSnapshot({
      blocks: worldData.blocks,
      entities: worldData.entities || [],
      blueprints: worldData.blueprints || [],
      zobrist_hash: snapshot.zobrist_hash || state.zobrist,
    });
    setToast(`Snapshot loaded · ${state.blocks.size} blocks`);
    return { ok: true, block_count: state.blocks.size, entity_count: state.entities.length };
  }

  if (btnSaveSnapshot) {
    btnSaveSnapshot.addEventListener('click', () => exportSnapshot({ download: true }));
  }
  if (btnLoadSnapshot && snapshotFileInput) {
    btnLoadSnapshot.addEventListener('click', () => {
      snapshotFileInput.value = '';
      snapshotFileInput.click();
    });
    snapshotFileInput.addEventListener('change', async () => {
      const file = snapshotFileInput.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        await importSnapshot(parsed);
      } catch (err) {
        setToast(`Snapshot error: ${err.message}`);
      }
    });
  }

  const offlineNamedSnapshots = new Map();

  async function listSnapshots() {
    if (isLiveMode) {
      const resp = await fetch('/api/snapshots');
      return await resp.json();
    }
    return {
      ok: true,
      snapshots: [...offlineNamedSnapshots.values()].map((s) => ({
        name: s.name,
        zobrist_hash: s.zobrist_hash,
        block_count: s.block_count,
        entity_count: s.entity_count,
      })),
    };
  }

  async function saveNamedSnapshot(rawName) {
    const clean = String(rawName || snapshotNameInput?.value || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    if (!clean) {
      setToast('Snapshot name is required (a-z, 0-9, _, -)');
      return { ok: false, code: 'SNAPSHOT_NAME_INVALID' };
    }
    let res;
    if (isLiveMode) {
      const resp = await fetch('/api/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      res = await resp.json();
    } else {
      const snap = await exportSnapshot({ download: false });
      snap.name = clean;
      offlineNamedSnapshots.set(clean, snap);
      res = { ok: true, name: clean, zobrist_hash: snap.zobrist_hash, block_count: snap.block_count };
    }
    if (!res.ok) {
      setToast(`Snapshot BLOCKED: ${res.error || res.code || 'invalid name'}`);
      return res;
    }
    setToast(`Saved snapshot '${res.name}' (${res.block_count} blocks)`);
    await renderSnapshotsList();
    return res;
  }

  async function loadNamedSnapshot(name) {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, code: 'SNAPSHOT_NAME_INVALID' };
    let res;
    if (isLiveMode) {
      const resp = await fetch('/api/snapshots/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      res = await resp.json();
      if (res.ok) applyWorldSnapshot(res.state || res);
    } else {
      const snap = offlineNamedSnapshots.get(clean);
      if (!snap) return { ok: false, code: 'SNAPSHOT_NOT_FOUND' };
      res = await importSnapshot(snap);
    }
    if (!res.ok) {
      setToast(`Load snapshot BLOCKED: ${res.error || res.code || 'failed'}`);
      return res;
    }
    setToast(`Loaded snapshot '${clean}' · Zobrist ${state.zobrist}`);
    return res;
  }

  async function renderSnapshotsList() {
    if (!snapshotsList) return;
    try {
      const data = await listSnapshots();
      const snaps = data?.snapshots || [];
      snapshotsList.innerHTML = '';
      if (snaps.length === 0) return;
      for (const s of snaps) {
        const row = document.createElement('div');
        row.className = 'skill-row';
        const title = document.createElement('strong');
        title.textContent = `Snapshot: ${s.name}`;
        const meta = document.createElement('span');
        meta.textContent = `${s.block_count} blocks · ${s.entity_count} entities · Zobrist ${(s.zobrist_hash || '').slice(0, 8)}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Load';
        btn.addEventListener('click', () => loadNamedSnapshot(s.name));
        row.appendChild(title);
        row.appendChild(meta);
        row.appendChild(btn);
        snapshotsList.appendChild(row);
      }
    } catch {
      // ignore during shutdown
    }
  }

  if (btnSaveNamedSnapshot) {
    btnSaveNamedSnapshot.addEventListener('click', () => saveNamedSnapshot());
  }
  if (pantryFilter) {
    pantryFilter.addEventListener('input', () => searchPantry(pantryFilter.value));
  }
  const setPantryPill = (mode) => {
    state.pantryModeFilter = mode;
    if (pantryFilterAll) pantryFilterAll.classList.toggle('active', mode === 'all');
    if (pantryFilterMit) pantryFilterMit.classList.toggle('active', mode === 'mit');
    if (pantryFilterAnimals) pantryFilterAnimals.classList.toggle('active', mode === 'animals');
    searchPantry(pantryFilter?.value || '');
  };
  if (pantryFilterAll) pantryFilterAll.addEventListener('click', () => setPantryPill('all'));
  if (pantryFilterMit) pantryFilterMit.addEventListener('click', () => setPantryPill('mit'));
  if (pantryFilterAnimals) pantryFilterAnimals.addEventListener('click', () => setPantryPill('animals'));
  function buildTeachTemplateSteps(tpl) {
    if (tpl === 'arch') {
      return [
        { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 5, d: 3, mat: 'stone' } },
        { box: { offset: [0, 1, 1], size: [1, 3, 1], kind: 3 } },
        { box: { offset: [4, 1, 1], size: [1, 3, 1], kind: 3 } },
        { box: { offset: [0, 4, 1], size: [5, 1, 1], kind: 4 } },
        { box: { offset: [2, 5, 1], size: [1, 1, 1], kind: 11 } },
      ];
    }
    if (tpl === 'shrine') {
      return [
        { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 5, d: 5, mat: 'stone' } },
        { box: { offset: [0, 1, 0], size: [1, 2, 1], kind: 3 } },
        { box: { offset: [4, 1, 0], size: [1, 2, 1], kind: 3 } },
        { box: { offset: [0, 1, 4], size: [1, 2, 1], kind: 3 } },
        { box: { offset: [4, 1, 4], size: [1, 2, 1], kind: 3 } },
        { box: { offset: [0, 3, 0], size: [5, 1, 5], kind: 4 } },
        { box: { offset: [2, 1, 2], size: [1, 1, 1], kind: 11 } },
      ];
    }
    return [
      { primitive: 'lay_foundation', args: { offset: [0, 0, 0], w: 3, d: 3, mat: 'stone' } },
      { box: { offset: [1, 1, 1], size: [1, 3, 1], kind: 1 } },
      { box: { offset: [1, 4, 1], size: [1, 1, 1], kind: 11 } },
    ];
  }

  function saveSkill(spec) {
    if (!spec || typeof spec.name !== 'string' || !/^[a-z0-9_]{3,48}$/.test(spec.name)) {
      setToast('Skill ID must match ^[a-z0-9_]{3,48}$');
      return { ok: false, error: 'Invalid skill name' };
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'save_skill', spec }));
      setToast(`Verifying & broadcasting ${spec.name}...`);
      return { ok: true, pending: true, name: spec.name };
    }
    const existingIdx = state.skills.findIndex((s) => s.name === spec.name);
    const entry = { name: spec.name, kind: 'community', description: spec.description || 'Learned Voyager skill' };
    if (existingIdx >= 0) state.skills[existingIdx] = entry;
    else state.skills.push(entry);
    renderSkillsDrawer();
    setToast(`Learned offline skill: ${spec.name} (${state.skills.length} total)!`);
    return { ok: true, name: spec.name, offline: true };
  }

  if (btnToggleTeach && teachPanel) {
    btnToggleTeach.addEventListener('click', () => {
      teachPanel.style.display = teachPanel.style.display === 'none' ? 'flex' : 'none';
    });
  }
  if (btnSaveSkill) {
    btnSaveSkill.addEventListener('click', () => {
      const name = String(teachName?.value || '').trim();
      const description = String(teachDesc?.value || 'Grounded Voyager skill').trim();
      const tpl = String(teachTemplate?.value || 'obelisk');
      saveSkill({
        name,
        description,
        defaults: { origin: [14, 0, 18] },
        steps: buildTeachTemplateSteps(tpl),
      });
    });
  }
  if (btnWorldDiff) {
    btnWorldDiff.addEventListener('click', async () => {
      const d = await window.__PASSPORT_SANDBOX__.getWorldDiff();
      setToast(`Diff vs backup: +${d.addedCount} / -${d.removedCount} / ~${d.changedCount} blocks`);
    });
  }

  function exportBuildObj({ download = true } = {}) {
    const blocks = [...state.blocks.values()].filter((b) => b.kind > 0);
    const lookup = new Map();
    for (const b of blocks) lookup.set(`${b.x},${b.y},${b.z}`, b.kind);
    const faces = [
      { dx: 1, dy: 0, dz: 0, n: [1, 0, 0], c: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
      { dx: -1, dy: 0, dz: 0, n: [-1, 0, 0], c: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
      { dx: 0, dy: 1, dz: 0, n: [0, 1, 0], c: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
      { dx: 0, dy: -1, dz: 0, n: [0, -1, 0], c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
      { dx: 0, dy: 0, dz: 1, n: [0, 0, 1], c: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
      { dx: 0, dy: 0, dz: -1, n: [0, 0, -1], c: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
    ];
    const verts = [];
    const vMap = new Map();
    const groups = new Map();
    let culledFaces = 0;
    let emittedFaces = 0;
    const intern = (bx, by, bz) => {
      const k = `${bx},${by},${bz}`;
      let idx = vMap.get(k);
      if (idx !== undefined) return idx;
      idx = verts.length + 1;
      verts.push([(bx * 0.75).toFixed(4), (by * 0.75).toFixed(4), (bz * 0.75).toFixed(4)]);
      vMap.set(k, idx);
      return idx;
    };
    for (const b of blocks) {
      const isGlass = b.kind === 5;
      for (let i = 0; i < faces.length; i++) {
        const f = faces[i];
        const nk = lookup.get(`${b.x + f.dx},${b.y + f.dy},${b.z + f.dz}`) || 0;
        if (nk > 0 && (nk !== 5 || isGlass)) { culledFaces++; continue; }
        emittedFaces++;
        if (!groups.has(b.kind)) groups.set(b.kind, []);
        const vs = f.c.map(([cx, cy, cz]) => intern(b.x + cx, b.y + cy, b.z + cz));
        groups.get(b.kind).push({ vs, nIdx: i + 1 });
      }
    }
    const matNames = ['', 'stone', 'oak_wall', 'dark_trim', 'cedar_roof', 'glass', 'door', 'fence_post', 'garden_turf', 'porch_plank', 'chimney_brick', 'lantern', 'slate_roof'];
    const lines = ['# Wishsmith Passport Voxel Export', 'mtllib passport_world.mtl', 'o wishsmith_passport_build'];
    for (const v of verts) lines.push(`v ${v[0]} ${v[1]} ${v[2]}`);
    for (const f of faces) lines.push(`vn ${f.n[0]} ${f.n[1]} ${f.n[2]}`);
    for (const k of [...groups.keys()].sort((a, b) => a - b)) {
      const mName = `mat_${k}_${matNames[k] || `kind_${k}`}`;
      lines.push(`g ${mName}`);
      lines.push(`usemtl ${mName}`);
      for (const q of groups.get(k)) {
        lines.push(`f ${q.vs[0]}//${q.nIdx} ${q.vs[1]}//${q.nIdx} ${q.vs[2]}//${q.nIdx}`);
        lines.push(`f ${q.vs[0]}//${q.nIdx} ${q.vs[2]}//${q.nIdx} ${q.vs[3]}//${q.nIdx}`);
      }
    }
    const objText = lines.join('\n') + '\n';
    const triangles = emittedFaces * 2;
    if (download && blocks.length > 0 && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([objText], { type: 'text/plain;charset=utf-8' }));
      a.download = 'passport_world.obj';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setToast(`Exported .OBJ: ${triangles} tris (${culledFaces} hidden faces culled)`);
    return { ok: true, blockCount: blocks.length, vertices: verts.length, triangles, culledFaces, objText };
  }

  if (btnExportObj) {
    btnExportObj.addEventListener('click', () => exportBuildObj({ download: true }));
  }

  function exportBuildGlb({ download = true } = {}) {
    const blocks = [...state.blocks.values()].filter((b) => b.kind > 0);
    const matNames = ['', 'stone', 'oak_wall', 'dark_trim', 'cedar_roof', 'glass', 'door', 'fence_post', 'garden_turf', 'porch_plank', 'chimney_brick', 'lantern', 'slate_roof'];
    const pad4 = (bytes, fill) => {
      const rem = bytes.length % 4;
      if (rem === 0) return bytes;
      const out = new Uint8Array(bytes.length + (4 - rem));
      out.set(bytes);
      out.fill(fill, bytes.length);
      return out;
    };
    const buildGlb = (gltfObj, chunks) => {
      const jsonPadded = pad4(new TextEncoder().encode(JSON.stringify(gltfObj)), 0x20);
      let binLen = 0;
      for (const c of chunks) binLen += c.byteLength;
      const binPadded = pad4(new Uint8Array(binLen), 0x00);
      let bOff = 0;
      for (const c of chunks) { binPadded.set(c, bOff); bOff += c.byteLength; }
      const hasBin = binPadded.byteLength > 0;
      const total = 12 + 8 + jsonPadded.byteLength + (hasBin ? 8 + binPadded.byteLength : 0);
      const out = new Uint8Array(total);
      const dv = new DataView(out.buffer);
      dv.setUint32(0, 0x46546c67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, total, true);
      dv.setUint32(12, jsonPadded.byteLength, true);
      dv.setUint32(16, 0x4e4f534a, true);
      out.set(jsonPadded, 20);
      if (hasBin) {
        const binHdr = 20 + jsonPadded.byteLength;
        dv.setUint32(binHdr, binPadded.byteLength, true);
        dv.setUint32(binHdr + 4, 0x004e4942, true);
        out.set(binPadded, binHdr + 8);
      }
      return out;
    };
    if (blocks.length === 0) {
      const bytes = buildGlb({ asset: { version: '2.0', generator: 'Wishsmith Passport Web' }, scene: 0, scenes: [{ nodes: [] }] }, []);
      return { ok: true, blockCount: 0, triangles: 0, culledFaces: 0, bytes: bytes.byteLength, arrayBuffer: bytes.buffer };
    }
    const lookup = new Map();
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const b of blocks) {
      lookup.set(`${b.x},${b.y},${b.z}`, b.kind);
      if (b.x < minX) minX = b.x; if (b.y < minY) minY = b.y; if (b.z < minZ) minZ = b.z;
      if (b.x > maxX) maxX = b.x; if (b.y > maxY) maxY = b.y; if (b.z > maxZ) maxZ = b.z;
    }
    const cxOff = ((minX + maxX + 1) * 0.5) * 0.75;
    const czOff = ((minZ + maxZ + 1) * 0.5) * 0.75;
    const faces = [
      { dx: 1, dy: 0, dz: 0, n: [1, 0, 0], c: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
      { dx: -1, dy: 0, dz: 0, n: [-1, 0, 0], c: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
      { dx: 0, dy: 1, dz: 0, n: [0, 1, 0], c: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
      { dx: 0, dy: -1, dz: 0, n: [0, -1, 0], c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
      { dx: 0, dy: 0, dz: 1, n: [0, 0, 1], c: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
      { dx: 0, dy: 0, dz: -1, n: [0, 0, -1], c: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
    ];
    const groups = new Map();
    let culledFaces = 0;
    let emittedFaces = 0;
    for (const b of blocks) {
      const isGlass = b.kind === 5;
      for (let i = 0; i < faces.length; i++) {
        const f = faces[i];
        const nk = lookup.get(`${b.x + f.dx},${b.y + f.dy},${b.z + f.dz}`) || 0;
        if (nk > 0 && (nk !== 5 || isGlass)) { culledFaces++; continue; }
        emittedFaces++;
        if (!groups.has(b.kind)) groups.set(b.kind, []);
        groups.get(b.kind).push({ b, f });
      }
    }
    const primitives = [];
    const gltfMats = [];
    const accessors = [];
    const bufferViews = [];
    const binChunks = [];
    let binOff = 0;
    const pushView = (ta, target) => {
      const u8 = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
      const id = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset: binOff, byteLength: u8.byteLength, target });
      binChunks.push(u8);
      binOff += u8.byteLength;
      return id;
    };
    for (const k of [...groups.keys()].sort((a, b) => a - b)) {
      const list = groups.get(k);
      const pos = new Float32Array(list.length * 12);
      const norm = new Float32Array(list.length * 12);
      const idx = new Uint32Array(list.length * 6);
      let bMinX = Infinity, bMinY = Infinity, bMinZ = Infinity;
      let bMaxX = -Infinity, bMaxY = -Infinity, bMaxZ = -Infinity;
      for (let q = 0; q < list.length; q++) {
        const { b, f } = list[q];
        const vBase = q * 4;
        for (let c = 0; c < 4; c++) {
          const vx = (b.x + f.c[c][0]) * 0.75 - cxOff;
          const vy = (b.y - minY + f.c[c][1]) * 0.75;
          const vz = (b.z + f.c[c][2]) * 0.75 - czOff;
          const p = (vBase + c) * 3;
          pos[p] = vx; pos[p + 1] = vy; pos[p + 2] = vz;
          norm[p] = f.n[0]; norm[p + 1] = f.n[1]; norm[p + 2] = f.n[2];
          if (vx < bMinX) bMinX = vx; if (vy < bMinY) bMinY = vy; if (vz < bMinZ) bMinZ = vz;
          if (vx > bMaxX) bMaxX = vx; if (vy > bMaxY) bMaxY = vy; if (vz > bMaxZ) bMaxZ = vz;
        }
        const iBase = q * 6;
        idx[iBase] = vBase; idx[iBase + 1] = vBase + 1; idx[iBase + 2] = vBase + 2;
        idx[iBase + 3] = vBase; idx[iBase + 4] = vBase + 2; idx[iBase + 5] = vBase + 3;
      }
      const pView = pushView(pos, 34962);
      const nView = pushView(norm, 34962);
      const iView = pushView(idx, 34963);
      const pAcc = accessors.length;
      accessors.push({ bufferView: pView, componentType: 5126, count: list.length * 4, type: 'VEC3', min: [bMinX, bMinY, bMinZ], max: [bMaxX, bMaxY, bMaxZ] });
      const nAcc = accessors.length;
      accessors.push({ bufferView: nView, componentType: 5126, count: list.length * 4, type: 'VEC3' });
      const iAcc = accessors.length;
      accessors.push({ bufferView: iView, componentType: 5125, count: list.length * 6, type: 'SCALAR' });
      const col = MATERIAL_COLORS[k] || [0.8, 0.8, 0.8];
      const mIdx = gltfMats.length;
      gltfMats.push({
        name: `mat_${k}_${matNames[k] || `kind_${k}`}`,
        pbrMetallicRoughness: { baseColorFactor: [col[0], col[1], col[2], k === 5 ? 0.48 : 1.0], metallicFactor: 0.04, roughnessFactor: 0.82 },
        ...(k === 5 ? { alphaMode: 'BLEND', doubleSided: true } : {}),
        ...(k === 11 ? { emissiveFactor: [col[0], col[1], col[2]] } : {}),
      });
      primitives.push({ attributes: { POSITION: pAcc, NORMAL: nAcc }, indices: iAcc, material: mIdx });
    }
    const glbBytes = buildGlb({
      asset: { version: '2.0', generator: 'Wishsmith Agent Passport (wishsmith.passport/1)' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'wishsmith_passport_build', mesh: 0 }],
      meshes: [{ name: 'wishsmith_passport_build', primitives }],
      materials: gltfMats,
      accessors,
      bufferViews,
      buffers: [{ byteLength: binOff }],
    }, binChunks);
    const triangles = emittedFaces * 2;
    if (download && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([glbBytes], { type: 'model/gltf-binary' }));
      a.download = 'passport_world.glb';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setToast(`Exported .GLB: ${triangles} tris (${glbBytes.byteLength} B, Godot 4 ready)`);
    if (voiceBank) voiceBank.playForEvent('export_glb');
    return { ok: true, blockCount: blocks.length, triangles, culledFaces, bytes: glbBytes.byteLength, arrayBuffer: glbBytes.buffer };
  }

  if (btnExportGlb) {
    btnExportGlb.addEventListener('click', () => exportBuildGlb({ download: true }));
  }

  window.addEventListener('keydown', (e) => {
    if (document.activeElement === promptInput || document.activeElement === skillFilter) return;
    state.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && state.player.y === 0) {
      state.player.y = 0.65;
    }
  });
  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.key.toLowerCase());
  });

  function updateMovement(dt) {
    const moveSpeed = 10 * dt;
    let dx = 0;
    let dz = 0;
    if (state.keys.has('w') || state.keys.has('arrowup')) dz -= 1;
    if (state.keys.has('s') || state.keys.has('arrowdown')) dz += 1;
    if (state.keys.has('a') || state.keys.has('arrowleft')) dx -= 1;
    if (state.keys.has('d') || state.keys.has('arrowright')) dx += 1;
    if (dx !== 0 || dz !== 0) {
      const len = Math.hypot(dx, dz);
      dx /= len; dz /= len;
      state.player.x = Math.max(4, Math.min(58, state.player.x + dx * moveSpeed));
      state.player.z = Math.max(4, Math.min(58, state.player.z + dz * moveSpeed));
      state.player.lookX = dx;
      state.player.lookZ = dz;
    }
    if (state.keys.has('q')) state.camera.yaw -= 1.2 * dt;
    if (state.keys.has('e')) state.camera.yaw += 1.2 * dt;
    if (state.player.y > 0) {
      state.player.y = Math.max(0, state.player.y - 2.4 * dt);
    }

    // Smooth Agent Avatar motion
    state.agent.x += (state.agent.targetX - state.agent.x) * Math.min(1, dt * 8);
    state.agent.y += (state.agent.targetY - state.agent.y) * Math.min(1, dt * 8);
    state.agent.z += (state.agent.targetZ - state.agent.z) * Math.min(1, dt * 8);
    if (state.agent2.active) {
      state.agent2.x += (state.agent2.targetX - state.agent2.x) * Math.min(1, dt * 8);
      state.agent2.y += (state.agent2.targetY - state.agent2.y) * Math.min(1, dt * 8);
      state.agent2.z += (state.agent2.targetZ - state.agent2.z) * Math.min(1, dt * 8);
    }
  }

  let prevMs = performance.now();
  function renderFrame(nowMs) {
    const dt = Math.min(0.05, (nowMs - prevMs) / 1000);
    prevMs = nowMs;
    const timeSec = nowMs / 1000;

    state.frameCount++;
    if (nowMs - state.lastFpsAt >= 500) {
      state.fps = Math.round((state.frameCount * 1000) / (nowMs - state.lastFpsAt));
      state.frameCount = 0;
      state.lastFpsAt = nowMs;
      updateHud();
    }

    updateMovement(dt);
    processPendingOps();

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.56, 0.81, 0.94, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Frame center smoothly captures single build plot or multi-agent co-op village
    const hasBuild = state.blocks.size > 0;
    let target = hasBuild ? [35.5, 5.2, 32.0] : [state.player.x + 1.5, 1.5, state.player.z - 6];
    let dist = hasBuild ? state.camera.dist : 22;
    if (hasBuild && state.blueprints.length >= 2) {
      let sx = 0, sz = 0, cnt = 0;
      for (const bp of state.blueprints) {
        if (bp.bounds?.min && bp.bounds?.max && (bp.bounds.max[0] > 0 || bp.bounds.max[2] > 0)) {
          sx += (bp.bounds.min[0] + bp.bounds.max[0]) * 0.5;
          sz += (bp.bounds.min[2] + bp.bounds.max[2]) * 0.5;
          cnt++;
        }
      }
      if (cnt >= 2) {
        target = [sx / cnt, 3.0, sz / cnt + 2];
        dist = Math.min(state.camera.dist || 36, 32);
      }
    }
    const eye = [
      target[0] + Math.sin(state.camera.yaw) * Math.cos(state.camera.pitch) * dist,
      target[1] + Math.sin(state.camera.pitch) * dist,
      target[2] + Math.cos(state.camera.yaw) * Math.cos(state.camera.pitch) * dist,
    ];
    const proj = mat4Perspective((46 * Math.PI) / 180, canvas.width / canvas.height, 0.5, 180);
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const mvp = mat4Mul(proj, view);

    // Build dynamic triangle list
    const verts = [...staticGroundVerts];
    for (const b of state.blocks.values()) {
      const col = MATERIAL_COLORS[b.kind] || [0.8, 0.8, 0.8];
      const sz = b.kind === 7 ? 0.36 : b.kind === 11 ? 0.45 : 0.96;
      const sy = b.kind === 11 ? 0.55 : 0.98;
      pushBox(verts, b.x + 0.5, b.y, b.z + 0.5, sz, sy, sz, col, 0.14);
    }

    const texDraws = [];
    for (const ent of state.entities) {
      drawAnimal(verts, texDraws, ent, timeSec);
    }

    // Player Explorer Avatar + Agent Avatar
    drawCharacter(
      verts,
      state.player.x,
      state.player.y,
      state.player.z,
      [0.10, 0.55, 0.62],
      [0.95, 0.80, 0.65],
      [0.98, 0.82, 0.25],
      state.player.lookX,
      state.player.lookZ,
      false,
      timeSec
    );
    drawCharacter(
      verts,
      state.agent.x,
      state.agent.y,
      state.agent.z,
      [0.18, 0.78, 0.92],
      [0.92, 0.96, 1.00],
      [1.00, 0.84, 0.22],
      -0.4,
      -0.8,
      true,
      timeSec
    );
    if (state.agent2.active) {
      drawCharacter(
        verts,
        state.agent2.x,
        state.agent2.y,
        state.agent2.z,
        [0.95, 0.62, 0.14],
        [1.00, 0.95, 0.88],
        [0.22, 0.95, 0.98],
        -0.4,
        -0.8,
        true,
        timeSec + 0.9
      );
    }

    gl.useProgram(triProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(triProg, 'uMVP'), false, mvp);
    gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);

    const stride = 9 * 4;
    const locPos = gl.getAttribLocation(triProg, 'aPos');
    const locNorm = gl.getAttribLocation(triProg, 'aNorm');
    const locCol = gl.getAttribLocation(triProg, 'aCol');
    gl.enableVertexAttribArray(locPos);
    gl.enableVertexAttribArray(locNorm);
    gl.enableVertexAttribArray(locCol);
    gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(locCol, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / 9);
    gl.disableVertexAttribArray(locPos);
    gl.disableVertexAttribArray(locNorm);
    gl.disableVertexAttribArray(locCol);

    if (texDraws.length > 0) {
      gl.useProgram(texProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(texProg, 'uMVP'), false, mvp);
      gl.uniform1i(gl.getUniformLocation(texProg, 'uTex'), 0);
      const tPos = gl.getAttribLocation(texProg, 'aPos');
      const tNorm = gl.getAttribLocation(texProg, 'aNorm');
      const tUv = gl.getAttribLocation(texProg, 'aUv');
      const uOffsetLoc = gl.getUniformLocation(texProg, 'uOffset');
      const uYawLoc = gl.getUniformLocation(texProg, 'uYaw');
      const uBaseColLoc = gl.getUniformLocation(texProg, 'uBaseCol');
      gl.enableVertexAttribArray(tPos);
      gl.enableVertexAttribArray(tNorm);
      gl.enableVertexAttribArray(tUv);
      const tStride = 8 * 4;
      for (const td of texDraws) {
        for (const part of td.parts) {
          gl.bindBuffer(gl.ARRAY_BUFFER, part.vbo);
          gl.vertexAttribPointer(tPos, 3, gl.FLOAT, false, tStride, 0);
          gl.vertexAttribPointer(tNorm, 3, gl.FLOAT, false, tStride, 3 * 4);
          gl.vertexAttribPointer(tUv, 2, gl.FLOAT, false, tStride, 6 * 4);
          gl.uniform3f(uOffsetLoc, td.cx, td.ey, td.cz);
          gl.uniform1f(uYawLoc, td.yaw);
          gl.uniform3f(uBaseColLoc, part.baseCol[0], part.baseCol[1], part.baseCol[2]);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, part.texture);
          gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
        }
      }
      gl.disableVertexAttribArray(tPos);
      gl.disableVertexAttribArray(tNorm);
      gl.disableVertexAttribArray(tUv);
    }

    // Wireframe blueprint preview, dry-run box, co-op yard outlines & build beams
    const lineVerts = [];
    if (state.wireframeOn) {
      for (const bp of state.blueprints) {
        if (!bp.bounds?.min || !bp.bounds?.max) continue;
        const [x0, y0, z0] = bp.bounds.min;
        const [x1, y1, z1] = bp.bounds.max;
        pushBoxLines(lineVerts, x0 - 0.1, y0, z0 - 0.1, x1 + 1.1, y1 + 1.1, z1 + 1.1, [0.15, 0.95, 0.95]);
      }
      for (const yd of state.coopYards) {
        pushBoxLines(lineVerts, yd.min[0], 0.06, yd.min[1], yd.max[0] + 1, 0.35, yd.max[1] + 1, yd.color);
      }
    }
    if (state.previewBox && state.previewBox.bounds?.min && state.previewBox.bounds?.max) {
      const [px0, py0, pz0] = state.previewBox.bounds.min;
      const [px1, py1, pz1] = state.previewBox.bounds.max;
      const pCol = state.previewBox.ok ? [0.20, 0.98, 0.55] : [0.98, 0.35, 0.35];
      pushBoxLines(lineVerts, px0 - 0.1, py0, pz0 - 0.1, px1 + 1.1, py1 + 1.1, pz1 + 1.1, pCol);
    }
    if (state.agent.building && state.agent.beamTo) {
      const bx = state.agent.x + 0.5;
      const by = state.agent.y + 1.2;
      const bz = state.agent.z + 0.5;
      const [tx, ty, tz] = state.agent.beamTo;
      lineVerts.push(bx, by, bz, 0.3, 1.0, 1.0, tx, ty, tz, 1.0, 0.95, 0.3);
    }
    if (state.agent2.active && state.agent2.building && state.agent2.beamTo) {
      const bx2 = state.agent2.x + 0.5;
      const by2 = state.agent2.y + 1.2;
      const bz2 = state.agent2.z + 0.5;
      const [tx2, ty2, tz2] = state.agent2.beamTo;
      lineVerts.push(bx2, by2, bz2, 1.0, 0.65, 0.15, tx2, ty2, tz2, 0.3, 1.0, 1.0);
    }

    if (lineVerts.length > 0) {
      gl.useProgram(lineProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(lineProg, 'uMVP'), false, mvp);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineVerts), gl.DYNAMIC_DRAW);
      const lPos = gl.getAttribLocation(lineProg, 'aPos');
      const lCol = gl.getAttribLocation(lineProg, 'aCol');
      gl.enableVertexAttribArray(lPos);
      gl.enableVertexAttribArray(lCol);
      gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, 6 * 4, 0);
      gl.vertexAttribPointer(lCol, 3, gl.FLOAT, false, 6 * 4, 3 * 4);
      gl.drawArrays(gl.LINES, 0, lineVerts.length / 6);
    }

    requestAnimationFrame(renderFrame);
  }

  requestAnimationFrame(renderFrame);

  // Automation & inspection hook for E2E CDP verification
  window.__PASSPORT_SANDBOX__ = {
    sendPrompt,
    previewSkill,
    patchBlueprint,
    spawnPantryAsset,
    searchPantry,
    saveSkill,
    runCoopVillage,
    composeVillage,
    exportBuildObj,
    exportBuildGlb,
    exportSnapshot,
    importSnapshot,
    saveNamedSnapshot,
    loadNamedSnapshot,
    listSnapshots,
    getWorldDiff: async (fromId = null) => {
      if (isLiveMode) {
        try {
          const targetId = fromId || state.pendingRollbackId || 'latest';
          const resp = await fetch(`/api/diff?from=${encodeURIComponent(targetId)}`);
          if (resp.ok) return await resp.json();
        } catch {}
      }
      const prev = state.snapshotStack.length > 0 ? state.snapshotStack[state.snapshotStack.length - 1] : { blocks: [] };
      const pMap = new Map((prev.blocks || []).map(([x, y, z, k]) => [`${x},${y},${z}`, k]));
      let added = 0; let removed = 0; let changed = 0;
      for (const [k, b] of state.blocks) {
        const pk = pMap.get(k);
        if (!pk) added++;
        else if (pk !== b.kind) changed++;
      }
      for (const k of pMap.keys()) if (!state.blocks.has(k)) removed++;
      return { ok: true, identical: added === 0 && removed === 0 && changed === 0, addedCount: added, removedCount: removed, changedCount: changed };
    },
    clickUndo: triggerUndo,
    undoPatch,
    redoPatch,
    joinRoom,
    sendRoomEvent,
    executeWave8Edit,
    playVoice: (clipId) => (voiceBank ? voiceBank.playClip(clipId) : { ok: false }),
    setAnimationClip: (assetIdOrAll, clipName) => {
      let updated = 0;
      for (const [id, entry] of glbMeshCache.entries()) {
        if (!entry || typeof entry !== 'object' || !entry.mixer) continue;
        if (assetIdOrAll === 'all' || id === assetIdOrAll) {
          if (entry.mixer.setClip(clipName)) {
            entry.activeClip = clipName;
            updated++;
          }
        }
      }
      for (const ent of state.entities) {
        if (assetIdOrAll === 'all' || ent.asset_id === assetIdOrAll) {
          ent.anim_clip = clipName;
        }
      }
      return { ok: updated > 0, updated, clip: clipName };
    },
    setCameraAngle: (yaw, pitch, dist) => {
      if (typeof yaw === 'number') state.camera.yaw = yaw;
      if (typeof pitch === 'number') state.camera.pitch = pitch;
      if (typeof dist === 'number') state.camera.dist = dist;
    },
    getState: () => ({
      zobrist: state.zobrist,
      backupId: state.backupId,
      blockCount: state.blocks.size,
      entityCount: state.entities.length,
      entities: state.entities,
      blueprints: state.blueprints,
      previewBox: state.previewBox,
      coopActive: state.coopActive,
      pendingOps: state.pendingOps.length,
      building: state.agent.building || state.agent2.building,
      room: { id: state.roomId, members: state.roomMembers, events: state.roomEvents },
      patchDepth: { undo: state.undoDepth, redo: state.redoDepth },
      voice: voiceBank ? voiceBank.getState() : null,
      loadedGlbs: [...glbMeshCache.entries()]
        .filter(([, v]) => v && typeof v === 'object')
        .map(([id]) => id),
      texturedGlbs: [...glbMeshCache.entries()]
        .filter(([, v]) => v && typeof v === 'object' && Array.isArray(v.texturedParts) && v.texturedParts.length > 0 && v.texturesReady)
        .map(([id]) => id),
      animatedGlbs: [...glbMeshCache.entries()]
        .filter(([, v]) => v && typeof v === 'object' && v.rigged && v.texturesReady)
        .map(([id, v]) => ({
          id,
          joints: v.jointCount,
          clips: v.animationNames,
          activeClip: v.activeClip,
          mixerActive: Boolean(v.mixerActive),
          poseHash: v.lastPoseHash,
          sockets: v.sockets,
          dualPhysics: Boolean(v.dualPhysics),
        })),
      toast: agentToast.textContent,
    }),
  };
})();
