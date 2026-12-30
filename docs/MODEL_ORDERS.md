# 超精密 3D モデリングの指示書（Astra 用）

2026-12-26 作成、12-27 に下調べの結果を追加。書くのは Opus、使うのは Astra。進み具合はここではなく `docs/HANDOVER.md` §0「いまのバトン」の Astra の欄に書く。

**この文書は目次と決まり。1 件ずつの指示（いまの欠点、写真、目標の寸法、触るファイル、契約、合格の線）は `docs/orders/` の家族ごとのファイルにある**（英語）。
指示の「Wrong now」は 12-26 深夜に見たもの。始める前に、まだそうかを自分の目で確かめる。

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

### 順番（目立つものから。詳しくは `docs/orders/machines.md`）
1. 〔済み〕**E5 系・H5 系の先頭**（指示 `e5-h5-nose`。`parts/e5_shape.py`、`e5_body.py`）。15 m の鼻は大きな曲面で、ごまかしがきかない。`e5_shape.py` の冒頭にあるとおり、いまの値は写真から ±5〜10 cm の推定で、断面と鼻の途中の
   曲線は自前。先端が四角い、連結器カバーの継ぎ目が下だけ太く口に見える、風防が白っぽい、台車の上のほおに開口と縁がない、の 4 つがまず目につく。写真 6 枚以上から解いたカメラで輪郭のずれ 2 cm 以内を目標にし、
   届かなければ実際の値を書く。面の流れは反射の縞（ゼブラ）で確かめる。
2. 〔済み〕**電車の屋根**（指示 `train-roofs`。12-27 追加）。**追いかけ視点では、レースの間ずっと先頭車の屋根が画面の下 1/3 を占める**のに、いまは継ぎ目もリブも雨どいもない滑らかな板で、冷房装置はクッションに見える。
   E235（総武・中央総武線を含む）、京急、E5・H5 が先。E5 の屋根の継ぎ目は、鼻と殻も絵も共通なので 1 と一緒に直す。次に東武 4 種。E231・E233・209 はリブがあるので確認と仕上げだけ。
3. 〔済み〕**L0 系の先頭**（`parts/l0_shape.py`、`l0_body.py`。写真合わせの道具とデータは `fitdata/l0/`）。鼻の面、先端を横切るカバーの継ぎ目、リベットの付いたふた、青い帯の輪郭、台車部の切り欠きと上の長い段、側面の継ぎ目。
4. 〔済み〕**通勤電車の顔**（E235、E233、東武 80000・90000、京急新 1000、E231、209、東武 30000・50000 の順）。ガラスの曲げと厚み、縁のゴム、灯具の奥行き、ワイパー、連結器と電気連結器、スカートの板厚と開口、貫通扉、手すり、
   ジャンパ栓、前面の丸み。車両の間のほろ・ホース、ドアの敷居、磨いた窓枠も。
5. **台車と床下・パンタグラフ**（全車の共通部品）。横から大きく見える。
6. 〔枝 `astra/roach` で済み、オーナーの確認待ち〕**ゴキブリ**（指示 `roach-legs-shell`。`creatures/roach*.py`）。脚の色の移り変わりととげ、触角の節、前胸の模様、翅脈、体表のつや。

### 守ること（契約）
- ノード `car0`〜`car2`（中に `carN_body`、`carN_body_em`、`carN_gear`）、原点は台車中心の中点の地面、前 +Z。ゲームの座標 (x, y, z) は Blender で (x, −z, y)（`train_kit.py` の `B()`）。**いまある材質の名前とノードの名前を変えない**
  （`frontend/src/game/render/TrainModel.ts` と `trainInterior.ts` が名前で読む）。
- 前照灯・尾灯の位置と夜の窓の帯は `frontend/src/game/vehicle/trains.ts` の `TrainInfo.lamps` にある。動かしたら値を測り直して §0 の「Opus へ」に書く（コードは Opus が直す）。
- 行先表示は路線名だけ（駅名を出さない）。派生（`--variant`）も全部作り直す。
- 目方: 1 編成で今の三角形・容量の 1.5 倍まで。越えたいときは §0 に理由を書いて相談する。
- 屋根と冷房装置の材質名は `…_roof`・`…_ac`・`er_rib`・`er_light` のどれかの形にする（すすの汚れを付けるシェーダーが名前で探す）。1 両の材質は 30 まで。
- ゴキブリ: 複眼の場所（`EYE_UV`）、`roach_anatomy.py` の `FLIGHT` / `HIND` の角度、骨の名前は変えない（AGENTS.md「The cockroach」。vitest が比べる）。

