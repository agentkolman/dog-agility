// Runs the course through the same four inputs a player has. Used for tests, for the demo run
// and to calibrate the simulated field.
import { isJump, jumpElements, type PathPoint } from './course.ts';
import { CRUISE, idealTakeoff, weaveSpeed, type Controls } from './dog.ts';
import { G, clamp, toLocal, toWorld, wrap } from './math.ts';
import { pathFor, type Run } from './run.ts';

export class Autopilot {
  private path: PathPoint[];
  private limit: number[];
  private at = 0;
  private pressed = -1;
  private run: Run;
  private push: number;

  /** `push` 0..1: how much of the dog's limit to use. */
  constructor(run: Run, push = 0.85) {
    this.run = run; this.push = push;
    const b = run.breed;
    this.path = pathFor(b.heightClass);
    const lat = b.grip * G * (0.5 + 0.35 * push);
    this.limit = this.path.map((p) => (p.rail ? 99 : Math.min(b.topSpeed, Math.sqrt(lat / Math.max(0.01, Math.abs(p.k))))));
    for (let i = this.limit.length - 2; i >= 0; i--)
      this.limit[i] = Math.min(this.limit[i], Math.sqrt(this.limit[i + 1] ** 2 + 2 * 4.2 * (this.path[i + 1].s - this.path[i].s)));
  }

  /** After a refusal: back off the obstacle, or circle round for a fresh approach. */
  private recover(c: Controls): boolean {
    const { dog, judge, world } = this.run, o = world.obs[judge.expected];
    if (!o || !judge.calls.some((k) => k.ob === judge.expected && k.mark !== 'F')) { this.circling = false; return false; }
    const l = toLocal(o.pose, dog.x, dog.z), err = wrap(dog.yaw - o.pose.yaw);
    if (!this.circling) {
      if (l.along > -2.2 && l.along < 0 && Math.abs(l.side) < 0.7 && Math.abs(err) < 0.6 && o.def.type !== 'weave') { c.collect = 1; this.pressed = -1; this.backing = true; return true; }
      if (this.backing && l.along > -3 && l.along < 0 && Math.abs(err) < 0.8) { c.collect = 1; return true; }
      this.backing = false;
      if (l.along > -1.2) this.circling = true;
      else { if (this.resync !== judge.calls.length) { this.resync = judge.calls.length; this.at = this.path.findIndex((p) => p.next === judge.expected && !p.rail); } return false; }
    }
    this.pressed = -1;
    const side = l.side >= 0 ? 1 : -1, aim = l.along > -0.8 && Math.abs(l.side) < 3 ? toWorld(o.pose, -1.5, side * 3) : toWorld(o.pose, -5, 0);
    if (l.along < -3.6) { this.circling = false; this.resync = -1; return false; }
    const e = wrap(Math.atan2(aim.z - dog.z, aim.x - dog.x) - dog.yaw);
    c.steer = clamp(e * 2, -1, 1);
    if (dog.speed > 3.2) c.collect = 1;
    return true;
  }
  private circling = false;
  private backing = false;
  private resync = -1;

  controls(): Controls {
    const { dog, judge } = this.run;
    const c: Controls = { steer: 0, drive: 0, collect: 0, jump: false };
    const next = judge.expected;
    // Nearest path point at or ahead of where we were, without skipping obstacles.
    let best = Infinity;
    for (let i = Math.max(0, this.at - 20); i < Math.min(this.path.length, this.at + 60); i++) {
      if (this.path[i].next > next + 1) break;
      const d = Math.hypot(this.path[i].x - dog.x, this.path[i].z - dog.z);
      if (d < best) { best = d; this.at = i; }
    }
    const v = dog.speed;
    if (dog.mode === 'run' && this.recover(c)) return c;
    if (dog.mode === 'rail') {
      const r = dog.rail!, t = this.run.world.obs[r.ob].def.type;
      if (t === 'weave') c.drive = r.strain < 0.6 * this.push ? 1 : 0;
      else if (t === 'tunnel') c.drive = 1;
      else if (t === 'dogwalk') c.drive = r.s < r.L * 0.62 ? 1 : 0;
      else if (t === 'aframe') c.drive = r.s < r.L * 0.2 ? 1 : 0;
      else c.drive = r.s < r.L * 0.4 ? 1 : 0;
      return c;
    }
    const reach = 0.55 + 0.17 * v;
    let j = this.at;
    while (j < this.path.length - 1 && this.path[j].s < this.path[this.at].s + reach) j++;
    const aim = this.path[j];
    const err = wrap(Math.atan2(aim.z - dog.z, aim.x - dog.x) - dog.yaw);
    const yawMax = Math.min(dog.b.pivot, (dog.b.grip * G) / Math.max(v, 0.6));
    c.steer = clamp((2 * v * Math.sin(err)) / reach / yawMax + err * 0.4, -1, 1);
    if (Math.abs(c.steer) < 0.06) c.steer = 0;

    let lim = this.limit[Math.min(this.path.length - 1, this.at + 2)];
    const o = this.run.world.obs[next];
    if (o && !isJump(o.def.type)) {
      const l = toLocal(o.pose, dog.x, dog.z);
      const entry = o.def.type === 'weave' ? 1.3 * weaveSpeed(dog.b) : o.def.type === 'tunnel' ? 99 : 0.6 * dog.top;
      lim = Math.min(lim, Math.sqrt(entry ** 2 + 2 * 4 * Math.max(0, -l.along - 0.5)));
    }
    if (v > lim + 0.35) c.collect = 1;
    else if (v < lim - 0.25 && lim > CRUISE * dog.top * 0.95 && dog.arousal < 0.68) c.drive = 1;

    if (o && isJump(o.def.type) && dog.mode === 'run' && this.pressed !== next) {
      const els = jumpElements(o.def.type, this.run.breed.heightClass);
      const l = toLocal(o.pose, dog.x, dog.z);
      const dist = els[0].dx - l.along;
      const ideal = idealTakeoff(dog.b, els, v * 0.95);
      if (dist > 0 && dist < ideal + v * 0.05 && Math.abs(wrap(dog.yaw - o.pose.yaw)) < 0.7) { c.jump = true; this.pressed = next; }
    }
    if (dog.balking) this.pressed = -1;
    return c;
  }
}
