# Wishsmith Agent Passport Protocol v1.0 (`wishsmith.passport/1`)

**`wishsmith.passport/1`** is an open-source, zero-dependency, engine-agnostic wire protocol and 3-layer embodied runtime allowing local LLMs (`Ollama` / `Wishsmith-GameCoder`), CLI coding agents, OpenAI-compatible endpoints, and scoped MCP agents to co-build and co-play inside live 3D games without risking world corruption, floating structures, player trapping, or frame-rate stalls.

---

## 1. Three-Layer Embodied Architecture

1. **Layer 1 — Deterministic 60 Hz Safety & Reflex Kernel (`< 1 ms`, zero LLM blocking):**
   - `VoxelWorld` (`0.75 m` integer voxel grid, `64x24x64`, material palette `0..12`, `O(1)` 64-bit Zobrist XOR state hash, `4 edits/sec` burst `8` token bucket).
   - `BackupManager` (mandatory atomic verify-before-rename `.tmp -> .json` pre-agent snapshot with SHA-256 verification and full in-memory Zobrist parity rebuild).
   - `DoubtKitGuard` (pre-commit 6-neighbor grounded BFS, overhang support check `<= 2`, `R6` progressive build ordering, `R7` 3×3 player personal-space guard, `R8` spawn pad guard, entity anti-clipping).
   - `CoopCoordinator` (`1–4` concurrent agents with strict non-overlapping `yardBounds` isolation and per-agent `undoAgent`).
   - `RaceController` (`60 Hz` deterministic Catmull-Rom spline steering, curvature drift, boost, and rival overtaking).

2. **Layer 2 — Executable Voyager Spatial Skill Library (`50 / 50` Skills):**
   - **7 Built-in Composable Primitives:** `lay_foundation`, `build_walled_room`, `build_gable_roof`, `add_porch_or_balcony`, `fence_pasture`, `spawn_pantry_asset`, `build_mansion`, plus live in-place `patch_blueprint`.
   - **43 Declarative Community Skills (`src/skills/community/*.json`):** `build_garden_gazebo`, `build_windmill`, `build_treehouse`, `build_bridge`, `build_barn`, `build_lighthouse`, `build_watchtower`, `build_cottage`, `build_castle_keep`, `build_greenhouse`, `build_bakery`, `build_water_well`, `build_pier_dock`, `build_tavern`, `build_clocktower`, `build_stable`, `build_pagoda`, `build_amphitheater`, `build_observatory`, `build_library`, `build_market_stall`, `build_courtyard_fountain`, `build_space_launchpad`, `build_dungeon_gate`, `build_food_cafe`, `build_wizard_tower`, `build_boat_house`, `build_stone_arch_bridge`, `build_animal_sanctuary`, `build_dragon_roost`, `build_koi_pond`, `build_beehive_apiary`, `build_ice_igloo`, `build_reef_cove`, `build_woodland_lodge`, `build_owl_roost`, `build_spider_grotto`, `build_compost_garden`, `build_bamboo_pavilion`, `build_otter_dock`, `build_bunny_warren`, `build_cat_cafe`, `build_flamingo_lagoon`.
   - Purely declarative JSON (`wishsmith.passport_skill/1`) verified by `DoubtKitGuard` before persistence (`PASSPORT_R` path-safe `[a-z0-9_]{3,48}`). Dynamic code execution is strictly forbidden.
   - **Automated RLVR Evaluation Harness (`bin/passport-eval.mjs`):** `92`-task benchmark across 4 tracks (`43 world_builder` incl. Batches 1–7 heroes/critters & compound `multi_step` prompts, `7 village_composer` across all 6 themes, `34 arcade_dual_loop` covering all **`32` Arcade v2.4.0 kits**: 20 genres + 6 Couch-Co-Op Toybox Verbs + 6 Wave 8 Co-Op kits, `8 safety_critic`) with `--preset 4b-v04`, `--strict-llm`, `--warmup`, `jsonValidRate`, and `--compare base.json cand.json --markdown`.

