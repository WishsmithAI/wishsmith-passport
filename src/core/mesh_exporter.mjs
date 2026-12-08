// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Face-Culled Voxel-to-Wavefront (.OBJ / .MTL) & Binary glTF 2.0 (.GLB) Exporter
 * Converts wishsmith.passport/1 VoxelWorld geometry (0.75m voxel pitch) into
 * lightweight, material-grouped, hidden-face-culled 3D meshes with zero external
 * dependencies, zero Draco, and zero quantization (100% Godot 4.4.1 / Unity / Three.js ready).
 */

import { MATERIALS, VOXEL_SIZE_M } from './voxel_world.mjs';

const FACES = [
  {
    dx: 1,
    dy: 0,
    dz: 0,
    normal: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    dx: -1,
    dy: 0,
    dz: 0,
    normal: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    dx: 0,
    dy: 1,
    dz: 0,
    normal: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    dx: 0,
    dy: -1,
    dz: 0,
    normal: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    dx: 0,
    dy: 0,
    dz: 1,
    normal: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    dx: 0,
    dy: 0,
    dz: -1,
    normal: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
];

function hexToRgb(hex) {
  const clean = String(hex || '#cccccc').replace('#', '');
  const n = Number.parseInt(clean.padEnd(6, 'c').slice(0, 6), 16);
  return [
    Number((((n >> 16) & 255) / 255).toFixed(4)),
    Number((((n >> 8) & 255) / 255).toFixed(4)),
    Number(((n & 255) / 255).toFixed(4)),
  ];
}

function matNameFor(kind, materials = MATERIALS) {
  const m = materials[kind] || { name: `kind_${kind}` };
  return `mat_${kind}_${m.name}`;
}

export function exportWorldToMtl({ materials = MATERIALS } = {}) {
  const lines = [
    '# Wishsmith Agent Passport Wavefront MTL (wishsmith.passport/1)',
    '# 12 grounded architectural voxel materials + 0.75m world scale',
    '',
  ];
  for (const [idStr, mat] of Object.entries(materials)) {
    const id = Number(idStr);
    if (id <= 0) continue;
    const [r, g, b] = hexToRgb(mat.color);
    const name = matNameFor(id, materials);
    lines.push(`newmtl ${name}`);
    lines.push(`Ka ${(r * 0.25).toFixed(4)} ${(g * 0.25).toFixed(4)} ${(b * 0.25).toFixed(4)}`);
    lines.push(`Kd ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)}`);
    lines.push('Ks 0.0800 0.0800 0.0800');
    lines.push(id === 11 ? `Ke ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)}` : 'Ns 24.0000');
    lines.push(id === 5 ? 'd 0.4500' : 'd 1.0000');
    lines.push('illum 2');
    lines.push('');
  }
  return lines.join('\n');
}

function extractBlocks(worldOrSnapshot) {
  if (!worldOrSnapshot) return [];
  if (typeof worldOrSnapshot.getNonAirBlocks === 'function') {
    return worldOrSnapshot.getNonAirBlocks().map(([x, y, z, kind]) => ({
      x: Number(x),
      y: Number(y),
      z: Number(z),
      kind: Number(kind),
    }));
  }
  if (typeof worldOrSnapshot.listNonAir === 'function') {
    return worldOrSnapshot.listNonAir();
  }
  if (Array.isArray(worldOrSnapshot.blocks)) {
    return worldOrSnapshot.blocks.map((b) =>
      Array.isArray(b)
        ? { x: Number(b[0]), y: Number(b[1]), z: Number(b[2]), kind: Number(b[3]) }
        : { x: Number(b.x), y: Number(b.y), z: Number(b.z), kind: Number(b.kind) }
    );
  }
  if (Array.isArray(worldOrSnapshot)) {
    return worldOrSnapshot.map((b) =>
      Array.isArray(b)
        ? { x: Number(b[0]), y: Number(b[1]), z: Number(b[2]), kind: Number(b[3]) }
        : { x: Number(b.x), y: Number(b.y), z: Number(b.z), kind: Number(b.kind) }
    );
  }
  return [];
}

function collectCulledSurface(worldOrSnapshot, options = {}) {
  const voxelSizeM = Number(options.voxelSizeM) > 0 ? Number(options.voxelSizeM) : VOXEL_SIZE_M;
  const materials = options.materials || MATERIALS;
  const blocks = extractBlocks(worldOrSnapshot).filter((b) => b.kind > 0);
  const zobrist = typeof worldOrSnapshot?.zobristHex === 'function'
    ? worldOrSnapshot.zobristHex()
    : (worldOrSnapshot?.zobrist || null);

  if (blocks.length === 0) {
    return {
      empty: true,
      voxelSizeM,
      materials,
      zobrist,
      blocks,
      facesByMat: new Map(),
      totalCandidateFaces: 0,
      emittedFaces: 0,
      culledFaces: 0,
      cullRatioPct: 0,
      triangles: 0,
      materialsUsed: [],
      boundsM: { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] },
      xCenterOffsetM: 0,
      yShiftBlocks: 0,
      zCenterOffsetM: 0,
    };
  }

  const lookup = new Map();
  let minBX = Infinity, minBY = Infinity, minBZ = Infinity;
  let maxBX = -Infinity, maxBY = -Infinity, maxBZ = -Infinity;
  for (const b of blocks) {
    lookup.set(`${b.x},${b.y},${b.z}`, b.kind);
    if (b.x < minBX) minBX = b.x;
    if (b.y < minBY) minBY = b.y;
    if (b.z < minBZ) minBZ = b.z;
    if (b.x > maxBX) maxBX = b.x;
    if (b.y > maxBY) maxBY = b.y;
    if (b.z > maxBZ) maxBZ = b.z;
  }

  const yShiftBlocks = options.groundToZero === true ? minBY : 0;
  const xCenterOffsetM = options.centerXZ === true ? ((minBX + maxBX + 1) * 0.5) * voxelSizeM : 0;
  const zCenterOffsetM = options.centerXZ === true ? ((minBZ + maxBZ + 1) * 0.5) * voxelSizeM : 0;

  const facesByMat = new Map();
  let emittedFaces = 0;
  let culledFaces = 0;

  for (const b of blocks) {
    const isGlass = b.kind === 5;
    for (let fIdx = 0; fIdx < FACES.length; fIdx++) {
      const f = FACES[fIdx];
      const neighborKind = lookup.get(`${b.x + f.dx},${b.y + f.dy},${b.z + f.dz}`) || 0;
      if (neighborKind > 0 && (neighborKind !== 5 || isGlass)) {
        culledFaces++;
        continue;
      }
      emittedFaces++;
      if (!facesByMat.has(b.kind)) facesByMat.set(b.kind, []);
      facesByMat.get(b.kind).push({
        bx: b.x,
        by: b.y,
        bz: b.z,
        fIdx,
      });
    }
  }

  const totalCandidateFaces = blocks.length * 6;
  const cullRatioPct = totalCandidateFaces > 0
    ? Number(((culledFaces / totalCandidateFaces) * 100).toFixed(2))
    : 0;
  const triangles = emittedFaces * 2;
  const materialsUsed = [...facesByMat.keys()].sort((a, b) => a - b).map((k) => matNameFor(k, materials));

  const minM = [
    Number((minBX * voxelSizeM - xCenterOffsetM).toFixed(4)),
    Number(((minBY - yShiftBlocks) * voxelSizeM).toFixed(4)),
    Number((minBZ * voxelSizeM - zCenterOffsetM).toFixed(4)),
  ];
  const maxM = [
    Number(((maxBX + 1) * voxelSizeM - xCenterOffsetM).toFixed(4)),
    Number(((maxBY - yShiftBlocks + 1) * voxelSizeM).toFixed(4)),
    Number(((maxBZ + 1) * voxelSizeM - zCenterOffsetM).toFixed(4)),
  ];
  const sizeM = [
    Number((maxM[0] - minM[0]).toFixed(4)),
    Number((maxM[1] - minM[1]).toFixed(4)),
    Number((maxM[2] - minM[2]).toFixed(4)),
  ];

  return {
    empty: false,
    voxelSizeM,
    materials,
    zobrist,
    blocks,
    facesByMat,
    totalCandidateFaces,
    emittedFaces,
    culledFaces,
    cullRatioPct,
    triangles,
    materialsUsed,
    boundsM: { min: minM, max: maxM, size: sizeM },
    xCenterOffsetM,
    yShiftBlocks,
    zCenterOffsetM,
  };
}

