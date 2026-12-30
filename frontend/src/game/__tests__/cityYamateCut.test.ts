import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear, RASTER, rasterOf, STEPS, type NearTile } from '../city/build';
import { CityPhysics } from '../city/CityPhysics';
import { geometryOf, type CityStream, type Near } from '../city/CityStream';
import { storeys } from '../city/floors';
import { decodeRoads, decodeSheet, encodeSheet, KIND, POINTS, type Sheet } from '../city/format';
import { tileOf, triangulate } from '../city/ground';
import { letDown } from '../city/kerbDrops';
import { straightened } from '../city/kerbLines';
import { SHINJUKU } from '../city/shinjuku';
import { withStations } from '../city/stations';
import { CLOSED, NIGHT } from '../city/traffic/fleet';
import { weave, type Run } from '../city/traffic/paths';
import { Marks, Tracks } from '../city/traffic/tracks';
import { fitYamateCut } from '../city/yamateCut';
import { clearYamateLip } from '../city/yamateRamp';
import { Track } from '../track/Track';
import { initRapier } from '../vehicle/PhysicsWorld';

const pack = 'public/city/shinjuku';
const read = (name: string) => gunzipSync(readFileSync(pack + '/' + name + '.bin'));
const raw = () => decodeSheet(read('-4_4'));

