import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { decodeRoads, decodeSheet, SHEET, type Sheet } from '../city/format';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { Solids, type Buffers } from '../city/mesh';
import { BUILT, Ground, Streets } from '../city/people/ground';
import { withStations } from '../city/stations';
import { addAssembly } from '../city/tochoAssembly';
import { FINE, rasterOf } from '../city/light';
import { assemblyHall, assemblyLightRoofs, enterAssembly } from '../city/tochoPlan';
import { PLAZA } from '../city/tochoStone';
import { CELLS, SKY_HIGH, SKY_WIDE, STEP, transport, type TransportAsk } from '../city/transport';
import { lightAt } from '../city/transportRead';
import { crownWall } from '../city/treeCanopy';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const original = () => decodeSheet(read('-3_2'));
const hall = (s: Sheet) => s.tiles[0]!.buildings[1];
const centre = { x: PLAZA.x + 1536, z: PLAZA.z - 1024 };
const { dx, dz } = PLAZA;

function model(near: boolean) {
  const b = hall(withStations(original()));
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addAssembly(o, b, b.ring.map(v => v / 100), near, pack565);
  return [o.walls.buffers(), o.solids.buffers()];
}

/** Distance to the first triangle along a ray from the plaza. */
function hit(parts: Buffers[], south: number, h: number, slope = 0) {
  let first = Infinity;
  for (const part of parts) {
    const p = part.attributes.position.array;
    const point = (i: number) => {
      const j = part.index[i] * 3, x = p[j] - centre.x, z = p[j + 2] - centre.z;
      const e = x * dx + z * dz;
      return { e, s: z * dx - x * dz - south - slope * (e - 56.22), y: p[j + 1] - h };
    };
    for (let i = 0; i < part.index.length; i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2);
      const u = b.s * c.y - b.y * c.s, v = c.s * a.y - c.y * a.s, w = a.s * b.y - a.y * b.s;
      const det = u + v + w;
      if (Math.abs(det) < 1e-8 || Math.min(u / det, v / det, w / det) < -1e-6) continue;
      const x = (u * a.e + v * b.e + w * c.e) / det;
      if (x > 0) first = Math.min(first, x);
    }
  }
  return first;
}

