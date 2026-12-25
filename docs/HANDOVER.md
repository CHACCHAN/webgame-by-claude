# 引き継ぎ書（2026-12-03 全面改訂、12-25 更新）

次のセッションはこのファイル、`AGENTS.md`（構成・コマンド・落とし穴）、`docs/PROGRESS.md` の末尾（作業ログ。新しいものが下）の順に読むこと。
環境・リリース・運用の手順は `docs/wiki/`（索引は `docs/README.md`）、素材の出典とライセンスは `docs/ASSETS.md`。

11-20 までの作業メモ（RESUME / FABLE_PLAN / PLAN と旧版のこのファイル）は 12-03 に削除した。中身は git の履歴と PROGRESS に残っている。

## 1. 現在の状態（v3.7.0、2026-12-25）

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

- **シートを見て決めてほしいもの**（自作の新しいモデル。コードには入っているが、ふつうには出ない。「入れて」のひとことで入れる。
  全部を番号つきで 1 枚に並べた一覧: `docs/visuals/waiting.jpg`）:

  | 何を | シート | 見る方法 | 入れ方 |
  |---|---|---|---|
  | 作り直した車・EV 9 台: AE86（`hayate`）、インプレッサ（`raijin`）、RX-7（`shiden`）、スープラ、R34、S15、サイバートラック、U9、SU7 | `docs/visuals/cars/remodel-<id>.jpg` | `?nextcars=1` | `docs/CAR_REMODEL.md`「オーナーがよしと言ったあと」 |
  | 作り直したバイク 3 台とライダー: NSR250R、Ninja H2、隼 | `docs/visuals/bikes/remodel-<id>.jpg` | `?nextcars=1` | 同上 |
  | 新宿の街路樹とツツジ 7 種 | `docs/visuals/city-trees/` | スイッチ `citytrees` | 下 |
  | 街の車 6 種（タクシー・軽バン・バスなど） | `docs/visuals/city/fleet-*.jpg` | `cityfleet` | 下 |
  | 倒せる小物（自転車・置き看板・コーンなど） | `docs/visuals/city/things-*.jpg` | `citythings` | 下 |
  | 歩行者 | `docs/visuals/city/people-*.jpg` | `citypeople` | 下 |
  | 私鉄線の通勤電車と踏切 | `docs/visuals/city/{train-commuter,crossings}.jpg` | `cityline` | 下 |

  スイッチの入れ方: `frontend/src/game/release.ts` の `asked('…')` を `true` にし、`backend/config/game.php` の `$release` も `true` にする
  （2 つが違うとテストが落ちる）。ためしに見るだけなら `VITE_CITYTREES=1 VITE_CITYFLEET=1 VITE_CITYTHINGS=1 VITE_CITYPEOPLE=1
  VITE_CITYLINE=1 npm run build`。歩行者を開ける時は、案内係の知識 `backend/resources/desk/knowledge.md` の「歩行者はいない」も直す
  （ファイルは上限の 12,288 バイトまであと 2 バイト。`DeskTest` の上限も見る）。5 つは互いに独立で、1 つずつ入れられる。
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
