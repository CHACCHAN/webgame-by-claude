import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, clamp, cos, float, floor, fract, mat3, max, min, mix, normalLocal, normalWorldGeometry, positionGeometry, positionLocal, positionPrevious, sin, smoothstep, step, uint, varying,
  vec2, vec3, vec4,
} from 'three/tsl';
import { FACADE } from './facade';
import { townGlow } from './facadeKit';
import { FORMAT, OTHER_FORMAT, PER, Reader, TILE } from './format';
import { wetness } from '../render/weather';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** the city from far off (`far.bin`): the ground every `step` m and a box for every building tall enough to be seen */
export interface FarField {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  /** m */
  y: Float32Array;
  /** shares of green, water and street round each point (0 … 1) */
  green: Float32Array;
  water: Float32Array;
  street: Float32Array;
  /** BOX numbers each: x, z, half length, half depth (m), turn (rad), foot, height (m), use */
  boxes: Float32Array;
}
export const BOX = 8;

export function decodeFar(b: Uint8Array): FarField {
  const r = new Reader(b);
  if (r.u8() !== FORMAT) throw new Error(OTHER_FORMAT);
  const x0 = r.s(), z0 = r.s(), step = r.u(), nx = r.u(), nz = r.u(), n = nx * nz;
  const y = new Float32Array(n), green = new Float32Array(n), water = new Float32Array(n), street = new Float32Array(n);
  for (let k = 0, v = 0; k < n; k++) y[k] = (v += r.s()) / 10;
  for (let k = 0; k < n; k++) {
    const v = r.u();
    (green[k] = (v & 7) / 7), (water[k] = ((v >> 3) & 7) / 7), (street[k] = (v >> 6) / 7);
  }
  const boxes = new Float32Array(r.u() * BOX);
  for (let k = 0; k < boxes.length; k += BOX) boxes.set([r.s() / 10, r.s() / 10, r.u() / 10, r.u() / 10, r.s() / 1000, r.s() / 10, r.u() / 10, r.u8()], k);
  return { x0, z0, step, nx, nz, y, green, water, street, boxes };
}

/** the far ground's height at a place (m) */
export function farHeight(f: FarField, x: number, z: number) {
  const u = Math.min(f.nx - 1.001, Math.max(0, (x - f.x0) / f.step)), v = Math.min(f.nz - 1.001, Math.max(0, (z - f.z0) / f.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * f.nx + i, y = f.y;
  return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + f.nx] * (1 - a) + y[k + f.nx + 1] * a) * b;
}

