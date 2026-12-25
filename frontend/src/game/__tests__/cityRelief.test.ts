import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, type NearTile } from '../city/build';
import { KIND, PER, SHEET, TILE, decodeSheet } from '../city/format';
import { Wires } from '../city/mesh';
import { Plane } from '../city/shops';
import { drops } from '../city/relief/drops';
import { CORNER, PIECE, unpackShapes } from '../city/relief/files';
import { NONE, PART, PARTS, PUT, Relief, SCALE, STAIN, type Part } from '../city/relief/parts';

const PUBLIC = `${process.cwd()}/public`, PACK = `${PUBLIC}/city/shinjuku`;
const tileAt = (x: number, z: number, relieved: boolean): NearTile => {
  const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), k = Math.floor((z - j * SHEET) / TILE) * PER + Math.floor((x - i * SHEET) / TILE);
  return buildNear(decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`))), k, () => 0.5, undefined, undefined, true, true, relieved)!;
};
/** what a record says: which part, where, how big, which way */
const read = (r: Uint32Array, i: number) => {
  const o = i * PUT, f = new Float32Array(r.buffer, r.byteOffset, r.length);
  return { part: r[o + 3] & 255, x: f[o], y: f[o + 1], z: f[o + 2], turn: ((r[o + 3] >>> 16) * 2 * Math.PI) / 65536, sx: (r[o + 4] & 65535) / SCALE, sy: (r[o + 4] >>> 16) / SCALE, sz: (r[o + 5] & 65535) / SCALE, dirt: (r[o + 6] >>> 24) / 255 };
};
const file = readFileSync(`${PUBLIC}/models/city/relief.bin`), shapes = unpackShapes(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);

describe("the houses' parts", () => {
  it('has a shape for every part, plainer from level to level, in whole pieces', () => {
    expect(shapes.runs).toHaveLength(PARTS.length);
    expect(shapes.table).toHaveLength(shapes.pieces * PIECE * 3 * CORNER);
    for (const [i, name] of PARTS.entries()) {
      const [near, middle, far] = shapes.size[i];
      expect(near, name).toBeGreaterThan(1), expect(near, name).toBeLessThanOrEqual(600);
      expect(middle, name).toBeLessThanOrEqual(near), expect(far, name).toBeLessThanOrEqual(Math.max(middle, 1));
      expect(shapes.hull[i][3], name).toBeGreaterThan(0.03);
    }
    // (twelve bits of a pick are a piece's number)
    expect(shapes.pieces).toBeLessThan(4096);
  });

  it('writes down where a part stands as it was told', () => {
    const f = new Plane(4, 2, 0, 2, 10, 4), r = new Relief(1000, -2000);
    r.on(f, 'ac', 1, 0.5, 0.1, { sx: 1.25, dirt: 0.5 }), r.stain(f, STAIN.drip, 2, 1, 0.7, 2, 0.4), r.put(PART.tank, 1, 20, 1, 0);
    const { relief, afar } = r.finish(), [tank, ac, stain] = [0, 1, 2].map((i) => read(relief, i));
    expect(afar).toBe(1), expect(tank.part).toBe(PART.tank);
    expect(ac.part).toBe(PART.ac), expect(ac.sx).toBeCloseTo(1.25, 3), expect(ac.dirt).toBeCloseTo(0.5, 2), expect(ac.y).toBeCloseTo(10.5, 4);
    expect([ac.x, ac.z]).toEqual([Math.fround(1000 + f.x(1, 0.1)), Math.fround(-2000 + f.z(1, 0.1))]);
    // it faces the way the wall does
    expect(Math.sin(ac.turn)).toBeCloseTo(f.nx, 3), expect(Math.cos(ac.turn)).toBeCloseTo(f.nz, 3);
    expect(stain).toMatchObject({ part: STAIN.drip }), expect(stain.sy).toBeCloseTo(2, 3);
  });

  // (blocks of flats; small houses; offices and shops)
  for (const [x, z] of [[-2380, -850], [1725, -193], [320, 970]]) it(`stands at the houses round ${x}, ${z}, and what one runs into is the same without it`, () => {
    const plain = tileAt(x, z, false), t = tileAt(x, z, true), r = t.relief!;
    expect(plain.relief).toBeUndefined();
    expect(t.stops).toEqual(plain.stops), expect(t.loose).toEqual(plain.loose), expect(t.posts).toEqual(plain.posts);
    expect(r.length / PUT).toBeGreaterThan(1500), expect(r.length / PUT).toBeLessThan(40000);
    const X = Math.floor(x / TILE) * TILE, Z = Math.floor(z / TILE) * TILE, rails = new Set<number>((['rail', 'halfrail', 'glassrail', 'slatrail', 'ornate'] as Part[]).map((p) => PART[p]));
    const ground = t.ground.attributes.position.array;
    let low = Infinity;
    for (let i = 0; i < t.points; i++) low = Math.min(low, ground[3 * i + 1]);
    let over = 0, all = 0;
    for (let i = 0; i < r.length / PUT; i++) {
      const q = read(r, i);
      expect(q.part < PARTS.length || (q.part >= STAIN.drip && q.part <= STAIN.under && q.part !== NONE)).toBe(true);
      expect(Math.hypot(q.x - X - TILE / 2, q.z - Z - TILE / 2)).toBeLessThan(160), expect(q.y).toBeGreaterThan(low - 1.5);
      if (!rails.has(q.part)) continue;
      const u = q.x - X, v = q.z - Z;
      if (u < 0 || v < 0 || u >= TILE || v >= TILE) continue;
      all++;
      if ((t.kinds[Math.floor(v * 2) * 2 * TILE + Math.floor(u * 2)] & 127) === KIND.road && q.y < low + 4) over++;
    }
    // (no balcony over a carriageway where a van would touch it; the survey has houses whose walls stand on a road's edge)
    if (all) expect(over / all).toBeLessThan(0.03);
  });

  it('leads a wire from the pole to the wall that sees it, and through no house', () => {
    const box = (x0: number, z0: number, x1: number, z1: number) => ({ ring: [x0, z0, x1, z0, x1, z1, x0, z1].map((v) => v * 100), base: 0, height: 80 });
    const hook = [0.5, 5.2, 0, 0, 1, 7.5, 0, 2.1, 3.9], house = box(0, -8, 8, 0), pole = [4, 0, 9], count = (between: ReturnType<typeof box>[]) => {
      const r = new Relief(), w = new Wires();
      drops(r, w, hook, [pole], [house, ...between]);
      return [r.n, w.pos.n];
    };
    const [hooks, points] = count([]);
    // (the hook, two lengths of tube, the box they end in)
    expect(hooks).toBeGreaterThanOrEqual(3), expect(points).toBeGreaterThan(30);
    expect(count([box(-4, 3, 12, 6)])).toEqual([0, 0]);
    const w = new Wires();
    drops(new Relief(), w, hook, [pole], [house]);
    for (let i = 1; i < w.pos.n; i += 3) expect(w.pos.a[i]).toBeGreaterThan(4.5);
  });
});
