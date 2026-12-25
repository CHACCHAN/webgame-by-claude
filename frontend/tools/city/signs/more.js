// The third drawn sheet: 32 more fascias (F, again two for each kind of shop), eight that belong to no shop with a front
// (letting agents, offices, blank ones), and 32 more projecting signs (U).
/* global window */
window.SHEETS.more = () => {
  const K = window.KIT(), { g, rnd, text, fill, disc, poly, box, round, down, arrow, wood, seal, cell } = K;
  const W0 = '#fbfaf5', RED = '#d4000f', YEL = '#ffd800', GRN = '#00843c', BLU = '#00479d', INK = '#161412', CREAM = '#f6eeda';
  /** white with one ink: the plainest sign there is, and the most common */
  const plain = (name, small, ink, font = 'ud', bg = W0, right = '') => (w, h) => { fill(bg, 0, 0, w, h); if (small) text(small, 36, 24, 140, 20, 'ud', ink, { align: 'left' }); text(name, 36, small ? 54 : 34, right ? 320 : 440, small ? 50 : 60, font, ink, { stretch: 1.2, align: right ? 'left' : 'center' }); if (right) text(right, 376, 62, 112, 30, 'latin', ink, { stretch: 1.3 }); };
  const F = [
    ['ヤマビコ商店', (w, h) => { fill('#e9e6da', 0, 0, w, h), fill(RED, 0, 0, w, 10), fill(RED, 0, 118, w, 10); text('酒', 34, 30, 56, 64, 'serif', RED), text('山彦商店', 118, 32, 240, 58, 'serif', INK), text('米・食料品', 384, 36, 100, 20, 'ud', INK), text('0000-02-1412', 384, 74, 100, 16, 'latin', INK); }, 0.9],
    ['まいにちストア', (w, h) => { fill('#0a7a55', 0, 0, w, h), fill(W0, 0, 88, w, 40), text('まいにちストア', 60, 20, 310, 48, 'maru', '#fff'), text('24h', 408, 18, 72, 50, 'latin', YEL), text('ATM・コピー・宅配便', 130, 98, 252, 20, 'ud', '#0a7a55'); }],
    ['くすり しらかば', (w, h) => { fill('#e4007f', 0, 0, w, h), fill('#fff', 0, 86, w, 42); text('ドラッグしらかば', 26, 14, 460, 56, 'goth', '#fff', { stretch: 1.35 }), text('化粧品 最大30%OFF 処方せん', 60, 95, 392, 24, 'goth', '#e4007f'); }],
    ['漢方 もぐさ堂', (w, h) => { fill('#f3ead4', 0, 0, w, h); text('漢方', 40, 30, 96, 66, 'boku', '#6b1f14'), text('もぐさ堂薬局', 166, 36, 270, 50, 'serif', INK), text('相談', 454, 40, 24, 48, 'serif', '#6b1f14', { upright: true }); }, 0.9],
    ['つけ麺 雷神', (w, h) => { fill('#121010', 0, 0, w, h); text('雷神', 34, 8, 210, 112, 'boku', '#fff', { stretch: 1.4 }), text('つけ麺', 268, 26, 116, 50, 'goth', YEL), text('並盛・大盛 同一料金', 268, 90, 206, 18, 'ud', '#fff'), text('850円', 398, 30, 86, 42, 'goth', '#ff4a24', { stretch: 1.5 }); }],
    ['立ち食いそば 水車', (w, h) => { fill('#f7f2e2', 0, 0, w, h), fill('#14233f', 0, 0, w, 6), fill('#14233f', 0, 122, w, 6); text('そば', 30, 22, 112, 84, 'boku', '#14233f'), text('水車', 176, 24, 150, 78, 'serif', INK), text('天ぷら・うどん', 350, 30, 134, 22, 'ud', '#a3130f', { stretch: 1.3 }), text('朝7時から', 350, 76, 134, 22, 'ud', INK, { stretch: 1.3 }); }],
    ['酒場 のんき', (w, h) => { fill(YEL, 0, 0, w, h); text('大衆酒場', 24, 14, 130, 32, 'goth', INK), text('のんき', 22, 52, 134, 60, 'boku', RED), fill(RED, 176, 0, 336, 128), text('生ビール', 192, 14, 134, 42, 'goth', '#fff', { stretch: 1.4 }), text('190円', 334, 8, 160, 60, 'dela', YEL), text('ハイボール 90円  焼鳥 80円', 192, 82, 304, 28, 'goth', '#fff', { stretch: 1.4 }); }, 1.1],
    ['海鮮 大漁丸', (w, h) => { fill('#0d3f86', 0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.5)', g.lineWidth = 3; for (let k = 0; k < 17; k++) g.beginPath(), g.arc(k * 32, 132, 22, Math.PI, 0), g.stroke(), g.beginPath(), g.arc(k * 32, 132, 12, Math.PI, 0), g.stroke(); text('海鮮', 34, 22, 92, 60, 'serif', '#fff'), text('大漁丸', 158, 8, 268, 96, 'boku', '#fff', { stretch: 1.3 }), seal(446, 36, 38, '活魚'); }],
    ['カフェ こもれび', (w, h) => { fill('#efe9dc', 0, 0, w, h); text('こもれび', 160, 28, 192, 44, 'maru', '#4b3a2a'), text('coffee  sandwich  wifi', 166, 92, 180, 15, 'latinl', '#7a6a58'); }, 0.9],
    ['紅茶 花筏', (w, h) => { fill('#213a33', 0, 0, w, h); text('花筏', 150, 26, 130, 66, 'serifm', '#fff2cf'), text('紅茶と焼菓子', 316, 48, 130, 22, 'serifm', '#fff2cf'); }, 0.85, 'letters'],
    ['婦人靴 すずらん', plain('婦人靴 すずらん', '', '#3a3a3a', 'serifm', '#f8f6f1'), 0.9],
    ['かばん 灯台', (w, h) => { fill('#202226', 0, 0, w, h); text('TOUDAI', 146, 38, 220, 42, 'latinl', '#fff'), text('かばん・革小物', 196, 94, 120, 14, 'udr', '#e4e0d8'); }, 0.9, 'letters'],
    ['まんが 夜長', (w, h) => { fill(YEL, 0, 0, w, h); text('まんが喫茶', 22, 14, 250, 44, 'goth', '#143a9c', { stretch: 1.4 }), text('夜長', 296, 10, 196, 58, 'dela', RED, { stretch: 1.5 }), fill('#143a9c', 0, 74, w, 54), text('3時間 980円  ナイト 1,500円', 24, 85, 464, 32, 'goth', '#fff', { stretch: 1.5 }); }, 1.05],
    ['本 灯台書林', (w, h) => { fill('#14233f', 0, 0, w, h); text('灯台書林', 128, 32, 230, 58, 'serif', '#fff'), text('BOOKS', 390, 50, 84, 24, 'latinl', '#fff'); }, 0.95, 'letters'],
    ['ヘアサロン 月の舟', (w, h) => { fill('#e9e6e1', 0, 0, w, h); text('TSUKI NO FUNE', 132, 40, 248, 26, 'latinl', '#2a2a2a', { stretch: 1.05 }), text('カット 4,400円〜 当日予約可', 150, 88, 212, 16, 'udr', '#5a5a5a', { stretch: 1.4 }); }, 0.9],
    ['ネイル 花びら', (w, h) => { fill('#fbe9ef', 0, 0, w, h); text('ネイル まつげ', 36, 44, 176, 34, 'maru', '#b23a78', { stretch: 1.3 }), text('花びら', 250, 28, 150, 62, 'decol', '#8c2f58'), text('3F', 430, 44, 48, 38, 'latin', '#b23a78'); }],
    ['山鳴り信用組合', (w, h) => { fill('#0a6b3c', 0, 0, w, h); poly([[44, 92], [74, 34], [104, 92]], '#fff'), poly([[72, 92], [92, 56], [112, 92]], '#9fd6b4'); text('山鳴り信用組合', 136, 38, 330, 50, 'ud', '#fff', { stretch: 1.15 }); }],
    ['両替 EXCHANGE', (w, h) => { fill('#fff', 0, 0, w, h), fill('#d4000f', 0, 0, 178, h); text('両替', 26, 26, 126, 76, 'goth', '#fff'), text('外貨 高価買取', 200, 22, 290, 38, 'goth', INK, { stretch: 1.3 }), text('EXCHANGE  US$ € 元 ₩', 200, 78, 290, 26, 'latin', '#0b49a6', { stretch: 1.4 }); }, 1],
    ['フラワー みずたま', plain('みずたま生花店', '花束・スタンド花', '#1f6b3a', 'maru', '#fdfdf8', '0000-83-15'), 1],
    ['盆栽と花 苔', (w, h) => { wood(w, h, '#8a6a44', '#755634'); text('苔', 70, 22, 78, 80, 'boku', '#fff8e4'), text('花と盆栽', 190, 48, 150, 36, 'serifm', '#fff8e4'); }, 0.5, 'panel'],
    ['ベーカリー 朝日', (w, h) => { fill('#f8efd8', 0, 0, w, h); g.strokeStyle = '#8c4a1c', g.lineWidth = 5; for (let k = 0; k < 5; k++) g.beginPath(), g.arc(84, 92, 40, Math.PI + 0.2 + k * 0.55, Math.PI + 0.5 + k * 0.55), g.stroke(); disc(84, 92, 24, '#d98a2e'), fill('#f8efd8', 40, 92, 90, 36); text('あさひベーカリー', 146, 38, 310, 44, 'maru', '#8c4a1c'); }],
    ['甘味 小雪', (w, h) => { fill('#5a1a2a', 0, 0, w, h); text('甘味処', 92, 46, 116, 34, 'serifm', '#ffe9d6'), text('小雪', 246, 24, 140, 74, 'boku', '#ffe9d6'); }, 0.85, 'letters'],
    ['スマホ修理 いなずま', (w, h) => { fill('#fff', 0, 0, w, h), fill('#0068b7', 0, 80, w, 48); text('スマホ修理', 24, 14, 270, 52, 'goth', '#0068b7', { stretch: 1.3 }), text('即日30分', 320, 14, 168, 52, 'goth', RED, { stretch: 1.4 }), text('画面割れ・バッテリー・水没 ご相談ください', 24, 92, 464, 24, 'goth', '#fff', { stretch: 1.5 }); }, 1.05],
    ['中古 まわる盤', (w, h) => { fill(YEL, 0, 0, w, h), fill(INK, 0, 0, 150, h); disc(74, 64, 46, '#333'), disc(74, 64, 16, RED), disc(74, 64, 4, INK); text('中古レコード・CD', 172, 18, 316, 36, 'goth', INK, { stretch: 1.4 }), text('高く買います', 172, 66, 316, 46, 'goth', RED, { stretch: 1.4 }); }],
    ['アミューズメント ななつ', (w, h) => { fill('#fff', 0, 0, w, h), fill('#e60012', 0, 0, 128, h), fill('#ffd800', 128, 0, 128, h), fill('#00a0e9', 256, 0, 128, h), fill('#e4007f', 384, 0, 128, h); ['ゲ', 'ー', 'ム', '館'].forEach((c, k) => text(c, 24 + 128 * k, 22, 80, 84, 'goth', k === 1 ? INK : '#fff')); }, 1.15],
    ['ダーツ 三本の矢', (w, h) => { fill('#0b0c10', 0, 0, w, h); text('DARTS', 40, 30, 190, 66, 'latinl', '#ff4a4a', { line: '#ff4a4a', thick: 3, hollow: true }), text('三本の矢', 262, 38, 210, 48, 'maru', '#9ff0ff', { line: '#9ff0ff', thick: 2.6, hollow: true }); }, 1.1, 'neon'],
    ['スロット 朧', (w, h) => { fill('#170405', 0, 0, w, h); for (let k = 0; k < 32; k++) disc(8 + k * 16, 8, 4, '#ffe08a'), disc(8 + k * 16, 120, 4, '#ffe08a'); text('SLOT', 34, 32, 170, 66, 'latin', '#ffd23a'), text('朧会館', 232, 24, 250, 82, 'goth', '#ff3a24', { stretch: 1.3 }); }, 1.25, 'letters'],
    ['本日開店 led', (w, h) => { fill('#050505', 0, 0, w, h); text('本日新台入替 夕方五時開店', 14, 30, 484, 66, 'dot', '#ff3a14', { stretch: 1.6 }); }, 1.2, 'led'],
    ['カラオケ 七色', (w, h) => { fill('#17479e', 0, 0, w, h); text('カラオケ七色', 24, 14, 464, 66, 'goth', '#fff', { stretch: 1.4 }), fill(YEL, 0, 94, w, 34), text('朝まで歌い放題 1,980円', 90, 100, 332, 23, 'goth', '#17479e', { stretch: 1.4 }); }, 1.05],
    ['旅館 霧降', (w, h) => { fill('#161413', 0, 0, w, h); text('霧降', 180, 18, 152, 84, 'boku', '#ffeccb'), text('個室 会席', 366, 54, 88, 18, 'serifm', '#d8c4a0'); }, 0.8, 'letters'],
    ['ひなたビル', (w, h) => { fill('#cfcac0', 0, 0, w, h); text('ひなたビル', 150, 46, 212, 38, 'serif', '#33302a'); }, 0, 'plate'],
    ['東風第二ビル', (w, h) => { fill('#55524c', 0, 0, w, h); text('東風第二ビル', 140, 46, 232, 36, 'gothm', '#e8e4da'); }, 0, 'plate'],
    // ---- whoever hangs a long sign between the storeys
    ['空室あり', (w, h) => { fill(YEL, 0, 0, w, h); text('テナント募集', 24, 16, 300, 58, 'goth', RED, { stretch: 1.4 }), text('2F 38坪', 346, 20, 142, 48, 'goth', INK, { stretch: 1.4 }), fill('#0a6b3c', 0, 86, w, 42), text('朧不動産  0000-19-4646', 60, 94, 392, 26, 'ud', '#fff'); }, 0, 'plate'],
    ['', (w, h) => { fill('#f7f5ee', 0, 0, w, h); }, 0.9],
    ['質 ブランド買取', (w, h) => { fill(W0, 0, 0, w, h); disc(64, 64, 48, '#0b49a6'), text('質', 36, 34, 56, 60, 'serif', '#fff'), text('ブランド・時計・金 高価買取', 132, 20, 356, 40, 'goth', '#0b49a6', { stretch: 1.4 }), text('まるみ質店  0000-78-41', 132, 78, 356, 30, 'ud', INK, { align: 'left' }); }],
    ['歯科 内科', (w, h) => { fill('#fff', 0, 0, w, h), fill('#0b8a8f', 0, 112, w, 16); text('朧クリニック', 30, 26, 260, 54, 'ud', '#0b8a8f'), text('内科・皮膚科・歯科', 316, 28, 172, 22, 'ud', '#333', { stretch: 1.3 }), text('5F  0000-62-1881', 316, 66, 172, 22, 'latin', '#0b8a8f'); }],
    ['貸会議室', (w, h) => { fill('#17479e', 0, 0, w, h); text('貸会議室', 30, 30, 220, 62, 'ud', '#fff'), text('8名〜120名 1時間から', 282, 28, 206, 24, 'ud', '#fff', { stretch: 1.4 }), text('0000-30-7070', 282, 72, 206, 28, 'latin', '#fff'); }, 0.9],
    ['予備校', (w, h) => { fill('#c4141c', 0, 0, w, h); text('峠予備校', 28, 24, 280, 76, 'serif', '#fff'), text('新宿本校', 336, 26, 150, 36, 'ud', '#fff'), text('0000-15-1515', 336, 76, 150, 22, 'latin', '#fff'); }],
    ['英会話', (w, h) => { fill('#fff', 0, 0, w, h); text('はなそう英会話', 28, 32, 316, 56, 'maru', '#0b63b8', { stretch: 1.2 }), round(366, 28, 122, 70, 10, '#ff7a00'), text('無料体験', 376, 46, 102, 34, 'goth', '#fff', { stretch: 1.3 }); }],
    ['', (w, h) => { fill('#e9e4d2', 0, 0, w, h); }, 0.7],
  ];
  F.forEach(([name, body, lit, make], i) => cell('F', i, (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, { name, lit, make }, body));

  /** a column of letters over a foot with a second ground */
  const col = (big, font, fg, bg, foot, lines, { make } = {}) => (w, h) => {
    void make;
    fill(bg, 0, 0, w, h);
    const f = lines.length ? 40 + 30 * lines.length : 0;
    text(big, 18, 14, 92, h - f - 26, font, fg, { upright: true, stretch: 1.35 });
    if (!lines.length) return;
    fill(foot[0], 0, h - f, w, f), lines.forEach((t, k) => text(t, 12, h - f + 14 + k * ((f - 20) / lines.length), 104, (f - 20) / lines.length - 10, /^[\x00-\x7f]+$/.test(t) ? 'latin' : 'goth', foot[1], { stretch: 1.4 }));
  };
  const U = [
    ['酒場', col('大衆酒場', 'goth', RED, W0, [RED, '#fff'], ['生190円', '昼から営業'])], ['居酒屋 のんき', col('居酒屋', 'boku', '#fff', '#a5120f', [W0, '#a5120f'], ['B1 のんき'])], ['焼鳥', col('焼鳥', 'boku', INK, '#f8efdc', ['#a5120f', '#fff'], ['一本80円', '炭まる'])], ['個室 隠れ里', col('全室個室', 'serif', '#ffe6b0', '#171310', ['#171310', '#ffe6b0'], ['隠れ里 7F']), 0.85, 'letters'],
    ['もつ鍋', col('もつ鍋', 'boku', RED, W0, [INK, '#fff'], ['ぐつぐつ', '3F'])], ['中国料理', col('中国料理', 'serif', RED, YEL, [RED, YEL], ['紅花閣 2F'])], ['焼肉 食べ放題', col('食べ放題', 'goth', '#fff', '#111010', [RED, '#fff'], ['焼肉', '2,980円'])], ['うなぎ', col('うなぎ', 'boku', INK, W0, [W0, '#7a1a12'], ['松風'])],
    ['カラオケ', col('カラオケ', 'goth', '#fff', '#17479e', [YEL, '#17479e'], ['七色 7F', '24H'])], ['ダーツ', (w, h) => { fill('#0b0c10', 0, 0, w, h); disc(64, 74, 46, '#e8e4da'), disc(64, 74, 38, '#1a1a1a'), disc(64, 74, 22, '#e8e4da'), disc(64, 74, 8, RED); text('ダーツ', 24, 136, 80, 170, 'goth', '#fff', { upright: true }), text('5F', 38, 326, 52, 38, 'latin', '#ff4a4a'); }], ['立ち飲み ちょい', col('立ち飲み', 'maru', '#fff', '#e4007f', ['#fff', '#e4007f'], ['ちょい 4F']), 1.1], ['スナック', col('スナック', 'mincho', '#5a1470', '#f7eef8', ['#5a1470', '#fff'], ['花筏', '4F'])],
    ['クラブ 胡蝶', col('胡蝶', 'serifm', '#ffe6f2', '#2a0a20', ['#2a0a20', '#ffe6f2'], ['CLUB', '6F']), 0.9, 'letters'], ['観光案内所', col('観光案内所', 'goth', RED, YEL, [YEL, INK], ['無料']), 1.1], ['そば 水車', col('立食そば', 'goth', '#fff', '#0b7a3c', [YEL, '#0b7a3c'], ['24H'])], ['ネットカフェ', col('ネット喫茶', 'goth', '#143a9c', W0, ['#143a9c', '#fff'], ['夜長', '8F 24H'])],
    ['薬', (w, h) => { fill(W0, 0, 0, w, h); text('薬', 14, 16, 100, 104, 'goth', GRN), fill(GRN, 0, 138, w, 160), text('処方せん', 40, 146, 48, 144, 'goth', '#fff', { upright: true }), text('朧堂薬局', 14, 318, 100, 24, 'ud', GRN), text('9:00〜21:00', 14, 352, 100, 16, 'latin', INK); }], ['皮膚科', col('皮膚科', 'ud', '#0b8a8f', W0, ['#0b8a8f', '#fff'], ['3F 女医'])], ['内科', col('内科小児科', 'ud', '#17479e', W0, ['#17479e', '#fff'], ['あおぞら', '3F'])], ['動物病院', col('動物病院', 'maru', '#2f7a3b', W0, ['#e8641b', '#fff'], ['しっぽ'])],
    ['ホテル', col('ホテル', 'serifm', '#fff', '#5a2a4a', ['#5a2a4a', '#ffd9ec'], ['和室', '洋室']), 0.9], ['旅館', col('ビジネス旅館', 'serif', '#14233f', W0, ['#14233f', '#fff'], ['空室有'])], ['美容室', col('美容室', 'serifm', '#4a3a34', '#f6f2ec', ['#4a3a34', '#fff'], ['3F'])], ['床屋', (w, h) => { fill(W0, 0, 0, w, h); for (let k = -4; k < 22; k++) { g.save(), g.beginPath(), g.rect(20, 14, 88, 200), g.clip(), g.translate(20, 14 + k * 22), g.transform(1, -0.5, 0, 1, 0, 40), fill(['#c8202c', '#ffffff', '#1c4fa3', '#ffffff'][((k % 4) + 4) % 4], 0, 0, 88, 22), g.restore(); } text('理容', 24, 232, 80, 110, 'goth', '#1c4fa3', { upright: true }), text('2F', 44, 352, 40, 22, 'latin', '#c8202c'); }],
    ['日本語学校', col('日本語学校', 'ud', '#0a4ea2', W0, ['#0a4ea2', '#fff'], ['つばめ', '6F'])], ['囲碁', col('囲碁', 'boku', INK, '#efe2c0', [INK, '#fff'], ['天元 5F'])], ['占い', col('占い', 'maru', '#ffe9a8', '#30165c', ['#30165c', '#fff'], ['星詠み 3F']), 0.9], ['コインロッカー', col('ロッカー', 'goth', INK, YEL, [INK, YEL], ['COIN', '24H'])],
    ['白', (w, h) => { fill('#f8f6ef', 0, 0, w, h); }, 0.9], ['空', (w, h) => { fill('#f8f6ef', 0, 0, w, h); text('テナント募集', 26, 20, 76, 270, 'ud', '#2a2a2a', { upright: true }), text('0000-19-46', 12, 320, 104, 24, 'latin', RED); }, 0.4], ['クラブ led', (w, h) => { fill('#040404', 0, 0, w, h); text('営業中', 20, 20, 88, 220, 'dot', '#ff3a14', { upright: true }), text('3F→', 20, 270, 88, 60, 'dot', '#3aff5a'); }, 1.2, 'led'], ['P', (w, h) => { fill('#0b49a6', 0, 0, w, h); text('P', 24, 18, 80, 96, 'latin', '#fff'), fill(YEL, 0, 134, w, 104), text('空', 28, 144, 72, 84, 'goth', '#0b7a3c'), text('30分', 14, 254, 100, 34, 'goth', '#fff'), text('400円', 10, 300, 108, 50, 'goth', '#fff', { stretch: 1.4 }); }],
  ];
  U.forEach(([name, body, lit, make], i) => cell('U', i, (i % 16) * 128, 1280 + Math.floor(i / 16) * 384, 128, 384, { name, lit, make }, body));
  void rnd, void box, void down, void arrow, void BLU, void CREAM;
  return K.done();
};
