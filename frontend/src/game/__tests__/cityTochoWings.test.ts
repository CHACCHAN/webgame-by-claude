import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSheet, PER, type Building } from '../city/format';
import { Heights } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { area2, Solids, type Buffers } from '../city/mesh';
import { withStations } from '../city/stations';
import { wingOf } from '../city/tochoWings';

const sections = [-4, -3].flatMap(i => {
  const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/' + i + '_2.bin'))));
  return sheet.tiles.flatMap((tile, k) => (tile?.buildings ?? []).flatMap((b, j) => {
    const wing = wingOf(b);
    return wing ? [{ sheet, k, b, wing, address: [i, k, j] }] : [];
  }));
});

function model({ sheet, k, b }: typeof sections[number], near: boolean) {
  const h = new Heights(sheet, k % PER, Math.floor(k / PER));
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addBuilding(o, b, h, .4, near ? { y: (x, z) => h.at(100 * x, 100 * z) / 100, kind: () => 0 } : null);
  return { panes: o.walls.buffers(), solid: o.solids.buffers(), stops: o.stops };
}

// Intersect the actual triangles in an outward normal section of a
// surveyed edge. Only count a hit on the face towards the plaza.
function covers(parts: Buffers[], b: Building, edge: number, t: number, y: number) {
  const p = b.ring, k = edge * 2, j = (k + 2) % p.length;
  const u = p[j] - p[k], v = p[j + 1] - p[k + 1], length = Math.hypot(u, v);
  const x = (p[k] + u * t) / 100, z = (p[k + 1] + v * t) / 100;
  for (const { attributes, index } of parts) {
    const a = attributes.position.array;
    const along = (i: number) => ((a[i] - x) * u + (a[i + 2] - z) * v) / length;
    const across = (i: number) => ((a[i] - x) * v - (a[i + 2] - z) * u) / length;
    for (let i = 0; i < index.length; i += 3) {
      const A = index[i] * 3, B = index[i + 1] * 3, C = index[i + 2] * 3;
      const h = a[A + 1] - y, H = a[B + 1] - y, Y = a[C + 1] - y;
      if (Math.min(h, H, Y) > 0 || Math.max(h, H, Y) < 0) continue;
      const l = along(A), m = along(B), n = along(C);
      const r = m * Y - H * n, s = n * h - Y * l, q = l * H - h * m;
      const d = r + s + q;
      if (d > -1e-7 || Math.max(r, s, q) > 1e-5) continue;
      const delta = (r * across(A) + s * across(B) + q * across(C)) / d;
      if (delta >= -.01 && delta <= .32) return true;
    }
  }
  return false;
}

describe('the four sections enclosing Tocho plaza', () => {
  it('checks the surveyed outlines and roof heights before drawing', () => {
    expect(sections.map(s => s.address)).toEqual([[-4, 3, 1], [-4, 3, 4], [-4, 7, 12], [-3, 4, 2]]);
    for (const { b } of sections) {
      const replacement = structuredClone(b);
      replacement.ring[replacement.ring.length - 1]++;
      expect(wingOf(replacement)).toBeUndefined();
      replacement.ring = b.ring;
      replacement.roofs[0].y[0]--;
      expect(wingOf(replacement)).toBeUndefined();
    }
  });
  for (const near of [false, true]) {
    it('keeps each triplet continuous around corners and closes the roof and jambs ' + (near ? 'near' : 'far'), () => {
      let cost = 0, count = 0;
      for (const section of sections) {
        const { b, wing } = section, { panes, solid, stops } = model(section, near);
        const p = solid.attributes.position.array, h = (353 + wing.floor) / 10;
        let area = 0;
        for (let i = 0; i < solid.index.length; i += 3) {
          const a = solid.index[i] * 3, c = solid.index[i + 1] * 3, d = solid.index[i + 2] * 3;
          if (Math.max(Math.abs(p[a + 1] - h), Math.abs(p[c + 1] - h), Math.abs(p[d + 1] - h)) > .001) continue;
          area += ((p[c + 2] - p[a + 2]) * (p[d] - p[a]) - (p[c] - p[a]) * (p[d + 2] - p[a + 2])) / 2;
        }
        expect(area).toBeCloseTo(area2(b.ring) / 20000, 2);
        expect(stops).toHaveLength(near ? b.walls.length * 6 : 0);
        if (near) for (let i = 0; i < b.walls.length; i++)
          expect(stops.slice(i * 6, i * 6 + 4)).toEqual([0, 1, 2, 3].map(k => b.ring[(2 * i + k) % b.ring.length] / 100));
        for (const part of [panes, solid]) {
          cost += part.index.length / 3;
          expect(part.attributes.position.array.every(Number.isFinite)).toBe(true);
        }
        const { face, wall } = panes.attributes;
        const widths = new Map<number, number>();
        for (let i = 0; i < face.array.length; i += 16) {
          if (Math.abs(wall.array[i + 3] - 6.05) > .001) continue;
          const seed = face.array[i + 1], u = wall.array[i], v = wall.array[i + 4], length = wall.array[i + 2];
          expect(face.array[i + 2] % 512).toBe(3);
          expect(u).toBeCloseTo(widths.get(seed) ?? 0, 4);
          expect(v).toBeLessThanOrEqual(length + .0001);
          widths.set(seed, v);
        }
        expect(widths.size).toBe(wing.groups);
        for (const width of widths.values()) expect(width).toBeGreaterThan(5.4);
        count += widths.size;
        const n = b.walls.length;
        for (let i: number = wing.right; i !== wing.left; i = (i + 1) % n)
          for (const t of [.005, .53, .995]) for (const y of [37.3, 41.5, 46.2, 48, 51.2, 54, 56.8, 59.3, 62.85])
            expect(covers([solid, panes], b, i, t, y), [wing.seed, i, t, y].join('/')).toBe(true);
      }
      expect(count).toBe(26);
      expect(cost).toBeLessThan(near ? 9000 : 3100);
    });
  }
});
