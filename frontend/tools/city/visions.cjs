// Draws what the town's great screens of light and the gates of 歌舞伎町 show into one picture (2048 × 1024): six films of
// 682 × 384, under them six signs of 682 × 128 (`src/game/city/landmarks.ts` has the same numbers).
//   FONTS=<dir> NIGHT=<picture> DAWN=<picture> TOWN=<picture> BOWL=<picture> node tools/city/visions.cjs [out dir]     (default public/textures/city)
//   → visions.webp, visions-1k.webp
// NIGHT and DAWN are pictures of the game itself (16:9), as `tools/shots.cjs` takes them:
//   COURSES=oboro-downhill TOD=night,dawn ONLY=hairpin,third CAR=r34 W=1364 H=768 node tools/shots.cjs film <dir>
// TOWN is a street of the game's Shinjuku by night (`tools/city-look.cjs`), BOWL a dish of `tools/blender/city/dishes.py` (ramen).
// The shops are the town's invented ones (`signs.json`). FONTS holds unpacked @fontsource packages (SIL Open Font
// License 1.1), as for `signs.cjs`.
const fs = require('node:fs');
const path = require('node:path');
const { chromium, executablePath } = require('../browser.cjs');

const { FONTS, NIGHT, DAWN, TOWN, BOWL } = process.env, OUT = process.argv[2] || path.join(__dirname, '../../public/textures/city');
if (!FONTS || !NIGHT || !DAWN || !TOWN || !BOWL) {
  console.error('FONTS=<folder of unpacked @fontsource packages> NIGHT=<jpg> DAWN=<jpg> TOWN=<jpg> BOWL=<png> node tools/city/visions.cjs [out dir]');
  process.exit(1);
}
const USED = [['shippori-mincho', 'Shippori Mincho', [800]], ['zen-kaku-gothic-new', 'Zen Kaku Gothic New', [700, 900]], ['dela-gothic-one', 'Dela Gothic One', [400]], ['mochiy-pop-one', 'Mochiy Pop One', [400]], ['reggae-one', 'Reggae One', [400]], ['rocknroll-one', 'RocknRoll One', [400]], ['kaisei-decol', 'Kaisei Decol', [700]]];
const TEXT = '朧峠今夜、峠で。夜明けまで走ろうTOUGE NOCTURNE冬の大感謝祭ひかり堂カメラ東口すぐ下取り即日まちかどマート24おでんあったまってますだし香る湯けむりサウナととのう新宿横断歩道は歩行者優先です止まってゆずって運転中のながらスマホ禁止歌舞伎町一番街さくら通り東通りセントラルロード％0123456789!！・年末間営業時夜を、撮ろう。濃厚鶏白湯雷鳥らーめん円深夜四時まで0123456789';

