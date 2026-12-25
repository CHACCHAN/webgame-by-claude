import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AREA } from '../../../tools/city/area';
import { lidded } from '../../../tools/city/land';
import { alignMouths, type Edge, type Junction } from '../../../tools/city/network';
import { SPAN, lay, type Laid } from '../../../tools/city/spans';
import { fronts, hull, mouthsOf, portals, PORTAL } from '../../../tools/city/tunnels';
import { UNDER_STEP, openings, underpasses } from '../../../tools/city/under';
import { buildNear, latticeAt } from '../city/build';
import { storeys } from '../city/floors';
import { FLOOR, KIND, LEVEL, NONE, PART, PER, POINTS, PROP, SHEET, SIDE_POINTS, TILE, decodeSheet, emptyTile, type CityIndex, type Floor, type Part, type Sheet } from '../city/format';
import { SIGHT, SIGHTS, SIGHT_BYTES, sightFrom } from '../city/light';
import { Walls } from '../city/houses';
import { Solids } from '../city/mesh';
import { LAMP, type StreetOut } from '../city/street';
import { CLEAR, COVER, INDOORS, addClosed, addLights, addPortals, daylightOf, frontsOf, lined, roofUnder, roofsOf, waysOf } from '../city/tunnels';

const PACK = `${process.cwd()}/public/city/shinjuku`, index = existsSync(`${PACK}/index.json`) ? (JSON.parse(readFileSync(`${PACK}/index.json`, 'utf8')) as CityIndex) : null;
const TUBE = 165913317;

/** edges that two faces run the same way: one of the two is turned round, and not drawn from outside */
const turned = ({ pos, index: list }: Solids) => {
  const id = new Map<string, number>(), runs = new Map<string, number>(), of = (i: number) => {
    const k = [0, 1, 2].map((c) => Math.round(pos.a[3 * i + c] * 5000)).join();
    return id.get(k) ?? (id.set(k, id.size), id.size - 1);
  };
  for (let k = 0; k < list.n; k += 3) {
    const t = [of(list.a[k]), of(list.a[k + 1]), of(list.a[k + 2])];
    if (new Set(t).size === 3) for (let e = 0; e < 3; e++) runs.set(`${t[e]}>${t[(e + 1) % 3]}`, (runs.get(`${t[e]}>${t[(e + 1) % 3]}`) ?? 0) + 1);
  }
  return [...runs].filter(([k, n]) => n > 1 && !runs.has(k.split('>').reverse().join('>'))).length;
};
/** the way each triangle looks */
const facing = ({ pos, index: list }: Solids) => Array.from({ length: list.n / 3 }, (_, k) => {
  const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((q) => pos.a[3 * list.a[3 * k + e] + q])), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  return { x: n[0] / l, y: n[1] / l, z: n[2] / l, at: [0, 1, 2].map((q) => (a[q] + b[q] + c[q]) / 3) };
});
const street = (): StreetOut => ({ tall: new Solids(), low: new Solids(), faces: new Walls(), boards: { guides: [3], plates: [] }, lamps: [], posts: [], planted: false }) as unknown as StreetOut;

