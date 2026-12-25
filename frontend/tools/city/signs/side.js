// The sixth sheet: the small square signs that stand out from a shop front (S: two for each kind of shop, the trade's word
// or a picture of it, never a name; two more), big panels that cover a storey (P), paper lanterns (B 0 … 15: what goes round
// half of one) and the cloths on a shopping street's lamp posts (B 16 … 31).
// DISHES: as in print.js.
/* global window */
window.SHEETS.side = () => {
  const K = window.KIT(), { g, rnd, text, fill, disc, poly, box, round, down, wood, cell } = K, D = window.DISHES ?? {};
  const W0 = '#fbfaf5', RED = '#d4000f', YEL = '#ffd000', GRN = '#00843c', BLU = '#00479d', INK = '#161412', CREAM = '#f6eeda';
  const word = (t, font, fg, bg, { up = false, rim, foot, k = 0 } = {}) => (w, h) => {
    fill(bg, 0, 0, w, h);
    if (rim) box(12, 12, w - 24, h - 24, rim, 6);
    const e = foot ? 62 : 0, m = 30 + k;
    text(t, up ? 60 + k : m, m, up ? w - 120 - 2 * k : w - 2 * m, h - 2 * m - e, font, fg, { upright: up, stretch: 1.4 });
    if (foot) fill(foot[1], 0, h - 66, w, 66), text(foot[0], 22, h - 54, w - 44, 42, 'goth', foot[2] ?? '#fff', { stretch: 1.5 });
  };
  const cup = (fg, bg) => (w, h) => {
    fill(bg, 0, 0, w, h);
    g.fillStyle = fg, g.beginPath(), g.moveTo(66, 112), g.lineTo(168, 112), g.quadraticCurveTo(168, 184, 128, 192), g.lineTo(106, 192), g.quadraticCurveTo(66, 184, 66, 112), g.fill();
    g.strokeStyle = fg, g.lineWidth = 11, g.beginPath(), g.arc(170, 140, 21, -1.5, 1.6), g.stroke(), fill(fg, 54, 202, 128, 9);
    g.lineWidth = 7;
    for (const x of [92, 117, 142]) g.beginPath(), g.moveTo(x, 96), g.bezierCurveTo(x - 16, 80, x + 16, 66, x, 48), g.stroke();
  };
  const petals = (fg, bg, mid) => (w, h) => {
    fill(bg, 0, 0, w, h);
    for (let k = 0; k < 6; k++) g.save(), g.translate(128, 104), g.rotate((k / 6) * 6.283), g.fillStyle = fg, g.beginPath(), g.ellipse(0, -40, 22, 34, 0, 0, 7), g.fill(), g.restore();
    disc(128, 104, 19, mid), text('お花', 62, 186, 132, 46, 'maru', mid, { stretch: 1.3 });
  };
  const S = [
    ['酒 たばこ', (w, h) => { fill(W0, 0, 0, w, h), fill(RED, 0, 0, w, 128); text('酒', 72, 12, 112, 104, 'goth', '#fff'), text('たばこ', 30, 154, 196, 74, 'goth', RED, { stretch: 1.5 }); }, 1],
    ['24', (w, h) => { fill(W0, 0, 0, w, h), fill('#0a7a55', 0, 0, w, 52), fill('#ff7a00', 0, 52, w, 14), fill('#0a7a55', 0, 212, w, 44); text('24', 44, 84, 168, 112, 'latin', '#0a7a55', { stretch: 1.4 }); }, 1],
    ['薬', word('薬', 'goth', '#fff', GRN), 1],
    ['くすり', word('くすり', 'goth', RED, YEL, { foot: ['処方せん', RED] }), 1],
    ['麺', (w, h) => { fill(CREAM, 0, 0, w, h), disc(128, 128, 112, '#b8140e'), text('麺', 62, 56, 132, 140, 'boku', '#fff6e0', { stretch: 1.4 }); }, 1],
    ['らーめん', word('らーめん', 'reggae', YEL, '#120d0b', { up: true, k: -8 }), 1, 'letters'],
    ['酒 brush', (w, h) => { fill('#0e0d0d', 0, 0, w, h); text('酒', 50, 40, 156, 172, 'boku', '#fff3d8', { stretch: 1.4 }); }, 1, 'letters'],
    ['居酒屋', word('居酒屋', 'serif', '#fff', '#a81410', { up: true, k: -10 }), 1],
    ['cup', cup('#4b2e1a', '#efe4cc'), 0.95],
    ['珈琲', word('珈琲', 'serif', '#ffe9c4', '#3b2114', { up: true, rim: '#b08a52', k: 6 }), 0.95],
    ['古着', word('古着', 'dela', '#f4f0e4', '#20382c', { foot: ['買取', '#c8a020', INK] }), 0.95],
    ['WEAR', (w, h) => { fill('#f4f2ee', 0, 0, w, h); text('WEAR', 40, 96, 176, 64, 'latinl', '#1c1c1c', { stretch: 1.2 }); }, 0.9],
    ['本', word('本', 'serif', '#fff', BLU), 1],
    ['まんが', word('まんが', 'goth', '#143a9c', YEL, { foot: ['個室あり', '#143a9c'] }), 1],
    ['鋏', (w, h) => { fill('#f2f0ec', 0, 0, w, h); g.strokeStyle = '#26262a', g.lineWidth = 13; for (const s of [-1, 1]) g.beginPath(), g.arc(128 + s * 36, 186, 24, 0, 7), g.stroke(), g.beginPath(), g.moveTo(128 + s * 22, 166), g.lineTo(128 - s * 34, 44), g.stroke(); }, 0.95],
    ['NAIL', (w, h) => { fill('#0d0a0e', 0, 0, w, h); text('NAIL', 38, 84, 180, 78, 'latinl', '#ff6ab8', { line: '#ff6ab8', thick: 4, hollow: true }); }, 1.1, 'neon'],
    ['ATM', (w, h) => { fill('#0b4aa8', 0, 0, w, h); text('ATM', 34, 60, 188, 92, 'latin', '#fff', { stretch: 1.4 }), text('8:00–23:00', 40, 182, 176, 30, 'latin', '#cfe0ff', { stretch: 1.4 }); }, 1],
    ['両替', word('両替', 'goth', '#fff', RED, { foot: ['¥ $ €', '#fff', RED] }), 1],
    ['花', petals('#ee7aa8', '#fdf6f2', '#c02a62'), 0.95],
    ['生花', word('生花', 'serif', '#1f6b3a', '#f6f7ee', { up: true, k: 6 }), 0.95],
    ['パン', (w, h) => { fill('#f4e3bd', 0, 0, w, h); g.fillStyle = '#b06a24', g.beginPath(), g.roundRect(62, 60, 132, 82, [44, 44, 12, 12]), g.fill(), text('パン', 60, 162, 136, 62, 'maru', '#6b3a14', { stretch: 1.4 }); }, 0.95],
    ['甘味', word('甘味', 'serif', '#ffe9d6', '#5a1a2a', { up: true, rim: '#d8a080', k: 6 }), 0.95],
    ['camera', (w, h) => { fill(YEL, 0, 0, w, h); round(44, 84, 168, 112, 16, INK), round(92, 62, 72, 34, 8, INK), disc(128, 140, 42, YEL), disc(128, 140, 28, INK), disc(188, 104, 8, YEL); }, 1],
    ['買取', word('買取', 'goth', YEL, RED, { foot: ['今すぐ現金', '#111'] }), 1.05],
    ['GAME', (w, h) => { fill('#07080f', 0, 0, w, h); text('GAME', 34, 62, 188, 74, 'latin', '#4ae2ff', { line: '#4ae2ff', thick: 4, hollow: true }), text('B1 – 3F', 62, 166, 132, 36, 'latinl', '#ff5a8a', { line: '#ff5a8a', thick: 2.5, hollow: true }); }, 1.1, 'neon'],
    ['darts', (w, h) => { fill('#0a0b0d', 0, 0, w, h); [[104, '#e8e2d0'], [92, '#c4181c'], [80, '#e8e2d0'], [54, '#0c6a3a'], [42, '#e8e2d0'], [18, '#0c6a3a'], [9, '#c4181c']].forEach(([r, c]) => disc(128, 128, r, c)); for (let k = 0; k < 20; k += 2) poly([[128, 128], [128 + 92 * Math.cos((k / 20) * 6.283), 128 + 92 * Math.sin((k / 20) * 6.283)], [128 + 92 * Math.cos(((k + 1) / 20) * 6.283), 128 + 92 * Math.sin(((k + 1) / 20) * 6.283)]], 'rgba(8,8,10,0.62)'); }, 1],
    ['777', (w, h) => { down(w, h, '#7a0a10', '#d4101c'); for (let k = 0; k < 14; k++) disc(14 + k * 17.5, 14, 6, '#ffe9a0'), disc(14 + k * 17.5, 242, 6, '#ffe9a0'); text('777', 32, 62, 192, 132, 'dela', '#ffd84a', { stretch: 1.5, line: '#5a0608', thick: 5 }); }, 1.2],
    ['スロット', word('スロット', 'goth', '#ffd23a', '#170405', { up: true, k: -8 }), 1.2, 'letters'],
    ['HOTEL', (w, h) => { fill('#0b0812', 0, 0, w, h); text('HOTEL', 28, 60, 200, 72, 'latinl', '#c79aff', { line: '#c79aff', thick: 3.6, hollow: true }), text('空室', 78, 160, 100, 52, 'maru', '#7dffb0', { line: '#7dffb0', thick: 3, hollow: true }); }, 1.1, 'neon'],
    ['休憩 宿泊', (w, h) => { fill('#3b1f5c', 0, 0, w, h); text('休憩 3,900', 24, 40, 208, 48, 'ud', '#fff', { stretch: 1.5 }), fill('#c9a6f0', 24, 108, 208, 4), text('宿泊 8,800', 24, 132, 208, 48, 'ud', '#fff', { stretch: 1.5 }), text('24時間 受付', 50, 206, 156, 26, 'ud', '#d9c6f4', { stretch: 1.4 }); }, 0.95],
    ['営業中', (w, h) => { fill('#050505', 0, 0, w, h); text('営業中', 26, 70, 204, 110, 'dot', '#ff3a14', { stretch: 1.9 }); }, 1.2, 'led'],
    ['地下', (w, h) => { fill(INK, 0, 0, w, h); text('B1', 40, 34, 176, 116, 'latin', '#fff', { stretch: 1.3 }), poly([[72, 176], [184, 176], [128, 232]], YEL); }, 1],
  ];
  S.forEach(([name, body, lit, make], i) => cell('S', i, (i % 8) * 256, Math.floor(i / 8) * 256, 256, 256, { name, lit, make }, body));

  const dish = (k, x, y, s) => D[k] && g.drawImage(D[k], x, y, s, s);
  /** short strokes of light out of a point, as printers love them */
  const rays = (x, y, a, b) => { for (let k = 0; k < 24; k++) poly([[x, y], [x + 900 * Math.cos((k / 24) * 6.283), y + 900 * Math.sin((k / 24) * 6.283)], [x + 900 * Math.cos(((k + 0.5) / 24) * 6.283), y + 900 * Math.sin(((k + 0.5) / 24) * 6.283)]], k & 1 ? a : b); };
  const P = [
    ['全品 299円', (w, h) => {
      fill('#c3110c', 0, 0, w, h), rays(256, 330, '#d2201a', '#b20d0a'), text('大衆酒場', 24, 22, 226, 62, 'goth', '#fff', { stretch: 1.4 }), text('のんき', 272, 14, 216, 80, 'boku', YEL, { stretch: 1.3 });
      text('全品', 24, 116, 104, 92, 'goth', YEL, { stretch: 1.3 }), text('299', 142, 104, 262, 116, 'dela', YEL, { stretch: 1.4, line: '#4a0503', thick: 6 }), text('円', 420, 134, 66, 76, 'goth', YEL);
      dish('yakitori', -14, 214, 220), dish('beer', 146, 212, 196), dish('karaage', 306, 214, 214), fill(INK, 0, 440, w, 72), text('夕方4時〜朝5時  エレベーターで 3F・4F', 22, 456, 468, 40, 'goth', '#fff', { stretch: 1.6 });
    }, 1],
    ['カラオケ', (w, h) => {
      down(w, h, '#1b1f8c', '#7a1f9c', '#e0407a');
      for (let k = 0; k < 90; k++) disc(rnd() * w, rnd() * h * 0.8, 1 + rnd() * 3, `rgba(255,255,255,${0.15 + rnd() * 0.5})`);
      text('カラオケ', 26, 40, 460, 130, 'goth', '#fff', { stretch: 1.5 }), text('七色', 130, 186, 252, 120, 'dela', YEL, { stretch: 1.2 });
      fill(W0, 0, 340, w, 172), text('30分', 26, 364, 116, 54, 'goth', '#1b1f8c', { stretch: 1.4 }), text('90円〜', 160, 352, 326, 80, 'goth', RED, { stretch: 1.4 }), text('学割・飲み放題・朝まで歌い放題', 26, 454, 460, 38, 'goth', INK, { stretch: 1.6 });
    }, 1],
    ['定食', (w, h) => {
      fill(YEL, 0, 0, w, h), text('がっつり定食', 22, 22, 468, 82, 'goth', INK, { stretch: 1.5 }), fill(RED, 0, 122, w, 54), text('ごはん大盛り・おかわり無料', 26, 130, 460, 38, 'goth', '#fff', { stretch: 1.6 });
      [['tonkatsu', 0, '780'], ['curry', 1, '650'], ['gyudon', 2, '430'], ['ramen', 3, '720']].forEach(([k, i, p]) => { const x = (i & 1) * 256, y = 184 + (i >> 1) * 162; dish(k, x + 4, y - 8, 164), text(p, x + 160, y + 44, 74, 46, 'dela', RED, { stretch: 1.5 }), text('円', x + 214, y + 96, 26, 26, 'goth', RED); });
    }, 1],
    ['個室 海鮮', (w, h) => {
      fill('#0c0b0c', 0, 0, w, h), dish('sashimi', 96, 150, 330);
      text('個室', 30, 28, 82, 210, 'serif', '#f4e6c8', { upright: true, stretch: 1.3 }), text('海鮮と地酒', 140, 40, 336, 66, 'boku', '#fff6e4', { stretch: 1.4 }), text('月あかり', 356, 130, 118, 40, 'serifm', '#d8b878');
      fill('#8c6a34', 30, 470, 452, 2), text('二名様より 全席個室  5F', 60, 480, 392, 22, 'serifm', '#e4d4b0', { stretch: 1.4 });
    }, 0.9],
  ];
  P.forEach(([name, body, lit], i) => cell('P', i, i * 512, 1024, 512, 512, { name, lit }, body));

  // ---- paper lanterns: oiled paper on hoops of bamboo, the letters by hand
  const paper = (t, font, fg, bg, side) => (w, h) => {
    fill(bg, 0, 0, w, h);
    if (side) for (const x of [0, w - 10]) fill(side, x, 0, 10, h);
    text(t, 20, 24, w - 40, h - 48, font, fg, { upright: [...t].length > 1, stretch: 1.6 });
    for (let k = 0; k < 17; k++) fill('rgba(30,4,0,0.2)', 0, (k + 0.5) * (h / 17), w, 2), fill('rgba(255,235,200,0.1)', 0, (k + 0.5) * (h / 17) + 3, w, 3);
  };
  const L = [
    ['らーめん', 'reggae', '#fff4e0', '#c0140c'], ['やきとり', 'boku', '#120b08', '#d21c10'], ['居酒屋', 'boku', '#120b08', '#cc180e'], ['おでん', 'boku', '#fff4e0', '#b8120c'], ['焼肉', 'dela', '#fff4e0', '#a80e0a'], ['酒', 'boku', '#120b08', '#d42014'],
    ['もつ焼', 'boku', '#120b08', '#d21c10'], ['串かつ', 'boku', '#fff4e0', '#b8120c'], ['うどん', 'boku', '#17130f', '#f3e6c6'], ['そば', 'boku', '#17130f', '#f3e6c6'], ['酒処', 'boku', '#17130f', '#f1e2bf'], ['祭', 'boku', '#c0140c', '#f4e8ca', '#c0140c'],
    ['営業中', 'serif', '#c0140c', '#f3e6c6'], ['朧町', 'serif', '#17130f', '#f4e8ca', '#c0140c'], ['', 'boku', '#000', '#d42014'], ['', 'boku', '#000', '#f3e6c6'],
  ];
  L.forEach(([t, font, fg, bg, side], i) => cell('B', i, i * 128, 1536, 128, 256, { name: t || 'paper', lit: 1, make: 'vinyl', bg }, paper(t, font, fg, bg, side)));

  // ---- the cloths on the lamp posts of a shopping street
  const cloth = (bg, body) => (w, h) => (fill(bg, 0, 0, w, h), body(w, h));
  const leaf = (x, y, r, c) => { for (let k = 0; k < 5; k++) g.save(), g.translate(x, y), g.rotate(-1.57 + (k - 2) * 0.62), poly([[0, -r * 0.16], [r * (k === 2 ? 1 : 0.82), 0], [0, r * 0.16]], c), g.restore(); fill(c, x - 1.5, y, 3, r * 0.6); };
  const snow = (n) => { for (let k = 0; k < n; k++) disc(rnd() * 128, rnd() * 256, 1 + rnd() * 3, 'rgba(255,255,255,0.75)'); };
  const N = [
    cloth('#1c3f7a', () => { snow(46), text('朧通り', 40, 34, 48, 150, 'serif', '#fff', { upright: true, stretch: 1.3 }), text('商店会', 40, 206, 48, 20, 'ud', '#fff', { stretch: 1.4 }); }),
    cloth(RED, () => { text('大売出し', 34, 24, 60, 178, 'goth', YEL, { upright: true, stretch: 1.4 }), fill(YEL, 0, 214, 128, 42), text('年末', 34, 220, 60, 30, 'goth', RED, { stretch: 1.4 }); }),
    cloth('#f7efe0', () => { leaf(70, 70, 44, '#d2541c'), leaf(38, 122, 32, '#e08a24'), leaf(92, 140, 28, '#b8321a'), text('朧通り', 48, 160, 32, 84, 'serif', '#5a2a14', { upright: true, stretch: 1.3 }); }),
    cloth('#0e6a48', () => { text('月見坂', 38, 26, 52, 156, 'serif', '#fff', { upright: true, stretch: 1.3 }), disc(64, 218, 20, '#ffe08a'), disc(74, 212, 18, '#0e6a48'); }),
    cloth('#f4f4f0', () => { for (let k = 0; k < 9; k++) { const x = 20 + rnd() * 88, y = 20 + rnd() * 110; for (let j = 0; j < 5; j++) disc(x + 8 * Math.cos(j * 1.257), y + 8 * Math.sin(j * 1.257), 6, '#f0a0bc'); disc(x, y, 3, '#d04a78'); } text('さくら', 42, 142, 44, 98, 'maru', '#c23a6a', { upright: true, stretch: 1.3 }); }),
    cloth('#17181c', () => { text('OBORO', 18, 30, 92, 34, 'latin', '#fff', { stretch: 1.4 }), text('street', 26, 74, 76, 22, 'latinl', '#c8c4ba', { stretch: 1.4 }), leaf(64, 170, 42, '#e0a030'); }),
    cloth('#e8a21c', () => { text('ようこそ', 36, 22, 56, 178, 'maru', '#4a1c08', { upright: true, stretch: 1.4 }), fill('#4a1c08', 0, 216, 128, 40), text('朧通り', 28, 224, 72, 24, 'ud', '#fff', { stretch: 1.4 }); }),
    cloth('#5a2a7a', () => { snow(20), text('灯まつり', 36, 24, 56, 184, 'serif', '#ffe9b0', { upright: true, stretch: 1.4 }); }),
  ];
  for (let i = 0; i < 16; i++) cell('B', 16 + i, i * 128, 1792, 128, 256, { name: 'cloth', lit: 0, make: 'vinyl' }, N[i % 8]);
  void wood, void GRN;
  return K.done();
};
