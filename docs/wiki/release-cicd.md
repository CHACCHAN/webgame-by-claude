# リリース手順と CI/CD（GitHub Actions → GHCR）

[← Wiki ホームへ戻る](../README.md)

---

## 1. リリース全体フロー

```mermaid
flowchart LR
  Dev["開発・検証<br/>(Docker Compose / 実 GPU)"]
  Bump["バージョン更新<br/>(frontend/package.json / Chart.yaml)"]
  Push["GitHub へ Push &<br/>GitHub Release 公開 (vX.Y.Z)"]
  CI["GitHub Actions<br/>Compose で game + helm"]
  IMG["GHCR へ Image Push<br/>ghcr.io/<owner>/touge-nocturne:X.Y.Z"]
  HELM["GHCR OCI へ Helm Push<br/>oci://ghcr.io/<owner>/charts/touge-nocturne:X.Y.Z"]
  ANS["手動 Ansible 実行<br/>helm upgrade --install --version X.Y.Z"]
  K3S["k3s 本番稼働＆確認"]

  Dev --> Bump --> Push --> CI --> IMG --> HELM --> ANS --> K3S
```

---

## 2. バージョン更新箇所チェックリスト

アプリの版は [frontend/package.json](../../frontend/package.json) の `version` で決まる。[API](../../backend/src/catalog.ts) と Vite が同じ値を読み、Release がイメージとチャートに使う。手元での Helm 検証用に [Chart.yaml](../../charts/touge-nocturne/Chart.yaml) の `version` と `appVersion` も合わせる。Bun の依存を更新した場合は該当する `bun.lock` を一緒にコミットする。

修正はパッチ、新機能や画面追加はマイナー、メジャーはオーナーの指示で上げる。公開スイッチの変更は [release.ts](../../frontend/src/game/release.ts) と [game.ts](../../backend/config/game.ts) の両方に反映する。コミット、リモートへの push、リリース公開、クラスタへの反映は別の作業であり、公開や反映はオーナーの依頼を受けて行う。

## 3. リリース前のローカル検証

[開発環境](./devcontainer.md) でゲームを起動し、リポジトリのルートから実行する。

```bash
tools/gate/run.sh cpu docker compose exec -T api bun run typecheck
tools/gate/run.sh cpu docker compose exec -T api bun run test ./tests
tools/gate/run.sh cpu docker compose exec -T -w /webgame-by-claude/frontend api bun tools/roam-smoke.ts
tools/gate/run.sh cpu docker compose exec -T web bun run build
tools/gate/run.sh cpu docker compose exec -T web bun run test --maxWorkers=4
tools/gate/run.sh gpu docker compose run --rm --build gpu check-game
tools/gate/run.sh cpu docker build --target runtime -t touge-nocturne:local .
```

- 描画・モデルの変更時は [実 GPU 検証](./blender-and-gpu.md) に従い、ガレージから走行、やり直し、別コースまでを WebGPU で 3 回、WebGL 2 でも確認する。走行画像の目視を含める。
- DB 変更時は新規 DB と旧版のコピーで移行と再起動を確認し、記録とゴーストの整合を検査する。復元手順は [運用ガイド](./operations-runbook.md) にある。
- 検証結果と実施していない項目を [PROGRESS.md](../PROGRESS.md) に記録する。オーナー向け報告に版を含める。

## 4. GitHub Actions

[CI](../../.github/workflows/ci.yml) は main への push、main 宛ての PR、手動実行、公開処理からの呼び出しで動く。

| ジョブ | 検証内容 |
|---|---|
| `game` | Compose の全設定、DB と Bun の起動、Hono の型とテスト、フリーモード通信、React のビルドと Vitest、Playwright の型 |
| `helm` | コンテナ用シェルの構文、既定値と例示値での Helm lint と template |

CI に実 GPU は含まれない。ブラウザでの E2E は上のコマンドで実施する。

[Release](../../.github/workflows/release.yml) は GitHub Release の公開または手動実行で **GHCR に書き込む**。`checks` が上の CI を呼び、成功後に `publish` が次の処理を行う。

1. アプリの版を読み、Release 経由なら先頭の `v` を取り除いたタグと照合する。不一致なら配布を止める。
2. チャートのイメージ参照を配布先に合わせ、既定値と例示値で lint と template を実行する。
3. Buildx が `runtime` ターゲットを Linux amd64 向けにビルドし、SBOM と provenance を付けて `ghcr.io/<owner>/touge-nocturne:<version>` に公開する。安定版のみ `latest` も更新する。
4. 同じ版のチャートを `oci://ghcr.io/<owner>/charts/touge-nocturne` に公開し、導入コマンドを Actions のサマリーに出す。

---

## 5. リリース後の反映手順（Ansible）

1. GitHub Actions の `Release (GHCR Image & Helm OCI Chart)` が緑になったことを確認。
2. インフラプロジェクトの Ansible でチャートバージョンを `<version>` に上げて `helm upgrade --install` を実行。
3. [本番デプロイ・運用ガイド](./deploy-k3s-helm.md#デプロイ後の動作確認チェックリスト) の確認（`/api/health`, `/api/content`, `leaderboard`, `llm:check`, 公開画面のバンドル確認）を行う。

---

## 6. 関連ページ

- [本番デプロイ・運用ガイド（k3s / Helm / Ansible）](./deploy-k3s-helm.md)
- [システム構成・モジュラモノリス設計](./architecture.md)
- [3D モデル制作（Blender）と実 GPU 検証](./blender-and-gpu.md)
