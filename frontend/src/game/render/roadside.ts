import * as THREE from 'three';
import type { WallClearance } from './wallClearance';
import { ribbonBounds } from './sceneryBounds';
import { BarrierSurvey } from './barrierReflection';
import { Track } from '../track/Track';
import { findCorners } from '../track/corners';
import { KIRIFURI_F1, KIRIFURI_TOWN } from '../track/kirifuriTown';
import type { TerrainData } from '../track/terrain';
import { SHOULDER, type classifySides } from '../track/roadGeometry';
import { clamp, lerp, smoothstep } from '../util/math';
import { roadsidePart, type RoadsideId, type RoadsidePart } from './roadsideModels';
import { concreteMaterial, lensMaterial, metalMaterial, netMaterial, tapeMaterial, METAL, SCUFFED, SPAN } from './structureMaterials';
import { rootingPoint } from './vegetationPlanting';
import { lumps, rough, slopeWorks, type SlopeWork, type WorkedSlope } from './slopeWorks';
import { CAST, FACE, weatheredConcrete } from './weatheredConcrete';
import type { VergeStrip } from './nearGrass';
import { cableMesh, wireMaterial, type Cable } from './wireMaterial';

/**
 * What is built along the mountain road, for the layered look (quality medium and up; the low setting keeps
 * TrackScenery's plain ribbons). Everything is laid out in the road's own frame and baked into a few merged meshes:
 *
 *  - valley side: the guardrail in 4 m spans with its end terminals (Blender modules, bent with the road vertex by
 *    vertex), a delineator every 20 m behind it, the verge that falls away to the embankment;
 *  - mountain side: the gutter (an open U channel flush with the asphalt, a grating over a catch basin now and then),
 *    then either the verge rising into the slope, or where the cutting is high what holds it, another kind every few dozen
 *    metres (`slopeWorks.ts`): sloped blocks, a poured wall, sprayed mortar with or without its frame of beams (法枠), a net over
 *    the bare rock, and a rockfall fence on top of some of the high ones;
 *  - kilometre posts.
 *
 * Nothing here is a collider: the car meets the invisible wall at the barrier line (track/roadGeometry.ts), which
 * every part stands just behind.
 *
 * `out` is metres outwards from the barrier line (half the road's width + SHOULDER), `h` metres above the road there.
 * A profile is a line of (out, h) points whose visible side is on the left of the way it is drawn (drawn outwards:
 * the top; drawn upwards: the side towards the road).
 *
 * Draw calls: one mesh per material for the whole course, except the steel (guardrail, posts, gratings, fences):
 * that is cut into stretches of road, each with its modelled parts and a plain stand-in for the distance.
 */
export type Profile = ReadonlyArray<readonly [number, number]>;
type Sides = ReturnType<typeof classifySides>;
export interface LampBase { s: number; side: number; position: THREE.Vector3 }

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();

/** A mountain road has up to a million vertices. Stage the streams in
 * their GPU scalar types to limit temporary memory while the scenery is built. Only
 * the used prefix enters the course cache when the mesh is finished. */
class Stream {
  private data: Float32Array | Uint8Array | Uint16Array;
  length = 0;

  constructor(private readonly width: 2 | 3 | 4, private readonly Type: Float32ArrayConstructor | Uint8ArrayConstructor | Uint16ArrayConstructor = Float32Array) {
    this.data = new Type(width * 32);
  }

  push(x: number, y: number, z = 0, w = 0) {
    if (this.length === this.data.length) {
      const next = new this.Type(2 * this.length);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = x;
    this.data[this.length++] = y;
    if (this.width > 2) this.data[this.length++] = z;
    if (this.width > 3) this.data[this.length++] = w;
  }

  /** room for `n` vertices more, to be written at once: the numbers and where they begin */
  take(n: number) {
    const from = this.length, need = from + n * this.width;
    if (need > this.data.length) {
      const next = new this.Type(Math.max(2 * this.data.length, need));
      next.set(this.data);
      this.data = next;
    }
    this.length = need;
    return [this.data, from] as const;
  }

  finish() {
    return new THREE.BufferAttribute(this.data.slice(0, this.length), this.width, this.Type !== Float32Array);
  }
}

/** a metal (`METAL`) as the vertices hold it: colour in 8 bits, metalness and roughness in 16 */
const packed = (c: readonly number[]) => c.map((v, i) => Math.round(v * (i < 3 ? 255 : 65535)));

/** triangles gathered for one mesh: position, normal, uv (metres), and for the steel what each vertex is made of */
export class Shape {
  private readonly pos = new Stream(3);
  private readonly nor = new Stream(3);
  private readonly uv = new Stream(2);
  readonly idx: number[] = [];
  /** the triangles that came many at once (`triangles`), before those of `idx` */
  private many = new Uint32Array(0);
  private used = 0;
  private readonly tint: Stream | null;
  private readonly pbr: Stream | null;
  private readonly lensAt: Stream | null;
  private readonly lensSize: Stream | null;
  private readonly wear: Stream | null;
  /** `wall`: m below the top of the wall the next vertices lie, and which cast part they are of (`weatheredConcrete.ts`) */
  below = 0;
  part: number = CAST.channel;
  private paint: readonly number[] = METAL.galvanised;
  private packed = packed(METAL.galvanised);
  private readonly lensNow = [0, 0, 0, 0.1, 0.1];
  private lensAxis: THREE.Vector3 | null = null;

  constructor(kind: 'plain' | 'wall' | 'metal' | 'tint' | 'lens' = 'plain') {
    this.wear = kind === 'wall' ? new Stream(2) : null;
    this.tint = kind === 'plain' || kind === 'wall' ? null : kind === 'metal' ? new Stream(4, Uint8Array) : new Stream(3);
    this.pbr = kind === 'metal' ? new Stream(2, Uint16Array) : null;
    this.lensAt = kind === 'lens' ? new Stream(3) : null;
    this.lensSize = kind === 'lens' ? new Stream(2) : null;
  }

  /**
   * The lens the next vertices belong to: its middle and its width and height (m), and the way its faces look
   * (either way along `axis`): their normals are set to it, because a lens returns light by the cube corners behind
   * its flat face, not by the rounding of a model's rim (the delineator's lens is a dome whose normals stand 50° off
   * the road: its return to a car ahead of it was a tenth).
   */
  lens(at: THREE.Vector3, w: number, h: number, axis: THREE.Vector3 | null = null) {
    this.lensNow.splice(0, 5, at.x, at.y, at.z, w, h);
    this.lensAxis = axis ? (this.lensAxis ?? new THREE.Vector3()).copy(axis).normalize() : null;
    return this;
  }

  /** what the next vertices are made of: a name of `METAL`, or a colour */
  use(what: string | readonly [r: number, g: number, b: number] | readonly [r: number, g: number, b: number, metalness: number, roughness: number]) {
    this.paint = typeof what === 'string' ? (METAL[what] ?? METAL.galvanised) : [...what, 0, 0.5];
    if (this.pbr) this.packed = packed(this.paint);
    return this;
  }

  get count() {
    return this.pos.length / 3;
  }

  vertex(p: THREE.Vector3, n: THREE.Vector3, u = 0, v = 0, height = 1) {
    this.pos.push(p.x, p.y, p.z);
    const axis = this.lensAt ? this.lensAxis : null;
    if (axis) {
      const k = Math.sign(n.dot(axis)) || 1;
      this.nor.push(axis.x * k, axis.y * k, axis.z * k);
    } else this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.wear?.push(this.below, this.part);
    if (this.pbr) {
      // Both attributes occupy four bytes each, including the height in the spray zone (the first metre).
      const c = this.packed;
      this.tint!.push(c[0], c[1], c[2], Math.round(clamp(height, 0, 1) * 255));
      this.pbr.push(c[3], c[4]);
    } else this.tint?.push(this.paint[0], this.paint[1], this.paint[2]);
    const l = this.lensNow;
    this.lensAt?.push(l[0], l[1], l[2]);
    this.lensSize?.push(l[3], l[4]);
    return this.count - 1;
  }

  /** many vertices of one steel at once (each on its own costs four times as much): positions, normals, uv; the height is the positions' own `y` */
  steel(pos: Float32Array, nor: Float32Array, uv: Float32Array, y: ArrayLike<number>, rough: Float32Array | null) {
    const n = pos.length / 3, c = this.packed, [P, p] = this.pos.take(n), [N, q] = this.nor.take(n), [U, u] = this.uv.take(n), [T, t] = this.tint!.take(n), [R, r] = this.pbr!.take(n);
    P.set(pos, p), N.set(nor, q), U.set(uv, u);
    for (let v = 0; v < n; v++) {
      const i = t + 4 * v, j = r + 2 * v;
      T[i] = c[0], T[i + 1] = c[1], T[i + 2] = c[2], T[i + 3] = Math.round(clamp(y[3 * v + 1], 0, 1) * 255);
      R[j] = c[3], R[j + 1] = rough ? Math.round(rough[v] * 65535) : c[4];
    }
  }

  get metal() {
    return !!this.pbr;
  }

  /** the triangles of vertices written with `steel`, which begin at `first`; `flip`: their other side is the front */
  triangles(ix: ArrayLike<number>, first: number, flip: boolean) {
    const n = ix.length, b = flip ? 2 : 1, c = 3 - b;
    if (this.many.length < this.used + n) {
      const next = new Uint32Array(Math.max(2 * this.many.length, this.used + n));
      next.set(this.many);
      this.many = next;
    }
    for (let t = 0, o = this.used; t < n; t += 3, o += 3) this.many[o] = first + ix[t], this.many[o + 1] = first + ix[t + b], this.many[o + 2] = first + ix[t + c];
    this.used += n;
  }

  /** a flat quad a → b → c → d, counter-clockwise seen from its front; uv in metres from (u0, v0) */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0 = 0, v0 = 0) {
    _n.crossVectors(_a.subVectors(b, a), _b.subVectors(d, a)).normalize();
    const w = a.distanceTo(b), h = a.distanceTo(d);
    const i = this.vertex(a, _n, u0, v0);
    this.vertex(b, _n, u0 + w, v0);
    this.vertex(c, _n, u0 + w, v0 + h);
    this.vertex(d, _n, u0, v0 + h);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** the same quad, turned so that it faces away from the point `inside` */
  quadFrom(inside: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0 = 0, v0 = 0) {
    _n.crossVectors(_a.subVectors(b, a), _b.subVectors(d, a));
    _c.addVectors(a, c).multiplyScalar(0.5).sub(inside);
    if (_n.dot(_c) < 0) this.quad(b, a, d, c, u0, v0);
    else this.quad(a, b, c, d, u0, v0);
  }

  geometry() {
    if (!this.idx.length && !this.used) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.finish());
    g.setAttribute('normal', this.nor.finish());
    g.setAttribute('uv', this.uv.finish());
    if (this.tint) g.setAttribute('tint', this.tint.finish());
    if (this.pbr) g.setAttribute('pbr', this.pbr.finish());
    if (this.wear) g.setAttribute('wear', this.wear.finish());
    if (this.lensAt) g.setAttribute('lensAt', this.lensAt.finish());
    if (this.lensSize) g.setAttribute('lensSize', this.lensSize.finish());
    if (this.used) {
      const all = new (this.count > 65535 ? Uint32Array : Uint16Array)(this.used + this.idx.length);
      all.set(this.many.subarray(0, this.used)), all.set(this.idx, this.used);
      g.setIndex(new THREE.BufferAttribute(all, 1));
    } else g.setIndex(this.idx);
    return g;
  }
}

