/**
 * From frontend, after rebuilding a car with tools/blender-models.cjs:
 *   npx tsx tools/traffic-models.ts [raijin,r34] [--check]
 * One self-contained GLB per car. Keep the four instancing batches and the player rig's exact lamp positions.
 * Sample the source atlases and vertex occlusion here so the game needs neither those images nor a simplifier.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Document, Logger, NodeIO, Verbosity } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { paintParts, rigFromTemplate } from '../src/game/render/CarModel';
import { baked, mergeRigidParts } from '../src/game/render/mergeParts';
import { TRAFFIC_LAMP_GAIN, TRAFFIC_PARTS, type TrafficPart } from '../src/game/render/trafficModels';
import { CAR_ORDER, CAR_SPECS, type CarId } from '../src/game/vehicle/carSpecs';

const MODELS = path.join(import.meta.dirname, '../public/models');
const OUT = path.join(MODELS, 'traffic');
// Keep the embedded images as blobs during the Three.js import. Only the atlases we sample need decoding.
Object.assign(globalThis, { self: globalThis, createImageBitmap: async (blob: Blob) => blob });

const HEAD = new THREE.Color(1, 0.92, 0.8).multiplyScalar(2.4);
const TAIL = new THREE.Color(1, 0.05, 0.03).multiplyScalar(1.8);
const PARK = new THREE.Color(1, 0.86, 0.66).multiplyScalar(0.9);
const linear = Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
const data = Array.from({ length: 256 }, (_, i) => i / 255);

/** glTF UVs have their origin at the top left. Decode sRGB before filtering, as on the GPU. */
async function sampler(map: THREE.Texture) {
  const blob = map.image as Blob;
  const { data: rgb, info: { width, height } } = await sharp(Buffer.from(await blob.arrayBuffer())).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const lut = map.colorSpace === THREE.SRGBColorSpace ? linear : data;
  const uv = new THREE.Vector2();
  map.updateMatrix();
  return (u: number, v: number, out: THREE.Color) => {
    map.transformUv(uv.set(u, v));
    const x = uv.x * width - 0.5, y = uv.y * height - 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y), s = x - x0, t = y - y0;
    const at = (i: number, j: number) => 3 * (((j + height) % height) * width + (i + width) % width);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    const channel = (k: number) =>
      (lut[rgb[a + k]] * (1 - s) + lut[rgb[b + k]] * s) * (1 - t) + (lut[rgb[c + k]] * (1 - s) + lut[rgb[d + k]] * s) * t;
    return out.setRGB(channel(0), channel(1), channel(2));
  };
}

function part() {
  return { positions: [] as number[], normals: [] as number[], colors: [] as number[], indices: [] as number[] };
}

type CarMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type Parts = Record<TrafficPart, ReturnType<typeof part>>;

/** Edge collapses and the final grid rounding can turn a thin triangle over. Check the actual decoded positions
 * against the original split normals as stored by meshopt, then replace only the affected index buffers. */
async function encode(doc: Document, io: NodeIO) {
  const bytes = await io.writeBinary(doc);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '');
  const primitives = doc.getRoot().listMeshes()[0].listPrimitives();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let changed = false;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as CarMesh;
    if (!mesh.isMesh) return;
    const geo = baked(mesh.geometry, mesh.matrixWorld);
    const { position, normal } = geo.attributes;
    const faceOf = (p: typeof position, i: number, j: number, h: number) => {
      a.fromBufferAttribute(p, i);
      return b.fromBufferAttribute(p, j).sub(a).cross(c.fromBufferAttribute(p, h).sub(a));
    };
    const idx = geo.index!.array, out: number[] = [];
    let dirty = false;
    for (let k = 0; k < idx.length; k += 3) {
      const i = idx[k], j = idx[k + 1], h = idx[k + 2];
      // Collinear grid points can appear to enclose a sliver after conversion to float metres.
      if (faceOf(mesh.geometry.attributes.position, i, j, h).lengthSq() === 0) {
        dirty = true;
        continue;
      }
      const face = faceOf(position, i, j, h);
      const outward = a.fromBufferAttribute(normal, i).add(c.fromBufferAttribute(normal, j)).add(c.fromBufferAttribute(normal, h));
      if (face.lengthSq() < 4e-20) dirty = true;
      else if (face.dot(outward) < 0) {
        out.push(i, h, j);
        dirty = true;
      } else out.push(i, j, h);
    }
    if (dirty) {
      const prim = primitives.find((p) => p.getMaterial()!.getName() === mesh.material.name)!;
      prim.getIndices()!.setArray(new Uint16Array(out));
      changed = true;
    }
  });
  return changed ? io.writeBinary(doc) : bytes;
}

/**
 * Traffic has opaque windows. Spare the interior detail behind them, keeping the visible faces, a ring around
 * them and any triangle with even one vertex near the surface. Never trim the body silhouette or the lights.
 * Orthographic depth and face number from all around the car, including the roof and the underside.
 */
