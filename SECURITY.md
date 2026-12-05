# Security Policy

## Core Safety Guarantees

1. **Mandatory Atomic Pre-Agent Backups (`src/core/backup_manager.mjs`):**
   Every mutating agent skill writes a canonical snapshot to `.tmp`, verifies its SHA-256 checksum AND full in-memory Zobrist XOR rebuild BEFORE atomic rename. If verification fails, the world mutation aborts immediately.
2. **Pre-Commit Grounding & Player Safety Guard (`src/core/doubt_kit_guard.mjs`):**
   Rejects floating blocks (`DK-FLOAT-01`), unsupported cantilevers (`DK-OVERHANG-01`), player trapping (`DK-R7-PLAYER-COLUMN`), spawn pad obstruction (`DK-R8-SPAWN-PAD`), and non-finite coordinates (`DK-NAN-01`) prior to commit.
3. **Strict Action & Yard Sandboxing (`src/dual_loop/arcade_hook_driver.mjs`, `src/protocol/coop_coordinator.mjs`):**
   External brains can only emit actions declared in `hook.allowed_actions` and only mutate inside their assigned co-op `yardBounds` (`COOP-R2-YARD-VIOLATION`).
4. **No Arbitrary Code Execution or Secret Persistence:**
   Community skills are strictly declarative JSON (no dynamic code execution via `eval` or `Function` constructors). OpenAI-compatible credentials are read strictly from runtime environment variables (`PASSPORT_LLM_API_KEY`) and never written to disk.
5. **Path-Traversal & GLB Guardrails:**
   `saveCommunitySkill` enforces `^[a-z0-9_]{3,48}$`, `/api/pantry-glb/:id` enforces root confinement + `inspectGlbFile` zero-Draco/zero-quantization checks, and `bin/passport-mcp.mjs` enforces `<= 6` tools and `<= 24 KB` responses.

## Reporting a Vulnerability
Please open a GitHub Security Advisory on `WishsmithAI/wishsmith-passport` with reproduction steps.
