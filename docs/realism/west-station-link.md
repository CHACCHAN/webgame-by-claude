# 新宿西口　本館と京王百貨店の間の駅入口

[本館の解体初期](west-station.md)と[京王百貨店](keio-department.md)の続き。配信の上階の輪郭が接する2棟の間で、駅の改札へ向かう人の姿が途切れていた。これまでの駅名板の並びを残し、現地写真で判別できない庇の裏と仮囲いの折れには、配信の測量とゲームの歩行経路から推定した形を用いた。2棟の工事進捗は同日ではない。

## 遮っていた壁

[本館の区画](../../frontend/src/game/city/westStationLink.ts)は `-2_1` の12、建物2。1階の輪郭は (−972.64,994.01)m で東へ折れる。屋根16と25はその折れ角の南へ張り出す。2枚の屋根で (−971.01,994.28) から (−972.65,1003.88) までの辺を共有しており、以前は両方の壁が高さ36.30mまで下りていた。

駅の出入口は `-2_2` の0、建物5の北東端 (−970.61,1002.92) から西へ4.339m。ここから歩き始めた人が、1階の輪郭の外にいるのに塗り壁の奥に隠れた。当たりや出入口の位置を変える必要はなかった。

そこで、2枚の輪郭と高さ、接続する端部を照合し、一致した場合だけ重複する4辺の壁を1枚ずつにした。西側9.74mの下端は高さ43.04m。通り抜けの奥には1階の輪郭に沿って仮囲いを回し、西口に向けて矢印をつけた。天井の2列の照明は表面の発光で、個別の点光源は使わない。庇の下で雨滴を止める面は折れのある天井に2枚、京王側の青い庇に1枚。

## 人の出入り

[専用試験](../../frontend/src/game/__tests__/cityWestStationLink.test.ts)で、歩道から入口東端の1人までの視線24本を、近景と遠景の両方で調べた。旧版で本館の壁に当たっていた24本がすべて通った。反対側の通路から入口までと、降車場から駅名板の上段と下段への見通しも確認。頭の高さで双方向に通る位置で、上階は両側の壁が残る。

[人出確認](../../frontend/tools/city/people-west-store.ts)に `--link` を指定。駅の北面に近づいた人について、本館の張り出しとその下にある物の三角形も検査した。身長1.91m、半径27cmの円柱を毎秒10回調べる。以下の人数と回数は本館側の張り出しにかかったもの。車や前を横切る人、傘の幅は含めていない。

| 条件 | 時間 | 人数 | 検査位置 | 頭上の最小余裕 | 接触 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 夜 | 480秒 | 139 | 941 | 2.453m | 0 |
| 朝 | 120秒 | 37 | 257 | 2.466m | 0 |
| 雨 | 120秒 | 15 | 124 | 2.655m | 0 |

[3か所の低木](../../frontend/src/game/city/westStoreApproach.ts)は、同じ棟にある西の出入口とルミネ側のアーチ2か所。扉の前で斜面から自動生成されていたツツジを、根元から葉の端まで最大約1.17mとして避けた。高い歩道に沿った擁壁はそのままに、階段脇の確認用カメラを人の通る側へ寄せた。

## 周囲への影響

本館と百貨店を含む5区画を `weigh.ts --street --audit` の通常と最高で照合した。高さ、地面、衝突面、柱の座標と足元のハッシュは旧版781cb8a4と一致。表示用の壁と頂点で変わったのは本館の区画だけで、通常の52,588から52,996三角形、最高の62,683から63,091三角形。差分はいずれも408三角形、頂点と索引で18,304バイト。ツツジの表示個数や雨の領域はこのバイト数に含まない。

R34とはやてが周囲の10街路を各489m完走し、接触、停止、落下0。街の全経路の保証ではない。

## 正面と折れ角の見比べ方

[18視点](views/west-station-link.json)の `both` では、(−991.724,40.648,992.385)m から (−973.841,44.153,996.78)m を縦画角61°で見る。本館の仮囲いと上下の駅名板が並ぶ。歩道からは `porch`、通路の奥からは `preview`、反対の駅入口からは `reverse`、さらに東からは `booth`。時計はすべて1798099792秒。[人の動き](views/west-station-link-people.json)は各人の時刻を指定し、東端と階段脇ではカメラを固定して4回ずつ撮る。

初回の `reverse` と `booth` では仮囲いの案内に雨樋が重なった。灯箱の幅を1.90mに抑え、樋より西に置き、2方向から板の9点を見通せることを確認した。奥の黒い縦材は、駅の通路から離れた東側の壁に付く2本。`reverse` では (−965.09,40.78,994.22)、`porch` では (−962.79,40.96,1003.64)m の面に視線が当たった。足元の舗装と勾配は従来のままで、通路の西にある段差も残している。

