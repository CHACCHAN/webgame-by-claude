import * as THREE from 'three';
import { discardVehicleScene, useVehicleTemplate, VehicleTemplates } from './vehicleCache';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, dot, materialColor, materialEmissive, normalGeometry, normalize, positionGeometry, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import type { Vec3 } from './tslNoise';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GhostData } from '../race/Ghost';
import type { Track } from '../track/Track';
import type { CarSpec } from '../vehicle/carSpecs';
import { TrainPath, TrainPoint } from './TrainPath';
import { liverySwatch, trainBogiePath, trainCars, trainModelKey, trainNoseZ, trainTailZ, type LampPair, type Livery, type TrainInfo } from '../vehicle/trains';
import { createCarMaterials, type CarRig } from './CarModel';
import { DIODE_PITCH } from './lampGlass';
import type { HullSource } from './shadowHull';
import { sharedVehicleTextures } from './sharedTextures';
import { loadTrainFile } from './trainDelivery';
import { hasSaloonGlass, loadSaloon, saloon, saloonEnds, saloonLight, saloonMap } from './trainInterior';
import { boxInView } from './sceneryBounds';
import { plainValue } from './ownRefresh';
import { accelerateVehicleRaycast } from './vehicleRaycast';
import { probing } from './reflectionProbe';
import { trainRoof } from './roadFilm';

/**
 * Three-car commuter trains (joke entries). The simulated vehicle is the leading car's front bogie; the cars are
 * drawn along the path that bogie has driven, so the whole train follows the road like rails. Cars are 20 m
 * apart (body 19.5 m) with bogie centres 13.8 m apart; the leading car's front is 2.85 m ahead of the bogie.
 * Car-local frame: +z forward, +x left, y = 0 at the road.
 */
export const TRAIN = { cars: 3, pitch: 20, bogies: 13.8, body: 19.5, floor: 1.15, bottom: 0.95, eave: 3.12, roof: 3.62 };
/** front of the leading car ahead of the simulated bogie (m) */
export const trainNose = (t: TrainInfo) => trainCars(t)[0].front;

/**
 * The trains' 3D models (public/models/trains/<key>.glb: nodes car0..car2), by model key: the train id, or
 * `<id>-<variant>` for a line's livery (`Livery.variant`: the same model painted and signed for that line).
 */
interface Template {
  scene: THREE.Object3D;
  cars: THREE.Object3D[];
  faces: Map<number, number>;
  lenses: Map<string, Lens[][]>;
}
const models = new VehicleTemplates<Template>();
const loading = new Map<string, Promise<void>>();
// All trains use the same three small normals. Some lines also share whole cab or side maps.
const COMMON_MAPS = /^(?:tr_nrm_(?:brushed|cast|rubber)|side|face|side_mr|face_mr|bay_mr|e5_body_mr)$/;

/** Load one model (once; a missing or broken file leaves the procedural cars, or the base model for a variant). */
export function loadTrainModel(key: string): Promise<void> {
  if (models.has(key)) return Promise.resolve();
  let p = loading.get(key);
  if (!p) {
    p = (async () => {
      try {
        loadSaloon();
        const gltf = await loadTrainFile(key, (parser) => sharedVehicleTextures(parser, COMMON_MAPS));
        const cars = [0, 1, 2].map((k) => gltf.scene.getObjectByName(`car${k}`));
        if (cars.every(Boolean)) {
          cars[0]!.traverse(accelerateVehicleRaycast);
          models.set(key, { scene: gltf.scene, cars: cars as THREE.Object3D[], faces: new Map(), lenses: new Map() });
        } else discardVehicleScene(gltf.scene);
      } catch (err) {
        console.warn(`train model ${key} not loaded`, err);
      }
    })().finally(() => loading.delete(key));
    loading.set(key, p);
  }
  return p;
}

/**
 * The leading car's face at a height of `up` m, in m ahead of the car's origin (the midpoint between its bogies), from
 * the model (rays from ahead, the frontmost hit); null while the model is not there. The cab view's eye stands just
 * ahead of it: an eye behind the face saw through it only where the camera's near plane (0.25 m) cut it away, and the
 * 90000's face, 0.26 m ahead of the eye, filled the picture (owner 12-03).
 */
export function trainFaceZ(id: string, up: number, line = id): number | null {
  // The same cab that buildTrain draws, including the fallback when a line's file failed.
  const key = models.has(line) ? line : id;
  const model = models.get(key);
  if (!model) return null;
  const car0 = model.cars[0];
  let z = model.faces.get(up);
  if (z === undefined) {
    car0.updateWorldMatrix(true, true);
    const toLocal = car0.matrixWorld.clone().invert();
    const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, -1).transformDirection(car0.matrixWorld);
    z = NaN;
    for (const x of [-0.4, 0, 0.4]) {
      for (const dy of [-0.15, 0, 0.15]) {
        ray.set(o.set(x, up + dy, 80).applyMatrix4(car0.matrixWorld), d);
        const hit = ray.intersectObject(car0, true)[0];
        if (hit) z = Math.max(Number.isNaN(z) ? -Infinity : z, hit.point.applyMatrix4(toLocal).z);
      }
    }
    model.faces.set(up, z);
  }
  return Number.isNaN(z) ? null : z;
}

