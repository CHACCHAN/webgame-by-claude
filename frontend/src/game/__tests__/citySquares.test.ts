import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { geometryOf } from '../city/CityStream';
import { RASTER, buildNear, latticeAt } from '../city/build';
import { FORMAT, GLYPH_SIZE, KIND, PER, PROP, SHEET, TILE, USE, decodeRoads, decodeSheet, type Border, type Building, type Sheet } from '../city/format';
import { heading } from '../city/people/ground';
import { openRoof } from '../city/roofPlan';
import { cellsOf, signCell, signUv } from '../city/signs';
import { addHoardings, addNoses, hoarded } from '../city/squares';
import { CROSSED, HEDGES, PAINTED, STATIONS, WAITING, WRITTEN, onSquare, placeOf, queueOf, postsOf, stationBodies, withStations } from '../city/stations';
import { Walls, type HouseOut } from '../city/houses';
import { eastStair } from '../city/eastStation';
import { Solids, STUFF, Wires } from '../city/mesh';
import type { StreetOut } from '../city/street';
import { CLOSED, NIGHT, TOWN } from '../city/traffic/fleet';
import { BUS, STAND, STEEP, park, rank } from '../city/traffic/parking';
import { weave, type Spot } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';

const PACK = new URL('../../../public/city/shinjuku/', import.meta.url).pathname, packed = existsSync(`${PACK}index.json`);
const sheets = new Map<string, Sheet>();
const sheetAt = (x: number, z: number) => {
  const n = `${Math.floor(x / SHEET)}_${Math.floor(z / SHEET)}`;
  if (!sheets.has(n)) sheets.set(n, withStations(decodeSheet(new Uint8Array(gunzipSync(readFileSync(`${PACK}${n}.bin`))))));
  return sheets.get(n)!;
};
const near = new Map<string, NonNullable<ReturnType<typeof buildNear>>>();
const tileAt = (x: number, z: number) => {
  const i = Math.floor(x / TILE), j = Math.floor(z / TILE), key = `${i}_${j}`, s = sheetAt(x, z);
  if (!near.has(key)) near.set(key, buildNear(s, (j - s.j * PER) * PER + (i - s.i * PER), () => 0.6, undefined, undefined, true, true)!);
  return near.get(key)!;
};
const kindAt = (x: number, z: number) => {
  const t = tileAt(x, z), i = Math.floor(((x - Math.floor(x / TILE) * TILE) / TILE) * RASTER), j = Math.floor(((z - Math.floor(z / TILE) * TILE) / TILE) * RASTER);
  return t.kinds[j * RASTER + i] & 127;
};
const inside = (ring: readonly number[], x: number, z: number) => {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if (ring[i + 1] > z !== ring[j + 1] > z && x < ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) odd = !odd;
  return odd;
};
const FOOT = [KIND.pavement, KIND.tarred, KIND.tiled, KIND.lot, KIND.island] as number[];

describe('roofs on posts', () => {
  const house = (w: number, d: number, more: Partial<Building> = {}): Building => ({ use: USE.other, storeys: 1, height: 36, base: 100, build: 1, town: 0, ring: [0, 0, 100 * w, 0, 100 * w, 100 * d, 0, 100 * d], roofs: [], walls: Array.from({ length: 4 }, () => ({ gap: 6, street: 0, set: 0 })), ...more }) as unknown as Building;
  const roof = (b: Building) => openRoof(b, b.ring.map((v) => v / 100), (b.ring[2] * b.ring[5]) / 1e4);
  it('are what the survey draws long, narrow and low, and nothing else', () => {
    expect(roof(house(50, 2.6))).toMatchObject({ w: 50, d: 2.6 });
    expect(roof(house(2.6, 50))).toMatchObject({ w: 50, d: 2.6 });
    for (const b of [house(50, 2.6, { use: USE.house }), house(50, 2.6, { storeys: 2 }), house(50, 2.6, { height: 80 }), house(9, 2), house(14, 5), house(12, 4)]) expect(roof(b)).toBeNull();
  });
});

