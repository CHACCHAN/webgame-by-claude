import * as THREE from 'three';
import { WIRE, Wires, type Buffers } from './mesh';
import type { NearTile } from './build';
import { OTHER_FORMAT, PER, SHEET, TILE, type CityIndex } from './format';
import { latticeAt } from './build';
import type { Answer, Ask, Hello } from './protocol';
import { landmarksOf } from './landmarks';
import { boardsOf } from './signs';
import { probing, reflects } from '../render/reflectionProbe';

/**
 * Which parts of the city are there. Round the player stand tiles of 128 m with everything on them (`near`), beyond
 * them sheets of 512 m as bare bodies (`far`); what lies further is the skyline (`CitySky`). All of it is made by
 * workers from the packed survey and handed over as arrays; the main thread only wraps them, a few a frame, and
 * throws away what has been left behind. A far sheet does not draw the tiles that stand near (`farMask`).
 */
export interface CityMaterials {
  ground: THREE.Material;
  walls: THREE.Material;
  solids: THREE.Material;
  /** furniture: `solids` with lamps and signals in it */
  street: THREE.Material;
  /** its small parts, with nets and leaves cut out; its wires */
  low: THREE.Material;
  wires: THREE.Material;
  farGround: THREE.Material;
  farWalls: THREE.Material;
  farSolids: THREE.Material;
}
export interface Near {
  key: string;
  /** the tile's corner (m) */
  x: number;
  z: number;
  sheet: string;
  k: number;
  data: NearTile;
  group: THREE.Group;
  /** what of it is drawn only close by (`LOW`) */
  low: THREE.Object3D[];
  /** it stands in the reflections (`MIRRORED`) */
  mirrored: boolean;
}
interface Far {
  name: string;
  group: THREE.Group;
  /** a bit per tile it has (`FarSheet.tiles`) */
  tiles: number;
  /** the red lamps on its high houses */
  reds: Float32Array;
}
interface Job {
  id: number;
  key: string;
  ask: Ask;
  worker: number;
  bytes: number;
  /** the light it was asked for under (`CityStream.key`) */
  aim: number;
}
export interface Reach {
  /** m: tiles nearer than this stand whole, sheets nearer than that as bodies */
  near: number;
  far: number;
}

/** m: guard pipes, wires and small pieces are drawn on tiles nearer than this */
export const LOW = 110;
/**
 * m: with a reflection probe (quality ultra, `render/reflectionProbe.ts`), the tiles nearer than this are in the
 * reflections as they stand, without their guard pipes and wires; beyond it the sheets' bare bodies are (`farMask`).
 * All tiles there would cost the main thread 3 ms a frame, these 1.
 */
const MIRRORED = 150;
const COPY = { near: 72, far: 260 };
const bytesOf = (b: Buffers) => Object.values(b.attributes).reduce((s, a) => s + a.array.byteLength, 0) + (b.drawIndex ?? b.index).byteLength;

/**
 * What hangs under `group` goes for good. three.js (0.186) keeps what it knows of every object it has drawn, its arrays
 * with it, until the object or its material says `dispose`; the city's materials live as long as the city, so without
 * this every tile ever passed stayed in memory.
 */
function release(group: THREE.Object3D) {
  group.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    (o as unknown as THREE.EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' });
    (o as THREE.Mesh).geometry.dispose();
  });
}

/**
 * The arrays as a mesh's geometry, with the sphere it is culled by: round `middle`, over every corner. (A house belongs
 * to the tile its middle stands on, and a wing of it reaches up to 60 m over the tile's edge: by the tile's own size
 * alone half of the tiles lost walls at the picture's edge that were still in view.)
 */
export function geometryOf(b: Buffers, middle: THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(b.attributes)) {
    const at = new THREE.BufferAttribute(a.array, a.size, a.normalized);
    g.setAttribute(name, at);
  }
  const index = new THREE.BufferAttribute(b.drawIndex ?? b.index, 1);
  g.setIndex(index);
  const p = b.attributes.position.array;
  let most = 0;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] - middle.x, y = p[i + 1] - middle.y, z = p[i + 2] - middle.z, d = x * x + y * y + z * z;
    if (d > most) most = d;
  }
  // (and what a shader moves: a board's picture, a wire's width)
  g.boundingSphere = new THREE.Sphere(middle, Math.sqrt(most) + 1);
  return g;
}

