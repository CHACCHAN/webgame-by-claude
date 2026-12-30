# 西新宿八丁目　保守扉と坂の店先

[建物輪郭を使う変更](plant-footprints.md)の後、低木の根が壁の外にあっても
入口に枝がかかる二か所を見つけた。前の比較の `low` は今回の `service`、
`slope` は今回も同じ視点。

## 地図と入口の対応

国土交通省 [PLATEAU 2025 年度新宿区 CityGML](https://api.plateauview.mlit.go.jp/datacatalog/citygml/m:53394535)
の区画 53394535 を使い、[街の座標](../../frontend/tools/city/geo.ts)で平面と外壁を照合。
[地理院地図の税務署通り側](https://cyberjapandata.gsi.go.jp/xyz/std/18/232793/103212.png)と
[坂側](https://cyberjapandata.gsi.go.jp/xyz/std/18/232792/103213.png)の道路も確認した。出典と利用条件は[街の地図](../SHINJUKU.md)を参照。

- 北の保守扉は税務署通りから路地 12336 に入った東側。区画 `-3_0/8` の建物 12、
  建物 ID `bldg_62f1d6ef-ece7-4805-8c5b-f2b0da624fa9` の
  [西面](https://assets.cms.plateau.reearth.io/assets/84/48ebed-93d8-4196-bdda-e1db9590d3d1/13104_shinjuku-ku_pref_2025_citygml_1_op/udx/bldg/53394535_bldg_6697_appearance/WallSurfaceTexture_00008151_00008151.jpg)の長さは約 32.48 m。
  ゲームでは WebGPU の最高画質で両開きの扉と幅 1.76 m の段が現れる。
  扉の部品は店の一覧に入らず、3 株が段をふさいでいた。
- 南の坂は道路 12337 の西側。区画 `-4_1/2` の建物 10、
  建物 ID `bldg_acb130b8-b8e3-4243-8593-afe51334c390` の
  [東側の低層部](https://assets.cms.plateau.reearth.io/assets/84/48ebed-93d8-4196-bdda-e1db9590d3d1/13104_shinjuku-ku_pref_2025_citygml_1_op/udx/bldg/53394535_bldg_6697_appearance/WallSurfaceTexture_00007729_00007729.jpg)は長さ約 43.16 m、標高 32.47〜45.20 m。
  建物の登録先と北端の前庭 `-4_0/14` が別の地図で、坂側が二店の入口を知らなかった。
  携帯ショップから閉じたシャッターまでの間口約 11.42 m を連続させた。

写真は地上階の細部まで判別できない。保守扉・店名・商品の構成はゲーム内の設定。
街の地図にある壁の位置を使い、実際にゲームが置く段と店の位置に合わせた。

## 低木と足元

[doorBeds.ts](../../frontend/src/game/city/doorBeds.ts) は対象区画を作るとき、
植栽と舗装のためにだけ入口の写しを作る。斜面の低木の枝先が届く半径は最大 1.17 m。
通常の植栽が空ける 55 cm に 62 cm 足し、入口から枝先まで空けた。
壁の立体部品を使わない条件では保守扉前の低木を残した。壁ぎわの草と地表の土も同じ開口に合わせる。
小物を置く処理、衝突面、歩行の地図は元のまま。道路や敷地の標高は変えない。

| 画質 | 斜面と公園の低木・変更前 | 扉前の減少 | 坂の減少 |
|---|---:|---:|---:|
| 低 | 4,962 | 0 | 16 |
| 中 | 4,541 | 0 | 16 |
| 高 | 5,516 | 0 | 19 |
| 最高（WebGPU） | 5,516 | 3 | 19 |

`Game.relieved` は反射プローブを使う設定で WebGPU が動くときにだけ壁の立体部品を有効にする。
この時点の WebGL 2 では最高画質でも扉・段が省かれ、手前に植栽が残る。`feffd68e` の `service` で実機確認した。
その後、[軽量版の保守扉](door-service.md)にも同じ段と植栽の間隔を適用した。

3 シート 48 区画の比較。残した全株について順序・位置・幅・高さが一致した。
草を含む近接用の三角形は最高の保守扉の区画で 612 減、ほかは同数。
地表頂点と索引、地面の種類、衝突面・柱・門、建物の頂点と索引、街灯、
置き物と植え込み以外の配置は `plant-audit.ts` が記録する範囲で差がなかった。
[入口の試験](../../frontend/src/game/__tests__/cityDoorBeds.test.ts)では、
実際の扉 2 枚、シャッターと隣の店の範囲、舗装、坂上側に残す低木を確認する。

## 同じ視点の実機比較

[朝と夜の 6 組](../visuals/city/door-beds.jpg)。左が 1723a29e、右が db1d19dc。
[10 視点](views/door-beds.json)の WebGPU 最高・朝夜 20 組と WebGL 2 高・朝 6 組で
画角・位置・時刻・解像度をそろえた。街の読み込みと交通のエラーはなかった。
WebGL 2 では両版ともドライバーが描画パスを早めに閉じる性能警告を出した。

- WebGPU では朝の `shutter` だけ読み込んだ近景が 40 → 39 区画。
  ほかの 19 組では近景・遠景と人・車の数が一致した。
  合計の描画呼び出しは 5,421 → 5,498、三角形は 69,660,507 → 70,894,619。
- WebGL 2 では朝の `service` だけ周囲の車が 1 台少なかった。ほかの 5 組で区画数と人・車の数が一致。
  描画呼び出しは 974 → 956、
  三角形は 8,263,139 → 7,959,027。
- 周囲の車の位置や読み込み中の細部などもフレームごとに違う。
  これらの値は撮影時に見えた街全体の合計で、取り除いた低木だけの描画量は分離していない。
- 撮影中のマシン全体の VRAM の最大値は WebGPU 3,147 → 3,163 MiB、
  WebGL 2 1,972 → 1,968 MiB。
  2 秒おきの記録で空きメモリは最少 13,997 MiB。

WebGPU 最高では保守扉の前の植え込みと、携帯ショップまで連なっていた低木は消えた。坂上の植え込みは残った。
斜面そのものは変えず、入口にも [streetFloor.ts](../../frontend/src/game/city/streetFloor.ts) の
約 18 度を超える急な部分で土が出る表現が残る。
保守扉の段の奥とシャッター右下が地面と重なる箇所は、低木を取り除くと見えるようになった。

## 道路と人の地図

`people-ground.ts` で対象と建物の登録先の計 3 区画 196,608 セルを確認した。
境界の並びを反転した差は 0、元の測量と 24 セル、縁石を合わせた近景との差は 65 セル。
これは位置を比較した集計で、個々の歩行者の足を追った結果ではない。

R34 とはやてを目標 30 km/h で走らせた。税務署通りの 11974 と 11975、12337 の順方向は
両車が完走した。保守扉側の 12336 は両方向とも、坂の 12337 は逆方向で接触や停止があった。
合わせて 12 本のうち 6 本は未完走。落下はなかった。
`1723a29e` の `build.ts` に戻したときも、接触位置を含む 12 本の記録は全行同じ。
この比較で直したのは植栽と地表の見た目に限り、停止の原因は別に調査する。

## 確かめ方

`frontend/` から、各版の専用コンテナで CPU ゲートを通して実行する。
`OLD` は親の `1723a29e`、`NEW` は `db1d19dc` の出力先。引数なしの `plant-audit` は中画質。

```sh
for q in low medium high ultra; do
  arg=--$q
  if [ "$q" = medium ]; then arg=""; fi
  bun --smol tools/city/plant-audit.ts $arg -3_0 -4_0 -4_1 >"$OUT/doors-$q.jsonl"
done
```

新版から以下を実行する。最後の試走は、前述の既存の停止を検出すると終了コード 1 になる。

```sh
for q in low medium high ultra; do
  bun tools/city/door-beds.ts "$q" "$OLD/doors-$q.jsonl" "$NEW/doors-$q.jsonl"
done
bun --smol tools/city/plant-edges.ts
bun run typecheck
bun run test --maxWorkers=1 src/game/__tests__/city{DoorBeds,PlantFootprints,BankGreen,Weeds,Mounds,WestStationLink}.test.ts
bun --smol tools/city/people-ground.ts -12_2 -14_3 -14_4
bun --smol tools/city/drive.ts r34,hayate --streets=11974,11975,12336,12337 --kmh=30 --parks
```

実機はゲートを通し、API を切ったプレビューに対して順に撮影する。
`SIDE` は `before` と `after`。ログと画像を同じ親フォルダにそろえて比較する。

```sh
mkdir -p "$R"
export CLOCK=1798099792 VIEWS=@../docs/realism/views/door-beds.json W=1280 H=720
QUALITY=ultra TOD=dawn,night node tools/city-look.cjs "$R/$SIDE" | tee "$R/$SIDE.log"
QUALITY=high TOD=dawn QUERY=?webgl=1 ONLY=service,slope,shop,front,shutter,strip \
  node tools/city-look.cjs "$R/gl-$SIDE" | tee "$R/gl-$SIDE.log"
node tools/city/entrance-review.cjs "$R" --sheets --set=../docs/realism/views/door-beds.review.json
```
