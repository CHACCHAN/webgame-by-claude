// The town's trains, drawn where the timetable has them (`rails.ts`): each car is set on the track by its two bogies.
// A car is a record of twelve numbers; a model's leading and its middle cars are a mesh each near by, and all lines share
// two of a few dozen triangles from afar (`trainCars.ts`), so eleven cars or forty are the same few draw calls. Behind the
// windows is the game's own saloon (`trainInterior.ts`). Nothing is made while driving, and no light is added.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, cross, dot, exp, float, floor, int, mat4, max, min, mix, mod, normalLocal, normalize, positionGeometry, positionPrevious, saturate, select, smoothstep, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { lightTransmission } from '../../render/atmosphere';
import { citySky } from '../../render/cityLight';
import { DRAW_ORDER } from '../../render/drawOrder';
import { LAMP_GLINT } from '../../render/lampFieldNode';
import { loadSaloon, saloon, saloonEnds, saloonLight, saloonMap } from '../../render/trainInterior';
import { GROUP_CAR, GROUP_PROXY, RAPIER, groups } from '../../vehicle/PhysicsWorld';
import { Batch } from './batch';
import { BOGIES, CAR, STEP, Steady, heard, leaves, run, spot, trains, type Heard, type Run, type Train, type Way } from './rails';
import { TrainShade } from './trainShade';
import { PART, SIDE, readTrains, type CarMesh, type TrainCars } from './trainCars';
import { RELEASED } from '../../release';
import { asset } from '../../../files';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** m: a car is its near mesh up to here, and is drawn up to there */
const NEAR = 130, SIGHT = 900;
/** cars a mesh can hold */
const FEW = 44, MANY = 160;
/** numbers a car: its place + how far it has come since the last frame, its axis forward + its livery's square, its lamps
 * (1 heads, −1 tails, 0 none), –, whether it has a pantograph, its model */
const ROOM = 12, RECORD = ['trainAt', 'trainFwd', 'trainMore'];
/** cars near a player have a body: m, how many */
const SOLID = 26, BODIES = 6;
/** a car's body: half its width, height, length */
const HALF = { x: 1.48, y: 1.7, z: 9.85 };
/** live numbers for a probe: light behind the windows, displays, lamps and their glare */
export const TRAIN_LAMPS = { window: 2.4, led: 1.6, head: 5, tail: 1.3, glareHead: 2.2, glareTail: 0.8 };

/** cars and the picture they share */
interface Stock {
  cars: TrainCars;
  picture: ImageBitmap;
  skin: ImageBitmap;
}
export interface TrainFiles extends Stock {
  /** the town's own train (tools/blender/traffic/commuter.py), once it is shown: a picture for itself */
  own: Stock | null;
}
/** the models' files and pictures, and the saloon behind their windows (which may stay away: then the windows are plainly lit) */
export async function loadTrainFiles(): Promise<TrainFiles> {
  const get = async (file: string) => {
    const res = await fetch(asset(`/models/traffic/${file}`));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`/models/traffic/${file}: ${res.status}`);
    return res;
  };
  const image = (file: string) => get(file).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const stock = async (name: string): Promise<Stock> => {
    const [cars, picture, skin] = await Promise.all([
      get(`${name}.bin`).then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then((b) => readTrains(new Uint8Array(b))),
      image(`${name}.webp`), image(`${name}-skin.webp`),
    ]);
    return { cars, picture, skin };
  };
  loadSaloon();
  // (where only the private line's files stay away, the others run)
  const [files, own] = await Promise.all([stock('trains'), RELEASED.cityline ? stock('commuter').catch((e) => (console.warn('no trains of the private line', e), null)) : null]);
  for (const until = performance.now() + 3000; !saloonMap && performance.now() < until; ) await new Promise((r) => setTimeout(r, 30));
  return { ...files, own };
}

