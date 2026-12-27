import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { KIND, USE } from '../format';
import { PANE, glaze } from '../glazing';
import type { Mesh2 } from '../ground';
import { Walls } from '../houses';
import { Dice, STUFF, Solids, paint } from '../mesh';
import { Layer } from '../paving';
import ROOMS from '../rooms.json';
import { Plane, apart, depthAt, hallOf, roomBehind, roomOf } from '../shops';
import { HALL, SHOP } from '../signs';
import { blocks, fineBlocks, joinSheets, levels, upsideDown } from './blocks';
import { SURFACE_SHEETS } from './files';
import { ALWAYS, DISPLAY, FRONT_NUMBERS, LEVEL, OUT, OVER, ROOM, ROOM_ROWS, STAFF, coatOf, crowdOf, lightOf, outOf, pieceIs, rowOf, setOf, strengthOf } from './fronts';
import { WORDS, unpackRooms } from './unpack';

/** what the card makes of a picture's blocks */
function unblocked(data: Uint8Array, w: number, h: number): Float64Array {
  const at = new DataView(data.buffer, data.byteOffset), out = new Float64Array(w * h * 3), of = (c: number) => [((c >> 11) * 255) / 31, (((c >> 5) & 63) * 255) / 63, ((c & 31) * 255) / 31];
  for (let y = 0, o = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, o += 8) {
    const c0 = at.getUint16(o, true), c1 = at.getUint16(o + 2, true), bits = at.getUint32(o + 4, true), a = of(c0), b = of(c1);
    for (let k = 0; k < 16; k++) {
      const t = c0 > c1 ? [0, 1, 1 / 3, 2 / 3][(bits >>> (2 * k)) & 3] : [0, 1, 0.5, 1][(bits >>> (2 * k)) & 3];
      for (let c = 0; c < 3; c++) out[((y + (k >> 2)) * w + x + (k & 3)) * 3 + c] = a[c] + (b[c] - a[c]) * t;
    }
  }
  return out;
}
/** likewise of the finer ones, how much is covered with it */
function unblockedFine(data: Uint8Array, w: number, h: number): Float64Array {
  const out = new Float64Array(w * h * 4), W = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
  for (let y = 0, o = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, o += 16) {
    const at = (from: number, n: number) => { let v = 0; for (let k = 0; k < n; k++) v |= ((data[o + ((from + k) >> 3)] >> ((from + k) & 7)) & 1) << k; return v; };
    expect(at(0, 7)).toBe(64);
    for (let k = 0; k < 16; k++) {
      const t = W[k ? at(64 + 4 * k, 4) : at(65, 3)];
      for (let c = 0; c < 4; c++) out[((y + (k >> 2)) * w + x + (k & 3)) * 4 + c] = ((64 - t) * (2 * at(7 + 14 * c, 7) + at(63, 1)) + t * (2 * at(14 + 14 * c, 7) + at(64, 1)) + 32) >> 6;
    }
  }
  return out;
}
const picture = (w: number, h: number, of: (x: number, y: number) => number[]) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...of(x, y), 255], (y * w + x) * 4);
  return px;
};
const wrong = (px: Uint8ClampedArray, data: Uint8Array, w: number, h: number) => {
  const got = unblocked(data, w, h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) sum += (got[i * 3 + c] - px[i * 4 + c]) ** 2;
  return Math.sqrt(sum / (w * h * 3));
};

