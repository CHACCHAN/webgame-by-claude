import { describe, expect, it } from 'vitest';
import { KIND as GROUND } from '../format';
import { Walkers, type Footing } from './Walkers';
import { DECK, FIELDS, MODE, TICKS, type Tick } from './told';

// A pavement 4.5 m wide along z (x 0 … 4.5), a carriageway west of it, the houses' walls east of it, and on it people as
// close as they go on a Saturday night, in five lanes, two of them the other way.
const WIDE = 4.5, HOUSES = 4.35, LONG = 110, START = 1000, LANES = [0.75, 1.5, 2.25, 3, 3.75];
const ground: Footing = {
  surface: (x) => (x < 0 ? 0 : 0.15),
  kindAt: (x) => (x < 0 ? GROUND.road : x < WIDE ? GROUND.pavement : GROUND.lot),
  closed: (x) => x > HOUSES,
};
interface One {
  id: number;
  x: number;
  z: number;
  /** at the second `START`; m/s along z */
  v: number;
  mode: number;
}
/** everybody as he would go if there were no vehicles; `gap`: m between two of a lane */
function crowd(gap = 2.4): One[] {
  const all: One[] = [];
  LANES.forEach((x, k) => {
    for (let z = -LONG, i = 0; z < LONG; z += gap, i++) all.push({ id: 1000 * k + i + 1, x: x + 0.1 * Math.sin(7 * i + k), z: z + 0.4 * Math.sin(3 * i + 2 * k), v: (k > 2 ? -1 : 1) * (1.25 + 0.04 * k), mode: MODE.walk });
  });
  return all;
}
const told = (all: readonly One[], t: number): Tick => {
  const data = new Float32Array(all.length * FIELDS);
  all.forEach((p, i) => data.set([p.x, p.z + p.v * (t / TICKS - START), p.v < 0 ? Math.PI : 0, Math.abs(p.v), p.mode, 0, 1, 0], i * FIELDS));
  return { t, ids: Uint32Array.from(all, (p) => p.id), data };
};

interface Box {
  x: number;
  z: number;
  heading: number;
  speed: number;
  halfLength: number;
  halfWidth: number;
  timed?: boolean;
}
const CAR = { halfLength: 2.25, halfWidth: 0.9 }, TANK = { halfLength: 4.9, halfWidth: 1.75 }, HZ = 60;
const away = (b: Box, x: number, z: number) => {
  const s = Math.sin(b.heading), c = Math.cos(b.heading), rx = x - b.x, rz = z - b.z, p = Math.abs(rx * c - rz * s) - b.halfWidth, q = Math.abs(rx * s + rz * c) - b.halfLength;
  return p > 0 && q > 0 ? Math.hypot(p, q) : Math.max(p, q);
};

/** Lets `secs` go by; `boxes(t)`: the vehicles at a second (the same order). What is said of everybody on the way: */
function run(all: readonly One[], secs: number, boxes: (t: number) => Box[], frame?: (t: number, w: Walkers) => void, eye = { x: -20, y: 3, z: 0 }) {
  const w = new Walkers(ground), keys: object[] = [], last = new Map<number, [number, number]>(), dt = 1 / HZ;
  const out = { w, nearest: 9, fastest: 0, inWall: 0, aside: new Set<number>(), gone: new Set<number>(), near: new Set<number>(), road: new Set<number>() };
  let fed = START * TICKS - 1;
  // (they are there when one begins to look)
  w.unseen = true;
  for (let i = 0; i < secs * HZ; i++, w.unseen = false) {
    const t = i * dt, now = START + t;
    while (fed < now * TICKS + 6) w.feed(told(all, fed++));
    const list = boxes(t);
    w.aside.begin(eye.x, eye.z);
    list.forEach((b, k) => w.aside.add((keys[k] ??= {}), b.x, 0.8, b.z, b.heading, b.speed, b.halfLength, b.halfWidth, b.timed ?? false, dt));
    w.aside.end();
    // (everybody is in the picture)
    for (const p of w.shown) p.drawnAt = i;
    w.update(now, dt, eye);
    frame?.(t, w);
    for (const p of w.shown) {
      if (p.own) out.aside.add(p.id);
      if (p.gone) out.gone.add(p.id);
      if (p.there <= 0.02) {
        last.delete(p.id);
        continue;
      }
      if (p.x > HOUSES + 0.05) out.inWall++;
      if (p.x < -0.3) out.road.add(p.id);
      const l = last.get(p.id);
      if (l) out.fastest = Math.max(out.fastest, Math.hypot(p.x - l[0], p.z - l[1]) * HZ);
      last.set(p.id, [p.x, p.z]);
      for (const b of list) {
        const d = away(b, p.x, p.z);
        if (d < 3) out.near.add(p.id);
        if (p.there > 0.15) out.nearest = Math.min(out.nearest, d);
      }
    }
  }
  return out;
}
/** a car along the pavement, from the south end to the north end */
const along = (v: number, size: { halfLength: number; halfWidth: number }, x = 2.2) => (t: number): Box[] => (v * t < 130 ? [{ x, z: -65 + v * t, heading: 0, speed: v, ...size }] : []);

