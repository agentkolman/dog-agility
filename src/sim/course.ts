import { FT, IN, offsetPose, rad, toLocal, toWorld, wrap, type Pose } from './math.ts';
import type { HeightClass } from './breeds.ts';

export type ObType =
  | 'bar' | 'double' | 'triple' | 'panel' | 'broad' | 'tire'
  | 'tunnel' | 'weave' | 'aframe' | 'dogwalk' | 'seesaw';

export interface ObDef {
  n: number;
  type: ObType;
  /** Jumps: centre of the jump. Everything else: the entry end. Heading is the judged direction. */
  x: number; z: number; deg: number;
  /** Tunnels only. Signed total bend; positive turns right. */
  bend?: number;
  length?: number;
  winged?: boolean;
}

/** 100 x 120 ft ring, the size the regulations call ideal. */
export const RING = { hx: 60 * FT, hz: 50 * FT };

export const SPEC = {
  barLength: 5 * FT,
  barRadius: (1 + 5 / 16) * IN / 2,
  wingWidth: 24 * IN,
  contact: 42 * IN,
  aPanel: 9 * FT,
  aWidth: 42 * IN,
  plankWidth: 12 * IN,
  dwSection: 12 * FT,
  dwHeight: 48 * IN,
  seesawLength: 12 * FT,
  seesawPivot: 24 * IN,
  poles: 12,
  poleGap: 24 * IN,
  poleHeight: 40 * IN,
  tunnelRadius: 12.5 * IN,
  tireInner: 12 * IN,
  tireWall: 4 * IN,
} as const;

export const COURSE: ObDef[] = [
  { n: 1, type: 'bar', x: -11.5, z: -12.5, deg: 0, winged: true },
  { n: 2, type: 'bar', x: -5.5, z: -12.5, deg: 0, winged: true },
  { n: 3, type: 'triple', x: 1.3, z: -12.4, deg: 0, winged: true },
  { n: 4, type: 'tunnel', x: 7.7, z: -12.3, deg: 0, bend: 180, length: 20 * FT },
  { n: 5, type: 'bar', x: 1.8, z: -8.0, deg: 178, winged: true },
  { n: 6, type: 'dogwalk', x: -3.9, z: -7.8, deg: 172 },
  { n: 7, type: 'bar', x: -14.2, z: -0.4, deg: 60 },
  { n: 8, type: 'bar', x: -8.6, z: 1.3, deg: 0, winged: true },
  { n: 9, type: 'seesaw', x: -3.0, z: 1.1, deg: 0 },
  { n: 10, type: 'panel', x: 6.4, z: 0.4, deg: -8, winged: true },
  { n: 11, type: 'tire', x: 12.1, z: -0.4, deg: 14 },
  { n: 12, type: 'bar', x: 15.2, z: 4.6, deg: 88 },
  { n: 13, type: 'aframe', x: 11.3, z: 8.7, deg: 184 },
  { n: 14, type: 'double', x: 0.5, z: 7.2, deg: 186, winged: true },
  { n: 15, type: 'weave', x: -5.4, z: 6.4, deg: 180 },
  { n: 16, type: 'bar', x: -14.6, z: 10.0, deg: 75 },
  { n: 17, type: 'bar', x: -9.9, z: 12.6, deg: 0, winged: true },
  { n: 18, type: 'tunnel', x: -4.2, z: 12.8, deg: 0, bend: 0, length: 13 * FT },
  { n: 19, type: 'broad', x: 6.5, z: 12.6, deg: 0 },
  { n: 20, type: 'bar', x: 13.3, z: 12.4, deg: 0, winged: true },
];

export const START: Pose = { x: COURSE[0].x - 4.6, z: COURSE[0].z, yaw: 0 };

export const LABEL: Record<ObType, string> = {
  bar: 'Single bar', double: 'Double bar', triple: 'Triple bar', panel: 'Panel jump',
  broad: 'Broad jump', tire: 'Tire jump', tunnel: 'Tunnel', weave: 'Weave poles',
  aframe: 'A-frame', dogwalk: 'Dog walk', seesaw: 'Seesaw',
};

