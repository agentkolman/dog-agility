// The dog: a running body with real mass, grip, drive power and ballistic flight.
// Neutral input means "trust the training"; Drive pushes past what training would choose.
import type { Breed } from './breeds.ts';
import { RING, SPEC, entryPose, exitPose, isContact, isJump, railLength, railPoint, seesawRest, type JumpEl } from './course.ts';
import type { FailReason, RefusalReason, SimEvent } from './events.ts';
import { G, approach, clamp, clamp01, lerp, smooth, toLocal, toWorld, wrap, type Pose } from './math.ts';
import type { ObState, World } from './world.ts';

export interface Controls { steer: number; drive: number; collect: number; jump: boolean }
export const NO_INPUT: Controls = { steer: 0, drive: 0, collect: 0, jump: false };

export type Mode = 'stay' | 'run' | 'air' | 'rail';

export const CRUISE = 0.7;
const MARGIN = 0.07;
const BALK_DECEL = 13;

// ---------------------------------------------------------------- flight

const bodyOffsets = (b: Breed) => [b.body * 0.5, 0, -b.body * 0.5];

/** Height of the paws under body point `off`, `t` seconds into a jump of duration T. */
function pawHeight(b: Breed, vy: number, v: number, t: number, T: number, off: number) {
  const tuck = b.leg * 0.5 * smooth(t / 0.13) * smooth((T - t) / 0.13);
  return vy * t - 0.5 * G * t * t + off * Math.sin(flightPitch(vy - G * t, v)) + tuck;
}
const flightPitch = (vy: number, v: number) => Math.atan2(vy, Math.max(v, 1.5)) * 0.5;

export interface JumpPlan { vy: number; clear: number; T: number; far: boolean }

/** Smallest take-off that clears every element, or the best available if none does. */
export function planJump(b: Breed, els: { dx: number; top: number }[], dist: number, v: number, vyMax: number): JumpPlan {
  const x0 = els[0].dx, span = els.at(-1)!.dx - x0;
  let best: JumpPlan = { vy: vyMax, clear: -9, T: (2 * vyMax) / G, far: false };
  for (let vy = 0.8; vy <= vyMax + 1e-6; vy += 0.05) {
    const T = (2 * vy) / G;
    let clear = 9;
    for (const e of els) {
      for (const off of bodyOffsets(b)) {
        const t = (dist + e.dx - x0 - off) / Math.max(v, 0.5);
        const y = t <= 0 ? -9 : t >= T ? -e.top - (t - T) : pawHeight(b, vy, v, t, T, off);
        clear = Math.min(clear, y - (t >= T ? 0 : e.top));
      }
    }
    if (clear > best.clear) best = { vy, clear, T, far: false };
    if (clear >= MARGIN) break;
  }
  const mid = (dist + span / 2) / Math.max(v, 0.5);
  best.far = best.clear < MARGIN && mid > best.T / 2;
  return best;
}

/** Take-off distance that puts the peak of the smallest clean jump over the middle of the obstacle. */
export function idealTakeoff(b: Breed, els: { dx: number; top: number }[], v: number) {
  const span = els.at(-1)!.dx - els[0].dx;
  let d = 1.2;
  for (let i = 0; i < 6; i++) d = Math.max(0.5, (planJump(b, els, d, v, b.maxVy).T * v - span) / 2);
  return d;
}

/** Range of take-off distances from which the dog can clear the obstacle at this speed. */
export function takeoffWindow(b: Breed, els: { dx: number; top: number }[], v: number) {
  let near = NaN, far = NaN;
  for (let d = 0.2; d < 7; d += 0.05) {
    if (planJump(b, els, d, v, b.maxVy).clear >= 0) { if (Number.isNaN(near)) near = d; far = d; }
  }
  return { near, far };
}

/** Weaving is a sine path; grip caps the sideways acceleration the dog can repeat at each pole. */
export function weaveSpeed(b: Breed) {
  const amplitude = 0.03 + 0.12 * b.width, wave = 2 * SPEC.poleGap;
  const reach = 0.75 + 0.25 * Math.min(1, b.leg / 0.2);
  return reach * Math.sqrt((b.grip * G * wave * wave) / (4 * Math.PI ** 2 * amplitude));
}

const reversed = (els: JumpEl[]) => els.map((e) => ({ ...e, dx: -e.dx })).reverse();

// ---------------------------------------------------------------- the dog

interface Approach { ob: ObState; rev: boolean; pose: Pose; along: number; side: number; err: number }
interface Air {
  t: number; T: number; v: number; ob: number; rev: boolean; tuck: boolean;
  knocked: Set<number>; crossed: Map<number, boolean>;
}
interface Rail {
  ob: number; rev: boolean; s: number; L: number; lat: number; v: number; latch: boolean; off: number;
  float: { t: number; T: number; v0: number; g: number } | null;
  zone: boolean; flew: boolean; landed: boolean; strain: number; pole: number; t: number; lat0: number;
}

/** Least room, m, a dog wants before it tries a refused jump again. */
export const RUN_UP = 1.6;

