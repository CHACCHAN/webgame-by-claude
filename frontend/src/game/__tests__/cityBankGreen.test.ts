import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { bankShrubs } from '../city/bankGreen';
import { buildNear } from '../city/build';
import { KIND, PER, PROP, SHEET, TILE, TREE, decodeSheet, type Building } from '../city/format';
import type { Relief } from '../city/ground';
import { STREET_TREES, THING } from '../city/planting';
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
    for (const [t, x, y, z, , p, size] of all) {
      expect([t, p >> 3]).toEqual([PROP.tree, TREE.shrub]);
      // (the slope begins and ends over a cell of the lattice)
      expect(z).toBeGreaterThan(11), expect(z).toBeLessThan(19);
      const low = y - land(0.45).at(0, z * 100) / 100;
      expect(low).toBeLessThan(-0.04 * size), expect(low).toBeGreaterThan(-0.361 * size), expect(size * STREET_TREES[TREE.shrub].tall).toBeLessThan(1.25);
      // (on the slope its foot is as low as the ground under its lower side)
      if (z > 12.95 && z < 17) expect(y).toBeLessThan(land(0.45).at(0, (z - 0.5 * size) * 100) / 100);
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
