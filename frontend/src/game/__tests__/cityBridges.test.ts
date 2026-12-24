import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { bendWays, curved } from '../../../tools/city/curves';
import { FAST_SIGNS } from '../../../tools/city/exits';
import { medians } from '../../../tools/city/medians';
import type { Edge } from '../../../tools/city/network';
import readings from '../../../tools/city/romaji.json';
import { addParts, addPartsFar, type BridgeOut } from '../city/bridges';
import { buildNear, latticeAt } from '../city/build';
import { Covers, feetOf, hiddenByDecks } from '../city/covers';
import { Floors, storeys } from '../city/floors';
import { FLOOR, KIND, LEVEL, NONE, PART, PER, POINTS, PROP, SHEET, SIDE_POINTS, TILE, decodeRoads, decodeSheet, emptyTile, type CityIndex, type Floor, type Part, type Sheet } from '../city/format';
import { SIGHT, SIGHTS, SIGHT_BYTES, sightFrom } from '../city/light';
import { Solids } from '../city/mesh';
import type { StreetOut } from '../city/street';
import { LAMP_REACH } from '../render/lampFacts';
import { LAMP_TILE } from '../render/lightAtlas';

const LAMP = 6;
const PACK = `${process.cwd()}/public/city/shinjuku`, index = existsSync(`${PACK}/index.json`) ? (JSON.parse(readFileSync(`${PACK}/index.json`, 'utf8')) as CityIndex) : null;

/** the corners of a line (degrees) */
const corners = (l: number[]) => {
  const out: number[] = [];
  for (let i = 4; i + 1 < l.length; i += 2) {
    const a = Math.atan2(l[i - 1] - l[i - 3], l[i - 2] - l[i - 4]), b = Math.atan2(l[i + 1] - l[i - 1], l[i] - l[i - 2]);
    out.push((Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 180) / Math.PI);
  }
  return out;
};
const arc = (r: number, from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n).flatMap((a) => [r * Math.cos(a), r * Math.sin(a)]);

describe('the bends of the expressway (tools/city/curves.ts)', () => {
  it('run through the places of the map on the circle these lie on', () => {
    const l = arc(150, 0, 1.2, 8), c = curved(l);
    expect(Math.max(...corners(l))).toBeGreaterThan(8);
    expect(Math.max(...corners(c))).toBeLessThan(1.6);
    for (let i = 0; i < c.length; i += 2) expect(Math.abs(Math.hypot(c[i], c[i + 1]) - 150)).toBeLessThan(0.06);
    for (let i = 0; i < l.length; i += 2) expect(c.some((x, k) => k % 2 === 0 && x === l[i] && c[k + 1] === l[i + 1])).toBe(true);
  });
  it('leave a straight way as it is', () => {
    expect(curved([0, 0, 40, 0, 80, 0, 200, 0])).toEqual([0, 0, 40, 0, 80, 0, 200, 0]);
  });
  it('go on over a junction, for the ramp that leaves there too, and touch no other street', () => {
    const l = arc(200, 0, 1, 10), way = (a: number, b: number, line: number[], link = false, cls: Edge['cls'] = 'motorway') => ({ a, b, line, link, cls });
    const x = l[10], z = l[11], ramp = [x, z, x - 24, z + 34, x - 60, z + 74], list = [way(1, 2, l.slice(0, 12)), way(2, 3, l.slice(10)), way(2, 4, ramp, true), way(2, 5, [...ramp], false, 'major')];
    bendWays(list);
    const dir = (v: number[], i: number) => Math.atan2(v[i + 3] - v[i + 1], v[i + 2] - v[i]), end = dir(list[0].line, list[0].line.length - 4);
    for (const e of [list[1], list[2]]) expect(Math.abs(dir(e.line, 0) - end) * (180 / Math.PI)).toBeLessThan(2);
    expect(list[3].line).toEqual(ramp);
    for (const e of list) expect(e.line.slice(0, 2)).toEqual(e.a === 1 ? [200, 0] : [x, z]);
  });
});

