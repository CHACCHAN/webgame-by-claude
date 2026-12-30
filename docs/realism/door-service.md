# 西新宿八丁目　路地の保守扉

[入口の段に靴を合わせたとき](door-walks.md)に、同じ場所を WebGL 2 で見ると
戸口が消え、人の足が生け垣に隠れていた。
WebGPU の最高画質で使う部品に鋼板の扉があり、ここでは段と植栽を除く範囲もその部品に従っていた。

## 鋼製扉と段

`-3_0` の区画 8、建物番号 12 の第 1 面。壁の北端から 2.279〜4.039 m を使う。
この場所の壁と高さを照合した上で、部品を読まない近景でも鋼板と二段のコンクリートを組む。
[自作の部品](../../tools/blender/city/relief.py)の `shaft` から板の高さ・幅と
左右の隙間、ガラリの位置を取り、[通常の面と近距離の細部](../../frontend/src/game/city/doorThresholds.ts)に分けた。
塗色は部品が使う `#a9aaa2`、扉の中心は 2.759 m と 3.559 m。
戸当たりや鋼板は既存の建物の面と同じ描画にまとめ、足元はどの画質でも同じ
[二段](../../frontend/src/game/city/doorSteps.ts)と[植栽を除く範囲](../../frontend/src/game/city/doorBeds.ts)を使う。

[建物の位置と地形](door-thresholds.md)に合わせたゲーム内の意匠。
実在の建物の扉の色や寸法を実測したものではない。
扉は開閉せず、歩行者の片脚や体の一部を隠す。立体の配管、汚れ、夜の灯具は軽量版に加えていない。

## 比較範囲

[検査ツール](../../frontend/tools/city/door-service.ts)で、新旧とも `-3_0` の 16 区画を
各 5 条件で組んだ。条件は近景用の道路・小物・部品の有無。照明検査用の影は切った。
以下は区画 8 の 1 区画当たりの差。近距離の数値には草が含まれる。

| 条件 | 道路・小物・部品 | 低木の差 | 建物などの三角形の差 | 近距離の三角形の差 |
|---|---|---:|---:|---:|
| 低 | 無・無・無 | 0 | +92 | +92 |
| 中 | 無・有・無 | 0 | +92 | +92 |
| 高 | 有・有・無 | −3 | +92 | −520 |
| WebGL 2 最高 | 有・有・無 | −3 | +92 | −520 |
| WebGPU 最高 | 有・有・有 | 0 | 0 | 0 |

高と WebGL 2 最高では前庭の舗装の土の印も変わった。
地面と床の高さ、走行用の壁と柱、灯具、移動する小物、開口周辺の 3 株以外の木と低木は全区画で一致した。
残り 15 区画と WebGPU 最高では比較対象の値がすべて一致した。

[段と扉の試験](../../frontend/src/game/__tests__/cityDoorThresholds.test.ts)では、
四つの描画条件で実際に組んだ踏み面を 13 箇所ずつ調べ、
扉下端、ガラリ 4 箇所の各 7 本、名札、植栽の根が入らない範囲を確認した。
朝夜それぞれ 300 秒間の歩行を 10 Hz で補間したところ、保守扉前で高さが上がったのは朝 2 人 7 コマ、夜 5 人 22 コマ。
`enter` と `oblique` の時刻では、どちらも 35.671 m から 35.78 m に上がった。
壁と平行にすれ違う人はこの時間帯の保守扉前では観測できなかったため、描画試験で確かめた。
坂の店舗の歩道を通過した延べ 863 コマは高さが変わらなかった。この補間に車と小物の回避は含めない。

## 実機での確認

[保守扉を朝と夜に見た比較](../visuals/city/door-service.jpg)の左は変更前、右は変更後。
WebGL 2 最高、1280 × 720。[6 視点](views/door-service.json)を朝と夜に撮った。
上段に足を置く人、斜めから見た靴、段に上がる前の人を追い、2 人延べ 6 回の歩行位置と速度が一致した。
ここで照合した位置は段の補正を加える前の歩行データ。補正後の接地は写真と上記の補間で確認した。
以前は足元を隠していた 3 株がなくなり、扉の引手とガラリが見える。
壁際の土と草は扉の脇に残る。

