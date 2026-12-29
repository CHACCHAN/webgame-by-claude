import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { saloon, saloonEnds } from '../../render/trainInterior';
import { GROUP_CAR, GROUP_PROXY, PHYSICS_DT, RAPIER, groups, initRapier } from '../../vehicle/PhysicsWorld';
import type { Track } from '../format';
import { BOGIES, CAR, JR, LOCAL, STEP, Steady, leaves, railways, run, sew, spot, trains, type Line, type Way } from './rails';
import { BLOCK, CHARTS, PART, onChart, readTrains } from './trainCars';

/** two tracks side by side (3.8 m apart) from the west to the east, in pieces as a survey has them, with a gap in a bend and a branch */
function survey(): Track[] {
  const out: Track[] = [], y = (x: number) => 20 + Math.sin(x / 700) * 3;
  const place = (x: number, side: number) => (x < 1500 ? [x, side] : [1500 + 900 * Math.sin((x - 1500) / 900) - side * Math.sin((x - 1500) / 900), 900 - 900 * Math.cos((x - 1500) / 900) + side * Math.cos((x - 1500) / 900)]);
  for (const side of [0, 3.8]) for (const [a, b] of [[0, 700], [700, 1400], [1400, 1450], [1700, 2300], [2300, 2700]]) {
    const pts: number[] = [], n = Math.ceil((b - a) / 9);
    for (let i = 0; i <= n; i++) pts.push(...place(a + ((b - a) * i) / n, side), y(a + ((b - a) * i) / n));
    // (some were drawn the other way round)
    if ((a / 100) % 3 === 1) {
      const back: number[] = [];
      for (let i = pts.length - 3; i >= 0; i -= 3) back.push(pts[i], pts[i + 1], pts[i + 2]);
      pts.splice(0, pts.length, ...back);
    }
    out.push({ pts, level: a === 1400 ? 1 : 0, main: true, name: 0 });
  }
  // a siding that leaves the first track, and another line's
  out.push({ pts: [700, 0, y(700), 760, -9, y(760), 900, -40, y(900)], level: 0, main: true, name: 0 }, { pts: [1450, 2, 0, 1700, 2, 0], level: 0, main: true, name: 1 }, { pts: [1450, 1, 0, 1700, 1, 0], level: 0, main: false, name: 0 });
  return out;
}
const LINE: Line = { id: 'yamanote', names: /^環状線$/, from: [0, 2], model: 'e235', cars: 11, top: 90, every: 240, stops: [{ x: 800, z: 10, stay: 30 }] };
const NAMES = ['環状線', '別の線'];