function removeInterior(parts: Parts) {
  const points: number[] = [], faces: number[] = [];
  for (const role of TRAFFIC_PARTS) {
    const { positions, indices } = parts[role];
    const start = points.length / 3;
    for (const i of indices) faces.push(start + i);
    for (const x of positions) points.push(x);
  }
  const side = 512, scale = side / 7;
  const view = new Float64Array(points.length), keep = new Uint8Array(points.length / 3);
  const depth = new Float32Array(side * side), front = new Int32Array(depth.length);
  function project(pitch: number, yaw: number) {
    const a = Math.sin(yaw), b = Math.cos(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1] - 0.8, z = points[i + 2], f = a * x + b * z;
      view[i] = side / 2 + scale * (x * b - z * a);
      view[i + 1] = side / 2 + scale * (y * c - f * d);
      view[i + 2] = c * f + d * y;
    }
    depth.fill(-Infinity);
    front.fill(-1);
    for (let i = 0; i < faces.length; i += 3) {
      const v = 3 * faces[i], w = 3 * faces[i + 1], u = 3 * faces[i + 2];
      const x0 = view[v], y0 = view[v + 1], x1 = view[w], y1 = view[w + 1], x2 = view[u], y2 = view[u + 1];
      const area = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (!area) continue;
      const left = Math.ceil(Math.min(x0, x1, x2)), right = Math.max(x0, x1, x2);
      const top = Math.ceil(Math.min(y0, y1, y2)), bottom = Math.max(y0, y1, y2);
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
        const s = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / area;
        const t = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / area;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const z = s * view[v + 2] + t * view[w + 2] + (1 - s - t) * view[u + 2];
        const k = y * side + x;
        if (z > depth[k]) {
          depth[k] = z;
          front[k] = i;
        }
      }
    }
    for (const i of front) if (i >= 0) keep[faces[i]] = keep[faces[i + 1]] = keep[faces[i + 2]] = 1;
    for (let i = 0; i < view.length; i += 3) {
      const k = Math.round(view[i + 1]) * side + Math.round(view[i]);
      if (view[i + 2] >= depth[k] - 0.008) keep[i / 3] = 1;
    }
  }
  for (const pitch of [-0.4, 0, 0.32, 0.72, 1.15]) for (let k = 0; k < 12; k++) project(pitch, k * Math.PI / 6);
  project(Math.PI / 2, 0);
  project(-Math.PI / 2, 0);
  let offset = 0;
  for (const role of TRAFFIC_PARTS) {
    const p = parts[role];
    if (role === 'matte' || role === 'gloss') {
      const kept: number[] = [];
      for (let i = 0; i < p.indices.length; i += 3) {
        const a = p.indices[i], b = p.indices[i + 1], c = p.indices[i + 2];
        if (keep[offset + a] || keep[offset + b] || keep[offset + c]) kept.push(a, b, c);
      }
      p.indices = kept;
    }
    offset += p.positions.length / 3;
  }
}

