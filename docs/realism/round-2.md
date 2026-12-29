# 画質第2回の検討記録

対象は2026年12月26〜27日の新宿、5コース、乗り物。判定の基準は[画質計画](../REALISM_PLAN.md)。ここには第1回の絵を見た時の指摘、原因が分かって変更した箇所、同じ条件で確かめ直す方法を残す。日々の作業は [PROGRESS](../PROGRESS.md)、いま担当している範囲と次の一手は main の HANDOVER §0 を参照。

## 第1回終了時の見立て

前回の機器審査で比較したのは第1回統合時の `e4340871` と、v3.8.0 から変更が入った `6377e0e3`。v3.8.0 の版を付けた時点に戻るには `10b71425` を使う。数字は、2秒間見た人が実写と思う割合を、実写と並べた担当者が100人あたりで**推定**したもの。実際に100人を集めた調査は行っていない。第2回の採点は別に行う。参照写真の所在と扱いは[資料台帳](reference-photos.md)に残し、写真の画素は収録しない。

| 視点 | 当時の推定 | 最初に気付いた違い |
| --- | ---: | --- |
| 歩道の近景 | 13 | 6 m以内の顔と髪が同じに見える。肌が服より沈み、服が膨らみ、人が一列で前屈みに歩く。斜めから見た店内は横に流れ、マットが浮く |
| 昼の街 | 20 | 黄緑の樹冠、青すぎる陰、茶色の公園。店は明るいのに通りに人が少ない。駅前と日陰の幹線道路で目立つ |
| コース | 28 | 朝は45〜55の見立て。夜と雨の照明のない区間は10〜15。路面の赤い斑点と、運転席から見たボンネット上の長い光が強すぎる |
| 夜の街 | 35 | 雨の繁華街は約50、乾いた通りと路地は約30、駅前は約15。街灯の発光面は上を向き、暗い窓も樹冠も平板に見える |
| 走行中 | 50 | 時速20〜100 kmで看板や路面は安定。店内像と車の反射は多重に見え、交通車の縁に点が並び、遠い横断歩道が揺れる |
| 乗り物 | 50 | 自車の後ろ姿とバイクは比較的良い。隣の車の反射、窓の区切り、バス乗客、接地の陰、F-15とNSRの一人称視点が弱い |

## 第2回に何を直したか

表のコミットは統合先で各変更が入った地点。後続の修正もある。各行の右欄は次に同じ箇所を扱う時の確認点。

