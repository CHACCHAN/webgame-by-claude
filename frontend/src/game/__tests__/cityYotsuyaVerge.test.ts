import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { buildFar, buildNear, RASTER } from '../city/build';
import { decodeRoads, decodeSheet, decodeTops, KIND, TILE, TREE, type CityIndex, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { gradeGyoenMouth, GYOEN_GRADE_POINTS, joinGyoenCut } from '../city/gyoenTunnelLot';
import { landmarksOf } from '../city/landmarks';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { decodeParks, withParks } from '../city/parks';
import { MARK } from '../city/paving';
import { Places } from '../city/people/places';
import { Cast } from '../city/people/schedule';
import { LevelCrossings, levelCrossings } from '../city/traffic/crossings';
import { railways } from '../city/traffic/rails';
import { RELEASED } from '../release';
import { SHINJUKU_LAND } from '../city/shinjuku';
import { boardsOf } from '../city/signs';
import { lifeOf } from '../city/towns';
import { withStations } from '../city/stations';
import { plantsOf } from '../city/trees';
import { refuge, yotsuyaCurb } from '../city/yotsuyaCurbLot';
import { nose, verge, yotsuyaSplit } from '../city/yotsuyaSplitLot';
import { promenade, spur } from '../city/yotsuyaVerge';
import * as lot from '../city/yotsuyaVergeLot';

const read = (s: string) => gunzipSync(readFileSync('public/city/shinjuku/' + s + '.bin'));
const sh = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const root = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(root + '/index.json', 'utf8'));
const populations = index.towns.map(t => lifeOf(t.name));
const life = (i: number) => populations[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(root) };
const roads = decodeRoads(read('roads')), tops = decodeTops(read('tops'));
const original = (k: number) => k === 11 ? yotsuyaCurb(yotsuyaSplit(sh.tiles[k]!, 384, 1280), 384, 1280) : sh.tiles[k]!;
const tile = (k: number) => lot.yotsuyaVerge(sh, k, original(k), true);
const trees = (things: Float32Array, far = false) =>
  plantsOf(things, far ? 0 : 384, far ? 1024 : 1408, [0, 1, 2, 3, 4, 5, 6])
    .filter(t => Math.hypot(t.x - 500.28, t.z - 1411.43) < .01);

function seam(k: number, far: boolean) {
  const { h } = tileOf(sh, k);
  const base = tile(k), joined = joinGyoenCut(sh, k, base);
  const t = far ? joined : { ...joined, borders: straightened(joined.borders) };
  const m = triangulate(t, h, far ? { fine: 14, coarse: 30, flat: true, points: joined === base ? undefined : GYOEN_GRADE_POINTS } : letDown(t));
  if (joined !== base) gradeGyoenMouth(m);
  expect(m.lost).toBe(0);
  const edge = new Set<string>();
  for (let i = 0; i < m.tri.length; i++) {
    const j = m.tri[i];
    if (m.z[j] !== (k === 11 ? 12800 : 0) || m.x[j] < 10100) continue;
    const kind = m.kind[Math.floor(i / 3)];
    edge.add([m.x[j], m.y[j], m.raise(j, kind), kind].join('/'));
  }
  return edge;
}

function crossing(t: NonNullable<ReturnType<typeof buildNear>>, k: number) {
  const { position, area } = t.ground.attributes, p = position.array, indices = t.ground.index;
  const c = Math.cos(202 * Math.PI / 128), s = -Math.sin(202 * Math.PI / 128);
  const cut: number[] = [];
  let width = 0, warning = 0, stripe = 0, guides = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const mark = area.array[indices[i] * 4 + 1];
    if (mark !== MARK.zebra && mark !== MARK.warn && mark !== MARK.white && mark !== MARK.guide) continue;
    const a = indices[i] * 3, b = indices[i + 1] * 3, d = indices[i + 2] * 3;
    const x = (p[a] + p[b] + p[d]) / 3 - 123.5;
    const z = (p[a + 2] + p[b + 2] + p[d + 2]) / 3 - (k === 11 ? 124.06 : -3.94);
    const m = Math.abs((p[b] - p[a]) * (p[d + 2] - p[a + 2]) - (p[d] - p[a]) * (p[b + 2] - p[a + 2])) / 2;
    if (mark === MARK.white || mark === MARK.guide) {
      if (k === 11 && mark === MARK.white && x > -12 && x < -3 && z > 1 && z < 4) stripe += m;
      if (k === 15 && mark === MARK.guide && x > -14 && x < 3 && z > 9 && z < 12) guides += m;
      continue;
    }
    if (Math.abs(x * s - z * c) > 2.01 || Math.abs(x * c + z * s) > (mark === MARK.zebra ? 8.35 : 11)) continue;
    if (mark === MARK.warn) warning += m;
    else {
      width += m;
      for (const v of [a, b, d]) if (Math.abs(p[v + 2] - (k === 11 ? TILE : 0)) < .0001) cut.push(p[v]);
    }
  }
  const length = (line: number[]) => {
    let sum = 0;
    for (let i = 2; i < line.length; i += 2) sum += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    return sum / 100;
  };
  // Clipped to the ground on a bend, these ribbons should keep
  // their full plan area. Neither may stop at a triangle boundary.
  // paintRoad extends the 15 cm white line by 2 cm on either side.
  if (k === 11) expect(stripe).toBeCloseTo(.19 * length(lot.shoulder), 3);
  else expect(guides).toBeCloseTo(.30 * (length(promenade) + length(spur)), 3);
  return { area: width, warning, cut: [Math.min(...cut), Math.max(...cut)] };
}

