import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FILM_LAMPS, FILM_VEHICLE_LAMPS, WET_ROAD, filmEmitters, filmList, inView, landClear, pickLamps, type FilmView, type LampCarrier } from './wetRoad';
import type { VolumeSpot } from './volumetricLights';
import { packDip } from './beamPattern';
import { KIND_TRAITS } from '../vehicle/kinds';

const flat = () => 0;
const view = (): FilmView => ({ eye: new THREE.Vector3(0, 1.5, 0), forward: new THREE.Vector3(0, 0, 1), halfWidth: 0.6 });
const lamp = (x: number, z: number, y = 7) => ({ position: new THREE.Vector3(x, y, z), color: new THREE.Color(1, 0.5, 0.1) });

describe('the lamps seen in a wet road', () => {
  it('looks for them in the view and its width only', () => {
    const v = view();
    expect(inView(v, 0, 100)).toBe(1);
    expect(inView(v, 0, -100)).toBe(0);
    expect(inView(v, 100, 0)).toBe(0);
    // (just past the edge of the picture: faded, not cut)
    const edge = inView(v, Math.sin(0.75) * 100, Math.cos(0.75) * 100);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it('takes the nearest, and the furthest it takes counts for nothing at the list end', () => {
    const lamps = Array.from({ length: 40 }, (_, k) => lamp(k % 2 ? 4 : -4, 20 + k * 9));
    const picked = pickLamps(view(), lamps, WET_ROAD.reach, flat);
    expect(picked.length).toBe(FILM_LAMPS);
    for (let k = 1; k < picked.length; k++) expect(picked[k].d).toBeGreaterThanOrEqual(picked[k - 1].d);
    expect(picked[0].w).toBeCloseTo(1, 5);
    // the next one out lies just beyond the last: the last one is nearly gone
    expect(picked[picked.length - 1].w).toBeLessThan(0.2);
  });

  it('leaves out what the land hides', () => {
    const ridge = (_x: number, z: number) => (z > 40 && z < 60 ? 30 : 0);
    expect(landClear(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 7, 100), flat)).toBe(1);
    expect(landClear(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 7, 100), ridge)).toBe(0);
    const picked = pickLamps(view(), [lamp(0, 100)], WET_ROAD.reach, ridge);
    expect(picked[0].w).toBe(0);
  });

  // a car 30 m ahead, driving away (heading 1) or coming towards the camera (−1); its lamps dipped as said
  const car = (heading: 1 | -1, dip = 1, kink = 1): LampCarrier => ({
    beamsInto(pool: VolumeSpot[], at: number) {
      const b = pool[at];
      b.position.set(0.7, 0.7, 30 + 2 * heading);
      b.direction.set(0, -0.02, heading).normalize();
      b.up.set(0, 1, 0);
      b.color.set(1, 1, 1);
      b.intensity = 3000;
      b.dip = dip;
      b.kink = kink;
      return 1;
    },
    tailImages(add) {
      add(new THREE.Vector3(0.7, 0.9, 30 - 2 * heading), new THREE.Vector3(0, 0, -heading), new THREE.Color(3.4, 0.1, 0.05));
    },
  });

  it('gives the places of lamps behind houses to those that are seen', () => {
    // forty lamps ahead, every other one behind a house
    const lamps = Array.from({ length: 40 }, (_, k) => lamp(k % 2 ? 5 : -5, 20 + 6 * k)), clear = (_: THREE.Vector3, at: THREE.Vector3) => (at.x < 0 ? 0 : 1);
    const picked = pickLamps(view(), lamps, WET_ROAD.reach, flat, clear);
    expect(picked.length).toBe(FILM_LAMPS);
    expect(picked.every((p) => p.lamp.position.x > 0)).toBe(true);
    expect(picked.map((p) => p.d)).toEqual(picked.map((p) => p.d).sort((a, b) => a - b));
    // the last one is just before the next one out: it counts for next to nothing
    expect(picked[0].w).toBe(1);
    expect(picked[FILM_LAMPS - 1].w).toBeLessThan(0.15);
    // nothing in the way: the same list as on a course
    const all = pickLamps(view(), lamps, WET_ROAD.reach, flat, () => 1).map((p) => [p.lamp, p.w]);
    expect(all).toEqual(pickLamps(view(), lamps, WET_ROAD.reach, flat).map((p) => [p.lamp, p.w]));
  });

  it('uses the exit radius and radiance of a jet in place of tail-lamp photometry', () => {
    const jet: LampCarrier = {
      beamsInto: () => 0,
      tailImages(add) {
        for (const x of [-1, 1]) add(new THREE.Vector3(x, 2.2, 11), new THREE.Vector3(0, 0, -1), new THREE.Color(4, 2, 1), 0.5);
      },
    };
    filmEmitters(view(), 1, [], 0, flat, [jet]);
    const { lamps, heads, tails, rows } = filmList();
    expect([lamps, tails, heads]).toEqual([0, 2, 2]);
    for (const i of [0, 4]) {
      expect(rows[i][3]).toBe(0.5);
      expect(rows[i + 1]).toEqual([1, 0.5, 0.25, 3.142]);
      expect(rows[i + 3][3]).toBe(4);
    }
  });

  it('shows a tail lamp to a viewer behind the car and a headlamp to one in front, never the other way', () => {
    // driving away from the camera: its tail lamp only
    filmEmitters(view(), 1, [], 0, flat, [car(1)]);
    let list = filmList();
    expect(list.lamps).toBe(0);
    expect(list.tails).toBe(1);
    expect(list.heads).toBe(1);
    // coming towards it: its headlamp only
    filmEmitters(view(), 1, [], 0, flat, [car(-1)]);
    list = filmList();
    expect(list.tails).toBe(0);
    expect(list.heads).toBe(1);
    // a dry road: nothing
    filmEmitters(view(), 0, [lamp(0, 50)], 170, flat, [car(-1)]);
    expect(filmList().heads).toBe(0);
  });

  it("gives a headlamp's image its dip and its kind's kink in one number, the autobahn's traffic a car's", () => {
    // (the row after the position and the tint: where it shines, and `packDip` in its fourth place)
    const packed = () => {
      const list = filmList();
      expect(list.heads - list.tails).toBe(1);
      return list.rows[list.tails * 4 + 2][3];
    };
    for (const [dip, kink] of [[1, 1], [0.5, 0], [0, 1], [0.25, 1], [1, 0]]) {
      filmEmitters(view(), 1, [], 0, flat, [car(-1, dip, kink)]);
      expect(packed(), `dip ${dip} kink ${kink}`).toBe(packDip(dip, kink));
    }
    expect(packDip(1, 1)).toBe(3);
    expect(packDip(0.5, 0)).toBe(0.5);
    // the oncoming traffic: dipped cars
    filmEmitters(view(), 1, [], 0, flat, [], (_eye, _reach, add) => add(true, new THREE.Vector3(-3, 0.7, 40), new THREE.Vector3(0, 0, -1), new THREE.Color(1, 1, 1), 1));
    expect(packed()).toBe(packDip(1, KIND_TRAITS.car.kink));
  });

  it('keeps to its slots', () => {
    const many: LampCarrier[] = Array.from({ length: 20 }, (_, k) => ({
      beamsInto: () => 0,
      tailImages(add) {
        add(new THREE.Vector3(1, 0.9, 10 + k * 5), new THREE.Vector3(0, 0, -1), new THREE.Color(3, 0.1, 0.05));
        add(new THREE.Vector3(-1, 0.9, 10 + k * 5), new THREE.Vector3(0, 0, -1), new THREE.Color(3, 0.1, 0.05));
      },
    }));
    filmEmitters(view(), 1, Array.from({ length: 30 }, (_, k) => lamp(5, 30 + 10 * k)), 170, flat, many);
    const list = filmList();
    expect(list.lamps).toBeLessThanOrEqual(FILM_LAMPS);
    expect(list.heads - list.lamps).toBeLessThanOrEqual(FILM_VEHICLE_LAMPS);
  });
});
