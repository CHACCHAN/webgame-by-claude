import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { Joints, type Joint } from '../../../tools/city/cliffs';
import { cuts, lay, type Span } from '../../../tools/city/spans';
import { untangle } from '../../../tools/city/untangle';
import { CityPhysics } from '../city/CityPhysics';
import type { CityStream, Near } from '../city/CityStream';
import { RAISE, buildNear, latticeAt, type NearTile } from '../city/build';
import { FloorRelief, floorAt, isDeck } from '../city/floors';
import { FLOOR, KIND, NONE, PER, POINTS, SHEET, SIDE_POINTS, TILE, decodeSheet, emptyTile, type Border, type Floor, type Sheet } from '../city/format';
import { groundMesh, tileOf, triangulate } from '../city/ground';
import { SHINJUKU } from '../city/shinjuku';
import { Track } from '../track/Track';
import { RAPIER, initRapier } from '../vehicle/PhysicsWorld';

const flat = { p: () => 0, at: () => 0 };
const areaOf = (m: { x: Float64Array; z: Float64Array; tri: Uint32Array | Int32Array | number[]; kind: Uint8Array }, kind: number) => {
  let a = 0;
  for (let t = 0; t < m.kind.length; t++) if (m.kind[t] === kind) {
    const [p, q, r] = [m.tri[3 * t], m.tri[3 * t + 1], m.tri[3 * t + 2]];
    a += Math.abs((m.x[q] - m.x[p]) * (m.z[r] - m.z[p]) - (m.z[q] - m.z[p]) * (m.x[r] - m.x[p])) / 2e4;
  }
  return a;
};

describe('borders that run into each other (tools/city/untangle.ts)', () => {
  it('meet in a point of their own where they crossed by a hair', () => {
    // a strip of road; its upper side runs a centimetre past the line across its end
    const borders: Border[] = [
      { left: KIND.air, right: KIND.road, closed: false, pts: [0, 5000, 6001, 5003, 6000, 5002, 6000, 6000] },
      { left: KIND.road, right: KIND.air, closed: false, pts: [0, 6000, 6000, 6000] },
    ];
    const u = untangle(borders), after = triangulate({ mid: KIND.air, borders: u.borders }, flat as never);
    expect(u.cut).toBeGreaterThan(0);
    expect(after.lost).toBe(0);
    expect(Math.abs(areaOf(after, KIND.road) - 599.1)).toBeLessThan(0.3);
    expect(Math.abs(areaOf(after, KIND.air) + areaOf(after, KIND.road) - TILE * TILE)).toBeLessThan(0.01);
  });
  it('leave one border with the outer kinds where they lie on one another, and keep the heights they carry', () => {
    const u = untangle([
      { left: KIND.air, right: KIND.void, closed: false, pts: [1000, 1000, 9000, 1000] },
      { left: KIND.void, right: KIND.road, closed: false, pts: [2000, 1000, 5000, 1000], y: [100, 120, 400, 420] },
    ]).borders.filter((b) => b.pts[1] === 1000);
    const at = (x: number) => u.find((b) => Math.min(b.pts[0], b.pts.at(-2)!) <= x && Math.max(b.pts[0], b.pts.at(-2)!) >= x)!;
    expect([at(1500).left, at(1500).right]).toEqual([KIND.air, KIND.void]);
    expect([at(3000).left, at(3000).right]).toEqual([KIND.air, KIND.road]);
    // (the void between them is gone, and its heights with it: what is left is the road's)
    expect(at(3000).y).toEqual([120, 120, 420, 420]);
  });
  it('are the same afterwards where they never met', () => {
    const b: Border[] = [{ left: 0, right: 1, closed: true, pts: [100, 100, 900, 100, 900, 900, 100, 900] }, { left: 1, right: 3, closed: false, pts: [0, 2000, 6400, 2400, 12800, 2000] }];
    expect(untangle(b).borders).toBe(b);
  });
});