describe('the pictures of the shops\' rooms, packed for the card', () => {
  it('come out as they went in: one colour, a slow change, print in two colours', () => {
    const flat = picture(16, 16, () => [180, 90, 33]), slow = picture(32, 32, (x, y) => [40 + 5 * x, 200 - 3 * y, 60 + 2 * x + 2 * y]), print = picture(32, 32, (x, y) => (((x * 7 + y * 13) >> 3) & 1 ? [230, 40, 50] : [250, 245, 230]));
    expect(wrong(flat, blocks(flat, 16, 16), 16, 16)).toBeLessThan(4);
    expect(wrong(slow, blocks(slow, 32, 32), 32, 32)).toBeLessThan(6);
    expect(wrong(print, blocks(print, 32, 32), 32, 32)).toBeLessThan(5);
  });
  it('likewise the finer ones, with what they cover', () => {
    const off = (px: Uint8ClampedArray, w: number, h: number) => { const got = unblockedFine(fineBlocks(px, w, h), w, h); return Math.sqrt(got.reduce((a, v, i) => a + (v - px[i]) ** 2, 0) / got.length); };
    expect(off(picture(16, 16, () => [180, 90, 33]), 16, 16)).toBeLessThan(1);
    expect(off(picture(32, 32, (x, y) => [40 + 5 * x, 200 - 3 * y, 60 + 2 * x + 2 * y]), 32, 32)).toBeLessThan(2.5);
    expect(off(picture(32, 32, (x, y) => (((x * 7 + y * 13) >> 3) & 1 ? [230, 40, 50] : [250, 245, 230])), 32, 32)).toBeLessThan(2);
    const cut = picture(32, 32, (x) => [90 + x, 60, 30]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) cut[(y * 32 + x) * 4 + 3] = x < 13 ? 0 : x < 15 ? 120 : 255;
    expect(off(cut, 32, 32)).toBeLessThan(2.5);
  });
  it('stand on their heads, each square of a sheet by itself, down to four pixels across', () => {
    const px = picture(8, 16, (x, y) => [x, y, 0]), up = upsideDown(px, 8, 16, 8);
    expect([up[1], up[7 * 32 + 1], up[8 * 32 + 1], up[15 * 32 + 1]]).toEqual([7, 0, 15, 8]);
    const sizes = levels(picture(32, 96, (_, y) => [Math.floor(y / 32) * 80, 0, 0]), 32, 96, 32);
    expect(sizes.map((l) => [l.width, l.height, l.data.length])).toEqual([[32, 32, 1536], [16, 16, 384], [8, 8, 96], [4, 4, 24]]);
    const last = unblocked(sizes[3].data, 4, 12);
    for (let k = 0; k < 3; k++) expect(Math.abs(last[k * 4 * 4 * 3] - k * 80)).toBeLessThan(5);
  });
  it('joins pages in file order with exactly the blocks of a single tall sheet at every level', () => {
    const pixels = picture(32, 128, (x, y) => [x * 7, y * 2, 50 + (x + y) % 147]);
    const page = (from: number, n: number) => levels(pixels.slice(from * 4096, (from + n) * 4096), 32, 32 * n, 32);
    const joined = joinSheets([page(0, 2), page(2, 1), page(3, 1)]);
    expect(joined).toEqual(page(0, 4));
    expect(() => joinSheets([page(0, 1), levels(pixels.slice(0, 1024), 16, 16)])).toThrow('different surface sizes');
  });
});

describe('who is in, and in what light', () => {
  it('staff always, the others as often as their number says, not the same from shop to shop', () => {
    const often = [0.2, 0.5, 0.8], n = 4000, count = [0, 0, 0], sets = new Set<number>();
    for (let s = 0; s < n; s++) {
      const who = crowdOf(s, 0, often);
      expect(who >> (STAFF - 1)).toBe(1), sets.add(who);
      for (let g = 0; g < 3; g++) count[g] += (who >> g) & 1;
    }
    count.forEach((c, g) => expect(Math.abs(c / n - often[g])).toBeLessThan(0.03));
    expect(sets.size).toBe(8);
  });
  it('from less than half as bright as in the picture to a third more, warm or cool', () => {
    const all = Array.from({ length: 2000 }, (_, s) => lightOf(s, SHOP.cafe)), mean = all.map((l) => (l[0] + l[1] + l[2]) / 3).sort((a, b) => a - b);
    expect(mean[0]).toBeLessThan(LEVEL[0] * 1.05), expect(mean[mean.length - 1]).toBeGreaterThan(LEVEL[1] * 0.95);
    expect(mean[1800] / mean[200]).toBeGreaterThan(1.6), expect(OVER).toBeLessThan(1);
    expect(Math.min(...all.map((l) => l[2] / l[0]))).toBeLessThan(0.82), expect(Math.max(...all.map((l) => l[2] / l[0]))).toBeGreaterThan(1.1);
    // (a convenience store never saves on its lamps)
    const store = Array.from({ length: 500 }, (_, s) => lightOf(s, SHOP.store)[1]);
    expect(Math.min(...store)).toBeGreaterThan(0.88), expect(Math.max(...store)).toBeLessThan(1.2);
  });
});

