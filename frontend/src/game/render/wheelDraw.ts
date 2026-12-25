import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import { Fn, attribute, buffer, int, normalLocal, positionLocal, positionPrevious, vec4 } from 'three/tsl';
import type { CarRig } from './CarModel';
import { standsFor } from './carSurface';
import { CASTER_LAYER } from './viewLayers';

// Each corner has one caliper on the steering pivot and a rim and tyre on
// its rotating child. The models store each as a quantised rigid part, in
// its own frame. Keep that precision and rotate one frame per vertex.
// The four calipers and four rims have the same material.
const PARTS = 12, FRAMES = PARTS + 4; // three colour parts and a simplified shadow hull per wheel
function palette(key: string) {
  // BufferNode's types omit the TSL array element accessor.
  return buffer(new Float32Array(16 * FRAMES), 'mat4', FRAMES)
    .onObjectUpdate(({ object }) => object!.userData[key]) as unknown as { element(index: Node): Node<'mat4'> };
}
const transforms = palette('wheelMatrices');
const previous = palette('wheelBefore');
const joint = attribute('wheelPart', 'float');
const shade = transforms.element(int(joint)).mul(vec4(positionLocal, 1)).xyz;
const posed = Fn((builder: NodeBuilder) => {
  const m = transforms.element(int(joint)).toVar();
  normalLocal.assign(m.mul(vec4(normalLocal, 0)).xyz.normalize());
  const v = m.mul(vec4(positionLocal, 1)).xyz;
  if (builder.renderer.getMRT()?.has('velocity')) {
    positionPrevious.assign(previous.element(int(joint)).mul(vec4(positionLocal, 1)).xyz);
  }
  return v;
})();

type Wheel = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
interface Part {
  mesh: THREE.Mesh;
  id: number;
  frame: THREE.Object3D;
}

// Share the vertices, never the pose, across copies of the same car.
const geometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const shadows = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

// The car-wide bound reaches into its own headlight cone. Cull with the
// original per-corner spheres in their actual frames, including suspension.
function cullParts(mesh: THREE.Mesh, parts: Part[]) {
  mesh.intersectsFrustum = frustum => {
    for (let i = 0; i < parts.length; i++) if (parts[i].mesh.intersectsFrustum(frustum)) return true;
    return false;
  };
}

