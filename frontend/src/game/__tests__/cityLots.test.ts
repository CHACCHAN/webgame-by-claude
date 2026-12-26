import { describe, expect, it } from 'vitest';
import { apart } from '../../../tools/city/tiles';
import { PLOT, plotOf, plots, type Plot } from '../../../tools/city/parcels';
import { KIND, PER, POINTS, USE, isLot, type Building, type Sheet } from '../city/format';
import { FRONT } from '../city/fronts';
import { Heights, triangulate } from '../city/ground';
import { addBuilding, wallTops, type HouseOut, Walls } from '../city/houses';
import { Solids } from '../city/mesh';
import { CASE, MAKE } from '../city/signs';

const LOT = 3, street = (k: number) => k <= 2;
/** a map of characters: `.` lot, `=` road, `g` green; cells of 1 m from (0, 0) */
const map = (rows: string[]) => Uint8Array.from(rows.join('').split('').map((c) => (c === '=' ? 0 : c === 'g' ? 4 : LOT)));
const box = (x0: number, z0: number, x1: number, z1: number, kind: number, reach = 7): Plot => ({ ring: [x0, z0, x1, z0, x1, z1, x0, z1], kind, reach });

describe('the ground round the buildings (tools/city/parcels.ts)', () => {
  const W = 40, H = 24, rows = Array.from({ length: H }, (_, j) => (j < 4 ? '=' : '.').repeat(W));
  it('gives a front the ground straight before it, and halves the gap to the neighbour', () => {
    // two houses, the right one further back from the street above them, 4 m apart
    const g = map(rows);
    plots(g, W, H, 0, 0, 1, [box(6, 8, 16, 18, PLOT.tiled), box(20, 14, 30, 22, PLOT.earth)], LOT, street, PLOT.tarred);
    const at = (x: number, z: number) => g[z * W + x];
    for (const x of [7, 11, 15]) for (const z of [4, 5, 7]) expect(at(x, z)).toBe(PLOT.tiled);
    for (const x of [21, 25, 29]) for (const z of [4, 8, 13]) expect(at(x, z)).toBe(PLOT.earth);
    // the line between them runs straight to the street
    for (const z of [5, 9, 13]) expect([at(16, z), at(17, z), at(18, z), at(19, z)]).toEqual([PLOT.tiled, PLOT.tiled, PLOT.earth, PLOT.earth]);
    expect(at(20, 2)).toBe(0);
  });
  it('makes a car park of what is far from any building, but not of a strip between two', () => {
    const far = map(Array.from({ length: 40 }, () => '.'.repeat(80)));
    plots(far, 80, 40, 0, 0, 1, [box(2, 2, 10, 38, PLOT.concrete)], LOT, street, PLOT.tarred);
    expect(far[20 * 80 + 14]).toBe(PLOT.concrete);
    expect(far[20 * 80 + 30]).toBe(PLOT.tarred);
    const strip = map(Array.from({ length: 40 }, () => '.'.repeat(80)));
    plots(strip, 80, 40, 0, 0, 1, [box(0, 0, 28, 40, PLOT.concrete), box(48, 0, 80, 40, PLOT.tiled)], LOT, street, PLOT.tarred);
    expect(new Set(strip)).toEqual(new Set([PLOT.concrete, PLOT.tiled]));
  });
  it('chooses by use and keeps to its choice', () => {
    const b = { id: '324a5882', ring: [0, 0, 40, 0, 40, 40, 0, 40], usage: 401, base: 30, top: 130 };
    expect(plotOf(b)).toEqual(plotOf({ ...b }));
    const kinds = Array.from({ length: 64 }, (_, k) => plotOf({ ...b, id: ((k * 67108864) >>> 0).toString(16).padStart(8, '0') }).kind);
    expect(kinds.filter((k) => k === PLOT.tiled).length).toBeGreaterThan(45);
    for (const k of kinds) expect(isLot(k)).toBe(true);
  });
  it('thins a border coarsely only where it does not run into another', () => {
    // a bow and, inside it, a line the bow's chord would cut
    const bow = [0, 0, 5, 0.4, 10, 0], chord = [0, 0, 10, 0], line = [4, -1, 5, 0.2, 6, -1];
    expect(apart([chord, line], [bow, line])).toEqual({ lines: [bow, line], kept: 1 });
    const clear = [4, -1, 5, -0.2, 6, -1];
    expect(apart([chord, clear], [bow, clear])).toEqual({ lines: [chord, clear], kept: 0 });
  });
  it('keeps two parcels\' border at a kerb as low as the kerb', () => {
    const sheet = { y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet, S = 12800;
    const m = triangulate({
      mid: KIND.lot,
      borders: [
        { left: KIND.road, right: KIND.lot, closed: false, pts: [0, 3000, 6000, 3000] }, { left: KIND.road, right: KIND.tiled, closed: false, pts: [6000, 3000, S, 3000] },
        { left: KIND.tiled, right: KIND.lot, closed: false, pts: [6000, 3000, 6000, S] },
      ],
    }, new Heights(sheet, 0, 0));
    const node = m.x.findIndex((x, k) => x === 6000 && m.z[k] === 3000);
    expect(node).toBeGreaterThan(0);
    for (const k of [KIND.lot, KIND.tiled]) expect(m.raise(node, k)).toBeCloseTo(4);
    expect(PER * PER).toBe(16);
  });
});

describe('a building whose surveyed roof lies under its own height', () => {
  // 20 × 12 m, seven storeys by its height; the roof over the street's half ends at 9 m
  const ring = [0, 0, 2000, 0, 2000, 1200, 0, 1200], wall = { gap: 7, street: 5, set: 0 };
  const b: Building = {
    ring, base: 0, height: 240, storeys: 7, use: USE.shop, build: 2, town: 0, walls: [wall, wall, wall, wall],
    roofs: [{ ring: [0, 0, 2000, 0, 2000, 600, 0, 600], y: [240] }, { ring: [0, 600, 2000, 600, 2000, 1200, 0, 1200], y: [90] }],
  };
  it('has walls as high as the roof over them', () => {
    const P = ring.map((v) => v / 100);
    expect(wallTops(b, P, [20, 12, 20, 12], 0, 24)).toEqual([24, 9, 9, 9]);
    expect(wallTops({ ...b, roofs: [] }, P, [20, 12, 20, 12], 0, 24)).toEqual([24, 24, 24, 24]);
  });
  it('hangs nothing on the air over them', () => {
    const sheet = { y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet;
    let hung = 0;
    for (let k = 0; k < 96; k++) {
      const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
      // (another place, another building: signs, condensers and pipes are thrown by it)
      const at = { ...b, use: [USE.shop, USE.mixed, USE.flats, USE.office][k % 4], walls: k % 3 ? b.walls : b.walls.map((w) => ({ ...w, street: 0 })), ring: ring.map((v) => v + 10 * k), roofs: b.roofs.map((r) => ({ ...r, ring: r.ring.map((v) => v + 10 * k) })) };
      addBuilding(out, at, new Heights(sheet, 0, 0), 0.9, { kind: () => KIND.pavement, y: () => 0 });
      for (const s of [out.low, out.solids]) for (let i = 0; i < s.pos.n; i += 3) {
        const y = s.pos.a[i + 1], z = s.pos.a[i + 2] - k / 10;
        // (before the low half's walls: the street side and the ends' lower parts)
        if (z > 12.05) hung++, expect(y).toBeLessThan(9 + 1.3 + 0.01);
      }
    }
    expect(hung).toBeGreaterThan(200);
  });
});

describe('the signs on a front', () => {
  /** the boards of a building that look along x or z: which way, how far out, from … to along it, from … to in height (m) */
  // (the paper of a lantern is a board to the shader, bent round: it hangs before a front, never flat on it)
  const LANTERN = MAKE.vinyl + 8 * CASE.bronze;
  const boards = ({ walls }: HouseOut, lanterns = false) => {
    const { position: { array: P }, normal: { array: N }, face: { array: F } } = walls.buffers().attributes, list: { way: string; out: number; a: [number, number]; y: [number, number] }[] = [];
    for (let i = 0; 3 * i < P.length; i += 4) {
      if (F[4 * i] !== FRONT.board || (F[4 * i + 3] === LANTERN) !== lanterns) continue;
      const nx = N[4 * i], nz = N[4 * i + 2], c = nx ? 2 : 0, p = P[3 * i + c], q = P[3 * i + 3 + c];
      list.push({ way: `${nx},${nz}`, out: (P[3 * i + 2 - c] * (nx || nz)) / 127, a: [Math.min(p, q), Math.max(p, q)], y: [P[3 * i + 1], P[3 * i + 7]] });
    }
    return list;
  };
  it('hang clear of one another: none before a second one', () => {
    const wall = { gap: 7, street: 5, set: 0 }, sheet = { y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet;
    let all = 0, lit = 0;
    for (let k = 0; k < 120; k++) {
      const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() }, o = 1000 * k, w = 800 + 75 * (k % 13), storeys = 2 + (k % 8);
      addBuilding(out, { ring: [0, 0, w, 0, w, 1200, 0, 1200].map((v) => v + o), base: 0, height: 36 * storeys, storeys, use: [USE.shop, USE.mixed, USE.office][k % 3], build: 2, town: 0, walls: [wall, wall, wall, wall], roofs: [] }, new Heights(sheet, 0, 0), 0.9, { kind: () => KIND.pavement, y: () => 0 });
      // (a sticker or a scrap of a torn bill is stuck on what it hangs on: narrower than a hand is long)
      const list = boards(out).filter((p) => p.a[1] - p.a[0] > 0.14);
      all += list.length;
      // (lanterns hang under the shops' signs, not before them, and high enough to walk past)
      const signs = list.filter((p) => p.a[1] - p.a[0] > 1.5 && p.y[0] > 2);
      for (const p of boards(out, true)) lit++, expect(p.y[0]).toBeGreaterThan(1.7), signs.length && expect(p.y[1]).toBeLessThanOrEqual(Math.min(...signs.map((q) => q.y[0])));
      for (const [i, p] of list.entries()) for (const q of list.slice(i + 1)) {
        const wide = Math.min(p.a[1], q.a[1]) - Math.max(p.a[0], q.a[0]), high = Math.min(p.y[1], q.y[1]) - Math.max(p.y[0], q.y[0]);
        // (the first long sign hung before the shops' own)
        if (p.way === q.way && Math.abs(p.out - q.out) < 0.6) expect(Math.min(wide, high), `house ${k} at ${p.y[0].toFixed(1)} m and ${q.y[0].toFixed(1)} m`).toBeLessThan(0.02);
      }
    }
    expect(all).toBeGreaterThan(2000), expect(lit).toBeGreaterThan(500);
  });
});

describe('what stands on a flat roof', () => {
  it('stands on it, not over the corner an L leaves open', () => {
    // 20 × 20 m without its south-east quarter, six storeys
    const L = [0, 0, 2000, 0, 2000, 1000, 1000, 1000, 1000, 2000, 0, 2000], wall = { gap: 7, street: 0, set: 0 }, sheet = { y: new Int16Array(POINTS * POINTS), tiles: [] } as unknown as Sheet;
    let there = 0;
    for (let k = 0; k < 60; k++) {
      const at = 1000 * k, out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
      addBuilding(out, { ring: L.map((v) => v + at), base: 0, height: 210, storeys: 6, use: USE.office, build: 2, town: 0, walls: L.filter((_, i) => i % 2).map(() => wall), roofs: [] }, new Heights(sheet, 0, 0), 0.5, { kind: () => KIND.pavement, y: () => 0 });
      const o = at / 100, p = out.solids.pos;
      // (over the parapet)
      for (let i = 0; i < p.n; i += 3) if (p.a[i + 1] > 22) {
        there++;
        const x = p.a[i] - o, z = p.a[i + 2] - o;
        expect(x > -0.01 && z > -0.01 && x < 20.01 && z < 20.01 && !(x > 10.01 && z > 10.01), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
      }
    }
    expect(there).toBeGreaterThan(1000);
  });
});
