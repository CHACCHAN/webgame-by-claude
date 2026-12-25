import { describe, expect, it } from 'vitest';
import { KIND, LATTICE, PER, POINTS, TILE } from '../city/format';
import { YARD_LEVEL, moundsOf, tellYards } from '../city/mounds';
import { Plane } from '../city/shops';

/** a sheet whose land is `f` (m, places in m from the sheet's corner) */
const sheet = (f: (x: number, z: number) => number) => ({ y: Int16Array.from({ length: POINTS * POINTS }, (_, i) => Math.round(100 * f((i % POINTS) * LATTICE, Math.floor(i / POINTS) * LATTICE))) }) as never;
/** the second tile of the second row; its own places there */
const K = PER + 1, at = (x: number) => x - TILE;

describe('which yards are mounds', () => {
  it('a heap beside a house is one, a street on a hill is none', () => {
    const hill = moundsOf(sheet((x) => 0.12 * x), K);
    for (const [x, z] of [[10, 10], [64, 64], [120, 30]]) expect(hill(x, z)).toBeLessThan(0.05);
    // (1.2 m high, 5 m to its foot)
    const heap = moundsOf(sheet((x, z) => 1.2 * Math.max(0, 1 - Math.hypot(x - 190, z - 190) / 6)), K);
    expect(heap(at(190), at(190))).toBeGreaterThan(0.9), expect(heap(at(193), at(190))).toBeGreaterThan(0.9), expect(heap(at(220), at(190))).toBe(0);
  });
  it('neighbours come to the same where they meet, whichever sheet they lie on', () => {
    const land = (x: number, z: number) => 0.8 * Math.sin(x / 5) * Math.cos(z / 6), s = sheet(land), left = moundsOf(s, K), right = moundsOf(s, K + 1);
    for (let z = 0; z <= TILE; z += 5) expect(left(TILE, z)).toBeCloseTo(right(0, z), 6);
    // (at a sheet's own side both say nothing)
    for (let z = 0; z <= TILE; z += 5) expect(moundsOf(s, 0)(0, z)).toBeLessThan(0.3);
  });
  it('tells the yards alone, and before a door it stays paved', () => {
    const f = new Plane(20, 18, 90, 18, 0, 70), x = f.x(30), spots = { kept: [{ f, u0: 29, u1: 31, o0: 0, o: 1.5 }], shops: [] };
    const kinds = [KIND.road, KIND.lot, KIND.lot, KIND.pavement, KIND.tarred], area = new Uint8Array(kinds.flatMap((k) => [k, 0, 0, 0])), position = [x, 0, 16, x, 0, 16, x + 9, 0, 16, 5, 0, 5, 5, 0, 5];
    tellYards(area, position, kinds.length, (px) => (px < 10 ? 1 : 0), spots);
    expect(kinds.map((_, i) => area[4 * i + 2])).toEqual([0, 0, Math.round(255 * YARD_LEVEL), 0, Math.round(510 * YARD_LEVEL)]);
    expect(510 * YARD_LEVEL, 'from 0.9 on it would be a bridge').toBeLessThan(0.9 * 255);
  });
});
