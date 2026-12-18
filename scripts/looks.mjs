// Close-up stills of each dog and the trickier obstacles: node scripts/looks.mjs <outdir>
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const out = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 600 } }); p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(pathToFileURL('dist/index.html').href + '?debug'); await p.waitForSelector('.kennel');
for (const id of ['papillon', 'corgi', 'sheltie', 'border', 'golden']) { await p.click(`[data-breed=${id}]`); await p.waitForTimeout(250); await p.screenshot({ path: `${out}/d-${id}.png`, clip: { x: 0, y: 0, width: 560, height: 600 } }); }
const still = async (name, breed, when, cam = 'side') => {
  const ok = await p.evaluate(([breed, when, cam]) => {
    const g = game; g.save.breed = breed; g.startDemo(); g.frame = () => {}; const run = g.run, pilot = g.pilot, test = new Function('run', 'return ' + when);
    let n = 0; while (!test(run) && n++ < 9000) run.step(pilot.controls());
    const d = run.dog; view.cut(); view.mode = 'chase'; view.drawRun(run, 1, 1 / 60, 0, null);
    const a = d.yaw + (cam === 'front' ? 0.7 : Math.PI / 2), r = 1.5 + d.b.withers * 2.2;
    view.camera.position.set(d.x + Math.cos(a) * r, d.y * 0.6 + 0.75, d.z + Math.sin(a) * r); view.camera.lookAt(d.x, d.y + d.b.withers * 0.55, d.z); view.camera.fov = 48; view.camera.updateProjectionMatrix();
    view.render(); document.querySelector('.hud').hidden = true; return n < 9000;
  }, [breed, when, cam]);
  await p.screenshot({ path: `${out}/k-${name}.png` }); if (!ok) console.log('never reached', name);
  await p.reload(); await p.waitForSelector('.kennel');
};
await still('gallop', 'border', 'run.time > 1.02');
await still('jump', 'border', 'run.judge.expected===1 && run.dog.air && run.dog.air.t > 0.28');
await still('weave', 'sheltie', 'run.dog.rail && run.judge.expected===14 && run.dog.rail.s > 2.9', 'front');
await still('seesaw', 'golden', 'run.judge.expected===8 && run.dog.rail && run.world.obs[8].tilt > 0');
await still('tire', 'border', 'run.judge.expected===10 && run.dog.air && run.dog.air.t > 0.22', 'front');
await still('aframe', 'corgi', 'run.judge.expected===12 && run.dog.rail && run.dog.rail.s > 4.2');
await b.close();
