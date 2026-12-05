/**
 * Face-Culled Voxel-to-Wavefront OBJ / MTL 3D Mesh Exporter
 * Converts wishsmith.passport/1 VoxelWorld geometry (0.75m voxel pitch) into
 * lightweight, material-grouped, hidden-face-culled Wavefront .obj + .mtl assets
 * ready for Blender, Godot 4, Unity, or Three.js OBJLoader pipelines.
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

export function exportWorldToObj(worldOrSnapshot, options = {}) {
  const voxelSizeM = Number(options.voxelSizeM) > 0 ? Number(options.voxelSizeM) : VOXEL_SIZE_M;
  const mtllib = String(options.mtllib || 'passport_world.mtl');
  const objectName = String(options.objectName || 'wishsmith_passport_build');
  const materials = options.materials || MATERIALS;
  const blocks = extractBlocks(worldOrSnapshot).filter((b) => b.kind > 0);
  const zobrist = typeof worldOrSnapshot?.zobristHex === 'function'
    ? worldOrSnapshot.zobristHex()
    : (worldOrSnapshot?.zobrist || null);

  const mtlText = exportWorldToMtl({ materials });

  if (blocks.length === 0) {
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
        boundsM: { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] },
        voxelSizeM,
        zobrist,
      },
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
  const vertices = [];
  const vertexMap = new Map();
  function internVertex(bx, by, bz) {
    const key = `${bx},${by},${bz}`;
    let idx = vertexMap.get(key);
    if (idx !== undefined) return idx;
    const vx = Number((bx * voxelSizeM).toFixed(4));
    const vy = Number(((by - yShiftBlocks) * voxelSizeM).toFixed(4));
    const vz = Number((bz * voxelSizeM).toFixed(4));
    idx = vertices.length + 1;
    vertices.push([vx, vy, vz]);
    vertexMap.set(key, idx);
    return idx;
  }

  const facesByMat = new Map();
  let emittedFaces = 0;
  let culledFaces = 0;

  for (const b of blocks) {
    const isGlass = b.kind === 5;
    for (let fIdx = 0; fIdx < FACES.length; fIdx++) {
      const f = FACES[fIdx];
      const neighborKind = lookup.get(`${b.x + f.dx},${b.y + f.dy},${b.z + f.dz}`) || 0;
      const hiddenByNeighbor = neighborKind > 0 && (neighborKind !== 5 || isGlass);
      if (hiddenByNeighbor) {
        culledFaces++;
        continue;
      }
      emittedFaces++;
      const matKey = b.kind;
      if (!facesByMat.has(matKey)) facesByMat.set(matKey, []);
      const cornerIds = f.corners.map(([cx, cy, cz]) => internVertex(b.x + cx, b.y + cy, b.z + cz));
      facesByMat.get(matKey).push({ cornerIds, normIdx: fIdx + 1 });
    }
  }

  const totalCandidateFaces = blocks.length * 6;
  const cullRatioPct = totalCandidateFaces > 0
    ? Number(((culledFaces / totalCandidateFaces) * 100).toFixed(2))
    : 0;
  const triangles = emittedFaces * 2;
  const materialsUsed = [...facesByMat.keys()].sort((a, b) => a - b).map((k) => matNameFor(k, materials));

  const lines = [
    '# Wishsmith Agent Passport Face-Culled Voxel OBJ (wishsmith.passport/1)',
    `# Voxels: ${blocks.length} | Visible Quads: ${emittedFaces} | Culled Faces: ${culledFaces} (${cullRatioPct}%) | Triangles: ${triangles}`,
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
  for (const matKind of [...facesByMat.keys()].sort((a, b) => a - b)) {
    const matName = matNameFor(matKind, materials);
    lines.push(`g ${matName}`);
    lines.push(`usemtl ${matName}`);
    for (const face of facesByMat.get(matKind)) {
      const [v1, v2, v3, v4] = face.cornerIds;
      const n = face.normIdx;
      lines.push(`f ${v1}//${n} ${v2}//${n} ${v3}//${n}`);
      lines.push(`f ${v1}//${n} ${v3}//${n} ${v4}//${n}`);
    }
  }
  lines.push('');

  const minM = [
    Number((minBX * voxelSizeM).toFixed(4)),
    Number(((minBY - yShiftBlocks) * voxelSizeM).toFixed(4)),
    Number((minBZ * voxelSizeM).toFixed(4)),
  ];
  const maxM = [
    Number(((maxBX + 1) * voxelSizeM).toFixed(4)),
    Number(((maxBY - yShiftBlocks + 1) * voxelSizeM).toFixed(4)),
    Number(((maxBZ + 1) * voxelSizeM).toFixed(4)),
  ];
  const sizeM = [
    Number((maxM[0] - minM[0]).toFixed(4)),
    Number((maxM[1] - minM[1]).toFixed(4)),
    Number((maxM[2] - minM[2]).toFixed(4)),
  ];

  return {
    ok: true,
    objText: lines.join('\n'),
    mtlText,
    stats: {
      blockCount: blocks.length,
      totalCandidateFaces,
      emittedFaces,
      culledFaces,
      cullRatioPct,
      vertices: vertices.length,
      triangles,
      materialsUsed,
      boundsM: { min: minM, max: maxM, size: sizeM },
      voxelSizeM,
      zobrist,
    },
  };
}
