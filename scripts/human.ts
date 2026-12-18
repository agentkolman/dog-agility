// How hard is it for a person? Digital keys, decisions 10 times a second, reaction delay, mistimed jumps.
import { BREEDS } from '../src/sim/breeds.ts';
import { COURSE, isJump, jumpElements } from '../src/sim/course.ts';
import { Autopilot } from '../src/sim/autopilot.ts';
import { NO_INPUT, idealTakeoff, type Controls } from '../src/sim/dog.ts';
import { rng, toLocal, toWorld, wrap } from '../src/sim/math.ts';
import { Run, pathFor } from '../src/sim/run.ts';
import { initPhysics } from '../src/sim/world.ts';
await initPhysics();
const levels = {
  beginner: { delay: 0.25, jitter: 0.1, drive: 0, dead: 0.38 },
  regular: { delay: 0.2, jitter: 0.06, drive: 0.5, dead: 0.3 },
  expert: { delay: 0.15, jitter: 0.035, drive: 0.66, dead: 0.22 },
};
const only = process.argv[2], trace = process.argv[3];
for (const [name, L] of Object.entries(levels)) for (const b of BREEDS) {
  if (only && only !== `${name}:${b.id}`) continue;
  let clean = 0, done = 0, time = 0; const why: Record<string, number> = {}; const N = trace ? 1 : 30;
  for (let seed = 0; seed < N; seed++) {
    const r = rng(seed * 31 + 7), run = new Run(b), path = pathFor(b.heightClass), { dog, judge } = run; run.go();
    const gauss = () => (r() + r() + r() + r() - 2) * 1.7;
    const queue: { t: number; c: Controls }[] = []; let cur: Controls = { ...NO_INPUT }, jumpAt = -1, tick = 0, at = 0, turning = 0, pressed = -1, aimErr = 0, calls = 0, reset = false;
    const pilot = new Autopilot(run);
    while (!judge.finished && !judge.excused && run.time < 110) {
      if (tick++ % 12 === 0) {
        const c: Controls = { ...NO_INPUT }, next = judge.expected, ob = run.world.obs[next];
        if (judge.calls.length !== calls) { calls = judge.calls.length; pressed = -1; jumpAt = -1; reset = judge.calls.at(-1)!.mark === 'R'; }
        let bd = 1e9; for (let i = Math.max(0, at - 30); i < Math.min(path.length, at + 60); i++) { if (path[i].next > next + 1) break; const d = Math.hypot(path[i].x - dog.x, path[i].z - dog.z); if (d < bd) { bd = d; at = i; } }
        const l = toLocal(ob.pose, dog.x, dog.z);
        if (reset) { // recovering from a refusal
          const p = pilot.controls(); Object.assign(c, { steer: Math.abs(p.steer) > 0.3 ? Math.sign(p.steer) : 0, collect: p.collect });
          if (l.along < -2.8 && !p.collect) { reset = false; at = path.findIndex((q) => q.next === next && !q.rail && Math.hypot(q.x - dog.x, q.z - dog.z) < 3); if (at < 0) at = path.findIndex((q) => q.next === next); }
        } else if (dog.mode !== 'rail') {
          // Look at the obstacle; if it faces away, look at the ground in front of it.
          const bear = Math.atan2(ob.pose.z - dog.z, ob.pose.x - dog.x), square = Math.abs(wrap(bear - ob.pose.yaw)) < 1.1 && l.along < -0.8;
          const aim = square ? ob.pose : toWorld(ob.pose, -3, 0);
          const e = wrap(Math.atan2(aim.z - dog.z, aim.x - dog.x) - dog.yaw - dog.steer * 0.25);
          turning = Math.abs(e) > L.dead + 0.15 ? Math.sign(e) : Math.abs(e) < L.dead ? 0 : turning;
          c.steer = turning;
          if (Math.abs(e) > 0.95 && dog.speed > 0.55 * dog.top) c.collect = 1;
          const far = Math.hypot(ob.pose.x - dog.x, ob.pose.z - dog.z);
          if (!c.steer && Math.abs(e) < 0.2 && dog.arousal < L.drive && (isJump(ob.def.type) ? far > 1 : far > 4)) c.drive = 1;
          if (isJump(ob.def.type) && pressed !== next && l.along > -6 && dog.focus?.ob.i === next) {
            const els = jumpElements(ob.def.type, b.heightClass), ideal = idealTakeoff(b, els, dog.speed * 0.95), eta = (els[0].dx - l.along - ideal) / Math.max(dog.speed, 1);
            if (eta < 0.3) { pressed = next; aimErr = gauss() * L.jitter; jumpAt = run.time + Math.max(0, eta + aimErr); }
          }
        } else { const q = dog.rail!; const t = ob.def.type; c.drive = L.drive && (t === 'tunnel' || (t !== 'weave' && q.s < q.L * (t === 'dogwalk' ? 0.5 : 0.12)) || (t === 'weave' && q.strain < 0.35)) ? 1 : 0; turning = 0; }
        queue.push({ t: run.time + L.delay, c });
      }
      while (queue.length && queue[0].t <= run.time) cur = queue.shift()!.c;
      const jump = jumpAt >= 0 && run.time >= jumpAt; if (jump) jumpAt = -1;
      for (const e of run.step({ ...cur, jump })) if (trace && ['refuse', 'knock', 'takeoff', 'tooEarly', 'mount'].includes(e.kind)) console.log(run.time.toFixed(2), JSON.stringify(e), 'pos', dog.x.toFixed(1), dog.z.toFixed(1), 'v', dog.speed.toFixed(1), 'steer', dog.steer.toFixed(1), 'ar', dog.arousal.toFixed(2));
    }
    if (judge.finished) { done++; time += judge.clock; }
    if (judge.qualified) clean++;
    for (const k of judge.calls) { const key = `${COURSE[k.ob].n}:${k.mark} ${k.why}`; why[key] = (why[key] ?? 0) + 1; }
    run.dispose();
  }
  console.log(name.padEnd(9), b.id.padEnd(9), `clean ${clean}/${N} finished ${done}/${N} avg ${(time / Math.max(1, done)).toFixed(1)}s`, Object.entries(why).sort((a, c) => c[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} x${n}`).join(' | '));
}