/** the places along the road a module's vertices stand at (its z, each once), and which of them each vertex has */
function stations(geo: THREE.BufferGeometry): { zs: number[]; of: Uint16Array } {
  let known = STATIONS.get(geo);
  if (!known) {
    const pos = geo.getAttribute('position'), zs: number[] = [], at = new Map<number, number>();
    const of = Uint16Array.from({ length: pos.count }, (_, v) => {
      const z = pos.getZ(v);
      if (!at.has(z)) at.set(z, zs.push(z) - 1);
      return at.get(z)!;
    });
    STATIONS.set(geo, (known = { zs, of }));
  }
  return known;
}
const STATIONS = new WeakMap<THREE.BufferGeometry, { zs: number[]; of: Uint16Array }>();

/** the ground beside the road (verge, the fill behind a wall): drawn with the terrain's material */
class GroundShape {
  readonly pos: number[] = [];
  readonly uv1: number[] = [];
  readonly surf: number[] = [];
  readonly idx: number[] = [];

  geometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv1', new THREE.Float32BufferAttribute(this.uv1, 2));
    g.setAttribute('surf', new THREE.BufferAttribute(Uint8Array.from(this.surf), 4, true));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export interface RoadsideOptions {
  /** the quality profile's surface detail (1–3) */
  detail: number;
  shadows: boolean;
  /** the terrain's material: the verge is the same ground */
  ground: THREE.Material;
  /** what grows at a place: [town 0..1, forest 0..1], as the terrain's own vertices say it */
  cover: (x: number, y: number, z: number) => [number, number];
  /** keep the ground strips (`Roadside.strips`) */
  strips?: boolean;
}

const CHUNK = 160;
/** the surface detail from which on the passes' walls carry their weather (`weatheredConcrete.ts`) */
const WEATHERED = 3;

/** every sample from a to b in steps, b always included */
function rowsOf(a: number, b: number, step = 2) {
  const rows: number[] = [];
  for (let i = a; i < b; i += step) rows.push(i);
  rows.push(b);
  return rows;
}

/** Match the asphalt's even stations on both sides of a verge or channel. */
function roadRows(a: number, b: number) {
  const rows = rowsOf(a + a % 2, b);
  if (rows[0] !== a) rows.unshift(a);
  return rows;
}

/** the stretches of a..b (inclusive) where `ok` holds */
function stretches(a: number, b: number, ok: (i: number) => boolean) {
  const out: [number, number][] = [];
  let start = -1;
  for (let i = a; i <= b; i++) {
    if (ok(i)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      out.push([start, i - 1]);
      start = -1;
    }
  }
  if (start >= 0) out.push([start, b]);
  return out;
}

export class Roadside {
  readonly barriers = new BarrierSurvey();

  /** Endpoints of a reflecting face. The reflected road uses the very same
   * position and grade as the steel or concrete swept along it. */
  face(s: number, side: number, out: number, bottom: number, top: number) {
    const p = this.at(s, side, out, bottom, this.p);
    return new THREE.Vector4(p.x, p.y, p.z, top - bottom);
  }

  readonly cast: Shape;
  readonly formed = new Shape();
  readonly block: Shape;
  readonly shotcrete: Shape;
  readonly net = new Shape();
  /** wire ropes, thinner than a pixel from some way off: ribbons that take the share of a pixel they cover (`wireMaterial.ts`) */
  readonly ropes: Cable[] = [];
  readonly reflector = new Shape('lens');
  /** reflecting tape on the rails of a hairpin (`railArrow`) */
  readonly tape = new Shape('tint');
  /** steel of the structures (bridge railings): one mesh for the course */
  readonly steelwork = new Shape('metal');
  /** the ground strips as they were laid, for what is sown on them (`nearGrass.ts`; only with `RoadsideOptions.strips`) */
  readonly strips: VergeStrip[] = [];
  private readonly ground = new GroundShape();
  private readonly chunks = new Map<number, { near: Shape; far: Shape }>();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  constructor(
    readonly track: Track,
    readonly terrain: TerrainData,
    readonly opts: RoadsideOptions,
  ) {
    const concrete = opts.detail >= WEATHERED ? 'wall' : 'plain';
    this.cast = new Shape(concrete);
    this.block = new Shape(concrete);
    this.shotcrete = new Shape(concrete);
  }

  // ------------------------------------------------------------------ frame
  /** the point `out` metres beyond the barrier line of a side (+1 right, −1 left) at track distance s, h above the road */
  at(s: number, side: number, out: number, h: number, target = new THREE.Vector3()) {
    this.track.pointAt(s, side * (this.track.widthAt(s) / 2 + SHOULDER + out), target);
    target.y += h;
    return target;
  }

  /** An odd end row must meet the straight chord between the asphalt's two even samples. */
  private stripPoint(s: number, side: number, out: number, h: number, p = new THREE.Vector3()) {
    if (out === 0 && h === 0 && s % 2 === 1 && s + 1 < this.track.count) {
      return this.at(s - 1, side, 0, 0, p).lerp(this.at(s + 1, side, 0, 0, this.q), 0.5);
    }
    return this.at(s, side, out, h, p);
  }

  /** the terrain's height above the road's edge line, `out` metres beyond the barrier */
  rise(s: number, side: number, out: number) {
    const p = this.at(s, side, out, 0, this.q);
    return this.terrain.heightAt(p.x, p.z) - p.y;
  }

  /** the steel of the stretch of road around s: its modelled parts, and their stand-in for the distance */
  steel(s: number) {
    const k = Math.floor(s / CHUNK);
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, (c = { near: new Shape('metal'), far: new Shape('metal') }));
    return c;
  }

  // ------------------------------------------------------------------ shapes
  /**
   * A profile swept along the samples `rows`: hard edges across (every segment of the profile has its own vertices),
   * smooth along the road. uv = (metres along, metres along the profile from v0).
   */
  sweep(shape: Shape, rows: number[], side: number, profileAt: Profile | ((i: number) => Profile), v0 = 0) {
    if (rows.length < 2) return;
    const profiles = typeof profileAt === 'function' ? rows.map(profileAt) : rows.map(() => profileAt);
    const pts: THREE.Vector3[][] = [], vs: number[][] = [];
    for (const [r, i] of rows.entries()) {
      const prof = profiles[r];
      const row: THREE.Vector3[] = [], v: number[] = [];
      let acc = v0;
      prof.forEach(([out, h], k) => {
        if (k > 0) acc += Math.hypot(out - prof[k - 1][0], h - prof[k - 1][1]);
        row.push(this.stripPoint(i, side, out, h));
        v.push(acc);
      });
      pts.push(row);
      vs.push(v);
    }
    const segs = pts[0].length - 1;
    const across = new THREE.Vector3(), along = new THREE.Vector3(), n = new THREE.Vector3();
    for (let k = 0; k < segs; k++) {
      const base = shape.count;
      for (let r = 0; r < rows.length; r++) {
        const r0 = Math.max(0, r - 1), r1 = Math.min(rows.length - 1, r + 1);
        across.subVectors(pts[r][k + 1], pts[r][k]);
        along.subVectors(pts[r1][k], pts[r0][k]).add(pts[r1][k + 1]).sub(pts[r0][k + 1]);
        if (side > 0) n.crossVectors(across, along);
        else n.crossVectors(along, across);
        if (n.lengthSq() < 1e-12) n.copy(UP);
        else n.normalize();
        shape.below = vs[r][segs] - vs[r][k];
        shape.vertex(pts[r][k], n, rows[r], vs[r][k], profiles[r][k][1]);
        shape.below = vs[r][segs] - vs[r][k + 1];
        shape.vertex(pts[r][k + 1], n, rows[r], vs[r][k + 1], profiles[r][k + 1][1]);
        if (r > 0) {
          const a0 = base + (r - 1) * 2, b0 = a0 + 1, c0 = base + r * 2, d0 = c0 + 1;
          if (side > 0) shape.idx.push(a0, b0, c0, b0, d0, c0);
          else shape.idx.push(a0, c0, b0, b0, c0, d0);
        }
      }
    }
    return pts;
  }

  /**
   * A box in the road's frame: from s0 to s1 along, out0 to out1 across, h0 to h1 high. `faces`: which to build, of
   * f (towards the road), b (away), s (start), e (end), t (top), u (underside).
   */
  box(shape: Shape, s0: number, s1: number, side: number, out0: number, out1: number, h0: number, h1: number, faces = 'fbsetu') {
    const c = (s: number, o: number, h: number) => this.at(s, side, o, h);
    const p000 = c(s0, out0, h0), p001 = c(s0, out0, h1), p010 = c(s0, out1, h0), p011 = c(s0, out1, h1);
    const p100 = c(s1, out0, h0), p101 = c(s1, out0, h1), p110 = c(s1, out1, h0), p111 = c(s1, out1, h1);
    const mid = c((s0 + s1) / 2, (out0 + out1) / 2, (h0 + h1) / 2);
    if (faces.includes('f')) shape.quadFrom(mid, p000, p100, p101, p001);
    if (faces.includes('b')) shape.quadFrom(mid, p010, p110, p111, p011);
    if (faces.includes('s')) shape.quadFrom(mid, p000, p010, p011, p001);
    if (faces.includes('e')) shape.quadFrom(mid, p100, p110, p111, p101);
    if (faces.includes('t')) shape.quadFrom(mid, p001, p101, p111, p011);
    if (faces.includes('u')) shape.quadFrom(mid, p000, p100, p110, p010);
  }

