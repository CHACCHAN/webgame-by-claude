// TP02: low stone edging and flowers in the rings around the plaza,
// where the survey records the perimeter as a tall garden hedge.
import { LEVEL, RUN, type Run } from './format';
import { Dice, paint, STUFF, type V3 } from './mesh';
import { addRun, type StreetOut } from './street';
import { atPlaza } from './tochoPaving';
import { PLAZA } from './tochoStone';

export function flowerBed(r: Run, corner: readonly [number, number]) {
  if (r.t !== RUN.fence || r.p !== 2 || r.level !== LEVEL.ground || !atPlaza(corner) || r.pts.length < 4) return false;
  for (let i = 0; i < r.pts.length; i += 2) {
    const x = corner[0] + r.pts[i] / 100 - PLAZA.x, z = corner[1] + r.pts[i + 1] / 100 - PLAZA.z;
    const d = Math.hypot(x, z);
    if (x * PLAZA.dx + z * PLAZA.dz < 18 || d < 51 || d > 58.63) return false;
  }
  return true;
}

const border = paint('#a8a295', STUFF.concrete);
const edge = paint('#cdc9be', STUFF.concrete);
const leaves = paint('#4e6125', STUFF.leaf);
const flowers = ['#fbcb45', '#f6e6c9', '#e18a28', '#993e46', '#ece3bf'].map(c => paint(c, STUFF.leaf));

export function addFlowerBed(o: StreetOut, r: Run, y: (x: number, z: number) => number, seed: number) {
  // RUN.hedge width 6 dm gives the same 25 cm posts, with the same
  // spacing, as the original fence. Only the green core is lower.
  // The beds and their edging form the silhouette. Only the small
  // blossoms use the near-detail stream, with a shared tip per bloom.
  addRun({ ...o, low: o.tall }, { ...r, t: RUN.hedge, p: 6 }, y, seed);
  const s = o.tall, petals = o.low, d = new Dice(seed ^ 473);
  for (let i = 2; i < r.pts.length; i += 2) {
    const x = r.pts[i - 2] / 100, z = r.pts[i - 1] / 100;
    const dx = r.pts[i] / 100 - x, dz = r.pts[i + 1] / 100 - z;
    const length = Math.hypot(dx, dz);
    if (length < .24) continue;
    const ux = dx / length, uz = dz / length;
    const a = y(x, z), b = y(x + dx, z + dz);
    const at = (u: number, v: number, h: number): V3 =>
      [x + u * ux - v * uz, a + u / length * (b - a) + h, z + u * uz + v * ux];
    for (const sign of [-1, 1]) {
      const l = sign > 0 ? 0 : length, h = length - l, v = sign * .25;
      const A = at(l, v, .2), B = at(h, v, .2);
      s.quad(at(l, v, -.12), at(h, v, -.12), B, A, border);
      s.quad(A, B, at(h, v * .62, .2), at(l, v * .62, .2), edge);
    }
    const n = Math.max(1, Math.round(length / (o.planted ? .235 : .42))), color = d.pick(flowers);
    for (let j = 0; j < n; j++) {
      const u = length * (j + .5) / n, v = d.range(-.09, .09);
      const h = o.planted ? d.range(.375, .468) : d.range(.525, .61), r = d.range(.066, .108);
      const tip = at(u, v, h), c = d.chance(.52) ? color : d.pick(flowers);
      const A = at(u - r, v - .63 * r, h - .085), B = at(u, v + r, h - .069);
      const C = at(u + r, v - .79 * r, h - .067);
      const flower = petals.vertex(...tip, 0, 1, 0, c);
      const tint = d.chance(.4) ? leaves : c;
      const left = petals.vertex(...A, -.64 * ux, .77, -.64 * uz, tint);
      const rear = petals.vertex(...B, -.64 * uz, .77, .64 * ux, c);
      const right = petals.vertex(...C, .64 * ux, .77, .64 * uz, tint);
      petals.index.push3(left, rear, flower);
      petals.index.push3(rear, right, flower);
      petals.index.push3(right, left, flower);
    }
  }
}
