# TOUGE NOCTURNE Helm チャート（k3s 本番用）

TOUGE NOCTURNE（朧峠）を k3s クラスタへ **モジュラモノリス（1 Pod 1 コンテナ）** としてデプロイするための Helm チャートです。
外部公開用の `cloudflared` は本チャートに含めず、クラスタに別途配備された `cloudflared` から本チャートの Service へ接続する前提です。

- 本番運用・障害対応の詳細マニュアル: [docs/wiki/operations-runbook.md](../docs/wiki/operations-runbook.md)
- 移行手順・アーキテクチャ解説: [docs/wiki/deploy-k3s-helm.md](../docs/wiki/deploy-k3s-helm.md)

---

## 1. チャートに含まれるリソース

| リソース | 用途 | 切替フラグ |
|---|---|---|
| `Deployment` (`touge-nocturne`) | アプリ本体（nginx + 静的配信 + PHP-FPM 8.3 + Laravel Reverb、`replicas: 1`, `Recreate`）＋初回のみ `tts-fetch` initContainer | 常時作成 |
| `Service` (`touge-nocturne`) | ClusterIP `:80`（クラスタ内 `cloudflared` の転送先） | 常時作成 |
| `StatefulSet` + `Service` (`*-db`) | PostgreSQL 16 + PVC (`pgdata`) | `postgresql.enabled`（既定 `true`） |
| `CronJob` (`*-backup`) | 日次 `pg_dump` + AI 窓口レポート退避（31 日ローテーション） | `backup.enabled`（既定 `true`） |
| `PersistentVolumeClaim` | `tts` / `desk` / `keys` / `backups` | 各 `enabled` |
| `Secret` (`*-secret`) | アプリ・DB・Reverb・LLM・Authentik 秘密情報 | `secrets.existingSecret` 指定時は作成しない |
| `Ingress` | 任意の Ingress | `ingress.enabled`（既定 `false`） |

---

## 2. クイックスタート（CLI / Ansible）

### Step 1: 本番用 values と Secret を準備

1. [values.example.yaml](./values.example.yaml) をインフラリポジトリ側へ `values-prod.yaml` としてコピーして編集します（実トークンや鍵は Git に入れず、Ansible Vault や Kubernetes `Secret` 経由で注入してください）。
2. 既存 Secret を使う場合（`secrets.existingSecret: touge-nocturne-secrets`）は、事前に Namespace へ Secret を作成します：

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: touge-nocturne-secrets
  namespace: touge
type: Opaque
stringData:
  DB_PASSWORD: "<strong-db-password>"
  # 以下 3 つを固定しておくと再デプロイ後もオンライン部屋やセッションが途切れません
  APP_KEY: "base64:<openssl rand -base64 32>"
  REVERB_APP_KEY: "<openssl rand -hex 16>"
  REVERB_APP_SECRET: "<openssl rand -hex 32>"
  # 任意: ライバル LLM / AI 窓口（空なら内蔵セリフ・レポート送信のみで動作）
  LLM_API_URL: ""
  LLM_API_KEY: ""
  # 任意: Authentik OIDC（空なら全員ゲスト動作）
  AUTHENTIK_BASE_URL: ""
  AUTHENTIK_CLIENT_ID: ""
  AUTHENTIK_CLIENT_SECRET: ""
  AUTHENTIK_REDIRECT_URI: ""
```

3. GHCR パッケージが private の場合は、プル用 Secret も作成して `imagePullSecrets` に指定します：

```bash
kubectl -n touge create secret docker-registry ghcr-pull-secret \
  --docker-server=ghcr.io \
  --docker-username=<github-username> \
  --docker-password=<ghcr-read-packages-pat>
```

### Step 2: Helm でデプロイ / アップグレード

#### CLI で実行する場合

```bash
# private レジストリの場合のみ先にログイン
# echo "$GHCR_TOKEN" | helm registry login ghcr.io --username <github-username> --password-stdin

helm upgrade --install touge-nocturne oci://ghcr.io/<owner>/charts/touge-nocturne \
  --version <X.Y.Z> \
  --namespace touge --create-namespace \
  -f values-prod.yaml
```

#### Ansible（`kubernetes.core.helm`）で実行する場合の例

```yaml
- name: Deploy / upgrade TOUGE NOCTURNE on k3s
  kubernetes.core.helm:
    name: touge-nocturne
    chart_ref: "oci://ghcr.io/{{ ghcr_owner }}/charts/touge-nocturne"
    chart_version: "{{ touge_version }}"
    release_namespace: touge
    create_namespace: true
    values_files:
      - "{{ playbook_dir }}/files/touge-values-prod.yaml"
    wait: true
    wait_timeout: 5m
```

### Step 3: k3s 側の `cloudflared` 転送先を設定

クラスタに別途デプロイされている `cloudflared`（または Cloudflare Dashboard の Public Hostname）で、サービス URL を以下へ向けます：

```text
http://touge-nocturne.touge.svc.cluster.local:80
```

> **実 IP 復元**: `nginx` は `realIpFrom`（既定 `10.42.0.0/16`）からのリクエストに対して `CF-Connecting-IP` を訪問者 IP として復元します。k3s の Pod CIDR をカスタマイズしている場合は `realIpFrom` を合わせてください。

---

## 3. デプロイ後の確認＆ロールバック

```bash
# ロールアウト完了確認
kubectl -n touge rollout status deploy/touge-nocturne

# ヘルス・バージョン・ランキング疎通確認
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1/api/health
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1/api/content | head -c 300
kubectl -n touge exec deploy/touge-nocturne -- curl -sf -o /dev/null -w "%{http_code}\n" http://127.0.0.1/api/tracks/oboro-downhill/leaderboard

# LLM ゲートウェイ確認（設定している場合）
kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan llm:check
```

問題が出た場合は即座に直前のリビジョンへ戻せます：

```bash
helm -n touge history touge-nocturne
helm -n touge rollback touge-nocturne <REVISION>
```

---

## 4. 主要パラメータ一覧（`values.yaml`）

| パラメータ | 既定値 | 説明 |
|---|---|---|
| `image.repository` | `ghcr.io/<owner>/touge-nocturne` | Release CI 時に自動で実 GHCR パスへ設定 |
| `image.tag` | `""` | 空なら `Chart.appVersion` を使用 |
| `imagePullSecrets` | `[]` | private GHCR 利用時のプル Secret |
| `service.type` / `service.port` | `ClusterIP` / `80` | アプリ Service 設定 |
| `ingress.enabled` | `false` | Ingress を使う場合のみ `true` |
| `realIpFrom` | `"10.42.0.0/16"` | `CF-Connecting-IP` を信頼する CIDR |
| `app.url` | `"http://localhost"` | 公開 URL（`https://...`） |
| `app.startReverb` | `true` | オンライン対戦 WebSocket サーバー起動 |
| `app.deskEnabled` | `true` | About → AI 窓口の有効化 |
| `secrets.existingSecret` | `""` | 既存 Secret 名（指定時はチャート側 Secret 未作成） |
| `persistence.storageClass` | `""` | 全 PVC 共通の StorageClass（空なら k3s 既定） |
| `persistence.tts.fetchOnStartup` | `true` | 初回起動時に Supertonic 3（約 400 MB）を自動取得 |
| `postgresql.enabled` | `true` | 同梱 PostgreSQL 16 の有効化（外部 DB なら `false`） |
| `externalDatabase.*` | — | `postgresql.enabled: false` 時の接続先 |
| `backup.enabled` / `backup.schedule` | `true` / `"0 4 * * *"` | 日次バックアップ CronJob の設定 |