  /**
   * A module (render/roadsideModels.ts) stood on the road: its z runs along the road from s0 (`dz` −1: backwards, the
   * module mirrored), its x outwards from the line `base` metres beyond the barrier, its y up from `lift` above the
   * road. `sink` says which shape takes the triangles of a material (null: left out). `rail`: it is a length of the guardrail or its end,
   * which says in its uv where the bolts are (`SPAN`); `scuff`: how far the paint is off it, at z.
   */
  bake(part: Iterable<readonly [string, THREE.BufferGeometry]>, sink: (material: string) => Shape | null, s0: number, side: number, dz: 1 | -1, base: number | ((s: number) => number), lift: number | ((s: number) => number) = 0, rail?: 'length' | 'end', scuff?: (z: number) => number) {
    const code = (dz > 0 ? SPAN.on : SPAN.back) + (rail === 'end' ? SPAN.end : 0), rough = METAL.galvanised[4];
    const tr = this.track;
    const p = this.p, q = this.q, n = new THREE.Vector3();
    for (const [name, geo] of part) {
      const shape = sink(name);
      if (!shape) continue;
      if (name in METAL) shape.use(name);
      const beam = rail && name === 'galvanised';
      const pos = geo.getAttribute('position').array, nor = geo.getAttribute('normal').array, uv = geo.getAttribute('uv').array;
      const first = shape.count, { zs, of } = stations(geo);
      // Many vertices, few places along the road: what the road is like there is worked out once for each.
      const there = zs.map((z) => {
        const s = s0 + dz * z;
        this.track.pointAt(s, 0, p);
        this.track.pointAt(s, side, q).sub(p);
        const o = clamp(Math.round(s), 0, tr.count - 1) * 3;
        return {
          s, x: p.x, y: p.y, z: p.z, ax: q.x, ay: q.y, az: q.z, o,
          out: tr.widthAt(s) / 2 + SHOULDER + (typeof base === 'function' ? base(s) : base), up: typeof lift === 'function' ? lift(s) : lift,
          code: code + clamp(z, 0, 4), rough: beam && scuff ? rough + SCUFFED * scuff(z) : 0,
        };
      });
      const count = of.length, P = new Float32Array(3 * count), N = new Float32Array(3 * count), U = new Float32Array(2 * count);
      const R = beam && scuff ? new Float32Array(count) : null;
      for (let v = 0; v < count; v++) {
        const h = there[of[v]], i = 3 * v, j = 2 * v, out = h.out + pos[i], o = h.o;
        P[i] = h.x + out * h.ax, P[i + 1] = h.y + out * h.ay + h.up + pos[i + 1], P[i + 2] = h.z + out * h.az;
        const nx = nor[i] * side, ny = nor[i + 1], nz = nor[i + 2] * dz;
        // The post is plumb even on a banked descent. Inverse transpose of (right, world up, forward).
        const up = (ny - tr.right[o + 1] * nx - tr.fwd[o + 1] * nz) / tr.up[o + 1];
        const x = tr.right[o] * nx + tr.up[o] * up + tr.fwd[o] * nz, z = tr.right[o + 2] * nx + tr.up[o + 2] * up + tr.fwd[o + 2] * nz, l = Math.sqrt(x * x + ny * ny + z * z) || 1;
        N[i] = x / l, N[i + 1] = ny / l, N[i + 2] = z / l;
        U[j] = beam ? h.s : s0 + dz * uv[j], U[j + 1] = beam ? h.code : uv[j + 1];
        if (R) R[v] = h.rough;
      }
      if (shape.metal) shape.steel(P, N, U, pos, R);
      else for (let i = 0; i < count; i++) shape.vertex(p.fromArray(P, 3 * i), n.fromArray(N, 3 * i), U[2 * i], U[2 * i + 1], pos[3 * i + 1]);
      // (right, up, forward) is a left-handed frame: a module keeps its winding on the left side, forwards
      shape.triangles(geo.index!.array, first, side * dz > 0);
    }
  }

  /**
   * A strip of ground: per row the points across, each (out, h). It starts on what is built and ends under the
   * terrain, so no gap can open between the two. `wall`: it lies on top of a retaining wall.
   */
  groundStrip(rows: number[], side: number, profileAt: (i: number) => Profile, wall = false) {
    if (rows.length < 2) return;
    const g = this.ground, near = this.terrain.near, p = this.p;
    const base = g.pos.length / 3;
    const outs: number[] = [], at: number[] = [];
    let cols = 0;
    for (const i of rows) {
      const prof = profileAt(i);
      cols = prof.length;
      for (const [out, h] of prof) {
        this.stripPoint(i, side, out, h, p);
        g.pos.push(p.x, p.y, p.z);
        if (this.opts.strips) {
          outs.push(out);
          at.push(p.x, p.y, p.z);
        }
        g.uv1.push(((p.x - near.x0) / near.cell + 0.5) / near.nx, ((p.z - near.z0) / near.cell + 0.5) / near.nz);
        const [urban, forest] = this.opts.cover(p.x, p.y, p.z);
        // (metres beyond the graded edge, which lies 0.6 m beyond the barrier line: see terrainMaterial.ts)
        g.surf.push(clamp((out - 0.6 + 2) / 34, 0, 1) * 255, 128, urban * 255, forest * 255);
      }
    }
    if (at.length) this.strips.push({ side, wall, rows, cols, out: new Float32Array(outs), at: new Float32Array(at) });
    for (let r = 1; r < rows.length; r++)
      for (let k = 0; k < cols - 1; k++) {
        const a0 = base + (r - 1) * cols + k, b0 = a0 + 1, c0 = base + r * cols + k, d0 = c0 + 1;
        if (side > 0) g.idx.push(a0, b0, c0, b0, d0, c0);
        else g.idx.push(a0, c0, b0, b0, c0, d0);
      }
  }

  // ------------------------------------------------------------------ meshes
  finish(group: THREE.Group, walls?: WallClearance) {
    const { shadows, detail } = this.opts;
    const near = group.getObjectByName('terrain-near');
    const keepRoot = near instanceof THREE.Mesh ? clearRoadbed(this.track, this.terrain.near, near.geometry) : undefined;
    // (nothing here glows by itself any more: the delineators' lenses return the headlights, `lensMaterial`)
    const nightEmissive: THREE.MeshStandardMaterial[] = [];
    const add = (shape: { geometry(): THREE.BufferGeometry | null }, mat: THREE.Material, name: string, cast = false) => {
      const geo = shape.geometry();
      if (!geo) return null;
      if (shape === this.block || shape === this.shotcrete) walls?.add(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      if (shape === this.formed || shape === this.block || shape === this.shotcrete || shape === this.net) ribbonBounds(mesh);
      mesh.castShadow = cast && shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const old = detail >= WEATHERED;
    add(this.cast, old ? weatheredConcrete('cast') : concreteMaterial('cast'), 'roadside-cast');
    add(this.formed, concreteMaterial('formed', { doubleSide: true }), 'roadside-formed', true);
    add(this.block, old ? weatheredConcrete('block') : concreteMaterial('block'), 'roadside-block');
    add(this.shotcrete, old ? weatheredConcrete('shotcrete') : concreteMaterial('shotcrete'), 'roadside-shotcrete');
    add(this.ground, this.opts.ground, 'roadside-verge');
    add(this.net, netMaterial(), 'roadside-net');
    if (this.ropes.length) {
      // (after the net, which they stand before)
      const ropes = cableMesh(this.ropes, wireMaterial({ steel: ROPE }));
      ropes.name = 'roadside-ropes';
      ropes.receiveShadow = true;
      group.add(ropes);
    }
    add(this.reflector, lensMaterial(), 'roadside-reflector');
    add(this.tape, tapeMaterial(), 'roadside-tape');
    const metal = metalMaterial();
    add(this.steelwork, metal, 'roadside-steelwork', true);
    const lods: SteelSection[] = [];
    for (const [k, c] of this.chunks) {
      const near = add(c.near, metal, `roadside-steel-${k}`, true), far = add(c.far, metal, `roadside-steel-far-${k}`);
      const ref = near ?? far;
      if (!ref) continue;
      ref.geometry.computeBoundingSphere();
      const sphere = ref.geometry.boundingSphere!;
      if (near) near.visible = false;
      lods.push({ near, far, centre: sphere.center.clone(), radius: sphere.radius });
    }
    return { nightEmissive, keepRoot, update: steelUpdate(lods, detail >= 2 ? 150 : 100) };
  }
}

interface SteelSection {
  near: THREE.Mesh | null;
  far: THREE.Mesh | null;
  centre: THREE.Vector3;
  radius: number;
}

// Build the callback outside finish(). An inner function shares the
// mesh builder's closure, retaining the entire Roadside and the scratch
// arrays behind every Shape for as long as the course is cached.
function steelUpdate(lods: SteelSection[], reach: number) {
  return (camera: THREE.Vector3) => {
    for (const l of lods) {
      const close = camera.distanceTo(l.centre) - l.radius < reach;
      if (l.near) l.near.visible = close;
      if (l.far) l.far.visible = !close || !l.near;
    }
  };
}

// ---------------------------------------------------------------------------------------------- the layout
// Run the inner lip down flush with the asphalt. Raising it left a 6 mm slot into the drain.
const GUTTER: Profile = [[0, 0], [0.14, 0.006], [0.14, -0.3], [0.64, -0.3], [0.64, 0.012], [0.78, 0.012]];
const GUTTER_TO_WALL: Profile = [[0.78, 0.012], [1.04, 0.02]];
/** a zinc-coated wire rope after some years in the weather */
const ROPE = [0.3, 0.315, 0.315, 0.35, 0.5] as const;
/**
 * The rockfall fence (m), type RF-7 of Tokyo Rope's catalogue: 2 m high, a post every 3 m, seven ropes of 18 mm behind the middle posts and
 * through the end posts, and the 4 mm wires the net hangs on. The posts, spacers and the net are models (tools/blender/roadside/roadside_kit.py).
 */
export const FENCE = { bay: 3, most: 16, ropes: 7, first: 0.1, pitch: 0.3, behind: 0.109, thick: 0.018, net: 0.121, wires: [0.02, 1.97] } as const;
/** where a wall's face starts, and how far it leans back per metre of height (1 : 0.3) */
const WALL_FOOT = 0.95, BATTER = 0.3;
/** tufts of grass in a square metre of a cutting's face, at the places where they stand thickest (`sowFaces`, `nearGrass.ts`) */
const TUFTS: Record<SlopeWork, number> = { block: 0.3, cast: 0.1, mortar: 0.35, frame: 0.3, planted: 3.4, net: 0.6 };

/**
 * Even with every vertex of the roadbed buried, a 4 m grid diagonal can run up through the gutter and
 * well onto the asphalt. Split those triangles just behind the battered wall, with a vertical return
 * to the bed. Keep the outside on the original triangle (including its shading and the roots standing
 * on it). Only the drawn grid changes, never the heights used for the walls, shadows or camera.
 */
export function clearRoadbed(track: Track, grid: TerrainData['near'], geo: THREE.BufferGeometry) {
  if (!grid.edgeDist || !grid.roadDist || !geo.index) return;
  const { heights, edgeDist, x0, z0, nx, cell } = grid, count = heights.length;
  const pos = geo.getAttribute('position'), index = geo.index.array;
  // The plain wall starts at WALL_FOOT 40 cm below grade and leans 0.35 m per metre.
  // edgeDist starts 0.6 m outside the shoulder. Leave a small margin on bends.
  const plain = geo.hasAttribute('color'), batter = plain ? 0.35 : BATTER;
  const offset = WALL_FOOT - 0.6 + (plain ? 0.4 * batter + 0.03 : 0.08);
  const distance = edgeDist.slice(), grade = new Float32Array(count).fill(NaN);
  // Walk the road once. Evaluate the local plane at each nearby grid vertex from its closest sample.
  for (let k = 0; k < track.count; k++) {
    const o = k * 3, x = track.pos[o], z = track.pos[o + 2];
    const reach = Math.ceil((track.width[k] / 2 + 1.2) / cell + 2);
    const cx = Math.round((x - x0) / cell), cz = Math.round((z - z0) / cell);
    for (let j = cz - reach; j <= cz + reach; j++) for (let i = j * nx + cx - reach; i <= j * nx + cx + reach; i++) {
      if (Math.abs(edgeDist[i]) > 2 * cell) continue;
      const dx = pos.getX(i) - x, dz = pos.getZ(i) - z, d = grid.roadDist[i];
      // The survey stores the nearest horizontal distance as a float, including at hairpins.
      if (Math.fround(Math.sqrt(dx * dx + dz * dz)) !== d) continue;
      grade[i] = track.pos[o + 1] - (dx * track.up[o] + dz * track.up[o + 2]) / track.up[o + 1];
      distance[i] = edgeDist[i] - (offset + batter * Math.max(0, heights[i] - grade[i]));
    }
  }
  // Beyond the course's ends the road goes on without walls or drains (`track/roadEnds.ts`): its banks keep their slope. (Cut like the others they stood
  // as a striped paling across the road behind the garage's car.)
  for (const [k, way] of [[0, -1], [track.count - 1, 1]]) {
    const o = k * 3, x = track.pos[o], z = track.pos[o + 2], reach = Math.ceil((track.width[k] / 2 + 1.2) / cell + 3);
    const cx = Math.round((x - x0) / cell), cz = Math.round((z - z0) / cell);
    for (let j = Math.max(0, cz - reach); j <= Math.min(grid.nz - 1, cz + reach); j++) for (let i = Math.max(0, cx - reach); i <= Math.min(nx - 1, cx + reach); i++) {
      const v = j * nx + i, out = way * ((pos.getX(v) - x) * track.fwd[o] + (pos.getZ(v) - z) * track.fwd[o + 2]);
      if (out > 0 && !Number.isNaN(grade[v])) distance[v] = Math.max(cell, distance[v]);
    }
  }
  for (let i = 0; i < count; i++) if (Number.isNaN(grade[i])) {
    grade[i] = heights[i];
    if (distance[i] > -2 * cell) distance[i] = Math.max(distance[i], cell);
  }

  // Both faces of a crossed edge must use exactly the same vertices, even where a cut runs out.
  type Cut = { a: number; b: number; t: number; drop: number; top: number; bed: number };
  const edges = new Map<number, Cut>(), added: Cut[] = [];
  // The bottom is 30 cm below the edge. Keep at least 5 cm under it, cutting to 10 cm where needed.
  const cut = (a: number, b: number) => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    let e = edges.get(key);
    if (!e) {
      const t = distance[a] / (distance[a] - distance[b]);
      const drop = lerp(heights[a] - grade[a], heights[b] - grade[b], t) + 0.4;
      e = { a, b, t, drop: drop > 0.05 ? drop : 0, top: -1, bed: -1 };
      edges.set(key, e);
    }
    return e;
  };
  const use = (e: Cut) => {
    if (e.top >= 0) return;
    e.top = e.bed = count + added.length;
    added.push(e);
    if (e.drop) {
      e.bed++;
      added.push(e);
    }
  };
  const faces: { i: number; a: number; b: number; c: number; l: Cut; r: Cut }[] = [];
  for (let i = 0; i < index.length; i += 3) {
    let a = index[i], b = index[i + 1], c = index[i + 2];
    const x = distance[a] < 0, y = distance[b] < 0, z = distance[c] < 0;
    if (x === y && y === z) continue;
    // Rotate the lone corner to a, preserving winding.
    if (x === y) [a, b, c] = [c, a, b];
    else if (x === z) [a, b, c] = [b, c, a];
    const l = cut(a, b), r = cut(a, c);
    if (l.drop || r.drop) {
      use(l);
      use(r);
    }
    faces.push({ i, a, b, c, l, r });
  }
  if (!added.length) return;
  const extra: number[] = [], excavated = new Set<number>();
  for (const { i, a, b, c, l, r } of faces) {
    if (l.top < 0 && r.top < 0) continue;
    if (l.drop || r.drop) excavated.add(i);
    const inside = distance[a] < 0;
    const u = inside ? l.bed : l.top, v = inside ? r.bed : r.top;
    const m = inside ? l.top : l.bed, n = inside ? r.top : r.bed;
    index[i] = a;
    index[i + 1] = u < 0 ? b : u;
    index[i + 2] = v < 0 ? c : v;
    if (m >= 0) extra.push(m, b, c);
    if (n >= 0) extra.push(m < 0 ? b : m, c, n);
    if (u !== m) extra.push(u, m, n);
    if (v !== n) extra.push(u, n, v);
  }
  const triangles = new Uint32Array(index.length + extra.length);
  triangles.set(index);
  triangles.set(extra, index.length);
  geo.setIndex(new THREE.BufferAttribute(triangles, 1));
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const size = attr.itemSize, length = size * (count + added.length);
    const values = attr.array instanceof Uint8Array ? new Uint8Array(length) : new Float32Array(length);
    values.set(attr.array);
    let at = count;
    for (const { a, b, t, drop, bed } of added) {
      for (let k = 0; k < size; k++) values[at * size + k] = lerp(attr.array[a * size + k], attr.array[b * size + k], t);
      if (name === 'position' && at === bed) values[at * size + 1] -= drop;
      at++;
    }
    geo.setAttribute(name, new THREE.BufferAttribute(values, size, attr.normalized));
  }

