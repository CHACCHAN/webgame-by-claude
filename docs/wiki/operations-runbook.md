# 本番運用・障害対応ランブック（k3s）

[← Wiki ホームへ戻る](../README.md)

本番 k3s クラスタへの初回構築・通常アップデート・日常運用・障害対応・秘密鍵ローテーションを、そのまま手順書として使える形でまとめています。

- チャートのパラメータ・Ansible 記述例: [charts/touge-nocturne/README.md](../../charts/touge-nocturne/README.md) / [charts/touge-nocturne/values.example.yaml](../../charts/touge-nocturne/values.example.yaml)
- 構成と values の説明: [本番デプロイ・運用ガイド](./deploy-k3s-helm.md)

---

## 1. 初回デプロイ完全チェックリスト

インフラリポジトリの Ansible から初めて k3s へ投入する際の確認手順です。

1. **Namespace の作成**
   ```bash
   kubectl create namespace touge
   ```
2. **秘密鍵の生成（初回のみ）**
   ```bash
   echo "APP_KEY=base64:$(openssl rand -base64 32)"
   echo "REVERB_APP_KEY=$(openssl rand -hex 16)"
   echo "REVERB_APP_SECRET=$(openssl rand -hex 32)"
   echo "DB_PASSWORD=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)"
   ```
3. **Kubernetes Secret の作成**（Ansible Vault 等で管理し、チャート側では `secrets.existingSecret: touge-nocturne-secrets` を指定）
   - 必須キー: `DB_PASSWORD`, `APP_KEY`, `REVERB_APP_KEY`, `REVERB_APP_SECRET`
   - 任意キー: `LLM_API_URL`, `LLM_API_KEY`, `AUTHENTIK_BASE_URL`, `AUTHENTIK_CLIENT_ID`, `AUTHENTIK_CLIENT_SECRET`, `AUTHENTIK_REDIRECT_URI`
4. **GHCR プル用 Secret（private パッケージの場合のみ）**
   - `ghcr-pull-secret` を作成し、`values-prod.yaml` の `imagePullSecrets` へ登録。
5. **Ansible で `helm upgrade --install` を実行**
   - 初回起動時は initContainer `tts-fetch` が Supertonic 3 音声モデル（約 400 MB）を `tts` PVC へ取得するため、完了まで 1〜2 分かかります（2 回目以降は SHA-256 照合のみで数秒）。
6. **k3s 側 `cloudflared` の転送先を登録**
   - 転送先 Service: `http://touge-nocturne.touge.svc.cluster.local:80`
7. **Authentik を使う場合**: Authentik 側プロバイダのリダイレクト URI が `<公開URL>/api/auth/callback` と一致しているか確認。
8. **公開後 5 点確認**
   - [ ] `kubectl -n touge rollout status deploy/touge-nocturne` が正常完了
   - [ ] `/api/health` が `{"status":"ok","database":"ok","version":"<ver>"}` を返す
   - [ ] `/api/content` の `version` と車種数（現在 32）が正しい
   - [ ] `/api/tracks/oboro-downhill/leaderboard` が HTTP 200 を返す
   - [ ] `kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan llm:check` が通る（LLM 有効時）
   - [ ] 公開 URL でブラウザ表示・コース走行・オンライン部屋作成ができる

---

## 2. 通常アップデート＆ロールバック手順

### アップデート（新バージョン反映）

1. GitHub Release（例: `v3.5.0`）を公開し、GitHub Actions（`Release (GHCR Image & Helm OCI Chart)`）の完了を確認。
2. DB スキーマ変更が含まれるリリースの場合は、反映前に念のため手動バックアップを 1 回走らせます：
   ```bash
   kubectl -n touge create job --from=cronjob/touge-nocturne-backup pre-upgrade-$(date +%Y%m%d%H%M)
   ```