it('a café is a dark hole beside a convenience store by day, less so by night', () => {
  const [store, cafe] = [SHOP.store, SHOP.cafe];
  expect(strengthOf(cafe, true) / strengthOf(store, true)).toBeLessThan(0.4), expect(strengthOf(cafe, false) / strengthOf(store, false)).toBeGreaterThan(0.55);
  for (let c = 0; c < 24; c++) for (const day of [true, false]) expect(strengthOf(c, day)).toBeGreaterThan(0.1), expect(strengthOf(c, day)).toBeLessThan(1.5);
});

describe('what stands at a shop\'s window', () => {
  it('one of two sets, most of its pieces, and none before the door', () => {
    const n = 4000, there = [0, 0], sets = [0, 0];
    for (let s = 0; s < n; s++) {
      sets[setOf(s, 0)]++;
      for (let i = 0; i < DISPLAY.pieces; i++) {
        const off = (i - 2) * DISPLAY.wide;
        if (pieceIs(s, 0, i, 9, 1)) there[0]++;
        for (const door of [0.9, 1.8]) if (Math.abs(off) < door / 2 + DISPLAY.free) expect(pieceIs(s, 0, i, off, door)).toBe(false);
      }
    }
    expect(Math.abs(sets[0] / n - 0.5)).toBeLessThan(0.03), expect(Math.abs(there[0] / n / DISPLAY.pieces - DISPLAY.share)).toBeLessThan(0.02);
    // (the pieces and the card of the picture speak of the same width)
    expect(DISPLAY.pieces * DISPLAY.wide).toBeCloseTo(DISPLAY.card[0]), expect(DISPLAY.card[0]).toBeCloseTo(ROOM[0]);
  });
});

describe('the halls of the houses', () => {
  const over = (use: number, storeys: number, aside = 0) => new Set(Array.from({ length: 300 }, (_, s) => hallOf(use, storeys, s, aside)));
  it('gates only where thousands go to work, one hall a house, at least eight kinds in the town', () => {
    const all = new Set<number>();
    for (const use of [USE.office, USE.flats, USE.hotel]) for (const storeys of [2, 5, 8, 20]) for (const aside of [0, 1, -2]) for (const h of over(use, storeys, aside)) all.add(h);
    expect(all.size).toBeGreaterThanOrEqual(9);
    for (const storeys of [2, 5, 10]) expect(over(USE.office, storeys).has(SHOP.lobby)).toBe(false);
    expect(over(USE.office, 20).has(SHOP.lobby)).toBe(true), expect(over(USE.flats, 20).has(SHOP.lobby)).toBe(false);
    for (let s = 0; s < 300; s++) for (const aside of [1, -1, 2]) expect([SHOP.lobby, hallOf(USE.office, 20, s, 0)]).not.toContain(hallOf(USE.office, 20, s, aside));
  });
});

