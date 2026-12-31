import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSheet, KIND, SHEET, TILE, type Building } from '../city/format';
import { tileOf } from '../city/ground';
import { addBuilding, Walls, type HouseOut } from '../city/houses';
import { FINE, rasterOf } from '../city/light';
import { isLTower, lTowerSides } from '../city/lTowerPlan';
import { edge } from '../city/lTowerSkin';
import { Solids, type Buffers } from '../city/mesh';
import { redLamps } from '../city/redlamps';
import type { Plane } from '../city/shops';
import { withStations } from '../city/stations';

const dir = 'public/city/shinjuku';
const unpack = (name: string) => decodeSheet(gunzipSync(readFileSync(dir + '/' + name)));
const sheet = withStations(unpack('-3_1.bin'));
const { tile, h } = tileOf(sheet, 11), building = tile!.buildings[16];

// Change a single height of the small sloping roof. This selects the
// old pieces without changing any wall or ground-floor parameters.
const ordinary = structuredClone(building);
ordinary.roofs[29].y[1]++;
const build = (b: Building, near: boolean) => {
  const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), names: new Map(),
    glows: [], stops: [], corner: [-1152, 768] };
  const ground = { kind: () => KIND.lot, y: (x: number, z: number) => h.at(x * 100, z * 100) / 100 };
  addBuilding(out, b, h, .3, near ? ground : null);
  return out;
};

// Slice a facade along one of its uprights. Use the face winding to
// discard back faces and compare the outermost depths on either mesh.
function trace(mesh: Buffers, f: Plane, u: number, reach = .05) {
  const p = mesh.attributes.position.array, ix = mesh.index;
  const along = (k: number) => (p[k] - f.bx) * f.rx + (p[k + 2] - f.bz) * f.rz;
  const depth = (k: number) => (p[k] - f.bx) * f.nx + (p[k + 2] - f.bz) * f.nz;
  const lines: number[][] = [];
  for (let i = 0; i < ix.length; i += 3) {
    const a = 3 * ix[i], b = 3 * ix[i + 1], c = 3 * ix[i + 2];
    const forward = (along(b) - along(a)) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (along(c) - along(a));
    if (forward <= 1e-6) continue;
    let lo = 0, hi = 0, back = 0, front = 0;
    for (let j = 0; j < 3; j++) {
      const v = 3 * ix[i + j], w = 3 * ix[i + (j + 1) % 3];
      if ((along(v) > u) === (along(w) > u)) continue;
      const t = (u - along(v)) / (along(w) - along(v));
      const y = p[v + 1] + t * (p[w + 1] - p[v + 1]), d = depth(v) + t * (depth(w) - depth(v));
      if (along(w) > u) { lo = y; back = d; }
      else { hi = y; front = d; }
    }
    if (hi > lo) lines.push([lo, hi, back, (front - back) / (hi - lo)]);
  }
  return (y: number) => {
    let max = -Infinity;
    for (const [lo, hi, start, slope] of lines) {
      if (y < lo || y > hi) continue;
      const d = start + slope * (y - lo);
      if (d <= reach) max = Math.max(max, d);
    }
    return max;
  };
}

