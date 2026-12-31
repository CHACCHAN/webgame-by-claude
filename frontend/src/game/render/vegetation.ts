import { FIXED_VIEW, IMPOSTOR_STRIDE, MAX_VARIANTS, SMALL_STEP, STRIDE, forestInstances, shadowForests, type Chunk } from './forestInstances';
import * as THREE from 'three';
import { LeafMaterial, ThinLeafMaterial } from './dielectric';
import { cityCrownAt } from './cityLight';
import { DRAW_ORDER, FOREST } from './drawOrder';
import { shadedBefore } from './farAir';
import type { FarShade } from './farShade';
import { bakedShade } from './keyShadow';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, atan, attribute, cameraViewMatrix, cameraWorldMatrix, cos, cross, exp, exp2, float, floor, fract, fwidth, lights, max, mix, normalLocal, normalViewGeometry, positionGeometry, positionLocal, positionPrevious,
  positionView, positionWorld, renderGroup, screenCoordinate, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { gathering, grain } from './grain';
import { clearing } from './instancing';
import { SHADOW_LAYER } from './viewLayers';
import { dice, layerOf, naturePhotos, photoOnLand, type NatureLayer } from './naturePhotos';
import { probing, standIn, whileProbing } from './reflectionProbe';
import { sceneTextureBias } from './sceneUpscale';
import { asset } from '../../files';

/**
 * The vegetation: trees, bushes, undergrowth and rocks from our own Blender models (tools/blender/nature →
 * public/models/nature/<id>.glb, `.lite.glb` for medium, `.low.glb` for low foliage), drawn instanced.
 *
 * A species is one texture pair (twig and bough sprites over a band of bark: one material draws the whole tree) and,
 * per shape variant, three meshes (lod0: boughs and twig cards, lod1: bough cards, lod2: a few big cards) plus an
 * impostor (eight views around the tree). `Forest` keeps every tree in chunks and gives each level the chunks in
 * its range; inside a level every tree decides for itself in the shader (distance to the viewer), and where two
 * levels meet they swap through a dither in the cutout mask over some metres: no pop, no alpha blending, and the
 * temporal upscaler sees opaque pixels with true motion vectors. The impostors are one static mesh per species
 * holding every tree; the near ones draw at no size.
 *
 * Draw calls: one per variant and level that has trees in range, one per species for the impostors, and one per
 * variant in the moon's / sun's shadow map only (the lod2 mesh on `SHADOW_LAYER`: the detailed levels throw none).
 *
 * What the forest costs is the pixels, not the triangles (measured on the RX 5700 XT: hiding the 2.4 million
 * triangles of the nearest level changed nothing, the trees behind them were shaded instead): cards over cards,
 * each pixel lit by every light of the scene. So the vegetation is drawn before everything else (but the
 * vehicles; the lit passes after the road and the land: `drawOrder.ts`) and from the viewer outwards (`renderOrder`
 * by level, the plants of a level nearest first, the impostors by their distance from the road, where the viewer
 * is), which lets the depth test throw the hidden layers away unshaded; the far
 * levels take no shadows, the impostors only the sun / moon and the sky; and only the plants that stand near the
 * road throw shadows (`Planted.casts`). Each tree casts from one side of a closed hull with the gaps
 * in the crown taken from the impostor atlas. A shadow map full of cutout cards cost 10 ms.
 *
 * And the trees are drawn twice (`ForestOptions.prepass`). A fragment that the cutout throws away still runs its
 * whole shader (WebGPU's `discard` only marks it), so every transparent corner of every card in front of a leaf paid
 * for the scene's twelve lights: 5.6 ms of a 11 ms scene. The first pass draws the cutout with the leaf's colour under
 * the sky's light alone (cheap, and it writes the depth and the motion vectors); the second draws the same triangles
 * lit, without a cutout, where the depth is equal: exactly the pixels that are seen. Where a driver rounds the two
 * shaders' depths differently a pixel keeps the first pass' flat colour: no holes.
 *
 * The free mode's town (`city/trees.ts`) draws its street trees with the same meshes and shaders in another setting
 * (`ForestOptions.town`): no hillside, each tree lit by itself, every level in the key's shadow with the houses' shade
 * in it, the sky as far as it is seen between the houses, the impostors by every light (there are a few hundred, and
 * the street lamps reach them). Its trees come and go with the tiles while driving (`ForestOptions.pool`, `put` /
 * `take`): the meshes are there from the start, whatever stands around at the moment.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
/** the shader maths is written against three's loosely typed TSL helpers */
type N = any;

/** objects on this layer are drawn into the key light's shadow map only (Game enables it on that shadow camera) */
export { SHADOW_LAYER };

export type VegetationTier = 'legacy' | 'compact' | 'lite' | 'full';

export interface VegetationQuality {
  /** `legacy`: the procedural fallback. `compact`: one mesh per level, no leaf normals. `lite`: no lod0, half-size textures. */
  tier: VegetationTier;
  /** scale of every level-of-detail distance */
  range: number;
  /** undergrowth (grass, ferns, bamboo grass) per square metre, relative; 0 = none */
  undergrowth: number;
  /** the verges of a mountain road in single blades of grass (`nearGrass.ts`) */
  blades?: boolean;
  /** leaves cut out by chance, for a picture gathered over time (`softLeaves`) */
  soft?: boolean;
  /** low scrub on the cuttings and the open banks beside a mountain road (`CoverOptions.banks`), seen from further away: which share of it, 1 = all (and a motorway's hedges) */
  scrub?: number;
  /** a coppice that leans over a mountain road (`plantOverhang`) */
  overhang?: boolean;
}

// ------------------------------------------------------------------------------------------------ frame state

// These are the same for every plant, so they live in the renderer's shared group: in a uniform of its own each of
// them is copied into every drawn mesh's buffer, and one that changes every frame (the viewer, the wind's clock) made
// the renderer write ~150 buffers a frame for the vegetation alone.
/** where the level of detail is measured from (the camera of the picture, also while a shadow map is drawn) */
const viewer = uniform(new THREE.Vector3()).setGroup(renderGroup);
const windNow = uniform(0).setGroup(renderGroup);
let windDrawn = 0;
/**
 * The wind's clock of the frame drawn before this one, for the motion vectors: taken when a frame is drawn, not when
 * the game steps, so a picture that stands still (the game not stepping) has no motion in it.
 */
const windBefore = (uniform(0).setGroup(renderGroup) as N).onFrameUpdate(() => {
  const t = windDrawn;
  windDrawn = windNow.value;
  return t;
});
const windPower = uniform(0.6).setGroup(renderGroup);
/**
 * How much of the wind's own movement the levels behind the nearest tell in their motion vectors where frames are gathered (quality
 * ultra). It is a twentieth to a sixth of a pixel a frame, but a picture at rest gathers twenty-four of them: told as standing, the
 * leaves of a street's trees 50 m off were smeared to soft strokes. Live for a pair (0 = told as standing).
 */
export const windTold = uniform(1).setGroup(renderGroup);
const wet = uniform(0).setGroup(renderGroup);
/**
 * 0 by day … 1 at night. By night foliage is seen darker and with less of its colour, whatever lights it (the moon,
 * a lamp, headlights): lit like by day, a bright-leaved crown in a car's headlights stood by the motorway like a
 * green lamp.
 */
const night = uniform(0).setGroup(renderGroup);
/**
 * How far the normal the far levels are lit by (`InstanceNodes.canopy`) leans from their hillside's towards the viewer
 * when the sun or the moon stands behind the crowns: 1 = 45 degrees on level ground with the light straight behind,
 * what is seen of a crown from the side (its upper front quarter); 0 = the hillside's own normal (up to 12-16). The
 * lean goes with how far the light is behind (none with it beside or behind the viewer): a crown lit from the side
 * shows the viewer its lit half, one lit from behind its shaded side. With the hillside's normal alone a forest seen
 * against the moon or a low sun was lit as if the light came from behind the viewer: Kirifuri's lakeside band stood
 * pale, "frosted", against the dark land. Leaning whatever the light (the first version of 12-16), a sunlit slope's
 * forest at dawn went nearly black next to the sunlit grass on the same slope (Tenrou).
 *
 * 0.35, chosen on pictures (12-16, the light 146-157 degrees round from the viewer, i.e. behind the trees, in all
 * three): Tenrou's dawn slope (sun 9 degrees up) has its forest 2.3 times darker than the grass beside it (linear;
 * 1.2 at 0, 3.6 at 1), crowns with their tops still lit; Kirifuri's moonlit lakeside band, the "frosted" one, has a
 * median of 10 of 255 (31 at 0, 3 at 1): a dark shape, not a pale band. A crown lit from straight behind is darker
 * still in a photograph, but its leaves pass the light through at the rims, which one normal cannot draw. Live for
 * a probe: `game.canopyFace.value`.
 */
export const canopyFace = uniform(0.35).setGroup(renderGroup);
/** a leaf's colour as it is seen at this time of day (`night`); a town's hedges take it too */
export const byNight = (c: N, much = 1): N => (mix(c, vec3((c as N).dot(vec3(0.3, 0.55, 0.15))), (night as N).mul(0.5 * much)) as N).mul(mix(1, 1 - 0.4 * much, night));
/**
 * How much of it what grows on the ground takes: whole up to quality high; where the ground itself is a photograph (ultra) a
 * third: under a lamp the tufts stood grey on the ground they grow out of, which keeps its colour by night. In a town hardly any:
 * its crowns stand among signs, not in one's own headlights, and were black cut-outs before them. (Its hedges stand in the headlights, and on
 * photographs of its nights they are dull: blue 0.4 to 0.8 of their green, where the leaf by day has a third.)
 */
const lowGrowth = (tree: boolean, town: boolean) => (town ? (tree ? 0.2 : 0.6) : !tree && naturePhotos() ? 0.35 : 1);
// (a leaf's wax throws back the sky as it is, blue and all: on photographs a wood's green has half as much blue as green, and the
// models' leaves, painted as one looks by itself, had a quarter: every wood was a shade too rich)
const foliageTint = (t: N): N => mix(vec3(0.74, 0.82, 1.14), vec3(1.24, 1.1, 1.36), t).mul(kin.tint);
const WIND = new THREE.Vector2(0.86, 0.51);

/**
 * The trees in the car's reflections (`reflectionProbe.ts`): the impostors of those within `MIRROR` metres of the
 * camera, at most so many of a species, picked again when it has moved `MIRROR_MOVE` metres. The faces are taken with
 * the impostors' span set to begin at the car and the views chosen from the cube's middle.
 */
const MIRROR = 190, MIRROR_ROOM = 3000, MIRROR_MOVE = 30;
/** the spans of the forests in this frame (one of trees, one of what leans over the road), with what they hold in the picture */
const mirrorSpans = new Map<Span, { near: number; band: number }>();
const mirrorWas = { eye: new THREE.Vector3(), gathering: 0 };
whileProbing((on, middle) => {
  if (on) mirrorWas.eye.copy(viewer.value);
  viewer.value.copy(on ? middle : mirrorWas.eye);
  // (a face of the cube is one frame: nothing averages its grain)
  if (on) mirrorWas.gathering = gathering.value;
  gathering.value = on ? 0 : mirrorWas.gathering;
  for (const [span, was] of mirrorSpans) {
    if (on) {
      was.near = span.value.x;
      was.band = span.value.y;
    }
    span.value.x = on ? 0 : was.near;
    span.value.y = on ? 0.5 : was.band;
  }
});

/** once a frame: the game's clock (wind) and the camera */
export function vegetationFrame(time: number, camera: THREE.Vector3) {
  windNow.value = time;
  viewer.value.copy(camera);
  mirrorSpans.clear();
}

/** how far the camera turns before the plants in view are picked again (rad), and the margin kept around the picture for it */
const TURN = 0.1;
const _dir = new THREE.Vector3();
/**
 * The part of the ground a camera sees, from above: its heading and half the angle it spans there (π: all around,
 * when it looks steeply up or down, or is no perspective camera). The corners of the picture reach furthest to the
 * sides when the camera is pitched, so the angle is theirs.
 */
function groundCone(view: THREE.Camera | undefined, out: { az: number; half: number }) {
  out.az = 0;
  out.half = Math.PI;
  const cam = view as THREE.PerspectiveCamera | undefined;
  if (!cam?.isPerspectiveCamera) return out;
  cam.getWorldDirection(_dir);
  const flat = Math.hypot(_dir.x, _dir.z);
  if (flat < 0.5) return out;
  const tv = Math.tan((cam.fov * Math.PI) / 360) / Math.max(cam.zoom, 0.01), th = tv * cam.aspect;
  const forward = flat - tv * Math.abs(_dir.y);
  if (forward < 0.15) return out;
  out.az = Math.atan2(_dir.z, _dir.x);
  out.half = Math.min(Math.PI, Math.atan(th / forward) + TURN + 0.08);
  return out;
}

/** rain (0 … 1): wet leaves and bark are darker and glossier, and the wind is up */
/**
 * While the world's shaders are compiled every mesh of every forest stays in the scene, also those that hold no
 * plant at that moment (the renderer compiles what is visible: a species first met halfway down the course would
 * otherwise stop the picture for its shader). `Game` holds before it builds the scenery and lets go after the compile.
 */
let held = false;
export function vegetationHold(on: boolean) {
  held = on;
}

/** the sun / moon and the sky's light (`LightRig`): all that the impostors are lit by (unset: every light of the scene) */
let farLights: THREE.Light[] | null = null;
/** the sky's light as a colour, for the first of the trees' two passes */
const skyColor = new THREE.Color(0.02, 0.02, 0.02);
const skyLight = (uniform(skyColor).setGroup(renderGroup) as N).onFrameUpdate(() => {
  const sky = farLights?.[1];
  // (a surface under a hemisphere light gets its colour × intensity / π at most: a crown's inside about half of that.
  // The sky's own level, `userData.sky`: at dawn the light itself is off and the environment lights from the sky,
  // `Preset.hemiLight`; the lit pass takes that, this flat colour stands in for it where the depths differ)
  return sky ? skyColor.copy(sky.color).multiplyScalar(((sky.userData.sky as number | undefined) ?? sky.intensity) * 0.16) : skyColor;
});
// A Lambert canopy has no environment-map irradiance. Use the sky's diffuse share,
// smaller at night when the hemisphere already lights the trees directly.
// (by day a crown's outer leaves see half the sky a road beside it sees whole: at 2.6 they got a quarter of it, and every wood and
// street tree in the shade was black, median 10 to 20 of 255 where photographs of shaded woods have 45 to 55. `wax`: what a leaf's skin
// throws back of the sky as it is, whatever its own colour: it takes the poison out of the green and gives the shade its blue)
const canopySky = (albedo: N, town = false, own: N | number = 1): N => albedo.add(float(1).sub(night).mul(town ? 0.03 : 0.012).mul(own)).mul(skyLight).mul(mix(canopyDay, 0.75, night));
/** … live, for a pair (2.6: as it was) */
export const canopyDay = uniform(4.4).setGroup(renderGroup);
/** … and what the nearest level is given of it (live, for a pair: 0 = its surroundings' light alone) */
export const nearSky = uniform(1).setGroup(renderGroup);
/**
 * A far wood at ultra: mips finer than the picture asks for (the anti-aliasing gathers them), and how much light and dark a crown's own
 * leaf masses have (1). A photographed hillside has three to five times the fine contrast these had: crowns as soft as cotton.
 */
export const crownRelief = uniform(new THREE.Vector2(-1, 1)).setGroup(renderGroup);
/**
 * The same for the leaves of a near and middling crown (live for a pair: 0 = as the picture asks). From 10 m on a leaf is smaller than a texel of the mip that
 * was read, and the crown was brush strokes; gathered over time the finer mip is leaves. A town's crowns were cut from a finer mip already.
 */
export const leafCrisp = uniform(-0.8).setGroup(renderGroup);
const keenLeaves = (town: boolean): N | null => (naturePhotos() ? ((town ? mix(-0.7, leafCrisp, gathering) : leafCrisp.mul(gathering)) as N) : null);
/** where the sun / moon stands (the direction towards it), for the shade of a hillside that faces away from it */
const keyAt = new THREE.Vector3(0, 1, 0);
const keyDir = (uniform(keyAt).setGroup(renderGroup) as N).onFrameUpdate(() => {
  const key = farLights?.[0] as THREE.DirectionalLight | undefined;
  return key ? keyAt.copy(key.position).sub(key.target.position).normalize() : keyAt;
});
/** the course's baked shade (`render/farShade.ts`): a ridge's shadow on the trees that take none from the shadow map */
let landShade: FarShade | null = null;
export function vegetationLights(key: THREE.DirectionalLight, sky: THREE.Light, shade: FarShade | null = null) {
  farLights = [key, sky];
  landShade = shade;
}

