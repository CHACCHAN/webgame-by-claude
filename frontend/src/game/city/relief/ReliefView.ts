import * as THREE from 'three';
import { IndirectStorageBufferAttribute, MeshBasicNodeMaterial, MeshStandardNodeMaterial, StorageBufferAttribute, type ComputeNode, type NodeBuilder } from 'three/webgpu';
import {
  Fn, If, Loop, Return, abs, atomicAdd as atomicAddNode, atomicStore, atomicSub, cos, cross, dFdx, dFdy, dot, float, instanceIndex, int, inverseSqrt, length, max, min, mix, normalLocal, normalViewGeometry, positionPrevious, positionView, renderGroup, saturate, sin, smoothstep,
  sqrt, step, storage, texture, uint, uintBitsToFloat as floatOf, uniform, uniformArray, varyingProperty, vec2, vec3, vec4, vertexIndex,
} from 'three/tsl';
import { markChanged } from '../../fx/SpritePool';
import { lightTransmission } from '../../render/atmosphere';
import { citySky } from '../../render/cityLight';
import { grain } from '../../render/grain';
import { LAMP_GLINT } from '../../render/lampFieldNode';
import { probing } from '../../render/reflectionProbe';
import { CASTER_LAYER, REFLECTION_LAYER } from '../../render/viewLayers';
import { wetness } from '../../render/weather';
import { FACADE } from '../facade';
import { GALLERY } from '../fronts';
import { TILE } from '../format';
import { CORNER, FLAG, PIECE, UNIT, type ReliefFiles, type ReliefShapes } from './files';
import { NONE, PART, PARTS, PUT, SCALE, STAIN, STAIN_ROWS } from './parts';

/**
 * Draws what sticks out of the town's houses: some ten thousands of parts round the player, a hundred thousand triangles, in
 * three draw calls. The page keeps one long list of what stands where (`PUT` numbers each, written by the tiles' workers) and
 * does nothing for it from frame to frame: the graphics card goes through the list itself before the picture is drawn
 * (`cull`), leaves out what is out of sight, picks each part's level of detail by its distance and writes down which pieces
 * of which shape to draw:
 *  - what the eye sees; what throws a shadow or stands in the cars' mirror images (all round the eye, a level plainer);
 *  - the stains on the walls (`STAIN`): thin sheets that only darken what is behind them.
 * The corners come out of the shapes' table (`files.ts`) by their numbers. WebGPU only (WebGL 2 has no such passes): there, and
 * below quality ultra, the houses keep the plain parts that are built into their walls (`homes.ts`).
 */
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
// (three.js' types know neither of these by what comes out of them)
const uintBitsToFloat = floatOf as unknown as (v: N) => N, atomicAdd = atomicAddNode as unknown as (at: N, n: N) => N;

/** parts there can be at once; pieces in the picture, among what throws shadows; stains in the picture */
export const MOST_PARTS = 524288, MOST_SEEN = 65536, MOST_CAST = 49152, MOST_STAINS = 16384;
/** drawn after the houses' walls and what else stands: thousands of parts lie behind the next row of houses, and none of them is worked out then */
const AFTER_WALLS = -9.05;
/** m from a tile to where all its parts are in the list; further off only those that are seen from there */
const FULL = 200;
const LISTS = [MOST_SEEN, MOST_CAST, MOST_STAINS] as const, FIRST = [0, MOST_SEEN, MOST_SEEN + MOST_CAST] as const;
/** texels a part's facts take: the middle of its box and half its diagonal; its runs of pieces; the third run, how far it is seen, where its levels change */
const FACTS = 4;

/** live numbers for a probe: how far parts are seen against their own measure, how far off they throw shadows (m); how strong stains are; the wind in the washing (m) */
export const RELIEF = { reach: 1, cast: 55, stains: 1, wind: 0.035, show: 1 };

const WASHING = PARTS.indexOf('wash1'), BEDDING = PARTS.indexOf('futon');

const eyeAt = new THREE.Vector3(), eye: N = (uniform(eyeAt) as N).setGroup(renderGroup);
const clock: N = (uniform(0) as N).setGroup(renderGroup), clockWas: N = (uniform(0) as N).setGroup(renderGroup);
const live = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
const stainsNow = live(() => RELIEF.stains), windNow = live(() => RELIEF.wind), reachNow = live(() => RELIEF.reach);
const placeV: N = varyingProperty('vec4', 'vReliefPlace'), toneV: N = varyingProperty('vec4', 'vReliefTone'), kindV: N = varyingProperty('vec4', 'vReliefKind'), lampV: N = varyingProperty('vec3', 'vReliefLamp');