const data = (name: string): N => attribute(name, 'vec4');
const level = (key: keyof typeof TRAIN_LAMPS): N => (uniform(0) as N).onRenderUpdate(() => TRAIN_LAMPS[key]);
const at = data('trainAt'), fwd = data('trainFwd'), more = data('trainMore');
const left: N = normalize(vec3(fwd.z, 0, fwd.x.negate())), up: N = cross(fwd.xyz, left);
const turned = (n: N): N => left.mul(n.x).add(up.mul(n.y)).add(fwd.xyz.mul(n.z));

class TrainMaterial extends MeshStandardNodeMaterial {
  /** `side`: how many liveries the picture holds each way */
  constructor(picture: THREE.Texture, skin: THREE.Texture, night: N, side: number) {
    super({ side: THREE.DoubleSide });
    this.name = 'town-train';
    this.userData.lampGlint = LAMP_GLINT;
    // (on a bridge it goes by the heads of the street's lamps at arm's length: its side was white there)
    this.userData.lampSoft = 4;
    const corner = data('normal'), p: N = positionGeometry;
    // (a car without a pantograph has it folded into a point)
    const place: N = mix(vec3(0, 3.5, 0), p, float(1).sub(step(PART.pantograph - 0.5, corner.w.mul(127)).mul(float(1).sub(more.z))));
    this.positionNode = Fn((builder: NodeBuilder) => {
      const q: N = at.xyz.add(turned(place)).toVar();
      normalLocal.assign(turned(corner));
      if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(q.sub(fwd.xyz.mul(at.w)));
      return q;
    })();
    const spotAt: N = varying(uv().add(vec2(mod(fwd.w, side), floor(fwd.w.div(side).add(0.01)))).div(side));
    const c: N = texture(picture, spotAt).toVar(), s: N = texture(skin, spotAt).toVar(), part: N = varying(corner.w.mul(127)), lamps: N = varying(more.x);
    const is = (k: number): N => step(k - 0.5, part).mul(step(part, k + 0.5));
    const pos: N = varying(p), window: N = clamp(float(1).sub(c.a).mul(2), 0, 1);
    // the world in the car's frame, for the look through the windows
    const row = (k: 'x' | 'y' | 'z'): N => vec4(left[k], up[k], fwd[k], 0), toCar: N = mat4(row('x'), row('y'), row('z'), vec4(dot(left, at.xyz).negate(), dot(up, at.xyz).negate(), dot(fwd.xyz, at.xyz).negate(), 1));
    const inside: N = saloonMap ? saloonLight(pos, toCar, saloonMap, night) : vec3(0.65, 0.585, 0.49).mul(night);
    this.colorNode = c.rgb as never;
    this.roughnessNode = mix(s.r, float(0.16), max(is(PART.head), is(PART.tail))) as never;
    this.metalnessNode = s.g as never;
    this.emissiveNode = inside.mul(window).mul(is(PART.body)).mul(level('window'))
      .add(c.rgb.mul(is(PART.led)).mul(level('led')))
      .add(vec3(1, 0.94, 0.84).mul(is(PART.head)).mul(saturate(lamps)).mul(level('head')))
      .add(vec3(1, 0.045, 0.03).mul(is(PART.tail)).mul(saturate(lamps.negate())).mul(level('tail'))) as never;
    this.aoNode = citySky() as never;
  }
}

