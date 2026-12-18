// node scripts/bench-run.mjs <outdir> : measures software-rendered frames and saves screenshots.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const out = process.argv[2], server = await createServer({ server: { port: 5199 }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text())); p.on('pageerror', (e) => console.log('pageerror', e.message));
const shots = (process.argv[3] ?? 'border:chase:1.9,border:chase:7.2,border:tv:12,border:dog:2.5').split(',');
for (const [i, s] of shots.entries()) {
  const [breed, cam, t] = s.split(':');
  await p.goto(`http://localhost:5199/bench.html?breed=${breed}&cam=${cam}`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await p.evaluate((t) => window.bench.to(t), Number(t)); await p.screenshot({ path: `${out}/s${i}.png` });
  if (i < 4) console.log(s, JSON.stringify(await p.evaluate(() => window.bench.go(120))));
}
await b.close(); await server.close();
