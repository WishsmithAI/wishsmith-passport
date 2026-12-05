# Wishsmith Agent Passport — Development & Self-Grade Log

## `v0.1.0` — Milestone 1: Core Runtime, 6-Tool MCP & Demo 1 Voxel/Pantry Sandbox

### Implemented & Verified
- **Layer 1 Safety Kernel (`src/core/`):**
  - `VoxelWorld`: `64×64×24` (`0.75m`) deterministic voxel grid, `KIND_MAX=12`, 64-bit BigInt Zobrist XOR hash, `R1..R8` safety checks, `4 edits/sec` (burst `8`) token bucket.
  - `BackupManager`: verify-before-rename atomic SHA-256 snapshots (`pre_agent_*`), full `VoxelWorld` Zobrist rebuild verification, tamper checksum rejection (`BACKUP_CHECKSUM_MISMATCH`), and multi-step undo cursor.
  - `DoubtKitGuard`: pre-commit simulator catching floating structures (`DK-FLOAT-01`), unsupported cantilevers (`DK-OVERHANG-01`), player trapping (`DK-R7-PLAYER-COLUMN`), spawn pad obstruction (`DK-R8-SPAWN-PAD`), and progressive `R6` order violations.
  - `PantryResolver` & `TraceExporter`: `wishsmith.pantry_catalog/1` search + `wishsmith.passport_trace/1` JSONL trace export.
- **Layer 2 Voyager Spatial Skill Library (`src/skills/`):**
  - `lay_foundation`, `build_walled_room`, `build_gable_roof`, `add_porch_or_balcony`, `fence_pasture`, `spawn_pantry_asset`, `build_mansion`, `patch_blueprint`, plus `SkillRegistry` with Doubt-Kit-gated `skills/community/` persistence (`build_garden_gazebo`).
- **Layer 3 Brain, Server & 6-Tool MCP (`src/brain/`, `bin/`):**
  - `BrainAdapter` (Ollama, Claude Code CLI with rate-limit/ToS circuit breaker, OpenAI-compat runtime env, deterministic local spatial planner).
  - `passport-server.mjs`: zero-dep HTTP + RFC 6455 WebSocket server (`wishsmith.passport/1`).
  - `passport-mcp.mjs`: zero-dep stdio JSON-RPC 2.0 MCP server exposing strictly `6` tools (`<= 24 KB` payload cap).
- **Demo 1 & Adapters (`demos/voxel-sandbox/`, `adapters/`, `docs/`):**
  - Offline WebGL 3D Sandbox with articulated player, embodied Agent Avatar, Pantry 3D animals (`animal_cow`, `animal_koala`, `animal_rain_frog`), wireframe blueprint overlay, and 1-click Undo Agent.
  - Drop-in adapters for Godot 4.4+ (`PassportClient.gd`), Web (`passport-client.mjs`), and Unity (`PassportClient.cs`) plus `docs/GODOT4_PROTOCOL31_BRIDGE.md`.

### Verification Evidence (`v0.1.0`)
- `node ./test/run_tests.mjs`: `6/6` unit & integration suites PASS.
- `node ./bin/passport-mcp.mjs --self-test`: PASS (`6` tools, `647` blocks built -> patched -> byte-identical restore to `0000000000000000`).
- `node ./test/e2e_demo1_cdp.mjs`: Chrome headless WebGL E2E PASS (`647 -> 771` blocks, `maxY 14 -> 18`, 4 verified screenshots, 5 `wishsmith.passport_trace/1` traces exported, `0` JS errors, `0` failed HTTP requests).
- `wishsmith check ./demos/voxel-sandbox --engine web --tier visual`: `FLOAT_CHECK ok engine=web_game tier=visual` (`PASS`, zero HUD overlaps/clipping).

### Honest Self-Grade (`0–100`)

| Axis | Score | Notes |
|---|---:|---|
| **Safety / Rollback** | **96** | Atomic SHA-256 verify-before-rename + tamper refusal + Zobrist parity + Doubt Kit grounding guard all verified live. |
| **Spatial Skill Quality** | **93** | Composable Voyager primitives + interior timber load-bearing pillars + live `patch_blueprint` diffing + gated community registry. |
| **60 FPS Co-Play Latency** | **89** | Non-blocking WebGL loop + progressive batching verified; Demo 2 60 Hz Dual-Loop Kart Racer scheduled for Milestone 2 (`v0.3.0`). |
| **Brain Portability** | **88** | Ollama, Claude CLI circuit-breaker, OpenAI-compat env adapter, and offline spatial planner implemented; live `Wishsmith-GameCoder` Ollama validation pending Session 2 GGUF drop. |
| **Fun Factor** | **91** | Embodied Agent Avatar + 3D cows/koala/rain frog + live roof/balcony/animal edits + instant undo feel snappy and safe. |
| **Overall (`v0.1.0`)** | **91.4** | All axes `>= 85`. Ready for Milestone 2 (Demo 2 60 Hz Kart Racer + Session 3 Pantry `.glb` wiring). |
