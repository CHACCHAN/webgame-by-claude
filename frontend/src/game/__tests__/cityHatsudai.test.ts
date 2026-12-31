import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, RASTER } from '../city/build';
import { floorAt, storeys } from '../city/floors';
import { decodeRoads, decodeSheet, encodeRoads, encodeSheet, KIND, PART, readRoadSurvey } from '../city/format';
import { tileOf } from '../city/ground';
import { fitHatsudai } from '../city/hatsudai';
import { withStations } from '../city/stations';
import { closeYamateRamp } from '../city/yamateRamp';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { SLOTS, weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));

describe.runIf(existsSync(pack + '/index.json'))('surface streets beside the ramps at Hatsudai', () => {
  it('changes only six ground streets and the two approaches to the westbound carriageway', () => {
    const bytes = read('roads'), original = readRoadSurvey(bytes), live = readRoadSurvey(bytes);
    fitHatsudai(live);
    const current = encodeRoads(live);
    fitHatsudai(live);
    expect(Buffer.from(current).equals(encodeRoads(live))).toBe(true);
    for (const i of [17484, 17485, 17499, 17792, 17793, 17523, 17913, 17794, 16918, 15697, 16915, 16914]) {
      const a = original.streets[i], b = live.streets[i];
      expect(b.r).not.toBe(a.r);
      expect(b.line.slice(0, 2)).toEqual(a.line.slice(0, 2));
      expect(b.line.slice(-2)).toEqual(a.line.slice(-2));
      const slip = [17913, 17794, 16918, 15697, 16915].includes(i);
      expect(b.fwd).toBe(slip ? 1 : a.fwd);
      expect(b.mb).toBe(i === 16918 || i === 16915 ? 280 : a.mb);
      expect({ ...b, l: a.l, r: a.r, ma: a.ma, mb: a.mb, fwd: a.fwd, line: a.line }).toEqual(a);
      live.streets[i] = a;
    }
    expect(Buffer.from(encodeRoads(original)).equals(encodeRoads(live))).toBe(true);
  });

  it('leaves a replacement survey alone, including the two approaches to the side road', () => {
    const roads = readRoadSurvey(read('roads'));
    roads.streets[17484].r--;
    roads.streets[17485].line[3]++;
    roads.streets[17499].ma++;
    roads.streets[17793].b++;
    roads.streets[17794].y[0]++;
    const original = encodeRoads(roads);
    fitHatsudai(roads);
    expect(Buffer.from(original).equals(encodeRoads(roads))).toBe(true);
  });

  it('feeds the two westbound lanes from opposite shoulders without crossing the scheduled paths', () => {
    const roads = decodeRoads(read('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
    const run = (street: number) => web.runs.find(r => r.pieces.some(p => p.street === street))!;
    const receiver = run(16914);
    expect(receiver.lanes).toBe(2);
    const both = [16918, 16915].map((street, slot) => {
      const approach = run(street), m = web.moveAt[approach.id];
      expect(approach.lanes).toBe(1);
      expect(web.moveAt[approach.id + 1]).toBe(m + 1);
      expect(web.moves.to[m]).toBe(receiver.id);
      const e = web.moves.way[SLOTS * m];
      expect(web.from[e]).toBe(approach.first);
      expect(web.to[e]).toBe(receiver.first + slot);
      expect(web.length[e]).toBeGreaterThan(25);
      return e;
    });
    for (const e of both) {
      const other = web.cross.way.subarray(web.crossAt[e], web.crossAt[e + 1]);
      expect([...other].some(i => both.includes(i))).toBe(false);
    }
    expect(run(15697).pieces[0].skip).toBe(13);
  });

  it('never recalibrates just one arm of a changed motorway fork', () => {
    for (const street of [15697, 16915, 16918, 16914, 17794, 17913]) {
      const roads = readRoadSurvey(read('roads'));
      roads.streets[street].line[1]++;
      const arms = [15697, 16915, 16918, 16914, 17794, 17913].map(i => roads.streets[i]);
      const snapshot = structuredClone(arms);
      fitHatsudai(roads);
      expect(arms).toEqual(snapshot);
    }
  });

  it('fits the foot of deck 7 once, and only on its surveyed pair of tiles', () => {
    const bytes = read('-4_4'), s = decodeSheet(bytes);
    for (const k of [4, 8]) {
      const next = decodeSheet(bytes);
      next.tiles[k]!.floors.find(f => f.id === 7)!.borders[0].pts[0]++;
      const before = Buffer.from(encodeSheet(next));
      closeYamateRamp(next);
      expect(before.equals(encodeSheet(next))).toBe(true);
    }
    const earlier = Buffer.from(encodeSheet(s));
    closeYamateRamp(s);
    const once = Buffer.from(encodeSheet(s));
    closeYamateRamp(s);
    expect(once.equals(encodeSheet(s))).toBe(true);
    for (const k of [4, 8]) {
      const piece = s.tiles[k]!.parts.pop()!;
      expect(piece.t).toBe(PART.bank);
      expect(piece.p[0]).toBe(7);
      expect(piece.pts[1]).toBe(12511 - (k === 8 ? 12800 : 0));
    }
    const upper = s.tiles[4]!.lines[11], lower = s.tiles[8]!.lines[2];
    expect(upper.pts.slice(0, 2)).toEqual([9394, 12800]);
    expect(lower.pts.slice(-2)).toEqual([9394, 0]);
    const old = decodeSheet(bytes);
    upper.pts = old.tiles[4]!.lines[11].pts;
    lower.pts = old.tiles[8]!.lines[2].pts;
    const fresh = decodeSheet(bytes);
    fresh.tiles[4]!.lines[11].pts[2]++;
    closeYamateRamp(fresh);
    expect(fresh.tiles[8]!.lines[2].pts).toEqual(lower.pts);
    expect(earlier.equals(encodeSheet(s))).toBe(true);
  });

  it('keeps the strip outside the retaining wall free of deck heights', () => {
    const sheet = withStations(decodeSheet(read('-4_4')));
    const tile = sheet.tiles[8]!, raw = storeys(tile, [0, 0], 0);
    const built = buildNear(sheet, 8, () => .3)!;
    const floor = built.floors.find(c => c.id === 7)!;
    // The extra cell beyond each edge keeps a wheel on the very
    // edge supported, unless another car can drive alongside it.
    const { h } = tileOf(sheet, 8);
    let changed = 0, last = 0, joint = 0;
    for (const current of built.floors) {
      const before = raw.find(f => f.cells.id === current.id)!.cells;
      for (let i = 0; i < before.y.length; i++) {
        if (Object.is(before.y[i], current.y[i])) continue;
        const z = (before.j0 + Math.floor(i / before.w) + .5) * .5;
        const x = (before.i0 + i % before.w + .5) * .5;
        // Deck 8 retains every cell. At the end shared with the ground
        // only its extra row over the approach takes the height below.
        if (current.id === 8) {
          expect(x).toBeGreaterThan(73.38);
          expect(x).toBeLessThan(84.64);
          const excess = z - (99.88 + (x - 73.38) * 2.4 / 11.26);
          expect(excess).toBeGreaterThan(-.01);
          expect(excess).toBeLessThan(.65);
          const q = Math.floor(z * 2) * RASTER + Math.floor(x * 2);
          expect(built.kinds[q] & 127).toBe(KIND.road);
          const y = (h.at(x * 100, z * 100) + built.raise[q]) / 100;
          expect(Math.abs(current.y[i] - y)).toBeLessThan(.045);
          expect(Math.abs(current.y[i] - before.y[i])).toBeLessThan(.105);
          joint++;
          continue;
        }
        expect(current.id).toBe(7);
        expect(current.y[i]).toBeNaN();
        expect(z).toBeLessThan(52);
        const p = tile.floors.find(f => f.id === 7)!.borders[0].pts;
        let j = 3;
        while (p[j] < z * 100) j += 2;
        const edge = p[j - 3] + (p[j - 1] - p[j - 3]) * (z * 100 - p[j - 2]) / (p[j] - p[j - 2]);
        expect(x * 100).toBeLessThan(edge);
        last = z;
        changed++;
      }
    }
    expect(joint).toBeGreaterThan(20);
    expect(changed).toBeGreaterThan(60);
    // At z = 44 m the raised edge used to tip the passing taxi onto
    // its left wheels. The joint with the ramp is further south.
    expect(last).toBeGreaterThan(46);
    const roads = decodeRoads(read('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
    const marks = new Marks();
    marks.add('-4_4', sheet);
    const track = new Tracks(web, roads, marks);
    const run = web.runs.find(r => r.pieces.some(p => p.street === 17793))!;
    let samples = 0;
    for (let s = 0; s < run.length; s += .05) {
      const [x, z, dx, dz] = track.pose(run.first, s, 0, [0, 0, 0, 1]);
      // The right wheel of the city bus faces the wall.
      const X = x - dz * 1.075 + 2048, Z = z + dx * 1.075 - 2304;
      if (Z < 0 || Z > 47) continue;
      expect(floorAt(floor, X, Z)).toBeNull();
      samples++;
    }
    expect(samples).toBeGreaterThan(650);
  });

  it('supports the west edge down to street level and leaves the turn to the north open', () => {
    const sheet = withStations(decodeSheet(read('-4_4')));
    const walls: number[][] = [];
    for (const k of [4, 8]) {
      const { stops } = buildNear(sheet, k, () => .3)!;
      for (let i = 0; i < stops.length; i += 6) {
        const [x, z, u, v, lo, hi] = stops.subarray(i, i + 6);
        if (lo < 38.25 && hi > 40.4) walls.push([x, z + 32 * k, u, v + 32 * k]);
      }
    }
    // A 6.8 m transverse abutment facing north, then two sides.
    const end = walls.filter(([x, z, u, v]) => Math.abs((x + u) / 2 - 101.61) < .1 && Math.abs((z + v) / 2 - 253.11) < .1);
    expect(end).toHaveLength(1);
    const [x, z, u, v] = end[0];
    expect(Math.hypot(u - x, v - z)).toBeCloseTo(6.8, 3);
    const at = (z: number, left: number, right: number) => walls.some(([a, b, c, d]) => {
      if (b === d || (b - z) * (d - z) > 0) return false;
      const x = a + (c - a) * (z - b) / (d - b);
      return x >= left && x <= right;
    });
    for (let i = 0; i <= 276; i++) {
      const z = 253.5 + i / 10;
      expect(at(z, 92.4, 98.6)).toBe(true);
    }
    expect(at(218, 102, 107)).toBe(false);
  });

  it('keeps the two eastbound lanes together and turns past the nose of the wall', () => {
    const roads = decodeRoads(read('roads')), marks = new Marks();
    for (const key of ['-5_4', '-4_4']) marks.add(key, withStations(decodeSheet(read(key))));
    const web = weave(roads, { closed: CLOSED, nights: NIGHT }), tracks = new Tracks(web, roads, marks);
    const lane = (s: number) => web.runs.find(r => r.pieces.some(p => p.street === s))!;
    const at = (e: number, d: number) => tracks.pose(e, d, 0, [0, 0, 0, 1]);
    const k = lane(17484);
    expect(k.lanes).toBe(2);
    const offsets: number[] = [];
    for (let i = 0; i <= 100; i++) for (const e of [k.first, k.first + 1]) {
      const [x, z] = at(e, k.length * i / 100);
      offsets.push(((x + 2473.2) * 17.5 + (z - 2269.8) * 34.4) / Math.hypot(17.5, 34.4));
    }
    // The broken stripe is 1.2 to 1.5 m right of the survey axis.
    // Old lane centres were 20.3 and 24.0 m to the right.
    const left = offsets.filter((_, i) => i % 2 === 0), right = offsets.filter((_, i) => i % 2 === 1);
    expect(Math.min(...left)).toBeGreaterThan(-.12);
    expect(Math.max(...left)).toBeLessThan(.45);
    expect(Math.min(...right)).toBeGreaterThan(2.6);
    expect(Math.max(...right)).toBeLessThan(3.6);

    // A truck's 6.232 m by 2.158 m box against the parapet and the
    // house at the left turn from the side street. Signed distance to
    // at least one separating axis, including beyond the wall's tip.
    const check = (e: number, ax: number, az: number, bx: number, bz: number) => {
      expect(e).toBeGreaterThanOrEqual(0);
      const L = web.length[e], n = Math.ceil(L * 10);
      let least = Infinity;
      for (let i = 0; i <= n; i++) {
        const [x, z, dx, dz] = at(e, L * i / n);
        const u = (ax - x) * dx + (az - z) * dz, v = (az - z) * dx - (ax - x) * dz;
        const a = (bx - x) * dx + (bz - z) * dz, b = (bz - z) * dx - (bx - x) * dz;
        const l = 3.116, w = 1.079, s = v - b, t = a - u;
        const normal = (Math.abs(s * u + t * v) - l * Math.abs(s) - w * Math.abs(t)) / Math.hypot(s, t);
        least = Math.min(least, Math.max(normal, Math.min(u, a) - l, -Math.max(u, a) - l, Math.min(v, b) - w, -Math.max(v, b) - w));
      }
      expect(least).toBeGreaterThan(.2);
    };
    const forks = [...web.to.keys()].filter(e => e >= web.lanes && web.from[e] === lane(17498).first &&
      web.runOf[web.to[e]] === lane(17499).id);
    expect(forks).toHaveLength(2);
    for (const e of forks) check(e, -2369.03, 2227.27, -2355.29, 2218.36);
    const side = lane(17793), south = lane(17792);
    expect(south.pieces.map(p => p.street)).toEqual([17792]);
    expect(side.pieces.map(p => p.street)).toEqual([17793, 17523]);
    check(south.first, -1971.92, 2394.48, -1970, 2387.81);
    check(side.first, -1952.34, 2317.2, -1955.82, 2334.22);
    const turn = web.to.findIndex((b, e) => e >= web.lanes && b === side.first && web.from[e] !== south.first);
    check(turn, -1963.03, 2338.54, -1964.06, 2342.89);
  });
});
