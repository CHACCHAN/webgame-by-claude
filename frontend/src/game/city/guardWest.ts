// What rises above 新宿大ガード in the view from 靖国通り. The city
// pack contains the actual outlines, including the little roof terraces.
// Those are also the registration for the metalwork and glass here.
// See docs/realism/guard-west.md for the views and the measurements.
import { CLAD } from './cladding';
import type { Building } from './format';
import { FRONT } from './fronts';
import { westRoofs } from './guardWestRoofs';
import type { HouseOut, Look } from './houses';
import { STUFF, paint, type Solids } from './mesh';
import { Plane } from './shops';

// The same keys at both distances. A far sheet has no street and no
// tile origin in HouseOut. Check the first edge in tile centimetres too,
// to exclude unrelated buildings of the same height (cityGuardWest.test).
const WEST = {
  480: ['song', 334, 4, 2812, 9797, 2900, 10651],
  353: ['wedge', 334, 8, 652, 9811, 574, 8745],
  178: ['tracks', 321, 7, 7385, 10044, 7409, 10369],
  363: ['yellow', 346, 10, 3308, 450, 3475, 1692],
  361: ['moving', 350, 10, 2544, 1574, 3419, 1707],
  428: ['arc', 325, 15, 6977, 3940, 6902, 4041],
  458: ['sweep', 331, 14, 1092, 1325, 1159, 1372],
  173: ['school', 327, 8, 3612, 1731, 4452, 1484],
  570: ['steps', 360, 24, -2414, 9794, -2111, 9426],
  1868: ['fins', 348, 12, 2189, 7004, 1901, 7763],
  1428: ['grid', 301, 16, 7777, 3568, 6794, 3219],
  1324: ['blue', 369, 18, 13160, 9887, 14344, 10505],
} as const;
export type West = typeof WEST[keyof typeof WEST][0];
type Block = readonly [West, number, number, number, number, number, number];
const byHeight: Partial<Record<number, Block>> = WEST;

export function westBlock(b: Building) {
  const q = byHeight[b.height], p = b.ring;
  if (q && q[1] === b.base && p.length === q[2] * 2 && p[0] === q[3] && p[1] === q[4] && p[2] === q[5] && p[3] === q[6]) return q[0];
}

// All the planes used for the steel have a zero at sea level. Viewed
// from outside, u = 0 on the left, d increases into the street.
export function westEdge(p: readonly number[], i: number) {
  const j = (2 * i + 2) % p.length;
  const ax = p[2 * i], az = p[2 * i + 1], bx = p[j], bz = p[j + 1];
  return new Plane(ax, az, bx, bz, 0, Math.hypot(ax - bx, az - bz));
}

const MATT = paint('#b7b9b6', STUFF.paint), FIN = paint('#d6d9d8', STUFF.metal);
const BAND = paint('#48525b', STUFF.metal), SHADOW = paint('#1d2631', STUFF.paint);

// On the most conspicuous tower the silver ribs change plane at the
// setback, 112.4 m above sea level. Pick each terrace by its rim. Do
// not carry the ribs down in front of the projecting base.
function skyline(s: Solids, b: Building, kind: West) {
  for (const r of b.roofs) {
    const y = (b.base + r.y[0]) / 10;
    if (r.y.length !== 1 || y < 110) continue;
    const p = r.ring.map((v) => v / 100);
    for (let i = 0; i < p.length / 2; i++) {
      const f = westEdge(p, i), w = f.L;
      if (kind === 'steps' && y === 160.3 && w > 5.4 && (f.nx > 0.95 || f.nz < -0.95)) {
        f.box(s, 0, w, y - 5.5, y + 0.12, -0.09, 0.14, MATT);
        f.box(s, 0, w, y - 5.9, y - 5.5, -0.06, 0.11, SHADOW);
      }
      if (kind !== 'fins') continue;
      const upper = y === 229.7 && w > 54;
      if (upper || (y === 112.4 && w > 54)) {
        const low = upper ? 112.4 : 55.8;
        f.box(s, 0, w, y - 0.88, y + 0.06, -0.09, 0.27, BAND);
        for (let j = 0; j <= 18; j++) {
          const u = 0.55 + j * (w - 1.1) / 18;
          f.box(s, u - 0.40, u + 0.40, low + 0.01, y + 0.21, -0.06, 0.66, FIN);
        }
      } else if (y === 236.9 && w > 12 && w < 14 && Math.abs(f.nx) > 0.85) {
        // White lift towers stand above the last row of office lights.
        f.box(s, 0, w, 54, y + 0.16, -0.12, 0.28, MATT);
        f.box(s, w * 0.49, w * 0.62, 58, y - 2.2, 0.26, 0.36, BAND, 11);
      }
    }
  }
}