/** Whether the model drawn for a livery is there (else the base model stands in until it is). */
export const trainModelReady = (id: string, l?: Livery) => models.has(trainModelKey(id, l));

export interface TrainRig {
  /**
   * place the cars behind the anchor (the leading bogie, at road level) along its driven path; `dt` (s) since the
   * last frame lets a maglev see its speed and float (0: a re-placement, it stays as it was)
   */
  update(anchor: THREE.Object3D, dt?: number): void;
  /** Place a fresh consist on the next grid or respawn pose. */
  startOnTrack(track: Track): void;
  /** Before a recorded pose, discard the old trail on a loop or a recorded jump. */
  replayOnTrack(track: Track, data: GhostData, time: number): void;
  setLivery(color: string): void;
  /** interior lights behind the side windows (0 = off, 1 = night) */
  setInterior(level: number): void;
  /** the three cars (each placed in the world by `update`: their matrix is their place) */
  readonly cars: readonly THREE.Object3D[];
}

const _d = new TrainPoint(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new TrainPoint();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

type Mat = 'body' | 'band' | 'band2' | 'door' | 'glass' | 'mask' | 'dark' | 'roof' | 'head' | 'tail' | 'sign' | 'lower';

/** Rectangle on a car side (z0..z1 along the car, y0..y1 up), both sides, a hair off the body. */
function side(out: Map<Mat, THREE.BufferGeometry[]>, mat: Mat, w: number, z0: number, z1: number, y0: number, y1: number, lift = 0.004) {
  for (const s of [1, -1]) {
    const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0).rotateY((s * Math.PI) / 2).translate(s * (w / 2 + lift), (y0 + y1) / 2, (z0 + z1) / 2);
    push(out, mat, g);
  }
}

/** Rectangle on an end face at z (facing +z when dir = 1). */
function face(out: Map<Mat, THREE.BufferGeometry[]>, mat: Mat, z: number, dir: number, x0: number, x1: number, y0: number, y1: number) {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
  if (dir < 0) g.rotateY(Math.PI);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
  push(out, mat, g);
}

function box(out: Map<Mat, THREE.BufferGeometry[]>, mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number) {
  push(out, mat, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
}

function push(out: Map<Mat, THREE.BufferGeometry[]>, mat: Mat, g: THREE.BufferGeometry) {
  // one attribute layout for merging (BoxGeometry/PlaneGeometry/ExtrudeGeometry all have position, normal, uv)
  if (!out.has(mat)) out.set(mat, []);
  out.get(mat)!.push(g.index ? g.toNonIndexed() : g);
}

/** Body cross-section: straight sides, a shallow roof with rounded shoulders. */
function shell(w: number) {
  const { bottom, eave, roof } = TRAIN;
  const s = new THREE.Shape();
  s.moveTo(-w / 2, bottom);
  s.lineTo(w / 2, bottom);
  s.lineTo(w / 2, eave);
  s.lineTo(w / 2 - 0.28, eave + 0.34);
  s.lineTo(w / 2 - 0.85, roof - 0.03);
  s.lineTo(-w / 2 + 0.85, roof - 0.03);
  s.lineTo(-w / 2 + 0.28, eave + 0.34);
  s.lineTo(-w / 2, eave);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: TRAIN.body, bevelEnabled: false }).translate(0, 0, -TRAIN.body / 2);
}

/** Door centres of a 20 m four-door commuter car. */
const DOORS = [-7.2, -2.4, 2.4, 7.2];