export class Dog {
  readonly b: Breed;
  readonly world: World;
  events: SimEvent[] = [];
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  yaw = 0; pitch = 0; lean = 0; bend = 0;
  /** Gait cycle, 0..1. Hind feet drive at 0, front feet reach at 0.5. */
  phase = 0;
  mode: Mode = 'stay';
  arousal = 0.3;
  reserve = 1;
  steer = 0;
  slip = 0;
  air: Air | null = null;
  rail: Rail | null = null;
  focus: Approach | null = null;
  /** Obstacle the handler is cueing (the judge's next one). */
  next = 0;
  /** 0..1, how clearly the handler is presenting the next obstacle. */
  aid = 1;
  /** Run over: pull up and stand. */
  halt = false;
  private buffer = 0;
  private gather = -1;
  private collectT = 0;
  private balk: { ob: number; reason: RefusalReason } | null = null;
  private cool = 0;
  private hesitate = 0;
  private planted = -1;
  private turning = 0;
  private missLatch = -1;

  constructor(b: Breed, world: World, start: Pose) {
    this.b = b;
    this.world = world;
    this.x = start.x; this.z = start.z; this.yaw = start.yaw;
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get top() { return this.b.topSpeed * (0.9 + 0.1 * this.reserve); }
  get balking() { return !!this.balk; }
  /** Standing at a jump it refused, until it has room for a run-up or has turned away. */
  get waiting() { return this.planted >= 0; }
  /** Trained dogs chop their stride on the down ramp so a paw lands in the yellow. */
  get strideHz() { return this.b.strideHz * (0.55 + 0.45 * clamp01(this.forward / this.b.topSpeed)) * (this.chop ? 2.4 : 1); }
  private chop = false;
  private get forward() { return this.rail ? this.rail.v : this.vx * Math.cos(this.yaw) + this.vz * Math.sin(this.yaw); }
  /** Over-excitement, 0 until arousal passes 0.7. */
  get excess() { return clamp01((this.arousal - 0.7) / 0.3); }

  private emit(e: SimEvent) { this.events.push(e); }

  release() { if (this.mode === 'stay') this.mode = 'run'; }

  step(dt: number, c: Controls) {
    if (this.mode === 'stay') return;
    // A tap nudges, a hold builds to full lock. An over-excited dog answers more slowly.
    const building = c.steer !== 0 && Math.sign(c.steer) === Math.sign(this.steer || c.steer);
    this.steer = approach(this.steer, c.steer, dt * (building ? 4.2 - 1.4 * this.excess : 9));
    if (c.jump) this.buffer = 0.26;
    this.cool = Math.max(0, this.cool - dt);
    this.hesitate = Math.max(0, this.hesitate - dt);

    if (this.mode === 'run') this.ground(dt, c);
    else if (this.mode === 'air') this.fly(dt, c);
    else this.onRail(dt, c);

    const effort = clamp01(this.forward / this.b.topSpeed);
    this.arousal = clamp01(this.arousal + dt * (c.drive ? 0.07 * effort : c.collect ? -0.16 : -0.045));
    this.reserve = clamp01(this.reserve + dt * (0.012 - 0.05 * this.b.fatigue * effort ** 3));
    if (this.mode !== 'air') this.gait(dt);
  }

  // ------------------------------------------------------------ running

  private ground(dt: number, c: Controls) {
    const b = this.b;
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    let v = this.vx * cos + this.vz * sin;
    let side = -this.vx * sin + this.vz * cos;
    this.focus = this.findFocus();

    // Pace: training picks a sensible speed, Drive overrides it, Collect shortens the stride.
    let target: number;
    if (this.planted >= 0) {
      const f = this.approachTo(this.world.obs[this.planted], false);
      if (f.along < -RUN_UP || f.along > 0.05 || Math.abs(f.err) > 0.9 || !f.ob.up.some(Boolean)) this.planted = -1;
    }
    if (c.collect) {
      // From a standstill there is no stride to shorten: back up at once.
      if (this.collectT === 0 && v < 0.3) this.collectT = 1.5;
      this.collectT += dt;
      target = this.collectT < 0.45 ? 0.45 * this.top : Math.max(-1.5, 0.45 * this.top - (this.collectT - 0.45) * 5);
      if (target < 0 && v > 0.1) target = 0;
    } else {
      this.collectT = 0;
      target = c.drive ? this.top : CRUISE * this.top;
      target *= 1 - (c.drive ? 0.16 : 0.32) * this.turning;
      if (!c.drive) target = Math.min(target, this.trainedCap());
    }
    if (this.hesitate > 0 || this.halt || (this.planted >= 0 && !c.collect)) target = 0;

    const grip = b.grip * G;
    let a = clamp((target - v) * 6, c.collect ? -8 : -6, Math.min(b.accel, b.power / Math.max(v, 1)));
    this.checkBalk(v);
    if (this.balk) {
      a = -BALK_DECEL;
      if (v + a * dt <= 0.2) {
        this.emit({ kind: 'refuse', ob: this.balk.ob, reason: this.balk.reason });
        this.planted = this.balk.ob; this.balk = null; this.cool = 1.2; this.hesitate = 0.35; this.arousal = clamp01(this.arousal + 0.05);
        a = -v / dt;
      }
    }

    // Friction circle: hard braking or driving leaves less grip for the turn.
    const latMax = Math.sqrt(Math.max(4, grip * grip - Math.min(a * a, grip * grip)));
    // Only a collected dog can spin on its haunches; in stride the pivot is wider.
    const pivot = c.collect || v < 1.5 ? b.pivot : Math.min(b.pivot, 3.6 + 0.12 * b.pivot);
    const yawMax = Math.min(pivot, (1.1 * latMax) / Math.max(Math.abs(v), 0.6));
    // The player always wins; training fills in when the keys are quiet or agree with it.
    const pull = clamp(this.assist(), -yawMax * 0.92, yawMax * 0.92), own = this.steer * yawMax;
    const w = pull * own >= 0 ? Math.sign(own + pull) * Math.max(Math.abs(own), Math.abs(pull)) : own + pull * (1 - Math.min(1, Math.abs(this.steer) * 1.6));
    this.turning = Math.min(1, Math.abs(w) / yawMax);
    v += a * dt;
    this.yaw = wrap(this.yaw + w * dt);
    const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw);
    const wx = cos * v - sin * side, wz = sin * v + cos * side;
    v = wx * c2 + wz * s2;
    side = -wx * s2 + wz * c2;
    this.slip = Math.abs(side);
    side = approach(side, 0, latMax * dt);
    this.vx = c2 * v - s2 * side; this.vz = s2 * v + c2 * side;

    const px = this.x, pz = this.z;
    this.x += this.vx * dt; this.z += this.vz * dt; this.y = 0;
    this.pitch += (0 - this.pitch) * Math.min(1, dt * 14);
    this.lean += (clamp(Math.atan((w * v) / G) * 0.75, -0.6, 0.6) - this.lean) * Math.min(1, dt * 10);
    this.bend += (clamp(w * 0.16, -0.5, 0.5) - this.bend) * Math.min(1, dt * 10);

    if (this.tryMount(v)) return;
    this.groundTouches(px, pz);
    this.collide();
    this.tryJump(dt, v, Math.abs(w * v) / grip);
  }

