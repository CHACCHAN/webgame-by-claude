// Draws the blue guide signs over the streets and the plates with the junctions' names beside the signals into one
// picture, from the packed city's index (`guides`, `crossings`): run it again when those change.
//   FONTS=<dir> node tools/city/boards.cjs [out dir]     (default public/textures/city) → boards.webp, boards-1k.webp and
//   src/game/city/boards.json (what is on which cell; a test compares it with the index)
// The signs are those of the Japanese order (道路標識令): 108 (方面及び方向: the places the ways out lead to, white on blue,
// Latin letters under the characters, the number of the road ahead on its marker) and 114 (主要地点: blue on white), and
// the expressway's in white on green (`fast`: like 108, or two low boards in a cell: a ramp's name with 出口 and how far it
// is or the arrow to it, or where the way straight on leads).
// The readings are in `romaji.json`. FONTS holds the unpacked npm package @fontsource/m-plus-rounded-1c (SIL Open Font
// License 1.1), as for `signs.cjs`.
const fs = require('node:fs');
const path = require('node:path');
const { chromium, executablePath } = require('../browser.cjs');

const FONTS = process.env.FONTS, OUT = process.argv[2] || path.join(__dirname, '../../public/textures/city');
if (!FONTS) {
  console.error('FONTS=<folder of unpacked @fontsource packages> node tools/city/boards.cjs [out dir]');
  process.exit(1);
}
const index = JSON.parse(fs.readFileSync(path.join(__dirname, '../../public/city/shinjuku/index.json'), 'utf8')), ROMAJI = require('./romaji.json');
const guides = index.guides.map(({ ahead, left, right, route, fast }) => ({ ahead, left, right, route, fast })), names = Object.keys(index.crossings);
const missing = [...new Set(guides.flatMap((g) => [g.ahead, g.left, g.right, ...(g.fast ?? []).map((t) => t.split('|')[0])]).filter((n) => n && !ROMAJI.places[n])), ...names.filter((n) => !ROMAJI.crossings[n])];
if (missing.length) {
  console.error(`romaji.json has no reading for: ${missing.join(' ')}`);
  process.exit(1);
}
// The ten lane arrows on the sides of 青梅街道ガード. Two adjacent
// cells each, the upper half first. Leave blue around each half for mips.
const lanes = [
  ['ichigaya', '市 ケ 谷', 'Ichigaya', 'up'],
  ['east', '新宿駅 東口', 'Shinjuku STN', 'right'],
  ['west', '新宿駅 西口', 'Shinjuku STN', 'left'],
  ['fork', '青梅街道', 'Omekaido', 'fork'],
  ['ome', '青梅街道', 'Omekaido', 'up'],
];
const first = 203 - lanes.length * 2;
const arrows = Object.fromEntries(lanes.map(([key], i) => [key, first + i * 2]));
// the picture: 9 × 9 guide signs of 227 × 148, under them 12 × 17 plates of 170 × 42, the last for the underground's way in
// (`signs.ts` has the same numbers)
if (guides.length > 81 || names.length > first) throw new Error(`${guides.length} guide signs, ${names.length} plates: more than the picture holds`);

