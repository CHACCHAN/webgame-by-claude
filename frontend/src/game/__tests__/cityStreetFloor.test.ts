import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOLD, KIND, PER, TILE, emptyTile, type Border, type Building, type Roads, type Sheet, type Street, type Tile } from '../city/format';
import { bands, looksBy } from '../city/bands';
import { KERB, groundMesh, type Mesh2 } from '../city/ground';
import { cycled, kerbPaint, laneColours, reddened, yellowed } from '../city/laneColours';
import { NEARNESS, NEAR_CELL, REACH, nearness } from '../city/nearness';
import { KERB_DASHED, KERB_SOLID, LANE_ARROW, LANE_RED, Layer, MARK, kerbs, paintRoad } from '../city/paving';
import { agesAlong, jobsOf, layJobs, seamOf } from '../city/roadJobs';
import { FLOORS } from '../city/streetFloor';

const SIDE = TILE * 100, n = NEARNESS;
/** a street ten metres wide from west to east through the middle of the sheet's first two tiles, a house to its south */
const EDGE = [5900, 6900], street = (over: Partial<Street> = {}): Street => ({
  a: 0, b: 1, cls: 3, link: false, oneway: false, fwd: 1, back: 1, level: 0, limit: 40, name: 0, line: [0, 640, TILE * 20, 640], l: 50, r: 50, pl: 30, pr: 30, ma: 0, mb: 0, y: [], turn: [], holds: [], ...over,
}) as Street;
const roads = (...streets: Street[]): Roads => ({ names: [''], nodes: [], streets, controllers: [] });
const borders: Border[] = [
  { left: KIND.pavement, right: KIND.road, closed: false, pts: [0, EDGE[0], SIDE, EDGE[0]] },
  { left: KIND.road, right: KIND.pavement, closed: false, pts: [0, EDGE[1], SIDE, EDGE[1]] },
];
const house = { ring: [2000, 7200, 4000, 7200, 4000, 9000, 2000, 9000], build: 0 } as unknown as Building;
const tiles: (Tile | null)[] = new Array(PER * PER).fill(null);
tiles[0] = { ...emptyTile(KIND.pavement), borders, buildings: [house] }, tiles[1] = { ...emptyTile(KIND.pavement), borders };
const sheet = { i: 0, j: 0, tiles } as unknown as Sheet;
const kinds = new Uint8Array(n * n).map((_, q) => { const z = (Math.floor(q / n) + 0.5) * NEAR_CELL * 100; return z > EDGE[0] && z < EDGE[1] ? KIND.road : KIND.pavement; });
const at = (map: Uint8Array, x: number, z: number) => [...map.subarray(4 * (Math.floor(z / NEAR_CELL) * n + Math.floor(x / NEAR_CELL)), 4 * (Math.floor(z / NEAR_CELL) * n + Math.floor(x / NEAR_CELL)) + 4)];

describe('what a place of the ground is near to', () => {
  const map = nearness(sheet, 0, kinds, roads(street())), edge = (v: number) => (v / 255 - 0.5) * 2 * REACH.edge;
  it('how far the kerb is, from either side of it', () => {
    // (cells lie at 25, 75 … cm)
    expect(edge(at(map, 60, 61.3)[0])).toBeCloseTo(2.25, 1);
    expect(edge(at(map, 60, 57.8)[0])).toBeCloseTo(-1.25, 1);
    expect(edge(at(map, 60, 64)[0])).toBeCloseTo(REACH.edge, 1);
    expect(edge(at(map, 60, 20)[0])).toBeCloseTo(-REACH.edge, 1);
  });
  it('how far a house is, and the middle of a lane', () => {
    expect((at(map, 30, 70.7)[1] / 255) * REACH.house).toBeCloseTo(1.25, 1);
    expect(at(map, 100, 70)[1]).toBe(255);
    // (two lanes of 3.5 m: their middles 1.75 m to either side of the line at z = 64)
    for (const z of [62.2, 65.7]) expect((at(map, 60, z)[2] / 255) * REACH.lane).toBeLessThan(0.3);
    expect((at(map, 60, 64)[2] / 255) * REACH.lane).toBeGreaterThan(1.4);
    expect(at(map, 60, 10)[2]).toBe(255);
  });
  it('goes on over the edge of a tile, and is the same for everyone', () => {
    const next = nearness(sheet, 1, kinds, roads(street()));
    for (let j = 0; j < n; j += 3) for (const c of [0, 2, 3]) expect(Math.abs(map[4 * (j * n + n - 1) + c] - next[4 * (j * n) + c]), `${j} ${c}`).toBeLessThanOrEqual(1);
    expect(nearness(sheet, 0, kinds, roads(street()))).toEqual(map);
  });
  it('without the streets it still knows kerbs and houses', () => {
    const alone = nearness(sheet, 0, kinds, null);
    expect(at(alone, 60, 61.3)[0]).toBe(at(map, 60, 61.3)[0]);
    expect(at(alone, 60, 62.2)[2]).toBe(255);
  });
});

