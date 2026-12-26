/**
 * The town's traffic in the distance (src/game/city/traffic/wrap.ts): every model in public/models/traffic that drives in
 * Shinjuku, wrapped in the same box of squares, with a picture of what lies on it.
 *   npx tsx tools/traffic-wrap.ts [wrap|town]     (after tools/traffic-models.ts or a change of one of the town's own vehicles)
 * Writes public/models/traffic/wrap.bin and wrap.webp for the game's cars, town.bin and town.webp for the town's own
 * vehicles (switch `cityfleet`; most of them out of fleet.bin, which tools/traffic-fleet.ts writes). The file knows the stamp of the models it was made from; a vitest fails when they have
 * changed without it.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CARS, TOWN, type Kind } from '../src/game/city/traffic/fleet';
import { PLACE, STRIDE, readFleet, type Fleet, type Look } from '../src/game/city/traffic/fleetFile';
import { COLUMNS, CORNERS, FACES, PX, PY, corner, onBox, packWrap, size, texel } from '../src/game/city/traffic/wrap';
import { baked } from '../src/game/render/mergeParts';
import { kindStamp } from './traffic-fleet-stamp';

const DIR = path.join(import.meta.dirname, '../public/models/traffic');
/** rays a texel each way */
const FINE = 3;
/** the dark under a vehicle: as dark as the road is there, not black; m it draws in on its way down to the ground (straight down it stood round the car like a box, seen from above) */
const DARK: [number, number, number] = [0.014, 0.014, 0.016], DRAWN_IN = 0.26;
type V3 = [number, number, number];

interface Model {
  p: Float32Array;
  n: Float32Array;
  c: Float32Array;
  /** 0 paint, 1 gloss, 2 matte, 3 lamp */
  part: Uint8Array;
  /** one of the town's own: places in its texture, and that (r, g, b, a; linear) */
  uv: Float32Array | null;
  skin: { w: number; h: number; px: Uint8Array } | null;
  /** how many of a kind can be told apart from afar; and how far the next one's pictures lie from each triangle's (u, v; 0: the same on all) */
  looks: number;
  step: Float32Array;
  /** one out of the one file of all: what each triangle is made of */
  made?: Look[];
  /** what it was read from, for the stamp */
  from: Uint8Array;
}
/** a burning lens as it is drawn from afar (÷ `TRAFFIC_LAMP_GAIN`; as tools/traffic-models.ts bakes the cars') */
const HEAD = [1, 0.92, 0.8], TAIL = [0.75, 0.0375, 0.0225];
const linear = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
// (the pictures stay as they are packed: `sharp` reads them)
Object.assign(globalThis, { self: globalThis, createImageBitmap: async (blob: Blob) => blob });

