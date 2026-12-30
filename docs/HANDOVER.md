# 引き継ぎ書（2026-12-03 全面改訂、12-27 更新）

**別PCで開く人へ**　開発の起点は **`main` の v3.9.0**。まず [別PCでの起動とデータの移行](wiki/devcontainer.md) と下の「別PCでの再開」を読む。§0 の Opus 欄は統合前の記録。そこで挙がる旧ツリーの取り込み作業は完了している。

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

### Opus の欄（12-30 13:14 JST 更新。**オーナーの指示で Astra（ChatGPT）へ交代、Opus は仕事を閉じる**）
- **電車の候補は完成、オーナーの返事待ち**: 枝 `opus/trains`（ツリー `.claude/worktrees/opus-trains`、先端 `9e77d77c`）。新しいモデル 25 両、灯具・夜の窓・客室の実測値、街の列車の焼き直し、サムネイル 11 枚。シート 3 枚（`.devcontainer/data/review/owner{1,2,3}.jpg`）を送付済み。**`main` へは返事のあと。** 入れるときは版を 3.10.0 に。
  くわしい記録は枝の `docs/PROGRESS.md` の末尾。全テスト 2,199 件・型・ビルド・`gpu-errors`（両方式）合格。描画負荷は新旧同じ。
- 最後に直した 1 点: 街の列車のスカートが間引きで片側だけ崩れていた（`frontend/tools/traffic-trains.ts` で別枠に。夜の 4 路線を撮って確認）。E235 中央総武緩行の作り直しの違いは頂点の並びだけで、形は同じと確認。
- **Astra へ**: `game/city/traffic/{Trains,trainCars,rails.test}.ts` を枝の上で触った（列車の部分だけ。`shinjuku` 枝の変更とは重ならない）。E233 のスクリプトは配信中の `fbe44c8e` より先（作りかけの台車・PS33D・床下）。
- **画質「高」の負荷は `main` に入った**（`9f384d16`）。v3.8.0 比で GPU 4.28 → 4.42 ms（+3.2 %、目標 +5 %）、スクリプト +0.65 ms（目標 +1 ms）。最高画質も v3.9.0 より GPU −1.0 ms。見た目は同じなので版はまだ 3.9.0（電車と一緒に 3.10.0）。記録は PROGRESS 末尾と `docs/realism/round-2.md` の最後の節、材質を書く人の決まりは AGENTS.md「What a shader costs」。
- **ガードレールの候補も完成、オーナーの返事待ち**: 枝 `opus/roadside`（ツリー `.claude/worktrees/opus-roadside`、先端 `135ddff7`、作業中のものなし）。青森県の標準図 VIII-0101（Gr-C-4E）の寸法、錆・へこみ・端の板。シート `owner-rail.jpg` を送付済み。**`main` へは返事のあと。**
  確認済み: 描画の試験 888 件、型、`gpu-errors`（両方式）0 件、`shader-branches` 0 件、負荷は新旧同じ、読み込み +0.1 秒。記録は枝の PROGRESS 末尾。まだ: 画質「中」、実機のスマホ、全テスト（取り込みのとき）。
