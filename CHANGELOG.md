# Changelog

## `v3.7.0` — P0 SPDX License Firewall, Reversible RFC 6902 Patch, Smart GLB Sockets, Real Skeletal Animation, 36 Kokoro Voices, Studio/#room= Bridge & MIT Skill
- **P0 SPDX License Firewall & Hard RLVR Telemetry Isolation (`licenses.yaml`, `PROVENANCE.json`, `src/core/license_firewall.mjs`, `bin/passport-provenance.mjs`, `src/core/trace_exporter.mjs`, `bin/passport-mcp.mjs`):**
  - Replaced non-commercial `3B` weights with clean-room **Apache-2.0 `Wishsmith-GameCoder-4B-v0.4` (`Qwen/Qwen3-4B-Instruct-2507`)**, added `licenses.yaml`, `PROVENANCE.json`, `passport provenance` CI gate (passing both Passport & Doubt Kit provenance scanners with `0` violations), and enforced hard trace isolation so external MCP/Claude/OpenAI/Gemini calls never leak into `traces/passport_traces.jsonl` (`passport-replay` & `passport-rlvr-export` enforce & quarantine).
- **Reversible RFC 6902 JSON Patch & Smart GLB Socket Snapping (`src/core/json_patch.mjs`, `src/protocol/passport_runtime.mjs`, `src/core/glb_inspector.mjs`, `src/core/pantry_resolver.mjs`, `src/skills/primitives.mjs`):**
  - Every world mutation emits reversible `RFC 6902` `patch` + `inverse_patch` deltas (`patch_applied`, `undo_patch`, `redo`, `/api/patches`, `/api/undo-patch`, `/api/redo`), plus Smart GLB `asset.extras.wishsmith.sockets` (`floor`, `top`, `front`, `back`) and dual `KHR_physics_rigid_bodies` + `OMI_physics_body` parsing enabling `0.00m` snap stacking validated through `DoubtKitGuard`.
- **Real Skeletal `GlbAnimationMixer` & Godot 4.4.1 `AnimationPlayer` Playback (`demos/voxel-sandbox/glb_loader.js`, `demos/voxel-sandbox/sandbox.js`, `demos/godot4-voxel-sandbox/scripts/main.gd`, `test/e2e_godot4_anim.mjs`):**
  - Built real glTF 2.0 skeletal animation sampling (`STEP`/`LINEAR` + quaternion nlerp + Linear Blend Skinning) in Demo 1 WebGL and `GLTFDocument` + `AnimationPlayer` clip playback across all `20/20` Forge Batch 7 animated GLBs in Godot 4.4.1.
- **36-Clip Apache-2.0 Kokoro Voice Bank, Studio Bridge & Arcade `#room=` Multi-Agent WS Rooms (`assets/voices/`, `src/protocol/room_manager.mjs`, `bin/passport-server.mjs`, `adapters/`):**
  - Integrated Session 2's 36-clip Apache-2.0 `Kokoro-82M + misaki` Opus voice bank (zero GPL audio dependencies), wired Demo 1 & Demo 2 voice triggers (`/api/voices`, `/voices/*`), added `#room=` multi-agent WS rooms (`join_room`, `leave_room`, `room_event`, `ArcadeRoomBridge`), `POST /api/studio/bridge` + `GET /api/studio/status`, and synced Web/Godot 4.4.1/Unity client adapters.
- **Standalone MIT `Wishsmith Agent Skill`, `--preset 4b-v04` Eval & Suite 40 (`skills/wishsmith-agent-passport/`, `bin/passport-eval.mjs`, `test/run_tests.mjs`):**
  - Packaged clean-room `MIT` skill (`SKILL.md`, `LICENSE`, `README.md`, 2 examples), added `--preset 4b-v04` + license firewall check to `passport-eval.mjs`, and added **Suite 40** (`40/40` suites PASS, `304 -> 304` zero trace leak).

## `v3.6.0` — 100% 20/20 Forge Batch 7 Living Rigged Animated Assets, Live 60 FPS WebGL Rigged GLB Motion & Chrome CDP Proof
- **20/20 Forge Batch 7 Pre-Staging (`src/core/pantry_resolver.mjs`, `demos/voxel-sandbox/sandbox.js`, `demos/godot4-voxel-sandbox/scripts/main.gd`):**
  - Pre-staged all remaining 17/20 Batch 7 living rigged/animated creatures, stylized heroes & Arcade props (`anim_koala_cute`, `anim_dairy_cow`, `anim_rain_frog`, `anim_friendly_spider`, `anim_red_panda`, `anim_earthworm_buddy`, `anim_hero_adventurer`, `anim_hero_wizard`, `anim_hero_racer`, `anim_hero_gardener`, `anim_hero_chef`, `anim_golf_windmill_spin`, `anim_plat_warp_pipe_tube`, `anim_plat_spring_bounce`, `anim_party_treasure_chest`, `anim_party_prize_wheel_spin`, `anim_cozy_lantern_sway`) with `y=0` grounding & animation clip lists across Core, Demo 1 WebGL, and Godot 4.4.1.
- **Live 60 FPS Rigged GLB Motion & Browser Metadata (`demos/voxel-sandbox/glb_loader.js`, `demos/voxel-sandbox/sandbox.js`):**
  - Extended `WishsmithGlbLoader.parseGlbArrayBuffer()` to extract `rigged`, `jointCount`, and `animationNames[]`, wired continuous grounded spin/bob/sway 60 FPS motion for rigged `texDraws` in Demo 1 WebGL, and exposed `animatedGlbs` on `window.__PASSPORT_SANDBOX__.getState()`.
- **Batch 7 Chrome WebGL CDP Proof, Hub Card #11 & Suite 39 (`test/e2e_batch7_animated_cdp.mjs`, `scripts/build_site.mjs`, `test/run_tests.mjs`):**
  - Certified 6 live Batch 7 rigged animated WebP PBR GLBs in headless Chrome WebGL (`demo1_batch7_animated_heroes.png`, `0` JS/HTTP errors), added Hub Card #11 + bundled `FOUR_SESSION_SYNC_710AM.md` into `site/docs/`, and added **Suite 39** (**`39/39` suites PASS**, exact `304 -> 304` zero trace leak).

## `v3.5.0` — Strict Zero-Fallback LLM Benchmark (`--strict-llm`), 140/140 Forge Batches 1–7 (Rigged Batch 7), 80-Task Suite & 4-Session Sync Brief
- **Strict Zero-Fallback LLM Mode & 20-Genre `planHookAction` (`src/brain/brain_adapter.mjs`, `src/dual_loop/arcade_hook_driver.mjs`, `bin/passport-eval.mjs`):**
  - Fulfilled Session 2's request: added `--strict-llm`, `llmDirectHitRate`, `llmDirectHits`, `fallbackCount`, and per-track breakdowns across BOTH Voyager builds and all 20/20 Arcade genres (`sanitizeHookDecision` + `BrainAdapter.planHookAction()` + updated `--compare` delta table), ensuring base LLM errors are never masked by local fallback heuristics.
- **140/140 Forge Batches 1–7 Certification & `PASSPORT_FORGE_DROPS_DIR` Auto-Discovery (`src/core/glb_inspector.mjs`, `src/core/pantry_resolver.mjs`, `demos/`):**
  - Added skeletal/keyframe detection (`animationsCount`, `animationNames`, `skinsCount`, `rigged_animated`) in `inspectGlbBuffer()`, automatic multi-batch drop discovery (`PASSPORT_FORGE_DROPS_DIR`) -> `643` streamable Pantry + Forge assets, pre-staged 10 Batch 5–7 heroes/props/animated dinosaurs & penguins (`wb_39..43` -> **`80`-task benchmark**), and added procedural fallback entries in Demo 1 WebGL & Godot 4.4.1.