describe('the canopy and the corner across the two tiles south of Yotsuya 4-chome', () => {
  it('applies only to the matching pair, without duplicating the crossing in the walking map', () => {
    const snapshot = structuredClone(sh.tiles[15]);
    const south = tile(15), north = tile(11), raw = original(15);
    expect(north.lines[7].pts).toBe(lot.shoulder);
    expect(lot.yotsuyaVerge(sh, 11, original(11)).lines[7].pts).toEqual(sh.tiles[11]!.lines[7].pts);
    expect(north.borders.slice(-4)).toEqual([lot.front, verge, nose, refuge]);
    expect(south.borders.at(-1)).toBe(lot.east);
    expect(south.bars.at(-1)).toEqual({ ...original(11).bars[5], z: -394 });
    expect(lot.yotsuyaVerge(sh, 15, raw).bars).toBe(raw.bars);
    const changed = { ...original(11), lines: original(11).lines.slice() };
    changed.lines[7] = { ...changed.lines[7], width: 12 };
    expect(lot.yotsuyaVerge(sh, 11, changed, true).lines).toBe(changed.lines);
    expect(lot.yotsuyaVerge(sh, 15, south)).toBe(south);
    expect(lot.yotsuyaVerge(sh, 11, north)).toBe(north);
    expect(sh.tiles[15]).toEqual(snapshot);
    for (const k of [11, 15]) {
      const t = original(k);
      expect(lot.yotsuyaVerge({ ...sh, i: 1 }, k, t)).toBe(t);
      for (const j of [11, 15]) {
        const tiles = sh.tiles.slice();
        tiles[j] = { ...tiles[j]!, bars: [], props: [] };
        expect(lot.yotsuyaVerge({ ...sh, tiles }, k, t)).toBe(t);
      }
    }
  });

  it('joins the raised edges at both crossings of the tile boundary', () => {
    for (const far of [true, false]) {
      const a = seam(11, far);
      expect(a).toEqual(seam(15, far));
      expect([...a].filter(s => s.endsWith(far ? '/0/1' : '/15/1')).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('meets the unaltered eastern neighbour behind the lowered kerb', () => {
    const east = withParks(withStations(decodeSheet(read('1_2'))), decodeParks(read('parks')));
    const ends = (s: Sheet, k: number, x: number) => {
      const { tile: raw, h } = tileOf(s, k);
      const base = k === 15 ? tile(k) : raw!;
      const joined = joinGyoenCut(s, k, base);
      const t = { ...joined, borders: straightened(joined.borders) };
      const m = triangulate(t, h, letDown(t));
      if (joined !== base) gradeGyoenMouth(m);
      const edge = new Set<string>();
      for (let i = 0; i < m.tri.length; i++) {
        const j = m.tri[i];
        if (m.x[j] !== x || m.z[j] < 330 || m.z[j] > 850) continue;
        const kind = m.kind[Math.floor(i / 3)];
        edge.add([m.z[j], m.y[j], m.raise(j, kind), kind].join('/'));
      }
      return edge;
    };
    const raised = ends(sh, 15, TILE * 100);
    expect([...raised].some(s => s.startsWith('489/') && s.endsWith('/15/1'))).toBe(true);
    expect(raised).toEqual(ends(east, 12, 0));
  });

  for (const finer of [false, true]) it('keeps the lamps and closes the missing stripes, finer=' + finer, () => {
    const dir = finer ? SHINJUKU_LAND.moonDir : SHINJUKU_LAND.dawnSun!;
    const lit = { tops, key: dir.map(v => v / Math.hypot(...dir)), depths: true, finer };
    const pair = [11, 15].map(k => {
      const make = () => buildNear(sh, k, life, lit, boards, true, true, finer, finer ? { roads } : undefined)!;
      const t = make();
      const hide = vi.spyOn(lot, 'yotsuyaVerge').mockImplementation((_, __, raw) => raw);
      try {
        const before = make();
        expect(t.lamps).toEqual(before.lamps);
        // Use the actual neighbourhood rates and boards: a constant
        // rate adds a shop front and puts a bicycle in the old ramp.
        expect(t.loose).toEqual(before.loose);
        const allowed = k === 11 ? [111, 122, 125, 128] : [109, 128, 0, 9];
        for (let i = 0; i < t.kinds.length; i++) {
          if (t.kinds[i] === before.kinds[i] && t.raise[i] === before.raise[i]) continue;
          const x = (i % RASTER + .5) * TILE / RASTER, z = (Math.floor(i / RASTER) + .5) * TILE / RASTER;
          if (x < allowed[0] || x > allowed[1] || z < allowed[2] || z > allowed[3]) throw Error('ground changed at ' + [k, x, z]);
        }
      } finally {
        hide.mockRestore();
      }
      for (const [x, z, r] of k === 11 ? [lot.plate] : [lot.cabinet, [lot.crown.x, lot.crown.z, .237]]) {
        const ids = [];
        for (let i = 0; i < t.posts.length; i += 4) if (Math.hypot(t.posts[i] - x, t.posts[i + 1] - z) < .01) ids.push(i);
        expect(ids).toHaveLength(1);
        expect(t.posts[ids[0] + 2]).toBeCloseTo(r, 3);
        const site = Math.floor(x / TILE * RASTER) + Math.floor(z / TILE * RASTER) * RASTER;
        expect(t.kinds[site] & 127).toBe(KIND.pavement);
        expect(t.raise[site]).toBe(15);
      }
      if (k === 15) {
        const [tree] = trees(t.things);
        expect(tree.species).toBe(TREE.camphor);
        expect(tree.variant).toBe(1);
        expect(tree.y).toBeCloseTo(33.073, 2);
      }
      return crossing(t, k);
    });
    expect(pair[0].cut).toEqual(pair[1].cut);
    expect(pair[0].area + pair[1].area).toBeCloseTo(16.69 * 4, 3);
    expect(pair[1].warning).toBeGreaterThan(2);
  });

  it('keeps all doorways, rests and links across the road in both pedestrian windows', () => {
    const sheets = new Map<string, Sheet | null>();
    const sheet = (i: number, j: number) => {
      const key = i + '_' + j;
      if (!sheets.has(key)) sheets.set(key, existsSync('public/city/shinjuku/' + key + '.bin') ? decodeSheet(read(key)) : null);
      return sheets.get(key)!;
    };
    const region = (i: number) => new Cast(roads, new Places(index, roads), sheet,
      RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null).region(i, 2)!;
    for (const i of [0, 1]) {
      const next = region(i);
      const skip = vi.spyOn(lot, 'yotsuyaVerge').mockImplementation((_, __, raw) => raw);
      try {
        const old = region(i);
        expect(next.ground.lights).toStrictEqual(old.ground.lights);
        expect(next.ground.zebras).toStrictEqual(old.ground.zebras);
        expect(next.ways.links).toStrictEqual(old.ways.links);
        expect(next.stands).toStrictEqual(old.stands);
        expect(next.doors).toStrictEqual(old.doors);
      } finally {
        skip.mockRestore();
      }
    }
  }, 25000);

  it('gives the far sheet the same tree as the near tile', () => {
    const far = trees(buildFar(sh, () => .4, true).things, true);
    const near = trees(buildNear(sh, 15, () => .4)!.things);
    expect(far).toHaveLength(1);
    expect(near).toHaveLength(1);
    for (const key of ['x', 'z', 'variant', 'species', 'scale', 'yaw', 'girth', 'lean', 'nx', 'nz'] as const)
      expect(far[0][key]).toBeCloseTo(near[0][key]!, 4);
    expect(Math.abs(far[0].y - near[0].y)).toBeLessThan(.031);
  });
});
