import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../format';
import { walk } from '../signals';
import { CLEAR, LevelCrossings, WARN, levelCrossings } from '../traffic/crossings';
import { JR, LOCAL, railways } from '../traffic/rails';
import { Crowd } from './ease';
import { Places } from './places';
import { Cast, Teller } from './schedule';
import { Survey, rules, type Found } from './testRules';
import { MIDDLE, village } from './testVillage';
import { FIELD, FIELDS, MODE, NEAR, TICKS, type Tick } from './told';
import { stepOff } from './trips';
import { BRISK, LINK, green } from './ways';

/** some second of the shared clock */
const START = 1798100180;

/** ticks that follow each other, as the worker tells them: who was told goes on being told */
function watch(cast: Cast, second: number, n: number, x: number, z: number, hour = 'night') {
  let also = new Set<number>();
  return Array.from({ length: n }, (_, k) => {
    const q = cast.at(TICKS * second + k, x, z, hour, also);
    also = new Set(q.ids);
    return q;
  });
}
/** by person: his numbers in a tick */
const by = (q: Tick) => new Map(Array.from(q.ids, (id, i) => [id, q.data.subarray(FIELDS * i, FIELDS * (i + 1))]));
/** how much somebody differs from one telling to the other (m, or radians) */
const off = (a: Float32Array, b: Float32Array) => Math.max(Math.hypot(a[FIELD.x] - b[FIELD.x], a[FIELD.z] - b[FIELD.z]), Math.abs(Math.sin((a[FIELD.heading] - b[FIELD.heading]) / 2)), a[FIELD.mode] === b[FIELD.mode] ? 0 : 9);
/** broken rules in words, for a test that fails */
const say = (f: Found[]) => f.slice(0, 5).map((q) => `${q.rule} ${q.note} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}, tick ${q.t}`).join('; ');

/** what must never happen (once in ten thousand steps something of it is seen where the survey is crooked), and what must be rare */
const HARD = ['inside', 'wall', 'post', 'column', 'rail', 'hedge', 'fence', 'step', 'stairs', 'sunk', 'car', 'red', 'road'], SOFT = ['touch', 'fast', 'speed', 'spin', 'sharp', 'kerb'];
function hold(survey: Survey, cast: Cast, ticks: Tick[], hard: number, soft: number) {
  const { found, count } = rules(survey, cast, ticks), of = (list: string[]) => found.filter((f) => list.some((r) => f.rule === r) || (list === HARD && f.rule.startsWith('kind')));
  expect(of(HARD).length, say(of(HARD))).toBeLessThanOrEqual(hard * count.people);
  expect(of(SOFT).length, say(of(SOFT))).toBeLessThanOrEqual(soft * count.people);
  // (nobody through anybody, nobody faster than somebody who hurries)
  for (const f of found) {
    if (f.rule === 'touch') expect(parseFloat(f.note), say([f])).toBeGreaterThan(0.27);
    if (f.rule === 'fast') expect(parseFloat(f.note), say([f])).toBeLessThan(3);
  }
  return count;
}

