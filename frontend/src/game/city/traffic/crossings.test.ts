// The level crossings of a made-up town with a railway across it: shut by the clock, in time for every train, and nobody is
// on the rails when one comes.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PER, PROP, SHEET, TILE, decodeRoads, decodeSheet, type CityIndex, type Track } from '../format';
import { CLEAR, ENTRY, EXIT, FALL, LevelCrossings, SIDE, WARN, cut, levelCrossings } from './crossings';
import { FLEET, TOWN, fleetOf } from './fleet';
import { BESIDE, CrossingGates } from './CrossingGates';
import { weave } from './paths';
import { CAR, JR, LOCAL, railways, spot, trains, type Line } from './rails';
import { Schedule } from './schedule';
import { testTown } from './testTown';
import { EPOCH, Timetable } from './timetable';
import { Marks } from './tracks';
import { MODE, Traffic, type Build, type Ground, type Player } from './Traffic';

const roads = testTown();
/** two tracks from the west to the east, across all seven streets that lead north and south */
const track = (z: number): Track => ({ pts: Array.from({ length: 80 }, (_, i) => [-900 + 30 * i, z, 0]).flat(), level: 0, main: true, name: 0 });
const LINE: Line = { id: 'local', names: /^環状線$/, from: [-900, 302], model: 'commuter', cars: 8, top: 85, every: 200, stops: [{ x: 60, z: 302, stay: 25 }] };
const ways = railways([track(300), track(303.8)], ['環状線'], [LINE]), list = levelCrossings(roads, ways), HALF = (LINE.cars * CAR) / 2;
/** an evening far from the clock's zero, as the real one is */
const E = 1482000;

type Inside = { [K in keyof Timetable]: Timetable[K] } & { fore: Int32Array; last: Int32Array };

/** by the trains' own places: whether one is on a crossing, for each second from `from` on */
function busy(from: number, n: number) {
  const out = list.map(() => new Uint8Array(n)), p = new Float64Array(3);
  for (let i = 0; i < n; i++) for (const t of trains(ways, from + i)) for (let s = t.s - HALF; s <= t.s + HALF; s += 4) {
    spot(ways[t.way], s, p);
    list.forEach((c, k) => {
      if (Math.abs((p[1] - c.z) * c.dx - (p[0] - c.x) * c.dz) < c.wide && Math.abs((p[0] - c.x) * c.dx + (p[1] - c.z) * c.dz) < c.deep) out[k][i] = 1;
    });
  }
  return out;
}

