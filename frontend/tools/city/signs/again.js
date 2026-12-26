// Fifty more fascias (D, 384 × 96, below the tenants' plates on their sheet: `names.js` calls this): by the kind of shop, in the
// order of `GOES` in `src/game/city/signs.ts`. Drawn on 512 × 128 as the others are. Every name is invented.
/* global window */
window.FASCIAS = (K) => {
  const { g, rnd, text, fill, disc, poly, box, round, down, arrow, wood, seal } = K;
  const W0 = '#fbfaf5', RED = '#d4000f', YEL = '#ffd800', GRN = '#00843c', BLU = '#00479d', INK = '#161412', CREAM = '#f6eeda';
  const ring = (x, y, r, c, t) => { g.strokeStyle = c, g.lineWidth = t, g.beginPath(), g.arc(x, y, r, 0, 7), g.stroke(); };
  /** the fifth part of real fascias: a name, a telephone number, what it sells, in one ink on white */
  const plain = (a, b, tel, ink, bg = W0, font = 'ud') => (w, h) => { fill(bg, 0, 0, w, h), text(a, 24, 26, 300, 76, font, ink, { stretch: 1.25, align: 'left' }), text(b, 344, 30, 146, 24, 'ud', ink, { stretch: 1.35 }), text(tel, 344, 74, 146, 22, 'latin', ink); };
  return [
    // ---- store
    ['酒のみなと屋', (w, h) => { fill('#f4efe0', 0, 0, w, h), fill('#1c3f7a', 0, 0, 116, h); text('酒', 22, 20, 72, 88, 'boku', '#fff'), text('みなと屋', 140, 18, 230, 66, 'serif', INK), text('和洋酒・たばこ・塩', 140, 94, 230, 20, 'ud', '#1c3f7a'), text('配達いたします', 392, 24, 100, 22, 'ud', RED, { stretch: 1.4 }), text('0000-41-2208', 392, 78, 100, 18, 'latin', INK); }, 0.9],
    ['百円の森', (w, h) => { fill('#e4007f', 0, 0, w, h); disc(66, 64, 50, '#fff'), text('100', 26, 42, 80, 44, 'latin', '#e4007f', { stretch: 1.3 }), text('ひゃくえんの森', 134, 28, 356, 58, 'maru', '#fff', { stretch: 1.25 }), text('全品 税抜100円', 134, 98, 200, 18, 'ud', '#ffe0ef', { align: 'left' }); }],
    ['青果 八百かね', (w, h) => { fill(GRN, 0, 0, w, h), fill(YEL, 0, 104, w, 24); text('八百かね', 30, 12, 290, 82, 'boku', '#fff'), text('青果', 350, 18, 130, 48, 'goth', YEL), text('毎日朝市', 356, 74, 118, 22, 'ud', '#fff'), text('旬のくだもの  地方発送', 120, 107, 272, 18, 'ud', '#0a4a22'); }, 0.9],
    ['ミニスーパー ことり', (w, h) => { fill('#fff', 0, 0, w, h), fill('#f39800', 0, 0, w, 18), fill('#e60012', 0, 110, w, 18); poly([[50, 74], [92, 42], [100, 60], [116, 58], [104, 74], [84, 92], [58, 90]], '#f39800'), disc(92, 56, 4, '#fff'); text('ことりマート', 136, 34, 260, 60, 'maru', '#e60012'), text('深夜1時まで', 408, 52, 88, 24, 'ud', INK, { stretch: 1.4 }); }],
    // ---- drugs
    ['ドラッグ みのり', (w, h) => { fill('#fff', 0, 0, w, h), fill('#e60012', 0, 0, w, 84); text('ドラッグみのり', 20, 10, 380, 64, 'goth', '#fff', { stretch: 1.35 }), round(412, 12, 84, 60, 6, YEL), text('薬', 432, 18, 44, 48, 'goth', RED), text('日用品・化粧品・食品', 24, 92, 220, 28, 'goth', '#e60012', { stretch: 1.4 }), text('毎日安い', 380, 90, 116, 32, 'goth', BLU); }, 1.05],
    ['調剤薬局 はこべ', (w, h) => { fill('#e8f3ee', 0, 0, w, h); disc(62, 64, 40, '#0b8a6a'), fill('#fff', 53, 40, 18, 48), fill('#fff', 38, 55, 48, 18); text('はこべ薬局', 126, 24, 260, 56, 'ud', '#0b6a52'), text('処方せん受付  どの病院でも', 126, 92, 260, 18, 'udr', '#335', { align: 'left' }), text('調剤', 416, 34, 72, 50, 'ud', '#0b8a6a'); }],
    ['相談薬舗 椿', (w, h) => { wood(w, h, '#4a3018', '#38220f'); text('椿薬舗', 92, 18, 220, 88, 'boku', '#f3dfae'), text('漢方・養生相談', 346, 48, 134, 26, 'serifm', '#f3dfae'), seal(36, 44, 38, '薬'); }, 0.5, 'panel'],
    // ---- ramen, noodles, quick meals
    ['中華そば 平つか', (w, h) => { fill(RED, 0, 0, w, h); for (const y of [6, 112]) for (let k = 0; k < 13; k++) box(8 + k * 40, y, 26, 10, YEL, 3); text('中華そば', 34, 26, 196, 74, 'boku', '#fff'), text('平つか', 262, 22, 220, 82, 'boku', YEL); }],
    ['カレーの蔵', (w, h) => { fill('#f3b700', 0, 0, w, h), fill('#5a1c0a', 0, 92, w, 36); text('カレーの蔵', 26, 10, 300, 74, 'goth', '#5a1c0a'), g.save(), disc(410, 46, 36, '#fff8e6'), disc(422, 46, 24, '#7a3a10'), g.restore(), text('辛さえらべる 1辛〜10辛  テイクアウト', 40, 98, 432, 24, 'ud', '#ffe9a8', { stretch: 1.4 }); }, 1.05],
    ['牛めし 三角', (w, h) => { fill('#e35a0a', 0, 0, w, h); poly([[60, 22], [104, 100], [16, 100]], '#fff'), text('牛', 40, 54, 40, 40, 'goth', '#e35a0a'), text('さんかく', 126, 26, 220, 70, 'goth', '#fff'), text('牛めし・定食', 366, 26, 130, 30, 'goth', YEL, { stretch: 1.4 }), text('24時間', 366, 68, 130, 34, 'goth', '#fff'); }, 1.1],
    ['手打うどん 麦の穂', (w, h) => { fill('#f2ead8', 0, 0, w, h); text('手打', 34, 24, 34, 78, 'serif', '#7a4a1a', { upright: true }), text('麦の穂', 100, 16, 250, 94, 'boku', INK), text('うどん', 384, 36, 104, 54, 'boku', '#a3281a'); }, 0.85],
    ['餃子の月', (w, h) => { fill('#13110f', 0, 0, w, h); disc(74, 64, 46, YEL), disc(92, 56, 42, '#13110f'); text('餃子の月', 150, 18, 250, 72, 'goth', '#fff'), text('一皿 280円', 150, 98, 160, 22, 'goth', YEL, { align: 'left' }), text('持帰り', 422, 22, 34, 88, 'goth', '#ff5a2a', { upright: true }); }, 1, 'letters'],
    // ---- izakaya and what is eaten with drinks
    ['炉ばた 灯台守', (w, h) => { wood(w, h, '#241509', '#170d05'); text('灯台守', 40, 14, 290, 100, 'boku', '#fff3d8'), text('炉ばた', 366, 26, 116, 38, 'serif', '#ffb45a'), text('旬の魚と酒', 366, 80, 116, 20, 'serifm', '#fff3d8'); }, 0.6, 'panel'],
    ['串かつ ふじ江', (w, h) => { fill('#fff', 0, 0, w, h), fill(RED, 0, 0, w, 12), fill(RED, 0, 116, w, 12); text('串かつ', 24, 26, 190, 76, 'goth', RED), text('ふじ江', 238, 28, 180, 72, 'boku', INK), text('二度づけ', 440, 20, 24, 88, 'goth', RED, { upright: true }), text('お断り', 472, 28, 22, 70, 'goth', RED, { upright: true }); }, 1.05],
    ['焼肉ホルモン 五郎', (w, h) => { fill('#0f0c0b', 0, 0, w, h); text('五郎', 26, 8, 180, 112, 'boku', '#ff3a1a'), text('焼肉', 236, 14, 120, 54, 'goth', '#fff'), text('ホルモン', 236, 76, 120, 38, 'goth', '#fff'), text('食べ放題', 376, 18, 120, 38, 'goth', YEL), text('2,980円', 376, 66, 120, 46, 'goth', YEL, { stretch: 1.5 }); }, 1.1, 'letters'],
    ['鮨 汐見', (w, h) => { fill('#efe6d2', 0, 0, w, h); text('鮨', 150, 16, 90, 94, 'boku', INK), text('汐見', 268, 34, 120, 60, 'serif', INK), seal(410, 70, 28, '生'); }, 0.75],
    ['もつ焼 金たろう', (w, h) => { fill(YEL, 0, 0, w, h), fill(INK, 0, 0, 150, h); text('もつ焼', 16, 34, 118, 60, 'boku', YEL), text('金たろう', 170, 12, 320, 78, 'boku', INK), text('ホッピー 390円  レバー 100円', 176, 98, 310, 22, 'goth', RED, { stretch: 1.4 }); }, 1.1],
    ['おでん たぬき', (w, h) => { fill('#5a2412', 0, 0, w, h); ring(76, 64, 42, '#f2c879', 5), poly([[76, 34], [100, 72], [52, 72]], '#f2c879'), fill('#f2c879', 60, 78, 32, 14); text('おでん', 146, 26, 160, 76, 'boku', '#ffe7bd'), text('たぬき', 330, 40, 150, 52, 'maru', '#ffe7bd'); }, 0.85],
    // ---- café
    ['喫茶 マロニエ', (w, h) => { fill('#7a1f1a', 0, 0, w, h), box(10, 10, w - 20, h - 20, '#e8c98a', 3); text('マロニエ', 120, 22, 272, 58, 'decol', '#fff2d2'), text('珈琲とサンドウィッチ', 156, 90, 200, 18, 'serifm', '#e8c98a'); }, 0.9],
    ['COFFEE STAND 波', (w, h) => { fill('#f4f3ef', 0, 0, w, h); ring(70, 64, 34, '#1b1b1b', 6), fill('#f4f3ef', 60, 24, 60, 24); text('NAMI COFFEE', 132, 38, 280, 36, 'latinl', '#1b1b1b'), text('roasted in Shinjuku', 132, 86, 150, 15, 'latinl', '#777', { align: 'left' }); }, 0.95],
    ['名曲喫茶 みみずく', (w, h) => { fill('#12241f', 0, 0, w, h); text('みみずく', 144, 20, 224, 66, 'serif', '#ffe2a8'), text('名曲喫茶', 60, 28, 26, 78, 'serifm', '#ffe2a8', { upright: true }), text('MIMIZUKU', 164, 96, 184, 14, 'latinl', '#ffe2a8'), text('B1', 420, 38, 56, 50, 'latin', '#ffe2a8'); }, 0.85, 'letters'],
    // ---- clothes
    ['紳士服 ぎんやんま', (w, h) => { fill('#0d2a5a', 0, 0, w, h); text('紳士服', 28, 20, 130, 40, 'ud', '#fff'), text('ぎんやんま', 28, 70, 230, 40, 'ud', '#fff'), round(284, 14, 208, 100, 4, RED), text('二着目半額', 294, 24, 188, 46, 'goth', '#fff', { stretch: 1.4 }), text('スーツ 9,800円〜', 294, 80, 188, 24, 'goth', YEL, { stretch: 1.4 }); }, 1.05],
    ['きもの 花折', (w, h) => { fill('#f7f1ea', 0, 0, w, h); for (let k = 0; k < 5; k++) disc(76 + Math.cos(k * 1.257 - 1.57) * 20, 64 + Math.sin(k * 1.257 - 1.57) * 20, 14, '#c23a5a'); disc(76, 64, 8, YEL), text('きもの', 130, 40, 130, 44, 'serif', '#5a1a34'), text('花折', 290, 22, 150, 80, 'boku', '#5a1a34'); }, 0.9],
    ['靴 あゆみ', plain('くつの歩み', '靴・修理・合鍵', '0000-55-7012', '#23211f', '#efe9df', 'goth'), 0.9],
    ['NORTH LINE', (w, h) => { fill('#e9e9e6', 0, 0, w, h); text('NORTH LINE', 110, 42, 292, 44, 'latin', '#151515', { stretch: 1.05 }); }, 0.95],
    // ---- books, stationery
    ['まんが倉庫', (w, h) => { fill('#0068b7', 0, 0, w, h); text('まんが倉庫', 24, 10, 330, 72, 'goth', '#fff'), text('本・ゲーム・ホビー 高価買取', 24, 92, 330, 26, 'goth', YEL, { stretch: 1.4 }), round(378, 14, 116, 100, 6, YEL), text('買', 398, 24, 76, 80, 'goth', '#0068b7'); }, 1.05],
    ['文具 すみれ堂', plain('すみれ堂', '文具・事務用品', '0000-72-0940', '#3b2a78', '#f8f6ee', 'serif'), 0.9],
    ['古書肆 五月', (w, h) => { wood(w, h, '#6a4c2c', '#54391e'); text('五月書房', 96, 20, 260, 84, 'serif', '#fff1cf'), text('古書肆', 392, 22, 30, 84, 'serifm', '#fff1cf', { upright: true }), text('買入', 444, 32, 28, 62, 'serifm', '#fff1cf', { upright: true }); }, 0.45, 'panel'],
    // ---- hair, nails, massage
    ['カット専門 十分', (w, h) => { fill('#fff', 0, 0, w, h), fill('#0068b7', 0, 0, 14, h), fill('#d4000f', 498, 0, 14, h); text('10', 34, 14, 96, 98, 'latin', '#0068b7'), text('分カット', 142, 40, 176, 62, 'goth', INK), text('1,200円', 340, 20, 146, 58, 'latin', RED), text('予約なし', 340, 90, 146, 24, 'ud', INK); }, 1.05],
    ['理容 三代目', (w, h) => { fill('#f2efe6', 0, 0, w, h); for (let k = -1; k < 5; k++) poly([[20, 40 + k * 32], [64, 14 + k * 32], [64, 30 + k * 32], [20, 56 + k * 32]], k & 1 ? '#c4141c' : '#0b49a6'); fill('#f2efe6', 0, 0, 84, 12), fill('#f2efe6', 0, 116, 84, 12), fill('#f2efe6', 0, 0, 20, h), fill('#f2efe6', 64, 0, 24, h); text('理容 三代目', 112, 32, 270, 62, 'serif', INK), text('0000-13-3003', 400, 56, 94, 20, 'latin', INK); }, 0.9],
    ['ボディケア てのひら', (w, h) => { fill('#2f7a3b', 0, 0, w, h); text('てのひら', 24, 18, 230, 68, 'maru', '#fff'), text('もみほぐし', 280, 16, 212, 42, 'goth', YEL), text('60分 2,980円', 280, 68, 212, 42, 'goth', '#fff', { stretch: 1.4 }), text('朝5時まで', 24, 96, 120, 20, 'ud', '#d8f0c8', { align: 'left' }); }, 1.1],
    // ---- bank, tickets, insurance
    ['朧証券', (w, h) => { fill('#fff', 0, 0, w, h), fill('#8a1020', 0, 0, 96, h); poly([[20, 88], [40, 58], [54, 72], [78, 34], [78, 46], [54, 86], [40, 72], [26, 94]], '#fff'); text('朧証券', 128, 28, 200, 70, 'ud', '#8a1020'), text('新宿支店', 372, 46, 110, 34, 'ud', '#333'); }],
    ['金券 とんぼ', (w, h) => { fill(YEL, 0, 0, w, h), fill('#0b49a6', 0, 84, w, 44); text('金券ショップ とんぼ', 22, 12, 468, 62, 'goth', '#0b49a6', { stretch: 1.45 }), text('新幹線・商品券・切手 高価買取', 40, 92, 432, 28, 'goth', '#fff', { stretch: 1.45 }); }, 1.05],
    ['保険の相談所', plain('保険の相談所', '生命・損害・学資', '0000-90-1818', '#0b7a8a', '#fff'), 0.95],
    // ---- flowers
    ['花 ひとひら', (w, h) => { fill('#2a3a2a', 0, 0, w, h); text('ひとひら', 150, 26, 214, 60, 'decol', '#f6e9ea'), text('flower & green', 178, 96, 156, 15, 'latinl', '#b9cdb4'); }, 0.85, 'letters'],
    ['フローリスト 風見', (w, h) => { fill('#f3f1e6', 0, 0, w, h), fill('#8ab44a', 0, 0, w, 8), fill('#8ab44a', 0, 120, w, 8); for (const [x, c] of [[50, '#e4506a'], [84, '#f2b01a'], [66, '#7a5ac0']]) disc(x, x === 66 ? 84 : 52, 15, c), disc(x, x === 66 ? 84 : 52, 5, '#fff'); text('風見の花', 124, 30, 240, 66, 'maru', '#33691e'), text('配達 全国', 392, 50, 98, 26, 'ud', '#33691e'); }],
    ['花市場', (w, h) => { fill('#c2185b', 0, 0, w, h); text('花市場', 30, 14, 240, 96, 'boku', '#fff'), text('朝仕入れ 一束300円', 300, 22, 190, 34, 'goth', YEL, { stretch: 1.45 }), text('開店祝い・供花', 300, 74, 190, 30, 'goth', '#fff', { stretch: 1.4 }); }],
    // ---- bread and sweets
    ['ブーランジェリー 小径', (w, h) => { fill('#23344a', 0, 0, w, h); text('Komichi', 132, 14, 248, 66, 'latinl', '#fff6e0'), text('パンと菓子の店 小径', 156, 92, 200, 20, 'serifm', '#fff6e0'); }, 0.85, 'letters'],
    ['和菓子 千代紙', (w, h) => { fill('#efe4cd', 0, 0, w, h), fill('#7a1a2a', 0, 0, 74, h); text('御菓子司', 22, 10, 30, 108, 'serifm', '#fff', { upright: true }), text('千代紙', 110, 18, 260, 92, 'boku', INK), text('団子・大福', 402, 34, 90, 24, 'serifm', '#7a1a2a', { stretch: 1.4 }), text('創業明治', 402, 74, 90, 22, 'serifm', INK); }, 0.8],
    ['たいやき まめ吉', (w, h) => { fill('#e8b04a', 0, 0, w, h); poly([[26, 64], [48, 40], [92, 36], [116, 58], [140, 36], [136, 64], [142, 92], [116, 72], [92, 92], [48, 90]], '#8a4a14'), disc(50, 58, 4, '#fff'); text('たいやき', 162, 14, 210, 60, 'maru', '#5a2408'), text('まめ吉', 390, 24, 104, 52, 'boku', RED), text('あん・クリーム 180円', 164, 88, 240, 28, 'ud', '#5a2408', { align: 'left' }); }],
    // ---- cameras, telephones, second hand
    ['スマホ 光回線', (w, h) => { fill('#fff', 0, 0, w, h), fill('#ff6a00', 0, 0, w, 52); text('ケータイ・光回線 総合受付', 24, 10, 464, 34, 'goth', '#fff', { stretch: 1.45 }), text('のりかえ館', 24, 60, 260, 56, 'goth', '#ff6a00'), text('頭金0円', 310, 62, 180, 52, 'goth', RED, { stretch: 1.4 }); }, 1.1],
    ['メガネの視界', (w, h) => { fill('#fff', 0, 0, w, h); ring(48, 64, 26, '#0a4ea2', 8), ring(114, 64, 26, '#0a4ea2', 8), fill('#0a4ea2', 72, 58, 18, 8); text('メガネの視界', 160, 34, 260, 60, 'ud', '#0a4ea2'), text('5,500円', 430, 30, 66, 30, 'latin', RED), text('即日', 430, 72, 66, 28, 'goth', RED); }, 1],
    ['質 くろがね屋', (w, h) => { fill('#fff4b0', 0, 0, w, h); disc(66, 64, 52, RED), text('質', 32, 28, 68, 72, 'goth', '#fff'), text('くろがね屋', 130, 18, 210, 56, 'serif', INK), text('金・時計・カメラ', 136, 92, 190, 24, 'goth', INK, { stretch: 1.4 }), text('買取', 350, 12, 142, 66, 'goth', RED), text('0000-88-4040', 350, 92, 142, 24, 'latin', INK); }],
    // ---- games
    ['クレーン ぽんぽこ', (w, h) => { for (let k = 0; k < 16; k++) fill(k & 1 ? '#ff4fa0' : '#ffd23a', k * 32, 0, 32, h); round(40, 16, 432, 96, 20, '#fff'), text('ぽんぽこランド', 62, 24, 388, 54, 'maru', '#7a2ad0'), text('クレーンゲーム  プリントシール', 100, 86, 312, 18, 'goth', '#ff2f8a', { stretch: 1.4 }); }, 1.15],
    ['VR 雲海', (w, h) => { fill('#07060f', 0, 0, w, h); text('UNKAI', 30, 24, 250, 80, 'latin', '#7a5cff', { line: '#7a5cff', thick: 3, hollow: true }), text('遊べる映像館', 306, 44, 186, 38, 'maru', '#ff5ad0', { line: '#ff5ad0', thick: 2.4, hollow: true }); }, 1.1, 'neon'],
    // ---- parlours
    ['パチンコ 玉手箱', (w, h) => { down(w, h, '#ff3a1a', '#b00010'); text('玉手箱', 24, 8, 300, 112, 'goth', YEL, { line: '#fff', thick: 5 }), text('パチンコ', 348, 14, 148, 44, 'goth', '#fff'), text('スロット', 348, 70, 148, 44, 'goth', '#fff'); }, 1.3],
    ['スロット 銀輪', (w, h) => { fill('#0b1a3a', 0, 0, w, h); for (let k = 0; k < 26; k++) disc(10 + k * 20, 8, 5, k % 3 ? '#fff' : '#7fd0ff'), disc(10 + k * 20, 120, 5, k % 3 ? '#7fd0ff' : '#fff'); text('GINRIN', 34, 32, 210, 62, 'latin', '#fff'), text('スロット専門', 270, 34, 220, 58, 'goth', '#7fe0ff', { stretch: 1.4 }); }, 1.25, 'letters'],
    // ---- two more of whom there are most
    ['大衆割烹 まねき', (w, h) => { fill('#12386e', 0, 0, w, h), fill('#fff', 0, 0, w, 6), fill('#fff', 0, 122, w, 6); text('まねき', 190, 14, 220, 96, 'boku', '#fff'), text('大衆割烹', 24, 40, 146, 48, 'serif', '#ffe49a'), text('宴会', 438, 20, 44, 40, 'goth', '#ffe49a'), text('60名', 438, 72, 44, 34, 'goth', '#ffe49a'); }, 0.95],
    ['立呑み 一服', (w, h) => { fill('#c8321a', 0, 0, w, h); text('立呑み', 26, 30, 150, 66, 'boku', '#ffe9c0'), text('一服', 204, 8, 170, 110, 'boku', '#fff'), text('昼十二時より', 402, 20, 26, 92, 'serifm', '#ffe9c0', { upright: true }), text('千円で酔える', 448, 20, 26, 92, 'serifm', '#ffe9c0', { upright: true }); }, 1],
  ];
  void rnd, void arrow, void CREAM, void BLU, void GRN;
};
