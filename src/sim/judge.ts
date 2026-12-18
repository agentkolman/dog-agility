// Master Standard judging: AKC Regulations ch. 5 and ch. 6 s. 5.
import { defPose, entryPose, isJump, LABEL, SPEC, type ObDef } from './course.ts';
import type { FailReason, RefusalReason, SimEvent } from './events.ts';
import { toLocal } from './math.ts';

export type Mark = 'R' | 'W' | 'F' | 'E' | 'T';
export interface Call { mark: Mark; ob: number; t: number; why: string; fix: string }

const REFUSAL: Record<RefusalReason, [string, string]> = {
  nocue: ['No take-off cue', 'Press Jump before the dog has to plant its feet.'],
  toolate: ['Too close to take off', 'Jump a stride sooner.'],
  runout: ['Ran past the obstacle', 'Collect earlier so the turn fits.'],
  weavefast: ['Too fast into the poles', 'Let go of Drive before the first pole.'],
  weaveside: ['Wrong side of pole 1', 'Enter with the first pole at the dog’s left shoulder.'],
  weavepop: ['Popped out of the poles', 'Pulse Drive. Holding it breaks the rhythm.'],
  weavesteer: ['Steered out of the poles', 'Leave the steering alone once the dog is weaving.'],
};
const FAIL: Record<FailReason, [string, string]> = {
  bar: ['Bar down', 'Take off squarely, a little later, with less excitement.'],
  tire: ['Tire broke open', 'Line up with the centre and jump from closer in.'],
  planks: ['Broad jump not cleared', 'Carry more speed and take off near the first board.'],
  contact: ['Missed the yellow contact', 'Ease off Drive on the down ramp.'],
  crest: ['Flew the peak past the yellow', 'Release Drive halfway up the A-frame.'],
  leapt: ['Leapt off above the yellow', 'Ease off Drive on the down ramp.'],
  flyoff: ['Left the seesaw before it landed', 'Release Drive past the pivot and ride it down.'],
  fell: ['Came off the side', 'Stop steering once the dog is on the board.'],
  poles: ['Weave poles not completed', 'Enter slower and let the dog find the rhythm.'],
  skipped: ['Obstacle skipped', 'Follow the numbers.'],
};

export class Judge {
  readonly defs: ObDef[];
  expected = 0;
  calls: Call[] = [];
  clock = 0;
  running = false;
  finished = false;
  excused = false;
  readonly sct: number;
  /** Called as marks happen, for the screen. */
  fresh: Call[] = [];
  splits: number[] = [];
  private wrongOpen = -1;
  private weaveTries = 0;
  private lastSide: { ob: number; along: number } | null = null;
  private runoutLatch = -1;
  private started = false;

  constructor(defs: ObDef[], sct: number) { this.defs = defs; this.sct = sct; }

  get maxTime() { return this.sct + 20; }
  count(m: Mark) { return this.calls.filter((c) => c.mark === m).length; }
  get timeFaults() { return 3 * Math.max(0, Math.floor(this.clock - this.sct)); }
  get score() { return Math.max(0, 100 - 5 * (this.count('R') + this.count('W')) - this.timeFaults); }
  /** Masters needs a perfect 100 with no failure to perform. */
  get qualified() { return this.finished && !this.excused && this.score === 100 && this.count('F') === 0; }

  private mark(mark: Mark, ob: number, why: string, fix: string) {
    const c = { mark, ob, t: this.clock, why, fix };
    this.calls.push(c); this.fresh.push(c);
  }

  private advance() {
    this.splits[this.expected] = this.clock;
    this.expected++; this.wrongOpen = -1; this.weaveTries = 0; this.lastSide = null; this.runoutLatch = -1;
  }

  private wrong(ob: number) {
    if (this.wrongOpen < 0) {
      this.wrongOpen = ob;
      this.mark('W', ob, `Wrong course: ${LABEL[this.defs[ob].type].toLowerCase()} ${this.defs[ob].n}`, `Number ${this.defs[this.expected].n} was next.`);
      return;
    }
    // Carried on from the wrong obstacle instead of going back: the skipped one is a failure.
    if (ob === this.wrongOpen + 1 && this.wrongOpen > this.expected) {
      this.mark('F', this.expected, ...FAIL.skipped);
      this.expected = ob + 1; this.wrongOpen = -1; this.lastSide = null;
    }
  }

  private start() { if (!this.started) { this.started = true; this.running = true; } }

  handle(e: SimEvent) {
    if (this.finished || this.excused) return;
    const last = this.defs.length - 1;
    switch (e.kind) {
      case 'cross':
        if (e.ob === 0) this.start();
        if (e.ob === last && this.expected === last && !e.rev) this.running = false;
        break;
      case 'jumped':
        if (e.ob !== this.expected || e.rev) { this.wrong(e.ob); break; }
        if (e.fail) this.mark('F', e.ob, ...FAIL[e.fail]);
        this.advance();
        if (e.ob === last) { this.running = false; this.finished = true; }
        break;
      case 'mount':
        if (e.ob !== this.expected || e.rev) this.wrong(e.ob);
        break;
      case 'railDone':
        if (e.ob !== this.expected || e.rev) break;
        if (e.fail) this.mark('F', e.ob, ...FAIL[e.fail]);
        this.advance();
        break;
      case 'refuse':
        if (e.ob !== this.expected) break;
        this.mark('R', e.ob, ...REFUSAL[e.reason]);
        this.runoutLatch = e.ob;
        if (this.defs[e.ob].type === 'weave' && ++this.weaveTries >= 3) {
          this.mark('F', e.ob, ...FAIL.poles); this.advance();
        }
        break;
    }
  }

  step(dt: number, dog: { x: number; z: number; yaw: number; mode: string; air: { ob: number } | null }) {
    if (this.running) {
      this.clock += dt;
      if (this.clock > this.maxTime) {
        this.running = false; this.excused = true;
        this.mark('E', this.expected, 'Time called', `The limit is ${this.maxTime} seconds.`);
      }
    }
    if (this.finished || this.excused || dog.mode === 'rail') { this.lastSide = null; return; }
    const o = this.defs[this.expected];
    const pose = o.type === 'weave' ? defPose(o) : entryPose(o);
    const l = toLocal(pose, dog.x, dog.z);
    // Passing the plane of the next obstacle without taking it is a run-out.
    const plane = isJump(o.type) ? 0.25 : 0.5;
    const prev = this.lastSide?.ob === this.expected ? this.lastSide.along : null;
    const clearOf = isJump(o.type) ? SPEC.barLength / 2 - 0.02 : o.type === 'weave' ? 1.3 : 0;
    if (prev !== null && prev < plane && l.along >= plane && Math.abs(l.side) < 4 && Math.abs(l.side) >= clearOf
      && Math.cos(dog.yaw - pose.yaw) > 0 && dog.air?.ob !== this.expected) {
      if (this.expected === 0) this.start();
      if (this.runoutLatch !== this.expected) {
        this.runoutLatch = this.expected;
        this.mark('R', this.expected, ...REFUSAL.runout);
      }
    }
    if (l.along < -1.2) this.runoutLatch = -1;
    this.lastSide = { ob: this.expected, along: l.along };
  }
}
