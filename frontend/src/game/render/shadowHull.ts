import * as THREE from 'three';
import { simplifyTyre } from './shadowSimplify';
import { plainCaster } from './threeFixes';
import { CASTER_LAYER } from './viewLayers';

/**
 * A vehicle's shadow in fewer draw calls: the parts of a model that throw shadows, merged per rigid part (whatever
 * hangs under one node the game moves: a car's body, a wheel's pivot, its spinning wheel, a pop-up lamp's hinge, a
 * bike's bars; a train's car) into one mesh of their positions, drawn into the shadow maps only (`CASTER_LAYER`);
 * the parts themselves then throw none. Only the road tyres lose profile rows (shadowSimplify.ts).
 * Every caster is a draw call in each shadow map (12-16: an E231 threw 81, a car 18, a Hayabusa 31).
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
export { CASTER_LAYER };

/**
 * the materials of a car model's parts that throw shadows (the lamps, the cabin and the brakes sit inside the shell); a
 * bike's second colour and its rider's leathers and helmet too: without them the shadow is that of a bike in rags
 */
export const SHADOW_PARTS = /^(paint|accent|trim|carbon|glass|tire|rim|airframe|armor|track_l|track_r|livery_silver|livery_red|rider_suit|rider_helmet)$/;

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
const built = new WeakMap<THREE.Object3D, Map<string, Hull>>();

/** the path of child indices from `root` down to `o` */
function pathOf(root: THREE.Object3D, o: THREE.Object3D) {
  const at: number[] = [];
  for (let x = o; x !== root && x.parent; x = x.parent) at.unshift(x.parent.children.indexOf(x));
  return at;
}
const follow = (root: THREE.Object3D, at: number[]) => at.reduce<THREE.Object3D | undefined>((o, i) => o?.children[i], root);

interface Part {
  mesh: THREE.Mesh;
  at: number[];
  pivot: THREE.Object3D;
  side: THREE.Side;
  shadowSide: THREE.Side | null;
  tyre: boolean;
}

/**
 * What closes a car's body to the sun. Its paint is a shell of one side, drawn into the map with its back: the sun that goes in through the
 * near side of a bumper came out under its lip, what falls on the boot lid came out where the rear fog lamp or a wheel house is, and behind
 * the round tail lamps, which throw no shadow, stood two holes. On the road that was a thin dotted line with a lit sliver beside it along
 * the foot of the shadow, and bright ovals and patches in the middle of it. So the shell up to the boot lid and the lamps are there once more,
 * a finger behind their own surface (nothing shades itself then), with both sides.
 */
const LID = { behind: 0.02, below: 1.05, cell: 0.04, cells: [64, 48, 160], paint: /^(paint|accent)$/, lamps: /^(headlight|taillight)$/ };

/** an attribute's numbers as they lie, and what makes metres (or a direction) of them */
function numbers(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const [stride, first] = 'isInterleavedBufferAttribute' in a ? [a.data.stride, a.offset] : [a.itemSize, 0];
  return { data: a.array, stride, first, by: a.normalized ? (a.array instanceof Int16Array ? 1 / 32767 : a.array instanceof Int8Array ? 1 / 127 : NaN) : 1 };
}

/**
 * the triangles of the lid, in the body's own frame; `meshes`: the paint and the lamps of the body (`rows`, `count`: its corners and how many).
 * Nobody sees it, it only has to close: whatever lies in one cube of `cell` is one corner, so that 50,000 triangles become a tenth of that.
 * How far a corner goes behind its surface is the mean of the normals about it: a blade or a turned lip, two sides a few millimetres apart,
 * stays where it is (each side moved by itself comes out through the other and shades it).
 */
