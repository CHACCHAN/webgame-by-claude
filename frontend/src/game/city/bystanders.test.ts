import { describe, expect, it } from 'vitest';
import { Bystanders, PACK, STAND } from './Bystanders';

/** as the shader reads a cell (`render/townLight.ts`): who may stand between a place and a light */
const about = (b: Bystanders, x: number, z: number) => {
  const { side, cell, words } = STAND, i = Math.floor(x / cell), j = Math.floor(z / cell), at = ((j & (side - 1)) * side + (i & (side - 1))) * words, out: { x: number; z: number; high: number; wide: number }[] = [];
  for (let e = 0; e < words && b.grid[at + e]; e++) {
    const w = b.grid[at + e], span = cell + 2 * PACK.edge;
    out.push({ x: i * cell - PACK.edge + ((w & 1023) / 1023) * span, z: j * cell - PACK.edge + (((w >>> 10) & 1023) / 1023) * span, high: ((w >>> 20) & 63) * PACK.high, wide: (w >>> 26) * PACK.wide });
  }
  return out;
};
const flat = () => 0;
const person = (x: number, z: number, y = 0, there = 1) => ({ x, y, z, there });

describe('who stands in the light of the shop fronts', () => {
  it('finds a person from every place his shade can reach, where he stands', () => {
    const b = new Bystanders(), at = person(-13.3, 1021.7);
    b.update({ x: -20, z: 1000 }, flat, [at], [], []);
    for (let a = 0; a < 6.28; a += 0.3) for (const r of [0, 2.5, 4.9]) {
      const [p, ...more] = about(b, at.x + r * Math.sin(a), at.z + r * Math.cos(a));
      expect(more).toEqual([]);
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(0.03);
      expect(p.high).toBeCloseTo(1.7, 1);
      expect(p.wide).toBeCloseTo(0.21, 2);
    }
  });
  it('leaves out who is on a bridge, not there yet, or far away', () => {
    const b = new Bystanders();
    b.update({ x: 0, z: 0 }, flat, [person(1, 1, 6), person(2, 2, 0, 0.2), person(90, 0)], [], []);
    expect(b.count).toBe(0);
    expect(b.grid.every((w) => w === 0)).toBe(true);
  });
  it('lays a car down over its whole length and keeps the nearest where it is crowded', () => {
    const b = new Bystanders(), crowd = Array.from({ length: 40 }, (_, k) => person(40 + (k % 8) * 0.9, 40 + Math.floor(k / 8) * 0.9));
    b.update({ x: 30, z: 30 }, flat, crowd, [{ x: 20, y: 0.4, z: 20, heading: Math.PI / 2, kind: { length: 4.4, width: 1.7 } }], []);
    const car = about(b, 20, 21.5).sort((p, q) => p.x - q.x);
    expect(car[0].x - car[0].wide).toBeCloseTo(17.8, 1);
    expect(car.at(-1)!.x + car.at(-1)!.wide).toBeCloseTo(22.2, 1);
    expect(car.every((c) => Math.abs(c.z - 20) < 0.03)).toBe(true);
    const near = about(b, 42, 42);
    expect(near).toHaveLength(STAND.words);
    for (const p of near) expect(Math.hypot(p.x - 42, p.z - 42)).toBeLessThan(1.7);
  });
});
