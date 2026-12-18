// Take-off windows in seconds at cruise and flat out.
import { BREEDS } from '../src/sim/breeds.ts';
import { jumpElements, type ObType } from '../src/sim/course.ts';
import { takeoffWindow } from '../src/sim/dog.ts';
for (const b of BREEDS) console.log(b.id.padEnd(9), (['bar', 'panel', 'double', 'triple', 'broad', 'tire'] as ObType[]).map((t) => t + ' ' + [0.7, 0.95].map((k) => { const v = b.topSpeed * k, w = takeoffWindow(b, jumpElements(t, b.heightClass), v); return ((w.far - w.near) / v).toFixed(2); }).join('/')).join('  '));
