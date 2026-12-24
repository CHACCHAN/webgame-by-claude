// The people of the town: their owner is `City`, as it is of the traffic. Who is where is worked out in a worker from the
// clock everybody shares (`people.worker.ts`), moved here (`Walkers.ts`) and drawn (`PeopleView.ts`). Behind the release
// switch `citypeople`; without their files the town has none, and nothing else changes.
import * as THREE from 'three';
import type { CityFiles } from '../City';
import type { CityPhysics } from '../CityPhysics';
import { PeopleView, loadPeopleFiles, type PeopleFiles } from './PeopleView';
import { Walkers } from './Walkers';
import type { Person } from './gait';
import { lookOf } from './looks';
import type { Ask, Told } from './told';

/** the share of the people there are that a machine shows, by the quality's detail (0 low … 3 ultra): fewer are some of the same */
const SHARE = [0.2, 0.5, 0.8, 1];
/** × the distances from which people are drawn with fewer triangles, by the same */
const REACH = [0.6, 0.75, 0.9, 1];
/** ms between two words to the worker; m the eye moves in a frame when it does not drive but jumps; s the loading screen waits */
const ASK = 250, JUMP = 150, WAIT = 5;

export class People {
  readonly group = new THREE.Group();
  /**
   * Null until their files are there (and for good when they cannot be had). It is made behind a loading screen only
   * (`gather`), whose compile builds its shaders: when the files come later than that waits, the streets stay empty until
   * the next one.
   */
  view: PeopleView | null = null;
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

  constructor(files: CityFiles, physics: CityPhysics, farHeight: (x: number, z: number) => number, private readonly quality: { detail: number; shadows: boolean }) {
    this.group.name = 'town-people';
    const detail = Math.min(3, Math.max(0, quality.detail));
    this.walkers = new Walkers({ surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(x, z) });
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
    worker.postMessage({ type: 'open', base: new URL(files.base, location.href).href, stamp: files.index.stamp } satisfies Ask);
    this.made = await loadPeopleFiles(detail < 2);
  }
  private open() {
    if (this.view || !this.made || this.over) return;
    const detail = Math.min(3, Math.max(0, this.quality.detail)), view = (this.view = new PeopleView(this.made, { shadows: this.quality.shadows, reach: REACH[detail], gathers: detail === 3 }));
    this.made = null;
    view.dress(this.dressed);
    this.group.add(view.group);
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

  /** the people round a place at a second of the shared clock (the loading screen waits for them, but not for long) */
  async gather(x: number, z: number, now: () => number) {
    const until = performance.now() + WAIT * 1000, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    if (!this.view) await Promise.race([this.loaded, wait(WAIT * 1000)]);
    this.open();
    if (!this.view || this.over) return;
    if (this.heard !== this.serial || !(Math.hypot(this.eye.x - x, this.eye.z - z) < JUMP)) this.jump(x, z, now());
    while (this.heard !== this.serial && performance.now() < until && !this.over && !this.stats.error) await wait(20);
    if (this.heard !== this.serial) this.stats.late++;
  }

  /** Per frame: `now` = the clock everybody shares, evenly from frame to frame (`TownLife.now`). */
  update(now: number, eye: THREE.Vector3, camera?: THREE.Camera) {
    const { view, walkers } = this;
    if (!view || Number.isNaN(now)) return;
    const t = performance.now(), dt = Number.isNaN(this.time) ? 0 : Math.min(0.1, Math.max(0, now - this.time));
    this.time = now;
    if (!(Math.hypot(this.eye.x - eye.x, this.eye.z - eye.z) < JUMP)) this.jump(eye.x, eye.z, now);
    else if (t - this.asked > ASK) this.ask(eye.x, eye.z, now);
    this.eye.set(eye.x, 0, eye.z);
    walkers.update(now, dt, eye);
    view.update(this.posed.length ? this.posed : walkers.shown, now, dt, camera);
    this.stats.ms += (performance.now() - t - this.stats.ms) * 0.05;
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
    this.view = null;
  }
}
