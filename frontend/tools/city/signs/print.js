// What is stuck, hung or pasted on the shop fronts: posters and menus with photographs, the cloths over a door, sample cases,
// bands of film along the glass, stickers on doors, notices; the small plates on the poles. Every name is invented.
// DISHES: the photographs (`tools/blender/city/dishes.py`), put on the page by `../signs.cjs`.
/* global window, document */
window.SHEETS.print = () => {
  const K = window.KIT(), { g, rnd, text, fill, disc, poly, box, round, down, arrow, cell } = K, D = window.DISHES ?? {};
  const RED = '#d3161c', YEL = '#ffd400', INK = '#171717', W0 = '#fbf9f2', GRN = '#0a7a3c', BLU = '#0b4ea6', CREAM = '#f3ead2';
  const boxes = {};
  /** a dish in a box, as large as it goes there (`k`: how far it may reach over it) */
  const dish = (name, x, y, w, h, k = 1) => {
    const i = D[name];
    if (!i) return void (disc(x + w / 2, y + h / 2, Math.min(w, h) * 0.45, '#e9dcc4'), disc(x + w / 2, y + h / 2, Math.min(w, h) * 0.36, '#9a4a18'));
    const b = (boxes[name] ??= (() => {
      const c = document.createElement('canvas');
      c.width = i.width, c.height = i.height;
      const q = c.getContext('2d');
      q.drawImage(i, 0, 0);
      const d = q.getImageData(0, 0, c.width, c.height).data;
      let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
      for (let v = 0; v < c.height; v++) for (let u = 0; u < c.width; u++) if (d[4 * (v * c.width + u) + 3] > 20) (x0 = Math.min(x0, u)), (x1 = Math.max(x1, u)), (y0 = Math.min(y0, v)), (y1 = Math.max(y1, v));
      return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    })());
    const s = Math.min(w / b[2], h / b[3]) * k, dw = b[2] * s, dh = b[3] * s;
    g.save(), (g.shadowColor = 'rgba(0,0,0,.45)'), (g.shadowBlur = 8), (g.shadowOffsetY = 4);
    g.drawImage(i, b[0], b[1], b[2], b[3], x + (w - dw) / 2, y + (h - dh) / 2, dw, dh), g.restore();
  };
  const glowing = (w, h, a, b, x = 0.5, y = 0.5) => { const q = g.createRadialGradient(w * x, h * y, 4, w * x, h * y, Math.max(w, h) * 0.75); q.addColorStop(0, a), q.addColorStop(1, b), (g.fillStyle = q), g.fillRect(0, 0, w, h); };
  /** a price: the figure large, 円 small beside it */
  const price = (n, x, y, w, h, c, line) => { text(n, x, y, w * 0.74, h, 'latin', c, { stretch: 1.3, line, thick: 6, align: 'right' }), text('円', x + w * 0.77, y + h * 0.52, w * 0.2, h * 0.46, 'goth', c, { line, thick: 4, align: 'left' }); };
  const lines = (n, x, y, w, step, c = '#555', tall = 2) => { for (let k = 0; k < n; k++) fill(c, x, y + k * step, w * (0.72 + rnd() * 0.28), tall); };
  /** burst: the star behind a price */
  const burst = (x, y, r, c, n = 18) => poly(Array.from({ length: 2 * n }, (_, k) => { const a = (k / n) * Math.PI, q = k & 1 ? r : r * 0.84; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }), c);

  // ---- Q: posters, B3 upright (256 × 362)
  const one = (name, title, sub, cost, ground, ink, font = 'goth') => (w, h) => {
    Array.isArray(ground) ? glowing(w, h, ground[0], ground[1], 0.5, 0.55) : fill(ground, 0, 0, w, h);
    text(title, 14, 14, w - 28, 70, font, ink, { stretch: 1.45 }), text(sub, 20, 92, w - 40, 22, 'goth', ink, { stretch: 1.4 });
    dish(name, 0, 118, w, 170, 1.08);
    price(cost, 60, 290, 186, 58, '#fff', RED);
  };
  // ---- machines that sell drinks, a whole front (1.0 × 1.83 m) in a poster's cell: the upper 248 px are the lit window, the rest is its painted front
  const DRINKS = ['#c21b1b', '#0f4fa8', '#0b7a3f', '#f0b400', '#3a2114', '#e8e4d8', '#7a1230', '#e06a10', '#1b1b1f', '#5fb3d9', '#8cbf3f', '#efefef'];
  /** a can or a bottle: the round of it by its shading, a band and a blot for its label */
  const drink = (x, y, w, h, kind) => {
    const c = DRINKS[Math.floor(rnd() * DRINKS.length)], l = DRINKS[Math.floor(rnd() * DRINKS.length)], u = x - w / 2;
    if (kind === 'pet') {
      const tea = ['#8a5a1c', '#6f7f1c', '#d8e4e8', '#2a120c', '#e8c25a'][Math.floor(rnd() * 5)];
      fill(tea, u + w * 0.1, y - h * 0.84, w * 0.8, h * 0.82), poly([[u + w * 0.1, y - h * 0.8], [u + w * 0.34, y - h * 0.94], [u + w * 0.66, y - h * 0.94], [u + w * 0.9, y - h * 0.8]], tea), fill(rnd() < 0.7 ? '#f4f4f0' : c, u + w * 0.33, y - h, w * 0.34, h * 0.08);
      fill(c, u + w * 0.08, y - h * 0.72, w * 0.84, h * 0.4), fill(l, u + w * 0.08, y - h * 0.62, w * 0.84, h * 0.09), fill('rgba(255,255,255,.75)', u + w * 0.3, y - h * 0.5, w * 0.4, h * 0.1);
    } else {
      fill('#c9ccce', u + w * 0.06, y - h, w * 0.88, h), fill(c, u, y - h * 0.94, w, h * 0.88), fill(l, u, y - h * (0.3 + rnd() * 0.4), w, h * 0.12), disc(x, y - h * 0.52, w * 0.24, rnd() < 0.5 ? '#f7f3e4' : l);
    }
    const q = g.createLinearGradient(u, 0, u + w, 0);
    q.addColorStop(0, 'rgba(0,0,0,.5)'), q.addColorStop(0.22, 'rgba(255,255,255,.12)'), q.addColorStop(0.36, 'rgba(255,255,255,.42)'), q.addColorStop(0.52, 'rgba(0,0,0,0)'), q.addColorStop(1, 'rgba(0,0,0,.55)'), (g.fillStyle = q), g.fillRect(u, y - h, w, h);
  };
  /** `m`: which of the rendered windows (`tools/blender/city/drinks.py`) is its */
  const machine = (body, ink, name, low, m) => (w, h) => {
    fill(body, 0, 0, w, h);
    // (its door: a seam all round, a lock)
    fill('rgba(0,0,0,.35)', 4, 2, 1, h - 6), fill('rgba(0,0,0,.35)', w - 5, 2, 1, h - 6);
    // the lit part: a band with the name, three shelves behind the pane
    fill('#f4f8fa', 10, 6, w - 20, 24), text(name, 18, 9, w - 90, 18, 'round', ink, { stretch: 1.3 }), text('つめた〜い', w - 70, 11, 54, 14, 'goth', '#1a66c8', { stretch: 1.2 });
    const v = g.createLinearGradient(0, 32, 0, 246);
    v.addColorStop(0, '#f6fbff'), v.addColorStop(0.5, '#e3ebf0'), v.addColorStop(1, '#d5dde2'), (g.fillStyle = v), g.fillRect(10, 32, w - 20, 214);
    for (let r = 0; r < 3; r++) {
      const y = 32 + r * 71, foot = y + 53, hot = r === 2 && low;
      const back = g.createLinearGradient(0, y, 0, foot);
      back.addColorStop(0, '#ffffff'), back.addColorStop(1, '#b9c4cb'), (g.fillStyle = back), g.fillRect(12, y, w - 24, 53);
      const n = r === 0 ? 10 : 11, step = (w - 24) / n, seen = D[`window-${m}-${r}`];
      if (seen) g.drawImage(seen, 12, y, w - 24, 53);
      else for (let i = 0, kind = 'pet'; i < n; i++) { if (rnd() < 0.3) kind = rnd() < 0.5 ? 'pet' : 'can'; drink(12 + step * (i + 0.5), foot, step * 0.84, r === 0 || kind === 'pet' ? 47 : 33, r === 0 ? 'pet' : kind); }
      // the shelf's edge: blue or red, the prices, a button under each
      fill(hot ? '#c22318' : '#1767bf', 12, foot, w - 24, 4), fill('#eceff0', 12, foot + 4, w - 24, 14);
      for (let i = 0; i < n; i++) { const x = 12 + step * (i + 0.5); text(['130', '150', '160', '110', '140'][Math.floor(rnd() * 5)], x - 7, foot + 5, 14, 6, 'latinl', '#222'), round(x - 6, foot + 12, 12, 5, 2, rnd() < 0.12 ? '#c22318' : '#2f6f46'), fill('rgba(255,255,255,.5)', x - 5, foot + 12.6, 10, 1); }
    }
    // the front below: slot, notes, display, what comes back, the flap; what is stuck on it
    fill('rgba(0,0,0,.45)', 6, 247, w - 12, 2);
    round(w - 66, 254, 54, 44, 3, '#2a2c2e'), fill('#0c0d0e', w - 60, 259, 26, 9), fill('#b32018', w - 56, 261.5, 4, 4), fill('#e04a30', w - 49, 261.5, 4, 4), fill('#8d9294', w - 29, 259, 12, 9), fill('#101112', w - 24, 260, 2, 7), fill('#a9aeb0', w - 60, 274, 30, 6), fill('#101112', w - 57, 276, 24, 2), fill('#8d9294', w - 26, 274, 8, 14);
    round(w - 48, 304, 30, 18, 3, '#17181a'), fill('rgba(255,255,255,.18)', w - 46, 306, 26, 3);
    round(20, 306, 150, 38, 4, '#111214'), g.save(), (g.globalAlpha = 0.5), fill('#3a3d40', 24, 310, 142, 12), g.restore(), text('取出口', 74, 326, 40, 10, 'ud', '#c9ccce', { stretch: 1.2 });
    text(name, 18, 262, 120, 26, 'round', ink === '#fff' || body === '#e9e9e4' ? ink : '#fff', { stretch: 1.4 });
    round(140, 256, 26, 16, 1, '#f6f6f2'), lines(4, 142, 259, 21, 3, '#555', 1), round(w - 66, 328, 30, 14, 1, '#fff'), text('20', w - 62, 329, 10, 11, 'latin', RED), fill('#0a7a3c', w - 30, 328, 14, 14);
    // dirt from the pavement
    const f = g.createLinearGradient(0, h - 26, 0, h);
    f.addColorStop(0, 'rgba(40,36,30,0)'), f.addColorStop(1, 'rgba(40,36,30,.5)'), (g.fillStyle = f), g.fillRect(0, h - 26, w, 26);
  };
  const Q = [
    ['味噌らーめん', one('miso', '味噌らーめん', 'コクの一杯 自家製麺', '890', ['#e2571a', '#5a1206'], '#fff', 'boku')],
    ['生ビール', (w, h) => { glowing(w, h, '#ffe27a', '#e08a00', 0.5, 0.6); dish('beer', 24, 92, 208, 262, 1); text('生ビール', 12, 12, 170, 58, 'goth', RED, { line: '#fff', thick: 8, stretch: 1.4 }), burst(196, 122, 52, RED), text('190', 160, 98, 72, 38, 'latin', '#fff'), text('円', 184, 138, 24, 20, 'goth', '#fff'); text('一杯目 何時でも', 12, 78, 128, 20, 'goth', INK); }],
    ['餃子', one('gyoza', '焼餃子', '注文を受けて包みます', '350', '#16120f', '#fff', 'boku')],
    ['唐揚げ', one('karaage', '若鶏の唐揚げ', '揚げたて 五個', '480', ['#fff1c2', '#f0b52a'], '#7a1206')],
    ['自販機 白', machine('#e9e9e4', '#1a4f9c', '峠ビバレッジ', true, 0)],
    ['牛丼', one('gyudon', '牛丼', '並盛 みそ汁付', '430', ['#f59a1f', '#c23a08'], '#fff')],
    ['自販機 赤', machine('#b3241c', '#b3241c', 'のみもの 山彦', true, 1)],
    ['自販機 青', machine('#1f4f9c', '#1f4f9c', '湧水ドリンク', false, 2)],
    ['刺身', one('sashimi', '本日の鮮魚', '三点盛り', '1,280', ['#1f4f8a', '#08183a'], '#fff', 'boku')],
    ['焼鳥', one('yakitori', '炭火焼鳥', '紀州備長炭 五本盛り', '680', '#1a1512', '#ffd28a', 'boku')],
    ['珈琲', (w, h) => { fill('#efe7da', 0, 0, w, h); text('ケーキセット', 24, 24, 208, 34, 'serif', '#4a2f22', { stretch: 1.4 }), text('CAKE & COFFEE', 24, 66, 208, 14, 'latinl', '#8a6a52'); dish('coffee', 4, 96, 248, 176, 1), text('14時〜17時', 24, 292, 100, 18, 'udr', '#4a2f22'), text('780円', 136, 284, 98, 34, 'serifm', '#4a2f22'), lines(2, 24, 326, 208, 10, '#a08a74', 1); }],
    ['お品書き 写真', (w, h) => { fill('#8f120f', 0, 0, w, h); text('お品書き', 50, 8, 156, 34, 'boku', '#fff'); ['ramen', 'miso', 'gyoza', 'karaage', 'curry', 'gyudon', 'tonkatsu', 'beer'].forEach((d, k) => { const x = 10 + (k & 1) * 122, y = 50 + (k >> 1) * 77; round(x, y, 114, 71, 3, '#fff8ea'), dish(d, x + 4, y + 2, 106, 47, 1), text(['醤油らーめん', '味噌らーめん', '焼餃子', '唐揚げ', 'カツカレー', '牛丼', 'とんかつ', '生ビール'][k], x + 4, y + 53, 62, 12, 'goth', INK, { stretch: 1.4, align: 'left' }), text(['780円', '890円', '350円', '480円', '980円', '430円', '1,180円', '190円'][k], x + 70, y + 52, 40, 14, 'goth', RED, { stretch: 1.3 }); }); }],
    ['お品書き', (w, h) => { fill('#f7f1e2', 0, 0, w, h), box(6, 6, w - 12, h - 12, '#7a1a12', 2); text('お献立', 78, 16, 100, 34, 'boku', '#7a1a12'); [['冷奴', '280'], ['枝豆', '300'], ['出汁巻き玉子', '480'], ['ポテトサラダ', '420'], ['焼鳥盛り合わせ', '680'], ['鯖の塩焼き', '620'], ['もつ煮込み', '520'], ['おでん', '150'], ['刺身三点盛り', '1,280'], ['お茶漬け', '380'], ['日本酒 一合', '450'], ['芋焼酎', '420']].forEach(([a, b], k) => { text(a, 20, 62 + k * 24, 136, 17, 'serifm', INK, { align: 'left' }), text(b, 176, 64 + k * 24, 54, 14, 'serifm', INK, { align: 'right' }), fill('#c9b898', 20, 82 + k * 24, 214, 1); }); }],
    ['スタッフ募集', (w, h) => { fill(YEL, 0, 0, w, h), fill(RED, 0, 0, w, 92); text('スタッフ募集', 14, 22, w - 28, 48, 'goth', '#fff', { stretch: 1.4 }), text('時給', 18, 112, 60, 30, 'goth', INK), text('1,250円', 82, 102, 160, 48, 'latin', RED), text('深夜 1,570円', 60, 160, 180, 26, 'goth', INK), round(16, 202, w - 32, 90, 8, '#fff'); lines(5, 28, 216, w - 60, 14, '#444'), text('お気軽に店長まで 0000-26-8800', 16, 312, w - 32, 24, 'goth', INK, { stretch: 1.4 }); }],
    ['ポイント5倍', (w, h) => { glowing(w, h, '#fff', '#ffe600', 0.5, 0.42); burst(128, 150, 118, RED, 22); text('5', 74, 66, 70, 124, 'latin', '#fff'), text('倍', 144, 124, 54, 56, 'goth', '#fff'), text('ポイント', 60, 196, 136, 34, 'goth', '#fff'); text('毎週 月・木', 20, 8, 216, 26, 'goth', RED), fill(RED, 0, 294, w, 68), text('処方せんでも貯まる', 14, 308, w - 28, 38, 'goth', '#fff', { stretch: 1.4 }); }],
    ['大売出し', (w, h) => { fill(RED, 0, 0, w, h); text('大売出し', 26, 20, 80, 316, 'goth', YEL, { upright: true, line: '#fff', thick: 6 }), disc(180, 98, 60, '#fff'), text('最大', 148, 54, 64, 24, 'goth', INK), text('半額', 134, 80, 92, 52, 'goth', RED), text('今月', 136, 180, 100, 40, 'goth', '#fff'), text('末日まで', 130, 228, 112, 34, 'goth', '#fff', { stretch: 1.4 }), lines(3, 134, 288, 100, 16, '#fff', 3); }],
    ['花火', (w, h) => { down(w, h, '#050a24', '#13204e', '#2a2f5a'); for (const [x, y, r, c] of [[88, 104, 74, '255,200,120'], [190, 76, 52, '255,120,150'], [172, 190, 40, '140,220,255']]) for (let k = 0; k < 230; k++) { const a = rnd() * 7, q = r * (0.3 + 0.7 * Math.sqrt(rnd())); fill(`rgba(${c},${0.35 + rnd() * 0.65})`, x + Math.cos(a) * q, y + Math.sin(a) * q + (q * q) / 900, 2, 2); } text('朧湖', 24, 226, 84, 46, 'boku', '#fff'), text('花火大会', 112, 230, 126, 40, 'boku', '#fff', { stretch: 1.4 }), text('八月十日(土) 夜七時半', 24, 286, 208, 20, 'serifm', '#ffe2a8'), lines(2, 24, 322, 208, 12, '#aab4dc', 1); }],
    ['夜想 演奏会', (w, h) => { fill('#0d1016', 0, 0, w, h); disc(176, 126, 66, '#e8d9b0'), disc(200, 112, 62, '#0d1016'); text('夜想', 22, 26, 58, 150, 'serif', '#f4f0e6', { upright: true }), text('ピアノ独奏会', 22, 222, 212, 24, 'serifm', '#f4f0e6'), text('10.12 SAT 19:00', 22, 262, 150, 20, 'latin', '#d8c48a'), lines(4, 22, 298, 200, 11, '#7c8090', 1); }],
    ['秋の朧峠', (w, h) => { down(w, h, '#f3c98a', '#e79a58', '#8a4a3a'); for (let k = 0; k < 5; k++) { const y = 130 + k * 34, c = ['#a7706a', '#8a4f4c', '#6d2f2c', '#8f2a14', '#3a1410'][k]; g.fillStyle = c, g.beginPath(), g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.021 * (k + 1) + k * 2) * (26 - k * 3) + Math.sin(x * 0.09 + k) * 5); g.lineTo(w, h), g.fill(); } text('秋、朧峠。', 20, 24, 216, 50, 'serif', '#fff', { stretch: 1.3 }), text('紅葉めぐり きっぷ', 24, 314, 160, 22, 'udr', '#fff'); }],
    ['展覧会', (w, h) => { fill('#e9e6df', 0, 0, w, h); fill('#d3441c', 26, 32, 120, 120), disc(170, 176, 62, '#1c3f7a'), poly([[40, 236], [120, 150], [150, 236]], '#e8b91c'); text('線と面', 26, 262, 130, 36, 'ud', INK), text('8.3 – 10.14', 26, 308, 120, 18, 'latin', INK), text('朧美術館', 160, 308, 72, 18, 'ud', INK); }],
    ['自販機 黒', machine('#232528', '#7a3a12', '珈琲 夜霧', true, 3)],
    ['化粧品', (w, h) => { glowing(w, h, '#fdeef0', '#e3a3b4', 0.6, 0.4); round(150, 92, 52, 178, 8, '#c86a86'), round(162, 58, 28, 38, 3, '#e8d8b0'), fill('rgba(255,255,255,.45)', 158, 100, 9, 160); text('うるおい', 24, 40, 56, 190, 'serifm', '#7a2a44', { upright: true }), text('朝つづく肌', 22, 296, 150, 28, 'serifm', '#7a2a44'), lines(1, 22, 338, 120, 1, '#a05a70', 1); }],
    ['携帯電話', (w, h) => { down(w, h, '#0f4bd8', '#0a2470'); round(74, 82, 108, 196, 16, '#0b0d12'), round(80, 90, 96, 180, 10, '#7fd0ff'), disc(128, 170, 34, '#ffd27a'); text('乗りかえ', 18, 14, 130, 34, 'goth', '#fff'), text('0円', 156, 8, 84, 46, 'goth', YEL), text('学生は三年間 月990円', 16, 296, w - 32, 36, 'goth', '#fff', { stretch: 1.4 }); }],
    ['自販機 百円', machine('#e2b21a', '#c22318', 'ぜんぶ 100円', false, 4)],
  ];
  Q.forEach(([name, body], i) => cell('Q', i, (i % 8) * 256, Math.floor(i / 8) * 362, 256, 362, { name, lit: 1 }, body));

  // ---- C: the cloths over a door, four strips of one drawing
  const crest = (x, y, r, c, bg) => { disc(x, y, r, c), disc(x, y, r * 0.86, bg), disc(x, y, r * 0.78, c), text('朧', x - r * 0.45, y - r * 0.48, r * 0.9, r * 0.92, 'boku', bg); };
  const C = [
    ['らーめん', '#8f1410', (w, h) => { [...'らーめん'].forEach((c, k) => (c === 'ー' ? (g.save(), text(c, k * 128 + 30, 50, 68, 34, 'boku', '#f4ead8'), g.restore()) : text(c, k * 128 + 26, 28, 76, 82, 'boku', '#f4ead8'))); void w, void h; }],
    ['酒処', '#1b2b52', () => { crest(64, 68, 40, '#ece6d6', '#1b2b52'), text('酒', 154, 26, 76, 84, 'boku', '#ece6d6'), text('処', 282, 26, 76, 84, 'boku', '#ece6d6'), crest(448, 68, 40, '#ece6d6', '#1b2b52'); }],
    ['そば うどん', '#3a2c22', () => { text('そ', 26, 28, 76, 82, 'boku', '#efe6d2'), text('ば', 154, 28, 76, 82, 'boku', '#efe6d2'), text('う', 300, 24, 40, 40, 'boku', '#efe6d2'), text('ど', 300, 70, 40, 40, 'boku', '#efe6d2'), crest(448, 68, 40, '#efe6d2', '#3a2c22'); }],
    ['白', '#e6dfcf', () => { text('旬', 26, 26, 76, 84, 'boku', '#26211b'), text('魚', 154, 26, 76, 84, 'boku', '#26211b'), text('地', 282, 26, 76, 84, 'boku', '#26211b'), text('酒', 410, 26, 76, 84, 'boku', '#26211b'); }],
  ];
  C.forEach(([name, bg, body], i) => cell('C', i, i * 512, 1086, 512, 136, { name, lit: 0, bg }, body));

  // ---- J: a case with the dishes in wax (two), broad menus with photographs (three)
  const shelf = (list, costs) => (w, h) => {
    down(w, h, '#fff7e6', '#e6d3b0');
    list.forEach((d, k) => { const x = 6 + (k % 4) * 94, y = 8 + Math.floor(k / 4) * 124; dish(d, x, y, 90, 70, 1), round(x + 14, y + 71, 62, 19, 2, '#fff'), text(costs[k], x + 20, y + 74, 50, 13, 'goth', INK); });
    fill('#8a6a44', 0, 100, w, 5), fill('rgba(255,255,255,.7)', 0, 0, w, 4), fill('#8a6a44', 0, 224, w, 5);
  };
  const broad = (title, bg, ink, list, names, costs) => (w, h) => {
    fill(bg, 0, 0, w, h), text(title, 10, 8, 150, 42, 'goth', ink, { stretch: 1.4, align: 'left' }), text('お持ち帰りできます', 214, 18, 160, 20, 'goth', ink, { stretch: 1.4 });
    list.forEach((d, k) => { const x = 8 + (k % 4) * 94, y = 58 + Math.floor(k / 4) * 98; round(x, y, 88, 92, 4, '#fff'), dish(d, x + 2, y + 2, 84, 56, 1), text(names[k], x + 4, y + 62, 80, 12, 'goth', INK, { stretch: 1.4 }), text(costs[k], x + 14, y + 76, 60, 14, 'goth', RED); });
  };
  const all = ['ramen', 'curry', 'tonkatsu', 'gyudon', 'soba', 'karaage', 'gyoza', 'sashimi'], names = ['醤油らーめん', 'カツカレー', 'とんかつ', '牛丼', 'もりそば', '唐揚げ', '焼餃子', '刺身盛り'], costs = ['780円', '980円', '1,180円', '430円', '650円', '480円', '350円', '1,280円'];
  const J = [
    ['食品サンプル', shelf(['ramen', 'curry', 'tonkatsu', 'soba', 'gyudon', 'miso', 'gyoza', 'karaage'], ['780', '980', '1,180', '650', '430', '890', '350', '480'])], ['食品サンプル 二', shelf(['coffee', 'curry', 'gyudon', 'coffee', 'tonkatsu', 'karaage', 'soba', 'beer'], ['550', '900', '680', '780', '1,050', '650', '700', '500'])],
    ['写真メニュー 赤', broad('定番メニュー', RED, '#fff', all, names, costs)], ['写真メニュー 黄', broad('ランチ 11時〜', YEL, RED, [...all].reverse(), [...names].reverse(), [...costs].reverse())], ['写真メニュー 黒', broad('夜の一品', '#17120f', '#ffd28a', ['yakitori', 'sashimi', 'karaage', 'gyoza', 'beer', 'soba', 'miso', 'gyudon'], ['焼鳥五本', '刺身盛り', '唐揚げ', '焼餃子', '生ビール', '締めそば', '味噌らーめん', '牛皿'], ['680円', '1,280円', '480円', '350円', '190円', '500円', '890円', '380円'])],
  ];
  J.forEach(([name, body], i) => cell('J', i, i * 384, 1222, 384, 256, { name, lit: 1 }, body));

  // ---- Y: stickers on doors, small notices (128 × 128)
  const note = (a, b, bg = W0, fg = INK) => (w, h) => { fill(bg, 0, 0, w, h); text(a, 10, 14, 108, 40, 'ud', fg, { stretch: 1.45 }), b ? text(b, 12, 64, 104, 20, 'udr', fg, { stretch: 1.5 }) : 0, lines(2, 14, 98, 98, 12, fg, 2); };
  const Y = [
    ['自動ドア', (w, h) => { fill('#fff', 0, 0, w, h), disc(64, 48, 38, BLU), text('自動', 38, 30, 52, 32, 'ud', '#fff'), text('触れてください', 10, 98, 108, 18, 'ud', BLU, { stretch: 1.5 }); }], ['引く', (w, h) => { fill('#1a1a1a', 0, 0, w, h), text('引', 28, 14, 72, 72, 'ud', '#fff'), text('PULL', 34, 96, 60, 20, 'latin', '#fff'); }], ['押す', (w, h) => { fill('#1a1a1a', 0, 0, w, h), text('押', 28, 14, 72, 72, 'ud', '#fff'), text('PUSH', 34, 96, 60, 20, 'latin', '#fff'); }],
    ['営業時間', (w, h) => { fill('#fff', 0, 0, w, h), text('営業時間', 16, 10, 96, 24, 'ud', INK), text('11:00–15:00', 14, 44, 100, 20, 'latin', INK), text('17:00–24:00', 14, 70, 100, 20, 'latin', INK), text('定休 水曜', 24, 100, 80, 16, 'ud', RED); }],
    ['禁煙', (w, h) => { fill('#fff', 0, 0, w, h), disc(64, 54, 44, RED), disc(64, 54, 34, '#fff'), fill(INK, 36, 50, 50, 9), g.save(), g.translate(64, 54), g.rotate(0.78), fill(RED, -40, -5, 80, 10), g.restore(), text('全席禁煙', 22, 104, 84, 18, 'ud', INK); }],
    ['防犯カメラ', (w, h) => { fill(YEL, 0, 0, w, h), round(24, 18, 62, 34, 5, INK), poly([[86, 26], [108, 16], [108, 54], [86, 44]], INK), text('防犯カメラ', 10, 68, 108, 24, 'ud', INK, { stretch: 1.5 }), text('作動中', 32, 98, 64, 20, 'ud', RED); }],
    ['決済', (w, h) => { fill('#fff', 0, 0, w, h); ['#e2222a', '#1660c4', '#1a9a4a', '#f08a00', '#7a2a9a', '#0a9ab0', '#e4007f', '#333', '#c8a01c'].forEach((c, k) => round(8 + (k % 3) * 39, 8 + Math.floor(k / 3) * 39, 34, 34, 6, c)), ['お', 'ポ', 'ペ', 'M', 'カ', 'S', 'Q', 'K', 'J'].forEach((t, k) => text(t, 15 + (k % 3) * 39, 15 + Math.floor(k / 3) * 39, 20, 20, 'goth', '#fff')); }],
    ['Wi-Fi', (w, h) => { fill('#16324f', 0, 0, w, h); for (const r of [44, 31, 18]) (g.strokeStyle = '#fff'), (g.lineWidth = 7), g.beginPath(), g.arc(64, 76, r, -2.35, -0.79), g.stroke(); disc(64, 74, 6, '#fff'), text('FREE Wi-Fi', 16, 98, 96, 18, 'latin', '#fff'); }],
    ['準備中', (w, h) => { fill('#5a3a20', 0, 0, w, h), box(6, 6, 116, 116, '#2a180a', 3), text('準備中', 44, 14, 40, 100, 'boku', '#f6ead2', { upright: true }); }], ['営業中', (w, h) => { fill('#7a1a12', 0, 0, w, h), text('営業中', 40, 12, 48, 104, 'boku', '#fff', { upright: true }); }], ['閉店', note('本日閉店', 'またのお越しを')], ['臨時休業', note('臨時休業', '九月三日まで', '#fff', RED)],
    ['冷やし中華', (w, h) => { fill('#dff0f7', 0, 0, w, h), text('冷やし中華', 20, 10, 40, 108, 'yusei', BLU, { upright: true }), text('はじめました', 72, 14, 30, 104, 'yusei', RED, { upright: true }); }], ['移転', note('移転のお知らせ', '向かいのビル二階', '#fff')], ['チラシお断り', note('チラシ・勧誘', 'お断りします', YEL)], ['犬', (w, h) => { fill('#fff', 0, 0, w, h), text('ペット同伴', 10, 20, 108, 28, 'maru', GRN, { stretch: 1.4 }), text('テラス席へ', 14, 66, 100, 24, 'maru', INK, { stretch: 1.4 }); }],
    ['消火栓', (w, h) => { fill(RED, 0, 0, w, h), text('消火栓', 12, 38, 104, 46, 'goth', '#fff', { stretch: 1.4 }); }], ['駐輪禁止', (w, h) => { fill(W0, 0, 0, w, h), fill(RED, 0, 0, w, 40), text('駐輪禁止', 10, 8, 108, 26, 'goth', '#fff', { stretch: 1.4 }), text('撤去します', 14, 56, 100, 26, 'goth', INK, { stretch: 1.4 }), lines(2, 14, 98, 98, 12); }], ['ゴミ出し', note('ごみは朝8時', '月・木 可燃', '#e9f2e4')], ['火の用心', (w, h) => { fill('#fff', 0, 0, w, h), text('火の用心', 44, 8, 40, 112, 'boku', RED, { upright: true }); }],
    ['一一〇番', (w, h) => { fill('#fff', 0, 0, w, h), fill(BLU, 0, 0, w, 34), text('ひったくり注意', 8, 7, 112, 20, 'goth', '#fff', { stretch: 1.6 }), text('110', 24, 46, 80, 44, 'latin', RED), text('朧警察署', 28, 102, 72, 16, 'ud', INK); }], ['犬のふん', note('フンは', '飼い主が持ち帰る', '#fff6c8', GRN)], ['色あせた貼紙', (w, h) => { down(w, h, '#e9e2cd', '#ddd2b6'), text('空室あり', 12, 12, 104, 34, 'goth', '#8f8a80', { stretch: 1.4 }), fill('#cdb2a2', 10, 52, 108, 22), text('即入居 敷金なし', 16, 56, 96, 14, 'goth', '#efe8d6', { stretch: 1.6 }), lines(3, 14, 82, 96, 8, '#a8a294', 2), text('0000-31-4470', 14, 108, 100, 14, 'latin', '#8a867c'); for (let k = 0; k < 7; k++) { const x = rnd() * w, q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(120,100,70,0)'), q.addColorStop(1, 'rgba(110,90,60,.28)'), (g.fillStyle = q), g.fillRect(x, 0, 2 + rnd() * 7, h); } }], ['矢印', (w, h) => { fill('#fff', 0, 0, w, h), arrow(14, 44, 100, 46, RED), text('入口', 34, 82, 60, 34, 'goth', INK); }],
    ['階段', note('足元注意', '段差があります', YEL)], ['B1', (w, h) => { fill(INK, 0, 0, w, h), text('B1', 24, 18, 80, 60, 'latin', '#fff'), arrow(30, 98, 68, 26, '#fff'); }], ['会計', note('お会計は', '現金のみ')], ['いらっしゃい', (w, h) => { fill('#f3e2b8', 0, 0, w, h), text('お待ちの方は', 10, 22, 108, 24, 'yusei', INK, { stretch: 1.4 }), text('お名前を', 16, 58, 96, 28, 'yusei', INK), lines(1, 14, 104, 96, 1); }], ['AED', (w, h) => { fill('#e8541c', 0, 0, w, h), text('AED', 16, 20, 96, 50, 'latin', '#fff'), text('設置店', 30, 84, 68, 28, 'ud', '#fff'); }], ['免税', (w, h) => { fill('#fff', 0, 0, w, h), text('免税', 16, 14, 96, 54, 'goth', RED), text('TAX FREE', 14, 84, 100, 26, 'latin', RED); }], ['宅配', note('宅配便', '受付 18時まで', '#fff', GRN)], ['店長', note('アルバイト', '急募 即日', '#ffef9a', RED)],
  ];
  Y.forEach(([name, body], i) => cell('Y', i, (i % 16) * 128, 1478 + Math.floor(i / 16) * 128, 128, 128, { name, lit: 0 }, body));

  // ---- X: bands of film along the glass (1024 × 64), they run on by themselves
  const run = (bg, t, fg, font = 'goth', every = 256) => (w, h) => { fill(bg, 0, 0, w, h); for (let x = 0; x < w; x += every) text(t, x + 14, 14, every - 28, 36, font, fg, { stretch: 1.3 }); };
  const X = [
    ['三色', (w, h) => { fill(W0, 0, 0, w, h), fill('#0a8a4a', 0, 8, w, 20), fill('#e8641b', 0, 34, w, 10), fill('#0a8a4a', 0, 50, w, 6); }], ['黄', run(YEL, '医薬品・化粧品', RED)], ['青', run(BLU, '現金自動支払機', '#fff', 'ud')], ['すり', (w, h) => { fill('#f2f5f4', 0, 0, w, h); for (let y = 6; y < h; y += 9) fill('#aeb8b6', 0, y, w, 2.5); }],
    ['赤', run(RED, '新刊・雑誌・文具', '#fff')], ['紫', run('#3a1470', '最新機種 続々入荷', '#ffe14a')], ['木', (w, h) => { K.wood(w, h, '#5a3a20', '#3a2412'); }], ['白', run('#ffffff', 'OPEN 10:00 – 20:00', '#333', 'latinl', 512)],
  ];
  X.forEach(([name, body], i) => cell('X', i, (i & 1) * 1024, 1734 + (i >> 1) * 64, 1024, 64, { name, lit: 0 }, body));

  // ---- Z: the small plates and bands on the poles (128 × 56)
  const plate = (a, b, bg = '#eef0ec', fg = INK) => (w, h) => { fill(bg, 0, 0, w, h), text(a, 8, 6, 112, 24, 'ud', fg, { stretch: 1.4 }), text(b, 20, 34, 88, 17, 'latin', fg); };
  const Z = [
    ['歌舞伎 12', plate('歌舞伎支', '12 – 3')], ['大久保 24', plate('大久保支', '24')], ['百人町 7', plate('百人町支', '7 – 1')], ['西新宿 33', plate('西口幹', '33')], ['四谷 18', plate('四谷支', '18 – 2')], ['若松 5', plate('若松支', '5')], ['落合 41', plate('落合支', '41 – 6')], ['戸山 9', plate('戸山支', '9')],
    ['高圧', (w, h) => { fill(YEL, 0, 0, w, h), text('高圧危険', 10, 12, 108, 32, 'goth', RED, { stretch: 1.4 }); }], ['電話', plate('線 NW', '0418-22', '#dfe6ea', BLU)], ['信号', plate('信号', '1 - 182', '#e9ecee', BLU)], ['標識柱', plate('新宿区', 'No.1182', '#c9ccca')], ['黄黒', (w, h) => { fill(YEL, 0, 0, w, h); for (let k = -1; k < 6; k++) poly([[k * 32, h], [k * 32 + 16, h], [k * 32 + 36, 0], [k * 32 + 20, 0]], INK); }], ['路上喫煙', (w, h) => { fill('#fff', 0, 0, w, h), text('路上喫煙禁止', 6, 14, 116, 28, 'goth', RED, { stretch: 1.5 }); }], ['変圧器', (w, h) => { fill('#a9aeac', 0, 0, w, h), text('50', 34, 4, 60, 48, 'latin', '#1b3f8a'); }], ['避難所', (w, h) => { fill(GRN, 0, 0, w, h), text('避難場所', 8, 10, 82, 30, 'ud', '#fff', { stretch: 1.4 }), arrow(94, 28, 28, 22, '#fff'); }],
  ];
  Z.forEach(([name, body], i) => cell('Z', i, i * 128, 1990, 128, 56, { name, lit: 0 }, body));
  // ---- I: the face of the box one asks for green with (what it says, the ring round its button); below it four strips: clear tape gone yellow, brown paper tape, grey cloth tape, the white inside of torn paper
  cell('I', 0, 1920, 1222, 128, 256, { name: '押ボタン', lit: 0 }, (w, h) => {
    const top = h - 44;
    fill('#eeb90f', 0, 0, w, top), box(5, 5, w - 10, top - 10, '#a87c06', 1.5);
    fill('#fbfaf4', 14, 14, w - 28, 84), text('横断するときは', 20, 19, w - 40, 15, 'ud', INK, { stretch: 1.4 }), text('ボタンを', 24, 38, w - 48, 24, 'ud', RED, { stretch: 1.3 }), text('押してください', 20, 66, w - 40, 22, 'ud', RED, { stretch: 1.5 });
    fill('#1c1d1f', 14, 104, w - 28, 24), text('おまちください', 22, 108, w - 44, 16, 'ud', '#a23a24', { stretch: 1.5 });
    disc(64, 160, 30, '#23211c'), disc(64, 160, 27, '#e7e4d8'), disc(64, 160, 21, '#3a1410');
    text('歩行者用', 30, 196, 68, 13, 'ud', INK, { stretch: 1.5 });
    ['#cdb684', '#b08a58', '#8c9092', '#f4f1e8'].forEach((c, k) => { fill(c, k * 32, top, 32, 44); for (let i = 0; i < 16; i++) fill(`rgba(${rnd() < 0.5 ? '255,250,235' : '60,46,26'},${k === 3 ? 0.05 : 0.14})`, k * 32, top + rnd() * 44, 32, 1 + rnd() * 3); });
  });
  void CREAM;
  return K.done();
};
