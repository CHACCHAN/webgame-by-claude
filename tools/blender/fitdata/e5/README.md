# E5・H5 の先頭を写真と照合する

写真の一覧は `ref/list.json`。配列の添字が写真番号。00、03、04、08、09 が E5、02、10 が H5。
06 は鉄道博物館の展示車で、上から見た幅と屋根の参考にした。08 は先行車 S11。写真の画素はリポジトリに入れない。

## 測り方

- 車体寸法の出典と推定の区別は `../../parts/e5_shape.py` 冒頭。座標は x が車両左、y がレール面からの高さ、d が先端からの距離で、単位は m。ゲームの z は 14 − d。
- `observations.json` の `size` は EXIF の回転を反映した写真を測ったときの幅と高さ。原点は左上。点は写真から手で拾った。
  `pins` は同じ部位の対応点、`outline` は外形、`stripe` は帯の参考線。後二つはカメラを解くときに使わない。
  `crop` と `roof_crop` は比較する矩形の左上と幅・高さ。
- `solve.py` で左右対称の対応点と 8 台のピンホールカメラを同時に推定。公表寸法以外はおおよその位置と許容幅を使った。
  `bundle.json` に各カメラの位置（ゲームの x, y, z）、向き（yaw, pitch, roll を rad で）、焦点距離（px）を保存。
  `cams.json` は従来の単眼推定で、今回の比較には使っていない。
- `decode.cjs` が配信用 GLB を展開し、`car0` の三角形をワールド座標に変換して d の形で出力する。
  `compare.py` が先端から 17 m までの部分を各写真に投影。手で拾った輪郭点から法線を引き、外側で最後に交わる三角形の辺までのずれを測る。
  その点の奥行き÷焦点距離で px を cm に換算し、幅 335 cm で割った値も示す。px と cm の p95 は別々に求める。
  IoU は輪郭の両端を結ぶ線より鼻側に限る。重ね絵は緑が手で拾った輪郭、紫がモデル。
- 変更前と変更後でカメラ・輪郭点を固定。精度の目標 2 cm には届いていない。
  340 点の絶対値で平均 10.87 → 3.92 cm、p95 25.76 → 9.63 cm、最大 39.05 → 18.09 cm。
  この値には手で拾った点、撮影位置の推定、展示車や先行車との違いも含む。奥行き方向の誤差は測れない。
  08 の先端が外、09 の屋根が内に残る。屋根の点検蓋と継ぎ目の位置、開口、ルーバーのピッチは写真からの推定。

## 測定の不確かさ

08 を元画像の 4 倍表示で、モデルの輪郭を重ねずにもう一度なぞった。`compare.py -v` で `repeat` と最初の線を比べられる。
線に沿って 0.5 px ごとに、もう一方の線までの最短距離を双方向で集計した。幅 1920 px 換算の p95 は 8.34 px で、目標の 2 px を超えた。
特に暗い排障器の下端を読み取るのが難しい。2 回目の線ではこの 1 枚のモデルとのずれが平均 11.78 → 5.99 cm、
p95 は 27.59 → 13.81 cm となった。比較の 340 点には 2 回目の線を混ぜていない。

09 では先頭車の後ろの幌と帯の交点を別に読み、カメラの推定を点検した。写真上の推定 (790, 640) px に対し、
当初のカメラでは (848, 629) px。3 次元の対応点を固定し、`gap-` を標準偏差 5 px で追加してこのカメラだけ解き直すと、
交点は (800, 638) px まで近づくが、当初の 15 点の再投影誤差の二乗平均平方根は 9.10 → 9.17 px に増えた。
このときの輪郭のずれは平均 6.98 cm、p95 は 10.90 cm。幌を正確に特定できず、改善も一様でないので当初の推定を維持した。

## 再現

`frontend/` で実行する。Node の依存関係と Blender、Python の NumPy と OpenCV が必要。
写真がなくても GLB と数値の照合はできる。カメラを解き直す場合だけ SciPy、シートには Pillow と Noto Sans CJK が要る。

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 BLENDER=/opt/blender/blender
fit=../tools/blender/fitdata/e5
gate=/webgame-by-claude/tools/gate/run.sh
out=/tmp/astra-e5
mkdir -p "$out/ref" "$out/original"
# 形を変更したときに両編成を再生成する
"$gate" cpu node tools/blender-models.cjs trains e5

git show 519a489a:frontend/public/models/trains/e5.glb > "$out/original/e5.glb"
git show 519a489a:frontend/public/models/trains/e5-h5.glb > "$out/original/e5-h5.glb"
node "$fit/decode.cjs" "$out/original/e5.glb" "$out/before.glb"
node "$fit/decode.cjs" "$out/original/e5-h5.glb" "$out/h5before.glb"
node "$fit/decode.cjs" public/models/trains/e5.glb "$out/after.glb"
node "$fit/decode.cjs" public/models/trains/e5-h5.glb "$out/h5after.glb"
for state in before after h5before h5after
do
  "$gate" cpu python3 -B "$fit/compare.py" "$out/$state.glb.bin"
done
```

写真の原寸ファイルは `$out/ref/00.jpg` のように、一覧の添字を 2 桁にして置く。
重ね絵も作るには `compare.py` の引数に `--photos "$out/ref" --overlays "$out/outline-$state"` を足す。
カメラを解き直すときは `"$gate" cpu python3 -B "$fit/solve.py"` で `bundle.json` を更新し、前後を再計測する。

```bash
render_train_review() {
  "$gate" cpu "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 \
    --python "$fit/review.py" -- "$out/$1.glb" "$out/$1" "$2"
}
render_train_review before 0,3,8,deck,chase,roof
render_train_review after 0,3,8,deck,low,chase,roof,zebra
render_train_review h5before 10,2
render_train_review h5after 10,2
python3 -B "$fit/sheet.py" "$out"
"$gate" gpu node "$fit/game.cjs" "$out/garage"
```

`deck` は 06 の屋根、`chase` は先頭台車の 15 m 後方・高さ 7.5 m、`zebra` は反射方向による縞模様。
ゼブラにすると材質が切り替わるので最後に指定する。
`E5.jpg` と `H5.jpg` は前・後・写真の確認用。シートと重ね絵は写真の画素を含むためローカルにだけ置く。