export class CityStream {
  readonly group = new THREE.Group();
  readonly near = new Map<string, Near>();
  readonly far = new Map<string, Far>();
  /** a wire of no length: shown while a loading screen's compile looks (`City.holdParts`), for not every start has wires round it */
  readonly sample: THREE.Mesh;
  /** heights per sheet that is or was near (cm) */
  private readonly lands = new Map<string, Int16Array>();
  private readonly known: Set<string>;
  private readonly workers: Worker[] = [];
  private readonly busy: number[] = [];
  private readonly jobs = new Map<number, Job>();
  private readonly asked = new Set<string>();
  /** tiles and sheets that hold nothing, or could not be had: not asked for again for a while */
  private readonly missing = new Map<string, number>();
  private ready: { job: Job; answer: Answer }[] = [];
  private serial = 0;
  private lastPlan = -1;
  private waiting: { done: () => void; x: number; z: number; r: number }[] = [];
  private readonly hello: Hello;
  /** which light the workers know: tiles asked for before it changed get their shade again */
  private aim = 0;
  readonly stats = { jobs: 0, ms: 0, worst: 0, shown: 0, dropped: 0, errors: '' };
  /** a worker does not run (its script is gone since the page was opened, or the browser cannot): its sheets never come */
  failed = false;
  /** what comes is written for a newer game than this page runs (it was open while the game was updated): the town ends where it is built */
  outdated = false;
  /** told whenever something of it could not be read for that */
  onOutdated: (() => void) | null = null;
  /** called when a tile has come or goes (the physics, the furniture) */
  onNear: ((t: Near) => void) | null = null;
  onDrop: ((t: Near) => void) | null = null;
  /** its shade is another one now (`key`) */
  onShade: ((t: Near) => void) | null = null;
  /** a sheet has come, its corner (m) and its trees (`FarSheet.things`), or goes */
  onFar: ((name: string, x: number, z: number, things: Float32Array) => void) | null = null;
  onFarDrop: ((name: string) => void) | null = null;

  constructor(readonly index: CityIndex & { stamp: string }, base: string, life: number[], readonly materials: CityMaterials, readonly reach: Reach, private readonly shadows: boolean, planted: boolean, strewn = false, finer = false, floors = false, relieved = false) {
    this.hello = { job: 'hello', base, stamp: index.stamp, parks: index.parks, life, boards: { ...boardsOf(index), marks: landmarksOf(base) }, key: [0, 1, 0], depths: shadows, planted, strewn, finer, floors, relieved };
    this.group.name = 'city';
    const none = new Wires();
    none.line([[0, 0, 0], [0, 0, 0]], WIRE);
    this.sample = this.wires(none.buffers(), 0, 1)!;
    this.sample.visible = false;
    this.group.add(this.sample);
    this.known = new Set(index.sheets);
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4, n = Math.max(1, Math.min(4, cores - 2));
    for (let k = 0; k < n; k++) {
      const w = new Worker(new URL('./city.worker.ts', import.meta.url), { type: 'module' });
      w.postMessage(this.hello);
      w.onmessage = (e: MessageEvent<Answer>) => this.take(e.data);
      w.onerror = (e) => ((this.stats.errors = e.message || 'worker failed'), (this.failed = true));
      this.workers.push(w);
      this.busy.push(0);
    }
  }

  /** the way to the sun or the moon has changed (a unit vector) */
  key(dir: readonly [number, number, number]): boolean {
    const k = this.hello.key;
    if (dir.every((v, i) => Math.abs(v - k[i]) < 1e-4)) return false;
    this.hello.key = [...dir];
    this.aim++;
    for (const w of this.workers) w.postMessage(this.hello);
    for (const t of this.near.values()) this.shade(t);
    return true;
  }
  private shade(t: Near) {
    this.ask(`shade:${t.key}`, t.sheet, (id) => ({ id, job: 'shade', sheet: t.sheet, k: t.k }));
  }

  private workerFor(sheet: string) {
    const [i, j] = sheet.split('_').map(Number);
    return (((i + 2 * j) % this.workers.length) + this.workers.length) % this.workers.length;
  }

  private ask(key: string, sheet: string, make: (id: number) => Ask) {
    const id = ++this.serial, worker = this.workerFor(sheet), ask = make(id);
    this.jobs.set(id, { id, key, ask, worker, bytes: 0, aim: this.aim });
    this.asked.add(key);
    this.busy[worker]++;
    this.workers[worker].postMessage(ask);
  }

