// The people of the town: their owner is `City`, as it is of the traffic. Who is where is worked out in a worker from the
// clock everybody shares (`people.worker.ts`), moved here (`Walkers.ts`) and drawn (`PeopleView.ts`). Behind the release
// switch `citypeople`; without their files the town has none, and nothing else changes.
import * as THREE from 'three';
import type { CityFiles, CityQuality } from '../City';
import type { CityPhysics } from '../CityPhysics';
import { MODE } from '../traffic/Traffic';
import type { Things } from '../things/Things';
import type { TownLife } from '../traffic/TownLife';
import type { LevelCrossings } from '../traffic/crossings';
import { PeopleView, loadPeopleFiles, type PeopleFiles } from './PeopleView';
import { Walkers } from './Walkers';
import { Closed } from './closed';
import type { Person } from './gait';
import { lookOf } from './looks';
import { standingOf } from './round';
import type { Ask, Told } from './told';

/** the share of the people there are that a machine shows, by the quality's detail (0 low … 3 ultra): fewer are some of the same */
const SHARE = [0.2, 0.5, 0.8, 1];
/** × the distances from which people are drawn with fewer triangles, by the same; × the first of them once more */
const REACH = [0.6, 0.75, 0.9, 1], NEAR = [0.6, 0.6, 0.6, 1];
/** ms between two words to the worker; m the eye moves in a frame when it does not drive but jumps; s the loading screen waits */
const ASK = 250, JUMP = 150, WAIT = 5;
/** s it waits once more when their files came while it was busy with the houses */
const AGAIN = 1;
/** s of the clock that are no frame but a leap; m from the eye (east and south) within which vehicles are minded */
const LEAP = 2.5, MINDED = 190;

export class People {
  readonly group = new THREE.Group();
  /**
   * Null until their files are there and their shaders built (and for good when the files cannot be had). Behind a
   * loading screen (`gather`) it goes into the town as it is, and that screen's compile builds its shaders. When the files
   * come later than that, somebody is looking: they are built beside the picture first (`compile`), then it goes in.
   */
  view: PeopleView | null = null;
  /** builds what an object is drawn with while it is not in the scene yet (`Game.compileObject`; none: it goes in as it is) */
  compile: ((o: THREE.Object3D, stale: () => boolean) => Promise<unknown> | null) | null = null;
  readonly walkers: Walkers;
  /** for a sheet or a probe: these are drawn instead of who is really there (`tools/people-sheet.cjs`) */
  readonly posed: Person[] = [];
  readonly lookOf = lookOf;
  /** live numbers for a probe; `ms`: what a frame costs the page */
  readonly stats = { serial: 0, told: 0, late: 0, error: '', ms: 0 };

  private worker: Worker | null = null;
  private serial = 0;
  private heard = -1;
  private asked = -1e9;
  private time = NaN;
  private readonly eye = new THREE.Vector3(NaN, 0, 0);
  private over = false;
  private dressed = { night: 1, rain: 0 };
  private readonly loaded: Promise<unknown>;
  private made: PeopleFiles | null = null;
  /** a loading screen is up whose compile is still to come */
  private behind = true;
  /** the way the eye looks */
  private readonly to = { x: 0, z: 1 };

