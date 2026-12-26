import * as THREE from 'three';
import type { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { BRDF_GGX, D_GGX_Anisotropic, F_Schlick, If, Loop, V_GGX_SmithCorrelated, cameraViewMatrix, clearcoat, clearcoatNormalView, clearcoatRoughness, cross, float, int, max, mix, positionViewDirection, positionWorld, renderGroup, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { LAMP_SHARE } from './lampShare';
import { groundNoise } from './tslNoise';
import { renderTable } from './renderTable';
import { BEAM, dipKinkNode, mainBeamNode, packDip } from './beamPattern';
import { LAMP_CANDELA, LAMP_CUT, type FieldLamp } from './lampField';
import { filmOutput } from './roadReflection';
import { filmSurroundings } from './filmSurroundings';
import { waterProbing } from './reflectionProbe';
import { lampShade } from './vehicleShade';
import type { Flashes } from './rearGround';
import { HEADLIGHT } from './LightRig';
import type { VolumeSpot } from './volumetricLights';
import { volumeSpot } from './volumetricLights';
import { KIND_TRAITS } from '../vehicle/kinds';
import { wetness } from './weather';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The water on a wet road as a layer of its own over the asphalt, and the lamps seen in it.
 *
 * Water on a road is a film over rough asphalt: where it is thin the tops of the stones stand out of it and its
 * surface follows them a little; in the wheel tracks and hollows it stands in puddles, flat. The asphalt under it
 * stays as rough as it is dry (darker, because the water fills its pores), and what it reflects itself is stone
 * against water, a tenth of stone against air (`WET_ROAD.under`, through the specular intensity). So a wet ground is a
 * `MeshPhysicalNodeMaterial` whose clear coat is the film (`waterFilm`): how much of the surface it covers
 * (`clearcoatNode`), its own roughness and its own normal; three.js lays the coat's sky reflection over the
 * asphalt and takes what the coat reflects off the light that reaches the asphalt (its Fresnel term is a coat's,
 * 0.04 head-on against water's 0.02: the same at the angles a road is seen from).
 *
 * What makes a wet road at night are the mirror images of the lamps in it: a street lamp 100–300 m down the road
 * draws a long streak towards the viewer, the car ahead's tail lamps a red one, a vehicle coming towards the
 * viewer a white one. A light of the scene does that only within its reach and as one burning point, so the film's
 * highlight from every lamp is drawn here instead (`filmImages`, from the lamp field's light: its node takes the
 * coat's highlight of its own lamps away from these materials, as `coatGlint.ts` does for the headlights): a
 * GGX lobe of the film's roughness with water's reflectance per lamp of a short list (`filmEmitters`, every
 * frame): the street lamps ahead of the camera up to `WET_ROAD.reach` that the land does not hide, then the
 * vehicles' lamps that face the camera (tail lamps behind a vehicle, headlamps in front of it, in their beam's
 * pattern: a viewer behind a car sees nothing of its beam in the water). A lamp's size widens its lobe, which keeps
 * its sum (GGX is normalised; not Karis' (α/α')² on top: that is for a representative point, and on a widened lobe
 * it took nine tenths of the nearest lamp's image in a puddle away), and an image is never brighter than the lamp's face times water's reflectance (a
 * soft ceiling: the lamps' strengths are the light they throw; a vehicle's lamp counts with its face as drawn, a
 * street lamp with its face as it is, `WET_ROAD.lampLum`).
 * Nothing of this runs on a dry road (`wetness` 0): the coat covers nothing and the list is empty.
 */
export const WET_ROAD = {
  /** the share of the asphalt the film covers where it is thin, and how much of that the stones' tops take away */
  cover: 0.85,
  tops: 0.55,
  /**
   * how much of the stones' shape the thin film's surface follows; `glitter`: with a reflection probe and frames gathered over time (`waterProbing`). On a
   * photograph of a wet street every image is broken up by the stones into bright grains with black between them, near by and far off; at 0.3 the
   * road mirrored like oiled paper. (At 2 it is cracked leather.) Without the gathering such grains would sparkle at speed.
   */
  follow: 0.3,
  glitter: 0.85,
  /**
   * the film's roughness where it is thin and in a puddle. (0.2 spread a street lamp's image into a short dull smear;
   * at 0.12 it is the long streak towards the viewer that a rainy night's photograph shows.)
   */
  thin: 0.12,
  pool: 0.06,
  /**
   * a factor on the drops' crests on standing water (`waterFilm`'s `rings`, slopes: `roadMaterial` `RING_SLOPE`).
   * (A crest's roughness instead of its slope, tried on 12-16, did not show at all.)
   */
  ripple: 1,
  /**
   * what is left of the asphalt's own reflection under the film: stone against water (F0 ≈ 0.004, and no rise at
   * flat angles, which the water's refraction never reaches) instead of stone against air. Without it the dry
   * asphalt's broad sheen stayed under the water, and the tar of the sealed cracks (smoother than the stones) lit
   * up in a lamp's light like veins.
   */
  under: 0.1,
  /** a factor on each kind of image (a probe's switch) */
  lamps: 1,
  tails: 1,
  heads: 1,
  /** a street lamp's image comes from its head as it is seen from below the horizontal: the least share of its light (the cut-off's own is `LAMP_CUT`) */
  lampLeast: 0.2,
  /** how far a street lamp's image is looked for (m), and a vehicle's */
  reach: 400,
  vehicleReach: 250,
  /**
   * a tail lamp's light (in the street lamps' candela, `LAMP_CANDELA`) when it is drawn at its night level
   * (`TAIL_DRAWN`): a real one throws 5–10 cd against a street lamp's few thousand, the same share. (Not its face's
   * level times its area: the faces of the lamps are drawn far dimmer against the road than they are, ~10⁴ cd/m²
   * over a lit wet road's ~1; their light is not. Brake lamps: by their drawn level.)
   */
  tailLight: 0.5,
  /**
   * A tail lamp's image is a streak that begins under the bumper and runs towards the viewer: how far the film's slopes
   * along that way (GGX α) draw it out, and how wide it stays across it. (With the film's one roughness for both, a lamp
   * seen from a few metres behind and above had a round red blob at the mirror's own place, a car's length behind the bumper
   * and loose on the road: the review of 12-26. On photographs of wet streets the red is a narrow broken band that hangs
   * under the lamp, paler than it.)
   */
  tailAlong: 0.17,
  tailAcross: 0.034,
  /** how much the water's unevenness breaks that streak into flecks (0 none, 1 down to nothing between them) */
  tailBreak: 0.8,
  /** half the size (m) of what shines: a street lamp's bowl, a tail lamp, a headlamp */
  lampFace: 0.3,
  tailFace: 0.05,
  headFace: 0.1,
  /** a headlamp's face as it is drawn (its material's emissive level by night) */
  headLum: 4,
  /**
   * a street lamp's face as it is, for the ceiling of its image: 20 times its glass as drawn (`TrackScenery`'s 6).
   * The drawn glass is white on the screen anyway, a real one ~10⁴ times the lit road; at the drawn level the
   * image of the nearest lamp ahead stayed a dull orange dot in water, where a photograph is blinded (the
   * foundation's highlight of 12-16, which read true there, was not capped at all).
   */
  lampLum: 120,
};

/** street lamps and vehicles' lamps in the list (the shader loops over what is used) */
export const FILM_LAMPS = 14;
export const FILM_VEHICLE_LAMPS = 10;
const ROWS = (FILM_LAMPS + FILM_VEHICLE_LAMPS) * 4;
/** a tail lamp's level as drawn by night (`CarVisual`) */
const TAIL_DRAWN = 3.4;
/** water's reflectance head-on */
const WATER_F0 = 0.02;

/**
 * Per lamp four rows: (position, half its size), (tint, light), (where it shines: back for a tail lamp, the beam's
 * axis for a headlamp; its dip and kink, `packDip`), (a headlamp's up; its face's luminance, the image's ceiling). The street lamps first, then the
 * tail lamps, then the headlamps: `ends` says where each ends.
 */
const rows = Array.from({ length: ROWS }, () => new THREE.Vector4(0, 0, 0, 0));
const ends = { lamps: 0, tails: 0, heads: 0 };

interface Shared {
  rows: N;
  lamps: N;
  tails: N;
  heads: N;
  least: N;
  spill: N;
  cover: N;
  tops: N;
  follow: N;
  thin: N;
  pool: N;
  under: N;
  ripple: N;
  tailAlong: N;
  tailAcross: N;
  tailBreak: N;
}
let shared: Shared | null = null;
function u(): Shared {
  if (!shared) {
    const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
    shared = {
      rows: renderTable(rows),
      lamps: value(() => ends.lamps),
      tails: value(() => ends.tails),
      heads: value(() => ends.heads),
      least: value(() => WET_ROAD.lampLeast),
      spill: value(() => LAMP_CUT.spill),
      cover: value(() => WET_ROAD.cover),
      tops: value(() => WET_ROAD.tops),
      follow: value(() => (waterProbing() ? WET_ROAD.glitter : WET_ROAD.follow)),
      thin: value(() => WET_ROAD.thin),
      pool: value(() => WET_ROAD.pool),
      under: value(() => WET_ROAD.under),
      ripple: value(() => WET_ROAD.ripple),
      tailAlong: value(() => WET_ROAD.tailAlong),
      tailAcross: value(() => WET_ROAD.tailAcross),
      tailBreak: value(() => WET_ROAD.tailBreak),
    };
  }
  return shared;
}

/**
 * What the film is on a ground, from the ground's own numbers: `puddle` (0…1: water standing flat), `where` (0…1:
 * the share of the ground that holds water at all; default all), `tops` (0…1:
 * the stones' tops, where a thin film breaks; null for a smooth ground), `bumps` (the ground's normal map as
 * (x, y) in −1…1 that a thin film follows; null: the film lies flat) and `rings` (the slope (x, y) of the drops' crests
 * on standing water, or null). Sets the material's coat, its roughness and normal; marks it `userData.film`.
 * `normal(xy)` makes a normal node of an (x, y) as the material's own normal map does.
 */
export function waterFilm(mat: MeshPhysicalNodeMaterial, film: { puddle: N; where?: N; tops?: N | null; bumps?: N | null; rings?: N | null; normal?: (xy: N) => N }) {
  const s = u();
  const wet: N = wetness;
  const { puddle } = film;
  const thin: N = film.tops ? s.cover.mul(float(1).sub(s.tops.mul(film.tops))) : s.cover;
  const cover: N = wet.mul(mix(thin, float(1), puddle));
  const coat: N = film.where ? cover.mul(film.where) : cover;
  mat.clearcoatNode = coat;
  mat.outputNode = filmOutput(coat, puddle);
  // (the asphalt's own reflection: against water where the film covers it)
  mat.specularIntensityNode = float(1).sub(coat.mul(float(1).sub(s.under)));
  const rings: N = film.rings ?? null;
  mat.clearcoatRoughnessNode = mix(s.thin, s.pool, puddle);
  if (film.normal && (film.bumps || rings)) {
    let xy: N = film.bumps ? film.bumps.mul(s.follow).mul(float(1).sub(puddle)) : null;
    if (rings) xy = xy ? xy.add(rings.mul(s.ripple)) : rings.mul(s.ripple);
    mat.clearcoatNormalNode = film.normal(xy);
  }
  if (waterProbing()) (mat as { envNode?: unknown }).envNode = filmSurroundings(), (mat.userData.mirrors = 'ground');
  mat.userData.film = true;
}

/** whether a material is a wet ground's film (`waterFilm`) and is built with its coat */
export function isFilm(material: THREE.Material, model: { clearcoat?: boolean }) {
  return material.userData.film === true && model.clearcoat === true;
}

/**
 * The lamps' images in the film: called from the lamp field's light while a film material's lighting is built
 * (a stack is open there), adds to the coat's highlight. Only while the road is wet.
 */
export function filmImages(model: { clearcoatSpecularDirect: N }) {
  const s = u();
  // (and only where the film covers anything: the playa's sheets, not the sand round them)
  If((wetness as N).greaterThan(0).and((clearcoat as N).greaterThan(0)), () => {
    const P: N = positionWorld;
    const nV: N = clearcoatNormalView;
    const dotNV: N = nV.dot(positionViewDirection).clamp();
    // Compute the common cap before the first emitter loop. With a lazy
    // expression r186 writes it inside that loop and reuses it for the
    // vehicles, even when there are zero street lights.
    const fresnel: N = (F_Schlick as N)({ f0: float(WATER_F0), f90: float(1), dotVH: dotNV }).toVar();
    const r: N = clearcoatRoughness;
    const alpha0: N = r.mul(r).toVar();
    const sum: N = vec3(0).toVar();
    // (the way towards the viewer along the film, and across it)
    const V: N = vec3(positionViewDirection as N).toVar(), T: N = V.sub(nV.mul(dotNV)).add(vec3(1e-5, 0, 0)).normalize().toVar(), B: N = cross(nV, T).toVar();
    const image = (i: N, shine: (out: N, r2: N, r3: N) => N, kind: 'street' | 'tail' | 'head') => {
      const b: N = i.mul(4);
      const r0: N = s.rows.element(b).toVar(), r1: N = s.rows.element(b.add(1)).toVar();
      const r2: N = s.rows.element(b.add(2)).toVar(), r3: N = s.rows.element(b.add(3)).toVar();
      const to: N = r0.xyz.sub(P).toVar();
      const d2: N = to.dot(to).max(1e-4);
      const d: N = d2.sqrt();
      // (from the surface to the lamp, world and view)
      const l: N = to.div(d).toVar();
      const lV: N = (cameraViewMatrix as N).mul(vec4(l, 0)).xyz;
      // the lamp's size: a wider lobe with the same sum
      const size: N = r0.w.div(d.mul(2));
      let lobe: N;
      if (kind === 'tail') {
        const h: N = lV.add(V).normalize().toVar(), dotNL: N = nV.dot(lV).clamp(1e-3, 1);
        const along: N = s.tailAlong.add(size), across: N = s.tailAcross.add(size), even: N = along.mul(across).sqrt();
        const D: N = (D_GGX_Anisotropic as N)({ alphaT: along, alphaB: across, dotNH: nV.dot(h), dotTH: T.dot(h), dotBH: B.dot(h) });
        const G: N = (V_GGX_SmithCorrelated as N)({ alpha: even, dotNL, dotNV: dotNV.max(1e-3) });
        lobe = D.mul(G).mul((F_Schlick as N)({ f0: float(WATER_F0), f90: float(1), dotVH: V.dot(h).clamp() }));
      } else lobe = (BRDF_GGX as N)({ lightDirection: lV, f0: float(WATER_F0), f90: float(1), roughness: alpha0.add(size).min(1).sqrt(), normalView: nV });
      const x: N = lobe.mul(nV.dot(lV).clamp()).mul(r1.w).mul(shine(l.negate(), r2, r3)).div(d2);
      // never brighter than the lamp's face (`lampLum`, a vehicle's lamp as drawn) in water
      const cap: N = r3.w.mul(fresnel).max(1e-5);
      const reflected: N = cap.mul(x.div(cap).negate().exp().oneMinus()).toVar();
      if (kind === 'street') {
        // A lamp seen in the water is shadowed by the very same vehicle as
        // the direct light. Apply visibility after the radiance limit so a
        // brilliant core cannot leak through the penumbra. Most lamp/pixel
        // pairs have no measurable lobe and need no ray/vehicle test.
        If(reflected.greaterThan(0.001), () => {
          const shade: N = lampShade(P, r0.xyz);
          reflected.mulAssign(mix(float(1), shade, smoothstep(0.001, 0.005, reflected)));
        });
      }
      if (kind === 'tail') {
        // (the water lies thicker and thinner by the hand's breadth: seen at this flat angle those are short level flecks)
        If(reflected.greaterThan(0.001), () => {
          const fine: N = (groundNoise as N)(P.xz.mul(19)), broad: N = (groundNoise as N)(P.xz.mul(4.3).add(7.7));
          reflected.mulAssign(mix(float(1), smoothstep(0.3, 0.72, fine.mul(0.62).add(broad.mul(0.38))).mul(1.9), s.tailBreak));
        });
      }
      sum.addAssign(r1.xyz.mul(reflected));
    };
    const each = (start: N, end: N, shine: (out: N, r2: N, r3: N) => N, kind: 'street' | 'tail' | 'head') => {
      // The nested vehicle loop has its own index i.
      const range = { name: 'emitter', start: int(start), end: int(end), type: 'int', condition: '<' } as const;
      Loop(range, ({ emitter }: Record<string, N>) => image(emitter, shine, kind));
    };
    // a street lamp: its cut-off (as the lamp field's), never under what its head shows from below
    each(int(0), s.lamps, (out) => max(mix(s.spill, float(1), smoothstep(0, LAMP_CUT.sine, out.y.negate())), s.least), 'street');
    // a tail lamp: backwards and wide
    each(s.lamps, s.tails, (out, r2) => smoothstep(-0.1, 0.5, out.dot(r2.xyz)), 'tail');
    // a headlamp: its beam's pattern (`beamPattern.ts`) inside the cone
    each(s.tails, s.heads, (out, r2, r3) => {
      const along: N = out.dot(r2.xyz);
      const left: N = cross(r3.xyz, r2.xyz);
      const { dip, kink } = dipKinkNode(r2.w);
      return mainBeamNode(out.dot(left), out.dot(r3.xyz), along, dip, kink).mul(smoothstep(0.72, 0.86, along));
    }, 'head');
    model.clearcoatSpecularDirect.addAssign(sum);
  });
}

// ---------------------------------------------------------------- the list, every frame

/** a vehicle's lamps as `filmEmitters` asks for them (`CarVisual`) */
export interface LampCarrier {
  /** the headlamps' cones (world), as the haze takes them */
  beamsInto(pool: VolumeSpot[], at: number): number;
  /** the tail lamps (world), where they shine (back, unit) and their colour × level as drawn */
  tailImages(add: (position: THREE.Vector3, back: THREE.Vector3, color: THREE.Color, radius?: number) => void): void;
}
/** other lamps that move along the road (the motorway's traffic): `head` true for a headlamp */
export type MovingLamps = (eye: THREE.Vector3, reach: number, add: (head: boolean, position: THREE.Vector3, facing: THREE.Vector3, color: THREE.Color, gain: number) => void) => void;

interface Candidate {
  head: boolean;
  at: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  tint: THREE.Color;
  light: number;
  face: number;
  lum: number;
  /** a headlamp's dip and kink (`packDip`) */
  dip: number;
  d: number;
  w: number;
}
const candidate = (): Candidate => ({ head: false, at: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(), tint: new THREE.Color(), light: 0, face: 0, lum: 0, dip: 0, d: 0, w: 0 });
const pool: Candidate[] = [];
const sorted: Candidate[] = [];
const nearer = (a: { d: number }, b: { d: number }) => a.d - b.d;
const placeOf = (c: Candidate) => c.at;
let used = 0;
const beamPool = Array.from({ length: 16 }, volumeSpot);
const picked: { d: number; lamp: FieldLamp; w: number }[] = [];
const _to = new THREE.Vector3(), _c = new THREE.Color();

/** what `filmEmitters` needs of the camera: where it is, where it looks (unit) and half its horizontal view (rad) */
export interface FilmView {
  eye: THREE.Vector3;
  forward: THREE.Vector3;
  halfWidth: number;
}

/**
 * How much of a lamp at `at` the camera at `eye` sees past the land (`heightAt`): 1 clear, 0 behind a ridge, soft
 * within half a metre of the line. (Not the trees, walls or vehicles; a town's houses: `ImageClear`.)
 */
export function landClear(eye: THREE.Vector3, at: THREE.Vector3, heightAt: (x: number, z: number) => number, steps = 8): number {
  let least = Infinity;
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const x = eye.x + (at.x - eye.x) * t, y = eye.y + (at.y - eye.y) * t, z = eye.z + (at.z - eye.z) * t;
    least = Math.min(least, y - heightAt(x, z));
  }
  return THREE.MathUtils.smoothstep(least, -0.5, 0.5);
}

/** how much of a lamp in the horizontal direction (`dx`, `dz`) from the eye is within the view's width (its image lies the same way) */
export function inView(view: FilmView, dx: number, dz: number): number {
  const h = Math.hypot(dx, dz);
  // (a lamp nearly overhead: its image is under the eye, out of the picture unless the camera looks down)
  if (h < 1e-3) return 0;
  const f = Math.hypot(view.forward.x, view.forward.z);
  if (f < 1e-3) return 1;
  const cos = (dx * view.forward.x + dz * view.forward.z) / (h * f);
  const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
  return 1 - THREE.MathUtils.smoothstep(angle, view.halfWidth + 0.05, view.halfWidth + 0.3);
}

/**
 * How much of a lamp's image a town's houses, bridges and trains leave (1 all … 0 nothing), for an eye and a lamp
 * (`city/City.ts`). A course has none.
 */
export type ImageClear = (eye: THREE.Vector3, lamp: THREE.Vector3) => number;

/**
 * Of a list sorted by distance the first `most` that `clear` lets through, and the one after them: in a town most
 * lamps round the eye stand behind houses, and those must not take the places of the ones in its street.
 */
function through<T extends { w: number }>(list: T[], most: number, at: (p: T) => THREE.Vector3, eye: THREE.Vector3, clear: ImageClear) {
  let n = 0;
  for (let i = 0; i < list.length && n <= most; i++) {
    const p = list[i], seen = clear(eye, at(p));
    if (seen <= 0) continue;
    p.w *= seen;
    list[n++] = p;
  }
  list.length = n;
}
const lampAt = (p: { lamp: FieldLamp }) => p.lamp.position;

/**
 * The street lamps whose images are drawn: the nearest `FILM_LAMPS` in the view's width within `reach`, each
 * with a weight (the view's edge, the land between, and the list's own edge: the list ends where its furthest
 * lamp would be the next one out, and a lamp counts for nothing there: none pops in or out).
 */
export function pickLamps(view: FilmView, lamps: readonly FieldLamp[], reach: number, heightAt: (x: number, z: number) => number, clear?: ImageClear) {
  picked.length = 0;
  let edge = reach * reach;
  const eye = view.eye;
  for (const lamp of lamps) {
    const p = lamp.position;
    const d = p.distanceToSquared(eye);
    if (d >= edge) continue;
    const w = inView(view, p.x - eye.x, p.z - eye.z);
    if (w <= 0) continue;
    if (clear) {
      picked.push({ d, lamp, w });
      continue;
    }
    let k = picked.length;
    while (k > 0 && picked[k - 1].d > d) k--;
    picked.splice(k, 0, { d, lamp, w });
    if (picked.length > FILM_LAMPS) {
      picked.length = FILM_LAMPS + 1;
      edge = picked[FILM_LAMPS].d;
    }
  }
  if (clear) {
    picked.sort(nearer);
    through(picked, FILM_LAMPS, lampAt, eye, clear);
    if (picked.length > FILM_LAMPS) edge = picked[FILM_LAMPS].d;
  }
  const last = Math.sqrt(edge);
  if (picked.length > FILM_LAMPS) picked.length = FILM_LAMPS;
  for (const p of picked) {
    const d = Math.sqrt(p.d);
    p.d = d;
    p.w *= 1 - THREE.MathUtils.smoothstep(d, last * 0.7, last);
    if (p.w > 0) p.w *= landClear(eye, p.lamp.position, heightAt);
  }
  return picked;
}

/**
 * Per frame: the list of lamps whose images the film shows (the uniforms of `filmImages`). `light` is the street
 * lamps' light (`LampField.intensity`, 0 by day); `cars` the vehicles that are drawn (not ghosts); `moving` the
 * course's traffic, if it has any; `clear`: what stands in a town. Nothing on a dry road.
 */
export function filmEmitters(view: FilmView, wet: number, lamps: readonly FieldLamp[], light: number, heightAt: (x: number, z: number) => number, cars: readonly LampCarrier[], moving?: MovingLamps, flashes?: Flashes, clear?: ImageClear) {
  ends.lamps = ends.tails = ends.heads = 0;
  if (!(wet > 0)) return;
  const eye = view.eye;
  let k = 0;
  const put = (at: THREE.Vector3, face: number, tint: THREE.Color, amount: number, dir: THREE.Vector3 | null, dip: number, up: THREE.Vector3 | null, lum: number) => {
    rows[k * 4].set(at.x, at.y, at.z, face);
    rows[k * 4 + 1].set(tint.r, tint.g, tint.b, amount);
    rows[k * 4 + 2].set(dir?.x ?? 0, dir?.y ?? 0, dir?.z ?? 0, dip);
    rows[k * 4 + 3].set(up?.x ?? 0, up?.y ?? 1, up?.z ?? 0, lum);
    k++;
  };
  // ---- the street lamps
  if (light > 0 && WET_ROAD.lamps > 0) {
    const level = light / LAMP_CANDELA;
    for (const p of pickLamps(view, lamps, WET_ROAD.reach, heightAt, clear)) {
      if (!(p.w > 0)) continue;
      const w = p.w * WET_ROAD.lamps;
      put(p.lamp.position, WET_ROAD.lampFace, p.lamp.color, light * w, null, 0, null, WET_ROAD.lampLum * level * w);
    }
  }
  ends.lamps = k;
  // ---- the vehicles' lamps: those that shine towards the camera, nearest first
  used = 0;
  const reach = WET_ROAD.vehicleReach;
  const take = (head: boolean, at: THREE.Vector3, dir: THREE.Vector3) => {
    _to.subVectors(eye, at);
    const d = _to.length();
    if (d > reach) return null;
    // (a tail lamp seen from behind the car, a headlamp from well in front of it: their images lie between)
    if (_to.dot(dir) < (head ? 2 : 0.3)) return null;
    const w = inView(view, at.x - eye.x, at.z - eye.z);
    if (w <= 0) return null;
    const c = (pool[used] ??= candidate());
    used++;
    c.head = head;
    c.at.copy(at);
    c.dir.copy(dir);
    c.d = d;
    c.w = w;
    return c;
  };
  const tail = (at: THREE.Vector3, back: THREE.Vector3, color: THREE.Color, radius?: number) => {
    const c = take(false, at, back);
    if (!c) return;
    const lum = Math.max(color.r, color.g, color.b);
    c.tint.copy(color).multiplyScalar(1 / Math.max(lum, 1e-6));
    c.face = radius ?? WET_ROAD.tailFace;
    c.lum = lum;
    // An exhaust is a broad luminous aperture. The lamp's candela
    // correction only applies to deliberately dimmed rear lenses.
    c.light = radius === undefined ? (WET_ROAD.tailLight * LAMP_SHARE.image * lum * WET_ROAD.tails) / TAIL_DRAWN
      : Math.PI * radius * radius * lum;
    c.dip = -1;
  };
  flashes?.images(tail);
  for (const car of cars) {
    car.tailImages(tail);
    const n = car.beamsInto(beamPool, 0);
    for (let i = 0; i < n; i++) {
      const b = beamPool[i];
      const c = take(true, b.position, b.direction);
      if (!c) continue;
      // (the pattern's up: square to the axis)
      c.up.copy(b.up).addScaledVector(b.direction, -b.up.dot(b.direction)).normalize();
      c.tint.copy(b.color);
      c.face = WET_ROAD.headFace;
      c.lum = WET_ROAD.headLum;
      c.light = b.intensity * WET_ROAD.heads;
      c.dip = packDip(b.dip, b.kink);
    }
  }
  moving?.(eye, reach, (head, at, facing, color, gain) => {
    const c = take(head, at, facing);
    if (!c) return;
    const lum = Math.max(color.r, color.g, color.b);
    c.tint.copy(color).multiplyScalar(1 / Math.max(lum, 1e-6));
    c.lum = lum * gain;
    if (head) {
      // oncoming traffic: dipped lamps, a pair's half each
      c.up.set(0, 1, 0);
      c.face = WET_ROAD.headFace;
      c.light = 0.5 * HEADLIGHT.intensity * LAMP_SHARE.beam * BEAM.dipLevel * gain * WET_ROAD.heads;
      // (the traffic is cars: their kind's cut-off, `KindTraits.kink`)
      c.dip = packDip(1, KIND_TRAITS.car.kink);
    } else {
      c.face = WET_ROAD.tailFace;
      c.light = (WET_ROAD.tailLight * LAMP_SHARE.image * c.lum * WET_ROAD.tails) / TAIL_DRAWN;
      c.dip = -1;
    }
  });
  const list = sorted;
  list.length = 0;
  for (let i = 0; i < used; i++) list.push(pool[i]);
  list.sort(nearer);
  if (clear) through(list, FILM_VEHICLE_LAMPS, placeOf, eye, clear);
  const last = list.length > FILM_VEHICLE_LAMPS ? list[FILM_VEHICLE_LAMPS].d : reach;
  list.length = Math.min(list.length, FILM_VEHICLE_LAMPS);
  for (const c of list) {
    c.w *= 1 - THREE.MathUtils.smoothstep(c.d, last * 0.8, last);
    if (c.w > 0) c.w *= landClear(eye, c.at, heightAt, 6);
  }
  for (const head of [false, true]) {
    for (const c of list) {
      if (c.head !== head || !(c.w > 0)) continue;
      _c.copy(c.tint);
      put(c.at, c.face, _c, c.light * c.w, c.dir, head ? c.dip : -1, head ? c.up : null, c.lum * c.w);
    }
    if (!head) ends.tails = k;
  }
  ends.heads = k;
}

/** what the list holds now (for a probe) */
export function filmList() {
  return { ...ends, rows: rows.slice(0, ends.heads * 4).map((r) => r.toArray().map((v) => +v.toFixed(3))) };
}
