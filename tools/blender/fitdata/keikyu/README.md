# 京急 新1000形1次車　前面と側面の測定

[資料の一覧](ref/list.json)。画像はローカルの `.devcontainer/data/review/ref` に置き、計測と目視比較だけに使う。
車体の前後の台車中心の中点の地面が原点。正面から見て右、上、手前が x,y,z の正方向。単位 m。

## どの時期を作るか

- 京急の[公式仕様](https://www.keikyu.co.jp/ride/train/)によるアルミ車の全長18、幅2.830、屋根高3.645。
  ゲームは2002年製のGTO車。外形と塗り分けは2007年の1001・1404（k05～07）と2008年の1016（k08）を優先。
  1001・1002・1008の3両に省略する。サービスを表す文字は路線名。
- 1001編成は[2017年の車体更新](https://railf.jp/news/2017/09/17/170000.html)で一部の窓が開くようになり、灯具なども交換された。
  k00・01・03・11・13・14は更新後の姿を含む。これらは車体、窓の境、カバー、連結器の位置の参考。
  同じ系列でも、灯具の中や表示器、編成による表示、交換した空調装置の違いまで同一と仮定しない。
  k02 は扉と車間の参考。大きな1枚窓があり1次車の戸間窓の形の基準から除外。
  k04の撮影日は出典の記載を優先した（EXIFでは1年違う）。k10は室内。k09は左側のみ。
- [扉と窓、更新前の1次・2次の違い](https://ja.wikipedia.org/wiki/京急1000形電車_(2代))。客扉幅1.300、高さ1.850、
  1次車の緑がかった2分割の固定窓と「1」の切り欠き。ワイパーカバーは数字の一部が塗装された時期を対象にする。
  脚回り・屋根の既存寸法根拠は `parts/bogie_th2100.py`・`parts/roof_n1000.py` と[屋根の確認](../roofs/README.md)。

## 側面の読み

チェックアウトのCPUゲートで `fit` サービスを使う。ルートから以下を実行する。座標だけで再現できる。

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2
"$PY" tools/blender/fitdata/keikyu/sides.py
```

### 造形、ゲーム、実写を同じ画角で比較する

`models` の `frontend` で上と同じ D・Q・R を用いる。実写は `$R/ref` のみ。
前後を同じ `render.py` に渡す。撮影の途中から再開するときは必要な視点だけを `shots` に入れる。

```bash
shots=k00,k01,k03,k04,k05,k06,k07,k08,k09,k11,k12,k13,k14,k15,sk00,sk04,sk05,sk07,sk12,head,front34,screen,driver,pilot,cover,number,under,tail,lamp,step,windows,crew,gap,jumper,roof,flank,rear,c1017a,c1018a,c1401a,c1401b,c1404a,c1404b,battery,bracket,c1023a,c1024a,cu,equipment,guide,motor,pan,power,radio,springs,vent,wire,bg00,bg01,bg02,bg03
for pass in before after; do
  src=../tools/blender
  if [ "$pass" = before ]; then src="$D/base/tools/blender"; fi
  "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
    --samples 16 --size 1440x810 --dir "$R/$pass/k" --src "$src" --shots "$shots"
done
```

`gpu` ではビルド済みの旧版・改修案をそれぞれ別のプレビューにする。
`API_PROXY=http://127.0.0.1:9` を設定し、`bun run preview --host 127.0.0.1 --port <ポート> --strictPort`。
ポート4173では `$D/base/frontend`、4182では作業ツリーの `frontend` を使う。
次の撮影はすべて作業ツリーの `frontend` から。両プレビューを同時に立てる必要はない。

```bash
export URL=http://127.0.0.1:4173/ QUALITY=medium QUERY="" K_LIGHTS=""
node "$Q/game.cjs" "$R/game-before" "$D/base/frontend/public/models/trains"
export URL=http://127.0.0.1:4182/
node "$Q/game.cjs" "$R/game-after"
QUERY="?webgl=1" node "$Q/game.cjs" "$R/webgl2"
QUALITY=ultra node "$Q/game.cjs" "$R/ultra"
for mode in current proposal; do
  K_LIGHTS="$mode" node "$Q/game.cjs" "$R/$mode"
done
export TRAINS=keikyu1000 W=1600 H=900
node tools/train-poses.cjs "$R/poses-webgpu"
QUERY="?webgl=1" node tools/train-poses.cjs "$R/poses-webgl2"
```

`K_LIGHTS=proposal` は検査中のページだけ、先頭・後尾の発光位置と窓の範囲を実車に合わせた模型の値に変える。
通常のゲームには反映しない。`current` は同じ画角の現行設定。夜・朝の切替時に空と路面に加えて
車両のスイッチを変え、`../train-lights.cjs` で3両の窓と前照灯、尾灯の値を読む。
`shots.json` は描画方式、画質、配信GLB・画像のハッシュ、車体とカメラの行列、焦点、速度、時刻、灯火を記録する。

最後に `models` の `frontend` で測点と画像を照合する。`review.html` と実写入りの比較用画像は手元のみ。
リポジトリにはゲーム画面だけの `game.jpg` と、同じ車体で発光設定を変えた `lamps.jpg` を収録できる。

```bash
python3 -I "$Q/review.py" "$R"
node "$Q/check-review.cjs" "$R"
```

- [デハ1017](https://railfile.jp/keikyu/car/2002/05/1017.html)・[サハ1018](https://railfile.jp/keikyu/car/2002/05/1018.html)、
  [デハ1401](https://railfile.jp/keikyu/car/2017/11/1401.html)・[1404](https://railfile.jp/keikyu/car/2017/11/1404.html)の海側と後2両の山側。
  [更新後の1001](https://railfile.jp/keikyu/car/2017/09/1001.html)は比較用。1200 px版の1 pxは約15 mm相当。
  線状に流れた背景と車軸から列車の長さ方向を独立に換算。台車中心間12.0は仮定。これでサハ1018の車体長17.522、
  軸距2.098、客扉開口1.311。3扉の中心は−5.41、0、5.41で現行の5.405と1 px以内で一致。台車間と扉中心は動かさない。
- 高さは既存の敷居高1.14を仮定。外枠を含めると乗務員扉 z=7.45～7.96、すぐ後ろの細い窓は6.77～7.12。
  大窓は1.50～3.91、車端窓は6.91～8.45、共に y=1.95～2.86付近。帯は1.79～3.01、裾0.95。
  先頭部で見える最前点はカバー8.74、下裾8.66、上の丸み8.44、排障器8.58～8.62。
  カメラ高が違うと中心線上の高さは側面から10 cm相当ずれる。各写真間のばらつきに共通の系統誤差は含まれない。
  以降の値を含め、写真からの推定は製造寸法の保証ではない。

## 更新前の冷房・アンテナ・台車・床下機器

[1017編成の海側](https://railfile.jp/keikyu/formation/2019/05/1017f.html)の2019年5月11日、車体更新前の4両を使う。
[1017](https://railfile.jp/keikyu/car/2002/05/1017.html)・[1018](https://railfile.jp/keikyu/car/2002/05/1018.html)と
[1023](https://railfile.jp/keikyu/car/2002/05/1023.html)・[1024](https://railfile.jp/keikyu/car/2002/05/1024.html)。
同じ場所で撮られた左右反転のない4枚。戸口と車輪で照合すると1 mが約64.83 px。
反対側から見た1401・1404は4両編成用の機器で更新も受けている。床下の基準は8両の海側に置く。
撮影が2019年なので無線アンテナを2002年のものとみなさず、装置ごとに当時の写真を照合する。
下の測定は車体中心線上の前後位置を優先。高さは視点の影響を受けるので、上端は同じ奥行きの屋根からの差を使う。

- `gear.py` に車軸の間隔からの読みを収録。フードの端と送風側の端は1017で x=532,759 px、後尾1024で441,669 px。
  カバーの長さ約3.50 m、中央は各車の台車中心間の中点から運転台と逆へ約0.70 m。付随車は1017と同じ向き。
  4両編成の4枚でも同様。旧推定は4.80 mで中央。台座の高さ・見えないファンの直径・形、幅は推定。
- 1017の長い白い枠の両端は134と229 px、短い方は382と422 px。k05・k06・k08を正面から見て、
  2本の白い枠と中央の給電部、そこから引き出すケーブル、箱状の排気装置があり、後年の灰色の柱はない。
  k01・k03の灰色の2本は正面で隣同士に見えても側面で離れている。2007～08年の写真は登場時から5年以上を経ている。
- 付随車は同じ向きの2両で集電装置2基。軸は中心から約6.28 m、碍子は約5.97と6.97 m。実車写真での架線の高さと
  ゲームの集電舟上面5.0 mは別。ヒンジ間の推定長を基に上下の腕が届く角度を求める。
- 主要な制御機器箱はデハ1017と1024で編成方向が同じ。サハ1018と1023は補助電源装置と蓄電池を搭載。
  床下は底面の影を除いた外縁を使う。配線、奥行き、海側に写らない山側や箱の内部は写真だけでは決まらない。

### 床下の装置を同定した根拠と限界

- [初期車の編成表と主要機器](https://ja.wikipedia.org/wiki/京急1000形電車_(2代))の8両編成の両端は制御装置と圧縮機、
  2両目は150 kVAの補助電源装置と蓄電池。[サハ1018の記載](https://railfile.jp/keikyu/car/2002/05/1018.html)も参照。
  [圧縮機がある側](https://kojicstage.en-grey.com/Entry/92/)の呼称だけを参照した。模型の寸法や形状は使っていない。
- 制御装置は基準の8両編成の左右端がともに434～651 px。編成基準で−0.787～+2.560 m、左右で蓋の分け方が違う。
  山側は[1009の近接](https://commons.wikimedia.org/wiki/File:Keikyu_1009_Traction_container.JPG)の長さを1400 px幅に換算し、
  装置の両端119と1310、吸気口右端302、中央の梁768、右の細い梁1204、2枚のほぼ等幅の扉と端の1枚を観察。
  箱の上の光の抜け・吊り下げ桁・取っ手・格子・端の配線を形にした。メーカーの銘板は無地。
- [同型のSL-22](https://commons.wikimedia.org/wiki/File:KeikyuN1000-SL-22-1.jpg) は4枚蓋ではなく、片側はボルト、
  反対側は2つの縦取っ手と下のレバー2個、長手端面に通風部。[更新済み1001の山側](https://railfile.jp/keikyu/car/2017/09/1001.html)
  で同形の2枚蓋は389～484 px、推定長約1.45 m。
- [8両編成用のSIV](https://commons.wikimedia.org/wiki/File:Keikyu-N1000-SIV1.jpg) の正面は左の平板、上下に余白のある
  二連の網、縦の取っ手付きの右蓋。[更新後の1002](https://railfile.jp/keikyu/car/2017/09/1002.html)の山側で
  全体584～772、網625～714 px。箱の大きさと位置を見積もる補助として使用。両車とも山側の搭載位置、圧縮機の相手の箱、
  奥行き、台枠から下の配線・配管は推定。特に機器更新前後での位置の一致を保証しない。

### TH-2100AMとAT

- [デハ1009の台車](https://commons.wikimedia.org/wiki/File:TH-2100AM_on_1009.JPG)。全幅1570 pxに換算し軸箱座標
  (285,330) と (1285,330) の間を 2.10 m と置く。輪軸の中心の高さを0.430 m としたとき、左右のコイルの包絡線は
  x=111～224、364～479、1092～1208、1336～1453 px。枕ばりと車体間のリンクの中心は x=643、991 の付近。
  軸箱ふたの4本のボルトは左側で概ね x=242と328、y=287と375。軸箱の上の輪金具の幅はおよそ74 px。
  路盤や車輪は軸箱より奥にあるので、写真から車輪の下端までをそのまま縮尺に使ってはいない。
- 同じ台車の車輪間にある二つの制動機器の中心を1570 px幅で x=673,896、y=402付近、両者の間の隙間を約36 pxと読んだ。
  奥行きは推定。軸箱と同じ縮尺なら横の差は台車中心から約0.234 mで、蛇腹の見える幅は片側およそ0.09 m。
  ブレーキを台車枠の下まで延ばし、両側の調整軸と折り山、車輪側の腕を作った。車輪側の鋳物と車体側の腕は
  既存の異なる材質で、ばねと下座、軸箱側の方が暗くなるようにした。光の方向や付着した汚れは同一ではない。
- 電動台車のギヤとブレーキの裏側は推定。上記の機器4視点は顔の14視点と別に、箱の幅、車軸の間隔を使った
  正対からの画角を設定した。写っている面からの距離、上下位置の傾き、照明は概算。遠近による下縁の誤差が残る。
- `check-gear.py` は台車と床下・連結器、±6°を1°ごとの仮想的な旋回、輪軸から離れた車輪部分を1分割角に対し
  32姿勢、ブレーキとギヤ等の組、コイル1本の自己交差と両端、左右の点検蓋の面方向を調べる。
  旋回角は取付の検査用で、ゲーム内で台車が動くことを示すものではない。ばねのたわみや実際の旋回性能を求める検査でもない。

- `check.cjs` は配信用ファイルの三角形から各車8台の調整軸先端、軸、吊り金具、ピンの面位置・法線、
  蛇腹の3山と2谷、中央が抜けることを検査する。量子化後の出入りの値は設定した形の保持を表す。
  元の写真を1 mm単位で測定できるという意味はない。

### 共通の生成器

東武とJRが使う屋根、連結器、ばね、機器箱は京急の寸法変更の影響を受けないようにした。
`check-shared.py` は比較対象の `tools/blender` と出力先JSONを引数に取る。別々のBlenderで
起点と作業版を生成し、27個の頂点・辺・面数、材質名、平滑フラグ、面の向きと頂点座標（1 µm丸め）の比較に使う。
車両ごとに違う屋根断面を渡す前の部品単位の検査。全編成の最終配信用ファイルの比較とは範囲が異なる。

### 正面のカメラと配信後の測点

- `clicks.py` の座標で `fit/ba.py keikyu` により14視点を推定した。写真を使う作業用のディレクトリは
  `FIT_HOME`。共有の結果は `solved/cams.json`、`solved/pts.json`。車体の分割線などから視点を推定する。
  `survey.py` の点はカメラの基準点と別に打った。更新前の風防、表示幕、カバーの形を重視し、
  前照灯、腰の灯具、排障器、扉などの見える部分を測定。塗り分けの交点は線分を延ばした仮想点を含む。
- 形を求めた7枚は k00・04・05・06・07・12・15の360点。ほかの7枚 k01・03・08・09・11・13・14の371点は
  比較用に分けたが、比較の後にも調整している。旧形状と直接比較できるのは後者のうち各25点。
  数値は画像のずれを被写体の奥行きと焦点距離から換算した長さで、奥行きそのものの測定精度ではない。
  実車との差には撮影時期、装置交換、ワイパーの位置、圧縮やぼけによる読取誤差も入る。
- `check.cjs` は圧縮後のモデルを読み直し `keikyu1000.glb.json` に旧版の25点と改修案の測定対象の頂点群を保存する。
  `measure.py` はこれを読み `measurements.json` に測点、再投影座標、残差を書き出す。
  配信用ファイルを再生成したときは両方を実行する。

### 生成器の検査手順

[開発用コンテナ](../../../../docs/wiki/blender-and-gpu.md)の対応するサービスをリポジトリのCPUゲートから呼び出す。
ルートの下の `.devcontainer/data/base` は3efc3496、`.devcontainer/data/stock` は屋根改修前のf36028db。
作業中のツリーには重ねない。次の変数は `models` の `frontend` から設定する。

```bash
D=/webgame-by-claude/.devcontainer/data
Q=../tools/blender/fitdata/keikyu
R="$D/review"
mkdir -p "$R/check"
for test in gear pt; do
  "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/check-$test.py"
done
for src in "$D/base/tools/blender" ../tools/blender; do
  if [ "$src" = ../tools/blender ]; then label=now; else label=base; fi
  "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/check-shared.py" -- "$src" "$D/cross-$label.json"
done
diff -u "$D/cross-base.json" "$D/cross-now.json"
node tools/blender-models.cjs trains keikyu1000
node "$Q/check.cjs" "$D/base/frontend/public/models/trains" public/models/trains "$D/stock/frontend/public/models/trains" "$R/check"
```

`fit` ではルートから測点を再計算する。保存済みのカメラを使うと写真の再取得は不要。

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2
Q=tools/blender/fitdata/keikyu
"$PY" "$Q/gear.py"
"$PY" "$Q/survey.py"
"$PY" "$Q/measure.py" .devcontainer/data/review/check/keikyu1000.glb.json
```