describe('the tunnels of the map (tools/city/network.ts, tunnels.ts, land.ts)', () => {
  const edge = (o: Partial<Edge>): Edge => ({ id: 0, a: 0, b: 0, line: [], cls: 'motorway', level: 0, link: false, oneway: 1, fwd: 2, back: 0, name: '', way: 0, ...o }) as Edge;
  it('that open side by side end at one front, and the open road goes on from there', () => {
    // two tunnels eastwards; the second begins 5 m later
    const edges = [
      edge({ id: 1, a: 1, b: 2, way: TUBE, level: -1, line: [0, 0, 50, 0, 100, 0] }), edge({ id: 2, a: 3, b: 1, line: [-60, 0, 0, 0] }),
      edge({ id: 3, a: 4, b: 5, way: 165913329, level: -1, line: [5, 9, 100, 9] }), edge({ id: 4, a: 6, b: 4, line: [-60, 9, 5, 9] }),
    ];
    const junctions = new Map<number, Junction>([[1, [1, 2]], [2, [1]], [4, [3, 4]], [5, [3]]].map(([n, list]) => [n as number, { x: n === 1 ? 0 : 5, z: 0, edges: list } as unknown as Junction]));
    alignMouths(edges, junctions);
    expect(edges[0].line).toEqual([5, 0, 50, 0, 100, 0]);
    expect(edges[1].line.slice(-2)).toEqual([5, 0]);
    expect(edges[1].line.slice(0, 2)).toEqual([-60, 0]);
    expect(edges[2].line).toEqual([5, 9, 100, 9]);
    expect(edges[3].line).toEqual([-60, 9, 5, 9]);
  });
  const tube = (z: number, a: number, b: number, line = [0, z, 80, z]): Laid => lay({ t: SPAN.tube, edge: 0, level: -1, a, b, y: Array(21).fill(1000), l: Array(21).fill(38), r: Array(21).fill(38) }, line);
  it('have a mouth at either end with the way in, and two side by side one opening in the ground', () => {
    const list = mouthsOf([tube(0, 1, 2), tube(9, 3, 4)], []);
    expect(list).toHaveLength(4);
    for (const m of list) {
      expect(m.deep).toBe(PORTAL);
      expect(Math.abs(m.dx)).toBeCloseTo(1, 6);
      expect(m.dx > 0).toBe(m.x < 40);
    }
    expect(fronts(list).map((f) => f.length)).toEqual([2, 2]);
    const rings = portals(list);
    expect(rings).toHaveLength(2);
    for (const r of rings) for (let i = 0; i < r.length; i += 2) {
      expect(Math.min(Math.abs(r[i]), Math.abs(r[i] - 80))).toBeLessThan(PORTAL + 0.05);
      expect(r[i + 1]).toBeGreaterThan(-4.4);
      expect(r[i + 1]).toBeLessThan(13.4);
    }
    // where one goes on into another there is none
    expect(mouthsOf([tube(0, 1, 2, [0, 0, 80, 0]), tube(0, 2, 3, [80, 0, 160, 0])], []).map((m) => m.x)).toEqual([0, 160]);
  });
  it('that go straight into a bank are open until it lies over the whole road, however askew it stands', () => {
    // a street at 10 m under a hill at 17 m whose sides cross it at 45 degrees
    const line = [0, 0, 100, 0], hill = (x: number, z: number) => (x > 30 + z && x < 70 + z ? 17 : 10), e = edge({ id: 0, level: -1, way: 161682828, line, cls: 'street', fwd: 1 }), y = [Array.from({ length: 26 }, () => 1000)];
    const [u] = underpasses([e], [], y, hill, () => true), w = u.half + 0.45, at = (k: number) => u.pts[3 * k], over = (k: number) => [-w, 0, w].map((z) => hill(at(k), z) - 10);
    expect(Math.min(...over(u.roof[0][0]))).toBeGreaterThan(2.5);
    expect(Math.min(...over(u.roof[0][1]))).toBeGreaterThan(2.5);
    expect(Math.max(...over(u.body[0] - 1), ...over(u.body[1] + 1))).toBe(0);
    // (the ground is open over all that lies before the roof: no wall of the hill is left standing in the road)
    const holes = openings(u), first = holes[0].filter((_, i) => !(i & 1));
    expect(holes).toHaveLength(2);
    expect(Math.min(...first)).toBeLessThanOrEqual(30 - w + UNDER_STEP);
    expect(Math.max(...first)).toBeGreaterThanOrEqual(30 + w - 0.01);
    // … and it is the portal's own depth, not an open cut
    expect(mouthsOf([], [u]).every((m) => m.deep > 0)).toBe(true);
  });
  it('go on into the street before them where the map ends them under the bank', () => {
    // a street at 10 m, on the map a tunnel from x 0 to 60; the hill over it reaches from x −5 to 63, the wall of a pit goes on along its left side
    const hill = (x: number, z: number) => ((x > -5 && x < 63) || (x >= 63 && z < -3.9) ? 17 : 10), ways = [
      edge({ id: 0, a: 1, b: 2, level: -1, way: 161682828, line: [0, 0, 60, 0], cls: 'street', fwd: 1 }), edge({ id: 1, a: 2, b: 3, line: [60, 0, 100, 0], cls: 'street', fwd: 1 }),
      edge({ id: 2, a: 4, b: 1, line: [-40, 0, 0, 0], cls: 'street', fwd: 1 }), edge({ id: 3, a: 2, b: 5, line: [60, 0, 60, 40], cls: 'street', fwd: 1 }),
    ], y = ways.map(() => Array.from({ length: 26 }, () => 1000)), [u] = underpasses(ways, [], y, hill, () => true), at = (k: number) => u.pts[3 * k];
    // (its own edge is all it is made of; the street's middle is free at both of its mouths, and one step further out it has not opened the ground)
    expect(u.edges).toEqual([0]);
    expect([hill(at(u.body[0]), 0), hill(at(u.body[1]), 0)]).toEqual([10, 10]);
    expect(at(u.body[0])).toBeGreaterThan(-5 - 3 * UNDER_STEP);
    expect(at(u.body[1])).toBeLessThan(63 + 2 * UNDER_STEP);
    expect(at(u.roof[0][0])).toBeGreaterThan(-5);
    expect(at(u.roof[0][1])).toBeLessThan(63);
    // where the bank ends before the tunnel does on the map, the street beyond it has no part in it
    const [v] = underpasses(ways, [], y, (x) => (x > 5 && x < 50 ? 17 : 10), () => true);
    expect(v.pts.length / 3 - 1).toBe(30);
  });
  it('an outline round points has no hollow', () => {
    const h = hull([0, 0, 4, 0, 4, 4, 0, 4, 2, 1, 1, 2]);
    expect(h).toHaveLength(8);
    let area = 0;
    for (let i = 0; i < 8; i += 2) area += h[i] * h[(i + 3) % 8] - h[(i + 2) % 8] * h[i + 1];
    expect(Math.abs(area) / 2).toBe(16);
  });
  it('have the earth over their roofs, but not before their mouths', () => {
    const GX = (AREA.x1 - AREA.x0) / 2 + 1, y = new Float32Array(GX * ((AREA.z1 - AREA.z0) / 2 + 1)).fill(11), at = (x: number, z: number) => y[((z - AREA.z0) / 2) * GX + (x - AREA.x0) / 2];
    expect(lidded([tube(0, 1, 2)], y, () => true, () => Infinity)).toBeGreaterThan(200);
    for (const x of [10, 40, 70]) for (const z of [-4, 0, 4]) expect(at(x, z), `${x}, ${z}`).toBeGreaterThan(10 + CLEAR + 0.3);
    for (const [x, z] of [[-4, 0], [0, 0], [84, 0], [40, 10], [40, -10]]) expect(at(x, z), `${x}, ${z}`).toBe(11);
  });
});

