import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { geometryOf } from '../city/CityStream';
import { buildFar } from '../city/build';
import { decodeSheet, type Building } from '../city/format';
import { Walls, type HouseOut } from '../city/houses';
import { STUFF, Solids, Wires } from '../city/mesh';
import { GLOW, Plane } from '../city/shops';
import { addYasukuni, arcadeDeck, yasukuniLot } from '../city/yasukuni';

const pack = 'public/city/shinjuku/-2_1.bin';
const buildings = () => {
  const sheet = decodeSheet(gunzipSync(readFileSync(pack)));
  return [5, 6].flatMap((k) => {
    const corner = [k === 5 ? -896 : -768, 640] as const;
    return sheet.tiles[k]!.buildings.flatMap((b, i) => {
      const lot = yasukuniLot(corner, b);
      return lot ? [{ ...lot, corner, b, k, i }] : [];
    });
  });
};

function make({ front, b }: ReturnType<typeof buildings>[number]) {
  const walls = new Walls(), solids = new Solids(), low = new Solids(), tall = new Solids();
  const glows: number[] = [], wires = new Wires();
  const o: HouseOut = {
    walls, solids, low, glows, stops: [], names: new Map(),
    street: { tall, low, wires, faces: walls, boards: { guides: [], plates: [] }, lamps: [], posts: [] },
  };
  const P = b.ring.map((v) => v / 100);
  const planes = b.walls.map((_, i) => {
    const j = (2 * i + 2) % P.length;
    return new Plane(P[2 * i], P[2 * i + 1], P[j], P[j + 1], b.base / 10,
      Math.hypot(P[2 * i] - P[j], P[2 * i + 1] - P[j + 1]));
  });
  addYasukuni(o, front, planes);
  return { walls, solids, tall, wires, glows, o };
}

describe.skipIf(!existsSync(pack))('靖国通り north of the station screens', () => {
  it('selects only six surveyed neighbours and leaves the survey untouched', () => {
    const lots = buildings();
    expect(lots.map(({ k, i, front }) => [k, i, front])).toEqual([
      [5, 4, 'live'], [5, 12, 'song'], [5, 21, 'arcade'], [5, 23, 'lift'], [5, 27, 'club'], [6, 29, 'exchange'],
    ]);
    for (const lot of lots) {
      const { b, corner } = lot, original: Building = structuredClone(b);
      expect(yasukuniLot([corner[0] - 128, corner[1]], b)).toBeUndefined();
      expect(yasukuniLot(corner, { ...b, height: b.height + 1 })).toBeUndefined();
      if (lot.front === 'arcade') {
        const deck = arcadeDeck(b);
        expect(yasukuniLot(corner, deck)).toBeUndefined();
        expect(Math.max(...deck.roofs.flatMap((r) => r.y)) + deck.base).toBe(644);
        expect(Math.max(...b.roofs.flatMap((r) => r.y)) + b.base).toBe(854);
      }
      const { o } = make(lot);
      expect([o.stops, o.street?.posts, o.street?.lamps]).toEqual([[], [], []]);
      expect(b).toEqual(original);
    }
  });

  it('keeps the new material clear of street activity and accounts only for reflected light', () => {
    const tops = { live: 76.113, song: 75.743, exchange: 79.193, lift: 82.87, club: 71.94, arcade: 85.4 };
    for (const lot of buildings()) {
      const { walls, solids, tall, glows } = make(lot);
      const y: number[] = [];
      for (const stream of [walls, solids, tall]) {
        const pos = stream.buffers().attributes.position.array;
        for (let i = 1; i < pos.length; i += 3) y.push(pos[i]);
      }
      // The smaller fascia over the street-level coffee shop must
      // remain visible from the first lantern gate.
      expect(Math.min(...y), lot.front).toBeGreaterThan(lot.front === 'club' ? 37.3 : 37);
      expect(Math.max(...y), lot.front).toBeCloseTo(tops[lot.front], 2);
      expect(glows.length % GLOW).toBe(0);
      for (let i = 0; i < glows.length; i += GLOW) {
        expect(glows.slice(i + 6, i + 9)).toEqual([0, 0, 0]);
        expect(glows[i + 9]).toBeGreaterThan(36);
        expect(glows[i + 10]).toBeGreaterThan(0);
      }
    }
  });

  it('keeps a lit silhouette at the change from the far sheet to the near tiles', () => {
    const sheet = decodeSheet(gunzipSync(readFileSync(pack)));
    const far = buildFar(sheet, () => .3, false);
    const { look, tile, position } = far.solids.attributes;
    const signs = new Map<number, number>();
    let storeVertices = 0;
    for (let i = 0; i < look.array.length; i += 4) {
      if (look.array[i + 3] !== STUFF.board) continue;
      const k = tile.array[i];
      if (k === 15) storeVertices++;
      signs.set(k, Math.max(signs.get(k) ?? 0, position.array[(i / 4) * 3 + 1]));
    }
    // The south-east corner of this same sheet now carries the 86
    // light wells of the store at 新宿三丁目 (one quad each).
    expect([...signs.keys()].sort((a, b) => a - b)).toEqual([5, 6, 15]);
    expect(storeVertices).toBe(86 * 4);
    expect(signs.get(15)).toBeCloseTo(36.5 + .52 + .79 * 44 + .216, 3);
    expect(signs.get(5)).toBeCloseTo(85.4, 3);
    expect(signs.get(6)).toBeCloseTo(78.83, 3);
  });

  it('opens the sky between posts below the arcade and shields the occupied floors', () => {
    const { walls, solids, tall } = make(buildings().find((l) => l.front === 'arcade')!);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const meshes = [walls, solids, tall].map((s) => new THREE.Mesh(geometryOf(s.buffers(), new THREE.Vector3()), material));
    const west = new Plane(55.43, 28.89, 60.93, 11.17, 0, Math.hypot(5.5, 17.72));
    const probe = (u: number, y: number) => new THREE.Raycaster(
      new THREE.Vector3(...west.p(u, y, 2)), new THREE.Vector3(-west.nx, 0, -west.nz), 0, 3,
    ).intersectObjects(meshes);
    for (let i = 0; i < 6; i++) {
      const pitch = (west.L - .46) / 6, u = .23 + i * pitch;
      expect(probe(u, 65.3).length).toBeGreaterThan(0);
      expect(probe(u + pitch / 2, 65.3)).toHaveLength(0);
      expect(probe(u + pitch / 2, 77.3)[0].distance).toBeLessThan(2);
    }
    for (const mesh of meshes) mesh.geometry.dispose();
    material.dispose();
  });
});
