import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFar, buildNear } from '../city/build';
import { CENTER, addChuoWall, centerLevel, chuoTower } from '../city/chuo';
import { MITSUI, mitsuiLevel } from '../city/chuoMitsui';
import { addPavilionEaves, isChuoPavilion } from '../city/chuoPavilion';
import { addMasts, mastsOf, redLamps } from '../city/redlamps';
import { decodeSheet, PER, TILE, type Building, type Sheet } from '../city/format';
import { FRONT } from '../city/fronts';
import { Walls, pack565, type HouseOut } from '../city/houses';
import { Solids, type Buffers } from '../city/mesh';
import { Plane } from '../city/shops';

const dir = 'public/city/shinjuku';
const read = (name: string) => decodeSheet(gunzipSync(readFileSync(dir + '/' + name)));

function elevation(tower: Building, side: number, near: boolean) {
  const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  const r = tower.ring.map(v => v / 100), j = 2 * side, k = (j + 2) % r.length;
  const f = new Plane(r[j], r[j + 1], r[k], r[k + 1], tower.base / 10, Math.hypot(r[j] - r[k], r[j + 1] - r[k + 1]));
  addChuoWall(chuoTower(tower)!, { out, f, side, start: -1.2, near, code: pack565 });
  return { walls: out.walls.buffers(), solids: out.solids.buffers(), f };
}

// Include both triangles of every panel, even if they share one normal.
function measure(block: Buffers, f: Plane) {
  const p = block.attributes.position.array, n = block.attributes.normal.array, index = block.index;
  let worst = 1, narrowest = Infinity, projection = 0, atGround = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
    const ex = p[c] - p[a], ey = p[c + 1] - p[a + 1], ez = p[c + 2] - p[a + 2];
    const x = dy * ez - dz * ey, y = dz * ex - dx * ez, z = dx * ey - dy * ex;
    const length = Math.hypot(x, y, z), o = 4 * index[i];
    narrowest = Math.min(narrowest, length);
    worst = Math.min(worst, (x * n[o] + y * n[o + 1] + z * n[o + 2]) / (127 * length));
  }
  for (let j = 0; j < p.length; j += 3) {
    const d = (p[j] - f.bx) * f.nx + (p[j + 2] - f.bz) * f.nz;
    projection = Math.max(projection, d);
    if (p[j + 1] - f.zero < 4.5) atGround = Math.max(atGround, Math.abs(d));
  }
  expect(worst).toBeGreaterThan(0.985);
  expect(narrowest).toBeGreaterThan(0.0003);
  return { projection, atGround };
}

function windowCorners(walls: Buffers, dx = 0, dz = 0) {
  const { position, face, grid } = walls.attributes, p = position.array, a = [];
  for (let i = 0; i < face.array.length; i += 4) {
    if (face.array[i] !== FRONT.curtain || grid.array[i + 3] !== pack565('#282830')) continue;
    const j = (3 * i) / 4;
    if (Math.abs(walls.attributes.wall.array[i + 2] - CENTER.width) > 0.0001) continue;
    a.push([p[j] - dx, p[j + 1], p[j + 2] - dz]);
  }
  return a;
}