describe('the coloured pieces of a carriageway', () => {
  const m: Mesh2 = { x: Float64Array.of(0, SIDE, SIDE, 0, 0, SIDE, SIDE, 0), z: Float64Array.of(0, 0, EDGE[0], EDGE[0], EDGE[0], EDGE[0], EDGE[1], EDGE[1]), y: new Float64Array(8), tri: Uint32Array.of(0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7), kind: Uint8Array.of(KIND.pavement, KIND.pavement, KIND.road, KIND.road), raise: () => 0, own: new Uint8Array(8) };
  const lay = (g: Roads, x = 0) => {
    const l = new Layer(m, () => [0, 1, 0]);
    laneColours(l, g, x, 0);
    return l.pos.length ? Array.from({ length: l.pos.length / 3 }, (_, i) => ({ x: l.pos[3 * i] + x, z: l.pos[3 * i + 2], kind: l.area[4 * i], mark: l.area[4 * i + 1], shade: l.area[4 * i + 2], u: l.at[2 * i], v: l.at[2 * i + 1] })) : [];
  };
  // (the dice say which streets have them: the first of these that has, and one that has none)
  const some = Array.from({ length: 200 }, (_, name) => street({ name: name + 1 })), blue = some.find((s) => cycled(s, 0))!, plain = some.find((s) => !cycled(s, 0))!;

  it('blue arrowheads lie along the kerb on either side and point the way the traffic there goes', () => {
    const p = lay(roads(blue)).filter((q) => q.shade === LANE_ARROW);
    expect(p.length).toBeGreaterThan(60);
    expect(p.every((q) => q.mark === MARK.colour && q.kind === KIND.road)).toBe(true);
    // (traffic keeps left: along the line, to the east, on the northern side)
    for (const [side, east] of [[p.filter((q) => q.z < 64), 1], [p.filter((q) => q.z > 64), -1]] as const) {
      expect(side.length).toBeGreaterThan(20);
      expect(Math.max(...side.map((q) => Math.abs(q.z - 64)))).toBeLessThan(5);
      expect(Math.min(...side.map((q) => Math.abs(q.z - 64)))).toBeGreaterThan(1.9);
      const [a, b] = [side[0], side.find((q) => Math.abs(q.v - side[0].v) > 1 && Math.abs(q.x - side[0].x) < 2)!];
      expect(Math.sign((b.v - a.v) * (b.x - a.x))).toBe(east);
    }
    expect(lay(roads(plain))).toEqual([]);
  });
  it('one that crosses the edge of a tile is laid by both, in one piece', () => {
    // (the line's start moved until one lies on the edge)
    const s = { ...blue, ma: 0, line: [-10 * 10 + (TILE * 10 - 90) % 100, 640, TILE * 20, 640] }, here = lay(roads(s)).filter((q) => q.x > TILE - 3 && q.z < 64), there = lay(roads(s), TILE).filter((q) => q.x < TILE + 3 && q.z < 64);
    expect(here.length).toBeGreaterThan(0), expect(there.length).toBeGreaterThan(0);
    const on = (list: typeof here) => list.filter((q) => Math.abs(q.x - TILE) < 1e-3).map((q) => Math.round(q.v * 1000) + 0).sort((a, b) => a - b);
    expect([...new Set(on(here))]).toEqual([...new Set(on(there))]);
  });
  it('red ground lies before the stop line it belongs to, on that traffic\'s lanes only', () => {
    const hold = (at: number, back: boolean) => ({ at, back, kind: HOLD.signal, signal: 1, phase: 0 as const });
    const s = street({ fwd: 2, back: 2, l: 75, r: 75, holds: [hold(900, false), hold(300, true)] }), g = roads(...Array.from({ length: 300 }, () => s)), first = g.streets.findIndex((q, i) => reddened(q, i, false) && !reddened(q, i, true));
    const only = roads(...g.streets.map((q, i) => (i === first ? q : street({ cls: 1 })))), p = lay(only).filter((q) => q.shade === LANE_RED);
    expect(p.length).toBeGreaterThan(3);
    expect(Math.max(...p.map((q) => q.x))).toBeLessThan(90);
    expect(Math.min(...p.map((q) => q.x))).toBeGreaterThan(55);
    expect(Math.max(...p.map((q) => q.z))).toBeLessThan(64.2);
  });
});

