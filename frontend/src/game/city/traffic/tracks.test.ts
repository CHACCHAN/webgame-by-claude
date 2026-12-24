import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeRoads, decodeSheet, SHEET } from '../format';
import { weave } from './paths';
import { abreast, lay, Marks, Tracks } from './tracks';

/** a cross-section from the left: | a line, < a kerb with the road on its right, > one with the road on its left */
const across = (text: string) => text.split(' ').map((t): [number, number] => [parseFloat(t), '|<>'.indexOf(t[t.length - 1])]);
const near = (got: number[], want: number[]) => got.forEach((g, i) => (Number.isNaN(want[i]) ? expect(g).toBeNaN() : expect(g).toBeCloseTo(want[i], 1)));

describe('the lanes on the ground', () => {
  it('lie between the lines that are nearest', () => {
    near(lay([-1.5, 1.9], across('-3.6< -3.2| 0.1| 3.4| 3.9>'), -4, 4), [-1.55, 1.75]);
    // (a line that is missing between two; a lane without lines)
    near(lay([-1.5, 1.9], across('-3.4| 3.4|'), -4, 4), [-1.7, 1.7]);
    near(lay([-1.5, 1.9], across('-3.6< -3.2| 0.1| 9>'), -4, 4), [-1.55, NaN]);
  });
  it('are all there where the network has the street three metres beside the road', () => {
    // (three lanes at 青梅街道, the third one on the island; two at 明治通り)
    near(lay([-0.7, 2.8, 6.3], across('-6.58< -5.28| -1.7| 1.79| 5.09| 5.27> 8.98<'), -4.9, 8.4), [-3.49, 0.05, 3.44]);
    near(lay([0.3, 3.8], across('-4.21< 3.59> 7.19<'), -4.4, 5.9), [-2.26, 1.64]);
    // one more gap than lanes, and the lanes where they belong: nobody moves over for it
    near(lay([-0.2, 3.3], across('-5< -4.9| -1.8| 1.6| 5| 5.2>'), -2, 5.2), [-0.1, 3.3]);
  });
  it('are moved apart where they have come together, between the kerbs', () => {
    const two = [0.19, 1.57];
    expect(abreast(two, across('-4.21< 3.59>'))).toBe(true);
    near(two, [-0.32, 2.08]);
    // no room on the right; an island between them; no kerb close enough to go by; far enough apart already
    const right = [1.9, 2.3], island = [-0.2, 2.6, 3.4], open = [0.3, 1.1], fine = [-1.6, 1.7];
    abreast(right, across('-4< 3.4>')), abreast(island, across('-2.5< 1.6> 1.9< 9>')), abreast(open, across('-5>'));
    near(right, [-0.15, 2.25]), near(island, [-0.2, 3.05, 5.45]), near(open, [-0.5, 1.9]);
    expect(abreast(fine, across('-4< 3>'))).toBe(false);
    expect(fine).toEqual([-1.6, 1.7]);
  });
  it('are nowhere in the ward so close that two cars side by side would touch', () => {
    const at = 'public/city/shinjuku/';
    if (!existsSync(`${at}roads.bin`)) return;
    const roads = decodeRoads(gunzipSync(readFileSync(`${at}roads.bin`))), web = weave(roads), marks = new Marks(), here = (x: number, z: number, more = 0) => Math.abs(x + 700) < 1300 + more && Math.abs(z - 500) < 1300 + more;
    for (const name of (JSON.parse(readFileSync(`${at}index.json`, 'utf8')) as { sheets: string[] }).sheets) {
      const [i, j] = name.split('_').map(Number);
      if (here((i + 0.5) * SHEET, (j + 0.5) * SHEET, SHEET)) marks.add(name, decodeSheet(gunzipSync(readFileSync(`${at}${name}.bin`))));
    }
    const tracks = new Tracks(web, roads, marks) as unknown as { lane(run: number): { o: Float64Array[]; x: Float64Array; z: Float64Array } };
    let places = 0, close = 0, least = 9;
    // (open in the city's data: three lanes on the 13 m of the slip road at the station's west exit, where an island leaves 3.7 m)
    const known = (x: number, z: number) => Math.hypot(x + 1165, z - 783) < 4;
    for (const r of web.runs) {
      if (r.lanes < 2) continue;
      const { o, x, z } = tracks.lane(r.id);
      for (let i = 0; i < x.length; i++) for (let u = 1; u < r.lanes && here(x[i], z[i]) && !known(x[i], z[i]); u++) {
        const d = o[u][i] - o[u - 1][i];
        places++, (least = Math.min(least, d));
        if (d < 2.3) close++;
      }
    }
    expect(places).toBeGreaterThan(8000);
    expect(least).toBeGreaterThan(1.9);
    expect(close / places).toBeLessThan(0.001);
  }, 60000);
});
