# 新宿警察署裏の円形信号

[歩道・交差点上空・梁の裏からの比較](../visuals/city/sign-ring.jpg)と[四方向の停止線からの比較](../visuals/city/sign-ring-lanes.jpg)。
左が `8117d189`、右が西口・都庁・角筈地下道を含む `e9e20db2` のゲーム画面。撮影場所・時刻・天候・画角を固定した。周辺の建物と交通も更新されている。

## 寸法をどう決めたか

[設計者の掲載写真](https://www.gk-design.co.jp/sekkei/Shinjuku-Sign-Ring.html)で梁・支柱・灯器の取り付き方を確認。
[記録にある直径54 m](https://n510.com/project/syasin_de_kataru_project/seika/2010sakuhin/2010_04.html)を基準に、
[北通りを東に見る写真 C05](https://commons.wikimedia.org/wiki/File:Kita_dori_center_231214.jpg)の輪郭と信号に合わせて位置を推定した。
ゲームの梁は幅62 cm、厚さ78 cm。支柱は写真で先端が見える高さを優先し、路面から約13 mにした。記録上の全高15 mとは差がある。

`frontend/` から `bun tools/city/sign-ring-fit.ts` を実行すると、ゲームが組み立てた梁と灯器の座標を元写真の画素に投影する。
2000×1500の写真上の読み取り値との差を示す。同じ写真で合わせた結果で、他方向の寸法誤差は分からない。

| 比べた位置 | 座標値の数 | 二乗平均平方根 | 最大 |
| --- | ---: | ---: | ---: |
| 円弧の上下 | 28 | 0.95 px | 2.46 px |
| 支柱の先端 | 4 | 4.61 px | 6.19 px |
| 黄信号の中心 | 6 | 3.00 px | 4.65 px |

## ゲームでの確認

- 信号の向きと点灯順、区画の継ぎ目、歩行者と車に共通の柱位置は `citySignRing.test.ts` で検査する。
- [16視点](views/sign-ring.json)の `circle` は C05と同じ縦の画角。横長画面なので左右には写真の外の景色も入る。空と木々にはゲームの夜明けの設定を使った。
- `frontend/` で外部APIを切ったプレビューを起動し、`CLOCK=1798099792 W=1280 H=720 QUALITY=medium TOD=night,dawn VIEWS=@../docs/realism/views/sign-ring.json node tools/city-look.cjs "$OUT"`。WebGL 2では出力先を分け、`QUERY=?webgl=1` を加える。
- 新旧比較は[表示名と掲載順](views/sign-ring.review.json)を `tools/city/entrance-review.cjs` に渡して作成。ゲームの画像だけを収録した。
