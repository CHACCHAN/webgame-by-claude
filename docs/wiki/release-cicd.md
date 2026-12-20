# リリース手順と CI/CD（GitHub Actions → GHCR）

[← Wiki ホームへ戻る](../README.md)

---

## 1. リリース全体フロー

```mermaid
flowchart LR
  Dev["開発・検証<br/>(DevContainer / 実 GPU)"]
  Bump["バージョン更新<br/>(package.json / game.php / Chart.yaml)"]
  Push["GitHub へ Push &<br/>GitHub Release 公開 (vX.Y.Z)"]
  CI["GitHub Actions<br/>test-frontend & test-backend"]
  IMG["GHCR へ Image Push<br/>ghcr.io/<owner>/touge-nocturne:X.Y.Z"]
  HELM["GHCR OCI へ Helm Push<br/>oci://ghcr.io/<owner>/charts/touge-nocturne:X.Y.Z"]
  ANS["手動 Ansible 実行<br/>helm upgrade --install --version X.Y.Z"]
  K3S["k3s 本番稼働＆確認"]

  Dev --> Bump --> Push --> CI --> IMG --> HELM --> ANS --> K3S
```

---

## 2. バージョン更新箇所チェックリスト

本プロジェクトでは **`frontend/package.json` の `version` を唯一の正（Single Source of Truth）** としています。
CI/CD（GHCR イメージタグ・Helm チャートの `version` / `appVersion` / `image.tag`）およびコンテナ内バックエンドの `GAME_VERSION` はすべて `frontend/package.json` から自動取得されます。

| ファイル | 更新箇所 |
|---|---|
| [frontend/package.json](../../frontend/package.json) | `"version"`（**必須・ここを上げればイメージ・Helm・アプリ表示が自動連動**） |
| [frontend/package-lock.json](../../frontend/package-lock.json) | `npm install --package-lock-only` で同期 |
| [backend/config/game.php](../../backend/config/game.php) | ローカル開発時の既定値 `'version'`（本番コンテナでは `package.json` から自動上書き） |
| [charts/touge-nocturne/Chart.yaml](../../charts/touge-nocturne/Chart.yaml) | リポジトリ上の既定値（Release CI パッケージ時に `package.json` の版で自動上書き） |

---

## 3. リリース前のローカル検証

1. **フロントエンド**
   ```bash
   cd /webgame-by-claude/frontend
   npx tsc -b && npx vitest run && npm run build
   ```
2. **バックエンド**
   ```bash
   cd /webgame-by-claude/backend
   APP_ENV=testing APP_KEY=base64:dGVzdGluZ2tleXRlc3RpbmdrZXl0ZXN0aW5na2V5MTI= DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test
   ```
3. **実 GPU 検証**（描画・モデル・UI 変更時は必須）
   - `API_PROXY=http://127.0.0.1:9 npx vite preview --host 127.0.0.1 --port 4173` 上で `OUT=/tmp/gpu node tools/gpu-errors.cjs`（描画変更時は WebGPU ×3 ＋ `QUERY='?webgl=1'`）を実行し、レース画像を 1 枚以上目視確認。
4. **Helm チャート変更時**
   - `helm lint charts/touge-nocturne/` および `helm template touge-nocturne charts/touge-nocturne/` でエラーがないことを確認。
5. **コミット時の禁止事項**
   - `git add -A` は使わない（`.claude/`, `.env`, `frontend/tsconfig.tsbuildinfo` を追跡しない）。
   - `.env` の鍵・トークン・公開ホスト名・メンバー名をコード・コミット・ドキュメントに書かない。

---

## 4. GitHub Actions ワークフロー

### CI（`.github/workflows/ci.yml`）
定義ファイル: [.github/workflows/ci.yml](../../.github/workflows/ci.yml)

- **トリガー**: `push`（`main`）・`pull_request`（`main`）・手動 `workflow_dispatch`
- **ジョブ（並列実行）**:
  1. **`frontend`**: Node 24 で `npm ci` → `npx tsc -b` → `npx vitest run` → `npm run build`
  2. **`backend`**: PHP 8.3 で `composer install`（キャッシュ有効）→ `php artisan test`（SQLite in-memory）
  3. **`helm`**: `helm lint`＆`helm template`（`charts/touge-nocturne/`、既定 `values.yaml` および `values.example.yaml`）

### Release（`.github/workflows/release.yml`）
定義ファイル: [.github/workflows/release.yml](../../.github/workflows/release.yml)

### トリガー
- **自動**: GitHub で Release を公開したとき（`release: types: [published]`）
- **手動**: GitHub Actions タブの `workflow_dispatch`
- 公開バージョンは **`frontend/package.json` の `version`** から取得します（Release タグと `package.json` が食い違う場合は誤上書きを防ぐためエラー終了します）。`packages: write` 権限は `publish` ジョブのみに限定しています。

### 実行ジョブ
1. **`test-frontend`**: Node 24 で `npm ci` → `npx tsc -b` → `npx vitest run`
2. **`test-backend`**: PHP 8.3 で `composer install` → `php artisan test`（SQLite in-memory）
3. **`publish`**（上記 2 ジョブ通過後に実行）:
   - `frontend/package.json` から `<version>` を取得・タグ照合し、イメージ Push 前に `charts/touge-nocturne/` の `helm lint`＆`helm template` を検証
   - `Dockerfile` から非 root 統合モジュラモノリスイメージをビルド（Buildx GHA キャッシュ有効）し、GHCR へ Push：
     - `ghcr.io/<owner>/touge-nocturne:<version>`
     - `ghcr.io/<owner>/touge-nocturne:latest`
   - `charts/touge-nocturne/values.yaml` の `image.repository` と `image.tag` を実 GHCR パス＆`<version>` へ設定し、`helm lint` → `helm package --version <version> --app-version <version>` → `helm push` で OCI 登録：
     - `oci://ghcr.io/<owner>/charts/touge-nocturne:<version>`
   - Actions の Step Summary に、そのまま Ansible / 手動で使える `helm upgrade --install` コマンドを出力します。

---

## 5. リリース後の反映手順（Ansible）

1. GitHub Actions の `Release (GHCR Image & Helm OCI Chart)` が緑になったことを確認。
2. インフラプロジェクトの Ansible でチャートバージョンを `<version>` に上げて `helm upgrade --install` を実行。
3. [本番デプロイ・運用ガイド](./deploy-k3s-helm.md#デプロイ後の動作確認チェックリスト) の確認（`/api/health`, `/api/content`, `leaderboard`, `llm:check`, 公開画面のバンドル確認）を行う。

---

## 6. 関連ページ

- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
- [システム構成・モジュラモノリス設計](./architecture.md)
- [3D モデル制作（Blender）と実 GPU 検証](./blender-and-gpu.md)
