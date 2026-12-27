# 本番デプロイ・運用ガイド（k3s / Helm / Ansible）

[← Wiki ホームへ戻る](../README.md)

---

## 1. k3s 上で稼働するリソース一覧

チャート配置先: [charts/touge-nocturne/](../../charts/touge-nocturne/)（チャート名: `touge-nocturne`）
`cloudflared` はチャートに含めず、**k3s クラスタに別途デプロイされている `cloudflared`** から本チャートの Service（`:80` → コンテナ `:8000`）へルーティングします。

| リソース種別 | 名前（例: リリース名 `touge-nocturne`） | 役割 | ON/OFF 切替 |
|---|---|---|---|
| `Deployment` | `touge-nocturne` | モジュラモノリス本体（非 root `www-data` UID 33、nginx `:8000` + Bun / Hono と WebSocket `127.0.0.1:8080`、`replicas: 1` / `Recreate`、`tts-fetch` initContainer 付き） | 常時有効 |
| `Service` | `touge-nocturne` | ClusterIP `:80` → `targetPort: http (8000)`（クラスタ内 `cloudflared` の転送先） | 常時有効 |
| `StatefulSet` + `Service` | `touge-nocturne-db` | PostgreSQL 16（非 root UID 70、PVC `pgdata` 自動作成） | `postgresql.enabled` |
| `CronJob` | `touge-nocturne-backup` | 日次 `pg_dump` ＋ AI 窓口レポート退避（31 日ローテーション、非 root UID 33） | `backup.enabled` |
| `PersistentVolumeClaim` | `*-tts`, `*-desk`, `*-keys`, `*-backups` | 音声モデル・AI 窓口ログ・フォールバック鍵・バックアップ保存（`helm.sh/resource-policy: keep` 付き） | 各 `enabled` |
| `Secret` | `touge-nocturne-secret` | アプリ・DB・WebSocket・LLM・Authentik 秘密情報 | `secrets.existingSecret` 指定時は生成スキップ |
| `NetworkPolicy` | `touge-nocturne-*` | DB `:5432` をアプリ／バックアップ Pod のみに制限、アプリ `:8000` の通信制御 | `networkPolicy.enabled`（既定 `true`） |
| `Ingress` | `touge-nocturne` | 任意の Ingress（既定無効） | `ingress.enabled` |

---

## 2. 主要な `values.yaml` 設定項目

全項目の既定値は [charts/touge-nocturne/values.yaml](../../charts/touge-nocturne/values.yaml) を参照してください。

### 基本・ネットワーク
| キー | 既定値 | 説明 |
|---|---|---|
| `image.repository` | `ghcr.io/<owner>/touge-nocturne` | GitHub Release 時に自動設定される GHCR イメージ |
| `image.tag` | `""`（`Chart.appVersion`） | 明示指定しない限りチャート版と一致 |
| `imagePullSecrets` | `[]` | GHCR が private の場合にプル用 Secret 名を指定 |
| `realIpFrom` | `"10.42.0.0/16"` | `CF-Connecting-IP` を信頼する送信元 CIDR（k3s 既定 Pod CIDR）。`cloudflared` の Pod を含まないと全員が 1 アドレス扱いになり、API の回数制限と WebSocket の同時接続（1 アドレス 100）を全員で分け合ってしまう |
| `app.realtimeEnabled` | `true` | Bun の WebSocket 中継を有効化。旧 `app.startReverb` が明示されていればそちらを優先 |
| `app.runMigrations` | `true` | 起動時に Prisma の移行と既定ゴーストの登録を実行 |

### データベース・バックアップ・永続化
| キー | 既定値 | 説明 |
|---|---|---|
| `postgresql.enabled` | `true` | `false` にするとチャート内 DB を作らず `externalDatabase.*` へ接続 |
| `externalDatabase.host` | `""` | 外部 PostgreSQL のホスト名（`postgresql.enabled: false` 時） |
| `persistence.tts.fetchOnStartup` | `true` | initContainer で Supertonic 3 音声モデル（約 400 MB）を自動取得 |
| `backup.enabled` / `backup.schedule` | `true` / `"0 4 * * *"` | 日次バックアップ CronJob の有効化と UTC スケジュール |

