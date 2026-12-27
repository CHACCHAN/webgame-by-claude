# 3D モデル制作（Blender）と実 GPU 検証

[← Wiki ホームへ戻る](../README.md)

---

## 1. 3D モデル制作の方針

- 車両・鉄道・バイク・戦闘機・戦車・生き物・背景小物・道路設備・樹木は **すべて Blender Python スクリプトによる自作** です（第三者アセットを「自作」として混入させないこと。出典とライセンスは [docs/ASSETS.md](../ASSETS.md) で管理）。
- ビルド済みの最適化 GLB（`meshopt`＋WebP テクスチャ）を `frontend/public/models/` にコミットするため、**本番コンテナやビルド時に Blender は不要**です。
- 新しい車両モデルをゲームに組み込む際は、比較シート画像をオーナー確認のうえで取り込みます（写真の画素はコミット禁止）。

---

## 2. Blender モデルのビルド手順

[開発サービスを起動](./devcontainer.md)してから、ルートで次を実行する。`models` の作業ディレクトリは `frontend/`。Blender 5.2.3 LTS、システムの Python と PIL・NumPy・OpenCV、Noto CJK、ffmpeg を含む。スクリプトは `tools/blender/` にあり、`frontend/tools/blender-models.cjs` が Blender と glTF-Transform を呼ぶ。

```bash
tools/gate/run.sh cpu docker compose run --rm --build models blender --version
tools/gate/run.sh cpu docker compose run --rm models bash
# 以下は models のシェルで実行する。種類と ID は対象に置き換える
node tools/blender-models.cjs <kind> [id1,id2,...] [--render [出力先ディレクトリ]]
```

生成した GLB はワークスペースに残る。比較画像は `../.devcontainer/data/review/` 以下へ出力する。`/tmp` はコンテナ終了時に消える。

複数のIDはカンマ、空白、両方の混在に対応する。たとえば `node tools/blender-models.cjs jets f15c f15j` で
単座・複座の計4機を作る。IDはすべて `--render` より前に指定し、省略するとその種類の全モデルを作る。
Pythonの例外は生成時に停止して表示する。途中の種類で失敗した場合は、完了済みのファイルも `git status` で確認する。
F-15Cの更新後は `bun tools/parked-jets.ts` で駐機用も再生成する。書き込まずに両者の整合を確かめるときは
`bun tools/parked-jets.ts --check` を使う。GLBのバイト列を比較するため、ツールや圧縮ライブラリの版も揃える。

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

### 写真に形を合わせる

開発サービス起動後、必要なときだけ `fit` を使う。Blender 用の Python とは独立した環境で [計測ツール](../../tools/blender/fit/README.md) を実行する。通常の開発と配布にはこのイメージを使わない。

```bash
# リポジトリのルートで実行。初回は依存を取得し、既知の形で計測誤差を検査する
tools/gate/run.sh cpu docker compose run --rm --build fit
tools/gate/run.sh cpu docker compose run --rm fit node --test tools/blender/fit/glb.test.cjs
tools/gate/run.sh cpu docker compose run --rm fit bash
# 以降は fit のシェル内。作業ディレクトリはリポジトリのルート
"$PY" "$F/subject.py" e5
```

作業場所 `$FIT_HOME` はコンテナ内の `/fit`。ホストでは `.devcontainer/data/fit/` に残る。参照写真は `/fit/<id>/ref/` に置き、Git には数値や自作のスクリプトだけを保存する。

### 車両を追加・改修したときの必須ステップ

1. `models` で `node tools/blender-models.cjs <kind> <id> --render ../.devcontainer/data/review/<id>` を実行する。
2. `bun tools/vehicle-stats.ts <id>` で諸元を測り直し、`exit` で制作シェルを抜ける。
3. 次節の `gpu` シェルで `node tools/thumbs.cjs <id>` を実行し、ガレージのサムネイルを更新する。
4. `node tools/paint-drawn.cjs <id>` で塗装の切り替えとレース中の描画を確認する。

`tools/blender/props/prop_kit.py` などの `/usr/bin/python3 -I` は `models` イメージのシステムパッケージを使う。

---

## 3. 実 GPU 検証コマンド一覧

`gpu` はホストの `/dev/dri` と、検証用イメージの Chromium を使う。`e2e/bun.lock` と [Dockerfile](../../Dockerfile) の Playwright の版を揃える。次の一行でビルド、オフライン preview、ガレージとレースの検査を行える。

```bash
tools/gate/run.sh gpu docker compose run --rm --build gpu check-game --gpu-errors
```

画像は `.devcontainer/data/browser/gpu/` に残る。下の個別検査は同じコンテナ内で preview を起動してから実行する。`PW_MODULE` は Compose が設定する。`API_PROXY` を到達しないポートに固定し、走行検査が記録を送らないようにする。

```bash
tools/gate/run.sh gpu docker compose run --rm --build gpu bash
# 以下は gpu のシェル内
(cd e2e && bun install --frozen-lockfile --ignore-scripts)
cd frontend
bun run build
export API_PROXY=http://127.0.0.1:9 URL=http://127.0.0.1:4173/
export OUT=/webgame-by-claude/.devcontainer/data/browser/manual
mkdir -p "$OUT"
bun run preview --host 127.0.0.1 --port 4173 --strictPort &
```

起動を確認してから下表のコマンドを実行し、完了後は `exit` する。

### 検証スクリプト

| 目的 | コマンド（`frontend/` にて実行） |
|---|---|
| **GPU エラー＆レースカメラ追従チェック（必須）** | `node tools/gpu-errors.cjs` |
| **WebGL 2 バックエンド検証** | `QUERY='?webgl=1' node tools/gpu-errors.cjs` |
| **スマホ画質「低」（DPR 3）検証** | `PHONE=1 SET='{"quality":"low"}' node tools/gpu-errors.cjs` |
| **エドワーズ＆戦闘機検証** | `COURSE=edwards VEHICLES=hayate,f15j,su47,f15j node tools/gpu-errors.cjs` |
| **戦車（照準・砲撃・ポーズ）検証** | `TANK=type10 node tools/tank-check.cjs /tmp/tank-check` |
| **WebGPU → WebGL 2 自動フォールバック検証** | `node tools/backend-fallback.cjs` |
| **フレーム時間比較（対比較）** | `node tools/perf-frame.cjs` |
| **描画パスごとの GPU 時間（WebGPU）** | `node tools/perf-pass.cjs` |
| **全コース × 時刻の定点スクリーンショット** | `node tools/shots.cjs <label> $OUT` |

- 描画・シェーダー・モデルに触れた場合は、`gpu-errors.cjs` を **WebGPU で 3 回＋`QUERY='?webgl=1'` でも実行** し、レース中の画像を最低 1 枚は目視確認します（テストだけでは「カメラがガレージに置き去りになる」等の視覚的不具合を見逃すため）。

---

## 4. リソース・並行実行ルール

- Blender と GPU ブラウザを同時に走らせない。重い処理はエディタ側の `tools/gate/run.sh cpu|gpu` を経由し、Blender は最大 4 スレッドとする。
- GPU の確認はホストまたは `docker compose run --rm --no-deps gpu ls -la /dev/dri` で行う。GPU のないホストでは `e2e` を使う。ソフト描画の値を実 GPU の測定値に混ぜない。

---

## 5. 関連ページ

- [開発環境（DevContainer・GPU・ホスト IP プレイ）](./devcontainer.md)
- [リリース手順と CI/CD（GitHub Actions → GHCR）](./release-cicd.md)
- [docs/ASSETS.md](../ASSETS.md)
