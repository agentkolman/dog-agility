// One deformable mesh made of tapered tubes. Bodies are posed on the CPU each frame and drawn in a single call.
import * as THREE from 'three';

export interface Ring { x: number; y: number; z: number; ry: number; rz: number }
type Paint = (ring: number, angle: number) => string;

export class Tubes {
  readonly geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private parts: { at: number; rings: number; seg: number }[] = [];
  private t = new THREE.Vector3(); private u = new THREE.Vector3(); private s = new THREE.Vector3();

  constructor(parts: { rings: number; seg: number; paint: Paint }[]) {
    let verts = 0;
    const idx: number[] = [], col: number[] = [], c = new THREE.Color();
    for (const p of parts) {
      this.parts.push({ at: verts, rings: p.rings, seg: p.seg });
      for (let r = 0; r < p.rings; r++) for (let k = 0; k < p.seg; k++) {
        c.set(p.paint(r, (k / p.seg) * 2 * Math.PI)); col.push(c.r, c.g, c.b);
        if (r < p.rings - 1) {
          const a = verts + r * p.seg + k, b = verts + r * p.seg + ((k + 1) % p.seg);
          idx.push(a, b, b + p.seg, a, b + p.seg, a + p.seg);
        }
      }
      const cap = (r: number, flip: boolean) => {
        for (let k = 1; k < p.seg - 1; k++) { const o = verts + r * p.seg; if (flip) idx.push(o, o + k + 1, o + k); else idx.push(o, o + k, o + k + 1); }
      };
      cap(0, true); cap(p.rings - 1, false);
      verts += p.rings * p.seg;
    }
    this.pos = new Float32Array(verts * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.geo.setIndex(idx);
  }

  /** Angle 0 is up, increasing toward +Z (the animal's right). */
  set(part: number, rings: Ring[]) {
    const p = this.parts[part], { t, u, s } = this;
    for (let r = 0; r < p.rings; r++) {
      const a = rings[Math.max(0, r - 1)], b = rings[Math.min(p.rings - 1, r + 1)], c = rings[r];
      t.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      s.set(0, 0, 1).addScaledVector(t, -t.z).normalize();
      u.crossVectors(s, t);
      for (let k = 0; k < p.seg; k++) {
        const an = (k / p.seg) * 2 * Math.PI, cu = Math.cos(an) * c.ry, cs = Math.sin(an) * c.rz, o = (p.at + r * p.seg + k) * 3;
        this.pos[o] = c.x + u.x * cu + s.x * cs; this.pos[o + 1] = c.y + u.y * cu + s.y * cs; this.pos[o + 2] = c.z + u.z * cu + s.z * cs;
      }
    }
  }
  commit() { this.geo.attributes.position.needsUpdate = true; }
}

/** Two-bone reach in the X/Y plane. `bend` +1 puts the joint forward, -1 behind. */
export function reach(ax: number, ay: number, bx: number, by: number, l1: number, l2: number, bend: number) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-6;
  const max = (l1 + l2) * 0.995;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d;
  return { jx: ax + ux * a - uy * h * bend, jy: ay + uy * a + ux * h * bend, ex: ax + dx, ey: ay + dy };
}
