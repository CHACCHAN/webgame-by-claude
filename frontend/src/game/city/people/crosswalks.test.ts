import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeRoads, decodeSheet, type CityIndex, type Roads, type Sheet } from '../format';
import { withStations } from '../stations';
import CROSSWALKS from './crosswalks.json';
import { clashes, lit, type Lit } from './testLights';

// (the packed survey is not in the repository: this runs where it stands)
const PACK = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
const say = (f: ReturnType<typeof clashes>) => f.slice(0, 8).map(({ part: { a, b, light }, light: l, share }) => `${a.map(Math.round)} → ${b.map(Math.round)} with ${light >> 1}/${light & 1}: vehicles with ${l >> 1}/${l & 1}, ${Math.round(100 * share)} % of the time`).join('; ');

describe.runIf(existsSync(`${PACK}index.json`))('all of the ward’s crossings with a light', () => {
  let roads: Roads, all: Lit[];
  beforeAll(() => {
    const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f))), index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex, sheets = new Map<string, Sheet | null>();
    roads = decodeRoads(read('roads.bin'));
    all = lit(index.sheets, (i, j) => {
      const n = `${i}_${j}`;
      if (!sheets.has(n)) sheets.set(n, index.sheets.includes(n) ? withStations(decodeSheet(read(`${n}.bin`))) : null);
      return sheets.get(n)!;
    }, roads);
  }, 180000);

  it('stand in the list the traffic goes by (if not: bun tools/city/crosswalks.ts)', () => {
    const places = all.flatMap((l) => l.parts.map((p) => [...p.a, ...p.b].map((v) => Math.round(10 * v)).concat(p.light).join())).sort(), list = Array.from({ length: CROSSWALKS.length / 5 }, (_, i) => CROSSWALKS.slice(5 * i, 5 * i + 5).join()).sort();
    expect(places.length).toBeGreaterThan(1000);
    expect(list).toEqual(places);
  });
  it('let nobody over while vehicles that go straight on there have green', () => {
    const found = clashes(roads, all, CROSSWALKS);
    expect(found, say(found)).toEqual([]);
  }, 60000);
  it('and whoever turns off onto one waits for those on it', () => {
    // (a few second ones lie close behind the first)
    expect(clashes(roads, all, CROSSWALKS, true).length).toBeLessThan(30);
    expect(clashes(roads, all, [], true).length).toBeGreaterThan(300);
  }, 60000);
});
