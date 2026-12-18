// The other dogs in the class. Times come from the same physics: each height's benchmark is the
// autopilot's clean run (tests/field.test.ts keeps the table honest), then spread by ability.
import type { HeightClass } from './breeds.ts';
import { rng } from './math.ts';

export interface Entry { dog: string; breed: string; time: number; score: number; qualified: boolean; note: string; you?: boolean }

export const BENCHMARK: Record<HeightClass, number> = { 8: 33.5, 12: 36.35, 16: 30.1, 20: 28.8, 24: 31.3 };

const ROSTER: Record<HeightClass, [string, string][]> = {
  8: [['Moth', 'Papillon'], ['Figaro', 'Papillon'], ['Nettle', 'Toy Poodle'], ['Button', 'Pomeranian'], ['Wren', 'Papillon'], ['Olive', 'Yorkshire Terrier'], ['Taco', 'Chihuahua'], ['Minnow', 'Russell Terrier'], ['Pip', 'Norfolk Terrier'], ['Dottie', 'Papillon'], ['Gizmo', 'Maltese']],
  12: [['Marmalade', 'Pembroke Welsh Corgi'], ['Scout', 'Parson Russell Terrier'], ['Clover', 'Miniature Schnauzer'], ['Fennel', 'Cardigan Welsh Corgi'], ['Domino', 'Miniature Poodle'], ['Waffle', 'Pembroke Welsh Corgi'], ['Tansy', 'Shetland Sheepdog'], ['Rocket', 'Russell Terrier'], ['Hazel', 'Cavalier King Charles Spaniel'], ['Monty', 'Beagle'], ['Saffron', 'Cocker Spaniel']],
  16: [['Skye', 'Shetland Sheepdog'], ['Ember', 'Shetland Sheepdog'], ['Comet', 'Miniature American Shepherd'], ['Thistle', 'Pyrenean Shepherd'], ['Ziggy', 'Miniature Poodle'], ['Bracken', 'Shetland Sheepdog'], ['Lark', 'Border Collie'], ['Kestrel', 'Miniature American Shepherd'], ['Poppy', 'Cocker Spaniel'], ['Finch', 'Whippet'], ['Maple', 'Nova Scotia Duck Tolling Retriever']],
  20: [['Riot', 'Border Collie'], ['Swift', 'Border Collie'], ['Echo', 'Australian Shepherd'], ['Jet', 'Border Collie'], ['Vesper', 'Belgian Tervuren'], ['Dash', 'Border Collie'], ['Indigo', 'Australian Shepherd'], ['Flint', 'Vizsla'], ['Nova', 'Border Collie'], ['Rook', 'Standard Poodle'], ['Sorrel', 'Australian Shepherd'], ['Merit', 'Labrador Retriever']],
  24: [['Huck', 'Golden Retriever'], ['Bronte', 'Belgian Malinois'], ['Atlas', 'Doberman Pinscher'], ['Tucker', 'Golden Retriever'], ['Wilder', 'Weimaraner'], ['Juno', 'Standard Poodle'], ['Bodie', 'Labrador Retriever'], ['Calla', 'Golden Retriever'], ['Ridge', 'German Shepherd Dog'], ['Piper', 'German Shorthaired Pointer']],
};

const ERRORS: [string, number][] = [
  ['Bar down', 0], ['Bar down', 0], ['Missed contact, dog walk', 0], ['Missed contact, A-frame', 0], ['Seesaw fly-off', 0],
  ['Refusal, weave entry', 1], ['Popped poles', 1], ['Run-out', 1], ['Wrong course, tunnel', 1], ['Tire broke', 0],
];

export function makeField(h: HeightClass, seed: number): Entry[] {
  const r = rng(seed * 7919 + h * 104729);
  return ROSTER[h].map(([dog, breed]) => {
    const ability = r();
    let time = BENCHMARK[h] * (1.03 + 0.4 * ability ** 1.2) + (r() - 0.5) * 0.9;
    // Masters runs are hard: a little over half of good teams come home clean.
    if (r() < 0.58 - 0.12 * ability) return { dog, breed, time, score: 100, qualified: true, note: 'Clean' };
    const [note, refusal] = ERRORS[Math.floor(r() * ERRORS.length)];
    if (refusal) time += 2.2 + r() * 2.5;
    return { dog, breed, time, score: refusal ? 95 : 100, qualified: false, note };
  });
}

/** Qualifiers by score then time; everyone else is unplaced. */
export const rank = (entries: Entry[]) =>
  [...entries].sort((a, b) => Number(b.qualified) - Number(a.qualified) || (a.qualified ? b.score - a.score : 0) || a.time - b.time);
