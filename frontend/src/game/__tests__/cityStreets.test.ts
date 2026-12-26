import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runs } from '../../../tools/city/edges';
import { LEVEL, PROP, RUN, SIGN, type CityIndex } from '../city/format';
import { Walls } from '../city/houses';
import { Solids, WIRE, Wires } from '../city/mesh';
import { HALL, SHOP, SIGNS, THIRD, boardsOf, guideUv, plateUv } from '../city/signs';
import { addRun, addThing, type StreetOut } from '../city/street';
import ROOMS from '../city/rooms.json';

/** points every 2 m along +x, `z` over it, turned by `turn` (rad) and far from the origin as the town's streets are */
const side = (z: (x: number) => number, n: number, turn = 0.7) => {
  const X = new Float64Array(n), Z = new Float64Array(n), c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < n; i++) (X[i] = 3100 + 2 * i * c - z(2 * i) * s), (Z[i] = -2700 + 2 * i * s + z(2 * i) * c);
  return [X, Z] as const;
};
/** a survey's bumps: up to 15 cm, always the same */
const bump = (x: number) => 0.15 * Math.sin(x * 12.9898) * Math.cos(x * 4.1414);
const cut = (z: (x: number) => number, n: number, w = () => 1) => {
  const [X, Z] = side(z, n), W = Float64Array.from({ length: n }, w), T = new Float64Array(n).fill(0.2);
  return { X, Z, list: runs(X, Z, W, T, 13) };
};

describe('a street\'s edge from the survey\'s outline (tools/city/edges.ts)', () => {
  it('is one straight run however the outline wobbles', () => {
    const { X, Z, list } = cut(bump, 60);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ from: 0, to: 59 });
    for (let i = 0; i < 60; i++) expect(Math.abs(list[0].nx * X[i] + list[0].nz * Z[i] - list[0].c)).toBeLessThan(0.17);
  });
  it('steps where a lot is set back, and bends where the street does', () => {
    const step = cut((x) => bump(x) + (x >= 50 ? 0.9 : 0), 60).list;
    expect(step.map((r) => [r.from, r.to])).toEqual([[0, 24], [25, 59]]);
    const bend = cut((x) => bump(x) + Math.max(0, x - 70) * 0.12, 70).list;
    expect(bend).toHaveLength(2);
    expect(Math.abs(bend[0].to - 35)).toBeLessThanOrEqual(3);
    // (the angle between them: atan 0.12)
    expect(Math.acos(Math.min(1, Math.abs(bend[0].nx * bend[1].nx + bend[0].nz * bend[1].nz)))).toBeCloseTo(Math.atan(0.12), 1);
  });
  it('runs on across a side street\'s mouth, where nothing was measured', () => {
    let k = 0;
    const { list } = cut((x) => (x >= 40 && x < 52 ? 6 : bump(x)), 60, () => (k++, k > 20 && k <= 26 ? 0 : 1));
    expect(list).toHaveLength(1);
  });
});

describe('the rooms behind the city\'s glass', () => {
  it('lie in their picture in the order the shader takes them: sixteen shops, eight offices, sixteen homes, eight more halls', () => {
    expect(ROOMS.map((r) => r.kind)).toEqual([...Array(16).fill('shop'), ...Array(8).fill('office'), ...Array(16).fill('home'), ...Array(8).fill('hall')]);
    const called: Record<string, string> = { store: 'konbini', drugs: 'drugstore', bank: 'atm', electronics: 'phones', clinic: 'doctor' }, inOrder = (kinds: Record<string, number>) => Object.entries(kinds).sort((a, b) => a[1] - b[1]).map(([k]) => called[k] ?? k);
    expect(inOrder(SHOP).slice(0, 16)).toEqual(ROOMS.slice(0, 16).map((r) => r.name));
    expect(inOrder(HALL)).toEqual(ROOMS.slice(40).map((r) => r.name));
    for (const r of ROOMS) expect(Math.min(...r.mean), r.name).toBeGreaterThan(0.02);
  });
});

