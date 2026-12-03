# 引き継ぎ書（2026-12-03 全面改訂）

次のセッションはこのファイル、`CLAUDE.md`（構成・コマンド・落とし穴）、`docs/PROGRESS.md` の末尾（作業ログ。新しいものが下）の順に読むこと。
環境・リリース・運用の手順は `docs/wiki/`（索引は `docs/README.md`）、素材の出典とライセンスは `docs/ASSETS.md`。

11-20 までの作業メモ（RESUME / FABLE_PLAN / PLAN と旧版のこのファイル）は 12-03 に削除した。中身は git の履歴と PROGRESS に残っている。

## 1. 現在の状態（v3.4.1、2026-12-03）

- コース 5（朧峠・霧降湖・天狼スカイライン・アウトバーン・エドワーズ空軍基地）、乗り物 32（車・EV・バイク・電車・新幹線・リニア・戦闘機・戦車・ゴキブリ。すべて自作 Blender モデル）。
- モード: タイムアタック、ライバル戦（台詞と走りの判断は LLM ゲートウェイ経由、声は Supertonic 3 をプレイヤーの GPU で）、ゴースト、オンライン（最大 5 人、Reverb）。
- アカウント: メンバーは Authentik でログイン、それ以外はゲスト（ブラウザに何も残さない）。
- 開発: `.devcontainer/`（Debian 13、オーナーの PC `ubuntu-dev` 上、RX 5700 XT を `/dev/dri` で使用）。手順は `docs/wiki/devcontainer.md`。
- 本番: k3s。`Dockerfile`（nginx＋PHP-FPM＋Reverb の 1 イメージ）と `helm/` のチャート。GitHub Release → GHCR（イメージとチャート）→ オーナーが Ansible で `helm upgrade`。手順は `docs/wiki/release-cicd.md`・`deploy-k3s-helm.md`・`operations-runbook.md`。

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

- 実機でしか確かめられないもの:
  - フルスクリーン中に Esc を押しても全画面が解除されないこと（Chrome 系。こちらのヘッドレスでは確かめられなかった）。
  - BGM のループのつなぎ目（`bgm_race_edwards` と `bgm_race_autobahn`）を耳で聞くこと。
  - 戦車の音、実際のゲームパッド、実際のスマホ。
- 決めてほしいこと:
  - `docs/spec/`（LaTeX の仕様書）。追跡を外して `.gitignore` に入れるか、このまま置くか。
  - ルートの `.env`。古い compose 時代のファイルで、今は何も読んでいない。値が k8s の Secret に入っていることを確かめたうえで消してよいか。
  - `tools/blender/*/fitdata/**` と `tools/carfit/` の写真合わせスクリプト。消えた `~/.local/opt/...` のパスを直書きしている。写真がないので今は動かない。
  - E2E を CI で回すか。今は手で回す手順だけある（CLAUDE.md「Commands」）。

## 4. 確かめ方（変更の種類ごと）

- いつも: `cd frontend && npx tsc -b && npx vitest run && npm run build`。バックエンドを触ったら `php artisan test`（コマンドは CLAUDE.md）。
- 見た目: `node tools/shots.cjs <label> <out dir>`（全コース × 時間帯の定点。GPU で撮る）。変更前と変更後を並べて見る。
- 描画: `node tools/gpu-errors.cjs` を 3 回（WebGPU）と `QUERY='?webgl=1'` で 1 回。レースの画を 1 枚は目で見る。
- 走り: `npx tsx tools/sim-run.ts`、`npx tsx tools/handling-feel.ts`。コースを変えたらボットのゴースト（`npm run seed:bots`）とメダルも見直す。
- コースや見た目を変えたら、コース選択の動画を撮り直す（`tools/course-clip.cjs` → `tools/course-clip-encode.sh`）。
