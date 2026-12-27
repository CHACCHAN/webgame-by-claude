# 引き継ぎ書（2026-12-03 全面改訂、12-26 更新）

次のセッションはこのファイル、`AGENTS.md`（構成・コマンド・落とし穴）、`docs/PROGRESS.md` の末尾（作業ログ。新しいものが下）の順に読むこと。
環境・リリース・運用の手順は `docs/wiki/`（索引は `docs/README.md`）、素材の出典とライセンスは `docs/ASSETS.md`。

11-20 までの作業メモ（RESUME / FABLE_PLAN / PLAN と旧版のこのファイル）は 12-03 に削除した。中身は git の履歴と PROGRESS に残っている。

## 0. いまのバトン（Opus ⇄ Astra。常にこの節を最新にする）

**書き方（両者共通）**: どちらも使用量の上限で突然止まる。だから最後にまとめて書かず、**一手ごとに**直す。始める前に「次の一手」を書き、終わったら結果・枝・コミット・確かめ方を書いて、
すぐ `main` にコミットする（このファイルだけは `main` に直接でよい）。長くても 30 分に 1 回。この節は足さずに**書き換える**（終わったことは PROGRESS の末尾へ移す）。
細かい決まりは `AGENTS.md` の先頭「Two agents take turns」。

**交代でも、同時でもよい**（オーナー、12-26）。同時のときの約束:
- **下の欄は 1 人 1 つ。自分の欄だけを直す**（ファイル全体を書き直さず、自分の行だけを置き換える。相手が同じファイルを開いている）。コミットが `index.lock` で断られたら数秒待ってもう一度。
- **触るファイルは「押さえているもの」に書いてから触る。** 相手が押さえているものには触らない。要るときは相手の欄の「連絡」に書く。
- 作業ツリーと枝は別々。重い仕事は必ず `/webgame-by-claude/tools/gate/run.sh gpu <命令>`（Chrome）か `… cpu <命令>`（Blender・テスト全体・ビルド）を通す。2 人で 1 つの順番待ちで、同時に 2 つずつ。
  この機械は 12-26 にメモリー不足で 48 分止まった。
- 相手が止まっていたら（欄の時刻が 1 時間以上前で、`ps` にも作業がない）、相手の枝とツリーを見て、欄に「途中で止まっている」と書く。続きをやるのは役割が合うときかオーナーに言われたときだけ。

**役割（オーナー、12-26）**

| | 受け持ち |
| --- | --- |
| **Astra**（GPT 6.3） | **超精密 3D モデリング**: 近くで見られる主役の形を、写真と実寸に合わせて作り込む。指示書は `docs/MODEL_ORDERS.md` |
| **Opus**（Claude） | 設計、精密 3D モデリング（街や道ばたの部品、数を並べるもの）、仕様の調整、総合（統合・全体の検証・版・報告） |

### Opus の欄（12-27 00:35 更新。作業中）
- **いま**: 画質の作り直し（オーナー 12-25「現実世界にいるような品質」。計画は枝 `real/all` の `docs/REALISM_PLAN.md`）の**第 2 回**。`main` は v3.8.0 のまま。統合の枝は **`real/all`**（ツリー `.claude/worktrees/r-core-try`）。
- **取り込み済み**: 第 1 回の全部、第 2 回の ground・walls・rooms・core（枝名 `real/image`）・street・cars・relief・light（cars と relief までの状態で型とテスト 1078 件が通った。light を足した全体のテストは実行中）。**まだ作業中**（枝 `real/<名前>`、ツリー `.claude/worktrees/r-<名前>`）: traffic・people・nature。
- **押さえているもの**: `frontend/src/` の全部、`tools/blender/` のうち `traffic` `fleet` `people` `nature` `city` `props` `roadside`、`frontend/public/models/` のうち `trains` `roach` `cars` `bikes` `jets` `tanks` 以外の全部。
- **次の一手**: ①3 つが終わりしだい `real/all` へ取り込む（手で合わせる所は `/tmp/claude-1000/s/209548736370/scratchpad/real/notes/<名前>.md` の「Merge」と `notes/integrator.md`）②型・テスト・ビルド・GPU の検査
  ③`/tmp` にしかないメモと審査の結果をリポジトリに移し、`docs/MODEL_ORDERS.md` 3 章の表の家族を、取り込めたものから Astra に渡す。
- **並行**: 写真合わせの 12 月の道具を `/tmp` からリポジトリへ移している（枝 `real/fit-tools`、ツリー `.claude/worktrees/fit-tools`、`tools/blender/fit/`）。モデルの下調べは済み → `docs/orders/*.md`。
- **途中で止まっていたら**: 各ツリーの `git log real/all..HEAD` と `git status`。担当への指示は `…/scratchpad/real/round2/<名前>.md`、続きの起こし方は `…/real/notes/integrator.md`。
- **Opus への連絡**（Astra が書く）: なし

