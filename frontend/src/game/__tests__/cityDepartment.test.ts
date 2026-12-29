import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { geometryOf } from '../city/CityStream';
import { buildFar } from '../city/build';
import { addDepartment, departmentSide, departmentStands, isDepartment } from '../city/department';
import { decodeSheet } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { STUFF, Solids, Wires } from '../city/mesh';
import { GLOW, Plane } from '../city/shops';
import { Spots } from '../city/things/spots';
import { SHOP } from '../city/signs';

const pack = 'public/city/shinjuku/-1_1.bin';
const sheet = () => decodeSheet(gunzipSync(readFileSync(pack)));
const corner = [-512, 896] as const;
function make(near = true) {
  const b = sheet().tiles[12]!.buildings[1], P = b.ring.map((v) => v / 100);
  const walls = new Walls(), solids = new Solids(), low = new Solids(), tall = new Solids(), wires = new Wires();
  const glows: number[] = [];
  const o: HouseOut = {
    walls, solids, low, glows, stops: [], names: new Map(), corner,
    street: near ? { tall, low, wires, faces: walls, boards: { guides: [], plates: [] }, lamps: [], posts: [] } : undefined,
  };
  addDepartment(o, P, b.base / 10, near);
  const planes = b.walls.map((_, i) => {
    const j = (2 * i + 2) % P.length;
    return new Plane(P[2 * i], P[2 * i + 1], P[j], P[j + 1], b.base / 10,
      Math.hypot(P[2 * i] - P[j], P[2 * i + 1] - P[j + 1]));
  });
  return { o, walls, solids, low, tall, planes, glows };
}

describe.skipIf(!existsSync(pack))('department store at 新宿三丁目交差点', () => {
  it('selects one building in one tile, including both streets and the seven short chords', () => {
    const s = sheet(), tile = s.tiles[12]!, b = tile.buildings[1];
    expect(tile.buildings.flatMap((a, i) => isDepartment(corner, a) ? [i] : [])).toEqual([1]);
    expect(isDepartment([-512, 768], b)).toBe(false);
    expect(isDepartment(corner, { ...b, height: b.height + 1 })).toBe(false);
    expect(isDepartment(corner, { ...b, ring: b.ring.map((x, i) => x + Number(i === 12)) })).toBe(false);
    expect(b.walls.flatMap((_, i) => departmentSide(i) ? [i] : [])).toEqual([0, 1, 2, 3, 4, 5, 6, 20, 21]);
    expect(departmentSide(-1)).toBe(false);
  });

  it('uses the existing panes, reflections and bundles, with no new colliders or lamps', () => {
    const { o, glows, walls, solids, low, tall } = make();
    expect([o.stops, o.street!.lamps, o.street!.posts]).toEqual([[], [], []]);
    expect(glows).toHaveLength(33 * GLOW);
    expect(walls.fronts).toHaveLength(33 * 12);
    let doors = 0;
    for (let i = 0; i < 33; i++) {
      expect(glows[GLOW * i + 14]).toBe(0);
      expect(walls.fronts[12 * i + 5]).toBeCloseTo(glows[GLOW * i + 4] * 2, 4);
      expect(walls.fronts[12 * i + 6]).toBeCloseTo(glows[GLOW * i + 10] * 2, 4);
      if (walls.fronts[12 * i + 11]) {
        doors++;
        expect(walls.fronts[12 * i + 8]).toBe(SHOP.lobby);
      }
    }
    expect(doors).toBe(4);
    let count = 0;
    for (const q of [walls, solids, low, tall]) {
      const b = q.buffers(), p = b.attributes.position.array;
      expect(p.every(Number.isFinite)).toBe(true);
      expect(b.index.every((x) => 3 * x < p.length)).toBe(true);
      count += b.index.length / 3;
    }
    expect(count).toBeLessThan(14200);
  });

  it('changes just the inserts of lit stands on the two public frontages', () => {
    const { o, planes } = make();
    const spots = o.spots = new Spots();
    for (const i of [8, 3, 6, 20, 17]) spots.lit.push({ f: planes[i], u: 1, o: .51, sign: 18 });
    spots.lit.push({ f: make().planes[6], u: 1, o: .51, sign: 18 });
    departmentStands(o, planes);
    expect(spots.lit.map((s) => s.sign)).toEqual([18, 26, 9, 12, 18, 18]);
    expect(spots.lit.every((s) => s.u === 1 && s.o === .51)).toBe(true);
  });

  it('closes every turn at the shop windows, vertical lights and parapet', () => {
    const { solids, tall, walls, planes } = make();
    const material = new THREE.MeshBasicMaterial();
    const meshes = [walls, solids, tall].map((s) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material));
    for (const [i, f] of planes.entries()) if (departmentSide(i)) {
      for (const y of [2.73, 6.1, 9.14, 10.46, 16.8, 27.33, 32]) for (let j = 0; j < 13; j++) {
        const ray = new THREE.Raycaster(new THREE.Vector3(...f.p((j + .5) * f.L / 13, y, 2)),
          new THREE.Vector3(-f.nx, 0, -f.nz), 0, 2.2);
        const hits = ray.intersectObjects(meshes);
        expect(hits.length, `wall ${i} at ${j}, ${y}m`).toBeGreaterThan(0);
        if (y === 2.73) expect(hits[0].distance).toBeGreaterThan(1.57);
      }
    }
    for (const m of meshes) m.geometry.dispose();
    material.dispose();
  });

  it('clears the parapet around the entire red face as seen from both sides of the crossing', () => {
    const { solids, tall } = make();
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const wall = new THREE.Mesh(geometryOf(solids.buffers(), new THREE.Vector3()), material);
    const { look, position } = tall.buffers().attributes;
    const samples = new Set<string>();
    for (let i = 0; i < position.array.length / 3; i++) {
      const [x, y, z] = position.array.slice(3 * i, 3 * i + 3);
      if (y < 70 || look.array[4 * i] < 120 || look.array[4 * i + 1] > 50) continue;
      const point = new THREE.Vector3(x, y, z), key = point.toArray().join(',');
      if (samples.has(key)) continue;
      samples.add(key);
      for (const [a, b, c] of [[-461.7707, 38.45, 1030.6119], [-458.0864, 38.33, 1029.9188]]) {
        const camera = new THREE.Vector3(a - corner[0], b, c - corner[1]);
        const ray = new THREE.Raycaster(camera, point.clone().sub(camera).normalize(), 0, point.distanceTo(camera) - .026);
        expect(ray.intersectObject(wall), key).toHaveLength(0);
      }
    }
    expect(samples.size).toBe(33);
    wall.geometry.dispose();
    material.dispose();
  });

  it('keeps the lit roof motif on the distant sheet, above the same parapet', () => {
    const far = buildFar(sheet(), () => .3, false);
    const { look, position, tile } = far.solids.attributes;
    const tops = new Map<number, number>();
    for (let i = 0; i * 4 < tile.array.length; i++) if (look.array[i * 4 + 3] === STUFF.board) {
      const k = tile.array[4 * i];
      tops.set(k, Math.max(tops.get(k) ?? 0, position.array[i * 3 + 1]));
    }
    expect([...tops.keys()]).toEqual([12]);
    expect(tops.get(12)).toBeCloseTo(36.3 + 38.89 + 3.29, 3);
    const { walls, solids, glows } = make(false);
    expect(walls.count).toBe(0);
    expect(glows).toHaveLength(0);
    expect(solids.index.n / 3).toBeLessThan(510);
  });
});
