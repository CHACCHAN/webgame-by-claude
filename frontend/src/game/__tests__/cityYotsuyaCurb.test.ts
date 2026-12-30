import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { buildFar, buildNear, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, decodeTops, KIND, PROP, TILE, TREE, type CityIndex, type Sheet } from '../city/format';
import { tileOf, triangulate, type Mesh2 } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { STUFF } from '../city/mesh';
import { decodeParks, withParks } from '../city/parks';
import { MARK } from '../city/paving';
import { Places } from '../city/people/places';
import { Cast } from '../city/people/schedule';
import { SHINJUKU_LAND } from '../city/shinjuku';
import { withStations } from '../city/stations';
import { LevelCrossings, levelCrossings } from '../city/traffic/crossings';
import { railways } from '../city/traffic/rails';
import { RELEASED } from '../release';
import * as lot from '../city/yotsuyaCurbLot';
import { STREET_TREES, THING } from '../city/planting';
import { crossing, crowns, curb, planting, refuge, signposts, wall, yotsuyaCurb } from '../city/yotsuyaCurbLot';
import { nose, yotsuyaSplit } from '../city/yotsuyaSplitLot';

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const sh = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const { h } = tileOf(sh, 11), original = yotsuyaSplit(sh.tiles[11]!, 384, 1280), fresh = () => yotsuyaCurb(original, 384, 1280);
const cell = ([x, z]: number[]) => Math.floor(x / 100 * RASTER / TILE) + Math.floor(z / 100 * RASTER / TILE) * RASTER;

