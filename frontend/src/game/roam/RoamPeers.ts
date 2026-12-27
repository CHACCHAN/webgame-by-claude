import * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import { newExhaustState, type ExhaustState } from '../fx/Exhaust';
import { paintFor } from '../net/RemoteRacers';
import type { RoamPeer } from '../net/RoamNet';
import { CarVisual } from '../render/CarVisual';
import { ensureVehicleModels, vehicleModelKey, vehicleModelReady } from '../render/vehicleModels';
import type { Track } from '../track/Track';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { specForLivery } from '../vehicle/trains';
import { warmUp } from './warmUp';

/**
 * The other players' vehicles in the town, drawn: up to `most` of those within `reach`, the nearest first. Somebody
 * arriving must never make a frame stand still: the model is fetched in the background, one vehicle is built at a time
 * and the first of a model in steps (`warmUp.ts`), and it goes into the scene once its shaders are made (`compile`, as
 * the garage does it). Where they are, whether they can be touched and who they are is `RoamNet`'s.
 */

export interface PeerStage {
  root: THREE.Object3D;
  shadows: boolean;
  track: Track;
  /** how many are drawn at most, and how far away (m) */
  most: number;
  reach: number;
  rideHeight(car: CarId): number;
  /** null: a renderer that cannot */
  compile(o: THREE.Object3D, stale: () => boolean): Promise<unknown> | null;
  /** the level of the vehicles' lamps at this time of day (`CarVisual.setHeadlights`) */
  lamps(): number;
  /** somebody has been put down somewhere (R, a grid, a station): the traffic makes room there, as it does on his own screen */
  putDown?(v: CarVisual): void;
}

interface Drawn {
  peer: RoamPeer;
  /** what it was built for: another vehicle or paint is another visual */
  key: string;
  visual: CarVisual | null;
  state: 'model' | 'build' | 'shown';
  /** not to be built before this time (ms, the page's): the last try failed */
  again: number;
  /** in the scene and seen */
  visible: boolean;
  /** s it has been out of reach: it is taken down after a while */
  away: number;
  spin: number;
  epoch: number | undefined;
  /** its height (m), for the name over it */
  top: number;
  fx: { speed: number; th?: number; rp?: number };
  exhaust: ExhaustState;
  heard: boolean;
}

/** a vehicle keeps its place in the picture up to so much beyond the reach (m), and its visual for so long after (s) */
const SLACK = 60, KEEP = 12;
/** a vehicle is shown once its shaders are made, or after this long (ms) if that never comes back */
const COMPILE_WAIT = 4000;
/** … and one whose building failed is tried again after so long (ms) */
const AGAIN = 5000;
/** engines are heard of so many, up to so far (m) */
const VOICES = 3, HEARD = 110;
const _box = new THREE.Box3();

export class RoamPeers {
  private readonly all = new Map<number, Drawn>();
  /** one at a time */
  private building = false;
  private readonly compiling = new Map<CarVisual, Promise<unknown>>();
  private gone = false;
  /** the models whose first vehicle has been prepared (`warmUp`) since they were fetched, and who waits for the next frame */
  private readonly warm = new Set<string>();
  private waiting: (() => void)[] = [];
  /** built so far, and the longest single build on the main thread (ms): for a probe */
  readonly stats = { built: 0, longest: 0 };

  constructor(private readonly stage: PeerStage) {}

  /**
   * Per frame, after `RoamNet.frame`. `peers`: everybody who can be drawn, the nearest first. `wallMs`: of the clock on
   * the wall since the last frame (the packets speak in its seconds; `timeScale` of the physics' to one of it).
   */
  update(peers: readonly RoamPeer[], dt: number, wallMs: number, timeScale = 1) {
    const { most, reach } = this.stage;
    const wanted = new Set<number>();
    for (const p of peers) {
      if (wanted.size >= most) break;
      const had = this.all.get(p.id);
      if (p.distance > reach + (had?.visible ? SLACK : 0)) continue;
      wanted.add(p.id);
      const key = `${p.car}|${p.color ?? ''}`;
      if (had && (had.key !== key || had.peer !== p)) this.remove(p.id, had);
      if (!this.all.has(p.id)) this.all.set(p.id, { peer: p, key, visual: null, state: 'model', again: 0, visible: false, away: 0, spin: 0, epoch: undefined, top: 1.4, fx: { speed: 0 }, exhaust: newExhaustState(), heard: false });
    }
    for (const [id, d] of this.all) {
      const on = wanted.has(id);
      d.away = on ? 0 : d.away + dt;
      if (d.away > KEEP) {
        this.remove(id, d);
        continue;
      }
      if (d.state !== 'shown' || !d.visual) continue;
      if (on !== d.visible) d.visual.root.visible = d.visible = on;
      if (on) this.pose(d, dt, wallMs, timeScale);
    }
    // (whoever waits for the next frame goes on; what begins in this one waits for the one after it)
    for (const go of this.waiting.splice(0)) go();
    this.next(wanted);
  }

