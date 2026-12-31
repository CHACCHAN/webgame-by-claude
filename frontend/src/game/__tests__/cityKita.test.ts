import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSheet, SHEET } from '../city/format';
import { tileOf } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { kitaTower } from '../city/kitaPlan';
import { FINE, rasterOf } from '../city/light';
import { Solids, STUFF, type Buffers } from '../city/mesh';
import { withStations } from '../city/stations';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin'))));
const { h } = tileOf(sheet, 9), buildings = sheet.tiles[9]!.buildings;
const land = { kind: () => 3, y: (x: number, z: number) => h.at(100 * x, 100 * z) / 100 };
const corner = [-1408, 768] as const;

function model(i: number, near: boolean, ordinary = false) {
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
    glows: [], stops: [], names: new Map(), corner: ordinary ? undefined : corner };
  addBuilding(o, buildings[i], h, .3, near ? land : null);
  return { mesh: o.solids.buffers(), low: o.low.buffers(), walls: o.walls.count, stops: o.stops,
    names: o.names, glows: o.glows };
}

// Each oriented edge of the shell must meet its reverse once. A flipped
// reveal, missing return or displaced point on a gable breaks the pair.
function checkShell({ attributes, index }: Buffers) {
  const p = attributes.position.array, down = Math.min(...p.filter((_, i) => i % 3 === 1));
  const open = new Set<string>();
  for (let k = 0; k < index.length; k++) {
    const a = index[k] * 3, b = index[k + (k % 3 === 2 ? -2 : 1)] * 3;
    if (p[a + 1] === down && p[b + 1] === down) continue;
    const u = p.slice(a, a + 3).join(','), v = p.slice(b, b + 3).join(',');
    if (u === v || open.has(u + '/' + v)) throw Error('Duplicate edge at ' + u);
    if (!open.delete(v + '/' + u)) open.add(u + '/' + v);
  }
  expect([...open]).toEqual([]);
}

// Intersect a vertical line with the actual surface, independently of
// the raster's plan. Both halves of a twisted fold must count.
function hit({ attributes, index }: Buffers, x: number, z: number) {
  const p = attributes.position.array;
  const edge = (a: number, b: number) => (p[a] - x) * (p[b + 2] - z) - (p[b] - x) * (p[a + 2] - z);
  let y = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
    const u = edge(b, c), v = edge(c, a), w = edge(a, b), area = u + v + w;
    if (area < -1e-7 && Math.max(u, v, w) <= 1e-7)
      y = Math.max(y, (u * p[a + 1] + v * p[b + 1] + w * p[c + 1]) / area);
  }
  return y;
}

