import * as THREE from 'three';
import type { PMREMGenerator } from 'three/webgpu';
import { BeamLight, KeyLight, NearLight } from './coatGlint';
import { contactFilter, keyBias, keyShadow, tentFilter, type KeyMapFrame, type NearKey } from './keyShadow';
import { cityLightFrom } from './cityLight';
import { FarShade } from './farShade';
import { LampField } from './lampField';
import { LightAtlas } from './lightAtlas';
import { townLightFrom } from './townLight';
import { softbox } from './softbox';
import { spotFilter } from './spotShadow';
import { BEAM_LAYER, CASTER_LAYER, SHADOW_LAYER } from './viewLayers';

/**
 * A vehicle's headlights as a real light (the pooled spots take these values when they are a vehicle's): a pair of
 * main beams (`beamPattern.ts` says where the light goes inside the cone).
 *  - `intensity`: the pair's brightest direction, in the units of the street lamps' candela (`lampField.ts`); a
 *    vehicle's own level is a share of it (`CarVisual`). It falls off with the square of the distance (`decay` 2;
 *    it was 1.4, which lit the far field too much and the near field too little) and ends at `distance`
 *    (three.js' window: 88 % left at 100 m; the shadow map's far plane is there too).
 *  - `angle` / `penumbra`: the cone the pattern lies in (the flood is ±30° wide). `shadow`: the share of that
 *    angle the first spot's shadow map covers (three.js' `focus`): the middle, about what the old cone's map
 *    covered at the same 1024 px; the flood's outer part, a twentieth of the hot spot and less, throws none.
 *  - `color`: a lamp that says nothing of its own (`vehicle/kinds.ts` `LAMP_COLOR` gives a vehicle's).
 *  - `coat`: how much of the light's highlight a clear coat shows (`coatGlint.ts`): the car ahead stands in the
 *    hot spot at a few metres.
 *  - `haze`: the cone of it that glows in the air (`volumetricLights.ts`): what lies outside is too faint there to
 *    be seen, and the pass takes its few steps inside this cone only.
 * A probe can change these on a running game (`game.headlight`).
 */
export const HEADLIGHT = { color: '#fff1dc', intensity: 6500, distance: 200, angle: 1, penumbra: 0.5, decay: 2, shadow: 0.504, coat: 0.12, haze: { angle: 0.4, penumbra: 0.5 } };
/** how much of the garage's and the waiting room's light from above a clear coat shows as a lamp (`coatGlint.ts`): what it shows is `softbox.ts` */
const SHOWROOM_COAT = 0.1;
/** … and it is a soft box of a metre's width, not a point: how far its shadow's edge is spread (texels of its map) */
const SHOWROOM_SOFT = 7;

/**
 * The sun's / moon's shadow map: half the side of the square it covers (m), by the map's size. A texel stays under
 * 8 cm on the two upper settings and 12 cm on `medium` (what it was when the square was 120 m for all of them and
 * centred on the camera, half of it behind the viewer).
 */
export const shadowHalfFor = (mapSize: number) => (mapSize >= 4096 ? 100 : mapSize >= 2048 ? 80 : 60);
/** how far ahead of the camera the square's middle lies, as a share of its half side */
const SHADOW_AHEAD = 0.55;
/** the light stands this far (m) from the square's middle, towards the sun / moon */
const KEY_DISTANCE = 250;
/**
 * The key light's second map (quality ultra): a square of `half` metres to each side round the shown car, whose
 * shadow, and those of the rails and posts beside it, are thrown a few centimetres to a few metres and are sharp there
 * (a texel of the far map is 5 cm). Its middle lies `ahead` metres before the car; without a car, or with one more
 * than `far` metres from the eye, before the eye. (2048 px cost 0.10 ms on a RX 5700 XT, these 0.24 ms: the slit
 * between a boot lid and its wing is a texel wide there, and in the low sun a row of dots on the road behind the car.)
 */
const NEAR_MAP = { size: 4096, half: 15, ahead: 4, far: 80 };

const _f = new THREE.Vector3();
/** a driver's eye against the lamps (m): above them and behind them (`BeamLight.eye`, `LightRig.driverView`) */
const DRIVER_EYE = { up: 0.55, back: 2 };
const _lamps: BeamLamps = { color: new THREE.Color(), bodyUp: new THREE.Vector3(0, 1, 0), near: 0, dip: 0, kink: 0, own: new THREE.Vector2(-1, 0) };

