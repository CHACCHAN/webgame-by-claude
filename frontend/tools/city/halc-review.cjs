// The first three cameras match the measured reference photographs.
// The frames shown in the comparison are renders only.
module.exports = {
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
