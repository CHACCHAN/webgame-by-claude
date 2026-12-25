/**
 * From frontend, after rebuilding a car with tools/blender-models.cjs:
 *   npx tsx tools/traffic-models.ts [raijin,r34] [--check]
 * One self-contained GLB per car. Keep the four material groups and the player rig's exact lamp positions.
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
import { measureBox } from '../src/game/render/vehicleShade';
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

/** how many sections a car's tyre has round it (`skinkit.tyre`), the first of them at any angle */
const SECTIONS = 60;

/** The passenger tyres are bodies of revolution. Keep the outer contour of each
 * section at half the original angular resolution. A general edge collapse
 * replaces the bead, shoulder and tread with long facets of alternating normals. */
function tread(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position;
  geo.computeBoundingBox();
  const hub = geo.boundingBox!.getCenter(new THREE.Vector3());
  const n = SECTIONS / 2, section: number[][] = Array.from({ length: n }, () => []);
  const v = new THREE.Vector3(), x: number[] = [], r: number[] = [], at: number[] = [];
  let s = 0, c = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(hub);
    at[i] = Math.atan2(v.z, v.y);
    s += Math.sin(at[i] * SECTIONS);
    c += Math.cos(at[i] * SECTIONS);
  }
  const first = Math.atan2(s, c) / SECTIONS;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(hub);
    const t = (at[i] - first) * n / (2 * Math.PI), j = Math.round(t);
    if (Math.abs(j - t) > 0.04) continue;
    x[i] = v.x;
    r[i] = Math.hypot(v.y, v.z);
    section[(j + n) % n].push(i);
  }
  const profile = section.map((vertices, j) => {
    if (!vertices.length) throw new Error('unexpected tyre section');
    const pick = (score: (i: number) => number) => vertices.reduce((a, i) => score(i) > score(a) ? i : a);
    // Extremes in the section plane, from bead through sidewall and shoulder to crown.
    const side = (s: number) => [
      pick(i => x[i] * s > 0 ? -r[i] : -1),
      pick(i => x[i] * s + 0.04 * r[i]),
      pick(i => x[i] * s + 0.58 * r[i]),
      pick(i => x[i] * s * 0.29 + r[i]),
    ];
    const mid = pick(i => r[i] - Math.abs(x[i]) * 0.15);
    // Use a radial normal across the smooth centre. A single groove wall
    // sampled here would tilt the highlight across the whole tread.
    const angle = first + 2 * Math.PI * j / n;
    geo.attributes.normal.setXYZ(mid, 0, Math.cos(angle), Math.sin(angle));
    return [...side(-1), mid, ...side(1).reverse()];
  });
  const tri: number[] = [];
  for (let j = 0; j < n; j++) {
    const a = profile[j], b = profile[(j + 1) % n];
    for (let k = 1; k < a.length; k++) tri.push(a[k - 1], b[k - 1], a[k], b[k - 1], b[k], a[k]);
  }
  return new Uint32Array(tri);
}