/** what a vehicle says of its lamps besides where they are: the light's colour, the body's up (world, unit), `BeamLight.near`, `BeamLight.dip`, `BeamLight.kink`, `BeamLight.own` */
export interface BeamLamps {
  color: THREE.Color;
  bodyUp: THREE.Vector3;
  near: number;
  dip: number;
  /** (optional for a caller whose lamps dip level) */
  kink?: number;
  /** (optional for a caller that does not care whose lamps these are) */
  own?: THREE.Vector2;
}

/**
 * Something with headlights: fills where the light starts and what it is aimed at (world) and, if it knows them,
 * `lamps` (given as a lamp of `HEADLIGHT.color` on a level body); returns its intensity (0 = dark).
 */
export interface BeamSource {
  headlight(position: THREE.Vector3, target: THREE.Vector3, lamps: BeamLamps): number;
}

/**
 * Every light of the game, made once and never added to, taken from or moved within the scene graph afterwards.
 *
 * The renderer builds each material's shader for the set of lights it is drawn under (their ids, in the order the
 * scene graph gives them, and whether each throws shadows), for the scene's fog object and for the texture that is
 * its reflection environment. Whenever one of those changed — a car with its headlights came or went, the garage's
 * light was added, another course brought its own sun and fog, another time of day a new environment map — every
 * material in view was built again in one frame: 1.2–2.6 s of standing picture at each change of weather, each car
 * shown in the garage, each race start (measured, 11-11). So the set is fixed:
 *  - `key`, `hemi`, `fog`: the sky's light and the haze of whatever course is shown (`Environment` sets their values);
 *    the key's shadow map follows the camera (`aimKey`), and what lies beyond it is `farShade`'s (`render/keyShadow.ts`);
 *  - `lamps`: every street lamp of the course that is shown, as one light (`render/lampField.ts`);
 *  - `vending`: the vending machine's glow (the mountain courses);
 *  - three spots: the first throws shadows (when the quality has headlight shadows) and is the followed car's
 *    headlights, or the light from above in the garage and the waiting room (`showroom`); the others are the
 *    headlights of the cars next in line (`beams`). A car beyond that has its lamps and cones, but lights nothing;
 *  - `envTarget`: the one reflection environment, drawn into again when the time of day or the course changes.
 * A light that is not needed stays in the scene with intensity 0.
 */