describe('the lines bridges end at (tools/city/spans.ts)', () => {
  it('are one straight line for the two halves of a skewed bridge', () => {
    const line = [0, 0, 0, 40], other = [12, -7, 12, 33], span = (edge: number, a: number, b: number): Span => ({ t: 0, edge, level: 1, a, b, y: Array(11).fill(1000), l: Array(11).fill(60), r: Array(11).fill(60) });
    const c = cuts([lay(span(0, 1, 2), line), lay(span(1, 3, 4), other)]);
    for (const end of [0, 1] as const) {
      const [p, q] = [c[0][end], c[1][end]];
      expect(p.dx * q.dx + p.dz * q.dz).toBeCloseTo(1, 6);
      expect((q.x - p.x) * p.dx + (q.z - p.z) * p.dz).toBeCloseTo(0, 3);
      // (it runs through both ends: as skewed as they lie)
      expect(Math.abs(p.dx / p.dz)).toBeCloseTo(7 / 12, 2);
    }
  });
});

describe('a line two floors share (tools/city/cliffs.ts)', () => {
  it('gives each place on it to the nearer of the two', () => {
    // two carriageways that begin on one line across them, 8.6 m apart and a hand apart in height
    const at = (span: number, u: number): Joint => ({ span, end: 0, x: 100 + 0.152 * u, z: 200 + 0.988 * u, dx: -0.988, dz: 0.152, l: 7.5, r: 7.5 }), joints = new Joints([at(1, 0), at(2, 8.6)]);
    for (const [u, span] of [[-3, 1], [1, 1], [3.5, 1], [5, 2], [9, 2]]) for (const off of [-0.004, 0, 0.004]) expect(joints.at(100 + 0.152 * u + off, 200 + 0.988 * u)?.j.span, `${u}`).toBe(span);
  });
});

describe('the ground beside a street that lies higher', () => {
  it('carries the wheels where its faces lie, not where the lattice bends up to the other street', async () => {
    await initRapier();
    // a street 10 m up, a skewed opening 2 m wide, and beyond it another street at 15 m, which half the lattice belongs to
    const y = new Int16Array(POINTS * POINTS), t = emptyTile(KIND.road), line = (z: number) => 50 + (30 * z) / 128;
    for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++) y[j * POINTS + i] = i * 2 > line(j * 2) ? 1500 : 1000;
    t.borders.push({ left: KIND.void, right: KIND.road, closed: false, pts: [5000, 0, 8000, 12800], y: [1000, 1000, 1000, 1000] }, { left: KIND.road, right: KIND.void, closed: false, pts: [5200, 0, 8200, 12800], y: [1500, 1500, 1500, 1500] });
    const s: Sheet = { i: 0, j: 0, y, tiles: Array.from({ length: 16 }, (_, k) => (k === 0 ? t : null)) }, p = world(s, 0, buildNear(s, 0, () => 0.3)!);
    let worst = 0;
    for (let z = 2; z < 126; z += 0.3) for (const d of [0.4, 0.8, 1.2, 1.6, 2, 2.5, 3, 4]) worst = Math.max(worst, Math.abs(p.surface(line(z) - d, z, 12)! - 10), Math.abs(p.surface(line(z) + 2 + d, z, 17)! - 15));
    expect(worst).toBeLessThan(0.02);
  });

  it('shows each side its own part of a step that turns over on the way, and nothing that stands over the ground', () => {
    // flat land, a road that climbs 3 m beside a yard that falls by as much: they meet in the middle of the tile
    const y = new Int16Array(POINTS * POINTS).fill(1000), t = emptyTile(KIND.tarred);
    t.borders.push({ left: KIND.road, right: KIND.tarred, closed: false, pts: [5000, 0, 5000, 12800], y: [1000, 1300, 1300, 1000] });
    const { tile, h } = tileOf({ i: 0, j: 0, y, tiles: [t] }, 0), { position: p, normal: n, index } = groundMesh(triangulate(tile!, h), h);
    let area = 0;
    for (let k = 0; k < index.length; k += 3) {
      const [a, b, c] = [3 * index[k], 3 * index[k + 1], 3 * index[k + 2]];
      if (n[a + 1]) continue;
      // (drawn from the side its normal looks to, and nowhere higher than the higher ground there)
      const uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy;
      expect(x * n[a]).toBeGreaterThanOrEqual(0);
      const mid = (p[a + 2] + p[b + 2] + p[c + 2]) / 3, high = (p[a + 1] + p[b + 1] + p[c + 1]) / 3;
      expect(high).toBeLessThan(10 + 3 * Math.max(mid / 128, 1 - mid / 128) + 0.001);
      area += Math.abs(x) / 2;
    }
    expect(area).toBeGreaterThan(191);
    expect(area).toBeLessThan(196);
  });
});

