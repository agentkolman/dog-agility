import { COURSE, CUE, LABEL } from '../sim/course.ts';
import { CRUISE } from '../sim/dog.ts';
import type { Run } from '../sim/run.ts';
import type { Call } from '../sim/judge.ts';
import { clamp01 } from '../sim/math.ts';
import type { Settings } from '../store.ts';
import { keyName } from '../store.ts';
import { h, show, text } from './dom.ts';

export class Hud {
  el = h('div.layer.hud', { hidden: true });
  private time = h('b.num', {}, '0.00');
  private sct = h('small', {}, '');
  private marks = h('div.marks');
  private clock = h('div.plate.clock', {}, this.time, this.sct, this.marks);
  private num = h('b.num', {}, '1');
  private name = h('span', {}, '');
  private sub = h('small', {}, '');
  private nextBox = h('div.plate.next', {}, this.num, h('div', {}, this.name, this.sub));
  private paceFill = h('i'); private paceBar = h('div.bar', {}, this.paceFill, h('u', { style: `left:${CRUISE * 100}%` }));
  private heatFill = h('i'); private heatMark = h('u', { style: 'left:70%' }); private heatBar = h('div.bar', {}, this.heatFill, this.heatMark);
  private heatLabel = h('span', {}, 'Excitement');
  private dash = h('div.plate.dash', {}, h('span', {}, 'Pace'), this.paceBar, this.heatLabel, this.heatBar);
  private say = h('div.say', { hidden: true });
  private callBox = h('div.call', { hidden: true, role: 'status' });
  private hintBox = h('div.hint', { hidden: true });
  private ready = h('div.ready', { hidden: true });
  private foot = h('div.foot');
  private callT = 0; private hintT = 0; private markCount = -1; private bars = '';

  constructor() { this.el.append(this.clock, this.nextBox, this.dash, this.say, this.callBox, this.hintBox, this.ready, this.foot); }

  reset(run: Run, s: Settings, mode: 'run' | 'practice' | 'demo') {
    this.markCount = -1; this.callT = this.hintT = 0;
    show(this.callBox, false); show(this.hintBox, false); show(this.say, false);
    show(this.clock, mode !== 'practice');
    show(this.dash, mode !== 'demo');
    text(this.sct, `Course time ${run.judge.sct} s`);
    const k = s.keys, key = (c: string) => `<kbd>${keyName(c)}</kbd>`;
    this.foot.innerHTML = mode === 'demo' ? `${key(k.camera)} Camera <kbd>Esc</kbd> Leave` : `${key(k.restart)} Restart ${key(k.camera)} Camera <kbd>Esc</kbd> ${mode === 'practice' ? 'Leave' : 'Pause'}`;
    this.ready.innerHTML = `<h2>${run.breed.call} is waiting. Press ${key(k.drive)} to go.</h2><div class="keys"><span>${key(k.left)}${key(k.right)} Steer</span><span>${key(k.drive)} Drive</span><span>${key(k.collect)} Collect</span><span>${key(k.jump)} Jump</span></div>`;
  }
  setReady(v: boolean) { show(this.ready, v); }

  call(c: Call, delta = '') {
    const mark = { R: 'Refusal', W: 'Wrong course', F: 'Fault', E: 'Excused', T: 'Time' }[c.mark];
    this.callBox.replaceChildren(h('b', {}, h('em', {}, c.mark), c.why.startsWith(mark) ? c.why : c.why), h('span', {}, c.fix + delta));
    show(this.callBox, true); this.callT = 2.6;
  }
  message(title: string, sub: string, t = 2) { this.callBox.replaceChildren(h('b', {}, title), h('span', {}, sub)); show(this.callBox, true); this.callT = t; }
  hint(s: string, tone: 'good' | 'bad' | '' = '', t = 0.9) { text(this.hintBox, s); this.hintBox.className = 'hint ' + tone; show(this.hintBox, true); this.hintT = t; }

  update(run: Run, dt: number, project: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean }) {
    const { judge, dog, handler } = run;
    text(this.time, judge.clock.toFixed(2));
    this.time.classList.toggle('over', judge.clock > judge.sct);
    if (judge.calls.length !== this.markCount) {
      this.markCount = judge.calls.length;
      this.marks.replaceChildren(...judge.calls.slice(-6).map((c) => h('span.mark', { title: c.why }, c.mark)));
    }
    const o = COURSE[judge.expected];
    show(this.nextBox, !!o);
    if (o) { text(this.num, String(o.n)); text(this.name, LABEL[o.type]); const after = COURSE[judge.expected + 1]; text(this.sub, after ? `then ${LABEL[after.type].toLowerCase()}` : 'last obstacle'); }

    const weaving = dog.rail && run.world.obs[dog.rail.ob].def.type === 'weave';
    const pace = clamp01((dog.rail?.v ?? dog.speed) / dog.b.topSpeed), heat = weaving ? clamp01(dog.rail!.strain) : dog.arousal;
    // Round to whole pixels so the page only repaints when something visibly moved.
    const key = `${Math.round(pace * 100)}|${Math.round(heat * 100)}|${weaving}|${pace > CRUISE + 0.04}`;
    if (key !== this.bars) {
      this.bars = key;
      this.paceFill.style.transform = `scaleX(${pace.toFixed(2)})`; this.paceBar.classList.toggle('push', pace > CRUISE + 0.04);
      this.heatFill.style.transform = `scaleX(${heat.toFixed(2)})`; this.heatBar.classList.toggle('hot', heat > 0.7);
      text(this.heatLabel, weaving ? 'Weave strain' : 'Excitement'); show(this.heatMark, !weaving);
    }
    const p = handler.cueT > 0 ? project(handler.x, 2.05, handler.z) : null;
    show(this.say, !!p?.ok);
    if (p?.ok) { text(this.say, handler.cue || CUE.bar); this.say.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-100%)`; }
    if (this.callT > 0 && (this.callT -= dt) <= 0) show(this.callBox, false);
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) show(this.hintBox, false);
  }
}