describe('level crossings', () => {
  it('are found where streets lie across the rails, both tracks as one', () => {
    expect(ways.length).toBe(2);
    expect(list.length).toBe(7);
    for (const c of list) {
      expect(c.passes.length).toBe(2);
      expect(c.over.length).toBe(1);
      expect(c.deep).toBeCloseTo(1.9 + SIDE, 1);
      expect(c.over[0].to - c.over[0].from).toBeCloseTo(3.8 + 2 * SIDE, 1);
    }
    const L = new LevelCrossings(list), c = list[3];
    expect(L.at(c.x + 2, c.z - 3)).toBe(3);
    expect(L.at(c.x, c.z + 20)).toBe(-1);
    expect(L.shut(-1, E * EPOCH)).toBe(false);
  });

  it('are shut in time for every train and never open with one on them', () => {
    const N = 3600, from = E * EPOCH, L = new LevelCrossings(list), on = busy(from, N);
    list.forEach((_, k) => {
      let bell = -1e9, down = -1e9, last = -1e9, came = 0, shut = 0;
      for (let i = 0; i < N; i++) {
        const t = from + i, is = L.shut(k, t), all = is && L.arm(k, t, true) === 1 && L.arm(k, t, false) === 1;
        if (!is) bell = 1e9;
        else if (bell > 1e8) bell = i;
        if (!all) down = 1e9;
        else if (down > 1e8) down = i;
        if (is) shut++;
        if (!on[k][i]) continue;
        expect(all).toBe(true);
        // (what began before the test did is not judged)
        if (last < i - 1 && bell > 0) {
          came++;
          expect(i - bell).toBeGreaterThanOrEqual(WARN - 1);
          expect(i - down).toBeGreaterThanOrEqual(WARN - EXIT - FALL - 1);
        }
        last = i;
      }
      // 36 trains an hour here, some two at a time, some standing at the station beside it: it opens in between all the same
      expect(came).toBeGreaterThan(15);
      expect(shut / N).toBeGreaterThan(0.2);
      expect(shut / N).toBeLessThan(0.9);
    });
  });

  it('open soon after the last train, the arms one drives in under before the others', () => {
    const L = new LevelCrossings(list), t0 = E * EPOCH;
    let seen = 0;
    for (let t = t0; t < t0 + 1200; t += 0.5) {
      const { from, to } = L.when(2, t);
      if (t !== Math.ceil(2 * from) / 2) continue;
      seen++;
      expect(L.arm(2, from + ENTRY - 0.1, false)).toBe(0);
      expect(L.arm(2, from + ENTRY + FALL / 2, false)).toBeCloseTo(0.5, 5);
      expect(L.arm(2, from + ENTRY + FALL / 2, true)).toBeLessThan(0.2);
      expect(L.arm(2, from + EXIT + FALL, true)).toBe(1);
      expect(L.shut(2, to - 0.01)).toBe(true);
      expect(L.shut(2, to + 0.01)).toBe(false);
      expect(L.arm(2, to + 5, false)).toBe(0);
      expect(busy(Math.floor(to - CLEAR) - 2, 3)[2][0]).toBe(1);
    }
    expect(seen).toBeGreaterThan(4);
  });

  it('are the same whenever and in whatever order they are asked', () => {
    const a = new LevelCrossings(list), b = new LevelCrossings(list), at = (i: number) => E * EPOCH + ((i * 7919) % 5000) + 0.25;
    const say = (L: LevelCrossings, i: number) => [L.shut(i % 7, at(i)), L.arm(i % 7, at(i), false), L.soon(i % 7, at(i), 12)].join();
    const first = Array.from({ length: 5000 }, (_, i) => say(a, i));
    for (let i = 4999; i >= 0; i--) expect(say(b, i)).toBe(first[i]);
  });
});

describe.each([['today\'s cars', FLEET], ['the town\'s own', TOWN]] as const)('the traffic at the crossings: %s', (_, kinds) => {
  const town = cut(roads, list), web = weave(town, { crossings: list }), fleet = fleetOf(kinds);

  it('never on the rails when a train comes, nor standing there', () => {
    // one way for each lane over each crossing: two streets of one lane, one of four, the others of two
    const over = Array.from({ length: web.n }, (_, w) => w).filter((w) => web.rails[w]);
    expect(over.length).toBe(14);
    const from = E * EPOCH, N = 1200, on = busy(from, N + 6), T = new Timetable(web, town.controllers, fleet, 7, E, 1, new LevelCrossings(list)) as unknown as Inside;
    let passed = 0, waited = 0, overlap = 0;
    const inside = SIDE - 1.5, was = new Int32Array(T.n).fill(-1);
    while (T.t < from + N - 1) {
      T.step();
      const i = T.t - from;
      if (i < 0) continue;
      for (let e = 0; e < web.n; e++) for (let q = T.last[e]; q >= 0 && T.fore[q] >= 0; q = T.fore[q]) if (T.s[T.fore[q]] - T.len[T.fore[q]] < T.s[q]) overlap++;
      for (const w of over) {
        const k = web.rails[w] - 1, L = web.length[w], look = (c: number, s: number) => {
          if (s < inside || s - T.len[c] > L - inside) return;
          for (let a = 0; a <= 5; a++) expect(on[k][i + a], `a train ${a} s after a car stood on crossing ${k}`).toBe(0);
          expect(T.v[c], `a car on crossing ${k}`).toBeGreaterThan(0.3);
        };
        for (let c = T.last[w]; c >= 0; c = T.fore[c]) {
          look(c, T.s[c]);
          if (was[c] !== w) passed++;
          was[c] = w;
        }
        for (let c = T.last[web.to[w]]; c >= 0; c = T.fore[c]) if (T.s[c] < T.len[c]) look(c, T.s[c] + L);
        for (let c = T.last[web.from[w]]; c >= 0; c = T.fore[c]) if (T.v[c] < 0.3 && web.length[web.from[w]] - T.s[c] < 60) waited++;
      }
    }
    expect(overlap).toBe(0);
    expect(passed).toBeGreaterThan(60);
    expect(waited).toBeGreaterThan(100);
  }, 60000);

  it('goes the same whoever else asks in between', () => {
    const both = new LevelCrossings(list), make = (e: number, l: LevelCrossings) => new Timetable(web, town.controllers, fleet, 7, e, 1, l), a = make(E, both), next = make(E + 1, both), alone = make(E, new LevelCrossings(list));
    for (let i = 0; i < 700; i++) a.step(), next.step(), alone.step();
    expect(Array.from(a.el)).toEqual(Array.from(alone.el));
    expect(Array.from(a.s)).toEqual(Array.from(alone.s));
  }, 60000);
});

