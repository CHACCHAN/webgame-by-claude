// The eighth sheet: what the avenues are lit by. Boards on roofs (L, twice as wide as high), boards as tall as two storeys (G, twice as high as
// wide), bands along a whole front (M, four to one) and the square ones that stand on a roof as a cube (O). Read across a street of forty metres: one word, one
// picture, one ground. Every firm, drink and shop is invented.
// DISHES: as in print.js; OWN: the game's own course pictures (`public/img/courses`).
/* global window */
window.SHEETS.big = () => {
  const K = window.KIT(), { g, rnd, text, fill, disc, poly, box, round, down, seal, cell } = K, D = window.DISHES ?? {}, OWN = window.OWN ?? {};
  const W0 = '#fbfaf5', RED = '#d3000e', YEL = '#ffd000', GRN = '#00803a', BLU = '#0a4aa6', NAVY = '#0d1b3e', INK = '#141210', CREAM = '#f6eeda', GOLD = '#d9b45a';
  /** a dish `s` px wide, its middle at x, y */
  const dish = (n, x, y, s) => D[n] && g.drawImage(D[n], x - s / 2, y - s / 2, s, s);
  /** one of the game's own views, filling w × h; `at` 0 … 1 where in it one looks */
  const view = (n, w, h, ax = 0.5, ay = 0.5, zoom = 1) => {
    const p = OWN[n];
    if (!p) return;
    const k = Math.max(w / p.width, h / p.height) * zoom, pw = w / k, ph = h / k;
    g.drawImage(p, (p.width - pw) * ax, (p.height - ph) * ay, pw, ph, 0, 0, w, h);
  };
  const rays = (w, h, x, y, a, b, n = 28) => { fill(a, 0, 0, w, h); for (let k = 0; k < n; k += 2) { const p = (k / n) * 6.283, q = ((k + 1) / n) * 6.283, r = w + h; poly([[x, y], [x + r * Math.cos(p), y + r * Math.sin(p)], [x + r * Math.cos(q), y + r * Math.sin(q)]], b); } };
  const across = (w, h, ...stops) => { const q = g.createLinearGradient(0, 0, w, h * 0.4); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); g.fillStyle = q, g.fillRect(0, 0, w, h); };
  const sparks = (w, h, n, c) => { for (let k = 0; k < n; k++) disc(rnd() * w, rnd() * h, 0.8 + rnd() * 2.4, c); };
  const rocket = (x, y, s, a, b) => {
    g.save(), g.translate(x, y), g.rotate(0.5), g.scale(s / 100, s / 100);
    g.fillStyle = a, g.beginPath(), g.moveTo(0, -50), g.quadraticCurveTo(26, -18, 17, 28), g.lineTo(-17, 28), g.quadraticCurveTo(-26, -18, 0, -50), g.fill();
    poly([[-17, 6], [-36, 34], [-15, 28]], a), poly([[17, 6], [36, 34], [15, 28]], a), disc(0, -10, 8.5, b), poly([[-9, 33], [9, 33], [0, 54]], '#ffb400'), g.restore();
  };
  const steam = (x, y, s, c) => { g.strokeStyle = c, g.lineWidth = s * 0.13, g.lineCap = 'round'; for (const k of [-1, 0, 1]) g.beginPath(), g.moveTo(x + k * s * 0.3, y), g.bezierCurveTo(x + k * s * 0.3 - s * 0.24, y - s * 0.3, x + k * s * 0.3 + s * 0.24, y - s * 0.52, x + k * s * 0.3, y - s * 0.84), g.stroke(); g.beginPath(), g.ellipse(x, y + s * 0.2, s * 0.56, s * 0.24, 0, 0.35, 2.8), g.stroke(), (g.lineCap = 'butt'); };
  const gull = (x, y, s, c) => { g.fillStyle = c, g.beginPath(), g.moveTo(x - s, y - s * 0.2), g.quadraticCurveTo(x - s * 0.45, y - s * 0.62, x, y), g.quadraticCurveTo(x + s * 0.45, y - s * 0.62, x + s, y - s * 0.2), g.quadraticCurveTo(x + s * 0.42, y - s * 0.3, x, y + s * 0.26), g.quadraticCurveTo(x - s * 0.42, y - s * 0.3, x - s, y - s * 0.2), g.fill(); };

  // ---- L: boards on roofs, 512 × 256
  const L = [
    ['GAME ギンガ', (w, h) => { fill(RED, 0, 0, w, h), round(26, 34, 150, 188, 14, '#fff'), rocket(100, 126, 122, RED, '#fff'), text('GAME', 200, 30, 288, 108, 'latin', '#fff', { stretch: 1.6 }), text('ギンガ', 200, 150, 288, 78, 'goth', '#fff', { stretch: 1.7 }); }, 1],
    ['質 大峰屋', (w, h) => { fill(YEL, 0, 0, w, h), disc(120, 128, 104, RED), text('質', 58, 62, 124, 130, 'goth', '#fff'), text('大峰屋', 240, 26, 254, 118, 'goth', INK, { stretch: 1.5 }), fill(INK, 240, 162, 254, 68), text('時計 金 バッグ 買取', 250, 176, 234, 42, 'goth', YEL, { stretch: 2 }); }, 1],
    ['カラオケ 七色', (w, h) => { across(w, h, '#1b1c9e', '#6a1fb0', '#d2246e'), sparks(w, h, 46, 'rgba(255,255,255,0.7)'), text('カラオケ', 22, 18, 468, 112, 'goth', '#fff', { stretch: 1.6 }), text('七色', 26, 138, 236, 104, 'dela', YEL, { stretch: 1.5, line: '#2a0a50', thick: 5 }), round(286, 152, 202, 76, 38, '#fff'), text('朝まで営業', 306, 170, 162, 42, 'goth', '#6a1fb0', { stretch: 1.8 }); }, 1],
    ['ビール 琥珀', (w, h) => { across(w, h, '#7a3200', '#d88a10', '#ffd666'), sparks(w, h, 60, 'rgba(255,240,190,0.5)'), dish('beer', 392, 130, 330), text('琥珀', 24, 30, 236, 136, 'serif', '#fffaf0', { stretch: 1.4, line: '#6a2c00', thick: 3 }), text('泡まで、うまい。', 28, 186, 238, 42, 'serifm', '#fff6df', { stretch: 1.8 }); }, 1],
    ['レンタカー 朝風', (w, h) => { fill('#009a5b', 0, 0, w, h), fill('#fff', 0, 156, w, 100), text('レンタカー', 24, 26, 464, 110, 'goth', '#fff', { stretch: 1.7 }), text('朝風', 30, 170, 168, 72, 'goth', '#009a5b', { stretch: 1.5 }), text('新宿駅前 24h', 220, 180, 268, 52, 'ud', '#222', { stretch: 1.7 }); }, 1],
    ['サウナ 湯の峰', (w, h) => { fill('#141b3c', 0, 0, w, h), disc(112, 128, 92, '#f06a1c'), steam(112, 146, 88, '#fff'), text('サウナ', 226, 24, 266, 100, 'goth', '#fff', { stretch: 1.6 }), text('カプセル 湯の峰', 226, 142, 266, 50, 'goth', '#ffb27a', { stretch: 2 }), text('男女 24時間 仮眠室', 228, 204, 262, 32, 'ud', '#c8d0ee', { stretch: 1.8 }); }, 1],
    ['霧降湖', (w, h) => { view('kirifuri', w, h, 0.65, 0.35, 1.05), g.fillStyle = 'rgba(4,10,26,0.25)', g.fillRect(0, 0, w, h), text('月を見に、湖へ。', 26, 28, 330, 54, 'serifm', '#fff', { stretch: 1.5, align: 'left' }), text('霧降湖温泉', 300, 196, 190, 38, 'serif', '#fff', { stretch: 1.6 }); }, 1.3, 'panel'],
    ['月白堂', (w, h) => { fill('#0b0b0c', 0, 0, w, h), box(14, 14, w - 28, h - 28, GOLD, 2.5), text('月白堂', 90, 50, 332, 104, 'serif', '#f1dba2', { stretch: 1.4 }), fill(GOLD, 150, 172, 212, 2), text('時計・宝石', 156, 188, 200, 34, 'serifm', GOLD, { stretch: 1.6 }); }, 0.9, 'letters'],
    ['英会話 はなそう', (w, h) => { fill('#e9f4fb', 0, 0, w, h), fill('#1479c9', 0, 0, w, 24), round(30, 48, 156, 122, 26, '#ff7a1a'), poly([[70, 164], [112, 164], [66, 206]], '#ff7a1a'), text('Hi!', 58, 74, 100, 70, 'latin', '#fff', { stretch: 1.3 }), text('英会話', 210, 46, 280, 96, 'goth', '#1479c9', { stretch: 1.4 }), text('はなそう 3F', 210, 166, 280, 58, 'maru', '#1c3a58', { stretch: 1.7 }); }, 0.95],
    ['ドラッグ げんき堂', (w, h) => { fill(YEL, 0, 0, w, h), fill(GRN, 0, 0, w, 88), text('くすり・化粧品', 30, 16, 452, 58, 'goth', '#fff', { stretch: 2 }), text('げんき堂', 24, 104, 464, 128, 'goth', RED, { stretch: 1.6, line: '#fff', thick: 9 }); }, 1],
    ['引越 かもめ', (w, h) => { fill('#fff', 0, 0, w, h), fill('#0b62b8', 0, 0, 190, h), gull(95, 142, 78, '#fff'), text('引越は', 214, 26, 170, 62, 'goth', '#222', { stretch: 1.5, align: 'left' }), text('かもめ', 212, 98, 280, 128, 'goth', '#0b62b8', { stretch: 1.5 }); }, 0.95],
    ['大衆酒場 のんき', (w, h) => { rays(w, h, 400, 150, '#b80c10', '#d92018'), dish('yakitori', 404, 168, 236), dish('beer', 330, 96, 0.1), text('大衆酒場', 20, 22, 290, 74, 'goth', '#fff', { stretch: 1.7 }), text('のんき', 18, 104, 292, 126, 'potta', YEL, { stretch: 1.4, line: '#5a0608', thick: 6 }); }, 1],
    ['カメラ ひかり堂', (w, h) => { fill(YEL, 0, 0, w, h), text('ひかり堂', 22, 18, 468, 128, 'goth', RED, { stretch: 1.6 }), fill(INK, 0, 164, w, 92), text('カメラ・時計・パソコン', 24, 184, 464, 54, 'goth', '#fff', { stretch: 2.2 }); }, 1],
    ['貸看板', (w, h) => { fill('#e9e6dc', 0, 0, w, h); for (let k = 0; k < 9; k++) fill(`rgba(120,110,90,${0.03 + rnd() * 0.05})`, rnd() * w, 0, 8 + rnd() * 40, h); text('広告募集中', 60, 76, 392, 86, 'gothm', '#7a7468', { stretch: 1.5 }), text('この看板、空いています', 110, 186, 292, 30, 'udr', '#8d877a', { stretch: 1.8 }); }, 0, 'panel'],
    ['天狼スカイライン', (w, h) => { view('tenrou', w, h, 0.4, 0.6, 1.1), text('星にいちばん近い道', 24, 26, 350, 46, 'serifm', '#fff', { stretch: 1.7, align: 'left' }), text('天狼スカイライン', 270, 200, 222, 34, 'goth', '#ffd9a0', { stretch: 1.9 }); }, 1.3, 'panel'],
    ['らーめん 雷鳥', (w, h) => { fill('#c60d12', 0, 0, w, h), dish('ramen', 392, 132, 300), text('雷鳥', 22, 78, 246, 156, 'reggae', '#fff', { stretch: 1.4, line: '#4a0406', thick: 6 }), text('らーめん', 26, 18, 216, 50, 'goth', YEL, { stretch: 1.8 }); }, 1],
  ];
  // ---- G: as tall as two storeys, 256 × 512
  const G = [
    ['カラオケ 縦', (w, h) => { fill(RED, 0, 0, w, h), fill(YEL, 0, 402, w, 110), text('カラオケ', 46, 14, 164, 380, 'goth', '#fff', { upright: true }), text('2F〜8F', 24, 424, 208, 66, 'goth', RED, { stretch: 1.8 }); }, 1],
    ['まんが喫茶 夜長', (w, h) => { down(w, h, '#140a3c', '#3c1a86'), sparks(w, 280, 40, 'rgba(255,255,255,0.6)'), disc(188, 74, 44, '#ffe9a0'), disc(168, 62, 42, '#1c0f4a'), text('夜長', 30, 124, 130, 230, 'serif', '#fff', { upright: true, stretch: 1.3 }), text('まんが', 172, 136, 60, 200, 'goth', '#ffd84a', { upright: true }), round(18, 386, 220, 104, 10, '#ffd84a'), text('個室 シャワー', 30, 398, 196, 38, 'goth', '#1c0f4a', { stretch: 2 }), text('24時間', 46, 440, 164, 42, 'goth', '#1c0f4a', { stretch: 1.6 }); }, 1],
    ['琥珀 縦', (w, h) => { down(w, h, '#ffe08a', '#d07a08', '#6a2600'), sparks(w, h, 70, 'rgba(255,245,210,0.55)'), dish('beer', 128, 366, 330), text('琥珀', 60, 24, 136, 210, 'serif', '#5a1e00', { upright: true, stretch: 1.4 }); }, 1],
    ['質 買取', (w, h) => { fill('#fff', 0, 0, w, h), fill(RED, 0, 0, w, 300), text('質', 34, 46, 188, 206, 'goth', '#fff'), text('高価買取', 18, 322, 220, 74, 'goth', RED, { stretch: 1.9 }), fill(INK, 0, 418, w, 94), text('大峰屋 5F', 24, 440, 208, 52, 'goth', '#fff', { stretch: 1.8 }); }, 1],
    ['ダーツ', (w, h) => { fill('#07070a', 0, 0, w, h); for (const [r, c] of [[88, '#ff3a5e'], [60, '#36d6ff'], [30, '#ff3a5e']]) (g.strokeStyle = c), (g.lineWidth = 6), g.beginPath(), g.arc(128, 116, r, 0, 7), g.stroke(); disc(128, 116, 9, '#36d6ff'), text('DARTS', 26, 236, 204, 78, 'latin', '#fff', { line: '#36d6ff', thick: 2 }), text('ビリヤード', 34, 338, 188, 46, 'goth', '#ff7a94', { stretch: 1.9 }), text('PM5–AM5', 44, 416, 168, 44, 'latinl', '#9adfff', { stretch: 1.4 }); }, 1.1, 'neon'],
    ['餃子', (w, h) => { fill('#fbd018', 0, 0, w, h), text('餃子', 40, 18, 176, 262, 'dela', '#b80a0a', { upright: true, stretch: 1.4 }), dish('gyoza', 128, 372, 268), fill('#b80a0a', 0, 462, w, 50), text('一皿 290円', 28, 468, 200, 38, 'goth', '#fff', { stretch: 1.8 }); }, 1],
    ['個室 灯', (w, h) => { fill('#120c08', 0, 0, w, h); for (let k = 0; k < 40; k++) fill(`rgba(120,72,36,${0.04 + rnd() * 0.1})`, rnd() * w, 0, 1 + rnd() * 3, h); text('灯', 48, 50, 160, 170, 'boku', '#ffe2b0', { stretch: 1.3 }), dish('sashimi', 128, 318, 250), text('全席個室 海鮮と地酒', 24, 424, 208, 36, 'serifm', '#e8cfa2', { stretch: 2.2 }), seal(204, 26, 34, 'あかり'); }, 1],
    ['エステ 白露', (w, h) => { down(w, h, '#fff6f7', '#f7cdd6'); for (let k = 0; k < 5; k++) g.save(), g.translate(128, 120), g.rotate((k / 5) * 6.283), g.fillStyle = '#e58aa2', g.beginPath(), g.ellipse(0, -46, 26, 42, 0, 0, 7), g.fill(), g.restore(); disc(128, 120, 16, '#fff0c0'), text('白露', 58, 220, 140, 70, 'serifm', '#a03a58', { stretch: 1.5 }), text('エステ', 40, 316, 176, 62, 'maru', '#a03a58', { stretch: 1.5 }), text('4F 完全予約', 46, 426, 164, 32, 'udr', '#7a4050', { stretch: 1.8 }); }, 0.95],
  ];
  // ---- M: along a whole front, 1024 × 256
  const M = [
    ['GAME ギンガ 帯', (w, h) => { across(w, h, '#12a0e0', '#3a2ad0', '#d61e8c', '#ff7a2a'), sparks(w, h, 90, 'rgba(255,255,255,0.55)'), rocket(92, 126, 150, '#fff', '#d61e8c'), text('GAME', 190, 40, 330, 176, 'latin', '#fff', { stretch: 1.6 }), text('ギンガ', 552, 40, 300, 176, 'goth', '#fff', { stretch: 1.3 }), round(872, 52, 130, 152, 20, '#fff'), text('1F', 892, 66, 90, 56, 'latin', '#3a2ad0', { stretch: 1.3 }), text('〜5F', 886, 134, 102, 56, 'latin', '#d61e8c', { stretch: 1.4 }); }, 1],
    ['大衆酒場 帯', (w, h) => { fill('#a80c0e', 0, 0, w, h), fill('#f8ecd2', 0, 0, w, 18), fill('#f8ecd2', 0, h - 18, w, 18), text('大衆酒場 のんき', 40, 46, 640, 164, 'boku', '#fff6e2', { stretch: 1.9 }), dish('karaage', 790, 132, 210), dish('beer', 936, 128, 240); }, 1],
  ];
  // ---- O: square, 256 × 256: a cube's sides
  const O = [
    ['ギンガ 四角', (w, h) => { fill(RED, 0, 0, w, h), rocket(128, 104, 150, '#fff', RED), text('GAME', 44, 190, 168, 50, 'latin', '#fff', { stretch: 1.5 }); }, 1],
    ['質 四角', (w, h) => { fill(YEL, 0, 0, w, h), text('質', 40, 28, 176, 190, 'goth', RED), box(10, 10, w - 20, h - 20, RED, 10); }, 1],
    ['駐車場', (w, h) => { fill(BLU, 0, 0, w, h), text('P', 66, 22, 124, 146, 'latin', '#fff', { stretch: 1.3 }), text('24h 空車', 28, 188, 200, 48, 'goth', YEL, { stretch: 1.7 }); }, 1],
    ['かもめ 四角', (w, h) => { fill('#0b62b8', 0, 0, w, h), gull(128, 122, 100, '#fff'), text('かもめ引越', 28, 184, 200, 46, 'goth', '#fff', { stretch: 1.8 }); }, 1],
    ['湯 四角', (w, h) => { fill('#e85a12', 0, 0, w, h), steam(128, 140, 104, '#fff'), text('湯の峰', 58, 204, 140, 40, 'goth', '#fff', { stretch: 1.6 }); }, 1],
    ['両替', (w, h) => { fill(NAVY, 0, 0, w, h), text('¥$€', 26, 48, 204, 92, 'latin', YEL, { stretch: 1.4 }), text('EXCHANGE 両替', 24, 176, 208, 44, 'goth', '#fff', { stretch: 2.2 }); }, 1],
    ['CAFE', (w, h) => { fill('#143c2c', 0, 0, w, h), dish('coffee', 128, 104, 210), text('珈琲 木立', 44, 186, 168, 48, 'serif', CREAM, { stretch: 1.6 }); }, 0.95],
    ['夜空', (w, h) => { view('autobahn', w, h, 0.62, 0.3, 1), text('夜を、走ろう。', 26, 24, 204, 38, 'serifm', '#fff', { stretch: 1.8 }), text('朝風モータース', 78, 214, 160, 26, 'goth', '#fff', { stretch: 1.9 }); }, 1.3, 'panel'],
  ];
  const put = (list, region, w, h, n, y0) => list.forEach(([name, body, lit, make], i) => cell(region, i, (i % n) * w, y0 + Math.floor(i / n) * h, w, h, { name, lit, make }, body));
  put(L, 'L', 512, 256, 4, 0), put(G, 'G', 256, 512, 8, 1024), put(M, 'M', 1024, 256, 2, 1536), put(O, 'O', 256, 256, 8, 1792);
  return K.done();
};
