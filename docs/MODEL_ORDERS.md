# 超精密 3D モデリングの指示書（Astra 用）

2026-12-26 作成。書くのは Opus、使うのは Astra。進み具合はここではなく `docs/HANDOVER.md` §0「いまのバトン」の Astra の欄に書く。

## 0. 始める前に（毎回）

1. `docs/HANDOVER.md` の §0 と §2（オーナーの決まりごと）を読む。`AGENTS.md` は長く、道具によっては先頭しか読み込まれない。担当のモデルの節を自分で開いて読む
   （例: `grep -n "^- Trains" AGENTS.md`）。
2. **§0 の自分の欄を書き換えてコミットする**（いつ・どのモデルの・どこを・どの枝で）。
3. **引継書を常に更新する。** Astra も Opus も、使用量の上限で突然止まる。一手ごとに §0 の自分の欄を直し、すぐ `main` にコミットする。長くても 30 分に 1 回。モデルの作業も 30 分ごとに
   自分の枝へコミットする（途中なら `WIP: …`）。続きに必要なもの（測った値、写真の一覧、判断の理由）を `/tmp` やチャットだけに置かない。
   サンドボックスが `git commit` を止めるときは、許可をオーナーに頼む。それまでは、変えたファイルの名前を §0 に書いておく。

## 1. 受け持ちと合格の線

- **受け持ち**: 近くで見られる主役の**形**（面の流れ、分割線、段差、部品、法線、UV、焼き込んだ細部）を、写真と実寸に合わせて作り込むこと。
  シェーダー・光・置き場所・ゲームのコード・性能の数値（`frontend/src/game/vehicle/*.ts` の諸元）は Opus。気づいたことは §0 の「Opus へ」に書く。
- **合格の線は「前より良い」ではなく写真**（オーナー 12-25「現実世界にいるような品質」）。同じ向き・同じ画角の実写と並べ、2 秒見た人が最初に指す違いを上から消す。
- **寸法は出典つき**（公表値、写真から解いたカメラ）。分からない値は「推定」と書き、もっともらしい数を作らない。
- **すべて自作**。第三者のモデル・スキャン・生成メッシュを入れない。写真は見て測るだけで、画素をモデルにもリポジトリにも入れない（出典の一覧 `ref/list.json` だけ残す）。
- テクスチャは 2048×2048 相当まで（電車の細長い側面 4096×約 1100 は可）。車の色はメーターの実在色だけ。
- **直したモデルは、オーナーがシート（前・後・写真を並べた絵）を見てから入る。** Astra は枝に積むところまで。`real/all` と `main` への取り込み、版、公開は Opus とオーナー。
- 重い命令は `tools/gate/run.sh cpu <命令>`（Blender。`-t 4`）か `tools/gate/run.sh gpu <命令>`（Chrome）を通す。この機械は 12-26 にメモリー不足で 48 分止まった。

## 2. いま始められるもの: 電車とゴキブリ

ほかの担当は形を触っていない。**枝 `astra/trains`、ツリー `/webgame-by-claude/.claude/worktrees/astra-trains`**（`real/all` 722d2e39 から）。
触ってよいのは次だけ: `tools/blender/{e5,l0,e231,e233,e235,jr209,keikyu1000,tobu*}*.py`、`tools/blender/parts/`、`tools/blender/{train_kit,train_interior,showcase}.py`、`tools/blender/textures/<電車>/`、
`tools/blender/fitdata/{e5,l0,…}`、`tools/blender/creatures/`、`frontend/public/models/{trains,roach}/`。

### 順番（目立つものから）
1. **E5 系・H5 系の先頭**（`tools/blender/parts/e5_shape.py`、`e5_body.py`）。15 m の鼻は大きな曲面で、ごまかしがきかない。`e5_shape.py` の冒頭にあるとおり、いまの値は写真から ±5〜10 cm の推定で、断面と鼻の途中の曲線は
   自前。直す点: 鼻の頂線・二重カスプ・ほおの張り出し・風防の枠と段差・連結器カバーの継ぎ目・前照灯のへこみ・帯の線を、写真 6 枚以上から解いたカメラで合わせる（目標: 輪郭のずれ 2 cm 以内。届かなければ実際の値を書く）。
   GLB は 3 両で 126k 三角形・1.2 MB。面の流れは反射の縞（ゼブラ）で確かめる。
