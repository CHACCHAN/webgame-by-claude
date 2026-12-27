# 開発環境

[目次](../README.md) · [構成図](./architecture.md) · [Blender と GPU](./blender-and-gpu.md)

## 1. Rebuild 後に起動する

VS Code でリポジトリのルートを開き、既存環境は `Dev Containers: Rebuild Container`、初回は `Dev Containers: Reopen in Container` を実行する。Linux ホストの Docker Engine、Compose、Buildx と `/var/run/docker.sock` を使う。ホストのシェルからもリポジトリ直下で同じ Compose コマンドを実行できる。

```bash
cd /webgame-by-claude
docker version
docker compose --profile '*' config -q
tools/gate/run.sh cpu docker compose up -d --build --wait
docker compose ps -a
```

- ホストのブラウザで [http://localhost:5174](http://localhost:5174) を開く。LAN からは `http://<ホストIP>:5174`。既定はホストの全インターフェースで Vite を公開する。手元だけで使う場合はルートの無視対象 `.env` に `DEV_VITE_PORT=127.0.0.1:5174` を設定する。
- API の確認はホストの [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)。エディタ内の `localhost` はエディタ自身なので、内側では下の `docker compose exec` を使う。
- 編集後は Vite と Bun が変更を検知する。依存や設定を変えたときは起動コマンドを再実行し、必要に応じて対象のサービスを `docker compose restart api web` で再起動する。エディタを開くだけではゲームは起動しない。

```bash
docker compose exec -T web bun -e 'console.log(await (await fetch("http://127.0.0.1:5173/api/health")).json())'
docker compose logs --tail=60 api web
docker compose down
```

`docker compose down` は開発プロセス・コンテナ・ネットワークを片付ける。データはホスト上に残る。一時停止には `docker compose stop`、再開には `docker compose up -d --wait` が使える。

## 2. エディタとゲームの境界

[devcontainer.json](../../.devcontainer/devcontainer.json) は公式の Debian 13 ベースイメージ（`mcr.microsoft.com/devcontainers/base:trixie`）を直接指定し、`my-assets:latest`（依存として `docker-outside-of-docker:1` を含む）・`agents:latest`（Blender 5.2.3 有効）・`apt-packages:1`（`mesa-vulkan-drivers` 等）の Feature を組み込む。エディタのユーザーは `vscode` で、Docker CLI・Compose・Buildx とソケット権限の調整は `docker-outside-of-docker` Feature が行い、`runArgs` でホストの `/dev/dri`・`/dev/kfd`・`video` / `render`（GID 990）グループ・`/dev/shm`（2 GB）を渡してエディタ内でも AMD GPU（RADV）を使えるようにしている。

また、ワークスペースを bind マウントし、ホストの実パスを `TOUGE_WORKSPACE_HOST` で Compose に渡す。パスの解決は [Docker デーモン側](https://docs.docker.com/engine/storage/bind-mounts/) で行うため、エディタ内の `/webgame-by-claude` をホストパスとして固定しない。ソケットは [ホストを管理できる権限](https://docs.docker.com/engine/install/linux-postinstall/) を持つ。信頼する作業場所でのみ使い、ソケットの権限を緩めない。

[ルートの Dockerfile](../../Dockerfile) と [compose.yaml](../../compose.yaml) がゲームとツールを提供する。開発用ネットワーク上でサービス名を解決する。

| サービス | 用途 | ポートと状態 |
|---|---|---|
| `prepare` | データのディレクトリ作成、所有者と開発鍵の初期化 | 正常時も `Exited (0)` |
| `db` | PostgreSQL 16、データベース `touge` | 内部 5432 のみ |
| `api` | Bun、Hono、Prisma、Pusher 互換の WebSocket | 内部 8000、ホストのループバック `DEV_API_PORT` 既定 8000 |
| `web` | React 19 と Vite、`/api` と `/app/` のプロキシ | 内部 5173、ホスト `DEV_VITE_PORT` 既定 5174。任意の preview はループバック `DEV_PREVIEW_PORT` 既定 4173 |
| `e2e` / `gpu` | 任意の Chromium 検証環境、`checks` プロファイル | 検証用 API と preview はコンテナ内限定 |
| `models` | 任意の Blender、Python、ffmpeg とモデル作成ツール | `models` プロファイル。x86-64 用 |
| `fit` | 写真に合わせるための独立した Python 3.12 環境 | `models` プロファイル。[制作手順](./blender-and-gpu.md) |

通常の起動に GPU は不要。ツールは `docker compose run --rm --build <サービス> …` で必要なときに作る。ホスト UID/GID が 1000 以外なら `id -u` と `id -g` を確認し、ルートの `.env` に `DEV_UID` と `DEV_GID` を設定する。開発サービスはこの ID で書き込む。環境変数の変更後は `up` を実行する。

## 3. データと旧環境からの移行

永続化先は **`.devcontainer/data/`**。すべてホストの bind マウントで、Compose の名前付きボリュームは使わない。Git と両 Docker イメージのビルド対象から除外する。

| 相対パス | 内容 |
|---|---|
| `postgres/` | 従来の PostgreSQL 16 のクラスタ。内部の所有者を手で変更しない |
| `secrets/` | `db-password`、`realtime-key`、`realtime-secret`。値は出力・コミットしない |
| `desk/` | 窓口の報告・対応記録。旧 `backend/storage/app/desk/` の対象 JSONL を初回のみコピーし、既存の同名ファイルを保持する |
| `bun-cache/`、`api-modules/`、`web-modules/`、`e2e-modules/` | 依存キャッシュと各サービスの `node_modules` |
| `generated/`、`dist/` | Prisma Client と React のビルド成果物 |
| `browser/`、`tts/` | 検証画像、Playwright のレポートと失敗時の記録、音声データ用の場所 |
| `fit/` | 写真合わせの資料・作業中の数値・比較画像。`fit` の中では `/fit` を使う。写真は Git に入れない |

**既存クラスタがある場合は先に復元可能なバックアップを確認する。** 旧 DB が稼働中なら、そのプロジェクトで `pg_dump` を使える。下の例は既定の開発ロール・DB を使う。作成したダンプと窓口記録は非公開で保管する。稼働中の `postgres/` の単純コピーは避ける。

```bash
umask 077
mkdir -p .devcontainer/data/backups
backup=".devcontainer/data/backups/touge-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T db pg_dump -U touge -d touge -Fc > "$backup" &&
  docker compose exec -T db pg_restore --list < "$backup" >/dev/null
```

旧構成のプロジェクト名 `touge-nocturne-dev`、サービス名 `db`、データの場所を維持している。同じクラスタを異なるプロジェクトや別の PostgreSQL から同時に開かない。旧エディタが 5174 を使用中なら、旧エディタを閉じてから開発サービスを起動する。独立した作業ツリーを同時に起動するときは、別の `COMPOSE_PROJECT_NAME`、各ポート、独立した `.devcontainer/data/` と正しいホストパスを用意する。

1. 新規クラスタのパスワードは `prepare` が無作為に作成する。既存の標準開発 DB は従来の設定を再利用する。パスワードを変更していた場合は既存の値を `secrets/db-password` に格納する。このファイルの書き換えだけで DB 側のパスワードは変更されない。
2. `api` が凍結した `bun.lock` で依存をインストールし、`bun run generate`、`bun run migrate`、`bun run seed` の順に実行する。
3. 空の DB は初期マイグレーションから作る。旧版では最終の街のマイグレーションと実際のゲームテーブルの構造を照合する。一致する場合だけ [既存スキーマを適用済みとして登録](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining) し、以降の移行を実行する。比較結果の SQL は実行しない。旧管理テーブルも残す。中途半端な場合は自動処理を止めるので、`api` のログ、旧移行の完了状況、バックアップを確認する。`migrate reset` や `db push` での上書きは行わない。
4. 既定のゴーストはタイムが変わった分だけ更新する。外部認証とモデル接続は任意。設定名は [backend/.env.example](../../backend/.env.example) に記載。既存の `backend/.env` を引き継ぐときは意図しない外部接続がないか確認する。

### エディタ内の別ワークツリーを動かす場合

親のエディタでは `TOUGE_WORKSPACE_HOST` が親を指す。子の作業ツリーに移ったら、その端末のサブシェルで対象のホストパスとプロジェクト名を分ける。親の DB とポートは共有しない。次は `.claude/worktrees/example` が存在する場合の例。別ツリー自体を Dev Containers で開いた場合、ホストパスへの追記は不要。

```bash
(
  set -e
  cd /webgame-by-claude/.claude/worktrees/example
  export TOUGE_WORKSPACE_HOST="$TOUGE_WORKSPACE_HOST/.claude/worktrees/example"
  export COMPOSE_PROJECT_NAME=touge-example
  export DEV_VITE_PORT=45174 DEV_API_PORT=48011 DEV_PREVIEW_PORT=44175
  tools/gate/run.sh cpu docker compose up -d --build --wait
  docker compose ps
  # このサブシェルの中で検証し、終了時は同じ設定で止める
  docker compose down
)
```

## 4. 検証

ルートから実行する。Bun と Prisma は [Bun 用の CLI](https://www.prisma.io/docs/guides/runtimes/bun) を含めゲームのイメージ内で動かす。`tools/gate/run.sh` は同時に走る重い処理を制限する。

```bash
tools/gate/run.sh cpu docker compose exec -T api bun run typecheck
tools/gate/run.sh cpu docker compose exec -T api bun run test ./tests
tools/gate/run.sh cpu docker compose exec -T web bun run build
tools/gate/run.sh cpu docker compose exec -T web bun run test --maxWorkers=4
tools/gate/run.sh cpu docker compose exec -T -w /webgame-by-claude/frontend api bun tools/roam-smoke.ts
tools/gate/run.sh cpu docker compose run --rm --build e2e check-game
tools/gate/run.sh gpu docker compose run --rm --build gpu check-game
tools/gate/run.sh gpu docker compose run --rm gpu check-game --gpu-errors
```

API テストと E2E はテストごとの一時 PostgreSQL データベースを使用し、終了時に破棄する。`check-game` はテスト用の API と WebSocket を同じコンテナ内で立ち上げる。`--gpu-errors` は API を無効にしたオフライン描画検査。検証結果は `.devcontainer/data/browser/` に出る。`e2e` と `gpu` は出力先を共有するので同時に実行しない。

実 GPU はホストの `/dev/dri` を `gpu` に渡す。ホストで `stat -c '%n %g' /dev/dri/card* /dev/dri/renderD*` を確認し、必要なら `VIDEO_GID`（既定 44）と `RENDER_GID`（既定 990）を合わせる。LAN の平文 HTTP は WebGPU が使えない場合がある。WebGPU の確認にはホストの localhost または HTTPS を使う。

`ubuntu-dev` で再起動後に RX 5700 XT が認識されない場合は [AGENTS.md](../../AGENTS.md) の GPU 復旧手順を参照。デバイス復帰前も通常の開発と `e2e` のソフト描画は使える。

## 5. 関連ページ

- [3D モデル制作と実 GPU 検証](./blender-and-gpu.md)
- [API と本番構成](./architecture.md)
- [デプロイとバックアップ](./operations-runbook.md)
