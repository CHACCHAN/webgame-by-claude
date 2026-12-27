import * as THREE from 'three';
import type { LightRig } from '../render/LightRig';
import { Forest, loadVegetation, plantModel, type ForestSpecies, type PlantLook, type PlantModel, type Planted, type VegetationQuality } from '../render/vegetation';
import type { Near } from './CityStream';
import { PROP, TREE } from './format';
import { hash } from './mesh';
import { STREET_TREES, THING } from './planting';

/**
 * The town's trees and the azaleas along its kerbs and on its banks (`planting.ts`, `bankGreen.ts`: where each stands and how it is pruned), drawn as
 * the mountains' forests are (`render/vegetation.ts`: the levels, the wind, the night), in the light between houses.
 *
 * What stands near comes with its tile and is drawn as meshes; what is seen from afar comes with its sheet and is
 * drawn as impostors, out to where the sheets end. Both are worked out from the same survey by the same function, so
 * a tree is the same one on either side of the change; which of the two it is drawn as, the shader decides by its
 * distance. All meshes, buffers and shaders are there from the loading screen on: driving only fills in numbers.
 */

/** how each is seen (its leaves' colour is painted into its model) */
const LOOK: Record<(typeof STREET_TREES)[number]['id'], PlantLook> = {
  // (a crown in the sun is dark: a leaf throws back a twelfth of the light. The models' leaves are painted as a leaf looks by
  // itself, and a street of them stood lime green before the houses)
  icho: { hue: [0.6, 0.6, 0.72], translucency: 0.7, wind: 0.8 },
  keyaki: { hue: [0.86, 0.82, 0.82], translucency: 0.65 },
  suzukake: { hue: [0.64, 0.62, 0.76], translucency: 0.65, wind: 0.8 },
  sakura: { hue: [0.96, 0.95, 0.9], translucency: 0.6 },
  // (evergreen leaves are thick)
  kusu: { hue: [0.6, 0.58, 0.72], translucency: 0.45 },
  shirakashi: { translucency: 0.4, wind: 0.7 },
  tsutsuji: { hue: [0.66, 0.62, 0.74], translucency: 0.4, wind: 0.25 },
};
/** how far a crown leans per step of its instance's `lean` (`forestInstances.ts`: 0 … 7) */
const LEAN = 0.025;
/** … and how steep the ground is a shrub is laid along (m a metre: `plantNodes` in `vegetation.ts` counts five times a crown's lean) */
const LAID = 0.125;
/** m the mesh levels end short of where tiles stand: a tile comes a moment later than it is asked for */
const LATE = 30;
/** most trees of a species as impostors: the sheets within reach of the farthest quality hold up to 7 000 where the woods of the big parks lie together (`cityTrees.test.ts` counts them) */
export const FAR_POOL = 8192;
/** most trees of a species and shape in lod0, of a species in lod1, lod2 and in the shadow map */
export const NEAR_POOL: [number, number, number, number] = [96, 336, 1280, 384];
/** the same for the azaleas, those that hold a bank among them (`bankGreen.ts`) */
export const LOW_POOL: [number, number, number, number] = [448, 1600, 5120, 1];

/** the models of the street trees, for this quality */
export const loadStreetTrees = (q: VegetationQuality) => loadVegetation(STREET_TREES.map((t) => t.id), q.tier);

/** `things` of a tile or a sheet whose corner is (X, Z) as plants; `of`: a TREE's place among the forest's species, −1 = not one of them */
export function plantsOf(things: Float32Array, X: number, Z: number, of: readonly number[]): Planted[] {
  const out: Planted[] = [];
  for (let i = 0; i < things.length; i += THING) {
    const species = things[i] === PROP.tree ? of[things[i + 5] >> 3] : -1;
    if (species < 0) continue;
    const x = X + things[i + 1], z = Z + things[i + 3], a = Math.round(x * 100), b = Math.round(z * 100), lx = things[i + 8], lz = things[i + 9];
    const low = things[i + 5] >> 3 === TREE.shrub, far = Math.hypot(lx, lz), lean = Math.min(7, low ? Math.round(far / LAID) : Math.ceil(far / LEAN - 1e-3)), k = 1 / Math.max(1e-6, low ? far : lean * LEAN);
    out.push({
      species, variant: Math.floor(hash(a, b, 1) * 3), x, y: things[i + 2], z, yaw: things[i + 4], scale: things[i + 6], girth: things[i + 7],
      tint: 0.28 + 0.4 * hash(a, b, 2), seed: hash(a, b, 3), lean: lean / 7, nx: lx * k, nz: lz * k,
    });
  }
  return out;
}

