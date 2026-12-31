import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { KIND, decodeSheet } from '../city/format';
import { Heights } from '../city/ground';
import { Walls, addBuilding, type HouseOut } from '../city/houses';
import { addSoutheast, southeastFaces } from '../city/southeast';
import { Solids, Wires } from '../city/mesh';
import { Relief } from '../city/relief/parts';
import { Closed } from '../city/people/closed';
import { GLOW, Plane } from '../city/shops';
import { HALL, SHOP } from '../city/signs';

const path = 'public/city/shinjuku/-1_2.bin';
const corner = [-512, 1024] as const;
function model(near = true, whole = false, original = false) {
  const tile = 0, building = 5;
  const sh = decodeSheet(gunzipSync(readFileSync(path)));
  const buildings = sh.tiles[tile]!.buildings, b = buildings[building], p = b.ring.map((v) => v / 100);
  const walls = new Walls(), solids = new Solids(), low = new Solids(), tall = new Solids();
  const o: HouseOut = {
    walls, solids, low, glows: [], stops: [], names: new Map(),
    // Keep the original tile's shop-name allocation active while
    // missing only the exact landmark key on the control model.
    corner: original ? [corner[0] + 1e-9, corner[1]] : corner,
    street: near ? { tall, low, wires: new Wires(), faces: walls, boards: { guides: [], plates: [] }, lamps: [], posts: [] } : undefined,
  };
  if (whole) {
    if (near) o.relief = new Relief();
    addBuilding(o, b, new Heights(sh, tile % 4, Math.floor(tile / 4)), .63,
      near ? { kind: () => KIND.pavement, y: () => b.base / 10 + .11 } : null);
  } else addSoutheast(o, p, b.base / 10, near);
  const planes = b.walls.map((_, i) => {
    const j = (2 * i + 2) % p.length;
    return new Plane(p[i * 2], p[i * 2 + 1], p[j], p[j + 1], b.base / 10,
      Math.hypot(p[i * 2] - p[j], p[i * 2 + 1] - p[j + 1]));
  });
  return { b, buildings, planes, o, walls, solids, low, tall };
}

type Cast = (eye: THREE.Vector3, dir: THREE.Vector3) => number;
function rays(streams: (Walls | Solids)[], test: (cast: Cast) => void) {
  const material = new THREE.MeshBasicMaterial();
  const meshes = streams.filter((s) => s.count).map((s) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material));
  try {
    test((eye, dir) => new THREE.Raycaster(eye, dir, .01, 16).intersectObjects(meshes)[0]?.distance ?? Infinity);
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  }
}

