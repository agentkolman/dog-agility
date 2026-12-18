import { beforeAll, expect, it } from 'vitest';
import { BREEDS } from '../src/sim/breeds.ts';
import { Autopilot } from '../src/sim/autopilot.ts';
import { BENCHMARK, makeField, rank } from '../src/sim/field.ts';
import { Run } from '../src/sim/run.ts';
import { initPhysics } from '../src/sim/world.ts';

beforeAll(() => initPhysics());

it('keeps the field benchmark in step with what the physics allows', () => {
  for (const b of BREEDS) {
    const r = new Run(b), p = new Autopilot(r); r.go();
    while (!r.judge.finished && r.time < 90) r.step(p.controls());
    expect(Math.abs(r.judge.clock - BENCHMARK[b.heightClass]), `${b.name} ${r.judge.clock}`).toBeLessThan(0.6);
  }
});
it('is repeatable, has qualifiers to beat, and never places a faulted dog above a clean one', () => {
  for (const b of BREEDS) for (let seed = 1; seed < 30; seed++) {
    const f = makeField(b.heightClass, seed);
    expect(f).toEqual(makeField(b.heightClass, seed));
    expect(f.filter((e) => e.qualified).length).toBeGreaterThan(0);
    const r = rank(f), firstNq = r.findIndex((e) => !e.qualified);
    if (firstNq >= 0) expect(r.slice(firstNq).every((e) => !e.qualified)).toBe(true);
  }
});
