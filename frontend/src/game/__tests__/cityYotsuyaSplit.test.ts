import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, KIND, PROP, RUN, signalOf, TILE } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { STUFF } from '../city/mesh';
import { decodeParks, withParks } from '../city/parks';
import { withStations } from '../city/stations';
import { footing, markerAt, nose, signalAt, splitGrade, splitRail, verge, yotsuyaSplit } from '../city/yotsuyaSplitLot';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const sh = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const { h } = tileOf(sh, 11), original = sh.tiles[11]!, fresh = () => yotsuyaSplit(original, 384, 1280);
const cell = ([x, z]: number[]) => Math.floor(x / 100 * RASTER / TILE) + Math.floor(z / 100 * RASTER / TILE) * RASTER;

describe('the two ends of the Yotsuya 4-chome median', () => {
  it('requires the survey, both crossings and the adjoining stripes, without changing the source', () => {
    const old = structuredClone(original), tile = fresh();
    expect(tile).not.toBe(original);
    expect(yotsuyaSplit(original, 384, 1408)).toBe(original);
    expect(yotsuyaSplit(original, 512, 1280)).toBe(original);
    for (const changed of [tile, { ...original, bars: original.bars.slice(1) },
      { ...original, lines: original.lines.slice(1) }, { ...original, glyphs: [] }])
      expect(yotsuyaSplit(changed, 384, 1280)).toBe(changed);
    expect(tile.props.slice(0, -1)).toEqual(original.props);
    expect(tile.runs.slice(0, -2)).toEqual(original.runs);
    expect(tile.runs.slice(-2).map((v) => v.t)).toEqual([RUN.guard, RUN.hedge]);
    const q = tile.props.at(-1)!;
    expect([q.t, q.a, q.x, q.z]).toEqual([PROP.signal, 74, ...signalAt]);
    expect(signalOf(q.p)).toEqual({ controller: 345, arm: 3, phase: 0 });
    expect(tile.lines[5].pts.slice(0, 2)).toEqual(original.lines[5].pts.slice(0, 2));
    expect(tile.lines[8].pts.slice(-2)).toEqual(original.lines[8].pts.slice(-2));
    expect(original).toEqual(old);
  });

  it('keeps the new kerbs in their tile and all surveyed edges in both meshes', () => {
    const tile = fresh(), close = { ...tile, borders: straightened(tile.borders) };
    expect(close.borders.slice(-2)).toEqual([verge, nose]);
    for (const edge of [verge, nose]) {
      expect(edge.pts.every((v) => v > 0 && v < 100 * TILE)).toBe(true);
      for (const b of tile.bars.slice(5, 7)) {
        const a = b.a * Math.PI / 128;
        for (let i = 0; i < edge.pts.length; i += 2) {
          const u = (edge.pts[i] - b.x) * Math.sin(a) + (edge.pts[i + 1] - b.z) * Math.cos(a);
          expect(Math.abs(u)).toBeGreaterThan(b.l / 2 + 30);
        }
      }
    }
    expect(triangulate(close, h, letDown(close)).lost).toBe(0);
    expect(triangulate(tile, h, { fine: 14, coarse: 30, flat: true }).lost).toBe(0);
  });

  it('places the end of the guard rail in the adjacent avoidance raster', () => {
    const t = buildNear(sh, 15, () => .3)!;
    const [x, z, a, b] = splitRail.pts;
    let found = 0;
    for (let j = 0; j < t.stops.length; j += 6) {
      const seam = [x, z - 100 * TILE, a, b - 100 * TILE];
      if (seam.every((v, k) => Math.abs(v / 100 - t.stops[j + k]) < .0001)) found++;
    }
    expect(found).toBe(1);
  });

  for (const finer of [false, true]) it('puts one set of three lamps over the raised kerb, finer=' + finer, () => {
    const t = buildNear(sh, 11, () => .3, { tops: null, key: [0, 1, 0], depths: false, finer },
      undefined, true, true, finer, finer ? { roads } : undefined)!;
    for (const p of [signalAt, markerAt]) {
      expect(t.kinds[cell(p)] & 127).toBe(KIND.island);
      expect(t.raise[cell(p)]).toBe(17);
    }
    const pole = (v: number[]) => {
      const keys = [];
      for (let j = 0; j < t.posts.length; j += 4)
        if (Math.hypot(t.posts[j] - v[0] / 100, t.posts[j + 1] - v[1] / 100) < .015) keys.push(j / 4);
      expect(keys).toHaveLength(1);
      expect(t.feet[keys[0]]).toBeCloseTo((h.at(v[0], v[1]) + 17) / 100, 4);
      return t.posts.slice(4 * keys[0] + 2, 4 * keys[0] + 4);
    };
    expect(pole(signalAt)[1]).toBeGreaterThan(3);
    const warning = pole(markerAt);
    expect(warning[0]).toBeCloseTo(.192, 5);
    expect(warning[1]).toBeCloseTo(1.1, 5);
    const { look, position } = t.tall.attributes, a = look.array, p = position.array, found: number[] = [];
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] !== STUFF.signal || a[i] + (a[i + 1] >> 5) * 256 !== 345 || (a[i + 1] & 31) !== 1) continue;
      const j = i / 4 * 3;
      if (a[i + 2] === 33) {
        expect((p[j] + p[j + 6]) / 2).toBeCloseTo(125.27475, 4);
        expect((p[j + 1] + p[j + 7]) / 2).toBeCloseTo(38.50074, 4);
        expect((p[j + 2] + p[j + 8]) / 2).toBeCloseTo(112.01220, 4);
      }
      found.push(a[i + 2]);
    }
    expect(found).toEqual([1, 30, 33, 62, 65, 94]);

    const s = splitRail.pts;
    for (let i = 2; i < s.length - 2; i += 2) {
      let count = 0;
      for (let j = 0; j < t.stops.length; j += 6) {
        if (s.slice(i, i + 4).every((v, k) => Math.abs(v / 100 - t.stops[j + k]) < .0001)) count++;
      }
      expect(count).toBe(1);
    }
    const grade = splitGrade((x, z) => (h.at(100 * x, 100 * z) + 17) / 100);
    for (const [x, z] of footing.slice(0, 2)) expect(grade(x, z)).toBeCloseTo(33.20502, 2);
  });
});
