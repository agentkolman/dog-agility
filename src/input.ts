import type { Controls } from './sim/dog.ts';
import type { Action, Settings } from './store.ts';

// Second hand position that always works alongside the remappable keys.
const ALT: Partial<Record<string, Action>> = { KeyA: 'left', KeyD: 'right', KeyW: 'drive', KeyS: 'collect' };

export class Input {
  held = new Set<Action>();
  private jump = false;
  onAction: (a: Action) => void = () => {};
  onKey: (e: KeyboardEvent) => boolean = () => false;
  playing = false;
  private s: Settings;
  constructor(s: Settings) {
    this.s = s;
    addEventListener('keydown', (e) => {
      if (this.onKey(e)) { e.preventDefault(); return; }
      if (!this.playing || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = this.action(e.code);
      if (!a) return;
      e.preventDefault();
      if (e.repeat) return;
      this.held.add(a);
      if (a === 'jump') this.jump = true;
      this.onAction(a);
    });
    addEventListener('keyup', (e) => { const a = this.action(e.code); if (a) this.held.delete(a); });
    addEventListener('blur', () => this.clear());
  }
  action(code: string): Action | null {
    for (const [a, k] of Object.entries(this.s.keys)) if (k === code) return a as Action;
    return ALT[code] ?? null;
  }
  clear() { this.held.clear(); this.jump = false; }
  read(): Controls {
    const h = this.held, c = { steer: Number(h.has('right')) - Number(h.has('left')), drive: Number(h.has('drive') && !h.has('collect')), collect: Number(h.has('collect')), jump: this.jump };
    this.jump = false;
    return c;
  }
}