function lidOf(meshes: THREE.Mesh[], toPivot: THREE.Matrix4) {
  const [wide, high, long] = LID.cells, cells = new Int32Array(wide * high * long);          // (which corner a cube is, + 1)
  const room = Math.min(cells.length, meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0));
  const rows = new Float32Array(room * 3), looks = new Float32Array(room * 3), met = new Uint32Array(room), of = new Uint32Array(room);
  const index = new Uint32Array(meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0), 0));
  const matrix = new THREE.Matrix4(), turn = new THREE.Matrix3(), within = (v: number, n: number) => Math.min(n - 2, Math.max(1, Math.floor(v / LID.cell)));
  let count = 0, length = 0;
  for (const m of meshes) {
    const { position, normal } = m.geometry.attributes, ix = m.geometry.index?.array, all = named(m, (x) => LID.lamps.test(x));
    if (!normal || !ix) continue;
    const e = matrix.multiplyMatrices(toPivot, m.matrixWorld).elements, t = turn.getNormalMatrix(matrix).elements, p = numbers(position), q = numbers(normal);
    if (!(p.by > 0) || !(q.by > 0)) continue;
    const place = new Int32Array(position.count);                                      // (each corner of the model's: its own in the lid, −1: too high)
    for (let i = 0, k = p.first, l = q.first; i < position.count; i++, k += p.stride, l += q.stride) {
      const x = p.data[k] * p.by, y = p.data[k + 1] * p.by, z = p.data[k + 2] * p.by, up = e[1] * x + e[5] * y + e[9] * z + e[13];
      const over = !all && up >= LID.below;                                             // (its normal still counts: the blade of a wing may lie across this height)
      if (over) place[i] = -1;
      if (over && up > LID.below + 2 * LID.cell) continue;
      const px = e[0] * x + e[4] * y + e[8] * z + e[12], pz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = q.data[l], b = q.data[l + 1], c = q.data[l + 2];
      const nx = t[0] * a + t[3] * b + t[6] * c, ny = t[1] * a + t[4] * b + t[7] * c, nz = t[2] * a + t[5] * b + t[8] * c, one = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      const cell = within(px + (wide / 2) * LID.cell, wide) + wide * (within(up + LID.cell, high) + high * within(pz + (long / 2) * LID.cell, long));
      const at = (cells[cell] ||= ++count) - 1;
      of[at] = cell;
      rows[3 * at] += px;
      rows[3 * at + 1] += up;
      rows[3 * at + 2] += pz;
      looks[3 * at] += nx * one;
      looks[3 * at + 1] += ny * one;
      looks[3 * at + 2] += nz * one;
      met[at]++;
      if (!over) place[i] = at;
    }
    for (let i = 0; i < ix.length; i += 3) {
      const a = place[ix[i]], b = place[ix[i + 1]], c = place[ix[i + 2]];
      if (a < 0 || b < 0 || c < 0 || a === b || b === c || c === a) continue;
      index[length] = a;
      index[length + 1] = b;
      index[length + 2] = c;
      length += 3;
    }
  }
  for (let i = 0; i < count; i++) for (let j = 0; j < 3; j++) {
    rows[3 * i + j] /= met[i];
    looks[3 * i + j] /= met[i];
  }
  for (let i = 0; i < count; i++) {
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const at = cells[of[i] + a + wide * (b + high * c)] - 1;
      if (at < 0) continue;
      x += looks[3 * at];
      y += looks[3 * at + 1];
      z += looks[3 * at + 2];
      n++;
    }
    // (what looks down is never in the sun: the under side of a wing stays, however few corners the wing has)
    if (looks[3 * i + 1] < -0.3) continue;
    rows[3 * i] -= (LID.behind * x) / n;
    rows[3 * i + 1] -= (LID.behind * y) / n;
    rows[3 * i + 2] -= (LID.behind * z) / n;
  }
  return { rows, count, index, length };
}

