import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { eastLink, raiseEastLinks } from '../city/eastLinkPlan';
import { decodeRoads, decodeSheet, PER, SHEET, TILE } from '../city/format';
import { Heights } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids, type Buffers } from '../city/mesh';
import { Ground, Streets, BUILT } from '../city/people/ground';
import { asked } from '../city/shops';
import { withStations } from '../city/stations';
import { crownWall } from '../city/treeCanopy';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));
const examples = [
  { name: 'musashino', j: 1, k: 15, n: 13, x: -638.9, z: 980.35, foot: 49.78, roof: 53.544, top: 54, shops: 2 },
  { name: 'annex', j: 1, k: 7, n: 28, x: -595.7, z: 718.13, foot: 43.2, roof: 48, top: 48, shops: 0 },
  { name: 'south', j: 2, k: 3, n: 15, x: -543.6, z: 1025.8, foot: 56.4, roof: 60.046, top: 60.5, shops: 2 },
];

// Cull the backs as the game does. A missing or reversed roof cannot
// pass simply by presenting its soffit to the downward ray.
function firstHit(m: Buffers, x: number, y: number, z: number, dy: number) {
  const ray = new Ray(new Vector3(x, y, z), new Vector3(0, dy, 0));
  const p = m.attributes.position.array;
  const v = (i: number) => new Vector3().fromArray(p, m.index[i] * 3);
  let best = Infinity;
  for (let i = 0; i < m.index.length; i += 3) {
    const hit = ray.intersectTriangle(v(i), v(i + 1), v(i + 2), true, new Vector3());
    if (hit) best = Math.min(best, ray.origin.distanceTo(hit));
  }
  return y + dy * best;
}