describe('the entrance below the assembly chamber', () => {
  it('restricts the change to the lower footprint, keeping the survey, tree clearance and neighbours', () => {
    const s = original(), old = structuredClone(s);
    enterAssembly(s);
    const b = hall(s);
    expect(assemblyHall(b)).toBe(true);
    expect(b.ring).toHaveLength(2 * b.walls.length);
    expect(b.ring.slice(0, 4)).toEqual(hall(old).ring.slice(0, 4));
    expect(crownWall(b)).toEqual(hall(old).ring);
    expect(b.roofs).toEqual(hall(old).roofs);
    enterAssembly(s);
    expect(b).toEqual(hall(withStations(original())));
    s.tiles[0]!.buildings[1] = hall(old);
    expect(s.tiles.map(t => t?.buildings)).toEqual(old.tiles.map(t => t?.buildings));
  });
  it('falls back on a replacement survey or wrong address', () => {
    const s = original();
    enterAssembly({ ...s, j: 0 });
    const b = hall(s);
    b.ring[20]++;
    enterAssembly(s);
    expect(assemblyHall(b)).toBe(false);
    expect(b.ring).toHaveLength(54);
    const other = original();
    hall(other).ring[45]++;
    enterAssembly(other);
    expect(assemblyHall(hall(other))).toBe(false);
  });
  it('lets the light grid see into the portal without dropping the surveyed roof elsewhere', () => {
    const s = original();
    enterAssembly(s);
    const b = hall(s), keep = structuredClone(b);
    const ref = structuredClone(s);
    hall(ref).storeys++;
    const n = SHEET / FINE;
    for (const bare of [false, true]) {
      const uncut = rasterOf(ref, bare), current = rasterOf(s, bare);
      let changes = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (uncut[k] === current[k]) continue;
        const x = (i + .5) * FINE - centre.x, z = (j + .5) * FINE - centre.z;
        const e = x * dx + z * dz, d = z * dx - x * dz;
        expect(e).toBeGreaterThan(52);
        expect(e).toBeLessThan(66);
        expect(Math.abs(d)).toBeLessThan(17.1);
        changes++;
      }
      expect(changes).toBe(61);
      // Six cells beneath the drum, then the door at east 65.9 m.
      for (let i = 0; i < 6; i++) {
        expect(uncut[56 * n + i]).toBeCloseTo(68.9, 2);
        expect(current[56 * n + i]).toBe(0);
      }
      expect(current[56 * n + 6]).toBeCloseTo(68.9, 2);
    }
    expect(b).toEqual(keep);
    b.roofs[5].ring[8]++;
    expect(assemblyLightRoofs(b)).toBe(b.roofs);
  });
  it('brings diffuse daylight into the gallery and the doors from the west', () => {
    // Isolate the tile under an even sky, with neither sun nor lamps.
    const key = [0, 1, 0];
    const tile = buildNear(withStations(original()), 0, () => .4, { tops: null, key, finer: true, depths: false })!;
    const ask: TransportAsk = {
      facts: Array(9).fill(null), shade: Array(9).fill(null),
      sky: new Float32Array(3 * SKY_WIDE * SKY_HIGH).fill(1), key, sun: [0, 0, 0],
      burn: { glass: 0, sign: 0, lamps: 0, rooms: 0 },
    };
    ask.facts[4] = tile.facts;
    const result = transport(ask);
    for (const [east, y] of [[65.9, 38], [58.4, 53]]) for (const south of [-4, -2, 0, 2, 4]) {
      const x = centre.x + east * dx - south * dz, z = centre.z + east * dz + south * dx;
      // As in light-proof.ts, sample the volume 1.4 m in front of the wall.
      const u = x - dx * 1.4, v = z - dz * 1.4;
      const floor = tile.facts!.ground[Math.floor(v / STEP) * CELLS + Math.floor(u / STEP)] / 100;
      const light = lightAt(result, u, floor, y - floor, v, [-dx, 0, -dz], [x, y, z]);
      expect(Math.min(...light)).toBeGreaterThan(.4);
    }
  });
  it('gives both streamed levels the same open doors, stair bases and piers under the projecting drum', () => {
    for (const near of [false, true]) {
      const parts = model(near);
      const tris = parts.reduce((n, p) => n + p.index.length / 3, 0);
      expect(tris).toBeLessThan(near ? 5400 : 3000);
      for (const part of parts) expect(part.attributes.position.array.every(Number.isFinite)).toBe(true);
      for (const sign of [-1, 1]) {
        expect(hit(parts, sign * 9.2, 37.42)).toBeCloseTo(56.65, 1);
        expect(hit(parts, sign * 12.3, 35.83)).toBeCloseTo(60.6, 1);
        expect(hit(parts, sign * 4.18, 37.42)).toBeCloseTo(65.9, 1);
        expect(hit(parts, sign * 1.02, 68.42)).toBeCloseTo(52.63, 1);
      }
    }
  });
  it('closes the two returns seen obliquely above the stair side walls', () => {
    for (const near of [false, true]) {
      const parts = model(near);
      for (const y of [49.8, 52.32, 57.55, 62.71]) {
        expect(hit(parts, -14.96, y, -.8)).toBeCloseTo(56.22, 1);
        expect(hit(parts, 14.92, y, .8)).toBeCloseTo(56.22, 1);
      }
    }
  });
  it('covers the drum and shoulders once with the same upward-facing roof near and far', () => {
    for (const near of [true, false]) {
      const { attributes, index } = model(near)[1], p = attributes.position.array;
      let area = 0;
      const boundary = new Set<string>();
      for (let k = 0; k < index.length; k += 3) {
        const a = index[k] * 3, b = index[k + 1] * 3, c = index[k + 2] * 3;
        if ([a, b, c].some(i => p[i + 1] !== 70.5)) continue;
        const size = ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])) / 2;
        expect(size).toBeGreaterThan(0);
        area += size;
        for (const [i, j] of [[a, b], [b, c], [c, a]])
          if (!boundary.delete(j + '/' + i)) boundary.add(i + '/' + j);
      }
      // 16 drum points, six ends and 14 stepped corners on the east.
      expect(boundary.size).toBe(36);
      expect(area).toBeCloseTo(1767.345, 1);
    }
  });
  it('makes a pedestrian and both wheels encounter the walls of the same opening', () => {
    const s = withStations(original()), b = hall(s), t = buildNear(s, 0, () => .4)!;
    const streets = new Streets(decodeRoads(read('roads')));
    const ground = new Ground(-3, 2, (i, j) => i === -3 && j === 2 ? s : null, streets);
    const inside = (x: number, z: number) => ground.kindAt(PLAZA.x - ground.x0 + x * dx - z * dz,
      PLAZA.z - ground.z0 + x * dz + z * dx) === BUILT;
    const stops = new Set<string>();
    for (let k = 0; k < t.stops.length; k += 6) stops.add(Array.from(t.stops.subarray(k, k + 4), x => Math.round(100 * x)).join('/'));
    for (let i = 0; i < b.ring.length; i += 2)
      expect(stops.has([0, 1, 2, 3].map(j => b.ring[(i + j) % b.ring.length]).join('/'))).toBe(true);
    for (const sign of [-1, 1]) {
      expect(inside(59, sign * 9.22)).toBe(true);
      expect(inside(58, sign * 12)).toBe(false);
      expect(inside(63, sign * 12)).toBe(true);
      expect(inside(62, sign * 4)).toBe(false);
      expect(inside(68, sign * 4)).toBe(true);
    }
  });
});
