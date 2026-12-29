import type { HouseOut } from './houses';
import { kitaFaces, type KitaTower } from './kitaPlan';
import { paint, STUFF, type Solids, type V3 } from './mesh';

const stone = paint('#c6c4be', STUFF.concrete), foot = paint('#999790', STUFF.concrete);
const joint = paint('#85827e', STUFF.concrete), edge = paint('#dad8d2', STUFF.concrete);
const lining = paint('#77776f', STUFF.concrete), lid = paint('#858783', STUFF.metal);
const voids = paint('#272c2b', STUFF.paint), steel = paint('#777d7a', STUFF.metal);
const mix = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// The opening under the projecting end. The blades sit behind the two
// cheeks. They face down and out so their leading edges catch the sky.
function mouth(s: Solids, low: Solids, a: V3, b: V3, c: V3, d: V3, near: boolean) {
  const p = (u: number, v: number, recess: number): V3 => {
    const q = mix(mix(a, b, u), mix(d, c, u), v);
    q[1] += recess;
    return q;
  };
  // The thicker rim at the upper edge leaves room for the back of
  // the recess below the pitched roof, even at the narrower cheek.
  const start = .06, end = .89, pitch = (end - start) / 12;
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
  for (const u of [.35, .65])
    low.quad(p(u - .006, start, .03), p(u + .006, start, .03), p(u + .006, end, .03), p(u - .006, end, .03), steel);
}

function joints(low: Solids, a: V3, b: V3, c: V3, d: V3) {
  const x = b[0] - a[0], z = b[2] - a[2], step = .007 / Math.hypot(x, z);
  const at = (p: V3, q: V3, t: number): V3 => {
    const [u, y, v] = mix(p, q, t);
    return [u - z * step, y, v + x * step];
  };
  const h = d[1] - a[1], levels = Math.max(1, Math.round(h / 1.22));
  for (let k = 1; k <= levels; k++) {
    const t = k / levels, f = t - .016 / h;
    low.quad(at(a, d, f), at(b, c, f), at(b, c, t), at(a, d, t), joint);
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
    if (near && gable) joints(low, a, b, c, d);
  });
}