describe.runIf(existsSync(pack + '/index.json')).each(examples)('the span at $name', ({ j, k, n, name, x, z, foot, roof, top, shops }) => {
  const file = () => decodeSheet(read('-2_' + j));
  const raw = () => file().tiles[k]!.buildings[n];
  const a = -2 * SHEET + k % PER * TILE, b = j * SHEET + Math.floor(k / PER) * TILE;

  it('opens only a complete match, keeping the crown boundary across a worker transfer', () => {
    const s = file(), lot = s.tiles[k]!.buildings[n];
    raiseEastLinks({ ...s, i: -3 });
    raiseEastLinks({ ...s, tiles: [] });
    expect(lot).toEqual(raw());
    lot.ring[0]++;
    raiseEastLinks(s);
    expect(lot.build).toBe(raw().build);
    lot.ring[0]--;
    raiseEastLinks(s);
    const copy = structuredClone(lot);
    raiseEastLinks(s);
    expect(lot).toEqual(copy);
    expect(eastLink(copy)).toBe(name);
    expect(crownWall(copy)).toEqual(raw().ring);
    expect(withStations(file()).tiles[k]!.buildings[n]).toEqual(copy);
  });

  it.each([true, false])('draws a closed roof and underside at the same levels (near %s)', near => {
    const s = withStations(file()), lot = s.tiles[k]!.buildings[n];
    const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [],
      stops: [], names: new Map(), corner: [a, b] };
    const h = new Heights(s, k % PER, Math.floor(k / PER));
    addBuilding(out, lot, h, .63, near ? { kind: () => 1, y: () => lot.base / 10 } : null);
    expect(out.stops).toEqual([]);
    expect(out.walls.count + out.low.count + out.glows.length).toBe(0);
    const m = out.solids.buffers();
    const p = m.attributes.position.array;
    const heights = Array.from(p).filter((_, i) => i % 3 === 1);
    expect(Math.min(...heights)).toBeGreaterThan(foot - (name === 'annex' ? .225 : .05));
    expect(Math.max(...heights)).toBeCloseTo(top + (name === 'annex' ? near ? .16 : .12 : 0), 4);
    expect(firstHit(m, x - a, top + 5, z - b, -1)).toBeCloseTo(roof, 4);
    expect(firstHit(m, x - a, lot.base / 10, z - b, 1)).toBeCloseTo(foot, 4);
    expect(m.index.length / 3).toBeLessThan(near ? 480 : 72);
    // Shoot through the last centimetre before the wall of the next
    // building, including the step in the upper storey at the south.
    const west = name === 'musashino' ? 0 : name === 'annex' ? 3 : 1;
    for (const north of [true, false]) {
      const i = 2 * ((west + (north ? 1 : 3)) % 4), j = (i + 2) % 8;
      const dx = (lot.ring[j] - lot.ring[i]) / 100, dz = (lot.ring[j + 1] - lot.ring[i + 1]) / 100;
      const L = Math.hypot(dx, dz);
      // Offsets measured against the six neighbouring meshes at that height.
      const depth = (u: number) => {
        if (name === 'musashino') return north ? -.02 : .30;
        if (name === 'annex') return north ? .015 : u > .9 ? .30 : .007;
        return north ? .66 + .072 * u : .02;
      };
      for (const u of [.16, .5, .84, ...(name === 'annex' && !north ? [.999] : [])]) {
        const px = lot.ring[i] / 100 + u * dx + depth(u) * dz / L;
        const pz = lot.ring[i + 1] / 100 + u * dz - depth(u) * dx / L;
        expect(firstHit(m, px, foot - 1, pz, 1)).toBeLessThanOrEqual(foot + .001);
        expect(firstHit(m, px, top + 1, pz, -1)).toBeGreaterThanOrEqual(roof - .001);
      }
    }
  });

  it('keeps unrelated colliders and the names assigned to all other fronts', () => {
    const tile = (open: boolean) => {
      const s = withStations(file());
      if (!open) s.tiles[k]!.buildings[n] = raw();
      const list: unknown[][] = [], old = asked.by;
      asked.by = (...q) => list.push(q);
      try {
        const t = buildNear(s, k, () => .63)!;
        return { list, t };
      } finally { asked.by = old; }
    };
    const before = tile(false), after = tile(true);
    expect(before.list.length).toBeGreaterThan(shops);
    expect(after.list).toEqual(before.list);
    const { ring } = raw();
    // At the north end of the annex a generated drinks machine stood
    // against the (removed) wall. It, too, must be absent from the road.
    const machine = [44.67418, 68.828125, 44.95089, 67.86717, 32.593, 34.393];
    const keep = [];
    for (let i = 0; i < before.t.stops.length; i += 6) {
      const q = before.t.stops.subarray(i, i + 6);
      if (name === 'annex' && machine.every((v, k) => Math.abs(q[k] - v) < 1e-5)) continue;
      if (![0, 2, 4, 6].some(k => [0, 1, 2, 3].every(j => q[j] === Math.fround(ring[(k + j) % 8] / 100)))) keep.push(...q);
    }
    expect(keep.length).toBe(before.t.stops.length - (name === 'annex' ? 30 : 24));
    expect(Array.from(after.t.stops)).toEqual(keep);
    expect(after.t.posts).toEqual(before.t.posts);
    // One dry patch per span. The street and both pavements continue
    // in the rain immediately outside each of the two long edges.
    const covers = after.t.roofs;
    expect(covers.length).toBe(before.t.roofs.length + 9);
    const q = covers.slice(-9);
    expect(q[8]).toBe(foot);
    const dry = (u: number, v: number) => [0, 2, 4, 6].every(i => {
      const j = (i + 2) % 8;
      return (q[j] - q[i]) * (v - q[i + 1]) >= (q[j + 1] - q[i + 1]) * (u - q[i]);
    });
    expect(dry(x - a, z - b)).toBe(true);
    for (const i of [0, 4]) {
      const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], step = .1 / Math.hypot(dx, dz);
      for (const f of [.1, .5, .9]) {
        const u = q[i] + dx * f, v = q[i + 1] + dz * f;
        expect(dry(u - dz * step, v + dx * step)).toBe(true);
        expect(dry(u + dz * step, v - dx * step)).toBe(false);
      }
    }
    expect(after.t.solid).toBe(before.t.solid);
    expect(after.t.points).toBe(before.t.points);
    expect(Buffer.from(after.t.kinds).equals(Buffer.from(before.t.kinds))).toBe(true);
  });

  it('lets the walking map see the original street below', () => {
    const streets = new Streets(decodeRoads(read('roads')));
    const probe = (open: boolean) => {
      const s = withStations(file());
      if (!open) s.tiles[k]!.buildings[n] = raw();
      const g = new Ground(-2, j, (u, v) => u === -2 && v === j ? s : null, streets);
      return [g.houses.includes(s.tiles[k]!.buildings[n]), g.kindAt(x - g.x0, z - g.z0) === BUILT];
    };
    expect(probe(false)).toEqual([true, true]);
    expect(probe(true)).toEqual([false, false]);
  });
});