- **7:10 AM 4-Session Alignment Brief & Suite 38 (`docs/FOUR_SESSION_SYNC_710AM.md`, `test/run_tests.mjs`):**
  - Published [FOUR_SESSION_SYNC_710AM.md](./docs/FOUR_SESSION_SYNC_710AM.md) covering all 4 sessions' shipped contracts & Day 3 priorities, rebuilt `site/`, and added **Suite 38** (**`38/38` suites PASS**, exact `304 -> 304` zero trace leak).

## `v3.4.0` — Named Atomic Snapshot Library, 6-Tool MCP Snapshot Persistence & 10-Stage Godot 4 + CDP Proofs
- **Named Atomic Snapshot Library (`src/protocol/passport_runtime.mjs`, `bin/passport-server.mjs`, `types/index.d.ts`):**
  - Added `saveSnapshotFile`, `listSnapshotFiles`, and `loadSnapshotFile` (`saves/snapshots/<name>.json`) with strict `/^[a-z0-9_-]{1,48}$/` path-safety (`SNAPSHOT_NAME_INVALID`), atomic `.tmp` SHA-256 verify-before-rename, on-disk checksum + `DoubtKitGuard` verification on load, and REST endpoints `GET /api/snapshots`, `POST /api/snapshots`, `POST /api/snapshots/load`.
- **Zero-New-Tool MCP Snapshot Persistence & 11-Check E2E (`bin/passport-mcp.mjs`, `test/e2e_mcp_full.mjs`):**
  - Extended `passport_world_state` (`save_snapshot_name`, `list_snapshots`) and `passport_rollback` (`snapshot_name`) within the strict `6`-tool / `24 KB` cap and verified save/list/restore + path-traversal rejection (`11/11` checks).
- **10-Stage Live Godot 4.4.1 WS E2E, Demo 1 Named Snapshot UI & CDP Stage 5c (`demos/voxel-sandbox/`, `test/e2e_demo1_cdp.mjs`, `test/e2e_godot4_ws.mjs`, `src/core/voxel_world.mjs`, `test/run_tests.mjs`):**
  - Added recursive `canonicalJson()` key-sorted serialization in `VoxelWorld.canonicalStateSha256()` so Godot 4 `JSON.stringify` / Python dictionary key-sorting stays checksum-identical across engines, Named Snapshot save/list/load UI in Demo 1 (`#snapshot-name-input`, `#btn-save-named-snapshot`, `#snapshots-list`), live CDP Stage 5c round-trip + tamper proof (`0` JS/HTTP errors), 10-stage Godot 4.4.1 `import_snapshot` -> rollback E2E, and **Suite 37** (**`37/37` suites PASS**, exact `304 -> 304` zero trace leak).

## `v3.3.0` — Tamper-Proof Portable World Snapshots (`wishsmith.passport_snapshot/1`), Snapshot-to-GLB/OBJ CLI & 3-Engine Live Sync
- **Portable Snapshot Runtime & Security Verification (`src/protocol/passport_runtime.mjs`, `types/index.d.ts`):**
  - Added `PassportRuntime.exportSnapshot()` and `PassportRuntime.importSnapshot()` implementing `wishsmith.passport_snapshot/1` with dual `canonical_sha256` (`SNAPSHOT_CHECKSUM_MISMATCH`) and `zobrist_hash` (`SNAPSHOT_ZOBRIST_MISMATCH`) tamper checks, `DoubtKitGuard` grounding verification (`DOUBT_KIT_BLOCKED` on floating geometry), mandatory pre-import SHA-256 atomic backup (`reason: 'pre_import'`), and live `snapshot_imported` event emission.
- **Server Endpoints, Snapshot-to-GLB/OBJ CLI & 3-Engine Adapters (`bin/passport-server.mjs`, `bin/passport-export.mjs`, `adapters/`):**
  - Added `GET /api/snapshot` (incl. `?download=1`), `POST /api/import-snapshot`, WS `import_snapshot` / `snapshot_imported` broadcast, `exportSnapshotToMesh` + `--from-snapshot <path>` on `passport-export.mjs`, Demo 1 `Save Snapshot` / `Load Snapshot` UI (`demos/voxel-sandbox/`), `PassportClient.importSnapshot()` (Web/TS), `PassportClient.gd` (`snapshot_imported` + `import_snapshot`, wired into Godot 4 Demo 1 `_on_snapshot_imported`), and `PassportClient.cs` (`ImportSnapshotAsync`).
- **Docs, Showcase Hub & Suite 36 (`docs/`, `scripts/build_site.mjs`, `test/run_tests.mjs`):**
  - Synced `PASSPORT_PROTOCOL_V1.md`, `SDK_QUICKSTART.md`, `README.md`, rebuilt `site/`, and added **Suite 36** (**`36/36` suites PASS**, exact `304 -> 304` zero trace leak).

## `v3.2.0` — 100% 20/20 Forge Batch 2 Pre-Staging, 75-Task Compound Eval, 304-Trace `v320` RLVR Drop & MCP `multi_step` Support
- **100% 20/20 Forge Batch 2 Wildlife & Hero Props Pre-Staged (`src/core/pantry_resolver.mjs`, `src/brain/brain_adapter.mjs`, `demos/`):**
  - Pre-staged the remaining 11 Batch 2 items (`animal_sloth`, `animal_squirrel`, `animal_ladybug`, `animal_butterfly`, `animal_dolphin`, `animal_whale_baby`, `animal_unicorn_baby`, `prop_treehouse_cozy`, `prop_lighthouse_coastal`, `prop_pirate_ship`, `prop_hot_air_balloon`) with `y=0` grounding, NL routing (preserving `build_treehouse` & `build_lighthouse` skill routing), WebGL procedural fallbacks, and Godot 4 `CRITTER_PALETTE` entries (`545` total Pantry assets).
- **MCP `multi_step` Payload Trimming & 75-Task Eval Harness (`bin/passport-mcp.mjs`, `bin/passport-eval.mjs`, `bin/passport.mjs`, `.github/workflows/ci.yml`):**
  - Extracted `stripBlocks()` in `passport-mcp.mjs` so multi-step transactions stay compact under the strict `24 KB` budget without truncation, and expanded `EVAL_BENCHMARK_TASKS` to **`75` tasks** (`38 world_builder` incl. `multi_step` & Batch 2 spawns, `7` settlements, `22` Arcade across all `20/20` genres, `8` Safety Critic -> **`75/75` PASS, `100.0%`, `0.9985` mean reward**).
- **304-Trace `v320` RLVR Corpus & Suite 35 (`scripts/generate_rlvr_traces.mjs`, `docs/SDK_QUICKSTART.md`, `docs/PASSPORT_PROTOCOL_V1.md`, `test/run_tests.mjs`):**
  - Crossed **`304` verified RLVR traces** (`283` ChatML SFT / `21` DPO / `254` GRPO, `0` replay errors), synced `SDK_QUICKSTART.md` & `PASSPORT_PROTOCOL_V1.md`, rebuilt `site/`, and added **Suite 35** (**`35/35` suites PASS**, exact `304 -> 304` zero trace leak).

## `v3.1.0` — Transactional Compound Prompts (`multi_step`), Dynamic Learned-Skill Routing, 9-Stage Godot 4 WS E2E & Live CDP `+ Teach Skill` + `storybook_hamlet` Proofs
- **Compound Multi-Step Prompts & Dynamic Voyager Skill Routing (`src/brain/brain_adapter.mjs`, `src/protocol/passport_runtime.mjs`, `src/rlvr/grpo_reward.mjs`, `types/index.d.ts`):**
  - Added `action: "multi_step"` planning, schema sanitization, sequential DoubtKitGuard GRPO scoring, and transactional pre-mutation atomic SHA-256 backup + auto-rollback (`pre_multi_backup_id`) so compound prompts like `"Build a bamboo pavilion 10 blocks west, then spawn a giant panda 6 blocks east"` either succeed cleanly together or roll back to exact initial Zobrist hash (without affecting mansion multi-animal prompts or `patch_blueprint` follow-ups).
  - Added dynamic NL routing in `planSpatialIntentLocal(..., skills)` so any custom Voyager skill learned at runtime via `save_skill` can immediately be invoked by natural-language name (`"Build a gd shrine 10 blocks ahead"`).
