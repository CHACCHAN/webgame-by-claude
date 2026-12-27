import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Texture, Vector3 } from 'three';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { buildTerrain } from '../track/terrain';
import type { PlantModel } from './vegetation';
import { plantOverhang, roadViews, SPECIES, viewLimiter } from './vegetationPlanting';

/** a stool whose leaves reach 6.5 m to its front, from `low` m over the ground on */
function stool(low: number): PlantModel {
  const pos: number[] = [], veg: number[] = [];
  for (let z = -2; z < 6.5; z += 0.5) for (const y of [low + z * 0.1, 11]) pos.push(0, y, z), veg.push(1, 0, 1, 0);
  pos.push(0, 0, 0), veg.push(1, 0, 0, 0);
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)).setAttribute('veg', new BufferAttribute(new Float32Array(veg), 4));
  return { id: 'zoki', leaf: new Texture(), leafN: null, imp: null, impN: null, variants: [0, 1, 2, 3].map(() => ({ lods: [g, g, g], hull: null, impostor: null })), tris: [] };
}

describe('the trees that lean over the road', () => {
  for (const id of ['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline'] as const) it(`${id}: turned to the road, clear of it and of its views`, () => {
    const course = COURSES[id], track = new Track(course.design), terrain = buildTerrain(track, course.landform), sights = roadViews(track, terrain), views = viewLimiter(track, terrain, sights);
    const lamp = { x: track.pos[1500 * 3], z: track.pos[1500 * 3 + 2], r: 12 };
    const make = () => plantOverhang(track, terrain, { species: { model: stool(4), look: {} }, views, sights, clear: () => true, keepOut: [lamp] });
    const plants = make(), p = new Vector3();
    console.info(`${id}: ${plants.length} stools along ${Math.round(track.finishS)} m`);
    expect(plants.length).toBeGreaterThanOrEqual({ 'oboro-downhill': 100, 'kirifuri-lakeside': 150, 'tenrou-skyline': 0 }[id]);
    expect(make()).toEqual(plants);
    for (const t of plants) {
      const d = terrain.roadDistAt(t.x, t.z);
      expect(d).toBeGreaterThan(5);
      expect(d).toBeLessThan(16);
      expect(Math.hypot(t.x - lamp.x, t.z - lamp.z)).toBeGreaterThan(13);
      expect(views(t.x, t.z)).toBe(Infinity);
      // half its reach to the front it is nearer to the road than at its foot
      p.set(t.x + Math.sin(t.yaw) * 3, 0, t.z + Math.cos(t.yaw) * 3);
      expect(terrain.roadDistAt(p.x, p.z)).toBeLessThan(d - 1.2);
      expect(t.scale).toBeGreaterThanOrEqual(SPECIES.zoki.scale[0]);
      expect(t.scale).toBeLessThanOrEqual(1.36);
    }
  });
});
