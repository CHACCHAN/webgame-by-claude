import * as THREE from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { PICTURE_LAYER } from './viewLayers';
import { LAMP_REACH } from './lampField';

// Static batches only. In particular, the autobahn's guardrails are a moving
// window. The airfield's parked machinery stays in place under the work lights.
const solids = new Set([
  'town-hotel', 'town-house', 'town-concrete', 'town-f1-concrete', 'town-handrail',
  'utility-poles', 'transformers', 'street-lights', 'bus-stop', 'vending-machines', 'curve-mirrors', 'parked-service',
  'touge-structures-solid', 'touge-structures-metal', 'touge-structures-signs', 'torii', 'hokora',
  'roadside-formed', 'roadside-block', 'roadside-shotcrete', 'roadside-steelwork',
  'noise-walls', 'bridge-steel', 'bridge-uprights', 'structures', 'gantries', 'emergency-phones',
  'autobahn-structures-metal', 'autobahn-structures-signs', 'airbase-signs',
  'parked-airframe', 'parked-aircraft',
]);

/** Once before culling, after updateMatrixWorld. The three world points are borrowed until emit returns. */
export function lampCasters(group: THREE.Group, emit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void,
                            sources?: readonly THREE.Vector3[]): void {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const normal = new THREE.Vector3(), edge = new THREE.Vector3();
  const world = new THREE.Matrix4(), local = new THREE.Matrix4(), identity = new THREE.Matrix4();
  const bound = new THREE.Sphere();
  // street_light.py: straight shaft up to the bend. Never include the bowl around the light.
  const lampGroups = new Set<THREE.Object3D>();
  const shaft = new THREE.CylinderGeometry(0.05, 0.095, 6.26, 6, 1, true).translate(0, 3.13, 0);
  function faces(geometry: THREE.BufferGeometry, supports: boolean, signs: boolean, transform: boolean, wings: boolean, limit: number) {
    const p = geometry.getAttribute('position'), index = geometry.index?.array;
    if (!p) return;
    // The production meshes store xyz triples. Keep the accessor for interleaved and encoded attributes.
    const xyz = p instanceof THREE.BufferAttribute && p.itemSize === 3 && !p.normalized &&
      p.array instanceof Float32Array ? p.array : null;
    const end = Math.min(index?.length ?? p.count, geometry.drawRange.start + geometry.drawRange.count, limit);
    for (let i = geometry.drawRange.start; i + 2 < end; i += 3) {
      if (xyz) {
        a.fromArray(xyz, (index ? index[i] : i) * 3);
        b.fromArray(xyz, (index ? index[i + 1] : i + 1) * 3);
        c.fromArray(xyz, (index ? index[i + 2] : i + 2) * 3);
      } else {
        a.fromBufferAttribute(p, index ? index[i] : i);
        b.fromBufferAttribute(p, index ? index[i + 1] : i + 1);
        c.fromBufferAttribute(p, index ? index[i + 2] : i + 2);
      }
      if (transform) { a.applyMatrix4(world); b.applyMatrix4(world); c.applyMatrix4(world); }
      if (supports && Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) < 2) continue;
      normal.subVectors(b, a).cross(edge.subVectors(c, a));
      // Vertical projection of the triangle (cross product is twice its area).
      // Ignore shallow roofs and floors. Keep small sign facets up to 5 m², other faces from 0.005 m².
      const side = normal.x * normal.x + normal.z * normal.z;
      if (side > normal.y * normal.y) {
        if (signs ? side <= 10 * 10 : side >= 0.01 * 0.01) emit(a, b, c);
      } else if (wings && Math.abs(normal.y) > 0.003) emit(a, b, c);
    }
  }
  group.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || !(mesh.layers.mask & (1 | (1 << PICTURE_LAYER)))) return;
    const name = mesh.name || mesh.parent?.name || '';
    // Use the continuous low-detail beams and posts, regardless of the current LOD.
    const end = mesh.userData.lampCasterEnd as number | undefined;
    if (!name.startsWith('roadside-steel-far-') && (!mesh.visible || (end === undefined && !solids.has(name)))) return;
    if (mesh instanceof THREE.SkinnedMesh || mesh.morphTargetInfluences) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial & NodeMaterial;
    if (Array.isArray(mat) || !mat.visible || mat.transparent || mat.opacity < 1 || mat.transmission > 0 ||
        mat.alphaMap || mat.alphaTest || mat.alphaHash || mat.alphaToCoverage || mat.maskNode || mat.opacityNode || mat.alphaTestNode) return;

    // fixedProps has one copy per view. The picture's fixedAt contains every foot at load time.
    const feet = name === 'street-lights' ? mesh.geometry.getAttribute('fixedAt') : null;
    if (!feet && (name === 'street-lights' || mat.positionNode || mesh.geometry.isInstancedBufferGeometry)) return;
    if (feet && mesh.parent) {
      // Each material piece in the prop has the same placement list.
      if (lampGroups.has(mesh.parent)) return;
      lampGroups.add(mesh.parent);
    }
    const geometry = feet ? shaft : mesh.geometry;
    const count = feet ? feet.count : mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    // The shed lights and finish lights sit right in their crossbeams.
    // Keep upright supports but leave the beam and the wide banner out.
    const supports = name === 'roadside-formed' || name === 'touge-structures-metal' || name === 'gantries';
    const signs = name === 'touge-structures-signs';
    // Aircraft and service vehicles share quantised parts. Reject whole
    // instances outside all light volumes before decoding any triangles.
    const wings = name === 'parked-airframe' || name === 'parked-aircraft' || name === 'parked-service';
    const bounded = wings && sources && mesh instanceof THREE.InstancedMesh;
    if (bounded && !geometry.boundingSphere) geometry.computeBoundingSphere();
    for (let j = 0; j < count; j++) {
      if (feet) local.makeTranslation(feet.getX(j), feet.getY(j), feet.getZ(j));
      else if (mesh instanceof THREE.InstancedMesh) mesh.getMatrixAt(j, local);
      else local.identity();
      world.multiplyMatrices(mesh.matrixWorld, local);
      const transform = !world.equals(identity);
      if (bounded) {
        bound.copy(geometry.boundingSphere!).applyMatrix4(world);
        const reach = (LAMP_REACH + bound.radius) ** 2;
        if (!sources.some(p => bound.center.distanceToSquared(p) <= reach)) continue;
      }
      faces(geometry, supports, signs, transform, wings, end ?? Infinity);
    }
  });
}
