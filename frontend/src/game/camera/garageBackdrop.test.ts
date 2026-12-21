import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Game } from '../Game';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { catalogueBox, garageFramingFor } from '../../ui/garage/picker';

function cutting(distance: number, left = 131, right = 1318, w = 1920, h = 1080) {
  const camera = new THREE.PerspectiveCamera(38, w / h);
  const root = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.36, 4.6));
  root.position.y = 0.68;
  root.rotation.y = Math.PI / 2 + 0.35;
  const group = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(60, 12, 0.2));
  wall.position.z = -distance;
  group.add(wall);
  const framing = garageFramingFor({ w, h }, catalogueBox(h, left, right));
  const game: Game = Object.assign(Object.create(Game.prototype), {
    camera, scenery: { group }, terrain: { heightAt: () => 0 }, course: { style: 'touge' },
    garageSides: () => [Math.PI, 0, Math.PI / 2, -Math.PI / 2], garageCar: { root, spec: CAR_SPECS.r34 },
    garageLift: 1.7, garageScale: 1, garageLens: 1, garageAngle: 0, garageFocus: new THREE.Vector3(),
    garageViewYaw: 0, garageFraming: framing, garageFitFor: {}, garageOccludersAt: new THREE.Vector3(),
  });
  game['garageCamera'](0);
  return { game, camera, root, free: framing.free };
}

describe('garage view out over the valley', () => {
  it('stands in front of a cutting and frames the car for the full swing', () => {
    const { game, camera, root, free } = cutting(7.3);
    expect(camera.position.z).toBeLessThan(-6);
    expect(camera.fov).toBeGreaterThan(38);
    expect(camera.fov).toBeLessThan(60);
    const v = new THREE.Vector3(), a = root.geometry.attributes.position;
    let air = Infinity;
    for (let i = 0; i < 33; i++) {
      game['garageAngle'] = Math.asin(i / 16 - 1) - 1;
      game['garageCamera'](5);
      camera.updateMatrixWorld();
      expect(camera.position.z).toBeGreaterThan(-7.2);
      for (let j = 0; j < a.count; j++) {
        v.fromBufferAttribute(a, j).applyMatrix4(root.matrixWorld).project(camera);
        air = Math.min(air, v.x - free.left, free.right - v.x, free.top - v.y, v.y - free.bottom);
      }
    }
    expect(air).toBeGreaterThan(0);
  });

  it('keeps the usual lens on an open road or when the near view is blocked or too wide', () => {
    for (const [game, direction] of [[cutting(12), -1], [cutting(5), 1], [cutting(7.3, 540, 1060), 1]] as const) {
      expect(Math.sign(game.camera.position.z)).toBe(direction);
      expect(game.camera.fov).toBe(38);
    }
  });

  it('uses the clear front quarter on a tablet but rejects an excessive horizontal angle', () => {
    const tablet = cutting(7.3, 82, 589, 1024, 768);
    expect(tablet.camera.position.z).toBeLessThan(0);
    expect(tablet.camera.fov).toBeGreaterThan(60);
    expect(tablet.camera.fov).toBeLessThan(70);
    const phone = cutting(7.3, 59, 383, 844, 390);
    expect(phone.camera.position.z).toBeGreaterThan(0);
    expect(tablet.game['garageFit'].swing).toEqual([-1, -0.5]);
    expect(phone.camera.fov).toBe(38);
  });
});