describe('the islands under the expressway (tools/city/medians.ts)', () => {
  const edge = (o: Partial<Edge>): Edge => ({ id: 0, a: 0, b: 0, line: [], cls: 'major', level: 0, link: false, oneway: true, fwd: 2, back: 0, name: '', way: 0, ...o }) as Edge;
  const streets = [edge({ id: 1, line: [0, -9, 200, -9] }), edge({ id: 2, line: [200, 9, 0, 9] }), edge({ id: 3, line: [90, -40, 90, 40], oneway: false, fwd: 1, back: 1 })];
  const fast = edge({ id: 4, a: 7, b: 8, line: [0, 0, 200, 0], cls: 'motorway', level: 2 });
  it('lie between two carriageways that run opposite ways, broken off before a street that crosses', () => {
    const list = medians([...streets, fast], () => true);
    expect(list).toHaveLength(2);
    for (const ring of list) for (let i = 0; i < ring.length; i += 2) {
      // (the lanes on either side: two of 3.1 m and a margin)
      expect(Math.abs(ring[i + 1])).toBeLessThanOrEqual(9 - 3.75 + 1e-6);
      expect(Math.abs(ring[i] - 90)).toBeGreaterThan(9);
    }
  });
  it('are nowhere without an expressway over them, nor where the survey shows no asphalt', () => {
    expect(medians(streets, () => true)).toHaveLength(0);
    expect(medians([...streets, fast], () => false)).toHaveLength(0);
  });
});

