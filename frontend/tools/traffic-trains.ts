/**
 * The town's trains (src/game/city/traffic/trainCars.ts): the game's own train models baked down to a few thousand
 * triangles a car and one picture for all lines. From frontend, after a train was rebuilt with tools/blender-models.cjs:
 *   bun tools/traffic-trains.ts [--sheet <dir>]      (a minute and a half, a thread for each line; the sheet: the picture and its windows as PNG)
 * Writes public/models/traffic/trains.bin, trains.webp (colour; alpha: 1 solid … ½ a window with a light behind it) and
 * trains-skin.webp (roughness, metal). The file knows the stamp of the models it was made from; a vitest fails when
 * they have changed without it.
 *
 * What nobody can see from outside goes first (the models have both sides of their walls, and floors); the rest is
 * thinned out, and its colours are painted into the picture as they are seen from the side, the top, the front.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { NodeIO, type Material, type Node, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { JR } from '../src/game/city/traffic/rails';
import { BLOCK, CHARTS, FOOT, HIGH, LONG, PART, SIDE, WIDE, onChart, packTrains, type CarMesh, type Chart, type TrainCars } from '../src/game/city/traffic/trainCars';
import { hasSaloonGlass } from '../src/game/render/trainInterior';
import { TRAIN_INFO } from '../src/game/vehicle/trains';

const MODELS = path.join(import.meta.dirname, '../public/models');
const sheet = process.argv.includes('--sheet') ? process.argv[process.argv.indexOf('--sheet') + 1] : null;
/** samples a texel each way */
const FINE = 4;
/** triangles of a near car: the shell and what hangs on it, bogies and boxes, the pantograph, the skirt */
const FACES = { head: [1900, 1900, 0, 300], mid: [1200, 1700, 340, 0] };
/**
 * The company's marks on the models (a real one's: none of those in the town), in texels of a part: x, y from … to. What
 * lies left and right of them is drawn over them (what lies left only, where the windscreen ends right of the mark).
 */
const MARKS: Record<string, [Chart, number, number, number, number, 'fromLeft'?][]> = {
  e235: [['left', 32, 51, 58, 69], ['right', 966, 51, 992, 69]],
  e233: [['left', 754, 147, 776, 163], ['right', 248, 147, 270, 163], ['mid', 754, 147, 776, 163], ['front', 137, 131, 223, 145, 'fromLeft']],
  e231: [['left', 754, 147, 776, 163], ['right', 248, 147, 270, 163], ['mid', 754, 147, 776, 163], ['front', 208, 143, 232, 156]],
};
/** m ahead of the middle of a leading car where the saloon ends: the cab is dark */
const CAB: Record<string, number> = { e235: 7.16, e233: 7.16, e231: 7.94 };

const lin = Float32Array.from({ length: 256 }, (_, i) => (i <= 10.31475 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const srgb = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));

interface Image {
  w: number;
  h: number;
  px: Uint8Array;
}
interface Skin {
  name: string;
  base: number[];
  map: Image | null;
  glow: Image | null;
  rough: number;
  metal: number;
  data: Image | null;
  /** a pane: how much of what lies behind it it hides (1: not a pane) */
  cover: number;
}
/** a car: 9 numbers a triangle (m, in its own frame), 6 of the texture, its material */
interface Soup {
  p: Float64Array;
  uv: Float64Array;
  skin: Int32Array;
}
const count = (s: Soup) => s.skin.length;
const pick = (s: Soup, keep: (i: number) => boolean): Soup => {
  const list = [...s.skin.keys()].filter(keep), out: Soup = { p: new Float64Array(9 * list.length), uv: new Float64Array(6 * list.length), skin: new Int32Array(list.length) };
  list.forEach((f, i) => (out.p.set(s.p.subarray(9 * f, 9 * f + 9), 9 * i), out.uv.set(s.uv.subarray(6 * f, 6 * f + 6), 6 * i), (out.skin[i] = s.skin[f])));
  return out;
};

await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

async function load(id: string) {
  const doc = await io.read(path.join(MODELS, 'trains', `${id}.glb`)), images = new Map<Texture, Image>();
  const image = async (t: Texture | null) => {
    if (!t) return null;
    let i = images.get(t);
    if (!i) {
      const { data, info } = await sharp(Buffer.from(t.getImage()!)).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      images.set(t, (i = { w: info.width, h: info.height, px: data }));
    }
    return i;
  };
  const list = doc.getRoot().listMaterials(), skins: Skin[] = [];
  for (const m of list) skins.push({ name: m.getName(), base: m.getBaseColorFactor(), map: await image(m.getBaseColorTexture()), glow: await image(m.getEmissiveTexture()), rough: m.getRoughnessFactor(), metal: m.getMetallicFactor(), data: await image(m.getMetallicRoughnessTexture()), cover: m.getAlphaMode() === 'BLEND' ? m.getAlpha() : 1 });
  const car = (name: string): Soup => {
    const root = doc.getRoot().listNodes().find((n) => n.getName() === name)!, at = root.getWorldMatrix(), p: number[] = [], uv: number[] = [], skin: number[] = [];
    const walk = (n: Node) => {
      const m = n.getWorldMatrix();
      for (const q of n.getMesh()?.listPrimitives() ?? []) {
        const a = q.getAttribute('POSITION')!, t = q.getAttribute('TEXCOORD_0'), index = q.getIndices()!, e = [0, 0, 0], k = list.indexOf(q.getMaterial() as Material);
        for (let i = 0; i < index.getCount(); i++) {
          a.getElement(index.getScalar(i), e);
          for (let r = 0; r < 3; r++) p.push(m[r] * e[0] + m[4 + r] * e[1] + m[8 + r] * e[2] + m[12 + r] - at[12 + r]);
          if (t) uv.push(...(t.getElement(index.getScalar(i), [0, 0]) as number[]));
          else uv.push(0, 0);
          if (i % 3 === 0) skin.push(k);
        }
      }
      for (const c of n.listChildren()) walk(c);
    };
    walk(root);
    return { p: Float64Array.from(p), uv: Float64Array.from(uv), skin: Int32Array.from(skin) };
  };
  return { skins, head: car('car0'), mid: car('car1') };
}

