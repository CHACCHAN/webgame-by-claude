// The face on the side of the hotel (TP00).
import { Assembly, CREST, STONE as K, oculus, slab } from './tochoStone';
import { courses } from './tochoDrum';
import { Plane } from './shops';

/** A thin white sash set back between the two stone pilasters. */
function light(a: Assembly, f: Plane, u: number, v: number, lo: number, hi: number, three = false) {
  const { out, near } = a, s = out.solids;
  a.pane(f, u, v, lo, hi, three ? 3 : 2, Math.round(u * 631), -.095, '#344449');
  if (near) {
    for (let i = 0; i < (three ? 4 : 3); i++) {
      const x = u + i * (v - u) / (three ? 3 : 2);
      f.box(s, x - .045, x + .045, lo, hi, -.1, .02, K.sash, 11);
    }
    for (const y of [lo + .39, hi - .42]) slab(out, f, u, v, y - .12, y + .12, K.sash, -.04);
  }
}

function parapet(a: Assembly) {
  const { out, near } = a, s = out.solids;
  // The surveyed parapet dips from the square ends to the moulding below the oculus.
  const xs = [90.23, 90.77, 91.14, 91.35, 91.35, 91.14, 90.77, 90.23];
  const zs = [9.4, 7.03, 4.18, 1.59, -1.59, -4.18, -7.03, -9.4];
  for (let i = 1; i < xs.length; i++) {
    const f = a.line(xs[i - 1], zs[i - 1], xs[i], zs[i]);
    const w = f.L;
    if (i === 4) {
      const r = 1.51, mid = 68.07;
      slab(out, f, 0, w, 65.92, mid - r, K.light);
      slab(out, f, 0, w, mid + r, CREST, K.light);
      for (const u of [0, w / 2 + r]) slab(out, f, u, u + w / 2 - r, mid - r, mid + r, K.light);
      oculus(out, f, mid, 1.18, r);
    } else {
      slab(out, f, 0, w, 65.92, CREST, K.light);
      if (i === 3 || i === 5) for (const u of [.64, w - .58]) f.box(s, u - .13, u + .13, 65.94, 69.52, 0, .12, K.rim);
    }
    if (near) {
      courses(a, f, 66.12, CREST, 3);
      slab(out, f, 0, .034, 66, CREST, K.cap, .04);
    }
    const z = zs[i - 1], t = zs[i];
    s.quad(a.p(xs[i - 1], z, 66.02), a.p(92.15, z, 66.02), a.p(92.15, t, 66.02), a.p(xs[i], t, 66.02), K.cap);
  }
  return xs.map((x, i) => a.p(x, zs[i], CREST)).reverse();
}

// The lower entrance is only partly visible in TP00. Keep its foot
// on the survey. The centre has a curved transom and the piers turn
// into the side lights under the lintel.
function entrance(a: Assembly, f: Plane) {
  const { out, near } = a, s = out.solids, mid = f.L / 2;
  const y = 34, h = 47.13, radius = 8.26;
  for (const sign of [-1, 1]) {
    const from = (u: number) => mid + u * sign;
    const between = (p: number, q: number) => [Math.min(from(p), from(q)), Math.max(from(p), from(q))] as const;
    const [l, r] = between(12, 14.16);
    a.pane(f, l, r, y, h, 2, 272 + sign, -.06, '#203b38', 2);
    for (const [u, v] of [between(14.16, mid), between(radius, 12)]) {
      f.box(s, u, v, y, h, -.145, .036, K.wall, 11);
      if (near) for (let i = 1; i < 11; i++) {
        const t = h - i * .96;
        slab(out, f, u, v, t, t + .024, K.joint, .062);
      }
    }
  }
  const wide = radius / 6;
  for (let j = -6; j < 6; j++) {
    const u = mid + wide * j, v = u + wide;
    const at = (x: number) => .076 - Math.pow(x / 6, 2) * .19;
    const [x, , z] = f.p(u, 0, at(j)), [X, , Z] = f.p(v, 0, at(j + 1));
    const g = new Plane(X, Z, x, z, 0, Math.hypot(x - X, z - Z));
    a.pane(g, 0, g.L, y, h, 12, 331, 0, '#153531', 2, (6 + j) * wide, 2 * radius);
    slab(out, g, 0, g.L, 44.09, 44.32, K.cap, .047);
    if (near) {
      g.box(s, 0, .064, y, h, -.036, .077, K.sash, 11);
      slab(out, g, 0, g.L, h - .28, h, K.bronze, .04);
      if (Math.abs(j + .5) < 2) slab(out, g, .04, .112, 41.5, 42.66, K.rim, .136);
    }
  }
}

function shadowBands(a: Assembly, f: Plane) {
  const o = a.out, w = f.L;
  slab(o, f, 0, w, 34, CREST, K.wall);
  const wide = w * .055;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    const u = w * (.09 + .46 * i + .102 * j);
    for (let k = 0; k < 6; k++) {
      const low = 65.57 - k * 3.89;
      slab(o, f, u, u + wide, low, low + 1.52, K.bronze, .049);
      if (a.near) for (const y of [low - 1.09, low + 1.81])
        slab(o, f, u, u + wide, y, y + .63, K.bronze, .049);
    }
    slab(o, f, u, u + wide, 36.5, 44.52, K.bronze, .049);
  }
  courses(a, f, 37.1, 68.22, 16, .028);
  slab(o, f, .75, w - .75, 70.05, 70.24, K.bronze, .035);
}

