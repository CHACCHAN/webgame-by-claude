import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { addBanks } from '../city/banks';
import { buildNear } from '../city/build';
import { Floors, storeys } from '../city/floors';
import { FLOOR, KIND, NONE, PER, POINTS, SHEET, SIDE_POINTS, TILE, decodeSheet, emptyTile, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { Solids } from '../city/mesh';

const PACK = `${process.cwd()}/public/city/shinjuku`;

/** a tile of yards 10 m up with a river across it from west to east (z 50 … 58) at a height (cm); `deck`: a bridge over it at x 40 … 50 */
const river = (water: number, deck?: number): Sheet => {
  const y = new Int16Array(POINTS * POINTS).fill(1000), t = emptyTile(KIND.tarred);
  t.borders.push({ left: KIND.tarred, right: KIND.water, closed: false, pts: [0, 5000, 12800, 5000], y: [1000, water, 1000, water] }, { left: KIND.water, right: KIND.tarred, closed: false, pts: [0, 5800, 12800, 5800], y: [water, 1000, water, 1000] });
  if (deck !== undefined) {
    const v = Int16Array.from({ length: SIDE_POINTS * SIDE_POINTS }, (_, q) => (Math.abs((q % SIDE_POINTS) * 2 - 45) <= 8 ? deck : NONE));
    t.floors.push({ t: FLOOR.street, id: 1, mid: KIND.air, lines: [], y: v, borders: [{ left: KIND.road, right: KIND.air, closed: false, pts: [4000, 0, 4000, 12800] }, { left: KIND.air, right: KIND.road, closed: false, pts: [5000, 0, 5000, 12800] }] });
  }
  return { i: 0, j: 0, y, tiles: Array.from({ length: PER * PER }, (_, k) => (k === 0 ? t : null)) };
};
const banks = (sheet: Sheet) => {
  const { tile, h } = tileOf(sheet, 0), o = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
  addBanks(o, triangulate(tile!, h), new Floors(storeys(tile!, [0, 0], 1)));
  const walls = Array.from({ length: o.stops.length / 6 }, (_, k) => o.stops.slice(6 * k, 6 * k + 6));
  return { ...o, walls };
};
/** how many metres of a bank (at `z`) between two places a vehicle is held on */
const held = (walls: number[][], z: number, x0: number, x1: number) => walls.filter((w) => Math.abs(w[1] - z) < 0.5).reduce((s, [a, , b]) => s + Math.max(0, Math.min(Math.max(a, b), x1) - Math.max(Math.min(a, b), x0)), 0);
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

describe('the banks of the rivers (city/banks.ts)', () => {
  it('have railings on both sides that stand on the bank and hold a vehicle', () => {
    const { walls } = banks(river(500));
    for (const z of [49.7, 58.3]) expect(held(walls, z, 0, TILE)).toBeCloseTo(TILE, 1);
    for (const [, z0, , z1, y0, y1] of walls) {
      expect(Math.min(Math.abs(z0 - 49.7), Math.abs(z0 - 58.3)) + Math.abs(z1 - z0)).toBeLessThan(0.01);
      expect(y0).toBeLessThan(10);
      expect(y1).toBeGreaterThan(11);
    }
  });
  it('have them turned outward, the kerb\'s side over the water towards it', () => {
    const { solids, low, walls } = banks(river(500)), high = walls[0][5] - 1.25 + 0.32;
    expect(turned(solids) + turned(low)).toBe(0);
    let top = 0, side = 0;
    for (let k = 0; k < solids.index.n; k += 3) {
      const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((q) => solids.pos.a[3 * solids.index.a[k + e] + q]));
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), south = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if ([a, b, c].every((p) => Math.abs(p[1] - high) < 0.01)) top++, expect(up).toBeGreaterThan(0);
      // (the north bank's: the water lies south of it)
      if ([a, b, c].every((p) => p[2] > 49.9 && p[2] < 50.1) && Math.abs(south) > 1e-6) side++, expect(south).toBeGreaterThan(0);
    }
    expect(top).toBeGreaterThan(3);
    expect(side).toBeGreaterThan(1);
  });
  it('are open where a bridge comes in at their height, and closed under one that passes high over them', () => {
    const { walls } = banks(river(500, 1000)), under = banks(river(500, 1700)).walls;
    for (const z of [49.7, 58.3]) {
      expect(held(walls, z, 40.1, 49.9)).toBeLessThan(0.2);
      expect(held(walls, z, 0, 38)).toBeGreaterThan(37.5);
      expect(held(walls, z, 52, TILE)).toBeGreaterThan(75.5);
      expect(held(under, z, 0, TILE)).toBeCloseTo(TILE, 1);
    }
  });
  it('stand along a street over a wall too, but not before the house that stands right behind it', () => {
    // a street 10 m up in the north, from z 50 on a yard at another height
    const over = (yard: number, houses: { ring: number[]; build: number }[] = []) => {
      const y = Int16Array.from({ length: POINTS * POINTS }, (_, q) => (Math.floor(q / POINTS) * 2 < 50 ? 1000 : yard)), t = emptyTile(KIND.tarred);
      t.borders.push({ left: KIND.road, right: KIND.tarred, closed: false, pts: [0, 5000, 12800, 5000], y: [1000, yard, 1000, yard] });
      const { tile, h } = tileOf({ i: 0, j: 0, y, tiles: Array.from({ length: PER * PER }, (_, k) => (k === 0 ? t : null)) }, 0), o = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
      addBanks(o, triangulate(tile!, h), new Floors([]), houses);
      expect(turned(o.solids) + turned(o.low)).toBe(0);
      return Array.from({ length: o.stops.length / 6 }, (_, k) => o.stops.slice(6 * k, 6 * k + 6));
    };
    expect(held(over(700), 49.7, 0, TILE)).toBeCloseTo(TILE, 1);
    const beside = over(700, [{ ring: [4000, 5030, 6000, 5030, 6000, 6200, 4000, 6200], build: 0 }]);
    expect(held(beside, 49.7, 41, 59)).toBe(0);
    expect(held(beside, 49.7, 0, 39)).toBeGreaterThan(38);
    // (a kerb's height is no wall, and the yard over the street needs none)
    for (const yard of [920, 1300]) expect(over(yard)).toHaveLength(0);
  });
  it('have none at a pond, whose water lies a step under its bank', () => {
    expect(banks(river(960)).walls).toHaveLength(0);
  });
});

