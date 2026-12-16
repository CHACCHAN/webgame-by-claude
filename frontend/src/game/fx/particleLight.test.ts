import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NIGHT, PRESETS, atNightLevel } from '../render/Environment';
import { FORWARD } from '../render/volumetricLights';
import { PARTICLE_LIGHT, hgPhase, particleLook, puffLook, rainLook, rainPhase } from './particleLight';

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

  // (the shaders' `phase` / `twoLobes` have these twins: a sign written backwards there would be backwards here too)
  const mean = (p: (c: number) => number) => {
    // the average over every direction (dΩ = 2π dc): 1 for a phase that loses nothing and makes nothing
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) sum += p(-1 + (2 * (i + 0.5)) / n);
    return sum / n;
  };

  it('sends a puff\'s light forward: brighter looking into a lamp than along its light, nothing gained or lost', () => {
    expect(mean((c) => hgPhase(c, FORWARD))).toBeCloseTo(1, 3);
    // (c: where the light goes against the ray from the eye; -1 = looking into the lamp)
    expect(hgPhase(-1, FORWARD)).toBeGreaterThan(4);
    expect(hgPhase(1, FORWARD)).toBeLessThan(0.3);
    expect(hgPhase(0.3, 0)).toBe(1);
  });

  it('lets the rain glint back along one\'s own beam, and keeps it as it was looking into or across a lamp', () => {
    expect(mean((c) => rainPhase(c))).toBeCloseTo(1, 3);
    // along the beam (the bumper and chase cameras): several times what the forward lobe alone gave
    expect(rainPhase(1)).toBeGreaterThan(8 * hgPhase(1, PARTICLE_LIGHT.rainForward));
    expect(rainPhase(1)).toBeGreaterThan(1.5);
    // into a lamp and across one: within a quarter of the forward lobe alone
    for (const c of [-1, -0.5, 0]) expect(Math.abs(rainPhase(c) / hgPhase(c, PARTICLE_LIGHT.rainForward) - 1)).toBeLessThan(0.25);
  });
});