/** by part: where its near and its middle level end (m) */
export function levelsEnd(radius: number, far: number): [number, number] {
  return [Math.min(48, Math.max(13, 9 + radius * 17)), Math.min(far, Math.max(45, 20 + radius * 75))];
}

function facts(s: ReliefShapes): Float32Array {
  const a = new Float32Array(PARTS.length * FACTS * 4);
  for (let i = 0; i < PARTS.length; i++) {
    const [near, middle] = levelsEnd(s.hull[i][3], s.far[i]);
    a.set([...s.hull[i], ...s.runs[i].slice(0, 6), s.far[i], near, middle, 0, 0, 0], i * FACTS * 4);
  }
  return a;
}

export class ReliefView {
  readonly group = new THREE.Group();
  private readonly records: StorageBufferAttribute;
  private readonly array = new Uint32Array(MOST_PARTS * PUT).fill(NONE);
  private readonly passes: ComputeNode[];
  private readonly planes = Array.from({ length: 5 }, () => new THREE.Vector4());
  private readonly from: N = uniform(new THREE.Vector3());
  private readonly reach: N = uniform(1);
  private readonly cast: N = uniform(0);
  /** the last part of what hangs on the balconies that hangs there now (`WASHING` … `BEDDING`; less: nothing) */
  private readonly out: N = uniform(BEDDING);
  private readonly trash: { dispose(): void }[] = [];
  /** by tile: what its worker wrote and where it is (m); its first record, how many (none of them, those seen from far off, all) */
  private readonly tiles = new Map<string, { data: Uint32Array; afar: number; x: number; z: number }>();
  private readonly held = new Map<string, [number, number]>();
  private readonly stood = new THREE.Vector3(NaN, 0, 0);
  /** records in use, and how far down the list any are */
  count = 0;
  private end = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();

