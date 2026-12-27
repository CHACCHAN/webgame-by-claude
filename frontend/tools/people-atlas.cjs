// The people's two pictures (tools/blender/people/people.py --out leaves them as raw bytes in its work folder) as WebP:
//   node tools/people-atlas.cjs <work folder> [public/models/people]
// `cloth` holds the folds as a normal (x, y) and how deep a place lies, `dye` where the second and third colour go and the
// light and dark of the cloth. Both keep every pixel's own colour (no chroma at half the size as in a photograph).
const { existsSync, readdirSync, readFileSync, mkdirSync, statSync } = require('node:fs'), { join, resolve } = require('node:path');
const { gunzipSync } = require('node:zlib');
const sharp = require('sharp');

const [work, out = resolve(__dirname, '../public/models/people')] = process.argv.slice(2);
if (!work || !existsSync(work)) throw new Error('usage: node tools/people-atlas.cjs <work folder> [out folder]');
(async () => {
  mkdirSync(out, { recursive: true });
  // A work folder may still hold every earlier size. Take the pair that people.bin addresses,
  // never the two files that happen to be newest. Also allow a fresh output folder for comparisons.
  const pack = join(out, 'people.bin');
  let width, height;
  if (existsSync(pack)) {
    const raw = gunzipSync(readFileSync(pack));
    [width, height] = JSON.parse(raw.toString('utf8', 4, 4 + raw.readUInt32LE(0))).atlas;
  } else {
    const sizes = readdirSync(work).map((f) => /^cloth-(\d+)x(\d+)\.rgb$/.exec(f)).filter(Boolean);
    if (sizes.length !== 1) throw new Error('Put people.bin in the output directory to select an atlas size');
    [width, height] = sizes[0].slice(1).map(Number);
  }
  const pair = ['cloth', 'dye'].map((name) => {
    const file = join(work, `${name}-${width}x${height}.rgb`);
    if (statSync(file).size !== width * height * 3) throw new Error(`Wrong number of bytes in ${file}`);
    return { file, to: join(out, `${name}.webp`) };
  });
  for (const { file, to } of pair) {
    await sharp(readFileSync(file), { raw: { width, height, channels: 3 } }).webp({ nearLossless: true, quality: Number(process.env.QUALITY ?? 40), effort: 6 }).toFile(to);
    console.log(to, `${width} x ${height}`, `${(statSync(to).size / 1e6).toFixed(2)} MB`);
  }
})();
