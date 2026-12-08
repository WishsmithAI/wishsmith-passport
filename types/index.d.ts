/**
 * TypeScript SDK declarations for Wishsmith Agent Passport (wishsmith.passport/1)
 */

export type Vec3 = [number, number, number];
export type CardinalSide = 'north' | 'south' | 'east' | 'west';

export interface MaterialDef {
  id: number;
  name: string;
  color: string;
}

export interface VoxelOp {
  x: number;
  y: number;
  z: number;
  kind: number;
}

export interface EntitySpec {
  id: string;
  asset_id: string;
  pos: Vec3;
  yaw?: number;
  bbox_m?: Vec3;
  has_glb?: boolean;
  [key: string]: unknown;
}

export interface Bounds3D {
  min: Vec3;
  max: Vec3;
}

export interface BlueprintRecord {
  id: string;
  skill: string;
  params: Record<string, unknown>;
  bounds: Bounds3D;
  blocks: Array<[number, number, number, number]>;
  entityIds: string[];
}

export interface SerializedWorld {
  width: number;
  depth: number;
  height: number;
  zobrist_hash: string;
  player: { pos: Vec3; lookDir: Vec3 };
  spawnPads: Array<{ x: number; z: number; radius: number }>;
  blocks: Array<[number, number, number, number]>;
  blueprints: BlueprintRecord[];
  entities: EntitySpec[];
}

export interface DiffEntry {
  op: 'add' | 'remove' | 'replace';
  x: number;
  y: number;
  z: number;
  from: number;
  to: number;
}

export interface WorldDiffResult {
  identical: boolean;
  beforeBlocks: number;
  afterBlocks: number;
  addedCount: number;
  removedCount: number;
  changedCount: number;
  netDelta: number;
  zobristFrom: string;
  zobristTo: string;
  entitiesAdded: string[];
  entitiesRemoved: string[];
  sampleOps: DiffEntry[];
}

export declare const GRID_W: number;
export declare const GRID_D: number;
export declare const GRID_H: number;
export declare const VOXEL_SIZE_M: number;
export declare const KIND_MAX: number;
export declare const MATERIALS: Record<number, MaterialDef>;
export declare const MATERIAL_BY_NAME: Record<string, number>;

export declare class TokenBucket {
  constructor(ratePerSec?: number, burst?: number);
  ratePerSec: number;
  burst: number;
  tokens: number;
  lastMs: number;
  refill(nowMs?: number): void;
  tryConsume(count?: number, nowMs?: number): boolean;
}

export declare class VoxelWorld {
  constructor(opts?: { width?: number; depth?: number; height?: number });
  width: number;
  depth: number;
  height: number;
  cells: Uint8Array;
  zobrist: bigint;
  nonAirCount: number;
  player: { pos: Vec3; lookDir: Vec3 };
  spawnPads: Array<{ x: number; z: number; radius: number }>;
  blueprints: Map<string, BlueprintRecord>;
  entities: Map<string, EntitySpec>;
  rateLimiter: TokenBucket;
  inBounds(x: number, y: number, z: number): boolean;
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, kind: number): boolean;
  hasFaceNeighbor(x: number, y: number, z: number): boolean;
  isInPlayerColumn(x: number, z: number): boolean;
  isOnSpawnPad(x: number, z: number): boolean;
  checkRules(op: VoxelOp, opts?: { ignoreR6?: boolean }): { ok: boolean; code?: string; detail?: string };
  blockCount(): number;
  zobristHex(): string;
  getNonAirBlocks(): Array<[number, number, number, number]>;
  serialize(): SerializedWorld;
  canonicalStateSha256(): string;
  static deserialize(data: SerializedWorld): VoxelWorld;
  clone(): VoxelWorld;
}

export declare function diffWorldStates(
  beforeWorldOrSnap: VoxelWorld | SerializedWorld | null,
  afterWorldOrSnap: VoxelWorld | SerializedWorld | null,
  opts?: { sampleLimit?: number }
): WorldDiffResult;

export interface BackupResult {
  ok: boolean;
  id?: string;
  sha256?: string;
  bytes?: number;
  zobrist_hash?: string;
  canonical_sha256?: string;
  block_count?: number;
  entity_count?: number;
  world?: VoxelWorld;
  code?: string;
  error?: string;
}

