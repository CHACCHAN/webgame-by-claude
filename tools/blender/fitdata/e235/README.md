# E235　先頭と側面の測定

座標は train_kit と同じで前方 +z、上 +y、運転士から見て左 +x。各車の台車中心間の中点の地面が原点。単位は m。
写真は測るためだけに使う。[出典・撮影者・ライセンス・元解像度](ref/list.json) のみ残す。
作業用画像はツリー固有の `.devcontainer/data/review/ref`。切り抜きも Git とゲームのテクスチャには入れない。

## 基準

|項目|値|根拠と限界|
|---|---|---|
|車体幅・車体高さ|2.950・3.620|[JR東日本E235系電車](https://ja.wikipedia.org/wiki/JR東日本E235系電車) 諸元、既存の e235_body.py と一致。屋上機器を含めない|
|車体長・連結面間|先頭 19.570、中間 19.500、連結面間 20.000|同上。モデル先頭 z=9.82、妻面は原点から 9.75、連結面 10.00|
|台車間・車輪径|13.8・0.86|trains.ts の推定。カメラの基準寸法には使わない|
|前照灯・尾灯中心 (±x,y)|(.914,3.37)・(.620,3.35)|ゲーム内の発光位置。p11 による既存の推定。車体寸法の公表値とは区別する|
|側窓の発光範囲|1.915–2.865|trains.ts。側面は strip の縦と横を別々に測る。時間方向に走査した写真なのでカメラ合わせから外す|
|客扉幅・敷居・鴨居|1.300・1.155・2.985|e235_body.py の推定を引き継ぐ。化粧枠の外寸を含まない|
|正面 FRP、開口、灯具、ゴム、腕・刃、連結部|写真による推定|丸みや影、奥行きの仮定とカメラの誤差を含む。奥行きは一枚の正面写真から確定できない|

## 編成差

- 山手線の 0 番台は p11、p07、p01 に従う。黄色の中央・総武緩行線 B31 は既存の 0 番台の構造を共用する仮定。B31 の機器細部は未照合。
- 横須賀・総武快速線は既存の付番 F-35。[クハE235形1000番代とクハE234形1000番代の車両資料](https://itreni.net/jnrkeishikipage/ec/ece235/jrece235_1000.html) と
  [実車解説](https://www.tetsudo.com/report/293/) を参照。F-08 以降の 11 号車には電気連結器を設けない。
  短縮した編成では car0（クハE235-1035）は電連なし、car2（クハE234-1035）に二段電連を付ける。
  p13 は F-35 の電連側、p19 は F-05 の電連側。p14、p15 は付属編成の電連のない側で、外観の補助に用いる。
  スカート・受けと機器の断面や色はこの範囲からの推定。

## カメラと別の測点

fit サービス内、ルートから `"$PY" tools/blender/fit/ba.py e235 --start guess`、`"$PY" tools/blender/fit/subject.py e235 keep`。
`clicks.py` に元の切り抜き位置・倍率と読み取り、`solved/` に数値解。8 枚計 122 点。焦点距離はトリミングを考慮して EXIF に幅を持たせ、p11/p01 は推定。車体幅・高さ、灯具、扉、連結器ボルト等の事前値を使った対称解。
遠端の雨どいの線は特に曖昧で、拡大した角から読み直して誤差幅を広く取った。解の前照灯中心は |x|=.933 だが、ゲームの光源は .914 のまま。この差は灯具幅の中に納まる。ほぼ正面の p01 はカメラの距離と高さが特に不定。

`"$PY" tools/blender/fitdata/e235/survey.py` は別の測点から位置を復元する。p11・07・15・13 を使用、スカートの切り欠きは前 3 枚。二段電連の箱だけは p13・19 の 2 枚で、独立した 3 枚目はない。
p01、04、05 の同じ部品の位置は復元に使わず、予測と照合。カメラの残差と部品の誤差はともに顔中央距離での画像上の cm 相当で、実車の寸法精度ではない。

|写真|カメラ用測点 RMS|25 点の予測 RMS|うち刃の端を除いた 20 点の RMS|
|---|---:|---:|---:|
|p11|0.95|—|—|
|p07|0.80|—|—|
|p15|0.92|—|—|
|p13|0.88|—|—|
|p19|1.35|—|—|
|p01|0.53|2.08|1.28|
|p04|1.33|2.21|2.21|
|p05|1.88|2.78|1.35|

推定は窓の見付け ±1.31、高さ 2.23–3.14、支点 3 個の x は .20/.80/.90（別に .40 のふた）、高さ 2.07。
水平の刃は長さ約 .54、右上がりの刃先は写真ごとに位置が違い、p05 の先端は 8.15 cm 相当のずれ。
下の溝の始まり y=1.35、リップの端は y=1.19、連結器開口の頂部は |x|=.30、y=1.10。標準スカートの切欠きは |x|=.69 から .51、高さ .66 から .48。
F-35 電連の正面は幅 .47 で高さ .28–.68。前後方向は推定。特に右上がりの刃先は復元値を使うとガラスから浮くため、奥行きはガラスに沿わせる。

## 配信モデルの検査

比較元は afdb5a28、形は 6d93d00a、GLB は d476ba19。以降はツリー固有の
`D=/webgame-by-claude/.devcontainer/data`、`R=$D/review`、`BASE=$D/base` を使う。
`$BASE` は比較元の frontend と tools/blender を git archive で取り出したもの。
各サービスの作業ディレクトリは /webgame-by-claude/frontend、`Q=../tools/blender/fitdata/e235` とする。
Blender は CPU ゲート、最大 4 スレッド。GPU のブラウザとは時間を分ける。

```sh
# models
node tools/blender-models.cjs trains e235
mkdir -p "$R/surfaces"
node "$Q/check.cjs" "$BASE/frontend/public/models/trains" public/models/trains "$R/points.json" "$R/surfaces"
# fit
"$PY" "$Q/survey.py" "$R/points.json"
"$PY" "$Q/outline.py" "$R/surfaces"
"$PY" "$Q/outline.py" --tune
```

3 編成の meshopt 復号後の三角形を調べる。車体ごとの材質上限 30、構造・名前・画像寸法の維持、
三角形数とファイル容量は改修前の各 1.5 倍以内。両先頭の表面を貫く 5,404,992 本で前面の抜け 0、
ガラス 703,080 点で厚さ 11.57〜12.52 mm、灯具と発光面のすき間は 14.37 mm 以上。
閉じた立体全体の水密検査ではない。

|復号後の輪郭|点数|改修前 RMS|改修後 RMS|改修後最大|
|---|---:|---:|---:|---:|
|上の角|80|4.26|1.56|3.99|
|前面の裾|80|7.28|1.58|3.32|
|排障器上端|72|7.08|1.11|4.70|
|側面の U 字|11|6.46|1.19|2.83|
|側面の後縁|6|14.10|2.72|5.03|

単位は画像上の cm 相当。正面は各写真で輪郭に至る距離、側面は走査方向と高さを別々に合わせた距離。
上の角は前掲の 4 枚で半径を推定したため全点が独立というわけではない。
ガラスと切欠きなど各 12〜14 点の RMS は 0.88〜2.23、最大は p04 上隅の 4.42 cm 相当。

## 比較用の絵

models で下の例の 1 本目を 3 路線で実行。旧版のときは before に変え、末尾に
`--src "$BASE/tools/blender"` を付ける。写真は Blender に読み込まない。

```sh
blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
  --variant yamanote --dir "$R/after/yamanote" --size 1440x810 --samples 16 \
  --shots p11,p07,p01,p04,p05,blade,cells,end,gap,glass,jumper,shelf,step,windows \
  --standard front34,head,jr,match34,match_head,sign,skirt
blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
  --variant yamanote --dir "$R/after/yamanote" --size 1100x620 --samples 14 \
  --shots strip_arch,strip_crew,strip_end,strip_joint,strip_sill,strip_window
```

- sobu は shots に p13,p15,p19,electric,gap,glass,shelf、standard に front34,head,match_sobu,skirt。
- chuosobu は shots に空文字列、standard に front34,head,skirt。

実機は gpu のオフラインプレビュー。現行・比較元を個別にビルドし、それぞれ
`API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1 --port 4173 --strictPort` で配信する。
受信した共通・路線別の両ファイルを復元し、対応する GLB のハッシュと各車両の三角形数を検査する。

```sh
# 比較元のプレビュー
node "$Q/game.cjs" "$R/game-before" "$BASE/frontend/public/models/trains"
# 改修案のプレビュー
node "$Q/game.cjs" "$R/game-after"
QUALITY=ultra node "$Q/game.cjs" "$R/ultra"
QUERY='?webgl=1' node "$Q/game.cjs" "$R/webgl2"
TRAINS=e235 QUALITY=medium W=1600 H=900 node tools/train-poses.cjs "$R/poses-webgpu"
TRAINS=e235 QUALITY=medium W=1600 H=900 QUERY='?webgl=1' node tools/train-poses.cjs "$R/poses-webgl2"
# models
python3 -I "$Q/review.py" "$R"
# ブラウザ、ローカルファイルのみ
node "$Q/check-review.cjs" "$R"
```

`review.py` は 336 枚の画像、寸法、GLB と撮影記録のハッシュ、各組の車両・カメラ行列と走行条件を照合する。
車庫のカメラ行列に丸め差が見られたため、カメラ行列の各要素について 1e−12 未満の差を許容。
`$R/review.html` は 310 組。正面・側面の実写入りの表は `private.jpg` と `side.jpg`。
Git に入れるのはゲーム内だけの `game.jpg` を [12-e235-face.jpg](../../../../docs/visuals/trains/12-e235-face.jpg) にしたもの。
運転台は無人で計器の裏を簡略化。朝の正面は実車より室内が明るく見えることがある。塗装、反射、光源の再現度は未定量。
