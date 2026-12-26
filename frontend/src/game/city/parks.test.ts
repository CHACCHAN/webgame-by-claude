import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RASTER, STEPS, buildNear, rasterOf } from './build';
import { KIND, PER, PROP, SHEET, TILE, decodeSheet, type CityIndex } from './format';
import { tileOf, triangulate } from './ground';
import { GREENS, decodeParks, encodeParks, layWays, offWays, tread, withParks } from './parks';
import { MARK } from './paving';
import { treesOf } from './planting';
import { LAMP } from './street';

const dir = new URL('../../../public/city/shinjuku/', import.meta.url), read = (f: string) => readFileSync(new URL(f, dir));
const index = JSON.parse(read('index.json').toString()) as CityIndex, file = read('parks.bin'), parks = decodeParks(gunzipSync(file));
/** the tile of 新宿中央公園 with its lawn */
const X = -1860, Z = 1010, name = `${Math.floor(X / SHEET)}_${Math.floor(Z / SHEET)}`, k = Math.floor((((Z % SHEET) + SHEET) % SHEET) / TILE) * PER + Math.floor((((X % SHEET) + SHEET) % SHEET) / TILE);
const sheet = () => decodeSheet(gunzipSync(read(`${name}.bin`)));

describe('the ways through the parks', () => {
  it('come back as they were written, and the index knows the file', () => {
    expect(decodeParks(encodeParks(parks))).toEqual(parks);
    expect(index.parks).toBe(createHash('sha1').update(file).digest('hex').slice(0, 12));
    expect(parks.ways.length).toBeGreaterThan(900);
  });
  it('are laid on lawn and wood alone, and the trees and the shrubs keep off them', () => {
    const s = withParks(sheet(), parks), { tile, h } = tileOf(s, k);
    expect(tile!.ways!.length).toBeGreaterThan(3);
    const m = triangulate(tile!, h), { kinds } = rasterOf(m, h), was = kinds.slice(), mine = tread(kinds, RASTER, STEPS, tile!)!;
    let cells = 0;
    for (let q = 0; q < kinds.length; q++) {
      expect(kinds[q] & STEPS).toBe(was[q] & STEPS);
      if (!mine[q]) expect(kinds[q]).toBe(was[q]);
      else cells++, expect((GREENS >> (was[q] & ~STEPS)) & 1).toBe(1);
    }
    expect(cells).toBeGreaterThan(1500);
    const laid: number[] = [];
    layWays({ lay: (_P: number[], _uv: number[], kinds: number, mark: number, _s: number, lift: number, as: number) => laid.push(kinds, mark, lift, as) } as never, tile!);
    for (let i = 0; i < laid.length; i += 4) expect([laid[i], laid[i + 1]]).toEqual([GREENS, MARK.none]), expect(laid[i + 2]).toBeGreaterThan(0.4), expect([KIND.tarred, KIND.tiled, KIND.gravel, KIND.earth]).toContain(laid[i + 3]);
    const mapped = sheet().tiles[k]!.props.filter((p) => p.t === PROP.tree).length;
    for (const t of treesOf(s, k).slice(mapped)) expect(offWays(tile!, t.x, t.z, 2)).toBeGreaterThanOrEqual(0.9);
  });
  it('bring their lamps and benches into the town as it is built', () => {
    const life = () => 0.3, lit = { tops: null, key: [0, 1, 0] as const, depths: false }, bare = buildNear(sheet(), k, life, lit)!, full = buildNear(withParks(sheet(), parks), k, life, lit)!;
    const mine = parks.things.filter(([t, x, z]) => t === 0 && Math.floor(x / 100 / TILE) === Math.floor(X / TILE) && Math.floor(z / 100 / TILE) === Math.floor(Z / TILE)).length;
    expect(mine).toBeGreaterThan(0);
    expect(full.lamps.length - bare.lamps.length).toBe(mine * LAMP);
  });
});
