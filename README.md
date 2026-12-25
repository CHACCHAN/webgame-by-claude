# TOUGE NOCTURNE ― 朧峠

ブラウザ向け 3D ダウンヒルレースゲーム（Three.js WebGPU / WebGL 2 + Rapier 物理 + Laravel 13 + Reverb オンライン対戦）。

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

## 開発の始め方（DevContainer ＋ ホスト IP プレイ）

`.devcontainer/` に Debian 13 ベースの開発環境（Node 26 / PHP 8.4 / Blender 5.2.3 LTS / AMD GPU パススルー / Playwright Chromium / PostgreSQL 16）を用意しています（本番・CI は Node 24 / PHP 8.3）。ルート `Makefile` からテスト・ビルド・開発起動をまとめて実行できます（`make help`）。

1. VS Code でリポジトリを開き、`Dev Containers: Reopen in Container` を実行します。
2. コンテナ内で API・Reverb・Vite を起動します：

```bash
# Laravel API
cd /webgame-by-claude/backend
php artisan migrate --force && php artisan db:seed --force
php artisan serve --host=127.0.0.1 --port=8000

# Laravel Reverb（オンライン対戦を使う場合・別ターミナル）
cd /webgame-by-claude/backend
php artisan reverb:start --host=127.0.0.1 --port=8080

# Vite 開発サーバー（別ターミナル）
cd /webgame-by-claude/frontend
npm run dev
```

3. ブラウザから `http://<ホストIP>:5174`（`DEV_VITE_PORT` で変更可）を開いてプレイできます。
   - GPU パススルーや WebGPU（Secure Context）の注意点は [docs/wiki/devcontainer.md](./docs/wiki/devcontainer.md) を参照してください。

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
- 通信は Laravel Reverb（WebSocket / `/app/` 経由）。WebSocket が使えない環境でもロビーと結果はポーリングで同期します。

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
- `backend/` — PHP 8.3+ / Laravel 13 API（プレイヤー・記録・ランキング・ゴースト・対戦ルーム・Authentik OIDC・LLM 中継・AI 窓口）+ Laravel Reverb
- `tools/` — オフライン素材生成パイプライン（`tools/blender/` 自作 3D モデル、`tools/vvvf/`・`tools/vvvf-ref/` VVVF 定義・参照実装）
- `Dockerfile` & `docker/rootfs/` — 本番モジュラモノリス統合イメージ（nginx + Vite ビルド + PHP-FPM 8.3 + Reverb + TTS 取得 + 日次バックアップ、非 root `www-data`）＋ `docker/certs/`
- `charts/touge-nocturne/` — k3s 本番用 Helm チャート＆説明書（`NetworkPolicy`・非 root `securityContext` 対応）
- `.devcontainer/` — Debian 13 DevContainer（GPU パススルー・Blender 5.2・Playwright Chromium・PostgreSQL）
- `.github/workflows/` — CI および Release 連動 GHCR イメージ & Helm OCI 自動公開 CI/CD
- `e2e/` — Playwright E2E テスト（`e2e/tsconfig.json`）
- `docs/` — プロジェクト Wiki・設計・素材台帳
- ルート設定 — `Makefile`（共通タスク）、`.editorconfig`、`.gitattributes`

---

## 開発者向けコマンド（`frontend/` で実行）

| コマンド | 内容 |
|---|---|
| `npm run typecheck` / `npm test` | TypeScript 型チェック・Vitest 単体テスト |
| `npm run sim` | AI ドライバーで全車種・全難易度をヘッドレス走行させて計測 |
| `npx tsx tools/sim-duel.ts [車:難易度] [車:難易度]` | AI 2 台の当たり判定付き対戦検証（`COURSE=` でコース指定） |
| `npx tsx tools/handling-feel.ts [車種]` | 加速・制動・ドリフト・壁接触の操縦性計測 |
| `npm run seed:bots` | CPU ライバルの記録とゴーストを再生成 |

デバッグ用 URL パラメータ: `?autodrive=1`（AI 自動運転）、`?timescale=4`（時間加速）、`?webgl=1`（WebGL 2 強制）。

---

## ライセンス・クレジット

コース・車両・3D モデル・地形・効果音は本プロジェクトの自作です。
フリーモードの街は、国土交通省 PLATEAU・国土地理院 標高タイル・© OpenStreetMap contributors のデータを加工して作っています（`frontend/public/city/` の派生データは ODbL）。
路面・地面・岩等の写真テクスチャは ambientCG（CC0）、VVVF 合成は VVVF-Simulator の移植（非商用利用規約準拠）、ライバル音声は Supertonic 3（OpenRAIL-M）、フォントやライブラリの詳細ライセンスは [docs/ASSETS.md](./docs/ASSETS.md) を参照してください。