describe('a shop\'s door', () => {
  /** paving of slabs of three quarters of a metre, as high as `ground` says at their corners */
  const paving = (ground: (x: number, z: number) => number) => {
    const n = 13, at = (q: number) => [(q % n) * 75, Math.floor(q / n) * 75 - 100], all = Array.from({ length: n * n }, (_, q) => at(q)), tri: number[] = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; tri.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const mesh = { x: Float64Array.from(all, (p) => p[0]), z: Float64Array.from(all, (p) => p[1]), y: Float64Array.from(all, (p) => 100 * ground(p[0] / 100, p[1] / 100)), tri: Uint32Array.from(tri), kind: new Uint8Array(tri.length / 3).fill(KIND.pavement), raise: () => 0, own: new Uint8Array(n * n) } as Mesh2;
    /** how high the paving lies at a place (m): on its slab's half */
    const over = (x: number, z: number) => {
      const u = (x * 100) / 75, v = (z * 100 + 100) / 75, i = Math.floor(u), j = Math.floor(v), a = j * n + i, s = u - i, t = v - j, [p, q, r, w] = [a, a + 1, a + n, a + n + 1].map((k) => mesh.y[k] / 100);
      return s + t < 1 ? p + s * (q - p) + t * (r - p) : w + (1 - s) * (r - w) + (1 - t) * (q - w);
    };
    return { layer: new Layer(mesh, () => [0, 1, 0]), over };
  };
  const front = (ground: (u: number, o: number) => number, k: number, pane: number) => {
    const d = new Dice(k), f = new Plane(8, 0, 0, 0, 0, 8), low = new Solids(), solids = new Solids(), walls = new Walls(), { layer, over } = paving(ground);
    glaze(walls, solids, low, f, { u0: 1, u1: 7, y0: 0.1, head: 2.7, pane, base: 0.3, frame: paint('#808080', STUFF.metal), deep: 0.16, seed: k, room: 1, light: 1 }, d, () => 0, over, (P, lift) => layer.drape(P, lift));
    // (what of it lies before the wall by more than a frame's depth is the mat)
    const { position: { array: P } } = low.buffers().attributes, index = low.buffers().index, mat: number[][][] = [];
    for (let i = 0; i < index.length; i += 3) { const t = [0, 1, 2].map((q) => [0, 1, 2].map((v) => P[3 * index[i + q] + v])); if (t.every((v) => v[2] > 0.045 && v[2] < 2)) mat.push(t); }
    return { walls, layer, over, mat };
  };
  const flat = ([a, b, c]: number[][]) => ((c[0] - a[0]) * (b[2] - a[2]) - (b[0] - a[0]) * (c[2] - a[2])) / 2;
  it('has its mat on the very paving, however that runs and bends: 12 mm over it everywhere, closed at its edges', () => {
    let mats = 0;
    for (let k = 1; k < 60; k++) for (const bend of [0, 0.02, -0.04]) {
      const { mat, over, layer } = front((x, z) => 0.08 + bend * (x - 4) - 0.02 * z + 0.02 * Math.sin(7 * x) * Math.sin(5 * z), k, [PANE.doors, PANE.hall, PANE.open][k % 3]);
      expect(layer.pos).toHaveLength(0), expect(layer.index).toHaveLength(0), expect(layer.at).toHaveLength(0);
      if (!mat.length) continue;
      mats++;
      const top = mat.filter((t) => Math.abs(flat(t)) > 1e-5), area = top.reduce((s, t) => s + flat(t), 0);
      expect(area).toBeGreaterThan(0.6 * 0.8), expect(area).toBeLessThan(0.6 * 1.81);
      for (const t of top) {
        expect(flat(t)).toBeGreaterThan(0);
        const m = [0, 1, 2].map((v) => (t[0][v] + t[1][v] + t[2][v]) / 3);
        for (const p of [...t, m]) expect(p[1] - over(p[0], p[2])).toBeCloseTo(0.012, 4);
      }
      // (its edge: all round it, down into the paving)
      const side = mat.filter((t) => Math.abs(flat(t)) <= 1e-5), long = side.reduce((s, t) => s + Math.max(...[[0, 1], [1, 2], [2, 0]].map(([p, q]) => Math.hypot(t[p][0] - t[q][0], t[p][2] - t[q][2]))), 0) / 2, wide = area / 0.6;
      expect(long).toBeCloseTo(2 * (wide + 0.6), 1);
      for (const t of side) expect(Math.min(...t.map((p) => p[1] - over(p[0], p[2])))).toBeCloseTo(-0.008, 4);
    }
    expect(mats).toBeGreaterThan(90);
  });
  it('has none where it would hang over a kerb', () => {
    let none = 0;
    for (let k = 1; k < 40; k++) for (const kerb of [0.4, 1.2]) {
      const y = front((_, z) => (z > kerb ? -0.15 : 0.08), k, PANE.hall).mat.flat().map((p) => p[1]);
      if (y.length) expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.1);
      else none++;
    }
    expect(none).toBeGreaterThan(15);
  });
  it('tells the room behind it where it is', () => {
    const { walls } = front(() => 0.08, 7, PANE.doors);
    expect(walls.fronts).toHaveLength(FRONT_NUMBERS);
    expect(walls.fronts[5]).toBeCloseTo(6), expect(walls.fronts[6]).toBeCloseTo(2.6), expect(walls.fronts[8]).toBe(1);
  });
});

