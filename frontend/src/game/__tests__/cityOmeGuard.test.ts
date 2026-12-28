import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addParts } from '../city/bridges';
import { buildNear, latticeAt } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, PART, PER, SHEET, TILE, type Part } from '../city/format';
import { floorAt, storeys } from '../city/floors';
import { Walls } from '../city/houses';
import { Solids, STUFF } from '../city/mesh';
import { addOmeGuard } from '../city/omeGuard';
import { omePlateUv, type OmePlate } from '../city/signs';
import type { StreetOut } from '../city/street';
import { TOWN } from '../city/traffic/fleet';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const PACK = 'public/city/shinjuku', x0 = -8 * TILE, z0 = 5 * TILE;
const bytes = (name: string) => gunzipSync(readFileSync(`${PACK}/${name}.bin`));
const packed = () => decodeSheet(bytes('-2_1'));
const build = (far = false, tile = packed().tiles[PER]!, x = x0) => {
  const out = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [] as number[], glows: [] as number[] };
  const parts = addOmeGuard(out, x, z0, tile, storeys(tile, [x, z0], 0), far);
  return { ...out, parts };
};

function approaches() {
  const roads = decodeRoads(bytes('roads')), web = weave(roads), marks = new Marks();
  const sheet = packed();
  marks.add('-2_1', sheet);
  marks.add('-3_1', decodeSheet(bytes('-3_1')));
  const tracks = new Tracks(web, roads, marks);
  const streets = new Set([13256, 13250, 13272, 13268]), paths = new Set<number>();
  for (const r of web.runs) if (r.pieces.some((p) => streets.has(p.street)))
    for (let i = 0; i < r.lanes; i++) paths.add(r.first + i);
  expect(paths.size).toBe(10);
  for (let n = web.lanes; n < web.length.length; n++) {
    if (paths.has(web.from[n]) || paths.has(web.to[n])) paths.add(n);
  }
  return { web, tracks, paths, sheet };
}

