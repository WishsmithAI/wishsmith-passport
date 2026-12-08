#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Builds the zero-CDN GitHub Pages Showcase Hub in site/
 * Bundling live offline playable Demo 1 & Demo 2 + verified screenshots.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateOfflineSkillsBundle } from './generate_offline_skills.mjs';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const ROOT = resolve(__dirname, '..');
const SITE_DIR = join(ROOT, 'site');
const PKG_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

export function buildSite() {
  generateOfflineSkillsBundle();
  rmSync(SITE_DIR, { recursive: true, force: true });
  mkdirSync(join(SITE_DIR, 'demos'), { recursive: true });
  mkdirSync(join(SITE_DIR, 'images'), { recursive: true });
  mkdirSync(join(SITE_DIR, 'docs'), { recursive: true });
  mkdirSync(join(SITE_DIR, 'data'), { recursive: true });

  for (const demoName of ['voxel-sandbox', 'kart-racer']) {
    const src = join(ROOT, 'demos', demoName);
    const dst = join(SITE_DIR, 'demos', demoName);
    cpSync(src, dst, {
      recursive: true,
      filter: (p) => !p.includes('.wishsmith-cache') && !p.includes('.godot'),
    });
  }
  const voicesSrc = join(ROOT, 'assets', 'voices');
  if (existsSync(voicesSrc)) {
    cpSync(voicesSrc, join(SITE_DIR, 'voices'), { recursive: true });
    cpSync(voicesSrc, join(SITE_DIR, 'demos', 'voxel-sandbox', 'voices'), { recursive: true });
    cpSync(voicesSrc, join(SITE_DIR, 'demos', 'voices'), { recursive: true });
  }

  for (const docName of ['PASSPORT_PROTOCOL_V1.md', 'GODOT4_PROTOCOL31_BRIDGE.md', 'SDK_QUICKSTART.md', 'FOUR_SESSION_SYNC_710AM.md']) {
    const srcDoc = join(ROOT, 'docs', docName);
    if (existsSync(srcDoc)) cpSync(srcDoc, join(SITE_DIR, 'docs', docName));
  }

  const imgSrc = join(ROOT, 'docs', 'images');
  if (existsSync(imgSrc)) {
    for (const f of readdirSync(imgSrc).filter((x) => x.endsWith('.png'))) {
      cpSync(join(imgSrc, f), join(SITE_DIR, 'images', f));
    }
  }

  const skillsDir = join(ROOT, 'src', 'skills', 'community');
  const communitySkills = existsSync(skillsDir)
    ? readdirSync(skillsDir).filter((f) => f.endsWith('.json')).sort().map((f) => f.replace(/\.json$/, ''))
    : [];
  const builtinSkills = [
    'lay_foundation',
    'build_walled_room',
    'build_gable_roof',
    'add_porch_or_balcony',
    'fence_pasture',
    'spawn_pantry_asset',
    'build_mansion',
  ];
  const allSkillBadges = [
    ...builtinSkills.map((s) => `<span class="badge builtin">${s}</span>`),
    ...communitySkills.map((s) => `<span class="badge">${s}</span>`),
  ].join('\n      ');

  const tracesFile = join(ROOT, 'traces', 'passport_traces.jsonl');
  const parsedTraces = existsSync(tracesFile)
    ? readFileSync(tracesFile, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
  const traceLines = parsedTraces.length;
  if (existsSync(tracesFile)) {
    cpSync(tracesFile, join(SITE_DIR, 'data', 'passport_traces.jsonl'));
  }
  const allSkillList = [...builtinSkills.map((name) => ({ name, kind: 'builtin' })), ...communitySkills.map((name) => ({ name, kind: 'community' }))];
  writeFileSync(
    join(SITE_DIR, 'data', 'traces_bundle.js'),
    `window.PASSPORT_TRACES = ${JSON.stringify(parsedTraces)};\nwindow.PASSPORT_SKILLS = ${JSON.stringify(allSkillList)};\n`,
    'utf8'
  );

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="wishsmith-kid-safe" content="true" />
  <title>Wishsmith Agent Passport v${PKG_VERSION} (wishsmith.passport/1) — Showcase</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0b1120;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
      line-height: 1.55;
    }
    header {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%);
      border-bottom: 2px solid #38bdf8;
      padding: 36px 24px;
      text-align: center;
    }
    .ver-pill {
      display: inline-block;
      margin-bottom: 10px;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid #38bdf8;
      color: #7dd3fc;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    header h1 { font-size: 32px; color: #7dd3fc; margin-bottom: 10px; }
    header p { max-width: 880px; margin: 0 auto 20px; color: #cbd5e1; font-size: 15px; }
    .cta-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
    .btn {
      display: inline-block;
      padding: 11px 20px;
      border-radius: 10px;
      font-weight: 700;
      text-decoration: none;
      color: #0f172a;
      background: #38bdf8;
    }
    .btn.secondary { background: #fbbf24; }
    .btn.outline { background: transparent; color: #7dd3fc; border: 1.5px solid #38bdf8; }
    main { max-width: 1160px; margin: 0 auto; padding: 28px 20px 60px; }
    h2 { font-size: 21px; color: #fde047; margin: 28px 0 14px; border-bottom: 1px solid #334155; padding-bottom: 6px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 16px; }
    .card {
      background: #111827;
      border: 1px solid #334155;
      border-radius: 12px;
      overflow: hidden;
      padding: 14px;
    }
    .card img { width: 100%; height: auto; border-radius: 8px; display: block; margin-bottom: 10px; }
    .card strong { color: #7dd3fc; display: block; margin-bottom: 4px; }
    .badges { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
    .badge {
      padding: 5px 10px;
      border-radius: 8px;
      background: #1e293b;
      border: 1px solid #334155;
      color: #a5f3fc;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .badge.builtin { border-color: #fbbf24; color: #fde047; }
    table { width: 100%; border-collapse: collapse; background: #111827; border-radius: 10px; overflow: hidden; }
    th, td { padding: 10px 14px; border-bottom: 1px solid #1f2937; text-align: left; font-size: 14px; }
    th { color: #7dd3fc; background: #1e293b; }
    pre {
      background: #020617;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 14px;
      overflow-x: auto;
      font-size: 13px;
      color: #a5f3fc;
    }
  </style>
</head>
<body>
  <header>
    <div class="ver-pill">v${PKG_VERSION} · ${builtinSkills.length + communitySkills.length} VOYAGER SKILLS · 6 VILLAGE THEMES · RFC 6902 PATCH + SMART GLB SOCKETS · 36 APACHE-2.0 KOKORO VOICES · SPDX FIREWALL · GODOT 4.4.1 &amp; WEBGL</div>
    <h1>Wishsmith Agent Passport (wishsmith.passport/1)</h1>
    <p>3-Layer Embodied Voyager Runtime (${builtinSkills.length + communitySkills.length}/${builtinSkills.length + communitySkills.length} verified spatial skills + 1-turn Critic self-repair), mandatory atomic SHA-256 backup/rollback, scoped 6-tool MCP server, and 60 Hz Dual-Loop AI co-play across WebGL, Godot 4.4.1, and Unity.</p>
    <div class="cta-row">
      <a class="btn" href="./demos/voxel-sandbox/index.html">Launch Demo 1: Voxel &amp; Pantry Sandbox</a>
      <a class="btn secondary" href="./demos/kart-racer/index.html">Launch Demo 2: 60 Hz Kart Racer</a>
      <a class="btn outline" href="./explorer.html">RLVR Trace &amp; Skill Explorer</a>
      <a class="btn outline" href="./docs/SDK_QUICKSTART.md">SDK Quickstart</a>
      <a class="btn outline" href="./docs/PASSPORT_PROTOCOL_V1.md">Protocol v1.0 Spec</a>
      <a class="btn outline" href="./docs/FOUR_SESSION_SYNC_710AM.md">7:10 AM 4-Session Sync</a>
    </div>
  </header>
  <main>
    <h2>End-to-End Safe Co-Builder Proof &amp; Real CC0 GLB Streaming (WebGL)</h2>
    <div class="grid">
      <div class="card"><img src="./images/demo1_01_initial.png" alt="Initial Meadow" /><strong>1. Clean Meadow</strong><span>Player &amp; embodied Agent Avatar on spawn pad (Zobrist 0000000000000000).</span></div>
      <div class="card"><img src="./images/demo1_02_mansion_built.png" alt="Mansion Built" /><strong>2. Mansion + Porch + Fenced Yard</strong><span>Atomic SHA-256 backup -&gt; Doubt Kit PASS (100/100) -&gt; 647 blocks + 2 cows + koala.</span></div>
      <div class="card"><img src="./images/demo1_03_live_edited.png" alt="Live Edit" /><strong>3. Live In-Place Blueprint Patch</strong><span>Taller roof, grounded 2nd-floor balcony facing player, and rain frog by porch.</span></div>
      <div class="card"><img src="./images/demo1_04_rollback.png" alt="Rollback" /><strong>4. Byte-Identical Undo</strong><span>1-Click rollback restores exact pre-agent Zobrist hash (0 blocks).</span></div>
      <div class="card"><img src="./images/demo1_real_glb_pantry.png" alt="Live CC0 Pantry GLB Streaming" /><strong>5. Live CC0 .glb Pantry Streaming</strong><span>Uncompressed Quaternius cows &amp; sheep streamed live from 523-asset Pantry v1.3.0.</span></div>
      <div class="card"><img src="./images/demo1_forged_mit_animals.png" alt="Live Forged MIT WebP PBR Animals" /><strong>6. MIT Forge Batch 1 (WebP PBR .glb)</strong><span>Live 512x512 Cycles-baked UV WebP cows, koala, axolotl, red panda, baby dragon &amp; rain frog.</span></div>
      <div class="card"><img src="./images/demo1_coop_village.png" alt="2-Agent Co-Op Village" /><strong>7. 2-Agent Co-Op Village &amp; Preview</strong><span>Dual cyan &amp; amber embodied avatars building Cottage + Windmill in isolated yards.</span></div>
      <div class="card"><img src="./images/demo1_medieval_village.png" alt="4-Plot Medieval Keep Village" /><strong>8. 4-Plot Medieval Keep Composer</strong><span>Castle Keep, Dungeon Gate, Wizard Tower &amp; Tavern with .GLB export &amp; atomic undo.</span></div>
      <div class="card"><img src="./images/demo1_enchanted_sanctuary.png" alt="4-Plot Enchanted Sanctuary Village" /><strong>9. Enchanted Sanctuary &amp; Wildwood (${builtinSkills.length + communitySkills.length} Skills)</strong><span>Animal Sanctuary, Dragon Roost, Koi Pond &amp; Bee Apiary plus Wildwood Frontier Forge habitats.</span></div>
      <div class="card"><img src="./images/demo1_storybook_hamlet.png" alt="4-Plot Storybook Hamlet Village" /><strong>10. Storybook Hamlet (Batch 2 · 6 Themes)</strong><span>Bamboo Pavilion, Otter Dock, Bunny Warren &amp; Cat Cafe with pandas, otters, bunnies &amp; calico cats.</span></div>
      <div class="card"><img src="./images/demo1_batch7_animated_heroes.png" alt="Batch 7 Rigged &amp; Animated Heroes" /><strong>11. Batch 7 Rigged &amp; Animated Heroes (WebP PBR)</strong><span>Live 60 FPS rigged knights, wizard, baby T-Rex, waddling penguin, koala &amp; spinning prize wheel (idle/walk/jump/wave clips).</span></div>
      <div class="card"><img src="./images/demo1_multi_room_coop.png" alt="Multi-Tab #room= Co-Op Sync" /><strong>12. Multi-Tab <code>#room=</code> Co-Op Sync &amp; Undo/Redo</strong><span>Live 2-tab WebSocket room build sync, 6 Couch-Co-Op verb events, Kokoro voice cues &amp; reversible RFC 6902 undo/redo.</span></div>
      <div class="card"><img src="./images/demo1_wave8_coop_pantry_range206.png" alt="Wave 8 Co-Op + Pantry Range-206 Streaming" /><strong>13. Wave 8 Co-Op Kits + Pantry v2.1.1 Range-206</strong><span>Animated Chef, Cow, Red Panda, Penguin &amp; socket-snapped Koala/Rain-Frog totem synced in <code>#room=WAVE8</code> with 18 Range-206 pack streams.</span></div>
      <div class="card"><img src="./images/demo1_4b_v04_live_coplayer.png" alt="Live RTX 5060 Wishsmith-GameCoder-4B-v0.4 Co-Player" /><strong>14. Live RTX 5060 <code>4B-v04</code> AI Co-Player (Apache-2.0)</strong><span>Live <code>wishsmith-gamecoder-4b-v0.4-Q3_K_M</code> (<code>97.6%</code> JSON valid, <code>94.0%</code> LLM Direct Hit, <code>100%</code> village &amp; safety, <code>97.1%</code> 32-kit Arcade).</span></div>
    </div>

    <h2>60 Hz Dual-Loop Kart Racer &amp; Native Godot 4.4.1 Demos</h2>
    <div class="grid">
      <div class="card"><img src="./images/demo2_01_start_grid.png" alt="Kart Start Grid" /><strong>WebGL Kart Racer — Start Grid</strong><span>4-kart pack under start arch with live 2 Hz tactical HUD.</span></div>
      <div class="card"><img src="./images/demo2_02_mid_race_drift.png" alt="Kart Drift" /><strong>WebGL Kart Racer — Mid-Race</strong><span>0.0023 ms 4-kart reflex steering + dynamic AI tactical lines.</span></div>
      <div class="card"><img src="./images/demo2_03_tactical_overtake.png" alt="Kart Tactical Overtake" /><strong>WebGL Kart Racer — Tactical Overtake</strong><span>Async Layer 3 inside-apex overtake &amp; boost decision without stalling 60 FPS.</span></div>
      <div class="card"><img src="./images/demo1_godot4_contact.png" alt="Godot 4 Demo 1" /><strong>Godot 4.4.1 Demo 1 + 10-Stage Live WS</strong><span>Preview + 1,123 blocks + Enchanted Sanctuary + save_skill + import_snapshot -&gt; 0000000000000000.</span></div>
      <div class="card"><img src="./images/demo2_godot4_contact.png" alt="Godot 4 Demo 2" /><strong>Godot 4.4.1 Demo 2 + Live Headless WS</strong><span>72-segment spline track · 0.09 ms reflex + 4 live WS tactical updates (<code>e2e_godot4_racer_ws.mjs</code>).</span></div>
    </div>

    <h2>${builtinSkills.length + communitySkills.length} Verified Voyager Executable Spatial Skills (100/100 DoubtKitGuard PASS)</h2>
    <div class="badges">
      ${allSkillBadges}
    </div>

    <h2>Measured Runtime Benchmarks &amp; Ecosystem Coverage (v${PKG_VERSION})</h2>
    <table>
      <thead><tr><th>Capability</th><th>Measured Result</th></tr></thead>
      <tbody>
        <tr><td>Layer 1 60 Hz 4-Kart Reflex Tick (5,000 ticks)</td><td><strong>0.0024 ms / tick</strong></td></tr>
        <tr><td>Layer 1 Zobrist XOR State Hash (10,000 edits)</td><td><strong>1.40 ms</strong></td></tr>
        <tr><td>Layer 1 Atomic SHA-256 Backup + Verify + Restore</td><td><strong>13.78 ms</strong></td></tr>
        <tr><td>Layer 2 Voyager Spatial Skill Library</td><td><strong>${builtinSkills.length + communitySkills.length} / ${builtinSkills.length + communitySkills.length} skills verified (100/100 PASS in 50.23 ms)</strong></td></tr>
        <tr><td>Layer 3 Local Intent + Critic Self-Repair</td><td><strong>0.0114 ms local · DK-R7-PLAYER-COLUMN auto-repaired in 1 turn</strong></td></tr>
        <tr><td>Universal Arcade &amp; Wave 8 Co-Op Driver (32 Kits)</td><td><strong>20 / 20 Arcade genres + 6 Couch-Co-Op Toybox Verbs + 6 Wave 8 Kits (<code>gravity_flip_relay</code>, <code>stack_and_balance</code>, <code>rhythm_cooking_chaos</code>, <code>magnet_heist_duo</code>, <code>critter_band_parade</code>, <code>domino_rube_sandbox</code>) + 6 RFC 6902 live-edit verbs</strong></td></tr>
        <tr><td>Pantry v2.1.1 Range-206 Packs &amp; OMI Collider Gate</td><td><strong>643 / 643 Smart GLBs (<code>PantryPackReader</code> HTTP 206 + SHA-256 · 20/20 Batch 7 animated + <code>CollisionShape3D</code> verified on Godot 4.4.1)</strong></td></tr>
        <tr><td>RLVR Training Trajectory Corpus (wishsmith.passport_trace/1)</td><td><strong>${traceLines} verified PASS + BLOCK traces</strong></td></tr>
        <tr><td>Adversarial Chaos Stress Suite &amp; Scoped MCP Budget</td><td><strong>10 / 10 chaos PASS · 6 MCP tools (&lt;= 24 KB valid-JSON cap)</strong></td></tr>
        <tr><td>3D Asset Portability &amp; Integration Diagnostics</td><td><strong>Grounded binary glTF 2.0 (.GLB) + .OBJ/.MTL exporters (${builtinSkills.length + communitySkills.length}/${builtinSkills.length + communitySkills.length} skills Godot 4 ready) + tamper-proof <code>wishsmith.passport_snapshot/1</code> (<code>--from-snapshot</code>) + <code>passport-doctor</code> CLI</strong></td></tr>
        <tr><td>Transactional Multi-Agent Settlement Composer</td><td><strong><code>composeVillage</code> across 6 themes (<code>cozy_meadow</code>, <code>medieval_keep</code>, <code>harbor_town</code>, <code>enchanted_sanctuary</code>, <code>wildwood_frontier</code>, <code>storybook_hamlet</code>) with atomic rollback</strong></td></tr>
        <tr><td>RLVR Training Dataset Compiler &amp; TypeScript SDK</td><td><strong><code>passport-rlvr-export</code> (ChatML SFT / DPO / GRPO JSONL) + GRPO Reward Oracle + 100% <code>types/index.d.ts</code> parity</strong></td></tr>
        <tr><td>92-Task Strict-LLM RLVR Benchmark (4 Tracks · 32 Arcade Kits)</td><td><strong><code>wishsmith-passport eval --preset 4b-v04 --strict-llm</code> (RTX 5060 live: <code>97.6%</code> JSON valid, <code>94.0%</code> LLM Direct Hit, <code>100%</code> village/safety, <code>97.1%</code> 32-kit Arcade, <code>70.2%</code> overall Pass@1 · <code>92/92</code> local PASS)</strong></td></tr>
      </tbody>
    </table>

    <h2>One-Command Bootstrapper, Doctor, Skill-to-GLB Exporter &amp; 6-Tool MCP Config</h2>
    <pre>node ./bin/passport.mjs info                                 # Print skills, themes &amp; adapters JSON
node ./bin/passport-init.mjs /path/to/your-game-repo --ci    # Godot 4.4+ / HTML5 / Unity + CI yml
node ./bin/passport-doctor.mjs /path/to/your-game-repo       # Verify hook, dispatch, adapter &amp; GLBs
node ./bin/passport-export.mjs --all-skills --out ./glbs # Compile 50/50 Voyager skills to Godot 4 .GLB
node ./bin/passport-export.mjs --theme medieval_keep --out ./medieval.glb # Export 4-building village GLB
node ./bin/passport-export.mjs --from-snapshot ./snap.json --out ./snap.glb # Verify SHA-256 & export snapshot GLB
node ./bin/passport-rlvr-export.mjs --format all --out ./datasets      # Compile Unsloth SFT/DPO/GRPO JSONL
node ./bin/passport.mjs score --self-test                            # Run deterministic GRPO reward oracle
node ./bin/passport.mjs eval --mode local --out ./base.json       # Run 80-task 20-genre RLVR benchmark
node ./bin/passport.mjs eval --preset 4b-v04 --out ./cand_4b.json
node ./bin/passport.mjs eval --mode ollama --model wishsmith-gamecoder:14b --strict-llm --out ./cand.json
node ./bin/passport.mjs provenance --json
node ./bin/passport.mjs eval --compare ./base.json ./cand.json --markdown</pre>
    <pre style="margin-top: 10px;">{
  "mcpServers": {
    "wishsmith-passport": {
      "command": "node",
      "args": ["/path/to/wishsmith-passport/bin/passport-mcp.mjs"]
    }
  }
}</pre>
  </main>
</body>
</html>
`;

  writeFileSync(join(SITE_DIR, 'index.html'), html, 'utf8');

  const explorerHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="wishsmith-kid-safe" content="true" />
  <title>Wishsmith Passport — RLVR Trace &amp; Skill Explorer</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #0b1120; color: #e2e8f0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; line-height: 1.5; }
    header { background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%); border-bottom: 2px solid #38bdf8; padding: 22px 24px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    header h1 { font-size: 24px; color: #7dd3fc; }
    .nav-row { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn { display: inline-block; padding: 8px 14px; border-radius: 8px; font-weight: 700; text-decoration: none; font-size: 13px; color: #0f172a; background: #38bdf8; border: 1.5px solid #38bdf8; cursor: pointer; }
    .btn.secondary { background: #fbbf24; border-color: #fbbf24; }
    .btn.outline { background: transparent; color: #cbd5e1; border-color: #475569; }
    .btn.active { background: #38bdf8; color: #0f172a; border-color: #38bdf8; }
    main { max-width: 1240px; margin: 0 auto; padding: 20px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
    .stat { background: #111827; border: 1px solid #334155; border-radius: 10px; padding: 12px; }
    .stat small { color: #94a3b8; display: block; font-size: 12px; }
    .stat strong { color: #fde047; font-size: 22px; }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; background: #111827; padding: 12px; border-radius: 10px; border: 1px solid #334155; }
    input[type="text"], select { background: #020617; border: 1.5px solid #475569; color: #f8fafc; padding: 7px 12px; border-radius: 8px; font-size: 13px; }
    #filter-search { flex: 1; min-width: 220px; }
    .split { display: grid; grid-template-columns: 1.45fr 1fr; gap: 16px; }
    @media (max-width: 900px) { .split { grid-template-columns: 1fr; } }
    .table-wrap { background: #111827; border: 1px solid #334155; border-radius: 10px; max-height: 520px; overflow-y: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #1f2937; text-align: left; }
    th { position: sticky; top: 0; background: #1e293b; color: #7dd3fc; }
    tbody tr { cursor: pointer; }
    tbody tr:hover, tbody tr.selected { background: rgba(56, 189, 248, 0.14); }
    .tag { padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .tag.pass { background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid #10b981; }
    .tag.block { background: rgba(244, 63, 94, 0.2); color: #fda4af; border: 1px solid #f43f5e; }
    .inspector { background: #020617; border: 1px solid #334155; border-radius: 10px; padding: 14px; max-height: 520px; overflow-y: auto; }
    .inspector h2 { font-size: 15px; color: #7dd3fc; margin-bottom: 8px; }
    pre { font-size: 12px; color: #a5f3fc; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Wishsmith RLVR Trajectory &amp; Skill Explorer (wishsmith.passport_trace/1)</h1>
      <div style="font-size:13px;color:#cbd5e1;">Inspect every verified PASS build, Voyager Critic self-repair, multi-agent co-op trace, Arcade policy &amp; hard-negative Doubt Kit BLOCK trap.</div>
    </div>
    <div class="nav-row">
      <a class="btn outline" href="./index.html">&larr; Hub</a>
      <button id="btn-download-filtered" class="btn" type="button">Download Filtered JSONL</button>
      <a class="btn secondary" href="./data/passport_traces.jsonl" download="passport_traces.jsonl">Download JSONL</a>
    </div>
  </header>
  <main>
    <div class="stats">
      <div class="stat"><small>Total RLVR Traces</small><strong id="stat-total">0</strong></div>
      <div class="stat"><small>PASS Trajectories</small><strong id="stat-pass" style="color:#6ee7b7">0</strong></div>
      <div class="stat"><small>Hard-Negative BLOCK</small><strong id="stat-block" style="color:#fda4af">0</strong></div>
      <div class="stat"><small>Voyager Spatial Skills</small><strong id="stat-skills">0</strong></div>
      <div class="stat"><small>Showing Filtered</small><strong id="stat-filtered">0</strong></div>
    </div>

    <div class="filters">
      <button id="btn-verdict-all" class="btn active" type="button">ALL</button>
      <button id="btn-verdict-pass" class="btn outline" type="button">PASS</button>
      <button id="btn-verdict-block" class="btn outline" type="button">BLOCK</button>
      <select id="filter-mode">
        <option value="ALL">All Modes</option>
        <option value="world_builder">world_builder</option>
        <option value="dual_loop_realtime">dual_loop_realtime</option>
        <option value="turn_based_tactical">turn_based_tactical</option>
      </select>
      <input id="filter-search" type="text" placeholder="Filter by prompt, skill, DK-* code, or model_id..." />
    </div>

    <div class="split">
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Verdict</th><th>Mode</th><th>Prompt / Scenario</th><th>Findings</th></tr></thead>
          <tbody id="trace-tbody"></tbody>
        </table>
      </div>
      <div class="inspector">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <h2 style="margin-bottom:0;">Selected Trajectory Payload</h2>
          <button id="btn-copy-trace" class="btn outline" type="button" style="padding:4px 10px;font-size:12px;">Copy JSON</button>
        </div>
        <pre id="trace-detail">Click any trajectory row to inspect its JSON payload.</pre>
      </div>
    </div>
  </main>

  <script src="./data/traces_bundle.js"></script>
  <script>
    (function () {
      const traces = Array.isArray(window.PASSPORT_TRACES) ? window.PASSPORT_TRACES : [];
      const skills = Array.isArray(window.PASSPORT_SKILLS) ? window.PASSPORT_SKILLS : [];
      let verdictFilter = 'ALL';
      let modeFilter = 'ALL';
      let query = '';
      let filtered = traces;

      document.getElementById('stat-total').textContent = String(traces.length);
      document.getElementById('stat-pass').textContent = String(traces.filter((t) => t.doubt_kit_verdict === 'PASS').length);
      document.getElementById('stat-block').textContent = String(traces.filter((t) => t.doubt_kit_verdict === 'BLOCK').length);
      document.getElementById('stat-skills').textContent = String(skills.length);

      const tbody = document.getElementById('trace-tbody');
      const detail = document.getElementById('trace-detail');
      const searchEl = document.getElementById('filter-search');
      const modeEl = document.getElementById('filter-mode');
      const verdictBtns = {
        ALL: document.getElementById('btn-verdict-all'),
        PASS: document.getElementById('btn-verdict-pass'),
        BLOCK: document.getElementById('btn-verdict-block'),
      };

      function showDetail(rec) {
        detail.textContent = rec ? JSON.stringify(rec, null, 2) : 'No matching trajectory selected.';
      }

      function render() {
        const q = query.trim().toLowerCase();
        filtered = traces.filter((t) => {
          if (verdictFilter !== 'ALL' && t.doubt_kit_verdict !== verdictFilter) return false;
          if (modeFilter !== 'ALL' && t.mode !== modeFilter) return false;
          if (!q) return true;
          return JSON.stringify(t).toLowerCase().includes(q);
        });
        document.getElementById('stat-filtered').textContent = String(filtered.length);
        tbody.innerHTML = '';
        filtered.slice(0, 250).forEach((t, idx) => {
          const tr = document.createElement('tr');
          if (idx === 0) tr.className = 'selected';
          const v = t.doubt_kit_verdict === 'PASS' ? 'pass' : 'block';
          const fCodes = (t.findings || []).map((f) => f.code).join(', ') || '-';
          const tdIdx = document.createElement('td');
          tdIdx.textContent = String(idx + 1);
          const tdVerdict = document.createElement('td');
          const tagSpan = document.createElement('span');
          tagSpan.className = 'tag ' + v;
          tagSpan.textContent = String(t.doubt_kit_verdict || '');
          tdVerdict.appendChild(tagSpan);
          const tdMode = document.createElement('td');
          tdMode.textContent = String(t.mode || '');
          const tdPrompt = document.createElement('td');
          tdPrompt.textContent = String(t.user_prompt || '').slice(0, 64);
          const tdFindings = document.createElement('td');
          tdFindings.textContent = fCodes;
          tr.append(tdIdx, tdVerdict, tdMode, tdPrompt, tdFindings);
          tr.addEventListener('click', () => {
            tbody.querySelectorAll('tr.selected').forEach((n) => n.classList.remove('selected'));
            tr.classList.add('selected');
            showDetail(t);
          });
          tbody.appendChild(tr);
        });
        showDetail(filtered[0] || null);
      }

      function setVerdict(v) {
        verdictFilter = v;
        Object.entries(verdictBtns).forEach(([k, b]) => {
          b.className = k === v ? 'btn active' : 'btn outline';
        });
        render();
      }

      verdictBtns.ALL.addEventListener('click', () => setVerdict('ALL'));
      verdictBtns.PASS.addEventListener('click', () => setVerdict('PASS'));
      verdictBtns.BLOCK.addEventListener('click', () => setVerdict('BLOCK'));
      modeEl.addEventListener('change', () => { modeFilter = modeEl.value; render(); });
      searchEl.addEventListener('input', () => { query = searchEl.value; render(); });
      render();

      const btnDownloadFiltered = document.getElementById('btn-download-filtered');
      const btnCopyTrace = document.getElementById('btn-copy-trace');
      if (btnDownloadFiltered) {
        btnDownloadFiltered.addEventListener('click', () => {
          const jsonl = filtered.map((r) => JSON.stringify(r)).join('\\n') + (filtered.length ? '\\n' : '');
          const blob = new Blob([jsonl], { type: 'application/x-ndjson;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'passport_traces_filtered.jsonl';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
      }
      if (btnCopyTrace) {
        btnCopyTrace.addEventListener('click', async () => {
          try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(detail.textContent || '');
            btnCopyTrace.textContent = 'Copied!';
            setTimeout(() => { btnCopyTrace.textContent = 'Copy JSON'; }, 1200);
          } catch {
            btnCopyTrace.textContent = 'Ready';
          }
        });
      }

      window.__PASSPORT_EXPLORER__ = {
        getCounts: () => ({ total: traces.length, filtered: filtered.length, skills: skills.length }),
        getFilteredJsonl: () => filtered.map((r) => JSON.stringify(r)).join('\\n'),
        setVerdict,
      };
    })();
  </script>
</body>
</html>
`;
  writeFileSync(join(SITE_DIR, 'explorer.html'), explorerHtml, 'utf8');
  return { siteDir: SITE_DIR };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = buildSite();
  console.log(JSON.stringify({ ok: true, ...res }));
}
