import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, decodeTops, KIND, LEVEL, PROP, TILE, TREE } from '../city/format';
import { tileOf } from '../city/ground';
import * as lots from '../city/gyoenDisplayLot';
import { STUFF } from '../city/mesh';
import { decodeParks, withParks } from '../city/parks';
import { STREET_TREES, THING } from '../city/planting';
import { SHINJUKU_LAND } from '../city/shinjuku';
import { withStations } from '../city/stations';
import { yotsuyaCurb } from '../city/yotsuyaCurbLot';
import { splitRail, yotsuyaSplit } from '../city/yotsuyaSplitLot';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const sh = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const x0 = 384;
const cell = (x: number, z: number) => Math.floor(x * RASTER / TILE) + RASTER * Math.floor(z * RASTER / TILE);
const buffer = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);

describe('the two Gyoen approaches at Yotsuya', () => {
  it('requires both the original road and the corrected island on the outbound side', () => {
    const raw = sh.tiles[11]!, split = yotsuyaSplit(raw, x0, 1280);
    for (const t of [raw, split, yotsuyaCurb(raw, x0, 1280)])
      expect(lots.displayLot(x0, 1280, t)).toBeUndefined();
  });

  it('keeps the two island legs off the guard pipe and out of the plates', () => {
    // At this end of the handrail the post list by itself misses
    // collisions with the horizontal tubes between supports.
    const { masts } = lots.outbound;
    const [ax, az, bx, bz] = splitRail.pts.slice(-4).map((v) => v / 100);
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    for (const [x, z, r] of [masts[1], masts[4]]) {
      const s = ((x - ax) * dx + (z - az) * dz) / len;
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThan(len);
      const side = Math.abs((x - ax) * dz - (z - az) * dx) / len;
      expect(side - r - .026).toBeGreaterThan(.035);
    }
    for (const [x, z] of masts.slice(4)) for (const [a, b, r] of masts.slice(0, 4)) {
      const along = (4 * (a - x) - (b - z)) / Math.sqrt(17);
      const across = Math.abs((a - x) + 4 * (b - z)) / Math.sqrt(17);
      const distance = Math.hypot(Math.max(0, across - .321), Math.max(0, Math.abs(along - .122) - .05));
      expect(distance - r).toBeGreaterThan(.04);
    }
  });

  for (const k of [11, 15]) {
    const north = k === 11, z0 = north ? 1280 : 1408;
    const lot = north ? lots.outbound : lots.inbound;
    const t = yotsuyaCurb(yotsuyaSplit(sh.tiles[k]!, x0, z0), x0, z0);
    const { h } = tileOf(sh, k);
    it('checks both kerbs and the occupied feet on tile ' + k, () => {
      expect(lots.displayLot(x0, z0, t)).toBe(lot);
      expect(lots.displayLot(x0 + TILE, z0, t)).toBeUndefined();
      expect(lots.displayLot(x0, z0 - TILE, t)).toBeUndefined();
      expect(lots.displayLot(x0, z0, { ...t, lines: [] })).toBeUndefined();
      expect(lots.displayLot(x0, z0, { ...t, borders: [] })).toBeUndefined();
      for (const [x, z] of lot.masts) {
        const occupied = { ...t.props[0], x: x * 100, z: z * 100, level: LEVEL.ground };
        expect(lots.displayLot(x0, z0, { ...t, props: [...t.props, occupied] })).toBeUndefined();
      }
    });

    for (const finer of [false, true]) it('preserves the approach and the lights on tile ' + k + ', finer=' + finer, () => {
      const dir = finer ? SHINJUKU_LAND.moonDir : SHINJUKU_LAND.dawnSun!;
      const lit = { tops: decodeTops(read('tops')), key: dir.map((v) => v / Math.hypot(...dir)), depths: true, finer };
      const make = () => buildNear(sh, k, () => .3, lit, undefined, true, true, finer, finer ? { roads } : undefined)!;
      const data = make();
      const hide = vi.spyOn(lots, 'displayLot').mockImplementation(() => undefined);
      let old;
      try {
        old = make();
      } finally {
        hide.mockRestore();
      }
      for (const key of ['lamps', 'feet', 'posts', 'stops', 'things', 'raise', 'kinds'] as const) {
        const prior = buffer(old[key]);
        expect(buffer(data[key]).subarray(0, prior.length).equals(prior), key).toBe(true);
      }
      expect(data.loose).toEqual(old.loose);
      expect(data.sights).toEqual(old.sights);
      expect(data.depths).toEqual(old.depths);
      expect(data.light.shade).toEqual(old.light.shade);
      expect(buffer(data.ground.index).equals(buffer(old.ground.index))).toBe(true);
      for (const [key, attrib] of Object.entries(data.ground.attributes))
        expect(buffer(attrib.array).equals(buffer(old.ground.attributes[key].array)), key).toBe(true);
      expect(data.stops.length - old.stops.length).toBe(north ? 0 : 4 * 6);
      expect(data.posts.length - old.posts.length).toBe(4 * lot.masts.length);
      expect(data.feet.length - old.feet.length).toBe(lot.masts.length);
      for (const [i, [x, z, r]] of lot.masts.entries()) {
        const j = old.posts.length + 4 * i, c = cell(x, z);
        expect(data.kinds[c] & 127).toBe(!north ? KIND.tarred : i === 0 || i === 2 ? KIND.pavement : KIND.island);
        expect(data.posts[j]).toBeCloseTo(x, 4);
        expect(data.posts[j + 1]).toBeCloseTo(z, 4);
        expect(data.posts[j + 2]).toBeCloseTo(r, 5);
        expect(data.posts[j + 3]).toBeGreaterThan(4);
        expect(data.feet[j / 4]).toBeCloseTo((h.at(x * 100, z * 100) + data.raise[c]) / 100, 4);
        let free = Infinity;
        for (let l = 0; l < j; l += 4)
          free = Math.min(free, Math.hypot(x - data.posts[l], z - data.posts[l + 1]) - r - data.posts[l + 2]);
        expect(free).toBeGreaterThan(.2);
      }

      const a = data.things;
      expect(a.length - old.things.length).toBe(north ? 0 : 52 * THING);
      if (lot.bank) {
        const [x, z, A, B] = lot.bank, shrub = STREET_TREES[TREE.shrub];
        for (let j = old.things.length; j < a.length; j += THING) {
          expect(a[j]).toBe(PROP.tree);
          expect(Math.floor(a[j + 5] / 8)).toBe(TREE.shrub);
          const d = Math.abs((a[j + 1] - x) * (B - z) - (a[j + 3] - z) * (A - x)) / Math.hypot(A - x, B - z);
          const reach = shrub.reach * a[j + 6] * a[j + 7];
          expect(d + reach).toBeLessThan(.76);
          // The square pedestrian sign starts at 35.822 m and faces east.
          // Keep shoots on the approach below the view of its lower edge.
          const inFront = a[j + 1] + reach > lot.masts[1][0];
          expect(a[j + 2] + a[j + 6] * shrub.tall).toBeLessThan(inFront ? 35.45 : 36.53);
        }
      }
      const { normal, position, look } = data.tall.attributes;
      let facingWest = 0, overhead = Infinity;
      const disks = lot.masts.slice(north ? 4 : 1).flatMap(([x, z]) =>
        (north ? [37.17, 36.206] : [38.31, 37.16]).map((height) => ({ x, z, height, us: [] as number[] })));
      for (let i = old.tall.attributes.position.array.length / 3; i < position.array.length / 3; i++) {
        const x = position.array[i * 3], y = position.array[i * 3 + 1], z = position.array[i * 3 + 2];
        if (!(x > 0 && x < TILE && z > 0 && z < TILE && y > 32 && y < 41)) throw Error('outside ' + [x, y, z]);
        // Use the paved outline. The median runs at an angle, and
        // an axis-aligned rectangle includes the near sign's corners.
        if ((data.kinds[cell(x, z)] & 127) === KIND.road) {
          if (y < 37.9) throw Error('clearance ' + [x, y, z]);
          overhead = Math.min(overhead, y);
        }
        if (look.array[i * 4 + 3] !== STUFF.paint) continue;
        if (normal.array[i * 4] < -120 && y > 38) facingWest++;
        if (normal.array[i * 4] > 120) for (const d of disks) {
          const a = x - d.x, b = z - d.z, u = (-a - 4 * b) / Math.sqrt(17);
          const depth = (4 * a - b) / Math.sqrt(17);
          if (Math.abs(depth - .147) < .001 && Math.abs(y - d.height) < .42 && Math.abs(u) < .42) d.us.push(u);
        }
      }
      expect(overhead).toBeGreaterThan(37.9);
      expect(overhead).toBeLessThan(39);
      for (const { us } of disks) {
        expect(us.length).toBeGreaterThan(18);
        expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(north ? .642 : .808, 2);
      }
      if (north) expect(facingWest).toBeGreaterThan(1200);
    });
  }
});