- **9-Stage Live Headless Godot 4.4.1 WS E2E & Demo 1 Parity (`demos/godot4-voxel-sandbox/scripts/main.gd`, `test/e2e_godot4_ws.mjs`, `docs/GODOT4_PROTOCOL31_BRIDGE.md`):**
  - Wired `skill_saved` signal handling and all 9 pre-staged Forge Batch 2 animals into `demos/godot4-voxel-sandbox/scripts/main.gd`, and upgraded `test/e2e_godot4_ws.mjs` to 9 stages proving `save_skill("build_gd_shrine")` -> `skill_saved` broadcast (`51+` skills) -> live NL execution -> byte-identical rollback to `0000000000000000`.
- **Live Chrome CDP Proofs for `+ Teach Skill` Modal & `storybook_hamlet` (`test/e2e_demo1_cdp.mjs`, `test/e2e_coop_village_cdp.mjs`, `scripts/build_site.mjs`, `test/run_tests.mjs` Suite 34):**
  - Extended `e2e_demo1_cdp.mjs` (Stage 5b interactive `#teach-panel` -> WS `build_cdp_obelisk` -> click build -> Undo), `e2e_coop_village_cdp.mjs` (`storybook_hamlet` screenshot + Undo), Showcase Hub card #10, and added **Suite 34** (`34/34` suites PASS, `292 -> 292` zero trace leak).

## `v3.0.0` — 50/50 Voyager Skills, Batch 2 Wildlife Pre-Staging, `storybook_hamlet` 6th Theme, Demo 1 `+ Teach Skill` Modal & 70-Task 20-Genre Eval
- **50/50 Grounded Voyager Spatial Skills (`src/skills/community/`, `demos/voxel-sandbox/offline_skills.js`):**
  - Added 5 grounded wildlife habitat skills (`build_bamboo_pavilion`, `build_otter_dock`, `build_bunny_warren`, `build_cat_cafe`, `build_flamingo_lagoon` -> **`50/50` skills `100/100` DoubtKitGuard PASS** and uncompressed Godot 4 `.glb` certified, `43` community skills = `80,472` bytes offline).
- **Forge Batch 2 Wildlife Pre-Staging (`src/core/pantry_resolver.mjs`, `src/brain/brain_adapter.mjs`, `demos/voxel-sandbox/sandbox.js`):**
  - Pre-staged 9 grounded (`y=0`, `MIT`) Batch 2 wildlife descriptors (`animal_otter`, `animal_hedgehog`, `animal_bunny`, `animal_corgi`, `animal_cat_calico`, `animal_panda_giant`, `animal_turtle`, `animal_flamingo`, `animal_duckling`) with disambiguated NL routing (`red panda` vs `panda_giant`, `cat cafe` vs `food cafe`, `otter dock` vs `pier dock`) and procedural WebGL fallbacks.
- **6th Settlement Theme `storybook_hamlet` & Demo 1 `+ Teach Skill` Modal (`src/protocol/coop_coordinator.mjs`, `demos/voxel-sandbox/`, `types/index.d.ts`):**
  - Added 6th transactional settlement `storybook_hamlet` (`build_bamboo_pavilion`, `build_otter_dock`, `build_bunny_warren`, `build_cat_cafe` -> `6/6` themes `.glb` certified) and an interactive **`+ Teach Skill`** modal (`#btn-toggle-teach`, `#teach-panel`, `saveSkill()`) wired live to WS `save_skill` / `skill_saved`.
- **70-Task Full 20/20 Arcade Genre Eval & `v300` RLVR Dataset Drop (`bin/passport-eval.mjs`, `scripts/generate_rlvr_traces.mjs`, `test/run_tests.mjs` Suite 33):**
  - Expanded canonical eval harness to **`70` tasks** (`33 world_builder`, `7 village_composer`, `22 arcade_dual_loop` covering **ALL `20/20` Arcade genres**, `8 safety_critic` -> **`70/70` PASS, `100.0%`, `0.9984` reward**) and generated `292` canonical traces (`271` ChatML SFT / `21` DPO / `244` GRPO); added **Suite 33** (`33/33` suites PASS, zero trace leak).

## `v2.9.0` — 60-Task RLVR Eval Benchmark, Live Voyager `save_skill` Broadcast & Synced Protocol Specs
- **60-Task 4-Track RLVR Benchmark (`bin/passport-eval.mjs`, `bin/passport.mjs`, `.github/workflows/ci.yml`):**
  - Expanded canonical evaluation harness from `50` to **`60` tasks** (`30 world_builder` incl. all 5 new Forge habitats & standalone `spawn_pantry_asset`, `6 village_composer` incl. `wildwood_frontier`, `16 arcade_dual_loop` covering `14` Arcade genres incl. `rhythm_beat`, `puzzle_sokoban`, `maze_adventure`, `fishing_pond`, and `8 safety_critic` rejections -> **`60/60` PASS, `100.0%` Pass@1, `0.9981` mean reward**).
- **Live Voyager `save_skill` Broadcast & 3-Engine Adapter Parity (`bin/passport-server.mjs`, `src/protocol/passport_runtime.mjs`, `adapters/`, `demos/voxel-sandbox/sandbox.js`):**
  - Added isolated `skillsDir` injection, WS `save_skill` handler, and real-time `skill_saved` broadcast across BOTH `POST /api/save-skill` and WebSocket connections so concurrent clients refresh their Skill Library live.
  - Added `PassportClient.saveSkill(spec)` (`adapters/web/passport-client.mjs` + `types/index.d.ts`), `save_skill(spec)` / `skill_saved` (`adapters/godot4/PassportClient.gd` synced across both Godot 4.4.1 demos), `SaveSkillAsync(specJson)` (`adapters/unity/PassportClient.cs`), and live `skill_saved` toast/drawer sync in Demo 1.
- **Synced Protocol Specifications, Showcase Site & Suite 32 (`docs/PASSPORT_PROTOCOL_V1.md`, `docs/GODOT4_PROTOCOL31_BRIDGE.md`, `scripts/build_site.mjs`, `test/run_tests.mjs`):**
  - Updated protocol docs to reflect `45/45` skills, `5` themes, `/api/pantry` filtering, `save_skill`/`skill_saved` broadcasts, `60`-task eval, and Section 5 Godot 4.4.1 WS E2E parity; added **Suite 32** (**`32/32` suites PASS**, `278 -> 278` zero trace leak).

## `v2.8.0` — 45/45 Voyager Skills (All 17 Forge Animals Paired!), `wildwood_frontier` 5th Theme, Live Godot 4.4.1 Racer WS E2E & CLI `bench`/`site`
- **45/45 Verified Voyager Spatial Skills (`src/skills/community/`, `demos/voxel-sandbox/`):**
  - Added 5 grounded Forge-animal habitat skills (`build_reef_cove` with octopus & penguin, `build_woodland_lodge` with deer & owl, `build_owl_roost` with owl & fox, `build_spider_grotto` with spider & earthworm, and `build_compost_garden` with earthworm, bee & chicken -> **`45/45` skills `100/100` DoubtKitGuard PASS** and uncompressed Godot 4 `.glb` verified).
  - Updated `demos/voxel-sandbox/offline_skills.js` (`38` community skills, `73,339` bytes), `DEFAULT_SKILLS`, `COMMUNITY_MATCHERS`, and `scripts/generate_rlvr_traces.mjs` (`278` canonical traces -> `257` ChatML SFT, `21` DPO, `230` GRPO).
- **5th Settlement Theme `wildwood_frontier` (`src/protocol/coop_coordinator.mjs`, `src/brain/brain_adapter.mjs`, `types/index.d.ts`, Demo 1):**
  - Added `wildwood_frontier` (`build_reef_cove`, `build_woodland_lodge`, `build_spider_grotto`, `build_compost_garden`) across coordinator, NL prompts (`"Compose a wildwood frontier village"`), TypeScript definitions, and Demo 1 theme cycle (`5/5` village themes `.glb` certified).