  /** Training slows the dog for equipment it has to place its feet on. */
  private trainedCap() {
    const f = this.focus;
    if (!f || isJump(f.ob.def.type)) return Infinity;
    const t = f.ob.def.type;
    const vc = t === 'weave' ? 1.35 * weaveSpeed(this.b) : t === 'seesaw' ? 0.5 * this.top : t === 'tunnel' ? Infinity : 0.62 * this.top;
    return Math.sqrt(vc * vc + 2 * 5 * Math.max(0, -f.along - 0.2));
  }

  private approachTo(ob: ObState, rev: boolean): Approach {
    const t = ob.def.type;
    let pose: Pose;
    if (isJump(t)) pose = rev ? { ...ob.pose, yaw: ob.pose.yaw + Math.PI } : ob.pose;
    else if (rev) { const e = exitPose(ob.def, this.world.h); pose = { ...e, yaw: e.yaw + Math.PI }; }
    else pose = entryPose(ob.def);
    const l = toLocal(pose, this.x, this.z);
    return { ob, rev, pose, along: l.along, side: l.side, err: wrap(this.yaw - pose.yaw) };
  }

  /** What the dog is locked on to: the cued obstacle if it can see it, else whatever is dead ahead. */
  private findFocus(): Approach | null {
    const sees = (a: Approach, cone: number, range: number, maxErr: number) => {
      const dx = a.pose.x - this.x, dz = a.pose.z - this.z;
      return a.along < 0.05 && Math.hypot(dx, dz) < range && Math.abs(a.err) < maxErr
        && Math.abs(wrap(Math.atan2(dz, dx) - this.yaw)) < cone;
    };
    const cued = this.world.obs[this.next];
    if (cued) {
      const a = this.approachTo(cued, false);
      if (sees(a, 1.25, 10.5, 1.9)) return a;
    }
    let best: Approach | null = null;
    for (const ob of this.world.obs) {
      const t = ob.def.type;
      for (const rev of t === 'weave' || t === 'seesaw' ? [false] : [false, true]) {
        const a = this.approachTo(ob, rev);
        if (sees(a, 0.3, 5, 0.8) && (!best || a.along > best.along)) best = a;
      }
    }
    return best;
  }

  /** Gentle pull on to a square approach line, strongest when the handler is presenting clearly. */
  private assist() {
    const f = this.focus;
    if (!f || f.along > -0.05) return 0;
    const back = Math.max(0, -f.along) * 0.5;
    const aim = toWorld(f.pose, -back + 0.15, 0);
    const err = wrap(Math.atan2(aim.z - this.z, aim.x - this.x) - this.yaw);
    const cued = f.ob.i === this.next && !f.rev;
    return cued ? clamp(err * 4.2, -3.2, 3.2) * (0.65 + 0.35 * this.aid) : clamp(err * 2, -0.6, 0.6);
  }

  // ------------------------------------------------------------ jumping

  private jumpGeometry(f: Approach, v: number) {
    const els = f.rev ? reversed(f.ob.els) : f.ob.els;
    const dist = els[0].dx - f.along;
    const vn = v * Math.max(0.35, Math.cos(f.err));
    const sideAt = f.side + Math.tan(clamp(f.err, -1.2, 1.2)) * dist;
    return { els, dist, vn, sideAt };
  }

