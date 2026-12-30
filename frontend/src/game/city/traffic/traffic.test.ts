import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GROUP_CAR, GROUP_PROXY, RAPIER, groups, initRapier } from '../../vehicle/PhysicsWorld';
import { HOLD, ROAD } from '../format';
import { light } from '../signals';
import { FLEET, fleetOf, TOWN } from './fleet';
import { SLOTS, TURN, like, weave, lanesOf, type Web } from './paths';
import { BACK, FIELDS, FLAG, SPOT, Schedule, wanted, type Second } from './schedule';
import { testTown } from './testTown';
import { EPOCH, TRAIL, Timetable, type Fleet } from './timetable';
import { Marks } from './tracks';
import { Parked } from './Parked';
import { TownLife, type Vehicle } from './TownLife';
import { MODE, Traffic, type Build, type Car, type Ground, type Player } from './Traffic';

const roads = testTown(), web = weave(roads), fleet: Fleet = fleetOf(FLEET);
/** (what sticks out before and behind the axles: less than a fifth of a scooter) */
const out = (k: { length: number }, most: number) => k.length / 2 - Math.min(most, 0.19 * k.length);
const builds: Build[] = FLEET.map((k) => ({ nose: k.length / 2, front: out(k, 0.85), rear: -out(k, 0.95), track: k.width / 2 - 0.12, radius: 0.32, height: 1.4 }));
const flat: Ground = { surface: () => 0, heightAt: () => 0, kindAt: () => 0 };
/** an evening far from the clock's zero, as the real one is */
const E = 1482000;

/** the state's insides, for the test */
type Inside = { [K in keyof Timetable]: Timetable[K] } & { fore: Int32Array; first: Int32Array; last: Int32Array; clear: Uint8Array };

/** Drives a timetable and counts what must never happen. */
function watch(web: Web, controllers: typeof roads.controllers, T: Inside, steps: number) {
  const s = new Float64Array(T.n), v = new Float64Array(T.n), el = new Int32Array(T.n), bad = { overlap: 0, red: 0, stops: 0, passed: 0, moved: 0 };
  for (let i = 0; i < steps; i++) {
    s.set(T.s), v.set(T.v), el.set(T.el);
    T.step();
    for (let e = 0; e < web.n; e++) for (let q = T.last[e]; q >= 0 && T.fore[q] >= 0; q = T.fore[q]) if (T.s[T.fore[q]] - T.len[T.fore[q]] < T.s[q]) bad.overlap++;
    for (let c = 0; c < T.n; c++) {
      if (T.el[c] < 0 || el[c] < 0) continue;
      if (T.v[c] > 3) bad.moved++;
      if (el[c] >= web.lanes) continue;
      for (let h = web.holdAt[el[c]]; h < web.holdAt[el[c] + 1]; h++) {
        const line = web.holds.at[h], to = T.el[c] === el[c] ? T.s[c] : s[c] + (v[c] + T.v[c]) / 2;
        if (!(s[c] < line - 1e-9 && to >= line)) continue;
        if (web.holds.kind[h] === HOLD.stop && v[c] > 4) bad.stops++;
        if (web.holds.kind[h] !== HOLD.signal) continue;
        // when within the second it went over the line
        const dv = T.v[c] - v[c], d = line - s[c], x = Math.abs(dv) < 1e-9 ? d / v[c] : (Math.sqrt(Math.max(0, v[c] * v[c] + 2 * dv * d)) - v[c]) / dv, k = web.holds.light[h];
        bad.passed++;
        if (light(controllers[k >> 1], (k & 1) as 0 | 1, T.t - 1 + x) === 'red') bad.red++;
      }
    }
  }
  return bad;
}

/** Where the big ones of a fleet drive: their ways across junctions, how many of them were too tight for them, how many led onto other streets than theirs. */
function rounds(web: Web, T: Inside, fleet: Fleet, steps: number) {
  const el = new Int32Array(T.n), out = { ways: 0, tight: 0, astray: 0 };
  for (let i = 0; i < steps; i++) {
    el.set(T.el);
    T.step();
    for (let c = 0; c < T.n; c++) {
      const big = fleet.heavy![T.type[c]], e = T.el[c];
      if (!big || e === el[c] || e < web.lanes) continue;
      const { cls } = web.runs[web.runOf[web.to[e]]];
      out.ways++;
      if (web.tight[e] < big.bend) out.tight++;
      if (cls < big.streets[0] || cls > big.streets[1]) out.astray++;
    }
  }
  return out;
}

/** one player's view of the traffic: the worker's part and the main thread's, without a worker */
class Client {
  readonly traffic: Traffic;
  private readonly schedule: Schedule;
  private asked = -1;
  constructor(public x: number, public z: number, physics: { world: RAPIER.World } | null = null, share = 1, web_ = web, roads_ = roads, marks = new Marks(), ground = flat) {
    this.schedule = new Schedule(web_, roads_, fleet, 7, marks);
    this.traffic = new Traffic(ground, FLEET, builds, roads_.controllers, physics);
    this.traffic.share = share;
  }
  camera: PerspectiveCamera | undefined;
  tick(now: number, dt = 1 / 60, players: Player[] = []) {
    if (now - this.asked > 0.25) {
      this.asked = now;
      for (const s of this.schedule.advance(now, this.x, this.z, 1e9, { keep: this.traffic.old })) this.traffic.feed(s);
    }
    this.traffic.update(now, dt, new Vector3(this.x, 2, this.z), players, this.camera);
  }
  /** looks around: 0 = +z, a quarter turn = +x */
  look(heading: number) {
    const c = (this.camera ??= new PerspectiveCamera(60, 16 / 9, 0.1, 2000));
    c.position.set(this.x, 2, this.z);
    c.lookAt(this.x + Math.sin(heading), 2, this.z + Math.cos(heading));
    c.updateMatrixWorld();
  }
  car(key: number) {
    const c = this.traffic.cars.get(key);
    return c?.shown ? c : undefined;
  }
}
const overlap = (a: Car, b: Car) => {
  const s = Math.sin(a.heading), k = Math.cos(a.heading), t = Math.sin(b.heading), u = Math.cos(b.heading), dx = b.x - a.x, dz = b.z - a.z, hl = b.kind.length / 2, hw = b.kind.width / 2, al = a.kind.length / 2, aw = a.kind.width / 2, p = Math.abs(s * t + k * u), q = Math.abs(s * u - k * t);
  return Math.abs(dx * s + dz * k) < al + p * hl + q * hw - 0.1 && Math.abs(dx * k - dz * s) < aw + q * hl + p * hw - 0.1 && Math.abs(dx * t + dz * u) < hl + p * al + q * aw - 0.1 && Math.abs(dx * u - dz * t) < hw + q * al + p * aw - 0.1;
};

