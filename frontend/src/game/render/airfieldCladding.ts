import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, float, fract, fwidth, max, mix, normalWorldGeometry, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { airfieldGrain, crackCoverage } from './airbaseGround';
import { groundNoise, type Float, type Vec4 } from './tslNoise';
import { wetness } from './weather';

export type Finish = 'render' | 'sheet' | 'roof';

/**
 * Coat only the large faces. Keep the thousands of small landing light parts on their
 * plain shader. The walls, doors and vaults share one extra draw, with no bitmaps.
 * Work in the survey frame before the final rotation. Snap each folded facet to the
 * same UV axis as the rest of its wall, so the rolls meet across seams and corners.
 */
export function panelCoordinates(g: THREE.BufferGeometry, a: number, b: number, up: number, finish: Finish) {
  const { position: p, normal: n } = g.attributes;
  const panel = new THREE.BufferAttribute(new Float32Array(4 * p.count), 4);
  let top = -Infinity;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  for (let i = 0; i < p.count; i++) {
    const x = b + p.getX(i), z = a + p.getZ(i);
    // Roof seams go right over the curve. Use the normal's horizontal
    // component for the tangent on walls, even on the opposite faces.
    const roof = finish === 'roof' && Math.abs(n.getZ(i)) < 0.5;
    const flat = Math.abs(n.getY(i)) > 0.9;
    const u = roof || flat ? z : Math.abs(n.getZ(i)) > 0.5 ? Math.sign(n.getZ(i)) * x : -Math.sign(n.getX(i)) * z;
    const kind = roof ? 2 : flat || finish === 'render' ? 0 : 1;
    panel.setXYZW(i, u, roof || flat ? x : up + p.getY(i), kind, top - p.getY(i));
  }
  g.setAttribute('panel', panel);
  return g;
}

/** Galvanised standing seams on a barrel vault, box-profile sheets and rendered blockwork.
 * Integrate the two edges of each rib over the pixel. The apparent relief fades before
 * a rib is subpixel. Otherwise the lit slopes flash all the way along the taxiway. */
export function claddingMaterial(heading: number) {
  const mat = new MeshStandardNodeMaterial({ vertexColors: true });
  const p = attribute('panel', 'vec4') as unknown as Vec4;
  const u = p.x, h = p.y;
  const steel = step(0.5, p.z), roof = step(1.5, p.z);
  const across = max(0.001, fwidth(u)), along = max(0.001, fwidth(h));
  const pixel = max(across, along);
  const pitch = mix(float(0.305), float(0.56), roof);
  const centred = (x: Float, spacing: Float) => fract(x.div(spacing).add(0.5)).sub(0.5).mul(spacing);
  const fold = centred(u, pitch);
  const fade = smoothstep(0.53, 0.12, across.div(pitch)).mul(steel);
  const blur = across.mul(0.6).add(0.006);
  const radius = mix(float(0.034), float(0.024), roof);
  const rib = crackCoverage(abs(fold), radius, blur).mul(fade);
  // Only the 26 mm shoulder reflects the sun. It is already unresolved
  // when the dark outline of the much broader rib is still visible.
  const relief = smoothstep(0.068, 0.012, across).mul(steel);
  const slope = crackCoverage(fold.sub(radius), float(0.013), blur)
    .sub(crackCoverage(fold.add(radius), float(0.013), blur)).mul(relief);
  const joint = crackCoverage(abs(centred(u, mix(float(4.8), pitch.mul(4), steel))), float(0.013), blur)
    .mul(smoothstep(0.75, 0.12, across));
  const belt = crackCoverage(abs(centred(h, float(3.6))), float(0.014), along.mul(0.6).add(0.005))
    .mul(smoothstep(0.7, 0.1, along)).mul(steel.oneMinus());

  // Slow differences between paint batches, narrow mineral streaks under the
  // eaves and a skirt of wind-blown ochre dust on the first metre of each wall.
  const at = vec2(u, h);
  const uneven = groundNoise(at.mul(vec2(0.31, 0.45))).sub(0.5);
  const run = groundNoise(at.mul(vec2(4.1, 0.24)).add(uneven.mul(0.4))).sub(0.5).mul(smoothstep(0.48, 0.09, across));
  const grit = airfieldGrain(at, pixel);
  const dirt = smoothstep(1.85, 0.1, h.add(run.mul(0.8)).add(uneven.mul(1.35))).mul(roof.oneMinus());
  const lip = smoothstep(1.4, 0, p.w).mul(roof.oneMinus());
  const streak = run.mul(0.10).sub(smoothstep(0.12, 0.46, run).mul(lip).mul(0.27));
  const wet = wetness.mul(roof.mul(0.45).add(uneven.mul(0.22)).add(run.mul(0.31)).add(0.48)).clamp();
  const value = uneven.mul(0.23).add(grit.mul(0.22)).add(streak).add(0.96)
    .sub(rib.mul(0.24)).sub(max(joint, belt).mul(0.53)).sub(lip.mul(0.13)).sub(wet.mul(0.23));
  mat.colorNode = vec4(mix(vec3(1), vec3(0.76, 0.61, 0.49), dirt).mul(value), 1);
  mat.roughnessNode = float(0.85).sub(steel.mul(0.24)).sub(relief.mul(0.07))
    .add(uneven.mul(0.18)).sub(wet.mul(0.28)).add(dirt.mul(0.09)).clamp(0.24, 1);
  mat.metalnessNode = steel.mul(0.15).add(roof.mul(0.32));
  const n = normalWorldGeometry;
  const tangent = mix(vec3(n.z, 0, n.x.negate()), vec3(Math.sin(heading), 0, Math.cos(heading)), roof);
  const bent = n.add(tangent.mul(slope.mul(0.36).add(grit.mul(0.067))));
  mat.normalNode = cameraViewMatrix.mul(vec4(bent, 0)).xyz.normalize();
  mat.name = 'airbase-cladding';
  return mat;
}