| 分野 | 主な変更 | 確認点 |
| --- | --- | --- |
| 地面 `be18a2be` | 幹線のひび割れ、横断歩道、芝と濡れた舗装を再調整。区画を描くワーカーで路面の近傍と車線色を計算する回数を削減 | [横断歩道5地点](views/ground-zebra.json)を走行中にも見る。駅東口の地面に角のはっきりした暗部が残るとの指摘あり |
| 壁 `5c8fccbc` | 窓の布が外光を受けるようにし、戸建てと大通りの看板を調整。同じ企業の看板が近くに続く割合を低減 | 連続した壁や看板の点検は建物の外から行う。建物内からの視点だと外壁の裏面が描かれず、部品が浮いて見える |
| 店内 `88161258` | WebGPUの最高画質では27 m以内の最大24室に奥行きと照明を持たせた。窓を通して見た像の移動量を記録。奥の室と他の画質では室内画像を使う | 斜めと正面、近景から遠景への境、日中の消灯。店の照明は `rooms/fronts.ts` で決まり、`shops.ts` で二度暗くしない |
| 画面処理 `bdddcda3` | 反射とガラス越しの像に動きの情報を与え、日陰の青み、雨雲、光沢のちらつきを調整 | 反射用の分岐の前で `noImage()`。法線を読む前に `plainMark`。静止画と時速40 km以上の両方で窓と車の塗装を確認 |
| 街路 `722d2e39` | 店名の重複、店頭の物、駅前の信号・乗り場、路地の店先を変更。立体の小物をまとめて描く | 店の場所が変われば `tools/city/shop-names.ts`。駐車の規則が変われば `tools/city/car-parks.ts`。駅前の手配置は `stations.ts` と `citySquares.test.ts` |
| 自車 `79760a4a` | 走行時の運転手、車ごとのナンバー、塗装・ガラス・タイヤを変更。バイクのミラー、戦闘機と各車の視点も修正 | ガレージと走行時で `driver` の有無を確認。ボンネットに映る街灯、昼の接地影、座席から見た機首を確認 |
| 建物の部品 `6b098901` | 室外機や配管、路地に面した壁、電線を調整。街を出る時にバッファを解放 | `ReliefView` のストレージ用バッファ5本が残る問題と、照明の表を読むだけの静止物まで毎フレーム更新する問題を `e94daade` で修正。街の出入りを繰り返す |
| 光 `17fb7470` | 街灯の発光面を道路へ向け、街の照明に応じてテールランプなどの寄与を調整。峠の下の街と雨の空気を同じ距離で扱う | `lampShare.ts`、`farTown.ts`、`atmosphere.ts` を一緒に見る。照明のない雨の路面、甲州街道の橋下、トンネル出口の露出が課題 |
| 歩行者 `b49026eb`・`2b12abc7` | 頭部18種、服装4096通り、髪・襟・重なり・姿勢と地下への階段。目元を優先して2枚の画像を各2048×2032へ縮小。店内用の服装選びも更新 | [新旧の絵](../visuals/city/people-atlas.jpg)。高画質の長髪、望遠で26 m先の頭と襟、近距離の手・目線と傘同士の重なりは引き続き見る |
| 自然 `abb2519a` | 峠の起終点の道路を延長。植生、路面、エドワーズの稜線を調整。陰になった空気にも雨の街明かりを加える | 朧峠の2,660 m地点で朝と雨、左右の斜面、谷と海の境。新宿中央公園の夜の樹冠、遠い街路樹の繰り返しも見る |
| 街と高速の車 `c2366879` | 14車種の近中遠、車体・窓・荷台、後輪が線を追う挙動。鏡面の反射先を最後の2点から絞り込む | バスの客、窓・屋根の境目、荷台の左右の文字、交差点で後輪が横滑りしないこと。雨と晴れで後方の赤い光を比較 |

## 負荷を測る時の基準

- 第1回の比較では、1080pで街とコース16条件のGPU時間が最高画質で平均6.88→11.02 ms、高画質で4.32→4.83 ms。高画質は約12%増で目標の5%を超えた。中画質は3.63→4.40 msだが、先頭の2地点でビデオメモリーの影響が大きかった。低画質の街は地点ごとに3〜10%増だった。
- 同じ時期の街に入った後のビデオメモリーは、低・中・高・最高の順で802→922、1259→1361、1774→2002、2189→3367 MB。歌舞伎町周辺25区画では、ワーカーが作る1区画のデータが3.2→6.3 MBになった。これは第2回の負荷と区別する。
- 第2回途中の光の検査では雨の街で22.6 msが記録された。RX 5700 XTの目安は最高画質で約20 ms、高以下は増加5%まで、ページ側の処理は増加1 msまで。RX 9070 XTの実測値はない。
- 同じビルド同士も比較する。GPUの周波数、他の仕事、2画面分のビデオメモリーで結果が動く。ページ側の差を採否に使う時はビルドや焼き込みが走っていない条件にそろえる。

## 同じ場所を再現する

[開発サービス](../wiki/devcontainer.md) の起動後、エディタから下の `gpu` シェルに入る。Vite とブラウザを同じコンテナで動かし、実際の API に送信しない。比較時は同じ時刻、画質、カメラ、車両で撮る。

[甲州街道の追走写真](../visuals/city/koshu-views.jpg)（`koshu`）は橋上を通る。追走・目の高さとも、カメラと注視点の高さは文字列で海抜を指定した。追走用の車の4番目の値は路面の海抜（m、ここでは44.33）。指定を省くと橋下の地面（36.45 m）に車が置かれ、線路脇の壁を見上げる。旧記録のこの視点は橋上の明るさの比較には使わない。

