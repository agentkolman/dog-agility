import * as THREE from 'three';
import { COURSE, SPEC, aFrameAngle, defPose, dwAngle, isJump, railLength, railPoint, seesawRest, centre, type ObDef } from '../sim/course.ts';
import type { HeightClass } from '../sim/breeds.ts';
import { toWorld } from '../sim/math.ts';
import type { World } from '../sim/world.ts';
import { Bake } from './bake.ts';
import { C } from './palette.ts';

const WING = [C.blue, C.purple, C.red, '#1f7d86'];

/** A striped bar or panel centred on the origin, lying along Z. */
function barGeometry(kind: 'bar' | 'panel' | 'plank', hue: string) {
  const b = new Bake(), L = SPEC.barLength, n = kind === 'plank' ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const z = -L / 2 + ((i + 0.5) * L) / n, col = i % 2 ? hue : C.white;
    if (kind === 'bar') b.tube([0, 0, z - L / n / 2], [0, 0, z + L / n / 2], SPEC.barRadius * 1.15, SPEC.barRadius * 1.15, 6, col);
    else if (kind === 'panel') b.box(0, 0, z, 0.03, 0.095, L / n, col, true);
    else b.box(0, 0, z, 0.2, 0.045, L / n, i % 2 ? C.yellow : C.white, true);
  }
  return b.geometry();
}

function staticJump(b: Bake, o: ObDef, h: HeightClass, els: { dx: number; top: number; kind: string }[], hue: string) {
  const p = defPose(o), hb = SPEC.barLength / 2, H = h * 0.0254;
  b.at(p.x, 0, p.z, p.yaw);
  if (o.type === 'broad') {
    for (const e of els) { b.patch(e.dx, 0, 0.26, 2 * hb + 0.1, 0.006, C.turfShadow); for (const s of [-1, 1]) b.box(e.dx, (e.top - 0.04) / 2, s * (hb - 0.12), 0.16, e.top - 0.04, 0.04, C.steel); }
    for (const x of [els[0].dx - 0.12, els.at(-1)!.dx + 0.12]) for (const s of [-1, 1]) {
      b.tube([x, 0, s * (hb + 0.06)], [x, 0.91, s * (hb + 0.06)], 0.02, 0.02, 5, C.white);
      b.tube([x, 0.6, s * (hb + 0.06)], [x, 0.91, s * (hb + 0.06)], 0.024, 0.024, 5, C.red);
    }
    return;
  }
  const a = els[0].dx, z = els.at(-1)!.dx;
  b.patch((a + z) / 2, 0, z - a + 0.1, 2 * hb, 0.006, C.turfShadow);
  if (o.type === 'tire') {
    const top = els[0].top + 2 * SPEC.tireInner + 0.32, w = 0.72;
    for (const s of [-1, 1]) { b.box(0, top / 2, s * w, 0.06, top, 0.06, C.blue); b.box(0, 0.03, s * w, 0.9, 0.06, 0.08, C.blueDark); }
    b.box(0, top, 0, 0.06, 0.06, 2 * w + 0.06, C.blue);
    return;
  }
  for (const e of els) for (const s of [-1, 1]) {
    b.box(e.dx, 0.43, s * (hb + 0.03), 0.05, 0.86, 0.05, C.white);
    b.box(e.dx, e.top - 2 * SPEC.barRadius - 0.012, s * (hb - 0.02), 0.045, 0.02, 0.05, C.steel);
  }
  for (const s of [-1, 1]) {
    b.box((a + z) / 2, 0.025, s * (hb + 0.03), z - a + 0.5, 0.05, 0.07, C.white);
    if (!o.winged) continue;
    const x = o.type === 'triple' ? z : (a + z) / 2, z0 = s * (hb + 0.08), z1 = s * (hb + SPEC.wingWidth);
    b.patch(x, (z0 + z1) / 2, 0.14, SPEC.wingWidth, 0.006, C.turfShadow);
    // Slatted wing, stepping down away from the bar.
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4, hgt = 0.98 - t * 0.34;
      b.box(x, hgt / 2 + 0.04, z0 + (z1 - z0) * t, 0.035, hgt, 0.09, i % 2 ? C.white : hue);
    }
    b.box(x, 0.18, (z0 + z1) / 2, 0.045, 0.05, SPEC.wingWidth, hue); b.box(x, 0.52, (z0 + z1) / 2, 0.045, 0.05, SPEC.wingWidth, hue);
  }
  if (o.type === 'panel') for (let y = 0.1; y < H - 0.12; y += 0.1) b.box(0, y - 0.04, 0, 0.026, 0.094, 2 * hb, Math.round(y * 10) % 2 ? C.white : C.blue);
  else if (o.type === 'bar' && h > 8) b.box(0, Math.max(0.08, H * 0.42), 0, 0.03, 0.03, 2 * hb, hue);
  else if (o.type === 'double') for (const s of [-1, 1]) b.tube([a, 0.03, -s * hb], [a, H - 0.06, s * hb], 0.014, 0.014, 5, hue);
}