- **Live Headless Godot 4.4.1 Dual-Loop Racer WS E2E & CLI Umbrella Expansion (`test/e2e_godot4_racer_ws.mjs`, `bin/passport.mjs`, `test/run_tests.mjs` Suite 31):**
  - Added `test/e2e_godot4_racer_ws.mjs` instantiating the real `demos/godot4-kart-racer/scripts/main.gd` + `PassportClient.gd` over live WebSockets (`0.09 ms` reflex tick, `ws_connected: true`, `strategy_updates: 4`, `apex_hug`), wired `bench` and `site` into `bin/passport.mjs`, and expanded `test/run_tests.mjs` to **`31/31` suites PASS** (`278 -> 278` zero trace leak).

## `v2.7.0` — Richer 6-Tool Scoped MCP (`dry_run`, Pantry Filters, `diff_from`), Cross-Engine Adapter & Unity Telemetry Fix, XSS-Safe RLVR Explorer
- **6-Tool Scoped MCP Upgrades (`bin/passport-mcp.mjs`, strict `6`-tool budget, `<= 24 KB`):**
  - Added optional `diff_from` (`"empty"`, `"latest"`, or backup ID) to `passport_world_state` attaching compact `diffWorldStates()` deltas without sample bloat.
  - Added `pantry_category`, `pantry_license` (`MIT`/`CC0-1.0`), and `pantry_limit` (`1..30`) filtering to `passport_list_skills`.
  - Added `dry_run` preview validation (`runtime.previewSkill()`) to `passport_execute_skill` with zero world mutation.
- **Unity Telemetry Envelope Fix & Web/Unity Adapter Parity (`src/protocol/passport_runtime.mjs`, `adapters/web/passport-client.mjs`, `adapters/unity/PassportClient.cs`, `types/index.d.ts`):**
  - Updated `handleRaceTelemetry()` to unwrap nested Unity `{ type: "telemetry", telemetry: {...} }` envelopes automatically.
  - Upgraded `adapters/web/passport-client.mjs` with `on(eventType, cb)` event filtering, `connect(timeoutMs)` timeout control, `updatePlayer()`, Promise-returning `sendTelemetry()`, and clean `close()` timer cleanup; synced `types/index.d.ts`.
  - Upgraded `adapters/unity/PassportClient.cs` with `autoReconnect`, `reconnectIntervalSec`, `DisconnectAsync()`, `CoopListAsync()`, and `UpdatePlayerAsync()`.
- **GitHub Pages Showcase Hub & XSS-Safe Sliceable RLVR Explorer (`scripts/build_site.mjs`, `test/e2e_explorer_cdp.mjs`):**
  - Updated showcase captions/benchmarks in `site/index.html` (`523`-asset Pantry `v1.3.0`, 8-stage Godot 4 Demo 1 & Dual-Loop Godot 4 Demo 2) and hardened `site/explorer.html` with `textContent`-safe DOM rows, **Copy JSON** (`#btn-copy-trace`), and **Download Filtered JSONL** (`#btn-download-filtered`).
  - Added **Suite 30** (`test/run_tests.mjs`), passing **`30/30` suites** with zero trace leak (`258 -> 258`), **`50/50` model benchmark (`100.0%`)**, all 6 Chrome CDP proofs, 8-stage Godot 4 WS E2E, and Web/Godot 4 visual `FLOAT_CHECK ok`.

## `v2.6.0` — Zero-Leak Test Isolation, Enriched Directional/Spawner RLVR Drop, Demo 1 Blueprint & Diff Tab, & Godot 4.4.1 Racer Parity
- **Zero-Leak Test Isolation & Enriched RLVR Corpus (`test/run_tests.mjs`, `scripts/generate_rlvr_traces.mjs`):**
  - Fixed 4 `startPassportServer()` calls in `test/run_tests.mjs` (`srv_obj`, `srv_glb`, `srv_village`, `srv_diff`) to use isolated `baseDir` folders so `npm test` causes **0** trace leaks into `traces/passport_traces.jsonl` (`258 -> 258`).
  - Expanded `scripts/generate_rlvr_traces.mjs` with cardinal/relative directional builds (`east`, `west`, `north`, `to the right`, `to the left`, `behind me`) and standalone `spawn_pantry_asset` prompts (`258` canonical traces -> `237` ChatML SFT, `21` DPO, `211` GRPO; `0` replay/schema errors) and dropped `_v260` JSONL files to Session 2.
- **Demo 1 World & Blueprint Inspector Tab (`demos/voxel-sandbox/index.html`, `demos/voxel-sandbox/sandbox.js`):**
  - Added 3rd drawer tab (`#tab-world` -> **Skills | Pantry | World**) displaying live Zobrist hash, block/entity counts, live `GET /api/diff` breakdown (`#world-diff-box`, **Refresh Diff**, **Undo Backup**), and active `blueprint_id` cards with 1-click quick-patch buttons (**`+ Roof`**, **`+ Balcony`**, **`+ Frog`**) wired to `patchBlueprint()`.
- **Native Godot 4.4.1 Dual-Loop Racer Parity (`demos/godot4-kart-racer/scripts/main.gd`):**
  - Connected `passport_connected`, `passport_disconnected`, and `race_strategy_received`, added `PASSPORT_WS_URL` auto-connect with `register_hook()`, `2 Hz` `send_telemetry()` across AI karts, `boost_now` acceleration bursts, lap counting, autopilot mode (`KEY_T`), manual grid reset (`KEY_R`), boost (`KEY_B`), connect (`KEY_C`), and live banter/telemetry HUD.
- **Suite 29 & Chrome/Godot 4 Proofs (`test/run_tests.mjs`, `test/e2e_demo1_cdp.mjs`):**
  - Verified **`29/29` suites PASS**, **`50/50` eval PASS (`100.0%`)**, all 6 Chrome CDP proofs (incl. `#tab-world` & `#tab-pantry`), 8-stage Godot 4.4.1 WS E2E, and Web/Godot 4.4.1 `FLOAT_CHECK ok` visual checks (`0` cleanliness hits).

## `v2.5.0` — Live Pantry & Forge Quick-Spawner UI, Standalone Asset Spawn Planning, Godot 4 Demo Full Parity & `.d.ts` Bidirectional Gate
- **Demo 1 Live Pantry & Forge Quick-Spawner Drawer (`demos/voxel-sandbox/index.html`, `demos/voxel-sandbox/sandbox.js`):**
  - Added a **Skills | Pantry** tabbed drawer (`#tab-skills`, `#tab-pantry`) with license/category pills (`All`, `MIT Forge`, `Animals`), live search (`#pantry-filter` wired to `GET /api/pantry` in live mode and built-in `21` assets offline), MIT/CC0 badges, and **1-click grounded (`y=0`) spawning** in front of the player via `spawn_pantry_asset` with atomic SHA-256 backup + Undo support (`window.__PASSPORT_SANDBOX__.spawnPantryAsset` / `searchPantry`).
- **Standalone Natural-Language Asset Spawning (`src/brain/brain_adapter.mjs`, `docs/SDK_QUICKSTART.md`):**
  - Added `PROP_PATTERNS` (`prop_lantern`, `prop_oak_tree`, `prop_golf_windmill`, `prop_cozy_mansion`, `vehicle_kart_racer`) and standalone `spawn/place/summon/drop/put` routing in `planSpatialIntentLocal()` with `resolveSpatialDirection()` offsets and player-column / spawn-pad avoidance (preserving follow-up `patch_blueprint` cues cleanly).
