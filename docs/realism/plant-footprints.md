# 新宿　壁ぎわの低木と草

## 輪郭を使う理由

西口で建物の中に株元があり、外に枝先だけ見える場所があった。斜面、公園、道路沿いの草は従来、
25 cm 角の表に建物を塗ってから植える場所を選んでいた。表の一辺を cm で渡しながら、建物輪郭だけを
m に直していたため、各タイルの北西の隅、幅およそ 1.3 m に輪郭が縮んでいた。

草は壁から 4.5〜9.5 cm に生える。1 辺 25 cm の表に単位だけを合わせると壁際の外の草も抜ける。
そこで [plantFootprints.ts](../../frontend/src/game/city/plantFootprints.ts) が、位置を含む建物を
8 m 角の区画で絞り、元の cm の折れ線で内外を判定する。建物が隣のタイルにある場合も同じで、
高架で下を通れる構造物は除く。判定は植栽を求めたタイルに一度だけ用意し、斜面、公園、草が共用する。
斜面の株元と 42 cm 離れた四方、公園の株元と 67.2 cm 離れた八方という元の余裕は保った。
葉先を含む立体同士の交差判定はしていない。

## 境界をまたぐ建物

ゲームで読む地図は 512 m 四方で 1 枚。建物はどれか 1 枚にだけ入っている。
隣の地図まで読まずに済むよう、配信済みのデータから、植栽に関わる輪郭だけを
[plantEdges.json](../../frontend/src/game/city/plantEdges.json) に収める。
受取側の 128 m タイルの北西角を原点とする cm。隣の地図にまたがる棟は 4,534 棟。
低木に関わるのは最高画質の旧版で 142 棟。草の計数と最終の大きさは追って記録する。

出典は[新宿の地図](../SHINJUKU.md)と[素材台帳](../ASSETS.md)のとおり。
国土交通省 PLATEAU の 3D 都市モデルの建物、国土地理院 標高タイル、OpenStreetMap の街路等を
加工して作成。同じデータベースの抜粋として ODbL 1.0。ファイル内にも地図と同じ出典を記載した。

> 出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors

### 作り直しと照合

`frontend/` から、開発用コンテナと CPU ゲートを通して実行する。
元の地図、植える場所、建物輪郭の扱いが変わったら作り直す。
引数なしでは読み取りのみ。差があれば終了コード 1 になる。
単体試験も地図のスタンプと、配信の index、地図全枚、道路・公園・高さのファイルを合わせた
SHA-256 で地図の更新を検出する。

```sh
bun --smol tools/city/plant-edges.ts --write
bun --smol tools/city/plant-edges.ts
bun run test --maxWorkers=1 src/game/__tests__/cityPlantFootprints.test.ts
```

### 全域を比べる

`plant-audit.ts` と `plant-survey.ts` を旧版にも置き、旧版で 1 行目、新版で 2 行目を実行する。
同じ地図と品質で行う。引数の末尾に `-2_1 -2_2` のようにシート名を並べれば絞り込める。
JSONL は 1 タイルごとに形状のハッシュと株元、1 枚ごとに累計と所要時間を残す。建物輪郭を別の方法
（回転数と線分との距離）で調べ、建物の中に残った株や壁と無関係な消失があれば失敗する。
GPU に送る前の近景の形状を組み立てる。動的な影や交通の更新は含まない。

```sh
bun --smol tools/city/plant-audit.ts --ultra >before.jsonl
bun --smol tools/city/plant-audit.ts --ultra --before=before.jsonl >after.jsonl
```
