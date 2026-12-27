// What moves in the town besides the players: its owner is `City`. The traffic is worked out in a worker from the
// clock everybody shares (`traffic.worker.ts`), driven here (`Traffic.ts`) and drawn (`TrafficView.ts`); the trains run by
// a timetable of the same clock (`rails.ts`, `Trains.ts`). What is heard of all that: `TownSound.ts`.
import * as THREE from 'three';
import type { RAPIER } from '../../vehicle/PhysicsWorld';
import type { CarSpec } from '../../vehicle/carSpecs';
import type { AudioEngine } from '../../audio/AudioEngine';
import type { ShadeBody, ShadeBox } from '../../render/vehicleShade';
import type { MovingLamps } from '../../render/wetRoad';
import type { CityFiles } from '../City';
import type { CityPhysics } from '../CityPhysics';
import { RELEASED } from '../../release';
import { LevelCrossings, levelCrossings } from './crossings';
import { CLOSED, FLEET, NIGHT, fleetOf } from './fleet';
import { CrossingGates } from './CrossingGates';
import { Parked } from './Parked';
import { Traffic, type Ground, type Player } from './Traffic';
import { TownSound } from './TownSound';
import { railways, type Way } from './rails';
import { Trains, loadTrainFiles } from './Trains';
import { TrafficView, loadTownModels } from './TrafficView';
import { WheelStops } from './WheelStops';
import type { At, Open, Told } from './traffic.worker';

/** a vehicle of the game in the town (`CarVisual`): the own one, another player's, the one in the garage */
export interface Vehicle {
  readonly root: THREE.Object3D;
  readonly spec: CarSpec;
  readonly shade: readonly ShadeBox[];
}

/** the same traffic for everybody: this number is part of it */
const SEED = 20;
/** the people on the pavements (`city/people`, release switch `citypeople`): while they are switched off the traffic drives as if there were none */
const WALKERS = RELEASED.citypeople;
/** the share of the vehicles there are that a machine shows, by the quality's detail (0 low … 3 ultra): fewer are some of the same */
const SHARE = [0.24, 0.38, 0.6, 1];
/** ms between two words to the worker; m the eye moves in a frame when it does not drive but jumps; s the loading screen waits */
const ASK = 250, JUMP = 150, WAIT = 8;
const NONE: readonly RAPIER.Collider[] = [];

const _p = new THREE.Vector3(), _q = new THREE.Quaternion();

/** the railway lines trains run on (`index.lines`): nobody drives across them on the ground */
const RUN = /山手|中央|埼京|総武/;

export class TownLife {
  readonly group = new THREE.Group();
  /** null until the vehicles' models are there (and for good when they cannot be had) */
  traffic: Traffic | null = null;
  parked: Parked | null = null;
  private stops: WheelStops | null = null;
  view: TrafficView | null = null;
  trains: Trains | null = null;
  /**
   * The level crossings that shut for their trains, by the shared clock (`crossings.ts`; release switch `cityline`, null
   * without it). Whoever moves in the town asks here: the traffic, the chauffeur, the arms and the bell. For people on
   * foot: `crossings.at(x, z)`, then `crossings.shut(i, life.now)` before a step onto the rails.
   */
  readonly crossings: LevelCrossings | null;
  /** their arms and lamps, at the posts of the tiles that are here (`City` hands them in) */
  readonly gates: CrossingGates | null;
  readonly sound: TownSound;
  /** the vehicles and the trains' cars near the eye, for their shade on the ground */
  readonly near: ShadeBody[] = [];
  /** everybody's vehicles in the picture, and which of them has a body in this physics world (set by `Game`) */
  vehicles: readonly Vehicle[] = [];
  own: () => Vehicle | null | undefined = () => null;
  /** what it is heard through (set by `Game`; there is none before the player's first touch) */
  audio: () => AudioEngine | null = () => null;
  /** live numbers for a probe */
  readonly stats = { serial: 0, told: 0, late: 0, lag: 0, error: '', noTrains: '' };