describe('the people on the page', () => {
  it('go as they are told, without a jump between two half seconds', () => {
    const all = crowd(), r = run(all, 6, () => []);
    expect(r.aside.size).toBe(0);
    expect(r.fastest).toBeLessThan(1.6);
    for (const p of r.w.shown) {
      const q = all.find((o) => o.id === p.id)!, t = 6 - 1 / HZ;
      expect(Math.abs(p.x - q.x)).toBeLessThan(1e-3);
      expect(Math.abs(p.z - (q.z + q.v * t))).toBeLessThan(2e-3);
      expect(p.speed).toBeCloseTo(Math.abs(q.v), 2);
      expect(p.there).toBe(1);
    }
  });

  it('stand still while the clock stands', () => {
    const w = new Walkers(ground), all = crowd(), box = { ...CAR, x: 2.2, z: 0, heading: 0, speed: 6 }, key = {};
    for (let t = 1999; t < 2008; t++) w.feed(told(all, t));
    const frame = (now: number, dt: number) => {
      w.aside.begin(0, 0);
      w.aside.add(key, box.x, 0.8, box.z, 0, box.speed, box.halfLength, box.halfWidth, false, dt);
      w.aside.end();
      w.update(now, dt, { x: 0, y: 3, z: 0 });
    };
    for (let i = 0; i < 40; i++) (box.z += 0.1), frame(START + i / 60, 1 / 60);
    const say = () => w.shown.map((p) => [p.id, p.x, p.y, p.z, p.heading, p.speed, p.there, p.head].join()).sort().join('\n');
    // (whoever is moved in every fourth frame only has his place too)
    for (let i = 0; i < 4; i++) frame(START + 39 / 60, 0);
    const before = say();
    for (let i = 0; i < 60; i++) frame(START + 39 / 60, 0);
    expect(say()).toBe(before);
  });
});

describe('who is told of', () => {
  const some = (n: number, x = 2) => Array.from({ length: n }, (_, i): One => ({ id: 4 + i, x, z: 2 * i - n, v: 0, mode: MODE.look }));
  const told0 = (w: Walkers, all: readonly One[], from = START * TICKS) => {
    for (let t = from - 1; t < from + 8; t++) w.feed(told(all, t));
  };

  it('stands under a bridge on the ground, not on the bridge, unless he walks on it', () => {
    // (a deck 5.2 m up over x 1 … 4; a kerb raises the ground there a little over the land the survey knows)
    const w = new Walkers({ ...ground, land: () => 0, surface: (x, _z, from) => (x > 1 && x < 4 && from >= 5.2 ? 5.2 : 0.15) }), all = some(6);
    told0(w, [...all, { id: 99, x: 2.5, z: 0, v: 0, mode: MODE.look + DECK }]);
    w.update(START, 1 / 60, { x: 0, y: 3, z: 0 });
    for (const p of w.shown) expect(p.y, `person ${p.id}`).toBeCloseTo(p.id === 99 ? 5.2 : 0.15, 5);
  });

  it('comes into the picture gently while somebody looks, and is there at once behind a loading screen', () => {
    const w = new Walkers(ground), eye = { x: 0, y: 3, z: 0 };
    w.unseen = true;
    told0(w, some(4));
    w.unseen = false;
    w.update(START, 0, eye);
    expect(w.shown.map((p) => p.there)).toEqual([1, 1, 1, 1]);
    // (somewhere else at once)
    w.clear(), told0(w, some(4));
    let was = 0, most = 0;
    for (let i = 0; i < 60; i++) {
      w.update(START + i / 60, 1 / 60, eye);
      const { there } = w.shown[0];
      (most = Math.max(most, there - was)), (was = there);
      for (const p of w.shown) p.drawnAt = i;
    }
    expect(most).toBeLessThan(0.05);
    expect(was).toBe(1);
  });

  it('is there with all of his party, or none of them, where a machine shows a share', () => {
    // (parties of three, their numbers four apart)
    const all = some(1200).filter((p) => p.id % 4 < 3);
    for (const share of [0.2, 0.5, 0.8]) {
      const w = new Walkers(ground), parties = new Map<number, number>();
      (w.share = share), told0(w, all);
      for (const p of w.shown) parties.set(p.id >> 2, (parties.get(p.id >> 2) ?? 0) + 1);
      expect([...parties.values()].every((n) => n === 3), `${share}`).toBe(true);
      expect(Math.abs(w.shown.length / all.length - share)).toBeLessThan(0.08);
    }
  });
});