function blueTower(s: Solids, p: number[]) {
  // Projecting roof, narrow shadow line underneath, dark end to the right.
  const f = westEdge(p, 1);
  f.box(s, -0.35, f.L + 0.35, 169.97, 170.62, -11.4, 1.88, MATT, 63);
  f.box(s, -0.18, f.L + 0.18, 164.2, 170.05, -0.23, 0.21, SHADOW);
  f.box(s, -0.5, f.L + 0.5, 164.14, 164.55, -0.14, 0.51, BAND);
  for (let j = 0; j <= 20; j++) {
    const u = j * f.L / 20;
    f.box(s, u - 0.049, u + 0.049, 48, 164.12, -0.08, 0.14, BAND, 11);
  }
  const end = westEdge(p, 0);
  end.box(s, 0, end.L, 48, 160.6, -0.1, 0.25, BAND);
}

/** Own upper walls are held out of the random sign draws. The shops
 * keep their normal doors, goods and awnings and all stops still use
 * the exact outline. The high-rises keep their geometry on far sheets. */
export function guardWest(out: HouseOut, b: Building, p: number[], l: Look, near: boolean, ownRoof = false): readonly number[] | undefined {
  const kind = westBlock(b);
  if (!kind) return;
  const coat = (front: number, clad: number, colour: string, bay: number) => {
    l.front = front;
    l.clad = { ...l.clad, colour, clad };
    l.colour = colour;
    l.age = 1;
    l.bay = bay;
    l.balcony = false;
  };
  switch (kind) {
    case 'fins':
      coat(FRONT.curtain, CLAD.curtain, '#263744', 1.56);
      skyline(out.solids, b, kind);
      return;
    case 'steps':
      coat(FRONT.ribbon, CLAD.panel, '#b4bec6', 1.67);
      // Keep the ground-floor style and sign slots when the measured
      // L Tower replaces the old trim around the ends of the steps.
      if (!ownRoof) skyline(out.solids, b, kind);
      return;
    case 'grid':
      coat(FRONT.office, CLAD.panel, '#a4adb0', 1.64);
      return;
    case 'blue':
      coat(FRONT.curtain, CLAD.curtain, '#1a4e68', 1.81);
      blueTower(out.solids, p);
      return;
    case 'song':
    case 'wedge':
      coat(FRONT.curtain, CLAD.curtain, '#285368', 1.53);
      break;
    case 'sweep':
    case 'arc':
      coat(FRONT.curtain, CLAD.curtain, '#839daf', 1.27);
      break;
    case 'tracks':
      coat(FRONT.ribbon, CLAD.panel, '#6b818a', 2.77);
      break;
    default:
      // Two panes to a bay. Keep the rooms wide as the camera moves
      // past the yellow return and the low office building next door.
      coat(FRONT.ribbon, CLAD.panel, '#d9dcd7', kind === 'yellow' ? 2.56 : 3.1);
  }
  return near ? westRoofs(kind, out, (i) => westEdge(p, i), l) : undefined;
}
