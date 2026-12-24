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
- ドアミラーは `fitkit.Housing` / `add_housing`（外形と深さを渡すと、折れ目のない殻と鏡になる）。腕へ流れ込む形のミラーは
  `fitkit.spout`（開口の縁から継ぎ目の輪までを一続きの管として張る）を `add_housing(shell=…)` に渡す。箱と腕を別の立体にして
  つなぐと、つなぎ目が必ずこぶかへこみになる（スープラで 4 回試した）。
- パネルの三角形が、合わせ目から合わせ目へじかに渡ると、その三角形全体が合わせ目の暗さになる（細い帯や、線が 2 本出会う所）。
  `panelkit.panel` がそういう三角形の真ん中に点を足す。

## 部品を写真から測る

- ホイールの窓は、**表の開口と、奥の穴**の 2 つの輪郭を、写真 2 枚の黒い穴すべてに同時に合わせて決める
  （`fitkit.wheel_face(cut=True)` ＋ `window_flanks`）。斜めから撮ったホイールを正面図に起こすと、壁の厚みがスポークの幅に
  見えて、スポークが 2〜3 倍太くなる（スープラの 1 回目がそうだった）。
- ミラーは、前・横・後ろの写真 4 枚以上の輪郭に合わせる。右と左で畳み具合が違う（スープラで 5°）ので、左右の写真を混ぜるときは、
  付け根の軸まわりの角度も一緒に解く。混ぜたまま合わせると、外側の端がとがる。輪郭だけでは面の向きが決まらないので、写真で
  空の映り込みが地面の映り込みに変わる線も条件に入れる。
- できた部品は、同じカメラで写真の横に並べて見る。数字の残差より先に、並べた画で気づくことが多い。

## 面の傾きと夜の街灯

夜の塗装を照らすのは街灯（高さ 7 m 前後、道の脇）だけで、画質「高」以下ではほかに何も当たらない（「最高」では
`render/reflectionProbe.ts` が、周りの路面の光も入れる）。横 2.5 m・上 6 m の街灯から見て裏になる面、つまり
**垂直から 22° より多く下を向いた面は、真っ黒になる**。S15 は最初、ドアの下半分が 20〜28° 下を向いていて、昼は気づかず、夜だけ
指の形の黒い塊になった（`docs/visuals/cars/night-s15.jpg`）。

- ドアと腰の下半分の傾きは 20° まで。それより傾けるのは、上から撮った写真で確かめた所だけ。前後のバンパーの角、アーチの後ろも同じ。
- **クルマに沿って走る線は、低い位置から横向きに撮った写真では奥行きが決まらない**（2 cm 内側でも、写真の上では 1〜5 mm しか動かない）。
  奥行きは、上から撮った写真と、その線の端（ドアの角、アーチの付け根）で決める。
- 夜の画（シートの下の 2 段）を、画質「高」でも見る。黒い所があれば、法線や影を疑う前に傾きを測る。

## バイクとライダー（2026-12-25）

`hayabusa`・`ninjah2`・`nsr250r` の 3 台と、3 台に共通のライダー。クルマと同じく、オーナーがシートを見てよしと言うまで今のモデルの隣に置く。

- 新しいモデル: `frontend/public/models/bikes/<id>.next.glb`。同じ `?nextcars=1` で出る（`render/BikeModel.ts` の `NEXT_BIKES`）。
- 比較シート: `docs/visuals/bikes/remodel-<id>.jpg`。作り方もちらつきの見方もクルマと同じ道具（`tools/car-sheet.cjs`・`tools/car-flicker.cjs`）。
- ビルド: `cd frontend && BLENDER=/opt/blender/blender node tools/blender-models.cjs nextbikes <id>`（1 台 5 分ほど）。
  `PARTS=<フォルダ>` を付けると部品ごとの結果を残し、`ONLY=<部品,…>` でその部品だけ作り直せる。

形の作り方は 4 つあり、部品に合わせて選ぶ（`tools/blender/bikes/`）。

