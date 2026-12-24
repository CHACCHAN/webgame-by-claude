# クルマの再モデリング（2026-12-24 開始）

オーナーの依頼（12-24）「再モデリング、AAA級品質」のクルマの部分。新しいモデルは、オーナーがシートを見てよしと言うまで、
今のモデルの隣に置く。ゲームはふだん今のモデルを読む。

## 見方

- 新しいモデル: `frontend/public/models/cars/<id>.next.glb`。URL に `?nextcars=1` を付けると、そのクルマだけ新しいほうになる
  （`render/carAssets.ts` の `NEXT_CARS` にあるもの）。
- 比較シート: `docs/visuals/cars/remodel-<id>.jpg`。左が今のモデル、右が新しいモデル。ゲームの画面（1080p・最高品質）から等倍で切り出したもの。
  作り直すとき: `cd frontend && URL=http://127.0.0.1:4173/ node tools/car-sheet.cjs <id> ../docs/visuals/cars/remodel-<id>.jpg`。

- 走っているときのちらつき: `cd frontend && URL=http://127.0.0.1:4173/ MODELS=present,next node tools/car-flicker.cjs <id> <出力.jpg>`。
  カメラを 0.1° ずつ回した 8 枚から、同じ所を等倍で切って並べ、クルマ全体の「1 画素だけの点」を数える。
  アップスケーリングを入れた時は `SET='{"upscale":true,"upscaleMode":"quality"}'`。できたものは `docs/visuals/cars/flicker-<id>*.jpg`。

## 作り方

Blender のスクリプトで、外板を 1 枚の式（符号付き距離）から作り、実車の合わせ目の線で切り分ける。

| ファイル（`tools/blender/cars/`） | 役目 |
|---|---|
| `surfkit.py` | 線（`Curve`・`through`・`rounded`）、断面の列（`Rows`）、面（`Body`: 符号付き距離・法線・レイ）、面を平らに開く座標（`Around`・`Globe`・`Squeezed` …） |
| `panelkit.py` | 面をパネルに切る（`panel`: 合わせ目の幅・丸めた縁・折り返し）、部品の集まり（`Soup`）、Blender への書き出し（`emit`）、合わせ目の絵、空の見え方の焼き込み |
| `fitkit.py` | 灯火・網・シール・メッキの縁・文字など、細かい部品の作り方 |
| `skinkit.py` | 写真から読んだ線を面へ下ろす（`side_line`・`top_line` …）、パネル・ガラス（`pane`）・車輪・床・室内の決まった作り方 |
| `nextkit.py` | 1 台を GLB にまとめる（`Car`・`main`）。色・灯火の絵・塗装の中の文字（`lettered`）もここで渡す |
| `<id>_surface.py` | そのクルマの面と線。数字は寸法表と写真から |
| `<id>_panels.py` / `_details.py` / `_running.py` / `_cabin.py` | 外板 / 灯火・ガラス・バンパーの中身 / 車輪・床下・排気 / 室内 |
| `<id>_next.py` | 組み立て、材質、GLB への書き出し |

ビルド: `cd frontend && BLENDER=/opt/blender/blender node tools/blender-models.cjs nextcars <id>`。
書き出したあと `simplify` が三角形を減らす。面ごとに許す誤差が決まっていて、塗装面は法線が 1.2° より多くずれる所を残す。

守ること:

- ノード・材質の名前は今のモデルと同じ（`body`、`wheel_*` / `spin_*`、`paint`・`glass`・`headlight`・`taillight` …）。
  三角形 20 万・3 MB・テクスチャ 2048 px まで。`src/game/render/nextCars.test.ts` が見る。
- 深い折れ目には、折れ目に沿った頂点の列を足す（`panel` の `creases`、正面から見えない面は `beside`）。足りないと、映り込みが波打つ。
  ビルドの `normals over 2 deg off` が大きいパネルは、列が足りない。
- 合わせ目は、すき間の底まで続く 1 本の座標で描く（`panelkit.seam_v`）。遠くでも線が途切れないため。
- **1 画素より細い形に、それだけの法線や色を持たせない**（下の節）。
- 新しいモデルの排気口は `render/tailpipes.ts` の `nextMouths`、車輪が上がれる高さは `render/rideClearance.ts` の `NEXT_ARCH` に、測って入れる。
- 面を別の面で切り落とすときは `surfkit.capped`（効き始めをなだらかにする）。`np.where` で切り替えると、そこに段が残って映り込みが折れる。
- 部品を作る前に、合わせ目の線どうしが閉じているかを先に見る。線が交わる所は `surfkit.meet` で両方を止める。
- 参考写真は見て測るためだけに使い、写真も、写真の画素を含むものもコミットしない。出典は `docs/ASSETS.md`。

## 1 画素より細い形（合わせ目・ゴム・縁）

1 画素は、1080p で 5 m 先なら約 5 mm、8 m 先なら約 9 mm。画面のぎざぎざ取りは SMAA だけなので、画素は「真ん中が当たった面」の
色になる。2 mm の面取りや 5 mm のすき間は、当たったり外れたりして、点線や白い点になり、動くとまたたく。だから:

- 縁の丸み・面取り・すき間の壁は、**隣の大きな面の法線**を持つ（`panelkit.Edge` / `raw`、`fitkit.prism` の `flat`、`turn` の `like`）。
  見える折り返し（ホイールアーチの縁など）だけが自分の法線を持つ。
- 合わせ目は、すき間の両側 2 cm の塗装に、合わせ目の絵（`panel_seams`）で「うっすら暗い線」を描く。遠くでは絵の縮小版が働くので、
  点線にならず薄くなる。塗装の上に細い線だけ描くときは `fitkit.seam_strip`。
- 取っ手・灯火・ミラーの根元などの黒い縁取り（1〜2 mm）は作らない。代わりに `fitkit.shade_ring`（塗装の上の、縁に近いほど暗い帯）。
- 塗装の縁の下から黒い部品を 1 mm 以下だけのぞかせない。隠すなら縁の丸みの奥まで、見せるなら 8 mm 以上。
- 低い板（ナンバーの枠、エンブレムの台、ゴムのビード）は、側面も上面の法線（`flat=True`、`bead` は高さ 4 mm 未満で自動）。
- ほぼ水平に見える細い帯（フロントガラスの上のモール）は、両隣と同じように空を映す材質にする（`pane` の `top`）。
- 線の太さが 4 mm より細い文字（S15 の「spec R」）は盛り上げず、塗装の絵の中に描く（`fitkit.decal` と `nextkit.lettered`）。
- 合わせ目の絵は、すき間の中をほぼ黒、両側 1 cm ほどをなだらかに暗く。すき間の壁の上端だけは塗装と同じ明るさ（`panelkit.LIT`）:
  斜めから見ると、画素の真ん中がその上端だけに当たって、黒い点の列になるため。
- 面の折れ目は半径 10 mm 以上。鋭くすると、光った線が点線になる。
- ドアミラーは `fitkit.Housing` / `add_housing`（外形と深さを渡すと、折れ目のない殻と鏡になる）。

## オーナーがよしと言ったあと

1. `<id>.next.glb` を `<id>.glb` にし、`blender-models.cjs` の `cars` の側でそのスクリプトを使う。`NEXT_CARS` から外す。
2. `tailpipes.ts` と `rideClearance.ts` の数字を本体の表へ移す。`ASSETS.md` の行を書き換える。
3. アウトバーンの対向車（`tools/traffic-models.ts`）とサムネイル（`tools/thumbs.cjs <id>`）を作り直す。
4. 古いスクリプトを消す（ほかのクルマが使っている共通部品は残す）。
