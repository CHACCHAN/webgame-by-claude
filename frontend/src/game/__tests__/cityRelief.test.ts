import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, type NearTile } from '../city/build';
import { KIND, PER, RUN, SHEET, TILE, decodeSheet } from '../city/format';
import { groundUnit } from '../city/homes';
import { Dice, Wires } from '../city/mesh';
import { Plane } from '../city/shops';
import { drops } from '../city/relief/drops';
import { HAS } from '../city/fronts';
import type { Face, Look } from '../city/houses';
import { lane, overhead, type Lane } from '../city/relief/lane';
import { lines, tangle } from '../city/relief/lines';
import { CORNER, PIECE, unpackShapes } from '../city/relief/files';
import { NONE, PART, PARTS, PUT, Relief, SCALE, STAIN, STAIN_ROWS, type Part } from '../city/relief/parts';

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

  it('shows the outside of everything: the triangles go round as their normals say', () => {
    const { table, runs } = shapes, at = (o: number) => [(table[o] & 65535) - 32768, (table[o] >>> 16) - 32768, (table[o + 1] & 65535) - 32768];
    const normal = (v: number) => {
      const x = (v & 65535) / 32767.5 - 1, y = (v >>> 16) / 32767.5 - 1, z = 1 - Math.abs(x) - Math.abs(y), k = Math.max(-z, 0);
      return [x - (x >= 0 ? k : -k), y - (y >= 0 ? k : -k), z];
    };
    for (const [i, name] of PARTS.entries()) {
      let wrong = 0;
      for (const [first, n] of [0, 2, 4].map((k) => runs[i].slice(k, k + 2))) for (let q = first * PIECE; q < (first + n) * PIECE; q++) {
        const o = q * 3 * CORNER, [a, b, c] = [0, 1, 2].map((k) => at(o + k * CORNER)), m = [0, 1, 2].map((k) => normal(table[o + k * CORNER + 2])), e = b.map((v, k) => v - a[k]), g = c.map((v, k) => v - a[k]);
        const face = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
        if (face.reduce((s, v, k) => s + v * (m[0][k] + m[1][k] + m[2][k]), 0) < 0) wrong++;
      }
      expect(wrong, name).toBe(0);
    }
  });

  it("leads a unit's pipes up beside the windows, never across one", () => {
    const f = new Plane(10, 0, 0, 0, 0, 10), pane = (row: number, u0: number, u1: number, foot = 0.9) => ({ col: 0, row, u0, u1, y0: row * 3 + foot, y1: row * 3 + 2.1 }), up = pane(1, 4, 5.6);
    expect(groundUnit([up], up, f)).toEqual({ pipe: 5.77, at: 5.77 - 0.42 });
    // a window under it that reaches further to the right: on its left side then; a glass door there: the unit stands clear of it
    expect(groundUnit([pane(0, 5, 7), up], up, f)?.pipe).toBeCloseTo(3.83);
    expect(groundUnit([pane(0, 3.95, 5.6, 0.1), up], up, f)?.at).toBeCloseTo(5.77 + 0.42);
    expect(groundUnit([pane(0, 3, 7), up], up, f)).toBeNull();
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
      expect(q.part < PARTS.length || (q.part >= STAIN.drip && q.part < STAIN.drip + 4 * STAIN_ROWS && q.part !== NONE)).toBe(true);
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

  it('gives the walls that have neither shop nor flat on the ground their doors, and those stand on it', () => {
    const [x, z] = [320, 970], t = tileAt(x, z, true), r = t.relief!, ground = t.ground.attributes.position.array, X = Math.floor(x / TILE) * TILE, Z = Math.floor(z / TILE) * TILE;
    const doors = Array.from({ length: r.length / PUT }, (_, i) => read(r, i)).filter((q) => q.part === PART.shaft && Math.abs(q.sz - 1.3) < 1e-3);
    expect(doors.length).toBeGreaterThan(3);
    for (const q of doors) {
      let off = Infinity;
      for (let i = 0; i < t.points; i++) if (Math.hypot(ground[3 * i] + X - q.x, ground[3 * i + 2] + Z - q.z) < 3) off = Math.min(off, Math.abs(ground[3 * i + 1] - q.y + 0.09));
      if (off < Infinity) expect(off).toBeLessThan(0.5);
    }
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

  // (the lane of the small bars by the station's west side; the narrow streets behind the shops)
  for (const [x, z, least] of [[-945.7, 800.1, 60], [-441, 650, 60], [958.4, 309.5, 40]]) it(`fills the lanes round ${x}, ${z}, and leaves heads and doors alone`, () => {
    const t = tileAt(x, z, true), r = t.relief!, all = Array.from({ length: r.length / PUT }, (_, i) => read(r, i)), of = (...p: Part[]) => { const s = new Set(p.map((q) => PART[q])); return all.filter((q) => s.has(q.part)); };
    expect(of('loops', 'fan', 'bundle', 'tin', 'louvre', 'bottles', 'hose', 'broom', 'meter').length).toBeGreaterThan(least);
    const X = Math.floor(x / TILE) * TILE, Z = Math.floor(z / TILE) * TILE, ground = t.ground.attributes.position.array;
    const under = (q: { x: number; z: number }) => { let y = -Infinity; for (let i = 0; i < t.points; i++) if (Math.hypot(ground[3 * i] + X - q.x, ground[3 * i + 2] + Z - q.z) < 1.5) y = Math.max(y, ground[3 * i + 1]); return y; };
    // a kitchen's duct comes out of the wall over the heads (its bend reaches 0.75 m down)
    for (const q of of('elbow')) expect(q.y - 0.75 * q.sy - under(q)).toBeGreaterThan(2.2);
    // no window's sill or shutter case, and no other window's little roof, over a door's leaf
    const doors = of('door1', 'door2', 'door3');
    let over = 0;
    for (const q of of('sill', 'case')) for (const d of doors) {
      if (Math.abs(Math.sin(q.turn - d.turn)) > 0.02 || Math.cos(q.turn - d.turn) < 0) continue;
      const dx = q.x - d.x, dz = q.z - d.z, u = dx * Math.cos(d.turn) - dz * Math.sin(d.turn), o = dx * Math.sin(d.turn) + dz * Math.cos(d.turn);
      if (Math.abs(o) < 0.35 && q.y > d.y + 0.05 && q.y < d.y + 1.95 && Math.abs(u) < 0.4 + q.sx / 2 - 0.03) over++;
    }
    expect(over).toBe(0);
  });

  it("puts over a lane's shops what their kitchens need, past the signs, and on a house's side no more of a kind than it has", () => {
    // a front of 9 m, its sign band up to 3.4 m, a board of somebody upstairs in its middle; the same as a dwelling's side wall
    const f = new Plane(0, 0, 9, 0, 0, 9), look = { ground: 3.4, storey: 2.8, storeys: 2, life: 0.9, colour: '#c0b8a8' } as Look, board = [4, 5.2, 3.7, 6.2] as const;
    const wall = (shop: boolean, seed: number) => {
      const r = new Relief(), taken: Lane['taken'] = shop ? [[...board]] : [], notes: number[][] = [];
      const clear: Lane['clear'] = (u0, u1, y0 = 0, y1 = 7) => u0 > 0.06 && u1 < f.L - 0.06 && taken.every(([p, q, a, z]) => u1 < p || u0 > q || y1 < a || y0 > z);
      const own = { f, l: look, H: 7, age: 0.7, taken, clear, cap: '#ffffff', note: (_: string, __: number, u: number, y: number, w: number, h: number) => void notes.push([u - w / 2, u + w / 2, y, y + h]) };
      if (shop) overhead(r, { ...own, kitchen: true }, new Dice(seed));
      else lane(r, { ...own, kitchen: false, face: { has: HAS.home } as Face, lid: 3.4, doors: [], roomy: false, stands: [], floor: () => 0 }, new Dice(seed));
      const { relief } = r.finish();
      return { notes, all: Array.from({ length: relief.length / PUT }, (_, i) => read(relief, i)).filter((q) => q.part < 192).map((q) => ({ ...q, u: (q.x - f.x(0)) * f.rx + (q.z - f.z(0)) * f.rz })) };
    };
    let flues = 0, hung = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { all, notes } = wall(true, seed);
      hung += all.length, (flues += +all.some((q) => q.part === PART.elbow));
      expect(all.filter((q) => q.u > board[0] && q.u < board[1] && q.y > board[2] && q.y < board[3])).toHaveLength(0);
      for (const [a, b, c, d] of notes) expect(b < board[0] || a > board[1] || d < board[2] || c > board[3]).toBe(true);
      const side = wall(false, seed).all, of = (p: Part) => side.filter((q) => q.part === PART[p]).length;
      expect(of('gas')).toBeLessThanOrEqual(2), expect(of('meter')).toBeLessThanOrEqual(8), expect(side.length).toBeGreaterThan(8);
    }
    expect(flues).toBeGreaterThan(20), expect(hung / 40).toBeGreaterThan(12);
  });

  it('hangs more between the poles of a small street, and nothing across a house or a tree', () => {
    const run = { t: RUN.wires, p: 2, level: 0, pts: [0, 0, 2500, 0] }, poles = [[0, 0, 0], [25, 0, 0], [12, 0, 9]], box = { ring: [2, 3, 23, 3, 23, 5, 2, 5].map((v) => v * 100), base: 0, height: 90 };
    const count = (trees: { x: number; z: number }[], houses: (typeof box)[]) => { const w = new Wires(), r = new Relief(); lines(r, w, [run], poles, trees, houses, () => 0); return { w, r, n: w.pos.n }; };
    const free = count([], []), walled = count([], [box]);
    expect(walled.n).toBeGreaterThanOrEqual(5 * 36), expect(free.n).toBeGreaterThan(walled.n), expect(count([{ x: 6, z: 4.5 }, { x: 18.5, z: 4.5 }], []).n).toBe(walled.n);
    for (let i = 1; i < free.w.pos.n; i += 3) expect(free.w.pos.a[i]).toBeGreaterThan(4.5);
  });
  it('spans cables over a lane from wall to wall, past the signs and never through a house', () => {
    // two rows of houses 3 m apart, hooks every 2 m
    const row = (z: number, nz: number) => Array.from({ length: 12 }, (_, k) => [k * 2, 4 + (k % 3), z, 0, nz]).flat(), hung = (more: number[], houses: Parameters<typeof tangle>[3]) => { const w = new Wires(), r = new Relief(); tangle(r, w, [...row(0, 1), ...row(3, -1), ...more], houses); return w; };
    const ways = (w: Wires) => { const out: number[][] = []; for (let i = 0; i < w.pos.n / 3; i += 12) out.push([0, 10].flatMap((k) => [0, 1, 2].map((c) => w.pos.a[3 * (i + k) + c]))); return out; };
    const free = ways(hung([], []));
    expect(free.length).toBeGreaterThan(12), expect(free.some(([, , z0, , , z1]) => Math.abs(z0 - z1) > 2)).toBe(true);
    for (const [, y0, , , y1] of free) expect(Math.min(y0, y1)).toBeGreaterThan(3.9);
    // (a sign that stands out from the middle of the one row)
    for (const [x0, , z0, x1, , z1] of ways(hung([11, 0, 0.6, 0, 0], []))) { const t = Math.min(1, Math.max(0, ((11 - x0) * (x1 - x0) + (0.6 - z0) * (z1 - z0)) / ((x1 - x0) ** 2 + (z1 - z0) ** 2))); expect(Math.hypot(x0 + (x1 - x0) * t - 11, z0 + (z1 - z0) * t - 0.6)).toBeGreaterThan(0.49); }
    // (a house between them)
    expect(ways(hung([], [{ ring: [-2, 1, 30, 1, 30, 2, -2, 2].map((v) => v * 100), base: 0, height: 120 }])).every(([, , z0, , , z1]) => Math.abs(z0 - z1) < 0.1)).toBe(true);
  });
});