  private worker: Worker | null = null;
  private serial = 0;
  private heard = -1;
  /** hears of those that stand parked on a sheet (`STAND` numbers each) as it is told: nothing else is to stand there */
  onParked: ((stands: Float32Array) => void) | null = null;
  /** somebody has been put down (`putDown`) */
  onPutDown: ((v: Vehicle) => void) | null = null;
  private asked = -1e9;
  private time = NaN;
  /** s of the shared clock, evenly from frame to frame */
  now = NaN;
  private readonly eye = new THREE.Vector3(NaN, 0, 0);
  /** a box each (a train one per car), for this frame */
  readonly players: (Player & { of: Vehicle | null })[] = [];
  private count = 0;
  private readonly seen = new Map<ShadeBox, { x: number; z: number; v: number; frame: number }>();
  private frame = 0;
  private over = false;
  private dressed = { lampsOn: 1, rain: 0 };
  private readonly bodies: RAPIER.Collider[] = [];
  private readonly loaded: Promise<unknown>;
  private readonly ways: Way[];

  constructor(files: CityFiles, physics: CityPhysics, farHeight: (x: number, z: number) => number, quality: { detail: number; shadows: boolean }, private readonly clock: () => number) {
    this.group.name = 'town-life';
    this.sound = new TownSound(files.roads);
    this.ways = railways(files.index.tracks, files.index.lines);
    this.crossings = RELEASED.cityline && files.roads ? new LevelCrossings(levelCrossings(files.roads, this.ways)) : null;
    this.gates = this.crossings && new CrossingGates(this.crossings);
    if (this.gates) this.group.add(this.gates.group);
    this.loaded = Promise.all([
      this.load(files, physics, farHeight, quality).catch((e) => {
        this.stats.error = String(e);
        console.warn('no traffic in the town', e);
      }),
      this.railway(physics, farHeight, quality.shadows).catch((e) => {
        this.stats.noTrains = String(e);
        console.warn('no trains in the town', e);
      }),
    ]);
  }

  private async railway(physics: CityPhysics, farHeight: (x: number, z: number) => number, shadows: boolean) {
    const files = await loadTrainFiles();
    if (this.over) return;
    this.trains = new Trains(files, this.ways, shadows, physics, farHeight);
    this.trains.dress(this.dressed);
    this.group.add(this.trains.group);
  }

  private async load(files: CityFiles, physics: CityPhysics, farHeight: (x: number, z: number) => number, quality: { detail: number; shadows: boolean }) {
    if (!files.roads) return;
    // (streets across running rails are driven only where a crossing shuts for the trains)
    const { index } = files, rails = this.crossings ? [] : index.tracks.filter((t) => t.main && t.level === 0 && RUN.test(index.lines[t.name] ?? '')).map((t) => t.pts.filter((_, i) => i % 3 < 2));
    const worker = (this.worker = new Worker(new URL('./traffic.worker.ts', import.meta.url), { type: 'module' }));
    const early: Told[] = [];
    worker.onmessage = (e: MessageEvent<Told>) => (this.traffic ? this.hear(e.data) : void early.push(e.data));
    worker.onerror = (e) => (this.stats.error = e.message || 'worker failed');
    const open: Open = { job: 'open', base: new URL(files.base, location.href).href, stamp: index.stamp, sheets: index.sheets, closed: CLOSED, rails, crossings: [...(this.crossings?.list ?? [])], nights: NIGHT, ranks: FLEET.some((k) => k.waits), walkers: WALKERS, tracks: index.tracks.filter((t) => t.level >= 0).map((t) => t.pts), fleet: fleetOf(FLEET), seed: SEED };
    worker.postMessage(open);
    const models = await loadTownModels(FLEET);
    if (this.over) return;
    const view = (this.view = new TrafficView(FLEET, models, { ...quality, several: !!files.webgpu }, this.near));
    view.dress(this.dressed);
    this.group.add(view.group);
    // (beyond the tiles that stand, the town's coarse ground)
    const ground: Ground = { surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(x, z), heightAt: (x, z) => physics.heightAt(x, z) ?? farHeight(x, z), kindAt: (x, z) => physics.kindAt(x, z), indoors: (x, z, y) => physics.indoors(x, z, y) };
    this.traffic = new Traffic(ground, FLEET, view.builds, files.roads.controllers, physics);
    this.traffic.crossings = this.crossings;
    this.traffic.share = SHARE[Math.min(3, Math.max(0, quality.detail))];
    this.parked = new Parked(this.traffic, FLEET, view.builds, ground);
    this.stops = new WheelStops(quality.shadows);
    this.group.add(this.stops.mesh);
    for (const m of early) this.hear(m);
  }

