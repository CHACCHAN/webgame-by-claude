# 開発環境（DevContainer・GPU・ホスト IP プレイ）

[← Wiki ホームへ戻る](../README.md)

---

## 1. DevContainer の構成

開発作業は `.devcontainer/` の VS Code DevContainer 内で完結します。名前付き Docker ボリュームは使用せず、永続データはすべて `.devcontainer/data/` へバインドします（`.gitignore` 除外済み）。

| 項目 | 設定値 | 定義箇所 |
|---|---|---|
| ベースイメージ | `mcr.microsoft.com/devcontainers/base:2-trixie`（Debian 13 / trixie） | [.devcontainer/Dockerfile](../../.devcontainer/Dockerfile) |
| DevContainer Features | `agents` (`v2.0.0`) / `my-assets` (`v1.0.8`)（SHA-256 を `devcontainer-lock.json` で固定） | [.devcontainer/devcontainer.json](../../.devcontainer/devcontainer.json) |
| コンテナ内ユーザー | `vscode`（UID/GID `1000`、`video` (44) / `render` (`990`) 所属） | [.devcontainer/Dockerfile](../../.devcontainer/Dockerfile) |
| ワークスペースパス | `/webgame-by-claude`（ホストのプロジェクトディレクトリ名と一致） | [.devcontainer/devcontainer.json](../../.devcontainer/devcontainer.json) |
| 開発用 DB | `postgres:16-alpine`（`.devcontainer/data/postgres` バインド） | [.devcontainer/compose.yaml](../../.devcontainer/compose.yaml) |
| ホスト公開ポート | `${DEV_VITE_PORT:-5174}:5173`（ホスト IP 直接プレイ用） | [.devcontainer/compose.yaml](../../.devcontainer/compose.yaml) |

### プリインストール済みツール一覧

| ツール | バージョン／内容 | 用途 |
|---|---|---|
| Node.js / npm | `26.x`（`agents` feature v2.0.0、`/opt/node/bin/node`） | Vite / Vitest / TypeScript / `tsx` / `glTF-Transform` |
| PHP / Composer | PHP `8.4`（Laravel 13 用全拡張）/ Composer 2 | Laravel API・Reverb・PHPUnit テスト |
| Blender | `5.2.3 LTS`（`agents` feature、`BLENDER=/opt/blender/blender`） | 自作 3D モデル生成・Cycles PBR ベイク・GLB 出力 |
| AMD GPU ドライバ | Mesa（`mesa-vulkan-drivers` RADV / OpenGL / `vulkan-tools`） | 実 GPU での WebGPU / WebGL 2 描画・計測 |
| Playwright + Chromium | `agents` feature の `@playwright/cli` 同梱 `playwright-core`（`PW_MODULE=/opt/node/lib/node_modules/@playwright/cli/node_modules/playwright-core`）+ Chromium（`postCreateCommand.sh` が `/opt/chrome/chrome` へ動的シンボリックリンクを作成、`CHROME=/opt/chrome/chrome`） | `gpu-errors.cjs` / `shots.cjs` / `perf-frame.cjs` 等 |
| Python 3 + フォント | システム `/usr/bin/python3` に apt 導入の `python3-pil` / `python3-numpy` / `python3-opencv`（`python3 -I` 隔離モード対応）+ Noto Sans CJK / DejaVu / Liberation（`agents` feature の uv `python3` も併存） | 鉄道 LED・車体デカール・看板テクスチャ生成・写真合わせ（`tools/blender/**/fitdata`） |
| その他 | `postgresql-client`, `ffmpeg`, `jq`, `ripgrep`, `git` | DB 操作・コース動画エンコード・日常開発 |

