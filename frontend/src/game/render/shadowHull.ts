import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plainCaster } from './threeFixes';

/**
 * A vehicle's shadow in fewer draw calls: the parts of a model that throw shadows, merged per rigid part (whatever
 * hangs under one node the game moves: a car's body, a wheel's pivot, its spinning wheel, a pop-up lamp's hinge, a
 * bike's bars; a train's car) into one mesh of their positions, drawn into the shadow maps only (`CASTER_LAYER`);
 * the parts themselves then throw none. The same triangles in the same places: the maps, and so the picture, do not
 * change. Every caster is a draw call in each shadow map (12-16: an E231 threw 81, a car 18, a Hayabusa 31).
 *
 * A rig names its pairs of model and clone (`CarRig.hullSources`, with the pattern of the nodes it moves) and
 * `CarVisual` adds the hulls once its own measuring is done (`addShadowHulls`). A hull takes only parts that, **as the
 * clone has them** (its own materials: the rigs swap the model's, and a car's paint is one-sided and its glass
 * see-through where the model's were not), throw a shadow with their depth alone (not skinned, instanced, morphed,
 * cut out, see-through, nor with a position or depth node of their own), are shown, and that the visual lets throw
 * one; and a hull per side (a two-sided part is drawn into a map with both faces, a one-sided one with its back).
 * Anything a rig or the visual adds later (a train's lenses, run-time pop-up pods) throws its own. A hull is
 * `userData.shadowHull`, a part it stands for `userData.inHull`. The geometry is built once per model and choice of
 * parts (`WeakMap` on the template) and shared by every clone, like the parts' own. A part's material must not
 * change its side or start being see-through later (nothing does: a new paint changes colour and finish only).
 */

/**
 * Objects on this layer are drawn into the shadow maps only, never into the picture: the key light's and the
 * headlights' shadow cameras see it (`Game`, `LightRig`). (`vegetation.ts` `SHADOW_LAYER` is the key's alone.)
 */
export const CASTER_LAYER = 2;

/** the materials of a car model's parts that throw shadows (the lamps, the cabin and the brakes sit inside the shell) */
export const SHADOW_PARTS = /^(paint|accent|trim|glass|tire|rim|airframe|armor|track_l|track_r)$/;

const named = (m: THREE.Mesh, test: (name: string) => boolean) => ([] as THREE.Material[]).concat(m.material).some((x) => test(x.name));

/**
 * Whether a model's materials carry the contract's names (our car, bike, fighter and tank models): then only its
 * `SHADOW_PARTS` throw shadows; a model without them (a train) throws shadows from every part.
 */
export function namedModel(meshes: THREE.Mesh[]) {
  return meshes.some((m) => named(m, (n) => n === 'paint' || n === 'airframe' || n === 'armor'));
}

/** whether a part of a model throws a shadow (`sorted`: `namedModel` of the whole model) */
export function throwsShadow(mesh: THREE.Mesh, sorted: boolean) {
  return !sorted || named(mesh, (n) => SHADOW_PARTS.test(n));
}

/** the nodes `CarModel` moves on a car of ours: body, wheel pivots, spinning wheels, pop-up lamps' hinges */
export const CAR_MOVED = /^(body|wheel_(fl|fr|rl|rr)|spin_(fl|fr|rl|rr)|popup_[lr])$/;
/** the nodes `BikeModel` moves: the bars (with the front wheel) and the two spinning wheels */
export const BIKE_MOVED = /^(steer|spin_[fr])$/;

/** a model whose parts go into hulls: `clone` is a `clone(true)` of `template`; `moved` names the nodes the rig moves (none: a train's car) */
export interface HullSource {
  template: THREE.Object3D;
  clone: THREE.Object3D;
  moved: RegExp | null;
}

/** a hull: where it hangs (child indices from the model's root), its geometry and side, the parts it stands for */
interface Hull {
  at: number[];
  geometry: THREE.BufferGeometry;
  side: THREE.Side;
  shadowSide: THREE.Side | null;
  parts: number[][];
}
/** per model, the hulls made, by their side and parts (every clone of a model is made alike: most meet the same ones) */
const built = new WeakMap<THREE.Object3D, Map<string, Hull | null>>();

/** the path of child indices from `root` down to `o` */
function pathOf(root: THREE.Object3D, o: THREE.Object3D) {
  const at: number[] = [];
  for (let x = o; x !== root && x.parent; x = x.parent) at.unshift(x.parent.children.indexOf(x));
  return at;
}
const follow = (root: THREE.Object3D, at: number[]) => at.reduce<THREE.Object3D | undefined>((o, i) => o?.children[i], root);

