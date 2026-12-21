import * as THREE from 'three';
import { Fn, If, dot, float, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { airDensity } from './atmosphere';
import { shadeAt, type ShadeField } from './farShade';
import { SKY } from './sky';
import { toScreenSpace } from './screenSpace';
import type { Float, Vec3 } from './tslNoise';

/** Direct dawn light on the first metres of haze. The sun's actual shadow map includes moving cars,
 * the rails, lamp posts and the nearest tree crowns. There is no light if the land hides the sun.
 * Inside the existing reduced-resolution scattering pass, share the five-offset pattern and its blur.
 * Run after the scene, when the shadow matrix and depth texture refer to the same frame. */
export const sunHaze = { gain: 1 };
const TAPS = 12;
const REACH = 58;
let sun: THREE.DirectionalLight | null = null;
let land: ShadeField | null = null;
export function illuminateMist(light: THREE.DirectionalLight, field: ShadeField | null) {
  sun = light;
  land = field;
}

/** The shadow UV and depth of a screen-space point. three.js uses the same texture origin on both backends. */
const screenToView = new THREE.Matrix4().makeScale(1, -1, -1);
export function shadowFromView(camera: THREE.Camera, light: THREE.DirectionalLight, out: THREE.Matrix4) {
  return out.multiplyMatrices(light.shadow.matrix, camera.matrixWorld).multiply(screenToView);
}

export function morningLight(camera: THREE.PerspectiveCamera) {
  const empty = new THREE.DepthTexture(1, 1);
  empty.compareFunction = THREE.LessEqualCompare;
  empty.minFilter = empty.magFilter = THREE.LinearFilter;
  empty.needsUpdate = true;
  const depth = texture(empty, vec2(0));
  const dir = new THREE.Vector3();
  const toMap = new THREE.Matrix4();
  const direction = uniform(dir), matrix = uniform(toMap);
  const level = uniform(0).onRenderUpdate(() => {
    const tex = sun?.shadow.map?.depthTexture;
    if (!sun || !tex || !sun.castShadow) return 0;
    depth.value = tex;
    if (!SKY.isSun.value || SKY.overcast.value || sunHaze.gain <= 0) return 0;
    shadowFromView(camera, sun, toMap);
    toScreenSpace(dir.copy(SKY.keyDir.value).transformDirection(camera.matrixWorldInverse));
    // The shadow map itself has no terrain. A far ridge may leave the road under it in shadow.
    const p = camera.position;
    const sky = land ? THREE.MathUtils.smoothstep(p.y - shadeAt(land, p.x, p.z)[0], -18, 3) : 1;
    return sky * airDensity(p.y) * sunHaze.gain * 0.00094;
  });
  return Fn(([ray, end, jitter]: [Vec3, Float, Float]) => {
    const light = vec3(0).toVar();
    If(level.greaterThan(0), () => {
      const forward = dot(ray, direction).clamp(0, 1).toVar();
      If(forward.greaterThan(0.42), () => {
        const far = end.min(REACH).toVar();
        const base = matrix.mul(vec4(0, 0, 0, 1)).xyz.toVar();
        const step = matrix.mul(vec4(ray, 0)).xyz.mul(far.div(TAPS)).toVar();
        const amount = float(0).toVar();
        for (let i = 0; i < TAPS; i++) {
          const q = base.add(step.mul(jitter.add(i + 0.1))).toVar();
          const uv = vec2(q.x, q.y.oneMinus());
          const edge = uv.sub(0.5).abs();
          const inside = smoothstep(0.44, 0.5, edge.x.max(edge.y)).oneMinus();
          amount.addAssign(depth.sample(uv).compare(q.z).mul(inside));
        }
        const phase = forward.pow(8).mul(0.58).add(forward.pow(42).mul(1.25));
        light.assign(SKY.glare.mul(amount).mul(far.div(TAPS)).mul(phase).mul(level));
      });
    });
    return light;
  });
}