> **ランタイム版の差異（開発 vs 本番/CI）**: DevContainer は Debian 13 + `agents` feature v2.0.0 のため **PHP 8.4 / Node 26** で動作します。一方、本番コンテナ（Ubuntu 24.04 + `node:24-bookworm-slim`）と GitHub Actions CI は **PHP 8.3 / Node 24** です。PHP 8.4 専用構文や Node 26 専用 API は使わず、CI（PHP 8.3 / Node 24）での通過を正としてください。
> **ロックファイル注意**: `devcontainer.json` の feature 参照（`:latest`）は [.devcontainer/devcontainer-lock.json](../../.devcontainer/devcontainer-lock.json) のキーと一致させる必要があります（feature を更新するときは Dev Containers CLI でロックファイルを再生成してください）。

---

### 撮影・性能計測のブラウザー

`frontend/tools/browser.cjs` を撮影、性能計測、音の収録で共用する。通常は Compose の `PW_MODULE` と `CHROME` を使う。
別のシェルで環境変数が渡らない場合はフロントエンドの Playwright、実行中の Node に入っている
`@playwright/cli` の `playwright-core`、E2E 用の Playwright の順に探す。`/opt/chrome/chrome` のリンクがない場合も
既存の Google Chrome または Playwright の Chromium が使える。ブラウザーを追加インストールする処理はない。
使う実行ファイルは次のコマンドで確認できる。

```sh
cd frontend
node -p "require('./tools/browser.cjs').executablePath"
```

パスの解決と実 GPU の利用は別に確認する。`WEBGPU=1` を付けて `tools/shots.cjs` を実行し、ログか出力先の
`index.json` で描画方式とアダプター名を見る。`QUERY='?webgl=1'` で同じ場面の WebGL 2 も確認できる。

## 2. GPU パススルー（`/dev/dri`・`/dev/kfd`）

[.devcontainer/compose.yaml](../../.devcontainer/compose.yaml) でホスト GPU デバイスをバインドしています：

```yaml
devices:
  - /dev/dri:/dev/dri   # Vulkan (RADV) / WebGPU / OpenGL / Blender EEVEE
  - /dev/kfd:/dev/kfd   # AMD ROCm / KFD コンピュート
group_add:
  - video
  - "${RENDER_GID:-990}"
shm_size: "2gb"
security_opt:
  - seccomp:unconfined
  - apparmor:unconfined
```

- **グループ権限**: `ubuntu-dev` ホストでは `/dev/dri/renderD*` と `/dev/kfd` が `render` グループ（GID `990`）のため、`RENDER_GID` の既定を `990` にしています。別マシンで GID が異なる場合は `getent group render` で確認し、環境変数 `RENDER_GID=<gid>` で上書きしてください。
- **`/dev/shm` とサンドボックス**: ヘッドレス Chrome（WebGPU / Playwright）がデフォルト 64 MB の `/dev/shm` でクラッシュしないよう `shm_size: "2gb"` を割り当て、コンテナ内での Chrome サンドボックス用に `seccomp:unconfined` / `apparmor:unconfined` を指定しています。

### トラブルシューティング: `ubuntu-dev` で `/dev/dri` が不在の場合

`ubuntu-dev`（Proxmox VM 上の RX 5700 XT / Navi 10 パススルー）は、VM の通常 `reboot`（またはシャットダウンから約 30 秒以内の再起動）後に `amdgpu` の初期化に失敗し `/dev/dri` が消える既知現象があります（詳細は [AGENTS.md](../../AGENTS.md)）。

1. **実 GPU を復帰させる（推奨）**: Proxmox 側から VM を **完全にシャットダウンして 3 分以上待機** してから起動すると `/dev/dri` が復帰します。
2. **復帰前に一時的に DevContainer を開く場合**: [.devcontainer/compose.yaml](../../.devcontainer/compose.yaml) の `- /dev/dri:/dev/dri` を一時コメントアウトしてください（コンテナは起動し、ソフト描画フォールバックで動作します）。

---

## 3. DevContainer の起動とホスト IP 直接プレイ