function part() {
  return { positions: [] as number[], normals: [] as number[], colors: [] as number[], pods: [] as number[], indices: [] as number[] };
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
 * Traffic glass is opaque. Test the simplified car from all around on its export grid. Count the
 * nearest hit both with two-sided materials (motorway) and front faces only (parked). A single
 * hit matters if it covers a gap or a deep recess. Never cut the paint, lenses or their surrounds.
 */
function removeInterior(parts: Parts, positionBits: number) {
  const points: number[] = [], faces: number[] = [];
  for (const role of TRAFFIC_PARTS) {
    const { positions, indices } = parts[role];
    const start = points.length / 3;
    for (const i of indices) faces.push(start + i);
    for (const x of positions) points.push(x);
  }

  const box = new THREE.Box3().setFromArray(points);
  const centre = box.getCenter(new THREE.Vector3()).toArray();
  const size = box.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z) / 2;
  const steps = 2 ** (positionBits - 1) - 1;
  // As in meshopt below, first write the normalised coordinates as float32. Snap the test copy only.
  for (let i = 0; i < points.length; i++) {
    const mid = centre[i % 3], t = Math.fround((points[i] - mid) / extent);
    points[i] = Math.fround(mid + Math.sign(t) * Math.round(Math.abs(t) * steps) * (extent / steps));
  }

  // Pixels per metre. Fit every rotation about the car, with room to shift the sampling grid.
  const scale = 160, height = 0.8;
  let radiusSq = 0;
  for (let i = 0; i < points.length; i += 3) {
    radiusSq = Math.max(radiusSq, points[i] ** 2 + (points[i + 1] - height) ** 2 + points[i + 2] ** 2);
  }
  const side = 2 * (Math.ceil(Math.sqrt(radiusSq) * scale) + 2);
  const view = new Float64Array(points.length), outside = new Uint8Array(points.length / 3);
  // Keyed by the first index of each face. Four hits seen both ways suffice for a shallow detail.
  const score = new Uint32Array(faces.length), keep = 16;
  // Keep the nearest, second and front-facing depths adjacent in memory.
  const depth = new Float32Array(3 * side * side);
  const first = new Int32Array(side * side), front = new Int32Array(side * side);

  let turn = 0;
  function project(pitch: number, yaw: number, density = scale) {
    const a = Math.sin(yaw), b = Math.cos(yaw), c = Math.cos(pitch), d = Math.sin(pitch);
    // R2 sequence. Shift both axes by a fraction of a pixel so thin trim cannot keep missing the rows.
    turn++;
    const ox = side / 2 + (turn * 0.7548776662466927) % 1 - 0.5;
    const oy = side / 2 + (turn * 0.5698402909980532) % 1 - 0.5;
    let left = side, right = 0, lo = side, hi = 0;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1] - height, z = points[i + 2], f = a * x + b * z;
      const w = ox + density * (x * b - z * a), h = oy + density * (y * c - f * d);
      view[i] = w;
      view[i + 1] = h;
      view[i + 2] = c * f + d * y;
      left = Math.min(left, w);
      right = Math.max(right, w);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    // Only clear and visit the bounding rectangle. Include the rounded samples at the silhouette.
    const stride = Math.round(right) + 1 - Math.floor(left);
    const end = (Math.round(hi) + 1 - Math.floor(lo)) * stride;
    const offset = Math.floor(lo) * stride + Math.floor(left);
    depth.fill(-Infinity, 0, 3 * end);

    // Intersect scanlines with the long edge and one short edge. A bounding box does far too much
    // work on a diagonal window seal. Depth is affine within the projected triangle.
    for (let i = 0; i < faces.length; i += 3) {
      let v = 3 * faces[i], w = 3 * faces[i + 1], u = 3 * faces[i + 2];
      let flipped = false;
      if (view[v + 1] > view[w + 1]) { const t = v; v = w; w = t; flipped = true; }
      if (view[w + 1] > view[u + 1]) { const t = u; u = w; w = t; flipped = !flipped; }
      if (view[v + 1] > view[w + 1]) { const t = v; v = w; w = t; flipped = !flipped; }
      const x0 = view[v], y0 = view[v + 1], x1 = view[w], y1 = view[w + 1], x2 = view[u], y2 = view[u + 1];
      const ax = x1 - x0, ay = y1 - y0, bx = x2 - x0, by = y2 - y0;
      const area = ax * by - ay * bx;
      if (Math.abs(area) < 1e-10) continue;
      const facing = (area > 0) !== flipped;
      const z0 = view[v + 2], az = view[w + 2] - z0, bz = view[u + 2] - z0;
      const dx = (az * by - bz * ay) / area, dy = (bz * ax - az * bx) / area;
      const long = bx / by, bottom = ay ? ax / ay : 0, top = y2 > y1 ? (x2 - x1) / (y2 - y1) : 0;
      for (let y = Math.ceil(y0); y < y2; y++) {
        const edge = x0 + long * (y - y0);
        const other = y < y1 ? x0 + bottom * (y - y0) : x1 + top * (y - y1);
        const limit = Math.max(edge, other), zy = z0 + dy * (y - y0), row = y * stride - offset;
        for (let x = Math.ceil(Math.min(edge, other)); x < limit; x++) {
          const k = row + x, p = 3 * k, z = zy + dx * (x - x0);
          if (z > depth[p]) {
            depth[p + 1] = depth[p];
            depth[p] = z;
            first[k] = i;
          } else if (z > depth[p + 1]) depth[p + 1] = z;
          if (facing && z > depth[p + 2]) { depth[p + 2] = z; front[k] = i; }
        }
      }
    }

    // No second surface (−Infinity), or the next one over 4 cm behind, protects the first hit.
    // Otherwise weight ordinary road coverage three times as much as front-only coverage.
    for (let k = 0, p = 0; k < end; k++, p += 3) {
      if (depth[p] === -Infinity) continue;
      score[first[k]] += depth[p] - depth[p + 1] > 0.04 ? keep : 3;
      if (depth[p + 2] > -Infinity) score[front[k]]++;
    }
    // A thin edge can miss all samples. Keep it if both ends touch empty pixels in the same view.
    // A lone end is weaker evidence, counted once per full-resolution view.
    if (density !== scale) return;
    for (let i = 0; i < view.length; i += 3) {
      const k = Math.round(view[i + 1]) * stride + Math.round(view[i]) - offset;
      outside[i / 3] = Number(depth[3 * k] === -Infinity);
    }
    for (let i = 0; i < faces.length; i += 3) {
      const corners = outside[faces[i]] + outside[faces[i + 1]] + outside[faces[i + 2]];
      score[i] += corners >= 2 ? keep : corners;
    }
  }

  for (const pitch of [0.72, 1.15]) for (let k = 0; k < 8; k++) project(pitch, k * Math.PI / 4, 75);
  project(Math.PI / 2, 0, 75);
  project(-Math.PI / 2, 0, 75);
  // A golden-angle spiral covers oblique views between the cardinal directions. Concentrate
  // samples at road level (roughly −4 to +23 degrees) with a tenth looking up from lower down.
  const views = 168;
  for (let k = 0; k < views; k++) {
    const t = (k + 0.5) / views;
    const pitch = t < 0.1 ? -0.26 + 0.19 * t / 0.1 : -0.07 + 0.47 * (t - 0.1) / 0.9;
    project(pitch, k * Math.PI * (3 - Math.sqrt(5)));
  }

  // Preserve the housing around each lens even at grazing angles. A single exposed light pixel blooms.
  const housing = Array.from({ length: 4 }, () => new THREE.Box3());
  const point = new THREE.Vector3();
  for (let i = 0; i < parts.lamp.positions.length; i += 3) {
    point.fromArray(parts.lamp.positions, i);
    housing[Number(point.x > 0) + 2 * Number(point.z > 0)].expandByPoint(point);
  }
  for (const box of housing) box.expandByScalar(0.025);
  function atLamp(i: number) {
    point.fromArray(points, 3 * i);
    return housing.some((box) => box.containsPoint(point));
  }
  let base = 0;
  for (const role of TRAFFIC_PARTS) {
    const p = parts[role];
    const n = p.indices.length;
    if (role !== 'lamp') {
      const kept: number[] = [], least = role === 'paint' ? 1 : keep;
      for (let i = 0; i < p.indices.length; i += 3) {
        const face = base + i;
        if (score[face] >= least || atLamp(faces[face]) || atLamp(faces[face + 1]) || atLamp(faces[face + 2])) {
          kept.push(p.indices[i], p.indices[i + 1], p.indices[i + 2]);
        }
      }
      p.indices = kept;
    }
    base += n;
  }
}

