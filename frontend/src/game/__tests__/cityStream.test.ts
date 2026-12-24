import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { City } from '../city/City';
import { CityStream, type CityMaterials } from '../city/CityStream';
import { SHEET, type CityIndex } from '../city/format';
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

/** loading the town at the middle of its only sheet: how it ends */
function loading() {
  const plain = new THREE.MeshBasicMaterial(), materials = new Proxy({}, { get: () => plain }) as CityMaterials;
  const stream = new CityStream({ sheets: ['0_0'], towns: [], guides: [], stamp: 't' } as unknown as CityIndex & { stamp: string }, 'http://town/', [], materials, { near: 170, far: 620 }, false, false);
  const city = { stream, terrain: { heightAt: () => 0 }, physics: { heightAt: (x: number, z: number) => stream.heightAt(x, z) }, life: { gather: async () => {} }, settle: vi.fn() };
  let end: 'open' | string | null = null;
  City.prototype.gather.call(city as unknown as City, SHEET / 2, SHEET / 2, 170).then(() => (end = 'open'), (e: Error) => (end = e.message));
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

  it('is not opened without the ground one would stand on', async () => {
    answer = () => ({ error: 'Error: 404' });
    const end = loading();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(end()).toContain('届きませんでした');
  });

  it('asks for that ground once more before it gives up', async () => {
    let asked = 0;
    answer = (ask) => (ask.job !== 'land' ? {} : asked++ ? { land: { y: new Int16Array(300 * 300) } } : { error: 'TypeError: Failed to fetch' });
    const end = loading();
    await vi.advanceTimersByTimeAsync(10_000);
    expect([asked, end()]).toEqual([2, 'open']);
  });
});
