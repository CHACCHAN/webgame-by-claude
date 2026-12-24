import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AREA } from '../../../tools/city/area';
import { Tracks, chains, platform, shedsOf, type Line, type Row } from '../../../tools/city/railway';
import { buildNear, latticeAt } from '../city/build';
import { KIND, PART, PER, POINTS, PROP, SHEET, TILE, decodeSheet, emptyTile, type CityIndex, type Part, type Sheet } from '../city/format';
import { RAISE } from '../city/ground';
import { Walls } from '../city/houses';
import { Solids, Wires } from '../city/mesh';
import { addRailway, addRailwayFar } from '../city/railway';
import { addThing, type StreetOut } from '../city/street';

const PACK = `${process.cwd()}/public/city/shinjuku`, index = existsSync(`${PACK}/index.json`) ? (JSON.parse(readFileSync(`${PACK}/index.json`, 'utf8')) as CityIndex) : null;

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
const facing = ({ pos, index: list }: Solids) => Array.from({ length: list.n / 3 }, (_, k) => {
  const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((q) => pos.a[3 * list.a[3 * k + e] + q])), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  return { x: n[0] / l, y: n[1] / l, z: n[2] / l, at: [0, 1, 2].map((q) => (a[q] + b[q] + c[q]) / 3) };
});
const street = (): StreetOut => ({ tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [], plates: [] }, lamps: [], posts: [], planted: false });
const none = { x: new Float64Array(0), z: new Float64Array(0), y: new Float64Array(0), tri: new Uint32Array(0), kind: new Uint8Array(0), raise: () => 0, own: new Uint8Array(0) };
const draw = (parts: Part[]) => {
  const o = { solids: new Solids(), low: new Solids(), stops: [] as number[], glows: [] as number[] }, s = street(), heights: number[] = [];
  addRailway(o, s, parts, none, (y) => heights.push(y));
  return { ...o, street: s, heights };
};

describe('the tracks as lines (tools/city/railway.ts)', () => {
  const track = (o: Partial<Line>): Line => ({ id: 0, a: 0, b: 1, line: [0, 0, 100, 0], length: 100, name: '', level: 0, main: true, tram: false, y: Array(26).fill(1000), ...o });
  const rails = [track({ id: 0 }), track({ id: 1, a: 2, b: 1, line: [200, 4, 100, 0], y: Array.from({ length: 26 }, (_, i) => 1100 - 4 * i) }), track({ id: 2, a: 1, b: 3, line: [100, 0, 130, 25], length: 39, main: false, y: Array(11).fill(1000) })];
  it('go on into each other the straight way, whichever way each was drawn', () => {
    const list = chains(rails);
    expect(list).toHaveLength(2);
    expect([...list[0].ends].sort()).toEqual([0, 2]);
    expect(list[0].s.at(-1)).toBeCloseTo(200.1, 0);
    expect(Math.min(...list[0].y)).toBe(10);
    expect(Math.max(...list[0].y)).toBe(11);
    for (let i = 1; i < list[0].s.length; i++) expect(list[0].s[i]).toBeGreaterThan(list[0].s[i - 1]);
  });
  it('are found beside each other, from left to right', () => {
    const t = new Tracks(chains([track({ id: 0 }), track({ id: 1, a: 5, b: 6, line: [100, 4, 0, 4] }), track({ id: 2, a: 7, b: 8, line: [50, -40, 50, 40], length: 80, y: Array(21).fill(1000) })]));
    // eastwards the right side is the south (+z); the track across is none of them
    const all = t.across(30, 0, 1, 0, 20);
    expect(all.map((q) => +q.o.toFixed(3))).toEqual([0, 4]);
    expect(t.across(30, 0, -1, 0, 20).map((q) => +q.o.toFixed(3))).toEqual([-4, 0]);
  });
  it('know a platform\'s shed among the houses of the survey', () => {
    const run: Row[] = [0, 20, 40, 60, 80, 100].map((x) => ({ l: [x + 10, 10, 31], r: [x + 10, 16, 31], lt: true, rt: true, tram: false }));
    const i = -AREA.x0 / TILE, j = -AREA.z0 / TILE, box = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1].map((v) => v * 100);
    const houses = [{ i, j, b: [
      { ring: box(20, 10.5, 90, 15.5), base: 300, height: 55 }, // on it, a storey high
      { ring: box(20, 10.5, 90, 15.5), base: 300, height: 220 }, // a house over the station
      { ring: box(20, 12, 90, 30), base: 300, height: 55 }, // beside it for the most part
      { ring: box(20, 40, 90, 50), base: 300, height: 55 },
    ] }];
    expect(shedsOf([run], houses)).toEqual([[i, j, 0]]);
  });
  it('have platforms beside them at the room a train needs', () => {
    const t = new Tracks(chains([track({ id: 0 }), track({ id: 1, a: 5, b: 6, line: [0, 9, 100, 9] })]));
    const [run] = platform([10, 1.2, 90, 1.2, 90, 7.5, 10, 7.5, 10, 1.2], t);
    expect(run.length).toBeLessThan(10);
    for (const r of run) {
      expect(r.lt && r.rt).toBe(true);
      expect(Math.min(r.l[1], r.r[1])).toBeCloseTo(1.6, 5);
      expect(Math.max(r.l[1], r.r[1])).toBeCloseTo(7.4, 5);
      expect(r.l[2]).toBeCloseTo(11.1, 5);
    }
    expect(platform([10, 30, 90, 30, 90, 36, 10, 36, 10, 30], t)).toHaveLength(0);
  });
});