describe('hoardings', () => {
  const edge = (left: number, right: number, long: number): Border => ({ left, right, closed: false, pts: [0, 0, 100 * long, 0] });
  const out = (): StreetOut => ({ tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [], plates: [] }, lamps: [], posts: [] });
  it('stand round a site, inside its edge, where somebody walks or drives by', () => {
    expect([edge(KIND.site, KIND.pavement, 20), edge(KIND.road, KIND.site, 20), edge(KIND.site, KIND.lot, 20), edge(KIND.site, KIND.road, 3), edge(KIND.pavement, KIND.road, 20)].map(hoarded)).toEqual([true, true, false, false, false]);
    // (a → b runs along +x: its left is −z)
    for (const [b, side] of [[edge(KIND.site, KIND.pavement, 20), -1], [edge(KIND.pavement, KIND.site, 20), 1]] as const) {
      const o = out(), stops: number[] = [];
      addHoardings(o, [b], () => 5, stops);
      expect(stops.length % 6).toBe(0);
      expect(stops.length).toBeGreaterThan(6);
      let long = 0;
      for (let i = 0; i < stops.length; i += 6) {
        expect(stops[i + 1] * side).toBeGreaterThan(0);
        expect(Math.abs(stops[i + 1])).toBeLessThan(0.3);
        // (what is outside lies on the left of each)
        expect(Math.sign(stops[i + 2] - stops[i])).toBe(side);
        expect([stops[i + 4], stops[i + 5]]).toEqual([4.6, 8]);
        long += Math.abs(stops[i + 2] - stops[i]);
      }
      expect(long).toBeCloseTo(20, 1);
    }
  });
  it('leave the front of a house open that stands in the lot', () => {
    const stops: number[] = [];
    // (its front runs 1 m behind the edge, from 6 m to 14 m along it)
    addHoardings(out(), [edge(KIND.pavement, KIND.site, 20)], () => 5, stops, [[600, 100, 1400, 100, 1400, 900, 600, 900]]);
    const spans: number[][] = [];
    for (let i = 0; i < stops.length; i += 6) spans.push([stops[i], stops[i + 2]].sort((a, b) => a - b));
    expect(spans.length).toBe(2);
    for (const [a, b] of spans) expect(b <= 6.01 || a >= 13.99).toBe(true);
  });
});