describe('Shinjuku L Tower', () => {
  it('recognises just the one survey with its two steps and east entrance', () => {
    const found: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!/^-?\d+_-?\d+\.bin$/.test(name)) continue;
      unpack(name).tiles.forEach((t, i) => t?.buildings.forEach((b, j) => {
        if (isLTower(b)) found.push(name + '/' + i + '/' + j);
      }));
    }
    expect(found).toEqual(['-3_1.bin/11/16']);
    expect(isLTower(ordinary)).toBe(false);
    expect(isLTower({ ...building, storeys: 30 })).toBe(false);
    for (const [i, j] of [[17, 3], [21, 0], [5, 1], [25, 22], [25, 23], [27, 7], [28, 3], [29, 1], [4, 3]]) {
      const changed = structuredClone(building);
      changed.roofs[i].ring[2 * j]++;
      expect(isLTower(changed)).toBe(false);
    }
  });

  it('keeps the rooms, their light, and every barrier in order', () => {
    const old = build(ordinary, true), next = build(building, true);
    expect(next.stops).toHaveLength(24 * 6);
    expect(next.names.size).toBe(15);
    expect(next.glows).toHaveLength(195);
    expect(next.stops).toEqual(old.stops);
    expect(next.names).toEqual(old.names);
    expect(next.glows).toEqual(old.glows);
    expect(build(building, false).stops).toHaveLength(0);
  });

  it('fills only the fifteen missing terrace cells and the entrance canopy, preserving neighbouring roofs', () => {
    const survey = (b: Building) => ({ ...sheet, tiles: sheet.tiles.map((t, i) =>
      i === 11 && t ? { ...t, buildings: t.buildings.map(p => p === building ? b : p) } : t) });
    const short = structuredClone(building);
    short.storeys--; // select the ordinary roof without changing its slope
    const expected = [[-11, 63], [-9, 63], [-7, 63], [-35, 117], [-33, 117], [-31, 117], [-29, 117],
      [-27, 117], [-25, 117], [-37, 119], [-35, 119], [-33, 119], [-31, 119], [-29, 119], [-27, 119]];
    const n = SHEET / FINE, cell = ([x, z]: number[]) => Math.floor((3 * TILE + x) / FINE) + n * Math.floor((2 * TILE + z) / FINE);
    const canopy = [[53, 103], [53, 105], [53, 107]].map(cell);
    for (const bare of [false, true]) {
      const before = rasterOf(survey(short), bare), after = rasterOf(sheet, bare), changed = [];
      for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) {
        expect(before[i]).toBeCloseTo(canopy.includes(i) ? 44.3 : 38.5, 4);
        expect(after[i]).toBeCloseTo(canopy.includes(i) ? 48.83 : 44.3, 4);
        changed.push(i);
      }
      expect(changed).toEqual(expected.map(cell).concat(canopy).sort((a, b) => a - b));
      const adjacent = survey(building);
      adjacent.tiles[11]!.buildings.unshift({ ...ordinary, roofs: [], ring: [-1200, 6200, -1000, 6200, -1000, 6400, -1200, 6400] });
      expect(rasterOf(adjacent, bare)[cell(expected[0])]).toBe(93);
    }
  });

  it.each([false, true])('keeps the windows aligned around every return, near = %s', near => {
    const out = build(building, near), walls = out.walls.buffers(), solids = out.solids.buffers();
    let count = 0;
    for (const { from, to, low, top } of lTowerSides(building)) {
      const f = edge(from, to), u = f.L * .427;
      const glass = trace(walls, f, u), panel = trace(solids, f, u);
      for (let i = 0; i < 27; i++) {
        const centre = 52.79 + 3.735 * i;
        if (centre < low + .84 || centre > top - .84) continue;
        for (const dy of [-.63, 0, .63]) {
          expect(glass(centre + dy)).toBeCloseTo(-.105, 4);
          expect(panel(centre + dy)).toBeLessThan(-.106);
        }
        expect(panel(centre - .65)).toBeCloseTo(0, 4);
        expect(panel(centre + .65)).toBeCloseTo(0, 4);
        count++;
      }
      expect(panel(top - .37)).toBeCloseTo(0, 4);
    }
    expect(count).toBeGreaterThan(300);
  });

  it.each([false, true])('joins the angled glass bay to its roof, near = %s', near => {
    const out = build(building, near), walls = out.walls.buffers(), solids = out.solids.buffers();
    // These four wall edges meet the west tip of the two roof pieces.
    for (const [roof, side, left, right] of [[4, 1, 51.7, 51.7], [29, 0, 48.4, 51.7],
      [29, 1, 51.7, 48.4], [4, 3, 51.7, 51.7]]) {
      const r = building.roofs[roof].ring, i = side * 2, j = (i + 2) % r.length;
      const f = edge([r[i] / 100, r[i + 1] / 100], [r[j] / 100, r[j + 1] / 100]);
      for (const fraction of [.13, .61, .91]) {
        const glass = trace(walls, f, f.L * fraction), metal = trace(solids, f, f.L * fraction);
        expect(glass(46.5)).toBeCloseTo(-.078, 4);
        expect(metal(46.5)).toBeLessThan(-.08);
        expect(metal(44.55)).toBeCloseTo(0, 4);
        const top = left + fraction * (right - left);
        for (const y of [47.9, top - .35, top - .015]) expect(metal(y)).toBeCloseTo(0, 4);
        if (roof === 4) expect(metal(top + .02)).toBeLessThan(-.08);
        else {
          // Above either sloping edge, the first return is the sheet
          // of the roof climbing from the common tip to its third point.
          const h = (j + 2) % r.length;
          const x = r[h] / 100 - f.bx, z = r[h + 1] / 100 - f.bz;
          const run = x * f.nx + z * f.nz;
          const rise = 51.7 - left - (right - left) * (x * f.rx + z * f.rz) / f.L;
          expect(metal(top + .02)).toBeCloseTo(.02 * run / rise, 4);
        }
      }
    }
  });

  it('puts three aluminium seams over the five mullions at the east end', () => {
    const out = build(building, true), m = out.solids.buffers();
    const { from, to } = lTowerSides(building)[11], f = edge(from, to);
    // Widths on KL01 are in pixels from the left corner. The joint at
    // 40 px (and its neighbour at 105 px) stops at the edge of the pane.
    for (const pixel of [6.5, 71.3, 136.1]) {
      const metal = trace(m, f, f.L * pixel / 162);
      expect(metal(149.9)).toBeCloseTo(.024, 4);
      expect(metal(156)).toBeCloseTo(.024, 4);
    }
    for (const pixel of [38.9, 103.7]) expect(trace(m, f, f.L * pixel / 162)(156)).toBeCloseTo(0, 4);
  });

  it.each([false, true])('ends the west glass at the street floor and caps the sill, near = %s', near => {
    const out = build(building, near), walls = out.walls.buffers(), solids = out.solids.buffers();
    // The fold at the right of elt-foot and the adjacent side.
    for (const f of [edge([-22.57, 116.45], [-17.72, 111.69]), edge([-17.72, 111.69], [-18.42, 101.21])]) {
      const glass = trace(walls, f, f.L * .47), trim = trace(solids, f, f.L * .47);
      expect(glass(38.4)).toBeLessThan(-.09);
      expect(trim(39.22)).toBeCloseTo(0, 4);
      expect(glass(40.95)).toBeCloseTo(-.087, 4);
      expect(trim(40.95)).toBeLessThan(-.09);
    }
  });

  it('stops the atrium posts at the sides of the eight glazed door panels', () => {
    const out = build(building, true), solids = out.solids.buffers(), walls = out.walls.buffers();
    const f = edge([50.98, 89.29], [52.69, 114.73]), centre = f.L * .504, step = 5.47 / 4;
    for (let i = -4; i < 4; i++) {
      const left = centre + i * step;
      const stile = trace(solids, f, left + .025, 1.2);
      expect(stile(45.8)).toBeGreaterThan(.15);
      for (const t of [.18, .32, .52, .66, .81]) {
        const u = left + step * t;
        const metal = trace(solids, f, u, 1.2), glass = trace(walls, f, u, 1.2);
        expect(metal(46.4)).toBeLessThan(.06);
        expect(glass(46.4)).toBeCloseTo(.064, 4);
        expect(metal(47.08)).toBeLessThan(.06);
      }
    }
  });

  it.each([false, true])('covers every 2 m roof sample including both low strips, near = %s', near => {
    const roof = rasterOf({ ...sheet, tiles: sheet.tiles.map((t, i) =>
      i === 11 && t ? { ...t, buildings: [building] } : null) });
    const surface = new Float32Array(roof.length), n = SHEET / FINE;
    const m = build(building, near).solids.buffers(), p = m.attributes.position.array;
    // Scan only the grid cells touched by each upward-facing triangle.
    for (let i = 0; i < m.index.length; i += 3) {
      const a = m.index[i] * 3, b = m.index[i + 1] * 3, c = m.index[i + 2] * 3;
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], ex = p[c] - p[a], ez = p[c + 2] - p[a + 2];
      const area = dz * ex - dx * ez;
      if (area < .000001) continue;
      const col = (v: number) => Math.floor((3 * TILE + p[v]) / FINE);
      const row = (v: number) => Math.floor((2 * TILE + p[v + 2]) / FINE);
      for (let z = Math.min(row(a), row(b), row(c)); z <= Math.max(row(a), row(b), row(c)); z++)
        for (let x = Math.min(col(a), col(b), col(c)); x <= Math.max(col(a), col(b), col(c)); x++) {
          const u = (x + .5) * FINE - 3 * TILE - p[a], v = (z + .5) * FINE - 2 * TILE - p[a + 2];
          const t = (v * ex - u * ez) / area, s = (u * dz - v * dx) / area;
          if (t < -1e-7 || s < -1e-7 || s + t > 1.0000001) continue;
          const y = p[a + 1] + t * (p[b + 1] - p[a + 1]) + s * (p[c + 1] - p[a + 1]);
          surface[z * n + x] = Math.max(surface[z * n + x], y);
        }
    }
    const wrong = [];
    let total = 0;
    for (let i = 0; i < roof.length; i++) {
      if (!roof[i]) continue;
      total++;
      const x = (i % n + .5) * FINE - 3 * TILE, z = (Math.floor(i / n) + .5) * FINE - 2 * TILE;
      const y = !near && Math.abs(roof[i] - 48.83) < .001 ? 44.3 : roof[i];
      // Only the folded western bay is sloped. A roof cell stores
      // the mean of its three vertices. Glazed ridges rise 93 cm.
      const delta = Math.abs(y - surface[i]);
      if (Math.abs(y - 50.6) < .01 ? surface[i] < 48.399 || surface[i] > 51.701 :
        delta > (near && Math.abs(y - 52.6) < .01 ? .931 : .01)) wrong.push([x, z, y, surface[i]]);
    }
    expect(total).toBe(1077);
    expect(wrong).toEqual([]);
  });

  it('seats all eight existing lamps at both distances', () => {
    const lamps: number[] = [];
    redLamps(building, lamps);
    expect(lamps).toHaveLength(32);
    for (const near of [false, true]) {
      const p = build(building, near).solids.pos.out;
      for (let i = 0; i < lamps.length; i += 4) {
        let close = 0;
        for (let k = 0; k < p.length; k += 3) {
          if (Math.abs(p[k + 1] - lamps[i + 1] + .04) < .001 &&
              Math.hypot(p[k] - lamps[i], p[k + 2] - lamps[i + 2]) < .08) close++;
        }
        expect(close).toBeGreaterThanOrEqual(5);
      }
    }
  });
});