/** what must hold on any way */
function sound(ways: Way[]) {
  expect(ways.length % 2).toBe(0);
  ways.forEach((w, k) => {
    const n = w.on.length, a = new Float64Array(3), b = new Float64Array(3), v = { s: 0, v: 0 };
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(w.p[3 * i] - w.p[3 * i - 3], w.p[3 * i + 1] - w.p[3 * i - 2]);
      expect(d).toBeGreaterThan(STEP * 0.9);
      expect(d).toBeLessThan(STEP * 1.02);
    }
    // (a terminus: some of its track lies beyond the place where its trains stand)
    for (let i = w.t.lastIndexOf(0) + 1; i < w.t.length; i++) expect(w.t[i]).toBeGreaterThan(w.t[i - 1]);
    // the other track lies on the right: trains keep to the left
    const o = ways[k ^ 1];
    for (let i = 5; i < n - 5; i += 7) {
      const x = w.p[3 * i], z = w.p[3 * i + 1], dx = w.p[3 * i + 3] - x, dz = w.p[3 * i + 4] - z;
      let d = Infinity, right = 0;
      for (let q = 0; q < o.p.length; q += 3) {
        const e = Math.hypot(o.p[q] - x, o.p[q + 1] - z);
        if (e < d) (d = e), (right = (o.p[q] - x) * -dz + (o.p[q + 1] - z) * dx);
      }
      // (before a terminus both are the same track)
      if (d < 30 && !(w.line.rest && d < 1.5)) expect(right).toBeGreaterThan(0);
    }
    // it moves as it says it does, never faster than the line allows, and pulls and brakes as a train does
    const whole = w.t[w.t.length - 1];
    let last = 0, was = 0;
    for (let t = 0; t < whole; t += 0.5) {
      run(w, t, v);
      expect(v.v).toBeLessThanOrEqual(w.line.top / 3.6 + 1e-9);
      if (t > 0) {
        expect(Math.abs(v.v - was) / 0.5).toBeLessThan(0.95);
        expect(v.s - last).toBeGreaterThanOrEqual(0);
        expect(Math.abs(v.s - last - (0.5 * (v.v + was)) / 2)).toBeLessThan(0.13);
      }
      (last = v.s), (was = v.v);
    }
    for (const q of w.stops) {
      const i = q.s / STEP;
      expect(w.t[i + 1] - w.t[i]).toBeGreaterThan(q.stay);
      run(w, w.t[i] + q.stay / 2, v);
      expect(v.s).toBeCloseTo(q.s, 6), expect(v.v).toBe(0);
    }
    // a car's bogies are as far apart as they are, or a hand's breadth less in a curve
    for (let s = 10; s < (n - 1) * STEP - 30; s += 13) {
      spot(w, s, a), spot(w, s + BOGIES, b);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(BOGIES - 0.45);
    }
  });
}

describe('the trains\' ways', () => {
  const ways = railways(survey(), NAMES, [LINE]);

  it('are sewn from the survey\'s pieces, across a gap, and not along a siding', () => {
    expect(ways.length).toBe(2);
    sound(ways);
    const both = sew(survey(), NAMES, LINE);
    for (const w of both) expect(w.p.at(-2)!).toBeGreaterThan(680);
    // the gap is a curve like the track before and after it: about 900 m round
    const [w] = both;
    for (let i = 0; i < w.on.length; i++) if (w.on[i] === 2 && w.p[3 * i] > 1510) expect(Math.abs(Math.hypot(w.p[3 * i] - 1500, w.p[3 * i + 1] - 900) - 898)).toBeLessThan(6);
    expect(both.every((q) => q.on.includes(2) && q.on.includes(1))).toBe(true);
    expect(railways(survey(), ['?', '別の線'], [LINE])).toEqual([]);
  });

  it('have the same trains at a moment for everybody, one after the other', () => {
    const other = railways(survey().reverse().reverse(), NAMES, [LINE]), T = 1.7981e9;
    for (let t = 0; t < 900; t += 7.3) {
      const a = trains(ways, T + t), b = trains(other, T + t);
      expect(a).toEqual(b);
      for (const p of a) for (const q of a) if (p !== q && p.way === q.way) expect(Math.abs(p.s - q.s)).toBeGreaterThan(LINE.cars * CAR + 60);
    }
    // about every four minutes
    const gaps = Array.from({ length: 50 }, (_, k) => leaves(ways[0], 7e6 + k + 1) - leaves(ways[0], 7e6 + k));
    expect(Math.min(...gaps)).toBeGreaterThan(195), expect(Math.max(...gaps)).toBeLessThan(285);
  });
});