describe('a vehicle on the pavement', () => {
  for (const [name, v, size, clear] of [['a car at 5 m/s', 5, CAR, 0.9], ['a car at 15 m/s', 15, CAR, 0.8], ['a car at 30 m/s', 30, CAR, 0.6], ['a tank at 8 m/s', 8, TANK, 0.5]] as const) it(`${name}: nobody is touched, and most get clear`, () => {
    const r = run(crowd(), 130 / v + 3, along(v, size));
    expect(r.near.size).toBeGreaterThan(60);
    expect(r.nearest).toBeGreaterThan(0.25);
    expect(r.inWall).toBe(0);
    // (as fast as somebody runs who has to)
    expect(r.fastest).toBeLessThan(5);
    expect(r.gone.size).toBeLessThan((1 - clear) * r.near.size);
  });

  it('they are back on their way before long, and who went out of the picture comes back where nobody sees him', () => {
    const eye = { x: -20, y: 3, z: 0 }, back: number[] = [], out = new Map<number, number>();
    const r = run(crowd(), 45, along(10, CAR), (_, w) => {
      for (const p of w.shown) {
        const was = out.get(p.id) ?? 1;
        if (was === 0 && p.out > 0) back.push(Math.hypot(p.x - eye.x, p.z - eye.z));
        out.set(p.id, p.out);
      }
    }, eye);
    expect(r.gone.size).toBeGreaterThan(0);
    expect(r.w.shown.filter((p) => p.own).length).toBeLessThan(0.03 * r.near.size);
    // (nobody said where the eye looks: far from it only)
    for (const d of back) expect(d).toBeGreaterThan(45);
  });

  it('they go round what stands there, over the road if they must, and nobody waits before it for ever', () => {
    // across the pavement, its nose at the wall
    const box: Box = { x: 2.3, z: 0, heading: Math.PI / 2, speed: 0, ...CAR }, passed = new Set<number>(), side = new Map<number, number>();
    const r = run(crowd(6), 45, () => [box], (_, w) => {
      for (const p of w.shown) {
        const s = p.z > 1.6 ? 1 : p.z < -1.6 ? -1 : 0, was = side.get(p.id);
        if (s && was === -s && p.there > 0.5) passed.add(p.id);
        if (s) side.set(p.id, s);
      }
    });
    expect(r.nearest).toBeGreaterThan(0.25);
    expect(r.inWall).toBe(0);
    expect(passed.size).toBeGreaterThan(20);
    expect(r.road.size).toBeGreaterThan(15);
    // (two or three stood where it was put)
    expect(r.gone.size).toBeLessThan(8);
    expect(r.w.shown.filter((p) => p.own && Math.abs(p.z) < 4).length).toBeLessThan(12);
  });

  it('a train that stands there: along both its sides', () => {
    const cars = [-21, 0, 21].map((z): Box => ({ x: 2.25, z, heading: 0, speed: 0, halfLength: 10, halfWidth: 1.45 }));
    const r = run(crowd(5), 30, () => cars);
    expect(r.nearest).toBeGreaterThan(0.25);
    expect(r.inWall).toBe(0);
  });

  it('nobody steps before a car that turns over the crossing: they wait, and are not taken away', () => {
    // people over the road along z, a car on time across their way every four seconds
    const all: One[] = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, x: 0.8 + 0.8 * (i % 4), z: -12 - 1.6 * Math.floor(i / 4) - 0.3 * (i % 4), v: 1.3, mode: MODE.walk }));
    const r = run(all, 60, (t) => [0, 1].map((k): Box => ({ x: -30 + 6 * (((t + 4 * k) % 8) + 0) * 1, z: 0, heading: Math.PI / 2, speed: 6, ...CAR, timed: true })).filter((b) => b.x < 14));
    expect(r.aside.size).toBeGreaterThan(5);
    expect(r.nearest).toBeGreaterThan(0.25);
    expect(r.gone.size).toBe(0);
    expect(r.fastest).toBeLessThan(4.5);
    expect(r.w.shown.filter((p) => p.own).length).toBe(0);
  });
});

