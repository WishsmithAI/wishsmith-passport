// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Zero-Dependency Binary glTF 2.0 (.glb) Inspector
 * Validates Godot 4.4 compatibility:
 *   - Rejects KHR_draco_mesh_compression & KHR_mesh_quantization
 *   - Extracts vertex bbox_m, triangle count, and grounded y=0 pivot sanity
 */

import { readFileSync } from 'node:fs';

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

export function inspectGlbBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, error: 'Buffer too small to be a valid .glb' };
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  if (magic !== GLB_MAGIC || version !== 2) {
    return { ok: false, error: `Invalid GLB header (magic=0x${magic.toString(16)}, version=${version})` };
  }
  if (totalLength > buf.length) {
    return { ok: false, error: `Truncated GLB (${buf.length} < ${totalLength})` };
  }

  let offset = 12;
  let jsonChunk = null;
  let binChunk = null;

  while (offset + 8 <= totalLength) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + chunkLen;
    if (end > buf.length) break;
    if (chunkType === CHUNK_JSON && !jsonChunk) {
      jsonChunk = JSON.parse(buf.subarray(start, end).toString('utf8'));
    } else if (chunkType === CHUNK_BIN && !binChunk) {
      binChunk = buf.subarray(start, end);
    }
    offset = end;
  }

  if (!jsonChunk) {
    return { ok: false, error: 'Missing JSON chunk in GLB' };
  }

  const exts = new Set([...(jsonChunk.extensionsUsed || []), ...(jsonChunk.extensionsRequired || [])]);
  const hasDraco = exts.has('KHR_draco_mesh_compression');
  const hasQuantization = exts.has('KHR_mesh_quantization');

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let triangles = 0;

  const accessors = jsonChunk.accessors || [];
  const bufferViews = jsonChunk.bufferViews || [];

  for (const mesh of jsonChunk.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const posIdx = prim.attributes?.POSITION;
      if (posIdx !== undefined && accessors[posIdx]) {
        const acc = accessors[posIdx];
        if (Array.isArray(acc.min) && Array.isArray(acc.max)) {
          minX = Math.min(minX, acc.min[0]);
          minY = Math.min(minY, acc.min[1]);
          minZ = Math.min(minZ, acc.min[2]);
          maxX = Math.max(maxX, acc.max[0]);
          maxY = Math.max(maxY, acc.max[1]);
          maxZ = Math.max(maxZ, acc.max[2]);
        } else if (binChunk && acc.bufferView !== undefined && bufferViews[acc.bufferView] && acc.componentType === 5126) {
          const bv = bufferViews[acc.bufferView];
          const stride = bv.byteStride || 12;
          const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
          for (let i = 0; i < (acc.count || 0); i++) {
            const p = base + i * stride;
            if (p + 12 > binChunk.length) break;
            const x = binChunk.readFloatLE(p);
            const y = binChunk.readFloatLE(p + 4);
            const z = binChunk.readFloatLE(p + 8);
            minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
            maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
          }
        }
      }
      if (prim.indices !== undefined && accessors[prim.indices]) {
        triangles += Math.floor((accessors[prim.indices].count || 0) / 3);
      } else if (posIdx !== undefined && accessors[posIdx]) {
        triangles += Math.floor((accessors[posIdx].count || 0) / 3);
      }
    }
  }

  const validBounds = Number.isFinite(minX) && Number.isFinite(maxY);
  const bbox_m = validBounds
    ? [Number((maxX - minX).toFixed(3)), Number((maxY - minY).toFixed(3)), Number((maxZ - minZ).toFixed(3))]
    : [0, 0, 0];
  const animations = Array.isArray(jsonChunk.animations) ? jsonChunk.animations : [];
  const skins = Array.isArray(jsonChunk.skins) ? jsonChunk.skins : [];
  const wishsmithExtras = jsonChunk.asset?.extras?.wishsmith || null;
  const hasKhrPhysics = exts.has('KHR_physics_rigid_bodies') || Boolean(jsonChunk.extensions?.KHR_implicit_shapes);
  const hasOmiPhysics = exts.has('OMI_physics_body') || Boolean(jsonChunk.extensions?.OMI_physics_shape);
  const omiShapes = Array.isArray(jsonChunk.extensions?.OMI_physics_shape?.shapes)
    ? jsonChunk.extensions.OMI_physics_shape.shapes
    : [];
  let omiBodyNodes = 0;
  const omiMissingColliderNodes = [];
  for (let i = 0; i < (jsonChunk.nodes || []).length; i++) {
    const node = jsonChunk.nodes[i];
    const omiBody = node?.extensions?.OMI_physics_body;
    if (!omiBody || typeof omiBody !== 'object') continue;
    omiBodyNodes++;
    const shapeIdx = omiBody.collider?.shape;
    const validShape = Number.isInteger(shapeIdx) && shapeIdx >= 0 && shapeIdx < omiShapes.length;
    if (!validShape) {
      omiMissingColliderNodes.push({ index: i, name: node.name || `node_${i}` });
    }
  }
  const omiColliderValid = omiMissingColliderNodes.length === 0;
  const godot4PhysicsReady = !hasOmiPhysics || (omiBodyNodes > 0 ? omiColliderValid : true);
  const sockets = wishsmithExtras?.sockets || null;
  const physicsBoxM =
    jsonChunk.extensions?.KHR_implicit_shapes?.shapes?.[0]?.box?.size ||
    jsonChunk.extensions?.OMI_physics_shape?.shapes?.[0]?.box?.size ||
    null;

  return {
    ok: !hasDraco && !hasQuantization,
    godot4_compatible: !hasDraco && !hasQuantization,
    hasDraco,
    hasQuantization,
    triangles,
    minY: validBounds ? Number(minY.toFixed(4)) : 0,
    grounded_y0: validBounds ? minY >= -0.15 && minY <= 0.15 : true,
    bbox_m,
    extensions: [...exts],
    animationsCount: animations.length,
    animationNames: animations.map((a, idx) => String(a?.name || `anim_${idx}`)).slice(0, 16),
    skinsCount: skins.length,
    rigged_animated: skins.length > 0 && animations.length > 0,
    smart_glb_schema: wishsmithExtras?.schema || null,
    sockets,
    has_khr_physics: hasKhrPhysics,
    has_omi_physics: hasOmiPhysics,
    dual_physics_ready: hasKhrPhysics && hasOmiPhysics,
    omi_body_nodes: omiBodyNodes,
    omi_collider_valid: omiColliderValid,
    omi_missing_collider_nodes: omiMissingColliderNodes,
    godot4_physics_ready: godot4PhysicsReady,
    physics_box_m: physicsBoxM,
    sfx_profile: wishsmithExtras?.sfx_profile || null,
    juice: wishsmithExtras?.juice || null,
  };
}

export function inspectGlbFile(filePath) {
  return inspectGlbBuffer(readFileSync(filePath));
}