describe('the signs along the streets', () => {
  it('cuts every traffic sign to an outline that a fan of triangles fills', () => {
    expect(Object.keys(SIGNS).map(Number).sort((a, b) => a - b)).toEqual(Object.values(SIGN).sort((a, b) => a - b));
    for (const [id, { outline, w, h }] of Object.entries(SIGNS)) {
      expect(Math.max(w, h), id).toBeLessThanOrEqual(0.8);
      for (let i = 0; i < outline.length; i++) {
        const [a, b, c] = [outline[i], outline[(i + 1) % outline.length], outline[(i + 2) % outline.length]];
        // counter-clockwise from the front, no corner going in
        expect((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), `${id} at ${i}`).toBeGreaterThan(-1e-9);
        expect(Math.min(...a), id).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.max(...a), id).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });
  it('faces a sheet the way it is told', () => {
    const walls = new Walls(), s = Math.sin(0.8), c = Math.cos(0.8);
    const at = (r: number, y: number): [number, number, number] => [5 + c * r, y, 7 - s * r];
    walls.sheet([at(-1, 0), at(1, 0), at(1, 1), at(-1, 1)], [[0, 0], [1, 0], [1, 1], [0, 1]], s, c);
    const p = walls.pos.a, t = walls.index.a.subarray(0, walls.index.n);
    expect(t).toHaveLength(6);
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, q] = [t[k], t[k + 1], t[k + 2]].map((i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]);
      const u = b.map((v, i) => v - a[i]), v = q.map((e, i) => e - a[i]);
      expect((u[1] * v[2] - u[2] * v[1]) * s + (u[0] * v[1] - u[1] * v[0]) * c).toBeGreaterThan(0.5);
    }
  });
  const file = new URL('../../../public/city/shinjuku/index.json', import.meta.url);
  it.skipIf(!existsSync(file))('has a picture for every guide sign and every junction\'s name of the town (tools/city/boards.cjs)', () => {
    const index = JSON.parse(readFileSync(file, 'utf8')) as CityIndex, { guides, plates } = boardsOf(index);
    expect(guides).toHaveLength(index.guides.length);
    expect(guides.every((k) => k >= 0)).toBe(true);
    for (const [name, list] of Object.entries(index.crossings)) for (const c of list) expect(plates[c], name).toBeGreaterThanOrEqual(0);
    for (const uv of [...guides.map((k) => guideUv(k)), ...plates.filter((k) => k >= 0).map(plateUv)]) {
      expect(uv[0]).toBeGreaterThanOrEqual(THIRD);
      expect(uv[2]).toBeLessThanOrEqual(THIRD + 1);
      expect(Math.min(uv[1], uv[3])).toBeGreaterThanOrEqual(0);
    }
    // (guide signs above, names below: they never share a cell)
    expect(Math.min(...guides.map((k) => guideUv(k)[1]))).toBeGreaterThan(Math.max(...plates.filter((k) => k >= 0).map((k) => plateUv(k)[3])) - 1e-9);
  });
});

/** edges that two faces run the same way: one of the two is turned round, and not drawn from outside */
const turned = ({ pos, index }: Solids) => {
  const id = new Map<string, number>(), runs = new Map<string, number>();
  const of = (i: number) => {
    const k = [0, 1, 2].map((c) => Math.round(pos.a[3 * i + c] * 2000)).join();
    return id.get(k) ?? (id.set(k, id.size), id.size - 1);
  };
  for (let k = 0; k < index.n; k += 3) {
    const t = [of(index.a[k]), of(index.a[k + 1]), of(index.a[k + 2])];
    if (new Set(t).size === 3) for (let e = 0; e < 3; e++) runs.set(`${t[e]}>${t[(e + 1) % 3]}`, (runs.get(`${t[e]}>${t[(e + 1) % 3]}`) ?? 0) + 1);
  }
  return [...runs].filter(([k, n]) => n > 1 && !runs.has(k.split('>').reverse().join('>'))).length;
};
const street = (): StreetOut => ({ tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [0], plates: [0] }, lamps: [], posts: [] });