describe('the recess of a way in', () => {
  it('a way in stops before the walls that the pieces of its own house have inside the outline', () => {
    // (a block of 10 × 8 m; the pieces of its roof are two, and one of them has a wall across the corner that no other piece shares)
    const ring = [0, 800, 0, 0, 1000, 0, 1000, 800], f = new Plane(0, 8, 0, 0, 0, 8);
    expect(f.nx).toBeLessThan(0);
    const house = (roofs: number[][]) => ({ ring, roofs: roofs.map((r) => ({ ring: r, y: [80] })) }) as unknown as Parameters<typeof roomBehind>[0];
    expect(roomBehind(house([]), f, 6.1, 7.6)).toBeCloseTo(10);
    expect(roomBehind(house([ring]), f, 6.1, 7.6)).toBeCloseTo(10);
    expect(roomBehind(house([[0, 800, 0, 0, 1000, 0]]), f, 6.1, 7.6)).toBeCloseTo(0.5);
    expect(roomBehind(house([[0, 800, 0, 0, 1000, 0], [0, 800, 1000, 0, 1000, 800]]), f, 6.1, 7.6)).toBeCloseTo(10);
    // (a roof that ends half a metre behind the front: the front's own wall)
    expect(roomBehind(house([[50, 800, 50, 0, 1000, 0, 1000, 800]]), f, 6.1, 7.6)).toBeCloseTo(10);
  });

  it('ends before the house does at a sharp corner', () => {
    // (the wall from (0, 0) to (8, 0), the house behind it; at its left end the next wall runs back over it)
    const ring = [0, 0, 800, 0, 400, 300], f = new Plane(8, 0, 0, 0, 0, 8), inward = f.nz > 0 ? -1 : 1;
    const deep = [0.4, 4, 7.6].map((u) => depthAt(inward > 0 ? ring : ring.map((v, i) => (i & 1 ? -v : v)), f, u));
    expect(deep[1]).toBeCloseTo(3, 5), expect(deep[0]).toBeCloseTo(0.3, 5), expect(deep[2]).toBeCloseTo(0.3, 5);
  });
});

describe('rooms of one kind near each other', () => {
  const look = (seed: number, cell: number) => `${coatOf(seed, cell)}/${outOf(seed, cell)}`;
  it('are painted or lit another way where they can be', () => {
    const names = new Map<string, number[]>(), seeds = Array.from({ length: 6 }, (_, k) => roomOf(names, 9 * k, 0, SHOP.cafe, 777));
    expect(new Set(seeds.map((n) => look(n, SHOP.cafe))).size).toBeGreaterThan(4);
    // (and far enough apart they may be the same again)
    expect(roomOf(new Map(names), 500, 0, SHOP.cafe, 777)).toBe(777);
  });
  it('are of another kind where one has its like next door already', () => {
    const names = new Map<string, number[]>(), kinds = Array.from({ length: 12 }, (_, k) => apart(names, 8 * k, 0, 2 * SHOP.store + (k & 1), 31 * k) >> 1);
    expect(kinds.filter((k) => k === SHOP.store)).toHaveLength(1), expect(new Set(kinds).size).toBeGreaterThan(5);
    expect(apart(names, 400, 0, 2 * SHOP.store, 5) >> 1).toBe(SHOP.store);
  });
  it('have a row of lamps off now and then, but no convenience store has', () => {
    const count = (cell: number) => OUT.rows.map((_, k) => Array.from({ length: 4096 }, (_, n) => outOf(n, cell)).filter((v) => v === k).length / 4096);
    count(SHOP.cafe).forEach((share, k) => expect(share).toBeCloseTo(OUT.share[k] - (OUT.share[k - 1] ?? 0), 1));
    expect((ALWAYS >> SHOP.store) & 1).toBe(1), expect(count(SHOP.store)[0]).toBe(1);
  });
});