export function vegetationWeather(rain: number, dark = 0) {
  wet.value = rain;
  night.value = dark;
  windPower.value = 0.55 + 0.8 * rain;
}

// ------------------------------------------------------------------------------------------------ models

interface ImpostorFrame {
  /** half the card's width and its height (m, at scale 1), how far its foot is under the ground */
  half: number;
  height: number;
  base: number;
  /** the first view's cell in the atlas: u0, v0, width, height (the other seven follow to the right) */
  cell: [number, number, number, number];
}

interface Variant {
  /** lod0 (null in the lite set), lod1, lod2 */
  lods: (THREE.BufferGeometry | null)[];
  impostor: ImpostorFrame | null;
  /** trees: the crown and trunk as one closed shape, for the shadow map */
  hull: THREE.BufferGeometry | null;
}

export interface PlantModel {
  id: string;
  variants: Variant[];
  leaf: THREE.Texture;
  leafN: THREE.Texture | null;
  imp: THREE.Texture | null;
  impN: THREE.Texture | null;
  /** triangles of each variant's levels (for the numbers) */
  tris: number[][];
}

const models = new Map<string, PlantModel>();
let loadedTier: VegetationTier | null = null;

export function plantModel(id: string) {
  return models.get(id) ?? null;
}

/** position / normal / uv as floats (the optimiser quantises them), the model's vertex colour as `veg` */
function plain(mesh: THREE.Mesh) {
  const src = mesh.geometry;
  const out = new THREE.BufferGeometry();
  const pos = src.getAttribute('position');
  const p = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(p, i * 3);
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const nrm = src.getAttribute('normal');
  if (nrm) {
    const n = new Float32Array(nrm.count * 3);
    for (let i = 0; i < nrm.count; i++) v.fromBufferAttribute(nrm, i).normalize().toArray(n, i * 3);
    out.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  }
  const tex = src.getAttribute('uv');
  if (tex) {
    const t = new Float32Array(tex.count * 2);
    for (let i = 0; i < tex.count; i++) {
      t[i * 2] = tex.getX(i);
      t[i * 2 + 1] = tex.getY(i);
    }
    out.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  }
  const col = src.getAttribute('color');
  const c = new Uint8Array(pos.count * 4).fill(255);
  if (col) for (let i = 0; i < col.count; i++) for (let k = 0; k < col.itemSize; k++) c[i * 4 + k] = Math.round(THREE.MathUtils.clamp(col.getComponent(i, k), 0, 1) * 255);
  out.setAttribute('veg', new THREE.BufferAttribute(c, 4, true));
  if (src.index) out.setIndex(Array.from(src.index.array));
  return out;
}

function parse(id: string, scene: THREE.Object3D, shadows: boolean): PlantModel {
  scene.updateMatrixWorld(true);
  const model: PlantModel = { id, variants: [], leaf: null as unknown as THREE.Texture, leafN: null, imp: null, impN: null, tris: [] };
  const tune = (t: THREE.Texture | null) => {
    if (t) {
      t.anisotropy = 4;
      // nature_kit packs the crown up to v=0 and opaque bark at v=1. Repeating
      // that edge put a thin strip of bark in the air above each shrinking card.
      if (id !== 'iwa') t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    }
    return t;
  };
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // (the optimiser may hang the mesh under the named node)
    const name = /^v\d+_/.test(mesh.name) ? mesh.name : (mesh.parent?.name ?? '');
    const m = /^v(\d+)_(lod(\d)|imp)/.exec(name);
    if (!m) return;
    const k = +m[1];
    const variant = (model.variants[k] ??= { lods: [null, null, null], impostor: null, hull: null });
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (m[2] === 'imp') {
      const g = plain(mesh);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const t = g.getAttribute('uv');
      let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
      for (let i = 0; i < t.count; i++) {
        u0 = Math.min(u0, t.getX(i)), u1 = Math.max(u1, t.getX(i));
        v0 = Math.min(v0, t.getY(i)), v1 = Math.max(v1, t.getY(i));
      }
      variant.impostor = { half: (b.max.x - b.min.x) / 2, height: b.max.y - b.min.y, base: b.min.y, cell: [u0, v0, u1 - u0, v1 - v0] };
      model.imp = tune(mat.map);
      model.impN = tune(mat.normalMap);
    } else {
      const g = plain(mesh);
      variant.lods[+m[3]] = g;
      (model.tris[k] ??= [0, 0, 0])[+m[3]] = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      model.leaf = tune(mat.map)!;
      model.leafN = tune(mat.normalMap);
    }
  });
  if (!model.variants.length || !model.leaf) throw new Error(`vegetation model ${id}: no variants`);
  if (shadows && model.imp) {
    for (const v of model.variants) {
      const source = v.lods[1] ?? v.lods[2];
      if (v.impostor && source) v.hull = hullOf(source, v.impostor, v.lods[0] ?? source);
    }
  }
  return model;
}

/** `veg.a` of a hull where it is neither stem (0) nor crown (255): the thin top of a tree */
const HULL_THIN = 3;
/** a tree's stem up to `height`: where its axis is and how thick it is, from below the ground on */
interface StemRing { y: number; x: number; z: number; r: number }
/** (the models' stems are rings of vertices that neither nod nor belong to a bough: `nature_kit.py`) */
export function stemOf(g: THREE.BufferGeometry, height: number): StemRing[] {
  const pos = g.getAttribute('position'), veg = g.getAttribute('veg'), at: number[] = [];
  if (!veg) return [];
  for (let i = 0; i < pos.count; i++) if (veg.getY(i) + veg.getZ(i) + veg.getW(i) < 0.004 && pos.getY(i) < height) at.push(i);
  at.sort((a, b) => pos.getY(a) - pos.getY(b));
  const rings: StemRing[] = [];
  for (let from = 0, i = 1; i <= at.length; i++) {
    if (i < at.length && pos.getY(at[i]) - pos.getY(at[i - 1]) < 0.03) continue;
    const ring = at.slice(from, i), n = ring.length, mean = (of: (k: number) => number) => ring.reduce((sum, k) => sum + of(k), 0) / n;
    from = i;
    if (n < 6) continue;
    const x = mean((k) => pos.getX(k)), z = mean((k) => pos.getZ(k)), r = mean((k) => Math.hypot(pos.getX(k) - x, pos.getZ(k) - z));
    // (where it forks, the ring is that of the boughs)
    if (rings.length && r > rings[rings.length - 1].r * 1.5) break;
    rings.push({ y: mean((k) => pos.getY(k)), x, z, r });
  }
  return rings;
}

/** what a clump's stems have in their flutter channel at most (`timber.py`: ASIDE, 3 of 255; a leaf has 38 and more) */
export const WOOD_ASIDE = 0.05;
/** the stems of a coppiced clump below `height`, as triangles: there is no one axis to them (`timber.py` marks them by that channel) */
function clumpOf(g: THREE.BufferGeometry, height: number): number[] {
  const pos = g.getAttribute('position'), veg = g.getAttribute('veg'), at = g.index, out: number[] = [];
  if (!veg || !at) return out;
  const wood = (i: number) => veg.getZ(i) > 0.004 && veg.getZ(i) < WOOD_ASIDE && veg.getY(i) + veg.getW(i) < 0.004;
  for (let t = 0; t < at.count; t += 3) {
    const v = [0, 1, 2].map((k) => at.getX(t + k));
    if (v.every(wood) && Math.min(...v.map((i) => pos.getY(i))) < height) out.push(...v);
  }
  return out;
}

/**
 * A tree's shadow shape: rings around the trunk's axis, each as wide as the tree reaches at that height in that
 * direction (the stem a little less: the cards' corners are air). `veg.a` says where it is crown (the shadow material cuts
 * its holes there), the other channels as the wind wants them for a stiff part. Under the crown it is the stem itself (`model`, the finest
 * level there is: `stemOf`), its foot and all: by a low sun the shade of a stem lies on the road from its foot to where the crown's begins,
 * and it was a goblet twice as wide as the tree that threw it. A coppiced clump has its own few stems there (`clumpOf`), not one post in their middle.
 */
export function hullOf(src: THREE.BufferGeometry, frame: ImpostorFrame, model: THREE.BufferGeometry = src) {
  const BANDS = 9, SECTORS = 7, SIDES = 6;
  const pos = src.getAttribute('position');
  let top = 0.1;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
  const reach = new Float32Array(BANDS * SECTORS);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y < 0) continue;
    const b = Math.min(BANDS - 1, Math.floor((y / top) * BANDS));
    const sec = Math.min(SECTORS - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * SECTORS));
    reach[b * SECTORS + sec] = Math.max(reach[b * SECTORS + sec], Math.hypot(x, z));
  }
  const p: number[] = [], veg: number[] = [], index: number[] = [];
  const middle = (b: number) => ((b + 0.5) / BANDS) * top;
  // the first band with leaves in it, and the stem up to there
  const leaves = reach.findIndex((r) => r * 0.8 > 0.7), low = leaves < 0 ? 0 : Math.floor(leaves / SECTORS);
  const stem = low > 0 ? stemOf(model, middle(low) + top / BANDS) : [];
  const stemAt = (y: number): StemRing => {
    const i = stem.findIndex((q) => q.y >= y);
    if (i <= 0) return stem[i < 0 ? stem.length - 1 : 0];
    const [q, w] = [stem[i - 1], stem[i]], k = (y - q.y) / (w.y - q.y);
    return { y, x: q.x + (w.x - q.x) * k, z: q.z + (w.z - q.z) * k, r: q.r + (w.r - q.r) * k };
  };
  // (the crown's lowest ring is drawn in to the stem: what is between them the picture of the crown says)
  const first = stem.length > 1 ? low : 0;
  // rings: one on the ground, one in the middle of every band; then the tip
  for (let ring = first; ring <= BANDS; ring++) {
    const b = Math.max(0, ring - 1), y = ring === 0 ? 0 : middle(b), root = first && ring === first ? stemAt(y) : null;
    let mean = 0;
    for (let k = 0; k < SECTORS; k++) mean += reach[b * SECTORS + k] / SECTORS;
    for (let k = 0; k < SECTORS; k++) {
      // (a direction the tree does not reach into at this height: no deeper a notch than half the ring)
      const own = Math.max(reach[b * SECTORS + k], mean * 0.5, 0.12) * 0.8, crown = own > 0.7;
      // (round a crown it stands outside of the leaves, corners and all: their picture cuts the outline. Inside of them it was a
      // heptagon's, and the shade of a crown on the road had ruled edges)
      const r = root ? root.r : crown ? Math.max(own, 0.7 * Math.max(reach[b * SECTORS + ((k + 1) % SECTORS)], reach[b * SECTORS + ((k + SECTORS - 1) % SECTORS)])) * 1.36 : own;
      const a = ((k + 0.5) / SECTORS - 0.5) * 2 * Math.PI;
      p.push((root?.x ?? 0) + Math.cos(a) * r, y, (root?.z ?? 0) + Math.sin(a) * r);
      veg.push(255, 0, 0, crown || root ? 255 : HULL_THIN);
    }
  }
  const tip = p.length / 3;
  p.push(0, top, 0);
  veg.push(255, 0, 0, HULL_THIN);
  for (let ring = 0; ring < BANDS - first; ring++) {
    for (let k = 0; k < SECTORS; k++) {
      const a = ring * SECTORS + k, b = ring * SECTORS + ((k + 1) % SECTORS);
      index.push(a, a + SECTORS, b, b, a + SECTORS, b + SECTORS);
    }
  }
  for (let k = 0; k < SECTORS; k++) index.push(tip - SECTORS + k, tip, tip - SECTORS + ((k + 1) % SECTORS));
  const clump = first ? clumpOf(src, middle(first)) : [];
  if (clump.length) {
    const seat = new Map<number, number>();
    for (const i of clump) {
      if (!seat.has(i)) seat.set(i, p.length / 3), p.push(pos.getX(i), pos.getY(i), pos.getZ(i)), veg.push(255, 0, 0, 0);
      index.push(seat.get(i)!);
    }
  } else if (first) {
    const up = middle(first), rings = [stem[0].y, 0, 0.14, 0.4, up * 0.5, up].filter((y, i, all) => i === 0 || y > all[i - 1] + 0.05);
    rings.forEach((y, ring) => {
      const q = stemAt(y), from = tip + 1 + ring * SIDES;
      for (let k = 0; k < SIDES; k++) {
        const a = ((k + 0.5) / SIDES - 0.5) * 2 * Math.PI, r = Math.max(q.r, 0.05) * 1.05;
        p.push(q.x + Math.cos(a) * r, y, q.z + Math.sin(a) * r);
        veg.push(255, 0, 0, 0);
        const next = (k + 1) % SIDES;
        if (ring < rings.length - 1) index.push(from + k, from + SIDES + k, from + next, from + next, from + SIDES + k, from + SIDES + next);
      }
    });
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  // Each variant has a different height, width and row of its atlas: what a metre is in the picture (u, v), v at the ground, the row's upper edge
  const metre = frame.cell[3] / frame.height, rows = new Float32Array((p.length / 3) * 4);
  for (let i = 0; i < rows.length; i += 4) rows.set([0.5 / frame.half, metre, frame.cell[1] + frame.cell[3] + frame.base * metre, frame.cell[1]], i);
  out.setAttribute('atlas', new THREE.BufferAttribute(rows, 4));
  out.setAttribute('veg', new THREE.BufferAttribute(new Uint8Array(veg), 4, true));
  out.setIndex(index);
  // (the shadow material tells the outline as the light sees it by them)
  out.computeVertexNormals();
  return out;
}

const _rank: { d: number; at: number }[] = [];
let _rows = new Float32Array(0);
/** the first `n` instances of a shadow mesh, those nearest to the sun or moon first */
export function towardsLight(arr: Float32Array, n: number, { position, target }: Pick<THREE.DirectionalLight, 'position' | 'target'>) {
  if (n < 2) return;
  const x = position.x - target.position.x, y = position.y - target.position.y, z = position.z - target.position.z;
  while (_rank.length < n) _rank.push({ d: 0, at: 0 });
  const rank = _rank.slice(0, n);
  rank.forEach((r, i) => ((r.at = i * STRIDE), (r.d = arr[r.at] * x + arr[r.at + 1] * y + arr[r.at + 2] * z)));
  rank.sort((a, b) => b.d - a.d);
  if (_rows.length < n * STRIDE) _rows = new Float32Array(n * STRIDE * 2);
  _rows.set(arr.subarray(0, n * STRIDE));
  rank.forEach((r, i) => arr.set(_rows.subarray(r.at, r.at + STRIDE), i * STRIDE));
}

/**
 * Loads the species that are not there yet (`lite`: the medium quality's files). A species that fails to load is
 * left out: whoever plants falls back on the others, or on the old procedural trees when none is there.
 */
export async function loadVegetation(ids: string[], tier: VegetationTier) {
  if (tier === 'legacy') return;
  if (loadedTier !== tier) models.clear();
  loadedTier = tier;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(
    ids.map(async (id) => {
      if (models.has(id)) return;
      try {
        // Rock carries surface detail in its normal map on every tier.
        const suffix = tier === 'full' ? '' : tier === 'compact' && id !== 'iwa' ? '.low' : '.lite';
        const gltf = await loader.loadAsync(asset(`/models/nature/${id}${suffix}.glb`));
        if (loadedTier === tier) models.set(id, parse(id, gltf.scene, tier !== 'compact'));
      } catch (err) {
        console.warn(`vegetation model ${id} not loaded`, err);
      }
    }),
  );
}

// ------------------------------------------------------------------------------------------------ shading

/** Screen-door pattern for the rocks. */
const dither = (): N => {
  const p: N = screenCoordinate;
  return fract(fract(p.x.mul(0.06711056).add(p.y.mul(0.00583715))).mul(52.9829189));
};

/**
 * Change a few leaves together. A screen-door fade broke the outline of two
 * different crowns into a regular mesh of isolated black pixels against the sky.
 * Use the ray relative to the foot of this plant. It travels with the tree and
 * agrees exactly across levels even where their boughs are at different depths.
 * Interpolating four ranks gives the linear distance ramp an eased response.
 */