/** a box without a floor, −1 … 1 along x and z, 0 … 1 up */
function unitBox() {
  const p: number[] = [], n: number[] = [], q: number[] = [];
  const face = (c: number[][], nn: number[]) => {
    const o = p.length / 3;
    for (const v of c) p.push(...v), n.push(...nn);
    q.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  face([[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]], [0, 0, 1]);
  face([[1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]], [0, 0, -1]);
  face([[1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]], [1, 0, 0]);
  face([[-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]], [-1, 0, 0]);
  face([[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [0, 1, 0]);
  return { p, n, q };
}

/**
 * Everything beyond the sheets: one mesh of ground and one of boxes. The boxes and the ground where a sheet is there
 * are left out (`hide`), tile by tile: the coarse ground would lie over a river's channel or a cutting, but where the
 * town is not built (the sheet has no tile) it is all there is. A box's windows are a pattern of its storeys (bands, panes all over, the balconies of flats),
 * a share of them lit by night: at half a kilometre and more a window is a pixel or less, and a town at night is made of those.
 */
export class FarView {
  readonly group = new THREE.Group();
  private readonly boxes: THREE.Mesh;
  /** the boxes tile by tile: a tile's first and how many, and their numbers (`box`) as they stand */
  private readonly houses = new Map<number, [number, number]>();
  private readonly box: THREE.InstancedBufferAttribute;
  private readonly stand: Float32Array;
  private hidden = new Set<number>();
  /** the sheets it was last told of */
  private there: string[] = [];
  /** the ground's triangles tile by tile: a tile's place in the index, and the whole index */
  private readonly patches = new Map<number, [number, number]>();
  private lands!: { index: THREE.BufferAttribute; all: Uint32Array };

  constructor(readonly field: FarField) {
    this.group.name = 'city-far';
    this.group.add(this.ground());
    const b = field.boxes, n = b.length / BOX, { p, n: nn, q } = unitBox(), g = new THREE.InstancedBufferGeometry(), look = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    g.setIndex(q);
    this.stand = new Float32Array(n * 4);
    const tileOf = Int32Array.from({ length: n }, (_, i) => this.keyOf(b[BOX * i], b[BOX * i + 1]));
    Array.from({ length: n }, (_, i) => i).sort((a, c) => tileOf[a] - tileOf[c] || a - c).forEach((i, m) => {
      const o = BOX * i, tile = this.houses.get(tileOf[i]);
      if (tile) tile[1]++;
      else this.houses.set(tileOf[i], [m, 1]);
      this.stand.set([b[o], b[o + 1], b[o + 2], b[o + 3]], 4 * m);
      look.set([b[o + 4], b[o + 5], b[o + 6], b[o + 7] + ((i * 0.6180339) % 1) * 0.99], 4 * m);
    });
    this.box = new THREE.InstancedBufferAttribute(this.stand.slice(), 4);
    g.setAttribute('box', this.box);
    g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 4));
    g.instanceCount = n;
    this.boxes = new THREE.Mesh(g, skylineMaterial());
    this.boxes.name = 'city-skyline';
    this.boxes.frustumCulled = false;
    this.boxes.renderOrder = -8.82;
    this.boxes.castShadow = false;
    this.group.add(this.boxes);
  }

  private keyOf(x: number, z: number) {
    return (Math.floor(x / TILE) + 512) * 1024 + Math.floor(z / TILE) + 512;
  }

  /**
   * The sheets that stand ("i_j"), a bit of `tiles` for each tile they have: there neither boxes nor ground are drawn (a
   * box without a size). Only the tiles that change are written: all boxes anew were 4 to 6 ms with every sheet.
   */
  hide(sheets: Iterable<{ name: string; tiles: number }>) {
    const list = [...sheets];
    if (list.length === this.there.length && list.every((s, i) => s.name === this.there[i])) return;
    this.there = list.map((s) => s.name);
    const hidden = new Set<number>(), before = this.hidden;
    for (const { name, tiles } of list) {
      const [i, j] = name.split('_').map(Number);
      for (let k = 0; k < PER * PER; k++) if ((tiles >> k) & 1) hidden.add((i * PER + (k % PER) + 512) * 1024 + j * PER + Math.floor(k / PER) + 512);
    }
    this.hidden = hidden;
    const put = <T extends Float32Array | Uint32Array>(to: THREE.BufferAttribute, all: T, size: number, tile: [number, number] | undefined, gone: boolean) => {
      if (!tile) return;
      const from = tile[0] * size, count = tile[1] * size, a = to.array as T;
      if (gone) a.fill(0, from, from + count);
      else a.set(all.subarray(from, from + count), from);
      to.addUpdateRange(from, count);
      to.needsUpdate = true;
    };
    for (const k of new Set([...hidden, ...before])) {
      const gone = hidden.has(k);
      if (gone === before.has(k)) continue;
      put(this.lands.index, this.lands.all, 1, this.patches.get(k), gone);
      put(this.box, this.stand, 4, this.houses.get(k), gone);
    }
  }

  private ground() {
    const f = this.field, { nx, nz } = f, n = nx * nz, p = new Float32Array(n * 3), c = new Uint8Array(n * 4), q = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      p.set([f.x0 + i * f.step, f.y[k], f.z0 + j * f.step], 3 * k);
      c.set([f.green[k] * 255, f.water[k] * 255, f.street[k] * 255, 255], 4 * k);
    }
    const cells = new Map<number, number[]>();
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = this.keyOf(f.x0 + (i + 0.5) * f.step, f.z0 + (j + 0.5) * f.step);
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(j * nx + i);
    }
    let o = 0;
    for (const [k, list] of cells) {
      this.patches.set(k, [o, list.length * 6]);
      for (const a of list) q.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], o), (o += 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('share', new THREE.BufferAttribute(c, 4, true));
    this.lands = { index: new THREE.BufferAttribute(q, 1), all: q.slice() };
    g.setIndex(this.lands.index);
    g.computeVertexNormals();
    const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.94 });
    mat.name = 'city-ground-skyline';
    const share: N = attribute('share', 'vec4');
    // (as far off as this, streets and roofs have run together; by night the streets still glow under their lamps)
    const col: N = mix(vec3(0.15, 0.148, 0.142), vec3(0.04, 0.055, 0.022), share.x);
    mat.colorNode = vec4(mix(col, vec3(0.012, 0.02, 0.016), share.y).mul(float(1).sub((wetness as N).mul(0.3))), 1);
    mat.emissiveNode = vec3(1, 0.86, 0.66).mul(share.z).mul(FACADE.street as N).mul(0.35);
    const m = new THREE.Mesh(g, mat);
    m.name = 'terrain-far';
    // (sunk at the sheets' edges, which lie on the survey itself: the object, since what a material moves counts as
    // moving in every frame, and the ground at rest was gathered as if it sank 1.2 m a frame)
    m.position.y = -1.2;
    m.receiveShadow = true;
    return m;
  }

  dispose() {
    for (const m of this.group.children as THREE.Mesh[]) m.geometry.dispose(), (m.material as THREE.Material).dispose();
  }
}

