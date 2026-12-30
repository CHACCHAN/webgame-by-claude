import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, latticeAt, RASTER } from '../city/build';
import { decodeSheet, KIND, POINTS, TILE } from '../city/format';
import { lowerFureai } from '../city/fureai';
import { withStations } from '../city/stations';

const packed = () => decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-4_2.bin')));
const file = () => withStations(packed());

describe('Fureai-dori below Tocho-dori', () => {
  it('leaves another survey, the bridge deck and the sheet boundaries alone', () => {
    const old = packed(), s = structuredClone(old);
    lowerFureai({ ...s, i: -3 });
    lowerFureai({ ...s, tiles: [] });
    const foot = s.tiles[7]!.borders[80].pts;
    foot[0]++;
    lowerFureai(s);
    foot[0]--;
    expect(s.y).toEqual(old.y);
    expect(s.tiles[7]!.borders).toEqual(old.tiles[7]!.borders);

    const once = file(), twice = structuredClone(once);
    lowerFureai(twice);
    expect(twice.y).toEqual(once.y);
    expect(twice.tiles[7]!.borders).toEqual(once.tiles[7]!.borders);
    expect(once.tiles[7]!.floors).toEqual(old.tiles[7]!.floors);
    expect(old.y[112 * POINTS + 208]).toBe(4048);
    expect(once.y[112 * POINTS + 208]).toBe(3436);
    const changed = old.y.reduce((n, v, p) => {
      if (v === once.y[p]) return n;
      const i = p % POINTS, j = Math.floor(p / POINTS);
      if (i < 163 || i >= 255 || j < 92 || j > 128) throw Error('Height outside the street at ' + [i, j]);
      return n + 1;
    }, 0);
    expect(changed).toBeGreaterThan(1000);
  });

  it('joins the two carriageways and both footways across the tile border, including the west corners', () => {
    const s = file();
    const count = [0, 0], worst = [0, 0];
    for (const k of [6, 7]) {
      const b = buildNear(s, k, () => .3)!;
      for (let n = 0; n < b.kinds.length; n++) {
        const kind = b.kinds[n] & 127;
        if (kind !== KIND.pavement && kind !== KIND.road) continue;
        const x = TILE * (k % 4 + (n % RASTER + .5) / RASTER);
        const z = TILE * (1 + (Math.floor(n / RASTER) + .5) / RASTER);
        const u = (x - 450) * .9813 - (z - 216) * .1921, v = (x - 450) * .1921 + (z - 216) * .9813;
        if (u < -105 || u > 30 || v < -13.9 || v > 16.6) continue;
        const y = latticeAt(s.y, x, z) + b.raise[n] / 100;
        count[kind]++;
        // A dropped kerb can be flush with the carriageway.
        worst[kind] = Math.max(worst[kind], Math.abs(y - 34.36));
      }
    }
    expect(count[0]).toBeGreaterThan(8500);
    expect(count[1]).toBeGreaterThan(4600);
    expect(worst[0]).toBeLessThan(.02);
    expect(worst[1]).toBeLessThan(.18);
  });

  it('preserves the measured tops of both retaining walls', () => {
    const old = packed(), now = file();
    for (const k of [6, 7, 10]) {
      let checked = 0;
      for (const [i, b] of old.tiles[k]!.borders.entries()) if (b.y) {
        const next = now.tiles[k]!.borders[i];
        for (let j = 0; j < b.y.length; j++) {
          if (next.y![j] === b.y[j]) continue;
          expect(j % 2 ? b.right : b.left).toBe(KIND.pavement);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
    const e = now.tiles[7]!.borders;
    expect(e[16].y).toEqual([3436, e[15].y!.at(-1), 3436, e[17].y![1]]);
    expect(e[86].y).toEqual([e[80].y![2], 3436, e[87].y![0], 3436]);
  });
});
