# L0系の先頭部を照合する

写真は [ref/list.json](ref/list.json) のうち c07（左前方の近接）、c12（反対側から望遠）、c04（側面）、c09（右前上方）。
c07とc04はMaryland GovPics、c12は江戸村のとくぞう、c09はSaruno Hirobanoの撮影。出典・利用条件は台帳に記載。
写真と照合画像は個人の作業場だけに置く。配布モデルは断面と部品を自作する。

## 追加の測点

[marks.json](marks.json) は原寸の写真を目で読み、[cams.json](cams.json) のカメラに合わせて横1920画素に換算した座標。
左上が原点。小数は換算の結果で、元の点の精度を示さない。解像度は c07・c04 が1920×1280、c12 が1920×1248。
既存のカメラを求めた annot.json と区別している。遠い側は壁、柱や光の映り込みで輪郭が隠れる。

|記号|読んだ場所|
|---|---|
|face・lip|灯具枠の上辺とカバーの左右の接点、直上の5個の留め具|
|hood・join・cover|縦の合わせ目、そこに続く横の継ぎ目、カメラと灯具を囲むT字のふた|
|hatch|肩のふたの角。見えない下端は含めない|
|rail・sill・bay|長い段の上縁、下縁とその下の切り欠き。隠れた奥行きは推定|
|arrows・grille|側面に見える上下の切り欠きと、4本の斜めの通風口|
|stripes・ridge|上面の帯の前端、帯を横切る留め具の列|
|swoosh・door|側面の帯とすき間の始点、扉の上端|

作業ツリーの `models` サービスで `frontend/` から実行する。

```sh
Q=../tools/blender/fitdata/l0
for id in c04 c07 c12; do
  OPENBLAS_NUM_THREADS=1 python3 -B "$Q/tools/measure.py" "$Q/cams.json" "$id" - --marks "$Q/marks.json"
done
```

単独の点なら `--marks …` の代わりに `713.7,827.4` などを渡す。投影先は最初に当たる断面の三角形。
`--plane x=1.45` を加えると側面の基準平面に投影する。写真ごとの点の並びや見えている範囲は異なる。
`miss` は輪郭の外。帯の端のように奥行き方向が縮む点は、数画素の違いで推定距離が数十 cm 変わる。
実寸との誤差の上限には使わない。

距離 `d` はカメラで求めた先端の z = 20.583 m から車体後方へ測る。
塗装の既存の基準 `D` は全長28 mから逆算した z = 20.750 m。換算は `D = d + 0.167`。
前照灯・尾灯、端のカメラの位置は [parts/l0_shape.py](../../parts/l0_shape.py) が基準。

## 右前上方からの照合

c09 は別の先頭車で、見えている側が負の x。元の3台の解は固定したまま
[tools/c09.py](tools/c09.py) でこの1台だけを解き直す。灯具・カメラなどの7点に加えて
2つの連結部で側面の青帯の上下端を読んだ。連結部での車幅と帯の高さは推定で、重みは手前の4分の1。
車内からの解と基準点がカメラの背後にある解は捨てる。結果は [c09.json](c09.json) に分けた。

```sh
python3 -B "$Q/tools/c09.py" "$D/c09.json"
python3 -B "$Q/tools/measure.py" "$D/c09.json" c09 - --marks "$Q/marks.json"
python3 -B "$Q/tools/sil.py" overlay "$D/c09.json" c09 "$D" "$D/c09-overlay.png"
```

照合用の17点は横1920×縦1080画素で換算。上面の帯の尖端は現行の面で中心から横へ約0.25 mずれる。
この1点をもとに左右非対称にはしない。高さ、撮影位置、車両による装備差も影響する。
この写真には輪郭評価用の除外マスクがないため、3台の数値評価とは別に扱う。

## カメラ間での測点の照合

`python3 -B "$Q/tools/cross.py"` で面の位置を仮定せず、対応する点への視線の交点を求める。
左右は鏡像とし、中央の点のみ x を0とした。距離による画素の重みを反復して補正する。
同じ写真の左右だけで決まる点も含む。遠近に強く影響される箇所は
`--omit c09` などで1台ずつ外して結果を比較する。

