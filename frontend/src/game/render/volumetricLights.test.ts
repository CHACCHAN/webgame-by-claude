import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { glowingLamps, updateVolume, volume } from './volumetricLights';

/** a street's lamps, on both sides, `every` m apart */
const street = (every: number, n: number) => Array.from({ length: n }, (_, i) => ({ position: new THREE.Vector3(i % 2 ? 9 : -9, 8, Math.floor(i / 2) * every), color: new THREE.Color('#ffd9a0') }));
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, 16000);
const at = (z: number) => {
  camera.position.set(0, 2, z), camera.lookAt(0, 2, z + 50);
  updateVolume(camera);
  return glowingLamps();
};

describe('the lamps in the haze', () => {
  afterEach(() => Object.assign(volume, { density: 0, lampIntensity: 0, lamps: [] }));

  it('light up and go out little by little on a street with more lamps than the pass takes', () => {
    Object.assign(volume, { density: 0.002, lampIntensity: 100, lamps: street(15, 120) });
    const full = Math.max(...at(400).map((l) => l.w)), by = (z: number) => new Map(at(z).map((l) => [l.i, l.w]));
    let before = by(400), most = 0;
    for (let z = 400.25; z < 460; z += 0.25) {
      const now = by(z);
      for (const i of new Set([...now.keys(), ...before.keys()])) most = Math.max(most, Math.abs((now.get(i) ?? 0) - (before.get(i) ?? 0)));
      before = now;
    }
    // (a quarter of a metre further on: a few hundredths of a near lamp's light, not a whole lamp)
    expect(most / full).toBeLessThan(0.05);
  });

  it('reach as far as before where fewer lamps stand near', () => {
    Object.assign(volume, { density: 0.002, lampIntensity: 100, lamps: street(60, 40) });
    const seen = at(600), far = seen[seen.length - 1];
    expect(seen.length).toBeLessThan(16);
    expect(far.d).toBeGreaterThan(150);
    expect(seen.find((l) => l.d > 100)!.w).toBeGreaterThan(0.5 * seen[1].w);
  });

  it('lay no veil over the picture beside a lamp: from inside its light the air gives back what so thin a haze does', () => {
    Object.assign(volume, { density: 0.008, lampIntensity: 100, lamps: [{ position: new THREE.Vector3(3.5, 7, 0), color: new THREE.Color('#ffffff') }] });
    const w = (z: number) => at(z)[0].w, afar = w(-50);
    expect(w(0) / afar).toBeLessThan(0.25);
    expect(w(-26) / afar).toBeGreaterThan(0.6);
    // (little by little, or the picture would jump as the car comes nearer)
    for (let z = -50; z < 50; z += 0.5) expect(Math.abs(w(z + 0.5) - w(z)) / afar).toBeLessThan(0.05);
  });
});