/** Side windows, doors and livery bands of one car. */
function sides(out: Map<Mat, THREE.BufferGeometry[]>, t: TrainInfo, liv: Livery, cab: number) {
  const w = t.width, L = TRAIN.body / 2;
  // windows between the doors (and towards the ends; a cab end has the cab window instead)
  const gaps: [number, number][] = [[-L + 0.9, -7.95], [-6.45, -3.15], [-1.65, 1.65], [3.15, 6.45], [7.95, L - 0.9]];
  for (const [z0, z1] of gaps) {
    if ((cab > 0 && z1 > 7) || (cab < 0 && z0 < -7)) {
      // cab: a short window for the driver, the rest body
      const zc = cab > 0 ? L - 1.1 : -L + 1.1;
      side(out, 'glass', w, zc - 0.35, zc + 0.35, 2.05, 2.8);
      continue;
    }
    side(out, 'glass', w, z0 + 0.15, z1 - 0.15, 1.95, 2.85);
  }
  const doorMat: Mat = t.front === 'e235' || t.front === 'tobu50000' ? 'band' : 'door';
  for (const z of DOORS) {
    side(out, doorMat, w, z - 0.68, z + 0.68, 1.12, 3.0, 0.006);
    side(out, 'glass', w, z - 0.5, z - 0.08, 1.95, 2.75, 0.01);
    side(out, 'glass', w, z + 0.08, z + 0.5, 1.95, 2.75, 0.01);
  }
  // bands (the length of the car; the doors cover them where they cross)
  const run = (mat: Mat, y0: number, y1: number) => side(out, mat, w, -L + 0.05, L - 0.05, y0, y1, 0.005);
  switch (t.front) {
    case 'e235':
      run('band', 3.0, 3.12);
      break;
    case 'e231':
      run('band', 1.72, 1.9);
      if (liv.band2) run('band2', 1.9, 1.98);
      run('band', 2.9, 3.0);
      break;
    case 'tobu50000':
      if (liv.band2) run('band', 2.9, 3.05);
      break;
    case 'tobu60000':
      run('band', 2.92, 3.08);
      for (const z of DOORS) side(out, 'band2', w, z + 0.7, z + 0.82, 1.2, 2.95, 0.007);
      break;
    case 'tobu8000':
      if (liv.band2) {
        run('band', 1.68, 1.82);
        run('band2', 1.6, 1.66);
        run('band', 2.92, 3.02);
      }
      break;
    case 'tobu10000':
    case 'tobu30000':
      run('band', 1.72, 1.86);
      break;
    case 'jnr103':
      break;
  }
}

/** Cab end: windscreen, destination sign, head and tail lamps and the colour of each series' face. */
function cabFace(out: Map<Mat, THREE.BufferGeometry[]>, t: TrainInfo, liv: Livery, dir: number) {
  const w = t.width, z = dir * (TRAIN.body / 2 + 0.012), hw = w / 2 - 0.05;
  const f = t.front;
  const lampY = f === 'tobu8000' || f === 'jnr103' ? 3.25 : 1.42;
  // face base
  const base: Mat = f === 'e235' || f === 'e231' || f === 'tobu50000' ? 'mask' : 'body';
  face(out, base, z, dir, -hw, hw, TRAIN.bottom, 3.25);
  const z2 = z + dir * 0.006;
  if (f === 'e235') face(out, 'band', z2, dir, -hw, hw, 3.0, 3.3);
  if (f === 'e231') {
    face(out, 'band', z2, dir, -hw, -hw + 0.32, TRAIN.bottom, 3.2);
    face(out, 'band', z2, dir, hw - 0.32, hw, TRAIN.bottom, 3.2);
  }
  if (f === 'tobu50000') face(out, liv.band2 ? 'band2' : 'band', z2, dir, -hw, hw, TRAIN.bottom, 1.7);
  if (f === 'tobu60000') face(out, 'band', z2, dir, -hw, hw, TRAIN.bottom, 1.75);
  if (f === 'tobu10000') face(out, 'lower', z2, dir, -0.8, 0.8, 1.9, 3.15);
  if (f === 'tobu8000' && liv.band2) face(out, 'band', z2, dir, -hw, hw, 1.62, 1.82);
  if (f === 'tobu10000' || f === 'tobu30000') face(out, 'band', z2, dir, -hw, hw, 1.72, 1.86);
  // windscreen: one sheet, or two with the through door between them
  const z3 = z2 + dir * 0.006;
  if (f === 'tobu8000' || f === 'tobu10000' || f === 'tobu30000' || f === 'jnr103') {
    face(out, 'glass', z3, dir, -hw + 0.18, -0.55, 2.0, 2.95);
    face(out, 'glass', z3, dir, 0.55, hw - 0.18, 2.0, 2.95);
    face(out, 'glass', z3, dir, -0.38, 0.38, 1.95, 2.9);
    face(out, 'dark', z2, dir, -0.45, 0.45, 1.05, 3.0);
  } else face(out, 'glass', z3, dir, -hw + 0.15, hw - 0.15, 1.95, 2.95);
  // destination sign
  face(out, 'sign', z3 + dir * 0.004, dir, -0.55, 0.55, f === 'jnr103' ? 2.95 : 2.98, f === 'jnr103' ? 3.12 : 3.2);
  // lamps: head (white) outside, tail (red) inside; the leading end shows white, the far end red
  const lz = z3 + dir * 0.006;
  const lead = dir > 0;
  if (f === 'jnr103') {
    face(out, lead ? 'head' : 'dark', lz, dir, -0.2, 0.2, 3.28, 3.45);
  } else {
    for (const s of [1, -1]) face(out, lead ? 'head' : 'dark', lz, dir, s * 0.95 - 0.16, s * 0.95 + 0.16, lampY - 0.07, lampY + 0.07);
  }
  const tailY = f === 'jnr103' ? 1.42 : lampY;
  for (const s of [1, -1]) face(out, lead ? 'dark' : 'tail', lz, dir, s * 1.18 - 0.07, s * 1.18 + 0.07, tailY - 0.06, tailY + 0.06);
  // skirt under the cab
  box(out, 'dark', 0, 0.78, dir * (TRAIN.body / 2 - 0.25), w - 0.4, 0.34, 0.12);
}