describe('the trains\' bodies', () => {
  beforeAll(initRapier);
  /** a train car at 20 m/s runs into something of 44 t; frames of `lengths` s: how fast that is thrown, how far (s) the bodies are off the clock */
  const ram = (lengths: number[]) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), V = 20, steady = new Steady(), from = 1.7981e9;
    world.timestep = PHYSICS_DT;
    const train = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, -30)), hit = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 1.7, 9.85).setRestitution(0).setCollisionGroups(groups(GROUP_PROXY, GROUP_CAR)), train);
    world.createCollider(RAPIER.ColliderDesc.cuboid(3.4, 1.1, 1.6).setMass(44000).setCollisionGroups(groups(GROUP_CAR, GROUP_PROXY)), hit);
    let now = from, left = 0, top = 0, off = 0;
    steady.frame(now, true);
    for (let i = 0; now < from + 4; i++) {
      const dt = lengths[(i * 7) % lengths.length];
      left += dt;
      // (as the game does it: no more than eight steps a frame)
      for (let k = 0; k < 8 && left >= PHYSICS_DT; k++, left -= PHYSICS_DT) {
        train.setNextKinematicTranslation({ x: 0, y: 0, z: -30 + V * (steady.step(PHYSICS_DT) - from) });
        world.step();
        const v = hit.linvel();
        top = Math.max(top, Math.hypot(v.x, v.y, v.z));
      }
      left = Math.min(left, PHYSICS_DT);
      if (steady.frame((now += dt), false)) train.setTranslation({ x: 0, y: 0, z: -30 + V * (now - from) }, true);
      off = Math.max(off, Math.abs(steady.time - now));
    }
    world.free();
    return { top: top / V, off };
  };
  it('go evenly however long the frames are: nobody is thrown much faster than the train is', () => {
    const even = ram([1 / 60]), uneven = ram([1 / 144, 1 / 60, 0.03, 1 / 90, 0.05, 1 / 60, 0.012]), slow = ram([0.1, 0.13, 0.08]);
    expect(even.top).toBeGreaterThan(0.9), expect(even.top).toBeLessThan(1.25), expect(even.off).toBeLessThan(0.02);
    expect(uneven.top).toBeLessThan(1.35), expect(uneven.off).toBeLessThan(0.05);
    // (frames that take longer than the physics does in them: at the frames' own clock it was thrown at five times the train's speed)
    expect(slow.top).toBeLessThan(1.35), expect(slow.off).toBeLessThan(0.55);
  });
});

const PACK = new URL('../../../../public/city/shinjuku/index.json', import.meta.url).pathname;
describe.runIf(existsSync(PACK))('the trains of the pack', () => {
  it('run through the whole town on every line, on its tracks', () => {
    // (read in here: a suite that is left out has its body run all the same)
    const index = JSON.parse(readFileSync(PACK, 'utf8')) as { tracks: Track[]; lines: string[] }, ways = railways(index.tracks, index.lines, [...JR, LOCAL]);
    expect(ways.length).toBe(2 * JR.length + 2);
    sound(ways);
    // (with the private line behind its switch the others are what they are without it)
    expect(railways(index.tracks, index.lines, JR).map((w) => w.t)).toEqual(ways.slice(0, -2).map((w) => w.t));
    const cells = new Set<string>();
    for (const t of index.tracks) for (let i = 3; i < t.pts.length; i += 3) for (let f = 0; f <= 1; f += 0.125) cells.add(`${Math.round(t.pts[i - 3] + (t.pts[i] - t.pts[i - 3]) * f)},${Math.round(t.pts[i - 2] + (t.pts[i + 1] - t.pts[i - 2]) * f)}`);
    for (const w of ways) {
      expect(w.stops.length).toBe(w.line.stops.length);
      let off = 0, open = 0;
      for (let i = 0; i < w.on.length; i++) {
        if (w.on[i] === 2) continue;
        open++;
        const x = Math.round(w.p[3 * i]), z = Math.round(w.p[3 * i + 1]);
        if (![-1, 0, 1].some((a) => [-1, 0, 1].some((b) => cells.has(`${x + a},${z + b}`)))) off++;
      }
      expect(off / open).toBeLessThan(0.01);
      expect((w.on.length - 1) * STEP).toBeGreaterThan(5500);
    }
    // 大ガード: every line of the big station crosses 靖国通り there on a bridge
    for (const w of ways.slice(0, -2)) {
      let d = Infinity, on = 0;
      for (let i = 0; i < w.on.length; i++) {
        const e = Math.hypot(w.p[3 * i] + 915, w.p[3 * i + 1] - 706);
        if (e < d) (d = e), (on = w.on[i]);
      }
      expect(d, w.line.id).toBeLessThan(25);
      expect(on, w.line.id).toBe(1);
    }
    // the private line's terminus: the train that comes in stands there and goes out again, and never two at a time
    const [out, home] = ways.slice(-2), a = new Float64Array(3), b = new Float64Array(3), end = (home.t.length - 1) * STEP, begin = out.t.lastIndexOf(0) * STEP;
    spot(out, begin, a), spot(home, end, b);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.01);
    const T0 = 1.79e9, list: ReturnType<typeof trains> = [];
    let stood = 0, came = 0, had = -1;
    for (let t = T0; t < T0 + 3600; t++) {
      const there = trains(ways, t, list).filter((q) => (ways[q.way] === home && q.s >= end - 1e-6) || (ways[q.way] === out && q.s <= begin + 1e-6));
      expect(there.length).toBeLessThan(2);
      if (there.length) stood++;
      if (there.length && ways[there[0].way] === home && there[0].k !== had) came++, (had = there[0].k);
      // (who is on the way out is the one that came in: the same number)
      const next = list.filter((q) => ways[q.way] === out && q.s > begin).sort((p, q) => p.s - q.s)[0];
      if (next && next.s < begin + 200 && had >= 0) expect(next.k).toBe(had);
    }
    expect(came).toBeGreaterThan(10);
    expect(stood / came).toBeGreaterThan(LOCAL.rest! - 5), expect(stood / came).toBeLessThan(LOCAL.rest! + 15);
  }, 60000);
});