describe('the timetable', () => {
  it.each([1, 2, 14])('rebuilds the seconds after rewinding by %i s at a different observation point', seconds => {
    const make = () => new Schedule(web, roads, fleet, 7, new Marks());
    const t = E * EPOCH + 85, previous = make();
    previous.advance(t + seconds, 70, 70);
    const read = (s: Schedule) => s.advance(t, 610, 620, 1e9, { again: true });
    const old = read(previous), fresh = read(make());
    expect(old.map(s => s.t)).toEqual(fresh.map(s => s.t));
    expect(fresh.find(s => s.t === t)!.cars.length).toBeGreaterThan(0);
    for (const [i, second] of old.entries()) {
      expect(second.cars).toEqual(fresh[i].cars);
      expect(second.lines).toEqual(fresh[i].lines);
      expect(second.born).toEqual(fresh[i].born);
    }
  });
  it('lets nobody drive into another, through a red light or over a stop line without slowing', () => {
    const T = new Timetable(web, roads.controllers, fleet, 7, E, 3) as unknown as Inside, bad = watch(web, roads.controllers, T, 1200);
    expect(bad.overlap).toBe(0);
    expect(bad.red).toBe(0);
    expect(bad.stops).toBe(0);
    // (and there is traffic)
    expect(bad.passed).toBeGreaterThan(500);
    expect(bad.moved).toBeGreaterThan(20000);
  });
  it('knows no lane against a one-way street, and drives on the left', () => {
    for (const r of web.runs) for (const p of r.pieces) {
      const s = roads.streets[p.street], [fwd, back] = lanesOf(s);
      expect(s.oneway && p.back).toBe(false);
      if (s.oneway) continue;
      // the other direction's lanes lie to the right of its own
      const sign = p.back ? -1 : 1, own = (p.back ? back : fwd).map((o) => o * sign), other = (p.back ? fwd : back).map((o) => o * sign);
      expect(Math.max(...own)).toBeLessThanOrEqual(Math.min(...other) + 1e-9);
    }
  });
  it('is the same whoever works it out', () => {
    const A = new Timetable(web, roads.controllers, fleet, 7, E, 2), B = new Timetable(web, roads.controllers, fleet, 7, E, 2), other = new Timetable(web, roads.controllers, fleet, 8, E, 2);
    for (let i = 0; i < 400; i++) A.step(), B.step(), other.step();
    expect(Array.from(A.el)).toEqual(Array.from(B.el));
    expect(Array.from(A.odo)).toEqual(Array.from(B.odo));
    expect(Array.from(A.odo)).not.toEqual(Array.from(other.odo));
  });
});

describe('streets of the third class', () => {
  it('are as full as those of the next when they are wide and driven both ways, and sought after where one lives by night', () => {
    // the first row, 6, 7 and 9 m from kerb to kerb
    const row = (wide: number, oneway = false) => {
      const town = testTown();
      for (const s of town.streets) if (s.line[1] < 200 && s.line[3] < 200 && s.line[1] > -200 && s.line[3] > -200) (s.cls = ROAD.tertiary), (s.l = s.r = 5 * wide), (s.fwd = 1), (s.back = oneway ? 0 : 1), (s.oneway = oneway);
      return town;
    }, table = [0, 0, 1, 3.5, 7, 10, 10, 9], full = (town: typeof roads, nights?: { x: number; z: number; r: number }[]) => {
      const w = weave(town, { nights }), own = w.runs.filter((r) => r.cls === ROAD.tertiary).map((r) => Math.round(1000 * like(r, table)) / 1000);
      // (what turning off a bigger street into one of them weighs)
      const off = w.runs.flatMap((r) => (r.cls === ROAD.tertiary ? [] : Array.from({ length: w.moveAt[r.id + 1] - w.moveAt[r.id] }, (_, k) => w.moveAt[r.id] + k))).find((m) => w.runs[w.moves.to[m]].cls === ROAD.tertiary)!;
      return [Math.min(...own), Math.max(...own), w.moves.weight[off]];
    };
    expect(full(row(6)).slice(0, 2)).toEqual([3.5, 3.5]);
    expect(full(row(7)).slice(0, 2)).toEqual([5.25, 5.25]);
    expect(full(row(9)).slice(0, 2)).toEqual([7, 7]);
    expect(full(row(9, true)).slice(0, 2)).toEqual([3.5, 3.5]);
    expect(full(row(9))[2] / full(row(6))[2]).toBeCloseTo(500 / 110, 6);
    expect(full(row(9), [{ x: 360, z: 0, r: 900 }])[2]).toBeCloseTo(4 * full(row(9))[2], 6);
    for (const r of web.runs) expect(like(r, table)).toBe(table[r.cls]);
  });
});

describe('buses', () => {
  // poles on the left of either direction, in the middle of every block of the bigger streets (rows 1, 3, 5: 3.6 and 7.5 m from the middle to the kerb)
  const poles = [1, 3, 5].flatMap((j) => Array.from({ length: 6 }, (_, i) => [-1, 1].flatMap((k) => [1200 * i + 600, 1200 * j + (i === 3 || i === 4 ? 60 : 0) + k * (j === 3 ? 83 : 44)])).flat()), served = weave(roads, { stops: poles }), kinds = fleetOf(TOWN), BUS = TOWN.findIndex((k) => k.id === 'bus');
  it('call at the stops on their left, for as long as people need, and hold nobody up in a junction', () => {
    expect(served.calls.length).toBe(poles.length / 2 - 1); // (one way leads into the corner between two one-way streets and nowhere from there: nobody drives it)
    for (let l = 0; l < served.lanes; l++) for (let k = served.callAt[l]; k < served.callAt[l + 1]; k++) expect(served.slotOf[l]).toBe(0), expect(served.calls[k]).toBeGreaterThan(40), expect(served.calls[k]).toBeLessThan(75);
    // (many buses, so that there is something to see)
    const T = new Timetable(served, roads.controllers, { ...kinds, share: kinds.share.map((s, k) => (k === BUS ? 60 : s)) }, 7, E) as unknown as Inside, at = new Map<number, number>(), calls: number[] = [];
    let overlap = 0;
    for (let i = 0; i < 1350; i++) {
      T.step();
      for (let c = 0; c < T.n; c++) {
        const e = T.el[c];
        if (e < 0 || T.type[c] !== BUS) continue;
        let here = false;
        if (e < served.lanes && T.v[c] < 0.2) for (let k = served.callAt[e]; k < served.callAt[e + 1]; k++) here ||= Math.abs(served.calls[k] - T.s[c]) < 1.6;
        if (here) at.set(c, (at.get(c) ?? 0) + 1), expect(T.s[c] - T.len[c]).toBeGreaterThan(0);
        else if (at.has(c)) calls.push(at.get(c)!), at.delete(c);
      }
      for (let e = 0; e < served.n; e++) for (let q = T.last[e]; q >= 0 && T.fore[q] >= 0; q = T.fore[q]) if (T.s[T.fore[q]] - T.len[T.fore[q]] < T.s[q]) overlap++;
    }
    expect(overlap).toBe(0);
    expect(calls.length).toBeGreaterThan(50);
    expect(calls.filter((s) => s >= 15 && s <= 26).length / calls.length).toBeGreaterThan(0.9);
  });
  it('are the only ones: a town without them drives as if there were no stops', () => {
    const none = fleetOf(TOWN.filter((k) => k.id !== 'bus')), a = new Timetable(served, roads.controllers, none, 7, E), b = new Timetable(web, roads.controllers, none, 7, E);
    for (let i = 0; i < 500; i++) a.step(), b.step();
    expect(Array.from(a.s)).toEqual(Array.from(b.s)), expect(Array.from(a.el)).toEqual(Array.from(b.el));
  });
});

