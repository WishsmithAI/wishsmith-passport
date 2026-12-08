<!-- SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith AI) -->
<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->

# Contributing to Wishsmith Agent Passport

Thank you for helping grow **WishsmithAI/wishsmith-passport**!

## Development Rules
- **Zero npm dependencies:** Keep the entire runtime pure Node.js (`>= 22.0.0`), browser WebGL/ESM, Godot 4.4+ GDScript, and Unity C#.
- **No dynamic code execution:** All spatial skills (`src/skills/community/*.json`) must stay purely declarative JSON verified by `DoubtKitGuard` (no dynamic script evaluation or runtime code constructors).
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

---

## Developer Certificate of Origin (DCO v1.1) — Required

Every pull request commit MUST include a `Signed-off-by:` trailer certifying the **Developer Certificate of Origin v1.1** (`developercertificate.org`). Sign off automatically with:

```bash
git commit -s -m "feat: describe your contribution"
```

This adds:

```text
Signed-off-by: Your Full Name <your.email@example.com>
```

> **Developer Certificate of Origin — Version 1.1**
>
> By making a contribution to this project, I certify that:
>
> (a) The contribution was created in whole or in part by me and I have the right to submit it under the open source license indicated in the file; or
>
> (b) The contribution is based upon previous work that, to the best of my knowledge, is covered under an appropriate open source license and I have the right under that license to submit that work with modifications, whether created in whole or in part by me, under the same open source license (unless I am permitted to submit under a different license), as indicated in the file; or
>
> (c) The contribution was provided directly to me by some other person who certified (a), (b) or (c) and I have not modified it.
>
> (d) I understand and agree that this project and the contribution are public and that a record of the contribution (including all personal information I submit with it, including my sign-off) is maintained indefinitely and may be redistributed consistent with this project or the open source license(s) involved.

---

## Inbound = Outbound Permissive Licensing

All accepted contributions follow our inbound = outbound permissive license charter:
- **Source Code, Adapters, MCP Server & Tooling:** `MIT OR Apache-2.0`
- **Community Skill Templates & Demo Assets:** `MIT OR CC0-1.0`

---

## Clean-Room Zero-Copyleft & Zero-Proprietary-Scrape Attestation

By opening a pull request, you attest that your contribution:
1. Contains **zero copyleft or non-commercial licenses/headers** and zero third-party dependencies with viral or acceptable-use-rider terms.
2. Contains **zero proprietary scraped datasets, zero external MCP/frontier-model trace contamination, and zero copyrighted third-party brand assets**.
3. Contains **zero local machine user paths, secrets, or committed model weights / unverified training shards** (`.gguf`, `.safetensors`, `.jsonl`).

Run the local contributor gate before pushing:

```bash
node ./scripts/verify_dco_and_cleanroom.mjs --self-test
```
