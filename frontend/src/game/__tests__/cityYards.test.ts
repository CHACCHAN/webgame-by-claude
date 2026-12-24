import { describe, expect, it } from 'vitest';
import { banksOf, evened } from '../../../tools/city/yards';

const W = 80, H = 60, CELL = 2;
/** a field of heights, the outermost points held */
const field = (of: (x: number, z: number) => number) => {
  const y = new Float32Array(W * H), free = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) (y[j * W + i] = of(i * CELL, j * CELL)), (free[j * W + i] = +(i > 3 && j > 3 && i < W - 4 && j < H - 4));
  return { y, free };
};
const slopes = (y: Float32Array, i0: number, i1: number, j0: number, j1: number) => {
  let most = 0;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) most = Math.max(most, Math.hypot(y[j * W + i + 1] - y[j * W + i - 1], y[(j + 1) * W + i] - y[(j - 1) * W + i]) / (4 * CELL) * 2);
  return most;
};

describe('the open yards (tools/city/yards.ts)', () => {
  it('lose their swellings and keep the way they slope', () => {
    // 2 % all along, and heaps of 60 cm some 16 m apart on it
    const { y, free } = field((x, z) => 20 + 0.02 * x + 0.3 * Math.sin(x / 2.5) * Math.sin(z / 2.5)), after = evened(y, free, W, CELL);
    expect(slopes(y, 15, 65, 15, 45)).toBeGreaterThan(0.12);
    expect(slopes(after, 15, 65, 15, 45)).toBeLessThan(0.05);
    for (const i of [20, 40, 60]) expect(Math.abs(after[30 * W + i] - (20 + 0.04 * i))).toBeLessThan(0.12);
    // (what is not theirs is as it was)
    expect(after[2 * W + 30]).toBe(y[2 * W + 30]);
    expect(Math.max(...banksOf(after, free, W, CELL))).toBe(0);
  });
  it('keep a wall between two levels as a bank, and it is planted', () => {
    // 4 m within 8 m, as the elevation model has a retaining wall
    const { y, free } = field((x) => 20 + 4 * Math.min(1, Math.max(0, (x - 76) / 8))), after = evened(y, free, W, CELL), bank = banksOf(after, free, W, CELL);
    expect(after[30 * W + 50] - after[30 * W + 28]).toBeGreaterThan(3.4);
    expect(bank[30 * W + 40]).toBe(255);
    for (const i of [20, 30, 50, 60]) expect(bank[30 * W + i]).toBe(0);
  });
  it('have no specks of green, nor of asphalt in a bank', () => {
    const { y, free } = field((x, z) => 20 + (Math.hypot(x - 40, z - 60) < 1 ? 1.5 : 0)), speck = banksOf(y, free, W, CELL);
    expect(Math.max(...speck)).toBe(0);
    const slope = field((x) => 20 + 0.3 * x), flat = slope.y.slice();
    for (const k of [30 * W + 40, 30 * W + 41]) flat[k + 1] = flat[k - 1] = flat[k];
    const green = banksOf(flat, slope.free, W, CELL);
    expect(green[30 * W + 40]).toBe(255);
  });
});