describe('whoever turns off at a signal', () => {
  const walked = weave(roads, { walkers: true }), over = Array.from({ length: walked.n }, (_, w) => w).filter((w) => walked.crowd[w] > 0);
  /** those who come to the crosswalks behind a turn, how many while the people are on them, how long they stood before them then, and how long somebody who had leave to go on (a second before already) stood in the junction when the others' green came */
  const turned = (web: Web) => {
    const T = new Timetable(web, roads.controllers, fleet, 7, E) as unknown as Inside, was = { s: new Float64Array(T.n), el: new Int32Array(T.n), clear: new Uint8Array(T.n) }, count = { over: 0, early: 0, waited: 0, late: 0 };
    for (let i = 0; i < 1350; i++) {
      was.s.set(T.s), was.el.set(T.el), was.clear.set(T.clear);
      T.step();
      for (const w of over) {
        const z = walked.zebra[w], L = web.length[w], to = web.to[w], own = web.light[w] & 1, g = roads.controllers[web.light[w] >> 1], first = g.cycle * g.split, h = (((T.t + g.offset) % g.cycle) + g.cycle) % g.cycle, since = own ? h - first : h, green = (own ? g.cycle - first : first) - 6, people = since >= 0 && since < Math.min(walked.crowd[w], 0.45 * green);
        const look = (c: number, s: number, before: number) => {
          if (before < z && s >= z) count.over++, people && count.early++;
          if (T.v[c] < 0.3 && s > 0 && s < z) people && s > z - 3 ? count.waited++ : since > green + 5 && T.clear[c] && was.clear[c] && count.late++;
        };
        for (let c = T.last[w]; c >= 0; c = T.fore[c]) look(c, T.s[c], was.el[c] === w ? was.s[c] : -1);
        for (let c = T.last[to]; c >= 0; c = T.fore[c]) if (was.el[c] === w) look(c, T.s[c] + L, was.s[c]);
        else if (was.el[c] === to && T.trailEl[c * TRAIL + ((T.trail[c] - 1 + TRAIL) % TRAIL)] === w) look(c, T.s[c] + L, was.s[c] + L);
      }
    }
    return count;
  };
  it('stands before the crosswalk until the people who set out with him are over', () => {
    expect(over.length).toBeGreaterThan(20);
    for (const w of over) expect(walked.light[w]).toBeGreaterThan(1), expect(walked.crowd[w]).toBeLessThan(20), expect(walked.zebra[w]).toBeGreaterThan(2);
    // (nothing of it where nobody walks: there they drive as ever)
    expect(web.crowd.every((s) => s === 0)).toBe(true);
    const plain = turned(web), now = turned(walked);
    expect(plain.early).toBeGreaterThan(100);
    expect(now.early).toBe(0);
    expect(now.waited).toBeGreaterThan(200);
    // fewer turn off than without them, as at any crossing full of people, but it goes on, and none of them is caught in the junction
    expect(now.over).toBeGreaterThan(0.75 * plain.over);
    expect(now.late).toBe(0);
  });
  /** the crosswalks before the signals, as a list; `light`: with which vehicles the people of one walk */
  const crosswalks = (town: typeof roads, light: (s: (typeof roads.streets)[0], signal: number, phase: number) => number) => town.streets.flatMap((s) => [s.a, s.b].flatMap((node, end) => {
    const { signal } = town.nodes[node], [ax, az, bx, bz] = s.line, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, d = end ? L - s.mb - 10 : s.ma + 10, x = ax + ux * d, z = az + uz * d, w = s.l + 10, row = Math.abs(ux) > Math.abs(uz);
    return signal ? [x + uz * w, z - ux * w, x - uz * w, z + ux * w].map(Math.round).concat(light(s, signal, row ? 0 : 1)) : [];
  }));
  it('knows the crosswalks from a list as well, also those that follow the signals next to his', () => {
    const own = weave(roads, { walkers: true, crosswalks: crosswalks(roads, (_, signal, phase) => 2 * signal + 1 - phase) });
    for (const w of over) expect(own.over[w]).toBe(walked.light[w]), expect(Math.abs(own.zebra[w] - walked.zebra[w])).toBeLessThan(4), expect(own.crowd[w]).toBeGreaterThan(5);
    // (whoever goes straight on meets none: his light keeps them off)
    for (let w = own.lanes; w < own.n; w++) if (own.moves.turn[own.moveOf[w]] === TURN.ahead) expect(own.crowd[w]).toBe(0);
    // a light of another round for all of them
    const more = { ...roads, controllers: [...roads.controllers, { cycle: 70, offset: 11, split: 0.5 } as (typeof roads.controllers)[0]] }, no = more.controllers.length - 1, web = weave(more, { walkers: true, crosswalks: crosswalks(more, () => 2 * no) });
    const drive = (W: Web) => {
      const T = new Timetable(W, more.controllers, fleet, 7, E) as unknown as Inside, el = new Int32Array(T.n), at = new Float64Array(T.n), count = { over: 0, early: 0 };
      for (let i = 0; i < 1350; i++) {
        el.set(T.el), at.set(T.s), T.step();
        const since = (T.t + 11) % 70;
        for (const w of over) for (const e of [w, W.to[w]]) for (let c = T.last[e]; c >= 0; c = T.fore[c]) {
          if (e !== w && T.trailEl[c * TRAIL + ((T.trail[c] - 1 + TRAIL) % TRAIL)] !== w) continue;
          const d = web.zebra[w], s = T.s[c] + (e === w ? 0 : W.length[w]), was = el[c] === w ? at[c] : el[c] === W.to[w] ? at[c] + W.length[w] : -1;
          // (one who was too near when they got their green goes by before they are there)
          if (was < d && s >= d) count.over++, since > 3 && since < Math.min(web.crowd[w], 12) && count.early++;
        }
      }
      return count;
    };
    for (const w of over) expect(web.over[w]).toBe(2 * no);
    const plain = drive(own), now = drive(web);
    expect(plain.early).toBeGreaterThan(40);
    expect(now.early).toBe(0);
    expect(now.over).toBeGreaterThan(0.75 * plain.over);
  });
  it('and whoever goes straight on where his street bends, if the people behind the bend have his light', () => {
    // all rows bend by 35° at the fourth column
    const town = testTown(), bend = (x: number) => Math.max(0, x - 3600) * 0.7;
    for (const n of town.nodes) n.z += bend(n.x);
    for (const s of town.streets) (s.line[1] += bend(s.line[0])), (s.line[3] += bend(s.line[2]));
    const east = (s: (typeof roads.streets)[0]) => Math.max(s.line[0], s.line[2]) > 3700 && Math.min(s.line[0], s.line[2]) > 3500, list = crosswalks(town, (s, signal, phase) => 2 * signal + (east(s) ? phase : 1 - phase)), W = weave(town, { walkers: true, crosswalks: list });
    const ways = Array.from({ length: W.n - W.lanes }, (_, k) => k + W.lanes).filter((w) => W.moves.turn[W.moveOf[w]] === TURN.ahead && W.light[w] && W.crowd[w] > 0);
    expect(ways.length).toBeGreaterThan(2);
    const T = new Timetable(W, town.controllers, fleet, 7, E) as unknown as Inside, el = new Int32Array(T.n), at = new Float64Array(T.n);
    let gone = 0, early = 0;
    for (let i = 0; i < 1350; i++) {
      el.set(T.el), at.set(T.s), T.step();
      for (const w of ways) {
        const c = town.controllers[W.light[w] >> 1], h = (((T.t + c.offset) % c.cycle) + c.cycle) % c.cycle, since = W.light[w] & 1 ? h - c.cycle * c.split : h;
        for (const e of [w, W.to[w]]) for (let q = T.last[e]; q >= 0; q = T.fore[q]) {
          const s = T.s[q] + (e === w ? 0 : W.length[w]), was = el[q] === w ? at[q] : el[q] === W.to[w] && e !== w ? at[q] + W.length[w] : 1e9;
          if (was < W.zebra[w] && s >= W.zebra[w] && T.trail[q]) gone++, since >= 0 && since < 5 && early++;
        }
      }
    }
    expect(gone).toBeGreaterThan(20);
    expect(early).toBe(0);
  });
  it('and all the rules of the road hold with that too', () => {
    const bad = watch(walked, roads.controllers, new Timetable(walked, roads.controllers, fleet, 7, E) as unknown as Inside, 900);
    expect([bad.overlap, bad.red, bad.stops]).toEqual([0, 0, 0]);
    expect(bad.passed).toBeGreaterThan(300);
  });
});

