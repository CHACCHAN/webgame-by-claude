import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeAttributes } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarId } from '../vehicle/carSpecs';
import { baked } from './mergeParts';
import { asset } from '../../files';

/**
 * The game's cars: textures, vertex shading, simplification and light positions are baked by tools/traffic-models.ts.
 * The town's own vehicles (tools/blender/traffic) come in the same four parts, with a texture each (`TrafficModel.skin`).
 */
export type TrafficPart = 'paint' | 'gloss' | 'matte' | 'lamp';
export const TRAFFIC_PARTS: TrafficPart[] = ['paint', 'gloss', 'matte', 'lamp'];
export const KIRIFURI_CARS = ['raijin', 'r34'] as const satisfies readonly CarId[];
/** Normalised glTF colours cannot exceed 1. Restore the lamp vertices' linear intensity after decoding. */
export const TRAFFIC_LAMP_GAIN = 2.4;

export interface TrafficModel {
  id: string;
  /** The parts in TRAFFIC_PARTS order share this vertex storage. Each still has its own local indices. */
  vertices: Record<string, THREE.BufferAttribute>;
  parts: Partial<Record<TrafficPart, THREE.BufferGeometry>>;
  /** lamp centres in the car's frame (+X left, +Z forward, ground at y = 0) */
  headlights: THREE.Vector3[];
  taillights: THREE.Vector3[];
  /** Projected onto the emissive triangles, both heads then both tails. */
  glare: THREE.Vector3[];
  /** Tread centres and half widths in metres. All copies share the same four points. */
  tyres: { foot: THREE.Vector3; halfWidth: number }[];
  /** pop-up headlamps (the glare is warm halogen) */
  popUps: boolean;
  /** They are modelled raised. What folds with them (1 per vertex, in the order of `vertices`), and how: the axis across
   * the car, y and z in metres, and the angle about +X that closes them. */
  pods: { on: Uint8Array; y: number; z: number; closed: number } | null;
  /**
   * One of the town's own vehicles: its texture. The colours of all that is not painted metal, and in the alpha: on paint
   * how much of the place is paint, on glass and matt parts 1 − how much of it glows, on a lamp how bright it burns there.
   * The corners' colours then say when: `traffic_shape.py` (`PLAIN` … `UNLIT`).
   */
  skin: THREE.Texture | null;
  /** … and what differs from one to the next: [u0, v0, u1, v1 of the texture, du, dv to the next picture, how many, 1 = the second one says that the taxi is taken] */
  variants: number[][];
  /** … and where its indicators are: left and right in front, left and right behind (else they are looked for beside the lamps) */
  turns: THREE.Vector3[] | null;
}

const cache = new Map<string, TrafficModel>();
const pending = new Map<string, Promise<void>>();

export function trafficModel(id: string) {
  return cache.get(id);
}

/** Each course asks only for its own copies. The caller can use its stand-in if a file is missing. */
export async function loadTrafficModels(ids: readonly string[]) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(ids.map((id) => {
    if (cache.has(id)) return;
    let job = pending.get(id);
    if (!job) {
      job = loader.loadAsync(asset(`/models/traffic/${id}.glb`))
        .then(({ scene }) => { cache.set(id, readModel(id, scene)); })
        .catch((err) => console.warn(`traffic model ${id} unavailable`, err))
        .finally(() => pending.delete(id));
      pending.set(id, job);
    }
    return job;
  }));
}

function readModel(id: string, scene: THREE.Group): TrafficModel {
  const { headlights, taillights, popUps, fold, feet, glare, variants, turns } = scene.userData;
  const tyres = (feet ?? []).map(([x, z, w]: number[]) => ({ foot: new THREE.Vector3(x, 0, z), halfWidth: w }));
  const lights = (pair: number[][]) => pair.map((xyz) => new THREE.Vector3().fromArray(xyz));
  const parts: TrafficModel['parts'] = {}, marks: Partial<Record<TrafficPart, ArrayLike<number>>> = {};
  let skin: THREE.Texture | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!mesh.isMesh) return;
    const part = mesh.material.name as TrafficPart;
    if (!TRAFFIC_PARTS.includes(part) || parts[part]) throw new Error(`unexpected traffic part: ${part}`);
    // Unpack quantised positions in metres for the instance transforms, body measurements and shadows.
    const geo = baked(mesh.geometry, mesh.matrixWorld);
    skin ??= (mesh.material as THREE.MeshStandardMaterial).map ?? null;
    if (part === 'lamp' && !skin) {
      const color = geo.getAttribute('color').array;
      for (let i = 0; i < color.length; i++) color[i] *= TRAFFIC_LAMP_GAIN;
    }
    geo.computeBoundingSphere();
    // Kept beside the attributes: one more on two of the nine would be another shader for them.
    if (fold) marks[part] = geo.getAttribute('_pod').array;
    geo.deleteAttribute('_pod');
    parts[part] = geo;
  });
  if (scene.userData.id !== id || TRAFFIC_PARTS.some((p) => !parts[p])) throw new Error(`incomplete traffic car: ${id}`);
  // Join the baked floats once, before publishing the model. Parked cars still
  // read the individual parts, while the motorway draws the whole shell.
  const vertices: TrafficModel['vertices'] = {};
  const ordered = TRAFFIC_PARTS.map((p) => parts[p]!);
  for (const name of Object.keys(ordered[0].attributes)) {
    const a = mergeAttributes(ordered.map((g) => g.getAttribute(name) as THREE.BufferAttribute));
    vertices[name] = a;
    let start = 0;
    for (const g of ordered) {
      const end = start + g.getAttribute(name).array.length;
      g.setAttribute(name, new THREE.BufferAttribute(a.array.subarray(start, end), a.itemSize, a.normalized));
      start = end;
    }
  }
  const pods = fold ? { on: Uint8Array.from(TRAFFIC_PARTS.flatMap((p) => Array.from(marks[p]!))), y: fold[0], z: fold[1], closed: fold[2] } : null;
  return {
    id, parts, vertices, popUps, pods, tyres, skin, variants: variants ?? [], turns: turns ? lights(turns) : null,
    headlights: lights(headlights), taillights: lights(taillights), glare: lights(glare ?? [...headlights, ...taillights]),
  };
}

/** Each world owns its GPU attributes. The immutable baked vertex arrays
 * can stay in the cache when either course is retired. */
export function trafficShell(model: TrafficModel, names = Object.keys(model.vertices)) {
  const g = new THREE.BufferGeometry();
  for (const name of names) {
    const a = model.vertices[name];
    g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  const count = TRAFFIC_PARTS.reduce((n, k) => n + model.parts[k]!.index!.count, 0);
  const index = model.vertices.position.count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  let base = 0, at = 0;
  for (const key of TRAFFIC_PARTS) {
    const part = model.parts[key]!;
    for (const i of part.index!.array) index[at++] = base + i;
    base += part.attributes.position.count;
  }
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
