import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { decodeSheet, KIND, PER, SHEET, TILE } from '../city/format';
import { Walls } from '../city/houses';
import { Solids, Wires, type Buffers } from '../city/mesh';
import { addRun, type StreetOut } from '../city/street';
import { addFlowerBed, flowerBed } from '../city/tochoBeds';
import { PITCH, plazaPaving } from '../city/tochoPaving';
import { PLAZA } from '../city/tochoStone';

function tile(kind: number, x: number, z: number, far = false) {
  const g: Buffers = { attributes: {
    position: { array: Float32Array.of(0, 34.1, 0, TILE, 35.1, 0, TILE, 37.1, TILE, 0, 36.1, TILE), size: 3 },
    normal: { array: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), size: 3 },
    area: { array: Uint8Array.from([kind, 0, 0, 0, kind, 0, 0, 0, kind, 0, 0, 0, kind, 0, 0, 0]), size: 4 },
  }, index: Uint16Array.of(0, 2, 1, 0, 3, 2) };
  if (!far) g.attributes.at = { array: new Float32Array(8), size: 2 };
  plazaPaving(g, [x, z], 4);
  return g;
}

describe('the paving and flower beds of the Assembly plaza', () => {
  it('cuts every spoke and ring into the existing triangles, even over tile boundaries', () => {
    expect(tile(KIND.tiled, -1408, 1024).drawIndex).toBeUndefined();
    expect(tile(KIND.road, -1664, 1024).drawIndex).toBeUndefined();
    const spokes = new Set<number>();
    const { dx, dz } = PLAZA;
    let worst = 0, nearest = Infinity, vertices = 0;
    for (const X of [-1664, -1536]) for (const Z of [1024, 1152]) {
      const g = tile(KIND.tarred, X, Z);
      const a = g.attributes.area.array, p = g.attributes.position.array, uv = g.attributes.at.array;
      expect(g.index).toEqual(Uint16Array.of(0, 2, 1, 0, 3, 2));
      expect(a.length / 4).toBe(p.length / 3);
      expect(uv.length / 2).toBe(p.length / 3);
      for (let i = 0; i < p.length / 3; i++) {
        const x = p[3 * i], z = p[3 * i + 2];
        worst = Math.max(worst, Math.abs(p[3 * i + 1] - (34.1 + (x + 2 * z) / TILE)));
        if (a[4 * i] !== KIND.tiled) continue;
        const u = X + x - PLAZA.x, v = Z + z - PLAZA.z;
        const east = u * dx + v * dz, south = v * dx - u * dz;
        nearest = Math.min(nearest, east);
        if (uv[2 * i + 1] === 2.5 / 8) {
          const t = Math.atan2(south, east) / PITCH;
          spokes.add(Math.round(t));
          vertices++;
        }
      }
      const f = g.drawIndex!;
      let area = 0, wrong = 0;
      for (let j = 0; j < f.length; j += 3) {
        const a = f[j] * 3, b = f[j + 1] * 3, c = f[j + 2] * 3;
        const d = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
        area += d / 2;
        if (d < -1e-5) wrong++;
      }
      expect(wrong).toBe(0);
      expect(area).toBeCloseTo(TILE * TILE, 2);
    }
    expect(worst).toBeLessThan(.00001);
    expect(nearest).toBeGreaterThan(6.35);
    expect(vertices).toBeGreaterThan(350);
    expect([...spokes].sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => i - 15));
    expect(180 * PITCH / Math.PI).toBeCloseTo(5.474, 2);
  });
  it('draws the forecourt across the near and distant sheets and keeps measured ground heights and area', () => {
    const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-4_2.bin')));
    const far = buildFar(sheet, () => .4, false).ground;
    const { area, tile, position } = far.attributes;
    const visible = (kind: number) => far.index.filter(i => tile.array[4 * i] === 3 && area.array[4 * i] === kind
      && position.array[3 * i] >= 465 && position.array[3 * i + 2] > 76).length;
    expect(visible(KIND.tiled)).toBeGreaterThan(120);
    expect(visible(KIND.lot)).toBeGreaterThan(120);
    const bank = new Set<number>();
    for (const i of far.index) {
      if (area.array[4 * i] !== KIND.green) continue;
      const x = position.array[3 * i] - 2048 - PLAZA.x, z = position.array[3 * i + 2] + 1024 - PLAZA.z;
      const e = x * PLAZA.dx + z * PLAZA.dz, s = z * PLAZA.dx - x * PLAZA.dz;
      if (e < 3 || e > 8.5 || Math.abs(s) > 53) continue;
      if (Math.abs(e - 3.5) < .001 || Math.abs(e - 8) < .001) bank.add(i);
    }
    expect(bank.size).toBeGreaterThan(25);
    for (const finer of [false, true]) {
      const near = buildNear(sheet, 3, () => .4, { tops: null, key: [0, 1, 0], depths: false, finer })!;
      const g = near.ground, p = g.attributes.position.array;
      const sum = (list: Uint16Array | Uint32Array) => {
        let area = 0, volume = 0;
        for (let j = 0; j < list.length; j += 3) {
          const a = list[j] * 3, b = list[j + 1] * 3, c = list[j + 2] * 3;
          const d = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
          area += d / 2;
          volume += d * (p[a + 1] + p[b + 1] + p[c + 1]) / 6;
        }
        return { area, volume };
      };
      const a = sum(g.index), b = sum(g.drawIndex!);
      expect(Math.abs(b.area - a.area)).toBeLessThan(.01);
      expect(Math.abs(b.volume - a.volume)).toBeLessThan(.1);
      expect(g.index.subarray(g.index.length - near.solid).every(i => i < near.points)).toBe(true);
      expect(g.drawIndex!.every(i => i < p.length / 3)).toBe(true);
    }
  });

  it('keeps every surveyed contact while lowering the green perimeter to the curb and flowers', () => {
    const street = (planted: boolean): StreetOut => ({
      tall: new Solids(), low: new Solids(), faces: new Walls(), wires: new Wires(), boards: { guides: [], plates: [] },
      lamps: [], posts: [], planted,
    });
    const flat = () => 35;
    for (const planted of [true, false]) {
      const before = street(planted), after = street(planted);
      let beds = 0;
      for (const i of [-4, -3]) {
        const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/' + i + '_2.bin')));
        for (const [k, cell] of sheet.tiles.entries()) for (const r of cell?.runs ?? []) {
          const corner: [number, number] = [i * SHEET + k % PER * TILE, 2 * SHEET + Math.floor(k / PER) * TILE];
          if (!flowerBed(r, corner)) continue;
          expect(flowerBed(r, [0, 0])).toBe(false);
          addRun(before, r, flat, ++beds);
          addFlowerBed(after, r, flat, beds);
        }
      }
      expect(beds).toBe(30);
      expect(after.posts).toEqual(before.posts);
      const high = (o: StreetOut) => Math.max(...o.low.pos.out.filter((_, i) => i % 3 === 1)) - flat();
      expect(high(before)).toBeGreaterThan(1);
      expect(high(after)).toBeLessThan(.62);
      expect(high(after)).toBeGreaterThan(.42);
      expect((after.low.index.n + after.tall.index.n - before.low.index.n) / 3).toBeLessThan(3750);
    }
  });
});
