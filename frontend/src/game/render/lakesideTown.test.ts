import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { inKirifuriTown, KIRIFURI_F1, KIRIFURI_TOWN } from '../track/kirifuriTown';
import { lakesideTown, town } from './lakesideTown';
import { bakeLakeFaces } from './townReflection';
import type { Lamp } from './TrackScenery';
import { loadProps, prop } from './props';
import { townEntrance } from './roadside';
import { catenary, townCables, townPoles, townPower } from './townWires';

const lake = COURSES['kirifuri-lakeside'];
beforeAll(async () => {
  // Decode the delivered geometry through GLTFLoader. The browser checks the actual image decoder.
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    this.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
    return this.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public${url}`, import.meta.url))).buffer, '');
  });
  try { await loadProps(lake); } finally { load.mockRestore(); }
});

describe('Kirifuri in the scene', () => {
  it('supports both cable bundles on the actual delivered poles, with one draw for all the wires', () => {
    const power = townPower(true);
    const poles = power.getObjectByName('utility-poles')!.children[0] as THREE.InstancedMesh;
    const transformers = power.getObjectByName('transformers')!.children[0] as THREE.InstancedMesh;
    expect(poles.count + transformers.count).toBe(townPoles.length);
    const wires = power.getObjectByName('service-wires') as THREE.Mesh<THREE.BufferGeometry>;
    expect(wires.geometry.index!.count).toBeLessThan(8000);
    const spans = townCables().filter(({ points }) => points.length >= 10);
    for (const mesh of [poles, transformers]) {
      const pos = mesh.geometry.getAttribute('position');
      const p = new THREE.Vector3();
      for (const { points } of spans) {
        const tip = points[0].clone().applyMatrix4(townPoles[0].frame.clone().invert());
        // Only inspect the seats at the start of a run.
        if (Math.abs(tip.z) > 0.5) continue;
        let gap = Infinity;
        for (let j = 0; j < pos.count; j++) gap = Math.min(gap, p.fromBufferAttribute(pos, j).distanceTo(tip));
        expect(gap).toBeLessThan(0.09);
      }
    }
  });

  it('lands each service drop on the facade and keeps the whole run clear of the hotel', () => {
    const block = lakesideTown(false, [], [], new THREE.Color(), new THREE.Color());
    const houses = block.getObjectByName('town-house')!;
    const ray = new THREE.Raycaster();
    for (const { points } of townCables().slice(-KIRIFURI_TOWN.houses.length)) {
      const end = points.at(-1)!;
      const start = points.at(-2)!;
      ray.set(start, new THREE.Vector3().subVectors(end, start).normalize());
      expect(ray.intersectObject(houses)[0]?.point.distanceTo(end)).toBeLessThan(0.016);
    }
    const hotel = new THREE.Box3().setFromObject(block.getObjectByName('town-hotel')!);
    // The hotel mesh also includes the building across the lake. Use the nearer footprint.
    hotel.max.x = KIRIFURI_TOWN.hotel.x + 25;
    for (const { points } of townCables()) expect(points.some((p) => hotel.containsPoint(p))).toBe(false);
  });

  it('sags with the span, fixing both ends even on a grade', () => {
    const a = new THREE.Vector3(4, 10, 0), b = new THREE.Vector3(4, 10, 31);
    for (const [scale, sag] of [[258, 0.466], [196, 0.613], [158, 0.761]]) {
      const line = catenary(a, b, scale);
      expect(10 - line[(line.length - 1) / 2].y).toBeCloseTo(sag, 3);
    }
    b.y += 3.2;
    const line = catenary(a, b, 196);
    expect(line[0].equals(a)).toBe(true);
    expect(line.at(-1)!.equals(b)).toBe(true);
    const back = catenary(b, a, 196).reverse();
    line.forEach((p, i) => expect(p.distanceTo(back[i])).toBeLessThan(1e-8));
  });

  it('keeps the two sign sets separate and builds exactly two opaque batches', () => {
    const hotel = prop('townHotel')!;
    expect(hotel.pieces.map((p) => p.sign ?? -1).sort()).toEqual([-1, 0, 1]);
    expect(prop('townHouse')?.pieces).toHaveLength(1);
    const lamps: Lamp[] = [], roofs: number[] = [];
    const group = lakesideTown(true, roofs, lamps, new THREE.Color('orange'), new THREE.Color('white'));
    expect(group.children.map((c) => c.name)).toEqual(['town-hotel', 'town-house']);
    const mesh = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(mesh.geometry.index?.count).toBe(hotel.pieces.reduce((n, p) => n + p.geometry.index!.count * (p.sign === undefined ? 2 : 1), 0));
    expect(mesh.geometry.attributes.address.itemSize).toBe(4);
    expect(mesh.material.emissiveMap).toBeTruthy();
    expect(mesh.material.transparent).toBe(false);
    expect(mesh.castShadow).toBe(true);
    expect(roofs.length).toBe(9 * (2 + KIRIFURI_TOWN.houses.length));
    expect(lamps.length).toBe(9);
    expect(lamps.filter(l => l.lakefront)).toHaveLength(4);
    for (const lamp of lamps) {
      expect(inKirifuriTown(lamp.position.x, lamp.position.z)).toBe(true);
      expect(lamp.aim?.distanceTo(lamp.position)).toBeGreaterThan(2);
    }
    expect(lake.landform.cities.every((c) => c.built)).toBe(true);
  });

  it('leaves a ten-metre opening at each access with the opposite shoulder intact', () => {
    const track = new Track(lake.design);
    const other = new Track(COURSES['oboro-downhill'].design);
    for (const { access } of [KIRIFURI_TOWN, KIRIFURI_F1]) {
      const { s, side } = access;
      for (let i = s - 8; i < s + 8; i++) {
        expect(townEntrance(track, side, i)).toBe(i >= s - 5 && i < s + 5);
        expect(townEntrance(track, -side, i)).toBe(false);
        expect(townEntrance(other, side, i)).toBe(false);
      }
    }
  });

  it('projects frontmost geometry into separate tiles, carrying room ID independently of coverage', () => {
    // A constant colour would make both hotels project exactly the same silhouette.
    const day = { width: 256, height: 256, data: new Uint8ClampedArray(256 * 256 * 4) };
    for (let i = 0; i < 65536; i++) day.data.set([i & 255, i >> 8, 0, 255], 4 * i);
    const night = { width: 1, height: 1, data: new Uint8ClampedArray([255, 192, 0, 8]) };
    const data = bakeLakeFaces(prop('townHotel')!, day, night);
    const size = data.length / 4;
    for (let i = 0; i < 2; i++) {
      let wall = 0, covered = 0;
      for (let j = i * size; j < (i + 1) * size; j += 4) {
        if (data[j + 3] === 255) wall++;
        if (data[j + size * 2 + 3] === 8) covered++;
      }
      expect(wall).toBeGreaterThan(15500);
      expect(wall).toBeLessThan(23500);
      expect(covered).toBe(wall);
    }
    expect(data.slice(0, size).every((v, i) => v === data[i + size])).toBe(false);
  });

  it('bounds changes of occupancy and light made by a probe', () => {
    const before = { ...town };
    try {
      town.share = 2;
      town.lamps = -1;
      expect(town.share).toBe(1);
      expect(town.lamps).toBe(0);
    } finally { Object.assign(town, before); }
  });
});
