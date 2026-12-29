# 都庁前　都議会議事堂と京王プラザホテル

旧版は `baeed0ca`。西口・中央通りの変更を含む。ここで使う建物名は資料の照合用。
参考写真は寸法と見え方を調べるために使う。ゲームと比較図に写真・商標を入れない。

## 資料

| 写真 | 撮影者 | 原寸 | 使用条件 | 主に確認した箇所 |
| --- | --- | ---: | --- | --- |
| [TP00](https://commons.wikimedia.org/wiki/File:Gijido_dori_west.jpg) | 鋸香具師 | 2000×1500 | CC0 | 議事堂通りから西へ、正面の切欠きと石割り |
| [TP01](https://commons.wikimedia.org/wiki/File:Gijido_dori_southeast.jpg) | 鋸香具師 | 1000×750 | CC0 | 議事堂通りの歩道と街路樹 |
| [TP02](https://commons.wikimedia.org/wiki/File:Tokyo_Metropolitan_Assembly_Building.jpg) | Kakidai | 2500×1698 | CC BY-SA 4.0 | 西から東へ、都民広場の丸窓と弧状のガラス、後方のホテル |
| [TP03](https://commons.wikimedia.org/wiki/File:Keio_plaza_hotel_northeast.jpg) | 鋸香具師 | 2000×1200 | CC0 | ホテル北東の妻面、長辺の繰返し |
| [TP04](https://commons.wikimedia.org/wiki/File:2018_Keio_Plaza_Hotel.jpg) | Kakidai | 1639×2500 | CC BY-SA 4.0 | ホテル本館・南館の窓列とバルコニー、屋上 |
| [TP05](https://commons.wikimedia.org/wiki/File:Keio_plaza_hotel_south.jpg) | 鋸香具師 | 2000×1200 | CC0 | 南側の妻面と足元 |
| [TP06](https://commons.wikimedia.org/wiki/File:Keio_Plaza_Hotel_at_dusk.jpg) | そらみみ | 2448×3264 | CC BY-SA 4.0 | 北から見た客室の夕方の点灯分布 |

[東京都財務局の改修資料](https://www.zaimu.metro.tokyo.lg.jp/documents/d/zaimu/kaisyukouhyou#page=6)で
議事堂の規模を地下1階・地上7階・高さ41.1 mと確認した。基準面が異なるので、
ゲームの地表からその高さを足した値を屋根の高さとはしない。東側歩道、広場、車道に高低差がある。

[本館の施工記録](https://www.sealant.gr.jp/wp-content/uploads/sealing_No.9.pdf#page=51)から
プレキャストコンクリートのカーテンウォールに深い成形があることと、標準パネルが3.32×5.142 mである
ことを確認した。[本館の寸法表](https://skyscraperclub.com/?p=110)によると、基準階高3.30 m、
長辺の柱間11.40 m、軒は標高202.85 m。配信済みの本館パラペットは標高203.2 m。

## パックの座標

議事堂の広場側4棟から32頂点を選んで円を当てると、中心は
(X, Z) = (−1589.071, 1148.850) m、半径は58.507 m、半径方向の二乗平均平方根誤差は0.434 m。
議場上部の張り出し18点は異なる向きに湾曲し、中心は (−1505.247, 1132.454) m、
半径は32.935 m、同じ誤差は0.137 m。広場中心から (58.25, −11.40) へ向かう単位ベクトルを
建物の東、これを図上で右に90度回したものを南とする。高さはパックの絶対値。

## 写真の測量

`fit` コンテナ内でリポジトリの `frontend` を起点に次を実行する。画像不要。

```sh
"$PY" tools/city/tocho-fit.py
```

東西の屋根角と張り出しをパックから選び、画面で読み取った位置に投影する。
東からのTP00では左右の折れと切欠きの高さ、肩の出を対称と仮定してカメラと同時に推定する。
TP02は奥のホテル本館と南館の奥行きを使う。TP04は縦線がほぼ平行なため、主点の縦方向の
ずれも未知数にした。緩い制約付きの最小二乗で求めた近似で、点差は合わせに使った座標の残差。

| 視点 | 東・南・標高 (m) | 対応点数 | RMS (px) | 最大 (px) |
| --- | --- | ---: | ---: | ---: |
| TP00 | 120.937, 0.488, 42.746 | 10 | 4.802 | 10.967 |
| TP02 | 7.578, −0.033, 44.603 | 10 | 6.338 | 12.022 |
| TP04 | 93.967, 115.982, 40.580 | 7 | 5.850 | 12.569 |

この角度で正面側は東92.16 m、広場側は半径58.5 m、丸窓を載せる中央の張り出しは
東52.63 mの位置に戻して寸法を推定した。TP02中央での張り出しの下端は標高64.12 m、
丸窓中心は66.83 m、直径は約2.2 m。広場側の上4段のガラスの下端は
47.34、50.96、54.93、58.78 m、上端は49.11、53.16、57.05、60.98 m。

## ふれあい通りの連絡通路

東京都の[施設案内](https://www.kodomokoho.metro.tokyo.lg.jp/article/202506-2/)と
[位置図](https://www.toshiseibi.metro.tokyo.lg.jp/documents/d/toshiseibi/pdf_sinsei_kaitai_pdf_k_tebiki00#page=22)
で、第一・第二本庁舎をつなぐ3階の空中歩廊と東西の車道の重なりを確認した。
ふれあい通りは都民広場の手前を南北に走る都庁通りの下をくぐる。
西側の空中歩廊の下での通り抜けを優先して調べた。

旧版で `bun tools/city/drive.ts r34 --from=-1587,1240 --km=0.47 --seed=1 --log` を実行。
西への経路が (−1633, 1253) mで59 km/hから停止し、接触・立ち往生が各1回。
道路の高さ40.5 mに対して、壁は標高40.0〜59.8 mの間にある。
パックの該当箇所は `-4_2` のタイル7。両側の上屋は道路をまたぐ扱いで、
中央の通路1棟（棟番号8）は地表からの通常の建物になっていた。

`stations.ts` の `withStations` を通るときだけ、該当棟を他の連絡通路と同じ `build=3` に
変更する。 `tochoLink.ts` がシート、タイル、棟位置、輪郭の8成分、用途、階数、基準面、棟高、
屋根枚数を確認している。通路下面は標高46.2 m、上部・屋根は従来通り。これで同じR34が
6秒時点に (−1652, 1257) mを59 km/hで通過し、壁接触・立ち往生・路面下が0回になった。
0.54 kmで最大の上下衝撃は8.2 gから0.3 gに下がった。

```sh
bun run test --maxWorkers=1 src/game/__tests__/cityTochoLink.test.ts
bun tools/city/drive.ts r34 --from=-1587,1240 --km=0.47 --seed=1 --log
```
