// Fureai-dori runs under the terrace and Tocho-dori. The 5 m elevation
// raster follows the terrace (41 m) between two stretches of road at
// 34.3–34.4 m. Keep the deck and tie the lower carriageways together.
// Coordinates are metres along the lower street and to its south.
import { FLOOR, KIND, LATTICE, POINTS, TILE, type Sheet } from './format';

const STREET_CM = 3436;
// Where the old crest reached the surrounding land the two edges were
// level. Continue the walls between the surveyed ends (x, z and top
// height, cm). The last two segments have the pavement on their right.
const CREST = [
  [16, 3609, 7987, 2572, 8189, 4030, 4033],
  [17, 2572, 8189, 1703, 8351, 4033, 4035],
  [20, 1703, 8351, 1385, 8409, 4035, 4036],
  [80, 4222, 10946, 3197, 11147, 4049, 4050],
  [86, 3197, 11147, 2393, 11299, 4050, 4050],
];

const alongStreet = (x: number, z: number) => {
  const dx = x - 450, dz = z - 216;
  return [dx * .9813 - dz * .1921, dx * .1921 + dz * .9813];
};

function ease(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

// Both mouths are open to the sky. Join the old profile outside them.
// The footways widen into the two western corners.
function inside(u: number, v: number) {
  const flare = Math.min(9, Math.max(0, -u - 73));
  return v >= -13.83 - flare && v <= 16.5 + flare;
}

function bed(y: number, u: number) {
  const weight = ease((u + 122) / 17) * ease((55 - u) / 22);
  return Math.round(y + weight * (STREET_CM - y));
}

export function lowerFureai(s: Sheet) {
  if (s.i !== -4 || s.j !== 2 || LATTICE !== 2 || POINTS !== 257) return;
  const { y, tiles } = s, west = tiles[6], south = tiles[10], east = tiles[7], span = east?.floors[0];
  if (!west || !south || !east || span?.id !== 49 || span.t !== FLOOR.street ||
      span.borders[6]?.pts.join() !== '6346,8003,6717,9871' ||
      west.borders[64]?.pts[1] !== 11211 || south.borders[6]?.pts[0] !== 11180 || east.borders[0]?.pts[1] !== 9226 ||
      y[192 + 112 * POINTS] !== 3850 || y[208 + 112 * POINTS] !== 4048 ||
      y[224 + 112 * POINTS] !== 3804 || y[240 + 112 * POINTS] !== 3514) return;

  for (const [k, x0, z0, x1, z1] of CREST) {
    const b = east.borders[k];
    if (!b || b.y || b.pts.length !== 4 || b.pts[0] !== x0 || b.pts[1] !== z0 ||
        b.pts[2] !== x1 || b.pts[3] !== z1 || (k < 80 ? b.left : b.right) !== KIND.pavement) return;
  }

  // The same grid serves the terrain, road paint, wheels and foot traffic.
  for (let j = 92; j <= 128; j++) for (let i = 163; i < 255; i++) {
    const [u, v] = alongStreet(i * LATTICE, j * LATTICE);
    if (!inside(u, v)) continue;
    const p = j * POINTS + i;
    y[p] = bed(y[p], u);
  }

  // Give each side of a wall its own heights. Only the pavement is
  // lowered. The faces over it keep their surveyed tops and buildings.
  for (const [k, , , , , a, b] of CREST) {
    const edge = east.borders[k];
    edge.y = edge.left === KIND.pavement ? [STREET_CM, a, STREET_CM, b] : [a, STREET_CM, b, STREET_CM];
  }
  for (const [tile, i, j] of [[west, 2, 1], [east, 3, 1], [south, 2, 2]] as const) {
    for (const b of tile.borders) {
      if (!b.y) continue;
      const left = b.left === KIND.pavement;
      if (!left && b.right !== KIND.pavement) continue;
      for (let n = 0; n < b.pts.length; n += 2) {
        const [u, v] = alongStreet(i * TILE + b.pts[n] / 100, j * TILE + b.pts[n + 1] / 100);
        if (v < -23 || v > 24.6) continue;
        const q = left ? n : n + 1;
        b.y[q] = bed(b.y[q], u);
      }
    }
  }
}