  constructor(files: CityFiles, physics: CityPhysics, farHeight: (x: number, z: number) => number, private readonly quality: Pick<CityQuality, 'detail' | 'shadows' | 'relief'>, private readonly crossings: LevelCrossings | null = null) {
    this.group.name = 'town-people';
    const detail = Math.min(3, Math.max(0, quality.detail));
    const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.heightAt(x, z));
    this.walkers = new Walkers({ surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(x, z), land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z), closed: closed.at });
    this.walkers.share = SHARE[detail];
    this.loaded = this.load(files, detail).catch((e) => {
      this.stats.error = String(e);
      console.warn('no people in the town', e);
    });
  }

  private async load(files: CityFiles, detail: number) {
    if (!files.roads) return;
    const worker = (this.worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' }));
    worker.onmessage = (e: MessageEvent<Told>) => this.hear(e.data);
    worker.onerror = (e) => (this.stats.error = e.message || 'worker failed');
    worker.postMessage({ type: 'open', base: new URL(files.base, location.href).href, stamp: files.index.stamp, crossings: [...(this.crossings?.list ?? [])] } satisfies Ask);
    // (whole, and with their threads, they are 90 MB more on the card: who sees threads has `ultra`)
    this.made = await loadPeopleFiles(detail < 3);
    if (!this.behind) await this.late();
  }
  private make() {
    if (this.view || !this.made || this.over) return null;
    const detail = Math.min(3, Math.max(0, this.quality.detail)), view = new PeopleView(this.made, { shadows: this.quality.shadows, reach: REACH[detail], near: NEAR[detail] });
    this.made = null;
    view.dress(this.dressed);
    return view;
  }
  private open(view = this.make()) {
    if (!view) return;
    view.dress(this.dressed);
    this.group.add((this.view = view).group);
  }
  /** the files are there while somebody looks */
  private async late() {
    const view = this.make();
    if (!view) return;
    await this.compile?.(view.group, () => this.over)?.catch(() => undefined);
    // (nothing is freed under its compile)
    if (this.over) view.dispose();
    else this.open(view);
  }

  private hear(m: Told) {
    if (m.type === 'failed') {
      this.stats.error = m.message;
      console.warn('the town\'s people', m.message);
      return;
    }
    if (m.serial !== this.serial) return;
    for (const t of m.ticks) this.walkers.feed(t);
    (this.heard = this.stats.serial = m.serial), (this.stats.told = this.walkers.told);
  }

  private get hour() {
    return this.dressed.rain > 0.5 ? 'rain' : this.dressed.night > 0.5 ? 'night' : 'dawn';
  }
  private ask(x: number, z: number, now: number) {
    this.asked = performance.now();
    this.worker?.postMessage({ type: 'at', x, z, now, serial: this.serial, hour: this.hour } satisfies Ask);
  }
  /** the player, or the hour, is somewhere else at once: everything is told anew for that */
  private jump(x: number, z: number, now: number) {
    this.serial++;
    this.walkers.clear();
    this.eye.set(x, 0, z);
    this.ask(x, z, now);
  }

  /**
   * The people round a place at a second of the shared clock (the loading screen waits for them, but not for long);
   * `hour`: the time of day that is to be shown there (none said: the one that is). `last`: everything else is there, and the
   * screen's compile comes next: what has come of theirs meanwhile goes in, and nothing more is waited for.
   */
  async gather(x: number, z: number, now: () => number, hour?: { night: number; rain: number }, last = false) {
    const secs = last ? AGAIN : WAIT, until = performance.now() + secs * 1000, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    if (hour) this.dress(hour);
    this.walkers.unseen = true;
    if (!this.view && !last) await Promise.race([this.loaded, wait(secs * 1000)]);
    this.open();
    if (last) this.behind = false;
    if (!this.view || this.over) return;
    if (this.heard !== this.serial || !(Math.hypot(this.eye.x - x, this.eye.z - z) < JUMP)) this.jump(x, z, now());
    while (this.heard !== this.serial && performance.now() < until && !this.over && !this.stats.error) {
      await wait(20);
      // (its sheets may take longer to come than the worker works on without being asked again)
      if (performance.now() - this.asked > ASK) this.ask(x, z, now());
    }
    if (this.heard !== this.serial) this.stats.late++;
  }

  /**
   * Per frame: `now` = the clock everybody shares, evenly from frame to frame (`TownLife.now`; while it stands, so do they);
   * `life`: the vehicles they get out of the way of.
   */
  update(now: number, eye: THREE.Vector3, camera?: THREE.Camera, life?: Pick<TownLife, 'players' | 'traffic'>) {
    const { view, walkers } = this;
    if (!view || Number.isNaN(now)) return;
    const t = performance.now(), dt = Number.isNaN(this.time) ? 0 : Math.min(0.1, Math.max(0, now - this.time));
    // (the clock is somewhere else at once: it was held, for a photo, or put right)
    const leaps = Math.abs(now - this.time) > LEAP;
    this.time = now;
    if (leaps || !(Math.hypot(this.eye.x - eye.x, this.eye.z - eye.z) < JUMP)) this.jump(eye.x, eye.z, now);
    else if (t - this.asked > ASK) this.ask(eye.x, eye.z, now);
    this.eye.set(eye.x, 0, eye.z);
    this.meet(eye, dt, life);
    if (camera) (this.to.x = -camera.matrixWorld.elements[8]), (this.to.z = -camera.matrixWorld.elements[10]);
    // (from now on somebody looks: whoever is told of comes in gently)
    walkers.unseen = false;
    walkers.update(now, dt, eye, camera ? this.to : undefined);
    view.update(this.posed.length ? this.posed : walkers.shown, now, dt, camera, !!this.quality.relief);
    this.stats.ms += (performance.now() - t - this.stats.ms) * 0.05;
  }

  /** the vehicles near the eye, as those on foot see them */
  private meet(eye: THREE.Vector3, dt: number, life?: Pick<TownLife, 'players' | 'traffic'>) {
    const { aside } = this.walkers;
    aside.begin(eye.x, eye.z);
    if (life) {
      for (const p of life.players) aside.add(p, p.x, p.y ?? NaN, p.z, p.heading, p.speed, p.halfLength, p.halfWidth, false, dt);
      const { traffic } = life;
      if (traffic) {
        // (nobody has to mind what stands parked: their ways lead round it)
        for (const c of traffic.shown) if (c.mode !== MODE.parked && Math.abs(c.x - eye.x) < MINDED && Math.abs(c.z - eye.z) < MINDED) aside.add(c, c.x, c.y, c.z, c.heading, c.v, c.kind.length / 2, c.kind.width / 2, c.mode !== MODE.loose, dt);
        for (const h of traffic.horns) this.walkers.horn(h.x, h.z);
      }
    }
    aside.end();
  }
  /** what stands loosely in the streets: from now on they go round it */
  goRound(things: Things) {
    this.walkers.round.standing = standingOf(things);
  }
  /** a horn is sounded at a place */
  horn(x: number, z: number) {
    this.walkers.horn(x, z);
  }

  /** the time of day */
  dress(p: { night: number; rain: number }) {
    const hour = this.hour;
    (this.dressed.night = p.night), (this.dressed.rain = p.rain);
    this.view?.dress(this.dressed);
    // (another hour, other people)
    if (this.hour !== hour) this.eye.x = NaN;
  }

  dispose() {
    this.over = true;
    this.worker?.terminate();
    this.view?.dispose();
    this.view = this.made = null;
    this.walkers.clear();
  }
}
