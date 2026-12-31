// Both regions contribute paths. At dawn hn-chalk shows the same
// opening between visits, as a check on what actually lies behind.
const assert = require('node:assert/strict');
const views = require('../../../docs/realism/views/halc-north.json');

function checkExtra(index, checkCamera) {
  const before = index('before'), after = index('after');
  const gl = process.argv.includes('--webgl') && index('gl2');
  const high = process.argv.includes('--detail') && index('high');
  const subset = new Set(['hn-cut', 'hn-poster', 'hn-west-in', 'hn-fold', 'hn-bank', 'hn-rain']);
  const people = frame => frame.watched.filter(w => w.drawn && w.there >= .5 && w.ndc.every(v => Math.abs(v) <= 1))
    .sort((a, b) => a.id - b.id);
  const positions = row => row.map(({ id, position }) => ({ id, position }));
  for (const [id, from, at, opt] of views) {
    if (!opt.watch.length) continue;
    for (const hour of opt.tod) {
      const key = hour + '-' + id;
      const old = people(before(key)), now = people(after(key));
      const ids = key === 'dawn-hn-chalk' ? [] : opt.watch;
      for (const row of [old, now]) assert.deepEqual(row.map(w => w.id), ids, key);
      if (id === 'hn-angle' || id === 'hn-cut') {
        const [a, b] = now;
        const distance = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
        const pixels = Math.hypot((a.ndc[0] - b.ndc[0]) * 640, (a.ndc[1] - b.ndc[1]) * 360);
        console.log(key, 'pair', distance.toFixed(3), 'm', pixels.toFixed(1), 'px');
        assert(distance > .48 && pixels > 65, 'Inspect the two shoulders');
      }
      if (gl) assert.deepEqual(positions(now), positions(people(gl(key))), key);
      if (high && subset.has(id)) {
        const frame = high(key);
        checkCamera(key, frame, hour, from, at, opt, 2);
        assert.deepEqual(positions(now), positions(people(frame)), key);
      }
      console.log(key, old.map(w => w.position), now.map(w => w.position));
    }
  }
}

module.exports = {
  views, checkExtra, detail: 3,
  base: 'debd72de', title: '新宿駅西口　百貨店裏の通り', stem: 'hn', folder: 'hn-', pageName: 'halc-north', supplement: 'night',
  names: {
    roof: ['屋上と通りの両側'],
    rise: ['北の通りから見上げる'],
    aisle: ['東から西へ'],
    west: ['西側の三段の窓'],
    service: ['通用口と低い棟'],
    sills: ['窓下の水切り'],
    eaves: ['壁の縦の列'],
    deck: ['低い棟の屋上'],
    court: ['路地の二つの避難階段'],
    stair: ['上から見た踊り場'],
    turn: ['北東の角を曲がる人'],
    cut: ['東から見た二人の間隔'],
    angle: ['角を真上に近い位置から'],
    poster: ['北面の看板の前を通る人'],
    bank: ['面取りした柱と東の入口の室内'],
    east: ['東の店舗と通用口の境'],
    leaf: ['東端の通用口'],
    twin: ['二つの来訪先を持つ開口'],
    'west-in': ['西側の通用口'],
    lit: ['西端の通用口'],
    side: ['低い棟から外へ'],
    chalk: ['西側の立て看板'],
    board: ['ガラスの戸口の脇'],
    rain: ['雨の日の傘立て'],
    bicycle: ['駐輪列から壁へ'],
    racks: ['東側の歩道'],
    edge: ['西曲面の敷石から歩道へ'],
    fold: ['二つの棟のつなぎ目'],
    landing: ['東から入口へ'],
    load: ['西の通用口から出る人'],
    drain: ['壁の上から接続を確認'],
  },
  sheets: [
    ['halc-north', '新宿西口　北の窓と通用口', ['dawn-hn-west', 'dawn-hn-sills', 'night-hn-leaf', 'night-hn-twin']],
    ['halc-return', '新宿西口　北東の角と荷受け口', ['night-hn-cut', 'night-hn-angle', 'night-hn-poster', 'night-hn-fold']],
    ['halc-alley', '新宿西口　路地と店舗の足元', ['dawn-hn-court', 'night-hn-chalk', 'night-hn-board', 'rain-hn-rain']],
  ],
};
