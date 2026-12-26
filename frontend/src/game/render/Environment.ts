import * as THREE from 'three';
import { aerialPerspective, lightTransmission, setAtmosphere } from './atmosphere';
import { citySites } from './citySites';
import { BAY, DAWN_SUN, RIDGE, dawnSun } from '../track/landforms';
import { MeshBasicNodeMaterial, PMREMGenerator, SpriteNodeMaterial } from 'three/webgpu';
import {
  Fn, cameraPosition, cameraProjectionMatrix, clamp, cos, fract, instancedBufferAttribute, length, max, mix, modelViewMatrix, normalize,
  positionLocal, positionWorld, renderGroup, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { GameRenderer } from './RenderHost';
import { cloudLayer, cloudMap } from './clouds';
import { HEAD, cloudSeaColour } from './cloudSea';
import { showSkyPhoto, type SkyPhotos } from './skyPhoto';
import type { Float, Vec3 } from './tslNoise';
import { SKY, aimSky, photoAir, setSky, skyRadiance, type SkyPreset } from './sky';
import type { TerrainData } from '../track/terrain';
import { rng } from '../util/math';
import { setGrade, type Grade } from './grade';
import { setMetering, type Metering } from './meter';
import { NEAR } from './nearLight';
import { makeGlowTexture } from './textures';
import { ownBuffers } from './threeFixes';
import { waterSurface } from './waterSurface';
import type { FieldLamp } from './lampField';
import type { ShadeScene } from './farShade';
import { showLandscape, surveyLandscape } from './landscape';
import type { LightRig } from './LightRig';

export type TimeOfDay = 'night' | 'rain' | 'dawn';

export interface Preset extends SkyPreset {
  zenith: string;
  /** the horizon (at dawn: towards the sun; `horizonAway` opposite it, `belt` the band above the earth's shadow: `render/sky.ts`) */
  horizon: string;
  /** a town's light on the air: its colour, and its strength over the course's brightest town (× the landform's `cityGlow`) */
  glow: string;
  cityGlow: number;
  fog: string;
  fogDensity: number;
  /** how much the air scatters the lamps' and headlights' light towards the eye, per metre (render/volumetricLights.ts) */
  haze: number;
  keyColor: string;
  keyIntensity: number;
  keyDir: THREE.Vector3;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  /**
   * How much of `hemiSky` / `hemiGround` × `hemiIntensity` the hemisphere light itself gives (0 … 1). Every lit
   * material already takes the sky's light from the reflection environment (three.js adds the PMREM's irradiance
   * to the diffuse sum: the dome as `render/sky.ts` draws it, over the land's light below the horizon), so the
   * hemisphere light on top of it counts the sky twice. 0: the environment alone lights from the sky (dawn, 12-17:
   * with lane B's dome, blue away from the sun, the double count turned sunlit pavement blue-lavender). The nights
   * keep 1: their level (`NIGHT.level`) and grade were chosen by the owner on pictures with both. The preset's
   * values still say what the sky gives (particles, the far land in mirrors, the forest's first pass).
   */
  hemiLight: number;
  stars: number;
  exposure: number;
  /** the look over the tone-mapped picture (render/grade.ts) */
  grade: Grade;
  lampsOn: number;
  cityLights: number;
  sea: string;
  clouds: number;
  cloudColor: string;
  seaOfClouds: number;
  /** 0..1 rain intensity (wet roads, rain streaks, spray, less grip) */
  rain: number;
  /** moon/sun disc visibility */
  disc: number;
  /**
   * 0 a clear sky … 1 closed cloud. Under closed cloud nothing throws a shadow: the key light's shadow map is
   * neither drawn nor read (`render/keyShadow.ts` `keyMap`), and what the moon gives is part of the sky's light
   * (the preset says so itself: `keyIntensity` 0, the hemisphere's raised).
   */
  overcast: number;
  /**
   * 1: a night. `keyIntensity` and `hemiIntensity` are then what the moon and the night sky gave up to v3.4.1
   * (`NIGHT.level` 1), and the land gets `NIGHT.level` of them.
   */
  night: number;
}

/**
 * How bright the land is by night (the presets with `night`): the share of v3.4.1's moon and sky light that is left.
 *
 * At 1 the moon (1.5) and the sky (1.15) put about 0.4 units on level ground against some 17 under a street lamp.
 * That is no more than a full moon's share, but this picture's tone curve keeps six stops under the lamps well in
 * sight, as a long exposure would: every hill, tree and roof was seen in blue, foliage pale as frost, "day for
 * night" (the critics of 12-15, on every course). A camera exposed for sodium lamps gives the land outside the
 * pools as near-black shapes against a slightly lighter sky. So the level is chosen on pictures, not by photometry:
 * the owner chose 0.5 on 12-16 from a strip at 1 / 0.5 / 0.25 / 0.1 (0.25 was the first proposal: the land a dark
 * shape that still had its form; at 0.5 hills and trees keep more of it and the headlights still carry the road).
 * The sky dome keeps its own brightness (it is the lighter ground the land is read against), the fog its colour
 * (far land fades into that sky).
 *
 * One number, live for a probe: `game.nightLevel = 0.25` applies it at once (`Game.nightLevel`). The owner's
 * (docs/QUALITY_PLAN.md §6): change it only on the owner's word.
 */
export const NIGHT = { level: 0.5 };

/**
 * The exposure (`meter.ts`). By day the preset's own is right for an open road in the sun and in its own shade; between houses the
 * light is a stop and more less, and the picture is taken that much longer. By night it is right for the passes, whose road is
 * dark outside its lamps' pools, and is never lengthened (the owner's night stays as dark as it is); among shops and signs
 * it goes shorter, so that they and not the road are what is light. In the town (`town`, by night) it goes up to three quarters of a stop
 * longer as well: an office quarter's avenue under a few cut-off lamps came out black but for the lit windows and the red of one's own
 * brake lamps on the road, where every photograph of such a street has a grey road. By day white paint and a wall in the sun are white (`open`): on
 * photographs of streets the lightest hundredth of the picture stands at 244 to 254 of 255, ours was at 216.
 */
export const METERING: Record<'day' | 'night' | 'town', Metering> = {
  day: { even: -2.45, share: 0.6, least: 0.8, most: 2.7, open: 1.4 },
  night: { even: -5, share: 0.5, least: 0.58, most: 1, open: 0.9 },
  town: { even: -5, share: 0.5, least: 0.58, most: 1.7, open: 0.9 },
};

export const PRESETS: Record<TimeOfDay, Preset> = {
  // (the night's and the rain's colours: as light as they were, and no longer blue. Moonlight is sunlight sent back by grey rock, and a town's
  // light on cloud and haze is warm: on photographs of unlit roads by night the asphalt is (14, 13, 18) to (24, 31, 40) of 255, on ours it was (13, 23, 46)
  // and the haze over the hills (0, 18, 53), the "day for night" of old films. The sky gave five times as much blue as red, 12-26)
  night: {
    zenith: '#020306',
    horizon: '#181b24',
    // (a saturated '#ff8c42' over 120 degrees of the horizon until 12-16: under the night's grade a red band, a sunset
    // that stood in every direction; a town's glow on a photograph is a pale dull warm dome over that town)
    glow: '#c8a088',
    // (a town 2.5 km off: a few degrees of warm air over it, as faint as on a photograph exposed for the road's lamps)
    cityGlow: 0.4,
    glowHeight: 400,
    glowReach: 25000,
    fog: '#1a1d26',
    fogDensity: 0.00038,
    // (0.005 until 12-16: with the land at a quarter every lamp carried an orange cone of fog that hid the hills
    // behind it; at 0.002 a clear night's lamp keeps a small halo. The rain keeps its cones.)
    haze: 0.002,
    keyColor: '#b8c0dc',
    keyIntensity: 1.5,
    keyDir: new THREE.Vector3(0.38, 0.5, 0.78).normalize(),
    hemiSky: '#4d5569',
    hemiGround: '#17181a',
    hemiIntensity: 1.15,
    hemiLight: 1,
    stars: 1,
    exposure: 1.15,
    // (contrast 1.32 until 12-16: at the night level 0.5 its toe put 57 % of an unlit Oboro frame at or under 12 of
    // 255. The owner chose 1.15 on 12-16 from a strip at 1.32 / 1.24 / 1.15, the rain's own value: the land's shapes
    // stay above what a display separates, the lit road hardly moves. The owner's: change it only on the owner's word.)
    grade: { contrast: 1.15, saturation: 1.12, shadows: '#000103', highlights: '#0a0500' },
    lampsOn: 1,
    cityLights: 1,
    sea: '#0b0f15',
    clouds: 0.35,
    cloudColor: '#2f323c',
    seaOfClouds: 0,
    rain: 0,
    disc: 1,
    overcast: 0,
    night: 1,
  },
  rain: {
    zenith: '#07080a',
    horizon: '#202227',
    // (the towns' light as low cloud over them shows it: the sodium and warm-white lamps of a coast town, orange. It
    // was '#c09078' at 0.25 until 12-17: over the fog's blue a plum sky, darker than the clear night's over the town)
    glow: '#cc8a50',
    // (0.85 until 12-16: a dusk sky's orange band at the horizon, over land that has no light with a direction)
    cityGlow: 0.42,
    // (the air a town lights is seen higher through rain; the rain between dims a far town's, on the air and on the
    // cloud base over it alike)
    glowHeight: 600,
    glowReach: 5000,
    fog: '#181a1e',
    // (0.0011 until v3.4.1: land 780 m away kept half its contrast, in rain. Now a third is left at 500 m and nothing
    // at 1 km. `haze` controls local scattering by lamps. Both use the height profile in atmosphere.ts.)
    fogDensity: 0.0022,
    haze: 0.008,
    keyColor: '#8fa3c8',
    // The moon is behind closed cloud: no light with a direction, no shadow, no image of it in the wet road. What
    // it gave level ground as a light of 0.5 (it was that until v3.4.1, with a sharp shadow) comes from the whole
    // sky instead: the hemisphere was 0.95 and gives level ground as much as the two gave together.
    keyIntensity: 0,
    keyDir: new THREE.Vector3(0.38, 0.5, 0.78).normalize(),
    hemiSky: '#42454f',
    hemiGround: '#141516',
    hemiIntensity: 2.4,
    hemiLight: 1,
    stars: 0,
    exposure: 1.2,
    // (contrast 1.3 until 12-16: with the land at the night's level the curve's toe put 36–71 % of an unlit frame
    // at or under 12 of 255; a softer toe keeps the shapes that are in the picture above what a display separates)
    grade: { contrast: 1.15, saturation: 1.08, shadows: '#000103', highlights: '#080400' },
    lampsOn: 1,
    cityLights: 0.8,
    sea: '#080b0e',
    clouds: 1,
    // (the deck's own light where no town lights it: '#1c2433' until 12-16 drew a navy sky brighter than the clear
    // night's, now about the haze's own, a little greyer)
    cloudColor: '#18191c',
    seaOfClouds: 0,
    rain: 1,
    disc: 0,
    overcast: 1,
    night: 1,
  },
  dawn: {
    zenith: '#3a68a4',
    // (one '#f4b37f' all round until 12-16, mixed with the zenith's blue by height alone: a mauve sky in every direction)
    horizon: '#f2c89a',
    horizonAway: '#a9b4c6',
    belt: '#d09ca0',
    glow: '#ffb27a',
    cityGlow: 0.0,
    glowHeight: 700,
    glowReach: 25000,
    fog: '#b7a7a6',
    fogDensity: 0.00032,
    haze: 0.003,
    // ('#ffbf80' until 12-25: beside photographs of roads in the first hour of sun ours was pink. Sunlit asphalt there has
    // a fifth more red than green and a quarter less blue; with the sky's blue on it ours had as much blue as green.)
    keyColor: '#ffd69c',
    // (2.6 until 12-17, set against a sky counted twice: the hemisphere light over the environment's irradiance,
    // and a dome orange all round. With the sky's light counted once (`hemiLight` 0) the sun gave level ground half
    // the sky's light: a sunlit apron was 1.1× its shade. Under a clear sky 9 degrees up the sun gives level ground
    // about as much as the whole sky or more, so sunlit asphalt and concrete are warm and their shade is blue. At 3.9
    // Edwards' sunlit apron (shots.cjs 00) is (89,85,99), B - R +10, against +8 before wave 1 and +25 with the sky
    // counted twice under the new dome; the sunlit road of the passes is warmer than before, its shade stays blue.)
    keyIntensity: 3.3,
    keyDir: new THREE.Vector3(...DAWN_SUN).normalize(),
    hemiSky: '#9cb6d6',
    hemiGround: '#3d3427',
    hemiIntensity: 0.9,
    hemiLight: 0,
    stars: 0,
    exposure: 0.95,
    grade: { contrast: 1.25, saturation: 1.1, shadows: '#000308', highlights: '#0a0600' },
    lampsOn: 0.15,
    cityLights: 0.0,
    sea: '#3b5470',
    clouds: 0.5,
    // (the clouds' bodies; the sun's light on them comes from the side towards it: `render/sky.ts`)
    cloudColor: '#b9b6c2',
    seaOfClouds: 1,
    rain: 0,
    disc: 1,
    overcast: 0,
    night: 0,
  },
};

/** A copy of a preset with the moon's and the sky's light at the night's level (a day's preset: as it is). */
export function atNightLevel(preset: Preset, level = NIGHT.level): Preset {
  const share = 1 + (level - 1) * preset.night;
  return { ...preset, keyIntensity: preset.keyIntensity * share, hemiIntensity: preset.hemiIntensity * share };
}

/**
 * What the sky's light on the land by day is multiplied by (`buildEnvMap`: the diffuse light and what is rough; not the sky itself nor what mirrors it
 * sharply). The dome is all that map knows; in a street half of what lights the shade is sunlit walls, on a mountain road the sunlit slope across the valley, and
 * a camera's white balance takes its part: shaded asphalt has a B/R of 0.64 to 1.2 on photographs, and had 1.24 to 1.57 in eighteen of our eighteen views.
 * Live: `game.skylight.day.set(…)`, then the time of day again.
 */
export const SKYLIGHT = { day: new THREE.Color(1.14, 1.0, 0.72) };
const skylight = (uniform(new THREE.Color(1, 1, 1)) as unknown as { setGroup(g: unknown): Vec3 & { value: THREE.Color } }).setGroup(renderGroup);

/** land beside the road, seen from afar: what it gives back of the light on it (albedo / π) */
export const LAND = 0.12 / Math.PI;
const _key = new THREE.Color();
/**
 * The light on level ground from the sky and the sun or moon (irradiance), for what stands in for the ground in a
 * mirror image (the reflection environment here, the cars' glass and coat in `carSurface.ts`): one number for both.
 */
export function groundLight(p: Preset, out: THREE.Color) {
  out.set(p.hemiSky).multiplyScalar(p.hemiIntensity);
  // (the sun or moon on level ground; some of the ground a car mirrors lies in a shadow)
  return out.add(_key.set(p.keyColor).multiplyScalar(p.keyIntensity * Math.max(p.keyDir.y, 0) * 0.7));
}

const NO_AHEAD = new THREE.Vector3();

/**
 * The sky dome: `render/sky.ts` draws it. It is drawn after every opaque thing, at the far plane, with the depth
 * test: only what is left of the sky is shaded (it was drawn first, under everything, and so shaded for the whole
 * picture). It writes no depth (the passes that read the depth take 1 as the sky) and leaves its motion vectors as
 * before (the upscaler's velocity is worked out from the sphere's own vertices, not from this clip position).
 */
function skyMaterial(detail: number) {
  const mat = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
  mat.map = cloudMap();
  mat.colorNode = Fn(() => vec4(skyRadiance(normalize(positionLocal), detail).mul(skylight), 1))();
  // (z = w: on the far plane whatever the dome's size and the camera's far; land beyond the dome's 9 km stays in front)
  mat.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1))).toVar();
    return vec4(clip.xy, clip.w, clip.w);
  })();
  return mat;
}