async function draw({ night, dawn, town, bowl }) {
  const W = 2048, H = 1024, canvas = document.createElement('canvas');
  canvas.width = W, canvas.height = H;
  const g = canvas.getContext('2d');
  const load = (src) => new Promise((ok, bad) => { const i = new Image(); (i.onload = () => ok(i)), (i.onerror = bad), (i.src = src); });
  const pics = { night: await load(night), dawn: await load(dawn), town: await load(town), bowl: await load(bowl) };
  const FW = 682, FH = 384, SH = 128;
  const MIN = '800 100px "Shippori Mincho"', GO = '900 100px "Zen Kaku Gothic New"', GO7 = '700 100px "Zen Kaku Gothic New"', DELA = '400 100px "Dela Gothic One"', MOCHI = '400 100px "Mochiy Pop One"', REG = '400 100px "Reggae One"', ROCK = '400 100px "RocknRoll One"', KAI = '700 100px "Kaisei Decol"';
  /** `size` px high characters, at most `w` wide */
  const text = (t, x, y, size, font, fill, { w = 1e4, align = 'center', gap = 0, edge = null, thick = 0 } = {}) => {
    g.save(), (g.font = font), (g.textAlign = align), (g.textBaseline = 'middle'), (g.letterSpacing = `${gap * 100}px`);
    const k = Math.min(size / 100, w / g.measureText(t).width);
    g.translate(x, y), g.scale(k, k), (g.lineJoin = 'round');
    if (edge) (g.strokeStyle = edge), (g.lineWidth = (thick * 2) / k), g.strokeText(t, 0, 0);
    (g.fillStyle = fill), g.fillText(t, 0, 0), g.restore();
  };
  const film = (i, paint) => (g.save(), g.translate((i % 3) * FW, Math.floor(i / 3) * FH), g.beginPath(), g.rect(0, 0, FW, FH), g.clip(), paint(), g.restore());
  const ramp = (x0, y0, x1, y1, ...stops) => { const r = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => r.addColorStop(i / (stops.length - 1), c)); return r; };
  const fill = (c, x = 0, y = 0, w = FW, h = FH) => ((g.fillStyle = c), g.fillRect(x, y, w, h));
  /** a picture over the whole film, `z` times as large, its point (px, py) in the middle */
  const photo = (img, z, px, py) => { const k = Math.max(FW / img.width, FH / img.height) * z, w = img.width * k, h = img.height * k; g.drawImage(img, Math.min(0, Math.max(FW - w, FW / 2 - px * w)), Math.min(0, Math.max(FH - h, FH / 2 - py * h)), w, h); };
  const disc = (x, y, r, c) => ((g.fillStyle = c), g.beginPath(), g.arc(x, y, r, 0, 7), g.fill());

  // the game's own
  film(0, () => {
    photo(pics.night, 1.25, 0.42, 0.62), fill(ramp(0, 0, FW, 0, 'rgba(4,6,14,0.86)', 'rgba(4,6,14,0.35)', 'rgba(4,6,14,0)'));
    text('朧峠', 176, 150, 138, MIN, '#f4f6ff', { gap: 0.04 }), text('TOUGE NOCTURNE', 176, 250, 25, GO, '#5fe3ff', { gap: 0.18 }), text('今夜、峠で。', 176, 304, 32, MIN, '#f4f6ff', { gap: 0.1 });
    fill('#5fe3ff', 0, FH - 6, FW, 6);
  });
  // the camera shop: the town by night, as one takes it
  film(1, () => {
    photo(pics.town, 1.1, 0.56, 0.5), fill(ramp(0, 0, FW, 0, 'rgba(6,6,12,0.82)', 'rgba(6,6,12,0.45)', 'rgba(6,6,12,0)'));
    // (the finder's corners)
    (g.strokeStyle = 'rgba(255,255,255,0.9)'), (g.lineWidth = 4);
    for (const [x, y, a, b] of [[388, 54, 1, 1], [648, 54, -1, 1], [388, 252, 1, -1], [648, 252, -1, -1]]) g.beginPath(), g.moveTo(x + a * 34, y), g.lineTo(x, y), g.lineTo(x, y + b * 34), g.stroke();
    text('夜を、', 34, 78, 78, MIN, '#ffffff', { align: 'left' }), text('撮ろう。', 34, 172, 78, MIN, '#ffffff', { align: 'left' });
    fill('#e4141c', 0, 300, FW, 84), text('ひかり堂カメラ', 34, 342, 50, GO, '#ffffff', { align: 'left', w: 320 }), text('東口すぐ・下取り即日', FW - 30, 342, 28, GO, '#ffe968', { align: 'right', w: 270 });
  });
  // morning on the pass
  film(2, () => {
    photo(pics.dawn, 1.04, 0.5, 0.6), fill(ramp(0, 0, 0, FH, 'rgba(16,10,20,0.72)', 'rgba(16,10,20,0.3)', 'rgba(16,10,20,0)', 'rgba(16,10,20,0)'));
    text('夜明けまで、走ろう。', FW / 2, 74, 56, MIN, '#fff4e2', { gap: 0.08 }), text('TOUGE NOCTURNE', FW / 2, 128, 20, GO, '#ffd9a0', { gap: 0.3 });
  });
  /** vapour that rises: broad soft strokes, one over the other */
  const vapour = (x, y, wide, high, n, a) => {
    g.save(), (g.filter = 'blur(14px)'), (g.lineCap = 'round');
    for (let k = 0; k < n; k++) { (g.strokeStyle = `rgba(255,255,255,${a * (0.5 + 0.5 * Math.sin(k * 2.4) ** 2)})`), (g.lineWidth = 16 + ((k * 7) % 5) * 7), g.beginPath(); for (let t = 0; t <= 24; t++) g.lineTo(x + (k / (n - 1) - 0.5) * wide * (1 - t / 60) + Math.sin(t * 0.33 + k * 1.7) * (6 + t * 0.9), y - (t / 24) * high); g.stroke(); }
    g.restore();
  };
  // a bowl of noodles, close
  film(3, () => {
    fill(ramp(0, 0, FW, FH, '#1c0503', '#6e0f08', '#2a0704')), g.save(), (g.filter = 'blur(30px)'), disc(500, 220, 170, 'rgba(255,120,40,0.4)'), g.restore();
    const D = pics.bowl, w = 470; g.drawImage(D, 262, 392 - w * 0.86, w, (w * D.height) / D.width), vapour(490, 170, 260, 190, 7, 0.2);
    text('濃厚鶏白湯', 172, 62, 42, MIN, '#ffdca0', { gap: 0.06 }), text('雷鳥', 172, 168, 142, KAI, '#ffffff'), text('らーめん 850円', 172, 272, 40, GO, '#ffdca0', { w: 290 }), text('深夜四時まで', 172, 330, 32, GO, '#ffffff', { gap: 0.06 });
  });
  // the sauna
  film(4, () => {
    fill(ramp(0, 0, 0, FH, '#03101f', '#0a2f4c', '#134a63'));
    // (its stove's stones in the light from below, vapour over them)
    g.save(); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 130; k++) { const x = 400 + rnd() * 300, y = 336 + (k / 130) * 60, r = 11 + rnd() * 17, q = g.createRadialGradient(x - r * 0.2, y - r * 0.5, 1, x, y, r); q.addColorStop(0, ['#4c4640', '#3e4448', '#5a4a40'][k % 3]), q.addColorStop(0.65, '#1c2024'), q.addColorStop(1, '#06090c'), (g.fillStyle = q), g.beginPath(), g.ellipse(x, y, r, r * (0.55 + rnd() * 0.25), rnd() * 3, 0, 7), g.fill(); }
    g.restore(), vapour(540, 330, 260, 330, 9, 0.2), vapour(560, 300, 160, 260, 5, 0.22);
    text('ととのう、新宿。', 32, 120, 62, MIN, '#ffffff', { align: 'left', gap: 0.04, w: 500 }), text('サウナ 湯けむり', 34, 216, 64, GO, '#ffffff', { align: 'left', w: 420 }), text('24時間営業', 34, 296, 34, GO, '#9fe0f4', { align: 'left', gap: 0.08 });
  });
  // the police's word on crossings
  film(5, () => {
    fill('#1b1e23'), (g.fillStyle = '#eef0f0');
    for (let k = -1; k < 9; k++) g.beginPath(), g.moveTo(40 + k * 92, 232), g.lineTo(84 + k * 92, 232), g.lineTo(66 + k * 110 - 60, FH), g.lineTo(6 + k * 110 - 60, FH), g.fill();
    fill(ramp(0, 0, 0, 226, '#ffd21a', '#ffbe00'), 0, 0, FW, 214);
    text('横断歩道は', FW / 2, 58, 52, GO, '#15171a', { gap: 0.06 }), text('歩行者優先', FW / 2, 146, 98, DELA, '#15171a', { w: 630 });
    g.save(), (g.fillStyle = '#0b4ba0'), g.beginPath(), g.roundRect(196, 292, 290, 58, 10), g.fill(), g.restore(), text('止まって、ゆずって。', FW / 2, 322, 30, GO, '#ffffff', { w: 270 });
  });

  // the gates' names (k: 0 … 2 in the first row), and the boxes on their posts, which lie with their heads to the left
  const sign = (i, paint) => (g.save(), g.translate((i % 3) * FW, 768 + Math.floor(i / 3) * SH), g.beginPath(), g.rect(0, 0, FW, SH), g.clip(), paint(), g.restore());
  const flower = (x, y, r, c, turn = 0) => { g.save(), g.translate(x, y), g.rotate(turn), (g.fillStyle = c); for (let k = 0; k < 5; k++) g.rotate((2 * Math.PI) / 5), g.beginPath(), g.moveTo(0, 0), g.bezierCurveTo(-r * 0.62, -r * 0.45, -r * 0.4, -r, -r * 0.1, -r * 0.98), g.lineTo(0, -r * 0.84), g.lineTo(r * 0.1, -r * 0.98), g.bezierCurveTo(r * 0.4, -r, r * 0.62, -r * 0.45, 0, 0), g.fill(); g.restore(), disc(x, y, r * 0.13, '#ffe27a'); };
  sign(0, () => (fill(ramp(0, 0, 0, SH, '#e01019', '#a3060c'), 0, 0, FW, SH), text('歌舞伎町一番街', FW / 2, SH / 2 + 2, 92, GO, '#fffdf2', { w: 620, edge: '#6d0207', thick: 6 })));
  sign(1, () => {
    fill(ramp(0, 0, 0, SH, '#ff8fbd', '#f0568f'), 0, 0, FW, SH);
    for (const [x, y, r, t] of [[52, 40, 34, 0.2], [104, 94, 24, 0.9], [630, 88, 36, 0.5], [580, 34, 24, 1.2], [18, 104, 18, 0.4]]) flower(x, y, r, '#ffe4ef', t);
    text('さくら通り', FW / 2, SH / 2 + 2, 88, ROCK, '#ffffff', { w: 430, edge: '#c22a63', thick: 5 });
  });
  sign(2, () => (fill('#f6efd8', 0, 0, FW, SH), fill('#1f6b48', 0, 0, FW, 9), fill('#1f6b48', 0, SH - 9, FW, 9), text('歌舞伎町', 200, SH / 2 + 2, 60, KAI, '#1f6b48', { w: 270 }), text('東通り', 478, SH / 2 + 2, 88, KAI, '#b3161c', { w: 300 })));
  sign(3, () => (fill(ramp(0, 0, FW, 0, '#0b2f86', '#1766d0', '#0b2f86'), 0, 0, FW, SH), text('セントラルロード', FW / 2, SH / 2 + 2, 78, REG, '#ffffff', { w: 630, edge: '#071c50', thick: 4 })));
  const upright = (i, ground, ink, edge) => sign(i, () => {
    fill(ground, 0, 0, FW, SH), g.transform(0, -1, 1, 0, 0, SH);
    [...'歌舞伎町'].forEach((c, k) => text(c, SH / 2, 98 + k * 162, 116, GO, ink, { w: 112, edge, thick: 4 }));
  });
  upright(4, '#c40d14', '#fffdf2', '#6d0207'), upright(5, '#fff4f7', '#d23c74', null);

  const small = document.createElement('canvas');
  (small.width = W / 2), (small.height = H / 2);
  const s = small.getContext('2d');
  (s.imageSmoothingQuality = 'high'), s.drawImage(canvas, 0, 0, W / 2, H / 2);
  // the films' mean light (linear), for what falls on the street
  const d = g.getImageData(0, 0, 3 * FW, 2 * FH).data, m = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4 * 97) for (let c = 0; c < 3; c++) { const v = d[i + c] / 255; m[c] += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
  return { big: canvas.toDataURL('image/webp', 0.9), small: small.toDataURL('image/webp', 0.9), mean: m.map((v) => v / (d.length / (4 * 97))) };
}