  // Test the original triangle (same diagonal as rootingPoint) after planting. Dropping a tuft during
  // planting would change every subsequent random draw. Keep everything outside the actual excavation.
  return ({ x, z }: { x: number; z: number }) => {
    const u = (x - x0) / cell, v = (z - z0) / cell, i = Math.floor(u), j = Math.floor(v);
    const fx = u - i, fz = v - j, lower = fx + fz <= 1;
    if (!excavated.has(6 * (j * (nx - 1) + i) + (lower ? 0 : 3))) return true;
    const a = j * nx + i, b = distance[a + 1], c = distance[a + nx];
    return lower
      ? distance[a] * (1 - fx - fz) + b * fx + c * fz >= 0
      : distance[a + nx + 1] * (fx + fz - 1) + b * (1 - fz) + c * (1 - fx) >= 0;
  };
}

// the guardrail's line (the beam's crests stand 0.11 m in front of it, just behind the barrier line, the posts' middle 0.03 m behind it)
const RAIL = 0.13;
/** how far the module that ends a guardrail reaches past the last full length: half a length to its post, half a metre of end plate */
const RAIL_END = 2.5;
/** how far the paint is off a dented length at z: `guardrail_dent.py` has its dent there */
const scraped = (z: number) => Math.max(0, 1 - ((z - 3.02) / 0.8) ** 2);
const AMBER = [1, 0.42, 0.04] as const, WHITE = [0.9, 0.9, 0.84] as const;

export function townEntrance(track: Track, side: number, s: number) {
  if (track.design.id !== 'kirifuri-lakeside') return false;
  const access = (side === KIRIFURI_TOWN.access.side ? KIRIFURI_TOWN : KIRIFURI_F1).access;
  // One metre of shoulder begins here. Leave a 10 m mouth for the apron in townStreets.
  return s >= access.s - 5 && s < access.s + 5;
}

/** The drinks machines at a pass' start (`tougeStructures.ts` `vendingSite`): the middle of the first of the three, and the metres of the
 * road where the rail leaves them open. On a ridge both sides have one, and it shut the machines off from who wants a drink. */
export const MACHINES = { at: 12, from: 10, to: 17 };
export const machinesSide = (right: { valley: ArrayLike<number> }) => right.valley[MACHINES.at] ? -1 : 1;

/** Expose the plinth on the uphill side too. The horizontal slab covers
 * 0.4 m along the road and up to 0.53 m across from the pole axis. */
export const lampRise = (track: Track, s: number) => track.zone[s] === 'bridge' ? 0
  : 0.055 + 0.4 * Math.abs(track.fwd[s * 3 + 1]) + 0.53 * Math.abs(track.right[s * 3 + 1]);

/** Level seats in the lamp models' own frames. The GLB bearing face is
 * 596 mm square with a 12 mm bevel up to the 620 mm plate. */
export function lampFootings(shape: Shape, track: Track, sides: Sides, bases: readonly LampBase[], detailed: boolean) {
  for (const { s, side, position: p } of bases) {
    const out = p.clone().sub(track.getPos(s)).setY(0);
    const lateral = out.length();
    out.normalize();
    const ring = (y: number, x0: number, x1: number, z: number) => {
      const at = (a: number, b: number) => new THREE.Vector3(p.x + out.x * a - out.z * b, p.y + y, p.z + out.z * a + out.x * b);
      return [at(x0, -z), at(x1, -z), at(x1, z), at(x0, z)];
    };
    const rings: THREE.Vector3[][] = [];
    if (track.zone[s] === 'bridge') {
      // Cast the regular posts into the parapet above the rail. The outer
      // post stands only 20 mm inside the deck edge. Corbel it back onto the slab.
      const outer = lateral > track.width[s] / 2 + SHOULDER + 0.45;
      const top = outer ? 0.37 : 1.28;
      if (outer) rings.push(ring(-0.44, -0.60, 0, 0.36));
      rings.push(ring(outer ? -0.06 : -0.44, -0.30, 0.30, 0.36),
        ring(top - 0.035, -0.30, 0.30, 0.36), ring(top, -0.265, 0.265, 0.325));
    } else {
      const valley = (side > 0 ? sides.right : sides.left).valley;
      // The gutter ends at the first station of the next verge. Cross its
      // open channel with a slab on both lips, from out 0.07 to 0.98.
      const span = detailed && !(valley[s] && valley[s - 1]);
      // Low omits the fill strip above the coarse terrain.
      const depth = lampRise(track, s) + (span ? 0.14 : detailed ? 0.22 : 2.5);
      const seat = (y: number, bevel = 0) => ring(y, (span ? -0.53 : -0.38) + bevel, 0.38 - bevel, 0.4 - bevel);
      // Leave the underside at the old elevation, clear of the bottom of the drain.
      rings.push(seat(0.003 - depth), seat(-0.015), seat(0.003, 0.018));
      if (span) {
        const q = rings[0];
        shape.quad(q[0], q[1], q[2], q[3], s);
      }
    }
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1], b = rings[k];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        shape.quad(a[j], a[i], b[i], b[j], s, a[i].y - p.y);
      }
    }
    const top = rings[rings.length - 1];
    shape.quad(top[0], top[3], top[2], top[1], s);
  }
}

/** The face of a guardrail's folded beam (`tools/blender/roadside/roadside_kit.py`), from edge to edge: m from the rail's line, m over the road. */
const FOLD: Profile = [[-0.068, 0.425], [-0.106, 0.458], [-0.11, 0.467], [-0.11, 0.521], [-0.106, 0.53], [-0.067, 0.564], [-0.062, 0.573],
  [-0.062, 0.627], [-0.067, 0.636], [-0.106, 0.67], [-0.11, 0.679], [-0.11, 0.733], [-0.106, 0.742], [-0.068, 0.775]];
const TAPE = { red: [0.42, 0.018, 0.015], yellow: [0.72, 0.42, 0.02] } as const;

/** how a rail hangs: metres outwards and up from where the plan has it, at a place along the road */
interface Hang {
  out: (s: number) => number;
  up: (s: number) => number;
  /** 0 to 1, the luck of the k-th length: the lower, the sooner somebody has run into it */
  luck: (k: number) => number;
}

