import { IN, YD } from './math.ts';

export type HeightClass = 8 | 12 | 16 | 20 | 24;
export type BreedId = 'papillon' | 'corgi' | 'sheltie' | 'border' | 'golden';

export interface Breed {
  id: BreedId;
  name: string;
  call: string;
  heightClass: HeightClass;
  /** Height at the withers, m. */
  withers: number;
  /** Ground to elbow/belly, m: how much leg there is to tuck. */
  leg: number;
  /** Shoulder to hip, m. */
  body: number;
  width: number;
  mass: number;
  topSpeed: number;
  accel: number;
  /** Peak sustained drive power per kg, W/kg. */
  power: number;
  /** Friction coefficient of paws and claws on turf. */
  grip: number;
  /** Fastest pivot at low speed, rad/s. */
  pivot: number;
  /** Strongest vertical take-off velocity, m/s. */
  maxVy: number;
  /** Strides per second at full gallop. */
  strideHz: number;
  /** How fast effort drains the reserve (1 = average). */
  fatigue: number;
  blurb: string;
  ratings: { speed: number; turning: number; power: number; weaving: number };
}

export const BREEDS: Breed[] = [
  {
    id: 'papillon', name: 'Papillon', call: 'Pixel', heightClass: 8,
    withers: 10 * IN, leg: 0.135, body: 0.23, width: 0.11, mass: 3.6,
    topSpeed: 6.6, accel: 6.4, power: 29, grip: 1.22, pivot: 6.2, maxVy: 3.0, strideHz: 4.4, fatigue: 1.15,
    blurb: 'Turns on a coin and needs very few metres to reach full speed. Too light to tip the seesaw quickly.',
    ratings: { speed: 3, turning: 5, power: 2, weaving: 5 },
  },
  {
    id: 'corgi', name: 'Pembroke Welsh Corgi', call: 'Biscuit', heightClass: 12,
    withers: 11.5 * IN, leg: 0.115, body: 0.36, width: 0.17, mass: 12.2,
    topSpeed: 5.9, accel: 5.3, power: 25, grip: 1.12, pivot: 5.0, maxVy: 3.45, strideHz: 4.1, fatigue: 1.1,
    blurb: 'Low and planted. Short legs leave little room to tuck, so take-off timing matters more.',
    ratings: { speed: 2, turning: 3, power: 3, weaving: 2 },
  },
  {
    id: 'sheltie', name: 'Shetland Sheepdog', call: 'Juniper', heightClass: 16,
    withers: 15 * IN, leg: 0.205, body: 0.33, width: 0.13, mass: 8.8,
    topSpeed: 7.6, accel: 6.2, power: 31, grip: 1.16, pivot: 5.6, maxVy: 3.75, strideHz: 3.7, fatigue: 0.95,
    blurb: 'Even at everything, with a generous take-off window. The best dog to learn on.',
    ratings: { speed: 4, turning: 4, power: 3, weaving: 4 },
  },
  {
    id: 'border', name: 'Border Collie', call: 'Tess', heightClass: 20,
    withers: 20 * IN, leg: 0.28, body: 0.45, width: 0.16, mass: 17,
    topSpeed: 9.0, accel: 6.8, power: 38, grip: 1.16, pivot: 5.0, maxVy: 4.25, strideHz: 3.1, fatigue: 0.85,
    blurb: 'The fastest dog here. Covers ground so quickly that every decision arrives early.',
    ratings: { speed: 5, turning: 4, power: 5, weaving: 4 },
  },
  {
    id: 'golden', name: 'Golden Retriever', call: 'Murphy', heightClass: 24,
    withers: 23 * IN, leg: 0.31, body: 0.53, width: 0.2, mass: 30,
    topSpeed: 7.9, accel: 5.2, power: 30, grip: 1.02, pivot: 4.2, maxVy: 4.45, strideHz: 2.7, fatigue: 1.1,
    blurb: 'Big stride, wide turns. Thirty kilos slams the seesaw down but needs planning before a corner.',
    ratings: { speed: 4, turning: 2, power: 5, weaving: 2 },
  },
];

export const breedById = (id: BreedId) => BREEDS.find((b) => b.id === id)!;

/** AKC Master Standard course-time rates (Regulations ch. 6 s. 5) and their caps. */
export const COURSE_RATE: Record<HeightClass, { yps: number; cap: number }> = {
  8: { yps: 2.5, cap: 74 },
  12: { yps: 2.7, cap: 69 },
  16: { yps: 2.85, cap: 67 },
  20: { yps: 3.1, cap: 63 },
  24: { yps: 2.9, cap: 67 },
};

export function standardCourseTime(h: HeightClass, pathMetres: number) {
  const r = COURSE_RATE[h];
  return Math.min(r.cap, Math.round(pathMetres / YD / r.yps));
}
