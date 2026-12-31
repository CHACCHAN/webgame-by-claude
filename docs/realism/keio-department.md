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

## 入口と歩行者

[専用試験](../../frontend/src/game/__tests__/cityWestStore.test.ts)では、配信の屋根と輪郭の選別、表示距離を変えても残る庇とアーチ、三角形の向きと発光、正面のガラス戸と取っ手、旗竿の接地を確認する。カメラを求める10点に使わなかった庇・幕・竿の15点は、表示用頂点を7月の写真に投影したとき各7px未満だった。

駅の北東端に4.339mの開口をとり、右側にガラス戸を残した。西の階段脇には手前を横切る人に合わせて窓を7cm奥に入れた。南西の扉は坂に合わせて3段に分けた。正面の扉3組は隣のシート `-2_1`、区画12の足元に沿う。右脇の急な傾斜、西の手すりを挟んだ高い歩道と低い入口は配信の地面のまま。

[歩行確認](../../frontend/tools/city/people-west-store.ts)では、4地域から5面に向かう計18か所の出入りが、扉の幅と高さに収まることを確かめた。ゲームの時刻1798099792秒から、歩行者全員の補間後の位置に半径27cm・高さ1.91mの円柱を置いて毎秒10回、壁から6.5mまでを調べた。張り出しにかかる三角形は底までの高さで数えた。傾いた面では低い方に寄る。

| 条件 | 時間 | 5面での延べ位置数 | 張り出しの下 | 接触 | 頭上の最小余裕 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 夜 | 480秒 | 378,718 | 4,921 | 0 | 70.3cm |
| 朝 | 120秒 | 94,180 | 1,242 | 0 | 70.8cm |
| 雨 | 120秒 | 50,776 | 640 | 0 | 70.8cm |

最小は南西のアーチ。正面は120.5cm、西は146.4cm。人が現れたり消えたりする扉面は除く。駅の開口は見かけの奥行き8.6cmまでを除き、手前の出っ張りを調べた。車を避ける動き、小物、傘、隣の棟はこの数に含まない。隣の旧本館の屋根から下りる壁が駅の左端を隠す問題は別途確認する。人の出入りはゲームの歩行者用。建物は車で中を通り抜けられない。

## 周囲への影響

通常と最高の両方で `weigh.ts --street --audit` の5区画を比較した。地面、標高、壁・柱の当たり、柱の足元のハッシュはすべて同じ。変わったのは対象区画（−8,8）の表示用形状で、残りの4区画は三角形数とバイト数も変わらない。

| 対象区画 | 三角形数 旧→新 | 頂点と索引のバイト数 旧→新 |
| --- | ---: | ---: |
| 通常 | 47,222 → 58,858 | 2,837,108 → 2,593,780 |
| 最高 | 52,590 → 63,641 | 3,045,580 → 3,009,018 |

R34とはやては周囲の10街路を各489m完走し、接触、落下、停止は0。すべての車種と経路については試していない。

## 実機で見た違い

[正面と駅口](../visuals/city/keio-department.jpg)と[屋上から甲州街道](../visuals/city/keio-garden.jpg)。左が7a666e5b、右が7d3132b8。店名、駅の会社名、花の印、夏の幕は街のために描いた架空のもの。屋上の電球は発光する表面で、机や足元を個別に照らす光源は追加していない。

WebGPU、中画質、1280×720の18視点に夜と朝の計36組。カメラ、画角、時計、歩行者数、近遠の区画数、描画コール数が全組で一致した。車は先頭の `night-july` のみ新版が1台多い。写真の基準10点を実機のカメラ行列で確かめると、720px高で夜朝ともRMS 4.17px、最大8.15px。

同じ新版をWebGL 2の夜朝雨で27景。夜朝18景でWebGPUと視点・時計・歩行者数・車数が一致した。`welcome` の近景区画数だけ夜朝ともWebGL 2が1つ多い。既知の `outsideRenderPass queueSerial` 性能警告4回。区画と街路のエラー0。マシン全体のVRAM使用量は両撮影中で最大1,389MiB、空きメモリは最小13,386MiB。

[6人の観察](views/keio-department-doors.json)は夜の実機で各3時刻、全18景で対象の胸が画角内にあり描画された。中央の時刻の位置は自動計測の結果と1mm以内で一致した。見た目には3点残る。駅口左奥で人が隣の棟の壁を通って現れる。西の降車場と南の2入口には斜面の植え込みが残り、足元に重なる。西の階段脇の観察用カメラは擁壁すれすれで画面左に路面の裏が見える。

後に[本館と京王百貨店の間](west-station-link.md)でこの3点を調整した。

## 再現

[開発環境](../wiki/devcontainer.md)のゲートを使って `frontend` から実行する。比較の旧版は7a666e5b。Dは配信先に含まれない照合用フォルダーとする。撮影順もそろえた。比較表の作成に資料の写真は要らない。

```sh
bun run test --maxWorkers=1 src/game/__tests__/cityWestStore.test.ts
bun --smol tools/city/people-west-store.ts night 1798099792 480 --watch
bun --smol tools/city/people-west-store.ts dawn 1798099792 120
bun --smol tools/city/people-west-store.ts rain 1798099792 120
bun --smol tools/city/drive.ts r34,hayate --streets=14149,14594,14597,14598,14599,15068,15069,15070,15074,15075 --kmh=35
bun --smol tools/city/weigh.ts -1004,1051 -995,1008 -999,1180 -1034,1090 -1037,1182 --street --audit
bun --smol tools/city/weigh.ts -1004,1051 -995,1008 -999,1180 -1034,1090 -1037,1182 --street --audit --ultra
export URL=http://127.0.0.1:4173/ CLOCK=1798099792 QUALITY=medium W=1280 H=720
export VIEWS=@../docs/realism/views/keio-department.json TOD=night,dawn
node tools/city-look.cjs "$D/before" > "$D/before.log"
# 新版のプレビューに切り替える
node tools/city-look.cjs "$D/after" > "$D/after.log"
node tools/city/keio-department-fit.cjs "$D/after.log"
TOD=night,dawn,rain ONLY=july,door,banners,west,annex,garden,welcome,koshu,terrace QUERY=?webgl=1 \
  node tools/city-look.cjs "$D/gl" > "$D/gl.log"
TOD=night VIEWS=@../docs/realism/views/keio-department-doors.json \
  node tools/city-look.cjs "$D/doors" > "$D/doors.log"
unset TOD
node tools/city/entrance-review.cjs "$D" --sheets --set=../docs/realism/views/keio-department.review.json
```
