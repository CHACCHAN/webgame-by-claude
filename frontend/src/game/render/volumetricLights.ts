import { morningLight } from './sunHaze';
import { roadReflection } from './roadReflection';
import { airDensity, transmission } from './atmosphere';
import * as THREE from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Fn, If, Loop, atan, dot, float, int, max, min, mix, screenCoordinate, select, smoothstep, tan, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { scaledTexture, screenView, surfaceBlur, toScreenSpace } from './screenSpace';
import { dipKinkNode, mainBeamNode, packDip } from './beamPattern';

/**
 * The lights' glow in the air: what the haze (or the rain) between the eye and the scene scatters towards the eye
 * from the street lamps and the headlights. Worked out per pixel from the depth buffer, at reduced resolution:
 * - a street lamp shines equally over its lower half-space, as far as a radius: the light gathered along the view
 *   ray is a closed form (the integral of 1/d² − 1/R² along a line), no steps;
 * - a headlight is a cone: a few steps along the part of the ray that is inside it, placed where the light is (equal
 *   angles seen from the lamp), turned per pixel in the five-pixel pattern the blur cancels; inside the cone the
 *   light is the headlamps' distribution (`beamPattern.ts`), as on the surfaces: a flat beam, not a ball.
 * No shadows in the air (a tree does not cut a shaft), but the scene cuts the ray: a lamp's glow ends at the wall
 * behind it and does not shine through the car in front of it, which the old sprites and beam cones could not do.
 */

/** the lamps nearest the camera that glow, and the headlight cones (a cone per headlamp: four cars' pairs) */
const LAMPS = 16, SPOTS = 8;
export const VOLUME_SPOTS = SPOTS;
/**
 * a lamp further than this from the camera does not glow (m); it fades in over the last third. Where more lamps than
 * `LAMPS` stand within it (a town's street has them every 15 m, on both sides) the first one left out sets the reach
 * instead: a lamp that takes another's place gives nothing yet, and none lights up at once 60 m ahead.
 */
const LAMP_REACH = 210;
/** how far from a lamp its light still shows in the air (m) */
const LAMP_RADIUS = 15;
/** how narrowly a lamp shines down (the power of the cosine from straight down) */
const LAMP_SPREAD = 1.5;
/** a lamp's light in the air against the pooled light's on surfaces (the lamp heads throw most of theirs at the road) */
const LAMP_GAIN = 0.4;
/**
 * That gain makes a halo that is seen from afar: five times what so thin a haze gives back (1 / 4π of the lamp's light).
 * From inside the lit air it lay over the whole picture as a grey veil, and in rain the picture turned pale at every
 * lamp that was passed. So a lamp's glow comes down on the way to it, `from` one distance from the camera `to` another
 * (m), to the `share` that the air really gives; from farther away the halo is what it was.
 */
const LAMP_NEAR = { from: 40, to: 8, share: 1 / (4 * Math.PI) / LAMP_GAIN };
/** steps along the view ray per headlight cone */
const STEPS = 6;
/**
 * How far a headlight's glow reaches (m), and its light in the air against the SpotLight's on surfaces. The gain
 * was 0.32 for a round cone of 260 units, which stood before the car as "a white ball of fog" (the critics of
 * 12-15, at dawn and on the motorway). The main beam (`LightRig` `HEADLIGHT`) is 25 times that in its brightest
 * direction and a thin flat sheet of light: at 0.04 the sheet shows in rain, seen from the side, and the road
 * ahead is not veiled in the chase view (at 0.15 and up it is: pictures of 12-16).
 */
const SPOT_REACH = 50;
export const SPOT_GAIN = 0.04;
/** the size of a headlamp for the light in the air (m): softens the cone's tip */
const SPOT_SIZE = 1.6;
/**
 * … and of one close before the eye: the own car's lamps from the driver's seat, 1.5 m ahead and a little below. A sight line passes
 * them at an arm's length, and from the lamps on two pale wedges with edges like cut paper stood over the road in rain. A driver sees
 * the light of his lamps in the rain before him, wide and even, and nothing at the lamps themselves.
 */