const rnd = (a: N, b: N, c: N): N => {
  const h: N = uint(a.toInt()).mul(uint(0x9e3779b1)).bitXor(uint(b.toInt()).mul(uint(0x85ebca6b))).bitXor(uint(c.toInt()).mul(uint(0xc2b2ae35))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2c1b3c6d)));
  h.assign(h.bitXor(h.shiftRight(uint(12))).mul(uint(0x297a2d39)));
  h.assign(h.bitXor(h.shiftRight(uint(15))));
  return float(h.shiftRight(uint(8))).div(16777216);
};

function skylineMaterial() {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.82 });
  mat.name = 'city-skyline';
  const box: N = attribute('box', 'vec4'), look: N = attribute('look', 'vec4'), P: N = positionGeometry;
  const c: N = cos(look.x), s: N = sin(look.x);
  const place = (v: N): N => {
    const x: N = v.x.mul(box.z), z: N = v.z.mul(box.w);
    return vec3(box.x.add(x.mul(c)).add(z.mul(s)), look.y.add(v.y.mul(look.z)), box.y.sub(x.mul(s)).add(z.mul(c)));
  };
  mat.positionNode = Fn(() => {
    const n: N = normalLocal.toVar();
    normalLocal.assign(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
    positionPrevious.assign(place(positionPrevious));
    return place(positionLocal);
  })();
  // places on a face in metres from its corner, and its storeys
  const along: N = varying(mix(P.x.add(1).mul(box.z), P.z.add(1).mul(box.w), step(0.5, (attribute('normal', 'vec3') as N).x.abs()))), up: N = varying(P.y.mul(look.z)), side: N = varying((attribute('normal', 'vec3') as N).dot(vec3(1, 0, 2)).add(3));
  const seed: N = varying(look.w), use: N = floor(seed), wall: N = step((normalWorldGeometry as N).y, 0.5);
  // [colour], [light out of its windows, share of glass]
  const surface = Fn(() => {
    const r1: N = fract(seed.mul(7.13)).toVar(), r2: N = fract(seed.mul(31.7)).toVar(), r3: N = fract(seed.mul(71.9)).toVar(), r4: N = fract(seed.mul(173.3)).toVar();
    const office: N = step(use, 2.5).toVar(), tall: N = smoothstep(42, 60, look.z).toVar();
    // how its windows stand: of glass all over; in bands; behind the long balconies of flats; each by itself
    const glazed: N = office.mul(step(r3, tall.mul(0.42).add(0.1))).toVar(), bands: N = office.mul(float(1).sub(glazed)).mul(step(r3, 0.45)).toVar(), flats: N = float(1).sub(office).mul(step(r3, 0.72)).toVar();
    const bay: N = mix(mix(float(3.4), float(1.8), max(glazed, bands)), float(6.2), flats), floorH: N = mix(float(2.95), float(3.9), office);
    const wide: N = mix(mix(r1.mul(0.25).add(0.45), float(0.93), max(glazed, bands)), float(0.95), flats), high: N = mix(mix(r1.mul(0.12).add(0.44), float(0.8), glazed), float(0.52), max(bands, flats));
    const u: N = along.div(bay), v: N = up.div(floorH), cell: N = vec2(floor(u), floor(v)).toVar();
    // the share of a pixel a window covers, once windows are smaller than pixels
    const fu: N = u.fwidth().max(1e-4), fv: N = v.fwidth().max(1e-4);
    const train = (x: N, w: N, f: N): N => clamp(min(fract(x), w).sub(max(fract(x).sub(f), 0)).div(f), 0, 1).mul(step(f, 1)).add(w.mul(step(1, f)));
    const win: N = train(u, wide, fu).mul(train(v, high, fv)).mul(wall).toVar();
    const id: N = seed.mul(4096).add(side.mul(131));
    const lamp: N = rnd(cell.x, cell.y, id).toVar();
    // offices are lit by the floor, from end to end or a few rooms of it, flats by the room, most of them dimly (as `tenant` in `wallFace.ts`)
    const storey: N = rnd(cell.y, id, float(7)).toVar(), room: N = rnd(floor(cell.x.add(storey.mul(4)).div(4)), cell.y, id.add(17)).toVar();
    const works: N = step(room, mix(float(0.05), fract(storey.mul(613.1)).mul(1.1).add(0.25), step(storey, 0.45))), home: N = step(0.62, lamp).mul(fract(lamp.mul(61.7)).mul(1.1).add(0.35));
    const many: N = smoothstep(0.7, 1.6, max(fu.mul(mix(float(1), float(0.25), office)), fv));
    const share: N = mix(mix(home, works, office), mix(float(0.32), float(0.4), office), many);
    // white and pale tiles for the most part, then beige, grey, a brown one here and there (`COLOURS` in `cladding.ts`, as they average out)
    const pale: N = mix(vec3(0.56, 0.55, 0.52), vec3(0.42, 0.4, 0.365), fract(r2.mul(7.7))), warm: N = mix(vec3(0.4, 0.34, 0.27), vec3(0.3, 0.29, 0.28), fract(r2.mul(5.3))), dark: N = mix(vec3(0.17, 0.115, 0.085), vec3(0.13, 0.13, 0.135), step(0.5, fract(r2.mul(9.1))));
    const tone: N = mix(mix(pale, warm, step(0.52, r4)), dark, step(0.86, r4)).mul(r1.mul(0.25).add(0.8)).toVar();
    // (the rain's marks under the roof, the air's over all of it)
    tone.mulAssign(float(1).sub(float(1).sub(clamp(look.z.sub(up).div(9), 0, 1)).mul(0.22)).mul(r3.mul(0.15).add(0.82)));
    // a recess behind a balcony is in its own shade and shows half the wall behind it; panes are dark
    const behind: N = mix(vec3(0.03, 0.035, 0.04), tone.mul(0.22).add(vec3(0.02, 0.022, 0.024)), flats);
    const body: N = mix(tone, behind, win.mul(0.92));
    const cellar: N = rnd(floor(P.x.mul(box.z).div(2.7)).add(99), floor(P.z.mul(box.w).div(2.7)).add(99), id), roof: N = vec3(0.24, 0.24, 0.23).mul(r2.mul(0.5).add(0.7)).mul(mix(float(1), mix(float(1.7), float(0.45), step(0.5, fract(cellar.mul(17)))), step(cellar, 0.12)));
    return mat3(mix(roof, body, wall) as N, vec3(win.mul(share).mul(mix(float(0.55), float(0.4), flats)), win.mul(mix(float(0.9), float(0.35), flats)), 0), vec3(0, 0, 0));
  });
  const S: N = (surface() as N).toVar('skylineSurface');
  mat.colorNode = vec4(S.element(0).mul(float(1).sub((wetness as N).mul(0.2))), 1);
  const lampTone: N = mix(vec3(1, 0.76, 0.5), vec3(0.88, 0.95, 1), step(mix(float(0.7), float(0.2), step(use, 2.5)), fract(seed.mul(31.7))));
  mat.emissiveNode = lampTone.mul(S.element(1).x).mul(FACADE.room as N).mul(FACADE.lit as N).add(S.element(0).mul(townGlow(up)).mul(wall));
  mat.roughnessNode = mix(float(0.86), float(0.16), S.element(1).y);
  return mat;
}
