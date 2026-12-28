# ワモンゴキブリの採寸と確認

ゲームの自作モデルを頭の先から翅の先まで 38 mm として扱う。ゲーム中の体長は 3.4 m。
[出典と原寸](ref/list.json)に挙げた写真は目視と採寸だけに使う。Blender で写真を読む工程はない。

## 背面から見た寸法

[Alex Wild の背面写真](https://commons.wikimedia.org/wiki/File:Periplaneta_americana_-_American_cockroach_%2825859665686%29.jpg)
の長軸を `observations.json` の `axis` に沿って回し、縦 1500 × 横 1160 px の測定画面に置いた。
頭の前縁 y=239、翅端 y=1314 から 28.29 px/mm とした。脚や尾毛が外縁に重なる箇所を避け、
高さ y と左右の縁 x を手で記録した。幅は (右端 − 左端) / 28.29 mm。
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
- 写真左の後脚の長い棘 4 本の投影長は 1.41〜1.55 mm。半値幅の中央値は 0.088〜0.110 mm。
  幅がわずか数画素なので棘の根元と先端の曲がりは斜めの接写も参照した。脛の棘の途中で直径約 0.085 mm、
  根元は暗い窪みと一段張り出す縁を造形。胸に近い基節の透け感は不透明のまま色と凹凸で表現した。
- 複眼の凹み、明るい斑と触角の基部は
  [USGS の接写](https://commons.wikimedia.org/wiki/File:Periplaneta_americana%2C_face%2C_top_of_head%2C_MD%2C_prince_georges_county_2014-02-27-16.34.28_ZS_PMax_%2812835687255%29.jpg)
  に合わせた。ゲーム内で複眼を前照灯として扱う UV 区画は従来どおり。

## 確認の再現

各コマンドは `frontend/` から。[実行環境](../../../../../docs/wiki/blender-and-gpu.md)のとおり
Blender は CPU ゲート経由の models、実 GPU のブラウザは GPU ゲート経由の gpu で実行する。
`$BASE` は変更前 `3efc3496` のソースと配信用 GLB を含む展開先。
写真を使う場合は `ref/list.json` にある原寸ファイルを `.devcontainer/data/fit/roach/ref/` にローカルで置く。
写真の入った比較画像は `.devcontainer/data/review/` だけに置く。

```bash
D=/webgame-by-claude/.devcontainer/data
BASE="$D/base"
R="$D/review"
BODY=../tools/blender/creatures
SRC="$BODY/fitdata/roach"
views=leg,head,plan,face,cover,shield,top,knee,feet,lateral,chase,side,front34,below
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
    --views "$views" --size 1280x720 --samples 8
done
RAW="$R/after/roach.glb" node tools/blender-models.cjs creatures roach
node "$SRC/packed.cjs" "$BASE/frontend/public/models/roach/roach.glb" public/models/roach/roach.glb
python3 -I "$SRC/survey.py" "$D"
python3 -I "$SRC/review.py" --references
```

`packed.cjs` は配信 GLB の三角形・容量、三材質、画像 9 枚、骨、複眼、193 位相の各足の最低点を検査する。
左右の閉じた前翅については両翼が重なる範囲を 0.05 mm 刻みの格子で調べ、上側の下面と下側の上面の間隔を測る。
開閉途中の全接触を判定する検査は行っていない。
眼の光源重心は 15 mm、脚の最低位置の差は 2 mm を今回の目安とした。どちらもゲーム内の寸法。
金属色用の青チャンネルは生成時 255 だが、配信 WebP の復号後は圧縮のため一定にはならない。
今回の配信 3 枚では平均 253.92〜254.29、最小 222〜236。旧版の平均は 253.93〜254.14、最小 222〜241。

別途、各版で `bun run build` の後、`API_PROXY=http://127.0.0.1:9 bun run preview --host 127.0.0.1`
でオフラインプレビューを起動し、起動した版ごとに `node "$SRC/game.cjs" "$R/before"` または
`node "$SRC/game.cjs" "$R/after"`。新しい版では `node tools/roach-wings.cjs "$R/check"` と
`OUT="$R/check" node tools/paint-drawn.cjs roach` も両描画方式で実行する。
最後に models で `python3 -I "$SRC/review.py" --pair` を実行すると両版のカメラ位置を比較し、
モデルとゲームの画面だけの[確認シート](../../../../../docs/visuals/roach/01-legs-shell.jpg)を作る。
