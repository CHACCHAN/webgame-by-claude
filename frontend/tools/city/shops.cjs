// Packs the shops as one looks into them from three sides (tools/blender/city/shop_views.py) for the glass fronts near the
// player:  node tools/city/shops.cjs <its --out dir>/shops  → public/textures/city/shops/<k>.webp
// The colour is packed as a photograph; the alpha, how deep every point lies, without loss (a step of it is 2 cm on a side wall: fewer steps make saw teeth of what is written there).
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const from = process.argv[2], to = path.join(__dirname, '../../public/textures/city/shops');
(async () => {
  if (!from) throw new Error('node tools/city/shops.cjs <dir with 0.png, 1.png …>');
  fs.mkdirSync(to, { recursive: true });
  let sum = 0;
  for (const f of fs.readdirSync(from).filter((n) => /^\d+\.png$/.test(n)).sort((a, b) => parseInt(a) - parseInt(b))) {
    const out = path.join(to, f.replace('.png', '.webp'));
    await sharp(path.join(from, f)).webp({ quality: 80, alphaQuality: 100, effort: 6, smartSubsample: true }).toFile(out);
    sum += fs.statSync(out).size;
    console.log(f, `${(fs.statSync(out).size / 1024).toFixed(0)} kB`);
  }
  console.log(`all ${(sum / 1048576).toFixed(2)} MB`);
})().catch((e) => (console.error(e.message), process.exit(1)));
