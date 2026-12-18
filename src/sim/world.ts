// Obstacle state. Knocked equipment becomes Rapier rigid bodies; the seesaw and tire are
// one-degree-of-freedom bodies integrated here so their torque balance is explicit and testable.
import RAPIER from '@dimforge/rapier3d-compat';
import { COURSE, SPEC, buildSolids, defPose, isJump, jumpElements, seesawRest, type JumpEl, type ObDef, type Solid } from './course.ts';
import type { HeightClass } from './breeds.ts';
import { G, approach, clamp, toWorld, type Pose } from './math.ts';

export const initPhysics = () => RAPIER.init();

export const SEESAW = { mass: 14, imbalance: 6, friction: 2, restitution: 0.12 };
const SEESAW_I = (SEESAW.mass * SPEC.seesawLength ** 2) / 12;

/** Advance a seesaw by dt with `mass` kg standing `r` metres past the pivot. Returns true on ground impact. */
export function stepSeesaw(s: { tilt: number; tiltV: number }, mass: number, r: number, dt: number): boolean {
  const drive = mass * G * r * Math.cos(s.tilt) - SEESAW.imbalance;
  const resting = Math.abs(s.tiltV) < 1e-3;
  const atStop = (s.tilt <= -seesawRest + 1e-4 && drive < 0) || (s.tilt >= seesawRest - 1e-4 && drive > 0);
  if (resting && (atStop || Math.abs(drive) < SEESAW.friction)) { s.tiltV = 0; return false; }
  const friction = -Math.sign(resting ? drive : s.tiltV) * SEESAW.friction;
  s.tiltV += ((drive + friction) / (SEESAW_I + mass * r * r)) * dt;
  s.tilt += s.tiltV * dt;
  if (Math.abs(s.tilt) >= seesawRest) {
    s.tilt = clamp(s.tilt, -seesawRest, seesawRest);
    const hit = Math.abs(s.tiltV) > 0.25;
    s.tiltV = Math.abs(s.tiltV) > 0.5 ? -s.tiltV * SEESAW.restitution : 0;
    return hit;
  }
  return false;
}

export interface Loose { body: RAPIER.RigidBody; half: number }

export class ObState {
  readonly def: ObDef;
  readonly i: number;
  readonly pose: Pose;
  readonly els: JumpEl[];
  up: boolean[];
  loose: (Loose | null)[];
  tilt = -seesawRest;
  tiltV = 0;
  /** Tire: swing angle about the top mount, and how far the halves have split (0..1). */
  swing = 0;
  swingV = 0;
  split = 0;
  splitV = 0;
  broken = false;
  flex: Float32Array;
  flexV: Float32Array;
  constructor(def: ObDef, i: number, h: HeightClass) {
    this.def = def;
    this.i = i;
    this.pose = defPose(def);
    this.els = jumpElements(def.type, h);
    this.up = this.els.map(() => true);
    this.loose = this.els.map(() => null);
    this.flex = new Float32Array(def.type === 'weave' ? SPEC.poles : 0);
    this.flexV = new Float32Array(this.flex.length);
  }
  get standing() { return this.up.every(Boolean) && !this.broken; }
}

export class World {
  readonly h: HeightClass;
  readonly obs: ObState[];
  readonly solids: Solid[];
  private phys: RAPIER.World;
  private dogBody: RAPIER.RigidBody;
  private active = 0;

  constructor(h: HeightClass, defs = COURSE) {
    this.h = h;
    this.obs = defs.map((d, i) => new ObState(d, i, h));
    this.solids = buildSolids(h, defs);
    this.phys = new RAPIER.World({ x: 0, y: -G, z: 0 });
    this.phys.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.8).setRestitution(0.25));
    this.dogBody = this.phys.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -5, 0));
    this.phys.createCollider(RAPIER.ColliderDesc.ball(0.14), this.dogBody);
  }

  dispose() { this.phys.free(); }

  /** Knock an element off its cups, carrying momentum from the paw that hit it. */
  knock(ob: ObState, el: number, side: number, v: { x: number; y: number; z: number }) {
    if (!ob.up[el]) return;
    ob.up[el] = false;
    const e = ob.els[el];
    if (e.kind === 'tire') return;
    const plank = e.kind === 'plank', panel = e.kind === 'panel';
    const half = SPEC.barLength / 2;
    const at = toWorld(ob.pose, e.dx, 0);
    const q = -ob.pose.yaw / 2;
    const y = plank ? e.top - 0.03 : panel ? e.top - 0.05 : e.top - SPEC.barRadius;
    const body = this.phys.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, y, at.z).setRotation({ x: 0, y: Math.sin(q), z: 0, w: Math.cos(q) }).setAngularDamping(0.4).setLinearDamping(0.1),
    );
    const shape = plank
      ? RAPIER.ColliderDesc.cuboid(0.1, 0.02, half)
      : panel
        ? RAPIER.ColliderDesc.cuboid(0.0125, 0.045, half)
        : RAPIER.ColliderDesc.cuboid(SPEC.barRadius, SPEC.barRadius, half).setRestitution(0.3);
    this.phys.createCollider(shape.setMass(plank ? 1.6 : panel ? 1.1 : 0.55).setFriction(0.6), body);
    // A paw brushing the bar passes on only part of its speed, off-centre, so the bar tumbles.
    const k = plank ? 0.12 : 0.3;
    body.setLinvel({ x: v.x * k, y: Math.max(0.5, v.y * 0.3), z: v.z * k }, true);
    const arm = clamp(side / half, -1, 1);
    body.setAngvel({ x: arm * 1.5 * Math.cos(ob.pose.yaw), y: -arm * 2.2 - 0.3, z: arm * 1.5 * Math.sin(ob.pose.yaw) }, true);
    ob.loose[el] = { body, half };
    this.active = 8;
  }

  hitTire(ob: ObState, force: number) {
    ob.swingV += clamp(force / 120, 0.3, 4);
    // The halves are held together by an 18 lb (80 N) breakaway.
    if (force > 80 && !ob.broken) { ob.broken = true; ob.up[0] = false; ob.splitV = 5; }
  }

  step(dt: number, dog: { x: number; y: number; z: number; mass: number }, load: { ob: number; r: number } | null): number {
    let bang = -1;
    for (const ob of this.obs) {
      const t = ob.def.type;
      if (t === 'seesaw') {
        const on = load && load.ob === ob.i;
        if (stepSeesaw(ob, on ? dog.mass : 0, on ? load.r : 0, dt)) bang = ob.i;
      } else if (t === 'tire') {
        ob.swingV += (-(G / 0.6) * Math.sin(ob.swing) - 1.8 * ob.swingV) * dt;
        ob.swing = clamp(ob.swing + ob.swingV * dt, -0.9, 0.9);
        if (ob.broken) {
          ob.splitV += (-9 * (ob.split - 0.75) - 3 * ob.splitV) * dt;
          ob.split = clamp(ob.split + ob.splitV * dt, 0, 1);
        }
      } else if (t === 'weave') {
        for (let i = 0; i < ob.flex.length; i++) {
          ob.flexV[i] += (-900 * ob.flex[i] - 9 * ob.flexV[i]) * dt;
          ob.flex[i] += ob.flexV[i] * dt;
        }
      }
    }
    if (this.active > 0) {
      this.active = approach(this.active, 0, dt);
      this.dogBody.setNextKinematicTranslation({ x: dog.x, y: dog.y + 0.16, z: dog.z });
      this.phys.timestep = dt;
      this.phys.step();
    }
    return bang;
  }
}

export const jumpHalf = SPEC.barLength / 2;
export { isJump };
