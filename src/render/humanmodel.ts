import * as THREE from 'three';
import { clamp, clamp01, lerp } from '../sim/math.ts';
import { Tubes, reach } from './tubes.ts';

export class HandlerModel {
  group = new THREE.Group();
  shadow: THREE.Mesh;
  private t: Tubes;
  constructor() {
    const shirt = '#f2ede0', vest = '#d8412f', leg = '#1c2940', skin = '#c98f66', shoe = '#f4d21f', hair = '#3a2417';
    this.t = new Tubes([
      { rings: 5, seg: 8, paint: (r) => (r === 0 ? leg : r === 4 ? shirt : vest) },
      { rings: 5, seg: 7, paint: (r, a) => (r === 0 ? skin : r >= 3 || Math.abs(a - Math.PI) < 0 ? hair : skin) },
      { rings: 4, seg: 5, paint: (r) => (r < 2 ? shirt : skin) }, { rings: 4, seg: 5, paint: (r) => (r < 2 ? shirt : skin) },
      { rings: 5, seg: 5, paint: (r) => (r >= 3 ? shoe : leg) }, { rings: 5, seg: 5, paint: (r) => (r >= 3 ? shoe : leg) },
    ]);
    const m = new THREE.Mesh(this.t.geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.frustumCulled = false; this.group.add(m);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0d2b20', transparent: true, opacity: 0.4, depthWrite: false }));
  }
  addTo(s: THREE.Object3D) { s.add(this.group, this.shadow); }

  /** `point` is the direction of the cued obstacle relative to the body. */
  update(x: number, z: number, yaw: number, speed: number, phase: number, point: number, armUp: number) {
    const run = clamp01(speed / 4), ph = phase * 2 * Math.PI, leanX = run * 0.16, bob = Math.abs(Math.sin(ph)) * 0.05 * run - run * 0.05;
    this.group.position.set(x, 0, z); this.group.rotation.y = -yaw;
    this.shadow.position.set(x, 0.011, z);
    const hip = 0.92 + bob, at = (h: number) => leanX * h * 1.6;
    this.t.set(0, [[0, 0.13, 0.17], [0.14, 0.115, 0.155], [0.34, 0.125, 0.185], [0.5, 0.11, 0.2], [0.58, 0.05, 0.07]].map(([h, ry, rz]) => ({ x: at(h), y: hip + h, z: 0, ry, rz })));
    const nx = at(0.6), ny = hip + 0.6;
    this.t.set(1, [[0, 0.05, 0.05], [0.07, 0.095, 0.08], [0.16, 0.115, 0.095], [0.24, 0.1, 0.09], [0.29, 0.04, 0.04]].map(([h, ry, rz]) => ({ x: nx + h * 0.15, y: ny + h, z: 0, ry, rz })));
    for (const s of [-1, 1]) {
      const sw = Math.sin(ph) * s, sx = at(0.5), sy = hip + 0.49, sz = s * 0.21;
      // The arm nearest the obstacle points at it; the other pumps.
      const pointing = armUp * (Math.sign(Math.sin(point)) === s || (Math.abs(Math.sin(point)) < 0.15 && s > 0) ? 1 : 0);
      const ex0 = sx - sw * 0.22 * run, ey0 = sy - 0.27, hx0 = ex0 + 0.1 + run * 0.14, hy0 = ey0 - 0.22 + run * 0.2 + sw * -0.08 * run;
      const px = Math.cos(point), pz = Math.sin(point), ez = lerp(sz + s * 0.04, sz + pz * 0.27, pointing), hz = lerp(sz + s * 0.02, sz + pz * 0.55, pointing);
      const e = { x: lerp(ex0, sx + px * 0.27, pointing), y: lerp(ey0, sy - 0.05, pointing) }, h = { x: lerp(hx0, sx + px * 0.55, pointing), y: lerp(hy0, sy - 0.1, pointing) };
      this.t.set(s < 0 ? 2 : 3, [{ x: sx, y: sy, z: sz, ry: 0.06, rz: 0.055 }, { x: e.x, y: e.y, z: ez, ry: 0.045, rz: 0.042 }, { x: h.x, y: h.y, z: hz, ry: 0.035, rz: 0.03 }, { x: h.x + (h.x - e.x) * 0.3, y: h.y + (h.y - e.y) * 0.3, z: hz + (hz - ez) * 0.3, ry: 0.03, rz: 0.02 }]);
      const q = ph + (s > 0 ? 0 : Math.PI), fx = Math.sin(q) * 0.36 * run * clamp(speed / 5, 0.4, 1.1), fy = Math.max(0, Math.cos(q)) * 0.3 * run + 0.06;
      const k = reach(0, hip, fx, fy, 0.45, 0.45, 1);
      this.t.set(s < 0 ? 4 : 5, [{ x: 0, y: hip + 0.02, z: s * 0.095, ry: 0.1, rz: 0.085 }, { x: k.jx, y: k.jy, z: s * 0.1, ry: 0.07, rz: 0.06 }, { x: k.ex, y: k.ey + 0.06, z: s * 0.1, ry: 0.045, rz: 0.04 }, { x: k.ex - 0.03, y: k.ey - 0.01, z: s * 0.1, ry: 0.05, rz: 0.045 }, { x: k.ex + 0.17, y: k.ey - 0.03, z: s * 0.1, ry: 0.025, rz: 0.04 }]);
    }
    this.t.commit();
  }
}
