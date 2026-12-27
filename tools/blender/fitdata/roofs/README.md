# E235 と京急新1000形の屋根

比較元は `astra/trains` の `97ce8d58`。写真の出典と使い分けは `ref/list.json`。写真は手元で見るだけにする。

- E235 は写真 43260227044 の y=642〜650 px 付近で屋根の主な筋の間隔が約 8〜9 px、少し奥の冷房の幅が約 143 px。
  幅を約 2.2 m として遠近を見込み、ピッチを 12 cm と推定した。19 本、高さ 8 mm、幅 64 mm、点検足場と機器の位置は推定。
  縁の折り返しは 6 mm。網は下を 32 mm 落としてある。端板のプレス線には E231 の別写真も参考にした。
  車間は各車の曲面の端が連結面に来る。ゲームで車両間の角度が大きいと開く可能性がある。
- 京急は 1009 と 1001F の写真で確認したアーチ状の端板、横 3 本のプレス線、小さな側面の留め具を造形。
  屋根の縦リブは確認できず、平滑な板を維持した。ファン 2 基の配置は既存の推定を継承、開口径 644 mm と深さ 125 mm は推定。
  端板の形が分かる斜め前からの写真を使った。上からの同角度の実写は未入手。
- 比較は角度を固定した前後と、部品を読める参考写真の組。写真との差を cm 単位で解いたものではない。
  `check.cjs` は先頭車の中央 ±3.05 m の最高点とパンタグラフ車の最高点を配信用ファイルから測る。
  先頭車の無線アンテナは冷房より高い場合がある。京急は材質 35 の先頭車だけ、類似仕上げ 5 種を共用。中間車を含む全名称は維持。

## 再現

ここで実行。先に `frontend` で `/webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs trains e235 keikyu1000` を実行すると再生成できる。
シートには一覧の写真をファイル名どおり出力先の ref に置く。写真の画素を含むシートはコミットしない。

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 BLENDER=/opt/blender/blender
gate=/webgame-by-claude/tools/gate/run.sh
out=/tmp/astra-roofs
mkdir -p "$out"/{ref,before,after}
for id in e235 e235-sobu e235-chuosobu keikyu1000
do
  f="frontend/public/models/trains/$id.glb"
  git show "97ce8d58:$f" > "$out/before/$id.glb"
  cp "../../../../$f" "$out/after/"
done
node check.cjs "$out/before" "$out/after"
for state in before after
do
  folder="$out/$state"
  for id in e235 keikyu1000
  do
    node ../e5/decode.cjs "$folder/$id.glb" "$folder/$id-full.glb"
    "$gate" cpu "$BLENDER" -t 4 -b --factory-startup --python-exit-code 1 -P review.py -- "$folder" "$id"
  done
done
python3 sheet.py "$out"
```

## ゲームでの確認

同じディレクトリで上の `gate` と `out` を使う。既定は配信版の山手線と京急、Ultra。
出力先の後に系列の ID を空白区切りで指定できる（例 `tobu30000 tobu50000`）。
`SWIFTSHADER=1 QUALITY=medium` なら実GPUのない環境で Chromium の WebGL 2 を使う。
撮影時は描画バッファが1920×1080であること、指定した配信用 GLB の応答と、走行距離・急曲線での車体の角度を確認する。
ソフト描画での検証例は[東武の記録](../tobu/README.md)を参照。以下の `road_sheet.py` は既定の2系列専用。

```bash
"$gate" gpu node game.cjs "$out/road"
"$gate" cpu python3 road_sheet.py "$out/road"
```

- `road.jpg` 上段は霧降湖の朝の標準追走。次は台車から後ろ15 m、上7.5 m、36 mm幅に37 mmのレンズを付けた視点。
  2270 m地点から初速18 m/sで走らせ、1/60秒の更新4回ごとに10枚。標準追走から最後までに各車約12 m進む。
  同じ領域の隣り合う画像の輝度差は8ビットで中央値がともに2、95百分位がE235のリブで16、京急のファンで12。
  反射や日照の変化も含む。WebGPU Ultra 1920×1080 でこの区間に目立つモアレは見えなかった。他の画質、光や速度は未確認。
- 最下段は同コースの急曲線に再配置し、車間に俯瞰カメラを置いた画像。直前から連続して走り込んだ場面ではない。
  E235は約621 mで車体の向きの差が47.5°、京急は約619 mで42.8°。外側は開き、内側は車体の角が重なる。
  各車の固定形状では隣の車の傾きに合わせられない。ゲーム側の配置や変形の処理には手を入れていない。
