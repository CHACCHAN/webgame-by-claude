import * as THREE from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, renderGroup, uniformArray, varying, vec4 } from 'three/tsl';
import { BIKE_ORDER, type BikeId } from '../vehicle/bikes';
import { mergeRigidParts } from './mergeParts';
import { SHADOW_PARTS } from './shadowHull';

/**
 * The untextured metalwork and mouldings of the bikes. Keep the GLB's baked vertex colour in
 * RGB. The fourth byte selects the original material's linear colour and finish, constant across
 * a triangle. One table for the whole garage, each bike filling its own rows on first load.
 */
const PER_BIKE = 32;
const rows = Array.from({ length: BIKE_ORDER.length * PER_BIKE * 2 }, () => new THREE.Vector4());
const table = uniformArray<'vec4'>(rows, 'vec4').setGroup(renderGroup);
const tint = attribute('bikeFinish', 'vec4');
const row = tint.w.mul(255).round().toInt().mul(2);
const base = varying(table.element(row).mul(vec4(tint.rgb, 1)));
const surface = varying(table.element(row.add(1)).xyz);

function material(coated: boolean) {
  const m = coated ? new MeshPhysicalNodeMaterial() : new MeshStandardNodeMaterial();
  m.name = coated ? 'bike_coated' : 'bike_solid';
  m.side = THREE.DoubleSide;
  m.colorNode = base.rgb;
  m.metalnessNode = base.w;
  m.roughnessNode = surface.x;
  if (m instanceof MeshPhysicalNodeMaterial) {
    m.clearcoatNode = surface.y;
    m.clearcoatRoughnessNode = surface.z;
  }
  return m;
}

const solid = material(false), coat = material(true);
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
const PIVOT = /^(body|rider|head|steer|wheel_[fr]|spin_[fr])$/;

/** Meshopt stores these triples with a fourth component of padding. */
function padded(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  return a && 'data' in a && a.normalized && a.itemSize === 3 && a.data.stride === 4 && a.offset === 0;
}

/** The shadow hulls, paint schemes, moving lamps, sorted panes and named tailpipes
 * still see the original materials and meshes. Only the bikes' plain PBR factors fit the table. */
function eligible(m: Part, live: Set<string>) {
  const a = m.material, g = m.geometry;
  if (!m.isMesh || m.children.length || !a.isMeshStandardMaterial || a.side !== THREE.DoubleSide ||
      live.has(a.name) || SHADOW_PARTS.test(a.name) || /^(headlight|taillight)$/.test(a.name) ||
      /muffler|exhaust|tailpipe/i.test(m.name + ' ' + a.name)) return false;
  if (a.transparent || a.opacity !== 1 || a.alphaTest || a.transmission || a.emissive.getHex() ||
      a.sheen || a.iridescence || a.anisotropy || Object.values(a).some((v) => v?.isTexture)) return false;
  const { position, normal, color } = g.attributes;
  return g.index && padded(position) && position.array instanceof Int16Array && padded(normal) && normal.array instanceof Int8Array &&
    (!color || (padded(color) && color.array instanceof Uint8Array && a.vertexColors)) &&
    !g.groups.length && !Object.keys(g.morphAttributes).length &&
    Object.keys(g.attributes).every((k) => k === 'position' || k === 'normal' || k === 'color');
}

type Piece = { mesh: Part; slot: number; transform: THREE.Matrix4 };
const identity = new THREE.Matrix4();

/** Most batches (forks, calipers, hubs) already share a quantized coordinate frame.
 * Keep its 16-bit positions. Only parts from different frames need float positions.
 * The GLB nodes between a mesh and the next pivot have just translation and uniform scale. */
