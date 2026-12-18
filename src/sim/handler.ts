// The human half of the team. Runs the inside line, faces the next obstacle and gives the verbal.
import { COURSE, CUE, centre, defPose, entryPose, type ObDef, type Solid } from './course.ts';
import { approach, clamp, clamp01, toLocal, toWorld, wrap } from './math.ts';

/** Which side of each obstacle to run on (1 = dog's right), planned on the walk-through. */
const SIDE = [1, 1, 1, 1, -1, -1, -1, -1, -1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1, -1];

export class Handler {
  x: number; z: number; yaw = 0; speed = 0; phase = 0;
  /** Arm raised toward the next obstacle, world direction. */
  point = 0;
  armUp = 0;
  cue = '';
  cueT = 0;
  aid = 1;
  private defs: ObDef[];
  private solids: Solid[];
  private stations: { x: number; z: number }[];
  private cued = -1;

  constructor(solids: Solid[], defs = COURSE) {
    this.defs = defs; this.solids = solids;
    this.stations = defs.map((o, i) => toWorld(centre(o), 0.6, (SIDE[i] ?? 1) * (o.type === 'tunnel' && o.bend ? 1.4 : 2.3)));
    const s = this.stations[0];
    this.x = s.x; this.z = s.z;
  }

  step(dt: number, dog: { x: number; z: number; speed: number }, next: number, going: boolean) {
    const i = Math.min(next, this.defs.length - 1);
    const o = this.defs[i], entry = entryPose(o);
    const dDog = Math.hypot(dog.x - entry.x, dog.z - entry.z);
    // Commit to this obstacle's station, then slide on to the next as the dog arrives.
    const a = this.stations[i], b = this.stations[Math.min(i + 1, this.stations.length - 1)];
    const t = clamp01(1 - dDog / 6) * 0.75;
    const gx = a.x + (b.x - a.x) * t, gz = a.z + (b.z - a.z) * t;
    const dx = gx - this.x, dz = gz - this.z, d = Math.hypot(dx, dz);
    const want = going ? clamp(d * 2.2, 0, 6.4) : 0;
    this.speed = approach(this.speed, want, (want > this.speed ? 5 : 9) * dt);
    const toDog = Math.atan2(dog.z - this.z, dog.x - this.x);
    const face = this.speed > 0.8 ? Math.atan2(dz, dx) : toDog;
    this.yaw = wrap(this.yaw + clamp(wrap(face - this.yaw), -7 * dt, 7 * dt));
    if (d > 0.02) { this.x += (dx / d) * this.speed * dt; this.z += (dz / d) * this.speed * dt; }
    this.avoid(gx, gz, dt);
    this.phase = (this.phase + this.speed * 0.42 * dt) % 1;

    const c = defPose(o);
    this.point = Math.atan2(c.z - this.z, c.x - this.x);
    this.armUp = approach(this.armUp, going ? 1 : 0, dt * 5);
    // A handler who is level or ahead and near gives a clearer picture than one left behind.
    const gap = Math.hypot(this.x - dog.x, this.z - dog.z);
    this.aid = clamp01(1.25 - gap / 14);
    this.cueT = Math.max(0, this.cueT - dt);
    if (going && next < this.defs.length && this.cued !== next && dDog < 7) {
      this.cued = next; this.cue = CUE[o.type]; this.cueT = 1.1;
    }
  }

  private avoid(gx: number, gz: number, dt: number) {
    const r = 0.32, d = Math.hypot(gx - this.x, gz - this.z);
    for (const s of this.solids) {
      if (s.kind === 'circle') {
        const dx = this.x - s.x, dz = this.z - s.z, d = Math.hypot(dx, dz), o = r + s.r - d;
        if (o > 0 && d > 1e-6) { this.x += (dx / d) * o; this.z += (dz / d) * o; }
      } else {
        const l = toLocal(s.pose, this.x, this.z);
        const ox = s.hl + r - Math.abs(l.along), oz = s.hw + r - Math.abs(l.side);
        if (ox <= 0 || oz <= 0) continue;
        const frame = { x: 0, z: 0, yaw: s.pose.yaw };
        const n = ox < oz ? toWorld(frame, (Math.sign(l.along) || 1) * ox, 0) : toWorld(frame, 0, (Math.sign(l.side) || 1) * oz);
        this.x += n.x; this.z += n.z;
        // Squared up against a wing: run round the nearer end instead of pushing at it.
        if (d > 1) {
          const g = toLocal(s.pose, gx, gz);
          const round = ox < oz ? { a: 0, b: Math.sign(l.side) || 1 } : { a: Math.sign(g.along - l.along) || 1, b: 0 };
          const t = toWorld(frame, round.a * this.speed * dt, round.b * this.speed * dt);
          this.x += t.x; this.z += t.z;
        }
      }
    }
  }
}