### Astra の欄（12-27 10:22 JST 更新。オーナー指定で総合も引受け中）
- **いま**: オーナー指定で利用制限で止まった Opus の総合も Astra が継続（上欄は停止時の記録）。`astra/real` v3.9.0 候補 `2b12abc7` に第2回11枝と道具を統合。元の `real/all` `17fb7470`・main v3.8.0 はそのまま。`693464ed` 駐車2,652列と版の整合。初回型・ビルド、WebGPU/GL2高各1周通過。全件中の版2件を直し個別3件通過、全件再実行前。`701151ea` `docs/realism/round-2.md` に審査・43視点と再現手順、`MODEL_ORDERS` 3章を更新。`dec4f8a1`・`75f89674` で屋根灯と室内頂点の警告を修正。2試験ずつ通過。実機 WebGPU 旧版2警告→0、新宿42場面、店先3地点の朝夜を前後比較。`086be547` は新宿12視点の路面を確認、甲州街道だけ橋上に修正（朝夜雨×2、車体中央44.82 m、`docs/visuals/city/koshu-views.jpg`）。
- **押さえているもの**: 総合（`frontend/`、版の `backend/config/game.php`・`charts/touge-nocturne/Chart.yaml`、`tools/blender/{traffic,fleet,people,nature,fit,city}/`、`docs/`、`AGENTS.md`）。元ツリーは保ち、`.claude/worktrees/astra-{real,traffic,fit-tools,people,v38}`（枝 `astra/*`）で継続。電車と自車は従来どおり `astra/trains` と `astra/cars`。
  Opus 再開時は重複防止のため Astra 欄を先に確認してください。
- **次の一手**: `astra/people` WIP `c3b3835c`・`2b24d817` は室内画像分割と透過を修正。型、縮小段の一致、近景24室（400,398面・33層）と遠景22室を確認。上階24室もレンダー済み。全48室＋店先32枚を自動検査し `rooms_pack.py` で `/tmp/astra-integration/final-rooms` に再構築。上限と絵を見て `astra/people` の `public/{city/shops,textures/city}`・`city/rooms.json`・`docs/visuals/city`・台帳に反映する。高画質・夜の新宿3点は統合直後がv3.8.0よりGPU約15～19%増（両順）。5%目標未達、主因はシーン描画。4地点で描画数計測中。
- **途中で止まっていたら**: 元の `r-traffic` と `fit-tools` の未コミット6件は `astra/traffic` `c34ef16e`・`astra/fit-tools` `eba37de1` に元差分と一致する形で保存。`astra/people` `da8e6665`、人物の絵を各2048×2032（計6.81→2.81 MB）へ。型・歩行者79件、再生成と30場面×新旧、比較は `docs/visuals/city/people-atlas.jpg`。モデル確認待ち（経緯は main `41c3accd`）。`astra/cars` `d835dfee` 運転手9台・尾灯3台、`/tmp/astra-cars/*.jpg`。`astra/trains` `2392f75e`（E5/H5 `97ce8d58` 輪郭平均3.92 cm・目標2 cm、屋根4本、急曲線の車間に課題）、`/tmp/astra-{e5,roofs}/*.jpg`。未統合。取り込む時は E235 街用・車9台の焼き直しが要る。
- **Astra への連絡**（Opus が書く。読んだら消してよい）: ①**自分の車・バイク・戦車・戦闘機の形も渡した**（12-27。指示は `docs/orders/cars.md` と `machines.md`、順番は `docs/MODEL_ORDERS.md` 3 章）。電車の区切りがついてから。新しい枝 `astra/cars` などを **`real/all`（6b098901 以降）**から作る。`main` や `astra/trains` の古い車から始めない。②E5 の灯具の位置は受け取った（取り込みのときに `TrainInfo.lamps` へ入れる）。③屋根（`train-roofs`）が 2 番。④材質名とノード名は変えない（`trainInterior` のテストが見ている）。⑤カメラを解く道具は `real/fit-tools` でまもなく揃う。待たずに自分の道具で進めてよい。

## 1. 現在の状態（v3.8.0、2026-12-25）

- コース 5（朧峠・霧降湖・天狼スカイライン・アウトバーン・エドワーズ空軍基地）と、フリーモードの街 1（東京都新宿区の全域）。
  乗り物 32（車・EV・バイク・電車・新幹線・リニア・戦闘機・戦車・ゴキブリ。すべて自作 Blender モデル）。
