// The one plane tree beside the HALC stair. Bound the entire mesh of each
// model, including transparent parts of a card. This is a still-air check.
// bun tools/city/l-deck-tree.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildNear } from '../../src/game/city/build';
import { decodeSheet } from '../../src/game/city/format';
import { SOUTH } from '../../src/game/city/lDeckFrontPlan';
import { withStations } from '../../src/game/city/stations';
import { plantsOf } from '../../src/game/city/trees';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_1.bin'))));
const tile = buildNear(sheet, 8, () => .4)!;
const row = plantsOf(tile.things, 0, 0, [0, 1, 2, 3, 4, 5, 6]);
const tree = row.find(t => Math.hypot(t.x - 7.38, t.z - 93.47) < .01)!;
const c = Math.cos(tree.yaw), s = Math.sin(tree.yaw);
const lean = (q: number) => (Math.round((q + 1) * 31.5) / 31.5 - 1) * Math.round((tree.lean ?? 0) * 7) * .025;
const lx = lean(tree.nx ?? 0), lz = lean(tree.nz ?? 0);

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

for (const id of ['suzukake', 'suzukake.lite', 'suzukake.low']) {
  const { scene } = await geometry(id);
  scene.updateMatrixWorld(true);
  const p = new Vector3();
  let min = Infinity, count = 0, max = -Infinity;
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const name = /^v\d+_/.test(node.name) ? node.name : node.parent?.name;
    if (!name?.startsWith('v' + tree.variant + '_lod')) return;
    const pos = node.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld).multiplyScalar(tree.scale);
      const x = tree.x + (p.x * c + p.z * s) * tree.girth + lx * p.y;
      const z = tree.z + (p.z * c - p.x * s) * tree.girth + lz * p.y;
      min = Math.min(min, SOUTH.line.v([x, 0, z]) - SOUTH.half);
      max = Math.max(max, SOUTH.line.u([x, 0, z]));
      count++;
    }
  });
  const end = SOUTH.arrival! - max;
  console.log(id, tree.variant, count, +min.toFixed(3), +end.toFixed(3));
  if (!count || !(min > 0 && end > 0)) process.exitCode = 1;
}