/** Sloped slab with yellow contact zones, drawn in the plank's own frame: x along, y up. */
function ramp(b: Bake, m: THREE.Matrix4, len: number, width: number, zones: ('start' | 'end')[], slats: boolean, under = true) {
  b.matrix(m);
  const z = SPEC.contact, t = 0.045;
  const seg = (a: number, c: number, col: string) => b.box((a + c) / 2, -t / 2, 0, c - a, t, width, col, under);
  const a = zones.includes('start') ? z : 0, c = zones.includes('end') ? len - z : len;
  if (a) seg(0, z, C.yellow);
  if (c < len) seg(len - z, len, C.yellow);
  seg(a, c, C.blue);
  if (slats) for (let x = 0.3; x < len - 0.1; x += 0.305) b.box(x, 0.006, 0, 0.028, 0.012, width - 0.01, x < a || x > c ? '#e0b800' : C.blueDark);
}

const along = (o: ObDef, s: number, h: HeightClass) => railPoint(o, s, h);
function slabMatrix(p: { x: number; y: number; z: number; yaw: number }, slope: number) {
  return new THREE.Matrix4().makeRotationY(-p.yaw).multiply(new THREE.Matrix4().makeRotationZ(slope)).setPosition(p.x, p.y, p.z);
}

export class Equipment {
  group = new THREE.Group();
  private world: World;
  private bars: { ob: number; el: number; mesh: THREE.Mesh }[] = [];
  private seesaw!: THREE.Mesh;
  private tire!: { swing: THREE.Group; halves: THREE.Mesh[] };
  private poles!: THREE.InstancedMesh;
  private weaveOb = 0;
  private tunnels: THREE.Mesh[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(world: World) {
    this.world = world;
    const b = new Bake(), h = world.h, mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    COURSE.forEach((o, i) => {
      const ob = world.obs[i], hue = WING[i % WING.length], p = defPose(o);
      if (isJump(o.type)) {
        staticJump(b, o, h, ob.els, hue);
        if (o.type === 'tire') { this.makeTire(o, ob.els[0].top); return; }
        ob.els.forEach((e, el) => {
          const mesh = new THREE.Mesh(barGeometry(e.kind as 'bar', hue), mat);
          this.group.add(mesh); this.bars.push({ ob: i, el, mesh });
        });
      } else if (o.type === 'aframe') {
        const a = aFrameAngle(h), L = SPEC.aPanel, W = SPEC.aWidth;
        const run = L * Math.cos(a), top = along(o, L, h);
        b.at(p.x, 0, p.z, p.yaw).patch(run, 0, 2 * run, W + 0.1, 0.006, C.turfShadow);
        ramp(b, slabMatrix(along(o, 0, h), a), L, W, ['start'], true);
        ramp(b, slabMatrix(top, -a), L, W, ['end'], true);
      } else if (o.type === 'dogwalk') {
        const L = SPEC.dwSection, W = SPEC.plankWidth, c = Math.cos(dwAngle);
        b.at(p.x, 0, p.z, p.yaw).patch(L * c + L / 2, 0, 2 * L * c + L, W + 0.12, 0.006, C.turfShadow);
        ramp(b, slabMatrix(along(o, 0, h), dwAngle), L, W, ['start'], true);
        ramp(b, slabMatrix(along(o, L, h), 0), L, W, [], false);
        ramp(b, slabMatrix(along(o, 2 * L, h), -dwAngle), L, W, ['end'], true);
        b.at(p.x, 0, p.z, p.yaw);
        for (const x of [L * c, L * c + L]) {
          for (const s of [-1, 1]) b.tube([x, 0, s * 0.32], [x, SPEC.dwHeight - 0.05, s * 0.11], 0.025, 0.025, 5, C.white);
          b.box(x, 0.4, 0, 0.04, 0.04, 0.5, C.white);
        }
      } else if (o.type === 'seesaw') {
        const L = SPEC.seesawLength, half = L / 2, px = half * Math.cos(seesawRest);
        b.at(p.x, 0, p.z, p.yaw).patch(px, 0, 2 * px, SPEC.plankWidth + 0.08, 0.006, C.turfShadow);
        for (const s of [-1, 1]) for (const d of [-1, 1]) b.tube([px + d * 0.28, 0, s * 0.22], [px, SPEC.seesawPivot - 0.03, s * 0.2], 0.025, 0.025, 5, C.red);
        b.box(px, SPEC.seesawPivot - 0.06, 0, 0.05, 0.05, 0.5, C.red);
        const sb = new Bake();
        ramp(sb, new THREE.Matrix4().makeTranslation(-half, 0, 0), L, SPEC.plankWidth, ['start', 'end'], false);
        this.seesaw = sb.mesh(); this.seesaw.userData = { ob: i, px, pose: p };
        this.group.add(this.seesaw);
      } else if (o.type === 'tunnel') this.tunnels.push(this.makeTunnel(b, o, h, i));
      else this.makeWeave(b, o, i);
    });
    this.group.add(b.mesh(), this.numbers(h));
    this.update();
  }

  private makeTire(o: ObDef, bottom: number) {
    const swing = new THREE.Group(), p = defPose(o), R = SPEC.tireInner, w = SPEC.tireWall, N = 14;
    const pivot = bottom + 2 * R + 0.3;
    swing.position.set(p.x, pivot, p.z); swing.rotation.order = 'YXZ'; swing.rotation.y = -p.yaw;
    const halves = [-1, 1].map((s) => {
      const b = new Bake();
      for (let i = 0; i < N / 2; i++) {
        const t0 = (i / N) * 2 * Math.PI, t1 = ((i + 1) / N) * 2 * Math.PI;
        const pt = (r: number, t: number, x: number): [number, number, number] => [x, r * Math.cos(t) - R - 0.3, s * r * Math.sin(t)];
        const col = i % 2 ? C.yellow : C.red, d = 0.07;
        const face = (a: [number, number, number], bb: [number, number, number], c2: [number, number, number], d2: [number, number, number]) => { if (s > 0) b.quad(a, bb, c2, d2, col); else b.quad(d2, c2, bb, a, col); };
        face(pt(R, t0, d), pt(R, t1, d), pt(R + w, t1, d), pt(R + w, t0, d));
        face(pt(R + w, t0, -d), pt(R + w, t1, -d), pt(R, t1, -d), pt(R, t0, -d));
        face(pt(R + w, t0, d), pt(R + w, t1, d), pt(R + w, t1, -d), pt(R + w, t0, -d));
        face(pt(R, t0, -d), pt(R, t1, -d), pt(R, t1, d), pt(R, t0, d));
      }
      b.tube([0, -0.2, 0], [0, 0.0, 0], 0.012, 0.012, 4, C.steel);
      const mesh = b.mesh(THREE.DoubleSide); swing.add(mesh);
      return mesh;
    });
    this.group.add(swing); this.tire = { swing, halves };
  }

  private makeTunnel(b: Bake, o: ObDef, h: HeightClass, ob: number) {
    const L = railLength(o), R = SPEC.tunnelRadius + 0.02, n = Math.round(L / 0.2), seg = 9, t = new Bake();
    for (let i = 0; i < n; i++) {
      const p0 = railPoint(o, (i / n) * L, h), p1 = railPoint(o, ((i + 1) / n) * L, h);
      const r0 = i % 2 ? R : R + 0.025, r1 = i % 2 ? R + 0.025 : R;
      const pt = (p: typeof p0, r: number, k: number): [number, number, number] => {
        const a = (k / seg) * 2 * Math.PI + Math.PI / 2 + Math.PI / seg, w = toWorld(p, 0, Math.cos(a) * r);
        return [w.x, Math.max(0.005, R + Math.sin(a) * r), w.z];
      };
      for (let k = 0; k < seg; k++) t.quad(pt(p0, r0, k), pt(p0, r0, k + 1), pt(p1, r1, k + 1), pt(p1, r1, k), i % 4 < 2 ? C.tunnel : C.tunnelRib);
      const sh = railPoint(o, ((i + 0.5) / n) * L, h);
      b.at(sh.x, 0, sh.z, sh.yaw).patch(0, 0, L / n + 0.06, 2 * R + 0.12, 0.006, C.turfShadow);
    }
    for (const f of [0.25, 0.75]) { const s = railPoint(o, f * L, h); b.at(s.x, 0, s.z, s.yaw); for (const d of [-1, 1]) b.box(0, 0.09, d * (R + 0.1), 0.3, 0.18, 0.18, C.yellow); }
    const mesh = t.mesh(THREE.DoubleSide); mesh.userData.ob = ob; this.group.add(mesh);
    return mesh;
  }

  private makeWeave(b: Bake, o: ObDef, i: number) {
    const p = defPose(o), L = railLength(o);
    b.at(p.x, 0, p.z, p.yaw).box(L / 2, 0.01, 0, L + 0.2, 0.02, 0.08, C.steel);
    for (let k = 0; k < SPEC.poles; k++) b.box(k * SPEC.poleGap, 0.012, k % 2 ? -0.16 : 0.16, 0.05, 0.024, 0.3, C.steel);
    const g = new Bake(), H = SPEC.poleHeight, n = 5;
    for (let k = 0; k < n; k++) g.tube([0, (k * H) / n, 0], [0, ((k + 1) * H) / n, 0], 0.0155, 0.0155, 5, k % 2 ? C.blue : C.white);
    this.poles = new THREE.InstancedMesh(g.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), SPEC.poles);
    this.poles.frustumCulled = false;
    this.weaveOb = i; this.group.add(this.poles);
  }