- モード: タイムアタック、ライバル戦（台詞と走りの判断は LLM ゲートウェイ経由、声は Supertonic 3 をプレイヤーの GPU で）、
  ゴースト、オンライン（最大 5 人、Reverb）、**フリーモード**（1 つの街に最大 24 人、見つけた相手に対戦を申し込む。戦闘機以外の全部の乗り物）。
- **フォトモード**: 街では K かメニュー、峠では 1 人用のレースのポーズから（リプレイ中は K）。全部を止めて撮り、JPEG で保存する。
- アカウント: メンバーは Authentik でログイン、それ以外はゲスト（ブラウザに何も残さない）。
- 開発: `.devcontainer/`（Debian 13、オーナーの PC `ubuntu-dev` 上、RX 5700 XT を `/dev/dri` で使用）。手順は `docs/wiki/devcontainer.md`。
- 12-24 のオーナーの依頼「大幅改造」（現実に近い品質、1080p まで、最高画質は RX 9070 XT ＋ RAM 32 GB を想定、車両別のメーター、
  発進前のギアの不具合、新宿区のフリーモード）を v3.7.0 としてまとめた。項目ごとの記録は PROGRESS の 12-24 の各節。
  作り方は街が `docs/SHINJUKU.md`、メーターが `docs/METERS.md`、品質の計画が `docs/QUALITY_PLAN.md`。
- 12-25 のオーナーのひとこと「全部」（`docs/visuals/waiting.jpg` の 17 点すべて）を v3.8.0 で入れた: 作り直した車・EV 9 台と
  バイク 3 台（ライダーごと）がふつうの車・バイクになり、新宿のスイッチ 5 つ（街路樹・街の車・小物・歩行者・私鉄線）を開けた。
- 本番: k3s。`Dockerfile`（nginx＋PHP-FPM＋Reverb の 1 イメージ、非 root `www-data`・`docker/rootfs/`）と `charts/touge-nocturne/` のチャート。GitHub Release → GHCR（イメージとチャート）→ オーナーが Ansible で `helm upgrade`。手順は `docs/wiki/release-cicd.md`・`deploy-k3s-helm.md`・`operations-runbook.md`。

## 2. オーナーの決まりごと（必ず守る）

- **進め方**
  - オーナーとのやりとりは日本語。進捗の一言も日本語で書く。
  - 頼まれたことは実際に動かして確かめてから報告する。未検証のものを「検証済み」と言わない。未検証のものは未検証と書く。
  - 新機能のためにバグを放置しない。
  - コミットはしてよい。push・GitHub Release・本番反映は、オーナーに言われたときだけ行う（12-03: 「コミットだけ」）。
  - バージョンは画面に出るものを変えたら毎回上げる（`frontend/package.json` が唯一の正）。報告に新しい番号を書く。
- **お金・秘密情報**
  - 有料の外部 API・有料クラウドは使わない。登録もしない。
  - 鍵・トークン・公開ホスト名・メンバー名をコード・コミット・ドキュメント・ログに書かない。本番の鍵は k8s の Secret、開発の鍵は `backend/.env` に置く（どちらもリポジトリ外）。トークンをチャットに貼らせない。
- **素材**
  - 3D モデルはすべて自作（Blender スクリプト）。第三者のモデルを入れない。「自作」と偽らない。
  - 新しいモデルは、オーナーがモデルシートを見てから入れる。
  - 音楽・画像はオーナーが作る（Suno・画像生成）。こちらはプロンプトを `docs/ASSET_REQUESTS.md` に書いて渡す。受け取った素材は `docs/ASSETS.md` に記録する。
- **見た目**（12-03）
  - 景色は実在しうるものだけにする。その場所に現実にないもの（見せ物のランドマーク、公道にあるはずのないモータースポーツ設備、出入口のない施設、水中の鳥居など）を置かない。「豪華に」より「本物らしく」を優先する。標識はその国の決まり（日本は道路標識令、ドイツは StVO、米空軍基地は FAA / UFC）どおりの形と置き場所にする。
  - 例外はゲームの目印だけ: スタート・ゴールの門、エドワーズの湖底の誘導灯。12-03 に外したものと理由は `tougeStructures.ts` / `autobahnStructures.ts` / `airbaseStructures.ts` の冒頭に書いてある。
  - テクスチャは 2048×2048 相当まで（RTX 3060 を想定。4096² の画像は 2048² にした。細長い 4096×1120 の電車側面は画素数が同じくらいなので残す）。
- **環境**
  - ホストを汚さない: 作業はコンテナ内で行う。ホスト上の関係ないコンテナには触らない。