/** edges that two faces run the same way: one of the two is turned round, and not drawn from outside */
const turned = ({ pos, index: list }: Solids) => {
  const id = new Map<string, number>(), runs = new Map<string, number>(), of = (i: number) => {
    const k = [0, 1, 2].map((c) => Math.round(pos.a[3 * i + c] * 5000)).join();
    return id.get(k) ?? (id.set(k, id.size), id.size - 1);
  };
  for (let k = 0; k < list.n; k += 3) {
    const t = [of(list.a[k]), of(list.a[k + 1]), of(list.a[k + 2])];
    if (new Set(t).size === 3) for (let e = 0; e < 3; e++) runs.set(`${t[e]}>${t[(e + 1) % 3]}`, (runs.get(`${t[e]}>${t[(e + 1) % 3]}`) ?? 0) + 1);
  }
  return [...runs].filter(([k, n]) => n > 1 && !runs.has(k.split('>').reverse().join('>'))).length;
};
/** the volume a mesh encloses (m³), one that is open at its top too: the wrong way round it is below 0 */
const volume = ({ pos, index: list }: Solids) => {
  let v = 0;
  const at = [0, 0, 0], n = pos.n / 3;
  for (let i = 0; i < n; i++) (at[0] += pos.a[3 * i] / n), (at[1] = Math.max(at[1], pos.a[3 * i + 1])), (at[2] += pos.a[3 * i + 2] / n);
  for (let k = 0; k < list.n; k += 3) {
    const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((q) => pos.a[3 * list.a[k + e] + q] - at[q]));
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
};
const street = (): StreetOut => ({ tall: new Solids(), low: new Solids(), faces: null as never, boards: { guides: [3], plates: [] }, lamps: [], posts: [], planted: false }) as unknown as StreetOut;
const bend = [2000, 2000, 1600, 5000, 2200, 1610, 8000, 3000, 1640];
const PIECES: [string, Part][] = [
  ['a square column', { t: PART.pier, p: [40, 1, 24, 24, 0, 0], pts: [6000, 6000, 970, 6000, 6000, 1400] }],
  ['one in steel, on asphalt', { t: PART.pier, p: [40, 1, 12, 26, 1, 1], pts: [6000, 6000, 970, 6000, 6000, 1400] }],
  ['a round one', { t: PART.pier, p: [40, 0, 9, 9], pts: [6000, 6000, 970, 6000, 6000, 1400] }],
  ['a beam', { t: PART.beam, p: [20, 13, 22, 128, 0], pts: [5200, 6000, 1500, 6800, 6000, 1510] }],
  ['a box girder', { t: PART.girder, p: [0, 19, 18, 0], pts: bend }],
  ['a girder of concrete', { t: PART.girder, p: [2, 5, 9, 1], pts: bend }],
  ['the barrier on the ground', { t: PART.barrier, p: [0, 9], pts: bend }],
];
describe('what holds the bridges up and stands on them (bridges.ts)', () => {
  it.each(PIECES)('%s is a body with every face turned outward', (_, part) => {
    const o: BridgeOut = { solids: new Solids(), low: new Solids(), stops: [] };
    addParts(o, street(), [part], () => KIND.island, 1, () => {});
    expect(o.solids.pos.n).toBeGreaterThan(0);
    expect(turned(o.solids)).toBe(0);
    expect(volume(o.solids)).toBeGreaterThan(0);
  });
  it('columns and barriers stop a vehicle, girders and beams over the road do not', () => {
    const stops = (part: Part) => {
      const o: BridgeOut = { solids: new Solids(), low: new Solids(), stops: [] };
      return addParts(o, street(), [part], () => KIND.island, 1, () => {}), o.stops;
    };
    for (const [name, part] of PIECES) expect(stops(part).length / 6, name).toBe(part.t === PART.pier ? 4 : part.t === PART.barrier ? 2 : 0);
    // (all round the column, from under the ground up to the beam)
    const s = stops(PIECES[0][1]);
    for (let k = 0; k < s.length; k += 6) {
      expect(Math.abs(Math.hypot((s[k] + s[k + 2]) / 2 - 60, (s[k + 1] + s[k + 3]) / 2 - 60) - 1.2)).toBeLessThan(0.03);
      expect([s[k + 4], s[k + 5]]).toEqual([9.7, 14]);
    }
  });
  it('are plain bodies from afar', () => {
    for (const [name, part] of PIECES) {
      const o: BridgeOut = { solids: new Solids(), low: new Solids(), stops: [] }, far = new Solids();
      addParts(o, street(), [part], () => KIND.island, 1, () => {}), addPartsFar(far, [part]);
      expect(far.index.n, name).toBeLessThanOrEqual(o.solids.index.n + o.low.index.n);
      expect(far.index.n / 3, name).toBeLessThan(40);
      expect(turned(far), name).toBe(0);
    }
  });
});

