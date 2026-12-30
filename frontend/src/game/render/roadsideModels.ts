import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { asset } from '../../files';

/**
 * The roadside's modules, our own: built by Blender scripts (tools/blender/roadside/<id>.py → `node
 * tools/blender-models.cjs roadside` → public/models/roadside). A module is written in the road's frame (z = metres
 * along the road, x = outwards from the line it stands on, y = up) and render/roadside.ts lays it along the road
 * vertex by vertex, so a guardrail span bends with a hairpin. The models' materials only name what a part is made of
 * (`galvanised`, `reflector`, …): the game's own materials are put in their place.
 */
export type RoadsideId = 'guardrail' | 'guardrail_dent' | 'guardrail_end' | 'delineator' | 'gutter_grate' | 'rockfall_fence' | 'rockfall_fence_end';

const IDS: RoadsideId[] = ['guardrail', 'guardrail_dent', 'guardrail_end', 'delineator', 'gutter_grate', 'rockfall_fence', 'rockfall_fence_end'];

/** a module's triangles per material name (float position / normal / uv, indexed) */
export type RoadsidePart = Map<string, THREE.BufferGeometry>;

const parts = new Map<RoadsideId, RoadsidePart>();

/** The loaded module, or null (the scenery then keeps its plain shapes). */
export function roadsidePart(id: RoadsideId) {
  return parts.get(id) ?? null;
}

/**
 * Unpack once per module. The optimiser drops UVs on untextured GLBs. Project each triangle in metres in the
 * module frame, before the bends. A single (z,y) projection collapses the grating's top, post caps and bolt
 * sides. Split only at projection changes and keep the original smooth normals across each split. (`beam`: a guardrail's painted steel,
 * which the roadside gives its own coordinates, `SPAN`: nothing to split there, a seventh fewer vertices along every rail.)
 */
function plain(mesh: THREE.Mesh, beam = false) {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const points = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], index: number[] = [];
  const remap = new Int32Array(pos.count * 3).fill(-1);
  const ix = geo.index?.array;
  for (let i = 0; i < (ix?.length ?? pos.count); i += 3) {
    const tri = ix ? [ix[i], ix[i + 1], ix[i + 2]] : [i, i + 1, i + 2];
    const p = points[tri[0]];
    a.subVectors(points[tri[1]], p).cross(b.subVectors(points[tri[2]], p));
    const x = Math.abs(a.x), y = Math.abs(a.y), z = Math.abs(a.z);
    const axis = beam || (x >= y && x >= z) ? 0 : y >= z ? 1 : 2;
    for (const v of tri) {
      const key = 3 * v + axis;
      if (remap[key] < 0) {
        const q = points[v];
        remap[key] = positions.length / 3;
        positions.push(q.x, q.y, q.z);
        a.fromBufferAttribute(nor, v).applyNormalMatrix(normalMatrix);
        normals.push(a.x, a.y, a.z);
        uv.push(axis === 2 ? q.x : q.z, axis === 1 ? q.x : q.y);
      }
      index.push(remap[key]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(index);
  return out;
}

export async function loadRoadsideModels() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(
    IDS.filter((id) => !parts.has(id)).map(async (id) => {
      try {
        const gltf = await loader.loadAsync(asset(`/models/roadside/${id}.glb`));
        gltf.scene.updateMatrixWorld(true);
        const part: RoadsidePart = new Map();
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const name = (m.material as THREE.Material).name;
          // (the optimiser joins a model's meshes per material: one mesh each)
          if (!part.has(name)) part.set(name, plain(m, name === 'galvanised' && id.startsWith('guardrail')));
        });
        parts.set(id, part);
      } catch (err) {
        console.warn(`roadside model ${id} not loaded, the roadside keeps its plain shapes`, err);
      }
    }),
  );
}
