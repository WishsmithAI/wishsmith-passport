// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Layer 1: Deterministic 60 Hz Kart Racing Reflex Kernel (< 1 ms, zero LLM blocking)
 * Parametric Catmull-Rom closed circuit + PD spline steering + drift charge + boost + wall avoidance.
 */

const WAYPOINTS = [
  [0, -45],
  [28, -45],
  [54, -36],
  [66, -12],
  [60, 18],
  [36, 32],
  [12, 22],
  [-8, 36],
  [-36, 44],
  [-60, 28],
  [-64, 0],
  [-48, -22],
  [-54, -44],
  [-32, -52],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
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

export function createCircuit({ samples = 240, trackHalfWidth = 6.5 } = {}) {
  const n = WAYPOINTS.length;
  const pts = new Float64Array(samples * 2);
  const tangents = new Float64Array(samples * 2);
  const curvatures = new Float64Array(samples);
  let totalLength = 0;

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
    if (i > 0) {
      totalLength += Math.hypot(pts[i * 2] - pts[(i - 1) * 2], pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]);
    }
  }
  totalLength += Math.hypot(pts[0] - pts[(samples - 1) * 2], pts[1] - pts[(samples - 1) * 2 + 1]);

  for (let i = 0; i < samples; i++) {
    const prev = (i - 2 + samples) % samples;
    const next = (i + 2) % samples;
    const cross = tangents[prev * 2] * tangents[next * 2 + 1] - tangents[prev * 2 + 1] * tangents[next * 2];
    curvatures[i] = cross;
  }

  return {
    samples,
    trackHalfWidth,
    totalLength,
    pts,
    tangents,
    curvatures,
    boostPads: [0.06, 0.31, 0.58, 0.84],
  };
}

export function sampleTrack(circuit, u, out = null) {
  const s = circuit.samples;
  const wrapped = wrapU(u);
  const f = wrapped * s;
  const i0 = Math.floor(f) % s;
  const i1 = (i0 + 1) % s;
  const frac = f - Math.floor(f);

  const px = circuit.pts[i0 * 2] * (1 - frac) + circuit.pts[i1 * 2] * frac;
  const pz = circuit.pts[i0 * 2 + 1] * (1 - frac) + circuit.pts[i1 * 2 + 1] * frac;
  let tx = circuit.tangents[i0 * 2] * (1 - frac) + circuit.tangents[i1 * 2] * frac;
  let tz = circuit.tangents[i0 * 2 + 1] * (1 - frac) + circuit.tangents[i1 * 2 + 1] * frac;
  const tLen = Math.hypot(tx, tz) || 1;
  tx /= tLen;
  tz /= tLen;
  const rx = -tz;
  const rz = tx;
  const curvature = circuit.curvatures[i0] * (1 - frac) + circuit.curvatures[i1] * frac;

  if (out) {
    out.x = px;
    out.z = pz;
    out.tx = tx;
    out.tz = tz;
    out.rx = rx;
    out.rz = rz;
    out.curvature = curvature;
    return out;
  }
  return { x: px, z: pz, tx, tz, rx, rz, curvature };
}

export function findNearestU(circuit, x, z, hintU = 0) {
  const s = circuit.samples;
  const centerIdx = Math.floor(wrapU(hintU) * s);
  let bestIdx = centerIdx;
  let bestDistSq = Infinity;
  const window = 24;
  for (let offset = -window; offset <= window; offset++) {
    const idx = (centerIdx + offset + s) % s;
    const dx = x - circuit.pts[idx * 2];
    const dz = z - circuit.pts[idx * 2 + 1];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = idx;
    }
  }
  return bestIdx / s;
}

const _sampleScratch = { x: 0, z: 0, tx: 0, tz: 0, rx: 0, rz: 0, curvature: 0 };
const _lookScratch = { x: 0, z: 0, tx: 0, tz: 0, rx: 0, rz: 0, curvature: 0 };