3. **Layer 3 — Async Brain Adapter & Voyager 1-Turn Critic Self-Repair:**
   - Pluggable providers: **Ollama**, **OpenAI-compatible REST** (runtime env vars only), **Claude Code CLI** (with automatic ToS/403/rate-limit circuit breaker), and zero-latency offline deterministic spatial & race planners.
   - Strict schema sanitization (`sanitizeBuildIntent`, `sanitizeRaceStrategy`) rejects malformed tool payloads or unknown skills before mutation.
   - **Voyager Critic Loop:** When an external brain emits a build rejected with `DOUBT_KIT_BLOCKED`, `PassportRuntime.handlePrompt` feeds exact `doubt_kit_findings` back for one automated self-repair turn (`critic_repaired: true`).

---

## 2. REST Control Surface (`bin/passport-server.mjs`)

Default bind: `http://127.0.0.1:47812/` (`PASSPORT_PORT` configurable).

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Runtime liveness, package version, loaded skill/hook/pantry/co-op counts, uptime |
| `GET` | `/api/spec` | Machine-readable contract versions, endpoints, WS message types, and guard codes |
| `GET` | `/api/state` | Live `wishsmith.passport_state/1` snapshot (`zobrist_hash`, `blocks`, `entities`, `blueprints`, `latest_backup`) |
| `GET` | `/api/skills` | List all verified built-in & community Voyager skills (`wishsmith.passport_skills/1`) |
| `GET` | `/api/backups` | List verified SHA-256 pre-agent backup manifests |
| `GET` | `/api/pantry?q=` | Search CC0 & MIT Forge 3D asset descriptors (`?q=&category=&license=&limit=`) |
| `GET` | `/api/pantry-packs` | Inspect `wishsmith.pantry_packs/1` Range-206 binary pack manifest & local/HTTP status |
| `GET` | `/api/pantry-glb/:id` | Stream root-confined or Range-206 SHA-256-verified `.glb` (`OMI_physics_body.collider` + `EXT_texture_webp`) |
| `GET` | `/api/coop/agents` | List registered multi-agent co-op builders and yard bounds |
| `GET` | `/api/export-obj` | Export the current world as a face-culled, grounded Wavefront `.obj` mesh (`0.75m` voxel scale; optional `?format=json`) |
| `GET` | `/api/export-mtl` | Export the Wavefront `.mtl` material palette (`mat_1_stone`..`mat_12_slate_roof`) |
| `GET` | `/api/export-glb` | Export the current world as a centered (`X/Z=0`), grounded (`minY=0.0`), uncompressed binary glTF 2.0 `.glb` ready for Godot 4.4+ / Three.js |
| `GET` | `/api/snapshot` | Export a tamper-proof portable `wishsmith.passport_snapshot/1` JSON with `zobrist_hash` + `canonical_sha256` (`?download=1` triggers download) |
| `GET` | `/api/snapshots` | List all named atomic snapshots saved in `saves/snapshots/` |
| `GET` | `/api/diff` | Compute read-only deterministic block + entity delta (`?from=<backup_id\|latest\|empty>`) without mutating backup manifest |
| `POST` | `/api/prompt` | Plan (Layer 3 + Critic retry) and execute/patch/rollback from natural language |
| `POST` | `/api/preview-skill` | Dry-run compile & `DoubtKitGuard` check (`dry_run: true`, zero world/backup mutation) |
| `POST` | `/api/execute-skill` | Execute a named Voyager skill with mandatory SHA-256 backup |
| `POST` | `/api/patch-blueprint` | Minimal-diff in-place edit on an existing `blueprint_id` |
| `POST` | `/api/rollback` | Restore byte-identically to `"latest"` or a named verified backup |
| `POST` | `/api/import-snapshot` | Verify checksum + Zobrist + DoubtKitGuard on a portable snapshot, create pre-import SHA-256 backup, and broadcast `snapshot_imported` |
| `POST` | `/api/snapshots` | Save an atomic verify-before-rename named snapshot to `saves/snapshots/<name>.json` (`SNAPSHOT_NAME_INVALID` on unsafe name) |
| `POST` | `/api/snapshots/load` | Verify checksum + Zobrist + DoubtKitGuard and restore a saved snapshot from `saves/snapshots/<name>.json` |
| `POST` | `/api/save-skill` | Validate and persist a new declarative `wishsmith.passport_skill/1` JSON and broadcast `skill_saved` over WS |
| `POST` | `/api/register-hook` | Register a game's `wishsmith.passport_hook/1` sidecar (`allowed_actions` sandbox) |
| `POST` | `/api/race-telemetry` | Asynchronous Layer 3 decision constrained to registered `allowed_actions` |
| `POST` | `/api/coop/register` | Register a co-op agent with explicit `[minX, minZ]..[maxX, maxZ]` yard bounds |
| `POST` | `/api/coop/execute` | Execute an isolated build inside the agent's yard (`COOP-R2-YARD-VIOLATION` on escape) |
| `POST` | `/api/coop/undo` | Roll back an individual co-op agent's most recent snapshot |
| `POST` | `/api/coop/wave8-edit` | Execute a Wave 8 Co-Op RFC 6902 live edit (`place_domino_chain`, `stack_critter_totem`, `flip_gravity_pad`, `toggle_magnet_node`, `queue_kitchen_order`, `spawn_parade_line`) and broadcast `wave8_edit` |
| `POST` | `/api/compose-village` | Transactional 4-plot multi-agent settlement composition (`cozy_meadow`, `medieval_keep`, `harbor_town`, `enchanted_sanctuary`, `wildwood_frontier`, `storybook_hamlet`) |

