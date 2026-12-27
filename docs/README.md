# TOUGE NOCTURNE（朧峠）ドキュメント Wiki

ブラウザ向け 3D ダウンヒルレースゲーム **TOUGE NOCTURNE（朧峠）** の開発・3D モデル制作・テスト・リリース・k3s 本番運用をまとめた Wiki です。

> **現行バージョン**: `v3.8.0`（正は `frontend/package.json`。コース 5 種・車両 32 種・最大 5 人のオンライン対戦・東京都新宿区のフリーモード）

---

## 目的別ガイド

| カテゴリ | やりたいこと | ページ |
|---|---|---|
| **設計** | 全体アーキテクチャ・モジュラモノリス構成を知る | [システム構成・モジュラモノリス設計](./wiki/architecture.md) |
| **設計** | フリーモードの街（測量データ・読み込み・交通・人・出典とライセンス）を知る | [新宿の街](./SHINJUKU.md) |
| **設計** | 車両ごとのメーターと操作画面を知る | [メーター](./METERS.md) |
| **設計** | 画の品質の計画と結果を見る | [品質計画](./QUALITY_PLAN.md) |
| **制作・検証** | 車・バイクのモデルの作り方と、直したモデルを入れる手順 | [車の作り直し](./CAR_REMODEL.md) |
| **制作・検証** | 写真からカメラ・線・面を求めてモデルを作り、写真と比べる道具（どの乗り物・人物にも） | [tools/blender/fit](../tools/blender/fit/README.md) |
| **制作・検証** | 画を見比べる実写の一覧（写真そのものは入れない） | [実写の一覧](./realism/reference-photos.md) |
| **開発** | DevContainer で開発を始める・ホスト IP で直接遊ぶ | [開発環境（DevContainer・GPU・ホスト IP プレイ）](./wiki/devcontainer.md) |
| **制作・検証** | Blender で 3D モデルを作る・実 GPU で描画検証する | [3D モデル制作（Blender）と実 GPU 検証](./wiki/blender-and-gpu.md) |
| **本番導入** | Helm チャートの設定・Ansible 記述例・values 雛形を見る | [charts/touge-nocturne/README.md](../charts/touge-nocturne/README.md) / [charts/touge-nocturne/values.example.yaml](../charts/touge-nocturne/values.example.yaml) |
| **本番構築** | k3s へ本番構築する | [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./wiki/deploy-k3s-helm.md) |
| **本番運用** | 初回チェックリスト・日常 `kubectl`・障害対応・DB 復元 | [本番運用・障害対応ランブック（k3s）](./wiki/operations-runbook.md) |
| **リリース** | 版を上げて GitHub Release → GHCR / Helm OCI へ公開する | [リリース手順と CI/CD（GitHub Actions → GHCR）](./wiki/release-cicd.md) |

---

## ゲーム概要

- **コース（5 種）**
  - `oboro-downhill`（朧峠）: 港町を見下ろすダウンヒル峠
  - `kirifuri-lakeside`（霧降湖）: カルデラ湖へ下る峠
  - `tenrou-skyline`（天狼スカイライン）: 海を望む稜線を駆ける高速峠
  - `autobahn`（アウトバーン）: 高速・緩カーブ主体のドイツ高速道路
  - `edwards`（エドワーズ空軍基地）: 滑走路＆乾湖の超高速コース（戦闘機・ゴキブリ離陸対応）
- **車両（32 種・すべて自作 Blender モデル）**
  - 峠スポーツカー / EV / バイク / 鉄道（通勤電車・特急・新幹線・リニア L0、VVVF インバータ合成音付き）/ 戦闘機 / 戦車（主砲照準・砲撃対応）/ ゴキブリ
- **ゲームモード**
  - タイムアタック / AI ライバル戦（LLM 挑発・走行判断＋Supertonic 3 音声合成対応）/ ゴーストバトル / オンライン対戦（Laravel Reverb、最大 5 人）/ フリーモード（東京都新宿区を自由に走り、見つけた相手に対戦を申し込む。1 つの街に最大 24 人）/ フォトモード

---

## リポジトリ構成マップ

```text
.
├── .devcontainer/          # Debian 13 DevContainer (GPU パススルー・Blender 5.2・Playwright Chromium・PostgreSQL)
├── .github/workflows/      # GitHub Actions (CI / Release 連動 GHCR イメージ & Helm OCI 自動公開)
├── Dockerfile              # 本番用モジュラモノリス統合イメージ (非 root www-data: nginx :8000 + Vite SPA + PHP-FPM 8.3 + Reverb)
├── docker/
│   ├── rootfs/             # 統合イメージへ配置する設定・スクリプト群 (nginx / php / entrypoint / backup-once / tts-fetch)
│   └── certs/              # 任意のプロキシ CA 証明書 (*.crt は gitignore)
├── charts/touge-nocturne/  # k3s 本番用 Helm チャート・説明書 (README.md / values.example.yaml)
├── tools/                  # オフライン素材生成パイプライン (blender / vvvf / vvvf-ref)
├── frontend/               # Vite + React 19 + Three.js 0.186 (WebGPU/WebGL2・TSL) + Rapier + WebAudio
│   ├── src/game/           # 物理・コース・描画・AI・通信・音 (Node ヘッドレス実行対応)
│   ├── src/ui/             # React 画面・HUD・ガレージ・オンラインロビー
│   └── tools/              # Node/TS 開発・GPU 検証・物理シム・ビルド呼び出しスクリプト群
├── backend/                # Laravel 13 JSON API + Reverb WebSocket + Authentik OIDC + LLM 中継
├── e2e/                    # Playwright E2E テスト
├── docs/                   # 本 Wiki および設計・素材・履歴ドキュメント
└── Makefile                # 共通タスク (.editorconfig / .gitattributes もルートに配置)
```

---

## 素材・設計資料

| ファイル | 内容 |
|---|---|
| [docs/HANDOVER.md](./HANDOVER.md) | 引き継ぎ書: 現在の状態・オーナーの決まりごと・確認待ち・確かめ方 |
| [docs/ASSETS.md](./ASSETS.md) | 自作モデル一覧・素材出典・クレジット・ライセンス台帳 |
| [docs/ASSET_REQUESTS.md](./ASSET_REQUESTS.md) | オーナーに渡した素材（画像・音楽）の依頼プロンプト |
| [docs/TANK_FIGURES.md](./TANK_FIGURES.md) | 戦車 5 両の諸元照合メモ |
| [docs/METERS.md](./METERS.md) | 32 車種の計器と操作部: 手本にした実車、推定と創作、作り方、撮り方と測り方 |

<details>
<summary>開発履歴（詳細作業ログ）</summary>

| ファイル | 内容 |
|---|---|
| [docs/PROGRESS.md](./PROGRESS.md) | 機能ごとの詳細実装・検証ログ（新しいものが末尾） |

</details>