/** An atlas can hold everything from a window surround to a tiny fastener. Choose the error in metres
 * per connected piece, joining split normals only to find its bounds. Never cut a piece at a box edge. */
function panels(
  index: Uint32Array, xyz: Float32Array, material: string, lamps: THREE.Box3[],
  simplify: (indices: Uint32Array, error: number) => Uint32Array,
) {
  const parent = MeshoptSimplifier.generatePositionRemap(xyz, 3);
  function root(i: number) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]);
    parent[root(index[i + 1])] = a;
    parent[root(index[i + 2])] = a;
  }
  const bounds = new Map<number, THREE.Box3>(), p = new THREE.Vector3();
  for (let i = 0; i < parent.length; i++) {
    const id = root(i);
    parent[i] = id;
    if (!bounds.has(id)) bounds.set(id, new THREE.Box3());
    bounds.get(id)!.expandByPoint(p.fromArray(xyz, 3 * i));
  }
  // Wide, thin wings, lower lips and lens surrounds fold over first. Give those at most 2 mm, bodywork and
  // large exterior trim 4 mm. Keep the old 12 mm on small fittings and low underbody detail.
  const body: number[] = [], detail: number[] = [], fine: number[] = [];
  const carbon = material === 'carbon';
  const group = new Map<number, number[]>();
  for (const [id, box] of bounds) {
    box.getSize(p);
    const span = Math.max(p.x, p.y, p.z);
    // On a carbon wing the short trailing lip is separate. Both pieces need sub-mm accuracy.
    const wing = p.x > 1 && p.y < 0.08 && (carbon ? box.min.y > 0.9 : p.z > 0.1);
    box.getCenter(p);
    const surround = material === 'trim' && span > 0.05 && lamps.some((l) => l.containsPoint(p));
    if (wing || surround) group.set(id, fine);
    else if (material !== 'trim' || (span > 0.25 && box.max.y > 0.4)) group.set(id, body);
    else group.set(id, detail);
  }
  for (const i of index) group.get(parent[i])!.push(i);
  const reduce = (a: number[], error: number) => a.length ? simplify(new Uint32Array(a), error) : [];
  return new Uint32Array([
    ...reduce(body, carbon ? 0.006 : 0.004), ...reduce(detail, 0.012), ...reduce(fine, carbon ? 0.00075 : 0.002),
  ]);
}

