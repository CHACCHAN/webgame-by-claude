// The banquet halls are mostly windowless. Narrow lights on the
// northeast corner (TP03), one row on the west and a sheltered forecourt
// at the southeast end (TP04/05). Floor elevations are estimates from
// the local road surface; the two sides differ by up to four metres.
import { hash, outer, paint, STUFF, type V3 } from './mesh';
import { Plane } from './shops';
import { type Assembly, slab } from './tochoStone';
import { panel } from './keioEnds';
import { K } from './keioRooms';

export function hotelPlane(p: number[], i: number) {
  const j = (i + 2) % p.length, x = p[i], z = p[i + 1], u = p[j], v = p[j + 1];
  return new Plane(x, z, u, v, 0, Math.hypot(x - u, z - v));
}

export function door(a: Assembly, f: Plane, x: number, w: number, ground: number, lintel: number, key: number) {
  const s = a.out.solids;
  a.pane(f, x, x + w, ground, lintel, 4, key, .087, '#293634');
  f.box(s, x - .14, x + w + .14, lintel, lintel + .23, 0, .48, K.frame);
  if (!a.near) return;
  const k = (x + w / 2);
  for (let j = 0; j <= 4; j++) {
    const u = x + j * w / 4;
    f.box(s, u - .037, u + .037, ground, lintel, .08, .152, K.frame);
  }
  f.box(s, x, x + w, ground + .94, ground + 1.015, .14, .164, K.lip);
  f.box(s, x, x + w, ground + 2.45, ground + 2.53, .11, .215, K.lip);
  for (const t of [-1, 1]) {
    const l = k + t * .16;
    f.box(s, l - .019, l + .019, ground + .76, ground + 1.32, .16, .206, K.lip);
  }
}

export function lobby(a: Assembly, f: Plane, key: number) {
  const cols = Math.max(2, Math.round(f.L / 5.7)), bay = f.L / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * bay, v = x + bay;
    door(a, f, x + .41, bay - .82, 39.41, 43.65, key + i);
    if (a.near) f.box(a.out.solids, x, x + .36, 39.21, 44.5, 0, .2, K.sill);
    if (i === 0 || i === cols - 1) continue;
    f.box(a.out.solids, x, v, 44.32, 44.57, 0, 2.13, K.frame, 63);
    f.box(a.out.solids, x, v, 44.56, 44.84, 0, 2.21, K.cast);
    if (a.near) {
      f.box(a.out.solids, x, v, 44.41, 44.46, 2.13, 2.17, K.lip);
      for (let n = 0; n < 5; n++) {
        const t = x + bay * (n + .5) / 5;
        f.box(a.out.solids, t - .034, t + .034, 44.21, 44.34, 0, 2.13, K.flank, 43);
      }
    }
  }
}

// TP03, TP04. Clipped strips set back from the coping. At the north
// corner the shorter hedge stops several metres before either edge.
// Keep the full silhouette at district range, the outer leaves close up.
export function planted(a: Assembly, f: Plane, h: number, seed: number, hall = false) {
  const u0 = hall ? 4.2 : .6, width = f.L - 2 * u0, base = h + (hall ? .2 : .5);
  if (width < .8) return;
  f.box(a.out.solids, u0, u0 + width, h - .04, base + .02, -1.48, -.68, K.flank, 31);
  const steps = Math.ceil(width / 2.4), parts = a.near ? 3 : 1;
  const n = steps * parts, leaves = paint('#354a22', STUFF.leaf);
  const last: V3[][] = [];
  for (let i = 0; i <= n; i++) {
    const k = Math.floor(i / parts), t = (i % parts) / parts;
    const crest = (1 - t) * hash(seed, k) + t * hash(seed, k + 1);
    const y = (hall ? .46 : .57) + .38 * crest + Math.sin(t * Math.PI) * (.14 * hash(seed, i, 1) - .07);
    for (let layer = 0; layer <= (a.near ? 1 : 0); layer++) {
      const e = layer * .047, v = .47 + .061 * crest + e, top = y + e;
      const u = u0 + width * i / n + (i === 0 ? -e : i === n ? e : 0);
      const point = (d: number, dy: number): V3 => [f.x(u, d - 1.08), base + dy, f.z(u, d - 1.08)];
      const section = [point(-.77 * v, 0), point(-v, top * .68), point(-.56 * v, top),
        point(.56 * v, top * .97), point(v, top * .74), point(.77 * v, 0)];
      const s = layer ? a.out.low : a.out.solids, c = layer ? outer(leaves) : leaves;
      const prev = last[layer];
      if (prev) for (let j = 0; j < 5; j++) s.quad(prev[j + 1], section[j + 1], section[j], prev[j], c);
      if (!i || i === n) {
        const q = i ? section : [...section].reverse();
        s.quad(q[0], q[1], q[4], q[5], c);
        s.quad(q[1], q[2], q[3], q[4], c);
      }
      last[layer] = section;
    }
  }
}

