import { describe, expect, it } from 'vitest';
import { banksOf, evened } from '../../../tools/city/yards';
import { CLASS, banked, riversOf, sharp, stepped } from '../../../tools/city/land';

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

describe('the elevation model at a tunnel’s mouth (tools/city/land.ts)', () => {
  it('steps where the portal stands instead of running the road and the hill into each other', () => {
    // a road at 20 m that goes under a hill of 30 m at x = 100, as a grid of 5 m has it: a slope from x = 88 to x = 112
    const m = { x0: 0, z0: 0, cell: 2, nx: 100, nz: 60 }, dem = new Float32Array(m.nx * m.nz);
    for (let j = 0; j < m.nz; j++) for (let i = 0; i < m.nx; i++) dem[j * m.nx + i] = 20 + 10 * Math.min(1, Math.max(0, (i * 2 - 88) / 24));
    const out = sharp(dem, m, [{ x: 100, z: 60, dx: 1, dz: 0, l: 5, r: 5 }]), at = (x: number, z: number) => out[(z / 2) * m.nx + x / 2];
    for (const z of [52, 60, 68]) {
      expect(at(98, z)).toBeCloseTo(20, 1);
      expect(at(100, z)).toBeCloseTo(30, 1);
      expect(at(110, z)).toBeCloseTo(30, 1);
    }
    // (what lies far beside it, and the hill behind, stays as it is)
    expect(at(98, 20)).toBe(dem[10 * m.nx + 49]);
    expect(at(140, 60)).toBe(dem[30 * m.nx + 70]);
    expect(at(60, 60)).toBe(dem[30 * m.nx + 30]);
  });
});

describe('the banks of the rivers in the elevation model (tools/city/land.ts)', () => {
  // land at 15 m with a river 10 m wide in it, five metres deep; its grid runs the two into each other here and there
  const m = { nx: 60, nz: 40 }, river = (_i: number, j: number) => j >= 18 && j < 22, k = (i: number, j: number) => j * m.nx + i, land = () => Float32Array.from({ length: m.nx * m.nz }, (_, n) => (river(n % m.nx, Math.floor(n / m.nx)) ? 10 : 15));
  it('lose the notches the channel left in them, wherever these lie along it', () => {
    const dem = land();
    for (const i of [10, 11, 25, 40]) (dem[k(i, 17)] = 11.5), (dem[k(i, 16)] = 13.5);
    for (let i = 0; i < m.nx; i++) dem[k(i, 22)] = 12.5;
    const out = banked(dem, m, river);
    for (let i = 3; i < m.nx - 3; i++) for (const j of [15, 16, 17, 22, 23]) expect(out[k(i, j)]).toBeCloseTo(15, 3);
    // (the river stays where it is)
    expect(out[k(25, 20)]).toBe(10);
  });
  it('keep what is wide, a slope, and what lies away from the river', () => {
    const dem = land();
    // a yard 30 m long at 12.5 m beside the river, a cellar away from it, and the other bank a slope of 10 %
    for (let i = 20; i < 32; i++) for (let j = 6; j < 18; j++) dem[k(i, j)] = 12.5;
    dem[k(45, 8)] = 9;
    for (let j = 22; j < m.nz; j++) for (let i = 0; i < m.nx; i++) dem[k(i, j)] = 15 + (j - 22) * 0.25;
    const out = banked(dem, m, river);
    for (const j of [14, 15, 16, 17]) expect(out[k(26, j)]).toBe(12.5);
    expect(out[k(45, 8)]).toBe(9);
    for (const j of [22, 23, 24, 26]) expect(Math.abs(out[k(30, j)] - dem[k(30, j)])).toBeLessThan(0.51);
  });
  it('are those of what is long and narrow: a pond has none', () => {
    const W2 = 120, cls = new Uint8Array(W2 * 80);
    for (let i = 4; i < 110; i++) for (let j = 10; j < 16; j++) cls[j * W2 + i] = CLASS.water;
    for (let i = 20; i < 60; i++) for (let j = 34; j < 70; j++) cls[j * W2 + i] = CLASS.water;
    const rivers = riversOf(cls, W2);
    expect(rivers[12 * W2 + 50]).toBe(1);
    expect(rivers[50 * W2 + 40]).toBe(0);
    expect(rivers[2 * W2 + 2]).toBe(0);
  });
});

describe("the station's pit in the elevation model (tools/city/land.ts)", () => {
  it('has a floor and a rim, both level, and nothing between them', () => {
    // a pit 40 m wide and 7 m deep whose walls the model draws as slopes 10 m long, on ground that falls by 2 %
    const m = { x0: 0, z0: 0, cell: 2.5, nx: 60, nz: 60 }, rim = (x: number) => 39 + (75 - x) * 0.02, dem = Float32Array.from({ length: 3600 }, (_, k) => {
      const x = (k % 60) * 2.5, z = Math.floor(k / 60) * 2.5, out = Math.max(Math.abs(x - 75), Math.abs(z - 75)) - 20;
      return out <= -5 ? 32 : out >= 5 ? rim(x) : 32 + ((rim(x) - 32) * (out + 5)) / 10;
    });
    const out = stepped(dem, m, [20, 20, 130, 130], 35.5);
    for (let k = 0; k < 3600; k++) {
      const x = (k % 60) * 2.5, z = Math.floor(k / 60) * 2.5;
      if (out[k] < 35.5) expect(out[k]).toBeCloseTo(32, 1);
      else expect(Math.abs(out[k] - rim(x))).toBeLessThan(0.2);
      expect(out[k] < 35.5).toBe(dem[k] < 35.5);
      // (outside the box nothing is touched)
      if (x < 17 || z > 133) expect(out[k]).toBe(dem[k]);
    }
  });
});
