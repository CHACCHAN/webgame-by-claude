import type { GLTFLoaderPlugin, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from '../../files';

export type TrainFiles = Record<string, [common: string, version: string, size: number]>;
declare const __TRAIN_FILES__: TrainFiles;
const files: TrainFiles = typeof __TRAIN_FILES__ === 'undefined' ? {} : __TRAIN_FILES__;
const directory = '/models/trains/';

async function read(name: string) {
  const r = await fetch(directory + name);
  if (!r.ok) throw new Error(`${name} HTTP ${r.status}`);
  const bytes = await r.arrayBuffer();
  const header = new DataView(bytes);
  if (bytes.byteLength < 12 || header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength) {
    throw new Error(`Invalid train file ${name}`);
  }
  return bytes;
}

// Share an in-flight body across lobby seats. Retain just the latest for repaints.
// A room may queue A, B, C, A, B. Reuse the earlier bodies while live, then leave
// them to the browser's HTTP cache. Never retain a line, scene or parser here.
const pending = new Map<string, Promise<ArrayBuffer>>();
const available = new Map<string, WeakRef<ArrayBuffer>>();
let last: { name: string; bytes: ArrayBuffer } | undefined;

function trainBody(name: string, size: number) {
  if (last?.name === name) return last.bytes;
  const cached = available.get(name)?.deref();
  if (cached) {
    last = { name, bytes: cached };
    return cached;
  }
  let p = pending.get(name);
  if (!p) {
    p = read(name).then((bytes) => {
      // A proxy can reply with another perfectly valid GLB. Reject it
      // before caching, including when the line failed before parsing.
      if (bytes.byteLength !== size) throw new Error(`Wrong body for ${name}`);
      available.set(name, new WeakRef(bytes));
      last = { name, bytes };
      return bytes;
    }).finally(() => pending.delete(name));
    pending.set(name, p);
  }
  return p;
}

/** Both parts can start with the decoder. A loader and its binding to the body belong to one line. */
export async function loadTrainFile(key: string, textures: (parser: GLTFParser) => GLTFLoaderPlugin) {
  const [uri, stamp, size] = files[key] ?? [];
  const line = uri && read(`${key}.glb?v=${stamp}`);
  const common = uri && Promise.resolve(trainBody(uri, size));
  // A cold load often finishes the small file first. Give its image and
  // geometry decoders that time, only pausing views which use buffer 2.
  // Observe both rejections now even if the decoder itself fails.
  const parse = Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    line,
  ]).then(([{ GLTFLoader }, { MeshoptDecoder }, bytes]) => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    if (!bytes || !common) return loader.register(textures).loadAsync(asset(directory + key + '.glb'));
    loader.register((parser) => {
      const body = parser.json.buffers[2];
      if (body?.uri !== uri || body.byteLength !== size) throw new Error(`Wrong body for ${key}`);
      const load = parser.loadBuffer.bind(parser);
      parser.loadBuffer = (i) => i === 2 ? common : load(i);
      return textures(parser);
    });
    return loader.parseAsync(bytes, directory);
  });
  const [result] = await Promise.all([parse, common]);
  return result;
}
