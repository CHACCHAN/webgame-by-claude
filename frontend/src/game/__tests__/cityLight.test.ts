import { describe, expect, it } from 'vitest';
import { PER, SHEET, TILE, type Sheet } from '../city/format';
import { Heights } from '../city/ground';
import { COARSE, SHADES, tileLight, tileShade } from '../city/light';

/** a flat sheet with one house in its first tile: x 20 … 108 m, z 74 … 84 m, 20 m high */
function town(): Sheet {
  const points = SHEET / 2 + 1, ring = Int32Array.from([2000, 7400, 10800, 7400, 10800, 8400, 2000, 8400]);
  const tiles = Array.from({ length: PER * PER }, (_, k) => (k ? null : { buildings: [{ build: 0, ring, base: 0, height: 200, roofs: [] }] }));
  return { i: 0, j: 0, y: new Int16Array(points * points), tiles } as unknown as Sheet;
}
const at = (a: Uint8Array, x: number, z: number, part: 0 | 1) => a[part * SHADES * SHADES + Math.floor(z / COARSE) * SHADES + Math.floor(x / COARSE)];

describe('the light between the houses by day', () => {
  // (the sun stands in the north, −z: the house's north front is lit, its shade falls to the south)
  const flat = Math.sqrt(1 - 0.42 ** 2), sheet = town(), out = tileShade(sheet, 0, new Heights(sheet, 0, 0), null, [0, 0.42, -flat]);
  it('hides the sun behind the house and not before it', () => {
    expect(out.length).toBe(2 * SHADES * SHADES);
    expect(at(out, TILE / 2, 66, 0)).toBe(0);
    // (10 m behind its south front)
    expect(Math.abs(at(out, TILE / 2, 94, 0) - (20 - (10 * 0.42) / flat))).toBeLessThan(1.5);
  });
  it('throws light back from the front in the sun, more the nearer, none behind the house and none far out', () => {
    const near = at(out, TILE / 2, 66, 1), further = at(out, TILE / 2, 54, 1);
    expect(near).toBeGreaterThan(80);
    expect(further).toBeGreaterThan(20);
    expect(further).toBeLessThan(near);
    expect(at(out, TILE / 2, 94, 1)).toBe(0);
    expect(at(out, TILE / 2, 10, 1)).toBe(0);
  });
  it('comes down to a river whose bed lies under the height of the sea', () => {
    // (0 says "no roof" and "no deck": seen from 3 m under the sea that was a lid at 3 m, and the water stood black by day)
    const points = SHEET / 2 + 1, bare = (y: number) => {
      const tiles = Array.from({ length: PER * PER }, (_, k) => (k ? null : { buildings: [], floors: [] })), sheet = { i: 0, j: 0, y: new Int16Array(points * points).fill(y), tiles } as unknown as Sheet;
      return tileLight(sheet, 0, new Heights(sheet, 0, 0), [], null, [0, 0.42, -flat]);
    };
    for (const y of [1500, -300]) {
      const light = bare(y);
      expect(Math.min(...light.sky)).toBe(255);
      expect(Math.max(...light.shade)).toBe(0);
    }
  });
  it('has neither without a sun', () => {
    const none = tileShade(sheet, 0, new Heights(sheet, 0, 0), null, [0, 0, -1]);
    expect(at(none, TILE / 2, 66, 0)).toBe(255);
    expect(Math.max(...none.subarray(SHADES * SHADES))).toBe(0);
  });
});