### 作る・見る・確かめる（開発サービス起動後、対象ツリーのルートで）

[別ツリーのホストパス設定](wiki/devcontainer.md) と [写真合わせの環境](wiki/blender-and-gpu.md) を先に確認する。エディタにはランタイムを入れない。

```bash
tools/gate/run.sh cpu docker compose run --rm --build models node tools/blender-models.cjs trains e5  # e5 と派生 h5
tools/gate/run.sh cpu docker compose run --rm models blender -t 4 -b --factory-startup --python ../tools/blender/e5.py -- \
  --out /tmp/e5.glb --render ../.devcontainer/data/review/e5 --views hero,head
tools/gate/run.sh cpu docker compose exec -T web bun run test --maxWorkers=4 \
  src/game/__tests__/train.test.ts src/game/render/trainDelivery.test.ts src/game/render/TrainPath.test.ts src/game/camera/garageTrain.test.ts src/game/render/trainInterior.test.ts
```
- 見比べた絵は、前｜後｜写真 を並べて 1 モデル 1 枚。**写真の画素が入った絵はコミットしない**。置き場所を §0 に書く。前と後だけのシートは `docs/visuals/trains/` に入れてよい。
- E235 と E233 を変えたら、街を走る電車の焼き直しが要る（ルートで `tools/gate/run.sh cpu docker compose exec -T web bun tools/traffic-trains.ts`。vitest が古さを見つける）。取り込みのときに Opus がやるので、§0 に「要焼き直し」と書けばよい。
- 1 モデルが終わったら: 上のテスト、`git commit`、§0 の自分の欄、`docs/PROGRESS.md` ではなく枝のコミット文に「何を何に合わせ、ずれが何 cm か、確かめていないことは何か」を書く。

## 3. そのほかの家族

表の「渡した」のものは始めてよい。12-27 の交代後は第2回の統合候補 **`astra/real` の `2b12abc7` 以降** に歩行者と街の車まで入っている。元の `real/all` の `17fb7470` にはこの2家族の最終分は入っていない。先行した車と電車の枝は維持する。1 家族 1 枝、ツリーも別にする。採用前のシート確認は §1 のとおり。

| 家族 | 指示 | 先にやるもの | 状態 |
| --- | --- | --- | --- |
| 自分の車・バイク | `docs/orders/cars.md` | 尾灯を本物のガラスに（R34・S15・インプレッサ）、S15・R34・サイバートラックの車輪 | **渡した**（12-27、`real/all` 6b098901 以降） |
| 戦車・戦闘機 | `docs/orders/machines.md` | F-15 の操縦席から見えるもの、戦車の足まわり、Su-47 の写真合わせ | **渡した**（同上） |
| 歩行者・運転手 | `docs/orders/people.md` | 顔、髪、首と襟、指のある手、肩としわ | **渡した**（歩行者は `astra/people`、自車の運転手は `astra/cars`） |
| 街の車 | `docs/orders/traffic.md` | 車体の面と折れ線、背の高いタクシー、古いタクシー（専用の車体） | **渡した**（`astra/traffic` の14種を `c2366879` で統合候補へ） |

- `docs/orders/scenery.md`（ガードレール、街路樹、石積み、自販機、信号機ほか）は数を並べるものなので **Opus が自分でやる**。Astra の手が空いて、オーナーか Opus が渡すと書いたときだけ。
- 車のメーカーのマークと車名（指示 `emblems-and-names`）は**オーナーの返事待ち**。返事が §0 に書かれるまで触らない。

## 4. 作り方（写真から完成まで）

- 手順は `docs/orders/method.md`（12 段。段ごとに、使う命令、届くべき数字、気をつけること）。11 月の道具（`tools/blender/tanks/fitdata/tools` ほか）と、それより良い 12 月の道具（カメラと線を同時に解く）がある。
- 12 月の道具は [tools/blender/fit](../tools/blender/fit/README.md) にある。倍率・鏡映時の法線まで直した `astra/fit-tools` の `192b8430` を統合候補へ取り込み済み。参照先は [写真の台帳](realism/reference-photos.md)。
- 数値計算は `OPENBLAS_NUM_THREADS=2` を付ける（付けないと 1 本で機械を占める）。