describe('trucks and buses', () => {
  const big: Fleet = { length: [4.4, 6.2, 10.5], share: [50, 30, 20], heavy: [undefined, { streets: [4, 7], bend: 5, pull: 0.65 }, { streets: [5, 6], bend: 8, pull: 0.55 }] };
  it('keep to the streets that are big enough for them and to the bends they get round', () => {
    const T = new Timetable(web, roads.controllers, big, 3, E, 2) as unknown as Inside, are = [0, 0, 0];
    for (const k of T.type) are[k]++;
    expect(Math.min(...are)).toBeGreaterThan(5);
    const { ways, tight, astray } = rounds(web, T, big, 900);
    expect(ways).toBeGreaterThan(300);
    expect([tight, astray]).toEqual([0, 0]);
  });
  it('stand in the queue with their length, and drive into nobody', () => {
    const T = new Timetable(web, roads.controllers, big, 3, E, 3) as unknown as Inside, bad = watch(web, roads.controllers, T, 900);
    expect([bad.overlap, bad.red, bad.stops]).toEqual([0, 0, 0]);
    expect(bad.passed).toBeGreaterThan(300);
  });
  it('keeps a gap to the back of a bus whose nose is already in the junction', () => {
    // The first car in a lane and the last on the way that it enters
    // are in different queues. Count the same tail across that joint.
    for (const seed of [4, 11]) {
      const T = new Timetable(web, roads.controllers, big, seed, E, 3) as unknown as Inside;
      let stops = 0, gap = Infinity;
      for (let i = 0; i < 900; i++) {
        T.step();
        for (let e = 0; e < web.lanes; e++) {
          const c = T.first[e];
          if (c < 0) continue;
          const m = T.move(c), w = m < 0 ? -1 : web.moves.way[m * SLOTS + web.slotOf[e]];
          if (w < 0) continue;
          const q = T.last[w];
          if (q < 0 || T.len[q] < 8 || T.s[q] > 4 || T.v[q] > .5) continue;
          stops++;
          gap = Math.min(gap, web.length[e] - T.s[c] + T.s[q] - T.len[q]);
        }
      }
      expect(stops).toBeGreaterThan(0);
      expect(gap).toBeGreaterThan(1.6);
    }
  });
  it('gather speed more slowly than a car', () => {
    // (each kind alone in the town: the best it does in the first ten seconds from rest)
    const best = [0, 1, 2].map((k) => {
      const alone: Fleet = { ...big, share: big.share.map((s, i) => (i === k || !i ? s : 0)) }, T = new Timetable(web, roads.controllers, alone, 5, E, 1) as unknown as Inside, rest = new Float64Array(T.n).fill(-1);
      let far = 0;
      for (let i = 0; i < 600; i++) {
        T.step();
        for (let c = 0; c < T.n; c++) if (T.type[c] === k && T.el[c] >= 0) {
          if (T.v[c] < 0.05) rest[c] = T.odo[c];
          else if (rest[c] >= 0 && T.odo[c] - rest[c] < 40) far = Math.max(far, (T.v[c] * T.v[c]) / 2 / Math.max(6, T.odo[c] - rest[c]));
        }
      }
      return far;
    });
    expect(best[1]).toBeLessThan(best[0] * 0.85);
    expect(best[2]).toBeLessThan(best[1]);
  });
});

