import * as THREE from 'three';
import { Fn, cameraPosition, dot, float, getDistanceAttenuation, max, min, mix, renderGroup, smoothstep, uniform, uniformArray, varying, vec3 } from 'three/tsl';
import { mainBeamNode } from '../render/beamPattern';
import { HEADLIGHT } from '../render/LightRig';
import { BEAM_SHAPE, LAMP_CUT, LAMP_DECAY, LAMP_LIGHT_DROP, LAMP_REACH, type LampField } from '../render/lampField';
import { cellLamps, fieldUniforms, type FieldUniforms } from '../render/lampFieldNode';
import { FORWARD, VOLUME_SPOTS, volume } from '../render/volumetricLights';
import type { Preset } from '../render/Environment';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The light that falls on rain, spray, tyre smoke, exhaust and a gun's smoke and dust: what lights the place they
 * are in, as a photograph shows them. Up to 12-16 they were drawn in a colour of their own, lit by nothing, and
 * against the darker night they were the brightest thing in an unlit rain frame (streaks over the whole sky, grey
 * discs of spray on a black road: the reviews of 12-16). Now:
 *  - the time of day's light (the sky's and the moon's at the night's level; by day the colour the puffs had, which
 *    was set on pictures of the dawn sun): `ambient`, worked out per time of day on the CPU (`puffLook`, `rainLook`);
 *  - the street lamps near them: the lamp field's grid (`cellLamps`, the same four lamps a surface there gets, with
 *    its cut-off and the reflector's pool, the surface's own cosine left out);
 *  - the headlights whose cones they cross: the cones of the glow in the haze (`volume.spots`: a cone per headlamp,
 *    the followed car first), with the surfaces' cone, the same distribution (`mainBeamNode`), the pair's near field
 *    and the square of the distance, so a puff on the road is lit as the road under it;
 *  - the tail lamps of the nearest vehicles (`CarVisual.tailLamps`, `TAIL_LAMP`: lit with the headlights, brighter
 *    braking): they light nothing else in the game, but the spray and smoke behind a car on an unlit road are seen
 *    by them, red, and without them were not seen at all;
 * each light by how much a cloud of drops or soot sends forward (Henyey–Greenstein, `g`): rain shines looking into a
 * lamp and is faint looking along one's own beam, as the haze's cones are (`volumetricLights.ts` `FORWARD`).
 * Nothing that burns is lit here: a muzzle flash, a tracer, backfire flames, sparks keep their own light.
 *
 * Worked out per vertex (a sprite's four corners at its centre, a streak's two ends), not per pixel: a puff is soft
 * and small against what lights it. Per vertex: up to four lamps, eight cones and four tail lamps; 28 000 rain
 * vertices and the pools' live sprites a frame, none of it per pixel. No light is added to the scene, no texture
 * besides the light atlas the lamp field already reads, no draw call.
 *
 * The numbers (`PARTICLE_LIGHT`) are live for a probe (`game.particleLight`; the per-time-of-day ones need the time
 * of day applied again).
 */
export const PARTICLE_LIGHT = {
  /**
   * a puff is a thick cloud: about half of it is turned to a light (its lit side, the light its drops pass on), so it
   * gets `albedo × puff` of what a matt surface square to the light would send back
   */
  puff: 0.5,
  /** how much a puff sends forward (smoke, spray, exhaust, dust): the haze's own */
  puffForward: FORWARD,
  /**
   * Rain: a streak is a drop's track, a small share of its pixels. `rainAmbient`: what it adds of the sky's and the
   * ground's light (a drop shows the surroundings as a lens does: against them it is next to nothing);
   * `rainDirect`: its share of a lamp's light at the phase `rainForward`. The haze's phase too, so the streaks in a
   * cone brighten and fade with the glow around them: at 0.6 the rain in one's own beam (seen along it from the
   * chase camera) was gone, and a drop's backward reflections (the rainbow's angles, the glory) are more than a
   * forward lobe that narrow leaves.
   */
  rainAmbient: 0.15,
  rainDirect: 0.2,
  rainForward: FORWARD,
};

const SPOTS = VOLUME_SPOTS;
const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
// cones, in the world: position + intensity, axis + the near field², colour, the lamps' left + how much of a main
// beam it is, the lamps' up + how far it is dipped (as `volumetricLights.ts` has them, there in its view space)
const spotAt = vec4s(SPOTS), spotAxis = vec4s(SPOTS), spotColour = vec4s(SPOTS), spotLeft = vec4s(SPOTS), spotUp = vec4s(SPOTS);
const _left = new THREE.Vector3(), _up = new THREE.Vector3();

/** vehicles whose tail lamps light what is behind them (the followed one first) */
const REAR = 4;
// tail lamps, in the world: the pair's middle + level, the way they shine
const rearAt = vec4s(REAR), rearBack = vec4s(REAR);
/** something with tail lamps (`CarVisual.tailLamps`) */
export interface TailLamps {
  tailLamps(position: THREE.Vector3, back: THREE.Vector3): number;
}
const _p = new THREE.Vector3(), _b = new THREE.Vector3();
/** the tail lamps' red (linear) */
const TAIL_RED = new THREE.Color().setRGB(1, 0.05, 0.03);

