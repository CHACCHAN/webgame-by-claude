// The people's two pictures (tools/blender/people/people.py --out leaves them as raw bytes in its work folder) as WebP:
//   node tools/people-atlas.cjs <work folder> [public/models/people]
// `cloth` holds the folds as a normal (x, y) and how deep a place lies, `dye` where the second and third colour go and the
// light and dark of the cloth. Both keep every pixel's own colour (no chroma at half the size as in a photograph).
const { existsSync, readdirSync, readFileSync, mkdirSync, statSync } = require('node:fs'), { join, resolve } = require('node:path');
const sharp = require('sharp');

const [work, out = resolve(__dirname, '../public/models/people')] = process.argv.slice(2);
if (!work || !existsSync(work)) throw new Error('usage: node tools/people-atlas.cjs <work folder> [out folder]');
(async () => {
  mkdirSync(out, { recursive: true });
  for (const name of ['cloth', 'dye']) {
    const file = readdirSync(work).filter((f) => new RegExp(`^${name}-\\d+x\\d+\\.rgb$`).test(f)).sort((a, b) => statSync(join(work, b)).mtimeMs - statSync(join(work, a)).mtimeMs)[0];
    if (!file) throw new Error(`no ${name}-<width>x<height>.rgb in ${work}`);
    const [width, height] = file.match(/(\d+)x(\d+)/).slice(1).map(Number), to = join(out, `${name}.webp`);
    await sharp(readFileSync(join(work, file)), { raw: { width, height, channels: 3 } }).webp({ nearLossless: true, quality: Number(process.env.QUALITY ?? 40), effort: 6 }).toFile(to);
    console.log(to, `${width} x ${height}`, `${(statSync(to).size / 1e6).toFixed(2)} MB`);
  }
})();
