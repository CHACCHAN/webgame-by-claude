// The sight lines both over the plaza and on its two elevated approaches.
module.exports = {
  views: require('../../../docs/realism/views/tocho.json'),
  base: 'baeed0ca',
  title: '新宿　都庁前と議事堂通り',
  stem: 'tocho',
  folder: 'tp-',
  names: {
    tp00: ['議事堂通りから見た東正面', 'tp00'], tp02: ['都民広場から東を望む', 'tp02'],
    tp03: ['中央通りと東通りの交差点から', 'tp03'], tp04: ['南西からの二棟', 'tp04'],
    tp05: ['ふれあい通りを西へ', 'tp05'], tp06: ['北からの妻面', 'tp06'],
    east: ['正面玄関と窓の下端', 'tp00'], deck: ['都庁通りから都民広場へ', 'tp02'],
    arch: ['広場から張り出しを見上げる', 'tp02'], wing: ['広場南側の窓列', 'tp02'],
    tile: ['本館の外壁', 'tp02', 'tp04'], porch: ['議事堂通りからホテルへ', 'tp04'],
    aerial: ['南からの広場と街路', 'tp00', 'tp02'], roof: ['二棟の屋上', 'tp02', 'tp04'],
    linkw: ['ふれあい通り　西向き', 'tp07'], linke: ['ふれあい通り　東向き', 'tp07'],
    link: ['本庁舎間の連絡通路', 'tp07'],
    tn0: ['都庁通り　北の連絡通路へ', 'tp02'], tn1: ['都庁通り　連絡通路下', 'tp02'],
    ts0: ['都庁通り　南の連絡通路へ', 'tp02'], gn1: ['議事堂通り　中央通りの上', 'tp03'],
    gn3: ['議事堂通り　南へ', 'tp00'], gs1: ['議事堂通り　北へ', 'tp04', 'tp00'],
    fw: ['ふれあい通り　東側から', 'tp05'], en: ['東通り　南へ', 'tp03'], es: ['東通り　北へ', 'tp05'],
  },
  sheets: [
    ['tocho-link', '都庁前　ふれあい通りの開通', ['dawn-tocho-linke', 'dawn-tocho-linkw', 'night-tocho-linke', 'rain-tocho-linkw']],
    ['tocho-assembly', '都庁前　議場と都民広場', ['dawn-tocho-tp02', 'dawn-tocho-tp00', 'night-tocho-arch', 'rain-tocho-tn1']],
    ['tocho-plaza', '都庁前　議事堂通りのホテル', ['dawn-tocho-tp04', 'night-tocho-tp06', 'dawn-tocho-tile', 'rain-tocho-gs1']],
  ],
};
