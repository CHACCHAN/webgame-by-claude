// The neighbours' notice boards at the edges of greens (`city/notices.ts`): on the green's side, facing the street, clear of what stands there.
import { describe, expect, it } from 'vitest';
import { KIND, type Border } from '../city/format';
import { Walls } from '../city/houses';
import { Dice, Solids, Wires } from '../city/mesh';
import { addNotices } from '../city/notices';
import { squareUv } from '../city/signs';
import type { StreetOut } from '../city/street';

const edge = (left: number, right: number, long: number): Border => ({ left, right, closed: false, pts: [0, 0, 100 * long, 0] });
const build = (b: Border, posts: number[] = []) => {
  const o: StreetOut = { tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [], plates: [] }, lamps: [], posts };
  // (one in two or three greens has a board: the first dice that say so)
  let seed = 0;
  while (!new Dice(seed).chance(0.45)) seed++;
  addNotices(o, [b], () => 5, () => new Dice(seed));
  const { position, normal, wall } = o.faces.buffers().attributes as Record<string, { array: ArrayLike<number> }>, [u, v] = squareUv('head'), at: number[][] = [];
  for (let q = 0; q < wall.array.length / 4; q++) if (Math.abs(wall.array[4 * q] - u) < 1e-5 && Math.abs(wall.array[4 * q + 1] - v) < 1e-5) at.push([0, 1, 2].map((k) => position.array[3 * q + k]).concat(Math.sign(normal.array[3 * q + 2])));
  return { at, posts: o.posts };
};

describe('notice boards', () => {
  it('stand on the green and look at the street', () => {
    // (a → b runs along +x: its left is −z)
    for (const [b, side] of [[edge(KIND.green, KIND.pavement, 20), -1], [edge(KIND.road, KIND.green, 20), 1]] as const) {
      const { at, posts } = build(b);
      expect(at.length).toBe(1);
      const [x, y, z, faces] = at[0];
      expect(x).toBeGreaterThan(3), expect(x).toBeLessThan(17);
      expect(y).toBeGreaterThan(6.5), expect(y).toBeLessThan(7.5);
      expect(z * side).toBeGreaterThan(0.2), expect(z * side).toBeLessThan(0.6);
      expect(faces).toBe(-side);
      expect(posts.length).toBe(8);
    }
  });
  it('do not stand where a tree does, on a short edge, or away from a street', () => {
    const { at } = build(edge(KIND.green, KIND.pavement, 20)), posts = [at[0][0] + 0.4, -0.5, 0.2, 2.5];
    expect(build(edge(KIND.green, KIND.pavement, 20), posts).at.length).toBe(0);
    expect(build(edge(KIND.green, KIND.pavement, 4)).at.length).toBe(0);
    expect(build(edge(KIND.green, KIND.lot, 20)).at.length).toBe(0);
  });
});
