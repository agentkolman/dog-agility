// Autopilot run used to measure drawing cost. Open bench.html?breed=border&cam=chase&t=6
import { breedById, type BreedId } from '../src/sim/breeds.ts';
import { Autopilot } from '../src/sim/autopilot.ts';
import { DT, Run } from '../src/sim/run.ts';
import { initPhysics } from '../src/sim/world.ts';
import { View, type CameraMode } from '../src/render/view.ts';
const q = new URLSearchParams(location.search);
await initPhysics();
const view = new View(document.getElementById('app')!);
view.mode = (q.get('cam') ?? 'chase') as CameraMode;
const run = new Run(breedById((q.get('breed') ?? 'border') as BreedId)), pilot = new Autopilot(run);
view.setRun(run, false); run.go();
const px = new Uint8Array(4);
(window as any).bench = {
  view, run,
  to(t: number) { while (run.time < t && !run.judge.finished) run.step(pilot.controls()); view.cut(); view.drawRun(run, 1, 1 / 60, run.time, null); },
  /** Steps and draws n frames back to back, waiting for the pixels each time. */
  go(n: number) {
    const gl = view.renderer.getContext(), ms: number[] = [], sim: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = performance.now(); for (let k = 0; k < 2; k++) run.step(pilot.controls());
      const b = performance.now(); view.drawRun(run, 1, 2 * DT, run.time, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sim.push(b - a); ms.push(performance.now() - b);
    }
    const s = (a: number[]) => { const o = [...a].sort((x, y) => x - y); return { median: +o[o.length >> 1].toFixed(2), p95: +o[Math.floor(o.length * 0.95)].toFixed(2) }; };
    return { draw: s(ms), sim: s(sim), software: view.software, info: { ...view.renderer.info.render } };
  },
};
document.title = 'ready';
