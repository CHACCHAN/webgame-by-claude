import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear } from '../city/build';
import { decodeRoads, decodeSheet, SHEET, STAIRS, type Sheet } from '../city/format';
import { tileOf } from '../city/ground';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { addKeio } from '../city/keio';
import { hotelPlane } from '../city/keioHall';
import { isKeio, KEIO_POST, keioScreen, keioWing, oldKeio, openKeio } from '../city/keioPlan';
import { addKeioWing } from '../city/keioWing';
import { addKeioScreen } from '../city/keioPortico';
import { FINE, rasterOf } from '../city/light';
import { BUILT, Ground, Streets } from '../city/people/ground';
import { crownWall } from '../city/treeCanopy';
import { Solids, type Buffers } from '../city/mesh';
import { addMasts, mastsOf, redLamps } from '../city/redlamps';
import { Plane } from '../city/shops';
import { withStations } from '../city/stations';

const read = () => decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_2.bin')));
const hotel = (s: Sheet) => s.tiles[1]!.buildings[8];
const b = hotel(withStations(read()));
const plane = (i: number, j = 0) => {
  const r = b.roofs[i].ring, k = (j * 2 + 2) % r.length;
  const x = r[j * 2] / 100, z = r[j * 2 + 1] / 100, u = r[k] / 100, v = r[k + 1] / 100;
  return new Plane(x, z, u, v, 0, Math.hypot(x - u, z - v));
};

function model(near: boolean) {
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addKeio(o, b, b.ring.map(v => v / 100), near, pack565);
  return { walls: o.walls.buffers(), solids: o.solids.buffers(), stops: o.stops };
}

// Trace a perpendicular ray in the local frame of one elevation. Keep
// only front-facing triangles: an inside-out soffit should fail here.
function visible(parts: Buffers[], f: Plane, u: number, y: number, maxDepth = Infinity) {
  let depth = -Infinity;
  for (const part of parts) {
    const p = part.attributes.position.array;
    const point = (i: number) => {
      const j = part.index[i] * 3, x = p[j] - f.bx, z = p[j + 2] - f.bz;
      return { u: x * f.rx + z * f.rz - u, y: p[j + 1] - y, d: x * f.nx + z * f.nz };
    };
    for (let i = 0; i < part.index.length; i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2);
      const r = b.u * c.y - b.y * c.u, s = c.u * a.y - c.y * a.u, t = a.u * b.y - a.y * b.u;
      const det = r + s + t;
      if (det < 1e-8 || Math.min(r / det, s / det, t / det) < -1e-6) continue;
      const here = (r * a.d + s * b.d + t * c.d) / det;
      if (here <= maxDepth) depth = Math.max(depth, here);
    }
  }
  return depth;
}

