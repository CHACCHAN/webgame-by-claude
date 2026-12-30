import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, Triangle, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { decodeRoads, decodeSheet, KIND, PER, TILE } from '../city/format';
import { straightened } from '../city/kerbLines';
import { Solids } from '../city/mesh';
import { MARK } from '../city/paving';
import { frontsOf } from '../city/tunnels';
import { addWestRotary } from '../city/westRotary';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(`${pack}/${name}.bin`));

function west(i: number) {
  const u = Math.floor(i / PER), v = Math.floor(7 / PER), k = (7 - v * PER) * PER + i - u * PER;
  const sheet = decodeSheet(read(`${u}_${v}`)), tile = sheet.tiles[k]!;
  const near = buildNear(sheet, k, () => 0.4)!, borders = straightened(tile.borders), fronts = frontsOf(tile.parts);
  const out = { solids: new Solids(true), low: new Solids(true), stops: [] as number[] }, roofs: number[] = [];
  // Look for changes even to walls outside the assembly. Use the exact survey
  // endpoints as in walled, before the final conversion to Float32Array.
  for (let j = 0; j < near.stops.length; j += 6) {
    for (let c = 0; c < 4; c++) out.stops.push(Math.round(near.stops[j + c] * 100) / 100);
    out.stops.push(near.stops[j + 4], 0);
  }
  const first = out.stops.slice();
  addWestRotary(out, [i * TILE, 7 * TILE], borders, fronts, tile.props, roofs);
  return { i, near, tile, borders, fronts, out, roofs, first };
}
type Side = ReturnType<typeof west>;

