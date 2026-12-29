# 新宿三丁目交差点の北西角

起点は `5e05f065`。東西に走る新宿通りと南北の明治通りが交わる。映画館は[既存の専用壁面と塔](../../SHINJUKU.md#the-end-of-the-tower-on-セントラルロード)がある。こちらの角は2本の通りに面して約90 mずつ続く縦長の列柱、斜めを向いた大きなショーウィンドー、真鍮色の灯具が走行時の目印になる。

## 寸法のよりどころ

| 資料 | 確認した要素 |
|---|---|
| 東京都の[歴史的建造物の一覧・伊勢丹本店本館](https://with-tokyorekiken.metro.tokyo.lg.jp/tokyo-rekiken/852/) | 低層の意匠、上部の柱、2方向の塔 |
| [Kakidai 撮影、2025年8月の本館](https://commons.wikimedia.org/wiki/File:2025_Isetan_Shinjuku.jpg)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)） | 角の各面の幅、窓割り、材質、角を回る格子と外灯。掲出物は期間によって入れ替わる |
| [Lombroso 撮影、2019年5月1日の本館](https://commons.wikimedia.org/wiki/File:Isetan_Department_Store_Shinjuku_Store_(2019-05-01).jpg)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)） | 角の両端と明治通りの端を使い、対面からの見上げを測定。左右の柱、中央の3連の窓と両脇の2連の窓 |
| [東京路上寸景、2025年10月8日掲載の交差点夕景](https://rojousunkei.com/2025/10/08/shinjuku604/)（権利は掲載元に帰属） | 南側から新宿通り西方向と明治通り北方向を望む2方向の見通し、低層と上層の境目の光 |

いずれも形と光の測定・目視のための資料。写真の画素をゲームやこの資料に含めず、実在の商号、紋章、企業のロゴや掲出された人物・広告は用いない。

## 配信の輪郭

[計測用のスクリプト](../../../frontend/tools/city/vision-walls.ts) を `frontend/` から `bun tools/city/vision-walls.ts -458,993,31 -478,964,15 -472,1014,15` と実行。対象は配信シート `-1_1.bin` の区画12、建物1。標高36.3 mから7階分の輪郭を持ち、両側の長辺の間を短い7辺で丸めている。外壁の長辺は新宿通り側（辺6）が87.578 m、明治通り側（辺20）が91.981 m。角の中心は辺3の6.974 m、両側は辺4・5と辺2・1・0・21。建物基準面と実際の舗道には40 cm以上の差がある。

[標点の座標](marks.json) は x、標高、z、写真上の列、行の順。[16の撮影位置](../views/department.json) の先頭3件はこの標点に合わせた。
