import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RASTER, STEPS, buildNear, rasterOf } from './build';
import { KIND, PER, PROP, SHEET, TILE, decodeSheet, type CityIndex } from './format';
import { tileOf, triangulate } from './ground';
import { SEAM_LEVEL, WAY_LEVEL } from './mounds';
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
  it('climb a mound as ways, and a wood passes over into a lawn where the two meet', () => {
    const { ground } = buildNear(withParks(sheet(), parks), k, () => 0.3, { tops: null, key: [0, 1, 0] as const, depths: false })!, area = ground.attributes.area.array, at = ground.attributes.position.array;
    // (what no bank may take: nothing but the ways says so)
    const told = Math.round(255 * WAY_LEVEL), seam = Math.round(255 * SEAM_LEVEL), ways = new Set<number>(), woods = new Set<string>(), lawns = new Set<string>();
    let deep = 0;
    for (let i = 0; i < area.length / 4; i++) {
      const [kind, mark, shade] = [area[4 * i], area[4 * i + 1], area[4 * i + 2]], here = `${Math.round(at[3 * i] * 50)},${Math.round(at[3 * i + 2] * 50)}`;
      if (mark === MARK.none && shade === told) ways.add(kind);
      if (mark !== MARK.none || (kind !== KIND.wood && kind !== KIND.green)) continue;
      if (shade === seam) (kind === KIND.wood ? woods : lawns).add(here);
      else deep++, expect(shade).toBe(0);
    }
    for (const kind of ways) expect([KIND.tarred, KIND.tiled, KIND.gravel, KIND.earth]).toContain(kind);
    expect(ways.size).toBeGreaterThan(0), expect(woods.size).toBeGreaterThan(20), expect(deep).toBeGreaterThan(woods.size);
    expect([...lawns].sort()).toEqual([...woods].sort());
  });
});