  private take(answer: Answer) {
    const job = this.jobs.get(answer.id);
    if (!job) return;
    this.jobs.delete(answer.id);
    this.busy[job.worker]--;
    this.stats.jobs++, (this.stats.ms += answer.ms), (this.stats.worst = Math.max(this.stats.worst, answer.ms));
    if (answer.error) {
      this.stats.errors = answer.error;
      this.missing.set(job.key, performance.now() + 5000);
      this.asked.delete(job.key);
      if (answer.error.includes(OTHER_FORMAT)) (this.outdated = true), this.onOutdated?.();
      return;
    }
    if (job.ask.job === 'shade') {
      const t = this.near.get(job.key.slice(6));
      this.asked.delete(job.key);
      if (t && answer.shade && job.aim === this.aim) (t.data.light.shade = answer.shade), this.onShade?.(t);
      return;
    }
    if (answer.land) {
      this.lands.set(job.key.slice(5), answer.land.y);
      this.asked.delete(job.key);
      return;
    }
    const t = answer.near ?? answer.far;
    if (!t) {
      this.missing.set(job.key, Infinity);
      this.asked.delete(job.key);
      return;
    }
    job.bytes = bytesOf(t.ground) + bytesOf(t.walls) + bytesOf(t.solids) + (answer.near ? bytesOf(answer.near.tall) + bytesOf(answer.near.little) + bytesOf(answer.near.wires) : 0);
    this.ready.push({ job, answer });
  }

