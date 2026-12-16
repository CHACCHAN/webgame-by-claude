import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DRAW_ORDER, orderScenery } from './drawOrder';

const mesh = (name: string, material: THREE.Material = new THREE.MeshStandardMaterial()) => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { name });

describe('drawing order', () => {
  it('places the road, the roadside and the land by their names or their group’s, and counts them', () => {
    const group = new THREE.Group();
    const road = mesh('road');
    const wall = mesh('roadside-cast');
    const tiles = Object.assign(new THREE.Group(), { name: 'terrain-near' });
    const tile = mesh('');
    tiles.add(tile);
    const far = mesh('terrain-far');
    const glassy = mesh('road', new THREE.MeshStandardMaterial({ transparent: true }));
    const placedBefore = mesh('road');
    placedBefore.renderOrder = 3;
    const prop = mesh('vending');
    group.add(road, wall, tiles, far, glassy, placedBefore, prop);
    expect(orderScenery(group)).toEqual({ road: 2, land: 2 });
    expect([road, wall, tile, far].map((m) => m.renderOrder)).toEqual([DRAW_ORDER.road, DRAW_ORDER.road, DRAW_ORDER.terrainNear, DRAW_ORDER.terrainFar]);
    // (what is seen through keeps its place among the see-through; a place set before stays; the rest stays at 0)
    expect([glassy, placedBefore, prop].map((m) => m.renderOrder)).toEqual([0, 3, 0]);
  });

  it('draws the impostors’ depth before the road and the land, the vehicles first', () => {
    expect(DRAW_ORDER.vehicle).toBeLessThan(DRAW_ORDER.impostorsFirst);
    expect(DRAW_ORDER.impostorsFirst).toBeLessThan(DRAW_ORDER.road);
    expect(DRAW_ORDER.road).toBeLessThan(DRAW_ORDER.terrainNear);
  });
});