/** a tile of flat ground 10 m up, a bridge over it at 16 m (x 40 … 50 m) with a lamp on it, another lamp in the street */
const town = (): Sheet => {
  const y = new Int16Array(POINTS * POINTS).fill(1000), t = emptyTile(KIND.tarred), v: number[] = [];
  for (let j = 0; j < SIDE_POINTS; j++) for (let i = 0; i < SIDE_POINTS; i++) v.push(i * 2 >= 38 && i * 2 <= 52 ? 1600 : NONE);
  const deck: Floor = { t: FLOOR.viaduct, id: 1, mid: KIND.air, borders: [{ left: KIND.road, right: KIND.air, closed: false, pts: [4000, 0, 4000, 12800] }, { left: KIND.air, right: KIND.road, closed: false, pts: [5000, 0, 5000, 12800] }], lines: [], y: Int16Array.from(v) };
  t.floors.push(deck), t.props.push({ t: PROP.lamp, x: 4030, z: 6400, a: 64, p: 0, level: LEVEL.deck }, { t: PROP.lamp, x: 7000, z: 6400, a: 192, p: 0, level: LEVEL.ground });
  return { i: 0, j: 0, y, tiles: Array.from({ length: 16 }, (_, k) => (k === 0 ? t : null)) };
};
describe('light on and under a bridge (covers.ts, light.ts)', () => {
  const sheet = town(), near = buildNear(sheet, 0, () => 0.3, { tops: null, key: [0, 1, 0], depths: true })!, n = near.lamps.length / LAMP;
  const of = (deck: boolean) => Array.from({ length: n }, (_, l) => l).find((l) => near.lamps[l * LAMP + 1] - near.lamps[l * LAMP + 5] > 13 === deck)!;
  /** is a place in the cells that a lamp lights? */
  const listed = (l: number, x: number, z: number) => {
    const i = Math.floor(x / SIGHT) - sightFrom(near.lamps[l * LAMP]), j = Math.floor(z / SIGHT) - sightFrom(near.lamps[l * LAMP + 2]), b = j * SIGHTS + i;
    return i >= 0 && j >= 0 && i < SIGHTS && j < SIGHTS && (near.sights[l * SIGHT_BYTES + (b >> 3)] & (1 << (b & 7))) !== 0;
  };
  it('a deck keeps the sky from what lies under it, an open street does not', () => {
    const c = new Covers(sheet);
    expect(c.decks && !c.cuts).toBe(true);
    expect(c.deckAt(45, 64)).toBeCloseTo(16, 5);
    expect(c.deckAt(60, 64)).toBe(0);
    const dist = [2, 4, 8, 16, 32], under = hiddenByDecks(dist, (d) => (d < 5 ? 6 : 0), 0), beside = hiddenByDecks(dist, (d) => (d > 9 && d < 20 ? 6 : 0), 0);
    expect(hiddenByDecks(dist, () => 0, 0)).toBe(0);
    expect(under).toBeGreaterThan(0.4);
    expect(beside).toBeGreaterThan(0);
    expect(beside).toBeLessThan(0.3);
    // (and no more is hidden twice behind the houses)
    expect(hiddenByDecks(dist, (d) => (d > 9 && d < 20 ? 6 : 0), 3)).toBe(0);
  });
  it('a lamp on the bridge hangs over its deck, and lights it and not the street beside and below', () => {
    expect(n).toBeGreaterThanOrEqual(2);
    const up = of(true), down = of(false), foot = feetOf([...near.lamps], LAMP, [up], new Floors(storeys(sheet.tiles[0]!, [0, 0], 1))).get(up)!;
    expect(foot.y).toBeCloseTo(16, 2);
    expect(Math.hypot(foot.gx, foot.gz)).toBeLessThan(1e-6);
    for (const z of [44, 58, 70, 84]) expect(listed(up, 45, z), `${z}`).toBe(true);
    for (const x of [30, 58, 66]) expect(listed(up, x, 64), `${x}`).toBe(false);
    for (const x of [45, 66, 80]) expect(listed(down, x, 64), `${x}`).toBe(true);
    // its light ends a step under the deck, straight down and aslant
    const depth = (l: number, u: number, v: number) => (near.depths![l * LAMP_TILE * LAMP_TILE + Math.floor(v * LAMP_TILE) * LAMP_TILE + Math.floor(u * LAMP_TILE)] / 255) * LAMP_REACH;
    const high = near.lamps[up * LAMP + 5];
    expect(depth(up, 0.5, 0.5)).toBeGreaterThan(high - 1.2);
    expect(depth(up, 0.5, 0.5)).toBeLessThan(high + 2);
    expect(depth(down, 0.5, 0.5)).toBeCloseTo(LAMP_REACH, 0);
  });
});

describe('the signs of the expressway (tools/city/exits.ts)', () => {
  it('have a reading for every name, and no more than two lines', () => {
    const names = new Set(Object.keys(readings.places));
    for (const s of FAST_SIGNS) {
      const said = [s.ahead, s.left, s.right, ...(s.fast ?? []).map((l) => l.split('|')[0])].filter((v): v is string => !!v);
      expect(said.length).toBeGreaterThan(0);
      expect(said.length).toBeLessThanOrEqual(2);
      for (const v of said) expect(names.has(v), v).toBe(true);
    }
  });
});