export interface EnvironmentRig {
  group: THREE.Group;
  sky: THREE.Mesh;
  key: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  city: THREE.Object3D;
  sea: THREE.Mesh;
  cloudSea: THREE.Mesh;
  preset: Preset;
  apply(tod: TimeOfDay, scene: THREE.Scene, renderer: GameRenderer): void;
  /** `ahead`: where the camera at `focus` looks (the shadow map is laid out in front of it) */
  update(time: number, focus: THREE.Vector3, ahead?: THREE.Vector3): void;
  /** draws the reflection environment of the time of day last applied into the game's one target, and returns it */
  buildEnvMap(renderer: GameRenderer): THREE.Texture;
  /** frees what the reflection environment was drawn from */
  dispose(): void;
  /**
   * `true`: the parts that only some times of day show (the sea of clouds, the city's lights) are in the scene
   * whatever the time, so that a compile behind the loading screen builds their shaders too; `false`: as the time of
   * day last applied has them. (A compile leaves out what is hidden: the first change to dawn built the sea of
   * clouds in the frame that first showed it.)
   */
  holdParts(on: boolean): void;
}

export function buildEnvironment(terrain: TerrainData, lights: LightRig, detail: number, shading: ShadeScene | null, lakefront: FieldLamp[] = [], photos: SkyPhotos = { dawn: null, night: null }): EnvironmentRig {
  const group = new THREE.Group();
  group.name = 'environment';

  // what the reflection environment is drawn from (made when first needed, then kept)
  let envScene: { scene: THREE.Scene; groundMat: THREE.MeshBasicMaterial } | null = null;

  // ---- sky dome (after every opaque thing, before the see-through ones: `skyMaterial`)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), skyMaterial(detail));
  sky.frustumCulled = false;
  sky.renderOrder = 1;
  group.add(sky);

  // ---- lights and haze: the game's one set (render/LightRig.ts), given this course's values by `apply`
  const { key, hemi, fog } = lights;

  // ---- sea
  const lf = terrain.landform;
  const relief = detail && shading ? surveyLandscape(shading) : null;
  const wdef = lf.water ?? { x: 0, z: 0, w: 1, d: 1 };
  const surface = lf.waterLevel !== null ? waterSurface(detail, wdef.w > 20000, lf.cities.some((c) => c.built), lakefront) : null;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(wdef.w, wdef.d).rotateX(-Math.PI / 2), surface?.material ?? new THREE.MeshBasicMaterial());
  sea.position.set(wdef.x, (lf.waterLevel ?? -1000) + 0.2, wdef.z);
  sea.visible = lf.waterLevel !== null;
  sea.receiveShadow = false;
  group.add(sea);

  // ---- sea of clouds (dawn): a coarse heightmap lets the layer thin out softly where
  // the mountainside rises into it instead of cutting hard lines across the slopes
  const HM = 256, hx0 = terrain.far.x0, hz0 = terrain.far.z0, hSpan = Math.max(terrain.far.nx, terrain.far.nz) * terrain.far.cell;
  const hData = new Float32Array(HM * HM);
  for (let j = 0; j < HM; j++)
    for (let i = 0; i < HM; i++) hData[j * HM + i] = terrain.heightAt(hx0 + (i / (HM - 1)) * hSpan, hz0 + (j / (HM - 1)) * hSpan);
  // half floats are linearly filterable on every WebGL2 device (full floats need an extension)
  const hHalf = new Uint16Array(hData.length);
  for (let k = 0; k < hData.length; k++) hHalf[k] = THREE.DataUtils.toHalfFloat(hData[k]);
  const heightTex = new THREE.DataTexture(hHalf, HM, HM, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = THREE.LinearFilter;
  heightTex.minFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;
  const cloudU = {
    uColor: uniform(new THREE.Color('#fff0e6')), uShade: uniform(new THREE.Color('#737f9a')),
    uHeightBox: uniform(new THREE.Vector3(hx0, hz0, hSpan)), uLayer: uniform(lf.cloudLevel),
  };
  const cloudMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  // a wide soft layer: nothing in it for the upscaler to keep from the current frame (RenderHost `surfaceReactive`)
  cloudMat.userData.reactive = 0;
  // Keep both textures visible to the course cache and to disposeWorld.
  cloudMat.map = heightTex;
  // (with a shape of its own at quality ultra)
  const billows = detail > 2;
  if (billows) cloudMat.colorNode = cloudSeaColour({ ground: heightTex, box: cloudU.uHeightBox, level: cloudU.uLayer, lit: uniform(new THREE.Color('#ffe2c4')).mul(0.95), shade: uniform(new THREE.Color('#7f8aa3')) }) as never;
  else cloudMat.colorNode = Fn(() => {
    const wp = positionWorld;
    const p = wp.xz.div(2950).add(vec2(SKY.time.mul(0.0008), SKY.time.mul(0.00036)));
    const bank = cloudLayer(p.add(SKY.cloudOrigin), SKY.keyDir.xz, SKY.time);
    const huv = wp.xz.sub(cloudU.uHeightBox.xy).div(cloudU.uHeightBox.z);
    const ground = texture(heightTex, huv).r;
    // Clear the rising land and thin the banks close to the viewer crossing their altitude.
    const distance = length(cameraPosition.sub(wp));
    const density = smoothstep(0.29, 0.56, bank.density)
      .mul(smoothstep(-5, 46, cloudU.uLayer.sub(ground))).mul(smoothstep(28, 145, distance))
      .mul(smoothstep(1900, 4700, distance).oneMinus());
    const light = bank.exposed.mul(0.56).add(bank.top.mul(0.38));
    return vec4(mix(cloudU.uShade, cloudU.uColor, light), density);
  })();
  const cloudSea = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000, 1, 1).rotateX(-Math.PI / 2), cloudMat);
  cloudSea.position.set(terrain.near.x0 + (terrain.near.nx * terrain.near.cell) / 2, lf.cloudLevel + (billows ? HEAD : 0), terrain.near.z0 + (terrain.near.nz * terrain.near.cell) / 2);
  cloudSea.renderOrder = 2;
  group.add(cloudSea);

  // ---- city lights
  const cityLights = buildCityLights(terrain);
  const city = cityLights.object;
  group.add(city);

  const rig: EnvironmentRig = {
    group,
    sky,
    key,
    hemi,
    fog,
    city,
    sea,
    cloudSea,
    preset: PRESETS.night,
    apply(tod, scene, renderer) {
      // (whoever reads the preset afterwards reads the night's own level: the cars' mirror images, the reflection environment)
      const p = atNightLevel({ ...PRESETS[tod], ...lf.looks?.[tod] });
      if (!p.overcast) p.fogDensity *= lf.clearAir ?? 1;
      p.keyDir = new THREE.Vector3(...(tod === 'dawn' ? dawnSun(lf) : lf.moonDir)).normalize();
      rig.preset = p;
      SKY.cloudOrigin.value.set(...lf.cloudOrigin);
      setSky(p, tod === 'dawn', lf.cities, lf.cityGlow ?? 1, (x, z) => terrain.heightAt(x, z));
      showSkyPhoto(tod === 'rain' ? null : photos[tod], p.keyDir, tod === 'dawn');
      // (the reflection environment is drawn from the dome as it stands from the camera now)
      aimSky(sky.position);
      key.color.set(p.keyColor);
      key.intensity = p.keyIntensity;
      hemi.color.set(p.hemiSky);
      hemi.groundColor.set(p.hemiGround);
      hemi.intensity = p.hemiIntensity * p.hemiLight;
      // (what the sky gives, whether the light carries it or not: the forest's first pass is coloured by it)
      hemi.userData.sky = p.hemiIntensity;
      fog.color.set(p.fog);
      fog.density = p.fogDensity;
      scene.fog = fog;
      scene.fogNode = aerialPerspective;
      setAtmosphere(p, lf.cloudLevel);
      photoAir(tod === 'dawn' ? photos.dawn?.air : null);
      renderer.toneMappingExposure = p.exposure;
      setGrade(p.grade);
      setMetering(METERING[p.night ? 'night' : 'day']);
      NEAR.lamps.value = p.night ? 1 : 0.1;
      showLandscape(relief);
      if (surface) {
        surface.scatter.value.set(p.sea).multiplyScalar(p.night ? 0.45 : 0.6);
        surface.lamps.value = p.lampsOn;
        groundLight(p, surface.land.value).multiplyScalar(LAND);
      }
      cityLights.uniforms.uIntensity.value = p.cityLights;
      city.visible = p.cityLights > 0;
      cloudSea.visible = p.seaOfClouds > 0;
    },
    update(time, focus, ahead = NO_AHEAD) {
      sky.position.copy(focus);
      aimSky(focus, time);
      cityLights.uniforms.uTime.value = time;
      // the shadow map goes with the camera
      lights.aimKey(focus, ahead, rig.preset.keyDir);
    },
    buildEnvMap(renderer) {
      // Environment for reflections: the sky over level ground, drawn into the game's one target (the texture stays
      // the same object: a new one would have every material's shader built again).
      // Up to v3.4.1 it also carried a ring of 14 warm panels standing in for roadside lamps, on every stretch,
      // lamps or none: more orange light than the whole night sky gives, orange patches in every wet road and
      // puddle, and by day 14 dim brown rectangles in every coat. The real lamps reach glossy things by themselves
      // (the lamp field's highlight on every material, their images in the cars' coat and glass), so the ring went:
      // first at medium and up, on 12-16 at quality low too (its plain cars keep the lamp field's highlight under a
      // lamp; the ring had put orange patches on the wet road of every unlit stretch there).
      // (Nothing stands in for it: a wet road mirrors a lamp as far as the lamp field reaches, `LAMP_REACH`.)
      if (!envScene) {
        const scene = new THREE.Scene();
        // (the dome's vertex node puts it on the far plane, so its size does not matter here: on the WebGL 2 backend the
        // generator's camera keeps its own far plane, 2 km, and up to 12-16 the dome was drawn at a tenth of its size
        // for that; its colour is by direction only)
        const skyClone = new THREE.Mesh(sky.geometry, sky.material);
        scene.add(skyClone);
        const groundMat = new THREE.MeshBasicMaterial();
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), groundMat);
        ground.position.y = -20;
        scene.add(ground);
        envScene = { scene, groundMat };
      }
      // the ground is what level land sends back of the sky's and the sun's or moon's light (it was a colour picked
      // by hand, `hemiGround`: lit by nothing, and brighter than the night's land once the night is dark)
      groundLight(rig.preset, envScene.groundMat.color).multiplyScalar(LAND);
      lights.pmrem ??= new PMREMGenerator(renderer);
      // (while shaders are compiled the renderer keeps the scene pass' three outputs between frames, `RenderHost.aim`:
      // a time of day set just then, a race's start, built this map's shaders for outputs its target does not have)
      const outputs = renderer.getMRT();
      renderer.setMRT(null);
      if (!rig.preset.night) skylight.value.copy(SKYLIGHT.day);
      lights.envTarget = lights.pmrem.fromScene(envScene.scene, 0.02, 1, 12000, lights.envTarget ? { renderTarget: lights.envTarget } : {});
      skylight.value.setRGB(1, 1, 1);
      renderer.setMRT(outputs);
      return lights.envTarget.texture;
    },
    holdParts(on) {
      city.visible = on || rig.preset.cityLights > 0;
      cloudSea.visible = on || rig.preset.seaOfClouds > 0;
    },
    dispose() {
      if (!envScene) return;
      envScene.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        // (the sky's own geometry and material go with the course's group)
        if (m.isMesh && m.geometry !== sky.geometry) m.geometry.dispose();
      });
      envScene.groundMat.dispose();
      envScene = null;
    },
  };
  return rig;
}

