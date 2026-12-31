// TP02, the curved gallery, projecting drum and central light.
import type { Plane } from './shops';
import { Assembly, CREST, PLAZA, STONE as K, oculus, slab } from './tochoStone';

export function courses(a: Assembly, f: Plane, lo: number, hi: number, n: number, d = .04) {
  if (a.near) for (let i = 1; i < n; i++) {
    const y = lo + (hi - lo) * i / n;
    slab(a.out, f, 0, f.L, y - .023, y + .023, K.joint, d);
  }
}

function drumPanel(a: Assembly, f: Plane, round: boolean, lights: boolean, seed: number) {
  const { out, near } = a, s = out.solids, w = f.L;
  if (round) {
    const mid = 66.83, r = 1.42, low = mid - r, high = mid + r;
    slab(out, f, 0, w, 64.12, low, K.light);
    slab(out, f, 0, w, high, CREST, K.light);
    oculus(out, f, mid, 1.12, r);
    for (const sign of [-1, 1]) {
      const at = w / 2 + sign * (r + (w / 2 - r) / 2);
      slab(out, f, at - (w / 2 - r) / 2, at + (w / 2 - r) / 2, low, high, K.light);
      const rib = at + sign * .42;
      f.box(s, rib - .12, rib + .12, 64.92, 68.78, 0, .12, K.rim);
    }
  } else {
    slab(out, f, 0, w, 64.12, 65.79, K.light);
    slab(out, f, 0, w, 67.21, CREST, K.light);
    a.pane(f, 0, w, 65.79, 67.21, 1, 121 + seed, 0, '#243238');
    f.box(s, 0, .11, 65.76, 67.24, -.03, .08, K.sash);
    if (near) f.box(s, w - .2, w - .025, 65.01, 68.5, -.02, .105, K.light);
  }
  for (const y of [64.76, 68.74, 69.48]) slab(out, f, 0, w, y, y + .058, K.cap, .05);
  if (near) slab(out, f, 0, .031, 64.12, CREST, K.cap, .02);
  if (lights) for (const q of [-.32, .32]) {
    const u = w / 2 + q;
    f.box(s, u - .29, u + .29, 64.06, 64.13, -1.78, -1.17, K.dark, 32);
    if (near) f.box(s, u - .18, u + .18, 64.03, 64.1, -1.69, -1.26, K.sash, 32);
  }
}

/** In plan the upper drum bows out into the plaza. Its soffit ends
 * up to six metres in front of the row of windows immediately below. */
export function drum(a: Assembly) {
  const zs = [-21.6, -19.2, -16.5, -13.6, -10.58, -7.39, -4.22, -2.78,
    2.78, 4.22, 7.39, 10.58, 13.6, 16.5, 19.2, 21.6];
  const x = (z: number) => 85.45 - Math.sqrt(32.94 ** 2 - z * z);
  const s = a.out.solids;
  for (let i = 1; i < zs.length; i++) {
    const z = zs[i - 1], t = zs[i], f = a.line(x(z), z, x(t), t);
    drumPanel(a, f, z < 0 && t > 0, [4, 5, 6, 10, 11, 12].includes(i), i);
    s.quad(a.p(x(z), z, 64.12), a.p(65, z, 64.12), a.p(65, t, 64.12), a.p(x(t), t, 64.12), K.shade);
    if (a.near) f.box(s, 0, .03, 64.075, 64.13, -6, 0, K.joint, 32);
  }
  return zs.reverse().map(z => a.p(x(z), z, CREST));
}

/** Three narrow lights between the heavier piers. The windows above
 * the doors are lower and the two middle ones form a double opening. */
export function gallery(a: Assembly) {
  const { out, near } = a, s = out.solids;
  const half = Math.asin(14.96 / PLAZA.radius);
  // The two surveyed jambs are about 66 cm closer to the plaza
  // than the end of the curve. Close the reveals above the stairs.
  const end = PLAZA.radius * Math.cos(half);
  for (const f of [a.line(55.86, -14.96, end, -14.96), a.line(end, 14.96, 55.92, 14.89)]) {
    slab(out, f, 0, f.L, 49.32, 64.12, K.wall);
    courses(a, f, 49.32, 64.12, 10, .017);
  }
  for (let i = -3; i < 3; i++) {
    const point = (k: number) => {
      const angle = k * half / 3;
      return [PLAZA.radius * Math.cos(angle), PLAZA.radius * Math.sin(angle)] as const;
    };
    const f = a.line(...point(i), ...point(i + 1)), w = f.L;
    const lo = 49.32, hi = 64.12;
    slab(out, f, 0, w, lo, 50.96, K.wall);
    slab(out, f, 0, w, 53.18, 54.92, K.wall);
    slab(out, f, 0, w, 60.98, hi, K.wall);
    courses(a, f, lo, 50.96, 3);
    courses(a, f, 53.18, 54.92, 3);
    courses(a, f, 60.98, hi, 4);
    slab(out, f, .29, w - .29, 53.63, 54.36, K.bronze, .058);
    for (const upper of [false, true]) {
      const y = upper ? 54.92 : 50.96, H = upper ? 60.98 : 53.18;
      a.pane(f, 0, w, y, H, 3, 540 + i, 0, upper ? '#29383a' : '#456261', upper ? 2 : 1);
      for (let j = 0; j <= 3; j++) {
        if (!upper && ((i === -1 && j === 2) || (!i && j === 1))) continue;
        const u = w * j / 3, half = j % 3 ? .18 : .3;
        f.box(s, Math.max(0, u - half), Math.min(w, u + half), y, H, -.025, near ? .16 : .06, K.wall, 11);
      }
      if (upper) slab(out, f, 0, w, 57.04, 58.77, K.bronze, .027);
    }
  }
}
