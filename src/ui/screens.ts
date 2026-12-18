import { BREEDS, type Breed, type BreedId } from '../sim/breeds.ts';
import { COURSE, LABEL, type ObType } from '../sim/course.ts';
import { makeField, rank, type Entry } from '../sim/field.ts';
import type { Run } from '../sim/run.ts';
import { DEFAULT_KEYS, keyName, type Action, type Save } from '../store.ts';
import { button, h } from './dom.ts';
import { courseMap } from './map.ts';

export const TIP: Record<ObType, string> = {
  bar: 'One bar. Take off when the dog reaches the light strip on the turf.',
  double: 'Two bars at the same height. The dog needs a longer arc, so carry some pace.',
  triple: 'Three rising bars, the widest jump on the course. Drive in, and do not jump early.',
  panel: 'Looks solid, but only the top board falls.',
  broad: 'Low and long. Speed clears it. Take off close to the first board.',
  tire: 'Arrive straight and centred. It breaks open if the dog hits it hard.',
  tunnel: 'Any speed is safe. Plan the turn you need on the way out.',
  weave: 'First pole goes on the dog’s left shoulder. Let go of Drive to enter, then pulse it.',
  aframe: 'Drive up, release before the top. A paw must touch the yellow on the way down.',
  dogwalk: 'Drive up and across, then release for the down ramp so a paw lands in the yellow.',
  seesaw: 'The dog rides the board down. Leaving before it lands is a fault.',
};

const scrim = (inner: HTMLElement, label: string) => h('div.scrim', { role: 'dialog', 'aria-label': label }, inner);

export function titleScreen(save: Save, on: { breed(b: BreedId): void; run(): void; walk(): void; practice(): void; demo(): void; standings(): void; settings(): void; how(): void }) {
  const b = BREEDS.find((x) => x.id === save.breed)!, best = save.best[b.id];
  const stat = (n: string, v: number) => [h('span', {}, n), h('div.pips', { role: 'img', 'aria-label': `${v} of 5` }, ...[1, 2, 3, 4, 5].map((i) => h(i <= v ? 'i.on' : 'i')))];
  return h('div.layer.title', {},
    h('h1', {}, h('span', {}, 'Fast'), h('span', {}, '& Clean')),
    h('p.event', {}, `Master Standard, trial ${save.trial}. Twenty obstacles, one perfect round.`),
    h('div.kennel', {},
      h('div.tabs', { role: 'group', 'aria-label': 'Choose a dog' }, ...BREEDS.map((x) => h('button', { type: 'button', 'aria-pressed': String(x.id === b.id), 'data-breed': x.id, onclick: () => on.breed(x.id) }, x.call))),
      h('div', {}, h('h2', {}, b.call), h('p.sub', {}, `${b.name}. Jumps ${b.heightClass} inches.`)),
      h('p', {}, b.blurb),
      h('div.stats', {}, ...stat('Speed', b.ratings.speed), ...stat('Turning', b.ratings.turning), ...stat('Power', b.ratings.power), ...stat('Weaving', b.ratings.weaving)),
      h('p.dim', {}, best ? `Best round ${best.time.toFixed(2)} s${best.qualified ? ', clean' : ', with faults'}` : 'No finished rounds yet'),
      h('div.stack', {},
        button('Run the course', 'main', on.run, { 'data-first': true }),
        h('div.row', {}, button('Practice', '', on.practice), button('Walk the course', '', on.walk)),
        h('div.row.tight', {}, button('How to run', 'quiet', on.how), button('Demo', 'quiet', on.demo), button('Standings', 'quiet', on.standings), button('Settings', 'quiet', on.settings)))));
}

export function board(entries: Entry[], title: string) {
  let place = 0;
  return h('div.board', {}, h('h3', {}, title), h('table', {}, h('tbody', {}, ...rank(entries).map((e) =>
    h(e.you ? 'tr.you' : e.qualified ? 'tr' : 'tr.nq', {}, h('td', {}, e.qualified ? String(++place) : ''), h('td', {}, e.dog, h('span.dim', { style: 'margin-left:8px' }, e.breed)), h('td', {}, e.qualified ? '' : e.note), h('td.num', {}, e.time > 0 ? e.time.toFixed(2) : '–'))))));
}

