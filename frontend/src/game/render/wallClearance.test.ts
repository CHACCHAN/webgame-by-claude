import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { layRoadside, Roadside } from './roadside';
import { loadVegetation, plantModel, type Planted } from './vegetation';
import { WallClearance } from './wallClearance';

describe('clearance for plants and rocks behind retaining walls', () => {
  const slab = new THREE.BufferGeometry();
  slab.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, 0, -9, -1, 0, 12, 1, 4, -9, 1, 4, 12,
  ], 3));
  slab.setIndex([0, 1, 2, 2, 1, 3]);

  it.each([slab, slab.toNonIndexed()])('checks the actual banked faces, including ends across grid lines', (geometry) => {
    const wall = new WallClearance();
    wall.add(geometry);
    const root = new THREE.Vector3(0.5, 2, -0.1);
    expect(wall.clear(root, 0.4)).toBe(true);
    expect(wall.clear(root, 0.5)).toBe(false);
    expect(wall.clear(root.set(0, 2, -9.2), 0.21)).toBe(false);
    expect(wall.clear(root.set(0, 2, 12.2), 0.19)).toBe(true);
    expect(wall.clear(root.set(0, 5, 0), 1)).toBe(true);
  });

  it('leaves an open span below a bridge alone', () => {
    const wall = new WallClearance();
    wall.add(slab.clone().translate(0, 7, 0));
    expect(wall.clear({ x: 0, y: 0, z: 0 }, 1.5)).toBe(true);
    expect(wall.clear({ x: 0, y: 9, z: 0 }, 1.5)).toBe(false);
  });
});

/** Draw a cut on the right with both verges otherwise open. */
function drains(track: Track, from: number, to: number) {
  const grid = { nx: 2, nz: 2, cell: 200, x0: -10, z0: 0, heights: new Float32Array(4) };
  const terrain = { near: grid, far: grid, landform: COURSES['oboro-downhill'].landform, heightAt: () => -20, roadDistAt: Math.abs };
  const rs = new Roadside(track, terrain, { detail: 1, shadows: false, ground: new THREE.MeshBasicMaterial(), cover: () => [0, 0] });
  const walls = new WallClearance();
  const left = new Uint8Array(track.count).fill(1);
  const right = left.slice().fill(0, from, to);
  layRoadside(rs, { left: { valley: left }, right: { valley: right } }, [], walls);
  return { rs, walls };
}

describe('open drains', () => {
  it('tests faces crossing a sloping drain, even if all vertices miss it', () => {
    const walls = new WallClearance();
    // The channel crosses z = 0, descends 20 cm, and is banked 5 cm across.
    walls.addGutter(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.5, 0.05, -1),
      new THREE.Vector3(0, -0.2, 1), new THREE.Vector3(0.5, -0.15, 1), 0.306, 0.312);
    const slab = new THREE.BoxGeometry(2, 0.04, 0.1);
    for (const geo of [slab, slab.toNonIndexed()]) {
      const keep = walls.keepRock(geo);
      const pose = new THREE.Matrix4().makeTranslation(0.75, 0, 0);
      expect(keep(pose)).toBe(false);
      expect(keep(pose.setPosition(0.75, 0.25, 0.8))).toBe(true);
      expect(keep(pose.setPosition(0.75, 0.25, -0.8))).toBe(false);
      expect(keep(pose.setPosition(0.75, -0.3, 0))).toBe(true);
      expect(keep(pose.setPosition(0.75, 0, 1.1))).toBe(true);
      expect(keep(pose.makeRotationY(Math.PI / 2).setPosition(0.75, 0, 0))).toBe(true);
    }
  });

  it('follows both lip heights and the cast diagonal where the bank changes', () => {
    const walls = new WallClearance();
    walls.addGutter(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 0, 0),
      new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.5, 0.3, 1), 0.306, 0.312);
    const keep = walls.keepRock(new THREE.BoxGeometry(0.002, 0.002, 0.002));
    const pose = new THREE.Matrix4();
    expect(keep(pose.setPosition(0.03, 0.309, 0.03))).toBe(true);
    expect(keep(pose.setPosition(0.47, 0.309, 0.03))).toBe(false);
    expect(keep(pose.setPosition(0.46, 0.16, 0.9))).toBe(true);
    expect(keep(pose.setPosition(0.46, 0.27, 0.9))).toBe(false);
  });

  it('keeps a break for bridges and the other verge even with identical roots', () => {
    const track = new Track({
      id: 'drain', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
      segs: [{ len: 100, g: -0.07 }], startS: 5, runoff: 5,
    });
    track.zone.fill('bridge', 32, 53);
    const { rs, walls } = drains(track, 0, 71);
    const keep = walls.keepRock(new THREE.BoxGeometry(0.25, 0.1, 0.1));
    const at = (s: number, side: number) => keep(new THREE.Matrix4().setPosition(rs.at(s, side, 0.7, -0.1)));
    expect(at(20, 1)).toBe(false);
    expect(at(20, -1)).toBe(true);
    expect(at(45, 1)).toBe(true);
    expect(at(70.9, 1)).toBe(false);
    expect(at(71.1, 1)).toBe(true);
    walls.release();
    expect(at(20, 1)).toBe(true);
  });

  it.each(['full', 'lite'] as const)('clears the Kirifuri boulder and the fitted distant shapes in %s, preserving plants', async (tier) => {
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
      this.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
      return this.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public${url}`, import.meta.url))).buffer, '');
    });
    try {
      await loadVegetation(['iwa'], tier);
    } finally {
      load.mockRestore();
    }
    const track = new Track(COURSES['kirifuri-lakeside'].design);
    const { rs, walls } = drains(track, 2562, 2759);
    const keep = walls.keepRock(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    const at = (s: number) => keep(new THREE.Matrix4().setPosition(rs.at(s, 1, 0.39, -0.1)));
    expect(at(2654)).toBe(false);
    expect(at(2660)).toBe(true); // town entrance
    expect(at(2666)).toBe(false);
    const model = plantModel('iwa')!;
    const species = [{ model, look: { kind: 'rock' as const } }, { model, look: {} }];
    const rocks: Planted[] = [
      // 2612 m fills the entire width. At 2591 m only the fitted middle level reaches the drain.
      { species: 0, variant: 6, x: 5.266, y: 346.597, z: 1006.908, yaw: 6.03, scale: 1.219, girth: 1.223, tint: 0, seed: 0 },
      { species: 0, variant: 7, x: 24.6228, y: 346.5353, z: 995.117, yaw: 4.7526, scale: 1.062, girth: 0.8724, tint: 0, seed: 0 },
      // 2682 m intersects the broad sphere, but all the meshes clear the channel.
      { species: 0, variant: 4, x: -49.223, y: 346.799, z: 1051.447, yaw: 0.232, scale: 1.087, girth: 0.856, tint: 0, seed: 0 },
    ];
    const batch = [...rocks, ...rocks.map(p => ({ ...p, species: 1 }))];
    expect(batch.filter(new WallClearance().keep(species))).toEqual(batch); // no open drain at low
    expect(batch.filter(walls.keep(species))).toEqual(batch.slice(2));
  });
});
