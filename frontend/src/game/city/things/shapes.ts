// The things' shapes as the graphics card reads them. All parts of all things lie in one table of corners, in pieces of
// 32 triangles; a thing drawn at some level of detail is a list of pieces. So one draw call holds them all, whatever
// stands about (`ThingsView.ts`). Out of `public/models/things/`: `things.glb` (`tools/blender/things/`), `things.webp` and
// `things-n.webp` (`tools/city/things-atlas.cjs`).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { asset } from '../../../files';
import { KINDS } from './kinds';
import { LOOKS_OF, PARTS } from './looks';

/** triangles in a piece; pieces side by side in the table; levels of detail; pieces there can be */
export const PIECE = 32, ACROSS = 10, LEVELS = 3, MOST_PIECES = 8192;
/** what a triangle is told apart by (`thing_kit.py`): the bits of its flags */
export const FLAG = { tint: 0, cut: 1, shift: 2, lit: 3, cloth: 4, leaf: 5, retro: 6, bolt: 7 } as const;
/** texels a corner, numbers a texel */
const TEXELS = 2, WIDTH = 3 * PIECE * TEXELS * ACROSS;

/** which pieces a thing is made of at a level: what is solid or cut out, and what is thinner than a pixel and blended */
export interface Pieces {
  solid: Uint16Array;
  thin: Uint16Array;
}
export interface Shapes {
  /** RGBA32F, `WIDTH` across: place, normal (two 12-bit numbers); place in the picture, how open, flags + how loose */
  table: Float32Array;
  width: number;
  height: number;
  pieces: number;
  /** triangles of each part by level, solid + thin (for tests and a look at the costs) */
  size: Record<string, number[]>;
  /** by kind, look, level */
  of: readonly (readonly (readonly Pieces[])[])[];
}
/** a part at a level: 3 corners a triangle, each x, y, z, nx, ny, nz, u, v, open, flags, loose */
export interface PartMesh {
  name: string;
  corners: Float32Array;
}
export const CORNER = 11;

const { abs, max, round } = Math;
/** a direction as one number: two of 12 bits (octahedral) */
export function packNormal(x: number, y: number, z: number) {
  const l = 1 / (abs(x) + abs(y) + abs(z) || 1);
  let a = x * l, b = y * l;
  if (z < 0) [a, b] = [(1 - abs(b)) * (a < 0 ? -1 : 1), (1 - abs(a)) * (b < 0 ? -1 : 1)];
  return round((a * 0.5 + 0.5) * 4095) * 4096 + round((b * 0.5 + 0.5) * 4095);
}

/** `<part>-<level>` and `<part>-<level>-thin` → the table, and what each look is made of */
export function pack(meshes: readonly PartMesh[]): Shapes {
  const by = new Map(meshes.map((m) => [m.name, m])), size: Shapes['size'] = {}, at = new Map<string, [number, number]>();
  let pieces = 0;
  for (const p of PARTS) for (let L = 0; L < LEVELS; L++) for (const name of [`${p}-${L}`, `${p}-${L}-thin`]) {
    const n = (by.get(name)?.corners.length ?? 0) / CORNER / 3, k = Math.ceil(n / PIECE);
    at.set(name, [pieces, k]), (pieces += k);
    (size[p] ??= [0, 0, 0])[L] += n;
  }
  if (pieces > MOST_PIECES) throw new Error(`things: ${pieces} pieces`);
  const height = max(1, Math.ceil(pieces / ACROSS)), table = new Float32Array(WIDTH * height * 4);
  for (const [name, [first, k]] of at) {
    const c = by.get(name)?.corners;
    if (!c) continue;
    for (let i = 0, n = k * PIECE * 3; i < n; i++) {
      // (a piece that is not full ends in triangles without a size)
      const from = CORNER * Math.min(i, c.length / CORNER - 1), piece = first + Math.floor(i / (3 * PIECE)), to = 4 * (Math.floor(piece / ACROSS) * WIDTH + (piece % ACROSS) * 3 * PIECE * TEXELS + (i % (3 * PIECE)) * TEXELS);
      (table[to] = c[from]), (table[to + 1] = c[from + 1]), (table[to + 2] = c[from + 2]), (table[to + 3] = packNormal(c[from + 3], c[from + 4], c[from + 5]));
      (table[to + 4] = c[from + 6]), (table[to + 5] = c[from + 7]), (table[to + 6] = c[from + 8]), (table[to + 7] = round(c[from + 9]) + Math.min(0.99, max(0, c[from + 10])));
    }
  }
  const list = (parts: readonly string[], L: number, end: string) => Uint16Array.from(parts.flatMap((p) => {
    const [first, k] = at.get(`${p}-${L}${end}`)!;
    return Array.from({ length: k }, (_, i) => first + i);
  }));
  return { table, width: WIDTH, height, pieces, size, of: LOOKS_OF.map((looks) => looks.map(({ parts }) => Array.from({ length: LEVELS }, (_, L) => ({ solid: list(parts, L, ''), thin: list(parts, L, '-thin') })))) };
}

/** the model file's meshes as plain corners */
export function readParts(scene: THREE.Object3D): PartMesh[] {
  const out: PartMesh[] = [], p = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry>;
    if (!mesh.isMesh) return;
    const { index, attributes: a } = mesh.geometry, count = index ? index.count : a.position.count, corners = new Float32Array(count * CORNER), name = /^[a-z]+\d?-\d(-thin)?$/.test(mesh.name) ? mesh.name : (mesh.parent?.name ?? '');
    turn.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < count; i++) {
      const v = index ? index.getX(i) : i;
      p.fromBufferAttribute(a.position as THREE.BufferAttribute, v).applyMatrix4(mesh.matrixWorld), n.fromBufferAttribute(a.normal as THREE.BufferAttribute, v).applyMatrix3(turn).normalize();
      corners.set([p.x, p.y, p.z, n.x, n.y, n.z, a.uv.getX(v), a.uv.getY(v), a.color.getX(v), a.color.getY(v) * 255, a.color.getZ(v)], CORNER * i);
    }
    out.push({ name, corners });
  });
  return out;
}

export interface ThingFiles {
  shapes: Shapes;
  /** colour; what is there, or how much of the thing's own colour it takes on */
  colour: ImageBitmap;
  /** normal, roughness, metal (0.5 … 1) */
  surface: ImageBitmap;
}
const HOME = '/models/things/';
let files: Promise<ThingFiles | null> | null = null;
/** Once for the page's life; null when something did not arrive: the streets stay bare then. */
export function loadThings(): Promise<ThingFiles | null> {
  const picture = async (name: string) => {
    const res = await fetch(asset(HOME + name));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`${HOME}${name}: ${res.status}`);
    return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };
  return (files ??= Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset(`${HOME}things.glb`)).then((g) => pack(readParts(g.scene))), picture('things.webp'), picture('things-n.webp'),
  ]).then(([shapes, colour, surface]) => ({ shapes, colour, surface })).catch((err) => {
    console.warn('the things in the streets are not there', err);
    files = null;
    return null;
  }));
}

/** m: how far a thing's outline reaches from its middle (for what is in the picture) */
export const REACH = KINDS.map((k) => Math.hypot(k.size[0], k.size[1], k.size[2]) / 2 + 0.1);