export function results(run: Run, save: Save, extra: { improved: boolean; before?: number }, on: { again(): void; home(): void; next(): void }) {
  const j = run.judge, b = run.breed, q = j.qualified;
  const you: Entry = { dog: b.call, breed: 'You', time: j.clock, score: j.score, qualified: q, note: j.excused ? 'Excused' : j.calls[0]?.why ?? 'Over time', you: true };
  const field = rank([...makeField(b.heightClass, save.trial), you]), place = field.filter((e) => e.qualified).findIndex((e) => e.you) + 1;
  const ord = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  const head = q ? (place === 1 ? 'First place, clean round' : `Clean round, ${ord(place)} place`) : j.excused ? 'Excused: time ran out' : 'Not a qualifying round';
  const cells = COURSE.map((o, i) => {
    const m = j.calls.filter((c) => c.ob === i && c.mark !== 'E').map((c) => c.mark).join('');
    return h('div', { title: LABEL[o.type] }, String(o.n), m ? h('b', {}, m) : i < j.expected ? h('b.ok', {}, '✓') : null);
  });
  const notes = j.calls.slice(0, 5).map((c) => h('li', {}, h('b', {}, c.mark), h('div', {}, h('strong', {}, `${COURSE[c.ob] ? COURSE[c.ob].n + '. ' : ''}${c.why}. `), h('span', {}, c.fix))));
  if (j.timeFaults) notes.push(h('li', {}, h('b', {}, 'T'), h('div', {}, h('strong', {}, `${j.timeFaults} time faults. `), h('span', {}, `Course time was ${j.sct} seconds.`))));
  if (!notes.length) notes.push(h('li', {}, h('b', {}), h('span', {}, extra.before && extra.improved ? `${(extra.before - j.clock).toFixed(2)} s faster than your last best.` : extra.improved ? 'This is your best round so far. Its ghost will run with you next time.' : 'Clean, but not quicker than your best.')));
  return scrim(h('div.sheet-wrap', {},
    h('div.sheet', {},
      h(q ? 'h2.q' : 'h2.nq', {}, head), h('p.who', {}, `${b.call}, ${b.name}, ${b.heightClass} inch class`),
      h('div.figures', {}, h('div', {}, h('b', {}, j.clock.toFixed(2)), 'seconds'), h('div', {}, h('b', {}, String(j.score)), 'score, needs 100'), h('div', {}, h('b', {}, String(j.sct)), 'course time')),
      h('div.scribe', {}, ...cells), h('ul.notes', {}, ...notes)),
    h('div', {}, board(field, `${b.heightClass} inch class`),
      h('div.row', { style: 'margin-top:14px' }, button('Run again', 'main', on.again, { 'data-first': true })),
      h('div.row', { style: 'margin-top:8px' }, button('New trial, new field', '', on.next), button('Change dog', '', on.home)))), 'Results');
}

export function standings(save: Save, b: Breed, close: () => void) {
  const best = save.best[b.id], f = makeField(b.heightClass, save.trial);
  if (best?.qualified) f.push({ dog: b.call, breed: 'You, best round', time: best.time, score: 100, qualified: true, note: '', you: true });
  return scrim(h('div', { style: 'width:min(560px,100%)' }, board(f, `${b.heightClass} inch class, trial ${save.trial}`), h('div.row', { style: 'margin-top:12px' }, button('Close', '', close, { 'data-first': true }))), 'Standings');
}

export function practicePicker(pick: (i: number) => void, close: () => void) {
  const map = h('div', { html: courseMap() });
  return scrim(h('div.panel.practice', {},
    h('div', {}, h('h2', {}, 'Practice an obstacle'), map, h('div.row', {}, button('Close', '', close))),
    h('div.pick', {}, ...COURSE.map((o, i) => {
      const el = h('button.btn', { type: 'button', 'data-first': i === 0, onclick: () => pick(i) }, h('b', {}, String(o.n)), LABEL[o.type]);
      const mark = () => { map.innerHTML = courseMap(i); };
      el.addEventListener('mouseenter', mark); el.addEventListener('focus', mark);
      return el;
    }))), 'Practice');
}

