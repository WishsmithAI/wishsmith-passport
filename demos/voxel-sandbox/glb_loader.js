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
    const textures = json.textures || [];
    const images = json.images || [];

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

    function readVec2(accIdx) {
      const acc = accessors[accIdx];
      const bv = bufferViews[acc.bufferView];
      const elemBytes = acc.componentType === 5121 ? 1 : acc.componentType === 5123 ? 2 : 4;
      const stride = bv.byteStride || elemBytes * 2;
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Float32Array(acc.count * 2);
      for (let i = 0; i < acc.count; i++) {
        const p = base + i * stride;
        if (acc.componentType === 5121) {
          out[i * 2] = dv.getUint8(p) / 255;
          out[i * 2 + 1] = dv.getUint8(p + 1) / 255;
        } else if (acc.componentType === 5123) {
          out[i * 2] = dv.getUint16(p, true) / 65535;
          out[i * 2 + 1] = dv.getUint16(p + 2, true) / 65535;
        } else {
          out[i * 2] = dv.getFloat32(p, true);
          out[i * 2 + 1] = dv.getFloat32(p + 4, true);
        }
      }
      return out;
    }

    function readColorVec3(accIdx) {
      const acc = accessors[accIdx];
      const bv = bufferViews[acc.bufferView];
      const comps = acc.type === 'VEC4' ? 4 : 3;
      const elemBytes = acc.componentType === 5121 ? 1 : acc.componentType === 5123 ? 2 : 4;
      const stride = bv.byteStride || elemBytes * comps;
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Float32Array(acc.count * 3);
      for (let i = 0; i < acc.count; i++) {
        const p = base + i * stride;
        if (acc.componentType === 5121) {
          out[i * 3] = dv.getUint8(p) / 255;
          out[i * 3 + 1] = dv.getUint8(p + 1) / 255;
          out[i * 3 + 2] = dv.getUint8(p + 2) / 255;
        } else if (acc.componentType === 5123) {
          out[i * 3] = dv.getUint16(p, true) / 65535;
          out[i * 3 + 1] = dv.getUint16(p + 2, true) / 65535;
          out[i * 3 + 2] = dv.getUint16(p + 4, true) / 65535;
        } else {
          out[i * 3] = dv.getFloat32(p, true);
          out[i * 3 + 1] = dv.getFloat32(p + 4, true);
          out[i * 3 + 2] = dv.getFloat32(p + 8, true);
        }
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
    const pendingTextured = [];
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

    for (const mesh of json.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        const pos = readVec3(posIdx);
        const norm = prim.attributes?.NORMAL !== undefined ? readVec3(prim.attributes.NORMAL) : null;
        const uv = prim.attributes?.TEXCOORD_0 !== undefined ? readVec2(prim.attributes.TEXCOORD_0) : null;
        const c1 = prim.attributes?.COLOR_1 !== undefined ? readColorVec3(prim.attributes.COLOR_1) : null;
        const c0 = prim.attributes?.COLOR_0 !== undefined ? readColorVec3(prim.attributes.COLOR_0) : null;
        const mat = prim.material !== undefined ? materials[prim.material] : null;
        const baseCol = mat?.pbrMetallicRoughness?.baseColorFactor || [0.85, 0.80, 0.72, 1.0];
        const colFactor = mat?.pbrMetallicRoughness?.baseColorFactor || [1.0, 1.0, 1.0, 1.0];
        const col = [baseCol[0], baseCol[1], baseCol[2]];
        const indices = prim.indices !== undefined ? readIndices(prim.indices) : null;
        const count = indices ? indices.length : pos.length / 3;

        let texImage = null;
        const texIdx = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
        if (uv && texIdx !== undefined && textures[texIdx]) {
          const texDef = textures[texIdx];
          const imgIdx = texDef.source ?? texDef.extensions?.EXT_texture_webp?.source;
          const imgDef = imgIdx !== undefined ? images[imgIdx] : null;
          if (imgDef && imgDef.bufferView !== undefined && bufferViews[imgDef.bufferView]) {
            const bvImg = bufferViews[imgDef.bufferView];
            const imgOff = binStart + (bvImg.byteOffset || 0);
            texImage = {
              imageBytes: new Uint8Array(arrayBuffer, imgOff, bvImg.byteLength).slice(),
              mimeType: imgDef.mimeType || 'image/webp',
            };
          }
        }

        const rawTexVerts = texImage ? [] : null;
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

          let r = col[0], g = col[1], b = col[2];
          if (c1) {
            r = c1[vi * 3];
            g = c1[vi * 3 + 1];
            b = c1[vi * 3 + 2];
          } else if (c0) {
            r = c0[vi * 3] * colFactor[0];
            g = c0[vi * 3 + 1] * colFactor[1];
            b = c0[vi * 3 + 2] * colFactor[2];
          }
          rawVerts.push(vx, vy, vz, nx, ny, nz, r, g, b);

          if (rawTexVerts && uv) {
            rawTexVerts.push(vx, vy, vz, nx, ny, nz, uv[vi * 2], uv[vi * 2 + 1]);
          }
        }

        if (rawTexVerts && texImage) {
          pendingTextured.push({
            rawTexVerts,
            imageBytes: texImage.imageBytes,
            mimeType: texImage.mimeType,
            baseColorFactor: [colFactor[0], colFactor[1], colFactor[2]],
          });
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

    const texturedPrimitives = pendingTextured.map((item) => {
      const tv = item.rawTexVerts;
      for (let i = 0; i < tv.length; i += 8) {
        tv[i] = (tv[i] - cx) * scale;
        tv[i + 1] = (tv[i + 1] - minY) * scale;
        tv[i + 2] = (tv[i + 2] - cz) * scale;
      }
      return {
        vertices: new Float32Array(tv),
        imageBytes: item.imageBytes,
        mimeType: item.mimeType,
        baseColorFactor: item.baseColorFactor,
      };
    });

    const anims = Array.isArray(json.animations) ? json.animations : [];
    const skins = Array.isArray(json.skins) ? json.skins : [];

    return {
      vertices: new Float32Array(rawVerts),
      triangleCount: rawVerts.length / 27,
      hasTexture: texturedPrimitives.length > 0,
      texturedPrimitives,
      rigged: skins.length > 0 && anims.length > 0,
      jointCount: skins[0]?.joints?.length || 0,
      animationNames: anims.map((a, idx) => String(a?.name || `anim_${idx}`)),
    };
  }

  window.WishsmithGlbLoader = {
    parseGlbArrayBuffer,
  };
})();