/** the glare of a train's lamps: heads left and right, tails left and right */
function glareMaterial(places: THREE.Vector4[]) {
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  mat.name = 'town-train-lamps';
  const k: N = positionGeometry.z, lamp: N = (uniformArray(places).setName('townTrainLampAt') as N).element(int(more.w.mul(4).add(k).add(0.5))), front: N = step(k, 1.5);
  const P: N = at.xyz.add(turned(lamp)).toVar(), to: N = P.sub(cameraPosition).toVar(), ray: N = normalize(to).toVar(), dist: N = (cameraViewMatrix as N).mul(vec4(P, 1)).z.negate().toVar();
  // (a head lamp throws its light ahead: from the street under the bridge little of it is seen)
  const facing: N = smoothstep(0.1, 0.9, dot(fwd.xyz, ray.negate())), bright: N = mix(saturate(more.x.negate()).mul(level('glareTail')), saturate(more.x).mul(level('glareHead')), front).mul(facing);
  const px: N = lamp.w.mul(900).div(max(dist, 0.5)), shown: N = bright.greaterThan(0.004).and(dist.greaterThan(0.6));
  const lit: N = varying(mix(vec3(1, 0.055, 0.03), vec3(1, 0.93, 0.82), front).mul(bright).mul(lightTransmission(P)).mul(saturate(px.div(1.6))).mul(mix(float(0.25), float(1), smoothstep(5, 30, dist)))), q: N = varying(positionGeometry.xy);
  const high: N = select(shown, clamp(px, 1.6, 50).div(1080).mul(2).mul(dist).div((cameraProjectionMatrix as N).element(1).y), float(0));
  mat.positionNode = P.sub(ray.mul(min(0.2, dist.mul(0.1)))).add((cameraWorldMatrix as N).element(0).xyz.mul(positionGeometry.x).add((cameraWorldMatrix as N).element(1).xyz.mul(positionGeometry.y)).mul(high));
  const r2: N = dot(q, q).mul(4);
  mat.colorNode = vec4(lit.mul(exp(r2.mul(-7)).add(exp(r2.mul(-2.2)).mul(0.35)).mul(saturate(float(1).sub(r2)))), 1) as never;
  return mat;
}

function geometry(m: CarMesh) {
  const g = new THREE.BufferGeometry(), n = m.position.length / 3, p = new Float32Array(3 * n);
  for (let i = 0; i < 3 * n; i++) p[i] = m.position[i] / 1000;
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true)); // (its fourth: `PART`)
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2, true));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
}
function quads() {
  const g = new THREE.BufferGeometry(), p: number[] = [], q: number[] = [];
  for (let k = 0; k < 4; k++) p.push(-0.5, -0.5, k, 0.5, -0.5, k, 0.5, 0.5, k, -0.5, 0.5, k), q.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setIndex(q);
  return g;
}

/** a car with a body in the physics' world: which one it is */
interface Solid {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  way: number;
  k: number;
  car: number;
  on: boolean;
  /** m to the player who is near it */
  d: number;
  /** what the loose things see of it: another one for every car it is lent to */
  roll: Rolling;
}
/** a car of a train that has a body: the middle of its floor at the height of the rails, where it faces, its slope (nose up > 0), m/s */
export interface Rolling {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  v: number;
}
const rolling = (): Rolling => ({ x: 0, y: -500, z: 0, heading: 0, pitch: 0, v: 0 });
/** a player's vehicle; `solid`: it is moved by this machine's physics */
export interface Near {
  x: number;
  z: number;
  solid?: boolean;
}

const _s = new THREE.Sphere(), _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _run: Run = { s: 0, v: 0 };
const ENDS = new Float64Array(6);

export class Trains {
  readonly group = new THREE.Group();
  readonly ways: Way[];
  /** every train on its way at this moment */
  readonly list: Train[] = [];
  readonly tune = TRAIN_LAMPS;
  /** live numbers for a probe */
  readonly count = { trains: 0, near: 0, far: 0, bodies: 0 };

  private readonly near: Batch[] = [];
  private readonly far: Batch[] = [];
  private readonly glare: Batch;
  /** by line: its livery's square, its model, and where its cars' meshes for afar are in `far` */
  private readonly square: number[];
  private readonly model: number[];
  /** by model: its leading and its middle car in `near` */
  private readonly nearOf: [number, number][] = [];
  private readonly afar: number[];
  /** where a way runs under the ground: nothing is drawn there */
  private readonly deep: Uint8Array[];
  private readonly night = { value: 1 };
  private readonly trash: { dispose(): void }[] = [];
  private readonly pool: Solid[] = [];
  private readonly solid: RAPIER.Collider[] = [];
  /** the cars that have a body: they push what lies loose on the rails (`things/Shoves.ts`) */
  readonly rolling: Rolling[] = [];
  /** the cars near the eye, for their shade on the ground */
  readonly shade = new TrainShade(new THREE.Vector3(0, HALF.y + 0.25, 0), new THREE.Vector3(HALF.x, HALF.y, HALF.z));
  /** the moment the bodies stand at */
  private readonly steady = new Steady();

