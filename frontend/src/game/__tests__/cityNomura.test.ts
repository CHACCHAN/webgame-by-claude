import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildNear, buildFar } from '../city/build';
import { decodeSheet, fill, SHEET } from '../city/format';
import { FRONT } from '../city/fronts';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { FINE, rasterOf } from '../city/light';
import { area2, Solids, type Buffers } from '../city/mesh';
import { addNomura } from '../city/nomura';
import { isNomura, NOMURA, nomuraRoofs } from '../city/nomuraPlan';
import { edge } from '../city/nomuraRoof';
import { mastsOf, redLamps } from '../city/redlamps';
import type { Plane } from '../city/shops';
import { withStations } from '../city/stations';

const dir = 'public/city/shinjuku';
const unpack = (name: string) => decodeSheet(gunzipSync(readFileSync(dir + '/' + name)));
const sheet = withStations(unpack('-3_1.bin'));
const building = sheet.tiles[9]!.buildings[0];
const roofs = nomuraRoofs(building);

function build(near: boolean) {
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addNomura(o, building, building.ring.map(v => v / 100), near, pack565);
  return { solids: o.solids.buffers(), walls: o.walls.buffers(), stops: o.stops };
}

// Take a horizontal section through front-facing triangles in coordinates
// along and out of one wall. A missing return or a reversed pane is visible.
function section(pieces: Buffers[], f: Plane, y: number) {
  const spans: number[][] = [];
  for (const { attributes, index } of pieces) {
    const p = attributes.position.array;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      if (y < Math.min(p[a + 1], p[b + 1], p[c + 1]) || y >= Math.max(p[a + 1], p[b + 1], p[c + 1])) continue;
      let x0 = 0, z0 = 0, x1 = 0, z1 = 0;
      for (let j = 0; j < 3; j++) {
        const l = index[i + j] * 3, r = index[i + (j + 1) % 3] * 3;
        const u = p[l + 1], v = p[r + 1];
        if ((u <= y) === (v <= y)) continue;
        const t = (y - u) / (v - u);
        const x = p[l] - f.bx + (p[r] - p[l]) * t, z = p[l + 2] - f.bz + (p[r + 2] - p[l + 2]) * t;
        const along = x * f.rx + z * f.rz, depth = x * f.nx + z * f.nz;
        if (u < v) [x1, z1] = [along, depth];
        else [x0, z0] = [along, depth];
      }
      if (x1 - x0 > 1e-5)
        spans.push([x0, x1, z0, (z1 - z0) / (x1 - x0), attributes.look?.array[index[i] * 4] ?? 0]);
    }
  }
  return (u: number, colour = false) => {
    let depth = -Infinity, red = NaN;
    for (const [l, r, d, slope, value] of spans) {
      const z = d + slope * (u - l);
      if (u >= l && u <= r && z > depth) {
        depth = z;
        red = value;
      }
    }
    return colour ? red : depth;
  };
}

function roofSurface(mesh: Buffers) {
  const p = mesh.attributes.position.array, index = mesh.index;
  const levels = new Set(roofs.flatMap(r => [Math.fround(r.floor), Math.fround(r.top)]));
  const triangles: number[][] = [];
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, height = p[a + 1];
    if (!levels.has(height) || p[b + 1] !== height || p[c + 1] !== height) continue;
    const cross = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[c + 2] - p[a + 2]) * (p[b] - p[a]);
    if (cross <= 0) continue;
    area += cross * .5;
    triangles.push([a, b, c]);
  }
  const heightAt = (x: number, z: number) => {
    const side = (a: number, b: number) =>
      (p[b + 2] - p[a + 2]) * (x - p[a]) - (p[b] - p[a]) * (z - p[a + 2]);
    let h = 0;
    for (const [a, b, c] of triangles)
      if (Math.min(side(a, b), side(b, c), side(c, a)) >= -1e-6) h = Math.max(h, p[a + 1]);
    return h;
  };
  return { area, heightAt };
}