describe('two players in one town', () => {
  it('see the same vehicle at the same place at any moment, whenever they came', () => {
    const t0 = E * EPOCH + 100.2, A = new Client(340, 370), B = new Client(400, 330);
    let compared = 0, far = 0, turned = 0, max = 0;
    // the first has been there for six minutes when the second comes
    for (let t = t0; t < t0 + 360; t += 0.5) A.tick(t, 0.5);
    for (let i = 0; i < 1500; i++) {
      // (their frames do not fall on the same moments, their pictures of a moment are the same)
      const t = t0 + 360 + 0.0667 * i;
      A.tick(t - 0.013, 0.013), A.tick(t, 0.05);
      B.tick(t, 0.0667);
      for (const a of A.traffic.shown) {
        const b = B.car(a.key);
        if (!b) continue;
        compared++;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        max = Math.max(max, d), (far += d);
        turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(a.heading - b.heading), Math.cos(a.heading - b.heading))));
      }
      // (whoever is near both is there for both)
      if (i > 100) for (const a of A.traffic.shown) if (Math.hypot(a.x - B.x, a.z - B.z) < 400) expect(B.car(a.key)).toBeDefined();
    }
    expect(compared).toBeGreaterThan(100000);
    expect(max).toBeLessThan(0.01);
    expect(turned).toBeLessThan(0.005);
  });
  it('see them drive smoothly: no jump, no turn on the spot, no two in one place', () => {
    const t0 = E * EPOCH + 300, A = new Client(360, 360), was = new Map<Car, [number, number, number]>();
    let jump = 0, spin = 0, inside = 0, n = 0;
    for (let i = 0; i < 1800; i++) {
      const dt = 1 / 20, t = t0 + i * dt;
      A.tick(t, dt);
      const s = A.traffic.shown;
      for (const c of s) {
        const p = was.get(c);
        if (p) {
          n++;
          const d = Math.hypot(c.x - p[0], c.z - p[1]), a = Math.abs(Math.atan2(Math.sin(c.heading - p[2]), Math.cos(c.heading - p[2])));
          jump = Math.max(jump, d - c.v * dt - 0.12), (spin = Math.max(spin, a - (d * Math.tan(0.78)) / 2.4 - 0.004));
        }
        was.set(c, [c.x, c.z, c.heading]);
      }
      if (i % 20 === 0) for (let a = 0; a < s.length; a++) for (let b = 0; b < a; b++) if (Math.abs(s[a].x - s[b].x) < 6 && Math.abs(s[a].z - s[b].z) < 6 && overlap(s[a], s[b])) inside++;
    }
    expect(n).toBeGreaterThan(100000);
    expect(jump).toBeLessThan(0.05);
    expect(spin).toBeLessThan(0.03);
    expect(inside).toBe(0);
  });
  it('see them on the ground, with all four wheels, in the bends too', () => {
    // (a hillside: whoever turns off comes to another height than he would have straight on; few frames a second:
    // what is measured wrongly is not measured again before it is driven over)
    const h = (x: number, z: number) => 0.05 * x - 0.03 * z, hill: Ground = { surface: h, heightAt: h, kindAt: () => 0 };
    const t0 = E * EPOCH + 300.2, A = new Client(340, 370, null, 1, web, roads, new Marks(), hill);
    let wheels = 0, turning = 0, worst = 0;
    for (let i = 0; i < 1000; i++) {
      A.tick(t0 + i / 5, 1 / 5);
      for (const c of A.traffic.shown) {
        const { front, rear, track } = c.build, s = Math.sin(c.heading), k = Math.cos(c.heading);
        if (Math.abs(c.steer) > 0.2) turning++;
        for (const [a, b] of [[front, track], [front, -track], [rear, track], [rear, -track]]) wheels++, (worst = Math.max(worst, Math.abs(c.y + Math.tan(c.pitch) * a + Math.tan(c.roll) * b - h(c.x + s * a + k * b, c.z + k * a - s * b))));
      }
    }
    expect(wheels).toBeGreaterThan(100000);
    expect(turning).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(0.02);
  });
  it('see them on a bridge, in an underpass, and never under ground that lies over a bridge', () => {
    // the avenue from west to east with heights of its own; the ground is at 0 everywhere
    const heights = (level: number, y: number) => {
      const r = testTown(), found = new Set<number>();
      for (const s of r.streets) if (s.cls === ROAD.primary && Math.abs(s.line[2] - s.line[0]) > Math.abs(s.line[3] - s.line[1])) (s.level = level), (s.y = [100 * y, 100 * y]);
      const A = new Client(340, 370, null, 1, weave(r), r);
      for (let i = 0; i < 60; i++) {
        A.tick(E * EPOCH + 300.2 + i / 2, 0.5);
        // (between the crossings, along the avenue)
        for (const c of A.traffic.shown) if (Math.abs(c.z - 366) < 16 && Math.abs(Math.sin(c.heading)) > 0.98 && c.x > 0 && c.x < 720 && Math.abs((c.x % 120) - 60) < 25) found.add(Math.round(10 * c.y) / 10);
      }
      return [...found];
    };
    expect(heights(1, 6)).toEqual([6]);
    // the ground is 3 m over the "bridge": that is where one drives; 9 m over it: a tunnel
    expect(heights(1, -3)).toEqual([0]);
    expect(heights(1, -9)).toEqual([-9]);
    // an underpass, and the open ramp into it
    expect(heights(-1, -3)).toEqual([-3]);
    expect(heights(0, -3)).toEqual([-3]);
  });
  it('see them with their lamps on in a tunnel', () => {
    const A = new Client(360, 360, null, 1, web, roads, new Marks(), { ...flat, indoors: (_, z, y) => y > 0 && z > 300 });
    const since = new Map<Car, number>();
    let within = 0;
    // (each is asked every 16th frame: 9 m at 60 km/h)
    for (let i = 0, t = E * EPOCH + 100; i < 240; i++) {
      A.tick((t += 1 / 30), 1 / 30);
      for (const c of A.traffic.shown) {
        if (!since.has(c)) since.set(c, i);
        if (i - since.get(c)! > 16 && Math.abs(c.z - 300) > 12) expect(c.indoors).toBe(c.z > 300), (within += +c.indoors);
      }
    }
    expect(within).toBeGreaterThan(500);
  });
  it('with fewer vehicles see some of the same ones', () => {
    const t = E * EPOCH + 200, A = new Client(360, 360), B = new Client(360, 360, null, 0.4);
    for (let i = 0; i < 40; i++) A.tick(t + i * 0.25, 0.25), B.tick(t + i * 0.25, 0.25);
    expect(B.traffic.shown.length).toBeGreaterThan(20);
    expect(B.traffic.shown.length).toBeLessThan(0.6 * A.traffic.shown.length);
    for (const b of B.traffic.shown) {
      const a = A.car(b.key)!;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
      expect(wanted(b.id, 0.4) && wanted(b.id, 0.7)).toBe(true);
    }
  });
  it('see the change of an epoch without a gap in the traffic, and nobody vanishes or appears before their eyes', () => {
    const end = (E + 1) * EPOCH, A = new Client(360, 360), eye = new Vector3(360, 2, 360);
    let least = 1e9, popped = 0, was = new Set<Car>(), at = new Map<Car, [number, number]>();
    const inView = (x: number, z: number, h: number) => {
      const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
      return d < 380 && d > 1 && (dx * Math.sin(h) + dz * Math.cos(h)) / d > Math.cos(0.7);
    };
    for (let t = end - 40, h = 0; t < end + 240; t += 0.1) {
      // (a slow look round)
      A.look((h += 0.02));
      A.tick(t, 0.1);
      const now = new Set(A.traffic.shown);
      if (t > end - 30) {
        least = Math.min(least, now.size);
        for (const c of now) if (!was.has(c) && inView(c.x, c.z, h)) popped++;
        for (const c of was) if (!now.has(c) && inView(...at.get(c)!, h)) popped++;
      }
      (was = now), (at = new Map([...now].map((c) => [c, [c.x, c.z]])));
    }
    expect(popped).toBe(0);
    expect(least).toBeGreaterThan(0.4 * was.size);
    for (const c of A.traffic.shown) expect(c.epoch).toBe(E + 1);
    expect(A.traffic.old).toBe(false);
  });
});

/** the first vehicle that drives freely and straight on along an avenue near the middle, nobody close before it and the next crossing 70 m away; and that keeps to its lane (another one, five seconds ahead, sees that) */
function pick(A: Client, now: number) {
  const left = (c: Car) => 120 - ((((c.x * Math.sin(c.heading) + c.z * Math.cos(c.heading)) % 120) + 120) % 120);
  const free = A.traffic.shown.filter((c) => c.sv > 9 && c.v > 9 && left(c) > 70 && Math.abs(Math.sin(2 * c.heading)) < 0.01 && Math.abs(c.x - 360) < 200 && Math.abs(c.z - 360) < 200 && !A.traffic.shown.some((q) => q !== c && Math.hypot(q.x - c.x, q.z - c.z) < 40 && (q.x - c.x) * Math.sin(c.heading) + (q.z - c.z) * Math.cos(c.heading) > 0)).sort((a, b) => a.key - b.key);
  if (!free.length) return undefined;
  const later = new Client(360, 360);
  later.tick(now + 5);
  return free.find((c) => {
    const q = later.car(c.key);
    return q && Math.abs((q.x - c.x) * Math.cos(c.heading) - (q.z - c.z) * Math.sin(c.heading)) < 0.3;
  });
}
const ahead = (c: Car, m: number): Player => ({ x: c.x + Math.sin(c.heading) * m, z: c.z + Math.cos(c.heading) * m, heading: c.heading, speed: 0, halfLength: 2.2, halfWidth: 0.9 });

describe('a vehicle in a bend', () => {
  it('rolls: its rear axle does not slip sideways, and neither axle leaves the line by more than the bend asks for', () => {
    const t0 = E * EPOCH + 300, A = new Client(360, 360), was = new Map<Car, [number, number, number]>(), dt = 1 / 30;
    let slip = 0, bends = 0;
    for (let i = 0; i < 2400; i++) {
      A.tick(t0 + i * dt, dt);
      for (const c of A.traffic.shown) {
        const s = Math.sin(c.heading), k = Math.cos(c.heading), x = c.x + s * c.build.rear, z = c.z + k * c.build.rear, p = was.get(c);
        if (p && c.v > 1) {
          const turn = Math.atan2(Math.sin(c.heading - p[2]), Math.cos(c.heading - p[2]));
          // (the way it points in the middle of the frame)
          const mid = p[2] + turn / 2, aside = Math.abs((x - p[0]) * Math.cos(mid) - (z - p[1]) * Math.sin(mid)) / dt;
          slip = Math.max(slip, aside / c.v);
          if (Math.abs(turn) / dt > 0.25) bends++;
        }
        was.set(c, [x, z, c.heading]);
      }
    }
    expect(bends).toBeGreaterThan(2000);
    // (the angle between where it points and where its rear axle goes: under two degrees, where a lane is laid round a corner of 2.5 m too)
    expect(slip).toBeLessThan(0.03);
  });
});

