import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { latticeAt } from '../build';
import { KIND, LEVEL, PER, POINTS, RUN, SHEET, decodeRoads, decodeSheet, emptyTile, type Sheet } from '../format';
import { WAITING } from '../stations';
import { CLOSED, NIGHT } from './fleet';
import { BAY, HOW, STAND, STEEP, STRIPE, groundOf, park, rank, strips, type Ranked } from './parking';
import { baysOf } from './WheelStops';
import { along, courseOf, lanesOf, weave, type Spot } from './paths';
import { Marks, Tracks } from './tracks';

/** a yard of 128 × 108 m south of a street, a building in its middle whose front looks at the street, a fence with a gate */
function yard(): Sheet {
  const t = emptyTile(KIND.tarred);
  t.borders.push({ left: KIND.road, right: KIND.tarred, closed: false, pts: [0, 2000, 12800, 2000] });
  // (outside is on the left of the way round: north, east, south, west)
  t.buildings.push({ ring: [4000, 5000, 8000, 5000, 8000, 7000, 4000, 7000], base: 0, height: 90, storeys: 3, use: 0, build: 2, town: 0, walls: [3, 0, 0, 0].map((street) => ({ gap: 7, street, set: 1 })), roofs: [] });
  t.runs.push({ t: RUN.fence, p: 0, level: LEVEL.ground, pts: [0, 2050, 10500, 2050] });
  const tiles = Array.from({ length: PER * PER }, () => null) as Sheet['tiles'];
  tiles[0] = t;
  return { i: 0, j: 0, y: new Int16Array(0), tiles };
}
const each = (p: Float32Array, n = STAND) => Array.from({ length: p.length / n }, (_, k) => [...p.subarray(n * k, n * (k + 1))]);
/** the same yard on other ground: `h` = its height (m) at a place */
function on(h: (x: number, z: number) => number): Sheet {
  const s = yard(), y = new Int16Array(POINTS * POINTS), step = SHEET / (POINTS - 1);
  for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++) y[j * POINTS + i] = Math.round(100 * h(i * step, j * step));
  return { ...s, y };
}
/** how deep two boxes of a car's size stand in each other (m; < 0 = clear) */
function into(a: number[], b: number[]) {
  const dx = b[0] - a[0], dz = b[1] - a[1], half = [2.2, 0.85];
  let least = Infinity;
  for (const h of [a[2], a[2] + Math.PI / 2, b[2], b[2] + Math.PI / 2]) {
    const s = Math.sin(h), c = Math.cos(h), r = (q: number) => half[0] * Math.abs(s * Math.sin(q) + c * Math.cos(q)) + half[1] * Math.abs(s * Math.cos(q) - c * Math.sin(q));
    least = Math.min(least, r(a[2]) + r(b[2]) - Math.abs(dx * s + dz * c));
  }
  return least;
}

describe('parked vehicles', () => {
  it('knows what lies on a sheet', () => {
    const g = groundOf(yard()), at = (x: number, z: number) => g[Math.floor(z * 2) * SHEET * 2 + Math.floor(x * 2)];
    expect([at(10, 10), at(10, 40), at(60, 60), at(10, 20.4), at(110, 20.4), at(200, 10)]).toEqual([KIND.road, KIND.tarred, 100, 101, KIND.tarred, KIND.void]);
  });

  it('lays out rows with their backs to something and an aisle before them', () => {
    const p = park(yard()), cars = each(p.stands), lines = each(p.stripes, STRIPE);
    expect(lines.length).toBeGreaterThan(25);
    expect(cars.length).toBeGreaterThan(5);
    // fewer vehicles than bays, all of them in the yard, none in the building or before its doors
    expect(cars.length).toBeLessThan(lines.length * 0.5);
    for (const [x, z] of cars) {
      expect(z).toBeGreaterThan(22);
      expect(x > 37.5 && x < 82.5 && z > 47 && z < 72.5).toBe(false);
    }
    for (const [ax, az, bx, bz] of lines) expect(Math.hypot(bx - ax, bz - az)).toBeCloseTo(BAY.deep - 0.25, 3);
    for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) expect(into(cars[i], cars[j])).toBeLessThan(-0.3);
    // the same ones every time
    expect(park(yard())).toEqual(p);
  });

  it('has a stop for the wheels at the back of every bay, where no parked wheel stands', () => {
    const p = park(yard()), cars = each(p.stands), lines = each(p.stripes, STRIPE), told = new Float32Array(lines.length * 6), out = new Float32Array(5 * 200);
    lines.forEach(([ax, az, bx, bz], i) => told.set([ax, 7, az, bx, 7, bz], 6 * i));
    const n = baysOf(told, lines.length, out), stops = each(out.slice(0, 5 * n), 5);
    // (a row of n bays has n + 1 lines)
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(lines.length);
    for (const [x, z, heading] of cars) {
      const own = stops.filter(([sx, , sz]) => Math.hypot(sx - x, sz - z) < 2.4);
      if (!own.length) continue; // (at a kerb)
      const [sx, y, sz] = own.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z))[0], along = Math.abs((sx - x) * Math.sin(heading) + (sz - z) * Math.cos(heading));
      expect(y).toBeCloseTo(7, 5);
      expect(along).toBeGreaterThan(1.7);
      expect(along).toBeLessThan(2.1);
    }
  });

  it('leaves nobody on a slope or on a step of the ground', () => {
    const level = park(yard()), count = (h: (x: number, z: number) => number) => park(on(h)).stands.length / STAND;
    // (6 % is a yard like others; 10 % is none, whichever way it slopes)
    expect(park(on((x) => 20 + 0.06 * x))).toEqual(level);
    expect(park(on((_, z) => 20 - 0.06 * z))).toEqual(level);
    expect([count((x) => 0.1 * x), count((_, z) => 0.1 * z), park(on((x) => 0.1 * x)).stripes.length]).toEqual([0, 0, 0]);
    // a wall of a metre across the yard: on both sides of it, none over it, and no bay whose way in goes over it
    const p = park(on((_, z) => (z < 90 ? 1 : 0))), cars = each(p.stands);
    expect(cars.length).toBeGreaterThan(3);
    for (const [, z] of cars) expect(z < 87.6 || z > 92.4).toBe(true);
    for (const [, az, , bz] of each(p.stripes, STRIPE)) expect(Math.min(az, bz) > 90 || Math.max(az, bz) < 88.1).toBe(true);
  });

  it('leaves out what cannot be reached, and what lies under a bridge', () => {
    const s = yard(), t = s.tiles[0]!;
    t.runs[0].pts = [0, 2050, 12800, 2050];
    expect(park(s).stands.length).toBe(0);
    expect(park(yard(), null, [{ pts: [0, 64, 128, 64], r: 60 }]).stands.length).toBe(0);
  });
});