describe('the stretches a street was laid in', () => {
  const nodes = [{ x: 0, z: 640, signal: 0 }, { x: TILE * 20, z: 640, signal: 0 }], g: Roads = { ...roads(street({ ma: 80, mb: 80, name: 1 }), street({ level: 1 })), nodes }, long = TILE * 20;
  it('lie one behind the other from junction to junction, from edge to edge; none on a bridge', () => {
    const [mine, bridge] = jobsOf(g).of;
    expect(bridge).toEqual([]);
    expect(mine[0].from).toBe(80), expect(mine[mine.length - 1].to).toBeCloseTo(long - 80);
    for (let d = 85; d < long - 80; d += 10) {
      const here = mine.filter((j) => j.from <= d && j.to > d).sort((a, b) => a.left - b.left);
      expect([here[0].left, here[here.length - 1].right, here.length === 2 ? here[1].left - here[0].right : 0]).toEqual([-50, 50, 0]);
    }
    // … and what is told of the lanes goes from one node to the other without a gap
    const told = agesAlong(g, 0);
    expect(told[0].from).toBe(0), expect(told[told.length - 1].to).toBeCloseTo(long);
    for (let k = 1; k < told.length; k++) expect(told[k].from).toBeCloseTo(told[k - 1].to);
  });
  it('the seam between two halves lies on the line between two lanes, and big streets are never old', () => {
    // (two ways: where they meet; three lanes one way: on one of the two lines between them, never along the middle one)
    expect(seamOf(street(), 0.5)).toBeCloseTo(0);
    const one = street({ oneway: true, fwd: 3, back: 0, l: 52, r: 52 }), at = [0.1, 0.9].map((d) => seamOf(one, d)!);
    expect(at[0]).toBeLessThan(-1.2), expect(at[1]).toBeGreaterThan(1.2);
    expect(seamOf(street({ oneway: true, fwd: 1, back: 0 }), 0.5)).toBeNull();
    const ages = (cls: number) => jobsOf({ ...g, streets: Array.from({ length: 120 }, (_, i) => street({ cls, name: i + 1 })) }).of.flat().map((j) => j.age);
    expect(Math.max(...ages(5))).toBeLessThan(0.56), expect(Math.max(...ages(1))).toBeGreaterThan(0.9);
  });
  it('two tiles lay the same stretch on either side of their edge', () => {
    const m: Mesh2 = { x: Float64Array.of(0, SIDE, SIDE, 0), z: Float64Array.of(EDGE[0], EDGE[0], EDGE[1], EDGE[1]), y: new Float64Array(4), tri: Uint32Array.of(0, 1, 2, 0, 2, 3), kind: Uint8Array.of(KIND.road, KIND.road), raise: () => 0, own: new Uint8Array(4) };
    const at = (x: number, edge: number) => {
      const l = new Layer(m, () => [0, 1, 0]), out = new Set<string>();
      layJobs(l, g, x, 0);
      for (let i = 0; i < l.pos.length / 3; i++) if (l.area[4 * i + 1] === MARK.job && Math.abs(l.pos[3 * i] - edge) < 1e-6) out.add([l.at[2 * i], l.at[2 * i + 1], l.area[4 * i + 2], l.pos[3 * i + 2]].map((v) => v.toFixed(3)).join());
      return [...out].sort();
    };
    expect(at(0, TILE).length).toBeGreaterThan(1);
    expect(at(0, TILE)).toEqual(at(TILE, 0));
  });
});