/** Bogies, underfloor equipment, roof units, pantograph (on the middle car), gangways. */
function running(out: Map<Mat, THREE.BufferGeometry[]>, t: TrainInfo, ends: [number, number], panto: boolean) {
  const r = t.wheel / 2;
  for (const zb of [TRAIN.bogies / 2, -TRAIN.bogies / 2]) {
    for (const s of [1, -1]) box(out, 'dark', s * 1.0, r + 0.12, zb, 0.14, 0.42, 2.7);
    box(out, 'dark', 0, r + 0.25, zb, 2.0, 0.22, 0.5);
    for (const za of [-1.05, 1.05]) {
      for (const s of [1, -1]) {
        const wheel = new THREE.CylinderGeometry(r, r, 0.14, 18).rotateZ(Math.PI / 2).translate(s * 0.72, r, zb + za);
        push(out, 'dark', wheel);
      }
    }
  }
  box(out, 'dark', 0, 0.72, 0, t.width - 0.6, 0.42, 7.5);
  box(out, 'roof', 0, TRAIN.roof + 0.15, 0, 2.1, 0.3, 4.2);
  if (panto) {
    box(out, 'dark', 0, TRAIN.roof + 0.08, -TRAIN.body / 2 + 3.2, 1.2, 0.14, 1.2);
    push(out, 'dark', new THREE.BoxGeometry(0.05, 1.1, 0.05).rotateX(-0.7).translate(0, TRAIN.roof + 0.55, -TRAIN.body / 2 + 3.0));
    push(out, 'dark', new THREE.BoxGeometry(0.05, 0.9, 0.05).rotateX(0.75).translate(0, TRAIN.roof + 0.95, -TRAIN.body / 2 + 2.9));
    box(out, 'dark', 0, TRAIN.roof + 1.28, -TRAIN.body / 2 + 3.2, 1.6, 0.05, 0.12);
  }
  // gangway ends between cars
  for (const [i, dir] of [[0, 1], [1, -1]] as const) {
    if (!ends[i]) continue;
    face(out, 'dark', dir * (TRAIN.body / 2 + 0.01), dir, -0.55, 0.55, 1.15, 3.0);
  }
}

function materials(t: TrainInfo, liv: Livery) {
  const metal = t.body !== 'painted';
  const body = new THREE.MeshStandardMaterial({
    color: metal ? (t.body === 'stainless' ? '#c7ccd1' : '#d4d7da') : (liv.body ?? '#f2f1ea'),
    metalness: metal ? 0.8 : 0.1,
    roughness: metal ? 0.4 : 0.5,
    envMapIntensity: 1.1,
  });
  const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
  return {
    body,
    band: std(liv.band),
    band2: std(liv.band2 ?? liv.band),
    door: body,
    glass: std('#10161c', { metalness: 0.5, roughness: 0.12, envMapIntensity: 1.4 }),
    mask: std('#14171b', { metalness: 0.3, roughness: 0.25 }),
    dark: std('#2a2c30', { metalness: 0.4, roughness: 0.7 }),
    roof: std(metal ? '#9ea3a8' : '#6d6f72', { metalness: 0.3, roughness: 0.6 }),
    sign: std('#201000', { emissive: '#ffb347', emissiveIntensity: 1.1 }),
    lower: std('#1e2a5a', { roughness: 0.4 }),
  };
}

/** brightness of the lit side windows at night */
const WINDOW_GLOW = 1.5;

