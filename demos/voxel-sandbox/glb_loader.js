(function () {
  'use strict';

  const GLB_MAGIC = 0x46546c67;
  const CHUNK_JSON = 0x4e4f534a;
  const CHUNK_BIN = 0x004e4942;

  function parseGlbArrayBuffer(arrayBuffer, targetHeight = 1.0) {
    if (!arrayBuffer || arrayBuffer.byteLength < 20) {
      throw new Error('GLB buffer too small');
    }
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== GLB_MAGIC || dv.getUint32(4, true) !== 2) {
      throw new Error('Invalid GLB v2 header');
    }
    const totalLen = dv.getUint32(8, true);
    let off = 12;
    let json = null;
    let binStart = 0;

    while (off + 8 <= totalLen && off + 8 <= arrayBuffer.byteLength) {
      const len = dv.getUint32(off, true);
      const type = dv.getUint32(off + 4, true);
      const start = off + 8;
      if (type === CHUNK_JSON && !json) {
        const text = new TextDecoder().decode(new Uint8Array(arrayBuffer, start, len));
        json = JSON.parse(text);
      } else if (type === CHUNK_BIN && !binStart) {
        binStart = start;
      }
      off = start + len;
    }

    if (!json || !binStart) {
      throw new Error('Missing JSON or BIN chunk in GLB');
    }
    const exts = [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])];
    if (exts.includes('KHR_draco_mesh_compression') || exts.includes('KHR_mesh_quantization')) {
      throw new Error('Draco/quantized GLB not supported');
    }

    const accessors = json.accessors || [];
    const bufferViews = json.bufferViews || [];
    const materials = json.materials || [];

    function readVec3(accIdx) {
      const acc = accessors[accIdx];
      const bv = bufferViews[acc.bufferView];
      const stride = bv.byteStride || 12;
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Float32Array(acc.count * 3);
      for (let i = 0; i < acc.count; i++) {
        const p = base + i * stride;
        out[i * 3] = dv.getFloat32(p, true);
        out[i * 3 + 1] = dv.getFloat32(p + 4, true);
        out[i * 3 + 2] = dv.getFloat32(p + 8, true);
      }
      return out;
    }

    function readIndices(accIdx) {
      const acc = accessors[accIdx];
      const bv = bufferViews[acc.bufferView];
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Uint32Array(acc.count);
      for (let i = 0; i < acc.count; i++) {
        if (acc.componentType === 5123) out[i] = dv.getUint16(base + i * 2, true);
        else if (acc.componentType === 5125) out[i] = dv.getUint32(base + i * 4, true);
        else out[i] = dv.getUint8(base + i);
      }
      return out;
    }

    const rawVerts = [];
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

    for (const mesh of json.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        const pos = readVec3(posIdx);
        const norm = prim.attributes?.NORMAL !== undefined ? readVec3(prim.attributes.NORMAL) : null;
        const mat = prim.material !== undefined ? materials[prim.material] : null;
        const baseCol = mat?.pbrMetallicRoughness?.baseColorFactor || [0.85, 0.80, 0.72, 1.0];
        const col = [baseCol[0], baseCol[1], baseCol[2]];
        const indices = prim.indices !== undefined ? readIndices(prim.indices) : null;
        const count = indices ? indices.length : pos.length / 3;

        for (let k = 0; k < count; k++) {
          const vi = indices ? indices[k] : k;
          const vx = pos[vi * 3];
          const vy = pos[vi * 3 + 1];
          const vz = pos[vi * 3 + 2];
          minX = Math.min(minX, vx); maxX = Math.max(maxX, vx);
          minY = Math.min(minY, vy); maxY = Math.max(maxY, vy);
          minZ = Math.min(minZ, vz); maxZ = Math.max(maxZ, vz);
          const nx = norm ? norm[vi * 3] : 0;
          const ny = norm ? norm[vi * 3 + 1] : 1;
          const nz = norm ? norm[vi * 3 + 2] : 0;
          rawVerts.push(vx, vy, vz, nx, ny, nz, col[0], col[1], col[2]);
        }
      }
    }

    if (rawVerts.length === 0 || !Number.isFinite(minY)) {
      throw new Error('No triangle vertices found in GLB');
    }

    const rawH = Math.max(0.05, maxY - minY);
    const scale = targetHeight / rawH;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    for (let i = 0; i < rawVerts.length; i += 9) {
      rawVerts[i] = (rawVerts[i] - cx) * scale;
      rawVerts[i + 1] = (rawVerts[i + 1] - minY) * scale;
      rawVerts[i + 2] = (rawVerts[i + 2] - cz) * scale;
    }

    return {
      vertices: new Float32Array(rawVerts),
      triangleCount: rawVerts.length / 27,
    };
  }

  window.WishsmithGlbLoader = {
    parseGlbArrayBuffer,
  };
})();
