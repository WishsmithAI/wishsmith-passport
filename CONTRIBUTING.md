# Contributing to Wishsmith Agent Passport

Thank you for helping grow **WishsmithAI/wishsmith-passport**!

## Development Rules
- **Zero npm dependencies:** Keep the entire runtime pure Node.js (`>= 22.0.0`), browser WebGL/ESM, Godot 4.4+ GDScript, and Unity C#.
- **No dynamic code execution:** All spatial skills (`src/skills/community/*.json`) must stay purely declarative JSON verified by `DoubtKitGuard` (no `eval` or dynamic `Function` constructors).
- **Keep MCP lean:** Never exceed `6` tools in `bin/passport-mcp.mjs` (`<= 24 KB` reply cap).
- **Zero secrets or user paths:** Never commit API keys, `.wishsmith-cache/`, `saves/`, or machine-local paths.

## Adding a New Voyager Spatial Skill
1. Add a declarative skill JSON in `src/skills/community/<skill_name>.json` using verified primitives (`lay_foundation`, `build_walled_room`, `build_gable_roof`, `add_porch_or_balcony`, `fence_pasture`, `spawn_pantry_asset`) and grounded `box` offsets.
2. Add prompt keyword routing in `src/brain/brain_adapter.mjs` if applicable.
3. Add it to `test/run_tests.mjs` and `scripts/generate_rlvr_traces.mjs`, then run:
   ```bash
   node ./test/run_tests.mjs
   node ./test/chaos_stress_test.mjs
   node ./bin/passport-mcp.mjs --self-test
   node ./scripts/bench_passport.mjs
   ```

## Adding a New Game Genre Hook
1. Add a strict `allowed_actions`-filtered handler in `src/dual_loop/arcade_hook_driver.mjs`.
2. Add a test case to Scenario 7 of `test/chaos_stress_test.mjs` and `scripts/generate_rlvr_traces.mjs`.