export declare class BackupManager {
  constructor(baseDir: string);
  baseDir: string;
  backupsDir: string;
  manifestPath: string;
  listBackups(): Array<Record<string, unknown>>;
  createBackup(world: VoxelWorld, opts?: { reason?: string; opId?: string; note?: string }): BackupResult;
  loadBackup(backupId?: string): BackupResult;
  restoreBackup(backupId?: string): BackupResult;
}

export interface GuardFinding {
  severity: string;
  code: string;
  detail: string;
  location?: unknown;
}

export declare function orderOpsBottomUpSupported(ops: VoxelOp[]): VoxelOp[];
export declare function validateBuildPlan(
  world: VoxelWorld,
  rawOps: VoxelOp[],
  entities?: EntitySpec[],
  opts?: Record<string, unknown>
): {
  verdict: 'PASS' | 'BLOCK';
  score: number;
  findings: GuardFinding[];
  removeOps: VoxelOp[];
  orderedAddOps: VoxelOp[];
};

export declare const BUILTIN_PANTRY_ASSETS: Array<Record<string, unknown>>;
export declare function splitCatalogPaths(input?: string | string[] | null): string[];
export declare class PantryResolver {
  constructor(opts?: { catalogPath?: string | string[] | null; extraCatalogs?: string | string[] | null; forgeDropsDir?: string | null; packManifestPath?: string | null; packsDir?: string | null; packsBaseUrl?: string | null; customAssets?: Record<string, Record<string, unknown>> });
  assets: Map<string, Record<string, unknown>>;
  catalogRoots: Set<string>;
  packReader: PantryPackReader | null;
  loadCatalogFile(catalogPath: string): number;
  loadPackManifest(manifestPath: string, opts?: { packsDir?: string | null; baseUrl?: string | null }): number;
  hasGlbRoots(extraRoots?: string | string[]): boolean;
  resolveGlbFilePath(assetId: string, fallbackRoots?: string | string[]): { ok: boolean; absPath?: string; root?: string; asset?: Record<string, unknown>; error?: string };
  readGlbBuffer(assetId: string, fallbackRoots?: string | string[], opts?: { allowRemote?: boolean }): Promise<{ ok: boolean; asset_id?: string; pack?: string; source?: string; buffer?: Buffer; error?: string; code?: string }>;
  getAsset(assetId: string): Record<string, unknown> | null;
  searchAssets(query?: string, opts?: { category?: string; license?: string; limit?: number }): Array<Record<string, unknown>>;
  resolvePlacement(assetId: string, pos: Vec3, opts?: { yaw?: number }): EntitySpec;
  getAssetSockets(assetId: string, fallbackRoots?: string | string[]): Record<string, unknown>;
  computeSocketSnapPosition(childAssetId: string, opts?: { targetBlock?: Vec3 | null; targetEntity?: EntitySpec | null; targetSocket?: string; childSocket?: string; voxelSizeM?: number; fallbackRoots?: string | string[] }): Record<string, unknown>;
}

export declare class TraceExporter {
  constructor(tracePath: string);
  tracePath: string;
  exportTrace(record: Record<string, unknown>): Record<string, unknown>;
}

export interface GlbInspection {
  ok: boolean;
  godot4_compatible?: boolean;
  hasDraco?: boolean;
  hasQuantization?: boolean;
  triangles?: number;
  minY?: number;
  grounded_y0?: boolean;
  bbox_m?: Vec3;
  extensions?: string[];
  animationsCount?: number;
  animationNames?: string[];
  skinsCount?: number;
  rigged_animated?: boolean;
  smart_glb_schema?: string | null;
  sockets?: Record<string, Vec3> | null;
  has_khr_physics?: boolean;
  has_omi_physics?: boolean;
  dual_physics_ready?: boolean;
  omi_body_nodes?: number;
  omi_collider_valid?: boolean;
  omi_missing_collider_nodes?: Array<{ index: number; name: string }>;
  godot4_physics_ready?: boolean;
  physics_box_m?: Vec3 | null;
  sfx_profile?: string | null;
  juice?: Record<string, unknown> | null;
  error?: string;
}

