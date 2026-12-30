# E233系　先頭車の測定

車体を正面から見て右が +x、上が +y、進行方向が +z。原点は台車中心間の中点の地面。単位 m。
[出典・ライセンスと元画像寸法](ref/list.json)。画像はツリーの `.devcontainer/data/review/ref/` だけに置く。
写真と切抜きは撮影位置の推定・数値の測定・見比べに使い、ゲームや Git には入れない。

**配信 GLB とスクリプトの版（12-30）**　`frontend/public/models/trains/e233*.glb` は検査まで済んだ `fbe44c8e` の形。
その後の `19d0c55f`〜`5f15f787` は台車（DT71A・TR255）、PS33D パンタグラフ、床下、窓の押さえの作りかけで、
接触の検査とゲームでの確認が残っている。今のスクリプトから作り直すと、その途中の形になる。

## 基準寸法と仮定

- [0番台の車両資料](https://www.itreni.net/jnrkeishikipage/ec/ece233/jrece233_0.html)、
  [J-TREC の同系列6000代の形式図](https://www.j-trec.co.jp/company/070/03/jtr03_70-75.pdf#page=5)、
  [屋根製作時の調査](../jr-roofs/README.md) を参照。車体幅 2.950、屋根高さ 3.620、床 1.130、連結面間 20.000。
  先頭車体長 19.570 と妻面 −9.75 から最前面を +9.82 とする。冷房装置上端 4.0165、長さ 4.092 は先の調査から。
  番台・編成ごとの細部や空車／積車による床高さの違いは含まない。
- [T37 の側面、京葉線514編成の上方](../jr-roofs/README.md#e233系の運転台上) で読んだ客扉の中心 z は
  6.09、2.47、−2.47、−7.41。前のモデルは最初が 6.96 だった。扉開口幅 1.30、窓の発光範囲、前照灯と尾灯の発光位置は既存の仮定。
- 車体幅と高さを共通とし、頭部の角と前照灯、連結器ボルト 2 点、各扉の開口の上端中央と敷居の中央を使用。
  連結器の位置は遊びがある。カーブにいる車両や奥で暗いところほど不確か。屋根の頂点は上からの p07 では面上に明確な境がない。
  p00、p05 は正面で車両側面がほとんど見えないため冷房装置の頂点も使った。p07 は [前回の測定](../jr-roofs/keiyo.py) から装置の前後を使用。

## カメラの再計算

このツリーのルートで `tools/gate/run.sh cpu docker compose run --rm --no-deps -T fit bash` を開き、
`cd /webgame-by-claude`、`export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2`。
元画像を用意しなくても測点から再計算できる。

```sh
"$PY" tools/blender/fit/ba.py e233 --start guess
"$PY" tools/blender/fit/subject.py e233 keep
```

## ゲームでの確認

gpu の手元プレビュー。比較元の frontend はこの枝と同じ依存で別にビルドする。
比較元と変更側をそれぞれ `API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1 --port 4173 --strictPort`
で配信し、そのつど次の対応するコマンドを実行する。撮影側の作業場所は常にこの枝の frontend。

```sh
export URL=http://127.0.0.1:4173/
# 比較元
node "$Q/game.cjs" "$R/game-before" "$BASE/frontend/public/models/trains"
# 変更側
node "$Q/game.cjs" "$R/game-after"
QUALITY=ultra node "$Q/game.cjs" "$R/ultra"
QUERY='?webgl=1' node "$Q/game.cjs" "$R/webgl2"
TRAINS=e233 QUALITY=medium W=1600 H=900 node tools/train-poses.cjs "$R/poses-webgpu"
TRAINS=e233 QUALITY=medium W=1600 H=900 QUERY='?webgl=1' node tools/train-poses.cjs "$R/poses-webgl2"
# models
python3 -I "$Q/review.py" "$R"
# ブラウザコンテナ内、ローカルファイルのみ
node "$Q/check-review.cjs" "$R"
```

各路線について車庫1、朝15、夜7、走行9で32枚。WebGPU中画質の変更前後、最高画質の変更後、
WebGL 2中画質の変更後。受信したモデルを路線別と共通部分から復元し、配信元のGLBとの
ハッシュ比較、3両それぞれの三角形数、撮影条件、カメラ行列（1e−12 未満の丸め差を許容）を調べる。
後退・再生の試験は別に実時間で行う。`review.html` の一覧から `private.jpg` と `side.jpg` に
進める。これらは実写入りで手元専用。Gitにはゲームの絵だけを入れる。

`clicks.py` に切抜きの倍率、測点、誤差幅。12 枚 184 点の対称解を `solved/` に記録。
P07 のように縦長の写真も焦点距離は長辺を元に推定。p00 と p04 には焦点距離の換算値がなく、探索初期値は概算。
一枚に二つの顔が写る p05 は左側だけをカメラの推定に使う。

|写真|p00|p01|p02|p03|p04|p05|p06|p07|p08|p09|p10|p11|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|測点の RMS（顔位置の cm 相当）|0.92|0.88|1.52|0.92|1.33|1.26|1.96|2.53|0.91|0.94|1.24|0.95|

画像の距離を顔中央での倍率で換算したもの。カメラ・焦点距離・形状が相互にずれるため実車の寸法公差は不明。
別に残した冷房装置の頂部の位置は p01 で (−2.4,+3.7)、p08 で (+13.5,+3.9)、p10 で (−0.3,+3.4) cm 相当の
ずれ（推定投影から読み取りを引いた横と下方向）。p08 の頂部は横に特にずれており、長手方向に同じ精度は期待できない。
最初の扉の上端 z=6.094、敷居 6.121。前照灯の中心 (|x|,y)=(.945,3.323)、帯上端の角は (1.167,1.785)。
奥行きの推定値は前照灯 9.531、帯の角 9.831、肩付近の FRP の継目 9.294。

## 別測点と機器

fit で `"$PY" tools/blender/fitdata/e233/survey.py`。カメラ用の点と重ならない 416 点。
p01、02、04、06、07、10 の 215 点を使い、左右対称の点と片側に寄った点を分け、視線の交点を最小二乗で推定。
残り 201 点は推定から外し、投影した位置を比較した。

|写真|p00|p03|p05|p08|p09|p11|
|---|---:|---:|---:|---:|---:|---:|
|比較点数|35|29|35|30|35|37|
|画像上の RMS（cm 相当）|1.94|4.17|2.73|1.30|2.27|1.84|
|刃の停止位置を除く|1.37|4.17|2.68|1.30|2.04|0.91|

- 最大は p03 の中央の折れ筋 9.26 cm 相当。車体の左右に延びる線の中点は厳密には特定できない。
  p08 はワイパー作動中。p03 も刃の停止位置が読み取れない。p11 の斜めのアーム先端は 8.73 cm 相当ずれる。
- ガラスの明視部は y=2.36〜3.15、幅は下端 2.44、上端 2.59。上端のアーチは中央 3.51、肩 3.32。
  支点は x=.19/.81/.925、予備のふたは .41、高さ約 2.07。尾灯の中心 |x|=.697、高さ 3.327。
  p11 で円形の前照灯は約 31 px、尾灯は 23×32 px。左右前照灯中心間 439 px を 1.89 m として径 .133、幅 .099、高さ .138。
  0 番台は p00、06、08 の上部の運行番号、他は p01、02、03、04、05、09、10、11 の左下に合わせる。
- 排障器の水平な 2 本の抜きは正面から見て右、x=.80〜1.06、高さ .535 と .476。上縁の切欠きは同じ写真から
  絶対値 .97、底 .59。中央線の p00 と p06、京葉線の p02 と p07、京浜東北線の p01 と p09 は左右が異なる。
  前後の区別に使うが、個々の機器の型式までは特定できない。
- 連結面付近はカメラの解では折れ筋で z=9.96、切欠きの上が 9.92。車体端の基準より少し前。
  片側の測点しかないワイパーの刃先や灯具の前後は特に不定。ガラスを貫通しないよう一続きの面に合わせる。

## 側面

fit で `"$PY" tools/blender/fitdata/e233/side.py`。前回使用した
[クハE233-37の山側・海側](https://railfile.jp/east/car/2019/05/tc_e233-37.html)
の 1200 px 幅を左右から測る。画像は手元に残さない。横方向は台車間 13.8 m を仮定、1 px が 1.71 cm に対応。
第一客扉の前後の中心は 6.09〜6.11、両開きの開口幅は枠を含め 1.33。
小窓の範囲は 3.92〜4.68、乗務員扉 7.81〜8.40、前の窓 8.58〜9.33、車端の窓 −9.59〜−8.85。
斜めの p02、04、06、09 も確認。例えば p04 の小窓端は外板に投影すると 3.92〜4.69、
18 mm 内側の面だと 3.82〜4.59。側面の窓寸法は T37 を優先し、車種による差は未測定。

中央線は T35、京浜東北線は 113、京葉線は F54、埼京線は 119 の既存設定。
[京葉線F54](https://2nd-train.net/formations/data/id/4119/) と [554](https://2nd-train.net/formations/data/id/4115/) は
[分割可能な5000番台](https://www.itreni.net/jnrkeishikipage/ec/ece233/jrece233_5000.html)。
3 両の短縮編成では外向きの先頭車を表現し、編成の中ほどで向き合う電気連結器付きの顔は含めない。

## 風防下端の追加測定

fit で `"$PY" tools/blender/fitdata/e233/details.py`。社名と支点上の帯は9方向の画像で測定。
英字社名の範囲は最初の6枚の平均で x=.146〜.908。残り3枚は .145〜.902。
既存素材の文字部分は幅1024 pxのうち708 px。透明な余白を除いて幅 .762 とし、
印刷の下端は帯の上 .033、支点上の境は y=2.117 とした。輪郭の角度による読み違いも含む。

右側の斜めのワイパーは p01、02、04、10 を拡大するとアームの両側に黒い帯が続く。
最初の測点 tip3 は斜めのアームと縦のゴムが接する箇所。別途、そのゴムの上下端を測り、
ガラスの曲面上に投影すると下端 (1.219, 2.447)、上端 (1.278, 2.904)。
p05、08、11 では (1.227, 2.432)、(1.304, 2.880)。モデルでは縁に当たらない幅に収めた。
p07 は影と窓枠の境が不鮮明で、斜めのアーム先端の読みは不確か。最初に読んだ位置を比較対象に残した。

排障器の黒い部分の最下端は輪郭までの距離で比較する。折れ筋の底での後退量は未知。
直前の104 mmで、先の6枚の端点のずれはRMS4.89 cm相当。曲げを残したまま49 mmなら
3.31 cm相当。残る6枚の端点では1.84→2.02 cm相当。裾の奥行きの推定にはこれだけの幅がある。

## 圧縮後の測定と試写

比較元は屋根を改修した 7afa63de。容量と三角形数は屋根改修前の 3efc3496 に対しても検査する。
この枝では各 Compose サービスをプロジェクトの [別ツリーの手順](../../../../docs/wiki/devcontainer.md)
で起動し、重い処理を `tools/gate/run.sh` の cpu（Blender・測定・ビルド）か gpu（実機ブラウザ）に通す。
GPU ブラウザと Blender は時間を分ける。

```sh
# ツリーのルート
mkdir -p .devcontainer/data/base .devcontainer/data/stock .devcontainer/data/review
git archive 7afa63de -- frontend tools/blender | tar -xf - -C .devcontainer/data/base
git archive 3efc3496 -- 'frontend/public/models/trains/e233*.glb' | tar -xf - -C .devcontainer/data/stock
# 各サービスの中
cd /webgame-by-claude/frontend
D=/webgame-by-claude/.devcontainer/data
R=$D/review
BASE=$D/base
Q=../tools/blender/fitdata/e233
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=4 RAYON_NUM_THREADS=4
# models
node tools/blender-models.cjs trains e233
node "$Q/check.cjs" "$BASE/frontend/public/models/trains" public/models/trains \
  "$D/stock/frontend/public/models/trains" "$R/measured"
node "$Q/lettering.cjs" public/models/trains
# fit
"$PY" "$Q/measure.py" "$R/measured"
```

`check.cjs` は実際に配信するGLBを展開し、8面でガラスと枠、灯具、両側面、裾と排障器の穴を検査。
画面に見える範囲を光線で確認したもので、モデルすべての面の水密性を保証するものではない。
`measure.py` はその頂点や輪郭の投影を評価する。画像の誤差は各写真の顔付近の cm 相当。

|共通の輪郭|点数|7afa63de RMS|改修案 RMS|改修案 最大|比較用6枚の RMS 旧→新|
|---|---:|---:|---:|---:|---:|
|連結器を囲む裾|48|7.99|1.63|7.62|7.96→1.00|
|排障器の上端|48|7.99|1.63|6.33|8.36→1.16|
|排障器の下端|23|5.93|2.14|7.74|4.09→1.53|

重なり合う部品の外縁までを測る。面上の対応点間のずれは、推定用215点RMS3.27、最大19.06（p07 右のアーム先端）。
別の201点はRMS2.64、最大10.03（p03 左上の窓）。うち風防3.48、帯と裾2.09、排障器2.37、
横穴と機器2.25、支点1.71、刃とアーム3.57、赤灯0.65。
縦のゴムの端点を別に測ると推定に使った8点のRMS3.26、残る6点は4.08。金属に隠れるゴムの範囲は推定。
追加調整では比較用写真も眺めており、最終値は未知の写真での精度とは異なる。

正面・斜めのガラスと枠等19,519,688本、側面11,179,680本で抜けは検出されず。
ガラスの1,092,280点で z 方向に12.32〜13.57 mm。排障器の穴の内側99,216点、板81,696点を確認。
発光位置の試験は現行と下記の提案で各76,832点、最小すき間15.19、14.17 mm。
圧縮された前面の印字は4編成とも有効幅760 mm、高さ37 mm。いずれもゲーム内換算。

ゲーム側の位置は未変更。採用時は `trainInterior.ts` とテストの先頭客扉を z=6.09、仕切りを7.16付近、
`trains.ts` の前照灯を x=.94, y=3.32, w=h=.13, round=true、赤灯を x=.697, y=3.325, w=.10, h=.138 とする案。
街を走る E233 の `tools/traffic-trains.ts` も要焼き直し。

## 同一視点での見比べ

models。先に `after`、次に `before` で同じ4コマンドを実行。写真は Blender に読み込まない。

```sh
render_e233() {
  local variant=$1 shots=$2
  local extra=()
  if test "$folder" = before; then extra=(--src "$BASE/tools/blender"); fi
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
    --variant "$variant" --size 1440x810 --samples 16 --dir "$R/$folder/$variant" \
    --shots "$shots" "${extra[@]}"
}
for folder in after before; do
  render_e233 chuo p00,p06,p08,s06,head,front34,screen,blade,lamp,lower,rear,slots,crew,cab,gap,step,windows,jumper,corner,roof
  render_e233 keihin p01,p05,p09,p10,s09,head,front34,lower,rear,slots
  render_e233 keiyo p02,p07,s02,head,front34,crew,corner,roof
  render_e233 saikyo p03,p04,p11,s04,head,front34,lamp,gap
done
```
