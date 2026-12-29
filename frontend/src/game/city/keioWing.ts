// Roofs of the three low wings in front of the hotel. Follow all their
// measured steps and courtyards. The arrangement below the coping uses
// the street heights; glass and door divisions are estimates.
import type { Building } from './format';
import type { Relief } from './ground';
import type { HouseOut, pack565 } from './houses';
import type { keioWing } from './keioPlan';
import { door, hotelPlane } from './keioHall';
import { panel } from './keioEnds';
import { K } from './keioRooms';
import { hash, paint, STUFF, type V3 } from './mesh';
import type { Plane } from './shops';
import { Assembly, slab } from './tochoStone';

type Wing = NonNullable<ReturnType<typeof keioWing>>;
const BOX = paint('#38492a', STUFF.leaf), LEAF = paint('#516534', STUFF.leaf);
const LIGHT = paint('#fce3c5', STUFF.tube);
function parapet(a: Assembly, f: Plane, h: number) {
  f.box(a.out.solids, 0, f.L, h - .12, h + .33, -.46, .06, K.cast, 31);
  f.box(a.out.solids, 0, f.L, h + .32, h + .38, -.56, .1, K.lip, 31);
}

// The hedge sets back a little from the white parapet (TP04). The
// concrete box also shows through where the shrubs do not quite meet.
function planted(a: Assembly, f: Plane, h: number, seed: number) {
  const s = a.out.solids;
  f.box(s, .6, f.L - .6, h + .02, h + .52, -1.48, -.68, K.flank, 31);
  const n = Math.max(1, Math.round((f.L - 1.2) / 1.54)), step = (f.L - 1.2) / n;
  for (let i = 0; i < n; i++) {
    const u = .6 + i * step, y = h + .91 + hash(seed, i) * .51;
    f.box(s, u, u + step, h + .51, y, -1.58, -.57, i % 3 ? BOX : LEAF, 31);
    if (a.near) {
      const x = u + step * (.26 + hash(i, seed) * .44);
      s.tube(f.x(x, -1.07), f.z(x, -1.07), y - .09, y + .12 + .22 * hash(3 * seed, i), .56, .36, 6, BOX);
    }
  }
}

function frontage(a: Assembly, f: Plane, w: Wing, h: number, seed: number, north: boolean, relief: Relief) {
  const west = w === 'west', east = w === 'east', s = a.out.solids;
  const head = north ? 40.47 : west ? 44.67 : east ? 43.56 : 44.94;
  const n = Math.max(1, Math.round(f.L / (west ? 5.7 : 5.15))), width = f.L / n;
  slab(a.out, f, 0, f.L, 34.3, head, K.dark);
  panel(a, f, 0, f.L, head, h, 1.78, north ? 1.91 : 2.78);
  f.box(s, 0, f.L, head - .14, head + .12, 0, .73, K.cast);
  f.box(s, 0, f.L, head - .19, head - .12, 0, .62, K.frame);
  for (let i = 0; i < n; i++) {
    const u = i * width, end = u + width, entrance = !north && Math.abs(i - (n - 1) / 2) < (west ? 2 : 1);
    // The western foot rises by four metres from the underpass.
    const t = u + width / 2;
    const ground = Math.min(head - 3.11, relief.at(f.x(t, .54) * 100, f.z(t, .54) * 100) / 100 + .06);
    f.box(s, u, u + .4, ground - 3.9, head - .15, 0, .28, K.sill);
    if (entrance) {
      door(a, f, u + .53, width - .76, ground, head - .47, seed + i);
      f.box(s, u, end, head - .17, head + .22, .44, east ? .92 : 1.86, K.cast);
      f.box(s, u, end, head - .22, head - .17, .46, east ? .88 : 1.79, K.frame, 59);
      if (a.near) for (const t of [.2, .5, .8])
        f.box(a.out.low, u + t * width - .24, u + t * width + .24, head - .24, head - .217, east ? .58 : .92, east ? .8 : 1.2, LIGHT, 32);
    } else {
      a.pane(f, u + .43, end - .055, ground + .55, head - .35, 4, seed + i, .086, '#233337');
      f.box(s, u + .4, end, ground + .43, ground + .59, 0, .24, K.sill);
      if (a.near) {
        slab(a.out, f, u + .43, end - .055, head - 1.08, head - 1, K.frame, .12);
        for (let j = 1; j < 4; j++) {
          const x = u + .43 + (width - .485) * j / 4;
          slab(a.out, f, x - .042, x + .042, ground + .54, head - .29, K.frame, .134);
        }
      }
    }
  }
}

export function addKeioWing(w: Wing, o: HouseOut, b: Building, p: number[], near: boolean, code: typeof pack565, relief: Relief) {
  const west = w === 'west', east = w === 'east', a = new Assembly(o, near, code, east ? -1408 : -1536, w === 'terrace' ? 1152 : 1024);
  const lo = b.base / 10 - 1.2, top = (b.base + b.height) / 10, h = west ? 46.2 : east ? top : 45.8;
  function cap(r: number[], y: number) {
    const points: V3[] = [];
    for (let k = 0; k < r.length; k += 2) {
      points.push([r[k], y, r[k + 1]]);
      if (y > h + .01) {
        const f = hotelPlane(r, k);
        slab(o, f, 0, f.L, h, y, K.cast);
      }
    }
    a.roof(points, K.top);
  }
  if (east) cap(p, top);
  else for (const r of b.roofs) cap(r.ring.map(t => t / 100), (b.base + r.y[0]) / 10);
  for (let i = 0; i < p.length; i += 2) {
    const f = hotelPlane(p, i), j = i / 2;
    const front = east ? !j : j === 3 || (west && j === 4);
    if (front) {
      frontage(a, f, w, h, (east ? 3840 : west ? 3650 : 3720) + j * 19, west && j === 4, relief);
      if (!east) {
        parapet(a, f, h + (west ? 0 : .3));
        if (j === 3) planted(a, f, h, west ? 283 : 794);
      }
    } else if (f.L > 4) panel(a, f, 0, f.L, lo, h, 2.13, 2.02);
    else slab(o, f, 0, f.L, lo, h, K.cast);
    if (near) o.stops.push(f.ax, f.az, f.bx, f.bz, lo, top);
  }
}