  /** A trained dog will not run into a jump: with no cue it plants its feet. */
  private checkBalk(v: number) {
    const f = this.focus;
    if (this.balk || this.cool > 0 || this.gather >= 0 || !f || !isJump(f.ob.def.type) || v < 1) return;
    if (!f.ob.up.some(Boolean)) return;
    const g = this.jumpGeometry(f, v);
    if (Math.abs(g.sideAt) > SPEC.barLength / 2 + 0.05 || g.dist < 0) return;
    if (g.dist > (v * v) / (2 * BALK_DECEL) + this.b.body / 2 + 0.12) return;
    // Moving slowly, the good take-off spot is closer than that: leave it open until it has gone by.
    if (v > 0.55 * this.top || g.dist < 0.95 * idealTakeoff(this.b, g.els, g.vn * 0.95)) this.balk = { ob: f.ob.i, reason: 'nocue' };
  }

  private tryJump(dt: number, v: number, latUse: number) {
    if (this.gather >= 0) {
      this.gather -= dt;
      if (this.gather <= 0) { this.gather = -1; this.takeoff(v, latUse); }
      return;
    }
    if (this.buffer <= 0) return;
    this.buffer -= dt;
    const f = this.focus;
    if (!f || !isJump(f.ob.def.type)) {
      if (this.buffer <= 0) return;
      return;
    }
    const g = this.jumpGeometry(f, Math.max(v, 2.2) * 0.95);
    if (g.dist < 0) return;
    if (Math.abs(g.sideAt) > SPEC.barLength / 2) {
      // Cue heard, still swinging into line: hold on to it for longer.
      this.buffer += dt * 0.65;
      return;
    }
    const plan = planJump(this.b, g.els, g.dist, g.vn, this.vyMax(latUse));
    // A cue a touch early is held until the spot is comfortable, as a trained dog would.
    if (plan.far && plan.clear < MARGIN * 0.8 && this.buffer > 0) return;
    if (plan.clear >= -0.06 && (plan.clear >= 0 || !plan.far)) {
      // Take off on the next hind-foot strike, or sooner if the gather would come too late.
      const wait = (1 - this.phase) / Math.max(this.strideHz, 1);
      this.gather = Math.min(wait, 0.06);
      this.buffer = 0; this.balk = null;
    } else if (plan.far) {
      if (this.buffer <= 0) this.emit({ kind: 'tooEarly', ob: f.ob.i });
    } else {
      this.buffer = 0;
      if (this.balk) this.balk.reason = 'toolate';
      else if (this.cool <= 0) this.balk = { ob: f.ob.i, reason: 'toolate' };
    }
  }

  private vyMax(latUse: number) { return this.b.maxVy * (0.94 + 0.06 * this.reserve) * (1 - 0.22 * clamp01(latUse) ** 2); }

  private takeoff(vIn: number, latUse: number) {
    const f = this.focus;
    const v = Math.max(vIn, 2.2);
    const yaw = this.yaw;
    let vy = 1.2, T = (2 * vy) / G, rev = false, ob = -1, push = 0;
    if (f && isJump(f.ob.def.type)) {
      const g = this.jumpGeometry(f, v * 0.95);
      const plan = planJump(this.b, g.els, Math.max(0, g.dist), g.vn, this.vyMax(latUse));
      const ideal = idealTakeoff(this.b, g.els, g.vn);
      // Over-excited dogs jump flat.
      vy = plan.vy - 0.34 * this.excess; T = (2 * vy) / G; rev = f.rev; ob = f.ob.i;
      const t = Math.max(0.12, (g.dist + (g.els.at(-1)!.dx - g.els[0].dx) / 2) / g.vn);
      push = clamp(-g.sideAt / t, -1.1, 1.1);
      const off = (g.dist - ideal) / Math.max(1, ideal);
      this.emit({ kind: 'takeoff', ob, d: g.dist, ideal, rating: off > 0.38 ? 'early' : off < -0.36 ? 'late' : 'good', vy });
    }
    const keep = 0.97 - 0.07 * (vy / this.b.maxVy) ** 2;
    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    this.vx = fx * v * keep; this.vz = fz * v * keep; this.vy = vy;
    if (f) { this.vx += -Math.sin(f.pose.yaw) * push; this.vz += Math.cos(f.pose.yaw) * push; }
    this.mode = 'air'; this.balk = null;
    this.air = { t: 0, T, v: v * keep, ob, rev, tuck: ob >= 0, knocked: new Set(), crossed: new Map() };
  }

  /** Current paw clearance heights, shared by collision and drawing. */
  pawLift(off: number) {
    const a = this.air;
    if (!a) return 0;
    return a.tuck ? this.b.leg * 0.5 * smooth(a.t / 0.13) * smooth((a.T - a.t) / 0.13) + off * Math.sin(this.pitch) : 0;
  }

  private fly(dt: number, c: Controls) {
    const a = this.air!;
    const px = this.x, pz = this.z;
    a.t += dt;
    const drag = (0.5 * 1.2 * 0.05 * this.speed) / this.b.mass;
    this.vx -= this.vx * drag * dt; this.vz -= this.vz * drag * dt;
    this.vy -= G * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
    // Nothing to push against: the dog can turn its body for the landing, not its path.
    this.yaw = wrap(this.yaw + this.steer * 0.95 * dt);
    this.bend += (this.steer * 0.35 - this.bend) * Math.min(1, dt * 8);
    this.lean += (this.steer * 0.12 - this.lean) * Math.min(1, dt * 8);
    this.pitch = flightPitch(this.vy, this.speed);
    this.phase = 0.25;
    this.flightHits(px, pz);
    void c;
    if (this.y <= 0 && this.vy < 0) this.land();
  }

