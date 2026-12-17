import { TRACK_DEFS } from "./content";

export type V2 = { x: number; z: number };

export type Theme = {
  fog: string;
  skyTop: string;
  skyHorizon: string;
  glow: string;
  neon: string;
  building: string;
  skyline: "low" | "mid" | "tall";
  signs: string[];
};

export type TrackDef = {
  id: string;
  name: string;
  district: string;
  width: number;
  checkpoints: number;
  points: V2[];
  theme: Theme;
  /** Point-to-point route (sprint / drag) instead of a closed circuit. */
  open?: boolean;
};

export type Track = {
  id: string;
  name: string;
  district: string;
  width: number;
  total: number;
  points: V2[];
  cum: number[];
  seg: number[];
  checkpoints: number[];
  theme: Theme;
  open: boolean;
};

export type Project = {
  s: number;
  lat: number;
  seg: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  x: number;
  z: number;
};

function catmull(pts: V2[], perSeg: number): V2[] {
  const n = pts.length;
  const out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z:
          0.5 *
          (2 * p1.z +
            (-p0.z + p2.z) * t +
            (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
            (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      });
    }
  }
  return out;
}

function relax(pts: V2[]): V2[] {
  const n = pts.length;
  const next: V2[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % n]!;
    const r = pts[(i - 1 + n) % n]!;
    next.push({
      x: p.x * 0.5 + (q.x + r.x) * 0.25,
      z: p.z * 0.5 + (q.z + r.z) * 0.25,
    });
  }
  return next;
}

function catmullOpen(pts: V2[], perSeg: number): V2[] {
  const n = pts.length;
  const out: V2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(n - 1, i + 2)]!;
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z:
          0.5 *
          (2 * p1.z +
            (-p0.z + p2.z) * t +
            (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
            (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      });
    }
  }
  const last = pts[n - 1]!;
  out.push({ x: last.x, z: last.z });
  return out;
}

function relaxOpen(pts: V2[]): V2[] {
  const n = pts.length;
  const next: V2[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    if (i === 0 || i === n - 1) {
      next.push({ x: p.x, z: p.z });
      continue;
    }
    const q = pts[i + 1]!;
    const r = pts[i - 1]!;
    next.push({
      x: p.x * 0.5 + (q.x + r.x) * 0.25,
      z: p.z * 0.5 + (q.z + r.z) * 0.25,
    });
  }
  return next;
}

export function buildTrack(def: TrackDef): Track {
  const open = Boolean(def.open);
  let points = open ? catmullOpen(def.points, 8) : catmull(def.points, 8);
  points = open ? relaxOpen(relaxOpen(points)) : relax(relax(points));
  const n = points.length;
  const seg: number[] = [];
  const cum: number[] = [];
  let total = 0;
  const segCount = open ? n - 1 : n;
  for (let i = 0; i < segCount; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    cum.push(total);
    seg.push(len);
    total += len;
  }
  if (open) cum.push(total);
  const checkpoints: number[] = [];
  if (open) {
    // start gate + evenly spaced gates + finish gate at the very end
    for (let i = 0; i <= def.checkpoints; i++) checkpoints.push((total * i) / def.checkpoints);
  } else {
    for (let i = 0; i < def.checkpoints; i++) checkpoints.push((total * i) / def.checkpoints);
  }
  return {
    id: def.id,
    name: def.name,
    district: def.district,
    width: def.width,
    total,
    points,
    cum,
    seg,
    checkpoints,
    theme: def.theme,
    open,
  };
}

export function wrapDelta(prev: number, next: number, total: number): number {
  let d = next - prev;
  if (d > total / 2) d -= total;
  if (d < -total / 2) d += total;
  return d;
}

export function sample(track: Track, s: number): Project {
  const total = track.total;
  s = track.open ? Math.max(0, Math.min(total, s)) : ((s % total) + total) % total;
  const n = track.points.length;
  const segCount = track.open ? n - 1 : n;
  let lo = 0;
  let hi = segCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.cum[mid]! <= s) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const segLen = track.seg[i] || 1;
  const t = Math.min(1, Math.max(0, (s - track.cum[i]!) / segLen));
  const a = track.points[i]!;
  const b = track.points[(i + 1) % n]!;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  const rx = -tz;
  const rz = tx;
  return {
    s,
    lat: 0,
    seg: i,
    tx,
    tz,
    rx,
    rz,
    x: a.x + dx * t,
    z: a.z + dz * t,
  };
}

/** yaw so forward (-sin yaw, -cos yaw) matches tangent (tx, tz). */
export function yawFromTangent(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

export function getTrack(id: string): Track {
  return TRACKS[id] ?? TRACKS.harbor!;
}

export const TRACKS: Record<string, Track> = Object.fromEntries(
  TRACK_DEFS.map((def) => [def.id, buildTrack(def)]),
);

export function project(track: Track, x: number, z: number, hint: number, span = 8): Project {
  const n = track.points.length;
  const open = track.open;
  const segCount = open ? n - 1 : n;
  const full = span < 0;
  const reach = full ? segCount : span;
  let best = Infinity;
  let bestI = open ? Math.min(segCount - 1, Math.max(0, hint)) : ((hint % n) + n) % n;
  let bestT = 0;
  const start = full ? 0 : -reach;
  const end = full ? segCount - 1 : reach;
  for (let k = start; k <= end; k++) {
    const i = full ? k : open ? Math.min(segCount - 1, Math.max(0, hint + k)) : (hint + k + n * 8) % n;
    const a = track.points[i]!;
    const b = track.points[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) continue;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      bestI = i;
      bestT = t;
    }
  }
  const a = track.points[bestI]!;
  const b = track.points[(bestI + 1) % n]!;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  const rx = -tz;
  const rz = tx;
  const px = a.x + dx * bestT;
  const pz = a.z + dz * bestT;
  const lat = (x - px) * rx + (z - pz) * rz;
  return {
    s: track.cum[bestI]! + bestT * (track.seg[bestI] || 0),
    lat,
    seg: bestI,
    tx,
    tz,
    rx,
    rz,
    x: px,
    z: pz,
  };
}