describe.skipIf(!existsSync(`${pack}/index.json`))('Shinjuku west rotary, the two streamed tiles around B1', () => {
  let sides: Side[];
  beforeAll(() => { sides = [-9, -8].map(west); });

  it('changes only existing wall tops and leaves the guards over both tunnels alone', () => {
    let raised = 0;
    for (const { i, near, out, first, borders, fronts, tile } of sides) {
      expect(out.stops).toHaveLength(first.length);
      for (let k = 0; k < first.length; k += 6) {
        expect(out.stops.slice(k, k + 5)).toEqual(first.slice(k, k + 5));
        if (!out.stops[k + 5]) continue;
        const x = i * TILE + first[k], z = 7 * TILE + first[k + 1];
        expect(x > -1063 && x < -1005 && z > 935 && z < 1005).toBe(true);
        expect(first[k + 4]).toBeLessThan(33);
        expect(out.stops[k + 5]).toBeGreaterThan(39.7);
        expect(near.stops[k + 5]).toBeCloseTo(out.stops[k + 5], 5);
        raised++;
      }
      const control = { solids: new Solids(), low: new Solids(), stops: first.slice() }, blank: number[] = [];
      addWestRotary(control, [i * TILE, 6 * TILE], borders, fronts, tile.props, blank);
      expect([control.solids.index.n, control.low.index.n, blank.length]).toEqual([0, 0, 0]);
      expect(control.stops).toEqual(first);
    }
    expect(raised).toBe(45);
  });

  it('preserves the original clear section of both portals, including the shoulders', () => {
    const { fronts, out, near } = sides[0];
    const own = fronts.filter(({ x, z }) => x > 92 && x < 102 && z > 51 && z < 101);
    expect(own).toHaveLength(2);
    for (const { x, y, z, dx, dz, open } of own) {
      expect(open[0].to - open[0].from).toBeCloseTo(7.7, 3);
      // Existing soffit is 12 cm below CLEAR. Allow a centimetre at the jambs.
      const passage = new Box3(new Vector3(open[0].from + 0.01, 0, -1), new Vector3(open[0].to - 0.01, 4.78, 1));
      let blocked = 0;
      for (const { pos, index } of [out.solids, out.low]) {
        const at = (i: number) => {
          const k = index.a[i] * 3, a = pos.a[k] - x, b = pos.a[k + 2] - z;
          return new Vector3(b * dx - a * dz, pos.a[k + 1] - y, -a * dx - b * dz);
        };
        for (let j = 0; j < index.n; j += 3) {
          if (passage.intersectsTriangle(new Triangle(at(j), at(j + 1), at(j + 2)))) blocked++;
        }
      }
      expect(blocked, `portal z=${z}`).toBe(0);
      // The entrance is under the concrete, on both sides of the joint.
      const { position, area } = near.ground.attributes, p = position.array;
      let beside = 0, least = 255;
      for (let k = 0; k < p.length / 3; k++) {
        const a = p[3 * k] - x, b = p[3 * k + 2] - z;
        if (Math.abs(p[3 * k + 1] - y) < 0.35 && Math.abs(a * dx + b * dz) < 2 && Math.abs(b * dx - a * dz) < 4) {
          least = Math.min(least, area.array[4 * k + 3]);
          beside++;
        }
      }
      expect(beside).toBeGreaterThan(10);
      expect(least).toBeGreaterThan(150);
    }
  });

  it('keeps the taxi outlines on B1 asphalt, clear of posts and both through lanes', () => {
    const { near } = sides[0], { ground, posts } = near;
    const p = ground.attributes.position.array, area = ground.attributes.area.array, ix = ground.drawIndex!;
    const signs: Triangle[] = [];
    const at = (i: number) => new Vector3(p[3 * i] - 1152, p[3 * i + 1], p[3 * i + 2] + 896);
    for (let j = 0; j < ix.length; j += 3) {
      if (area[4 * ix[j]] !== KIND.tarred || area[4 * ix[j] + 1] !== MARK.white || p[3 * ix[j] + 1] > 34) continue;
      signs.push(new Triangle(at(ix[j]), at(ix[j + 1]), at(ix[j + 2])));
    }
    expect(signs.length).toBeGreaterThan(120);
    const spot = new Vector3(), close = new Vector3();
    let low = Infinity, high = -Infinity, gap = Infinity;
    for (const sign of signs) {
      for (const v of [sign.a, sign.b, sign.c]) {
        low = Math.min(low, v.y);
        high = Math.max(high, v.y);
        v.y = 0;
      }
      for (let i = 0; i < posts.length; i += 4) {
        spot.set(posts[i] - 1152, 0, posts[i + 1] + 896);
        gap = Math.min(gap, sign.closestPointToPoint(spot, close).distanceTo(spot) - posts[i + 2]);
      }
    }
    expect(low).toBeGreaterThan(32.2);
    expect(high).toBeLessThan(32.7);
    expect(gap).toBeGreaterThan(2);
    // Rotate the actual triangles to the road's frame. Check edges too:
    // testing only the corners would miss a stripe crossing a lane.
    let checked = 0, occupied = 0;
    for (const { line, l, r } of decodeRoads(read('roads')).streets) for (let j = 2; j < line.length; j += 2) {
      const x = line[j - 2] / 10, z = line[j - 1] / 10, a = line[j] / 10, b = line[j + 1] / 10;
      if (Math.max(x, a) < -1068 || Math.min(x, a) > -1008 || Math.max(z, b) < 935 || Math.min(z, b) > 1008) continue;
      const len = Math.hypot(a - x, b - z), width = Math.max(l, r) / 10 + 2;
      if (!len) continue;
      const road = new Box3(new Vector3(0, -1, -width), new Vector3(len, 1, width));
      const rel = (p: Vector3) => new Vector3(((p.x - x) * (a - x) + (p.z - z) * (b - z)) / len, 0,
        ((p.x - x) * (b - z) - (p.z - z) * (a - x)) / len);
      checked++;
      for (const { a, b, c } of signs) if (road.intersectsTriangle(new Triangle(rel(a), rel(b), rel(c)))) occupied++;
    }
    expect(checked).toBeGreaterThan(10);
    expect(occupied).toBe(0);
  });

  it('joins across the tile edge, with a dry slab and an aperture for rain', () => {
    const masks: number[][] = [];
    for (const { i, roofs, near } of sides) {
      expect(near.roofs.slice(-roofs.length)).toEqual(roofs);
      for (let k = 0; k < roofs.length; k += 9) {
        expect(roofs[k + 8]).toBeCloseTo(37.94, 3);
        masks.push(roofs.slice(k, k + 8).map((x, j) => x + (j % 2 ? 7 : i) * TILE));
      }
    }
    expect(masks).toHaveLength(8);
    const covered = (x: number, z: number) => masks.some(q => [0, 2, 4, 6].every(k => {
      const j = (k + 2) % 8;
      return (q[j] - q[k]) * (z - q[k + 1]) - (q[j + 1] - q[k + 1]) * (x - q[k]) >= -1e-4;
    }));
    for (let d = 0; d < 360; d++) {
      const x = Math.cos(d * Math.PI / 180) * 21, z = Math.sin(d * Math.PI / 180) * 14.25;
      expect(covered(-1034 + x * 0.91, 972 + z * 0.91)).toBe(false);
      expect(covered(-1034 + x * 1.01, 972 + z * 1.01)).toBe(true);
    }
  });

  it('subdivides only the visible ground, keeping the exact rolling surface and the dry edge', () => {
    let shadow = 0, open = 0, count = 0;
    for (const { i, near } of sides) {
      const { attributes, index, drawIndex } = near.ground, p = attributes.position.array, area = attributes.area.array;
      expect(drawIndex).toBeDefined();
      count += (drawIndex!.length - index.length) / 3;
      expect(index.subarray(index.length - near.solid).every(j => j < near.points)).toBe(true);
      const total = (ix: typeof index) => {
        let a = 0;
        for (let j = 0; j < ix.length; j += 3) {
          const u = ix[j] * 3, v = ix[j + 1] * 3, w = ix[j + 2] * 3;
          a += Math.abs((p[v] - p[u]) * (p[w + 2] - p[u + 2]) - (p[w] - p[u]) * (p[v + 2] - p[u + 2]));
        }
        return a;
      };
      expect(total(drawIndex!)).toBeCloseTo(total(index), 2);
      for (let j = 0; j < p.length / 3; j++) {
        const x = i * TILE + p[3 * j] + 1034, y = p[3 * j + 1], z = 972 - 7 * TILE - p[3 * j + 2];
        if (y < 32.1 || y > 32.7) continue;
        const r = Math.hypot(x / 21, z / 14.25), dark = area[j * 4 + 3];
        if (r < 0.94) expect(dark).toBe(0), open++;
        if (r > 1.3 && r < 1.7 && Math.abs(x) < 19 && Math.abs(z) < 25) expect(dark).toBeGreaterThan(150), shadow++;
      }
    }
    expect(count).toBeGreaterThan(100);
    expect(count).toBeLessThan(1000);
    expect(open).toBeGreaterThan(80);
    expect(shadow).toBeGreaterThan(80);
  });
});