/** Bake in the same space first. Where two materials share an edge, simplifying them independently
 * can expose the back of a tail lamp through the bonnet. Keep the points selected by the
 * neighbouring piece, including any extra points the trim needs along the edge of glass or paint. */
function reduceSurfaces(meshes: CarMesh[], pods: ReadonlySet<THREE.Object3D>, blockTread: boolean) {
  const lamps: THREE.Box3[] = [];
  // Adjacent materials can have slightly different quantisation grids. Match within a millimetre
  // cell in car space, only across materials. Never round, weld or move the actual vertices here.
  const joints = new Map<string, { material: string; shared: boolean; selected: boolean }>();
  const point = new THREE.Vector3();
  const layers = meshes.map((from) => {
    const { material: mat, geometry, matrixWorld } = from, { name } = mat;
    const glass = name === 'glass' || (mat.transparent && mat.opacity < 0.95);
    const lamp = name === 'popup_lens' ? HEAD : name === 'headlight' ? (pods.size ? PARK : HEAD) : name === 'taillight' ? TAIL : null;
    const geo = baked(geometry, matrixWorld);
    let lampError = 0.001;
    if (lamp) {
      geo.computeBoundingBox();
      // Thin lenses can disappear edge-on or expose the opposite light through the housing.
      const box = geo.boundingBox!;
      if (box.max.z - box.min.z < 0.02) lampError = 0.00075;
      lamps.push(box.clone().expandByScalar(0.025));
    }
    const order = glass || lamp ? 0 : name === 'paint' ? 1 : 2;
    const join = glass || lamp || name === 'paint' || name === 'trim' || name === 'accent' || name === 'carbon';
    const links = Array.from({ length: join ? geo.attributes.position.count : 0 }, (_, i) => {
      const key = point.fromBufferAttribute(geo.attributes.position, i).multiplyScalar(1000).round().toArray().join();
      let joint = joints.get(key);
      if (!joint) {
        joint = { material: name, shared: false, selected: false };
        joints.set(key, joint);
      } else if (joint.material !== name) joint.shared = true;
      return joint;
    });
    return { from, mat, geo, glass, lamp, lampError, order, links };
  });

  // Simplify lenses and windows first, then the painted panels, then the trim that closes the gaps.
  const pieces = layers.sort((a, b) => a.order - b.order).map(({ from, mat, geo, glass, lamp, lampError, links }) => {
    const { position, normal } = geo.attributes;
    const { name } = mat;
    const input = new Uint32Array(geo.index!.array);
    const xyz = position.array as Float32Array;
    const locked = new Uint8Array(position.count);
    function lockJoints() {
      let changed = false;
      for (let i = 0; i < links.length; i++) {
        if (!locked[i] && links[i].selected) {
          locked[i] = 1;
          changed = true;
        }
      }
      return changed;
    }
    const simplify = (indices: Uint32Array, error: number) => MeshoptSimplifier.simplifyWithAttributes(
      indices, xyz, 3, normal.array as Float32Array, 3, [0.006, 0.006, 0.006], locked, 0, error, ['ErrorAbsolute', 'Prune', 'Permissive'],
    )[0];
    function reduce() {
      // A grille is already a shallow, low-poly closure behind an opening.
      if (name === 'grille') return input;
      // Closed, a pop-up lamp's lid goes on where the bonnet ends. With the rim's normals spread over it, it does not.
      if (name === 'paint' && pods.has(from)) return simplify(input, 0.0005);
      // Keep individual lugs on the all-terrain tyres.
      if (name === 'tire' && !blockTread) return tread(geo);
      if (name === 'paint' || name === 'trim' || name === 'carbon') return panels(input, xyz, name, lamps, simplify);
      const error = lamp ? lampError : glass ? 0.003 : name === 'tire' ? 0.008 : name === 'rim' ? 0.009 : 0.005;
      return simplify(input, error);
    }
    if (!glass && !lamp) lockJoints();
    const first = reduce();
    if (links.length) {
      for (const i of first) if (links[i].shared) links[i].selected = true;
    }
    // Remember this selection. Retry only if a later piece kept another point along the seam.
    const revisit = glass || name === 'paint';
    if (revisit) lockJoints();
    const finish = () => revisit && lockJoints() ? reduce() : first;
    return { from, mat, geo, glass, lamp, finish };
  });
  return pieces.map(({ finish, ...piece }) => ({ ...piece, index: finish() }));
}

