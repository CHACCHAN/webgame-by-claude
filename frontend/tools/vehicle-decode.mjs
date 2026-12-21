/**
 * CPU only, from frontend: OUT=/tmp/load.json node --import tsx tools/vehicle-decode.mjs
 * RUNS=3 repeats the selections. IDS=e235,e235.1,e235,r34,r34.1 uses zero-based paint indices.
 * PIXELS=1 decodes and holds RGBA in sharp until close() (memory intensive). Default reads dimensions only.
 * Add --expose-gc for a separate retained-memory run, --cpu-prof for stacks. No network or renderer.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import sharp from 'sharp';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CarVisual } from '../src/game/render/CarVisual.ts';
import { cachedVehicle } from '../src/game/render/vehicleCache.ts';
import { ATTRACT_CAR, ensureVehicleModels, releaseUnusedVehicleModels, vehicleModelKey } from '../src/game/render/vehicleModels.ts';
import { CAR_SPECS } from '../src/game/vehicle/carSpecs.ts';
import { COLORS } from '../src/game/vehicle/paints.ts';

const runs = Number(process.env.RUNS ?? 1);
const ids = (process.env.IDS ?? 'shiden,e235,e235.1,e235,keikyu1000,tobu30000,e5,r34,r34.1,hayabusa,hayabusa.1,nsr250r,nsr250r.1,hayabusa,r34,ninjah2,u9,e235').split(',');
const pixels = process.env.PIXELS === '1';
const shadows = process.env.SHADOWS !== '0';
const MiB = 2 ** 20;
const now = () => performance.now();
function cpu() {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

// Keep the shipping parsers, meshopt, texture sharing and cache. Only replace I/O and ImageBitmap.
const fetchBlob = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (options?.method === 'HEAD' && String(url).startsWith('/models/')) return Promise.resolve(new Response(null));
  assert.ok(String(url.url ?? url).startsWith('blob:'));
  return fetchBlob(url, options);
};
globalThis.self = globalThis;
let opened = 0, closed = 0, live = 0, row, gapAt;
globalThis.createImageBitmap = async (blob) => {
  const image = sharp(Buffer.from(await blob.arrayBuffer()));
  const decoded = pixels ? await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true }) : null;
  const { width, height } = decoded?.info ?? await image.metadata();
  opened++;
  live += width * height * 4;
  let disposed = false;
  return {
    width, height, pixels: decoded?.data,
    close() {
      assert.ok(!disposed, 'bitmap closed twice');
      disposed = true;
      this.pixels = undefined;
      closed++;
      live -= width * height * 4;
    },
  };
};
GLTFLoader.prototype.loadAsync = async function (url) {
  const b = await readFile(new URL('../public' + url, import.meta.url));
  const bytes = b.byteLength === b.buffer.byteLength ? b.buffer : b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const start = now(), thread = cpu();
  const gltf = await this.parseAsync(bytes, '');
  row.parsedAt = now();
  row.parseGap = gapAt(row.parsedAt);
  row.parse = row.parsedAt - start;
  row.parseCpu = cpu() - thread;
  row.file = url;
  return gltf;
};

const rows = [], seen = new Set();
let visual, previous, titleImages;
for (let round = 0; round < runs; round++) {
  for (const step of ids) {
    const [carId, index = '0'] = step.split('.');
    const color = COLORS[carId]?.[Number(index)];
    assert.ok(color, 'unknown vehicle or paint ' + step);
    const key = vehicleModelKey(carId, color);
    const paint = key === previous && visual.color !== color;
    const kind = paint ? 'paint' : cachedVehicle(key) ? 'hit' : seen.has(key) ? 'reload' : 'first';
    row = { round, step, key, kind, parse: 0, parseCpu: 0, parseGap: 0, post: 0, build: 0, paint: 0 };
    globalThis.gc?.();
    const before = process.memoryUsage(), images = opened;
    // Longest interval without a timer turn, including microtasks and GC. Wall time, not a frame time.
    let last = now(), gap = 0;
    gapAt = (t) => Math.max(gap, t - last);
    function tick() {
      const t = now();
      gap = gapAt(t);
      last = t;
    }
    const timer = setInterval(tick, 1);
    const start = now(), thread = cpu();
    if (paint) {
      visual.setColor(color);
      row.paint = now() - start;
    } else {
      if (!cachedVehicle(key)) await ensureVehicleModels([{ carId, color }]);
      assert.ok(cachedVehicle(key), 'fallback for ' + key);
      const loaded = now();
      if (row.parsedAt) row.post = loaded - row.parsedAt;
      delete row.parsedAt;
      const next = new CarVisual(CAR_SPECS[carId], { headlights: true, shadows, rideHeight: 0, bodyColor: color });
      next.setHeadlights(1, true);
      next.refresh();
      row.build = now() - loaded;
      visual?.dispose();
      visual = next;
    }
    tick();
    clearInterval(timer);
    const cpuMs = cpu() - thread, memory = process.memoryUsage();
    Object.assign(row, {
      ms: last - start, cpu: cpuMs, gap, images: opened - images,
      heapDelta: (memory.heapUsed - before.heapUsed) / MiB,
      buffersDelta: (memory.arrayBuffers - before.arrayBuffers) / MiB,
    });
    assert.equal(visual.color, color);
    if (paint || kind === 'hit') assert.equal(row.images, 0);
    previous = key;
    seen.add(key);
    await wait(5); // let the cache's deferred trim run outside the measured request
    if (key === ATTRACT_CAR) titleImages = row.images || titleImages;
    row.liveImages = opened - closed;
    row.rgba = live / MiB;
    if (globalThis.gc) {
      globalThis.gc();
      const m = process.memoryUsage();
      row.retained = { heap: m.heapUsed / MiB, buffers: m.arrayBuffers / MiB, rss: m.rss / MiB };
    }
    rows.push(row);
  }
}
visual?.dispose();
releaseUnusedVehicleModels();
assert.equal(opened - closed, titleImages ?? 0);
console.table(rows.map(({ key, kind, ...r }) => ({
  key, kind, ...Object.fromEntries(['ms', 'cpu', 'parse', 'parseCpu', 'post', 'build', 'paint', 'gap', 'images', 'rgba']
    .map((k) => [k, Number(r[k].toFixed(2))])),
})));
const summary = { node: process.version, pixels, shadows, runs, opened, closed, remainingMiB: live / MiB, gapsOver50ms: rows.filter((r) => r.gap > 50).length };
console.log(summary);
if (process.env.OUT) await writeFile(process.env.OUT, JSON.stringify({ summary, rows }, null, 2));
