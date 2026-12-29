# 新宿駅西口　工事中の駅ビル

西口ロータリーから東を向くと、配信データには旧小田急百貨店本館の輪郭と高低差が残っている。
中央の駅ビルが通り一面の店舗に見えていた原因は、駅に接する長い壁を一律に商業用の壁として建てていたこと。
下の乗降口はもともと別の部品で、屋根や改札機、タクシー乗り場、案内図、売店には元から当たり判定がある。

## 時期をどう選んだか

[事業者の解体着手のお知らせ](https://www.odakyu.jp/news/d9gsqg00000018v9-att/d9gsqg00000018vg.pdf)で本館は2022年10月3日以降に工事に入り、[2025年10月の現地見学記録](https://urban-development.jp/?p=29777)では上部の解体が進んでいる。
一方、[地下広場](west-rotary.md)の周囲は時期の異なる工事の記録から作られている。

そこで、測量の屋根と遮蔽、駅の出口や歩道を維持できる解体初期を選んだ。
基準は[俺の居場所「タワークレーンも登場」](https://urban-development.jp/area/shinjukuchokkin-202301/)の**2023年1月28日**。この時点で西面下部の白い仮囲いに青い落下物防護棚が載り、上の窓列と高い塔、屋上のクレーン2基が同時に見える。
[同年5月の記録](https://view.tokyo/?p=61790)では養生が上端まで進んでいる。ここでは棚の斜めの控え、色、板の分け方だけを参考にした。
[百貨店による外観の解説](https://www.odakyu-dept.co.jp/shinjuku/column/0615.html)と[MaedaAkihikoの2022年11月3日の写真](https://commons.wikimedia.org/wiki/File:Odakyu-Department-Store_Shinjuku-Store.jpg)で北側から続く窓枠とエレベーターの外壁も確認できる。
資料は非公開の比較用。写真、ロゴ、実在の店名は配信物に使わない。

## 測線と写真の合わせ方

[配信パック](../SHINJUKU.md)の `-2_1`、区画12、建物2。足元は標高37.50m。14階、代表高さ41.90m、屋根の面は66。
壁14を正面から見ると左端が (−949.53,879.92)、右端が (−972.64,994.01) で長さ116.407m。左から南に向かう距離を s、壁から西へ直角に張り出す距離を d とする。
屋根の縁が s=42.32、86.55、105.07mで変わる。各区間の縁は足元から35.1、50、64.7、50m。
さらに駅ビルの北へは壁15が折れて30.62m続く。南の京王百貨店は `-2_2`、区画0、建物5の別の輪郭にある。

1月の1200×800の写真から、屋根の段と昇降機塔の両端、窓上部の横桟の交点11点を拾った。高さ600pxにそろえ、左右を等量ずつ切り出して、6つの未知数を求めた。
`january` は目の位置 (−1079.400,45.015,851.082)、北から時計回り118.108°、仰角12.591°、垂直画角42.008°。
残差は各点の水平・垂直成分でRMS 3.92px、最大7.62px。手前の構造物で遮られる右端の足元を測点から除いた。
この数値は同じ写真への当てはまりで、独立した測量での精度は表していない。

駅前の庇は中央が s=62.32m、幅24mで西への張り出し4.4m。北側の別の建物が s=0〜20.17m の手前で高さ6.5mまで接する。
このほか券売機の奥の壁、改札、売店にも既存の衝突面がある。

## 再現

[開発環境](../wiki/devcontainer.md)のゲートを通し、`frontend` から実行する。比較の基点は `8fecdb23`。写真は不要。Dは手元の比較ディレクトリを使う。

```sh
bun --smol tools/city/weigh.ts -961,941 -950,878 -995,1026 -1061,957 --street --audit
bun --smol tools/city/weigh.ts -961,941 -950,878 -995,1026 -1061,957 --street --audit --ultra
export URL=http://127.0.0.1:4173/ CLOCK=1798099792 QUALITY=medium W=1280 H=720
export VIEWS=@../docs/realism/views/west-station.json TOD=night,dawn
node tools/city-look.cjs "$D/before" > "$D/before.log"
# 新版のプレビューに切り替える
node tools/city-look.cjs "$D/after" > "$D/after.log"
node tools/city/west-station-fit.cjs "$D/after.log"
unset TOD
node tools/city/entrance-review.cjs "$D" --sheets --set=../docs/realism/views/west-station.review.json
```
