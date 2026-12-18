import type { BreedId } from './sim/breeds.ts';
import type { Frame } from './sim/run.ts';
import type { CameraMode } from './render/view.ts';

export type Action = 'left' | 'right' | 'drive' | 'collect' | 'jump' | 'camera' | 'restart';
export interface Best { time: number; qualified: boolean; splits: number[]; frames: Frame[]; startFrame: number }
export interface Settings {
  keys: Record<Action, string>; sound: boolean; volume: number; guide: boolean; line: boolean; ghost: boolean; camera: CameraMode; sharpness: 'auto' | 'high' | 'low';
}
export interface Save { breed: BreedId; trial: number; settings: Settings; best: Partial<Record<BreedId, Best>>; runs: number }

export const DEFAULT_KEYS: Record<Action, string> = { left: 'ArrowLeft', right: 'ArrowRight', drive: 'ArrowUp', collect: 'ArrowDown', jump: 'Space', camera: 'KeyC', restart: 'KeyR' };
const KEY = 'fast-and-clean/1';
const fresh = (): Save => ({
  breed: 'sheltie', trial: 1, runs: 0, best: {},
  settings: { keys: { ...DEFAULT_KEYS }, sound: true, volume: 0.7, guide: true, line: true, ghost: true, camera: 'chase', sharpness: 'auto' },
});

export function load(): Save {
  const base = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null;
    if (!s) return base;
    return { ...base, ...s, settings: { ...base.settings, ...s.settings, keys: { ...base.settings.keys, ...s.settings?.keys } } };
  } catch { return base; }
}
export function save(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode or full: play on without saving */ } }

/** A clean round always beats a faulted one; then the faster time wins. */
export const beats = (a: { time: number; qualified: boolean }, b?: Best) => !b || (a.qualified !== b.qualified ? a.qualified : a.time < b.time);

export const keyName = (code: string) => ({ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', Escape: 'Esc' }[code] ?? code.replace(/^Key|^Digit/, '').replace(/(Left|Right)$/, ' $1'));