/** a tile of flat ground 10 m up with a bridge over it at 16 m, and an underpass: a cut at 4 m that goes on as a tunnel */
const town = (): Sheet => {
  const y = new Int16Array(POINTS * POINTS).fill(1000), t = emptyTile(KIND.tarred), at = (x0: number, x1: number, z0: number, z1: number, h: number) => {
    const v: number[] = [];
    for (let j = 0; j < SIDE_POINTS; j++) for (let i = 0; i < SIDE_POINTS; i++) v.push(i * 2 >= x0 - 2 && i * 2 <= x1 + 2 && j * 2 >= z0 - 2 && j * 2 <= z1 + 2 ? h : NONE);
    return Int16Array.from(v);
  };
  const floor = (f: number, id: number, borders: Border[], v: Int16Array): Floor => ({ t: f, id, mid: KIND.air, borders, lines: [], y: v });
  t.floors.push(floor(FLOOR.street, 1, [{ left: KIND.road, right: KIND.air, closed: false, pts: [4000, 0, 4000, 12800] }, { left: KIND.air, right: KIND.road, closed: false, pts: [5000, 0, 5000, 12800] }], at(40, 50, 0, 128, 1600)));
  t.floors.push(floor(FLOOR.open, 2, [{ left: KIND.road, right: KIND.air, closed: false, pts: [9000, 0, 9000, 6000] }, { left: KIND.road, right: KIND.void, closed: false, pts: [9000, 6000, 9800, 6000], y: [400, 400, 400, 400] }, { left: KIND.road, right: KIND.air, closed: false, pts: [9800, 6000, 9800, 0] }, { left: KIND.void, right: KIND.air, closed: false, pts: [9000, 6000, 9000, 6100, 9800, 6100, 9800, 6000] }], at(90, 98, 0, 62, 400)));
  t.floors.push(floor(FLOOR.tunnel, 3, [{ left: KIND.road, right: KIND.air, closed: false, pts: [9000, 6000, 9000, 12800] }, { left: KIND.void, right: KIND.road, closed: false, pts: [9000, 6000, 9800, 6000], y: [400, 400, 400, 400] }, { left: KIND.air, right: KIND.road, closed: false, pts: [9800, 6000, 9800, 12800] }, { left: KIND.air, right: KIND.void, closed: false, pts: [9000, 6000, 9000, 5900, 9800, 5900, 9800, 6000] }], at(90, 98, 58, 128, 400)));
  t.borders.push({ left: KIND.void, right: KIND.tarred, closed: false, pts: [9000, 0, 9000, 6300, 9800, 6300, 9800, 0], y: Array(8).fill(1000) });
  return { i: 0, j: 0, y, tiles: Array.from({ length: 16 }, (_, k) => (k === 0 ? t : null)) };
};
const world = (sheet: Sheet, k: number, data: NearTile) => {
  const x = (k % PER) * TILE, z = Math.floor(k / PER) * TILE, p = new CityPhysics(new Track(SHINJUKU), { land: () => sheet.y, heightAt: (a: number, b: number) => latticeAt(sheet.y, a, b) } as unknown as CityStream);
  p.add({ key: 't', x, z, sheet: 's', k, data } as unknown as Near);
  return p;
};
/** does a wall stand across the way from a to b at a height? */
const blocked = (stops: Float32Array, ax: number, az: number, bx: number, bz: number, y: number) => {
  for (let k = 0; k < stops.length; k += 6) {
    const [x0, z0, x1, z1, y0, y1] = stops.subarray(k, k + 6), D = (bx - ax) * (z1 - z0) - (bz - az) * (x1 - x0), u = ((x0 - ax) * (z1 - z0) - (z0 - az) * (x1 - x0)) / D, v = ((x0 - ax) * (bz - az) - (z0 - az) * (bx - ax)) / D;
    if (D && u >= 0 && u <= 1 && v >= 0 && v <= 1 && y > y0 && y < y1) return true;
  }
  return false;
};
/** edges that two faces run the same way: one of the two is turned round, and not drawn from outside */
const turned = (position: ArrayLike<number>, index: ArrayLike<number>) => {
  const id = new Map<string, number>(), runs = new Map<string, number>(), of = (i: number) => {
    const k = [0, 1, 2].map((c) => Math.round(position[3 * i + c] * 2000)).join();
    return id.get(k) ?? (id.set(k, id.size), id.size - 1);
  };
  for (let k = 0; k < index.length; k += 3) {
    const t = [of(index[k]), of(index[k + 1]), of(index[k + 2])];
    if (new Set(t).size === 3) for (let e = 0; e < 3; e++) runs.set(`${t[e]}>${t[(e + 1) % 3]}`, (runs.get(`${t[e]}>${t[(e + 1) % 3]}`) ?? 0) + 1);
  }
  return [...runs].filter(([k, n]) => n > 1 && !runs.has(k.split('>').reverse().join('>'))).length;
};