describe.runIf(existsSync(PACK + '/index.json'))('the three spans of 青梅街道ガード', () => {
  it('has a jacket at the collision face of each pier, extending from inside the asphalt into the deck', () => {
    const { solids, stops } = build(), sheet = packed();
    const { stops: all, floors } = buildNear(sheet, PER, () => 0.3)!, sides = new Set<string>();
    const deck = floors.find((f) => f.id === 149)!;
    for (let i = 0; i < all.length; i += 6) sides.add(all.subarray(i, i + 6).join());
    const mesh = new THREE.Mesh(geometryOf(solids.buffers(), new THREE.Vector3()), new THREE.MeshBasicMaterial());
    let error = 0, roadGap = Infinity, seat = Infinity, below = Infinity;
    expect(stops.length).toBeGreaterThan(12 * 6);
    for (let i = 0; i < stops.length; i += 6) {
      const [x, z, a, b, bottom, top] = stops.slice(i, i + 6);
      expect(sides.has(Float32Array.from(stops.slice(i, i + 6)).join())).toBe(true);
      const inward = new THREE.Vector3(z - b, 0, a - x).normalize();
      for (const t of [0.1, 0.5, 0.9]) {
        const p = new THREE.Vector3(x + (a - x) * t, 33.45, z + (b - z) * t);
        const h = latticeAt(sheet.y, x0 + p.x - sheet.i * SHEET, z0 + p.z - sheet.j * SHEET);
        roadGap = Math.min(roadGap, h - bottom);
        const y = floorAt(deck, p.x, p.z) ?? -Infinity;
        below = Math.min(below, y - top);
        seat = Math.min(seat, top - (y - 0.8)); // thickness of the rail bed in structures.ts
        const hit = new THREE.Raycaster(p.addScaledVector(inward, -0.5), inward, 0, 1).intersectObject(mesh)[0];
        error = Math.max(error, Math.abs((hit?.distance ?? Infinity) - 0.5));
      }
    }
    expect(error).toBeLessThan(0.001);
    expect(roadGap).toBeGreaterThan(0.1);
    expect(seat).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    mesh.geometry.dispose();
    mesh.material.dispose();
    const far = build(true);
    expect(far.solids.count).toBeGreaterThan(0);
    expect(far.solids.count).toBeLessThan(solids.count / 4);
    expect(far.stops).toEqual([]);
  });

  it('keeps the underside across the tile edge and mounts its lights on the wall face', () => {
    const sheet = packed(), here = sheet.tiles[PER]!, east = sheet.tiles[PER + 1]!;
    const before = structuredClone(here.parts);
    const out = build(false, here), { glows, low } = out;
    const next = build(false, east, x0 + TILE).parts;
    const beams = (parts: readonly Part[]) => parts.filter((q) => q.t === PART.girder && q.p[0] === 1);
    expect(here.parts).toEqual(before);
    expect(beams(out.parts).length).toBe(18);
    expect(beams(next).length).toBe(2);
    const joint = (parts: readonly Part[], edge: number) => beams(parts).flatMap(({ p, pts }) => {
      const ends: number[][] = [];
      for (let j = 0; j < pts.length; j += 3) if (pts[j] === edge)
        ends.push([pts[j + 1], pts[j + 2] - 10 * p[2], p[1]]);
      return ends;
    }).sort((a, b) => a[0] - b[0]);
    const seam = joint(out.parts, TILE * 100);
    expect(seam.length).toBe(2);
    expect(joint(next, 0)).toEqual(seam);

    // Only the street meshes have an emissive shader (City.ts).
    const mesh = new THREE.Mesh(geometryOf(low.buffers(), new THREE.Vector3()), new THREE.MeshBasicMaterial());
    expect(glows.length).toBe(18 * 15);
    let error = 0;
    for (let i = 0; i < glows.length; i += 15) {
      const [x, z, dx, dz] = glows.slice(i, i + 4);
      const dir = new THREE.Vector3(-dx, 0, -dz);
      const origin = new THREE.Vector3(x, glows[i + 9], z).addScaledVector(dir, -0.4);
      const hit = new THREE.Raycaster(origin, dir).intersectObject(mesh)[0];
      expect(hit && mesh.geometry.getAttribute('look').array[4 * hit.face!.a + 3]).toBe(STUFF.tube);
      error = Math.max(error, Math.abs(hit.distance - 0.401));
    }
    expect(error).toBeLessThan(0.001);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it('centres each arrow above an incoming lane and shows both halves to the driver', () => {
    const { web, tracks, paths, sheet } = approaches();
    const material = new THREE.MeshBasicMaterial();
    const plates = [], city = [];
    for (const k of [PER, PER + 1]) {
      const x = x0 + TILE * (k - PER);
      const t = buildNear(sheet, k, () => 0.3)!;
      for (const b of [t.walls, t.solids, t.tall, t.little]) {
        const mesh = new THREE.Mesh(geometryOf(b, new THREE.Vector3()), material);
        mesh.position.setX(x);
        mesh.updateMatrixWorld();
        city.push(mesh);
      }
      const { walls } = build(false, sheet.tiles[k]!, x), p = walls.pos.out;
      for (let i = 0; i < walls.count; i += 8) {
        const a = new THREE.Vector3().fromArray(p, i * 3);
        const b = new THREE.Vector3().fromArray(p, i * 3 + 3);
        const at = a.clone().lerp(b, 0.5);
        at.x += x;
        const right = b.sub(a).normalize(), normal = new THREE.Vector3(-right.z, 0, right.x);
        plates.push({ at, normal, uv: walls.wall.out, i });
      }
    }
    expect(plates.length).toBe(10);
    const seen = new Set<number>();
    for (const side of [-1, 1]) {
      const signs = plates.filter(({ normal }) => normal.x * side > 0.95).sort((a, b) => side * (b.at.z - a.at.z));
      const names: OmePlate[] = side < 0 ? ['ichigaya', 'ichigaya', 'ichigaya', 'east', 'east'] : ['west', 'fork', 'ome', 'ome', 'ome'];
      expect(signs.length).toBe(names.length);
      for (const [j, { at, normal, uv, i }] of signs.entries()) {
        for (const lower of [false, true]) {
          const n = i + (lower ? 4 : 0), [u, v] = omePlateUv(names[j], lower);
          expect([uv[n * 4], uv[n * 4 + 1]]).toEqual([u, v]);
          const eye = at.clone().addScaledVector(normal, 12);
          eye.y -= 4.6;
          const right = new THREE.Vector3(normal.z, 0, -normal.x);
          for (const u of [-0.59, 0, 0.59]) {
            const target = at.clone().addScaledVector(right, u);
            target.y += lower ? -0.23 : 0.23;
            const dir = target.clone().sub(eye);
            const d = dir.length();
            const hit = new THREE.Raycaster(eye, dir.normalize()).intersectObjects(city)[0];
            expect(Math.abs((hit?.distance ?? Infinity) - d)).toBeLessThan(0.001);
          }
        }

        // The three southern lanes begin under the eastern lip.
        // Follow their incoming connections until the lane takes over.
        let error = Infinity, lane = -1;
        for (const id of paths) {
          const length = web.length[id], steps = Math.max(1, Math.ceil(length / 0.1));
          for (let k = 0; k <= steps; k++) {
            const [x, z, dx, dz] = tracks.pose(id, length * k / steps, 0, [0, 0, 0, 1]);
            if (normal.x * dx + normal.z * dz > -0.9) continue;
            const r = Math.hypot(at.x - x, at.z + z0 - z);
            if (r < error) {
              error = r;
              lane = id < web.lanes ? id : web.to[id];
            }
          }
        }
        expect(error).toBeLessThan(0.10);
        seen.add(lane);
      }
    }
    expect(seen.size).toBe(10);
    for (const m of city) m.geometry.dispose();
    material.dispose();
  }, 30000);

  it('clears the body of a city bus on all ten lanes and their connecting turns', () => {
    const { web, tracks, paths, sheet } = approaches();
    const bus = TOWN.find(({ id }) => id === 'bus')!;
    const out = build(false, sheet.tiles[PER]!), { stops, parts } = out, l = bus.length / 2, w = bus.width / 2;
    addParts(out, {} as StreetOut, parts.filter((q) => q.t === PART.girder), () => 0, 0, () => {});
    const meshes = [out.solids, out.low].map((s) =>
      new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), new THREE.MeshBasicMaterial()));
    let gap = Infinity, samples = 0, headroom = Infinity, overhead = 0;
    for (const id of paths) {
      const length = web.length[id], steps = Math.max(1, Math.ceil(length / 0.2));
      for (let i = 0; i <= steps; i++) {
        const [x, z, dx, dz] = tracks.pose(id, length * i / steps, 0, [0, 0, 0, 1]);
        if (x < -946 || x > -886) continue;
        samples++;
        // One vertical ray per metre into the actual, front-facing
        // flanges, gussets and braces. Spaces between beams are open.
        if (i % 5 === 0 && x >= x0 && x < x0 + TILE) {
          const y = latticeAt(sheet.y, x - sheet.i * SHEET, z - sheet.j * SHEET);
          const ray = new THREE.Raycaster(new THREE.Vector3(x - x0, y, z - z0), new THREE.Vector3(0, 1, 0));
          const hit = ray.intersectObjects(meshes)[0];
          if (hit) {
            headroom = Math.min(headroom, hit.distance);
            overhead++;
          }
        }
        // Separating axes of the bus rectangle and one collision segment.
        // Positive separation on even one axis leaves the whole bus clear.
        for (let k = 0; k < stops.length; k += 6) {
          const ax = x0 + stops[k] - x, az = z0 + stops[k + 1] - z;
          const ex = stops[k + 2] - stops[k], ez = stops[k + 3] - stops[k + 1];
          const half = Math.hypot(ex, ez) * 0.5, u = ax + ex * 0.5, v = az + ez * 0.5;
          const along = ex * dx + ez * dz, across = ez * dx - ex * dz;
          gap = Math.min(gap, Math.max(
            Math.abs(u * dx + v * dz) - l - Math.abs(along) * 0.5,
            Math.abs(v * dx - u * dz) - w - Math.abs(across) * 0.5,
            (Math.abs(u * ez - v * ex) - l * Math.abs(across) - w * Math.abs(along)) / (2 * half),
          ));
        }
      }
    }
    for (const m of meshes) {
      m.geometry.dispose();
      m.material.dispose();
    }
    expect(overhead).toBeGreaterThan(60);
    expect(headroom).toBeGreaterThan(4.0);
    expect(samples).toBeGreaterThan(2500);
    expect(gap).toBeGreaterThan(0.35);
  }, 30000);
});
