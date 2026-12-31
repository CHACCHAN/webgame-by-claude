import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, type Building, type CityIndex, type Sheet } from '../city/format';
import { Heights } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import * as lots from '../city/nichomeLot';
import { decodeParks, withParks } from '../city/parks';
import { Places } from '../city/people/places';
import { Cast } from '../city/people/schedule';
import { Plane } from '../city/shops';
import { lifeOf } from '../city/towns';
import { LevelCrossings, levelCrossings } from '../city/traffic/crossings';
import { railways } from '../city/traffic/rails';
import { RELEASED } from '../release';

const index: CityIndex = JSON.parse(readFileSync('public/city/shinjuku/index.json', 'utf8'));
const population = index.towns.map((t) => lifeOf(t.name));

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const sh = decodeSheet(read('-1_2')), roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const c = sh.tiles[1]!.buildings[0], n = sh.tiles[1]!.buildings[2], o = sh.tiles[5]!.buildings[7];
const corner = (b: Building) => [-384, b === o ? 1152 : 1024] as const;
function model(b: Building, near: boolean, plain: boolean, match = true) {
  const heights = new Heights(sh, 1, b === o ? 1 : 0);
  const target: HouseOut = { corner: match ? corner(b) : [-383, corner(b)[1]],
    solids: new Solids(plain), low: new Solids(plain), walls: new Walls(), stops: [], glows: [], names: new Map() };
  addBuilding(target, b, heights, .3, near ? { kind: () => KIND.tiled, y: (x, z) => heights.at(x * 100, z * 100) / 100 } : null);
  return target;
}

function inspect(b: Building, side: number, near: boolean, run: (f: Plane, top: (u: number, d: number) => number,
  depth: (u: number, y: number) => number) => void) {
  const own = model(b, near, false);
  const m = new THREE.MeshBasicMaterial();
  const meshes = [own.solids, own.walls].map((part) => new THREE.Mesh(geometryOf(part.buffers(), new THREE.Vector3()), m));
  const [x, z, a, t] = [...b.ring, ...b.ring].slice(side * 2, side * 2 + 4).map((v) => v / 100);
  const f = new Plane(x, z, a, t, b.base / 10, Math.hypot(a - x, t - z));
  const from = (u: number, y: number, d: number) => new THREE.Vector3(...f.p(u, y, d));
  const hit = (origin: THREE.Vector3, direction: THREE.Vector3) =>
    new THREE.Raycaster(origin, direction).intersectObjects(meshes)[0]?.distance ?? Infinity;
  try {
    run(f, (u, d) => 40 - hit(from(u, 40, d), new THREE.Vector3(0, -1, 0)),
      (u, y) => 2 - hit(from(u, y, 2), new THREE.Vector3(-f.nx, 0, -f.nz)));
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    m.dispose();
  }
}

