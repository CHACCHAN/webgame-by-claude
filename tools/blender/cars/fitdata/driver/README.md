# 乗用車の運転手と尾灯の確認

比較元は `real/all` の `17fb7470`。配信 GLB は朝の9台と夜の5台で見る。運転席だけの5方向は圧縮前の共通治具。
ゲーム画面ではガラスと光が重なり、特に夜の6 mでは輪郭以外の差を読み取りにくい。

## 形と寸法

- `docs/orders/people.md` の AIST 頭部・顔面寸法を設計の目安にした。頭の上下 232 mm、両目の中心間 64 mm、口幅 50 mm。
  顔の凹凸、非対称、耳、髪は推定で自作。実在の人物との一致は測らない。撮影用の座席は背もたれ20°、旧姿勢28°から31°、頭上の設計余裕57 mmから55 mm。
  指とハンドルの位置の決め方はそのまま。検査するのは両手を包む箱の端で、各指の接触判定はしていない。
- R34 は開口半径 95 / 75.5 mm を保持。内側の反射板に段、放射状の溝、中央の丸いレンズを造形。奥行き最大21 mmは推定。
- S15 の r14 で、幅1280 pxの写真の x=266、285、304 付近の境が約5 px。撮影距離の奥行き成分を9.8 m、焦点距離を3594.6 pxとすると約13.6 mm。
  既存の14 mmを維持し、上下の室を約10 mm掘った。奥行きは推定。
- インプレッサの透明室に直径48 mmの反射板を二つ設け、赤い部分の制動灯を開口の頂点からつないだ。径とふくらみは推定。
  ゲームの後退灯が読む透明室のUVは維持。スープラは運転手だけ変更して尾灯の比較用に撮った。
- 写真から解いた視点は R34 と S15。S15 の手前のガードレールは撮影時の前方クリップで除いた。ほか2台は視点も推定。
  上の2段は右側、下は左側のレンズ。日照や点灯状態は実写と異なる。ゲーム内の発光、材質の差し替え、街用モデルは別担当。

## 同じ画像を作る

ツリーのルートから実行。参照画像は手元の `$out/ref` だけに置く。人物はこのディレクトリの `ref/list.json` の3枚、車は
`tools/blender/cars/fitdata/<id>/ref/list.json` の R34 r11、S15 r14、raijin r05、supra r10 を順に
`r34-r2.jpg`、`s15-b.jpg`、`imp-r.jpg`、`sup-r.jpg` とする。一覧の切り出し範囲は元写真を幅1280 pxに換算した値。
写真と完成シートはコミットしない。

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 BLENDER=/opt/blender/blender
gate=/webgame-by-claude/tools/gate/run.sh
car=tools/blender/cars
out=/tmp/astra-cars
mkdir -p "$out"/{before,after,ref,fixture}
# GLB を焼き直す場合は frontend で "$gate" cpu node tools/blender-models.cjs cars
for id in r34 s15 raijin supra shiden hayate su7 u9 cybertruck
do
  f=frontend/public/models/cars/$id.glb
  git show "17fb7470:$f" > "$out/before/$id.glb"
  cp "$f" "$out/after/"
done
"$gate" cpu node "$car/driver_check.cjs" "$out"
git archive d51ecf10 'tools/blender/cars/*.py' 'tools/blender/bikes/*.py' | tar -x -C "$out/fixture"
"$gate" cpu "$BLENDER" -b -t 4 --factory-startup --python-exit-code 1 -P "$out/fixture/$car/driver_review.py" -- "$out/before"
"$gate" cpu "$BLENDER" -b -t 4 --factory-startup --python-exit-code 1 -P "$car/driver_review.py" -- "$out/after"
for state in before after
do
  "$gate" gpu node "$car/driver_game.cjs" "$out/$state"
done
"$gate" cpu python3 "$car/driver_sheet.py" "$out"
(cd frontend && "$gate" cpu node_modules/.bin/vitest run --maxWorkers=4 src/game/render)
```

取り込み時に街用9台の `traffic-models.ts` と `traffic-wrap.ts` が必要。古いままの `trafficModels.test.ts` は元データの照合と3台の尾灯座標で失敗する。
