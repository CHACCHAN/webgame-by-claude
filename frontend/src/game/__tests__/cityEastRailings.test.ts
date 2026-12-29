import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { fitIron, stationIron } from '../city/eastRailings';
import { decodeSheet, LEVEL, PER, RUN, SHEET, TILE } from '../city/format';
import { withStations } from '../city/stations';

it('keeps the two ends and the joint of a sloping fence, on both faces', () => {
  const posts = Array.from({ length: 9 * 4 }, (_, i) => i + 100);
  const unchanged = (i: number) => posts.slice(4 * i, 4 * i + 4);
  const other = [0, 5, 8].map(unchanged), feet = [1, 2, 3, 4, 5, 6, 7, 8, 9], stops: number[] = [];
  fitIron([
    { first: 1, line: [[2, 35, 0], [2, 35.1, 2], [4, 35.1, 2]] },
    { first: 6, line: [[4, 36, 4], [5, 36, 4]] },
  ], posts, feet, stops);
  expect(feet).toEqual([1, 35, 35.1, 35.1, 6, 36, 36, 9]);
  expect([0, 4, 7].map(unchanged)).toEqual(other);
  expect(posts.slice(4, 16)).toEqual([2, 0, .03, 1.35, 2, 2, .03, 1.35, 4, 2, .03, 1.35]);
  expect(stops).toHaveLength(36);
  // The later fence goes in first. Check the two faces at its open end.
  expect(stops.slice(0, 4)).toEqual([4, 3.98, 5, 3.98]);
  expect(stops.slice(6, 10)).toEqual([5, 4.02, 4, 4.02]);
  stops.splice(0, 12);
  expect(stops.slice(0, 4)).toEqual([2.02, 0, 2.02, 2]);
  expect(stops.slice(6, 10)).toEqual([1.98, 2, 1.98, 0]);
  expect(stops[4]).toBeCloseTo(35.10);
  expect(stops[5]).toBeCloseTo(36.42);
  expect(stops.slice(12, 16)).toEqual([2, 1.98, 4, 1.98]);
  expect(stops.slice(18, 22)).toEqual([4, 2.02, 2, 2.02]);
});

it('leaves blocks, hedges, guard pipes and ironwork on other streets alone', () => {
  const corner = [-768, 896], r = { t: RUN.fence, p: 1, level: LEVEL.ground, pts: [514, 1381, 548, 1282] };
  expect(stationIron(r, corner)).toBe(true);
  for (const p of [0, 2, 3]) expect(stationIron({ ...r, p }, corner)).toBe(false);
  expect(stationIron({ ...r, t: RUN.guard }, corner)).toBe(false);
  expect(stationIron(r, [-640, 896])).toBe(false);
  expect(stationIron({ ...r, pts: [3040, 1682, 3040, 1877] }, corner)).toBe(false);
});

const pack = 'public/city/shinjuku';
describe.runIf(existsSync(pack + '/index.json'))('the station bends, at the bases of the modelled uprights', () => {
  it.each([
    [1, 10, -763.67, 859.69], [1, 14, -762.86, 909.81], [1, 14, -762.89, 911.70],
    [1, 13, -772.89, 959.10], [1, 14, -766.92, 958.68], [2, 4, -900.60, 1207.62],
  ])('has the steel, no half metre cylinder at -2_%i_%i, x=%f, z=%f', (j, k, x, z) => {
    const sheet = withStations(decodeSheet(gunzipSync(readFileSync(pack + '/-2_' + j + '.bin'))));
    const near = buildNear(sheet, k, () => .3)!;
    const { posts, feet, stops } = near;
    expect(feet.length * 4).toBe(posts.length);
    const u = x - (sheet.i * SHEET + k % PER * TILE), v = z - (sheet.j * SHEET + Math.floor(k / PER) * TILE);
    const gap = (a: number, b: number) => Math.hypot(u - a, v - b);
    const here = Array.from(feet.keys()).filter(n => gap(posts[n * 4], posts[n * 4 + 1]) < .001);
    expect(here).toHaveLength(1);
    const p = here[0], y = feet[p];
    expect(posts[4 * p + 2]).toBeCloseTo(.03);
    expect(posts[4 * p + 3]).toBeCloseTo(1.35);
    const ends: number[] = [];
    for (let i = 0; i < stops.length; i += 6) {
      const d = Math.min(gap(stops[i], stops[i + 1]), gap(stops[i + 2], stops[i + 3]));
      if (d < .021 && stops[i + 4] < y + .2 && stops[i + 5] > y + 1.29) ends.push(d);
    }
    expect(ends).toHaveLength(2);
    for (const d of ends) expect(d).toBeCloseTo(.02, 4);
  });
});
