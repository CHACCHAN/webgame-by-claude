import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { decodeSheet, fill, SHEET } from '../city/format';
import { FRONT } from '../city/fronts';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { FINE, rasterOf } from '../city/light';
import { Solids, type Buffers } from '../city/mesh';
import { mastsOf, redLamps } from '../city/redlamps';
import type { Plane } from '../city/shops';
import { addSompo } from '../city/sompo';
import { isSompo, outside, side, SOMPO, widening } from '../city/sompoPlan';
import { withStations } from '../city/stations';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin'))));
const b = sheet.tiles[10]!.buildings[4];

function model(near: boolean) {
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addSompo(o, b, b.ring.map(v => v / 100), near, pack565);
  return { walls: o.walls.buffers(), solids: o.solids.buffers(), stops: o.stops };
}

// Trace a perpendicular ray in the local frame of one elevation. Keep
// only front-facing triangles: an inside-out soffit should fail here.
function visible(parts: Buffers[], f: Plane, u: number, y: number) {
  let depth = -Infinity;
  for (const part of parts) {
    const p = part.attributes.position.array;
    const point = (i: number) => {
      const j = part.index[i] * 3, x = p[j] - f.bx, z = p[j + 2] - f.bz;
      return { u: x * f.rx + z * f.rz - u, y: p[j + 1] - y, d: x * f.nx + z * f.nz };
    };
    for (let i = 0; i < part.index.length; i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2);
      const r = b.u * c.y - b.y * c.u, s = c.u * a.y - c.y * a.u, t = a.u * b.y - a.y * b.u;
      const det = r + s + t;
      if (det < 1e-8 || Math.min(r / det, s / det, t / det) < -1e-6) continue;
      const here = (r * a.d + s * b.d + t * c.d) / det;
      depth = Math.max(depth, here);
    }
  }
  return depth;
}

function at(east: boolean, y: number) {
  const { width, point } = outside(east);
  const [x, , z] = point(0, y), [u, , v] = point(width, y);
  return side(x, z, u, v);
}

