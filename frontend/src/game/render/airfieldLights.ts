import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { abs, cameraPosition, cameraProjectionMatrix, clamp, dot, exp, fract, instancedBufferAttribute, max, mix, modelViewMatrix,
  screenSize, select, smoothstep, step, uniform, uv, varying, vec4 } from 'three/tsl';
import { lightTransmission } from './atmosphere';
import { ownBuffers } from './threeFixes';
import type { Float, Vec3, Vec4 } from './tslNoise';

type Colour = readonly [number, number, number];
export interface AirbaseLight {
  x: number;
  y: number;
  z: number;
  color: Colour;
  size: number;
  anim: number;
  /** Horizontal unit vector out of the lens. Omit for an all-round light. */
  axis?: readonly [number, number];
  /** Second face of a bidirectional fitting. */
  reverse?: Colour;
  /** PAPI changes from red to white above this slope. */
  split?: number;
}

export const WHITE = [2.1, 2.0, 1.75] as const;
export const AMBER = [2.2, 1.25, 0.25] as const;

/** Standard four-unit PAPI about a 3° glide path. Nearest runway first.
 * FAA JO 6850.2C table 5-2. */
export const papiSlope = (k: number) => Math.tan((3 + (30 - 20 * k) / 60) * Math.PI / 180);

/** One sprite batch. Select the face, power and colour once per corner, before
 * applying the optical spread. A whole bar behind an aircraft used to add five
 * white discs at full power, even through kilometres of rain. */
export function fieldLights(list: AirbaseLight[]) {
  const n = list.length;
  const pos = new Float32Array(n * 4), col = new Float32Array(n * 4);
  const optic = new Float32Array(n * 4), other = new Float32Array(n * 3);
  list.forEach((l, i) => {
    pos.set([l.x, l.y, l.z, l.size], i * 4);
    col.set([...l.color, l.anim], i * 4);
    // Zero, one or two directional faces. Only the slope indicators
    // use the second colour on the same face as the first.
    optic.set([l.axis?.[0] ?? 0, l.axis?.[1] ?? 0, l.reverse ? 2 : l.axis ? 1 : 0, l.split ?? 0], i * 4);
    other.set(l.reverse ?? (l.split ? WHITE : l.color), i * 3);
  });
  const attribute = (a: Float32Array) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4') as unknown as Vec4;
  const station = attribute(pos), rgb = attribute(col), aim = attribute(optic);
  const alternate = instancedBufferAttribute(new THREE.InstancedBufferAttribute(other, 3), 'vec3') as unknown as Vec3;
  const aPos = station.xyz, aSize = station.w, aAnim = rgb.w;
  const uniforms = { uTime: uniform(0), uIntensity: uniform(1) };
  const mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const t = uniforms.uTime;
  const guard = aAnim.greaterThanEqual(2).and(aAnim.lessThan(5));
  const blink = step(0.5, fract(t.mul(0.8).add(aAnim)));
  const beacon = step(fract(t.mul(0.42).add(aAnim)), 0.07);
  const running = step(fract(t.mul(2).sub(aAnim)), 0.07);
  const on = select(aAnim.greaterThanEqual(10), running, select(aAnim.greaterThanEqual(5), beacon, select(guard, blink, 1)));

  const eye = cameraPosition.sub(aPos);
  const run = max(eye.xz.length(), 0.01);
  const along = dot(eye.xz, aim.xy).div(run);
  const both = step(1.5, aim.z);
  const above = smoothstep(aim.w.sub(0.00045), aim.w.add(0.00045), eye.y.div(run));
  // Keep the ray unconditional. In r186 a select first using it in
  // one branch leaves the other branch (and its gain below) with zero.
  const face = mix(above, smoothstep(-0.12, 0.12, along).oneMinus(), both);
  const light = mix(rgb.xyz, alternate, face);
  // Leave a weak side view on the edge lights. Approach lights and the
  // hooded guards have a closed back. Allow for the bend into the hold.
  const forward = select(guard, smoothstep(0.46, 0.92, along), smoothstep(0.92, 0.994, along));
  const side = smoothstep(0.04, 0.96, abs(along)).mul(0.87).add(0.13);
  const gain = mix(mix(1, forward, step(0.5, aim.z)), side, both);

  mat.positionNode = aPos;
  mat.sizeAttenuation = false;
  const dist = modelViewMatrix.mul(vec4(aPos, 1)).z.negate();
  const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  // Keep a subpixel point on the raster as the car moves. Preserve the
  // integrated energy when the drawing buffer is smaller than 1080 lines.
  const nominal = clamp(aSize.mul(365).div(max(dist, 1)), 4.25, aSize.mul(select(guard, 18, 4.8)));
  const diameter = max(nominal, screenSize.y.max(1).reciprocal().mul(3.4 * 1080));
  mat.scaleNode = diameter.div(1080).mul(2).div(projY);
  const flux = nominal.div(diameter).pow2().mul(uniforms.uIntensity).mul(gain).mul(on).mul(lightTransmission(aPos));
  const colour = varying(light.mul(flux));
  const d = uv().sub(0.5).mul(2);
  const r2 = dot(d, d);
  const profile = exp(r2.mul(varying(select(guard, -16, -4.3)))).mul(r2.oneMinus().saturate());
  mat.colorNode = colour.mul(profile);
  const object = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial);
  object.count = n;
  object.frustumCulled = false;
  object.name = 'airfield-lights';
  ownBuffers(object, station, rgb, aim, alternate);
  return { object, uniforms };
}
