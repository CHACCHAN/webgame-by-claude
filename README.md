# TOUGE NOCTURNE ― 朧峠

ブラウザ向け 3D ダウンヒルレースゲーム（Three.js WebGPU / WebGL 2 + Rapier 物理 + React 19 + Hono / Bun + Prisma / PostgreSQL）。

- **5 コース**: 朧峠・霧降湖・天狼スカイライン・アウトバーン・エドワーズ空軍基地
- **32 車種（すべて Blender 自作モデル）**: 峠スポーツカー・EV・バイク・鉄道（VVVF 合成音付き）・戦闘機・戦車（主砲照準／砲撃対応）・ゴキブリ
- **ゲームモード**: タイムアタック・AI ライバル戦（LLM 挑発／判断＋音声合成）・ゴーストバトル・最大 5 人オンライン対戦・フリーモード（東京都新宿区を自由に走り、見つけた相手に対戦を申し込む）・フォトモード

> 詳細な技術・運用ドキュメントは **[ドキュメント Wiki（docs/README.md）](./docs/README.md)** を参照してください。

---

## ドキュメント案内

| 目的 | リンク |
|---|---|
| ドキュメント Wiki トップ | [docs/README.md](./docs/README.md) |
| システム構成・モジュラモノリス設計 | [docs/wiki/architecture.md](./docs/wiki/architecture.md) |
| 開発環境（DevContainer・GPU・ホスト IP プレイ） | [docs/wiki/devcontainer.md](./docs/wiki/devcontainer.md) |
| 3D モデル制作（Blender）と実 GPU 検証 | [docs/wiki/blender-and-gpu.md](./docs/wiki/blender-and-gpu.md) |
| 本番 Helm チャート説明書（k3s / Ansible 用） | [charts/touge-nocturne/README.md](./charts/touge-nocturne/README.md) / [charts/touge-nocturne/values.example.yaml](./charts/touge-nocturne/values.example.yaml) |
| 本番運用・障害対応ランブック（k3s） | [docs/wiki/operations-runbook.md](./docs/wiki/operations-runbook.md) |
| リリース手順と CI/CD（GitHub Actions → GHCR） | [docs/wiki/release-cicd.md](./docs/wiki/release-cicd.md) |

---

## 開発の始め方

Linux ホストの Docker Engine と Compose を使います。VS Code で開き、既存環境なら `Dev Containers: Rebuild Container`、初回は `Dev Containers: Reopen in Container` を実行します。Debian 13 のエディタから、リポジトリのルートで次を実行してください。

```bash
cd /webgame-by-claude
docker compose up -d
docker compose ps
```