/**
 * No rail stands as it was drawn. Every post has been driven in, pushed and set right on its own: up to 18 mm outwards (never towards the
 * traffic) and 12 mm up or down from its neighbours, and the beams run straight from one to the next. `first`: where a post stands.
 */
function settled(first: number, side: number): Hang {
  const own = (k: number, a: number) => {
    const x = Math.sin((Math.round(first) + 4 * k) * 12.9898 + side * 4.7 + a) * 43758.5453;
    return x - Math.floor(x);
  };
  const between = (a: number, of: (r: number) => number) => (s: number) => {
    const k = Math.floor((s - first) / 4);
    return lerp(of(own(k, a)), of(own(k + 1, a)), (s - first) / 4 - k);
  };
  return { out: between(0, (r) => 0.018 * r), up: between(1.7, (r) => 0.024 * (r - 0.5)), luck: (k) => own(k, 3.1) };
}

/** An arrow of reflecting tape (red, yellow, red) stuck over the folds of the rail's length that begins at `s`, pointing on along the road. */
function railArrow(rs: Roadside, s: number, side: number, fade: number, hang: Hang) {
  // (all in the first metre of the length: there the beam is straight, and in a hairpin a centimetre nearer than the road's own line)
  const begins = 0.65, reach = 0.13, half = 0.145, wide = 0.075;
  // (on the two waves and the valley between them, not on the slopes that run out to the edges)
  const face = FOLD.slice(1, -1), { out, up } = hang;
  const at = (k: number, along: number) => {
    const [a, b] = [s, s + 1].map((q) => rs.at(q, side, RAIL + out(q) + face[k][0] - 0.008, up(q) + face[k][1]));
    return a.lerp(b, begins + along + reach * (1 - Math.abs(face[k][1] - 0.6) / half));
  };
  const inside = rs.at(s + begins, side, RAIL + 0.3, 0.6);
  (['red', 'yellow', 'red'] as const).forEach((name, i) => {
    const [r, g, b] = TAPE[name], from = (i - 2) * wide, to = from + wide;
    rs.tape.use([r * fade, g * fade, b * fade]);
    for (let k = 1; k < face.length; k++) rs.tape.quadFrom(inside, at(k - 1, from), at(k - 1, to), at(k, to), at(k, from));
  });
}

/** Both the board and the reflector need the actual station, after the shift clear of a lamp. */
export function bendBoards(track: Track, bases: readonly LampBase[]) {
  return findCorners(track, 40).filter(c => c.start >= 30 && c.end <= track.count - 30).map(({ start, end, dir }) => {
    const n = clamp(Math.round((end - start) / 10), 2, 7);
    const stations = Array.from({ length: n }, (_, m) => {
      const s = Math.round(lerp(start, end, (m + 0.5) / n));
      return bases.some(b => b.s === s && b.side === dir) ? s - 1 : s;
    });
    return { dir, stations, warning: start - 45 };
  });
}