describe('floors over and under the ground', () => {
  let near: NearTile, p: CityPhysics;
  beforeAll(async () => {
    await initRapier();
    const s = town();
    (near = buildNear(s, 0, () => 0.3)!), (p = world(s, 0, near));
  });
  it('carry the wheels on, under and beside a bridge', () => {
    expect(p.surface(45, 64, 17)).toBeCloseTo(16, 2);
    expect(p.surface(45, 64, 12)).toBeCloseTo(10.1, 1);
    expect(p.surface(30, 64, 17)).toBeCloseTo(10.1, 1);
    const down = (y: number) => p.castGround(new RAPIER.Ray({ x: 45, y, z: 64 }, { x: 0, y: -1, z: 0 }), 1.5);
    expect(down(17)!.timeOfImpact).toBeCloseTo(1, 1);
    expect(down(11)!.timeOfImpact).toBeCloseTo(0.9, 1);
    expect(down(14)).toBeNull();
    // (who is a little in the ground stands on it, who is under it is not lifted out by its springs)
    expect(down(9.8)!.timeOfImpact).toBe(0);
    expect(down(9.4)).toBeNull();
  });
  it('have a parapet for who is on the bridge and none for who passes under it', () => {
    expect(blocked(near.stops, 45, 64, 30, 64, 16.5)).toBe(true);
    expect(blocked(near.stops, 45, 64, 60, 64, 16.5)).toBe(true);
    for (const y of [10.3, 11, 12.5]) expect(blocked(near.stops, 30, 64, 60, 64, y)).toBe(false);
  });
  it('run on from a cut into its tunnel, closed at the sides, with the ground over them', () => {
    for (let z = 2; z < 126; z += 0.5) expect(p.surface(94, z, 5.2), `${z}`).toBeCloseTo(4, 2);
    expect(p.heightAt(94, 30)).toBeNull();
    expect(p.surface(94, 100, 11)).toBeCloseTo(10.1, 1);
    for (const z of [30, 100]) expect(blocked(near.stops, 94, z, 80, z, 4.8) && blocked(near.stops, 94, z, 108, z, 4.8), `${z}`).toBe(true);
    for (let z = 2; z < 124; z += 4) expect(blocked(near.stops, 94, z, 94, z + 4, 4.8), `${z}`).toBe(false);
    // (who drives on the ground does not fall into the cut, and passes over the tunnel)
    expect(blocked(near.stops, 80, 30, 94, 30, 10.5)).toBe(true);
    expect(blocked(near.stops, 80, 100, 108, 100, 10.5)).toBe(false);
  });
  it('close the hairline where two of them meet level, from both sides', () => {
    // (the cut and its tunnel meet across the road at z = 60: upright faces right under it, one that looks back at who drives in, one at who drives out)
    const { position } = near.solids.attributes, v = position.array as Float32Array, ix = near.solids.index!, across = { in: 0, out: 0 };
    for (let k = 0; k < ix.length; k += 3) {
      const [a, b, c] = [ix[k], ix[k + 1], ix[k + 2]], on = [a, b, c].every((i) => Math.abs(v[3 * i + 2] - 60) < 0.01 && v[3 * i] > 89.9 && v[3 * i] < 98.1 && v[3 * i + 1] > 3.7 && v[3 * i + 1] < 4.001);
      if (!on) continue;
      const n = (v[3 * b] - v[3 * a]) * (v[3 * c + 1] - v[3 * a + 1]) - (v[3 * b + 1] - v[3 * a + 1]) * (v[3 * c] - v[3 * a]);
      across[n < 0 ? 'in' : 'out'] += Math.abs(n) / 2;
    }
    for (const w of [across.in, across.out]) expect(w).toBeCloseTo(8 * 0.25, 1);
  });
  it('leave 4.5 m over the road in the tunnel, and turn every face outward', () => {
    const { position } = near.solids.attributes, v = position.array as Float32Array;
    let low = Infinity;
    for (let k = 0; k < v.length; k += 3) if (v[k] > 90.3 && v[k] < 97.7 && v[k + 2] > 62 && v[k + 1] > 4.2) low = Math.min(low, v[k + 1]);
    expect(low).toBeGreaterThan(8.5);
    expect(turned(v, near.solids.index!)).toBe(0);
  });
});

