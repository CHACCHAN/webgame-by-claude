import * as THREE from 'three';
import { hiddenShare, roadsideOccluders, vehicleHull } from './garageFit';
import type { PhotoPlace } from './PhotoCamera';

/** What the photo mode's camera has round it, in the town and on a course: the ground, and what covers it. */

/** the town's surfaces (`CityPhysics`): the highest one at a place that lies under `from`, the land alone, and what stands about */
export interface Surfaces {
  surface(x: number, z: number, from: number): number | null;
  heightAt(x: number, z: number): number | null;
}
/** the thickest deck (m), a tunnel's clear height and the earth left over its roof (`city/structures.ts`) */
const DECK = 1.3, CLEAR = 4.9, EARTH = 0.35;
/** what lies less than this over the ground covers nothing: a kerb, the steps of the survey (m) */
const LEAST = 2.5;

/** the underside of the lowest thing over a place of the town */
export function townRoof(town: Surfaces, x: number, z: number, ground: number): number {
  const above = (y: number | null): y is number => y !== null && y > ground + LEAST;
  let over = town.surface(x, z, ground + 80);
  if (!above(over)) return Infinity;
  // (from the highest down: an expressway over a street's bridge over the road)
  for (let k = 0; k < 4; k++) {
    const next = town.surface(x, z, over - DECK);
    if (!above(next) || next >= over) break;
    over = next;
  }
  const land = town.heightAt(x, z);
  return land !== null && Math.abs(land - over) < 0.01 ? Math.min(ground + CLEAR, land - EARTH) : over - DECK;
}

/**
 * What share of a vehicle the things beside a road hide from a place near it: rails, walls, posts, signs. Not other
 * vehicles, nor trees (those exist in their shaders only). `aside`: the parts of `scope` that are none of these.
 */
export function hiddenBehind(vehicle: THREE.Object3D, scope: THREE.Object3D, aside: (o: THREE.Object3D) => boolean): (eye: THREE.Vector3) => number {
  const hull = vehicleHull(vehicle), box = new THREE.Box3().setFromArray(hull), size = box.getSize(new THREE.Vector3());
  const about = roadsideOccluders(scope, box.getCenter(new THREE.Vector3()), 8 + 1.5 * Math.max(size.x, size.z), aside);
  return (eye) => hiddenShare(eye, hull, about, 4);
}

/** `land`: the ground where the town's tiles do not say (they stand only round the vehicle) */
export const townPlace = (town: Surfaces, land: (x: number, z: number) => number, openWay: PhotoPlace['openWay'], light: THREE.Vector3 | null): PhotoPlace => ({
  groundAt: (x, z, from) => town.surface(x, z, from) ?? land(x, z),
  roofAt: (x, z, ground) => townRoof(town, x, z, ground),
  openWay,
  light,
});

/** from the top of a rock shed's roof (`SceneryResult.covers`) to under the beam at its edge (m) */
const SLAB = 1.5;

/** A course: the land, and the roofs over the road near the vehicle (`SceneryResult.covers`: 4 corners x, z and the roof's top). */
export function coursePlace(land: (x: number, z: number) => number, covers: Float32Array, at: { x: number; z: number }, light: THREE.Vector3 | null): PhotoPlace {
  const near: number[] = [];
  for (let o = 0; o + 8 < covers.length; o += 9) if (Math.hypot(covers[o] - at.x, covers[o + 1] - at.z) < 70) near.push(o);
  return {
    groundAt: land,
    roofAt: (x, z, ground) => {
      let low = Infinity;
      for (const o of near) {
        const top = covers[o + 8];
        if (top < ground + LEAST || top - SLAB >= low) continue;
        let left = 0, right = 0;
        for (let k = 0; k < 4; k++) {
          const i = o + 2 * k, j = o + 2 * ((k + 1) % 4), s = (covers[j] - covers[i]) * (z - covers[i + 1]) - (covers[j + 1] - covers[i + 1]) * (x - covers[i]);
          if (s >= 0) left++;
          if (s <= 0) right++;
        }
        if (left === 4 || right === 4) low = top - SLAB;
      }
      return low;
    },
    openWay: null,
    light,
  };
}