describe.skipIf(!packed)('the squares before the stations', () => {
  it('have their canopies at the foot of a wall, their posts on ground one walks on', () => {
    expect(JSON.parse(readFileSync(`${PACK}index.json`, 'utf8')).format).toBe(FORMAT);
    for (const s of STATIONS) {
      expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1, 3);
      const walls: number[] = [];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const sheet = sheetAt(s.x + di * TILE, s.z + dj * TILE), i = Math.floor(s.x / TILE) + di - sheet.i * PER, j = Math.floor(s.z / TILE) + dj - sheet.j * PER, t = sheet.tiles[j * PER + i];
        for (const b of t?.buildings ?? []) for (let k = 0, n = b.ring.length / 2; k < n; k++) {
          const q = (k + 1) % n, X = (sheet.i * PER + i) * TILE, Z = (sheet.j * PER + j) * TILE, ax = X + b.ring[2 * k] / 100, az = Z + b.ring[2 * k + 1] / 100, ex = X + b.ring[2 * q] / 100 - ax, ez = Z + b.ring[2 * q + 1] / 100 - az, L = Math.hypot(ex, ez), f = ((s.x - ax) * ex + (s.z - az) * ez) / L;
          if (f < 0 || f > L) continue;
          // (seen from outside the wall runs from b to a)
          if (Math.abs((s.x - ax) * ez - (s.z - az) * ex) / L < 0.4 && (-ex * s.dx - ez * s.dz) / L > 0.999) walls.push(L);
        }
      }
      expect(Math.max(0, ...walls), s.name).toBeGreaterThan(s.long - 0.5);
      for (const u of postsOf(s)) expect(FOOT, `${s.name} ${u}`).toContain(kindAt(...placeOf(s, u, s.deep - 0.4)));
      expect(onSquare(s.x, s.z) || Math.hypot(s.x - s.open[0], s.z - s.open[1]) < s.open[2] + 5).toBe(true);
    }
  });
  it('aligns the station screen to the measured east wall, with 45 continuous courses of fins on the left', () => {
    const s = STATIONS.find((s) => s.name === 'east')!;
    const x = Math.floor(s.x / TILE) * TILE, z = Math.floor(s.z / TILE) * TILE;
    const { solids, walls } = tileAt(s.x, s.z), pos = solids.attributes.position.array, levels = new Set<number>();
    for (let k = 0; k < pos.length; k += 3) {
      const a = pos[k] + x - s.x, b = pos[k + 2] + z - s.z;
      const u = a * s.dx + b * s.dz, v = b * s.dx - a * s.dz;
      if (Math.abs(u + 13.47) < 0.04 && Math.abs(v - 0.62) < 0.07 && pos[k + 1] > 46)
        levels.add(Math.round(pos[k + 1] * 1000));
    }
    const edges = [...levels].sort((a, b) => a - b);
    expect(edges).toHaveLength(2 * 45);
    for (let i = 0; i < edges.length; i += 2) {
      expect(edges[i + 1] - edges[i]).toBeCloseTo(106, 0);
      if (i) expect(edges[i] - edges[i - 2]).toBeCloseTo(500, 0);
    }
    // The square advertisement sits in its own opening (no fin across it).
    const p = walls.attributes.position.array;
    const corners: number[][] = [];
    for (let k = 0; k < p.length; k += 3) {
      const a = p[k] + x - s.x, b = p[k + 2] + z - s.z;
      const u = a * s.dx + b * s.dz, v = b * s.dx - a * s.dz;
      if (Math.abs(v - 0.52) < 0.06 && Math.abs(u - 2.2) < 5.1 && p[k + 1] > 49.4 && p[k + 1] < 59.6)
        corners.push([u, p[k + 1]]);
    }
    expect(corners).toHaveLength(4);
    const span = (i: number) => Math.max(...corners.map((p) => p[i])) - Math.min(...corners.map((p) => p[i]));
    expect(span(0)).toBeCloseTo(10, 1);
    expect(span(1)).toBeCloseTo(10, 1);
  });

  it('joins the strokes without folds and carries the fine roof rails in the line batch', () => {
    const s = STATIONS.find((s) => s.name === 'east')!, { solids, tall, wires } = tileAt(s.x, s.z);
    const x = Math.floor(s.x / TILE) * TILE, z = Math.floor(s.z / TILE) * TILE;
    const rails = wires.attributes.position.array;
    let posts = 0, runs = 0;
    for (let i = 0; i < rails.length; i += 12) {
      const v = (rails[i + 2] + z - s.z) * s.dx - (rails[i] + x - s.x) * s.dz;
      if (rails[i + 1] < 70.90 || Math.abs(v + 0.43) > 0.06) continue;
      if (rails[i + 1] === rails[i + 7]) runs++;
      else posts++;
    }
    expect([posts, runs]).toEqual([10, 5]);

    // At each bend, both triangles in the stroke must still point out
    // towards the square, including the short bevels in 駅 and S.
    for (const [batch, depth, base] of [[solids, 0.945, 65], [tall, 0.49, 45]] as const) {
      const p = batch.attributes.position.array, ix = batch.index;
      const v = (i: number) => (p[i + 2] + z - s.z) * s.dx - (p[i] + x - s.x) * s.dz;
      let count = 0;
      for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i] * 3;
        if (p[a + 1] < base || p[a + 1] > base + 3.2 || Math.abs(v(a) - depth + 0.027) > 0.034) continue;
        const b = ix[i + 1] * 3, c = ix[i + 2] * 3;
        if (Math.abs(v(b) - v(a)) > 0.01 || Math.abs(v(c) - v(a)) > 0.01) continue;
        const along = (i: number) => (p[i] - p[a]) * s.dx + (p[i + 2] - p[a + 2]) * s.dz;
        expect(along(b) * (p[c + 1] - p[a + 1]) - along(c) * (p[b + 1] - p[a + 1])).toBeGreaterThan(0);
        count++;
      }
      expect(count).toBeGreaterThan(50);
    }
  });

  it('shows the six lit panes through the fins, with the painted letters further out', () => {
    const s = STATIONS.find((s) => s.name === 'east')!, { solids, tall, walls } = tileAt(s.x, s.z);
    const corner = new Vector3(Math.floor(s.x / TILE) * TILE, 0, Math.floor(s.z / TILE) * TILE);
    const material = new MeshBasicMaterial();
    const metal = new Mesh(geometryOf(solids, new Vector3()), material);
    const room = new Mesh(geometryOf(tall, new Vector3()), material);
    const building = new Mesh(geometryOf(walls, new Vector3()), material);
    const ray = (u: number, y: number) => {
      const [x, z] = placeOf(s, u - 13.47, 1.2);
      const origin = new Vector3(x, 37.3 + y, z).sub(corner);
      return new Raycaster(origin, new Vector3(s.dz, 0, -s.dx).normalize(), 0, 2)
        .intersectObjects([room, metal, building], false)[0];
    };
    for (let i = 0; i < 6; i++) {
      const u = 10.33 + 1.64 * i, gap = ray(u, 26.80), blade = ray(u, 27.05);
      expect(gap.object).toBe(room);
      expect(tall.attributes.look.array[gap.face!.a * 4 + 3]).toBe(STUFF.board);
      expect(blade.object).toBe(metal);
      expect(gap.distance - blade.distance).toBeCloseTo(0.436, 2);
    }
    const first = ray(3.17, 29.4);
    expect(first.object).toBe(metal);
    expect(first.distance).toBeLessThan(0.32);
    // The outer roof is 1.3 m above the height used for the building
    // as a whole. Its parapet used to show generic windows at the top.
    for (const u of [1, 14.5, 29.6, 34.9]) {
      for (const y of [32.35, 33.55, 34.05]) expect(ray(u, y).object).toBe(metal);
      expect(ray(u, 34.2)).toBeUndefined();
    }
    for (const u of [4.12, 16.55, 22.69]) expect(ray(u, 36.8).object).toBe(metal);
    metal.geometry.dispose();
    room.geometry.dispose();
    building.geometry.dispose();
    material.dispose();
  });

  it('puts the green strokes of all three station letters in the lit street batch', () => {
    const s = STATIONS.find((s) => s.name === 'east')!;
    const x = Math.floor(s.x / TILE) * TILE, z = Math.floor(s.z / TILE) * TILE;
    const { position, look } = tileAt(s.x, s.z).tall.attributes;
    const strokes = [0, 0, 0], p = position.array;
    for (let i = 0; i < p.length / 3; i++) {
      if (look.array[4 * i + 3] !== STUFF.board) continue;
      const a = p[3 * i] + x - s.x, b = p[3 * i + 2] + z - s.z;
      const u = a * s.dx + b * s.dz, v = b * s.dx - a * s.dz;
      if (Math.abs(v - 0.47) > 0.06 || Math.abs(p[3 * i + 1] - 46.36) > 0.9) continue;
      const letter = 1 + Math.round((u - 2.21) / 1.96);
      if (letter >= 0 && letter < 3) strokes[letter]++;
    }
    for (const count of strokes) expect(count).toBeGreaterThan(4 * 10);
  });

  it('uses the measured stair outline alone, retaining exactly the four surveyed collision edges', () => {
    const s = STATIONS.find((s) => s.name === 'east')!, [cx, cz] = placeOf(s, -2.35, 22.525);
    const x = Math.floor(cx / TILE) * TILE, z = Math.floor(cz / TILE) * TILE;
    const out: HouseOut = { solids: new Solids(), low: new Solids(), walls: new Walls(), stops: [], names: new Map(), glows: [], corner: [x, z] };
    const sheet = sheetAt(cx, cz), tile = sheet.tiles[x / TILE - sheet.i * PER + (z / TILE - sheet.j * PER) * PER]!;
    const candidates = tile.buildings.filter((b) => eastStair(out, b.ring.map((u) => u / 100), b.base / 10, b.height / 10));
    expect(candidates).toHaveLength(1);
    expect(out.stops).toHaveLength(24);
    expect(out.solids.count).toBeGreaterThan(100);
    const stairs = candidates[0], p = stairs.ring.map((u) => u / 100);
    // Storeys in the painted directory must match the floors printed
    // on its sixteen plates, even if the shop atlas is rearranged.
    const wall = out.walls.wall.out, pos = out.walls.pos.out, tenants = [0, 0, 0, 0];
    const ids = new Set<number>(), signs = Array.from({ length: cellsOf('N') }, (_, id) => signUv('N', id));
    for (let v = 0; v < out.walls.count; v += 4) {
      const i = 4 * v, tile = signs.findIndex(([u0, v0, u1, v1]) =>
        wall[i] === u0 && wall[i + 1] === v0 && wall[i + 8] === u1 && wall[i + 9] === v1);
      if (tile < 0) continue;
      const y = pos[3 * v + 1] - stairs.base / 10, floor = 1 + Math.round(y / 0.523);
      expect(signCell('N', tile).floor).toBe(floor);
      ids.add(tile);
      tenants[floor - 1]++;
    }
    expect(ids.size).toBe(16);
    expect(tenants).toEqual([4, 4, 4, 4]);
    expect(eastStair(out, p.map((v, i) => i & 1 ? v : v + 1), stairs.base / 10, stairs.height / 10)).toBe(false);
    expect(eastStair(out, p, stairs.base / 10, 4)).toBe(false);
    const { stops } = tileAt(cx, cz);
    let found = 0;
    for (let i = 0; i < stops.length; i += 6)
      if ([0, 6, 12, 18].some((o) => out.stops.slice(o, o + 6).every((v, k) => Math.abs(stops[i + k] - v) < 0.0001))) found++;
    expect(found).toBe(4);
  });
  it('shows all sixteen treads below grade but keeps the collision mesh continuous', () => {
    const s = STATIONS.find((s) => s.name === 'east')!, [cx, cz] = placeOf(s, -2.35, 22.525);
    const x = Math.floor(cx / TILE) * TILE, z = Math.floor(cz / TILE) * TILE;
    const { ground, solids, points, solid } = tileAt(cx, cz);
    const at = (u: number, v: number) => new Vector3(cx - x + s.dx * u - s.dz * v, 38.5, cz - z + s.dz * u + s.dx * v);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const ray = new Raycaster(at(0, 0), new Vector3(0, -1, 0), 0, 6);
    const paving = new Mesh(geometryOf(ground, at(0, 0)), material);
    const terrain = new Mesh(geometryOf({ attributes: ground.attributes, index: ground.index.slice(-solid) }, at(0, 0)), material);
    const stairs = new Mesh(geometryOf(solids, at(0, 0)), material);
    expect(ground.drawIndex).toBeDefined();
    expect(ground.index.subarray(ground.index.length - solid).every((i) => i < points)).toBe(true);
    expect(tileAt(s.x, s.z).ground.drawIndex).toBeUndefined();
    for (const u of [-2.34, -0.52, 1.26, 2.21]) {
      let last = 0;
      for (let i = 0; i < 16; i++) {
        ray.ray.origin.copy(at(u, 2.46 - (i + 0.5) * 0.305));
        expect(ray.intersectObject(terrain).length).toBeGreaterThan(0);
        expect(ray.intersectObject(paving)).toHaveLength(0);
        const hit = ray.intersectObject(stairs)[0];
        expect(hit).toBeDefined();
        if (i) expect(last - hit.point.y).toBeCloseTo(0.158, 3);
        last = hit.point.y;
      }
      for (const v of [-3.09, 2.70, 3.60]) {
        ray.ray.origin.copy(at(u, v));
        const surface = ray.intersectObject(paving)[0], contact = ray.intersectObject(terrain)[0];
        expect(surface.point.y).toBeCloseTo(contact.point.y, 2);
      }
    }
    material.dispose();
    for (const m of [paving, terrain, stairs]) m.geometry.dispose();
  });
  it('carries the east forecourt across the tile boundary and stops at the kerb and planters', () => {
    const s = STATIONS.find((s) => s.name === 'east')!, angle = Math.atan2(s.dz, s.dx);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 5);
    const check = (u: number, v: number, style?: number) => {
      const [x, z] = placeOf(s, u, v), { ground, points, solid } = tileAt(x, z);
      const at = new Vector3(x - Math.floor(x / TILE) * TILE, 39.6, z - Math.floor(z / TILE) * TILE);
      const mesh = new Mesh(geometryOf(ground, at), material);
      ray.ray.origin.copy(at);
      const hits = ray.intersectObject(mesh), { area, at: uv } = ground.attributes;
      const laid = hits.filter((p) => {
        const i = p.face!.a;
        return i >= points && area.array[4 * i] === KIND.tiled && Math.abs(uv.array[2 * i] - angle) < 1e-5;
      });
      if (style === undefined) {
        expect(laid).toHaveLength(0);
      } else {
        expect(laid[0]).toBe(hits[0]);
        // An edge clipped for the staircase can give a ground triangle
        // new vertices. Trace the original contact surface separately.
        const road = new Mesh(geometryOf({ attributes: ground.attributes, index: ground.index.slice(-solid) }, at), material);
        const top = laid[0], under = ray.intersectObject(road)[0];
        expect(under).toBeDefined();
        expect(hits.some((p) => Math.abs(p.point.y - under.point.y) < 1e-5)).toBe(true);
        expect(uv.array[top.face!.a * 2 + 1]).toBe((style + 0.5) / 8);
        expect(top.point.y - under.point.y).toBeCloseTo(style ? 0.0018 : 0.0044, 4);
        road.geometry.dispose();
      }
      mesh.geometry.dispose();
    };
    for (const side of [-0.08, 0.08]) for (const u of [-6.85, -6.35]) {
      const boundary = (Math.floor(s.z / TILE) * TILE - s.z - u * s.dz) / s.dx;
      check(u, boundary + side, u < -6.5 ? 0 : 4);
    }
    check(-6.35, 27.4, 0);
    check(-6.35, 28.3, 4);
    check(-16.1, 3);
    check(-15.6, 38.2);
    material.dispose();
  });
  it('have nothing on a carriageway or in a wall', () => {
    const wrong: string[] = [];
    for (const s of STATIONS) {
      const raw = decodeSheet(new Uint8Array(gunzipSync(readFileSync(`${PACK}${Math.floor(s.x / SHEET)}_${Math.floor(s.z / SHEET)}.bin`)))), all = sheetAt(s.x, s.z);
      let added = 0;
      all.tiles.forEach((t, k) => {
        const more = t ? t.props.slice(raw.tiles[k]!.props.length) : [];
        added += more.length;
        for (const p of more) {
          const x = (all.i * PER + (k % PER)) * TILE + p.x / 100, z = (all.j * PER + Math.floor(k / PER)) * TILE + p.z / 100, r = p.t === PROP.piece && p.p === 4 ? 0.9 : 0.3, [q, c] = heading(p.a);
          if (p.x < 0 || p.z < 0 || p.x > TILE * 100 || p.z > TILE * 100) wrong.push(`${p.t}/${p.p} out of its tile`);
          for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, 0.3], [0, -0.3]]) if (!FOOT.includes(kindAt(x + c * a + q * b, z - q * a + c * b))) wrong.push(`${p.t}/${p.p} at ${x.toFixed(1)}, ${z.toFixed(1)}: on ${kindAt(x + c * a + q * b, z - q * a + c * b)}`);
          if (t!.buildings.some((b) => inside(b.ring, p.x, p.z))) wrong.push(`${p.t}/${p.p} at ${x.toFixed(1)}, ${z.toFixed(1)}: in a house`);
        }
      });
      expect(added, s.name).toBeGreaterThan(5);
    }
    expect(wrong).toEqual([]);
  });
  it('have the rails for those who queue for a taxi behind the kerb', () => {
    for (const s of STATIONS) for (const [a, b] of queueOf(s, heading)) for (let k = 0; k <= 18; k++) for (const e of [-0.08, 0.08]) {
      const [q, c] = heading(s.taxi[2]), x = a[0] + ((b[0] - a[0]) * k) / 18 + q * e, z = a[1] + ((b[1] - a[1]) * k) / 18 + c * e;
      expect(FOOT, `${s.name} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toContain(kindAt(x, z));
    }
  });
  it('tell those who walk what stands in their way', () => {
    const bodies: number[][] = [];
    stationBodies(heading, (...b) => void bodies.push(b));
    for (const s of STATIONS) for (const u of postsOf(s)) {
      const [x, z] = placeOf(s, u, s.deep - 0.4);
      expect(bodies.some(([ax, az, , , r]) => Math.hypot(ax - x, az - z) < 0.05 && r >= 0.2)).toBe(true);
    }
  });
  it('are drawn: more of it than without', () => {
    for (const s of STATIONS) {
      const t = tileAt(s.x, s.z), X = Math.floor(s.x / TILE) * TILE, Z = Math.floor(s.z / TILE) * TILE, at = placeOf(s, 0, s.deep), p = t.tall.attributes.position.array;
      let n = 0;
      for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] + X - at[0], p[i + 2] + Z - at[1]) < s.long / 2 + 1) n++;
      expect(n, s.name).toBeGreaterThan(200);
    }
  });
});

describe.runIf(packed)('who waits before the stations', () => {
  const half = (bus: number) => { const k = TOWN.find((q) => (bus ? q.heavy?.calls : q.waits))!; return [k.length / 2, k.width / 2]; };
  it('stands on the road along the kerb on its left, level, clear of the others and of the lanes', () => {
    const roads = decodeRoads(new Uint8Array(gunzipSync(readFileSync(`${PACK}roads.bin`)))), web = weave(roads, { closed: CLOSED, nights: NIGHT }), marks = new Marks();
    for (const [x, z] of WAITING) { const s = sheetAt(x, z); marks.add(`${s.i}_${s.j}`, s); }
    const tracks = new Tracks(web, roads, marks), p: Spot = [0, 0, 0, 1];
    for (const [k, [x, z, a, bus]] of WAITING.entries()) {
      const [l, w] = half(bus), s = Math.sin(a), c = Math.cos(a), at = (f: number, r: number): [number, number] => [x + s * f - c * r, z + c * f + s * r], sheet = sheetAt(x, z), high = (f: number, r: number) => { const [u, v] = at(f, r); return latticeAt(sheet.y, u - sheet.i * SHEET, v - sheet.j * SHEET); };
      for (let f = -l; f <= l; f += 0.5) for (const r of [-w, 0, w]) expect(kindAt(...at(f, r)), `${x} ${z}: ${f} ${r}`).toBe(KIND.road);
      // (a step to its left one gets out: a kerb, not more of the road)
      expect([-1, 0, 1].map((f) => kindAt(...at(f, -w - 0.9))).every((q) => q !== KIND.road), `${x} ${z}: its left`).toBe(true);
      expect(Math.max(Math.abs(high(l, 0) - high(-l, 0)) / (2 * l), Math.abs(high(0, w) - high(0, -w)) / (2 * w)), `${x} ${z}: the slope`).toBeLessThan(STEEP);
      for (const [u, v, b, big] of WAITING.slice(0, k)) if (Math.hypot(u - x, v - z) < 14) {
        const ahead = Math.abs((u - x) * s + (v - z) * c), beside = Math.abs((u - x) * c - (v - z) * s), [m, n] = half(big);
        expect(ahead > l + m + 0.5 || beside > w + n + 2, `${x} ${z} and ${u} ${v} (${b})`).toBe(true);
      }
      // whoever drives by has room, a bus too
      for (const r of web.runs) if (Math.hypot(r.from[0] - x, r.from[1] - z) < 400) for (let u = 0; u < r.lanes; u++) for (let m = 0; m < r.length; m += 1) {
        tracks.pose(r.first + u, m, 0, p);
        const f = Math.abs((p[0] - x) * s + (p[1] - z) * c), d = Math.abs((p[0] - x) * c - (p[1] - z) * s);
        if (f < l + 1) expect(d, `${x} ${z}: a lane beside it`).toBeGreaterThan(w + 1.25 + 0.3);
      }
    }
  }, 60000);
  it('has its paint on the tar: letters whole, crossings from kerb to kerb, lines clear of who stands there', () => {
    for (const [g, x, z, a] of WRITTEN) {
      const h = (a / 128) * Math.PI, s = Math.sin(h), c = Math.cos(h), [w, l] = GLYPH_SIZE[g];
      for (const f of [-l / 2, 0, l / 2]) for (const r of [-w / 2, w / 2]) expect(kindAt(x + s * f - c * r, z + c * f + s * r), `${g} at ${x} ${z}`).toBe(KIND.road);
    }
    for (const [x, z, a, w] of CROSSED) {
      const h = (a / 128) * Math.PI, s = Math.sin(h), c = Math.cos(h), side = (r: number) => kindAt(x - c * r, z + s * r);
      for (let r = -w / 2 + 0.6; r < w / 2 - 0.5; r += 0.5) expect(side(r), `${x} ${z}: ${r}`).toBe(KIND.road);
      for (const e of [-1, 1]) expect(FOOT, `${x} ${z}: its end`).toContain(side(e * (w / 2 + 0.7)));
    }
    const under = (x: number, z: number) => WAITING.some(([u, v, b, bus]) => { const [l, w] = half(bus), s = Math.sin(b), c = Math.cos(b); return Math.abs((x - u) * s + (z - v) * c) < l && Math.abs((x - u) * c - (z - v) * s) < w; });
    for (const [, , , pts] of PAINTED) for (let i = 2; i < pts.length; i += 2) for (let t = 0; t <= 1; t += 0.05) {
      const x = pts[i - 2] + (pts[i] - pts[i - 2]) * t, z = pts[i - 1] + (pts[i + 1] - pts[i - 1]) * t;
      expect(kindAt(x, z), `a line at ${x.toFixed(1)} ${z.toFixed(1)}`).toBe(KIND.road), expect(under(x, z), `${x.toFixed(1)} ${z.toFixed(1)}`).toBe(false);
    }
  });
  it('is told with those that stand parked, once taxis wait anywhere', () => {
    const roads = decodeRoads(new Uint8Array(gunzipSync(readFileSync(`${PACK}roads.bin`)))), sheet = sheetAt(-1000, 900), told = () => { const q = park(sheet, roads, []).stands; return Array.from({ length: q.length / STAND }, (_, i) => [...q.subarray(STAND * i, STAND * i + STAND)]).filter((v) => v[3] >= BUS || WAITING.some(([x, z]) => Math.hypot(x - v[0], z - v[1]) < 0.1)); };
    expect(told()).toEqual([]);
    rank(roads, NIGHT);
    const all = told();
    expect(all.filter((v) => v[3] >= BUS)).toHaveLength(WAITING.filter(([x, z, , bus]) => bus && sheetAt(x, z) === sheet).length);
    expect(all.filter((v) => v[3] < BUS && v[3] >= 1 && v[3] < 2)).toHaveLength(WAITING.filter(([x, z, , bus]) => !bus && sheetAt(x, z) === sheet).length);
  });
});

describe.runIf(packed)('the lanes of bars', () => {
  it('give nearly every little house a front, and none where there is no passage before it', () => {
    for (const [x, z, many] of [[-949, 775, 30], [-480, 672, 60]] as const) {
      const s = sheetAt(x, z), rings: number[][] = [], bars: Building[] = [], made: { b: Building; q: number[] }[] = [];
      s.tiles.forEach((t, k) => t?.buildings.forEach((b) => {
        const q = b.ring.map((v, i) => v / 100 + (i & 1 ? s.j * SHEET + Math.floor(k / PER) * TILE : s.i * SHEET + (k % PER) * TILE));
        rings.push(q);
        if (b.lane !== undefined && Math.hypot(q[0] - x, q[1] - z) < 60) bars.push(b), made.push({ b, q });
      }));
      const front = (b: Building, i: number) => b.walls[i].street >= 1 && b.walls[i].set <= 2 && b.walls[i].gap >= 2;
      expect(bars.length).toBeGreaterThan(many);
      expect(bars.every((b) => b.use === USE.shop)).toBe(true);
      expect(bars.filter((b) => b.walls.some((_, i) => front(b, i))).length / bars.length).toBeGreaterThan(0.75);
      for (const { b, q } of made) for (let i = 0; i < b.walls.length; i++) if (front(b, i)) {
        const j = (i + 1) % b.walls.length, dx = q[2 * j] - q[2 * i], dz = q[2 * j + 1] - q[2 * i + 1], L = Math.hypot(dx, dz);
        if (L < 2.3) continue;
        // (one of three places may have a neighbour's corner before it)
        const blocked = [0.3, 0.5, 0.7].filter((t) => rings.some((r) => r !== q && inside(r, q[2 * i] + dx * t + (dz / L) * 0.8, q[2 * i + 1] + dz * t - (dx / L) * 0.8)));
        expect(blocked.length, `${q[2 * i].toFixed(1)} ${q[2 * i + 1].toFixed(1)}`).toBeLessThan(2);
      }
    }
  });
});

describe('the ends of the islands', () => {
  it('carry orange posts on the island, none where its edge runs straight', () => {
    const o = { tall: new Solids(), low: new Solids(), wires: new Wires(), faces: new Walls(), boards: { guides: [], plates: [] }, lamps: [], posts: [] } satisfies StreetOut;
    // a median 40 m long and 2 m wide with round ends, clockwise on the map
    const ring = [[2, 10], [2.6, 9.2], [3, 9], [41, 9], [41.4, 9.2], [42, 10], [41.4, 10.8], [41, 11], [3, 11], [2.6, 10.8]].flat().map((v) => v * 100);
    addNoses(o, [{ left: KIND.road, right: KIND.island, closed: true, pts: ring }], () => 5);
    const p = o.low.buffers().attributes.position.array;
    expect(p.length).toBeGreaterThan(600);
    const seen = [0, 0];
    for (let i = 0; i < p.length; i += 3) {
      expect(p[i] > 2 && p[i] < 42 && p[i + 2] > 9 && p[i + 2] < 11).toBe(true);
      expect(Math.min(p[i] - 2, 42 - p[i])).toBeLessThan(2.6);
      seen[p[i] < 20 ? 0 : 1]++;
    }
    expect(Math.min(...seen)).toBeGreaterThan(100);
    const none = { ...o, low: new Solids() };
    addNoses(none, [{ left: KIND.road, right: KIND.island, closed: false, pts: [0, 0, 1000, 0, 3000, 100] }], () => 5);
    expect(none.low.count).toBe(0);
  });

  it.runIf(packed)('the hedges on the islands stand behind their kerbs', () => {
    for (const [wide, pts] of HEDGES) for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x0, z0, x1, z1] = pts.slice(i, i + 4), l = Math.hypot(x1 - x0, z1 - z0), nx = (z1 - z0) / l, nz = -(x1 - x0) / l;
      expect([Math.floor(x0 / TILE), Math.floor(z0 / TILE)]).toEqual([Math.floor(x1 / TILE), Math.floor(z1 / TILE)]);
      for (let t = 0; t <= 1; t += 0.1) for (const e of [-1, 0, 1]) expect(FOOT, `${x0} ${z0} ${t} ${e}`).toContain(kindAt(x0 + (x1 - x0) * t + e * nx * (wide / 20), z0 + (z1 - z0) * t + e * nz * (wide / 20)));
    }
  });
});