/**
 * Per frame, once the cars' cones are known (`Game.updateBeams` fills `volume.spots`): the cones into the uniforms,
 * and the tail lamps of `cars` (the followed vehicle first, as `updateBeams` orders them).
 */
export function updateParticleLight(cars: readonly TailLamps[] = []) {
  let r = 0;
  for (const car of cars) {
    if (r >= REAR) break;
    const level = car.tailLamps(_p, _b);
    if (!(level > 0)) continue;
    rearAt[r].set(_p.x, _p.y, _p.z, level);
    rearBack[r++].set(_b.x, _b.y, _b.z, 0);
  }
  for (; r < REAR; r++) rearAt[r].set(0, -1e5, 0, 0);
  for (let k = 0; k < SPOTS; k++) {
    const s = volume.spots[k];
    if (!s || !(s.intensity > 0)) {
      spotAt[k].set(0, -1e5, 0, 0);
      continue;
    }
    spotAt[k].set(s.position.x, s.position.y, s.position.z, s.intensity);
    spotAxis[k].set(s.direction.x, s.direction.y, s.direction.z, s.near * s.near);
    spotColour[k].set(s.color.r, s.color.g, s.color.b, 0);
    // (the lamps' frame square to the axis, +X the vehicle's left: up × forward, as `coatGlint.ts` `beamAxis`)
    _left.crossVectors(s.up, s.direction);
    if (_left.lengthSq() < 1e-8) _left.set(1, 0, 0);
    _left.normalize();
    _up.crossVectors(s.direction, _left);
    spotLeft[k].set(_left.x, _left.y, _left.z, s.pattern);
    spotUp[k].set(_up.x, _up.y, _up.z, s.dip);
  }
}

let field: LampField | null = null;
let fieldU: FieldUniforms | null = null;
let lampColour: N = null, lampBeam: N = null, lampSpill: N = null;

/**
 * The street lamps the particles take their light from (the game's one `LampField`, made with the light rig): once,
 * before any particle's shader is built.
 */
export function lightParticlesBy(lamps: LampField) {
  field = lamps;
  fieldU = fieldUniforms(lamps);
  lampColour = (uniform(new THREE.Color()) as N).setGroup(renderGroup).onRenderUpdate((_: unknown, self: { value: THREE.Color }) => self.value.copy(lamps.color).multiplyScalar(lamps.intensity));
  lampBeam = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => lamps.beam);
  lampSpill = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => lamps.spill);
}

const uSpotAt: N = uniformArray(spotAt), uSpotAxis: N = uniformArray(spotAxis), uSpotColour: N = uniformArray(spotColour);
const uSpotLeft: N = uniformArray(spotLeft), uSpotUp: N = uniformArray(spotUp);
const uRearAt: N = uniformArray(rearAt), uRearBack: N = uniformArray(rearBack);
const uTailRed: N = uniform(TAIL_RED);
// (the surfaces' cone, not the haze's narrower one: a puff in the flood beside the hot spot is lit as the road there)
const cone = new THREE.Vector3();
const uCone: N = (uniform(cone) as N).setGroup(renderGroup).onRenderUpdate(() => cone.set(Math.cos(HEADLIGHT.angle), Math.cos(HEADLIGHT.angle * (1 - HEADLIGHT.penumbra)), HEADLIGHT.distance));

/** Henyey–Greenstein, 1 for a cloud that sends as much every way; `to`: where the light goes, `ray`: from the eye */
const phase = (to: N, ray: N, g: N): N => {
  const base: N = g.mul(g).add(1).add(dot(to, ray).mul(g).mul(2)).max(1e-3);
  return g.mul(g).oneMinus().div(base.mul(base.sqrt()));
};

/**
 * The light at the world position `P` from the lamps and headlights, each times its phase towards the eye
 * (irradiance × phase, linear colour): `forward` is the Henyey–Greenstein `g`. Build it in the vertex stage
 * (`varying`): it is a few hundred operations.
 */
