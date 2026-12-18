import { breedById, type BreedId } from './sim/breeds.ts';
import { COURSE, LABEL, START, isJump, jumpElements } from './sim/course.ts';
import { Autopilot } from './sim/autopilot.ts';
import { NO_INPUT, idealTakeoff, type Controls } from './sim/dog.ts';
import type { SimEvent } from './sim/events.ts';
import { clamp, toLocal, wrap } from './sim/math.ts';
import { DT, REC_HZ, Run, pathFor } from './sim/run.ts';
import { poseOf, type View, type CameraMode } from './render/view.ts';
import type { DogPose } from './render/dogmodel.ts';
import { Sound } from './audio.ts';
import { Input } from './input.ts';
import { beats, keyName, load, save as persist, type Action, type Best } from './store.ts';
import { Hud } from './ui/hud.ts';
import { h, show } from './ui/dom.ts';
import { courseMap } from './ui/map.ts';
import * as S from './ui/screens.ts';

type Mode = 'title' | 'run' | 'practice' | 'walk' | 'demo';
const CAMS: CameraMode[] = ['chase', 'dog', 'tv'];

export class Game {
  save = load();
  sound = new Sound();
  input = new Input(this.save.settings);
  hud = new Hud();
  mode: Mode = 'title';
  run!: Run;
  paused = false;
  private view: View;
  private root: HTMLElement;
  private screen: HTMLElement | null = null;
  private base: HTMLElement | null = null;
  private pilot: Autopilot | null = null;
  private ghost: Best | null = null;
  private acc = 0;
  private idle = 0;
  private prev: DogPose | null = null;
  private ended = -1;
  private target = 0;
  private outcome = false;
  private capture: ((code: string) => void) | null = null;
  private walk = { x: 0, z: 0, yaw: 0, v: 0 };
  private walkUi: { el: HTMLElement; card: HTMLElement; here: SVGElement; at: number } | null = null;
  private zoneTick = 0;
  private stuckT = 0;

