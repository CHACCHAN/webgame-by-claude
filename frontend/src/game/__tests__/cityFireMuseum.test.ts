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
import * as lots from '../city/fireMuseumLot';
import { decodeParks, withParks } from '../city/parks';
import { Places } from '../city/people/places';
import { Cast } from '../city/people/schedule';
import { AT, PUT } from '../city/things/kinds';
import { Plane } from '../city/shops';
import { lifeOf } from '../city/towns';
import { LevelCrossings, levelCrossings } from '../city/traffic/crossings';
import { railways } from '../city/traffic/rails';
import { RELEASED } from '../release';

const index: CityIndex = JSON.parse(readFileSync('public/city/shinjuku/index.json', 'utf8'));
const population = index.towns.map((t) => lifeOf(t.name));

const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
const sh = decodeSheet(read('1_2')), roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const b = sh.tiles[11]!.buildings[21], corner = [896, 1280] as const;
const doors = [...Object.values(lots.FIRE_DOORS), lots.MUSEUM];
function model(near: boolean, plain: boolean, match = true) {
  const h = new Heights(sh, 3, 2);
  const target: HouseOut = { corner: match ? corner : [895, 1280],
    solids: new Solids(plain), low: new Solids(plain), walls: new Walls(), stops: [], glows: [], names: new Map() };
  addBuilding(target, b, h, population[b.town], near ? { kind: () => KIND.tiled, y: (x, z) => h.at(x * 100, z * 100) / 100 } : null);
  return target;
}
const side = (i: number) => {
  const j = (i * 2 + 2) % b.ring.length;
  const x = b.ring[2 * i] / 100, z = b.ring[2 * i + 1] / 100, a = b.ring[j] / 100, t = b.ring[j + 1] / 100;
  return new Plane(x, z, a, t, b.base / 10, Math.hypot(a - x, t - z));
};