export const particleLight: (P: N, forward: N) => N = Fn(([P, forward]: N[]) => {
  const ray: N = P.sub(cameraPosition).normalize().toVar();
  const lit: N = vec3(0).toVar();
  if (field && fieldU) {
    for (const { fixture, tint } of cellLamps(field, P, fieldU)) {
      const up: N = fixture.sub(P).toVar();
      // the lamp all round (from a little under the fixture, as on surfaces), cut off above its horizontal
      const to: N = up.sub(vec3(0, LAMP_LIGHT_DROP, 0)).toVar();
      const far: N = to.length().max(0.1).toVar();
      const fade: N = getDistanceAttenuation({ lightDistance: far, cutoffDistance: float(LAMP_REACH), decayExponent: float(LAMP_DECAY) } as never);
      const cut: N = mix(lampSpill, 1, smoothstep(0, LAMP_CUT.sine, to.y.div(far)));
      // and its reflector's pool (`lampPool` without a surface's cosine: a cloud is lit from every side)
      const d2: N = up.dot(up).max(0.01).toVar();
      const down: N = max(up.y, 0).mul(max(up.y, 0)).div(d2).mul(BEAM_SHAPE).div(d2.add(4)).mul(smoothstep(20, 14, up.y));
      const light: N = lampColour.mul(tint).mul(fade.mul(cut)).add(min(tint.mul(down), vec3(1)).mul(lampBeam));
      lit.addAssign(light.mul(phase(to.negate().div(far), ray, forward)));
    }
  }
  for (let k = 0; k < SPOTS; k++) {
    const S: N = uSpotAt.element(k).toVar();
    const axis: N = uSpotAxis.element(k);
    const colour: N = uSpotColour.element(k);
    const left: N = uSpotLeft.element(k), up: N = uSpotUp.element(k);
    const to: N = P.sub(S.xyz).toVar();
    const d2: N = to.dot(to).max(1e-4).toVar();
    const dir: N = to.mul(d2.inverseSqrt()).toVar();
    const on: N = dot(dir, axis.xyz);
    const inCone: N = smoothstep(uCone.x, uCone.y, on);
    const beam: N = mainBeamNode(dot(dir, left.xyz), dot(dir, up.xyz), on, up.w).sub(1).mul(left.w).add(1);
    // the square of the distance with the pair's near field (`BeamLight.near`), and three.js' window at the reach
    const reach: N = d2.div(uCone.z.mul(uCone.z));
    const window: N = reach.mul(reach).oneMinus().clamp().pow2();
    const light: N = colour.rgb.mul(S.w.mul(inCone).mul(beam).mul(window).div(d2.add(axis.w)));
    lit.addAssign(light.mul(phase(dir, ray, forward)));
  }
  // the tail lamps: to the back and the sides, as from a point the size of a lamp
  for (let k = 0; k < REAR; k++) {
    const R: N = uRearAt.element(k).toVar();
    const to: N = P.sub(R.xyz).toVar();
    const d2: N = to.dot(to).add(0.09).toVar();
    const dir: N = to.mul(d2.inverseSqrt()).toVar();
    const behind: N = smoothstep(-0.2, 0.5, dot(dir, uRearBack.element(k).xyz));
    lit.addAssign(uTailRed.mul(R.w.mul(behind).div(d2)).mul(phase(dir, ray, forward)));
  }
  return lit;
}) as N;

/** the phases' `g` for puffs and for rain, live from `PARTICLE_LIGHT` */
export const puffForward: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => PARTICLE_LIGHT.puffForward);
export const rainForward: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => PARTICLE_LIGHT.rainForward);

/**
 * A puff's colour at `P` (world, the sprite's centre): the time of day's light and what the lamps and headlights
 * give, worked out at the vertices.
 */
export const litPuff = (look: ParticleLook, P: N): N => varying(look.ambient.add(look.direct.mul(particleLight(P, puffForward))));

/** what a pool's material reads per time of day: the light of the time of day (radiance) and the factor on `particleLight` */
export interface ParticleLook {
  ambient: N;
  direct: N;
}

export const particleLook = (): ParticleLook => ({
  ambient: uniform(new THREE.Color(0, 0, 0)),
  direct: uniform(new THREE.Color(0, 0, 0)),
});

const _sky = new THREE.Color(), _key = new THREE.Color(), _day = new THREE.Color();
/**
 * The sky's (and moon's) light on a small cloud, irradiance averaged over its sides: half the sky's and half the
 * ground's of the hemisphere light, and the key light (a cloud has a side towards it).
 */
function cloudLight(p: Preset, out: THREE.Color) {
  out.set(p.hemiSky).add(_sky.set(p.hemiGround)).multiplyScalar(0.5 * p.hemiIntensity);
  return out.add(_key.set(p.keyColor).multiplyScalar(p.keyIntensity));
}

/**
 * A pool of puffs of `albedo` (linear, grey) under the time of day `p` (as the game applies it: at the night's
 * level). By night they are lit as they are (`cloudLight`, the lamps, the headlights); by day they keep `day`, the
 * colour they had (the sun's light on them, set on pictures of the dawn), and lamps and beams add nothing (the lamps
 * are out, the day's beams are next to nothing against the sun).
 */
export function puffLook(look: ParticleLook, p: Preset, albedo: number, day: THREE.ColorRepresentation) {
  const k = (PARTICLE_LIGHT.puff * albedo) / Math.PI;
  cloudLight(p, look.ambient.value as THREE.Color).multiplyScalar(k).lerp(_day.set(day), 1 - p.night);
  (look.direct.value as THREE.Color).setScalar(k * p.night);
}

/** The rain's streaks under the time of day `p` (additive: what a streak adds to its pixels). */
export function rainLook(look: ParticleLook, p: Preset) {
  cloudLight(p, look.ambient.value as THREE.Color).multiplyScalar(PARTICLE_LIGHT.rainAmbient / Math.PI);
  (look.direct.value as THREE.Color).setScalar(PARTICLE_LIGHT.rainDirect / Math.PI);
}