### 秘密情報（`secrets.*`）

> **厳守**: 実トークン・API キー・パスワード・公開ホスト名は Git リポジトリにコミットしないでください。インフラプロジェクト側の Ansible Vault や Kubernetes `Secret` から注入します。

Ansible 等で既存の Kubernetes `Secret` を作る場合は `secrets.existingSecret: "<secret-name>"` を指定し、以下のキーを含めます：

| Secret キー | 用途 | 必須／任意 |
|---|---|---|
| `DB_PASSWORD` | PostgreSQL パスワード | 必須 |
| `REALTIME_KEY` / `REALTIME_SECRET` | WebSocket の公開キーと署名用の秘密鍵 | 固定を推奨。省略時は `keys` PVC に自動生成 |
| `LLM_API_URL` / `LLM_API_KEY` | ライバル LLM・AI 窓口ゲートウェイ | 任意（空なら内蔵セリフ／レポート送信のみ） |
| `AUTHENTIK_BASE_URL` / `AUTHENTIK_CLIENT_ID` / `AUTHENTIK_CLIENT_SECRET` / `AUTHENTIK_REDIRECT_URI` | Authentik OIDC ログイン | 任意（空なら全員ゲスト動作） |
既存 Secret の `REVERB_APP_KEY` と `REVERB_APP_SECRET`、従来の `keys.env` からも継続できる。新しい Secret には `REALTIME_KEY` と `REALTIME_SECRET` を対で設定する。旧アプリ向けの鍵を削除する前にロールバックの要件を確認する。

Secret の値は起動時に読み込まれる。外部管理の Secret を変更した場合は、`kubectl -n touge rollout restart deploy/touge-nocturne` で読み直し、正常に起動したことを確認する。

---

## 3. Ansible / 手動でのデプロイ＆アップグレード手順

インフラプロジェクトの Ansible（`kubernetes.core.helm` モジュール、または CLI）から GHCR の OCI チャートを直接指定してデプロイします。

### 旧 DB からの更新

事前に DB と窓口をバックアップし、別 DB への復元を確認する。DB・鍵・窓口の既存 PVC を継続する。開発用の `.devcontainer/data/` はクラスタに持ち込まない。

- `app.runMigrations` が有効なら、起動時に [migrate.ts](../../backend/src/migrate.ts) が DB に接続し、移行処理を直列化する。空の DB では `0001_game` から適用する。
- 旧版は街のテーブルまで移行が完了していて、ゲームの構造が一致する場合に `0001_game` を適用済みとして登録する。比較で検出された旧管理テーブルは残し、`0002_runtime` 以降を適用する。構造が合わなければ起動を止める。
- 自動移行を無効にする場合は、同じイメージ・接続設定で `bun run migrate` と `bun run seed` をメンテナンス中に実行する。

### 初回デプロイ / バージョンアップ（`helm upgrade --install`）

```bash
# private パッケージの場合のみ事前に GHCR ログイン
# echo "$GHCR_TOKEN" | helm registry login ghcr.io --username <github-user> --password-stdin

helm upgrade --install touge-nocturne oci://ghcr.io/<owner>/charts/touge-nocturne \
  --version <X.Y.Z> \
  --namespace touge --create-namespace \
  -f values-prod.yaml
```

### k3s 側 `cloudflared` の転送先設定

クラスタ上の `cloudflared` の ingress ルール（または Cloudflare Dashboard の Public Hostname）で、対象ホストの Service URL を以下に向けます：

```text
http://touge-nocturne.touge.svc.cluster.local:80
```

### 非 root 実行・セキュリティ・既存環境からのアップグレード注意点

