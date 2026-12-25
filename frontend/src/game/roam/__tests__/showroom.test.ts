import { describe, expect, it } from 'vitest';
import type { Berth } from '../RoamTown';
import { openRound, roadUnder, showroom } from '../showroom';

// a street along x at height 33 through a railway bank: the bank's top at 37.6 from x = -8 to 8 beside the street (|z| > 5),
// the bridge's deck over the street between
const bank = {
  heightAt: (x: number, z: number) => (Math.abs(x) < 8 && Math.abs(z) > 5 ? 37.6 : 33),
  floorUnder: (x: number, z: number, from: number) => (Math.abs(x) < 8 && Math.abs(z) <= 5 && from > 37.6 ? 37.6 : null),
};
const street = (x: number, z: number, { heading = 0 } = {}): Berth => ({ x, z: 0 * z, heading }) as Berth;
/** … with the highest surface under a height, as `CityPhysics.surface` puts the two together */
const town = (g: { heightAt(x: number, z: number): number | null; floorUnder(x: number, z: number, from: number): number | null }) => ({
  ...g, surface: (x: number, z: number, from: number) => {
    const h = g.heightAt(x, z), f = g.floorUnder(x, z, from);
    return h !== null && h <= from ? Math.max(h, f ?? h) : (f ?? h);
  },
});
const noRails = () => false;

describe('where the garage stands in the town', () => {
  it('is an open place along the street, not under the railway bridge', () => {
    const b = showroom({ berth: street }, town(bank), noRails, { x: 2, z: 0, heading: Math.PI / 2 }, 2)!;
    expect(b.x).toBeCloseTo(22);
    expect(openRound(town(bank), b)).toBe(true);
  });
  it('is where the vehicle stood when the place is open, and also when there is no open one', () => {
    expect(showroom({ berth: street }, town(bank), noRails, { x: 60, z: 0, heading: Math.PI / 2 }, 2)!.x).toBe(60);
    const roofed = { heightAt: () => 33, floorUnder: () => 38 };
    expect(showroom({ berth: street }, town(roofed), noRails, { x: 60, z: 0, heading: 0 }, 2)!.x).toBe(60);
  });
  it('an expressway high over the street is in nobody\'s way, a hill neither', () => {
    expect(openRound(town({ heightAt: (x) => 30 + x * 0.1, floorUnder: (_x, _z, from) => (from > 42 ? 42 : null) }), { x: 0, z: 0 })).toBe(true);
  });
  it('in an open cut goes by the road down there: there is no land, and the banks beside it stand in the way', () => {
    // a road along x, 3.4 m under the land between x = -30 and 30: a floor and no land over it, coming up to the land behind that
    const cut = town({
      heightAt: (x, z) => (Math.abs(x) < 30 && Math.abs(z) < 6 ? null : 34.8),
      floorUnder: (x, z, from) => (Math.abs(x) < 30 && Math.abs(z) < 6 && from >= 31.4 ? 31.4 : null),
    });
    const low = (x: number, z: number, of = {}): Berth => ({ ...street(x, z, of), ...(Math.abs(x) < 30 && { y: 31.9 }) });
    expect(roadUnder(cut, low(0, 0))).toBe(31.4);
    expect(openRound(cut, low(0, 0))).toBe(false);
    const b = showroom({ berth: low }, cut, noRails, { x: 0, z: 0, heading: Math.PI / 2 }, 2)!;
    expect(b.x).toBeCloseTo(40);
    expect(roadUnder(cut, b)).toBe(34.8);
  });
  it('is never on a level crossing, not even where no place is an open one', () => {
    const rails = (x: number, _z: number, margin: number) => Math.abs(x - 60) < 3 + margin;
    expect(showroom({ berth: street }, town({ heightAt: () => 33, floorUnder: () => null }), rails, { x: 60, z: 0, heading: Math.PI / 2 }, 2)!.x).toBe(80);
    expect(showroom({ berth: street }, town({ heightAt: () => 33, floorUnder: () => 38 }), rails, { x: 60, z: 0, heading: Math.PI / 2 }, 2)!.x).toBe(80);
  });
});