/** Lays the roadside of a mountain course into `rs`. */
export function layRoadside(rs: Roadside, sides: Sides, bases: readonly LampBase[] = [], walls?: WallClearance) {
  const { track } = rs;
  lampFootings(rs.cast, track, sides, bases, true);
  const n = track.count, last = n - 1;
  const bridge = new Uint8Array(n), shed = new Uint8Array(n);
  for (const [a, b] of track.zoneRanges('bridge')) for (let i = a; i <= b; i++) bridge[i] = 1;
  for (const [a, b] of track.zoneRanges('rockshed')) for (let i = a + 20; i <= b - 10; i++) shed[i] = 1;
  const parts = Object.fromEntries((['guardrail', 'guardrail_dent', 'guardrail_end', 'delineator', 'gutter_grate', 'rockfall_fence', 'rockfall_fence_end'] as RoadsideId[]).map((id) => [id, roadsidePart(id)])) as Record<RoadsideId, RoadsidePart | null>;
  const r = new THREE.Vector3(), t = new THREE.Vector3();
  // Keep the nominal stations except where a foundation occupies the strip.
  // A distance marker and a reflector can share a station on the left, so
  // pass them on opposite sides of the light, still on the same verge.
  const occupied = (s: number, side: number, half = 0) =>
    bases.some(b => b.side === side && Math.abs(b.s - s) < half + 0.56);

  const steelSink = (s: number, lensTint: readonly [number, number, number] = AMBER) => (material: string) => {
    if (material === 'reflector') return rs.reflector.use(lensTint);
    if (material === 'net') return rs.net;
    return rs.steel(s).near;
  };

  const bends = bendBoards(track, bases);
  // 視線誘導標: a 10 cm lens on each face, white on the road's left, orange on its right (the centre line's side)
  const delineator = (s: number, side: number, out: number) => {
    if (occupied(s, side) || bends.some(b => b.dir === side && b.stations.includes(s))) s -= 0.8;
    const tint = side > 0 ? AMBER : WHITE;
    // (the model's lenses are 0.985 m above its foot, on its axis)
    const h = rs.track.headingAt(s);
    rs.reflector.lens(rs.at(s, side, out, 0.985, t), 0.1, 0.1, r.set(Math.sin(h), 0, Math.cos(h)));
    if (parts.delineator) rs.bake(parts.delineator, steelSink(s, tint), s, side, 1, out);
    else {
      // no model: the lens alone
      rs.reflector.use(tint);
      rs.box(rs.reflector, s - 0.01, s + 0.01, side, out - 0.05, out + 0.05, 0.93, 1.03, 'se');
    }
  };

  const kmPost = (s: number, side: number, out: number) => {
    if (occupied(s, side)) s += 0.8;
    const steel = rs.steel(s).near;
    rs.box(steel.use('post_white'), s - 0.06, s + 0.06, side, out - 0.06, out + 0.06, -0.1, 0.42, 'fbse');
    rs.box(steel.use('blue'), s - 0.06, s + 0.06, side, out - 0.06, out + 0.06, 0.42, 0.52, 'fbset');
  };

  // -------------------------------------------------------------- valley side
  // the rails outside a hairpin carry arrows of tape, one to a beam (ガードレール用の矢羽根): some have faded, a few have come off
  const arrows = rs.opts.detail >= WEATHERED ? findCorners(track, 40).filter((c) => c.kind === 'hairpin') : [];
  // one length in fifty bears the mark of a car, outside a tight bend one in eight
  const struck = (s: number, side: number) => 0.02 + Math.min(0.1, 4 * Math.max(0, track.curvature[Math.round(s) + 2] * side));
  const guardrail = (a: number, b: number, side: number) => {
    const spans = Math.floor((b - a - 2 * RAIL_END - 0.2) / 4);
    if (spans < 0) return;
    const s0 = (a + b) / 2 - spans * 2, s1 = s0 + spans * 4;
    const hang = settled(s0 + 2, side), out = (s: number) => RAIL + hang.out(s);
    rs.barriers.run(s0 - RAIL_END, s1 + RAIL_END, 0.61, (s) => rs.face(s, side, RAIL - 0.09, 0.425, 0.775));
    // The beams are lapped in the traffic's direction, so that no edge looks at what comes: on the right that is the other way.
    const way = side < 0 ? 1 : -1;
    // the stand-in for the distance (and for a model that did not load): the beam's face and a flat post
    const plain = (far: Shape, from: number, to: number, post: number) => {
      far.use('galvanised');
      const beam = (s: number): Profile => [0, 2, 3, 6, 7, 10, 11, 13].map((k) => [out(s) + FOLD[k][0], hang.up(s) + FOLD[k][1]]);
      rs.sweep(far, [from, to], side, (r) => beam(r ? to : from));
      rs.box(far, post - 0.057, post + 0.057, side, out(post) - 0.027, out(post) + 0.087, -0.2, 0.71 + hang.up(post), 'fse');
    };
    for (let k = 0; k < spans; k++) {
      const s = s0 + k * 4;
      const steel = rs.steel(s);
      const arrow = arrows.some((c) => c.dir === side && s >= c.start - 6 && s + 4 <= c.end + 10), dent = !arrow && hang.luck(k) < struck(s, side) ? parts.guardrail_dent : null;
      if (parts.guardrail) rs.bake(dent ?? parts.guardrail, steelSink(s), way > 0 ? s : s + 4, side, way, out, hang.up, 'length', dent ? scraped : undefined);
      plain(parts.guardrail ? steel.far : steel.near, s, s + 4, s + 2);
      const luck = (Math.floor(s) * 0.6180339887) % 1;
      if (luck > 0.07 && arrow) railArrow(rs, s, side, 0.62 + 0.38 * luck, hang);
    }
    for (const [s, dz] of [[s0, -1], [s1, 1]] as const) {
      if (parts.guardrail_end) rs.bake(parts.guardrail_end, steelSink(s), s, side, dz, out, hang.up, 'end');
      plain(parts.guardrail_end ? rs.steel(s).far : rs.steel(s).near, Math.min(s, s + dz * RAIL_END), Math.max(s, s + dz * RAIL_END), s + dz * 2);
    }
  };

  const valleyVerge = (i: number, side: number): Profile => {
    const g1 = rs.rise(i, side, 1.3), g2 = rs.rise(i, side, 2.3), g3 = rs.rise(i, side, 3.6);
    return [[0, 0], [0.6, -0.03], [1.3, Math.max(g1 + 0.06, -0.16)], [2.3, Math.max(g2 + 0.06, -0.7)], [3.6, g3 - 0.45]];
  };
  const wallFill = (i: number, side: number, o: number, h: number): Profile => [
    [o + 0.3, h + 0.16], [o + 1.1, Math.max(rs.rise(i, side, o + 1.1) + 0.06, h - 0.25)], [o + 2.4, rs.rise(i, side, o + 2.4) - 0.45],
  ];
  const mountainVerge = (i: number, side: number, atWall = false): Profile => {
    // Share the bank behind the last coping stone. The adjoining shoulder otherwise
    // ends below the fill and leaves its underside open, even with the end face closed.
    if (atWall) return [[0.78, 0.012], ...wallFill(i, side, WALL_FOOT + 0.3 * BATTER, 0.3)];
    const g1 = rs.rise(i, side, 1.5), g2 = rs.rise(i, side, 2.6), g3 = rs.rise(i, side, 3.9);
    return [[0.78, 0.012], [1.5, Math.max(g1 + 0.06, 0.04)], [2.6, Math.max(g2 + 0.06, 0.02)], [3.9, g3 - 0.45]];
  };

  const valleyRun = (a: number, b: number, side: number) => {
    for (const [a2, b2] of stretches(a, b, (i) => !bridge[i] && !townEntrance(track, side, i))) {
      // The last bridge sample is the joint. Start the fill there, keeping the steel at its own stations.
      const start = bridge[a2 - 1] ? a2 - 1 : a2;
      rs.groundStrip(roadRows(start, Math.min(b2 + 1, last)), side, (i) => valleyVerge(i, side));
      if (b2 - a2 < 6) continue;
      const shut = (i: number) => side !== machinesSide(sides.right) || i < MACHINES.from || i >= MACHINES.to;
      for (const [from, to] of stretches(a2, b2, shut)) guardrail(from, to, side);
      for (let s = Math.ceil((a2 + 2) / 20) * 20; s <= b2 - 2; s += 20) delineator(s, side, RAIL + 0.3);
    }
  };

  // ------------------------------------------------------------ mountain side
  const wall = (a: number, b: number, side: number, want: Float32Array, wantFrom: number) => {
    // the wall's height at each sample, run out at both ends
    const count = b - a + 1;
    const H = new Float32Array(count);
    for (let i = a; i <= b; i++) H[i - a] = lerp(0.3, Math.max(0.3, want[i - wantFrom]), smoothstep(0, 7, Math.min(i - a, b - i)));
    const hAt = (s: number) => {
      const f = clamp(s - a, 0, count - 1), i = Math.min(count - 2, Math.floor(f));
      return count < 2 ? H[0] : lerp(H[i], H[i + 1], f - i);
    };
    // What holds the slope, stretch by stretch (`slopeWorks.ts`)
    const works = slopeWorks(a, b, side, hAt, rs.opts.detail >= WEATHERED);
    // Put a section at every upright so the coping, slope and cross beams turn together in bends.
    const rows = roadRows(a, b);
    // The fence feet follow the straight segments of the coping. An omitted sample on the curved runout
    // could otherwise hold a shoe more than 10 cm above it.
    for (let i = 1; i < rows.length; i++) {
      const l = rows[i - 1] - a, r = rows[i] - a;
      if (r - l === 2) H[l + 1] = (H[l] + H[r]) / 2;
    }
    const topOut = (s: number) => WALL_FOOT + hAt(s) * BATTER;
    const len = Math.hypot(1, BATTER), nx = -1 / len, ny = BATTER / len;
    /** a point of the wall's plane `h` over the road, and `depth` metres before it */
    const face = (s: number, h: number, depth: number) => rs.at(s, side, WALL_FOOT + h * BATTER + nx * depth, h + ny * depth);
    /** how far the coping stands before the face (nothing where the rock runs up into the slope) */
    const lip = (work: SlopeWork) => (rough(work) ? 0 : work === 'frame' || work === 'planted' ? 0.22 : work === 'cast' ? 0.09 : 0.055);
    const rib: Profile = [[-0.16, -0.025], [-0.16, 0.145], [-0.13, 0.175], [0.13, 0.175], [0.16, 0.145], [0.16, -0.025]];
    /** an upright on the face, from under the road up into the coping. `wide`: times the frame's own */
    const upright = (i: number, prev: number, next: number, wide = 1) => {
      const h = hAt(i), inside = face(i, h / 2, 0);
      // Follow the coping's straight segments all the way into its underside, also where the wall runs out.
      const ends = rib.map(([ds, d]) => {
        ds *= wide;
        const cap = ds < 0 ? lerp(h, hAt(prev), ds / (prev - i)) : lerp(h, hAt(next), ds / (next - i));
        return [face(i + ds, -0.3, d), face(i + ds, cap + 0.02, d)];
      });
      for (let k = 1; k < ends.length; k++) {
        const [a0, a1] = ends[k - 1], [b0, b1] = ends[k];
        rs.cast.quadFrom(inside, a0, b0, b1, a1, i + rib[k - 1][0] * wide, -0.3 * len);
      }
    };
    /** the coping's end at station `s`, `dir` the way into the wall */
    const capEnd = (s: number, dir: number, edge: number) => {
      const h = hAt(s), o = topOut(s), inside = rs.at(s + dir, side, o, h);
      const at = (x: number, y: number) => rs.at(s, side, x, y);
      rs.cast.quadFrom(inside, at(edge, h), at(o + 0.3, h), at(o + 0.3, h + 0.13), at(edge, h + 0.13), s);
      rs.cast.quadFrom(inside, at(edge, h + 0.13), at(o + 0.3, h + 0.13), at(o + 0.3, h + 0.16), at(edge + 0.03, h + 0.16), s, 0.13);
    };
    for (const [k, slope] of works.entries()) {
      const { from, to, work } = slope, part = roadRows(from, to), out = lip(work);
      const bare = work === 'block' || work === 'cast';
      rs.barriers.run(from, to, bare ? 0.24 : work === 'net' || work === 'planted' ? 0.12 : 0.18, (s) =>
        rs.face(s, side, WALL_FOOT + Math.min(hAt(s) * 0.5, 1.2) * BATTER, 0, hAt(s)));
      if (rough(work)) hangRock(slope, side, hAt, topOut);
      else {
        const shape = work === 'block' ? rs.block : work === 'cast' ? rs.cast : rs.shotcrete;
        shape.part = work === 'cast' ? CAST.wall : work === 'planted' ? FACE.frame + 0.9 : FACE.frame + (slope.dice < 0.4 ? 0.12 * slope.dice : 0);
        const pts = rs.sweep(shape, part, side, (i) => [[WALL_FOOT - 0.35 * BATTER, -0.35], [topOut(i), hAt(i)]]);
        // (the poured wall lies in the mesh of the gutters and copings, which the plants' clearance does not look at)
        if (work === 'cast' && pts) walls?.addFace(pts);
        // the coping, and behind it the ground that meets the slope
        rs.cast.part = CAST.coping;
        rs.sweep(rs.cast, part, side, (i) => {
          const o = topOut(i), h = hAt(i), edge = o - out;
          return [[o, h], [edge, h], [edge, h + 0.13], [edge + 0.03, h + 0.16], [o + 0.3, h + 0.16]];
        });
        // (between two kinds the coping ends where the next one's stands further back, or has none)
        const before = works[k - 1], after = works[k + 1];
        if (before && lip(before.work) < out) capEnd(from, 1, topOut(from) - out);
        if (after && lip(after.work) < out) capEnd(to, -1, topOut(to) - out);
      }
      // what takes hold on it
      if (rs.opts.strips) {
        const points: number[] = [], up = 7;
        for (const s of part) for (let j = 0; j < up; j++) {
          const h = lerp(0.12, Math.max(0.2, hAt(s) - 0.12), j / (up - 1));
          points.push(...face(s, h, rough(work) ? lumps(slope, side, s, h, hAt(s)) : 0).toArray());
        }
        rs.strips.push({ side, wall: true, rows: part, cols: up, out: new Float32Array(points.length / 3), at: new Float32Array(points), face: TUFTS[work] });
      }
      // where one kind of work ends against the next stands a strip of concrete
      if (k > 0 && hAt(from) > 0.9) {
        rs.cast.part = CAST.frame;
        upright(from, rows[rows.indexOf(from) - 1] ?? from - 2, rows[rows.indexOf(from) + 1] ?? from + 2, 1.35);
      }
    }
    rs.groundStrip(rows, side, (i) => wallFill(i, side, topOut(i), hAt(i)), true);
    // Return the wall and its chamfered coping into the bank on the two exposed ends.
    for (const [s, dir, work] of [[a, 1, works[0].work], [b, -1, works[works.length - 1].work]] as const) {
      const h = hAt(s), o = topOut(s);
      const inside = rs.at(s + dir, side, o, h);
      const at = (x: number, y: number) => rs.at(s, side, x, y);
      const back = (y: number) => at(o + 0.3, y);
      rs.cast.part = CAST.coping;
      rs.cast.quadFrom(inside, at(WALL_FOOT - 0.35 * BATTER, -0.35), back(-0.35), back(h), at(o, h), s);
      capEnd(s, dir, o - lip(work));
    }
    // The verge starts at b. Extending this strip another metre buries its last section in the verge.
    rs.cast.part = CAST.channel;
    rs.sweep(rs.cast, rows, side, GUTTER_TO_WALL);

    // 法枠. A chamfer on each arris catches grazing light. The uprights stand proud of the cross beams
    // and the latter end inside the uprights, so the two faces never fight for depth at a joint.
    // An anchor cap on a splayed bearing plate at alternate intersections. Keep this small hardware in
    // the existing near steel mesh. It leaves the scene with the detailed fence and rail.
    const anchor = (s: number, h: number) => {
      const steel = rs.steel(s).near.use('grating');
      const inside = face(s, h, 0.13);
      const square = (r: number, d: number) => [face(s - r, h - r, d), face(s + r, h - r, d), face(s + r, h + r, d), face(s - r, h + r, d)];
      const back = square(0.11, 0.168), front = square(0.092, 0.203);
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        steel.quadFrom(inside, back[j], back[k], front[k], front[j], s, h);
      }
      steel.quadFrom(inside, front[0], front[1], front[2], front[3], s, h);
      steel.use('bare');
      const tip = face(s, h, 0.241);
      const normal = tip.clone().sub(inside).normalize();
      const c = steel.vertex(tip, normal, s, h);
      for (let j = 0; j < 6; j++) {
        const angle = -side * j * Math.PI / 3;
        const u = s + Math.cos(angle) * 0.053, v = h + Math.sin(angle) * 0.053;
        const p = face(u, v, 0.202);
        steel.vertex(p, p.clone().sub(inside).normalize(), u, v);
        steel.idx.push(c, c + 1 + j, c + 1 + (j + 1) % 6);
      }
    };
    rs.cast.part = CAST.frame;
    for (const { from: a1, to: b1, work, dice } of works) {
      if (work !== 'frame' && work !== 'planted') continue;
      for (const level of [1.3, 3.3, 5.3]) {
        for (const [a2, b2] of stretches(a1, b1, (i) => hAt(i) >= level + 0.5)) {
          const from = a2 + a2 % 2, to = b2 - b2 % 2;
          if (to <= from) continue;
          const beam: Profile = rib.map(([dh, d]) => {
            const h = level + dh / len, depth = d - 0.04;
            return [WALL_FOOT + h * BATTER + nx * depth, h + ny * depth];
          });
          rs.sweep(rs.cast, rowsOf(from, to), side, beam, level * len - 0.36);
          // (anchored only where the ground wanted it)
          if (dice > 0.45) for (let i = Math.ceil(from / 4) * 4; i <= to; i += 4) anchor(i, level);
        }
      }
      const part = roadRows(a1, b1);
      for (let j = 1; j < part.length - 1; j++) if (hAt(part[j]) >= 1.2) upright(part[j], part[j - 1], part[j + 1]);
    }
    rs.cast.part = CAST.channel;
    // a rockfall fence on the coping of the high stretches
    const fenced: { from: number; to: number; dice: number }[] = [];
    for (const { from, to, dice, fence } of works) {
      const last = fenced[fenced.length - 1];
      if (fence && last?.to === from) last.to = to;
      else if (fence) fenced.push({ from, to, dice });
    }
    for (const slope of fenced) for (const [a2, b2] of stretches(slope.from, slope.to, (i) => hAt(i) >= 3.3)) {
      const bays = Math.floor((b2 - a2 - 0.4) / FENCE.bay);
      if (bays < 3) continue;
      const s0 = (a2 + b2 - bays * FENCE.bay) / 2, half = FENCE.bay / 2;
      const base = (x: number) => topOut(x) + 0.13, lift = (x: number) => hAt(x) + 0.16;
      // one fence is painted, the next as it left the zinc bath
      const paint = (slope.dice * 7) % 1 < 0.5 ? 'brown' : 'zinc';
      const painted = (part: RoadsidePart | null) => part && [...part].map(([name, geo]) => [name === 'brown' || name === 'brace' ? paint : name, geo] as const);
      const bay = painted(parts.rockfall_fence), end = painted(parts.rockfall_fence_end);
      // (where one length of rope ends and the next begins, the post is braced on one side only)
      const plain = end?.filter((_, i) => [...parts.rockfall_fence_end!.keys()][i] !== 'brace');
      // the ropes are stretched over fifty metres at most, from one end post to the next
      const parted = Math.ceil(bays / FENCE.most), ends = new Set(Array.from({ length: parted + 1 }, (_, k) => Math.round((k * bays) / parted)));
      for (let k = 0; k <= bays; k++) {
        const s = s0 + k * FENCE.bay, last = ends.has(k), part = last ? end : bay;
        if (part) for (const way of last ? [-1, 1] as const : [1] as const) {
          if (last && k === (way < 0 ? bays : 0)) continue;
          rs.bake(way < 0 && k > 0 && plain ? plain : part, steelSink(s), s - way * half, side, way, base, lift);
        }
        const o = base(s), h = lift(s), w = last ? 0.0875 : 0.05, d = last ? 0.0875 : 0.1;
        rs.box((part ? rs.steel(s).far : rs.steel(s).near).use(paint), s - w, s + w, side, o - d, o + d, h, h + 2, 'fse');
      }
      const facing = rs.at(s0, side, 0, 0).sub(rs.at(s0, side, 1, 0));
      const line = (out: number, y: number) => Array.from({ length: 2 * bays + 1 }, (_, j) => {
        const s = s0 + j * half;
        return rs.at(s, side, base(s) + (ends.has(j / 2) ? 0 : out), lift(s) + y);
      });
      for (let k = 0; k < FENCE.ropes; k++) rs.ropes.push({ points: line(FENCE.behind, FENCE.first + k * FENCE.pitch), radius: FENCE.thick / 2, facing });
      for (const y of FENCE.wires) rs.ropes.push({ points: line(FENCE.net, y), radius: 0.002, facing });
    }
  };

  /**
   * A stretch of rock under a skin of mortar, or bare behind a net: the wall's plane pushed in and out (`lumps`), one vertex a
   * metre along and 0.55 m up, rolled over into the slope at the top. It has no coping. The mortar's drains stand out of it.
   */
  const hangRock = (slope: WorkedSlope, side: number, hAt: (s: number) => number, topOut: (s: number) => number) => {
    const { from, to, work } = slope, len = Math.hypot(1, BATTER);
    let top = 0;
    for (let s = from; s <= to; s++) top = Math.max(top, hAt(s));
    const up = Math.max(3, Math.ceil((top + 0.35) / 0.55)), count = to - from + 1, cols = up + 3;
    const off = (s: number, h: number) => lumps(slope, side, s, h, hAt(s));
    const point = (s: number, h: number, d: number) => rs.at(s, side, WALL_FOOT + h * BATTER - d / len, h + d * BATTER / len);
    const pts: THREE.Vector3[] = [], v: number[] = [];
    for (let s = from; s <= to; s++) {
      const H = hAt(s), o = topOut(s);
      for (let k = 0; k <= up; k++) {
        const h = lerp(-0.35, H, k / up);
        pts.push(point(s, h, off(s, h)));
        v.push((h + 0.35) * len);
      }
      const d = off(s, H);
      pts.push(rs.at(s, side, o + 0.07 - d * 0.6, H + 0.11), rs.at(s, side, o + 0.3, H + 0.16));
      v.push((H + 0.35) * len + 0.13, (H + 0.35) * len + 0.38);
    }
    const shape = rs.shotcrete, base = shape.count, across = new THREE.Vector3(), along = new THREE.Vector3(), n = new THREE.Vector3();
    shape.part = (work === 'net' ? FACE.rock : FACE.mortar) + slope.dice * 0.9;
    for (let r = 0; r < count; r++) for (let k = 0; k < cols; k++) {
      const i = r * cols + k;
      across.subVectors(pts[k < cols - 1 ? i + 1 : i], pts[k > 0 ? i - 1 : i]);
      along.subVectors(pts[r < count - 1 ? i + cols : i], pts[r > 0 ? i - cols : i]);
      if (side > 0) n.crossVectors(across, along);
      else n.crossVectors(along, across);
      shape.below = Math.max(0, (hAt(from + r) + 0.35) * len - v[i]);
      shape.vertex(pts[i], n.normalize(), from + r, v[i]);
      if (r === 0 || k === cols - 1) continue;
      const a0 = base + i - cols, b0 = a0 + 1, c0 = base + i, d0 = c0 + 1;
      if (side > 0) shape.idx.push(a0, b0, c0, b0, d0, c0);
      else shape.idx.push(a0, c0, b0, b0, c0, d0);
    }
    if (work === 'mortar') {
      // a pipe of 60 mm every two metres, a metre and a half apart in height, where the shader has their trails
      for (let s = from + 1 + from % 2; s < to; s += 2) for (let v = 1; v < (hAt(s) - 0.15) * len; v += 1.5) {
        const y = v / len - 0.35, d = off(s, y), steel = rs.steel(s).near.use([0.33, 0.33, 0.32]);
        const inside = point(s, y, d + 0.05), ring = (r: number, depth: number) => Array.from({ length: 5 }, (_, j) => point(s + Math.cos(j * 1.2566) * r, y + Math.sin(j * 1.2566) * r, d + depth));
        const back = ring(0.03, -0.04), front = ring(0.03, 0.11);
        for (let j = 0; j < 5; j++) steel.quadFrom(inside, back[j], back[(j + 1) % 5], front[(j + 1) % 5], front[j], s, y);
      }
      return;
    }
    // The net hangs from the slope's brow over the rock's highest places, and ends a hand over the gutter
    const net: THREE.Vector3[] = [], uv: [number, number][] = [], high = Math.max(2, Math.ceil(top / 1.1)), wide = high + 1;
    const stations = roadRows(from + 1, to - 1);
    const reach = (s: number, h: number) => {
      let d = -0.2;
      for (const ds of [-1, 0, 1]) for (const dh of [-0.5, 0, 0.5]) d = Math.max(d, off(clamp(s + ds, from, to), h + dh));
      return d + 0.06;
    };
    for (const s of stations) for (let k = 0; k <= high; k++) {
      const h = lerp(0.28, hAt(s) + 0.1, k / high);
      net.push(point(s, h, reach(s, h)));
      uv.push([s, h * len]);
    }
    const first = rs.net.count, face = new THREE.Vector3();
    face.subVectors(point(from, 1, 1), point(from, 1, 0)).normalize();
    net.forEach((p, i) => rs.net.vertex(p, face, uv[i][0], uv[i][1]));
    for (let r = 1; r < stations.length; r++) for (let k = 0; k < high; k++) {
      const a0 = first + (r - 1) * wide + k, c0 = first + r * wide + k;
      rs.net.idx.push(a0, a0 + 1, c0, a0 + 1, c0 + 1, c0);
    }
    // its ropes: upright ones every fourth metre, level ones every other row
    const rope = (points: THREE.Vector3[]) => rs.ropes.push({ points: points.map((p) => p.clone().addScaledVector(face, 0.02)), radius: FENCE.thick / 2, facing: face, tone: 0.5 });
    for (let r = 0; r < stations.length; r += 2) rope(net.slice(r * wide, (r + 1) * wide));
    for (let k = 0; k < high; k += 2) rope(stations.map((_, r) => net[r * wide + k]));
  };

  // On a cutting the coarse terrain can rise through the gutter. Place the basin a few metres either way
  // where its bottom clears the actual ground triangles (the same test as for a plant's roots).
  const grateFits = (s: number, side: number) => {
    if (occupied(s + 0.5, side, 0.5)) return false;
    for (let ds = 0; ds <= 1; ds += 0.25) for (const out of [0.14, 0.39, 0.64]) {
      const p = rs.at(s + ds, side, out, -0.055, t);
      if (rootingPoint(rs.terrain.near, p.x, p.z).y > p.y) return false;
    }
    return true;
  };
  const mountainRun = (a: number, b: number, side: number) => {
    for (const [a2, b2] of stretches(a, b, (i) => !bridge[i] && !townEntrance(track, side, i))) {
      // Keep the lip and the verge on the same chords, including a wall ending at an odd metre.
      const rows = new Set(roadRows(a2, Math.min(b2 + 1, last)));
      if (bridge[a2 - 1]) {
        rows.add(a2 - 1);
        rs.groundStrip([a2 - 1, a2], side, (i) => mountainVerge(i, side));
      }
      const join = (a: number, b: number) => {
        rows.add(a).add(b);
        return roadRows(a, b);
      };
      if (b2 - a2 >= 6) {
        // (the grating's model has its top 0.06 m above its origin)
        if (parts.gutter_grate) for (let s = Math.ceil((a2 + 3) / 24) * 24 + 7; s <= b2 - 3; s += 24) {
          const ds = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7].find((d) => s + d <= b2 - 2 && grateFits(s + d, side));
          if (ds !== undefined) rs.bake(parts.gutter_grate, steelSink(s + ds), s + ds, side, 1, 0.39, 0.012 - 0.06);
        }
        for (let s = Math.ceil((a2 + 2) / 40) * 40 + 20; s <= b2 - 2; s += 40) delineator(s, side, 0.71);
      }
      // under a rock shed its back wall stands behind the gutter
      for (const [a3, b3] of stretches(a2, b2, (i) => !!shed[i])) rs.sweep(rs.cast, join(a3, Math.min(b3 + 1, last)), side, GUTTER_TO_WALL);
      for (const [a3, b3] of stretches(a2, b2, (i) => !shed[i])) {
        // A wall where the road is cut into the slope: three quarters as high as the ground stands 6 m behind the
        // barrier line (the terrain's own cutting starts gently, the wall is what makes it steep; the ground behind
        // its top is filled in). On the inside of a hairpin there is no room for a high one.
        const raw = new Float32Array(b3 - a3 + 1), want = new Float32Array(b3 - a3 + 1);
        for (let i = a3; i <= b3; i++) {
          const k = track.curvature[i];
          const room = side * k < -1e-4 ? (0.7 * (1 / Math.abs(k) - track.width[i] / 2 - SHOULDER) - WALL_FOOT - 2.4) / BATTER : 99;
          raw[i - a3] = clamp(Math.min(rs.rise(i, side, 6) * 0.75, room), 0, 6.5);
        }
        for (let i = a3; i <= b3; i++) {
          let sum = 0, count = 0;
          for (let k = Math.max(a3, i - 4); k <= Math.min(b3, i + 4); k++, count++) sum += raw[k - a3];
          want[i - a3] = sum / count;
        }
        let from = a3;
        for (const [a4, b4] of stretches(a3, b3, (i) => want[i - a3] >= 1)) {
          if (b4 - a4 < 8) continue;
          wall(a4, b4, side, want, a3);
          if (a4 > from) rs.groundStrip(join(from, a4), side, (i) => mountainVerge(i, side, i === a4 || (from > a3 && i === from)));
          from = b4;
        }
        if (from < Math.min(b3 + 1, last)) rs.groundStrip(join(from, Math.min(b3 + 1, last)), side, (i) => mountainVerge(i, side, from > a3 && i === from));
      }
      const channel = [...rows].sort((l, r) => l - r);
      const pts = rs.sweep(rs.cast, channel, side, GUTTER);
      // Index only the hollow between the lips, with the same breaks and end rows as the cast concrete.
      if (walls && pts) for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        walls.addGutter(a[2], a[3], b[2], b[3], a[1].y - a[2].y, a[4].y - a[3].y);
      }
      // The adjoining fill has no underside. Return the channel to grade at both ends.
      if (channel.length > 1) for (const [s, dir] of [[channel[0], -1], [channel[channel.length - 1], 1]]) {
        const inside = rs.at(s, side, 0.39, -0.15).addScaledVector(track.getFwd(s), dir);
        const rim = (i: number) => rs.at(s, side, ...GUTTER[i]);
        rs.cast.quadFrom(inside, rim(1), rim(2), rim(3), rim(4), s);
      }
    }
  };

  if (rs.opts.detail >= WEATHERED) for (const s of studStations(track)) {
    // 道路鋲: a cast aluminium block, 15 cm square and as high as a finger is thick, an amber lens in each sloped face
    const mid = -(track.widthAt(s) / 2 + SHOULDER), c = (ds: number, o: number, h: number) => rs.at(s + ds, 1, mid + o, h);
    const steel = rs.steel(s).near.use('bare'), inside = c(0, 0, -0.02);
    const foot = [c(-0.075, -0.075, 0), c(-0.075, 0.075, 0), c(0.075, 0.075, 0), c(0.075, -0.075, 0)], top = [c(-0.045, -0.055, 0.027), c(-0.045, 0.055, 0.027), c(0.045, 0.055, 0.027), c(0.045, -0.055, 0.027)];
    for (let k = 0; k < 4; k++) steel.quadFrom(inside, foot[k], foot[(k + 1) % 4], top[(k + 1) % 4], top[k]);
    steel.quadFrom(inside, top[0], top[1], top[2], top[3]);
    const h = track.headingAt(s);
    rs.reflector.lens(rs.at(s, 1, mid, 0.014, t), 0.09, 0.016, r.set(Math.sin(h), 0, Math.cos(h))).use(AMBER);
    rs.box(rs.reflector, s - 0.0635, s + 0.0635, 1, mid - 0.045, mid + 0.045, 0.006, 0.022, 'se');
  }

  for (const [side, info] of [[1, sides.right], [-1, sides.left]] as const) {
    let start = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && info.valley[i] === info.valley[start]) continue;
      const a = start, b = i - 1;
      start = i;
      if (info.valley[a]) valleyRun(a, b, side);
      else mountainRun(a, b, side);
    }
    // a post every 200 m on the left
    if (side < 0) for (let s = 100; s < last - 10; s += 200) if (!bridge[s] && !shed[s]) kmPost(s, side, info.valley[s] ? RAIL + 0.42 : 0.71);
  }
}

