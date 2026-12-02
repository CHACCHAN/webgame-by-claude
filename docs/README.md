# TOUGE NOCTURNE（朧峠）ドキュメント Wiki

ブラウザ向け 3D ダウンヒルレースゲーム **TOUGE NOCTURNE（朧峠）** の開発・3D モデル制作・テスト・リリース・k3s 本番運用をまとめた Wiki です。

> **現行バージョン**: `v3.4.0`（コース 5 種・車両 32 種・最大 5 人オンライン対戦）

---

## 目的別ガイド

| カテゴリ | やりたいこと | ページ |
|---|---|---|
| **設計** | 全体アーキテクチャ・モジュラモノリス構成を知る | [システム構成・モジュラモノリス設計](./wiki/architecture.md) |
| **開発** | DevContainer で開発を始める・ホスト IP で直接遊ぶ | [開発環境（DevContainer・GPU・ホスト IP プレイ）](./wiki/devcontainer.md) |
| **制作・検証** | Blender で 3D モデルを作る・実 GPU で描画検証する | [3D モデル制作（Blender）と実 GPU 検証](./wiki/blender-and-gpu.md) |
| **本番導入** | Helm チャートの設定・Ansible 記述例・values 雛形を見る | [helm/README.md](../helm/README.md) / [helm/values.example.yaml](../helm/values.example.yaml) |
| **本番移行** | k3s へ本番構築する・旧 `docker-compose.yml` から移行する | [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./wiki/deploy-k3s-helm.md) |
| **本番運用** | 初回チェックリスト・日常 `kubectl`・障害対応・DB 復元 | [本番運用・障害対応ランブック（k3s）](./wiki/operations-runbook.md) |
| **リリース** | 版を上げて GitHub Release → GHCR / Helm OCI へ公開する | [リリース手順と CI/CD（GitHub Actions → GHCR）](./wiki/release-cicd.md) |

---

## ゲーム概要

- **コース（5 種）**
  - `oboro-downhill`（朧峠）: 港町を見下ろすダウンヒル峠
  - `kirifuri-lakeside`（霧降湖）: カルデラ湖へ下る峠
  - `tenrou-skyline`（天狼スカイライン）: 稜線と天文台・料金所を駆ける高速峠
  - `autobahn`（アウトバーン）: 高速・緩カーブ主体のドイツ高速道路
  - `edwards`（エドワーズ空軍基地）: 滑走路＆乾湖の超高速コース（戦闘機・ゴキブリ離陸対応）
- **車両（32 種・すべて自作 Blender モデル）**
  - 峠スポーツカー / EV / バイク / 鉄道（通勤電車・特急・新幹線・リニア L0、VVVF インバータ合成音付き）/ 戦闘機 / 戦車（主砲照準・砲撃対応）/ ゴキブリ
- **ゲームモード**
  - タイムアタック / AI ライバル戦（LLM 挑発・走行判断＋Supertonic 3 音声合成対応）/ ゴーストバトル / オンライン対戦（Laravel Reverb、最大 5 人）

---

## リポジトリ構成マップ

```text
.
├── .devcontainer/          # Debian 13 DevContainer (GPU パススルー・Blender 5.2・Chrome・PostgreSQL)
├── .github/workflows/      # GitHub Actions (Release 連動 GHCR イメージ & Helm OCI 自動公開)
├── Dockerfile              # 本番用モジュラモノリス統合イメージ (nginx + Vite SPA + PHP-FPM + Reverb)
├── docker/
│   ├── monolith/           # 統合イメージ用 nginx テンプレート / entrypoint / ワンショットバックアップ
│   ├── tts/                # Supertonic 3 音声モデル取得スクリプト (SHA-256 検証付き)
│   └── certs/              # 任意のプロキシ CA 証明書 (*.crt は gitignore)
├── helm/                   # k3s 本番用 Helm チャート・説明書 (README.md / values.example.yaml)
├── frontend/               # Vite + React 19 + Three.js 0.186 (WebGPU/WebGL2・TSL) + Rapier + WebAudio
│   ├── src/game/           # 物理・コース・描画・AI・通信・音 (Node ヘッドレス実行対応)
│   ├── src/ui/             # React 画面・HUD・ガレージ・オンラインロビー
│   └── tools/              # Blender モデル生成・GPU 検証・物理シム・VVVF ツール群
├── backend/                # Laravel 13 JSON API + Reverb WebSocket + Authentik OIDC + LLM 中継
├── e2e/                    # Playwright E2E テスト
└── docs/                   # 本 Wiki および設計・素材・履歴ドキュメント
```

---

## 素材・設計資料

| ファイル | 内容 |
|---|---|
| [docs/ASSETS.md](./ASSETS.md) | 自作モデル一覧・素材出典・クレジット・ライセンス台帳 |
| [docs/PLAN.md](./PLAN.md) | 初期設計・ゲームシステム計画 |
| [docs/FABLE_PLAN.md](./FABLE_PLAN.md) | WebGPU・AAA 画質化・UI 刷新・オンライン機能強化の計画 |
| [docs/TANK_FIGURES.md](./TANK_FIGURES.md) | 戦車 5 両の諸元照合メモ |

<details>
<summary>開発履歴アーカイブ（版ごとの変更ログ・詳細作業ログ）</summary>

| ファイル | 内容 |
|---|---|
| [docs/HANDOVER.md](./HANDOVER.md) | 版ごとの変更サマリー・仕様決定記録 |
| [docs/PROGRESS.md](./PROGRESS.md) | 機能ごとの詳細実装・検証ログ |
| [docs/RESUME.md](./RESUME.md) | 作業経過メモ |

</details>
