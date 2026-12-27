import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { bankShrubs, parkShrubs } from '../city/bankGreen';
import { buildNear } from '../city/build';
import { KIND, PER, PROP, RUN, SHEET, TILE, TREE, decodeSheet, type Building, type Run } from '../city/format';
import type { Relief } from '../city/ground';
import { STREET_TREES, THING, azaleas } from '../city/planting';
import { Plane } from '../city/shops';
import { LOW_POOL } from '../city/trees';

/** a street along z < 10 m, behind it yards that rise by `rise` (m a metre) from z = 12 m to 18 m, a house from there on */
const land = (rise: number): Relief => {
  const at = (_: number, z: number) => Math.min(600, Math.max(0, z - 1200)) * rise;
  return { p: (i, j) => at(i * 200, j * 200), at };
};
const house = { ring: [2000, 1800, 2000, 3000, 9000, 3000, 9000, 1800], build: 1 } as unknown as Building;
const kindAt = (x: number, z: number) => (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100 ? -1 : z < 1000 ? KIND.road : KIND.lot);
const plant = (rise: number, more: object = {}) => {
  const out: number[] = [], n = bankShrubs({ h: land(rise), houses: [house], kindAt, y: (x, z) => land(rise).at(x * 100, z * 100) / 100, corner: [640, 1280], ...more }, out);
  expect(out).toHaveLength(n * THING);
  return Array.from({ length: n }, (_, i) => out.slice(i * THING, (i + 1) * THING));
};

