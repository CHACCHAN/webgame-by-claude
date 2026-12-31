// The station-facing store at -3_1/11 reaches the next sheet. Coordinates
// are local to its owner throughout. See docs/realism/halc.md for the survey.
import { USE, type Building } from './format';

const RING = [17045, 8439, 16406, 8827, 16262, 8901, 10154, 7738, 9626, 7492, 9065, 7090,
  8426, 6506, 6717, 4763, 6924, 3898, 10165, 4515, 10384, 3335, 16265, 4506];
const LEVELS = [337, 452, 337, 515, 362, 337, 452, 337, 337, 447, 337, 452, 203, 395, 230,
  337, 337, 348, 452, 332, 337, 367, 337, 332, 452, 337, 332, 337, 337, 337, 452, 337, 337, 508, 452, 332, 337, 337];
const CAP = [12503, 7272, 12333, 8153, 10591, 7821, 10758, 6939];

// The two elevated penthouses that cross onto sheet -2_1. Also
// checked against the owning building before it is drawn.
const NORTH = [13305, 3965, 15632, 4428, 15527, 4953, 12158, 4283, 12036, 4895,
  11395, 4767, 11559, 3944, 12923, 4216, 12941, 4125, 13260, 4189];
const HIGH = [13268, 3909, 13223, 4133, 12904, 4070, 12948, 3846];

export function halcPerimeter(p: number[]) {
  return [...p.slice(0, 20), 103.26, 36.51, 128.86, 41.6, 129.48, 38.46, ...p.slice(22)];
}

// Sheet-local illumination samples the adjoining sheet independently.
// Supply the continuation of the main slab and the two raised caps.
// The open frame of the net does not close off the whole roof.
export function halcTops(put: (ring: number[], metres: number) => void, east: boolean) {
  const toM = (p: number[]) => p.map(t => t / 100);
  const p = toM(RING);
  put(p, 56.5);
  put(halcPerimeter(p), 69.4);
  if (east) {
    put(toM(NORTH), 80.9);
    put(toM(HIGH), 87);
  }
}

export function halcOutline(b: Building) {
  return b.base === 362 && b.height === 341 && b.storeys === 8 &&
    b.ring.length === RING.length && RING.every((v, i) => b.ring[i] === v);
}

export function isHalc(b: Building) {
  return b.height === 341 && b.use === USE.shop && b.build === 2 && b.town === 47 &&
    b.walls.length === 12 && halcOutline(b) && b.roofs.length === LEVELS.length &&
    LEVELS.every((h, i) => b.roofs[i].y.length === 1 && b.roofs[i].y[0] === h) &&
    ([[3, CAP], [9, NORTH], [33, HIGH]] as const).every(([k, r]) => {
      const ring = b.roofs[k].ring;
      return r.length === ring.length && r.every((v, i) => ring[i] === v);
    });
}

// Positions where people actually appear, projected onto the side
// of the building in their home sheet (see halc.md). These points do
// not change who is drawn at a door. A second entrance at street level
// and the upper entrances are only architectural.
export const HALC_DOORS: Partial<Record<number, number[]>> = {
  2: [1.262], 5: [4.832], 6: [1.531, 7.5, 13.615],
  10: [1.572, 8.574, 20.586, 27.594, 40.604, 50.614],
  // Two arrivals at the north end of the east face, one drawn
  // from each sheet at 32.036 and 32.970 m. Centre the pair.
  11: [1.222, 13.027, 20.042, 27.059, 32.503],
};

// Keep the shoulder clear through the sharp turn from the south,
// and when using either approach to the last door on the east.
export function halcHalf(side: number, u: number) {
  if (side === 2) return 1.19;
  if (side === 11 && u > 31) return 1.23;
  return side === 11 && u < 2 ? .994 : 1.08;
}

// Sampled outside the shop fronts, in the solid pavement on both sides
// of x = -1024. The building's single datum (36.2) is below the footway.
// Pairs are distance along a face and local pavement elevation.
const GRADE: Record<number, number[]> = {
  0: [0, 37.21, 4, 37.84, 7.48, 38],
  2: [0, 38.56, 14, 38.63, 28, 38.66, 44, 38.71, 52, 38.72, 62.18, 38.69],
  3: [0, 38.5, 5.82, 38.56],
  4: [0, 38.34, 4, 38.13, 6.9, 38.5],
  5: [0, 38.25, 3.5, 38.311, 3.6, 38.301, 4.4, 38.17, 4.5, 38.168, 5.3, 38.198,
    6.73, 38.3, 8.66, 38.34],
  6: [0, 37.64, 9.4, 37.89, 13.73, 37.925, 14.7, 38.01, 24.42, 38.25],
  8: [0, 36.39, 33, 36.41],
  10: [0, 36.3, 8, 36.33, 18, 36.44, 44, 36.91, 59.96, 37.1],
  11: [0, 38, 2.15, 37.955, 2.87, 37.74, 8.12, 37.27, 10.81, 37.25, 14.73, 37.44,
    20, 37.25, 28, 36.88, 37.36, 36.52, 40.1, 36.3],
};