describe('what is drawn of a railway (city/railway.ts)', () => {
  it('has its faces turned outward: rails, masts, beams, platforms, a tunnel\'s front', () => {
    const rows = [[1000, 1000, 1100, 1000, 1600, 1100], [3000, 1000, 1100, 3000, 1600, 1100], [5000, 1050, 1100, 5000, 1650, 1100]].flat();
    const lists: [string, Part][] = [
      ['rails', { t: PART.rails, p: [107, 0], pts: [100, 500, 1000, 3000, 520, 1010, 6000, 700, 1020] }],
      ['pole', { t: PART.mast, p: [64, 80, 0], pts: [500, 500, 1000] }], ['lattice', { t: PART.mast, p: [20, 80, 1], pts: [500, 500, 1000] }],
      ['tube', { t: PART.span, p: [0, 60, 38, 95, 190, 38, 95], pts: [500, 200, 1700, 500, 1100, 1700] }], ['truss', { t: PART.span, p: [1, 60, 38, 95], pts: [500, 200, 1700, 500, 3100, 1700] }],
      ['bracket', { t: PART.span, p: [2, 190, 38, 95], pts: [500, 200, 1700, 500, 600, 1700] }], ['platform', { t: PART.platform, p: [1, 1, 1, 400, 0, 200, 400], pts: rows }], ['low platform', { t: PART.platform, p: [0, 1, 0, 400, 0, 200, 400], pts: rows }],
      ['burrow', { t: PART.burrow, p: [30, -45, -5, 0, 5, 45, 10], pts: [3000, 3000, 1000] }],
    ];
    for (const [name, part] of lists) {
      const { solids, low, street: s } = draw([part]);
      expect(turned(solids) + turned(low) + turned(s.tall), name).toBe(0);
      expect(solids.count + low.count + s.tall.count, name).toBeGreaterThan(0);
    }
    const far = new Solids();
    addRailwayFar(far, lists.filter(([name]) => name !== 'low platform').map((l) => l[1]));
    expect(turned(far)).toBe(0);
  });
  it('a platform\'s top looks up and its sides away from it, its roof up and down', () => {
    const { solids, stops } = draw([{ t: PART.platform, p: [1, 1, 0, 200, 0, 200], pts: [1000, 1000, 1100, 1000, 1600, 1100, 3000, 1000, 1100, 3000, 1600, 1100] }]), f = facing(solids);
    for (const q of f) {
      if (Math.abs(q.at[1] - 11) < 0.01) expect(q.y).toBeCloseTo(1, 4);
      else if (Math.abs(q.z) > 0.5) expect(Math.sign(q.z)).toBe(q.at[2] > 13 ? 1 : -1);
      else expect(Math.sign(q.x)).toBe(q.at[0] > 20 ? 1 : -1);
    }
    expect(stops.length / 6).toBe(4);
  });
  it('a tunnel\'s front looks at whoever comes towards it', () => {
    // (the way in is +z)
    const { solids } = draw([{ t: PART.burrow, p: [0, -22, 22, 0], pts: [3000, 3000, 1000] }]), dark = facing(solids).filter((q) => Math.abs(q.at[2] - 30.85) < 0.01 && Math.abs(q.at[0] - 30) < 2);
    expect(dark.length).toBeGreaterThan(0);
    for (const q of dark) expect(q.z).toBeCloseTo(-1, 4);
  });
  it('the rails\' heads look up, at the height the trains ride at', () => {
    const { low } = draw([{ t: PART.rails, p: [107, 0], pts: [100, 500, 1000, 3000, 500, 1000] }]), up = facing(low).filter((q) => q.y > 0.9);
    expect(up).toHaveLength(4);
    for (const q of up) expect(q.at[1]).toBeCloseTo(10, 1);
    expect(up.map((q) => +Math.abs(q.at[2] - 5).toFixed(2)).every((v) => v > 0.5 && v < 0.62)).toBe(true);
  });
  it('a crossing\'s gate stands with its bar up, at the side it says', () => {
    for (const p of [80, 81]) {
      const s = street();
      addThing(s, { t: PROP.gate, x: 10, y: 0, z: 10, a: 0, p }, 1, 0);
      // facing +z: whoever waits looks along −z, their right is +x
      const xs = Array.from({ length: s.tall.count }, (_, i) => s.tall.pos.a[3 * i]), ys = Array.from({ length: s.tall.count }, (_, i) => s.tall.pos.a[3 * i + 1]), high = xs[ys.indexOf(Math.max(...ys))];
      expect(Math.max(...ys)).toBeGreaterThan(4.5);
      expect(Math.sign(high - 10)).toBe(p & 1 ? -1 : 1);
    }
  });
  it('the ballast lies a hand below the rails, and a road across them level with them', () => {
    const tile = emptyTile(KIND.ballast), y = new Int16Array(POINTS * POINTS).fill(1000), sheet: Sheet = { i: 0, j: 0, y, tiles: Array(PER * PER).fill(null) };
    tile.borders = [{ left: KIND.ballast, right: KIND.road, closed: false, pts: [0, 6400, 12800, 6400] }];
    sheet.tiles[0] = tile;
    const near = buildNear(sheet, 0, () => 0)!, i = 128;
    for (const [z, k] of [[40, KIND.ballast], [90, KIND.road]] as const) {
      const q = z * 2 * 256 + i;
      expect(near.kinds[q] & 127).toBe(k);
      expect(near.raise[q] / 100).toBeCloseTo(RAISE[k], 2);
    }
    expect(latticeAt).toBeTypeOf('function');
  });
});