function foliageFade(I: InstanceNodes, lo: N, hi: N) {
  const root: N = (cameraViewMatrix as N).mul(vec4(I.foot, 1));
  const origin: N = varying(root.xy.div(root.z.min(-0.1)).mul(210).add(I.seed.mul(97)));
  return Fn(() => {
    const rank: N = float(0.5).toVar();
    // Only in the overlap. No additional texture, also for distant trees.
    If(lo.greaterThan(0.0001).or(hi.lessThan(0.9999)), () => {
      const v: N = positionView;
      const p: N = v.xy.div(v.z).mul(210).sub(origin).toVar();
      rank.assign(speckle(p));
    });
    return rank.greaterThanEqual(lo).and(rank.lessThan(hi));
  })();
}

/** a random number per unit cell of the plane (0 … 1), blended from cell to cell */
function speckle(p: N): N {
  const f: N = fract(p).toVar();
  const x = 0.75487766, y = 0.5698403;
  const cell: N = floor(p);
  const grid: N = cell.dot(vec2(x, y));
  const k: N = fract(vec4(0, x, y, x + y).add(grid)).toVar();
  const h: N = fract(k.mul(k.add(37)).mul(k.add(k))).toVar();
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

/**
 * How a leaf texture is cut out where the frames are gathered over time (`ForestOptions.soft`; live for a pair: 0 = by
 * one opacity, as everywhere else). Cut by one opacity, a crown further off than its texture has texels for is a solid
 * shape with a torn paper edge: a small mip's alpha is the share of the texel that leaves cover, and everything over a
 * quarter was drawn whole. Gathered, that share itself can be drawn: a pixel is leaf in as many frames of a hundred as
 * leaves cover of it in per cent, and a far crown is thin at its rim and lets the sky through. Close by, where the
 * leaves lie one over the other in one light, the same thing washes them into a paint: there the chance is taken from
 * a narrower span, and where a texel is larger than a pixel (3 m and less) it is the leaf's outline over one pixel.
 * What it costs: every hole lets one more layer of cards through to be worked out (0.2–0.4 ms in a wood). So the span
 * is worked out per vertex, a wider one was not seen, and one number is taken for four pixels: they are shaded together.
 */
export const softLeaves = uniform(1).setGroup(renderGroup);
/** the middle of the span an opacity is held against at `dist` m, and half its width (`least`: the one opacity) */
const leafSpan = (dist: N, least: N): N => {
  const near: N = smoothstep(3, 8, dist), far: N = smoothstep(24, 72, dist), on: N = softLeaves.mul(gathering);
  const middle: N = mix(0.5, mix(0.36, 0.5, far), near), half: N = mix(0.06, mix(0.12, 0.35, far), near);
  return vec2(mix(least, middle, on) as N, half.mul(on));
};
// (each layer of a crown by numbers of its own: by the pixel's alone all the cards behind one another would be open in
// the same frame, and a crown of ten layers let through as much of the sky as one)
/** a creeper's spray seen along its own plane is a stroke, not leaves: it gives way there (`kin.drape`; 1 = whole) */
const faceOn = (): N => {
  const at: N = (positionView as N).toVar();
  const way: N = cross(at.dFdx(), at.dFdy()).toVar();
  const seen: N = way.dot(at).abs().div(way.length().mul(at.length()).max(1e-9));
  return mix(1, smoothstep(0.1, 0.34, seen), kin.drape);
};
/**
 * A crown's card seen nearly along its own plane is a feather, a hard dark stroke with teeth, and no tree has any: it loses its
 * leaves as it turns away (live for a pair: 0 = drawn whole). The bark, in the picture's lowest quarter, is round and stays.
 */
export const turnedCards = uniform(1).setGroup(renderGroup);
const turnedLeaf = (): N => {
  const at: N = (positionView as N).toVar();
  const way: N = cross(at.dFdx(), at.dFdy()).toVar();
  const seen: N = way.dot(at).abs().div(way.length().mul(at.length()).max(1e-9));
  return mix(1, max(smoothstep(0.09, 0.36, seen), step(0.75, (uv() as N).y)), turnedCards);
};
const leafCut = (a: N, span: N, seed: N): N =>
  a.greaterThan(fract(grain(float(2)).add((positionView as N).z.mul(1.618)).add(seed)).mul(2).sub(1).mul(span.y).add(span.x));

/**
 * How deep a crown is (medium and up, live for a pair: 0 = as the models' occlusion says it). The leaves of a crown
 * take the light one by one and most of them stand in others' shade; its cards take it as one sheet, and a tree at ten
 * to fifty metres was a flat wash of one green. So the occlusion counts twice (the leaves outside keep their light),
 * once more for wood, whose bare boughs drew pale sticks across the dark inside, and no bough is as light as the next.
 */
export const crownDepth = uniform(1).setGroup(renderGroup);
const crownShade = (veg: N): N => mix(veg.r, veg.r.mul(veg.r).mul(1.16).min(1.06), crownDepth);
/**
 * The light the leaves hand on to each other: the inside of a crown is dim and green, not black (live for a pair; 0 = as
 * the occlusion says it). A leaf lets a sixth of the light through and throws back as much.
 */
export const crownFill = uniform(0.3).setGroup(renderGroup);
const boughTone = (veg: N, leaf: N): N =>
  mix(1, mix(veg.r.mul(mix(1, 0.5, smoothstep(0.02, 0.25, veg.g))), sin(veg.a.mul(41)).mul(0.15).add(1), leaf), crownDepth);

/**
 * How a tree some hundred metres off is drawn at quality ultra (live for a pair, 0 = as before): by a firm outline and in its
 * own light. Cut out by the share of leaves in a texel (`leafSpan`) a crown of ten pixels was see-through all over and
 * lay on the slope like a thumb's smudge; and so that such dabs closed, each was drawn nearly twice as wide as it is.
 * The slope behind them is a wood itself now (`DISTANT_WOOD`), so a crown may be as wide, as dark and as round as it is.
 */
export const firmCrowns = uniform(1).setGroup(renderGroup);

/** cells of the speckle across a leaf texture: about a leaf each on its twig cards, a few on a bough card */
const LEAF_GRAIN = 26;
/**
 * No two leaves of a twig hang alike, and half of them lie in the shade of the others: on a photograph a sunlit bough is specks of light and dark
 * leaves, ours, one card with one normal, was a pad of one green (from 25 m on a crown was made of maple leaves half a metre wide). Leaf by leaf, and
 * twig by twig, each only while it is wider than a pixel. The leaves beside a gap that `streetLeaves` cuts are the dark ones. Live for a pair (0 = without).
 */
export const leafDepth = uniform(1).setGroup(renderGroup);
/** the gaps `streetLeaves` cuts into a town's boughs (live, 0 = without) */
export const boughGaps = uniform(1).setGroup(renderGroup);
/**
 * From the second level on a card is a whole bough, and thirty to ninety metres off a street's crowns were brush strokes with holes as if melted into them:
 * from pixel to pixel they had a third of the light and dark that crowns on photographs have (0.06 against 0.16 to 0.3 of their own brightness, most of all in the
 * shade, where one light lies on all of them). So a second speckle of half the size, more light and dark, and the same in every cut edge. Finer still is lost: a
 * crown sways, and what is smaller than two pixels does not survive the frames' gathering. Live for a pair (0 = without).
 */
export const leafFine = uniform(1).setGroup(renderGroup);
/** … -0.5 … 0.5, already faded by how wide (`wide`: cells of LEAF_GRAIN a pixel). Laid across the other one, or both had one grid */
const fineLeaf = (at: N, card: N, wide: N): N => {
  const p: N = at.mul(LEAF_GRAIN * 1.9);
  return speckle(vec2(p.x.add(p.y.mul(0.6)), p.y.sub(p.x.mul(0.6))).add(card.add(1.9))).sub(0.5).mul(float(1).sub(smoothstep(0.5, 1.2, wide))).mul(leafFine);
};
const leafByLeaf = (veg: N, leaf: N, bough: boolean): N =>
  Fn(() => {
    const at: N = uv(), card: N = floor(veg.a.mul(255).add(0.5)).mul(7), wide: N = max(fwidth(at.x), fwidth(at.y)).mul(LEAF_GRAIN).toVar();
    const own: N = speckle(at.mul(LEAF_GRAIN).add(card)), twig: N = speckle(at.mul(LEAF_GRAIN / 3).add(card.add(3.7)));
    const light: N = mix(mix(1.5, 0.42, smoothstep(0.2, 0.8, own)), 1, smoothstep(0.45, 1.3, wide)).mul(mix(mix(0.62, 1.38, smoothstep(0.2, 0.8, twig)), 1, smoothstep(1.35, 3.9, wide)));
    if (!bough) return mix(1, light, leaf.mul(leafDepth));
    const both: N = own.sub(0.5).mul(0.6).add(fineLeaf(at, card, wide).mul(0.55)).add(0.5);
    const deep: N = mix(mix(1.85, 0.2, smoothstep(0.27, 0.73, both)), 1, smoothstep(0.7, 1.7, wide)).mul(mix(mix(0.6, 1.4, smoothstep(0.2, 0.8, twig)), 1, smoothstep(1.35, 3.9, wide)));
    return mix(1, mix(light, deep, leafFine), leaf.mul(leafDepth));
  })();
/**
 * A crown against the sky is lace on a photograph. From 20 m on a bough is one card and its leaves lie close, so ours was cut out in lobes as long as an arm
 * with a smooth rim, the paper leaves of a stage. Places as wide as a leaf and as a spray of leaves are open there, half of them at the outside, and the same speckle breaks the rim, down to where a place is
 * smaller than a pixel. Gathered over time only (`leafCut`). Live for a pair (0 = without).
 */
export const leafLace = uniform(1).setGroup(renderGroup);
const laced = (a: N, veg: N, bough: boolean): N =>
  Fn(() => {
    const at: N = uv(), wide: N = max(fwidth(at.x), fwidth(at.y)).mul(LEAF_GRAIN).toVar();
    const place: N = speckle(at.mul(LEAF_GRAIN).add(floor(veg.a.mul(255).add(0.5)).mul(7))).toVar();
    // (a leaf and a spray of leaves, further off the sprays alone; at the crown's outside, where the sky stands behind, half of them are open, in its
    // heart a tenth)
    const spray: N = speckle(at.mul(LEAF_GRAIN / 3).add(floor(veg.a.mul(255).add(0.5)).mul(5))), rim: N = smoothstep(0.55, 0.92, veg.r);
    const edge: N = mix(0.7, 0.5, rim), own: N = mix(place, spray, smoothstep(0.3, 0.9, wide).mul(0.55).add(0.4));
    const hole: N = (bough ? own.add(fineLeaf(at, floor(veg.a.mul(255).add(0.5)).mul(7), wide).mul(0.6)) : own).toVar();
    // (the bark lies in the texture's lowest quarter)
    const on: N = smoothstep(0.1, 0.26, wide).mul(float(1).sub(smoothstep(2, 4, wide))).mul(step(at.y, 0.75)).mul(leafLace).mul(gathering);
    return a.sub(smoothstep(edge, edge.add(0.1), hole).mul(on)).add(hole.sub(0.5).mul(-0.9).mul(on).mul(smoothstep(0.02, 0.2, a)));
  })();
/**
 * The cutout in a town, where one passes under the crowns and stops beside them: the shape of a card must not show in
 * them. A speckle of the size of a leaf breaks up its outline and its thin places, and a card that is seen nearly
 * edge-on, a blade standing out of the crown's rim, loses its leaves a few at a time as it turns away. `least`: the
 * opacity a leaf begins at.
 */
const streetLeaves = (leaf: N, veg: N, least: N, bough: boolean): N =>
  Fn(() => {
    const at: N = uv();
    // (`veg.a` is one number for the whole card, in steps of 1/255)
    // (a leaf smaller than a pixel is no hole and no leaf any more: there the speckle rests and the crown closes, or its gaps crawled as white specks
    // before every lit sign)
    const wide: N = max(fwidth(at.x), fwidth(at.y)).mul(LEAF_GRAIN).toVar(), fine: N = smoothstep(0.35, 1.1, wide).toVar();
    const rank: N = speckle(at.mul(LEAF_GRAIN).add(floor(veg.a.mul(255).add(0.5)).mul(7))).sub(0.5).mul(float(1).sub(fine)).toVar();
    if (bough) rank.addAssign(fineLeaf(at, floor(veg.a.mul(255).add(0.5)).mul(7), wide).mul(0.8).mul(smoothstep(0.02, 0.2, leaf)));
    const p: N = positionView;
    const facing: N = p.dFdx().cross(p.dFdy()).normalize().dot(p.normalize()).abs();
    // (the bark lies in the texture's lowest quarter: wood is round, and nothing of it is gone: the sky shone through the boughs in dashes)
    const green: N = step(at.y, 0.75).toVar(), turned: N = float(1).sub(smoothstep(0.2, 0.38, facing.add(rank.mul(0.15)))).mul(green);
    // (from 20 m on a whole bough is one card, and its leaves lie so close that it was one solid lobe, a maple leaf as long as an arm: every sixth
    // leaf is gone there, and through the gap one sees the dark of the crown)
    const gone: N = step(0.2, rank).mul(smoothstep(0.12, 0.3, wide)).mul(boughGaps).mul(green);
    return leaf.greaterThan(least.mul(float(1).sub(fine.mul(0.3))).add(rank.mul(0.4)).add(turned).add(gone));
  })();

const remaining = (end: N, band: N, lod: N): N => end.sub(lod).div(band.max(0.001)).saturate();

/** `n` (tangent space, from a normal map) laid onto the surface normal `surf` (view space), the frame from the uv's screen derivatives */
const perturb = (surf: N, n: N, coord: N): N => {
  const dpx: N = (positionView as N).dFdx(), dpy: N = (positionView as N).dFdy();
  const dux: N = coord.dFdx(), duy: N = coord.dFdy();
  const q1: N = dpy.cross(surf), q0: N = surf.cross(dpx);
  const T: N = q1.mul(dux.x).add(q0.mul(duy.x));
  const B: N = q1.mul(dux.y).add(q0.mul(duy.y));
  const det: N = max(T.dot(T), B.dot(B));
  const k: N = det.greaterThan(1e-20).select(det.inverseSqrt(), 0);
  return T.mul(n.x.mul(k)).add(B.mul(n.y.mul(k))).add(surf.mul(n.z)).normalize();
};

/**
 * The wind's push on a vertex (m, world): the trunk leans with a slow gust (by height², the same for the whole tree),
 * a bough nods (`veg.g`: how far out on its bough the vertex is), a leaf flutters (`veg.b`); `veg.a` is the bough's
 * phase. Gusts travel across the forest (the phase runs with the tree's place).
 */
const windPush = (lp: N, veg: N, foot: N, seed: N, t: N): N => {
  const ph: N = seed.mul(6.283).add(foot.x.mul(0.031)).add(foot.z.mul(0.047));
  const gust: N = sin(t.mul(0.7).add(ph)).mul(0.5).add(sin(t.mul(1.9).add(ph.mul(1.7))).mul(0.25)).add(0.35);
  const h: N = max(lp.y, 0).mul(1 / 16);
  const lean: N = h.mul(h).mul(gust).mul(0.3);
  const nod: N = sin(t.mul(1.6).add(ph).add(veg.a.mul(6.283))).mul(veg.g).mul(0.12);
  const flutter: N = sin(t.mul(6.5).add(veg.a.mul(37)).add(lp.x.mul(2.3)).add(lp.z.mul(1.9)).add(lp.y.mul(2.9))).mul(veg.b).mul(0.024);
  const along: N = lean.add(nod.mul(0.6)).add(flutter.mul(0.5));
  return vec3(along.mul(WIND.x), nod.add(flutter), along.mul(WIND.y)).mul(windPower);
};

/** a level's span of distances: where it starts (x) with the band it fades in over (y), where it ends (z) and that band (w) */
type Span = { value: THREE.Vector4 };
type Reach = { value: number };

interface InstanceNodes {
  foot: N;
  /** how far the instance is from the viewer */
  dist: N;
  /** the same as its levels of detail count it: longer for a small plant (`Planted.small`) */
  lod: N;
  /** the local point scaled and turned by the instance */
  place: (v: N) => N;
  turn: (v: N) => N;
  /** Direction of growth. The vertical component stays one to preserve sight lines. */
  axis: N;
  normal: (v: N) => N;
  /** the ground's normal under the plant */
  ground: N;
  /**
   * What is seen of a crown from afar, as one normal: the upper quarter of it that faces the viewer, on its hillside
   * (`canopyFace`). The far levels are lit by this instead of their own round shapes (a field of dots, see the
   * impostors).
   */
  canopy: N;
  /** how directly the sun or moon is behind this plant */
  behind: N;
  /** 0 inside the garage's clearing … 1 */
  open: N;
  tint: N;
  seed: N;
  /**
   * How much of the sun's / moon's light the plant keeps on its hillside (0.4, an impostor 0.28, on a slope that faces away from a low
   * sun … 1): the shadow map reaches 60 m, and beyond it a forest on the dark side of a mountain shone like the one
   * on the lit side (`far`: from where on it counts; nearer, the shadow map and the lamps do the work).
   */
  shade: (far: boolean, first: boolean) => N;
}

/**
 * The instance's two attributes as shader nodes. instA: x, y, z, yaw; instB: height scale, girth, the ground's
 * slope and the tint in one number (`packLook`), lean + 8 × its smallness in steps (`SMALL_STEP`) + seed.
 */
function instanceNodes(town = false): InstanceNodes {
  const A: N = attribute('instA', 'vec4'), B: N = attribute('instB', 'vec4');
  const packed: N = floor(B.z);
  const sz: N = floor(packed.div(64));
  // the ground's normal, its horizontal part (6 bits each way)
  const slope: N = vec2(packed.sub(sz.mul(64)), sz).div(31.5).sub(1);
  // A tree's mesh and atlas row already select its variant. Its former
  // three bits hold the lean towards the open side of the bank instead.
  const small: N = floor(B.w.div(8));
  const lean: N = floor(B.w).sub(small.mul(8)).mul(0.025);
  const axis: N = vec3(slope.x.mul(lean), 1, slope.y.mul(lean));
  // (how far the slope leans away from the light, as seen from above)
  const away: N = slope.dot((keyDir as N).xz).negate();
  const foot: N = A.xyz;
  const c: N = cos(A.w), s: N = sin(A.w);
  const turn = (v: N): N => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  const girth: N = B.x.mul(B.y);
  const dist: N = foot.sub(viewer).length();
  // (in a town the slope only says which way the crown leans: the street under it is level)
  const ground: N = town ? vec3(0, 1, 0) : vec3(slope.x, float(1).sub(slope.dot(slope)).max(0.05).sqrt(), slope.y);
  const toViewer: N = viewer.xz.sub(foot.xz);
  const facing: N = toViewer.div(max(toViewer.length(), 0.001));
  // (how far the sun or the moon stands behind the crowns, seen from the viewer: 0 beside or behind the viewer … 1)
  const keyFlat: N = (keyDir as N).xz;
  const behind: N = max(keyFlat.dot(facing).div(max(keyFlat.length(), 0.001)).negate(), 0);
  return {
    foot,
    dist,
    lod: dist.mul(small.mul(SMALL_STEP).add(1)),
    turn,
    axis,
    place: (v: N) => v.mul(vec3(girth, B.x, girth)),
    // Inverse transpose of the scale, up to a common factor.
    normal: (v: N) => turn(vec3(v.x, v.y.mul(B.y), v.z)).normalize(),
    ground,
    behind,
    canopy: ground.add(vec3(facing.x, 0, facing.y).mul(canopyFace.mul(behind))).normalize(),
    open: smoothstep((clearing as N).z.sub(3), (clearing as N).z, foot.xz.sub((clearing as N).xy).length()),
    tint: fract(B.z),
    seed: fract(B.w),
    shade: (far: boolean, first: boolean) => {
      if (town) return float(1);
      const dim: N = smoothstep(0.05, 0.45, away).mul(far ? 0.72 : 0.6);
      const beyond: N = smoothstep(55, 110, foot.sub(viewer).length());
      const own: N = float(1).sub(far ? dim : dim.mul(beyond));
      // The first pass only supplies a sky-lit fallback at mismatched depths.
      // Keep the slope there and look up the ridge's shadow once, in the lit pass.
      if (!landShade || first) return own;
      // in the shadow a ridge throws across the valley (the land's baked shade, read at two thirds of a grown
      // tree's height): the trees near the camera lose the sun through the shadow's node, these here
      const light: N = bakedShade(landShade, foot.add(vec3(0, B.x.mul(8), 0))).toVar();
      // The atlas also gives the light reaching the forest floor. Only part of
      // that shadow reaches up into the crown, most of it falls on the trunk.
      const cast: N = mix(0.44, 1, mix(light.x, light.y, 0.38));
      return own.min(far ? cast : mix(1, cast, beyond));
    },
  };
}

/** what a species looks like beyond its textures */
export interface PlantLook {
  /** Turn the shared mesh (including the shadow hull) about its root to follow each variant's trunk, in radians. */
  sharedYaw?: readonly number[];
  /** multiplies the leaf colour (linear) */
  tint?: [number, number, number];
  /** the same above quality low, which keeps `tint` */
  hue?: [number, number, number];
  /** how much light the leaves let through (the glow of a crown against the sun or a lamp) */
  translucency?: number;
  /** strength of the wind on it (a bush moves less than a tree top) */
  wind?: number;
  /** `rock`: no leaves, no wind; the texture pair is colour and the normal in the model's own frame (tools/blender/nature/iwa.py) */
  kind?: 'plant' | 'rock';
  /** rocks: how much moss grows on what faces the sky (0…1) */
  moss?: number;
  /** the stem in a photograph (`photoBark`, quality ultra) */
  bark?: PlantBark;
  /** 0…1 how far it lies along its slope instead of standing on it (creepers; bushes and trees 0) */
  drape?: number;
  /** at quality ultra one shape stands for all its variants up close too: it covers ground, nobody meets it by itself */
  alike?: boolean;
  /**
   * Its shapes differ in outline (a broadleaf's): on the mountain roads at quality high and ultra, and in the town, each keeps its own behind the
   * nearest level too, where otherwise the first stands for all (`ForestOptions.single`): a crown that takes on another's outline 25 m ahead dissolves on one side and
   * grows on the other, and half-way there its scraps hang in the sky like a flock of birds
   */
  outline?: boolean;
}

/** a species' bark from the photographed surfaces */
export interface PlantBark {
  layer: NatureLayer;
  /** its colour (linear) near the ground, and `high` up the stem where that is another one */
  low: [number, number, number];
  high?: [number, number, number];
  /** how often the picture goes round the stem, and m of stem to a picture (without them once, and as wide as high) */
  round?: number;
  metres?: number;
  /** 0…1 how much moss and algae climb it */
  moss?: number;
}

/**
 * What a species gives a shader: its textures and the numbers of its `PlantLook`. The shaders take them from the mesh
 * being drawn (`userData.kin`), not from their material: the species of a forest then share one material per level,
 * and with it one built shader and one GPU pipeline. A material per species was 75 of a course's 160 shaders, built
 * one after the other while the course loads.
 */
interface Kin {
  leaf: THREE.Texture;
  leafN: THREE.Texture | null;
  imp: THREE.Texture | null;
  impN: THREE.Texture | null;
  tint: THREE.Vector3;
  /** first U, cell width and row height of this species' eight-view atlas */
  cell: THREE.Vector3;
  wind: number;
  translucency: number;
  moss: number;
  /** the picture's number (-1: none), times round the stem, m of stem to a picture, moss */
  bark: THREE.Vector4;
  barkLow: THREE.Vector3;
  barkHigh: THREE.Vector3;
  drape: number;
}

function barkOf(look: PlantLook): Pick<Kin, 'bark' | 'barkLow' | 'barkHigh'> {
  const b = naturePhotos() && look.bark;
  if (!b) return { bark: new THREE.Vector4(-1, 1, 1, 0), barkLow: new THREE.Vector3(1, 1, 1), barkHigh: new THREE.Vector3(1, 1, 1) };
  const l = layerOf(b.layer), over = (c: readonly number[]) => new THREE.Vector3(...c.map((v, i) => v / l.mean[i]));
  return { bark: new THREE.Vector4(l.index, b.round ?? 1, b.metres ?? 1.4, b.moss ?? 0.5), barkLow: over(b.low), barkHigh: over(b.high ?? b.low) };
}

function kinOf(model: PlantModel, look: PlantLook, compact = false): Kin {
  const cell = model.variants[0]?.impostor?.cell;
  return {
    leaf: model.leaf, leafN: model.leafN, imp: model.imp, impN: model.impN,
    cell: cell ? new THREE.Vector3(cell[0], cell[2], cell[3]) : new THREE.Vector3(),
    tint: new THREE.Vector3(...((compact ? null : look.hue) ?? look.tint ?? [1, 1, 1])), wind: look.wind ?? 1, translucency: look.translucency ?? 1, moss: look.moss ?? 1, drape: look.drape ?? 0,
    ...barkOf(look),
  };
}

const kin = (() => {
  // the textures as nodes: a shader reads `texture(kin.leaf, uv)`, which follows this node's value
  const leaf: N = texture(), leafN: N = texture(), imp: N = texture(), impN: N = texture();
  const use = (k: Kin) => {
    leaf.value = k.leaf;
    if (k.leafN) leafN.value = k.leafN;
    if (k.imp) imp.value = k.imp;
    if (k.impN) impN.value = k.impN;
  };
  // A texture node cannot ask to be brought up to date per object (three.js sets its update type itself), so the
  // numbers do it for them: every one of these shaders has one, and it is asked for before the object's textures
  // are bound.
  const per = (start: number | THREE.Vector3 | THREE.Vector4, pick: (k: Kin) => number | THREE.Vector3 | THREE.Vector4): N =>
    (uniform(start as never) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
      const k = object?.userData.kin as Kin | undefined;
      if (!k) return undefined;
      use(k);
      return pick(k);
    });
  return {
    leaf, leafN, imp, impN, use,
    tint: per(new THREE.Vector3(1, 1, 1), (k) => k.tint),
    cell: per(new THREE.Vector3(), (k) => k.cell),
    wind: per(1, (k) => k.wind),
    translucency: per(1, (k) => k.translucency),
    moss: per(1, (k) => k.moss),
    drape: per(0, (k) => k.drape),
    bark: per(new THREE.Vector4(-1, 1, 1, 0), (k) => k.bark),
    barkLow: per(new THREE.Vector3(1, 1, 1), (k) => k.barkLow),
    barkHigh: per(new THREE.Vector3(1, 1, 1), (k) => k.barkHigh),
  };
})();

