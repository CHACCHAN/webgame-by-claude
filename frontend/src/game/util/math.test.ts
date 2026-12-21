import { expect, it } from 'vitest';
import { noise2 } from './math';

it('keeps the terrain noise at all eight gradients, including signed zero', () => {
  // These eight consecutive lower corners have gradients 2, 0, 7, 5, 4, 3, 1, 6.
  // At (1/2, 1/4) within the cell the old interpolation is exact in 4096ths before scaling.
  const values = [318, 812, 406, -1836, 1112, -212, -159, 547];
  for (const [i, value] of values.entries()) {
    expect(noise2(i - 11.5, -3.75)).toBe((value / 4096) * 0.85);
    expect(noise2(i - 11.5 + 256, -3.75 + 256)).toBe((value / 4096) * 0.85);
  }
  expect(noise2(-3, 0)).toBe(-0);
  expect(noise2(0, 5)).toBe(-0);
  expect(noise2(0, 0)).toBe(0);
});