```bash
tools/gate/run.sh cpu docker compose exec -T web bun run build
tools/gate/run.sh gpu docker compose run --rm --build gpu bash

# gpu 内。以降はシェルを閉じるまで同じコンテナで実行
(cd e2e && bun install --frozen-lockfile --ignore-scripts)
cd frontend
export API_PROXY=http://127.0.0.1:9 URL=http://127.0.0.1:4340/
export OUT=/webgame-by-claude/.devcontainer/data/browser/round-2
mkdir -p "$OUT"
bun run preview --host 127.0.0.1 --port 4340 --strictPort &
# preview の起動を確認してから実行
export VIEWS=@../docs/realism/views/town-chase.json
TOD=night,rain,dawn node tools/city-look.cjs "$OUT/town-views"
WEBGPU=1 node tools/gpu-errors.cjs
QUERY='?webgl=1' node tools/gpu-errors.cjs
PLACES=garage,oboro-downhill,shinjuku TOD=night,rain,dawn node tools/shader-branches.cjs
node tools/refresh-check.cjs
QUALITY=high node tools/refresh-check.cjs
QUERY='?webgl=1' QUALITY=high node tools/refresh-check.cjs
```

`gpu-errors.cjs` はガレージからコースへの往復を調べる。街は別に `city-look.cjs` で撮り、コースはレース中の画像を目で見る。走行中の揺れ、再入場時のリソース解放、最高画質で使えるテクスチャ数にも注意する。夜の明るさ0.5、夜のコントラスト1.15、晴れた夜の霞0.002、太陽と月の倍率2.5、塗装に映る街灯の強さ2・上限2はオーナー指定。

## 人物から店内を作り直す

歩行者と店舗用人物の形・服装・画像の座標は一組で扱う。作業ディレクトリには絶対パスを使う。新しいディレクトリから始める場合は全室を計算する。既存の計算結果がある時に限り、変更した室だけを `--only` で指定できる。服装だけが変わった時も `tools/blender/city/rooms_people.py` の `WHERE` にある部屋は近景用・遠景用の双方を作る。

```bash
tools/gate/run.sh cpu docker compose run --rm --build models bash
# models 内
set -e
cd /webgame-by-claude
d=$(mktemp -d "$PWD/.devcontainer/data/browser/rooms-XXXXXXXX")
mkdir -p "$d/people" "$d/tex" "$d/packed"
(cd frontend && bun tools/city/room-people.ts "$d/people")
python3 tools/blender/city/room_people.py "$d/people" "$d/tex"
/opt/blender/blender -b -t 3 --python-exit-code 1 -P tools/blender/city/shop_models.py -- --out "$d" --samples 128
python3 tools/blender/city/shop_pack.py "$d" "$d/packed"
/opt/blender/blender -b -t 3 --python-exit-code 1 -P tools/blender/city/interiors.py -- --out "$d" --samples 28
```

完成した `packed/` を `frontend/public/city/shops/` と、遠景の `rooms*.webp` と `rooms.json` を `rooms_pack.py` の `PLACE` にある対応ファイルと比較する。`rooms_pack.py` は事務所8室と住宅16室の全てに十分な大きさの素材がある時だけ上階用を作る。古い作業ディレクトリに残った `rooms-upper.webp` の日付に注意する。地上店の素材だけを更新したときは `rooms_pack.py "$d" --install` の判定に従う。上階を更新しないときは以前の上階画像をそのまま使う。

近景の壁・床・服は `surfaces.webp`、`surfaces-2.webp`、`people.webp` をこの順に積む。合計33層。ゲームに入れるときは3枚と `rooms.bin.gz` の組み合わせを崩さない。`src/game/city/rooms/` と `src/game/city/people/` のテストで画素数と各縮小段の層順も確かめる。[全48室](../visuals/city/rooms.jpg)・[窓越しの角度](../visuals/city/rooms-oblique.jpg)に続いて、[同じ店をゲーム内](../visuals/city/shop-people.jpg)で確かめる。正面・斜めと上階を、画質「高」と「最高」の両方で見る。最高でも圧縮形式が使えない機器では店を近くから見ても遠景画像を使う。

## 第2回の実機比較を繰り返す

