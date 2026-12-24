// Draws what is written on the city's shop fronts, projecting signs, roof boards and traffic signs into one picture,
// and the plates of the houses' tenants into a second.
//   FONTS=<dir> node tools/city/signs.cjs [out dir]     (default public/textures/city) → signs.webp, names.webp, each
//   also at half its size (-1k), and src/game/city/signs.json (per cell: its colours, for the light it throws)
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

/** what the page draws (runs in the browser): the first picture, or the `names` */
function draw(names) {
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
          const small = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(c), k = c === '・' ? 0.2 : small ? 0.66 : 0.88, e = Math.min(w, step) * k;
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
    out.push({ r: region, i, name: spec.name, mean: [f(r), f(gr), f(b)], lit: spec.lit ?? 1, ...(spec.floor ? { floor: spec.floor } : {}) });
  };

  /** the picture, whole and at half its size */
  const done = () => {
    const small = document.createElement('canvas');
    small.width = small.height = 1024;
    const s = small.getContext('2d');
    s.imageSmoothingQuality = 'high', s.drawImage(canvas, 0, 0, 1024, 1024);
    return { cells: out, big: canvas.toDataURL('image/webp', 0.9), small: small.toDataURL('image/webp', 0.88) };
  };

  if (names) {
    // ---- the tenants' plates, 256 × 128: the floor, the trade, the name; 64 of the evening, 64 of the day
    const N = [
      ['B1', 'バー', '琥珀', '#120c08', '#f0b95a', '#c98f3a', 'mincho'], ['2F', 'スナック', '夕凪', '#3a0d52', '#ffd6f4', '#ff8fd8', 'decol'], ['3F', 'スナック', 'さざなみ', '#0e2a5c', '#ffffff', '#8fd0ff', 'yusei'], ['4F', 'スナック', '茜', '#8c1226', '#ffe9c9', '#ffc07a', 'brush'],
      ['5F', 'パブ', '銀狐', '#1a1a22', '#dfe6ee', '#8e9bb0', 'antique'], ['6F', 'クラブ', '胡蝶', '#5a0d3c', '#ffd9ec', '#ff9fcb', 'decol'], ['2F', '居酒屋', 'ふくろう', '#a3130f', '#ffffff', '#ffdf9a', 'reggae'], ['3F', '居酒屋', 'のんき', '#f2bf12', '#1c1410', '#b3160f', 'potta'],
      ['B1', '酒処', '路地裏', '#23364f', '#ffffff', '#b9cbe0', 'brush'], ['2F', '海鮮', '大漁丸', '#0f3f8a', '#ffffff', '#ffe28a', 'potta'], ['1F', '焼鳥', '炭まる', '#17110e', '#ff9a2e', '#ffe9c9', 'brush'], ['2F', 'ホルモン', '太鼓', '#120d0b', '#ff4a24', '#ffe9c9', 'dela'],
      ['3F', '焼肉', 'やまびこ', '#7a1a12', '#ffe9c9', '#ffb52e', 'reggae'], ['4F', '韓国家庭料理', 'ソナム', '#0f5a3a', '#ffffff', '#ffd21c', 'round'], ['5F', '台湾料理', '玉蘭', '#c4141c', '#ffe94a', '#ffffff', 'antique'], ['2F', '中国料理', '紅花閣', '#8a0f12', '#f3c86a', '#f3c86a', 'mincho'],
      ['3F', 'もつ鍋', 'ぐつぐつ', '#2c1a10', '#ffd9a0', '#ff7a2e', 'pop'], ['4F', 'おでん', 'ゆげ', '#f3ead4', '#7a1a12', '#1c1a18', 'yusei'], ['5F', '串揚げ', 'からから', '#e8641b', '#ffffff', '#ffe9c9', 'rock'], ['1F', 'ラーメン', '峠一番', '#f2bf12', '#b3160f', '#1c1410', 'potta'],
      ['2F', 'カラオケ', 'うたげ', '#d61a6a', '#ffffff', '#ffe94a', 'dela'], ['7F', 'カラオケ', '七色', '#17479e', '#ffe21f', '#ffffff', 'pop'], ['3F', '麻雀', '東風', '#0f6a3c', '#ffffff', '#ffe28a', 'kaku'], ['4F', '麻雀', '緑一色', '#ffffff', '#0f7a45', '#c4141c', 'kaku'],
      ['5F', 'ダーツ', '三本の矢', '#111318', '#ff4a4a', '#ffffff', 'rock'], ['6F', 'ビリヤード', '玉響', '#0c3a2c', '#e9f7ee', '#8fd8b0', 'mincho'], ['B1', 'ライブハウス', '地鳴り', '#0d0d12', '#ffffff', '#ff2f7a', 'dela'], ['B2', '小劇場', '楽屋口', '#f7f0dc', '#1c1410', '#c4141c', 'antique'],
      ['2F', 'まんが喫茶', '夜長', '#ffe21f', '#143a9c', '#c4141c', 'kaku'], ['8F', 'サウナ', '湯けむり', '#0f3f8a', '#ffffff', '#ffb52e', 'dela'], ['3F', '占い', '星詠み', '#241048', '#ffe9a8', '#c9a8ff', 'decol'], ['2F', 'もみほぐし', 'てのひら', '#f2f6e2', '#3f7a43', '#5a4a30', 'round'],
      ['4F', '整体', 'ほぐし庵', '#2f7a3b', '#ffffff', '#e4f3d2', 'round'], ['5F', 'バー', '流星', '#0a0d18', '#7fd8ff', '#ffffff', 'mincho'], ['6F', 'バー', '止まり木', '#2a1a10', '#ffe0b0', '#c98f3a', 'antique'], ['7F', 'バー', '月影', '#10182c', '#f6eccb', '#8e9bb0', 'mincho'],
      ['4F', '立ち飲み', 'ちょい', '#b0140f', '#ffffff', '#ffe28a', 'pop'], ['3F', 'ワイン酒場', 'ぶどう棚', '#4a0f2a', '#ffe9d6', '#d99fb4', 'decol'], ['2F', '地酒', '蔵の鍵', '#1f2f5c', '#f4f0e4', '#b9cbe0', 'brush'], ['1F', '寿司', 'いそかぜ', '#f3ead4', '#1c1a18', '#a3130f', 'brush'],
      ['5F', '鉄板焼', '熾火', '#1a1210', '#ff7a2e', '#ffe9c9', 'brush'], ['6F', '個室居酒屋', '隠れ里', '#2a231c', '#f0dcb4', '#c9a878', 'yusei'], ['7F', '和食', '小夜', '#e9e0cc', '#3a2413', '#8c1226', 'mincho'], ['8F', '夜景酒場', 'そらの窓', '#0b2a4a', '#ffffff', '#ffd65a', 'round'],
      ['3F', 'スナック', 'みちくさ', '#1f6b4a', '#ffffff', '#ffe28a', 'yusei'], ['4F', 'スナック', '花筏', '#f7dbe4', '#8c2f58', '#8c2f58', 'decol'], ['5F', 'スナック', '小雪', '#e9f2fa', '#17479e', '#5a7aa8', 'antique'], ['6F', 'スナック', 'しずく', '#0d4a5a', '#e2fbff', '#7fd8e8', 'rock'],
      ['2F', 'スナック', '灯', '#c26a12', '#fff3d2', '#fff3d2', 'brush'], ['B1', '喫茶と酒', '夜想', '#0f2e27', '#f4ead2', '#e8d6a4', 'mincho'], ['2F', '質・買取', 'まるみ', '#ffffff', '#c2131b', '#1a1a1a', 'kaku'], ['3F', 'ネイル', '花びら', '#fbe3ee', '#b23a78', '#8c2f58', 'decol'],
      ['4F', '美容室', '月の舟', '#23211f', '#f0e6d2', '#b8a888', 'mincho'], ['2F', '卓球', 'ぴんぽん', '#1560b0', '#ffffff', '#ffb52e', 'pop'], ['5F', '盤上遊戯', 'さいころ', '#e0b01a', '#2a1a0d', '#7a1a12', 'potta'], ['2F', '猫と喫茶', 'まるくなる', '#f6e7cf', '#7a4a1f', '#c26a12', 'yusei'],
      ['4F', '水たばこ', '煙々', '#1c0f2e', '#d8b8ff', '#8f7ac0', 'antique'], ['3F', '餃子酒場', 'はねつき', '#c4141c', '#ffffff', '#ffe94a', 'reggae'], ['1F', '天ぷら', '松風', '#33432c', '#f3ead4', '#d8c79c', 'antique'], ['2F', 'うどん', '水車', '#f3ead4', '#1c1a18', '#0f3f8a', 'brush'],
      ['B1', '沖縄料理', 'ゆんたく', '#0a6a8a', '#ffffff', '#ffd21c', 'potta'], ['5F', 'もんじゃ', 'へら', '#6b4526', '#ffe9b0', '#ffb52e', 'reggae'], ['6F', '鍋料理', '囲炉裏', '#3a1a10', '#ffd9a0', '#ff9a2e', 'brush'], ['3F', '炉端焼', '北の番屋', '#0f2747', '#ffffff', '#ff9a2e', 'dela'],
      // the day's
      ['3F', '内科・小児科', 'あおぞら医院', '#ffffff', '#1560b0', '#1560b0', 'kaku'], ['4F', '皮膚科', 'けやき通り皮膚科', '#ffffff', '#0f7a6a', '#3a4a48', 'kaku'], ['2F', '耳鼻咽喉科', 'みなと耳鼻科', '#e4f1fa', '#17479e', '#17479e', 'kaku'], ['5F', '整形外科', 'かけはし整形外科', '#ffffff', '#2f7a3b', '#23211f', 'kaku'],
      ['2F', '歯科', 'やまなみ歯科', '#ffffff', '#1f8ac0', '#5a6a78', 'round'], ['3F', '眼科', 'ひとみ眼科', '#0f7a6a', '#ffffff', '#ffffff', 'round'], ['6F', '心療内科', 'こもれび診療所', '#f2f6e2', '#3f6a43', '#3f6a43', 'mincho'], ['2F', 'はり・きゅう', 'もぐさ堂', '#f3ead4', '#5a3a1c', '#8c1226', 'antique', 0.5],
      ['7F', '', '霧島法律事務所', '#f2efe6', '#23211f', '#23211f', 'mincho', 0], ['5F', '', '朧税理士事務所', '#e9e6dc', '#1c2a44', '#1c2a44', 'mincho', 0], ['4F', '', '白樺司法書士事務所', '#ffffff', '#23211f', '#23211f', 'kakub', 0.4], ['3F', '許可申請', '行政書士 灯台', '#ffffff', '#17479e', '#c4141c', 'kaku', 0.6],
      ['6F', '労務相談', 'みちしるべ社労士', '#ffffff', '#0f6a3c', '#5a6a5a', 'kakub', 0.5], ['8F', '建築設計', '山鳴り設計室', '#2b2d2f', '#e4e4e0', '#a8aaa8', 'kakub', 0], ['4F', '測量・登記', '東風測量設計', '#f0ede4', '#1f3a5c', '#1f3a5c', 'kaku', 0], ['5F', '', '文月編集室', '#1f6b4a', '#ffffff', '#d9f3e2', 'mincho', 0.5],
      ['6F', '広告制作', 'のろし広告社', '#e8641b', '#ffffff', '#ffffff', 'kaku', 0.7], ['9F', '情報処理', '朧ソフトウェア', '#ffffff', '#1c4fa3', '#5a6a8a', 'kakub', 0.5], ['3F', '人材紹介', 'ひなた人材', '#ffffff', '#c71f2d', '#5a4a4e', 'round'], ['2F', '国内・海外', '雷鳥旅行社', '#0f7ac0', '#ffffff', '#ffe28a', 'kaku'],
      ['4F', '生命・損害', '山彦保険相談', '#ffffff', '#0f5a8a', '#0f5a8a', 'kakub', 0.6], ['5F', '時間貸し', '貸会議室 第三朧', '#17479e', '#ffffff', '#cfe0f7', 'kaku', 0.7], ['B1', '練習室', 'こだま音楽スタジオ', '#141414', '#ffd21c', '#ffffff', 'kaku', 0.8], ['3F', '社交ダンス', '輪舞ダンス教室', '#8c2f58', '#ffffff', '#ffd9ec', 'mincho', 0.8],
      ['4F', 'ヨガ教室', 'しずか', '#e6efe6', '#3a5a4a', '#6a8a78', 'antique', 0.6], ['3F', '料理教室', '木のさじ', '#f7ead0', '#7a4a1f', '#a3482a', 'yusei', 0.6], ['2F', '書道教室', '墨の香', '#f7f5ee', '#14110e', '#a3130f', 'brush', 0.5], ['5F', '英会話', 'はなそう', '#ffd21c', '#17479e', '#17479e', 'round'],
      ['6F', '', 'つばめ日本語学校', '#ffffff', '#0a4ea2', '#0a4ea2', 'kaku', 0.7], ['7F', '大学受験', '峠予備校', '#c4141c', '#ffffff', '#ffe28a', 'kaku'], ['2F', '小・中・高', '一歩学習塾', '#17479e', '#ffffff', '#ffe21f', 'kaku'], ['3F', 'そろばん', 'はじき算盤教室', '#f2bf12', '#1c1410', '#7a1a12', 'yusei', 0.7],
      ['4F', '着付け', '帯むすび', '#5a1a3a', '#ffe9f2', '#f0b8cc', 'decol', 0.7], ['2F', '美容室', 'しののめ', '#f6eeee', '#8c4a5b', '#5a4a4e', 'decol', 0.8], ['3F', 'まつげ', 'すずかけ', '#fdf3f0', '#a35a4a', '#a35a4a', 'antique', 0.8], ['2F', '二十四時間', 'ちからジム', '#111318', '#ffd21c', '#ffffff', 'dela'],
      ['5F', '囲碁サロン', '天元', '#d8c79c', '#2a1a0d', '#2a1a0d', 'brush', 0.6], ['2F', '喫茶', '二階の窓', '#3b2519', '#f7ead0', '#d9c39a', 'decol', 0.8], ['3F', '古着', 'こだま', '#15233f', '#f1c232', '#f4f0e4', 'rock'], ['4F', '中古レコード', 'まわる盤', '#1a1a1a', '#ffffff', '#e8641b', 'rock', 0.8],
      ['2F', '古書', '山彦書房', '#e6dabb', '#3a2413', '#7a1a12', 'antique', 0.4], ['3F', '画材', 'いろどり', '#ffffff', '#c4141c', '#17479e', 'pop', 0.7], ['5F', '楽器・修理', '響き楽器', '#2a1a10', '#f0dcb4', '#c9a878', 'mincho', 0.6], ['2F', 'カメラ修理', 'ひかり堂', '#d5121b', '#ffffff', '#ffe400', 'dela'],
      ['3F', '時計修理', '刻々', '#0f2e27', '#e8d6a4', '#b8a878', 'mincho', 0.6], ['1F', '金券', 'きっぷのはし', '#ffe400', '#c4141c', '#17479e', 'dela'], ['2F', '印章・名刺', 'はんこ判蔵', '#ffffff', '#c4141c', '#1a1a1a', 'brush', 0.6], ['1F', 'コピー・印刷', 'すぐ刷り工房', '#1560b0', '#ffffff', '#ffe28a', 'kaku'],
      ['1F', 'クリーニング', '白妙', '#bfe3f5', '#0d4aa5', '#0d4aa5', 'round'], ['1F', '洗濯', 'あわ', '#ffffff', '#1f8ac0', '#1f8ac0', 'pop'], ['4F', '介護相談', 'ひだまり', '#fff3d8', '#c26a12', '#7a4a1f', 'round', 0.7], ['1F', '処方せん', '朧堂薬局', '#0f7a45', '#ffffff', '#d9f3e2', 'kaku'],
      ['1F', '動物病院', 'しっぽ', '#ffffff', '#2f7a3b', '#e8641b', 'round'], ['2F', '賃貸・売買', '朧不動産', '#0f7a45', '#ffffff', '#ffe28a', 'kaku'], ['3F', 'お部屋探し', 'まどり', '#e8371c', '#ffffff', '#ffe28a', 'round'], ['B1', '収納', 'しまいこ', '#e8641b', '#ffffff', '#fff3d2', 'kaku', 0.7],
      ['6F', '経理代行', 'そろり会計', '#ffffff', '#3a3a3a', '#0f6a3c', 'kakub', 0], ['7F', '通訳・翻訳', '言の葉翻訳社', '#23364f', '#ffffff', '#b9cbe0', 'mincho', 0.4], ['8F', '出版', '灯台書林', '#f0ede4', '#1c1410', '#8c1226', 'mincho', 0], ['5F', '意匠', '余白デザイン室', '#ffffff', '#111111', '#777777', 'kakub', 0.4],
      ['3F', '写真館', 'しののめ', '#1a1a1a', '#ffffff', '#c9a878', 'mincho', 0.7], ['1F', '画廊', '水鏡', '#e4e8ea', '#23364f', '#5a6a78', 'antique', 0.5], ['4F', '', '入居者募集中', '#ffffff', '#c4141c', '#c4141c', 'kaku', 0.5], ['9F', '貸事務所', '第三朧ビル', '#8f8b84', '#1f1e1c', '#1f1e1c', 'kakub', 0],
    ];
    N.forEach(([floor, trade, name, bg, fg, sub, font, lit = 1], i) => cell('N', i, (i % 8) * 256, Math.floor(i / 8) * 128, 256, 128, { name: `${trade} ${name}`.trim(), bg, lit, floor: floor[0] === 'B' ? -floor[1] : +floor[0] }, (w, h) => {
      const long = [...name].length, m = 14, way = (i * 7 + long) % 4;
      const tag = (x, y, W, H) => { fill(sub, x, y, W, H); text(floor, x + 5, y + 5, W - 10, H - 10, 'kaku', bg, { stretch: 1.5 }); };
      if (!trade || long > 7) {
        // a long name: it takes the width, the rest a line above it
        text(name, m, trade ? 54 : 44, w - 2 * m, trade ? 54 : 58, font, fg, { stretch: 1.7 });
        tag(m, 12, 46, 30);
        if (trade) text(trade, 72, 16, w - 72 - m, 24, 'kakub', sub, { align: 'left' });
      } else if (way === 0) {
        tag(w - 58, 12, 44, 34), text(trade, m, 14, w - 82, 28, 'kakub', sub, { align: 'left' });
        text(name, m, 50, w - 2 * m, 66, font, fg, { stretch: 1.6 });
      } else if (way === 1) {
        // the trade upright beside the name
        text(trade, m, 10, 30, h - 20, 'kakub', sub, { upright: true });
        text(name, 58, 22, w - 58 - m, 84, font, fg, { stretch: 1.6 });
      } else if (way === 2) {
        text(name, m, 12, w - 2 * m, 70, font, fg, { stretch: 1.6 });
        fill(sub, 0, h - 36, w, 36), text(trade, 20, h - 30, w - 92, 24, 'kaku', bg, { align: 'left' }), text(floor, w - 56, h - 30, 40, 24, 'kaku', bg);
      } else {
        text(trade, m, 16, w - 2 * m, 26, 'kakub', sub), fill(sub, 30, 47, w - 60, 2);
        text(name, m + 6, 54, w - 2 * m - 12, 62, font, fg, { stretch: 1.6 });
      }
    }));
    return done();
  }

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
    ['寿司', 'いそかぜ', '#f3ead4', '#1c1a18', '#a3130f', 'brush'], ['まんが喫茶', '夜長', '#ffe21f', '#143a9c', '#c4141c', 'kaku'], ['バー', '流星', '#0a0d18', '#7fd8ff', '#ffffff', 'mincho'], ['駐車場', 'この先', '#0d4aa5', '#ffffff', '#ffe400', 'kaku'],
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

  // ---- on the kerb: the red disc over a hydrant (消火栓: white on red with a white edge), the plate of whoever pays for its
  // post under it (40 × 80 cm), and what is wrapped round the poles (53 × 142 cm on each half) or hung from them: no light of their own
  cell('K', 0, 0, 1664, 128, 128, { name: '消火栓', bg: '#fff', lit: 0, box: false }, () => {
    for (const [r, c] of [[66, '#f4f6f6'], [57, '#c4161c']]) g.fillStyle = c, g.beginPath(), g.arc(64, 64, r, 0, 7), g.fill();
    text('消火栓', 16, 44, 96, 40, 'kaku', '#ffffff', { stretch: 1.3 });
  });
  // a bus stop's disc and its timetable (40 × 80 cm): the hours down the left, the minutes, the way it goes
  cell('K', 1, 0, 1792, 128, 128, { name: 'バスのりば', bg: '#fff', lit: 0, box: false }, () => {
    for (const [r, c] of [[66, '#0f6a3c'], [55, '#f4f6f6']]) g.fillStyle = c, g.beginPath(), g.arc(64, 64, r, 0, 7), g.fill();
    g.fillStyle = '#0f6a3c', g.beginPath(), g.roundRect(34, 24, 60, 40, 7), g.fill(), fill('#f4f6f6', 39, 31, 22, 14), fill('#f4f6f6', 65, 31, 24, 14), fill('#ffd65a', 38, 53, 8, 5), fill('#ffd65a', 82, 53, 8, 5);
    for (const x of [46, 82]) g.fillStyle = '#23211f', g.beginPath(), g.arc(x, 65, 7, 0, 7), g.fill();
    text('バスのりば', 22, 77, 84, 20, 'kaku', '#0f6a3c', { stretch: 1.4 });
  });
  [['新宿駅西口', '#0f6a3c'], ['早稲田', '#17479e']].forEach(([to, c], i) => cell('T', i, 1984, 1664 + i * 128, 64, 128, { name: `時刻表 ${to}`, bg: '#f7f7f2', lit: 0, box: false }, (w, h) => {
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
  A.forEach(([trade, name, way, bg, fg, band, font], i) => cell('A', i, 128 + (i % 8) * 64, 1664 + Math.floor(i / 8) * 128, 64, 128, { name: `${trade} ${name}`, bg, lit: 0, box: false }, (w, h) => ad(w, h, trade, name, way, bg, fg, band, font)));
  const E = [
    ['内科 小児科', 'あおぞら医院', '次の角 右', '#ffffff', '#1560b0', '#1560b0', 'kaku'], ['買取', '質まるみ', '左へ 三軒目', '#ffe21f', '#c4141c', '#c4141c', 'dela'], ['歯科', 'やまなみ歯科', '信号 左', '#ffffff', '#1f8ac0', '#1f8ac0', 'round'],
    ['眼科', 'ひとみ眼科', 'この先 右', '#ffffff', '#0f7a6a', '#0f7a6a', 'round'], ['動物病院', 'しっぽ', '次の角 左', '#ffffff', '#2f7a3b', '#e8641b', 'round'], ['小・中・高', '一歩学習塾', '駅前通り', '#ffffff', '#17479e', '#c4141c', 'kaku'],
    ['賃貸 売買', '朧不動産', '信号 右', '#ffffff', '#0f7a45', '#0f7a45', 'kaku'], ['はり きゅう', 'ほぐし庵', '次の角 右', '#f2f6e2', '#2f7a3b', '#2f7a3b', 'mincho'], ['クリーニング', '白妙', 'この裏', '#e4f3fb', '#0d4aa5', '#0d4aa5', 'round'],
    ['印章 名刺', 'はんこ判蔵', '左へ', '#ffffff', '#a3130f', '#a3130f', 'mincho'], ['大学受験', '峠予備校', '駅前', '#ffffff', '#c4141c', '#1a1a1a', 'kaku'], ['家族葬', '霧降葬祭', '信号 直進', '#ffffff', '#3a2a5a', '#3a2a5a', 'mincho'],
    ['耳鼻咽喉科', 'みなと医院', '次の角 左', '#ffffff', '#c26a12', '#c26a12', 'kaku'], ['鍵 防犯', '山彦錠前', 'この先 左', '#ffd21c', '#1a1a1a', '#1a1a1a', 'kaku'],
  ];
  E.forEach(([trade, name, way, bg, fg, band, font], i) => cell('E', i, 640 + i * 96, 1664, 96, 256, { name: `${trade} ${name}`, bg, lit: 0, box: false }, (w, h) => ad(w, h, trade, name, way, bg, fg, band, font)));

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
  // (the shapes that are not a disc or a rectangle are drawn whole, their borders along the outlines `street.ts` cuts)
  const shape = (pts, c) => ((g.fillStyle = c), g.beginPath(), pts.forEach(([x, y]) => g.lineTo(x, y)), g.fill());
  R(9, '横断歩道', (w, h) => { fill('#ffffff', 0, 0, w, h), shape([[64, 6], [123, 47], [123, 123], [5, 123], [5, 47]], blue), shape([[64, 22], [110, 110], [18, 110]], '#ffffff'); walker(65, 74, 0.86, '#101010'); for (let k = 0; k < 4; k++) fill('#101010', 31 + k * 18, 101, 11, 6); });
  R(10, '車両通行止め', () => { ring(); g.save(), g.translate(64, 64), g.rotate(Math.PI / 4), fill(red, -52, -6.5, 104, 13), g.restore(); });
  R(11, '自転車及び歩行者専用', () => {
    disc(66, '#ffffff'), disc(61, blue), walker(52, 44, 0.66, '#ffffff'), walker(77, 50, 0.46, '#ffffff');
    g.save(), g.translate(64, 92), g.scale(0.62, 0.62), g.translate(-64, -76), (g.strokeStyle = '#ffffff'), (g.lineWidth = 6), (g.lineJoin = 'round');
    for (const x of [40, 88]) g.beginPath(), g.arc(x, 76, 17, 0, 7), g.stroke();
    g.beginPath(), g.moveTo(40, 76), g.lineTo(54, 50), g.lineTo(80, 50), g.lineTo(62, 76), g.lineTo(40, 76), g.moveTo(54, 50), g.lineTo(62, 76), g.moveTo(80, 50), g.lineTo(88, 76), g.moveTo(80, 50), g.lineTo(77, 40), g.lineTo(86, 38), g.moveTo(48, 44), g.lineTo(60, 44), g.stroke(), g.restore();
  });
  const bent = (m) => { ring(); g.save(); if (m) g.translate(128, 0), g.scale(-1, 1); g.strokeStyle = g.fillStyle = blue, g.lineWidth = 13, g.beginPath(), g.moveTo(52, 98), g.lineTo(52, 66), g.quadraticCurveTo(52, 54, 64, 54), g.lineTo(74, 54), g.stroke(), g.beginPath(), g.moveTo(72, 34), g.lineTo(98, 54), g.lineTo(72, 74), g.fill(); g.restore(); g.save(), g.translate(64, 64), g.rotate(m ? -Math.PI / 4 : Math.PI / 4), fill(red, -52, -5, 104, 10), g.restore(); };
  R(12, '右折禁止', () => bent(false));
  R(13, '左折禁止', () => bent(true));
  R(14, '直進', () => { disc(66, '#ffffff'), disc(61, blue); g.fillStyle = '#ffffff', g.beginPath(); for (const [x, y] of [[64, 14], [92, 52], [74, 52], [74, 110], [54, 110], [54, 52], [36, 52]]) g.lineTo(x, y); g.fill(); });
  R(15, '学校、幼稚園、保育所等あり', (w, h) => { fill('#0d0d0d', 0, 0, w, h), shape([[64, 7], [121, 64], [64, 121], [7, 64]], '#f4c20d'); walker(51, 66, 0.72, '#0d0d0d', true), walker(78, 68, 0.62, '#0d0d0d', true); });

  return done();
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
  const signs = await page.evaluate(draw, false), names = await page.evaluate(draw, true), cells = [...signs.cells, ...names.cells];
  await browser.close();
  fs.rmSync(path.dirname(page0), { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
  for (const [name, p] of [['signs', signs], ['names', names]]) save(`${name}.webp`, p.big), save(`${name}-1k.webp`, p.small);
  fs.writeFileSync(path.join(__dirname, '../../src/game/city/signs.json'), `[\n${cells.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n]\n`);
  console.log(`${cells.length} signs, ${['signs', 'signs-1k', 'names', 'names-1k'].map((f) => `${f} ${(fs.statSync(path.join(OUT, `${f}.webp`)).size / 1e3).toFixed(0)} kB`).join(', ')}`);
})();
