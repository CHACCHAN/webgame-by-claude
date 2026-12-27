import * as THREE from 'three';
import { abs, dot, float, max, mix, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SHADE_SIZE, type ShadeScene } from './farShade';
import { airLight, throughAir } from './atmosphere';
import type { Float, Vec2, Vec3 } from './tslNoise';

/**
 * Geometry for reflections, built from the same survey that casts the long shadows. Rays start at the
 * reflecting surface, so a window on the far side of a bend sees a different hillside from one here. This
 * includes things behind the camera and costs no capture pass. A height field cannot see through a bridge,
 * draw moving vehicles or resolve individual leaves. A crown has a fractional cover instead of a hard top.
 *
 * Two bytes of ground height, one of height above it (roofs and foliage, eighth metres), one of crown cover.
 * The decode is linear, so the GPU can interpolate the packed numbers. No half-float filtering prerequisite.
 */
export interface Landscape {
  data: Uint8Array;
  frame: THREE.Vector4;
  height: THREE.Vector2;
}

const N = SHADE_SIZE;
export function surveyLandscape(s: ShadeScene): Landscape {
  const data = new Uint8Array(N * N * 4);
  const span = Math.max(1, s.hi - s.lo);
  for (let i = 0; i < N * N; i++) {
    const h = Math.round((s.land[i] - s.lo) * (65535 / span));
    const top = Math.max(s.all[i], s.crown[i]);
    data[i * 4] = h >> 8;
    data[i * 4 + 1] = h & 255;
    data[i * 4 + 2] = Math.min(255, Math.round(8 * (top - s.land[i])));
    data[i * 4 + 3] = s.crown[i] > s.all[i] ? Math.max(1, Math.round(s.cover[i] * 255)) : 0;
  }
  return { data, frame: new THREE.Vector4(s.x0, s.z0, 1 / (N * s.cx), 1 / (N * s.cz)), height: new THREE.Vector2(s.lo, span) };
}

// All the vehicles and courses share a texture binding. Only its contents change when the course changes.
const frame = uniform(new THREE.Vector4());
const height = uniform(new THREE.Vector2());
let active: Landscape | null = null;
let map: THREE.DataTexture | null = null;
export function showLandscape(field: Landscape | null) {
  if (active === field) return;
  active = field;
  if (!field) {
    frame.value.set(0, 0, 0, 0);
    return;
  }
  if (!map) {
    map = new THREE.DataTexture(field.data, N, N);
    map.name = 'reflection-landscape';
    map.magFilter = map.minFilter = THREE.LinearFilter;
  }
  map.image.data = field.data;
  map.needsUpdate = true;
  frame.value.copy(field.frame);
  height.value.copy(field.height);
}

/** A ray in world space. Keep the nearest hit, smooth the skyline over the angular width of the lobe.
 * Returns premultiplied radiance and coverage: the rest comes from the environment behind the hit.
 * Evaluate in a TSL function, only on glossy surfaces. */
export function reflectLandscape(origin: Vec3, dir: Vec3, blur: Float, ground: Vec3, taps: readonly number[]) {
  return traceLandscape(origin, dir, blur, ground, taps, false).colour;
}

