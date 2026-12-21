import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shadowFromView } from './sunHaze';
import { keyBias } from './keyShadow';
import { LightRig, shadowHalfFor } from './LightRig';
import { toScreenSpace } from './screenSpace';

describe('direct morning light', () => {
  it.each([THREE.WebGPUCoordinateSystem, THREE.WebGLCoordinateSystem])('puts a scatterer in the same texel as a surface under projection %i', (coordinateSystem) => {
    const camera = new THREE.PerspectiveCamera(60, 1.7, 0.25, 16000);
    camera.position.set(281.1, 412.4, -99.27);
    camera.lookAt(284, 420, -77);
    camera.rotateZ(0.11);
    camera.updateMatrixWorld();
    const rig = new LightRig({ shadows: true, shadowMapSize: 4096, headlightShadows: true });
    const key = rig.key;
    rig.aimKey(camera.position, camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0.82, 0.16, 0.55).normalize());
    rig.group.updateMatrixWorld(true);
    key.shadow.camera.coordinateSystem = coordinateSystem;
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.updateMatrices(key);
    const transform = shadowFromView(camera, key, new THREE.Matrix4());
    for (const d of [0.2, 10, 40, 58]) {
      const p = new THREE.Vector3(d * 0.45, d * 0.12, -d);
      const world = p.clone().applyMatrix4(camera.matrixWorld);
      const direct = world.applyMatrix4(key.shadow.matrix);
      const point = toScreenSpace(p).applyMatrix4(transform);
      expect(point.distanceTo(direct)).toBeLessThan(1e-8);
      expect(point.toArray().every((x) => x >= 0 && x <= 1)).toBe(true);
    }
  });
  it.each([1024, 2048, 4096])('keeps the sun shadow offset below a texel at %i', (size) => {
    const half = shadowHalfFor(size);
    const { bias, normalBias } = keyBias(size, half, 599);
    expect(bias).toBeLessThan(0);
    expect(normalBias).toBeGreaterThan(0);
    expect(Math.hypot(normalBias, bias * 599)).toBeLessThan(2 * half / size);
  });
});