/** What the handler shouts. Real agility verbals are short. */
export const CUE: Record<ObType, string> = {
  bar: 'Hup!', double: 'Big hup!', triple: 'Big hup!', panel: 'Hup!', broad: 'Over!', tire: 'Tire!',
  tunnel: 'Tunnel!', weave: 'Weave!', aframe: 'Climb!', dogwalk: 'Walk it!', seesaw: 'Teeter!',
};

export const isJump = (t: ObType) =>
  t === 'bar' || t === 'double' || t === 'triple' || t === 'panel' || t === 'broad' || t === 'tire';
export const isContact = (t: ObType) => t === 'aframe' || t === 'dogwalk' || t === 'seesaw';

export const defPose = (o: ObDef): Pose => ({ x: o.x, z: o.z, yaw: rad(o.deg) });

// ---------------------------------------------------------------- jumps

/** Something a paw has to clear: at `dx` along the jump, with its top at `top`. */
export interface JumpEl { dx: number; top: number; kind: 'bar' | 'panel' | 'plank' | 'tire' }

/** Equipment for a height class, exactly as chapter 3 of the regulations sets it. */
export function jumpElements(t: ObType, h: HeightClass): JumpEl[] {
  const H = h * IN;
  switch (t) {
    case 'bar': return [{ dx: 0, top: H, kind: 'bar' }];
    case 'panel': return [{ dx: 0, top: H, kind: 'panel' }];
    case 'double': {
      const gap = H / 2;
      return [{ dx: -gap / 2, top: H, kind: 'bar' }, { dx: gap / 2, top: H, kind: 'bar' }];
    }
    case 'triple': {
      const gap = H / 2;
      return [
        { dx: -gap, top: H * 0.5, kind: 'bar' },
        { dx: 0, top: H * 0.75, kind: 'bar' },
        { dx: gap, top: H, kind: 'bar' },
      ];
    }
    case 'broad': {
      const n = h <= 8 ? 2 : h <= 16 ? 3 : 4;
      const len = 2 * H, depth = 8 * IN;
      const els: JumpEl[] = [];
      for (let i = 0; i < n; i++) {
        const front = -len / 2 + (i * (len - depth)) / (n - 1);
        els.push({ dx: front + depth / 2, top: (4 + i * 1.25) * IN, kind: 'plank' });
      }
      return els;
    }
    case 'tire': return [{ dx: 0, top: (h - 4) * IN, kind: 'tire' }];
    default: return [];
  }
}

// ---------------------------------------------------------------- things the dog runs along

export interface RailPoint { x: number; z: number; y: number; yaw: number; slope: number }

export const aFrameAngle = (h: HeightClass) => Math.asin(((h <= 8 ? 60 : 66) * IN) / SPEC.aPanel);
export const dwAngle = Math.asin(SPEC.dwHeight / SPEC.dwSection);
export const seesawRest = Math.asin(SPEC.seesawPivot / (SPEC.seesawLength / 2));

export function railLength(o: ObDef): number {
  switch (o.type) {
    case 'aframe': return 2 * SPEC.aPanel;
    case 'dogwalk': return 3 * SPEC.dwSection;
    case 'seesaw': return SPEC.seesawLength;
    case 'tunnel': return o.length!;
    case 'weave': return (SPEC.poles - 1) * SPEC.poleGap;
    default: return 0;
  }
}

