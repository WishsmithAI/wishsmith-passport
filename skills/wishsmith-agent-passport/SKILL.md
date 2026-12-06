---
name: wishsmith-agent-passport
description: Safe real-time AI co-builder and 60 Hz co-player runtime (`wishsmith.passport/1`) for Godot 4, Unity, and Three.js/WebGL games with SHA-256 atomic backups, reversible RFC 6902 JSON Patch live edits, Voyager spatial skills, Smart GLB socket snapping, and a strict 6-tool MCP server.
license: MIT
tags:
  - gamedev
  - godot4
  - threejs
  - unity
  - mcp
  - voyager
  - co-play
  - world-building
---

# Wishsmith Agent Passport Skill (`wishsmith.passport/1`)

Use this skill whenever integrating an AI co-builder, world-building agent, or real-time 60 Hz NPC rival into a 3D or web game without risking floating geometry, player trapping, world corruption, or frame-rate stalls.

## Core Architecture (3-Layer Embodied Co-Play)

1. **Layer 1 — Deterministic Safety & 60 Hz Reflex Kernel (`< 1 ms`, zero LLM blocking)**
   - Mandatory **Atomic SHA-256 Backup** before every mutation (`saves/backups/pre_agent_<op_id>.json`) + 1-click byte-identical rollback and named `wishsmith.passport_snapshot/1` snapshots.
   - **Reversible RFC 6902 JSON Patch** (`patch` + `inverse_patch`) on every world edit, supporting multi-step undo/redo (`undo_patch` / `redo`) over WebSocket and HTTP.
   - **DoubtKitGuard Pre-Commit Grounding Gate:** Rejects `DK-NAN-01`, out-of-bounds (`DK-R1-BOUNDS`), floating blocks (`DK-FLOAT-01`), unsupported overhangs (`DK-OVERHANG-01`), player burial (`DK-R7-PLAYER-COLUMN`), spawn pad obstruction (`DK-R8-SPAWN-PAD`), and floating/clipping 3D props (`DK-ENTITY-GROUND-01`, `DK-ENTITY-CLIP-01`).
   - **Smart GLB Socket Snapping:** Reads `asset.extras.wishsmith.sockets` (`floor`, `top`, `front`, `back`) and dual `KHR_physics_rigid_bodies` + `OMI_physics_body` extensions for `0.00m` snap error across Godot 4.4–4.7+ and WebGL.

2. **Layer 2 — Voyager Executable Spatial Skill Library (`50+` Verified Skills)**
   - Compose parametric structures via verified primitives (`lay_foundation`, `build_walled_room`, `build_gable_roof`, `add_porch_or_balcony`, `fence_pasture`, `spawn_pantry_asset`, `build_mansion`) and community JSON skills (`build_castle_keep`, `build_koi_pond`, `build_windmill`, etc.).
   - Save newly invented buildings that pass `DoubtKitGuard` (`100/100`) into `skills/community/*.json`.

3. **Layer 3 — Async Tactical & Creative Brain (`0.5–2 Hz` Co-Play, `1–5s` Co-Build)**
   - Clean-room **Apache-2.0** local models: `wishsmith-gamecoder:4b-v04` (`Qwen/Qwen3-4B-Instruct-2507`), `wishsmith-gamecoder:7b`, `wishsmith-gamecoder:14b`, `qwen2.5-coder:7b`, plus Claude Code CLI, OpenAI-compatible runtime endpoints, and a strict **6-tool stdio MCP server**.
   - Hard RLVR telemetry isolation guarantees external MCP and proprietary frontier calls never enter clean-room local training corpora.

## Strictly 6 Scoped MCP Tools

| Tool | Purpose |
|---|---|
| `passport_world_state` | Read Zobrist/SHA-256 hash, blocks/entities diff, save/list portable snapshots |
| `passport_list_skills` | List Voyager spatial skills + search CC0/MIT Pantry 3D assets |
| `passport_execute_skill` | Execute or dry-run a skill with atomic SHA-256 backup + DoubtKitGuard |
| `passport_patch_blueprint` | Live-edit an existing `blueprint_id` in place (taller roof, balcony, props) |
| `passport_rollback` | Restore pre-agent SHA-256 backup or named snapshot (`100%` byte-identical) |
| `passport_save_skill` | Verify & save a new declarative Voyager spatial skill |

## Quick Commands

```bash
# Drop Passport into any Godot 4, Unity, or HTML5 project
npx wishsmith-passport init ./my-game --ci

# Diagnose hooks, uncompressed GLBs & schema compliance
npx wishsmith-passport doctor --dir ./my-game --strict

# Start local WS + HTTP sandbox & Studio/#room= co-play bridge
npx wishsmith-passport serve --port 47812

# Run clean-room SPDX license firewall
npx wishsmith-passport provenance . --json

# Run 6-tool stdio MCP server
npx wishsmith-passport mcp
```
