import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { boxInView, mergedBounds, placementBounds, ribbonBounds } from './sceneryBounds';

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

it('culls a long box beside the picture but keeps corners at the edge as the car turns', () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 20));
  m.geometry.computeBoundingBox();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.25, 40);
  const view = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  m.position.set(6, 0, -15);
  m.updateMatrixWorld();
  expect(m.intersectsFrustum(view)).toBe(true); // sphere
  expect(boxInView.call(m, view)).toBe(false);
  const array = new THREE.FrustumArray().setFromArrayCamera(new THREE.ArrayCamera([new THREE.PerspectiveCamera()]));
  expect(boxInView.call(m, array)).toBe(m.intersectsFrustum(array));
  m.scale.set(1.5, 1, 0.8);
  for (let i = 0; i < 32; i++) {
    m.rotation.set(0.04, i * Math.PI / 16, 0.1);
    m.position.x = 0;
    m.updateMatrixWorld();
    const extent = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld).max.x;
    for (const sign of [1, -1]) for (const gap of [-0.01, 0, 0.2]) {
      m.position.x = sign * (extent + 1 + gap);
      m.updateMatrixWorld();
      expect(boxInView.call(m, view)).toBe(gap <= 0);
    }
  }
});