function joined(parts: Part[]) {
  const seed = parts[0].mesh.geometry;
  const prev = geometry.get(seed);
  if (prev) return prev;
  let n = 0, indices = 0;
  for (const { mesh: m } of parts) {
    n += m.geometry.attributes.position.count;
    indices += m.geometry.index!.count;
  }
  // Eight- and sixteen-bit triples need a fourth lane on WebGPU.
  const p = new THREE.InterleavedBuffer(new Int16Array(n * 4), 4);
  const norm = new THREE.InterleavedBuffer(new Int8Array(n * 4), 4);
  const rgb = new THREE.InterleavedBuffer(new Uint8Array(n * 4), 4);
  const packedUV = seed.attributes.uv.normalized;
  const uv = packedUV ? new Uint16Array(n * 2) : new Float32Array(n * 2);
  const ids = new Float32Array(n);
  const index = n > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const alpha = seed.attributes.color.itemSize === 4;
  let offset = 0, at = 0;
  for (const { mesh: m, id } of parts) {
    const a = m.geometry.attributes;
    const ix = m.geometry.index!.array;
    for (let i = 0; i < ix.length; i++) index[at++] = offset + ix[i];
    p.array.set(a.position.array, offset * 4);
    norm.array.set(a.normal.array, offset * 4);
    rgb.array.set(a.color.array, offset * 4);
    uv.set(a.uv.array, offset * 2);
    ids.fill(id, offset, offset + a.position.count);
    offset += a.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(p, 3, 0, true));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(norm, 3, 0, true));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(rgb, alpha ? 4 : 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, packedUV));
  g.setAttribute('wheelPart', new THREE.BufferAttribute(ids, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  // The original four corners already contribute to the vehicle bounds.
  g.boundingBox = new THREE.Box3();
  // A bound for all four wheels throughout suspension travel and steering.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  geometry.set(seed, g);
  return g;
}

// The spin hulls already have a simplified tread, in floating point.
// Keep the exact surfaces and indices of the four hulls and four brakes.
function joinCasters(parent: THREE.Object3D, parts: Part[], values: Float32Array) {
  const casters = parts.filter(p => p.mesh.castShadow);
  if (casters.length !== 8 || casters.some(({ mesh }) => {
    const m = mesh.material;
    return Array.isArray(m) || m.side !== THREE.DoubleSide || m.shadowSide != null || !mesh.geometry.index;
  })) return;
  const seed = casters[0].mesh.geometry;
  let g = shadows.get(seed);
  if (!g) {
    const n = casters.reduce((sum, p) => sum + p.mesh.geometry.attributes.position.count, 0);
    const count = casters.reduce((sum, p) => sum + p.mesh.geometry.index!.count, 0);
    const xyz = new Float32Array(n * 3), ids = new Float32Array(n);
    const ix = n > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    let offset = 0, at = 0;
    for (const { mesh: m, id } of casters) {
      const pos = m.geometry.attributes.position;
      const indices = m.geometry.index!.array;
      for (let i = 0; i < indices.length; i++) ix[at++] = offset + indices[i];
      if (!('data' in pos) && pos.itemSize === 3 && pos.array instanceof Float32Array) {
        xyz.set(pos.array, offset * 3);
      } else for (let i = 0, j = offset * 3; i < pos.count; i++) {
        xyz[j++] = pos.getX(i);
        xyz[j++] = pos.getY(i);
        xyz[j++] = pos.getZ(i);
      }
      ids.fill(id, offset, offset + pos.count);
      offset += pos.count;
    }
    g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
    g.setAttribute('wheelPart', new THREE.BufferAttribute(ids, 1));
    g.boundingBox = new THREE.Box3();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    shadows.set(seed, g);
  }
  const material = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  material.positionNode = shade;
  const wheelShadow = new THREE.Mesh(g, material);
  cullParts(wheelShadow, casters);
  wheelShadow.name = 'wheel-shadow';
  wheelShadow.layers.set(CASTER_LAYER);
  wheelShadow.castShadow = wheelShadow.receiveShadow = true;
  wheelShadow.userData.shadowHull = true;
  wheelShadow.userData.wheelMatrices = values;
  parent.add(wheelShadow);
  for (const { mesh } of casters) {
    mesh.castShadow = false;
    mesh.layers.disableAll();
  }
}

// The GLB packer stores each channel in a separate buffer, padding
// triples. Fall back to the original draws if a future asset differs.
function contiguous(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, stride: number) {
  return 'data' in a ? a.offset === 0 && a.data.stride === stride : a.itemSize === stride;
}

/** Keep the original objects as CPU references for fitting and
 * measuring the four tyre contacts and wheel blur. */
export function joinWheels(rig: CarRig) {
  const parent = rig.wheels[0]?.pivot?.parent;
  if (!parent || rig.wheels.length !== 4) return;
  const parts: Part[] = [], hulls: Part[] = [];
  const groups = new Map<THREE.MeshStandardMaterial, Part[]>();
  for (const { pivot, spin } of rig.wheels) {
    if (pivot?.parent !== parent || spin?.parent !== pivot) return;
    for (const frame of [pivot, spin]) for (const o of frame.children) {
      if (!(o instanceof THREE.Mesh)) continue;
      if (o.userData.shadowHull) {
        hulls.push({ mesh: o, frame, id: PARTS + hulls.length });
        continue;
      }
      const m = o as Wheel, mat = m.material, g = m.geometry;
      const { position, normal, color, uv } = g.attributes;
      if (!m.visible || !mat.isMeshStandardMaterial || mat.transparent ||
          (mat.name !== 'tire' && mat.name !== 'rim') || !g.index || !uv ||
          !position?.normalized || !normal?.normalized || !color?.normalized ||
          position.itemSize !== 3 || normal.itemSize !== 3 || uv.itemSize !== 2 ||
          (color.itemSize !== 3 && color.itemSize !== 4) ||
          !contiguous(position, 4) || !contiguous(normal, 4) || !contiguous(color, 4) || !contiguous(uv, 2) ||
          !(uv.normalized ? uv.array instanceof Uint16Array : uv.array instanceof Float32Array) ||
          !(position.array instanceof Int16Array) || !(normal.array instanceof Int8Array) ||
          !(color.array instanceof Uint8Array) || m.scale.x !== m.scale.y || m.scale.x !== m.scale.z || m.scale.x <= 0) return;
      const part = { mesh: m, frame, id: parts.length };
      const group = groups.get(mat);
      if (group && (group[0].mesh.geometry.attributes.color.itemSize !== color.itemSize ||
          group[0].mesh.geometry.attributes.uv.normalized !== uv.normalized)) return;
      if (group) group.push(part);
      else groups.set(mat, [part]);
      parts.push(part);
    }
  }
  if (parts.length !== PARTS || groups.size !== 2) return;
  const values = new Float32Array(16 * FRAMES), before = new Float32Array(16 * FRAMES);
  for (const [source, list] of groups) {
    const material = new MeshStandardNodeMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(material, source);
    material.color = source.color; // any swatch that also changes the rims
    material.positionNode = posed;
    const mesh = new THREE.Mesh(joined(list), material);
    cullParts(mesh, list);
    standsFor(mesh, list[0].mesh);
    mesh.name = 'wheels-' + source.name;
    mesh.userData.wheelMatrices = values;
    mesh.userData.wheelBefore = before;
    mesh.receiveShadow = true;
    mesh.raycast = (ray, hits) => {
      for (const part of list) part.mesh.raycast(ray, hits);
    };
    parent.add(mesh);
    for (const { mesh } of list) {
      if (mesh.castShadow) mesh.layers.set(CASTER_LAYER);
      else mesh.layers.disableAll();
    }
  }
  if (hulls.length === 4) {
    parts.push(...hulls);
    joinCasters(parent, parts, values);
  }
  const matrix = new THREE.Matrix4();
  const update = () => {
    before.set(values);
    for (const { pivot, spin } of rig.wheels) {
      pivot.updateMatrix();
      spin.updateMatrix();
    }
    for (const { mesh, id, frame } of parts) {
      if (frame.parent === parent) matrix.copy(frame.matrix);
      else matrix.multiplyMatrices(frame.parent!.matrix, frame.matrix);
      matrix.multiply(mesh.matrix).toArray(values, id * 16);
    }
  };
  update();
  before.set(values);
  return update;
}