  private flightHits(px: number, pz: number) {
    const a = this.air!;
    for (const ob of this.world.obs) {
      if (!isJump(ob.def.type)) continue;
      const now = toLocal(ob.pose, this.x, this.z);
      if (Math.abs(now.along) > 2.5 || Math.abs(now.side) > 1.6) continue;
      const was = toLocal(ob.pose, px, pz);
      const dir = Math.sign(now.along - was.along) || 1;
      const face = Math.cos(wrap(this.yaw - ob.pose.yaw));
      const inside = Math.abs(now.side) < SPEC.barLength / 2 - 0.02;
      const last = dir > 0 ? ob.els.length - 1 : 0, first = dir > 0 ? 0 : ob.els.length - 1;
      bodyOffsets(this.b).forEach((off, j) => {
        for (let e = 0; e < ob.els.length; e++) {
          const el = ob.els[e], at = off * face;
          const d0 = was.along + at - el.dx, d1 = now.along + at - el.dx;
          if (d0 * d1 > 0 || d0 === d1) continue;
          if (inside) {
            const y = this.y + this.pawLift(off);
            if (el.kind === 'tire') this.tireHit(ob, now.side, y, el.top);
            else if (ob.up[e] && y < el.top - 0.012) this.knock(ob, e, now.side);
            else if (ob.up[e] && y < el.top + 0.012) this.emit({ kind: 'tick', ob: ob.i });
          }
          if (j === 0 && e === first && inside) { this.emit({ kind: 'cross', ob: ob.i, rev: dir < 0 }); a.crossed.set(ob.i, false); }
          if (j === 2 && e === last && a.crossed.get(ob.i) === false) this.finishJump(ob, dir < 0);
        }
      });
    }
  }

  private knock(ob: ObState, e: number, side: number) {
    this.world.knock(ob, e, side, { x: this.vx, y: this.vy, z: this.vz });
    this.emit({ kind: 'knock', ob: ob.i, el: e });
    this.air?.knocked.add(ob.i);
    // Momentum lost to a half-kilo bar is small but real.
    const k = 1 - 0.3 * 0.55 / (this.b.mass + 0.55);
    this.vx *= k; this.vz *= k;
  }

  private tireHit(ob: ObState, side: number, y: number, bottom: number) {
    const room = SPEC.tireInner - this.b.width / 2;
    const centre = bottom + SPEC.tireInner;
    const bodyMid = y + this.b.leg * 0.5 + (this.b.withers - this.b.leg) * 0.5;
    const over = Math.max(Math.abs(side) - room, bottom - 0.01 - y, bodyMid - centre - SPEC.tireInner * 0.75);
    if (over <= 0) return;
    const was = ob.broken;
    this.world.hitTire(ob, 18 + over * 700);
    if (ob.broken && !was) { this.emit({ kind: 'knock', ob: ob.i, el: 0 }); this.air?.knocked.add(ob.i); this.vx *= 0.9; this.vz *= 0.9; }
    else if (!was) this.emit({ kind: 'tick', ob: ob.i });
  }

  private finishJump(ob: ObState, rev: boolean) {
    const a = this.air;
    a?.crossed.set(ob.i, true);
    const t = ob.def.type;
    const fail: FailReason | undefined = a?.knocked.has(ob.i) ? (t === 'tire' ? 'tire' : t === 'broad' ? 'planks' : 'bar') : undefined;
    this.emit({ kind: 'jumped', ob: ob.i, rev, fail });
  }

  private land() {
    const a = this.air!;
    // Came down in the middle of an obstacle: whatever is still ahead gets hit.
    for (const [i, done] of a.crossed) {
      if (done) continue;
      const ob = this.world.obs[i], l = toLocal(ob.pose, this.x, this.z);
      const rev = Math.cos(wrap(this.yaw - ob.pose.yaw)) < 0;
      ob.els.forEach((el, e) => { if (ob.up[e] && (rev ? el.dx < l.along + 0.1 : el.dx > l.along - 0.1)) { if (el.kind === 'tire') this.world.hitTire(ob, 200); else this.knock(ob, e, l.side); a.knocked.add(i); } });
      this.finishJump(ob, rev);
    }
    const hard = clamp01(-this.vy / this.b.maxVy);
    this.y = 0; this.vy = 0;
    const k = 0.985 - 0.055 * hard * hard;
    this.vx *= k; this.vz *= k;
    this.mode = 'run'; this.air = null; this.phase = 0.5; this.cool = Math.max(this.cool, 0.05);
    this.emit({ kind: 'land', hard });
  }

  // ------------------------------------------------------------ contact with equipment

