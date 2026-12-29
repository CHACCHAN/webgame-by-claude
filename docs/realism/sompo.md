# 西新宿　サインリングの北東　損保ジャパン本社ビル

[北通りの交差点](../SHINJUKU.md) から東を向いたとき、繭形の塔の左にある白い縦材の建物。
左手前の50階の新宿野村ビルは別の建物。
[損保グループの建物紹介](https://www.linkedin.com/posts/sompo-holdings-inc_sompo-trivia-headquarters-building-do-activity-6968882214000369664-0T4U)
に石垣をモチーフにした形とある。[物件概要](https://skyscrapers-and-urbandevelopment.com/page-258/page-29431/page-572/page-3778/)
では地上43階、地下6階、塔屋2階、200 m。
高さは配信パックを優先し、標高34.8 mから最高236.9 mまでで202.1 m。

## 参照写真と採寸

写真は採寸と目視のみ。再配布せず、画素やロゴをゲームに使わない。
頂点と地上の位置は配信パックの `-3_1`、タイル10建物4。0始まり、
このタイルの左上は (−1280, 768) m。X東・Z南、Yは標高。

| 番号 | 作者と利用条件 | 画素 | 読み取ったもの |
| --- | --- | --- | --- |
| [C05](https://commons.wikimedia.org/wiki/File:Kita_dori_center_231214.jpg) | 鋸香具師、CC0 | 2000×1500 | 北通りからのリブの横位置、標準階の暗部 |
| [SP01](https://commons.wikimedia.org/wiki/File:Sompo_Japan_Insurance_Office_Building.jpg) | Kure、GFDL | 600×1195 | 長辺のリブの本数、上端、低層の裾 |
| [SP02](https://commons.wikimedia.org/wiki/File:Shinjuku-Sompo-Japan-_Insurance-Building-01.jpg) | Rs1421、CC BY-SA 3.0 | 1067×1600 | 妻の暗い横帯、白い両端の縦目地、作業台 |
| [SP03](https://commons.wikimedia.org/wiki/File:Shinjuku-Sompo-Japan-_Insurance-Building-02.jpg) | Rs1421、CC BY-SA 3.0 | 1067×1600 | 長辺手前のリブの曲がり、窓の段差、妻の凹み |

`frontend` で fit の `"$PY" tools/city/sompo-fit.py`。写真の再取得は不要。
SP01で y=350 を中心に13画素の行を平均、奥行による間隔の変化も含めて
19本の白い縦材の中心が等間隔ならどれだけずれるか測った。間隔18個、
投影差 RMS 0.475 px、最大1.469 px。
SP03は長辺と妻の暗い壁の境界を17点読み取った。
投影像の曲線を鉛直から連続につながる放物線とその接線で近似する。
曲がり始めが y=891、裾が y=1407、全体で横に63 px開き、下りの64%で直線に移る。
この丸めた値で同じ17点との差は RMS 0.221 px、最大0.439 px。
これは画面内での近似の精度。現物の断面の実測や別カメラの検証ではない。

屋根11と13に挟まれた上部は幅約30 m、南北の部材に沿って約55 m。
測量にある下部の三角形2・24、20・30は標高55.8 mから112.4〜112.5 mの間を
平らな斜面2枚ずつで結ぶ。上の写真で縦材はその地点でもわずかに傾いている。
曲がり始めを標高124 mと推定し、この間を曲線で補間する。
C05は `sign-ring-fit.ts` のカメラをそのまま使い、西面の上部を
3 mの18区間、両端余白を各0.59 mと仮定。
西面南寄り7本×4段28点の投影ずれは RMS 15.469 px、最大21.910 px。
上の段ほど写真より右に寄る。基準となる壁とカメラのずれの両方を含む。
暗帯20段の標高の差の中央値は4.156 m。建物全体を一定の階高とはしない。