  private hear(m: Told) {
    if (m.error) (this.stats.error = m.error), console.warn('the town\'s traffic', m.error);
    if (m.parked) this.parked?.tell(m.parked.name, m.parked.stands, m.parked.stripes), this.onParked?.(m.parked.stands);
    if (m.serial !== this.serial || !this.traffic) return;
    this.heard = m.serial;
    for (const s of m.seconds) this.traffic.feed(s);
    this.stats.told = this.traffic.told;
    this.stats.serial = this.heard;
  }

  private ask(x: number, z: number) {
    this.asked = performance.now();
    this.worker?.postMessage({ job: 'at', serial: this.serial, now: this.now, x, z, keep: this.traffic?.old ?? false } satisfies At);
  }
  /** the player is somewhere else at once: everything is told anew for that place */
  private jump(x: number, z: number) {
    this.serial++;
    this.traffic?.clear();
    this.parked?.clear();
    this.now = this.clock() / 1000;
    this.eye.set(x, 0, z);
    this.ask(x, z);
  }

  /** the vehicles round a place (the loading screen waits for them, but not for ever) */
  async gather(x: number, z: number) {
    const until = performance.now() + WAIT * 1000, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    await Promise.race([this.loaded, wait(WAIT * 1000)]);
    if (Number.isNaN(this.now)) this.now = this.clock() / 1000;
    if (!this.traffic || this.over) return;
    if (this.heard !== this.serial || !(Math.hypot(this.eye.x - x, this.eye.z - z) < JUMP)) this.jump(x, z);
    while (this.heard !== this.serial && performance.now() < until && !this.over) await wait(20);
    if (this.heard !== this.serial) this.stats.late++;
  }

  /** Per frame: `time` = the game's clock (evenly from frame to frame, unlike the shared one). */
  update(time: number, eye: THREE.Vector3, camera?: THREE.Camera) {
    const dt = Number.isNaN(this.time) ? 0 : Math.min(0.1, Math.max(0, time - this.time)), clock = this.clock() / 1000;
    this.time = time;
    // on with the frames, and gently towards the shared clock
    const off = clock - this.now - dt;
    this.stats.lag = off;
    if (Math.abs(off) < 1) this.now += dt + Math.min(0.06 * dt, Math.max(-0.06 * dt, off));
    else {
      const far = !(Math.abs(off) < 4);
      this.now = clock;
      if (far) this.jump(eye.x, eye.z);
    }
    const { traffic, view } = this;
    this.meet(dt);
    this.trains?.update(this.now, dt, eye, this.players, camera);
    this.gates?.update(this.now, dt, this.players);
    this.near.length = 0;
    if (traffic && view) {
      if (!(Math.hypot(this.eye.x - eye.x, this.eye.z - eye.z) < JUMP)) this.jump(eye.x, eye.z);
      else if (performance.now() - this.asked > ASK) this.ask(eye.x, eye.z);
      this.eye.set(eye.x, 0, eye.z);
      this.parked!.update(time, eye);
      traffic.update(this.now, dt, eye, this.players, camera);
      view.update(traffic.shown, this.now, dt, camera);
      view.stripe(this.parked!);
      this.stops?.lay(this.parked!);
    }
    this.trains?.shade.add(this.near);
    if (camera) this.sound.update(this.audio(), this.now, dt, eye, camera, traffic, this.trains, this.dressed, this.crossings);
  }