describe('Shinjuku Nomura Building', () => {
  it('guards the surveyed outline and wells, matching exactly one building in the pack', () => {
    const found: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!/^-?\d+_-?\d+\.bin$/.test(name)) continue;
      unpack(name).tiles.forEach((t, i) => t?.buildings.forEach((b, j) => {
        if (isNomura(b)) found.push(name + '/' + i + '/' + j);
      }));
    }
    expect(found).toEqual(['-3_1.bin/9/0']);
    expect(isNomura({ ...building, storeys: 49 })).toBe(false);
    for (const index of [2, 14, 18, 25, 27]) {
      const changed = structuredClone(building);
      changed.roofs[index].ring[2]--;
      expect(isNomura(changed)).toBe(false);
    }
    for (const i of [0, 3, 8, 15, 19, 20, 24]) {
      const moved = structuredClone(building);
      moved.roofs[i].ring[i === 19 ? 6 : 4]++;
      expect(isNomura(moved)).toBe(false);
    }
  });

  it('retains all sixteen old barriers in order and does not duplicate them at distance', () => {
    const expected = [], p = building.ring;
    for (let i = 0; i < p.length; i += 2) {
      for (let j = 0; j < 4; j++) expected.push(p[(i + j) % p.length] / 100);
      expected.push(28.9, 172.9);
    }
    const tile = buildNear(sheet, 9, () => .3)!;
    expect(tile.stops.slice(0, expected.length)).toEqual(new Float32Array(expected));
    expect(build(false).stops).toHaveLength(0);
  });

  it('fills only the four gaps and never lowers a neighbouring roof', () => {
    const n = SHEET / FINE, footprint = new Set<number>();
    fill(building.ring, FINE, n, n, (i, j) => footprint.add(i + j * n), .01, 128, 256);
    expect(footprint.size).toBe(485);
    const previous = structuredClone(sheet);
    previous.tiles[9]!.buildings[0].town = 0;
    const without = structuredClone(sheet), alone = structuredClone(sheet);
    without.tiles[9]!.buildings.shift();
    for (const t of alone.tiles) if (t) t.buildings = t.buildings.filter(isNomura);
    const overlap = { ...building, roofs: [], town: 0, height: 2350 };
    const first = structuredClone(sheet), last = structuredClone(sheet);
    first.tiles[9]!.buildings.unshift(overlap);
    last.tiles[9]!.buildings.push(overlap);
    for (const bare of [false, true]) {
      const old = rasterOf(previous, bare), now = rasterOf(sheet, bare), tower = rasterOf(alone, bare);
      const others = rasterOf(without, bare), a = rasterOf(first, bare), b = rasterOf(last, bare);
      const changed: number[][] = [];
      for (let k = 0; k < now.length; k++) {
        if (now[k] !== Math.max(others[k], tower[k])) throw Error('lost roof at ' + k);
        if (!footprint.has(k)) {
          if (old[k] !== now[k] || tower[k]) throw Error('outside footprint at ' + k);
          continue;
        }
        if (a[k] !== Math.fround(265.1) || b[k] !== a[k]) throw Error('overlap at ' + k);
        if (old[k] === now[k]) continue;
        changed.push([k % n * FINE + 1 - 128, Math.floor(k / n) * FINE + 1 - 256,
                      Math.round(old[k] * 10), Math.round(now[k] * 10)]);
      }
      expect(changed).toEqual([[85, -15, 326, 2191], [91, -13, 326, 2191],
                              [69, 25, 326, 2420], [79, 33, 326, 2191]]);
    }
  });

  for (const near of [false, true]) {
    const { walls, solids } = build(near), label = near ? 'near' : 'far';
    it('covers the full footprint with upward roof faces ' + label, () => {
      const ground = area2(building.ring) / 20000;
      expect(ground).toBeCloseTo(1941.5108, 3);
      const surface = roofSurface(solids);
      expect(Math.abs(surface.area - ground)).toBeLessThan(.02);
      const n = SHEET / FINE, grid = rasterOf(sheet);
      fill(building.ring, FINE, n, n, (x, z) => {
        const top = surface.heightAt(x * FINE + 1 - 128, z * FINE + 1 - 256);
        if (top !== grid[x + z * n]) throw Error('roof and shade disagree at ' + x + ',' + z);
      }, .01, 128, 256);
    });

    it('keeps 34 columns on the sides and 6 per end wing ' + label, () => {
      for (const roof of roofs.slice(0, 2)) for (const i of [0, 2, 4]) {
        const f = edge(roof.outline, i), count = i === 2 ? 34 : 6, pitch = f.L / count;
        const window = section([walls, solids], f, 72.8), panel = section([walls, solids], f, 74.13);
        for (let j = 0; j < count; j++) {
          const u = (j + .5) * pitch;
          expect(window(u)).toBeCloseTo(-.239, 3);
          expect(window(u + pitch * .35)).toBeCloseTo(-.239, 3);
          expect(window(u + pitch * .38)).toBeGreaterThan(-.05);
          expect(panel(u)).toBeCloseTo(-.153, 3);
        }
      }
    });

    it('aligns the upper and lower glazing with the 41 measured rows ' + label, () => {
      for (const roof of roofs.slice(0, 2)) {
        const f = edge(roof.outline, 2), x = f.L / 2 + f.L / 68;
        const glass = (y: number) => section([walls, solids], f, y)(x);
        for (let i = 0; i < 41; i++) {
          const y = 72.8 + 3.69 * i;
          expect(glass(y)).toBeCloseTo(-.239, 3);
          expect(glass(y + 1.008)).toBeCloseTo(-.239, 3);
          expect(glass(y + 1.046)).toBeCloseTo(-.153, 3);
        }
        for (const y of [225.62, 229.86, 234.14, 237.7]) expect(glass(y)).toBeCloseTo(-.239, 3);
      }
    });

    it('pairs the long elevation bays above each recessed stone base ' + label, () => {
      for (const roof of roofs.slice(0, 2)) {
        const f = edge(roof.outline, 2), base = section([walls, solids], f, 37.2);
        for (let i = 1; i < 17; i++) {
          const x = i * f.L / 17;
          expect(base(x)).toBeGreaterThan(-.01);
          expect(base(x - f.L / 68)).toBeCloseTo(-.54, 3);
          expect(base(x + f.L / 68)).toBeCloseTo(-.54, 3);
        }
      }
    });

    it('keeps the core slots dark with no glazing ' + label, () => {
      for (const f of [edge(roofs[2].outline, 5), edge(roofs[3].outline, 2)]) {
        const solid = section([solids], f, 107.52), pane = section([walls], f, 107.52);
        for (const x of [.29, .71]) {
          expect(solid(f.L * x)).toBeLessThan(-.11);
          expect(pane(f.L * x)).toBeLessThan(-10);
        }
        expect(solid(f.L * .5)).toBeCloseTo(0, 3);
      }
    });
  }

  it('preserves the mean tone of the core when the individual blades disappear', () => {
    const near = build(true).solids, far = build(false).solids;
    const f = edge(roofs[2].outline, 5), x = f.L * .29;
    const tone = (m: Buffers, y: number) => section([m], f, y)(x, true);
    const distant = tone(far, 54.8);
    expect(tone(near, 80.2)).toBe(distant);
    const pitch = 3.69 / 20;
    let previous = Infinity;
    for (let i = 0; i < 9; i++) {
      const start = 43.96 + i * 3.69;
      let contrast = 0;
      for (let j = 0; j < 20; j++) {
        const blade = tone(near, start + pitch * (j + .2)), behind = tone(near, start + pitch * (j + .7));
        expect(blade).toBeGreaterThan(behind);
        expect(Math.abs(blade * .4 + behind * .6 - distant)).toBeLessThan(1);
        contrast += blade - behind;
      }
      expect(contrast).toBeLessThanOrEqual(previous);
      previous = contrast;
    }
  });

  it('keeps the public floors, office rows and lamps across the streaming boundary', () => {
    const near = buildNear(sheet, 9, () => .3)!, far = buildFar(sheet, () => .3);
    const panes = (m: Buffers, dx: number, dz: number) => {
      const { face, position } = m.attributes, p = position.array, info = face.array, found: number[] = [];
      for (let i = 0; i < info.length; i += 4) {
        if (info[i] !== FRONT.curtain) continue;
        if (![2140, 2240, 2340, 2740, 2840, 2940].some(n => info[i + 1] >= n && info[i + 1] <= n + 63)) continue;
        const k = i / 4 * 3, x = p[k] - dx, z = p[k + 2] - dz;
        if (Math.hypot(x - 82.5, z - 6.4) > 33) continue;
        found.push(x, p[k + 1], z, info[i + 1], info[i + 2] % 512, info[i + 3] % 128);
      }
      return found;
    };
    const close = panes(near.walls, 0, 0), distant = panes(far.walls, 128, 256);
    expect(close).toHaveLength(58 * 4 * 6);
    expect(distant).toHaveLength(close.length);
    expect(Math.max(...close.map((x, i) => Math.abs(distant[i] - x)))).toBeLessThan(.00003);
    expect(mastsOf(building)).toEqual([]);
    const lights: number[] = [];
    redLamps(building, lights, 128, 256);
    expect(lights).toHaveLength(24 * 4);
    expect(lights.filter((y, i) => i % 4 === 1 && y === NOMURA.eaves + .24)).toHaveLength(4);
    expect(lights.filter((y, i) => i % 4 === 1 && y === NOMURA.plant + .24)).toHaveLength(4);
    for (let i = 0; i < lights.length; i += 4) {
      const x = Math.fround(lights[i]), y = Math.fround(lights[i + 1]), z = Math.fround(lights[i + 2]);
      expect(far.reds.some((v, j) => !(j % 4) && v === x && far.reds[j + 1] === y && far.reds[j + 2] === z)).toBe(true);
    }
  });
});