/** Surface point `s` metres from the judged entry. `tilt` is the seesaw's current angle. */
export function railPoint(o: ObDef, s: number, h: HeightClass, tilt = -seesawRest): RailPoint {
  const p = defPose(o);
  if (o.type === 'aframe') {
    const a = aFrameAngle(h), L = SPEC.aPanel, up = s <= L;
    const run = s * Math.cos(a), y = (up ? s : 2 * L - s) * Math.sin(a);
    return { ...toWorld(p, run, 0), y, yaw: p.yaw, slope: up ? a : -a };
  }
  if (o.type === 'dogwalk') {
    const L = SPEC.dwSection, c = Math.cos(dwAngle);
    if (s <= L) return { ...toWorld(p, s * c, 0), y: s * Math.sin(dwAngle), yaw: p.yaw, slope: dwAngle };
    if (s <= 2 * L) return { ...toWorld(p, L * c + s - L, 0), y: SPEC.dwHeight, yaw: p.yaw, slope: 0 };
    return { ...toWorld(p, L * c + L + (s - 2 * L) * c, 0), y: (3 * L - s) * Math.sin(dwAngle), yaw: p.yaw, slope: -dwAngle };
  }
  if (o.type === 'seesaw') {
    const half = SPEC.seesawLength / 2, r = s - half;
    const pivot = half * Math.cos(seesawRest);
    return { ...toWorld(p, pivot + r * Math.cos(tilt), 0), y: SPEC.seesawPivot - r * Math.sin(tilt), yaw: p.yaw, slope: -tilt };
  }
  if (o.type === 'tunnel' && o.bend) {
    const k = rad(o.bend) / o.length!, R = 1 / k, a = s * k;
    return { ...toWorld(p, R * Math.sin(a), R * (1 - Math.cos(a))), y: 0, yaw: p.yaw + a, slope: 0 };
  }
  return { ...toWorld(p, s, 0), y: 0, yaw: p.yaw, slope: 0 };
}

export const exitPose = (o: ObDef, h: HeightClass): Pose => {
  if (isJump(o.type)) return defPose(o);
  const r = railPoint(o, railLength(o), h, seesawRest);
  return { x: r.x, z: r.z, yaw: r.yaw };
};

/** Middle of the equipment, for labels, cones and the handler. */
export function centre(o: ObDef, h: HeightClass = 20) {
  if (isJump(o.type)) return { x: o.x, z: o.z, yaw: rad(o.deg) };
  const r = railPoint(o, railLength(o) / 2, h, 0);
  return { x: r.x, z: r.z, yaw: r.yaw };
}

/** Where the dog should arrive, and facing which way. The weave entry is right of pole 1. */
export function entryPose(o: ObDef): Pose {
  const p = defPose(o);
  return o.type === 'weave' ? offsetPose(p, -0.25, 0.3, -0.3) : p;
}

// ---------------------------------------------------------------- the ideal running line

export interface PathPoint { x: number; z: number; yaw: number; s: number; k: number; next: number; rail: boolean }

function bezier(a: Pose, b: Pose, step: number): Pose[] {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const turn = Math.abs(wrap(b.yaw - a.yaw));
  const h = d * (0.36 + 0.16 * Math.min(1, turn / Math.PI));
  const p1 = toWorld(a, h, 0), p2 = toWorld(b, -h, 0);
  const n = Math.max(4, Math.ceil((d * 1.3) / step));
  const out: Pose[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x;
    const z = u * u * u * a.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * b.z;
    const dx = 3 * u * u * (p1.x - a.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (b.x - p2.x);
    const dz = 3 * u * u * (p1.z - a.z) + 6 * u * t * (p2.z - p1.z) + 3 * t * t * (b.z - p2.z);
    out.push({ x, z, yaw: Math.atan2(dz, dx) });
  }
  return out;
}

/** Straight stretch kept before and after each jump so the dog takes off and lands square. */
const JUMP_STRAIGHT = 1.35;

export function buildPath(h: HeightClass, defs = COURSE, start = START): PathPoint[] {
  const raw: { p: Pose; next: number; rail: boolean }[] = [];
  let at = start;
  defs.forEach((o, i) => {
    const jump = isJump(o.type);
    const into = jump ? offsetPose(defPose(o), -JUMP_STRAIGHT) : entryPose(o);
    for (const p of bezier(at, into, 0.15)) raw.push({ p, next: i, rail: false });
    if (jump) {
      for (let a = -JUMP_STRAIGHT; a < JUMP_STRAIGHT; a += 0.15)
        raw.push({ p: offsetPose(defPose(o), a), next: a < 0 ? i : i + 1, rail: false });
      at = offsetPose(defPose(o), JUMP_STRAIGHT);
    } else {
      const L = railLength(o);
      for (let s = 0; s < L; s += 0.15) {
        const r = railPoint(o, s, h, 0);
        raw.push({ p: { x: r.x, z: r.z, yaw: r.yaw }, next: i, rail: true });
      }
      at = exitPose(o, h);
    }
  });
  for (let a = 0; a <= 2.4; a += 0.2) raw.push({ p: offsetPose(at, a), next: defs.length, rail: false });
  let s = 0;
  return raw.map((r, i) => {
    const prev = raw[i - 1];
    const ds = prev ? Math.hypot(r.p.x - prev.p.x, r.p.z - prev.p.z) : 0;
    s += ds;
    const a = raw[Math.max(0, i - 3)], b = raw[Math.min(raw.length - 1, i + 3)];
    const span = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) || 1;
    return { x: r.p.x, z: r.p.z, yaw: r.p.yaw, s, k: wrap(b.p.yaw - a.p.yaw) / span, next: r.next, rail: r.rail };
  });
}