  private groundTouches(px: number, pz: number) {
    for (const ob of this.world.obs) {
      const t = ob.def.type;
      if (t === 'broad') {
        const l = toLocal(ob.pose, this.x, this.z), reach = ob.els.at(-1)!.dx + 0.1;
        if (Math.abs(l.along) < reach && Math.abs(l.side) < SPEC.barLength / 2 && ob.up.some(Boolean)) {
          ob.els.forEach((_, e) => { if (ob.up[e]) this.knock(ob, e, l.side); });
          this.emit({ kind: 'jumped', ob: ob.i, rev: Math.cos(this.yaw - ob.pose.yaw) < 0, fail: 'planks' });
        }
      } else if (t === 'weave' && ob.i === this.next) {
        // Passing pole 1 on the wrong side, or too fast to bend in, is an incorrect entry.
        const a = toLocal(ob.pose, this.x, this.z), b0 = toLocal(ob.pose, px, pz);
        const facing = Math.cos(this.yaw - ob.pose.yaw) > 0.3;
        if (facing && b0.along < 0.1 && a.along >= 0.1 && Math.abs(a.side) < 1.3 && this.missLatch !== ob.i) {
          this.missLatch = ob.i;
          this.emit({ kind: 'refuse', ob: ob.i, reason: a.side < -0.1 ? 'weaveside' : 'weavefast' });
        }
        if (a.along < -0.8) this.missLatch = -1;
      }
    }
  }