describe.skipIf(!existsSync(path))('追分 and the southeast facade of 新宿三丁目', () => {
  it('only matches all three surveyed street edges in their own tile', () => {
    const { b, buildings } = model();
    expect(buildings.flatMap((v, i) => southeastFaces(corner, v) ? [i] : [])).toEqual([5]);
    expect(southeastFaces(corner, b)).toEqual([1, 2, 3]);
    expect(southeastFaces(undefined, b)).toBeUndefined();
    expect(southeastFaces([-512, 896], b)).toBeUndefined();
    expect(southeastFaces(corner, { ...b, height: b.height + 1 })).toBeUndefined();
    for (let i = 2; i < 10; i++) {
      const ring = b.ring.slice();
      ring[i]++;
      expect(southeastFaces(corner, { ...b, ring })).toBeUndefined();
    }
  });

  it('keeps the original collision edges, shop name allocations and street lights', () => {
    const { o, planes } = model(true, true);
    const before = model(true, true, true).o;
    expect(o.stops.length).toBe(planes.length * 6);
    expect(o.stops).toEqual(before.stops);
    expect(o.names).toEqual(before.names);
    expect(o.street!.lamps).toEqual(before.street!.lamps);
    expect(o.street!.posts).toEqual(before.street!.posts);
  });

  it('reserves the two raised marker footprints but keeps the walkable inlay clear', () => {
    const sh = decodeSheet(gunzipSync(readFileSync(path)));
    for (const finer of [false, true]) {
      const data = buildNear(sh, 0, () => .63, { tops: null, key: [0, 1, 0], depths: false, finer })!;
      const t = { x: corner[0], z: corner[1], data };
      const blocked = new Closed(() => t, () => 36.77);
      expect(data.posts.length).toBe(4 * data.feet.length);
      expect(data.posts.slice(-8)).toEqual(Float32Array.of(50.424, 3.014, .078, .717, 50.125, 3.13, .063, 2.699));
      expect(data.feet.at(-2)).toBeCloseTo(36.778, 3);
      expect(data.feet.at(-1)).toBeCloseTo(36.780, 3);
      expect(blocked.at(t.x + 50.424, t.z + 3.014)).toBe(true);
      expect(blocked.at(t.x + 50.125, t.z + 3.13)).toBe(true);
      expect(blocked.at(t.x + 51, t.z + 3.326)).toBe(false);
    }
  });

  it('meets the adjoining folded screens and metal bands on the bisectors of both corners', () => {
    for (const near of [false, true]) {
      const { planes, solids } = model(near);
      rays([solids], (cast) => {
        for (const k of [1, 2]) {
          const a = planes[k], b = planes[k + 1];
          const norm = Math.hypot(a.nx + b.nx, a.nz + b.nz);
          const x = (a.nx + b.nx) / norm, z = (a.nz + b.nz) / norm;
          for (const [height, d] of [[5.38, .32], [15.96, .32], [24.8, .22], [32.913, .22]]) {
            for (const q of [-.003, .003]) {
              const eye = new THREE.Vector3(a.bx + x - z * q, a.zero + height, a.bz + z + x * q);
              const gap = cast(eye, new THREE.Vector3(-x, 0, -z));
              expect((1 - gap) * norm / 2).toBeCloseTo(d, 2);
            }
          }
        }
      });
    }
  });

  it('exposes the two recessed openings and steps the glass behind each ground floor door', () => {
    const { planes, solids, walls, tall } = model(true, true);
    rays([solids, walls, tall], (cast) => {
      const depth = (i: number, u: number, y: number) => {
        const f = planes[i];
        return 2 - cast(new THREE.Vector3(...f.p(u, y, 2)), new THREE.Vector3(-f.nx, 0, -f.nz));
      };
      for (const [i, x] of [[1, 6.32], [2, 12.91], [3, 9.93]]) {
        expect(depth(i, x - .412, 1.527)).toBeCloseTo(-.18, 3);
        expect(depth(i, x - .137, 1.527)).toBeCloseTo(-.066, 3);
        expect(depth(i, x + .153, 3.311)).toBeGreaterThan(.83);
      }
      expect(depth(2, 1.368, 11.311)).toBeCloseTo(.32, 3);
      expect(depth(2, 2.611, 11.311)).toBeCloseTo(.167, 3);
      expect(depth(2, 5.131, 14.996)).toBeCloseTo(.32, 3);
      expect(depth(2, 6.28, 22.71)).toBeCloseTo(.138, 3);
      expect(depth(2, 4.98, 22.71)).toBeGreaterThan(.2);
      expect(depth(2, 11.76, 6.95)).toBeCloseTo(.358, 3);
    });
  });

  it('registers three openings and lights the nearby glass only', () => {
    const { walls, o } = model();
    const n = walls.fronts.length / 12;
    expect(o.glows.length).toBe(n * GLOW);
    const rooms: number[] = [];
    for (let i = 0; i < n; i++) {
      expect(o.glows[i * GLOW + 14]).toBe(0);
      if (walls.fronts[12 * i + 11]) rooms.push(walls.fronts[12 * i + 8]);
    }
    expect(rooms).toEqual([SHOP.clothes, SHOP.clothes, HALL.entry]);
    const far = model(false);
    expect([far.walls.fronts, far.o.glows, far.o.stops, far.low.count]).toEqual([[], [], [], 0]);
  });

  it('separates the two upper galleries and hanging lights from the shop displays', () => {
    const { walls, planes, tall, low } = model();
    const entries: number[] = [];
    for (let k = 0; k < walls.fronts.length; k += 12) {
      if (walls.fronts[k + 1] < planes[2].zero + 4) continue;
      expect(walls.fronts[k + 8]).toBe(HALL.stone);
      expect(walls.fronts[k + 9]).toBeLessThan(.5);
      expect(walls.fronts[k + 11]).toBe(0);
      entries.push(k);
    }
    expect(entries).toHaveLength(2);
    rays([low], (cast) => {
      const f = planes[2], outward = (u: number, h: number) =>
        1 - cast(new THREE.Vector3(...f.p(u, h, 1)), new THREE.Vector3(-f.nx, 0, -f.nz));
      // Jewellery on alternate stands, clear of the suspended lights.
      for (const u of [8.51, 13.39]) expect(outward(u, 5.15)).toBeCloseTo(.409, 3);
      for (const u of [9.73, 12.17]) expect(outward(u, 4.904)).toBeCloseTo(.424, 3);
      expect(outward(8.51, 5.342)).toBe(-Infinity);
    });
    rays([tall], (cast) => {
      const f = planes[2], eye = (u: number, h: number) =>
        cast(new THREE.Vector3(...f.p(u, h, 1)), new THREE.Vector3(-f.nx, 0, -f.nz));
      for (const u of [8.51, 9.73, 12.17, 13.39]) expect(eye(u, 5.644)).toBeCloseTo(.589, 3);
      expect(eye(10.93, 5.644)).toBe(Infinity);
      for (const u of [6.14, 7.42, 8.71, 11.28]) {
        expect(eye(u, 19.05)).toBeCloseTo(.731, 3);
        expect(eye(u, 21.91)).toBe(Infinity);
      }
    });
  });

  it('rests the disk on the slope and inclines the granite cap toward the reader', () => {
    const { low } = model();
    rays([low], (cast) => {
      const down = (x: number, z: number) => 38 - cast(new THREE.Vector3(x, 38, z), new THREE.Vector3(0, -1, 0));
      for (let k = 0; k < 64; k++) {
        const a = k * Math.PI / 32;
        const x = 51 + .506 * Math.cos(a), z = 3.326 + .506 * Math.sin(a);
        const y = 36.76975 - .0099 * (x - 51) - .00842 * (z - 3.326);
        expect(down(x, z) - y).toBeCloseTo(.009, 4);
        expect(down(51 + .517 * Math.cos(a), 3.326 + .517 * Math.sin(a))).toBe(-Infinity);
      }
      expect(down(50.424, 2.96) - down(50.424, 3.068)).toBeGreaterThan(.038);
      expect(down(50.424, 3.014)).toBeCloseTo(37.50, 1);
    });
  });

  it('makes a double-sided sign on both street axes with a clear height of at least 2 m', () => {
    const { low } = model();
    rays([low], (cast) => {
      for (const [dx, dz, h] of [[-.481, .877, 2.224], [.873, .488, 2.551]]) {
        for (const sign of [-1, 1]) {
          const x = 50.125 + dx * .365 - sign * dz, z = 3.13 + dz * .365 + sign * dx;
          const see = (v: number) => cast(new THREE.Vector3(x, 36.778 + v, z),
            new THREE.Vector3(sign * dz, 0, -sign * dx).normalize());
          expect(see(h)).toBeGreaterThan(.91);
          expect(see(h)).toBeLessThan(.96);
          expect(see(2)).toBe(Infinity);
        }
      }
    });
  });

  it('contains only finite coordinates and in-range indices and budgets a smaller distant version', () => {
    for (const near of [true, false]) {
      const { solids, tall, walls, low } = model(near);
      let tris = 0;
      for (const part of [solids, tall, low, walls]) {
        const { attributes, index } = part.buffers();
        expect(index.length % 3).toBe(0);
        expect(index.every((k) => k < part.count)).toBe(true);
        for (const a of Object.values(attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
        tris += index.length / 3;
      }
      expect(tris).toBeGreaterThan(near ? 1200 : 150);
      expect(tris).toBeLessThan(near ? 5800 : 500);
    }
  });
});
