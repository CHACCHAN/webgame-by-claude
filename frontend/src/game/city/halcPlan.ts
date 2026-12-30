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
  11: [1.222, 13.027, 20.042, 27.059, 32.036],
};

// Sampled outside the shop fronts, in the solid pavement on both sides
// of x = -1024. The building's single datum (36.2) is below the footway.
// Pairs are distance along a face and local pavement elevation.
const GRADE: Record<number, number[]> = {
  0: [0, 37.21, 4, 37.84, 7.48, 38.1],
  2: [0, 38.56, 14, 38.63, 28, 38.66, 44, 38.71, 52, 38.72, 62.18, 38.69],
  3: [0, 38.5, 5.82, 38.56],
  4: [0, 38.33, 4, 38.13, 6.9, 38.5],
  5: [0, 38.23, 8.65, 38.33],
  6: [0, 37.64, 12, 37.93, 24.42, 38.23],
  8: [0, 36.39, 33, 36.41],
  10: [0, 36.3, 8, 36.33, 18, 36.44, 44, 36.91, 59.96, 37.1],
  11: [0, 38.07, 8, 37.25, 14, 37.43, 20, 37.23, 32, 36.71, 40.1, 36.3],
};

export function halcPavement(side: number, u: number) {
  const g = GRADE[side];
  for (let i = 2; i < g.length; i += 2) {
    if (u <= g[i]) return g[i - 1] + (g[i + 1] - g[i - 1]) * (u - g[i - 2]) / (g[i] - g[i - 2]);
  }
  return g[g.length - 1];
}
