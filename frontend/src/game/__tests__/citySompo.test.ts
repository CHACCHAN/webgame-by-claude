import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { decodeSheet } from '../city/format';
import { Walls, pack565, type HouseOut } from '../city/houses';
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