  constructor(files: ReliefFiles, { shadows, run }: { shadows: boolean; run: (passes: ComputeNode[]) => void }) {
    this.run = run;
    const { shapes } = files, picture = (b: ImageBitmap, space: THREE.ColorSpace) => {
      const t = new THREE.Texture(b as unknown as HTMLImageElement);
      (t.flipY = false), (t.colorSpace = space), (t.generateMipmaps = true), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.anisotropy = 8), (t.needsUpdate = true);
      this.trash.push(t);
      return t;
    };
    this.records = new StorageBufferAttribute(this.array, 4);
    const corners = new StorageBufferAttribute(shapes.table, CORNER), table = new StorageBufferAttribute(facts(shapes), 4), picks = new StorageBufferAttribute(new Uint32Array(FIRST[2] + MOST_STAINS), 1);
    const args = new IndirectStorageBufferAttribute(new Uint32Array([3 * PIECE, 0, 0, 0, 3 * PIECE, 0, 0, 0, 6, 0, 0, 0]), 1);
    const n = { records: 2 * MOST_PARTS, corners: corners.count, picks: picks.count };
    this.passes = this.cull({ records: storage(this.records, 'uvec4', n.records).toReadOnly(), table: storage(table, 'vec4', table.count).toReadOnly(), picks: storage(picks, 'uint', n.picks), args: (storage(args, 'uint', 12) as N).toAtomic() });
    // ---- what draws the lists
    const read = { records: storage(this.records, 'uvec4', n.records).toReadOnly() as N, corners: storage(corners, 'uvec4', n.corners).toReadOnly() as N, picks: storage(picks, 'uint', n.picks).toReadOnly() as N, table: storage(table, 'vec4', table.count).toReadOnly() as N };
    const pictures = [picture(files.colour, THREE.SRGBColorSpace), picture(files.surface, THREE.NoColorSpace)];
    this.group.name = 'relief';
    this.group.userData.buffers = [this.records, corners, table, picks, args]; // no geometry holds them: `freeBuffers` lets them go with the town (17 MB a stay)
    const put = (name: string, list: number, material: THREE.Material, order: number) => {
      const g = new THREE.BufferGeometry(), points = list === 2 ? 6 : 3 * PIECE;
      // (the corners' numbers are all they bring; the arrays are there for whoever counts them)
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3)), g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
      g.setIndirect(args, list * 16);
      const m = new THREE.Mesh(g, material);
      (m.name = name), (m.frustumCulled = false), (m.matrixAutoUpdate = false), (m.renderOrder = order);
      this.group.add(m);
      return m;
    };
    const seen = solid(place(read, 0), pictures), cast = solid(place(read, 1), pictures), stains = this.stains(read, picture(files.stains, THREE.NoColorSpace));
    put('relief', 0, seen, AFTER_WALLS).receiveShadow = shadows;
    put('relief-stains', 2, stains, 1.3);
    if (shadows || probing()) {
      const m = put('relief-shadow', 1, cast, 0);
      m.layers.set(CASTER_LAYER), (m.castShadow = shadows), (m.receiveShadow = shadows);
      if (probing()) m.layers.enable(REFLECTION_LAYER);
    }
    this.trash.push(seen, cast, stains, ...this.passes);
  }
  /** `RELIEF`, for a probe: `game.city.relief.live` */
  readonly live = RELIEF;
  private readonly run: (passes: ComputeNode[]) => void;

  /** the pass that goes through all records: `picks` and how many of them, per list */
  private cull({ records, table, picks, args }: Record<string, N>): ComputeNode[] {
    const planes: N = uniformArray(this.planes, 'vec4'), from = this.from, reach = this.reach, cast = this.cast, out = this.out;
    const clear = (Fn(() => {
      for (const list of [0, 1, 2]) atomicStore(args.element(uint(list * 4 + 1)), uint(0));
    })() as N).compute(1, [1]);
    const go = (Fn(() => {
      const i: N = instanceIndex, a: N = records.element(i.mul(2)).toVar(), part: N = a.w.bitAnd(uint(255)).toVar();
      If(part.equal(uint(NONE)), () => void Return());
      const b: N = records.element(i.mul(2).add(1)).toVar(), at: N = uintBitsToFloat(a.xyz).toVar();
      const size: N = vec3(float(b.x.bitAnd(uint(65535))), float(b.x.shiftRight(uint(16))), float(b.y.bitAnd(uint(65535)))).div(SCALE).toVar();
      const turn: N = float(a.w.shiftRight(uint(16))).mul((2 * Math.PI) / 65536).toVar(), stain: N = part.greaterThanEqual(uint(STAIN.drip)).toVar();
      const row: N = part.mul(uint(FACTS)).toVar(), hull: N = vec4(0, 0, 0, 0.7).toVar();
      If(stain.not(), () => void hull.assign(table.element(row)));
      const c: N = hull.xyz.mul(size).toVar(), cs: N = cos(turn).toVar(), sn: N = sin(turn).toVar(), mid: N = at.add(vec3(cs.mul(c.x).add(sn.mul(c.z)), c.y, cs.mul(c.z).sub(sn.mul(c.x)))).toVar();
      const r: N = hull.w.mul(max(size.x, max(size.y, size.z.mul(mix(float(1), float(0), float(stain)))))).toVar(), d: N = mid.sub(from).length().toVar(), seen: N = float(1).toVar();
      Loop({ start: int(0), end: int(5), type: 'int', condition: '<', name: 'p' } as never, ({ p }: N) => {
        const q: N = planes.element(p).toVar();
        seen.mulAssign(step(r.negate(), dot(q.xyz, mid).add(q.w)));
      });
      const write = (list: number, first: N, count: N) => {
        const place: N = atomicAdd(args.element(uint(list * 4 + 1)), count).toVar();
        If(place.add(count).lessThanEqual(uint(LISTS[list])), () => {
          Loop({ start: uint(0), end: count, type: 'uint', condition: '<', name: `k${list}` } as never, (k: N) => {
            picks.element(place.add(uint(FIRST[list])).add(k[`k${list}`])).assign(i.shiftLeft(uint(12)).bitOr(first.add(k[`k${list}`])));
          });
        }).Else(() => void atomicSub(args.element(uint(list * 4 + 1)), count));
      };
      If(stain, () => {
        If(seen.greaterThan(0.5).and(d.lessThan(reach.mul(110))), () => write(2, uint(0), uint(1)));
        Return();
      });
      const runs: N = table.element(row.add(uint(1))).toVar(), more: N = table.element(row.add(uint(2))).toVar(), ends: N = table.element(row.add(uint(3))).toVar();
      // (sizes: a part drawn twice as big is seen twice as far)
      const far: N = more.z.mul(reach).toVar();
      If(d.greaterThan(far), () => void Return());
      // (in the rain nobody has washing out, by night no bedding)
      If(part.greaterThanEqual(uint(WASHING)).and(part.lessThan(uint(BEDDING + 1))).and(float(part).greaterThan(out)), () => void Return());
      const run: N = vec2(runs.zw).toVar();
      If(d.lessThan(more.w), () => void run.assign(runs.xy)).ElseIf(d.greaterThan(ends.x), () => void run.assign(more.xy));
      If(seen.greaterThan(0.5).and(run.y.greaterThan(0.5)), () => write(0, uint(run.x), uint(run.y)));
      If(d.lessThan(cast).and(runs.w.greaterThan(0.5)), () => write(1, uint(runs.z), uint(runs.w)));
    })() as N).compute(MOST_PARTS, [64]);
    clear.setName('relief clear'), go.setName('relief cull');
    return [clear, go];
  }

  /**
   * The stains: a sheet a finger's breadth before the wall that lets through what the picture leaves of the wall's own
   * light. (Pushed towards the eye along the line of sight, so that a wall far away does not fight with it.)
   */
  private stains(read: { records: N; picks: N }, map: THREE.Texture) {
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true });
    mat.name = 'relief-stains';
    mat.userData.reactive = 0;
    mat.positionNode = Fn(() => {
      const pick: N = read.picks.element(instanceIndex.add(uint(FIRST[2]))).toVar(), i: N = pick.shiftRight(uint(12)).mul(uint(2)).toVar();
      const a: N = read.records.element(i).toVar(), b: N = read.records.element(i.add(uint(1))).toVar(), k: N = int(vertexIndex).toVar();
      // (0 1 2, 0 2 3 of a square)
      const s: N = float(k.equal(int(1)).or(k.equal(int(2))).or(k.equal(int(4))).select(float(1), float(0))).toVar(), t: N = float(k.equal(int(2)).or(k.equal(int(4))).or(k.equal(int(5))).select(float(1), float(0))).toVar();
      const turn: N = float(a.w.shiftRight(uint(16))).mul((2 * Math.PI) / 65536).toVar(), w: N = float(b.x.bitAnd(uint(65535))).div(SCALE), h: N = float(b.x.shiftRight(uint(16))).div(SCALE);
      const cs: N = cos(turn).toVar(), sn: N = sin(turn).toVar(), x: N = s.sub(0.5).mul(w).toVar(), P: N = uintBitsToFloat(a.xyz).add(vec3(cs.mul(x).add(sn.mul(0.004)), t.sub(0.5).mul(h), cs.mul(0.004).sub(sn.mul(x)))).toVar();
      const cell: N = float(a.w.bitAnd(uint(255)).sub(uint(STAIN.drip))).toVar(), to: N = eye.sub(P).toVar(), d: N = to.length().toVar();
      // (every other one the other way round, so that neighbours are not twins; a little inside its cell)
      const flip: N = float(b.w.bitAnd(uint(1))).toVar(), u: N = mix(s, float(1).sub(s), flip).mul(0.98).add(0.01);
      placeV.assign(vec4(cell.mod(4).add(u).div(4), cell.div(4).floor().add(float(1).sub(t).mul(0.98).add(0.01)).div(STAIN_ROWS), 0, 0));
      kindV.assign(vec4(0, 0, float(b.z.shiftRight(uint(24))).div(255).mul(smoothstep(105, 70, d)).mul(lightTransmission(P)), 0));
      return P.add(to.mul(min(float(0.01).add(d.mul(0.0006)).div(d.max(0.1)), 0.05)));
    })();
    const c: N = texture(map, placeV.xy);
    mat.colorNode = vec4(c.rgb, saturate(c.a.mul(kindV.z).mul(stainsNow))) as never;
    return mat;
  }

  /** a tile is there: its parts, `relief.afar` of them first that are seen from far off; it goes */
  add({ key, x, z, data: { relief, afar = 0 } }: { key: string; x: number; z: number; data: { relief?: Uint32Array; afar?: number } }) {
    this.remove(key);
    if (relief?.length) this.tiles.set(key, { data: relief, afar, x, z }), this.stood.setX(NaN);
  }
  remove(key: string) {
    this.tiles.delete(key), this.drop(key);
  }
  /** a tile's records come or go with its distance from the eye */
  private follow(eye: THREE.Vector3) {
    if (this.stood.distanceToSquared(eye) < 64) return;
    let next: string | null = null, least = Infinity, want = 0;
    for (const [key, t] of this.tiles) {
      const d = Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), Math.max(t.z - eye.z, 0, eye.z - t.z - TILE)), now = this.held.get(key)?.[1] ?? -1, all = t.data.length / PUT;
      const n = d < (now === all ? FULL + 25 : FULL) ? all : t.afar;
      if (now !== n && d < least) (least = d), (next = key), (want = n);
    }
    if (next) this.hold(next, this.tiles.get(next)!.data, want);
    else this.stood.copy(eye);
  }
  private hold(key: string, data: Uint32Array, n: number) {
    this.drop(key);
    if (!n) return void this.held.set(key, [0, 0]);
    // the first gap that is long enough
    const list = [...this.held.values()].sort((p, q) => p[0] - q[0]);
    let at = 0;
    for (const [first, count] of list) {
      if (first - at >= n) break;
      at = first + count;
    }
    if (at + n > MOST_PARTS) return void console.warn(`the houses' parts: no room for ${n} more`);
    this.array.set(n * PUT === data.length ? data : data.subarray(0, n * PUT), at * PUT), this.held.set(key, [at, n]);
    markChanged(this.records, at * PUT, n * PUT);
    this.counted();
  }
  private drop(key: string) {
    const h = this.held.get(key);
    if (!h) return;
    this.held.delete(key);
    if (!h[1]) return;
    this.array.fill(NONE, h[0] * PUT, (h[0] + h[1]) * PUT);
    markChanged(this.records, h[0] * PUT, h[1] * PUT);
    this.counted();
  }
  private counted() {
    (this.count = 0), (this.end = 0);
    for (const [first, n] of this.held.values()) (this.count += n), (this.end = Math.max(this.end, first + n));
  }

  /** once a frame, before it is drawn: which parts are in its picture; `sun`: somebody asks for their shadows */
  update(time: number, at: THREE.Vector3, camera: THREE.Camera | undefined, sun: boolean) {
    if (!camera) return;
    for (let n = this.held.size < 6 ? 4 : 1; n--; ) this.follow(at);
    eyeAt.copy(at), this.from.value.copy(at);
    (clockWas.value = Math.abs(time - clock.value) < 0.5 ? clock.value : time), (clock.value = time);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as THREE.PerspectiveCamera).reversedDepth);
    // (four sides and the near one: the far one lies beyond everything here. Half a degree more for the lens' jitter)
    let k = 0;
    for (const q of [0, 1, 2, 3, 5]) {
      const { normal: n, constant } = this.frustum.planes[q];
      this.planes[k++].set(n.x, n.y, n.z, constant + 0.3);
    }
    this.reach.value = RELIEF.show ? RELIEF.reach : 0;
    this.out.value = (wetness as N).value > 0.25 ? WASHING - 0.5 : (FACADE.lit as N).value > 0.5 ? BEDDING - 0.5 : BEDDING;
    this.cast.value = !RELIEF.show ? 0 : sun ? RELIEF.cast : probing() ? 35 : 0;
    // (at least a handful, so that its shader is built behind the loading screen)
    (this.passes[1] as N).count = Math.max(64, this.end);
    this.run(this.passes);
  }

  dispose() {
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    for (const t of this.trash) t.dispose();
    this.group.clear();
  }
}

