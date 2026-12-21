import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Game } from '../Game';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { trainCars } from '../vehicle/trains';

function garage(id: keyof typeof COURSES) {
  const course = COURSES[id], track = new Track(course.design);
  const game: Game = Object.assign(Object.create(Game.prototype), {
    track, course, terrain: { heightAt: () => 0 }, quality: { shadows: false }, env: { preset: { lampsOn: 0 } },
    root: new THREE.Group(), lights: { showroom: new THREE.SpotLight() }, camera: new THREE.PerspectiveCamera(38, 16 / 9),
    garageFocus: new THREE.Vector3(), garageFitFor: {}, garageLens: 1, garageFraming: { right: 0, up: 0, zoom: 1 },
    phase: 'garage', garageAngle: 0, emit() {}, setPhase() {},
    clearRace() { game['garageCar']?.dispose(); game.root.clear(); game['garageHull'] = null; },
  });
  const park = (carId: 'l0' | 'e5' | 'e231' | 'r34') => {
    game['buildGarage']({ ask: 1, carId, color: undefined, deadline: 0 });
    return game['garageCar']!;
  };
  return { game, park, track };
}

describe('parking a train in the garage', () => {
  it.each(['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline'] as const)('clears the summit equipment and follows the grade on %s', (id) => {
    const { game, park, track } = garage(id);
    for (const model of ['e231', 'l0', 'e5'] as const) {
      const car = park(model), spec = trainCars(car.spec.train!);
      const rear = game['garageSpot'] - spec[0].length + spec[0].front;
      expect(rear).toBeGreaterThan(id === 'tenrou-skyline' ? track.startS + 10 : 82 + 5);
      if (id === 'tenrou-skyline') expect(game['garageSpot'] + spec[0].front).toBeLessThan(track.startS + 60);
      for (const [j, coach] of car.rig.train!.cars.entries()) {
        for (const side of [-1, 1]) {
          const p = coach.localToWorld(new THREE.Vector3(0, 0, side * spec[j].bogies / 2));
          const hit = track.project(p.x, p.y, p.z);
          expect(hit.s).toBeGreaterThan(0);
          expect(Math.abs(hit.height)).toBeLessThan(0.005);
          expect(Math.abs(hit.lateral)).toBeLessThan(1);
        }
      }
    }
    expect(park('r34').root.position).toEqual(track.pointAt(track.startS - 14, 0.6));
    game['garageCar']!.dispose();
  });

  it('keeps the relative drag zoom and cuts to the new spot in the first frame', () => {
    const { game, park } = garage('oboro-downhill');
    park('r34');
    game['garageCamera'](3);
    game.orbitGarage(20, 10);
    game.zoomGarage(1.08);
    const zoom = game['garageOrbit']!.dist / game['garageScale'];
    park('e231');
    game['garageCamera'](1 / 60);
    const position = game.camera.position.clone();
    game['garageCamera'](3);
    expect(position.distanceTo(game.camera.position)).toBeLessThan(1e-5);
    expect(game['garageOrbit']!.dist / game['garageScale']).toBeCloseTo(zoom);
    game['garageCar']!.dispose();
  });

  it('keeps the original position outside the passes', () => {
    const { park, track } = garage('edwards');
    const car = park('l0');
    expect(car.root.position).toEqual(track.pointAt(track.startS - 14, 0.6));
    car.dispose();
  });

  it('reuses both parking spots but never a different course’s occluders', () => {
    const { game, park } = garage('oboro-downhill');
    Object.assign(game, {
      scenery: { group: new THREE.Group() }, garageOccludersAt: new THREE.Vector3(), kept: new Map(), restoring: new Set(),
    });
    const gather = (id: 'r34' | 'l0') => {
      park(id);
      game['garageHull'] = new Float32Array(game['garageFocus'].toArray());
      game['garageClearPart'](1, 3);
      return game['garageOccluders'];
    };
    const first = gather('r34');
    const both = gather('l0');
    expect(both).not.toBe(first);
    expect(gather('r34')).toBe(both);
    expect(gather('l0')).toBe(both);
    Object.assign(game, { scenery: { group: new THREE.Group() } });
    expect(gather('r34')).not.toBe(both);
    expect(game['garageOccludersWithin']).toBeLessThan(30);
    game['disposeWorld']({
      scenery: game.scenery, env: { group: new THREE.Group(), dispose() {} }, physics: { dispose() {} },
    } as Parameters<Game['disposeWorld']>[0]);
    expect(game['garageOccluders']).toBeNull();
    expect(game['garageOccludersScenery']).toBeNull();
    game['garageCar']!.dispose();
  });

  it('shows the side of the lead car in a shallow picker strip and restores the full swing for the catalogue', () => {
    const { game, park } = garage('oboro-downhill');
    const car = park('l0');
    car.rig.train!.cars[0].name = 'car0';
    game.camera.aspect = 844 / 390;
    game.camera.updateProjectionMatrix();
    game.garageFraming = { zoom: 2, right: -3, up: -2, free: { left: 0.04, right: 1, top: 0.85, bottom: 0.41 } };
    game['garageCamera'](0);
    expect(game['garageFit'].swing).toEqual([-0.5, 0]);
    game.garageFraming = { zoom: 2, right: 1, up: 0, free: { left: -0.85, right: -0.1, top: 0.8, bottom: -0.8 } };
    game['garageCamera'](0);
    expect(game['garageFit'].swing).toBeUndefined();
    car.dispose();
  });
});
