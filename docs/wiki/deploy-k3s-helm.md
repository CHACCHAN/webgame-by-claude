# 本番デプロイ・運用ガイド（k3s / Helm / Ansible）

[← Wiki ホームへ戻る](../README.md)

---

## 1. k3s 上で稼働するリソース一覧

チャート配置先: [charts/touge-nocturne/](../../charts/touge-nocturne/)（チャート名: `touge-nocturne`）
`cloudflared` はチャートに含めず、**k3s クラスタに別途デプロイされている `cloudflared`** から本チャートの Service（`:80` → コンテナ `:8000`）へルーティングします。

| リソース種別 | 名前（例: リリース名 `touge-nocturne`） | 役割 | ON/OFF 切替 |
|---|---|---|---|
| `Deployment` | `touge-nocturne` | モジュラモノリス本体（非 root `www-data` UID 33、nginx `:8000` + PHP-FPM 8.3 + Reverb、`replicas: 1` / `Recreate`、`tts-fetch` initContainer 付き） | 常時有効 |
| `Service` | `touge-nocturne` | ClusterIP `:80` → `targetPort: http (8000)`（クラスタ内 `cloudflared` の転送先） | 常時有効 |
| `StatefulSet` + `Service` | `touge-nocturne-db` | PostgreSQL 16（非 root UID 70、PVC `pgdata` 自動作成） | `postgresql.enabled` |
| `CronJob` | `touge-nocturne-backup` | 日次 `pg_dump` ＋ AI 窓口レポート退避（31 日ローテーション、非 root UID 33） | `backup.enabled` |
| `PersistentVolumeClaim` | `*-tts`, `*-desk`, `*-keys`, `*-backups` | 音声モデル・AI 窓口ログ・フォールバック鍵・バックアップ保存（`helm.sh/resource-policy: keep` 付き） | 各 `enabled` |
| `Secret` | `touge-nocturne-secret` | アプリ・DB・Reverb・LLM・Authentik 秘密情報 | `secrets.existingSecret` 指定時は生成スキップ |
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
| `app.url` | `"http://localhost"` | 本番公開 URL（Authentik コールバックやリンク生成に使用） |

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
| `APP_KEY` | Laravel 暗号鍵（`base64:...`） | 推奨（空なら `keys` PVC に自動生成） |
| `REVERB_APP_KEY` / `REVERB_APP_SECRET` | Reverb WebSocket 鍵 | 推奨（固定すると再デプロイ後も部屋が再接続） |
| `LLM_API_URL` / `LLM_API_KEY` | ライバル LLM・AI 窓口ゲートウェイ | 任意（空なら内蔵セリフ／レポート送信のみ） |
| `AUTHENTIK_BASE_URL` / `AUTHENTIK_CLIENT_ID` / `AUTHENTIK_CLIENT_SECRET` / `AUTHENTIK_REDIRECT_URI` | Authentik OIDC ログイン | 任意（空なら全員ゲスト動作） |
| `REVERB_MEMORY_LIMIT` | 中継（Reverb）のメモリの上限。既定 `512M` | 任意 |
| `REVERB_APP_RATE_LIMITING_ENABLED` / `REVERB_APP_RATE_LIMIT_MAX_ATTEMPTS` / `REVERB_APP_RATE_LIMIT_DECAY_SECONDS` / `REVERB_APP_RATE_LIMIT_TERMINATE` | 中継のメッセージ数の上限（値は `docs/HANDOVER.md` §3。既定は上限なし） | 任意 |

Secret の値は起動時に読み込まれるので、変えたあとは `kubectl -n touge rollout restart deploy/touge-nocturne` が要ります。表の最後の 2 行の名前は `values.yaml` にはなく、Secret に足すとそのまま環境変数になります（`envFrom`）。

---

## 3. Ansible / 手動でのデプロイ＆アップグレード手順

インフラプロジェクトの Ansible（`kubernetes.core.helm` モジュール、または CLI）から GHCR の OCI チャートを直接指定してデプロイします。

### 初回デプロイ / バージョンアップ（`helm upgrade --install`）

```bash
# private パッケージの場合のみ事前に GHCR ログイン
# echo "$GHCR_TOKEN" | helm registry login ghcr.io --username <github-user> --password-stdin

helm upgrade --install touge-nocturne oci://ghcr.io/<owner>/charts/touge-nocturne \
  --version 3.4.0 \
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
- **ヘルスチェック分離**: `livenessProbe` は DB 非依存の `/up`（PHP-FPM + nginx のみ確認）に変更したため、DB の一時停止でアプリ Pod や Reverb 対戦ルームが連鎖再起動しにくくなっています（`startupProbe` / `readinessProbe` は引き続き DB 疎通込みの `/api/health`）。
- **NetworkPolicy（`networkPolicy.enabled`）**: 既定で有効化され、PostgreSQL `:5432` への接続をアプリ・バックアップ Pod のみに制限します。Authentik や LLM ゲートウェイをクラスタ内・LAN 内の独自ポートで運用している場合は、`values.yaml` の `networkPolicy` 設定で許可範囲を確認してください。

### デプロイ後の動作確認チェックリスト

```bash
# 1. ロールアウト完了確認
kubectl -n touge rollout status deploy/touge-nocturne

# 2. ヘルス・バージョン・車種数・ランキング疎通確認（Pod 内の nginx は :8000）
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1:8000/api/health
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1:8000/api/content | head -c 300
kubectl -n touge exec deploy/touge-nocturne -- curl -sf -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8000/api/tracks/oboro-downhill/leaderboard

# 3. LLM ゲートウェイ疎通確認（設定している場合）
kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan llm:check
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

```bash
# バックアップ PVC 内のファイル確認（一時確認または CronJob 経由）
# 復元手順（アプリを一時停止 → SQL 流し込み → アプリ再開）
kubectl -n touge scale deploy/touge-nocturne --replicas=0
# （バックアップファイル touge-dayNN.sql.gz を手元または Pod から psql へ投入）
gzip -dc touge-dayNN.sql.gz | kubectl -n touge exec -i sts/touge-nocturne-db -- psql -U touge -d touge -v ON_ERROR_STOP=1 -q
kubectl -n touge scale deploy/touge-nocturne --replicas=1
```

### AI 窓口レポートの閲覧

```bash
kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan desk:reports
```

---

## 5. トラブルシューティング

| 症状 | 確認ポイント |
|---|---|
| オンライン対戦が繋がらない／再デプロイ後に切れる | `REVERB_APP_KEY` / `REVERB_APP_SECRET` が Secret に固定されているか、`replicas: 1` になっているか、`kubectl logs deploy/touge-nocturne` で Reverb のログを確認。 |
| ライバルの音声が鳴らずテキストのみになる | `tts-fetch` initContainer のログ（`kubectl -n touge logs deploy/touge-nocturne -c tts-fetch`）を確認。`/tts/supertonic-3/onnx/tts.json` が 200 で返れば正常。 |
| レート制限や WebSocket の同時接続の上限で、全プレイヤーが同一 IP 扱いになる | `realIpFrom` が k3s の `cloudflared` Pod の IP レンジ（既定 `10.42.0.0/16`）をカバーしているか確認。 |
| `ImagePullBackOff` になる | GHCR のパッケージ可視性（public / private）および `imagePullSecrets` の設定を確認。 |

---

## 6. 関連ページ

- [システム構成・モジュラモノリス設計](./architecture.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
