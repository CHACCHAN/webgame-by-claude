# 成子坂下から見た北新宿の集合住宅

[東京都の北新宿第 1 街区の案内](https://www.toshiseibi.metro.tokyo.lg.jp/dainiseibi/shikozumi/kita_shinjyuku/gaiku_01)
にある 1－1 棟。青梅街道から北を向くと、左の 20 階の棟と右の低い部分との間に白い縦線が通り、
左の青緑の手すりと右の縦格子が並ぶ。

[鹿島建設の作品紹介](https://www.kajima.co.jp/tech/kd/works/179/index.html?ctg=housing&id=179&sort=purpose)、
[三菱地所ハウスネットの外観写真](https://tph-shinjyuku-tower.premium-mansion-selection.com/photogallery/) で
東西の手すり、隅を回る白い床、石壁や庇の上下関係を確認した。
[日本建設業連合会の事例集](https://www.nikkenren.com/kenchiku/sb/pdf/207/05-021.pdf) も接道部の確認に使った。
これらは寸法や形を見るための資料で、写真や図をゲームには使っていない。

## 青梅街道側の計測

東京都デジタルツイン実現プロジェクトの[区部点群データ（2024 年）](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)、
[09LD1627](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2024/dig/lp/09LD1627.zip) を
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) のもとで加工した。[計測用スクリプト](../../frontend/tools/city/naruko_front.py)
で、庇の縁と手すりの上部とみられる点の集まりを高さ方向に検出した。

- 既存の輪郭の南西端 (−1963.82, 436.73) から南東端 (−1929.18, 449.42) に向かう軸を `s`、直角に車道へ向かう軸を `d` とした。単位は m。輪郭の内側 1.40 m から外側 15 cm までを調べた。
- 高さ 2.5 cm ごとに上下約 6 cm の点を数え、30 点以上ある山の中から 80 cm 以上離れたものを採った。そのうち 0.9〜1.3 m 離れた 2 つの山を床の縁と手すりの組とし、各山の前後 10 cm にある点の高さの中央値を求めた。
- `s = 0〜25` の西側は 19 組、`s = 25〜36.89` の東側は 16 組。床の間隔の中央値は 3.094 / 3.096 m、手すりの高さは 1.102 / 1.122 m。一番下の組は西が高さ 30.50 / 31.60 m、東が 33.59 / 34.71 m。低い階のガラスと庇の範囲が違う。
- 屋根の縁の高さは 90.26 / 83.91 m。高さ 87.3〜87.6 m の 287 点のうち中央 99 % は `s = −0.19〜24.85` に集まった。高い側の範囲は写真でも横幅のおよそ 68 % に当たる。
- 歩道の地表点の高さの中央値は 26.42 / 26.64 m。地図由来の建物の基準高は 24.9 m で前面の歩道面より低い。

```sh
# models コンテナの frontend から
python3 -I tools/city/naruko_front.py /path/to/09LD1627.zip
```

## 形と歩行の照合

[形状](../../frontend/src/game/city/narukoFront.ts)を適用する対象は、配信地図の `-4_0` の区画 12、建物 4。
階数・地域・用途に加えて、[輪郭と各屋根の高さ](../../frontend/src/game/city/narukoFrontPlan.ts)が一致する 1 棟。
屋根は庇の上から塔屋まで段を付け、地上から見たとき屋上から約 6 m 浮いていた 4 つの赤灯の下に台を設けた。
上の縁 90.26 m に対し光源は 90.85 m。精密な灯具の型式、屋上の植栽・太陽電池・機械の個数と配置、背面と東西の取り合いは推定。

西の青緑の手すりは曇りガラスを不透明な面で表現した。道路に立って見上げると高い階の窓はその背後に隠れ、
夜に点いた窓が見えるのは主に下の数階。東の縦格子は遠くから細かい縞が重ならないように、溝を切った既存の外装材を使い、
WebGPU の最高画質ではその前に既存の柵部品を配置した。庇・石の壁・腰掛け・扉は全画質で残る。

歩行者が出入りする場所はこの街の既存の行先を使う。
周囲の 4 つの歩行領域それぞれが 4 個の行先を持つため、柱と石の腰掛けはそこを避け、
中央の扉と既存の鉢植えを残した。行先は実在の通用口を示すものではない。

[歩行検査](../../frontend/tools/city/naruko-front.ts)は 16 個の行先すべてについて、
壁の輪郭から 36 cm 入った所でも中心から 36 cm より広く空いていることを確認する。
さらに本編の歩行と同じ高さ・位置補間で、時刻 1798099792 から 3600 秒間を朝夜別に毎秒 10 回検査した。
対象は正面全幅、`−1.5 ≤ d ≤ 2.5`、出現・消失時の表示度合いが 0.01 より大きい人。
高さ 26.3〜28.95 m に掛かるこの棟の各三角形を水平面の長方形で囲み、歩行者中心からの最短距離を求めた。
全身の動き、動く車や小物を避けた場合の軌跡は距離の計算から除いた。

| 条件 | 人数 | 延べ位置数 | 最小の空き | その人と時刻 |
| --- | ---: | ---: | ---: | --- |
| 朝 | 43 | 1,305 | 60.4 cm | 5915304、1798100072.7 |
| 夜 | 83 | 2,705 | 59.8 cm | 5915332、1798101049.1 |

## 比較

![成子坂下の正面・手すり・歩道と夜景。左は変更前、右は変更後](../visuals/city/naruko-front.jpg)

`51ccbf07` と変更後を同じ時計・視点・1280 × 720 で比較した。
WebGPU 最高の朝 12 組・夜 8 組、WebGL 2 最高の朝 5 組で、近くと遠くの区画数・車両数・歩行者数・追跡した人の記録が各組とも一致。
画像はそのうち WebGPU の 7 組。比較ページを幅 1366 / 390 で確認した。
別に [出入りの接写](views/naruko-front.walks.json) で追った 6 人も、全員の位置・速度・表示度合い・胸元の画面への投影が変更前後で一致。
このうち朝の `stone`、夜の `dusk` は読み込まれた近傍区画数が違うため、以下の集計には入れない。

| 描画方式 | 場面 | 描画呼び出し合計 | 三角形合計 |
| --- | ---: | ---: | ---: |
| WebGPU | 20 | 6,805 → 6,952 | 88,092,992 → 90,583,119 |
| WebGL 2 | 5 | 1,799 → 1,852 | 20,348,390 → 21,151,400 |

`city-look.cjs` の各視点の値。周囲の切替や影を含むので、建物そのものの差は下記を参照。
WebGL 2 の両版に `Running out of reserved outsideRenderPass queueSerial` の性能警告あり。
撮影各回の `errors` は空。時間当たりの処理速度は測定していない。

単棟で遠景 2,018 三角形・98,156 B、近景 9,498 三角形・462,012 B、
近景で柵部品が有効な場合 12,852 三角形・616,296 B と 384 部品の配置 12,288 B。
容量は壁とソリッドの頂点属性・インデックス配列の合計で、共有の部品モデル、描画時の複製、照明データや JS オブジェクトを除く。

区画 12 全体について、`door-apron.ts` と同じ `buildNear` の `walls, solids, little, tall, wires` の
インデックス数 / 3 の合計と、`relief` の配置数（8 ワードで 1 個）を比較。
街路の装飾が少ない順の 3 条件で三角形が各 8,950 増えた。
最高画質で 7,048 増え、従来のベランダの日用品と外装部品に代わって配置数は 4,676 減った。

| 生成条件 | 三角形合計 | 頂点合計 | 部品配置数 |
| --- | ---: | ---: | ---: |
| low | 34,005 → 42,955 | 51,003 → 70,019 | 0 → 0 |
| medium | 33,381 → 42,331 | 50,467 → 69,483 | 0 → 0 |
| high | 45,009 → 53,959 | 65,903 → 84,919 | 0 → 0 |
| ultra | 70,791 → 77,839 | 104,305 → 119,319 | 9,234 → 4,558 |

## 再現

検査用の出力先を `A` に指定。各版の `frontend` から実行する。
`door-apron.ts` の 32 区画 × 4 条件で当たり・舗装・小物とその個数が一致し、表示用の頂点等の差は対象区画のみに出る。

```sh
# 旧版で side=before、変更後で side=after
bun --smol tools/city/door-apron.ts > "$A/$side.json"
# 両版の出力が揃ったら変更後で
bun --smol tools/city/naruko-front.ts "$A/before.json" "$A/after.json"
bun run test --maxWorkers=1 cityNarukoFront cityNarukoBed cityEntranceReview cityNarukoCrossings \
  cityDoorApron cityNarukoRoads cityKerbDrops cityOmeRoutes cityTsunohazuPassage \
  cityNarukoDoors src/game/city/people cityStreetFloor src/game/city/towers.test.ts
```

実機では API を無効化したプレビューをローカルで 1 版ずつ起動。
[通常視点](views/naruko-front.json)・接写視点と [比較設定](views/naruko-front.review.json) は変更後のものを両版に使う。

```sh
export URL=http://127.0.0.1:4173/ CLOCK=1798099792 QUALITY=ultra W=1280 H=720
export TOD=dawn,night VIEWS=@../docs/realism/views/naruko-front.json
node tools/city-look.cjs "$A/$side" | tee "$A/$side.log"
TOD=dawn QUERY='?webgl=1' ONLY=front,turn,rail,foot,west \
  node tools/city-look.cjs "$A/gl-$side" | tee "$A/gl-$side.log"
VIEWS=@../docs/realism/views/naruko-front.walks.json \
  node tools/city-look.cjs "$A/walk-$side" | tee "$A/walk-$side.log"
# 両版の撮影が揃ったら変更後で
node tools/city/entrance-review.cjs "$A" --sheets --set=../docs/realism/views/naruko-front.review.json
```
