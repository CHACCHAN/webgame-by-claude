import { describe, expect, it } from 'vitest';
import { KIND, type Border } from '../city/format';
import { straightened, unstepped } from '../city/kerbLines';

/** how far a point lies from the straight line through two others (cm) */
const off = (x: number, z: number, a: number[], b: number[]) => Math.abs((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);

describe('the streets\' edges without the stairs of the survey\'s raster (city/kerbLines.ts)', () => {
  // an edge that climbs half a metre every metre and a half
  const stairs = [0, 0];
  for (let k = 0; k < 12; k++) stairs.push(400 + k * 150, k * 50, 400 + k * 150 + 100, k * 50);
  stairs.push(2600, 600);
  it('makes a straight line of a stair and leaves its ends', () => {
    const p = unstepped(stairs);
    expect(p.length).toBeLessThan(stairs.length / 3);
    expect([p[0], p[1], p.at(-2), p.at(-1)]).toEqual([0, 0, 2600, 600]);
    for (let i = 2; i < p.length - 2; i += 2) expect(off(p[i], p[i + 1], [450, 0], [2100, 550])).toBeLessThan(20);
  });
  it('keeps corners, arcs and a single set-back', () => {
    const corner = [0, 0, 1000, 0, 1000, 1000, 2000, 1000, 2000, 2000], jog = [0, 0, 1000, 0, 1040, 60, 2000, 60, 3000, 60];
    const arc = Array.from({ length: 10 }, (_, k) => [Math.round(400 * Math.sin(k / 6)), Math.round(400 * Math.cos(k / 6))]).flat();
    for (const way of [corner, jog, arc]) expect(unstepped(way)).toBe(way);
  });
  it('goes straight on where the ground beside the street changes, and takes along what ends there', () => {
    // the same stair as two lots' fronts, the second drawn the other way round, and the line between the two lots
    const cut = 24, node = stairs.slice(cut, cut + 2), rest = stairs.slice(cut), back: number[] = [];
    for (let i = rest.length - 2; i >= 0; i -= 2) back.push(rest[i] + 1000, rest[i + 1] + 1000);
    const shift = (p: number[]) => p.map((v) => v + 1000), b = (left: number, right: number, pts: number[]): Border => ({ left, right, closed: false, pts });
    const out = straightened([b(KIND.road, KIND.lot, shift(stairs.slice(0, cut + 2))), b(KIND.tiled, KIND.road, back), b(KIND.lot, KIND.tiled, shift([...node, node[0], node[1] + 2000]))]);
    const meet = out[0].pts.slice(-2);
    expect(out[1].pts.slice(-2)).toEqual(meet);
    expect(out[2].pts.slice(0, 2)).toEqual(meet);
    expect(out[2].pts.slice(-2)).toEqual([node[0] + 1000, node[1] + 3000]);
    expect(off(meet[0], meet[1], [1450, 1000], [3100, 1550])).toBeLessThan(15);
    expect([out[0].pts.slice(0, 2), out[1].pts.slice(0, 2)]).toEqual([[1000, 1000], [3600, 1600]]);
    expect(out[0].pts.length + out[1].pts.length).toBeLessThan(stairs.length / 2);
  });
  it('does not lay one border over another', () => {
    const b = (left: number, right: number, pts: number[]): Border => ({ left, right, closed: false, pts });
    const alone = [b(KIND.road, KIND.lot, stairs)];
    expect(straightened(alone)[0].pts).not.toBe(stairs);
    // (a post of its own inside one of the steps: the straight line would run through it)
    const post = [b(KIND.lot, KIND.green, [1020, 185, 1030, 215]), ...alone], out = straightened(post), kept = out[1].pts === stairs;
    const p = unstepped(stairs);
    let through = false;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const s = (x: number, z: number) => (p[i + 2] - p[i]) * (z - p[i + 1]) - (p[i + 3] - p[i + 1]) * (x - p[i]);
      if (p[i] < 1020 && p[i + 2] > 1030 && s(1020, 185) * s(1030, 215) < 0) through = true;
    }
    expect(kept).toBe(through);
  });
});