export function stepKartReflex(kart, circuit, strategy = {}, dt = 1 / 60, rivals = null) {
  const curU = findNearestU(circuit, kart.x, kart.z, kart.progress);
  let deltaU = curU - kart.progress;
  if (deltaU < -0.5) {
    deltaU += 1;
    kart.lap += 1;
  } else if (deltaU > 0.5) {
    deltaU -= 1;
    kart.lap = Math.max(1, kart.lap - 1);
  }
  kart.progress = curU;
  kart.totalProgress = (kart.lap - 1) + curU;

  const lookAheadU = wrapU(curU + 0.032);
  const aheadCurveSample = sampleTrack(circuit, wrapU(curU + 0.05), _sampleScratch);
  const nextCurve = aheadCurveSample.curvature;

  // Lateral line offset controlled by async Layer 3 tactical brain
  let lateralOffset = kart.baseLane || 0;
  const line = strategy.line || 'center';
  if (line === 'apex_hug') {
    lateralOffset = nextCurve > 0.05 ? -3.0 : nextCurve < -0.05 ? 3.0 : 0;
  } else if (line === 'inside') {
    lateralOffset = nextCurve >= 0 ? -2.4 : 2.4;
  } else if (line === 'outside') {
    lateralOffset = nextCurve >= 0 ? 2.6 : -2.6;
  }

  // Dynamic overtake avoidance if another kart is right in front
  if (Array.isArray(rivals)) {
    for (let i = 0; i < rivals.length; i++) {
      const other = rivals[i];
      if (!other || other.id === kart.id) continue;
      const dx = other.x - kart.x;
      const dz = other.z - kart.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 20) {
        const curSample = sampleTrack(circuit, curU, _sampleScratch);
        const sideDot = dx * curSample.rx + dz * curSample.rz;
        lateralOffset += sideDot >= 0 ? -2.2 : 2.2;
        break;
      }
    }
  }

  const maxLat = circuit.trackHalfWidth - 1.5;
  if (lateralOffset > maxLat) lateralOffset = maxLat;
  if (lateralOffset < -maxLat) lateralOffset = -maxLat;

  const look = sampleTrack(circuit, lookAheadU, _lookScratch);
  const targetX = look.x + look.rx * lateralOffset;
  const targetZ = look.z + look.rz * lateralOffset;
  const desiredHeading = Math.atan2(targetX - kart.x, targetZ - kart.z);
  const headingErr = shortestAngleDiff(desiredHeading, kart.heading);

  const aggression = Math.max(0.2, Math.min(1.0, Number(strategy.aggression ?? 0.72)));
  const driftStyle = strategy.drift_style || 'smooth';
  const curveMag = Math.abs(nextCurve);
  const driftThresh = driftStyle === 'early' ? 0.14 : driftStyle === 'tight' ? 0.18 : 0.24;

  kart.drifting = curveMag > driftThresh || Math.abs(headingErr) > 0.35;
  const turnRate = (kart.drifting ? 4.4 : 3.2) * (0.9 + aggression * 0.2);
  let steer = headingErr * turnRate;
  if (steer > 3.6) steer = 3.6;
  if (steer < -3.6) steer = -3.6;
  kart.heading += steer * dt;

  // Boost logic
  if (strategy.boost_now && kart.boostCharge >= 0.35 && kart.boostTimer <= 0) {
    kart.boostTimer = 0.85;
    kart.boostCharge = Math.max(0, kart.boostCharge - 0.35);
  }
  // Track boost pads
  for (let i = 0; i < circuit.boostPads.length; i++) {
    if (Math.abs(curU - circuit.boostPads[i]) < 0.012) {
      kart.boostTimer = Math.max(kart.boostTimer, 0.75);
    }
  }

  if (kart.drifting) {
    kart.boostCharge = Math.min(1.0, kart.boostCharge + dt * 0.28);
  } else {
    kart.boostCharge = Math.min(1.0, kart.boostCharge + dt * 0.06);
  }
  if (kart.boostTimer > 0) {
    kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  }

  const baseMaxSpeed = (kart.baseSpeed || 27.5) * (0.92 + aggression * 0.14);
  const cornerSlowdown = Math.max(0.74, 1 - curveMag * 0.45);
  const targetSpeed = baseMaxSpeed * cornerSlowdown + (kart.boostTimer > 0 ? 11.5 : 0);
  kart.speed += (targetSpeed - kart.speed) * Math.min(1, dt * 4.5);

  kart.x += Math.sin(kart.heading) * kart.speed * dt;
  kart.z += Math.cos(kart.heading) * kart.speed * dt;

  // Hard deterministic wall-avoidance clamp inside track boundaries
  const trackPt = sampleTrack(circuit, curU, _sampleScratch);
  const dx = kart.x - trackPt.x;
  const dz = kart.z - trackPt.z;
  const lat = dx * trackPt.rx + dz * trackPt.rz;
  const wallLimit = circuit.trackHalfWidth - 1.05;
  if (Math.abs(lat) > wallLimit) {
    const clampedLat = Math.sign(lat) * wallLimit;
    const corr = clampedLat - lat;
    kart.x += trackPt.rx * corr;
    kart.z += trackPt.rz * corr;
    kart.speed *= 0.94;
  }

  kart.nextCurve = nextCurve;
  return kart;
}

export function createRaceState() {
  const circuit = createCircuit();
  const s0 = sampleTrack(circuit, 0);
  const startHeading = Math.atan2(s0.tx, s0.tz);

  const specs = [
    { id: 'player', name: 'Player', isPlayer: true, lane: -2.2, backU: 0.992, color: [0.92, 0.24, 0.24], baseSpeed: 28.5 },
    { id: 'ai_1', name: 'Passport Cyan', isPlayer: false, lane: 2.2, backU: 0.988, color: [0.14, 0.80, 0.94], baseSpeed: 27.8 },
    { id: 'ai_2', name: 'Passport Gold', isPlayer: false, lane: -2.2, backU: 0.984, color: [0.98, 0.76, 0.20], baseSpeed: 27.5 },
    { id: 'ai_3', name: 'Passport Berry', isPlayer: false, lane: 2.2, backU: 0.980, color: [0.86, 0.34, 0.88], baseSpeed: 27.2 },
  ];

  const karts = specs.map((sp) => {
    const pt = sampleTrack(circuit, sp.backU);
    return {
      id: sp.id,
      name: sp.name,
      isPlayer: sp.isPlayer,
      color: sp.color,
      baseLane: sp.lane,
      baseSpeed: sp.baseSpeed,
      x: pt.x + pt.rx * sp.lane,
      y: 0,
      z: pt.z + pt.rz * sp.lane,
      heading: startHeading,
      speed: 0,
      lap: 1,
      progress: sp.backU,
      totalProgress: sp.backU - 1,
      boostCharge: 0.65,
      boostTimer: 0,
      drifting: false,
      rank: 1,
      gapM: 0,
      nextCurve: pt.curvature,
      strategy: {
        line: 'center',
        aggression: 0.7,
        drift_style: 'smooth',
        boost_now: false,
        banter: 'Ready on grid!',
      },
    };
  });

  return { circuit, karts };
}