/** what is nearest in each cell of a picture: the triangle, and where in it */
interface View {
  w: number;
  h: number;
  id: Int32Array;
  d: Float32Array;
  b: Float32Array;
}
/** `to` writes a place's column, row and nearness */
function look(p: Float64Array | Float32Array, n: number, w: number, h: number, to: (x: number, y: number, z: number, out: Float64Array) => void, skip?: (i: number) => boolean): View {
  const id = new Int32Array(w * h).fill(-1), d = new Float32Array(w * h).fill(-1e9), b = new Float32Array(2 * w * h), q = new Float64Array(3), v = new Float64Array(9);
  for (let i = 0; i < n; i++) {
    if (skip?.(i)) continue;
    for (let k = 0; k < 3; k++) to(p[9 * i + 3 * k], p[9 * i + 3 * k + 1], p[9 * i + 3 * k + 2], q), (v[3 * k] = q[0]), (v[3 * k + 1] = q[1]), (v[3 * k + 2] = q[2]);
    const area = (v[3] - v[0]) * (v[7] - v[1]) - (v[6] - v[0]) * (v[4] - v[1]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(v[0], v[3], v[6]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(v[0], v[3], v[6]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(v[1], v[4], v[7]) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(v[1], v[4], v[7]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, e1 = ((px - v[0]) * (v[7] - v[1]) - (v[6] - v[0]) * (py - v[1])) / area, e2 = ((v[3] - v[0]) * (py - v[1]) - (px - v[0]) * (v[4] - v[1])) / area;
      if (e1 < -1e-6 || e2 < -1e-6 || e1 + e2 > 1 + 1e-6) continue;
      const near = v[2] + (v[5] - v[2]) * e1 + (v[8] - v[2]) * e2, o = y * w + x;
      if (near > d[o]) (d[o] = near), (id[o] = i), (b[2 * o] = e1), (b[2 * o + 1] = e2);
    }
  }
  return { w, h, id, d, b };
}

/** the triangles somebody beside the track (or above it) can see, without those left out */
function seen(s: Soup, skip?: (i: number) => boolean): Uint8Array {
  const out = new Uint8Array(count(s)), scale = 46, w = 1000, h = 420;
  for (let turn = 0; turn < 16; turn++) for (const up of [-0.12, 0.12, 0.5, 1, 1.45]) {
    const a = ((turn + 0.31) / 16) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cu = Math.cos(up), su = Math.sin(up);
    const v = look(s.p, count(s), w, h, (x, y, z, o) => {
      const side = x * ca - z * sa, ahead = x * sa + z * ca;
      (o[0] = w / 2 + side * scale), (o[1] = h / 2 - ((y - 2) * cu - ahead * su) * scale), (o[2] = ahead * cu + (y - 2) * su);
    }, skip);
    for (const i of v.id) if (i >= 0) out[i] = 1;
  }
  return out;
}

/**
 * Lamps and displays a hair before the pane they stand behind (the town's panes are painted, one cannot see through
 * them), or before the glass they lie on: moved the way each triangle faces, ahead or to its side.
 */
function before(s: Soup, panes: Soup): Float32Array {
  const out = Float32Array.from(s.p), scale = 100;
  const [ahead, left, right] = ([[0, 2, 1], [2, 0, 1], [2, 0, -1]] as const).map(([a, d, sign]) => ({ d, sign, a, view: look(panes.p, count(panes), 2400, 420, (x, y, z, o) => {
    const q = [x, y, z];
    (o[0] = 1200 + q[a] * scale), (o[1] = y * scale), (o[2] = q[d] * sign);
  }) }));
  for (let f = 0; f < count(s); f++) {
    const e = (k: number, r: number) => s.p[9 * f + 3 * k + r] - s.p[9 * f + r], nx = e(1, 1) * e(2, 2) - e(1, 2) * e(2, 1), nz = e(1, 0) * e(2, 1) - e(1, 1) * e(2, 0);
    const { a, d, sign, view } = Math.abs(nz) >= Math.abs(nx) ? ahead : nx > 0 ? left : right;
    // (one shift for the triangle: what its corners need at the most)
    let on = 0;
    for (let k = 0; k < 3; k++) {
      const at = 9 * f + 3 * k, o = Math.floor(s.p[at + 1] * scale) * 2400 + Math.floor(1200 + s.p[at + a] * scale), gap = (view.d[o] ?? -1e9) - s.p[at + d] * sign;
      // (what stands far behind a pane is not its lamp)
      if (gap > on && gap < 0.4) on = gap;
    }
    for (let k = 0; k < 3; k++) out[9 * f + 3 * k + d] += sign * (on + 0.004);
  }
  return out;
}

/** the parts that hang together (corners within half a millimetre are one) */
function pieces(s: Soup) {
  const of = new Map<string, number>(), up: number[] = [], find = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const corner = new Int32Array(3 * count(s));
  for (let i = 0; i < corner.length; i++) {
    const key = `${Math.round(s.p[3 * i] * 2000)},${Math.round(s.p[3 * i + 1] * 2000)},${Math.round(s.p[3 * i + 2] * 2000)}`;
    let k = of.get(key);
    if (k === undefined) of.set(key, (k = up.length)), up.push(k);
    corner[i] = k;
  }
  for (let f = 0; f < count(s); f++) for (let k = 1; k < 3; k++) up[find(corner[3 * f + k])] = find(corner[3 * f]);
  return { corner, corners: up.length, root: Int32Array.from({ length: count(s) }, (_, f) => find(corner[3 * f])) };
}

/**
 * The roof's coolers closed up: a grille is hundreds of holes in a sheet, and no hole goes away by thinning out. The
 * grille is in the picture; the shape is the outline of each part.
 */
function closed(s: Soup, grille: (i: number) => boolean): Soup {
  const { root } = pieces(s), parts = new Map<number, number[]>(), plain: number[] = [], p: number[] = [], skin: number[] = [];
  for (let f = 0; f < count(s); f++) if (grille(f)) (parts.get(root[f]) ?? parts.set(root[f], []).get(root[f])!).push(f);
    else plain.push(f);
  for (const faces of parts.values()) {
    const hull = new ConvexHull().setFromPoints(faces.flatMap((f) => [0, 3, 6].map((k) => new Vector3(s.p[9 * f + k], s.p[9 * f + k + 1], s.p[9 * f + k + 2]))));
    let told = 0;
    const own: number[] = [];
    for (const face of hull.faces) {
      let e = face.edge;
      const corners: Vector3[] = [];
      do corners.push(e.head().point), (e = e.next);
      while (e !== face.edge);
      for (let k = 2; k < corners.length; k++) told++, own.push(...[corners[0], corners[k - 1], corners[k]].flatMap((c) => c.toArray()));
    }
    // (a small part with few faces stays as it is)
    if (told < faces.length) p.push(...own), skin.push(...Array(told).fill(s.skin[faces[0]]));
    else plain.push(...faces);
  }
  const rest = new Set(plain), kept = pick(s, (i) => rest.has(i));
  // (no picture of their own is asked of these: they are painted from the whole)
  return { p: Float64Array.from([...kept.p, ...p]), uv: Float64Array.from([...kept.uv, ...Array((6 * p.length) / 9).fill(0)]), skin: Int32Array.from([...kept.skin, ...skin]) };
}

/** thinned out to so many triangles (m of error at the most): corners, triangles */
function thin(s: Soup, most: number, error: number) {
  const { corner, corners } = pieces(s), p = new Float32Array(3 * corners);
  corner.forEach((k, i) => p.set(s.p.subarray(3 * i, 3 * i + 3), 3 * k));
  const whole: number[] = [];
  for (let f = 0; f < count(s); f++) if (new Set([corner[3 * f], corner[3 * f + 1], corner[3 * f + 2]]).size === 3) whole.push(corner[3 * f], corner[3 * f + 1], corner[3 * f + 2]);
  const [index, off] = MeshoptSimplifier.simplify(Uint32Array.from(whole), p, 3, 3 * most, error, ['ErrorAbsolute', 'Prune']);
  return { p, index, off };
}

/**
 * A lamp's lit face: the outline of its parts as seen from ahead (diodes, louvres and rings are pieces a finger wide, thinned out
 * they were slivers), a flat piece for each lamp. The parts of one lamp lie within a hand's breadth.
 */
function litFaces(s: Soup, p: Float32Array) {
  const { root } = pieces(s), box = new Map<number, number[]>();
  for (let f = 0; f < count(s); f++) {
    const b = box.get(root[f]) ?? [9, 9, -9, -9];
    for (let k = 0; k < 3; k++) (b[0] = Math.min(b[0], p[9 * f + 3 * k])), (b[1] = Math.min(b[1], p[9 * f + 3 * k + 1])), (b[2] = Math.max(b[2], p[9 * f + 3 * k])), (b[3] = Math.max(b[3], p[9 * f + 3 * k + 1]));
    box.set(root[f], b);
  }
  // parts whose boxes are less than 3 cm apart are one lamp
  const lamps: { b: number[]; of: Set<number> }[] = [];
  for (const [r, b] of box) {
    const near = lamps.filter((l) => l.b[0] < b[2] + 0.03 && b[0] < l.b[2] + 0.03 && l.b[1] < b[3] + 0.03 && b[1] < l.b[3] + 0.03), one = { b: [...b], of: new Set([r]) };
    for (const l of near) {
      for (const k of [0, 1]) (one.b[k] = Math.min(one.b[k], l.b[k])), (one.b[k + 2] = Math.max(one.b[k + 2], l.b[k + 2]));
      for (const q of l.of) one.of.add(q);
      lamps.splice(lamps.indexOf(l), 1);
    }
    lamps.push(one);
  }
  const out: number[] = [], index: number[] = [];
  for (const { of } of lamps) {
    const at: number[][] = [];
    for (let f = 0; f < count(s); f++) if (of.has(root[f])) for (let k = 0; k < 3; k++) at.push([...p.subarray(9 * f + 3 * k, 9 * f + 3 * k + 3)]);
    at.sort((a, b) => a[0] - b[0] || a[1] - b[1] || b[2] - a[2]);
    const cross = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (list: number[][]) => {
      const h: number[][] = [];
      for (const q of list) {
        while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop();
        h.push(q);
      }
      return h.slice(0, -1);
    };
    const ring = [...half(at), ...half([...at].reverse())];
    // (ten corners do for a round lamp: the one that takes the least away goes)
    while (ring.length > 10) {
      const lost = ring.map((q, i) => Math.abs(cross(ring[(i + ring.length - 1) % ring.length], q, ring[(i + 1) % ring.length])));
      ring.splice(lost.indexOf(Math.min(...lost)), 1);
    }
    if (ring.length < 3) continue;
    // on a plane through its parts, no part ahead of it
    const n = at.length, mean = [0, 1, 2].map((k) => at.reduce((a, q) => a + q[k], 0) / n), m = [0, 0, 0, 0, 0];
    for (const q of at) {
      const [x, y, z] = q.map((v, k) => v - mean[k]);
      (m[0] += x * x), (m[1] += x * y), (m[2] += y * y), (m[3] += x * z), (m[4] += y * z);
    }
    const det = m[0] * m[2] - m[1] * m[1], lean = det > 1e-12 ? [(m[3] * m[2] - m[4] * m[1]) / det, (m[4] * m[0] - m[3] * m[1]) / det] : [0, 0];
    const plane = (q: number[]) => mean[2] + lean[0] * (q[0] - mean[0]) + lean[1] * (q[1] - mean[1]), ahead = Math.max(...at.map((q) => q[2] - plane(q))), first = out.length / 3;
    for (const q of ring) out.push(q[0], q[1], plane(q) + ahead);
    for (let i = 2; i < ring.length; i++) index.push(first, first + i - 1, first + i);
  }
  return { p: Float32Array.from(out), index };
}

interface Out {
  p: number[];
  n: number[];
  uv: number[];
  index: number[];
}
/** Triangles with their normals (smooth up to 40°) and their places in the picture. */
function add(out: Out, p: Float32Array, index: ArrayLike<number>, part: number, chart: (n: number[], c: number[]) => Chart, uvOf?: (f: number, k: number) => [number, number]) {
  const faces = index.length / 3, normal = new Float32Array(3 * faces), at = new Map<number, number[]>();
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * index[3 * f + k]), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    normal.set([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], 3 * f);
    for (let k = 0; k < 3; k++) (at.get(index[3 * f + k]) ?? at.set(index[3 * f + k], []).get(index[3 * f + k])!).push(f);
  }
  const len = (f: number) => Math.hypot(normal[3 * f], normal[3 * f + 1], normal[3 * f + 2]) || 1e-12, seen = new Map<string, number>();
  for (let f = 0; f < faces; f++) {
    const l = len(f), nf = [0, 1, 2].map((k) => normal[3 * f + k] / l), c = [0, 1, 2].map((r) => (p[3 * index[3 * f] + r] + p[3 * index[3 * f + 1] + r] + p[3 * index[3 * f + 2] + r]) / 3), where = chart(nf, c);
    for (let k = 0; k < 3; k++) {
      const v = index[3 * f + k], sum = [0, 0, 0];
      for (const g of at.get(v)!) {
        const m = len(g);
        if ((normal[3 * g] * nf[0] + normal[3 * g + 1] * nf[1] + normal[3 * g + 2] * nf[2]) / m > 0.766) for (let r = 0; r < 3; r++) sum[r] += normal[3 * g + r];
      }
      const m = Math.hypot(...sum) || 1, n = sum.map((q) => Math.round((q / m) * 127)), uv = uvOf ? uvOf(f, k) : onChart(where, p[3 * v], p[3 * v + 1], p[3 * v + 2]);
      const e = [Math.round(p[3 * v] * 1000), Math.round(p[3 * v + 1] * 1000), Math.round(p[3 * v + 2] * 1000)], t = uv.map((q) => Math.round(Math.min(1, Math.max(0, q)) * 65535)), key = `${e},${n},${t},${part}`;
      let i = seen.get(key);
      if (i === undefined) seen.set(key, (i = out.p.length / 3)), out.p.push(...e), out.n.push(...n, part), out.uv.push(...t);
      out.index.push(i);
    }
  }
}
const finish = (name: string, o: Out): CarMesh => {
  if (o.p.length / 3 > 65535) throw new Error(`${name}: too many corners`);
  return { name, position: Int16Array.from(o.p), normal: Int8Array.from(o.n), uv: Uint16Array.from(o.uv), index: Uint16Array.from(o.index) };
};

/** colour, roughness and metal of a material at a place of its texture */
function skinAt(m: Skin, u: number, v: number, out: Float64Array) {
  const read = (i: Image, table: Float32Array | null, to: number, n: number, first: number, by: (k: number) => number) => {
    const x = u * i.w - 0.5, y = v * i.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), s = x - x0, t = y - y0, at = (a: number, b: number) => 3 * ((((b % i.h) + i.h) % i.h) * i.w + (((a % i.w) + i.w) % i.w));
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1), f = (k: number) => (table ? table[i.px[k]] : i.px[k] / 255);
    for (let k = 0; k < n; k++) out[to + k] = ((f(a + first + k) * (1 - s) + f(b + first + k) * s) * (1 - t) + (f(c + first + k) * (1 - s) + f(d + first + k) * s) * t) * by(k);
  };
  if (m.map) read(m.map, lin, 0, 3, 0, (k) => m.base[k]);
  else (out[0] = m.base[0]), (out[1] = m.base[1]), (out[2] = m.base[2]);
  if (m.data) read(m.data, null, 3, 2, 1, (k) => (k ? m.metal : m.rough));
  else (out[3] = m.rough), (out[4] = m.metal);
}

