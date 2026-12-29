import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { geometryOf } from '../city/CityStream';
import { KIND, decodeSheet } from '../city/format';
import { Heights } from '../city/ground';
import { Walls, addBuilding, type HouseOut } from '../city/houses';
import { addMarue, marueLot } from '../city/marue';
import { STUFF, Solids, Wires } from '../city/mesh';
import { Relief } from '../city/relief/parts';
import { GLOW, Plane } from '../city/shops';
import { HALL, SHOP } from '../city/signs';

const lots = {
  bank: { path: 'public/city/shinjuku/-1_2.bin', corner: [-512, 1024], tile: 0, building: 14 },
  store: { path: 'public/city/shinjuku/-2_1.bin', corner: [-640, 896], tile: 15, building: 1 },
} as const;
const kinds = ['bank', 'store'] as const;

function model(kind: keyof typeof lots, near = true, whole = false, original = false) {
  const { path, tile, building, corner } = lots[kind];
  const sh = decodeSheet(gunzipSync(readFileSync(path)));
  const buildings = sh.tiles[tile]!.buildings, b = buildings[building], p = b.ring.map((v) => v / 100);
  const walls = new Walls(), solids = new Solids(), low = new Solids(), tall = new Solids();
  const o: HouseOut = {
    walls, solids, low, glows: [], stops: [], names: new Map(),
    // Keep the original tile's shop-name allocation active while
    // missing only the exact landmark key on the control model.
    corner: original ? [corner[0] + 1e-9, corner[1]] : corner,
    street: near ? { tall, low, wires: new Wires(), faces: walls, boards: { guides: [], plates: [] }, lamps: [], posts: [] } : undefined,
  };
  if (whole) {
    if (near) o.relief = new Relief();
    addBuilding(o, b, new Heights(sh, tile % 4, Math.floor(tile / 4)), .63,
      near ? { kind: () => KIND.pavement, y: () => b.base / 10 + .11 } : null);
  } else addMarue(o, marueLot(corner, b)!, p, b.base / 10, near);
  const planes = b.walls.map((_, i) => {
    const j = (2 * i + 2) % p.length;
    return new Plane(p[i * 2], p[i * 2 + 1], p[j], p[j + 1], b.base / 10,
      Math.hypot(p[i * 2] - p[j], p[i * 2 + 1] - p[j + 1]));
  });
  return { b, buildings, planes, o, walls, solids, low, tall };
}

type Cast = (eye: THREE.Vector3, dir: THREE.Vector3) => number;
function rays(streams: (Walls | Solids)[], test: (cast: Cast) => void) {
  const material = new THREE.MeshBasicMaterial();
  const meshes = streams.filter((s) => s.count).map((s) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material));
  try {
    test((eye, dir) => new THREE.Raycaster(eye, dir, .01, 16).intersectObjects(meshes)[0]?.distance ?? Infinity);
  } finally {
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  }
}