2. **L0 系の先頭**（`parts/l0_shape.py`、`l0_body.py`。写真合わせの道具とデータは `fitdata/l0/`）。鼻の面、青い帯の輪郭、台車部の切り欠き、側面の継ぎ目。
3. **通勤電車の顔**（E235、E233、東武 80000・90000、京急新 1000、E231、209、東武 30000・50000 の順）。縮小写真では箱に板を貼ったように見える。ガラスの曲げと厚み、縁のゴム、灯具の奥行き、
   ワイパー、連結器と電気連結器、スカートの板厚と開口、貫通扉、手すり、ジャンパ栓、前面の丸み。
4. **台車と床下・パンタグラフ**（全車の共通部品）。横から大きく見える。
5. **ゴキブリ**（`creatures/roach*.py`）。拡大写真と比べ、脚のとげ、触角の節、翅脈、複眼、体表のつや。

### 守ること（契約）
- ノード `car0`〜`car2`（中に `carN_body`、`carN_body_em`、`carN_gear`）、原点は台車中心の中点の地面、前 +Z。ゲームの座標 (x, y, z) は Blender で (x, −z, y)（`train_kit.py` の `B()`）。**いまある材質の名前とノードの名前を変えない**
  （`frontend/src/game/render/TrainModel.ts` と `trainInterior.ts` が名前で読む）。
- 前照灯・尾灯の位置と夜の窓の帯は `frontend/src/game/vehicle/trains.ts` の `TrainInfo.lamps` にある。動かしたら値を測り直して §0 の「Opus へ」に書く（コードは Opus が直す）。
- 行先表示は路線名だけ（駅名を出さない）。派生（`--variant`）も全部作り直す。
- 目方: 1 編成で今の三角形・容量の 1.5 倍まで。越えたいときは §0 に理由を書いて相談する。
- ゴキブリ: 複眼の場所（`EYE_UV`）、`roach_anatomy.py` の `FLIGHT` / `HIND` の角度、骨の名前は変えない（AGENTS.md「The cockroach」。vitest が比べる）。

### 作る・見る・確かめる（ツリーの `frontend/` で）
```
BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs trains e5            # e5 と派生 h5
/webgame-by-claude/tools/gate/run.sh cpu /opt/blender/blender -t 4 -b --factory-startup --python ../tools/blender/e5.py -- --out <一時.glb> --render <出力先> --views hero,head
node_modules/.bin/vitest run src/game/__tests__/train.test.ts src/game/render/trainDelivery.test.ts src/game/render/TrainPath.test.ts src/game/camera/garageTrain.test.ts src/game/render/trainInterior.test.ts
```
- 見比べた絵は、前｜後｜写真 を並べて 1 モデル 1 枚。**写真の画素が入った絵はコミットしない**。置き場所を §0 に書く。前と後だけのシートは `docs/visuals/trains/` に入れてよい。
- E235 と E233 を変えたら、街を走る電車の焼き直しが要る（`npx tsx tools/traffic-trains.ts`。vitest が古さを見つける）。取り込みのときに Opus がやるので、§0 に「要焼き直し」と書けばよい。
- 1 モデルが終わったら: 上のテスト、`git commit`、§0 の自分の欄、`docs/PROGRESS.md` ではなく枝のコミット文に「何を何に合わせ、ずれが何 cm か、確かめていないことは何か」を書く。

## 3. 準備中（まだ始めない）

自分の車・バイク・戦車・戦闘機、街の車、歩行者は、いま Opus の担当が形を触っている。終わりしだい、写真との差を並べた指示をここに足す（下調べは進行中）。