/** m from the viewer to where the photographed bark has gone over into the model's own */
const BARK_REACH = 85;
/** the bark's place in a plant's own picture (`nature_kit.py`: BARK_V, seen from above) */
const BARK_BAND = [776 / 1024, 1016 / 1024];

/**
 * The wood of a tree near by, from a photograph of such bark (quality ultra; the models' own band is 256 texels round a
 * stem, which a few metres off is a blur in patches). It goes once or twice round a stem and a bough by the model's own
 * coordinate, up a stem by the height, so that nothing turns back on itself, and every tree starts at another place of it.
 * Moss and algae climb from the foot, further on the side away from the sun. Gives the share that is such wood, its colour,
 * and the picture's slope and roughness; `leaf`: 1 where the plant's picture shows a leaf.
 */
function photoBark(I: InstanceNodes, veg: N, leaf: N) {
  const photos = naturePhotos()!;
  const scale: N = (attribute('instB', 'vec4') as N).x;
  const up: N = varying(vec4((positionGeometry as N).y.mul(scale), I.seed, smoothstep(BARK_REACH * 0.7, BARK_REACH, I.dist), step(veg.g.add(veg.a), 0.004)));
  const coat: N = uv();
  const share: N = step(BARK_BAND[0] - 0.004, coat.y).mul(step(leaf, 0.5)).mul(step(0, kin.bark.x)).mul(float(1).sub(up.z)).toVar();
  const stem: N = step(0.5, up.w);
  const round: N = coat.y.sub(BARK_BAND[0]).div(BARK_BAND[1] - BARK_BAND[0]);
  // (a bough is a fifth of the stem's girth: its bark is as much finer)
  const at: N = vec2(round.mul(mix(1, kin.bark.y, stem)), mix(coat.x.mul(2.3), up.x.div(kin.bark.z), stem)).toVar();
  const place: N = at.add(vec2(up.y.mul(7.31), up.y.mul(17.7))).toVar();
  const finer: N = exp2(sceneTextureBias);
  const dx: N = at.dFdx().mul(finer), dy: N = at.dFdy().mul(finer);
  const read = (t: THREE.DataArrayTexture): N =>
    Fn(() => {
      const out: N = vec4(0.5, 0.5, 0.9, 1).toVar();
      const p: N = vec2(place).toVar(), x: N = vec2(0, 0).toVar(), y: N = vec2(0, 0).toVar(), l: N = kin.bark.x.max(0).add(0.5).floor().toInt().toVar();
      // (assigned here: what only `grad` reads would be worked out inside the branch, where the neighbours' values are missing)
      x.assign(dx);
      y.assign(dy);
      If(share.greaterThan(0.01), () => {
        out.assign((texture(t, p) as N).depth(l).grad(x, y));
      });
      return out;
    })().toVar();
  const shape: N = read(photos.surface), colour: N = read(photos.colour);
  const height: N = colour.a.sub(96 / 255).div(1 - 96 / 255);
  const north: N = (cameraWorldMatrix as N).mul(vec4(normalViewGeometry, 0)).z.negate();
  const patchy: N = sin(up.x.mul(2.3).add(up.y.mul(40))).mul(sin(at.x.mul(6.28).add(up.y.mul(23)))).mul(0.16);
  const moss: N = smoothstep(0.62, 1.02, exp(up.x.div(-1.1)).mul(0.6).add(north.mul(0.3)).add(patchy).add(height.mul(0.36)).add(kin.bark.w.sub(0.5).mul(0.7))).mul(0.85).toVar();
  const own: N = colour.rgb.mul(mix(kin.barkLow, kin.barkHigh, smoothstep(2.4, 6.5, up.x.add(patchy.mul(4)))));
  const green: N = vec3(0.052, 0.068, 0.02).mul(height.mul(0.9).add(0.45));
  // (a birch has no photograph: its white is a stem's in the open, in a stand it is grey, and black and furrowed at the foot)
  const pale: N = step(kin.bark.x, -0.5).mul(step(leaf, 0.5));
  return {
    share,
    bare: mix(1, smoothstep(0.1, 2.1, up.x.add(patchy.mul(4))).mul(0.4).add(0.2), pale) as N,
    colour: mix(own, green, moss),
    slope: shape.xy.mul(2).sub(1).mul(1.25),
    at,
    rough: mix(shape.z, 0.95, moss),
    open: shape.w,
  };
}

/**
 * The upright of a plant: straight up, or for what creeps (`PlantLook.drape`) its ground's normal, a little towards the light
 * and each patch some fifteen degrees its own way: all in one plane they had one brightness, and across a valley lay as strokes.
 */
const laidAlong = (I: InstanceNodes): N => {
  const a: N = I.seed.mul(2 * Math.PI);
  return (mix(vec3(0, 1, 0), I.ground.add(vec3(cos(a).mul(0.3), 0.2, sin(a).mul(0.3))), kin.drape) as N).normalize().toVar();
};
/** `v` turned the short way that takes the vertical into `up` */
const turnedTo = (up: N, v: N): N => {
  const w: N = vec3(up.z, 0, up.x.negate()), c: N = cross(w, v);
  return v.add(c).add(cross(w, c).div(up.y.add(1)));
};