function draw({ guides, names, ROMAJI, lanes, arrows }) {
  const S = 2048, canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  const BLUE = '#0b4b9c', GREEN = '#0b6b46', WHITE = '#f4f6f6', KANJI = '800 100px "M PLUS Rounded 1c"', LATIN = '700 100px "M PLUS Rounded 1c"';
  g.fillStyle = BLUE, g.fillRect(0, 0, S, S);

  /** a line of text `h` high (its characters, not what hangs below), as wide as it is or squeezed into `w`, its middle at x; y = its foot */
  const text = (t, x, y, h, w, font, fill) => {
    g.save(), (g.font = font), (g.fillStyle = fill), (g.textAlign = 'center'), (g.textBaseline = 'alphabetic');
    const size = h / (font === LATIN ? 73 : 86), wide = g.measureText(t).width * size, squeeze = Math.min(1, w / wide);
    g.translate(x, y - (font === LATIN ? 0 : h * 0.07)), g.scale(size * Math.max(squeeze, 0.62), size * Math.min(1, squeeze / 0.62)), g.fillText(t, 0, 0), g.restore();
  };
  const poly = (pts, fill) => ((g.fillStyle = fill), g.beginPath(), pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), g.closePath(), g.fill());

  /** a low board of the expressway, 360 × 117 cm: name, what, how far or the arrow */
  const low = (t) => {
    const [name, what, note] = t.split('|'), way = { '↖': [-1, -1], '↗': [1, -1], '↑': [0, -1] }[note], right = note === '↗';
    g.beginPath(), g.rect(0, 0, 360, 117.4), g.clip(), g.fillStyle = GREEN, g.fillRect(0, 0, 360, 118);
    g.strokeStyle = WHITE, g.lineWidth = 3.4, g.beginPath(), g.roundRect(5, 5, 350, 107, 11), g.stroke();
    // (the arrow stands on the side it points to)
    if (way) {
      const l = Math.hypot(...way), [dx, dy] = way.map((v) => v / l), x = right ? 316 : 44, y = 60, bar = 7.5;
      const at = (f, r) => [x + dx * f - dy * r, y + dy * f + dx * r];
      poly([at(-34, -bar), at(8, -bar), at(8, bar), at(-34, bar)], WHITE), poly([at(38, 0), at(6, -23), at(6, 23)], WHITE);
    }
    const from = way && !right ? 84 : 18, to = way && right ? 276 : 342, box = what ? 74 : 0, far = way ? 0 : 92, x = (from + to - box - far) / 2, w = to - from - box - far - 12;
    text(name, x, 66, 40, w, KANJI, WHITE), text(ROMAJI.places[name], x, 94, 16, w, LATIN, WHITE);
    if (box) {
      const bx = to - far - box + 3;
      g.fillStyle = WHITE, g.beginPath(), g.roundRect(bx, 24, 66, 70, 6), g.fill(), text(what, bx + 33, 62, 29, 58, KANJI, GREEN), text('EXIT', bx + 33, 85, 14, 56, LATIN, GREEN);
    }
    if (far) text(note, to - 42, 78, 34, 84, LATIN, WHITE);
  };
  guides.forEach((s, i) => {
    // a board of 360 × 235 cm; everything on it in cm
    g.save(), g.translate((i % 9) * 227, Math.floor(i / 9) * 148);
    g.beginPath(), g.rect(0, 0, 227, 148), g.clip(), g.scale(227 / 360, 148 / 235);
    if (s.fast?.length) return s.fast.forEach((t, k) => (g.save(), g.translate(0, k * 117.5), low(t), g.restore())), g.restore();
    if (s.fast) g.fillStyle = GREEN, g.fillRect(0, 0, 360, 235);
    g.strokeStyle = WHITE, g.lineWidth = 3.4, g.beginPath(), g.roundRect(5, 5, 350, 225, 12), g.stroke();
    const cx = 180, cy = 146, bar = 13;
    // the arrows: the way one comes from, and the ways on
    const head = (x, y, dx, dy) => poly([[x + dx * 21, y + dy * 21], [x - dy * 17, y + dx * 17], [x + dy * 17, y - dx * 17]], WHITE);
    g.fillStyle = WHITE;
    g.fillRect(cx - bar / 2, cy - bar / 2, bar, 222 - cy + bar / 2);
    if (s.ahead) g.fillRect(cx - bar / 2, 92, bar, cy - 92 + bar / 2), head(cx, 93, 0, -1);
    if (s.left) g.fillRect(cx - 45, cy - bar / 2, 45 + bar / 2, bar), head(cx - 44, cy, -1, 0);
    if (s.right) g.fillRect(cx - bar / 2, cy - bar / 2, 45 + bar / 2, bar), head(cx + 44, cy, 1, 0);
    if (s.ahead) text(s.ahead, cx + (s.route ? 24 : 0), 45, 31, 240, KANJI, WHITE), text(ROMAJI.places[s.ahead], cx + (s.route ? 24 : 0), 62, 12, 250, LATIN, WHITE);
    for (const [n, x] of [[s.left, 61], [s.right, 299]]) if (n) text(n, x, cy + 1, 27, 92, KANJI, WHITE), text(ROMAJI.places[n], x, cy + 19, 11, 96, LATIN, WHITE);
    if (s.route) {
      // the marker of the road ahead: a national road's rounded triangle on its point, a prefectural road's hexagon
      const n = s.route.replace(/\D/g, ''), state = s.route.startsWith('国道'), len = s.ahead.length * 32, x = cx + 24 - Math.min(len, 240) / 2 - 34, y = 38;
      g.save(), g.translate(x, y), (g.lineJoin = 'round'), (g.strokeStyle = WHITE), (g.lineWidth = 3);
      g.beginPath();
      if (state) g.moveTo(-13, -17), g.quadraticCurveTo(0, -21, 13, -17), g.quadraticCurveTo(23, -13, 18, -3), g.lineTo(7, 16), g.quadraticCurveTo(0, 25, -7, 16), g.lineTo(-18, -3), g.quadraticCurveTo(-23, -13, -13, -17);
      else for (let k = 0; k < 6; k++) g.lineTo(22 * Math.cos((k * Math.PI) / 3), 20 * Math.sin((k * Math.PI) / 3));
      g.closePath(), g.stroke();
      if (state) text('国道', 0, -7, 7, 20, KANJI, WHITE), text(n, 0, 8, 13, 24, KANJI, WHITE);
      else text('都道', 0, -8, 6.5, 20, KANJI, WHITE), text(n, 0, 8, 13.5, 30, KANJI, WHITE), text('東京', 0, 16, 6, 20, KANJI, WHITE);
      g.restore();
    }
    g.restore();
  });
  names.forEach((n, i) => {
    g.save(), g.translate((i % 12) * 170, 1332 + Math.floor(i / 12) * 42);
    g.fillStyle = WHITE, g.fillRect(0, 0, 170, 42), (g.strokeStyle = BLUE), (g.lineWidth = 1.6), g.beginPath(), g.roundRect(2.5, 2.5, 165, 37, 4), g.stroke();
    text(n, 85, 25.5, 18.5, 152, KANJI, BLUE), text(ROMAJI.crossings[n], 85, 35.5, 6.6, 154, LATIN, BLUE);
    g.restore();
  });
  lanes.forEach(([key, name, latin, way]) => {
    const fork = way === 'fork', x = fork ? 71 : 54;
    const half = (n) => {
      const k = arrows[key] + n;
      g.save(), g.translate((k % 12) * 170 + 31, 1332 + Math.floor(k / 12) * 42 + 3);
    };
    half(0);
    text(name, x, 21, 18, fork ? 68 : 98, KANJI, WHITE);
    text(latin, x, 33, 8, fork ? 64 : 96, LATIN, WHITE);
    g.restore();
    half(1);
    if (way === 'up' || fork) {
      poly([[x - 4, 33], [x - 4, 16], [x - 9, 16], [x, 2], [x + 9, 16], [x + 4, 16], [x + 4, 33]], WHITE);
      if (fork) {
        text('新宿駅西口', 28, 10.5, 8.5, 52, KANJI, WHITE);
        poly([[10, 20], [23, 13], [23, 17], [69, 17], [69, 23], [23, 23], [23, 27]], WHITE);
      }
    } else {
      if (way === 'right') g.translate(108, 0), g.scale(-1, 1);
      g.strokeStyle = WHITE, g.lineWidth = 8, g.beginPath(), g.moveTo(76, 33), g.lineTo(76, 23);
      g.quadraticCurveTo(76, 11, 64, 11), g.lineTo(33, 11), g.stroke();
      poly([[19, 11], [36, 2], [36, 20]], WHITE);
    }
    g.restore();
  });
  // over the stairs to the underground: white on blue, lit from within
  g.save(), g.translate(11 * 170, 1332 + 16 * 42), g.fillStyle = BLUE, g.fillRect(0, 0, 170, 42);
  text('地下鉄 入口', 85, 26, 20, 150, KANJI, WHITE), text('Subway', 85, 36.5, 7, 150, LATIN, WHITE), g.restore();
  const small = document.createElement('canvas');
  small.width = small.height = 1024;
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high', s.drawImage(canvas, 0, 0, 1024, 1024);
  return { big: canvas.toDataURL('image/webp', 0.86), small: small.toDataURL('image/webp', 0.86) };
}

