import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NIGHT, PRESETS, atNightLevel } from '../render/Environment';
import { PARTICLE_LIGHT, particleLook, puffLook, rainLook } from './particleLight';

const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const ambient = (look: ReturnType<typeof particleLook>) => look.ambient.value as THREE.Color;
const direct = (look: ReturnType<typeof particleLook>) => look.direct.value as THREE.Color;

describe('the light on rain, spray and smoke', () => {
  it('leaves the dawn as it was: the puffs keep their day colour, and lamps and beams add nothing', () => {
    const look = particleLook();
    for (const day of ['#d9d4cf', '#c4c1bd', '#cfc9c2']) {
      puffLook(look, atNightLevel(PRESETS.dawn), 0.75, day);
      expect(ambient(look).equals(new THREE.Color(day))).toBe(true);
      expect(luma(direct(look))).toBe(0);
    }
  });

  it('lights a puff by night with the night\'s own light, at the night\'s level, and lets the lamps in', () => {
    const look = particleLook();
    puffLook(look, atNightLevel(PRESETS.night, 1), 0.75, '#d9d4cf');
    const full = luma(ambient(look));
    puffLook(look, atNightLevel(PRESETS.night, NIGHT.level), 0.75, '#d9d4cf');
    expect(luma(ambient(look))).toBeCloseTo(full * NIGHT.level, 9);
    // (a matt cloud of that albedo, half of it turned to the light)
    expect(direct(look).r).toBeCloseTo((PARTICLE_LIGHT.puff * 0.75) / Math.PI, 9);
    // the moon and the night's sky give a puff under half of the colour it was drawn in, unlit, up to 12-16
    // (#7d8794 times the square root of the night's level)
    expect(luma(ambient(look))).toBeLessThan((luma(new THREE.Color('#7d8794')) * Math.sqrt(NIGHT.level)) / 2);
    expect(luma(ambient(look))).toBeGreaterThan(0);
  });

  it('gives the rain next to nothing from the cloudy sky: a streak is seen by a lamp', () => {
    const look = particleLook();
    rainLook(look, atNightLevel(PRESETS.rain));
    expect(luma(ambient(look))).toBeLessThan(0.01);
    expect(direct(look).g).toBeCloseTo(PARTICLE_LIGHT.rainDirect / Math.PI, 9);
  });
});
