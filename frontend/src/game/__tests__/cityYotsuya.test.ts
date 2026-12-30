import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, type CityIndex, type Sheet } from '../city/format';
import { Heights } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import * as lots from '../city/yotsuyaLot';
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
const sh = decodeSheet(read('0_2')), roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const b = sh.tiles[11]!.buildings[16], corner = [384, 1280] as const;
const doors = Object.values(lots.YOTSUYA);
function model(near: boolean, plain: boolean, match = true) {
  const h = new Heights(sh, 3, 2);
  const target: HouseOut = { corner: match ? corner : [385, 1280],
    solids: new Solids(plain), low: new Solids(plain), walls: new Walls(), stops: [], glows: [], names: new Map() };
  addBuilding(target, b, h, population[b.town], near ? { kind: () => KIND.tiled, y: (x, z) => h.at(x * 100, z * 100) / 100 } : null);
  return target;
}
const side = (i: number) => {
  const j = (i * 2 + 2) % b.ring.length;
  const x = b.ring[2 * i] / 100, z = b.ring[2 * i + 1] / 100, a = b.ring[j] / 100, t = b.ring[j + 1] / 100;
  return new Plane(x, z, a, t, b.base / 10, Math.hypot(a - x, t - z));
};

describe('四谷区民センター and the eastern tunnel fork', () => {
  it('selects only the complete original footprint, heights and civic uses', () => {
    expect(sh.tiles[11]!.buildings.filter((v) => lots.yotsuya(corner, v))).toEqual([b]);
    expect(lots.yotsuya(undefined, b)).toBe(false);
    expect(lots.yotsuya([384, 1152], b)).toBe(false);
    for (const field of ['base', 'height', 'build', 'use', 'storeys', 'town'] as const) {
      expect(lots.yotsuya(corner, { ...b, [field]: b[field] + 1 })).toBe(false);
    }
    for (const i of b.ring.keys()) {
      const ring = [...b.ring];
      ring[i]++;
      expect(lots.yotsuya(corner, { ...b, ring })).toBe(false);
    }
  });

  it('keeps the twelve survey contacts and preserves the street seed and names', () => {
    for (const near of [false, true]) for (const plain of [false, true]) {
      const next = model(near, plain), old = model(near, plain, false);
      expect(next.stops).toEqual(old.stops);
      expect(next.stops).toHaveLength(near ? 72 : 0);
      expect(next.names).toEqual(old.names);
      const widths = next.walls.fronts.filter((w, i) => i % 12 === 11 && w > 0);
      expect(widths.sort()).toEqual(near ? doors.map((d) => d.width).sort() : []);
      let triangles = 0;
      for (const part of [next.solids, next.low, next.walls]) {
        if (!part.count) continue;
        const buffers = part.buffers();
        expect(buffers.attributes.position.array.every(Number.isFinite)).toBe(true);
        triangles += buffers.index.length / 3;
      }
      expect(triangles).toBeLessThan(near ? 9400 : 1024);
    }
  });

  it('keeps the low sills, planting and stairs inside the vehicle clearance used at the fork', () => {
    // Include both triangles of the shop and lamp quads. The highest
    // west entry is at +2.19 m. The road probe allows .12 m up to 4 m
    // above the pavement. Sample along the edges across concave corners.
    const walls = b.walls.map((_, i) => side(i)), top = b.base / 10 + 6.28;
    const clearance = (x: number, z: number) => {
      let inside = false, best = Infinity;
      for (const f of walls) {
        if ((f.az > z) !== (f.bz > z) && x < f.ax + (z - f.az) * (f.bx - f.ax) / (f.bz - f.az)) inside = !inside;
        const u = Math.min(f.L, Math.max(0, (x - f.bx) * f.rx + (z - f.bz) * f.rz));
        best = Math.min(best, (f.x(u) - x) ** 2 + (f.z(u) - z) ** 2);
      }
      return inside ? 0 : Math.sqrt(best);
    };
    for (const near of [false, true]) {
      const next = model(near, false);
      let peak = 0;
      for (const part of [next.solids, next.low, next.walls]) {
        if (!part.count) continue;
        const { attributes, index } = part.buffers(), v = attributes.position.array;
        for (let i = 0; i < index.length; i++) {
          const a = 3 * index[i], b = 3 * index[i + (i % 3 === 2 ? -2 : 1)];
          const y = v[a + 1];
          if (y > top && v[b + 1] > top) continue;
          const x = v[a], z = v[a + 2], dx = v[b] - x, dz = v[b + 2] - z;
          const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .12));
          for (let k = 0; k <= n; k++) {
            const t = k / n;
            if (y + (v[b + 1] - y) * t <= top) peak = Math.max(peak, clearance(x + dx * t, z + dz * t));
          }
        }
      }
      expect(peak).toBeLessThanOrEqual(.12);
    }
  });

  it('leaves the hall aperture open and places the eleven thresholds behind their surveyed edges', () => {
    for (const near of [false, true]) {
      const next = model(near, false), mat = new THREE.MeshBasicMaterial();
      const meshes = [next.solids, next.walls, next.low].filter((part) => part.count)
        .map((part) => new THREE.Mesh(geometryOf(part.buffers(), new THREE.Vector3()), mat));
      const at = (f: Plane, u: number, y: number, d: number) => new THREE.Vector3(...f.p(u, y, d));
      const depth = (a: THREE.Vector3, b: THREE.Vector3) =>
        new THREE.Raycaster(a, b.clone().sub(a).normalize()).intersectObjects(meshes)[0]?.distance ?? Infinity;
      try {
        for (const y of [35.2, 44.61, 28.22, 39.18, 51.7]) {
          const x = at(side(7), 20.3, y, 1), z = at(side(11), 54, y, 1);
          for (const q of [depth(x, z), depth(z, x)]) expect(q >= x.distanceTo(z), String(y)).toEqual(y === 35.2 || y === 44.61);
        }
        // Looking down the centre of the parking ramp reaches the
        // closed grille. Looking down its left edge meets the bend.
        const ramp = side(9), end = side(10);
        const along = (u: number) => depth(at(ramp, u, 1.94, 1), at(ramp, u, 1.94, -6));
        expect(along(8.54)).toBeCloseTo(near ? 5.24 : 5.28, 3);
        expect(along(7)).toBeGreaterThan(4);
        expect(along(7)).toBeLessThan(4.7);
        for (const [d, y] of [[-.306, .6105], [-2.48, .678], [-3.974, .627]]) {
          const drop = depth(at(ramp, 8.32, 2, d), at(ramp, 8.32, 0, d));
          expect(drop).toBeCloseTo(2 - y, 3);
        }
        // The tube under every landing is visible from the fork. The
        // lowest sits below the supporting beam of the ground floor.
        if (near) for (let i = 0; i < 24; i++) {
          const y = i ? 6.23 + i * (59.4 - 6.23) / 24 - .09 : 5.85;
          const d = depth(at(end, 2.74, y, 1), at(end, 2.74, y, -2));
          expect(d, String(i)).toBeCloseTo(i === 0 ? 1.89 : i % 2 ? 1.6 : 1.302, 3);
        }
        const west = side(1), top = at(west, 5.72, 64, -4);
        expect(depth(top, at(west, 5.72, 5, -4))).toBeCloseTo(64 - 59.4, 3);
        for (const d of doors) {
          const f = side(d.wall);
          for (const offset of [-.33, .33]) {
            const u = d.u + offset, y = d.sill + 1.24;
            expect(depth(at(f, u, y, 1), at(f, u, y, -4)), [d.wall, u].join(',')).toBeCloseTo(1 + d.depth, 3);
          }
        }
      } finally {
        for (const mesh of meshes) mesh.geometry.dispose();
        mat.dispose();
      }
    }
  });

  it('keeps the road tile, posts, street lamps and loose items identical', () => {
    const build = (i: number, finer: boolean) => buildNear(withParks(decodeSheet(read('0_2')), parks), i, (t) => population[t] ?? .28,
      { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;
    for (const i of [11]) for (const finer of [false, true]) {
      const next = build(i, finer), skip = vi.spyOn(lots, 'yotsuya').mockReturnValue(false);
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
      RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null).region(j, 2)!;
    for (const j of [0, 1]) {
      const next = region(j), skip = vi.spyOn(lots, 'yotsuya').mockReturnValue(false);
      try {
        const old = region(j);
        // The central region contains both the civic centre and the
        // museum. Ignore only the thresholds added by this building.
        let added = 0;
        const unchanged = next.doors.map((door, k) => {
          if (!door.threshold || old.doors[k]?.threshold) return door;
          const { threshold: _, ...entry } = door;
          added++;
          return entry;
        });
        expect(added).toBe(j === 0 ? 15 : 11);
        expect(unchanged).toStrictEqual(old.doors);
        expect(next.stands).toStrictEqual(old.stands);
      } finally {
        skip.mockRestore();
      }
    }
  }, 20000);

});
