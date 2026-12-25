import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { City, openCity } from '../city/City';
import { CityStream, geometryOf, type CityMaterials } from '../city/CityStream';
import { FORMAT, OTHER_FORMAT, SHEET, type CityIndex } from '../city/format';
import type { Answer, Ask, Hello } from '../city/protocol';

// The town's workers as the page sees them. What comes back is the test's: `answer` null = the worker says nothing.
const workers: Builder[] = [];
let answer: (ask: Ask) => Omit<Answer, 'id' | 'ms'> | null = () => null;
class Builder {
  onmessage: ((e: { data: Answer }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
  postMessage(m: Hello | Ask) {
    if (m.job === 'hello') return;
    const a = answer(m);
    if (a) queueMicrotask(() => this.onmessage?.({ data: { id: m.id, ms: 0, ...a } }));
  }
}

/** the floor of an open cut there, for a test (m) */
let floor: number | null = null;
/** loading the town at the middle of its only sheet: how it ends */
function loading(off?: AbortSignal) {
  const plain = new THREE.MeshBasicMaterial(), materials = new Proxy({}, { get: () => plain }) as CityMaterials;
  const stream = new CityStream({ sheets: ['0_0'], towns: [], guides: [], stamp: 't' } as unknown as CityIndex & { stamp: string }, 'http://town/', [], materials, { near: 170, far: 620 }, false, false);
  const city = { stream, terrain: { heightAt: () => 0 }, physics: { surface: (x: number, z: number) => floor ?? stream.heightAt(x, z) }, life: { gather: async () => {} }, settle: vi.fn() };
  let end: 'open' | string | null = null;
  City.prototype.gather.call(city as unknown as City, SHEET / 2, SHEET / 2, 170, undefined, off).then(() => (end = 'open'), (e: Error) => (end = e.message));
  return () => end;
}

describe('a town whose parts do not come', () => {
  beforeEach(() => {
    workers.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('Worker', Builder);
    vi.stubGlobal('location', { href: 'http://town/' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('does not keep the loading screen for ever when the workers\' script is gone', async () => {
    answer = () => null;
    const end = loading();
    await vi.advanceTimersByTimeAsync(300);
    expect(end()).toBe(null);
    for (const w of workers) w.onerror?.({});
    await vi.advanceTimersByTimeAsync(300);
    expect(end()).toContain('読み込み直して');
  });

  it('can be called off, however slowly they come', async () => {
    answer = () => null;
    const off = new AbortController(), end = loading(off.signal);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(end()).toBe(null);
    off.abort(new Error('called off'));
    await vi.advanceTimersByTimeAsync(40);
    expect(end()).toBe('called off');
  });

  it('is known at once for one written for another version of the game', async () => {
    answer = () => ({ error: `Error: ${OTHER_FORMAT}` });
    const end = loading();
    await vi.advanceTimersByTimeAsync(1000);
    expect(end()).toBe(OTHER_FORMAT);
  });

  it('is not opened without the ground one would stand on', async () => {
    answer = () => ({ error: 'Error: 404' });
    const end = loading();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(end()).toContain('届きませんでした');
  });

  it('is opened over an open cut, where there is a floor and no ground', async () => {
    answer = () => ({ error: 'Error: 404' });
    floor = -4;
    const end = loading();
    await vi.advanceTimersByTimeAsync(10_000);
    floor = null;
    expect(end()).toBe('open');
  });

  it('asks for that ground once more before it gives up', async () => {
    let asked = 0;
    answer = (ask) => (ask.job !== 'land' ? {} : asked++ ? { land: { y: new Int16Array(300 * 300) } } : { error: 'TypeError: Failed to fetch' });
    const end = loading();
    await vi.advanceTimersByTimeAsync(10_000);
    expect([asked, end()]).toEqual([2, 'open']);
  });
});

describe('a tile of the town', () => {
  it('is culled by a sphere that holds the wings its houses put over its edge', () => {
    // (tile 4_3/0 of the pack: a wall 57 m beyond the edge of 128 m)
    const position = new Float32Array([0, 28, 0, 128, 28, 128, 184.6, 27.5, 58.7, 60, 92, 60]);
    const g = geometryOf({ attributes: { position: { array: position, size: 3 } }, index: new Uint16Array([0, 1, 2]) }, new THREE.Vector3(64, 60, 64));
    for (let i = 0; i < 4; i++) expect(g.boundingSphere!.containsPoint(new THREE.Vector3().fromArray(position, 3 * i))).toBe(true);
    expect(g.boundingSphere!.radius).toBeLessThan(127);
  });
});

vi.mock('../city/pictures', () => ({ cityPictures: async () => ({}) }));
vi.mock('../city/far', async (own) => ({ ...(await own<object>()), decodeFar: () => ({}) }));

describe('the town\'s own files', () => {
  /** the streets' file as `streets` answers for it, every other file there */
  const open = (streets: () => Response | Promise<never>, format = FORMAT) => {
    vi.stubGlobal('fetch', async (url: string) => (url.includes('/index.json') ? Response.json({ stamp: 't', format }) : url.includes('/roads.bin') ? streets() : new Response(new Uint8Array(4))));
    return openCity({} as Parameters<typeof openCity>[0], '/city/town').then((f) => f.roads, (e: Error) => (e.message === OTHER_FORMAT ? 'of another game' : 'not opened'));
  };
  afterEach(() => vi.unstubAllGlobals());

  it('are not taken for a town made without streets when the request for them fails', async () => {
    expect(await open(() => Promise.reject(new TypeError('Failed to fetch')))).toBe('not opened');
    expect(await open(() => new Response('<html>', { status: 502, headers: { 'content-type': 'text/html' } }))).toBe('not opened');
  });

  it('are not read at all when the pack is written for another version of the game', async () => {
    const streets = vi.fn(() => new Response('', { status: 404 }));
    for (const format of [FORMAT + 1, FORMAT - 1]) expect(await open(streets, format)).toBe('of another game');
    expect(streets).not.toHaveBeenCalled();
  });

  it('may lack the streets: no such file, or the app\'s page in its place', async () => {
    expect(await open(() => new Response('', { status: 404 }))).toBe(null);
    expect(await open(() => new Response('<html>', { headers: { 'content-type': 'text/html' } }))).toBe(null);
  });
});
