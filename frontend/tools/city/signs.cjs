// Draws what is written on the city's shop fronts, projecting signs, roof boards and traffic signs into one picture.
//   FONTS=<dir> node tools/city/signs.cjs [out dir]     (default public/textures/city) → signs.webp, signs-1k.webp,
//   and src/game/city/signs.json (per cell: its colours, for the light it throws on the street)
// Every shop, bank, hotel and drink here is invented; what is not a name is the plain word for the trade. The traffic
// signs follow the Japanese order on road signs (道路標識令): shapes, colours, figures.
// FONTS holds the unpacked npm packages of the fonts below (SIL Open Font License 1.1, used only to draw this picture):
//   for f in <names>; do npm pack @fontsource/$f; done, each unpacked into its own folder.
const fs = require('node:fs');
const path = require('node:path');
const { chromium, executablePath } = require('../browser.cjs');

const FONTS = process.env.FONTS, OUT = process.argv[2] || path.join(__dirname, '../../public/textures/city');
if (!FONTS) {
  console.error('FONTS=<folder of unpacked @fontsource packages> node tools/city/signs.cjs [out dir]');
  process.exit(1);
}
const FAMILIES = {
  'zen-kaku-gothic-new': ['700', '900'], 'shippori-mincho': ['700', '800'], 'dela-gothic-one': ['400'], 'reggae-one': ['400'], 'potta-one': ['400'], 'yusei-magic': ['400'], 'kaisei-decol': ['700'],
  'yuji-syuku': ['400'], 'mochiy-pop-one': ['400'], 'zen-antique': ['400'], 'm-plus-rounded-1c': ['800'], 'rocknroll-one': ['400'],
};