async function read(file: string): Promise<Model> {
  const from = fs.readFileSync(file);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(from).buffer, '');
  scene.updateMatrixWorld(true);
  const p: number[] = [], n: number[] = [], c: number[] = [], part: number[] = [], uv: number[] = [], step: number[] = [];
  const map = ((scene.getObjectByProperty('isMesh', true) as THREE.Mesh).material as THREE.MeshStandardMaterial).map, variants = (scene.userData.variants as number[][] | undefined) ?? [], own = variants.filter((v) => v[7] === 2);
  // Pop-up lamps are modelled raised. From afar they are down: whoever drives with them shows a glare there, not a box.
  const [y0, z0, closed] = (scene.userData.fold as number[] | undefined) ?? [0, 0, 0], cos = Math.cos(closed), sin = Math.sin(closed);
  scene.traverse((o) => {
    const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!m.isMesh) return;
    const g = baked(m.geometry, m.matrixWorld), k = ['paint', 'gloss', 'matte', 'lamp'].indexOf(m.material.name), pod = g.attributes._pod;
    const fold = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, y1: number, z1: number) => {
      const y = a.getY(i) - y1, z = a.getZ(i) - z1;
      a.setY(i, y1 + y * cos - z * sin), a.setZ(i, z1 + y * sin + z * cos);
    };
    if (pod) for (let i = 0; i < pod.count; i++) if (pod.getX(i)) fold(g.attributes.position, i, y0, z0), fold(g.attributes.normal, i, 0, 0);
    const ix = g.index!.array, at = g.attributes.uv, on = (i: number, [u0, v0, u1, v1]: number[]) => at.getX(i) > u0 - 1e-3 && at.getX(i) < u1 + 1e-3 && at.getY(i) > v0 - 1e-3 && at.getY(i) < v1 + 1e-3, off = (i: number) => own.some((v) => on(i, v));
    // (a taxi's lamp on the roof is drawn as it is, from afar too: `TrafficView.roofs`)
    const kept = own.length ? Array.from(ix).filter((_, i) => ![0, 1, 2].every((q) => off(ix[i - (i % 3) + q]))) : ix;
    for (const i of kept) {
      if (at) uv.push(at.getX(i), at.getY(i));
      p.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      n.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      c.push(g.attributes.color.getX(i), g.attributes.color.getY(i), g.attributes.color.getZ(i));
    }
    for (let i = 0; i < kept.length / 3; i++) {
      part.push(k);
      const v = at && variants.find((q) => !q[7] && on(kept[3 * i], q));
      step.push(v ? v[4] : 0, v ? v[5] : 0);
    }
  });
  let skin: Model['skin'] = null;
  if (map) {
    const { data, info } = await sharp(Buffer.from(await (map.image as unknown as Blob).arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    skin = { w: info.width, h: info.height, px: new Uint8Array(data) };
  }
  return { p: Float32Array.from(p), n: Float32Array.from(n), c: Float32Array.from(c), part: Uint8Array.from(part), uv: map ? Float32Array.from(uv) : null, skin, looks: (scene.userData.looks as number | undefined) ?? 1, step: Float32Array.from(step), from };
}
let file: { fleet: Fleet; skin: NonNullable<Model['skin']> } | null = null;
/** one of the vehicles that share a file (`fleet.bin`): as it is from a dozen metres on, without the lamp on its roof */
async function readWhole(id: string): Promise<Model | null> {
  if (!file && fs.existsSync(path.join(DIR, 'fleet.bin'))) {
    const { data, info } = await sharp(path.join(DIR, 'fleet.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    file = { fleet: readFleet(new Uint8Array(fs.readFileSync(path.join(DIR, 'fleet.bin'))), MeshoptDecoder), skin: { w: info.width, h: info.height, px: new Uint8Array(data) } };
  }
  const k = file?.fleet.head.kinds.findIndex((q) => q.id === id) ?? -1;
  if (!file || k < 0) return null;
  const { fleet, skin } = file, { corners, index, head } = fleet, r = fleet.ranges[k][1], lamp = head.names.indexOf('roof_lamp'), p: number[] = [], n: number[] = [], c: number[] = [], uv: number[] = [], part: number[] = [], made: Look[] = [];
  // (boards and trades are not on every one of them: the empty one)
  const empty: Record<number, number> = { 11: 1, 14: 2 };
  for (let i = r.first; i < r.first + r.count; i += 3) {
    const name = corners[STRIDE * index[i] + 3], dice = corners[STRIDE * index[i] + 11] >> 3, look = head.looks[name], pick = head.picks[dice];
    if (name === lamp) continue;
    for (let j = 0; j < 3; j++) {
      const o = STRIDE * index[i + j];
      p.push(corners[o] / PLACE, corners[o + 1] / PLACE, corners[o + 2] / PLACE), n.push(corners[o + 4] / 32767, corners[o + 5] / 32767, corners[o + 6] / 32767), c.push(1, 1, 1);
      // (of the pictures the dice choose from: the one in the middle)
      uv.push(corners[o + 8] / 32767 + (pick[1] > 2 && pick[0] < 1 ? pick[0] * (empty[dice] ?? pick[3] + (pick[1] >> 1)) : 0), corners[o + 9] / 32767);
    }
    made.push(look), part.push(look.paint ? 0 : Math.max(...look.lamp) > 0 ? 3 : look.g > 0.25 ? 1 : 2);
  }
  return { p: Float32Array.from(p), n: Float32Array.from(n), c: Float32Array.from(c), part: Uint8Array.from(part), uv: Float32Array.from(uv), skin, looks: 1, step: new Float32Array(2 * made.length), made, from: kindStamp(fleet, k, fs.readFileSync(path.join(DIR, 'fleet.webp'))) };
}
/** the texel at a place in a texture (many rays fall into one of the picture's: no need to blend) */
function lookup({ w, h, px }: NonNullable<Model['skin']>, u: number, v: number): [number, number, number, number] {
  const o = 4 * (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w))));
  return [linear[px[o]], linear[px[o + 1]], linear[px[o + 2]], px[o + 3] / 255];
}