/** Write directly to the merged buffers. These meshes have no attributes besides position in a shadow. */
function join(parts: Part[], toPivot: THREE.Matrix4, car: boolean, lid: ReturnType<typeof lidOf> | null) {
  let vertices = lid?.count ?? 0, indices = lid?.length ?? 0;
  for (const { mesh } of parts) {
    const g = mesh.geometry;
    vertices += g.attributes.position.count;
    indices += g.index?.count ?? g.attributes.position.count;
  }
  const position = new Float32Array(vertices * 3), index = new Uint32Array(indices);
  const matrix = new THREE.Matrix4(), v = new THREE.Vector3();
  let offset = 0, start = 0;
  for (const { mesh: m, tyre } of parts) {
    matrix.multiplyMatrices(toPivot, m.matrixWorld);
    const g = m.geometry, a = g.attributes.position;
    // Car GLBs store normalised shorts in an interleaved buffer. Match THREE's
    // denormalize (including -32768), dispatching once per attribute.
    const packed = 'isInterleavedBufferAttribute' in a && a.normalized && a.array instanceof Int16Array ? a : null;
    const data = packed?.array, stride = packed?.data.stride ?? 0;
    for (let i = 0, k = packed?.offset ?? 0; i < a.count; i++, k += stride) {
      if (data) v.set(Math.max(data[k] / 32767, -1), Math.max(data[k + 1] / 32767, -1), Math.max(data[k + 2] / 32767, -1));
      else v.fromBufferAttribute(a, i);
      v.applyMatrix4(matrix);
      const j = 3 * (offset + i);
      position[j] = v.x;
      position[j + 1] = v.y;
      position[j + 2] = v.z;
    }
    if (tyre) simplifyTyre(g, position, offset);
    const ix = g.index?.array, n = ix?.length ?? a.count;
    if (ix) for (let i = 0; i < n; i++) index[start + i] = offset + ix[i];
    else for (let i = 0; i < n; i++) index[start + i] = offset + i;
    if (matrix.determinant() < 0) for (let i = start; i < start + n; i += 3) {
      const b = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = b;
    }
    offset += a.count;
    start += n;
  }
  if (lid) {
    position.set(lid.rows.subarray(0, 3 * lid.count), 3 * offset);
    for (let i = 0; i < lid.length; i++) index[start + i] = offset + lid.index[i];
  }
  const geometry = welded(position, index, car);
  geometry.userData.lid = lid?.length ?? 0;                                             // (the last so many numbers of its index)
  return geometry;
}

/**
 * `geo` (positions and an index) with each position kept once: corners that the parts' own vertices repeat (for
 * their normals and texture seams, which a shadow does not need) and that the merge brought together, to the bit,
 * so that the triangles stay exactly where they were. A car's hulls held about twice the vertices they need, a
 * train's more (22 MB over fifteen vehicles, 12-16).
 */
export function weld(geo: THREE.BufferGeometry) {
  return welded((geo.attributes.position.array as Float32Array).slice(), geo.index!.array, false);
}

/** Compact the scratch positions in place. A retained vertex never overwrites an unread one. */
function welded(pos: Float32Array, index: ArrayLike<number>, car: boolean) {
  const bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const n = pos.length / 3;
  let size = 1;
  while (size < n * 2) size <<= 1;
  // open addressing over the positions' bits: slot → new vertex + 1
  const table = new Int32Array(size);
  const remap = new Uint32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const x = bits[3 * i], y = bits[3 * i + 1], z = bits[3 * i + 2];
    const hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    let h = (hash ^ (hash >>> 16)) & (size - 1);
    for (;;) {
      const at = table[h] - 1;
      if (at < 0) {
        table[h] = count + 1;
        bits[3 * count] = x;
        bits[3 * count + 1] = y;
        bits[3 * count + 2] = z;
        remap[i] = count++;
        break;
      }
      if (bits[3 * at] === x && bits[3 * at + 1] === y && bits[3 * at + 2] === z) {
        remap[i] = at;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }

  const out = count > 65535 ? new Uint32Array(index.length) : new Uint16Array(index.length);
  // Drop only zero-area triangles with two identical corners. Keep an entirely
  // degenerate input as it was rather than creating an empty GPU buffer.
  let length = 0;
  if (car && index.length % 3 === 0) for (let i = 0; i < index.length; i += 3) {
    const a = remap[index[i]], b = remap[index[i + 1]], c = remap[index[i + 2]];
    if (a === b || b === c || c === a) continue;
    out[length++] = a;
    out[length++] = b;
    out[length++] = c;
  }
  if (!length) for (let i = 0; i < index.length; i++) out[i] = remap[index[i]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, 3 * count), 3));
  geometry.setIndex(new THREE.BufferAttribute(length && length < out.length ? out.slice(0, length) : out, 1));
  return geometry;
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
  emissiveNode?: unknown;
  emissive?: THREE.Color;
  emissiveMap?: unknown;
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
  const { start, count } = c.geometry.drawRange;
  const n = c.geometry.index?.count ?? c.geometry.attributes.position.count;
  if (!mat.visible || !n || n % 3 || start !== 0 || count < n) return false;
  return plainCaster(mat) && mat.allowOverride !== false && !mat.transparent && !((mat.transmission ?? 0) > 0) && !mat.transmissionNode && !mat.backdropNode && !mat.displacementMap && !mat.positionNode && !mat.castShadowPositionNode && !mat.depthNode;
}

