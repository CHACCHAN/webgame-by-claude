import { describe, expect, it } from 'vitest';
import { Bystanders, PACK, STAND } from './Bystanders';
import { AT, THING } from './things/kinds';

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
  it('finds whoever comes near among two thousand within a third of a second, and at once after a jump', () => {
    const b = new Bystanders(), all = Array.from({ length: 2000 }, (_, k) => person(200 + (k % 50), 200 + Math.floor(k / 50))), eye = { x: 0, z: 0 };
    b.update(eye, flat, all, [], []);
    expect(b.count).toBe(0);
    Object.assign(all[1234], { x: 3, z: 3 });
    let frames = 0;
    while (!b.count && frames < 60) b.update(eye, flat, all, [], []), frames++;
    expect(b.count).toBe(1);
    expect(frames).toBeLessThanOrEqual(33);
    b.update(eye, flat, all, [], []);
    expect(b.count).toBe(1);
    b.update({ x: 220, z: 220 }, flat, all, [], []);
    expect(b.count).toBe(1999);
  });
  it('takes the signs and the pots before the shops, not the cycles, and asks for them again only when the eye has moved on', () => {
    const list = [{ kind: THING.poster, x: 3, z: 3 }, { kind: THING.mama, x: 5, z: 3 }, { kind: THING.tall, x: 60, z: 3 }];
    let asked = 0;
    const things = {
      off: new Uint8Array(3), kind: Uint8Array.from(list, (t) => t.kind), x: Float32Array.from(list, (t) => t.x), z: Float32Array.from(list, (t) => t.z),
      at: (_: number, what: number) => (what === AT.scale ? 1 : 0),
      near: (x0: number, z0: number, x1: number, z1: number, out: number[]) => void (asked++, list.forEach((t, s) => t.x >= x0 && t.x <= x1 && t.z >= z0 && t.z <= z1 && out.push(s))),
    };
    const b = new Bystanders();
    for (let k = 0; k < 10; k++) b.update({ x: 0.1 * k, z: 0 }, flat, [], [], [], things);
    expect(asked).toBe(1);
    expect(b.count).toBe(1);
    expect(about(b, 3, 5)).toHaveLength(1);
    expect(about(b, 3, 5)[0].high).toBeCloseTo(1.2, 1);
    b.update({ x: 40, z: 0 }, flat, [], [], [], things);
    expect([asked, b.count]).toEqual([2, 1]);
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