1. VS Code でリポジトリを開き、`Dev Containers: Reopen in Container` を実行します。
2. 初回起動時に [.devcontainer/postCreateCommand.sh](../../.devcontainer/postCreateCommand.sh) が自動で以下を行います：
   - `git safe.directory` に `/webgame-by-claude` を登録（`compose.yaml` の `GIT_CONFIG_*` 環境変数でも設定済み）
   - Playwright の Chromium 実行ファイルパスを動的解決し、固定パス `/opt/chrome/chrome` へシンボリックリンクを作成（Playwright 更新時のリビジョン番号変更に自動追従）
   - 未導入なら `frontend/node_modules`（`npm ci`）および `backend/vendor`（`composer install`）を並列インストール
   - 各ツールバージョン・`/usr/bin/python3 -I`（PIL/numpy/cv2）チェックおよび `/dev/dri`・`/dev/kfd` の状態を表示
3. コンテナ内でバックエンド・Reverb・フロントエンドを起動します：

```bash
# ターミナル 1: Laravel API（開発用 DB `db:5432` を使用）
cd /webgame-by-claude/backend
php artisan migrate --force && php artisan db:seed --force
php artisan serve --host=127.0.0.1 --port=8000

# ターミナル 2: Laravel Reverb（オンライン対戦を使う場合）
cd /webgame-by-claude/backend
php artisan reverb:start --host=127.0.0.1 --port=8080

# ターミナル 3: Vite 開発サーバー（HMR）
cd /webgame-by-claude/frontend
npm run dev
```

4. ブラウザから **`http://<ホストIP>:5174`** を開いてプレイできます。
   - Vite が `/api` → `API_PROXY`（`127.0.0.1:8000`）、`/app` → `REVERB_PROXY`（`127.0.0.1:8080`）へ自動プロキシするため、**公開ポートはこの 1 つだけ**で API・オンライン対戦まで完結します。
   - 既定のホストポート `5174` は、ホスト上の他コンテナの `:5173` との衝突を避けるためのものです。`:5173` が空いていれば `DEV_VITE_PORT=5173` で変更できます。

> **WebGPU の注意点（Secure Context）**:
> ブラウザ仕様上、`navigator.gpu`（WebGPU）は `https://` または `http://localhost` でのみ有効です。`http://<ホストIP>:5174` の平文 HTTP では自動的に **WebGL 2** へフォールバックして動作します。ホスト IP 経由でも WebGPU を有効にしたい場合は、Chrome の `chrome://flags/#unsafely-treat-insecure-origin-as-secure` に `http://<ホストIP>:5174` を追加するか、VS Code ポートフォワード経由の `http://localhost:5173` を利用してください。

---

## 4. よく使う開発コマンド（コンテナ内）

リポジトリルートの `Makefile`（`make help` で一覧表示：`make check` / `make test` / `make build` / `make dev-backend` / `make dev-reverb` / `make dev-frontend`）からも実行できます。

```bash
# フロントエンド: 型チェック・単体テスト・本番ビルド
cd /webgame-by-claude/frontend
npx tsc -b
npx vitest run
npm run build

# ビルド結果のオフライン確認（必ずダミー API_PROXY を付けて本番送信を防ぐ）
API_PROXY=http://127.0.0.1:9 npx vite preview --host 127.0.0.1 --port 4173

# バックエンド: 単体テスト（SQLite in-memory）
cd /webgame-by-claude/backend
APP_ENV=testing APP_KEY=base64:dGVzdGluZ2tleXRlc3RpbmdrZXl0ZXN0aW5na2V5MTI= DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test

# ヘッドレス走行シミュレーション（Node 上で Rapier 物理を実行）
cd /webgame-by-claude/frontend
npx tsx tools/sim-run.ts
npx tsx tools/handling-feel.ts
```

---

## 5. 関連ページ

- [3D モデル制作（Blender）と実 GPU 検証](./blender-and-gpu.md)
- [システム構成・モジュラモノリス設計](./architecture.md)
- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