describe('a player in the traffic', () => {
  it('is not run over: whoever comes brakes, waits, sounds the horn, and is on time again later', () => {
    const A = new Client(360, 360);
    let t = E * EPOCH + 150, c: Car | undefined;
    for (; !c; t += 0.05) A.tick(t, 0.05), (c = pick(A, t));
    const p = ahead(c, 42);
    let horns = 0, near = 1e9, v = c.v, hardest = 0;
    for (let i = 0; i < 20 * 13 && !horns; i++) {
      A.tick((t += 0.05), 0.05, [p]);
      horns += A.traffic.horns.length;
      near = Math.min(near, Math.hypot(c.x - p.x, c.z - p.z) - c.kind.length / 2 - 2.2);
      (hardest = Math.max(hardest, (v - c.v) / 0.05)), (v = c.v);
    }
    expect(c.mode).toBe(MODE.late);
    expect(c.v).toBeLessThan(0.1);
    expect(near).toBeGreaterThan(0.8);
    expect(near).toBeLessThan(6);
    expect(horns).toBeGreaterThan(0);
    expect(hardest).toBeLessThan(8);
    expect(c.brake).toBe(true);
    // away: it hurries after its time
    for (let i = 0; i < 20 * 200 && c.mode !== MODE.time && c.shown; i++) A.tick((t += 0.05), 0.05);
    if (A.traffic.cars.get(c.key) === c) expect(c.mode).toBe(MODE.time);
  });
  it('who stays where he is, is driven round', () => {
    const A = new Client(360, 360, null, 0.4);
    let t = E * EPOCH + 150, c: Car | undefined;
    for (; !c; t += 0.05) A.tick(t, 0.05), (c = pick(A, t));
    const p = ahead(c, 36), from = { x: c.x, z: c.z }, box = { ...p, kind: { length: 4.4, width: 1.8 } } as unknown as Car;
    let past = false, touched = 0;
    for (let i = 0; i < 20 * 60 && !past && c.shown; i++) {
      A.tick((t += 0.05), 0.05, [p]);
      if (overlap(box, c)) touched++;
      past = (c.x - p.x) * Math.sin(p.heading) + (c.z - p.z) * Math.cos(p.heading) > 9;
    }
    expect(past).toBe(true);
    expect(touched).toBe(0);
    expect(Math.hypot(c.x - from.x, c.z - from.z)).toBeGreaterThan(40);
  });
});

describe('a player who is put down on the road', () => {
  it('has room there: whoever stands at that place or could not stop is gone, and nobody comes back into him', () => {
    const A = new Client(360, 360), boxOf = (p: Player) => ({ ...p, kind: { length: 2 * p.halfLength, width: 2 * p.halfWidth } }) as unknown as Car;
    A.look(0.6);
    let t = E * EPOCH + 150, c: Car | undefined;
    // among those that wait at a light, others before and behind
    for (; !c; t += 0.05) A.tick(t, 0.05), (c = A.traffic.shown.find((q) => q.v < 0.05 && Math.hypot(q.x - 360, q.z - 360) < 90));
    const p: Player = { x: c.x + 0.4, z: c.z + 0.6, heading: c.heading, speed: 0, halfLength: 2.2, halfWidth: 0.9, solid: true, put: true }, box = boxOf(p), before = A.traffic.shown.length;
    A.tick((t += 0.05), 0.05, [p]);
    expect(c.shown).toBe(false);
    expect(before - A.traffic.shown.length).toBeLessThan(6);
    p.put = false;
    let touched = 0;
    for (let i = 0; i < 20 * 45; i++) {
      A.tick((t += 0.05), 0.05, [p]);
      if (A.traffic.shown.some((q) => overlap(box, q))) touched++;
    }
    expect(touched).toBe(0);
  });
  it('has it before the next step of the physics, however short the way was: out of a crash back into the lane, where the queue stands', async () => {
    await initRapier();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), A = new Client(360, 360, { world }), root = new Object3D();
    const own = { root, spec: {}, shade: [{ node: root, center: new Vector3(0, 0.7, 0), half: new Vector3(0.9, 0.6, 2.2) }] } as unknown as Vehicle;
    const life = Object.assign(Object.create(TownLife.prototype), { traffic: A.traffic, vehicles: [own], own: () => own, players: [], seen: new Map(), frame: 0, count: 0 }) as TownLife;
    let t = E * EPOCH + 150, c: Car | undefined;
    for (; !c; t += 0.05) A.tick(t, 0.05), (c = A.traffic.shown.find((q) => q.v < 0.05 && Math.hypot(q.x - 360, q.z - 360) < 90));
    /** so many metres to its right, along its road */
    const beside = (d: number) => (root.position.set(c!.x - Math.cos(c!.heading) * d, 0, c!.z + Math.sin(c!.heading) * d), (root.rotation.y = c!.heading));
    beside(3.4);
    for (let i = 0; i < 6; i++) life['meet'](1 / 60), A.tick((t += 1 / 60), 1 / 60, life['players']);
    expect([c.shown, !!c.body]).toEqual([true, true]);
    beside(0.2);
    life.putDown(own);
    expect([c.shown, c.body]).toEqual([false, null]);
    world.free();
  });
  it('and those told anew after a jump across the town do not stand in him either', () => {
    const A = new Client(360, 360), t = E * EPOCH + 400;
    A.tick(t);
    const c = A.traffic.shown.find((q) => Math.hypot(q.x - 360, q.z - 360) < 120)!, B = new Client(360, 360);
    const p: Player = { x: c.x, z: c.z, heading: c.heading, speed: 0, halfLength: 6, halfWidth: 1.2, solid: true, put: true };
    B.tick(t, 1 / 60, [p]);
    expect(B.traffic.shown.length).toBeGreaterThan(20);
    expect(B.car(c.key)).toBeUndefined();
    expect(B.traffic.shown.some((q) => overlap({ ...p, kind: { length: 12, width: 2.4 } } as unknown as Car, q))).toBe(false);
  });
});

describe('a parked vehicle', () => {
  it('that is told anew (the clock has jumped: a photograph taken, a hidden tab back) leaves its bay to the player who stands there', () => {
    const A = new Client(360, 360), parked = new Parked(A.traffic, FLEET, builds, flat), there = () => A.traffic.shown.filter((c) => c.home).map((c) => c.x);
    let t = E * EPOCH + 150;
    const look = (seconds: number, players: Player[]) => {
      for (const end = t + seconds; t < end; t += 0.1) parked.update(t, new Vector3(A.x, 2, A.z)), A.tick(t, 0.1, players);
    };
    parked.tell('0_0', new Float32Array([360, 372, 0, 0.2, 364, 372, 0, 0.4]), new Float32Array());
    look(1, []);
    expect(there()).toEqual([360, 364]);
    // he has pushed the one out of its bay and stands in it
    const p: Player = { x: 360.3, z: 371.5, heading: 0.2, speed: 0, halfLength: 2.2, halfWidth: 0.9, solid: true };
    A.traffic.clear(), parked.clear(), (t += 60);
    look(5, [p]);
    expect(there()).toEqual([364]);
    // (when he has been far away it is there again)
    A.x += 400;
    look(1, []);
    A.x -= 400;
    look(1, []);
    expect(there()).toEqual([360, 364]);
  });
});