/** what the picture's material and the depth-only one share: where a vertex goes and the cutout */
function plantNodes(span: Span, undergrowth: boolean, tree: boolean, first = false, town = false, soft = false) {
  const I = instanceNodes(town);
  const veg: N = attribute('veg', 'vec4');
  const S: N = span;
  const windK: N = kin.wind;
  // `sway`: the motion vector has the wind's own movement in it (the nearest level, and all at quality ultra: `windTold`). Further
  // away that movement is a fraction of a pixel a frame, and working the wind out a second time for the frame before doubled the
  // vertex stage of every tree under the upscaler (scene pass 8.9 ms against 4.7 ms without vegetation, 1440p quality)
  const position = (sway: boolean): N =>
    Fn(() => {
      // outside the level's span (and inside the garage's clearing) the instance is drawn at no size, at its foot
      const size: N = I.open.mul(step(S.x.sub(S.y), I.lod)).mul(step(I.lod, S.z));
      const lp: N = I.place(positionLocal).toVar();
      const offset: N = I.turn(lp).toVar();
      const normal: N = I.normal(normalLocal).toVar();
      if (tree) {
        offset.xz.addAssign(I.axis.xz.mul(lp.y));
        // Inverse transpose of the shear.
        normal.y.subAssign(I.axis.xz.dot(normal.xz));
      }
      if (!tree && town) {
        // (a street's shrubs are laid along their ground: what is clipped on a bank is as high above it everywhere)
        const falls: N = I.axis.xz.mul(5);
        offset.y.subAssign(falls.dot(offset.xz));
        normal.xz.addAssign(falls.mul(normal.y));
      }
      if (!tree && !undergrowth && !town) {
        // (a blanket of creepers lies along its slope: turned over with it. Sheared, its leaves hung as long strokes)
        const up: N = laidAlong(I);
        offset.assign(turnedTo(up, offset));
        normal.assign(turnedTo(up, normal));
      }
      // Lay the roots across their triangle. Let the taller blades grow upright above it.
      if (undergrowth) {
        const rise = offset.xz.dot(I.ground.xz).negate().div(I.ground.y).clamp(-0.24, 0.24);
        offset.y.addAssign(rise.mul(float(1).sub(smoothstep(0.04, 0.6, lp.y))));
      }
      const at: N = I.foot.add(offset).toVar();
      (normalLocal as N).assign(normal);
      const now: N = mix(I.foot, at.add(windPush(lp, veg, I.foot, I.seed, windNow).mul(windK)), size).toVar();
      const before: N = sway ? windBefore : keenLeaves(town) ? mix(windNow, windBefore, windTold) : null;
      (positionPrevious as N).assign(before ? mix(I.foot, at.add(windPush(lp, veg, I.foot, I.seed, before).mul(windK)), size) : now);
      return now;
    })();
  // per instance, worked out in the vertex stage: the dither's two thresholds and the cutout's (far cards keep
  // their thin twigs: a mip's alpha is the coverage, and half of it would leave the crown bald)
  const least: N = town ? mix(mix(0.5, 0.45, smoothstep(5, 50, I.dist)), 0.3, smoothstep(60, 170, I.dist)) : mix(0.5, 0.26, smoothstep(5, 50, I.dist));
  const fade: N = varying(vec4(remaining(S.x, S.y, I.lod), remaining(S.z, S.w, I.lod), (soft ? leafSpan(I.dist, least) : vec2(least, 0)) as N));
  const keen = keenLeaves(town), tex: N = keen ? (texture(kin.leaf, uv()) as N).bias(keen) : texture(kin.leaf, uv());
  // (in a town from a sharper mip, which still has the gaps between the leaves)
  const bough = !!keen && span.value.x > 0;
  const mask: N = (town ? streetLeaves(keen ? tex.a : tex.bias(-0.7).a, veg, fade.z, bough) : soft ? leafCut(tree ? laced(tex.a.mul(turnedLeaf()), veg, bough) : tex.a, fade.zw, veg.a) : (!undergrowth && !tree && naturePhotos() ? tex.a.mul(faceOn()) : tex.a).greaterThan(fade.z)).and(foliageFade(I, fade.x, fade.y));
  // x: the hillside's shade; y: 0 near … 1 beyond the shadow map's reach, where nothing stands between a tree and
  // the sun in this picture: there the light through the leaves and the wet shine are taken back (a whole forest
  // glowed against a low sun, and glittered under the moon in the rain)
  // Levels beginning within 60 m already receive the key's shadow (including the
  // atlas). Reserve the four extra reads per vertex for levels without that light.
  // In a town x: the sky its houses leave to this height of the crown, z: the same for `aoNode` (`cityCrownAt`).
  const far: N = smoothstep(50, 110, I.dist), street = town ? streetCrown(I, (positionGeometry as N).y) : null;
  const lit: N = street ? varying(vec3(street.open, far, street.ao)) : varying(vec2(span.value.x < 60 ? float(1) : I.shade(false, first), far));
  // As blades merge in the distance the hillside gives their average normal.
  // Trees blend towards their canopy normal as they approach the impostors.
  const weight = undergrowth ? mix(0.38, 0.69, smoothstep(5, 22, I.dist)) : smoothstep(45, 175, I.lod).mul(0.48);
  const ground: N = varying(vec4((cameraViewMatrix as N).mul(vec4(undergrowth ? I.ground : I.canopy, 0)).xyz, weight));
  return { I, veg, position, mask, tex, shade: town ? float(1) : lit.x, far: lit.y, sky: street ? { seen: lit.x, ao: lit.z, glow: varying(street.glow) as N } : null, ground };
}

/** the signs' and shops' light as it comes through the leaves from their other side: a street's crowns are green beside a lit front, not black */
const amongLeaves = (albedo: N, leaf: N, glow: N, tree: boolean): N => albedo.mul(leaf).mul(glow).mul(tree ? crownGlow : hedgeGlow);
/** … how much of it (live) */
export const crownGlow = uniform(8).setGroup(renderGroup);
/**
 * … and of what is planted low, a hedge at a kerb. It hangs before no lit front, and nobody sees it against one: with a crown's share it
 * was nine times as light as the pavement at its foot, a green lamp before a dark house, where photographs of Shinjuku by night have it a
 * dark green of 0.35 to 0.7 of the road beside it, and twice it only right before a shop.
 */
export const hedgeGlow = uniform(2.4).setGroup(renderGroup);
/** m: how a crown in a town takes the lamp whose head it grows round (`LampFieldNode`) */
const LAMP_SOFT = 3.5;
/** the share of the sky that is seen between a town's houses at `h` m (of the model) up an instance's stem, and the light of its signs there */
const streetCrown = (I: InstanceNodes, h: N) => cityCrownAt(I.foot.add(vec3(0, h.mul((attribute('instB', 'vec4') as N).x), 0)));

/** a stem in a street, of its bark as painted: soot and rain have darkened it, and in photographs it stands dark before the houses (as painted a park's stems in the sun were white posts) */
const TOWN_BARK = 0.56;

/**
 * The material of a level's meshes: bark and foliage from the species' one texture pair (`normals`: it has a normal
 * map). `second`: the lit pass of two (see the file's header): no cutout, only where the first pass left this very depth.
 */
function plantMaterial(normals: boolean, span: Span, second: boolean, sway: boolean, undergrowth: boolean, tree: boolean, compact: boolean, town = false, soft = false) {
  // A card covers hundreds of needles or leaves. A grazing GGX highlight over
  // that whole area turned backlit trees white even at very low specular intensity.
  // (a street's trees are met one by one, often against the sun: each would light up as it changed to the nearest level)
  const matt = compact || (tree && !sway);
  const mat = matt ? (town && !compact ? new ThinLeafMaterial() : new MeshLambertNodeMaterial()) : new LeafMaterial();
  mat.side = THREE.DoubleSide;
  const { I, veg, position, mask, tex, shade, far, sky, ground } = plantNodes(span, undergrowth, tree, false, town, soft);
  if (town) mat.userData.lampSoft = LAMP_SOFT;
  else mat.userData.foliage = true;
  mat.positionNode = position(sway);
  const keen = keenLeaves(town);
  const texN: N = normals ? (keen ? (texture(kin.leafN, uv()) as N).bias(keen) : texture(kin.leafN, uv())) : vec4(0.5, 0.5, 1, 1);
  if (second) {
    mat.depthFunc = THREE.EqualDepth;
    mat.depthWrite = false;
  } else mat.maskNode = mask;
  const leaf: N = texN.a;
  const hue: N = foliageTint(I.tint);
  const deep = tree && !compact;
  const ao: N = deep ? mix(crownShade(veg), 1, crownFill).toVar() : veg.r;
  // Albedo already carries the bough's occlusion. Ease the second application on
  // exposed, translucent leaves seen against the morning sun. Keep the shaded
  // core, wood and the moonlit silhouette, and taper out before the far canopy.
  const rim: N = tree
    ? varying(smoothstep(0.55, 0.95, I.behind).mul(float(1).sub(night)).mul(smoothstep(0.45, 0.8, ao)))
    : null;
  const through: N = tree ? mix(ao, 1, rim.mul(leaf).mul(float(1).sub(far))) : ao;
  const bark = deep && soft && normals && !town && naturePhotos() ? photoBark(I, veg, leaf) : null;
  const plain: N = tex.rgb.mul(mix(vec3(1), hue, leaf.mul(0.75).add(0.25)));
  // (a leaf in another's shade is dark in its wax too)
  const single: N = !compact && (town || (tree && soft)) ? leafByLeaf(veg, leaf, !!keen && span.value.x > 0).toVar() : float(1);
  const albedo: N = byNight(
    (bark ? mix(plain.mul(bark.bare), bark.colour.mul(bark.open.mul(0.5).add(0.5)), bark.share) : plain)
      .mul(ao.mul(0.8).add(0.2))
      .mul(deep ? boughTone(veg, leaf) : 1)
      .mul(single)
      .mul(town && tree ? mix(TOWN_BARK * (span.value.x > 0 ? 0.86 : 1), 1, leaf) : 1)
      .mul(mix(1, 0.68, wet))
      .mul(shade),
    lowGrowth(tree, town),
  );
  mat.colorNode = vec4(albedo, 1);
  mat.aoNode = sky ? ao.mul(sky.ao) : ao;
  const n: N = texN.rgb.mul(2).sub(1);
  const own: N = normals ? perturb(normalViewGeometry, vec3(n.xy.mul(0.86), n.z), uv()) : normalViewGeometry;
  const surface: N = bark ? mix(own, perturb(normalViewGeometry, vec3(bark.slope, 1), bark.at), bark.share) : own;
  mat.normalNode = (mix(surface, ground.xyz, ground.w) as N).normalize();
  // Three adds this term directly, with no Lambert 1/π. Keep transmission of a thin blade
  // comparable to its diffuse reflection at most. Wood, roots and inner branches stay in shade.
  const glow: N = albedo.mul(leaf).mul(through).mul(kin.translucency).mul(mix(0.29, 0.052, far));
  if (mat instanceof MeshLambertNodeMaterial) {
    // (below ultra the nearest level's stems have the whole sky's light from the reflection environment and those behind them none: a park's trees changed
    // from pale grey to black where they changed level. Each half way: `gathering` is 1 at ultra, whose surroundings are pictures of the place)
    // (a stem stands upright under its own crown: less than half the sky, or from the second level on the trunks of a park were white)
    const open: N = canopySky(albedo, town, single).mul(mix(town && tree && !compact ? mix(0.62, 0.4, gathering) : 0.4, 1, leaf));
    (mat as N).emissiveNode = sky ? open.mul(sky.seen).add(amongLeaves(albedo, leaf, sky.glow, tree)).mul(through) : open.mul(through);
    if (mat instanceof ThinLeafMaterial) mat.throughNode = glow;
    return mat;
  }
  // (the nearest level, whose light has the reflection environment in it, got a quarter of the sky the levels behind it get: in the shade the tree one
  // stood before was the blackest of its row, median 9 of 255 where the next had 21 and photographs 45)
  const near: N = undergrowth ? null : canopySky(albedo, town, single).mul(mix(town && tree ? mix(0.13, 0.4, gathering) : 0.4, 1, leaf)).mul(float(1).sub(night)).mul(nearSky).mul(tree ? (town ? 1 : 0.65) : 0.3);
  if (sky) (mat as N).emissiveNode = (near ? near.mul(sky.seen).add(amongLeaves(albedo, leaf, sky.glow, tree)) : amongLeaves(albedo, leaf, sky.glow, tree)).mul(through);
  else if (near && !compact) (mat as N).emissiveNode = near.mul(through);
  mat.metalness = 0;
  mat.envMapIntensity = 0.3;
  // (wet leaves shine, but not as mirrors: at 0.3 a forest in the rain glittered white under the moon, and at 0.5 the
  // boughs of a street's tree beside a lamp stood white)
  const dry: N = mix(0.92, 0.79, leaf);
  mat.roughnessNode = mix(bark ? mix(dry, bark.rough, bark.share) : dry, town ? 0.68 : 0.5, wet.mul(0.85).mul(float(1).sub(far)));
  // (far foliage is dark, and against a low sun or the moon its surface shine was more light than its colour: a
  // hillside of pale dots, whatever the leaves' colour was set to)
  mat.specularIntensityNode = mix(mix(0.36, undergrowth ? 0.14 : 0.25, leaf), 0.08, far).mul(ao);
  mat.thicknessColorNode = glow;
  mat.thicknessDistortionNode = float(0.4);
  mat.thicknessAmbientNode = float(0);
  mat.thicknessAttenuationNode = float(1);
  mat.thicknessPowerNode = float(3);
  mat.thicknessScaleNode = float(1);
  return mat;
}

/** The first of a tree level's two passes: the cutout, the depth, the motion vectors, and the colour under the sky's light. */
function firstMaterial(span: Span, sway: boolean, undergrowth: boolean, tree: boolean, town = false, soft = false) {
  const mat = new MeshBasicNodeMaterial();
  mat.side = THREE.DoubleSide;
  const { I, veg, position, mask, tex, shade, sky } = plantNodes(span, undergrowth, tree, true, town, soft);
  mat.positionNode = position(sway);
  mat.maskNode = mask;
  const hue: N = foliageTint(I.tint);
  mat.colorNode = vec4(byNight(tex.rgb.mul(hue).mul(veg.r.mul(0.8).add(0.2)).mul(mix(1, 0.68, wet)).mul(shade), lowGrowth(tree, town)).mul(sky ? skyLight.mul(sky.seen) : skyLight), 1);
  return mat;
}

/** a rock's own lightness against its map, at the buried foot and where it stands free */
export const rockLight = uniform(new THREE.Vector2(0.8, 1.7)).setGroup(renderGroup);

/** the mean of the boulders' own map (linear) */
const STONE = [0.112, 0.108, 0.1] as const;

/** the photographed face of a boulder: its grain (1 = the picture's mean), the world's normal bent by it, and the rest */
function stoneFace(world: N, moss: N) {
  const rock = layerOf('rock'), mossy = layerOf('rockMossy');
  const w: N = step(dice(2), moss.mul(1.4)).toVar();
  const p = photoOnLand(positionWorld as N, world, mix(rock.index, mossy.index, w), mix(rock.metres * 0.7, mossy.metres * 0.7, w), { turn: 1, steep: 1, bend: float(0.9), k: 3 });
  return { grain: (p.colour as N).div(mix(vec3(...rock.mean), vec3(...mossy.mean), w)) as N, normal: p.normal as N, rough: p.rough as N, open: p.open as N };
}

