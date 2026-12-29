import type { HouseOut } from './houses';
import { kitaFaces, type KitaTower } from './kitaPlan';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

const stone = paint('#c6c4be', STUFF.concrete), foot = paint('#999790', STUFF.concrete);
const edge = paint('#dad8d2', STUFF.concrete);
const lining = paint('#77776f', STUFF.concrete), lid = paint('#858783', STUFF.metal);
const voids = paint('#272c2b', STUFF.paint), steel = paint('#777d7a', STUFF.metal);
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// The opening under the projecting end. The blades sit behind the two
// cheeks. They face down and out so their leading edges catch the sky.
function mouth(s: Solids, low: Solids, a: V3, b: V3, c: V3, d: V3, near: boolean) {
  // The concrete flares by different amounts at the two cheeks. Put
  // the metalwork in the plane of the midpoints of the four edges.
  // Following all four corners twists the back through the blades.
  const lo = mix(a, b, .5), hi = mix(d, c, .5), left = mix(a, d, .5), right = mix(b, c, .5);
  const p = (u: number, v: number, recess: number): V3 => {
    const q = mix(lo, hi, v);
    q[0] += (u - .5) * (right[0] - left[0]);
    q[1] += recess;
    q[2] += (u - .5) * (right[2] - left[2]);
    return q;
  };
  // The thicker rim at the upper edge leaves room for the back of
  // the recess below the pitched roof, even at the narrower cheek.
  const start = .125, end = .84, pitch = (end - start) / 12;
  const frame = [a, b, c, d];
  const opening = [p(.064, start, 0), p(.936, start, 0), p(.936, end, 0), p(.064, end, 0)];
  const back = opening.map(([x, y, z]): V3 => [x, y + .14, z]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    s.quad(frame[i], frame[j], opening[j], opening[i], edge);
    s.quad(opening[i], opening[j], back[j], back[i], lining);
  }
  s.quad(back[0], back[1], back[2], back[3], voids);
  if (!near) return;
  for (let i = 0; i < 12; i++) {
    const v = start + pitch * (i + .04), top = v + .91 * pitch;
    low.quad(p(.064, v, .125), p(.936, v, .125), p(.936, top, .056), p(.064, top, .056), steel);
    low.quad(p(.064, top, .04), p(.936, top, .04), p(.936, top, .056), p(.064, top, .056), lid);
  }
  for (const u of [.35, .65]) {
    const l = u - .006, r = u + .006;
    low.quad(p(l, start, .03), p(r, start, .03), p(r, end, .03), p(l, end, .03), steel);
    low.quad(p(l, start, .14), p(l, start, .03), p(l, end, .03), p(l, end, .14), lid);
    low.quad(p(r, start, .03), p(r, start, .14), p(r, end, .14), p(r, end, .03), lid);
  }
}

// A 16 mm hard line breaks into dashes when seen across the junction.
// Spread the same darkening over 80 mm with a linear falloff on each side.
function joints(low: Solids, a: V3, b: V3, c: V3, d: V3, base: Paint) {
  const x = b[0] - a[0], z = b[2] - a[2], length = Math.hypot(x, z);
  const nx = -z / length, nz = x / length;
  const middle: Paint = [.78 * base[0], .78 * base[1], .78 * base[2], base[3]];
  const at = (p: V3, q: V3, t: number, tint: Paint) => {
    const [u, y, v] = mix(p, q, t);
    low.vertex(u + .007 * nx, y, v + .007 * nz, nx, 0, nz, tint);
  };
  const h = d[1] - a[1], levels = Math.max(1, Math.round(h / 1.22));
  for (let k = 1; k <= levels; k++) for (let row = 0; row < 3; row++) {
    const t = k / levels - (2 - row) * .04 / h;
    const tint = row === 1 ? middle : base, i = low.count;
    at(a, d, t, tint);
    at(b, c, t, tint);
    if (row > 0) {
      low.index.push3(i - 2, i - 1, i + 1);
      low.index.push3(i - 2, i + 1, i);
    }
  }
}

export function addKitaTower({ solids, low }: HouseOut, { rings, mouth: outer }: KitaTower, near: boolean) {
  const lip = rings.length - 2;
  kitaFaces(rings, (a, b, c, d, k, side) => {
    if (k === lip && side === outer) return mouth(solids, low, a, b, c, d, near);
    const gable = side === 0 || side === 2;
    const material = k === 1 ? foot : side === 4 ? lid : !gable && k > lip ? lining : stone;
    if (gable || side === 4) solids.quad(a, b, c, d, material);
    else {
      solids.tri(a, b, c, material);
      solids.tri(a, c, d, material);
    }
    if (near && gable) joints(low, a, b, c, d, material);
  });
}