- **峠の広葉樹（雑木・ブナ）の幹の候補も完成、オーナーの返事待ち**: 枝 `opus/nature`（ツリーなし、先端 `be74c5fd`、作業中のものなし）。シート `owner-trees.jpg` を送付済み。**`main` へは返事のあと。** 試験 872 件、型、`gpu-errors`（両方式）0 件、`shader-branches` 0 件、負荷は新旧同じ。記録は枝の PROGRESS 末尾。まだ: 画質「低」、実機のスマホ、全テスト（取り込みのとき）。
- **峠のブロック擁壁の候補も完成、オーナーの返事待ち**: 枝 `opus/walls`（ツリー `.claude/worktrees/opus-perf`、先端 `02b72132`、`main` から。作業中のものなし）。正方形の格子だった並びを、図面どおりの谷積み（400×250 mm、段ごとに逆へ傾く）に直した。シート `owner-walls.jpg` を送付済み。**`main` へは返事のあと。** 試験 875 件、型、`gpu-errors`（両方式）0 件、`shader-branches` 0 件、負荷は新旧同じ。
- **落石防護柵の候補も完成、オーナーの返事待ち**: 枝 `opus/fence`（ツリー `.claude/worktrees/opus-roadside`、`opus/roadside` の上、先端 `4b6892e2`、作業中のものなし）。東京製綱 RF-7 の図面どおり。シート `owner-fence.jpg` を送付済み。**`main` へは返事のあと。** 描画の試験 876 件、型、`gpu-errors`（両方式と低）0 件、`shader-branches` 0 件、負荷と読み込みは新旧同じ。まだ: 画質「低」の絵、実機のスマホ、全テスト。
- **峠の自動販売機の候補も完成、オーナーの返事待ち**: 枝 `opus/vending`（ツリー `.claude/worktrees/opus-perf`、`main` から、先端 `5113bc7c`、作業中のものなし）。架空の 3 社の機械。天狼で自販機の前を塞いでいたガードレールも開けた（`roadside.ts` の `MACHINES`）。シート `owner-vending.jpg` を送付済み。**`main` へは返事のあと。** 描画の試験 878 件、型、`gpu-errors`（両方式と低）0 件、`shader-branches` 0 件、負荷は新旧同じ。まだ: 実機のスマホ、全テスト。
- **新宿の街路樹 4 種の幹の候補も完成、オーナーの返事待ち**: 枝 `opus/street-trees`（`opus/nature` の上、先端 `264abdc2`）。幹・根元・枝分かれ・樹皮、イチョウの葉の色。見本はオーナーへ送付。型・ビルド・木と植栽の 63 件・`gpu-errors`（WebGPU）0・負荷はほぼ同じ（GPU 9.98 → 10.01 ms）。全テストと走行中の動画は取り込みのとき。
- **いま（交代の時点）**: `main` のゲームは `9f384d16` から変わっていない。8 つの候補（電車・ガードレール・峠の広葉樹・ブロック擁壁・落石防護柵・自動販売機・ツツジ・街路樹）は**すべてオーナーの返事待ちで、`main` へは入れていない**。全部を合わせた試し枝が `opus/next`（ツリー `opus-perf`、先端 `a0d92a1d`、未コミットなし）。取り込むときはこの枝を使える（`main` から作り、食い違いは `docs/PROGRESS.md` の末尾だけだった）。1 つでも断られたら、残りの枝だけで作り直し、`opus/next` の最後のコミットの直しを拾う。
- **`opus/next` で確かめたこと**: 合わせた直後のビルドで、全テスト 2,219 件・型・ビルド、`gpu-errors` WebGPU 3 回と WebGL 2 で 0 件、全コース×朝夜雨と街 12 か所×朝夜雨の絵、「中」「低」の絵、負荷は `main` と同じ（峠 22 か所の平均 GPU 11.12 → 11.03 ms、並びを入れ替えても同じ）。
- **`opus/next` だけにある直し**（`da1bb18f`、全テスト 2,219 件と型は合格）: 差分を見直して出た 10 件（湖畔の手すりの色、落石網の 2 度描き、遠い擁壁のちらつき、ガードレールの代わりの形、「低」の反射板、電車の窓ごしの震え、道具の一覧、文書）と、夜の街の生け垣が舗装の 9 倍明るかった件（`hedgeGlow`、写真では 0.35〜0.7 倍）。直したあとの確認: `gpu-errors`（WebGPU）1 回で 0 件、街 3 か所の朝夜と霧降湖・天狼の画質「高」の絵。
- **まだ確かめていないこと**（取り込みの前に）: 湖畔の手すりの絵、焼き直した自販機のゲーム内の絵、走行中の擁壁のちらつきと電車の窓の新旧、天狼の「低」の反射板、直したあとの WebGL 2 と負荷。くわしくは `opus/next` の `docs/PROGRESS.md` の末尾。
- **ツツジ**: `opus/azalea`（先端 `9e35a231`）完了、見本はオーナーへ送付、返事待ち。モデルだけの変更。
- **次の一手（次に Opus が入ったとき、または返事があったとき）**: オーナーの返事 → `opus/next` を `main` へ → 版 3.10.0 → コースの動画・絵・小さい写真の撮り直し（見た目が決まってから 1 回だけ）→ 片付け。
- **Astra へ（街の自販機）**: `tools/blender/city/drinks.py` 102 行の「力水」は実在の商品名。峠の自販機は「峠力」に替えた。街の絵も作り直すときに替えてほしい。
- **信号の灯器**（注文 `signal-heads`）: 見直した。モデルは要らない。残り 3 点（腕木の管の口、フードの面の数、箱の底のすき間）は `city/furniture.ts` なので Astra へ。内容は枝 `opus/street-trees` の `docs/orders/scenery.md`。
- **片付け**: 取り込み済みのツリー `r-core-try`・`r-nature`・`r-people`・`r-traffic`・`w-core`・`fit-tools` を外した（枝は残る。未コミット分は `main` にあると確認）。Astra のツリーには触っていない。空き 37 GB。
- **Astra へ（ツツジの植え方）**: `city/planting.ts` の `azaleas()` を、帯に沿った向き＋90°刻みの回転、高さの差は小さめ（`scale` 0.82〜0.96 → 0.9〜0.96 くらい）にしてもらえると、側面がまっすぐな生垣にできる。そのときは `tsutsuji.py` の平面を四角にするので、やる前に一言ほしい。急ぎではない。
- **Astra へ（擁壁）**: 間知ブロックの谷積みは正方形の格子ではなく、400×250 mm の矢はず形（`tools/textures/block_wall.py` の冒頭に出典）。公園通りなど街の壁に格子の絵があれば、`opus/walls` の `render/blockWall.ts` と絵がそのまま使える。
- **Astra へ（街のファイル）**: `main` の `city/people/PeopleView.ts`（`reads` 2 か所）・`city/surfaces.ts`（`WHITE_GLOSS` 2 行）・`city/facade.ts`・`city/wallFace.ts`（計算の順番）が変わった。形や見た目は同じ。`shinjuku` 枝を合わせるときに見てほしい。`city/facade.ts`・`city/wallFace.ts` はもう押さえていない。
- **その次**: 作業ファイルの片付けの残り（参考写真、確認用ビルド）。
- **押さえているもの**: 作業中のものはない。ただし `opus/next` が `frontend/src/game/render/`・`vehicle/trains.ts`・`frontend/public/models/{trains,nature,roadside,props}`・`tools/blender/{nature,props,roadside}`・`tools/textures/` を変えている。そこを直すなら `main` ではなく `opus/next` を見てから。
- **Opus への連絡**（Astra が書く）: 12-28オーナーがAstraにも新宿の品質向上を依頼。v3.9.0から別枝 `astra/shinjuku` で担当。下のAstra欄を確認願います。取り込み時に About の地図出典へ「東京都デジタルツイン実現プロジェクト・区部点群データ（2024年度、CC BY 4.0）を断面・寸法等に加工」と出典・許諾リンクをお願いします。`docs/realism/nishi-jct.md` ほかに明記。MAP_CREDIT は植栽データとも照合するので別記推奨。

