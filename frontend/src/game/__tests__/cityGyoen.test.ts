import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildNear, rasterOf, RASTER, STEPS } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, LEVEL, PROP } from '../city/format';
import { Heights, tileOf, triangulate, upAt } from '../city/ground';
import { addGyoenGate } from '../city/gyoen';
import { centreFront, gateAt, gateCorners, gateParts, gyoenCentre, gyoenRuns, gyoenWays } from '../city/gyoenLot';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { Solids } from '../city/mesh';
import { decodeParks, GREENS, layWays, tread, withParks } from '../city/parks';
import { Layer } from '../city/paving';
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
      expect(own.walls.fronts.length).toBe(near ? 6 * 12 : 0);
      for (let k = 0; k < own.walls.fronts.length; k += 12) expect(own.walls.fronts[k + 9]).toBe(0);
      const g = geometryOf(own.solids.buffers(), new THREE.Vector3()), mat = new THREE.MeshBasicMaterial();
      try {
        const mesh = new THREE.Mesh(g, mat);
        const down = new THREE.Vector3(0, -1, 0);
        for (const [x, z, rise] of [[48, 119, centreFront.ridge], [62, 132, 4.1]]) {
          const ray = new THREE.Raycaster(new THREE.Vector3(x, 55, z), down);
          expect(ray.intersectObject(mesh)[0]?.point.y).toBeCloseTo(35.5 + rise, 2);
        }
      } finally {
        g.dispose(), mat.dispose();
      }
    }
  });

  it('puts the four glazed doors, the canopy and the semicircular light on the measured front', () => {
    const sh = sheet(), b = sh.tiles[6]!.buildings[6], h = new Heights(sh, 2, 1), own = model();
    addBuilding(own, b, h, .3, { kind: () => KIND.green, y: () => 35.9 });
    const g = geometryOf(own.solids.buffers(), new THREE.Vector3()), mat = new THREE.MeshBasicMaterial();
    try {
      const mesh = new THREE.Mesh(g, mat);
      const rx = (b.ring[16] - b.ring[18]) / 100, rz = (b.ring[17] - b.ring[19]) / 100;
      const out = new THREE.Vector3(-rz, 0, rx).normalize(), axis = new THREE.Vector3(rx, 0, rz).normalize();
      const depth = (u: number, up: number) => {
        const from = new THREE.Vector3(32.075, 35.5 + up, 109.095).addScaledVector(axis, u).addScaledVector(out, 2);
        const ray = new THREE.Raycaster(from, out.clone().negate(), 0, 2.2);
        return 2 - (ray.intersectObject(mesh)[0]?.distance ?? Infinity);
      };
      for (let i = -4; i <= 4; i++) expect(depth(i * 4.2 / 8, 1.7)).toBeCloseTo(i % 2 ? .106 : .13, 2);
      for (let i = 1; i < 5; i++) expect(depth(.3, .42 + i * 3.09 / 6)).toBeCloseTo(.099, 2);
      expect(depth(2.98, 4.45)).toBeCloseTo(1.27, 2);
      expect(depth(0, 5.12)).toBeCloseTo(.954, 2);
      expect(depth(0, 6.46)).toBeGreaterThan(1);
      // At the door the front arch hides the dormer. On the walk
      // across the forecourt a second arch comes up over it.
      const upper = new THREE.Vector3(32.075, 35.5 + 8.16, 109.095).addScaledVector(out, -5.82);
      const visible = (d: number) => {
        const eye = new THREE.Vector3(32.075, 35.5 + 2, 109.095).addScaledVector(out, d);
        const ray = new THREE.Raycaster(eye, upper.clone().sub(eye).normalize());
        return ray.intersectObject(mesh)[0]?.distance - d;
      };
      expect(visible(15)).toBeLessThan(1);
      expect(visible(36)).toBeGreaterThan(4);
      expect(visible(36)).toBeLessThan(7);
    } finally {
      g.dispose(), mat.dispose();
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
    // All pieces, including the hinge tubes, must use the local altitude.
    const pos = control.solids.buffers().attributes.position.array;
    let bottom = Infinity;
    for (let k = 1; k < pos.length; k += 3) bottom = Math.min(bottom, pos[k]);
    expect(bottom).toBeCloseTo(ground(ox, oz) - .45, 4);
    const geometry = geometryOf(control.solids.buffers(), new THREE.Vector3()), material = new THREE.MeshBasicMaterial();
    try {
      const mesh = new THREE.Mesh(geometry, material);
      for (const u of [-8, -5.1, -2.85, 2.85, 5.1, 8]) for (const side of [-1, 1]) {
        const [x, z] = gateAt(u, side), [cx, cz] = gateAt(u, 0);
        const ray = new THREE.Raycaster(new THREE.Vector3(x, ground(ox, oz) + .53, z), new THREE.Vector3(cx - x, 0, cz - z).normalize(), 0, 1);
        expect(ray.intersectObject(mesh)[0]?.distance).toBeCloseTo(Math.abs(u) === 8 ? .8 : .53, 2);
      }
    } finally {
      geometry.dispose(), material.dispose();
    }
    for (const part of gate) {
      expect(Math.abs(part.u) - part.width / 2).toBeGreaterThan(way.wide / 200);
      for (const [x, z] of gateCorners(part)) {
        // Only the west return reaches the rising ground at the old wall.
        expect(Math.abs(ground(x, z) - ground(ox, oz))).toBeLessThan(part.kind === 'wing' && x < .3 ? .07 : .045);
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

  it('meets the old wall on the west and both walking systems recognise the east hedge', () => {
    const sh = current(), lot = sh.tiles[6]!, others = sh.tiles[5]!;
    expect(gyoenRuns(-384, 1152, others)).toBe(others.runs);
    const runs = gyoenRuns(...corner, lot);
    expect(runs).toHaveLength(lot.runs.length + 1);
    const wall = lot.runs.find((r) => r.pts.at(-2) === 0 && r.pts.at(-1) === 11551)!;
    const wing = gateParts(...corner, lot)!.find((p) => p.kind === 'wing' && p.u > 0)!;
    expect(Math.min(...gateCorners(wing).map(([x, z]) => Math.hypot(x, z - wall.pts.at(-1)! / 100)))).toBeLessThan(.13);
    const walk = new Ground(-1, 2, (i, j) => i === -1 && j === 2 ? sh : null, new Streets(decodeRoads(read('roads'))));
    const data = buildNear(sh, 6, () => .3, undefined, undefined, true, true)!;
    const t = { x: corner[0], z: corner[1], data }, closed = new Closed(() => t, () => 36);
    const hedge = runs.at(-1)!.pts;
    for (let i = 2; i < hedge.length; i += 2) {
      const x = t.x + (hedge[i - 2] + hedge[i]) / 200, z = t.z + (hedge[i - 1] + hedge[i + 1]) / 200;
      expect(walk.clear(x - walk.x0, z - walk.z0)).toBeLessThan(-.29);
      expect(closed.at(x, z)).toBe(true);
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
    // Use the walking worker's actual clearance calculation, not
    // just the centres of the half-metre cells of the visual mask.
    let room = Infinity;
    for (const u of [-3.975, -1.4, 0, 1.4, 3.975]) for (let i = -24; i <= 24; i++) {
      const [x, z] = gateAt(u, i / 8);
      room = Math.min(room, data.clear(corner[0] + x - data.x0, corner[1] + z - data.z0));
    }
    expect(room).toBeGreaterThan(.37);
  });

  it('aligns the paving across the two tiles and drapes both 65 mm arcs on the clipped triangles', () => {
    const sh = current(), directions = new Set<string>(), offsets = new Set<number>();
    for (const k of [5, 6]) {
      const { tile, h } = tileOf(sh, k);
      let count = 0;
      layWays({ lay: (_p: number[], uv: number[], _kind: number, _mark: number, _shade: number, lift: number) => {
        if (lift < .8) return;
        expect(Math.floor(uv[3] * 4)).toBe(0);
        offsets.add(lift);
        directions.add(uv.join());
        count++;
      } } as never, tile!);
      layWays({ lay: (_p: number[], uv: number[], _kind: number, _mark: number, _shade: number, lift: number) => {
        if (lift >= .8) expect(Math.floor(uv[3] * 8)).toBe(7);
      } } as never, tile!, true);
      expect(count).toBeGreaterThan(3);
      if (k !== 6) continue;
      const o = model(), layer = new Layer(triangulate(tile!, h), (x, z) => upAt(h, x, z));
      o.drape = (p, lift) => layer.drape(p, lift);
      addGyoenGate(o, tile!, () => 36, true);
      const { attributes, index } = o.low.buffers(), pos = attributes.position.array;
      let area = 0;
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
        const up = (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]);
        area += up / 2;
      }
      expect(area).toBeCloseTo(Math.PI * 2.175 * .065, 2);
    }
    expect(directions.size).toBe(1);
    expect(offsets.size).toBe(2);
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