- 灯具上の5点は x = 0、±0.380、±0.462 m、y = 0.951〜0.954 m。2台で各組の RMS は 0.91〜1.01 px。
- 上面の帯は c07 と c12 から中央の先を d = 5.73 m、y = 1.75 m と推定。c09 を加えると
  d = 5.61 m、y = 1.76 m で RMS は2.96から7.46 px へ増える。撮影車、姿勢や曲線の読み違いも含む。
- 側面が大きく写る c04 を入れると、外側の帯の先が既存断面の内側に25 cm以上入る解もある。
  これらは別角度で見え方を確認する目安とし、上面の輪郭を外すような解をそのまま採らない。

## 塗装のメモリと変更前の照合

4096角で1両分の半面を一度に塗ると、中間配列ごとに約839万要素になる。
列を128画素ずつに区切り、窓・ドア・通風口は区間をまたぐ場合に両方の区間で描く。
下絵の解像度と原点は維持し、配信用の圧縮時に2048角にする。
形や塗り分けに手を入れる前の分割処理だけを確かめる場合、`OLD` と `NEW` を
旧版と分割直後の `tools/blender` の場所にして次を実行する。

```sh
for side in OLD NEW; do
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "${!side}/l0.py" -- --tex "$D/$side"
done
cmp "$D/OLD/l0_body.png" "$D/NEW/l0_body.png"
cmp "$D/OLD/l0_body_mr.png" "$D/NEW/l0_body_mr.png"
```

## 先端の輪郭

`python3 -B "$Q/tools/cap.py"` は c07 の下端18点・肩15点、c12 の下端から頬の10点、
c09 の頬12点に対し、画像上の車体内の一点から測点を通る半直線を引き、断面を結ぶ格子の最外交点までのずれを出す。
測点は各写真の原寸で読み、ずれは横1920画素で表す。輪郭に斜めに当たる方向ほど値が大きくなりやすい。
c12 の下の暗い角は境界が特に曖昧。c09 の左側は壁で隠れるので、見える頬だけを測る。

`python3 -B "$Q/tools/profile.py" "$D" --full` は既存のマスクに対する全車の重なりと
各範囲の縦方向の誤差、灯具や窓の中心を置く面の奥行きを表示する。
両コマンドとも別断面 `--shape ファイル名` に対応。比較時は同じマスクを固定する。
c07 では肩の後ろの白い壁が車体に入り、c12 では手前の軌道壁と床下が紛れる。
従来のマスクを採点のために直さず、上の手読みと両方を出す。

### 先端3.2 m を解き直す手順

先の一点に向けて水平・鉛直とも同じ倍率で縮める。縮める前の断面と中心高さ、縮める割合を同時に解く。
旧式の有限長の閉じ方は、縮み切る所でいったん平らになってから幅が増え、斜め後ろから反射縞がくびれて見えた。
新しい倍率は `(1 − exp(−d / fall))^(1/m)`。頂点付近の断面を半径方向にほぼ等間隔に刻む。
灯具・カメラの深さと裾・幅の滑らかさは推定による制約。c12 の暗い角は弱く重み付けする。

```sh
export OPENBLAS_NUM_THREADS=1
python3 -B "$Q/tools/fit_cap.py" "$D/taper.json"
python3 -B "$Q/tools/cap.py" --shape "$D/taper.json"
python3 -B "$Q/tools/profile.py" "$D" --full --shape "$D/taper.json"
blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/tools/zebra.py" -- \
  ../tools/blender "$D/taper-lines" "$D/taper.json"
```

採用値は `parts/l0_shape.py` の `CAP` と `_NOSE` の先頭6行。
灯具・カメラの真下の面までの距離は、表示用の格子を使う `fit_cap.py` と
輪郭の採点用に間引いた格子を使う `profile.py` では僅かに異なる。
いずれも画像上の誤差であり、実寸の精度を保証するものではない。

## 灯具と横の継ぎ目

`parts/l0_panels.py` は本番の三角形への交点を使う。T字のふたの端と大きな留め具は
`marks.json` の face、lip、cover、合わせ目は hood と join を参照。
2本の縦線を横に渡る曲線に合わせるため、先に横線の交点を探す。
継ぎ目の幅、ガラスの厚さ、奥のレンズ、見えない留め具は推定。
前照灯と尾灯は従来と同じ位置で、ゲーム側の発光面が当たる中心は平面に保った。

```sh
python3 -B "$Q/tools/lampscore.py" "$Q/cams.json" "$D" "$Q/lamps.json" - \
  --photos c07,c12 --sheet "$D/glass" --glass
```