describe('Kita-dori, the folded hoods below the ring', () => {
  it('checks the corner, all four surveyed points and both heights', () => {
    const found: number[] = [];
    buildings.forEach((b, i) => {
      const p = b.ring.map(v => v / 100), y = b.base / 10, h = b.height / 10;
      if (!kitaTower(corner, p, y, h)) return;
      found.push(i);
      expect(kitaTower([-1280, 768], p, y, h)).toBeUndefined();
      expect(kitaTower([-1408, 640], p, y, h)).toBeUndefined();
      expect(kitaTower(corner, p, y + .1, h)).toBeUndefined();
      expect(kitaTower(corner, p, y, h - .1)).toBeUndefined();
      for (let k = 0; k < p.length; k++) {
        const moved = p.slice();
        moved[k] -= .01;
        expect(kitaTower(corner, moved, y, h)).toBeUndefined();
      }
    });
    expect(found).toEqual([2, 3]);
  });

  it('keeps the original four stops each and closes the same shell near and far', () => {
    for (const i of [2, 3]) {
      const near = model(i, true), old = model(i, true, true), far = model(i, false);
      expect(near.stops).toHaveLength(4 * 6);
      expect(near.stops).toEqual(old.stops);
      expect(far.stops).toHaveLength(0);
      expect(near.glows).toEqual(old.glows);
      expect(near.names).toEqual(old.names);
      expect(near.walls + far.walls).toBe(0);
      expect(near.mesh).toEqual(far.mesh);
      expect(near.low.index.length).toBeGreaterThan(0);
      expect(far.low.index).toHaveLength(0);
      expect((near.low.index.length + near.mesh.index.length) / 3).toBeLessThan(210);
      checkShell(near.mesh);
      const y = near.mesh.attributes.position.array.filter((_, j) => j % 3 === 1);
      expect(Math.max(...y)).toBeCloseTo(46.14, 4);
    }
  });

  it('keeps the entire recess and the folded blade edges under the pitched cap', () => {
    for (const i of [2, 3]) {
      const { mesh, low } = model(i, true);
      const distances = (m: Buffers, stuff: number) => {
        const { look, position } = m.attributes, p = position.array, gap = [];
        for (let k = 0; k < p.length / 3; k++) {
          if (look.array[k * 4 + 3] === stuff)
            gap.push(hit(mesh, p[k * 3], p[k * 3 + 2]) - p[k * 3 + 1]);
        }
        return gap;
      };
      const back = distances(mesh, STUFF.paint), blades = distances(low, STUFF.metal);
      expect(back.length).toBe(4);
      expect(blades.length).toBe((12 * 2 + 2 * 3) * 4);
      expect(Math.min(...back, ...blades)).toBeGreaterThan(.05);
    }
  });

  it('sets a flat back behind the blades, including their centre at the diagonal', () => {
    for (const i of [2, 3]) {
      const { mesh, low } = model(i, true);
      const points = (m: Buffers, stuff: number) => {
        const p = m.attributes.position.array, l = m.attributes.look.array;
        const out: number[][] = [];
        for (let j = 0; j < p.length; j += 3) {
          if (l[j / 3 * 4 + 3] === stuff) out.push([p[j], p[j + 1], p[j + 2]]);
        }
        return out;
      };
      const [a, b, c, d] = points(mesh, STUFF.paint);
      const u = b.map((x, j) => x - a[j]), v = c.map((x, j) => x - a[j]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const dist = (p: number[]) => n.reduce((s, x, j) => s + (p[j] - a[j]) * x, 0) / Math.hypot(...n);
      expect(n[1]).toBeLessThan(0);
      expect(Math.abs(dist(d))).toBeLessThan(1e-5);
      const clearance = points(low, STUFF.metal).map(dist);
      // The upright dividers meet the back. The blades must stay clear.
      expect(Math.min(...clearance)).toBeGreaterThan(-1e-5);
      expect(Math.min(...clearance.slice(0, 12 * 2 * 4))).toBeGreaterThan(.006);
    }
  });

  it('samples each roof and its shoulders only at the six covered cells, never lowering adjacent roofs', () => {
    const n = SHEET / FINE, a = model(2, false).mesh, b = model(3, false).mesh;
    const only = structuredClone(sheet), without = structuredClone(sheet);
    only.tiles[9]!.buildings = buildings.slice(2, 4);
    without.tiles[9]!.buildings.splice(2, 2);
    const high = structuredClone(only);
    high.tiles[9]!.buildings.unshift({ ...buildings[2], height: 240 });
    for (const bare of [false, true]) {
      const before = rasterOf(without, bare), after = rasterOf(sheet, bare), taller = rasterOf(high, bare);
      const mask = new Set<number>();
      for (let z = 31; z < 51; z += FINE) for (let x = 29; x < 47; x += FINE) {
        const i = Math.floor((z + 256) / FINE) * n + Math.floor((x + 128) / FINE);
        const e = hit(a, x, z), w = hit(b, x, z), y = Math.max(e, w);
        expect(e * w).toBe(0);
        if (y) mask.add(i);
        expect(after[i]).toBeCloseTo(Math.max(before[i], y), 4);
        expect(taller[i]).toBeCloseTo(e ? 60.2 : w, 4);
      }
      expect(mask.size).toBe(6);
      let outside = 0;
      for (let i = 0; i < after.length; i++) if (!mask.has(i) && before[i] !== after[i]) outside++;
      expect(outside).toBe(0);
    }
  });
});
