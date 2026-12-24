// A small made-up town for the tests: one sheet of four by four blocks, a house in each, five streets either way.
// The middle ones are wide, with pavements, and meet at signals with four crossings; the second ones are lanes nobody
// drives through; the fourth ones have traffic and no pavement. On the pavements stand lamps, a rail, a hedge, a bus stop
// and the stairs of the underground.
import { KIND, LEVEL, PER, POINTS, PROP, ROAD, RUN, SHEET, TILE, USE, emptyTile, type Border, type CityIndex, type Controller, type Roads, type Sheet, type Street, type Tile } from '../format';

/** by line of the grid: ROAD, half the carriageway, the pavement on either side (m) */
export const LINES = [
  { cls: ROAD.tertiary, half: 4, pave: 3 },
  { cls: ROAD.street, half: 2.5, pave: 0 },
  { cls: ROAD.secondary, half: 5, pave: 4.5 },
  { cls: ROAD.tertiary, half: 4, pave: 0 },
  { cls: ROAD.tertiary, half: 4, pave: 3 },
];
/** the middle crossing (m), and how far from it its four crosswalks lie */
export const MIDDLE = 2 * TILE, WALKS = 8;

function block(p: number, q: number): Tile {
  const t = emptyTile(KIND.lot), cm = (v: number) => Math.round(100 * v), [w, e, n, s] = [LINES[p], LINES[p + 1], LINES[q], LINES[q + 1]];
  // the carriageways' edge, and the pavements' other side
  const x0 = w.half, x1 = TILE - e.half, z0 = n.half, z1 = TILE - s.half, X0 = x0 + w.pave, X1 = x1 - e.pave, Z0 = z0 + n.pave, Z1 = z1 - s.pave;
  const line = (left: number, right: number, ...pts: number[]) => void t.borders.push({ left, right, closed: false, pts: pts.map(cm) } satisfies Border);
  // round the block, north side first (what lies outside is on the left)
  const sides: [number, number, number, number, number, number, number, number, number][] = [
    [x0, z0, X0, z0, X1, z0, x1, z0, n.pave], [x1, z0, x1, Z0, x1, Z1, x1, z1, e.pave], [x1, z1, X1, z1, X0, z1, x0, z1, s.pave], [x0, z1, x0, Z1, x0, Z0, x0, z0, w.pave],
  ];
  for (const [ax, az, bx, bz, cx, cz, dx, dz, pave] of sides) {
    if (pave) line(KIND.road, KIND.pavement, ax, az, dx, dz);
    else {
      if (ax !== bx || az !== bz) line(KIND.road, KIND.pavement, ax, az, bx, bz);
      line(KIND.road, KIND.lot, bx, bz, cx, cz);
      if (cx !== dx || cz !== dz) line(KIND.road, KIND.pavement, cx, cz, dx, dz);
    }
  }
  if (n.pave) line(KIND.pavement, KIND.lot, X0, Z0, X1, Z0);
  if (e.pave) line(KIND.pavement, KIND.lot, X1, Z0, X1, Z1);
  if (s.pave) line(KIND.pavement, KIND.lot, X1, Z1, X0, Z1);
  if (w.pave) line(KIND.pavement, KIND.lot, X0, Z1, X0, Z0);
  t.buildings.push({ ring: [X0 + 1, Z0 + 1, X1 - 1, Z0 + 1, X1 - 1, Z1 - 1, X0 + 1, Z1 - 1].map(cm), base: 0, height: 120, storeys: 4, use: USE.shop, build: 2, town: 0, walls: [0, 1, 2, 3].map(() => ({ gap: 5, street: 3, set: 0 })), roofs: [] });
  return t;
}