  /** the next frame has come */
  private readonly frame = () => new Promise<void>((r) => this.waiting.push(r));

  private pose(d: Drawn, dt: number, wallMs: number, timeScale: number) {
    const v = d.visual!, p = d.peer.pose;
    d.fx.speed = p.speed / timeScale;
    d.fx.th = p.throttle;
    d.fx.rp = p.rpm;
    d.spin += (p.speed / CAR_SPECS[d.peer.car].wheelRadius) * (wallMs / 1000);
    // (put somewhere: a train's cars stand behind it there, they do not come along through the houses)
    const put = d.epoch !== p.epoch;
    if (put) {
      d.epoch = p.epoch;
      v.rig.train?.startOnTrack(this.stage.track);
    }
    v.syncFromPose({ position: p.position, quaternion: p.quaternion, steer: p.steer, wheelRotations: [d.spin, d.spin, d.spin, d.spin] }, dt);
    if (put) this.stage.putDown?.(v);
    v.setBrakeLights(p.brake);
    v.rig.tank?.setAim(p.turret, p.gunPitch);
  }

  /** The nearest one that is wanted and not there yet: its model first, then the vehicle. */
  private next(wanted: ReadonlySet<number>) {
    if (this.building || this.gone) return;
    for (const id of wanted) {
      const d = this.all.get(id)!;
      if (d.state !== 'model' || d.again > performance.now()) continue;
      const paint = paintFor(d.peer.car, d.peer.color), model = { carId: d.peer.car, color: paint };
      this.building = true;
      const over = () => void (this.building = false);
      if (!vehicleModelReady(model)) {
        this.warm.delete(vehicleModelKey(d.peer.car, paint));
        void ensureVehicleModels([model], { background: true, stale: () => this.gone || this.all.get(id) !== d }).then(over, over);
        return;
      }
      void this.build(id, d, paint).then(over, (e: unknown) => {
        over();
        console.warn('a vehicle of the town could not be built', e);
        if (this.all.get(id) !== d || d.state !== 'build') return;
        // (as if he had just come, but not at once: what fails at once would fail in every frame)
        this.remove(id, d);
        this.all.set(id, { ...d, visual: null, state: 'model', again: performance.now() + AGAIN, visible: false });
      });
      return;
    }
  }

  private async build(id: number, d: Drawn, paint: string) {
    d.state = 'build';
    const { stage } = this, spec = specForLivery(CAR_SPECS[d.peer.car], paint), key = vehicleModelKey(d.peer.car, paint);
    const stale = () => this.gone || this.all.get(id) !== d;
    let warmed: (() => void) | null = null;
    if (!this.warm.has(key)) {
      warmed = await warmUp(spec, paint, stage.shadows, async () => (await this.frame(), !stale()));
      if (stale()) return warmed();
      this.warm.add(key);
    }
    const t0 = performance.now();
    const visual = new CarVisual(spec, { driven: true, headlights: true, shadows: stage.shadows, rideHeight: stage.rideHeight(d.peer.car), bodyColor: paint });
    warmed?.();
    d.visual = visual;
    // (compiled as it will look, where it will stand)
    visual.setHeadlights(stage.lamps(), true);
    visual.root.position.copy(d.peer.pose.position);
    visual.root.quaternion.copy(d.peer.pose.quaternion);
    visual.rig.train?.startOnTrack(stage.track);
    visual.refresh();
    visual.root.updateMatrixWorld(true);
    d.top = visual.spec.train ? 4 : _box.setFromObject(visual.rig.root).max.y - visual.root.position.y;
    if (!Number.isFinite(d.top) || d.top > 6) d.top = 2;
    this.stats.built++;
    this.stats.longest = Math.max(this.stats.longest, performance.now() - t0);
    // (every vertex of a car is read for its shade on the ground, once per model: not in the frame that first shows it)
    const pause = async () => (await this.frame(), !stale());
    if (!(await pause())) return;
    await visual.measureShade(pause);
    if (stale() || !(await pause())) return;
    // (with what it shows only at times beside it: a pop-up lamp's lens, lit)
    const later = visual.laterStates(), group = new THREE.Group().add(visual.root, ...later);
    const run = stage.compile(group, stale);
    if (run) {
      const settled = run.catch(() => undefined).then(() => {
        for (const m of later) (m.material as THREE.Material).dispose();
        this.compiling.delete(visual);
      });
      this.compiling.set(visual, settled);
      await Promise.race([settled, new Promise((r) => setTimeout(r, COMPILE_WAIT))]);
    }
    if (stale()) return;
    d.state = 'shown';
    d.visible = true;
    d.epoch = undefined;
    stage.root.add(visual.root);
  }

