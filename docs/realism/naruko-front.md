# 成子坂下から見た北新宿の集合住宅

[東京都の北新宿第 1 街区の案内](https://www.toshiseibi.metro.tokyo.lg.jp/dainiseibi/shikozumi/kita_shinjyuku/gaiku_01)
にある 1－1 棟。青梅街道から北を向くと、左の 20 階の棟と右の低い部分との間に白い縦線が通り、
左の青緑の手すりと右の縦格子が並ぶ。

[鹿島建設の作品紹介](https://www.kajima.co.jp/tech/kd/works/179/index.html?ctg=housing&id=179&sort=purpose)、
[三菱地所ハウスネットの外観写真](https://tph-shinjyuku-tower.premium-mansion-selection.com/photogallery/) で
東西の手すり、隅を回る白い床、石壁や庇の上下関係を確認した。
[日本建設業連合会の事例集](https://www.nikkenren.com/kenchiku/sb/pdf/207/05-021.pdf) も接道部の確認に使った。
これらは寸法や形を見るための資料で、写真や図をゲームには使っていない。

## 青梅街道側の計測

東京都デジタルツイン実現プロジェクトの[区部点群データ（2024 年）](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)、
[09LD1627](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2024/dig/lp/09LD1627.zip) を
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) のもとで加工した。[計測用スクリプト](../../frontend/tools/city/naruko_front.py)
で、庇の縁と手すりの上部とみられる点の集まりを高さ方向に検出した。

- 既存の輪郭の南西端 (−1963.82, 436.73) から南東端 (−1929.18, 449.42) に向かう軸を `s`、直角に車道へ向かう軸を `d` とした。単位は m。輪郭の内側 1.40 m から外側 15 cm までを調べた。
- 高さ 2.5 cm ごとに上下約 6 cm の点を数え、30 点以上ある山の中から 80 cm 以上離れたものを採った。そのうち 0.9〜1.3 m 離れた 2 つの山を床の縁と手すりの組とし、各山の前後 10 cm にある点の高さの中央値を求めた。
- `s = 0〜25` の西側は 19 組、`s = 25〜36.89` の東側は 16 組。床の間隔の中央値は 3.094 / 3.096 m、手すりの高さは 1.102 / 1.122 m。一番下の組は西が高さ 30.50 / 31.60 m、東が 33.59 / 34.71 m。低い階のガラスと庇の範囲が違う。
- 屋根の縁の高さは 90.26 / 83.91 m。高さ 87.3〜87.6 m の 287 点のうち中央 99 % は `s = −0.19〜24.85` に集まった。高い側の範囲は写真でも横幅のおよそ 68 % に当たる。
- 歩道の地表点の高さの中央値は 26.42 / 26.64 m。地図由来の建物の基準高は 24.9 m で前面の歩道面より低い。

```sh
# models コンテナの frontend から
python3 -I tools/city/naruko_front.py /path/to/09LD1627.zip
```