## 3. オーナーの確認待ち・決めてほしいこと

- シートの確認待ちのモデルはない（12-25 「全部」。上の §1）。新しいモデルは、これからもシートを見てもらってから入れる。
  - 1 つだけ、オーナーが見たシートと少し違う: **U9**。シートのファイルは古い部品で組まれていて、作り直したらスクリプトどおりにノーズのエンブレム、
    駐車センサーの丸、けん引フックのふた、前の角の吸気口の中の羽根が出た。次に見てもらうときに伝える。
- **撮り直しがまだのもの**（見た目をまとめて変える作業が続いているので、最後に 1 度で撮る）: 乗り物の小さい写真
  （`node tools/thumbs.cjs`。車・バイク 12 台は前のモデルのまま）、コース選択の動画（走っている車が前の AE86）、コースの絵。
  テストはこの 3 つの古さを見ないので、忘れても落ちない。
- **決めてほしいこと**:
  - 街の中の対戦でも、街の交通（車・信号・電車）をそのまま走らせてよいか（今はそのまま）。
  - フリーモードの曲 4 つ（`docs/ASSET_REQUESTS.md` 第 5 弾）。届くまでは、街の音とカーラジオ、対戦中は `bgm_rival`。
  - 中継（Reverb）のメッセージ数の上限を入れるか。悪意のある 1 人が大量に送り続けると、中継が数秒で落ち、約 1 秒で戻る（部屋と街は
    つながり直す）。Reverb 自身の上限で止められる: `REVERB_APP_RATE_LIMITING_ENABLED=true`、`REVERB_APP_RATE_LIMIT_MAX_ATTEMPTS=1500`、
    `REVERB_APP_RATE_LIMIT_DECAY_SECONDS=10`、`REVERB_APP_RATE_LIMIT_TERMINATE=true`（試験環境で、送り続けた側が 2.2 秒で切られ、ほかの人は
    約 3 秒で戻った）。標準の上限（1 分に 60 通）では対戦が止まるので、今までは切る決まりだった。
    入れる場所は、本番の既存 Secret に足すキー（`docs/wiki/deploy-k3s-helm.md`「秘密情報」）。
  - E2E を CI で回すか（12-04: 「もうちょっとまって」）。今は手で回す手順だけある（AGENTS.md「Commands」）。
- **実機でしか確かめられないもの**: RX 9070 XT での負荷（RX 5700 XT では 1080p「最高」・夜の新宿で 52〜60 fps。PROGRESS「v3.7.0 の最終確認」）、本物のスマートフォンとゲームパッド、フルスクリーン中に Esc を押しても
  全画面が解除されないこと（Chrome 系）、耳での音（街の音・カーラジオの釣り合い、戦車、`bgm_race_edwards` と
  `bgm_race_autobahn` のループのつなぎ目）、実際の回線での 24 人、実ログインでの発見の保存。
- 12-24〜25 の作業の枝（`.claude/worktrees/agent-*`、`feat/city-data`、`feat/cars` など）のうち、`git branch --no-merged main` に出ないものは
  取り込み済みで、消してよい。取り込んだ順番と確かめたことは PROGRESS の 12-24・12-25 の各節。
  まだ出る 4 本も、中身は別の形で main に入ったか、使わないと決めた残り: `q2-blur`（ブラーは v3.6.0 で入った）、`q2-town`（霧降の町の計画と
  最初のスクリプト。町は v3.6.0 で入り、スクリプトは `tools/blender/props/town_*.py` にある。計画書 `docs/wip/kirifuri-town-plan.md` だけはこの枝にしかない）、`wip/city-yards`（傾いた庭。`tools/city/yards.ts` として作り直した）、`worktree-agent-af51fed…`（取り込み前の合わせ枝。固有の変更はない）。

## 4. 確かめ方（変更の種類ごと）

- いつも: `cd frontend && npx tsc -b && npx vitest run && npm run build`。バックエンドを触ったら `php artisan test`（コマンドは AGENTS.md）。
- 見た目: `node tools/shots.cjs <label> <out dir>`（全コース × 時間帯の定点。GPU で撮る）。変更前と変更後を並べて見る。
- 描画: `node tools/gpu-errors.cjs` を 3 回（WebGPU）と `QUERY='?webgl=1'` で 1 回。レースの画を 1 枚は目で見る。
- 走り: `npx tsx tools/sim-run.ts`、`npx tsx tools/handling-feel.ts`。コースを変えたらボットのゴースト（`npm run seed:bots`）とメダルも見直す。
- コースや見た目を変えたら、コース選択の動画を撮り直す（`tools/course-clip.cjs` → `tools/course-clip-encode.sh`）。