3. インフラリポジトリの Ansible で `touge_version` を上げて `helm upgrade --install` を実行。
   - `strategy: Recreate` のため、旧 Pod 停止 → 新 Pod 起動（マイグレーション適用・Reverb 起動）の間に約 5〜15 秒の瞬断が発生します。
   - `REVERB_APP_KEY` / `REVERB_APP_SECRET` を Secret で固定していれば、開いているクライアントは自動で再接続します。
   - **非 root 化（`www-data` UID/GID 33・コンテナ `:8000`）への初回アップグレード時**:
     - Service `:80` → コンテナ `:8000` へ自動転送されるため `cloudflared` の設定変更は不要です。
     - `fsGroup: 33` + `fsGroupChangePolicy: OnRootMismatch` が既存 PVC（`tts` / `desk` / `keys` / `backups`）の権限を初回マウント時に自動調整します（PostgreSQL は UID/GID `70`）。
     - ただし `fsGroup` は `hostPath` 型のボリューム（k3s の local-path が作るもの。型は `kubectl get pv -o yaml` で見える）には効きません。その場合に困るのは root しか読めない `keys.env` だけで、起動スクリプトが脇へよけて新しい鍵を 1 回だけ作ります（鍵を Secret に書いていない環境では、全員が 1 回ログインし直しになる）。今の鍵を残すなら、**上げる前に**旧 Pod で `kubectl -n touge exec deploy/touge-nocturne -- chown 33:33 /var/lib/touge/keys.env` を実行します。
     - `livenessProbe` は `/up` に分離済み、`networkPolicy.enabled`（既定 `true`）が有効になります。Authentik や LLM ゲートウェイが特殊ポートにある場合は `networkPolicy` 設定を確認してください。
4. 前節の **公開後 5 点確認** を実施。

### ロールバック（問題発生時の即時切り戻し）

```bash
# リビジョン一覧を確認
helm -n touge history touge-nocturne

# 直前の正常リビジョンへ切り戻し
helm -n touge rollback touge-nocturne <REVISION>
kubectl -n touge rollout status deploy/touge-nocturne
```

> **注意**: 街のデータ（`/city/`）は Cloudflare のエッジにも 7 日残ります。ロールバックしたら `/city/` のキャッシュを消してください。
>
> **注意**: DB に破壊的なマイグレーションが含まれていた場合は、コードのロールバックに加えてセクション 4 の DB リストア手順で更新前バックアップを復元してください。

---

## 3. 日常運用 `kubectl` コマンド早見表

| 目的 | コマンド |
|---|---|
| Pod・PVC・CronJob の全体状態 | `kubectl -n touge get pod,svc,pvc,cronjob` |
| アプリログのリアルタイム監視 | `kubectl -n touge logs -f deploy/touge-nocturne` |
| TTS 取得 initContainer のログ確認 | `kubectl -n touge logs deploy/touge-nocturne -c tts-fetch` |
| DB ログ確認（同梱 PostgreSQL） | `kubectl -n touge logs -f sts/touge-nocturne-db` |
| PostgreSQL へ `psql` で接続 | `kubectl -n touge exec -it sts/touge-nocturne-db -- psql -U touge -d touge` |
| AI 窓口のレポート一覧を閲覧 | `kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan desk:reports` |
| LLM 接続チェック | `kubectl -n touge exec deploy/touge-nocturne -- php /var/www/backend/artisan llm:check` |
| 手動バックアップ即時実行 | `kubectl -n touge create job --from=cronjob/touge-nocturne-backup manual-$(date +%Y%m%d%H%M)` |
| TTS モデル配置確認 | `kubectl -n touge exec deploy/touge-nocturne -- ls -lh /usr/share/nginx/html/tts/supertonic-3/onnx/` |
| アプリ Pod の安全な再起動 | `kubectl -n touge rollout restart deploy/touge-nocturne` |

---

## 4. 障害シナリオ別リカバリ手順

### ケース A: Pod が `ImagePullBackOff` で起動しない
- **原因候補**: GHCR パッケージが private なのに `imagePullSecrets` 未設定、または PAT 期限切れ、あるいはタグ名間違い（`v3.5.0` ではなく `3.5.0`）。
- **確認**: `kubectl -n touge describe pod -l app.kubernetes.io/component=app` の `Events` を確認。
- **対処**: `ghcr-pull-secret` を更新するか、GHCR 側でパッケージ可視性／権限を確認。

### ケース B: Pod が `Init:CrashLoopBackOff`（`tts-fetch` 失敗）
- **原因候補**: Hugging Face への一時的なネットワーク失敗またはチェックサム不一致。
- **確認**: `kubectl -n touge logs deploy/touge-nocturne -c tts-fetch`
- **一時回避**: 音声なしで先にゲームを起動したい場合、`persistence.tts.fetchOnStartup: false` で `helm upgrade` すれば即起動します（ライバル台詞はテキスト表示に自動縮退）。