describe('SOMPO headquarters', () => {
  it('matches only the two measured elevations and tower roofs', () => {
    const dir = 'public/city/shinjuku', found: [string, number, number][] = [];
    for (const file of readdirSync(dir)) {
      if (!/^-?\d+_-?\d+\.bin$/.test(file)) continue;
      const pack = decodeSheet(gunzipSync(readFileSync(dir + '/' + file)));
      for (const [i, tile] of pack.tiles.entries()) tile?.buildings.forEach((house, j) => {
        if (isSompo(house)) found.push([file, i, j]);
      });
    }
    expect(found).toEqual([['-3_1.bin', 10, 4]]);
    for (const i of [3, 5, 11, 13, 16, 20, 24, 29]) {
      const changed = structuredClone(b);
      changed.roofs[i].ring[2]++;
      expect(isSompo(changed)).toBe(false);
    }
  });
  it('keeps the old twelve barriers and the surveyed ground footprint', () => {
    const p = b.ring, barriers = [];
    for (let i = 0; i < p.length; i += 2) {
      for (let j = 0; j < 4; j++) barriers.push(p[(i + j) % p.length] / 100);
      barriers.push(33.6, 221.6);
    }
    const near = buildNear(sheet, 10, () => .3)!;
    expect(near.stops.slice(35 * 6, 47 * 6)).toEqual(new Float32Array(barriers));
    expect(model(false).stops).toHaveLength(0);
  });
  it('retains the 82 glass strips across the switch to the distant sheet', () => {
    const glass = (m: Buffers, shift: number) => {
      const { position, face } = m.attributes, p = position.array, f = face.array, result: number[] = [];
      for (let i = 0; i < f.length; i += 4) {
        if (f[i] !== FRONT.concrete) continue;
        const j = i / 4 * 3, x = p[j] - shift, z = p[j + 2] - shift;
        if (p[j + 1] < 56 || Math.hypot(x - 22.5, z - 42) > 44) continue;
        if (![1161, 1630].some(seed => (f[i + 1] - seed) % 11 === 0 && f[i + 1] >= seed && f[i + 1] <= seed + 440)) continue;
        result.push(f[i + 1], x, p[j + 1], z);
      }
      return result;
    };
    const near = buildNear(sheet, 10, () => .3)!, far = buildFar(sheet, () => .3);
    const street = glass(near.walls, 0), distance = glass(far.walls, 256);
    expect(street.length).toBe(82 * 4 * 4);
    expect(distance.length).toBe(street.length);
    expect(Math.max(...street.map((value, i) => Math.abs(value - distance[i])))).toBeLessThan(.00002);
    const lights: number[] = [];
    redLamps(b, lights, 256, 256);
    for (let i = 0; i < lights.length; i += 4) {
      const x = Math.fround(lights[i]), y = Math.fround(lights[i + 1]), z = Math.fround(lights[i + 2]);
      expect(far.reds.some((v, j) => !(j % 4) && v === x && far.reds[j + 1] === y && far.reds[j + 2] === z)).toBe(true);
    }
  });
  it('changes only its own shade cells and respects overlapping roofs in either order', () => {
    const n = SHEET / FINE, cells = new Set<number>();
    fill(b.ring, FINE, n, n, (i, j) => cells.add(i + n * j), .01, 256, 256);
    const previous = structuredClone(sheet);
    previous.tiles[10]!.buildings[4].town = 0; // the old triangle averages
    const without = structuredClone(sheet), isolated = structuredClone(sheet);
    without.tiles[10]!.buildings.splice(4, 1);
    for (const tile of isolated.tiles) if (tile) tile.buildings = tile.buildings.filter(isSompo);
    const neighbour = { ...b, roofs: [], town: 0, height: 2400 };
    const first = structuredClone(sheet), last = structuredClone(sheet);
    first.tiles[10]!.buildings.unshift(neighbour);
    last.tiles[10]!.buildings.push(neighbour);
    for (const bare of [false, true]) {
      const after = rasterOf(sheet, bare), old = rasterOf(previous, bare);
      const beforeTower = rasterOf(first, bare), afterTower = rasterOf(last, bare);
      const surrounding = rasterOf(without, bare), tower = rasterOf(isolated, bare);
      const levels = new Set<number>();
      let changed = 0, holes = 0;
      for (let k = 0; k < after.length; k++) {
        if (after[k] !== Math.max(surrounding[k], tower[k])) throw Error('lost a higher roof at ' + k);
        if (!cells.has(k)) {
          if (after[k] !== old[k]) throw Error('changed another building at ' + k);
          continue;
        }
        expect(beforeTower[k]).toBeCloseTo(274.8, 3);
        expect(afterTower[k]).toBeCloseTo(274.8, 3);
        if (after[k] === old[k]) continue;
        changed++;
        if (old[k] < 38) {
          holes++;
          expect(after[k]).toBeCloseTo(229.7, 3);
        } else {
          expect(after[k]).toBeGreaterThan(55.79);
          expect(after[k]).toBeLessThanOrEqual(124);
          levels.add(after[k]);
        }
      }
      expect(changed).toBe(323);
      expect(holes).toBe(5);
      expect(levels.size).toBeGreaterThanOrEqual(16);
    }
  });
  it('bends smoothly on both sides before reaching the measured lower corners', () => {
    expect(widening(55.8)).toBe(1);
    expect(widening(90)).toBeCloseTo(.286, 2);
    expect(widening(124)).toBe(0);
    expect(widening(123.9)).toBeLessThan(.000003);
    expect(outside(true).point(0, 55.8)).toEqual([38.5, 55.8, 75.58]);
    expect(outside(false).point(0, 55.8)).toEqual([6.34, 55.8, 6.15]);
    expect(outside(false).point(0, 160)).toEqual([17.63, 160, 9.74]);
  });
  for (const near of [true, false]) {
    const m = model(near), parts = [m.walls, m.solids];
    it('shows 19 white ribs in front of 18 glass bays ' + (near ? 'by the street' : 'from afar'), () => {
      for (const east of [false, true]) for (const floor of [2, 8, 24, 38]) {
        const sill = SOMPO.sill + floor * SOMPO.pitch + (floor >= 7 ? 1.5 : 0);
        const y = sill + 1.86, f = at(east, y), g = at(east, sill + .5);
        const scale = f.L / outside(east).width;
        for (let i = 0; i <= 18; i++) {
          expect(Math.abs(visible(parts, f, f.L / 2 + (i - 9) * 3 * scale, y))).toBeLessThan(.069);
          if (i < 18) {
            const x = f.L / 2 + (i - 8.5) * 3 * scale;
            expect(visible(parts, f, x, y)).toBeCloseTo(-.79, 1);
            expect(visible(parts, g, x, sill + .5)).toBeCloseTo(-.45, 1);
          }
        }
      }
    });
    it('keeps the one metre fin and the glass immediately behind it ' + (near ? 'near' : 'far'), () => {
      const h = 163.01;
      for (const east of [false, true]) for (const sign of [-1, 1]) {
        const f = at(east, h);
        expect(visible(parts, f, f.L / 2 + sign * .48, h)).toBeCloseTo(0, 3);
        expect(visible(parts, f, f.L / 2 + sign * .52, h)).toBeCloseTo(-.79, 3);
      }
    });
    it('retains the dark split between the two halves of each end wall ' + (near ? 'near' : 'far'), () => {
      for (const f of [side(.79, 71.34, 19.01, 77.63), side(43.21, 13, 24.39, 6.14)]) {
        expect(visible(parts, f, 1.43, 60.85)).toBeCloseTo(0, 2);
        expect(visible(parts, f, f.L / 2, 60.85)).toBeCloseTo(-.16, 2);
        expect(visible(parts, f, f.L / 2 + .7, 63.5)).toBeCloseTo(-.93, 2);
      }
    });
  }
  it('closes the two rooftop penthouses and the well without overlapping roof plates', () => {
    const { solids: m } = model(false), p = m.attributes.position.array;
    let area = 0;
    for (let i = 0; i < m.index.length; i += 3) {
      const a = 3 * m.index[i], b = 3 * m.index[i + 1], c = 3 * m.index[i + 2];
      const y = p[a + 1];
      if (p[b + 1] !== y || p[c + 1] !== y || ![229, 229.7, 236.4, 236.9].some(h => Math.abs(h - y) < .001)) continue;
      const twice = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[c + 2] - p[a + 2]) * (p[b] - p[a]);
      expect(twice).toBeGreaterThan(0);
      area += twice / 2;
    }
    // Area enclosed by the two top edges and ten edges of both cores.
    // The centimetre endpoints of adjacent plates are slightly offset.
    expect(Math.abs(area - 1994.654)).toBeLessThan(.03);
  });
  it('puts top lights on eight real corners and intermediate lights on fins', () => {
    expect(mastsOf(b)).toEqual([]);
    const lights: number[] = [];
    redLamps(b, lights, -1280, 768);
    expect(lights).toHaveLength(16 * 4);
    let fixed = 0;
    for (let i = 0; i < lights.length; i += 4) {
      const x = lights[i] + 1280, y = lights[i + 1], z = lights[i + 2] - 768;
      if (lights[i + 3] >= 0) {
        expect(y).toBeCloseTo(i < 16 ? 237.21 : 230.01, 3);
      } else {
        fixed++;
        const f = at(x > 20, y);
        expect(Math.hypot(x - f.ax, z - f.az)).toBeLessThan(.33);
      }
    }
    expect(fixed).toBe(8);
  });
});
