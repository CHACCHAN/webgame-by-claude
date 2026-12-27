// The seventh sheet: what is on the panes of the upper floors (`src/game/city/windowFilm.ts`): letters cut from coloured
// film, printed film over a whole window, frosted bands, sheets of paper and posters behind the glass. A cell is one window
// (2.2 × 1.9 m, 256 × 256): 0 … 39 twenty businesses with two windows each; then words with one letter a window: 40 … 47
// four words of two, 48 … 63 four of four. The alpha says how much of the glass is covered; the colours are kept multiplied
// by it (so nothing dark creeps in at an edge that is filtered). Every name is invented.
// DISHES: as in print.js.
/* global window, document, ImageData */
window.SHEETS.glass = () => {
  const K = window.KIT(), { g, S, rnd, text, fill, disc, poly, box, round, cell, canvas } = K, D = window.DISHES ?? {};
  const RED = '#d4101a', YEL = '#ffd200', GRN = '#0a7f44', BLU = '#0b4ea8', INK = '#15161a', W0 = '#fbfaf6', ORG = '#f0720a';
  g.clearRect(0, 0, S, S);
  const film = (c, a, x, y, w, h) => (g.save(), (g.globalAlpha = a), fill(c, x, y, w, h), g.restore());
  const dish = (k, x, y, s) => D[k] && g.drawImage(D[k], x, y, s, s);
  const down = (h, ...stops) => { const q = g.createLinearGradient(0, 0, 0, h); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); g.fillStyle = q, g.fillRect(0, 0, 256, h); };
  /** a sheet of paper stuck to the pane: a little askew, its own white */
  const paper = (x, y, w, h, c, body) => { g.save(), g.translate(x + w / 2, y + h / 2), g.rotate((rnd() - 0.5) * 0.03), g.translate(-w / 2, -h / 2), g.beginPath(), g.rect(0, 0, w, h), g.clip(), fill(c, 0, 0, w, h), body?.(w, h), g.restore(); };
  /** a flat or a house to let: a photograph, a plan, the rent */
  const flat = (w, h) => {
    const top = [RED, BLU, GRN, ORG][Math.floor(rnd() * 4)], sky = ['#9cc4e8', '#c8d8e4', '#e8d8b8'][Math.floor(rnd() * 3)];
    fill(top, 0, 0, w, h * 0.14), fill(sky, 3, h * 0.19, w * 0.5, h * 0.36), fill(['#b8a890', '#8a8e92', '#d8d4c8'][Math.floor(rnd() * 3)], 3 + w * 0.08, h * 0.28, w * 0.34, h * 0.27);
    box(w * 0.6, h * 0.22, w * 0.32, h * 0.32, '#444', 1), fill('#444', w * 0.76, h * 0.22, 1, h * 0.18), fill('#444', w * 0.6, h * 0.4, w * 0.2, 1);
    text((4 + rnd() * 18).toFixed(1), 4, h * 0.62, w * 0.6, h * 0.2, 'latin', RED, { align: 'left' }), text('万円', w * 0.66, h * 0.69, w * 0.28, h * 0.12, 'goth', RED);
    for (let k = 0; k < 2; k++) fill('#888', 4, h * (0.87 + k * 0.06), w * (0.6 + rnd() * 0.3), 1);
  };
  const sheets = (nx, ny, y0, y1, x0 = 8, x1 = 248) => { const w = (x1 - x0) / nx, h = (y1 - y0) / ny; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (rnd() < 0.94) paper(x0 + i * w + 2, y0 + j * h + 2, w - 4, h - 4, rnd() < 0.8 ? W0 : '#fff4c8', flat); };
  const tooth = (x, y, s, c) => { g.fillStyle = c, g.beginPath(), g.moveTo(x - s, y - s * 0.6), g.bezierCurveTo(x - s, y - s * 1.5, x - s * 0.2, y - s * 1.2, x, y - s), g.bezierCurveTo(x + s * 0.2, y - s * 1.2, x + s, y - s * 1.5, x + s, y - s * 0.6), g.bezierCurveTo(x + s, y + s * 0.2, x + s * 0.6, y + s * 1.3, x + s * 0.4, y + s * 1.2), g.bezierCurveTo(x + s * 0.2, y + s * 0.4, x - s * 0.2, y + s * 0.4, x - s * 0.4, y + s * 1.2), g.bezierCurveTo(x - s * 0.6, y + s * 1.3, x - s, y + s * 0.2, x - s, y - s * 0.6), g.fill(); };
  /** white print, coloured letters, a figure in a burst */
  const poster = (c, ink, title, sub, k) => (w, h) => { fill(c, 0, 0, w, h), text(title, 5, 6, w - 10, h * 0.24, 'goth', ink, { stretch: 1.5 }), k ? dish(k, (w - h * 0.6) / 2, h * 0.28, h * 0.6) : disc(w / 2, h * 0.55, w * 0.27, ink), text(sub, 8, h * 0.84, w - 16, h * 0.12, 'goth', ink, { stretch: 1.5 }); };
  const G = [
    // 0 lets flats and houses: the window is papered with them
    () => sheets(6, 5, 6, 250), () => { sheets(6, 3, 6, 150), fill(YEL, 0, 164, 256, 84), text('賃貸・売買', 14, 172, 228, 40, 'goth', RED, { stretch: 1.6 }), text('朧不動産 2F', 24, 216, 208, 26, 'goth', INK, { stretch: 1.5 }); },
    // 1 English lessons
    () => { film(BLU, 1, 0, 138, 256, 118), text('英会話', 22, 152, 212, 66, 'goth', '#fff', { stretch: 1.5 }), text('はなそう 3F', 46, 224, 164, 24, 'maru', YEL, { stretch: 1.4 }), film('#ffffff', 0.55, 0, 128, 256, 10); }, () => { film(BLU, 1, 0, 138, 256, 118), text('無料体験', 28, 154, 200, 50, 'goth', YEL, { stretch: 1.5 }), text('0000-31-2020', 34, 214, 188, 30, 'latin', '#fff', { stretch: 1.5 }), film('#ffffff', 0.55, 0, 128, 256, 10); },
    // 2 a crammer
    () => { fill('#f3c400', 0, 96, 256, 160), text('個別指導', 14, 106, 228, 70, 'goth', INK, { stretch: 1.6 }), text('小・中・高・受験', 26, 186, 204, 28, 'goth', RED, { stretch: 1.6 }), text('一歩学習塾', 46, 222, 164, 26, 'goth', INK, { stretch: 1.5 }); }, () => { fill('#f3c400', 0, 96, 256, 160), paper(20, 14, 216, 222, W0, (w, h) => { text('祝 合格', 20, 10, w - 40, 54, 'serif', RED, { stretch: 1.3 }); for (let k = 0; k < 5; k++) text(['朧大学', '峠大学', '霧降高校', '山鳴高校', '湖西高校'][k], 14, 76 + k * 28, 104, 20, 'goth', INK, { align: 'left', stretch: 1.4 }), text(`${[12, 9, 31, 24, 18][k]}名`, w - 78, 76 + k * 28, 62, 20, 'goth', RED, { align: 'right' }); }); },
    // 3 karaoke: the whole window printed
    () => { down(256, '#2a1a8a', '#8a1f9c', '#e8407a'); for (let k = 0; k < 40; k++) disc(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 'rgba(255,255,255,.6)'); text('カラオケ', 12, 60, 232, 78, 'goth', '#fff', { stretch: 1.6 }), text('七色', 66, 150, 124, 70, 'dela', YEL, { stretch: 1.3 }); }, () => { down(256, '#2a1a8a', '#8a1f9c', '#e8407a'), text('30分', 20, 40, 100, 44, 'goth', '#fff', { stretch: 1.4 }), text('90円', 20, 92, 216, 100, 'goth', YEL, { stretch: 1.4 }), text('朝まで歌い放題', 18, 208, 220, 30, 'goth', '#fff', { stretch: 1.7 }); },
    // 4 a tavern on two floors
    () => { fill('#b8140e', 0, 0, 256, 256), text('大衆酒場', 14, 16, 228, 62, 'boku', '#fff4dc', { stretch: 1.5 }), dish('yakitori', 0, 84, 150), dish('beer', 118, 70, 150), fill(INK, 0, 218, 256, 38), text('のんき 2F・3F', 30, 224, 196, 26, 'goth', YEL, { stretch: 1.6 }); }, () => { fill('#b8140e', 0, 0, 256, 256), text('全品', 14, 26, 74, 52, 'goth', '#fff', { stretch: 1.4 }), text('299', 14, 86, 178, 104, 'dela', YEL, { stretch: 1.4 }), text('円', 198, 128, 48, 56, 'goth', YEL), fill(INK, 0, 218, 256, 38), text('夕方4時〜朝5時', 24, 224, 208, 26, 'goth', '#fff', { stretch: 1.6 }); },
    // 5 a masseur: frosted, green letters
    () => { film('#eef4ee', 0.72, 0, 60, 256, 196), text('ほぐし庵', 24, 78, 208, 58, 'serif', GRN, { stretch: 1.4 }), text('整体 マッサージ', 28, 154, 200, 32, 'goth', GRN, { stretch: 1.6 }), text('4F', 100, 202, 56, 40, 'latin', GRN); }, () => { film('#eef4ee', 0.72, 0, 60, 256, 196), text('60分', 30, 82, 90, 44, 'goth', GRN, { stretch: 1.4 }), text('2,980円', 30, 138, 196, 54, 'goth', RED, { stretch: 1.5 }), text('予約なしでどうぞ', 34, 212, 188, 24, 'goth', GRN, { stretch: 1.6 }); },
    // 6 a dentist
    () => { film('#f2f8fc', 0.8, 0, 100, 256, 156), tooth(52, 176, 26, '#2a8ed0'), text('歯科', 100, 116, 140, 74, 'goth', '#1b7fc4', { stretch: 1.4 }), text('やまなみ歯科 4F', 24, 218, 208, 26, 'goth', '#1b7fc4', { stretch: 1.7 }); }, () => { film('#f2f8fc', 0.8, 0, 100, 256, 156), text('診療時間', 40, 112, 176, 28, 'goth', '#1b7fc4', { stretch: 1.5 }); for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) r ? disc(38 + k * 30, 178 + r * 24, 6, k === 3 && r === 2 ? '#c8ccd0' : '#1b7fc4') : text('月火水木金土日'[k], 28 + k * 30, 156, 20, 20, 'goth', '#345'); },
    // 7 a hairdresser: hardly anything on the glass
    () => { film('#ffffff', 0.5, 0, 170, 256, 86), text('hana-bira', 40, 70, 176, 40, 'latinl', '#ffffff', { stretch: 1.5 }), text('hair & nail  2F', 58, 126, 140, 22, 'latinl', '#ffffff', { stretch: 1.4 }); }, () => { film('#ffffff', 0.5, 0, 170, 256, 86), paper(30, 40, 84, 118, '#e8dcd4', poster('#e8dcd4', '#7a4a4a', 'color', '6,600円')), paper(140, 40, 84, 118, '#d4dce0', poster('#d4dce0', '#33444c', 'cut', '4,400円')); },
    // 8 mah-jong
    () => { text('麻', 14, 46, 108, 116, 'goth', RED, { stretch: 1.3 }), text('雀', 134, 46, 108, 116, 'goth', RED, { stretch: 1.3 }), fill(W0, 0, 196, 256, 44), text('東風 3F 24時間営業', 12, 204, 232, 28, 'goth', GRN, { stretch: 1.7 }); }, () => { for (let k = 0; k < 4; k++) round(22 + k * 56, 60, 44, 62, 6, '#f8f4e4'), text('東南西北'[k], 28 + k * 56, 72, 32, 38, 'boku', k === 2 ? RED : INK); fill(W0, 0, 196, 256, 44), text('学割 1時間 200円', 16, 204, 224, 28, 'goth', RED, { stretch: 1.7 }); },
    // 9 comics and a bed
    () => { fill(YEL, 0, 0, 256, 170), text('まんが喫茶', 12, 18, 232, 58, 'goth', BLU, { stretch: 1.7 }), text('夜長', 60, 86, 136, 72, 'dela', RED, { stretch: 1.3 }), fill(BLU, 0, 170, 256, 86), text('8F 24時間', 28, 188, 200, 48, 'goth', '#fff', { stretch: 1.6 }); }, () => { fill(BLU, 0, 0, 256, 256), text('個室', 30, 24, 196, 90, 'goth', '#fff', { stretch: 1.4 }), text('シャワー無料', 20, 134, 216, 36, 'goth', YEL, { stretch: 1.7 }), text('ナイト 1,500円', 18, 194, 220, 40, 'goth', '#fff', { stretch: 1.7 }); },
    // 10 nobody: to let
    () => { paper(26, 74, 204, 104, W0, (w) => { text('テナント募集', 10, 14, w - 20, 42, 'goth', RED, { stretch: 1.7 }), text('0000-19-4646', 18, 66, w - 36, 28, 'latin', INK, { stretch: 1.5 }); }); }, () => { paper(8, 6, 118, 240, '#d8d4c8'), paper(128, 8, 120, 238, '#dcd8cc'); },
    // 11 a fortune-teller
    () => { down(256, '#241046', '#4a1f7a'); disc(190, 66, 34, '#ffe08a'), disc(204, 58, 30, '#2e1454'); for (let k = 0; k < 26; k++) disc(rnd() * 256, rnd() * 150, 1 + rnd() * 2, '#fff'); text('占い', 26, 104, 150, 86, 'decol', '#fff', { stretch: 1.3 }), text('星詠み 3F', 30, 212, 150, 28, 'serifm', '#ffe08a', { stretch: 1.5 }); }, () => { down(256, '#241046', '#4a1f7a'); text('手相・易・タロット', 16, 60, 224, 36, 'serifm', '#fff', { stretch: 1.7 }), text('20分 3,000円', 28, 130, 200, 40, 'goth', '#ffe08a', { stretch: 1.6 }); for (let k = 0; k < 20; k++) disc(rnd() * 256, 190 + rnd() * 66, 1 + rnd() * 2, '#fff'); },
    // 12 grilled meat
    () => { film('#0e0c0c', 0.94, 0, 0, 256, 256), text('焼肉', 22, 26, 212, 130, 'boku', '#f0401a', { stretch: 1.4 }), text('食べ放題 2,980円', 16, 186, 224, 38, 'goth', '#fff', { stretch: 1.7 }); }, () => { film('#0e0c0c', 0.94, 0, 0, 256, 256), dish('gyudon', 28, 6, 200), text('峠 二階席あります', 24, 208, 208, 32, 'serif', '#ffe2b8', { stretch: 1.7 }); },
    // 13 a lawyer: white letters, small
    () => { text('白樺法律事務所', 14, 112, 228, 34, 'serif', '#f4f4f0', { stretch: 1.6 }), text('5F', 104, 162, 48, 30, 'latinl', '#f4f4f0'); }, () => { text('ご相談 0000-24-0808', 14, 116, 228, 26, 'gothm', '#f4f4f0', { stretch: 1.7 }); },
    // 14 a gym
    () => { fill('#b8d400', 0, 176, 256, 80), text('24h GYM', 20, 188, 216, 54, 'latin', INK, { stretch: 1.6 }); for (let k = 0; k < 3; k++) { const x = 52 + k * 76; g.save(), (g.globalAlpha = 0.92), disc(x, 74, 13, INK), poly([[x - 17, 90], [x + 17, 90], [x + 12, 136], [x + 20, 176], [x + 8, 176], [x, 140], [x - 8, 176], [x - 20, 176], [x - 12, 136]], INK), fill(INK, x - 40, 56, 80, 5), disc(x - 40, 58, 11, INK), disc(x + 40, 58, 11, INK), poly([[x - 17, 92], [x - 32, 60], [x - 25, 58], [x - 8, 92]], INK), poly([[x + 17, 92], [x + 32, 60], [x + 25, 58], [x + 8, 92]], INK), g.restore(); } }, () => { fill('#b8d400', 0, 176, 256, 80), text('入会金 0円', 18, 190, 220, 50, 'goth', INK, { stretch: 1.7 }), text('手ぶらでどうぞ', 34, 120, 188, 34, 'goth', '#b8d400', { stretch: 1.6 }); },
    // 15 Chinese food
    () => { fill('#a80f10', 0, 0, 256, 256), box(10, 10, 236, 236, '#f0b830', 5), text('中国料理', 24, 34, 208, 74, 'serif', '#ffd050', { stretch: 1.5 }), dish('gyoza', 46, 90, 164); }, () => { fill('#a80f10', 0, 0, 256, 256), box(10, 10, 236, 236, '#f0b830', 5), text('紅花閣', 32, 28, 192, 70, 'serif', '#ffd050', { stretch: 1.4 }), text('食べ飲み放題', 26, 130, 204, 40, 'goth', '#fff', { stretch: 1.6 }), text('3,280円', 40, 184, 176, 46, 'goth', '#ffd050', { stretch: 1.5 }); },
    // 16 buys what one has
    () => { fill(RED, 0, 0, 256, 128), text('買取', 26, 14, 204, 100, 'goth', YEL, { stretch: 1.4 }), fill(YEL, 0, 128, 256, 128), text('金・時計・バッグ', 12, 144, 232, 42, 'goth', INK, { stretch: 1.7 }), text('質 まるみ 2F', 36, 202, 184, 36, 'goth', RED, { stretch: 1.6 }); }, () => { fill(YEL, 0, 0, 256, 256), text('高く', 26, 16, 204, 92, 'goth', RED, { stretch: 1.4 }), text('買います', 18, 122, 220, 72, 'goth', RED, { stretch: 1.5 }), text('0000-78-41', 42, 212, 172, 32, 'latin', INK, { stretch: 1.6 }); },
    // 17 a snack bar behind its curtain
    () => { down(256, '#3a1040', '#5c1c58'); for (let k = 0; k < 16; k++) film('#000', 0.12 + 0.1 * (k & 1), k * 16, 0, 8, 256); text('花筏', 52, 70, 152, 80, 'boku', '#ffd8ec', { stretch: 1.3 }), text('スナック', 74, 172, 108, 28, 'maru', '#ffd8ec', { stretch: 1.4 }); }, () => { down(256, '#3a1040', '#5c1c58'); for (let k = 0; k < 16; k++) film('#000', 0.12 + 0.1 * (k & 1), k * 16, 0, 8, 256); },
    // 18 lessons in music and dance
    () => { fill(W0, 0, 190, 256, 66); for (let k = 0; k < 16; k++) fill(INK, k * 16, 190, 1.5, 66), [0, 1, 3, 4, 5].includes(k % 7) && fill(INK, k * 16 + 11, 190, 10, 38); text('音楽教室', 24, 70, 208, 66, 'maru', '#ffffff', { stretch: 1.5 }), text('ピアノ・声楽・ギター', 34, 146, 188, 26, 'maru', '#ffffff', { stretch: 1.6 }); }, () => { fill(W0, 0, 190, 256, 66); for (let k = 0; k < 16; k++) fill(INK, k * 16, 190, 1.5, 66), [0, 1, 3, 4, 5].includes(k % 7) && fill(INK, k * 16 + 11, 190, 10, 38); paper(44, 48, 78, 108, '#f8e0e4', poster('#f8e0e4', '#a83a5a', '発表会', '11.3 日')), paper(136, 52, 78, 108, '#dce8f4', poster('#dce8f4', '#24508a', '無料体験', '3F 受付')); },
    // 19 cheap journeys: posters
    () => { [['#0e5a8a', '#fff', '湖めぐり', '9,800円'], ['#f4e4c0', '#8a3a10', '紅葉', '12,800円'], ['#e8f0f4', '#1a4a7a', '雪見酒', '19,800円']].forEach(([a, b, c, d], k) => paper(8 + k * 82, 20, 76, 108, a, poster(a, b, c, d))), fill(ORG, 0, 156, 256, 74), text('雲鳥旅行社 2F', 14, 170, 228, 46, 'goth', '#fff', { stretch: 1.7 }); }, () => { [['ramen', '#c22a12'], ['curry', '#e8a010'], ['sashimi', '#12304a']].forEach(([k, c], i) => paper(8 + i * 82, 20, 76, 108, c, poster(c, '#fff', ['らーめん', 'カレー', '鮮魚'][i], '館内 1F', k))), fill(ORG, 0, 156, 256, 74), text('格安 航空券', 20, 170, 216, 46, 'goth', '#fff', { stretch: 1.7 }); },
  ];
  const at = (i) => [(i % 8) * 256, Math.floor(i / 8) * 256, 256, 256], put = (i, name, body) => cell('glass', i, ...at(i), { name, bg: 'rgba(0,0,0,0)' }, body);
  G.forEach((body, i) => put(i, 'film', body));
  const word = (from, t, font, c, o = {}) => [...t].forEach((ch, k) => put(from + k, ch, () => text(ch, 34, 34, 188, 188, font, c, { stretch: 1.25, ...o })));
  word(40, '麻雀', 'goth', RED, { line: '#fff', thick: 9 }), word(42, '囲碁', 'boku', '#fbfaf4'), word(44, '整体', 'goth', '#12a05a', { line: '#fff', thick: 8 }), word(46, '餃子', 'boku', ORG);
  word(48, 'カラオケ', 'goth', YEL, { line: RED, thick: 12 }), word(52, '大衆酒場', 'boku', '#fff4dc'), word(56, '中華料理', 'serif', '#e8201a', { line: YEL, thick: 8 }), word(60, '個別指導', 'goth', YEL);

  // the colours multiplied by the alpha, as light (not as the numbers of a picture)
  const lin = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4)), back = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  const pack = (c) => {
    const q = c.getContext('2d'), d = q.getImageData(0, 0, c.width, c.height).data;
    const rgb = document.createElement('canvas'), alpha = document.createElement('canvas');
    rgb.width = alpha.width = c.width, rgb.height = alpha.height = c.height;
    const a = new ImageData(c.width, c.height), b = new ImageData(c.width, c.height);
    for (let i = 0; i < d.length; i += 4) {
      const k = d[i + 3] / 255;
      for (let j = 0; j < 3; j++) (a.data[i + j] = back(lin[d[i + j]] * k)), (b.data[i + j] = d[i + 3]);
      a.data[i + 3] = b.data[i + 3] = 255;
    }
    return rgb.getContext('2d').putImageData(a, 0, 0), alpha.getContext('2d').putImageData(b, 0, 0), [rgb.toDataURL('image/png'), alpha.toDataURL('image/png')];
  };
  const small = document.createElement('canvas');
  small.width = small.height = S / 2;
  const s = small.getContext('2d', { willReadFrequently: true });
  s.imageSmoothingQuality = 'high', s.drawImage(canvas, 0, 0, S / 2, S / 2);
  return { cells: [], big: pack(canvas), small: pack(small) };
};