it.skipIf(!existsSync(`${process.cwd()}/public/textures/floors/floors.json`))('the photographed floors have the layers the shader asks for', () => {
  const names = (file: string) => (JSON.parse(readFileSync(`${process.cwd()}/${file}`, 'utf8')) as { name: string }[]).map((l) => l.name);
  expect(names('public/textures/floors/floors.json')).toEqual([...FLOORS]);
  expect(names('tools/surfaces/floors.json')).toEqual([...FLOORS]);
});

describe('the yellow of the kerbs', () => {
  const by = (want: number) => { for (let i = 1; ; i++) if (yellowed(street({ name: i }), 0) === want) return i; };
  it('goes by the name of the street a kerb lies on, not by the tile', () => {
    const cross = { line: [640, 700, 640, TILE * 10], l: 30, r: 30 }, g = roads(street({ name: by(KERB_DASHED) }), street({ name: by(0), ...cross }), street({ name: by(KERB_SOLID), line: [0, 3000, 10, 3000] }));
    const at = kerbPaint(g, 0, 0);
    expect(at(3000, EDGE[0])).toBe(KERB_DASHED), expect(at(3000, EDGE[1])).toBe(KERB_DASHED), expect(at(6100, 9000)).toBe(0);
    // (nothing that is not beside a street)
    expect(at(3000, 1000)).toBe(0);
    expect(kerbPaint(g, TILE, 0)(500, EDGE[0])).toBe(KERB_DASHED);
  });
  it('a big street has it more often than not, a small one seldom, a bridge never', () => {
    const share = (over: Partial<Street>) => Array.from({ length: 400 }, (_, i) => yellowed(street({ name: i + 1, ...over }), 0) > 0).filter(Boolean).length / 400;
    expect(share({ cls: 4 })).toBeGreaterThan(0.4), expect(share({ cls: 4 })).toBeLessThan(0.65);
    expect(share({ cls: 2 })).toBeLessThan(0.2), expect(share({ cls: 4, level: 1 })).toBe(0);
  });
  it('is told to the stones of the top and to the face under them', () => {
    const m = { x: Float64Array.of(0, 12800, 12800, 0, 12800, 0), z: Float64Array.of(0, 0, 5900, 5900, 9000, 9000), y: new Float64Array(6), tri: Uint32Array.of(0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5), kind: Uint8Array.of(KIND.pavement, KIND.pavement, KIND.road, KIND.road), raise: (_: number, k: number) => (k === KIND.pavement ? 15 : 0), own: new Uint8Array(6), lost: 0 };
    const paint = () => KERB_SOLID, g = groundMesh(m, { p: () => 0, at: () => 0 }, false, [0, 0], paint), l = new Layer(m, () => [0, 1, 0]);
    kerbs(l, [borders[0]], 1, paint);
    const faces = [...g.kind].flatMap((k, i) => (k === KERB ? [g.shade![i]] : []));
    expect(faces).toEqual([179, 179, 179, 179]);
    const tops = l.area.flatMap((v, i) => (i % 4 === 1 && v === MARK.kerb ? [l.area[i + 1]] : []));
    expect(tops.length).toBeGreaterThan(3), expect(new Set(tops)).toEqual(new Set([KERB_SOLID]));
    // (and nothing where nobody says so)
    expect(groundMesh(m, { p: () => 0, at: () => 0 }).shade).toBeUndefined();
  });
});