export declare function inspectGlbBuffer(buf: Buffer): GlbInspection;
export declare function inspectGlbFile(filePath: string): GlbInspection;

export interface MeshExportStats {
  blockCount: number;
  totalCandidateFaces: number;
  emittedFaces: number;
  culledFaces: number;
  cullRatioPct: number;
  vertices: number;
  triangles: number;
  materialsUsed: string[];
  boundsM: { min: Vec3; max: Vec3; size: Vec3 };
  voxelSizeM: number;
  zobrist: string | null;
  bytes?: number;
}

export declare function exportWorldToMtl(opts?: { materials?: Record<number, MaterialDef> }): string;
export declare function exportWorldToObj(
  worldOrSnapshot: VoxelWorld | SerializedWorld,
  opts?: { voxelSizeM?: number; mtllib?: string; objectName?: string; centerXZ?: boolean; groundToZero?: boolean }
): { ok: boolean; objText: string; mtlText: string; stats: MeshExportStats };
export declare function exportWorldToGlb(
  worldOrSnapshot: VoxelWorld | SerializedWorld,
  opts?: { voxelSizeM?: number; objectName?: string; centerXZ?: boolean; groundToZero?: boolean }
): { ok: boolean; glbBuffer: Buffer; stats: MeshExportStats };

export interface VillagePlotSpec {
  agent_id: string;
  yard_bounds: { min: [number, number]; max: [number, number] };
  skill: string;
  params: Record<string, unknown>;
}
export declare const VILLAGE_THEMES: Record<
  'cozy_meadow' | 'medieval_keep' | 'harbor_town' | 'enchanted_sanctuary' | 'wildwood_frontier' | 'storybook_hamlet',
  VillagePlotSpec[]
>;

export interface SkillCompileResult {
  skill?: string;
  blueprint_id?: string;
  params?: Record<string, unknown>;
  blocks: VoxelOp[];
  entities: EntitySpec[];
  bounds: Bounds3D;
}

export declare function lay_foundation(opts?: Record<string, unknown>): SkillCompileResult;
export declare function build_walled_room(opts?: Record<string, unknown>): SkillCompileResult;
export declare function build_gable_roof(opts?: Record<string, unknown>): SkillCompileResult;
export declare function add_porch_or_balcony(opts?: Record<string, unknown>): SkillCompileResult;
export declare function fence_pasture(opts?: Record<string, unknown>): SkillCompileResult;
export declare function spawn_pantry_asset(opts?: Record<string, unknown>): EntitySpec;
export declare function build_mansion(opts?: Record<string, unknown>): SkillCompileResult;
export declare function patch_blueprint(
  existingBp: BlueprintRecord,
  patch: Record<string, unknown>,
  resolver?: PantryResolver
): { blueprint: BlueprintRecord; ops: VoxelOp[]; entities: EntitySpec[] };

export declare const BUILTIN_PRIMITIVES: Record<string, (opts?: Record<string, unknown>) => SkillCompileResult | EntitySpec>;
export declare class SkillRegistry {
  constructor(opts?: { communityDir?: string; saveDir?: string; resolver?: PantryResolver });
  listSkills(): Array<{ name: string; kind: string; description: string }>;
  executeSkill(skillName: string, params?: Record<string, unknown>, blueprintId?: string | null): SkillCompileResult;
  compileDeclarativeSkill(spec: Record<string, unknown>, params?: Record<string, unknown>, blueprintId?: string | null): SkillCompileResult;
  saveCommunitySkill(spec: Record<string, unknown>, testOrigin?: Vec3): Record<string, unknown>;
}