function hullsFor(source: HullSource) {
  const { template, clone, moved } = source;
  template.updateMatrixWorld(true);
  clone.updateMatrixWorld(true);
  // the parts that go into a hull: those that throw a shadow now, as they are, and are shown (under the clone's
  // root, which the hull hangs under too), where the model has them under the node that moves them
  const car = moved === CAR_MOVED;
  const picked: Part[] = [], shell: THREE.Mesh[] = [];
  const rel = new THREE.Matrix4(), relClone = new THREE.Matrix4();
  template.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const at = pathOf(template, m);
    const c = follow(clone, at) as THREE.Mesh | undefined;
    if (!c || !c.isMesh || c.geometry !== m.geometry) return;
    if (car && m.parent?.name === 'body' && !Array.isArray(c.material) && !c.material.transparent && (LID.paint.test(c.material.name) ? c.material.side === THREE.FrontSide : LID.lamps.test(c.material.name))) shell.push(m);
    if (!c.castShadow || !throwsAlone(c)) return;
    for (let x: THREE.Object3D | null = c; x && x !== clone; x = x.parent) if (!x.visible) return;
    let pivot: THREE.Object3D = m.parent ?? template;
    while (pivot !== template && pivot.parent && !moved?.test(pivot.name)) pivot = pivot.parent;
    const pivotClone = follow(clone, pathOf(template, pivot));
    if (!pivotClone) return;
    rel.copy(pivot.matrixWorld).invert().multiply(m.matrixWorld);
    relClone.copy(pivotClone.matrixWorld).invert().multiply(c.matrixWorld);
    if (!rel.elements.every((e, i) => Math.abs(e - relClone.elements[i]) < 1e-5)) return;
    const mat = c.material as Caster;
    const tyre = car && pivot.name.startsWith('spin_') && mat.name === 'tire' && mat.side === THREE.DoubleSide
      && (mat.shadowSide === null || mat.shadowSide === THREE.DoubleSide) && !c.geometry.attributes.optics
      && !mat.emissiveMap && !mat.emissiveNode && !mat.emissive?.r && !mat.emissive?.g && !mat.emissive?.b;
    picked.push({ mesh: m, at, pivot, tyre, side: mat.side, shadowSide: mat.shadowSide });
  });
  const groups = new Map<string, { parts: Part[]; key: string }>();
  for (const p of picked) {
    // (three.js draws a caster into a map with its material's shadow side, else its side turned round: a hull per pair)
    const k = `${p.pivot.id}|${p.side}|${p.shadowSide}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { parts: [], key: car ? 'car|' + k : k }));
    g.parts.push(p);
    g.key += `|${p.at.join('.')}${p.tyre ? 't' : ''}`;
  }
  let made = built.get(template);
  if (!made) built.set(template, (made = new Map()));
  const out: Hull[] = [];
  const toPivot = new THREE.Matrix4();
  for (const g of groups.values()) {
    const { pivot, side, shadowSide } = g.parts[0];
    const closed = shell.length > 0 && pivot.name === 'body' && side === THREE.DoubleSide && shadowSide === null;
    // (one part alone is no saving)
    if (g.parts.length < 2 && !closed) continue;
    let hull = made.get(g.key);
    if (hull === undefined) {
      toPivot.copy(pivot.matrixWorld).invert();
      const geometry = join(g.parts, toPivot, car, closed ? lidOf(shell, toPivot) : null);
      // Cull by the hull's sphere. Leave the waiting room's name-tag box to the visible parts.
      geometry.computeBoundingSphere();
      geometry.boundingBox = new THREE.Box3();
      hull = { at: pathOf(template, pivot), geometry, side, shadowSide, parts: g.parts.map((p) => p.at) };
      made.set(g.key, hull);
    }
    out.push(hull);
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