export function hall(a: Assembly, f: Plane, height: number, key: number, face?: 'north' | 'east') {
  const north = face === 'north';
  const ground = north ? 36.28 : 39.4, ceil = north ? 42.32 : 44.92;
  const s = a.out.solids, w = f.L, count = Math.max(1, Math.round(w / 7.6)), span = w / count;
  slab(a.out, f, 0, w, 35.2, ceil, K.dark);
  panel(a, f, 0, w, ceil, height, 1.6, 1.92);
  f.box(s, 0, w, ceil - .16, ceil + .16, 0, .84, K.china, 59);
  f.box(s, 0, w, height - .26, height, 0, .13, K.cast, 59);
  for (let i = 0; i < count; i++) {
    const x = i * span;
    if (span > 4 && (i % 3 === 1 || i === count - 1)) door(a, f, x + span * .19, span * .62, ground, ceil - .54, key + i);
    else if (span > 3.2) a.pane(f, x + .48, x + span - .48, ground, ceil - .33, 4, key + i, .079, '#2d3231');
    if (span < 4) continue;
    f.box(s, x, x + .52, 35.2, ceil - .16, 0, .24, K.cast);
    if (a.near) {
      f.box(s, x - .02, x + .54, 35.2, ground + .21, .05, .27, K.joint);
      f.box(s, x + .56, x + span, ceil - .38, ceil - .17, 0, .72, K.frame);
      f.box(s, x + .56, x + span, ground - .18, ground + .06, 0, .21, K.flank);
    }
  }
  if (face) planted(a, f, height, key, true);
  // The two walls share one strip of glass on the chamfer.
  if (height - ceil <= 11) return;
  for (let i = 0; i <= count; i++) {
    if ((north && !i) || (face === 'east' && i === count)) continue;
    if (i && i < count && i % 2 === 0) continue;
    const u = i === 0 ? .47 : i === count ? w - .47 : i * span;
    for (let j = 0; j < 3; j++) {
      const y = ceil + 1.05 + (height - ceil - 2.57) * j / 3;
      const hi = y + (height - ceil - 2.57) * .22;
      slab(a.out, f, u - .32, u + .32, y, hi, K.glass, .092);
      if (a.near) {
        slab(a.out, f, u - .307, u + .307, y + .09, y + .17, K.joint, .121);
        f.box(s, u - .38, u + .38, hi, hi + .11, 0, .18, K.flank);
      }
    }
  }
}

// Two bevels are in the building outline but missing from the roof
// polygons. Close the triangular slot on the north corner with the
// narrow lights in TP03, and the 30 cm step on the east with concrete.
export function hallJoints(a: Assembly, p: number[]) {
  const f = hotelPlane(p, 22), g = hotelPlane(p, 30);
  panel(a, f, 0, f.L, 35.2, 60.7, 1.62, 1.92);
  for (const y of [43.41, 48.72, 54.03]) {
    slab(a.out, f, .16, f.L - .16, y, y + 3.68, K.glass, .068);
    if (a.near) f.box(a.out.solids, .11, f.L - .11, y - .06, y + .09, 0, .15, K.frame);
  }
  a.roof([[f.ax, 60.7, f.az], [f.bx, 60.7, f.bz], [15.16, 60.7, 19.78]], K.cast);
  panel(a, g, 0, g.L, 35.2, 51.4, 1.6, 1.92);
  a.roof([[g.ax, 51.4, g.az], [g.bx, 51.4, g.bz], [34.76, 51.4, 104.42], [33.92, 51.4, 104.62]], K.cast);
}

export function terrace(a: Assembly, f: Plane, base: number, height: number, windows: boolean) {
  const w = f.L;
  panel(a, f, 0, w, base, height, 5.44, 1.95);
  if (windows) {
    for (let k = 0; k < 4; k++) {
      const x = w * (.09 + k * .207);
      a.pane(f, x, x + w * .182, 53.02, 56.03, 3, 2117 + k, .072, '#28383a');
      f.box(a.out.solids, x - .04, x + w * .182 + .04, 52.92, 53.06, 0, .26, K.sill);
    }
    f.box(a.out.solids, 0, w, 50.12, 50.52, 0, 1, K.flank);
    lobby(a, f, 2220);
  }
}