/** what the page draws (runs in the browser) */
function draw() {
  const S = 2048, canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#222', g.fillRect(0, 0, S, S);
  const F = {
    kaku: '900 100px "Zen Kaku Gothic New"', kakub: '700 100px "Zen Kaku Gothic New"', mincho: '800 100px "Shippori Mincho"', dela: '400 100px "Dela Gothic One"', reggae: '400 100px "Reggae One"', potta: '400 100px "Potta One"',
    yusei: '400 100px "Yusei Magic"', decol: '700 100px "Kaisei Decol"', brush: '400 100px "Yuji Syuku"', pop: '400 100px "Mochiy Pop One"', antique: '400 100px "Zen Antique"', round: '800 100px "M PLUS Rounded 1c"', rock: '400 100px "RocknRoll One"',
  };
  const rnd = (() => { let s = 7; return () => ((s = (s * 48271) % 2147483647) / 2147483647); })();
  const out = [];

  /** text set to fill a box (stretched a little at most), one line or upright */
  const text = (t, x, y, w, h, font, fill, { line, thick = 0, glow, upright = false, stretch = 1.25, align = 'center' } = {}) => {
    g.save();
    g.font = F[font];
    g.textBaseline = 'alphabetic', g.textAlign = 'left', g.lineJoin = 'round';
    const paint = (str, bx, by, bw, bh) => {
      const m = g.measureText(str), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      let sx = bw / tw, sy = bh / th;
      if (sx > sy * stretch) sx = sy * stretch;
      if (sy > sx * stretch) sy = sx * stretch;
      const ox = align === 'left' ? bx : bx + (bw - tw * sx) / 2;
      g.save();
      g.translate(ox + m.actualBoundingBoxLeft * sx, by + (bh - th * sy) / 2 + m.actualBoundingBoxAscent * sy);
      g.scale(sx, sy);
      if (glow) (g.shadowColor = glow), (g.shadowBlur = 14);
      if (line) (g.strokeStyle = line), (g.lineWidth = thick / Math.min(sx, sy)), g.strokeText(str, 0, 0);
      g.fillStyle = fill;
      g.fillText(str, 0, 0);
      if (glow) g.fillText(str, 0, 0);
      g.restore();
    };
    if (upright) {
      // (a long vowel's bar stands upright in vertical writing)
      const cs = [...t], step = h / cs.length;
      cs.forEach((c, i) => {
        if (c === 'ー' || c === '〜') {
          g.save(), g.translate(x + w / 2, y + step * (i + 0.5)), g.rotate(Math.PI / 2), g.scale(1, -1);
          paint(c, -step * 0.36, -w * 0.08, step * 0.72, w * 0.16), g.restore();
        } else {
          const small = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(c), k = small ? 0.66 : 0.88, e = Math.min(w, step) * k;
          paint(c, x + (w - e) / 2 + (small ? e * 0.12 : 0), y + step * i + (step - e) / 2, e, e);
        }
      });
    } else paint(t, x, y, w, h);
    g.restore();
  };
  const fill = (c, x, y, w, h) => ((g.fillStyle = c), g.fillRect(x, y, w, h));

  /** one cell: clipped, framed, lit unevenly from behind as such boxes are; its mean colour is noted */
  const cell = (region, i, x, y, w, h, spec, body) => {
    g.save();
    g.beginPath(), g.rect(x, y, w, h), g.clip();
    g.translate(x, y);
    fill(spec.bg, 0, 0, w, h);
    body(w, h);
    if (spec.box !== false) {
      // tubes behind the acrylic: brighter bands, darker towards the frame
      const n = Math.max(2, Math.round(h / 64));
      for (let k = 0; k < n; k++) {
        const c = ((k + 0.5) / n) * h, s = (0.62 * h) / n, q = g.createLinearGradient(0, c - s, 0, c + s);
        q.addColorStop(0, 'rgba(0,0,0,0.10)'), q.addColorStop(0.5, 'rgba(255,255,255,0.05)'), q.addColorStop(1, 'rgba(0,0,0,0.10)');
        g.fillStyle = q, g.fillRect(0, c - s, w, 2 * s);
      }
      for (let k = 0; k < 40; k++) fill(`rgba(20,16,10,${0.02 + rnd() * 0.05})`, rnd() * w, rnd() * h, 1 + rnd() * w * 0.12, 1 + rnd() * 3);
      g.strokeStyle = 'rgba(18,18,20,0.85)', g.lineWidth = 5, g.strokeRect(0, 0, w, h);
    }
    g.restore();
    const d = g.getImageData(x, y, w, h).data, lin = (v) => (v <= 10 ? v / 3294 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
    let r = 0, gr = 0, b = 0;
    for (let k = 0; k < d.length; k += 4) (r += lin(d[k])), (gr += lin(d[k + 1])), (b += lin(d[k + 2]));
    const n = d.length / 4, f = (v) => +(v / n).toFixed(3);
    out.push({ r: region, i, name: spec.name, mean: [f(r), f(gr), f(b)], lit: spec.lit ?? 1 });
  };

  // ---- fascias, 512 × 128, two for each of the sixteen kinds of shop (the order of the rooms' atlas)
  const H = [
    ['まちかどマート', (w, h) => { fill('#ffffff', 0, 0, w, h); fill('#e8641b', 0, h * 0.7, w, h * 0.12); fill('#13803f', 0, h * 0.82, w, h * 0.18); fill('#13803f', 0, 0, w, h * 0.1); text('まちかどマート', 26, 20, 350, 62, 'round', '#13803f'); text('24', 398, 18, 88, 62, 'kaku', '#e8641b'); }],
    ['コンビニ ほしぞら', (w, h) => { fill('#0d3f8f', 0, 0, w, h); fill('#f3c51c', 0, h * 0.8, w, h * 0.06); g.fillStyle = '#ffffff'; for (const [x, y, r] of [[52, 46, 24]]) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); } text('ほしぞら', 96, 18, 280, 66, 'pop', '#ffffff'); text('コンビニ', 392, 36, 100, 34, 'kaku', '#f3c51c'); }],
    ['ドラッグ 山鳴り', (w, h) => { fill('#f6d21a', 0, 0, w, h); fill('#c4141c', 0, h * 0.74, w, h * 0.26); text('ドラッグ山鳴り', 18, 14, 476, 70, 'dela', '#c4141c'); text('くすり・日用品・化粧品', 110, h * 0.785, 290, 20, 'kaku', '#ffffff'); }],
    ['くすりの朧堂', (w, h) => { fill('#0f7a45', 0, 0, w, h); fill('#ffffff', 22, 26, 76, 76); fill('#0f7a45', 52, 34, 16, 60); fill('#0f7a45', 30, 56, 60, 16); text('くすりの朧堂', 116, 22, 370, 66, 'kaku', '#ffffff'); text('処方せん受付', 220, 98, 170, 18, 'kakub', '#d9f3e2'); }],
    ['らーめん 雷鳥', (w, h) => { fill('#b0140f', 0, 0, w, h); text('らーめん', 20, 34, 170, 58, 'reggae', '#ffe9b0'); text('雷鳥', 212, 12, 282, 104, 'brush', '#ffffff', { stretch: 1.6 }); }],
    ['中華そば 峠一番', (w, h) => { fill('#f2bf12', 0, 0, w, h); fill('#b3160f', 0, 0, w, 14); fill('#b3160f', 0, h - 14, w, 14); text('中華そば', 24, 36, 150, 54, 'yusei', '#1c1410'); text('峠一番', 196, 22, 296, 82, 'potta', '#b3160f'); }],
    ['大衆酒場 三日月', (w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#6b4526'), q.addColorStop(1, '#4e3019'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (let k = 0; k < 60; k++) fill(`rgba(30,14,4,${0.05 + rnd() * 0.14})`, 0, rnd() * h, w, 1 + rnd() * 2); text('大衆酒場', 24, 40, 150, 46, 'antique', '#f5e3bd'); text('三日月', 198, 18, 290, 90, 'brush', '#fff3d8'); }, 0.55],
    ['炭火やきとり 灯り', (w, h) => { fill('#17110e', 0, 0, w, h); text('灯り', 24, 16, 170, 96, 'brush', '#ff9a2e', { stretch: 1.5 }); text('炭火やきとり', 214, 40, 276, 48, 'reggae', '#fff0d2'); }, 0.8],
    ['喫茶 霧降', (w, h) => { fill('#3b2519', 0, 0, w, h); g.strokeStyle = '#d9c39a', g.lineWidth = 3, g.strokeRect(14, 14, w - 28, h - 28); text('喫茶', 44, 42, 110, 48, 'mincho', '#e9d9b6'); text('霧降', 190, 26, 270, 78, 'decol', '#f7ead0', { stretch: 1.7 }); }, 0.7],
    ['珈琲 夜想', (w, h) => { fill('#0f2e27', 0, 0, w, h); text('珈琲', 46, 28, 180, 72, 'antique', '#e8d6a4'); text('夜想', 278, 28, 190, 72, 'mincho', '#f4ead2'); }, 0.75],
    ['すずかけ洋品店', (w, h) => { fill('#f3f1ec', 0, 0, w, h); text('すずかけ洋品店', 70, 40, 372, 50, 'mincho', '#23211f'); }],
    ['古着 こだま', (w, h) => { fill('#15233f', 0, 0, w, h); text('古着', 30, 30, 132, 68, 'rock', '#f1c232'); text('こだま', 196, 22, 286, 84, 'potta', '#f4f0e4'); }],
    ['文月堂書店', (w, h) => { fill('#1f6b4a', 0, 0, w, h); text('文月堂書店', 44, 26, 424, 76, 'mincho', '#ffffff'); }],
    ['古書 山彦', (w, h) => { fill('#d8c79c', 0, 0, w, h); text('古書', 34, 32, 130, 64, 'antique', '#3a2413'); text('山彦', 210, 18, 260, 92, 'brush', '#2a1a0d', { stretch: 1.6 }); }, 0.5],
    ['美容室 しののめ', (w, h) => { fill('#f6eeee', 0, 0, w, h); text('しののめ', 40, 26, 270, 72, 'decol', '#8c4a5b'); text('美容室', 346, 42, 126, 42, 'kakub', '#5a4a4e'); }],
    ['理容 あさひ', (w, h) => { fill('#ffffff', 0, 0, w, h); for (let k = 0; k < 3; k++) (fill('#c8202c', 14 + k * 0, 0, 0, 0)); for (let k = -4; k < 12; k++) { g.save(), g.beginPath(), g.rect(18, 12, 40, h - 24), g.clip(), g.translate(18, 12 + k * 22), g.transform(1, 0.55, 0, 1, 0, 0), fill(k % 3 === 0 ? '#c8202c' : k % 3 === 1 || k % 3 === -2 ? '#ffffff' : '#1c4fa3', 0, 0, 44, 22), g.restore(); } text('理容', 86, 32, 130, 64, 'kaku', '#1c4fa3'); text('あさひ', 246, 24, 244, 80, 'round', '#c8202c'); }],
    ['つきみ信用金庫', (w, h) => { fill('#ffffff', 0, 0, w, h); fill('#17479e', 0, 0, 116, h); g.fillStyle = '#ffd65a', g.beginPath(), g.arc(58, 64, 34, 0, 7), g.fill(); g.fillStyle = '#17479e', g.beginPath(), g.arc(72, 56, 29, 0, 7), g.fill(); text('つきみ信用金庫', 134, 34, 360, 58, 'kaku', '#17479e'); }],
    ['ひなた銀行', (w, h) => { fill('#c71f2d', 0, 0, w, h); text('ひなた銀行', 36, 24, 290, 74, 'round', '#ffffff'); text('新宿支店', 352, 46, 130, 36, 'kakub', '#ffe1d8'); }],
    ['花の店 つぼみ', (w, h) => { fill('#fbf7ea', 0, 0, w, h); for (const [x, c] of [[40, '#e4678c'], [72, '#f0a93a'], [56, '#c94f7c']]) { g.fillStyle = c; for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; g.beginPath(), g.arc(x + Math.cos(a) * 11, (x === 56 ? 88 : 48) + Math.sin(a) * 11, 9, 0, 7), g.fill(); } } text('花の店', 112, 42, 122, 44, 'round', '#3f7a43'); text('つぼみ', 260, 24, 230, 78, 'yusei', '#d1456f'); }],
    ['生花 はなの木', (w, h) => { fill('#2f6b3a', 0, 0, w, h); text('生花', 36, 34, 116, 60, 'antique', '#ffe28a'); text('はなの木', 190, 26, 290, 76, 'pop', '#ffffff'); }],
    ['パン工房 こむぎ野', (w, h) => { fill('#7a4a1f', 0, 0, w, h); text('パン工房', 28, 42, 160, 46, 'yusei', '#ffe7b8'); text('こむぎ野', 214, 22, 276, 84, 'pop', '#fff6e2'); }],
    ['洋菓子 白樺', (w, h) => { fill('#f5efe0', 0, 0, w, h); fill('#1d3e5e', 0, h - 12, w, 12); text('洋菓子', 46, 38, 150, 46, 'mincho', '#7b2d2d'); text('白樺', 246, 20, 220, 80, 'decol', '#1d3e5e', { stretch: 1.4 }); }],
    ['カメラ・時計 ひかり堂', (w, h) => { fill('#d5121b', 0, 0, w, h); fill('#ffe400', 0, h * 0.72, w, h * 0.28); text('ひかり堂', 24, 10, 300, 78, 'dela', '#ffffff'); text('カメラ', 350, 14, 140, 34, 'kaku', '#ffe400'); text('時計', 368, 52, 100, 34, 'kaku', '#ffe400'); text('買取・下取り・修理', 120, h * 0.77, 270, 22, 'kaku', '#c1101a'); }],
    ['でんき館 いなずま', (w, h) => { fill('#103a9c', 0, 0, w, h); g.fillStyle = '#ffe21f', g.beginPath(); for (const [x, y] of [[62, 10], [22, 74], [52, 74], [38, 120], [92, 50], [60, 50], [84, 10]]) g.lineTo(x, y); g.fill(); text('いなずま', 112, 20, 260, 72, 'dela', '#ffe21f'); text('でんき館', 388, 46, 108, 34, 'kaku', '#ffffff'); }],
    ['ゲームセンター 銀河', (w, h) => { const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, '#2b0f6b'), q.addColorStop(0.5, '#6a1a9a'), q.addColorStop(1, '#0c4aa8'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (let k = 0; k < 70; k++) fill('rgba(255,255,255,0.75)', rnd() * w, rnd() * h, 1.6, 1.6); text('銀河', 24, 14, 210, 100, 'reggae', '#ffffff', { glow: '#ff5ad8' }); text('ゲームセンター', 258, 42, 236, 44, 'rock', '#7ff0ff', { glow: '#22b8ff' }); }, 1.2],
    ['あそび場 こうもり', (w, h) => { fill('#0d0d12', 0, 0, w, h); g.strokeStyle = '#ff2f7a', g.lineWidth = 5, g.shadowColor = '#ff2f7a', g.shadowBlur = 16, g.strokeRect(16, 14, w - 32, h - 28), g.shadowBlur = 0; text('こうもり', 40, 32, 260, 64, 'reggae', '#ffef6e', { glow: '#ff9a2e' }); text('あそび場', 330, 44, 140, 42, 'potta', '#8dffb0', { glow: '#1fd36a' }); }, 1.2],
    ['パーラー 満天', (w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ff3b1f'), q.addColorStop(1, '#a80a12'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (let k = 0; k < 32; k++) { g.fillStyle = k % 2 ? '#fff6c0' : '#ffd23a'; g.beginPath(), g.arc(8 + k * 16, 9, 5, 0, 7), g.arc(8 + k * 16, h - 9, 5, 0, 7), g.fill(); } text('パーラー', 26, 40, 170, 50, 'dela', '#ffe98a'); text('満天', 226, 24, 262, 82, 'dela', '#ffffff', { line: '#7a0208', thick: 10, stretch: 1.6 }); }, 1.35],
    ['遊技場 日の出', (w, h) => { fill('#ffd21c', 0, 0, w, h); g.fillStyle = '#e8371c'; g.beginPath(), g.arc(84, h, 58, Math.PI, 0), g.fill(); g.strokeStyle = '#e8371c', g.lineWidth = 7; for (let k = 0; k < 7; k++) { const a = Math.PI + (k / 6) * Math.PI; g.beginPath(), g.moveTo(84 + Math.cos(a) * 68, h + Math.sin(a) * 68), g.lineTo(84 + Math.cos(a) * 92, h + Math.sin(a) * 92), g.stroke(); } text('日の出', 196, 14, 208, 100, 'potta', '#c81a10'); text('遊技場', 420, 24, 74, 80, 'kaku', '#1d1a18'); }, 1.3],
    ['カラオケ うたげ', (w, h) => { fill('#d61a6a', 0, 0, w, h); text('カラオケ', 26, 24, 268, 80, 'dela', '#ffffff'); text('うたげ', 322, 34, 166, 62, 'pop', '#ffe94a'); }, 1.1],
    ['ホテル 夕凪', (w, h) => { fill('#141a2c', 0, 0, w, h); text('ホテル', 54, 44, 140, 42, 'mincho', '#d9b978'); text('夕凪', 246, 26, 214, 76, 'decol', '#f1ddab', { stretch: 1.4 }); }, 0.7],
    ['第三朧ビル', (w, h) => { fill('#8f8b84', 0, 0, w, h); text('第三朧ビル', 120, 38, 272, 54, 'kakub', '#1f1e1c'); }, 0],
    ['霧島ビルヂング', (w, h) => { fill('#3a3936', 0, 0, w, h); text('霧島ビルヂング', 90, 40, 332, 50, 'mincho', '#d8cfb8'); }, 0],
  ];
  H.forEach(([name, body, lit], i) => cell('H', i, (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, { name, bg: '#fff', lit }, body));

  // ---- projecting signs, 128 × 384, read downwards
  const V = [
    ['居酒屋', '月あかり', '#a3130f', '#ffffff', '#ffdf9a', 'reggae'], ['焼肉', '峠', '#120d0b', '#ff4a24', '#ffe9c9', 'brush'], ['カラオケ', 'うたげ', '#d61a6a', '#ffffff', '#ffe94a', 'dela'], ['麻雀', '東風', '#0f6a3c', '#ffffff', '#ffe28a', 'kaku'],
    ['サウナ', '湯けむり', '#0f3f8a', '#ffffff', '#ffb52e', 'dela'], ['ホテル', '夕凪', '#191f33', '#f1ddab', '#d9b978', 'mincho'], ['質', 'まるみ', '#ffffff', '#c2131b', '#1a1a1a', 'kaku'], ['整体', 'ほぐし庵', '#f4f7ea', '#2f7a3b', '#5a4a30', 'round'],
    ['歯科', '4階', '#ffffff', '#1560b0', '#1560b0', 'kaku'], ['喫茶', '霧降', '#3b2519', '#f7ead0', '#d9c39a', 'decol'], ['スナック', '朧', '#3a0d52', '#ffd6f4', '#ff8fd8', 'rock'], ['らーめん', '雷鳥', '#f2bf12', '#b3160f', '#1c1410', 'potta'],
    ['寿司', 'みさき', '#f3ead4', '#1c1a18', '#a3130f', 'brush'], ['まんが喫茶', '夜長', '#ffe21f', '#143a9c', '#c4141c', 'kaku'], ['バー', '流星', '#0a0d18', '#7fd8ff', '#ffffff', 'mincho'], ['駐車場', 'この先', '#0d4aa5', '#ffffff', '#ffe400', 'kaku'],
  ];
  V.forEach(([a, b, bg, fg, sub, font], i) => cell('V', i, i * 128, 1024, 128, 384, { name: `${a} ${b}`, bg, lit: 1 }, (w, h) => {
    const long = [...a].length, cut = long <= 1 ? 0.5 : long === 2 ? 0.6 : 0.7;
    text(a, 14, 14, w - 28, h * cut - 20, font, fg, { upright: true });
    fill(sub, 18, h * cut + 2, w - 36, 3);
    text(b, 26, h * cut + 14, w - 52, h * (1 - cut) - 28, font === 'dela' ? 'kaku' : font, sub, { upright: true });
  }));

  // ---- boards on roofs and walls, 512 × 256
  const night = (w, h, a, b) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, a), q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const W = [
    ['朧峠', (w, h) => { night(w, h, '#0a1230', '#26407a'); g.fillStyle = '#f6eccb', g.beginPath(), g.arc(404, 78, 44, 0, 7), g.fill(); for (const [c, y0, k] of [['#142347', 150, 1], ['#0b1530', 186, 2], ['#050a18', 222, 3]]) { g.fillStyle = c, g.beginPath(), g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 - 34 * Math.sin(x / 90 + k * 1.7) - 14 * Math.sin(x / 37 + k)); g.lineTo(w, h), g.fill(); } text('朧峠', 28, 34, 210, 110, 'brush', '#ffffff', { stretch: 1.3 }); text('夜を、下れ。', 34, 160, 210, 40, 'mincho', '#ffe6b0'); }, 1.1],
    ['地ビール のろし', (w, h) => { night(w, h, '#f0a91e', '#b8580a'); g.fillStyle = '#fff3d2', g.beginPath(), g.arc(410, 60, 62, 0, 7), g.arc(462, 84, 46, 0, 7), g.arc(360, 84, 44, 0, 7), g.fill(); fill('#e99512', 330, 92, 160, 164); fill('rgba(255,240,190,0.5)', 346, 104, 14, 140); text('のろし', 24, 40, 280, 116, 'potta', '#ffffff', { line: '#5a2404', thick: 12 }); text('山の地ビール', 40, 180, 240, 42, 'kaku', '#3c1802'); }, 1.1],
    ['霧降温泉', (w, h) => { night(w, h, '#dff0ea', '#7fb7b2'); g.strokeStyle = '#c23a2a', g.lineWidth = 11, g.lineCap = 'round'; for (const x of [386, 420, 454]) { g.beginPath(), g.moveTo(x, 132), g.bezierCurveTo(x - 24, 104, x + 24, 78, x, 44), g.stroke(); } g.beginPath(), g.ellipse(420, 158, 70, 40, 0, -0.35, Math.PI + 0.35), g.stroke(); text('霧降温泉', 24, 40, 300, 92, 'antique', '#12403c'); text('湖のほとりの一軒宿', 32, 164, 280, 36, 'mincho', '#24504c'); }, 1],
    ['求人 配送', (w, h) => { fill('#ffffff', 0, 0, w, h); fill('#e8371c', 0, 0, w, 66); text('配送ドライバー大募集', 24, 12, 464, 42, 'kaku', '#ffffff'); text('未経験歓迎', 28, 88, 250, 58, 'dela', '#17479e'); text('夜勤あり・寮完備', 30, 168, 300, 50, 'kaku', '#222222'); fill('#ffd21c', 356, 92, 130, 128); text('日払い', 368, 118, 106, 74, 'kaku', '#c4141c', { stretch: 1.6 }); }, 1],
  ];
  W.forEach(([name, body, lit], i) => cell('W', i, i * 512, 1408, 512, 256, { name, bg: '#fff', lit }, body));

  // ---- square plates: tenants of a building, small signs, papers on a pane; 128 × 128
  const Q = [
    ['3階 麻雀', '#0f6a3c', '#ffffff', 'kaku'], ['内科', '#ffffff', '#1560b0', 'kaku'], ['眼科', '#ffffff', '#0f7a6a', 'kaku'], ['英会話', '#ffd21c', '#17479e', 'round'], ['学習塾', '#17479e', '#ffffff', 'kaku'], ['税理士', '#f2efe6', '#23211f', 'mincho'], ['不動産', '#0f7a45', '#ffffff', 'kaku'], ['占い', '#3a0d52', '#ffd6f4', 'antique'],
    ['ネイル', '#f7dbe4', '#8c2f58', 'decol'], ['もみほぐし', '#f2f6e2', '#3f7a43', 'round'], ['囲碁将棋', '#d8c79c', '#2a1a0d', 'brush'], ['ダーツ', '#111318', '#ff4a4a', 'rock'], ['餃子', '#c4141c', '#ffe94a', 'potta'], ['串かつ', '#f2bf12', '#1c1410', 'reggae'], ['丼', '#120d0b', '#ffb52e', 'brush'], ['蕎麦', '#23364f', '#ffffff', 'brush'],
    ['うどん', '#f3ead4', '#1c1a18', 'brush'], ['天ぷら', '#7a1a12', '#ffe9c9', 'antique'], ['とんかつ', '#ffffff', '#c4141c', 'yusei'], ['弁当', '#e8641b', '#ffffff', 'potta'], ['写真', '#1a1a1a', '#ffffff', 'mincho'], ['金券', '#ffe400', '#c4141c', 'dela'], ['合鍵 靴修理', '#17479e', '#ffe400', 'kaku'], ['クリーニング', '#bfe3f5', '#0d4aa5', 'round'],
    ['コインランドリー', '#ffffff', '#1f8ac0', 'round'], ['空室あり', '#ffffff', '#c4141c', 'kaku'], ['営業中', '#a3130f', '#ffffff', 'brush'], ['二十四時間', '#141414', '#ffd21c', 'kaku'], ['P', '#0d4aa5', '#ffffff', 'kaku'], ['酒', '#1f2f5c', '#f4f0e4', 'brush'],
  ];
  const at = (k) => [(k % 16) * 128, 1664 + Math.floor(k / 16) * 128];
  Q.forEach(([t, bg, fg, font], i) => cell('Q', i, ...at(i), 128, 128, { name: t, bg, lit: 1 }, (w, h) => {
    const parts = t.split(' ').flatMap((s) => { const n = [...s].length; return n <= 3 ? [s] : [[...s].slice(0, Math.ceil(n / 2)).join(''), [...s].slice(Math.ceil(n / 2)).join('')]; }), m = 14, e = (h - 2 * m) / parts.length;
    parts.forEach((s, k) => text(s, m, m + k * e + 4, w - 2 * m, e - 8, font, fg, { stretch: 1.5 }));
  }));
  // (papers: a menu's strips, a notice for rent; no light of their own)
  cell('Q', 30, ...at(30), 128, 128, { name: 'お品書き', bg: '#d9cba4', lit: 0, box: false }, (w, h) => { ['冷やっこ', '枝豆', '刺身', '煮込み', 'おでん', '焼魚'].forEach((t, k) => { fill('#f7f0dc', 6 + k * 20, 6, 17, h - 14); text(t, 7 + k * 20, 10, 15, 84, 'brush', '#1c1410', { upright: true }); }); });
  cell('Q', 31, ...at(31), 128, 128, { name: 'テナント募集', bg: '#ffffff', lit: 0, box: false }, (w) => { fill('#c4141c', 0, 0, w, 40); text('募集', 30, 6, 68, 28, 'kaku', '#ffffff'); text('テナント', 12, 50, 104, 30, 'kaku', '#1a1a1a'); text('朧不動産', 18, 92, 92, 22, 'kaku', '#17479e'); });

  // ---- traffic signs, 128 × 128 (the shapes are cut by the model's outline; here only what is on them)
  const R = (i, name, body) => cell('R', i, i * 128, 1920, 128, 128, { name, bg: '#fff', lit: 0, box: false }, body);
  const red = '#c9151b', blue = '#0a4ea2', disc = (r, c) => { g.fillStyle = c, g.beginPath(), g.arc(64, 64, r, 0, 7), g.fill(); };
  const ring = () => (disc(66, '#ffffff'), disc(61, red), disc(47, '#ffffff'));
  R(0, '止まれ', (w, h) => { fill(red, 0, 0, w, h); g.strokeStyle = '#ffffff', g.lineWidth = 4, g.lineJoin = 'round', g.beginPath(), g.moveTo(12, 13), g.lineTo(116, 13), g.lineTo(64, 104), g.closePath(), g.stroke(); text('止まれ', 32, 26, 64, 22, 'kaku', '#ffffff'); text('STOP', 44, 52, 40, 12, 'kakub', '#ffffff'); });
  [20, 30, 40, 50, 60].forEach((v, k) => R(1 + k, `最高速度 ${v}`, () => { ring(); text(String(v), 27, 37, 74, 54, 'kaku', blue, { stretch: 1.4 }); }));
  R(6, '駐車禁止', () => { disc(66, '#ffffff'), disc(62, red), disc(49, blue); g.save(), g.translate(64, 64), g.rotate(Math.PI / 4), fill(red, -54, -6.5, 108, 13), g.restore(); });
  R(7, '車両進入禁止', () => { disc(66, '#ffffff'), disc(62, red), fill('#ffffff', 20, 53, 88, 22); });
  R(8, '一方通行', (w, h) => { fill('#ffffff', 0, 0, w, h), fill(blue, 3, 3, w - 6, h - 6); g.fillStyle = '#ffffff', g.beginPath(); for (const [x, y] of [[10, 64], [50, 22], [50, 46], [118, 46], [118, 82], [50, 82], [50, 106]]) g.lineTo(x, y); g.fill(); });
  const walker = (x, y, s, c, child) => { g.save(), g.translate(x, y), g.scale(s, s), (g.strokeStyle = g.fillStyle = c), (g.lineWidth = 8), (g.lineCap = g.lineJoin = 'round'); g.beginPath(), g.arc(0, -36, 7.5, 0, 7), g.fill(); g.beginPath(), g.moveTo(0, -24), g.lineTo(-2, 0), g.lineTo(-14, 26), g.moveTo(-2, 0), g.lineTo(8, 12), g.lineTo(12, 28), g.moveTo(0, -20), g.lineTo(-14, -6), g.moveTo(0, -20), g.lineTo(13, -8), g.stroke(); if (child) fill(c, -11, -22, 10, 14); g.restore(); };
  R(9, '横断歩道', (w, h) => { fill('#ffffff', 0, 0, w, h), fill(blue, 3, 3, w - 6, h - 6); g.fillStyle = '#ffffff', g.beginPath(), g.moveTo(64, 14), g.lineTo(112, 104), g.lineTo(16, 104), g.fill(); walker(66, 66, 0.86, '#101010'); for (let k = 0; k < 4; k++) fill('#101010', 30 + k * 18, 94, 11, 6); });
  R(10, '車両通行止め', () => { ring(); g.save(), g.translate(64, 64), g.rotate(Math.PI / 4), fill(red, -52, -6.5, 104, 13), g.restore(); });
  R(11, '自転車', () => { disc(66, '#ffffff'), disc(61, blue); g.strokeStyle = '#ffffff', g.lineWidth = 5, g.lineJoin = 'round'; for (const x of [40, 88]) g.beginPath(), g.arc(x, 76, 17, 0, 7), g.stroke(); g.beginPath(), g.moveTo(40, 76), g.lineTo(54, 50), g.lineTo(80, 50), g.lineTo(62, 76), g.lineTo(40, 76), g.moveTo(54, 50), g.lineTo(62, 76), g.moveTo(80, 50), g.lineTo(88, 76), g.moveTo(80, 50), g.lineTo(77, 40), g.lineTo(86, 38), g.moveTo(48, 44), g.lineTo(60, 44), g.stroke(); });
  const bent = (m) => { ring(); g.save(); if (m) g.translate(128, 0), g.scale(-1, 1); g.strokeStyle = g.fillStyle = blue, g.lineWidth = 13, g.beginPath(), g.moveTo(52, 98), g.lineTo(52, 66), g.quadraticCurveTo(52, 54, 64, 54), g.lineTo(74, 54), g.stroke(), g.beginPath(), g.moveTo(72, 34), g.lineTo(98, 54), g.lineTo(72, 74), g.fill(); g.restore(); g.save(), g.translate(64, 64), g.rotate(m ? -Math.PI / 4 : Math.PI / 4), fill(red, -52, -5, 104, 10), g.restore(); };
  R(12, '右折禁止', () => bent(false));
  R(13, '左折禁止', () => bent(true));
  R(14, '直進', () => { disc(66, '#ffffff'), disc(61, blue); g.fillStyle = '#ffffff', g.beginPath(); for (const [x, y] of [[64, 14], [92, 52], [74, 52], [74, 110], [54, 110], [54, 52], [36, 52]]) g.lineTo(x, y); g.fill(); });
  R(15, '学校あり', (w, h) => { fill('#0d0d0d', 0, 0, w, h), fill('#f4c20d', 4, 4, w - 8, h - 8); walker(48, 72, 1, '#0d0d0d', true), walker(84, 76, 0.86, '#0d0d0d', true); });

  const small = document.createElement('canvas');
  small.width = small.height = 1024;
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high', s.drawImage(canvas, 0, 0, 1024, 1024);
  return { cells: out, big: canvas.toDataURL('image/webp', 0.9), small: small.toDataURL('image/webp', 0.88) };
}

(async () => {
  const css = Object.entries(FAMILIES).flatMap(([f, weights]) => {
    const dir = fs.readdirSync(FONTS).find((d) => d.startsWith(`fontsource-${f}-`)) ?? f, root = path.resolve(FONTS, dir, fs.existsSync(path.join(FONTS, dir, 'package')) ? 'package' : '.');
    return weights.map((w) => `<link rel="stylesheet" href="file://${root}/${w}.css">`);
  });
  const page0 = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'signs-')), 'signs.html');
  fs.writeFileSync(page0, `<!doctype html><meta charset="utf-8">${css.join('')}<body></body>`);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => (console.error(e.stack), (process.exitCode = 1)));
  await page.goto(`file://${page0}`);
  // every glyph that is drawn has to be there before (the fonts come in pieces by range of characters)
  const all = [...new Set(draw.toString().match(/[^\x00-\x7f]/g))].join('') + 'P0123456789STOP';
  await page.evaluate(async ([chars]) => {
    for (const f of ['900 40px "Zen Kaku Gothic New"', '700 40px "Zen Kaku Gothic New"', '800 40px "Shippori Mincho"', '400 40px "Dela Gothic One"', '400 40px "Reggae One"', '400 40px "Potta One"', '400 40px "Yusei Magic"', '700 40px "Kaisei Decol"', '400 40px "Yuji Syuku"', '400 40px "Mochiy Pop One"', '400 40px "Zen Antique"', '800 40px "M PLUS Rounded 1c"', '400 40px "RocknRoll One"'])
      if (!(await document.fonts.load(f, chars)).length) throw new Error(`no font for ${f}`);
  }, [all]);
  const { cells, big, small } = await page.evaluate(draw);
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
  save('signs.webp', big), save('signs-1k.webp', small);
  fs.writeFileSync(path.join(__dirname, '../../src/game/city/signs.json'), `[\n${cells.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n]\n`);
  console.log(`${cells.length} signs, ${(fs.statSync(path.join(OUT, 'signs.webp')).size / 1e3).toFixed(0)} kB / ${(fs.statSync(path.join(OUT, 'signs-1k.webp')).size / 1e3).toFixed(0)} kB`);
})();