describe('a player who stands behind a level crossing', () => {
  const town = cut(roads, list), web = weave(town, { crossings: list }), fleet = fleetOf(FLEET);
  const builds: Build[] = FLEET.map((k) => ({ nose: k.length / 2, front: k.length / 2 - 0.85, rear: 0.95 - k.length / 2, track: k.width / 2 - 0.12, radius: 0.32, height: 1.4 }));
  const flat: Ground = { surface: () => 0, heightAt: () => 0, kindAt: () => 0 };
  const from = E * EPOCH + 150, N = 330;
  let grown = 0;

  // (a street of two lanes and the one of four)
  it.each([[1, [1.8]], [3, [1.9, 5.4]]] as const)('makes nobody wait on the rails, nor lose his way: crossing %i', (k, lanes) => {
    const c = list[k], on = busy(from, N + 1)[k], T = new Traffic(flat, FLEET, builds, town.controllers, null), S = new Schedule(web, town, fleet, 7, new Marks(), () => true, new LevelCrossings(list));
    T.crossings = new LevelCrossings(list);
    // (one drives on the left: +z has x to its left)
    const me: Player[] = lanes.map((o) => ({ x: c.x + o, z: c.z + c.deep + 10, heading: 0, speed: 0, halfLength: 2.2, halfWidth: 0.9 })), eye = new Vector3(c.x, 2, c.z);
    let hit = 0, stood = 0, waited = 0, long = 0, astray = 0, asked = -1;
    const came = new Set<number>(), past = new Set<number>();
    for (let t = from; t < from + N; t += 0.05) {
      if (t - asked > 0.25) {
        asked = t;
        for (const s of S.advance(t, c.x, c.z, 1e9, { keep: T.old })) T.feed(s);
      }
      T.update(t, 0.05, eye, me);
      for (const q of T.shown) {
        if (q.line.length > 64 * 8) long++;
        // a car held up is somewhere on its line still, which lies on the streets
        if (q.mode === MODE.late) {
          let near = 1e9;
          for (let i = 0; i < Math.min(q.n, q.line.length / 8); i++) near = Math.min(near, Math.hypot(q.line[8 * i + 1] - q.x, q.line[8 * i + 2] - q.z));
          if (near > 25) astray++;
        }
        if (Math.abs(q.x - c.x) < c.wide + 1 && Math.cos(q.heading) > 0.9) q.z < c.z - c.deep ? came.add(q.key) : q.z > me[0].z + 5 && came.has(q.key) && past.add(q.key);
        if (q.v > 0.3 || Math.abs(q.x - c.x) > c.wide) continue;
        const d = Math.abs(q.z - c.z) - q.kind.length / 2;
        if (d < SIDE - 0.4) stood++, (hit += on[Math.floor(t - from)]);
        else if (q.z < c.z && d < c.deep + 25) waited++;
      }
    }
    expect(hit).toBe(0);
    // (one that was on the rails when he appeared before it may have to stand there for a while)
    expect(stood * 0.05).toBeLessThan(60);
    expect(waited * 0.05).toBeGreaterThan(60);
    grown += long;
    // (on the wide street, where there is a way round him)
    expect(past.size).toBeGreaterThan(k === 3 ? 8 : 0);
    expect(astray).toBe(0);
  }, 60000);
  // (whom he holds up at which of the two hangs on the fleet; without anybody whose line grows that long this tells nothing)
  it('has held somebody up for so long that his line had to grow', () => expect(grown).toBeGreaterThan(0));
});