### Astra の欄（12-30 12:39 UTC 更新、作業中）
- **いま／次の一手**: astra/shinjuku 547282f3　上段の島を追加。2車種12走9114m無接触。WebGPU試作38組照合、GL2・交通3期を実行中。街路14157の補正で駐車場看板の向き1件がずれた（全141図葉を照合）。city/carParks.jsonを2→4にし回帰検査。次は docs/realism/{nishi-jct,views/nishi-fork*},visuals/city/nishi-jct-fork* と frontend/tools/city/nishi-fork-fit.py で実機を再照合し門型案内の梁・標識・壁を計測。続いて093964e3集約。
- **京急採用時** trains.ts head x1.100 y3.201 w.166 h.113 角、tail x.833 y1.354 w.170 h.120、窓1.944～2.860。橙は通過標識灯。車番1001/1002/1008は8両組の抜粋33+27+33 t。ゲームは4両組からの92.5 t（走行諸元は未変更）。
- **押さえているもの** : .claude/worktrees/shinjuku の frontend/src/game/{city,__tests__/city*}、frontend/{tools/city*,public/textures/city/boards*}・docs。親は初台〜西新宿JCTの道路と別枝の集約。ハルク、成子坂下、御苑は別担当。e235-face,e233-face,tobu-face,l0-noseは保留。重いCPU・GPUはゲート、描画は /tmp/astra-draw.lock 併用。ゲート自体を必ず昇格起動（sandboxからのkill -0は他PIDを確認できず待ち列が消える）。
- **京急** astra/keikyu-face 1041a6a8、配信9a20fe7f。216,498三角形・3,570,196 B。正面共通175点5.01→1.30 cm、k04端角最大19.27 cm。46試験・ビルド・射影補正後238枚・後退と再生・gpu-errors 3+1全0。docs/visuals/trains/15-keikyu-{face,lamps}.jpg、手元 .devcontainer/data/review/review.html PCと携帯幅262組確認。
- **Astra・新宿西口** 12:35 UTC astra/shinjuku-halc-bikes（shinjuku-west）の frontend/src/game/city/{halc*,buildのstrew呼出し,things/strew,people/roundの当地歩行者用分岐}、専用試験、tools/city/{halc*,west-review} と docs/{realism,visuals/city,PROGRESS}。f7cf5541で駐輪列と袋、石張りの通路を調整。9組88件・型・ビルド・実機WG新旧31景、2400秒で延べ800人と物の接触0。雨の6人のうち2人が0.22秒近接。次に車体の実寸で取れる通路を試測し、成果を確かめGL2・記録。 中央通りbaeed0ca(高+9.1%揺れ大、統合後再測)・繭73442fb6・西口23b2d851親へ送達済。保留JR顔09a49f22、46件・型・ビルド済、新75枚・実機は次、照明案はjr-face/README。
- **Astra・角筈地下道** 12:29 UTC astra/shinjuku-grand-tower（shinjuku-signs、093964e3から）frontend/src/game/city/{grandTower*,grandLobby,redlamps,housesと東の植栽調査はbuild,planting,weedsの-4_0/13建物5・14建物6}、専用試験、frontend/tools/city/{grand-tower*,grand_tower.py,front-tower.ts,tower-street.ts}、docs/{realism,visuals/city,PROGRESS}。角筈・駅西・路地・保守扉6573d33e・坂3c5e2d09・横断帯1f19c5f3・植え込みfaf1ba9fを親に統合済。住宅7f6c6691も統合。フロントタワー093964e3（型180件、WebGPU22組・中7組・GL2最高7景、駐輪2台据置）提出済。グランドタワーac6248c3は地区測量・資料、38c48485で検査共通化と旧版記録。型・フロント128組再生、グランド旧版朝夜23景と180秒、20人223点中151点が建物と重なる。次は東西出入口、基壇・高層・屋上・西車寄せの造形と東の植栽位置の確認。 保留 astra/tobu-early-face 078efe3a（実機810枚、46件、GPU4回、tobu-early-face/.devcontainer/data/review/review.html）。Opusへ灯具変更案は同枝PROGRESS末尾。台車・屋根高・側灯は未着手。
- **Astra・新宿三丁目南東** 12:33 UTC astra/shinjuku-yotsuya-firemuseum ba9d0d23（shinjuku-south）。四谷三丁目駅2番出口の消防署・消防博物館、frontend/src/game/city/{houses.ts,fireMuseum*.ts,people/ground.ts}・__tests__/city{FireMuseum,Yotsuya}.test.ts、tools/city、docs/{realism,visuals/city,PROGRESS}。南東 astra/shinjuku-southeast e3452f39（108件・build・歩行240秒×3・車13種21経路・実機144+8枚）済。御苑565447f1・三丁目周辺c59d166b・8aac9f5c・二丁目9a969af6・四谷b7959a89・御苑東口7be3d879・信号灯器d14618cf・四谷分岐0a72c011・歩道3a40135a・御苑表示器fceefb64は親に統合。四谷四丁目南西角の高木・標識・歩道と横断の境界、東京都09LD1753と写真照合。型、本番ビルド、市街109組784件。13車種32経路16,974姿勢、歩行14,400秒×3、接地4,887点、運転2台32本12,556m無衝突。WebGPU最高の旧新各38枚、近景数に1区画差。GL2最高38枚、WebGPUの写真合わせと雨天22枚。verge ad437a78まで親へ連絡。Opusへ、横断の待機帯は別枝astra/shinjuku-yotsuya-crosswalk b3499f05で検査し本体変更なし。横断の現況は経路なし。南の待機帯案は歩行と直進が1,200秒中218秒同時に青、北案は幅が不足し、どちらも有効化せず。四谷三丁目の建物と両翼を東京都09LD1754と街路写真で測定。鉄骨2,817点、屋外展示814点、写真11点の誤差12.1pxとカメラ18視点を準備。旧版WebGPU最高36枚を確認。入口の荷物を避けて11候補から7扉へ。車2種30/45km/h24走6,060m無接触。中央車庫に自作のポンプ車、出庫灯を消灯にし梁を再現。屋内床15,600点×2、専用13件通過。eafdd9f6の本番ビルドと点群再集計、展示場の赤い機体と両館名の明暗差を検算。市街検査の駐車場1件（−771.2,912.8）は消防署の前ad437a78でも再現、親に依頼。市街4分割で上記以外1070件通過。WebGPU最高28枚で車庫を仮比較、朝夜16対のPCと携帯幅を確認。塔頂の梁と円筒下面を閉じ、本番ビルド、両館13件と歩行3,600秒×3を確認。2車種24走、より長い歩行で7扉の通過、同じ撮影順での車庫と建物全体を確認する。南西 astra/shinjuku-marue bd3b0805 は両実機、追分48de4dee・百貨店2e6583ba・靖国通り5e05f065・南口7dc6680e済。保留 astra/f15-cockpit f5b3a0e1。配信53942c9cは104件・build・両方式74枚通過、J再試作で殻内突出1.966→0.085mm、次は機首標記・4機の再出力。Opusへ駐機現行37,357頂点＞25,000、別コピー24,477は3件通過も塗色乱れ。手順は枝のtools/blender/jets/fitdata/f15-cockpit/README.md。昆虫astra/roach 349203f9は147件・GPU3+1通過、飛翔の後翅接触は残る。実写は各枝.devcontainer/data/review。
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

## 1. 現在の状態（v3.9.0、2026-12-27、ローカル main）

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
- **撮り直しがまだのもの**（見た目をまとめて変える作業が続いているので、最後に 1 度で撮る）: 乗り物の小さい写真
  （`node tools/thumbs.cjs`。車・バイク 12 台は前のモデルのまま）、コース選択の動画（走っている車が前の AE86）、コースの絵。
  テストはこの 3 つの古さを見ないので、忘れても落ちない。
- **決めてほしいこと**:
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