const PACK = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
describe.runIf(existsSync(`${PACK}index.json`))('parked vehicles in the town of the pack', () => {
  it('stand on yards and at kerbs, clear of each other, of the driven lanes and of the railway', () => {
    // (read in here: a suite that is left out has its body run all the same)
    const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f)));
    const index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as { sheets: string[]; tracks: { pts: number[] }[] }, roads = decodeRoads(read('roads.bin')), shut = strips(roads, index.tracks.map((t) => t.pts), CLOSED);
    let kerbs = 0, all = 0;
    for (const name of ['1_-1', '1_1', '-2_2', '-2_1', '2_1', '-3_0', '0_2']) {
      if (!index.sheets.includes(name)) continue;
      const sheet = decodeSheet(read(`${name}.bin`)), g = groundOf(sheet), p = park(sheet, roads, shut), cars = each(p.stands);
      all += cars.length;
      for (const [x, z, a] of cars) {
        const h = (f: number, r: number) => latticeAt(sheet.y, x - sheet.i * SHEET + Math.sin(a) * f + Math.cos(a) * r, z - sheet.j * SHEET + Math.cos(a) * f - Math.sin(a) * r), fl = h(1.3, 0.75), fr = h(1.3, -0.75), rl = h(-1.3, 0.75), rr = h(-1.3, -0.75);
        expect(Math.max(Math.abs(fl + fr - rl - rr) / 5.2, Math.abs(fl + rl - fr - rr) / 3), `the slope at ${x},${z}`).toBeLessThan(STEEP + 0.01);
        const kinds = new Set<number>();
        for (const f of [-2, -1, 0, 1, 2]) for (const s of [-0.7, 0, 0.7]) kinds.add(g[Math.floor((z - sheet.j * SHEET + Math.cos(a) * f - Math.sin(a) * s) * 2) * SHEET * 2 + Math.floor((x - sheet.i * SHEET + Math.sin(a) * f + Math.cos(a) * s) * 2)]);
        expect(kinds.size, `${x},${z}: ${[...kinds]}`).toBe(1);
        expect([KIND.tarred, KIND.road]).toContain([...kinds][0]);
        for (const c of CLOSED) if (kinds.has(KIND.road)) expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(c.r);
        if (!kinds.has(KIND.road)) continue;
        // at a kerb: whoever drives past has his lane beside it
        kerbs++;
        for (const s of roads.streets) {
          if (s.level || Math.abs(s.line[0] / 10 - x) > 400 || Math.abs(s.line[1] / 10 - z) > 400) continue;
          const c = courseOf(s), lanes = lanesOf(s);
          for (let i = 1; i < c.x.length; i++) {
            const dx = c.x[i] - c.x[i - 1], dz = c.z[i] - c.z[i - 1], L = Math.hypot(dx, dz), f = ((x - c.x[i - 1]) * dx + (z - c.z[i - 1]) * dz) / L;
            if (f < 0 || f > L) continue;
            const right = ((z - c.z[i - 1]) * dx - (x - c.x[i - 1]) * dz) / L;
            if (Math.abs(right) < 6) for (const [k, o] of [...lanes[0], ...lanes[1]].entries()) expect(Math.abs(right - o), `${x},${z} lane ${k}`).toBeGreaterThan(0.92 + 0.95 + 0.3);
          }
        }
      }
      for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(cars[i][0] - cars[j][0], cars[i][1] - cars[j][1]) < 6) expect(into(cars[i], cars[j])).toBeLessThan(0);
    }
    expect(all).toBeGreaterThan(150);
    expect(kerbs).toBeGreaterThan(3);
  }, 60000);

  // (those before the stations were put there by hand: citySquares.test.ts)
  it('are taxis too, at the kerbs of the quarters that live by night, and whoever drives there passes them', () => {
    const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f)));
    const index = JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as { sheets: string[] }, roads = decodeRoads(read('roads.bin')), marks = new Marks(), sheets = index.sheets.map((n) => {
      const sheet = decodeSheet(read(`${n}.bin`));
      marks.add(n, sheet);
      return sheet;
    }), hand = (q: ArrayLike<number>) => WAITING.some(([x, z]) => Math.hypot(x - q[0], z - q[1]) < 0.1), kerb = (of: typeof sheets) => of.flatMap((q) => each(park(q, roads, []).stands)).filter((q) => q[3] >= HOW.waits && q[3] < HOW.kerb && !hand(q));
    expect(kerb(sheets.filter((_, i) => i % 9 === 0))).toEqual([]);
    rank(roads, NIGHT);
    // (from 2 on: whoever has stopped for a moment, on the wider streets everywhere)
    const both = kerb(sheets), all = both.filter((q) => q[3] < 2), stops = both.filter((q) => q[3] >= 2), streets = roads.streets.filter((q: Ranked) => q.ranks), p: Spot = [0, 0, 0, 1];
    expect(new Set(streets.map((q) => roads.names[q.name]))).toContain('区役所通り');
    expect(all.length).toBeGreaterThan(30);
    expect(stops.length).toBeGreaterThan(100);
    const web = weave(roads, { closed: CLOSED, nights: NIGHT }), tracks = new Tracks(web, roads, marks), beside = (what: 'ranks' | 'drops' | 'strip', stands: typeof all, streets: Ranked[]) => {
      const lanes = web.runs.filter((r) => r.pieces.some((q) => (roads.streets[q.street] as Ranked)[what]));
      for (const [x, z, a] of stands) {
        const near = streets.filter((q) => q.line.some((v, i) => i % 2 === 0 && Math.abs(v / 10 - x) + Math.abs(q.line[i + 1] / 10 - z) < 150)).map((q) => {
          const c = courseOf(q);
          let least = 99, end = 0, side = 0;
          for (let m = 0; m <= c.length; m += 0.5) {
            along(c, m, p);
            const d = Math.hypot(p[0] - x, p[1] - z);
            if (d < least) (least = d), (end = Math.min(m, c.length - m)), (side = (x - p[0]) * Math.cos(a) - (z - p[1]) * Math.sin(a));
          }
          return { q, least, end, side };
        }).sort((q, r) => q.least - r.least)[0];
        // on the left as it looks, off the corners (a one-way street's line may lie anywhere between its kerbs: there, a hand off the kerb)
        if (what === 'strip') expect(Math.min(Math.abs(near.side - near.q.l / 10 + 1.15), Math.abs(near.side - near.q.r / 10 + 1.15)), `${x},${z}`).toBeLessThan(0.3);
        else expect(near.side, `${x},${z}`).toBeGreaterThan(2);
        expect(near.end, `${x},${z}`).toBeGreaterThan(8);
        let least = 99;
        for (const r of lanes) if (Math.abs(r.from[0] - x) < 300 && Math.abs(r.from[1] - z) < 300) for (let m = 0; m < r.length; m += 1) tracks.pose(r.first, m, 0, p), (least = Math.min(least, Math.hypot(p[0] - x, p[1] - z)));
        expect(least, `the lane beside the one at ${x},${z} (${what})`).toBeGreaterThan(0.85 + 0.85 + 0.2);
      }
    };
    beside('ranks', all, streets);
    const lined = roads.streets.filter((q: Ranked) => q.drops || q.strip), of = stops.map(([x, z]) => {
      let least = 99, street: Ranked | undefined;
      for (const q of lined) if (Math.abs(q.line[0] / 10 - x) < 400 && Math.abs(q.line[1] / 10 - z) < 400) {
        const c = courseOf(q);
        for (let m = 0; m <= c.length; m += 1) {
          along(c, m, p);
          const d = Math.hypot(p[0] - x, p[1] - z);
          if (d < least) (least = d), (street = q);
        }
      }
      return street!;
    });
    beside('drops', stops.filter((_, i) => of[i].drops), roads.streets.filter((q: Ranked) => q.drops));
    // … and beside the lanes of the big streets, where a strip is left at the kerb
    const strip = stops.filter((_, i) => of[i].strip);
    expect(strip.length).toBeGreaterThan(200);
    beside('strip', strip, roads.streets.filter((q: Ranked) => q.strip));
    for (let i = 0; i < both.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(both[i][0] - both[j][0], both[i][1] - both[j][1]) < 6) expect(into(both[i], both[j])).toBeLessThan(0);
  }, 90000);
});