/** a corner of a piece of a part, in the world */
function place({ records, corners, picks, table }: { records: N; corners: N; picks: N; table: N }, list: number): N {
  return Fn((builder: NodeBuilder) => {
    const pick: N = picks.element(instanceIndex.add(uint(FIRST[list]))).toVar(), i: N = pick.shiftRight(uint(12)).mul(uint(2)).toVar();
    const a: N = records.element(i).toVar(), b: N = records.element(i.add(uint(1))).toVar(), c: N = corners.element(pick.bitAnd(uint(4095)).mul(uint(3 * PIECE)).add(uint(vertexIndex))).toVar();
    const lo = (v: N): N => float(v.bitAnd(uint(65535))), hi = (v: N): N => float(v.shiftRight(uint(16)));
    const size: N = vec3(lo(b.x), hi(b.x), lo(b.y)).div(SCALE).toVar(), flags: N = c.y.shiftRight(uint(16)).toVar(), is = (bit: number): N => float(flags.shiftRight(uint(bit)).bitAnd(uint(1)));
    const p: N = vec3(lo(c.x), hi(c.x), lo(c.y)).sub(32768).div(UNIT).mul(size).toVar();
    // the normal: an octahedron unfolded; across an uneven size the other way round
    const e: N = vec2(lo(c.z), hi(c.z)).div(65535 / 2).sub(1).toVar(), up: N = float(1).sub(abs(e.x)).sub(abs(e.y)).toVar(), fold: N = max(up.negate(), 0).toVar();
    const n: N = vec3(e.x.sub(step(0, e.x).mul(2).sub(1).mul(fold)), e.y.sub(step(0, e.y).mul(2).sub(1).mul(fold)), up).div(size).normalize().toVar();
    const lean: N = hi(b.y).mul((2 * Math.PI) / 65536).toVar(), turn: N = hi(a.w).mul((2 * Math.PI) / 65536).toVar();
    const cl: N = cos(lean).toVar(), sl: N = sin(lean).toVar(), ct: N = cos(turn).toVar(), st: N = sin(turn).toVar();
    const world = (v: N): N => {
      const w: N = vec3(v.x.mul(cl).sub(v.y.mul(sl)), v.x.mul(sl).add(v.y.mul(cl)), v.z).toVar();
      return vec3(ct.mul(w.x).add(st.mul(w.z)), w.y, ct.mul(w.z).sub(st.mul(w.x)));
    };
    normalLocal.assign(world(n));
    const at: N = uintBitsToFloat(a.xyz).toVar(), beat: N = float(b.w.bitAnd(uint(1023))).mul(0.037).toVar();
    // (washing swings out from its pole)
    const cloth: N = is(FLAG.sway).mul(max(p.y.negate(), 0)).toVar();
    const blown = (t: N): N => {
      const s: N = t.add(beat);
      return sin(s.mul(1.9).add(p.x.mul(4))).mul(0.6).add(sin(s.mul(0.63)).mul(0.8)).add(0.4).mul(cloth).mul(windNow);
    };
    const P: N = world(vec3(p.x, p.y, p.z.add(blown(clock)))).add(at).toVar();
    if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(world(vec3(p.x, p.y, p.z.add(blown(clockWas)))).add(at));
    placeV.assign(vec4(vec2(lo(c.w), hi(c.w)).div(65535), is(FLAG.cut), is(FLAG.tint)));
    const root: N = vec3(float(b.z.bitAnd(uint(255))), float(b.z.shiftRight(uint(8)).bitAnd(uint(255))), float(b.z.shiftRight(uint(16)).bitAnd(uint(255)))).div(255);
    toneV.assign(vec4(root.mul(root), float(b.z.shiftRight(uint(24))).div(255)));
    // under a gallery's lamp (`Relief.recess`): what it gives each corner, as `gallery` in `facade.ts` has it on the wall
    const l: N = b.w.toVar(), bits = (from: number, n: number): N => float(l.shiftRight(uint(from)).bitAnd(uint((1 << n) - 1)));
    const nl: N = vec3(n.x.mul(cl).sub(n.y.mul(sl)), n.x.mul(sl).add(n.y.mul(cl)), n.z), pl: N = vec3(p.x.mul(cl).sub(p.y.mul(sl)), p.x.mul(sl).add(p.y.mul(cl)), p.z);
    const D: N = vec3(bits(15, 6).div(8).sub(4), bits(21, 6).div(20), bits(27, 5).div(20).sub(0.9)).sub(pl).toVar(), r2: N = max(dot(D, D), 0.04).toVar();
    const falls: N = max(dot(nl, D), 0).div(r2.mul(sqrt(r2))).mul(GALLERY.out * GALLERY.out * 1.5).add(0.07);
    lampV.assign(mix(vec3(0.9, 0.97, 1), vec3(1, 0.78, 0.54), bits(11, 1)).mul(FACADE.lens as N).mul(bits(12, 3).mul(0.03 / 7).add(0.035)).mul(min(falls, 3)).mul(bits(10, 1)));
    // (it goes point by point before it is left out)
    const far: N = table.element(a.w.bitAnd(uint(255)).mul(uint(FACTS)).add(uint(2))).z.mul(reachNow).toVar();
    // (a gallery's lamp is brighter than a porch's)
    kindV.assign(vec4(is(FLAG.lit).mul(a.w.bitAnd(uint(255)).equal(uint(PART.tube)).select(float(5), float(1))), is(FLAG.glass), float(1).sub(float(a.w.shiftRight(uint(8)).bitAnd(uint(255))).div(255)), list ? float(1) : smoothstep(far, far.mul(0.84), eye.sub(at).length())));
    return P;
  })();
}

