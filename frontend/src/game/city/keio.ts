// 京王プラザホテル. Use the sixty measured roof polygons, including
// the pinwheel plan of the main hotel and both lift blocks. No secondary
// proxies are drawn behind the long fronts.
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { type Paint, type V3 } from './mesh';
import type { Plane } from './shops';
import { Assembly, slab } from './tochoStone';
import { K, rooms } from './keioRooms';
import { mainEnd, panel, southEnd, topLights } from './keioEnds';
import { hall, hallJoints, hotelPlane, lobby, terrace } from './keioHall';
import { portico, southCorner } from './keioPortico';
import { addMasts } from './redlamps';

type Roof = { p: number[]; y: number };
function inside(p: number[], x: number, z: number) {
  let inRing = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > z) === (p[j + 1] > z)) continue;
    if (x < p[i] + (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1])) inRing = !inRing;
  }
  return inRing;
}

// A single surveyed edge sometimes abuts several shorter ones. Use the
// lower neighbour, including where the roof slab meets its own parapet.
function foot(f: Plane, all: Roof[], i: number) {
  let h = Infinity;
  for (const t of [.12, .5, .88]) {
    const u = t * f.L, x = f.x(u, .073), z = f.z(u, .073);
    let y = 35.2;
    for (let k = 0; k < all.length; k++) {
      if (k !== i && all[k].y > y && inside(all[k].p, x, z)) y = all[k].y;
    }
    h = Math.min(h, y);
  }
  return h;
}

function cover(y: number): Paint {
  return y === 202.7 || y === 165.2 ? K.china : y === 61.5 || y === 60.7 || y === 51.5 ? K.cast : K.top;
}

function edge(a: Assembly, f: Plane, i: number, j: number, base: number, h: number) {
  const o = a.out, s = o.solids;
  // Main and south long elevations. The roof pitches of the adjacent
  // low wings vary, so start at the lowest and let the adjoining roof
  // hide the foot of the panel.
  if (i === 57 && j === 0) {
    rooms(a, f, false, 5, 71, 35.2);
    lobby(a, f, 3040);
    // Short projecting maintenance cradle on the western elevation.
    f.box(s, 3.51, 8.33, 177.16, 177.47, .15, 1.71, K.joint, 63);
    if (a.near) for (let k = 0; k < 5; k++) {
      const u = 3.58 + k * 1.13;
      f.box(s, u, u + .074, 177.46, 178.28, .2, 1.49, K.frame);
    }
    return;
  }
  if (i === 32 && j === 0) return rooms(a, f, false, 5, 431, 59.2);
  if (i === 27 && j === 3) {
    rooms(a, f, false, 2, 732, 35.2);
    lobby(a, f, 3080);
    return;
  }
  if (i === 40 && j === 0) return rooms(a, f, false, 2, 870, 59.2);
  if (i === 2 && j === 0) return rooms(a, f, true, 5, 981, 50.6);
  if (i === 22 && j === 0) return rooms(a, f, true, 5, 1215, 50);
  if (i === 45 && j === 0) return mainEnd(a, f, true);
  if (i === 7 && j === 2) return mainEnd(a, f, false);
  if (i === 7 && (j === 1 || j === 3)) {
    slab(o, f, 0, f.L, 35.2, 45, K.cast);
    return;
  }
  if ((i === 34 && j === 3) || (i === 23 && j === 2)) {
    panel(a, f, 0, f.L, 35.2, 203.2, 1.87);
    if (i === 34) topLights(a, f, .48, f.L - .7);
    return;
  }
  if (i === 53 && j === 0) return southEnd(a, f, 66.3, 2.19);
  if (i === 5 && j === 6) return southEnd(a, f, 50.6, 1.88);
  if ((i === 43 && j === 0) || (i === 25 && j === 0)) return panel(a, f, 0, f.L, 51.4, 165.7, 2.78, 3.23);
  if ((i === 26 && j === 3) || (i === 47 && j === 0)) {
    panel(a, f, 0, f.L, 35.2, 165.7, 3.57, 3.23);
    lobby(a, f, 3360 + i);
    return;
  }
  // The podium is not an extension of the bedroom grid.
  if (i === 20 && j === 3) return hall(a, f, h, 1914, 'east');
  if (i === 31 && j === 6) return hall(a, f, h, 2024, 'north');
  if (i === 38 && (j === 4 || j === 5)) return southCorner(a, f, j === 4, h);
  if (i === 39 && j === 0) return terrace(a, f, 35.2, h, true);
  if ((i === 41 && j === 0) || (i === 56 && j === 0)) return terrace(a, f, i === 41 ? 49 : 51, h, false);
  if ((i === 12 && j === 2) || (i === 9 && j === 3)) return hall(a, f, h, 2470 + i);
  const lo = i === 42 ? 201.6 : base;
  if (lo >= h - .028) return;
  if (h - lo > 5 && f.L > 3) panel(a, f, 0, f.L, lo, h, 2.58);
  else slab(o, f, 0, f.L, lo, h, h > 155 ? K.cast : K.flank);
}

export function addKeio(o: HouseOut, b: Building, P: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(o, near, code, -1408, 1024);
  const roofs = b.roofs.map(r => {
    const y = (b.base + r.y[0]) / 10;
    return { p: r.ring.map(t => t / 100), y: y === 202.7 || y === 165.2 ? y + .5 : y };
  });
  for (let i = 0; i < roofs.length; i++) {
    const { p, y } = roofs[i], points: V3[] = [];
    for (let j = 0; j < p.length; j += 2) {
      points.push([p[j], y, p[j + 1]]);
      const f = hotelPlane(p, j);
      if (f.L < .007) continue;
      edge(a, f, i, j / 2, foot(f, roofs, i), y);
    }
    a.roof(points, cover((b.base + b.roofs[i].y[0]) / 10));
  }
  hallJoints(a, P);
  portico(a, P);
  addMasts(o.solids, b);
  if (near) for (let i = 0; i < P.length; i += 2) {
    const j = (i + 2) % P.length;
    o.stops.push(P[i], P[i + 1], P[j], P[j + 1], b.base / 10 - 1.2, (b.base + b.height) / 10);
  }
}