  /** The names' places: over each vehicle (world; false: it is not drawn). */
  over(id: number, out: THREE.Vector3) {
    const d = this.all.get(id);
    if (!d?.visible || !d.visual) return false;
    out.copy(d.visual.root.position);
    out.y += d.top + 0.35;
    return true;
  }

  /** Somebody's vehicle, while it is drawn. */
  visual(id: number) {
    const d = this.all.get(id);
    return d?.visible ? d.visual : null;
  }

  /** Every vehicle in the picture with what its exhaust needs, as `RemoteRacers.forEachExhaust`. */
  forEach(cb: (visual: CarVisual, fx: Drawn['fx'], state: ExhaustState, distance: number) => void) {
    for (const d of this.all.values()) if (d.visible && d.visual) cb(d.visual, d.fx, d.exhaust, d.peer.distance);
  }

  /** The nearest engines, as far as they are heard. */
  sound(audio: AudioEngine, eye: THREE.Vector3) {
    this.audioOf = audio;
    let n = 0;
    const near = [...this.all.values()].filter((d) => d.visible && d.visual).map((d) => ({ d, m: d.visual!.root.position.distanceTo(eye) })).sort((a, b) => a.m - b.m);
    const on = new Set<Drawn>();
    for (const { d, m } of near) {
      if (n >= VOICES || m > HEARD + (d.heard ? 15 : 0)) break;
      n++;
      on.add(d);
      d.heard = true;
      const spec = d.visual!.spec, e = audio.engine(`peer${d.peer.id}`, spec), p = d.peer.pose, rpm = Math.max(p.rpm * spec.engine.redline, spec.engine.idleRpm);
      const level = Math.max(0, 1 - m / HEARD);
      if ('distance' in e) e.distance(m);
      if ('motion' in e) e.motion(p.speed, 0);
      e.update(rpm, p.throttle, 0, level * level * 0.85, spec.engine.redline, p.brake ? 1 : 0);
    }
    for (const d of this.all.values()) if (d.heard && !on.has(d)) this.mute(d, audio);
  }

  /** nobody is heard (a pause, the world is left) */
  silence(audio: AudioEngine) {
    for (const d of this.all.values()) if (d.heard) this.mute(d, audio);
  }

  private mute(d: Drawn, audio: AudioEngine) {
    d.heard = false;
    audio.removeEngine(`peer${d.peer.id}`);
  }

  /** at another time of day */
  relight() {
    for (const d of this.all.values()) d.visual?.setHeadlights(this.stage.lamps());
  }

  /** what is there now: for a probe */
  list() {
    return [...this.all.values()].map((d) => ({ id: d.peer.id, name: d.peer.name, car: d.peer.car, state: d.state, visible: d.visible, distance: Math.round(d.peer.distance), at: d.visual ? d.visual.root.position.toArray().map((x) => Math.round(x * 10) / 10) : null }));
  }

  /** whose sounds have to go with a vehicle */
  private audioOf: AudioEngine | null = null;

  private remove(id: number, d: Drawn) {
    this.all.delete(id);
    if (d.heard && this.audioOf) this.mute(d, this.audioOf);
    const v = d.visual;
    if (!v) return;
    v.root.removeFromParent();
    // (never while its compile is out)
    const out = this.compiling.get(v);
    if (out) void out.then(() => v.dispose());
    else v.dispose();
  }

  dispose() {
    this.gone = true;
    // (whoever waits for a frame sees that it is over)
    for (const go of this.waiting.splice(0)) go();
    for (const [id, d] of this.all) this.remove(id, d);
  }
}
