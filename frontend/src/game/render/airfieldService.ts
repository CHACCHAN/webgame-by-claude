import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, mix } from 'three/tsl';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { equipment, parkedTransform, type Equipment, type Parked } from './airfieldParking';
import { placementBounds } from './sceneryBounds';
import { wetness } from './weather';
import { asset } from '../../files';

type Model = { part: THREE.BufferGeometry; local: THREE.Matrix4 };
const types = Object.keys(equipment) as Equipment[];
const vehicles = new Map<Equipment, Model>();
let loading: Promise<void> | undefined;

/** Five assemblies in one meshopt file. Leave their signed, normalized positions
 * in the original quantization frame. Applying the transform to the attributes
 * would clamp the geometry to a metre either side of the origin. */
export function loadServiceVehicles() {
  if (!loading) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loading = loader.loadAsync(asset('/models/props/airfield_service.glb')).then(({ scene }) => {
      scene.updateMatrixWorld(true);
      for (const type of types) {
        const m = scene.getObjectByName(type);
        if (!(m instanceof THREE.Mesh)) continue;
        const g = m.geometry as THREE.BufferGeometry;
        const { position, normal, color, _orm } = g.attributes;
        if (!g.index?.count || !position?.count || normal?.count !== position.count ||
          color?.count !== position.count || _orm?.count !== position.count || _orm.itemSize !== 4) continue;
        vehicles.set(type, { part: g, local: m.matrixWorld.clone() });
      }
    }).catch((err) => {
      loading = undefined; // a later course build may retry
      console.warn('Airfield service vehicles unavailable, using the simple shapes', err);
    });
  }
  return loading;
}

/** Return the spots still needing a stand-in. No asynchronous swaps into a built
 * world. Lamp shadows, contact shade and shaders belong to that same layout. */
export function addServiceVehicles(group: THREE.Group, spots: readonly Parked[], lift: number, shadows: boolean) {
  if (!vehicles.size) return spots;
  const material = new MeshStandardNodeMaterial({ vertexColors: true });
  const surface = attribute('_orm', 'vec4');
  material.aoNode = surface.x;
  material.roughnessNode = surface.y.mul(mix(1, 0.68, wetness)).max(0.12);
  material.metalnessNode = surface.z;
  material.name = 'airfield-service';
  for (const [type, { part, local }] of vehicles) {
    const at = spots.filter(s => s.type === type);
    if (!at.length) continue;
    const mesh = new THREE.InstancedMesh(part.clone(), material, at.length);
    mesh.name = 'parked-service';
    mesh.userData.equipment = type;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    at.forEach((spot, i) => mesh.setMatrixAt(i, parkedTransform(spot, lift).multiply(local)));
    // The rescue trucks alone are more than a kilometre apart.
    placementBounds(mesh);
    group.add(mesh);
  }
  return spots.filter(s => !vehicles.has(s.type));
}
