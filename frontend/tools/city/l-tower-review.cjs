// The reference photos are used only for measurement. Both sides of
// the private slider and the public sheet are in-game frames.
module.exports = {
  views: require('../../../docs/realism/views/l-tower.json'),
  base: 'afc60317', title: '西新宿　エルタワー', stem: 'elt', folder: 'kl-', pageName: 'l-tower', supplement: 'night',
  names: {
    circle: ['北通りから東を見る'], bands: ['損保本社と繭の間'], gateway: ['西の交差点から'],
    west: ['西壁を見上げる'], foot: ['西側の足元'], seam: ['水平窓と縦目地'],
    south: ['南の壁面'], east: ['駅側の段差'], atrium: ['ガラスの玄関'], portal: ['テラスの入口'],
    street: ['東側の歩道から'], skylight: ['ガラス屋根の頂部'], ribbon: ['窓の間隔'],
    upper: ['北東からの段差'], step: ['中ほどの屋上'], roof: ['屋根とトップライト'],
    top: ['南西の屋上'], horizon: ['隣棟による遮蔽'],
  },
  sheets: [
    ['l-tower', '西新宿　エルタワー', ['dawn-elt-bands', 'dawn-elt-east', 'dawn-elt-skylight', 'night-elt-east']],
  ],
};