export function howTo(save: Save, close: () => void) {
  const k = save.settings.keys, key = (...a: string[]) => h('span', {}, ...a.map((c) => h('kbd', {}, keyName(c))));
  return scrim(h('div.panel', {}, h('h2', {}, 'How to run'),
    h('ul.how', {},
      h('li', {}, key(k.left, k.right), h('p', {}, h('strong', {}, 'Steer. '), 'You are the dog. At speed the turn is wide, because paws only grip so hard.')),
      h('li', {}, key(k.drive), h('p', {}, h('strong', {}, 'Drive. '), 'Flat out. Hands off, the dog runs at the pace it was trained to and looks after its own footwork. Holding Drive overrides that, and builds excitement.')),
      h('li', {}, key(k.collect), h('p', {}, h('strong', {}, 'Collect. '), 'Shorter strides, tighter turns, calmer dog. Keep holding to stop, then back up.')),
      h('li', {}, key(k.jump), h('p', {}, h('strong', {}, 'Jump. '), 'Press as the dog reaches the light strip. Too early lands on the bar. No cue, and the dog refuses. Nothing can steer it in the air.')),
      h('li', {}, h('strong', {}, 'Yellow'), h('p', {}, 'On the A-frame, dog walk and seesaw a paw must touch the yellow on the way down. Let go of Drive before you get there.')),
      h('li', {}, h('strong', {}, 'Poles'), h('p', {}, 'Let go of Drive to enter. Then pulse it: a full strain bar pops the dog out.')),
      h('li', {}, h('strong', {}, 'Judging'), h('p', {}, 'Only a perfect 100 inside course time qualifies. A fault does not end the round, so finish it.'))),
    h('div.row', {}, button('Close', 'main', close, { 'data-first': true }))), 'How to run');
}

export function settingsScreen(save: Save, on: { change(): void; close(): void; capture(cb: (code: string) => void): void; wipe(): void }) {
  const s = save.settings, body = h('div.set');
  const names: Record<Action, string> = { left: 'Steer left', right: 'Steer right', drive: 'Drive', collect: 'Collect', jump: 'Jump', camera: 'Change camera', restart: 'Restart' };
  const toggle = (label: string, k: 'sound' | 'guide' | 'line' | 'ghost') => {
    const btn = button(s[k] ? 'On' : 'Off', '', () => { s[k] = !s[k]; btn.textContent = s[k] ? 'On' : 'Off'; btn.setAttribute('aria-pressed', String(s[k])); on.change(); }, { 'aria-pressed': String(s[k]), 'aria-label': label });
    return [h('span', {}, label), btn];
  };
  const cycle = <T extends string>(label: string, opts: [T, string][], get: () => T, set: (v: T) => void) => {
    const name = () => opts.find((o) => o[0] === get())![1];
    const btn = button(name(), '', () => { set(opts[(opts.findIndex((o) => o[0] === get()) + 1) % opts.length][0]); btn.textContent = name(); on.change(); }, { 'aria-label': label });
    return [h('span', {}, label), btn];
  };
  const draw = () => {
    const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume, 'aria-label': 'Volume' }) as HTMLInputElement;
    vol.addEventListener('input', () => { s.volume = Number(vol.value); on.change(); });
    body.replaceChildren(
      ...toggle('Take-off strip', 'guide'), ...toggle('Running line', 'line'), ...toggle('Ghost of your best round', 'ghost'),
      ...cycle('Camera', [['chase', 'Chase'], ['dog', 'Dog’s eye'], ['tv', 'Broadcast']], () => s.camera, (v) => { s.camera = v; }),
      ...cycle('Sharpness', [['auto', 'Automatic'], ['high', 'Full'], ['low', 'Half']], () => s.sharpness, (v) => { s.sharpness = v; }),
      ...toggle('Sound', 'sound'), h('span', {}, 'Volume'), vol,
      h('h3', {}, 'Keys'),
      ...(Object.keys(names) as Action[]).flatMap((a) => {
        const btn = button(keyName(s.keys[a]), '', () => {
          btn.textContent = 'Press a key'; btn.classList.add('wait');
          on.capture((code) => {
            // Taking a key that is in use swaps the two, so nothing is left unbound.
            if (code !== 'Escape') { const other = (Object.keys(s.keys) as Action[]).find((x) => s.keys[x] === code); if (other) s.keys[other] = s.keys[a]; s.keys[a] = code; on.change(); }
            draw(); (body.querySelector(`[data-key=${a}]`) as HTMLElement).focus();
          });
        }, { 'data-key': a, 'aria-label': `${names[a]}: ${keyName(s.keys[a])}` });
        return [h('span', {}, names[a]), btn];
      }));
  };
  draw();
  return scrim(h('div.panel', {}, h('h2', {}, 'Settings'), body,
    h('div.row', {}, button('Done', 'main', on.close, { 'data-first': true }), button('Reset keys', '', () => { s.keys = Object.assign(s.keys, DEFAULT_KEYS); on.change(); draw(); }), button('Erase best rounds', '', on.wipe))), 'Settings');
}

export function pauseScreen(on: { resume(): void; restart(): void; settings(): void; home(): void }) {
  return scrim(h('div.panel', { style: 'width:min(400px,100%)' }, h('h2', {}, 'Paused'),
    h('div.stack', {}, button('Resume', 'main', on.resume, { 'data-first': true }), button('Restart the run', '', on.restart), button('Settings', '', on.settings), button('Leave the ring', '', on.home))), 'Paused');
}