/** In place of a model that could not be had: a stem and a dull crown, so that what stops a car is seen. */
function plainTree(t: (typeof STREET_TREES)[number]): PlantModel {
  const crown = new THREE.IcosahedronGeometry(1, 2).toNonIndexed(), stem = new THREE.CylinderGeometry(t.stem * 0.6, t.stem, t.tall * 0.55, 7, 1, true).toNonIndexed(), low = t.tall < 2;
  crown.scale(t.reach * 0.92, low ? t.tall * 0.5 : t.tall * 0.32, t.reach * 0.92).translate(0, low ? t.tall * 0.4 : t.tall * 0.68, 0);
  stem.translate(0, t.tall * 0.27, 0);
  const geo = new THREE.BufferGeometry(), a = crown.getAttribute('position'), b = stem.getAttribute('position'), n = a.count + b.count, uv = new Float32Array(2 * n), veg = new Uint8Array(4 * n);
  for (const name of ['position', 'normal'] as const) geo.setAttribute(name, new THREE.BufferAttribute(Float32Array.of(...(crown.getAttribute(name).array as Float32Array), ...(stem.getAttribute(name).array as Float32Array)), 3));
  for (let i = 0; i < n; i++) {
    const leaf = i < a.count;
    // (the lowest quarter of a tree's picture is bark: the leaves' cutout leaves it whole)
    uv.set(leaf ? [0.75, 0.5] : [0.25, 0.9], 2 * i);
    veg.set([leaf ? 150 + 100 * THREE.MathUtils.clamp((a.getY(i) / t.tall - 0.35) / 0.6, 0, 1) : 170, 0, 0, 0], 4 * i);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)).setAttribute('veg', new THREE.BufferAttribute(veg, 4, true));
  const leaf = new THREE.DataTexture(new Uint8Array([84, 70, 56, 255, 62, 82, 38, 255]), 2, 1);
  leaf.colorSpace = THREE.SRGBColorSpace;
  // (three.js binds no sampler for a picture with the nearest filter, and the leaves' cutout asks for one: nothing was drawn)
  leaf.magFilter = leaf.minFilter = THREE.LinearFilter;
  leaf.needsUpdate = true;
  return { id: t.id, variants: [{ lods: [geo, geo, geo], impostor: null, hull: null }], leaf, leafN: null, imp: null, impN: null, tris: [[n / 3, n / 3, n / 3]] };
}

export class CityTrees {
  readonly group = new THREE.Group();
  /** the trees; the azaleas */
  readonly trees: Forest;
  readonly bushes: Forest;
  /** a TREE's place among each one's species */
  private readonly tall: number[];
  private readonly low: number[];

  /** `near`: how far tiles stand round the player (m) */
  constructor(q: VegetationQuality, lights: LightRig, near: number) {
    const full = q.tier === 'full', compact = q.tier === 'compact', r = q.range, some = STREET_TREES.some((t) => plantModel(t.id));
    const setOf = (list: readonly (typeof STREET_TREES)[number][]): ForestSpecies[] => {
      // (a tree keeps its own boughs where it changes level, or both rows of a street fall apart and grow together again 25 m before the car)
      const there = list.map((t) => ({ model: plantModel(t.id), look: full && t.id !== 'tsutsuji' ? { ...LOOK[t.id], outline: true } : LOOK[t.id] }));
      // (one that did not arrive is drawn as one that did; with none at all they are plain shapes)
      const other = there.find((s) => s.model);
      return there.map((s, i) => (s.model ? (s as ForestSpecies) : ((other as ForestSpecies | undefined) ?? { model: plainTree(list[i]), look: s.look })));
    };
    const shapes = { compact, prepass: !compact, single: [false, true, true, true] as [boolean, boolean, boolean, boolean], town: true };
    this.trees = new Forest(setOf(STREET_TREES.slice(0, TREE.shrub)), [], {
      ...shapes, pool: FAR_POOL, capacity: NEAR_POOL, chunk: 64, impostors: some,
      // (the parks are woods, and a wood is paid for by the cards that lie over one another: below ultra a crown is a card from 120 m on)
      ranges: q.soft || !full ? [full ? 28 * r : 0, (full ? 80 : 60) * r, Math.min((full ? 190 : 160) * r, near - LATE)] : [22 * r, 62 * r, Math.min(120 * r, near - LATE)],
      shadows: compact ? 0 : lights.keyMap.half * 1.33, shadowsAt: 'map',
    });
    // (a hedge's own body stands in the bushes, `street.ts`: beyond them it is seen by itself, and it throws the shade)
    this.bushes = new Forest(setOf(STREET_TREES.slice(TREE.shrub)), [], {
      ...shapes, pool: 1, capacity: LOW_POOL, chunk: 32, impostors: false, shadows: 0, ranges: [full ? 9 * r : 0, 26 * r, 60 * r],
    });
    this.tall = STREET_TREES.map((_, i) => (i < TREE.shrub ? i : -1));
    this.low = STREET_TREES.map((_, i) => i - TREE.shrub);
    this.group.name = 'city-trees';
    this.group.add(this.trees.group, this.bushes.group);
  }

  add(t: Near) {
    this.trees.put(t.key, plantsOf(t.data.things, t.x, t.z, this.tall));
    this.bushes.put(t.key, plantsOf(t.data.things, t.x, t.z, this.low));
  }
  remove(t: Near) {
    this.trees.take(t.key);
    this.bushes.take(t.key);
  }
  addFar(name: string, x: number, z: number, things: Float32Array) {
    this.trees.putFar(name, plantsOf(things, x, z, this.tall));
  }
  removeFar(name: string) {
    this.trees.takeFar(name);
  }
  update(eye: THREE.Vector3, view?: THREE.Camera) {
    this.trees.update(eye, view);
    this.bushes.update(eye, view);
  }
}
