import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSES } from './courses';
import { Track } from './Track';
import { buildTerrain, planTerrain, type TerrainStripe } from './terrain';
import { buildTerrainParallel } from './terrainJob';

const course = COURSES['oboro-downhill'];
const track = new Track(course.design);
const opts = { nearCell: 64, farCell: 192 };
const workers: TestWorker[] = [];

class TestWorker {
  onmessage!: (event: { data: TerrainStripe }) => void;
  onerror!: (event: { message: string }) => void;
  terminate = vi.fn();
  postMessage() { workers.push(this); }
}

describe('terrain worker lifetime', () => {
  beforeEach(() => {
    workers.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { hardwareConcurrency: 3 });
    vi.stubGlobal('Worker', TestWorker);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('releases each worker as its stripe arrives, including out-of-order replies', async () => {
    const plan = planTerrain(track, course.landform, opts);
    const job = buildTerrainParallel(course.id, track, course.landform, opts);
    workers[1].onmessage({ data: plan.stripe(1, 2) });
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(workers[0].terminate).not.toHaveBeenCalled();
    workers[0].onmessage({ data: plan.stripe(0, 2) });
    const result = await job;
    const expected = buildTerrain(track, course.landform, opts);
    expect(result.near).toEqual(expected.near);
    expect(result.far).toEqual(expected.far);
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops the other threads and clears the timeout before a synchronous fallback', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const job = buildTerrainParallel(course.id, track, course.landform, opts);
    workers[0].onerror({ message: 'unavailable' });
    const result = await job;
    expect(result.near).toEqual(buildTerrain(track, course.landform, opts).near);
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledBefore(warning);
    expect(vi.getTimerCount()).toBe(0);
  });
});
