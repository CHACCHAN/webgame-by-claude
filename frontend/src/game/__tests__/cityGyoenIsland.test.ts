import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { RASTER, STEPS, buildNear } from '../city/build';
import { decodeRoads, decodeSheet, KIND } from '../city/format';
import { layIsland } from '../city/gyoenIsland';
import * as island from '../city/gyoenIslandLot';
import { tileOf, triangulate, upAt } from '../city/ground';
import { decodeParks, withParks } from '../city/parks';
import { Layer, MARK } from '../city/paving';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const sh = decodeSheet(read('-1_2')), { tile: raw, h } = tileOf(sh, 5), tile = raw!;
const { gyoenIsland, islandRail } = island;
const own = () => structuredClone(tile);

describe('御苑通り, the break between both zebra crossings', () => {
  it('requires both original bars, the closed island and the sign, only at this corner', () => {
    expect(gyoenIsland(-384, 1152, tile)).toBe(true);
    expect(gyoenIsland(-256, 1152, tile)).toBe(false);
    expect(gyoenIsland(-384, 1280, tile)).toBe(false);
    for (const i of [1, 4]) for (const field of ['level', 'x', 'z', 'a', 'w', 'l'] as const) {
      const t = own();
      t.bars[i][field]++;
      expect(gyoenIsland(-384, 1152, t)).toBe(false);
    }
    for (const i of tile.borders[108].pts.keys()) {
      const t = own();
      t.borders[108].pts[i]++;
      expect(gyoenIsland(-384, 1152, t)).toBe(false);
    }
    const t = own();
    t.props[22].x++;
    expect(gyoenIsland(-384, 1152, t)).toBe(false);
  });

  it('stops short of both painted crossings, with a straight unbroken row on the road level', () => {
    for (const pictured of [false, true]) {
      const l = new Layer(triangulate(tile, h), (x, z) => upAt(h, x, z));
      layIsland(l, pictured);
      const area = new Map<number, number>();
      for (let i = 0; i < l.index.length; i += 3) {
        const [a, b, c] = l.index.slice(i, i + 3).map((j) => 3 * j);
        const x = l.pos[a], z = l.pos[a + 2], mark = l.area[4 * a / 3 + 1];
        const size = ((l.pos[c] - x) * (l.pos[b + 2] - z) - (l.pos[c + 2] - z) * (l.pos[b] - x)) / 2;
        expect(size).toBeGreaterThanOrEqual(-1e-9);
        area.set(mark, (area.get(mark) ?? 0) + size);
      }
      // Shoelace areas of the survey and the adjoining low apron.
      expect(area.get(MARK.none)).toBeCloseTo(19.2569 + 11.1381, 2);
      expect(area.get(MARK.guide)).toBeCloseTo(.3 * 1.8, 2);
      expect(area.get(MARK.warn)).toBeCloseTo((3.3 + 2.7) * .6, 2);
      expect(area.get(MARK.white)).toBeCloseTo(.44 * (13.07 + 9.47), 2);
      for (let i = 0; i < l.pos.length / 3; i++) {
        const x = l.pos[3 * i], z = l.pos[3 * i + 2], mark = l.area[4 * i + 1];
        if (mark === MARK.kerb || (mark === MARK.none && l.at[2 * i + 1] === .5 / 8)) continue;
        let inside = 0;
        for (const b of [tile.bars[1], tile.bars[4]]) {
          const a = b.a * Math.PI / 128, stripes = Math.floor((b.w + 45) / 90);
          const along = Math.abs((b.x - 100 * x) * Math.cos(a) - (b.z - 100 * z) * Math.sin(a));
          const end = along - ((stripes - 1) * 90 + 49) / 2;
          if (mark !== MARK.white) expect(end).toBeGreaterThan(10);
          else if (end < 0) inside++;
        }
        if (mark === MARK.white) {
          expect(inside).toBe(1);
          const u = (x - 69.42) * Math.cos(island.islandHeading) - (z - 41.01) * Math.sin(island.islandHeading);
          expect(Math.abs(u + .9)).toBeLessThanOrEqual(.22001);
        }
        if (mark === MARK.guide || mark === MARK.warn || mark === MARK.white) expect(l.area[4 * i]).toBe(KIND.road);
        if (mark === MARK.none) expect(l.at[2 * i + 1]).toBe((pictured ? 7.5 : 3.5) / 8);
      }
    }
  });

  it('adds the three uprights and two span contacts on the surveyed kerb without moving other street objects', () => {
    const build = (finer: boolean) => buildNear(withParks(decodeSheet(read('-1_2')), parks), 5, () => .3,
      { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;
    const same = (left: ArrayBufferView, right: ArrayBufferView) =>
      Buffer.compare(Buffer.from(left.buffer, left.byteOffset, left.byteLength), Buffer.from(right.buffer, right.byteOffset, right.byteLength));
    for (const finer of [false, true]) {
      const next = build(finer);
      const skip = vi.spyOn(island, 'gyoenIsland').mockReturnValue(false);
      try {
        const old = build(finer);
        expect(next.posts.length).toBe(old.posts.length + 20);
        expect(next.feet.length).toBe(old.feet.length + 5);
        expect(next.little.index.length).toBeGreaterThan(old.little.index.length);
        expect(next.ground.index.length).toBeGreaterThan(old.ground.index.length);
        expect(next.solid).toBe(old.solid);
        expect(next.points).toBe(old.points);
        expect(same(next.ground.index.subarray(-next.solid), old.ground.index.subarray(-old.solid))).toBe(0);
        const vertices = (t: typeof old) => t.ground.attributes.position.array.subarray(0, 3 * t.points);
        expect(same(vertices(next), vertices(old))).toBe(0);
        for (const field of ['stops', 'loose', 'kinds', 'raise', 'lamps', 'things', 'fronts'] as const) {
          expect(same(old[field]!, next[field]!), field).toBe(0);
        }
        expect(same(old.posts, next.posts.subarray(0, old.posts.length))).toBe(0);
        expect(same(old.feet, next.feet.subarray(0, old.feet.length))).toBe(0);
        for (let j = 0; j < 5; j++) {
          const [x, z, r, height] = next.posts.slice(old.posts.length + 4 * j, old.posts.length + 4 * j + 4);
          const dx = x - 69.7, dz = z - 43.03, edge = Math.hypot(6, 3.07);
          expect((6 * dx + 3.07 * dz) / edge).toBeCloseTo(.67 + j * .41, 5);
          expect((3.07 * dx - 6 * dz) / edge).toBeCloseTo(.68, 5);
          if (j % 2 === 0) expect(Math.hypot(islandRail[j / 2][0] - x, islandRail[j / 2][1] - z)).toBeLessThan(1e-5);
          expect(r).toBeCloseTo(.14, 5);
          expect(height).toBeCloseTo(.875, 5);
          const cell = Math.floor(x * 2) + Math.floor(z * 2) * RASTER;
          expect(next.kinds[cell] & ~STEPS).toBe(KIND.tarred);
          expect(next.raise[cell]).toBe(4);
        }
      } finally {
        skip.mockRestore();
      }
    }
  });
});
