# 新宿駅西口　京王百貨店から甲州街道の角へ

[解体中の本館](west-station.md)から南へ。配信の `-2_2`、区画0、建物5は、百貨店の北側正面から甲州街道の角にあるルミネ1までを一つの輪郭で表している。出隅は2か所。北西には縦の幕を掛けた斜めの壁、南西にはアーチのある斜めの壁が来る。

## 資料と時点

- 基準は[MaedaAkihikoの2023年7月12日の西口写真](https://commons.wikimedia.org/wiki/File:Shinjuku_Keio-Department-store.jpg)。北の出隅に3枚の縦幕があり、正面の青い庇4か所、西の白い壁、屋上の柵と植栽を確認できる。配信の屋根が残る解体初期の本館と合わせた。左の養生の進み方は[本館の1月の姿](west-station.md)と異なる。
- [2017年1月のITA-ATUの記録](https://commons.wikimedia.org/wiki/File:Keio_Department_Store_Shinjuku_20170122.jpg)と[2018年10月のKakidaiの全景](https://commons.wikimedia.org/wiki/File:2018_Shinjuku_Station_WestGate.jpg)で同じ窓割り、2棟の重なりも確認。庇のリブは[2024年3月25日の処女地の写真](https://commons.wikimedia.org/wiki/File:Keio_Department_Store_Shinjuku_Station_west_exit_pedestrian_deck_removal_2024-03-25.jpg)、扉は[2019年5月1日のLombrosoの記録](https://commons.wikimedia.org/wiki/File:Keio_Department_Store_Shinjuku_Store_(2019-05-01).jpg)も参照した。
- [百貨店の1階](https://www.keionet.com/info/shinjuku/floor/01.html)と[屋上](https://www.keionet.com/info/shinjuku/floor/rooftop.html)は入口と植栽の位置関係に限って参照。[正面入口](https://www.keionet.com/corp/effort/universaldesign/index.html)は2006年改装後の段差のない開口と光天井。店内図は位置の目安で、測量図として扱わない。
- 甲州街道側には[株式会社ルミネが2022年6月28日に発表した改修後の昼・夜・近景3枚](https://prtimes.jp/main/html/rd/p/000000077.000003279.html)を用いた。[Dexsの2007年10月31日の写真](https://commons.wikimedia.org/wiki/File:Lumine1_shinjuku.jpg)とも照合。かつてのピンク系の壁、隅の丸い文字盤は改修後の姿には見られず、発表の写真に合わせて白壁、縦に細長い窓、連続する光るアーチを置いた。期間限定の絵は再現していない。

- 屋上に同時期にあった[京王BBQガーデン（3月17日の発表）](https://prtimes.jp/main/html/rd/p/000000211.000055181.html)と[京王スカイビアガーデン（6月23日の発表）](https://prtimes.jp/main/html/rd/p/000000231.000055181.html)の写真に合わせ、緑の蔓棚を黒い角柱で支えた。舗装側は白い丸鉢、芝側は木製の角鉢。縁の電球、白い旗竿3本、南端の低い植栽と東側の階段口も作り分けた。席数と各区域の境界は推定。

画像とロゴは配信に使わない。寸法、色、階ごとの割り付け、見通しを調べるための資料。

## 測線

基点の高さは37.50m、8階、輪郭8辺、屋根34面。各壁の左から右、外へ向いている側を正とする。西壁の端から南への距離を s、これと直交する西への張り出しを d とする。

| 壁 | 左端 (x,z) m | 右端 (x,z) m | 長さ m |
| --- | --- | --- | ---: |
| 4 正面 | −970.61, 1002.92 | −1007.63, 1020.47 | 40.969 |
| 3 北西の角 | −1007.63, 1020.47 | −1011.65, 1029.11 | 9.529 |
| 2 西側 | −1011.65, 1029.11 | −989.82, 1223.57 | 195.681 |
| 1 時計の角 | −989.82, 1223.57 | −980.01, 1229.27 | 11.346 |
| 0 甲州街道側 | −980.01, 1229.27 | −942.68, 1209.91 | 42.052 |

西側の s=146.97mまでの縁は高さ35.1m、庭の面は33m。東の高い部分の縁は44.7m。切替部の縁は s=148.42〜160.04mだけ46.3mまで立ち上がり、甲州街道側では36.0m。

7月の写真の1280×853版で、出隅の両端・正面の東端にあたる庭と縁の6点、歩道が接する角の2点、上部の箱の両端2点を採った。カメラの調整用に庭の柵の高さ、上部の箱の幅約15m、車道側の縁の高さ2.31〜2.33mを仮定した。見切れる左下の足元は除外。
[計算](../../frontend/tools/city/keio-department-fit.cjs)では目の位置 (−1071.448,40.602,935.753)、方位143.027°、仰角11.539°、垂直画角32.936°。高さ600px換算で水平・垂直の残差はRMS 3.47px、最大6.80px。1枚の写真への当てはまりで、独立測量の精度は表さない。
