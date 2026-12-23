# クルマの再モデリング（2026-12-24 開始）

オーナーの依頼（12-24）「再モデリング、AAA級品質」のクルマの部分。新しいモデルは、オーナーがシートを見てよしと言うまで、
今のモデルの隣に置く。ゲームはふだん今のモデルを読む。

## 見方

- 新しいモデル: `frontend/public/models/cars/<id>.next.glb`。URL に `?nextcars=1` を付けると、そのクルマだけ新しいほうになる
  （`render/carAssets.ts` の `NEXT_CARS` にあるもの）。
- 比較シート: `docs/visuals/cars/remodel-<id>.jpg`。左が今のモデル、右が新しいモデル。ゲームの画面（1080p・最高品質）から等倍で切り出したもの。
  作り直すとき: `cd frontend && URL=http://127.0.0.1:4173/ node tools/car-sheet.cjs <id> ../docs/visuals/cars/remodel-<id>.jpg`。

## 作り方

Blender のスクリプトで、外板を 1 枚の式（符号付き距離）から作り、実車の合わせ目の線で切り分ける。

| ファイル（`tools/blender/cars/`） | 役目 |
|---|---|
| `surfkit.py` | 線（`Curve`・`through`・`rounded`）、断面の列（`Rows`）、面（`Body`: 符号付き距離・法線・レイ）、面を平らに開く座標（`Around`・`Globe`・`Squeezed` …） |
| `panelkit.py` | 面をパネルに切る（`panel`: 合わせ目の幅・丸めた縁・折り返し）、部品の集まり（`Soup`）、Blender への書き出し（`emit`）、合わせ目の絵、空の見え方の焼き込み |
| `fitkit.py` | 灯火・網・シール・メッキの縁・文字など、細かい部品の作り方 |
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
- 新しいモデルの排気口は `render/tailpipes.ts` の `nextMouths`、車輪が上がれる高さは `render/rideClearance.ts` の `NEXT_ARCH` に、測って入れる。
- 参考写真は見て測るためだけに使い、写真も、写真の画素を含むものもコミットしない。出典は `docs/ASSETS.md`。

## オーナーがよしと言ったあと

1. `<id>.next.glb` を `<id>.glb` にし、`blender-models.cjs` の `cars` の側でそのスクリプトを使う。`NEXT_CARS` から外す。
2. `tailpipes.ts` と `rideClearance.ts` の数字を本体の表へ移す。`ASSETS.md` の行を書き換える。
3. アウトバーンの対向車（`tools/traffic-models.ts`）とサムネイル（`tools/thumbs.cjs <id>`）を作り直す。
4. 古いスクリプトを消す（ほかのクルマが使っている共通部品は残す）。
