# 新宿東口から靖国通りの大型画面へ

## 配信街区と比べる

建物の位置は国土交通省 PLATEAU ほかの測量資料を当ゲームが加工した
[新宿の配信地図](../SHINJUKU.md)を使う。座標は東が +x、南が +z、標高が y で、すべて m。
写真は建物の外形と取付場所の測定に使う。写真の画素、広告、商標、キャラクターは
ゲームにもリポジトリにも入れない。見比べる時は作業用フォルダに写真を置く。
映す素材は既存の自作アトラス `visions.webp` のもの。

| 画面 | 寸法の資料 | 写真とローカル名 |
| --- | --- | --- |
| 東口広場正面 | [春光社、2020年の掲載寸法](https://shunkosha.co.jp/dooh-070) 幅12.806 × 高7.204。別の[掲載資料](https://dooh.jp/vision/0409)は13.05 × 7.42。ここでは前者を採用。実物は[2025年2月で放映終了](https://www.youtube.com/watch?v=9ezmw7fqYhI)。ゲームでは東口で上映していた時期の形を残す | [Asanagi、2020-04-19](https://commons.wikimedia.org/wiki/File:Shinjuku_Alta_2020-04-19.jpg)、CC0 1.0、`wall02.jpg` |
| 東口駅前の角 | [設置者の媒体資料](https://vision.xspace.tokyo/wp-content/uploads/2022/10/Cross-Shinjuku-Vision_2207.pdf) 幅18.96 × 高8.16。[通常枠](https://www.yunikavision.jp/news/q_gD0Af9) は幅14.5 | [MaedaAkihiko、2023-05-02](https://commons.wikimedia.org/wiki/File:Cross-Shinjuku-Vision_2023.jpg)、CC BY-SA 4.0、`wall01.jpg` |
| 西武新宿駅前 | [設置者の公表値](https://www.yunikavision.jp/news/od-UWoah) 幅13.12 × 高7.36が3面、幅52.8 × 高0.96の帯。写真は2024年更新前の外観 | [Asanagi、2021-07-25](https://commons.wikimedia.org/wiki/File:Shinjuku_Yunika_building_2021-07-25.jpg)、CC0 1.0、`wall00.jpg` |
| 大ガードから東向きの位置照合 | [青梅街道ガードの右手](https://san-tatsu.jp/articles/386495/)の白い曲面、左手の四角い壁、手前の高架と架線を比較 | 同記事の新宿正解欄、散歩の達人。写真の権利は掲載元に帰属。`guard-day.jpg` |

配信データの調査とカメラの推定は `frontend` で行う。

```sh
bun tools/city/vision-walls.ts
bun tools/city/vision-walls.ts -838,735,28 -1022,685,4
"$PY" tools/city/vision-fit.py
```

最後のコマンドは `fit` コンテナで実行する。写真の原寸の縦横を各4で割った画面で
4隅、足元と帯の座標を読み取り、画像中心を主点、目線を地上1.6 m とした透視投影の
誤差を最小二乗で小さくした。35 mm 換算焦点距離は EXIF の近くで動かす。
足元は植栽や通行人で隠れ、ガラス扉の後退もあるため重みを弱めた。
実写とゲームは画面比率が違うので、横方向の視野角を合わせた。
推定値はレンズ歪み、建物のセットバックや高低差まで測量した値ではない。