/** the lit windows' controls of one train: the glow's level, and the band (y from, y to, the luminance up to which a texel is window) */
interface WindowGlow {
  glow: number;
  band: THREE.Vector3;
}
/** what a mesh of a model car tells the shared window nodes (`userData.trainWindows`) */
interface WindowPart {
  train: WindowGlow;
  layout: THREE.Vector4;
  ends: THREE.Vector4;
  /** the mesh's transform into the car's frame (meshopt quantization leaves a scale on every mesh), and its normal matrix */
  toCar: THREE.Matrix4;
  toCarN: THREE.Matrix3;
}
const partOf = (object: THREE.Object3D | null) => object?.userData.trainWindows as WindowPart | undefined;
const NO_MATRIX4 = new THREE.Matrix4(), NO_MATRIX3 = new THREE.Matrix3(), NO_BAND = new THREE.Vector3();
// ONE set of nodes for every train and every showing, the values read from the mesh drawn: a node per material
// (a uniform per train, per mesh) gave every train a shader of its own at every showing, built again each time it
// came into the garage (2.2–3.1 s for an E231 or an E5, 12-03; AGENTS.md: per-vehicle values in a TSL node)
const uToCar = plainValue(uniform(new THREE.Matrix4())).onObjectUpdate(({ object }) => partOf(object)?.toCar ?? NO_MATRIX4);
const uToCarN = plainValue(uniform(new THREE.Matrix3())).onObjectUpdate(({ object }) => partOf(object)?.toCarN ?? NO_MATRIX3);
const uGlow = plainValue(uniform(0)).onObjectUpdate(({ object }) => partOf(object)?.train.glow ?? 0);
const uBand = plainValue(uniform(new THREE.Vector3())).onObjectUpdate(({ object }) => partOf(object)?.train.band ?? NO_BAND);
let detailedGlass: Vec3 | undefined, plainGlass: Vec3 | undefined;
/** the interior light's emissive (built once, on first use): texels that are dark, face sideways and lie in the window band */
function windowEmissive() {
  const cached = saloonMap ? detailedGlass : plainGlass;
  if (cached) return cached;
  const carPos = varying(uToCar.mul(vec4(positionGeometry, 1)).xyz) as unknown as Vec3;
  const carNrm = varying(uToCarN.mul(normalGeometry)) as unknown as Vec3;
  const band = uBand;
  // the surface colour (map × colour)
  const lum = dot((materialColor as unknown as Vec3).rgb, vec3(0.2126, 0.7152, 0.0722));
  const win = smoothstep(band.z.mul(0.3), band.z, lum).oneMinus()
    .mul(smoothstep(0.6, 0.85, abs(normalize(carNrm).x)))
    .mul(smoothstep(band.x.sub(0.02), band.x.add(0.04), carPos.y))
    .mul(smoothstep(band.y.sub(0.04), band.y.add(0.02), carPos.y).oneMinus());
  const light = saloonMap ? saloonLight(carPos, uToCar, saloonMap, uGlow) : vec3(0.65, 0.585, 0.49).mul(uGlow);
  const lit = (materialEmissive as unknown as Vec3).add(light.mul(win));
  if (saloonMap) detailedGlass = lit;
  else plainGlass = lit;
  return lit;
}

/**
 * A copy of a model car's material with the night interior light: texels that are dark, face sideways and lie in
 * the window band glow (the models bake their windows into textures or plain dark colours, so there is no glass part
 * to light). The values are each mesh's (`WindowPart` on its `userData.trainWindows`), the nodes shared by all; so
 * one copy serves every mesh of a train with that material (it was one per mesh: 78 for an E231, 12-16).
 */
