import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { coarseLand, reflectScenery, reflectVehicles } from './reflectedScenery';
import { CASTER_LAYER, PICTURE_LAYER, REFLECTION_LAYER } from './viewLayers';

const seen = (o: THREE.Object3D) => o.layers.isEnabled(REFLECTION_LAYER);
const box = (name: string, material: THREE.Material = new THREE.MeshStandardMaterial()) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(), material);
  m.name = name;
  return m;
};

/** a grid of n × n vertices, 2 m apart, with a road along x = 20 m: `surf.x` says how far each vertex is from it */
function land(n: number) {
  const g = new THREE.BufferGeometry(), position = new Float32Array(n * n * 3), surf = new Uint8Array(n * n * 4), index: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i, beyond = Math.abs(i * 2 - 20) - 4;
      position.set([i * 2, Math.sin(i) + Math.cos(j), j * 2], k * 3);
      surf[k * 4] = Math.max(0, Math.min(255, ((beyond + 2) / 34) * 255));
      if (i < n - 1 && j < n - 1) index.push(k, k + n, k + 1, k + n, k + n + 1, k + 1);
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(index), 1));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  m.name = 'terrain-near';
  return m;
}

/** the area on the map (m²), counted with its sign: a triangle turned over would take away */
function area(parts: THREE.Mesh[]) {
  let sum = 0;
  for (const m of parts) {
    const p = m.geometry.attributes.position, at = m.geometry.index!.array;
    for (let t = 0; t < at.length; t += 3) {
      const [a, b, c] = [at[t], at[t + 1], at[t + 2]];
      sum += ((p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))) / 2;
    }
  }
  return sum;
}

describe('the land for the reflections', () => {
  const n = 46, ground = land(n), whole = area([ground]);

  it('covers what the land covers, in far fewer triangles', () => {
    const parts = coarseLand(ground, { nx: n, nz: n }, 4, 4);
    expect(whole).toBeCloseTo(((n - 1) * 2) ** 2, 3);
    expect(area(parts)).toBeCloseTo(whole, 3);
    const triangles = parts.reduce((sum, m) => sum + m.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThan((ground.geometry.index!.count / 3) * 0.55);
    expect(parts.length).toBe(16);
    for (const m of parts) {
      expect(m.material).toBe(ground.material);
      expect(m.geometry.attributes.position).toBe(ground.geometry.attributes.position);
    }
  });

  it('keeps every triangle beside the road, and does not mind how the index is sorted', () => {
    const key = (m: THREE.Mesh) => {
      const at = m.geometry.index!.array, all: string[] = [];
      for (let t = 0; t < at.length; t += 3) all.push([at[t], at[t + 1], at[t + 2]].sort((a, b) => a - b).join());
      return all;
    };
    const kept = new Set(coarseLand(ground, { nx: n, nz: n }, 4, 4).flatMap(key));
    const x = ground.geometry.attributes.position;
    for (const t of key(ground)) if (t.split(',').every((i) => Math.abs(x.getX(+i) - 20) <= 10)) expect(kept.has(t)).toBe(true);
    const turned = land(n), at = turned.geometry.index!.array, back = [];
    for (let t = at.length - 3; t >= 0; t -= 3) back.push(at[t], at[t + 1], at[t + 2]);
    turned.geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(back), 1));
    expect(new Set(coarseLand(turned, { nx: n, nz: n }, 4, 4).flatMap(key))).toEqual(kept);
  });

  it('leaves out no triangle where a hole is cut into a block', () => {
    const cut = land(n), at = Array.from(cut.geometry.index!.array);
    at.splice(3 * 2 * (30 * (n - 1) + 30), 3);
    cut.geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(at), 1));
    expect(area(coarseLand(cut, { nx: n, nz: n }, 4, 4))).toBeCloseTo(whole - 2, 3);
  });
});

describe('what stands in the reflections', () => {
  it('is what is opaque and still: no light cone, no lamp head, nothing picked for the view', () => {
    const scenery = new THREE.Group(), environment = new THREE.Group(), lights = new THREE.Group();
    lights.name = 'street-lights';
    const inside = box('head'), wall = box('town'), cone = box('cone', new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })), sky = box('sky');
    lights.add(inside);
    const near = box('roadside-steel-0'), far = box('roadside-steel-far-0'), ground = land(20);
    ground.layers.set(PICTURE_LAYER);
    scenery.add(lights, wall, cone, near, far, ground);
    environment.add(sky);
    const group = reflectScenery(scenery, environment, { near: { nx: 20, nz: 20 }, far: { nx: 20, nz: 20 } });
    expect([wall, sky].every(seen)).toBe(true);
    expect([inside, cone, near, far, ground].some(seen)).toBe(false);
    // (the rail's far level and the land are there as meshes only the reflections see)
    expect(group.children.length).toBeGreaterThan(1);
    for (const m of group.children) expect(m.layers.mask).toBe(1 << REFLECTION_LAYER);
    expect(group.children.some((m) => (m as THREE.Mesh).geometry === far.geometry)).toBe(true);
  });

  it('is every vehicle near the shown one, but not the shown one, a shadow hull or a light cone', () => {
    const vehicle = (z: number) => {
      const root = new THREE.Group(), body = box('body'), hull = box('hull'), beam = box('beam', new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      hull.layers.set(CASTER_LAYER);
      root.add(body, hull, beam);
      root.position.z = z;
      return { root, body, hull, beam };
    };
    const own = vehicle(0), rival = vehicle(12), away = vehicle(200), all = [own, rival, away];
    reflectVehicles(own.root, all);
    expect([own.body, rival.body, rival.hull, rival.beam, away.body].map(seen)).toEqual([false, true, false, false, false]);
    // the camera goes over to the other
    reflectVehicles(rival.root, all);
    expect([own.body, rival.body].map(seen)).toEqual([true, false]);
    rival.root.position.z = 300;
    reflectVehicles(rival.root, all);
    expect([own.body, away.body].map(seen)).toEqual([false, false]);
    away.root.position.z = 290;
    reflectVehicles(rival.root, all);
    expect(seen(away.body)).toBe(true);
    reflectVehicles(null, []);
    expect(all.some((v) => seen(v.body))).toBe(false);
  });
});
