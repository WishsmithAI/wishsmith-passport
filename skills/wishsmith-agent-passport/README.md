# Wishsmith Agent Passport Skill (`MIT`)

Standalone AI-agent skill package for **`WishsmithAI/wishsmith-passport` (`wishsmith.passport/1`)** — structured for direct drop-in use in Claude Code, Codex CLI, Antigravity, Cursor, and PR submission to `gamedev-skills/awesome-gamedev-agent-skills` (`Apache-2.0`).

## Install as Agent Skill

Copy `SKILL.md` (or this entire folder) into your agent's skills directory:
- **Claude Code:** `.claude/skills/wishsmith-agent-passport/SKILL.md`
- **Antigravity:** `.agent/skills/wishsmith-agent-passport/SKILL.md`
- **Codex / Cursor:** `.codex/skills/wishsmith-agent-passport/SKILL.md`

## MCP Client Configuration (6 Scoped Tools, `<= 24 KB` JSON Replies)

```json
{
  "mcpServers": {
    "wishsmith-passport": {
      "command": "node",
      "args": ["./bin/passport-mcp.mjs"]
    }
  }
}
```

## Included Clean Examples

- [`examples/mansion_and_patch.json`](./examples/mansion_and_patch.json) — 2-story mansion + porch + fenced yard + live balcony/roof/animal patch
- [`examples/kart_dual_loop.json`](./examples/kart_dual_loop.json) — 60 Hz / 2 Hz Dual-Loop `wishsmith.passport_hook/1` kart racing telemetry contract