export function halcPavement(side: number, u: number) {
  const g = GRADE[side];
  for (let i = 2; i < g.length; i += 2) {
    if (u <= g[i]) return g[i - 1] + (g[i + 1] - g[i - 1]) * (u - g[i - 2]) / (g[i] - g[i - 2]);
  }
  return g[g.length - 1];
}

// The stone apron is measured from the lower wall. Subdivide at
// every change in its slope so model and displayed feet agree there.
// The crossfall brings the lip from 23 mm above the fitted grade
// at the wall to 4 mm at the paving.
export function apronHeight(side: number, u: number, d: number) {
  const v = Math.max(0, Math.min(1, d / apronDepth(side)));
  return halcPavement(side, u) + .023 - .019 * v;
}

export function apronDepth(side: number) {
  return side === 2 || side === 3 || side === 5 || side === 6 || side === 11 ? .626 : .2;
}

export function apronCuts(side: number, a: number, b: number) {
  const row = GRADE[side], u = [a];
  for (let j = 0; j < row.length; j += 2) if (row[j] > a && row[j] < b) u.push(row[j]);
  u.push(b);
  return u;
}

// The worker fades arriving people inside the building. The visible
// recess holds their last stride, bag and hands before the room image.
export const HALC_RECESS = .96;

// Return from the alley into the east shops under the first service
// hood. The kerb, collision edge and upper storeys keep the survey line.
export const HALC_CORNER = { east: 1.35, north: -.32 };
// Height of the glass above the footway, and the cut through the
// concrete and the inner reveals, relative to the bottom of the glass.
export const HALC_PORTAL = { sill: .041, bottom: -.24, top: 2.26 };

// The ten public openings use the same locations as the shop windows.
// The north service entries (including arrivals from the adjoining
// sheet, in halcService.ts) do not have a raised apron.
// Shoppers appear just behind the threshold (atDoor in trips.ts).
const openings = [2, 5, 6, 11].flatMap(side => {
  const i = side * 2, j = (i + 2) % RING.length;
  const dx = RING[i] - RING[j], dz = RING[i + 1] - RING[j + 1], length = Math.sqrt(dx * dx + dz * dz);
  const rx = dx / length, rz = dz / length;
  return HALC_DOORS[side]!.map(u => ({
    x: RING[j] / 100 - 1152 + u * rx, z: RING[j + 1] / 100 + 768 + u * rz,
    u, rx, rz, side, half: halcHalf(side, u), depth: apronDepth(side),
  }));
});

function ease(t: number) {
  return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
}

// The pavement beside the left jamb rises onto the curved stone
// before the worker's interpolation does. The next 94 mm rise by
// 10.4% up to the upper landing (see the mesh cuts in halc-north.md).
// Fade a foot here independently of the separate fade inside the door.
function westLanding(u: number, d: number, y: number) {
  if (u <= 3.19 || u >= 4.4 || d <= .21 || d >= .72) return y;
  const top = apronHeight(5, u, d), pavement = Math.min(38.311, top + .104 * (d - .656));
  const rise = Math.max(top, pavement) - y;
  if (rise <= 0 || rise >= .24) return y;
  return y + rise * ease((u - 3.19) / .24) * ease((4.4 - u) / .32) *
    ease((d - .21) / .24) * ease((.72 - d) / .125) * ease((.24 - rise) / .08);
}

/** Display only. Return smoothly to the unchanged ground at a jamb
 * and by the outer edge of the stone. Never pull a foot down. */
export function onHalcApron(x: number, y: number, z: number) {
  for (const door of openings) {
    const dx = x - door.x, dz = z - door.z;
    if (dx * dx + dz * dz > (door.side === 5 ? 3.24 : door.half * door.half + HALC_RECESS * HALC_RECESS)) continue;
    const u = dx * door.rx + dz * door.rz, d = dz * door.rx - dx * door.rz;
    const lip = door.side === 5 ? westLanding(door.u + u, d, y) : y;
    if (Math.abs(u) >= door.half || d >= door.depth || d <= -HALC_RECESS) {
      if (lip > y) return lip;
      continue;
    }
    const delta = apronHeight(door.side, door.u + u, d) - y;
    if (delta <= 0 || delta >= .68) return y;
    // Carry the paving across the whole visible part of the stride.
    // The last 36 cm lie beyond even very faint figures.
    return Math.max(lip, y + delta * ease((door.half - Math.abs(u)) / .19) * ease((door.depth - d) / .168) *
      ease((d + HALC_RECESS) / .36) * ease((.68 - delta) / .16));
  }
  return y;
}
