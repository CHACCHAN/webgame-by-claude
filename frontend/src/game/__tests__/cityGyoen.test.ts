import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear, rasterOf, RASTER, STEPS } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, LEVEL, PROP } from '../city/format';
import { Heights, tileOf, triangulate } from '../city/ground';
import { addGyoenGate } from '../city/gyoen';
import { gateAt, gateCorners, gateParts, gyoenCentre, gyoenWays } from '../city/gyoenLot';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import { decodeParks, GREENS, tread, withParks } from '../city/parks';
import { Closed } from '../city/people/closed';
import { BODY, Ground, Streets } from '../city/people/ground';
import { treesOf } from '../city/planting';

const corner = [-256, 1152] as const;
const read = (key: string) => gunzipSync(readFileSync('public/city/shinjuku/' + key + '.bin'));
const sheet = () => decodeSheet(read('-1_2'));
const parks = decodeParks(read('parks'));
const current = () => withParks(sheet(), parks);
const model = (match = true): HouseOut => ({
  corner: match ? corner : [-255, 1152], solids: new Solids(), low: new Solids(),
  walls: new Walls(), stops: [], glows: [], names: new Map(),
});

describe('新宿御苑, the Shinjuku Gate and visitor centre', () => {
  it('ties every part to a single surveyed building and leaves other sheets and survey inputs alone', () => {
    const sh = sheet(), lot = sh.tiles[6]!, b = lot.buildings[6];
    expect(lot.buildings.filter((h) => gyoenCentre(corner, h))).toEqual([b]);
    expect(gyoenCentre([-256, 1280], b)).toBe(false);
    const count = parks.ways.length;
    expect(gyoenWays(sh, parks.ways)).toHaveLength(count + 2);
    expect(parks.ways).toHaveLength(count);
    for (let i = 0; i < b.ring.length; i++) {
      b.ring[i]++;
      expect(gyoenWays(sh, parks.ways)).toBe(parks.ways);
      expect(gateParts(...corner, lot)).toBeUndefined();
      b.ring[i]--;
    }
  });

  it('keeps the original building footprint at both ranges and closes the hip roof from above', () => {
    const sh = sheet(), b = sh.tiles[6]!.buildings[6], h = new Heights(sh, 2, 1);
    for (const near of [false, true]) {
      const own = model(), control = model(false);
      const land = near ? { kind: () => KIND.green, y: () => 35.9 } : null;
      for (const out of [own, control]) addBuilding(out, b, h, .3, land);
      expect(own.stops).toEqual(control.stops);
      expect(own.names).toEqual(control.names);
      expect(own.stops).toHaveLength(near ? 14 * 6 : 0);
      expect(own.glows).toEqual([]);
      const g = geometryOf(own.solids.buffers(), new THREE.Vector3()), mat = new THREE.MeshBasicMaterial();
      try {
        const mesh = new THREE.Mesh(g, mat);
        const down = new THREE.Vector3(0, -1, 0);
        for (const [x, z, rise] of [[48, 119, 6.91], [62, 132, 4.1]]) {
          const ray = new THREE.Raycaster(new THREE.Vector3(x, 45, z), down);
          expect(ray.intersectObject(mesh)[0]?.point.y).toBeCloseTo(35.5 + rise, 2);
        }
      } finally {
        g.dispose(), mat.dispose();
      }
    }
  });

  it('seats the four piers and four folded leaves along a clear 4.60 m walk on the source heights', () => {
    const sh = current(), lot = sh.tiles[6]!, h = new Heights(sh, 2, 1), gate = gateParts(...corner, lot)!;
    expect(gate.filter((p) => p.kind === 'pier').map((p) => p.u)).toEqual([-2.85, -5.1, 2.85, 5.1]);
    expect(gate.filter((p) => p.kind === 'leaf').map((p) => p.depth)).toEqual([2.3, 1.2, 2.3, 1.2]);
    const [ox, oz] = gateAt(0, 0), ground = (x: number, z: number) => h.at(100 * x, 100 * z) / 100;
    const way = lot.ways!.find((w) => w.pts.includes(606))!;
    expect(way.wide).toBe(460);
    expect((ox - 6.06) * 17.89).toBeCloseTo((oz - 101.63) * 8.93, 5);
    const control = model();
    addGyoenGate(control, lot, ground, true);
    expect(control.stops).toHaveLength(10 * 4 * 6);
    for (const part of gate) {
      expect(Math.abs(part.u) - part.width / 2).toBeGreaterThan(way.wide / 200);
      for (const [x, z] of gateCorners(part)) {
        expect(Math.abs(ground(x, z) - ground(ox, oz))).toBeLessThan(.045);
        expect(x).toBeGreaterThan(0);
        expect(z).toBeLessThan(128);
      }
    }
    const data = buildNear(sh, 6, () => .3, undefined, undefined, true, true)!;
    const t = { x: corner[0], z: corner[1], data }, blocked = new Closed(() => t, () => 35.9);
    for (const part of gate) {
      const [x, z] = gateAt(part.u, part.d + part.depth / 2);
      expect(blocked.at(t.x + x, t.z + z)).toBe(true);
    }
    for (let i = -8; i <= 8; i++) for (const u of [-1.38, 0, 1.38]) {
      const [x, z] = gateAt(u, i / 2);
      expect(blocked.at(t.x + x, t.z + z)).toBe(false);
    }
  });

  it('gives all forty wall segments to the walking route planner in the same coordinates', () => {
    const sh = current(), lot = sh.tiles[6]!;
    const data = new Ground(-1, 2, (i, j) => i === -1 && j === 2 ? sh : null, new Streets(decodeRoads(read('roads'))));
    const fences = new Set(data.type.flatMap((type, i) => type === BODY.fence ? [data.body.slice(i * 5, i * 5 + 4).join()] : []));
    for (const part of gateParts(...corner, lot)!) {
      const corners = gateCorners(part).map(([x, z]) => [corner[0] - data.x0 + x, corner[1] - data.z0 + z]);
      for (const [i, a] of corners.entries()) expect(fences.has([...a, ...corners[(i + 1) % 4]].join())).toBe(true);
    }
  });

  it('paves only the lawns, preserving every road cell, height and mapped tree', () => {
    const sh = current(), bare = sheet();
    let paved = 0;
    for (const k of [5, 6]) {
      const { tile, h } = tileOf(sh, k), { kinds, raise } = rasterOf(triangulate(tile!, h), h);
      const input = tileOf(bare, k), original = rasterOf(triangulate(input.tile!, input.h), input.h);
      tread(kinds, RASTER, STEPS, tile!);
      let affected = 0;
      for (let i = 0; i < kinds.length; i++) if (kinds[i] !== original.kinds[i]) {
        if (!(GREENS & (1 << (original.kinds[i] & ~STEPS))) || ((kinds[i] ^ original.kinds[i]) & STEPS)) affected++;
        if ((kinds[i] & ~STEPS) === KIND.tiled) paved++;
      }
      expect(affected).toBe(0);
      expect(raise.every((v, i) => original.raise[i] === v)).toBe(true);
      const mapped = input.tile!.props.filter((p) => p.t === PROP.tree && p.level === LEVEL.ground);
      expect(treesOf(sh, k).slice(0, mapped.length)).toEqual(treesOf(bare, k).slice(0, mapped.length));
    }
    expect(paved).toBeGreaterThan(1500);
  });
});
