# Godot 4 Protocol-31 Bridge Specification (`wishsmith.passport/1`)

This specification defines how any deterministic Godot 4.4+ voxel builder or co-op adventure game integrates `WishsmithAI/wishsmith-passport` safely with **zero risk of world corruption, floating structures, or player trapping**.

---

## 1. Deterministic Voxel Plot Contract

| Parameter | Standard Value | Notes |
|---|---|---|
| Cell Size | `0.75 m` (or `1.5 m` coarse) | Integer grid coordinates `(x, y, z)` |
| Material IDs | `0 = air`, `1..12` | `KIND_MAX = 12` palette mapping |
| State Integrity | 64-bit Zobrist XOR Hash (`zobrist_hash`) | Updated in `O(1)` per block edit for LAN & rollback verification |
| Rate Limit | `4` edits/sec (burst `8`) | Matches progressive embodied Agent Avatar placement at 60 FPS |

---

## 2. Apply-Time Safety Rules (`R1..R9`)

Every incoming `block_batch` operation from `PassportClient.gd` MUST be checked by the host simulation before mutating live blocks:

1. **`R1` Plot Bounds:** `(x, y, z)` must remain inside the active build plot bounds.
2. **`R2 / R3` Ownership / Yard Scope:** Agent seat edits only permitted inside authorized yard / shared plot.
3. **`R4` Reach:** Embodied avatar moves within range before placing each progressive batch.
4. **`R5` Air / Material Check:** Place into air (`kind > 0`) or clear existing (`kind == 0`), valid `0 <= kind <= 12`.
5. **`R6` Grounded Support:** Placed blocks MUST have `y == 0` OR at least one 6-face non-air neighbor (zero floating blocks).
6. **`R7` Personal-Space Protection:** NEVER place blocks inside any player's 3×3 vertical column (`|x - px| <= 1 && |z - pz| <= 1`).
7. **`R8` Pad & Door Protection:** NEVER block spawn pads, spawn rings, or registered door landings.
8. **`R9` Token Bucket:** Apply-time rate limiter (`4 edits/sec`, burst `8`) prevents frame spikes and griefing.

---

## 3. Mandatory `pre_agent` Atomic SHA-256 Backup Contract

Any mutating agent command (`execute_skill`, `patch_blueprint`, `build_mansion`) MUST follow this strict verify-before-rename invariant before touching the live voxel state:

1. Add `"pre_agent"` to the game's backup reason enum.
2. Serialize the full world snapshot to `<backup_id>.tmp`.
3. Read back `<backup_id>.tmp`, compute SHA-256, and verify it equals the expected checksum.
4. Rebuild the world simulation in memory from the read-back buffer and assert `rebuilt.zobrist_hash == live.zobrist_hash`.
5. Atomically rename `<backup_id>.tmp -> <backup_id>.json` (or `.tbx`) and update `manifest.json`.
6. **Hard Abort Rule:** If backup verification returns `ok: false`, the agent mutation MUST NOT execute.

---

## 4. Live Blueprint Registry & 1-Click Rollback Flow

1. Client connects via `adapters/godot4/PassportClient.gd` (`ws://127.0.0.1:47812/`).
2. Player sends natural-language prompt -> Passport Layer 3 resolves Voyager skill -> Doubt Kit Guard simulates and passes (`verdict == "PASS"`).
3. Passport writes verified `pre_agent` SHA-256 backup -> emits `build_started`, progressive `block_batch` packets, `entity_spawned` (Pantry CC0 `.glb` grounded at `y = 0`), and `build_completed`.
4. Live follow-up edits call `patch_blueprint` on the same `blueprint_id` (computing exact minimal diff).
5. Clicking **Undo Agent** emits `rollback` -> host/server restores the verified `pre_agent` snapshot and asserts `restored.zobrist_hash == pre_agent.zobrist_hash` (byte-identical restoration across all LAN peers).
