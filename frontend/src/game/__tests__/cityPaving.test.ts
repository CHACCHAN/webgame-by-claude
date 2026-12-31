import { describe, expect, it } from 'vitest';
import { KIND, LEVEL, emptyTile, type Border } from '../city/format';
import type { Mesh2 } from '../city/ground';
import { Layer, MARK, covers, cutWidth, digs, kerbs, paintRoad } from '../city/paving';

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
    // (a row on each side: the corners of a cover's piece, a metre square with the ring of newer asphalt round it, lie within 71 cm of its row)
    for (const side of [1, -1]) {
      const row = big.filter((p) => p.left * side > 0).map((p) => p.left);
      if (row.length) expect(Math.max(...row) - Math.min(...row)).toBeLessThan(142);
    }
  });
});

describe('at the edge of a tile', () => {
  const up = (): [number, number, number] => [0, 1, 0], SIDE = 12800;
  const m: Mesh2 = { x: Float64Array.of(0, SIDE, SIDE, 0), z: Float64Array.of(0, 0, SIDE, SIDE), y: new Float64Array(4), tri: Uint32Array.of(0, 1, 2, 0, 2, 3), kind: Uint8Array.of(KIND.road, KIND.road), raise: () => 0, own: new Uint8Array(4) };
  it('keeps the attribution to a deck through byte packing without changing a single atlas cell', () => {
    for (const level of [LEVEL.ground, LEVEL.deck, LEVEL.under]) {
      for (let g = 0; g < 32; g++) {
        const layer = new Layer(m, up);
        paintRoad(layer, { lines: [], bars: [], glyphs: [{ x: 3200, z: 4200, a: 0, g, level }] }, level);
        const shades = new Set(pieces(layer).map(p => Math.round(255 * p.shade) / 255));
        expect(shades.size).toBe(1);
        const [shade] = shades;
        expect(shade >= .5).toBe(level === LEVEL.deck);
        expect(Math.round((shade * 2 % 1) * 32)).toBe(g);
      }
    }
  });
  /** what lies at a place (cm), of one mark */
  const covered = (l: Layer, mark: number, x: number, z: number) => {
    for (let i = 0; i < l.index.length; i += 3) {
      const [a, b, c] = [l.index[i], l.index[i + 1], l.index[i + 2]], X = (k: number) => l.pos[3 * k] * 100, Z = (k: number) => l.pos[3 * k + 2] * 100;
      if (l.area[4 * a + 1] !== mark) continue;
      const side = (p: number, q: number) => (X(q) - X(p)) * (z - Z(p)) - (Z(q) - Z(p)) * (x - X(p)), u = side(a, b), v = side(b, c), w = side(c, a);
      if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return true;
    }
    return false;
  };
  /** a way across the tile that leaves it at both ends, at this slant to the edge (rad) */
  const across = (slant: number) => {
    const t = Math.tan(slant), z0 = 6400 - 6400 * t;
    return { pts: [0, z0, SIDE, SIDE - z0], sin: Math.sin(slant), cos: Math.cos(slant), z0, t };
  };

  it.each([0, 0.4, 0.78, -0.6])('gutters and lines that go on in the next tile leave no corner open (slant %f)', (slant) => {
    const w = across(slant), l = new Layer(m, up);
    kerbs(l, [{ left: KIND.pavement, right: KIND.road, closed: false, pts: w.pts }], 3);
    const paint = { ...emptyTile(KIND.road), lines: [{ level: 0, colour: 0, width: 20, on: 0, off: 0, phase: 0, pts: w.pts }] } as unknown as Parameters<typeof paintRoad>[1];
    paintRoad(l, paint);
    // (1 cm inside either edge, all over the gutter's 45 cm on the right of the way and the line's 20)
    for (const x of [1, SIDE - 1]) for (let d = 2; d < 44; d += 3) {
      const z = w.z0 + x * w.t + d / w.cos;
      expect(covered(l, MARK.gutter, x, z), `gutter ${x} ${d}`).toBe(true);
      if (d < 10) expect(covered(l, MARK.white, x, z), `line ${x} ${d}`).toBe(true);
    }
  });

  it('nothing dug up and no cover is cut in two by it', () => {
    let cuts = 0;
    for (const slant of [0.3, 0.7, -0.5]) for (let seed = 1; seed <= 10; seed++) {
      const w = across(slant), l = new Layer(m, up), borders: Border[] = [{ left: KIND.road, right: KIND.pavement, closed: false, pts: w.pts }];
      digs(l, borders, seed), covers(l, { ...emptyTile(KIND.road), borders }, seed);
      l.area.forEach((mark, i) => {
        if (i % 4 !== 1 || (mark !== MARK.patch && mark !== MARK.cover)) return;
        const k = (i - 1) / 4, x = l.pos[3 * k] * 100, z = l.pos[3 * k + 2] * 100;
        cuts++;
        expect(Math.min(x, z, SIDE - x, SIDE - z)).toBeGreaterThan(1);
      });
    }
    expect(cuts).toBeGreaterThan(200);
  });
});
