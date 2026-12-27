# システム構成・モジュラモノリス設計

[← Wiki ホームへ戻る](../README.md)

---

## 1. 本番全体アーキテクチャ（k3s）

本番環境は **1 Pod 1 コンテナのモジュラモノリス構成** を採用しています。外部公開は k3s クラスタに別途配備された `cloudflared` からアプリの ClusterIP Service（ポート `80`）へルーティングします。

```mermaid
flowchart LR
  Player["プレイヤー<br/>(PC / スマホ ブラウザ)"]
  CF["Cloudflare Edge"]
  CFD["k3s 別デプロイ<br/>cloudflared Pod"]
  SVC["Service (ClusterIP :80)<br/>touge-nocturne"]

  subgraph AppPod["App Pod (Deployment / replicas: 1 / Recreate / non-root UID 33)"]
    direction TB
    Init["InitContainer: tts-fetch<br/>(初回のみ Supertonic 3 取得)"]
    subgraph Monolith["touge コンテナ (1 イメージ統合 / www-data)"]
      NGX["nginx :8000<br/>SPA / GLB / /tts / /video"]
      API["Bun 127.0.0.1:8080<br/>Hono API + WebSocket"]
      NGX -->|HTTP /api /up| API
      NGX -->|WebSocket /app/| API

    end
  end

  DB["DB Pod (StatefulSet / 任意)<br/>PostgreSQL 16 :5432"]
  PVC_APP["PVC: tts / desk / keys"]
  PVC_DB["PVC: pgdata"]
  Cron["Backup Pod (CronJob / 日次)<br/>pg_dump + desk tar.gz"]
  PVC_BK["PVC: backups"]

  Player --> CF --> CFD --> SVC --> NGX
  API -->|Prisma| DB
  Monolith -.-> PVC_APP
  Init -.-> PVC_APP
  DB -.-> PVC_DB
  Cron --> DB
  Cron -.-> PVC_APP
  Cron -.-> PVC_BK
```

---

## 2. 開発と本番

[ルートの Dockerfile](../../Dockerfile) で Bun の版を揃える。[開発環境](./devcontainer.md) では `web` の Vite が SPA を配信し、`api` の Bun が HTTP と WebSocket を同じポートで受ける。Prisma が `db` の PostgreSQL に接続する。依存のインストールと HMR は各サービス内で行う。

本番イメージでは [entrypoint.sh](../../docker/rootfs/usr/local/bin/entrypoint.sh) が鍵の準備と DB 移行を行い、UID 33 で Bun と nginx を起動する。どちらか一方が終了した場合は残りも停止する。ライブ接続とチャンネルの参加者は Bun のメモリにあり、同じ部屋の全員が同じプロセスに接続する前提である。チャートは 1 レプリカと `Recreate` を使う。走行記録、セーブ、部屋、街の状態は PostgreSQL が保持する。

## 3. 本番のルーティング

[nginx の設定](../../docker/rootfs/etc/nginx/templates/default.conf.template) で静的ファイルを配信し、動的な要求はコンテナ内の `127.0.0.1:8080` へ送る。

| パス | 処理 | 用途 |
|---|---|---|
| `/`、`/assets/`、`/models/`、`/city/` 等 | nginx | React のビルド成果物とゲームの素材 |
| `/tts/` | nginx と任意の PVC | 音声モデル。未配置ならテキストで利用可能 |
| `/api/` | Hono | ランキング、ゴースト、対戦ルーム、フリーモード、ログイン、窓口、AI |
| `/app/` | Bun WebSocket | Pusher 互換の在室通知と車両状態。nginx で全体 900、同じ IP から 100 接続まで |
| `/up` | Hono | `livenessProbe`。DB に接続せず応答 |
| `/api/health` | Hono と PostgreSQL | `startupProbe`、`readinessProbe`。DB が応答しなければ HTTP 503 |

---

## 4. アプリケーション内部構成

### フロントエンド（`frontend/`）
- **フレームワーク / ビルド**: Vite 8 + React 19 + TypeScript 7 + Zustand 5
- **3D 描画**: Three.js `0.186`（`WebGPURenderer`＋TSL ノードマテリアル。WebGPU 非対応環境や実行時デバイスロスト時は自動で WebGL 2 へフォールバック）
  - ポストプロセス: 自前アンビエントオクルージョン → 霧中ライト（街灯・ヘッドライト）→ Bloom → AgX トーンマップ＆時刻グレード → SMAA（画質「最高」の WebGPU は自前のテンポラル AA `render/temporalAA.ts`）。シーンは最大 1920×1080 画素（`drawingRatio.ts` `scenePlan`）で、大きい画面へは FSR 3 系テンポラルアップスケーラー（`@pmndrs/upscaler`、WebGL 2 は `FSR1Node`）で拡大
  - 画質「低」は上限 0.5 MP＋動的解像度降格（`DynamicResolution`）
- **物理**: `@dimforge/rapier3d-compat`（DOM 非依存のため `bun` で ヘッドレス走行シムが可能）
- **音声**: WebAudio 合成（エンジン・タイヤ・雨・ジェット・戦車砲・虫羽音・VVVF-Simulator 忠実移植 AudioWorklet＋畳み込み IR）
- **オンライン通信**: `game/net/`（30 Hz 整数配列パケット、NTP 風クロック同期、現在時刻外挿＋接触判定）

### バックエンド（`backend/`）
- [server.ts](../../backend/src/server.ts) が `Bun.serve` でリクエストを振り分ける。HTTP のルートは [app.ts](../../backend/src/app.ts)、在室通知とクライアント間の中継は [realtime.ts](../../backend/src/realtime.ts)。`rooms.ts` と `roam.ts` は PostgreSQL のトランザクションで参加や進行状態を同期する。
- 中継は接続ごとに1秒単位で受信数を数え、同じ1秒間の181通目でその接続を閉じる。1通の上限は10,000バイト、送信待ちの上限は256 KiB。上の表にある nginx の接続数制限とは別に働く。
- Prisma は [ゲームのスキーマ](../../backend/prisma/schema.prisma) と [実行時データ](../../backend/prisma/runtime.prisma) を使う。既存 DB は [migrate.ts](../../backend/src/migrate.ts) で構造を照合する。テストでは一時 PostgreSQL データベースを用意する。
- バージョンは [frontend/package.json](../../frontend/package.json)、車種・コース・公開範囲は [game.ts](../../backend/config/game.ts)。画面とサーバーの一覧は Vitest で照合する。

- **外部連携（すべてサーバー経由・秘密鍵はブラウザへ送らない）**
  - **Authentik OIDC**: メンバーログイン・クロス端末セーブ同期（未設定時は全員ゲスト動作）
  - **LLM ゲートウェイ**: ライバルの挑発・走行判断、および「About → AI 窓口」（未設定時はゲーム内蔵セリフ／レポート送信のみへ自動縮退）

---

## 5. 関連ページ

- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
