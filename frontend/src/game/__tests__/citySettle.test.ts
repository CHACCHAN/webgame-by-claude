import { describe, expect, it } from 'vitest';
import { AREA } from '../../../tools/city/area';
import { onFloor, settle, type Lying } from '../../../tools/city/settle';
import { SIDE_POINTS, TILE } from '../city/format';
import { FloorRelief } from '../city/floors';

const CELLS = 256;
/** a floor `y` m high at a place (m from the tile's corner), its road up to `edge` m from there and an island (15 cm) on it between `isle` */
const floor = (y: (x: number, z: number) => number, edge = TILE, isle = [-2, -1]): Lying => {
  const place = (k: number, n: number, step: number) => [((k % n) + (step < 1 ? 0.5 : 0)) * step, (Math.floor(k / n) + (step < 1 ? 0.5 : 0)) * step] as const;
  return {
    h: new FloorRelief({ y: Int16Array.from({ length: SIDE_POINTS ** 2 }, (_, k) => Math.round(y(...place(k, SIDE_POINTS, TILE / (SIDE_POINTS - 1))) * 100)) }),
    cells: { t: 0, id: 1, i0: 0, j0: 0, w: CELLS, h: CELLS, y: Float32Array.from({ length: CELLS ** 2 }, (_, k) => { const [x, z] = place(k, CELLS, TILE / CELLS); return x > edge ? NaN : y(x, z) + (x > isle[0] && x < isle[1] ? 0.15 : 0); }) },
  };
};

describe("the network's heights over and under the ground", () => {
  const ramp = floor((x) => 10 + 0.05 * x), street = (y: number[]) => ({ line: [AREA.x0 * 10 + 100, AREA.z0 * 10 + 300, AREA.x0 * 10 + 500, AREA.z0 * 10 + 300, AREA.x0 * 10 + 900, AREA.z0 * 10 + 300], y });
  it('are those of the floor the street lies on', () => {
    expect(settle(street([1010, 1150, 1290, 1400, 1470]), () => [ramp])).toEqual([1050, 1150, 1250, 1350, 1450]);
  });
  it('take the nearer of two floors one over the other, and neither where both are far', () => {
    const over = floor(() => 18);
    expect(onFloor([ramp, over], 40, 10, 1230)).toBe(1200);
    expect(onFloor([ramp, over], 40, 10, 1770)).toBe(1800);
    expect(onFloor([ramp, over], 40, 10, 1500)).toBe(1500);
  });
  it("stay the street's own where the floor has come to its end", () => {
    expect(settle(street([1010, 1020, 1030, 1040, 1050]), () => [floor(() => 10, 27)])).toEqual([1000, 1020, 1030, 1040, 1050]);
    expect(settle(street([]), () => [ramp])).toEqual([]);
  });
  it("do not climb an island the street's line runs over", () => {
    expect(settle(street([1010, 1150, 1290, 1400, 1470]), () => [floor((x) => 10 + 0.05 * x, TILE, [45, 55])])).toEqual([1050, 1150, 1250, 1350, 1450]);
  });
  it('are asked for in the tile they lie in', () => {
    const asked = new Set<string>();
    settle({ line: [AREA.x0 * 10 + 1200, AREA.z0 * 10 + 1300, AREA.x0 * 10 + 1400, AREA.z0 * 10 + 1300], y: [0, 0, 0] }, (i, j) => (asked.add(`${i},${j}`), []));
    expect([...asked]).toEqual(['0,1', '1,1']);
  });
});