夜間に入口から出た人の靴の周りが暗かったため、仮囲いの灯箱と天井2列の寄与を、看板の光を路面に乗せる従来の[区画の照明計算](../../frontend/src/game/city/light.ts)に加えた。6本ずつある天井灯は列ごとに1面にまとめた。照明3面だけを別に計算すると、西側の仮囲い直下 (−973,995) の格子で赤成分が79/4096、開口の東端近く (−971,1003) で5/4096。これは材料や他の光源を合わせる前の値で、画面の明るさそのものを表す値ではない。

## 実機比較

781cb8a4 と 01a629ad の [本館と駅の様子](../visuals/city/west-station-link.jpg)、[足元と出入り](../visuals/city/west-station-doors.jpg)。WebGPUで1280×720。いずれも最初の側は旧版。比較画面を幅1366pxと390pxで確認した。

- 中画質は夜と朝の計36組。カメラ、交通時計、車と人の総数、近遠の区画数と描画コール数が一致した。夜の `joint` だけ最初の撮影で近景が1区画少なかった。先頭から2枚を同じ順で撮り直し、2枚とも旧版と区画数が一致した回から `joint` を採用した。
- 高画質の夜は8人の14時点。ID、丸めた位置、画面座標、速さ、表示率と描画有無が一致した。周囲を含めた人数は `bevel_mid` で1人増えた。車の総数と近遠の区画数は全組で同じ。描画コール数は `aqua_mid` のみ4減。いずれも全員を個別に追ったものではない。
- 開口の東端で壁の手前に人が現れ、反対側からは樋が矢印や文字に重ならない。人同士が重なることはある。下りの扉の足元は植え込みに隠れなくなった。さらに南の壁や他の区画の低木は別途照合する。
- 照明の効きは小さい。通り抜けを開けた初回撮影 fa58968f と最終版の床で、8ビットJPEG上の明度の中央値を比べた。夜の `east4` の左上 (520,639) から右下 (944,704) で15から16に、夜の `porch` の (210,659) から (822,708) で23から25に変化。朝の `reverse` の (525,601) から (870,685) は114のまま。右端と下端を含めず、各画素の 0.299R + 0.587G + 0.114B を丸めた。圧縮や粒状感の影響もある。

## 再現

[開発環境](../wiki/devcontainer.md)の共通ゲートから実行する。以下は `frontend` のコマンド。Dは比較専用の非公開フォルダー。旧版781cb8a4と新版を別々にプレビューし、sideを `before` と `after` に変えて同じ順に撮る。新旧のカメラはこの記録に付属するものを共用する。

```sh
bun run test --maxWorkers=1 src/game/__tests__/cityWestStationLink.test.ts src/game/__tests__/cityEntranceReview.test.ts
bun --smol tools/city/people-west-store.ts night 1798099792 480 --link
bun --smol tools/city/people-west-store.ts dawn 1798099792 120 --link
bun --smol tools/city/people-west-store.ts rain 1798099792 120 --link
bun --smol tools/city/drive.ts r34,hayate --streets=14149,14594,14597,14598,14599,15068,15069,15070,15074,15075 --kmh=35
bun --smol tools/city/weigh.ts -1004,1051 -995,1008 -999,1180 -1034,1090 -1037,1182 --street --audit
bun --smol tools/city/weigh.ts -1004,1051 -995,1008 -999,1180 -1034,1090 -1037,1182 --street --audit --ultra
export URL=http://127.0.0.1:4173/ CLOCK=1798099792 W=1280 H=720
export VIEWS=@../docs/realism/views/west-station-link.json
mkdir -p "$D/people"
QUALITY=medium TOD=night,dawn node tools/city-look.cjs "$D/$side" > "$D/$side.log"
VIEWS=@../docs/realism/views/west-station-link-people.json QUALITY=high TOD=night \
  node tools/city-look.cjs "$D/people/$side" > "$D/people/$side.log"

# 新版でWebGL 2と比較表も確認する
QUALITY=medium TOD=night,dawn,rain ONLY=both,porch,station,lantern,roof,awning,preview,booth,lounge,aqua,bevel QUERY=?webgl=1 \
  node tools/city-look.cjs "$D/gl" > "$D/gl.log"
node tools/city/entrance-review.cjs "$D" --sheets --set=../docs/realism/views/west-station-link.review.json
node tools/city/entrance-review.cjs "$D/people" --sheets --set=../docs/realism/views/west-station-link-people.review.json
```