export function tochoFront(a: Assembly) {
  const { out, near } = a, s = out.solids;
  const f = a.line(92.15, 16.3, 92.15, -16.3), w = f.L, mid = w / 2;
  const inner = parapet(a);
  entrance(a, f);
  for (const z of [-1, 1]) {
    const end = z * 12.85, g = a.line(92.15, end + 3.45, 92.15, end - 3.45);
    slab(out, g, 0, g.L, 68.24, CREST, K.wall);
    slab(out, g, 0, g.L, 66.02, 68.24, K.joint, -.15);
    light(a, g, .72, 3.1, 66.02, 68.24, true);
    light(a, g, 3.8, 6.18, 66.02, 68.24, true);
    for (const u of [0, 3.1, 6.18]) g.box(s, u, u + .72, 66.02, 68.24, -.17, 0, K.wall, 11);
    a.block(87.94, end - 3.45, 92.15, end + 3.45, 66.02, CREST, K.wall, 12);
    const sx = z > 0 ? 88.46 : 88.17, edge = z > 0 ? 25.73 : -26.11;
    const wing = a.line(sx, Math.max(edge, z * 16.3), sx, Math.min(edge, z * 16.3));
    shadowBands(a, wing);
    const ret = z < 0 ? a.line(92.15, -16.3, sx, -16.3) : a.line(sx, 16.3, 92.15, 16.3);
    slab(out, ret, 0, ret.L, 34, 66.02, K.wall);
    courses(a, ret, 36, 66, 20);
  }
  for (const [lo, hi, depth] of [[47.13, 48.52, 3.17], [51.18, 52.92, 3.17],
    [56.16, 57.95, 3.17], [64.18, 66.02, .37]]) {
    f.box(s, 0, w, lo, hi, -depth, 0, K.wall, lo < 60 ? 56 : 40);
    courses(a, f, lo, hi, 3);
    for (const sign of [-1, 1]) {
      const u = mid + sign * 3.17;
      slab(out, f, u - .155, u + .155, lo + .4, hi - .42, K.rim, .018);
      if (near) for (const at of [u - sign * 1.77, mid + sign * .18])
        slab(out, f, at - .18, at + .18, lo + .4, hi - .42, K.bronze, .02);
    }
    if (lo !== 56.16) for (const end of [0, w]) {
      const u = end ? w - 3.17 : 0;
      slab(out, f, u, u + 3.17, lo + .44, hi - .44, K.bronze, .048);
    }
    if (near && lo < 60) for (let i = 1; i < 32; i++) {
      f.box(s, i, i + .042, lo - .039, lo + .01, -3.06, 0, K.shade, 32);
    }
  }

  for (const [y, h] of [[48.52, 51.18], [52.92, 56.16]]) {
    const back = 3.14;
    a.pane(f, 0, w, y, h, 18, Math.round(317 + y), -back, '#364441');
    if (near) for (let i = 0; i <= 18; i++) {
      const x = w * i / 18;
      f.box(s, x - .046, x + .046, y, h, -back - .04, .12 - back, K.sash, 11);
      if (i % 3 === 1) for (const v of [.31, .71])
        f.box(s, x + v, x + v + .21, h - .05, h + .01, -2.55, -1.51, K.light, 32);
    }
    for (const k of [0, w - .75]) f.box(s, k, k + .75, y, h, -back - .08, .01, K.wall, 11);
  }

  const lo = 57.95, hi = 64.18;
  for (let i = 0; i < 5; i++) {
    const u = i * w / 5, span = w / 5;
    const pier = i === 2 ? .5 : .42;
    f.box(s, u, u + pier, lo, hi, -.15, 0, K.wall, 11);
    f.box(s, u + span - pier, u + span, lo, hi, -.15, 0, K.wall, 11);
    if (i === 2) {
      for (const [l, h] of [[lo, 60.12], [60.72, hi]]) {
        for (let j = 0; j < 4; j++) {
          const x = u + pier + j * (span - 2 * pier) / 4;
          light(a, f, x, x + (span - 2 * pier) / 4, l, h);
        }
      }
      f.box(s, u + pier, u + span - pier, 60.12, 60.72, -.16, 0, K.wall, 56);
    } else {
      for (const j of [u + pier, u + span / 2 + .185]) {
        const k = j + span / 2 - pier - .185;
        light(a, f, j, k, lo, 60.12, true);
        slab(out, f, j, k, 60.12, 62.01, K.bronze, -.081);
        light(a, f, j, k, 62.01, hi, true);
      }
      f.box(s, u + span / 2 - .185, u + span / 2 + .185, lo, hi, -.16, 0, K.wall, 11);
    }
  }
  return [a.p(88.17, -16.3, CREST), a.p(92.15, -16.3, CREST), a.p(92.15, -9.4, CREST),
    ...inner, a.p(92.15, 9.4, CREST), a.p(92.15, 16.3, CREST), a.p(88.46, 16.3, CREST)];
}