describe.skipIf(!existsSync(`${PACK}/index.json`))('the rivers of the pack', () => {
  it('hold whoever leaves the road beside 石切橋 and beside 妙正寺川', () => {
    for (const [ax, az, bx, bz] of [[2366, -1003.5, 2352, -1012], [2466, -970, 2466, -990]]) {
      const i = Math.floor(ax / SHEET), j = Math.floor(az / SHEET), k = Math.floor((az - j * SHEET) / TILE) * PER + Math.floor((ax - i * SHEET) / TILE), X = i * SHEET + (k % PER) * TILE, Z = j * SHEET + Math.floor(k / PER) * TILE;
      const { stops } = buildNear(decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`))), k, () => 0.3)!;
      let hit = 0;
      for (let q = 0; q < stops.length; q += 6) {
        const [x0, z0, x1, z1] = stops.subarray(q, q + 4), px = ax - X, pz = az - Z, D = (bx - ax) * (z1 - z0) - (bz - az) * (x1 - x0), u = ((x0 - px) * (z1 - z0) - (z0 - pz) * (x1 - x0)) / D, v = ((x0 - px) * (bz - az) - (z0 - pz) * (bx - ax)) / D;
        if (D && u >= 0 && u <= 1 && v >= 0 && v <= 1) hit++;
      }
      expect(hit, `${ax}, ${az}`).toBeGreaterThan(0);
    }
  });
});
