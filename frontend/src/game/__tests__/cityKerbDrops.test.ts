import { describe, expect, it } from 'vitest';
import { KIND, LEVEL, POINTS, RUN, TILE, emptyTile, type Bar, type Building, type Run, type Sheet, type Tile } from '../city/format';
import { Heights, triangulate } from '../city/ground';
import { RASTER, rasterOf } from '../city/build';
import { drives, kerbDrops, letDown } from '../city/kerbDrops';

const S = TILE * 100, level = new Heights({ y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet, 0, 0);
/** a street 9 m wide from side to side of the tile, pavements 3 m deep, and one crossing over it */
const street = (bars: Partial<Bar>[]) => ({
  mid: KIND.lot,
  borders: [[KIND.lot, KIND.pavement, 5700], [KIND.pavement, KIND.road, 6000], [KIND.road, KIND.pavement, 6900], [KIND.pavement, KIND.lot, 7200]].map(([left, right, z]) => ({ left, right, closed: false, pts: [0, z, S, z] })),
  bars: bars.map((b) => ({ zebra: true, x: 6400, z: 6450, a: 64, w: 800, l: 400, level: LEVEL.ground, ...b })),
});
const heights = (tile: ReturnType<typeof street>) => {
  const drops = kerbDrops(tile), m = triangulate(tile, level, letDown(tile)), { raise } = rasterOf(m, level);
  return { drops, m, at: (x: number, z: number) => raise[Math.floor((z / S) * RASTER) * RASTER + Math.floor((x / S) * RASTER)] };
};

describe('the kerb where people cross (city/kerbDrops.ts)', () => {
  it('comes down to two centimetres over the crossing\'s width and is whole again beside it', () => {
    const { m, at } = heights(street([{}]));
    expect(m.lost).toBe(0);
    for (const x of [6230, 6400, 6570]) {
      expect(at(x, 5985)).toBeLessThan(5);
      expect(at(x, 6915)).toBeLessThan(5);
      expect(at(x, 6450)).toBe(0);
      // (a slope, not a step: a metre and a half behind the kerb it is over)
      expect(at(x, 5920)).toBeGreaterThan(5);
      expect(at(x, 5830)).toBeGreaterThan(13);
    }
    for (const x of [1000, 6000, 6800, 12000]) for (const z of [5985, 6915]) expect(at(x, z)).toBe(15);
  });
  it('leaves a street without a crossing as it is, and the tile\'s side to its neighbour', () => {
    expect(kerbDrops(street([]))).toBeNull();
    expect(kerbDrops(street([{ zebra: false }]))).toBeNull();
    const { drops, m } = heights(street([{ x: 40 }]));
    for (let p = 0; p < m.x.length; p++) if (m.x[p] === 0) expect(drops!.at(m.x[p], m.z[p])).toBe(0);
  });
  it('lets the middle of the road down as well where the crossing goes over an island', () => {
    const t = street([{}]);
    t.borders.push({ left: KIND.road, right: KIND.island, closed: false, pts: [2000, 6400, 11000, 6400] }, { left: KIND.island, right: KIND.road, closed: false, pts: [2000, 6500, 11000, 6500] }, { left: KIND.island, right: KIND.road, closed: false, pts: [2000, 6400, 2000, 6500] }, { left: KIND.road, right: KIND.island, closed: false, pts: [11000, 6400, 11000, 6500] });
    const { at } = heights(t);
    expect(at(6400, 6420)).toBeLessThan(6);
    expect(at(4000, 6450)).toBe(17);
  });
});

describe('the kerb before a car park', () => {
  /** the same street; behind the pavement of its south side a tarred yard from x = 50 to 62 m, 12 m deep */
  const yard = (more: Partial<Tile> = {}): Tile => {
    const { mid, borders, bars } = street([]);
    return { ...emptyTile(), mid, bars, borders: [...borders.slice(0, 3), { left: KIND.pavement, right: KIND.lot, closed: false, pts: [0, 7200, 5000, 7200] }, { left: KIND.pavement, right: KIND.tarred, closed: false, pts: [5000, 7200, 6200, 7200] }, { left: KIND.pavement, right: KIND.lot, closed: false, pts: [6200, 7200, S, 7200] }, { left: KIND.lot, right: KIND.tarred, closed: false, pts: [6200, 7200, 6200, 8400, 5000, 8400, 5000, 7200] }], ...more };
  };
  it('comes down to five centimetres where one drives in, and only there', () => {
    const { at } = heights(yard() as never), all = drives(yard());
    expect(all).toHaveLength(1);
    expect(all[0].x).toBeGreaterThan(5400), expect(all[0].x).toBeLessThan(5800);
    for (const d of [-150, 0, 150]) expect(at(all[0].x + d, 6915)).toBeGreaterThan(2), expect(at(all[0].x + d, 6915)).toBeLessThan(8);
    for (const x of [4900, 6300, 1000]) expect(at(x, 6915)).toBe(15);
    expect(at(all[0].x, 5985)).toBe(15);
  });
  it('stays whole behind a guard pipe, before a house and where it is too narrow', () => {
    const pipe: Run = { t: RUN.guard, p: 0, level: LEVEL.ground, pts: [4000, 6942, 7000, 6942] };
    expect(drives(yard({ runs: [pipe] }))).toHaveLength(0);
    const house = { ring: [5000, 7300, 5000, 8300, 6200, 8300, 6200, 7300], walls: [], build: 1 } as unknown as Building;
    expect(drives(yard({ buildings: [house] }))).toHaveLength(0);
    expect(drives(yard({ runs: [{ ...pipe, pts: [5300, 6942, 7000, 6942] }] }))).toHaveLength(0);
  });
  it('is one kerb with the crossing\'s where the two would meet', () => {
    expect(drives(yard())).toHaveLength(1);
    const t = yard({ bars: street([{ x: 5900 }]).bars as Bar[] }), drops = kerbDrops(t)!;
    // (only the crossing's: whole again beside its slope)
    expect(drops.at(5900, 6900)).toBeCloseTo(1, 2), expect(drops.at(5400, 6900)).toBe(0);
  });
});
