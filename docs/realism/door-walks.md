# 西新宿八丁目　段の上を歩く人

[保守扉と店の敷居](door-thresholds.md)に段ができた後も、歩行者は足元の舗装を基準にしていた。
[段の位置と高さ](../../frontend/src/game/city/doorSteps.ts)をコンクリートの形と人物の描画で共用する。
段の内側に足がある時は、舗装と踏み面のうち高い方を使う。
段鼻の内側 8 cm で高さをつなぎ、歩道側の地面では補正を終える。
保守扉とその段は WebGPU の最高画質にのみあり、この場合だけ足も上がる。

姿と影、前のフレームからの移動に同じ高さを使う。
歩行を計算する側の座標、歩道グラフ、車やほかの人をよける動き、時刻表には手を加えない。
人の腰から下を含む全体に対する補正で、踏み出した靴と残った靴の裏を別々に段に吸着させてはいない。

## すれ違いと出入り

`frontend` で `bun --smol tools/city/door-walks.ts --watch`。
`--actors=7208812,7208813` で、壁に沿う位置、壁からの距離、舗装の高さ、補正後の高さ、表示割合を時刻別に出力できる。
ゲームの歩行者の補間と地面を使い、時刻 1798099792 秒から各 300 秒を 10 Hz で調べた。
車や移動する小物の回避は省いた。各行で同じ ID を一人と数えた。

| 入口 | 時刻 | 周囲の人 | 段で上がった人 | 足が上がった延べ回数 | 歩道側を壁とほぼ平行に通過した延べ回数 |
|---|---|---:|---:|---:|---:|
| 保守扉 | 朝 | 2 | 2 | 7 | 0 |
| 保守扉 | 夜 | 5 | 5 | 22 | 0 |
| 坂の店舗 | 朝 | 8 | 2 | 15 | 326 |
| 坂の店舗 | 夜 | 13 | 5 | 24 | 411 |

平行としたのは壁から 72 cm 以上 2 m 未満の帯で、壁に沿う速度が毎秒 80 cm を超え、
壁に直交する速度の絶対値が毎秒 40 cm 未満の時。該当した 737 回はすべて補正 0。
保守扉ではこの条件の通過を観測できず、代わりに人物と影の描画試験で横を通る人の高さを確かめた。
坂ではシャッター側の段に人が出た。携帯店の開口は現物のメッシュから高さを調べている。

## 画面に残る制約

保守扉前で人物の高さが約 11 cm 上がり、足をついた側の靴が見える。
扉の開閉はなく、もう一方の足が扉の向こうに隠れる瞬間がある。
坂で白い靴を履いた二人目は、画面 `pair` の時刻で 22.8 cm 上がる。
すでに段を出た一人目の足元の補正は 0。
坂で閉じたシャッターや携帯店のショーウインドーに人の出発点がある問題は、
段の高さの補正だけでは残る。

## 設定と確認範囲

```sh
bun run test --maxWorkers=1 cityDoorThresholds cityDoorBeds cityNarukoRoads cityPlantFootprints cityTsunohazuPassage cityOmeRoutes src/game/city/people
bun run typecheck
```

[撮影位置と時刻](views/door-walks.json) の `watch` に人物の ID がある。
`framed` でその人物が実際に描画され、画面内にいることを検査する。
[比較設定](views/door-walks.review.json) の `sameActors` は人物の ID に加え、
補正前の座標、移動速度とカメラ上の位置などを照合する。

専用ゲートの実機検査用コンテナで API を無効にしてプレビューを起動する。
`$R` を同じ出力先、`SIDE` を旧版 `bc8eb64f` で `before`、新版 `b15b119b` で `after` とし、
両版に同じ視点ファイルを置く。撮影後に新版側で組写真を作る。

```sh
export CLOCK=1798099792 QUALITY=ultra VIEWS=@../docs/realism/views/door-walks.json W=1280 H=720 TOD=dawn
node tools/city-look.cjs "$R/$SIDE" | tee "$R/$SIDE.log"
QUERY=?webgl=1 ONLY=enter,step,pair,along \
  node tools/city-look.cjs "$R/gl-$SIDE" | tee "$R/gl-$SIDE.log"
node tools/city/entrance-review.cjs "$R" --sheets --set=../docs/realism/views/door-walks.review.json
```
