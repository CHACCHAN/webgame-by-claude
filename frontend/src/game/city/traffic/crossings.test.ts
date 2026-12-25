// The level crossings of a made-up town with a railway across it: shut by the clock, in time for every train, and nobody is
// on the rails when one comes.
import { describe, expect, it } from 'vitest';
import type { Track } from '../format';
import { CLEAR, ENTRY, EXIT, FALL, LevelCrossings, SIDE, WARN, cut, levelCrossings } from './crossings';
import { FLEET, TOWN, fleetOf } from './fleet';
import { CrossingGates } from './CrossingGates';
import { weave } from './paths';
import { CAR, railways, spot, trains, type Line } from './rails';
import { testTown } from './testTown';
import { EPOCH, Timetable } from './timetable';
import type { Player } from './Traffic';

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
