import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addParts } from '../city/bridges';
import { buildNear, latticeAt } from '../city/build';
import { geometryOf } from '../city/CityStream';
import { decodeRoads, decodeSheet, KIND, PART, PER, SHEET, TILE, type Part } from '../city/format';
import { floorAt, storeys } from '../city/floors';
import { Walls } from '../city/houses';
import { Solids, STUFF } from '../city/mesh';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { omePaint } from '../city/omeLanes';
import { Layer, MARK, paintRoad } from '../city/paving';
import { addOmeGuard } from '../city/omeGuard';
import { DIVIDERS, omePavement, omeWalks } from '../city/omePlan';
import { omePlateUv, type OmePlate } from '../city/signs';
import type { StreetOut } from '../city/street';
import { Ground, Streets } from '../city/people/ground';
import { Ways } from '../city/people/ways';
import { AT, PUT } from '../city/things/kinds';
import { TOWN } from '../city/traffic/fleet';
import { weave } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const PACK = 'public/city/shinjuku', x0 = -8 * TILE, z0 = 5 * TILE;
const bytes = (name: string) => gunzipSync(readFileSync(`${PACK}/${name}.bin`));
const packed = () => decodeSheet(bytes('-2_1'));
const build = (far = false, tile = packed().tiles[PER]!, x = x0) => {
  const out = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [] as number[], glows: [] as number[] };
  const town = omePavement(tile, x, z0);
  const parts = addOmeGuard(out, x, z0, town, storeys(town, [x, z0], 0), far);
  return { ...out, parts };
};

