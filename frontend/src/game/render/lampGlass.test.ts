import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GLOWING, lightLenses } from './carAssets';
import { standsFor } from './carSurface';

describe('what burns behind the lenses', () => {
  it('has a painted picture for every car that is said to have one', () => {
    for (const id of GLOWING) expect(existsSync(new URL(`../../../public/textures/lamps/${id}.webp`, import.meta.url)), id).toBe(true);
  });

  it('never gives a lens one texture in two slots: three.js would read it as a shader of its own', () => {
    const map = new THREE.Texture(), glow = new THREE.Texture();
    const lens = (name: string) => new THREE.Mesh(new THREE.BufferGeometry(), Object.assign(new THREE.MeshStandardMaterial({ map }), { name }));
    const [plain, painted, trim] = [lens('taillight'), lens('taillight'), lens('trim')];
    lightLenses(plain, null);
    lightLenses(new THREE.Group().add(painted, trim), glow);
    expect(plain.material.emissiveMap).toBeTruthy();
    expect(plain.material.emissiveMap).not.toBe(map);
    expect(painted.material.emissiveMap).toBe(glow);
    expect(trim.material.emissiveMap).toBeNull();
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