/** a tunnel along x through a tile, its road at 10 m, the land at 17 m: a mouth at x = 20 with the way in towards +x, a light every 12 m */
const front: Part = { t: PART.portal, p: [64, 30, -88, -12, 0, 12, 88, 40], pts: [2000, 6400, 1000] };
const lights = Array.from({ length: 5 }, (_, i): Part => ({ t: PART.lamp, p: [64, 1, 38], pts: [2400 + 1200 * i, 5900, 1000] }));
describe('a tunnel from inside (src/game/city/tunnels.ts)', () => {
  const roof = roofUnder(() => 17);
  it('has 4.9 m of room, or what the street above leaves', () => {
    expect(roof(0, 0, 10)).toBeCloseTo(14.9, 6);
    expect(roofUnder(() => 14.9)(0, 0, 10)).toBeCloseTo(14.75, 6);
    // (where the ground is open, or lies at the road itself, nothing holds it down)
    expect(roofUnder(() => null)(0, 0, 10)).toBeCloseTo(14.9, 6);
  });
  it('gets half the daylight six metres behind its mouth', () => {
    const [f] = frontsOf([front]), day = daylightOf([f]);
    expect(f.open).toEqual([{ from: -8.8, to: -1.2, up: 0 }, { from: 1.2, to: 8.8, up: 0.4 }]);
    expect(day(20, 60)).toBeCloseTo(1, 5);
    expect(day(26, 60)).toBeCloseTo(0.5, 5);
    expect(day(80, 60)).toBeLessThan(0.02);
    expect(daylightOf([])(0, 0)).toBe(0);
  });
  it('has a portal round its openings that no lane runs into', () => {
    const o = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
    addPortals(o, frontsOf([front]), roof);
    expect(turned(o.solids)).toBe(0);
    expect(turned(o.low)).toBe(0);
    // (the openings lie to the right of its middle: with the way in along +x that is +z)
    const wide = (z: number) => (z > 64 - 8.8 && z < 64 - 1.2) || (z > 64 + 1.2 && z < 64 + 8.8);
    for (let i = 0; i < o.stops.length; i += 6) expect(wide((o.stops[i + 1] + o.stops[i + 3]) / 2), `${o.stops.slice(i, i + 6)}`).toBe(false);
    // over a lane nothing hangs lower than the clear height
    for (let i = 0; i < o.solids.pos.n; i += 3) if (wide(o.solids.pos.a[i + 2] + 0) && wide(o.solids.pos.a[i + 2] - 0.05) && wide(o.solids.pos.a[i + 2] + 0.05)) expect(o.solids.pos.a[i + 1]).toBeGreaterThan(14.5);
    const far = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
    addPortals(far, frontsOf([front]), roof, true);
    expect(far.stops).toHaveLength(0);
    expect(far.low.pos.n).toBe(0);
    expect(far.solids.index.n).toBeGreaterThan(0);
    // one whose middle lies in the next tile is drawn there
    const beside = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
    addPortals(beside, frontsOf([{ ...front, pts: [-300, 6400, 1000] }]), roof);
    expect(beside.solids.pos.n).toBe(0);
  });
  it('has lights under its ceiling on both sides that shine down, and their lamps among the street\'s', () => {
    const s = street(), halls = addLights(s, [...lights, { ...lights[0], pts: [-200, 5900, 1000] }, { t: PART.lamp, p: [0, 0, 0], pts: [6000, 9000, 1000] }], roof, (_, __, y) => y);
    expect(s.lamps.length / LAMP).toBe(5);
    expect([...halls.keys()]).toEqual([0, 1, 2, 3, 4]);
    for (let l = 0; l < 5; l++) {
      const [x, y, z, tone, power, high] = s.lamps.slice(l * LAMP, (l + 1) * LAMP), hall = halls.get(l)!;
      expect([x, z]).toEqual([24 + 12 * l, 59]);
      expect(y - high).toBeCloseTo(10, 5);
      expect(y).toBeGreaterThan(14.9 + 1.5);
      expect(tone).toBe(INDOORS);
      expect(power).toBeGreaterThan(0.2);
      expect([hall.dx, hall.dz].map((v) => Math.abs(Math.round(v * 1e6) / 1e6))).toEqual([1, 0]);
      expect([hall.left, hall.right]).toEqual([3.8, 3.8]);
    }
    const down = facing(s.tall).filter((f) => f.y < -0.9);
    expect(down).toHaveLength(5 * 4 * 2);
    for (const f of down) {
      expect(f.at[1]).toBeGreaterThan(14.6);
      expect(f.at[1]).toBeLessThan(14.9);
      expect(Math.abs(Math.abs(f.at[2] - 59) - 3.25)).toBeLessThan(0.2);
    }
    expect(facing(s.tall).filter((f) => f.y > 0.9)).toHaveLength(0);
  });
  it('has walls that look at the road, from under it to the ceiling, the lighter the nearer to the mouth', () => {
    // (the road lies on the left of a rim: here z grows to the right of the way along +x)
    const out = new Solids(), r = { closed: false, x: [20, 80], z: [62.8, 62.8], y: [10, 10], nx: [0, 0], nz: [1, 1] };
    lined(out, r, 0, 0, roof, daylightOf(frontsOf([front])));
    const f = facing(out);
    expect(f.length).toBe(2 * 15);
    for (const t of f) expect(t.z).toBeLessThan(-0.99);
    let low = Infinity, high = -Infinity;
    for (let i = 1; i < out.pos.n; i += 3) (low = Math.min(low, out.pos.a[i])), (high = Math.max(high, out.pos.a[i]));
    expect(low).toBeCloseTo(9.8, 4);
    expect(high).toBeCloseTo(14.9, 4);
  });
  it('tells its walls the way it runs, and the rain where its roof is', () => {
    const way = waysOf(lights)(50, 60)!;
    expect([way.dx, way.dz].map((v) => Math.abs(Math.round(v * 1e6) / 1e6))).toEqual([1, 0]);
    expect(waysOf([front])(50, 60)).toBeNull();
    const roofs = roofsOf([...lights, { ...lights[0], pts: [13000, 5900, 1000] }], roof);
    expect(roofs.length).toBe(5 * 9);
    // (without a gap from one to the next)
    const spans = Array.from({ length: 5 }, (_, i) => [0, 2, 4, 6].map((k) => roofs[9 * i + k])).map((x) => [Math.min(...x), Math.max(...x)]);
    for (let i = 1; i < 5; i++) expect(spans[i][0]).toBeLessThan(spans[i - 1][1]);
    expect(roofs[8]).toBeCloseTo(14.9, 6);
  });
  it.each([['a shutter before a wall', 52], ['a row of barriers on level ground', 0]])('a way that is not built is closed by %s, with the sign that says so', (_, high) => {
    // whoever comes up to it drives towards −z
    const o = { solids: new Solids(), low: new Solids(), stops: [] as number[] }, s = street(), feet: number[] = [];
    addClosed(o, s, [{ t: PART.closed, p: [0, 36, high], pts: [6400, 6400, 1000] }], (y) => feet.push(y));
    expect(turned(o.solids)).toBe(0);
    for (const x of [60.6, 62, 64, 66, 67.4]) {
      let met = false;
      for (let i = 0; i < o.stops.length; i += 6) {
        const [x0, z0, x1, z1, y0, y1] = o.stops.slice(i, i + 6);
        if (Math.min(x0, x1) <= x && Math.max(x0, x1) >= x && Math.abs(z0 - 64) < 0.5 && Math.abs(z1 - 64) < 0.5 && y0 < 10.1 && y1 > 11) met = true;
      }
      expect(met, `${x}`).toBe(true);
    }
    expect(feet).toEqual([10, 10]);
    if (high) expect(facing(o.solids).filter((f) => f.z > 0.99 && Math.abs(f.at[0] - 64) < 3 && f.at[1] > 10 && f.at[1] < 14.6).length).toBeGreaterThan(0);
  });
});

