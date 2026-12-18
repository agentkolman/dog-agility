import * as THREE from 'three';
import { RING } from '../sim/course.ts';
import { rng } from '../sim/math.ts';
import { Bake } from './bake.ts';
import { C } from './palette.ts';

const SHIRTS = ['#c9553f', '#e0b04a', '#dfe3e6', '#5d86b8', '#7a5c9e', '#3f7f86', '#b9c2c9', '#964a56', '#e8dcc5', '#4b5f7d'];
const SKIN = ['#f0c8a4', '#d9a47a', '#a8714b', '#7a4c31', '#e6b68d'];
const HAIR = ['#2a2019', '#5a3b22', '#a5793f', '#8b8b8b', '#171717', '#c9c1b4'];

export function person(b: Bake, x: number, y: number, z: number, yaw: number, r: () => number, seated: boolean, shirt?: string) {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const s = shirt ?? pick(SHIRTS), skin = pick(SKIN), hair = pick(HAIR), leg = r() < 0.5 ? '#26344d' : '#3c3f47';
  b.at(x, y, z, yaw);
  if (seated) {
    b.box(0, 0.62, 0, 0.26, 0.5, 0.42, s);
    b.box(0.22, 0.4, 0, 0.4, 0.16, 0.36, leg);
    b.box(0.02, 1.0, 0, 0.2, 0.24, 0.19, skin);
    b.box(-0.02, 1.1, 0, 0.23, 0.12, 0.22, hair);
  } else {
    b.box(0, 0.42, 0.1, 0.17, 0.84, 0.15, leg); b.box(0, 0.42, -0.1, 0.17, 0.84, 0.15, leg);
    b.box(0, 1.14, 0, 0.24, 0.62, 0.42, s);
    b.box(0, 1.12, 0.26, 0.13, 0.6, 0.1, s); b.box(0, 1.12, -0.26, 0.13, 0.6, 0.1, s);
    b.box(0.02, 1.59, 0, 0.2, 0.25, 0.19, skin);
    b.box(-0.02, 1.71, 0, 0.23, 0.1, 0.22, hair);
  }
}

function banner(text: string, w: number, h: number, bg: string, fg: string) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = Math.round((1024 * h) / w);
  const g = cv.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = C.yellow; g.fillRect(0, cv.height - cv.height * 0.09, cv.width, cv.height * 0.09);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${Math.round(cv.height * 0.62)}px "Barlow Condensed", sans-serif`;
  g.fillText(text, 512, cv.height * 0.49, 960);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}

export function buildArena() {
  const group = new THREE.Group();
  const b = new Bake(), r = rng(11), { hx, hz } = RING;

  // Turf rolls: the seams give a sense of speed for almost no drawing cost.
  const rolls = 18, w = (2 * hx) / rolls;
  for (let i = 0; i < rolls; i++) b.at(0, 0, 0).patch(-hx + (i + 0.5) * w, 0, w, 2 * hz, 0, i % 2 ? C.turfA : C.turfB);
  for (let i = 0; i < 420; i++) {
    const x = (r() * 2 - 1) * (hx - 0.3), z = (r() * 2 - 1) * (hz - 0.3), s = 0.05 + r() * 0.08, a = r() * 6.3;
    b.at(x, 0.004, z, a).tri([-s, 0, s * 0.3], [s, 0, s * 0.3], [0, 0, -s * 0.5], r() < 0.5 ? '#3a8c69' : '#276e4f', false);
  }
  b.at(0, 0, 0);
  const o = 3.2;
  b.patch(0, hz + o / 2, 2 * hx + 2 * o, o, -0.01, C.surround).patch(0, -hz - o / 2, 2 * hx + 2 * o, o, -0.01, C.surround);
  b.patch(hx + o / 2, 0, o, 2 * hz, -0.01, C.surround).patch(-hx - o / 2, 0, o, 2 * hz, -0.01, C.surround);

  // Low ring gating with a white top rail.
  const gate = (x: number, z: number, sx: number, sz: number) => { b.box(x, 0.3, z, sx, 0.6, sz, C.wall); b.box(x, 0.63, z, sx + 0.04, 0.06, sz + 0.04, C.wallTop); };
  gate(0, hz + 0.15, 2 * hx + 0.4, 0.08); gate(0, -hz - 0.15, 2 * hx + 0.4, 0.08);
  gate(hx + 0.15, 0, 0.08, 2 * hz + 0.3); gate(-hx - 0.15, 0, 0.08, 2 * hz + 0.3);

  // Raked stands on all four sides.
  const rows = 5, depth = 1.05, rise = 0.5;
  const side = (yaw: number, dist: number, half: number) => {
    const f = new THREE.Matrix4().makeRotationY(-yaw), p = new THREE.Vector3();
    for (let k = 0; k < rows; k++) {
      b.matrix(f);
      const d = dist + k * depth, y = 0.5 + k * rise;
      b.box(d + depth / 2, y / 2, 0, depth, y, half * 2, k % 2 ? C.stand : C.standDark);
      for (let s = -half + 0.5; s < half - 0.3; s += 0.72) {
        if (r() < 0.3) continue;
        p.set(d + 0.55, y - 0.2, s + (r() - 0.5) * 0.12).applyMatrix4(f);
        person(b, p.x, p.y, p.z, yaw + Math.PI + (r() - 0.5) * 0.3, r, true);
      }
    }
    b.matrix(f);
    const back = dist + rows * depth;
    b.quad([back, 0, half + 6], [back, 0, -half - 6], [back, 11, -half - 6], [back, 11, half + 6], C.hall, false);
    b.quad([back - 0.02, 6.6, half + 6], [back - 0.02, 6.6, -half - 6], [back - 0.02, 6.8, -half - 6], [back - 0.02, 6.8, half + 6], '#24405f', false);
  };
  side(0, hx + o, hz); side(Math.PI, hx + o, hz); side(Math.PI / 2, hz + o, hx); side(-Math.PI / 2, hz + o, hx);

  // Ring crew: the judge stands where every contact is visible, stewards sit by the gate.
  person(b, 4.2, 0, 4.1, 2.6, r, false, '#1d2a44');
  person(b, -17.2, 0, 3.2, 0.2, r, false, '#d8412f');
  person(b, 17.4, 0, -6.2, 3.0, r, false, '#d8412f');
  b.at(hx - 1.1, 0, 11, 0).box(0, 0.72, -2.4, 0.7, 0.05, 1.8, C.white).box(0, 0.35, -2.4, 0.6, 0.7, 1.7, C.wall);
  person(b, hx - 0.5, 0.1, 8.2, Math.PI, r, true, '#e8dcc5'); person(b, hx - 0.5, 0.1, 9.0, Math.PI, r, true, '#5d86b8');
  group.add(b.mesh());

  const put = (text: string, w2: number, h2: number, x: number, y: number, z: number, ry: number, bg = C.wall as string, fg = C.white as string) => {
    const m = banner(text, w2, h2, bg, fg); m.position.set(x, y, z); m.rotation.y = ry; group.add(m);
  };
  const back = rows * depth + o - 0.1;
  put('FAST & CLEAN', 15, 2.6, 0, 5.2, -hz - back, 0, C.ink);
  put('MASTER STANDARD FINAL', 15, 2.0, 0, 5.2, hz + back, Math.PI, C.ink);
  put('FAST & CLEAN', 11, 2.0, hx + back, 5.2, 0, -Math.PI / 2, C.ink);
  put('MASTER STANDARD FINAL', 13, 1.8, -hx - back, 5.2, 0, Math.PI / 2, C.ink);
  return group;
}