describe.skipIf(!existsSync(dir + '/index.json'))('the towers by Higashi-dori', () => {
  let sheet: Sheet, center: Building, mitsui: Building;
  beforeAll(() => {
    sheet = read('-3_1.bin');
    mitsui = sheet.tiles[8]!.buildings.find(b => chuoTower(b) === 'mitsui')!;
    center = sheet.tiles[13]!.buildings.find(b => chuoTower(b) === 'center')!;
  });

  it('identifies only the measured outline and roof heights, even in the full pack', () => {
    const found: string[] = [];
    for (const name of readdirSync(dir)) if (/^-?\d+_-?\d+\.bin$/.test(name)) {
      for (const [i, tile] of read(name).tiles.entries()) for (const b of tile?.buildings ?? []) {
        const which = chuoTower(b);
        if (isChuoPavilion(b)) found.push(name + '/' + i + '/pavilion');
        if (which) found.push(name + '/' + i + '/' + which);
      }
    }
    expect(found).toEqual(['-3_1.bin/8/mitsui', '-3_1.bin/9/pavilion', '-3_1.bin/13/center']);
    expect(chuoTower({ ...center, ring: center.ring.slice(2) })).toBeNull();
    expect(chuoTower({ ...center, roofs: [] })).toBeNull();
  });

  it('keeps twelve standard floors between taller transfers with no opening crossing its sill', () => {
    expect(centerLevel(0) - CENTER.height / 2).toBeGreaterThan(CENTER.shoulder);
    for (let row = 1; row < 54; row++) {
      const size = row % 13 === 0 || row % 13 === 12 ? (CENTER.pitch + CENTER.transfer) / 2 : CENTER.pitch;
      expect(centerLevel(row) - centerLevel(row - 1)).toBeCloseTo(size, 6);
    }
    expect(centerLevel(53) + CENTER.height / 2).toBeLessThan(CENTER.top);
  });

  it.each([true, false])('checks every fold and both floor returns (near=%s)', near => {
    for (let i = 0; i < 8; i++) {
      const { solids, walls, f } = elevation(center, i, near);
      for (const block of [walls, solids]) {
        const value = measure(block, f);
        expect(value.projection).toBeLessThan(0.541);
        expect(value.atGround).toBeLessThan(0.101);
      }
      // 54 rows, of which 4 are transfer levels.
      const columns = i % 2 === 1 ? 0 : i % 4 === 0 ? 6 : 18;
      expect(windowCorners(walls)).toHaveLength(4 * 50 * columns);
    }
  });

  it('keeps the pavilion fascia above the walkway', () => {
    const hall = sheet.tiles[9]!.buildings.find(isChuoPavilion)!;
    const s = new Solids(), base = hall.base / 10, ring = hall.ring.map(v => v / 100);
    addPavilionEaves(s, ring, base);
    const { attributes: { position, normal } } = s.buffers();
    const p = position.array;
    for (let i = 0; i < p.length; i += 3) {
      let near = Infinity;
      for (let j = 0; j < ring.length; j += 2) near = Math.min(near, Math.hypot(p[i] - ring[j], p[i + 2] - ring[j + 1]));
      expect(near).toBeLessThan(p[i + 1] < base + 8.28 ? 0.09 : 0.341);
    }
    expect(normal.array[4 * 4 + 1]).toBe(-127);
    expect(normal.array[4 * 8 + 1]).toBe(127);
  });

  it('anchors both radio towers and their lamps on the low part of the roof', () => {
    const towers = mastsOf(center), signals: number[] = [], s = new Solids();
    redLamps(center, signals);
    addMasts(s, center);
    expect(towers).toHaveLength(2);
    const { position } = s.buffers().attributes;
    for (const m of towers) {
      expect(m.y0).toBeCloseTo(39.8 + 212.4);
      const i = signals.indexOf(m.x + (m === towers[0] ? -1.49 : 1.49));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(signals[i + 1]).toBeCloseTo(39.8 + 233.85 + 0.3, 4);
      expect(signals[i + 2]).toBeCloseTo(m.z);
      let low = Infinity, high = -Infinity;
      for (let j = 0; j < position.array.length; j += 3) {
        const p = position.array;
        if (Math.hypot(p[j] - m.x, p[j + 2] - m.z) >= 4.1) continue;
        low = Math.min(low, p[j + 1]);
        high = Math.max(high, p[j + 1]);
      }
      expect(low).toBeCloseTo(m.y0, 3);
      expect(high).toBeCloseTo(39.8 + 241.2, 3);
    }
  });

  it.each([true, false])('has 38 glazed bays and eight exposed X frames on the ends (near=%s)', near => {
    expect(mitsuiLevel(54)).toBeCloseTo(204.96);
    for (let i = 0; i < 4; i++) {
      const { walls, solids, f } = elevation(mitsui, i, near);
      const wall = measure(walls, f), steel = measure(solids, f);
      expect(wall.projection).toBeLessThan(0.001);
      expect(steel.projection).toBeLessThan(0.751);
      expect(Math.max(wall.atGround, steel.atGround)).toBeLessThan(0.001);
      const pos = solids.attributes.position.array, joins = new Map<number, number>();
      let fins = 0, highest = -Infinity;
      for (let j = 0; j < pos.length; j += 3) {
        const x = pos[j] - f.bx, z = pos[j + 2] - f.bz;
        const depth = f.nx * x + f.nz * z;
        if (Math.abs(depth - 0.114) < 0.0001) {
          fins++;
          highest = Math.max(highest, pos[j + 1] - f.zero);
        }
        if (Math.abs(depth - MITSUI.face) > 0.0001) continue;
        if (Math.abs(f.rx * x + f.rz * z - f.L / 2) > 0.0001) continue;
        const y = Math.round((pos[j + 1] - f.zero) * 100);
        joins.set(y, (joins.get(y) ?? 0) + 1);
      }
      // No projecting mid-bay caps above the first brace. From the
      // north, those once made arches across the straight floor bands.
      expect(fins > 0).toBe(near);
      expect(highest).toBeLessThanOrEqual(mitsuiLevel(4) + 0.0001);
      // Exactly one fan at each junction. No stacked faces where the
      // two diagonals of the same cross meet.
      const centres = [...joins.entries()].filter(([, count]) => count === 16).map(([y]) => y);
      const levels = Array.from({ length: 8 }, (_, k) => Math.round(mitsuiLevel(7 + k * 6) * 100));
      expect(centres).toEqual(i % 2 === 0 ? [] : levels);
      const { face, grid } = walls.attributes;
      let windows = 0;
      for (let j = 0; j < face.array.length; j += 16) {
        const floors = face.array[j + 3] & 127;
        if (floors === 1) continue;
        expect(grid.array[j + 3]).toBe(pack565('#202430'));
        windows += (face.array[j + 2] & 511) * floors;
      }
      expect(windows).toBe(i % 2 === 0 ? 38 * 54 : 16 * 54 + 13 * 4);
    }
  });

  it('separates the northern and southern roof enclosures and keeps the central gap', () => {
    const s = new Solids();
    addMasts(s, mitsui);
    const { normal, position } = s.buffers().attributes;
    // In the frame of the south wall, only two flat tops at this
    // height. The lamp is on the northern one. CH03 looks from there.
    const { f } = elevation(mitsui, 0, true);
    const local = (x: number, z: number) => [
      (x - f.bx) * f.rx + (z - f.bz) * f.rz - f.L / 2,
      (x - f.bx) * f.nx + (z - f.bz) * f.nz + 45.55 / 2,
    ];
    const [mast] = mastsOf(mitsui), [x, z] = local(mast.x, mast.z), corners = [];
    const p = position.array;
    for (let j = 0; j < p.length; j += 3) {
      if (normal.array[j / 3 * 4 + 1] !== 127 || Math.abs(p[j + 1] - mast.y0) > 0.001) continue;
      corners.push(local(p[j], p[j + 2]));
    }
    expect(corners).toHaveLength(8);
    for (const side of [-1, 1]) {
      const top = corners.filter(([, v]) => side * v > 0);
      const u = top.map(([v]) => v), v = top.map(([, v]) => v);
      expect(top).toHaveLength(4);
      expect(Math.min(...v.map(Math.abs))).toBeGreaterThan(5);
      expect(Math.max(...v.map(Math.abs))).toBeLessThan(18);
      expect(Math.max(...u) - Math.min(...u)).toBeCloseTo(39.6, 2);
      expect((Math.max(...u) + Math.min(...u)) / 2).toBeCloseTo(-side * 3.6, 1);
      if (side < 0) {
        expect(x).toBeGreaterThan(Math.min(...u));
        expect(x).toBeLessThan(Math.max(...u));
        expect(z).toBeGreaterThan(Math.min(...v));
        expect(z).toBeLessThan(Math.max(...v));
      }
    }
  });

  it('places the single red beacon above the northern roof enclosure', () => {
    const [mast] = mastsOf(mitsui), out: number[] = [], s = new Solids();
    addMasts(s, mitsui);
    redLamps(mitsui, out);
    const p = s.buffers().attributes.position.array;
    let highest = -Infinity;
    for (let i = 1; i < p.length; i += 3) highest = Math.max(highest, p[i]);
    expect(highest).toBeCloseTo(mast.y1, 3);
    expect(out.slice(-4, -1)).toEqual([mast.x, mast.y1 + 0.3, mast.z]);
    expect(mast.y0 - mitsui.base / 10 - MITSUI.roof).toBeCloseTo(13.58);
  });

  it('fills the southeast chamfer between survey roof pieces', () => {
    const { solids } = elevation(center, 1, true), p = solids.attributes.position.array;
    const [a, b, c, d] = [0, 3, 6, 9].map(i => [p[i], p[i + 2]]);
    const edge = (x: number, z: number) => [x, z].map(Math.fround);
    expect([a, b, c, d]).toEqual([edge(124.11, 39.12), edge(125.4, 37.47), edge(123.72, 37.01), edge(123.24, 37.62)]);
    expect(solids.attributes.normal.array[1]).toBe(127);
  });

  it('streams the same 2,400 projected rectangles, with the same corners', () => {
    const tile = 13, near = buildNear(sheet, tile, () => 0.4)!.walls, far = buildFar(sheet, () => 0.4).walls;
    const a = windowCorners(near), b = windowCorners(far, (tile % PER) * TILE, Math.floor(tile / PER) * TILE);
    expect(a).toHaveLength(2400 * 4);
    expect(b).toHaveLength(a.length);
    let error = 0;
    for (let j = 0; j < a.length; j++) for (let i = 0; i < 3; i++) error = Math.max(error, Math.abs(a[j][i] - b[j][i]));
    expect(error).toBeLessThan(0.0001);
  });
});
