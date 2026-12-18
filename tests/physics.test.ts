import { beforeAll, describe, expect, it } from 'vitest';
import { BREEDS, breedById } from '../src/sim/breeds.ts';
import { COURSE, SPEC, buildPath, courseLength, gaps, isContact, isJump, jumpElements, seesawRest } from '../src/sim/course.ts';
import { Autopilot } from '../src/sim/autopilot.ts';
import { NO_INPUT, idealTakeoff, planJump, takeoffWindow, weaveSpeed } from '../src/sim/dog.ts';
import { G, IN, LB, YD } from '../src/sim/math.ts';
import { DT, Run, sctFor } from '../src/sim/run.ts';
import { initPhysics, stepSeesaw } from '../src/sim/world.ts';

beforeAll(() => initPhysics());

describe('course follows the AKC regulations', () => {
  const count = (t: string) => COURSE.filter((o) => o.type === t).length;
  it('has every obstacle the player asked for, in Master Standard quantities', () => {
    for (const t of ['aframe', 'dogwalk', 'seesaw', 'weave', 'tire', 'panel', 'broad', 'double', 'triple']) expect(count(t), t).toBe(1);
    expect(count('tunnel')).toBe(2);
    expect(count('bar')).toBeGreaterThan(0);
    expect(COURSE.length).toBe(20);
  });
  it('spaces obstacles legally', () => {
    for (const g of gaps()) {
      const spread = ['double', 'triple', 'broad'].includes(g.type);
      const min = spread ? 6.4 : isJump(g.type) ? 5.48 : 4.57;
      expect(g.metres, `${g.from}->${g.to}`).toBeGreaterThanOrEqual(min);
      expect(g.metres, `${g.from}->${g.to}`).toBeLessThanOrEqual(9.15);
    }
  });
  it('keeps contacts apart and at least half the jumps winged', () => {
    COURSE.forEach((o, i) => { if (i && isContact(o.type)) expect(isContact(COURSE[i - 1].type)).toBe(false); });
    const jumps = COURSE.filter((o) => isJump(o.type));
    expect(jumps.filter((o) => o.winged).length / jumps.length).toBeGreaterThanOrEqual(0.5);
  });
  it('sets spreads from the jump height', () => {
    const t = jumpElements('triple', 20);
    expect(t.map((e) => Math.round(e.top / IN))).toEqual([10, 15, 20]);
    expect((t[1].dx - t[0].dx) / IN).toBeCloseTo(10);
    const b = jumpElements('broad', 24);
    expect(b.length).toBe(4);
    expect((b[3].dx - b[0].dx) / IN + 8).toBeCloseTo(48);
    expect(jumpElements('tire', 20)[0].top / IN).toBeCloseTo(16);
  });
});

