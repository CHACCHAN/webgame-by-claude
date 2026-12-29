# 新宿　中央通りと北通りの二棟

新宿センタービルと新宿三井ビルディングの外装を調べた。[新宿の配信パック](../SHINJUKU.md) を
基準に作業する。Xが東、Zが南。距離はm。写真は形状と明暗を読むために使い、画像や建物の名称・ロゴは
ゲームに入れない。撮影時期が異なる資料では、改修による違いに注意する。

## 形状の資料

- [運営会社の物件概要](https://scbm.co.jp/outline) と [大成建設の塗装工法報告](https://jcmanet.or.jp/bunken/symposium/1988/1988r43.pdf) から、
  54階建てで、幅3 m、高さ約3.6 mのプレキャスト板を折り、窓を突き出した外壁と読んだ。
  [BELCAの改修記録](https://www.belca.or.jp/fwp/wp-content/uploads/2025/07/prize20-2.pdf) にある
  13層間隔のベルトトラスを西側と南側の縦長の開口に合わせる。
  [超高層ビル部](https://skyscraperclub.com/?p=310) の長短辺64.4 mと43.4 mは面取り前の平面寸法の参考。
  同資料で軒高216 m、階高3.65 m。資料ごとの高さの違いがあり、ここでは既存の軒先215.5 mと立上り0.5 mを使う。
- [日本建築構造技術者協会の解説](https://jsca.or.jp/award/925/) と
  [日本免震構造協会の訪問記](https://www.jssi.or.jp/bussiness/shuppan_detail/kaishiback/87-homonki-shinjukumitsuibuild.pdf) から、
  三井は短辺の外側に6層にわたる筋かいが並ぶ。
  [BELCAの改修記録](https://www.belca.or.jp/fwp/wp-content/uploads/2025/07/prize7-3.pdf) で
  基本モジュール3.2 mと、筋かいの奥の機械室の吹き抜けを確認した。

## 撮影地点と資料写真

[繭形の塔の調査](cocoon.md) の C01、C04、C05 のカメラをそのまま使い、駅南東、中央通り西、北通りから見た
3方向を継続して比較する。ほかに西面や角を見上げる位置、屋上や遠景を確かめる位置、運転席からの視点を用意した。
次の表で寸法は原写真のピクセル数。写真はリポジトリにも比較図にも含めない。

| 写真 | 撮影者・許諾 | 寸法 | 読み取った部分 |
| --- | --- | ---: | --- |
| [CH00](https://commons.wikimedia.org/wiki/File:Shinjuku_center_bldg_west.jpg) | 鋸香具師・CC0 | 1500×2000 | 西短辺の折板、窓の突出、端の開口 |
| [CH01](https://commons.wikimedia.org/wiki/File:Shinjuku_center_bldg_b1_entrance.jpg) | 鋸香具師・CC0 | 2000×1200 | 地下1階からの接続。外壁の推定には使わない |
| [CH02](https://commons.wikimedia.org/wiki/File:Shinjuku_center_building.jpg) | Kentin・CC BY-SA 3.0 | 1944×2592 | 南長辺の列数、角のガラスとスリット |
| [CH03](https://commons.wikimedia.org/wiki/File:2018_Shinjuku_Mitsui_Building.jpg) | Kakidai・CC BY-SA 4.0 | 1704×2500 | 基準階の窓割り、白い屋上部 |
| [CH04](https://commons.wikimedia.org/wiki/File:Shinjuku_Mitsui_Building_at_dusk.jpg) | そらみみ・CC BY-SA 4.0 | 2448×3264 | ガラスの映り込みと室内の見え方 |
| [CH05](https://commons.wikimedia.org/wiki/File:Shinjuku_Mitsui_Building_1.jpg) | Kakidai・CC BY-SA 4.0 | 2000×3000 | 南東から見た筋かいの段数と幅 |

[19視点の座標](views/chuo.json) には海面からの高さを文字列で記録した。CH00の位置は写真の座標を
`frontend/tools/city/geo.ts` の `toCity` に渡すと (−1378.59, 922.99) になる。
西面から約29 m。元写真が縦長なのでゲームでは同じ位置から窓を中心に横長で撮る。
ほかの見上げの位置は写真に近い向きの市街上の視点で、同じ光学系を再現したものではない。

`cw0`、`ce1`、`n2`、`n3`、`w1`、`w2`、`m0` は `tools/city/eyes.ts` で選んだ車線の上。
配信パックの地面に垂直の光線を当て、目はその1.30 m上、約45 m先の照準点は1.90 m上。
地下道と橋が重なるため `cw0` は上の路面39.220 m、`ce1` は下の32.739 m、`m0` は上の40.272 mを用いた。
視線の検査は `frontend` で `bun tools/city/view-rays.ts ../docs/realism/views/chuo.json` を実行する。

## センターの西面

CH00を縦1120 pxに換算し、暗い開口が連なる2列を下から追った。
2列×52段の中心の縦位置、トラス3段の各6本の細い開口、下層16窓の枠を計測した。
枠は石面とサッシの明暗差を見た。影に近い箇所では縦の輝度の谷で上枠を拾った。
右側でガラスが空を映し石と区別しにくい8窓は右端を測定対象から外した。
`fit` コンテナの `frontend` で `"$PY" tools/city/chuo-fit.py` を実行すると、
写真を用意しなくても測定した座標から再計算できる。

基準階は階高3.65 m、柱間は3.00 mで固定し、縦方向は通常窓12段と縦長の開口1段を1組とした。
この間隔で仮のカメラを合わせた後、左右の列と高さの異なる枠の差から見上げ角と出窓の矩形を調整した。
初めの中心7.73 m、トラスの段6.17 m、枠幅1.57 m・高さ2.16 m、出窓面と奥の暗い部分との前後差0.21 m。
西面は両端それぞれ出窓3列、奥まった開口1列、中央は無窓の4列。南面はCH02で端から端まで19列と数え、
東端から4列目を開口部とした。反対面は同じ配置と仮定した。

地上の輪郭が8辺であるのに対して、この棟の屋根には南東の面取り部分に1枚分の欠けがある。
壁を屋根のすべての片から立ち上げると角に縦の溝が生じるため、壁は地上の8辺から、
欠けた屋根だけは周りの実測頂点から張った。歩道と接する地際、物理の当たり、元の段屋根は維持した。