/** the nearest triangle on a ray */
class Tree {
  private readonly box: number[] = [];
  private readonly kids: number[] = [];
  private readonly order: Int32Array;
  t = 0;
  u = 0;
  v = 0;
  constructor(private readonly p: Float32Array) {
    const n = p.length / 9, mid = new Float32Array(n * 3);
    this.order = Int32Array.from({ length: n }, (_, i) => i);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mid[3 * i + k] = (p[9 * i + k] + p[9 * i + 3 + k] + p[9 * i + 6 + k]) / 3;
    const build = (a: number, b: number): number => {
      const id = this.kids.length / 2, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      this.kids.push(0, 0);
      for (let i = a; i < b; i++) for (let k = 0; k < 9; k++) (lo[k % 3] = Math.min(lo[k % 3], p[9 * this.order[i] + k])), (hi[k % 3] = Math.max(hi[k % 3], p[9 * this.order[i] + k]));
      this.box.push(...lo, ...hi);
      if (b - a <= 4) {
        (this.kids[2 * id] = -a - 1), (this.kids[2 * id + 1] = b);
        return id;
      }
      const k = [0, 1, 2].reduce((q, x) => (hi[x] - lo[x] > hi[q] - lo[q] ? x : q), 0), part = Array.from(this.order.subarray(a, b)).sort((x, y) => mid[3 * x + k] - mid[3 * y + k]);
      this.order.set(part, a);
      const m = (a + b) >> 1;
      (this.kids[2 * id] = build(a, m)), (this.kids[2 * id + 1] = build(m, b));
      return id;
    };
    build(0, n);
  }
  hit(o: V3, d: V3, far: number): number {
    const { p, box, kids, order } = this, inv = d.map((x) => 1 / (Math.abs(x) < 1e-12 ? 1e-12 : x)), stack = [0];
    let best = -1;
    this.t = far;
    while (stack.length) {
      const id = stack.pop()!;
      let a = 0, b = this.t;
      for (let k = 0; k < 3; k++) {
        const x = (box[6 * id + k] - o[k]) * inv[k], y = (box[6 * id + 3 + k] - o[k]) * inv[k];
        (a = Math.max(a, Math.min(x, y))), (b = Math.min(b, Math.max(x, y)));
      }
      if (a > b) continue;
      if (kids[2 * id] >= 0) {
        stack.push(kids[2 * id], kids[2 * id + 1]);
        continue;
      }
      for (let i = -kids[2 * id] - 1; i < kids[2 * id + 1]; i++) {
        const q = 9 * order[i], e1x = p[q + 3] - p[q], e1y = p[q + 4] - p[q + 1], e1z = p[q + 5] - p[q + 2], e2x = p[q + 6] - p[q], e2y = p[q + 7] - p[q + 1], e2z = p[q + 8] - p[q + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = o[0] - p[q], sy = o[1] - p[q + 1], sz = o[2] - p[q + 2], u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (t > 1e-6 && t < this.t) (this.t = t), (this.u = u), (this.v = v), (best = order[i]);
      }
    }
    return best;
  }
}

interface Seen {
  at: V3;
  normal: V3;
  color: V3;
  part: number;
  /** of the town's own: how much of it is paint, burning lens, glows by night, glows always */
  share?: [number, number, number, number];
  /** nothing there: the dark under the vehicle */
  under: boolean;
}

async function wrap(name: string, list: Kind[]) {
  const all: [string, Model][] = [];
  for (const { id, whole } of list) {
    const m = whole ? await readWhole(id) : fs.existsSync(path.join(DIR, `${id}.glb`)) ? await read(path.join(DIR, `${id}.glb`)) : null;
    if (m) all.push([id, m]);
    else console.warn(`${name}: no model yet of ${id}`);
  }
  if (!all.length) return;
  const ids = all.map(([id]) => id), models = all.map(([, m]) => m), looks: Record<string, [number, number]> = {};
  // (a kind of which several can be told apart from afar: the pictures of all but the first stand behind the kinds')
  let slots = ids.length;
  ids.forEach((id, i) => models[i].looks > 1 && ((looks[id] = [slots, models[i].looks]), (slots += models[i].looks - 1)));
  const rows = Math.ceil(slots / COLUMNS), W = COLUMNS * PX, H = rows * 4 * PY, px = new Float32Array(2 * W * H * 4).fill(1), shape = new Int16Array(ids.length * CORNERS * 6), stamp = createHash('sha256');
  px.forEach((_, i) => i % 4 < 3 && (px[i] = 0));
  for (const [type, id] of ids.entries()) {
    const m = models[type], tree = new Tree(m.p), box = new THREE.Box3().setFromArray(m.p);
    stamp.update(id).update(m.from);
    // (mirrors do not make the body wider: the box is the body's)
    const wide = [...m.p].filter((_, i) => i % 3 === 0).map(Math.abs).sort((a, b) => a - b), b = { w: Math.max(...wide) + 0.03, h: box.max.y + 0.03, z0: box.min.z - 0.03, z1: box.max.z + 0.03 };
    const body = wide[Math.floor(wide.length * 0.97)], yc = Math.min(1.25, 0.42 * box.max.y), z0 = b.z0 + 0.9 * b.w, z1 = b.z1 - 0.9 * b.w;
    const look = (face: number, u: number, v: number, which = 0): Seen => {
      const q = onBox(face, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)), b), to: V3 = [0, Math.min(yc, Math.max(0.015, q[1])), Math.min(z1, Math.max(z0, q[2]))];
      q[1] = Math.max(0.015, q[1]);
      const d: V3 = [to[0] - q[0], to[1] - q[1], to[2] - q[2]], l = Math.hypot(...d);
      for (let k = 0; k < 3; k++) d[k] /= l;
      const t = tree.hit(q, d, l);
      // (the box is as wide as the mirrors: what lies under the body stays under it)
      if (t < 0) return { at: [Math.sign(q[0]) * Math.min(Math.abs(q[0] + d[0] * 0.06), 0.9 * body), q[1], q[2] + d[2] * 0.06], normal: [-d[0], -d[1], -d[2]], color: DARK, part: 2, under: true };
      const at: V3 = [q[0] + d[0] * tree.t, q[1] + d[1] * tree.t, q[2] + d[2] * tree.t], w0 = 1 - tree.u - tree.v, mix = (a: Float32Array, k: number) => a[9 * t + k] * w0 + a[9 * t + 3 + k] * tree.u + a[9 * t + 6 + k] * tree.v;
      const normal: V3 = [mix(m.n, 0), mix(m.n, 1), mix(m.n, 2)], n = Math.hypot(...normal) || 1, turn = normal[0] * d[0] + normal[1] * d[1] + normal[2] * d[2] > 0 ? -1 : 1;
      // under the sills, between the wheels: what the ray meets there is the far side or the floor
      const deep = q[1] < 0.35 && (face < 2 ? Math.abs(at[0]) < 0.62 * body : Math.abs(at[2] - q[2]) > 0.75);
      if (deep) return { at: [face < 2 ? Math.sign(q[0]) * 0.9 * body : at[0], q[1], face < 2 ? at[2] : q[2] - Math.sign(q[2]) * 0.12], normal: [-d[0], -d[1], -d[2]], color: DARK, part: 2, under: true };
      const says: V3 = [mix(m.c, 0), mix(m.c, 1), mix(m.c, 2)], out: Seen = { at, normal: [(normal[0] / n) * turn, (normal[1] / n) * turn, (normal[2] / n) * turn], color: says, part: m.part[t], under: false };
      if (!m.skin || !m.uv) return out;
      const [r, g, bl, a] = lookup(m.skin, m.uv[6 * t] * w0 + m.uv[6 * t + 2] * tree.u + m.uv[6 * t + 4] * tree.v + which * m.step[2 * t], m.uv[6 * t + 1] * w0 + m.uv[6 * t + 3] * tree.u + m.uv[6 * t + 5] * tree.v + which * m.step[2 * t + 1]);
      const look = m.made?.[t];
      if (look) {
        const burns = Math.min(1, at[2] > 0 ? look.lamp[0] : look.lamp[1]), lit = at[2] > 0 ? HEAD : TAIL, own: V3 = look.paint ? [1, 1, 1] : look.c;
        // (what is written on the paint: the letters' share of it is their own colour)
        const paint = look.paint === 2 ? 1 - a : look.paint;
        out.color = [r, g, bl].map((x, q) => x * own[q] + (lit[q] - x * own[q]) * burns) as V3;
        out.share = [paint, burns, Math.min(1, look.glow[0]), Math.min(1, look.glow[1])];
        return out;
      }
      // (a lens that burns with the position lamps has the colour it burns in, the others are glass)
      const burns = out.part === 3 ? a * says[0] : 0, lit = at[2] > 0 ? HEAD : TAIL;
      out.color = [r + (lit[0] - r) * burns, g + (lit[1] - g) * burns, bl + (lit[2] - bl) * burns];
      out.share = [out.part === 0 ? a : 0, burns, out.part === 1 || out.part === 2 ? (1 - a) * says[1] : 0, out.part === 1 || out.part === 2 ? (1 - a) * says[2] : 0];
      return out;
    };
    // ---- the corners: the middle one of the depths round each
    for (let f = 0; f < FACES; f++) {
      const [n, k] = size(f);
      for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
        const near: Seen[] = [];
        for (const a of [-0.3, -0.15, 0, 0.15, 0.3]) for (const c of [-0.3, -0.15, 0, 0.15, 0.3]) near.push(look(f, (i + (i === 0 || i === n ? 0 : a)) / n, (j + (j === 0 || j === k ? 0 : c)) / k));
        const axis = f < 2 ? 0 : f === 2 ? 1 : 2, out = [...near].sort((p, q) => Math.abs(q.at[axis]) - Math.abs(p.at[axis])), pick = near[12], deep = out[12].at[axis];
        // (its own place, but no deeper and no further out than most of its neighbours are)
        const at: V3 = [...pick.at];
        if (Math.abs(at[axis] - deep) > 0.05) at[axis] = deep;
        if (j === 0 && f !== 2 && near.filter((s) => s.under).length > 12) {
          at[axis] -= Math.sign(at[axis]) * DRAWN_IN;
          if (i === 0 || i === n) at[2 - axis] -= Math.sign(at[2 - axis]) * DRAWN_IN;
        }
        const nn: V3 = [0, 0, 0];
        for (const s of near) for (let q = 0; q < 3; q++) nn[q] += s.normal[q];
        const l = Math.hypot(...nn) || 1, o = 6 * (type * CORNERS + corner(f, i, j));
        for (let q = 0; q < 3; q++) (shape[o + q] = Math.round(at[q] * 1000)), (shape[o + 3 + q] = Math.round((nn[q] / l) * 30000));
      }
    }
    // the faces meet: the same corner has one place
    const same = new Map<string, number[]>();
    for (let f = 0; f < FACES; f++) {
      const [n, k] = size(f);
      for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) if (i === 0 || j === 0 || i === n || j === k) {
        const key = onBox(f, i / n, j / k, { w: 1, h: 1, z0: -1, z1: 1 }).map((x) => x.toFixed(3)).join();
        (same.get(key) ?? same.set(key, []).get(key)!).push(6 * (type * CORNERS + corner(f, i, j)));
      }
    }
    for (const list of same.values()) for (let q = 0; q < 6; q++) {
      const v = Math.round(list.reduce((s, o) => s + shape[o + q], 0) / list.length);
      for (const o of list) shape[o + q] = v;
    }
    // ---- the picture (one of each that can be told apart)
    for (let which = 0; which < m.looks; which++) for (let f = 0; f < FACES; f++) {
      const slot = which ? looks[id][0] + which - 1 : type, ox = (slot % COLUMNS) * PX, oy = Math.floor(slot / COLUMNS) * 4 * PY;
      const wide2 = f < 3 ? PX : PX / 2;
      for (let y = 0; y < PY; y++) for (let x = 0; x < wide2; x++) {
        const c = [0, 0, 0], part = [0, 0, 0, 0], glow = [0, 0];
        for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
          const s = look(f, (x + (i + 0.5) / FINE - 0.5) / (wide2 - 1), (y + (j + 0.5) / FINE - 0.5) / (PY - 1), which);
          // (paint is counted, not mixed in: it gets its colour in the game, and white at an edge made a light seam there)
          if (s.part || s.share) for (let q = 0; q < 3; q++) c[q] += s.color[q];
          if (s.share) {
            (part[0] += s.share[0]), (part[3] += s.share[1]), (glow[0] += s.share[2]), (glow[1] += s.share[3]);
            if (s.part === 1 || s.part === 3) part[1] += 1 - s.share[1];
          } else part[s.part]++;
        }
        const [tx, ty] = texel(f, x / (wide2 - 1), y / (PY - 1)), o = 4 * ((oy + Math.floor(ty)) * 2 * W + ox + Math.floor(tx)), all = FINE * FINE;
        for (let q = 0; q < 3; q++) px[o + q] = c[q] / all;
        (px[o + 4 * W] = part[0] / all), (px[o + 4 * W + 1] = part[1] / all), (px[o + 4 * W + 2] = part[3] / all);
        (px[o + 3] = 1 - glow[0] / all), (px[o + 4 * W + 3] = 1 - glow[1] / all);
      }
    }
    console.log(`${id}: ${m.part.length} triangles, ${(2 * b.w).toFixed(2)} × ${b.h.toFixed(2)} × ${(b.z1 - b.z0).toFixed(2)} m`);
  }
  // (the colours' square root, near enough to what the eye tells apart; the masks as they are; what glows, 1 − alpha, only if anything does)
  const n = px.some((v, i) => i % 4 === 3 && v < 1) ? 4 : 3, bytes = Buffer.alloc((px.length / 4) * n);
  for (let y = 0; y < H; y++) for (let x = 0; x < 2 * W; x++) for (let q = 0; q < n; q++) {
    const o = y * 2 * W + x, v = Math.min(1, Math.max(0, px[4 * o + q]));
    bytes[n * o + q] = Math.round(255 * (x < W && q < 3 ? Math.sqrt(v) : v));
  }
  await sharp(bytes, { raw: { width: 2 * W, height: H, channels: n } }).webp({ nearLossless: true, quality: 60, effort: 6, exact: n > 3 }).toFile(path.join(DIR, `${name}.webp`));
  fs.writeFileSync(path.join(DIR, `${name}.bin`), packWrap({ ids, shape, looks: Object.keys(looks).length ? looks : undefined }, stamp.digest('hex')));
  console.log(`${name}: ${ids.length} kinds, ${2 * W} × ${H} px, ${(fs.statSync(path.join(DIR, `${name}.webp`)).size / 1024).toFixed(0)} + ${(fs.statSync(path.join(DIR, `${name}.bin`)).size / 1024).toFixed(0)} kB`);
}

async function main() {
  await MeshoptDecoder.ready;
  const only = process.argv[2];
  for (const [name, list] of [['wrap', CARS], ['town', TOWN]] as const) if (!only || only === name) await wrap(name, list);
}
void main();
