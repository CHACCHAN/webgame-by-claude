import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { geometryOf } from '../city/CityStream';
import { KIND, decodeSheet } from '../city/format';
import { Heights } from '../city/ground';
import { Walls, addBuilding, type HouseOut } from '../city/houses';
import { STUFF, Solids, Wires } from '../city/mesh';
import { addCornerStore, isCornerStore, isPoliceBox } from '../city/oiwake';
import { PART, PUT, Relief } from '../city/relief/parts';
import { GLOW, Plane } from '../city/shops';
import { HALL, SHOP } from '../city/signs';

const pack = 'public/city/shinjuku/-1_1.bin';
const sheet = () => decodeSheet(gunzipSync(readFileSync(pack)));
const corner = [-512, 896] as const;

function make(i: 0 | 6, near = true, original = false, complete = false) {
  const sh = sheet(), b = sh.tiles[12]!.buildings[i], P = b.ring.map((v) => v / 100);
  const walls = new Walls(), solids = new Solids(), low = new Solids(), tall = new Solids(), wires = new Wires();
  const o: HouseOut = {
    walls, solids, low, glows: [], stops: [], names: new Map(), corner: original ? undefined : corner,
    street: near ? { tall, low, wires, faces: walls, boards: { guides: [], plates: [] }, lamps: [], posts: [] } : undefined,
  };
  if (i === 6 || complete) {
    if (complete) o.relief = new Relief();
    addBuilding(o, b, new Heights(sh, 0, 3), .63, near ? { kind: () => KIND.pavement, y: () => 36.59 } : null);
  } else addCornerStore(o, P, b.base / 10, near);
  const planes = b.walls.map((_, i) => {
    const j = (2 * i + 2) % P.length;
    return new Plane(P[2 * i], P[2 * i + 1], P[j], P[j + 1], b.base / 10,
      Math.hypot(P[2 * i] - P[j], P[2 * i + 1] - P[j + 1]));
  });
  return { o, walls, solids, low, tall, planes };
}

function checkRays(parts: (Walls | Solids)[], check: (cast: (eye: THREE.Vector3, dir: THREE.Vector3) => number) => void) {
  const material = new THREE.MeshBasicMaterial();
  const meshes = parts.map((s) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material));
  try {
    check((eye, dir) => new THREE.Raycaster(eye, dir, .01, 20).intersectObjects(meshes)[0]?.distance ?? Infinity);
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  }
}

