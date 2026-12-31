// New and old game frames only. The C05 source is for measurement.
const shared = {
  circle: ['北通りから東を見る'], open: ['車が通り過ぎたあと'], head: ['円形信号越しの二塔'],
  west: ['東通りからの正面'], turn: ['北西の角から'],
};
exports.towers = {
  views: require('../../../docs/realism/views/kita.json'),
  base: '20b18166', title: '北通り　コンクリートの二塔', stem: 'kita', folder: 'kt-', supplement: 'night',
  names: {
    ...shared, westwall: ['西塔の壁面'], north: ['二塔の北側'], roof: ['屋根の折れ目'],
    corner: ['南西の角から'], entrance: ['東塔の開口'], under: ['西塔の下から'],
    shape: ['東からの輪郭'], gap: ['二塔の間の開口'], forum: ['野村ビル前から'], foot: ['二塔の基部'],
  },
  sheets: [
    ['kita-towers', '北通り　コンクリートの二塔', ['dawn-kita-head', 'dawn-kita-west', 'dawn-kita-gap', 'night-kita-corner']],
  ],
};
exports.garden = {
  views: require('../../../docs/realism/views/kita-garden.json'),
  base: '52d6e862', title: '北通り　案内板と生垣', stem: 'kita', folder: 'kg-',
  pageName: 'kita-garden', supplement: 'night',
  names: {
    ...shared, panel: ['六つの区画'], case: ['金属の枠と銘板'], back: ['裏面と脚'], trim: ['石の縁と低木'],
    south: ['南からの見通し'], lot: ['北の折れ目'], plant: ['植栽を上から'],
    109: ['タイルまで109 m'], 111: ['タイルまで111 m'],
  },
  sheets: [
    ['kita-garden', '北通り　案内板と生垣', ['dawn-kita-west', 'dawn-kita-panel', 'dawn-kita-trim', 'night-kita-west']],
  ],
};