比較画面は幅 1366 と 390 で 12 組を検査した。
全組で時刻、カメラ、歩行者数、交通車両数、近景・遠景の区画数が一致。
街と描画の検証エラーは 0。GL ドライバーの性能警告 `outsideRenderPass queueSerial` が新旧とも 4 件あった。
2 秒刻みで見た VRAM 使用量の最大は旧 2679 MiB、新 2683 MiB。
画面内の三角形数は旧 4161 万、新 4120 万の延べ数で、1 枚ごとに約 −57 万〜 +38 万のばらつきがあった。
ここから速度差や扉の費用を推定せず、形状の増減には上の区画別の数を使った。

WebGPU は [画質間で共通の時刻と 4 視点](views/door-service-levels.json)を別に用意した。
[歩行者の表示割合](../../frontend/src/game/city/people/People.ts)は低 20%、中 50%、高 80%、最高 100%。
WebGL 2 で追った 1081024464 は最高にしか現れず、低と中の最初の撮影がそこで止まった。
そこで、低でも表示される人のうち、二段目に足を置く時刻を朝の 2,400 秒間から探した。
1081024488 が 1798100284.4 秒、1081024489 が 1798100285.1 秒。
両者とも 35.671 m から 35.78 m に上がる。

低と中は朝の各 4 組で、時刻、カメラ、車両数、歩行者数と近景・遠景の区画数が一致した。
`enter` は前の人の靴が上段に着くところを確認。
`oblique` は後の人を追うが、手前を通る人に隠れることがあるため、記録した位置と速度の比較にだけ使った。
時刻を合わせても手足の振りは一致しない。

| WebGPU 朝 4 視点 | 内部解像度 | 描画命令の合計 | 三角形の合計 | VRAM 最大 MiB |
|---|---:|---:|---:|---:|
| 低 | 960 × 540 | 383 → 383 | 5,119,670 → 5,120,406 | 880 → 880 |
| 中 | 1280 × 720 | 649 → 649 | 7,197,954 → 7,199,426 | 1270 → 1270 |

## 検査の再現

比較元は `298eecb7`。同じ検査ツールを両方の `frontend` に置き、先に
旧版で最初の行、新版で残りを実行する。`R` は検査用ディレクトリ。
実行環境と共用ゲートは [AGENTS.md](../../AGENTS.md) に従う。

```sh
bun --smol tools/city/door-service.ts > "$R/door-service-old.json"
bun --smol tools/city/door-service.ts "$R/door-service-old.json"
bun run test --maxWorkers=1 cityNarukoDoors cityDoorThresholds cityDoorBeds cityNarukoRoads cityPlantFootprints cityTsunohazuPassage cityOmeRoutes src/game/city/people
bun run typecheck
bun --smol tools/city/door-walks.ts --watch --actors=1081024464,1081024472
bun --smol tools/city/door-walks.ts --watch --seconds=600 --actors=1081024488,1081024489
```

### 撮影の再現

比較する各ビルドを確認専用のプレビューで開く。`URL` はそのアドレス、`R` は両方に共通の出力ディレクトリを指定する。
`SIDE=before` と `SIDE=after` の両方を撮影してから最後の行で比較する。
旧版でも視点と検査スクリプトはこの版のものを使う。

```sh
export CLOCK=1798099792 QUALITY=ultra VIEWS=@../docs/realism/views/door-service.json
export W=1280 H=720 TOD=dawn,night QUERY='?webgl=1'
node tools/city-look.cjs "$R/$SIDE" | tee "$R/$SIDE.log"
node tools/city/entrance-review.cjs "$R" --sheets --set=../docs/realism/views/door-service.review.json
```

WebGPU は 4 視点を朝に撮影する。上で設定した基本の時刻と画面の大きさを引き継ぐ。

```sh
unset QUERY
export TOD=dawn VIEWS=@../docs/realism/views/door-service-levels.json
for q in low medium high ultra; do
  QUALITY="$q" node tools/city-look.cjs "$R/$q-$SIDE" | tee "$R/$q-$SIDE.log"
done
```