  constructor(files: TrainFiles, ways: readonly Way[], shadows: boolean, private readonly physics: { world: RAPIER.World } | null, ground: (x: number, z: number) => number) {
    this.group.name = 'trains';
    const stocks: Stock[] = files.own ? [files, files.own] : [files], models = stocks.map(({ cars }) => [...new Set(cars.liveries.map((l) => l.model))]), all = models.flat();
    const of = (w: Way) => stocks.findIndex(({ cars }) => cars.liveries.some((l) => l.id === w.line.model)), livery = (w: Way) => stocks[of(w)].cars.liveries.findIndex((l) => l.id === w.line.model);
    this.ways = ways.filter((w) => of(w) >= 0);
    this.square = this.ways.map(livery);
    this.model = this.ways.map((w) => all.indexOf(stocks[of(w)].cars.liveries[livery(w)].model));
    this.afar = this.ways.map((w) => 2 * of(w));
    this.deep = this.ways.map((w) => w.on.map((on, i) => (on === 2 && ground(w.p[3 * i], w.p[3 * i + 1]) > w.p[3 * i + 2] + 2.5 ? 1 : 0)));
    const map = (image: ImageBitmap, space: THREE.ColorSpace) => {
      const t = new THREE.Texture(image as unknown as HTMLImageElement);
      (t.flipY = false), (t.colorSpace = space), (t.generateMipmaps = true), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.anisotropy = 8), (t.needsUpdate = true);
      this.trash.push(t);
      return t;
    };
    const night: N = (uniform(1) as N).onRenderUpdate(() => this.night.value);
    stocks.forEach(({ cars, picture, skin }, i) => {
      const body = new TrainMaterial(map(picture, THREE.SRGBColorSpace), map(skin, THREE.NoColorSpace), night, i ? 1 : SIDE);
      // (the town's own train is 10 cm narrower)
      const put = (name: string, from: TrainCars, most: number, look: string, mid: boolean, order: number) => {
        const b = new Batch(`train-${name}`, geometry(from.meshes.find((m) => m.name === name)!), body, ROOM, most, RECORD);
        // (what the windows look into: the same for every car of a mesh)
        b.mesh.userData.trainWindows = { layout: saloon(look, mid ? 1 : 0, i ? 2.85 : 2.95), ends: saloonEnds(look, mid ? 1 : 0) };
        (b.mesh.renderOrder = order), (b.mesh.receiveShadow = shadows);
        this.group.add(b.mesh);
        return b;
      };
      const placed = new Map<string, number>();
      for (const m of models[i]) this.nearOf.push((['head', 'mid'] as const).map((kind) => {
        // (a line whose leading car alone is another shares the middle cars)
        const look = m.split('-')[0], name = [m, look].map((q) => `${q}-${kind}-near`).find((q) => cars.meshes.some((c) => c.name === q))!;
        if (!placed.has(name)) {
          const b = put(name, cars, FEW, look, kind === 'mid', DRAW_ORDER.vehicle + 0.05);
          b.mesh.castShadow = shadows;
          placed.set(name, this.near.push(b) - 1);
        }
        return placed.get(name)!;
      }) as [number, number]);
      // (from afar all trains have one shape)
      for (const kind of ['head', 'mid']) this.far.push(put(`${kind}-far`, files.cars, MANY, models[i][0].split('-')[0], kind === 'mid', DRAW_ORDER.vehicle + 0.06));
      this.trash.push(body);
    });
    const lamps = stocks.flatMap(({ cars }, i) => models[i].map((m) => cars.lamps[m]));
    const places = lamps.flatMap((l) => [l.head, l.tail].flatMap(([x, y, z, half], tail) => [1, -1].map((side) => new THREE.Vector4(side * x, y, z, tail ? half * 5 : half * 8))));
    const glare = glareMaterial(places);
    this.glare = new Batch('train-lamps', quads(), glare, ROOM, MANY / 4, RECORD);
    this.glare.mesh.renderOrder = 3;
    this.group.add(this.glare.mesh);
    this.trash.push(glare);
  }

  /** A frame: `now` = s of the clock everybody shares. */
  update(now: number, dt: number, eye: THREE.Vector3, players: readonly Near[], camera?: THREE.Camera) {
    const { near, far, glare, ways, list, count } = this;
    if (this.steady.frame(now, !this.solid.length)) for (const s of this.pool) if (s.on) this.set(s, now, true);
    trains(ways, now, list);
    if (camera) _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    for (const b of near) b.n = 0;
    for (const b of far) b.n = 0;
    glare.n = 0;
    for (const s of this.pool) s.d = Infinity;
    count.trains = 0;
    this.shade.begin();
    for (const t of list) {
      const w = ways[t.way], { cars } = w.line, long = (w.on.length - 1) * STEP;
      spot(w, t.s, ENDS);
      if (Math.hypot(ENDS[0] - eye.x, ENDS[1] - eye.z) > SIGHT + (cars * CAR) / 2) continue;
      count.trains++;
      for (let i = 0; i < cars; i++) {
        const s = t.s + ((cars - 1) / 2 - i) * CAR, a = s + BOGIES / 2, b = s - BOGIES / 2;
        if (b < 0 || a > long || this.deep[t.way][Math.round(s / STEP)]) continue;
        spot(w, a, ENDS), spot(w, b, ENDS, 3);
        const x = (ENDS[0] + ENDS[3]) / 2, z = (ENDS[1] + ENDS[4]) / 2, y = (ENDS[2] + ENDS[5]) / 2, d = Math.hypot(x - eye.x, z - eye.z, y - eye.y);
        if (d > SIGHT) continue;
        for (const p of players) if (p.solid) this.lend(t, i, Math.hypot(x - p.x, z - p.z));
        this.shade.offer((t.way * 1e9 + t.k) * 100 + i, d, x, y, z, ENDS[0] - ENDS[3], ENDS[2] - ENDS[5], ENDS[1] - ENDS[4]);
        const last = i === cars - 1, head = i === 0 || last, turn = last ? -1 : 1;
        const visible = !camera || _f.intersectsSphere(_s.set(_s.center.set(x, y + 2, z), 10.6)), close = d < NEAR;
        // (a near one out of sight still throws its shadow)
        if (!visible && !(close && near[0].mesh.castShadow)) continue;
        const l = turn / Math.hypot(ENDS[0] - ENDS[3], ENDS[1] - ENDS[4], ENDS[2] - ENDS[5]), into = close ? near[this.nearOf[this.model[t.way]][head ? 0 : 1]] : far[this.afar[t.way] + (head ? 0 : 1)];
        const put = (to: Batch) => {
          const o = to.add(), r = to.data;
          if (o < 0) return;
          (r[o] = x), (r[o + 1] = y), (r[o + 2] = z), (r[o + 3] = turn * t.v * dt);
          (r[o + 4] = (ENDS[0] - ENDS[3]) * l), (r[o + 5] = (ENDS[2] - ENDS[5]) * l), (r[o + 6] = (ENDS[1] - ENDS[4]) * l), (r[o + 7] = this.square[t.way]);
          (r[o + 8] = head ? turn : 0), (r[o + 9] = 0), (r[o + 10] = i % 3 === 2 ? 1 : 0), (r[o + 11] = this.model[t.way]);
        };
        put(into);
        if (head && visible) put(glare);
      }
    }
    for (const b of near) b.commit();
    for (const b of far) b.commit();
    glare.commit();
    (count.near = near.reduce((s, b) => s + b.n, 0)), (count.far = far.reduce((s, b) => s + b.n, 0));
    this.give();
  }

  /** The trains within `reach` m of the listener, the nearest first; how many (after `update`). */
  heard(eye: THREE.Vector3, reach: number, out: Heard[]) {
    return heard(this.ways, this.list, this.deep, eye, reach, out);
  }

  /** a car near a player gets a body, the nearest ones first */
  private lend(t: Train, car: number, d: number) {
    if (!this.physics || d > SOLID) return;
    const { pool } = this;
    let s = pool.find((q) => q.on && q.way === t.way && q.k === t.k && q.car === car);
    if (!s) {
      s = pool.find((q) => !q.on) ?? (pool.length < BODIES ? this.make(this.physics.world) : undefined) ?? pool.reduce((a, b) => (b.d > a.d ? b : a));
      if (s.on && s.d <= d) return;
      (s.way = t.way), (s.k = t.k), (s.car = car), (s.on = true), (s.d = d), (s.roll = rolling());
      this.set(s, this.steady.time, true);
      s.collider.setEnabled(true);
    }
    s.d = Math.min(s.d, d);
  }
  private make(world: RAPIER.World): Solid {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setTranslation(0, HALF.y + 0.25, 0).setFriction(0.3).setRestitution(0).setCollisionGroups(groups(GROUP_PROXY, GROUP_CAR)), body);
    const s: Solid = { body, collider, way: 0, k: 0, car: 0, on: false, d: Infinity, roll: rolling() };
    this.pool.push(s);
    return s;
  }
  private give() {
    this.solid.length = this.rolling.length = 0;
    for (const s of this.pool) {
      if (s.on && s.d === Infinity) {
        s.on = false;
        s.collider.setEnabled(false);
        s.body.setTranslation({ x: 0, y: -500, z: 0 }, false);
      }
      if (s.on) this.solid.push(s.collider), this.rolling.push(s.roll);
    }
    this.count.bodies = this.solid.length;
  }
  /** a body where its car is at a moment */
  private set(s: Solid, now: number, jump: boolean) {
    const w = this.ways[s.way];
    run(w, now - leaves(w, s.k), _run);
    if (_run.s < 0) return;
    const m = _run.s + ((w.line.cars - 1) / 2 - s.car) * CAR;
    spot(w, m + BOGIES / 2, ENDS), spot(w, m - BOGIES / 2, ENDS, 3);
    const dx = ENDS[0] - ENDS[3], dz = ENDS[1] - ENDS[4], dy = ENDS[2] - ENDS[5];
    const p = { x: (ENDS[0] + ENDS[3]) / 2, y: (ENDS[2] + ENDS[5]) / 2, z: (ENDS[1] + ENDS[4]) / 2 }, { roll } = s;
    (roll.pitch = Math.atan2(dy, Math.hypot(dx, dz))), (roll.heading = Math.atan2(dx, dz)), (roll.v = _run.v), (roll.x = p.x), (roll.y = p.y), (roll.z = p.z);
    _q.setFromEuler(_e.set(-roll.pitch, roll.heading, 0));
    if (jump) s.body.setTranslation(p, true), s.body.setRotation(_q, true);
    s.body.setNextKinematicTranslation(p);
    s.body.setNextKinematicRotation(_q);
  }
  /** before each step of the physics */
  step(dt: number) {
    if (!this.solid.length) return;
    const now = this.steady.step(dt);
    for (const s of this.pool) if (s.on) this.set(s, now, false);
  }
  colliders(): readonly RAPIER.Collider[] {
    return this.solid;
  }

  /** the time of day: light behind the windows by night and in the rain */
  dress(p: { lampsOn: number }) {
    this.night.value = p.lampsOn > 0.5 ? 1 : 0;
  }

  dispose() {
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    for (const t of this.trash) t.dispose();
    this.group.clear();
  }
}