describe('physics', () => {
  it('drops the seesaw in under 3 s with 3 lb placed 12 in from the raised end', () => {
    const s = { tilt: -seesawRest, tiltV: 0 };
    let t = 0;
    while (!stepSeesaw(s, 3 * LB, SPEC.seesawLength / 2 - 12 * IN, DT) && t < 10) t += DT;
    expect(t).toBeGreaterThan(0.5);
    expect(t).toBeLessThan(3);
  });
  it('lets a heavy dog tip the seesaw faster than a light one', () => {
    const time = (m: number) => { const s = { tilt: -seesawRest, tiltV: 0 }; let t = 0; while (!stepSeesaw(s, m, 1.4, DT)) t += DT; return t; };
    expect(time(30)).toBeLessThan(time(3.6) * 0.75);
  });
  it('returns the empty seesaw to its start', () => {
    const s = { tilt: seesawRest, tiltV: 0 };
    for (let t = 0; t < 8; t += DT) stepSeesaw(s, 0, 0, DT);
    expect(s.tilt).toBeCloseTo(-seesawRest, 2);
  });
  it('gives every breed a usable take-off window at every jump', () => {
    for (const b of BREEDS) for (const o of COURSE.filter((x) => isJump(x.type))) {
      const v = 0.7 * b.topSpeed, w = takeoffWindow(b, jumpElements(o.type, b.heightClass), v);
      expect((w.far - w.near) / v, `${b.name} ${o.type}`).toBeGreaterThan(0.14);
    }
  });
  it('follows a ballistic arc', () => {
    const p = planJump(breedById('border'), jumpElements('bar', 20), 1.8, 6, 4.25);
    expect(p.T).toBeCloseTo((2 * p.vy) / G, 5);
    expect(p.clear).toBeGreaterThan(0.06);
  });
  it('cannot turn tighter than grip allows', () => {
    const b = breedById('border'), r = new Run(b, { x: 0, z: 3.5, yaw: 0 });
    r.go();
    for (let i = 0; i < 60; i++) r.step({ steer: 0, drive: 1, collect: 0, jump: false });
    let worst = 0;
    for (let i = 0; i < 60; i++) {
      const { vx, vz } = r.dog;
      r.step({ steer: 1, drive: 1, collect: 0, jump: false });
      if (r.dog.mode === 'run') worst = Math.max(worst, Math.hypot(r.dog.vx - vx, r.dog.vz - vz) / DT);
    }
    expect(worst).toBeLessThan(b.grip * G * 1.25 + 1);
    r.dispose();
  });
  it('weaves at believable speeds', () => {
    for (const b of BREEDS) { const t = (11 * SPEC.poleGap) / weaveSpeed(b); expect(t, b.name).toBeGreaterThan(1.9); expect(t, b.name).toBeLessThan(3.2); }
  });
});

export function autorun(id: Parameters<typeof breedById>[0], push = 0.85) {
  const r = new Run(breedById(id)), pilot = new Autopilot(r, push);
  for (let i = 0; i < 120; i++) r.step({ steer: 0, drive: 0, collect: 0, jump: false });
  r.go();
  while (!r.judge.finished && !r.judge.excused && r.time < 120) r.step(pilot.controls());
  return r;
}

describe('a full run', () => {
  for (const b of BREEDS) it(`${b.name} can run clean inside course time`, () => {
    const r = autorun(b.id);
    const log = r.judge.calls.map((c) => `${c.mark}@${COURSE[c.ob].n} ${c.why}`).join('; ');
    const yps = courseLength(buildPath(b.heightClass)) / YD / r.judge.clock;
    console.log(`${b.name}: ${r.judge.clock.toFixed(2)} s, ${yps.toFixed(2)} yps, SCT ${sctFor(b.heightClass)}, next ${r.judge.expected}, ${log || 'clean'}`);
    expect(log).toBe('');
    expect(r.judge.qualified).toBe(true);
    r.dispose();
  });
});

// ---------------------------------------------------------------- mistakes

import type { Controls } from '../src/sim/dog.ts';
import { offsetPose, rad, toLocal } from '../src/sim/math.ts';

/** Start 5 m back from obstacle `n` and drive it with a script. */
function attempt(n: number, script: (r: Run, pilot: Autopilot) => Partial<Controls>, id: Parameters<typeof breedById>[0] = 'border', seconds = 8) {
  const o = COURSE[n - 1];
  const r = new Run(breedById(id), offsetPose({ x: o.x, z: o.z, yaw: rad(o.deg) }, -5, o.type === 'weave' ? 0.35 : 0), n - 1);
  const pilot = new Autopilot(r);
  r.go();
  const kinds: string[] = [];
  for (let t = 0; t < seconds && r.judge.expected === n - 1; t += DT) {
    const base = { steer: 0, drive: 0, collect: 0, jump: false };
    for (const e of r.step({ ...base, ...script(r, pilot) })) kinds.push(e.kind);
  }
  const marks = r.judge.calls.map((c) => c.mark + ' ' + c.why);
  return { r, marks, kinds };
}