describe('successive trips with the same timetable number at the west edge', () => {
  const t = E * EPOCH + 120, eye = new Vector3(-2432, 38, 2266), id = 5633;
  function second(dt: number, x: number, z: number, born = false, flags = 0) {
    const back = born ? new Float64Array(1 + BACK * SPOT).fill(NaN) : new Float64Array();
    if (born) back[0] = id;
    return {
      t: t + dt, epoch: E, born: back,
      cars: Float64Array.of(id, 0, dt * 10, 10, x, z, 0, 1, 10, NaN, 0, flags), lines: new Float64Array(),
    };
  }

  function trips() {
    const traffic = new Traffic(flat, FLEET, builds, roads.controllers);
    for (let i = 0; i < 3; i++) traffic.feed(second(i, -2660, 2400 + i * 10, i === 0));
    traffic.feed(second(3, 0, 0, false, FLAG.gone | FLAG.out));
    traffic.update(t, 1 / 60, eye, []);
    const first = traffic.shown[0];
    expect(first.x).toBeCloseTo(-2660);
    for (let i = 5; i < 8; i++) traffic.feed(second(i, -2000, 2495 + (i - 5) * 10, i === 5));
    return { traffic, first };
  }

  it('keeps the old body on its own line until it leaves, then uses the other entrance', () => {
    const { traffic, first } = trips();
    for (let i = 1; i < 3 * 60; i++) {
      traffic.update(t + i / 60, 1 / 60, eye, []);
      expect(traffic.shown).toHaveLength(1);
      expect(traffic.shown[0]).toBe(first);
      expect(first.x).toBeCloseTo(-2660);
    }
    traffic.update(t + 5, 1 / 60, eye, []);
    expect(traffic.shown).toHaveLength(1);
    expect(traffic.shown[0]).not.toBe(first);
    expect(traffic.shown[0].x).toBeCloseTo(-2000);
    expect(traffic.shown[0].id).toBe(first.id);
    expect(traffic.shown[0].known).toBe(true);
  });

  it('can take the first car out of sight before the next one arrives', () => {
    const { traffic, first } = trips();
    traffic.drop(first);
    traffic.update(t + 4, 1 / 60, eye, []);
    expect(traffic.shown).toHaveLength(0);
    traffic.update(t + 5.5, 1 / 60, eye, []);
    expect(traffic.shown).toHaveLength(1);
    expect(traffic.shown[0].x).toBeCloseTo(-2000);
    expect(traffic.shown[0].known).toBe(true);
  });

  it('forgets upcoming arrivals too when the camera jumps', () => {
    const { traffic } = trips();
    traffic.clear();
    traffic.update(t + 5, 1 / 60, eye, []);
    expect(traffic.shown).toHaveLength(0);
    expect(traffic.cars.size).toBe(0);
  });
});

describe('a vehicle the timetable takes out', () => {
  it('while somebody looks stands with its hazard lights on, and the others go round it', () => {
    const A = new Client(360, 360), feed = A.traffic.feed.bind(A.traffic);
    let t = E * EPOCH + 150, c: Car | undefined;
    for (; !c; t += 0.05) A.tick(t, 0.05), (c = pick(A, t));
    const out = c.id;
    // (what it is told ends well before the light)
    (c.goneAt = Math.ceil(t)), (c.n -= 2);
    A.traffic.feed = (s) => {
      const cars: number[] = [];
      for (let i = 0; i < s.cars.length; i += FIELDS) if (s.cars[i] !== out) cars.push(...s.cars.subarray(i, i + FIELDS));
      feed({ ...s, cars: Float64Array.from(cars) });
    };
    const late = new Set<Car>();
    let past = 0;
    for (let i = 0; i < 20 * 150; i++) {
      A.tick((t += 0.05), 0.05);
      if (i < 20 * 12) continue;
      expect([c.shown, c.v, c.blink]).toEqual([true, 0, 2]);
      for (const q of A.traffic.shown) {
        const dx = q.x - c.x, dz = q.z - c.z, s = dx * Math.sin(c.heading) + dz * Math.cos(c.heading);
        if (q !== c && q.mode === MODE.late && Math.abs(dx * Math.cos(c.heading) - dz * Math.sin(c.heading)) < 1 && s < 0 && s > -12) late.add(q);
        if (late.has(q) && s > 8) late.delete(q), past++;
        if (q !== c && Math.abs(dx) < 6 && Math.abs(dz) < 6) expect(overlap(q, c)).toBe(false);
      }
    }
    expect(past).toBeGreaterThan(1);
    // nobody looks any more
    A.x += 520;
    for (let i = 0; i < 5; i++) A.tick((t += 0.1), 0.1);
    expect(A.traffic.cars.has(c.key)).toBe(false);
  });
});