/** the positions of `src` in `matrix`'s frame (plain floats; a mirrored part's triangles turned round) */
function positionsIn(src: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const a = src.attributes.position;
  const out = new Float32Array(a.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i).applyMatrix4(matrix);
    out[3 * i] = v.x;
    out[3 * i + 1] = v.y;
    out[3 * i + 2] = v.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
  const index = src.index ? Array.from(src.index.array) : Array.from({ length: a.count }, (_, i) => i);
  if (matrix.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  geo.setIndex(index);
  return geo;
}

/**
 * `geo` (positions and an index) with each position kept once: corners that the parts' own vertices repeat (for
 * their normals and texture seams, which a shadow does not need) and that the merge brought together, to the bit,
 * so that the triangles stay exactly where they were. A car's hulls held about twice the vertices they need, a
 * train's more (22 MB over fifteen vehicles, 12-16).
 */
export function weld(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position.array as Float32Array;
  const bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const n = pos.length / 3;
  let size = 1;
  while (size < n * 2) size <<= 1;
  // open addressing over the positions' bits: slot → new vertex + 1
  const table = new Int32Array(size);
  const kept = new Float32Array(pos.length);
  const keptBits = new Uint32Array(kept.buffer);
  const remap = new Uint32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const x = bits[3 * i], y = bits[3 * i + 1], z = bits[3 * i + 2];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const at = table[h] - 1;
      if (at < 0) {
        table[h] = count + 1;
        keptBits[3 * count] = x;
        keptBits[3 * count + 1] = y;
        keptBits[3 * count + 2] = z;
        remap[i] = count++;
        break;
      }
      if (keptBits[3 * at] === x && keptBits[3 * at + 1] === y && keptBits[3 * at + 2] === z) {
        remap[i] = at;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  const index = geo.index!.array;
  const out = count > 65535 ? new Uint32Array(index.length) : new Uint16Array(index.length);
  for (let i = 0; i < index.length; i++) out[i] = remap[index[i]];
  const welded = new THREE.BufferGeometry();
  welded.setAttribute('position', new THREE.BufferAttribute(kept.slice(0, 3 * count), 3));
  welded.setIndex(new THREE.BufferAttribute(out, 1));
  return welded;
}

type Caster = THREE.Material & {
  allowOverride?: boolean;
  transmission?: number;
  transmissionNode?: unknown;
  backdropNode?: unknown;
  displacementMap?: unknown;
  positionNode?: unknown;
  castShadowPositionNode?: unknown;
  depthNode?: unknown;
};

/**
 * Whether a part, as the vehicle has it now, throws a shadow with its depth alone: drawn into a map by three.js
 * (`Renderer.renderObject`, `_getShadowNodes`) with nothing of its material but the side, like the hull. Its
 * material is the clone's own (the rigs give every clone new ones: a car's paint, one-sided, and its see-through
 * glass replace the model's): a part that is see-through, cut out, moved or displaced by a node, or drawn in
 * several pieces keeps its own shadow.
 */
function throwsAlone(c: THREE.Mesh) {
  const s = c as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean };
  if (s.isSkinnedMesh || s.isInstancedMesh || s.isBatchedMesh || Array.isArray(c.material) || !c.geometry.attributes.position) return false;
  if (Object.keys(c.geometry.morphAttributes).length || c.geometry.groups.length > 1) return false;
  const mat = c.material as Caster;
  return plainCaster(mat) && mat.allowOverride !== false && !mat.transparent && !((mat.transmission ?? 0) > 0) && !mat.transmissionNode && !mat.backdropNode && !mat.displacementMap && !mat.positionNode && !mat.castShadowPositionNode && !mat.depthNode;
}

function hullsFor(source: HullSource) {
  const { template, clone, moved } = source;
  template.updateMatrixWorld(true);
  clone.updateMatrixWorld(true);
  // the parts that go into a hull: those that throw a shadow now, as they are, and are shown (under the clone's
  // root, which the hull hangs under too), where the model has them under the node that moves them
  const picked: { mesh: THREE.Mesh; at: number[]; pivot: THREE.Object3D; side: THREE.Side; shadowSide: THREE.Side | null }[] = [];
  const rel = new THREE.Matrix4(), relClone = new THREE.Matrix4();
  template.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const at = pathOf(template, m);
    const c = follow(clone, at) as THREE.Mesh | undefined;
    if (!c || !c.isMesh || c.geometry !== m.geometry || !c.castShadow || !throwsAlone(c)) return;
    for (let x: THREE.Object3D | null = c; x && x !== clone; x = x.parent) if (!x.visible) return;
    let pivot: THREE.Object3D = m.parent ?? template;
    while (pivot !== template && pivot.parent && !moved?.test(pivot.name)) pivot = pivot.parent;
    const pivotClone = follow(clone, pathOf(template, pivot));
    if (!pivotClone) return;
    rel.copy(pivot.matrixWorld).invert().multiply(m.matrixWorld);
    relClone.copy(pivotClone.matrixWorld).invert().multiply(c.matrixWorld);
    if (!rel.elements.every((e, i) => Math.abs(e - relClone.elements[i]) < 1e-5)) return;
    const mat = c.material as THREE.Material;
    picked.push({ mesh: m, at, pivot, side: mat.side, shadowSide: mat.shadowSide });
  });
  const groups = new Map<string, { pivot: THREE.Object3D; side: THREE.Side; shadowSide: THREE.Side | null; meshes: THREE.Mesh[]; key: string }>();
  for (const p of picked) {
    // (three.js draws a caster into a map with its material's shadow side, else its side turned round: a hull per pair)
    const k = `${p.pivot.id}|${p.side}|${p.shadowSide}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { pivot: p.pivot, side: p.side, shadowSide: p.shadowSide, meshes: [], key: `${p.side}|${p.shadowSide}` }));
    g.meshes.push(p.mesh);
    g.key += `|${p.at.join('.')}`;
  }
  let made = built.get(template);
  if (!made) built.set(template, (made = new Map()));
  const out: Hull[] = [];
  const toPivot = new THREE.Matrix4();
  for (const g of groups.values()) {
    // (one part alone is no saving)
    if (g.meshes.length < 2) continue;
    let hull = made.get(g.key);
    if (hull === undefined) {
      toPivot.copy(g.pivot.matrixWorld).invert();
      const merged = mergeGeometries(g.meshes.map((m) => positionsIn(m.geometry, new THREE.Matrix4().multiplyMatrices(toPivot, m.matrixWorld))), false);
      const geometry = merged ? weld(merged) : null;
      if (geometry) {
        // (culled by its sphere like any mesh; its box is empty, so that a box taken over the vehicle (the waiting
        // room's name tags) stays the parts' own)
        geometry.computeBoundingSphere();
        geometry.boundingBox = new THREE.Box3();
      }
      hull = geometry ? { at: pathOf(template, g.pivot), geometry, side: g.side, shadowSide: g.shadowSide, parts: g.meshes.map((m) => pathOf(template, m)) } : null;
      made.set(g.key, hull);
    }
    if (hull) out.push(hull);
  }
  return out;
}

/**
 * Hangs `source`'s hulls on its clone and takes the shadows from the parts they stand for. Only parts that throw a
 * shadow now (`castShadow`, set by `CarVisual`) are taken: a hull whose parts do not all do is left out. Call it
 * before anything is taken from the clone (children are found again by their index; what was added since is after
 * them). Returns the number of casters it saved.
 */
export function addShadowHulls(source: HullSource): number {
  const { clone } = source;
  let saved = 0;
  for (const h of hullsFor(source)) {
    const pivot = follow(clone, h.at);
    const parts = h.parts.map((at) => follow(clone, at) as THREE.Mesh | undefined);
    if (!pivot || parts.some((p) => !p || !p.isMesh || !p.castShadow)) continue;
    // (`inHull`: for a probe that gives the shadows back to the parts, to compare)
    for (const p of parts) {
      p!.castShadow = false;
      p!.userData.inHull = true;
    }
    // (the hull is never drawn in the picture: a plain material with its parts' sides, which the shadow pass replaces)
    const mesh = new THREE.Mesh(h.geometry, new THREE.MeshBasicMaterial({ side: h.side, shadowSide: h.shadowSide, name: 'shadow-hull' }));
    mesh.name = 'shadow-hull';
    mesh.layers.set(CASTER_LAYER);
    mesh.userData.shadowHull = true;
    mesh.castShadow = true;
    mesh.receiveShadow = parts[0]!.receiveShadow;
    pivot.add(mesh);
    saved += parts.length - 1;
  }
  return saved;
}
