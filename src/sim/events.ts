export type FailReason =
  | 'bar' | 'tire' | 'planks' | 'contact' | 'crest' | 'leapt' | 'flyoff' | 'fell' | 'poles' | 'skipped';
export type RefusalReason =
  | 'nocue' | 'toolate' | 'runout' | 'weavefast' | 'weaveside' | 'weavepop' | 'weavesteer';

export type SimEvent =
  | { kind: 'takeoff'; ob: number; d: number; ideal: number; rating: 'early' | 'good' | 'late'; vy: number }
  | { kind: 'land'; hard: number }
  | { kind: 'step'; front: boolean }
  | { kind: 'cross'; ob: number; rev: boolean }
  | { kind: 'jumped'; ob: number; rev: boolean; fail?: FailReason }
  | { kind: 'knock'; ob: number; el: number }
  | { kind: 'tick'; ob: number }
  | { kind: 'refuse'; ob: number; reason: RefusalReason }
  | { kind: 'mount'; ob: number; rev: boolean }
  | { kind: 'railDone'; ob: number; rev: boolean; fail?: FailReason }
  | { kind: 'contactHit'; ob: number }
  | { kind: 'bang'; ob: number }
  | { kind: 'pole'; ob: number; i: number }
  | { kind: 'tooEarly'; ob: number }
  | { kind: 'bump'; ob: number };