describe.skipIf(!index)('the railways of the pack', () => {
  const all: { part: Part; X: number; Z: number }[] = [];
  if (index) for (const f of readdirSync(PACK)) {
    const m = /^(-?\d+)_(-?\d+)\.bin$/.exec(f);
    if (m) decodeSheet(gunzipSync(readFileSync(`${PACK}/${f}`))).tiles.forEach((t, k) => t?.parts.forEach((part) => all.push({ part, X: +m[1] * SHEET + (k % PER) * TILE, Z: +m[2] * SHEET + Math.floor(k / PER) * TILE })));
  }
  const of = (t: number) => all.filter((e) => e.part.t === t);
  /** a way to ask how far the nearest track is, and how high */
  const near = () => {
    const cells = new Map<string, number[]>();
    for (const t of index!.tracks) if (t.level >= 0) for (let i = 0; i + 5 < t.pts.length; i += 3) {
      const [ax, az, ay, bx, bz, by] = t.pts.slice(i, i + 6), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, c = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
        (cells.get(c) ?? cells.set(c, []).get(c)!).push(x, z, ay + ((by - ay) * k) / n);
      }
    }
    return (x: number, z: number) => {
      let best = { d: Infinity, y: NaN };
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const l = cells.get(`${Math.floor(x / 8) + a},${Math.floor(z / 8) + b}`) ?? [];
        for (let i = 0; i < l.length; i += 3) {
          const d = Math.hypot(l[i] - x, l[i + 1] - z);
          if (d < best.d) best = { d, y: l[i + 2] };
        }
      }
      return best;
    };
  };
  it('have their rails at the height the trains ride at', () => {
    const at = near();
    expect(of(PART.rails).length).toBeGreaterThan(600);
    for (const { part: { pts }, X, Z } of of(PART.rails)) for (let i = 0; i < pts.length; i += 3) {
      const q = at(X + pts[i] / 100, Z + pts[i + 1] / 100);
      expect(q.d).toBeLessThan(1.2);
    }
  });
  it('have masts beside the tracks and never on them, wires over their middle and out of a train\'s way', () => {
    const at = near();
    expect(of(PART.mast).length).toBeGreaterThan(500);
    let close = 0;
    for (const { part: { pts }, X, Z } of of(PART.mast)) if (at(X + pts[0] / 100, Z + pts[1] / 100).d < 1.85) close++;
    expect(close).toBe(0);
    let off = 0, low = 0, n = 0;
    for (const { part: { pts }, X, Z } of of(PART.wire)) for (let i = 0; i < pts.length; i += 3) {
      const q = at(X + pts[i] / 100, Z + pts[i + 1] / 100);
      n++, (off += +(q.d > 1.6)), (low += +(q.d < 1 && pts[i + 2] / 100 - q.y < 4.3));
    }
    expect(off / n).toBeLessThan(0.01);
    expect(low / n).toBeLessThan(0.002);
  });
  it('have platforms that no train touches', () => {
    const at = near();
    expect(of(PART.platform).length).toBeGreaterThan(40);
    let bad = 0, n = 0;
    for (const { part: { p, pts }, X, Z } of of(PART.platform)) for (let i = 0; i < pts.length; i += 6) for (const [e, o] of [[0, 0], [1, 3]]) {
      if (!p[e]) continue;
      const q = at(X + pts[i + o] / 100, Z + pts[i + o + 1] / 100);
      n++, (bad += +(q.d < 1.45));
    }
    expect(bad / n).toBeLessThan(0.02);
  });
});