describe('pavement and short channel east of the Yotsuya civic centre', () => {
  it('requires the original survey, the ramp stripe and a free refuge, without changing its input', () => {
    const copy = structuredClone(original), t = fresh();
    expect(t).not.toBe(original);
    expect(yotsuyaCurb(original, 384, 1408)).toBe(original);
    expect(yotsuyaCurb(original, 512, 1280)).toBe(original);
    const occupied = { ...original.props.at(-1)!, x: signposts[0][0], z: signposts[0][1] };
    for (const changed of [t, { ...original, lines: original.lines.slice(1) }, { ...original, borders: original.borders.slice(1) },
      { ...original, props: [...original.props, occupied] }, { ...original, bars: [...original.bars, crossing] }])
      expect(yotsuyaCurb(changed, 384, 1280)).toBe(changed);
    expect(original).toEqual(copy);
    expect(t.props).toBe(original.props);
    expect(t.bars.slice(0, -1)).toEqual(original.bars);
    expect(t.bars.at(-1)).toEqual(crossing);
    expect(t.borders.slice(-2)).toEqual([nose, refuge]);
    expect(t.runs.slice(-planting.length)).toEqual(planting);
    expect(t.lines[4].pts.slice(-1)[0]).toBeGreaterThan(crossing.z + crossing.l / 2);
  });

  it('joins the two edges to the garage and retains every edge in both meshes', () => {
    const tile = fresh(), close = { ...tile, borders: straightened(tile.borders) };
    for (const { borders } of [tile, close]) {
      expect(borders[49].left).toBe(KIND.pavement);
      expect(borders[51].pts.slice(0, curb.length)).toEqual(curb);
      expect(borders[51].pts.slice(0, 2)).toEqual(borders[52].pts.slice(0, 2));
      expect(borders[49].pts.slice(-2)).toEqual(original.borders[52].pts.slice(0, 2));
    }
    const edge = (m: Mesh2) => Array.from(m.x, (x, i) => [x, m.z[i], m.y[i]])
      .filter(([x, z]) => x === 0 || z === 0 || x === TILE * 100 || z === TILE * 100).sort();
    const far = { fine: 14, coarse: 30, flat: true };
    const prior = { ...original, borders: straightened(original.borders) };
    const near = triangulate(close, h, letDown(close)), distant = triangulate(tile, h, far);
    expect(near.lost).toBe(0);
    expect(distant.lost).toBe(0);
    expect(edge(near)).toEqual(edge(triangulate(prior, h, letDown(prior))));
    expect(edge(distant)).toEqual(edge(triangulate(original, h, far)));
  });

  it('has the same nine crowns in the distant sheet', () => {
    const far = buildFar(sh, () => .3, true).things;
    for (const { x, z, h: height, species } of crowns) {
      const found: number[] = [];
      for (let j = 0; j < far.length; j += THING)
        if (Math.hypot(far[j + 1] - 384 - x / 100, far[j + 3] - 256 - z / 100) < .01) found.push(j);
      expect(found).toHaveLength(1);
      const j = found[0];
      expect(Math.floor(far[j + 5] / 8)).toBe(species);
      expect(far[j + 6] * STREET_TREES[species].tall).toBeCloseTo(height, 4);
    }
  });

  for (const finer of [false, true]) it('grounds both signs, every hedge, railing and surveyed crown, finer=' + finer, () => {
    const dir = finer ? SHINJUKU_LAND.moonDir : SHINJUKU_LAND.dawnSun!;
    const lighting = { tops: decodeTops(read('tops')), key: dir.map((v) => v / Math.hypot(...dir)), depths: true, finer };
    const make = () => buildNear(sh, 11, () => .3, lighting, undefined, true, true, finer, finer ? { roads } : undefined)!;
    const t = make();
    for (const p of signposts) {
      expect(t.kinds[cell(p)] & 127).toBe(KIND.pavement);
      const ids = [];
      for (let j = 0; j < t.posts.length; j += 4)
        if (Math.hypot(t.posts[j] - p[0] / 100, t.posts[j + 1] - p[1] / 100) < .015) ids.push(j);
      expect(ids).toHaveLength(1);
      expect(t.posts[ids[0] + 2]).toBeCloseTo(p[2], 5);
      expect(t.posts[ids[0] + 3]).toBeGreaterThan(4);
      expect(t.feet[ids[0] / 4]).toBeCloseTo((h.at(p[0], p[1]) + t.raise[cell(p)]) / 100, 4);
    }
    for (const { pts } of [...planting, { pts: wall }]) for (let i = 0; i < pts.length - 2; i += 2) {
      let count = 0;
      for (let j = 0; j < t.stops.length; j += 6)
        if (pts.slice(i, i + 4).every((v, k) => Math.abs(v / 100 - t.stops[j + k]) < .0001)) count++;
      expect(count).toBe(1);
    }
    for (const { x, z, species, h: height, spread } of crowns) {
      const a = t.things, ids = [];
      for (let j = 0; j < a.length; j += THING)
        if (a[j] === PROP.tree && Math.hypot(a[j + 1] - x / 100, a[j + 3] - z / 100) < .01) ids.push(j);
      expect(ids).toHaveLength(1);
      const j = ids[0], model = STREET_TREES[species];
      expect(Math.floor(a[j + 5] / 8)).toBe(species);
      expect(a[j + 6] * model.tall).toBeCloseTo(height, 4);
      expect(a[j + 6] * a[j + 7] * model.reach).toBeCloseTo(spread, 4);
    }
    // Height of the clipped bank above the ramp. Allow the tips to
    // round off over the last metre. Count the overhang in the sweep.
    const a = t.things, shrub = STREET_TREES[TREE.shrub], tops: [number, number][] = [];
    for (let j = 0; j < a.length; j += THING) {
      if (a[j] !== PROP.tree || Math.floor(a[j + 5] / 8) !== TREE.shrub) continue;
      const x = a[j + 1], z = a[j + 3];
      const k = wall.findIndex((v, i) => !(i % 2) && x <= v / 100);
      if (k < 2) continue;
      const f = (x * 100 - wall[k - 2]) / (wall[k] - wall[k - 2]);
      const dz = Math.abs(z - (wall[k - 1] * (1 - f) + wall[k + 1] * f) / 100);
      if (dz > .12) continue;
      expect(dz + a[j + 6] * a[j + 7] * shrub.reach).toBeLessThan(1.07);
      tops.push([x, a[j + 2] + a[j + 6] * shrub.tall]);
    }
    const profile = Array.from({ length: 157 }, (_, k) => Math.max(...tops
      .filter(([x]) => Math.abs(x - (77.85 + .1 * k)) < .55).map(([, y]) => y)));
    expect(Math.min(...profile)).toBeGreaterThan(36.5);
    expect(Math.max(...profile)).toBeLessThan(37.3);
    const ground = t.ground.attributes, area = ground.area.array, p = ground.position.array, index = t.ground.index;
    // Actual laid triangles, including the clip at both lowered kerbs.
    const angle = crossing.a * Math.PI / 128, dx = -Math.cos(angle), dz = Math.sin(angle);
    let west = 0, east = 0, stripes = 0;
    for (let i = 0; i < index.length; i += 3) {
      const mark = area[4 * index[i] + 1];
      if (mark !== MARK.zebra && mark !== MARK.warn) continue;
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      const x = p[a] - crossing.x / 100, z = p[a + 2] - crossing.z / 100;
      if (Math.abs(x * dx + z * dz) > 6.5 || Math.abs(z * dx - x * dz) > 1.5) continue;
      const m = Math.abs((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[b + 2] - p[a + 2]) * (p[c] - p[a])) / 2;
      if (mark === MARK.zebra) stripes += m;
      else if (x < 0) west += m;
      else east += m;
    }
    expect(stripes).toBeCloseTo(7.69 * 2.7, 2);
    expect(west).toBeCloseTo(2.1 * .6, 2);
    expect(east).toBeCloseTo(2.1 * .6, 2);
    const { look, position } = t.tall.attributes, high = position.array, found = [];
    for (let j = 0; j < high.length; j += 3) {
      if (look.array[j / 3 * 4 + 3] === STUFF.paint && Math.hypot(high[j] - 111.65, high[j + 2] - 101.15) < 1.6 &&
        Math.abs(high[j + 1] - 37.64) < .6) found.push(high[j + 1]);
    }
    expect(found.length).toBeGreaterThan(500);
    expect(Math.max(...found)).toBeCloseTo(38.18, 3);
    expect(Math.min(...found)).toBeCloseTo(37.10, 3);
    const skip = vi.spyOn(lot, 'yotsuyaCurb').mockImplementation((t) => t);
    try {
      const old = make();
      expect(t.lamps).toEqual(old.lamps);
      expect(t.sights).toEqual(old.sights);
      expect(t.light.shade).toEqual(old.light.shade);
      expect(t.depths?.length).toBeGreaterThan(0);
      expect(t.depths).toEqual(old.depths);
      // The raised walk can change the material and the indirect
      // reflection locally, never the ground outside the approaches.
      let changes = 0;
      for (let i = 0; i < t.kinds.length; i++) {
        if (t.kinds[i] === old.kinds[i] && t.raise[i] === old.raise[i]) continue;
        const x = (i % RASTER + .5) * TILE / RASTER, z = (Math.floor(i / RASTER) + .5) * TILE / RASTER;
        if (x < 72 || x > 120 || z < 96 || z > 110) throw Error('unexpected change at ' + [x, z]);
        changes++;
      }
      expect(changes).toBeGreaterThan(0);
      expect(t.loose).toEqual(old.loose);
    } finally {
      skip.mockRestore();
    }
  });

  it('retains all doors, pauses and crossing links on both sides of the sheet boundary', () => {
    const sheets = new Map<string, Sheet | null>();
    const sheet = (i: number, j: number) => {
      const key = i + '_' + j;
      if (!sheets.has(key)) sheets.set(key, existsSync('public/city/shinjuku/' + key + '.bin') ? decodeSheet(read(key)) : null);
      return sheets.get(key)!;
    };
    const index: CityIndex = JSON.parse(readFileSync('public/city/shinjuku/index.json', 'utf8'));
    const region = (i: number) => new Cast(roads, new Places(index, roads), sheet,
      RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null).region(i, 2)!;
    for (const i of [0, 1]) {
      const next = region(i), skip = vi.spyOn(lot, 'yotsuyaCurb').mockImplementation((t) => t);
      try {
        const old = region(i);
        // The width of the walking strip around the garage has changed.
        // This affects the demand model, even on streets farther away.
        expect(next.doors.map(({ rate: _, ...d }) => d)).toStrictEqual(old.doors.map(({ rate: _, ...d }) => d));
        expect(next.stands).toStrictEqual(old.stands);
        expect(next.ways.links).toStrictEqual(old.ways.links);
      } finally {
        skip.mockRestore();
      }
    }
  }, 25000);
});
