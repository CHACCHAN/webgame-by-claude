import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PRESETS } from './Environment';
import { REAL_DISC, SKY, SKY_LOOK, aimSky, setSky } from './sky';
import type { CityDef } from '../track/landforms';

type V4 = THREE.Vector4;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rows = (u: unknown): V4[] => (u as any).array;
const flat = () => 0;
const city = (x: number, z: number, r: number, density: number): CityDef => ({ x, z, rx: r, rz: r, angle: 0, density, downtown: 0 });
const moon = (p: typeof PRESETS.night) => ({ ...p, keyDir: new THREE.Vector3(0.38, 0.5, 0.78).normalize() });

describe('the sky', () => {
  it('tells every material what lights the rain: a plain one at rest keeps whatever is not the renderer\'s own', () => {
    // (`townsInRain` in the one fog node; three.js does not look at the haze when it leaves a sign alone, and yesterday's rain hung over it)
    for (const u of [SKY.glow, SKY.overcast]) expect((u as unknown as { groupNode: { shared: boolean; name: string } }).groupNode).toMatchObject({ shared: true, name: 'render' });
  });

  it('stands a town\'s glow over that town only, fading with its distance', () => {
    setSky(moon(PRESETS.night), false, [city(3000, 0, 1200, 1), city(0, -8000, 1200, 1)], 1, flat);
    aimSky(new THREE.Vector3(0, 50, 0));
    const [east, north, none] = rows(SKY.towns);
    expect(east.x).toBeCloseTo(1, 6);
    expect(east.y).toBeCloseTo(0, 6);
    expect(north.y).toBeCloseTo(-1, 6);
    expect(east.w).toBeGreaterThan(north.w);
    expect(none.w).toBe(0);
    // the camera moves on: the glow stays over the town
    aimSky(new THREE.Vector3(3000, 50, -3000));
    expect(rows(SKY.towns)[0].y).toBeCloseTo(1, 6);
  });

  it('keeps a small town\'s light low, in the air and on the cloud base', () => {
    setSky(moon(PRESETS.rain), false, [city(2000, 0, 1200, 1), city(0, 2000, 200, 1)], 1, flat);
    aimSky(new THREE.Vector3(0, 50, 0));
    const [town, village] = rows(SKY.townsUp);
    // (1 / the height the air is lit to, seen from here: the village's is lower)
    expect(village.x).toBeGreaterThan(town.x * 4);
    const [townDeck, villageDeck] = rows(SKY.townsDeck);
    expect(villageDeck.w).toBeLessThan(townDeck.w / 4);
  });

  it('has no town glow at dawn, nor on a course without towns', () => {
    setSky(PRESETS.dawn, true, [city(2000, 0, 1200, 1)], 1, flat);
    aimSky(new THREE.Vector3());
    expect(rows(SKY.towns).every((t) => t.w === 0)).toBe(true);
    setSky(moon(PRESETS.night), false, [], 1, flat);
    aimSky(new THREE.Vector3());
    expect(rows(SKY.towns).every((t) => t.w === 0)).toBe(true);
    expect(rows(SKY.townsDeck).every((t) => t.w === 0)).toBe(true);
  });

  it('shows no moon, no glare and no stars under closed cloud, and no band above the earth\'s shadow at night', () => {
    setSky(moon(PRESETS.rain), false, [], 1, flat);
    for (const u of [SKY.glare, SKY.disc, SKY.cloudLit]) expect(u.value.r + u.value.g + u.value.b).toBe(0);
    expect(SKY.stars.value).toBe(0);
    setSky(moon(PRESETS.night), false, [], 1, flat);
    expect(SKY.belt.value.r + SKY.belt.value.g + SKY.belt.value.b).toBe(0);
    expect(SKY.disc.value.r).toBeGreaterThan(0);
  });

  it('lets the band above the earth\'s shadow go as the sun climbs', () => {
    const at = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      setSky({ ...PRESETS.dawn, keyDir: new THREE.Vector3(Math.cos(a), Math.sin(a), 0) }, true, [], 1, flat);
      return SKY.belt.value.r;
    };
    expect(at(1)).toBeGreaterThan(at(9));
    expect(at(9)).toBeGreaterThan(0);
    expect(at(20)).toBe(0);
  });

  it('draws the discs at the size chosen (live)', () => {
    const was = SKY_LOOK.disc;
    SKY_LOOK.disc = 1;
    aimSky(new THREE.Vector3());
    expect(SKY.discR.value).toBeCloseTo(REAL_DISC, 9);
    SKY_LOOK.disc = 6.5;
    aimSky(new THREE.Vector3());
    expect(SKY.discR.value).toBeCloseTo(REAL_DISC * 6.5, 9);
    SKY_LOOK.disc = was;
  });
});
