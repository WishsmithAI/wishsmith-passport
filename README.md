# Wishsmith Agent Passport (`wishsmith.passport/1`)

**The open-source protocol and 3-layer Voyager runtime allowing local LLMs (`Ollama` / `Wishsmith-GameCoder`), Claude Code CLI, OpenAI-compatible models, or MCP agents (strictly `<= 6` tools) to join any game as a safe embodied co-builder with atomic SHA-256 backup/rollback and a growing Executable Spatial Skill Library.**

---

## Verified End-to-End Co-Builder Proof (Demo 1: Voxel & Pantry Sandbox)

| 1. Initial Meadow (`Zobrist: 0000000000000000`) | 2. Build 2-Story Mansion + Porch + Yard + Animals (`647` blocks, `PASS 100/100`) |
|---|---|
| ![Initial Meadow](./docs/images/demo1_01_initial.png) | ![Mansion Built](./docs/images/demo1_02_mansion_built.png) |

| 3. Live In-Place Edit: Taller Roof + 2nd-Floor Balcony + Rain Frog (`771` blocks) | 4. Undo Agent: Byte-Identical SHA-256 Rollback (`Zobrist: 0000000000000000`) |
|---|---|
| ![Live Edit](./docs/images/demo1_03_live_edited.png) | ![Rollback](./docs/images/demo1_04_rollback.png) |

---

## 3-Layer Voyager + Dual-Loop Architecture

1. **Layer 1 — Deterministic 60 Hz Safety & Reflex Kernel (`src/core/`):**
   - **Mandatory Atomic SHA-256 Backup (`backup_manager.mjs`):** Serializes to `.tmp`, verifies SHA-256 checksum AND full world Zobrist XOR rebuild BEFORE atomic rename. Mutating commands abort if backup verification fails.
   - **Doubt Kit Pre-Commit Grounding Guard (`doubt_kit_guard.mjs`):** Simulates edits and blocks floating roofs (`DK-FLOAT-01`), unsupported cantilevers (`DK-OVERHANG-01`), player-column trapping (`DK-R7-PLAYER-COLUMN`), spawn pad obstruction (`DK-R8-SPAWN-PAD`), and non-sequential `R6` placement (`DK-R6-UNSUPPORTED`).
   - **64-bit Zobrist XOR State Hash (`voxel_world.mjs`):** Deterministic `O(1)` block-state verification plus `4 edits/sec` (burst `8`) token bucket.
2. **Layer 2 — Growing Executable Spatial Skill Library (`src/skills/`):**
   - Built-in verified primitives: `lay_foundation`, `build_walled_room`, `build_gable_roof`, `add_porch_or_balcony`, `fence_pasture`, `spawn_pantry_asset`, `build_mansion`, plus live in-place `patch_blueprint`.
   - Community skills (`src/skills/community/*.json`): newly invented declarative skills are verified by `DoubtKitGuard` before saving.
3. **Layer 3 — Async Brain Adapter (`src/brain/brain_adapter.mjs`):**
   - Pluggable support for **Ollama**, **Claude Code CLI** (with automatic circuit-breaker on rate-limit/403/ToS warnings), **OpenAI-compatible APIs** (runtime env vars only), and a zero-latency deterministic local spatial planner.
   - Exports `wishsmith.passport_trace/1` trajectories (`traces/passport_traces.jsonl`) including positive `PASS` builds and hard-negative `BLOCK` traps.

---

## 5-Minute Quickstart (Zero npm Dependencies)

Prerequisites: **Node.js 18+** (built-in `WebSocket`, `fetch`, `crypto`, `http`) and **Chrome/Edge** for headless E2E verification.

```bash
# 1. Run unit & integration test suite (6 suites)
node ./test/run_tests.mjs

# 2. Verify the 6-tool stdio MCP server (initialize -> tools/list -> build -> patch -> rollback)
node ./bin/passport-mcp.mjs --self-test

# 3. Run the live Chrome CDP E2E Demo 1 verification (generates real screenshots + traces)
node ./test/e2e_demo1_cdp.mjs

# 4. Launch Demo 1 Voxel & Pantry Sandbox + WebSocket server (http://127.0.0.1:47812/?live=1)
node ./bin/passport-server.mjs
```

---

## 6-Tool Scoped MCP Server (`bin/passport-mcp.mjs`)

```json
{
  "mcpServers": {
    "wishsmith-passport": {
      "command": "node",
      "args": ["/path/to/wishsmith-passport/bin/passport-mcp.mjs"]
    }
  }
}
```

| Tool | Purpose |
|---|---|
| `passport_world_state` | Read Zobrist hash, block/entity counts, active `blueprint_id`s, and latest backup |
| `passport_list_skills` | List verified built-in & community spatial skills and search CC0 Pantry assets |
| `passport_execute_skill` | Execute a spatial skill with mandatory SHA-256 backup and Doubt Kit guard |
| `passport_patch_blueprint` | Patch an existing `blueprint_id` in place (minimal diff, zero stray blocks) |
| `passport_rollback` | Restore byte-identically to a verified pre-agent SHA-256 snapshot |
| `passport_save_skill` | Validate and persist a new declarative spatial skill into `skills/community/` |

---

## Drop-In Engine Adapters & Protocol-31 Spec

- **Web / Node:** [`adapters/web/passport-client.mjs`](./adapters/web/passport-client.mjs)
- **Godot 4.4+:** [`adapters/godot4/PassportClient.gd`](./adapters/godot4/PassportClient.gd) + [`docs/GODOT4_PROTOCOL31_BRIDGE.md`](./docs/GODOT4_PROTOCOL31_BRIDGE.md)
- **Unity:** [`adapters/unity/PassportClient.cs`](./adapters/unity/PassportClient.cs)
- **Hook Contract:** [`demos/voxel-sandbox/passport.json`](./demos/voxel-sandbox/passport.json) (`wishsmith.passport_hook/1`)

---

## License

MIT — see [LICENSE](./LICENSE).
