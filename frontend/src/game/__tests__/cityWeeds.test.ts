import { describe, expect, it } from 'vitest';
import { KIND, TILE } from '../city/format';
import type { Building } from '../city/format';
import { Solids } from '../city/mesh';
import { Plane } from '../city/shops';
import { atRoots, fringe, weeds, type WeedPlace } from '../city/weeds';

/** a street along z < 10 m, behind it a yard 1 m deep and a wall along the whole tile; the house behind it */
const house = { ring: [1000, 1100, 1000, 2000, 11800, 2000, 11800, 1100], build: 1 } as unknown as Building;
const place = (more: Partial<WeedPlace> = {}): WeedPlace => ({
  houses: [house], stops: [10, 11, 118, 11, 0, 6, 10, 20, 118, 20, 0, 6], posts: [], alive: 0.1, corner: [640, 1280], y: () => 3,
  kindAt: (x, z) => (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100 ? -1 : z < 1000 ? KIND.road : KIND.lot), ...more,
});
const grown = (more?: Partial<WeedPlace>) => {
  const out = new Solids(), n = weeds(place(more), out), at: number[][] = [];
  for (let i = 0; i < out.pos.n; i += 3) at.push([out.pos.a[i], out.pos.a[i + 1], out.pos.a[i + 2]]);
  return { n, at };
};

describe('the weeds at the foot of the walls', () => {
  it('grow in clumps where a street passes, low, and not into the wall', () => {
    const { n, at } = grown();
    expect(n).toBeGreaterThan(20), expect(n).toBeLessThan(180);
    for (const [, y, z] of at) expect(y).toBeGreaterThan(2.97), expect(y).toBeLessThan(3.6), expect(z).toBeLessThan(11.12), expect(z).toBeGreaterThan(10.3);
    expect(grown().at).toEqual(at);
    // (some of the wall is bare for metres)
    const xs = at.map((p) => p[0]).sort((a, b) => a - b);
    expect(Math.max(...xs.slice(1).map((x, i) => x - xs[i]))).toBeGreaterThan(3);
  });
  it('are few in a lively street, and none stands before a door or a shop', () => {
    expect(grown({ alive: 1 }).n).toBeLessThan(grown().n * 0.4);
    const f = new Plane(10, 11, 118, 11, 0, 108);
    expect(f.nz, 'the wall looks at the street').toBe(-1);
    expect(grown({ spots: { kept: [], shops: [{ f, u0: 0, u1: 108, cell: 0, shut: false, hall: false, door: 50, life: 1 }] } }).n).toBe(0);
    const door = 54, x = f.x(door), kept = grown({ alive: -1, spots: { kept: [{ f, u0: door - 0.6, u1: door + 0.6, o0: 0, o: 1.5 }], shops: [] } });
    expect(kept.n).toBeGreaterThan(20), expect(kept.at.some((p) => Math.abs(p[0] - x) < 0.6)).toBe(false);
  });
  it('grow round a pole, on the ground and not on the road', () => {
    const posts = Array.from({ length: 25 }, (_, i) => [4 + 4 * i, 10.5, 0.17, 8]).flat();
    expect(grown({ stops: [], posts }).n).toBeGreaterThan(3);
    expect(grown({ stops: [], posts, kindAt: () => KIND.ballast }).n).toBe(0);
  });
  it('grow at what stands on the ground there, not under a bridge\'s parapet or a lamp that stands up on it', () => {
    expect(grown({ stops: [10, 11, 118, 11, 8.6, 9.8] }).n).toBe(0), expect(grown({ stops: [10, 11, 118, 11, -4, 0.5] }).n).toBe(0);
    const posts = Array.from({ length: 25 }, (_, i) => [4 + 4 * i, 10.5, 0.17, 8]).flat(), feet = (y: number) => posts.filter((_, i) => i % 4 === 0).map(() => y);
    expect(grown({ stops: [], posts, feet: feet(3) }).n).toBe(grown({ stops: [], posts }).n), expect(grown({ stops: [], posts, feet: feet(9) }).n).toBe(0);
  });
});

describe('the grass along a park\'s way', () => {
  const tile = { ways: [{ kind: KIND.earth, wide: 200, pts: [2000, 6400, 9000, 6400] }] }, out = new Solids();
  const n = fringe({ tile, kindAt: (x, z) => (Math.abs(z - 6400) < 100 && x > 2000 && x < 9000 ? KIND.earth : KIND.green), y: () => 7, corner: [640, 1280] }, out);
  it('hangs over its edges in clumps and leaves its middle free', () => {
    const at = Array.from({ length: out.pos.n / 3 }, (_, i) => [out.pos.a[3 * i], out.pos.a[3 * i + 1], out.pos.a[3 * i + 2]]);
    expect(n).toBeGreaterThan(400), expect(n).toBeLessThan(1500);
    expect(at.filter(([, , z]) => Math.abs(z - 64) < 0.95).length).toBeGreaterThan(20);
    for (const [x, y, z] of at) expect(Math.abs(z - 64)).toBeGreaterThan(0.7), expect(Math.abs(z - 64)).toBeLessThan(1.5), expect(y).toBeLessThan(7.2), expect(x).toBeGreaterThan(19.8), expect(x).toBeLessThan(90.2);
  });
});

describe('the long grass round a park\'s trees', () => {
  const tree = (x: number, z: number) => ({ species: 3, x, z, scale: 1, girth: 1.2 }), kindAt = (x: number) => (x < 6000 ? KIND.green : KIND.pavement);
  const grow = (trees: ReturnType<typeof tree>[]) => { const out = new Solids(), n = atRoots({ kindAt, y: () => 7, corner: [640, 1280] }, trees, out); return { n, at: Array.from({ length: out.pos.n / 3 }, (_, i) => [out.pos.a[3 * i], out.pos.a[3 * i + 1], out.pos.a[3 * i + 2]]) }; };
  it('stands against the roots, low, and not at a tree in the pavement', () => {
    const { n, at } = grow([tree(30, 40), tree(80, 40)]);
    expect(n).toBeGreaterThan(20), expect(n).toBeLessThan(100);
    for (const [x, y, z] of at) expect(Math.hypot(x - 30, z - 40)).toBeLessThan(0.95), expect(y).toBeLessThan(7.35);
  });
  it('has an end: a wood full of trees gets no more of it than a tile may cost', () => {
    expect(grow(Array.from({ length: 300 }, (_, i) => tree(3 + (i % 25) * 2, 4 + Math.floor(i / 25) * 8))).n).toBeLessThan(4300);
  });
});