async function bake(id: CarId, io: NodeIO) {
  const bytes = fs.readFileSync(path.join(MODELS, 'cars', `${id}.glb`));
  const source = createHash('sha256').update(bytes).digest('hex');
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '');
  mergeRigidParts(scene);
  const spec = CAR_SPECS[id];
  const rig = rigFromTemplate(scene, spec);
  paintParts(rig.root, spec, spec.colors.body);
  rig.root.updateMatrixWorld(true);
  const parts = { paint: part(), gloss: part(), matte: part(), lamp: part() };
  const pictures = new Map<THREE.Texture, Awaited<ReturnType<typeof sampler>>>();
  async function read(map: THREE.Texture | null) {
    if (!map) return;
    if (!pictures.has(map)) pictures.set(map, await sampler(map));
    return pictures.get(map)!;
  }

  const meshes: CarMesh[] = [];
  rig.root.traverseVisible((o) => { if ((o as CarMesh).isMesh) meshes.push(o as CarMesh); });
  for (const mesh of meshes) {
    const mat = mesh.material;
    if (Array.isArray(mat)) throw new Error(`${id}: unexpected multi-material mesh`);
    if (mat.alphaTest > 0) continue;
    const name = mat.name;
    const lamp = name === 'popup_lens' ? HEAD : name === 'headlight' ? (rig.popUps ? PARK : HEAD) : name === 'taillight' ? TAIL : null;
    const glass = name === 'glass' || (mat.transparent && mat.opacity < 0.95);
    const fixed: TrafficPart | null = name === 'paint' ? 'paint' : lamp ? 'lamp' : glass ? 'gloss' : null;
    const albedo = fixed ? null : await read(mat.map);
    const orm = fixed ? null : await read(mat.metalnessMap);
    const geo = baked(mesh.geometry, mesh.matrixWorld);
    const { position: pos, normal, uv, color: occlusion } = geo.attributes;
    const weights = [0.006, 0.006, 0.006];
    // Keep lamp shapes, the body silhouette and the original split normals at sharp edges.
    const error = lamp ? 0.003 : name === 'paint' || glass ? 0.005 : name === 'tire' ? 0.008 : name === 'rim' ? 0.009 : 0.012;
    const [index] = MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(geo.index!.array), pos.array as Float32Array, 3, normal.array as Float32Array, 3,
      weights, null, 0, error, ['ErrorAbsolute', 'Prune', 'Permissive'],
    );
    const rgb = new THREE.Color(), mr = new THREE.Color();
    const colors = new Float32Array(pos.count * 3);
    const gloss = new Uint8Array(pos.count);
    const visited = new Set<number>();
    for (const i of index) {
      if (visited.has(i)) continue;
      visited.add(i);
      if (lamp) rgb.copy(lamp).multiplyScalar(1 / TRAFFIC_LAMP_GAIN);
      else if (fixed === 'paint') rgb.setRGB(1, 1, 1);
      else if (glass) rgb.copy(mat.color).multiplyScalar(0.6);
      else {
        rgb.copy(mat.color);
        if (albedo) rgb.multiply(albedo(uv.getX(i), uv.getY(i), mr));
        if (mat.vertexColors && occlusion) rgb.multiply(mr.fromBufferAttribute(occlusion, i));
        mr.setRGB(1, 1, 1);
        if (orm) orm(uv.getX(i), uv.getY(i), mr);
        const bright = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b > 0.08;
        gloss[i] = Number(bright && (mat.metalness * mr.b > 0.5 || mat.roughness * mr.g < 0.25));
      }
      rgb.toArray(colors, i * 3);
    }
    // A shared atlas can include both chrome and black plastic. Split their triangles between the two batches.
    const remap = new Map<TrafficPart, Map<number, number>>();
    for (let k = 0; k < index.length; k += 3) {
      const role = fixed ?? (gloss[index[k]] + gloss[index[k + 1]] + gloss[index[k + 2]] >= 2 ? 'gloss' : 'matte');
      const out = parts[role];
      if (!remap.has(role)) remap.set(role, new Map());
      const table = remap.get(role)!;
      for (let j = k; j < k + 3; j++) {
        const i = index[j];
        if (!table.has(i)) {
          table.set(i, out.positions.length / 3);
          out.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          out.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
          out.colors.push(colors[3 * i], colors[3 * i + 1], colors[3 * i + 2]);
        }
        out.indices.push(table.get(i)!);
      }
    }
  }

  removeInterior(parts);
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(id);
  doc.setLogger(new Logger(Verbosity.WARN));
  const pairs = (lamps: THREE.Vector3[]) => lamps.map((v) => v.toArray());
  const node = doc.createNode(id).setMesh(mesh);
  doc.createScene(id).setExtras({
    id, source, popUps: !!rig.popUps, headlights: pairs(rig.anchors.headlights), taillights: pairs(rig.anchors.taillights),
  }).addChild(node);
  const vec3 = (a: number[]) => doc.createAccessor().setType('VEC3').setArray(new Float32Array(a)).setBuffer(buffer);
  for (const role of TRAFFIC_PARTS) {
    const { positions, normals, colors, indices } = parts[role];
    if (!indices.length) throw new Error(`${id}: no ${role} triangles`);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(doc.createMaterial(role))
      .setAttribute('POSITION', vec3(positions)).setAttribute('NORMAL', vec3(normals)).setAttribute('COLOR_0', vec3(colors))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer)));
  }
  const positionBits = 14;
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: positionBits, quantizeColor: 12 }));
  // glTF Transform fills the low bits of a normalized short by repeating its high bits. Store the same
  // signed grid directly so meshopt sees smaller deltas. KHR_mesh_quantization permits integer positions.
  const limit = 2 ** (positionBits - 1) - 1;
  for (const prim of mesh.listPrimitives()) {
    const position = prim.getAttribute('POSITION')!;
    const xyz = position.getArray();
    if (!(xyz instanceof Int16Array) || !position.getNormalized()) throw new Error(`${id}: expected normalized short positions`);
    position.setArray(xyz.map((v) => Math.round(v * limit / 32767))).setNormalized(false);
  }
  const [x, y, z] = node.getScale();
  node.setScale([x / limit, y / limit, z / limit]);
  const result = await encode(doc, io);
  const file = path.join(OUT, `${id}.glb`);
  if (process.argv.includes('--check')) {
    if (!fs.readFileSync(file).equals(result)) throw new Error(`${id}: run npx tsx tools/traffic-models.ts ${id}`);
  } else fs.writeFileSync(file, result);
  console.log(id, result.length, 'bytes', mesh.listPrimitives().map((p) => p.getIndices()!.getCount() / 3), 'triangles');
  return result.length;
}

const requested = process.argv.slice(2).filter((v) => v !== '--check').flatMap((v) => v.split(','));
for (const name of requested) if (!CAR_ORDER.includes(name as CarId)) throw new Error(`unknown car ${name}`);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
fs.mkdirSync(OUT, { recursive: true });
let total = 0;
for (const id of CAR_ORDER) if (!requested.length || requested.includes(id)) total += await bake(id, io);
console.log(total, 'bytes total');
