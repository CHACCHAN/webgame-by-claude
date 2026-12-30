// What was set by hand on the squares before the stations, for the survey knows walls and kerbs there, but no doors: where the
// canopy with the station's name stands, the rank of the taxis, a map; and benches, stands for bicycles, planters and lamps
// among what the pack brings along (`PROP`). Read by the page's workers, the traffic's and the people's alike, so that what
// stands there is no secret to any of them. DOM-free. `squares.ts` builds it.
import { GAP, GLYPH, LEVEL, PER, PROP, RUN, SHEET, TILE, USE, type Building, type Prop, type Sheet, type Tile } from './format';
import { fitSignRing } from './signRingPlan';
import { openYanagi } from './yanagiPlan';
import { openArcade } from './omoidePlan';
import { fitOmeLamp } from './omePlan';
import { openTsunohazu } from './tsunohazuPassage';
import { lowerFureai } from './fureai';
import { raiseTochoLink } from './tochoLink';
import { raiseEastLinks } from './eastLinkPlan';
import { openKoshu } from './eastKerbs';
import { enterAssembly } from './tochoPlan';
import { openKeio } from './keioPlan';
import { fitYamateCut } from './yamateCut';
import { fitNishiEnds } from './nishiJctEnds';
import { fitNishiFork } from './nishiJctForkPlan';
import { fitNishiGrade } from './nishiJctGrade';
import { closeYamateRamp, fitYamateApron } from './yamateRamp';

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
  /** x, z and the way it faces (1/256 turns, as `Prop.a`): the taxis' board (and how far before it, m, the queue has its middle: a board at the kerb has it behind), the map */
  taxi: readonly [number, number, number, number];
  map: readonly [number, number, number];
  /** a stall that sells papers and drinks: x, z, the way its counter looks */
  stall?: readonly [number, number, number];
  /** no vehicle is left on the square within this of (x, z): x, z, r (m) */
  open: readonly [number, number, number];
}
export const STATIONS: readonly Station[] = [
  { name: 'west', x: -961.9, z: 941, dx: -0.1985, dz: 0.9801, long: 24, deep: 4.4, side: -1, taxi: [-969.8, 916.5, 184, -1.25], map: [-969.2, 926.5, 184], stall: [-968.6, 960.5, 184], open: [-1000, 940, 45] },
  { name: 'east', x: -810.5, z: 908.45, dx: -0.9948, dz: 0.1014, long: 22, deep: 4.4, side: 1, taxi: [-789.5, 861.4, 8, 0], map: [-806.6, 893.6, 132], stall: [-801.2, 889.6, 132], open: [-808, 880, 32] },
  { name: 'baba', x: -506.4, z: -1432.8, dx: -0.9426, dz: -0.334, long: 14.4, deep: 3.8, side: -1, taxi: [-507.6, -1445.6, 77, -0.6], map: [-513.8, -1440.6, 114], open: [-500, -1445, 40] },
];

