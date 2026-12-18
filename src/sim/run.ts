import { COURSE, START, buildPath, courseLength, type PathPoint } from './course.ts';
import { standardCourseTime, type Breed, type HeightClass } from './breeds.ts';
import { Dog, type Controls } from './dog.ts';
import type { SimEvent } from './events.ts';
import { Handler } from './handler.ts';
import { Judge } from './judge.ts';
import type { Pose } from './math.ts';
import { World } from './world.ts';

/** The simulation always advances in these steps, whatever the display is doing. */
export const DT = 1 / 120;
export const REC_HZ = 30;
/** One recorded ghost frame: x, y, z, yaw, pitch, gait phase, bend, airborne tuck. */
export type Frame = [number, number, number, number, number, number, number, number];

const paths = new Map<HeightClass, PathPoint[]>();
export function pathFor(h: HeightClass) {
  let p = paths.get(h);
  if (!p) paths.set(h, (p = buildPath(h)));
  return p;
}
export const sctFor = (h: HeightClass) => standardCourseTime(h, courseLength(pathFor(h)));

export class Run {
  readonly breed: Breed;
  readonly world: World;
  readonly dog: Dog;
  readonly judge: Judge;
  readonly handler: Handler;
  time = 0;
  going = false;
  frames: Frame[] = [];
  /** Frame index at which the judged clock started, so ghosts line up. */
  startFrame = 0;
  private tick = 0;

  constructor(breed: Breed, from: Pose = START, first = 0) {
    this.breed = breed;
    this.world = new World(breed.heightClass);
    this.dog = new Dog(breed, this.world, from);
    this.judge = new Judge(COURSE, sctFor(breed.heightClass));
    this.judge.expected = first;
    this.dog.next = first;
    this.handler = new Handler(this.world.solids);
  }

  go() { this.going = true; this.dog.release(); }
  dispose() { this.world.dispose(); }

  step(c: Controls): SimEvent[] {
    const { dog, world, judge, handler } = this;
    this.time += DT;
    dog.next = judge.expected;
    dog.aid = handler.aid;
    dog.step(DT, c);
    const bang = world.step(DT, { x: dog.x, y: dog.y, z: dog.z, mass: dog.b.mass }, dog.seesawLoad());
    if (bang >= 0) { dog.onBang(bang); dog.events.push({ kind: 'bang', ob: bang }); }
    const events = dog.events;
    dog.events = [];
    const was = judge.running;
    for (const e of events) judge.handle(e);
    if (this.going) judge.step(DT, dog);
    if (judge.running && !was) this.startFrame = this.frames.length;
    handler.step(DT, dog, judge.expected, this.going);
    if (this.going && this.tick++ % (1 / DT / REC_HZ) === 0) this.frames.push(this.frame());
    return events;
  }

  private frame(): Frame {
    const d = this.dog, q = (v: number) => Math.round(v * 1000) / 1000;
    return [q(d.x), q(d.y), q(d.z), q(d.yaw), q(d.pitch), q(d.phase), q(d.bend), q(d.air ? d.pawLift(0) : 0)];
  }
}
