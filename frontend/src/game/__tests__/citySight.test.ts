import { describe, expect, it } from 'vitest';
import { FLOOR, TILE } from '../city/format';
import { CitySight, imageAt, type SightTile } from '../city/sight';
import type { FloorCells } from '../city/floors';

const at = (x: number, y: number, z: number) => ({ x, y, z });
/** a tile with walls: x0, z0, x1, z1, y0, y1 each, in metres of the world */
const tile = (i: number, j: number, walls: number[][] = [], floors: FloorCells[] = []): SightTile => ({
  x: i * TILE, z: j * TILE, data: { stops: Float32Array.from(walls.flatMap(([x0, z0, x1, z1, y0, y1]) => [x0 - i * TILE, z0 - j * TILE, x1 - i * TILE, z1 - j * TILE, y0, y1])), floors },
});

describe('what the town hides', () => {
  it('sees a lamp over a wall and past its end, not through it', () => {
    const s = new CitySight();
    s.add(tile(0, 0, [[20, 10, 20, 50, 0, 9]]));
    expect(s.clear(at(5, 0, 30), at(40, 8, 30))).toBe(0);
    expect(s.clear(at(5, 0, 30), at(15, 8, 30))).toBe(1);
    expect(s.clear(at(5, 0, 5), at(40, 8, 5))).toBe(1);
    // 15 of 35 m on the way the line is 9 m high from y 0 to 21: it passes the wall's top, a little lower it sinks behind it
    expect(s.clear(at(5, 0, 30), at(40, 23, 30))).toBe(1);
    expect(s.clear(at(5, 0, 30), at(40, 21, 30))).toBeCloseTo(0.5, 5);
    expect(s.clear(at(5, 0, 30), at(40, 19, 30))).toBe(0);
    // a wall of a storey higher up hides nothing under it
    s.add(tile(0, 0, [[20, 10, 20, 50, 5, 9]]));
    expect(s.clear(at(5, 0, 30), at(40, 8, 30))).toBe(1);
  });

  it('looks across tiles, west and north of the middle of the town as well, and forgets those that went', () => {
    const s = new CitySight(), far = tile(-1, -1, [[-60, -40, -20, -40, 10, 30]]);
    s.add(tile(0, 0)), s.add(tile(-1, 0)), s.add(tile(0, -1)), s.add(far);
    expect(s.clear(at(-30, 12, 60), at(-45, 18, -110))).toBe(0);
    expect(s.clear(at(-10, 12, 60), at(-10, 18, -110))).toBe(1);
    s.remove(far);
    expect(s.clear(at(-30, 12, 60), at(-45, 18, -110))).toBe(1);
    // a lamp that hangs on the wall itself is no lamp behind it
    s.add(tile(0, 0, [[20, 10, 20, 50, 0, 9]]));
    expect(s.clear(at(5, 0, 30), at(20.2, 5, 30))).toBe(1);
  });

  it('agrees with every wall looked at one by one', () => {
    let seed = 7;
    const r = (a: number, b: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0), a + ((seed >>> 8) / 2 ** 24) * (b - a));
    const walls = Array.from({ length: 160 }, () => {
      const x = r(0, 2 * TILE), z = r(0, TILE), a = r(0, 6.28), l = r(1, 14);
      return [x, z, Math.min(Math.max(x + Math.cos(a) * l, x < TILE ? 0 : TILE), x < TILE ? TILE : 2 * TILE), Math.min(Math.max(z + Math.sin(a) * l, 0), TILE), 0, 40];
    });
    const s = new CitySight();
    for (const i of [0, 1]) s.add(tile(i, 0, walls.filter((w) => Math.floor(w[0] / TILE) === i)));
    let hidden = 0;
    for (let n = 0; n < 400; n++) {
      const a = at(r(2, 254), 1, r(2, 126)), b = at(r(2, 254), 7, r(2, 126)), dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, 6, dz);
      const met = walls.some(([x0, z0, x1, z1]) => {
        const ex = x1 - x0, ez = z1 - z0, den = dx * ez - dz * ex, u = ((x0 - a.x) * ez - (z0 - a.z) * ex) / den, v = ((x0 - a.x) * dz - (z0 - a.z) * dx) / den;
        return u > 0 && u < 1 - 0.4 / far && v >= 0 && v <= 1;
      });
      if (met) hidden++;
      expect(s.clear(a, b)).toBe(met ? 0 : 1);
    }
    expect(hidden).toBeGreaterThan(100);
    expect(hidden).toBeLessThan(350);
  });

  it('has a bridge hide what is over and behind it, and nothing for whoever stands on it', () => {
    // a deck 10 m wide across the street at z 40 … 50, its road 6 m over the street
    const deck: FloorCells = { t: FLOOR.viaduct, id: 1, i0: 0, j0: 80, w: 256, h: 20, y: new Float32Array(256 * 20).fill(6) };
    const s = new CitySight();
    s.add(tile(0, 0, [], [deck]));
    // a lamp on the bridge, from its foot and from far enough to see it over the edge
    expect(s.clear(at(60, 0, 36), at(60, 14, 48))).toBe(0);
    expect(s.clear(at(60, 0, 5), at(60, 14, 48))).toBe(1);
    // one behind it as high as its girders, one low under it, one before it; from the bridge one beside it
    expect(s.clear(at(60, 0, 5), at(60, 9, 65))).toBe(0);
    expect(s.clear(at(60, 0, 5), at(60, 4, 65))).toBe(1);
    expect(s.clear(at(60, 0, 5), at(60, 9, 35))).toBe(1);
    expect(s.clear(at(60, 6, 45), at(100, 14, 47))).toBe(1);
  });
});

it('has the image of a lamp where the way from the lamp and the way to the eye are equally steep', () => {
  const p = imageAt(at(0, 12, 0), at(30, 18, 40), 10)!;
  expect(p.x / 30).toBeCloseTo(0.2, 6);
  expect(p.z / 40).toBeCloseTo(0.2, 6);
  expect(p.y).toBeCloseTo(10.05, 6);
  // a lamp down the hill, an eye under the ground
  expect(imageAt(at(0, 12, 0), at(30, 9, 40), 10)).toBeNull();
  expect(imageAt(at(0, 9, 0), at(30, 18, 40), 10)).toBeNull();
});