/** kind, number (`PROP`), x, z (m, city), the way it faces (1/256 turns) */
const SET: readonly (readonly [number, number, number, number, number])[] = [
  // ---- west: along the kerb of the way round
  [PROP.lamp, 1, -966.8, 905, 184], [PROP.lamp, 1, -972.4, 933, 184], [PROP.lamp, 1, -977.4, 961, 184], [PROP.lamp, 1, -983.2, 988, 179],
  // (the other side of the way round, and the heads of the islands)
  [PROP.lamp, 1, -985.3, 937.4, 56], [PROP.lamp, 1, -988.45, 954, 56], [PROP.lamp, 1, -995.4, 979, 54], [PROP.lamp, 1, -1003, 910.2, 64], [PROP.lamp, 1, -988.6, 919.4, 64],
  // (the car park west of the terminal: black by night until it had these)
  [PROP.lamp, 1, -1107.6, 933.2, 224], [PROP.lamp, 1, -1090.4, 941.6, 224], [PROP.lamp, 1, -1106.2, 957.2, 128],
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
  [-993.6, 901.05, 1.62, 1], [-1005.4, 901.7, 1.64, 1], [-1030, 903.4, 1.64, 1], [-1026, 897.1, -1.5, 1], [-1005, 912.1, 1.65, 1], [-1043.9, 914.9, 1.64, 1], [-996.2, 922.35, 1.64, 1], [-1021, 923.8, 1.65, 1],
  [-970.4, 914, -0.2, 0], [-969.3, 908.2, -0.2, 0], [-968.7, 902.3, 0.05, 0], [-968.8, 896.4, -0.11, 0], [-967.7, 890.6, -0.2, 0], [-966.6, 884.8, -0.2, 0],
  // ---- east, Takadanobaba
  [-794, 853.7, -1.84, 0], [-788.3, 855.2, -1.82, 0], [-782.6, 856.6, -1.82, 0], [-776.9, 858, -1.82, 0],
  [-503.5, -1443.6, -2.39, 0], [-498.6, -1440.2, -2.05, 0], [-493.3, -1437.5, -2.04, 0], [-488.1, -1434.8, -2.04, 0], [-499.8, -1471.7, 2.67, 1],
];

/**
 * What is painted on the terminal of the west exit, of which the survey has the bare tar: white lines, width (cm), dashes and gaps (dm; 0: one piece), then x, z … (m, city);
 * crossings from island to island and to the station, where one gets off (x, z, the traffic's heading in 1/256 turns, how wide the carriageway is, m) with a stop line before them;
 * and what is written there (`GLYPH`, x, z, heading).
 */
