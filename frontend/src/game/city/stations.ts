// What was set by hand on the squares before the stations, for the survey knows walls and kerbs there, but no doors: where the
// canopy with the station's name stands, the rank of the taxis, a map; and benches, stands for bicycles, planters and lamps
// among what the pack brings along (`PROP`). Read by the page's workers, the traffic's and the people's alike, so that what
// stands there is no secret to any of them. DOM-free. `squares.ts` builds it.
import { LEVEL, PER, PROP, RUN, SHEET, TILE, USE, type Prop, type Sheet } from './format';

export interface Station {
  /** its board in the signs' pictures (`signs.ts` `squareUv`) */
  name: 'baba' | 'east' | 'west';
  /** m, city: the foot of the wall behind the middle of its canopy; the way along the wall, to the right as one looks at it */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** m: the canopy, along the wall and out of it */
  long: number;
  deep: number;
  /** the machines and the gates stand to the left (−1) or the right */
  side: 1 | -1;
  /** x, z and the way it faces (1/256 turns, as `Prop.a`): the taxis' board, the map */
  taxi: readonly [number, number, number];
  map: readonly [number, number, number];
  /** a stall that sells papers and drinks: x, z, the way its counter looks */
  stall?: readonly [number, number, number];
  /** no vehicle is left on the square within this of (x, z): x, z, r (m) */
  open: readonly [number, number, number];
}
export const STATIONS: readonly Station[] = [
  { name: 'west', x: -961.9, z: 941, dx: -0.1985, dz: 0.9801, long: 24, deep: 4.4, side: -1, taxi: [-969.8, 916.5, 184], map: [-969.2, 926.5, 184], stall: [-968.6, 960.5, 184], open: [-1000, 940, 45] },
  { name: 'east', x: -810.5, z: 908.45, dx: -0.9948, dz: 0.1014, long: 22, deep: 4.4, side: 1, taxi: [-789.5, 861.4, 8], map: [-806.6, 893.6, 132], stall: [-801.2, 889.6, 132], open: [-808, 880, 32] },
  { name: 'baba', x: -506.4, z: -1432.8, dx: -0.9426, dz: -0.334, long: 14.4, deep: 3.8, side: -1, taxi: [-507.6, -1445.6, 77], map: [-513.8, -1440.6, 114], open: [-500, -1445, 40] },
];

/** kind, number (`PROP`), x, z (m, city), the way it faces (1/256 turns) */
const SET: readonly (readonly [number, number, number, number, number])[] = [
  // ---- west: along the kerb of the way round
  [PROP.lamp, 1, -966.8, 905, 184], [PROP.lamp, 1, -972.4, 933, 184], [PROP.lamp, 1, -977.4, 961, 184], [PROP.lamp, 1, -983.2, 988, 179],
  [PROP.piece, 4, -974.1, 943.2, 56], [PROP.piece, 4, -974.6, 946, 56], [PROP.piece, 4, -975.2, 948.8, 56], [PROP.piece, 4, -975.8, 951.6, 56], [PROP.piece, 4, -976.4, 954.4, 56],
  [PROP.piece, 8, -967.7, 911.6, 56], [PROP.piece, 8, -971.2, 927.6, 56], [PROP.piece, 5, -968, 921.4, 184], [PROP.piece, 5, -978.2, 966, 184], [PROP.piece, 5, -978.7, 968.6, 184], [PROP.piece, 8, -979.3, 971.6, 56],
  [PROP.piece, 7, -968.9, 930.8, 184], [PROP.piece, 7, -969.2, 932.2, 184],
  // ---- east: the plaza
  [PROP.lamp, 3, -816.8, 878.5, 0], [PROP.lamp, 3, -801.6, 877.4, 0], [PROP.lamp, 3, -817.6, 899.6, 0], [PROP.lamp, 3, -799.4, 899, 0], [PROP.lamp, 3, -789, 857.6, 0],
  [PROP.piece, 4, -820.6, 879.6, 61], [PROP.piece, 4, -820.4, 882.3, 61], [PROP.piece, 4, -820.2, 885, 61], [PROP.piece, 4, -820, 887.7, 61], [PROP.piece, 4, -819.8, 890.4, 61], [PROP.piece, 4, -819.6, 893.1, 61],
  [PROP.piece, 5, -806.4, 871.6, 0], [PROP.piece, 5, -803.9, 871.8, 0], [PROP.piece, 5, -815.9, 871.6, 0], [PROP.piece, 8, -798.6, 881.2, 64], [PROP.piece, 8, -798.4, 884.2, 64], [PROP.piece, 8, -811, 897.4, 0], [PROP.piece, 8, -808, 897.2, 0],
  // ---- Takadanobaba: where the pavement widens between the tracks and the way round
  [PROP.lamp, 1, -509.2, -1452.4, 64], [PROP.lamp, 1, -500.9, -1438.9, 108],
  [PROP.piece, 4, -510, -1456.6, 192], [PROP.piece, 4, -512.8, -1456.6, 192], [PROP.piece, 4, -510, -1454.6, 192], [PROP.piece, 4, -512.8, -1454.6, 192],
  [PROP.piece, 8, -511.6, -1446.8, 64], [PROP.piece, 8, -511.6, -1449.6, 64], [PROP.piece, 5, -513, -1448.2, 192], [PROP.piece, 5, -503.9, -1441.1, 108],
];

