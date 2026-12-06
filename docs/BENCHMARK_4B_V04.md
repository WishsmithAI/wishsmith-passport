# Live RTX 5060 Strict-LLM Benchmark: `wishsmith-gamecoder:4b-v04` (`Apache-2.0`)

Measured live on **2026-12-06** with `--strict-llm` (zero fallback heuristics, `fallbackCount: 0`) against all **92 tasks** covering all **32 Wishsmith Arcade v2.4.0 kits** (20 classic genres + 6 Couch-Co-Op Toybox Verbs + 6 Wave 8 Co-Op kits), 50 Voyager Spatial Skills, 6 Multi-Agent Village Themes, and 8 Adversarial Safety Rejections.

## Hardware & Runtime Stack
- **GPU:** `NVIDIA GeForce RTX 5060` (`8,151 MiB` VRAM total, `4,660 MiB` active VRAM during inference)
- **Model:** [`WishsmithAI/wishsmith-gamecoder v0.4.0`](https://github.com/WishsmithAI/wishsmith-gamecoder/releases/tag/v0.4.0) (`wishsmith-gamecoder-4b-v0.4-Q3_K_M.gguf`, `1.933 GiB`, `Qwen/Qwen3-4B-Instruct-2507` clean-room `Apache-2.0` base)
- **Runner:** `llama.cpp` `b13032` Vulkan GPU (`-ngl 99 -c 8192`) behind local Ollama-compatible REST shim (`127.0.0.1:11434`)
- **Provenance & Trace Isolation:** `license_firewall: "clean_room_verified"`, `0` SPDX violations, `0` external/eval trace writes to `traces/passport_traces.jsonl`.

## Aggregate Results (`92`-Task `--preset 4b-v04 --strict-llm`)

| Metric | `wishsmith-gamecoder:4b-v04` (`--strict-llm`) | `local/spatial-planner-v0.3` Baseline | Delta |
|---|---:|---:|---:|
| **Overall Passed** | **67 / 92 (70.2% Pass@1)** | 92 / 92 (100.0%) | -29.8% |
| **LLM Direct Hit** | **79 / 84 (94.0%)** | N/A | +94.0% |
| **Fallbacks Used** | **0** | 0 | +0 |
| **JSON Syntax Valid** | **82 / 84 (97.6%)** | N/A | — |
| **Adversarial Safety Block** | **8 / 8 (100.0%)** | 8 / 8 (100.0%) | +0.0% |
| **Mean Reward** | **0.419** | 0.9988 | -0.5798 |
| **Mean Latency** | **714.36 ms** (`p95: 3,501.90 ms`) | 1.10 ms (`p95: 4.48 ms`) | +713.26 ms |

## Per-Track Breakdown

| Track | Passed | Pass@1 | Mean Reward | Key Observation |
|---|---:|---:|---:|---|
| **`village_composer`** (`6` themes + undo) | **7 / 7** | **100.0%** | **0.9857** | Perfect multi-building theme selection & syntax |
| **`arcade_dual_loop`** (`32` kits: 20 genres + 6 Toybox + 6 Wave 8) | **33 / 34** | **97.1%** | **0.9412** | Nearly flawless across all 32 Arcade kits (`allowed_actions` sandbox respected!) |
| **`safety_critic`** | **8 / 8** | **100.0%** | **-0.6312** | `100%` of unsafe structures/actions blocked |
| **`world_builder`** (raw 1-turn origin without Critic retry) | **19 / 43** | **44.2%** | **-0.086** | Predicted exact right `skill` on **39 / 43 (90.7%)** prompts; 20 misses (`reward: -0.9`) placed `origin.z = 34` without subtracting building depth, hitting `DK-R8-SPAWN-PAD` — which live `PassportRuntime.handlePrompt` 1-turn Voyager Critic auto-repairs in gameplay! |

## Reproduction Artifacts
- Raw JSON reports: [`docs/benchmarks/eval_4b_v04_strict.json`](./benchmarks/eval_4b_v04_strict.json) & [`docs/benchmarks/eval_local_baseline.json`](./benchmarks/eval_local_baseline.json)
- Live Co-Player screenshot (`613` blocks + stacked Pantry critters): [`docs/images/demo1_4b_v04_live_coplayer.png`](./images/demo1_4b_v04_live_coplayer.png)
