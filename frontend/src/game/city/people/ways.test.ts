import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { KIND, LEVEL, SHEET, TILE, decodeRoads, decodeSheet, type CityIndex, type Roads, type Sheet } from '../format';
import { CLOSED } from '../traffic/fleet';
import { STAND, park, strips } from '../traffic/parking';
import { courseOf, placeOn, weave, type Spot } from '../traffic/paths';
import { BODY, Ground, RIM, SIDE, Streets, heading, inClosed } from './ground';
import { Survey } from './testRules';
import { LINES, MIDDLE, WALKS, village } from './testVillage';
import { LINK, SORT, STEP, Ways } from './ways';

/** the least room to what stands there on every place of every strip, asked of the survey itself, and where */
function room(w: Ways, survey: Survey, every = 1) {
  const { ground: { x0, z0 } } = w, out: { d: number; what: string; x: number; z: number }[] = [];
  for (let g = 0; g < w.n; g += every) if (!w.gap(g)) for (const o of [w.a[g], w.lo[g], (w.a[g] + w.b[g]) / 2, w.hi[g], w.b[g]]) {
    const x = w.x[g] + w.nx[g] * o + x0, z = w.z[g] + w.nz[g] * o + z0;
    let d = survey.inside(x, z) ? -1 : 9, what = 'house';
    for (const t of survey.near(x, z)) {
      const dx = t.bx - t.ax, dz = t.bz - t.az, L = dx * dx + dz * dz, f = L ? Math.min(1, Math.max(0, ((x - t.ax) * dx + (z - t.az) * dz) / L)) : 0, m = Math.hypot(x - t.ax - dx * f, z - t.az - dz * f) - t.r;
      if (m < d) (d = m), (what = t.what);
    }
    out.push({ d, what, x, z });
  }
  return out.sort((a, b) => a.d - b.d);
}