  private collide() {
    const r = this.b.width / 2 + 0.07;
    const ex = RING.hx - 0.3, ez = RING.hz - 0.3;
    if (Math.abs(this.x) > ex) { this.x = Math.sign(this.x) * ex; this.vx = 0; }
    if (Math.abs(this.z) > ez) { this.z = Math.sign(this.z) * ez; this.vz = 0; }
    for (const s of this.world.solids) {
      let nx: number, nz: number, depth: number;
      if (s.kind === 'circle') {
        const dx = this.x - s.x, dz = this.z - s.z, d = Math.hypot(dx, dz);
        depth = r + s.r - d;
        if (depth <= 0 || d < 1e-6) continue;
        nx = dx / d; nz = dz / d;
      } else {
        if (s.barsOf !== undefined && !this.world.obs[s.barsOf].up.some(Boolean)) continue;
        const reach = s.barsOf !== undefined ? this.b.body / 2 : r;
        const l = toLocal(s.pose, this.x, this.z);
        const ox = s.hl + reach - Math.abs(l.along), oz = s.hw + (s.barsOf !== undefined ? 0 : r) - Math.abs(l.side);
        if (ox <= 0 || oz <= 0) continue;
        const along = ox < oz;
        depth = Math.min(ox, oz);
        const n = along ? toWorld({ x: 0, z: 0, yaw: s.pose.yaw }, Math.sign(l.along) || 1, 0) : toWorld({ x: 0, z: 0, yaw: s.pose.yaw }, 0, Math.sign(l.side) || 1);
        nx = n.x; nz = n.z;
      }
      this.x += nx * depth; this.z += nz * depth;
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) {
        this.vx -= vn * nx; this.vz -= vn * nz;
        if (vn < -1.8) this.emit({ kind: 'bump', ob: s.ob });
        if (vn < -3 && s.kind === 'box' && s.barsOf !== undefined) {
          const ob = this.world.obs[s.barsOf], l = toLocal(ob.pose, this.x, this.z);
          ob.els.forEach((el, e) => { if (el.kind !== 'tire') this.knock(ob, e, l.side); });
        }
      }
    }
  }

  // ------------------------------------------------------------ contacts, tunnels and weaves

  private tryMount(v: number) {
    for (const ob of this.world.obs) {
      const t = ob.def.type;
      if (isJump(t)) continue;
      const dx = ob.pose.x - this.x, dz = ob.pose.z - this.z;
      if (dx * dx + dz * dz > 200) continue;
      if (t === 'weave') {
        const l = toLocal(ob.pose, this.x, this.z), err = wrap(this.yaw - ob.pose.yaw);
        const ok = l.along > -0.5 && l.along < 0.12 && l.side > -0.16 && l.side < 0.8 && Math.abs(err + 0.15) < 1.05;
        if (ok && v > 0.4 && v < 1.8 * weaveSpeed(this.b)) return this.mount(ob, false, Math.max(0, l.along), l.side, Math.min(v, 1.35 * weaveSpeed(this.b)));
        continue;
      }
      for (const rev of t === 'seesaw' ? [false] : [false, true]) {
        const a = this.approachTo(ob, rev);
        const hw = t === 'tunnel' ? SPEC.tunnelRadius + 0.08 : t === 'aframe' ? SPEC.aWidth / 2 : SPEC.plankWidth / 2 + 0.2;
        const maxErr = t === 'tunnel' ? 1.1 : t === 'aframe' ? 0.95 : 0.7;
        if (a.along > -0.3 && a.along < 0.4 && Math.abs(a.side) < hw && Math.abs(a.err) < maxErr && v > 0.3)
          return this.mount(ob, rev, Math.max(0, a.along), a.side, v * Math.cos(a.err));
      }
    }
    return false;
  }

  private mount(ob: ObState, rev: boolean, s: number, lat: number, v: number) {
    this.mode = 'rail'; this.balk = null; this.gather = -1; this.buffer = 0;
    this.rail = {
      ob: ob.i, rev, s, L: railLength(ob.def), lat, v, latch: Math.abs(this.steer) > 0.15, off: 0, float: null,
      zone: false, flew: false, landed: false, strain: 0, pole: 0, t: 0, lat0: lat,
    };
    this.emit({ kind: 'mount', ob: ob.i, rev });
    return true;
  }

  private sample(ob: ObState, r: Rail) {
    const p = railPoint(ob.def, r.rev ? r.L - r.s : r.s, this.world.h, ob.tilt);
    return r.rev ? { ...p, yaw: wrap(p.yaw + Math.PI), slope: -p.slope } : p;
  }

  private onRail(dt: number, c: Controls) {
    const r = this.rail!, ob = this.world.obs[r.ob], t = ob.def.type, b = this.b;
    r.t += dt;
    const p0 = this.sample(ob, r);
    if (r.latch && Math.abs(c.steer) < 0.1) r.latch = false;
    const steer = r.latch ? 0 : this.steer;

    // Pace
    const top = this.top;
    let target: number;
    if (t === 'weave') {
      const vw = weaveSpeed(b);
      target = vw * (c.drive ? 1.04 : c.collect ? 0.6 : 0.86);
      r.strain = Math.max(0, r.strain + dt * (c.drive ? 0.66 * (1 + 0.3 * this.excess) : c.collect ? -0.8 : -0.4));
    } else if (t === 'tunnel') {
      const squeeze = b.withers > 0.5 ? 0.9 : 1;
      target = top * squeeze * (c.drive ? 0.95 : c.collect ? 0.45 : 0.8);
      if (ob.def.bend) target = Math.min(target, Math.sqrt(2 * G * (ob.def.length! / Math.abs((ob.def.bend * Math.PI) / 180))));
    } else {
      const f = t === 'aframe' ? [0.5, 0.76, 0.25] : t === 'dogwalk' ? [0.56, 0.8, 0.28] : [0.42, 0.6, 0.2];
      target = top * (c.drive ? f[1] : c.collect ? f[2] : f[0]);
      if (t === 'seesaw' && !r.landed && !c.drive) {
        // Trained behaviour: run to the end of the board and ride it down.
        const stop = r.L - 0.3 - b.body * 0.4;
        target = Math.min(target, r.s < stop ? Math.sqrt(2 * 4 * (stop - r.s)) : 0);
      }
    }

    // Gravity along the slope, with limited drive power uphill and limited grip downhill.
    const along = G * Math.sin(p0.slope), normal = G * Math.cos(p0.slope);
    if (r.float) {
      r.float.t += dt;
      if (r.float.t >= r.float.T) r.float = null;
      r.flew = r.s > r.L - SPEC.contact * 0.6;
    } else {
      const motor = Math.min(b.accel + 2, b.power / Math.max(r.v, 1));
      const req = clamp((target - r.v) * 6 + along, -1.2 * b.grip * normal, motor);
      r.v = Math.max(0, r.v + (req - along) * dt);
    }
    const s0 = r.s;
    r.s += r.v * dt;

    // Cresting: the surface drops away faster than gravity can follow, so the dog floats.
    if (t === 'aframe' || t === 'dogwalk') {
      const L = t === 'aframe' ? SPEC.aPanel : SPEC.dwSection;
      for (const edge of t === 'aframe' ? [L] : [L, 2 * L]) if (s0 < edge && r.s >= edge) {
        const drop = p0.slope - this.sample(ob, r).slope;
        const hold = c.drive ? 0.35 : c.collect ? 2.6 : 1.7;
        const v0 = r.v * Math.sin(drop), g = G * (1 + hold);
        if ((2 * v0) / g > 0.08) r.float = { t: 0, T: (2 * v0) / g, v0, g };
      }
    }

    this.chop = isContact(t) && !c.drive && p0.slope < 0;
    // Sideways: training keeps the dog centred; steering hard enough walks it off the edge.
    if (t === 'weave') this.weaveLine(ob, r, steer, dt);
    else if (t === 'tunnel') r.lat += (clamp(-r.v * r.v * 0.004 * Math.sign(ob.def.bend ?? 0), -0.1, 0.1) - r.lat) * Math.min(1, dt * 6);
    else {
      r.lat += (steer * 1.15 - 3.2 * r.lat) * dt;
      const edge = (t === 'aframe' ? SPEC.aWidth : SPEC.plankWidth) / 2 + 0.09;
      if (Math.abs(r.lat) > edge && r.t > 0.5) return this.leaveRail(ob, r, 'fell');
    }
    if (this.mode !== 'rail') return;

    const p = this.sample(ob, r);
    const lift = r.float ? Math.max(0, r.float.v0 * r.float.t - 0.5 * r.float.g * r.float.t ** 2) : 0;
    const w = toWorld({ x: p.x, z: p.z, yaw: p.yaw }, 0, r.lat);
    this.x = w.x; this.z = w.z; this.y = p.y + lift;
    const wig = t === 'weave' ? Math.atan(this.weaveSlope(r)) * Math.min(1, r.t * 5) : 0;
    const want = p.yaw + wig * 0.8;
    this.yaw = wrap(this.yaw + wrap(want - this.yaw) * Math.min(1, dt * (t === 'tunnel' || t === 'weave' ? 30 : 16)));
    this.pitch += (p.slope - this.pitch) * Math.min(1, dt * 16);
    this.bend += ((t === 'weave' ? -Math.cos((Math.PI * r.s) / SPEC.poleGap) * 0.5 : steer * 0.15) - this.bend) * Math.min(1, dt * 18);
    this.lean += ((t === 'tunnel' && ob.def.bend ? 0.4 * Math.sign(ob.def.bend) * (r.rev ? -1 : 1) : 0) - this.lean) * Math.min(1, dt * 8);
    const cs = Math.cos(p.slope);
    this.vx = Math.cos(p.yaw) * r.v * cs; this.vz = Math.sin(p.yaw) * r.v * cs; this.vy = 0;

    // Leaving early: a fired-up dog driven down the ramp launches from above the yellow.
    if ((t === 'aframe' || t === 'dogwalk') && p.slope < 0 && !r.zone && !r.float) {
      const toZone = r.L - SPEC.contact - (r.s + b.body / 2);
      if (toZone < 0.12 && c.drive && r.v > 0.6 * top && this.arousal > 0.5) return this.leaveRail(ob, r, 'leapt');
    }
    if (r.s >= r.L) {
      if (t === 'seesaw' && !r.landed && ob.tilt < seesawRest - 0.04) return this.leaveRail(ob, r, 'flyoff');
      this.leaveRail(ob, r, isContact(t) && !r.zone && t !== 'seesaw' ? (r.flew ? 'crest' : 'contact') : undefined);
    }
  }

  private weaveSlope(r: Rail) { return (-this.weaveAmp() * Math.PI / SPEC.poleGap) * Math.sin((Math.PI * r.s) / SPEC.poleGap); }
  private weaveAmp() { return 0.07 + this.b.width * 0.35; }

  private weaveLine(ob: ObState, r: Rail, steer: number, dt: number) {
    const line = this.weaveAmp() * Math.cos((Math.PI * r.s) / SPEC.poleGap);
    r.lat = lerp(r.lat0, line, smooth(r.t / 0.22));
    const pole = Math.floor(r.s / SPEC.poleGap);
    if (pole > r.pole) {
      r.pole = pole;
      if (pole < SPEC.poles) { ob.flexV[pole] += (pole % 2 ? 1 : -1) * r.v * 1.1; this.emit({ kind: 'pole', ob: ob.i, i: pole }); }
    }
    r.off = Math.abs(steer) > 0.6 ? r.off + dt : 0;
    if (r.strain > 1 || r.off > 0.3) {
      this.emit({ kind: 'refuse', ob: ob.i, reason: r.strain > 1 ? 'weavepop' : 'weavesteer' });
      const out = Math.sign(r.lat) || 1;
      this.mode = 'run'; this.rail = null; this.arousal = Math.min(this.arousal, 0.65);
      const w = toWorld({ x: this.x, z: this.z, yaw: ob.pose.yaw }, 0, out * 0.3);
      this.x = w.x; this.z = w.z; this.missLatch = ob.i;
    }
  }

  private leaveRail(ob: ObState, r: Rail, fail?: FailReason) {
    this.emit({ kind: 'railDone', ob: ob.i, rev: r.rev, fail });
    const airborne = this.y > 0.12;
    this.rail = null; this.chop = false;
    if (!airborne) { this.mode = 'run'; this.y = 0; return; }
    if (fail === 'fell') {
      const s = Math.sign(r.lat);
      this.vx += -Math.sin(this.yaw) * s * 1.1; this.vz += Math.cos(this.yaw) * s * 1.1;
    }
    this.vy = fail === 'leapt' ? 1.1 : fail === 'flyoff' ? 0.4 : 0.3;
    this.mode = 'air';
    const T = (this.vy + Math.sqrt(this.vy ** 2 + 2 * G * this.y)) / G;
    this.air = { t: 0, T, v: this.speed, ob: -1, rev: false, tuck: false, knocked: new Set(), crossed: new Map() };
  }

  /** Board touched down under the dog. */
  onBang(ob: number) { if (this.rail?.ob === ob && this.world.obs[ob].tilt > 0) this.rail.landed = true; }

  seesawLoad() {
    const r = this.rail;
    if (!r || this.world.obs[r.ob].def.type !== 'seesaw') return null;
    return { ob: r.ob, r: r.s - SPEC.seesawLength / 2 };
  }

  // ------------------------------------------------------------ footfalls

  private gait(dt: number) {
    const v = Math.abs(this.forward);
    if (v < 0.15) { this.phase += (0.0 - this.phase) * Math.min(1, dt * 4); return; }
    const before = this.phase;
    this.phase += this.strideHz * dt;
    const front = before < 0.5 && this.phase >= 0.5, hind = this.phase >= 1;
    if (hind) this.phase -= 1;
    if (!(front || hind)) return;
    const r = this.rail;
    if (r) {
      if (r.float) return;
      const ob = this.world.obs[r.ob];
      const foot = r.s + (front ? this.b.body / 2 + 0.08 : -this.b.body / 2);
      if (isContact(ob.def.type) && !r.zone && foot >= r.L - SPEC.contact && foot <= r.L && (ob.def.type !== 'seesaw' || r.landed)) {
        r.zone = true; this.emit({ kind: 'contactHit', ob: r.ob });
      }
    }
    this.emit({ kind: 'step', front });
  }
}
