import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear, latticeAt } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, PER, SHEET, TILE } from '../city/format';
import { floorAt } from '../city/floors';
import { Solids } from '../city/mesh';
import { addOmeGuard } from '../city/omeGuard';
import { TOWN } from '../city/traffic/fleet';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const PACK = 'public/city/shinjuku', x0 = -8 * TILE, z0 = 5 * TILE;
const bytes = (name: string) => gunzipSync(readFileSync(`${PACK}/${name}.bin`));
const packed = () => decodeSheet(bytes('-2_1'));
const build = (far = false) => {
  const out = { solids: new Solids(), low: new Solids(), stops: [] as number[] };
  addOmeGuard(out, x0, z0, packed().tiles[PER]!.floors, far);
  return out;
};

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

  it('clears the body of a city bus on all ten lanes and their connecting turns', () => {
    const roads = decodeRoads(bytes('roads')), web = weave(roads), marks = new Marks();
    marks.add('-2_1', packed());
    marks.add('-3_1', decodeSheet(bytes('-3_1')));
    const tracks = new Tracks(web, roads, marks), bus = TOWN.find(({ id }) => id === 'bus')!;
    const streets = new Set([13256, 13250, 13272, 13268]), paths = new Set<number>();
    for (const r of web.runs) if (r.pieces.some((p) => streets.has(p.street)))
      for (let i = 0; i < r.lanes; i++) paths.add(r.first + i);
    expect(paths.size).toBe(10);
    for (let n = web.lanes; n < web.length.length; n++) {
      if (paths.has(web.from[n]) || paths.has(web.to[n])) paths.add(n);
    }
    const { stops } = build(), l = bus.length / 2, w = bus.width / 2;
    let gap = Infinity, samples = 0;
    for (const id of paths) {
      const length = web.length[id], steps = Math.max(1, Math.ceil(length / 0.2));
      for (let i = 0; i <= steps; i++) {
        const [x, z, dx, dz] = tracks.pose(id, length * i / steps, 0, [0, 0, 0, 1]);
        if (x < -946 || x > -886) continue;
        samples++;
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
    expect(samples).toBeGreaterThan(2500);
    expect(gap).toBeGreaterThan(0.35);
  }, 30000);
});
