import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import list from './carParks.json';
import { DESK, MAST, ROW, YARD, findCarParks } from './findCarParks';
import { KIND, SHEET, decodeRoads, decodeSheet, type CityIndex } from './format';
import { withStations } from './stations';
import { BAY, groundOf, park, strips } from './traffic/parking';
import { CLOSED } from './traffic/fleet';

const PACK = new URL('../../../public/city/shinjuku/', import.meta.url).pathname, read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f)));
const index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex, roads = decodeRoads(read('roads.bin')), sheet = (n: string) => decodeSheet(read(`${n}.bin`));
const each = (a: ArrayLike<number>, by: number) => Array.from({ length: a.length / by }, (_, k) => Array.from({ length: by }, (_, q) => a[k * by + q]));
const { rows, masts, desks } = list as { rows: number[]; masts: number[]; desks: number[] };
/** three sheets of the middle, two of the quarters where people live */
const SOME = ['-2_0', '-1_1', '-2_1', '-1_-3', '2_0'].filter((n) => index.sheets.includes(n));

describe('the car parks', () => {
  it('are those of the pack (else: npx tsx tools/city/car-parks.ts)', () => {
    const there = [new Set(each(rows, ROW).map(String)), new Set(each(masts, MAST).map(String)), new Set(each(desks, DESK).map(String))], own = findCarParks({ sheets: SOME, tracks: index.tracks }, roads, sheet);
    expect(own.masts.length).toBeGreaterThan(4 * MAST);
    for (const [k, l] of [each(own.rows, ROW), each(own.masts, MAST), each(own.desks, DESK)].entries()) expect(l.filter((q) => !there[k].has(String(q)))).toEqual([]);
    expect(masts.length / MAST).toBeGreaterThan(900);
  }, 60000);

  it('have their masts and machines in the yard, clear of the pavement, of walls and of whoever is parked there', () => {
    const shut = strips(roads, index.tracks.map((t) => t.pts), CLOSED);
    let n = 0;
    for (const name of SOME) {
      const s = withStations(sheet(name)), x0 = s.i * SHEET, z0 = s.j * SHEET, g = groundOf(s), cars = each(park(s, null, shut).stands, 4), N = 2 * SHEET;
      const own = <T extends number[]>(l: T[]) => l.filter(([x, z]) => x / 10 > x0 && z / 10 > z0 && x / 10 < x0 + SHEET && z / 10 < z0 + SHEET);
      for (const q of [...own(each(masts, MAST)), ...own(each(desks, DESK))]) {
        const x = q[0] / 10, z = q[1] / 10, kind = (a: number, b: number) => g[Math.floor(2 * (z + b - z0)) * N + Math.floor(2 * (x + a - x0))];
        expect(kind(0, 0)).toBe(KIND.tarred);
        // (100 and more: a wall, a post, a fence)
        for (const [a, b] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) expect(kind(a, b) === KIND.pavement || kind(a, b) === KIND.road || kind(a, b) >= 100, `${name}: ${x} ${z}`).toBe(false);
        for (const [cx, cz, h] of cars) {
          const u = (x - cx) * Math.sin(h) + (z - cz) * Math.cos(h), v = (x - cx) * Math.cos(h) - (z - cz) * Math.sin(h);
          expect(Math.abs(u) > 2.6 || Math.abs(v) > 1.05, `${name}: a car on ${x} ${z}`).toBe(true);
        }
        n++;
      }
    }
    expect(n).toBeGreaterThan(8);
  }, 60000);

  it('stop the wheels in the bays that are painted there', () => {
    const shut = strips(roads, index.tracks.map((t) => t.pts), CLOSED), s = withStations(sheet(SOME[0])), lines = each(park(s, null, shut).stripes, 4);
    const own = each(rows, ROW).filter(([x, z]) => x / 10 > s.i * SHEET && z / 10 > s.j * SHEET && x / 10 < (s.i + 1) * SHEET && z / 10 < (s.j + 1) * SHEET);
    expect(own.length).toBeGreaterThan(5);
    for (const [x, z, ux, uz, n] of own) for (let k = 0; k <= (n & 63); k++) {
      const X = x / 10 + (ux / 1000) * BAY.wide * k, Z = z / 10 + (uz / 1000) * BAY.wide * k;
      expect(lines.some(([ax, az]) => Math.hypot(ax - X, az - Z) < 0.45)).toBe(true);
    }
    expect(own.every((r) => ((r[4] >> 6) & 3) !== YARD.own)).toBe(true);
  }, 60000);
});