/** the whole picture, linear: colour, window, roughness, metal */
const size = BLOCK * SIDE, PLANES = 6, atlas = new Float32Array(size * size * PLANES);

/** a car's parts seen from one side, painted into their place */
function paint(square: number, chart: Chart, s: Soup, skins: Skin[], hide: (i: number) => boolean, model: string, cab: number) {
  const [x0, y0, w, h] = CHARTS[chart], W = w * FINE, H = h * FINE, roof = chart === 'roof' || chart === 'midRoof';
  const sx = W / (roof || h === 256 && w === 1024 ? LONG : WIDE), sy = H / (roof ? WIDE : HIGH), out = new Float64Array(5), glass = new Float64Array(5);
  const flat = (x: number, y: number, z: number, o: Float64Array) => {
    if (roof) (o[0] = W / 2 - z * sx), (o[1] = H / 2 - x * sy), (o[2] = y);
    else {
      o[1] = H - (y - FOOT) * sy;
      if (chart === 'front') (o[0] = W / 2 + x * sx), (o[2] = z);
      else if (chart === 'end') (o[0] = W / 2 - x * sx), (o[2] = -z);
      else if (chart === 'right') (o[0] = W / 2 + z * sx), (o[2] = -x);
      else (o[0] = W / 2 - z * sx), (o[2] = x);
    }
  };
  // what lies behind the panes, and the panes: a cab is seen through its windscreen, dark as it is in there
  const pane = (i: number) => skins[s.skin[i]].cover < 1, v = look(s.p, count(s), W, H, flat, (i) => hide(i) || pane(i)), front = look(s.p, count(s), W, H, flat, (i) => !pane(i));
  // how far a place lies back from what is round it (within a hand's breadth or two): it is darker there
  const R = Math.round(0.3 * Math.min(sx, sy)), sum = new Float64Array((W + 1) * (H + 1)), floor = roof ? 3 : chart === 'front' || chart === 'end' ? 9 : 0.4;
  for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) (row += Math.max(floor, v.d[y * W + x])), (sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row);
  const info = TRAIN_INFO[model as keyof typeof TRAIN_INFO].lamps!, [from, to] = info.windows!, dark = info.windowLum ?? 0.1;
  const px = new Float32Array(w * h * PLANES), hit = new Float32Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * W + x, i = v.id[o], over = front.id[o] >= 0 && front.d[o] > v.d[o] ? skins[s.skin[front.id[o]]] : null;
    if (i < 0) continue;
    const e1 = v.b[2 * o], e2 = v.b[2 * o + 1], e0 = 1 - e1 - e2, q = 6 * i, m = skins[s.skin[i]], t = (y >> 2) * w + (x >> 2), P = (k: number) => s.p[9 * i + k] * e0 + s.p[9 * i + 3 + k] * e1 + s.p[9 * i + 6 + k] * e2;
    skinAt(m, s.uv[q] * e0 + s.uv[q + 2] * e1 + s.uv[q + 4] * e2, s.uv[q + 1] * e0 + s.uv[q + 3] * e1 + s.uv[q + 5] * e2, out);
    const xa = Math.max(0, x - R), xb = Math.min(W, x + R), ya = Math.max(0, y - R), yb = Math.min(H, y + R);
    const mean = (sum[yb * (W + 1) + xb] - sum[ya * (W + 1) + xb] - sum[yb * (W + 1) + xa] + sum[ya * (W + 1) + xa]) / ((xb - xa) * (yb - ya)), shade = 1 - Math.min(0.8, Math.max(0, mean - v.d[o] - 0.015) * 1.8);
    const lum = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2], up = P(1);
    const window = !roof && w === 1024 && hasSaloonGlass(m.name) && lum < dark * 0.65 && up > from - 0.02 && up < to + 0.02 && P(2) < cab ? 1 : 0;
    if (over) skinAt(over, 0, 0, glass), (out[3] = glass[3]), (out[4] = glass[4]);
    for (let k = 0; k < 3; k++) px[t * PLANES + k] += over ? glass[k] * over.cover + out[k] * shade * (1 - over.cover) : out[k] * shade;
    (px[t * PLANES + 3] += window), (px[t * PLANES + 4] += out[3]), (px[t * PLANES + 5] += out[4]), hit[t]++;
  }
  for (let t = 0; t < w * h; t++) if (hit[t]) for (let k = 0; k < PLANES; k++) px[t * PLANES + k] /= hit[t];
  // (the doors' rubber is as dark as a window, but a finger wide)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; ) {
    let to = x;
    while (to < w && px[(y * w + to) * PLANES + 3] > 0.02) to++;
    if (to - x < 5) for (let q = x; q < to; q++) px[(y * w + q) * PLANES + 3] = 0;
    x = to + 1;
  }
  for (const [c, l, top, r, low, only] of MARKS[model] ?? []) if (c === chart) for (let y = top; y <= low; y++) for (let x = l; x <= r; x++) for (let k = 0; k < PLANES; k++) {
    const f = only ? 0 : (x - l + 1) / (r - l + 2);
    px[(y * w + x) * PLANES + k] = px[(y * w + l - 1) * PLANES + k] * (1 - f) + px[(y * w + r + 1) * PLANES + k] * f;
  }
  // beyond the edges a little further on, and dark where there is nothing
  let edge = hit.map((n) => (n ? 1 : 0));
  for (let pass = 0; pass < 10; pass++) {
    const next = edge.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (edge[y * w + x]) continue;
      let n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy;
        if (a < 0 || b < 0 || a >= w || b >= h || !edge[b * w + a]) continue;
        n++;
        for (let k = 0; k < PLANES; k++) if (k !== 3) px[(y * w + x) * PLANES + k] += px[(b * w + a) * PLANES + k];
      }
      if (n) for (let k = 0; k < PLANES; k++) px[(y * w + x) * PLANES + k] /= n;
      if (n) next[y * w + x] = 1;
    }
    edge = next;
  }
  const [bx, by] = [(square % SIDE) * BLOCK + x0, Math.floor(square / SIDE) * BLOCK + y0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = y * w + x;
    if (!edge[t]) px.set([0.012, 0.012, 0.013, 0, 0.85, 0], t * PLANES);
    atlas.set(px.subarray(t * PLANES, t * PLANES + PLANES), ((by + y) * size + bx + x) * PLANES);
  }
}

