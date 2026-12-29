import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildNear } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, type Building } from '../city/format';
import { Heights } from '../city/ground';
import * as crossing from '../city/gyoenCrossing';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import { decodeParks, withParks } from '../city/parks';
import { Plane } from '../city/shops';
import { AT, PUT, THING } from '../city/things/kinds';

const { crossingFront, gyoenCrossing } = crossing;
const sh = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-1_2.bin')));
const tile = sh.tiles[5]!, heights = new Heights(sh, 1, 1);
const corner = [-384, 1152] as const, hall = tile.buildings[2], cabin = tile.buildings[10];
function model(b: Building, near: boolean, plain: boolean, match = true) {
  const target: HouseOut = { corner: match ? corner : [-383, 1152],
    solids: new Solids(plain), low: new Solids(plain), walls: new Walls(), stops: [], glows: [], names: new Map() };
  addBuilding(target, b, heights, .3, near ? { kind: () => KIND.tiled, y: (x, z) => heights.at(x * 100, z * 100) / 100 } : null);
  return target;
}

function inspect(b: Building, near: boolean, plain: boolean, run: (f: Plane, top: (u: number, d: number) => number,
  depth: (u: number, y: number) => number) => void) {
  const own = model(b, near, plain);
  const g = geometryOf(own.solids.buffers(), new THREE.Vector3()), m = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(g, m), i = b === hall ? 2 : 4;
  const [x, z, a, c] = b.ring.slice(i, i + 4).map((v) => v / 100);
  const f = new Plane(x, z, a, c, b.base / 10, Math.hypot(a - x, c - z));
  const from = (u: number, y: number, d: number) => new THREE.Vector3(...f.p(u, y, d));
  const hit = (origin: THREE.Vector3, direction: THREE.Vector3) =>
    new THREE.Raycaster(origin, direction).intersectObject(mesh)[0]?.distance ?? Infinity;
  try {
    run(f, (u, d) => 11 - hit(from(u, 11, d), new THREE.Vector3(0, -1, 0)),
      (u, y) => 2 - hit(from(u, y, 2), new THREE.Vector3(-f.nx, 0, -f.nz)));
  } finally {
    g.dispose(), m.dispose();
  }
}