const SPOT_NEAR = 7;
/** the ray is not followed further than this (m): the sky has no depth */
const FAR = 400;
/** how much more the haze scatters forward than sideways (Henyey–Greenstein g; the lit rain and smoke take it too) */
export const FORWARD = 0.45;

export interface VolumeSpot {
  /** world position and direction (unit) of the cone */
  position: THREE.Vector3;
  direction: THREE.Vector3;
  color: THREE.Color;
  /** candela-ish, as the SpotLight's intensity */
  intensity: number;
  /** half angle of the cone (rad) and the share of it that is the soft edge, as the SpotLight's */
  angle: number;
  penumbra: number;
  /**
   * the lamp's up (world, unit), how much of the cone is a main beam (`BeamLight.pattern`: 0 = a plain cone), how far
   * it is dipped (`BeamLight.dip`) and whether its dipped cut-off rises towards the kerb (`BeamLight.kink`: 0 or 1)
   */
  up: THREE.Vector3;
  pattern: number;
  dip: number;
  kink: number;
  /** how far out (m) the pair falls off as from one point (`BeamLight.near`): the lit rain and smoke take it (`fx/particleLight.ts`) */
  near: number;
}

/** What glows: set by the game (the course's lamps once, the cones every frame). */
export const volume = {
  /** scattering per metre (0 = no haze: the pass draws black) */
  density: 0,
  lamps: [] as { position: THREE.Vector3; color: THREE.Color }[],
  /** the lamps' intensity (0 by day) */
  lampIntensity: 0,
  spots: [] as VolumeSpot[],
  /** the cones' light in the air against their light on surfaces (a probe can change it) */
  spotGain: SPOT_GAIN,
  /** a cone's size at the lamp when that is at the eye (`SPOT_NEAR`; `SPOT_SIZE` = as from afar, for a pair) */
  spotNear: SPOT_NEAR,
  /** how a lamp's glow comes down near the camera (share 1 = it does not, for a pair) */
  lampNear: { ...LAMP_NEAR },
  /** where this pass does not run: the cars' beam cones are drawn (not in a photograph: from the side they are grey sheets) */
  cones: true,
};

/** the cars' old beam cones (see-through meshes) show only where this pass does not run: 1 or 0, set by the RenderHost */
export const beamCones = uniform(1);

/** an empty cone, for a pool */
export const volumeSpot = (): VolumeSpot => ({ position: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, 1), color: new THREE.Color(), intensity: 0, angle: 0.5, penumbra: 0.5, up: new THREE.Vector3(0, 1, 0), pattern: 0, dip: 0, kink: 0, near: 0 });

const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
// lamps: position (screen space) + weight, colour; cones: position + intensity, axis + cosine of the half angle,
// colour + cosine of the inner cone, the lamp's left + how much of a main beam it is, the lamp's up + how far it is
// dipped and whether it kinks (`packDip`)
const lampAt = vec4s(LAMPS), lampColour = vec4s(LAMPS);
const spotAt = vec4s(SPOTS), spotAxis = vec4s(SPOTS), spotColour = vec4s(SPOTS), spotLeft = vec4s(SPOTS), spotUp = vec4s(SPOTS);
const down = new THREE.Vector3();
const uDensity = uniform(0);
const lampCount = uniform(0, 'int'), spotCount = uniform(0, 'int'), spotNear = uniform(SPOT_NEAR);

const _v = new THREE.Vector3(), _left = new THREE.Vector3();
const _near: { d: number; i: number }[] = [];
/** the lamps that glow this frame, nearest first: which of `volume.lamps`, how far away (m), its light in the air (tests, a probe) */
export const glowingLamps = () => lampAt.slice(0, lampCount.value).map((l, k) => ({ i: _near[k].i, d: Math.sqrt(_near[k].d), w: l.w }));