describe('the shops\' rooms as they are packed (tools/blender/city/shop_pack.py)', () => {
  const told = unpackRooms(gunzipSync(readFileSync(new URL('../../../../public/city/shops/rooms.bin.gz', import.meta.url))));
  it('fits the picture budget and keeps complete rooms, window displays and surface layers', async () => {
    const read = async (path: string) => {
      const m = await sharp(readFileSync(new URL(`../../../../public/${path}.webp`, import.meta.url))).metadata();
      expect.soft(m.width * m.height, path).toBeLessThanOrEqual(2048 * 2048);
      expect([m.width % 4, m.height % 4], path).toEqual([0, 0]);
      return m;
    };
    for (const name of ['rooms', 'rooms-1k']) {
      const { width, height, hasAlpha } = await read(`textures/city/${name}`);
      expect([width % 16, height, hasAlpha], name).toEqual([0, ROOM_ROWS * width / 8, true]);
    }
    const upper = await read('textures/city/rooms-upper');
    expect(upper.width).toBe(2 * upper.height);
    for (const name of ['goods', 'prints']) {
      const { width, height } = await read(`city/shops/${name}`);
      expect(width, name).toBe(height);
    }
    const people = told.surfaces.findIndex((s) => s.startsWith('person'));
    let count = 0;
    for (const name of SURFACE_SHEETS) {
      const { width, height } = await read(`city/shops/${name}`);
      expect([width, height % width], name).toEqual([512, 0]);
      if (name === 'people') expect(count).toBe(people);
      count += height / width;
    }
    expect(told.surfaces.slice(people)).toEqual(Array.from({ length: count - people }, (_, i) => `person${i}`));
  });
  it('has every shop and every hall, in its place, with somebody in it who works there', () => {
    expect([...told.rooms.keys()].sort((a, b) => a - b)).toEqual([...Object.values(SHOP).filter((n) => n < 16), ...Object.values(HALL)].sort((a, b) => a - b));
    // (in the picture two rows of homes, eight to a row, lie between the offices and the halls)
    const names = ROOMS.filter((r) => r.kind !== 'home').map((r) => r.name), row = (cell: number) => rowOf(cell) - (cell > 15 ? 2 : 0);
    for (const [cell, room] of told.rooms) {
      expect(names[row(cell) * 4 + (cell & 3)]).toBe(room.name), expect(rowOf(cell)).toBeLessThan(ROOM_ROWS);
      expect(room.who.length, room.name).toBeLessThan(STAFF), expect(room.count, room.name).toBeGreaterThan(1000);
      expect((room.first + room.count) * WORDS).toBeLessThanOrEqual(told.faces.length);
    }
  });
  it('has people of no group its list does not know, and faces of no surface that is not there', () => {
    for (const { first, count, who, name } of told.rooms.values()) {
      const groups = new Set<number>();
      for (let i = first; i < first + count; i++) {
        const layer = told.faces[i * WORDS + 19] >>> 24, g = (told.faces[i * WORDS + 20] >>> 24) & 127;
        expect(layer < told.surfaces.length || layer >= 253, name).toBe(true);
        if (g) groups.add(g);
      }
      for (const g of groups) expect(g === STAFF || g <= who.length, `${name}: ${g}`).toBe(true);
    }
  });
  it('has two sets of things for every shop\'s window, a group a piece, and none for a hall', () => {
    for (const [cell, { sets, name }] of told.rooms) {
      expect(sets.length, name).toBe(cell < DISPLAY.shops ? 2 : 0);
      for (const [first, count] of sets) {
        const groups = new Set<number>();
        for (let i = first; i < first + count; i++) groups.add((told.faces[i * WORDS + 20] >>> 24) & 127);
        expect([...groups].sort((a, b) => a - b), name).toEqual(Array.from({ length: DISPLAY.pieces }, (_, i) => DISPLAY.group + i));
      }
    }
  });
});