describe('the gates', () => {
  /** a post's record as the tiles hand it over: its foot, the way it looks, the arm's length (dm) and its side */
  const post = (x: number, z: number, angle: number, exit: boolean) => [x, 0, z, angle, 2 * 32 + (exit ? 1 : 0)];
  const L = new LevelCrossings(list), c = list[1];
  let from = E * EPOCH;
  while (!L.shut(1, from)) from += 0.5;
  const to = L.when(1, from).to, open = L.when(1, from).from;

  it('ring and come down by the clock, and are up again', () => {
    const G = new CrossingGates(L), at = (t: number) => (G.update(t, 0.016, []), { ...G.count });
    G.add('a', 0, 0, new Float32Array([...post(c.x - 4, c.z - c.deep, Math.PI, false), ...post(c.x + 4, c.z - c.deep, Math.PI, true)]));
    // (one where no train comes stays as it is)
    G.add('b', 1000, 2000, new Float32Array(post(5, 5, 0, false)));
    expect(at(open - 1)).toEqual({ posts: 3, down: 0, lit: 0 });
    expect(at(open + 1)).toEqual({ posts: 3, down: 0, lit: 2 });
    expect(at(open + EXIT + FALL)).toEqual({ posts: 3, down: 2, lit: 2 });
    expect(at(to + 6)).toEqual({ posts: 3, down: 0, lit: 0 });
    G.remove('a');
    expect(at(open + EXIT + FALL)).toEqual({ posts: 1, down: 0, lit: 0 });
    G.dispose();
  });

  it('are pushed aside by whoever drives through, the way he goes, and swing back', () => {
    const G = new CrossingGates(L), arm = () => Array.from((G as unknown as { arms: { data: Float32Array } }).arms.data.slice(4, 7)), t = open + EXIT + FALL + 2, me: Player = { x: c.x - 2.5, z: c.z - c.deep, heading: 0, speed: 5, halfLength: 2.2, halfWidth: 0.9 };
    // (a post on the left of whoever comes from the north: its arm goes to his right)
    G.add('a', 0, 0, new Float32Array(post(c.x, c.z - c.deep, Math.PI, false)));
    G.update(t, 0.016, []);
    expect(arm()[0]).toBeCloseTo(-1, 2);
    for (let i = 0; i < 30; i++) G.update(t, 0.016, [me]);
    expect(arm()[2]).toBeGreaterThan(0.85);
    for (let i = 0; i < 120; i++) G.update(t, 0.016, []);
    expect(arm()[0]).toBeCloseTo(-1, 2);
    // backwards out again: the other way
    for (let i = 0; i < 30; i++) G.update(t, 0.016, [{ ...me, speed: -5 }]);
    expect(arm()[2]).toBeLessThan(-0.85);
    G.dispose();
  });
});

const PACK = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
describe.runIf(existsSync(`${PACK}index.json`))('the crossings of the pack', () => {
  const index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex, streets = decodeRoads(gunzipSync(readFileSync(`${PACK}roads.bin`)));
  const all = levelCrossings(streets, railways(index.tracks, index.lines, [...JR, LOCAL])), L = new LevelCrossings(all), posts: { x: number; z: number; exit: boolean }[] = [];
  for (const f of readdirSync(PACK)) {
    const m = /^(-?\d+)_(-?\d+)\.bin$/.exec(f);
    if (m) decodeSheet(gunzipSync(readFileSync(`${PACK}${f}`))).tiles.forEach((t, k) => t?.props.forEach((p) => p.t === PROP.gate && posts.push({ x: +m[1] * SHEET + (k % PER) * TILE + p.x, z: +m[2] * SHEET + Math.floor(k / PER) * TILE + p.z, exit: (p.p & 1) === 1 })));
  }
  it('have every post that stands at them, no post is between two, and the others are far from all trains', () => {
    expect(posts.length).toBeGreaterThan(20);
    for (const p of posts) {
      const mine = all.filter((_, i) => new LevelCrossings([all[i]]).at(p.x, p.z, BESIDE) === 0), next = Math.min(...all.map((c) => Math.hypot(c.x - p.x, c.z - p.z)));
      expect(mine.length, `the post at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${next.toFixed(0)} m from the next crossing`).toBe(next < 60 ? 1 : 0);
    }
  });
  it('ring where a post stands, and not where only lanes lead over the rails', () => {
    const own = new Set(posts.map((p) => L.at(p.x, p.z, BESIDE)));
    expect(all.filter((c) => c.still).length).toBeGreaterThan(0);
    all.forEach((c, i) => c.still && expect(own.has(i), `the lane at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBe(false));
  });
});