// ---------------------------------------------------------------------------------------------- structures
/** where studs stand on the centre line (m along the course): every 5 m through a bend one cannot see round (道路鋲) */
export function studStations(track: Track): number[] {
  const out: number[] = [], sharp = (i: number) => Math.abs(track.curvature[clamp(i, 0, track.count - 1)]) > 1 / 75;
  for (let i = 10; i < track.count - 10; i += 5) if (sharp(i - 5) && sharp(i) && sharp(i + 5)) out.push(i);
  return out;
}

/** where the rock sheds' roofs stand over the road: from and to (m along the course; `layRocksheds`, the road's rain) */
export function roofSpans(track: Track): [number, number][] {
  return track.zoneRanges('rockshed').map(([a0, b0]) => [a0 + 20, b0 - 10] as [number, number]).filter(([a, b]) => b - a >= 8);
}

/**
 * The rock sheds (洞門): a roof slab from the mountain's wall to a row of columns on the valley side, cross beams
 * under it, a low wall between the columns. Returns where its ceiling lights hang (track sample and position) and
 * adds the roof's footprint to `covers` (TrackScenery's `SceneryResult.covers`).
 */
export function layRocksheds(rs: Roadside, sides: Sides, covers: number[]) {
  const { track } = rs;
  const roofH = 5.6;
  const lights: { s: number; position: THREE.Vector3 }[] = [];
  const p = new THREE.Vector3();
  for (const [a, b] of roofSpans(track)) {
    const mid = Math.round((a + b) / 2);
    const mountain = sides.right.valley[mid] ? -1 : 1;
    rs.barriers.run(a, b, 0.23, (s) => rs.face(s, mountain, 0.9, 0, roofH));
    rs.barriers.run(a, b, 0.23, (s) => rs.face(s, -mountain, 0.3, 0, 0.8));
    // the slab's valley edge, measured from the mountain side's barrier line
    const V = -(track.width[mid] + SHOULDER * 2 + 0.6);
    const rows = rowsOf(a, b);
    const slab: Profile = [[1.2, roofH + 0.9], [1.2, roofH], [V + 0.9, roofH], [V + 0.9, roofH - 0.55], [V, roofH - 0.55], [V, roofH + 0.9], [1.2, roofH + 0.9]];
    rs.sweep(rs.formed, rows, mountain, slab);
    rs.sweep(rs.formed, rows, mountain, [[0.9, -0.3], [0.9, roofH]]);
    // the portals: the slab's and the edge beam's end faces
    for (const [s, inward] of [[a, 1], [b, -1]] as const) {
      const inside = rs.at(s + inward, mountain, V / 2, roofH + 0.4);
      rs.formed.quadFrom(inside, rs.at(s, mountain, V, roofH), rs.at(s, mountain, 1.2, roofH), rs.at(s, mountain, 1.2, roofH + 0.9), rs.at(s, mountain, V, roofH + 0.9));
      rs.formed.quadFrom(inside, rs.at(s, mountain, V, roofH - 0.55), rs.at(s, mountain, V + 0.9, roofH - 0.55), rs.at(s, mountain, V + 0.9, roofH), rs.at(s, mountain, V, roofH));
    }
    // cross beams under the slab, columns under the edge beam, the low wall between them
    for (let i = a + 2; i <= b - 1; i += 5) {
      rs.box(rs.formed, i - 0.2, i + 0.2, mountain, V + 0.9, 0.9, roofH - 0.4, roofH, 'seu');
      rs.box(rs.formed, i - 0.3, i + 0.3, -mountain, 0.15, 0.75, -0.5, roofH - 0.55, 'fbse');
    }
    rs.sweep(rs.formed, rows, -mountain, [[0.3, -0.1], [0.3, 0.8], [0.6, 0.8], [0.6, -0.6]]);
    // the roof's footprint for the rain: quads every 6 m
    const edgeL = new THREE.Vector3(), edgeR = new THREE.Vector3();
    let prev: number[] | null = null;
    let previousLeft: THREE.Vector3 | undefined, previousRight: THREE.Vector3 | undefined;
    for (let i = a; ; i = Math.min(b, i + 6)) {
      const hw = track.width[i] / 2 + SHOULDER;
      track.pointAt(i, mountain * (hw + 1.2), edgeL);
      track.pointAt(i, mountain * (hw - (track.width[mid] + SHOULDER * 2 + 0.6)), edgeR);
      const row = [edgeL.x, edgeL.z, edgeR.x, edgeR.z, Math.max(edgeL.y, edgeR.y) + roofH + 0.9];
      if (prev) covers.push(prev[0], prev[1], prev[2], prev[3], row[2], row[3], row[0], row[1], Math.max(prev[4], row[4]));
      prev = row;
      edgeL.y += roofH;
      edgeR.y += roofH;
      if (previousLeft && previousRight) rs.barriers.deck(previousLeft, previousRight, edgeR, edgeL);
      previousLeft = edgeL.clone();
      previousRight = edgeR.clone();
      if (i === b) break;
    }
    for (let i = a + 6; i <= b; i += 14) {
      track.pointAt(i, 0, p);
      lights.push({ s: i, position: p.clone().setY(p.y + roofH - 0.15) });
    }
  }
  return lights;
}