写真の四隅を結んだ輪郭と、ガラスの切り口を投影した輪郭を比較する。
`--glass` は本番用の先端格子、ガラスを前へ出した4.5 mmを含む。
従来の引数では簡略格子上の輪郭。いずれも外のゴムと圧縮の誤差は含まない。
画像は `$D/full` に原寸がなければ `$D/work` の横1920画素版を使う。

## 立ち上がりと青帯

```sh
python3 -B "$Q/tools/fit_rise.py" "$D" "$D/rise.json"
python3 -B "$Q/tools/profile.py" "$D" --shape "$D/rise.json"
python3 -B "$Q/tools/side_ink.py"
```

上面は `stripe_edges.json` の268点。横1920換算で各行は画像の y、最初の辺の番号、
交点の x の列。辺は車体の x が小さい順に0〜13。側面は `side_edges.json` の76点。
各行は画像の x と、上から順に帯が始まる y・終わる y（分岐後は2組）。
青成分の変化を拾い、白飛びや影で読み取れない部分を除いた。小数は換算値。
先端と分岐は `marks.json` から別に読む。表の数値を写真からの独立な検定には使えない。

`fit_rise.py` では先端を直した時の表を起点に、上面の輪郭・7本の縁・先端と
天面の横の留め具を固定カメラに投影。辺は画像で最短の距離、点は位置の差、
輪郭は間引いた画素列ごとの高さの差。輪郭の最終値はマスクに戻す `profile.py` で確認する。
高さは平滑化前の断面表。青の先端は現物の先頭から
`5.7334 + 4.0768 |x| − 0.2531 x²` m 後ろ、留め具の列は13.313 m と推定した。
塗装で使ってきた公称の原点からは0.167 mを加える。
`fit_cap.py` は後続の断面変更に影響されないよう変更前の高さに固定。

側面の先端と分岐は4台のカメラから殻の上に解き、中間を推定した。
`side_ink.py` は同じ殻に新旧の帯を載せて比較する。c04の側面では先端が
後ろに見え、c09の斜め上では前に見える。正面寄りの2枚と同時には一致しない。

## 肩・通風口・台車上の段

`python3 -B "$Q/tools/fairing.py"` で `marks.json` の rail、sill と2列の取付線を比較。
c07の手前で白い段が始まる位置から d 5.935〜12.545 m。写真で隠れる端は
視点ごとに違う。特にc09で最前の点は投影が15 px離れる。
横1920画素で点から線分への距離を採り、半幅1.45 mの内側に収める。
段を入れるための側面のくぼみ、見えない床下側、取り付け方法は推定。
段の下の覆いがすべて見える写真はない。検査板はc04、重なる2つの三角形はc07で読んだ。

肩の点検ふたの上縁は `x = 1.107〜1.142` m、側縁は `y = 1.110〜1.360` m、
d は2.655〜4.43 m。肩から側面に回るので、両縁を結ぶ弦に垂直に投影する。
斜めの通風口はc04とc07の四隅から位置と傾きを推定。4段のうち両端が狭い。
`l0.py` の `--views shoulder,bay,flank,flankrear,slot,ridge` で近接を確認する。

## 配信用メッシュ

```sh
node "$Q/tools/check.cjs" "$OLD" public/models/trains/l0.glb
```

`$OLD` は起点の L0 の GLB。3両の階層、材質、三角形数、テクスチャ寸法、容量、
量子化後の外形を検査する。片側1.45 mは殻と新設部品の値で、従来からのロゴ板の厚みは
別に比較する。前端も殻とカメラの張り出しを分ける。1両分の座標を14ビットで
量子化しているので殻の比較の許容差は1 mm。

両先頭車それぞれで、ゲームの前照灯の取付位置4点から最も手前の材質と法線を読む。
φ72 mmに対して半径32 mm以内はすべて灯具、外周まではゲームで載せる光源が
干渉しないこと、大小のカメラの中央がレンズであることを調べる。
通風口は左右4段の縁を除いた内部を片側7,644点ずつ測り、奥板が最初に
当たる面であることを確かめる。個々のねじ穴や斜めからの光線はこの検査に含まない。
台車上の切り欠きは両側の2か所を1か所9,815点で照合する。手前の開口にある白い曲がりと
暗い裏板を区別する。写真に写る範囲の形だけを推定し、配管の種類と隠れた端の実寸は未確認。

