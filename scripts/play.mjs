// End-to-end check of the packaged file with no GPU: node scripts/play.mjs <outdir>
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const out = process.argv[2], url = pathToFileURL('dist/index.html').href + '?debug';
const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('console', m.text().slice(0, 200))); p.on('pageerror', (e) => console.log('pageerror', e.message));
const shot = (n) => p.screenshot({ path: `${out}/p-${n}.png` });
const wait = (ms) => p.waitForTimeout(ms);
await p.goto(url); await p.waitForSelector('.kennel'); await wait(600); await shot('title');
await p.click('text=How to run'); await wait(200); await shot('how'); await p.keyboard.press('Escape');
await p.click('text=Settings'); await wait(200); await shot('settings'); await p.keyboard.press('Escape');
await p.click('text=Practice'); await wait(200); await p.hover('text=Seesaw'); await wait(150); await shot('pick'); await p.keyboard.press('Escape');
await p.click('text=Walk the course'); await wait(400); await p.keyboard.press('Space'); await p.keyboard.press('Space'); await p.keyboard.press('Space'); await wait(400); await shot('walk'); await p.keyboard.press('Escape');
await p.keyboard.press('Enter'); await wait(700); await shot('ready');
await p.keyboard.down('ArrowUp'); await wait(250); await p.keyboard.up('ArrowUp');
await wait(300); await shot('run1'); await wait(5000); await shot('refused');
console.log('calls', JSON.stringify(await p.evaluate(() => game.run.judge.calls.map((c) => c.mark + ' ' + c.why))));
await p.keyboard.press('Escape'); await wait(200); await shot('pause'); await p.keyboard.press('Escape');
// Finish a round with the autopilot on the player's controls.
await p.keyboard.press('KeyR'); await wait(300);
await p.evaluate(async () => { const g = game; g.run.go(); g.hud.setReady(false); g.startDemo(); const pilot = g.pilot; g.startRun(); g.run.go(); g.hud.setReady(false); const { constructor: A } = pilot; g.pilot = new A(g.run, 0.5); });
await wait(3200); await shot('jump'); await wait(8000); await shot('mid');
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : r({ fps: (n / (performance.now() - t)) * 1000, scale: view.scale }); }; f(); }));
console.log('fps', JSON.stringify(fps)); await shot('late');
await p.waitForSelector('.sheet', { timeout: 60000 }); await wait(300); await shot('result');
console.log('saved', await p.evaluate(() => localStorage.getItem('fast-and-clean/1').length), await p.evaluate(() => game.run.judge.clock));
await p.click('text=Run again'); await wait(300); await p.keyboard.press('ArrowUp'); await wait(900); await p.keyboard.press('Space'); await wait(150); await shot('ghost');
await b.close();
