# E231系と209系の運転台まわり

屋根の枝 `7afa63de` の7編成を比較元とする。座標は地面から上を y、
台車中心間の中点から運転台に向かう方向を z、正面から見て右を x、単位 m とする。
画像は測定と見比べにのみ使う。配信物と Git には含めない。

## 先頭車の側面

[前回の出典一覧](../jr-roofs/ref/list.json) の RailFile.jp の山側写真を再参照。
`models` の frontend で `python3 -I ../tools/blender/fitdata/jr-face/side.py`。
幅 1,200 px の側面写真で扉の中央、窓の外周、乗務員扉とその窓を読み、
屋根の作業で採寸した車軸を基準に車体中心からの距離を求めた。
1 px は約 1.7 cm で、枠の明暗だけで 1～2 px 動く。
台車間は前回と同じく E231 は 13.8、209 は 13.3 を仮定。209 のゲーム内台車間は 13.8 のまま。

|記号と出典|先頭客扉 z|第1・2客扉間の窓 z|乗務員扉 z|
|---|---:|---:|---:|
|[mu20](https://railfile.jp/east/car/2017/09/tc_e231-22.html) 武蔵野線 MU2|6.95|3.90～5.50|8.45～9.05|
|[k49](https://railfile.jp/east/car/2023/12/tc_e231-804.html) 東西線 K4|6.97|3.91～5.52|8.45～9.04|
|[k15](https://railfile.jp/east/car/2004/01/tc_e231-8501.html) 近郊形 K-01|6.07|3.90～4.64|7.78～8.38|
|[c4384](https://railfile.jp/east/car/2011/03/tc209-2156.html) 房総 C438 クハ209|7.41|3.87～5.98|8.87～9.45|
|[c4387](https://railfile.jp/east/car/2011/03/tc208-2156.html) 房総 C438 クハ208|7.41|3.91～6.00|8.87～9.45|
|[c4385](https://railfile.jp/east/car/2011/03/m209-2190.html) 房総 C438 モハ209|7.41|3.90～5.99|なし|

残りの客扉は全6枚で +2.46～2.47、−2.46～−2.49、−7.41～−7.43。
209 は旧版の扉間隔 4.80 に対し、C438 の3両とも 4.94 前後。
横長の客窓の幅は E231 が 2.03～2.08、209 が 2.09～2.11。
車端の小窓の範囲は |z| = 8.81～9.62。先頭車最後の窓は各編成にある。

## 写真と基準点

[出典台帳](ref/list.json) に Commons の原画ページ、作者、ライセンス、原寸と EXIF を記録した。
`j00` の番号は撮影順ではなく台帳のキー。写真そのもの、実写との照合用画像は Git 管理外。
台帳の原画を確認する場合は、同名で比較用ツリーの `.devcontainer/data/review/ref/` に置く。
実車の銘板、ワイパー、灯具、側面のステンレスの明暗はすべてスクリプトで作った。
総武線 B11 と常磐線 111 では `j04`〜`j06` で編成札の数字が上下にある。
上は数字のみの色札、下は B11 と 111 の白文字とした。近郊形は `j16`、`j17`、`j19` の
運転台手前にある濃色の地に白文字の札。架空の S-35 と車両番号はゲームの設定を引き継ぐ。
常磐線の電連は [iTreni の車番・仕様の記録](https://www.itreni.net/jnrkeishikipage/ec/ece231/jrece231_0.html)
も参照。基本編成のクハE230と同じく上野方は電連なしとした。
`j05` と `j06` はこの側を写しているので 3 両目のローカル座標と比べた。

- `clicks.py` の正面 17 枚では屋根、密着連結器の上下の孔、前照灯、客扉中心の上端と敷居を各 13 点、
  近郊形の側面 `j18` では戸口の 8 点をカメラの基準とした。
  `width=1350` の座標はその幅に等比縮小したときの値。切り抜き位置は原寸。
- [屋根版](../jr-roofs/) の車両寸法と扉位置を使い、前照灯の位置は 209 系を除き旧モデルのまま。
  209 系は `j28` から中心を推定し直した。基準に使った前照灯は検証の点数に入れない。
  密着連結器の高さと奥行きもモデル内の近似値で、実車の首振りには追従しない。
- `survey.py` で各原画の中心を主点とする透視カメラを解いた。
  EXIF の 35 mm 換算焦点距離は初期値かつ緩い制約。記録がなければ仮の焦点距離から解く。
  `--plane` の表示は基準面上の読み取りで、奥行きの測定値ではない。
  `s00`、`s11`、`s25` は正面と同じカメラで見る側面、`s18` は側面専用。
- `measure.py` はカメラに使わなかった点と配信用 GLB の対応点を比べる。
  画像上の差を、カメラから前面の基準位置 (0, 2, 9.74) までの距離と焦点距離から cm 相当に換算する。
  出力は順に点数、二乗平均平方根、最大値。斜めの写真では奥行き、撮影角度、読み取りの差も含む。
  `reserved` は初稿のあとで追加した 6 枚の値も別掲したもの。見比べてから修正した箇所を含む。
  編成札の配置は個体でも異なる。特に `j21` は左上、S-35 のモデルは左下で、
  同じガラス上の違いとして札の差も集計に残した。近郊形の基本編成 K04 は排障器の切欠きが
  付属編成と違うため `j17` にはその点を置いていない。
- 上端と下端の比較では、旧・新どちらにもある排障器の全三角形を同じ写真に投影し、
  横に 1/8 px 刻みで輪郭を取り、各測点から最短の距離を求める。三角形の頂点のずれとは異なる。

## 造形と推定

|対象|採寸に使った主な写真|モデルで区別した箇所|
|---|---|---|
|武蔵野・総武・常磐|j00、01、04〜06|灯具の二重面、停止時の刃と腕、常磐線の電連と左右の栓|
|地下鉄東西線直通|j08、09、11、12|非常扉、扉と運転台の別々のゴムと窓、右の栓を避ける切欠き|
|近郊形|j16〜19、21|上段の丸形前照灯、下段の尾灯、深い電連開口、短い客窓|
|209 系|j24、25、28、30|灯箱、連結器上部の斜めの切欠き、房総の白い排障器と南武の低い鋼板|

ガラス厚は Z 方向 12 mm と仮定。表裏で同じ対角線を使い、外側の曲げ部分に分割を寄せた。
縁の断面、ガラスの色、部品の出入り、仕切り・腰掛け・運転台、車間の配管とジャンパ線は推定。
行先表示はゲームの路線名のみで、写真と同じ駅名や列車番号、編成、乗務員、天気は再現していない。

## 追試の手順

実行は専用の作業ツリーに対応する Compose コンテナ内。Blender・テスト・計測は
`tools/gate/run.sh cpu`、実機ブラウザは `tools/gate/run.sh gpu` をリポジトリ直下で通す。
比較元を `git archive 7afa63de frontend tools/blender` から `.devcontainer/data/base` に展開する。
コンテナ内の作業ディレクトリは `frontend`。以下の環境変数を各コンテナで設定する。

```sh
D=/webgame-by-claude/.devcontainer/data
R=$D/review
BASE=$D/base
Q=../tools/blender/fitdata/jr-face
```

カメラを解く `fit` では同梱の `$PY` を使う。数値の再現には写真は不要。
`--keep` は再計算したカメラと曲面の寸法を保存する時だけ付ける。

```sh
# fit
"$PY" -B "$Q/survey.py" --plane
# models
node tools/blender-models.cjs trains jr209 e231
node "$Q/check.cjs" "$BASE/frontend/public/models/trains" public/models/trains "$R/shapes"
# fit
"$PY" -B "$Q/measure.py" "$R/shapes" --detail
```

配信版の検査では屋根の機器、リブ、台車、床下の各材質で頂点の位置を双方向に照合する。
戸口と窓の縁で分割し直した屋根の地肌は、旧版の運転台との継ぎ目まで
（E231 系が 9.30 m、209 系が 9.34 m）、頂点から反対の版の三角形までの距離で照合する。
209 系では乗務員扉に合わせ側面の継ぎ目を 9.47 m に移したが、屋根リブの基準は 9.34 m のまま。
灯具は描画側のレンズを覆う矩形の内側 41 × 41 点を調べる。209 系は現行と提案した新位置の両方。

札は `models` の `python3 -I ../tools/blender/e231_textures.py` と
`python3 -I ../tools/blender/e231_kinkou_textures.py` で再現できる。
出力先を引数で指定し、`set_plate.png` を取り出せば他のファイルは変えずに済む。

新旧の未圧縮モデルは `models` で同じカメラから描く。下の各行は個別に実行できる。

```sh
row() {
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
    --src "$BASE/tools/blender" --dir "$R/before/$1" --variant "$1" --shots "$2" --samples 8 --size 1088x680
  blender -t 4 -b --factory-startup --python-exit-code 1 -P "$Q/render.py" -- \
    --dir "$R/after/$1" --variant "$1" --shots "$2" --samples 8 --size 1088x680
}
row musashino head,corner,screen,skirt,gap,step,lamp,blade,jumper,windows,j00,j01,s00
row sobu head,corner,crew,gap,j04
row joban head,corner,screen,skirt,rear,coupler,j06,j05
row tozai head,corner,screen,skirt,cab,blade,step,j08,j09,j11,j12,s11
row kinkou head,corner,screen,skirt,upper,lamp,windows,crew,j16,j17,j19,j21,s18
row boso head,corner,screen,skirt,gap,crew,lamp,blade,step,jumper,j28,j30
row nambu head,corner,screen,skirt,rear,cab,j24,j25,s25
python3 -I "$Q/review.py" "$R" --photos
```

7 本の `match-<路線>.jpg` で旧版、改修案と実車を比較できる。`private.jpg` は正面全体、
`side.jpg` は側面の一覧。いずれも作業ツリーの外へ配布しない。

## 実機での照合

比較元の `frontend` は同じ依存でビルドする。この枝で型検査、ビルドと電車の 5 テストを実行。
配信元はそれぞれの `frontend` から `API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1 --port 4173 --strictPort`
で起動する。比較元と改修側は別々に配信する。ブラウザの実行場所は両方ともこの枝の `frontend`。
DB と API サーバーは使わない。

```sh
export URL=http://127.0.0.1:4173/
# 比較元を配信中
node "$Q/game.cjs" "$R/game-before" "$BASE/frontend/public/models/trains"
# 改修案を配信中
node "$Q/game.cjs" "$R/game-after"
QUALITY=ultra node "$Q/game.cjs" "$R/ultra"
QUERY='?webgl=1' node "$Q/game.cjs" "$R/webgl2"
TRAINS=e231,jr209 QUALITY=medium W=1600 H=900 node tools/train-poses.cjs "$R/poses-webgpu"
TRAINS=e231,jr209 QUALITY=medium W=1600 H=900 QUERY='?webgl=1' node tools/train-poses.cjs "$R/poses-webgl2"
# models
python3 -I "$Q/review.py" "$R"
# ブラウザでローカルファイルのみを検査
node "$Q/check-review.cjs" "$R"
```

`game.cjs` に `LINES=musashino,sobu,joban` のように指定すれば編成ごとに分割できる。
選択した各編成に対し、配信された共通ファイルと個別ファイルを復元してダイジェストと車両ごとの三角形数を照合。
車庫 1、朝 15、夜 7、走行 9 の計 32 枚ずつ描く。実際の走行を止めたまま車両座標系のカメラで近接を撮影し、
走行中の比較は 116 km/h から開始。最後は通常の追走視点に戻る。
`review.py` でダイジェスト、カメラ、各車体、時刻、位置と速度を照合し、
`review.html` の画像をローカルから参照する。後退とリプレイだけは実時間の独立走行。
`game.jpg` は実機の画像のみで作る新旧比較で、これだけを `docs/visuals/trains/` に保存する。

### 取り込み時の確認点

- `frontend/src/game/vehicle/trains.ts` の 209 系。頭灯を x = ±0.670、y = 1.450、幅 0.190、高さ 0.130、
  尾灯を x = ±0.910、y = 1.450、幅 0.161、高さ 0.126 へ。窓の上下端は据え置き。
- `frontend/src/game/render/trainInterior.ts` の `pitchByLine.jr209` を 4.94、
  `saloonEnds` の近郊形 `lastDoor` を 6.08 へ。ゲーム側は Opus 担当。
  この比較では現在の発光位置と客室投影をそのまま記録している。