  /** The players' vehicles as the traffic sees them: a box each (a train one per car), and how fast it goes. */
  private meet(dt: number) {
    const own = this.own() ?? null;
    this.frame++;
    this.count = 0;
    for (const v of this.vehicles) this.box(v, v === own, dt);
    // (the vehicle that is chosen stands in the street too)
    if (own && !this.vehicles.includes(own)) this.box(own, true, dt);
    this.players.length = this.count;
    for (const [b, s] of this.seen) if (s.frame !== this.frame) this.seen.delete(b);
  }
  /**
   * A vehicle has just been put down somewhere (a start, R, a battle's grid, a station). Who stands there, or could not
   * stop before it, is gone before the physics' next step: one put into another is pressed half a metre into the road
   * and stays there. (`meet` sees by itself only who has come more than 12 m, and that a frame later. R is often a
   * shorter way: out of a crash, or from beside a queue, into the lane where the queue stands.)
   */
  putDown(v: Vehicle) {
    for (const b of v.shade) this.seen.delete(b);
    this.count = 0;
    this.box(v, v === this.own(), 0);
    for (let k = 0; k < this.count; k++) this.traffic?.part(this.players[k]);
    this.onPutDown?.(v);
  }
  private box(v: Vehicle, solid: boolean, dt: number) {
    if (!v.root.visible) return;
    const cars = v.spec.train ? v.shade.length : 1;
    for (let k = 0; k < cars; k++) {
      const b = v.shade[k];
      if (!b) continue;
      b.node.updateWorldMatrix(true, false);
      _p.copy(b.center).applyMatrix4(b.node.matrixWorld);
      _q.setFromRotationMatrix(b.node.matrixWorld);
      const fx = 2 * (_q.x * _q.z + _q.w * _q.y), fz = 1 - 2 * (_q.x * _q.x + _q.y * _q.y);
      let s = this.seen.get(b);
      const there = !!s;
      if (!s) this.seen.set(b, (s = { x: _p.x, z: _p.z, v: 0, frame: this.frame }));
      const l = Math.hypot(fx, fz) || 1, along = ((_p.x - s.x) * fx + (_p.z - s.z) * fz) / l, put = !there || Math.hypot(_p.x - s.x, _p.z - s.z) > 12;
      // (put somewhere else: that was no speed)
      if (put) s.v = 0;
      else if (dt > 1e-4) s.v += (along / dt - s.v) * Math.min(1, dt / 0.08);
      (s.x = _p.x), (s.z = _p.z), (s.frame = this.frame);
      const p = (this.players[this.count] ??= { x: 0, z: 0, heading: 0, speed: 0, halfLength: 0, halfWidth: 0, solid: false, put: false, of: null });
      this.count++;
      (p.x = _p.x), (p.y = _p.y), (p.z = _p.z), (p.heading = Math.atan2(fx, fz)), (p.speed = s.v), (p.halfLength = b.half.z), (p.halfWidth = b.half.x), (p.solid = solid), (p.put = put), (p.of = v);
    }
  }

  /** before each step of the physics */
  step(dt: number) {
    this.traffic?.step(dt);
    this.trains?.step(dt);
  }
  /** the bodies of vehicles and trains near the player */
  colliders(): readonly RAPIER.Collider[] {
    const cars = this.traffic?.colliders() ?? NONE, trains = this.trains?.colliders() ?? NONE;
    if (!trains.length) return cars;
    this.bodies.length = 0;
    for (const c of cars) this.bodies.push(c);
    for (const c of trains) this.bodies.push(c);
    return this.bodies;
  }
  readonly movingLamps: MovingLamps = (eye, reach, add) => (this.view?.movingLamps(eye, reach, add), this.gates?.movingLamps(eye, reach, add));

  /** the time of day */
  dress(p: { lampsOn: number; rain: number }) {
    (this.dressed.lampsOn = p.lampsOn), (this.dressed.rain = p.rain);
    this.view?.dress(this.dressed);
    this.trains?.dress(this.dressed);
    this.gates?.dress(this.dressed);
  }

  dispose() {
    this.over = true;
    this.worker?.terminate();
    this.sound.dispose();
    this.traffic?.dispose();
    this.view?.dispose();
    this.trains?.dispose();
    this.gates?.dispose();
    this.stops?.dispose();
    this.traffic = this.view = this.parked = this.trains = null;
  }
}
