import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from './build';
import { PER, TILE, decodeSheet, type CityIndex, type Sheet } from './format';
import { giveNames, type Asked } from './giveNames';
import given from './shopNames.json';
import { CHAINS, MOST_TINTS, asked } from './shops';
import { FASCIAS, SHOP, tintsOf } from './signs';
import { withStations } from './stations';
import { lifeOf } from './towns';

const PACK = new URL('../../../public/city/shinjuku/', import.meta.url).pathname, index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex, life = index.towns.map((t) => lifeOf(t.name)), told = given as Record<string, string>;
const sheets = new Map<string, Sheet>(), sheet = (n: string) => { let s = sheets.get(n); if (!s) sheets.set(n, (s = withStations(decodeSheet(new Uint8Array(gunzipSync(readFileSync(`${PACK}${n}.bin`))))))); return s; };
/** the fronts of a tile (by its place in the town's lattice) that ask for a name */
const fronts = (I: number, J: number, strewn = true) => {
  const list: Asked[] = [], i = Math.floor(I / PER), j = Math.floor(J / PER);
  asked.by = (x, z, kind) => list.push([x, z, kind]);
  buildNear(sheet(`${i}_${j}`), (J - j * PER) * PER + I - i * PER, (t) => life[t] ?? 0.3, undefined, undefined, strewn, strewn, strewn);
  asked.by = null;
  return list;
};
const codes = (I: number, J: number) => (told[`${I}_${J}`] ?? '').match(/../g)?.map((c) => parseInt(c, 36)) ?? [];

describe("the shops' names", () => {
  // Kabukicho and what lies round it
  const I = Math.floor(-740 / TILE), J = Math.floor(640 / TILE), all: Asked[] = [], names: number[] = [];

  it('are given out for the town as it is (else: npx tsx tools/city/shop-names.ts)', () => {
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const f = fronts(I + a, J + b), c = codes(I + a, J + b);
      expect(c.length, `tile ${I + a}_${J + b}`).toBe(f.length);
      all.push(...f), names.push(...c);
    }
    expect(all.length).toBeGreaterThan(300);
    // (what stands loosely, the trees and the things on the walls have no say in it)
    expect(fronts(I, J, false).map((f) => f[2])).toEqual(fronts(I, J).map((f) => f[2]));
  }, 60000);

  it('do not come twice in one view, and the chains keep their colours', () => {
    let twice = 0;
    for (const [i, a] of all.entries()) {
      const list = FASCIAS[a[2]], k = Math.floor(names[i] / MOST_TINTS), t = names[i] % MOST_TINTS;
      expect(k).toBeLessThan(list.length), expect(t).toBeLessThan(tintsOf(list[k][0], list[k][1]).length);
      if (CHAINS.includes(a[2])) expect(t).toBe(0);
      else if (all.some((b, j) => i !== j && a[2] === b[2] && names[i] === names[j] && Math.hypot(a[0] - b[0], a[1] - b[1]) < 60)) twice++;
    }
    expect(twice / all.length).toBeLessThan(0.02);
  });

  it('have a colouring each: MOST_TINTS holds for every sign', () => {
    for (const list of FASCIAS) for (const [r, at] of list) expect(tintsOf(r, at).length).toBeLessThanOrEqual(MOST_TINTS);
  });

  it('go round: of twelve taverns in a row none has the name of another', () => {
    const row = Array.from({ length: Math.min(12, FASCIAS[SHOP.izakaya].length) }, (_, k): Asked => [6 * k, 0, SHOP.izakaya]), c = giveNames(row);
    expect(new Set(c.map((v) => Math.floor(v / MOST_TINTS))).size).toBe(row.length);
  });
});