  constructor(root: HTMLElement, view: View) {
    this.root = root; this.view = view;
    root.append(this.hud.el);
    this.input.onKey = (e) => this.key(e);
    this.input.onAction = (a) => this.action(a);
    addEventListener('pointerdown', () => this.sound.wake());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'run' && !this.paused && this.run.going && this.ended < 0) this.pause(); });
    this.apply();
    this.home();
  }

  get breed() { return breedById(this.save.breed); }

  // ------------------------------------------------------------ screens

  private setScreen(el: HTMLElement | null) {
    this.screen?.remove(); this.screen = el;
    if (el) { this.root.append(el); (el.querySelector('[data-first]') as HTMLElement | null)?.focus({ preventScroll: true }); }
    this.input.playing = !el && this.mode !== 'title';
    this.input.clear();
  }
  private setBase(el: HTMLElement | null) { this.base?.remove(); this.base = el; if (el) this.root.append(el); }

  home() {
    this.mode = 'title'; this.paused = false; this.ended = -1; this.leaveWalk(); show(this.hud.el, false);
    this.load(new Run(this.breed), false);
    this.drawTitle();
  }
  private drawTitle(focusBreed = false) {
    const overlay = (make: (close: () => void) => HTMLElement) => () => this.setScreen(make(() => { this.setScreen(null); this.drawTitle(); }));
    this.setScreen(null);
    this.setBase(S.titleScreen(this.save, {
      breed: (b) => this.pickBreed(b), run: () => this.startRun(), walk: () => this.startWalk(), demo: () => this.startDemo(),
      practice: overlay((c) => S.practicePicker((i) => this.startPractice(i), c)),
      standings: overlay((c) => S.standings(this.save, this.breed, c)), settings: () => this.settings(() => this.drawTitle()), how: overlay((c) => S.howTo(this.save, c)),
    }));
    (this.base!.querySelector(focusBreed ? `[data-breed=${this.save.breed}]` : '[data-first]') as HTMLElement).focus({ preventScroll: true });
  }
  private pickBreed(b: BreedId) { this.save.breed = b; persist(this.save); this.load(new Run(this.breed), false); this.drawTitle(true); }

  private settings(back: () => void) {
    this.setScreen(S.settingsScreen(this.save, {
      change: () => { this.apply(); persist(this.save); }, close: () => { this.setScreen(null); back(); },
      capture: (cb) => { this.capture = cb; }, wipe: () => { if (confirm('Erase every saved best round and ghost?')) { this.save.best = {}; persist(this.save); } },
    }));
  }
  private apply() {
    const s = this.save.settings;
    this.view.mode = s.camera; this.sound.set(s.sound, s.volume); this.sound.on = s.sound;
    this.view.scale = s.sharpness === 'low' ? 0.5 : 1; this.view.resize();
    this.view.showLine(s.line);
  }

  private load(run: Run, ghost: boolean) {
    this.run?.dispose(); this.run = run; this.prev = null; this.acc = 0; this.ended = -1; this.outcome = false;
    this.ghost = ghost && this.save.settings.ghost ? this.save.best[run.breed.id] ?? null : null;
    this.view.setRun(run, !!this.ghost);
    this.view.mode = this.save.settings.camera; this.view.showLine(this.save.settings.line);
  }

  startRun() {
    this.mode = 'run'; this.paused = false; this.pilot = null;
    this.setBase(null); this.setScreen(null); this.load(new Run(this.breed), true);
    show(this.hud.el, true); this.hud.reset(this.run, this.save.settings, 'run'); this.hud.setReady(true);
  }
  startDemo() {
    this.mode = 'demo'; this.setBase(null); this.setScreen(null); this.load(new Run(this.breed), false);
    this.view.mode = 'tv'; this.pilot = new Autopilot(this.run, 0.85);
    show(this.hud.el, true); this.hud.reset(this.run, this.save.settings, 'demo'); this.hud.setReady(false); this.run.go();
  }
  startPractice(i: number) {
    this.mode = 'practice'; this.target = i; this.pilot = null; this.setBase(null); this.setScreen(null);
    const path = pathFor(this.breed.heightClass), o = COURSE[i];
    const at = path.findIndex((p) => p.next === i && (p.rail || (isJump(o.type) && Math.hypot(p.x - o.x, p.z - o.z) < 1.3)));
    // Seven metres back along the running line, but never on top of the previous obstacle.
    let k = at;
    while (k > 0 && path[at].s - path[k].s < 7 && path[k - 1].next === i && !path[k - 1].rail) k--;
    const from = i === 0 ? START : { x: path[k].x, z: path[k].z, yaw: path[k].yaw };
    this.load(new Run(this.breed, from, i), false);
    show(this.hud.el, true); this.hud.reset(this.run, this.save.settings, 'practice'); this.hud.setReady(true);
  }
  startWalk() {
    this.mode = 'walk'; this.setBase(null); this.setScreen(null); this.load(new Run(this.breed), false); show(this.hud.el, false);
    this.walk = { x: START.x - 1, z: START.z + 0.5, yaw: 0, v: 0 };
    const k = this.save.settings.keys, card = h('div.walkcard'), mini = h('div.mini', { html: courseMap() });
    const el = h('div.layer', {}, card, mini, h('div.foot', { html: `<kbd>${keyName(k.drive)}</kbd>Walk <kbd>${keyName(k.left)}</kbd><kbd>${keyName(k.right)}</kbd> Turn <kbd>${keyName(k.jump)}</kbd> Next obstacle <kbd>Esc</kbd> Leave` }));
    this.root.append(el);
    this.walkUi = { el, card, here: mini.querySelector('.here')!, at: -1 };
  }
  private leaveWalk() { this.walkUi?.el.remove(); this.walkUi = null; }

  pause() {
    this.paused = true;
    this.setScreen(S.pauseScreen({ resume: () => this.resume(), restart: () => this.startRun(), settings: () => this.settings(() => this.pause()), home: () => this.home() }));
  }
  private resume() { this.paused = false; this.setScreen(null); this.prev = null; }

  // ------------------------------------------------------------ keys

  private key(e: KeyboardEvent): boolean {
    this.sound.wake();
    if (this.capture) { if (!e.repeat) { const cb = this.capture; this.capture = null; cb(e.code); } return true; }
    if (e.code === 'Escape') {
      if (e.repeat) return true;
      if (this.mode === 'title') { if (this.screen) { this.setScreen(null); this.drawTitle(); } }
      else if (this.mode === 'run') { if (this.ended >= 0 && this.screen) this.home(); else if (this.paused) this.resume(); else this.pause(); }
      else this.home();
      return true;
    }
    const menu = this.screen ?? (this.mode === 'title' ? this.base : null);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (menu && step && !(document.activeElement instanceof HTMLInputElement && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))) {
      const all = [...menu.querySelectorAll<HTMLElement>('button, input')], i = all.indexOf(document.activeElement as HTMLElement);
      all[(i + step + all.length) % all.length]?.focus(); this.sound.click();
      return true;
    }
    if (this.mode === 'practice' && !this.screen && !e.repeat) {
      if (e.code === 'KeyN') { this.startPractice((this.target + 1) % COURSE.length); return true; }
      if (e.code === 'KeyB') { this.startPractice((this.target + COURSE.length - 1) % COURSE.length); return true; }
    }
    return false;
  }
  private action(a: Action) {
    if (a === 'camera' && this.mode !== 'walk') {
      const m = CAMS[(CAMS.indexOf(this.view.mode) + 1) % 3]; this.view.mode = m; this.view.cut();
      if (this.mode !== 'demo') { this.save.settings.camera = m; persist(this.save); }
    } else if (a === 'restart') { if (this.mode === 'run') this.startRun(); else if (this.mode === 'practice') this.startPractice(this.target); }
    else if (a === 'drive' && (this.mode === 'run' || this.mode === 'practice') && !this.run.going) { this.run.go(); this.hud.setReady(false); this.sound.bark(this.run.breed.mass / 30); }
    else if (a === 'jump' && this.mode === 'walk') this.walkTo(((this.walkUi?.at ?? -1) + 1) % COURSE.length);
  }

  // ------------------------------------------------------------ frame

  frame(dt: number) {
    this.idle += dt;
    const live = this.run?.going && !this.paused && this.mode !== 'title';
    this.sound.step(dt, live ? this.run.dog.speed / this.run.breed.topSpeed : 0, !!live);
    if (this.mode === 'title') { this.view.drawPortrait(this.breed, this.idle); return; }
    if (this.mode === 'walk') { this.walkFrame(dt); return; }
    if (!this.paused && !(this.ended > 2.4 && this.screen)) {
      // Below 10 fps the game slows down rather than skipping physics.
      this.acc += Math.min(dt, 0.1);
      while (this.acc >= DT) { this.acc -= DT; this.prev = poseOf(this.run, this.idle); this.tick(); }
    }
    this.guides();
    this.drawGhost();
    this.view.drawRun(this.run, this.acc / DT, dt, this.idle, this.prev);
    if (!this.paused) this.hud.update(this.run, dt, (x, y, z) => this.view.project(x, y, z));
  }

  private tick() {
    const run = this.run;
    let c: Controls = this.ended >= 0 ? NO_INPUT : this.pilot ? this.pilot.controls() : this.input.read();
    if (this.outcome && this.mode === 'practice') c = { ...c, jump: false };
    const was = run.judge.expected;
    for (const e of run.step(c)) this.event(e);
    for (const f of run.judge.fresh.splice(0)) { this.hud.call(f); if (f.mark !== 'E') this.sound.cheer(-0.3); else this.sound.whistle(); if (this.mode === 'practice') this.outcome = true; }
    if (run.judge.expected !== was) this.passed(was);
    // A refused dog is standing at the obstacle: say how to get going again.
    const o = COURSE[run.judge.expected], stuck = this.ended < 0 && !this.pilot && !!o && run.judge.calls.at(-1)?.ob === run.judge.expected && run.dog.mode === 'run' && (run.dog.waiting || run.dog.speed < 0.4);
    this.stuckT = stuck ? this.stuckT + DT : 0;
    if (this.stuckT > 0.5) {
      const k = this.save.settings.keys;
      this.hud.hint(isJump(o.type) ? `Hold ${keyName(k.collect)} to back up for a run-up` : `Turn away and come round again`, '', 0.4);
    }
    if (this.ended >= 0) { const b = this.ended; this.ended += DT; if (b < 1.9 && this.ended >= 1.9) this.finish(); return; }
    if (this.mode !== 'practice' && (run.judge.finished || run.judge.excused)) {
      this.ended = 0; run.dog.halt = true;
      if (run.judge.finished) { this.sound.cheer(run.judge.qualified ? 1 : 0.5); if (run.judge.qualified) this.hud.message('Clean round', `${run.judge.clock.toFixed(2)} seconds`, 2.2); }
    }
  }

  private passed(i: number) {
    const run = this.run, faulted = run.judge.calls.some((c) => c.ob === i && c.mark !== 'R');
    if (this.mode === 'practice' && i === this.target) {
      run.dog.halt = true; this.outcome = true;
      const again = `${keyName(this.save.settings.keys.restart)} to repeat, N for the next one, B to go back`;
      if (!faulted) { this.hud.message(`${LABEL[COURSE[i].type]}: clean`, again, 60); this.sound.cheer(0.5); } else this.hud.call(run.judge.calls.at(-1)!, ` ${again}.`);
    } else if (this.mode === 'run' && this.ghost?.splits[i] !== undefined && i > 0 && !faulted) {
      const d = run.judge.clock - this.ghost.splits[i];
      this.hud.hint(`${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, d <= 0 ? 'good' : 'bad', 1);
    }
  }

  private event(e: SimEvent) {
    const run = this.run, r = run.dog.rail, t = r ? run.world.obs[r.ob].def.type : null;
    this.sound.event(e, run.breed.mass, t === 'tunnel' ? 'tunnel' : t && t !== 'weave' ? 'board' : 'turf');
    if (this.mode === 'demo') return;
    if (e.kind === 'takeoff') {
      if (this.mode === 'practice') this.hud.hint(`Took off ${e.d.toFixed(1)} m out. Ideal ${e.ideal.toFixed(1)} m.`, e.rating === 'good' ? 'good' : 'bad', 3);
      else if (e.rating !== 'good') this.hud.hint(e.rating === 'early' ? 'Early take-off' : 'Late take-off', 'bad', 0.7);
    } else if (e.kind === 'tooEarly') this.hud.hint('Too early. Press again closer in.', 'bad', 1);
    else if (e.kind === 'contactHit') this.hud.hint('Contact', 'good', 0.6);
    else if (e.kind === 'tick') this.hud.hint('Brushed it', '', 0.6);
  }

  private finish() {
    const run = this.run, j = run.judge;
    if (this.mode === 'demo') { this.home(); return; }
    const old = this.save.best[run.breed.id], now = { time: j.clock, qualified: j.qualified };
    const improved = j.finished && beats(now, old);
    if (improved) this.save.best[run.breed.id] = { ...now, splits: j.splits.map((s) => +s.toFixed(3)), frames: run.frames, startFrame: run.startFrame };
    this.save.runs++; persist(this.save);
    this.setScreen(S.results(run, this.save, { improved, before: old?.qualified ? old.time : undefined }, {
      again: () => this.startRun(), home: () => this.home(), next: () => { this.save.trial++; persist(this.save); this.startRun(); },
    }));
  }

  private guides() {
    if (!this.save.settings.guide || this.mode === 'demo') { this.view.showZone(-1, 0, 0); return; }
    if (this.zoneTick++ % 3) return;
    const { dog, judge } = this.run, o = COURSE[judge.expected];
    if (!o || !isJump(o.type) || dog.mode === 'air' || this.ended >= 0) { this.view.showZone(-1, 0, 0); return; }
    const els = jumpElements(o.type, this.run.breed.heightClass), l = toLocal(this.run.world.obs[judge.expected].pose, dog.x, dog.z);
    if (l.along > 0 || l.along < -11 || Math.abs(wrap(dog.yaw - this.run.world.obs[judge.expected].pose.yaw)) > 1.6) { this.view.showZone(-1, 0, 0); return; }
    const v = clamp(dog.rail?.v ?? dog.speed, 2.5, 12) * 0.95, ideal = idealTakeoff(this.run.breed, els, v);
    this.view.showZone(judge.expected, ideal * 0.78 - els[0].dx, ideal * 1.26 - els[0].dx);
  }

  private drawGhost() {
    const g = this.ghost, j = this.run.judge;
    if (!g || !j.running) { this.view.drawGhost(null, null, 0); return; }
    const f = g.startFrame + j.clock * REC_HZ, i = Math.floor(f);
    this.view.drawGhost(g.frames[i] ?? null, g.frames[i + 1] ?? null, f - i);
  }

  // ------------------------------------------------------------ course walk

  private walkFrame(dt: number) {
    const w = this.walk, h2 = this.input.held;
    w.yaw = wrap(w.yaw + (Number(h2.has('right')) - Number(h2.has('left'))) * 1.9 * dt);
    const want = h2.has('drive') ? 3.2 : h2.has('collect') ? -1.8 : 0;
    w.v += (want - w.v) * Math.min(1, dt * 8);
    w.x = clamp(w.x + Math.cos(w.yaw) * w.v * dt, -17.8, 17.8); w.z = clamp(w.z + Math.sin(w.yaw) * w.v * dt, -14.8, 14.8);
    const ui = this.walkUi!;
    let best = 0, bd = 1e9;
    COURSE.forEach((o, i) => { const d = Math.hypot(o.x - w.x, o.z - w.z) - 2 * Math.cos(Math.atan2(o.z - w.z, o.x - w.x) - w.yaw); if (d < bd) { bd = d; best = i; } });
    if (best !== ui.at) {
      ui.at = best; const o = COURSE[best];
      ui.card.replaceChildren(h('h3', {}, `${o.n}. ${LABEL[o.type]}`), h('p', {}, S.TIP[o.type]));
    }
    ui.here.innerHTML = `<g transform="translate(${w.x.toFixed(2)} ${w.z.toFixed(2)}) rotate(${((w.yaw * 180) / Math.PI).toFixed(0)})"><path d="M1.5 0L-.9 .9L-.9-.9Z" fill="#d8412f" stroke="#fff" stroke-width=".2"/></g>`;
    this.view.drawWalk(w.x, w.z, w.yaw, -0.2);
  }
  private walkTo(i: number) {
    const path = pathFor(this.breed.heightClass), o = COURSE[i], at = path.findIndex((p) => p.next === i && Math.hypot(p.x - o.x, p.z - o.z) < 4.2);
    const p = path[Math.max(0, at)]; Object.assign(this.walk, { x: p.x, z: p.z, yaw: Math.atan2(o.z - p.z, o.x - p.x), v: 0 });
  }
}