**[http://localhost:5174](http://localhost:5174)** を開きます。別端末からは `http://<ホストIP>:5174` で遊べます。開発用 Vite の公開範囲はホストのネットワーク設定を確認してください。停止するときは `docker compose down` を実行します。

[compose.yaml](./compose.yaml) が PostgreSQL 16、Bun の Hono API と WebSocket、React の開発サーバーを起動します。依存関係の導入、Prisma Client の生成、移行、既定のゴースト登録も自動です。DB、鍵、窓口の報告、依存関係は **`.devcontainer/data/` に bind マウント**し、再構築後も残ります。

既存の `.devcontainer/data/postgres` は同じ場所で使います。旧構成のサーバーを同じディレクトリで同時起動しないでください。移行の判定、バックアップ、ポート変更、任意の検証コンテナは [開発環境](./docs/wiki/devcontainer.md) を参照してください。

---

## 本番デプロイ（k3s + Helm + GHCR OCI）

本番環境は **1 Pod 1 コンテナのモジュラモノリス**（[Dockerfile](./Dockerfile)、非 root `www-data` UID 33・ポート `8000`）を k3s へ Helm（[charts/touge-nocturne/](./charts/touge-nocturne/)）でデプロイします。
GitHub Release 公開時に GitHub Actions（[.github/workflows/release.yml](./.github/workflows/release.yml)）がテスト・イメージ Push・Helm チャート OCI Push を自動実行します。

```bash
helm upgrade --install touge-nocturne oci://ghcr.io/<owner>/charts/touge-nocturne \
  --version <X.Y.Z> \
  --namespace touge --create-namespace \
  -f values-prod.yaml
```

- 外部公開はクラスタに別途配備された `cloudflared` から `http://touge-nocturne.<namespace>.svc.cluster.local:80` へ接続します。
- Ansible での導入手順・Secret テンプレート・障害対応は [charts/touge-nocturne/README.md](./charts/touge-nocturne/README.md) と [docs/wiki/operations-runbook.md](./docs/wiki/operations-runbook.md) を参照してください。

---

## オンライン対戦（最大 5 人）

1. メインメニューの「ONLINE BATTLE」で走り屋ネームと車両を選びます。
2. ホストがコースを選んで「ルームを作成」し、4 文字のルームコードを共有します。
3. 参加者はコードを入力して参加し、車両を選んで「準備完了」を押します。全員準備完了でホストがレース開始できます。
4. ゴール後は「もう一度走る」または「コースを変えて走る」で連続対戦できます。

- 車同士には当たり判定があり、接触時は衝撃音とカメラ揺れが発生します（コース復帰直後・ワープ時は 1.5 秒間半透明すり抜け）。
- 通信は Bun の WebSocket（`/app/` 経由）。WebSocket が使えない環境でもロビーと結果はポーリングで同期します。

---

## 操作方法

| 操作 | キーボード | ゲームパッド |
|---|---|---|
| アクセル / ブレーキ・バック | W / S（↑ / ↓） | RT / LT |
| ステアリング | A / D（← / →） | 左スティック |
| サイドブレーキ | Space | B / RB |
| シフト（MT 時） | E / Q | Y / LB |
| 戦車 砲塔旋回 / 照準器 / 射撃 | マウス / 右クリック / 左クリック | 右スティック / LT / RT（戦車では左スティックの上下がアクセルとブレーキ） |
| カメラ切替 | C | 十字キー↑ |
| コース復帰 | R | Back |
| ポーズ | Esc / P | Start |

---

## 構成

- `frontend/` — Vite 8 + React 19 + TypeScript 7（`tsconfig.{app,node}.json` 分離）+ Three.js 0.186（`WebGPURenderer` / TSL / WebGL 2 自動フォールバック）+ Rapier 物理 + WebAudio / VVVF 合成（TS/JS 開発スクリプトは `frontend/tools/`）
- `backend/` — Hono / Bun API（プレイヤー・記録・ランキング・ゴースト・対戦ルーム・Authentik OIDC・LLM 中継・AI 窓口）+ WebSocket + Prisma
- `tools/` — オフライン素材生成パイプライン（`tools/blender/` 自作 3D モデル、`tools/vvvf/`・`tools/vvvf-ref/` VVVF 定義・参照実装）
- `Dockerfile` & `docker/rootfs/` — 開発・検証・制作・本番用のマルチステージビルド（本番は nginx + React ビルド + Bun、TTS 取得・バックアップ用コマンド、非 root `www-data`）＋ `docker/certs/`
- `charts/touge-nocturne/` — k3s 本番用 Helm チャート＆説明書（`NetworkPolicy`・非 root `securityContext` 対応）
- `.devcontainer/` — Debian 13 と Docker CLI・Compose・Buildx。ルートの `compose.yaml` でアプリを操作
- `.github/workflows/` — CI および Release 連動 GHCR イメージ & Helm OCI 自動公開 CI/CD
- `e2e/` — Playwright E2E テスト（`e2e/tsconfig.json`）
- `docs/` — プロジェクト Wiki・設計・素材台帳
- ルート設定 — `Makefile`（共通タスク）、`.editorconfig`、`.gitattributes`

---

## 開発者向けコマンド

起動済みのサービスに対し、リポジトリのルートで実行します。

| コマンド | 内容 |
|---|---|
| `docker compose logs -f api web` | API と画面のログ |
| `tools/gate/run.sh cpu docker compose exec -T api bun run test ./tests` | Hono、Prisma、WebSocket のテスト |
| `tools/gate/run.sh cpu docker compose exec -T web bun run build` | 型チェックと本番向け画面ビルド |
| `tools/gate/run.sh cpu docker compose exec -T web bun run test --maxWorkers=4` | Vitest の全テスト |
| `tools/gate/run.sh cpu docker compose exec -T web bun run sim` | AI ドライバーの走行計測 |
| `tools/gate/run.sh cpu docker compose exec -T web bun run handling` | 加速・制動・ドリフト・壁接触の計測 |
| `tools/gate/run.sh gpu docker compose run --rm --build gpu check-game` | 実 GPU で E2E を実行。ソフト描画は [検証手順](./docs/wiki/devcontainer.md) を参照 |

デバッグ用 URL パラメータは `?autodrive=1`（AI 自動運転）、`?timescale=4`（時間加速）、`?webgl=1`（WebGL 2 強制）。

---

## ライセンス・クレジット

コース・車両・3D モデル・地形・効果音は本プロジェクトの自作です。
フリーモードの街は、国土交通省 PLATEAU・国土地理院 標高タイル・© OpenStreetMap contributors・東京都デジタルツイン実現プロジェクト 区部点群データ（CC BY 4.0）のデータを加工して作っています（`frontend/public/city/` の派生データと `frontend/src/game/city/plantEdges.json` は ODbL）。
路面・地面・岩等の写真テクスチャは ambientCG（CC0）、VVVF 合成は VVVF-Simulator の移植（非商用利用規約準拠）、ライバル音声は Supertonic 3（OpenRAIL-M）、フォントやライブラリの詳細ライセンスは [docs/ASSETS.md](./docs/ASSETS.md) を参照してください。
