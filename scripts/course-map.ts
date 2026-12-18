// Prints spacing against the regulations and writes a top-down SVG of the course.
import { writeFileSync } from 'node:fs';
import { COURSE, RING, buildPath, buildSolids, courseLength, gaps } from '../src/sim/course.ts';
import { BREEDS, standardCourseTime } from '../src/sim/breeds.ts';
import { YD } from '../src/sim/math.ts';
const path = buildPath(20);
for (const g of gaps()) {
  const spread = ['double', 'triple', 'broad'].includes(g.type), jump = spread || ['bar', 'panel', 'tire'].includes(g.type);
  const min = spread ? 6.4 : jump ? 5.49 : 4.57;
  console.log(`${g.from}->${g.to} ${g.type.padEnd(8)} ${g.metres.toFixed(2)} m ${g.metres < min ? 'SHORT (min ' + min + ')' : g.metres > 9.15 ? 'LONG' : ''}`);
}
const len = courseLength(path);
console.log('length', len.toFixed(1), 'm', (len / YD).toFixed(0), 'yd; tightest radius', (1 / Math.max(...path.filter((p) => !p.rail).map((p) => Math.abs(p.k)))).toFixed(2));
for (const b of BREEDS) console.log(b.heightClass, 'SCT', standardCourseTime(b.heightClass, len));
const S = 26, X = (x: number) => ((x + RING.hx) * S).toFixed(1), Z = (z: number) => ((z + RING.hz) * S).toFixed(1);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * RING.hx * S}" height="${2 * RING.hz * S}"><rect width="100%" height="100%" fill="#2d6b55"/>`;
for (const s of buildSolids(20)) svg += s.kind === 'circle'
  ? `<circle cx="${X(s.x)}" cy="${Z(s.z)}" r="${s.r * S}" fill="#fc3"/>`
  : `<g transform="translate(${X(s.pose.x)} ${Z(s.pose.z)}) rotate(${(s.pose.yaw * 180) / Math.PI})"><rect x="${-s.hl * S}" y="${-s.hw * S}" width="${2 * s.hl * S}" height="${2 * s.hw * S}" fill="${s.barsOf !== undefined ? '#fff' : '#fc3'}"/></g>`;
svg += `<polyline fill="none" stroke="#9ef" stroke-width="2" points="${path.map((p) => X(p.x) + ',' + Z(p.z)).join(' ')}"/>`;
for (const o of COURSE) svg += `<text x="${X(o.x)}" y="${Z(o.z - 0.9)}" fill="#fff" font-size="20" font-family="sans-serif">${o.n}</text>`;
writeFileSync(process.argv[2], svg + '</svg>');
