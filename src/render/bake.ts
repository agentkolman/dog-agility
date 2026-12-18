// Static geometry with lighting baked into vertex colours, so the CPU rasteriser only has to fill flat pixels.
import * as THREE from 'three';

const SUN = new THREE.Vector3(0.35, 0.85, -0.4).normalize();
const c = new THREE.Color(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
type V = [number, number, number];

export class Bake {
  pos: number[] = [];
  col: number[] = [];
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();

  at(x: number, y: number, z: number, yaw = 0) {
    this.m.makeRotationY(-yaw).setPosition(x, y, z);
    return this;
  }
  matrix(m: THREE.Matrix4) { this.m.copy(m); return this; }

  tri(a: V, b: V, d: V, color: THREE.ColorRepresentation, lit = true) {
    const p = [a, b, d].map((q) => this.v.set(...q).applyMatrix4(this.m).toArray() as V);
    c.set(color);
    let k = 1;
    if (lit) {
      e1.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]);
      e2.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
      n.crossVectors(e1, e2).normalize();
      k = 0.62 + 0.14 * n.y + 0.32 * Math.max(0, n.dot(SUN));
    }
    for (const q of p) { this.pos.push(...q); this.col.push(c.r * k, c.g * k, c.b * k); }
    return this;
  }
  quad(a: V, b: V, d: V, e: V, color: THREE.ColorRepresentation, lit = true) {
    return this.tri(a, b, d, color, lit).tri(a, d, e, color, lit);
  }
  /** Axis-aligned in the current frame, centred at x,y,z with full sizes. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation, bottom = false) {
    const a = x - sx / 2, b = x + sx / 2, d = y - sy / 2, t = y + sy / 2, f = z - sz / 2, g = z + sz / 2;
    this.quad([a, t, g], [b, t, g], [b, t, f], [a, t, f], color);
    this.quad([a, d, g], [b, d, g], [b, t, g], [a, t, g], color);
    this.quad([b, d, f], [a, d, f], [a, t, f], [b, t, f], color);
    this.quad([b, d, g], [b, d, f], [b, t, f], [b, t, g], color);
    this.quad([a, d, f], [a, d, g], [a, t, g], [a, t, f], color);
    if (bottom) this.quad([a, d, f], [b, d, f], [b, d, g], [a, d, g], color);
    return this;
  }
  /** Flat patch on the ground. */
  patch(x: number, z: number, sx: number, sz: number, y: number, color: THREE.ColorRepresentation) {
    const a = x - sx / 2, b = x + sx / 2, f = z - sz / 2, g = z + sz / 2;
    return this.quad([a, y, g], [b, y, g], [b, y, f], [a, y, f], color, false);
  }
  tube(a: V, b: V, r0: number, r1: number, seg: number, color: THREE.ColorRepresentation) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize();
    const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const p = new THREE.Vector3().crossVectors(d, u).normalize(), q = new THREE.Vector3().crossVectors(d, p);
    const ring = (o: THREE.Vector3, r: number, i: number): V => {
      const t = (i / seg) * Math.PI * 2, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
      return [o.x + p.x * cs + q.x * sn, o.y + p.y * cs + q.y * sn, o.z + p.z * cs + q.z * sn];
    };
    for (let i = 0; i < seg; i++) this.quad(ring(A, r0, i), ring(A, r0, i + 1), ring(B, r1, i + 1), ring(B, r1, i), color);
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
  mesh(side: THREE.Side = THREE.FrontSide) { return new THREE.Mesh(this.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side })); }
}
