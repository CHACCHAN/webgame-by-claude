# 西新宿八丁目　坂のシャッター前のタイル

[店を出る人と通りを歩く人](door-visits.md)を見比べると、
シャッターと車道の間に土と草の三角形が見えた。
[低木を除いた所](door-beds.md)にも土が残っていた。

## 土が生じた範囲

坂側の建物は `-4_1/2` の 10 番。閉じた店の前は北の `-4_0/14` にある。
[建物の壁面と坂の高さ](door-thresholds.md)は測量資料とゲーム内の地形を照合した。
この壁の前 2 m 未満では、地表点から舗装材を特定できない。
ここではゲームの地面にあるタイル張りの指定 `KIND.tiled` と、実際に組んだ扉と敷居を使った。

[素材を選ぶ処理](../../frontend/src/game/city/streetFloor.ts)は、入口で植え込みを除いた後も
急な斜面に土を出す。垂直な法線の高さを 1 とすると、入口の目安は 0.951、傾き約 18 度。
頂点間を補間した法線を長さ 1 に戻し、植え込みの判定値も補間して比べた。
[検査](../../frontend/src/game/__tests__/cityDoorApron.test.ts)は左右の扉の幅を別々に取り、
壁から 4.3 m までを 5 cm 間隔で調べた。値は模様の揺らぎを足す前の判定で、画面の画素数とは異なる。

| 間口 | タイル | うち土の判定域 | 車道 |
|---|---:|---:|---:|
| 左 37.2418〜40.0261 m | 4,300 点 | 1,398 点 | 516 点 |
| 右 40.0261〜42.8104 m | 4,312 点 | 2,462 点 | 504 点 |

## 傾きと目地

[タイル張りの表面](../../frontend/src/game/city/doorApron.ts)を、壁の南端から 33.2〜43.31 m、
壁から 4.25 m の範囲で、既にタイルが指定された三角形の内側にだけ載せる。
手前の店舗の段と、坂の上の戸枠から 50 cm 先までを含む。
元の目地の角度と種類はシャッター下の舗装から取る。
`WAY_LEVEL` は公園の通路などで斜面にも舗装を保つ印。重なってちらつかないよう表面を 3.5 mm 上げた。

低・中・高・最高の各条件で、タイル 8,612 点すべてに印があり、目地が一致し、高さの差は 3.5 mm だった。
車道 1,020 点には載っていない。坂の上に残した低木 2 株と、道路の側溝から出る 10 株の草はそのまま。
土の判定を場所ごとに直しており、別の坂や遠景の斜面の表現は変わらない。

[近景の比較ツール](../../frontend/tools/city/door-apron.ts)で両シート各 16 区画を 4 条件で組んだ。
`-4_0/14` の地面にだけ、いずれも三角形 34 枚、頂点 82 個を加えた。
地面の先頭の頂点と末尾の当たり判定用の三角形、路面と床の高さ、壁と柱の当たり、
植栽、灯具、小物、建物の形を調べ、128 件すべてで一致した。

## 当たりと歩行

[試走時の条件](naruko-road.md)で R34 とはやてを目標 30 km/h で走らせた。
坂 12337 の往復、路地 12336 の往復と税務署通りの 11974・11975 で計 12 本。
すべて接触、再配置、落下なし。坂の最大上下加速度は 0.43 g だった。
この試走には交通車両、歩行者、移動する小物を含めない。

`-14_3` と `-14_4` の歩行の地図は 131,072 セル。境界を逆順にして描くと一致した。
測量面との差は 15 セル、近景の地形との差は 42 セル。比較する近景は縁石の調整を含む。
[朝夜各 300 秒、10 Hz の歩行](../../frontend/tools/city/door-walks.ts)は
坂の 21 人延べ 1,729 コマについて、通り過ぎる人の位置、段で最大になる補正と時刻、
歩道を通過する数を比較し、出力が一致した。補正は段で 55 コマ、通過する 863 コマでは 0。
補間検査は車と小物の回避を含めない。

[出入りの検査](door-visits.md)も朝、夜、雨で各 300 秒行った。
坂の店を出る延べ 12 人はすべて開口を使い、シャッターと窓から出る人は 0。
付近の一般車の経路はタクシーの輪郭で 6 経路、1,000 点を検査した。
柱や壁との接触、路面の未検出、車輪の支持不足はなかった。
検査は税務署通りの経路を含む。二つの路地には一般車の経路がない。

## 検査手順

[共用ゲートとコンテナ](../../AGENTS.md)を使い `frontend` から実行する。
`R` は両方の結果を置く検査用ディレクトリ。比較元 `b013d756` でも同じ検査ツールを使う。

```sh
# 比較元
bun --smol tools/city/door-apron.ts > "$R/door-apron-old.json"

# 変更後
bun --smol tools/city/door-apron.ts "$R/door-apron-old.json"
bun run typecheck
bun run test --maxWorkers=1 cityDoorApron cityDoorThresholds cityDoorBeds cityNarukoRoads cityKerbDrops cityPlantFootprints cityNarukoDoors cityOmeRoutes cityTsunohazuPassage src/game/city/people
bun --smol tools/city/drive.ts r34,hayate --streets=11974,11975,12336,12337 --kmh=30 --parks
bun --smol tools/city/people-ground.ts -14_3 -14_4
bun --smol tools/city/door-walks.ts --watch --actors=7208812,7208813,7197236
bun --smol tools/city/door-visits.ts 300
bun --smol tools/city/traffic-clear.ts --streets=11974,11975,12336,12337 --step=.3
bun --smol tools/city/naruko-fit.ts --people
bun --smol tools/city/naruko-fit.ts
```