/** a tile of flat ground 17 m up with that tunnel under it, from the mouth on */
const town = (): Sheet => {
  const y = new Int16Array(POINTS * POINTS).fill(1700), t = emptyTile(KIND.tarred), v: number[] = [];
  for (let j = 0; j < SIDE_POINTS; j++) for (let i = 0; i < SIDE_POINTS; i++) v.push(j * 2 >= 52 && j * 2 <= 66 ? 1000 : NONE);
  const road: Floor = { t: FLOOR.tunnel, id: 1, mid: KIND.air, borders: [{ left: KIND.air, right: KIND.road, closed: false, pts: [0, 5520, 12800, 5520] }, { left: KIND.road, right: KIND.air, closed: false, pts: [0, 6280, 12800, 6280] }], lines: [], y: Int16Array.from(v) };
  t.floors.push(road), t.parts.push(...lights), t.props.push({ t: PROP.lamp, x: 9000, z: 8000, a: 0, p: 0, level: LEVEL.ground });
  return { i: 0, j: 0, y, tiles: Array.from({ length: 16 }, (_, k) => (k === 0 ? t : null)) };
};
describe('a tile with a tunnel', () => {
  const near = buildNear(town(), 0, () => 0.3, { tops: null, key: [0, 1, 0], depths: true })!, n = near.lamps.length / LAMP;
  const listed = (l: number, x: number, z: number) => {
    const i = Math.floor(x / SIGHT) - sightFrom(near.lamps[l * LAMP]), j = Math.floor(z / SIGHT) - sightFrom(near.lamps[l * LAMP + 2]), b = j * SIGHTS + i;
    return i >= 0 && j >= 0 && i < SIGHTS && j < SIGHTS && (near.sights[l * SIGHT_BYTES + (b >> 3)] & (1 << (b & 7))) !== 0;
  };
  it('has its lights among the lamps, and they light the tunnel along its way', () => {
    const inside = Array.from({ length: n }, (_, l) => l).filter((l) => near.lamps[l * LAMP + 3] === INDOORS);
    expect(inside).toHaveLength(5);
    expect(near.roofs).toHaveLength(5 * 9);
    for (const l of inside) {
      const x = near.lamps[l * LAMP];
      for (const d of [-9, -3, 3, 9]) expect(listed(l, x + d, 59), `${d}`).toBe(true);
      for (const z of [40, 78]) expect(listed(l, x, z), `z ${z}`).toBe(false);
    }
    // … and the street's own lamp stays over the ground
    expect(n).toBeGreaterThan(5);
  });
  it('has a road that lies under the ground, and the ground over it whole', () => {
    const p = near.ground.attributes.position.array, list = near.ground.index!, area = { road: 0, land: 0 };
    for (let k = list.length - near.solid; k < list.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((e) => 3 * list[k + e]), up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
      expect(up).toBeGreaterThan(-1e-3);
      area[p[a + 1] < 12 ? 'road' : 'land'] += up / 2;
    }
    expect(area.road).toBeCloseTo(128 * 7.6, 0);
    expect(area.land).toBeCloseTo(128 * 128, 0);
  });
});

