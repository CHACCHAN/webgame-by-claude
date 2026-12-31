# 西新宿八丁目　坂に面した店と保守扉の足元

[入口の植え込みを整理した後](door-beds.md)、坂側の地面が扉の一部を隠していた。
[路地の両端と坂の走行線](naruko-road.md)を調整した後も、地面の形は店の敷居と合っていなかった。

| 場所 | 以前の敷居の高さ | 新しい高さ | 地面に合わせた形 |
|---|---:|---:|---|
| 税務署通り近くの保守扉 | 35.66 m | 35.78 m | 幅 1.76 m、奥行き 34 cm と 25 cm の二段 |
| 携帯店の開口 | 33.32 m | 33.59 m | ショーウインドーの間に二段 |
| シャッターの左半分 | 33.62 m | 34.06 m | 左に低い二段 |
| シャッターの右半分 | 33.62 m | 34.63 m | 右に高い三段 |

高さはゲーム内の座標。この時点の保守扉は WebGPU の最高画質でのみ現れる。
その後、[軽量版の扉](door-service.md)にも同じ段を組み込んだ。
坂の建物は `-4_1/2` にあり、店の前の舗装は北隣の `-4_0/14` にある。
店先で一つの高さを使うと、右側のシャッターの下端が 90 cm ほど地面に隠れ、
携帯店の右半分では床と舗装が交差していた。
[敷居と段](../../frontend/src/game/city/doorThresholds.ts)を合わせ、二枚のシャッターの上端を 36.85 m にそろえた。
店名、同じ並びの窓割りと間口を変えず、段の低い方の先を斜面に埋めた。

## 現地の地形とゲームの地面

[国交省 PLATEAU の壁面と地理院地図](door-beds.md)を基準に、
東京都「[東京都デジタルツイン実現プロジェクト　区部点群データ](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)」
の 2024 年版 [09LD1618](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2024/dig/lp/09LD1618.zip) と
[09LD1627](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2024/dig/lp/09LD1627.zip) を照合した。
[データの利用条件](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2023/dig/doc/license.pdf)・
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。
以下の数値は東京都の点群をゲームの平面座標に換算し、[地表に分類された点](https://search.ckan.jp/datasets/www.geospatial.jp__ckan__dataset%3Atokyopc-23ku-2024)だけを集計したもの。
点群をゲームに収録していない。

- 保守扉の間口 1.76 m では、壁から 2 m 未満に地表点がなかった。
  3〜4 m 離れると 18 点、標高の中央値は 34.09 m。
- 坂の店舗では、シャッターの両端から 1 m ずつ内側の範囲で、壁の前 2 m 未満に地表点がなかった。
  3〜4 m 離れた帯では、左 24 点が 35.59 m、中央 29 点が 35.65 m、右 28 点が 35.71 m（中央値）。
  携帯店の左端 1 m は 28 点、35.24 m。
- 坂は右上がりだが、壁の直下の勾配や現地の扉の高さまでは読めない。
  入口の意匠はゲームの設定で、段の寸法は画面に出る舗装の三角形から決めた。
  通行面や建物の当たりには手を加えていない。

## 再検査

[試験](../../frontend/src/game/__tests__/cityDoorThresholds.test.ts)は、実際に組んだ敷居の上面、
扉の部品と地面を比較する。坂では左右の間口を 16 等分し、二枚とも鍵の下に水平な敷居があり、
高さ 2.1 m を超える開口が残るかを検査する。

[比較ツール](../../frontend/tools/city/door-thresholds.ts)で 3 シートの全 48 区画を 4 画質で組み直した。
192 区画すべてで地面の座標・面、当たりの壁、支柱、門、街灯、植栽、小物の配列が一致。
変更は対象 2 区画の近景に限られ、保守扉は WebGPU 最高で 14 三角、坂の店舗は各画質で 136 三角の増加。
画面の全描画量とは別で、壁・小物・建物の近景メッシュの三角形の合計。

3 区画 196,608 セルの歩行判定は境界順を逆にしても一致した。測量面との差は 24、近景との差は 65 セル。
税務署通りのタクシー 6 経路 1,000 点に未検出・支持不足・接触なし。
R34 とはやてで 30 km/h を目標に税務署通り、脇道、坂の計 12 本を試走した。
すべて接触・停止・落下なし。

## 画面と計測

[組写真](../visuals/city/door-thresholds.jpg)は左が `9cf94f23`、右が `4779f52a`。上から保守扉、段の接写、
携帯店、二枚のシャッター、右の錠の近く、夜の店先。
変更後は保守扉の両方の下端と段が分かれて見え、携帯店の敷居が右までつながる。
閉店した店ではシャッターの下の金具が見え、下段ほど坂に入る長さが増える。

WebGPU 最高画質の朝夜 18 組で位置・画角・時刻と車・歩行者・近景・遠景の数が一致した。
合計描画命令は 5,519 → 5,413 回、三角形は 69,616,702 → 68,132,004。
近景の区画数が同じでも、同じ朝の二つの視点の間で 30 回の増減があり、
この総計から形状の追加費用は判断できない。2 秒おきに記録したホスト全体の
ビデオメモリ最大は 3,155 → 3,163 MiB、空きメモリ最小 13,319 → 15,198 MiB。

WebGL 2 最高画質は店舗の朝 4 組で同じ項目が一致した。
描画命令は 1,299 → 1,240 回、三角形は 12,851,412 → 12,177,434。
両版ともドライバーの `outsideRenderPass queueSerial` 性能警告が 4 回。
両方式で街、交通、描画の検証エラーは記録されなかった。
WebGPU の比較ページは幅 1,366 px と 390 px で全 18 組を検査。

## 再現手順

作業ツリーごとに [検証手順](../../AGENTS.md)のゲートとコンテナを使い、`frontend` で行う。
旧版は `9cf94f23`、新版は `4779f52a`。検査用の `tools/city/door-thresholds.ts` と
撮影用の [視点](views/door-thresholds.json) を旧版にも用意する。
`$R` は両方の出力を置く専用フォルダ。

```sh
# 旧版
bun --smol tools/city/door-thresholds.ts > "$R/before.json"
# 新版
bun --smol tools/city/door-thresholds.ts "$R/before.json"
bun run typecheck
bun run test --maxWorkers=1 cityDoorBeds cityDoorThresholds cityNarukoRoads
bun --smol tools/city/people-ground.ts -12_2 -14_3 -14_4
bun --smol tools/city/traffic-clear.ts --streets=11974,11975,12336,12337 --step=.3
bun --smol tools/city/drive.ts r34,hayate --streets=11974,11975,12336,12337 --kmh=30 --parks
```

API を切った実機用プレビューで、`SIDE` を `before` と `after` にして順に撮影する。

```sh
export CLOCK=1798099792 QUALITY=ultra VIEWS=@../docs/realism/views/door-thresholds.json W=1280 H=720
TOD=dawn,night node tools/city-look.cjs "$R/$SIDE" | tee "$R/$SIDE.log"
TOD=dawn QUERY=?webgl=1 ONLY=shop,shutter,front,lock \
  node tools/city-look.cjs "$R/gl-$SIDE" | tee "$R/gl-$SIDE.log"
node tools/city/entrance-review.cjs "$R" --sheets --set=../docs/realism/views/door-thresholds.review.json
```