/** Thousands of glowing points: streets, homes, downtown towers, harbour, traffic. */
function buildCityLights(terrain: TerrainData) {
  const lf = terrain.landform;
  const r = rng(99);
  const pos: number[] = [], col: number[] = [], size: number[] = [], anim: number[] = [];
  const c = new THREE.Color();
  const push = (x: number, y: number, z: number, color: THREE.Color, s: number, a = 0) => {
    pos.push(x, y, z);
    col.push(color.r, color.g, color.b);
    size.push(s);
    anim.push(a);
  };
  const sodium = new THREE.Color('#ff9a3c'), warm = new THREE.Color('#ffd29a'), cool = new THREE.Color('#d6e6ff');
  const green = new THREE.Color('#9dffc8'), red = new THREE.Color('#ff2a1a'), neon = [new THREE.Color('#ff4fb0'), new THREE.Color('#4fd0ff'), new THREE.Color('#ffe14f')];
  const water = lf.waterLevel;
  const ground = (x: number, z: number) => Math.max(terrain.heightAt(x, z), water ?? -1e9) + 1.5;
  // Keep the course clear. Nearby houses and fixtures carry their own lights.
  const dry = (x: number, z: number) => terrain.roadDistAt(x, z) > 35 && (water === null || terrain.heightAt(x, z) > water + 1.2);
  // keep lights off steep mountainsides
  const flat = (x: number, z: number) =>
    Math.abs(terrain.heightAt(x + 8, z) - terrain.heightAt(x - 8, z)) + Math.abs(terrain.heightAt(x, z + 8) - terrain.heightAt(x, z - 8)) < 9;

  for (const city of lf.cities) {
    if (city.built) continue; // the lens sees the actual hotel windows, lit signs and streets
    const ca = Math.cos(city.angle), sa = Math.sin(city.angle);
    const inside = (ax: number, az: number) => (ax / city.rx) ** 2 + (az / city.rz) ** 2 < 1;
    const toWorld = (ax: number, az: number) => [city.x + ax * ca - az * sa, city.z + ax * sa + az * ca] as const;
    const sites = lf === BAY || lf === RIDGE ? citySites(terrain, city) : null;
    // street grid
    const span = Math.max(city.rx, city.rz);
    for (let g = -span; g <= span; g += 110) {
      for (let t = -span; t <= span; t += 16) {
        for (const [ax, az] of [[g, t], [t, g * 0.45]] as const) {
          if (!inside(ax, az) || r() < 0.15) continue;
          const [x, z] = toWorld(ax, az);
          if (!dry(x, z) || !flat(x, z)) continue;
          if (sites) {
            const pt = sites.street(x, z, ax, az);
            push(pt.x, pt.y, pt.z, sodium, 2.6);
          } else push(x, ground(x, z), z, sodium, 2.6);
        }
      }
    }
    // homes and buildings: density falls off from the centre
    const count = Math.round(26000 * city.density);
    for (let k = 0; k < count; k++) {
      const ax = (r() * 2 - 1) * city.rx, az = (r() * 2 - 1) * city.rz;
      if (!inside(ax, az)) continue;
      let [x, z] = toWorld(ax, az);
      if (!dry(x, z) || !flat(x, z)) continue;
      const d = Math.hypot(ax / city.rx, az / city.rz);
      if (r() > Math.exp(-d * 2.6) + 0.1) continue;
      const pick = r();
      c.copy(pick < 0.55 ? warm : pick < 0.85 ? cool : green).multiplyScalar(0.6 + r() * 0.6);
      // A small settlement has low buildings. Previously a single line of hotel windows could hang
      // 70 metres above the finish, just as high as the tallest tower in the bay city.
      const towerH = d < 0.2 && r() < 0.35 * city.downtown ? r() * 70 * city.downtown ** 2 : 0;
      let y: number;
      if (sites && !towerH) ({ x, y, z } = sites.window(x, z));
      else y = ground(x, z) + towerH;
      push(x, y, z, c, 1.6 + r());
      if (towerH > 20) {
        const first = pos.length - 3;
        for (let h = 6; h < towerH; h += 4 + r() * 4) push(x + (r() - 0.5) * 6, ground(x, z) + h, z + (r() - 0.5) * 6, c, 1.4);
        if (lf === BAY) sites?.facade(pos, first);
        if (towerH > 50) push(x, y + 3, z, red, 3, 2);
      }
      if (d < 0.15 && r() < 0.04 * city.downtown) push(x, y + 2, z, neon[Math.floor(r() * 3)], 3.2);
    }
  }
  const coast = lf.features.coast;
  if (coast) {
    // Harbour lamps follow the coast on dry land. The old traffic moved along x alone, straight off
    // the winding shoreline and into open water. Actual moving traffic has its own road and lights.
    for (let x = -3000; x < 4500; x += 9) {
      const z = coast(x) - 40;
      if (dry(x, z) && flat(x, z) && r() > 0.22) push(x, ground(x, z) + 3, z, sodium, 2.4);
    }
    if (lf.features.ships) {
      for (let i = 0; i < 18; i++) {
        const x = -1500 + r() * 5000, z = coast(x) + 300 + r() * 2500;
        push(x, 4, z, warm, 3.2);
        // a side light, steady as ships' navigation lights are: red on the port side, green on the starboard
        // (from the shore a ship shows one of the two; the red used to blink like a beacon)
        push(x + 8, 6, z, i % 2 ? red : new THREE.Color('#38e07a'), 2.4);
      }
    }
  }
  const fw = lf.features.ferrisWheel;
  if (fw) {
    for (let i = 0; i < 64; i++) push(fw[0], 45, fw[1], neon[i % 3], 3.2, 3 + i / 64);
  }
  // antenna towers carry blinking aviation lights (the wind turbines' are their own: render/beacons.ts)
  for (const [x, z] of lf.features.towers) {
    const y = terrain.heightAt(x, z);
    for (let h = 0; h < 4; h++) push(x, y + 15 + h * 18, z, red, 3.8, 2);
  }

  // one camera-facing quad per light (WebGPU has no sized points): the position, colour, size and animation kind
  // of each are per-instance attributes
  const n = size.length;
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(pos), 3), 'vec3') as unknown as Vec3;
  const aCol = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(col), 3), 'vec3') as unknown as Vec3;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(size), 1), 'float') as unknown as Float;
  const aAnim = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(anim), 1), 'float') as unknown as Float;
  const uniforms = { uTime: uniform(0), uIntensity: uniform(1), uFerris: uniform(new THREE.Vector3(fw?.[0] ?? 0, 45, fw?.[1] ?? 0)) };
  const glow = makeGlowTexture();
  const mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  mat.map = glow;
  // ferris wheel gondolas go round (anim ≥ 3)
  const wheelA = aAnim.sub(3).mul(6.2831).add(uniforms.uTime.mul(0.05));
  const onWheel = uniforms.uFerris.add(vec3(cos(wheelA), sin(wheelA), 0).mul(35));
  const p = select(aAnim.greaterThanEqual(3), onWheel, aPos);
  // aviation lights blink (2 ≤ anim < 3)
  const blink = select(aAnim.greaterThanEqual(2).and(aAnim.lessThan(3)), step(0.5, fract(uniforms.uTime.mul(0.5).add(aPos.x.mul(0.01)))), 1);
  const dist = modelViewMatrix.mul(vec4(p, 1)).z.negate();
  // 1 / tan(half the vertical field of view)
  const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
  mat.positionNode = p;
  // sized in pixels of a 1080-line screen (1.2–18 px), whatever the distance and the drawing resolution
  mat.sizeAttenuation = false;
  mat.scaleNode = clamp(aSize.mul(900).div(max(dist, 1)), 1.2, 18).div(1080).mul(2).div(projY);
  // Extinction belongs to the source. A distant lamp has no minimum brightness through a kilometre of rain.
  const range = length(p.sub(cameraPosition));
  const visible = lightTransmission(p).mul(smoothstep(110, 310, range)).mul(blink).mul(uniforms.uIntensity);
  mat.colorNode = varying(aCol.mul(visible).mul(1.95)).mul(texture(glow, uv()).r);
  const pts = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial);
  pts.count = n;
  pts.frustumCulled = false;
  pts.name = 'city';
  ownBuffers(pts, aPos, aCol, aSize, aAnim);
  return { object: pts, uniforms };
}
