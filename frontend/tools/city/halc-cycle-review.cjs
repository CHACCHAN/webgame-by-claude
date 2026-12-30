// Reuse the camera, time and position checks from the west entrance.
const assert = require('node:assert/strict');
const views = require('../../../docs/realism/views/halc-cycles.json');

function checkExtra(index) {
  const before = index('before'), after = index('after');
  const gl = process.argv.includes('--webgl') && index('gl2');
  for (const [id, , , { watch, tod }] of views) for (const hour of tod) {
    const key = hour + '-' + id;
    function positions(row) {
      return watch.map(actor => {
        const p = row.watched.find(w => w.id === actor);
        assert(p && p.drawn && p.there > .5 && p.ndc.every(v => Math.abs(v) < 1), key);
        return p.position;
      });
    }
    const a = before(key), b = after(key);
    const old = positions(a), moved = positions(b);
    if (gl) assert.deepEqual(positions(gl(key)), moved, key);
    console.log(key, old, moved);
  }
}

module.exports = {
  views, checkExtra, detail: 3, base: '02ff4519',
  title: '新宿駅西口　駐輪列と歩く人', stem: 'hb', folder: 'hb-', pageName: 'halc-cycles', supplement: 'night',
  names: {
    'aisle': ['東から西へ'],
    'angle': ['角を回る二人'],
    'west': ['西の柱と駐輪列の端'],
    'poster': ['立て看板と西の駐輪列'],
    'bicycle': ['駐輪列に沿う歩行者'],
    'racks': ['歩道と駐輪列'],
    'fold': ['東棟と西棟の継ぎ目'],
    'load': ['西の通用口から出る人'],
    'nose': ['東角からの駐輪列'],
    'pole': ['前輪と沿道の柱'],
    'belt': ['密集した駐輪の脇'],
    'baskets': ['かごとサドルの間隔'],
    'track': ['駐輪と店先の間を歩く人'],
    'gate': ['荷受け口の前'],
    'reverse': ['雨の日の駐輪列'],
    'warning': ['黄色い誘導ブロックとの距離'],
    'gap': ['列の合間を通る人'],
    'late': ['夜明けと夜の通り'],
    'net': ['集積所と網'],
    'pickup': ['集積所と脇の通り道'],
    'stack': ['区画をまたぐごみ袋'],
    'bags': ['通用口の前のごみ袋'],
    'look': ['西の角と店先'],
  },
  sheets: [
    ['halc-cycles', '新宿西口　自転車の脇を通る', ['dawn-hb-belt', 'night-hb-gate', 'night-hb-pole', 'rain-hb-gap']],
    ['halc-spacing', '新宿西口　駐輪の間隔とかごの向き', ['dawn-hb-racks', 'dawn-hb-baskets', 'night-hb-poster', 'night-hb-west']],
    ['halc-net', '新宿西口　集積所の歩道', ['dawn-hb-net', 'dawn-hb-pickup', 'night-hb-stack', 'rain-hb-bags']],
  ],
};
