// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
(function () {
  'use strict';

  const canvas = document.getElementById('race-canvas');
  const hudRace = document.getElementById('hud-race');
  const aiTactic1 = document.getElementById('ai-tactic-1');
  const aiTactic2 = document.getElementById('ai-tactic-2');
  const aiBanter = document.getElementById('ai-banter');
  const btnAutopilot = document.getElementById('btn-autopilot');
  const btnAiStyle = document.getElementById('btn-ai-style');
  const btnBoost = document.getElementById('btn-boost');
  const btnReset = document.getElementById('btn-reset');

  const WAYPOINTS = [
    [0, -45], [28, -45], [54, -36], [66, -12], [60, 18], [36, 32], [12, 22],
    [-8, 36], [-36, 44], [-60, 28], [-64, 0], [-48, -22], [-54, -44], [-32, -52],
  ];

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function wrapU(u) {
    let v = u % 1;
    if (v < 0) v += 1;
    return v;
  }

  function shortestAngleDiff(target, current) {
    let d = (target - current) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function buildCircuit() {
    const samples = 240;
    const n = WAYPOINTS.length;
    const pts = new Float64Array(samples * 2);
    const tangents = new Float64Array(samples * 2);
    const curvatures = new Float64Array(samples);

    for (let i = 0; i < samples; i++) {
      const f = (i / samples) * n;
      const idx = Math.floor(f);
      const t = f - idx;
      const p0 = WAYPOINTS[(idx - 1 + n) % n];
      const p1 = WAYPOINTS[idx % n];
      const p2 = WAYPOINTS[(idx + 1) % n];
      const p3 = WAYPOINTS[(idx + 2) % n];
      pts[i * 2] = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
      pts[i * 2 + 1] = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
    }

    for (let i = 0; i < samples; i++) {
      const prev = (i - 1 + samples) % samples;
      const next = (i + 1) % samples;
      const dx = pts[next * 2] - pts[prev * 2];
      const dz = pts[next * 2 + 1] - pts[prev * 2 + 1];
      const len = Math.hypot(dx, dz) || 1;
      tangents[i * 2] = dx / len;
      tangents[i * 2 + 1] = dz / len;
    }

    for (let i = 0; i < samples; i++) {
      const prev = (i - 2 + samples) % samples;
      const next = (i + 2) % samples;
      curvatures[i] = tangents[prev * 2] * tangents[next * 2 + 1] - tangents[prev * 2 + 1] * tangents[next * 2];
    }

    return { samples, trackHalfWidth: 6.5, pts, tangents, curvatures, boostPads: [0.06, 0.31, 0.58, 0.84] };
  }

  const circuit = buildCircuit();

  function sampleTrack(u) {
    const s = circuit.samples;
    const f = wrapU(u) * s;
    const i0 = Math.floor(f) % s;
    const i1 = (i0 + 1) % s;
    const frac = f - Math.floor(f);
    const x = circuit.pts[i0 * 2] * (1 - frac) + circuit.pts[i1 * 2] * frac;
    const z = circuit.pts[i0 * 2 + 1] * (1 - frac) + circuit.pts[i1 * 2 + 1] * frac;
    let tx = circuit.tangents[i0 * 2] * (1 - frac) + circuit.tangents[i1 * 2] * frac;
    let tz = circuit.tangents[i0 * 2 + 1] * (1 - frac) + circuit.tangents[i1 * 2 + 1] * frac;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    return { x, z, tx, tz, rx: -tz, rz: tx, curvature: circuit.curvatures[i0] };
  }

  function findNearestU(x, z, hintU) {
    const s = circuit.samples;
    const centerIdx = Math.floor(wrapU(hintU) * s);
    let bestIdx = centerIdx;
    let bestD2 = Infinity;
    for (let off = -24; off <= 24; off++) {
      const idx = (centerIdx + off + s) % s;
      const dx = x - circuit.pts[idx * 2];
      const dz = z - circuit.pts[idx * 2 + 1];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; bestIdx = idx; }
    }
    return bestIdx / s;
  }

  function createKarts() {
    const s0 = sampleTrack(0);
    const startH = Math.atan2(s0.tx, s0.tz);
    const specs = [
      { id: 'player', name: 'Player', isPlayer: true, lane: -2.2, u: 0.014, color: [0.92, 0.24, 0.24], baseSpeed: 29.2 },
      { id: 'ai_1', name: 'AI-1 Cyan', isPlayer: false, lane: 2.2, u: 0.018, color: [0.14, 0.80, 0.94], baseSpeed: 28.6 },
      { id: 'ai_2', name: 'AI-2 Gold', isPlayer: false, lane: -2.2, u: 0.021, color: [0.98, 0.76, 0.20], baseSpeed: 28.3 },
      { id: 'ai_3', name: 'AI-3 Berry', isPlayer: false, lane: 2.2, u: 0.024, color: [0.86, 0.34, 0.88], baseSpeed: 28.0 },
    ];
    return specs.map((sp) => {
      const pt = sampleTrack(sp.u);
      return {
        ...sp,
        x: pt.x + pt.rx * sp.lane,
        z: pt.z + pt.rz * sp.lane,
        heading: Math.atan2(pt.tx, pt.tz),
        speed: 0,
        lap: 1,
        progress: sp.u,
        totalProgress: sp.u,
        boostCharge: 0.7,
        boostTimer: 0,
        drifting: false,
        rank: 1,
        gapM: 0,
        nextCurve: pt.curvature,
        strategy: { line: 'center', aggression: 0.72, drift_style: 'smooth', boost_now: false, banter: 'Ready on grid!' },
      };
    });
  }

  const state = {
    karts: createKarts(),
    autopilot: false,
    aiStyleIndex: 0,
    keys: new Set(),
    fps: 60,
    frameCount: 0,
    lastFpsAt: performance.now(),
    reflexMeanMs: 0.05,
    reflexSamples: 0,
    strategyUpdates: 0,
  };

  const AI_STYLE_PRESETS = [
    { label: 'AI: Pro', aggrScale: 1.0, boostThresh: 0.35 },
    { label: 'AI: Wild', aggrScale: 1.15, boostThresh: 0.20 },
    { label: 'AI: Chill', aggrScale: 0.72, boostThresh: 0.75 },
  ];

  function localCoach(telemetry) {
    const preset = AI_STYLE_PRESETS[state.aiStyleIndex] || AI_STYLE_PRESETS[0];
    const clampAggr = (v) => Math.max(0.2, Math.min(1.0, Number((v * preset.aggrScale).toFixed(2))));
    const curve = Math.abs(telemetry.next_curve || 0);
    if (curve >= 0.25) {
      return {
        line: 'apex_hug',
        aggression: clampAggr(telemetry.rank > 1 ? 0.88 : 0.72),
        drift_style: curve > 0.38 ? 'early' : 'tight',
        boost_now: preset.aggrScale > 1.05 && telemetry.boost_charge >= 0.5,
        banter: `${preset.label.slice(4)} apex line!`,
      };
    }
    if (telemetry.rank > 1 && telemetry.gap_m >= 3) {
      return {
        line: 'inside',
        aggression: clampAggr(0.92),
        drift_style: 'smooth',
        boost_now: telemetry.boost_charge >= preset.boostThresh,
        banter: telemetry.boost_charge >= preset.boostThresh ? 'Nitro overtake engaged!' : 'Slipstreaming up the inside!',
      };
    }
    return {
      line: 'center',
      aggression: clampAggr(0.68),
      drift_style: 'smooth',
      boost_now: telemetry.boost_charge >= Math.max(preset.boostThresh, 0.55) && curve < 0.15,
      banter: 'Clean defensive line!',
    };
  }

  function stepAiReflex(kart, dt) {
    const curU = findNearestU(kart.x, kart.z, kart.progress);
    let du = curU - kart.progress;
    if (du < -0.5) { du += 1; kart.lap++; }
    else if (du > 0.5) { du -= 1; kart.lap = Math.max(1, kart.lap - 1); }
    kart.progress = curU;
    kart.totalProgress = (kart.lap - 1) + curU;

    const ahead = sampleTrack(wrapU(curU + 0.05));
    kart.nextCurve = ahead.curvature;
    const strat = kart.strategy || {};
    let latOff = kart.lane;
    if (strat.line === 'apex_hug') latOff = ahead.curvature > 0.05 ? -3.0 : ahead.curvature < -0.05 ? 3.0 : 0;
    else if (strat.line === 'inside') latOff = ahead.curvature >= 0 ? -2.4 : 2.4;
    else if (strat.line === 'outside') latOff = ahead.curvature >= 0 ? 2.5 : -2.5;

    for (let i = 0; i < state.karts.length; i++) {
      const other = state.karts[i];
      if (other.id === kart.id) continue;
      const dx = other.x - kart.x;
      const dz = other.z - kart.z;
      if (dx * dx + dz * dz < 18) {
        const curPt = sampleTrack(curU);
        latOff += dx * curPt.rx + dz * curPt.rz >= 0 ? -2.1 : 2.1;
        break;
      }
    }
    latOff = Math.max(-5.0, Math.min(5.0, latOff));

    const look = sampleTrack(wrapU(curU + 0.032));
    const tx = look.x + look.rx * latOff;
    const tz = look.z + look.rz * latOff;
    const hErr = shortestAngleDiff(Math.atan2(tx - kart.x, tz - kart.z), kart.heading);

    const aggr = Math.max(0.2, Math.min(1.0, Number(strat.aggression ?? 0.72)));
    const curveMag = Math.abs(ahead.curvature);
    const driftThresh = strat.drift_style === 'early' ? 0.14 : strat.drift_style === 'tight' ? 0.18 : 0.24;
    kart.drifting = curveMag > driftThresh || Math.abs(hErr) > 0.35;
    const steer = Math.max(-3.6, Math.min(3.6, hErr * (kart.drifting ? 4.4 : 3.2)));
    kart.heading += steer * dt;

    if (strat.boost_now && kart.boostCharge >= 0.35 && kart.boostTimer <= 0) {
      kart.boostTimer = 0.85;
      kart.boostCharge = Math.max(0, kart.boostCharge - 0.35);
      strat.boost_now = false;
    }
    for (let i = 0; i < circuit.boostPads.length; i++) {
      if (Math.abs(curU - circuit.boostPads[i]) < 0.012) kart.boostTimer = Math.max(kart.boostTimer, 0.75);
    }
    kart.boostCharge = Math.min(1.0, kart.boostCharge + dt * (kart.drifting ? 0.28 : 0.07));
    if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);

    const maxSpd = kart.baseSpeed * (0.92 + aggr * 0.14) * Math.max(0.75, 1 - curveMag * 0.4) + (kart.boostTimer > 0 ? 11.0 : 0);
    kart.speed += (maxSpd - kart.speed) * Math.min(1, dt * 4.5);
    kart.x += Math.sin(kart.heading) * kart.speed * dt;
    kart.z += Math.cos(kart.heading) * kart.speed * dt;

    const pt = sampleTrack(curU);
    const lat = (kart.x - pt.x) * pt.rx + (kart.z - pt.z) * pt.rz;
    if (Math.abs(lat) > 5.45) {
      const corr = Math.sign(lat) * 5.45 - lat;
      kart.x += pt.rx * corr;
      kart.z += pt.rz * corr;
    }
  }

  function stepPlayer(kart, dt) {
    if (state.autopilot) {
      return stepAiReflex(kart, dt);
    }
    const throttle = state.keys.has('w') || state.keys.has('arrowup') ? 1 : state.keys.has('s') || state.keys.has('arrowdown') ? -0.6 : 0.45;
    let steerIn = 0;
    if (state.keys.has('a') || state.keys.has('arrowleft')) steerIn += 1;
    if (state.keys.has('d') || state.keys.has('arrowright')) steerIn -= 1;
    kart.drifting = state.keys.has('shift') && Math.abs(steerIn) > 0;
    kart.heading += steerIn * (kart.drifting ? 2.8 : 2.1) * dt;

    if (state.keys.has(' ') && kart.boostCharge >= 0.3 && kart.boostTimer <= 0) {
      kart.boostTimer = 0.9;
      kart.boostCharge = Math.max(0, kart.boostCharge - 0.3);
    }
    const curU = findNearestU(kart.x, kart.z, kart.progress);
    let du = curU - kart.progress;
    if (du < -0.5) { du += 1; kart.lap++; }
    else if (du > 0.5) { du -= 1; kart.lap = Math.max(1, kart.lap - 1); }
    kart.progress = curU;
    kart.totalProgress = (kart.lap - 1) + curU;

    for (let i = 0; i < circuit.boostPads.length; i++) {
      if (Math.abs(curU - circuit.boostPads[i]) < 0.012) kart.boostTimer = Math.max(kart.boostTimer, 0.75);
    }
    kart.boostCharge = Math.min(1.0, kart.boostCharge + dt * (kart.drifting ? 0.30 : 0.08));
    if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);

    const targetSpd = throttle * kart.baseSpeed + (kart.boostTimer > 0 ? 11.5 : 0);
    kart.speed += (targetSpd - kart.speed) * Math.min(1, dt * 4.5);
    kart.x += Math.sin(kart.heading) * kart.speed * dt;
    kart.z += Math.cos(kart.heading) * kart.speed * dt;

    const pt = sampleTrack(curU);
    const lat = (kart.x - pt.x) * pt.rx + (kart.z - pt.z) * pt.rz;
    if (Math.abs(lat) > 5.5) {
      const corr = Math.sign(lat) * 5.5 - lat;
      kart.x += pt.rx * corr;
      kart.z += pt.rz * corr;
    }
  }

  function updateRanks() {
    const sorted = [...state.karts].sort((a, b) => b.totalProgress - a.totalProgress);
    const leaderProg = sorted[0].totalProgress;
    sorted.forEach((k, idx) => {
      k.rank = idx + 1;
      k.gapM = Math.max(0, (leaderProg - k.totalProgress) * 340);
    });
  }

  // --- WebGL Setup ---
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) return;

  const VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uMVP;
    varying vec3 vNorm;
    varying vec3 vCol;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
      vNorm = aNorm;
      vCol = aCol;
    }
  `;
  const FS = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vCol;
    void main() {
      vec3 sun = normalize(vec3(0.45, 0.88, 0.35));
      float ndl = max(dot(normalize(vNorm), sun), 0.0);
      vec3 lit = vCol * (0.48 + 0.52 * ndl);
      gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
    }
  `;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);

  const staticBuf = gl.createBuffer();
  const dynBuf = gl.createBuffer();

  function mat4Perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
    ]);
  }
  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return out;
  }

  function pushQuad(arr, p0, p1, p2, p3, n, col) {
    const vs = [p0, p1, p2, p0, p2, p3];
    for (const p of vs) arr.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2]);
  }

  function pushRotBox(arr, cx, y0, cz, heading, sx, sy, sz, col) {
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const xf = (lx, ly, lz) => [cx + lx * cosH + lz * sinH, y0 + ly, cz - lx * sinH + lz * cosH];
    const hx = sx / 2, hz = sz / 2;
    const p000 = xf(-hx, 0, -hz), p100 = xf(hx, 0, -hz), p101 = xf(hx, 0, hz), p001 = xf(-hx, 0, hz);
    const p010 = xf(-hx, sy, -hz), p110 = xf(hx, sy, -hz), p111 = xf(hx, sy, hz), p011 = xf(-hx, sy, hz);
    pushQuad(arr, p011, p111, p110, p010, [0, 1, 0], col);
    pushQuad(arr, p001, p101, p111, p011, [sinH, 0.2, cosH], [col[0] * 0.88, col[1] * 0.88, col[2] * 0.88]);
    pushQuad(arr, p100, p000, p010, p110, [-sinH, 0.2, -cosH], [col[0] * 0.85, col[1] * 0.85, col[2] * 0.85]);
    pushQuad(arr, p101, p100, p110, p111, [cosH, 0.2, -sinH], [col[0] * 0.82, col[1] * 0.82, col[2] * 0.82]);
    pushQuad(arr, p000, p001, p011, p010, [-cosH, 0.2, sinH], [col[0] * 0.82, col[1] * 0.82, col[2] * 0.82]);
  }

  // Pre-build static track & meadow geometry
  const staticVerts = [];
  for (let z = -90; z < 90; z += 15) {
    for (let x = -90; x < 90; x += 15) {
      const chk = ((x + z) / 15) % 2 === 0;
      pushQuad(staticVerts, [x, -0.04, z + 15], [x + 15, -0.04, z + 15], [x + 15, -0.04, z], [x, -0.04, z], [0, 1, 0], chk ? [0.36, 0.72, 0.34] : [0.32, 0.66, 0.30]);
    }
  }
  const s = circuit.samples;
  for (let i = 0; i < s; i++) {
    const a = sampleTrack(i / s);
    const b = sampleTrack(((i + 1) % s) / s);
    const hw = circuit.trackHalfWidth;
    const kw = hw + 1.0;
    const kerbCol = i % 2 === 0 ? [0.90, 0.22, 0.22] : [0.96, 0.96, 0.96];
    // Left & right kerbs
    pushQuad(staticVerts, [a.x - a.rx * kw, 0.0, a.z - a.rz * kw], [a.x - a.rx * hw, 0.0, a.z - a.rz * hw], [b.x - b.rx * hw, 0.0, b.z - b.rz * hw], [b.x - b.rx * kw, 0.0, b.z - b.rz * kw], [0, 1, 0], kerbCol);
    pushQuad(staticVerts, [a.x + a.rx * hw, 0.0, a.z + a.rz * hw], [a.x + a.rx * kw, 0.0, a.z + a.rz * kw], [b.x + b.rx * kw, 0.0, b.z + b.rz * kw], [b.x + b.rx * hw, 0.0, b.z + b.rz * hw], [0, 1, 0], kerbCol);
    // Asphalt road
    const roadCol = i === 0 || i === 1 ? [0.94, 0.94, 0.96] : [0.22, 0.25, 0.30];
    pushQuad(staticVerts, [a.x - a.rx * hw, 0.01, a.z - a.rz * hw], [a.x + a.rx * hw, 0.01, a.z + a.rz * hw], [b.x + b.rx * hw, 0.01, b.z + b.rz * hw], [b.x - b.rx * hw, 0.01, b.z - b.rz * hw], [0, 1, 0], roadCol);
    if (i % 3 === 0) {
      pushQuad(staticVerts, [a.x - a.rx * 0.25, 0.02, a.z - a.rz * 0.25], [a.x + a.rx * 0.25, 0.02, a.z + a.rz * 0.25], [b.x + b.rx * 0.25, 0.02, b.z + b.rz * 0.25], [b.x - b.rx * 0.25, 0.02, b.z - b.rz * 0.25], [0, 1, 0], [0.95, 0.85, 0.35]);
    }
    if (i % 12 === 0) {
      const side = i % 24 === 0 ? 1 : -1;
      const tx = a.x + a.rx * side * (hw + 4.8);
      const tz = a.z + a.rz * side * (hw + 4.8);
      pushRotBox(staticVerts, tx, 0, tz, 0, 0.7, 2.0, 0.7, [0.46, 0.29, 0.16]);
      pushRotBox(staticVerts, tx, 2.0, tz, 0, 2.8, 2.6, 2.8, [0.16, 0.56, 0.24]);
    }
  }
  // Start/finish gantry arch + boost pads
  const g0 = sampleTrack(0.042);
  const gH = Math.atan2(g0.tx, g0.tz);
  pushRotBox(staticVerts, g0.x - g0.rx * 7.2, 0, g0.z - g0.rz * 7.2, gH, 0.8, 6.8, 0.8, [0.9, 0.92, 0.96]);
  pushRotBox(staticVerts, g0.x + g0.rx * 7.2, 0, g0.z + g0.rz * 7.2, gH, 0.8, 6.8, 0.8, [0.9, 0.92, 0.96]);
  pushRotBox(staticVerts, g0.x, 6.0, g0.z, gH, 15.6, 0.9, 1.0, [0.96, 0.26, 0.22]);

  for (const bu of circuit.boostPads) {
    const bp = sampleTrack(bu);
    pushRotBox(staticVerts, bp.x, 0.03, bp.z, Math.atan2(bp.tx, bp.tz), 3.2, 0.08, 3.8, [1.0, 0.84, 0.12]);
  }

  const staticFloatArray = new Float32Array(staticVerts);
  gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
  gl.bufferData(gl.ARRAY_BUFFER, staticFloatArray, gl.STATIC_DRAW);
  const staticVertCount = staticVerts.length / 9;

  function drawKart(arr, kart) {
    const c = kart.color;
    const h = kart.heading;
    const sinH = Math.sin(h), cosH = Math.cos(h);
    // Body chassis & nose
    pushRotBox(arr, kart.x, 0.22, kart.z, h, 1.45, 0.45, 2.25, c);
    pushRotBox(arr, kart.x + sinH * 0.95, 0.24, kart.z + cosH * 0.95, h, 1.05, 0.28, 0.65, [0.96, 0.96, 0.98]);
    // Rear spoiler
    pushRotBox(arr, kart.x - sinH * 0.95, 0.72, kart.z - cosH * 0.95, h, 1.45, 0.18, 0.35, [0.16, 0.18, 0.22]);
    // Driver helmet
    pushRotBox(arr, kart.x, 0.68, kart.z - cosH * 0.1, h, 0.56, 0.52, 0.56, kart.isPlayer ? [0.98, 0.98, 0.98] : [0.96, 0.86, 0.36]);
    // 4 wheels grounded at y=0
    const wOffsets = [[-0.82, 0.72], [0.82, 0.72], [-0.82, -0.72], [0.82, -0.72]];
    for (const [wx, wz] of wOffsets) {
      pushRotBox(arr, kart.x + wx * cosH + wz * sinH, 0, kart.z - wx * sinH + wz * cosH, h, 0.32, 0.52, 0.54, [0.12, 0.12, 0.14]);
    }
    if (kart.boostTimer > 0) {
      pushRotBox(arr, kart.x - sinH * 1.35, 0.30, kart.z - cosH * 1.35, h, 0.55, 0.32, 0.85, [1.0, 0.58, 0.10]);
    } else if (kart.drifting) {
      pushRotBox(arr, kart.x - sinH * 1.1, 0.08, kart.z - cosH * 1.1, h, 0.95, 0.16, 0.35, [1.0, 0.88, 0.25]);
    }
  }

  // --- Async 2 Hz Dual-Loop Layer 3 Telemetry Channel ---
  const urlParams = new URLSearchParams(window.location.search);
  const isLive = urlParams.has('live') || urlParams.has('ws');
  const voiceBank = window.WishsmithVoiceBank || null;
  if (voiceBank) voiceBank.init();
  let roomId = ((window.location.hash || '').match(/room=([A-Za-z0-9_-]{3,24})/i) || [])[1]?.toUpperCase() || null;
  let ws = null;

  if (isLive) {
    const wsUrl = urlParams.get('ws') || `ws://${window.location.host}/`;
    ws = new WebSocket(wsUrl);
    ws.addEventListener('open', () => {
      if (roomId) {
        ws.send(JSON.stringify({ type: 'join_room', room_id: roomId, role: 'racer', game_id: 'turbo_meadow_kart', genre: 'kart_racer' }));
        if (voiceBank) voiceBank.playForEvent('room_joined');
      }
      ws.send(JSON.stringify({
        type: 'register_hook',
        hook: {
          schema: 'wishsmith.passport_hook/1',
          game_id: 'turbo_meadow_kart',
          genre: 'kart_racer',
          mode: 'dual_loop_realtime',
          ws_port_default: 47812,
          telemetry_hz: 2,
          reflex_hz: 60,
          allowed_actions: ['set_race_strategy', 'trigger_boost', 'chat_callout'],
        },
      }));
    });
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.type === 'race_strategy' && msg.strategy) {
        const kart = state.karts.find((k) => k.id === msg.kart_id);
        if (kart) {
          kart.strategy = msg.strategy;
          state.strategyUpdates++;
          if (voiceBank && msg.strategy.boost_now) voiceBank.playForEvent('race_boost');
          updateBottomHud();
        }
      } else if (msg.type === 'room_state') {
        roomId = msg.room_id || roomId;
      }
    });
  }

  function updateBottomHud() {
    const ai1 = state.karts[1];
    const ai2 = state.karts[2];
    aiTactic1.textContent = `AI-1 Cyan: ${ai1.strategy.line} · aggr ${Number(ai1.strategy.aggression).toFixed(2)} · ${ai1.strategy.drift_style}`;
    aiTactic2.textContent = `AI-2 Gold: ${ai2.strategy.line} · aggr ${Number(ai2.strategy.aggression).toFixed(2)} · ${ai2.strategy.drift_style}`;
    aiBanter.textContent = `${ai1.strategy.banter || 'Racing cleanly!'} (Updates: ${state.strategyUpdates})`;
  }

  function sendTelemetryTick() {
    for (let i = 1; i < state.karts.length; i++) {
      const k = state.karts[i];
      const payload = {
        type: 'telemetry',
        game_id: 'turbo_meadow_kart',
        genre: 'kart_racer',
        kart_id: k.id,
        lap: k.lap,
        rank: k.rank,
        gap_m: Number(k.gapM.toFixed(2)),
        next_curve: Number(k.nextCurve.toFixed(3)),
        boost_charge: Number(k.boostCharge.toFixed(2)),
      };
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      } else {
        k.strategy = localCoach(payload);
        state.strategyUpdates++;
        updateBottomHud();
      }
    }
  }

  setInterval(sendTelemetryTick, 500);

  // UI handlers
  btnAutopilot.addEventListener('click', () => {
    state.autopilot = !state.autopilot;
    btnAutopilot.textContent = `Auto-Drive: ${state.autopilot ? 'ON' : 'OFF'}`;
  });
  function cycleAiStyle() {
    state.aiStyleIndex = (state.aiStyleIndex + 1) % AI_STYLE_PRESETS.length;
    if (btnAiStyle) btnAiStyle.textContent = AI_STYLE_PRESETS[state.aiStyleIndex].label;
    return AI_STYLE_PRESETS[state.aiStyleIndex].label;
  }
  if (btnAiStyle) {
    btnAiStyle.addEventListener('click', cycleAiStyle);
  }
  btnBoost.addEventListener('click', () => {
    const p = state.karts[0];
    p.boostTimer = 1.0;
    if (voiceBank) voiceBank.playForEvent('race_boost');
  });
  btnReset.addEventListener('click', () => {
    state.karts = createKarts();
    state.strategyUpdates = 0;
    updateBottomHud();
  });

  window.addEventListener('keydown', (e) => state.keys.add(e.key.toLowerCase()));
  window.addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));

  let prevMs = performance.now();
  function frame(nowMs) {
    const dt = Math.max(0.001, Math.min(0.05, (nowMs - prevMs) / 1000));
    prevMs = nowMs;

    const rStart = performance.now();
    stepPlayer(state.karts[0], dt);
    for (let i = 1; i < state.karts.length; i++) stepAiReflex(state.karts[i], dt);
    updateRanks();
    const rElapsed = performance.now() - rStart;
    state.reflexSamples++;
    state.reflexMeanMs = state.reflexMeanMs + (rElapsed - state.reflexMeanMs) / Math.min(60, state.reflexSamples);

    state.frameCount++;
    if (nowMs - state.lastFpsAt >= 400) {
      state.fps = Math.round((state.frameCount * 1000) / (nowMs - state.lastFpsAt));
      state.frameCount = 0;
      state.lastFpsAt = nowMs;
    }

    const p = state.karts[0];
    hudRace.textContent = `Pos: ${p.rank}/4 | Lap: ${Math.min(3, p.lap)}/3 | Speed: ${Math.round(p.speed * 3.2)} km/h | Boost: ${Math.round(p.boostCharge * 100)}% | Reflex: ${state.reflexMeanMs.toFixed(2)}ms | ${state.fps} FPS`;

    // Camera chase behind player kart
    const camBack = 11.5;
    const camUp = 5.6;
    const eye = [p.x - Math.sin(p.heading) * camBack, camUp, p.z - Math.cos(p.heading) * camBack];
    const center = [p.x + Math.sin(p.heading) * 7.5, 1.1, p.z + Math.cos(p.heading) * 7.5];
    const mvp = mat4Mul(mat4Perspective((56 * Math.PI) / 180, canvas.width / canvas.height, 0.5, 240), mat4LookAt(eye, center, [0, 1, 0]));

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.50, 0.80, 0.94, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uMVP'), false, mvp);
    const lPos = gl.getAttribLocation(prog, 'aPos');
    const lNorm = gl.getAttribLocation(prog, 'aNorm');
    const lCol = gl.getAttribLocation(prog, 'aCol');
    const stride = 9 * 4;

    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
    gl.enableVertexAttribArray(lPos);
    gl.enableVertexAttribArray(lNorm);
    gl.enableVertexAttribArray(lCol);
    gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(lNorm, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(lCol, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.drawArrays(gl.TRIANGLES, 0, staticVertCount);

    const dynVerts = [];
    for (let i = 0; i < state.karts.length; i++) drawKart(dynVerts, state.karts[i]);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dynVerts), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(lNorm, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribPointer(lCol, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.drawArrays(gl.TRIANGLES, 0, dynVerts.length / 9);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  window.__PASSPORT_RACER__ = {
    setAutopilot: (v) => {
      state.autopilot = Boolean(v);
      btnAutopilot.textContent = `Auto-Drive: ${state.autopilot ? 'ON' : 'OFF'}`;
    },
    cycleAiStyle,
    triggerBoost: () => { state.karts[0].boostTimer = 1.0; },
    resetRace: () => { state.karts = createKarts(); },
    advanceTelemetryTick: sendTelemetryTick,
    playVoice: (clipId) => (voiceBank ? voiceBank.playClip(clipId) : { ok: false }),
    getState: () => ({
      autopilot: state.autopilot,
      aiStyle: (AI_STYLE_PRESETS[state.aiStyleIndex] || AI_STYLE_PRESETS[0]).label,
      reflexMeanMs: Number(state.reflexMeanMs.toFixed(4)),
      strategyUpdates: state.strategyUpdates,
      fps: state.fps,
      room: roomId,
      voice: voiceBank ? voiceBank.getState() : null,
      karts: state.karts.map((k) => ({
        id: k.id,
        lap: k.lap,
        rank: k.rank,
        speed: Number(k.speed.toFixed(2)),
        progress: Number(k.progress.toFixed(4)),
        strategy: k.strategy,
      })),
    }),
  };
})();
