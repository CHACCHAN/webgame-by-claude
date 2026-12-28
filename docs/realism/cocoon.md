# 新宿西口　繭形の塔とホール

[調査済みの街区](../SHINJUKU.md)のシート `-3_1`、タイル `-10,7` に、塔とその東のホールが
一周38頂点の一棟として入っている。比較元 `23b2d851` では、この輪郭全体が高さ109.7 mの角柱になっていた。
西側の一辺は26.41 m。塔の中心を市街座標の (−1183.30, 932.00)、ホールは (−1146.75, 928.98) と置いた。
地盤基準は38.60 m。以下の座標は東と南が正。形状の算出も撮影もメートル単位で行う。

## 資料

- [川田工業 技報 第27巻](https://www.kawada.co.jp/technology/gihou/pdf/vol27/27_gijutu_09.pdf) の高さ203.65 mと、中央のコアを囲む三つの鉄骨面を採用した。
- [丹下都市建築設計の作品解説](https://www.tangeweb.com/project/modegakuen/) と[外観写真](https://www.tangeweb.com/works/works_no-188/) で、縦の楕円、階ごとの奥行き、外装板の寸法、3層を通した吹抜けのまとまりを確認した。
- [東芝ライテックの施工例](https://jirei.tlt.co.jp/pdf/153modeg.pdf) を夜の照明の比較に使った。
- 写真は観察と測定に使い、画像や固有の文字・ロゴは配布物とリポジトリに含めない。下表の画像サイズは標点を読んだときの横×縦。RMSと最大差は比較のため縦1100 pxに換算したピクセル数。

| 写真・作者 | 測定サイズ | 視点 X, Z 推定 | 点数 | RMS | 最大差 |
| --- | --- | --- | ---: | ---: | ---: |
| [C00 Kakidai](https://commons.wikimedia.org/wiki/File:2024_Coccoon-Tower_01.jpg) CC BY-SA 4.0 | 1712×2500 | −985.77, 1016.03 | 56 | 1.63 | 5.74 |
| [C01 Kakidai](https://commons.wikimedia.org/wiki/File:2024_Cocoon_Tower_02.jpg) CC BY-SA 4.0 | 719×1110 | −1042.58, 1088.35 | 53 | 3.23 | 11.30 |
| [C02 Basile Morin](https://commons.wikimedia.org/wiki/File:Mode_Gakuen_Cocoon_Tower_in_the_evening_with_blue_sky_Tokyo_Japan.jpg) CC BY-SA 4.0 | 578×1110 | −994.13, 1001.22 | 52 | 2.06 | 5.68 |
| [C04 鋸香具師](https://commons.wikimedia.org/wiki/File:Chuo_dori_shinjuku.jpg) CC0 | 1200×1600 | −1617.60, 1054.20 | 28 | 0.98 | 2.90 |
| [C05 鋸香具師](https://commons.wikimedia.org/wiki/File:Kita_dori_center_231214.jpg) CC0 | 2000×1500 | −1431.25, 814.69 | 40 | 1.94 | 6.70 |
| [C06 Scott Kouchi / Real Estate Japan](https://commons.wikimedia.org/wiki/File:Looking_west_from_Shinjuku_Station.jpg) CC BY 2.0 | 940×627 | −1014.64, 935.88 | 33 | 5.28 | 15.37 |

## 輪郭の推定

`fit` コンテナの `frontend` で `"$PY" tools/city/cocoon-fit.py` を実行すると写真なしで再現できる。
外側の縁、白い帯の折返し、頂部、楕円窓、ホールに引いた接線を6方向から同時に合わせた。白い帯の内縁は
ガラスの反射に紛れるので重みを0.4とした。写真ごとに異なる遠近補正を考慮し、地平線と傾きは独立に推定した。
C04とC05は道路の位置、C06は焦点距離も手がかりにした。

東南面の外向きが東から南へ56.565°、残る2面が120°ずつ回る。面の半幅13.203 m、中心から外面までの距離は
下端17.878 m、高さ85.065 mで最大24.314 m、塔頂7.773 m。折返しの長さ5.840 m。上部の開口の中心は175.308 m、
半幅7.067 m、半高15.354 m。ホールの平面半径は16.79 mと23.41 m、最も張り出す高さ16.24 m、頂部は29.53 m。
これらは実装用の近似。表は同じ262標点に対する連続曲面の当てはまりで、独立の検証値やゲーム画面の誤差ではない。
特に西口のC06は縁と室内側の境界が読みにくく、最大差が残る。