### ケース C: Pod が `CrashLoopBackOff` / `/api/health` が通らない
- **確認**: `kubectl -n touge logs --previous deploy/touge-nocturne`
- **よくある原因**:
  1. `DB_PASSWORD` が Secret と既存 PostgreSQL PVC で食い違っている
  2. 外部 DB（`postgresql.enabled: false`）のホスト名・ポート・ファイアウォール誤り
  3. PHP-FPM または nginx 設定エラー（`realIpFrom` の書式ミス等）

### ケース D: オンライン対戦の部屋に入れない／リアルタイム同期が止まる
- **確認**:
  ```bash
  kubectl -n touge exec deploy/touge-nocturne -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/
  kubectl -n touge exec deploy/touge-nocturne -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8000/app/
  ```
  （正常時はどちらも Reverb のルート応答として `404` が返ります。接続拒否や `502` なら Reverb が停止中）
- **対処**: エントリポイントの watchdog が 30 秒以内に自動再起動します。改善しなければ `kubectl -n touge rollout restart deploy/touge-nocturne` を実行し、Cloudflare 側で WebSockets が有効かも確認してください。

### ケース E: バックアップ PVC から DB・AI 窓口データを復元する

日次 CronJob は `touge-nocturne-backups` PVC に 1 か月分（`touge-day01.sql.gz` 〜 `touge-day31.sql.gz` および `desk-dayNN.tar.gz`）を保存しています。

```bash
# 1. バックアップファイルを確認するため一時 Pod を起動（同一ノードへ寄せるためアプリ停止後が安全）
kubectl -n touge scale deploy/touge-nocturne --replicas=0

# 2. バックアップ PVC をマウントした一時シェルから復元する例
#    （ラベルは必須。NetworkPolicy が、app か backup の印のある Pod しか DB へ通さない。リリース名が違えば instance を合わせる）
kubectl -n touge run backup-restore --rm -it --restart=Never \
  --image=postgres:16-alpine \
  --labels=app.kubernetes.io/name=touge-nocturne,app.kubernetes.io/instance=touge-nocturne,app.kubernetes.io/component=backup \
  --overrides='{
    "spec": {
      "containers": [{
        "name": "backup-restore",
        "image": "postgres:16-alpine",
        "stdin": true, "tty": true,
        "command": ["sh"],
        "volumeMounts": [{"name": "backups", "mountPath": "/backups", "readOnly": true}]
      }],
      "volumes": [{"name": "backups", "persistentVolumeClaim": {"claimName": "touge-nocturne-backups"}}]
    }
  }'

# 一時 Pod 内で実行:
#   ls -lh /backups/
#   gzip -dc /backups/touge-dayNN.sql.gz | PGPASSWORD='<DB_PASSWORD>' psql -h touge-nocturne-db -U touge -d touge -v ON_ERROR_STOP=1 -q
#   exit

# 3. アプリを再開
kubectl -n touge scale deploy/touge-nocturne --replicas=1
kubectl -n touge rollout status deploy/touge-nocturne
```

---

## 5. 秘密鍵のローテーション影響範囲

| 鍵 | 変更したときの影響 |
|---|---|
| `LLM_API_KEY` | 反映には `kubectl -n touge rollout restart deploy/touge-nocturne` が要る（起動時に読み込むため。数秒〜十数秒の瞬断で、開催中の部屋は自動でつながり直す）。再起動までは古い鍵のままで、ライバルはゲーム内蔵の台詞、案内係はフォームだけになる。 |
| `AUTHENTIK_CLIENT_SECRET` | Authentik 側と同時に更新し、上と同じ再起動をする（それまで新しいログインは失敗する）。既存ログイン中セッションは影響なし。 |
| `REVERB_APP_KEY` / `REVERB_APP_SECRET` | 変更時点で開催中のオンライン部屋は再読み込みが必要（通常は固定のまま運用）。 |
| `APP_KEY` | 暗号化済みデータの復号鍵。変更すると既存ログインセッション等が再ログインになる。 |
| `DB_PASSWORD` | PostgreSQL 側の `ALTER USER touge WITH PASSWORD '...';` と Secret 更新を同時に実施。 |

---

## 6. 関連ページ

- [charts/touge-nocturne/README.md](../../charts/touge-nocturne/README.md)
- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
