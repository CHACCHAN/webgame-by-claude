// Contact sheets for west-review.cjs --cocoon. The private photos are
// ordinary links from the local comparison page only.
module.exports = {
  views: require('../../../docs/realism/views/cocoon.json'),
  base: '23b2d851',
  title: '新宿西口　繭形の塔とホール',
  stem: 'cocoon',
  folder: 'c-',
  names: {
    c00: ['駅前の工区から', 'c00'], c01: ['南東の交差点から', 'c01'], c02: ['西口広場の南から', 'c02'],
    c04: ['中央通りから東へ', 'c04'], c05: ['北通りから東へ', 'c05'], c06: ['西口バス乗り場から', 'c06'],
    west: ['地下から見上げる塔', 'w00'], open: ['仮設の桁と塔', 'w21'], seam: ['駅側のラウンジ', 'c06'],
    hall: ['ホール東面の外装', 'c06'], entry: ['広場南側の歩道', 'c01'], street: ['西側の足元', 'c04'],
    eye: ['上部の楕円窓', 'c01'], roof: ['三つの面が集まる塔頂'], site: ['塔と低層部の配置'],
  },
  sheets: [
    ['cocoon', '西口　繭形の塔とホール', ['dawn-cocoon-c01', 'dawn-cocoon-c06', 'dawn-cocoon-c04', 'night-cocoon-c00']],
    ['cocoon-detail', '西口　楕円窓と三角の外装', ['dawn-cocoon-eye', 'rain-cocoon-hall', 'dawn-cocoon-site', 'night-cocoon-west']],
  ],
};