describe('御苑通り, pair on the southeast corner', () => {
  it('recognises only the two original surveys at this tile corner', () => {
    expect(tile.buildings.filter((b) => gyoenCrossing(corner, b))).toEqual([hall, cabin]);
    expect(gyoenCrossing(corner, hall)).toBe('hall');
    expect(gyoenCrossing(corner, cabin)).toBe('kiosk');
    for (const b of [hall, cabin]) {
      expect(gyoenCrossing([-384, 1280], b)).toBeUndefined();
      expect(gyoenCrossing(undefined, b)).toBeUndefined();
      for (const field of ['base', 'height', 'build', 'use', 'storeys'] as const) {
        expect(gyoenCrossing(corner, { ...b, [field]: b[field] + 1 })).toBeUndefined();
      }
      for (const i of b.ring.keys()) {
        const ring = [...b.ring];
        ring[i]++;
        expect(gyoenCrossing(corner, { ...b, ring })).toBeUndefined();
      }
    }
  });

  it('keeps both original collision shells, signage slots and street illumination', () => {
    for (const b of [hall, cabin]) for (const near of [false, true]) {
      const own = model(b, near, true), original = model(b, near, true, false);
      expect(own.stops).toEqual(original.stops);
      expect(own.stops).toHaveLength(near ? 24 : 0);
      expect(own.glows).toEqual(original.glows);
      expect(own.names).toEqual(original.names);
      expect(own.walls.fronts).toEqual(original.walls.fronts);
    }
  });

  it('clears only the two scooters across the rolling door and keeps the rest of the street byte for byte', () => {
    const read = (name: string) => gunzipSync(readFileSync('public/city/shinjuku/' + name + '.bin'));
    const roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
    const build = (finer: boolean) => buildNear(withParks(decodeSheet(read('-1_2')), parks), 5, () => .3,
      { tops: null, key: [0, 1, 0], depths: false, finer }, undefined, true, true, finer, finer ? { roads } : undefined)!;
    for (const finer of [false, true]) {
      const next = build(finer);
      const skip = vi.spyOn(crossing, 'gyoenCrossing').mockReturnValue(undefined);
      try {
        const old = build(finer);
        expect(next.solids.index.length).not.toEqual(old.solids.index.length);
        const loose = old.loose!, kept: number[] = [];
        for (let i = 0; i < loose.length; i += PUT) {
          const dx = loose[i + AT.x] - 74.2, dz = loose[i + AT.z] - 79.19;
          const u = -(5.92 * dx + 2.53 * dz) / 6.438, d = (2.53 * dx - 5.92 * dz) / 6.438;
          if (loose[i + AT.kind] === THING.scooter && u > 1.9 && u < 4.7 && d > 0 && d < 1.4) continue;
          kept.push(...loose.subarray(i, i + PUT));
        }
        expect(loose.length - kept.length).toBe(2 * PUT);
        expect(next.loose!.length).toBe(kept.length);
        const moved = next.loose!;
        expect(Buffer.compare(Buffer.from(moved.buffer, moved.byteOffset, moved.byteLength),
          Buffer.from(Float32Array.from(kept).buffer))).toBe(0);
        for (const field of ['stops', 'posts', 'feet', 'kinds', 'raise', 'lamps', 'things', 'fronts'] as const) {
          const left = old[field]!, right = next[field]!;
          expect(Buffer.compare(Buffer.from(left.buffer, left.byteOffset, left.byteLength),
            Buffer.from(right.buffer, right.byteOffset, right.byteLength)), field).toBe(0);
        }
      } finally {
        skip.mockRestore();
      }
    }
  });

  it('closes the curved roof and the flat cap with upward facing triangles at both ranges', () => {
    for (const near of [false, true]) for (const plain of [false, true]) {
      inspect(hall, near, plain, (f, top) => {
        const half = f.L / 2 + crossingFront.over, rise = crossingFront.crown - crossingFront.eave;
        const R = (half * half + rise * rise) / (2 * rise);
        for (const d of [.4, -.48, -3.91, -8.1]) for (let i = -19; i <= 19; i++) {
          const u = i * half / 20, at = top(f.L / 2 + u, d);
          const desired = crossingFront.crown - R + Math.sqrt(R * R - u * u);
          expect(Math.abs(at - desired)).toBeLessThan(near ? .009 : .018);
        }
        expect(top(f.L / 2, -4)).toBeCloseTo(crossingFront.crown, 3);
      });
      inspect(cabin, near, plain, (f, top) => {
        for (const u of [-.08, f.L / 2, f.L + .08]) for (const d of [.12, -1.4, -3]) {
          expect(top(u, d)).toBeCloseTo(crossingFront.cap, 4);
        }
      });
    }
  });

  it('separates the four two-part windows, the folded shutter and the small display case', () => {
    inspect(hall, true, false, (f, _, depth) => {
      for (let i = 0; i < 4; i++) {
        const u = crossingFront.first + crossingFront.pitch * i;
        for (const y of [4.38, 5.77]) expect(depth(u + .23, y)).toBeCloseTo(-.103, 3);
        expect(depth(u + .24, crossingFront.bar)).toBeCloseTo(.027, 3);
        expect(depth(u + .025, 5.35)).toBeCloseTo(.027, 3);
        expect(depth(u - .034, 5.35)).toBeCloseTo(0, 3);
      }
      const step = (crossingFront.shutter - .13) / 32;
      for (let i = 0; i < 32; i++) {
        expect(depth(3.22, .13 + (i + .12) * step)).toBeCloseTo(-.0792, 3);
        // The top fold is covered by the projecting lintel.
        expect(depth(3.22, .13 + (i + .82) * step)).toBeCloseTo(i === 31 ? .106 : -.063, 3);
      }
      for (let i = 0; i < 80; i++) for (let j = 0; j < 33; j++) {
        const d = depth(f.L * (i + .37) / 80, .173 + j * .2);
        if (d < -.12 || d > .14) throw Error('missing or raised front ' + [i, j, d]);
      }
    });
    inspect(cabin, true, false, (_f, _, depth) => {
      expect(depth(.98, 1.44)).toBeCloseTo(.076, 3);
      expect(depth(.98, 2.008)).toBeCloseTo(.147, 3);
      expect(depth(.35, .73)).toBeCloseTo(.063, 3);
    });
  });
});
