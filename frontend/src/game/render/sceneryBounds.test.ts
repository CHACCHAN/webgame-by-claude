import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { mergedBounds, placementBounds, ribbonBounds } from './sceneryBounds';

function view(x: number, y = 0, width = 1) {
  const camera = new THREE.OrthographicCamera(-width, width, width, -width, 0.1, 60);
  camera.position.set(x, y, 20);
  camera.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

describe('the empty spaces in a static batch', () => {
  it('keeps a view from each side independent of the view between the sites', () => {
    const sites = [-80, 80].map(x => new THREE.BoxGeometry(4, 4, 4).translate(x, 0, 0));
    const mesh = new THREE.Mesh(mergeGeometries(sites));
    const geo = mesh.geometry;
    mergedBounds(mesh, sites);
    expect(view(0).intersectsObject(mesh)).toBe(true);
    expect(mesh.intersectsFrustum(view(0))).toBe(false);
    expect(mesh.intersectsFrustum(view(-80))).toBe(true);
    expect(mesh.intersectsFrustum(view(80))).toBe(true);
    expect(mesh.intersectsFrustum(view(0))).toBe(false);
    mesh.position.x = 80;
    mesh.updateMatrixWorld();
    expect(mesh.intersectsFrustum(view(0))).toBe(true);
    expect(geo.drawRange).toEqual({ start: 0, count: Infinity });
    expect(geo.index!.version).toBe(0);
  });

  it('does not separate the corners of a triangle spanning the view', () => {
    const g = new THREE.BufferGeometry().setIndex([0, 1, 2, 3, 4, 5]);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-60, 0, 0, 60, 0, 0, 60, 2, 0, 119, 0, 0, 120, 0, 0, 119, 1, 0], 3));
    const m = new THREE.Mesh(g);
    ribbonBounds(m);
    expect(m.intersectsFrustum(view(0))).toBe(true);
    expect(m.intersectsFrustum(view(90))).toBe(false);
    expect(m.intersectsFrustum(view(120))).toBe(true);
  });

  it('encloses a rotor before placement and through a complete revolution about its hub', () => {
    const blade = new THREE.BoxGeometry(0.1, 4, 0.1).translate(0, 2, 0);
    const hub = new THREE.Vector3(0, 12, 0);
    const at = new THREE.Matrix4().makeTranslation(80, 0, 0);
    const mesh = new THREE.InstancedMesh(blade, new THREE.MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, at);
    mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-80, 0, 0));
    mesh.computeBoundingSphere();
    placementBounds(mesh, hub);
    expect(mesh.intersectsFrustum(view(80))).toBe(true);
    expect(mesh.intersectsFrustum(view(0))).toBe(false);
    for (let i = 0; i < 72; i++) {
      const frame = at.clone().multiply(new THREE.Matrix4().makeTranslation(...hub.toArray())).multiply(new THREE.Matrix4().makeRotationZ(i * Math.PI / 36));
      mesh.setMatrixAt(0, frame);
      const tip = new THREE.Vector3(0, 4, 0).applyMatrix4(frame);
      expect(mesh.intersectsFrustum(view(tip.x, tip.y, 0.05))).toBe(true);
    }
  });

  it('keeps a lone rotor in view when the base of the mast is below the frame', () => {
    const rotor = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 8, 1), new THREE.MeshBasicMaterial(), 1);
    const hub = new THREE.Vector3(0, 70, 0);
    rotor.computeBoundingSphere();
    const frame = view(4, 70, 0.1);
    expect(frame.intersectsObject(rotor)).toBe(false);
    placementBounds(rotor, hub);
    expect(frame.intersectsObject(rotor)).toBe(true);
    expect(rotor.boundingBox?.containsPoint(new THREE.Vector3(4, 70, 0))).toBe(true);
  });
});
