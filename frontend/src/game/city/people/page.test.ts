import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityFiles } from '../City';
import type { CityPhysics } from '../CityPhysics';
import { People } from './People';
import type { PeopleFiles } from './PeopleView';
import { readFigures } from './figures';
import { FIELD, FIELDS, KIND, MODE, TICKS, type Ask, type Told } from './told';

// Their files come when the test says so, and their worker is this one: everybody it is asked about stands round the place.
let come: (files: PeopleFiles) => void = () => {};
vi.mock('./PeopleView', async (real) => ({ ...(await real<typeof import('./PeopleView')>()), loadPeopleFiles: () => new Promise((r) => (come = r)) }));
const figures = readFigures(new Uint8Array(gunzipSync(readFileSync(new URL('../../../../public/models/people/people.bin', import.meta.url)))));
const picture = { width: 2048, height: 1504, close() {} } as unknown as ImageBitmap, files = (): PeopleFiles => ({ figures, cloth: picture, dye: picture });

let asked: Extract<Ask, { type: 'at' }>[] = [], silent = 0;
class Teller {
  onmessage: ((e: { data: Told }) => void) | null = null;
  terminate() {}
  postMessage(m: Ask) {
    if (m.type !== 'at') return;
    asked.push(m);
    // (as the worker is while its sheets are on their way: it rests until it is asked again)
    if (silent-- > 0) return;
    const from = Math.floor(m.now * TICKS), data = new Float32Array(4 * FIELDS);
    for (let i = 0; i < 4; i++) (data[i * FIELDS + FIELD.x] = m.x + 3 + i), (data[i * FIELDS + FIELD.z] = m.z + 10), (data[i * FIELDS + FIELD.mode] = MODE.look), (data[i * FIELDS + FIELD.there] = 1), (data[i * FIELDS + FIELD.kind] = KIND.casual);
    const ticks = Array.from({ length: 14 }, (_, k) => ({ t: from - 1 + k, ids: Uint32Array.from([4, 8, 12, 16]), data: data.slice() }));
    queueMicrotask(() => this.onmessage?.({ data: { type: 'ticks', serial: m.serial, ticks } }));
  }
}
const land = { tileAt: () => null, heightAt: () => 0, surface: () => 0, kindAt: () => 1 } as unknown as CityPhysics;
const town = { base: '/city/shinjuku', index: { stamp: 'x' }, roads: {} } as unknown as CityFiles;
const NIGHT = { night: 1, rain: 0 }, RAIN = { night: 1, rain: 1 };
const people = () => new People(town, land, () => 0, { detail: 3, shadows: false });
const soon = () => new Promise((r) => setTimeout(r, 0));
const eye = new THREE.Vector3(0, 1.5, 0), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3000);
camera.position.copy(eye), camera.lookAt(0, 1.5, 10), camera.updateMatrixWorld(true);

beforeEach(() => {
  (asked = []), (silent = 0);
  vi.stubGlobal('Worker', Teller);
  vi.stubGlobal('location', { href: 'http://127.0.0.1/' });
});
afterEach(() => vi.unstubAllGlobals());

describe('the people behind the loading screen', () => {
  it('are asked for once, for the hour that will be shown', async () => {
    const p = people();
    come(files());
    await p.gather(0, 0, () => 1000, RAIN);
    p.dress(RAIN);
    p.update(1000, eye, camera);
    expect(asked.map((a) => a.hour)).toEqual(['rain']);
    // (and whoever is there when the screen goes is there wholly)
    expect(p.walkers.shown.map((w) => w.there)).toEqual([1, 1, 1, 1]);
    p.dispose();
  });

  it('are asked for again while no word comes: the worker may rest before its sheets are there', async () => {
    const p = people(), t0 = performance.now();
    silent = 2;
    come(files());
    await p.gather(0, 0, () => 1000, RAIN);
    expect(asked.length).toBe(3);
    expect(performance.now() - t0).toBeLessThan(2000);
    p.update(1000, eye, camera);
    expect(p.walkers.shown.length).toBe(4);
    p.dispose();
  });
  it('go in when their files come while the houses are still on their way: that screen builds their shaders', async () => {
    vi.useFakeTimers();
    const p = people(), compile = vi.fn(() => Promise.resolve());
    p.compile = compile;
    const first = p.gather(0, 0, () => 1000, NIGHT);
    await vi.advanceTimersByTimeAsync(5100);
    await first;
    expect(p.view).toBeNull();
    come(files());
    await vi.advanceTimersByTimeAsync(10);
    const second = p.gather(0, 0, () => 1000, NIGHT, true);
    await vi.advanceTimersByTimeAsync(100);
    await second;
    vi.useRealTimers();
    expect(p.group.children).toHaveLength(1);
    expect(p.walkers.shown).toHaveLength(4);
    expect(compile).not.toHaveBeenCalled();
    p.dispose();
  });
});

describe('people whose files come when somebody is driving', () => {
  /** the loading screen has gone, and there was nothing of theirs */
  const driving = async () => {
    vi.useFakeTimers();
    const p = people(), first = p.gather(0, 0, () => 1000, NIGHT);
    await vi.advanceTimersByTimeAsync(5100);
    await first;
    await p.gather(0, 0, () => 1000, NIGHT, true);
    vi.useRealTimers();
    p.update(1000, eye, camera);
    return p;
  };

  it('are not in the scene before their shaders are built, and then come in gently', async () => {
    const p = await driving();
    let built = () => {}, shown: THREE.Object3D | null = null;
    p.compile = (o) => ((shown = o), new Promise<void>((r) => (built = r)));
    come(files());
    await soon();
    expect(shown).not.toBeNull();
    expect(p.group.children).toHaveLength(0);
    p.dress(RAIN);
    p.update(1000.1, eye, camera);
    built();
    await soon();
    expect(p.group.children).toEqual([shown]);
    p.update(1000.2, eye, camera);
    await soon();
    let most = 0, was = 0;
    for (let i = 1; i <= 60; i++) {
      p.update(1000.2 + i / 60, eye, camera);
      const there = p.walkers.shown[0].there;
      (most = Math.max(most, there - was)), (was = there);
    }
    expect(was).toBe(1);
    expect(most).toBeLessThan(0.05);
    p.dispose();
  });

  it('are freed after their compile, not under it, when the town is left meanwhile', async () => {
    const p = await driving();
    let built = () => {}, freed = 0, wanted = () => true;
    p.compile = (o, stale) => {
      (o.children[0] as THREE.Mesh).geometry.addEventListener('dispose', () => freed++);
      wanted = () => !stale();
      return new Promise<void>((r) => (built = r));
    };
    come(files());
    await soon();
    p.dispose();
    expect([wanted(), freed]).toEqual([false, 0]);
    built();
    await soon();
    expect([p.group.children.length, freed]).toEqual([0, 1]);
  });
});