/** The lights as the camera sees them this frame, into the shader's uniforms. Call once per frame, the camera final. */
export function updateVolume(camera: THREE.PerspectiveCamera) {
  uDensity.value = volume.density;
  camera.updateMatrixWorld();
  const view = camera.matrixWorldInverse;
  toScreenSpace(down.set(0, -1, 0).transformDirection(view));
  // the nearest lamps
  _near.length = 0;
  if (volume.lampIntensity > 0 && volume.density > 0) {
    const reach = LAMP_REACH * LAMP_REACH;
    for (let i = 0; i < volume.lamps.length; i++) {
      const d = volume.lamps[i].position.distanceToSquared(camera.position);
      if (d < reach) _near.push({ d, i });
    }
    _near.sort((a, b) => a.d - b.d);
  }
  lampCount.value = Math.min(_near.length, LAMPS);
  const edge = _near.length > LAMPS ? Math.sqrt(_near[LAMPS].d) : LAMP_REACH, near = volume.lampNear;
  for (let k = 0; k < lampCount.value; k++) {
    const lamp = volume.lamps[_near[k].i], d = Math.sqrt(_near[k].d);
    toScreenSpace(_v.copy(lamp.position).applyMatrix4(view));
    const fade = (1 - THREE.MathUtils.smoothstep(d, edge * 0.67, edge)) * THREE.MathUtils.lerp(near.share, 1, THREE.MathUtils.smoothstep(d, near.to, near.from));
    lampAt[k].set(_v.x, _v.y, _v.z, fade * volume.lampIntensity * LAMP_GAIN * airDensity(lamp.position.y) * transmission(d, (lamp.position.y + camera.position.y) * 0.5));
    lampColour[k].set(lamp.color.r, lamp.color.g, lamp.color.b, 0);
  }
  spotCount.value = volume.density > 0 ? Math.min(volume.spots.length, SPOTS) : 0;
  spotNear.value = volume.spotNear;
  for (let k = 0; k < spotCount.value; k++) {
    const s = volume.spots[k];
    if (!s || !(s.intensity > 0)) {
      spotAt[k].set(0, 0, -1e4, 0);
      continue;
    }
    toScreenSpace(_v.copy(s.position).applyMatrix4(view));
    spotAt[k].set(_v.x, _v.y, _v.z, s.intensity * volume.spotGain * airDensity(s.position.y));
    toScreenSpace(_v.copy(s.direction).transformDirection(view));
    spotAxis[k].set(_v.x, _v.y, _v.z, Math.cos(s.angle));
    spotColour[k].set(s.color.r, s.color.g, s.color.b, Math.cos(s.angle * (1 - s.penumbra)));
    // the lamps' frame, square to the axis (as `coatGlint.ts` `beamAxis` has it for the light on surfaces)
    _left.crossVectors(s.up, s.direction);
    if (_left.lengthSq() < 1e-8) _left.set(1, 0, 0);
    _left.normalize();
    _v.crossVectors(s.direction, _left);
    toScreenSpace(_v.transformDirection(view));
    spotUp[k].set(_v.x, _v.y, _v.z, packDip(s.dip, s.kink));
    toScreenSpace(_left.transformDirection(view));
    spotLeft[k].set(_left.x, _left.y, _left.z, s.pattern);
  }
}

