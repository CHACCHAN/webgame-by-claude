# E235系　床下・台車・集電装置の照合

先頭車2両とモハE235形を抜き出したゲーム用の3両編成。走行時の座標でメートル単位。
[参考画像の一覧](ref/list.json) に寸法、原ページと撮影者または出典を記録する。比較写真と切り出しは
`.devcontainer/data/review/ref` 以下に置き、配信用の画像と分ける。外部の形状データは使わない。

## 形式と比較車の選び方

|ゲームでの車番|両側の機器を見た車両|転用する範囲|
|---|---|---|
|山手線 トウ17 のクハE235-17・モハE235-49・クハE234-17|[トウ30](https://railfile.jp/east/formation/2026/11/e235-30a.html) の11・9・1号車|0番代の量産車3両。先頭車前位の駐車ブレーキ、動力台車の主電動機、箱の位置。|
|中央・総武緩行線 ミツB31 のクハE235-31・モハE235-91・クハE234-31|同上|[元トウ31](https://raillab.jp/news/article/35022)からの転用車。山手線から外れた中間付随車はモデルに含まない。転用改造後の機器ごとの相違は未確定。|
|横須賀・総武快速線 クラF-35 のクハE235-1035・モハE235-1035・クハE234-1035|[F-01山側](https://railfile.jp/east/formation/2023/07/e235f01a_e235j15a.html) と [海側](https://railfile.jp/east/formation/2020/08/e235-1000_f-01b.html) の11・10・1号車|1000番代の床下とヨーダンパ。F-35の11号車の電気連結器の有無は [前面の記録](../README.md) の通り。|

- [総合車両製作所技報第4号](https://www.j-trec.co.jp/company/070/04/jtr04_094-099.pdf) で0番代量産先行車の機器を確認。
  DT80は軸はり式の電動台車。0番代はヨーダンパを付けていない。運転台直下のTR264と後位のTR264Bを区別する。
  [量産先行車の展示写真](https://ntmuseum.blog.fc2.com/blog-entry-931.html) で前位側を確認。
- [1000番代の車両ごとの説明](https://itreni.net/jnrkeishikipage/ec/ece235/jrece235_1000.html) と
  [台車・補機](https://jrrollingstock.travel.coocan.jp/Urban/235-1000~jp.html) を参照。
  クハの前位TR273と後位TR273A、モハのDT80系。全てにヨーダンパがある。中間車に選んだ10号車は
  予備の集電装置を持つ3号車、蓄電池のために屋根上に空気だめを積む2・6号車とは装備が異なる。
  クハE234形1000番代の後位にはトイレがある。
- [主パンタグラフの写真](https://pokopita.livedoor.blog/archives/9673897.html) はトウ01の6号車。
  同じ取付部にPS33H・PS36Aの両方が載り得るので、格納時の枠とホーンを読めるPS33Hを基準にする。
  個別車両の装着履歴は特定できていない。

## 写真からの読み方

- 真横の走査画像は一斉に写した透視図とは違い、縦横の倍率が独立。車体の前後に離れた2本の台車中心間を
  13.8 m と仮定して横を決め、台車内の2軸の距離と車体長で検算。高さはレール頭頂と冷房上面（3.93 mと仮定）
  から換算。車輪の下端はフランジを含む。車端の切り位置で1～3 pxずれる。1 px が約17 mmに相当する。
- クハは運転台側、モハはクハE235側がローカル +z。各車で +x の側から見ると +z が左に来る。
  ファイル末尾aは山側、bは海側（東京駅基準）。最後尾のクハE234は反転する。車号や社章での左右の取違いに注意。
- `stations.py` は写真を使わず、記録した測点から機器の始端、終端、下端と冷房位置、腕の長さを再計算する。
  開口や機器の奥行き、遮られる部品は別の近接写真から推定する。機器の外端として見える位置は蓋・蝶番・箱の本体で異なる。

## 再計算

`fit` のリポジトリ直下から実行。`--ref` は手元の写真の縦横を台帳と照合するときだけ必要。

```bash
Q=tools/blender/fitdata/e235/gear
R=.devcontainer/data/review
"$PY" "$Q/stations.py" --ref "$R/ref" --measure "$R/gear.json"
```

`models` の `frontend` で屋根の前からの累計を確認。`$D/stock/public/models/trains` に
f36028db の `frontend/public/models/trains/e235*.glb` を置く。

```bash
D=/webgame-by-claude/.devcontainer/data
node ../tools/blender/fitdata/e235/gear/budget.cjs "$D/stock/public/models/trains" public/models/trains
```