---

## 3. WebSocket Real-Time Wire Protocol (`ws://127.0.0.1:47812/`)

Every request message may include `"request_id"` for correlated async promises (`PassportClient.mjs`).

### Client -> Server Messages
- `prompt` `{ prompt, player_pos?, look_dir? }`
- `preview_skill` `{ skill, params }`
- `execute_skill` `{ skill, params, blueprint_id?, user_prompt? }`
- `patch_blueprint` `{ blueprint_id, patch, user_prompt? }`
- `rollback` `{ backup_id? }`
- `get_state` `{}`
- `player_update` `{ pos, look_dir }`
- `register_hook` `{ hook }`
- `telemetry` / `arcade_telemetry` `{ game_id, genre, kart_id?, lap?, rank?, gap_m?, next_curve?, ... }`
- `coop_register` `{ agent_id, yard_bounds }`
- `coop_execute` `{ agent_id, skill, params, blueprint_id?, user_prompt? }`
- `coop_undo` `{ agent_id }`
- `coop_list` `{}`
- `compose_village` `{ theme?, plots? }`
- `save_skill` `{ spec }`
- `import_snapshot` `{ snapshot }`
- `undo_patch` `{}` · `redo` `{}`
- `join_room` `{ room_id, peer_id?, role? }` · `leave_room` `{ room_id, peer_id? }` · `room_event` `{ room_id, event, payload? }`
- `wave8_edit` `{ verb, params?, room_id?, peer_id? }`

### Server -> Client Events & Replies
- On connect: `hello` `{ schema: "wishsmith.passport/1", pantry_glb_enabled, skills, rooms, state }`
- Request replies: `prompt_result`, `preview_result`, `skill_result`, `patch_result`, `rollback_result`, `import_snapshot_result`, `save_skill_result`, `state`, `hook_result`, `race_strategy`, `coop_result`, `error`
- Live world & room broadcasts: `build_started`, `patch_applied`, `patch_undone`, `patch_redone`, `room_state`, `room_event`, `block_batch` (chunks of `<= 64` R6-ordered ops for 60 FPS avatar placement), `entity_spawned`, `build_completed`, `rollback_completed`, `snapshot_imported`, `skill_saved`, `guard_blocked`

---

## 4. Ecosystem Data Contracts & Guard Codes

