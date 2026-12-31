// The first three cameras match the measured reference photographs.
// The frames shown in the comparison are renders only.
const assert = require('node:assert/strict');

function checkExtra(index, checkCamera) {
  function check(label, file, detail, side) {
    const frame = index(side, label), gl2 = detail === 1 && process.argv.includes('--webgl') && index('gl2', label);
    for (const [id, from, at, opt] of file) for (const hour of opt.tod) {
      const key = hour + '-' + id, a = frame(key);
      checkCamera(key, a, hour, from, at, opt, detail);
      if (gl2) {
        const b = gl2(key);
        checkCamera(key, b, hour, from, at, opt, detail);
        // GL uses a different normalised depth. Compare positions in the world.
        const actors = m => m.watched.map(({ id, position, drawn, there }) => ({ id, position, drawn, there }));
        assert.deepEqual(actors(a), actors(b), key);
      }
      const inside = a.watched.filter(w => w.drawn && w.there > 0.5 && w.ndc.every(v => Math.abs(v) <= 1));
      // Medium leaves out the two late arrivals. The empty opening is a useful control.
      if (id === 'hst-fold') assert.equal(a.watched.length, 0, key);
      else assert.deepEqual(inside.map(w => w.id).sort(), [...opt.watch].sort(), key);
      console.log(key, inside.map(w => w.id));
    }
  }
  if (process.argv.includes('--walk')) check('hst', require('../../../docs/realism/views/halc-walk.json'), 1, 'after');
  if (process.argv.includes('--detail')) check('hhi', require('../../../docs/realism/views/halc-detail.json'), 2, 'high');
}

module.exports = {
  checkExtra,
  views: require('../../../docs/realism/views/halc.json'),
  base: '4ebf079a', title: '新宿駅西口　歩道橋に面する百貨店', stem: 'hal', folder: 'ha-', pageName: 'halc', supplement: 'night',
  names: {
    front: ['西口広場からの正面'],
    bus: ['バス乗り場の向こう'],
    corner: ['南東側から見た全景'],
    right: ['交差点側の面取り'],
    left: ['西の曲面と歩道橋'],
    wing: ['西面の縦長の窓'],
    upper: ['正面の窓と垂れ幕'],
    tower: ['屋上の塔'],
    roof: ['塔と屋根の形'],
    net: ['南東からの防球網'],
    back: ['北面と塔屋'],
    north: ['北の通りから見上げる'],
    east: ['東の道から'],
    street: ['西の歩道と店舗'],
    walk: ['エルタワーから'],
    arcade: ['デッキと入口'],
    entrance: ['階段上の入口'],
    low: ['階段下の歩道'],
    passage: ['歩道から階段へ'],
    door: ['店先と路面'],
    paving: ['南東の歩道'],
    track: ['交差点から上屋と奥の棟'],
  },
  sheets: [
    ['halc', '新宿駅西口　百貨店と屋上の塔', ['dawn-hal-front', 'dawn-hal-corner', 'dawn-hal-roof', 'night-hal-bus']],
    ['halc-landing', '新宿駅西口　歩道橋と入口', ['dawn-hal-walk', 'dawn-hal-arcade', 'dawn-hal-low', 'night-hal-street']],
  ],
};
