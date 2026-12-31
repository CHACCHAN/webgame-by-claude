import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { addCocoon } from '../city/cocoon';
import { COCOON, HALL, depth, fold, frame, isCocoon, salon, storeys } from '../city/cocoonShape';
import { decodeSheet, PER, SHEET, TILE, type Building, type Sheet } from '../city/format';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { FINE, rasterOf } from '../city/light';
import { Solids, type Buffers } from '../city/mesh';
import { RED, redLamps } from '../city/redlamps';

const dir = 'public/city/shinjuku';
const read = (file: string) => decodeSheet(gunzipSync(readFileSync(dir + '/' + file)));
const k = 14, dx = (k % PER) * TILE, dz = Math.floor(k / PER) * TILE;
const { half, base, top, deck } = COCOON;

function assembly(b: Building, near: boolean) {
  const out: HouseOut = { solids: new Solids(), walls: new Walls(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addCocoon(out, b, b.ring.map((v) => v / 100), near, pack565);
  return { walls: out.walls.buffers(), solids: out.solids.buffers(), stops: out.stops };
}

function inside(x: number, z: number, P: number[]): boolean {
  let inRing = false;
  for (let j = 0; j < P.length; j += 2) {
    const a = P[j], b = P[j + 1], c = P[(j + 2) % P.length], d = P[(j + 3) % P.length];
    if ((b > z) !== (d > z) && x < a + (z - b) * (c - a) / (d - b)) inRing = !inRing;
  }
  return inRing;
}

function framePanels(walls: Buffers, offsetX: number, offsetZ: number): number {
  const p = walls.attributes.position.array, f = walls.attributes.face.array;
  let n = 0;
  for (let j = 0; j < f.length; j += 4) {
    if (f[j + 1] !== 1272) continue;
    const a = 3 * j / 4;
    if (Math.hypot(p[a] - offsetX - COCOON.x, p[a + 2] - offsetZ - COCOON.z) < 29) n++;
  }
  return n / 4;
}

describe.skipIf(!existsSync(dir + '/index.json'))('west exit tower and the lower hall', () => {
  let sheet: Sheet, b: Building;
  beforeAll(() => {
    sheet = read('-3_1.bin');
    b = sheet.tiles[k]!.buildings.find(isCocoon)!;
  });

  it('identifies just one packed footprint and declines another survey', () => {
    const found: [string, number][] = [];
    for (const f of readdirSync(dir)) {
      if (!/^-?\d+_-?\d+\.bin$/.test(f)) continue;
      for (const [i, t] of read(f).tiles.entries()) for (const house of t?.buildings ?? []) {
        if (isCocoon(house)) found.push([f, i]);
      }
    }
    expect(found).toEqual([['-3_1.bin', k]]);
    expect(isCocoon({ ...b, ring: b.ring.slice(2) })).toBe(false);
    expect(isCocoon({ ...b, height: 2037 })).toBe(false);
  });

  it('joins the returns to their lounges as the cladding bends in towards the roof', () => {
    const levels = storeys();
    expect(levels).toHaveLength(50);
    expect(levels[0]).toBe(deck);
    expect(levels.at(-1)).toBe(top);
    const lengths = levels.slice(1).map((h, j) => Math.hypot(h - levels[j], depth(h) - depth(levels[j])));
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(0.01);
    for (const y of levels) for (let i = 0; i < 3; i++) for (const t of [0, 1]) {
      const edge = frame((i + t) % 3, y, t ? -half : half, -fold(y));
      const p = salon(i, y, t);
      expect(Math.hypot(...edge.map((v, j) => v - p[j]))).toBeLessThan(1e-9);
    }
  });

  it.each([true, false])('keeps the foundations within all 38 edges and the pavement clear (near=%s)', (near) => {
    const out = assembly(b, near), P = b.ring.map((v) => v / 100);
    const stops: number[] = [];
    for (let j = 0; j < P.length; j += 2) stops.push(P[j], P[j + 1], P[(j + 2) % P.length], P[(j + 3) % P.length], base - 1.2, base + 109.7);
    expect(out.stops).toEqual(near ? stops : []);
    const p = out.walls.attributes.position.array;
    for (let j = 0; j < P.length / 2; j++) {
      const a = 12 * j, i = 2 * j;
      expect([p[a + 3], p[a + 5], p[a], p[a + 2]]).toEqual(
        [P[i], P[i + 1], P[(i + 2) % P.length], P[(i + 3) % P.length]].map(Math.fround));
    }
    const foot = new Set<string>();
    const key = (x: number, z: number) => Math.round(x * 1000) + ',' + Math.round(z * 1000);
    for (const m of [out.solids, out.walls]) {
      const pos = m.attributes.position.array, normal = m.attributes.normal.array;
      expect(pos.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < pos.length / 3; i++) {
        if (m === out.walls && i < 38 * 4) continue;
        const y = pos[3 * i + 1] - base;
        if (y < 3.85) throw Error('a detail protrudes at street level');
        if (y < deck - 0.001 || y > deck + 0.001 || normal[4 * i + 1] === 127) continue;
        if (!inside(pos[i * 3], pos[i * 3 + 2], P)) throw Error('the skirt misses the base');
        foot.add(key(pos[3 * i], pos[3 * i + 2]));
      }
    }
    // The western and eastern buildings must both touch the deck. The
    // hall rests on the four corners of a box under the overhang.
    for (let i = 0; i < 3; i++) for (const side of [-half, half]) {
      const [x, , z] = frame(i, deck, side);
      expect(foot.has(key(x, z))).toBe(true);
    }
    for (const x of [-12.6, 12.6]) for (const z of [-14.9, 14.9]) {
      expect(foot.has(key(HALL.x + x, HALL.z + z))).toBe(true);
    }
  });

  it('retains the eastern strip in both streamed meshes and fills separate heights on the light map', () => {
    const near = buildNear(sheet, k, () => 0.4)!, far = buildFar(sheet, () => 0.4);
    expect(framePanels(near.walls, 0, 0)).toBe(49);
    expect(framePanels(far.walls, dx, dz)).toBe(49);
    for (const bare of [false, true]) {
      const light = rasterOf(sheet, bare);
      const at = (x: number, z: number) => light[Math.floor((z + dz) / FINE) * SHEET / FINE + Math.floor((x + dx) / FINE)] - base;
      expect(at(COCOON.x, COCOON.z)).toBeCloseTo(top, 3);
      expect(at(HALL.x, HALL.z)).toBeCloseTo(HALL.top, 0);
      expect(at(148, 33)).toBeLessThan(26);
    }
  });

  it('keeps the red lights on the actual frames, including in the sheet at a distance', () => {
    const lights: number[] = [];
    redLamps(b, lights, dx, dz);
    expect(lights.length).toBe(15 * RED);
    for (let j = 0; j < lights.length; j += RED) {
      const y = lights[j + 1] - base, r = Math.hypot(lights[j] - dx - COCOON.x, lights[j + 2] - dz - COCOON.z);
      expect(r).toBeCloseTo(Math.hypot(depth(Math.min(y, top)) + 0.35, half), 4);
      if (y >= top) expect(lights[j + 3]).toBeGreaterThanOrEqual(0);
      else expect(lights[j + 3]).toBe(-1);
    }
  });
});