describe('the people of a small town', () => {
  const v = village(), make = () => new Cast(v.roads, new Places(v.index, v.roads), v.sheet), survey = new Survey(v.sheet, v.roads), cast = make(), M = MIDDLE;
  const ticks = watch(cast, START, 280, M, M);

  it('go through nothing and nobody, and over the carriageways only while they may', () => {
    const count = hold(survey, cast, ticks, 0.0002, 0.004);
    expect(count.people / ticks.length).toBeGreaterThan(60);
    for (const n of [count.walking, count.standing, count.waiting, count.crossing]) expect(n).toBeGreaterThan(50);
  });

  it('are the same people at the same places, whenever and wherever one begins to look', () => {
    const at = 200, q = by(ticks[at]);
    // (from that second on; from half a minute before; from another street)
    const later = by(make().at(TICKS * START + at, M, M, 'night')), before = by(watch(make(), START + at / TICKS - 30, 61, M, M)[60]), x = M + 60, z = M - 45, aside = by(watch(make(), START + at / TICKS - 5, 11, x, z)[10]);
    let same = 0;
    for (const [id, a] of q) {
      const d = Math.hypot(a[FIELD.x] - M, a[FIELD.z] - M), e = Math.hypot(a[FIELD.x] - x, a[FIELD.z] - z);
      if (d < NEAR) for (const o of [later, before]) expect(off(a, o.get(id)!), `person ${id}`).toBeLessThan(0.002);
      if (d < NEAR && e < NEAR - 1) same++, expect(off(a, aside.get(id)!), `person ${id}`).toBeLessThan(0.002);
    }
    expect(same).toBeGreaterThan(40);
  });

  it('are all there when the clock is put back', () => {
    // (a clock that was fast is put right by the server's first answer; the telling itself goes back and forth by some seconds)
    for (const back of [5, 9, 20, 80, 200]) {
      const c = make(), t = TICKS * (START + 100);
      for (const k of [0, 8, 16]) c.at(t + k, M, M, 'night');
      const a = by(c.at(t + 16 - TICKS * back, M, M, 'night')), b = by(make().at(t + 16 - TICKS * back, M, M, 'night'));
      expect(b.size).toBeGreaterThan(20);
      expect([...a.keys()].sort(), `${back} s`).toEqual([...b.keys()].sort());
      for (const [id, o] of b) expect(off(o, a.get(id)!), `person ${id}, ${back} s`).toBeLessThan(0.002);
    }
  });

  it('are told by the worker as they are worked out, after a jump too', () => {
    const teller = new Teller(make(), () => true), mine = make();
    let jumps = 0;
    for (const [x, z, now] of [[M, M, START], [M + 130, M - 150, START + 900]] as const) {
      teller.at(x, z, now, jumps, 'night');
      const told = new Map<number, Tick>();
      for (let some = teller.step(now), n = 0; some && n < 200; some = teller.step(now), n++) if (some !== true) told.set(some.t, some);
      expect(told.size).toBeGreaterThan(8);
      for (const t of [...told.keys()].slice(0, 3)) {
        const a = by(told.get(t)!), b = by(mine.at(t, x, z, 'night'));
        expect(b.size).toBeGreaterThan(5);
        for (const [id, o] of b) expect(off(o, a.get(id)!), `person ${id}`).toBeLessThan(0.002);
      }
      jumps++;
    }
  });

  it('are fewer in the rain and in the morning, and none who is not there by night', () => {
    const [night, rain, dawn] = ['night', 'rain', 'dawn'].map((h) => {
      const c = make();
      c.region(0, 0)!.think(START, 60, h, M, M, 400);
      return new Set(c.region(0, 0)!.parties.map((p) => p.id));
    });
    for (const s of [rain, dawn]) for (const id of s) expect(night.has(id)).toBe(true);
    for (const id of rain) expect(dawn.has(id)).toBe(true);
    expect(rain.size / night.size).toBeGreaterThan(0.35);
    expect(rain.size / night.size).toBeLessThan(0.65);
    // (every shop is open then)
    expect(dawn.size / night.size).toBeGreaterThan(0.4);
    expect(dawn.size / night.size).toBeLessThan(0.9);
  });

  it('wait at the red light with their faces to the road, and all of them get over in one green', () => {
    const zebras = cast.region(0, 0)!.ways.links.filter((l) => l.kind === LINK.zebra), g = cast.region(0, 0)!.ground, on = new Map<number, number>();
    let waits = 0, faces = 0, over = 0;
    for (const q of ticks) for (const [id, a] of by(q)) {
      const x = a[FIELD.x] - g.x0, z = a[FIELD.z] - g.z0;
      for (const l of zebras) {
        const L = Math.hypot(l.bx - l.ax, l.bz - l.az), ux = (l.bx - l.ax) / L, uz = (l.bz - l.az) / L, f = (x - l.ax) * ux + (z - l.az) * uz, d = Math.abs((x - l.ax) * uz - (z - l.az) * ux);
        if (d > l.wide / 2 + 0.6) continue;
        // (who stands well before its middle: at the corner they wait for the other one)
        if (a[FIELD.mode] === MODE.wait && a[FIELD.speed] < 0.1 && d < l.wide / 2 - 0.6 && Math.max(-f, f - L) > -0.2 && Math.max(-f, f - L) < 1.3) waits++, (faces += (f < 1 ? 1 : -1) * (ux * Math.sin(a[FIELD.heading]) + uz * Math.cos(a[FIELD.heading])) > 0.6 ? 1 : 0);
        if (f > 1 && f < L - 1) on.set(id, (on.get(id) ?? 0) + 1), over++;
      }
    }
    expect(waits).toBeGreaterThan(50);
    expect(faces / waits).toBeGreaterThan(0.95);
    expect(over).toBeGreaterThan(50);
    // (nobody stays on it: eight metres at the pace of the slowest)
    for (const [id, n] of on) expect(n / TICKS, `person ${id}`).toBeLessThan(14);
  });
});