- **Native Godot 4.4.1 Demo Full Protocol Parity & 8-Stage WS E2E (`demos/godot4-voxel-sandbox/scripts/main.gd`, `test/e2e_godot4_ws.mjs`):**
  - Upgraded `demos/godot4-voxel-sandbox/scripts/main.gd` with full `PassportClient.gd` signal coverage (`passport_connected`, `passport_disconnected`, `build_completed`, `rollback_requested`, `coop_result_received`, `guard_blocked`, `state_received`), `CRITTER_PALETTE` color/dimension grounding across 15 critters/props, `_apply_full_snapshot()`, `PASSPORT_WS_URL` auto-connect, and interactive hotkeys (`1` Mansion, `2` Sanctuary Village, `3` Spawn Red Panda, `U` Undo, `R` Sync, `C` Connect).
  - Upgraded `test/e2e_godot4_ws.mjs` from 7 to **8 live Godot 4.4.1 headless WS stages** (adding live `spawn_pantry_asset("animal_red_panda")` -> `request_state()` -> `state_received` -> atomic rollback to `0000000000000000`).
- **Strict `.d.ts` Bidirectional Export Parity & Suite 28 (`types/index.d.ts`, `test/run_tests.mjs`, `bin/passport-eval.mjs`):**
  - Fixed `BUILTIN_PANTRY_ASSETS` declaration type (`Array<Record<string, unknown>>`), added **Suite 28** verifying bidirectional `src/index.mjs` <-> `types/index.d.ts` export parity + standalone spawn routing + Godot 4 parity/byte-sync, and extended `e2e_demo1_cdp.mjs` (Step 5 live Quick-Spawner UI -> `animal_red_panda` -> Undo) and `e2e_forge_animals_cdp.mjs` (7th live WebP Forge `animal_capybara` spawn). Verified **`28/28` suites PASS**, **`50/50` eval PASS (`100.0%`)**, all 6 Chrome CDP proofs PASS, 8-stage Godot 4.4.1 WS E2E + visual `FLOAT_CHECK ok`.

## `v2.4.0` — 50-Task RLVR Model Benchmark + `--compare` Scorecard, `BrainAdapter` `--model`/`--endpoint` Wiring, Cardinal Directions & Filtered `/api/pantry`
- Upgraded [`bin/passport-eval.mjs`](./bin/passport-eval.mjs) from 40 to **50 canonical tasks** across 4 tracks (`world_builder`: 25 incl. all 5 wildlife sanctuaries + directional cues, `village_composer`: 5 incl. `enchanted_sanctuary`, `arcade_dual_loop`: 12 across 10 genres, `safety_critic`: 8 incl. `DK-OVERHANG-01` & `DK-ENTITY-GROUND-01`), adding `--out <file.json>` and `compareEvalReports()` (`--compare base.json cand.json --markdown`) for head-to-head `Wishsmith-GameCoder` A/B grading.
- Fixed `BrainAdapter` (`src/brain/brain_adapter.mjs`) so `model` & `endpoint` options cleanly configure Ollama, OpenAI-compat, and Claude backends (verified against an in-process mock Ollama server in Suite 27) and exported `resolveSpatialDirection()` (`north`, `south`, `east`, `west`, `behind`, `to the left`, `to the right`) with player-safe bounds clamping.
- Upgraded `PantryResolver.searchAssets()` (`src/core/pantry_resolver.mjs`, `types/index.d.ts`) and `GET /api/pantry` (`bin/passport-server.mjs`) with `license` (`MIT`/`CC0-1.0`), `category`, and `limit` query filtering (`{ ok, count, total_catalog, assets }`).
- Expanded `test/run_tests.mjs` to **`27/27` suites PASS** and verified 100% export parity in `types/index.d.ts`.

## `v2.3.0` — Resilient Godot 4 & Unity Adapters, 7-Stage Godot 4.4.1 `compose_village` E2E, `passport-init --ci`, `wishsmith-passport info` & `enchanted_sanctuary` CDP Proof
- Upgraded `adapters/godot4/PassportClient.gd` (synced byte-identically to both `demos/godot4-voxel-sandbox` & `demos/godot4-kart-racer`) with opt-in `auto_reconnect`, `reconnect_interval_sec`, `request_state()`, and `state_received` signal; added `PatchBlueprintAsync` & `RequestStateAsync` to `adapters/unity/PassportClient.cs`.
- Upgraded `test/e2e_godot4_ws.mjs` to a **7-Stage Live Headless Godot 4.4.1 WS E2E** verifying live `compose_village("enchanted_sanctuary")` (`4` plots, `464` blocks, `11` streamed entities) and atomic rollback to `0000000000000000`.
- Added `--ci` workflow generator (`.github/workflows/passport-check.yml`) to `bin/passport-init.mjs` and structured JSON `wishsmith-passport info` to `bin/passport.mjs`.
- Preserved full `state.blueprints` (exact AABB bounds) & entities in WS `compose_village` replies (`bin/passport-server.mjs`), updated `getWorldDiff()` + `#btn-world-diff` in Demo 1 to diff entire multi-plot settlements against `pre_village`, and certified `enchanted_sanctuary` + `#skill-filter` live in `test/e2e_coop_village_cdp.mjs` (`docs/images/demo1_enchanted_sanctuary.png`) and **Suite 26** (`26/26` suites PASS).

## `v2.2.0` — 40/40 Voyager Skills (5 Wildlife Sanctuaries), `enchanted_sanctuary` Theme, Exact Declarative AABB Bounds & Unified `wishsmith-pantry v1.3.0` (523/523) Certification
- Expanded the Voyager Executable Spatial Skill Library from `35` to **`40/40` verified grounded skills** (`33` community + `7` built-in primitives) in `src/skills/community/`: `build_animal_sanctuary` (red panda, koala, capybara), `build_dragon_roost` (baby dragon dais), `build_koi_pond` (axolotl & rain frog), `build_beehive_apiary` (bee & fox), and `build_ice_igloo` (two arctic penguins), paired with NL routing in `src/brain/brain_adapter.mjs` and refreshed `demos/voxel-sandbox/offline_skills.js` (`65,765` bytes).
- Fixed `SkillRegistry.compileDeclarativeSkill` (`src/skills/registry.mjs`) to compute tight exact 3D AABB bounds across generated blocks/entities (replacing hardcoded `+8`).
- Added 4th transactional settlement theme **`enchanted_sanctuary`** to `VILLAGE_THEMES` (`src/protocol/coop_coordinator.mjs`, `types/index.d.ts`, `brain_adapter.mjs`, Demo 1 theme cycle), wired Demo 1 Skills Drawer search filter (`#skill-filter`), and certified **`40/40` skills + `4/4` themes** exporting to uncompressed Godot 4 `.glb` via `passport-export --verify-all`.
- Expanded RLVR corpus (`scripts/generate_rlvr_traces.mjs`) to **`232` canonical traces** (`211` PASS across all 40 skills & 4 village themes + `21` BLOCK; `passport-rlvr-export` emitting `211` ChatML SFT / `21` DPO / `185` GRPO) and certified **Session 3's unified `wishsmith-pantry v1.3.0` (`523/523` CC0+MIT GLBs)** in Suite 25 (`25/25` suites PASS).