describe('新宿二丁目, two cafes and the office beyond them', () => {
  it('matches the three complete outlines only in their original tiles', () => {
    expect(sh.tiles[1]!.buildings.filter((b) => lots.nichome(corner(c), b))).toEqual([c, n]);
    expect(sh.tiles[5]!.buildings.filter((b) => lots.nichome(corner(o), b))).toEqual([o]);
    expect([c, n, o].map((b) => lots.nichome(corner(b), b))).toEqual(['chamfer', 'narrow', 'office']);
    for (const b of [c, n, o]) {
      expect(lots.nichome(undefined, b)).toBeUndefined();
      expect(lots.nichome(corner(b === o ? c : o), b)).toBeUndefined();
      for (const field of ['base', 'height', 'build', 'use', 'storeys', 'town'] as const) {
        expect(lots.nichome(corner(b), { ...b, [field]: b[field] + 1 })).toBeUndefined();
      }
      for (const i of b.ring.keys()) {
        const ring = [...b.ring];
        ring[i]++;
        expect(lots.nichome(corner(b), { ...b, ring })).toBeUndefined();
      }
    }
  });

  it('preserves all 17 survey edges and all shop name draws, and provides eight double doors', () => {
    for (const b of [c, n, o]) for (const near of [false, true]) for (const plain of [false, true]) {
      const own = model(b, near, plain), original = model(b, near, plain, false);
      expect(own.stops).toEqual(original.stops);
      expect(own.stops).toHaveLength(near ? b.ring.length * 3 : 0);
      expect(own.names).toEqual(original.names);
      const widths = own.walls.fronts.filter((w, i) => i % 12 === 11 && w > 0);
      expect(widths).toEqual(!near ? [] : b === o ? [1.92, 1.92, 1.91, 2.16, 1.54] : b === c ? [1.81, 1.84] : [1.64]);
      const buffers = own.solids.buffers();
      expect(buffers.index.length / 3).toBeLessThan(near ? 3650 : 540);
      expect(buffers.attributes.position.array.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps both road tiles, posts, street lamps and loose items identical', () => {
    const build = (i: number, finer: boolean) => buildNear(withParks(decodeSheet(read('-1_2')), parks), i, (t) => population[t] ?? .28,
      { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;
    for (const i of [1, 5]) for (const finer of [false, true]) {
      const next = build(i, finer), skip = vi.spyOn(lots, 'nichome').mockReturnValue(undefined);
      try {
        const old = build(i, finer);
        expect(next.solids.index.length).not.toEqual(old.solids.index.length);
        for (const field of ['stops', 'posts', 'feet', 'kinds', 'raise', 'lamps', 'things', 'loose'] as const) {
          const left = old[field]!, right = next[field]!;
          expect(Buffer.compare(Buffer.from(left.buffer, left.byteOffset, left.byteLength),
            Buffer.from(right.buffer, right.byteOffset, right.byteLength)), [i, finer, field, left.length, right.length].join(' ')).toBe(0);
        }
      } finally {
        skip.mockRestore();
      }
    }
  }, 15000);

  it('changes only the final approaches in both walking regions, preserving door order, rates and stopping points', () => {
    const sheets = new Map<string, Sheet | null>();
    const sheet = (i: number, j: number) => {
      const name = i + '_' + j;
      if (!sheets.has(name)) sheets.set(name, existsSync('public/city/shinjuku/' + name + '.bin') ? decodeSheet(read(name)) : null);
      return sheets.get(name)!;
    };
    const region = (j: number) => new Cast(roads, new Places(index, roads), sheet,
      RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null).region(-1, j)!;
    for (const j of [1, 2]) {
      const next = region(j), skip = vi.spyOn(lots, 'nichome').mockReturnValue(undefined);
      try {
        const old = region(j);
        expect(next.doors.filter((door) => door.threshold)).toHaveLength(j === 1 ? 5 : 8);
        expect(next.doors.map(({ threshold: _, ...door }) => door)).toStrictEqual(old.doors);
        expect(next.stands).toStrictEqual(old.stands);
      } finally {
        skip.mockRestore();
      }
    }
  }, 20000);

  it('provides the two cafes with their own window divisions, canopy heights and roof profile', () => {
    for (const near of [true, false]) {
      inspect(c, 1, near, (f, top, depth) => {
        expect(top(4.52, -.45)).toBeCloseTo(21.82, 3);
        expect(top(6.71, -3.48)).toBeCloseTo(13.9, 3);
        if (!near) return;
        expect(top(2.86, .36)).toBeGreaterThan(3.75);
        expect(depth(3.48, 1.33)).toBeCloseTo(-.118, 3);
        expect(depth(3.97, 1.33)).toBeCloseTo(-.145, 3);
        expect(depth(5.7, 1.33)).toBeCloseTo(-.117, 3);
        expect(depth(5.38, 20.24)).toBeCloseTo(-.322, 3);
        expect(depth(5.38, 21.66)).toBeCloseTo(-.352, 3);
        expect(depth(5.38, 16.75)).toBeCloseTo(-.327, 3);
        for (let i = 1; i < 6; i++) {
          const u = .96 + (f.L - 1.92) * i / 6;
          expect(depth(u, 12.15)).toBeCloseTo(-.063, 3);
          expect(depth(u + .17, 12.15)).toBeCloseTo(-.12, 3);
        }
      });
      inspect(n, 1, near, (f, top, depth) => {
        expect(top(1.71, -1.4)).toBeCloseTo(9.8, 3);
        if (!near) return;
        expect(top(1.78, .29)).toBeGreaterThan(3.08);
        for (let i = 1; i < 3; i++) expect(depth(.27 + (f.L - .44) * i / 3, 4.62)).toBeCloseTo(-.233, 3);
      });
    }
  });

  it('retains the six by seven window grid outside the pediment and the recessed entrance', () => {
    for (const near of [true, false]) inspect(o, 0, near, (_, top, depth) => {
      expect(top(12.38, -3.5)).toBeCloseTo(34.9, 3);
      expect(top(12.38, -.4)).toBeCloseTo(31.75, 3);
      expect(depth(9.83, 9.56)).toBeCloseTo(.22, 3);
      expect(depth(9.83, 10.07)).toBeCloseTo(0, 3);
      if (!near) return;
      expect(depth(11.4, 2.94)).toBeCloseTo(-.896, 3);
      expect(depth(3.25, 2.32)).toBeCloseTo(-2.7, 3);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
        if (!j && (i === 2 || i === 3)) continue;
        const u = 2.077 + 3.35 * i, y = 9.58 + 3.29 * j;
        expect(depth(u + .43, y)).toBeCloseTo(-.176, 3);
        expect(depth(u, y)).toBeCloseTo(-.12, 3);
        expect(depth(u - 1.13, y)).toBeCloseTo(0, 3);
      }
    });
    inspect(o, 7, true, (_, __, depth) => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) {
        const u = 10.19 + 3.51 * i, y = 9.58 + 3.29 * j;
        expect(depth(u, y)).toBeCloseTo(-.176, 3);
        expect(depth(u, y + .402)).toBeCloseTo(-.099, 3);
        expect(depth(u + .6, y + .682)).toBeCloseTo(-.176, 3);
      }
    });
  });
});
