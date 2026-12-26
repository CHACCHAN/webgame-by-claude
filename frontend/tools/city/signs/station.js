// What stands on the squares before the stations (`src/game/city/squares.ts`): the names over their entrances, the face of a ticket
// machine, the top of a gate, the fares over them, a taxi rank's board, the numbers of the bus stops, a building site's notice. Put into what is left of the
// sheet `names`: beside the last tenants' plates, in the last fascia's place, in the strip at the right edge (`SQUARES` in signs.ts has their places).
/* global window */
window.STATION = (K) => {
  const { g, rnd, text, fill, disc, poly, box, round, arrow } = K, W0 = '#f7f8f6', INK = '#17191b', GRN = '#0a7d45', BLU = '#0d4ea2', RED = '#c8161d', GREY = '#aeb3b5';
  const at = (x, y, w, h, body) => { g.save(), g.beginPath(), g.rect(x, y, w, h), g.clip(), g.translate(x, y), body(w, h), g.restore(); };
  /** a station's name: black on white over a green line; its Latin name, the exit */
  const name = (t, latin, exit) => (w, h) => {
    fill(W0, 0, 0, w, h), fill(GRN, 0, h - 10, w, 10);
    const a = exit ? w * 0.6 : w - 90;
    text(t, 22, 14, a, 40, 'ud', INK, { stretch: 1.25, align: 'left' }), text(latin, 22, 60, a, 13, 'latinl', '#3a3d40', { stretch: 1.6, align: 'left' });
    if (exit) round(w - 112, 16, 92, 46, 5, '#f0b400'), text(exit, w - 102, 23, 72, 32, 'ud', INK, { stretch: 1.3 });
    else g.save(), (g.strokeStyle = GRN), (g.lineWidth = 7), g.beginPath(), g.arc(w - 44, 38, 19, 0, 7), g.stroke(), g.restore();
  };
  at(1232, 968, 352, 88, name('高田馬場駅', 'Takadanobaba Station', '早稲田口')), at(1584, 968, 352, 88, name('新宿駅', 'Shinjuku Station', '東口')), at(1536, 1920, 384, 96, name('新宿駅', 'Shinjuku Station', '西口'));
  // ---- a ticket machine: its screen, the keys, notes, coins, the slot for the card, the tray
  at(1936, 0, 112, 168, (w, h) => {
    fill('#d5d8d6', 0, 0, w, h), fill('#e6007e', 0, 0, w, 14), text('きっぷ・チャージ', 8, 2, w - 16, 10, 'ud', '#fff', { stretch: 1.6 });
    round(10, 22, 70, 52, 3, '#0f1720'), fill('#dbe9f4', 14, 26, 62, 44);
    for (let k = 0; k < 9; k++) round(17 + (k % 3) * 20, 30 + Math.floor(k / 3) * 13, 17, 10, 1, ['#1c6fc0', '#2a8a4a', '#d8702a'][k % 3]);
    for (let k = 0; k < 8; k++) round(86 + (k % 2) * 11, 24 + Math.floor(k / 2) * 12, 9, 9, 1, '#5a6064');
    fill('#22262a', 12, 84, 40, 7), fill('#3fae5a', 14, 86, 5, 3), fill('#22262a', 62, 82, 8, 14), fill('#22262a', 80, 84, 22, 9), round(14, 102, 84, 22, 3, '#1b1e21'), fill('#8f9698', 18, 105, 76, 3);
    fill('#f4f4f0', 14, 132, 38, 22);
    for (let k = 0; k < 5; k++) fill('#777', 17, 135 + k * 4, 22 + rnd() * 10, 1.5);
    fill('#f0b400', 60, 132, 38, 22), text('お困りの時', 62, 136, 34, 8, 'ud', INK, { stretch: 1.6 }), fill(RED, 72, 147, 14, 5), fill('rgba(0,0,0,.25)', 0, 0, 2, h), fill('rgba(0,0,0,.25)', w - 2, 0, 2, h);
  });
  // ---- a taxi rank's board
  at(1936, 168, 112, 168, (w, h) => {
    fill(W0, 0, 0, w, h), fill(BLU, 0, 0, w, 62), round(26, 22, 60, 22, 5, '#fff'), poly([[38, 24], [46, 10], [68, 10], [76, 24]], '#fff'), disc(40, 46, 6, '#fff'), disc(72, 46, 6, '#fff'), disc(40, 46, 3, BLU), disc(72, 46, 3, BLU);
    text('タクシーのりば', 8, 70, w - 16, 22, 'ud', INK, { stretch: 1.6 }), text('TAXI', 32, 98, 48, 16, 'latin', INK), arrow(20, 129, 72, 26, BLU), text('お乗りの方は一列に', 12, 145, w - 24, 9, 'udr', INK, { stretch: 1.6 });
  });
  // ---- the numbers of the stops and where their buses go
  [['1', '都庁前・中央公園', '#d8702a'], ['2', '中野・野方', GRN], ['3', '早稲田・王子駅', BLU], ['4', '渋谷・代々木', '#7a3a9a'], ['5', '小滝橋車庫', RED]].forEach(([n, to, c], k) => at(1936, 336 + 48 * k, 112, 48, (w, h) => {
    fill(W0, 0, 0, w, h), fill(c, 0, 0, 34, h), text(n, 9, 9, 16, 30, 'latin', '#fff', { stretch: 1.4 }), text(to, 39, 9, 69, 16, 'ud', INK, { stretch: 1.6, align: 'left' }), text(`宿${20 + k * 7}・宿${41 + k * 3}`, 39, 32, 50, 9, 'latinl', '#555', { align: 'left' });
  }));
  // ---- the top of a gate: where the card goes, the way through
  at(1936, 576, 112, 64, (w, h) => { fill('#c9cdcc', 0, 0, w, h), round(8, 10, 44, 44, 4, '#1c55b8'), text('タッチ', 13, 24, 34, 15, 'ud', '#fff', { stretch: 1.6 }), fill('#22262a', 62, 14, 26, 6), round(62, 30, 40, 22, 2, '#101417'), arrow(68, 41, 28, 14, '#35d07a'); });
  // ---- a building site's notice
  at(1936, 640, 112, 160, (w, h) => {
    fill(W0, 0, 0, w, h), fill(GRN, 0, 0, w, 40), fill('#fff', 50, 6, 12, 28), fill('#fff', 42, 14, 28, 12), fill('#d9e6dc', 0, 40, w, 2), text('安全第一', 12, 46, w - 24, 22, 'goth', GRN, { stretch: 1.4 });
    text('ご迷惑をおかけします', 6, 76, w - 12, 12, 'ud', INK, { stretch: 1.7 }), text('駅舎改良工事', 8, 94, w - 16, 16, 'ud', RED, { stretch: 1.6 });
    for (let k = 0; k < 6; k++) fill('#8a8d8e', 10, 118 + k * 6, 60 + rnd() * 30, 1.6);
    box(4, 114, w - 8, 40, GREY, 1);
  });
  // ---- the lines and their fares, over the machines
  at(1936, 800, 112, 100, (w, h) => {
    fill(W0, 0, 0, w, h), text('運賃案内', 6, 4, 40, 9, 'ud', INK, { stretch: 1.4 });
    g.lineWidth = 4;
    [['#7fbf26', [[20, 30], [92, 26], [98, 60], [70, 84], [24, 78], [16, 50], [20, 30]]], ['#f0a400', [[2, 52], [110, 50]]], ['#e8641b', [[4, 60], [44, 60], [66, 42], [108, 40]]], [BLU, [[48, 20], [50, 96]]], [RED, [[78, 14], [60, 96]]]].forEach(([c, p]) => { g.strokeStyle = c, g.beginPath(), p.forEach(([x, y]) => g.lineTo(x, y)), g.stroke(); });
    for (let k = 0; k < 46; k++) { const x = 6 + rnd() * 98, y = 18 + rnd() * 74; round(x - 3, y - 2, 7, 5, 1, '#fff'), fill('#333', x - 2, y - 0.5, 5, 1.4); }
  });
  // ---- the way to other things: a map of the quarter
  at(1936, 900, 112, 112, (w, h) => {
    fill('#e9ebe4', 0, 0, w, h);
    for (let k = 0; k < 26; k++) fill(['#d2d5cc', '#c6d6bf', '#ddd4c4'][k % 3], rnd() * w, 16 + rnd() * 90, 8 + rnd() * 18, 6 + rnd() * 14);
    for (const y of [36, 66, 90]) fill('#fff', 0, y, w, 5);
    for (const x of [24, 62, 88]) fill('#fff', x, 16, 5, 96);
    fill('#7a7f84', 40, 16, 7, 96), disc(66, 60, 5, RED), fill(INK, 0, 0, w, 15), text('周辺案内図', 8, 3, 62, 9, 'ud', '#fff', { stretch: 1.4 }), text('i', 98, 2, 8, 11, 'latin', '#fff');
  });
  // ---- what hangs in a quarter where people live (`src/game/city/notices.ts`): the head of the neighbours' notice board, two letters on it, plates on garden walls
  const lines = (x, y, w, n, step, c = '#6b6f71') => { for (let k = 0; k < n; k++) fill(c, x, y + k * step, w * (0.55 + 0.45 * rnd()), 1.4); };
  at(1936, 1012, 112, 20, (w, h) => { fill('#e9e7dc', 0, 0, w, h), text('朧町会', 5, 4, 30, 12, 'ud', INK, { stretch: 1.3 }), text('掲示板', 48, 3, 58, 14, 'ud', GRN, { stretch: 1.5 }); });
  at(1936, 1032, 112, 158, (w, h) => {
    fill('#f5f3ea', 0, 0, w, h), text('防災訓練のお知らせ', 6, 8, w - 12, 13, 'ud', RED, { stretch: 1.7 }), lines(8, 28, w - 16, 5, 6);
    fill('#dfe9f2', 8, 62, w - 16, 44), text('日時 九月一日(日)', 12, 66, w - 26, 10, 'udr', INK, { stretch: 1.6 }), text('場所 第二小学校', 12, 80, w - 26, 10, 'udr', INK, { stretch: 1.6 }), text('雨天中止', 12, 94, 40, 9, 'udr', INK, { stretch: 1.6 });
    lines(8, 114, w - 16, 4, 6), text('朧町会 防災部', 50, 142, 56, 9, 'udr', INK, { stretch: 1.6 });
  });
  at(1936, 1190, 112, 158, (w, h) => {
    fill('#f2b12c', 0, 0, w, h), fill('#c8161d', 0, 0, w, 48), text('秋まつり', 8, 9, w - 16, 30, 'goth', '#fff', { stretch: 1.4 });
    for (const x of [14, 40, 66, 92]) disc(x, 66, 9, '#d8322a'), fill('#2a1a12', x - 5, 55, 10, 3), fill('#2a1a12', x - 5, 75, 10, 3), fill('#f7dca0', x - 1, 60, 2, 12);
    text('九月十四日・十五日', 8, 86, w - 16, 12, 'ud', INK, { stretch: 1.6 }), text('子どもみこし 正午', 8, 104, w - 16, 11, 'udr', INK, { stretch: 1.6 }), text('朧神社 境内', 8, 120, w - 16, 12, 'ud', INK, { stretch: 1.6 }), lines(10, 140, w - 20, 2, 6);
  });
  const down = (t, x, y, w, h, c) => [...t].forEach((k, i) => text(k, x, y + (i * h) / t.length, w, h / t.length - 3, 'goth', c, { stretch: 1.3 }));
  at(1936, 1348, 56, 168, (w, h) => { fill('#f3c400', 0, 0, w, h), fill('#17191b', 0, 0, w, 5), fill('#17191b', 0, h - 5, w, 5), text('危険', 9, 10, w - 18, 20, 'goth', RED, { stretch: 1.4 }), down('とびだし注意', 13, 36, w - 26, 126, INK); });
  at(1992, 1348, 56, 168, (w, h) => { fill(W0, 0, 0, w, h), fill(RED, 0, 0, w, 7), fill(RED, 0, h - 7, w, 7), down('駐車ご遠慮ください', 14, 13, w - 28, 144, RED); });
  at(1936, 1516, 112, 80, (w, h) => { fill(W0, 0, 0, w, h), box(3, 3, w - 6, h - 6, RED, 2), text('私有地につき', 14, 12, w - 28, 15, 'ud', INK, { stretch: 1.6 }), text('駐車禁止', 12, 32, w - 24, 28, 'goth', RED, { stretch: 1.5 }), text('管理者', 72, 65, 30, 8, 'udr', INK, { stretch: 1.4 }); });
  at(1936, 1596, 112, 80, (w, h) => { fill('#f3c400', 0, 0, w, h), fill('#17191b', 0, 0, w, 20), text('防犯カメラ', 14, 3, w - 28, 14, 'ud', '#f3c400', { stretch: 1.6 }), round(16, 34, 30, 16, 3, '#17191b'), disc(48, 42, 7, '#17191b'), disc(48, 42, 3, '#f3c400'), text('作動中', 60, 30, 44, 22, 'goth', INK, { stretch: 1.4 }), text('朧町会', 38, 62, 36, 9, 'udr', INK, { stretch: 1.4 }); });
  at(1936, 1676, 112, 80, (w, h) => { fill('#e8f0e4', 0, 0, w, h), box(3, 3, w - 6, h - 6, GRN, 2), text('犬のフンは', 12, 12, w - 24, 16, 'ud', GRN, { stretch: 1.6 }), text('飼い主が', 12, 32, w - 24, 16, 'ud', INK, { stretch: 1.6 }), text('持ち帰りましょう', 12, 53, w - 24, 13, 'ud', INK, { stretch: 1.7 }); });
  // ---- a car park's mast (`carParks.ts`): whose it is, what it costs, whether there is room; the board of one that is let by the month
  at(1936, 1756, 112, 160, (w, h) => {
    const YEL = '#ffd21a';
    fill('#1246a8', 0, 0, w, h), fill(YEL, 0, h - 38, w, 38), round(8, 8, 54, 58, 7, W0), text('P', 19, 12, 32, 50, 'latin', '#1246a8');
    text('24', 66, 12, 38, 26, 'latin', YEL, { stretch: 1.2 }), text('時間営業', 67, 44, 38, 14, 'ud', W0, { stretch: 1.6 });
    text('コインパーキング', 7, 72, w - 14, 17, 'goth', W0, { stretch: 1.9 }), text('ひだまりパーク', 9, 96, w - 18, 17, 'ud', YEL, { stretch: 1.6 });
    text('最大料金', 8, h - 34, w - 16, 16, 'goth', INK, { stretch: 1.9 }), text('全日あり・1台から', 12, h - 15, w - 24, 11, 'ud', RED, { stretch: 1.7 });
  });
  at(1936, 1916, 112, 64, (w, h) => {
    fill(W0, 0, 0, w, h), fill(RED, 0, 0, w, 15), text('昼間 8:00-20:00', 6, 3, w - 12, 9, 'ud', W0, { stretch: 1.6 }), text('60分', 6, 19, 36, 18, 'goth', INK, { stretch: 1.3 }), text('400円', 44, 17, 62, 22, 'goth', RED, { stretch: 1.3 });
    fill('#1246a8', 0, 42, w, 22), text('最大料金', 5, 47, 38, 12, 'ud', W0, { stretch: 1.6 }), text('1,800円', 47, 45, 60, 16, 'goth', '#ffd21a', { stretch: 1.4 });
  });
  for (const [x, t, c] of [[1936, '空車', '#2dff6a'], [1992, '満車', '#ff3a22']]) at(x, 1980, 56, 20, (w, h) => { fill('#0c0e10', 0, 0, w, h), text(t, 7, 2, w - 14, h - 4, 'goth', c, { stretch: 1.5 }); });
  at(1936, 2000, 112, 48, (w, h) => { fill(W0, 0, 0, w, h), box(2, 2, w - 4, h - 4, BLU, 2), text('月極駐車場', 8, 7, w - 16, 19, 'goth', BLU, { stretch: 1.5 }), text('空きあり 0000-31-5520', 9, 31, w - 18, 10, 'ud', INK, { stretch: 1.6 }); });
};