/** the displays: the model's own picture of them */
async function displays(square: number, glow: Image) {
  const [x0, y0, w, h] = CHARTS.led, px = await sharp(glow.px, { raw: { width: glow.w, height: glow.h, channels: 3 } }).resize(w, h, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((Math.floor(square / SIDE) * BLOCK + y0 + y) * size + (square % SIDE) * BLOCK + x0 + x) * PLANES, i = 3 * (y * w + x);
    atlas.set([lin[px[i]], lin[px[i + 1]], lin[px[i + 2]], 0, 0.3, 0], o);
  }
}

const ids = [...new Set(JR.map((l) => l.model))], stamp = createHash('sha256');
const out: TrainCars = { stamp: '', liveries: [], lamps: {}, meshes: [] };
const LAMP = { head: /(?:_lamp|_head)$/, tail: /_tail$/, led: /_led$/ };

/** what a thread hands back of its line: the meshes (of the first line with that model, or of a car that is not as there), its lamps, its square of the picture */
interface Baked {
  meshes: CarMesh[];
  lamps: TrainCars['lamps'];
  told: string[];
  square: Float32Array<ArrayBuffer>;
}
async function bake(square: number, id: string): Promise<Baked> {
  const model = id.split('-')[0], { skins, head, mid } = await load(id), first = ids.find((i) => i.split('-')[0] === model)!, cab = CAB[model];
  // the lines of a model share its meshes, where their displays hang at the same places
  const boards = (list: Skin[], s: Soup) => [...pick(s, (i) => LAMP.led.test(list[s.skin[i]].name)).p].map((v) => Math.round(v * 100)).join(), other = first === id ? null : await load(first);
  const out: Pick<Baked, 'meshes' | 'lamps' | 'told'> = { meshes: [], lamps: {}, told: [] };
  await displays(square, skins.find((s) => LAMP.led.test(s.name))!.glow!);
  for (const kind of ['head', 'mid'] as const) {
    const whole = kind === 'head' ? head : mid, pane = (s: Soup) => (i: number) => skins[s.skin[i]].cover < 1;
    // (what is seen through a pane only is painted onto it: the mesh has the pane)
    const visible = seen(whole), through = kind === 'head' ? seen(whole, (i) => pane(whole)(i) || whole.p[9 * i + 2] < 5) : visible, all = pick(whole, (i) => (visible[i] || through[i]) === 1), name = (i: number) => skins[all.skin[i]].name;
    const inside = Uint8Array.from([...visible.keys()].filter((i) => (visible[i] || through[i]) === 1), (i) => 1 - visible[i]);
    // the pantograph: whatever hangs together with something higher than the coolers
    const { root } = pieces(all), high = new Map<number, number>();
    for (let f = 0; f < count(all); f++) high.set(root[f], Math.max(high.get(root[f]) ?? 0, all.p[9 * f + 1], all.p[9 * f + 4], all.p[9 * f + 7]));
    const low = new Map<number, number>();
    for (let f = 0; f < count(all); f++) low.set(root[f], Math.min(low.get(root[f]) ?? 9, all.p[9 * f + 1], all.p[9 * f + 4], all.p[9 * f + 7]));
    const panto = (i: number) => high.get(root[i])! > 4.12 && low.get(root[i])! > 3.4, lamp = (i: number) => LAMP.head.test(name(i)) || LAMP.tail.test(name(i)) || LAMP.led.test(name(i));
    const skip = (i: number) => panto(i) || LAMP.led.test(name(i));
    if (kind === 'head') for (const c of ['left', 'right', 'front', 'roof'] as const) paint(square, c, all, skins, skip, model, cab);
    else for (const c of ['mid', 'midRoof', 'end'] as const) paint(square, c, all, skins, skip, model, 99);
    if (other && boards(skins, whole) === boards(other.skins, other[kind])) continue;
    const shape = other ? id : model;

    // ---- the near mesh
    const o: Out = { p: [], n: [], uv: [], index: [] }, [shell, gear, arms, apron] = FACES[kind], nose = kind === 'head' ? 9.1 : 99;
    const chart = (n: number[], c: number[]): Chart => {
      if (n[2] > 0.5 && c[2] > nose) return 'front';
      if (Math.abs(n[2]) > 0.75 && Math.abs(c[2]) > 9.4 && c[1] > 0.95) return 'end';
      if (n[1] > 0.62 && c[1] > 3.2) return kind === 'head' ? 'roof' : 'midRoof';
      return kind === 'mid' ? 'mid' : c[0] > 0 ? 'left' : 'right';
    };
    const is = /side|bay|roof|face|_end$|stain|steel|jamb|sill|rib/, a = pick(all, (i) => !inside[i] && !lamp(i) && !panto(i) && is.test(name(i))), b = pick(all, (i) => !inside[i] && !lamp(i) && !panto(i) && !is.test(name(i))), c = pick(all, (i) => !inside[i] && panto(i));
    // (the skirt is a large plain plate everybody sees: thinned out with the boxes behind it, it lost its shape on one side)
    const skirt = (i: number) => /skirt/.test(skins[b.skin[i]].name), D = thin(pick(b, skirt), apron, 0.012), boxes = pick(b, (i) => !skirt(i));
    const A = thin(a, shell, 0.03), B = thin(closed(boxes, (i) => /^er_(ac|light)$/.test(skins[boxes.skin[i]].name)), gear, 0.07);
    add(o, A.p, A.index, PART.body, chart), add(o, B.p, B.index, PART.body, chart), add(o, D.p, D.index, PART.body, chart);
    let told = `${id} ${kind}: ${count(whole)} triangles, ${count(all)} seen; shell ${count(a)} -> ${A.index.length / 3} (${(A.off * 1000).toFixed(0)} mm), gear ${count(boxes)} -> ${B.index.length / 3} (${(B.off * 1000).toFixed(0)} mm), skirt ${count(b) - count(boxes)} -> ${D.index.length / 3} (${(D.off * 1000).toFixed(0)} mm)`;
    if (count(c)) {
      const C = thin(c, arms, 0.03);
      add(o, C.p, C.index, PART.pantograph, () => 'midRoof');
      told += `, pantograph ${count(c)} -> ${C.index.length / 3}`;
    }
    for (const [part, re] of [[PART.head, LAMP.head], [PART.tail, LAMP.tail], [PART.led, LAMP.led]] as const) {
      const s = pick(all, (i) => re.test(name(i)));
      if (!count(s)) continue;
      const p = before(s, pick(all, pane(all)));
      if (part === PART.led) {
        const [x0, y0, w, h] = CHARTS.led;
        add(o, p, [...Array(3 * count(s)).keys()], part, chart, (f, k) => [(x0 + 0.5 + s.uv[6 * f + 2 * k] * (w - 1)) / BLOCK, (y0 + 0.5 + s.uv[6 * f + 2 * k + 1] * (h - 1)) / BLOCK]);
        continue;
      }
      // (a lamp's reflector and bulbs are in the picture)
      const lit = litFaces(s, p);
      add(o, lit.p, lit.index, part, chart);
      told += `, ${part === PART.head ? 'head' : 'tail'} lamps ${count(s)} -> ${lit.index.length / 3}`;
      if (kind === 'mid') continue;
      const box = [9, 9, 9, -9, -9, -9];
      for (let i = 0; i < p.length; i += 3) if (p[i] > 0) for (let k = 0; k < 3; k++) (box[k] = Math.min(box[k], p[i + k])), (box[3 + k] = Math.max(box[3 + k], p[i + k]));
      const l = (out.lamps[shape] ??= { head: [], tail: [] }), of = part === PART.head ? l.head : l.tail;
      of.push(...[(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, box[5], Math.max(box[3] - box[0], box[4] - box[1]) / 2].map((v) => Math.round(v * 1000) / 1000));
    }
    out.meshes.push(finish(`${shape}-${kind}-near`, o));
    out.told.push(`${told} = ${o.index.length / 3} triangles, ${o.p.length / 3} corners`);
  }
  const own = new Float32Array(BLOCK * BLOCK * PLANES), [bx, by] = [(square % SIDE) * BLOCK, Math.floor(square / SIDE) * BLOCK];
  for (let y = 0; y < BLOCK; y++) own.set(atlas.subarray(((by + y) * size + bx) * PLANES, ((by + y) * size + bx + BLOCK) * PLANES), y * BLOCK * PLANES);
  return { ...out, square: own };
}
if (!isMainThread) {
  const { square, id } = workerData as { square: number; id: string }, done = await bake(square, id);
  parentPort!.postMessage(done, [done.square.buffer]);
  process.exit();
}
const baked = await Promise.all(ids.map((id, square) => new Promise<Baked>((done, fail) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { square, id } });
  w.once('message', done), w.once('error', fail), w.once('exit', () => fail(new Error(`${id}: the thread ended without its car`)));
})));
for (const [square, id] of ids.entries()) {
  stamp.update(fs.readFileSync(path.join(MODELS, 'trains', `${id}.glb`)));
  const { meshes, lamps, told, square: own } = baked[square], [bx, by] = [(square % SIDE) * BLOCK, Math.floor(square / SIDE) * BLOCK];
  out.liveries.push({ id, model: meshes.some((m) => m.name === `${id}-head-near`) ? id : id.split('-')[0] });
  out.meshes.push(...meshes), Object.assign(out.lamps, lamps);
  for (const line of told) console.log(line);
  for (let y = 0; y < BLOCK; y++) atlas.set(own.subarray(y * BLOCK * PLANES, (y + 1) * BLOCK * PLANES), ((by + y) * size + bx) * PLANES);
}

