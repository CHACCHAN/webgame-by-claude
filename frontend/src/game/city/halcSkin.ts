// The tall slits share one cadence across the three facets of the
// bend. Where a pane crosses an arris, turn it with the wall.
import { MAT as M, MIYO, district, name, panel } from './halcParts';
import type { HouseOut } from './houses';
import { letters } from './guardWestType';
import { paint, STUFF } from './mesh';
import { bar } from './shapes';
import { Plane } from './shops';
import { CASE, MAKE } from './signs';
import type { Assembly } from './tochoStone';

const START = 59.19, HEAD = 67.97;
const BLUE = paint('#1c5592', STUFF.board, .43);
const GREEN = paint('#246451', STUFF.board, .53);

function slots(f: Plane, side: number) {
  // (first, pitch, count) for the complete bar. The phase of the
  // curved section is measured along the whole folded elevation.
  if (side === 6) return [2.532, 2.369, 10];
  if (side === 2) return [1.149, 2.254, 27];
  if (side === 11) return [8.66, 2.143, 14];
  const start = side === 5 ? 24.415 : side === 4 ? 33.068 : 39.969;
  const first = 26.042 - start;
  const skip = Math.max(0, Math.ceil((-.536 - first) / 2.277));
  const stop = Math.min(9, Math.ceil((f.L + .536 - first) / 2.277));
  return [first + skip * 2.277, 2.277, stop - skip];
}

export function windows(a: Assembly, f: Plane, side: number) {
  const s = a.out.solids, [first, pitch, count] = slots(f, side);
  // Glazing behind baked enamel. The dark metal at the cut edge of
  // each pier and the sills give a grazing view the depth of the pane.
  let last = 0;
  const pier = (l: number, r: number) => {
    if (r > l) f.box(s, l, r, START, HEAD, 0, .131, M.smooth, 11);
  };
  for (let k = 0; k < count; k++) {
    const u = first + pitch * k, x = Math.max(0, u - .536), y = Math.min(f.L, u + .536);
    pier(last, x);
    a.pane(f, x, y, START, HEAD, 1, 83 * side + k, .029, '#293b45', 2, x - u + .536, 1.072);
    if (a.near) {
      for (let j = 1; j < 5; j++) {
        const h = START + (HEAD - START) * j / 5;
        f.box(s, x, y, h - .033, h + .033, .021, .106, M.sill, 56);
      }
      if (x > .04) panel(s, f, x, x + .04, START, HEAD, .109, M.frame);
      if (y < f.L - .04) panel(s, f, y - .04, y, START, HEAD, .109, M.frame);
      // The joints below the windows continue down the solid wall.
      for (const u of [x, y]) {
        if (u < .03 || u > f.L - .03) continue;
        panel(s, f, u - .011, u + .011, 48.66, START, .035, M.sill);
        panel(s, f, u - .011, u + .011, HEAD, 69.38, .035, M.sill);
      }
      if (y - x > .9 && (k + 3 * side) % 4 === 1) {
        const h = k % 3 === 1 ? 55.76 : 53.62;
        f.box(s, x + .06, y - .06, h, h + 1.19, 0, .053, M.smooth, 59);
        panel(s, f, x + .06, y - .06, h, h + .043, .061, M.frame);
        s.tri(f.p(u, h + .946, .064), f.p(u + .068, h + 1.076, .064), f.p(u - .068, h + 1.076, .064), M.red);
      }
    }
    last = y;
  }
  pier(last, f.L);
  f.box(s, 0, f.L, START - .093, START, 0, .181, M.frame, 56);
  f.box(s, 0, f.L, HEAD, HEAD + .081, 0, .159, M.frame, 56);
  if (a.near) for (const y of [51.12, 54.07, 57.16, 68.73]) panel(s, f, 0, f.L, y, y + .025, .044, M.sill);
}