describe('when somebody steps off the kerb', () => {
  it('has the light for all of the way', () => {
    for (const [cycle, split] of [[60, 0.5], [90, 0.4], [120, 0.66], [140, 0.6]]) for (const phase of [0, 1] as const) {
      const c = { cycle, offset: 17, split }, end = green(c, phase);
      for (let t = START; t < START + cycle; t += 1.7) for (const need of [4, 9, 0.6 * end, end - 7, end + 1]) {
        const go = stepOff(c, phase, t, need);
        if (need > end) {
          expect(go).toBe(-1);
          continue;
        }
        expect(go).toBeGreaterThanOrEqual(t);
        expect(go).toBeLessThan(t + cycle + 1);
        // (he steps off while it is green, and is over before it is red)
        expect(walk(c, phase, go + 0.01)).toBe('walk');
        for (let s = 0; s < need; s += 0.5) expect(walk(c, phase, go + s)).not.toBe('stop');
      }
    }
  });
});

const PACK = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
describe.runIf(existsSync(`${PACK}index.json`))('the people of the town of the pack', () => {
  // (read when it is needed: a suite that is left out has its body run all the same)
  const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f))), sheets = new Map<string, Sheet | null>();
  let made: { cast: Cast; survey: Survey; over: () => { cast: Cast; crossings: LevelCrossings } } | null = null;
  const pack = () => {
    if (!made) {
      const roads = decodeRoads(read('roads.bin')), index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex;
      const sheet = (i: number, j: number) => {
        const n = `${i}_${j}`;
        if (!sheets.has(n)) sheets.set(n, index.sheets.includes(n) ? decodeSheet(read(`${n}.bin`)) : null);
        return sheets.get(n)!;
      };
      const places = new Places(index, roads), over = () => {
        const crossings = new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines, [...JR, LOCAL])));
        return { crossings, cast: new Cast(roads, places, sheet, crossings) };
      };
      made = { cast: new Cast(roads, places, sheet), survey: new Survey(sheet, roads, index.tracks.map((t) => t.pts)), over };
    }
    return made;
  };

  it('keep the rules in the students’ street at Takadanobaba', () => {
    const { cast, survey } = pack(), ticks = watch(cast, START, 30, -500, -1440), count = hold(survey, cast, ticks, 0.0005, 0.004);
    expect(count.people / ticks.length).toBeGreaterThan(300);
    expect(count.people / ticks.length).toBeLessThan(1000);
    expect(count.crossing).toBeGreaterThan(50);
    // (and wait for each other on the square before its station, 2.2 m and more from one place to the next)
    const r = cast.region(-1, -3)!, out = r.stands.map((s) => s.out).filter((o) => o && Math.hypot(o.x + r.ground.x0 + 495, o.z + r.ground.z0 + 1450) < 80).map((o) => o!), here = by(ticks[0]);
    expect(out.length).toBeGreaterThan(40);
    for (const a of out) for (const b of out) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2.19);
    let stand = 0;
    for (const a of here.values()) if (a[FIELD.speed] < 0.1 && out.some((o) => Math.hypot(o.x + r.ground.x0 - a[FIELD.x], o.z + r.ground.z0 - a[FIELD.z]) < 1.2)) stand++;
    expect(stand).toBeGreaterThan(15);
  }, 60000);

  it('fill the crossing of Yasukuni-dōri at every green, and no more than it has room for', () => {
    const { cast } = pack(), region = cast.region(-2, 1)!, { x0, z0 } = region.ground, { controllers } = cast.streets.roads;
    // the one from the station to Kabukichō
    const l = region.ways.links.find((q) => q.kind === LINK.zebra && Math.hypot((q.ax + q.bx) / 2 + x0 + 769, (q.az + q.bz) / 2 + z0 - 713.6) < 4)!, c = controllers[l.signal >> 1], L = Math.hypot(l.bx - l.ax, l.bz - l.az);
    expect(region.brisk[region.ways.links.indexOf(l)]).toBeLessThan(BRISK);
    for (const k of [0, 3]) {
      let t = START + k * c.cycle;
      while (walk(c, (l.signal & 1) as 0 | 1, t) === 'walk') t += 0.5;
      while (walk(c, (l.signal & 1) as 0 | 1, t) !== 'walk') t += 0.5;
      // (looked at from the middle of the sheet, 54 m south of it: no other one is built for that)
      const q = cast.at(TICKS * (t + 10), -768, 768, 'night');
      let n = 0;
      for (const a of by(q).values()) {
        const x = a[FIELD.x] - x0 - l.ax, z = a[FIELD.z] - z0 - l.az, f = (x * (l.bx - l.ax) + z * (l.bz - l.az)) / L, d = Math.abs(x * (l.bz - l.az) - z * (l.bx - l.ax)) / L;
        if (f > 0 && f < L && d < l.wide / 2 + 0.6) n++;
      }
      expect(n).toBeGreaterThan(25);
      expect(n).toBeLessThan(110);
    }
  }, 60000);

  it('wait at a level crossing outside its arms until the train is through, and are not on its rails then', () => {
    const { over } = pack(), { cast, crossings } = over(), four = 4 * 3600;
    let went = 0, waited = 0, one: { t: number; x: number; z: number; id: number } | null = null;
    crossings.list.forEach((c, no) => {
      const across = (x: number, z: number) => [(x - c.x) * c.dx + (z - c.z) * c.dz, (z - c.z) * c.dx - (x - c.x) * c.dz].map(Math.abs);
      const on = new Set<number>(), before = new Set<number>();
      for (const [i, j] of Cast.round(c.x, c.z, 10)) {
        const r = cast.region(i, j);
        r?.think(START, four, 'night', c.x, c.z, 25);
        for (const p of r?.parties ?? []) if (p.near(c.x, c.z, 25)) for (let t = Math.ceil(p.start), q = new Crowd(); t < p.end; t += 0.5, q = new Crowd()) {
          p.at(t, q, c.x, c.z, 25);
          for (let e = 0; e < q.n; e++) {
            const [a, b] = across(q.x[e], q.z[e]), shut = crossings.shut(no, t) && t - crossings.when(no, t).from;
            if (b > c.wide + 4) continue;
            // (the bell rings before the arms come down: who has set out by then is over long before the train)
            if (a < c.deep - 1.2) on.add(q.id[e]), expect(shut === false || shut < WARN - 5, `person ${q.id[e]} on crossing ${no} ${shut} s after the bell`).toBe(true);
            else if (a < c.deep + 5 && shut !== false && q.still[e] > 0.9 && (q.mode[e] === MODE.wait || q.mode[e] === MODE.phone)) before.add(q.id[e]), (one ??= { t, x: c.x, z: c.z, id: q.id[e] });
          }
        }
      }
      (went += on.size), (waited += before.size);
    });
    expect(went).toBeGreaterThan(100);
    expect(waited).toBeGreaterThan(15);
    // (as they are told, one gives way to the other: nobody onto the rails; and whoever begins to look then sees the same)
    const { t, x, z, id } = one!, no = crossings.at(x, z), { from, to } = crossings.when(no, t), c = crossings.list[no], first = Math.floor(from + WARN - 5), ticks = watch(cast, first, TICKS * Math.floor(to - CLEAR - first), x, z);
    for (const q of ticks) for (const [who, a] of by(q)) {
      const px = a[FIELD.x] - c.x, pz = a[FIELD.z] - c.z;
      if (Math.abs(pz * c.dx - px * c.dz) < c.wide + 4) expect(Math.abs(px * c.dx + pz * c.dz), `person ${who}`).toBeGreaterThan(c.deep - 1.2);
    }
    const k = Math.min(ticks.length - 1, Math.max(0, Math.floor(TICKS * (t - first)) + 8)), a = by(ticks[k]), b = by(over().cast.at(ticks[k].t, x, z, 'night'));
    expect(a.has(id)).toBe(true);
    for (const [who, o] of b) expect(off(o, a.get(who)!), `person ${who}`).toBeLessThan(0.002);
  }, 90000);
});