/**
 * What waits before them with its driver at the wheel: buses beside the islands of the terminal until it is their time, their doors to the
 * island, and the taxis in a row, the first by the board (`Station.taxi`). x, z (m, city), heading (rad), 1 = a bus. No lane of the traffic
 * comes there (`citySquares.test.ts`). `traffic/parking.ts` puts them among those that stand parked.
 */
export const WAITING: readonly (readonly [number, number, number, 0 | 1])[] = [
  // ---- west: between the islands one drives to the east, north of them to the west
  [-991, 900.9, 1.62, 1], [-1004, 901.6, 1.64, 1], [-1030, 903.4, 1.64, 1], [-1026, 897.1, -1.5, 1], [-1005, 912.1, 1.65, 1], [-1043.9, 914.9, 1.64, 1], [-995, 922.3, 1.64, 1], [-1021, 923.8, 1.65, 1],
  [-970.4, 914, -0.2, 0], [-969.3, 908.2, -0.2, 0], [-968.7, 902.3, 0.05, 0], [-968.8, 896.4, -0.11, 0], [-967.7, 890.6, -0.2, 0], [-966.6, 884.8, -0.2, 0],
  // ---- east, Takadanobaba
  [-794, 853.7, -1.84, 0], [-788.3, 855.2, -1.82, 0], [-782.6, 856.6, -1.82, 0], [-776.9, 858, -1.82, 0],
  [-503.5, -1443.6, -2.39, 0], [-498.6, -1440.2, -2.05, 0], [-493.3, -1437.5, -2.04, 0], [-488.1, -1434.8, -2.04, 0], [-499.8, -1471.7, 2.67, 1],
];

/** clipped hedges behind the kerbs of the islands: width (dm), then x, z … (m, city; each within one tile) */
export const HEDGES: readonly (readonly [number, readonly number[]])[] = [
  [9, [-985.6, 939, -986.9, 946, -988.2, 952.6]], [9, [-988.7, 955.4, -990.3, 962.6, -992.4, 970.6, -995, 977.4]],
  [9, [-484.2, -1472.2, -489.4, -1462.2, -490.1, -1458.4, -489.5, -1454.4, -487.6, -1451.2]], [9, [-482, -1448.4, -478.6, -1448.3, -475.6, -1449.4]],
];

/**
 * The lanes of bars: x, z … x, z (m, city), and how many of them hide behind a door (`snack.ts`). The survey has the little houses there, a third of them as "other": blank walls on lanes that are known
 * for having none. Whatever is small and low there is a bar.
 */
const LANES: readonly (readonly [number, number, number, number, number])[] = [[-968, 738, -930, 812, 0.15], [-516, 632, -446, 712, 0.72]];