function lightWindows(src: THREE.Material): THREE.Material {
  const physical = (src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial === true;
  if (!physical && !(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) return src.clone();
  const mat = physical ? new MeshPhysicalNodeMaterial() : new MeshStandardNodeMaterial();
  // the plain material's values, maps included (its own copy(), not the node material's: `src` has no node slots)
  (physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial).prototype.copy.call(mat, src);
  mat.emissiveNode = windowEmissive();
  // (the express trains' roofs are part of the painted body)
  if (probing() && src.name === 'e5_body') mat.colorNode = trainRoof.washed;
  return mat as unknown as THREE.Material;
}

/** the roof's sheet, its walkways and ribs, the air conditioners' lids: what lies in the open on top of a car */
const ROOF = /_roof$|_ac$|^er_(rib|light)$/;
/** a copy of a roof's material with years of iron dust and soot on it (`roadFilm.ts`) */
function weathered(src: THREE.Material): THREE.Material {
  if (!(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) return src.clone();
  const mat = new MeshStandardNodeMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat, src as THREE.MeshStandardMaterial);
  mat.colorNode = trainRoof.colour;
  mat.roughnessNode = trainRoof.rough;
  mat.metalnessNode = trainRoof.metal;
  return mat as unknown as THREE.Material;
}

/** the cab's panes and the clear covers over its lamps (a `_cover` one cannot see through is a painted lid: the Keikyu's under its coupler) */
export const isPane = (m: THREE.Material) => /glass$|_lens$/.test(m.name) || (m.transparent && /_cover$/.test(m.name));
/**
 * How bright a street lamp's image in such a pane is at most. Two faces of glass send back about 6 % of the lamp's lens (22), and the
 * pane's own alpha (about 0.4) takes its share of this.
 */
const PANE_GLINT = 3;
/**
 * A train's own copy of a pane. What it mirrors lies in a clear coat, as on the cars' panes: there the moon, the sun and the lamps are
 * images of a size and a strength (`coatGlint.ts`). As a plain material's highlight the moon stood on the windscreen as a white ball.
 */
function pane(src: THREE.Material): THREE.Material {
  if (!(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) return src.clone();
  const mat = new MeshPhysicalNodeMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat, src as THREE.MeshStandardMaterial);
  Object.assign(mat, { specularIntensity: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  mat.userData.lampGlint = PANE_GLINT;
  // (it writes no motion of its own, and what is seen through it, the cab with its lit display, has its own: marked by the pane's opacity it was
  // hardly gathered over time and trembled with the camera's jitter)
  mat.userData.reactive = 0;
  // (the lights read the limit while the shader is built: it belongs to the shader's key)
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|glint:${PANE_GLINT}`;
  return mat as unknown as THREE.Material;
}

interface Lens {
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

/** Ray hits on this generation's cab. Only the vectors are shared, never a mesh, material or rig. */
function measureLenses(car: THREE.Object3D, pair: LampPair, end: number, reach: number) {
  car.updateMatrixWorld(true);
  const meshes: THREE.Object3D[] = [];
  car.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o);
  });
  const ray = new THREE.Raycaster();
  return [1, -1].map((s) => {
    const side: Lens[] = [];
    for (let i = 0; i < (pair.n ?? 1); i++) {
      ray.set(new THREE.Vector3(s * (pair.x + i * (pair.gap ?? 0)), pair.y, end * (reach + 3)), new THREE.Vector3(0, 0, -end));
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) continue;
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, end);
      // the models are double-sided: face the lens towards the side the ray came from
      if (n.z * end < 0) n.negate();
      side.push({ position: hit.point.addScaledVector(n, 0.015), normal: n });
    }
    return side;
  });
}

/**
 * Lenses for a pair of lamps on a model's cab end (`end` 1 = front, -1 = rear): each sits on the surface a ray from
 * ahead of the cab hits, a hair off it and facing out. Returns the lens centres (car frame).
 */
export function fitLamps(car: THREE.Object3D, pair: LampPair, end: number, reach: number, mat: THREE.Material, cache?: Map<string, Lens[][]>) {
  const key = [end, reach, pair.x, pair.y, pair.n ?? 1, pair.gap ?? 0].join('|');
  let sides = cache?.get(key);
  if (!sides) {
    sides = measureLenses(car, pair, end, reach);
    cache?.set(key, sides);
  }
  const geo = pair.round ? new THREE.CircleGeometry(0.5, 20).scale(pair.w, pair.h, 1) : new THREE.PlaneGeometry(pair.w, pair.h);
  // (whole diodes across and up: `lampGlass.ts`)
  const count = geo.getAttribute('uv'), across = Math.max(1, Math.round(pair.w / DIODE_PITCH)), up = Math.max(1, Math.round(pair.h / DIODE_PITCH));
  for (let i = 0; i < count.count; i++) count.setXY(i, count.getX(i) * across, count.getY(i) * up);
  const out: THREE.Vector3[] = [];
  for (const side of sides) {
    const centre = new THREE.Vector3();
    for (const { position, normal } of side) {
      const lens = new THREE.Mesh(geo, mat);
      lens.position.copy(position);
      lens.lookAt(_c.copy(position).add(normal));
      car.add(lens);
      centre.add(position);
    }
    if (side.length) out.push(centre.divideScalar(side.length));
  }
  return out;
}

export function buildTrain(spec: CarSpec, opts: { bodyColor?: string } = {}): CarRig & { train: TrainRig } {
  const t = spec.train!;
  const pick = (c?: string) => t.liveries.find((l) => liverySwatch(l) === c) ?? (c ? { ...t.liveries[0], band: c, band2: c } : t.liveries[0]);
  let liv = pick(opts.bodyColor);
  const carMats = createCarMaterials(spec, liv.band);
  let fallback: (ReturnType<typeof materials> & Record<'head' | 'tail', THREE.Material>) | undefined;

  const root = new THREE.Group();
  root.name = `train-${spec.id}`;
  const body = new THREE.Group();
  root.add(body);
  // the vehicle sim drives four wheels: empty stand-ins (the bogies are drawn with the cars)
  const wheels = [0, 1, 2, 3].map(() => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.add(spin);
    root.add(pivot);
    return { pivot, spin };
  });
  // the cars: placed in world space every frame (their container cancels the rig's own transform)
  const consist = new THREE.Group();
  consist.matrixAutoUpdate = false;
  root.add(consist);
  const cars: THREE.Group[] = [];
  const line = trainModelKey(spec.id, liv);
  const key = models.has(line) ? line : spec.id;
  const template = models.get(key);
  if (template) useVehicleTemplate(template.scene, root);
  const model = template?.cars;
  // the lights of the model drawn: the line's own when its cab differs, unless the base model stands in for it
  const lamps = (models.has(line) && liv.lamps) || t.lamps;
  // window band (y from, to) and the luminance up to which a texel there is window
  const windows: WindowGlow = { glow: 0, band: new THREE.Vector3(lamps?.windows?.[0] ?? 0, lamps?.windows?.[1] ?? 0, lamps?.windowLum ?? 0.1) };
  // the train's own copy of each of the model's materials (ghosts recolour them), one for all the meshes that have it
  const copies = new Map<THREE.Material, THREE.Material>();
  const hullSources: HullSource[] = [];
  for (let k = 0; k < TRAIN.cars; k++) {
    const car = new THREE.Group();
    car.matrixAutoUpdate = false;
    if (model) {
      // the model's car (shared geometry, own copies of the materials so ghosts can recolour them)
      const layout = saloon(spec.id, k, t.width);
      const ends = saloonEnds(spec.id, k, key);
      const piece = model[k].clone(true);
      hullSources.push({ template: model[k], clone: piece, moved: null });
      piece.position.set(0, 0, 0);
      piece.updateMatrixWorld(true);
      piece.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        accelerateVehicleRaycast(m); // Mesh.clone does not copy raycast.
        if (m.constructor === THREE.Mesh && !m.geometry.morphAttributes.position) m.intersectsFrustum = boxInView;
        const own = m.material as THREE.Material;
        const glazed = lamps && hasSaloonGlass(own.name);
        let copy = copies.get(own);
        if (!copy) copies.set(own, (copy = glazed ? lightWindows(own) : isPane(own) ? pane(own) : probing() && ROOF.test(own.name) ? weathered(own) : own.clone()));
        m.material = copy;
        if (glazed) {
          const toCar = m.matrixWorld.clone();
          m.userData.trainWindows = { train: windows, layout, ends, toCar, toCarN: new THREE.Matrix3().getNormalMatrix(toCar) } satisfies WindowPart;
        }
        m.castShadow = true;
        m.receiveShadow = true;
      });
      car.add(piece);
      consist.add(car);
      cars.push(car);
      continue;
    }
    fallback ??= { ...materials(t, liv), head: carMats.headlight, tail: carMats.taillight };
    const parts = new Map<Mat, THREE.BufferGeometry[]>();
    push(parts, 'body', shell(t.width));
    const cab = k === 0 ? 1 : k === TRAIN.cars - 1 ? -1 : 0;
    sides(parts, t, liv, cab);
    if (cab) cabFace(parts, t, liv, cab);
    running(parts, t, [k > 0 ? 1 : 0, k < TRAIN.cars - 1 ? 1 : 0], k === 1);
    for (const [mat, geos] of parts) {
      // drawn at the standard 20 m, stretched to the train's car length
      const mesh = new THREE.Mesh(mergeGeometries(geos)!.scale(1, 1, trainCars(t)[k].length / TRAIN.pitch), fallback[mat]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      car.add(mesh);
    }
    consist.add(car);
    cars.push(car);
  }

  const path = new TrainPath();
  const bogiePath = trainBogiePath(t);
  // a maglev: its speed seen from the anchor's motion, and how high it floats (m; it rises and settles in ~1.5 s)
  const lastHead = new THREE.Vector3();
  const previous = new THREE.Vector3();
  let kmh = 0, hover = 0, seen = false;
  let start: Track | undefined;
  let flat = false;
  let lastTime = -1;
  const train: TrainRig = {
    startOnTrack(track) {
      start = track;
      flat = !!track.design.flat;
      kmh = hover = 0;
      seen = false;
    },
    replayOnTrack(track, { intervalMs, frames }, time) {
      if (time === lastTime) return;
      // A respawn can be split across several render frames. Check the original
      // samples, including the interval we just left, so the jump never becomes
      // a bend. Allow twice the train's rated speed between recorded poses.
      if (lastTime < 0 || time < lastTime || time - lastTime > 0.25) this.startOnTrack(track);
      else {
        const limit = 2 * (t.vmax / 3.6) * (intervalMs / 1000);
        const end = Math.min(frames.length - 1, Math.ceil((time * 1000) / intervalMs));
        for (let i = Math.floor((lastTime * 1000) / intervalMs); i < end; i++) {
          const a = frames[i], b = frames[i + 1];
          if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > limit) {
            this.startOnTrack(track);
            break;
          }
        }
      }
      lastTime = time;
    },
    update(anchor, dt = 0) {
      anchor.updateWorldMatrix(true, false);
      _c.setFromMatrixPosition(anchor.matrixWorld);
      _f.set(0, 0, 1).transformDirection(anchor.matrixWorld);
      if (t.maglev && dt > 0) {
        const moved = seen ? lastHead.distanceTo(_c) : 0;
        // (a respawn or a new race jumps: no speed)
        if (moved > 30) kmh = hover = 0;
        else kmh += ((moved / dt) * 3.6 - kmh) * Math.min(1, dt * 4);
        const up = hover > 0 ? kmh > t.maglev.lift - 6 : kmh > t.maglev.lift;
        const step = (dt * t.maglev.height) / 1.5;
        hover = up ? Math.min(t.maglev.height, hover + step) : Math.max(0, hover - step);
        lastHead.copy(_c);
        seen = true;
      }
      // The chassis' lateral axis records the bank, limited to the road's cross-slope.
      const bank = flat ? 0 : THREE.MathUtils.clamp(_x.set(1, 0, 0).transformDirection(anchor.matrixWorld).y, -0.08, 0.08);
      if (start) {
        path.startOnTrack(start, _c);
        start = undefined;
      }
      path.advance(_c, _f, bank);
      consist.matrix.copy(anchor.matrixWorld).invert();
      consist.matrixWorldNeedsUpdate = true;
      let extra = 0, lastLean = 0, clearance = 0;
      cars.forEach((car, k) => {
        const [from, to] = bogiePath[k];
        const front = path.at(from + extra, _d);
        const rear = path.at(to + extra, _r);
        if (t.maglev) {
          // The L0 shares its bogies at the joints. On a bend the chord is
          // shorter than the distance along the trail. Sample a little farther
          // back, once per car, with a soft 60 cm limit even in a hairpin.
          const shortfall = to - from - front.distanceTo(rear) - 0.001; // ignore the first millimetre
          if (shortfall > 0) {
            extra += 0.6 * Math.tanh(shortfall / 0.6);
            path.at(to + extra, rear);
          }
        }
        _z.subVectors(front, rear).normalize();
        _x.crossVectors(UP, _z).normalize();
        _y.crossVectors(_z, _x);
        // One rigid body shares the lean of both bogies. The driving bogie alone
        // would tip all three cars into a bend before they reached it.
        const lean = (front.bank + rear.bank) * 0.5;
        if (lean) {
          _x.addScaledVector(_y, lean).normalize();
          _y.crossVectors(_z, _x);
        }
        // The upper corners swing into each other as the cars lean into a bend.
        // Allow for their approach at 3 m height (mean lean × sine of the turn),
        // at most 14 cm per joint. Leave the leading car where it was.
        if (k) {
          const turn = previous.z * _z.x - previous.x * _z.z;
          clearance += THREE.MathUtils.clamp(3 * (lean + lastLean) * 0.5 * turn, 0, 0.14);
        }
        previous.copy(_z);
        lastLean = lean;
        _e.addVectors(front, rear).multiplyScalar(0.5).addScaledVector(_z, -clearance);
        _m.makeBasis(_x, _y, _z).setPosition(_e.addScaledVector(_y, hover));
        car.matrix.copy(_m);
        car.matrixWorldNeedsUpdate = true;
      });
    },
    setLivery(color) {
      // a model keeps its own paint (another line's model: the garage builds the train again)
      const m = fallback;
      if (!m) return;
      liv = pick(color);
      m.band.color.set(liv.band);
      m.band2.color.set(liv.band2 ?? liv.band);
      if (t.body === 'painted') m.body.color.set(liv.body ?? '#f2f1ea');
    },
    setInterior(level) {
      windows.glow = level * WINDOW_GLOW;
    },
    cars,
  };

  // headlights on the leading car (its own frame: the nose at trainNoseZ), so in a bend they turn with the body;
  // on the simulated bogie they swung across the front of the car
  const nose = trainNoseZ(t) - 0.2;
  const anchors = {
    outlets: [],
    headlights: [new THREE.Vector3(0.95, 1.42, nose), new THREE.Vector3(-0.95, 1.42, nose)],
    taillights: [] as THREE.Vector3[],
  };
  // a model's own lamps are only painted on: glowing lenses over them (head lamps lead, tail lamps trail)
  if (template && lamps) {
    const head = fitLamps(cars[0], lamps.head, 1, trainNoseZ(t), carMats.headlight, template.lenses);
    if (head.length) anchors.headlights = head;
    anchors.taillights = fitLamps(cars[TRAIN.cars - 1], lamps.tail, -1, trainTailZ(t), carMats.taillight, template.lenses);
  }
  return { root, body, wheels, materials: carMats, headlightTargets: [], anchors, train, lampParent: cars[0], hullSources };
}