describe('the trains\' cars', () => {
  const dir = new URL('../../../../public/models/', import.meta.url).pathname, read = () => readTrains(new Uint8Array(gunzipSync(readFileSync(`${dir}traffic/trains.bin`))));

  it('are made from the models as they are now (else run tools/traffic-trains.ts)', () => {
    const stamp = createHash('sha256'), cars = read();
    for (const l of cars.liveries) stamp.update(readFileSync(`${dir}trains/${l.id}.glb`));
    expect(cars.stamp).toBe(stamp.digest('hex').slice(0, 12));
    expect(cars.liveries.map((l) => l.id).sort()).toEqual([...new Set(JR.map((l) => l.model))].sort());
  });

  it('have a mesh each near by and one from afar, of a car\'s size, inside their square of the picture', () => {
    const cars = read(), models = [...new Set(cars.liveries.map((l) => l.model))];
    expect(cars.meshes.map((m) => m.name).sort()).toEqual([...models.map((m) => `${m}-head-near`), ...new Set(models.map((m) => `${m.split('-')[0]}-mid-near`)), 'head-far', 'mid-far'].sort());
    for (const m of cars.meshes) {
      const faces = m.index.length / 3, far = m.name.endsWith('far');
      expect(faces, m.name).toBeLessThan(far ? 90 : 5600);
      let high = 0, long = 0, wide = 0;
      for (let i = 0; i < m.position.length; i += 3) (wide = Math.max(wide, Math.abs(m.position[i]))), (high = Math.max(high, m.position[i + 1])), (long = Math.max(long, Math.abs(m.position[i + 2])));
      expect(wide).toBeGreaterThan(1450), expect(wide).toBeLessThan(1560), expect(long).toBeGreaterThan(9700), expect(long).toBeLessThan(10700);
      expect(high).toBeGreaterThan(3900), expect(high).toBeLessThan(5100);
      for (const i of m.index) expect(i).toBeLessThan(m.position.length / 3);
      const parts = new Set<number>();
      for (let i = 3; i < m.normal.length; i += 4) parts.add(m.normal[i]);
      if (!far) expect([...parts].sort()).toEqual(m.name.includes('head') ? [PART.body, PART.head, PART.tail, PART.led] : [PART.body, PART.led, PART.pantograph]);
    }
    for (const [k, [x, y, w, h]] of Object.entries(CHARTS)) expect(x + w <= BLOCK && y + h <= BLOCK, k).toBe(true);
    // (a middle car's right side is its left one turned round)
    expect(onChart('mid', 1.4, 2, 5)).toEqual(onChart('mid', -1.4, 2, -5));
  });

  it('have each lamp as one whole face on either side, as large as the model\'s lamp', () => {
    const cars = read();
    for (const { name, position: p, normal, index } of cars.meshes.filter((m) => m.name.endsWith('head-near'))) {
      const lamps = cars.lamps[name.replace('-head-near', '')];
      for (const [part, [x, , , half]] of [[PART.head, lamps.head], [PART.tail, lamps.tail]] as const) {
        // cm² facing ahead, on the left and on the right; how far out they reach
        const area = [0, 0];
        for (let i = 0; i < index.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => index[i + k] * 3);
          if (normal[(a / 3) * 4 + 3] !== part) continue;
          area[p[a] + p[b] + p[c] > 0 ? 0 : 1] += ((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a])) / 200;
        }
        const where = `${name} ${part === PART.head ? 'head' : 'tail'}: ${area.map((v) => v.toFixed(0))} cm², x ${x}`;
        expect(Math.abs(area[0] - area[1]), where).toBeLessThan(0.06 * area[0]);
        // (the longer side of the lamp is 2 · half: no lamp is thinner than a quarter of it)
        expect(area[0], where).toBeGreaterThan((200 * half) ** 2 / 4);
        expect(area[0], where).toBeLessThan((200 * half) ** 2 * 1.02);
      }
    }
  });

  it('look into a saloon whose doors stand where the train of the private line has them', () => {
    const doors = /'head': \(([\d.]+),/.exec(readFileSync(new URL('../../../../../tools/blender/traffic/commuter.py', import.meta.url), 'utf8'))!, pitch = 1 / saloon(LOCAL.model, 0, 2.85).x, { y: wall, z: stretch } = saloonEnds(LOCAL.model, 0);
    expect(pitch / (1 + stretch) + pitch / 2).toBeCloseTo(Number(doors[1]), 2);
    expect(wall).toBeGreaterThan(Number(doors[1]) + 0.65);
  });

  it('of the private line are our own, as their script is now (else run it: tools/blender/traffic/commuter.py)', () => {
    const cars = readTrains(new Uint8Array(gunzipSync(readFileSync(`${dir}traffic/commuter.bin`)))), stamp = createHash('sha256');
    for (const f of ['traffic_shape', 'traffic_kit', 'traffic_paint', 'traffic_scenes', 'commuter']) stamp.update(readFileSync(new URL(`../../../../../tools/blender/traffic/${f}.py`, import.meta.url)));
    expect(cars.stamp).toBe(stamp.digest('hex').slice(0, 16));
    expect(cars.liveries.map((l) => l.id)).toEqual([LOCAL.model]);
    expect(cars.lamps[LOCAL.model].head).toHaveLength(4);
    for (const [name, most, parts] of [['head', 7000, [PART.body, PART.head, PART.tail, PART.led]], ['mid', 4500, [PART.body, PART.led, PART.pantograph]]] as const) {
      const m = cars.meshes.find((q) => q.name === `${LOCAL.model}-${name}-near`)!, size = [0, 0, 0], own = new Set<number>();
      expect(m.index.length / 3).toBeLessThan(most);
      m.position.forEach((v, i) => (size[i % 3] = Math.max(size[i % 3], Math.abs(v))));
      expect(size[0]).toBeGreaterThan(1420), expect(size[0]).toBeLessThan(1520), expect(size[2]).toBeGreaterThan(9900), expect(size[2]).toBeLessThan(10100);
      for (let i = 3; i < m.normal.length; i += 4) own.add(m.normal[i]);
      expect([...own].sort()).toEqual([...parts]);
    }
  });
});