describe('Keio Plaza Hotel', () => {
  it('only replaces the hotel on its own survey', () => {
    const sheet = withStations(read());
    expect(sheet.tiles.flatMap(t => t?.buildings.filter(isKeio) ?? [])).toEqual([b]);
    const other = structuredClone(b);
    other.roofs.reverse();
    expect(isKeio(other)).toBe(false);
    expect(sheet.tiles.flatMap(t => t?.buildings.filter(keioScreen) ?? [])).toEqual([sheet.tiles[5]!.buildings[0]]);
    const near = buildNear(sheet, 1, () => .3)!;
    expect(near.stops.length % 6).toBe(0);
  });
  it('preserves the surveyed roofs and the old shop and tree outlines', () => {
    const sheet = read(), old = structuredClone(hotel(sheet));
    openKeio(sheet);
    const changed = hotel(sheet);
    expect(changed).toEqual(b);
    expect(changed.walls.length * 2).toBe(changed.ring.length);
    expect(oldKeio(changed).walls).toEqual(old.walls);
    expect(oldKeio(changed).ring).toEqual(old.ring);
    expect(crownWall(changed)).toEqual(old.ring);
    expect(changed.roofs).toEqual(old.roofs);
    openKeio(sheet);
    expect(changed).toEqual(b);
    const revised = read();
    hotel(revised).roofs[8].ring[0]++;
    openKeio(revised);
    expect(isKeio(hotel(revised))).toBe(false);
    expect(hotel(revised).ring).toEqual(old.ring);
  });
  it('opens the region below the canopy to the light grid and keeps the pier', () => {
    const sheet = read(), initial = structuredClone(sheet), plan = plane(38, 4);
    openKeio(sheet);
    const solid = structuredClone(hotel(sheet)), n = SHEET / FINE;
    for (const bare of [false, true]) {
      const next = rasterOf(sheet, bare), before = rasterOf(initial, bare);
      let changes = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (next[k] === before[k]) continue;
        const x = (i + .5) * FINE - 128 - plan.bx, z = (j + .5) * FINE - plan.bz;
        const u = x * plan.rx + z * plan.rz, d = x * plan.nx + z * plan.nz;
        expect(u).toBeGreaterThan(0);
        expect(u).toBeLessThan(7.05);
        expect(d).toBeGreaterThan(-7.53);
        expect(d).toBeLessThan(0);
        expect(next[k]).toBe(0);
        changes++;
      }
      expect(changes).toBe(11);
    }
    expect(hotel(sheet)).toEqual(solid);
  });
  it('sets back the physical wall, with a separate square post for cars and walkers', () => {
    const sheet = withStations(read());
    const streets = new Streets(decodeRoads(gunzipSync(readFileSync('public/city/shinjuku/roads.bin'))));
    const ground = new Ground(-3, 2, (i, j) => i === -3 && j === 2 ? sheet : null, streets);
    const plan = plane(38, 4), tile = buildNear(sheet, 1, () => .3)!;
    const inside = (u: number, d: number) =>
      ground.kindAt(plan.x(u, d) - 1408 - ground.x0, plan.z(u, d) + 1024 - ground.z0) === BUILT;
    expect(inside(1.05, -1.85)).toBe(true);
    expect(inside(5, -8)).toBe(true);
    expect(inside(7.7, -4)).toBe(true);
    for (const [u, d] of [[3, -3], [3, -6.6], [6, -6.1], [.1, -1.84], [.9, -1], [.9, -2.9]]) expect(inside(u, d)).toBe(false);
    const stops = new Set<string>();
    for (let k = 0; k < tile.stops.length; k += 6) stops.add(Array.from(tile.stops.subarray(k, k + 4), x => Math.round(100 * x)).join('/'));
    for (const ring of [b.ring, KEIO_POST]) for (let i = 0; i < ring.length; i += 2)
      expect(stops.has([0, 1, 2, 3].map(j => ring[(i + j) % ring.length]).join('/'))).toBe(true);
    const old = hotel(read());
    expect(stops.has(old.ring.slice(32, 36).join('/'))).toBe(false);
    expect(stops.has(old.ring.slice(34, 38).join('/'))).toBe(false);
  });
  it('uses the four separate low wings and keeps their survey walls', () => {
    const sheet = withStations(read());
    const wings = sheet.tiles.flatMap(t => t?.buildings.filter(b => keioWing(b) || keioScreen(b)) ?? []);
    expect(wings.map(b => keioWing(b) ?? 'screen')).toEqual(['west', 'east', 'terrace', 'screen']);
    for (const w of wings) for (const near of [true, false]) {
      const plan = keioWing(w), ring = w.ring.map(t => t / 100);
      const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
      if (plan) addKeioWing(plan, o, w, ring, near, pack565, tileOf(sheet, plan === 'west' ? 0 : plan === 'east' ? 1 : 4).h);
      else addKeioScreen(o, w, ring, near, pack565);
      expect(o.solids.buffers().attributes.position.array.every(Number.isFinite)).toBe(true);
      const stops = o.stops.filter((_, j) => j % 6 < 2);
      expect(stops).toEqual(near ? ring : []);
    }
  });
  it('carries the sides of the subway entrance over the falling pavement', () => {
    const sheet = withStations(read()), p = sheet.tiles[5]!.props[1];
    const t = buildNear(sheet, 5, () => .3)!;
    const x = p.x / 100, z = p.z / 100, s = Math.sin(p.a * Math.PI / 128), c = Math.cos(p.a * Math.PI / 128);
    const L = STAIRS.long, R = STAIRS.wide / 2, u = x + L * s, v = z + L * c;
    const left = new Plane(u, v, x, z, 0, L), right = new Plane(x, z, u, v, 0, L);
    const back = new Plane(u + R * c, v - R * s, u - R * c, v + R * s, 0, 2 * R);
    for (const y of [38.79, 39.32, 39.5, 40.2]) {
      expect(visible([t.tall], left, 5.12, y, R + .11)).toBeCloseTo(R + .09, 3);
      expect(visible([t.tall], right, L - 5.12, y, R + .11)).toBeCloseTo(R + .09, 3);
      expect(visible([t.tall], back, R, y, .12)).toBeCloseTo(.09, 3);
    }
    const after = t.stops;
    // An unrecognised survey must not acquire the support or its stops.
    const other = withStations(read());
    other.tiles[5]!.props[1].x++;
    const before = buildNear(other, 5, () => .3)!.stops;
    expect(after.length - before.length).toBe(18);
    let count = 0;
    for (let i = 0; i < after.length; i += 6) {
      if (Math.abs(after[i + 5] - 40.311) > .001) continue;
      expect(after[i + 4]).toBeLessThan(38.24);
      const a = after[i] - x, b = after[i + 1] - z, d = after[i + 2] - x, e = after[i + 3] - z;
      expect(Math.abs(a * c - b * s)).toBeCloseTo(R, 3);
      expect(Math.abs(d * c - e * s)).toBeCloseTo(R, 3);
      expect(Math.max(a * s + b * c, d * s + e * c)).toBeCloseTo(L, 3);
      count++;
    }
    expect(count).toBe(3);
  });
  it('keeps each set of lamps on its own roof', () => {
    const out: number[] = [];
    redLamps(b, out, -1408, 1024);
    const top = out.filter((_, i) => i % 4 === 1 && out[i] > 165);
    expect(top.sort((a, b) => a - b)).toEqual([165.92, 165.92, 165.92, 165.92, 171.5,
      203.42, 203.42, 203.42, 203.42, 209.45, 209.45, 214.01]);
    const mast = new Solids();
    addMasts(mast, b);
    const lamps = mast.buffers();
    for (let i = 0; i < out.length; i += 4) {
      if (out[i + 1] < 165) continue;
      const x = out[i] + 1408, z = out[i + 2] - 1024;
      const ray = new Plane(x + 1, z, x, z, 0, 1);
      expect(visible([lamps], ray, 0, out[i + 1])).toBeCloseTo(.085, 3);
    }
    for (const m of mastsOf(b)) {
      const k = out.indexOf(m.y1 + .06);
      expect(out[k - 1]).toBe(m.x - 1408);
      expect(out[k + 1]).toBe(m.z + 1024);
    }
  });
  for (const near of [true, false]) it('matches the two sections and the landing at ' + (near ? 'street' : 'district') + ' range', () => {
    const { walls, solids, stops } = model(near);
    for (const buf of [walls, solids]) {
      const p = buf.attributes.position.array;
      expect(p.every(Number.isFinite)).toBe(true);
      expect(buf.index.every(i => 3 * i + 2 < p.length)).toBe(true);
    }
    expect(stops).toHaveLength(near ? 3 * (b.ring.length + KEIO_POST.length) : 0);
    const parts = [walls, solids];
    const east = plane(38, 4), end = plane(38, 5);
    expect(visible(parts, east, 1.05, 41.2)).toBeCloseTo(-1.36, 2);
    expect(visible(parts, east, 4, 41.2)).toBeCloseTo(-7.45, 1);
    expect(visible(parts, end, 3.51, 41.2)).toBeCloseTo(-6.96, 1);
    expect(visible(parts, end, 3.51, 48.1)).toBeCloseTo(0, 2);
    for (const i of [57,32,2,22]) {
      const f = plane(i), main = i === 57 || i === 32, gap = main ? 11.4 : f.L / 5;
      for (let k = -2; k <= 2; k++) {
        const u = f.L / 2 + gap * k;
        expect(visible([walls], f, u + .85, 113)).toBeCloseTo(0, 3);
        expect(visible([walls], f, u + gap / 2 - .19, 113)).toBe(-Infinity);
        expect(visible(parts, f, u + gap / 2 - .19, 113)).toBeCloseTo(main ? .37 : .18, 2);
      }
      expect(visible(parts, f, f.L / 2 + .85, main ? 202.9 : 165.5)).toBeCloseTo(0, 3);
    }
    const outline = b.ring.map(t => t / 100);
    const corner = hotelPlane(outline, 22), step = hotelPlane(outline, 30);
    expect(visible(parts, corner, corner.L / 2, 55.37)).toBeCloseTo(.068, 3);
    expect(visible(parts, corner, corner.L / 2, 59.51)).toBeCloseTo(0, 3);
    // Look into the 30 cm recess from its mouth. An unbounded ray
    // here also hits the far north wall 90 m along the same line.
    expect(visible(parts, step, step.L / 2, 49.09, .3)).toBeCloseTo(0, 3);
    for (const f of [plane(20, 3), plane(31, 6)]) {
      const green = visible([solids], f, f.L / 2, 61.19);
      expect(green).toBeGreaterThan(-.69);
      expect(green).toBeLessThan(-.52);
      expect(visible([solids], f, 1.4, 61.19)).toBeLessThan(-1.62);
    }
    const north = plane(45);
    expect(visible(parts, north, north.L / 2, 61.69)).toBeCloseTo(1.595, 3);
    expect(visible(parts, north, north.L / 2, 63.18)).toBeCloseTo(.015, 3);
    const south = plane(5, 6);
    expect(visible(parts, south, south.L / 2, 73)).toBeCloseTo(1.68, 3);
    expect(visible(parts, south, south.L / 2, 74.19)).toBeCloseTo(0, 3);
  });
});
