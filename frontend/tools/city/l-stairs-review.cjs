// Pair the same deck on both surveys, including the view from its lower foot.
module.exports = {
  views: require('../../../docs/realism/views/l-stairs.json'),
  base: '16f63c2f', title: '新宿駅西口　ハルク南側の階段と上屋', stem: 'els', folder: 'ks-', pageName: 'l-stairs', supplement: 'night',
  names: {
    lower: ['地上から上り口'],
    base: ['階段と床の境'],
    up: ['上り口から踊り場'],
    down: ['上段から踊り場'],
    upper: ['踊り場から上段'],
    profile: ['歩道側の手すりと段'],
    high: ['階段と上屋の位置'],
    side: ['道路側からの断面'],
    roof: ['上屋の支柱と屋根'],
    curb: ['縁石と上屋の入口'],
    beneath: ['踊り場の下'],
    entry: ['エスカレーターの上り口'],
  },
  sheets: [
    ['l-stairs', '新宿駅西口　ハルク南側の階段', ['dawn-els-up', 'dawn-els-down', 'dawn-els-high', 'night-els-curb']],
  ],
};