## `v2.1.0` — Live Session 2 Forge Batch 1 (20/20 MIT WebP PBR Animals), Multi-Catalog `PantryResolver` & Textured GLB WebGL Renderer
- Upgraded [`src/core/pantry_resolver.mjs`](./src/core/pantry_resolver.mjs) (`splitCatalogPaths`, `catalogRoots`, `hasGlbRoots`, `resolveGlbFilePath`, re-exported & typed in `src/index.mjs` / `types/index.d.ts`) to load multiple semicolon/comma-separated catalogs (`PASSPORT_PANTRY_CATALOG` + `PASSPORT_FORGE_CATALOG`), merge entries in precedence order, resolve `.glb` files per-asset root (`PASSPORT_PANTRY_ROOT` + `PASSPORT_FORGE_ROOT`) with strict path-traversal containment, and include all **17/17** Forge living animals (`animal_bee`, `animal_deer`, `animal_dragon_baby`, `animal_earthworm`, `animal_octopus`, `animal_spider`, etc.) with `src/brain/brain_adapter.mjs` NL cues.
- Upgraded [`demos/voxel-sandbox/glb_loader.js`](./demos/voxel-sandbox/glb_loader.js) and [`demos/voxel-sandbox/sandbox.js`](./demos/voxel-sandbox/sandbox.js) with zero-dependency `TEXCOORD_0` + `COLOR_1` + `EXT_texture_webp` binary GLB extraction (`texturedPrimitives`) and a WebGL 1.0 textured PBR shader pass (`texProg` + `URL.createObjectURL` texture upload) alongside grounded procedural WebGL fallbacks for all 17 Forge animals.
- Upgraded `bin/passport-server.mjs` (`/api/health` `pantry_glb_enabled`, `/api/pantry-glb/:id`, WS `hello`) for multi-catalog / multi-root streaming without hardcoding any local user paths.
- Expanded `test/run_tests.mjs` to **`24/24` suites** (Suite 24 verifying all 6 newly staged critters, multi-catalog merge/security, synthetic `EXT_texture_webp` GLB parsing, and live `20/20` Forge Batch 1 certification) and added [`test/e2e_forge_animals_cdp.mjs`](./test/e2e_forge_animals_cdp.mjs) proving 6 live WebP-textured MIT animals in Headless Chrome (`docs/images/demo1_forged_mit_animals.png`).

## `v2.0.0` — Automated 40-Task RLVR Model Evaluation Harness (`passport-eval`), Pre-Staged TRELLIS Critters & Full Cross-Engine Verification
- Added [`bin/passport-eval.mjs`](./bin/passport-eval.mjs) (`wishsmith-passport eval` / `npm run eval:local`, wired into CI) benchmarking brain backends across **40 tasks / 4 tracks** (`world_builder`: `20/20`, `village_composer`: `4/4`, `arcade_dual_loop`: `10/10`, `safety_critic`: `6/6` -> **`40/40` `100.0%` Pass@1, `100.0%` Safety Block Rate, `0.9971` mean GRPO reward, `1.43 ms` mean latency**).
- Pre-staged grounded critters (`animal_axolotl`, `animal_red_panda`, `animal_penguin`) across `src/core/pantry_resolver.mjs`, `src/brain/brain_adapter.mjs`, and WebGL `drawAnimal()` in `demos/voxel-sandbox/sandbox.js` alongside live `getWorldDiff()` inspector hook.
- Expanded `test/run_tests.mjs` to **`23/23` suites** (Suite 23 verifying pre-staged TRELLIS critters grounded `100/100` PASS and `40/40` `runPassportEval` PASS), updated showcase hub (`scripts/build_site.mjs`), and verified both native Godot `4.4.1` demos (`FLOAT_CHECK ok engine=godot4 tier=visual`) + WebGL Chrome CDP + `503/503` Pantry `v1.2.0` + `100/100` Arcade `v1.0.1`.

## `v1.9.0` — Deterministic GRPO Verifiable Reward Oracle (`grpo_reward.mjs`), Unified Umbrella CLI (`bin/passport.mjs`) & `docs/SDK_QUICKSTART.md`
- Added [`src/rlvr/grpo_reward.mjs`](./src/rlvr/grpo_reward.mjs) (`extractJsonFromCompletion`, `scoreGrpoCompletion`, `scoreGrpoBatch`, re-exported via `src/index.mjs` and typed in `types/index.d.ts`) grading raw or fenced JSON completions across `world_builder`, `compose_village`, and 20-genre Arcade sandboxes with `DoubtKitGuard` + `COOP-R2` + strategy validation (`reward ∈ [-1.0, +1.0]`).
- Preserved actual `{ ops, entities }` payloads inside `PassportRuntime.executeRawOps` RLVR traces (`src/protocol/passport_runtime.mjs`) so all `21/21` hard-negative DPO `rejected` completions carry genuine structural violations (`meanChosen = 1.0 > meanRejected < 0`).
- Added unified CLI umbrella [`bin/passport.mjs`](./bin/passport.mjs) (`wishsmith-passport <serve|mcp|init|doctor|export|rlvr|score|replay>`) with `--self-test` & stdin batch scoring (`score:self-test`, wired into CI), plus developer walkthrough [`docs/SDK_QUICKSTART.md`](./docs/SDK_QUICKSTART.md) linked from the GitHub Pages hub.
- Expanded `test/run_tests.mjs` to **`22/22` suites** (`Suite 22` scoring all `191` ChatML SFT rows at `meanReward >= 0.85` and separating all `21` DPO pairs).

## `v1.8.0` — Unsloth RLVR Dataset Compiler (`passport-rlvr-export`), World Diff API (`GET /api/diff`) & Full TypeScript SDK (`types/index.d.ts`)
- Added [`bin/passport-rlvr-export.mjs`](./bin/passport-rlvr-export.mjs) (`wishsmith-passport-rlvr` / `npm run export:rlvr`, wired into CI via `--verify-all`) compiling `wishsmith.passport_trace/1` trajectories (`212` canonical traces) into Unsloth/TRL-ready **ChatML SFT (`191` rows)**, **DPO preference pairs (`21` pairs with non-empty `blocked_codes`)**, and **GRPO online-reward prompts (`165` prompts)** for Session 2's `Wishsmith-GameCoder` trainer.
- Added read-only `BackupManager.loadBackup()` (`src/core/backup_manager.mjs`), deterministic `diffWorldStates()` (`src/core/voxel_world.mjs`, re-exported from `src/index.mjs`), and `GET /api/diff?from=<backup_id|latest|empty>` on `bin/passport-server.mjs` without mutating backup manifest `restored` flags.
- Added full TypeScript SDK declarations in [`types/index.d.ts`](./types/index.d.ts) (`package.json` `"types"` + `"exports"`) verified by `test/run_tests.mjs` **Suite 21** for **100% programmatic export parity** across all `47` symbols exported by `src/index.mjs`.

## `v1.7.0` — Natural-Language & 1-Click 4-Building Village Composer Across WebGL, CLI (`--theme`), Godot 4.4.1 & Unity
- Added natural-language `compose_village` planning and schema validation (`src/brain/brain_adapter.mjs`, `src/protocol/passport_runtime.mjs`) mapping prompts like `"Compose a harbor town settlement"` or `"Build a medieval keep village"` cleanly across `cozy_meadow`, `medieval_keep`, and `harbor_town`.
- Added `--theme <theme>` full-settlement export (`exportVillageToMesh`) to [`bin/passport-export.mjs`](./bin/passport-export.mjs) and upgraded `--verify-all` in CI to certify all **`35/35` Voyager skills** PLUS all **`3/3` 4-plot village themes** export into grounded Godot 4.4.1 `.glb` assets with `0` failures.
- Added 1-click **Compose: Medieval / Harbor / Meadow** settlement button (`#btn-village-theme`, `composeVillage(theme)`) to Demo 1 (`demos/voxel-sandbox/`) supporting both live WS `pendingRollbackId` atomic undo and offline static Pages builds (`demo1_medieval_village.png`: `4` plots, `1,050` blocks, `4,590` exported `.glb` triangles verified round-trip via `WishsmithGlbLoader` in `test/e2e_coop_village_cdp.mjs`).
- Added `compose_village` parity across Godot 4.4+ (`adapters/godot4/PassportClient.gd` synced to both native Godot `4.4.1` demos) and Unity (`adapters/unity/PassportClient.cs`), verified `FLOAT_CHECK ok engine=godot4 tier=visual` on both Godot 4.4.1 projects, expanded `test/run_tests.mjs` to `20/20` suites (`Suite 20`), and grew the RLVR corpus to **`212` verified traces** (`191` PASS + `21` BLOCK).