/**
 * A car in the distance: the body's outline (half of it: how far out, how high) from end to end, its boxes and wheels one
 * box, the cooler another. The trains differ there by a hand's breadth, their pictures do the rest.
 */
const OUTLINE = [[1.4, 1], [1.475, 1.2], [1.475, 3.2], [1.3, 3.52], [0.7, 3.63]];
for (const kind of ['head', 'mid'] as const) {
  const o: Out = { p: [], n: [], uv: [], index: [] }, p: number[] = [], index: number[] = [], ring = [...OUTLINE, ...OUTLINE.map(([x, y]) => [-x, y]).reverse()], n = ring.length;
  // (a cab leans back)
  const nose = (y: number) => (kind === 'mid' ? 9.75 : 9.8 - Math.max(0, y - 1.9) * 0.27);
  const corner = (x: number, y: number, z: number) => p.push(x, y, z) / 3 - 1, box = (w: number, y0: number, y1: number, z0: number, z1: number) => {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => corner(k & 1 ? w : -w, k & 2 ? y1 : y0, k & 4 ? z1 : z0));
    for (const [a, b, d, e] of [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [4, 5, 7, 6], [0, 2, 3, 1]]) index.push(c[a], c[b], c[d], c[a], c[d], c[e]);
  };
  const ends = [0, 1].map((e) => ring.map(([x, y]) => corner(x, y, e ? nose(y) : -9.75)));
  for (let i = 0; i < n - 1; i++) index.push(ends[0][i], ends[0][i + 1], ends[1][i + 1], ends[0][i], ends[1][i + 1], ends[1][i]);
  for (const [e, c] of ends.entries()) for (let i = 0; i < n / 2 - 1; i++) {
    const quad = e ? [c[i], c[i + 1], c[n - 2 - i], c[n - 1 - i]] : [c[i], c[n - 1 - i], c[n - 2 - i], c[i + 1]];
    index.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
  }
  box(1.2, 0.2, 1.02, -9.2, 9.2), box(1.05, 3.55, 4, -2.4, 1.7);
  add(o, Float32Array.from(p), index, PART.body, (q, c) => (Math.abs(q[2]) > 0.75 && c[1] > 0.9 && Math.abs(c[2]) > 9 ? (q[2] > 0 && kind === 'head' ? 'front' : 'end') : q[1] > 0.62 ? (kind === 'head' ? 'roof' : 'midRoof') : kind === 'mid' ? 'mid' : c[0] > 0 ? 'left' : 'right'));
  out.meshes.push(finish(`${kind}-far`, o));
  console.log(`${kind} far: ${o.index.length / 3} triangles`);
}