export declare function planSpatialIntentLocal(promptText: string, worldContext?: Record<string, unknown>, skills?: Array<{ name: string; kind?: string }>): Record<string, unknown>;
export declare function planRaceStrategyLocal(telemetry?: Record<string, unknown>): Record<string, unknown>;
export declare function sanitizeBuildIntent(raw: unknown, validSkillNames?: string[]): Record<string, unknown> | null;
export declare function sanitizeRaceStrategy(raw: unknown): Record<string, unknown> | null;
export declare function sanitizeHookDecision(raw: unknown, allowedActions?: string[]): Record<string, unknown> | null;
export declare function resolveSpatialDirection(promptOrLow: string, lookDir?: Vec3): Vec3;
export declare class BrainAdapter {
  constructor(opts?: { mode?: string; model?: string | null; endpoint?: string | null; ollamaUrl?: string; ollamaModel?: string; openaiBaseUrl?: string | null; openaiModel?: string; strictLlm?: boolean; disableCircuitSkip?: boolean });
  planBuildIntent(promptText: string, worldContext?: Record<string, unknown>, skillsList?: unknown[]): Promise<Record<string, unknown>>;
  planRaceStrategy(telemetry?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  planHookAction(hook: Record<string, unknown>, telemetry?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
}

export declare function validatePassportHook(hook: unknown): { ok: boolean; errors: string[] };
export declare function decideHookAction(hook: Record<string, unknown>, telemetry?: Record<string, unknown>, brainAdapter?: BrainAdapter | null): Promise<Record<string, unknown>>;

export declare function createCircuit(): Array<Record<string, number>>;
export declare function sampleTrack(circuit: Array<Record<string, number>>, u: number): Record<string, number>;
export declare function findNearestU(circuit: Array<Record<string, number>>, x: number, z: number): number;
export declare function stepKartReflex(kart: Record<string, unknown>, circuit: Array<Record<string, number>>, strategy: Record<string, unknown>, dt: number, pack?: Array<Record<string, unknown>>): Record<string, unknown>;
export declare function createRaceState(): { circuit: Array<Record<string, number>>; karts: Array<Record<string, unknown>> };

export declare class CoopCoordinator {
  constructor(runtime: PassportRuntime);
  registerAgent(opts?: { agentId?: string; yardBounds?: { min: [number, number]; max: [number, number] }; ratePerSec?: number; burst?: number }): Record<string, unknown>;
  listAgents(): Array<Record<string, unknown>>;
  executeAgentSkill(agentId: string, skillName: string, params?: Record<string, unknown>, opts?: Record<string, unknown>): Record<string, unknown>;
  undoAgent(agentId: string): Record<string, unknown>;
  composeVillage(opts?: { theme?: string; plots?: VillagePlotSpec[] | null }): Record<string, unknown>;
}

export declare class PassportRuntime {
  constructor(opts?: Record<string, unknown>);
  world: VoxelWorld;
  backups: BackupManager;
  pantry: PantryResolver;
  traces: TraceExporter;
  skills: SkillRegistry;
  brain: BrainAdapter;
  coop: CoopCoordinator;
  hooks: Map<string, Record<string, unknown>>;
  onEvent(listener: (evt: Record<string, unknown>) => void): () => void;
  getState(): Record<string, unknown>;
  setPlayerState(opts?: { pos?: Vec3; lookDir?: Vec3 }): void;
  previewSkill(skillName: string, params?: Record<string, unknown>): Record<string, unknown>;
  executeSkill(skillName: string, params?: Record<string, unknown>, opts?: Record<string, unknown>): Record<string, unknown>;
  executeRawOps(ops: VoxelOp[], entities?: EntitySpec[], opts?: Record<string, unknown>): Record<string, unknown>;
  patchBlueprint(blueprintId: string, patch?: Record<string, unknown>, opts?: Record<string, unknown>): Record<string, unknown>;
  rollback(backupId?: string): Record<string, unknown>;
  undoPatch(): Record<string, unknown>;
  redoPatch(): Record<string, unknown>;
  redo(): Record<string, unknown>;
  getPatchHistory(): Record<string, unknown>;
  exportSnapshot(): Record<string, unknown>;
  importSnapshot(snapshot: Record<string, unknown>): Record<string, unknown>;
  snapshotsDir(): string;
  saveSnapshotFile(name: string): Record<string, unknown>;
  listSnapshotFiles(): { ok: boolean; snapshots: Array<Record<string, unknown>> };
  loadSnapshotFile(name: string): Record<string, unknown>;
  handlePrompt(promptText: string, opts?: { playerPos?: Vec3 | null; lookDir?: Vec3 | null }): Promise<Record<string, unknown>>;
  registerHook(hookJson: Record<string, unknown>): Record<string, unknown>;
  executeWave8Edit(verb: string, params?: Record<string, unknown>, opts?: { blueprintId?: string | null; userPrompt?: string; modelId?: string; sourceChannel?: string | null }): Record<string, unknown>;
  handleRaceTelemetry(telemetry?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare function attachWebSocketServer(
  httpServer: unknown,
  handlers: { onConnection?: (socket: unknown) => void; onMessage?: (socket: unknown, msg: unknown) => void }
): { clients: Set<unknown>; sendJson: (socket: unknown, data: unknown) => void; broadcast: (data: unknown) => void };

export declare class PassportClient {
  constructor(wsUrl?: string);
  connect(timeoutMs?: number): Promise<Record<string, unknown>>;
  onEvent(handler: (msg: Record<string, unknown>) => void): () => void;
  on(eventType: string, cb: (msg: Record<string, unknown>) => void): () => void;
  updatePlayer(pos: Vec3, look_dir?: Vec3): void;
  sendPrompt(prompt: string, opts?: { player_pos?: Vec3; look_dir?: Vec3 }): Promise<Record<string, unknown>>;
  previewSkill(skill: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  executeSkill(skill: string, params?: Record<string, unknown>, opts?: { blueprint_id?: string; user_prompt?: string }): Promise<Record<string, unknown>>;
  patchBlueprint(blueprint_id: string, patch?: Record<string, unknown>, user_prompt?: string): Promise<Record<string, unknown>>;
  rollback(backup_id?: string): Promise<Record<string, unknown>>;
  undoPatch(): Promise<Record<string, unknown>>;
  redo(): Promise<Record<string, unknown>>;
  joinRoom(room_id: string, opts?: { peer_id?: string; role?: string; game_id?: string | null; genre?: string | null }): Promise<Record<string, unknown>>;
  leaveRoom(room_id: string, peer_id?: string | null): Promise<Record<string, unknown>>;
  sendRoomEvent(room_id: string, event: string, payload?: Record<string, unknown>, from?: string | null): Promise<Record<string, unknown>>;
  executeWave8Edit(verb: string, params?: Record<string, unknown>, room_id?: string | null, peer_id?: string | null): Promise<Record<string, unknown>>;
  importSnapshot(snapshot: Record<string, unknown>): Promise<Record<string, unknown>>;
  saveSkill(spec: Record<string, unknown>): Promise<Record<string, unknown>>;
  getState(): Promise<Record<string, unknown>>;
  registerHook(hook: Record<string, unknown>): Promise<Record<string, unknown>>;
  coopRegister(agent_id: string, yard_bounds: { min: [number, number]; max: [number, number] }): Promise<Record<string, unknown>>;
  coopExecute(agent_id: string, skill: string, params?: Record<string, unknown>, opts?: { blueprint_id?: string; user_prompt?: string }): Promise<Record<string, unknown>>;
  coopUndo(agent_id: string): Promise<Record<string, unknown>>;
  coopList(): Promise<Record<string, unknown>>;
  composeVillage(theme?: string, plots?: VillagePlotSpec[] | null): Promise<Record<string, unknown>>;
  sendTelemetry(telemetry: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): void;
}

export interface GrpoRewardResult {
  ok: boolean;
  reward: number;
  verdict: string;
  findings: GuardFinding[];
  breakdown: { format: number; schema: number; guard: number; intent: number };
}

export declare function extractJsonFromCompletion(text: unknown): { ok: boolean; value?: unknown; error?: string };
export declare function scoreGrpoCompletion(
  promptSpec?: Record<string, unknown>,
  completionText?: unknown,
  options?: { registry?: SkillRegistry; resolver?: PantryResolver }
): GrpoRewardResult;
export declare function scoreGrpoBatch(
  items?: Array<{ promptSpec?: Record<string, unknown>; completion?: unknown; response?: unknown }>,
  options?: { registry?: SkillRegistry; resolver?: PantryResolver }
): { ok: boolean; count: number; meanReward: number; passCount: number; passRate: number; results: GrpoRewardResult[] };

export declare const ALLOWED_SPDX: Set<string>;
export declare const BLOCKED_SHIPPING_RULES: Array<{ id: string; rx: RegExp; reason: string }>;
export declare function isCleanRoomTraceModel(modelId: unknown): boolean;
export declare function isCleanRoomTraceRecord(record: unknown): boolean;
export declare function auditRepoProvenance(repoDir: string, opts?: { writeProvenance?: boolean }): { ok: boolean; provenance: Record<string, unknown>; provenancePath: string | null };

export declare function escapeJsonPointer(token: string): string;
export declare function unescapeJsonPointer(token: string): string;
export declare function buildWorldJsonPatch(
  beforeWorldOrSnap: VoxelWorld | SerializedWorld | null,
  afterWorldOrSnap: VoxelWorld | SerializedWorld | null
): { schema: string; rfc: string; patch: Array<Record<string, unknown>>; inverse_patch: Array<Record<string, unknown>>; summary: Record<string, number> };
export declare function applyWorldJsonPatch(world: VoxelWorld, ops: Array<Record<string, unknown>>): Record<string, unknown>;
export declare function applyJsonObjectPatch(doc: Record<string, unknown>, ops: Array<Record<string, unknown>>): Record<string, unknown>;

export declare class RoomManager {
  constructor(coopCoordinator?: CoopCoordinator | null);
  normalizeRoomId(rawId: string): string;
  joinRoom(opts?: Record<string, unknown>): Record<string, unknown>;
  leaveRoom(opts?: Record<string, unknown>): Record<string, unknown>;
  removeSocket(socket: unknown): Array<Record<string, unknown>>;
  getRoom(roomId: string): Record<string, unknown> | null;
  listRooms(): Array<Record<string, unknown>>;
  serializeRoom(room: Record<string, unknown>): Record<string, unknown>;
  broadcastRoom(roomId: string, payload: Record<string, unknown>, sendFn: (s: unknown, p: unknown) => void, excludeSocket?: unknown): number;
}

export declare function parseRoomCodeFromHash(hash?: string): string | null;
export declare class ArcadeRoomBridge {
  constructor(passportClient: PassportClient, opts?: { roomId?: string | null; peerId?: string | null; gameId?: string; genre?: string; coopVerb?: string | null });
  start(): Promise<Record<string, unknown>>;
  sendCoopTelemetry(telemetry?: Record<string, unknown>): Promise<Record<string, unknown>>;
  sendRoomEvent(event: string, payload?: Record<string, unknown>): Promise<Record<string, unknown>>;
  executeWave8Edit(verb: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  onCoopDecision(cb: (msg: Record<string, unknown>) => void): () => void;
  stop(): void;
}

export declare class PantryPackReader {
  constructor(opts?: { manifestPath?: string | null; manifest?: Record<string, unknown> | null; packsDir?: string | null; baseUrl?: string | null; maxCacheEntries?: number });
  isLoaded(): boolean;
  hasAsset(assetId: string): boolean;
  getAssetMeta(assetId: string): Record<string, unknown> | null;
  listAssets(): Array<Record<string, unknown>>;
  hasLocalPacks(): boolean;
  hasReadablePacks(): boolean;
  summary(): Record<string, unknown>;
  readAssetBytes(assetId: string, opts?: { verifySha256?: boolean; allowRemote?: boolean }): Promise<Record<string, unknown>>;
}

export declare function createPantryPackArchive(
  entries: Array<{ id: string; buffer: Buffer | Uint8Array; category?: string; license?: string; triangles?: number; rigged?: boolean; animations?: string[] }>,
  outDir: string,
  opts?: { packName?: string; alignmentBytes?: number; version?: string }
): { ok: boolean; manifestPath: string; packPath: string; manifest: Record<string, unknown> };

export declare const COOP_TOYBOX_VERBS: string[];
export declare const WAVE8_COOP_VERBS: string[];
export declare const ALL_COOP_VERBS: string[];
export declare const COOP_VERB_SET: Set<string>;
export declare function stepCoopVerbReflex(verb: string, telemetry?: Record<string, unknown>, allowedActions?: string[]): Record<string, unknown>;
export declare const WAVE8_LIVE_EDIT_VERBS: string[];
export declare function compileWave8Edit(verb: string, params?: Record<string, unknown>, resolver?: PantryResolver | null): Record<string, unknown>;
export declare function parseLlmJson(rawText: unknown): { ok: boolean; value: Record<string, unknown> | null };

export declare const BYOS_VAULT_SCHEMA: string;
export declare const PASSPORT_ID_RE: RegExp;
export declare function generatePassportId(): string;
export declare function isValidPassportId(id: unknown): boolean;
export declare function sanitizePortableProfile(raw?: Record<string, unknown>): Record<string, unknown>;
export declare function encryptByosPassportVault(rawProfile: Record<string, unknown>, passphrase: string): Record<string, unknown>;
export declare function decryptByosPassportVault(envelope: Record<string, unknown>, passphrase: string): Record<string, unknown>;
export declare function verifyByosVaultEnvelope(payload: unknown): Record<string, unknown>;
export declare function buildCompactQrBadgeSvg(inviteFragment: string, sizePx?: number): string;
export declare class GuestPassManager {
  constructor(opts: { backupManager: BackupManager; roomManager?: RoomManager });
  createGuestPass(opts: { roomId?: string; hostPassportId: string; gameId?: string; ttlMs?: number; maxGuests?: number }): Record<string, unknown>;
  requestGuestJoin(opts: { token: string; guestPassportId: string; callsign?: string; nowMs?: number }): Record<string, unknown>;
  approveGuestJoin(opts: { token: string; hostPassportId: string; guestPassportId: string; world: VoxelWorld }): Record<string, unknown>;
  revokeGuest(opts: { token: string; hostPassportId: string; guestPassportId?: string | null; rollbackWorld?: boolean }): Record<string, unknown>;
}

export declare const CRDT_ROOT_ID: string;
export declare const CRDT_TRASH_ID: string;
export declare const CRDT_SNAP_MM: number;
export declare const CRDT_SECTOR_CELLS: number;
export declare const CRDT_SECTOR_MM: number;
export declare const CRDT_MAX_DELTA_BYTES: number;
export declare const AUGUR_MAX_STATE_BYTES: number;
export declare function validateCrdtNodeMeta(rawMeta: unknown): { ok: boolean; value?: Record<string, unknown> | null; code?: string; error?: string };
export declare function validateCrdtDeltaEnvelope(envelope: unknown): { ok: boolean; value?: Record<string, unknown>; code?: string; error?: string };
export declare function encodeCompactDelta(envelope: Record<string, unknown>): Uint8Array;
export declare function decodeCompactDelta(packetBytes: Uint8Array): { ok: boolean; value?: Record<string, unknown>; code?: string; error?: string };
export declare class WishGraphLoroTreeCrdt {
  constructor(opts?: { peerId?: string; roomId?: string });
  peerId: string;
  roomId: string;
  clock: number;
  isAncestor(candidateAncestorId: string, nodeId: string): boolean;
  hasCycle(): boolean;
  createNode(targetId: string, parentId?: string, meta?: Record<string, unknown>): Record<string, unknown>;
  move(targetId: string, newParentId: string, meta?: Record<string, unknown>): Record<string, unknown>;
  updateNode(targetId: string, meta: Record<string, unknown>): Record<string, unknown>;
  deleteNode(targetId: string): Record<string, unknown>;
  applyRemoteDelta(rawPacketOrEnvelope: unknown): Record<string, unknown>;
  timeTravelTo(checkpoint: number | { counter: number; peerId?: string } | null): Record<string, unknown>;
  timeTravelToHead(): Record<string, unknown>;
  snapshotCanonical(): Array<Record<string, unknown>>;
  getActiveNodes(): Array<Record<string, unknown>>;
  treeZobristHex(): string;
  treeHashSha256(): string;
}
export declare class AugurBitwiseSectorPredictor {
  constructor();
  reset(): void;
  byteLength(): number;
  stateChecksumHex(): string;
  observePositionMm(xMm: number, zMm: number): { sectorX: number; sectorZ: number; subCellX: number; subCellZ: number };
  observeCell(rawCellX: number, rawCellZ: number): { sectorX: number; sectorZ: number; subCellX: number; subCellZ: number };
  predictNextSectors(opts?: { maxSectors?: number; minSectors?: number; allowDwellAbstain?: boolean }): Array<{ sectorX: number; sectorZ: number; key: string; score: number }>;
}
export declare class NaiveLinearSectorExtrapolator {
  constructor();
  observeCell(cellX: number, cellZ: number): { sectorX: number; sectorZ: number };
  predictNextSectors(opts?: { maxSectors?: number }): Array<{ sectorX: number; sectorZ: number; key: string }>;
}

export declare const NAVMESH_SNAP_MM: number;
export declare const NAVMESH_SECTOR_CELLS: number;
export declare const NAVMESH_SECTOR_MM: number;
export declare const NAVMESH_FLOOR_HEIGHT_MM: number;
export declare const ZSTD_DICT_MAX_BYTES_DEFAULT: number;
export declare const WEBRTC_SINGLE_MTU_TARGET_BYTES: number;
export declare const SWEEP5_PASSPORT_LICENSE_ELECTIONS: Record<string, Record<string, unknown>>;
export declare function stringPullPortalCorridor2D(
  startPt3D: Vec3,
  goalPt3D: Vec3,
  orientedPortals: Array<{ left: [number, number]; right: [number, number] }>,
  floorYMm: number
): Vec3[];
export declare class IncrementalMultiFloorNavmesh {
  constructor(opts?: { cellMm?: number; sectorCells?: number; floorHeightMm?: number; minPortalWidthMm?: number });
  cellMm: number;
  sectorCells: number;
  sectorMm: number;
  defaultFloorHeightMm: number;
  minPortalWidthMm: number;
  totalSectorRebuilds: number;
  getFloorElevationMm(floorLayer: number): number;
  setFloorElevationMm(floorLayer: number, yMm: number): this;
  coordMmToSector(coordMm: number): number;
  addFloorSector(floorLayer: number, sx: number, sz: number, opts?: { elevationMm?: number; walkableSlabsMm?: Array<[number, number, number, number]> }): string;
  insertWall(wallSpec: { id?: string; floorLayer?: number; minXMm?: number; minZMm?: number; maxXMm?: number; maxZMm?: number; cells?: [number, number, number, number]; boundsMm?: [number, number, number, number] }): { ok: boolean; wallId: string; rebuiltSectors: number; touchedSectorKeys: string[]; elapsedMs: number };
  removeWall(wallId: string): { ok: boolean; wallId: string; rebuiltSectors: number; touchedSectorKeys?: string[]; elapsedMs: number };
  addRampPortal(rampSpec: { id?: string; fromFloor: number; toFloor: number; fromLeftMm?: [number, number]; fromRightMm?: [number, number]; toLeftMm?: [number, number]; toRightMm?: [number, number]; fromSegmentMm?: [[number, number], [number, number]]; toSegmentMm?: [[number, number], [number, number]]; bidirectional?: boolean }): { ok: boolean; rampId: string; boundPortalId: number | null };
  removeRampPortal(rampId: string): { ok: boolean };
  findPolygonAt(floorLayer: number, xMm: number, zMm: number): Record<string, unknown> | null;
  findAnyAnglePath3D(
    rawStart: Vec3 | { floorLayer?: number; xMm: number; yMm?: number; zMm: number },
    rawGoal: Vec3 | { floorLayer?: number; xMm: number; yMm?: number; zMm: number }
  ): { ok: boolean; reason?: string; waypointsMm: Vec3[]; totalDistanceMm: number; totalDistanceM?: number; floorsTraversed?: number[]; portalsCrossed?: number; elapsedMs: number };
}
export declare function trainStaticWishGraphDictionary(samples: unknown[], maxBytes?: number): Buffer;
export declare class WishGraphDictZstdCodec {
  constructor(dictionary: Buffer | Uint8Array, opts?: { compressionLevel?: number });
  dictionary: Buffer;
  dictId16: number;
  dictSha256: string;
  compressionLevel: number;
  static fromSamples(samples: unknown[], maxBytes?: number, opts?: { compressionLevel?: number }): WishGraphDictZstdCodec;
  getLicenseMetadata(): Record<string, unknown>;
  compressBuffer(rawInput: Buffer | Uint8Array | string): Uint8Array;
  compressJson(deltaObject: unknown): Uint8Array;
  tryDecompressBuffer(packetBytes: Uint8Array | Buffer): { ok: boolean; buffer?: Buffer; code?: string; error?: string };
  decompressBuffer(packetBytes: Uint8Array | Buffer): Buffer;
  decompressJson(packetBytes: Uint8Array | Buffer): unknown;
}