export function exportWorldToObj(worldOrSnapshot, options = {}) {
  const mtllib = String(options.mtllib || 'passport_world.mtl');
  const objectName = String(options.objectName || 'wishsmith_passport_build');
  const surf = collectCulledSurface(worldOrSnapshot, options);
  const mtlText = exportWorldToMtl({ materials: surf.materials });

  if (surf.empty) {
    return {
      ok: true,
      objText: [
        '# Wishsmith Agent Passport Voxel Export (empty world)',
        `mtllib ${mtllib}`,
        `o ${objectName}`,
        '',
      ].join('\n'),
      mtlText,
      stats: {
        blockCount: 0,
        totalCandidateFaces: 0,
        emittedFaces: 0,
        culledFaces: 0,
        cullRatioPct: 0,
        vertices: 0,
        triangles: 0,
        materialsUsed: [],
        boundsM: surf.boundsM,
        voxelSizeM: surf.voxelSizeM,
        zobrist: surf.zobrist,
      },
    };
  }

  const vertices = [];
  const vertexMap = new Map();
  function internVertex(bx, by, bz) {
    const key = `${bx},${by},${bz}`;
    let idx = vertexMap.get(key);
    if (idx !== undefined) return idx;
    const vx = Number((bx * surf.voxelSizeM - surf.xCenterOffsetM).toFixed(4));
    const vy = Number(((by - surf.yShiftBlocks) * surf.voxelSizeM).toFixed(4));
    const vz = Number((bz * surf.voxelSizeM - surf.zCenterOffsetM).toFixed(4));
    idx = vertices.length + 1;
    vertices.push([vx, vy, vz]);
    vertexMap.set(key, idx);
    return idx;
  }

  const objGroups = new Map();
  for (const matKind of [...surf.facesByMat.keys()].sort((a, b) => a - b)) {
    const list = [];
    for (const face of surf.facesByMat.get(matKind)) {
      const f = FACES[face.fIdx];
      const cornerIds = f.corners.map(([cx, cy, cz]) => internVertex(face.bx + cx, face.by + cy, face.bz + cz));
      list.push({ cornerIds, normIdx: face.fIdx + 1 });
    }
    objGroups.set(matKind, list);
  }

  const lines = [
    '# Wishsmith Agent Passport Face-Culled Voxel OBJ (wishsmith.passport/1)',
    `# Voxels: ${surf.blocks.length} | Visible Quads: ${surf.emittedFaces} | Culled Faces: ${surf.culledFaces} (${surf.cullRatioPct}%) | Triangles: ${surf.triangles}`,
    `mtllib ${mtllib}`,
    `o ${objectName}`,
    '',
  ];
  for (const [vx, vy, vz] of vertices) {
    lines.push(`v ${vx.toFixed(4)} ${vy.toFixed(4)} ${vz.toFixed(4)}`);
  }
  lines.push('');
  for (const f of FACES) {
    lines.push(`vn ${f.normal[0]} ${f.normal[1]} ${f.normal[2]}`);
  }
  lines.push('');
  for (const matKind of [...objGroups.keys()].sort((a, b) => a - b)) {
    const matName = matNameFor(matKind, surf.materials);
    lines.push(`g ${matName}`);
    lines.push(`usemtl ${matName}`);
    for (const face of objGroups.get(matKind)) {
      const [v1, v2, v3, v4] = face.cornerIds;
      const n = face.normIdx;
      lines.push(`f ${v1}//${n} ${v2}//${n} ${v3}//${n}`);
      lines.push(`f ${v1}//${n} ${v3}//${n} ${v4}//${n}`);
    }
  }
  lines.push('');

  return {
    ok: true,
    objText: lines.join('\n'),
    mtlText,
    stats: {
      blockCount: surf.blocks.length,
      totalCandidateFaces: surf.totalCandidateFaces,
      emittedFaces: surf.emittedFaces,
      culledFaces: surf.culledFaces,
      cullRatioPct: surf.cullRatioPct,
      vertices: vertices.length,
      triangles: surf.triangles,
      materialsUsed: surf.materialsUsed,
      boundsM: surf.boundsM,
      voxelSizeM: surf.voxelSizeM,
      zobrist: surf.zobrist,
    },
  };
}

