# ワモンゴキブリの採寸と確認

ゲームの自作モデルを頭の先から翅の先まで 38 mm として扱う。ゲーム中の体長は 3.4 m。
[出典と原寸](ref/list.json)に挙げた写真は目視と採寸だけに使う。Blender で写真を読む工程はない。

## 背面から見た寸法

[Alex Wild の背面写真](https://commons.wikimedia.org/wiki/File:Periplaneta_americana_-_American_cockroach_%2825859665686%29.jpg)
の長軸を `observations.json` の `axis` に沿って回し、縦 1500 × 横 1160 px の測定画面に置いた。
頭の前縁 y=239、翅端 y=1314 から 28.29 px/mm とした。脚や尾毛が外縁に重なる箇所を避け、
高さ y と左右の縁 x を手で記録した。幅は (右端 − 左端) / 28.29 mm。
前胸背板は前後縁を y=296 と 505 に置くと長さ 7.39 mm、最大幅 9.61 mm。最も幅の広い標本点は前から約 55 %。
`packed.cjs` は配信 GLB の静止時に同じ高さを通る三角形の辺を補間し、前胸背板と左右の前翅の幅を求める。

| 部位 | 断面数 | 幅の二乗平均平方根誤差 旧→新 | 新しい幅の最大絶対誤差 |
| --- | ---: | ---: | ---: |
| 前胸背板 | 5 | 0.296 → 0.045 mm | 0.074 mm |
| 左右の前翅 | 14 | 1.738 → 0.039 mm | 0.104 mm |

同じ写真、同じ断面を輪郭調整にも使った。上の誤差はその投影との一致度で、1 px は約 0.035 mm。
被写体の傾き、左右のずれ、レンズの歪み、別個体の差が含まれる。厚みと光沢は
[斜めからの写真](https://commons.wikimedia.org/wiki/File:Periplaneta_americana_-_American_cockroach_%2825765232092%29.jpg)
と[正面の接写](https://commons.wikimedia.org/wiki/File:Periplaneta_americana_%2825585111140%29.jpg)を目で見て推定した。

- 触角の基部寄りの太さは、背面の白地を背景に軸と直交する濃度の半値幅で 3 区間の中央値が 0.362、0.336、0.300 mm。
  [Okada の解説](https://www.scholarpedia.org/article/Cockroach_antennae)の約 140 節を目安に、柄節・梗節と 138 鞭節を造形した。
  節間の伸びは推定。既存の骨と動作を保つため中心線の長さは従来の 46 mm のまま。
- 写真左の後脚の脛は、長さ 2.26〜2.40 mm の 3 区間でそれぞれ 40、43、45 断面を測り、
  投影幅の中央値が 0.828、0.826、0.773 mm。模型では 0.35〜0.46 mm の基準半径から、
  膝と足首を太く、中間を 13 % 細くした楕円断面を作った。
- 写真左の後脚の長い棘 4 本の投影長は 1.41〜1.55 mm。半値幅の中央値は 0.088〜0.110 mm。
  幅がわずか数画素なので棘の根元と先端の曲がりは斜めの接写も参照した。脛の棘の途中で直径約 0.085 mm、
  根元は暗い窪みと一段張り出す縁を造形。胸に近い基節の透け感は不透明のまま色と凹凸で表現した。
- 複眼の凹み、明るい斑と触角の基部は
  [USGS の接写](https://commons.wikimedia.org/wiki/File:Periplaneta_americana%2C_face%2C_top_of_head%2C_MD%2C_prince_georges_county_2014-02-27-16.34.28_ZS_PMax_%2812835687255%29.jpg)
  に合わせた。ゲーム内で複眼を前照灯として扱う UV 区画は従来どおり。

## 歩行時に脚と殻が重なる問題

実機で前脚の膝が前胸背板の上に出たので、足の着地点と歩幅 1.6 m を保って膝の曲がる方向を変えた。
前脚の膝を前で曲げ、中脚の膝を少し前に出し、後脚の膝が中脚の脛の上を通るようにした。
後脚の基節の前縁には深さ 0.58 mm のくぼみを付け、
中脚の腿の通り道を作った。この寸法は模型の可動範囲から決めた。

途中の形では、前脚の腿の向きが一歩で一周した。始点と終点の姿勢は一致するので、
全キーのクォータニオンを隣同士が短い弧になるようにたどり、最後に符号が逆にならないことも調べる。
圧縮で中間キーが省かれる場合に備え、回転量は 1/48 秒間隔にそろえた。
全関節での最大回転角は 35.29° → 19.51°。未圧縮版と配信版のどちらも一周する回転は残らず、
`roach.py --check` で再読込した改訂版の全骨の行列も、始点と終点の差は 0。

配信 GLB で下記の 193 回のうち、少なくともひとつ交差があった回数は 115 → 0。
旧版で左前脚と前胸背板が重なるのは 40 回、左後脚の腿と左中脚の脛が 40 回、
左後脚の基節と左中脚の腿が 39 回だった。上から見て脚が交差する場所でも、改訂版では上下に隙間がある。

`tarsus2` の付け根の旧新差は、配信前のキーで最大 0.0023 mm、キー間を含む接地中で 0.168 mm。
配信後はそれぞれ 0.167 mm と 0.167 mm。ゲーム用 GLB 内の距離で、読込時の大きさ補正を掛ける前の値。
同じ動作を圧縮したことによる接地中の差は旧版が最大 0.579 mm、改訂版が 0.484 mm。
遊脚中は膝の方向が変わるため、配信後のキー間補間で最大 3.31 mm の差がある。
ゲームと同じ長さ補正と 1.6 m の送りを加えた接地中の爪の根元のぶれは、
横が 0.95 → 0.78 mm、縦が 0.71 → 0.68 mm、進行方向が 1.22 → 1.52 mm だった。

## 羽ばたき中に残る接触

歩行とは別に、開き切った翅の羽ばたき 16 位相を脚の動き 16 位相にそれぞれ組み合わせた。
同じ側の脚との交差数は、前翅が左右とも旧新両版で 0/256、後翅が左右それぞれ 114/256 → 102/256。
後翅を振り下ろすと中脚と後脚の一部を横切る。この数は試した配置の数で、走行中の時間の割合ではない。
膝の向きに加え、後翅の幅が最大に達する位置を付け根から全長の 40 % → 50 % に変えた。後翅の
基部の輪郭は推定。付け根の位置、全長、最大幅、羽ばたき角と開く倍率は従来どおり。
飛んでいる間に脚を畳む動きはゲームにない。後翅を振る角度や脚の飛行用の姿勢を変えるにはゲーム側の調整が要る。

## 確認の再現

各コマンドは `frontend/` から。[実行環境](../../../../../docs/wiki/blender-and-gpu.md)のとおり
Blender は CPU ゲート経由の models、実 GPU のブラウザは GPU ゲート経由の gpu で実行する。
`$BASE` は変更前 `3efc3496` のソースと配信用 GLB を含む展開先。
写真を使う場合は `ref/list.json` にある原寸ファイルを `.devcontainer/data/fit/roach/ref/` にローカルで置く。
比較用の後脚の写真は脚の方向に合わせて 25° と 29° 回転して切り出す。脚の姿勢や照明は標本と異なる。
写真の入った比較画像は `.devcontainer/data/review/` だけに置く。

[写真台帳](../../../../../docs/realism/reference-photos.md)で指定された
[横](https://www.flickr.com/photos/jinaa/142644274)・[正面](https://www.flickr.com/photos/12639178@N07/12537361983)・
[上](https://www.flickr.com/photos/lennyworthington/24516346287)の 3 枚も目視した。
こちらは体色、関節、棘、翅の光沢を見るための補助資料。カメラの向きは目で合わせた推定で、寸法には使っていない。
追加の比較は `$R/ref/roach-{side,front,top}.jpg` の各プレビューを置き、下記の views に
`,ledger_side,ledger_front,ledger_top` を追加して両版を撮影した後に `review.py --ledger` を実行する。
`roach-ledger.jpg` は目視確認専用で非公開。

```bash
D=/webgame-by-claude/.devcontainer/data
BASE="$D/base"
R="$D/review"
BODY=../tools/blender/creatures
SRC="$BODY/fitdata/roach"
views=leg,head,plan,face,cover,shield,top,knee,feet,lateral,chase,side,front34,below,anterior,oblique
for tag in before after
do
  script="$BODY/roach.py"
  if [ "$tag" = before ]
  then
    script="$BASE/tools/blender/creatures/roach.py"
  fi
  mkdir -p "$R/$tag"
  "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 --python "$SRC/views.py" \
    --python "$script" -- --out "$R/$tag/roach.glb" --render "$R/$tag" \
    --views "$views" --size 1280x720 --samples 8 --check
done
RAW="$R/after/roach.glb" node tools/blender-models.cjs creatures roach
ROACH_POSES="$R" node "$SRC/packed.cjs" "$BASE/frontend/public/models/roach/roach.glb" public/models/roach/roach.glb
"$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 --python "$SRC/posture.py" -- \
  "$R/before/rig.json" "$R/after/rig.json"
python3 -I "$SRC/survey.py" "$D"
python3 -I "$SRC/review.py" --references
```

`packed.cjs` は配信 GLB の三角形・容量、三材質、画像 9 枚、骨、複眼、193 位相の各足の最低点を検査する。
`ROACH_POSES` を指定すると、同じ GLB の脚と殻の各三角形を支配する骨の座標系に戻し、
193 回分のワールド行列とともに各版の `rig.json` に保存する。48 キーを 4 分割し、最終キーは先頭と同じ。
`posture.py` はこの位置で左右それぞれ前脚と中脚、中脚と後脚の全節の組み合わせを調べる。
腿と脛は頭の殻、前胸背板、左右の前翅とも突き合わせる。棘と鉤爪も判定に含む。
連続時刻でのすべての接触、触角、口器、胴と基節のつなぎ目は検査の対象外。

左右の閉じた前翅については両翼が重なる範囲を 0.05 mm 刻みの格子で調べ、上側の下面と下側の上面の間隔を測る。
開閉途中の全接触を判定する検査は行っていない。
眼の光源重心は 15 mm、脚の最低位置の差は 2 mm を今回の目安とした。どちらもゲーム内の寸法。
金属色用の青チャンネルは生成時 255 だが、配信 WebP の復号後は圧縮のため一定にはならない。
今回の配信 3 枚では平均 253.92〜254.29、最小 222〜236。旧版の平均は 253.93〜254.14、最小 222〜241。

別途、各版で `bun run build` の後、`API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1`
でオフラインプレビューを起動し、起動した版ごとに `node "$SRC/game.cjs" "$R/before"` または
`node "$SRC/game.cjs" "$R/after"`。新しい版では `node tools/roach-wings.cjs "$R/check"` と
`OUT="$R/check" node tools/paint-drawn.cjs roach` も両描画方式で実行する。
Linux では `gpu-errors.cjs` の `WEBGPU=1` と同じ `--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU`
を、テスト用 Chrome の起動時に指定。両ツールは `CHROME` に実行ファイルを渡せる。
WebGL 2 の撮影だけ `QUERY=?webgl=1` を付け、出力の方式名と保存された画像を確認する。
最後に models で `python3 -I "$SRC/review.py" --pair` を実行すると両版のカメラ位置と左前脚の足の位置を比較し、
モデルとゲームの画面だけの[確認シート](../../../../../docs/visuals/roach/01-legs-shell.jpg)を作る。

## 走行画面の合わせ方

`game.cjs` は旧新版とも霧降湖の朝の路面でカウントダウンをそろえ、
`sim.resetOnTrack(2270, 0, 18)` から 1/60 秒ずつ 12 回送った所で止める。
追跡カメラ、後方、脚、頭、翼の 5 景を撮る。最後の 1 景だけ翅を開く。
1280 × 720 の高設定、Radeon RX 5700 XT で WebGPU と WebGL 2 を調べた。
コース位置は 2273.596 m。旧新版でカメラの位置、向き、画角、胴の原点は数値差 0。
左前脚の `leg_L1_tarsus2` のワールド座標の差は 0.781 mm。
上の接地中の差にはゲームの読込時の長さ補正を含めず、この差には含めた。
写真で見た姿勢とは別に、同じ走行時刻で脚や翅の見え方を比べるための確認である。

`roach-wings.cjs` は 960 × 540 で 3 方向 × 5 姿勢、その後に 9 m 浮かせてからの開閉と羽音を調べる。
高負荷時に途中で止まったので、再試行はローカルコピーだけで撮影待ち時間を 30 秒から 120 秒へ延ばした。
`paint-drawn.cjs` は既定色と全 4 色への切替、3 色での作り直し、夜の走行を検査する。
画面遷移と追跡の確認は `WEBGPU=1 VEHICLES=roach,hayate,roach OUT="$R/gpu-1" node tools/gpu-errors.cjs`。
2、3 回目は `VEHICLES=roach`、`VEHICLES=hayate,roach` とし、出力先を別々にする。
WebGL 2 の確認は初回と同じ順番で `QUERY=?webgl=1` を付ける。