describe('where people can walk in a small town', () => {
  const v = village(), streets = new Streets(v.roads), ground = new Ground(0, 0, v.sheet, streets), w = new Ways(ground, streets), survey = new Survey(v.sheet, v.roads);
  /** the samples of the strips beside line `k` of the grid (running south) between two places of it */
  const along = (k: number, from: number, to: number) => Array.from({ length: w.n }, (_, g) => g).filter((g) => {
    const x = w.x[g] + ground.x0, z = w.z[g] + ground.z0;
    return Math.abs(Math.abs(x - k * TILE) - LINES[k].half) < 0.3 && z > from && z < to;
  });

  it('knows what lies where and what drives there', () => {
    const at = (x: number, z: number) => [ground.kindAt(x - ground.x0, z - ground.z0), ground.inUse(x - ground.x0, z - ground.z0)];
    expect(at(256, 200)).toEqual([KIND.road, true]);
    expect(at(384, 200)).toEqual([KIND.road, true]);
    // (five metres between the houses: nobody drives through there)
    expect(at(128, 200)).toEqual([KIND.road, false]);
    expect(at(256 + 5 + 2, 200)).toEqual([KIND.pavement, false]);
    expect(at(200, 200)[0]).toBe(100);
    expect(ground.zebras.length).toBe(4);
    expect(ground.lights.length).toBe(8);
    expect(ground.stairs.length).toBe(1);
  });

  it('finds a strip along every kerb that is clear of what stands there', () => {
    const r = room(w, survey);
    expect(r.length).toBeGreaterThan(20000);
    expect(r[0].d, `${r[0].what} at ${r[0].x.toFixed(1)}, ${r[0].z.toFixed(1)}`).toBeGreaterThan(0.25);
    // on the pavements of the wide street, both sides, without a gap; people keep half a metre from the lamps at the kerb, and 0.9 m from the houses
    const wide = along(2, 20, 240);
    expect(wide.length).toBeGreaterThan(400);
    for (const g of wide) {
      expect(w.sort[g]).toBe(SORT.pavement);
      expect(w.hi[g] - w.lo[g]).toBeGreaterThan(1.4);
      const x = w.x[g] + w.nx[g] * w.hi[g] + ground.x0;
      expect(Math.abs(x - MIDDLE)).toBeLessThan(LINES[2].half + LINES[2].pave + 1 - 0.85);
    }
    // evenly: nobody is led to and fro
    for (const g of wide) if (w.next[g] >= 0 && !w.gap(w.next[g])) for (const e of [w.lo, w.hi]) expect(Math.abs(e[g] - e[w.next[g]])).toBeLessThan(0.6 * STEP);
  });

  it('leads along the edge of a street without pavement, and up to the middle where nobody drives', () => {
    const edge = along(3, 20, 100), lane = along(1, 20, 100);
    expect([edge.length, lane.length].every((n) => n > 150)).toBe(true);
    for (const g of edge) {
      expect(w.sort[g]).toBe(SORT.edge);
      // (metres onto the carriageway are less than 0)
      expect(w.a[g]).toBeGreaterThan(-1.2);
      expect(w.b[g]).toBeLessThan(0.6);
    }
    for (const g of lane) {
      expect(w.sort[g]).toBe(SORT.lane);
      expect(w.lo[g]).toBeLessThan(-1);
      expect(w.a[g]).toBeGreaterThan(-LINES[1].half - 0.3);
    }
  });

  it('leads over the carriageways only where one may cross', () => {
    const zebras = w.links.filter((l) => l.kind === LINK.zebra), place = (g: number) => [w.x[g] + ground.x0 - MIDDLE, w.z[g] + ground.z0 - MIDDLE];
    // the four of the crossing with the lights, each with the phase of the street beside it
    expect(zebras.map((l) => l.signal).sort()).toEqual([2, 2, 3, 3]);
    for (const l of zebras) {
      const [ax, az] = place(l.g), [bx, bz] = place(l.h), across = l.signal & 1 ? az * bz : ax * bx, beside = l.signal & 1 ? [ax, bx] : [az, bz];
      expect(across).toBeLessThan(0);
      for (const q of beside) expect(Math.abs(Math.abs(q) - WALKS)).toBeLessThan(2);
      expect(Math.min(l.da, l.db)).toBeGreaterThan(2);
    }
    // every other way over: the length of a small street at most, and never over the wide ones
    for (const l of w.links) if (l.kind !== LINK.zebra) for (let f = 0; f <= 1; f += 0.05) {
      const x = l.ax + (l.bx - l.ax) * f + ground.x0, z = l.az + (l.bz - l.az) * f + ground.z0;
      for (const q of [x, z]) expect(Math.abs(q - MIDDLE), `a link of kind ${l.kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(LINES[2].half - 1);
      if (l.kind === LINK.over) expect(ground.inUse(x - ground.x0, z - ground.z0)).toBe(false);
    }
  });
});

const PACK = new URL('../../../../public/city/shinjuku/', import.meta.url).pathname;
describe.runIf(existsSync(`${PACK}index.json`))('where people can walk in the town of the pack', () => {
  // (read when it is needed: a suite that is left out has its body run all the same)
  const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(PACK + f))), sheets = new Map<string, Sheet | null>();
  let made: { index: CityIndex; roads: Roads; streets: Streets } | null = null;
  const pack = () => {
    if (!made) {
      const roads = decodeRoads(read('roads.bin'));
      made = { index: JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')) as CityIndex, roads, streets: new Streets(roads) };
    }
    return made;
  };
  const sheet = (i: number, j: number) => {
    const n = `${i}_${j}`;
    if (!sheets.has(n)) sheets.set(n, pack().index.sheets.includes(n) ? decodeSheet(read(`${n}.bin`)) : null);
    return sheets.get(n)!;
  };

  it('counts every carriageway the traffic uses as used', () => {
    // (a mistake there would lead people along a street in the middle of it)
    const { roads, streets } = pack(), web = weave(roads, { closed: CLOSED }), grounds = [[-2, 1], [1, 0]].map(([i, j]) => new Ground(i, j, sheet, streets));
    let asked = 0;
    const wrong: string[] = [], ask = (x: number, z: number, what: string) => {
      for (const g of grounds) {
        const u = x - g.x0, v = z - g.z0;
        if (u < 2 || v < 2 || u > SIDE - 2 || v > SIDE - 2 || g.kindAt(u, v) !== KIND.road) continue;
        asked++;
        if (!g.inUse(u, v)) wrong.push(`${what} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    };
    for (const r of web.runs) for (const p of r.pieces) {
      const s = roads.streets[p.street];
      if (s.level !== LEVEL.ground) continue;
      const c = courseOf(s), at: Spot = [0, 0, 0, 1];
      for (let m = 1; m < p.length; m += 3) {
        placeOn(c, p, m, at);
        // (the middle of each lane; half a vehicle to either side of it)
        const f = (p.at + m) / r.length;
        r.o0.forEach((o, k) => {
          for (const e of [-0.8, 0, 0.8]) {
            const q = o + ((r.o1[k] ?? o) - o) * f + e;
            ask(at[0] - at[3] * q, at[1] + at[2] * q, `a lane of street ${p.street}`);
          }
        });
      }
    }
    for (let e = web.lanes; e < web.n; e++) if (roads.streets[web.runs[web.runOf[web.from[e - web.lanes]]]?.pieces[0].street]?.level === LEVEL.ground) for (let k = web.way.at[e - web.lanes]; k < web.way.at[e - web.lanes + 1]; k++) ask(web.way.x[k], web.way.z[k], 'a way over a junction');
    expect(asked).toBeGreaterThan(5000);
    expect(wrong.slice(0, 5)).toEqual([]);
  }, 60000);

  it('finds the vehicles at the kerbs where they are parked', () => {
    const { roads, index, streets } = pack(), shut = strips(roads, index.tracks.map((t) => t.pts), CLOSED), survey = new Survey(sheet, roads);
    let cars = 0;
    for (const [i, j] of [[-3, 1], [1, -2], [0, 0]]) {
      const his = park(sheet(i, j)!, roads, shut).stands, g = new Ground(i, j, sheet, streets), mine: number[][] = [];
      // (four sides each)
      for (let k = 0; k < g.type.length; k++) if (g.type[k] === BODY.car) mine.push([(g.body[5 * k] + g.body[5 * k + 10]) / 2 + g.x0, (g.body[5 * k + 1] + g.body[5 * k + 11]) / 2 + g.z0]), (k += 3);
      for (let k = 0; k < his.length; k += STAND) if (survey.kind(his[k], his[k + 1]) === KIND.road) {
        cars++;
        // (two corners of it across from each other: its middle lies between them)
        expect(mine.some((q) => Math.hypot(q[0] - his[k], q[1] - his[k + 1]) < 0.3), `the car at ${his[k].toFixed(1)}, ${his[k + 1].toFixed(1)}`).toBe(true);
      }
    }
    expect(cars).toBeGreaterThan(2);
  }, 60000);

  it('leaves no pavement for the carriageway beside it', () => {
    const { streets } = pack(), survey = new Survey(sheet, pack().roads);
    let all = 0, wrong = 0;
    const where: string[] = [];
    for (const [i, j] of [[-2, 1], [-2, 0], [1, 0]]) {
      const g = new Ground(i, j, sheet, streets), w = new Ways(g, streets), m = RIM * TILE;
      for (let q = 0; q < w.n; q += 2) {
        const x = w.x[q], z = w.z[q], o = (w.lo[q] + w.hi[q]) / 2, at = (d: number): [number, number] => [x + w.nx[q] * d + g.x0, z + w.nz[q] * d + g.z0];
        if (w.gap(q) || x < m || z < m || x >= m + SHEET || z >= m + SHEET || inClosed(x + g.x0, z + g.z0)) continue;
        all++;
        if (g.kindAt(x + w.nx[q] * o, z + w.nz[q] * o) !== KIND.road) continue;
        // (a pavement of 1.2 m from its edge on, with nothing on it that closes it, and no house over it)
        let e = o;
        while (e < o + 3 && survey.kind(...at(e)) === KIND.road) e += 0.1;
        const free = Array.from({ length: 13 }, (_, k) => at(e + 0.05 + 0.1 * k)).every((p) => survey.kind(...p) === KIND.pavement && !survey.inside(...p)), clear = [0.3, 0.45, 0.6, 0.75, 0.9].some((d) => survey.near(...at(e + d)).every((t) => {
          const [X, Z] = at(e + d), dx = t.bx - t.ax, dz = t.bz - t.az, L = dx * dx + dz * dz, f = L ? Math.min(1, Math.max(0, ((X - t.ax) * dx + (Z - t.az) * dz) / L)) : 0;
          return Math.hypot(X - t.ax - dx * f, Z - t.az - dz * f) - t.r > (t.what === 'post' ? 0.7 : 0.45);
        }));
        if (e < o + 3 && free && clear) wrong++, where.push(at(o).map((v) => v.toFixed(1)).join(', '));
      }
    }
    expect(all).toBeGreaterThan(15000);
    expect(wrong / all, where.slice(0, 6).join('; ')).toBeLessThan(0.001);
  }, 60000);

  it('leads nobody through the columns of the bridges', () => {
    // (by the tracks north of the guard bridge, under the viaduct by 百人町, and where the walls of 青梅街道ガード stand in place of seven of them)
    const { roads, streets } = pack(), survey = new Survey(sheet, roads);
    let by = 0;
    const through: string[] = [], beside: boolean[] = [];
    for (const [i, j] of [[-2, -1], [-3, -1], [-2, 1]]) {
      const g = new Ground(i, j, sheet, streets), w = new Ways(g, streets);
      if (j === -1) for (let q = 0; q < w.n; q++) if (Math.abs(w.x[q] + g.x0 + 868) < 16 && Math.abs(w.z[q] + g.z0 + 157.5) < 2) beside.push(w.gap(q));
      for (const q of room(w, survey)) if (q.what === 'column' && q.d < 1.5) by++, q.d < 0.15 && through.push(`${q.d.toFixed(2)} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
    }
    expect(by).toBeGreaterThan(30);
    expect(through.slice(0, 6)).toEqual([]);
    // (between four of them and the railing there is 0.7 m: enough for one at a time, past footings with their corners cut off)
    expect(beside.length).toBeGreaterThan(20);
    expect(beside).not.toContain(true);
  }, 60000);

  it('keeps the strips clear of what stands in the streets, and even', () => {
    const { roads, streets } = pack(), survey = new Survey(sheet, roads);
    for (const [i, j] of [[-2, 1], [1, 0]]) {
      const g = new Ground(i, j, sheet, streets), w = new Ways(g, streets), r = room(w, survey, 5), m = RIM * TILE;
      // (at the window's rim houses from beyond it are missing: only this sheet's own ground)
      const own = r.filter((q) => q.x > g.x0 + m && q.z > g.z0 + m && q.x < g.x0 + m + SHEET && q.z < g.z0 + m + SHEET), near = own.filter((q) => q.d < 0.24);
      expect(own.length).toBeGreaterThan(5000);
      expect(near.length / own.length, near.slice(0, 4).map((q) => `${q.what} ${q.d.toFixed(2)} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`).join('; ')).toBeLessThan(0.002);
      // (where the ground widens, at corners and forecourts, the strip does; nowhere else)
      let steps = 0, jumps = 0;
      for (let q = 0; q < w.n; q++) if (!w.gap(q) && w.next[q] >= 0 && !w.gap(w.next[q])) steps++, (jumps += Math.abs(w.lo[q] - w.lo[w.next[q]]) > 0.6 || Math.abs(w.hi[q] - w.hi[w.next[q]]) > 0.6 ? 1 : 0);
      expect(jumps / steps).toBeLessThan(0.05);
    }
  }, 60000);
});

describe('the directions of what stands there', () => {
  it('have the same sines everywhere, and right ones', () => {
    for (let a = 0; a < 256; a++) {
      const [s, c] = heading(a);
      expect(Math.abs(s - Math.sin((a * Math.PI) / 128)) + Math.abs(c - Math.cos((a * Math.PI) / 128))).toBeLessThan(1e-7);
    }
  });
});
