import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { standsFor } from './carSurface';
import { GLOWING, lightLenses, ownGlow } from './lampGlass';

describe('what burns behind the lenses', () => {
  it('has a painted picture for every car that is said to have one', () => {
    for (const id of GLOWING) expect(existsSync(new URL(`../../../public/textures/lamps/${id}.webp`, import.meta.url)), id).toBe(true);
  });

  it('is a texture of its own, never the lens\' colour twice: three.js would share one binding for both', () => {
    const map = new THREE.Texture(), glow = new THREE.Texture();
    const part = (name: string) => new THREE.Mesh(new THREE.BufferGeometry(), Object.assign(new THREE.MeshStandardMaterial({ map }), { name }));
    const lens = part('taillight'), trim = part('trim');
    lightLenses(new THREE.Group().add(lens, trim), glow);
    expect(lens.material.emissiveMap).toBe(glow);
    expect(trim.material.emissiveMap).toBeNull();
    // (one twin a picture, however many vehicles have it)
    expect(ownGlow(map)).not.toBe(map);
    expect(ownGlow(map)).toBe(ownGlow(map));
  });
});

it('a mesh that stands for a part of a car mirrors what the part would (the four wheels drawn as one)', () => {
  const part = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()), all = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  const street = {};
  standsFor(all, part);
  expect('envNode' in all.material).toBe(false);
  Object.assign(part.material, { envNode: street });
  standsFor(all, part);
  expect((all.material as { envNode?: unknown }).envNode).toBe(street);
});