export class LightRig {
  readonly group = new THREE.Group();
  readonly key = new KeyLight('#ffffff', 1);
  readonly hemi = new THREE.HemisphereLight('#ffffff', '#000000', 1);
  readonly fog = new THREE.FogExp2('#000000', 0.0005);
  /** the course's fixed light as numbers for the shaders: the lamps' grid and the far shade share one texture */
  readonly atlas: LightAtlas;
  readonly lamps: LampField;
  readonly vending = new NearLight('#e8f4ff', 0, 14, 1.6);
  private readonly spots: BeamLight[] = [];
  /** the first spot is the garage's light from above (set its values on `showroom`), not a car's headlights */
  showroomOn = false;
  /**
   * The vehicle the camera stands for (the race camera following it): what retroreflectors return of its lamps is
   * shown as its driver sees it (`BeamLight.fromEye`). null: as the camera sees it (the title, the replay, a probe).
   */
  driverView: BeamSource | null = null;
  /** the shade beyond the shadow map, and of the land (the course's baked field: `Game.applyTimeOfDay` shows it) */
  readonly farShade: FarShade;
  /** where the key light's shadow map lies: its middle, its two axes, half its side (the shader fades it out at the edge) */
  readonly keyMap = { at: new THREE.Vector3(), x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, 1), half: 60 };
  /** the key light's map round the shown car (`NEAR_MAP`), or null */
  readonly near: NearKey | null = null;
  /** where the shown car is (the game sets it each frame; null: none) */
  readonly shown = { at: new THREE.Vector3(), on: false };
  /** the reflection environment and what draws it (`Environment.buildEnvMap`) */
  envTarget: THREE.RenderTarget | null = null;
  pmrem: PMREMGenerator | null = null;

  constructor(q: { shadows: boolean; shadowMapSize: number; headlightShadows: boolean; contactShadows?: boolean }) {
    this.atlas = new LightAtlas(q.shadows);
    this.farShade = new FarShade(this.atlas);
    cityLightFrom(this.atlas);
    townLightFrom(this.hemi, this.atlas);
    this.group.name = 'lights';
    const key = this.key;
    key.castShadow = q.shadows;
    key.baked = q.shadows ? null : this.farShade;
    key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    const half = (this.keyMap.half = shadowHalfFor(q.shadowMapSize));
    key.shadow.camera.left = -half;
    key.shadow.camera.right = half;
    key.shadow.camera.top = half;
    key.shadow.camera.bottom = -half;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 2 * KEY_DISTANCE + 100;
    // WebGPURenderer's ShadowNode reads filterNode directly. Only the sun/moon have
    // a fixed orthographic scale. The headlamps retain their perspective PCF filter.
    const depth = key.shadow.camera.far - key.shadow.camera.near;
    Object.assign(key.shadow, keyBias(q.shadowMapSize, half, depth), {
      filterNode: q.contactShadows ? contactFilter({ size: q.shadowMapSize, depth, reach: 0.6, look: 10, taps: 14 }, this.keyMap) : tentFilter(q.shadowMapSize),
    });
    this.group.add(key, key.target, this.hemi);
    if (q.shadows && q.contactShadows) {
      const { size, half: h } = NEAR_MAP;
      const map: KeyMapFrame = { at: new THREE.Vector3(), x: this.keyMap.x, y: this.keyMap.y, half: h };
      const shadow = key.shadow.clone();
      shadow.mapSize.set(size, size);
      Object.assign(shadow.camera, { left: -h, right: h, top: h, bottom: -h });
      shadow.camera.layers.enable(SHADOW_LAYER);
      shadow.camera.layers.enable(CASTER_LAYER);
      Object.assign(shadow, keyBias(size, h, depth), { filterNode: contactFilter({ size, depth, reach: 0.35, look: 12, taps: 16 }, map) });
      // (no light: a place in the scene that has a target, as three.js' own cascades are)
      const light = Object.assign(new THREE.Object3D(), { target: new THREE.Object3D(), shadow, castShadow: true });
      light.name = 'key-near';
      this.near = { light, map };
      this.group.add(light, light.target);
    }
    this.group.add(this.vending);
    for (let i = 0; i < 3; i++) {
      const spot = new BeamLight(HEADLIGHT.color, 0, HEADLIGHT.distance, HEADLIGHT.angle, HEADLIGHT.penumbra, HEADLIGHT.decay);
      spot.castShadow = i === 0 && q.headlightShadows;
      spot.shadow.mapSize.set(1024, 1024);
      Object.assign(spot.shadow, { filterNode: spotFilter(1024) });
      spot.shadow.camera.near = 0.5;
      spot.shadow.camera.far = HEADLIGHT.distance;
      // the picture's layer and the vehicles' shadow hulls (`shadowHull.ts`; with a layer of its own the map no
      // longer takes the camera's, which is the picture's alone)
      spot.shadow.camera.layers.enable(CASTER_LAYER);
      spot.shadow.camera.layers.enable(BEAM_LAYER);
      spot.shadow.bias = -0.0006;
      this.spots.push(spot);
      this.group.add(spot, spot.target);
    }
    // (three.js works its lights out in the order they were made. The street lamps are a loop, and whatever a later light still needs is
    // carried through every turn of it, for every pixel: so they are the last)
    this.lamps = new LampField(this.atlas);
    this.group.add(this.lamps);
  }

  /**
   * Per frame: puts the key light, and with it its shadow map, where the camera looks. The square's middle lies
   * ahead of the eye (centred on it, half the map was spent behind the viewer and shadows ended 60 m ahead). The near
   * map goes with the shown car (`shown`).
   * `toLight`: the unit vector towards the sun / moon.
   */
  aimKey(eye: THREE.Vector3, forward: THREE.Vector3, toLight: THREE.Vector3) {
    const { at, x, y, half } = this.keyMap;
    // the map's own axes: those of a camera that looks along the light with +Y up (as the shadow camera does)
    x.set(toLight.z, 0, -toLight.x);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    x.normalize();
    y.crossVectors(toLight, x).normalize();
    _f.set(forward.x, 0, forward.z);
    // (a camera that looks straight down has no ahead)
    const flat = _f.length();
    at.copy(eye);
    if (flat > 1e-3) at.addScaledVector(_f, (Math.min(1, flat * 2) * SHADOW_AHEAD * half) / flat);
    this.layMap(this.keyMap, this.key.shadow.mapSize.x, this.key, this.key.target, toLight);
    const near = this.near;
    if (!near) return;
    const seen = this.shown.on && this.shown.at.distanceTo(eye) < NEAR_MAP.far;
    near.map.at.copy(seen ? this.shown.at : eye);
    if (flat > 1e-3) near.map.at.addScaledVector(_f, (Math.min(1, flat * 2) * (seen ? NEAR_MAP.ahead : SHADOW_AHEAD * near.map.half)) / flat);
    this.layMap(near.map, NEAR_MAP.size, near.light, near.light.target, toLight);
    // (drawn when the light's own is, and only if it is read)
    const { shadow } = near.light;
    const draw = this.key.shadow.autoUpdate && keyShadow.near > 0;
    if (draw && !shadow.autoUpdate) shadow.needsUpdate = true;
    shadow.autoUpdate = draw;
  }

  /** a map's middle to a whole texel of it (one that slides by fractions makes every shadow's edge crawl), and its light over it */
  private layMap({ at, x, y, half }: KeyMapFrame, size: number, light: THREE.Object3D, target: THREE.Object3D, toLight: THREE.Vector3) {
    const texel = (2 * half) / size;
    const u = at.dot(x), v = at.dot(y);
    at.addScaledVector(x, Math.round(u / texel) * texel - u).addScaledVector(y, Math.round(v / texel) * texel - v);
    target.position.copy(at);
    light.position.copy(at).addScaledVector(toLight, KEY_DISTANCE);
  }

  /** the spot that throws shadows, as the garage's light from above while `showroomOn` */
  get showroom() {
    return this.spots[0];
  }

  /**
   * Per frame: the cars whose headlights light the road, the one the camera follows first (it gets the spot that
   * throws shadows, unless the showroom has it).
   */
  beams(sources: readonly (BeamSource | null | undefined)[]) {
    let k = 0;
    softbox.at.w = 0;
    if (this.showroomOn) {
      // (a plain cone, a point: three.js' spot light as the garage sets it)
      const light = this.spots[k++];
      light.pattern = 0;
      light.dip = 0;
      light.kink = 0;
      light.near = 0;
      light.own.set(-1, 0);
      light.fromEye = 0;
      light.coat.gain = SHOWROOM_COAT;
      softbox.at.copy(light.position as unknown as THREE.Vector4).setW(softbox.level);
      light.shadow.focus = 1;
      light.shadow.radius = SHOWROOM_SOFT;
    }
    for (const src of sources) {
      if (k >= this.spots.length) break;
      if (!src) continue;
      const spot = this.spots[k];
      _lamps.color.set(HEADLIGHT.color);
      _lamps.bodyUp.set(0, 1, 0);
      _lamps.near = 0;
      _lamps.dip = 0;
      _lamps.kink = 0;
      _lamps.own!.set(-1, 0);
      const intensity = src.headlight(spot.position, spot.target.position, _lamps);
      if (!(intensity > 0)) continue;
      spot.color.copy(_lamps.color);
      spot.bodyUp.copy(_lamps.bodyUp);
      spot.near = _lamps.near;
      spot.dip = _lamps.dip;
      spot.kink = _lamps.kink ?? 0;
      spot.own.copy(_lamps.own!);
      spot.fromEye = src === this.driverView ? 1 : 0;
      _f.subVectors(spot.target.position, spot.position).normalize();
      spot.eye.copy(spot.position).addScaledVector(spot.bodyUp, DRIVER_EYE.up).addScaledVector(_f, -DRIVER_EYE.back);
      spot.pattern = 1;
      spot.coat.gain = HEADLIGHT.coat;
      spot.shadow.focus = HEADLIGHT.shadow;
      spot.shadow.radius = 1;
      spot.intensity = intensity;
      spot.distance = HEADLIGHT.distance;
      spot.angle = HEADLIGHT.angle;
      spot.penumbra = HEADLIGHT.penumbra;
      spot.decay = HEADLIGHT.decay;
      k++;
    }
    for (; k < this.spots.length; k++) this.spots[k].intensity = 0;
    // a spot that lights nothing does not draw its shadow map either
    const first = this.spots[0];
    first.shadow.autoUpdate = first.intensity > 0;
  }
}