describe.skipIf(kinds.some((kind) => !existsSync(lots[kind].path)))('the southwest bank and department store at 新宿三丁目', () => {
  it('selects only the two surveyed footprints and fails closed when the survey changes', () => {
    for (const kind of kinds) {
      const { b, buildings } = model(kind);
      const { corner, building } = lots[kind];
      expect(buildings.flatMap((a, i) => marueLot(corner, a) ? [i] : [])).toEqual([building]);
      expect(marueLot(corner, b)?.type).toBe(kind);
      expect(marueLot(undefined, b)).toBeUndefined();
      expect(marueLot([-512, 896], b)).toBeUndefined();
      expect(marueLot(corner, { ...b, height: b.height + 1 })).toBeUndefined();
      const ring = b.ring.slice();
      ring[3]++;
      expect(marueLot(corner, { ...b, ring })).toBeUndefined();
    }
  });

  it('still reserves every shop name and collision edge without adding streetlights', () => {
    for (const kind of kinds) {
      const { o, planes } = model(kind, true, true);
      const before = model(kind, true, true, true).o;
      expect(o.stops.length).toBe(planes.length * 6);
      expect(o.stops).toEqual(before.stops);
      expect(o.names).toEqual(before.names);
      expect(o.street!.lamps).toEqual(before.street!.lamps);
      expect(o.street!.posts).toEqual(before.street!.posts);
    }
  });

  it('rounds both bends continuously on all seven upper floors, also in the distant sheet', () => {
    for (const near of [true, false]) {
      const { planes, solids } = model('bank', near);
      rays([solids], (cast) => {
        for (const i of [2, 1]) {
          const f = planes[i], n = planes[i - 1];
          const r = 3.08, turn = Math.acos(f.nx * n.nx + f.nz * n.nz);
          const u = f.L - r * Math.tan(turn / 2);
          const cx = f.x(u, -r), cz = f.z(u, -r);
          for (let k = 0; k < 11; k++) {
            const angle = Math.atan2(f.nz, f.nx) - turn * ((k + .373) / 11);
            const x = Math.cos(angle), z = Math.sin(angle);
            const distance = (y: number) => 1 - cast(new THREE.Vector3(cx + (r + 1) * x, f.zero + y, cz + (r + 1) * z),
              new THREE.Vector3(-x, 0, -z));
            for (let floor = 0; floor < 7; floor++) {
              const y = 8.19 + floor * 3.304;
              const glass = distance(y + .85), shell = distance(y + 2.17);
              expect(shell).toBeGreaterThan(.4);
              expect(shell).toBeLessThan(.43);
              expect(glass).toBeGreaterThan(near ? .33 : .4);
              expect(glass).toBeLessThan(near ? .376 : .43);
            }
          }
        }
      });
    }
  });

  it('exposes each of the two sizes of light on the near and distant facade', () => {
    for (const near of [true, false]) {
      const { planes, solids, tall } = model('store', near);
      const f = planes[1];
      const { position, look } = (near ? tall : solids).buffers().attributes;
      const lamps = new Set<string>();
      const sizes = [0, 0];
      for (let i = 0; i < position.array.length / 3; i++) {
        if (look.array[i * 4 + 3] !== STUFF.board || position.array[i * 3 + 1] < 47.6) continue;
        const u = (position.array[i * 3] - f.bx) * f.rx + (position.array[i * 3 + 2] - f.bz) * f.rz;
        const v = position.array[i * 3 + 1] - f.zero;
        const c = Math.round((u - .48) / .738), r = Math.round((v - .52) / .79);
        const half = Math.abs(.48 + .738 * c - u);
        const group = c < 63 ? 0 : 1;
        expect(half).toBeCloseTo(group ? .129 : .216, 4);
        expect(Math.abs(.52 + .79 * r - v)).toBeCloseTo(half, 4);
        sizes[group]++;
        lamps.add(c + '-' + r);
      }
      expect(sizes).toEqual([53 * 4, 33 * 4]);
      expect(lamps.size).toBe(86);
    }
  });

  it('holds the two shop openings at different heights and keeps the recessed doors in view', () => {
    const { planes, solids, walls, tall } = model('store', true, true);
    const f = planes[1];
    rays([solids, walls, tall], (cast) => {
      const depth = (u: number, y: number) => 3 - cast(new THREE.Vector3(...f.p(u, y, 3)), new THREE.Vector3(-f.nx, 0, -f.nz));
      for (const u of [14.43, 27.67, 54.28]) {
        expect(depth(u, 1.184)).toBeCloseTo(.078, 2);
        expect(depth(u, 2.544)).toBeGreaterThan(.15);
      }
      expect(depth(9.127, 8.325)).toBeLessThan(.16);
      expect(depth(9.127, 10.928)).toBeGreaterThan(.24);
      expect(depth(54.174, 13.374)).toBeLessThan(.16);
      expect(depth(54.174, 14.964)).toBeGreaterThan(.24);
    });
  });

  it('keeps individual entrance records and glass reflections only in the near view', () => {
    for (const kind of kinds) {
      const { walls, o } = model(kind);
      const n = kind === 'store' ? 27 : 5;
      expect(walls.fronts.length).toBe(12 * n);
      expect(o.glows.length).toBe(GLOW * n);
      const entries: number[] = [];
      for (let i = 0; i < n; i++) {
        expect(o.glows[GLOW * i + 14]).toBe(0);
        expect(2 * o.glows[GLOW * i + 4]).toBeCloseTo(walls.fronts[12 * i + 5], 4);
        if (walls.fronts[12 * i + 11] > 0) entries.push(walls.fronts[12 * i + 8]);
      }
      expect(entries).toEqual(kind === 'bank' ? [HALL.stair, SHOP.bank] : Array(3).fill(SHOP.lobby));
      const far = model(kind, false);
      expect([far.walls.fronts, far.o.glows, far.o.stops]).toEqual([[], [], []]);
    }
  });

  it('registers one continuous room behind the cash machines with the sliding doors off-centre', () => {
    const { planes, walls } = model('bank'), f = planes[1];
    const p = walls.fronts.slice(-12);
    expect(p[8]).toBe(SHOP.bank);
    expect(p[5]).toBeGreaterThan(11);
    expect(p[10]).toBeGreaterThan(p[5] / 2 + 1);
    const x = p[0] + p[3] * p[10], z = p[2] + p[4] * p[10];
    expect(x).toBeCloseTo(f.x(9.021, .14), 4);
    expect(z).toBeCloseTo(f.z(9.021, .14), 4);
    expect(p[11]).toBeCloseTo(2.19);
  });

  it('contains only finite coordinates and in-range indices and budgets a smaller distant version', () => {
    for (const kind of kinds) for (const near of [true, false]) {
      const { solids, tall, walls, low } = model(kind, near);
      let tris = 0;
      for (const part of [solids, tall, low, walls]) {
        const { attributes, index } = part.buffers();
        expect(index.length % 3).toBe(0);
        expect(index.every((k) => k < part.count)).toBe(true);
        for (const a of Object.values(attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
        tris += index.length / 3;
      }
      expect(tris).toBeGreaterThan(near ? 1200 : 150);
      expect(tris).toBeLessThan(near ? 5200 : 820);
    }
  });
});
