# TOUGE NOCTURNE Helm チャート（k3s 本番用）

TOUGE NOCTURNE（朧峠）を k3s クラスタへ **モジュラモノリス（1 Pod 1 コンテナ、非 root `www-data` UID/GID 33）** としてデプロイするための Helm チャートです（配置先: `charts/touge-nocturne/`）。
外部公開用の `cloudflared` は本チャートに含めず、クラスタに別途配備された `cloudflared` から本チャートの Service（`:80` → コンテナ `:8000`）へ接続する前提です。

- 本番運用・障害対応の詳細マニュアル: [docs/wiki/operations-runbook.md](../../docs/wiki/operations-runbook.md)
- 移行手順・アーキテクチャ解説: [docs/wiki/deploy-k3s-helm.md](../../docs/wiki/deploy-k3s-helm.md)

---

## 1. チャートに含まれるリソース

| リソース | 用途 | 切替フラグ |
|---|---|---|
| `Deployment` (`touge-nocturne`) | アプリ本体（nginx `:8000` + Bun 上の Hono API と WebSocket、非 root UID 33、`replicas: 1` / `Recreate`、`livenessProbe: /up`）＋初回のみ `tts-fetch` initContainer | 常時作成 |
| `Service` (`touge-nocturne`) | ClusterIP `:80` → `targetPort: http (8000)`（クラスタ内 `cloudflared` の転送先） | 常時作成 |
| `StatefulSet` + `Service` (`*-db`) | PostgreSQL 16（非 root UID 70）+ PVC (`pgdata`) | `postgresql.enabled`（既定 `true`） |
| `CronJob` (`*-backup`) | 日次 `pg_dump` + AI 窓口レポート退避（31 日ローテーション、非 root UID 33） | `backup.enabled`（既定 `true`） |
| `PersistentVolumeClaim` | `tts` / `desk` / `keys` / `backups`（`desk`/`keys`/`backups` は既定 `helm.sh/resource-policy: keep`） | 各 `enabled` |
| `NetworkPolicy` | PostgreSQL `:5432` を app / backup Pod のみに制限、backup Ingress 遮断、app 通信制御 | `networkPolicy.enabled`（既定 `true`） |
| `Secret` (`*-secret`) | DB・リアルタイム通信・LLM・Authentik 秘密情報（`dbPassword` 空時は既存値維持またはランダム生成） | `secrets.existingSecret` 指定時は作成しない |
| `Ingress` | 任意の Ingress | `ingress.enabled`（既定 `false`） |

---

## 2. 非 root 化に伴うアップグレード時の注意

- アプリコンテナおよび `tts-fetch` / `backup` は **`www-data`（UID/GID `33`）**、同梱 PostgreSQL は **`postgres`（UID/GID `70`）** で動作します。
- `podSecurityContext` に `fsGroup: 33`（PostgreSQL は `70`）と `fsGroupChangePolicy: OnRootMismatch` を設定しているため、旧 root 版リリースからの `helm upgrade` でも既存 PVC の権限は Pod 起動時に自動調整されます。ただし `fsGroup` は `hostPath` 型のボリューム（k3s の local-path が作るもの。型は `kubectl get pv -o yaml` で見える）には効きません。その場合に困るのは root しか読めない `keys.env` だけで、起動スクリプトが脇へよけて新しい鍵を 1 回だけ作ります（鍵を Secret に書いていない環境では、全員が 1 回ログインし直しになる）。今の鍵を残すなら、**上げる前に**旧 Pod で `kubectl -n touge exec deploy/touge-nocturne -- chown 33:33 /var/lib/touge/keys.env` を実行します。
- コンテナ内の nginx ポートは `:8000` に変更されましたが、Service ポートは `:80` のままのため `cloudflared` の設定変更は不要です。Pod 内部から直接疎通確認する場合は `http://127.0.0.1:8000/...` を使用してください。

---

## 3. クイックスタート（CLI / Ansible）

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
  # ソケット接続の公開識別子と署名用の秘密鍵。再起動時には再接続が必要です。
  REALTIME_KEY: "<openssl rand -hex 16>"
  REALTIME_SECRET: "<openssl rand -hex 32>"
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

