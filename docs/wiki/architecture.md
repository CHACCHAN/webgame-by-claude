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
      FPM["PHP-FPM 8.3 :9000<br/>Laravel 13 REST API"]
      REV["Laravel Reverb :8080<br/>オンライン対戦 WebSocket"]
      NGX -->|FastCGI 127.0.0.1:9000| FPM
      NGX -->|WS Proxy 127.0.0.1:8080| REV
    end
  end

  DB["DB Pod (StatefulSet / 任意)<br/>PostgreSQL 16 :5432"]
  PVC_APP["PVC: tts / desk / keys"]
  PVC_DB["PVC: pgdata"]
  Cron["Backup Pod (CronJob / 日次)<br/>pg_dump + desk tar.gz"]
  PVC_BK["PVC: backups"]

  Player --> CF --> CFD --> SVC --> NGX
  FPM --> DB
  Monolith -.-> PVC_APP
  Init -.-> PVC_APP
  DB -.-> PVC_DB
  Cron --> DB
  Cron -.-> PVC_APP
  Cron -.-> PVC_BK
```

---

## 2. なぜ 1 Pod 1 コンテナのモジュラモノリスか

| 観点 | 採用理由 |
|---|---|
| **オンライン対戦（Reverb）の整合性** | Laravel Reverb は Redis pub/sub を入れず単一プロセスで接続を保持する設計（対戦の部屋は最大 5 人、フリーモードの街は 1 場面 24 人）。`replicas: 1` ＋ `strategy: Recreate` により、再デプロイ時のスプリットブレインを防ぎます。 |
| **nginx ↔ PHP-FPM / Reverb 通信** | 同一コンテナ内の `127.0.0.1:9000` / `127.0.0.1:8080` で直結するため、Docker/Kubernetes 間の DNS 解決キャッシュ起因の 502 が原理的に発生しません。 |
| **イメージ運用の簡素化** | アプリ本体・`tts-fetch` initContainer・日次 `backup` CronJob の 3 つを **単一の GHCR イメージ**（`ghcr.io/<owner>/touge-nocturne:<version>`）で賄えます。 |
| **PVC（ReadWriteOnce）との相性** | k3s 標準の `local-path` ストレージ（RWO）でも、単一アプリ Pod 前提で素直にマウントできます。 |

---

## 3. モジュラモノリス内の責務とルーティング

エントリポイント [docker/rootfs/usr/local/bin/entrypoint.sh](../../docker/rootfs/usr/local/bin/entrypoint.sh) が非 root（`www-data`, UID/GID 33）で起動し、PostgreSQL 待機 → マイグレーション＆ボット記録シード → 設定/ルートキャッシュ → PHP-FPM・Reverb（死活監視付き）・nginx（ポート `8000`、Service `:80` 経由で公開）を一括起動します。いずれかの主要プロセス（PHP-FPM / nginx）が落ちるとクリーンアップ後にコンテナごと終了し、k3s が自動で再起動します。

| パス | 処理先 | 役割 |
|---|---|---|
| `/` | nginx 静的配信 | React 19 SPA（`index.html`、`no-cache`） |
| `/assets/` | nginx 静的配信 | ハッシュ付き JS/CSS/WASM（`immutable`, 1 年キャッシュ） |
| `/models/`, `/audio/`, `/textures/`, `/img/` | nginx 静的配信 | 3D モデル（`model/gltf-binary`）・音声・テクスチャ・画像（7 日キャッシュ + `stale-while-revalidate`、未存在時は 404） |
| `/city/` | nginx 静的配信 | フリーモードの街（新宿区）のデータ（7 日キャッシュ、`index.json` は `no-cache`、未存在時は 404） |
| `/tts/` | nginx → PVC (`tts`) | Supertonic 3 音声モデル（ONNX 約 400 MB、未配置時は 404 でテキスト表示に自動縮退） |
| `/video/` | nginx 静的配信 | コース紹介動画・ローディング映像（1 日キャッシュ） |
| `/api/` | PHP-FPM `127.0.0.1:9000` | Laravel 13 API（ランキング・ゴースト・対戦ルーム・Authentik 認証・LLM 中継・AI 窓口） |
| `/app/` | Reverb `127.0.0.1:8080` | Pusher プロトコル WebSocket（30 Hz 車両状態同期・待機ロビー・フリーモード）。同時接続は nginx が 1 アドレス 100、全体 900 までに抑える（Reverb は 1024 個目で落ちるため） |
| `/up` | PHP-FPM `127.0.0.1:9000` | Laravel 組み込みヘルスチェック（Kubernetes `livenessProbe` 対象：DB 瞬断で Pod を殺さない） |
| `/api/health` | PHP-FPM → DB 疎通確認 | Kubernetes `startupProbe` / `readinessProbe` 対象 |

---

## 4. アプリケーション内部構成

### フロントエンド（`frontend/`）
- **フレームワーク / ビルド**: Vite 8 + React 19 + TypeScript 7 + Zustand 5
- **3D 描画**: Three.js `0.186`（`WebGPURenderer`＋TSL ノードマテリアル。WebGPU 非対応環境や実行時デバイスロスト時は自動で WebGL 2 へフォールバック）
  - ポストプロセス: 自前アンビエントオクルージョン → 霧中ライト（街灯・ヘッドライト）→ Bloom → AgX トーンマップ＆時刻グレード → SMAA（画質「最高」の WebGPU は自前のテンポラル AA `render/temporalAA.ts`）。シーンは最大 1920×1080 画素（`drawingRatio.ts` `scenePlan`）で、大きい画面へは FSR 3 系テンポラルアップスケーラー（`@pmndrs/upscaler`、WebGL 2 は `FSR1Node`）で拡大
  - 画質「低」は上限 0.5 MP＋動的解像度降格（`DynamicResolution`）
- **物理**: `@dimforge/rapier3d-compat`（DOM 非依存のため `npx tsx` で Node ヘッドレス走行シムが可能）
- **音声**: WebAudio 合成（エンジン・タイヤ・雨・ジェット・戦車砲・虫羽音・VVVF-Simulator 忠実移植 AudioWorklet＋畳み込み IR）
- **オンライン通信**: `game/net/`（30 Hz 整数配列パケット、NTP 風クロック同期、現在時刻外挿＋接触判定）

### バックエンド（`backend/`）
- **フレームワーク**: Laravel 13（PHP 8.3+）＋ Laravel Reverb
- **DB**: PostgreSQL 16（単体テストは SQLite in-memory）
- **外部連携（すべてサーバー経由・秘密鍵はブラウザへ送らない）**
  - **Authentik OIDC**: メンバーログイン・クロス端末セーブ同期（未設定時は全員ゲスト動作）
  - **LLM ゲートウェイ**: ライバルの挑発・走行判断、および「About → AI 窓口」（未設定時はゲーム内蔵セリフ／レポート送信のみへ自動縮退）

---

## 5. 関連ページ

- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