/** a rock: its colour and normal from the octahedral map, moss on what faces the sky, darker and shinier in rain */
function rockMaterial(normals: boolean, span: Span) {
  const mat = new MeshStandardNodeMaterial();
  mat.metalness = 0;
  mat.envMapIntensity = 0.4;
  const I = instanceNodes();
  const S: N = span;
  mat.positionNode = Fn(() => {
    const size: N = I.open.mul(step(S.x.sub(S.y), I.lod)).mul(step(I.lod, S.z));
    const at: N = mix(I.foot, I.foot.add(I.turn(I.place(positionLocal))), size).toVar();
    (normalLocal as N).assign(I.turn(normalLocal));
    (positionPrevious as N).assign(at);
    return at;
  })();
  const fade: N = varying(vec2(float(1).sub(smoothstep(S.x.sub(S.y), S.x, I.lod)), float(1).sub(smoothstep(S.z.sub(S.w), S.z, I.lod))));
  const d: N = dither();
  mat.maskNode = d.lessThan(fade.y).and(d.greaterThanEqual(fade.x));
  // (under a photograph only the stone's broad shape and tone from its own map: drawn cracks, specks of lichen and the
  // waves of its noise are what gave it away)
  const broad = naturePhotos() ? 3.6 : 0;
  const own = (t: N): N => (broad ? t.bias(broad) : t);
  const tex: N = own(texture(kin.leaf, uv()));
  const texN: N = normals ? own(texture(kin.leafN, uv())) : vec4(0.5, 1, 0.5, 0.5);
  // the normal in the rock's frame, turned with the instance: the world's
  const world: N = I.normal(texN.rgb.mul(2).sub(1));
  // The buried foot sits in shade and stays damp. The transition follows the bank, not world Y.
  const above: N = (positionWorld as N).sub(I.foot).dot(I.ground).div(attribute('instB', 'vec4').x);
  // Use the same decoded normal for the height and the buried offset.
  // Rocks have no wind, so the seed slot stores half their burial depth.
  const exposed: N = smoothstep(-0.025, 0.62, above.sub(I.seed.mul(2).mul(I.ground.y)));
  const moss: N = smoothstep(0.5, 0.82, world.y.mul(0.7).add(texN.a.mul(0.5))).mul(kin.moss).mul(mix(1, 0.74, exposed));
  const steep: N = float(1).sub(smoothstep(0.42, 0.86, I.ground.y));
  const shade: N = mix(0.82, 1.12, I.tint).mul(mix(1, 0.82, steep));
  // (quality ultra: the grain and the cracks of a stone from a photograph, mossy ones where the moss is; the model's own map,
  // 1024 texels round a boulder, says only where it is light and dark)
  const photo = naturePhotos() ? stoneFace(world, moss) : null;
  const stone: N = photo ? mix(vec3(...STONE), tex.rgb, 0.6).mul(photo.grain) : tex.rgb;
  const growth: N = photo ? vec3(0.062, 0.082, 0.026).mul(photo.grain.g.mul(0.8).add(0.3)) : vec3(0.075, 0.115, 0.035).mul(tex.g.mul(1.6).add(0.45));
  const albedo: N = mix(stone.mul(shade).mul(kin.tint), growth, moss).mul(mix(1, 0.62, wet));
  // Weathered stone is lighter than the soil it lies in (0.12…0.15 of the light): at 0.24…0.92 of the map, whose mean
  // is 0.11, the rocks of a moonlit or sunny bank were black holes in it. The foot has its own dark by `aoNode`.
  mat.colorNode = vec4(albedo.mul(mix((rockLight as N).x, (rockLight as N).y, exposed)).mul(mix(vec3(1), vec3(0.78, 0.85, 0.72), steep)), 1);
  mat.aoNode = photo ? mix(0.47, 1, exposed).mul(photo.open) : mix(0.47, 1, exposed);
  mat.roughnessNode = mix(mix(photo ? photo.rough : 0.88, 0.97, moss), mix(0.38, 0.7, moss), wet.mul(0.85));
  mat.normalNode = (cameraViewMatrix as N).mul(vec4(photo ? photo.normal : world, 0)).xyz.normalize();
  return mat;
}

/** the gaps between the leaves in a tree's shade (quality ultra; live for a pair: 0 = only the gaps between its boughs) */
export const sunflecks = uniform(1).setGroup(renderGroup);

/** soft noise of two sizes that repeats: 6.4 m of leaves, 128 texels a side (a shadow map is most of its cost in what each texel asks for) */
let leafGaps: THREE.DataTexture | undefined;
function gapsOf(side = 128) {
  if (leafGaps) return leafGaps;
  const cells = (n: number, salt: number) => {
    const hash = (i: number, j: number) => { const h = Math.sin(((i + n) % n) * 127.1 + ((j + n) % n) * 311.7 + salt) * 43758.5453; return h - Math.floor(h); };
    return (x: number, y: number) => {
      const i = Math.floor(x * n), j = Math.floor(y * n), u = x * n - i, v = y * n - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
      return (hash(i, j) * (1 - s) + hash(i + 1, j) * s) * (1 - t) + (hash(i, j + 1) * (1 - s) + hash(i + 1, j + 1) * s) * t;
    };
  };
  const large = cells(32, 0), small = cells(75, 7.3), data = new Uint8Array(side * side);
  for (let j = 0, k = 0; j < side; j++) for (let i = 0; i < side; i++) data[k++] = Math.round(255 * (large(i / side, j / side) * 0.6 + small(i / side, j / side) * 0.4));
  const t = (leafGaps = new THREE.DataTexture(data, side, side, THREE.RedFormat));
  t.name = 'gaps between leaves';
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * The material of the shadow meshes: only where the vertex goes and the cutout. `hull`: a tree's closed shape
 * (`hullOf`), one side of it, opened out along the outline by the nearest light-facing view of its crown. `dappled`: with
 * the gaps between its leaves (`sunflecks`; only for a picture gathered from many frames).
 */
function shadowMaterial(reach: Reach, hull: boolean, dappled: boolean) {
  const mat = new MeshBasicNodeMaterial();
  mat.side = hull ? THREE.FrontSide : THREE.DoubleSide;
  const I = instanceNodes();
  const veg: N = attribute('veg', 'vec4');
  mat.positionNode = Fn(() => {
    const size: N = I.open.mul(step(I.dist, reach as N));
    const lp: N = I.place(positionLocal).toVar();
    const offset: N = I.turn(lp).toVar();
    if (hull) offset.xz.addAssign(I.axis.xz.mul(lp.y));
    else offset.assign(turnedTo(laidAlong(I), offset));
    return mix(I.foot, I.foot.add(offset).add(windPush(lp, veg, I.foot, I.seed, windNow).mul(kin.wind)), size);
  })();
  if (hull) {
    // Reuse the crown as seen by Blender from the nearest bearing
    // to the sun. Keep the trunk and the sparse top of the hull whole.
    const yaw: N = attribute('instA', 'vec4').w;
    const az: N = atan(keyDir.x, keyDir.z).sub(yaw);
    const view: N = floor(fract(az.mul(1 / (2 * Math.PI)).add(1 / 16)).mul(8));
    const angle: N = view.mul(Math.PI / 4);
    // positionLocal already carries positionNode's world transform at this point.
    // Project the unplaced hull so the pattern turns and sways with the tree.
    const at: N = positionGeometry, x: N = at.xz.dot(vec2(cos(angle), sin(angle).negate())), row: N = attribute('atlas', 'vec4');
    // The picture stands upright in the tree's axis. Asked where the light enters the hull, metres before that, it was as much too high as the light
    // falls on the way: the shade of a crown began with a ruled edge under its boughs.
    const fall: N = (keyDir as N).y.div(max((keyDir as N).xz.length(), 0.001)).min(1), high: N = at.y.sub(at.xz.dot(vec2(sin(az), cos(az))).mul(fall).mul((attribute('instB', 'vec4') as N).y)).toVar();
    const u: N = x.mul(row.x).add(0.5).clamp(0.005, 0.995);
    const coord: N = vec2(kin.cell.x.add(view.add(u).mul(kin.cell.y)), max(row.z.sub(high.max(0).mul(row.y)), row.w));
    const coverage: N = (texture(kin.imp, coord) as N).a;
    // (the stem is whole, however thick; elsewhere the picture is asked from a hand's width beside the axis on)
    const kind: N = varying(veg.a), crown: N = max(smoothstep(0.02, 0.14, kind), smoothstep(0.16, 0.3, x.abs()).mul(step(0.004, kind)));
    const facing: N = (varying(I.turn(normalLocal)) as N).normalize().dot(keyDir as N).abs();
    const limit: N = mix(0.36, 0.08, smoothstep(0.1, 0.58, facing));
    // (the picture of the crown holds its boughs; between them a crown is leaves, and the sun comes through by the gaps of a hand's width:
    // at ultra the shade of a tree is dappled, its light blurred by how far it fell, and no longer a few smooth shapes)
    const boughs: N = coverage.greaterThan(mix(-0.15, limit, crown)).and(high.greaterThan(crown.sub(1)));
    mat.maskShadowNode = dappled ? boughs.and((texture(gapsOf(), vec2(x, high).div(6.4)) as N).r.greaterThan(sunflecks.mul(gathering).mul(crown).mul(0.4))) : boughs;
  } else mat.maskShadowNode = (texture(kin.leaf, uv()) as N).a.greaterThan(0.4);
  return mat;
}

/**
 * The impostors' material: a card that turns to the viewer about the vertical and shows the nearest of the eight
 * views on trees that meet their mesh levels. On distant hills a fixed view keeps a crown from changing its entire
 * silhouette each time the camera crosses a sector boundary. `pass`: the cutout and depth first and the lighting only
 * where a card is seen. A far hillside is cards many deep, in the order of their distance from the road, not from
 * the viewer: lit in one pass, most of what was lit was then covered.
 */
function impostorMaterial(normals: boolean, span: Span, pass: 'first' | 'second' | 'single', town = false, soft = false) {
  const I = instanceNodes(town);
  const B: N = attribute('instB', 'vec4');
  // Half width, height, foot depth and the row's V. The cell size is shared by the species.
  const F: N = attribute('instC', 'vec4'), C: N = kin.cell;
  const S: N = span;
  const yaw: N = attribute('instA', 'vec4').w;
  const moving: N = yaw.lessThan(FIXED_VIEW);
  const to: N = viewer.xz.sub(I.foot.xz);
  const dir: N = to.div(max(to.length(), 0.001));
  // the view as the Blender bake framed it: from the azimuth (measured from +Z towards +X), picture x to the right
  const right: N = vec3(dir.y, 0, dir.x.negate());
  const corner: N = positionLocal;
  const lean = (t: N): N => {
    const ph: N = I.seed.mul(6.283).add(I.foot.x.mul(0.031)).add(I.foot.z.mul(0.047));
    const gust: N = sin(t.mul(0.7).add(ph)).mul(0.5).add(sin(t.mul(1.9).add(ph.mul(1.7))).mul(0.25)).add(0.35);
    // A cropped quad samples the same linear displacement between foot and full frame top.
    const h: N = F.y.mul(B.x).mul(1 / 16);
    return vec3(WIND.x, 0, WIND.y).mul(h.mul(h).mul(corner.y).mul(gust).mul(0.3).mul(kin.wind)).mul(windPower);
  };
  const position: N = Fn(() => {
    const size: N = I.open.mul(step(S.x.sub(S.y), I.lod));
    // (far away the cards are drawn wider: the crowns of a hillside close into a canopy, where trees a few pixels
    // wide with the dark ground between them were a grain; a street's trees stand apart at any distance)
    const wide: N = town ? float(1) : mix(1, soft ? mix(1.8, 1.25, firmCrowns) : 1.8, smoothstep(S.x, S.x.add(350), I.dist));
    const at: N = I.foot
      .add(right.mul(corner.x.mul(F.x).mul(B.x).mul(B.y).mul(wide)))
      .add(I.axis.mul(corner.y.mul(F.y).add(F.z).mul(B.x)))
      .toVar();
    const now: N = vec3(0).toVar(), before: N = vec3(0).toVar();
    If(moving, () => {
      now.assign(lean(windNow));
      before.assign(lean(windBefore));
    });
    (positionPrevious as N).assign(mix(I.foot, at.add(before), size));
    return mix(I.foot, at.add(now), size);
  })();
  const view: N = Fn(() => {
    const index: N = yaw.sub(FIXED_VIEW).toVar();
    If(moving, () => {
      const az: N = atan(dir.x, dir.y).sub(yaw);
      index.assign(floor(fract(az.mul(1 / (2 * Math.PI)).add(1 / 16)).mul(8)));
    });
    return index;
  })();
  const cell: N = varying(vec4(C.x.add(view.mul(C.y)), F.w, C.y, C.z));
  const coord: N = vec2(cell.x.add(uv().x.mul(cell.z)), cell.y.add(float(1).sub(uv().y).mul(cell.w)));
  // (z: how much of the card's height is drawn. Far away the texture's small mips mix a view with the cells around
  // it, and the trunk's foot of the variant in the row above showed as a dot in the air over every distant tree)
  const sparse: N = mix(0.45, 0.25, smoothstep(150, 600, I.dist));
  const fade: N = varying(
    vec3(remaining(S.x, S.y, I.lod), sparse, mix(1.0, 0.93, smoothstep(230, 600, I.dist))),
  );
  const crisp = soft && normals && !town, tex: N = crisp ? (texture(kin.imp, coord) as N).bias(crownRelief.x) : texture(kin.imp, coord);
  const hue: N = foliageTint(I.tint);
  // (a far hillside is a canopy: its trees stand in each other's shade. Lit one by one as if each stood alone they
  // were bright dots on the darker ground, a grain over the whole mountain at dawn)
  // (from where the impostors begin, so that the last mesh level hands over at the same brightness)
  const canopy: N = town ? float(1) : mix(1, 0.68, smoothstep(S.x, S.x.add(350), I.dist));
  const crown = town ? streetCrown(I, corner.y.mul(F.y).add(F.z)) : null, sky: N = crown && varying(vec2(crown.open, crown.ao)), signs: N = crown && varying(crown.glow);
  const shelter: N = mix(town ? 0.55 * TOWN_BARK : 0.55, 1.16, smoothstep(0.18, town ? 0.6 : 0.89, uv().y));
  const albedo: N = byNight(tex.rgb.mul(mix(vec3(1), hue, 0.85)).mul(mix(1, 0.68, wet)).mul(varying(I.shade(true, pass === 'first').mul(canopy))).mul(shelter), lowGrowth(true, town));
  const cut: N = soft ? leafCut(tex.a, varying(mix(leafSpan(I.dist, sparse), vec2(0.32, 0.13) as N, smoothstep(260, 520, I.dist).mul(firmCrowns).mul(softLeaves).mul(gathering) as N) as N), varying(I.seed)) : tex.a.greaterThan(fade.y);
  if (pass === 'first') {
    const first = new MeshBasicNodeMaterial();
    first.positionNode = position;
    first.maskNode = cut.and(foliageFade(I, fade.x, float(1))).and(uv().y.lessThan(fade.z));
    first.colorNode = vec4(albedo.mul(skyLight), 1);
    if (!town) shadedBefore(first, I.foot);
    return first;
  }
  const mat = new MeshLambertNodeMaterial();
  mat.positionNode = position;
  if (!town) shadedBefore(mat, I.foot);
  if (pass === 'single') {
    mat.maskNode = cut.and(foliageFade(I, fade.x, float(1))).and(uv().y.lessThan(fade.z));
  } else {
    mat.depthFunc = THREE.EqualDepth;
    mat.depthWrite = false;
  }
  // the baked normal is in the view's frame: right, up, towards the viewer
  const basis: N = varying(vec4(right.x, right.z, dir.x, dir.y));
  const n: N = normals ? (crisp ? (texture(kin.impN, coord) as N).bias(crownRelief.x) : (texture(kin.impN, coord) as N)).rgb.mul(2).sub(1).toVar() : vec3(0, 0, 1);
  // (what looks down or away lies between two leaf masses: less of any light gets there)
  const relief: N = crisp ? n.y.sub(0.52).mul(1.25).add(n.z.sub(0.32).mul(0.65)).mul(crownRelief.y).add(1).clamp(0.3, 1.7) : null;
  mat.colorNode = vec4(relief ? albedo.mul(relief) : albedo, 1);
  // (in the shade of a mountain there is the sky's light only, and that falls on the tops of the leaf masses and not under them: without
  // it every crown of such a slope was one smooth grey dab)
  const tops: N = normals && !town ? n.y.sub(0.54).mul(1.7).add(1).clamp(0.3, 1.5) : null;
  (mat as N).emissiveNode = sky ? canopySky(albedo, true).mul(sky.x).mul(mix(0.4, 1, smoothstep(0.1, 0.34, uv().y))).add(amongLeaves(albedo, float(0.7), signs, true)) : tops ? canopySky(relief ? albedo.mul(relief) : albedo).mul(tops) : canopySky(albedo);
  if (sky) (mat.aoNode = sky.y), (mat.userData.lampSoft = LAMP_SOFT);
  else if (tops) mat.aoNode = tops;
  const own: N = vec3(basis.x.mul(n.x).add(basis.z.mul(n.z)), n.y, basis.y.mul(n.x).add(basis.w.mul(n.z)));
  // (far away a tree is lit as its hillside's canopy is, from the side the viewer sees (`InstanceNodes.canopy`): with
  // its own round shape every tree of a sunlit slope had a bright side and a dark one, a few pixels each, and the
  // slope was a field of dots instead of a canopy)
  const flat: N = varying(vec4(I.canopy, smoothstep(S.x.sub(S.y), S.x.add(210), I.lod).mul(soft ? mix(0.36, 0.12, firmCrowns) : 0.36).add(0.34)));
  const world: N = mix(own, flat.xyz, flat.w);
  mat.normalNode = (cameraViewMatrix as N).mul(vec4(world, 0)).xyz.normalize();
  // (a tree this far away is out of the lamps' and the headlights' reach; a town's lamps are lit that far and further)
  if (farLights && !town) mat.lightsNode = lights(farLights) as N;
  return mat;
}

// ------------------------------------------------------------------------------------------------ instances

function instanced(base: THREE.BufferGeometry, capacity: number, frames?: Float32Array) {
  const stride = frames ? IMPOSTOR_STRIDE : STRIDE;
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const name of Object.keys(base.attributes)) geo.setAttribute(name, base.attributes[name]);
  // (not DynamicDrawUsage: the renderer uploads a dynamic buffer every frame, changed or not)
  const data = new THREE.InstancedInterleavedBuffer(frames ?? new Float32Array(Math.max(1, capacity) * stride), stride, 1);
  const names = ['instA', 'instB', 'instC'];
  for (let k = 0; k * 4 < stride; k++) geo.setAttribute(names[k], new THREE.InterleavedBufferAttribute(data, 4, k * 4));
  geo.instanceCount = 0;
  return { geo, data };
}