### 3.9 への更新

実行中の WebSocket は Pod の切り替え時に切断されます。接続先はこれまで通り `/app/`、API は `/api/`。DB と窓口・鍵・音声の PVC は同じ場所です。PostgreSQL が空なら初期化します。旧版の全移行が済んだ DB はスキーマを照合し、合致した場合に限り既存テーブルを初回移行済みとして扱います。差異があれば自動修正せず停止します。

既存 Secret の `REVERB_APP_KEY`、`REVERB_APP_SECRET` を読み取れます。チャート管理なら旧 `secrets.reverbAppKey`、`secrets.reverbAppSecret` も有効です。旧 `app.startReverb` は明示されていれば優先します。値を移す際は `app.realtimeEnabled` に統一してください。ログイン先を固定する場合は `AUTHENTIK_REDIRECT_URI` を設定し、未設定なら元のリクエストの origin を使います。

## 4. デプロイ後の確認＆ロールバック

```bash
# ロールアウト完了確認
kubectl -n touge rollout status deploy/touge-nocturne

# ヘルス・バージョン・ランキング疎通確認（コンテナ内ポート 8000）
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1:8000/api/health
kubectl -n touge exec deploy/touge-nocturne -- curl -sf http://127.0.0.1:8000/api/content | head -c 300
kubectl -n touge exec deploy/touge-nocturne -- curl -sf -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8000/api/tracks/oboro-downhill/leaderboard

# LLM ゲートウェイ確認（任意。実際に外部へ送信・課金される場合あり）
kubectl -n touge exec deploy/touge-nocturne -- bun run llm:check
```

Helm のロールバックは DB を復元しません。移行前にバックアップを確保し、必要な場合は復元手順も確認してください。

```bash
helm -n touge history touge-nocturne
helm -n touge rollback touge-nocturne <REVISION>
```

---

## 5. 主要パラメータ一覧（`values.yaml`）

| パラメータ | 既定値 | 説明 |
|---|---|---|
| `image.repository` | `ghcr.io/<owner>/touge-nocturne` | Release CI 時に自動で実 GHCR パスへ設定 |
| `image.tag` | `""` | 空なら `Chart.appVersion` を使用 |
| `imagePullSecrets` | `[]` | private GHCR 利用時のプル Secret |
| `service.type` / `service.port` | `ClusterIP` / `80` | アプリ Service 設定（コンテナ `:8000` へ転送） |
| `ingress.enabled` | `false` | Ingress を使う場合のみ `true` |
| `realIpFrom` | `"10.42.0.0/16"` | `CF-Connecting-IP` を信頼する CIDR |
| `app.runMigrations` | `true` | 起動時に Prisma の移行とシード |
| `app.realtimeEnabled` | `true` | オンライン対戦 WebSocket サーバー起動 |
| `app.deskEnabled` | `true` | About → AI 窓口の有効化 |
| `secrets.existingSecret` | `""` | 既存 Secret 名（指定時はチャート側 Secret 未作成） |
| `podSecurityContext` / `securityContext` | UID/GID `33` / 非 root | `fsGroup: 33` + `OnRootMismatch`、全 Capability 剥奪 |
| `persistence.storageClass` | `""` | 全 PVC 共通の StorageClass（空なら k3s 既定） |
| `persistence.keepOnDelete` | `true` | `desk`/`keys`/`backups` PVC に `helm.sh/resource-policy: keep` を付与 |
| `persistence.tts.fetchOnStartup` | `true` | 初回起動時に Supertonic 3（約 400 MB）を自動取得 |
| `postgresql.enabled` | `true` | 同梱 PostgreSQL 16 の有効化（非 root UID 70、外部 DB なら `false`） |
| `externalDatabase.*` | — | `postgresql.enabled: false` 時の接続先 |
| `backup.enabled` / `backup.schedule` | `true` / `"0 4 * * *"` | 日次バックアップ CronJob（`activeDeadlineSeconds: 1800`） |
| `networkPolicy.enabled` | `true` | DB `:5432` を app/backup に限定。`allowPrivateEgress: true` でクラスタ/LAN 内の Authentik・LLM 通信を維持 |
