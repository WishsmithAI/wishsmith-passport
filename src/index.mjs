// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Agent Passport (wishsmith.passport/1) — Public SDK Barrel Export
 */

export { VoxelWorld, TokenBucket, MATERIALS, MATERIAL_BY_NAME, GRID_W, GRID_D, GRID_H, VOXEL_SIZE_M, KIND_MAX, diffWorldStates } from './core/voxel_world.mjs';
export { BackupManager } from './core/backup_manager.mjs';
export { validateBuildPlan, orderOpsBottomUpSupported } from './core/doubt_kit_guard.mjs';
export { PantryResolver, BUILTIN_PANTRY_ASSETS, splitCatalogPaths } from './core/pantry_resolver.mjs';
export { PantryPackReader, createPantryPackArchive } from './core/pantry_pack_reader.mjs';
export { TraceExporter } from './core/trace_exporter.mjs';
export { inspectGlbBuffer, inspectGlbFile } from './core/glb_inspector.mjs';
export { exportWorldToObj, exportWorldToMtl, exportWorldToGlb } from './core/mesh_exporter.mjs';
export { VILLAGE_THEMES } from './protocol/coop_coordinator.mjs';
export { extractJsonFromCompletion, scoreGrpoCompletion, scoreGrpoBatch } from './rlvr/grpo_reward.mjs';

export {
  lay_foundation,
  build_walled_room,
  build_gable_roof,
  add_porch_or_balcony,
  fence_pasture,
  spawn_pantry_asset,
  build_mansion,
  patch_blueprint,
} from './skills/primitives.mjs';
export { SkillRegistry, BUILTIN_PRIMITIVES } from './skills/registry.mjs';

export {
  BrainAdapter,
  planSpatialIntentLocal,
  planRaceStrategyLocal,
  sanitizeBuildIntent,
  sanitizeRaceStrategy,
  sanitizeHookDecision,
  resolveSpatialDirection,
} from './brain/brain_adapter.mjs';

export { validatePassportHook, decideHookAction } from './dual_loop/arcade_hook_driver.mjs';
export { COOP_TOYBOX_VERBS, WAVE8_COOP_VERBS, ALL_COOP_VERBS, COOP_VERB_SET, stepCoopVerbReflex } from './dual_loop/coop_verb_reflex.mjs';
export { WAVE8_LIVE_EDIT_VERBS, compileWave8Edit } from './skills/wave8_coop_edits.mjs';
export { parseLlmJson } from './brain/brain_adapter.mjs';
export { createCircuit, sampleTrack, findNearestU, stepKartReflex, createRaceState } from './dual_loop/race_controller.mjs';

export { PassportRuntime } from './protocol/passport_runtime.mjs';
export { CoopCoordinator } from './protocol/coop_coordinator.mjs';
export { RoomManager } from './protocol/room_manager.mjs';
export { attachWebSocketServer } from './protocol/ws_minimal.mjs';
export { buildWorldJsonPatch, applyWorldJsonPatch, applyJsonObjectPatch, escapeJsonPointer, unescapeJsonPointer } from './core/json_patch.mjs';
export { auditRepoProvenance, isCleanRoomTraceModel, isCleanRoomTraceRecord, ALLOWED_SPDX, BLOCKED_SHIPPING_RULES } from './core/license_firewall.mjs';
export { PassportClient } from '../adapters/web/passport-client.mjs';
export { ArcadeRoomBridge, parseRoomCodeFromHash } from '../adapters/web/arcade-room-bridge.mjs';
export {
  BYOS_VAULT_SCHEMA,
  PASSPORT_ID_RE,
  generatePassportId,
  isValidPassportId,
  sanitizePortableProfile,
  encryptByosPassportVault,
  decryptByosPassportVault,
  verifyByosVaultEnvelope,
} from './core/byos_vault.mjs';
export { GuestPassManager, buildCompactQrBadgeSvg } from './protocol/guest_pass_manager.mjs';
export {
  CRDT_ROOT_ID,
  CRDT_TRASH_ID,
  CRDT_SNAP_MM,
  CRDT_SECTOR_CELLS,
  CRDT_SECTOR_MM,
  CRDT_MAX_DELTA_BYTES,
  AUGUR_MAX_STATE_BYTES,
  validateCrdtNodeMeta,
  validateCrdtDeltaEnvelope,
  encodeCompactDelta,
  decodeCompactDelta,
  WishGraphLoroTreeCrdt,
  AugurBitwiseSectorPredictor,
  NaiveLinearSectorExtrapolator,
} from './protocol/loro_movable_tree_and_augur.mjs';
export {
  NAVMESH_SNAP_MM,
  NAVMESH_SECTOR_CELLS,
  NAVMESH_SECTOR_MM,
  NAVMESH_FLOOR_HEIGHT_MM,
  ZSTD_DICT_MAX_BYTES_DEFAULT,
  WEBRTC_SINGLE_MTU_TARGET_BYTES,
  SWEEP5_PASSPORT_LICENSE_ELECTIONS,
  stringPullPortalCorridor2D,
  IncrementalMultiFloorNavmesh,
  trainStaticWishGraphDictionary,
  WishGraphDictZstdCodec,
} from './protocol/spade_polyanya_nav_and_zstd_dict.mjs';