- **`wishsmith.passport_hook/1`:** Sidecar `passport.json` placed in any Web/Godot/Unity game root (`game_id`, `genre`, `mode`, `ws_port_default`, `allowed_actions[]`, `rollback_supported`). Layer 3 responses outside `allowed_actions` are rejected and safely clamped.
- **`wishsmith.passport_snapshot/1`:** Portable verified world snapshot (`schema`, `exported_at`, `zobrist_hash`, `canonical_sha256`, `block_count`, `entity_count`, `world`). Rejected with `SNAPSHOT_CHECKSUM_MISMATCH`, `SNAPSHOT_ZOBRIST_MISMATCH`, or `DOUBT_KIT_BLOCKED` on tamper/floating structures.
- **`wishsmith.passport_trace/1`:** Clean-room RLVR JSONL trajectory line emitted to `traces/passport_traces.jsonl` (`mode`, `model_id`, `user_prompt`, `world_context`, `actions`, `backup_verified`, `doubt_kit_verdict`, `doubt_kit_score`, `rollback_tested`, `zobrist_before`, `zobrist_after`). External MCP (`mcp/*`) and proprietary frontier model calls are strictly isolated from RLVR training corpora by `src/core/license_firewall.mjs`.
- **`wishsmith.rfc6902_patch/1`:** Bidirectional `RFC 6902` JSON Patch (`patch` + `inverse_patch` across `/blocks/...`, `/entities/...`, `/blueprints/...`) emitted on every build/patch for streaming diffs and multi-step `undo_patch` / `redo`.
- **`wishsmith.smart_glb/1` & `wishsmith.pantry_catalog/1`:** Verified CC0-1.0 / MIT glTF 2.0 descriptors (`id`, `category`, `glb_path`/`file`, `bbox_m`, `pivot_grounded_y: 0.0`, `asset.extras.wishsmith.sockets`, dual `KHR_physics_rigid_bodies` + `OMI_physics_body`, zero Draco, zero mesh quantization).
- **`wishsmith.studio_bridge/1` & `#room=` Rooms:** Multi-agent WebSocket rooms (`join_room`, `leave_room`, `room_state`, `room_event`) + `POST /api/studio/bridge` connecting `3D Wishsmith Studio` and Arcade `#room=` P2P rooms into isolated `4`-yard Passport sessions, paired with `GET /api/voices` (`36` Apache-2.0 Kokoro-82M + misaki Opus clips).
- **Deterministic Safety & Guard Codes:** `DK-NAN-01`, `DK-R1-BOUNDS`, `DK-R5-MATERIAL`, `DK-R6-UNSUPPORTED`, `DK-R7-PLAYER-COLUMN`, `DK-R8-SPAWN-PAD`, `DK-FLOAT-01`, `DK-OVERHANG-01`, `DK-ENTITY-GROUND-01`, `COOP-R2-YARD-VIOLATION`.

---

## 5. Scoped 6-Tool MCP Server & Drop-In Adapters

- **`bin/passport-mcp.mjs`** (stdio JSON-RPC 2.0, strictly `6` tools, `24 KB` payload cap): `passport_world_state` (with optional `diff_from` block/entity diff), `passport_list_skills` (with `pantry_category`, `pantry_license`, `pantry_limit`), `passport_execute_skill` (with read-only `dry_run` preview mode), `passport_patch_blueprint`, `passport_rollback`, `passport_save_skill`.
- **`bin/passport-init.mjs`** auto-detects project engines and installs:
  - **Godot 4.4+:** `adapters/godot4/PassportClient.gd` (see [`GODOT4_PROTOCOL31_BRIDGE.md`](./GODOT4_PROTOCOL31_BRIDGE.md))
  - **Web / Node.js `>= 22`:** `adapters/web/passport-client.mjs` + `src/index.mjs` barrel SDK
  - **Unity:** `adapters/unity/PassportClient.cs` (`ClientWebSocket` main-thread `ConcurrentQueue` dispatcher)