describe('what the pavements are laid with', () => {
  const cross = street({ name: 7, cls: 5, line: [300, 0, 300, TILE * 10] }), g = roads(street({ name: 3, cls: 2 }), cross);
  it('one street has one kind, over the tiles\' edges and on both its sides', () => {
    const a = looksBy(g, 0, 0), b = looksBy(g, TILE, 0), mine = a(9000, EDGE[0]);
    expect(mine).toBeGreaterThanOrEqual(0), expect(mine).toBeLessThan(8);
    expect([a(9000, EDGE[1]), a(SIDE, EDGE[0]), b(0, EDGE[0]), b(4000, EDGE[1])]).toEqual([mine, mine, mine, mine]);
    expect(a(9000, 1000)).toBe(-1);
    // (each kerb is its own street's)
    expect(a(3500, 2000)).toBe(looksBy(roads(cross), 0, 0)(3500, 2000));
  });
  // a pavement of two triangles, a forecourt of four behind it, a road before it
  const m = { x: Float64Array.of(0, SIDE, SIDE, 0, 0, SIDE, 0, SIDE, 3000, 3000), z: Float64Array.of(6900, 6900, 7200, 7200, 5900, 5900, 9000, 9000, 7200, 9000), y: new Float64Array(10),
    tri: Uint32Array.of(4, 5, 1, 4, 1, 0, 0, 1, 2, 0, 2, 8, 0, 8, 3, 3, 8, 9, 3, 9, 6, 8, 2, 7, 8, 7, 9), kind: Uint8Array.of(KIND.road, KIND.road, KIND.pavement, KIND.pavement, KIND.pavement, KIND.tiled, KIND.tiled, KIND.tiled, KIND.tiled), raise: () => 0, own: new Uint8Array(10), lost: 0 };
  const flat = { p: () => 0, at: () => 0 };
  it('no triangle of a pavement or a forecourt has another look than the one beside it', () => {
    for (const corner of [[0, 0], [1280, 640], [-2560, 384]] as [number, number][]) {
      const o = groundMesh(m, flat, false, corner, undefined, () => 5), look = (k: number) => new Set([...o.kind].flatMap((v, i) => (v === k ? [Math.floor(o.way[2 * i + 1] * 8)] : [])));
      expect([...look(KIND.pavement)]).toEqual([5]), expect(look(KIND.tiled).size).toBe(1), expect(o.seams).toEqual([]);
    }
  });
  it('where two of them meet runs a row of kerb blocks, and only there', () => {
    const o = groundMesh(m, flat, false, [0, 0], undefined, (x) => (x > 6000 ? 4 : 0)), l = new Layer(m, () => [0, 1, 0]);
    // (the kerb is one edge here: one look, no seam in the pavement)
    bands(l, [{ left: KIND.tiled, right: KIND.pavement, closed: false, pts: [0, 7200, SIDE, 7200] }, { left: KIND.pavement, right: KIND.road, closed: false, pts: [0, 6900, SIDE, 6900] }], o.seams);
    const marks = l.pos.length / 3;
    expect(marks).toBeGreaterThan(3);
    for (let i = 0; i < marks; i++) expect(l.area[4 * i + 1]).toBe(MARK.band), expect(Math.abs(l.pos[3 * i + 2] - 72)).toBeLessThan(0.0701);
  });
  it('a crossing is one piece, however many stripes it has', () => {
    const road: Mesh2 = { x: Float64Array.of(0, SIDE, SIDE, 0), z: Float64Array.of(5000, 5000, 8000, 8000), y: new Float64Array(4), tri: Uint32Array.of(0, 1, 2, 0, 2, 3), kind: Uint8Array.of(KIND.road, KIND.road), raise: () => 0, own: new Uint8Array(4) };
    const laid = (w: number) => {
      const l = new Layer(road, () => [0, 1, 0]);
      paintRoad(l, { ...emptyTile(KIND.road), bars: [{ level: 0, x: 6400, z: 6400, a: 0, l: 400, w, zebra: true }] } as unknown as Tile);
      return { marks: new Set(l.area.filter((_, i) => i % 4 === 1)), points: l.pos.length / 3, wide: Math.max(...l.at.filter((_, i) => i % 2 === 0)) };
    };
    expect(laid(1000).marks).toEqual(new Set([MARK.zebra]));
    expect(laid(2000).points).toBe(laid(1000).points), expect(laid(2000).wide).toBeGreaterThan(laid(1000).wide * 1.7);
  });
});