function banners(o: HouseOut, f: Plane, near: boolean, x: number, width: number, short: boolean, east = false) {
  const s = o.solids, ink = o.street?.tall ?? s;
  const left = x - .056, count = short ? 5 : 4, right = x + width * count + .056;
  const top = 69.88, low = short ? 60.53 : 51.93;
  for (const y of [low, top]) f.box(s, left, right, y - .089, y, .182, .439, M.edge, 63);
  for (let i = 0; i <= count; i++) {
    const t = x + i * width;
    f.box(s, t - .04, t + .04, low, top + 1.21, .283, .4, M.edge, 63);
    f.box(s, t - .04, t + .04, top + 1.14, top + 1.21, -.37, .38, M.edge, 63);
    if (i === count) continue;
    const u = t + width * .5, l = t + .069, r = t + width - .069;
    if (short) {
      // Hanging vinyl and its printed floor strip, separated from
      // the window rails. The pictures come from the city's own sheet.
      panel(s, f, l, r, low, top, .332, M.wall);
      panel(ink, f, l, r, low, low + .83, .361, M.navy);
      letters(ink, f, i < 2 ? '7F' : i === 2 ? '2F' : '4F', u - .531, u + .531, low + .05, low + .78, .392, M.paper);
      f.board(o.walls, 'V', [12, 1, 9, 7, 8][i], l, r, low + .83, top, .376, .39,
        { make: MAKE.vinyl, box: CASE.white, seed: 671 + i, wear: .05 });
    } else {
      const red = i === 1, blue = i === 2;
      panel(ink, f, l, r, low, top, .347, red ? M.red : blue ? BLUE : M.paper);
      const tone = red || blue ? M.paper : i === 0 ? M.ink : GREEN;
      const word = i === 0 ? 'MIYO' : red ? 'ヒカリ堂' : blue ? '新宿西口' : east ? '4F7F' : '7F2F';
      for (let j = 0; j < word.length; j++) {
        const h = top - 1.22 - j * 3.1;
        letters(ink, f, word[j], l + .07, r - .07, h - 2.91, h, .398, tone,
          i === 0 || blue ? MIYO : undefined, red ? undefined : blue ? .518 : .694);
        if (j === 1 && i === 3) panel(ink, f, l + .14, r - .14, h - 3.049, h - 2.971, .39, tone);
      }
      panel(ink, f, l + .09, r - .09, low + 2.54, low + 2.62, .388, tone);
      if (near && east && i < 3)
        letters(ink, f, ['4F', '7F', '2F'][i], u - .673, u + .673, low + .63, low + 1.86, .395, tone);
      else if (near && east) district(ink, f, u, low + .76, width * .86, .718, .395, tone);
      else if (near) name(ink, f, u, low + .76, width * .86, 1.01, .395, blue || i === 3, tone);
    }
    if (!near) continue;
    // Lamp arm and conical reflector. All of these are part of the
    // facade, with no additional lights or shadow maps.
    f.box(s, u - .04, u + .04, top + 1.157, top + 1.229, -.34, 1.78, M.edge, 63);
    const [px, , pz] = f.p(u, top, 1.78);
    s.tube(px, pz, top + .93, top + 1.18, .039, .03, 5, M.frame);
    s.tube(px, pz, top + .78, top + .98, .249, .087, 8, M.edge, false);
    s.tube(px, pz, top + .751, top + .79, .209, .209, 8, M.lamp);
  }
  if (near) bar(s, f.p(left, top + 1.19, .34), f.p(right, top + 1.19, .34), .05, .05, 4, M.edge);
}

// The face of each long sign pitches back by 33 cm. The lettering
// follows the same plane and remains tight against the enamel.
export function storeName(o: HouseOut, f: Plane, side: number, near: boolean) {
  const s = o.solids, ink = o.street?.tall ?? s;
  const sign = new Plane(f.ax, f.az, f.bx, f.bz, 0, f.L);
  sign.p = (u, y, d) => f.p(u, y, d + 1.076 - (y - 48.4) * .12);
  const n = side === 2 ? 5 : 1;
  for (let k = 0; k < n; k++) {
    const l = f.L * k / n, r = f.L * (k + 1) / n, u = (l + r) / 2;
    const red = side !== 2 || k % 2 === 1;
    panel(ink, sign, l, r, 48.39, 51.16, 0, red ? M.paper : M.navy);
    const divider = red ? M.sill : M.ink;
    s.quad(f.p(l, 48.02, .941), f.p(r, 48.02, .941), sign.p(r, 48.39, 0), sign.p(l, 48.39, 0), divider);
    if (n > 1 || side === 3) name(ink, sign, u, 49.02, red ? 5.55 : 4.16, red ? 1.28 : 1.64, .039, red);
    if (near) {
      if (n > 1) name(ink, sign, u, 48.53, 1.33, .406, .045, !red, red ? M.ink : M.paper);
      const m = Math.ceil((r - l) / 2.69);
      for (let j = 0; j < m; j++) {
        const t = l + (r - l) * (j + .5) / m;
        f.box(s, t - .028, t + .028, 51.19, 51.39, .78, 1.25, M.edge, 63);
        f.box(s, t - .147, t + .147, 51.36, 51.52, 1.19, 1.36, M.frame, 63);
      }
    }
  }
  for (const [u, v] of [[0, 1], [f.L, -1]]) {
    const a = sign.p(u, 48.39, 0), b = sign.p(u, 51.16, 0), c = f.p(u, 51.16, 0), d = f.p(u, 48.39, 0);
    if (v > 0) s.quad(a, b, c, d, M.edge);
    else s.quad(d, c, b, a, M.edge);
  }
  f.box(s, 0, f.L, 51.16, 51.286, 0, .878, M.smooth, 56);
  f.box(s, 0, f.L, 47.994, 48.061, 0, .954, M.edge, 59);
}

export function gallery(o: HouseOut, f: Plane, side: number, near: boolean) {
  const s = o.solids, ink = o.street?.tall ?? s;
  if (side === 2) {
    banners(o, f, near, 7.41, 2.266, true);
    banners(o, f, near, 51.38, 2.389, false);
  }
  if (side === 11) banners(o, f, near, 1.34, 2.148, false, true);
  if (side === 0 || side === 3) {
    if (side === 0) {
      for (const y of [60.82, 64.13]) f.box(s, 1.1, f.L - 1.1, y, y + .097, 0, .17, M.frame, 59);
      name(ink, f, f.L / 2, 60.38, 5.55, 4.87, .355, false, BLUE, near ? .356 : 0);
      district(ink, f, f.L / 2, 65.83, 4.71, 1.245, .173, M.frame, near ? .175 : 0);
    }
    const h = side === 3 ? 54.51 : 51.88;
    name(ink, f, f.L / 2, h, 4.62, 1.97, .146, false, BLUE, near ? .15 : 0);
    name(ink, f, f.L / 2, h + 2.15, 5.19, 1.14, .153, true, M.red, near ? .16 : 0);
  }
}