function padBuffer4(buf, fillByte) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem, fillByte)]);
}

function assembleGlb(gltfJsonObj, binChunks = []) {
  const jsonRaw = Buffer.from(JSON.stringify(gltfJsonObj), 'utf8');
  const jsonPadded = padBuffer4(jsonRaw, 0x20);
  const binJoined = binChunks.length > 0 ? padBuffer4(Buffer.concat(binChunks), 0x00) : Buffer.alloc(0);

  const hasBin = binJoined.length > 0;
  const totalLen = 12 + 8 + jsonPadded.length + (hasBin ? 8 + binJoined.length : 0);
  const out = Buffer.alloc(totalLen);

  out.writeUInt32LE(0x46546c67, 0); // "glTF"
  out.writeUInt32LE(2, 4); // version 2
  out.writeUInt32LE(totalLen, 8);

  let off = 12;
  out.writeUInt32LE(jsonPadded.length, off);
  out.writeUInt32LE(0x4e4f534a, off + 4); // "JSON"
  jsonPadded.copy(out, off + 8);
  off += 8 + jsonPadded.length;

  if (hasBin) {
    out.writeUInt32LE(binJoined.length, off);
    out.writeUInt32LE(0x004e4942, off + 4); // "BIN\0"
    binJoined.copy(out, off + 8);
  }
  return out;
}

