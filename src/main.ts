import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import './ui/style.css';
import { Game } from './game.ts';
import { View } from './render/view.ts';
import { initPhysics } from './sim/world.ts';
import { h } from './ui/dom.ts';

const root = document.getElementById('app')!;

async function boot() {
  // Signs are painted to textures once, so the display face has to be ready first.
  await Promise.all([document.fonts.load('700 40px "Barlow Condensed"'), document.fonts.load('600 20px "Barlow Condensed"'), document.fonts.load('500 16px "Barlow"'), initPhysics()]);
  let view: View;
  try { view = new View(root); } catch {
    root.append(h('div.fatal', {}, h('h1', {}, 'Chrome has 3D drawing switched off'),
      h('p', {}, 'On a computer without a graphics card, recent versions of Chrome need to be told to draw 3D with the processor. Close Chrome completely, then start the game with play.sh, or run this in a terminal:'),
      h('pre', {}, `google-chrome --use-angle=swiftshader --enable-unsafe-swiftshader "${location.href}"`)));
    return;
  }
  const game = new Game(root, view);
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { game, view });
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const ms = now - last; last = now;
    if (ms <= 0) return;
    if (game.save.settings.sharpness === 'auto' && ms < 250) view.adapt(ms);
    game.frame(Math.min(ms / 1000, 0.25));
  };
  requestAnimationFrame(loop);
}
boot();
