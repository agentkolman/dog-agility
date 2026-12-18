import * as THREE from 'three';
import type { Breed, BreedId } from '../sim/breeds.ts';
import { clamp, clamp01, lerp, smooth } from '../sim/math.ts';
import { Bake } from './bake.ts';
import { Tubes, reach, type Ring } from './tubes.ts';

interface Coat {
  main: string; light: string; leg: string; paw: string; belly: string; face: string; blaze: string; ear: string; nose: string; tail: string; tip: string;
  collar: boolean; mane: number; fluff: number; saddle?: string;
  ears: 'prick' | 'tipped' | 'butterfly' | 'bat' | 'drop'; muzzle: number; skull: number; tailLen: number; tailUp: number; scarf: string;
}
const COATS: Record<BreedId, Coat> = {
  border: { main: '#1d1f24', light: '#f4f1ea', leg: '#23252b', paw: '#f4f1ea', belly: '#e9e5dc', face: '#1d1f24', blaze: '#f7f4ee', ear: '#1d1f24', nose: '#0c0c0e', tail: '#1d1f24', tip: '#f4f1ea', collar: true, mane: 1.22, fluff: 1.12, ears: 'tipped', muzzle: 0.5, skull: 1, tailLen: 0.95, tailUp: -0.25, scarf: '#2f7de1' },
  sheltie: { main: '#a8682f', light: '#f6f1e6', leg: '#c08a51', paw: '#f6f1e6', belly: '#f1eadb', face: '#a8682f', blaze: '#f3ebdc', ear: '#8a5122', nose: '#141012', tail: '#8f5626', tip: '#f1eadb', collar: true, mane: 1.5, fluff: 1.25, saddle: '#6b3f1c', ears: 'tipped', muzzle: 0.56, skull: 0.92, tailLen: 0.95, tailUp: -0.3, scarf: '#d8412f' },
  corgi: { main: '#cf7f35', light: '#f7f2e8', leg: '#f1e7d6', paw: '#f7f2e8', belly: '#f3ebdd', face: '#cf7f35', blaze: '#f7f2e8', ear: '#b96b27', nose: '#161214', tail: '#cf7f35', tip: '#f3ebdd', collar: true, mane: 1.18, fluff: 1.12, ears: 'bat', muzzle: 0.48, skull: 1.22, tailLen: 0.16, tailUp: 0.2, scarf: '#1f7d86' },
  papillon: { main: '#f5f1e9', light: '#f5f1e9', leg: '#f3eee4', paw: '#f7f3eb', belly: '#f3eee4', face: '#8a4d24', blaze: '#f7f3eb', ear: '#7a421d', nose: '#171113', tail: '#f0e6d6', tip: '#ffffff', collar: false, mane: 1.2, fluff: 1.12, saddle: '#8a4d24', ears: 'butterfly', muzzle: 0.42, skull: 1.05, tailLen: 0.9, tailUp: 0.9, scarf: '#5a3f8f' },
  golden: { main: '#d19a4c', light: '#e6bf80', leg: '#d9a75e', paw: '#e2b879', belly: '#e9c88e', face: '#d7a457', blaze: '#e0b473', ear: '#b87f36', nose: '#1a1413', tail: '#dba95f', tip: '#ebcb95', collar: false, mane: 1.16, fluff: 1.1, ears: 'drop', muzzle: 0.54, skull: 1.02, tailLen: 0.95, tailUp: -0.05, scarf: '#1c3f7d' },
};

export interface DogPose {
  x: number; y: number; z: number; yaw: number; pitch: number; lean: number; bend: number;
  phase: number; speed: number; tuck: number; airborne: boolean; weaving: boolean; idle: number; headTurn: number;
}

const SEG = 8, R = 10;

export class DogModel {
  group = new THREE.Group();
  private tubes: Tubes;
  private head: THREE.Mesh;
  private shadow: THREE.Mesh;
  private b: Breed;
  private c: Coat;
  private rings: Ring[] = Array.from({ length: R }, () => ({ x: 0, y: 0, z: 0, ry: 0, rz: 0 }));
  private mat: THREE.Material;