(async () => {
  const dir = fs.readdirSync(FONTS).find((d) => d.startsWith('fontsource-m-plus-rounded-1c-')) ?? 'm-plus-rounded-1c', root = path.resolve(FONTS, dir, fs.existsSync(path.join(FONTS, dir, 'package')) ? 'package' : '.');
  const page0 = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'boards-')), 'boards.html');
  fs.writeFileSync(page0, `<!doctype html><meta charset="utf-8">${[700, 800].map((w) => `<link rel="stylesheet" href="file://${root}/${w}.css">`).join('')}<body></body>`);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => (console.error(e.stack), (process.exitCode = 1)));
  await page.goto(`file://${page0}`);
  // (the font comes in pieces by range of characters: all that are drawn have to be there before)
  const chars = [...new Set([...guides.flatMap((s) => Object.values(s).flat().filter(Boolean)), ...names, ...lanes.flat(), ...Object.values(ROMAJI).flatMap((r) => Object.values(r)), '国道都道東京地下鉄入口出SubwayEXITm0123456789'].join(''))].join('');
  await page.evaluate(async (t) => {
    for (const w of [700, 800]) if (!(await document.fonts.load(`${w} 40px "M PLUS Rounded 1c"`, t)).length) throw new Error('no font');
  }, chars);
  const p = await page.evaluate(draw, { guides, names, ROMAJI, lanes, arrows });
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, url] of [['boards', p.big], ['boards-1k', p.small]]) fs.writeFileSync(path.join(OUT, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(__dirname, '../../src/game/city/boards.json'), `{\n  "guides": [\n${guides.map((s) => `    ${JSON.stringify(s)}`).join(',\n')}\n  ],\n  "crossings": ${JSON.stringify(names)},\n  "lanes": ${JSON.stringify(arrows)}\n}\n`);
  console.log(`${guides.length} guide signs (${guides.filter((s) => s.fast).length} of the expressway), ${names.length} plates; ${['boards', 'boards-1k'].map((f) => `${f} ${(fs.statSync(path.join(OUT, `${f}.webp`)).size / 1e3).toFixed(0)} kB`).join(', ')}`);
})();