// Retain whole triangles intersecting the rays' bounding box. Casting
// hundreds of rays into every window of the surrounding blocks can
// otherwise take longer than building the street.
function within(mesh: THREE.Mesh, x: number, box: [number, number, number, number, number, number]) {
  const g = mesh.geometry, p = g.getAttribute('position').array, index = g.index!.array, kept: number[] = [];
  const [x1, x2, y1, y2, z1, z2] = box;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    if (Math.max(p[a], p[b], p[c]) + x < x1 || Math.min(p[a], p[b], p[c]) + x > x2
      || Math.max(p[a + 1], p[b + 1], p[c + 1]) < y1 || Math.min(p[a + 1], p[b + 1], p[c + 1]) > y2
      || Math.max(p[a + 2], p[b + 2], p[c + 2]) + z0 < z1 || Math.min(p[a + 2], p[b + 2], p[c + 2]) + z0 > z2) continue;
    kept.push(index[i], index[i + 1], index[i + 2]);
  }
  g.setIndex(kept);
}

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
      if (top < 34) continue; // low kerb fence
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

  it('keeps a continuous strip on both walks with or without the surrounding sheets', () => {
    // The sample grid starts at the beginning of a ring. Loading the
    // adjacent sheets shifts its metre samples by part of a stride.
    const street = new Streets(decodeRoads(bytes('roads')));
    const map = new Map([['-2_1', packed()]]);
    for (const rim of [false, true]) {
      const people = new Ground(-2, 1, (i, j) => {
        const name = i + '_' + j;
        if (rim && !map.has(name) && existsSync(PACK + '/' + name + '.bin')) map.set(name, decodeSheet(bytes(name)));
        return map.get(name) ?? null;
      }, street);
      const ways = new Ways(people, street);
      let clear = Infinity, northCount = 0, southCount = 0;
      for (let j = 0; j < ways.n; j++) {
        const x = people.x0 + ways.x[j], z = people.z0 + ways.z[j];
        if (x >= -942 && x <= -903 && z > 683 && z < 687) northCount++;
        else if (x >= -933 && x <= -891 && Math.abs(z - 728.4 - (x + 933) * 0.237) < 1) southCount++;
        else continue;
        expect(ways.gap(j)).toBe(false);
        for (const d of [ways.a[j], ways.b[j], ways.lo[j], ways.hi[j]]) {
          clear = Math.min(clear, people.clear(ways.x[j] + d * ways.nx[j], ways.z[j] + d * ways.nz[j]));
        }
      }
      expect(northCount).toBeGreaterThan(36);
      expect(southCount).toBeGreaterThan(40);
      expect(clear).toBeGreaterThan(0.3);
    }
  }, 30000);

  it('closes both walks without taking the pavement, also in the distant mesh', () => {
    const sheet = packed(), material = new THREE.MeshBasicMaterial();
    const street = new Streets(decodeRoads(bytes('roads')));
    const people = new Ground(-2, 1, (i, j) => i === -2 && j === 1 ? sheet : null, street);
    let rays = 0, shortest = Infinity, longest = 0, misses = 0, gap = -Infinity;
    for (const k of [PER, PER + 1]) {
      const x = x0 + (k - PER) * TILE, tile = sheet.tiles[k]!;
      const { solids, stops, parts } = build(false, tile, x), far = build(true, tile, x);
      // A pair of loaded trolleys used to cover several prints.
      const loose = buildNear(sheet, k, () => 0.3, undefined, undefined, true, true)!.loose!;
      expect(loose.length).toBeGreaterThan(0);
      for (const { side, from, to } of omeWalks(x, z0, tile)!) {
        const l = Math.hypot(from[0] - to[0], from[1] - to[1]), r = (from[0] - to[0]) / l, s = (from[1] - to[1]) / l;
        for (let i = 0; i < loose.length; i += PUT) {
          const a = x + loose[i + AT.x] - to[0], b = z0 + loose[i + AT.z] - to[1];
          const u = a * r + b * s, d = b * r - a * s;
          if (u > 0 && u < l && d > 0) expect(d).toBeGreaterThan(side === 'north' ? 1.6 : 3.13);
        }
      }
      for (let i = 0; i < stops.length; i += 6) {
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          const a = x + stops[i] + t * (stops[i + 2] - stops[i]), b = z0 + stops[i + 1] + t * (stops[i + 3] - stops[i + 1]);
          gap = Math.max(gap, people.clear(a - people.x0, b - people.z0));
        }
      }
      for (const mesh of [solids, far.solids]) {
        const wall = new THREE.Mesh(geometryOf(mesh.buffers(), new THREE.Vector3()), material);
        for (const { left, right, pts } of tile.borders) {
          if (left !== KIND.road || right !== KIND.pavement) continue;
          for (let i = 2; i < pts.length; i += 2) {
            const n = Math.ceil(Math.abs(pts[i] - pts[i - 2]) / 20);
            for (let j = 0; j < n; j++) {
              const mx = (pts[i - 2] + (pts[i] - pts[i - 2]) * (j + 0.5) / n) / 100;
              const mz = (pts[i - 1] + (pts[i + 1] - pts[i - 1]) * (j + 0.5) / n) / 100;
              const north = z0 + mz < 690;
              if (x + mx < (north ? -941.8 : -933.5) || x + mx > (north ? -903.3 : -891.55)
                || z0 + mz < 683 || z0 + mz > 738.1 || (!north && z0 + mz < 728)) continue;
              for (const h of [32.65, 33.6, 34.45, 35.95]) {
                const ray = new THREE.Raycaster(new THREE.Vector3(mx, h, mz), new THREE.Vector3(0, 0, north ? -1 : 1));
                const hit = ray.intersectObject(wall)[0];
                rays++;
                if (!hit) misses++;
                else {
                  shortest = Math.min(shortest, hit.distance);
                  longest = Math.max(longest, hit.distance);
                }
              }
            }
          }
        }
        wall.geometry.dispose();
      }
      expect(tile.parts.filter((q) => q.t === PART.lamp)).toEqual([]);
      expect(far.parts.filter((q) => q.t === PART.pier || q.t === PART.beam)).toEqual([]);
      expect(parts.filter((q) => q.t === PART.pier || q.t === PART.beam)).toEqual([]);
    }
    material.dispose();
    expect(rays).toBeGreaterThan(3150);
    expect(misses).toBe(0);
    expect(shortest).toBeGreaterThan(1.35);
    expect(longest).toBeLessThan(3.25);
    expect(gap).toBeLessThan(0.001);
  }, 30000);

  it('shows all twenty small prints and four panoramas on the pavement side of the enamel', () => {
    const sheet = packed(), mat = new THREE.MeshBasicMaterial();
    const seen = new Set<string>();
    for (const k of [PER, PER + 1]) {
      const x = x0 + (k - PER) * TILE, tile = sheet.tiles[k]!;
      const { low } = build(false, tile, x);
      const mesh = new THREE.Mesh(geometryOf(low.buffers(), new THREE.Vector3()), mat);
      for (const { side, from, to } of omeWalks(x, z0, tile)!) {
        const right = new THREE.Vector3(from[0] - to[0], 0, from[1] - to[1]), span = right.length();
        right.normalize();
        const inward = new THREE.Vector3(right.z, 0, -right.x);
        const frame = (d: number, h: number) => {
          const eye = new THREE.Vector3(to[0] - x, h, to[1] - z0).addScaledVector(right, d).addScaledVector(inward, -0.5);
          const hit = new THREE.Raycaster(eye, inward, 0, 0.55).intersectObject(mesh)[0];
          expect(Math.abs((hit?.distance ?? Infinity) - 0.451)).toBeLessThan(0.0001);
        };
        if (side === 'north') {
          for (let j = 0; j < 20; j++) {
            const u = span * (j + 0.5) / 20;
            for (const v of [-0.39, 0.12, 0.41]) for (const h of [32.18, 32.87, 33.54]) {
              frame(u + v, h + 0.65 * (1 - u / span) ** 2);
            }
            seen.add('N' + j);
          }
        } else {
          for (const u of k === PER ? [7, 23, 35] : [2]) {
            for (const h of [32.91, 33.44, 34.26]) frame(u, h);
            seen.add('S' + u);
          }
        }
      }
      mesh.geometry.dispose();
    }
    mat.dispose();
    expect(seen.size).toBe(24);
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
    // The square lanterns on the pavement have their own inward panes.
    const road = glows.filter((_, k) => glows[k - k % 15 + 9] === 35.95);
    expect(road.length).toBe(18 * 15);
    expect(glows.length).toBeGreaterThan(45 * 15);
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
        within(mesh, x, [-957, -875, 32, 40, 680, 744]);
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

  it('keeps the actual white tapers and hatching clear of the piers and the swept bus', () => {
    const { sheet, tracks, paths, web } = approaches();
    const original = sheet.tiles.map((t) => structuredClone(t?.lines));
    const seams: Set<string>[] = [], painted: [number, number, number, number, number, number][] = [];
    for (const k of [PER, PER + 1]) {
      const x = x0 + (k - PER) * TILE, { tile, h } = tileOf(sheet, k);
      const t = omePavement(tile!, x, z0);
      const town = { ...t, borders: straightened(t.borders) };
      const m = triangulate(town, h, letDown(town));
      const l = new Layer(m, () => [0, 1, 0]), at = new Set<string>();
      // Re-surveying even just the far end must restore both original tiles.
      const other = structuredClone(sheet);
      other.tiles[PER + 1]!.lines = [];
      expect(omePaint(other, k, t, l)).toBe(t);
      expect(omePaint({ ...sheet, i: -1 }, k, t, l)).toBe(t);
      expect(l.pos).toHaveLength(0);
      const road = omePaint(sheet, k, t, l), fresh = road.lines.filter((q) => !t.lines.includes(q));
      expect(t.lines.filter((q) => !road.lines.includes(q))).toHaveLength(k === PER ? 5 : 1);
      expect(fresh).toHaveLength(k === PER ? 7 : 2);
      // Both arms must reach their common mitre. At the axis of
      // each strip (u = 0) look for a horizontal edge shared by a
      // triangle to the north and one to the south.
      const tips = new Map<string, Set<number>>();
      for (let i = 0; i < l.index.length; i += 3) for (let j = 0; j < 3; j++) {
        const a = l.index[i + j], b = l.index[i + (j + 1) % 3], c = l.index[i + (j + 2) % 3];
        const z = l.pos[3 * a + 2];
        if (Math.abs(l.pos[3 * b + 2] - z) > 1e-7 || l.at[2 * a] * l.at[2 * b] > 0) continue;
        const key = z.toFixed(5);
        if (!tips.has(key)) tips.set(key, new Set());
        tips.get(key)!.add(Math.sign(l.pos[3 * c + 2] - z));
      }
      expect([...tips.values()].filter((v) => v.has(-1) && v.has(1))).toHaveLength(k === PER ? 8 : 4);
      paintRoad(l, { lines: fresh, bars: [], glyphs: [] });
      const X = (i: number) => x + l.pos[3 * i], Z = (i: number) => z0 + l.pos[3 * i + 2];
      for (let i = 0; i < l.index.length; i += 3) {
        const a = l.index[i], b = l.index[i + 1], c = l.index[i + 2];
        painted.push([X(a), Z(a), X(b), Z(b), X(c), Z(c)]);
        for (const j of [a, b, c]) {
          if (Math.abs(X(j) - (x0 + TILE)) < 1e-5) at.add([Z(j), l.pos[3 * j + 1]].map((v) => v.toFixed(4)).join());
        }
      }
      expect(l.area.every((v, i) => i % 4 === 0 ? v === KIND.road : i % 4 !== 1 || v === MARK.white)).toBe(true);
      seams.push(at);
      expect(tile!.lines).toEqual(original[k]);
    }
    expect(seams[0].size).toBeGreaterThanOrEqual(4);
    expect(seams[0]).toEqual(seams[1]);

    // The paint mesh includes two extra cm on either side for the
    // shader. Check that too. The dividing walls are tapered capsules.
    let gap = Infinity, busGap = Infinity, samples = 0;
    for (const [[x, z, r], [a, b, s]] of DIVIDERS) {
      const along = Math.atan2(b - z, a - x), theta = Math.acos((r - s) / Math.hypot(a - x, b - z));
      for (const p of painted) {
        // A separating axis needs to clear both end discs and every
        // vertex. This also clears the entire common tangent between them.
        let d = -Infinity;
        const axis = (u: number, v: number) => {
          const l = Math.hypot(u, v);
          if (!l) return;
          const near = Math.min(u * p[0] + v * p[1], u * p[2] + v * p[3], u * p[4] + v * p[5]);
          d = Math.max(d, Math.min((near - u * x - v * z) / l - r, (near - u * a - v * b) / l - s));
        };
        for (const q of [along - theta, along + theta]) axis(Math.cos(q), Math.sin(q));
        for (let i = 0; i < 6; i += 2) {
          const j = (i + 2) % 6, u = p[i + 1] - p[j + 1], v = p[j] - p[i];
          axis(u, v); axis(-u, -v);
          axis(p[i] - x, p[i + 1] - z); axis(p[i] - a, p[i + 1] - b);
        }
        gap = Math.min(gap, d);
      }
    }
    const bus = TOWN.find(({ id }) => id === 'bus')!, l = bus.length / 2, w = bus.width / 2;
    for (const id of paths) {
      const length = web.length[id], steps = Math.max(1, Math.ceil(length / 0.2));
      for (let i = 0; i <= steps; i++) {
        const [x, z, dx, dz] = tracks.pose(id, length * i / steps, 0, [0, 0, 0, 1]);
        if (x < -967 || x > -882) continue;
        samples++;
        for (const [a, b, c, d, e, f] of painted) {
          if (x < Math.min(a, c, e) - 6 || x > Math.max(a, c, e) + 6 || z < Math.min(b, d, f) - 6 || z > Math.max(b, d, f) + 6) continue;
          // Separating axes of a triangle and the bus rectangle.
          const axis = (u: number, v: number) => {
            const h = Math.hypot(u, v);
            if (!h) return -Infinity;
            const i = u * (a - x) + v * (b - z), j = u * (c - x) + v * (d - z), k = u * (e - x) + v * (f - z);
            return (Math.max(Math.min(i, j, k), -Math.max(i, j, k))
              - l * Math.abs(u * dx + v * dz) - w * Math.abs(v * dx - u * dz)) / h;
          };
          busGap = Math.min(busGap, Math.max(axis(dx, dz), axis(dz, -dx),
            axis(b - d, c - a), axis(d - f, e - c), axis(f - b, a - e)));
        }
      }
    }
    expect(samples).toBeGreaterThan(3000);
    expect(gap).toBeGreaterThan(0.08);
    expect(busGap).toBeGreaterThan(0);
  }, 20000);

  it('clears the body of a city bus on all ten lanes and their connecting turns', () => {
    const { web, tracks, paths, sheet } = approaches();
    const bus = TOWN.find(({ id }) => id === 'bus')!;
    const out = build(false, sheet.tiles[PER]!), { stops, parts } = out, l = bus.length / 2, w = bus.width / 2;
    addParts(out, {} as StreetOut, parts.filter((q) => q.t === PART.girder), () => 0, 0, () => {});
    const meshes = [out.solids, out.low].map((s) =>
      new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), new THREE.MeshBasicMaterial()));
    for (const mesh of meshes) within(mesh, x0, [-946, -896, 30, 40, 682, 743]);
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