/** The beam aim can fall in the gap between projectors or in the open
 * centre of a curved running light. Seat each flare on the luminous
 * surface nearest its anchor, a little inside the triangle at an edge. */
function glareAt(at: THREE.Vector3, lamps: Parts['lamp']) {
  const { positions, indices, colors } = lamps;
  const tri = new THREE.Triangle(), v = new THREE.Vector3(), best = at.clone();
  let min = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    if (colors[3 * indices[i]] < 0.5) continue; // position lights under a pop-up
    tri.a.fromArray(positions, indices[i] * 3);
    tri.b.fromArray(positions, indices[i + 1] * 3);
    tri.c.fromArray(positions, indices[i + 2] * 3);
    tri.closestPointToPoint(at, v);
    const d = v.distanceToSquared(at);
    if (d < min) {
      min = d;
      best.copy(v);
      // A single triangle can span the full width of a light bar.
      best.add(tri.getMidpoint(v).sub(best).multiplyScalar(0.15).clampLength(0, 0.008));
    }
  }
  return best.toArray().map(n => +n.toFixed(4));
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
  rig.root.traverseVisible((o) => {
    const mesh = o as CarMesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) throw new Error(`${id}: unexpected multi-material mesh`);
    // (a clear cover would stand before the lamps as opaque as a window)
    if (mesh.material.alphaTest > 0 || mesh.material.name === 'lamp_cover') return;
    meshes.push(mesh);
  });
  // Pop-up lamps are modelled raised. Mark what folds with them, for the traffic that has its lamps off.
  const pods = new Set<THREE.Object3D>();
  for (const hinge of rig.popUps?.hinges ?? []) hinge.traverse((o) => pods.add(o));
  for (const { from, mat, geo, glass, lamp, index } of reduceSurfaces(meshes, pods, id === 'cybertruck')) {
    const name = mat.name;
    const fixed: TrafficPart | null = name === 'paint' ? 'paint' : lamp ? 'lamp' : glass ? 'gloss' : null;
    const albedo = fixed ? null : await read(mat.map);
    const orm = fixed ? null : await read(mat.metalnessMap);
    const { position: pos, normal, uv, color: occlusion } = geo.attributes;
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
          out.pods.push(Number(pods.has(from)));
        }
        out.indices.push(table.get(i)!);
      }
    }
  }

  const positionBits = 14;
  removeInterior(parts, positionBits);
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(id);
  doc.setLogger(new Logger(Verbosity.WARN));
  const pairs = (lamps: THREE.Vector3[]) => lamps.map((v) => v.toArray());
  const node = doc.createNode(id).setMesh(mesh);
  const feet = rig.wheels.map(({ pivot, spin }) => {
    const hub = pivot.getWorldPosition(new THREE.Vector3());
    return [hub.x, hub.z, measureBox(spin)!.half.x].map(v => +v.toFixed(4));
  });
  const glare = [...rig.anchors.headlights, ...rig.anchors.taillights].map(a => glareAt(a, parts.lamp));
  // The pods' axis (up, ahead) and the angle that closes them, as on the player's car: one for both, they are mirrored.
  const [hinge, other] = (rig.popUps?.hinges ?? []).map((h) => h.getWorldPosition(new THREE.Vector3()));
  if (hinge && Math.hypot(hinge.y - other.y, hinge.z - other.z) > 0.001) throw new Error(`${id}: the lamps' hinges differ`);
  const fold = hinge && [hinge.y, hinge.z, rig.popUps!.closed].map(v => +v.toFixed(4));
  doc.createScene(id).setExtras({
    id, source, popUps: !!rig.popUps, ...(fold && { fold }), feet, glare, headlights: pairs(rig.anchors.headlights), taillights: pairs(rig.anchors.taillights),
  }).addChild(node);
  const vec3 = (a: number[]) => doc.createAccessor().setType('VEC3').setArray(new Float32Array(a)).setBuffer(buffer);
  for (const role of TRAFFIC_PARTS) {
    const { positions, normals, colors, indices } = parts[role];
    if (!indices.length) throw new Error(`${id}: no ${role} triangles`);
    const prim = doc.createPrimitive().setMaterial(doc.createMaterial(role))
      .setAttribute('POSITION', vec3(positions)).setAttribute('NORMAL', vec3(normals)).setAttribute('COLOR_0', vec3(colors))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer));
    if (fold) prim.setAttribute('_POD', doc.createAccessor().setType('SCALAR').setArray(new Uint8Array(parts[role].pods)).setBuffer(buffer));
    mesh.addPrimitive(prim);
  }
  // One fewer colour bit offsets the added exterior detail. Keep the position grid unchanged.
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: positionBits, quantizeColor: 11 }));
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