function join(parts: Piece[], pivot: THREE.Object3D, mat: THREE.Material) {
  const first = parts[0].mesh;
  const local = parts.every(({ mesh: m }) => m.parent === first.parent && m.matrix.equals(identity));
  const n = parts.reduce((sum, { mesh }) => sum + mesh.geometry.attributes.position.count, 0);
  const count = parts.reduce((sum, { mesh }) => sum + mesh.geometry.index!.count, 0);
  const packed = (a: Int8Array | Int16Array) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true);
  const pos = local ? new Int16Array(n * 4) : new Float32Array(n * 3);
  const normal = new Int8Array(n * 4);
  const color = new Uint8Array(n * 4);
  const index = n > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  let at = 0, offset = 0;
  for (const { mesh, slot, transform } of parts) {
    const g = mesh.geometry;
    const { position, normal: src, color: ao } = g.attributes;
    const indices = g.index!.array, p = position.array;
    for (let i = 0; i < indices.length; i++) index[at++] = offset + indices[i];
    if (local) pos.set(p, offset * 4);
    else {
      // Signed normalized 16-bit positions. Both -32768 and -32767 stand for -1.
      const e = transform.elements, scale = e[0] / 32767;
      for (let i = 0, j = offset * 3; i < p.length; i += 4) {
        pos[j++] = Math.max(p[i], -32767) * scale + e[12];
        pos[j++] = Math.max(p[i + 1], -32767) * scale + e[13];
        pos[j++] = Math.max(p[i + 2], -32767) * scale + e[14];
      }
    }
    normal.set(src.array, offset * 4);
    const end = offset + position.count;
    if (ao) color.set(ao.array, offset * 4);
    else color.fill(255, offset * 4, end * 4);
    for (let i = offset * 4 + 3; i < end * 4; i += 4) color[i] = slot;
    offset = end;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', pos instanceof Int16Array ? packed(pos) : new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', packed(normal));
  geometry.setAttribute('bikeFinish', new THREE.BufferAttribute(color, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = mat.name;
  const parent = local ? first.parent! : pivot;
  for (const part of parts) part.mesh.removeFromParent();
  return { parent, mesh };
}

/** Once per GLB template. Pack before the general merger expands the quantized data. */
export function mergeBikeParts(scene: THREE.Object3D, id: BikeId, live: Set<string>) {
  scene.updateMatrixWorld(true);
  const start = BIKE_ORDER.indexOf(id) * PER_BIKE;
  const slots = new Map<THREE.Material, number>();
  const batches = new Map<string, { pivot: THREE.Object3D; coated: boolean; parts: Piece[] }>();
  scene.traverse((o) => {
    const mesh = o as Part;
    if (!eligible(mesh, live)) return;
    let pivot = mesh.parent!;
    while (pivot !== scene && !PIVOT.test(pivot.name)) pivot = pivot.parent!;
    const transform = pivot.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const e = transform.elements;
    if (e[0] <= 0 || [e[1], e[2], e[4], e[6], e[8], e[9], e[0] - e[5], e[0] - e[10]].some((v) => Math.abs(v) > 1e-8)) return;
    const m = mesh.material;
    let slot = slots.get(m);
    if (slot === undefined) {
      slot = start + slots.size;
      if (slots.size >= PER_BIKE || slot > 255) return;
      slots.set(m, slot);
      rows[2 * slot].set(m.color.r, m.color.g, m.color.b, m.metalness);
      rows[2 * slot + 1].set(m.roughness, m.clearcoat ?? 0, m.clearcoatRoughness ?? 0, 0);
    }
    const coated = !!m.clearcoat;
    const key = pivot.id + '/' + coated;
    let batch = batches.get(key);
    if (!batch) batches.set(key, (batch = { pivot, coated, parts: [] }));
    batch.parts.push({ mesh, transform, slot });
  });
  const packed = [];
  for (const { pivot, coated, parts } of batches.values()) {
    if (parts.length > 1) packed.push(join(parts, pivot, coated ? coat : solid));
  }
  // The screen and its inner surface must still sort independently over the instruments.
  mergeRigidParts(scene, { seeThrough: false });
  for (const { parent, mesh } of packed) parent.add(mesh);
  // A surviving small primitive can otherwise retain the entire GLB index block.
  scene.traverse((o) => {
    const g = (o as THREE.Mesh).geometry, idx = g?.index;
    if (idx && idx.array.byteLength < idx.array.buffer.byteLength) g.setIndex(idx.clone());
  });
}