describe('mistakes draw the right call', () => {
  it('refuses a jump when the player gives no cue', () => {
    const { marks, kinds } = attempt(5, () => ({}));
    expect(marks[0]).toBe('R No take-off cue');
    expect(kinds).not.toContain('knock');
  });
  it('knocks the bar when an over-excited dog jumps flat', () => {
    const { marks } = attempt(5, (r, p) => { r.dog.arousal = 1; return { drive: 1, jump: p.controls().jump }; });
    expect(marks[0]).toBe('F Bar down');
  });
  it('misses the dog walk contact when driven off the down ramp', () => {
    const { marks } = attempt(6, () => ({ drive: 1 }));
    expect(marks.join()).toMatch(/F (Leapt off above the yellow|Missed the yellow contact)/);
  });
  it('flies off the seesaw when driven', () => {
    expect(attempt(9, () => ({ drive: 1 }), 'papillon').marks.join()).toContain('F Left the seesaw before it landed');
  });
  it('pops out of the weaves when Drive is held', () => {
    expect(attempt(15, (r) => ({ drive: r.dog.mode === 'rail' ? 1 : 0 })).marks.join()).toContain('Popped out of the poles');
  });
  it('comes off the dog walk when steered off', () => {
    expect(attempt(6, (r) => ({ steer: r.dog.mode === 'rail' && r.dog.rail!.t > 0.6 ? 1 : 0 })).marks.join()).toContain('F Came off the side');
  });
  it('calls a run-out when the dog passes the jump', () => {
    const { marks } = attempt(5, (r) => ({ steer: r.dog.yaw > 0 && r.time < 0.8 ? 1 : toLocal({ x: r.dog.x, z: r.dog.z, yaw: r.dog.yaw }, r.dog.x - 5, r.dog.z).side > 0.6 ? 1 : 0.3 }));
    expect(marks[0]).toMatch(/^R Ran past/);
  });
  it('lets a dog back up after a refusal and clear the jump', () => {
    for (const b of BREEDS) {
      const r = new Run(b); r.go();
      while (!r.judge.calls.length) r.step(NO_INPUT);
      for (let i = 0; i < 240; i++) r.step(NO_INPUT);
      expect(r.judge.calls.length, `${b.name} waits`).toBe(1);
      const els = jumpElements('bar', b.heightClass); let pressed = false;
      for (let i = 0; i < 1200 && r.judge.expected === 0; i++) {
        const { along } = toLocal(r.world.obs[0].pose, r.dog.x, r.dog.z);
        const jump = !pressed && i > 220 && r.dog.speed > 1 && -along < idealTakeoff(b, els, r.dog.speed) + 0.1;
        if (jump) pressed = true;
        r.step({ ...NO_INPUT, collect: i < 220 ? 1 : 0, jump });
      }
      expect(r.judge.calls.map((c) => c.mark), b.name).toEqual(['R']);
      expect(r.judge.expected, b.name).toBe(1);
      r.dispose();
    }
  });
  it('lets every breed complete every non-jump on training alone', () => {
    for (const b of BREEDS) for (const n of [4, 6, 9, 13, 15, 18]) {
      const { marks, r } = attempt(n, () => ({}), b.id, 12);
      expect(marks, `${b.name} at ${n}`).toEqual([]);
      expect(r.judge.expected, `${b.name} at ${n}`).toBe(n);
    }
  });
  it('gives the same result for the same inputs', () => {
    const a = autorun('sheltie'), b = autorun('sheltie');
    expect(a.judge.clock).toBe(b.judge.clock);
    expect(a.frames).toEqual(b.frames);
  });
  it('keeps the handler with the dog', () => {
    const r = new Run(breedById('border')), p = new Autopilot(r); r.go();
    let worst = 0;
    while (!r.judge.finished && r.time < 60) { r.step(p.controls()); worst = Math.max(worst, Math.hypot(r.handler.x - r.dog.x, r.handler.z - r.dog.z)); }
    expect(worst).toBeLessThan(11);
  });
});