(async () => {
  const css = USED.flatMap(([pkg, , weights]) => {
    const dir = fs.readdirSync(FONTS).find((d) => d.startsWith(`fontsource-${pkg}-`)) ?? pkg, root = path.resolve(FONTS, dir, fs.existsSync(path.join(FONTS, dir, 'package')) ? 'package' : '.');
    return weights.map((w) => `<link rel="stylesheet" href="file://${root}/${w}.css">`);
  });
  const page0 = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'visions-')), 'visions.html');
  fs.writeFileSync(page0, `<!doctype html><meta charset="utf-8">${css.join('')}<body></body>`);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => (console.error(e.stack), (process.exitCode = 1)));
  await page.goto(`file://${page0}`);
  await page.evaluate(async ({ used, t }) => {
    for (const [, name, weights] of used) for (const w of weights) if (!(await document.fonts.load(`${w} 40px "${name}"`, t)).length) throw new Error(`no font ${name}`);
  }, { used: USED, t: TEXT });
  const data = (f) => `data:image/${/png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`;
  const p = await page.evaluate(draw, { night: data(NIGHT), dawn: data(DAWN), town: data(TOWN), bowl: data(BOWL) });
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, url] of [['visions', p.big], ['visions-1k', p.small]]) fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${['visions', 'visions-1k'].map((f) => `${f} ${(fs.statSync(path.join(OUT, `${f}.webp`)).size / 1e3).toFixed(0)} kB`).join(', ')}; the films' mean light ${p.mean.map((v) => v.toFixed(3)).join(' ')}`);
})();