const PACK = `${process.cwd()}/public/city/shinjuku`;
describe.skipIf(!existsSync(`${PACK}/index.json`))('the floors of the town\'s pack', () => {
  it('keep every border, and lie as high as the ground where they meet it', () => {
    // the southern station front, the upper streets of 西新宿, 飯田橋, 四谷見附, 曙橋
    for (const [x, z] of [[-740, 1190], [-1600, 1150], [3170, -280], [1853, 1588], [1238, 855], [-880, 1210], [-1470, 1060]]) {
      const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), s = decodeSheet(gunzipSync(readFileSync(`${PACK}/${i}_${j}.bin`))), k = Math.floor((z - j * SHEET) / TILE) * PER + Math.floor((x - i * SHEET) / TILE), { tile, h } = tileOf(s, k);
      expect(tile!.floors.length, `${x}, ${z}`).toBeGreaterThan(0);
      expect(triangulate(tile!, h).lost).toBe(0);
      for (const f of tile!.floors) expect(triangulate(f, new FloorRelief(f)).lost, `${x}, ${z}: ${f.id}`).toBe(0);
      const near = buildNear(s, k, () => 0.3)!, p = world(s, k, near), X = (k % PER) * TILE, Z = Math.floor(k / PER) * TILE;
      // along the lines: a step off the floor and a step on the ground
      let met = 0;
      for (const f of tile!.floors) if (isDeck(f.t)) for (const b of f.borders) if (b.y && (b.left === KIND.void) !== (b.right === KIND.void) && b.left !== KIND.air && b.right !== KIND.air) for (let q = 0; q + 3 < b.pts.length; q += 2) {
        const ax = b.pts[q] / 100, az = b.pts[q + 1] / 100, dx = b.pts[q + 2] / 100 - ax, dz = b.pts[q + 3] / 100 - az, l = Math.hypot(dx, dz), side = b.left === KIND.void ? 1 : -1;
        if (l < 1.5) continue;
        const mx = ax + dx / 2, mz = az + dz / 2, ox = (dz / l) * side, oz = (-dx / l) * side, cells = near.floors.find((c) => c.id === f.id)!, on = floorAt(cells, mx - ox * 0.3, mz - oz * 0.3), off = p.heightAt(X + mx + ox * 0.3, Z + mz + oz * 0.3);
        if (on === null || off === null || Math.abs(on - off) > 0.6) continue;
        // (where the kerb's line is not the same on both sides one of them is a kerb's height up)
        if ((RAISE[b.left === KIND.void ? b.right : b.left] ?? 0) !== (RAISE[p.kindAt(X + mx + ox * 0.3, Z + mz + oz * 0.3)] ?? 0)) continue;
        met++;
        expect(Math.abs(on - off), `${(i * SHEET + X + mx).toFixed(1)}, ${(j * SHEET + Z + mz).toFixed(1)}`).toBeLessThan(0.08);
      }
      void met;
    }
  }, 60000);
});
