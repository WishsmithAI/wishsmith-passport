# Wishsmith Agent Passport — SDK & CLI Quickstart (`wishsmith.passport/1`)

Get AI co-builders, 60 Hz race coaches, binary `.glb` / `.obj` exporters, and RLVR training pipelines running in under 60 seconds.

---

## 1. Unified Umbrella CLI (`bin/passport.mjs`)

```bash
node ./bin/passport.mjs --version
node ./bin/passport.mjs info
node ./bin/passport.mjs serve --port 47812
node ./bin/passport.mjs init /path/to/your-game-repo --ci
node ./bin/passport.mjs doctor --dir /path/to/your-game-repo --strict
node ./bin/passport.mjs export --skill build_mansion --out ./mansion.glb
node ./bin/passport.mjs export --theme medieval_keep --out ./medieval.glb
node ./bin/passport.mjs rlvr --format all --out ./datasets
node ./bin/passport.mjs score --self-test
node ./bin/passport.mjs eval --mode local --out ./base.json
node ./bin/passport.mjs eval --compare ./base.json ./cand.json --markdown
node ./bin/passport.mjs bench
node ./bin/passport.mjs site
node ./bin/passport.mjs replay
```

---

## 2. Node.js & TypeScript SDK (`src/index.mjs` + `types/index.d.ts`)

```js
import {
  PassportRuntime,
  exportWorldToGlb,
  exportWorldToObj,
  diffWorldStates,
  scoreGrpoCompletion,
} from 'wishsmith-passport';

const rt = new PassportRuntime({ baseDir: './world_data', brainMode: 'local' });

// 1. Safe co-building, standalone critter spawning & compound multi_step builds with mandatory SHA-256 backup + DoubtKitGuard
const buildRes = await rt.handlePrompt(
  'Build me a 2-story wooden mansion 10 blocks over there with a porch and 2 cows + a koala in a fenced yard'
);
await rt.handlePrompt('Spawn a baby unicorn 6 blocks east');
const multi = await rt.handlePrompt('Build a bamboo pavilion 10 blocks west, then spawn a giant panda 6 blocks east');
rt.rollback(multi.pre_multi_backup_id);

// 2. Read-only world delta inspection without mutating backup manifest
const prior = rt.backups.loadBackup(buildRes.backup_id);
const diff = diffWorldStates(prior.world, rt.world);
console.log(`Added ${diff.addedCount} blocks, entities:`, diff.entitiesAdded);

// 3. Export grounded binary .glb (zero Draco, zero quantization, minY = 0.0)
const { glbBuffer, stats } = exportWorldToGlb(rt.world, { objectName: 'player_mansion' });
console.log(`GLB ready: ${stats.triangles} tris, ${stats.bytes} bytes`);

// 4. Tamper-proof portable snapshot (`wishsmith.passport_snapshot/1`) + verified import & named library
const snapshot = rt.exportSnapshot(); // includes zobrist_hash + canonical_sha256
const savedSnap = rt.saveSnapshotFile('my_mansion'); // atomic write in saves/snapshots/my_mansion.json
const listRes = rt.listSnapshotFiles();
const restored = rt.loadSnapshotFile('my_mansion'); // SHA-256 + DoubtKitGuard + pre-import backup
// Or compile any saved snapshot directly via CLI:
// node ./bin/passport.mjs export --from-snapshot ./passport_snapshot.json --format glb --out ./world.glb

// 5. Transactional 4-plot settlement + byte-identical undo
// Themes: 'cozy_meadow' | 'medieval_keep' | 'harbor_town' | 'enchanted_sanctuary' | 'wildwood_frontier' | 'storybook_hamlet'
const village = rt.coop.composeVillage({ theme: 'storybook_hamlet' });
rt.rollback(village.pre_village_backup_id);
```

Multi-catalog CC0 Pantry + MIT Forge streaming env vars (runtime only):

```bash
export PASSPORT_PANTRY_CATALOG=/path/to/wishsmith-pantry/catalog.json
export PASSPORT_PANTRY_ROOT=/path/to/wishsmith-pantry
export PASSPORT_FORGE_CATALOG=/path/to/batch_1_living_animals/catalog.json
export PASSPORT_FORGE_ROOT=/path/to/batch_1_living_animals
node ./bin/passport.mjs serve --port 47812
```

---

## 3. Scoped 6-Tool MCP Server (`bin/passport-mcp.mjs`)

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

Every MCP reply is guaranteed valid JSON `<= 24 KB` across all 6 tools (`passport_world_state`, `passport_list_skills`, `passport_execute_skill`, `passport_patch_blueprint`, `passport_rollback`, `passport_save_skill`).

---

## 4. Godot 4.4+ & Unity Integration

1. Run `node ./bin/passport.mjs init /path/to/your-game` to install [`PassportClient.gd`](./../adapters/godot4/PassportClient.gd) or [`PassportClient.cs`](./../adapters/unity/PassportClient.cs) and a `wishsmith.passport_hook/1` `passport.json`.
2. Run `node ./bin/passport.mjs doctor --dir /path/to/your-game --strict` to verify schema, Dual-Loop action dispatch, adapter presence, uncompressed GLBs, and code hygiene.

---

## 5. Unsloth SFT / DPO / GRPO Training Loop (`Wishsmith-GameCoder`)

```bash
# Export 304 canonical traces -> ChatML SFT (283), DPO (21), and GRPO (254) JSONL
node ./bin/passport.mjs rlvr --format all --out ./datasets

# Grade live rollout completions via stdin using DoubtKitGuard + 20-genre Sandbox
cat rollouts.json | node ./bin/passport.mjs score

# Run 80-task multi-track benchmark (incl. Batches 5-7, 20/20 Arcade genres & --strict-llm zero-fallback precision)
node ./bin/passport.mjs eval --mode local --markdown
node ./bin/passport.mjs eval --preset 4b-v04 --out ./cand_4b.json
node ./bin/passport.mjs eval --mode ollama --model wishsmith-gamecoder:14b --strict-llm --out ./cand.json
```
