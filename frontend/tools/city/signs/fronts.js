// The first sheet: 32 fascias (H, two for each kind of shop in the order of the rooms' picture), 16 projecting signs (V),
// four roof boards (W), and what stands at the kerb without a light of its own: the traffic signs (R), the discs over
// a hydrant and a bus stop (K), timetables (T), the advertisements on poles (A, E).
// Every shop, bank and drink is invented; telephone numbers begin with 0000, which no exchange has.
/* global window */
window.SHEETS.signs = () => {
  const K = window.KIT(), { g, rnd, text, fill, disc, poly, box, round, down, arrow, wood, seal, cell } = K;
  const W0 = '#fbfaf5', RED = '#d4000f', YEL = '#ffd800', GRN = '#00843c', BLU = '#00479d', INK = '#161412', CREAM = '#f6eeda', NAVY = '#14233f';

  // ---- fascias, 512 × 128. A sign wider than its cell runs on in the colour of the cell's sides: nothing but bands within 12 px of them
  const H = [
    // a convenience store: bands the whole length, the name small and plain
    ['まちかどマート', (w, h) => { fill(W0, 0, 0, w, h), fill('#e8641b', 0, 84, w, 14), fill(GRN, 0, 98, w, 30), fill(GRN, 0, 0, w, 8); text('まちかどマート', 92, 24, 270, 44, 'round', GRN, { stretch: 1.1 }), text('24', 386, 20, 52, 50, 'latin', '#e8641b'); }],
    ['コンビニ ほしぞら', (w, h) => { fill(W0, 0, 0, w, h), fill('#0d3f8f', 0, 0, w, 82), fill('#f3c51c', 0, 82, w, 10), g.fillStyle = '#fff', g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? 11 : 26; g.lineTo(108 + Math.cos(a) * q, 41 + Math.sin(a) * q); } g.fill(); text('ほしぞら', 150, 16, 220, 50, 'pop', '#fff'), text('お酒・たばこ', 170, 101, 170, 17, 'ud', '#0d3f8f'); }],
    // chemists: a shout in red on yellow, the list of what there is under it
    ['ドラッグ 山鳴り', (w, h) => { fill(YEL, 0, 0, w, h), fill(RED, 0, 92, w, 36); text('ドラッグ', 26, 26, 120, 40, 'goth', INK, { stretch: 1.4 }), text('山鳴り', 160, 8, 318, 76, 'dela', RED, { line: W0, thick: 8, stretch: 1.6 }), text('くすり・化粧品・日用品・食品・お酒', 40, 99, 432, 21, 'ud', '#fff'); }],
    ['くすりの朧堂', (w, h) => { fill(W0, 0, 0, w, h), fill(GRN, 0, 0, w, 12), fill(GRN, 0, 116, w, 12); round(24, 32, 64, 64, 6, GRN), fill('#fff', 48, 40, 16, 48), fill('#fff', 32, 56, 48, 16); text('くすりの朧堂', 108, 28, 272, 54, 'goth', GRN, { stretch: 1.2 }), text('処方せん受付', 396, 34, 92, 20, 'ud', '#fff', { line: '#c4161c', thick: 9 }), text('TEL 0000-32-1189', 392, 72, 100, 14, 'udr', '#333', { stretch: 1.5 }); }],
    // ramen: brush on red; plain on yellow
    ['らーめん 雷鳥', (w, h) => { fill('#b80f12', 0, 0, w, h); text('らーめん', 30, 40, 128, 48, 'yusei', '#fff3d2', { stretch: 1.4 }), text('雷鳥', 186, 8, 250, 112, 'boku', '#fff', { stretch: 1.4 }), seal(452, 74, 34, '自慢'), text('濃厚鶏白湯', 34, 98, 118, 16, 'ud', YEL); }],
    ['中華そば 峠一番', (w, h) => { fill(YEL, 0, 0, w, h), fill('#c4100c', 0, 0, w, 16), fill('#c4100c', 0, 112, w, 16); text('中華そば', 26, 34, 116, 34, 'serif', INK, { stretch: 1.2 }), text('餃子・定食', 28, 80, 112, 20, 'goth', '#c4100c'), text('峠一番', 164, 24, 320, 80, 'potta', '#c4100c', { stretch: 1.4 }); }],
    // a tavern: a painted board under lamps; a black box with a brushed name
    ['大衆酒場 三日月', (w, h) => { wood(w, h, '#5d3a20', '#3f2412'); text('大衆酒場', 34, 26, 116, 30, 'antique', '#f5e3bd'), text('昭和四十八年創業', 34, 78, 118, 18, 'antique', '#d9c092', { stretch: 1.4 }), text('三日月', 180, 14, 300, 100, 'boku', '#fff3d8', { stretch: 1.3 }); }, 0.6, 'panel'],
    ['炭火やきとり 灯り', (w, h) => { fill('#0f0c0a', 0, 0, w, h); text('灯り', 42, 12, 180, 104, 'boku', '#fff6e2', { stretch: 1.4 }), text('炭火やきとり', 254, 30, 220, 34, 'antique', '#ff9a3a'), text('二階 三階 個室あります', 256, 80, 214, 18, 'antique', '#e8d6b8', { stretch: 1.4 }), seal(228, 82, 26, '炭'); }, 0.8],
    // coffee: set small in the middle, letters that stand on the board
    ['喫茶 霧降', (w, h) => { wood(w, h, '#46291a', '#331b0f'); text('喫茶', 84, 44, 76, 36, 'mincho', '#ffe9b8'), text('霧降', 194, 26, 158, 66, 'serif', '#ffe9b8'), text('COFFEE & LUNCH', 382, 54, 100, 16, 'latinl', '#f2d79c'); }, 0.9, 'letters'],
    ['珈琲 夜想', (w, h) => { fill('#12201c', 0, 0, w, h); text('珈琲', 92, 38, 96, 46, 'tokumin', '#fff0cc'), text('夜想', 224, 30, 128, 60, 'tokumin', '#fff0cc'), text('自家焙煎', 380, 42, 78, 18, 'serifm', '#e6cf9c'), text('SINCE 1971', 380, 70, 78, 12, 'latinl', '#e6cf9c', { stretch: 1.4 }); }, 0.9, 'letters'],
    // clothes: hardly anything on it
    ['すずかけ洋品店', (w, h) => { fill('#f4f3ef', 0, 0, w, h); text('すずかけ洋品店', 128, 44, 256, 32, 'serifm', '#23211f', { stretch: 1.05 }), text('婦人服 紳士服 お直し', 176, 92, 160, 13, 'udr', '#5a5650'); }],
    ['古着 こだま', (w, h) => { fill('#1b1b1c', 0, 0, w, h); text('古着', 70, 36, 92, 52, 'rock', '#f4f0e4'), text('こだま', 194, 30, 210, 64, 'rock', '#f4f0e4'), text('買取', 426, 48, 52, 28, 'goth', '#e8b21c'); }, 0.95, 'letters'],
    ['文月堂書店', (w, h) => { fill('#1b5a3c', 0, 0, w, h); text('文月堂書店', 100, 30, 268, 62, 'serif', '#fff', { stretch: 1.1 }), text('本 雑誌 文具', 390, 62, 92, 18, 'ud', '#fff'), text('B1〜3F', 390, 34, 60, 18, 'latin', '#ffe28a'); }],
    ['古書 山彦', (w, h) => { wood(w, h, '#cdb98c', '#b9a274'); text('古書', 60, 36, 90, 56, 'tokumin', '#2a1a0d'), text('山彦', 190, 12, 210, 104, 'boku', '#1c1008', { stretch: 1.4 }), text('高価買入', 424, 34, 24, 66, 'serif', '#8c1a12', { upright: true }); }, 0.45, 'panel'],
    ['美容室 しののめ', (w, h) => { fill('#faf7f4', 0, 0, w, h); text('しののめ', 156, 34, 200, 42, 'maru', '#6b5a52', { stretch: 1.1 }), text('hair & make', 206, 90, 100, 14, 'latinl', '#9a8a80'), text('2F', 446, 48, 34, 28, 'latin', '#b08a7a'); }],
    ['理容 あさひ', (w, h) => { fill(W0, 0, 0, w, h), fill('#1c4fa3', 0, 0, w, 7), fill('#c8202c', 0, 121, w, 7); text('理容', 48, 36, 104, 56, 'goth', '#1c4fa3'), text('あさひ', 178, 28, 200, 70, 'maru', '#c8202c'), text('総合調髪', 398, 32, 90, 18, 'ud', '#333'), text('¥3,800', 398, 62, 90, 26, 'latin', '#c8202c'); }],
    ['つきみ信用金庫', (w, h) => { fill(W0, 0, 0, w, h), fill('#17479e', 0, 106, w, 22); disc(78, 54, 30, '#17479e'), disc(90, 47, 25, W0); text('つきみ信用金庫', 128, 30, 330, 48, 'ud', '#17479e', { stretch: 1.1 }); }],
    ['ひなた銀行', (w, h) => { fill('#b9121f', 0, 0, w, h); disc(74, 64, 26, '#fff'), disc(74, 64, 13, '#b9121f'); text('ひなた銀行', 118, 36, 242, 56, 'ud', '#fff', { stretch: 1.1 }), text('ATM', 410, 40, 66, 24, 'latin', '#fff'), text('7:00〜23:00', 398, 76, 88, 14, 'latinl', '#fff'); }],
    ['花の店 つぼみ', (w, h) => { fill('#fdfcf6', 0, 0, w, h); for (const [x, y, c] of [[52, 46, '#e4678c'], [80, 74, '#f0a93a'], [48, 86, '#c94f7c']]) { for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; disc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 7.5, c); } disc(x, y, 4, '#fff3b0'); } text('花の店', 116, 44, 92, 36, 'maru', '#3f7a43'), text('つぼみ', 230, 28, 180, 66, 'yusei', '#d1456f'), text('お祝い・お供え', 420, 56, 74, 15, 'udr', '#3f5a43', { stretch: 1.5 }); }],
    ['生花 はなの木', (w, h) => { fill('#2a5a35', 0, 0, w, h); text('生花', 56, 40, 84, 46, 'serif', '#f6f0d0'), text('はなの木', 168, 32, 250, 62, 'maru', '#fff'), text('0000-87-83', 424, 58, 72, 14, 'latinl', '#e4f0d4'); }],
    ['パン工房 こむぎ野', (w, h) => { wood(w, h, '#b98a55', '#a87842'); text('こむぎ野', 150, 28, 220, 56, 'maru', '#fff8e6'), text('石窯パン工房', 184, 94, 150, 17, 'maru', '#3a2010'); }, 0.55, 'panel'],
    ['洋菓子 白樺', (w, h) => { fill('#f8f3e6', 0, 0, w, h), fill('#1d3e5e', 0, 112, w, 4); text('洋菓子', 104, 44, 92, 34, 'serifm', '#7b2d2d'), text('白樺', 226, 24, 170, 68, 'decol', '#1d3e5e', { stretch: 1.3 }); }],
    // cameras, wireless: everything at once
    ['カメラ・時計 ひかり堂', (w, h) => { fill(RED, 0, 0, w, h), fill(YEL, 0, 88, w, 40); text('カメラのひかり堂', 22, 10, 468, 70, 'dela', '#fff', { stretch: 1.6 }), text('買取・下取り・修理 即日', 40, 96, 262, 24, 'goth', RED), text('0000-41-0888', 322, 97, 168, 22, 'latin', INK, { stretch: 1.4 }); }],
    ['でんき館 いなずま', (w, h) => { fill(YEL, 0, 0, w, h), poly([[62, 12], [26, 70], [52, 70], [40, 116], [92, 50], [62, 50], [82, 12]], '#d4000f'); text('いなずまでんき', 112, 16, 376, 62, 'goth', '#0c2f86', { stretch: 1.35 }), fill('#0c2f86', 0, 90, w, 38), text('テレビ・エアコン・スマホ・ゲーム 高価買取', 112, 98, 376, 22, 'ud', '#fff', { stretch: 1.4 }); }],
    ['ゲームセンター 銀河', (w, h) => { fill('#0a0d2a', 0, 0, w, h); text('銀河', 52, 16, 176, 96, 'dela', '#fff', { stretch: 1.3 }), text('ゲームセンター', 256, 28, 216, 34, 'goth', '#7fe6ff'), text('B1〜4F メダル・プリクラ', 258, 82, 212, 20, 'goth', '#ff9ae0', { stretch: 1.4 }); }, 1.15, 'letters'],
    ['あそび場 こうもり', (w, h) => { fill('#0b0a0e', 0, 0, w, h); box(20, 14, w - 40, h - 28, '#ff2f6a', 3.5); text('こうもり', 44, 34, 250, 60, 'maru', '#ffd23a', { line: '#ffd23a', thick: 3.5, hollow: true }), text('BAR & DARTS', 324, 40, 146, 22, 'latinl', '#59e0ff', { line: '#59e0ff', thick: 2, hollow: true }), text('地下一階', 336, 78, 122, 20, 'maru', '#ff7ab8', { line: '#ff7ab8', thick: 1.8, hollow: true }); }, 1.1, 'neon'],
    ['パーラー 満天', (w, h) => { down(w, h, '#e8180c', '#b00508'); for (let k = 0; k < 32; k++) disc(8 + k * 16, 9, 4.5, k % 2 ? '#fff6c0' : '#ffd23a'), disc(8 + k * 16, h - 9, 4.5, k % 2 ? '#fff6c0' : '#ffd23a'); text('パーラー', 30, 42, 136, 44, 'goth', '#ffe98a', { stretch: 1.3 }), text('満天', 192, 22, 294, 84, 'dela', '#fff', { line: '#6a0204', thick: 9, stretch: 1.7 }); }, 1.3],
    ['遊技場 日の出', (w, h) => { fill('#ffd21c', 0, 0, w, h), disc(92, 128, 54, '#e02a14'); for (let k = 0; k < 7; k++) { const a = Math.PI + (k / 6) * Math.PI; g.strokeStyle = '#e02a14', g.lineWidth = 8, g.beginPath(), g.moveTo(92 + Math.cos(a) * 64, 128 + Math.sin(a) * 64), g.lineTo(92 + Math.cos(a) * 92, 128 + Math.sin(a) * 92), g.stroke(); } text('日の出', 206, 18, 196, 92, 'serif', '#c81a10'), text('新台入替', 428, 20, 32, 88, 'goth', INK, { upright: true }); }, 1.25],
    ['カラオケ うたげ', (w, h) => { fill('#e01f6b', 0, 0, w, h); text('カラオケ', 24, 18, 262, 62, 'goth', '#fff', { stretch: 1.3 }), text('うたげ', 314, 22, 176, 56, 'dela', '#ffe94a'), fill('#fff', 0, 92, w, 36), text('30分 80円〜 フリータイム 飲み放題', 48, 99, 416, 22, 'goth', '#c4104f', { stretch: 1.4 }); }, 1.05],
    ['ホテル 夕凪', (w, h) => { fill('#2a2420', 0, 0, w, h); text('夕凪', 186, 24, 140, 58, 'serifm', '#ffe6b0'), text('HOTEL YUNAGI', 186, 94, 140, 13, 'latinl', '#ffe6b0'); }, 0.85, 'letters'],
    ['第三朧ビル', (w, h) => { fill('#8f8c86', 0, 0, w, h); text('第三朧ビル', 132, 42, 248, 44, 'ud', '#26241f', { stretch: 1.05 }); }, 0, 'plate'],
    ['霧島ビルヂング', (w, h) => { fill('#3a3936', 0, 0, w, h); text('霧島ビルヂング', 110, 44, 292, 40, 'serifm', '#d8cfb8'); }, 0, 'plate'],
  ];
  H.forEach(([name, body, lit, make], i) => cell('H', i, (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, { name, lit, make }, body));

  // ---- projecting signs, 128 × 384, read downwards
  const V = [
    ['居酒屋 月あかり', (w, h) => { fill('#fbf7ec', 0, 0, w, h), fill('#a5120f', 0, 0, w, 92); text('酒', 34, 14, 60, 62, 'boku', '#fff'), text('居酒屋', 26, 104, 76, 200, 'boku', INK, { upright: true }), text('月あかり', 20, 318, 88, 22, 'serif', '#a5120f'), text('B1F', 40, 350, 48, 22, 'latin', '#a5120f'); }],
    ['焼肉 峠', (w, h) => { fill('#0f0b0a', 0, 0, w, h); text('焼肉', 16, 22, 96, 210, 'boku', '#ff5a2a', { upright: true, stretch: 1.4 }), text('峠', 34, 250, 60, 60, 'boku', '#fff'), text('食べ放題', 18, 334, 92, 24, 'goth', YEL); }],
    ['カラオケ うたげ', (w, h) => { fill('#e01f6b', 0, 0, w, h); text('カラオケ', 18, 12, 92, 250, 'goth', '#fff', { upright: true, stretch: 1.4 }), fill('#fff', 0, 274, w, 110), text('30分', 14, 286, 100, 30, 'goth', '#c4104f'), text('80円', 12, 324, 104, 46, 'dela', '#c4104f'); }],
    ['麻雀 東風', (w, h) => { fill(W0, 0, 0, w, h); text('麻雀', 16, 16, 96, 190, 'goth', GRN, { upright: true, stretch: 1.2 }), fill(GRN, 0, 222, w, 162), text('東風', 30, 234, 68, 102, 'serif', '#fff', { upright: true }), text('3F', 42, 346, 44, 28, 'latin', YEL); }],
    ['サウナ 湯けむり', (w, h) => { fill('#0f3f8a', 0, 0, w, h); text('サウナ', 18, 16, 92, 200, 'goth', '#fff', { upright: true, stretch: 1.3 }), text('カプセル', 14, 232, 100, 26, 'goth', '#ffcf3a'), text('24時間', 14, 268, 100, 28, 'goth', '#fff'), fill('#fff', 0, 316, w, 68), text('湯けむり', 12, 332, 104, 34, 'maru', '#0f3f8a'); }],
    ['ホテル 夕凪', (w, h) => { fill('#f8f4ea', 0, 0, w, h); g.save(), g.translate(64, 30), g.rotate(Math.PI / 2), text('HOTEL', 0, -36, 190, 72, 'latin', '#2a2a44'), g.restore(); text('夕凪', 30, 238, 68, 104, 'serifm', '#2a2a44', { upright: true }), text('空室', 40, 352, 48, 20, 'ud', '#b3201a'); }],
    ['質 まるみ', (w, h) => { fill(W0, 0, 0, w, h); disc(64, 74, 54, '#c4131b'), text('質', 30, 38, 68, 72, 'serif', '#fff'), text('まるみ', 28, 146, 72, 170, 'serif', INK, { upright: true }), text('ブランド買取', 10, 330, 108, 18, 'goth', '#c4131b', { stretch: 1.5 }), text('0000-78-41', 12, 356, 104, 15, 'latin', INK); }],
    ['整体 ほぐし庵', (w, h) => { fill('#f4f7ea', 0, 0, w, h); text('整体', 18, 14, 92, 176, 'maru', '#2f7a3b', { upright: true }), text('肩こり 腰痛', 12, 204, 104, 20, 'ud', '#5a4a30'), fill('#2f7a3b', 0, 238, w, 90), text('60分', 14, 248, 100, 26, 'goth', '#fff'), text('2,980円', 10, 284, 108, 34, 'goth', '#ffe94a', { stretch: 1.4 }), text('4F ほぐし庵', 12, 344, 104, 20, 'ud', '#2f7a3b'); }],
    ['歯科', (w, h) => { fill(W0, 0, 0, w, h); text('歯科', 14, 16, 100, 196, 'goth', '#0b63b8', { upright: true }), text('やまなみ', 16, 226, 96, 24, 'ud', '#0b63b8'), fill('#0b63b8', 0, 270, w, 64), text('4F', 34, 280, 60, 44, 'latin', '#fff'), text('0000-88-46', 12, 350, 104, 16, 'latin', '#333'); }],
    ['喫茶 霧降', (w, h) => { fill('#3a2216', 0, 0, w, h); g.strokeStyle = '#ffe9b8', g.lineWidth = 6, g.beginPath(), g.arc(60, 62, 24, 0, Math.PI), g.closePath(), g.stroke(), g.beginPath(), g.arc(88, 70, 10, -1.6, 1.6), g.stroke(); text('喫茶', 26, 112, 76, 150, 'serif', '#ffe9b8', { upright: true }), text('霧降', 24, 284, 80, 40, 'serif', '#ffe9b8'), text('2F', 46, 342, 36, 24, 'latin', '#ffe9b8'); }, 0.9, 'letters'],
    ['スナック 朧', (w, h) => { fill('#fdf6fa', 0, 0, w, h), fill('#5a1470', 0, 300, w, 84); text('スナック', 24, 14, 80, 270, 'maru', '#5a1470', { upright: true }), text('朧', 38, 312, 52, 56, 'boku', '#fff'); }],
    ['らーめん 雷鳥', (w, h) => { fill('#b80f12', 0, 0, w, h); text('らーめん', 18, 14, 92, 270, 'boku', '#fff', { upright: true, stretch: 1.4 }), fill(YEL, 0, 300, w, 84), text('深夜四時まで', 10, 314, 108, 22, 'goth', '#b80f12', { stretch: 1.5 }), text('雷鳥', 28, 344, 72, 32, 'serif', '#b80f12'); }],
    ['寿司 いそかぜ', (w, h) => { fill('#f7f1e2', 0, 0, w, h); text('寿司', 16, 14, 96, 196, 'boku', INK, { upright: true, stretch: 1.4 }), text('いそかぜ', 40, 224, 48, 146, 'serif', '#a3130f', { upright: true }); }],
    ['まんが喫茶 夜長', (w, h) => { fill(YEL, 0, 0, w, h); text('まんが', 12, 14, 104, 44, 'goth', '#143a9c', { stretch: 1.5 }), text('喫茶', 12, 66, 104, 58, 'goth', '#143a9c'), text('夜長', 22, 140, 84, 150, 'dela', '#c4141c', { upright: true }), fill('#143a9c', 0, 304, w, 80), text('24H', 12, 312, 104, 34, 'latin', '#fff'), text('個室・シャワー', 10, 354, 108, 18, 'ud', YEL, { stretch: 1.4 }); }],
    ['バー 流星', (w, h) => { fill('#0a0d18', 0, 0, w, h); text('BAR', 26, 28, 76, 44, 'latinl', '#fff'), text('流星', 34, 100, 60, 130, 'serifm', '#fff', { upright: true }), fill('#fff', 52, 256, 24, 2), text('5F', 46, 276, 36, 26, 'latinl', '#fff'); }, 0.9, 'letters'],
    ['駐車場', (w, h) => { fill('#0b49a6', 0, 0, w, h); round(16, 14, 96, 96, 10, '#fff'), text('P', 36, 26, 56, 72, 'latin', '#0b49a6'), text('60分', 14, 126, 100, 32, 'goth', '#fff'), text('600円', 8, 166, 112, 50, 'goth', YEL, { stretch: 1.4 }), text('24時間', 16, 232, 96, 28, 'goth', '#fff'), arrow(18, 296, 92, 56, '#fff', true), text('入口', 26, 338, 76, 34, 'goth', '#fff'); }],
  ];
  V.forEach(([name, body, lit, make], i) => cell('V', i, i * 128, 1024, 128, 384, { name, lit, make }, body));

  // ---- boards on roofs and walls, 512 × 256
  const W = [
    ['朧峠', (w, h) => { down(w, h, '#0a1230', '#26407a'), disc(404, 78, 44, '#f6eccb'); for (const [c, y0, k] of [['#142347', 150, 1], ['#0b1530', 186, 2], ['#050a18', 222, 3]]) { g.fillStyle = c, g.beginPath(), g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 - 34 * Math.sin(x / 90 + k * 1.7) - 14 * Math.sin(x / 37 + k)); g.lineTo(w, h), g.fill(); } text('朧峠', 28, 34, 210, 110, 'boku', '#ffffff', { stretch: 1.3 }); text('夜を、下れ。', 34, 160, 210, 40, 'serif', '#ffe6b0'); }, 1.1],
    ['地ビール のろし', (w, h) => { down(w, h, '#f0a91e', '#c26a0c'), disc(410, 60, 62, '#fff3d2'), disc(462, 84, 46, '#fff3d2'), disc(360, 84, 44, '#fff3d2'), fill('#e99512', 330, 92, 160, 164), fill('rgba(255,240,190,0.5)', 346, 104, 14, 140); text('のろし', 24, 36, 280, 116, 'boku', '#fff', { line: '#5a2404', thick: 9 }); text('山の地ビール', 40, 180, 240, 38, 'goth', '#3c1802'); }, 1.1],
    ['霧降温泉', (w, h) => { down(w, h, '#e9f4f0', '#a9d0cb'), g.strokeStyle = '#c23a2a', g.lineWidth = 11, g.lineCap = 'round'; for (const x of [386, 420, 454]) g.beginPath(), g.moveTo(x, 132), g.bezierCurveTo(x - 24, 104, x + 24, 78, x, 44), g.stroke(); g.beginPath(), g.ellipse(420, 158, 70, 40, 0, -0.35, Math.PI + 0.35), g.stroke(); text('霧降温泉', 24, 40, 300, 92, 'serif', '#12403c'); text('湖のほとりの一軒宿', 32, 164, 280, 30, 'serifm', '#24504c'), text('ご予約 0000-26-4126', 34, 212, 220, 22, 'latin', '#24504c'); }, 1],
    ['求人 配送', (w, h) => { fill('#ffffff', 0, 0, w, h), fill('#e0231a', 0, 0, w, 70); text('配送ドライバー大募集', 24, 14, 464, 44, 'goth', '#ffffff', { stretch: 1.4 }); text('未経験歓迎', 28, 88, 290, 62, 'goth', '#143a9c', { stretch: 1.3 }); text('夜勤あり・寮完備', 30, 164, 290, 34, 'ud', '#222222'), text('0000-55-1900', 30, 210, 290, 34, 'latin', '#e0231a'); fill('#ffd21c', 356, 92, 130, 144); text('日払い', 368, 112, 106, 48, 'goth', '#c4141c', { stretch: 1.6 }), text('OK', 380, 168, 82, 54, 'latin', '#c4141c'); }, 1],
  ];
  W.forEach(([name, body, lit], i) => cell('W', i, i * 512, 1408, 512, 256, { name, lit }, body));

  // ---- on the kerb: the red disc over a hydrant (消火栓: white on red with a white edge), the plate of whoever pays for its
  // post under it (40 × 80 cm), and what is wrapped round the poles (53 × 142 cm on each half) or hung from them: no light of their own
  cell('K', 0, 0, 1664, 128, 128, { name: '消火栓', bg: '#fff', lit: 0 }, () => {
    for (const [r, c] of [[66, '#f4f6f6'], [57, '#c4161c']]) g.fillStyle = c, g.beginPath(), g.arc(64, 64, r, 0, 7), g.fill();
    text('消火栓', 16, 44, 96, 40, 'kaku', '#ffffff', { stretch: 1.3 });
  });
  // a bus stop's disc and its timetable (40 × 80 cm): the hours down the left, the minutes, the way it goes
  cell('K', 1, 0, 1792, 128, 128, { name: 'バスのりば', bg: '#fff', lit: 0 }, () => {
    for (const [r, c] of [[66, '#0f6a3c'], [55, '#f4f6f6']]) g.fillStyle = c, g.beginPath(), g.arc(64, 64, r, 0, 7), g.fill();
    g.fillStyle = '#0f6a3c', g.beginPath(), g.roundRect(34, 24, 60, 40, 7), g.fill(), fill('#f4f6f6', 39, 31, 22, 14), fill('#f4f6f6', 65, 31, 24, 14), fill('#ffd65a', 38, 53, 8, 5), fill('#ffd65a', 82, 53, 8, 5);
    for (const x of [46, 82]) g.fillStyle = '#23211f', g.beginPath(), g.arc(x, 65, 7, 0, 7), g.fill();
    text('バスのりば', 22, 77, 84, 20, 'kaku', '#0f6a3c', { stretch: 1.4 });
  });
  [['新宿駅西口', '#0f6a3c'], ['早稲田', '#17479e']].forEach(([to, c], i) => cell('T', i, 1984, 1664 + i * 128, 64, 128, { name: `時刻表 ${to}`, bg: '#f7f7f2', lit: 0 }, (w, h) => {
    fill(c, 0, 0, w, 17), text(`${to} 行`, 4, 4, w - 8, 10, 'kaku', '#ffffff', { stretch: 1.5 });
    for (let k = 0; k < 17; k++) {
      const y = 21 + k * 5;
      if (k & 1) fill('#e4eaf0', 2, y - 0.5, w - 4, 5);
      fill(c, 3, y + 0.5, 6, 3);
      for (let m = 0, n = k < 2 || k > 14 ? 2 : k < 5 || (k > 10 && k < 13) ? 7 : 4; m < n; m++) fill('#3a3a3a', 13 + m * 7 + rnd() * 2, y + 1, 3.5, 2);
    }
    fill('#c9d6c4', 3, h - 20, w - 6, 16), fill('#ffffff', 3, h - 13, w - 6, 2), fill('#ffffff', 24, h - 20, 2, 16), fill('#c4141c', 23, h - 14, 4, 4);
    g.strokeStyle = 'rgba(60,60,60,0.6)', g.lineWidth = 2, g.strokeRect(0, 0, w, h);
  }));
  /** an advertisement to be read upright: the trade in a band at its head, the name, the way there in a band at its foot */
  const ad = (w, h, trade, name, way, bg, fg, band, font) => {
    const head = w * (trade.length > 4 ? 0.42 : 0.34), foot = way ? w * 0.3 : 0, m = w * 0.1, n = [...name].length;
    fill(band, 0, 0, w, head);
    const rows = trade.split(' ');
    rows.forEach((t, k) => text(t, m, (head * (k + 0.16)) / rows.length, w - 2 * m, (head * 0.72) / rows.length, 'kaku', bg, { stretch: 1.4 }));
    const from = head + m * 0.8, room = h - from - foot - m * 0.8, wide = Math.min(w - 2 * m, (room / n) * 1.25);
    text(name, (w - wide) / 2, from, wide, room, font, fg, { upright: true });
    if (way) fill(band, 0, h - foot, w, foot), text(way, m * 0.7, h - foot * 0.8, w - m * 1.4, foot * 0.6, 'kaku', bg, { stretch: 1.4 });
    g.strokeStyle = 'rgba(40,40,40,0.5)', g.lineWidth = 2, g.strokeRect(0, 0, w, h);
  };
  const A = [
    ['皮膚科', 'けやき通り', '次の角 右', '#ffffff', '#0f7a6a', '#0f7a6a', 'kaku'], ['貸会議室', '第三朧', '左へ', '#ffffff', '#17479e', '#17479e', 'kaku'], ['日本語学校', 'つばめ', '左へ 二軒目', '#ffffff', '#0a4ea2', '#0a4ea2', 'kaku'],
    ['会計', 'そろり', '五階', '#ffffff', '#2a2a2a', '#0f6a3c', 'mincho'], ['料理教室', '木のさじ', '次の角 左', '#fdf3dc', '#7a4a1f', '#a3482a', 'yusei'], ['心療内科', 'こもれび', '信号 右', '#f2f6e2', '#3f7a43', '#3f7a43', 'round'],
    ['税理士', '朧事務所', '三階', '#f7f5ee', '#1c2a44', '#1c2a44', 'mincho'], ['喫茶', '二階の窓', 'ここ', '#3b2519', '#f7ead0', '#d9c39a', 'decol'], ['時計修理', '刻々', '右へ', '#0f2e27', '#e8d6a4', '#b8a878', 'mincho'],
    ['保険相談', '山彦', '次の信号', '#ffffff', '#0f5a8a', '#0f5a8a', 'kaku'], ['介護相談', 'ひだまり', '左へ', '#fff3d8', '#c26a12', '#c26a12', 'round'], ['着付け', '帯むすび', '四階', '#ffe9f2', '#5a1a3a', '#8c2f58', 'decol'],
    ['この場所', '広告募集', '', '#ffffff', '#c4141c', '#c4141c', 'kaku'], ['学習塾', '一歩', '次の角 左', '#ffffff', '#17479e', '#17479e', 'kaku'], ['お部屋探し', 'まどり', '駅前', '#ffffff', '#e8371c', '#e8371c', 'pop'], ['歯科', 'やまなみ', '信号 左', '#ffffff', '#1f8ac0', '#1f8ac0', 'round'],
  ];
  A.forEach(([trade, name, way, bg, fg, band, font], i) => cell('A', i, 128 + (i % 8) * 64, 1664 + Math.floor(i / 8) * 128, 64, 128, { name: `${trade} ${name}`, bg, lit: 0 }, (w, h) => ad(w, h, trade, name, way, bg, fg, band, font)));
  const E = [
    ['内科 小児科', 'あおぞら医院', '次の角 右', '#ffffff', '#1560b0', '#1560b0', 'kaku'], ['買取', '質まるみ', '左へ 三軒目', '#ffe21f', '#c4141c', '#c4141c', 'dela'], ['歯科', 'やまなみ歯科', '信号 左', '#ffffff', '#1f8ac0', '#1f8ac0', 'round'],
    ['眼科', 'ひとみ眼科', 'この先 右', '#ffffff', '#0f7a6a', '#0f7a6a', 'round'], ['動物病院', 'しっぽ', '次の角 左', '#ffffff', '#2f7a3b', '#e8641b', 'round'], ['小・中・高', '一歩学習塾', '駅前通り', '#ffffff', '#17479e', '#c4141c', 'kaku'],
    ['賃貸 売買', '朧不動産', '信号 右', '#ffffff', '#0f7a45', '#0f7a45', 'kaku'], ['はり きゅう', 'ほぐし庵', '次の角 右', '#f2f6e2', '#2f7a3b', '#2f7a3b', 'mincho'], ['クリーニング', '白妙', 'この裏', '#e4f3fb', '#0d4aa5', '#0d4aa5', 'round'],
    ['印章 名刺', 'はんこ判蔵', '左へ', '#ffffff', '#a3130f', '#a3130f', 'mincho'], ['大学受験', '峠予備校', '駅前', '#ffffff', '#c4141c', '#1a1a1a', 'kaku'], ['家族葬', '霧降葬祭', '信号 直進', '#ffffff', '#3a2a5a', '#3a2a5a', 'mincho'],
    ['耳鼻咽喉科', 'みなと医院', '次の角 左', '#ffffff', '#c26a12', '#c26a12', 'kaku'], ['鍵 防犯', '山彦錠前', 'この先 左', '#ffd21c', '#1a1a1a', '#1a1a1a', 'kaku'],
  ];
  E.forEach(([trade, name, way, bg, fg, band, font], i) => cell('E', i, 640 + i * 96, 1664, 96, 256, { name: `${trade} ${name}`, bg, lit: 0 }, (w, h) => ad(w, h, trade, name, way, bg, fg, band, font)));

  // ---- traffic signs, 128 × 128 (the shapes are cut by the model's outline; here only what is on them)
  const R = (i, name, body) => cell('R', i, i * 128, 1920, 128, 128, { name, bg: '#fff', lit: 0 }, body);
  const red = '#c9151b', blue = '#0a4ea2', round64 = (r, c) => disc(64, 64, r, c);
  const ring = () => (round64(66, '#ffffff'), round64(61, red), round64(47, '#ffffff'));
  R(0, '止まれ', (w, h) => { fill(red, 0, 0, w, h); g.strokeStyle = '#ffffff', g.lineWidth = 4, g.lineJoin = 'round', g.beginPath(), g.moveTo(12, 13), g.lineTo(116, 13), g.lineTo(64, 104), g.closePath(), g.stroke(); text('止まれ', 32, 26, 64, 22, 'kaku', '#ffffff'); text('STOP', 44, 52, 40, 12, 'kakub', '#ffffff'); });
  [20, 30, 40, 50, 60].forEach((v, k) => R(1 + k, `最高速度 ${v}`, () => { ring(); text(String(v), 27, 37, 74, 54, 'kaku', blue, { stretch: 1.4 }); }));
  R(6, '駐車禁止', () => { round64(66, '#ffffff'), round64(62, red), round64(49, blue); g.save(), g.translate(64, 64), g.rotate(Math.PI / 4), fill(red, -54, -6.5, 108, 13), g.restore(); });
  R(7, '車両進入禁止', () => { round64(66, '#ffffff'), round64(62, red), fill('#ffffff', 20, 53, 88, 22); });
  R(8, '一方通行', (w, h) => { fill('#ffffff', 0, 0, w, h), fill(blue, 3, 3, w - 6, h - 6); g.fillStyle = '#ffffff', g.beginPath(); for (const [x, y] of [[10, 64], [50, 22], [50, 46], [118, 46], [118, 82], [50, 82], [50, 106]]) g.lineTo(x, y); g.fill(); });
  const walker = (x, y, s, c, child) => { g.save(), g.translate(x, y), g.scale(s, s), (g.strokeStyle = g.fillStyle = c), (g.lineWidth = 8), (g.lineCap = g.lineJoin = 'round'); g.beginPath(), g.arc(0, -36, 7.5, 0, 7), g.fill(); g.beginPath(), g.moveTo(0, -24), g.lineTo(-2, 0), g.lineTo(-14, 26), g.moveTo(-2, 0), g.lineTo(8, 12), g.lineTo(12, 28), g.moveTo(0, -20), g.lineTo(-14, -6), g.moveTo(0, -20), g.lineTo(13, -8), g.stroke(); if (child) fill(c, -11, -22, 10, 14); g.restore(); };
  // (the shapes that are not a disc or a rectangle are drawn whole, their borders along the outlines `street.ts` cuts)
  const shape = poly;
  R(9, '横断歩道', (w, h) => { fill('#ffffff', 0, 0, w, h), shape([[64, 6], [123, 47], [123, 123], [5, 123], [5, 47]], blue), shape([[64, 22], [110, 110], [18, 110]], '#ffffff'); walker(65, 74, 0.86, '#101010'); for (let k = 0; k < 4; k++) fill('#101010', 31 + k * 18, 101, 11, 6); });
  R(10, '車両通行止め', () => { ring(); g.save(), g.translate(64, 64), g.rotate(Math.PI / 4), fill(red, -52, -6.5, 104, 13), g.restore(); });
  R(11, '自転車及び歩行者専用', () => {
    round64(66, '#ffffff'), round64(61, blue), walker(52, 44, 0.66, '#ffffff'), walker(77, 50, 0.46, '#ffffff');
    g.save(), g.translate(64, 92), g.scale(0.62, 0.62), g.translate(-64, -76), (g.strokeStyle = '#ffffff'), (g.lineWidth = 6), (g.lineJoin = 'round');
    for (const x of [40, 88]) g.beginPath(), g.arc(x, 76, 17, 0, 7), g.stroke();
    g.beginPath(), g.moveTo(40, 76), g.lineTo(54, 50), g.lineTo(80, 50), g.lineTo(62, 76), g.lineTo(40, 76), g.moveTo(54, 50), g.lineTo(62, 76), g.moveTo(80, 50), g.lineTo(88, 76), g.moveTo(80, 50), g.lineTo(77, 40), g.lineTo(86, 38), g.moveTo(48, 44), g.lineTo(60, 44), g.stroke(), g.restore();
  });
  const bent = (m) => { ring(); g.save(); if (m) g.translate(128, 0), g.scale(-1, 1); g.strokeStyle = g.fillStyle = blue, g.lineWidth = 13, g.beginPath(), g.moveTo(52, 98), g.lineTo(52, 66), g.quadraticCurveTo(52, 54, 64, 54), g.lineTo(74, 54), g.stroke(), g.beginPath(), g.moveTo(72, 34), g.lineTo(98, 54), g.lineTo(72, 74), g.fill(); g.restore(); g.save(), g.translate(64, 64), g.rotate(m ? -Math.PI / 4 : Math.PI / 4), fill(red, -52, -5, 104, 10), g.restore(); };
  R(12, '右折禁止', () => bent(false));
  R(13, '左折禁止', () => bent(true));
  R(14, '直進', () => { round64(66, '#ffffff'), round64(61, blue); g.fillStyle = '#ffffff', g.beginPath(); for (const [x, y] of [[64, 14], [92, 52], [74, 52], [74, 110], [54, 110], [54, 52], [36, 52]]) g.lineTo(x, y); g.fill(); });
  R(15, '学校、幼稚園、保育所等あり', (w, h) => { fill('#0d0d0d', 0, 0, w, h), shape([[64, 7], [121, 64], [64, 121], [7, 64]], '#f4c20d'); walker(51, 66, 0.72, '#0d0d0d', true), walker(78, 68, 0.62, '#0d0d0d', true); });

  return K.done();
};
