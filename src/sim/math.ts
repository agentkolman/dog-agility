// Conventions: metres, kilograms, seconds. World is Y-up; the ring lies in X/Z.
// yaw 0 faces +X and grows clockwise seen from above, so "right" = (-sin, cos).
export const G = 9.81;
export const IN = 0.0254;
export const FT = 0.3048;
export const YD = 0.9144;
export const LB = 0.45359237;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
export const rad = (d: number) => (d * Math.PI) / 180;
export const wrap = (a: number) => {
  let r = (a + Math.PI) % (2 * Math.PI);
  if (r < 0) r += 2 * Math.PI;
  return r - Math.PI;
};
export const approach = (v: number, target: number, maxStep: number) =>
  v < target ? Math.min(target, v + maxStep) : Math.max(target, v - maxStep);

export interface Pose { x: number; z: number; yaw: number }

/** Express a world point in a pose's frame: `along` forward, `side` to the right. */
export function toLocal(p: Pose, x: number, z: number) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z;
  return { along: dx * c + dz * s, side: -dx * s + dz * c };
}
export function toWorld(p: Pose, along: number, side: number) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return { x: p.x + along * c - side * s, z: p.z + along * s + side * c };
}
export const offsetPose = (p: Pose, along: number, side = 0, dyaw = 0): Pose => {
  const w = toWorld(p, along, side);
  return { x: w.x, z: w.z, yaw: p.yaw + dyaw };
};

/** Small seeded generator so the simulated field is repeatable. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