/** Judged distance runs from the plane of the first obstacle to the plane of the last. */
export function courseLength(path: PathPoint[], defs = COURSE) {
  const first = path.find((p) => p.next === 1)!.s;
  const last = path.find((p) => p.next === defs.length)!.s;
  return last - first;
}

/** Path distance between leaving one obstacle and reaching the next. */
export function gaps(defs = COURSE, h: HeightClass = 20) {
  const path = buildPath(h, defs);
  return defs.slice(1).map((o, i) => {
    const prev = defs[i];
    const out = isJump(prev.type)
      ? path.find((p) => p.next === i + 1)!.s
      : path.filter((p) => p.next === i && p.rail).at(-1)!.s;
    const rail = !isJump(o.type);
    const into = rail ? path.find((p) => p.next === i + 1 && p.rail)!.s : path.find((p) => p.next === i + 2)!.s;
    return { from: prev.n, to: o.n, type: o.type, metres: into - out };
  });
}

// ---------------------------------------------------------------- solid shapes for running into

export type Solid =
  | { kind: 'circle'; x: number; z: number; r: number; ob: number }
  | { kind: 'box'; pose: Pose; hl: number; hw: number; ob: number; barsOf?: number };

export function buildSolids(h: HeightClass, defs = COURSE): Solid[] {
  const out: Solid[] = [];
  defs.forEach((o, ob) => {
    const p = defPose(o);
    const box = (along: number, side: number, hl: number, hw: number, barsOf?: number) =>
      out.push({ kind: 'box', pose: offsetPose(p, along, side), hl, hw, ob, barsOf });
    if (isJump(o.type)) {
      const els = jumpElements(o.type, h);
      const hb = SPEC.barLength / 2;
      const a = els[0].dx, b = els.at(-1)!.dx;
      if (o.type !== 'broad') {
        box((a + b) / 2, 0, (b - a) / 2 + 0.03, hb, ob);
        const outer = o.winged ? hb + SPEC.wingWidth : hb + 0.08;
        for (const s of [-1, 1]) box((a + b) / 2, (s * (hb + outer)) / 2, (b - a) / 2 + 0.04, (outer - hb) / 2);
      }
    } else if (o.type === 'aframe') {
      const L = Math.cos(aFrameAngle(h)) * SPEC.aPanel;
      box(L, 0, L, SPEC.aWidth / 2);
    } else if (o.type === 'dogwalk') {
      const L = SPEC.dwSection * Math.cos(dwAngle), low = L * 0.62;
      box(low / 2, 0, low / 2, SPEC.plankWidth / 2);
      box(2 * L + SPEC.dwSection - low / 2, 0, low / 2, SPEC.plankWidth / 2);
      box(L, 0, 0.05, SPEC.plankWidth / 2 + 0.05);
      box(L + SPEC.dwSection, 0, 0.05, SPEC.plankWidth / 2 + 0.05);
    } else if (o.type === 'seesaw') {
      const L = SPEC.seesawLength * Math.cos(seesawRest);
      box(L / 2, 0, L / 2, SPEC.plankWidth / 2);
    } else {
      const L = railLength(o), step = o.type === 'weave' ? SPEC.poleGap : 0.3;
      // The mouths stay open; only the tube and the poles are solid.
      const inset = o.type === 'weave' ? 0 : 0.45;
      for (let s = inset; s <= L - inset + 0.01; s += step) {
        const r = railPoint(o, Math.min(s, L), h);
        out.push({ kind: 'circle', x: r.x, z: r.z, r: o.type === 'weave' ? 0.03 : SPEC.tunnelRadius + 0.03, ob });
      }
    }
  });
  return out;
}

export { toLocal };