/** The glow as a texture of `scale` times the output's size (HDR colour, to be added to the picture): sample it at the screen's uv. */
export function volumetricLights(depth: TextureNode, scene: TextureNode, camera: THREE.PerspectiveCamera, scale: number, makeTexture = scaledTexture, probe = false): TextureNode {
  const view = screenView(depth, camera);
  const reflection = roadReflection(view, scene, probe ? camera : null);
  const direct = morningLight(camera);
  const uLampAt = uniformArray(lampAt), uLampColour = uniformArray(lampColour);
  const uSpotAt = uniformArray(spotAt), uSpotAxis = uniformArray(spotAxis), uSpotColour = uniformArray(spotColour);
  const uSpotLeft = uniformArray(spotLeft), uSpotUp = uniformArray(spotUp);
  const uDown = uniform(down);
  /** how much of the light going along `to` (unit) is scattered towards the eye, which looks along `ray` (isotropic = 1) */
  const phase = (to: Node<'vec3'>, ray: Node<'vec3'>): Node<'float'> => {
    const base = float(1 + FORWARD * FORWARD).add(dot(to, ray).mul(2 * FORWARD)).max(1e-3);
    return float(1 - FORWARD * FORWARD).div(base.mul(base.sqrt()));
  };

  const raw = Fn(() => {
    const at = uv();
    // the view ray, and how far along it the scene is
    const along = view.point(at, float(1)).toVar();
    const ray = along.normalize().toVar();
    const end = view.distance(at).mul(along.length()).min(FAR).toVar();
    const glow = vec3(0).toVar();

    // (the work is done only where it gives light: a slot without a lamp (w = 0) and a ray that misses a lamp's
    // sphere add exactly nothing, and so are skipped: the same picture, 12-16)
    // One copy of each light's integrator in the shader. The list length is
    // uniform over the image. A solo run usually needs just two cones of eight.
    Loop({ start: int(0), end: lampCount, type: 'int', condition: '<' }, ({ i: k }) => {
      const L = (uLampAt.element(k) as unknown as Node<'vec4'>).toVar();
      If(L.w.greaterThan(0), () => {
        const b = dot(L.xyz, ray).toVar();
        // the lamp's distance from the ray (not under a hand's width: looking straight at the lamp)
        const h = dot(L.xyz, L.xyz).sub(b.mul(b)).max(0.09).sqrt().toVar();
        // ∫ (1/d² − 1/R²) dt from the eye to the scene, inside the sphere of radius R about the lamp: the lamp lights
        // the air about itself and no further (without an end, sixteen lamps' faint far light adds up to a glowing sky)
        const reach = float(LAMP_RADIUS * LAMP_RADIUS).sub(h.mul(h)).max(0).sqrt().toVar();
        If(reach.greaterThan(0), () => {
          const s0 = b.negate().clamp(reach.negate(), reach).toVar(), s1 = end.sub(b).clamp(reach.negate(), reach).toVar();
          const gathered = atan(s1.div(h)).sub(atan(s0.div(h))).div(h).sub(s1.sub(s0).div(LAMP_RADIUS * LAMP_RADIUS)).max(0);
          // where the ray passes the lamp nearest: is that under the lamp (it shines down), and how is it seen from there
          const to = ray.mul(b.add(float(0).clamp(s0, s1))).sub(L.xyz).normalize().toVar();
          // (brightest straight down, nothing sideways: a lamp head's pattern, and no hard edge at the lamp's height)
          const under = dot(to, uDown).max(0).pow(LAMP_SPREAD);
          glow.addAssign((uLampColour.element(k) as unknown as Node<'vec4'>).rgb.mul(gathered.mul(under).mul(phase(to, ray)).mul(L.w)));
        });
      });
    });

    // (the cones' steps turn with the pixel in a pattern that repeats every five both ways)
    const turn = screenCoordinate.x.floor().add(screenCoordinate.y.floor().mul(2)).mod(5).div(5);
    Loop({ start: int(0), end: spotCount, type: 'int', condition: '<' }, ({ i: k }) => {
      const S = (uSpotAt.element(k) as unknown as Node<'vec4'>).toVar();
      // (a slot without a lamp (w = 0) and a ray that does not pass through the cone within its reach (span 0) add
      // exactly nothing: the steps, and the beam's pattern in them, are worked out only for the pixels in a beam)
      If(S.w.greaterThan(0), () => {
        const axis = (uSpotAxis.element(k) as unknown as Node<'vec4'>).toVar();
        const colour = (uSpotColour.element(k) as unknown as Node<'vec4'>).toVar();
        const left = (uSpotLeft.element(k) as unknown as Node<'vec4'>).toVar();
        const up = (uSpotUp.element(k) as unknown as Node<'vec4'>).toVar();
        const dipped = dipKinkNode(up.w);
        const size = mix(spotNear, SPOT_SIZE, smoothstep(2.5, 9, S.xyz.length())).toVar();
        const b = dot(S.xyz, ray).toVar();
        const h = dot(S.xyz, S.xyz).sub(b.mul(b)).max(0.01).sqrt().toVar();
        // The part of the ray that is inside the cone (a quadratic in the distance along it), in front of the scene
        // and within the light's reach: the steps go there and nowhere else. Spread over the whole ray, a camera
        // standing in a beam and looking at its lamp had one step or none in the light (it lies in a sixth of the
        // angle seen from the lamp) and the pixels came out lit or unlit by chance: grains wherever the blur could
        // not even them out (foliage, a net: the owner's "the top of the screen turns grainy in the light", 11-12).
        const cos2 = axis.w.mul(axis.w).toVar();
        const run = dot(ray, axis.xyz).toVar(), apex = dot(S.xyz, axis.xyz).toVar();
        const qa = run.mul(run).sub(cos2).toVar();
        const qb = cos2.mul(b).sub(run.mul(apex)).toVar();
        const qc = apex.mul(apex).sub(cos2.mul(dot(S.xyz, S.xyz))).toVar();
        const root = qb.mul(qb).sub(qa.mul(qc)).max(0).sqrt().toVar();
        const inv = float(1).div(select(qa.abs().lessThan(1e-5), float(1e-5), qa)).toVar();
        const r0 = qb.negate().sub(root).mul(inv).toVar(), r1 = qb.negate().add(root).mul(inv).toVar();
        // (a ray across the cone is inside between the two; a ray that runs along it is inside from one of them on,
        // on the side the light shines to)
        const across = qa.lessThan(0), forward = run.greaterThan(0);
        const enter = select(across, min(r0, r1), select(forward, max(r0, r1), float(-1e6)));
        const leave = select(across, max(r0, r1), select(forward, float(1e6), min(r0, r1)));
        const within = float(SPOT_REACH * SPOT_REACH).sub(h.mul(h)).max(0).sqrt().toVar();
        const t0 = max(enter, max(b.sub(within), 0)).toVar(), t1 = min(leave, min(b.add(within), end)).toVar();
        // steps at equal angles as seen from the lamp: where 1/d² is large there are many
        const from = atan(t0.sub(b).div(h)).toVar(), span = atan(t1.sub(b).div(h)).sub(from).max(0).toVar();
        If(span.greaterThan(0), () => {
          const lit = float(0).toVar();
          for (let i = 0; i < STEPS; i++) {
            const t = b.add(h.mul(tan(from.add(span.mul(turn.add(i).div(STEPS))))));
            const to = ray.mul(t).sub(S.xyz).toVar();
            const far = dot(to, to).toVar();
            const dir = to.mul(far.max(1e-4).inverseSqrt()).toVar();
            const on = dot(dir, axis.xyz).toVar();
            const beam = (mainBeamNode(dot(dir, left.xyz), dot(dir, up.xyz), on, dipped.dip, dipped.kink) as Node<'float'>).sub(1).mul(left.w).add(1);
            const cone = smoothstep(axis.w, colour.w, on).mul(beam);
            const reach = far.div(SPOT_REACH * SPOT_REACH).oneMinus().saturate();
            lit.addAssign(cone.mul(reach.mul(reach)).mul(phase(dir, ray)));
          }
          // (1/(d² + a²) instead of 1/d²: a lamp is not a point, and a view ray grazing it must not turn white —
          // the garage looks across a bike's beam from two metres)
          glow.addAssign(colour.rgb.mul(lit.mul(span).div(h.mul(h).add(size.mul(size)).sqrt().mul(STEPS)).mul(S.w)));
        });
      });
    });
    return vec4(glow.mul(uDensity).add(reflection(at)).add(direct(ray, end, turn)), 1);
  })();

  const noisy = makeTexture(raw, scale, 'volume', true);
  const texel = vec2(1).div(vec2(noisy.size(int(0)) as unknown as Node<'ivec2'>));
  const across = makeTexture(surfaceBlur(noisy, view, vec2(texel.x, 0)), scale, 'volume.across', true);
  return makeTexture(surfaceBlur(across, view, vec2(0, texel.y)), scale, 'volume.down', true);
}
