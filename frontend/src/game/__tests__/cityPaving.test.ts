import { describe, expect, it } from 'vitest';
import { KIND, emptyTile, type Border } from '../city/format';
import type { Mesh2 } from '../city/ground';
import { Layer, MARK, covers, cutWidth, digs } from '../city/paving';

/** a level street 8 m wide with a pavement on either side, running a third of a right angle off the map's east */
const A = Math.PI / 6, tx = Math.cos(A), tz = Math.sin(A), HALF = 400;
/** cm along the street's middle and to its left (up the map when it runs east) → the map */
const at = (s: number, left: number): [number, number] => [2000 + s * tx + left * tz, 1000 + s * tz - left * tx];
function street(): { m: Mesh2; borders: Border[] } {
  const x: number[] = [], z: number[] = [], tri: number[] = [], kind: number[] = [];
  const quad = (l0: number, l1: number, k: number) => {
    const o = x.length;
    for (const [s, l] of [[0, l0], [9000, l0], [9000, l1], [0, l1]]) x.push(at(s, l)[0]), z.push(at(s, l)[1]);
    tri.push(o, o + 1, o + 2, o, o + 2, o + 3), kind.push(k, k);
  };
  quad(-HALF, HALF, KIND.road), quad(HALF, HALF + 300, KIND.pavement), quad(-HALF - 300, -HALF, KIND.pavement);
  const m = { x: Float64Array.from(x), z: Float64Array.from(z), y: new Float64Array(x.length), tri: Uint32Array.from(tri), kind: Uint8Array.from(kind), raise: () => 0, own: new Uint8Array(x.length) };
  return {
    m,
    borders: [
      { left: KIND.pavement, right: KIND.road, closed: false, pts: [...at(0, HALF), ...at(4500, HALF), ...at(9000, HALF)] },
      { left: KIND.road, right: KIND.pavement, closed: false, pts: [...at(0, -HALF), ...at(9000, -HALF)] },
    ],
  };
}
const pieces = (l: Layer) => l.area.filter((_, i) => i % 4 === 0).map((ground, i) => {
  const x = l.pos[3 * i] * 100, z = l.pos[3 * i + 2] * 100;
  return { ground, mark: l.area[4 * i + 1], shade: l.area[4 * i + 2], u: l.at[2 * i], left: (x - 2000) * tz - (z - 1000) * tx };
});

describe('where the road has been dug up', () => {
  const { m, borders } = street(), up = (): [number, number, number] => [0, 1, 0];
  it('is closed along or square to the street, inside its kerbs, and as wide as it says', () => {
    let along = 0, across = 0;
    const tones = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const l = new Layer(m, up);
      digs(l, borders, seed);
      const cuts = pieces(l).filter((p) => p.mark === MARK.patch);
      expect(cuts.length).toBeGreaterThan(8);
      for (const p of cuts) {
        const id = Math.round(p.shade * 255), half = cutWidth(id & 15) / 200;
        tones.add(id >> 4);
        expect(p.ground).toBe(KIND.road);
        expect(Math.abs(p.u)).toBeLessThanOrEqual(half + 1e-3);
        expect(Math.abs(p.left)).toBeLessThanOrEqual(HALF + 0.1);
      }
      // (u runs across the cut: over the street for a trench, along it for a branch to a house)
      for (let i = 0; i < l.index.length; i += 3) {
        const [a, b, c] = [l.index[i], l.index[i + 1], l.index[i + 2]];
        if (l.area[4 * a + 1] !== MARK.patch) continue;
        const X = (k: number) => l.pos[3 * k], Z = (k: number) => l.pos[3 * k + 2], U = (k: number) => l.at[2 * k];
        const D = (X(b) - X(a)) * (Z(c) - Z(a)) - (Z(b) - Z(a)) * (X(c) - X(a));
        if (Math.abs(D) < 0.02) continue;
        const gx = ((U(b) - U(a)) * (Z(c) - Z(a)) - (U(c) - U(a)) * (Z(b) - Z(a))) / D, gz = ((U(c) - U(a)) * (X(b) - X(a)) - (U(b) - U(a)) * (X(c) - X(a))) / D;
        const way = Math.abs(gx * tx + gz * tz);
        if (way < 0.02) along++;
        else expect(way).toBeGreaterThan(0.98), across++;
      }
    }
    expect(along).toBeGreaterThan(40);
    expect(across).toBeGreaterThan(5);
    expect(tones.size).toBeGreaterThan(8);
  });
  it('comes out the same for everyone', () => {
    const once = () => { const l = new Layer(m, up); return digs(l, borders, 77), covers(l, { ...emptyTile(KIND.road), borders }, 77), l.pos; };
    expect(once()).toEqual(once());
  });
  it('has the sewer\'s covers in a row on the road', () => {
    const l = new Layer(m, up);
    covers(l, { ...emptyTile(KIND.road), borders }, 5);
    const big = pieces(l).filter((p) => p.mark === MARK.cover && p.ground === KIND.road && p.shade > 0.5);
    expect(big.length).toBeGreaterThan(8);
    // (a row on each side: every corner of a cover lies within 65 cm of its row)
    for (const side of [1, -1]) {
      const row = big.filter((p) => p.left * side > 0).map((p) => p.left);
      if (row.length) expect(Math.max(...row) - Math.min(...row)).toBeLessThan(130);
    }
  });
});