  constructor(b: Breed, ghost = false) {
    this.b = b;
    const c = (this.c = COATS[b.id]);
    const body = (r: number, a: number) => {
      const under = Math.cos(a) < -0.55, low = Math.cos(a) < -0.1;
      if (r === 7) return c.scarf;
      if (c.collar && (r === 6 || r === 8) && (r === 8 || low)) return c.light;
      if (r >= 5 && low && c.collar) return c.light;
      if (under) return c.belly;
      if (c.saddle && r >= 1 && r <= 4 && Math.cos(a) > (b.id === 'papillon' ? 0.2 : 0.5)) return c.saddle;
      return r >= 8 ? c.face : c.main;
    };
    const leg = (hind: boolean) => (r: number) => (r >= 3 ? c.paw : r === 0 || (hind && r === 1 && c.saddle) ? c.main : c.leg);
    this.tubes = new Tubes([
      { rings: R, seg: SEG, paint: body },
      { rings: 5, seg: 5, paint: (r) => (r >= 3 ? c.tip : c.tail) },
      { rings: 5, seg: 5, paint: leg(false) }, { rings: 5, seg: 5, paint: leg(false) },
      { rings: 5, seg: 5, paint: leg(true) }, { rings: 5, seg: 5, paint: leg(true) },
    ]);
    this.mat = ghost
      ? new THREE.MeshBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.34, depthWrite: false })
      : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const skin = new THREE.Mesh(this.tubes.geo, this.mat); skin.frustumCulled = false;
    this.head = new THREE.Mesh(this.headGeometry(), ghost ? this.mat : new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.group.add(skin, this.head);
    this.group.rotation.order = 'YZX';
    const s = new THREE.Mesh(new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0d2b20', transparent: true, opacity: ghost ? 0 : 0.42, depthWrite: false }));
    s.visible = !ghost; this.shadow = s;
  }

  addTo(scene: THREE.Object3D) { scene.add(this.group, this.shadow); }
  remove() { this.group.removeFromParent(); this.shadow.removeFromParent(); this.tubes.geo.dispose(); this.head.geometry.dispose(); this.mat.dispose(); }
  set visible(v: boolean) { this.group.visible = v; this.shadow.visible = v; }

  /** Head unit: origin at the top of the neck, looking along +X. */
  private headGeometry() {
    const { b, c } = this, k = new Bake(), h = (0.056 + b.withers * 0.165) * c.skull, m = h * 2 * c.muzzle;
    k.matrix(new THREE.Matrix4());
    const loft = (rings: [number, number, number, number, (a: number) => string][], seg = 7) => {
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
        const p = (r: number, a: number): [number, number, number] => [rings[r][0], rings[r][1] + Math.cos(a) * rings[r][2], Math.sin(a) * rings[r][3]];
        const a0 = (j / seg) * 2 * Math.PI, a1 = ((j + 1) / seg) * 2 * Math.PI, col = rings[i][4]((a0 + a1) / 2);
        k.quad(p(i, a0), p(i, a1), p(i + 1, a1), p(i + 1, a0), col);
      }
    };
    const face = (a: number) => (Math.abs(Math.sin(a / 1)) < 0.42 && Math.cos(a) > 0 ? c.blaze : Math.cos(a) < -0.35 ? c.light : c.face);
    const muz = (a: number) => (Math.cos(a) > 0.75 || Math.cos(a) < 0.35 ? c.blaze : c.light);
    loft([
      [-h * 0.75, 0.02, h * 0.3, h * 0.3, () => c.face], [-h * 0.5, h * 0.06, h * 0.58, h * 0.56, () => c.face], [h * 0.05, h * 0.1, h * 0.62, h * 0.62, face], [h * 0.5, h * 0.02, h * 0.44, h * 0.46, face],
      [h * 0.62, -h * 0.1, h * 0.3, h * 0.3, muz], [h * 0.62 + m * 0.75, -h * 0.17, h * 0.2, h * 0.2, muz], [h * 0.62 + m, -h * 0.16, h * 0.1, h * 0.12, muz],
    ]);
    k.box(h * 0.62 + m * 0.97, -h * 0.06, 0, h * 0.16, h * 0.15, h * 0.2, c.nose, true);
    for (const s of [-1, 1]) {
      k.box(h * 0.5, h * 0.15, s * h * 0.3, h * 0.09, h * 0.12, h * 0.11, '#0d0b0a', true);
      const T = (p: [number, number, number][], col: string) => { k.tri(p[0], p[1], p[2], col).tri(p[0], p[2], p[1], col); };
      const base1: [number, number, number] = [-h * 0.02, h * 0.58, s * h * 0.2], base2: [number, number, number] = [-h * 0.28, h * 0.4, s * h * 0.56];
      if (c.ears === 'drop') {
        k.quad([h * 0.06, h * 0.52, s * h * 0.46], [-h * 0.42, h * 0.46, s * h * 0.5], [-h * 0.36, -h * 0.5, s * h * 0.72], [h * 0.1, -h * 0.42, s * h * 0.72], c.ear);
        k.quad([h * 0.1, -h * 0.42, s * h * 0.72], [-h * 0.36, -h * 0.5, s * h * 0.72], [-h * 0.42, h * 0.46, s * h * 0.5], [h * 0.06, h * 0.52, s * h * 0.46], c.ear);
      } else {
        const tall = { tipped: 0.72, butterfly: 1.15, bat: 1.15, prick: 0.9 }[c.ears], out = { tipped: 0.48, butterfly: 1.25, bat: 0.62, prick: 0.45 }[c.ears];
        const tip: [number, number, number] = [-h * 0.12, h * (0.5 + tall), s * h * out];
        const back: [number, number, number] = [-h * 0.45, h * 0.5, s * h * 0.36];
        T([base1, base2, tip], c.ears === 'bat' ? '#e2b9a2' : c.ear); T([base1, back, tip], c.ear); T([base2, back, tip], c.ear);
        if (c.ears === 'butterfly') T([base2, [-h * 0.3, -h * 0.1, s * h * 1.15], tip], c.ear);
        if (c.ears === 'tipped') T([tip, [h * 0.22, h * 0.9, s * h * 0.5], [-h * 0.2, h * 0.95, s * h * 0.62]], c.ear);
      }
    }
    return k.geometry();
  }

  update(p: DogPose) {
    const { b, c } = this, W = b.withers, S = b.body, D = W - b.leg, run = clamp01(p.speed / 5), ph = p.phase * 2 * Math.PI;
    const g = this.group;
    g.position.set(p.x, p.y, p.z); g.rotation.set(p.lean, -p.yaw, p.pitch);

    // The spine gathers as the hind feet come under and stretches as the front feet reach.
    const gallop = p.airborne ? 0 : run, flex = gallop * Math.cos(ph) * 0.055 * W;
    const stretch = 1 + (p.airborne ? 0.05 : gallop * -Math.cos(ph) * 0.07);
    const bob = p.airborne ? 0 : gallop * 0.03 * W * Math.sin(ph * 2) + (1 - run) * 0.004 * Math.sin(p.idle * 5);
    const half = (D / 2) * c.fluff, wide = (b.width / 2) * c.fluff, low = run * 0.05 * W;
    const headDrop = run * 0.26 + (p.weaving ? 0.12 : 0);
    const mane = c.mane, sh = [[-0.66, 0.84, 0.42, 0.45], [-0.54, 0.84, 0.82, 0.84], [-0.28, 0.83, 0.86, 0.86], [0.02, 0.79, 0.92, 0.95], [0.3, 0.765, 1.04, 1.06], [0.54, 0.79, 1.02 * mane, 0.98 * mane]] as const;
    const neckX = S * 0.6 * stretch, nl = W * 0.36;
    const up = lerp(1.0, 0.42, headDrop / 0.38), fw = lerp(0.55, 1.05, headDrop / 0.38);
    const bendZ = (x: number) => p.bend * ((x * x) / (S * 0.9)) * 0.9;
    const bendSign = (x: number) => (x > 0 ? 1 : -1);
    sh.forEach(([x, y, ry, rz], i) => {
      const r = this.rings[i], X = x * S * stretch;
      r.x = X; r.y = y * W + bob - low + flex * (1 - 4 * x * x) ; r.z = bendZ(X) * (p.weaving ? bendSign(X) * 0.7 + 0.3 : 1); r.ry = half * ry; r.rz = wide * rz;
    });
    const neck: [number, number, number][] = [[0.3, 0.8 * mane, 0.82 * mane], [0.62, 0.66 * Math.max(1, mane * 0.86), 0.68 * Math.max(1, mane * 0.86)], [0.86, 0.6, 0.62], [1.06, 0.52, 0.56]];
    neck.forEach(([t, ry, rz], i) => {
      const r = this.rings[6 + i], X = neckX + nl * fw * t;
      r.x = X; r.y = 0.84 * W + bob - low + nl * up * t; r.z = bendZ(X) * 1.25; r.ry = half * ry * 0.92; r.rz = wide * rz * 0.95;
    });
    this.tubes.set(0, this.rings);
    const top = this.rings[9];
    this.head.position.set(top.x + W * 0.02, top.y + W * 0.03, top.z);
    this.head.rotation.set(0, -p.bend * 0.8 - p.headTurn, -p.pitch * 0.7 - run * 0.06 + Math.cos(ph) * 0.03 * gallop, 'YZX');

    // Tail: streams behind at speed, steers opposite the turn, rises when standing.
    const tl = W * c.tailLen, base = this.rings[0], lift = lerp(c.tailUp + 0.35 + 0.1 * Math.sin(p.idle * 9), -0.12 + (c.tailUp > 0.5 ? 0.5 : 0), run) - p.pitch * 0.4;
    const wag = (1 - run) * 0.35 * Math.sin(p.idle * 11) - p.bend * 0.8;
    this.tubes.set(1, [0, 0.25, 0.5, 0.78, 1].map((t, i) => ({
      x: base.x + 0.02 - Math.cos(lift * (0.5 + t)) * tl * t, y: base.y + half * 0.2 + Math.sin(lift * (0.6 + t)) * tl * t, z: base.z + wag * tl * t * t,
      ry: [0.018, 0.03, 0.036, 0.026, 0.004][i] * (W / 0.45) * c.fluff ** 2, rz: [0.018, 0.026, 0.03, 0.022, 0.004][i] * (W / 0.45) * c.fluff ** 2,
    })));

    // Legs
    const hz = b.strideHz * (0.55 + 0.45 * clamp01(p.speed / b.topSpeed)), duty = lerp(0.5, 0.26, run);
    const legLen = W * 0.8, A = Math.min((p.speed * duty) / hz / 2, legLen * 0.62);
    const thick = (0.02 + b.width * 0.13) * (b.id === 'corgi' ? 1.15 : 1);
    const offs = p.weaving ? [0.5, 0.53, 0, 0.03] : [0.48, 0.6, 0.94, 0.04];
    for (let i = 0; i < 4; i++) {
      const hind = i >= 2, s = i % 2 ? 1 : -1;
      const jr = this.rings[hind ? 1 : 5], jx = jr.x + (hind ? S * 0.04 : -S * 0.04), jy = jr.y - half * 0.28, jz = jr.z + s * wide * 0.62;
      let fx: number, fy: number;
      if (p.airborne) {
        const k = clamp01(p.tuck / (b.leg * 0.35)), rise = clamp(p.pitch * 2.2, -1, 1);
        if (hind) { fx = jx - lerp(0.1, 0.62, smooth((rise + 0.5) / 1.5)) * legLen; fy = lerp(0.02, b.leg * 0.55, k) + (rise < 0 ? -rise * 0.05 * W : 0); }
        else { fx = jx + lerp(0.45, 0.2, smooth((rise + 1) / 2)) * legLen; fy = lerp(0.04, b.leg * 0.72, k * smooth((rise + 1.2) / 1.4)); }
      } else if (p.speed < 0.15) { fx = jx + (hind ? -0.1 * W : 0.02 * W); fy = 0; }
      else {
        const t = (((p.phase - offs[i]) % 1) + 1) % 1, off = hind ? -0.04 * W : 0.1 * W * run;
        if (t < duty) { fx = jx + off + A * (1 - (2 * t) / duty); fy = 0; }
        else { const q = (t - duty) / (1 - duty); fx = jx + off - A * Math.cos(Math.PI * q); fy = Math.sin(Math.PI * q) * lerp(0.1, 0.3, run) * b.leg * 1.4; }
      }
      const foot = thick * 0.95;
      if (hind) {
        const hx = fx - W * 0.1, hy = fy + W * 0.21, a = reach(jx, jy, hx, hy, legLen * 0.42, legLen * 0.44, 1);
        this.tubes.set(2 + i, [
          { x: jx, y: jy, z: jz, ry: thick * 2.7, rz: thick * 1.9 }, { x: a.jx, y: a.jy, z: jz, ry: thick * 1.5, rz: thick * 1.25 },
          { x: a.ex, y: a.ey, z: jz, ry: thick * 0.85, rz: thick * 0.8 }, { x: fx, y: fy + foot, z: jz, ry: foot, rz: foot }, { x: fx + foot * 1.9, y: fy + foot * 0.6, z: jz, ry: foot * 0.6, rz: foot * 0.9 },
        ]);
      } else {
        // Sized to the shoulder, so a short-legged dog's elbow stays under the ribs.
        const fl = Math.min(legLen * 0.9, (0.79 * W - half * 0.28 - foot) * 1.03);
        const a = reach(jx, jy, fx, fy + foot, fl * 0.44, fl * 0.56, -1), mx = (a.jx + a.ex) / 2, my = (a.jy + a.ey) / 2;
        this.tubes.set(2 + i, [
          { x: jx, y: jy, z: jz, ry: thick * 1.9, rz: thick * 1.35 }, { x: a.jx, y: a.jy, z: jz, ry: thick * 1.15, rz: thick * 1.05 },
          { x: mx, y: my, z: jz, ry: thick * 0.9, rz: thick * 0.85 }, { x: a.ex, y: a.ey, z: jz, ry: foot, rz: foot }, { x: a.ex + foot * 1.9, y: a.ey - foot * 0.4, z: jz, ry: foot * 0.6, rz: foot * 0.9 },
        ]);
      }
    }
    this.tubes.commit();
    this.head.visible = true;

    const k = 1 / (1 + p.y * 0.8);
    this.shadow.position.set(p.x, 0.012, p.z); this.shadow.rotation.y = -p.yaw;
    this.shadow.scale.set(S * 2.1 * k, 1, b.width * 2.4 * k);
  }

  /** World position of the eyes, for the dog's-eye camera. */
  eye(out: THREE.Vector3) { this.head.updateWorldMatrix(true, false); return out.set(0.04, 0.06, 0).applyMatrix4(this.head.matrixWorld); }
}