/**
 * The bridges: a concrete parapet with a steel rail on each side, the deck's edge, two box girders, piers with a
 * cap beam down to the gorge. Returns where its lamps stand.
 */
export function layBridges(rs: Roadside, terrain: TerrainData) {
  const { track } = rs;
  const lights: { s: number; position: THREE.Vector3 }[] = [];
  const p = new THREE.Vector3();
  for (const [a, b] of track.zoneRanges('bridge')) {
    // The toe of the parapet shares the asphalt edge, including its even chords on a bend.
    const deckRows = roadRows(a, b), rows = rowsOf(a, b);
    const posts = new Map<number, number>();
    for (let i = a + 10; i <= b - 5; i += 32) {
      const side = posts.size % 2 ? 1 : -1;
      posts.set(i, side);
      track.pointAt(i, side * (track.width[i] / 2 + SHOULDER + 0.3), p);
      lights.push({ s: i, position: p.clone() });
    }
    for (const side of [1, -1]) {
      rs.sweep(rs.formed, deckRows, side, [[0, 0], [0.09, 0.28], [0.11, 0.92], [0.33, 0.92], [0.36, 0.25], [0.62, 0.22], [0.62, -0.5], [0.3, -0.62], [-0.9, -0.62], [-0.9, -2.2], [-2.7, -2.2], [-2.7, -0.62]]);
      rs.barriers.run(a, b, 0.26, (s) => rs.face(s, side, 0.085, 0, 0.92));
      // the rail on the parapet: a box tube on short posts
      rs.steelwork.use('bare');
      // Each tube ends inside the cast pier, clear of the embedded lamp shaft.
      const tube: Profile = [[0.17, 1.12], [0.17, 1.2], [0.27, 1.2], [0.27, 1.12], [0.17, 1.12]];
      let start = a;
      for (const [s, edge] of posts) if (side === edge) {
        rs.sweep(rs.steelwork, [start, ...rows.filter(i => i > start && i < s), s - 0.19], side, tube);
        start = s + 0.19;
      }
      rs.sweep(rs.steelwork, [start, ...rows.filter(i => i > start)], side, tube);
      for (let i = a + 1; i < b; i += 2) rs.box(rs.steelwork, i - 0.03, i + 0.03, side, 0.19, 0.25, 0.92, 1.12, 'fbse');
    }
    // the deck's underside between the girders
    rs.sweep(rs.formed, deckRows, 1, (i) => [[-2.7, -0.62], [-(track.width[i] + SHOULDER * 2 - 2.7), -0.62]]);
    // piers
    for (let i = a + 25; i < b - 10; i += 45) {
      track.pointAt(i, 0, p);
      const ground = terrain.heightAt(p.x, p.z);
      if (p.y - 2.2 - ground + 4 < 4) continue;
      const hw = track.width[i] / 2 + SHOULDER;
      rs.box(rs.formed, i - 1.1, i + 1.1, 1, -hw - 4.4, -hw + 4.4, -3.5, -2.2, 'fbseu');
      rs.box(rs.formed, i - 0.9, i + 0.9, 1, -hw - 2.4, -hw + 2.4, ground - 4 - p.y, -3.5, 'fbse');
    }
  }
  return lights;
}