| 作り方 | ファイル | 向いているもの |
|---|---|---|
| 測った点に当てた面 | `skins.py`（`busa_body.py`・`busa_panels.py`） | 丸い外板。写真で測った点を通り、間はなめらか |
| かご（角と面と折れ目） | `cage.py`（`h2_body.py`） | 平らな面と鋭い線でできた外板。角の座標を写真から読む |
| 断面の列を線で切る | `cuts.py`（`nsr_body.py`） | 断面表がもうあるカウル。合わせ目・灯火の穴・塗り分けを線で切る |
| 鋳物（符号付き距離）・回転体 | `cast.py`・`running.py`・`nets.py` | フレーム、スイングアーム、キャリパー、車輪、フォーク、チェーン |

共通の小物（ステップ、ペダル、セパレートハンドル、ナンバー、ウインカー、ラジエーター）は `bikeparts.py`、1 台にまとめるのは `bikenext.py`（`Bike`）、
部品の表と色は `<id>_next.py`。

ライダーは 1 人で、姿勢だけがバイクごとに違う。`rider_form.Pose` に腰・握り・ステップ・膝・肘の位置を渡すと、体・革のしわ・縫い目・パッド・
手袋（指が握りを巻き、1 本がレバーに掛かる）・ブーツ・ヘルメットが、その姿勢で作られる（`rider_form` 体、`rider_suit` 革のしわと図柄、`rider_net` 網と絵、
`rider_gear` ヘルメット・手袋・ブーツ、`rider_next` まとめ）。色は `rider_next.Rider` の引数。

守ること（クルマの節に加えて）:

- 三角形 18 万・3 MB まで（ライダー込み）。`src/game/render/nextBikes.test.ts` が見る。減らす規則は部品の名前ごとに
  `blender-models.cjs` の `nextbikes.simplify`。前の規則から順に当たる。新しい部品の名前（`group`）はどれかに当たるようにする。
- 部品の名前を `body`・`wheel_`・`spin_`・`steer`・`popup_`・`anchor_`・`headlight_target` で始めない（ゲームが動く軸と取り違える）。`exhaust`・`muffler`・`tailpipe` も使わない。
- ゲームが色を変える材質（`paint`、隼の `livery_silver`、NSR の `livery_red`・`accent2`・`rim`）は `Bike` の色か `live` に入れる。それ以外は 1 枚の絵 `trim` にまとまる。
  `toned` に入れた材質（NSR の車輪）は、焼き込んだ陰を頂点の色で持つ。
- 外板の裏に敷く暗い面（`liner`）は、外板を直したら必ず作り直す。古いままだと塗装の表へ黒いギザギザが出る。
- 3 mm の薄い板を `cast` の 5 mm の網で作ると穴だらけになる。薄い物は帯（`panelkit.sweep` / `loft`）か、縁つきの面（`cage.panel`）で作る。
- 排気口は `render/tailpipes.ts` の `nextMouths`。ビルドの後に測って入れ、`tailpipes.test.ts` で確かめる。
- 自分の目の高さの視点では、レース中だけ `head`（ヘルメット・首・襟）を描かない（`BikeRig.bare`）。手と計器はこの視点から見える。車体が傾くと目は首のところまで動くので、
  目の前へ来る物は `head` に付ける。
- 文字は `cage.letters`・`cage.lay` で置く。クルマの `fitkit.letters` は大文字の高さを文字の大きさの 0.733 倍と見ているが、今の Blender（5.2）が描くのは
  Noto CJK で 0.26 倍、ほかの書体で 0.48〜0.61 倍なので、そのまま使うと頼んだ高さの 1/3 ほどになる。

よしと言われたら: `<id>.next.glb` を `<id>.glb` にして `NEXT_BIKES` から外し、`nextMouths` の数字を本体の表へ移し、`node tools/thumbs.cjs <id>` で車種選択の絵を撮り直す。
`docs/ASSETS.md` の行を書き換え、古いスクリプト（`<id>.py`・`bike_*.py`・`rider.py`）を消す。

## オーナーがよしと言ったあと

1. `<id>.next.glb` を `<id>.glb` にし、`blender-models.cjs` の `cars` の側でそのスクリプトを使う。`NEXT_CARS` から外す。
2. `tailpipes.ts` と `rideClearance.ts` の数字を本体の表へ移す。`ASSETS.md` の行を書き換える。
3. アウトバーンの対向車（`tools/traffic-models.ts`）とサムネイル（`tools/thumbs.cjs <id>`）を作り直す。
4. 古いスクリプトを消す（ほかのクルマが使っている共通部品は残す）。