describe.skipIf(index?.format !== 3)('the bridges of the town\'s pack', () => {
  it('stand on columns from the ground up to the deck, none of them in a lane, with lamps and signs on their decks', () => {
    const roads = decodeRoads(gunzipSync(readFileSync(`${PACK}/roads.bin`))), C = 16, lanes = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(z / C) * 8192 + Math.floor(x / C);
    for (const s of roads.streets) if (s.level === 0 && s.cls > 1) for (let i = 0; i + 3 < s.line.length; i += 2) {
      const [ax, az, bx, bz] = [s.line[i] / 10, s.line[i + 1] / 10, s.line[i + 2] / 10, s.line[i + 3] / 10], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let q = 0; q < m; q++) {
        const p = [ax + ((bx - ax) * q) / m, az + ((bz - az) * q) / m, ax + ((bx - ax) * (q + 1)) / m, az + ((bz - az) * (q + 1)) / m], k = key((p[0] + p[2]) / 2, (p[1] + p[3]) / 2);
        (lanes.get(k) ?? lanes.set(k, []).get(k)!).push(...p);
      }
    }
    const clear = (x: number, z: number) => {
      let best = Infinity;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const l = lanes.get(key(x + a * C, z + b * C)) ?? [];
        for (let i = 0; i < l.length; i += 4) {
          const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
          best = Math.min(best, Math.hypot(l[i] + dx * t - x, l[i + 1] + dz * t - z));
        }
      }
      return best;
    };
    let columns = 0, posts = 0;
    const wrong: string[] = [];
    for (const [i, j] of index!.sheets.map((v) => v.split('_').map(Number))) {
      const s = decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`)));
      s.tiles.forEach((t, k) => {
        if (!t?.parts.length) return;
        const X = i * SHEET + (k % PER) * TILE, Z = j * SHEET + Math.floor(k / PER) * TILE;
        /** the floors near a place of the tile (m over the sea) */
        const decks = (x: number, z: number) => t.floors.flatMap((f) => {
          const out: number[] = [];
          for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
            const u = Math.round(x / 2) + a, w = Math.round(z / 2) + b;
            if (u >= 0 && w >= 0 && u < SIDE_POINTS && w < SIDE_POINTS && f.y[w * SIDE_POINTS + u] !== NONE) out.push(f.y[w * SIDE_POINTS + u] / 100);
          }
          return out;
        });
        for (const { t: kind, p, pts } of t.parts) {
          const x = pts[0] / 100, z = pts[1] / 100, y = pts[2] / 100, at = `(${(X + x).toFixed(1)}, ${(Z + z).toFixed(1)})`;
          if (kind === PART.pier) {
            const top = pts[5] / 100, ground = latticeAt(s.y, X + x - i * SHEET, Z + z - j * SHEET);
            columns++;
            if (Math.abs(ground - 0.3 - y) > 0.06) wrong.push(`${at} a column's foot at ${y}, the ground at ${ground.toFixed(2)}`);
            if (top - y < 2.2) wrong.push(`${at} a column ${(top - y).toFixed(1)} m high`);
            if (clear(X + x, Z + z) < Math.max(p[2], p[3]) / 20 + 1) wrong.push(`${at} a column in a lane`);
          } else if (kind === PART.guide || (kind === PART.lamp && !p[1])) {
            const ground = latticeAt(s.y, X + x - i * SHEET, Z + z - j * SHEET);
            posts++;
            if (Math.abs(ground - y) > 0.3 && !decks(x, z).some((v) => Math.abs(v - y) < 0.3)) wrong.push(`${at} a post at ${y} on nothing`);
          }
        }
      });
    }
    expect(columns).toBeGreaterThan(500);
    expect(posts).toBeGreaterThan(300);
    expect(wrong).toEqual([]);
  }, 60000);
});