export const PAINTED: readonly (readonly [number, number, number, readonly number[]])[] = [
  // between the islands: who stops keeps left of it, who passes right
  [15, 30, 30, [-1052, 907.6, -989, 902.9]], [15, 30, 30, [-1052, 918.6, -992, 913.6]], [15, 30, 30, [-1052, 928.6, -992, 923.95]],
  // along the station: the taxis' lane, and the two beside it
  [15, 0, 0, [-970.4, 889.5, -971.6, 896.4, -971.7, 902.5, -972.3, 908.4, -973.4, 914.4, -974.9, 921]], [15, 50, 50, [-977.2, 889, -978.6, 905, -980.4, 922, -982.3, 936]], [15, 50, 50, [-981.1, 950.5, -983.4, 962, -986.5, 976]],
];
export const CROSSED: readonly (readonly [number, number, number, number])[] = [[-985.5, 902.6, 67, 7.4], [-988.6, 913.4, 67, 6.8], [-988.6, 923.6, 67, 6.6], [-980.25, 943.5, 248, 10.2]];
export const WRITTEN: readonly (readonly [number, number, number, number])[] = [
  [GLYPH.bus, -1057, 906.2, 67], [GLYPH.bus, -1057.5, 917.2, 67], [GLYPH.bus, -1057.5, 927.3, 67], [GLYPH.ahead, -1046, 909, 67], [GLYPH.ahead, -1046, 920, 67], [GLYPH.bus, -990, 893.4, 195], [GLYPH.ahead, -1002, 894.2, 195],
  [GLYPH.taxi, -973.1, 924.4, 249], [GLYPH.ahead, -977.8, 924, 249],
  [GLYPH.taxi, -801, 849.3, 182], [GLYPH.taxi, -506.3, -1452.5, 133],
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

/** m: the passage a door needs before it, a wall's length for one */
const PASSAGE = 1.25, DOORWAY = 2.3;
/** Makes bars of the little houses in a lane, and gives everyone a front: on the lane as the survey says, else on the widest passage beside it. */
function bars(s: Sheet, X: number, Z: number, [x0, z0, x1, z1, hidden]: (typeof LANES)[number]) {
  const about: number[] = [], houses: { b: Building; q: number[]; k: number }[] = [];
  let own = 0;
  for (const [k, tile] of s.tiles.entries()) {
    const x = X + (k % PER) * TILE, z = Z + Math.floor(k / PER) * TILE;
    if (!tile || x > x1 + 9 || z > z1 + 9 || x + TILE < x0 - 9 || z + TILE < z0 - 9) continue;
    for (const b of tile.buildings) {
      const q = b.ring.map((v, i) => (i & 1 ? z : x) + v / 100), n = q.length, id = own++;
      if (q[0] < x0 - 30 || q[0] > x1 + 30 || q[1] < z0 - 30 || q[1] > z1 + 30) continue;
      let area = 0;
      for (let i = 0; i < n; i += 2) (area += q[i] * q[(i + 3) % n] - q[(i + 2) % n] * q[i + 1]), about.push(id, q[i], q[i + 1], q[(i + 2) % n], q[(i + 3) % n]);
      if (q[0] < x0 || q[0] > x1 || q[1] < z0 || q[1] > z1 || b.storeys > 3 || b.height > 110 || b.build === 3 || (b.use !== USE.shop && b.use !== USE.other) || (area < 0 ? -area : area) > 260) continue;
      (b.lane = hidden), (b.use = USE.shop), houses.push({ b, q, k: id });
    }
  }
  /** m from (x, z) along (dx, dz) to the next house; 9 = more */
  const clear = (k: number, x: number, z: number, dx: number, dz: number) => {
    // (what lies beyond the sheet's edge is not known)
    let best = x < X + 3 || z < Z + 3 || x > X + SHEET - 3 || z > Z + SHEET - 3 ? 0 : 9;
    for (let i = 0; i < about.length; i += 5) {
      if (about[i] === k) continue;
      const ax = about[i + 1] - x, az = about[i + 2] - z, ex = about[i + 3] - about[i + 1], ez = about[i + 4] - about[i + 2], den = dx * ez - dz * ex;
      if (den === 0) continue;
      const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
      if (t > -0.05 && t < best && u >= 0 && u <= 1) best = t < 0 ? 0 : t;
    }
    return best;
  };
  for (const { b, q, k } of houses) {
    const n = q.length / 2;
    let front = false, best = PASSAGE, at = -1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, w = b.walls[i], dx = q[2 * j] - q[2 * i], dz = q[2 * j + 1] - q[2 * i + 1], L = Math.sqrt(dx * dx + dz * dz), street = w.street >= 1 && w.set <= 2;
      if (L < DOORWAY) continue;
      // (a pole or a corner in one place does not matter; outside is on the left of the way round)
      const room = [0.12, 0.3, 0.5, 0.7, 0.88].map((t) => clear(k, q[2 * i] + dx * t, q[2 * i + 1] + dz * t, dz / L, -dx / L)).sort((c, e) => c - e)[1];
      // the survey's class is that of its narrowest place: a neighbour's corner made a blank wall of a front
      if (street && w.gap < 2 && room > PASSAGE) w.gap = room > GAP[2] ? 3 : 2;
      if (street && w.gap >= 2) front = true;
      else if (!street && room > best) (best = room), (at = i);
    }
    if (!front && at >= 0) (b.walls[at].street = 1), (b.walls[at].set = 0), (b.walls[at].gap = best > GAP[2] ? 3 : 2);
  }
}