/** a plant to stand somewhere */
export interface Planted {
  /** index into the forest's species, and the shape variant */
  species: number;
  variant: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** height scale and girth (width relative to it) */
  scale: number;
  girth: number;
  /** 0 … 1 across the species' range of leaf colour */
  tint: number;
  /** the ground's normal under it, x and z (default: level ground) */
  nx?: number;
  nz?: number;
  /** 0…1 share of the maximum lean down a slope (about ten degrees on a cliff). */
  lean?: number;
  /** A rock's vertical burial depth in model units (less than two). */
  embed?: number;
  seed: number;
  /**
   * How small it is: a tree a third as tall is as small in the picture at 30 m as a grown one at 90 m, and changes
   * to its coarser levels that much nearer (1, the default: full-grown … 3.1; kept in steps of 0.3). A sapling by
   * the road was drawn with the 17 000 triangles of the nearest level, as its grown neighbour.
   */
  small?: number;
  /** it never comes near the viewer (far from the road): an impostor only */
  far?: boolean;
  /** 'baked' casts only into the course's far shade. Nearby plants also cast in the live map. */
  casts?: boolean | 'baked';
  /** how far from the road it stands (m): the impostors are drawn in this order, nearest first (see the file's header) */
  order?: number;
}

export interface ForestSpecies {
  model: PlantModel;
  look: PlantLook;
}

export interface ForestOptions {
  /** where each mesh level ends (m): lod0, lod1, lod2; the impostors take over from there (or nothing: `impostors: false`) */
  ranges: [number, number, number];
  /** how far around the viewer the trees throw shadows (0: none) */
  shadows: number;
  /**
   * `map`: that distance counts from the middle of the sun's / moon's shadow map instead (`LightRig.aimKey` lays the
   * map out ahead of the camera: the trees in it are not the ones around the viewer)
   */
  shadowsAt?: 'viewer' | 'map';
  impostors?: boolean;
  /** side of a chunk (m) */
  chunk?: number;
  receiveShadow?: boolean;
  /** most instances a mesh of each level holds (lod0, lod1, lod2, shadow) */
  capacity?: [number, number, number, number];
  /** how far the viewer moves before a level's instances are picked again (m; lod0, lod1, lod2, shadow) */
  strides?: [number, number, number, number];
  /**
   * Levels (lod0, lod1, lod2, shadow) that draw every plant of a species with its first variant's shape (as tall as
   * its own): a draw call per species instead of one per variant, where the difference cannot be told (far, shadows).
   */
  single?: [boolean, boolean, boolean, boolean];
  /** the mesh levels are drawn in two passes, the cutout first and the lighting where it is seen (trees: see the file's header) */
  /** A single diffuse pass per level on devices with a small pixel budget. */
  compact?: boolean;
  prepass?: boolean;
  /** Short plants rooted across the ground's slope. No shadow mesh. */
  undergrowth?: boolean;
  /** street trees of the free mode's town instead of a hillside's forest (see the file's header) */
  town?: boolean;
  /** the leaves are cut out by chance (`softLeaves`), for a picture gathered from many frames */
  soft?: boolean;
  /** trees whose shapes differ in outline keep their own at the second and the third level (`PlantLook.outline`; all of `soft` and `town` do at the second) */
  outlines?: boolean;
  /**
   * Plants come and go (`put`, `take`): every species has its meshes from the start, for `capacity` plants each
   * whatever stands around, and its impostors for this many.
   */
  pool?: number;
}

interface LevelMesh {
  mesh: THREE.Mesh;
  /** the first pass' twin (`ForestOptions.prepass`) */
  pre: THREE.Mesh | null;
  geo: THREE.InstancedBufferGeometry;
  data: THREE.InstancedInterleavedBuffer;
  capacity: number;
  /** Match the height and direction of each variant, even on levels that share one mesh. */
  batches: { key: number; fit: number; yaw: number }[];
  tris: number;
  bounds: PlantBounds;
  /** Count before frustum rejection. Preserve the selection if the buffer fills. */
  picked: number;
  n: number;
}

interface Level {
  /** the shader's own limits of it (live for a probe: change `lo2`, `hi2` with it) */
  span: Span;
  /** squared picking distances by smallness step, including the overlap and travel until the next pick */
  lo2: number[];
  hi2: number[];
  reach: number;
  /** Where the vertex shader can give an instance a non-zero size, including its fade. */
  start: number;
  end: number;
  /** its instances are picked again when the viewer has moved this far (m) */
  stride: number;
  at: THREE.Vector3;
  /** the view it was picked for (`groundCone`) */
  az: number;
  half: number;
  meshes: LevelMesh[];
  sides: THREE.Vector3[];
}

// Side planes pass through the eye for a perspective camera. Keep the
// distance and ordering of the last pick even if just the pitch, roll or
// zoom changed. Only the main view is trimmed, never a shadow caster.
const sideFrustum = new THREE.Frustum();
const currentSides = sideFrustum.planes.slice(0, 4).map((p) => p.normal);
const viewClip = new THREE.Matrix4();
const viewEye = new THREE.Vector3();
// Limit on the change in a side normal from subpixel jitter after the update.
const JITTER = 0.01;

function sidePlanes(viewer: THREE.Vector3, view?: THREE.Camera) {
  if (!view || !(view as THREE.PerspectiveCamera).isPerspectiveCamera) return null;
  // groundCone has just updated the camera matrices.
  if (viewEye.setFromMatrixPosition(view.matrixWorld).distanceToSquared(viewer) > 0.0001) return null;
  sideFrustum.setFromProjectionMatrix(viewClip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  return currentSides;
}

function sameSides(saved: THREE.Vector3[], current: THREE.Vector3[]) {
  if (!saved.length) return false;
  for (let i = 0; i < 4; i++) if (saved[i].distanceToSquared(current[i]) >= TURN * TURN) return false;
  return true;
}

interface PlantBounds {
  low: number;
  high: number;
  radius: number;
  wind: number;
  lift: number;
  tree: boolean;
}

function plantBounds(base: THREE.BufferGeometry, sp: ForestSpecies, undergrowth: boolean): PlantBounds {
  const pos = base.getAttribute('position');
  let low = 0, high = 0, radius2 = 0;
  for (let i = 0; i < pos.count; i++) {
    low = Math.min(low, pos.getY(i));
    high = Math.max(high, pos.getY(i));
    radius2 = Math.max(radius2, pos.getX(i) ** 2 + pos.getZ(i) ** 2);
  }
  // windPush at maximum rain: gust <= 1.1, nod <= .12, flutter <= .024.
  const wind = sp.look.kind === 'rock' ? 0 : 1.35 * Math.abs(sp.look.wind ?? 1);
  // (what lies along its slope reaches up and down it, at its widest)
  const along = (sp.look.drape ?? 0) * Math.sqrt(radius2) * 1.8;
  return { low, high, radius: Math.sqrt(radius2), wind, lift: 0.145 * wind + (undergrowth ? 0.24 : 0) + along, tree: !!sp.model.imp };
}

function outside(sides: THREE.Vector3[], b: PlantBounds, dx: number, dy: number, dz: number,
  scale: number, girth: number, bits: number, stride: number) {
  const top = b.high * scale, bottom = b.low * scale;
  // The packed slope is in [-1,1] per component. Each step of lean
  // displaces the crown by at most sqrt(2) * 0.025 * its height.
  const shear = b.tree ? (bits & 7) * 0.036 * Math.max(top, -bottom) : 0;
  const width = b.radius * scale * girth + shear + b.wind * (0.085 + 0.0013 * top * top);
  const y = dy + (top + bottom) * 0.5;
  const h = (top - bottom) * 0.5 + b.lift;
  // Enclose the plant in a vertical capsule. For either end the change
  // in signed distance to a plane is at most its distance to the eye
  // times the change in the normal, plus the eye's travel. Allow jitter.
  const guard = stride + 0.05 + (stride ? TURN + JITTER : JITTER) * (Math.sqrt(dx * dx + y * y + dz * dz) + h);
  const limit = -(width + guard);
  return behind(sides[0], dx, y, dz, h, limit) || behind(sides[1], dx, y, dz, h, limit)
    || behind(sides[2], dx, y, dz, h, limit) || behind(sides[3], dx, y, dz, h, limit);
}

function behind(p: THREE.Vector3, x: number, y: number, z: number, h: number, limit: number) {
  return x * p.x + y * p.y + z * p.z + h * Math.abs(p.y) < limit;
}

// Between picks drop any unused tail from the draw, not from the buffer.
// A small batch can then skip both passes. Bound the work on dense grass
// by stopping after 96 instances, or at the first potential hit.
function visiblePrefix(lm: LevelMesh, sides: THREE.Vector3[], eye: THREE.Vector3, level: Level) {
  const a = lm.data.array as Float32Array;
  const stop = Math.max(0, lm.n - 96) * STRIDE;
  for (let i = (lm.n - 1) * STRIDE; i >= stop; i -= STRIDE) {
    const x = a[i] - eye.x, y = a[i + 1] - eye.y, z = a[i + 2] - eye.z;
    const lod = Math.sqrt(x * x + y * y + z * z) * (1 + SMALL_STEP * (a[i + 7] >> 3));
    if (lod > level.end + 0.02 || lod < level.start - 0.02) continue;
    if (!outside(sides, lm.bounds, x, y, z, a[i + 4], a[i + 5], a[i + 7], 0)) return i / STRIDE + 1;
  }
  return stop / STRIDE;
}

/** how tall a shape stands (m) */
function tall(geo: THREE.BufferGeometry) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  return Math.max(0.01, geo.boundingBox!.max.y);
}

/** The eight views are baked from lod0 in a frame with room above the crown.
 * Leave extra room when only the lite model's boughs are available. Crop the
 * quad and its UVs together, keeping the frame's original scale and root. */
function impostorQuad(model: PlantModel) {
  let top = 0;
  for (const v of model.variants) {
    const f = v.impostor, g = v.lods[0] ?? v.lods[1];
    if (!f || !g) {
      top = 1;
      break;
    }
    top = Math.max(top, (tall(g) - f.base) / f.height + (v.lods[0] ? 0.04 : 0.07));
  }
  top = Math.min(top, 1);
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, top, 0, -1, top, 0]), 3));
  quad.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, top, 0, top]), 2));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  return quad;
}
/**
 * The nearest level's place in the drawing order: its first passes before everything else in the scene (see the
 * file's header) but the vehicles; the lit passes after the road and the land (`drawOrder.ts`). (The sky is drawn
 * after every opaque thing, behind what the depth already holds: `Environment.skyMaterial`.)
 */
const FIRST = FOREST;
/** most instances a mesh of each level holds (lod0, lod1, lod2, shadow) */
const CAPACITY = [400, 1600, 6000, 3000];
/** how far the viewer moves before a level's instances are picked again (lod0, lod1, lod2, shadow) */
const STRIDES = [2, 4, 8, 8];

/** a species' impostors: every plant's, of which `count` rows are filled */
interface Cards {
  mesh: THREE.Mesh;
  count: number;
  species: number;
  geo: THREE.InstancedBufferGeometry;
  data: THREE.InstancedInterleavedBuffer;
}

/**
 * Plants in chunks; each mesh level of detail holds the plants within its span, picked plant by plant on the CPU
 * whenever the viewer has moved a few metres (a hero tree is 17 000 triangles: one too many is not free), with a
 * margin as wide as that move, inside which the shader draws the plant at no size (see the file's header).
 * A plant marked `far` never comes near the road: it is an impostor only. `update` once a frame with the camera.
 */
export class Forest {
  readonly group = new THREE.Group();
  private chunks: (Chunk & { key?: string })[];
  private levels: Level[] = [];
  private impostorMeshes: Cards[] = [];
  /** a pool's impostors by who brought them: rows per species */
  private readonly cards = new Map<string, Float32Array[]>();
  private reach = uniform(0);
  private shadowsAtMap = false;
  private readonly compact: boolean;
  private readonly undergrowth: boolean;
  private readonly town: boolean;
  private materials = new Map<number, THREE.Material>();
  /** per species: what its meshes hand to the shared shaders */
  private kins: Kin[];
  /** the trees the car's reflections show (see `MIRROR`): per species every impostor and the instances drawn */
  private mirrored: { span: Span; at: THREE.Vector3; trees: { cards: Cards; geo: THREE.InstancedBufferGeometry; data: THREE.InstancedInterleavedBuffer }[] } | null = null;
  /** every mesh is in the scene, empty or not (see `vegetationHold`) */
  private showingAll = true;
  private inReach: Chunk[] = [];
  private cone = { az: 0, half: Math.PI };
  count: number;