describe('what stands along the streets', () => {
  it('has every face turned outward', () => {
    const corner = new Solids();
    corner.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [1, 1, 1, 0]), corner.quad([1, 0, 0], [1, 0, -1], [1, 1, -1], [1, 1, 0], [1, 1, 1, 0]);
    expect(turned(corner)).toBe(0);
    corner.quad([0, 1, 0], [0, 1, -1], [1, 1, -1], [1, 1, 0], [1, 1, 1, 0]);
    expect(turned(corner)).toBeGreaterThan(0);
    for (const [name, t] of Object.entries(PROP)) for (const p of [0, 1, 2, 3, 5]) {
      if (t === PROP.tree) continue;
      const o = street();
      addThing(o, { t, x: 3, y: 1, z: 5, a: 0.7, p }, 11, 0.8);
      expect(turned(o.tall) + turned(o.low), `${name} ${p}`).toBe(0);
    }
    for (const [name, t] of Object.entries(RUN)) for (const p of [0, 1, 2, 3, 12]) {
      const o = street();
      addRun(o, { t, level: LEVEL.ground, p, pts: [100, 200, 900, 260, 1500, 700] }, (x) => 0.02 * x, 5);
      expect(turned(o.tall) + turned(o.low), `${name} ${p}`).toBe(0);
    }
  });

  it('hangs its wires from pole to pole, two points a place with the line\'s way and ± its radius', () => {
    const o = street();
    addRun(o, { t: RUN.wires, level: LEVEL.ground, p: 3, pts: [0, 0, 3000, 0, 6000, 0] }, () => 2, 5);
    // (the bars were in the mesh of the small parts, solid: dashes from a few metres on; solid are only the sleeves over the telephone's splices, near a pole)
    const solid = o.low.count ? o.low.buffers().attributes.position.array : [];
    for (let i = 0; i < solid.length; i += 3) {
      expect(Math.min(solid[i] % 30, 30 - (solid[i] % 30)), 'from a pole').toBeLessThan(1.7);
      expect(Math.abs(solid[i + 2])).toBeLessThan(0.3), expect(solid[i + 1]).toBeGreaterThan(2 + 5.4), expect(solid[i + 1]).toBeLessThan(2 + 6.2);
    }
    const { attributes: { position: { array: P }, wire: { array: W } }, index } = o.wires.buffers(), n = P.length / 3;
    expect([n % 2, W.length, index.length % 6]).toEqual([0, 4 * n, 0]);
    let lines = 0;
    for (let i = 0; i < n; i += 2) {
      expect([0, 1, 2].map((c) => P[3 * i + c])).toEqual([0, 1, 2].map((c) => P[3 * i + 3 + c]));
      expect(W[4 * i + 3]).toBe(-W[4 * i + 7]), expect(W[4 * i + 7]).toBeGreaterThan(0);
      expect((W[4 * i + 7] / 127) * WIRE).toBeLessThan(0.035);
      const way = Math.hypot(W[4 * i], W[4 * i + 1], W[4 * i + 2]);
      expect(Math.abs(way - 127)).toBeLessThan(1.5);
      // over the road, under the poles' tops
      expect(P[3 * i + 1]).toBeGreaterThan(2 + 5), expect(P[3 * i + 1]).toBeLessThan(2 + 11.5);
      if (P[3 * i] === 0 || P[3 * i] === 30) lines++;
    }
    // seven lines leave the first pole; at the second one line ends and the next begins
    expect(lines).toBe(7 * 3);
    for (const i of index) expect(i).toBeLessThan(n);
  });
});
