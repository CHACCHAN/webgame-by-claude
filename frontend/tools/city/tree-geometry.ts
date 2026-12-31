// Geometry-only bounds for the standing street trees, including
// the transparent parts of the leaf cards. Measured in still air.
import { readFileSync } from 'node:fs';
import { Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Planted } from '../../src/game/render/vegetation';

// Load only geometry. The original GLB files remain untouched.
function geometry(id: string) {
  const bytes = readFileSync('public/models/nature/' + id + '.glb');
  const end = 20 + bytes.readUInt32LE(12);
  const meta = JSON.parse(bytes.toString('utf8', 20, end));
  for (const m of meta.meshes) for (const part of m.primitives) delete part.material;
  delete meta.materials;
  delete meta.textures;
  delete meta.images;
  const json = Buffer.from(JSON.stringify(meta));
  if (json.length > end - 20) throw Error('No space for GLB header');
  bytes.fill(32, 20, end);
  bytes.set(json, 20);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '');
}

export async function treeGeometry(id: string, tree: Planted, visit: (x: number, y: number, z: number) => void) {
  const c = Math.cos(tree.yaw), s = Math.sin(tree.yaw);
  // Use the six-bit components and three-bit lean of forestInstances.
  const lean = (q: number) => (Math.round((q + 1) * 31.5) / 31.5 - 1) * Math.round((tree.lean ?? 0) * 7) * .025;
  const lx = lean(tree.nx ?? 0), lz = lean(tree.nz ?? 0);
  const { scene } = await geometry(id);
  scene.updateMatrixWorld(true);
  const p = new Vector3();
  let count = 0;
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const name = /^v\d+_/.test(node.name) ? node.name : node.parent?.name;
    if (!name?.startsWith('v' + tree.variant + '_lod')) return;
    const pos = node.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld).multiplyScalar(tree.scale);
      const x = tree.x + (p.x * c + p.z * s) * tree.girth + lx * p.y;
      const z = tree.z + (p.z * c - p.x * s) * tree.girth + lz * p.y;
      visit(x, tree.y + p.y, z);
      count++;
    }
  });
  return count;
}