/** the pack's sheet with what was set by hand among its props */
export function withStations(s: Sheet): Sheet {
  const X = s.i * SHEET, Z = s.j * SHEET;
  for (const [t, p, x, z, a] of SET) {
    const i = Math.floor((x - X) / TILE), j = Math.floor((z - Z) / TILE), tile = i >= 0 && j >= 0 && i < PER && j < PER ? s.tiles[j * PER + i] : null;
    if (!tile) continue;
    const put: Prop = { t, p, x: Math.round(100 * (x - X - i * TILE)), z: Math.round(100 * (z - Z - j * TILE)), a, level: LEVEL.ground };
    tile.props.push(put);
  }
  for (const [x0, z0, x1, z1, hidden] of LANES) for (const [k, tile] of s.tiles.entries()) {
    const x = X + (k % PER) * TILE, z = Z + Math.floor(k / PER) * TILE;
    if (!tile || x > x1 || z > z1 || x + TILE < x0 || z + TILE < z0) continue;
    for (const b of tile.buildings) {
      const u = x + b.ring[0] / 100, v = z + b.ring[1] / 100, r = b.ring, n = r.length;
      if (u < x0 || u > x1 || v < z0 || v > z1 || b.storeys > 3 || b.height > 110 || b.build === 3 || (b.use !== USE.shop && b.use !== USE.other)) continue;
      let area = 0;
      for (let q = 0; q < n; q += 2) area += r[q] * r[(q + 3) % n] - r[(q + 2) % n] * r[q + 1];
      if (area < 0) area = -area;
      if (area / 20000 < 130) (b.lane = hidden), (b.use = USE.shop);
    }
  }
  for (const [p, pts] of HEDGES) {
    const i = Math.floor((pts[0] - X) / TILE), j = Math.floor((pts[1] - Z) / TILE), tile = i >= 0 && j >= 0 && i < PER && j < PER ? s.tiles[j * PER + i] : null;
    tile?.runs.push({ t: RUN.hedge, p, level: LEVEL.ground, pts: pts.map((v, k) => Math.round(100 * (v - (k & 1 ? Z + j * TILE : X + i * TILE)))) });
  }
  return s;
}

/** posts under the outer edge of a canopy: how far along it, one after another (m from its middle) */
export const postsOf = ({ long }: Station) => {
  const n = Math.max(2, Math.round(long / 5.6));
  return Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * (long - 1));
};
/** the wall with the machines, and the row of gates beside it: from … to along the canopy (m), as `side` says */
export const FRONTS = { wall: [0.7, 7.9], gates: [8.6, 13.2], machines: 6 } as const;
/** a place `u` m along a station's canopy and `v` out of the wall */
export const placeOf = (s: Station, u: number, v: number): [number, number] => [s.x + s.dx * u - s.dz * v, s.z + s.dz * u + s.dx * v];
/** `FRONTS` from the canopy's end on: the two ends of a stretch of it, left to right */
export const spanOf = (s: Station, [a, b]: readonly [number, number]): [number, number] => (s.side < 0 ? [a - s.long / 2, b - s.long / 2] : [s.long / 2 - b, s.long / 2 - a]);

/** What people walk round there: from (x, z) to (x, z), and how thick it is (m, city); `turn`: sine and cosine of a heading, the same in every browser. */
export function stationBodies(turn: (a: number) => readonly [number, number], put: (ax: number, az: number, bx: number, bz: number, r: number) => void) {
  for (const s of STATIONS) {
    for (const u of postsOf(s)) { const [x, z] = placeOf(s, u, s.deep - 0.4); put(x, z, x, z, 0.22); }
    const [w0, w1] = spanOf(s, FRONTS.wall), [g0, g1] = spanOf(s, FRONTS.gates);
    put(...placeOf(s, w0, 0.5), ...placeOf(s, w1, 0.5), 0.5), put(...placeOf(s, g0 + 0.5, 1.5), ...placeOf(s, g1 - 0.5, 1.5), 1);
    put(s.taxi[0], s.taxi[1], s.taxi[0], s.taxi[1], 0.3);
    for (const k of [-0.5, 0.5]) { const [x, z, a] = s.map, [q, c] = turn(a), X = x + c * k, Z = z - q * k; put(X, Z, X, Z, 0.2); }
    if (s.stall) { const [x, z, a] = s.stall, [q, c] = turn(a); put(x - c * 0.9, z + q * 0.9, x + c * 0.9, z - q * 0.9, 0.95); }
  }
}
/** whether a place belongs to the square before a station: nobody leaves a vehicle there */
export const onSquare = (x: number, z: number) => STATIONS.some(({ open: [X, Z, r] }) => (x - X) * (x - X) + (z - Z) * (z - Z) < r * r);
