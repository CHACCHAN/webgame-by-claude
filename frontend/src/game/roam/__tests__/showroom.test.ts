import { describe, expect, it } from 'vitest';
import type { Berth } from '../RoamTown';
import { openRound, showroom } from '../showroom';

// a street along x at height 33 through a railway bank: the bank's top at 37.6 from x = -8 to 8 beside the street (|z| > 5),
// the bridge's deck over the street between
const bank = {
  heightAt: (x: number, z: number) => (Math.abs(x) < 8 && Math.abs(z) > 5 ? 37.6 : 33),
  floorUnder: (x: number, z: number, from: number) => (Math.abs(x) < 8 && Math.abs(z) <= 5 && from > 37.6 ? 37.6 : null),
};
const street = (x: number, z: number, { heading = 0 } = {}): Berth => ({ x, z: 0 * z, heading }) as Berth;

describe('where the garage stands in the town', () => {
  it('is an open place along the street, not under the railway bridge', () => {
    const b = showroom({ berth: street }, bank, { x: 2, z: 0, heading: Math.PI / 2 }, 2)!;
    expect(b.x).toBeCloseTo(22);
    expect(openRound(bank, b)).toBe(true);
  });
  it('is where the vehicle stood when the place is open, and also when there is no open one', () => {
    expect(showroom({ berth: street }, bank, { x: 60, z: 0, heading: Math.PI / 2 }, 2)!.x).toBe(60);
    const roofed = { heightAt: () => 33, floorUnder: () => 38 };
    expect(showroom({ berth: street }, roofed, { x: 60, z: 0, heading: 0 }, 2)!.x).toBe(60);
  });
  it('an expressway high over the street is in nobody\'s way, a hill neither', () => {
    expect(openRound({ heightAt: (x) => 30 + x * 0.1, floorUnder: (_x, _z, from) => (from > 42 ? 42 : null) }, { x: 0, z: 0 })).toBe(true);
  });
});
