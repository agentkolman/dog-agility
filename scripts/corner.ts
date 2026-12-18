// Corner check: after the dog walk, hold left until the next jump is ahead, then let go.
import { breedById, BREEDS } from '../src/sim/breeds.ts';
import { COURSE, isJump, jumpElements, exitPose, defPose } from '../src/sim/course.ts';
import { NO_INPUT, idealTakeoff } from '../src/sim/dog.ts';
import { toLocal, wrap } from '../src/sim/math.ts';
import { Run } from '../src/sim/run.ts';
import { initPhysics } from '../src/sim/world.ts';
await initPhysics();
// [from obstacle number, key direction, collect seconds]
const only = process.argv[2];
for (const id of only ? [only as 'border'] : BREEDS.map((b) => b.id)) for (const [n, dir] of [[7, -1], [8, -1], [12, 1], [13, 1], [16, -1], [17, -1]] as const) for (const delay of [0, 0.15, 0.3]) for (const collect of [0, 1]) {
  const b = breedById(id), i = n - 1, prev = COURSE[i - 1], from = isJump(prev.type) ? defPose(prev) : exitPose(prev, b.heightClass);
  const r = new Run(b, from, i), d = r.dog; r.go(); d.vx = Math.cos(d.yaw) * b.topSpeed * 0.68; d.vz = Math.sin(d.yaw) * b.topSpeed * 0.68;
  let pressed = false, steerOn = true, log = '', k = 0;
  while (r.judge.expected === i && r.time < 5 && !r.judge.calls.length) {
    const o = r.world.obs[i], bearing = wrap(Math.atan2(o.pose.z - d.z, o.pose.x - d.x) - d.yaw);
    if (steerOn && Math.abs(bearing) < 0.5 && r.time > delay) steerOn = false;
    const l = toLocal(o.pose, d.x, d.z); let jump = false;
    if (isJump(o.def.type) && !pressed) { const els = jumpElements(o.def.type, b.heightClass); if (d.focus?.ob.i === i && els[0].dx - l.along < idealTakeoff(b, els, d.speed * 0.95) + 0.05 * d.speed) jump = pressed = true; }
    r.step({ ...NO_INPUT, steer: steerOn && r.time > delay ? dir : 0, collect: collect && steerOn ? 1 : 0, jump });
    if (only && k++ % 18 === 0) log += `\n   ${r.time.toFixed(2)} (${d.x.toFixed(1)},${d.z.toFixed(1)}) yaw ${(d.yaw * 57.3).toFixed(0)} v${d.speed.toFixed(1)} st${d.steer.toFixed(1)} foc ${d.focus ? d.focus.ob.def.n : '-'} side ${l.side.toFixed(1)} along ${l.along.toFixed(1)}`;
  }
  console.log(id, n, 'delay', delay, 'collect', collect, r.judge.calls.map((c) => c.why).join() || (r.judge.expected > i ? 'ok' : 'timeout'), r.time.toFixed(1), log);
}