describe('the shrubs that hold a bank', () => {
  it('stand where it is steep, and nowhere on level ground', () => {
    expect(plant(0)).toHaveLength(0), expect(plant(0.12)).toHaveLength(0);
    const all = plant(0.45);
    expect(all.length).toBeGreaterThan(45);
    for (const [t, x, y, z, , p, size, , dx, dz] of all) {
      expect([t, p >> 3]).toEqual([PROP.tree, TREE.shrub]);
      // (the slope begins and ends over a cell of the lattice)
      expect(z).toBeGreaterThan(11), expect(z).toBeLessThan(19);
      const low = y - land(0.45).at(0, z * 100) / 100;
      expect(low).toBeLessThan(-0.04 * size), expect(low).toBeGreaterThan(-0.411 * size), expect(size * STREET_TREES[TREE.shrub].tall).toBeLessThan(1.25);
      // (on the slope it is laid along the ground, and its foot is no deeper in the soil than on the level)
      if (z > 13 && z < 17) expect(dx).toBeCloseTo(0, 9), expect(dz).toBeCloseTo(-0.45, 9), expect(low).toBeCloseTo(-0.05 * size, 9);
      // (none in the house, none at its wall)
      if (x > 20 && x < 90) expect(z).toBeLessThan(18 - 0.3);
    }
    expect(plant(0.45)).toEqual(all);
    // (what is as steep as a wall has none, but at its foot and its top)
    expect(plant(1.2).filter((r) => r[3] > 14.1 && r[3] < 15.9)).toHaveLength(0);
  });
  it('leave the way to a door free', () => {
    const f = new Plane(20, 18, 90, 18, 0, 70), door = 30, x = f.x(door), free = plant(0.45, { spots: { kept: [{ f, u0: door - 1, u1: door + 1, o0: 0, o: 1.5 }], shops: [] } });
    expect(f.nz, 'the wall looks at the street').toBe(-1);
    expect(plant(0.45).some((r) => Math.abs(r[1] - x) < 1.5)).toBe(true);
    expect(free.length).toBeGreaterThan(30), expect(free.some((r) => Math.abs(r[1] - x) < 1.5)).toBe(false);
  });
  it('keep away from the edge of a cut: there the land ends at a wall', () => {
    const cut = (x: number, z: number) => (x >= 0 && z >= 1500 && z < TILE * 100 && x < TILE * 100 ? KIND.ballast : kindAt(x, z));
    const open = plant(0.45).filter((r) => r[3] > 12.9 && r[3] < 15), beside = plant(0.45, { kindAt: cut }).filter((r) => r[3] < 15);
    expect(open.length).toBeGreaterThan(10);
    expect(beside.filter((r) => r[3] > 12.9)).toHaveLength(0);
  });
  it('close a park towards the street, and leave its lawn and its ways open', () => {
    // a street along z < 10 m, a park behind it with a way across it at x = 40 … 43 m, a wood from z = 60 m on
    const park = (x: number, z: number) => {
      if (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100) return -1;
      return z < 1000 ? KIND.road : x > 4000 && x < 4300 ? KIND.tiled : z > 6000 ? KIND.wood : KIND.green;
    };
    const sow = (corner: [number, number]) => { const out: number[] = [], n = parkShrubs({ h: land(0), houses: [], kindAt: park, y: () => 0, corner }, out); return Array.from({ length: n }, (_, i) => out.slice(i * THING, (i + 1) * THING)); };
    let rim = 0, lawn = 0;
    for (const corner of [[640, 1280], [1920, -640], [-1280, 256]] as [number, number][]) {
      const all = sow(corner);
      expect(all).toEqual(sow(corner));
      for (const [, x, , z] of all) {
        // (nothing on the street, on the way, or where one would brush against it)
        expect(z).toBeGreaterThan(10.7), expect(x > 39.3 && x < 43.7).toBe(false);
        if (z < 13.4) rim++;
        else if (z < 60 && Math.abs(x - 41.5) > 5) lawn++;
      }
    }
    expect(rim, 'along the street').toBeGreaterThan(60), expect(lawn, 'on the open lawn').toBe(0);
  });
  it('make a hedge: a tall one in two tiers inside its strip, a low one to the knee or to the hip', () => {
    const run = (t: number, p: number): Run => ({ t, p, level: 0, pts: [0, 0, 1200, 0] });
    const hedge = (r: Run, seed = 7) => { const out: number[] = []; azaleas(r, () => 0, seed, out); return Array.from({ length: out.length / THING }, (_, i) => out.slice(i * THING, (i + 1) * THING)); };
    const tall = hedge(run(RUN.fence, 2)), top = tall.filter((r) => r[2] > 0.3);
    expect(top.length).toBeGreaterThan(12), expect(tall.length - top.length).toBeGreaterThan(12);
    for (const [, x, y, z, , , size, girth] of tall) {
      expect(x).toBeGreaterThan(0.2), expect(x).toBeLessThan(11.8);
      // (as wide as a garden's hedge, not into the pavement; as high as a man's chest)
      expect(Math.abs(z) + STREET_TREES[TREE.shrub].reach * size * girth).toBeLessThan(0.5);
      expect(y + STREET_TREES[TREE.shrub].tall * size).toBeLessThan(1.5);
    }
    const heights = Array.from({ length: 24 }, (_, s) => Math.max(...hedge(run(RUN.hedge, 9), s + 1).map((r) => r[2] + STREET_TREES[TREE.shrub].tall * r[6])));
    expect(Math.min(...heights)).toBeLessThan(0.85), expect(Math.max(...heights)).toBeGreaterThan(0.9), expect(Math.max(...heights)).toBeLessThan(1.3);
  });
  const pack = new URL('../../../public/city/shinjuku/', import.meta.url);
  it.skipIf(!existsSync(pack))('have room where the town has most of them', () => {
    // (counted over all of it with `buildNear`: the hillsides with the most)
    for (const [X, Z] of [[-1344, -1984], [1984, 2112], [-1728, 1216]]) {
      const all: number[][] = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const x = X + a * TILE, z = Z + b * TILE, i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), f = new URL(`${i}_${j}.bin`, pack);
        if (!existsSync(f)) continue;
        const raw: Uint8Array = readFileSync(f), s = decodeSheet(raw[0] === 0x1f ? gunzipSync(raw) : raw), k = Math.floor((z - j * SHEET) / TILE) * PER + Math.floor((x - i * SHEET) / TILE), t = s.tiles[k] && buildNear(s, k, () => 0.5);
        if (t) for (let q = 0; q < t.things.length; q += THING) if (t.things[q] === PROP.tree && t.things[q + 5] >> 3 === TREE.shrub) all.push([Math.floor(x / TILE) * TILE + t.things[q + 1], Math.floor(z / TILE) * TILE + t.things[q + 3]]);
      }
      expect(all.length).toBeGreaterThan(600);
      for (const [n, r] of [9 * 1.2 + 3, 26 * 1.2 + 5, 60 * 1.2 + 9].entries()) {
        let most = 0;
        for (let q = 0; q < all.length; q += 4) most = Math.max(most, all.reduce((c, p) => c + (Math.hypot(p[0] - all[q][0], p[1] - all[q][1]) < r ? 1 : 0), 0));
        expect(most, `within ${r.toFixed(0)} m`).toBeLessThanOrEqual(LOW_POOL[n]);
      }
    }
  });
});