describe.skipIf(!existsSync(pack))('追分交番 and the folded corner of the shop behind it', () => {
  it('replaces exactly these two outlines in the same tile', () => {
    const buildings = sheet().tiles[12]!.buildings;
    expect(buildings.flatMap((b, i) => isCornerStore(corner, b) ? [i] : [])).toEqual([0]);
    expect(buildings.flatMap((b, i) => isPoliceBox(corner, b.ring.map((m) => m / 100), b.base / 10, b.height / 10)
      ? [i] : [])).toEqual([6]);
    const b = buildings[0], p = buildings[6].ring.map((m) => m / 100);
    expect(isCornerStore([-512, 768], b)).toBe(false);
    expect(isCornerStore(corner, { ...b, height: b.height + 1 })).toBe(false);
    expect(isPoliceBox([-512, 768], p, 36.5, 5.5)).toBe(false);
    expect(isPoliceBox(corner, p, 36.5, 5.6)).toBe(false);
    p[0] += .01;
    expect(isPoliceBox(corner, p, 36.5, 5.5)).toBe(false);
  });

  it('keeps the original four barriers and uses the existing cool counter room', () => {
    const { o, walls } = make(6);
    expect(o.stops).toHaveLength(4 * 6);
    expect(o.stops).toEqual(make(6, true, true).o.stops);
    expect(o.street!.lamps).toEqual([]);
    expect(walls.fronts).toHaveLength(12);
    expect(walls.fronts[8]).toBe(HALL.clinic);
    expect(o.glows).toHaveLength(GLOW);
    expect(o.glows[14]).toBe(0);
    const far = make(6, false);
    expect([far.o.stops, far.o.glows, far.walls.fronts]).toEqual([[], [], []]);
  });

  it('closes the near and distant vault all the way across the roof and curls both corners up', () => {
    for (const near of [false, true]) {
      const { solids, planes } = make(6, near), f = planes[3];
      checkRays([solids], (cast) => {
        const height = (x: number, d: number) =>
          7 - cast(new THREE.Vector3(...f.p(x, 7, d)), new THREE.Vector3(0, -1, 0));
        for (const x of [.036, .51, 1.68, 2.31, 3.6, 3.77]) {
          expect(height(x, -1.16)).toBeCloseTo(5.5, 2);
          for (let j = 0; j < 19; j++) expect(height(x, -.03 - j * .125)).toBeGreaterThan(4.59);
        }
        expect(height(.06, 0)).toBeGreaterThan(height(2.4, 0) + .18);
        expect(height(3.74, 0)).toBeGreaterThan(height(2.4, 0) + .11);
      });
    }
  });

  it('aims two red lamps and their round window at the crossing, also carrying the red to the far sheet', () => {
    for (const near of [false, true]) {
      const { tall, solids, planes } = make(6, near), f = planes[3];
      const { look, position } = (near ? tall : solids).buffers().attributes;
      const seen = new Set<number>();
      for (let i = 0; i < position.array.length / 3; i++) {
        if (look.array[4 * i + 3] !== STUFF.board || look.array[4 * i] < 150 || look.array[4 * i + 1] > 60) continue;
        const x = position.array[i * 3] - f.bx, z = position.array[i * 3 + 2] - f.bz;
        const u = x * f.rx + z * f.rz, y = position.array[i * 3 + 1];
        expect(y).toBeGreaterThan(39.35);
        expect(y).toBeLessThan(39.75);
        const centre = u > 2 ? 3.46 : .53;
        expect(Math.abs(centre - u)).toBeLessThan(.071);
        seen.add(centre);
      }
      expect(seen.size).toBe(2);
      if (near) checkRays([tall, solids], (cast) => {
        const d = (x: number) => cast(new THREE.Vector3(...f.p(x, 4.021, 2)), new THREE.Vector3(-f.nx, 0, -f.nz));
        expect(d(2.09)).toBeCloseTo(1.902, 3);
        expect(d(2.4)).toBeLessThan(d(2.09) - .015);
        expect(d(2.47)).toBeGreaterThan(d(2.09) + .03);
      });
    }
  });

  it('continues nine shop windows around the corner between the two lift lobbies', () => {
    const { o, walls } = make(0);
    expect([o.stops, o.street!.lamps, o.street!.posts]).toEqual([[], [], []]);
    expect(o.glows).toHaveLength(11 * GLOW);
    expect(walls.fronts).toHaveLength(11 * 12);
    const kinds = [];
    for (let i = 0; i < 11; i++) {
      const kind = walls.fronts[12 * i + 8];
      kinds.push(kind);
      expect(Boolean(walls.fronts[12 * i + 11])).toBe(kind !== SHOP.clothes);
      expect(o.glows[GLOW * i + 14]).toBe(0);
      expect(walls.fronts[12 * i + 5]).toBeCloseTo(o.glows[GLOW * i + 4] * 2, 4);
      expect(walls.fronts[12 * i + 6]).toBeCloseTo(o.glows[GLOW * i + 10] * 2, 4);
    }
    expect(kinds.filter((k) => k === SHOP.clothes)).toHaveLength(6);
    expect(kinds.filter((k) => k === SHOP.lobby)).toHaveLength(3);
    expect(kinds.filter((k) => k === HALL.stone)).toHaveLength(2);
  });

  it('carries the cladding and both ad frames over the old shopfronts even at a distance', () => {
    for (const near of [true, false]) {
      const { walls, solids, tall, planes } = make(0, near);
      checkRays(near ? [walls, solids, tall] : [solids], (cast) => {
        for (const [i, f] of planes.slice(0, 3).entries()) {
          const depth = (u: number, y: number) => 2 - cast(new THREE.Vector3(...f.p(u, y, 2)),
            new THREE.Vector3(-f.nx, 0, -f.nz));
          for (const y of [1.4, 5.3, 9.9, 14, 18, 26.9, 34]) for (let j = 0; j < 9; j++) {
            expect(depth((j + .5) * f.L / 9, y)).toBeGreaterThan(.09);
          }
          if (i !== 2) {
            const x = i === 1 ? 6.5 : 10;
            expect(depth(x, 21)).toBeGreaterThan(.3);
            expect(depth(x, 18.26)).toBeCloseTo(.308, 3);
            expect(depth(x, 14)).toBeCloseTo(.092, 3);
          }
        }
      });
    }
  });

  it('keeps the ribs on one continuous lit surface, bearing on both lintels', () => {
    const { planes, tall } = make(0), f = planes[1];
    checkRays([tall], (cast) => {
      const dir = new THREE.Vector3(-f.nx, 0, -f.nz);
      let low = Infinity, high = -Infinity;
      for (let i = 0; i < 79; i++) {
        const u = (i + .37) * f.L / 79;
        const d = (y: number) => 2 - cast(new THREE.Vector3(...f.p(u, y, 2)), dir);
        expect(d(4.948)).toBeCloseTo(d(8.07), 4);
        low = Math.min(low, d(6.2));
        high = Math.max(high, d(6.2));
      }
      expect(low).toBeGreaterThan(.155);
      expect(high).toBeLessThan(.177);
      expect(high - low).toBeGreaterThan(.018);
    });
  });

  it('keeps the procedural air conditioners off the glazing and the two posters', () => {
    function coolers(original: boolean) {
      const { planes, o } = make(0, true, original, true);
      const parts = o.relief!.finish().relief;
      const position = new Float32Array(parts.buffer);
      let count = 0;
      for (let i = 0; i < parts.length; i += PUT) {
        const kind = parts[i + 3] & 255;
        if (kind !== PART.ac && kind !== PART.ac2) continue;
        const x = position[i], z = position[i + 2];
        if (planes.slice(0, 3).some((f) => {
          const u = (x - f.bx) * f.rx + (z - f.bz) * f.rz;
          return u >= 0 && u <= f.L && Math.abs((x - f.bx) * f.nx + (z - f.bz) * f.nz) < .6;
        })) count++;
      }
      return count;
    }
    expect(coolers(true)).toBeGreaterThan(0);
    expect(coolers(false)).toBe(0);
  });

  it('omits all rooms and small lettering at a distance and stays in the shared buffers', () => {
    for (const near of [true, false]) {
      let triangles = 0;
      for (const i of [0, 6] as const) {
        const { o, walls, solids, tall, low } = make(i, near);
        if (!near) {
          expect(o.glows).toHaveLength(0);
          expect(walls.count).toBe(0);
        }
        for (const q of [walls, solids, low, tall]) {
          const b = q.buffers(), p = b.attributes.position.array;
          expect(p.every(Number.isFinite)).toBe(true);
          expect(p.every((v, j) => j % 3 !== 1 || (v > 34.9 && v < (i === 0 ? 71.12 : 42.04)))).toBe(true);
          expect(b.index.every((k) => 3 * k < p.length)).toBe(true);
          triangles += b.index.length / 3;
        }
      }
      expect(triangles).toBeLessThan(near ? 7800 : 620);
    }
  });
});
