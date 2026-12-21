import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32, gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import type { TrainFiles } from '../src/game/render/trainDelivery.ts';

// Train delivery in production. A line is a regular GLB whose third buffer
// is common to the entire series. Its own bufferViews are also the index
// needed to put the exact original back. The source GLBs stay in public.
//
// The shipping GLBs use buffer 0 for images and compressed geometry. Buffer 1 is
// meshopt's virtual uncompressed fallback. Never slice the latter's offsets.
interface GlbRange {
  buffer: number;
  byteOffset: number;
  byteLength: number;
}
interface GlbView extends GlbRange {
  extensions?: { EXT_meshopt_compression?: GlbRange & { mode: string; byteStride: number; filter?: string } };
}
interface GlbJson {
  bufferViews: GlbView[];
  buffers: { byteLength: number; uri?: string }[];
}
const meshopt = (v: GlbView) => v.extensions?.EXT_meshopt_compression;
const stamp = (b: Buffer) => crc32(b).toString(16).padStart(8, '0');
const gzip = (b: Buffer) => gzipSync(b, { level: 5 }).length; // docker/rootfs/etc/nginx/nginx.conf

function unpack(bytes: Buffer) {
  const end = 20 + bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, end)) as GlbJson;
  return { json, bin: bytes.subarray(end + 8) };
}

function glb(json: object, bin: Buffer) {
  const text = Buffer.from(JSON.stringify(json));
  const size = (text.length + 3) & ~3;
  const out = Buffer.alloc(28 + size + bin.length);
  out.write('glTF');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(size, 12);
  out.write('JSON', 16);
  text.copy(out, 20);
  out.fill(32, 20 + text.length, 20 + size);
  out.writeUInt32LE(bin.length, 20 + size);
  out.write('BIN', 24 + size);
  bin.copy(out, 28 + size);
  return out;
}

// Prove reversibility at build time, including JSON, alignment and padding.
// glTF-Transform writes images on 8-byte boundaries, meshopt streams on 4.
export function restoreTrainGlb(line: Buffer, common: Buffer) {
  const { json, bin } = unpack(line);
  json.buffers.pop();
  let size = 0;
  const chunks: Buffer[] = [];
  for (const v of json.bufferViews) {
    const span = meshopt(v) ?? v;
    const src = span.buffer === 2 ? common : bin;
    const data = src.subarray(span.byteOffset, span.byteOffset + span.byteLength);
    const pad = -data.length & (span === v ? 7 : 3);
    chunks.push(data, Buffer.alloc(pad));
    span.buffer = 0;
    span.byteOffset = size;
    size += data.length + pad;
  }
  json.buffers[0].byteLength = size;
  return glb(json, Buffer.concat(chunks));
}

interface TrainPart {
  bytes: Buffer;
  type: string;
  files: Set<string>;
  offset: number;
}

// Similar attributes and sizes together compress much better in nginx's gzip window.
function pack(parts: TrainPart[]) {
  parts.sort((a, b) => a.type < b.type ? -1 : a.type > b.type ? 1 : a.bytes.length - b.bytes.length);
  let size = 0;
  for (const p of parts) {
    p.offset = size;
    size += (p.bytes.length + 3) & ~3;
  }
  const out = Buffer.alloc(size);
  for (const p of parts) p.bytes.copy(out, p.offset);
  return out;
}

export function trainFiles(dir: string) {
  const index: TrainFiles = {};
  const assets = new Map<string, Buffer>();
  const names = readdirSync(dir).filter((n) => n.endsWith('.glb')).sort();
  for (const base of names.filter((name) => !name.includes('-'))) {
    const id = base.slice(0, -4);
    const files = names.filter((n) => n === base || n.startsWith(id + '-'));
    if (files.length < 2) continue;
    const parts: TrainPart[] = [];
    const lines = files.map((name) => {
      const original = readFileSync(join(dir, name));
      const { json, bin } = unpack(original);
      const refs = json.bufferViews.map((v) => {
        const ext = meshopt(v), span = ext ?? v;
        const bytes = bin.subarray(span.byteOffset, span.byteOffset + span.byteLength);
        let part = parts.find((p) => p.bytes.length === bytes.length && p.bytes.equals(bytes));
        if (!part) {
          const type = ext ? ext.mode + ext.byteStride + (ext.filter ?? '') : 'image';
          part = { bytes, type, files: new Set<string>(), offset: 0 };
          parts.push(part);
        }
        part.files.add(name);
        return { part, span };
      });
      return { name, original, json, refs };
    });

    if (lines.some(({ json, refs }) => json.buffers.length !== 2 || refs.some(({ span }) => span.buffer !== 0))) continue;

    // A real GLB container keeps the model MIME type, gzip and caching on nginx.
    // An ordinary glTF client can also follow the line's external buffer URI.
    const isShared = (p: TrainPart) => p.files.size === lines.length;
    const data = pack(parts.filter(isShared));
    if (!data.length) continue;
    const common = glb({ asset: { version: '2.0' }, buffers: [{ byteLength: data.length }] }, data);
    const uri = `${id}.common-${stamp(common)}.glb`;
    const compressed = gzip(common);
    const outputs = lines.map(({ name, original, json, refs }) => {
      const local = pack(parts.filter((p) => p.files.has(name) && !isShared(p)));
      for (const { part, span } of refs) {
        span.buffer = isShared(part) ? 2 : 0;
        span.byteOffset = part.offset + (span.buffer === 2 ? common.length - data.length : 0);
      }
      json.buffers[0].byteLength = local.length;
      json.buffers.push({ byteLength: common.length, uri });
      const line = glb(json, local);
      if (!restoreTrainGlb(line, common).equals(original)) throw new Error(`Not a lossless train split: ${name}`);
      const fits = local.length > 0 && line.length + common.length <= original.length && gzip(line) + compressed <= gzip(original);
      return { name, line, fits };
    });
    // A cold visitor may start with any paint. Leave the entire series alone if any would grow.
    if (!outputs.every((o) => o.fits)) continue;
    assets.set(uri, common);
    for (const { name, line } of outputs) {
      assets.set(name, line);
      index[name.slice(0, -4)] = [uri, stamp(line), common.byteLength];
    }
  }
  return { index, assets };
}

export function trainDelivery(): Plugin {
  let trains: ReturnType<typeof trainFiles>;
  return {
    name: 'train-delivery',
    // A JS-only build points at public/ directly and has no bundled models.
    apply: (config, env) => env.command === 'build' && config.build?.copyPublicDir !== false && config.publicDir !== false,
    config(config) {
      trains = trainFiles(resolve(config.root ?? '.', config.publicDir || 'public', 'models/trains'));
      return { define: { __TRAIN_FILES__: JSON.stringify(trains.index) } };
    },
    // These emitted assets take the place of Vite's public copies in the output directory.
    generateBundle() {
      for (const [name, source] of trains.assets) {
        this.emitFile({ type: 'asset', fileName: 'models/trains/' + name, source });
      }
    },
  };
}
