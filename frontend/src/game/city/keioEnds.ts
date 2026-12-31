// The two pairs of blind ends have different sections. At the main
// hotel the landings project, at the south hotel they sit in a deep slot.
import type { Plane } from './shops';
import { type Assembly, slab } from './tochoStone';
import { K } from './keioRooms';

export function panel(a: Assembly, f: Plane, x: number, end: number, lo: number, hi: number, step: number, course = 3.3) {
  slab(a.out, f, x, end, lo, hi, K.china);
  if (!a.near) return;
  const n = Math.max(1, Math.round((end - x) / step));
  for (let i = 1; i < n; i++) {
    const u = x + (end - x) * i / n;
    slab(a.out, f, u - .014, u + .014, lo, hi, K.joint, .03);
  }
  for (let h = hi - course; h > lo + .05; h -= course)
    slab(a.out, f, x, end, h, h + .034, K.joint, .043);
}

// A concrete balcony with clipped outer corners, the slab underneath,
// the screen in front and its steel coping. Both sides return to the wall.
function landing(a: Assembly, f: Plane, l: number, r: number, y: number, d: number) {
  const s = a.out.solids;
  const profile = [[l, d], [l, d + 1.22], [l + .36, d + 1.58], [r - .36, d + 1.58], [r, d + 1.22], [r, d]];
  const p = (k: number, h: number) => f.p(profile[k][0], y + h, profile[k][1]);
  for (let k = 0; k < 5; k++) {
    s.quad(p(k, -.28), p(k + 1, -.28), p(k + 1, 1.05), p(k, 1.05), K.cast);
    if (a.near) s.quad(p(k, 1.05), p(k + 1, 1.05), p(k + 1, 1.147), p(k, 1.147), K.lip);
  }
  s.quad(p(5, -.28), p(4, -.28), p(1, -.28), p(0, -.28), K.shade);
  s.quad(p(4, -.28), p(3, -.28), p(2, -.28), p(1, -.28), K.shade);
  s.quad(p(0, 0), p(1, 0), p(4, 0), p(5, 0), K.joint);
  s.quad(p(1, 0), p(2, 0), p(3, 0), p(4, 0), K.joint);
  if (a.near) {
    slab(a.out, f, l + .54, l + 1.68, y, y + 2.22, K.glass, d + .04);
    f.box(s, l + .22, r - .22, y + .99, y + 1.08, d + 1.39, d + 1.55, K.frame, 23);
  }
}

export function mainEnd(a: Assembly, f: Plane, north: boolean) {
  const l = north ? (f.L - 6.45) / 2 : 0, r = f.L - l, d = north ? .015 : -1.34;
  if (north) {
    panel(a, f, 0, l, 35.2, 203.2, 1.84);
    panel(a, f, r, f.L, 35.2, 203.2, 1.84);
    topLights(a, f, .77, l - .2);
  } else {
    // The south end has a step in the survey, so close both of its
    // returns from the outside instead of repeating the upper balcony.
    f.box(a.out.solids, l, r, 45, 203.2, d, 0, K.china, 3);
    f.box(a.out.solids, l, r, 44.8, 45, d, .04, K.cast, 16);
  }
  slab(a.out, f, l, r, 35.2, 45, K.cast, north ? 0 : .04);
  slab(a.out, f, l, r, 45, 203.2, K.shade, d);
  f.box(a.out.solids, l, r, 201.76, 203.28, d - .09, d + 1.58, K.china, 63);
  for (let j = 0; j < 42; j++) landing(a, f, l + .02, r - .02, 61.38 + 3.3 * j, d);
  for (let j = 0; j < 4; j++) landing(a, f, l + .02, r - .02, 45.23 + 4.04 * j, d);
}

/** Three groups of small openings high in the blank end. */
export function topLights(a: Assembly, f: Plane, x: number, end: number) {
  const n = 4, w = (end - x) / n;
  for (const h of [191.24, 194.95, 199.5]) for (let k = 0; k < n; k++) {
    const u = x + w * (k + .5);
    slab(a.out, f, u - .284, u + .284, h, h + 1.52, K.glass, .078);
    if (a.near) f.box(a.out.solids, u - .327, u + .327, h - .08, h, .05, .23, K.lip);
  }
}

export function southEnd(a: Assembly, f: Plane, base: number, depth: number) {
  slab(a.out, f, 0, f.L, base, 165.7, K.shade);
  const out = a.out.solids;
  // TP04 looks obliquely into the south slot. The gallery must end
  // behind the return or it reads as another projecting staircase.
  f.box(out, 0, f.L, 162.94, 165.7, 0, depth - .12, K.china, 56);
  for (let i = 0; i < 29; i++) {
    const y = 65.93 + i * 3.23;
    f.box(out, 0, f.L, y - .21, y + .09, 0, depth - .25, K.flank, 56);
    f.box(out, 0, f.L, y, y + .97, depth - .4, depth - .2, K.cast, 28);
    if (a.near) {
      slab(a.out, f, .62, 1.83, y + .1, y + 2.12, K.dark, .08);
      f.box(out, 0, f.L, y + 1, y + 1.09, depth - .28, depth - .19, K.lip);
    }
  }
}