/** the pack's sheet with what was set by hand among its props */
export function withStations(s: Sheet): Sheet {
  fitSignRing(s);
  fitOmeLamp(s);
  openArcade(s);
  openYanagi(s);
  openTsunohazu(s);
  raiseTochoLink(s);
  lowerFureai(s);
  raiseEastLinks(s);
  openKoshu(s);
  enterAssembly(s);
  openKeio(s);
  closeYamateRamp(s);
  fitYamateCut(s);
  fitYamateApron(s);
  fitNishiGrade(s);
  fitNishiFork(s);
  fitNishiEnds(s);
  const X = s.i * SHEET, Z = s.j * SHEET;
  for (const [t, p, x, z, a] of SET) {
    const i = Math.floor((x - X) / TILE), j = Math.floor((z - Z) / TILE), tile = i >= 0 && j >= 0 && i < PER && j < PER ? s.tiles[j * PER + i] : null;
    if (!tile) continue;
    const put: Prop = { t, p, x: Math.round(100 * (x - X - i * TILE)), z: Math.round(100 * (z - Z - j * TILE)), a, level: LEVEL.ground };
    tile.props.push(put);
  }
  // (paint is cut at a tile's border by who lays it: each tile gets all that touches it; a crossing and a letter belong to the tile their middle is in)
  const each = (pts: readonly number[], add: (t: Tile, at: number[]) => void) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) (x0 = Math.min(x0, pts[i])), (x1 = Math.max(x1, pts[i])), (z0 = Math.min(z0, pts[i + 1])), (z1 = Math.max(z1, pts[i + 1]));
    for (let j = Math.max(0, Math.floor((z0 - Z) / TILE)); j <= Math.min(PER - 1, Math.floor((z1 - Z) / TILE)); j++) for (let i = Math.max(0, Math.floor((x0 - X) / TILE)); i <= Math.min(PER - 1, Math.floor((x1 - X) / TILE)); i++) {
      const tile = s.tiles[j * PER + i];
      if (tile) add(tile, pts.map((v, k) => Math.round(100 * (v - (k & 1 ? Z + j * TILE : X + i * TILE)))));
    }
  };
  for (const [width, on, off, pts] of PAINTED) each(pts, (tile, at) => tile.lines.push({ colour: 0, width, on, off, phase: 0, level: LEVEL.ground, pts: at }));
  for (const [x, z, a, w] of CROSSED) {
    each([x, z], (tile, [u, v]) => tile.bars.push({ zebra: true, x: u, z: v, a, w: 100 * w, l: 300, level: LEVEL.ground }));
    const h = (a / 128) * Math.PI;
    each([x - 2.4 * Math.sin(h), z - 2.4 * Math.cos(h)], (tile, [u, v]) => tile.bars.push({ zebra: false, x: u, z: v, a, w: 100 * w, l: 30, level: LEVEL.ground }));
  }
  for (const [g, x, z, a] of WRITTEN) each([x, z], (tile, [u, v]) => tile.glyphs.push({ g, x: u, z: v, a, level: LEVEL.ground }));
  for (const lane of LANES) if (lane[0] < X + SHEET && lane[2] > X && lane[1] < Z + SHEET && lane[3] > Z) bars(s, X, Z, lane);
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
    for (const [a, b] of queueOf(s, turn)) put(a[0], a[1], b[0], b[1], 0.12);
    for (const k of [-0.5, 0.5]) { const [x, z, a] = s.map, [q, c] = turn(a), X = x + c * k, Z = z - q * k; put(X, Z, X, Z, 0.2); }
    if (s.stall) { const [x, z, a] = s.stall, [q, c] = turn(a); put(x - c * 0.9, z + q * 0.9, x + c * 0.9, z - q * 0.9, 0.95); }
  }
}
/** m along the kerb from the taxis' board: where the two rails for those who queue begin, are held up and end; and how far from their middle each stands */
export const QUEUE = [0.8, 2.6, 4.4] as const, HALF_QUEUE = 0.7;
/** both rails from end to end (x, z; m, city) */
export function queueOf(s: Station, turn: (a: number) => readonly [number, number]): readonly (readonly [readonly [number, number], readonly [number, number]])[] {
  const [x, z, a, mid] = s.taxi, [q, c] = turn(a), at = (u: number, v: number) => [x + c * u + q * v, z - q * u + c * v] as const;
  return [mid - HALF_QUEUE, mid + HALF_QUEUE].map((v) => [at(QUEUE[0], v), at(QUEUE[2], v)] as const);
}
/** whether a place belongs to the square before a station: nobody leaves a vehicle there */
export const onSquare = (x: number, z: number) => STATIONS.some(({ open: [X, Z, r] }) => (x - X) * (x - X) + (z - Z) * (z - Z) < r * r);