前述の `gpu` シェルで候補の preview を起動する。旧ビルドも同じコンテナから見えるディレクトリに用意し、例えば `bun run preview --outDir ../.devcontainer/data/browser/before --host 127.0.0.1 --port 4342 --strictPort &` で別ポートに置く。`frontend/` で以下を実行する。ページは両方開いたまま交互に描き、通行人・車を共通の時刻から動かす。写真のために時計を固定すると、登場する途中の人が見えなくなることがある。都市の視点は `town-chase.json` の設定を使う。

```sh
URL='v38@http://127.0.0.1:4342/,candidate@http://127.0.0.1:4340/' \
VIEWS=@../docs/realism/views/town-chase.json ONLY=kabuki,shinjukudori,tocho,kagura \
COURSES='[["oboro-downhill",[300,1500]],["tenrou-skyline",[600]],["autobahn",[900]]]' \
TOD=night,dawn QUALITY=high RUNNING=1 ROUNDS=8 FRAMES=14 \
REPORT="$OUT/compare.json" SNAPS="$OUT/comparison" \
node tools/perf-pair.cjs
```

GPUはパスごとに下位10%点と描画頻度を掛けて合計。スクリプトは各地点の全標本の中央値。両方とも地点ごとの値を平均する。JSONの `walkers` は周辺で把握している人数なので、画面内の人数と混同しない。朝は駅から離れた場所で夜の4%→55%、駅付近で30%→100%に人出の設定が変わっている。

12月27日、RX 5700 XT、WebGPU、1920×1080。最初に v3.8.0 `10b71425`、次に候補 `f22bd98f` をロードしたときの初回結果。

| 場所 | v3.8.0 GPU (ms) | 候補 GPU (ms) | v3.8.0 スクリプト (ms) | 候補 スクリプト (ms) |
| --- | ---: | ---: | ---: | ---: |
| 新宿8条件 | 5.30 | 6.59 | 6.79 | 8.48 |
| コース8条件 | 3.46 | 4.11 | 5.94 | 7.51 |
| 全16条件 | 4.38 | 5.35 | 6.36 | 7.99 |

GPU +22.3%、スクリプト +1.63 msで、予算を超えている。32枚で車両位置や街の変化を確認した。採否には新旧の順を変えた結果も用いる。

## 画質「高」の負荷を予算に戻す（12月30日）

v3.9.0 は v3.8.0 より GPU +22 %、スクリプト +1.2 ms 重かった。見た目を変えずに下げた結果（RX 5700 XT、WebGPU、1920×1080、夜と朝、街 3 か所とコース 3 か所の 12 条件、2 つのビルドの並びを入れ替えて 2 回の平均）。

| 場所 | v3.8.0 GPU (ms) | 今 GPU (ms) | v3.8.0 スクリプト (ms) | 今 スクリプト (ms) |
| --- | ---: | ---: | ---: | ---: |
| 街 6 条件 | 5.20 | 5.30 | 6.53 | 7.09 |
| コース 6 条件 | 3.37 | 3.54 | 5.37 | 6.11 |
| 全 12 条件 | 4.28 | 4.42 | 5.95 | 6.60 |

GPU +3.2 %（予算 +5 %）、スクリプト +0.65 ms（予算 +1 ms）。最高画質も v3.9.0 より軽い（街 12 か所とコース 2 か所の夜と朝で GPU 13.26 → 12.31 ms、スクリプト −1.0 ms）。場所ごとに見ると朝の新宿通り（+0.4 ms）と朧の 300 m（+0.3 ms）がまだ重い。残りは影のパス（+0.07〜0.08 ms）、合成（+0.06〜0.07 ms）、露出の測光（+0.05 ms）。

### 何が重かったか

1. **光の計算を全部の画素でしていた。** 太陽・月、ヘッドライト 3 灯、自動販売機の光は、点いていなくても、円錐の外でも、裏を向いた面でも、材質の計算を一通りしていた。いまは届く画素でだけ計算する（`render/coatGlint.ts` の `whereLit`）。
2. **待っている値がレジスターを塞いでいた。** 画素の計算はほとんどの時間テクスチャを待っている。その間に別の画素を進められる数（ウェーブ）は、1 画素が使うベクトルレジスターの数で決まる。このカードでは 72 本まで 14、84 本まで 12、100 本まで 10、128 本まで 8、168 本まで 6。早く計算して遅く使う値は、間ずっとレジスターを塞ぐ。ループや分岐をまたぐ値がいちばん高くつく。
3. **共通の表を何度も送っていた。** 全シェーダーが読む 16 kB の表（`renderTable`）を、three.js はシェーダーごとに別のバッファーへ丸ごと送る。1 フレームに 34〜44 回、540〜740 kB。いまは表 1 つにバッファー 1 本、変わった行だけ（37 kB、`render/tableBuffer.ts`）。

