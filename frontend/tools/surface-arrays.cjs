// The photographed surfaces a material picks from by number (src/game/render/surfaceArray.ts says what is in them):
// public/textures/<set>/<size>/<layer>_c.webp and _s.avif, and the list <set>.json beside the sizes.
//   node tools/surface-arrays.cjs <set> [layer …]        (no layer: all of tools/surfaces/<set>.json)
// A recipe is a list of { name, from, metres?, gain?, level?, flat?, rough?, turn? }:
//   from    "polyhaven:<id>" or "ambientcg:<Id>" (both CC0; credited in docs/ASSETS.md). Fetched once into SURFACES (default
//           ~/.cache/touge-surfaces). "own:<file.png base>": <base>_c.png, _n.png, _r.png [, _h.png, _a.png] made by ourselves
//   metres  how wide the picture is in reality (Poly Haven says so itself)
//   level   the mean colour it is brought to, linear [r, g, b]; gain: a factor instead
//   flat    0 … 1: how much of the slow stains is divided out, which would be seen again at every tile
//   quality [colour, surface, height] of the files, 80, 62 and 50 without it
//   rough   [from, to] the roughness is spread between (without it: as photographed); turn: 90 | 180 | 270
// Env: SIZES (default "1024,512"). Prints what a set weighs; the same input gives the same files.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');

const set = process.argv[2], only = process.argv.slice(3);
const RECIPE = path.join(__dirname, 'surfaces', `${set}.json`), OUT = path.join(__dirname, '..', 'public', 'textures', String(set));
if (!set || !fs.existsSync(RECIPE)) {
  console.error('usage: node tools/surface-arrays.cjs <set> [layer …]   (tools/surfaces/<set>.json)');
  process.exit(1);
}
const CACHE = process.env.SURFACES || path.join(os.homedir(), '.cache', 'touge-surfaces');
const SIZES = (process.env.SIZES || '1024,512').split(',').map(Number);
const HEIGHT_FLOOR = 96;
const AGENT = { headers: { 'User-Agent': 'surface-arrays/1.0' } };

async function save(url, file) {
  if (fs.existsSync(file)) return file;
  const res = await fetch(url, AGENT);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(`${file}.part`, file);
  return file;
}

