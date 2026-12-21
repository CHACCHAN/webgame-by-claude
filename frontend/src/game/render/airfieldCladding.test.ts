import * as THREE from 'three';
import { expect, it } from 'vitest';
import { panelCoordinates } from './airfieldCladding';

it('continues the sheet pitch through shallow folds and across adjacent leaves', () => {
  const g = new THREE.PlaneGeometry(10, 4, 4, 1);
  for (const i of [1, 3, 6, 8]) g.attributes.position.setZ(i, 0.008);
  const leaf = g.toNonIndexed().rotateY(-Math.PI / 2);
  leaf.computeVertexNormals();
  const left = panelCoordinates(leaf, 2420, 777, 2.5, 'sheet');
  const right = panelCoordinates(leaf.clone(), 2430, 777, 2.5, 'sheet');
  const p = left.attributes.panel, q = right.attributes.panel;
  for (let i = 0; i < p.count; i++) {
    expect(p.getX(i)).toBeCloseTo(2420 + left.attributes.position.getZ(i), 5);
    expect(p.getZ(i)).toBe(1);
    expect(p.getY(i) + p.getW(i)).toBe(4.5);
    expect(q.getX(i) - p.getX(i)).toBe(10);
  }
  expect(Math.max(...Array.from({ length: p.count }, (_, i) => p.getX(i)))).toBe(
    Math.min(...Array.from({ length: q.count }, (_, i) => q.getX(i))));
});

it('takes the vault seams over the crest without switching to the flat roof projection', () => {
  const g = new THREE.CylinderGeometry(31, 31, 96, 16, 1, true, Math.PI / 2, Math.PI)
    .rotateX(Math.PI / 2).scale(1, 8 / 31, 1);
  const { panel: p, position } = panelCoordinates(g, 2012, 809, 19, 'roof').attributes;
  for (let i = 0; i < p.count; i++) {
    expect(p.getZ(i)).toBe(2);
    expect(p.getX(i)).toBeCloseTo(2012 + position.getZ(i), 3);
    expect(p.getY(i)).toBeCloseTo(809 + position.getX(i), 3);
  }
});