function solid(at: N, [colour, surface]: THREE.Texture[]) {
  const mat = new MeshStandardNodeMaterial();
  mat.name = 'relief';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  mat.positionNode = at;
  const uv: N = placeV.xy, cut: N = placeV.z, lit: N = kindV.x;
  // (near by an outline is as sharp as the screen, not as its picture: a texel as wide as five pixels was a halo round every stick and bar)
  const texel: N = max(length(dFdx(uv) as N), length(dFdy(uv) as N)).mul(2048), there: N = (c: N) => saturate(c.a.sub(0.5).mul(max(float(0.8).div(max(texel, 0.02)), 1)).add(0.5));
  const c: N = (texture(colour, uv) as N).toVar(), s: N = (texture(surface, uv) as N).toVar(), wet: N = wetness;
  const metal: N = step(0.5, s.w).toVar(), open: N = saturate(s.w.sub(metal.mul(0.54)).div(0.46)).toVar();
  // its own colour where the picture says so (a card of bars says there where it is, and is all of its own colour)
  const own: N = c.rgb.mul(mix(vec3(1), toneV.xyz, mix(c.a, placeV.w, cut))).toVar();
  // what years add: darker and browner, most where the rain does not get to
  const old: N = toneV.w.mul(mix(float(1), float(0.45), open)).toVar();
  const seen: N = own.mul(mix(vec3(1), vec3(0.5, 0.45, 0.38), old)).mul(float(1).sub(wet.mul(0.22).mul(float(1).sub(metal))));
  mat.colorNode = vec4(seen, 1) as never;
  // (a card's bars and scrolls are thinner than a pixel from some way off: with a gloss of their own they would only glitter)
  // (paint out of doors is matter than out of the tin: at its new gloss a white case along the low sun was a bar of glare)
  const gloss: N = mix(s.z, float(1), float(1).sub(metal).mul(float(1).sub(kindV.y)).mul(0.22));
  mat.roughnessNode = max(saturate(gloss.mul(float(1).sub(wet.mul(0.35))).add(old.mul(0.15))), mix(float(0.12), float(0.62), cut)) as never;
  mat.metalnessNode = metal.mul(0.9) as never;
  // (under a balcony's board or a gallery's ceiling there is less of the sky: the writer of the record worked it out)
  // (bare metal in there mirrors the street it looks out on: a steel cap under a ceiling is no black hole)
  const shut: N = open.mul(kindV.z).toVar();
  mat.aoNode = citySky().mul(mix(shut, sqrt(shut), metal)) as never;
  mat.emissiveNode = own.mul(lit).mul(FACADE.sign as N).mul(FACADE.lit as N).mul(0.9).add(seen.mul(lampV).mul(open.mul(0.5).add(0.5))) as never;
  mat.normalNode = Fn(() => {
    // (its picture's own bumps: the picture's axes on the surface from how both change from pixel to pixel)
    const g: N = normalViewGeometry.toVar(), px: N = dFdx(positionView), py: N = dFdy(positionView), ux: N = dFdx(uv).toVar(), uy: N = dFdy(uv).toVar();
    const a: N = cross(py, g).toVar(), b: N = cross(g, px).toVar(), t: N = a.mul(ux.x).add(b.mul(uy.x)).toVar(), w: N = a.mul(ux.y).add(b.mul(uy.y)).toVar();
    const k: N = inverseSqrt(max(max(dot(t, t), dot(w, w)), 1e-20)), n: N = s.xy.mul(2).sub(1).mul(mix(float(1), float(0.4), cut)).toVar();
    return g.add(t.mul(k.mul(n.x))).sub(w.mul(k.mul(n.y))).normalize();
  })() as never;
  mat.maskNode = Fn(() => {
    // (what covers a tenth of a pixel and less is let go of: bars that thin were a few dark dots on a light wall wherever too few frames had been gathered)
    const g: N = grain().toVar();
    return mix(float(1), step(g, there(c).sub(0.1).mul(1.22)), cut).mul(step(g, kindV.w)).greaterThan(0.5);
  })() as never;
  mat.maskShadowNode = mix(float(1), step(0.35, c.a), cut).greaterThan(0.5) as never;
  return mat;
}