describe('Yotsuya fire station, museum and rooftop exhibit', () => {
  it('fits one lot, rejecting changes even to the inner ledges and the sloped stair cover', () => {
    expect(sh.tiles[11]!.buildings.filter(t => lots.fireMuseum(corner, t))).toEqual([b]);
    expect(lots.fireMuseum(undefined, b)).toEqual(false);
    expect(lots.fireMuseum([896, 1152], b)).toEqual(false);
    for (const field of ['base', 'height', 'build', 'use', 'storeys', 'town'] as const) {
      expect(lots.fireMuseum(corner, { ...b, [field]: b[field] + 1 })).toBe(false);
    }
    for (const i of b.ring.keys()) {
      const ring = b.ring.slice();
      ring[i]++;
      expect(lots.fireMuseum(corner, { ...b, ring })).toBe(false);
    }
    for (const [index, roof] of b.roofs.entries()) for (const slot of ['ring', 'y'] as const) {
      for (const i of roof[slot].keys()) {
        const roofs = b.roofs.slice(), v = roof[slot].slice();
        v[i]++;
        roofs[index] = { ...roof, [slot]: v };
        expect(lots.fireMuseum(corner, { ...b, roofs })).toBe(false);
      }
    }
  });

  it('keeps the collision ring, front widths and shop slots through both changes of detail', () => {
    for (const near of [false, true]) for (const plain of [false, true]) {
      const next = model(near, plain), old = model(near, plain, false);
      expect(next.stops).toEqual(old.stops);
      expect(next.stops).toHaveLength(near ? 17 * 6 : 0);
      expect(next.names).toEqual(old.names);
      const widths = next.walls.fronts.filter((_, i) => i % 12 === 11);
      expect(widths.sort()).toEqual(near ? doors.map((d) => d.width).sort() : []);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      let triangles = 0, small = Infinity;
      for (const part of [next.walls, next.solids, next.low]) {
        const { attributes, index } = part.buffers(), p = attributes.position.array;
        triangles += index.length / 3;
        for (let i = 0; i < index.length; i += 3) {
          a.fromArray(p, index[i] * 3);
          b.fromArray(p, index[i + 1] * 3).sub(a);
          c.fromArray(p, index[i + 2] * 3).sub(a);
          small = Math.min(small, b.cross(c).lengthSq());
        }
      }
      expect(small).toBeGreaterThan(1e-13);
      expect(triangles).toBeLessThan(near ? 26000 : 1400);
    }
  });

  it('keeps the measured recesses open, roofs closed and daylight through the upper frame', () => {
    for (const near of [false, true]) for (const plain of [false, true]) {
      const next = model(near, plain), mat = new THREE.MeshBasicMaterial();
      const meshes = [next.solids, next.walls, next.low].filter(part => part.count)
        .map(part => new THREE.Mesh(geometryOf(part.buffers(), new THREE.Vector3()), mat));
      const at = (f: Plane, u: number, y: number, d: number) => new THREE.Vector3(...f.p(u, y, d));
      const depth = (a: THREE.Vector3, b: THREE.Vector3) =>
        new THREE.Raycaster(a, b.clone().sub(a).normalize()).intersectObjects(meshes)[0]?.distance ?? Infinity;
      try {
        for (const door of doors) {
          const f = side(door.wall);
          for (const offset of [-.33, .33]) {
            const u = door.u + offset, y = door.sill + 1.24;
            expect(depth(at(f, u, y, 1), at(f, u, y, -4)), String([door.wall, u])).toBeCloseTo(1 + door.depth, 3);
          }
        }
        const f = side(1), roof = (u: number, v: number, h = 60) => h -
          depth(at(f, u + 20.636, h, -v), at(f, u + 20.636, 0, -v));
        expect(roof(3.67, 1.23)).toBeCloseTo(41.6, 2);
        expect(roof(-9, 7.74)).toBeCloseTo(19.1, 2);
        expect(roof(19.84, 18.72)).toBeCloseTo(11, 2);
        expect(roof(-15.27, 2.4)).toBeCloseTo(22.47, 2);
        const through = depth(at(f, 21.76, 43.15, .78), at(f, 21.76, 43.15, -2));
        expect(through).toBeGreaterThan(3);
        expect(roof(6.7, 4.28)).toBeGreaterThan(46.55);
        // From the underside, the transverse beam must reach the two
        // rails at 46.28 m. The near drum has a closed overhanging lip.
        const underside = (u: number, v: number) => 45 +
          depth(at(f, u + 20.636, 45, -v), at(f, u + 20.636, 47, -v));
        expect(underside(1.03, 4.27)).toBeCloseTo(46.25, 3);
        if (near) expect(underside(7.14, 3.13)).toBeCloseTo(45.35, 3);
      } finally {
        for (const mesh of meshes) mesh.geometry.dispose();
        mat.dispose();
      }
    }
  });

  it('opens only the central shutter and keeps its pump on the level part of the slab', () => {
    const f = side(10), mid = (6.43 + 11.38) / 2;
    for (const near of [false, true]) for (const plain of [false, true]) {
      const build = model(near, plain);
      const mat = new THREE.MeshBasicMaterial();
      const mesh = new THREE.Mesh(geometryOf(build.solids.buffers(), new THREE.Vector3()), mat);
      const point = (u: number, h: number, v: number) => new THREE.Vector3(...f.p(mid + u, h, -v));
      const distance = (a: THREE.Vector3, b: THREE.Vector3) =>
        new THREE.Raycaster(a, b.clone().sub(a).normalize()).intersectObject(mesh)[0]?.distance ?? Infinity;
      try {
        const hit = (u: number, h: number) => distance(point(u, h, -1), point(u, h, 12)) - 1;
        // Raised shutter, full-depth return, front grille and glass.
        expect(hit(1.79, 2)).toBeCloseTo(9.62, 3);
        expect(hit(.393, 2.211)).toBeGreaterThan(2.78);
        expect(hit(.393, 2.211)).toBeLessThan(2.97);
        expect(hit(0, 1.351)).toBeGreaterThan(2.63);
        expect(hit(0, 1.351)).toBeLessThan(2.79);
        for (const u of [1.8, 12.82]) expect(hit(u - mid, 1.57)).toBeCloseTo(1.9, 3);
        for (const [v, h] of [[1.9, .332], [2.8, .4], [3.7, .468], [9.37, .468]]) {
          const y = 1 - distance(point(1.74, 1, v), point(1.74, -1, v));
          expect(y).toBeCloseTo(h, 3);
        }
        if (!near) continue;
        for (const d of [3.866, 7.338]) for (const side of [-1, 1]) {
          const spoke = point(1.72 * side, .862, d);
          expect(distance(spoke, point(0, .862, d))).toBeCloseTo(1.72 - 1.104, 3);
          const floor = point(1.063 * side, .468, d);
          expect(distance(floor.clone().setY(floor.y - .05), floor)).toBeLessThan(.057);
        }
        expect(hit(6.015 - mid, 4.631)).toBeCloseTo(-.117, 3);
      } finally {
        mesh.geometry.dispose();
        mat.dispose();
      }
    }
  });

  it('keeps the low parts inside the allowance in the drive test, including the return at the entrance', () => {
    const walls = b.walls.map((_, i) => side(i));
    function margin(x: number, z: number) {
      let inside = false, best = Infinity;
      for (const f of walls) {
        if ((f.az > z) !== (f.bz > z) && x < f.ax + (z - f.az) * (f.bx - f.ax) / (f.bz - f.az)) inside = !inside;
        const u = Math.min(f.L, Math.max(0, (x - f.bx) * f.rx + (z - f.bz) * f.rz));
        best = Math.min(best, Math.hypot(f.x(u) - x, f.z(u) - z));
      }
      return inside ? 0 : best;
    }
    for (const near of [false, true]) {
      const next = model(near, false);
      let peak = 0;
      for (const part of [next.solids, next.low, next.walls]) {
        const { attributes, index } = part.buffers(), v = attributes.position.array;
        for (let i = 0; i < index.length; i++) {
          const a = 3 * index[i], b = 3 * index[i + (i % 3 === 2 ? -2 : 1)];
          if (v[a + 1] > 39.27 && v[b + 1] > 39.27) continue;
          const dx = v[b] - v[a], dz = v[b + 2] - v[a + 2], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08));
          for (let j = 0; j <= n; j++) if (v[a + 1] + (v[b + 1] - v[a + 1]) * j / n <= 39.27) {
            peak = Math.max(peak, margin(v[a] + dx * j / n, v[a + 2] + dz * j / n));
          }
        }
      }
      expect(peak).toBeLessThanOrEqual(.12);
    }
  });

  it('keeps the streets and other lots intact and clears the public entrances', () => {
    const build = (finer: boolean) => buildNear(withParks(decodeSheet(read('1_2')), parks), 11, (t) => population[t] ?? .28,
      { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;
    function items(loose: Float32Array) {
      const records: string[] = [];
      for (let i = 0; i < loose.length; i += PUT) records.push(loose.slice(i, i + PUT).join(','));
      return records;
    }
    for (const finer of [false, true]) {
      const next = build(finer), skip = vi.spyOn(lots, 'fireMuseum').mockReturnValue(false);
      try {
        const old = build(finer);
        expect(next.solids.index.length).not.toEqual(old.solids.index.length);
        for (const field of ['stops', 'posts', 'feet', 'kinds', 'raise', 'lamps', 'things'] as const) {
          const a = old[field]!, b = next[field]!;
          expect(Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength),
            Buffer.from(b.buffer, b.byteOffset, b.byteLength)), field).toBe(0);
        }
        const before = items(old.loose!), after = items(next.loose!), kept = new Set(after);
        const missing = before.filter(a => !kept.has(a));
        expect(before.filter(a => kept.has(a))).toEqual(after);
        expect(missing.length).toBeGreaterThan(0);
        for (const item of missing) {
          const p = item.split(',').map(Number);
          const touches = [0, 1, 10, 11, 12, 13, 14, 15, 16].some(i => {
            const f = side(i), x = p[AT.x] - f.bx, z = p[AT.z] - f.bz;
            const u = x * f.rx + z * f.rz, d = x * f.nx + z * f.nz;
            return u >= -.08 && u <= f.L + .08 && d >= -.05 && d < 1.25;
          });
          expect(touches, item).toBe(true);
        }
      } finally {
        skip.mockRestore();
      }
    }
  }, 20000);

  it('changes only the final approaches in both walking regions, preserving door order, rates and stopping points', () => {
    const sheets = new Map<string, Sheet | null>();
    const sheet = (i: number, j: number) => {
      const name = i + '_' + j;
      if (!sheets.has(name)) sheets.set(name, existsSync('public/city/shinjuku/' + name + '.bin') ? decodeSheet(read(name)) : null);
      return sheets.get(name)!;
    };
    const region = (j: number) => new Cast(roads, new Places(index, roads), sheet,
      RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null).region(j, 2)!;
    for (const j of [1, 2]) {
      const next = region(j), skip = vi.spyOn(lots, 'fireMuseum').mockReturnValue(false);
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
        expect(added).toBe(j === 1 ? 6 : 5);
        expect(unchanged).toStrictEqual(old.doors);
        expect(next.stands).toStrictEqual(old.stands);
      } finally {
        skip.mockRestore();
      }
    }
  }, 20000);

});
