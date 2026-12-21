import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, gzipSync } from 'node:zlib';
import { Texture } from 'three';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreTrainGlb, trainFiles } from '../../../build/train-files';
import { TRAIN_INFO, TRAIN_ORDER, trainModelKey } from '../vehicle/trains';

const dir = fileURLToPath(new URL('../../../public/models/trains/', import.meta.url));
const original = (key: string) => readFileSync(dir + key + '.glb');
const prefix = '/models/trains/';
const gzip = (bytes: Buffer) => gzipSync(bytes, { level: 5 }).length;
let index: ReturnType<typeof trainFiles>['index'];
let assets: Map<string, Buffer>;
beforeAll(() => {
  ({ index, assets } = trainFiles(dir));
}, 120000);
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('__TRAIN_FILES__', index);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Replace only I/O and image decoding. getDependency still goes through three's meshopt decoder.
function textures(parser: GLTFParser) {
  parser.loadTextureImage = async () => new Texture();
  return { name: 'testImages' };
}
function response(url: string) {
  if (!url.startsWith(prefix)) throw new Error(url);
  const name = url.slice(prefix.length).split('?')[0];
  const bytes = assets.get(name);
  if (!bytes) throw new Error(name);
  return new Response(new Uint8Array(bytes));
}

describe('train delivery', () => {
  it('recovers every GLB byte for byte, never grows a first paint and keeps singletons intact', () => {
    let before = 0, after = 0;
    const emitted = new Set<string>();
    for (const id of TRAIN_ORDER) {
      const keys = new Set(TRAIN_INFO[id].liveries.map((livery) => trainModelKey(id, livery)));
      if (keys.size === 1) {
        expect(index[id]).toBeUndefined();
        expect(assets.has(id + '.glb')).toBe(false);
        continue;
      }
      const uri = index[id][0], common = assets.get(uri)!, zipped = gzip(common);
      emitted.add(uri);
      after += zipped;
      for (const key of keys) {
        const source = original(key), line = assets.get(key + '.glb')!;
        const a = gzip(source), b = gzip(line);
        expect(index[key]).toEqual([uri, crc32(line).toString(16).padStart(8, '0'), common.length]);
        expect(restoreTrainGlb(line, common).equals(source), key).toBe(true);
        expect(line.length + common.length, key).toBeLessThanOrEqual(source.length);
        expect(b + zipped, key).toBeLessThanOrEqual(a);
        emitted.add(key + '.glb');
        before += a;
        after += b;
      }
    }
    expect(new Set(assets.keys())).toEqual(emitted);
    expect(after).toBeLessThan(before);
  });

  it('gives the real parser the same decoded views, including the embedded images', async () => {
    const { loadTrainFile } = await import('./trainDelivery');
    vi.stubGlobal('fetch', async (url: string) => response(url));
    for (const key of Object.keys(index)) {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(textures);
      const base = await loader.parseAsync(new Uint8Array(original(key)).buffer, prefix);
      const line = await loadTrainFile(key, textures);
      for (const name of ['car0', 'car1', 'car2']) expect(line.scene.getObjectByName(name)).toBeDefined();
      for (const [i] of base.parser.json.bufferViews.entries()) {
        const a = await base.parser.getDependency('bufferView', i);
        const b = await line.parser.getDependency('bufferView', i);
        expect(Buffer.from(a).equals(Buffer.from(b)), key + ' view ' + i).toBe(true);
      }
    }
  });

  it('starts both GETs together, sharing one body during a lobby load and subsequent repaints', async () => {
    const { loadTrainFile } = await import('./trainDelivery');
    const requested: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', async (url: string) => {
      requested.push(url);
      await gate;
      return response(url);
    });
    const load = (key: string) => loadTrainFile(key, textures);
    const jobs = [load('e233-keihin'), load('e233-saikyo')];
    const line = (key: string) => prefix + key + '.glb?v=' + index[key][1];
    expect(requested.sort()).toEqual([line('e233-keihin'), prefix + index.e233[0], line('e233-saikyo')].sort());
    release();
    const [keihin] = await Promise.all(jobs);
    requested.length = 0;
    await load('e233');
    expect(requested).toEqual([line('e233')]);
    // Another series can finish before the last queued seat gets its turn.
    await load('e235');
    requested.length = 0;
    const keiyo = await load('e233-keiyo');
    expect(requested).toEqual([line('e233-keiyo')]);
    expect(await keiyo.parser.getDependency('buffer', 2)).toBe(await keihin.parser.getDependency('buffer', 2));
  });

  it('starts decoding the line while the common stream is still in flight', async () => {
    const { loadTrainFile } = await import('./trainDelivery');
    const shared = prefix + index.e5[0];
    let release!: (r: Response) => void;
    const pending = new Promise<Response>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', async (url: string) => url === shared ? pending : response(url));
    const decoding = vi.fn(textures);
    const loading = loadTrainFile('e5-h5', decoding);
    try {
      await vi.waitFor(() => expect(decoding).toHaveBeenCalledOnce(), { timeout: 5000 });
    } finally {
      release(response(shared));
    }
    expect((await loading).scene.getObjectByName('car0')).toBeDefined();
  });

  it('does not cache a valid GLB delivered as the wrong body', async () => {
    const { loadTrainFile } = await import('./trainDelivery');
    const shared = prefix + index.e5[0];
    let attempts = 0;
    vi.stubGlobal('fetch', async (url: string) =>
      response(url === shared && attempts++ === 0 ? prefix + index.e231[0] : url));
    await expect(loadTrainFile('e5-h5', textures)).rejects.toThrow('Wrong body');
    const train = await loadTrainFile('e5', textures);
    expect(train.scene.getObjectByName('car0')).toBeDefined();
    expect(attempts).toBe(2);
  });

  it('rejects an HTTP failure, retries the body, and never combines different generations', async () => {
    const { loadTrainFile } = await import('./trainDelivery');
    const uri = index.e5[0];
    const get = vi.fn(async (url: string) => response(url));
    vi.stubGlobal('fetch', get);
    get.mockImplementationOnce(async (url) => response(url)).mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(loadTrainFile('e5-h5', textures)).rejects.toThrow('404');
    const train = await loadTrainFile('e5', textures);
    expect(train.scene.getObjectByName('car0')).toBeDefined();
    expect(get.mock.calls.filter(([url]) => url === prefix + uri)).toHaveLength(2);
    get.mockImplementation(async () => response(prefix + 'e231.glb'));
    await expect(loadTrainFile('e5-h5', textures)).rejects.toThrow('Wrong body');
  });

  it('keeps lazy selection and the variant, base, procedural fallback chain with production files', async () => {
    const fetchBlob = globalThis.fetch;
    const seen: string[] = [];
    vi.stubGlobal('self', globalThis);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    vi.stubGlobal('fetch', async (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.startsWith('blob:')) return fetchBlob(input);
      const name = url.slice(prefix.length).split('?')[0];
      seen.push(name);
      if (name === 'jr209-nambu.glb') return new Response('<html>app fallback</html>');
      if (['e5-h5.glb', 'e5.glb'].includes(name)) return new Response(null, { status: 404 });
      return response(url);
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ensureVehicleModels, vehicleModelReady, releaseUnusedVehicleModels } = await import('./vehicleModels');
    const { trainModelReady } = await import('./TrainModel');
    expect(seen).toEqual([]);
    try {
      const line = { carId: 'jr209', color: '#f26622' } as const;
      await Promise.all([ensureVehicleModels([line]), ensureVehicleModels([line])]);
      await ensureVehicleModels([line]);
      expect(seen.splice(0).sort()).toEqual(['jr209-nambu.glb', 'jr209.glb', index.jr209[0]].sort());
      expect(trainModelReady('jr209')).toBe(true);
      expect(vehicleModelReady(line)).toBe(true);
      const missing = { carId: 'e5', color: '#7a5aa6' } as const;
      await ensureVehicleModels([missing]);
      await ensureVehicleModels([missing]);
      expect(seen.sort()).toEqual(['e5-h5.glb', 'e5.glb', index.e5[0]].sort());
      expect(trainModelReady('e5')).toBe(false);
      expect(vehicleModelReady(missing)).toBe(true);
      expect(warn).toHaveBeenCalledTimes(3);
    } finally {
      releaseUnusedVehicleModels();
    }
  });
});
