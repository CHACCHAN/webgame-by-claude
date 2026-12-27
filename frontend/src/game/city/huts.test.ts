import { describe, expect, it } from 'vitest';
import { KIND, POINTS, USE, type Building, type Sheet } from './format';
import { Heights } from './ground';
import { Solids } from './mesh';
import { Walls, addBuilding, type HouseOut } from './houses';
import { HUT, hutOf } from './huts';

const outline = (w: number, d: number, wall: { gap: number; street: number; set: number }, use: number, height: number, storeys = 0): Building =>
  ({ ring: [0, 0, 100 * w, 0, 100 * w, 100 * d, 0, 100 * d], base: 0, height, storeys, use, build: 1, town: 0, walls: [wall, wall, wall, wall], roofs: [] }) as unknown as Building;
const open = { gap: 7, street: 6, set: 0 }, yard = { gap: 2, street: 0, set: 0 };

describe('what is too small for a house', () => {
  it('is told by its place', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(hutOf(outline(1.9, 7.4, open, USE.other, 37), 14, 3.7, seed)).toBe(HUT.shaft);
      expect([HUT.shed, HUT.store, HUT.pump]).toContain(hutOf(outline(3, 4, yard, USE.other, 27), 12, 2.7, seed));
      // (a lift's shaft or a chimney is no cottage on a stalk; three storeys on a small plot are a house)
      expect(hutOf(outline(2, 2, open, USE.other, 67), 4, 6.7, seed)).toBe(HUT.tower), expect(hutOf(outline(5, 6, yard, USE.other, 90), 30, 9, seed)).toBe(HUT.none);
      // … and what may be a small house or a shop is left alone
      expect(hutOf(outline(5, 6, yard, USE.house, 60), 30, 6, seed)).toBe(HUT.none);
      expect(hutOf(outline(4, 5, open, USE.shop, 35), 20, 3.5, seed)).toBe(HUT.none);
      expect(hutOf(outline(4, 5, yard, USE.other, 62), 20, 6.2, seed)).toBe(HUT.none);
    }
  });
  it('has a flat roof, a way in and stands on its own outline', () => {
    const sheet = { y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet;
    for (const [w, d, wall, use] of [[1.9, 7.4, open, USE.other], [5, 7, open, USE.other], [3, 5, yard, USE.flats], [4, 5, { gap: 6, street: 0, set: 0 }, USE.other], [2, 3, { gap: 6, street: 0, set: 0 }, USE.other]] as const) for (let k = 0; k < 12; k++) {
      const b = outline(w, d, wall, use, 32);
      b.ring = b.ring.map((v) => v + 1000 * k);
      const make = (near: boolean) => {
        const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
        addBuilding(out, b, new Heights(sheet, 0, 0), 0.5, near ? { kind: () => KIND.pavement, y: () => 0 } : null);
        return out;
      };
      const near = make(true), far = make(false);
      expect(near.walls.count).toBeGreaterThanOrEqual(16), expect(far.walls.count).toBe(16), expect(near.stops.length).toBe(24);
      expect(near.solids.count).toBeGreaterThan(far.solids.count + 80);
      const P = near.solids.pos;
      for (let i = 0; i < P.n; i += 3) {
        expect(P.a[i + 1]).toBeLessThan(3.6);
        expect(P.a[i] - 10 * k).toBeGreaterThan(-1.2), expect(P.a[i] - 10 * k).toBeLessThan(w + 1.2);
      }
    }
  });
});