### 配信後の先端輪郭

```sh
node "$Q/tools/check.cjs" "$OLD" public/models/trains/l0.glb "$D/packed"
python3 -B "$Q/tools/cap.py" --packed "$D/packed"
```

meshopt の復号と位置の量子化解除をした先頭車の `l0_body` から先端の三角形を取り出し、
先端計測の55本の半直線と重なる辺を全て調べる。元のリング間の対角線も含む。
画像上で一番外側の交点の深さを、各頂点の奥行きの逆数を補間して求める。
cm はこの深さで画像に平行な面へ換算した値。立体形状の実測誤差や上限は分からない。
下表は3efc3496 と a8918953 の比較で、調整に用いた点に対する二乗平均平方根。

|カメラと場所|点数|旧版の px / cm|改修案の px / cm|改修案の最大 px / cm|
|---|---:|---:|---:|---:|
|c07 下端|18|6.20 / 2.84|1.42 / 0.67|3.75 / 1.77|
|c07 肩|15|12.89 / 6.15|0.80 / 0.40|1.65 / 0.79|
|c12 奥の下端と頬|10|28.69 / 27.78|6.80 / 6.61|16.84 / 16.37|
|c09 頬|12|4.72 / 5.30|3.88 / 4.38|5.65 / 6.38|

c12 の暗い角にずれが集中する。c07 で隠れる床下側の回り込みには不確かさが残る。
台車上の側板と頂部を含む全車のマスク、青帯の先端は別途照合している。

## 実機の比較と確認シート

各処理はツリーごとに開発手順のゲートを通す。以下はそれぞれのコンテナの `frontend/` で実行。
比較用の切り出しは `$D/base` に起点の `frontend/public/models/trains/l0.glb` と
`tools/blender` がある前提。`$D` は `../.devcontainer/data`、`$R` はその直下の
`review`。台帳の4枚は `$R/ref/` に元の解像度で置く。写真は配布対象に含めない。

### Blender

`models` で旧版と改修案を描く。写真のカメラと反射縞の照明はどちらも改修側のものを共用。

```sh
export NUMPY_MADVISE_HUGEPAGE=0 OPENBLAS_NUM_THREADS=1
for side in before after; do
  src=../tools/blender
  if [ "$side" = before ]; then src="$D/base/tools/blender"; fi
  mkdir -p "$R/$side" "$R/zebra/$side"
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/tools/zebra.py" -- "$src" "$R/zebra/$side"
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "$src/l0.py" -- \
    --render "$R/$side" --samples 12 --size 1280x720 \
    --views "photo:$Q/cams.json:c07:1,photo:$Q/cams.json:c04:1,photo:$Q/cams.json:c12:1,photo:$Q/c09.json:c09:1,lamps,front34,sidenose,top,low"
done
```

### 実機

ビルド完了後に `gpu` で `API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1 --port 4173 --strictPort`
を起動し、同じコンテナで次を実行。`game.cjs` は比較元を渡したときだけ、当該GLBの応答を差し替える。
撮影前に応答のハッシュと実際の3両の三角形数を確かめる。

```sh
export URL=http://127.0.0.1:4173/ QUERY="" QUALITY=medium TRAINS=l0 W=1600 H=900
node "$Q/tools/game.cjs" "$R/game-before" "$D/base/frontend/public/models/trains/l0.glb"
node "$Q/tools/game.cjs" "$R/game-after"
node tools/train-poses.cjs "$R/poses-webgpu"
QUERY='?webgl=1' node tools/train-poses.cjs "$R/poses-webgl2"
QUERY='?webgl=1' node "$Q/tools/game.cjs" "$R/webgl2"
QUALITY=ultra node "$Q/tools/game.cjs" "$R/ultra"
```

### 照合

`models` で `python3 -B "$Q/tools/review.py" "$R"`、ブラウザのサービスで
`node "$Q/tools/check-review.cjs" "$R"`。実機の4組・各25枚の画像ハッシュと
姿勢やカメラ行列を検査。後退・再生・ループは別の実時間試験なので行列の一致は要求しない。
作業場の `review.html` では実車と改修案、旧版と改修案を同じ箇所で切り替えられる。
`private.jpg` に写真を含む6組がある。リポジトリに残すのは実機画像だけの
[`game.jpg` の写し](../../../../docs/visuals/trains/11-l0-nose.jpg)。
