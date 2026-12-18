// Autopilot split times: node --experimental-strip-types scripts/trace.ts [push]
import { BREEDS } from '../src/sim/breeds.ts';
import { COURSE, courseLength } from '../src/sim/course.ts';
import { Autopilot } from '../src/sim/autopilot.ts';
import { YD } from '../src/sim/math.ts';
import { Run, pathFor } from '../src/sim/run.ts';
import { initPhysics } from '../src/sim/world.ts';
await initPhysics();
const warn = console.warn;
for (const push of process.argv[2] ? [Number(process.argv[2])] : [0.3, 0.6, 0.85, 1]) for (const b of BREEDS) {
  const r = new Run(b), p = new Autopilot(r, push); r.go();
  let vmax = 0, worst = 0; const ratings: string[] = []; const mounts: Record<number, number> = {}; const dur: string[] = [];
  while (!r.judge.finished && !r.judge.excused && r.time < 120) {
    for (const e of r.step(p.controls())) {
      if (e.kind === 'takeoff') ratings.push(e.rating[0]);
      if (e.kind === 'mount') mounts[e.ob] = r.time;
      if (e.kind === 'railDone') dur.push(`${COURSE[e.ob].type}:${(r.time - mounts[e.ob]).toFixed(2)}`);
    }
    vmax = Math.max(vmax, r.dog.speed); worst = Math.max(worst, Math.hypot(r.handler.x - r.dog.x, r.handler.z - r.dog.z));
  }
  console.log(`${push} ${b.id.padEnd(9)} ${r.judge.clock.toFixed(2)}s ${(courseLength(pathFor(b.heightClass)) / YD / r.judge.clock).toFixed(2)}yps vmax ${vmax.toFixed(1)} arousal ${r.dog.arousal.toFixed(2)} res ${r.dog.reserve.toFixed(2)} handlerGap ${worst.toFixed(0)} ${ratings.join('')} ${dur.join(' ')} | ${r.judge.calls.map((c) => c.mark + '@' + COURSE[c.ob].n + ' ' + c.why).join('; ') || 'clean'}`);
}
void warn;