## `v1.6.0` — 35/35 Voyager Spatial Skills, Transactional 4-Plot Village Composer & 503/503 Pantry `v1.2.0` Certification
- Expanded the Voyager Executable Spatial Skill Library from `30` to **`35/35` verified grounded skills** (`src/skills/community/`: `build_dungeon_gate`, `build_food_cafe`, `build_wizard_tower`, `build_boat_house`, `build_stone_arch_bridge`), wired NL routing in `src/brain/brain_adapter.mjs`, updated Demo 1 UI & offline bundle (`28` community skills = `57,855` bytes), and certified all `35/35` skills compile into uncompressed Godot 4.4.1 `.glb` assets via `node ./bin/passport-export.mjs --verify-all` (`0` failures).
- Added **`CoopCoordinator.composeVillage()`** & `VILLAGE_THEMES` (`cozy_meadow`, `medieval_keep`, `harbor_town`) in `src/protocol/coop_coordinator.mjs` (re-exported in `src/index.mjs`), with `POST /api/compose-village`, WS `compose_village`, and `PassportClient.composeVillage()` executing 4-agent non-overlapping settlements with all-or-nothing transactional SHA-256 rollback (verified in `test/run_tests.mjs` Suite 19).
- Validated **`wishsmith-pantry v1.2.0`** (**503/503** CC0 assets across `10` categories incl. Dungeon, Food, Characters & Animals + **40** sampled binary `.glb` inspections with `0` Draco) alongside **`wishsmith-arcade v1.0.1`** (**100/100** hooks across `20/20` genres).
- Expanded the RLVR trajectory corpus (`scripts/generate_rlvr_traces.mjs`) to **`206` verified traces** (`185` PASS + `21` BLOCK; `passport-replay.mjs` `0` schema errors / `0` replay failures), verified by `e2e_explorer_cdp.mjs` (`206` traces, `35` skills).

## `v1.5.0` — Binary glTF 2.0 (`.GLB`) Voxel Exporter, Procedural 30-Skill-to-GLB CLI (`passport-export`) & Non-Destructive Trace Hygiene
- Added [`exportWorldToGlb`](./src/core/mesh_exporter.mjs) (re-exported from `src/index.mjs`, sharing hidden-face culling cleanly with `exportWorldToObj`) to emit zero-dependency, uncompressed, centered (`X/Z = 0`), grounded (`minY = 0.0`) glTF 2.0 binary `.glb` assets with PBR materials (glass `BLEND`, lantern emissive, 0 Draco, 0 mesh quantization) plus `GET /api/export-glb` on `bin/passport-server.mjs`.
- Added 1-click **Export .GLB** (`#btn-export-glb`, `exportBuildGlb()`) to Demo 1 (`demos/voxel-sandbox/`) enabling instant offline/live binary `.glb` downloads verified round-trip through `window.WishsmithGlbLoader.parseGlbArrayBuffer` in `test/e2e_coop_village_cdp.mjs`.
- Added [`bin/passport-export.mjs`](./bin/passport-export.mjs) (`wishsmith-passport-export` / `npm run export:skill`) compiling & validating all `30/30` Voyager skills into Godot 4.4.1 compatible `.glb` / `.obj` assets via `inspectGlbBuffer()` (`--verify-all` wired into `.github/workflows/ci.yml`).
- Fixed non-destructive RLVR trace hygiene in `test/e2e_demo1_cdp.mjs` & `test/e2e_demo2_cdp.mjs` (`PASSPORT_WRITE_REPO_TRACES=1` opt-in so full `181`-trace corpus is never overwritten during CDP verification) and aligned `hasQuantization` reporting in `bin/passport-doctor.mjs`.
- Expanded `test/run_tests.mjs` to `18/18` suites (Suite 18 verifying `.GLB` export, browser parser round-trip, `30/30` skill batch export, `passport-doctor` strict inspection, and live `GET /api/export-glb`).

## `v1.4.0` — Face-Culled Voxel-to-OBJ/MTL 3D Mesh Exporter & `passport-doctor` Game Diagnostic CLI
- Added [`src/core/mesh_exporter.mjs`](./src/core/mesh_exporter.mjs) (`exportWorldToObj`, `exportWorldToMtl`, re-exported via `src/index.mjs`) with 6-neighbor hidden-face culling, `0.75 m` voxel pitch, vertex deduplication, material grouping (`mat_1_stone`..`mat_12_slate_roof`), `50%` interior face culling on solid clusters, and `GET /api/export-obj` + `GET /api/export-mtl` endpoints on `bin/passport-server.mjs`.
- Added 1-click **Export .OBJ** button (`#btn-export-obj`, `exportBuildObj()`) to Demo 1 (`demos/voxel-sandbox/`) supporting both live server and static Pages offline builds with identical `mat_<id>_<name>` material groups, verified live via Chrome CDP in `test/e2e_coop_village_cdp.mjs`.
- Added [`bin/passport-doctor.mjs`](./bin/passport-doctor.mjs) (`wishsmith-passport-doctor` / `npm run doctor`) checking `passport.json` schema (`wishsmith.passport_hook/1`), Dual-Loop action dispatch bounds, engine adapter presence (`--strict`), Godot 4.4.1 GLB compatibility (Draco/quantization rejection), and static code safety; wired into `.github/workflows/ci.yml` across all 4 built-in demos.
- Expanded `test/run_tests.mjs` to `17/17` suites (Suites 16 & 17) and updated `scripts/build_site.mjs`, `docs/PASSPORT_PROTOCOL_V1.md`, and `README.md`.

## `v1.3.0` — Valid-JSON 24 KB MCP Server, Full 6-Tool MCP E2E, Pages RLVR Trace Explorer & Demo 2 AI Presets
- Hardened `bin/passport-mcp.mjs` `capPayload()` so every response stays valid, parseable JSON strictly `<= 24 KB`, and added `PASSPORT_SKILLS_DIR` isolation in `src/skills/registry.mjs`.
- Added full 10-check stdio JSON-RPC 2.0 MCP suite `test/e2e_mcp_full.mjs` (wired into `.github/workflows/ci.yml`), verifying all `6` tools (`initialize`, `tools/list`, `ping`, `-32601`, `passport_list_skills`, `passport_execute_skill`, `passport_world_state` at `9,616` bytes `<= 24 KB`, `passport_patch_blueprint`, `passport_rollback`, and isolated `passport_save_skill` PASS/BLOCK).
- Built interactive zero-CDN **RLVR Trajectory & Skill Explorer** (`site/explorer.html` + `site/data/passport_traces.jsonl`) verified via Chrome CDP (`test/e2e_explorer_cdp.mjs`: `176` traces -> `21` BLOCK -> `7` `DK-FLOAT-01`, `site_explorer_preview.png`).
- Added live **AI Personality Presets** (`AI: Pro`, `AI: Wild`, `AI: Chill`) in Demo 2 Kart Racer (`demos/kart-racer/`), verified by `e2e_demo2_cdp.mjs` (`0.0568 ms` reflex) and `wishsmith check --engine web` (`FLOAT_CHECK ok`).

## `v1.2.0` — 30/30 Voyager Skills, 6-Stage Godot 4.4.1 Protocol E2E & Full Pantry `v1.1.0` (`377/377` GLBs) Validation
- Added 5 grounded Voyager community skills (`build_space_launchpad`, `build_observatory`, `build_library`, `build_market_stall`, `build_courtyard_fountain` -> **30/30** skills `100/100 PASS` in `36.99 ms` + `46.6 KB` offline bundle), wired NL routing & `176`-trace RLVR corpus (`155` PASS + `21` BLOCK).
- Added Co-Op helpers (`coop_register`, `coop_execute`, `coop_undo`) to both Godot `PassportClient.gd` and Unity `PassportClient.cs`, and upgraded `test/e2e_godot4_ws.mjs` to a live **6-stage Godot 4.4.1 WS E2E** (`connected -> preview_skill -> mansion build -> rollback -> COOP-R2-YARD-VIOLATION -> apex_hug race`).
- Validated **377/377** `wishsmith-pantry v1.1.0` assets (`+71` Space, Stylized Nature & Indoor Furniture models, `25` live `inspectGlbFile` binary checks) and **100/100** `wishsmith-arcade v1.0.1` hooks.