  /** what stands round a point, asked for or already there */
  private wanted(x: number, z: number, r: number, near: boolean) {
    const size = near ? TILE : SHEET, out: { key: string; sheet: string; k: number; d: number }[] = [];
    for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) {
      const dx = Math.max(i * size - x, 0, x - (i + 1) * size), dz = Math.max(j * size - z, 0, z - (j + 1) * size), d = Math.hypot(dx, dz);
      if (d > r) continue;
      const si = near ? Math.floor(i / PER) : i, sj = near ? Math.floor(j / PER) : j, sheet = `${si}_${sj}`;
      if (!this.known.has(sheet)) continue;
      const k = near ? (j - sj * PER) * PER + (i - si * PER) : 0;
      out.push({ key: near ? `${sheet}_${k}` : sheet, sheet, k, d });
    }
    return out;
  }

  /** Per frame: asks for what is coming near, shows what has arrived (as many bytes as fit), drops what is left behind. */
  update(eye: THREE.Vector3, ahead: THREE.Vector3, budget = 2_400_000) {
    const now = performance.now();
    this.show(eye, budget);
    const mirror = probing();
    for (const t of this.near.values()) {
      const d = Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), Math.max(t.z - eye.z, 0, eye.z - t.z - TILE));
      for (const o of t.low) o.visible = d < LOW;
      // (a little further out than in, so that a tile at that distance does not come and go)
      const near = mirror && d < MIRRORED + (t.mirrored ? 15 : 0);
      if (near !== t.mirrored) this.mirror(t, near);
    }
    if (now - this.lastPlan < 90) return;
    this.lastPlan = now;
    this.plan(ahead.x, ahead.z, eye);
  }

  private plan(x: number, z: number, eye: THREE.Vector3) {
    const { near, far } = this.reach, now = performance.now();
    const free = (key: string) => !this.asked.has(key) && !((this.missing.get(key) ?? 0) > now);
    const list = [
      ...this.wanted(eye.x, eye.z, SHEET * 0.6, false).filter((w) => !this.lands.has(w.sheet)).map((w) => ({ ...w, key: `land:${w.sheet}`, p: -1, job: 'land' as const })),
      ...this.wanted(x, z, near, true).filter((w) => !this.near.has(w.key)).map((w) => ({ ...w, p: w.d, job: 'near' as const })),
      ...this.wanted(eye.x, eye.z, far, false).filter((w) => !this.far.has(w.key)).map((w) => ({ ...w, p: w.d * 0.7 + 60, job: 'far' as const })),
    ].filter((w) => free(w.key)).sort((a, b) => a.p - b.p);
    for (const w of list) {
      if (this.busy[this.workerFor(w.sheet)] >= 2) continue;
      this.ask(w.key, w.sheet, (id) => (w.job === 'near' ? { id, job: 'near', sheet: w.sheet, k: w.k } : { id, job: w.job, sheet: w.sheet }));
    }
    for (const t of this.near.values()) {
      const dx = Math.max(t.x - x, 0, x - t.x - TILE), dz = Math.max(t.z - z, 0, z - t.z - TILE), ex = Math.max(t.x - eye.x, 0, eye.x - t.x - TILE), ez = Math.max(t.z - eye.z, 0, eye.z - t.z - TILE);
      if (Math.min(Math.hypot(dx, dz), Math.hypot(ex, ez)) > near + COPY.near) this.drop(t);
    }
    for (const f of this.far.values()) {
      const [i, j] = f.name.split('_').map(Number), dx = Math.max(i * SHEET - eye.x, 0, eye.x - (i + 1) * SHEET), dz = Math.max(j * SHEET - eye.z, 0, eye.z - (j + 1) * SHEET);
      if (Math.hypot(dx, dz) <= far + COPY.far) continue;
      this.group.remove(f.group);
      release(f.group);
      this.far.delete(f.name);
      this.lands.delete(f.name);
      this.onFarDrop?.(f.name);
      this.stats.dropped++;
    }
    this.settled();
  }

  private show(eye: THREE.Vector3, budget: number) {
    if (!this.ready.length) return;
    // tiles before sheets, the nearest first
    const at = (r: { job: Job }) => {
      const [i, j, k] = r.job.key.split('_').map(Number), near = k !== undefined;
      return Math.hypot((near ? i * SHEET + ((k % PER) + 0.5) * TILE : (i + 0.5) * SHEET) - eye.x, (near ? j * SHEET + (Math.floor(k / PER) + 0.5) * TILE : (j + 0.5) * SHEET) - eye.z) + (near ? 0 : 1e5);
    };
    this.ready.sort((a, b) => at(a) - at(b));
    let left = budget;
    while (this.ready.length && left > 0) {
      const { job, answer } = this.ready.shift()!;
      this.asked.delete(job.key);
      left -= job.bytes;
      if (answer.near) this.addNear(job, answer.near);
      else if (answer.far) this.addFar(job.key, answer.far);
    }
  }

  private mesh(b: Buffers, m: THREE.Material, name: string, order: number, low: number, high: number, size: number, cast: boolean) {
    if (!b.index.length) return null;
    const mesh = new THREE.Mesh(geometryOf(b, new THREE.Vector3(size / 2, (low + high) / 2, size / 2)), m);
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.castShadow = cast && this.shadows;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** (before everything else one sees through, and without a shadow: half of the sun is wider than a wire up there) */
  private wires(b: Buffers, low: number, high: number) {
    const mesh = this.mesh(b, this.materials.wires, 'city-wires', -2, low, high, TILE, false);
    if (mesh) mesh.receiveShadow = false;
    return mesh;
  }

  private addNear(job: Job, data: NearTile) {
    const ask = job.ask as Ask & { job: 'near' }, [i, j] = ask.sheet.split('_').map(Number), x = i * SHEET + (ask.k % PER) * TILE, z = j * SHEET + Math.floor(ask.k / PER) * TILE;
    const group = new THREE.Group(), { low, high } = data, M = this.materials;
    group.name = `tile ${job.key}`;
    group.position.set(x, 0, z);
    // (the solid parts before the walls: the landmarks are built of them, and what stands behind one is then not worked out in vain. The
    // other way round cost 0.6 ms on the average of ten places at ultra in 1080p, 1.7–1.9 ms before the station; tile by tile, the nearest first, won less)
    for (const m of [
      this.mesh(data.solids, M.solids, 'city-solids', -9.21, low, high, TILE, true), this.mesh(data.walls, M.walls, 'city-walls', -9.2, low, high, TILE, true),
      this.mesh(data.tall, M.street, 'city-street', -9.12, low, high, TILE, true), this.mesh(data.little, M.low, 'city-street-low', -9.1, low, high, TILE, true),
      this.mesh(data.ground, M.ground, 'city-ground', -9, low, high, TILE, false), this.wires(data.wires, low, high),
    ]) if (m) group.add(m);
    group.updateMatrixWorld(true);
    group.matrixAutoUpdate = false;
    const t: Near = { key: job.key, x, z, sheet: ask.sheet, k: ask.k, data, group, low: group.children.filter((o) => o.name === 'city-street-low' || o.name === 'city-wires'), mirrored: false };
    this.near.set(job.key, t);
    this.group.add(group);
    this.stats.shown++;
    this.mask(ask.sheet);
    this.onNear?.(t);
    if (job.aim !== this.aim) this.shade(t);
  }

  private addFar(name: string, f: NonNullable<Answer['far']>) {
    const [i, j] = name.split('_').map(Number), group = new THREE.Group(), M = this.materials;
    group.name = `sheet ${name}`;
    group.position.set(i * SHEET, 0, j * SHEET);
    for (const m of [
      this.mesh(f.walls, M.farWalls, 'city-walls-far', -8.9, f.low, f.high, SHEET, false), this.mesh(f.solids, M.farSolids, 'city-solids-far', -8.85, f.low, f.high, SHEET, false),
      this.mesh(f.ground, M.farGround, 'city-ground-far', -8.8, f.low, f.high, SHEET, false),
    ]) if (m) group.add(m);
    group.updateMatrixWorld(true);
    group.matrixAutoUpdate = false;
    if (probing()) reflects(group);
    this.far.set(name, { name, group, tiles: f.tiles, reds: f.reds });
    this.group.add(group);
    this.mask(name);
    this.onFar?.(name, i * SHEET, j * SHEET, f.things);
  }

  /** tells a far sheet which of its tiles stand near, and which of those are in the reflections (there it draws the others) */
  private mask(sheet: string) {
    const f = this.far.get(sheet);
    if (!f) return;
    let bits = 0, mirrored = 0;
    for (let k = 0; k < PER * PER; k++) {
      const t = this.near.get(`${sheet}_${k}`);
      if (t) bits |= 1 << k;
      if (t?.mirrored) mirrored |= 1 << k;
    }
    for (const m of f.group.children) (m.userData.mask = bits), (m.userData.mirrored = mirrored);
  }

  /** a near tile comes into the reflections or leaves them */
  private mirror(t: Near, on: boolean) {
    t.mirrored = on;
    for (const m of t.group.children) if (!t.low.includes(m)) reflects(m, on);
    this.mask(t.sheet);
  }

  private drop(t: Near) {
    this.onDrop?.(t);
    this.group.remove(t.group);
    release(t.group);
    this.near.delete(t.key);
    this.stats.dropped++;
    this.mask(t.sheet);
  }

  /** a sheet's heights (cm), if they are here */
  land(sheet: string): Int16Array | null {
    return this.lands.get(sheet) ?? null;
  }
  /** the ground's height at a place (m), or null where its sheet is not there */
  heightAt(x: number, z: number): number | null {
    const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), y = this.lands.get(`${i}_${j}`);
    return y ? latticeAt(y, x - i * SHEET, z - j * SHEET) : null;
  }
  /** whether a near tile is there or on its way (or would be, nearer to the eye); not where the town has nothing */
  expected(key: string): boolean {
    return this.known.has(key.slice(0, key.lastIndexOf('_'))) && !((this.missing.get(key) ?? 0) > performance.now());
  }
  /** the near tile a place lies on */
  tileAt(x: number, z: number): Near | undefined {
    const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), a = Math.floor((x - i * SHEET) / TILE), b = Math.floor((z - j * SHEET) / TILE);
    return this.near.get(`${i}_${j}_${b * PER + a}`);
  }

  /** resolves once everything within `r` of a place stands (nothing of it still asked for) */
  whole(x: number, z: number, r: number) {
    return new Promise<void>((done) => {
      this.waiting.push({ done, x, z, r });
      this.settled();
    });
  }
  /** what is still missing of the tiles within `r` of a place, of how many */
  progress(x: number, z: number, r: number): [number, number] {
    const all = [...this.wanted(x, z, Math.min(r, this.reach.near), true), ...this.wanted(x, z, Math.min(r * 2, this.reach.far), false)];
    const there = all.filter((w) => this.near.has(w.key) || this.far.has(w.key) || (this.missing.get(w.key) ?? 0) > performance.now());
    return [all.length - there.length, all.length];
  }
  private settled() {
    this.waiting = this.waiting.filter((w) => {
      if (this.progress(w.x, w.z, w.r)[0]) return true;
      w.done();
      return false;
    });
  }

  dispose() {
    for (const w of this.workers) w.terminate();
    for (const t of [...this.near.values()]) this.drop(t);
    for (const f of this.far.values()) release(f.group);
    this.far.clear();
    this.group.clear();
  }
}