export function village(): { sheet: (i: number, j: number) => Sheet | null; roads: Roads; index: Pick<CityIndex, 'towns' | 'places'> } {
  const tiles = Array.from({ length: PER * PER }, (_, k) => block(k % PER, Math.floor(k / PER)));
  const at = (x: number, z: number): [Tile, number, number] => {
    const p = Math.min(PER - 1, Math.floor(x / TILE)), q = Math.min(PER - 1, Math.floor(z / TILE));
    return [tiles[q * PER + p], Math.round(100 * (x - p * TILE)), Math.round(100 * (z - q * TILE))];
  };
  const stand = (t: number, x: number, z: number, a = 0, p = 0) => {
    const [tile, u, v] = at(x, z);
    tile.props.push({ t, x: u, z: v, a, p, level: LEVEL.ground });
  };
  const run = (t: number, p: number, ...pts: number[]) => {
    const [tile] = at(pts[0], pts[1]), i = tiles.indexOf(tile);
    tile.runs.push({ t, p, level: LEVEL.ground, pts: pts.map((v, k) => Math.round(100 * (v - (k & 1 ? Math.floor(i / PER) : i % PER) * TILE))) });
  };
  // ---- the crosswalks of the middle crossing with their lights (people cross beside the vehicles that have green)
  const M = MIDDLE, H = LINES[2].half;
  for (const d of [-WALKS, WALKS]) {
    for (const [x, z, a, phase] of [[M, M + d, 0, 0], [M + d, M, 64, 1]] as const) {
      const [tile, u, v] = at(x, z);
      tile.bars.push({ zebra: true, x: u, z: v, a, w: 200 * H, l: 400, level: LEVEL.ground });
      for (const s of [-1, 1]) {
        const over = s * (H + 0.6), beside = d + Math.sign(d) * 2.6;
        if (a) stand(PROP.walkSignal, M + beside, M + over, s < 0 ? 0 : 128, 16 + 8 * phase);
        else stand(PROP.walkSignal, M + over, M + beside, s < 0 ? 64 : 192, 16 + 8 * phase);
      }
    }
  }
  // ---- lamps at the kerbs of the wide streets, a pole in the middle of the way, a rail, a hedge before a house, a bus stop, stairs
  for (let k = 20; k < SHEET - 10; k += 24) if (Math.abs(k - M) > 16) for (const s of [-1, 1]) stand(PROP.lamp, M + s * (H + 0.45), k), stand(PROP.lamp, k, M + s * (H + 0.45));
  stand(PROP.pole, M + H + 2.1, 330), stand(PROP.tree, 90, M - H - 1.6), stand(PROP.tree, 100, M - H - 1.6);
  run(RUN.guard, 0, M - H - 0.3, 150, M - H - 0.3, 225);
  run(RUN.hedge, 8, 300, M + H + 4.2, 350, M + H + 4.2);
  stand(PROP.busStop, 420, M - H - 0.6, 0);
  stand(PROP.subway, M + H + 1.75, 400, 0);
  // ---- the streets
  const nodes: Roads['nodes'] = [], streets: Street[] = [], n = LINES.length;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) nodes.push({ x: 10 * TILE * i, z: 10 * TILE * j, signal: i === 2 && j === 2 ? 1 : 0 } as Roads['nodes'][number]);
  const join = (a: number, b: number, own: number, from: number, to: number) => {
    const l = LINES[own], lanes = l.cls === ROAD.street ? 0 : 1;
    streets.push({ a, b, cls: l.cls, link: false, oneway: false, fwd: lanes, back: lanes, level: 0, limit: 40, name: 0, line: [nodes[a].x, nodes[a].z, nodes[b].x, nodes[b].z], l: 10 * l.half, r: 10 * l.half, pl: 10 * l.pave, pr: 10 * l.pave, ma: 10 * LINES[from].half, mb: 10 * LINES[to].half, y: [], turn: [], holds: [] });
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (i + 1 < n) join(j * n + i, j * n + i + 1, j, i, i + 1);
    if (j + 1 < n) join(j * n + i, (j + 1) * n + i, i, j, j + 1);
  }
  const s: Sheet = { i: 0, j: 0, y: new Int16Array(POINTS * POINTS), tiles };
  return {
    sheet: (i, j) => (i || j ? null : s),
    roads: { nodes, streets, controllers: [{ cycle: 60, offset: 0, split: 0.5 }, { cycle: 70, offset: 0, split: 0.5 }] as Controller[], names: [''] } as unknown as Roads,
    index: { towns: [{ name: '歌舞伎町一丁目', x: MIDDLE, z: MIDDLE, r: SHEET }], places: [] },
  };
}