describe('a tank that turns on the spot', () => {
  it('sweeps nobody along: who is in the way of its corners steps back before they come', () => {
    const all: One[] = Array.from({ length: 90 }, (_, i) => ({ id: 4 * i + 4, x: (2.6 + 0.55 * Math.sqrt(i)) * Math.cos(i * 2.39996), z: 1.5 * (2.6 + 0.55 * Math.sqrt(i)) * Math.sin(i * 2.39996), v: 0, mode: i % 3 ? MODE.phone : MODE.talk }));
    for (const rate of [0.4, 0.7]) {
      const w = new Walkers({ surface: () => 0.15, kindAt: () => GROUND.pavement, closed: () => false }), key = {}, last = new Map<number, [number, number]>(), pushed = new Map<number, number>();
      let fed = START * TICKS - 1, inside = 0;
      for (let i = 0; i < 60 * 14; i++) {
        const t = i / 60, dt = i ? 1 / 60 : 0, box: Box = { x: 0, z: 0, heading: Math.max(0, t - 4) * rate, speed: 0, ...TANK };
        while (fed < (START + t) * TICKS + 8) w.feed(told(all, fed++));
        w.aside.begin(0, -20), w.aside.add(key, 0, 1, 0, box.heading, 0, TANK.halfLength, TANK.halfWidth, false, dt), w.aside.end();
        w.update(START + t, dt, { x: 0, y: 3, z: -20 });
        for (const p of w.shown) {
          p.drawnAt = i;
          const l = last.get(p.id);
          if (p.there < 0.15) {
            last.delete(p.id);
            continue;
          }
          if (t > 4 && away(box, p.x, p.z) < 0) inside++;
          // (moved by the hull, with legs that stand still)
          const e = l && p.own && t > 4 ? Math.hypot(p.x - l[0] - p.vx * dt, p.z - l[1] - p.vz * dt) : 0;
          if (e > 0.002 && Math.abs(p.speed) < 0.3) pushed.set(p.id, (pushed.get(p.id) ?? 0) + e);
          last.set(p.id, [p.x, p.z]);
        }
      }
      expect(inside).toBe(0);
      expect([...pushed.values()].filter((d) => d > 0.05).length, `${rate} rad/s`).toBeLessThan(3);
    }
  });
});

describe('a horn', () => {
  it('is that of the vehicle it is sounded at: of a train too, whose place is its leading bogie, and not of the car beside it', () => {
    const w = new Walkers(ground), { aside } = w;
    aside.begin(0, 0);
    // (a train's first car, 20 m long: its middle lies 6.9 m behind the bogie; a car in the lane beside it, one 3.5 m before it)
    aside.add({}, 0, 1, -6.9, 0, 0, 10, 1.4, false, 1 / 60), aside.add({}, 3.3, 1, 0, 0, 0, 2.2, 0.9, true, 1 / 60), aside.add({}, 0, 1, 8.8, 0, 0, 2.2, 0.9, true, 1 / 60);
    aside.end();
    w.horn(0, 0);
    expect(aside.vehicles.map((v) => v.quiet === 0)).toEqual([true, false, false]);
  });


  it('turns the heads of who is near, and who stands before the vehicle clears the way', () => {
    const all: One[] = [];
    for (let i = 0; i < 40; i++) all.push({ id: i + 1, x: 0.7 + 0.8 * (i % 5), z: 4 + 1.1 * Math.floor(i / 5), v: 0, mode: MODE.look });
    for (let i = 0; i < 10; i++) all.push({ id: 100 + i, x: 1 + 0.3 * i, z: 60 + i, v: 0, mode: MODE.look });
    const box: Box = { x: 2.2, z: 0, heading: 0, speed: 0, ...CAR };
    let turned = 0, far = 0;
    const r = run(all, 12, () => [box], (t, w) => {
      if (Math.abs(t - 2) < 0.5 / HZ) {
        // (nobody minds a car that only stands there)
        expect(w.count.aside).toBe(0);
        w.horn(box.x, box.z);
      }
      if (Math.abs(t - 3) < 0.5 / HZ) (turned = w.shown.filter((p) => p.id < 100 && Math.abs(p.head) > 0.5).length), (far = w.shown.filter((p) => p.id >= 100 && p.head !== 0).length);
    });
    expect(turned).toBeGreaterThan(18);
    expect(far).toBe(0);
    // those within some metres of its nose have stepped aside; all of them stand at their places again
    expect(r.aside.size).toBeGreaterThan(4);
    expect(r.gone.size).toBe(0);
    for (const p of r.w.shown) expect(Math.abs(p.glance)).toBeLessThan(0.05);
  });
});