  constructor(private readonly species: ForestSpecies[], plants: Planted[], private readonly opts: ForestOptions) {
    this.compact = !!opts.compact;
    this.undergrowth = !!opts.undergrowth;
    this.town = !!opts.town;
    this.kins = species.map((sp) => kinOf(sp.model, sp.look, this.compact));
    const { count, chunks, total, totalCast, impostors, counts, all } = forestInstances(species, plants, opts);
    this.count = count;
    this.chunks = chunks;
    if (!opts.pool && (opts.shadows > 0 || !opts.compact)) shadowForests.set(this.group, { species, chunks });

    // the mesh levels and the shadow level (index 3)
    const [r0, r1, r2] = opts.ranges;
    const band = (r: number) => Math.min(14, Math.max(3, r * 0.2));
    const bounds = [0, r0, r1, r2];
    for (let l = 0; l < 4; l++) {
      const shadow = l === 3;
      const near = shadow ? 0 : bounds[l], far = shadow ? opts.shadows : bounds[l + 1];
      // (the last mesh level without impostors behind it fades out into nothing over a long band)
      const span = uniform(new THREE.Vector4(near, l === 0 ? 0 : band(near), far, l === 2 && !impostors ? far * 0.3 : band(far)));
      // A sapling changes level nearer than a grown tree, but the camera travels
      // just as many metres between picks. Scaling the margin too left gaps just
      // before a pick. Keep a little slack for rounding, the full guard for shadows.
      const stride = (opts.strides ?? STRIDES)[l];
      const margin = stride + (shadow ? 1.5 : 0.25);
      const lo2: number[] = [], hi2: number[] = [];
      for (let k = 0; k < 8; k++) {
        const scale = 1 + SMALL_STEP * k;
        lo2.push(Math.max(0, (near - span.value.y) / scale - margin) ** 2);
        hi2.push((far / scale + margin) ** 2);
      }
      const level: Level = {
        span, lo2, hi2, reach: far + margin, start: near - span.value.y, end: far, stride,
        at: new THREE.Vector3(1e9, 0, 0), az: 0, half: Math.PI, meshes: [], sides: [],
      };
      this.levels.push(level);
      if (far <= near) continue;
      species.forEach((sp, si) => {
        // (turned each its own way one patch of creepers, one clump of bamboo grass does for all: eight draw calls less)
        const alike = !!sp.look.alike && !!naturePhotos() && !opts.single?.[l], one = (!!opts.single?.[l] && !(sp.look.outline && (l === 1 ? opts.soft || opts.outlines || opts.town : l === 2 && opts.outlines))) || alike;
        const shape = (v: Variant) => (shadow ? (v.hull ?? v.lods[2]) : v.lods[l]);
        sp.model.variants.forEach((variant, vi) => {
          if (one && vi > 0) return;
          const base = shape(variant);
          if (!base) return;
          const drawn = sp.model.variants.map((_, j) => j).filter((j) => (one || j === vi) && shape(sp.model.variants[j]));
          const batches = drawn.map((j) => ({
            key: si * MAX_VARIANTS + j,
            fit: tall(shape(sp.model.variants[j])!) / tall(base),
            yaw: one ? sp.look.sharedYaw?.[j] ?? 0 : 0,
          }));
          const n = opts.pool ? Infinity : batches.reduce((sum, b) => sum + (shadow ? totalCast : total)[b.key], 0);
          if (!n) return;
          const capacity = Math.min(n, (opts.capacity ?? CAPACITY)[l] * (alike ? sp.model.variants.length : 1));
          const { geo, data } = instanced(base, capacity);
          const prepass = !shadow && !!opts.prepass && sp.look.kind !== 'rock';
          const mat = shadow ? this.material(si, 4 + (variant.hull ? 1 : 0), span) : this.material(si, l, span, prepass);
          const mesh = new THREE.Mesh(geo, mat as unknown as THREE.Material);
          mesh.frustumCulled = false;
          mesh.userData.kin = this.kins[si];
          mesh.name = `${sp.model.id}-v${vi}-${shadow ? 'shadow' : `lod${l}`}`;
          if (shadow) {
            mesh.castShadow = true;
            mesh.layers.set(SHADOW_LAYER);
          } else {
            // (a level that begins beyond the shadow map's reach, 60 m, takes no shadows: one texture read less)
            mesh.receiveShadow = opts.receiveShadow !== false && (near < 60 || this.town);
            mesh.renderOrder = FIRST + l;
          }
          this.group.add(mesh);
          let pre: THREE.Mesh | null = null;
          if (prepass) {
            pre = new THREE.Mesh(geo, this.material(si, 8 + l, span));
            pre.frustumCulled = false;
            pre.userData.kin = this.kins[si];
            pre.name = `${sp.model.id}-v${vi}-first${l}`;
            pre.renderOrder = FIRST - 1.5 + l * 0.1;
            this.group.add(pre);
          }
          const tris = shadow ? (geo.index ? geo.index.count / 3 : 0) : (sp.model.tris[vi]?.[l] ?? 0);
          level.meshes.push({ mesh, pre, geo, data, capacity, batches, tris, bounds: plantBounds(base, sp, this.undergrowth), picked: 0, n: 0 });
        });
      });
    }
    // (the shader's own limit counts from the viewer: with the map ahead of the camera the picking alone decides)
    this.shadowsAtMap = opts.shadowsAt === 'map';
    this.reach.value = this.shadowsAtMap ? 1e5 : opts.shadows;

    // the impostors: every plant of a species in one mesh that never changes (a pool's: when a part of the town comes or goes)
    if (impostors) {
      const span = uniform(new THREE.Vector4(r2, band(r2), 1e9, 1));
      species.forEach((sp, si) => {
        const n = counts[si];
        if (!sp.model.imp || !(n || opts.pool)) return;
        const { geo, data } = instanced(impostorQuad(sp.model), n, opts.pool ? new Float32Array(opts.pool * IMPOSTOR_STRIDE) : all[si]);
        geo.instanceCount = n;
        const mesh = new THREE.Mesh(geo, this.material(si, 13, span));
        mesh.frustumCulled = false;
        mesh.receiveShadow = this.town;
        mesh.userData.kin = this.kins[si];
        mesh.name = `${sp.model.id}-impostors`;
        mesh.renderOrder = FIRST + 3;
        // (a street's far trees stand side by side, not cards deep on a hillside: one pass)
        if (this.onePass) this.group.add(mesh);
        else {
          const pre = new THREE.Mesh(geo, this.material(si, 12, span));
          pre.frustumCulled = false;
          pre.userData.kin = this.kins[si];
          pre.name = `${sp.model.id}-impostors-first`;
          // (before the road and the land it stands in front of; lit after the nearer levels: `drawOrder.ts`)
          pre.renderOrder = DRAW_ORDER.impostorsFirst;
          this.group.add(pre, mesh);
        }
        const cards: Cards = { mesh, count: n, species: si, geo, data };
        this.impostorMeshes.push(cards);
        if (probing() && !this.compact) {
          const near = instanced(impostorQuad(sp.model), 0, new Float32Array(Math.min(opts.pool ?? n, MIRROR_ROOM) * IMPOSTOR_STRIDE));
          for (const pass of this.onePass ? [13] : [12, 13]) {
            const m = standIn(new THREE.Mesh(near.geo, this.material(si, pass, span)));
            m.frustumCulled = false;
            m.receiveShadow = mesh.receiveShadow;
            m.userData.kin = this.kins[si];
            m.name = `${sp.model.id}-mirrored${pass === 12 ? '-first' : ''}`;
            m.renderOrder = pass === 12 ? DRAW_ORDER.impostorsFirst : FIRST + 3;
            this.group.add(m);
          }
          this.mirrored ??= { span, at: new THREE.Vector3(1e9, 0, 0), trees: [] };
          this.mirrored.trees.push({ cards, ...near });
        }
      });
    }
  }

  /** the impostors are cut out and lit in one pass */
  private get onePass() {
    return this.compact || this.town;
  }

  /** Plants that have come to stand here (`ForestOptions.pool`); `key` takes them away again. Drawn as meshes only: `putFar`. */
  put(key: string, plants: Planted[]) {
    const { count, chunks } = forestInstances(this.species, plants, { chunk: this.opts.chunk, impostors: false, shadows: this.opts.shadows });
    this.chunks.push(...chunks.map((c) => ({ ...c, key })));
    this.count += count;
    this.pickAgain();
  }
  take(key: string) {
    this.chunks = this.chunks.filter((c) => {
      if (c.key !== key) return true;
      for (const set of c.sets.values()) this.count -= set.length / STRIDE;
      return false;
    });
    this.pickAgain();
  }
  private pickAgain() {
    for (const lv of this.levels) lv.at.set(1e9, 0, 0);
  }

  /** Impostors that have come (a pool's): seen from where the mesh levels end, whether or not their plants stand as meshes. */
  putFar(key: string, plants: Planted[]) {
    this.cards.set(key, forestInstances(this.species, plants, { chunk: 1e5, shadows: 0 }).all);
    this.layCards();
  }
  takeFar(key: string) {
    if (this.cards.delete(key)) this.layCards();
  }
  /** (all that is there again: a sheet of the town comes every few seconds, and a species' cards are some ten kB) */
  private layCards() {
    for (const m of this.impostorMeshes) {
      const to = m.data.array as Float32Array;
      let n = 0;
      for (const all of this.cards.values()) {
        const rows = all[m.species], room = Math.min(rows.length, to.length - n);
        to.set(room < rows.length ? rows.subarray(0, room) : rows, n);
        n += room;
      }
      m.count = m.geo.instanceCount = n / IMPOSTOR_STRIDE;
      m.mesh.visible = n > 0 || this.showingAll;
      if (!n) continue;
      m.data.clearUpdateRanges();
      m.data.addUpdateRange(0, n);
      m.data.needsUpdate = true;
    }
    this.mirrored?.at.set(1e9, 0, 0);
  }

  /**
   * One material per level (its span differs) for all the species (`Kin`); rocks, and species with and without a
   * normal map, are different shaders. `level` 4 / 5: the shadows' (cards / hull), 8…10: the first pass of level − 8,
   * 12 / 13: the impostors' first and second pass.
   */
  private material(species: number, level: number, span: Span, prepass = false) {
    const sp = this.species[species];
    const rock = sp.look.kind === 'rock';
    const normals = (!this.compact || rock) && !!(level >= 12 ? sp.model.impN : sp.model.leafN);
    const key = level < 4 || level >= 12 ? level + (rock ? 16 : 0) + (normals ? 32 : 0) : level;
    let m = this.materials.get(key);
    if (!m) {
      // (a shader is built with the textures the nodes hold then: real ones, of this kind)
      kin.use(this.kins[species]);
      if (level >= 12) m = impostorMaterial(normals, span, this.onePass ? 'single' : level === 12 ? 'first' : 'second', this.town, this.opts.soft) as unknown as THREE.Material;
      else if (level >= 8) m = firstMaterial(span, level === 8, this.undergrowth, !!sp.model.imp, this.town, this.opts.soft) as unknown as THREE.Material;
      else if (level >= 4) m = shadowMaterial(this.reach, level === 5, !!(this.opts.soft || this.town)) as unknown as THREE.Material;
      else m = (rock ? rockMaterial(normals, span) : plantMaterial(normals, span, prepass, level === 0, this.undergrowth, !!sp.model.imp, this.compact, this.town, this.opts.soft)) as unknown as THREE.Material;
      this.materials.set(key, m);
    }
    return m;
  }

  /**
   * `view`: the camera of the picture. Trim the mesh levels first by chunk and then by each
   * plant's extent, keeping a guard for the next few frames. The shadow level keeps the
   * original pick: what stands behind the camera can throw a shadow into the picture.
   */
  update(viewer: THREE.Vector3, view?: THREE.Camera) {
    this.pickMirrored(viewer);
    const cone = groundCone(view, this.cone);
    const planes = sidePlanes(viewer, view);
    const map = this.shadowsAtMap && farLights ? (farLights[0] as THREE.DirectionalLight).target.position : viewer;
    if (this.showingAll && !held) {
      this.showingAll = false;
      for (const lv of this.levels) for (const lm of lv.meshes) lm.mesh.visible = lm.n > 0, lm.pre && (lm.pre.visible = lm.n > 0);
      if (this.opts.pool) for (const m of this.impostorMeshes) m.mesh.visible = m.count > 0;
    }
    for (const lv of this.levels) {
      if (!lv.meshes.length) continue;
      const shadow = lv === this.levels[3];
      // (the trees of the shadow map are those around its middle)
      const target = shadow ? map : viewer;
      const current = shadow ? null : planes;
      const half = shadow ? Math.PI : cone.half;
      // (turned, or the view grown wider than the margin it was picked with)
      const turned = half < Math.PI ? Math.abs(Math.atan2(Math.sin(cone.az - lv.az), Math.cos(cone.az - lv.az))) + Math.max(0, half - lv.half) : lv.half < Math.PI ? 9 : 0;
      const repick = lv.at.distanceToSquared(target) >= lv.stride * lv.stride || turned >= TURN;
      const sides = lv.sides;
      // Pitch, roll and projection can move the side planes independently of the ground cone.
      // Such a change only filters the original pick. Keep that pick's centre and order.
      if (repick) {
        lv.at.copy(target);
        lv.az = cone.az;
        lv.half = half;
      } else if (current ? sameSides(sides, current) : !sides.length) continue;
      if (current) {
        for (let i = 0; i < 4; i++) (sides[i] ??= new THREE.Vector3()).copy(current[i]);
      } else sides.length = 0;
      const camera = lv.at;
      const fx = Math.cos(lv.az), fz = Math.sin(lv.az);
      const { lo2, hi2, reach } = lv;
      for (const lm of lv.meshes) lm.n = lm.picked = 0;
      // the chunks in reach, nearest first: what is drawn first hides what comes after it
      const near = this.inReach;
      near.length = 0;
      for (const c of this.chunks) {
        const cx = c.x - camera.x, cz = c.z - camera.z;
        // Most chunks are on other stretches of the road. Only the nearby
        // ones need an actual distance for the cone test and draw order.
        if (cx * cx + cz * cz > (reach + c.radius) ** 2) continue;
        c.d = Math.hypot(cx, cz);
        // (out of the picture: further to the side than the view and the chunk's own width, its crowns' reach included)
        const wide = c.radius + 9;
        if (lv.half < Math.PI && c.d > wide + 12 && Math.acos(Math.max(-1, Math.min(1, (cx * fx + cz * fz) / c.d))) > lv.half + Math.asin(wide / c.d)) continue;
        near.push(c);
      }
      near.sort((a, b) => a.d - b.d);
      for (const c of near) {
        for (const lm of lv.meshes) {
          const arr = lm.data.array as Float32Array;
          for (const batch of lm.batches) {
            const set = (shadow ? c.casters : c.sets).get(batch.key);
            if (!set) continue;
            const { fit, yaw } = batch;
            let n = lm.n, picked = lm.picked;
            for (let i = 0; i < set.length && picked < lm.capacity; i += STRIDE) {
              const dx = set[i] - camera.x, dy = set[i + 1] - camera.y, dz = set[i + 2] - camera.z;
              // (a small plant's distance counts longer: `Planted.small`; a shadow is as long whatever throws it)
              const small = shadow ? 0 : set[i + 7] >> 3;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > hi2[small] || d2 < lo2[small]) continue;
              picked++;
              const scale = Math.fround(set[i + 4] * fit);
              if (current && outside(sides, lm.bounds, dx, dy, dz, scale, set[i + 5], set[i + 7], lv.stride)) continue;
              const o = n++ * STRIDE;
              arr[o] = set[i];
              arr[o + 1] = set[i + 1];
              arr[o + 2] = set[i + 2];
              arr[o + 3] = set[i + 3] + yaw;
              arr[o + 4] = scale;
              arr[o + 5] = set[i + 5];
              arr[o + 6] = set[i + 6];
              arr[o + 7] = set[i + 7];
            }
            lm.n = n;
            lm.picked = picked;
          }
        }
      }
      // (a shadow map looks from the sun: what stands nearest to it is drawn first and hides the wood behind it, whose holes need not be looked up)
      if (shadow && farLights) for (const lm of lv.meshes) towardsLight(lm.data.array as Float32Array, lm.n, farLights[0] as THREE.DirectionalLight);
      for (const lm of lv.meshes) {
        lm.geo.instanceCount = lm.n;
        lm.mesh.visible = lm.n > 0 || this.showingAll;
        if (lm.pre) lm.pre.visible = lm.mesh.visible;
        if (!lm.n) continue;
        lm.data.clearUpdateRanges();
        lm.data.addUpdateRange(0, lm.n * STRIDE);
        lm.data.needsUpdate = true;
      }
    }
    if (planes && !this.showingAll) {
      for (let l = 0; l < 3; l++) {
        const level = this.levels[l];
        for (const lm of level.meshes) {
          if (!lm.n) continue;
          lm.geo.instanceCount = visiblePrefix(lm, planes, viewer, level);
          lm.mesh.visible = lm.geo.instanceCount > 0;
          if (lm.pre) lm.pre.visible = lm.mesh.visible;
        }
      }
    }
  }

  private pickMirrored(viewer: THREE.Vector3) {
    const m = this.mirrored;
    if (m) mirrorSpans.set(m.span, { near: 0, band: 0 });
    if (!m || m.at.distanceToSquared(viewer) < MIRROR_MOVE * MIRROR_MOVE) return;
    m.at.copy(viewer);
    for (const { cards, geo, data } of m.trees) {
      const rows = cards.data.array as Float32Array, end = cards.count * IMPOSTOR_STRIDE, to = data.array as Float32Array, room = to.length;
      let n = 0;
      for (let i = 0; i < end && n < room; i += IMPOSTOR_STRIDE) {
        const dx = rows[i] - viewer.x, dz = rows[i + 2] - viewer.z;
        if (dx * dx + dz * dz > MIRROR * MIRROR) continue;
        to.set(rows.subarray(i, i + IMPOSTOR_STRIDE), n);
        n += IMPOSTOR_STRIDE;
      }
      geo.instanceCount = n / IMPOSTOR_STRIDE;
      if (!n) continue;
      data.clearUpdateRanges();
      data.addUpdateRange(0, n);
      data.needsUpdate = true;
    }
  }

  /** what is being drawn: draw calls, instances and triangles per level (lod0, lod1, lod2, shadow, impostors) */
  stats() {
    const levels = this.levels.map((lv) => {
      let draws = 0, instances = 0, triangles = 0;
      for (const lm of lv.meshes) {
        if (!lm.mesh.visible || !lm.geo.instanceCount) continue;
        draws += lm.pre ? 2 : 1;
        instances += lm.geo.instanceCount;
        triangles += lm.geo.instanceCount * lm.tris;
      }
      return { draws, instances, triangles };
    });
    const count = this.impostorMeshes.reduce((s, m) => s + m.count, 0);
    const passes = this.onePass ? 1 : 2;
    levels.push({ draws: this.impostorMeshes.filter((m) => m.count > 0).length * passes, instances: count, triangles: count * 2 * passes });
    return { plants: this.count, chunks: this.chunks.length, levels };
  }
}
