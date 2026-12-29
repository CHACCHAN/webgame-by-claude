# 新宿駅の東で道路をまたぐ三つの廊下

武蔵野通りの西側、区役所の庁舎の間、新宿三丁目の裏通りでは、道路と同じ高さまで壁が続いていた。
どこも車体が当たって先へ進めず、歩行者にも建物として見えていた。街の配信データのうち、三つの外形、用途、階数、
高さ、屋根がすべて合う場合に限り、それぞれの廊下の下を開けた。

[同じ時刻・画角で比べた新旧4組](../visuals/city/east-links.jpg)。左が修正前、右が修正後。

## 形を決めた手がかり

出典は国土交通省 [PLATEAU 新宿区 2025 年度 CityGML（該当2区画）](https://api.plateauview.mlit.go.jp/datacatalog/citygml/m:53394526,53394536)。
建物の平面、屋根の高さ、外壁画像から読んだ寸法を加工して作成した。[街の出典と利用条件](../SHINJUKU.md)も参照。
建物 ID は `bldg_` の後の部分。外壁画像へのリンクは寸法の読み方を追うために置いた。写真は配信ファイルにも Git にも含めていない。

| 場所と街路番号 | CityGML の区画と建物 ID | 屋根面と上端の標高 | 下面の推定標高 |
| --- | --- | --- | --- |
| 武蔵野通りの西側 14160 | 53394526　`9c94c85a-ffea-4b7a-8751-c080b3363566` | 53.544 m・54.000 m | 49.78 m |
| 新宿区役所 13301 | 53394536　`421a700a-7b73-4bf7-aa0e-470fd5bd71b5` | 48.000 m | 43.20 m |
| 三丁目の裏通り 14637 | 53394526　`6a273bed-b185-44ef-a385-785f1fecd3f4` | 60.046 m・60.500 m | 56.40 m |

- 武蔵野通り西側は、[外壁画像](https://assets.cms.plateau.reearth.io/assets/84/48ebed-93d8-4196-bdda-e1db9590d3d1/13104_shinjuku-ku_pref_2025_citygml_1_op/udx/bldg/53394526_bldg_6697_appearance/WallSurfaceTexture_00009115_00009115_13104.jpg)の西面で上端から約32画素、東面では約33画素を一層分と見た。地上から上端まで約16.2 m が127画素に当たるので、厚さを約4.2 m とした。東西で映り方が異なるため窓割りや枠の太さは推定。
- 区役所は[本庁舎・第一分庁舎の位置](https://www.city.shinjuku.lg.jp/kusei/kuseijoho01_001068.html)と[区のフロア構成図の4階の連絡通路](https://www.city.shinjuku.lg.jp/content/000382176.pdf#page=54)を照合。[外壁画像](https://assets.cms.plateau.reearth.io/assets/84/48ebed-93d8-4196-bdda-e1db9590d3d1/13104_shinjuku-ku_pref_2025_citygml_1_op/udx/bldg/53394536_bldg_6697_appearance/WallSurfaceTexture_00008979_00008979.jpg)の東側の約39画素を厚さ約4.8 m とし、見えている横長の窓を8分割した。白い横桟、端部の鋼板、取付部の水切りは近景で組み立てる。取付部のみ屋根より最大16 cm 高く、下に22 cm 出る。
- 三丁目は[外壁画像](https://assets.cms.plateau.reearth.io/assets/84/48ebed-93d8-4196-bdda-e1db9590d3d1/13104_shinjuku-ku_pref_2025_citygml_1_op/udx/bldg/53394526_bldg_6697_appearance/WallSurfaceTexture_00008990_00008990_13104.jpg)に隣棟が映り込んでいて、下端の特定はできない。屋根の二段の高さ、平面と階数を手掛かりにした。厚さ4.1 m と窓は仮定で実測値ではない。

## 建物との取り合い

`frontend/src/game/city/eastLinkPlan.ts` で形を照合し、`stations.ts` で歩行者、車、描画に共通の区画に印を付ける。
木の枝が張り出せる範囲は変更前のまま。地上の店に割り当てられた名前は `houses.ts` で順番だけを残し、旧店舗の物を路上に置かない。
区役所では仮の壁の自販機も消える。近景と遠景のどちらも `eastLinks.ts` で同じ外形を使い、近くでは軒裏のパネルの継ぎ目まで見える。

実際に組み立てた隣の壁に向けて、両端の位置で高さを変えながら水平に距離を測った。武蔵野通り側では南の壁が約31 cm
奥にあり、三丁目では北の外壁まで約67～74 cm 離れていた。区役所の南側は窓の間に凹みがあるため、その両側の壁に取付板をかけた。
`cityEastLinks.test.ts` は近景と遠景で中央および取付部の上下から光線を当て、屋根や底が抜けていないか確かめる。
`cityPlanes.test.ts` で同じ面に重なってちらつく部材を調べる。

## 手元での再現

リポジトリの `tools/gate/run.sh cpu` を通したコンテナ内の `frontend` で行う。

```sh
bun run test --maxWorkers=2 src/game/__tests__/cityEastLinks.test.ts src/game/__tests__/cityPlanes.test.ts
bun tools/city/drive.ts hayate,raijin,shiden,supra,r34,s15,cybertruck,u9,su7 --streets=14160,13301,14637 --kmh=35
bun tools/city/traffic-clear.ts --streets=14160,13301,14637 --step=0.2
bun tools/city/shop-names.ts --survey --tiles=-5_7,-5_5,-5_8
```

- 通行止めだった `f4c5afb8` で hayate と r34 が3本とも壁に衝突して停止。`05d48a86` では9車種27走を完走し、衝突・立ち往生・落下は0。街路番号の指定は一般車が走らない道も含む。
- 街の一般車の経路があるのはこのうち14160。タクシーの車体を20 cm間隔で置くと5経路407点で壁への接触が4件から0件になった。周辺3区画で店名を決める入力の出力全文は一致した。
- 実機での比較は `views/east-links.json`。取付部の近接6景と車を置いた3景は `views/east-joints.json`。いずれも `tools/city-look.cjs` を使用する。
