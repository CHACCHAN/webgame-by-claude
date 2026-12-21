import * as THREE from 'three';

/**
 * The aircraft parked on Edwards' apron, from the fighters' own models (scenery: seen from 30 m to a few hundred).
 * `tools/parked-jets.ts` bakes the types' models (public/models/jets/<id>.glb) into one small file, `PARKED_FILE`:
 * per type the airframe, gear and nozzles simplified to 2 cm on a shared atlas (each type's at a quarter of its size:
 * base colour; occlusion / roughness / metalness), and the canopy's glass with the lamps' lenses (dark, colour per
 * vertex). The nine F-15s share one copy of the meshopt attributes. Their world transforms
 * include the grade of the apron, a small landing-gear correction after compression, and
 * the original transform of the quantised model. One draw per part, one shadow caster.
 *
 * Fetched at the start of the course's load (`Game.survey`, Edwards only) and waited for in `Game.buildWorld`, so the
 * scenery is built and its shaders compiled behind the loading screen; without the file (or a type in it) the
 * aircraft are the procedural stand-ins (`JetModel.parkedJets`), as before.
 */

/** the types that stand on the apron: the order is each one's slot in the shared atlas */
export const PARKED_TYPES = ['f15c'] as const;
/** the baked file, in public/models/jets/ */
export const PARKED_FILE = 'parked.glb';

interface Part {
  geometry: THREE.BufferGeometry;
  toModel: THREE.Matrix4;
}
interface Kit {
  types: Map<string, { airframe: Part | null; glass: Part | null }>;
  base: TexImageSource | null;
  orm: TexImageSource | null;
}

let kit: Kit | null = null;
let pending: Promise<void> | null = null;

/** how the last load went (ms from its start to the file's arrival, main-thread ms of reading it out): for probes */
export const parkedStats = { fetchMs: 0, readMs: 0, types: 0 };

/** Fetch the baked aircraft (once). A failure leaves the stand-ins. */
export function loadParkedJets(): Promise<void> {
  return (pending ??= load().catch((e) => console.warn('parked aircraft: the stand-ins', e)));
}

/**
 * `loadParkedJets`, waited for at most `ms`: on a slow link the course does not wait for scenery (the file goes on
 * loading, and the next build of the course has it).
 */
export function parkedJetsWithin(ms: number): Promise<void> {
  return Promise.race([loadParkedJets(), new Promise<void>((r) => setTimeout(r, ms))]);
}

/** the types that can be drawn from their models (after `loadParkedJets`) */
export const parkedModelReady = (id: string) => !!kit?.types.has(id);

async function load() {
  if (typeof document === 'undefined') return;
  const t0 = performance.now();
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(`/models/jets/${PARKED_FILE}`);
  parkedStats.fetchMs = Math.round(performance.now() - t0);
  const t1 = performance.now();
  gltf.scene.updateMatrixWorld(true);
  const types: Kit['types'] = new Map();
  let base: TexImageSource | null = null, orm: TexImageSource | null = null;
  for (const id of PARKED_TYPES) {
    const node = gltf.scene.getObjectByName(id);
    if (!node) continue;
    const parts: { airframe: Part | null; glass: Part | null } = { airframe: null, glass: null };
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name === 'parked-airframe') {
        parts.airframe = { geometry: mesh.geometry, toModel: mesh.matrixWorld.clone() };
        base ??= (mat.map?.image as TexImageSource | undefined) ?? null;
        orm ??= (mat.roughnessMap?.image as TexImageSource | undefined) ?? null;
      } else if (mat.name === 'parked-glass') parts.glass = { geometry: mesh.geometry, toModel: mesh.matrixWorld.clone() };
    });
    if (parts.airframe) {
      const seat = seatOnWheels(parts.airframe);
      parts.airframe.toModel.premultiply(seat);
      parts.glass?.toModel.premultiply(seat);
      types.set(id, parts);
    }
  }
  parkedStats.readMs = Math.round(performance.now() - t1);
  parkedStats.types = types.size;
  if (!base) return;
  kit = { types, base, orm };
}

/** After simplification the main tyres sit about 2 mm below the nose tyre.
 * Measure both axle heights once on the actual airframe, in metres. Z=0
 * is between those axles, even for the simplified version. */
function seatOnWheels({ geometry, toModel }: Part) {
  const main = new THREE.Vector3(0, Infinity, 0), nose = main.clone();
  const p = new THREE.Vector3(), positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(toModel);
    const wheel = p.z > 0 ? nose : main;
    if (p.y < wheel.y) wheel.copy(p);
  }
  if (!(nose.z > main.z)) throw Error('Missing landing gear');
  const seat = new THREE.Matrix4().makeRotationX(Math.atan2(nose.y - main.y, nose.z - main.z));
  return seat.setPosition(0, -main.applyMatrix4(seat).y, 0);
}

export interface ParkedSpot {
  matrix: THREE.Matrix4;
  id: string;
}

/**
 * The parked aircraft of these spots that have a model, as two meshes (airframe, glass); null when none has.
 * Every call makes its own geometry, textures and materials (a course that is freed frees them).
 */
export function parkedFromModels(spots: ParkedSpot[]): THREE.Group | null {
  if (!kit) return null;
  const list = spots.filter((s) => kit!.types.has(s.id));
  if (!list.length) return null;
  const group = new THREE.Group();
  group.name = 'parked-aircraft';
  const tex = (img: TexImageSource | null, srgb: boolean) => {
    if (!img) return null;
    const t = new THREE.Texture(img as THREE.Texture['image']);
    // (glTF's way up: the picture's first row is v = 0)
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const baseTex = tex(kit.base, true), ormTex = tex(kit.orm, false);
  const airMat = new THREE.MeshStandardMaterial({ map: baseTex, aoMap: ormTex, roughnessMap: ormTex, metalnessMap: ormTex, roughness: 1, metalness: ormTex ? 1 : 0.2, vertexColors: true });
  airMat.name = 'parked-airframe';
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0 });
  glassMat.name = 'parked-glass';
  for (const [id, type] of kit.types) {
    const places = list.filter((s) => s.id === id);
    if (!places.length) continue;
    for (const [part, mat] of [['airframe', airMat], ['glass', glassMat]] as const) {
      const p = type[part];
      if (!p) continue;
      // Keep the source attributes off the GPU. Disposing one course must not
      // invalidate another one's interleaved buffers on the WebGPU backend.
      const mesh = new THREE.InstancedMesh(p.geometry.clone(), mat, places.length);
      mesh.name = mat.name;
      const m = new THREE.Matrix4();
      places.forEach((s, i) => mesh.setMatrixAt(i, m.multiplyMatrices(s.matrix, p.toModel)));
      group.add(mesh);
    }
  }
  return group;
}