describe.skipIf(!index)('the tunnels of the town\'s pack', () => {
  it('have lights in a row on their roads and at least 4.5 m of room under the ground above', () => {
    let lamps = 0, mouths = 0, closed = 0;
    const wrong: string[] = [];
    for (const [i, j] of index!.sheets.map((v) => v.split('_').map(Number))) {
      const s = decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`)));
      s.tiles.forEach((t, k) => {
        if (!t?.parts.length) return;
        const X = (k % PER) * TILE, Z = Math.floor(k / PER) * TILE, tunnels = t.floors.filter((f) => f.t === FLOOR.tunnel), said = (x: number, z: number) => `(${(i * SHEET + X + x).toFixed(1)}, ${(j * SHEET + Z + z).toFixed(1)})`;
        for (const { t: kind, p, pts } of t.parts) {
          const x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100;
          if (x < 0 || z < 0 || x >= TILE || z >= TILE) continue;
          if (kind === PART.portal) mouths++;
          if (kind === PART.closed) closed++;
          if (kind !== PART.lamp || !p[1]) continue;
          lamps++;
          const g = latticeAt(s.y, X + x, Z + z), u = Math.round(x / 2), v = Math.round(z / 2);
          if (g - y < 4.5 + COVER) wrong.push(`${said(x, z)} ${(g - y).toFixed(2)} m from its road to the ground`);
          if (!tunnels.some((f) => f.y[v * SIDE_POINTS + u] !== NONE && Math.abs(f.y[v * SIDE_POINTS + u] / 100 - y) < 0.25)) wrong.push(`${said(x, z)} a light over no road`);
        }
      });
    }
    expect(lamps).toBeGreaterThan(200);
    expect(mouths).toBeGreaterThan(12);
    expect(closed).toBeGreaterThan(5);
    expect(wrong).toEqual([]);
  }, 60000);
  it('have their light and the roof that keeps the rain off from wall to wall, where two ways share a hall too', () => {
    // (every second cell of their floors against the halls of the lights near it)
    let all = 0, dark = 0;
    const where = new Map<string, number>();
    for (const [i, j] of index!.sheets.map((v) => v.split('_').map(Number))) {
      const s = decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`)));
      s.tiles.forEach((t, k) => {
        if (!t?.floors.some((f) => f.t === FLOOR.tunnel)) return;
        const X = i * SHEET + (k % PER) * TILE, Z = j * SHEET + Math.floor(k / PER) * TILE;
        const lit = t.parts.filter((q) => q.t === PART.lamp && q.p[1]).map(({ p, pts }) => ({ x: pts[0] / 100, z: pts[1] / 100, dx: Math.sin((p[0] / 128) * Math.PI), dz: Math.cos((p[0] / 128) * Math.PI), left: p[2] / 10, right: p[3] / 10 }));
        for (const { cells: c } of storeys(t, [X, Z], 0, { fine: 14, coarse: 30, flat: true }).filter((f) => f.floor.t === FLOOR.tunnel)) for (let b = 1; b < c.h - 1; b += 2) for (let a = 1; a < c.w - 1; a += 2) {
          // (its outermost cells lie half in the wall)
          if ([0, 1, -1, c.w, -c.w].some((o) => Number.isNaN(c.y[b * c.w + a + o]))) continue;
          const x = (c.i0 + a + 0.5) / 2, z = (c.j0 + b + 0.5) / 2;
          all++;
          if (lit.some((l) => {
            const v = (x - l.x) * l.dx + (z - l.z) * l.dz, u = (z - l.z) * l.dx - (x - l.x) * l.dz;
            return Math.abs(v) < 8 && u > -l.left - 0.8 && u < l.right + 0.8;
          })) continue;
          dark++;
          const at = `(${Math.round((X + x) / 20) * 20}, ${Math.round((Z + z) / 20) * 20})`;
          where.set(at, (where.get(at) ?? 0) + 1);
        }
      });
    }
    expect(all).toBeGreaterThan(8000);
    expect(dark / all, [...where].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([at, n]) => `${at} ${n} m²`).join(', ')).toBeLessThan(0.01);
  }, 60000);
});
