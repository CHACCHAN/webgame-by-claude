import * as THREE from 'three';
import { Fn, cameraPosition, cameraWorldMatrix, dot, exp, fog, length, max, mix, positionView, renderGroup, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { Preset } from './Environment';
import { townsInRain } from './sky';
import type { Float, Vec3 } from './tslNoise';

/**
 * Optical depth along a ray of length d in metres. The first term gives a little separation even between
 * nearby ridges. The second closes the far view, especially through rain. The valley layer is linear in height,
 * integrated at the ray midpoint (exact inside the layer), bounded above and below for very long sight lines.
 * Use the ray's length, not view z. A mountain should keep its contrast as the camera pans past it.
 *
 * One profile per view. Even the additive lights use its transmission, but never add its colour a second time.
 * Only the coefficients change across courses, weather and cached worlds.
 *
 * They are the renderer's (`renderGroup`), one copy for all shaders. Kept per object, those of a plain material at
 * rest (signs, posts, buildings) stayed on the GPU as they were: three.js does not look at the haze when it decides
 * whether such an object has to be told anything, and the time of day before went on hanging over it.
 */
const profile = uniform(new THREE.Vector4()).setGroup(renderGroup);
const key = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
const away = uniform(new THREE.Color()).setGroup(renderGroup);
const toward = uniform(new THREE.Color()).setGroup(renderGroup);
const glow = uniform(new THREE.Color()).setGroup(renderGroup);
/** 1 where the air has the sun's own light in it, 0 by night and under cloud */
const sunny = uniform(0).setGroup(renderGroup);
const THIN = 0.6, THICK = 1.45;

export function airProfile(p: Preset, level: number, out = new THREE.Vector4()) {
  const linear = p.overcast ? 0.028 : p.night ? 0.24 : 0.56;
  return out.set(linear * p.fogDensity, p.fogDensity ** 2 * (1 - linear * 0.45), level, p.overcast ? 0.00022 : 0.00125);
}

export function setAtmosphere(p: Preset, level: number) {
  airProfile(p, level, profile.value);
  key.value.copy(p.keyDir);
  // Warm forward scatter at dawn. The overcast has no preferred bearing. At night the lamp shafts
  // remain local to their emitters, with only the moon's much weaker forward lobe in the distance.
  away.value.set(p.night ? p.fog : p.horizonAway ?? p.fog);
  toward.value.set(p.night ? p.fog : p.horizon);
  sunny.value = p.night ? 0 : 1 - p.overcast;
  glow.value.set(p.keyColor).multiplyScalar((p.night ? 0.006 : 0.55) * (1 - p.overcast));
}

/** the air's own light, away from the sun and towards it, where a photograph of the sky says it (`skyPhoto.ts`; after `setAtmosphere`) */
export function setAirLight(from: THREE.Color, to: THREE.Color) {
  away.value.copy(from);
  toward.value.copy(to);
}

/**
 * The air where a mountain keeps the sun off it: only the sky lights it there, bluer and about half as bright (`farAir.ts` asks how much of a ray lies in
 * such air; `lit`: how much of it does not). By night and under cloud the air's light has no direction, and nothing keeps it off.
 */
export const shadedAir = (dir: Vec3, lit: Float): Vec3 => mix((away as unknown as Vec3).mul(vec3(0.43, 0.49, 0.58)), airLight(dir), mix(1, lit, sunny)) as unknown as Vec3;

/** At a lamp or a headlight the scattered light scales with the same local density as the view through it. */
export function airDensity(y: number, a = profile.value) {
  return THREE.MathUtils.clamp(1 + (a.z - y) * a.w, THIN, THICK);
}

export function transmission(d: number, midY: number, a = profile.value) {
  return Math.exp(-d * (a.x + a.y * d) * airDensity(midY, a));
}

export function throughAir(d: Float, midY: Float): Float {
  const local = profile.z.sub(midY).mul(profile.w).add(1).clamp(THIN, THICK);
  return exp(d.mul(profile.x.add(profile.y.mul(d))).mul(local).negate());
}

export function lightTransmission(p: Vec3): Float {
  return throughAir(length(p.sub(cameraPosition)), cameraPosition.y.add(p.y).mul(0.5));
}

/** The one scene fog node. View position also works on displaced vertices and camera-facing cards. */
export const aerialPerspective = Fn(() => {
  const ray = cameraWorldMatrix.mul(vec4(positionView, 0)).xyz.toVar();
  const d = max(length(ray), 0.001).toVar();
  const t = throughAir(d, cameraPosition.y.add(ray.y.mul(0.5)));
  const colour = airAt(ray.div(d), d);
  return fog(colour, t.oneMinus());
})();

/** Light scattered into the line of sight. Also seen on the return path of a reflection. */
export function airLight(dir: Vec3) {
  const mu = dot(dir, key).clamp(0, 1).toVar();
  const forward = mu.mul(mu);
  return mix(away, toward, forward).add(glow.mul(forward.pow(10)));
}

/**
 * … over a way of `d` metres: in rain with what the towns light in it, as the sky behind has it (`skyRadiance`). Through rain nothing is
 * left of the land at a kilometre, and what one sees there is that lit air alone: without it the land under a town's glow was a dark blue
 * sheet with a ruler's edge against an orange sky, the woods on a far slope still that blue where the ground between them was not.
 * The light grows with the way, for it is brightest where the town is: whole at one kilometre, sky, sea and shore below Oboro were one flat orange
 * wall; like this the sky goes down softly into a dark valley with the town's lamps in it.
 */
export function airAt(dir: Vec3, d: Float, lit?: Float): Vec3 {
  // The terrain shades sunlight. Light from a town in rain reaches both sides of a hill.
  const air = lit === undefined ? airLight(dir) : shadedAir(dir, lit);
  return air.add(townsInRain(dir, smoothstep(300, 4000, d)));
}
