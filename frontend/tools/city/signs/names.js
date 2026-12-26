// The second sheet: the plates of the houses' tenants (N), drawn on 256 × 128 and laid down at 176 × 88, 64 of the evening and 64 of the day:
// the floor, the trade, the name; below them forty-nine fascias (G, `again.js`). Three of four real ones are white or cream with one or two inks, whatever colours the tenant likes.
/* global window */
window.SHEETS.names = () => {
  const K = window.KIT(), { g, text, fill, disc, poly, box, round, cell } = K;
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
    const luma = (c) => { const v = parseInt(c.slice(1), 16); return ((v >> 16) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255; };
    /** the heavy faces the signwriters' shops use where the list asks for the same few */
    const FACE = { kaku: ['goth', 'ud', 'kaku'], kakub: ['ud', 'gothm', 'ud'], mincho: ['serif', 'serifm', 'mincho'], round: ['maru', 'ud', 'round'], brush: ['boku', 'brush', 'serif'], antique: ['serifm', 'antique', 'tokumin'], decol: ['decol', 'serifm', 'maru'], pop: ['maru', 'pop', 'goth'], potta: ['boku', 'potta', 'goth'], reggae: ['boku', 'goth', 'reggae'], rock: ['ud', 'rock', 'goth'], dela: ['dela', 'goth', 'goth'], yusei: ['yusei', 'maru', 'boku'] };
    N.forEach(([floor, trade, name, bg0, fg0, sub0, font0, lit = 1], i) => {
      const long = [...name].length, die = (i * 7919 + 13) % 97, dark = luma(bg0) < 0.45, white = dark && die % 10 < (i < 64 ? 5 : 6), letters = !white && luma(bg0) < 0.13 && lit > 0;
      // (a dark or loud ground turned round: its colour is the ink then)
      const bg = white ? ['#fbfaf5', '#f7f3e6', '#fdfdfb'][die % 3] : bg0, fg = white ? (luma(bg0) < 0.08 ? '#1a1613' : bg0) : fg0, sub = white ? (luma(sub0) > 0.6 ? bg0 : sub0) : sub0, font = FACE[font0]?.[(die >> 1) % 3] ?? font0;
      cell('N', i, (i % 11) * 176, Math.floor(i / 11) * 88, 176, 88, { name: `${trade} ${name}`.trim(), bg, lit, make: lit === 0 ? 'plate' : letters ? 'letters' : undefined, floor: floor[0] === 'B' ? -floor[1] : +floor[0], ground: bg }, () => {
        const w = 256, h = 128;
        g.scale(176 / w, 88 / h);
        const m = 16, way = (i * 7 + long) % 7, F = floor.replace(/^(\d)F$/, '$1F'), ink = sub === bg ? fg : sub;
        const badge = (x, y, s) => { disc(x + s / 2, y + s / 2, s / 2, ink), text(F, x + s * 0.16, y + s * 0.26, s * 0.68, s * 0.48, 'latin', bg, { stretch: 1.3 }); };
        const phone = `0000-${20 + (i % 70)}-${1000 + ((i * 611) % 8999)}`;
        if (!trade || long > 7) {
          text(name, m, trade ? 52 : 40, w - 2 * m, trade ? 40 : 46, font, fg, { stretch: 1.5 });
          text(F, w - m - 34, 14, 34, 22, 'latin', ink);
          if (trade) text(trade, m, 16, w - 80, 20, 'ud', ink, { align: 'left' });
          text(phone, m, 104, 96, 11, 'latinl', fg, { align: 'left' });
        } else if (way === 0) {
          text(F, w - 56, 14, 40, 32, 'latin', ink), text(trade, m, 18, w - 90, 22, 'ud', ink, { align: 'left' });
          text(name, m, 52, w - 2 * m, 56, font, fg, { stretch: 1.35 });
        } else if (way === 1) {
          text(trade, m, 12, 26, h - 24, 'serifm', ink, { upright: true });
          text(name, 58, 30, w - 58 - m, 66, font, fg, { stretch: 1.35 });
        } else if (way === 2) {
          text(name, m, 12, w - 2 * m, 62, font, fg, { stretch: 1.35 });
          fill(ink, 0, 86, w, 42), text(trade, 18, 95, w - 96, 24, 'goth', bg, { align: 'left' }), text(F, w - 58, 94, 42, 27, 'latin', bg);
        } else if (way === 3) {
          text(trade, m, 16, w - 2 * m, 18, 'ud', ink, { stretch: 1.1 }), text(name, 28, 42, w - 56, 52, font, fg, { stretch: 1.3 }), text(`${F}  ${phone}`, 60, 106, w - 120, 12, 'latinl', fg);
        } else if (way === 4) {
          badge(12, 34, 60), text(trade, 84, 18, w - 98, 20, 'ud', ink, { align: 'left' }), text(name, 84, 48, w - 98, 56, font, fg, { stretch: 1.4, align: 'left' });
        } else if (way === 5) {
          fill(ink, 0, 0, 70, h), text(F, 12, 40, 46, 46, 'latin', bg), text(name, 82, 20, w - 94, 54, font, fg, { stretch: 1.4 }), text(trade, 82, 90, w - 94, 20, 'ud', fg);
        } else {
          // only the name, with room round it
          text(name, 40, 36, w - 80, 48, font, fg, { stretch: 1.15 }), text(`${trade}  ${F}`, 70, 98, w - 140, 14, 'udr', fg);
        }
      });
    });
  window.FASCIAS(K).forEach(([name, body, lit = 1, make], i) => cell('D', i, (i % 5) * 384, 1056 + Math.floor(i / 5) * 96, 384, 96, { name, lit, make }, () => (g.scale(0.75, 0.75), body(512, 128))));
  window.STATION(K);
  void poly, void box, void round;
  return K.done();
};
