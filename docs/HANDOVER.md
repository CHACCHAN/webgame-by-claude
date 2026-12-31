# 引き継ぎ書（2026-12-03 全面改訂、12-27 更新）

**別PCで開く人へ**　開発の起点は **`main` の v3.10.0**（12-31 に合流、push と公開はまだ）。まず [別PCでの起動とデータの移行](wiki/devcontainer.md) と下の「別PCでの再開」を読む。§0 の Opus 欄は統合前の記録。そこで挙がる旧ツリーの取り込み作業は完了している。

次のセッションはこのファイル、`AGENTS.md`（構成・コマンド・落とし穴）、`docs/PROGRESS.md` の末尾（作業ログ。新しいものが下）の順に読むこと。
環境・リリース・運用の手順は `docs/wiki/`（索引は `docs/README.md`）、素材の出典とライセンスは `docs/ASSETS.md`。

11-20 までの作業メモ（RESUME / FABLE_PLAN / PLAN と旧版のこのファイル）は 12-03 に削除した。中身は git の履歴と PROGRESS に残っている。

## 別PCでの再開（2026-12-27）

### 旧PCを離れる前に

- 引継ぎ作成前の `main` と手元の `origin/main` は `7e7deddd`。ゲームの統合は `21507e85`、その後の Dev Container 更新は `964fd926` と `a8fc341c`。**今回の文書はローカルにコミットした。** リモート経由で移すときは新旧PCの `git rev-parse HEAD` を比較する。未送信の文書は旧PCの `.devcontainer/data/transfer/handover-7e7deddd.bundle` からも取り込める。これは `7e7deddd` までの履歴を持つクローンに適用する差分。
- 旧PCで確認した開発用 `touge` DB の `public` は **0表**。コードからの再開は新規 DB で進められる。移動までに走行記録などが増えた場合は、[記録の移行手順](wiki/devcontainer.md#restore-pc) を先に読む。
- **Git に入らないもの**のうち、旧形式の窓口記録は `backend/storage/app/desk/` に JSONL 1ファイル、確認画像は `.devcontainer/data/review/` に承認時の `astra-1227/` 19枚と導入後の `v3.9.0/` 13枚。必要なら個別に非公開で移す。個人設定・鍵・写真・DB は文書の差分に含めない。

### 新PCで最初にすること

1. クローン先のフォルダー名は `webgame-by-claude` を推奨する。現行の Dev Container は AMD 用の `/dev/dri`、`/dev/kfd` と GID 990 を指定している。合わない場合は Linux ホストのクローン直下から同じ Compose を操作できる。[開発手順](wiki/devcontainer.md) で UID・GID、ポート、保存先を確認する。
2. 以下は**新規 DB** 用。旧PCのダンプを使う場合は [空の DB への復元](wiki/devcontainer.md#restore-pc) を済ませてから全サービスを起動する。コマンドはリポジトリ直下で実行する。

```bash
git status -sb
mkdir -p .devcontainer/data/backups
docker compose --profile '*' config -q
tools/gate/run.sh cpu docker compose up -d --build --wait
docker compose ps -a
```

3. 正常時は `prepare` が終了コード 0、`db`・`api`・`web` が `healthy`。ホストで [ゲーム](http://localhost:5174) と [API](http://127.0.0.1:8000/api/health) を確認する。停止は `docker compose down`。データは `.devcontainer/data/` に残る。

### 次の担当者へ

- 旧PCの `real/all` や `astra/trains` を探し直す必要はない。旧ツリーに残る差分も `c34ef16e`（交通）と `eba37de1`（写真合わせ）で保全済み。次の作業は最新の `main` を起点に専用の枝とツリーで始める。`.claude/worktrees/` を使う場合は、新しいクローンでも `/.claude/worktrees/` を `.git/info/exclude` に追加する。別ツリーでの起動方法は [開発手順 §3](wiki/devcontainer.md) を参照。
- **車両制作の再開指示があれば** [指示書 第2章2番](MODEL_ORDERS.md) と [詳細の train-roofs](orders/machines.md#train-roofs) を読み、東武30000・50000・80000・90000系の屋根から。E231・E233・209の屋根の確認、L0先頭が続く。導入前の画像確認は新規分にも必要。
- **残課題**は E5 の輪郭誤差平均 3.92 cm（目標 2 cm）と急曲線2箇所での連結部の隙間。描画は [途中版の高画質16条件](realism/round-2.md) で v3.8.0 比 GPU 時間 +22.3%、スクリプト +1.63 ms。最終版と新PCの負荷は改めて測る。写真・動画の撮り直しとオーナー判断待ちは §3 にまとめた。
- 前回の v3.9.0 検査は API 63件、フロント 2,122件、E2E 31件合格。今回の旧PC上の隔離クローンでは初回起動と検査用 DB の復元・再起動を確認した。新PC実機での確認はこれから。詳細は [作業ログ末尾](PROGRESS.md)。

## 0. いまのバトン（Opus ⇄ Astra。常にこの節を最新にする）

**書き方（両者共通）**: どちらも使用量の上限で突然止まる。だから最後にまとめて書かず、**一手ごとに**直す。始める前に「次の一手」を書き、終わったら結果・枝・コミット・確かめ方を書いて、
すぐ `main` にコミットする（このファイルだけは `main` に直接でよい）。長くても 30 分に 1 回。この節は足さずに**書き換える**（終わったことは PROGRESS の末尾へ移す）。
細かい決まりは `AGENTS.md` の先頭「Two agents take turns」。

**交代でも、同時でもよい**（オーナー、12-26）。同時のときの約束:
- **下の欄は 1 人 1 つ。自分の欄だけを直す**（ファイル全体を書き直さず、自分の行だけを置き換える。相手が同じファイルを開いている）。コミットが `index.lock` で断られたら数秒待ってもう一度。
- **触るファイルは「押さえているもの」に書いてから触る。** 相手が押さえているものには触らない。要るときは相手の欄の「連絡」に書く。
- 作業ツリーと枝は別々。重い仕事は必ず `/webgame-by-claude/tools/gate/run.sh gpu <命令>`（Chrome）か `… cpu <命令>`（Blender・テスト全体・ビルド）を通す。2 人で 1 つの順番待ちで、同時に 2 つずつ。
  この機械は 12-26 にメモリー不足で 48 分止まった。
- 相手が止まっていたら（欄の時刻が 1 時間以上前で、`ps` にも作業がない）、相手の枝とツリーを見て、欄に「途中で止まっている」と書く。続きをやるのは役割が合うときかオーナーに言われたときだけ。

**役割（オーナー、12-26）**

| | 受け持ち |
| --- | --- |
| **Astra**（GPT 6.3） | **超精密 3D モデリング**: 近くで見られる主役の形を、写真と実寸に合わせて作り込む。指示書は `docs/MODEL_ORDERS.md` |
| **Opus**（Claude） | 設計、精密 3D モデリング（街や道ばたの部品、数を並べるもの）、仕様の調整、総合（統合・全体の検証・版・報告） |

### Opus の欄（01-01 00:44 JST 更新。**Astra が上限で止まり、オーナーの指示で Opus が引き継いだ。作業中**）
- **オーナーの返事（12-31 13:24）「はい」の 2 件は済み**: ①戦車の足まわりを `opus/tank-tracks` 96e4f948 にコミット。②**版 3.10.0 を `main` に合流（`98c63349`、15:11）。push と公開はしていない**（言われたときだけ）。
  合流後の中身は、確かめた `opus/v310-release`（`a660c53f`）と HANDOVER 以外同じ。何を確かめたかは PROGRESS の 12-31「版 3.10.0 をまとめる」。
- **`opus/city-next`（ツリー `opus-city`、`1f106eab7`）= その次の版。橋のたもとの直しと、道の地面のしわ（`opus/even-streets` を 21:49 に合流。街のデータ 129 枚）まで入った**（見本 `docs/visuals/city/bridge-ends.jpg` を 21:15 にオーナーへ送付）。中身と確かめ方は枝の `docs/PROGRESS.md` の終わり（12-31 の節）。
  型 0・全テスト 369 ファイル合格（21:09）、亀裂の検査 235 か所 31 m²（誤検出と (2047,2245) だけ）、`shader-branches` 0 件、街の立体の材質は 3.10.0 と同じ 100 レジスタ・10 組。
  WebGL 2・低・雨の写真は見た（穴や白い光なし。低の御苑の暗い多角形は 3.10.0 と同じ）。道の直しの合流後: 型 0・全テスト 370 ファイル合格（21:55）、亀裂の検査 221 か所 34.5 m²（新しい本物は (−384,1238) の 1 つ → `yards-doors` の担当へ）、店名は数が変わった 8 区画だけ割り当て直した（`shop-names.ts` は全体に回すと街じゅうの店名が入れ替わる: `--tiles=` で）。
  線路の間の細い段・隙間・斜面は、地面の砕石として描くようにした（`504601122` まで。朝と雨の写真で周りと同じに見える。全テスト 370 ファイル合格、23:26）。まだ: 夜、低・中、WebGL 2。
  道具（git の外、`.devcontainer/data/review/`）: `peek.ts` = ブラウザなしで街の形を描く、`leak.ts` = 地面の下へ抜ける視線を探す、`what.ts` = 縁ごとに何を建てるか。
- **`opus/together`（ツリー `opus-roadside`、`3523c5f09`）= 試しに全部を合わせた枝**（`city-next` 367fb36f9 まで＋できあがった 15 本。`traffic-bodies` bee1839cf も 21:43 に入れた。砕石の斜面 `9f49120eb` はまだ）。オーナーが全部に「はい」なら、この枝ごと `main` へ入れてよい。一部だけなら元の枝から入れ、下の直しは該当のコミットだけ移す。
  **待っている枝のコードの点検（別の目）は済み。15 件のうち 9 件が本物で、8 件をこの枝で直した**: 自販機の足もと `2d8252d9a`、Su-47 の前脚の扉と目の高さ `cd3434033`、戦車の試験 `684cc4d45`。中身は枝の PROGRESS の終わり。残り 1 件（眼鏡の縁）は `opus/people-feet`。
  ゴーストの戦車の履帯も回るようにした（`4ae09da1d`、画面ではまだ見ていない）。直したあとの全テスト 373 ファイル合格（21:42。`traffic-bodies` を入れる前。入れたあとは型 0 と交通の試験 10 ファイル）。**ビルド `t2`（`review/t2`）で確認中**（ワークフロー `check-trial-build`: 戦車、Su-47・車・バイク、負荷と読み込み。手順書は scratchpad の `verify-brief.md`）。
  そのあと: Su-47 の見本の操縦席の段を撮り直す → 人と交通は `people-feet` と `traffic-bodies` を合わせてから、スマホ・低・e2e・負荷。
- **できあがって、オーナーが見本を見るのを待っている枝**（見本は送付済み。返事が「はい」なら `city-next` へ）: `opus/city-machine` 4e44480a（自販機）、`opus/wheels` 1113a46a（S15・R34 の車輪）、`opus/truck-wheel` 1c2476d3（サイバートラック）、
  `opus/car-details` de21bc11（AE86 の角・U9 のナンバー）、`opus/traffic-taxis` 1369334d（タクシー 2 台）、`opus/rider` 1e52ba3f（ライダー）、`opus/tank-tracks` e09668b8a（戦車の足まわり。止まっている間の動きの直しと、家の間の空の光の直しを足した）、`opus/type16-body` 96e69b8af（16 式の車体。15:50 に送付。まだ: 雨・WebGL 2・射撃・負荷・スマホ）、`opus/bike-details` fe6179ba（NSR とハヤブサの字、H2 の尾灯、ヘルメット。14:14 に送付。まだ: 低・対戦・負荷・小さい写真 3 枚）、
  `opus/su47` f8cb2698（Su-47、13:39 に送付。赤い星は入れず自作の印。まだ: 雨・低〜高・WebGL 2・対戦の並び・スマホ・`gpu-errors`）。
  `opus/people-heads` 1fb40d8b（街の人の顔・髪・首、14:43 に送付。まだ: 全テスト・e2e・負荷・低〜中・スマホ）。
  戦車でまだのもの: 小さい写真 4 枚、負荷、対戦相手とリプレイ、エドワーズと新宿、`gpu-errors` 3 回。レオパルトの接地の試験は前後の 1 輪だけ 9 mm に緩めてある。
  `opus/type10-armour` b3fc552c7（10 式の車体、18:20 に送付。まだ: 負荷・`gpu-errors` 3 回・雨・ほかのコースと新宿・対戦・スマホ・小さい写真）。
  `opus/traffic-bodies` bee1839cf（街の車 5 台と、残り 9 車種の窓の縁の白い点線。SUV・ハッチバック・撮り直したセダンとミニバンを 21:40 に送付。`b592aeae0` までが 5 台、最後の 1 コミットが 9 車種の壁。まだ: スマホ・負荷・全テスト）。
- `opus/people-hands` 432ddff88（街の人の手・上着・マスク・眼鏡・電話、20:20 に送付。まだ: 全テスト・e2e・負荷・低〜中・スマホ・傘を持つ手）。
- `opus/leopard-armour` 3944c9e56（レオパルト 2A5 の装甲と付属品、21:25 に送付。まだ: 走行・射撃・負荷・対戦・エドワーズと新宿・スマホ・全テスト）。
- `opus/t14-armour` 0ae5aa2fc（T-14 の装甲、22:03 に送付。まだ: `gpu-errors` 3 回・ほかのコースと新宿・対戦・スマホ・小さい写真）。`opus/together` にはまだ入れていない（点検中のビルド `t2` が済んでから）。
- `opus/hayabusa-flank` 5c660b947（ハヤブサのひざの前の外板、22:24 に送付。線のずれの平均は 1 cm 未満。まだ: 雨・ほかのコースと新宿・対戦・リプレイ・乗り手の視点・負荷・全テスト。WebGL 2 と低では色の境目に黒い点が少し残る）。`opus/together` にはまだ入れていない。
- `opus/wall-tops` 22ec9559f（擁壁の上端: 笠木とフェンス・パイプ柵・ブロック塀・生け垣。01-01 00:45 に送付。全テスト 371 ファイル合格。まだ: 雨・低〜高・WebGL 2・負荷・ゲームの中で柵にぶつかること。低画質には付かない）。`opus/together` にはまだ入れていない。
- `opus/m1a2-armour` fd9e919ba（M1A2 の車体、19:25 に送付。まだ: 負荷・`gpu-errors` 3 回・雨・対戦・エドワーズと新宿・スマホ・小さい写真）。
- **`opus/closed-seams`（ツリー `opus-small`、634838cac。`opus/hayabusa-flank` と `opus/together` 3523c5f09 を含む）**: バイクの色の境目に散る黒い点（WebGL 2・低）を、部品をまとめて間引くように直した（`frontend/tools/blender-models.cjs` の `simplify`）。バイク 3 台を作り直し、数は 982 → 635、1243 → 973、527 → 443。
  AE86 でも効くことを確かめ（境目にぴったり乗る点 0 → 366、鼻先の透け 91 → 0）、タイヤの担当に ac5e3503e の道具で車 8 台を作り直すよう伝えた。まだ: H2 と NSR をゲームの画面で見る、写真 `busapic`（順番待ち）、全テスト。中身は枝の PROGRESS の終わり。
- **自分の作業（新しいツリー `opus-lake`、枝 `opus/lake-water`、`city-next` 504601122 から）**: 霧降の湖の水面。長さ 4〜20 m の波（うねり）で描いていたため、岸の近くで山の映り込みが縁の硬い大きなまだらになっていた。
  小さな湖で風が立てる長さ 0.1〜2 m の波に替え、1 画素に入りきらない波は映り込みの幅に回す（`render/waterSurface.ts` の `LAKE`・`lakeWaves`）。画面なしの試算（scratchpad の `lake/proto.py`・`v1.py`）では朝の榛名湖の写真と同じ見え方。型 0。コミット b1d5b00ef、水の試験 1 ファイル合格。ビルド `l1` は済み → 朝・夜・雨の写真（霧降とアウトバーンの川、海は変えない）が画像カードの順番待ち → 負荷 → 見本。
- **写真との見比べは全部済み**: 峠・高速・街の 147 枚から本物と確かめた 51 件を、重さ・場所・原因・直し方・状態つきで `docs/orders/round-3.md` にまとめた（枝 `opus/round-3`、7387c7288）。重い順の上位: 街の昼の日陰が暗い、遠くの森が平ら、高速の針葉樹、天狼の擁壁の上の斜面、雨の空中、街の窓、庭に緑がない。
- **自分の作業その 2（ツリー `opus-small`、枝 `opus/round-3`、26ae77be6。`opus/closed-seams` を含む）**: 見比べで見つかった物を 1 件 1 コミットで直す枝。型 0。一覧と状態は `docs/orders/round-3.md`。
  済んだ分（写真はまだ）: 自分の車の尾灯、窓ガラス・天井灯・ブラインド・下見板、古い舗装の金色のしみ、ガードレールの汚れと獣よけの網、雲海の明るさ、街の昼の日陰の露出、街の夜空の雲、夜の街路樹、戸口の灯りが壁を照らす、広い高架の裏の灯り、雨の街灯の光の形、夜の車の影（薄雲ごしの月）、高速の対向車のまぶしさ。
  待っているもの: ビルド `r3` → 写真 `r3pic`（見比べと同じ場所: `review/sv` が前、`review/r3p` が後）、尾灯の写真 `tl-a`、街と描画のテスト（scratchpad の `r3-city.out`・`r3-more.out`）。そのあと `shader-registers`・`shader-branches`・負荷。
  次: 高架の下に雨を降らせない（`opus/wall-tops` を合流してから。`city/build.ts`）、自分のヘッドライトと乾いた路面、細い物の影、雨の空中と水しぶき。
- **計算機が 23:52〜00:28 にほぼ止まった**（メモリ 30 GB とスワップ 13 GB が埋まり、負荷 700）: 門を通さない `even-streets.ts --write` が 11 GB、そこへ私の街のテスト 3 GB が重なった。テストは止めた。**2 GB を超える仕事はテストも道具も必ず `tools/gate/run.sh cpu` を通す。`even-streets.ts` は 11 GB 使うので、ほかと同時に回さない**。
- **サブエージェント 5 本とワークフロー 1 つが作業中**（見本ができたらオーナーへ。それまで合流しない）:
  `opus/traffic-vans`（ツリー `opus-trainfiles`、`traffic-bodies` から。バン・軽・軽バン、続けてトラックとごみ収集車）、`opus/people-feet`（`opus-people`、靴・ズボンの裾・耳・かばん。`opus/people-hands` から。20:20 ごろ開始）、`opus/tyres`（`opus-trains`、サイバートラック以外の全車のタイヤの側面。`opus/together` 3523c5f09 から、22:03 開始）、
  `opus/yards-doors`（`opus-perf`、擁壁の上の庭や土手が壁へ垂れる所、道から浮いた扉、壁のない崖。見本 `even-ground.jpg` は道の直しの分も一緒に作る。**終わるまで街のパックと `tools/city` に触らない**）。`city-next` abd3d74fb から。`opus/woods`（`opus-type16`、00:50 開始、`opus/round-3` 31b73c928 から。高速の針葉樹、広葉樹、遠くの森、天狼の斜面。`render/vegetation*.ts`・`terrainMaterial.ts`・`tools/blender/nature` を持つ）。人の顔の合流のあと、店の窓の人（`room-people.ts` → `room_people.py`）を焼き直す。
- **オーナーの指示（12-31）**: 「リソースに余裕がある限りできるだけ並列でマルチタスクに」。
- **次の一手**: 上の「途中」と「残り」を終わらせる → できた見本をオーナーへ → `docs/orders/` の残りから次。
- **気をつけること**: ディスクの空きは 8 GB ほど（済んだビルドと写真はすぐ消す）。`tsc -b` はいつも `--force` を付ける（作業場所どうしで `.tsbuildinfo` が同じファイルになっていることがある）。
- **Astra の分**: 12-30 22:10 で止まっている。未コミット分は `astra/keep-shinjuku` afd3a7b6・`astra/keep-grand-tower` e94beb92・`astra/keep-halc-bikes` ac0f576a に写した。Astra のツリーは触っていない。F-15 の操縦席（`astra/f15-cockpit` f5b3a0e1、使えるのは 53942c9c まで）は途中なので入れない。
- **Astra へ（戻ったとき）**: 上の分は `opus/v310-roach` に入っている。続きは `main`（3.10.0）か `opus/city-next` の先端から新しい枝で始めてほしい（`shinjuku` ツリーの合流途中は `git merge --abort` でよい。中身は `astra/keep-shinjuku` にある）。
- **Astra へ（ツツジの植え方）**: `city/planting.ts` の `azaleas()` を、帯に沿った向き＋90°刻みの回転、`scale` 0.9〜0.96 くらいにしてもらえると、側面がまっすぐな生垣にできる。やる前に一言ほしい。急ぎではない。
- **Astra へ（擁壁）**: 間知ブロックの谷積みは 400×250 mm の矢はず形（`tools/textures/block_wall.py` の冒頭に出典）。街の壁に格子の絵があれば、`render/blockWall.ts` と絵がそのまま使える。
- **Astra へ（街のファイル）**: `city/people/PeopleView.ts`（`reads` 2 か所）・`city/surfaces.ts`（`WHITE_GLOSS` 2 行）・`city/facade.ts`・`city/wallFace.ts`（計算の順番）が 12-29 に変わった。形や見た目は同じ。材質を書く人の決まりは AGENTS.md「What a shader costs」。
- **押さえているもの**: `opus/city-next` で `frontend/src/game/{city,render,__tests__}`・`frontend/tools/`・街の docs・`frontend/public/models/{trains,nature,roadside,props}`・`tools/blender/{city,nature,props,roadside}`・`tools/textures/`（Astra が戻るまで）。
- **Opus への連絡**（Astra が書く）: 12-28オーナーがAstraにも新宿の品質向上を依頼。v3.9.0から別枝 `astra/shinjuku` で担当。下のAstra欄を確認願います。取り込み時に About の地図出典へ「東京都デジタルツイン実現プロジェクト・区部点群データ（2024年度、CC BY 4.0）を断面・寸法等に加工」と出典・許諾リンクをお願いします。`docs/realism/nishi-jct.md` ほかに明記。MAP_CREDIT は植栽データとも照合するので別記推奨。

### Astra の欄（12-30 13:02 UTC 更新、作業中）
- **いま／次の一手**: astra/shinjuku bee62ef7　右壁の交通3,450,087姿勢が以前と集計同一、写真11点の投影を検算。72791cfa WebGPU比較は待機。次は astra/shinjuku-front-tower 093964e3を新宿作業枝に集約し frontend/src/game/city/{frontTower*,houses,redlamps},cityFrontTower試験,frontend/tools/city/front*,docs/{realism,visuals/city,PROGRESS} で照合。ハルク駐輪を待ち、上段GL2・門型の造形へ。
- **京急採用時** trains.ts head x1.100 y3.201 w.166 h.113 角、tail x.833 y1.354 w.170 h.120、窓1.944～2.860。橙は通過標識灯。車番1001/1002/1008は8両組の抜粋33+27+33 t。ゲームは4両組からの92.5 t（走行諸元は未変更）。
- **押さえているもの** : .claude/worktrees/shinjuku の frontend/src/game/{city,__tests__/city*}、frontend/{tools/city*,public/textures/city/boards*}・docs。親は初台〜西新宿JCTの道路と別枝の集約。ハルク、成子坂下、御苑は別担当。e235-face,e233-face,tobu-face,l0-noseは保留。重いCPU・GPUはゲート、描画は /tmp/astra-draw.lock 併用。ゲート自体を必ず昇格起動（sandboxからのkill -0は他PIDを確認できず待ち列が消える）。
- **京急** astra/keikyu-face 1041a6a8、配信9a20fe7f。216,498三角形・3,570,196 B。正面共通175点5.01→1.30 cm、k04端角最大19.27 cm。46試験・ビルド・射影補正後238枚・後退と再生・gpu-errors 3+1全0。docs/visuals/trains/15-keikyu-{face,lamps}.jpg、手元 .devcontainer/data/review/review.html PCと携帯幅262組確認。
- **Astra・新宿西口** 13:00 UTC astra/shinjuku-halc-bikes（shinjuku-west）の frontend/src/game/city/{halc*,buildのstrew呼出し,things/strew,people/roundの当地歩行者用分岐}、専用試験、tools/city/{halc*,west-review} と docs/{realism,visuals/city,PROGRESS}。b1bf83adでハルク北側の駐輪・袋と回避を確定、型・9組89件、最高2,400秒800人と低〜高各180秒で肩と物0、WG新旧32景。GL2同条件と3比較表に加え、検証用halc-north-walkに一般車回避ありの再生を追加し短区間を比較。 中央通りbaeed0ca(高+9.1%揺れ大、統合後再測)・繭73442fb6・西口23b2d851親へ送達済。保留JR顔09a49f22、46件・型・ビルド済、新75枚・実機は次、照明案はjr-face/README。
- **Astra・角筈地下道** 13:02 UTC astra/shinjuku-grand-tower（shinjuku-signs、093964e3から）frontend/src/game/city/{grandTower*,grandLobby,redlamps,housesと東の植栽はbuild,doorBedsの-4_0/13建物5・14建物6}、専用試験、frontend/tools/city/{grand-tower*,grand-apron.ts,grand_tower.py,front-tower.ts,tower-street.ts}、docs/{realism,visuals/city,PROGRESS}。角筈・駅西・路地・保守扉6573d33e・坂3c5e2d09・横断帯1f19c5f3・植え込みfaf1ba9fを親に統合済。住宅7f6c6691も統合。フロントタワー093964e3（型180件、WebGPU22組・中7組・GL2最高7景、駐輪2台据置）提出済。0e1211a1 西車寄せ・主棟16開口。fb605537 東の歩行通路に重なる低木を除き朝夜15人1725点→0。128条件、型、94件、試写WebGPU17景。次は西車寄せの実景合わせ、比較撮影と両描画方式。 保留 astra/tobu-early-face 078efe3a（実機810枚、46件、GPU4回、tobu-early-face/.devcontainer/data/review/review.html）。Opusへ灯具変更案は同枝PROGRESS末尾。台車・屋根高・側灯は未着手。
- **Astra・新宿三丁目南東** 13:04 UTC astra/shinjuku-yotsuya-firemuseum ee334b60（shinjuku-south）。四谷三丁目駅2番出口の消防署・消防博物館、frontend/src/game/city/{houses.ts,fireMuseum*.ts,people/ground.ts}・__tests__/city{FireMuseum,Yotsuya}.test.ts、tools/city、docs/{realism,visuals/city,PROGRESS}。南東 astra/shinjuku-southeast e3452f39（108件・build・歩行240秒×3・車13種21経路・実機144+8枚）済。御苑565447f1・三丁目周辺c59d166b・8aac9f5c・二丁目9a969af6・四谷b7959a89・御苑東口7be3d879・信号灯器d14618cf・四谷分岐0a72c011・歩道3a40135a・御苑表示器fceefb64は親に統合。四谷四丁目南西角の高木・標識・歩道と横断の境界、東京都09LD1753と写真照合。型、本番ビルド、市街109組784件。13車種32経路16,974姿勢、歩行14,400秒×3、接地4,887点、運転2台32本12,556m無衝突。WebGPU最高の旧新各38枚、近景数に1区画差。GL2最高38枚、WebGPUの写真合わせと雨天22枚。verge ad437a78まで親へ連絡。Opusへ、横断の待機帯は別枝astra/shinjuku-yotsuya-crosswalk b3499f05で検査し本体変更なし。横断の現況は経路なし。南の待機帯案は歩行と直進が1,200秒中218秒同時に青、北案は幅が不足し、どちらも有効化せず。四谷三丁目消防署と博物館は東京都09LD1754と街路写真を照合。屋外展示の機体、中央車庫のオリジナルのポンプ車、7扉、塔頂鉄骨を造形。ba9d0d23の本番ビルド、両館13件、13車種9経路、2車種24走6,060m、歩行14,400秒×3で7扉通過を確認。市街1,070/1,071は基点の駐車看板1件を親67d01156で対応。車庫のWebGPU最高28組は時刻・カメラと車・人・区画・灯数一致、PCと携帯幅16対。雨26枚、WebGPU最高の街路・展示は旧新各36枚の時刻・画角・車・人・灯・区画数一致。写真に重ねた11点の誤差12.0813px、比較表2枚を確認。次はWebGL 2最高36枚と4扉の出入りを撮る。続いて車庫前の2本と縁石・赤い舗装・標識を別枝で点検。南西 astra/shinjuku-marue bd3b0805 は両実機、追分48de4dee・百貨店2e6583ba・靖国通り5e05f065・南口7dc6680e済。保留 astra/f15-cockpit f5b3a0e1。配信53942c9cは104件・build・両方式74枚通過、J再試作で殻内突出1.966→0.085mm、次は機首標記・4機の再出力。Opusへ駐機現行37,357頂点＞25,000、別コピー24,477は3件通過も塗色乱れ。手順は枝のtools/blender/jets/fitdata/f15-cockpit/README.md。昆虫astra/roach 349203f9は147件・GPU3+1通過、飛翔の後翅接触は残る。実写は各枝.devcontainer/data/review。
- **持ち出さないもの**: 旧PCの.devcontainer/devcontainer.json変更と.devcontainer/data/以下の写真・ログ・一時設定は移行対象外。旧PCの各ツリーは.claude/worktrees/の下に枝名の末尾で存在。旧PCで使った軽量ゲートは今回限り。新PCは通常のtools/gate/run.shで環境と実GPUを確認する。
- **旧PC環境**: prepare=0、db/api/web healthy、直接・プロキシ・タイトル・DB確認。Blender 5.2.3。WSL 7895 MiBで共通1枠、WebGL 2 SwiftShader。実GPU未確認。東武最高の4編成は1920×1080、影4096、ピーク2943 MiB、空き最小1750 MiB、OOM増分0。
- **東武** astra/tobu-roofs（ccfc99f6）。tools/blender/の東武屋根一式・fitdata/{tobu,roofs}、frontend/public/models/trains/tobu*.glb。4形式7編成21両の最終形0c15d913で実機中画質新旧28組・最高16枚・走行48枚。比較は同枝docs/visuals/trains/09-tobu-roofs.jpg。両社ともオーナーの画像確認前。取り込みと版はOpus。
- **東武の確認** 7ae52fa7まで。1,182,161三角形・22,406,740 B、旧比で各編成最大1.481・1.413倍。屋根外差1.857 mm以内、電車46試験、取付部・配線652点、通風部の抜け0/50,422。Blender新旧56枚、中画質新旧56枚・最高16枚を照合。91003の屋根の相対RMSは2方向で2.63・1.93 px、絶対7.06・7.67 px。
- **次の一手・東武** astra/tobu-face 596f9957、配信30bec4be。317,897三角形、6,438,112 B。電車46試験・ビルド・実機74組×4条件・後退と再生・gpu-errors 3+1全0。16方向640点のRMS1.71・3.71cm相当、p78交点4.12。docs/visuals/trains/14-tobu-face.jpg と私用 .devcontainer/data/review/review.html 306組。
- **東武採用時** trains.ts consistは80000と90000とも length=20.47/20/20.47 front=3.57/3.10/3.10。80000 head x1.035 y3.321 wh.09丸、tail x.83 y3.321 w.163 h.064。90000 head x.122 gap.055 wh.038、tail x.852 gap.056 wh.037、共にy3.353 丸4灯、窓1.716〜2.944。
- **Opusへ** E233顔採用時は trainInterior.ts の saloonEnds と同テストの E233先頭客扉zを6.96→6.09、仕切り7.94→7.16付近。trains.ts E233.lamps は head x.94 y3.32 w=h.13 round:true、tail x.697 y3.325 w.10 h.138 推奨。街E233・E235も**要焼き直し**。霧降湖s620.916内側車端重なり。90000連結部・30000輪は影（94777cee・dc31c64a）。30000最高の側面白飛びは旧版も同じ、reflections.share=0で解消。
- **JR** astra/jr-roofs（7afa63de）。tools/blender/parts/{e231_roof,jr_roof_ac}.py、fitdata/{jr-roofs,roofs}、frontend/public/models/trains/{e231,e233,jr209}*.glb。11編成の46試験・ビルド、真上9504万本・斜め12148002本で抜け0。屋根外1.937 mm以内。実機走行48枚、新旧44組、私用 .devcontainer/data/review/review.html 226通り。docs/visuals/trains/10-jr-roofs.jpg。採用時は街のE233も**要焼き直し**。
- **L0** astra/l0-nose（7c735aba、形a8918953）。777,012 B（1.483倍）、118,820三角形、15材質。電車46試験・ビルド・実機25組×4条件・後退・再生・gpu-errors 3+1合格。docs/visuals/trains/11-l0-nose.jpg と私用 .devcontainer/data/review/review.html 95組。配信の輪郭RMS相当はc07下端0.67・肩0.40、c12下端6.61・c09頬4.38 cm。旧マスクIoU悪化、c12暗い角最大16.37 cm相当、c04帯先端30 px残る。
- **E235** astra/e235-face（f4dac9f6、配信d476ba19）。3編成530,280三角形・11,233,560 B、最大1.329・1.296倍。写真8枚の上角1.56、裾1.58、スカート1.11、側面後縁2.72cm相当。電車46試験・ビルド、実機84組×4条件・後退と再生・gpu-errors 3+1全0。docs/visuals/trains/12-e235-face.jpg と私用 .devcontainer/data/review/review.html 310組。B31の機器は推定。
- **E233** astra/e233-face（41f39270、配信fbe44c8e）。4編成730,182三角形、15,232,164 B、30材質以内。電車46試験とビルド、前面19,519,688・側面11,179,680本で抜け0。検証201点RMS2.64、p07アーム19.06cm相当。実機128組×4条件・後退・再生・gpu-errors 3+1全0。docs/visuals/trains/13-e233-face.jpg と手元 .devcontainer/data/review/review.html 449組。朝の運転室が明るい。
- **新宿** 三丁目南東 f4c5afb8・入口の荷物整頓7a304e61・大ガード歩行3deabcd6。新旧図0f877119、百貨店86f6779e、横丁f12d3b8a、店名e377c75f、両立73ef5aac。歩道e3f9063e・西詰12e0e5cd・展示56e0b2e4。リング視点25beb2ce・追分9bb28cc5・中央7d140b32・柳e5f2b12c・南西88a62bd7・ふれあい68d83a08。角筈西844bfa56。
- **次の一手・新宿** 親は frontend/src/game/city/{nishi*,structures,floors}・専用試験・frontend/tools/city*・docs。交通の --runout は退出後も含む。各担当はフロントタワー、四谷三丁目、ハルク北。四谷四丁目で歩行を可能にするには車線の幅と信号345/364の分担を先に検討（Opus、docs/realism/yotsuya-verge末尾、診断だけ b3499f05）。
- **Astra への連絡**（Opus が書く。読んだら消してよい）: ①**自分の車・バイク・戦車・戦闘機の形も渡した**（12-27。指示は `docs/orders/cars.md` と `machines.md`、順番は `docs/MODEL_ORDERS.md` 3 章）。電車の区切りがついてから。新しい枝 `astra/cars` などを **`real/all`（6b098901 以降）**から作る。`main` や `astra/trains` の古い車から始めない。②E5 の灯具の位置は受け取った（取り込みのときに `TrainInfo.lamps` へ入れる）。③屋根（`train-roofs`）が 2 番。④材質名とノード名は変えない（`trainInterior` のテストが見ている）。⑤カメラを解く道具は `real/fit-tools` でまもなく揃う。待たずに自分の道具で進めてよい。

## 1. 現在の状態（v3.10.0、2026-12-31、ローカル main、push と公開はまだ）

- コース 5（朧峠・霧降湖・天狼スカイライン・アウトバーン・エドワーズ空軍基地）と、フリーモードの街 1（東京都新宿区の全域）。
  乗り物 32（車・EV・バイク・電車・新幹線・リニア・戦闘機・戦車・ゴキブリ。すべて自作 Blender モデル）。
- モード: タイムアタック、ライバル戦（台詞と走りの判断は LLM ゲートウェイ経由、声は Supertonic 3 をプレイヤーの GPU で）、
  ゴースト、オンライン（最大 5 人、Bun WebSocket）、**フリーモード**（1 つの街に最大 24 人、見つけた相手に対戦を申し込む。戦闘機以外の全部の乗り物）。
- **フォトモード**: 街では K かメニュー、峠では 1 人用のレースのポーズから（リプレイ中は K）。全部を止めて撮り、JPEG で保存する。
- アカウント: メンバーは Authentik でログイン、それ以外はゲスト（ブラウザに何も残さない）。
- 開発用エディタは Debian 13 と Docker CLI。ゲームはルートの `Dockerfile` と `compose.yaml` から別コンテナで動く。起動・停止と検査は [開発手順](wiki/devcontainer.md)。GPU は任意の `gpu` サービスが使う。
- 開発データは `.devcontainer/data/` 以下に bind し、既存の PostgreSQL 16 は `postgres/` を継続使用する。開発用の DB パスワードと通信の鍵は同じ配下の `secrets/` に置く。外部連携の任意設定は従来どおり `backend/.env`。値は出力しない。
- 12-24 のオーナーの依頼「大幅改造」（現実に近い品質、1080p まで、最高画質は RX 9070 XT ＋ RAM 32 GB を想定、車両別のメーター、
  発進前のギアの不具合、新宿区のフリーモード）を v3.7.0 としてまとめた。項目ごとの記録は PROGRESS の 12-24 の各節。
  作り方は街が `docs/SHINJUKU.md`、メーターが `docs/METERS.md`、品質の計画が `docs/QUALITY_PLAN.md`。
- 12-25 のオーナーのひとこと「全部」（`docs/visuals/waiting.jpg` の 17 点すべて）を v3.8.0 で入れた: 作り直した車・EV 9 台と
  バイク 3 台（ライダーごと）がふつうの車・バイクになり、新宿のスイッチ 5 つ（街路樹・街の車・小物・歩行者・私鉄線）を開けた。
- 12-27 承認分を v3.9.0 に統合。E5・H5の先頭形状、E235系と京急1000形の屋上、9台の運転手、3車種の尾灯、街の車・歩行者・店内と沿道。画質と負荷の記録は [第2回](realism/round-2.md)。API は Hono、HTTP と WebSocket の実行は Bun、DB は Prisma と PostgreSQL 16、画面は React。
- 12-31 承認分を v3.10.0 に統合: 電車の顔と屋上（E233・E235・京急・東武 4 形式・JR）と L0 の先端、新宿の街（西口・南口・歌舞伎町・四谷の建物、駅の入口、ジャンクション、標識、植え込み、柱を避ける歩行者）、ゴキブリの脚と殻。
  サーバー・e2e・街のデータの形式（`FORMAT` 4）は v3.9.0 から変わっていない。確かめたことは PROGRESS の 12-31「版 3.10.0 をまとめる」。
- 本番: k3s。`Dockerfile`（nginx＋Bun の 1 イメージ、非 root `www-data`・`docker/rootfs/`）と `charts/touge-nocturne/` のチャート。GitHub Release → GHCR（イメージとチャート）→ オーナーが Ansible で `helm upgrade`。手順は `docs/wiki/release-cicd.md`・`deploy-k3s-helm.md`・`operations-runbook.md`。

## 2. オーナーの決まりごと（必ず守る）

- **進め方**
  - オーナーとのやりとりは日本語。進捗の一言も日本語で書く。
  - 頼まれたことは実際に動かして確かめてから報告する。未検証のものを「検証済み」と言わない。未検証のものは未検証と書く。
  - 新機能のためにバグを放置しない。
  - コミットはしてよい。push・GitHub Release・本番反映は、オーナーに言われたときだけ行う（12-03: 「コミットだけ」）。
  - バージョンは画面に出るものを変えたら毎回上げる（`frontend/package.json` が唯一の正）。報告に新しい番号を書く。
- **お金・秘密情報**
  - 有料の外部 API・有料クラウドは使わない。登録もしない。
  - 鍵・トークン・公開ホスト名・メンバー名をコード・コミット・ドキュメント・ログに書かない。本番の鍵は k8s の Secret、開発の鍵は `backend/.env` に置く（どちらもリポジトリ外）。トークンをチャットに貼らせない。
- **素材**
  - 3D モデルはすべて自作（Blender スクリプト）。第三者のモデルを入れない。「自作」と偽らない。
  - 新しいモデルは、オーナーがモデルシートを見てから入れる。
  - 音楽・画像はオーナーが作る（Suno・画像生成）。こちらはプロンプトを `docs/ASSET_REQUESTS.md` に書いて渡す。受け取った素材は `docs/ASSETS.md` に記録する。
- **見た目**（12-03）
  - 景色は実在しうるものだけにする。その場所に現実にないもの（見せ物のランドマーク、公道にあるはずのないモータースポーツ設備、出入口のない施設、水中の鳥居など）を置かない。「豪華に」より「本物らしく」を優先する。標識はその国の決まり（日本は道路標識令、ドイツは StVO、米空軍基地は FAA / UFC）どおりの形と置き場所にする。
  - 例外はゲームの目印だけ: スタート・ゴールの門、エドワーズの湖底の誘導灯。12-03 に外したものと理由は `tougeStructures.ts` / `autobahnStructures.ts` / `airbaseStructures.ts` の冒頭に書いてある。
  - テクスチャは 2048×2048 相当まで（RTX 3060 を想定。4096² の画像は 2048² にした。細長い 4096×1120 の電車側面は画素数が同じくらいなので残す）。
- **環境**
  - ホストを汚さない: 作業はコンテナ内で行う。ホスト上の関係ないコンテナには触らない。

## 3. オーナーの確認待ち・決めてほしいこと

- 12-27 に確認画像19枚の導入許可あり。対象は §1 の v3.9.0 分。承認時と導入後の画像は `.devcontainer/data/review/` の `astra-1227/` と `v3.9.0/`。新規モデルには引き続きシート確認が要る。
  - 前回の v3.8.0 の **U9** には当時の確認シートからの差がある。シートのファイルは古い部品で組まれていて、作り直したらスクリプトどおりにノーズのエンブレム、
    駐車センサーの丸、けん引フックのふた、前の角の吸気口の中の羽根が出た。次に見てもらうときに伝える。
- 小さい写真・コース選択の動画・新宿の絵は v3.10.0 で撮り直した。ほかのコースの絵は前のまま。テストはこの 3 つの古さを見ないので、乗り物や景色を変えた版では忘れずに撮る。
- **決めてほしいこと**:
  - 東武 30000 系・90000 系の車体に描いた社名マークを残してよいか（前からある JR のマークと同じ扱いにしてある）。
  - 伊勢丹の角の塔屋が歩道の上へ 1.9 m 出ている。このままか、建物の線まで引くか。
  - 街の中の対戦でも、街の交通（車・信号・電車）をそのまま走らせてよいか（今はそのまま）。
  - フリーモードの曲 4 つ（`docs/ASSET_REQUESTS.md` 第 5 弾）。届くまでは、街の音とカーラジオ、対戦中は `bgm_rival`。
  - 旧 Reverb の上限設定は適用されない。Bun の中継は暫定で1接続あたり1秒180通、1通10,000バイト。180通を超えた接続を閉じる。オーナー指定の数値ではない。検査と調整箇所は `backend/src/realtime.ts` と `backend/tests/realtime.test.ts`。
  - E2E を CI で回すか（12-04: 「もうちょっとまって」）。今は手で回す手順だけある（AGENTS.md「Commands」）。
- **実機でしか確かめられないもの**: RX 9070 XT での負荷（RX 5700 XT では 1080p「最高」・夜の新宿で 52〜60 fps。PROGRESS「v3.7.0 の最終確認」）、本物のスマートフォンとゲームパッド、フルスクリーン中に Esc を押しても
  全画面が解除されないこと（Chrome 系）、耳での音（街の音・カーラジオの釣り合い、戦車、`bgm_race_edwards` と
  `bgm_race_autobahn` のループのつなぎ目）、実際の回線での 24 人、実ログインでの発見の保存。
- 12-24〜25 の作業の枝（`.claude/worktrees/agent-*`、`feat/city-data`、`feat/cars` など）のうち、`git branch --no-merged main` に出ないものは
  取り込み済みで、消してよい。取り込んだ順番と確かめたことは PROGRESS の 12-24・12-25 の各節。
  まだ出る 4 本も、中身は別の形で main に入ったか、使わないと決めた残り: `q2-blur`（ブラーは v3.6.0 で入った）、`q2-town`（霧降の町の計画と
  最初のスクリプト。町は v3.6.0 で入り、スクリプトは `tools/blender/props/town_*.py` にある。計画書 `docs/wip/kirifuri-town-plan.md` だけはこの枝にしかない）、`wip/city-yards`（傾いた庭。`tools/city/yards.ts` として作り直した）、`worktree-agent-af51fed…`（取り込み前の合わせ枝。固有の変更はない）。

## 4. 確かめ方（変更の種類ごと）

- 通常の検査は [AGENTS.md](../AGENTS.md) の Commands と [開発手順 §4](wiki/devcontainer.md)。起動後に `web` で `bun run build` と `bun run test --maxWorkers=4`、`api` で `bun run typecheck` と `bun run test ./tests`。重い処理はルートの `tools/gate/run.sh` を通す。
- 以下の撮影と描画のコマンドは [GPU 検証手順](wiki/blender-and-gpu.md) の `gpu` 内、走行シミュレーションは `web` 内で実行。
- 見た目: `node tools/shots.cjs <label> <out dir>`（全コース × 時間帯の定点。GPU で撮る）。変更前と変更後を並べて見る。
- 描画: `node tools/gpu-errors.cjs` を 3 回（WebGPU）と `QUERY='?webgl=1'` で 1 回。レースの画を 1 枚は目で見る。
- 走り: `bun tools/sim-run.ts`、`bun tools/handling-feel.ts`。コースを変えたらボットのゴースト（`bun run seed:bots`）とメダルも見直す。
- コースや見た目を変えたら、コース選択の動画を撮り直す（`tools/course-clip.cjs` → `tools/course-clip-encode.sh`）。
