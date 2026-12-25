# 3D モデル制作（Blender）と実 GPU 検証

[← Wiki ホームへ戻る](../README.md)

---

## 1. 3D モデル制作の方針

- 車両・鉄道・バイク・戦闘機・戦車・生き物・背景小物・道路設備・樹木は **すべて Blender Python スクリプトによる自作** です（第三者アセットを「自作」として混入させないこと。出典とライセンスは [docs/ASSETS.md](../ASSETS.md) で管理）。
- ビルド済みの最適化 GLB（`meshopt`＋WebP テクスチャ）を `frontend/public/models/` にコミットするため、**本番コンテナやビルド時に Blender は不要**です。
- 新しい車両モデルをゲームに組み込む際は、比較シート画像をオーナー確認のうえで取り込みます（写真の画素はコミット禁止）。

---

## 2. Blender モデルのビルド手順

DevContainer 内では `BLENDER=/opt/blender/blender`（Blender 5.2.3 LTS、`agents` feature 提供）・システム `/usr/bin/python3`（apt 導入の `python3-pil` / `python3-numpy` / `python3-opencv`）・Noto Sans CJK / DejaVu / Liberation フォントがすべて揃っています。
Blender スクリプト本体はリポジトリ直下の `tools/blender/` に配置され、ビルド呼び出しスクリプト `frontend/tools/blender-models.cjs` から実行します。

```bash
cd /webgame-by-claude/frontend

# 汎用ビルダー（GLB 生成 → glTF-Transform 最適化まで自動実行）
node tools/blender-models.cjs <kind> [id1,id2,...] [--render [出力先ディレクトリ]]
```

複数のIDはカンマ、空白、両方の混在に対応する。たとえば `node tools/blender-models.cjs jets f15c f15j` で
単座・複座の計4機を作る。IDはすべて `--render` より前に指定し、省略するとその種類の全モデルを作る。
Pythonの例外は生成時に停止して表示する。途中の種類で失敗した場合は、完了済みのファイルも `git status` で確認する。
F-15Cの更新後は `npx tsx tools/parked-jets.ts` で駐機用も再生成する。書き込まずに両者の整合を確かめるときは
`npx tsx tools/parked-jets.ts --check` を使う。GLBのバイト列を比較するため、ツールや圧縮ライブラリの版も揃える。

| `kind` | スクリプト配置先（リポジトリルート基準） | 出力先（`frontend/` 基準） |
|---|---|---|
| `trains` | `tools/blender/<id>.py`（`--variant` で路線別カラー対応） | `public/models/trains/<id>.glb` |
| `cars` | `tools/blender/cars/<id>.py` | `public/models/cars/<id>.glb` |
| `bikes` | `tools/blender/bikes/<id>.py` | `public/models/bikes/<id>.glb` |
| `jets` | `tools/blender/jets/<id>.py` | `public/models/jets/<id>.glb` |
| `tanks` | `tools/blender/tanks/<id>.py` | `public/models/tanks/<id>.glb` |
| `creatures` | `tools/blender/creatures/roach.py` | `public/models/roach/roach.glb` |
| `props` | `tools/blender/props/<id>.py` | `public/models/props/<id>.glb` |
| `roadside` | `tools/blender/roadside/<id>.py` | `public/models/roadside/<id>.glb` |
| `nature` | `tools/blender/nature/<id>.py` | `public/models/nature/<id>{,.lite}.glb` |

### 車両を追加・改修したときの必須ステップ

1. **モデル生成**: `node tools/blender-models.cjs <kind> <id> --render /tmp/<id>-render`
2. **走行諸元の計測更新**（未更新だと `vitest` が失敗します）:
   ```bash
   npx tsx tools/vehicle-stats.ts <id>
   ```
3. **ガレージ用サムネイル再生成**（`vite preview` 起動中に実 GPU で撮影）:
   ```bash
   node tools/thumbs.cjs <id>
   ```
4. **塗装反映チェック**（全ペイント切替＋レース画面でのエラー確認）:
   ```bash
   node tools/paint-drawn.cjs <id>
   ```

> **テクスチャスクリプトの注意点**: `tools/blender/props/prop_kit.py` などは `/usr/bin/python3 -I`（ユーザー site-packages を無視する隔離モード）でシステム側の `PIL` と `/usr/share/fonts/opentype/noto/NotoSansCJK-*.ttc` を呼び出します。DevContainer では `.devcontainer/Dockerfile` で `python3-pil` / `python3-numpy` / `python3-opencv` をシステムパッケージとして導入済みです。

---

## 3. 実 GPU 検証コマンド一覧

DevContainer には Playwright Chromium（`postCreateCommand.sh` が作成する動的シンボリックリンク `CHROME=/opt/chrome/chrome`）と `playwright-core`（`PW_MODULE=/opt/node/lib/node_modules/@playwright/cli/node_modules/playwright-core`）が事前設定されています。

### 事前準備（オフラインプレビューの起動）

```bash
cd /webgame-by-claude/frontend
npm run build
API_PROXY=http://127.0.0.1:9 npx vite preview --host 127.0.0.1 --port 4173 --strictPort
```

> **重要**: `API_PROXY=http://127.0.0.1:9` を必ず付け、検証中のリクエストが本番 API に届かないようにします。

### 検証スクリプト

| 目的 | コマンド（`frontend/` にて実行） |
|---|---|
| **GPU エラー＆レースカメラ追従チェック（必須）** | `OUT=/tmp/gpu-shots node tools/gpu-errors.cjs` |
| **WebGL 2 バックエンド検証** | `QUERY='?webgl=1' node tools/gpu-errors.cjs` |
| **スマホ画質「低」（DPR 3）検証** | `PHONE=1 SET='{"quality":"low"}' node tools/gpu-errors.cjs` |
| **エドワーズ＆戦闘機検証** | `COURSE=edwards VEHICLES=hayate,f15j,su47,f15j node tools/gpu-errors.cjs` |
| **戦車（照準・砲撃・ポーズ）検証** | `TANK=type10 node tools/tank-check.cjs /tmp/tank-check` |
| **WebGPU → WebGL 2 自動フォールバック検証** | `node tools/backend-fallback.cjs` |
| **フレーム時間比較（対比較）** | `node tools/perf-frame.cjs` |
| **描画パスごとの GPU 時間（WebGPU）** | `node tools/perf-pass.cjs` |
| **全コース × 時刻の定点スクリーンショット** | `node tools/shots.cjs <label>` |

- 描画・シェーダー・モデルに触れた場合は、`gpu-errors.cjs` を **WebGPU で 3 回＋`QUERY='?webgl=1'` でも実行** し、レース中の画像を最低 1 枚は目視確認します（テストだけでは「カメラがガレージに置き去りになる」等の視覚的不具合を見逃すため）。

---

## 4. リソース・並行実行ルール

- **Blender と GPU Chrome を同時に実行しない**（VRAM・RAM 枯渇や OOM によるハング防止）。
- 重い Blender ベイクや GPU 検証の前には `free -m` で **空きメモリ 2.5 GB 以上** を確認する。
- DevContainer 内で `/dev/dri` が有効か確認するには `ls -la /dev/dri` および `vulkaninfo --summary | grep deviceName` を実行します（`Radeon RX 5700 XT` 等が出れば実 GPU が有効、`llvmpipe` のみならソフト描画）。

---

## 5. 関連ページ

- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
- [docs/ASSETS.md](../ASSETS.md)