## `v1.1.0` — Full Offline 25-Skill Pages Hub, Live 2-Agent Co-Op Village & Dry-Run Preview UI
- Added `scripts/generate_offline_skills.mjs` generating `demos/voxel-sandbox/offline_skills.js` (`36.5 KB`) so all **25/25** Voyager spatial skills work cleanly even on static GitHub Pages without a live server.
- Expanded `demos/voxel-sandbox/sandbox.js` with grounded (`y = 0`) procedural 3D voxel meshes for `horse`, `zebra`, `sheep`, `pig`, `llama`, `capybara`, and `pug` (alongside `cow`, `koala`, `frog`, and live CC0 `.glb` streaming), interactive **Dry-Run Preview** (`Preview: ON/OFF`), and **2-Agent Co-Op Village** (`agent_west` cyan + `agent_east` amber avatars in isolated yards).
- Added live Chrome CDP test `test/e2e_coop_village_cdp.mjs` (`demo1_coop_village.png`, zero JS/HTTP errors, byte-identical rollback to `0000000000000000`).

## `v1.0.1` — 2-Job Pages Deployment, `passport-replay` RLVR Auditor CLI & Godot 4.4.1 `KIND_MAX=12` Parity
- Split `.github/workflows/pages.yml` into clean 2-job `build` + `deploy` pipeline so Pages retries never upload duplicate artifacts.
- Added [`bin/passport-replay.mjs`](./bin/passport-replay.mjs) (`npm run audit:traces` / `wishsmith-passport-replay`) to validate all `161` `wishsmith.passport_trace/1` records and deterministically replay `49` self-contained skills through `DoubtKitGuard` (`0` errors, wired into CI + Suite 15).
- Added material `12` (`slate_roof`) to Godot 4.4.1 Demo 1 (`KIND_MAX = 12` parity) and verified `FLOAT_CHECK ok engine=godot4 tier=visual` across both Godot 4.4.1 projects.

## `v1.0.0` — General Availability (`wishsmith.passport/1`)
- **25/25 Verified Voyager Spatial Skills:** Added 5 landmark skills (`build_tavern`, `build_clocktower`, `build_stable` with grounded paddock animals, `build_pagoda`, `build_amphitheater`) plus `spawn_pantry_asset` offset translation in `SkillRegistry`; all **25/25** pass `DoubtKitGuard` `100/100` in `32.03 ms`.
- **Formal Protocol Specification:** Published `docs/PASSPORT_PROTOCOL_V1.md` covering the 3-layer runtime, 19 REST endpoints, WebSocket wire protocol, schemas, safety invariants (`R1..R9`, `DK-*`, `COOP-*`), 6-tool MCP budget, and Web/Godot4/Unity adapters.
- **v1.0.0 Pages Showcase Hub & Full Cross-Engine QA:** Upgraded `scripts/build_site.mjs` + `scripts/capture_hub_screenshot.mjs`, expanded RLVR corpus to **161 verified traces** (`140` PASS + `21` BLOCK), and passed live Godot 4.4.1 WS E2E, live Chrome CDP (Demo 1 + Demo 2 + Pantry GLB), and `wishsmith check` Web QA (`FLOAT_CHECK ok`).

## `v0.9.0` — Voyager Critic Self-Repair, Dry-Run Preview & Co-Op Wire Protocol, Adapter Parity & Full Ecosystem Validation (`100/100` Arcade + `306/306` Pantry)
- Upgraded `src/brain/brain_adapter.mjs` with `sanitizeBuildIntent`, `sanitizeRaceStrategy`, auto provider detection (`OpenAI` / `Ollama` / local), Pantry `v1.0.0` animals (`horse`, `llama`, `pig`, `pug`, `zebra`), OpenAI race strategy, and `doubt_kit_findings` feedback loops.
- Upgraded `PassportRuntime` (`src/protocol/passport_runtime.mjs`) with non-mutating `previewSkill()`, embedded `CoopCoordinator`, and Voyager 1-turn Critic Self-Repair (`DK-R7-PLAYER-COLUMN -> PASS`).
- Exposed `/api/health`, `/api/spec`, `/api/preview-skill`, and REST + WebSocket `coop_*` endpoints on `bin/passport-server.mjs`; added public SDK barrel `src/index.mjs`; synced `PassportClient` across Web/Node, Godot 4.4+, and Unity.
- Added `test/e2e_brain_providers.mjs` (`5/5` checks PASS), upgraded Demo 1's 20-skill clickable inspector with zero-404 `has_glb` entity gating, expanded RLVR corpus to **146 traces** (`125` PASS + `21` BLOCK), and validated **100/100** `wishsmith-arcade v1.0.0` hooks & **306/306** `wishsmith-pantry v1.0.0` CC0 assets.

## `v0.8.0` — Live Godot 4.4.1 WebSocket E2E, 20 Voyager Skills & Open-Source Docs
- Expanded Voyager Skill Library to **20 verified skills** (`build_castle_keep`, `build_greenhouse`, `build_bakery`, `build_water_well`, `build_pier_dock`).
- Added live headless Godot 4.4.1 <-> `passport-server.mjs` TCP WebSocket integration test (`test/e2e_godot4_ws.mjs`) verifying `PassportClient.gd` signals end-to-end.
- Added `CONTRIBUTING.md`, `SECURITY.md`, and `CHANGELOG.md`.

## `v0.7.0` — 20/20 Arcade Genres (`60/60` Games), Chaos Stress Suite & Green Node 22 CI
- Completed `arcade_hook_driver.mjs` coverage across all **20 Arcade genres** (`snake_garden`, `breakout_paddle`, `dodge_meteor`, `memory_match`).
- Added 10-scenario adversarial chaos & fuzz suite (`test/chaos_stress_test.mjs`).
- Upgraded GitHub Actions CI to Node 22 (`completed / success` on Linux).

## `v0.6.0` — One-Command `passport-init` Bootstrapper & Live CC0 `.glb` Pantry Streaming
- Added `bin/passport-init.mjs` auto-detecting Godot 4, Web, and Unity projects.
- Verified live WebGL streaming of real Quaternius CC0 `.glb` animals (`animal_cow.glb`, `animal_sheep.glb`) in `test/e2e_pantry_glb_cdp.mjs`.

## `v0.5.0` — 16-Genre Arcade Driver, `CoopCoordinator`, Pages Hub & CI Workflows
- Added `CoopCoordinator` multi-agent yard isolation (`COOP-R2-YARD-VIOLATION`).
- Built zero-CDN GitHub Pages interactive showcase hub (`scripts/build_site.mjs`, `.github/workflows/pages.yml`).

## `v0.4.0` — RLVR Trace Factory, +4 Voyager Skills, Browser `.glb` Loader & Benchmarks
- Added `build_barn`, `build_lighthouse`, `build_watchtower`, `build_cottage`.
- Added `demos/voxel-sandbox/glb_loader.js`, `scripts/generate_rlvr_traces.mjs`, and `scripts/bench_passport.mjs`.

## `v0.3.0` — Native Godot 4.4.1 Demo 1 & Demo 2 (`FLOAT_CHECK ok`)
- Shipped native Godot 4.4.1 playable projects for both Voxel & Pantry Sandbox and 60 Hz Dual-Loop Kart Racer wired to `PassportClient.gd`.

## `v0.2.0` — 60 Hz Dual-Loop Kart Racer & Voyager Skills Expansion
- Shipped Demo 2 WebGL Kart Racer (`demos/kart-racer/`), `race_controller.mjs`, `glb_inspector.mjs`, and `build_windmill`/`build_treehouse`/`build_bridge`.

## `v0.1.0` — Core Runtime, 6-Tool MCP & Demo 1 Safe Co-Op Voxel Sandbox
- Shipped 3-layer Voyager runtime, `BackupManager` atomic SHA-256 verify-before-rename rollback, `DoubtKitGuard`, `passport-server.mjs`, `passport-mcp.mjs`, Demo 1 WebGL sandbox, Godot 4/Web/Unity adapters, and `GODOT4_PROTOCOL31_BRIDGE.md`.
