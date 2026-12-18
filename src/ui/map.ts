import { COURSE, RING, SPEC, buildPath, buildSolids, centre, isJump, defPose } from '../sim/course.ts';

const DEG = 180 / Math.PI;
/** Top-down course plan, the kind handed out before the walk-through. */
export function courseMap(highlight = -1): string {
  const f = (n: number) => n.toFixed(2);
  let s = `<rect x="${-RING.hx}" y="${-RING.hz}" width="${2 * RING.hx}" height="${2 * RING.hz}" fill="#f7f4ea"/>`;
  const path = buildPath(20);
  s += `<polyline fill="none" stroke="#9db4c6" stroke-width=".12" stroke-dasharray=".5 .35" points="${path.filter((_, i) => i % 3 === 0).map((p) => `${f(p.x)},${f(p.z)}`).join(' ')}"/>`;
  for (const b of buildSolids(20)) {
    const col = b.ob === highlight ? '#d8412f' : '#2557a7';
    if (b.kind === 'circle') s += `<circle cx="${f(b.x)}" cy="${f(b.z)}" r="${f(Math.max(b.r, 0.13))}" fill="${col}"/>`;
    else s += `<rect transform="translate(${f(b.pose.x)} ${f(b.pose.z)}) rotate(${f(b.pose.yaw * DEG)})" x="${f(-Math.max(b.hl, 0.06))}" y="${f(-b.hw)}" width="${f(2 * Math.max(b.hl, 0.06))}" height="${f(2 * b.hw)}" fill="${col}"/>`;
  }
  COURSE.forEach((o, i) => {
    const p = defPose(o), col = i === highlight ? '#d8412f' : '#2557a7';
    if (o.type === 'dogwalk') s += `<rect transform="translate(${f(p.x)} ${f(p.z)}) rotate(${f(o.deg)})" x="0" y="-.15" width="10.5" height=".3" fill="${col}"/>`;
    if (o.type === 'broad') s += `<rect transform="translate(${f(p.x)} ${f(p.z)}) rotate(${f(o.deg)})" x="-.5" y="${-SPEC.barLength / 2}" width="1" height="${SPEC.barLength}" fill="${col}"/>`;
    const c = centre(o), off = isJump(o.type) ? 1.75 : 1.25;
    const x = c.x + Math.sin(c.yaw) * off, z = c.z - Math.cos(c.yaw) * off;
    s += `<circle cx="${f(x)}" cy="${f(z)}" r=".82" fill="${i === highlight ? '#d8412f' : '#101a28'}"/><text x="${f(x)}" y="${f(z + 0.4)}" text-anchor="middle" fill="#fff">${o.n}</text>`;
  });
  return `<svg class="map" role="img" aria-label="Course map" viewBox="${-RING.hx} ${-RING.hz} ${2 * RING.hx} ${2 * RING.hz}">${s}<g class="here"></g></svg>`;
}
