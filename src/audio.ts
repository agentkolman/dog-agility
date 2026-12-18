// Everything is synthesised, so there are no files to load and nothing breaks on a machine with no sound card.
import type { SimEvent } from './sim/events.ts';
import { clamp01 } from './sim/math.ts';

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private crowd!: GainNode;
  private swell = 0;
  private breath = 0;
  on = true;
  volume = 0.7;

  /** Browsers only allow audio after a key press or click. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    if (!this.on) return;
    try {
      const ctx = new AudioContext();
      this.out = ctx.createGain(); this.out.gain.value = this.volume; this.out.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.5;
      this.crowd = ctx.createGain(); this.crowd.gain.value = 0.018;
      src.connect(f).connect(this.crowd).connect(this.out); src.start();
      this.ctx = ctx;
    } catch { this.ctx = null; this.on = false; }
  }
  set(on: boolean, volume: number) {
    this.on = on; this.volume = volume;
    if (this.ctx) this.out.gain.value = on ? volume : 0; else if (on) this.wake();
  }

  private hit(freq: number, q: number, gain: number, len: number, type: BiquadFilterType = 'bandpass', delay = 0) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len);
  }
  private tone(f0: number, f1: number, gain: number, len: number, type: OscillatorType = 'sine', delay = 0) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  bark(size: number) { const f = 900 - 520 * size; this.tone(f, f * 0.55, 0.3, 0.13, 'sawtooth'); this.hit(f * 2, 1, 0.22, 0.1); }
  whistle() { for (const d of [0, 0.22]) this.tone(2300, 2250, 0.16, 0.18, 'triangle', d); }
  cheer(k = 1) { this.swell = Math.max(this.swell, k); }
  click() { this.hit(2600, 3, 0.08, 0.03); }

  event(e: SimEvent, mass: number, surface: 'turf' | 'board' | 'tunnel') {
    const w = clamp01(mass / 30);
    switch (e.kind) {
      case 'step': this.hit(surface === 'turf' ? 260 - 90 * w : surface === 'board' ? 420 - 160 * w : 620, surface === 'turf' ? 0.8 : 2.5, 0.1 + 0.16 * w, surface === 'turf' ? 0.06 : 0.09); break;
      case 'land': this.hit(150, 0.8, 0.2 + 0.4 * w * e.hard, 0.12, 'lowpass'); break;
      case 'takeoff': this.hit(320, 0.7, 0.16, 0.08); break;
      case 'knock': for (const d of [0, 0.17, 0.29, 0.37]) this.hit(1500 + 300 * d, 9, 0.5 * (1 - 2 * d), 0.07, 'bandpass', d); this.swell = -0.6; break;
      case 'tick': this.hit(1900, 10, 0.25, 0.05); break;
      case 'bang': this.hit(120, 1, 0.9, 0.22, 'lowpass'); this.hit(700, 3, 0.35, 0.08); break;
      case 'pole': this.hit(1150 + (e.i % 2) * 140, 12, 0.3, 0.06); break;
      case 'bump': this.hit(200, 1, 0.4, 0.1, 'lowpass'); break;
      case 'refuse': this.hit(500, 0.6, 0.2, 0.25); break;
    }
  }
  step(dt: number, effort: number, live: boolean) {
    if (!this.ctx || !this.on) return;
    this.swell += (0 - this.swell) * Math.min(1, dt * 0.7);
    this.crowd.gain.value = (live ? 0.02 : 0.012) + Math.max(0, this.swell) * 0.13;
    this.breath -= dt * (2.2 + 2.5 * effort);
    if (live && this.breath < 0) { this.breath = 1; this.hit(1300, 0.9, 0.012 + 0.022 * effort, 0.12); }
  }
}