/** the maps of a source as files: { c, n, r, h?, a?, metres? } */
async function maps(from) {
  const [kind, id] = [from.slice(0, from.indexOf(':')), from.slice(from.indexOf(':') + 1)];
  if (kind === 'polyhaven') {
    const dir = path.join(CACHE, 'polyhaven', id), index = path.join(dir, 'files.json'), about = path.join(dir, 'info.json');
    await save(`https://api.polyhaven.com/files/${id}`, index), await save(`https://api.polyhaven.com/info/${id}`, about);
    const all = JSON.parse(fs.readFileSync(index, 'utf8')), info = JSON.parse(fs.readFileSync(about, 'utf8'));
    const get = async (names, form) => {
      for (const n of names) {
        const at = all[n]?.['2k'] ?? all[n]?.['1k'], url = at?.[form]?.url ?? at?.jpg?.url;
        if (url) return save(url, path.join(dir, path.basename(url)));
      }
      return null;
    };
    return { c: await get(['Diffuse', 'diffuse', 'col', 'col_01', 'col_1', 'coll1'], 'jpg'), n: await get(['nor_gl'], 'png'), r: await get(['Rough'], 'jpg'), h: await get(['Displacement'], 'png'), a: await get(['AO'], 'jpg'), metres: (info.dimensions?.[0] ?? 0) / 1000 };
  }
  if (kind === 'ambientcg') {
    const dir = path.join(CACHE, 'ambientcg', id);
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).some((f) => /Color/.test(f))) {
      const zip = await save(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`, path.join(CACHE, 'ambientcg', `${id}.zip`));
      fs.mkdirSync(dir, { recursive: true });
      execFileSync('unzip', ['-o', '-q', '-j', zip, '*.jpg', '-d', dir]);
    }
    const find = (part) => fs.readdirSync(dir).filter((f) => f.includes(part)).map((f) => path.join(dir, f))[0] ?? null;
    return { c: find('_Color'), n: find('_NormalGL'), r: find('_Roughness'), h: find('_Displacement'), a: find('_AmbientOcclusion') };
  }
  if (kind === 'own') {
    const at = (p) => [path.resolve(__dirname, 'surfaces', `${id}_${p}.png`)].find((f) => fs.existsSync(f)) ?? null;
    return { c: at('c'), n: at('n'), r: at('r'), h: at('h'), a: at('a') };
  }
  throw new Error(`${from}: neither polyhaven:, ambientcg: nor own:`);
}

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const TO_LINEAR = Float32Array.from({ length: 256 }, (_, k) => linear(k / 255));

/** `file` as numbers 0 … 1 with `channels` of them a pixel */
async function read(file, size, channels, turn) {
  let s = sharp(file).removeAlpha();
  if (turn) s = sharp(await s.rotate(turn).toBuffer());
  s = s.resize(size, size, { kernel: 'lanczos3', fit: 'fill' });
  s = channels === 1 ? s.greyscale() : s.toColourspace('srgb');
  const { data, info } = await s.raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const u = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2), n = size * size, out = new Float32Array(n * channels);
  const most = u.reduce((m, v) => Math.max(m, v), 0) > 255 ? 65535 : 255;
  for (let k = 0; k < n; k++) for (let c = 0; c < channels; c++) out[k * channels + c] = u[k * info.channels + Math.min(c, info.channels - 1)] / most;
  return out;
}

/** a tile's values, blurred over `radius` texels round its edges (three box runs) */
function blurred(v, size, radius) {
  let a = Float32Array.from(v), b = new Float32Array(v.length);
  const run = (from, to, step, line) => {
    for (let l = 0; l < size; l++) {
      const at = (i) => l * line + ((i + size) % size) * step;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[at(i)];
      for (let i = 0; i < size; i++) (to[at(i)] = sum / (2 * radius + 1)), (sum += from[at(i + radius + 1)] - from[at(i - radius)]);
    }
  };
  for (let k = 0; k < 3; k++) run(a, b, 1, size), run(b, a, size, 1);
  return a;
}

const round = (v) => +v.toFixed(4);

async function layer(r, size) {
  const m = await maps(r.from), n = size * size;
  if (!m.c || !m.n || !m.r) throw new Error(`${r.name}: ${r.from} has no ${!m.c ? 'colour' : !m.n ? 'normal' : 'roughness'} map`);
  const [c, nor, ro, he, ao] = [await read(m.c, size, 3, r.turn), await read(m.n, size, 3, r.turn), await read(m.r, size, 1, r.turn), m.h && (await read(m.h, size, 1, r.turn)), m.a && (await read(m.a, size, 1, r.turn))];
  const lin = [0, 1, 2].map((q) => Float32Array.from({ length: n }, (_, k) => TO_LINEAR[Math.round(c[k * 3 + q] * 255)]));
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  if (r.flat) for (const v of lin) {
    const slow = blurred(v, size, Math.round(size / 14)), all = mean(v);
    for (let k = 0; k < n; k++) v[k] *= 1 + (all / Math.max(1e-4, slow[k]) - 1) * r.flat;
  }
  lin.forEach((v, q) => {
    const f = r.level ? r.level[q] / mean(v) : (Array.isArray(r.gain) ? r.gain[q] : r.gain ?? 1);
    for (let k = 0; k < n; k++) v[k] *= f;
  });
  const span = (v) => {
    const s = Float32Array.from(v).sort();
    return [s[Math.floor(n * 0.01)], s[Math.floor(n * 0.99)]];
  };
  const spread = (v, [to0, to1]) => {
    const [a, b] = span(v);
    return v.map((x) => to0 + (to1 - to0) * Math.min(1, Math.max(0, (x - a) / Math.max(1e-5, b - a))));
  };
  const rough = r.rough ? spread(ro, r.rough) : ro, high = he ? spread(he, [0, 1]) : new Float32Array(n).fill(1);
  const rgba = Buffer.alloc(n * 4), s4 = Buffer.alloc(n * 4), b = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  // (a turned picture's normals turn with it)
  const [cos, sin] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[r.turn ?? 0];
  for (let k = 0; k < n; k++) {
    for (let q = 0; q < 3; q++) rgba[k * 4 + q] = b(srgb(Math.min(1, lin[q][k])));
    rgba[k * 4 + 3] = HEIGHT_FLOOR + Math.round(high[k] * (255 - HEIGHT_FLOOR));
    const x = nor[k * 3] * 2 - 1, y = nor[k * 3 + 1] * 2 - 1;
    s4[k * 4] = b((x * cos + y * sin) / 2 + 0.5), (s4[k * 4 + 1] = b((y * cos - x * sin) / 2 + 0.5)), (s4[k * 4 + 2] = b(rough[k])), (s4[k * 4 + 3] = b(ao ? ao[k] : 1));
  }
  const dir = path.join(OUT, String(size)), raw = { raw: { width: size, height: size, channels: 4 } };
  fs.mkdirSync(dir, { recursive: true });
  // (WebP keeps the alpha whole, two thirds of the file, unless it is told that a dozen steps of height will do)
  await sharp(rgba, raw).webp({ quality: r.quality?.[0] ?? 80, alphaQuality: r.quality?.[2] ?? 50, exact: true, effort: 6, smartSubsample: true }).toFile(path.join(dir, `${r.name}_c.webp`));
  await sharp(s4, raw).avif({ quality: r.quality?.[1] ?? 62, chromaSubsampling: '4:4:4', effort: 5 }).toFile(path.join(dir, `${r.name}_s.avif`));
  return { name: r.name, metres: round(r.metres ?? (m.metres || 2)), mean: lin.map((v) => round(mean(v))), rough: round(mean(rough)) };
}

(async () => {
  const recipes = JSON.parse(fs.readFileSync(RECIPE, 'utf8')), list = path.join(OUT, `${set}.json`);
  const known = new Map((fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : []).map((l) => [l.name, l]));
  const wanted = recipes.filter((r) => !only.length || only.includes(r.name));
  // (four at a time, each source fetched by one of them)
  await Promise.all([0, 1, 2, 3].map(async (lane) => {
    for (const r of wanted.filter((_, i) => i % 4 === lane)) {
      for (const size of SIZES) known.set(r.name, await layer(r, size));
      console.log(r.name.padEnd(18), r.from.padEnd(40), JSON.stringify(known.get(r.name)));
    }
  }));
  fs.writeFileSync(list, `[\n${recipes.filter((r) => known.has(r.name)).map((r) => `  ${JSON.stringify(known.get(r.name))}`).join(',\n')}\n]\n`);
  for (const size of SIZES) {
    const dir = path.join(OUT, String(size)), all = fs.readdirSync(dir);
    console.log(`${size}: ${recipes.length} layers, ${(all.reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0) / 1e6).toFixed(1)} MB of files, ${((recipes.length * 2 * size * size * 4 * 4) / 3 / 1e6).toFixed(0)} MB on the card`);
  }
})().catch((e) => (console.error(e), process.exit(1)));