out.stamp = stamp.digest('hex').slice(0, 12);
const colour = Buffer.alloc(size * size * 4), skin = Buffer.alloc((size * size * 3) / 4);
for (let i = 0; i < size * size; i++) (colour[4 * i] = srgb(atlas[i * PLANES])), (colour[4 * i + 1] = srgb(atlas[i * PLANES + 1])), (colour[4 * i + 2] = srgb(atlas[i * PLANES + 2])), (colour[4 * i + 3] = Math.round(255 * (1 - 0.5 * atlas[i * PLANES + 3])));
for (let y = 0; y < size / 2; y++) for (let x = 0; x < size / 2; x++) for (let k = 0; k < 2; k++) {
  let s = 0;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += atlas[((2 * y + dy) * size + 2 * x + dx) * PLANES + 4 + k];
  skin[3 * ((y * size) / 2 + x) + k] = Math.round((255 * s) / 4);
}
const DIR = path.join(MODELS, 'traffic');
fs.writeFileSync(path.join(DIR, 'trains.bin'), gzipSync(packTrains(out), { level: 9 }));
await sharp(colour, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 84, alphaQuality: 90, effort: 5 }).toFile(path.join(DIR, 'trains.webp'));
await sharp(skin, { raw: { width: size / 2, height: size / 2, channels: 3 } }).webp({ quality: 80, effort: 5 }).toFile(path.join(DIR, 'trains-skin.webp'));
for (const f of ['trains.bin', 'trains.webp', 'trains-skin.webp']) console.log(f, (fs.statSync(path.join(DIR, f)).size / 1024).toFixed(0), 'kB');
if (sheet) {
  await sharp(colour, { raw: { width: size, height: size, channels: 4 } }).removeAlpha().png().toFile(path.join(sheet, 'atlas.png'));
  await sharp(colour, { raw: { width: size, height: size, channels: 4 } }).extractChannel(3).png().toFile(path.join(sheet, 'windows.png'));
}