export function exportWorldToGlb(worldOrSnapshot, options = {}) {
  const objectName = String(options.objectName || 'wishsmith_passport_build');
  const surf = collectCulledSurface(worldOrSnapshot, {
    centerXZ: options.centerXZ !== false,
    groundToZero: options.groundToZero !== false,
    ...options,
  });

  if (surf.empty) {
    const emptyGlb = assembleGlb({
      asset: { version: '2.0', generator: 'Wishsmith Agent Passport (wishsmith.passport/1)' },
      scene: 0,
      scenes: [{ nodes: [] }],
    });
    return {
      ok: true,
      glbBuffer: emptyGlb,
      stats: {
        blockCount: 0,
        totalCandidateFaces: 0,
        emittedFaces: 0,
        culledFaces: 0,
        cullRatioPct: 0,
        vertices: 0,
        triangles: 0,
        materialsUsed: [],
        bytes: emptyGlb.length,
        boundsM: surf.boundsM,
        voxelSizeM: surf.voxelSizeM,
        zobrist: surf.zobrist,
      },
    };
  }

  const primitives = [];
  const gltfMaterials = [];
  const accessors = [];
  const bufferViews = [];
  const binChunks = [];
  let binOffset = 0;
  let totalVertices = 0;

  function appendBufferView(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    binChunks.push(raw);
    binOffset += raw.length;
    return viewIndex;
  }

  for (const matKind of [...surf.facesByMat.keys()].sort((a, b) => a - b)) {
    const faces = surf.facesByMat.get(matKind);
    const vCount = faces.length * 4;
    const iCount = faces.length * 6;
    const posArr = new Float32Array(vCount * 3);
    const normArr = new Float32Array(vCount * 3);
    const idxArr = new Uint32Array(iCount);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let fIdx = 0; fIdx < faces.length; fIdx++) {
      const face = faces[fIdx];
      const fDef = FACES[face.fIdx];
      const baseV = fIdx * 4;
      for (let c = 0; c < 4; c++) {
        const [cx, cy, cz] = fDef.corners[c];
        const vx = (face.bx + cx) * surf.voxelSizeM - surf.xCenterOffsetM;
        const vy = (face.by + cy - surf.yShiftBlocks) * surf.voxelSizeM;
        const vz = (face.bz + cz) * surf.voxelSizeM - surf.zCenterOffsetM;
        const dst = (baseV + c) * 3;
        posArr[dst] = vx;
        posArr[dst + 1] = vy;
        posArr[dst + 2] = vz;
        normArr[dst] = fDef.normal[0];
        normArr[dst + 1] = fDef.normal[1];
        normArr[dst + 2] = fDef.normal[2];
        if (vx < minX) minX = vx;
        if (vy < minY) minY = vy;
        if (vz < minZ) minZ = vz;
        if (vx > maxX) maxX = vx;
        if (vy > maxY) maxY = vy;
        if (vz > maxZ) maxZ = vz;
      }
      const baseI = fIdx * 6;
      idxArr[baseI] = baseV;
      idxArr[baseI + 1] = baseV + 1;
      idxArr[baseI + 2] = baseV + 2;
      idxArr[baseI + 3] = baseV;
      idxArr[baseI + 4] = baseV + 2;
      idxArr[baseI + 5] = baseV + 3;
    }

    const posView = appendBufferView(posArr, 34962); // ARRAY_BUFFER
    const normView = appendBufferView(normArr, 34962);
    const idxView = appendBufferView(idxArr, 34963); // ELEMENT_ARRAY_BUFFER

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126, // FLOAT
      count: vCount,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: vCount,
      type: 'VEC3',
    });
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5125, // UNSIGNED_INT
      count: iCount,
      type: 'SCALAR',
    });

    const matDef = surf.materials[matKind] || { color: '#cccccc', name: `kind_${matKind}` };
    const [r, g, b] = hexToRgb(matDef.color);
    const matIndex = gltfMaterials.length;
    const isGlass = matKind === 5;
    gltfMaterials.push({
      name: matNameFor(matKind, surf.materials),
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, isGlass ? 0.48 : 1.0],
        metallicFactor: 0.04,
        roughnessFactor: isGlass ? 0.25 : 0.82,
      },
      ...(isGlass ? { alphaMode: 'BLEND', doubleSided: true } : {}),
      ...(matKind === 11 ? { emissiveFactor: [r, g, b] } : {}),
    });

    primitives.push({
      attributes: { POSITION: posAcc, NORMAL: normAcc },
      indices: idxAcc,
      material: matIndex,
    });
    totalVertices += vCount;
  }

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'Wishsmith Agent Passport (wishsmith.passport/1)',
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: objectName, mesh: 0 }],
    meshes: [{ name: objectName, primitives }],
    materials: gltfMaterials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binOffset }],
  };

  const glbBuffer = assembleGlb(gltfJson, binChunks);
  return {
    ok: true,
    glbBuffer,
    stats: {
      blockCount: surf.blocks.length,
      totalCandidateFaces: surf.totalCandidateFaces,
      emittedFaces: surf.emittedFaces,
      culledFaces: surf.culledFaces,
      cullRatioPct: surf.cullRatioPct,
      vertices: totalVertices,
      triangles: surf.triangles,
      materialsUsed: surf.materialsUsed,
      bytes: glbBuffer.length,
      boundsM: surf.boundsM,
      voxelSizeM: surf.voxelSizeM,
      zobrist: surf.zobrist,
    },
  };
}
