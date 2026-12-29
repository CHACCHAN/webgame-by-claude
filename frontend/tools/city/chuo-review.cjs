// Driver and photo viewpoints read by west-review.cjs --chuo. Photos stay local.
module.exports = {
  views: require('../../../docs/realism/views/chuo.json'),
  base: '73442fb6',
  title: '新宿　中央通りと北通りの高層ビル',
  stem: 'chuo',
  folder: 'ch-',
  names: {
    c01: ['西口の南から', 'c01'], c04: ['中央通りを東へ', 'c04'], c05: ['北通りの交差点から', 'c05', 'ch08'],
    cw0: ['中央通り　駅前から西へ', 'c01'], ce1: ['中央通り　地下道の入口へ', 'c04'],
    n2: ['北通り　東通り交差点へ', 'c05'], n3: ['北通り　交差点を東へ', 'c05', 'ch07'],
    w1: ['東通り　南へ', 'ch00'], w2: ['東通り　北へ', 'ch02'], m0: ['議事堂通り　北へ', 'ch03'],
    fold: ['西面の折板と出窓', 'ch00'], step: ['南からの見上げ', 'ch02'],
    mast: ['駅前から見た屋上アンテナ', 'c01', 'ch06', 'ch08'],
    edge: ['東の角と妻面', 'c01'], void: ['東面の大筋かい', 'ch04', 'ch05'],
    glass: ['中央通り南東からの全景', 'ch05', 'ch06'], frame: ['北西の角から', 'ch03', 'ch05'],
    core: ['東通り側の機械室', 'ch05'],
    brace: ['北東からの見上げ', 'ch05'], high: ['屋上と街路の位置関係', 'ch08'], far: ['駅前からの遠景', 'c01'],
  },
  sheets: [
    ['chuo-center', '中央通り　折板の塔', ['dawn-chuo-c05', 'dawn-chuo-fold', 'night-chuo-step', 'rain-chuo-w2']],
    ['chuo-mitsui', '中央通り　黒いガラスと大筋かい', ['dawn-chuo-glass', 'dawn-chuo-void', 'night-chuo-brace', 'rain-chuo-m0']],
  ],
};
