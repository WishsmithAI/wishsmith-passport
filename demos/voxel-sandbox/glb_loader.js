// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
(function () {
  'use strict';

  const GLB_MAGIC = 0x46546c67;
  const CHUNK_JSON = 0x4e4f534a;
  const CHUNK_BIN = 0x004e4942;

  function mat4Identity(out) {
    if (!out) out = new Float32Array(16);
    out.fill(0);
    out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
    return out;
  }

  function mat4MulInto(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      out[c * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      out[c * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      out[c * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
    }
    return out;
  }

  function mat4FromTRS(out, t, r, s) {
    const x = r[0], y = r[1], z = r[2], w = r[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];
    out[0] = (1 - (yy + zz)) * sx;
    out[1] = (xy + wz) * sx;
    out[2] = (xz - wy) * sx;
    out[3] = 0;
    out[4] = (xy - wz) * sy;
    out[5] = (1 - (xx + zz)) * sy;
    out[6] = (yz + wx) * sy;
    out[7] = 0;
    out[8] = (xz + wy) * sz;
    out[9] = (yz - wx) * sz;
    out[10] = (1 - (xx + yy)) * sz;
    out[11] = 0;
    out[12] = t[0];
    out[13] = t[1];
    out[14] = t[2];
    out[15] = 1;
    return out;
  }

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

    function readFloatAccessor(accIdx, comps) {
      const acc = accessors[accIdx];
      if (!acc || acc.bufferView === undefined || !bufferViews[acc.bufferView]) return new Float32Array(0);
      const bv = bufferViews[acc.bufferView];
      const elemBytes = acc.componentType === 5121 ? 1 : acc.componentType === 5123 ? 2 : 4;
      const stride = bv.byteStride || elemBytes * comps;
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Float32Array(acc.count * comps);
      for (let i = 0; i < acc.count; i++) {
        const p = base + i * stride;
        for (let k = 0; k < comps; k++) {
          if (acc.componentType === 5121) out[i * comps + k] = dv.getUint8(p + k) / 255;
          else if (acc.componentType === 5123) out[i * comps + k] = dv.getUint16(p + k * 2, true) / 65535;
          else out[i * comps + k] = dv.getFloat32(p + k * 4, true);
        }
      }
      return out;
    }

    function readVec3(accIdx) {
      return readFloatAccessor(accIdx, 3);
    }

    function readVec2(accIdx) {
      return readFloatAccessor(accIdx, 2);
    }

    function readColorVec3(accIdx) {
      const acc = accessors[accIdx];
      const comps = acc.type === 'VEC4' ? 4 : 3;
      const raw = readFloatAccessor(accIdx, comps);
      if (comps === 3) return raw;
      const out = new Float32Array(acc.count * 3);
      for (let i = 0; i < acc.count; i++) {
        out[i * 3] = raw[i * 4];
        out[i * 3 + 1] = raw[i * 4 + 1];
        out[i * 3 + 2] = raw[i * 4 + 2];
      }
      return out;
    }

    function readJoints4(accIdx) {
      const acc = accessors[accIdx];
      if (!acc || acc.bufferView === undefined || !bufferViews[acc.bufferView]) return null;
      const bv = bufferViews[acc.bufferView];
      const elemBytes = acc.componentType === 5123 ? 2 : 1;
      const stride = bv.byteStride || elemBytes * 4;
      const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const out = new Uint16Array(acc.count * 4);
      for (let i = 0; i < acc.count; i++) {
        const p = base + i * stride;
        for (let k = 0; k < 4; k++) {
          out[i * 4 + k] = acc.componentType === 5123 ? dv.getUint16(p + k * 2, true) : dv.getUint8(p + k);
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

    const anims = Array.isArray(json.animations) ? json.animations : [];
    const skins = Array.isArray(json.skins) ? json.skins : [];
    const isRigged = skins.length > 0 && anims.length > 0;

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
        const jointsAttr = isRigged && prim.attributes?.JOINTS_0 !== undefined ? readJoints4(prim.attributes.JOINTS_0) : null;
        const weightsAttr = isRigged && prim.attributes?.WEIGHTS_0 !== undefined ? readFloatAccessor(prim.attributes.WEIGHTS_0, 4) : null;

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
        const rawTexPos = texImage && jointsAttr ? new Float32Array(count * 3) : null;
        const rawTexNorm = texImage && jointsAttr ? new Float32Array(count * 3) : null;
        const rawTexUv = texImage && jointsAttr ? new Float32Array(count * 2) : null;
        const rawTexJoints = texImage && jointsAttr ? new Uint16Array(count * 4) : null;
        const rawTexWeights = texImage && weightsAttr ? new Float32Array(count * 4) : null;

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
            r = c1[vi * 3]; g = c1[vi * 3 + 1]; b = c1[vi * 3 + 2];
          } else if (c0) {
            r = c0[vi * 3] * colFactor[0]; g = c0[vi * 3 + 1] * colFactor[1]; b = c0[vi * 3 + 2] * colFactor[2];
          }
          rawVerts.push(vx, vy, vz, nx, ny, nz, r, g, b);

          if (rawTexVerts && uv) {
            const u = uv[vi * 2], v = uv[vi * 2 + 1];
            rawTexVerts.push(vx, vy, vz, nx, ny, nz, u, v);
            if (rawTexPos && jointsAttr && weightsAttr) {
              rawTexPos[k * 3] = vx; rawTexPos[k * 3 + 1] = vy; rawTexPos[k * 3 + 2] = vz;
              rawTexNorm[k * 3] = nx; rawTexNorm[k * 3 + 1] = ny; rawTexNorm[k * 3 + 2] = nz;
              rawTexUv[k * 2] = u; rawTexUv[k * 2 + 1] = v;
              rawTexJoints[k * 4] = jointsAttr[vi * 4];
              rawTexJoints[k * 4 + 1] = jointsAttr[vi * 4 + 1];
              rawTexJoints[k * 4 + 2] = jointsAttr[vi * 4 + 2];
              rawTexJoints[k * 4 + 3] = jointsAttr[vi * 4 + 3];
              rawTexWeights[k * 4] = weightsAttr[vi * 4];
              rawTexWeights[k * 4 + 1] = weightsAttr[vi * 4 + 1];
              rawTexWeights[k * 4 + 2] = weightsAttr[vi * 4 + 2];
              rawTexWeights[k * 4 + 3] = weightsAttr[vi * 4 + 3];
            }
          }
        }

        if (rawTexVerts && texImage) {
          pendingTextured.push({
            rawTexVerts,
            rawPos: rawTexPos,
            rawNorm: rawTexNorm,
            rawUv: rawTexUv,
            joints: rawTexJoints,
            weights: rawTexWeights,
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
        ...(item.joints ? {
          skinData: {
            vertexCount: item.rawPos.length / 3,
            rawPos: item.rawPos,
            rawNorm: item.rawNorm,
            rawUv: item.rawUv,
            joints: item.joints,
            weights: item.weights,
          },
        } : {}),
        imageBytes: item.imageBytes,
        mimeType: item.mimeType,
        baseColorFactor: item.baseColorFactor,
      };
    });

    // Extract skeletal skin + baked animation keyframe clips for GlbAnimationMixer
    let skeleton = null;
    let parsedAnimations = [];
    if (isRigged) {
      const nodes = (json.nodes || []).map((n) => ({
        name: n.name || '',
        translation: Array.isArray(n.translation) ? [n.translation[0], n.translation[1], n.translation[2]] : [0, 0, 0],
        rotation: Array.isArray(n.rotation) ? [n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]] : [0, 0, 0, 1],
        scale: Array.isArray(n.scale) ? [n.scale[0], n.scale[1], n.scale[2]] : [1, 1, 1],
        children: Array.isArray(n.children) ? [...n.children] : [],
      }));
      const parents = typeof Int16Array !== 'undefined'
        ? new Int16Array(nodes.length).fill(-1)
        : new Array(nodes.length).fill(-1);
      for (let p = 0; p < nodes.length; p++) {
        for (const c of nodes[p].children) {
          if (c >= 0 && c < nodes.length) parents[c] = p;
        }
      }
      const skin0 = skins[0];
      const ibmData = skin0.inverseBindMatrices !== undefined
        ? readFloatAccessor(skin0.inverseBindMatrices, 16)
        : new Float32Array(skin0.joints.length * 16);
      skeleton = {
        joints: [...(skin0.joints || [])],
        nodes,
        parents,
        inverseBindMatrices: ibmData,
      };

      parsedAnimations = anims.map((anim, aIdx) => {
        let duration = 0;
        const channels = [];
        for (const ch of anim.channels || []) {
          const samp = anim.samplers?.[ch.sampler];
          if (!samp || ch.target?.node === undefined) continue;
          const times = readFloatAccessor(samp.input, 1);
          const path = ch.target.path;
          const comps = path === 'rotation' ? 4 : 3;
          const values = readFloatAccessor(samp.output, comps);
          if (times.length > 0 && times[times.length - 1] > duration) {
            duration = times[times.length - 1];
          }
          channels.push({
            node: ch.target.node,
            path,
            interpolation: samp.interpolation || 'LINEAR',
            times,
            values,
            comps,
          });
        }
        return {
          name: String(anim?.name || `anim_${aIdx}`),
          duration,
          channels,
        };
      });
    }

    const wishsmithExtras = json.asset?.extras?.wishsmith || null;
    const dualPhysics = exts.includes('KHR_physics_rigid_bodies') && exts.includes('OMI_physics_body');

    return {
      vertices: new Float32Array(rawVerts),
      triangleCount: rawVerts.length / 27,
      hasTexture: texturedPrimitives.length > 0,
      texturedPrimitives,
      rigged: isRigged,
      jointCount: skins[0]?.joints?.length || 0,
      animationNames: anims.map((a, idx) => String(a?.name || `anim_${idx}`)),
      normalization: { cx, minY, cz, scale, targetHeight },
      skeleton,
      animations: parsedAnimations,
      sockets: wishsmithExtras?.sockets || null,
      dualPhysics,
      smartSchema: wishsmithExtras?.schema || null,
    };
  }

  class GlbAnimationMixer {
    constructor(parsedGlb) {
      this.parsed = parsedGlb;
      this.skeleton = parsedGlb.skeleton;
      this.clips = new Map();
      for (const clip of parsedGlb.animations || []) {
        this.clips.set(clip.name, clip);
      }
      this.clipNames = [...this.clips.keys()];
      this.activeClip = this.clips.has('idle') ? 'idle' : (this.clipNames[0] || null);
      const nodeCount = this.skeleton?.nodes?.length || 0;
      const jointCount = this.skeleton?.joints?.length || 0;
      this.localMats = Array.from({ length: nodeCount }, () => mat4Identity());
      this.worldMats = Array.from({ length: nodeCount }, () => mat4Identity());
      this.jointMatrices = Array.from({ length: jointCount }, () => mat4Identity());
      this.computedNodes = new Uint8Array(nodeCount);
      this.tmpIbm = new Float32Array(16);
      this.poseT = [];
      this.poseR = [];
      this.poseS = [];
      for (let i = 0; i < nodeCount; i++) {
        const n = this.skeleton.nodes[i];
        this.poseT.push([n.translation[0], n.translation[1], n.translation[2]]);
        this.poseR.push([n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]]);
        this.poseS.push([n.scale[0], n.scale[1], n.scale[2]]);
      }
      this.lastPoseHash = '';
    }

    getClipNames() {
      return [...this.clipNames];
    }

    getActiveClip() {
      return this.activeClip;
    }

    setClip(clipName) {
      if (this.clips.has(clipName)) {
        this.activeClip = clipName;
        return true;
      }
      return false;
    }

    _sampleChannel(ch, t, outArr) {
      const times = ch.times;
      const vals = ch.values;
      const k = ch.comps;
      const n = times.length;
      if (n === 0) return;
      if (n === 1 || t <= times[0]) {
        for (let c = 0; c < k; c++) outArr[c] = vals[c];
        return;
      }
      if (t >= times[n - 1]) {
        const off = (n - 1) * k;
        for (let c = 0; c < k; c++) outArr[c] = vals[off + c];
        return;
      }
      let lo = 0;
      let hi = n - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= t) lo = mid;
        else hi = mid;
      }
      const o0 = lo * k;
      if (ch.interpolation === 'STEP') {
        for (let c = 0; c < k; c++) outArr[c] = vals[o0 + c];
        return;
      }
      const dt = times[lo + 1] - times[lo];
      const u = dt > 1e-6 ? (t - times[lo]) / dt : 0;
      const o1 = (lo + 1) * k;
      if (k === 4) {
        const ax = vals[o0], ay = vals[o0 + 1], az = vals[o0 + 2], aw = vals[o0 + 3];
        let bx = vals[o1], by = vals[o1 + 1], bz = vals[o1 + 2], bw = vals[o1 + 3];
        if (ax * bx + ay * by + az * bz + aw * bw < 0) {
          bx = -bx; by = -by; bz = -bz; bw = -bw;
        }
        const x = ax + (bx - ax) * u;
        const y = ay + (by - ay) * u;
        const z = az + (bz - az) * u;
        const w = aw + (bw - aw) * u;
        const len = Math.hypot(x, y, z, w) || 1;
        outArr[0] = x / len; outArr[1] = y / len; outArr[2] = z / len; outArr[3] = w / len;
      } else {
        for (let c = 0; c < k; c++) {
          outArr[c] = vals[o0 + c] + (vals[o1 + c] - vals[o0 + c]) * u;
        }
      }
    }

    evaluateJointMatrices(timeSec = 0, clipName = null) {
      if (!this.skeleton) return { jointMatrices: [], poseHash: 'none' };
      const chosen = clipName && this.clips.has(clipName) ? clipName : this.activeClip;
      const clip = chosen ? this.clips.get(chosen) : null;
      const nodes = this.skeleton.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        this.poseT[i][0] = n.translation[0]; this.poseT[i][1] = n.translation[1]; this.poseT[i][2] = n.translation[2];
        this.poseR[i][0] = n.rotation[0]; this.poseR[i][1] = n.rotation[1]; this.poseR[i][2] = n.rotation[2]; this.poseR[i][3] = n.rotation[3];
        this.poseS[i][0] = n.scale[0]; this.poseS[i][1] = n.scale[1]; this.poseS[i][2] = n.scale[2];
      }

      if (clip) {
        const t = clip.duration > 1e-4 ? (((timeSec % clip.duration) + clip.duration) % clip.duration) : 0;
        for (const ch of clip.channels) {
          if (ch.node < 0 || ch.node >= nodes.length) continue;
          if (ch.path === 'translation') this._sampleChannel(ch, t, this.poseT[ch.node]);
          else if (ch.path === 'rotation') this._sampleChannel(ch, t, this.poseR[ch.node]);
          else if (ch.path === 'scale') this._sampleChannel(ch, t, this.poseS[ch.node]);
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        mat4FromTRS(this.localMats[i], this.poseT[i], this.poseR[i], this.poseS[i]);
      }

      const parents = this.skeleton.parents;
      this.computedNodes.fill(0);
      const computeWorld = (idx) => {
        if (this.computedNodes[idx]) return this.worldMats[idx];
        const p = parents[idx];
        if (p >= 0 && p < nodes.length) {
          const pm = computeWorld(p);
          mat4MulInto(this.worldMats[idx], pm, this.localMats[idx]);
        } else {
          this.worldMats[idx].set(this.localMats[idx]);
        }
        this.computedNodes[idx] = 1;
        return this.worldMats[idx];
      };

      const joints = this.skeleton.joints;
      const ibm = this.skeleton.inverseBindMatrices;
      let sig = 0;
      for (let j = 0; j < joints.length; j++) {
        const nodeIdx = joints[j];
        const wm = computeWorld(nodeIdx);
        for (let m = 0; m < 16; m++) this.tmpIbm[m] = ibm[j * 16 + m];
        mat4MulInto(this.jointMatrices[j], wm, this.tmpIbm);
        sig += Math.round(
          (this.jointMatrices[j][0] +
            this.jointMatrices[j][1] +
            this.jointMatrices[j][2] +
            this.jointMatrices[j][5] +
            this.jointMatrices[j][6] +
            this.jointMatrices[j][12] +
            this.jointMatrices[j][13] +
            this.jointMatrices[j][14]) *
            1000
        );
      }
      this.lastPoseHash = `${chosen || 'rest'}:${sig}`;
      return { jointMatrices: this.jointMatrices, poseHash: this.lastPoseHash };
    }

    skinPrimitive(skinData, outVerts) {
      const { vertexCount, rawPos, rawNorm, rawUv, joints, weights } = skinData;
      const { cx, minY, cz, scale } = this.parsed.normalization;
      const jm = this.jointMatrices;
      for (let i = 0; i < vertexCount; i++) {
        const vx = rawPos[i * 3];
        const vy = rawPos[i * 3 + 1];
        const vz = rawPos[i * 3 + 2];
        const nx = rawNorm[i * 3];
        const ny = rawNorm[i * 3 + 1];
        const nz = rawNorm[i * 3 + 2];

        let sx = 0, sy = 0, sz = 0;
        let snx = 0, sny = 0, snz = 0;
        let totalW = 0;
        const b4 = i * 4;

        for (let b = 0; b < 4; b++) {
          const w = weights[b4 + b];
          if (w <= 1e-4) continue;
          const m = jm[joints[b4 + b]];
          if (!m) continue;
          totalW += w;
          sx += (m[0] * vx + m[4] * vy + m[8] * vz + m[12]) * w;
          sy += (m[1] * vx + m[5] * vy + m[9] * vz + m[13]) * w;
          sz += (m[2] * vx + m[6] * vy + m[10] * vz + m[14]) * w;
          snx += (m[0] * nx + m[4] * ny + m[8] * nz) * w;
          sny += (m[1] * nx + m[5] * ny + m[9] * nz) * w;
          snz += (m[2] * nx + m[6] * ny + m[10] * nz) * w;
        }
        if (totalW < 1e-4) {
          sx = vx; sy = vy; sz = vz;
          snx = nx; sny = ny; snz = nz;
        } else if (Math.abs(totalW - 1) > 1e-3) {
          sx /= totalW; sy /= totalW; sz /= totalW;
        }

        const nLen = Math.hypot(snx, sny, snz) || 1;
        const o8 = i * 8;
        outVerts[o8] = (sx - cx) * scale;
        outVerts[o8 + 1] = Math.max(0, (sy - minY) * scale);
        outVerts[o8 + 2] = (sz - cz) * scale;
        outVerts[o8 + 3] = snx / nLen;
        outVerts[o8 + 4] = sny / nLen;
        outVerts[o8 + 5] = snz / nLen;
        outVerts[o8 + 6] = rawUv[i * 2];
        outVerts[o8 + 7] = rawUv[i * 2 + 1];
      }
      return outVerts;
    }
  }

  window.WishsmithGlbLoader = {
    parseGlbArrayBuffer,
    GlbAnimationMixer,
  };
})();