describe('a hit', () => {
  beforeAll(initRapier);
  /** the player's vehicle as a plain box that slides */
  const body = (world: RAPIER.World, x: number, z: number, heading: number, v: number, mass = 1400, half = [0.9, 0.5, 2.2]) => {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.8, z).setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }).setGravityScale(0).setCcdEnabled(true).enabledTranslations(true, false, true).setLinvel(Math.sin(heading) * v, 0, Math.cos(heading) * v));
    world.createCollider(RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2]).setMass(mass).setCollisionGroups(groups(GROUP_CAR, GROUP_CAR | GROUP_PROXY)), b);
    return b;
  };
  const player = (b: RAPIER.RigidBody, hl = 2.2, hw = 0.9): Player => {
    const p = b.translation(), q = b.rotation(), h = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)), v = b.linvel();
    return { x: p.x, z: p.z, heading: h, speed: v.x * Math.sin(h) + v.z * Math.cos(h), halfLength: hl, halfWidth: hw, solid: true };
  };
  const run = (A: Client, world: RAPIER.World, b: RAPIER.RigidBody | null, t: number, seconds: number, hl?: number, hw?: number, each?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      A.tick((t += 1 / 60), 1 / 60, b ? [player(b, hl, hw)] : []);
      for (let k = 0; k < 2; k++) A.traffic.step(1 / 120), world.step();
      each?.();
    }
    return t;
  };

  it('pushes it away; it stands with its hazard lights on, and is back in its place when nobody looks', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const A = new Client(360, 360, { world });
    let t = E * EPOCH + 160, c: Car | undefined;
    for (; !c; t += 1 / 60) A.tick(t, 1 / 60), (c = pick(A, t));
    // from the side, a good second later
    const side = c.heading + Math.PI / 2, at = { x: c.x + Math.sin(c.heading) * c.v * 1.05, z: c.z + Math.cos(c.heading) * c.v * 1.05 };
    const b = body(world, at.x - Math.sin(side) * 14, at.z - Math.cos(side) * 14, side, 13);
    // (he comes from where the driver does not look: everybody else is out of this)
    for (const q of A.traffic.shown) if (q !== c && Math.hypot(q.x - at.x, q.z - at.z) < 25) A.traffic.cars.delete(q.key);
    let hit = 0, top = 0;
    t = run(A, world, b, t, 4, 2.2, 0.9, () => {
      if (c!.mode === MODE.loose) hit++;
      top = Math.max(top, Math.hypot(c!.vx, c!.vz));
    });
    expect(hit).toBeGreaterThan(30);
    expect(top).toBeGreaterThan(3);
    expect(top).toBeLessThan(25);
    expect(c.blink).toBe(2);
    const v = b.linvel();
    expect(Math.hypot(v.x, v.z)).toBeLessThan(13);
    world.removeRigidBody(b);
    t = run(A, world, null, t, 5);
    if (c.mode === MODE.loose) {
      expect(c.v).toBeLessThan(0.05);
      // it stands there as long as it is looked at
      const x = c.x, z = c.z;
      t = run(A, world, null, t, 3);
      if (c.force >= 2.6) expect(Math.hypot(c.x - x, c.z - z)).toBeLessThan(0.05);
      // everybody goes away: it is where its time has it, or has left the map
      A.x += 520;
      for (let i = 0; i < 20; i++) A.tick((t += 0.1), 0.1);
      const now = A.traffic.cars.get(c.key);
      if (now?.shown) expect(now.mode).toBe(MODE.time);
    }
  });
  it('that is a touch only lets it drive on after a while, as if nothing had been', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const A = new Client(360, 360, { world });
    let t = E * EPOCH + 160, c: Car | undefined;
    for (; !c; t += 1 / 60) A.tick(t, 1 / 60), (c = pick(A, t));
    // it stops behind somebody who then backs into it, and leaves
    const p = ahead(c, 42), b = body(world, p.x, p.z, p.heading, 0), go = (v: number) => () => b.setLinvel({ x: Math.sin(p.heading) * v, y: 0, z: Math.cos(p.heading) * v }, true);
    t = run(A, world, b, t, 9, 2.2, 0.9, go(0));
    expect([c.mode, c.v]).toEqual([MODE.late, 0]);
    let hits = 0, was: number = c.mode;
    const watch = (v: number) => () => {
      go(v)();
      if (c!.mode === MODE.loose && was !== MODE.loose) hits++;
      was = c!.mode;
    };
    for (let i = 0; i < 40 && !hits; i++) t = run(A, world, b, t, 0.1, 2.2, 0.9, watch(-2.6));
    expect(hits).toBe(1);
    expect(c.force).toBeLessThan(2.6);
    t = run(A, world, b, t, 5, 2.2, 0.9, watch(12));
    const at = [c.x, c.z];
    t = run(A, world, b, t, 12, 2.2, 0.9, watch(12));
    expect(hits).toBe(1);
    expect(c.mode).not.toBe(MODE.loose);
    expect(Math.hypot(c.x - at[0], c.z - at[1])).toBeGreaterThan(20);
  });
  it('that stops one on the move is over when it drives on', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const A = new Client(360, 360, { world });
    let t = E * EPOCH + 160, c: Car | undefined, hits = 1, was: number = MODE.loose;
    for (; !c; t += 1 / 60) A.tick(t, 1 / 60), (c = pick(A, t));
    const p = { ...ahead(c, 0), x: c.x + 20, z: c.z + 20, solid: true };
    const go = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        A.tick((t += 1 / 60), 1 / 60, [p]);
        for (let k = 0; k < 2; k++) A.traffic.step(1 / 120), world.step();
        if (c!.mode === MODE.loose && was !== MODE.loose) hits++;
        was = c!.mode;
      }
    };
    (was = MODE.time), (hits = 0), go(0.2);
    expect(c.body).not.toBe(null);
    (A.traffic as unknown as { knock(c: Car, vx: number, vz: number, w: number, force: number): void }).knock(c, Math.sin(c.heading) * 16, Math.cos(c.heading) * 16, 0, 1.2);
    go(12);
    expect(hits).toBe(1);
    expect(c.mode).not.toBe(MODE.loose);
  });
  it('is not what a machine sees that is too slow for the physics', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const A = new Client(360, 360, { world }), p = { x: 385, z: 385, heading: 0, speed: 0, halfLength: 2.2, halfWidth: 0.9, solid: true };
    let bodies = 0, loose = 0;
    // (frames of a third of a second, of which the physics does a tenth)
    for (let i = 0, t = E * EPOCH + 160; i < 400; i++) {
      A.tick((t += 0.33), 0.1, [p]);
      for (let k = 0; k < 12; k++) A.traffic.step(1 / 120), world.step();
      (bodies = Math.max(bodies, A.traffic.count.bodies)), (loose += A.traffic.count.loose);
    }
    expect(bodies).toBeGreaterThan(4);
    expect(loose).toBe(0);
  });
  it('by something heavy that goes through a queue leaves the physics whole', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const A = new Client(360, 500, { world }), LANE = 365.6;
    // (three of them stand one behind the other before the avenue's signal)
    let t = E * EPOCH + 160;
    for (; A.traffic.shown.filter((c) => Math.abs(c.x - LANE) < 1 && c.z > 500 && c.z < 600 && c.v < 0.1).length < 3; t += 1 / 60) A.tick(t, 1 / 60);
    // a tank of 45 t along the avenue at 60 km/h, against everything
    const b = body(world, LANE, 470, 0, 17, 45000, [1.7, 1.1, 4.7]), hit = new Set<number>();
    let fastest = 0;
    run(A, world, b, t, 8, 4.7, 1.7, () => {
      b.setLinvel({ x: 0, y: 0, z: 17 }, true);
      for (const c of A.traffic.shown) {
        if (c.mode === MODE.loose) hit.add(c.key), (fastest = Math.max(fastest, Math.hypot(c.vx, c.vz)));
        expect(Number.isFinite(c.x + c.z + c.heading)).toBe(true);
      }
    });
    expect(hit.size).toBeGreaterThan(2);
    expect(fastest).toBeLessThan(45);
  });
});

describe('the town of the pack', () => {
  // (the packed survey is not in the repository: this runs where it stands)
  it('obeys the same rules', async () => {
    const { existsSync, readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), path = 'public/city/shinjuku/roads.bin';
    if (!existsSync(path)) return;
    const { decodeRoads } = await import('../format'), real = decodeRoads(gunzipSync(readFileSync(path))), w = weave(real), T = new Timetable(w, real.controllers, fleet, 7, E) as unknown as Inside;
    expect(T.n).toBeGreaterThan(2500);
    expect(w.runs.every((r) => r.cls >= ROAD.street)).toBe(true);
    const bad = watch(w, real.controllers, T, 240);
    expect([bad.overlap, bad.red]).toEqual([0, 0]);
    expect(bad.passed).toBeGreaterThan(1000);
  }, 60000);
  it("has streets for the town's own trucks and buses, on which they stay", async () => {
    const { existsSync, readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), path = 'public/city/shinjuku/roads.bin';
    if (!existsSync(path)) return;
    const { decodeRoads } = await import('../format'), real = decodeRoads(gunzipSync(readFileSync(path))), w = weave(real), town = fleetOf(TOWN), T = new Timetable(w, real.controllers, town, 7, E) as unknown as Inside, { ways, tight, astray } = rounds(w, T, town, 600);
    expect(ways).toBeGreaterThan(2000);
    // (one that did not get into the right lane in time goes on as it can)
    expect(tight / ways).toBeLessThan(0.012);
    expect(astray / ways).toBeLessThan(0.012);
  }, 60000);
});

void ((s: Second) => s);