  /** Numbered course cones, one texture for all twenty. */
  private numbers(h: HeightClass) {
    const cell = 64, cv = document.createElement('canvas'); cv.width = cell * 5; cv.height = cell * 4;
    const g = cv.getContext('2d')!;
    g.font = '700 50px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const pos: number[] = [], uv: number[] = [], cones = new Bake();
    COURSE.forEach((o, i) => {
      const cx = (i % 5) * cell, cy = Math.floor(i / 5) * cell;
      g.fillStyle = C.orange; g.fillRect(cx, cy, cell, cell);
      g.fillStyle = '#fff'; g.fillRect(cx + 4, cy + 8, cell - 8, cell - 16);
      g.fillStyle = C.ink; g.fillText(String(o.n), cx + cell / 2, cy + cell / 2 + 3);
      const p = defPose(o), wide = isJump(o.type) ? SPEC.barLength / 2 + (o.winged ? 0.85 : 0.35) : 0.8;
      const w = toWorld(p, -0.15, o.n === 12 || o.n === 15 ? wide : -wide), s = 0.17;
      cones.at(w.x, 0, w.z, p.yaw).box(0.05, 0.2, 0, 0.06, 0.4, 0.36, C.orange).box(0.05, 0.02, 0, 0.3, 0.04, 0.42, C.orange);
      const v = (y: number, z: number) => { const q = toWorld({ x: w.x, z: w.z, yaw: p.yaw }, 0.015, z); return [q.x, y, q.z]; };
      const A = v(0.04, -s), B = v(0.04, s), D = v(0.38, s), E = v(0.38, -s);
      const u0 = cx / cv.width, u1 = (cx + cell) / cv.width, t0 = 1 - (cy + cell) / cv.height, t1 = 1 - cy / cv.height;
      pos.push(...A, ...B, ...D, ...A, ...D, ...E);
      uv.push(u0, t0, u1, t0, u1, t1, u0, t0, u1, t1, u0, t1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })), cones.mesh());
    void h;
    return grp;
  }

  /** `inside`: obstacle index of a tunnel the dog is in, so it can be drawn see-through. */
  update(inside = -1) {
    const { world } = this;
    for (const b of this.bars) {
      const ob = world.obs[b.ob], loose = ob.loose[b.el], e = ob.els[b.el];
      if (loose) {
        const t = loose.body.translation(), r = loose.body.rotation();
        b.mesh.position.set(t.x, t.y, t.z); b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      } else if (!b.mesh.userData.set) {
        const w = toWorld(ob.pose, e.dx, 0);
        b.mesh.position.set(w.x, e.top - (e.kind === 'bar' ? 0.019 : e.kind === 'panel' ? 0.048 : 0.022), w.z);
        b.mesh.rotation.set(0, -ob.pose.yaw, 0); b.mesh.userData.set = true;
      }
    }
    const s = this.seesaw.userData, tilt = world.obs[s.ob].tilt, w = toWorld(s.pose, s.px, 0);
    this.seesaw.matrixAutoUpdate = false;
    this.seesaw.matrix.copy(slabMatrix({ x: w.x, y: SPEC.seesawPivot, z: w.z, yaw: s.pose.yaw }, -tilt));
    const tob = world.obs.find((o) => o.def.type === 'tire')!;
    this.tire.swing.rotation.z = tob.swing;
    this.tire.halves[0].rotation.x = tob.split * 0.7; this.tire.halves[1].rotation.x = -tob.split * 0.7;
    const weave = world.obs[this.weaveOb];
    for (let i = 0; i < SPEC.poles; i++) {
      const at = toWorld(weave.pose, i * SPEC.poleGap, 0);
      this.e.set(weave.flex[i], -weave.pose.yaw, 0, 'YXZ');
      this.poles.setMatrixAt(i, this.m.makeRotationFromQuaternion(this.q.setFromEuler(this.e)).setPosition(at.x, 0, at.z));
    }
    this.poles.instanceMatrix.needsUpdate = true;
    for (const t of this.tunnels) {
      const m = t.material as THREE.MeshBasicMaterial, see = t.userData.ob === inside;
      if (m.transparent !== see) { m.transparent = see; m.opacity = see ? 0.42 : 1; m.depthWrite = !see; m.needsUpdate = true; }
    }
  }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); const m = o.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); } });
  }
}

export { centre };
