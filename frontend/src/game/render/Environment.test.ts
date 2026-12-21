import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LAND, NIGHT, PRESETS, atNightLevel, groundLight } from './Environment';
import { transmission, airProfile } from './atmosphere';
import { LAMP_BEAM } from './lampField';

const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const moonUp = (p: typeof PRESETS.night) => ({ ...p, keyDir: new THREE.Vector3(0.38, 0.5, 0.78).normalize() });

describe('the night\'s light', () => {
  it('is one level on the moon and the sky of the night presets, and none of the day\'s', () => {
    for (const level of [1, 0.5, NIGHT.level, 0.1, 0]) {
      for (const tod of ['night', 'rain'] as const) {
        const p = atNightLevel(PRESETS[tod], level);
        expect(p.keyIntensity).toBeCloseTo(PRESETS[tod].keyIntensity * level, 9);
        expect(p.hemiIntensity).toBeCloseTo(PRESETS[tod].hemiIntensity * level, 9);
        // (the sky dome, the fog and the exposure are not the land's light)
        for (const k of ['zenith', 'horizon', 'fog', 'fogDensity', 'exposure', 'lampsOn', 'haze'] as const) expect(p[k]).toBe(PRESETS[tod][k]);
      }
      expect(atNightLevel(PRESETS.dawn, level)).toEqual(PRESETS.dawn);
    }
    expect(atNightLevel(PRESETS.night)).not.toBe(PRESETS.night);
  });

  it('leaves the street lamps the light of the picture: level ground outside their pools gets under a fiftieth of the road under a lamp (the owner\'s level, 12-16)', () => {
    const c = new THREE.Color();
    // (the road under a lamp gets `LAMP_BEAM` units from its pool alone)
    const night = luma(groundLight(moonUp(atNightLevel(PRESETS.night)), c));
    const rain = luma(groundLight(moonUp(atNightLevel(PRESETS.rain)), c));
    expect(night).toBeLessThan(LAMP_BEAM / 50);
    expect(night).toBeGreaterThan(LAMP_BEAM / 1000);
    // under cloud it is darker than under the moon, and not black
    expect(rain).toBeLessThan(night);
    expect(rain).toBeGreaterThan(night / 10);
    // v3.4.1's level was above that
    expect(luma(groundLight(moonUp(atNightLevel(PRESETS.night, 1)), c))).toBeGreaterThan(LAMP_BEAM / 50);
  });

  it('has no light with a direction under closed cloud', () => {
    for (const p of Object.values(PRESETS)) if (p.overcast >= 1) expect(p.keyIntensity).toBe(0);
    expect(PRESETS.rain.overcast).toBe(1);
    expect(PRESETS.rain.disc).toBe(0);
    // (the far view closes in: nothing is left of the land at 1 km, a third at 500 m)
    const air = airProfile(PRESETS.rain, 150);
    const left = (d: number) => transmission(d, 150, air);
    expect(left(1000)).toBeLessThan(0.02);
    expect(left(500)).toBeGreaterThan(0.2);
    expect(left(100)).toBeGreaterThan(0.94);
  });

  it('gives the mirrored ground what level land sends back, whatever the time of day', () => {
    const c = new THREE.Color();
    const p = moonUp(PRESETS.dawn);
    groundLight(p, c);
    // the sky's light and the sun's on level ground (0.7: some of it lies in a shadow)
    const sky = new THREE.Color(p.hemiSky).multiplyScalar(p.hemiIntensity), sun = new THREE.Color(p.keyColor).multiplyScalar(p.keyIntensity * p.keyDir.y * 0.7);
    expect(c.r).toBeCloseTo(sky.r + sun.r, 9);
    expect(c.b).toBeCloseTo(sky.b + sun.b, 9);
    // a sun under the horizon gives none
    expect(groundLight({ ...p, keyDir: new THREE.Vector3(0, -0.2, 1).normalize() }, c).r).toBeCloseTo(sky.r, 9);
    expect(LAND).toBeCloseTo(0.12 / Math.PI, 9);
  });
});
