import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshLambertNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { PRESETS } from './Environment';
import { airDensity, airLight, airProfile, throughAir, transmission } from './atmosphere';
import { airShadeFrom, distantAir, shadedBefore } from './farAir';
import type { FarShade } from './farShade';

describe('aerial perspective', () => {
  it('keeps the road ahead readable and separates ridges in the valley from higher ones', () => {
    for (const p of Object.values(PRESETS)) {
      const a = airProfile(p, 320);
      expect(transmission(0, 320, a)).toBe(1);
      expect(transmission(100, 320, a)).toBeGreaterThan(0.94);
      expect(transmission(350, 320, a)).toBeLessThan(transmission(100, 320, a));
      expect(transmission(700, 500, a)).toBeGreaterThan(transmission(700, 100, a));
      expect(airDensity(320, a)).toBe(1);
      expect(airDensity(10000, a)).toBeGreaterThan(0.5);
      expect(airDensity(-10000, a)).toBeLessThan(1.5);
    }
  });
  it('closes the view in rain, including distant additive lights', () => {
    const a = airProfile(PRESETS.rain, 0);
    expect(transmission(500, 0, a)).toBeGreaterThan(0.2);
    expect(transmission(500, 0, a)).toBeLessThan(0.35);
    expect(transmission(1000, 0, a)).toBeLessThan(0.02);
    expect(transmission(2500, 0, a)).toBeLessThan(1e-10);
  });
  it('is told to every shader at once: a plain sign at rest would keep the haze of the time of day before', () => {
    const groups: string[] = [];
    for (const n of [airLight(vec3(0, 1, 0)), throughAir(float(10), float(0))]) {
      (n as unknown as { traverse(f: (n: { isUniformNode?: boolean; groupNode?: { name: string } }) => void): void }).traverse((u) => {
        if (u.isUniformNode) groups.push(u.groupNode!.name);
      });
    }
    expect(new Set(groups)).toEqual(new Set(['render']));
    expect(groups.length).toBeGreaterThanOrEqual(5);
  });
});

describe('the air before a hill in its own shadow (farAir.ts)', () => {
  it('replaces the scene\'s fog where the land\'s shade is baked, and leaves it alone where none is', () => {
    const plain = new MeshLambertNodeMaterial();
    airShadeFrom(null), shadedBefore(plain);
    expect(plain.fog).toBe(true), expect(plain.outputNode).toBeNull();
    airShadeFrom({ frame: new THREE.Vector4(), scale: new THREE.Vector4(), roofStep: 1, atlas: { texture: new THREE.DataTexture() } } as unknown as FarShade);
    const near = new MeshLambertNodeMaterial(), ridge = new MeshStandardNodeMaterial();
    shadedBefore(near), distantAir(ridge);
    airShadeFrom(null);
    for (const m of [near, ridge]) expect(m.fog).toBe(false), expect(m.outputNode).toBeTruthy();
  });
});
