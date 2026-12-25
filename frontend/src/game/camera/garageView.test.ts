import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Game } from '../Game';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { traitsOf } from '../vehicle/kinds';
import { garageFramingFor } from '../../ui/garage/picker';

// Flat road, straight along +Z. Run the game's camera, without a renderer or downloaded assets.
function garage() {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9);
  camera.position.set(2, 2, 1);
  const root = new THREE.Group();
  const lead = new THREE.Mesh(new THREE.BoxGeometry(3, 3.1, 27));
  lead.name = 'car0';
  lead.position.set(0, 1.55, -7);
  root.add(lead);
  const view = traitsOf(CAR_SPECS.l0).garage;
  const framing = garageFramingFor({ w: 1920, h: 1080 }, { left: 877, right: 1920, top: 66, bottom: 433 }, view);
  const game: Game = Object.assign(Object.create(Game.prototype), {
    camera, terrain: { heightAt: () => 0 }, garageSides: () => [Math.PI / 2, -Math.PI / 2, 0, Math.PI],
    garageCar: { spec: CAR_SPECS.l0, root }, garageFraming: framing, garageFitFor: {}, garageAngle: 0.6,
    garageLift: 1.7, garageScale: view.scale, garageLens: 1, garageViewYaw: Math.PI / 2, garageFocus: new THREE.Vector3(0, 0, -7),
  });
  return { game, camera, lead, framing };
}

describe('automatic garage views', () => {
  it('fits the leading car from the first frame and throughout the swing', () => {
    const { game, camera, lead, framing } = garage();
    const p = new THREE.Vector3(), a = lead.geometry.attributes.position;
    let margin = Infinity;
    for (let j = 0; j < 950; j++) {
      game['garageCamera'](1 / 30);
      camera.updateMatrixWorld();
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(lead.matrixWorld).project(camera);
        margin = Math.min(margin, p.x - framing.free.left, framing.free.right - p.x, framing.free.top - p.y, p.y - framing.free.bottom);
      }
    }
    expect(margin).toBeGreaterThan(0);
  });

  it('keeps a clear side view over a wider swing looking through the following cars', () => {
    const { game } = garage();
    Object.assign(game, { garageClearPart: () => game['garageViewYaw'] === Math.PI ? [-1, 1] : [-0.75, 0.75] });
    game['garageCamera'](1 / 60);
    expect(game['garageViewYaw']).toBe(Math.PI / 2);
    expect(game['garageFit'].swing).toEqual([-0.75, 0.75]);
  });

  it('prefers a clear three-quarter view to an end-on view inherited from a narrow window', () => {
    const { game } = garage();
    Object.assign(game, {
      garageViewYaw: 0,
      garageClearPart: (_zoom: number, width: number) => {
        if (game['garageViewYaw'] === 0) return [-1, 1];
        return game['garageViewYaw'] === Math.PI / 2 && width <= 0.5 ? [0.5, 1] : null;
      },
    });
    game['garageCamera'](1 / 60);
    expect(game['garageViewYaw']).toBe(Math.PI / 2);
    expect(game['garageFit'].swing).toEqual([0.5, 1]);
  });

  it('does not reframe the old vehicle for a pending selection', () => {
    const { game, framing } = garage();
    game['garageCamera'](1 / 60);
    const previous = game['garageFit'];
    Object.assign(game, { asked: 42, garageNext: { ask: 42 } });
    game.garageFraming = { ...framing, zoom: 3.5 };
    game['garageCamera'](1 / 60);
    expect(game['garageFit']).toBe(previous);
    game['garageNext'] = null;
    game['garageCamera'](1 / 60);
    expect(game['garageFit'].zoom).toBeGreaterThanOrEqual(3.5);
  });

  it('leaves direct shots and a hand-positioned camera on their own paths', () => {
    const { game, camera, framing } = garage();
    const initial = camera.position.clone();
    game.garageFraming = { right: 0, up: 0, zoom: 1 };
    game['garageCamera'](0);
    expect(camera.position).toEqual(initial);
    game.orbitGarage(74, 12);
    game.zoomGarage(0.9);
    const orbit = { ...game['garageOrbit']! };
    game.garageFraming = framing;
    game['garageCamera'](0);
    expect(camera.position).toEqual(initial);
    expect(game['garageOrbit']).toEqual(orbit);
  });

  it('in the town comes down from the deck the player stood on to the street the vehicle is shown on', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), { game, camera } = garage(), deck = (x: number, from: number) => Math.abs(x) < 9 && from >= 12;
    // (the town's `terrain` answers from where the eye was last, `City.heightAt`)
    Object.assign(game, {
      physics: { world }, terrain: { heightAt: (x: number) => (deck(x, camera.position.y + 1.5) ? 12 : 0) },
      city: { physics: { surface: (x: number, _z: number, from: number) => (deck(x, from) ? 12 : 0) } },
      garageCar: { spec: CAR_SPECS.r34, root: new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 4.6)) }, garageScale: 1, garageFocus: new THREE.Vector3(),
      garageFraming: { right: 0, up: 0, zoom: 1 },
    });
    for (const drag of [false, true]) {
      camera.position.set(0, 14, -5);
      if (drag) game.orbitGarage(40, 0);
      for (let i = 0; i < 240; i++) game['garageCamera'](1 / 60);
      expect(camera.position.y).toBeLessThan(5);
      expect(camera.position.y).toBeGreaterThan(1);
    }
    world.free();
  });

  it('in the town looks for a side from which no deck lies between its camera and the vehicle', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), { game } = garage(), p = new THREE.Vector3();
    // (an expressway 7 m over the street, 20 to 34 m to the left of it: right where a train's camera would stand)
    const surface = (x: number, _z: number, from: number) => (x > 20 && x < 34 && from >= 7 ? 7 : 0);
    Object.assign(game, { physics: { world }, terrain: { heightAt: () => 0 }, city: { physics: { surface } } });
    expect(game['houseFree'](new THREE.Vector3(38, 7.4, 0), p, 2.7)).toBe(false);
    expect(game['houseFree'](new THREE.Vector3(27, 7.4, 0), p, 2.7)).toBe(false);
    expect(game['houseFree'](new THREE.Vector3(-38, 7.4, 0), p, 2.7)).toBe(true);
    expect(game['houseFree'](new THREE.Vector3(8, 1.8, 0), p, 1)).toBe(true);
    world.free();
  });
});