describe.runIf(existsSync(pack + '/index.json'))('the two levels below Yamate-dori', () => {
  let sheet: Sheet, city: CityPhysics, data: NearTile, tracks: Tracks, ramp: Run, cut: Run;
  const material = new MeshBasicMaterial();
  const at = (e: number, s: number) => tracks.pose(e, s, 0, [0, 0, 0, 1]);
  beforeAll(async () => {
    await initRapier();
    sheet = withStations(raw());
    const roads = decodeRoads(read('roads')), marks = new Marks();
    marks.add('-4_4', sheet);
    const web = weave(roads, { closed: CLOSED, nights: NIGHT });
    tracks = new Tracks(web, roads, marks);
    cut = web.runs.find(r => r.pieces[0].street === 17913)!;
    ramp = web.runs.find(r => r.pieces[0].street === 17794)!;
    city = new CityPhysics(new Track(SHINJUKU), { land: () => sheet.y, heightAt: () => null } as unknown as CityStream);
    for (const k of [8, 12]) {
      data = buildNear(sheet, k, () => .3)!;
      city.add({ key: '-4_4_' + k, x: -2048, z: 2048 + k * 32, k, sheet: '-4_4', data } as unknown as Near);
    }
  }, 25000);
  afterAll(() => {
    city?.dispose();
    material.dispose();
  });

  it('requires the surveyed walls and shutters together and retains all shared edge heights', () => {
    const a = raw(), before = Buffer.from(encodeSheet(a));
    const t = a.tiles[12]!;
    const heights = a.y.slice();
    fitYamateCut(a);
    const once = Buffer.from(encodeSheet(a));
    expect(once.equals(before)).toBe(false);
    fitYamateCut(a);
    expect(Buffer.from(encodeSheet(a)).equals(once)).toBe(true);
    const { h } = tileOf(a, 12);
    for (const opt of [undefined, { flat: true, fine: 14, coarse: 30 }]) expect(triangulate(t, h, opt).lost).toBe(0);
    const outside = a.y.some((v, i) => v !== heights[i] &&
      (i % POINTS <= 0 || i % POINTS >= 64 || Math.floor(i / POINTS) <= 192 || Math.floor(i / POINTS) >= 256));
    expect(outside).toBe(false);
    for (const f of [0, 1, 2, 3]) {
      const next = raw(), tile = next.tiles[12]!;
      if (f === 0) tile.parts[5].pts[0]++;
      if (f === 1) tile.borders[97].pts[3]++;
      if (f === 2) tile.lines[24].pts[0]++;
      if (f === 3) next.tiles[8]!.borders[219].pts[3]++;
      const bytes = Buffer.from(encodeSheet(next));
      fitYamateCut(next);
      expect(bytes.equals(encodeSheet(next))).toBe(true);
    }
  });

  it('seats each curtain inside its own concrete reveal, also on the distant sheet', () => {
    const far = buildFar(sheet, () => .3, false);
    const length = Math.hypot(10.67, 1.9), dx = 10.67 / length, dz = 1.9 / length;
    for (const [mesh, oz] of [[data.solids, 0], [far.solids, 384]] as const) {
      const body = new Mesh(geometryOf(mesh, new Vector3()), material);
      try {
        for (const [u, y, f] of [[2.8, 29.5, .204], [8.79, 28.25, .204], [6.25, 30.2, .72], [2.2, 32.94, .84]]) {
          const eye = new Vector3(44.05 + u * dx + 3 * dz, y, oz + 72.36 + u * dz - 3 * dx);
          const ray = new Raycaster(eye, new Vector3(-dz, 0, dx), 0, 4);
          expect(ray.intersectObject(body)[0]?.distance).toBeCloseTo(3 - f, 3);
        }
      } finally {
        body.geometry.dispose();
      }
    }
    // Check the barrier in front of the steel at both different levels.
    const spans = [];
    for (let i = 0; i < data.stops.length; i += 6) {
      const [x, z, a, b, y, top] = data.stops.subarray(i, i + 6);
      if (Math.abs(top - 32.59) < .001 && Math.hypot(a - x, b - z) > 3) spans.push([x, z, a, b, y]);
    }
    expect(spans).toHaveLength(2);
    expect(spans[0][4] - spans[1][4]).toBeCloseTo(1.06, 3);
    for (const [x, z, a, b] of spans) for (const [u, v] of [[x, z], [a, b]])
      expect((u - 44.05) * dz - (v - 72.36) * dx).toBeCloseTo(.225, 3);
  });

  it('keeps the signal and three bollards on the pedestrian refuge', () => {
    for (const [x, z] of [[43.45, 79], [43.75, 77.78], [43.99, 76.61], [44.23, 75.43]]) {
      expect(city.kindAt(x - 2048, z + 2432)).toBe(KIND.pavement);
      const y = city.surface(x - 2048, z + 2432, 40)!;
      expect(y).toBeGreaterThan(32.65);
      expect(y).toBeLessThan(33.35);
    }
    // In the old surface the last row before the hedge was still
    // down in the cut. Check both the physics and the sheet used
    // for the distant pavement, including the row at z = 82 m.
    const { h } = tileOf(sheet, 12);
    for (let x = 45; x <= 49; x++) {
      let prev: number | undefined;
      for (let z = 76; z <= 83; z += .25) {
        const y = city.surface(x - 2048, z + 2432, 40)!;
        expect(h.at(x * 100, z * 100)).toBeGreaterThan(3275);
        expect(y).toBeGreaterThan(32.8);
        if (prev !== undefined) expect(Math.abs(y - prev)).toBeLessThan(.055);
        prev = y;
      }
    }
    expect(city.kindAt(-2002, 2518)).toBe(KIND.green);
    expect(city.kindAt(-2002, 2524)).toBe(KIND.road);
  });

  it('joins both copings and their collision walls at the tile seam', () => {
    const upper = buildNear(sheet, 8, () => .3)!;
    for (const [x, y] of [[65.08, 34.20], [76.25, 34.91]]) {
      const walls: number[] = [];
      for (const [t, z, gap] of [[data, 0, .002], [upper, 128, -.002]] as const) {
        const sign = x < 70 ? -1 : 1;
        const body = new Mesh(geometryOf(t.solids, new Vector3()), material);
        try {
          const eye = new Vector3(x + sign * .2, y + 1, z + gap);
          const ray = new Raycaster(eye, new Vector3(0, -1, 0), 0, 1);
          expect(ray.intersectObject(body)[0]?.distance).toBeCloseTo(.44, 3);
        } finally {
          body.geometry.dispose();
        }
        for (let i = 0; i < t.stops.length; i += 6) {
          const [a, b, c, d, low, high] = t.stops.subarray(i, i + 6);
          if (low >= y + .25 || high <= y + 1.4) continue;
          for (const [u, v] of [[a, b], [c, d]]) {
            if (v === z && (u - x) * sign > .35 && (u - x) * sign < .45) walls.push(u);
          }
        }
      }
      expect(walls).toHaveLength(2);
      expect(walls[1]).toBe(walls[0]);
    }
  });

  it('keeps the bus on the one uphill lane, centred between the retaining wall and the median', () => {
    expect(cut.lanes).toBe(1);
    expect(cut.pieces[0].skip).toBe(13);
    let cross = 0, change = 0, gap = Infinity, prev: number | undefined;
    for (let i = 0; i <= 256; i++) {
      const [x, z, dx, dz] = at(cut.first, i / 4);
      const wheel = (w: number) => city.surface(x - dz * w, z + dx * w, 40)!;
      const left = wheel(-1.075), right = wheel(1.075);
      if (left == null || right == null) throw Error('unsupported ramp');
      cross = Math.max(cross, Math.abs(left - right));
      if (prev !== undefined) change = Math.max(change, Math.abs(left - prev));
      prev = left;
      // Distance from the middle of the lane to either side at body height.
      const t = data.stops;
      for (let j = 0; j < t.length; j += 6) {
        if (t[j + 4] > left + .6 || t[j + 5] < left + .6) continue;
        const u = t[j] - 2048 - x, v = t[j + 1] + 2432 - z;
        const a = t[j + 2] - t[j], b = t[j + 3] - t[j + 1];
        const f = Math.max(0, Math.min(1, -(u * a + v * b) / (a * a + b * b || 1)));
        gap = Math.min(gap, Math.hypot(u + a * f, v + b * f));
      }
    }
    expect(cross).toBeLessThan(.08);
    expect(change).toBeLessThan(.05);
    expect(gap).toBeGreaterThan(2.2);
    expect(gap).toBeLessThan(3);
  });

  it('lets the car, bus and scooter roll onto the first deck cells without a step', () => {
    // On the last ground cells the extended deck used to raise the
    // right wheel by 6 cm within a single suspension step.
    for (const offset of [-1.075, -.76, -.21, 0, .21, .76, 1.075]) {
      let jump = 0, last: number | null = null;
      for (let k = -200; k <= 140; k++) {
        const [x, z, dx, dz] = k < 0 ? at(cut.first, cut.length + k / 40) : at(ramp.first, k / 40);
        const y = city.surface(x - offset * dz, z + offset * dx, 38);
        if (y === null || y < 34.3 || y > 35.1) throw Error('missing ramp joint');
        if (last !== null) jump = Math.max(jump, Math.abs(y - last));
        last = y;
      }
      expect(jump, 'wheel at ' + offset).toBeLessThan(.012);
    }
  });

  it('clears only the void over deck 8 with the old or the seated viaduct end', () => {
    const survey = withStations(raw()), { tile, h } = tileOf(survey, 8);
    const road = { ...tile!, borders: straightened(tile!.borders) };
    const corner: [number,number] = [-2048,2304], floors = storeys(road,corner,0);
    const edge = floors.find(f => f.floor.id === 8)!.floor.borders[4];
    const { kinds } = rasterOf(triangulate(road,h,letDown(road)),h);
    const test = (x: number) => {
      edge.pts[0] = x;
      const cells = kinds.slice();
      clearYamateLip(corner,tile!.borders,floors,cells,RASTER,STEPS);
      return Array.from(cells.keys()).filter(i => cells[i] !== kinds[i])
        .map(i => [i,kinds[i],cells[i]]);
    };
    expect(edge.pts[0]).toBe(8417);
    const cleared = test(8417);
    expect(cleared).toHaveLength(30);
    expect(cleared.every(([,a,b]) => a === (KIND.void | STEPS) && b === KIND.void)).toBe(true);
    expect(test(8418)).toEqual(cleared);
    expect(test(8416)).toEqual([]);
    expect(test(8419)).toEqual([]);
    edge.pts[2]++;
    expect(test(8417)).toEqual([]);
  });

  it('keeps the short joint straight and clears the high cell by the left wheel', () => {
    const [u, v, dx, dz] = at(cut.first, cut.length);
    const [a, b, ex, ez] = at(ramp.first, 0);
    expect(ramp.lanes).toBe(1);
    expect(Math.hypot(u - a, v - b)).toBeLessThan(.06);
    expect(dx * ex + dz * ez).toBeGreaterThan(.995);
    // The city bus sees a 65 cm step when this area of the open
    // ground mistakenly borrows the adjacent surface street.
    const x = -1973.007, z = 2401.49;
    expect(city.kindAt(x, z)).toBe(KIND.void);
    expect(city.heightAt(x, z, 36.3)).toBeNull();
    expect(city.surface(x, z, 36.3)).toBeCloseTo(34.877, 2);
  });
});
