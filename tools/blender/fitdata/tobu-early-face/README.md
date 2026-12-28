# 東武30000系と50000系の先頭・側窓・車間

対象は30000系の東上線と伊勢崎線、50000型、50050型、50090型。各3両に短縮。単位はm。
車両の原点は前後台車の中央のレール上。正面に向かって右へ+x、上へ+y、手前へ+z。
素材は既存の自作スクリプトと自作表示、追加の形状と塗り分けも数値から作成。

## 基準

- [東武鉄道の車両紹介](https://www.tobu.co.jp/corporation/rail/vehicles/)では30000系の最大幅2.789、最大高4.080。
  [車体の基準幅](https://ja.wikipedia.org/wiki/東武30000系電車)2.770、床高1.150。基準幅で扉位置の尺度を固定。
- 同社の諸元と[形式ごとの違い](https://ja.wikipedia.org/wiki/東武50000系電車)から50000型と50090型は幅2.800、
  50050型は幅2.770。50090型のみ先頭車の連結面まで20.130、他は20.000。床高1.125。
- 台車間13.800はゲームの基準値。屋根の高さと各機器の位置は[前回の測定](../tobu/README.md)を使う。
  写真上の厚み、色、隠れた部品や台車中心から扉までの寸法は推定。

## 撮影条件

[写真とライセンス](ref/list.json)。Wikimedia Commons の原寸画像で測り、表示用の切り出しの左上、
幅と高さ、表示幅を`clicks.py`の`CROP`と`SIDE`に記録する。各扉の上と下、
前面の複数の基準点を使い、写真ごとにカメラの位置・向き・焦点距離を求める。
斜めの窓は縁の水平部と垂直部を延ばした交点を使う。表示の文字は既存の自作の路線名に限る。
営業写真と行先、撮影時刻は異なる。

`models` 内の `frontend` から、手元の検討用画像は以下で作成。写真・HTMLの名前は各写真の記号。
`R=/webgame-by-claude/.devcontainer/data/review` 以下はGitの対象外。画像は数値の再計算に不要。

```sh
Q=../tools/blender/fitdata/tobu-early-face
python3 -I "$Q/sources.py" "$R/ref" a47 a21 a48 a18 a46 a35 a08 --name 30000
python3 -I "$Q/sources.py" "$R/ref" --crops a47:2098,430,1440,1770,750
```

`fit` サービス内のルートから、CPUゲートを通して実行。

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2
"$PY" tools/blender/fit/ba.py tobu-early-face --start guess
"$PY" tools/blender/fit/subject.py tobu-early-face keep
"$PY" tools/blender/fitdata/tobu-early-face/survey.py
```

測定用の定義は `clicks.py` のカメラ基準点248点と、`survey.py` の別の画像上の点。
それぞれの形式で鏡面対称の位置を左右合わせて三角測量した。R は車両の右側で正面写真の左。
別の視点からも各点が合うかを確かめた。カメラはどの写真でも基準点だけから求めた。
測点の左右の対応は撮影時に先頭だったかによらず同じ。数値はカメラ軸に直交する前面付近の面での距離。
レンズ収差を無視し、全車を水平な直線上とした。実物の部品寸法を保証する値ではない。

|測量した点|形を求めた画像|測点数|RMS cm|別視点|測点数|RMS cm|
|---|---|---:|---:|---|---:|---:|
|30000系|a47 a18 a21 a35|186|2.32|a46 a08|94|1.41|
|50000系|b26 e52 b32 t35 e51|190|1.61|e42 t25 b21 t33|150|2.49|

50090型の t25 と t33 はラッピング車で、形の照合にだけ使用。t33 はカーブのため側面に見える扉が
後ろの車両のものなので顔だけで撮影条件を求めた。b21 の銀縁の頂点は左右が曖昧で約13cmずれる。
50050の左右端は15 mm内側、50090の乗務員室は前方へ130 mmと仮定して同一尺度に換算。
別の車両なので連結器の振れ、窓のブラインド位置、車号、電灯やスカートの取付位置は完全には揃わない。

## 屋根着手前と今回の起点

配信ファイルのヘッダーで確認。左は屋根着手前 `3efc3496`、右は `ccfc99f6`。
今回の変更は両時点から各1.5倍以内、材質は1両30以下を目安にする。

|車両|着手前の三角形|着手前のバイト|屋根改修済み三角形|屋根改修済みバイト|
|---|---:|---:|---:|---:|
|30000 東上線|147,152|2,849,884|200,424|3,784,076|
|30000 伊勢崎線|147,152|2,806,280|200,424|3,740,472|
|50000|110,712|2,241,172|162,148|3,134,032|
|50050|110,661|2,270,236|163,849|3,192,428|
|50090|110,795|2,168,512|162,231|3,062,644|

## 配信GLBを再度読み込んで測る

`models` サービス内の `frontend` から。比較用に `BASE` は `ccfc99f6` のルート、
`STOCK` は `3efc3496` のルートを指定。旧モデルを変更せずに比較する。
末尾にGLB名を1つ付ければ1編成を検査できる。

```sh
Q=../tools/blender/fitdata/tobu-early-face
node tools/blender-models.cjs trains tobu30000
node tools/blender-models.cjs trains tobu50000
P=frontend/public/models/trains
node "$Q/check.cjs" "$BASE/$P" public/models/trains "$STOCK/$P" "$R/decoded"
```

`check.cjs` でメッシュを実配信の座標に戻す。未使用の面も含めた三角形、各車の材質、画像解像度、
塗色や表示のUV、前後の車体の接続位置、ノード構成などを検査する。
金属面の法線などに使う繰返しテクスチャの座標は範囲外を許容し、印刷用のアトラスと区別。
窓は両面の頂点の順序・厚さ・隙間、側面は外板から49 mmを超える意図しない凹みを調べる。
材質間の量子化のずれを考慮し、実寸相当で4 mmほどガラスを窓枠の下に延ばした。
測定範囲はスクリプト内の座標と走査幅に限定。ガラス表面はBLENDで背面をカリングする。

`fit` から `"$PY" tools/blender/fitdata/tobu-early-face/measure.py "$R/decoded"`。
`measure.py` はGLBから書いた頂点だけを使って、測点に対応する部品の中心や縁を決める。
丸みを帯びた角は写真と同じく直線の延長上の交点を採用。写真測点から求めた三次元座標は
この工程では使用せず、測った頂点を画像に投影して初めて写真と比較する。
前照灯の中心はカメラを決める測点の一つでもある。灯具の新旧比較に限り、前照灯と尾灯を合わせて計測。

- 30000系は配信ファイルで東上線 195,403 三角形・4,022,940 B、伊勢崎線 194,627 三角形・3,975,240 B。
  材質はどちらも先頭から 28・27・28。前面4か所の正面各1,501,430本、窓まわり5方向各合計2,122,500本、
  各編成両側8,944,288本の範囲で奥抜け0。風防と貫通扉のガラスは13.93〜15.52 mm。
  形を求めた186点のRMSは2.62 cm、別視点94点は1.54 cm。前照灯と尾灯は計24点で4.06→1.27 cm。
  最大はa21の向かって左端の排障器下端11.94 cm。広角写真で、実車の形とレンズ収差の寄与は未分離。

## 写真と同じカメラでの比較

`R` はこの作業用ツリーの `.devcontainer/data/review` の絶対パス。写真・撮影元のHTML・
それらを含むシートや確認ページはここだけに保存する。画像のない別環境では
`ref/list.json` の各Commonsページで出典と条件を確認してから、元画像を
`$R/ref/<記号>.jpg` として用意する。元写真は機器の位置・形・仕上げを読むために使用。
車体や表示の画素、法線、部品の形は自作コードから生成した。

`models` サービスの `frontend` から、1回に1編成ずつ描画。時間がかかる場合は
`--shots` の列を分割できる。旧版を作るときは `--src "$BASE/tools/blender"` を足し、
出力先を `$R/before/3` などとする。カメラ・解像度・照明は新旧共通。
写っているのが編成の反対側のときはカメラを後尾へ回す。車両のどちら側が
先頭かはモデルの既存車号に合わせた。a21 は停車中の尾灯を点灯している。

```sh
blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
  --series 3 --variant tojo --size 1280x720 --samples 12 --dir "$R/after/3" \
  --shots head,a47,a46,a21,a35,sa35,screen,hatch,blade,lamp,lower,crew,step,windows,jumper,gap,rear,front34
```

|出力先末尾|series|variant|shots|
|---|---|---|---|
|3|3|tojo|`head,a47,a46,a21,a35,sa35,screen,hatch,blade,lamp,lower,crew,step,windows,jumper,gap,rear,front34`|
|3i|3|isesaki|`a18,a08,lower,lamp,rear,front34,head`|
|5|5|tojo|`head,b26,b32,b21,sb26,screen,hatch,blade,lamp,lower,crew,step,windows,jumper,gap,rear,front34`|
|5i|5|isesaki|`e51,e52,e42,se52,lower,lamp,rear,head,front34`|
|5t|5|tj|`t35,t25,t33,st35,head,windows,lower,lamp,front34,rear`|

## 実機比較の再現

起点と現行の各 `frontend` で `bun run build`。DBやAPIを起動せず、各ビルドの場所で
`API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1 --port 4173 --strictPort`
を一度に一つだけ用意する。ゲートを通し `gpu` サービスで各ブラウザーを1回ずつ実行する。
作業ツリーの `frontend` から、旧版のプレビューでは最初の行だけ、新版ではそれ以降を実行する。
比較するグループは `LINES=3,3i` や `LINES=5,5i,5t` で分割できる。

```sh
node "$Q/game.cjs" "$R/game-before" "$BASE/frontend/public/models/trains"
LAMPS=1 node "$Q/game.cjs" "$R/game-after"
QUALITY=ultra node "$Q/game.cjs" "$R/ultra"
QUERY='?webgl=1' node "$Q/game.cjs" "$R/webgl2"
TRAINS=tobu30000,tobu50000 node tools/train-poses.cjs "$R/poses-webgpu"
QUERY='?webgl=1' TRAINS=tobu30000,tobu50000 node tools/train-poses.cjs "$R/poses-webgl2"
```

`game.cjs` は配信されたファイルと分離された共通部分をブラウザーから取得して復元する。
元のGLBとハッシュを照合し、車庫と走行中に3両の三角形数を検査する。
`LAMPS=1` は現行設定で全画面を撮影した後、検査ページのメモリ上だけで
発光面の座標と寸法を合わせて近景を追加する。改修案の形状はどちらでも同じ。
ゲーム本体の設定ファイルは変更しない。

`models` で `python3 -I "$Q/review.py" "$R"` とすると `review.html` と3枚の一覧を生成する。
左右のカメラ行列と車両行列、時刻、速度を照合。後退と録画再生は別試験で、左右に時間差があり得る。
オフラインでの操作検査はブラウザー環境で `node "$Q/check-review.cjs" "$R"`。
写真元へのリンクを開くことは検査に含まない。公開候補はゲームだけを撮影した `game.jpg`。
