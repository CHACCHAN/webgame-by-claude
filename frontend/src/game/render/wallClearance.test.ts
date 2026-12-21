import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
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
