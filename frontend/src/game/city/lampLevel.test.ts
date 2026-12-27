import { describe, expect, it } from 'vitest';
import { TILE } from './format';
import { LEVEL, lampLevel, shineOf } from './lampLevel';
import { GLOW } from './shops';

/** a shop's room, 5 × 2.4 m, at x, z */
const shop = (x: number, z: number) => Object.assign(new Array<number>(GLOW).fill(0), { 0: x, 1: z, 2: 0, 3: 1, 4: 2.5, 10: 1.2, 11: 1, 12: 0.95, 13: 0.85 });
const row = (n: number, z = 40) => Array.from({ length: n }, (_, i) => shop(20 + 6 * i, z)).flat();
const at = (x: number, z: number, glows: number[]) => { const s = shineOf(glows); return lampLevel(x, z, (i, j) => (i || j ? null : s)); };

describe('how bright a street lamp burns', () => {
  it('as it is where nothing else shines, a sixth of that among shops', () => {
    expect(at(50, 45, [])).toBeCloseTo(LEVEL.alone, 5);
    expect(at(50, 45, [...row(12), ...row(12, 52), ...row(12, 41)])).toBeLessThan(0.35);
    // (one shop does not make a shopping street of it)
    expect(at(50, 45, row(1))).toBeGreaterThan(0.85);
  });
  it('changes little by little along a street that comes to its shops', () => {
    const shops = [...row(14), ...row(14, 52), ...row(14, 41)], way = Array.from({ length: 60 }, (_, i) => at(-60 + 2 * i, 46, shops));
    for (let i = 1; i < way.length; i++) expect(Math.abs(way[i] - way[i - 1])).toBeLessThan(0.12);
    expect(way[0]).toBeCloseTo(LEVEL.alone, 2);
  });
  it('takes the shops of the tile next to its own', () => {
    const s = shineOf([...row(12), ...shop(3, 40), ...shop(9, 40)]), across = lampLevel(-2, 45, (i, j) => (i === 0 && j === 0 ? s : null)), other = lampLevel(TILE - 2, 45, (i, j) => (i === 1 && j === 0 ? s : null));
    expect(across).toBeCloseTo(other, 6);
    expect(across).toBeLessThan(LEVEL.alone - 0.1);
  });
});