- **非 root コンテナ（`www-data` UID/GID 33）とポート `8000`**: アプリコンテナは UID/GID `33` で動作し、nginx は非特権ポート `8000` で待ち受けます。Service は引き続き `:80` → `targetPort: http (8000)` を受けるため、`cloudflared` 側の転送先 URL（`http://touge-nocturne.touge.svc.cluster.local:80`）の変更は不要です。
- **既存 PVC の権限移行（`fsGroup: 33` + `OnRootMismatch`）**: 旧 root 実行バージョンからアップグレードしても、`podSecurityContext` の `fsGroup: 33` + `fsGroupChangePolicy: OnRootMismatch` により、`tts` / `desk` / `keys` / `backups` PVC は自動的にグループ `33` で書き込み可能になります（PostgreSQL は UID/GID `70`・`fsGroup: 70` + `OnRootMismatch`）。ただし `fsGroup` は `hostPath` 型のボリューム（k3s の local-path が作るもの。型は `kubectl get pv -o yaml` で見える）には効きません。その場合に困るのは root しか読めない `keys.env` だけで、起動スクリプトが脇へよけて新しい鍵を 1 回だけ作ります（鍵を Secret に書いていない環境では、全員が 1 回ログインし直しになる）。今の鍵を残すなら、**上げる前に**旧 Pod で `kubectl -n touge exec deploy/touge-nocturne -- chown 33:33 /var/lib/touge/keys.env` を実行します。
- **ヘルスチェック分離**: `livenessProbe` は DB 非依存の `/up`（Bun + nginx のみ確認）に変更したため、DB の一時停止でアプリ Pod や Reverb 対戦ルームが連鎖再起動しにくくなっています（`startupProbe` / `readinessProbe` は引き続き DB 疎通込みの `/api/health`）。
- **NetworkPolicy（`networkPolicy.enabled`）**: 既定で有効化され、PostgreSQL `:5432` への接続をアプリ・バックアップ Pod のみに制限します。Authentik や LLM ゲートウェイをクラスタ内・LAN 内の独自ポートで運用している場合は、`values.yaml` の `networkPolicy` 設定で許可範囲を確認してください。

### デプロイ後の動作確認チェックリスト

```bash
# 1. ロールアウト完了確認
kubectl -n touge rollout status deploy/touge-nocturne

# 2. ヘルス・バージョン・車種数・ランキング疎通確認（Pod 内の nginx は :8000）
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1:8000/api/health
kubectl -n touge exec deploy/touge-nocturne -- bun -e '
  const c = await (await fetch("http://127.0.0.1:8000/api/content")).json()
  console.log(c.version, Object.keys(c.tracks).length, Object.keys(c.cars).length, c.realtime.enabled)'
kubectl -n touge exec deploy/touge-nocturne -- curl -sf -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8000/api/tracks/oboro-downhill/leaderboard

# 3. LLM ゲートウェイ疎通確認（設定している場合）
kubectl -n touge exec deploy/touge-nocturne -- bun run llm:check
```

公開側ブラウザでも、新バンドルの読み込み・走行・オンライン部屋作成・（設定時）Authentik ログインを確認します。

---

## 4. 日次バックアップとリストア運用

### 手動で即時バックアップを実行する

```bash
kubectl -n touge create job --from=cronjob/touge-nocturne-backup manual-backup-$(date +%Y%m%d%H%M)
kubectl -n touge logs job/manual-backup-<timestamp>
```

### バックアップ一覧確認・リストア

退避内容の確認と復元は [運用ランブック](./operations-runbook.md) のケース E に従う。バックアップ用 PVC はアプリ本体にマウントされていない。

### AI 窓口レポートの閲覧

```bash
kubectl -n touge exec deploy/touge-nocturne -- bun run desk:reports
```

---

## 5. トラブルシューティング

| 症状 | 確認ポイント |
|---|---|
| オンライン対戦が繋がらない | `app.realtimeEnabled`、`REALTIME_KEY` と `REALTIME_SECRET` の保持、`/app/` の Upgrade 転送、`/api/content` の `realtime.enabled` を確認する。 |
| ライバルの音声が鳴らずテキストのみになる | `tts-fetch` initContainer のログ（`kubectl -n touge logs deploy/touge-nocturne -c tts-fetch`）を確認。`/tts/supertonic-3/onnx/tts.json` が 200 で返れば正常。 |
| レート制限や WebSocket の同時接続の上限で、全プレイヤーが同一 IP 扱いになる | `realIpFrom` が k3s の `cloudflared` Pod の IP レンジ（既定 `10.42.0.0/16`）をカバーしているか確認。 |
| `ImagePullBackOff` になる | GHCR のパッケージ可視性（public / private）および `imagePullSecrets` の設定を確認。 |

---

## 6. 関連ページ

- [システム構成・モジュラモノリス設計](./architecture.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