| 材質 | v3.9.0（割り当て・ウェーブ） | 今 |
| --- | ---: | ---: |
| 路面 | 128・8 | 84・12 |
| 山の地面（近く／遠く） | 100・10／100・10 | 84・12／64・16 |
| 木の葉 | 100〜128・8〜10 | 72〜84・12〜14 |
| コンクリートの壁 | 100・10 | 72・14 |
| 車の塗装 | 128・8 | 100・10 |
| 街の地面（近く／遠く） | 128・8／100・10 | 100・10／72・14 |
| 街の壁（近く／遠く） | 168・6／128・8 | 128・8／100・10 |
| 人 | 168・6 | 100・10 |
| 街の車（近く／遠く） | 128・8／128・8 | 100・10／100・10 |

数は `tools/shader-registers.cjs` で 2 つのビルドを並べて読んだもの（夜、画質「高」。カードが割り当てる段で、実際に使う本数はその少し下。路面は 84 本ちょうど、街の地面は 100 本ちょうど、街の近い壁は 121 本）。

### シェーダーを書く時の決まり

- **使う直前に計算する。** TSL の順番がほぼそのままカードの順番になる。上でまとめて計算しておくと、下で使うまで全部が待つ。
- **ループと分岐の前後をまたぐ値を数える。** 街灯のループ（街では 12 灯まで）は最後の灯に置いた。街灯の中でも、車の影のループをまたぐのは灯への道・色・強さだけにした。1 本を残すために 3 本を待たせる書き方（色を先に掛ける、など）をしない。
- **同じ式を離れた 2 か所に書かない。** コンパイラーが 1 回にまとめ、間ずっと取っておく。行列と掛けた途中の積もまとめられる。離れて使うなら、別の座標や別の形の式にする。
- **0 と分かっている数はシェーダーに書く。** uniform の 0 はコンパイラーには分からず、掛け算も色も残る。金属度 0 の材質は自動で定数になる（`threeFixes.withoutMetal`）。色の無い艶は `specularColorNode = WHITE_GLOSS`（`render/dielectric.ts`）。
- **分岐の中で初めて使う値に注意。** three.js は初めて使われた場所で値を作る。分岐の中だと、通らなかった画素では 0 のまま。光が読む値は `madeBefore` が先に作る。自前の光の計算（`LightingModel`）がほかに読む値は `reads` に並べる。`tools/shader-branches.cjs` で見つかる。

### 調べ方

```sh
# どの材質が何本使うか（2 つのビルドを並べられる）。OUT を付けると WGSL とコンパイラーの出力も残る
PLACE=shinjuku ONLY='city-walls,city-ground' OUT="$OUT/isa" node tools/shader-registers.cjs
# いちばん混む場所と、そこで待っている値（models か、Python のある場所で）
python3 -I tools/shader-live.py "$OUT/isa/city-ground-3.txt"
python3 -I tools/shader-live.py "$OUT/isa/city-ground-3.txt" peak
# 材質ごとの負荷（それを抜いた時との差）、スクリプトの関数ごとの差
GROUPS='walls=city-walls;ground=city-ground;people=town-people' URL=… VIEWS=… node tools/perf-pair.cjs
PROFILE=60 URL=… VIEWS=… node tools/perf-pair.cjs      # `bun --bun vite build --minify false` のビルドで
# 見た目が変わっていないこと。何も変えていなければ差は 0.00（排気の煙だけは乱数）
OUT="$OUT/still" node tools/still-pair.cjs && python3 -I tools/picture-diff.py "$OUT/still"
SNAPS="$OUT/town" STILL=1 URL=… VIEWS=… ROUNDS=2 FRAMES=6 node tools/perf-pair.cjs && python3 -I tools/picture-diff.py "$OUT/town"
```