/** `sunlit` (shore only): how much of the sun's or moon's light reaches a place, and where that light comes from */
export function traceLandscape(origin: Vec3, dir: Vec3, blur: Float, ground: Vec3, taps: readonly number[], shore: boolean, sunlit: { at: (p: Vec3) => Float; from: Vec3; overcast: Float } | null = null) {
  if (!map) return { colour: vec4(0), distance: float(1e4) };
  const start = origin.xz.sub(frame.xy).mul(frame.zw).toVar();
  const step = dir.xz.mul(frame.zw).toVar();
  const hit = vec3(0).toVar();
  const crossed = (d: Float) => {
    const q = texture(map!, start.add(step.mul(d))).level(float(0)).toVar();
    const h = dot(q.rg, vec2(256 / 257, 1 / 257)).mul(height.y).add(height.x);
    return origin.y.add(dir.y.mul(d)).sub(h).toVar();
  };
  for (let i = taps.length - 1; i >= 0; i--) {
    const d = taps[i];
    const at = start.add(step.mul(d)).toVar();
    const edge = abs(at.sub(0.5));
    const inside = smoothstep(0.5, 0.46, max(edge.x, edge.y));
    const texel = texture(map, at).level(float(0)).toVar();
    const h = dot(texel.rg, vec2(256 / 257, 1 / 257)).mul(height.y).add(height.x);
    const y = h.sub(origin.y.add(dir.y.mul(d))).toVar();
    const width = blur.mul(d).add(0.6);
    const rock = smoothstep(width.negate(), width, y);
    const top = smoothstep(width.negate(), width, y.add(texel.b.mul(255 / 8)));
    const crown = smoothstep(0, 0.5, texel.a);
    const leaves = smoothstep(0, 1 / 255, texel.a);
    // A discontinuous treetop is a poor root for a slope intersection.
    // In the lake case resolve trunks as foliage *on* the first solid bank.
    const opacity = shore ? leaves.oneMinus() : mix(1, crown, leaves);
    const amount = max(rock, top.mul(opacity)).mul(inside);
    hit.assign(mix(hit, vec3(d, shore ? taps[i - 1] ?? 0 : crown, 1), amount));
  }
  const weight = max(hit.z, 0.001);
  let d = hit.x.div(weight).toVar();
  let crown = hit.y;
  if (shore) {
    // A ray from a shallow angle travels dozens of metres between steps.
    // Picking the nearest step painted the survey's grid on the flat water.
    // Refine the crossing on the slope and filter the trees over the lobe.
    const before = hit.y.div(weight).toVar();
    const previous = crossed(before).max(0);
    const next = crossed(d).min(0);
    d = mix(before, d, previous.div(max(previous.sub(next), 0.001))).toVar();
    const at = start.add(step.mul(d)).toVar();
    const radius = blur.mul(d).mul(0.56).add(2.25).toVar();
    const offset = vec2(dir.z, dir.x.negate()).mul(frame.zw).mul(radius);
    const coverage = (uv: Vec2) => texture(map!, uv).level(float(0)).a;
    const row = coverage(at).mul(2).add(coverage(at.sub(offset))).add(coverage(at.add(offset)));
    const depth = step.mul(radius.mul(1.5));
    const nearby = row.add(coverage(at.sub(depth))).add(coverage(at.add(depth)));
    crown = smoothstep(0.0, 0.58, nearby.mul(1 / 6));
  }
  const bare = shore ? vec3(0.73, 0.75, 0.74) : vec3(1.1, 1, 0.92);
  let land = ground.mul(mix(bare, vec3(0.29, 0.42, 0.25), crown)) as unknown as Vec3;
  if (shore && sunlit) {
    // Half of what level ground gets comes from the sun: a slope in its own shade has the sky's half only, one that faces
    // the light twice the sun's. (All one colour, the image of the sunlit wood opposite was a flat grey sheet.)
    const P = origin.add(dir.mul(d)).toVar() as unknown as Vec3;
    const reach = 26, across = sunlit.from.xz, side = across.length().max(1e-3);
    const near = start.add(step.mul(d)), ahead = near.add(across.div(side).mul(frame.zw).mul(reach));
    const heightAt = (uv: Vec2) => dot(texture(map!, uv).level(float(0)).rg, vec2(256 / 257, 1 / 257)).mul(height.y);
    const rise = heightAt(ahead as unknown as Vec2).sub(heightAt(near as unknown as Vec2)).div(reach);
    const facing = sunlit.from.y.sub(rise.mul(side)).div(rise.mul(rise).add(1).sqrt()).clamp(0, 1);
    const lit = sunlit.at(P).mul(facing.mul(1.9).add(0.12));
    land = land.mul(mix(vec3(0.46, 0.5, 0.58).add(vec3(1.12, 1, 0.74).mul(lit)), vec3(1), sunlit.overcast)) as unknown as Vec3;
  }
  const haze = throughAir(d, origin.y.add(dir.y.mul(d).mul(0.5)));
  const colour = mix(airLight(dir), land, haze);
  return { colour: vec4(colour.mul(hit.z), hit.z), distance: mix(1e4, d, smoothstep(0.5, 0.9, hit.z)) };
}
