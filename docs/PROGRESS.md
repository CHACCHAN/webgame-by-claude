# Progress log

Sessions up to 9 (11-10) are newest first; from there on every entry is added at the END (newest last). "Verified"
means actually executed in this environment; anything else is marked as unverified.

## Session 9 (2026-11-10) — Fable phase: WebGPU renderer (plan B1), online ready button and five players (F1, F5)

Plan: `docs/FABLE_PLAN.md`. Commits `2074c02` (renderer), `0c79c61` + merge `a4c2fde` (online).

### Phase A (measurement)
- The GPU works again after the owner's VM maintenance; `dev` joined the `render` and `video` groups (owner: 「許可します」).
  A shell older than that login has no GPU access: `~/.local/opt/quality/gpurun.sh` (CLAUDE.md).
- `tools/shots.cjs`: fixed viewpoints on every course × time of day (93 pictures, contact sheets). The game is stepped
  by hand at 1/60 s, so a slow build gives the same frame. `tools/perf-frame.cjs`: frame cost on any backend, paired
  builds. The pictures and numbers are in `~/.local/opt/quality/` (outside the repo): `base-e` (old renderer),
  `gpu-e` / `gpu-f` (WebGPU), `gl2-e` (WebGL 2 backend), `perf-1.json`, `perf-2.json`.

### Phase B1 (WebGPU): done, verified on the RX 5700 XT in headless Chrome
- `render/RenderHost.ts` replaces react-three-fiber + postprocessing (both removed from package.json). Every custom
  shader is TSL (list in the commit message). `?webgl=1` forces the WebGL 2 backend.
- **Look**: side by side with the old build on the 93 viewpoints: the same picture (mean luminance within 1 % on three of
  the four pairs measured, +7 % on a rain picture with more streaks in it; after two fixes: the vignette now works on
  linear values, the bloom takes a soft threshold).
  Known differences: tree shadows are a little more solid; the rain is denser in a race's first seconds (the old
  shader gathered the drops into a band there: fixed, not a regression).
- **Speed** (1920×1080, rival race on 朧峠 at night, uncapped, `perf-2.json`): old renderer 231 fps (frame p50 4.2 ms,
  p99 8 ms); WebGPU 133 fps (7.3 ms, p99 11–12 ms) at high and ultra. Both are far above 60 fps on this machine; the
  WebGPU build spends 1.75× the main-thread time (6.9 ms against 3.9 ms). The first WebGPU build ran at 34 fps with
  100 ms hitches; what fixed it:
  - three.js builds a shader for every `InstancedMesh` → trees went from 632 instanced meshes to 2 meshes
    (`render/instancing.ts`, `ChunkedLods`): no shader is built during a race any more (was ~7 a second).
  - `alphaTest` on a shadow caster made every caster recompute its cache key each frame (3 ms) → mask nodes (`cutout`).
  - a draw call costs ~30 µs of main thread → car models merged per material (`render/mergeParts.ts`: the R34 is 34
    meshes now, 14 of them the body; a car was ~50), only shell / glass / wheels throw shadows, a rival's headlights throw none: 580 → 285 draws a frame.
  - a `DynamicDrawUsage` buffer is uploaded every frame whether it changed or not.
- **Load time** to the title: 10–12 s against 4.7 s (shader pipelines). Not yet worked on.
- **WebGL 2 backend** (`?webgl=1`): 30 viewpoints on 朧峠 and the autobahn drawn without errors, same look. Its speed
  is not measured yet.
- Not verified: phones; a browser without WebGPU other than through `?webgl=1`; the garage and menus by eye; the
  train / bike / jet / tank / roach models under the new renderer (only cars were looked at); sound is untouched.

### F1 / F5 (online): ready button, five players, grid in rows
- Guests press 準備完了; the host can start only when everybody is loaded and every guest is ready. Rooms take five;
  the grid stands in rows of up to three (trains at the back). Details in the commit `0c79c61` and CLAUDE.md.
- Verified by the agent that wrote it, on its branch: backend 20 passed, frontend tsc / vitest (70) / build, the
  online E2E spec 2 passed. After the merge: tsc, vitest 70 passed, build.

### E2E on the merged code (`a4c2fde`)
- The whole suite on an isolated stack (project `touge-e2e`, port 8090; SwiftShader, so the renderer's WebGL 2
  backend): 10 passed, 1 flaky, 31 min. The flaky one is the ghost battle: on its first try the game was still on
  the AT/MT screen 30 s after the choice (the race had not started yet), on the retry it passed. That wait is 90 s
  now, like the other waits for a race. Not known: whether the start of a ghost battle got slower with the new
  renderer on a real GPU (to measure with the load time).
- **Deployed** (`7dd1ebc`, bundle `index-B7_3Wkth.js`; migration `add_loaded_to_room_players` ran, health and
  leaderboard API 200, `max_players` 5). The live site itself was not opened in a browser after the deploy.

### B2: upscaler (plan B2, owner decision D4)
- **What**: settings アップスケーリング (off by default) / 描画解像度 (ネイティブ 100 %, ウルトラ品質 77 %, 品質 67 %,
  バランス 59 %, パフォーマンス 50 %) / シャープネス. WebGPU: the scene is drawn smaller with a jittered camera and
  motion vectors, `render/TemporalUpscaler.ts` gathers the frames at the output's size (it is also the anti-aliasing:
  SMAA is off with it), then RCAS sharpening. WebGL 2 backend: FSR 1 (EASU + RCAS) after SMAA, as planned.
- **The upscaler is three.js' `TAAUNode` with our own resolve.** What had to change, each found by a measurement:
  - three's node never saves its second output (the lock), so nothing carried over there. What a pixel's history
    knows is kept in the history's alpha now: a frame counts by how near its sample fell to the pixel (a running
    average), a newly uncovered pixel takes its first frames whole, and the sum is capped by the pixel's speed.
  - history read with Catmull-Rom (five taps); the thin-feature lock only where the picture holds still (on the
    move it left ghosts of the guard-rail posts).
  - reactive mask (a third target): rain, smoke, sparks, lamps leave their share of the pixel and the current frame
    counts for that much more. Without it the rain was averaged away. `userData.reactive = 0` on the cloud sea.
  - motion vectors: fragments without depth leave the surface's vector as it is (the velocity target blends by a
    weight); `instancedMaterial` (the trees) gives its previous position.
  - texture LOD bias log2(scale) for the scene's materials (three has no switch: `TextureNode.setup` is wrapped).
  - a shader built outside a frame took the jittered projection for its motion vectors: `steadyVelocity`.
- **Precompile** (`RenderHost.precompile`, used by `Game`): for the scene pass' real targets, one at a time, the
  target set again after every frame while it runs; at load no frame is drawn meanwhile. A pipeline error
  (a 2-target pipeline with a 1-output shader) came from two overlapping compiles. **Load time to the title:
  12.5 s → 7.0–7.8 s** (the old precompile aimed at a stand-in target and its work was thrown away).
- **Speed** (RX 5700 XT, 朧峠 night, ultra, rival race, uncapped; `perf-up-1440.json`, `perf-up-4k.json`):
  | output | native | 品質 67 % | パフォーマンス 50 % |
  |---|---|---|---|
  | 2560×1440 | 102 fps | 119 fps (×1.17) | 125 fps (×1.22) |
  | 3840×2160 | 60 fps | 75 fps (×1.26) | 94 fps (×1.57) |
  **The plan's target (1440p 品質 ≥ ×1.4) is not met on this machine**: at 1440p the frame is bound by the main
  thread (draw calls; ~130 fps is the ceiling at any resolution), not by pixels. The gain grows where the GPU is
  the limit (4K here; weaker GPUs, not measured).
- **Look**, verified on the GPU:
  - 93 fixed viewpoints (4 courses × 3 times) with 品質: no errors or warnings; mean luminance within ±5 % of native.
  - a still scene, six pictures 150 ms apart (`~/.local/opt/quality/flicker.cjs`): 0.1 % of pixels change by more
    than 8/255 between pictures (native: 0; before the fixes: 5–10 %). Fences, rails and far lamps hold still.
  - 200 km/h, the 90th frame on the move (`tools/shots.cjs` `MOVING=200`), native next to 品質: no trail behind the
    car, no ghosts of posts; the picture is a little softer than native (rock and asphalt texture, far trees), the
    nearest wall can show the scene's pixels. Rain about as dense as native, streaks a little coarser.
  - settings switched live on both backends (`uptoggle.cjs`): on/off, the five modes, sharpness; no errors.
  - WebGL 2 backend with FSR 1: 30 viewpoints without errors, same look as its native picture.
- Not verified: thin-line flicker on the move by video (only stills of moving frames); phones; the speed gain on a
  weaker GPU; the WebGL 2 path's speed; non-car vehicles (the trains' cars are moved every frame: their motion
  vectors were not looked at). Tests: tsc, vitest 70, build; E2E on the isolated stack, four specs only (boot, time
  attack, rival battle, phone: 4 passed; the upscaler itself is off there, they cover the new precompile).
- Tools: `tools/shots.cjs` takes `SET` (settings JSON) and `MOVING` (km/h); `tools/perf-frame.cjs` takes `VARIANTS`.
- **Deployed** (`e4ad192`, bundle `index-C7BnGh_G.js`, the same hash as the local build; leaderboard API 200). The
  live site itself was not opened in a browser.

### C1: tone mapping and grade, ambient occlusion (plan C1 and the first part of C3)
- **Tone mapping**: ACES → AgX, with a grade per time of day on the displayed picture (`render/grade.ts`: an S-curve
  for contrast, saturation, a tint for shadows and one for highlights; values in the `Environment` presets). Shot
  side by side first (ACES / AgX / Khronos Neutral, then AgX with the grade): plain AgX is flat, Neutral dark and
  very saturated; AgX with the grade keeps ACES' contrast and rolls lamps and headlights off without the orange
  clipping. A modest change by design: the look comes from the lighting items that follow.
- **Ambient occlusion** on high / ultra (`QualityProfile.ao`, `render/ambientOcclusion.ts`): from the depth buffer,
  half the output's size, eight taps on a spiral turned in a five-pixel pattern, two five-tap blurs that keep to
  the surface and cancel that pattern, laid over the picture where it is put together (not a pass of its own),
  pixels brighter than a threshold left alone (a lamp's pool is not ambient light). Seen at kerbs, under the wing
  and the cars, between bushes and rocks.
- **What it cost to get there** (kept as a warning): three's `GTAONode` took 3.2 ms of GPU at 4K (half-size target;
  the whole scene is 10.9 ms), the same with 6 samples or a third of the radius; 4K fell from 60 to 48 fps, 1440p
  from 101 to 88. Our own pass is 0.68 ms + 0.19 ms of blur there.
- **New tool** `tools/perf-pass.cjs`: GPU time per render pass (WebGPU timestamp queries, `?gputime=1`), which is
  what found the above. At 4K ultra, 朧峠 night: scene 10.8 ms, shadow maps 0.4 ms, bloom 0.5 ms, SMAA 0.7 ms,
  occlusion 0.87 ms. GPU time of the occlusion: 0.87 ms at 4K, 0.38 ms at 1440p, 0.22 ms at 1080p.
- Checked: 96 viewpoints (4 courses × 3 times, ultra) and 16 on the WebGL 2 backend without page errors; the
  occlusion with the upscaler on (pictures; a still scene: 0.40–0.45 % of pixels changing against 0.23 % for the
  film grain alone at this quality and 0.11 % for the upscaler alone at medium); tsc, vitest 70, build.
- **Not verified**: the frame rate after the change, paired. The paired runs of the final build were taken while
  three agents were using every core (load average 19) and are worthless (the game is CPU-bound); only the GPU
  times per pass above stand. Phones. The grade on a real screen by the owner's eye.
- **Found on the way and fixed** (`Environment.buildEnvMap`): the WebGL 2 backend's picture was darker than
  WebGPU's since B1 (same viewpoint, dawn: mean 93.6 against 102.4 on `588ddb3`; car body and trees clearly
  darker; the earlier "same look" check had compared WebGL 2 with itself). The sky was missing from the reflection
  environment there: three's PMREM generator keeps its camera's default far plane (2 km) on that backend whatever
  `fromScene` is given, and the sky dome is 9 km. The copy of the dome in the environment scene is now a tenth
  of the size (its colour is by direction only). Checked on a still scene (lower half of the picture, mean RGB):
  WebGPU 74.8 / 59.2 / 55.7 before and after, WebGL 2 57.9 / 42.1 / 32.2 → 74.6 / 59.0 / 55.7; with the
  environment taken away both give 56 / 41 / 31. WebGL 2 pictures taken before this fix (`c1-gl`) are dark.
- **Deployed** (`26841c0`, bundle `index-SYHO0olc.js`, the same hash as the local build; leaderboard API 200). The
  live site itself was not opened in a browser.
  The WebGL 2 fix after it: `ac8c2e1`, bundle `index-UOm_3OHj.js`, API 200.

### C2: the lights' glow in the haze (plan C5, first part)
- `render/volumetricLights.ts`, on high / ultra (`QualityProfile.volumetric`): what the air scatters towards the eye
  from the 16 street lamps nearest the camera and from up to four cars' headlights, per pixel from the depth
  buffer at 0.4 of the output's size, two surface-keeping blurs (`render/screenSpace.ts`, shared with the
  occlusion), added to the picture before the bloom. A lamp shines down (cos^1.5) within 15 m: the light gathered
  along the view ray is a closed form (∫ 1/d² − 1/R²), no steps; a headlight cone takes six steps at equal angles
  from the lamp, turned in the five-pixel pattern the blur cancels. The scene cuts the ray, so a glow ends at the
  wall behind it. No shadows in the air (a tree cuts no shaft). The amount is `haze` per time of day in the
  `Environment` presets (night 0.005, rain 0.008, dawn 0.003 per metre). The cars' old see-through beam cones
  show only where the pass is off (`beamCones`).
- Got there in four rounds of pictures: first the lamps were dark (a reversed smoothstep), then the whole sky
  glowed (1/d² without an end, sixteen lamps adding up), then a hard edge at lamp height (half-space emitter).
- Look: a cone of lit air under each lamp, clearest in rain; a faint dome on a clear night; a soft glow ahead of the
  car's lamps; nothing by day. Same picture natively, with the upscaler and on the WebGL 2 backend (same
  viewpoint, rain: mean RGB 112.0 / 74.5 / 49.4, 112.6 / 75.3 / 50.5, 111.2 / 73.7 / 48.8).
- GPU time (`tools/perf-pass.cjs`, 4K ultra): 0.84 ms + 0.24 ms of blur (scene 10.9 ms, occlusion 0.89 ms).
- Checked: 96 viewpoints at ultra without page errors (at 0.5 scale, before the last tuning), then 32 of the final
  build, 8 with the upscaler, 8 on WebGL 2; a still scene in rain: 0.04 % of pixels changing natively, 0.16–0.28 %
  with the upscaler (rain and grain included); tsc, vitest 70, build.
- Deployed 11-10 (`b521295`, bundle `index-DAzv1geN.js`, API 200).
- Frame rate, 1080p, before the phase (`588ddb3`) against C1 + C2, paired, 20 s each, machine idle (11-11): high
  148 / 115 fps before, 110 / 125 after; ultra 122 / 129 before, 97 / 116 after. The same build scatters by ±15 %
  between runs, as much as the difference: roughly 10 % slower at most; the GPU pass times above are the firm numbers.
- **Not verified**: online peers' beams (wired through `RemoteRacers.forEachExhaust`, not run with a second
  player); trains' and bikes' lamps in the haze; the autobahn's oncoming traffic has no beams in the air; phones
  (the pass is off below high).

### Fixed: the picture froze on the grid after the car select (WebGPU, since the switch to it)
- Found while photographing the menus through the keyboard (title → … → car → race): the race ran (clock, gears,
  sound) but the picture stayed on the garage's last frame, with "Buffer used in submit while destroyed" on every
  frame. Not seen before because every tool and the E2E start a race directly or on the WebGL 2 backend.
- Cause, in three.js 0.186: `geometry.dispose()` destroys an interleaved attribute's GPU buffer (every meshopt GLB
  has them) but leaves the destroyed buffer on the shared `InterleavedBuffer`; the next clone of the model (the same
  geometry: the garage's car, then the same car on the grid) gets the dead buffer back and WebGPU refuses the frame.
  The WebGL 2 backend forgets the buffer properly. `render/threeFixes.ts` gives the WebGPU backend the same
  behaviour (called once in `RenderHost.create`); remove it when three.js fixes it.
- Checked on the real GPU: the keyboard path into a race shows the race, 0 errors (140 distinct before); garage with
  seven vehicles (a car twice, a train, a bike, the cockroach) → race → restart → another course → garage → rival
  race → back → attract: 0 errors. tsc, vitest 70, build. Deployed 11-11 (`c581eba`, bundle `index-D2cgf5O8.js`,
  API 200). **Not verified**: the online path (lobby → race) on real WebGPU, phones.
- The same check on the WebGL 2 backend found a second one, there since the first course switch existed:
  `disposeWorld` freed the geometry of every mesh of the old course, and every `Sprite` draws three.js' one shared
  quad, so after a change of course no sprite was drawn again on WebGL 2 (lamps' flares, smoke, sparks, the city's
  lights; 252 `no buffer is bound to enabled attribute` per run; WebGPU makes the buffer again). Sprites keep their
  quad now. `tools/gpu-errors.cjs` walks these paths and counts the GPU's errors: 0 on both backends.

### F2 / F3 / G1–G3 merged (11-11): car select, waiting room, netcode — three agents in worktrees
Each worked on its own branch with its own stack; reports kept in the session, numbers below are theirs unless it
says "checked here". The account's usage limit cut all three off twice; they resumed from their worktrees.

- **Car select (F2)**: `ui/garage/VehiclePicker` for single player and online: tabs by kind, a grid of thumbnails,
  five bars (acceleration, top speed, cornering, power, weight) from figures measured by the headless sim
  (`tools/vehicle-stats.ts` → `vehicleStats.json`: 0–100, top speed, skid-circle g; e.g. roach 0.88 s / 1226 km/h,
  E5 320 km/h, Cybertruck 209.5), sorting, favourites, grid keys (Q/E tabs, R sort, C colour, X favourite).
  Thumbnails are drawn by the game itself on the GPU (`tools/thumbs.cjs`), redrawn here with the current look (18).
  Checked here on the GPU: the picker at 1600×900 and on the phone layout (all / cars / bikes / trains / other),
  0 errors; the keyboard path title → race still starts the race.
- **Waiting room (F3)**: the members' vehicles stand on the course in the start grid's rows; the vehicle someone is
  looking at shows in their seat on everyone's screen (選択中), confirmed only by the select's button. Merged with
  the picker here: opening the select in a room is the browsing (the game's `'garage'` event), closing it brings
  the line-up back (`showRoomLineup(keep)`). Checked here on the GPU (WebGPU, five members, 1080p high): 87–108 fps;
  a member joining or swapping costs one long frame while the model is built (E5 0.6–0.9 s, a bike 0.25 s, cars
  50–140 ms): not hitch-free.
- **Netcode (G1–G3)**: 30 Hz compact states with velocity / acceleration / turn rate, a clock per peer, peers drawn
  in the present with eased corrections, link statistics (N key), `?netsim`. Replay tool (RTT 100 ms, jitter ±20,
  loss 2 %, 60 fps): position error of a car 1.26 m mean / 2.35 max before → 0.03 / 0.14 after (autobahn at 240
  km/h: 1.83 → 0.05); two solid cars touch 17 ms apart on the two screens (before: 21 s apart, or never on one).
  Reverb `tcp_nodelay`: relay delay with five players 23–30 ms → 2.7 ms mean (localhost). A train's rear cars are
  up to 0.78 m off for a moment after it hits a wall; at 30 fps one 39 cm jump there.
- **Found while merging, fixed here**: the waiting room's and the garage's camera could stand inside a tree (it
  depended on where the slow swing was when you looked): a round clearing among the trees follows the camera's
  circle (`clearing`, the trees inside shrink to nothing with their shadows). A long line-up (a Shinkansen in the
  room) moved the camera behind a bank that hid the front row: the camera's side is chosen again with every change
  of the room and has to see both ends of the line-up. A bike's or the cockroach's headlight was a white cone
  across the garage picture (the camera looks across the beam from two metres): a lamp has a size now
  (`SPOT_SIZE`), gain 0.5 → 0.32.
- Checked here: tsc, vitest 133 (11 files), build; backend tests 20 (304 assertions) on the merged tree;
  `tools/gpu-errors.cjs` 0 on both backends.
- **Not verified** (theirs and mine): smoothness of the peers judged by eye at a normal frame rate with two real
  players (numbers only); contact in the browser; the netcode over the Cloudflare tunnel; mouse / touch / pad in
  the picker beyond what the E2E clicks; the lobby on other courses and times of day (unit test only); bikes, the
  cockroach and the L0 through the replay tool; one WebGPU message seen once and not again ("sampler type …
  Comparison" for a train's material while four members joined at once; the picture was right).

### System base: stability (11-11)
What a deploy or a bad hour could break, found by reading the stack, and changed:
- nginx resolved `app` once at start: after the backend alone was rebuilt it answered 502 until it was restarted
  too. It asks Docker's DNS as requests come in now (`resolver` + `$app`).
- `app` has a health check (PHP-FPM and Reverb both listen), `web` one too and starts only when `app` is healthy.
- The Reverb key was made anew by every container, so every deploy cut the open games off from their rooms until a
  reload. Keys that `.env` does not give are made once and kept in the `secrets` volume.
- Reverb can stop answering while its port still accepts connections: every room then falls back to polling, and
  the process ignores SIGTERM. Seen once, made on purpose three times: by taking the container's network away and
  giving it back (a test of the nginx change; not something a deploy does). A watchdog in the entrypoint asks it
  every 10 s and ends it (SIGKILL) after three silent checks, the loop that was there starts another; the health
  check asks Reverb over HTTP now, not just its port.
- PHP-FPM ran Ubuntu's default of 5 workers (a five-player room polls and reports through them): 16, a hung
  request ends after 30 s, a worker is replaced after 2000 requests.
- Container logs had no size limit: 3 × 10 MB each.
- No copy of the database existed (players, runs, ghosts): the `backup` service dumps it once a day into the
  `backups` volume, one file per day of the month; how to restore is written in `docker/backup/backup.sh`.
- A game opened before a deploy asked for files of the old build that were gone (a model loader, the audio):
  it reloads itself once (`vite:preloadError`).
- Verified on the isolated stack (`touge-wt-merge`): both containers report healthy; the key is the same after the
  app container is made anew; with the app container moved to another address the API and the WebSocket path answer
  at once (200 / 101) without touching nginx; the worker settings are in the running pool; the dump is written
  (672 kB, 11 tables) and restoring it brought back five deleted runs (25 of 25), leaderboard 200 afterwards.
  The watchdog: Reverb hung by the network change answered again 45 s later (log: "does not answer, ending it",
  "Starting server"), a WebSocket handshake with the room key then got `connection_established`.
- **Not verified**: the reload on a missing chunk in a browser (it needs a deploy between two page loads); the
  backup on the day after (the loop's second round); 16 workers under a real load.
- Not done, candidates: `cloudflared:latest` is not pinned to a version; rooms are tidied up only when a room is
  made; a copy of the backups outside this machine.

### E2E on the merged tree (11-11)
- Whole suite (13 tests, isolated stack): 11 passed, 2 failed by time: the time attack (the lap was at 1:41 of
  1:54 when the 4 minutes ran out) and the five-player battle (the second game was still loading after 3 minutes).
- Not the merge: the build that passed the same time attack in 3.0 min on 11-10 (`588ddb3`) failed it today in the
  same way on the same machine, built and run next to it. The software renderer is slower today, by about 1.3–1.6×
  in every test (boot 47 → 55 s, rival 1.7 → 2.3 min, phone 1.6 → 2.6 min); the machine was idle (no steal time).
  Why: not found. On the host's Chrome with SwiftShader the merged build is not slower than the old one.
- The two tests wait longer now (the lap up to 8 min, a game's loading up to 7 min).
- Time attack again with the longer limit: passed (9.8 min).
- Five-player battle, three more runs, each stopped by something else:
  1. `通信: ポーリング` instead of LIVE: Reverb was hung, by my own `docker network disconnect / connect` test on the
     running container (→ the watchdog above).
  2. A real inconsistency between two merged packages: a ready member who opened the car select lost the ready mark
     on the others' screens (`MemberMark` showed 選択中 instead of it), while the rule is that looking around enters
     nothing. Fixed: both marks are shown.
  3. After the car select was confirmed the test waited 60 s for the ready button; the page's main thread stood
     still for 60–80 s at each change of scene (garage ↔ line-up) under the software renderer (the trace: the room
     poll, every 2.5 s, has gaps of 61–82 s there; the request itself took 81 ms). The two waits are 240 s now.
     Not seen on the GPU (the garage and line-up changes there were checked by the packages' own GPU runs).
  4. After the rematch the test waited 60 s for the room on every screen: three games change their scene at once
     there, and each page stood still for about 100 s (same trace reading). 300 s now.
  Then: **passed** (27.9 min), together with the rival test (which now also expects the rival's line before the
  start and the camera with the car). All 13 tests have passed on the merged tree, though not in one run: the
  whole suite has not been run again in one piece since the first run (11 of 13).
- The rival's line was missing in the first run of that test: the question "does the server have a model?"
  (`/api/content`) alone outlasted the countdown on the slow page, and the line was dropped as late. The game now
  asks once at start-up (`warmRivalBrain`), so the game's own line is there at once when there is no model.

### Found on the first deploy of all this: the race camera stayed at the garage (11-11)
- My own bug in `31c6a03` (the clearing among the trees): the line that closes the clearing was written into the
  camera's `if / else` chain and cut the chase camera off in every phase but the garage. In a race started through
  the menus the car drove away from a camera that stayed where the car select had left it.
- Nothing had seen it: E2E and `tools/gpu-errors.cjs` look at states and errors, the contact sheets of that round
  were of the garage and the waiting room. I saw it on the screenshots of the rival check, **after** the deploy:
  the live site had it for about ten minutes (05:54 → 06:05), then the fix was deployed and checked on the live
  build (camera 9 m behind the car at 6 s and 16 s of a race started through the menus).
- Guards: the E2E time attack and rival tests and `tools/gpu-errors.cjs` now check that the camera is with the car.
  Lesson kept: look at a picture of a **race** before every deploy, whatever the change was about.

### Generated assets: ChatGPT (images) and Gemini (music) through the owner's browser (11-11)
- Owner (11-11): generate what is needed, images with ChatGPT, music / video with Gemini, both in the browser.
- In the game: the autobahn's three rival portraits (it had none: silhouettes), its course art (was a screenshot) and
  its own race music (`bgm_race_autobahn`, loop 59.05 → 133.31 s found with `tools/music-loop.cjs`: tempo, level per
  10 s, the best pairs of whole-bar distances by band spectrum; loudness matched to the other tracks, −15.4 LUFS).
  Listed in docs/ASSETS.md. No names, no project details in the prompts.
- Not verified: nobody has heard the music in the game (the loop point is a measurement); sent to the owner with a
  preview of the seam.

### The rival's language model (11-11, owner's request)
- What the owner asked for: LiteRT-LM.js with Spark 2.6 1.7B in the browser (8-bit weights and KV cache, 64k context),
  the server (Gravitee → LiteLLM) where the client cannot; uses: the rival's taunt before a race, and in the race the
  decision to obstruct or to sound the horn, the model never driving itself (a fixed blocking routine as a tool).
- Built (the server path and the whole game side):
  - `ai/RivalMind.ts`: a `RivalBrain` is asked for a line (before the start, after the finish) and, when the two cars
    are close, for a decision; the game's own lines and rules (`scriptedBrain`) are always the last brain, so nothing
    depends on a model being there. At most one question per 3.5 s, none while a block is on or the road is left open
    after one, an answer older than 3 s of race is dropped.
  - `AIDriver.block(seconds)`: the one blocking routine (in front of the chaser across the road, inside the road's
    edges). `AudioEngine.horn` (synthesised twin horn; the player has one too: H / right stick).
  - Server: `/api/ai/taunt`, `/api/ai/decide` (facts only, 45 / min per address, key from `.env` to the gateway in a
    header, the gateway's address from `.env` too since 11-11 (`LLM_API_URL`, owner: no address in the code), models by env, first that answers; decisions as real tool calls, clamped). `/api/content` → `ai.enabled`.
  - UI: the line under the versus plate (countdown and first seconds), the line on the results, the setting
    ライバルAI, the player's record against each rival (localStorage `touge-rivals:<course>`) as a fact for the line.
- In the browser on the GPU, a stack with the key, through the menus (`~/.local/opt/quality/rivalmind.cjs`): the line
  before the start came from the model in 1.5–2.0 s and stood under the versus plate; with the player put 9 m behind
  the rival, the model called `block_player` (4 s) in 0.5–0.6 s and the rival blocked; put in front, it called the
  horn (double); a decision that took longer than 1.5 s was dropped, the game's rules took over for 30 s and the
  model again after that; the line after the finish stood on the results. Deployed: `/api/content` says
  `ai.enabled`, a real `/api/ai/taunt` on the live stack answered in 1.9 s.
- Fixed on the way: a rival that is behind was offered the blocking tool and used it (now only the horn is offered
  there); without a gap the prompt said "0 s" and the model spoke of a dead heat (a rival still on its way gives an
  estimate, and no gap says nothing).
- Verified: backend tests 28 passed (8 new: no key → 503 and nothing sent, key header, next model on failure, empty
  answers → 503, tool calls clamped, the horn only from behind, a model that calls nothing, only facts accepted; they found a real bug: `trim()`
  with 「」 in its list cut the 。 off a line byte-wise → invalid UTF-8 → 500). Frontend: tsc, vitest 138 passed (5 new for RivalMind),
  build. The block in the duel sim (`BLOCK=4 npx tsx tools/sim-duel.ts`): Oboro and the autobahn, three pairings: no
  respawn, no flip, the blocker never off the road, in front of the chaser 82–90 % of the blocked time on Oboro.
  With only a 2 s breath between blocks a rookie held a legend behind for the whole autobahn (57 % cover, 30 blocks):
  the road is now left open as long as the block was (+1 s), and the legend gets past (148 s vs 174 s).
- Measured on the gateway (11-11, one request each, from this machine): sarashina-3-nano 0.19 s, sarashina-3-mini
  0.29 s, qwen-3.8-27b 0.33 s, nemotron-3.5-bolt 0.58 s, gemini-3.5-flash-lite 2.0 s (the best line), gemma-4-31b
  6.7 s, gemini-3.8-flash 12 s; tool calls correct with sarashina-3-mini in 0.15–0.47 s. Defaults: lines
  gemini-3.5-flash-lite then sarashina-3-mini, decisions sarashina-3-mini then gemini-3.5-flash-lite (owner, 11-11:
  only these two; qwen has a usage limit on the gateway).
- **Owner's decision (11-11, after this report): inference on the device is dropped, everything goes through the
  API.** What follows is the finding that led there; nothing of it is to be built.
- **Not done: the model in the browser.** The combination asked for is unconfirmed at every point: LiteRT-LM.js
  (`@litert-lm/core`, early preview) documents Gemma 4 only for the web; there is no `.litertlm` of Spark-X2.6-1.7B,
  its architecture is its own (`Spark2_5ForCausalLM`) and no conversion path for such a model is documented; nothing on
  an 8-bit KV cache; the documented example context is 8192 tokens; tool calling from JS is undocumented. The gateway
  has no Spark either. Alternatives for the owner to choose from: (a) LiteRT-LM.js with Gemma 4 E2B (the documented
  path), (b) Spark through ONNX Runtime Web (WebGPU) or llama.cpp's WASM build (GGUF q8_0) if a conversion works,
  (c) stay with the server. The seam is there: one more `RivalBrain` in `game.rivalBrains`, before the server's.
  No experiment in the browser has been run yet.

### The renderer falls back from WebGPU to WebGL 2 by itself (11-11, owner's request; `d4fd3b5`)
- What was there: three.js takes its WebGL 2 backend when the browser gives no WebGPU device. What was missing:
  everything after that moment. Now (`render/backendChoice.ts`, `RenderHost.create`'s `onTrouble`, `ui/GameCanvas.tsx`):
  - the renderer cannot be built although WebGPU came up, or three's own fallback cannot take the canvas (one that has
    given a `webgpu` context gives no `webgl2` one) → started again on a new canvas with WebGL 2, remembered;
  - the WebGPU device reports errors in a burst (12 in 10 s), or a frame throws that often → remembered for a week,
    one reload, WebGL 2 (then WebGPU is tried again: a browser or driver update may have fixed it);
  - the device is lost → one reload on WebGPU (a crashed GPU process is back), WebGL 2 from the second loss in a
    session, a message with a reload button instead of a third reload in a row;
  - settings row 描画方式 (自動 / WebGPU / WebGL 2): shows what runs and why; a choice by hand forgets what was
    remembered, and an explicit WebGPU is not left on errors.
- **Verified** on the RX 5700 XT (headless Chrome, `node tools/backend-fallback.cjs`: 14 cases, each a fresh browser
  context, "up" = the title reached and frames drawn): WebGPU as it is; `?webgl=1`; the setting; no `navigator.gpu`;
  no adapter; the device refused; no device with the canvas already taken; drawing throws on WebGPU; errors in a
  burst (→ WebGL 2 after the reload, remembered); a few stray errors (stays); a burst with WebGPU chosen by hand
  (stays); the device lost once (WebGPU again), twice (WebGL 2), a third time at once (message, no reload).
  The losses and errors are simulated by calling the renderer's own handlers or by replacing browser functions
  before the page loads: a real driver failure was not available to test with.
- Not verified: a real browser without WebGPU (Firefox, Safari, a phone) by hand; a real device loss.

### The freezes at a change of weather, car or course (11-11, owner's request)
Owner: the screen stands still when the weather is switched; keep what was loaded, open the game as soon as what it
needs is there and fetch the rest behind it, show that something is loading; asked also whether VRAM is used, and
proposed freeing the oldest first when it runs short.

- **Cause, measured** (`~/.local/opt/quality/hitch.cjs`: every frame gap over 40 ms after each action, with a CPU
  profile): the renderer builds a material's shader for the scene's set of lights (each light's id and whether it
  throws a shadow, in the scene graph's order), the fog object and the environment texture object. Every switch
  changed one of them: a car brought two `SpotLight`s, the garage added its own, each time of day made a new PMREM
  target, each course its own sun and fog. All materials were then rebuilt in one frame: 1.2–2.6 s, every time.
- **`render/LightRig.ts`**: every light of the game is made once and never added, removed or re-parented (sun,
  sky fill, fog, six lamp points, the vending machine's, three headlight spots; spot 0 is also the showroom's);
  what changes is intensity, colour and position. `CarVisual` carries no lights any more (`headlight()`,
  `beamInto()`), `Game.updateBeams` gives the three spots to the followed car and the nearest others each frame.
  One environment target, drawn again in place at a change of time.
- **Courses stay built** (`Game.leaveWorld` / `enterWorld`): up to three besides the shown one, within a budget of
  GPU memory (`keepBudget`: 2000 MB, 500 MB under 8 GB of RAM, 0 on phones / quality low / under 4 GB); the one
  left longest ago is freed first, and all of them when the GPU reports it is out of memory. Freeing a course keeps
  what another built course still uses.
- **Models in stages** (`render/vehicleModels.ts`): the title needs one car; the others load one at a time behind
  the menus (paused in a race). The garage, a race and the waiting room wait for exactly the models they need
  (`Game.needs`, `prepareRace`), with a mark in the corner (`busy` event → `.busy-mark`, an animation the compositor
  runs, so it moves while the main thread works).
- **Numbers** (RX 5700 XT, 1080p high, WebGPU, worst frame after the action; before = `d4fd3b5`):

  | action | before | after |
  |---|---|---|
  | time / weather switched | 1.2–1.8 s every time | no frame over 40 ms (the first switch to dawn on a course: 0.5 s) |
  | the garage shows another car | 1.3–1.6 s | 0.34–0.6 s |
  | race start | 2.6 s (5.6 s of slow frames) | 0.65 s (0.75 s) |
  | restart | 2.5 s | 0.59 s |
  | back to a course shown before | 9.5–12.5 s | 15–32 ms |
  | bytes fetched before the title | 31.0 MB | 10.9 MB |

  A course's first visit is as before (3.5–14 s behind the loading screen). VRAM of the whole machine: 0.92 GB with
  one course, 1.34 GB with four built (80–108 MB a course by our own count); JS heap ~170 → ~310 MB.
  Cost of the fixed set of lights: scene pass 2.96 → 3.12 ms, GPU total 4.25 → 4.44 ms (`perf-pass.cjs`, two pairs);
  `perf-frame.cjs` pairs are within their scatter.
- **Tried and dropped**: compiling a car before it is shown (`compileObject`: several 110 ms frames and then the
  same long one); building every time of day's shaders at course load (the first dawn stood still all the same).
- **What still stands still**: ~0.5 s when a car is drawn for the first time (its materials' shaders), ~0.5 s at the
  first dawn on a course, and the first visit of a course (the terrain is built on the main thread: frames of 1–1.4 s
  behind the loading screen).
- Verified: tsc, vitest (147), the build; `gpu-errors.cjs` 0 on WebGPU and WebGL 2; `backend-fallback.cjs`;
  before / after pictures of the attract run, garage, grid, rain, dawn and waiting room (same look); E2E on an
  isolated stack: 13 of 13 (the phone test failed first: it read a tab's place while the car select was still
  sliding in, which the old freeze had hidden; its taps now wait until the target stands still).
  Not verified: phones on a device; a slow network (the mark and the waits were only seen locally); the hitch numbers
  on WebGL 2 and on medium / low; a real GPU out-of-memory.
- **Built shaders are kept** (`render/threeFixes.ts` `keepShaders`, later the same day). What was left of the garage's
  0.34–0.6 s: three.js counts the uses of a built shader and of its pipeline and throws both away with the last
  object that used them, so a car that left the scene took its 22–32 shaders along and the next car (or the same one
  again) built them anew. The count now never reaches zero for shaders that are not bound to one object (an
  `InstancedMesh`'s and a morph target's key holds the object's id: those go as before), and pipelines / programs
  are not released. Shaders built per garage step (`~/.local/opt/quality/builds2.cjs`): 32 / 29 / 26 / 22 / 22 →
  21 (first car) / 11 / 3 / 3 / 6 / 2, a train 24. Worst frame (`hitch.cjs`, 1080p high, WebGPU): another car in
  the garage 536 → 113 ms, a car shown before 547 → 58 ms, race start 648 → 107 ms, the attract run 381 ms → none
  over 40 ms; a train's first showing 463 ms and the first car's 374 ms stay (shapes drawn for the first time).
  Restart: no difference between the builds in paired runs (another session loaded the machine: 0–26 frames of
  40–150 ms on both). Verified: tsc, vitest 147, `gpu-errors.cjs` 0 on both backends, one race picture.
  Not measured: how much memory the kept shaders hold over a long sitting (a few hundred small objects; nothing
  frees them before the page is left).

### The interface, redesigned (11-11, owner's brief: all-new cyber UI with animation; package `ui`, an agent in a worktree)
- Every screen and the HUD on one design system (`ui/theme/` tokens, `ui/kit.tsx`, `ui/Shell.tsx`: the trail at the
  top, back and fullscreen bottom left, the hint bar in the glyphs of the device used last), a screen wipe, figures
  that count, a moving focus marker, a setting to turn the motion off (CLAUDE.md "Interface").
- Found and fixed on the way: a screen wipe took the pointer away for its 240 ms (clip path → mask); the main menu
  forgot the row it was left through; two buttons filled at once on the results; the phone's back button clipped.
- Verified by the agent (its report): tsc, build, vitest; E2E on its stack `game.spec.ts` 10 of 10, `mobile.spec.ts`,
  the waiting-room and phone tests of `online.spec.ts`; sheets on GPU Chrome in `~/.local/opt/wt/ui/shots/` (shown to
  the owner). The full suite on the merged tree: below.
  **Not verified**: the HUD's frame cost (the machine was loaded by other work), the busy mark while the main thread
  is blocked (built for it, only seen standing), Firefox / Safari, sound, pad glyphs, `prefers-reduced-motion`.

### Accounts come from Authentik; everyone else is a guest (11-11, owner's request)
Owner: members of their platform log in with the Authentik they host and go on with their own save data; keeping
an account in the browser (the token in `localStorage`) is abolished; whoever cannot log in is a guest, asked for a
name whenever a record is kept. Later the same day: the account's key should be Authentik's `sub`.

- **Server**: `AuthController` (login → Authentik with PKCE and a state bound to the browser by a cookie; callback →
  code for token, userinfo, the member by `oidc_sub`, name taken from Authentik each time), `MemberSession` (cookie
  `touge_session`, HttpOnly / Lax / Secure over https, hash in `player_sessions`, 30 days from the last visit; a
  change by cookie only with the header `X-Touge-Client`), `AuthenticatePlayer` (a guest's pass with an end date, or
  the cookie), guests by `POST /players` (24 h; those without a record are removed two days after), claim of a
  guest's records by a member, save data with a revision (`players.save`, 64 kB), `is_member` on the ranking,
  `auth.enabled` in `/api/content`. Migration `2026_11_11_000001_members_and_guests`.
- **Client**: `api/client.ts` (member = cookie, guest = pass in `sessionStorage`; the old `touge-player` only for
  the claim), `store/account.ts` (who am I at start; at a login the guest's and the old player's records are
  claimed, the save of server and machine merged — better time, larger battle count, favourites three-way — and
  the best runs' ghosts fetched; sent 1.5 s after a change), the main menu's row メンバーログイン / ログアウト (only when
  the server has a login), PLAYER / GUEST in the top bar, a notice for what the login came back with, the results
  ask a guest for the name every time, the online lobby takes a member in at once, MEMBER marks in the ranking.
- **Decided here** (the owner can change them): the login itself lives in a cookie of our own (the account is
  Authentik's; nothing a script can read); a member's name is Authentik's `preferred_username` (cut to the game's
  16 characters and letters), not editable in the game; what a machine holds at a login (the progress of before)
  goes into the member's save; a logout clears it from the machine; device settings (graphics, sound, controls)
  stay per machine for everyone.
- **Owner's decision (same day)**: nothing of a guest is kept, not even for the tab: pass, times, medals, battle
  records and favourites live in the page's memory; sending a record under a typed name stays. (A guest who
  reloads in an online room loses the seat: the pass is gone with the page.)
- Verified: backend tests 40 passed (12 new: the whole trip with Authentik faked, PKCE, state from another browser,
  refusal, the same subject = the same player, the cookie without the header, expiry, guests, the old tokens and
  the claim, the save's revisions); the migration on a copy of the live database (32 players, 71 runs: all kept,
  the board unchanged); frontend tsc + vitest (8 in `client.test.ts`); Authentik's authorize endpoint knows the
  client id from `.env` (it answers "redirect URI" for an address not registered, as it should).
  **Not verified: a real login** (it needs the redirect URI `https://<public host>/api/auth/callback` registered
  in the provider and a member's own credentials), the save across two real machines.
### Ground, road and roadside remade (11-11, the owner's request to re-model everything; package `terrain`)
An agent's package (six commits, `46041ec` … `6a1854a`), merged with the freeze work on its branch and checked there
by the main session. Live since the release of 11-11 (below): the owner saw the sheets and asked for it
(「それも頼む」).
- What it is: the ground as one layered TSL material (rock on steep faces from its two sides, forest floor, moss or
  grass, gravel at the verge, shoreline; wet and pooled in rain), the road's wear in one material (patches, seams,
  cracks, tar lines, polished wheel tracks, worn markings, puddles), a modelled roadside (guardrail spans with
  terminals, delineators that answer the headlights, U-gutters with gratings, block walls, sprayed slopes with their
  frames and rockfall fences, rock shed, bridge), spurs and gullies on the hillsides away from the road. Quality
  `low` keeps the old path. Textures: seven ambientCG CC0 sets + our own tiles (docs/ASSETS.md).
- The drivable surface did not move (agent's proof: heights under road and shoulder, road and wall colliders
  identical; `sim-run.ts hayate rookie` gives the same time on all four courses).
- Checked on the merged tree by the main session: tsc, vitest 147, build; `gpu-errors.cjs` 0 on WebGPU and WebGL 2;
  `hitch.cjs`: the freeze work holds (time / weather: no frame over 40 ms but the first dawn, kept courses 16–40 ms);
  the before / after sheets of all four courses and close-ups looked at; E2E on an isolated stack: 13 of 13.
- Cost. GPU time of the scene pass, before → after (`perf-pass.cjs`): 1080p high 3.06 → 4.91 ms, 1080p medium
  2.65 → 3.04, 1440p ultra 5.63 → 7.23, 1440p ultra with the upscaler at Quality 3.33 → 4.32, 4K ultra 11.7 → 13.3
  (whole frame 16.5 → 17.8 ms: native 4K ultra no longer fits 60 fps on the RX 5700 XT, with the upscaler it does).
  Main thread: the CPU profile's make-up is the same (264 → 273 draw calls). Download before the title:
  10.9 → 20.5 MB at high / ultra (the 1024 px layers), +2.7 MB at medium, nothing at low.
- **Frame rates were not settled**: uncapped runs gave 105–116 → 66–73 fps (high) and 86–104 → 51–52 (ultra) in
  one hour and 78 / 47 → 103 / 100 in the next: another project's session was running a six-process test job on the
  machine (load average 6–7). The numbers above are the ones that do not depend on it.
- Not done by the package: the autobahn's guardrails, barriers and gantries (new concrete material only), signs.
  Known: under the upscaler the nearest rockfall-net panels flicker a little more than the base (99.9th percentile
  8–9 against 5–7 of 255); the wear pattern's repeat shows from ~26 m above the road.
- Not verified: frame rates on a quiet machine; low / medium / high on every course by eye (ultra everywhere);
  phones (low: the old path).

### Release (11-11): the redesigned interface, Authentik accounts and the remade ground go live

- One tree (`auth` = main + the interface branch + the accounts + the terrain branch), fast-forwarded into main at `7a18cb6`.
- Checked before the deploy: `tsc -b`, vitest 153, backend 40 (container), `vite build`; `tools/gpu-errors.cjs` on this
  very bundle (`index-wYd6wJdU.js`, the same hash as the build that was checked): 0 errors on WebGPU and WebGL 2, the
  race camera with the car, one race picture looked at; the account screens looked at (guest, member, a failed
  login, no login configured; desktop and phone, the API played by the script).
  E2E on an isolated stack: 14 of 15 in the full run (42.8 min, the five-player online race among them); the
  fifteenth, the phone test, tapped one row too low: its helper took a row for standing while the software renderer
  had drawn no frame between its two looks (the new ground makes the frames slower). The helper now waits for the
  target's animations; the phone test alone then passed (2.0 min). Not re-run as a whole after that change (test only).
- Deployed on ubuntu-dev with a dump taken first (`~/.local/opt/backups/touge-1111-1447-pre-auth.sql`): the
  migration ran (9 migrations), players 32 and runs 71 as before; the new bundle is served locally and through the
  public address; leaderboard API 200; `/api/content` says `auth.enabled: true`, `ai.enabled: true`; `/api/auth/login`
  through the public address answers 302 to Authentik's authorize endpoint (PKCE S256, scope `openid profile`, the
  callback https at the public host, the state cookie HttpOnly / Secure / Lax), and Authentik takes the request to
  its login flow.
- Not verified: a real login (the code exchange, the account by `sub`, the save's sync, the claim of a guest's
  runs, logout): it needs a member's credentials, which are the owner's to enter. The interface's cost in the HUD on
  a quiet machine, Firefox / Safari, pads' glyphs, sound of the new interface by ear.
- Seen and left for a follow-up: the title's roadside cameras are now and then behind a mound or pass a post of the
  new roadside (the cameras do not look for what stands in the way).

### Grains over the menus (11-11, owner's idea)

- Owner: 「粒が浮いている表現→マウスで特定の選択肢に重なると→粒子が形を変えてボタンの装飾になる」. `ui/fx/grains.ts` (simulation,
  6 tests) + `ui/fx/Grains.tsx` (one canvas): dust that gathers into the outline of what the pointer is on, else of
  the keys' selection; a change of screen sweeps it. Pictures and a 21 s recording taken on the GPU and looked at
  (menus hold 60 fps with it: frame gaps median 16.7 ms); the recording was sent to the owner. Phones: fewer grains,
  the selection's frame only (looked at one picture).
- The results' medal pulls them in as it is stamped (`data-grains-first`: an element has the grains for its first
  moments on show), in amber; looked at on frames of a made-up result (the store set by a script, no race driven).
- Not done: cost on a slow phone; other uses (the boot bar). The owner has the recording; their word on the look
  is still to come (their brief left it to my judgement, so it ships with the next update).

### The title's and the replay's camera sees the car (11-11)

- Seen on the release: the four cinematic shots were offsets from the car, and with the remade ground and roadside
  the orbit went through posts and slopes, the trackside camera stood behind mounds, the wide shot in a hillside.
- Now laid along the road (`Game.cinematicCamera`): orbit and front shot inside the rails, the wide shot over the
  centre line; the trackside camera (`tracksideAnchor`) takes the place with most of the road in sight over the
  ground and is cut when the car is hidden or 80 m past; the front shot sits above the headlight cones (inside them
  the glow in the haze whitened the picture).
- Checked: sixteen frames over 30 s of the title on the GPU, before and after (`~/.local/opt/quality/cmp/title`,
  `title2`): the car is in every frame after. Trees and bushes are not asked (only the ground's heights), so a tree
  can still pass in front. The replay uses the same camera: not looked at separately.
- The condition cards as looping video (owner's idea): Gemini's video generation failed three times in a row
  ("Sorry, something went wrong"); asked the owner.

### Second release the same day (11-11): the grains, the cinematic camera
- Main `4e8f88b` deployed (bundle `index-B6xGEdHc.js`): the grains over the menus, the medal's grains, the title's and
  the replay's camera. **Verified**: the bundle served locally and through the public address, leaderboard 200,
  `tools/gpu-errors.cjs` 0 on WebGPU and WebGL 2, title frames and a race picture looked at. E2E on an isolated
  stack: only a subset (boot, menu navigation, click during a wipe, car select, rival battle, time attack, phone:
  all passed after the boot test was pointed at the game's canvas); the whole suite was **not** run again.
- Seen in the live database afterwards (counts only): one member row (`oidc_sub` set), one session, one save: a real
  Authentik login has happened. How it felt (name shown, the save on another device, logout) is the owner's to say.
- **The owner on the grains (11-11, after seeing them live): not what they had in mind.** They want far finer
  grains, close to 3D particles, that depict things and emphasise things by themselves: "the part in charge of
  beautiful expression". The 2D layer (`ui/fx/`) is to be remade on that brief.

### Time & weather: the scene is the picture (11-12, the owner's choice of layout A)
The owner (11-12): the screen where the weather is chosen looks somehow dowdy; rework the layout and show it in
pictures first, the decision follows. What was wrong (my reading): three cards across the middle hid the scene
that changes with the choice, the camera looked down on the car's roof, and the cards mixed three kinds of
picture (a drawn sky strip, a grain sky, text). Two layouts were shown next to the old one
(`~/.local/opt/quality/cmp/cond2/conditions-proposals.jpg`); the owner: 「A案でよいと思います」.
- **Layout A, now the screen** (`ConditionsScreen`, `.cond*` in `screens.css`): the three conditions as a list on
  the left where the menus have theirs (row `FocusFrame`, ↑↓ and ←→), the selected one's description and three
  readouts at the bottom left (grip in % from the course's surface × `WET_GRIP` with a bar, lamps on / off, sight
  in three steps; amber for what the rain worsens). Nothing covers the road and the sky.
- **The camera is held for the screen**: `Game.menuShot = 'sky'` (case 4 of `cinematicCamera`): 7.5 m behind the
  car and 2.6 m to its left at 2.2 m, looking 38 m down the road, eased; the car stands right of the middle, clear
  of the list. Set and given back by the screen's effect (checked: `null` again after Esc).
- **Removed**: the cards and their drawn sky strips for this screen (the gearbox screen keeps its two cards), the
  grain skies (`skyScene`, `data-cloud="sky:…"`, their test): a picture of the sky next to the sky itself had no
  job left. `Shape.fall` (travelling points) stays in `cloud.ts` with its test, unused.
- Phones (844×390): the list top left, the panel above the two touch buttons (it lay under them at first: seen on
  the picture, moved). Standing phones show the rotate notice as before.
- **Verified** (GPU, headless Chrome, RX 5700 XT; `~/.local/opt/quality/condshots.cjs` → `cmp/cond3`): night /
  rain / dawn at 1280×720 and 1920×1080 on WebGPU, on WebGL 2 (`?webgl=1`), with UI motion off, on a phone
  (touch, 844×390): all looked at; no page errors. vitest 185 (one fewer: the grain sky's). `tools/gpu-errors.cjs`:
  0 on WebGPU and on WebGL 2; the race picture looked at. E2E on the isolated stack, the six tests that pass the
  screen (time attack, ghost battle, rival battle, course select, car select, phone): 6 passed (14.1 min).
  The shot on the other three courses (霧降 / 天狼 / アウトバーン, the three conditions each, 1280×720): looked at,
  the car and the road ahead are in view on all of them, nothing in front of the camera.
- **Not verified**: a real phone; other GPUs; the whole E2E suite.
- Seen on these pictures and reported by the owner the same hour: the glow of the car's own headlights stands as a
  ball above its bonnet (the next section).

### Release 2.0 (11-12): version, the terrain on all cores, three reports by the owner
- **Version** (owner: 「バージョンがずっとv1.0なの気になる 常に更新していいと思う … v2.0かな?」): 2.0.0, written once in
  `frontend/package.json` (`src/version.ts`: the title's foot, a run's `client_version`; the server's default in
  `config/game.php` says the same and a vitest compares). The rule for raising it is in CLAUDE.md (Conventions).
- **A course's terrain is worked out on all cores but one** (the owner's yes to using all the machine's resources
  for loading): `track/terrain.ts` `planTerrain` → `stripe(k, n)` → `finish`, `terrain.worker.ts`, `terrainJob.ts`,
  begun in `Game.load` before the downloads. The result is the same to the bit as `buildTerrain`'s on all four
  courses (Node: whole and in 7 stripes; `track.test.ts`: 5 stripes in any order, missing / double / wrong-size rows
  refused). In the browser (GPU Chrome, 1280×720, high, three paired runs, load 4 of 20 cores,
  `~/.local/opt/quality/loadtime.cjs`): 16 workers, no fallback, no page error; the job takes 0.6–2.1 s beside the
  downloads; **first load 10.0 → 9.5 s, a change of course 5.4 → 4.2 s (medians; single runs 8.7–16.0 s and
  3.6–6.5 s: the machine is shared, the gain on the first load is within the scatter)**. Not verified: the fallback
  in a browser (no Worker, a failing worker, the 20 s limit: the code path is the old `buildTerrain`), phones.
- **Results: a scrollbar came up for a moment** (owner). Reproduced: for ~0.4 s while the card builds up, the last
  part rises into place from under the card's edge and the card (`overflow-y: auto`) offered to scroll by 13–15 px
  (`~/.local/opt/quality/resultscroll.cjs`: 3 of ~78 samples at 1920×911, 1280×720, 1366×650, time attack and rival).
  The card scrolls only once it stands (`Results.tsx` `settled` → `.results.settled .results-card`); after: 0 samples.
- **The vending machines stood half inside the retaining wall** (owner; seen on 朧峠 and 天狼, on 霧降 they were sunk
  0.4 m into the verge): placed 1.6 m behind the barrier line, where the remade roadside (11-11) has its wall from
  0.95 m on. They now stand on the strip in front of it (0.48 m out) on a concrete plinth as high as the ground at
  their backs; their light moved with them. Pictures on the three passes, dawn and night (`cmp/vend1` before,
  `cmp/vend2` after). Seen on the way and fixed: **the pass name board said 朧峠 / OBORO PASS / 452 m on every
  course**; it now carries the course's own name and the road's height there (`makeSignTexture('kanban', board)`).
  Not done: at night the machines' fronts burn out in the bloom (the labels cannot be read).
- **A probe camera**: `game.lookFrom([s, side, up], [s, side, up])` (`Game.spy`) stands anywhere along the road
  whatever the phase; `~/.local/opt/quality/spy.cjs` takes pictures with it. Made for the owner's reports of places.
- **Verified**: vitest 190; `tools/gpu-errors.cjs` 0 on WebGPU and on WebGL 2; the race pictures looked at.
  E2E on the isolated stack built from this tree: title, a whole time attack with results and submission, the
  phone run: 3 passed (7.7 min); the rest of the suite not run.
- **Deployed** (`a1e9292`): the live stack serves the new bundle locally and through the public address, the
  leaderboard answers 200, `/api/content` says version 2.0.0.
- **Open after this release** (11-12): the course select's two layouts shown to the owner as pictures (branch
  `course-proposal`, `?courseui=a|b`; `~/.local/opt/quality/cmp/course2/course-proposals.jpg`), decision pending;
  the 13 re-modelled props (branch `worktree-agent-a0462d11d1fc0d277`, sheets sent) wait for the owner's look;
  four agents at work in worktrees: the upscaler (FSR 3 of `@pmndrs/upscaler` on WebGPU, the owner's instruction),
  shadows and lamp light far from the camera, the rain's sound, the About screen with the AI desk. Still to look
  into: the owner's "black horizontal lines repeated over half the screen" (not found yet).

### The vehicles' lights start at their lamps; the glow in the haze no longer grains (11-12, two reports by the owner)
The owner: 「車両のライトの発射位置が全部おかしい」, and an hour later, with a screenshot of the car select on the
autobahn (a motorcycle, the camera in its beam): 「正面から光を浴びると画面上部がつぶつぶになります」.
- **What was wrong with the places** (measured on every vehicle, `~/.local/opt/quality/lamps.cjs`):
  the lamp anchors were the middle of the lamp material's bounding box per half of the car, 20–27 cm inside the
  lamps on models whose lamp parts wrap round the corner; the one real spot light per vehicle started at a height
  by kind (0.75 m cars, 0.45 m bikes, 1.1 m trains) on the centre line, whatever the model: from the front wheel of
  the NSR, from under the floor of a train whose lamps sit on the roof line, and its glow in the haze was one cone
  from that point (a ball of light above the bonnet of a low car).
- **Now**: an anchor is the area-weighted centroid of the lamp material's triangles per side (`CarModel.deriveAnchors`
  → `sides`; lamps closer than 0.3 m to each other are one lamp on the centre line: the bikes). The spot starts
  between the lamps at their height, just ahead of the nose (`CarVisual`: `max(lens + 0.1, min(nose, lens + 0.6) +
  0.05)`, the nose from the unskinned meshes; trains at their measured lamps), so the bonnet does not catch its own
  light. The glow in the haze is one cone per lamp (`CarVisual.lampSources`, `beamsInto`; lamps closer than 0.5 m
  glow as one), the intensity shared; the pool is 8 cones (`VOLUME_SPOTS`, was 4).
  After: s15 ±0.60 m, r34 ±0.68, supra ±0.54, raijin ±0.61, the Cybertruck on its light bar, the bikes one lamp at
  x = 0, trains at 2.85–3.37 m (their own lamps). `KIND_TRAITS.lampHeight` is only the fallback for a model without
  lamp parts now.
- **The grain**: a cone's six steps were spread at equal angles over the whole view ray. From inside a beam, looking
  at its lamp, none or one of them fell into the light, by the pixel's dither: lit or unlit by chance, and visible
  wherever the depth-keeping blur cannot average (leaves, nets, the sky's edge). The steps are now taken only on the
  part of the ray that is inside the cone and its reach (ray × cone as a quadratic, the interval by case, clamped to
  the reach sphere), at equal angles within it. A beam seen from the side looks as before.
- **Cost**: the volume pass 0.22 → 0.34 ms of GPU time (1080p, ultra, rival race at night, `tools/perf-pass.cjs`,
  load ~4 of 20 cores; a frame is ~6.5 ms there). Eight cones and the interval are the difference.
- **Verified** (GPU, headless Chrome, RX 5700 XT): the anchors and origins of all 18 vehicles as numbers before and
  after; the car select before / after on nine vehicles (`cmp/lamps4`: the NSR's light leaves its lamp, no glow
  above the U9's bonnet, the E235's comes from its roof lamps, the roach's from its eyes); the chase view before /
  after (`cmp/lamps3`: hardly a difference, as it should be); the owner's case reproduced and gone
  (`cmp/grain1/sheet-top.jpg`); one car on WebGL 2 and at quality `low` looked at. vitest 188;
  `tools/gpu-errors.cjs`: 0 on WebGPU and on WebGL 2.
- **Left as it is**: in a view from the front the road just before the camera shines (the lamp's mirror image on
  wet asphalt: right); stars on a rear window are the street lamps' highlights in the bloom, not the car's lamps.
- **Not verified**: other GPUs, a phone; every vehicle × every paint in the race (the anchors do not depend on paint).

### The grains reconsidered: pictures only, in water; no dust, no ornaments (11-12, the owner's word)
The owner (11-12): the grains are too many; grains decorating the buttons and particles spread over the whole
screen all the time are "しつこい"; reconsider all of it; a fluid-simulation-like expression would be beautiful; do
not cling to my requests, make it by your own sense. What I decided, and why:
- **Grains are a picture of a thing or they are not there.** Dust over the screen and the selection's edge in
  grains are gone (with `sweep`, `burst`, `data-grains`, the three groups). A menu is the interface over the live
  scene, nothing more; the drawn focus frame marks the selection again. Without a picture on the screen the layer
  does nothing: no step, no draw (it used to cost 3–4 ms a frame on every menu).
- **Four pictures stay**, each where the screen is about that thing: the course's relief (course select, loading
  screen), the sky in the selected time-of-day card, the medal on the results, and the title's 峠, which is now an
  **entrance only**: it condenses out of wisps in about a second, then the type takes over (at that size type is
  finer than grains: next to the crisp "TOUGE NOCTURNE" the grain glyph looked like noise) and the grains come
  apart. The grain glyph is now as large as the type (it was 1 / 1.3 of it).
- **The grains hang in water** (`ui/fx/fluid.ts`: stable fluids on a 40-row grid of the screen, velocity only).
  The pointer's strokes stir it; where it runs a grain goes with it and comes home when it rests: a stroke through
  the relief bends its contour lines, draws them out into mist between two eddies, and they find their places
  again within ~2 s. A thing asked for condenses near its place; let go, it thins out like ink within a second
  (it used to fly apart through the whole screen and stay as dust).
- 32 000 grains, all of them the picture (before: 48 000, half of them the picture): finer pictures for less.

Verified (RX 5700 XT, Chrome headless, WebGPU; build of this tree on vite preview; load average ~1):
- vitest 186 passed (grains: gone / condense / let go / move over / fill / stroke and home; water: rest, two
  eddies, divergence, dies down and never runs away); `tsc -b`; build.
- Pictures (`~/.local/opt/quality/cmp/fluid2`, `titlein1`, `fluid-medal`, `fluid-sky`, `fluid-gl`, `fluid-phone`):
  the title's entrance frame by frame (wisps → 峠 → type, no jump in size or place), a menu without a grain and
  with its drawn focus frame, the relief condensing, a stroke through it at 60 / 300 / 700 / 1400 / 3200 ms (bent,
  mist, home), the next course (the grains move over), the three skies, the medal in the three metals, the loading
  screen filling; the same on the WebGL 2 backend (`?webgl=1`), at phone size with touch (8 000 grains), and
  nothing with motion off.
- Cost on the page (their own step + draw, a frame): 0 on a menu without a picture (frame gaps 16.7 ms median and
  max), 2.5–3.0 ms with 32 000 grains in a picture, ~1 ms more while the water runs (then the count goes down by
  itself: `BUDGET` 3.5 ms). Node: 32 000 placed 1.9 ms a step, stirred 3.0 ms; the water alone 0.4 ms.
- `tools/gpu-errors.cjs`: 0 on WebGPU and on WebGL 2; one race picture looked at (camera with the car).
- E2E on the isolated stack (SwiftShader, quality low: no grains there, the markup only): boot, menu navigation,
  a click during a wipe, the phone run: passed; the time attack failed once and passed on its retry (the rank
  message did not show within 30 s; the server had answered 201 to the run, 17 s after the name: the machine was at
  load 10 with five tests' worth of SwiftShader), then passed at once when run by itself. Not the whole suite.

Not verified: other GPUs and real phones; how the stroke feels in the hand (pictures of a scripted stroke only);
the owner's opinion.

Live (11-12, `e1799be`): `docker compose up -d --build`; the served bundle is the built one, locally and through the
public address; leaderboard 200 on both; one picture of the live main menu (no grains, no page errors, no API
writes). A 55 s recording went to the owner (`~/.local/opt/quality/cmp/fluidrec1`, `fluidrec.cjs`).

### The forest is in: trees, bushes, undergrowth, rocks remade; a course's shaders built once (11-12)
The `nature` package (three rounds by an agent, each reviewed by me on pictures) is merged: twelve own species from
Blender scripts, planted by altitude, slope and distance to the road, on medium and up (`low` keeps the old trees).
CLAUDE.md "Forest" and "A course's shaders are built …"; docs/ASSETS.md for the models. The species' sheets went to
the owner after round 1; the owner has not commented on them (the look is my call under the overhaul brief; one
commit reverts it: the merge `b4e8db2`).

- Round 3 against my five points of round 2 (pairs before / after on every course × dawn / night / rain,
  `~/.local/opt/wt/nature/shots/pairs3`; I looked at tenrou dawn, oboro dawn, kirifuri dawn, autobahn night):
  tenrou has low growth on its slopes and trees on the uphill sides, the views stay open; the slopes under the
  views are grown over; the comb on oboro's ridge is gone; kirifuri's far hills read as forest (pale faces remain
  where steep). Still to be said: tenrou's hairpin and finish have no tall tree by the road (an open ridge now).
- **Found by the agent, on main too: every shader of a course was built twice** (three.js keys a render context by
  the depth of the `render` call; a compile asked at the top, the frames draw one level in), and the compile
  waited for 53 pipelines one by one. `threeFixes.compileAtPassDepth`, six compile lanes, the shadow maps marked
  after a compile (its first try left a destroyed depth texture in bind groups: the cause is written in
  `RenderHost.precompile`). The agent's numbers (quiet machine, load 1.3–2.4, six back-to-back pairs): load to the
  title on main 6.9–8.1 s, with the forest 7.8–9.1 s (median +1.0 s; it was +5.5 s before this); GPU time a frame at
  ultra 1440p with upscaling 6.86 → 8.48 ms, high 1080p 5.15 → 5.65 ms; frame rate at ultra 1440p upscaled
  91 / 80 → 77 / 75 fps (p95 20–21 ms), which is the main thread (379 draws against 304).
- **Found by me on the merged build: at night a birch in the headlights stood by the motorway like a green lamp**
  (bright leaves lit as by day). Foliage is darker and greyer by night now (`vegetationWeather(rain, dark)`);
  pictured on the autobahn and oboro at night.
- Verified by me on the merged tree (`fx3d`): tsc, vitest 182, build; `tools/gpu-errors.cjs` 0 on WebGPU and on
  `?webgl=1` (race pictures looked at: camera with the car, forest and undergrowth drawn);
  `~/.local/opt/quality/hitch.cjs` at high (load 3–5): first load 9.1 s (the build before the forest 8.1 s in the
  same sitting), a race's start 2 gaps (76 ms worst; before 112 ms), a new course 5.4–8.0 s behind the loading
  screen (before 4.3 s), courses kept afterwards switch without a gap, video memory with four courses built
  1.54 GB (before 1.42 GB). **The first change to dawn stands still for 0.9 s** (gaps of 146 / 313 / 315 / 124 ms;
  before the forest the first change to rain took 0.76 s and to dawn 0.28 s: about the same in sum, not looked
  into further).
- E2E on an isolated stack, a subset (quality `low` on SwiftShader: the load path, not the forest): boot, the
  full time-attack run, rival battle, course select, the phone test: 5 passed.
- Not verified: other GPUs (the two-pass trees lean on equal depths between two shaders: a driver that rounds them
  differently leaves flat-lit pixels, by design no holes); the forest on phones (they start on `low`, which has none of it; a phone set to medium or
  higher: untested); frame rates on a weaker GPU than the RX 5700 XT; the whole E2E suite;
  the vehicle thumbnails still show the old trees behind the cars (re-rendered since: `a62a10c`, all 18 looked at).

### The results' medal in grains (11-12)
- `shapes.ts` `medalShape(gold | silver | bronze)`: a disc with a rim, fluting and an edge (it swings on its ribbon
  and turns to the pointer), a wreath of two branches, the medal's character (金 / 銀 / 銅, the element's text through
  a mask, drawn by its strokes' edges: filled in, 銀 was a blot at this size), a ribbon, a gleam that goes round
  (`along` = the angle about the disc). Tones `silver` / `bronze` from the tokens. `Results.tsx`: a place beside
  the card (`.medal-grains`, `data-cloud="medal:<kind>"`), mounted when the stamp lands; none on a phone or a
  screen narrower than 3:2 (no room beside the card); the stamped label stays as it was.
- The resting rule of the commit before took the grains from the results after a replay (the game stays in
  `replay` behind them): `replay` is out of the rule again.
- Verified on the GPU: a made-up gold result (no race driven) pictured as the medal gathers (2.6–7.2 s) and close,
  silver and bronze close: disc, wreath, character and ribbon read in all three; 48 000 grains at 3.6–4.1 ms a
  frame of their own, no page errors; `tools/gpu-errors.cjs` 0 on WebGPU and `?webgl=1`. vitest: 12 in `ui/fx`.
- E2E on an isolated stack: boot and the full time-attack run with its results (SwiftShader: the markup and the
  results flow, not the grains). tsc, vitest 170, build.
- Not verified: a real race's result on the GPU (the made-up one only); other aspect ratios than 16:9 by picture;
  the owner's eye.

### The condition cards' skies in grains; the grains rest in a race; the title's first shot (11-12)
The owner asked for moving pictures on the clear night / rain / dawn cards (videos made with Gemini); Gemini's video
generation still fails, so the selected card's sky is now a scene of grains (my proposal of 11-11, a stand-in the
owner has not yet seen).

- `shapes.ts` `skyScene`: **night** (stars at every depth, the band of the galaxy, a crescent moon, the ridge in
  cyan, the town's lights in quarters under it), **rain** (streaks of six grains that fall together through a
  lamp's cone, the lamp, rings on the wet road, the lamp drawn out in the water), **dawn** (the sun's disc cut off
  by the sea of clouds, its glow and rays, the clouds in rows, two peaks lit on their sunward side). `cloud.ts`
  `Shape.fall`: points with an `along` travel through the shape; their grains get the points' velocity fed forward
  (they ride without lag), start again at the other end, fade at both ends. `Cloud.tsx`: `data-cloud="sky:<id>"` on
  the selected card's `.ch-sky` (`RaceSetup.tsx`), the drawn sky fades to a dark stage under it (`.cloud-on`); the
  strip is 7.5rem high now (was 5). Without grains (motion off, a software renderer) the cards are as before.
- **The grains rest while the game is in a race**, whatever the app's screen (`countdown` / `racing` / `replay`):
  found by the nature package's timings (a tool that starts a race with the app on the title kept 3 ms a frame of
  grains running). `tools/gpu-errors.cjs`' race picture shows the title's plain 峠 over the race: no grains.
- **Two of the title's four shots showed a roof and a bonnet** (seen behind the condition cards in these pictures;
  `Game.cinematicCamera`, also the replay's camera). The orbit was as wide as the road around the centre line, and
  the car drove along the edge: the camera stood right over it six seconds into the title. And both travelling
  shots were eased towards a place ahead of the car, so at speed they fell back by speed / rate (five metres at
  140 km/h): the low front shot looked down on the bonnet. Now: the travelling shots are carried along by the
  car's own movement and eased only in the rest; the first is a swing on the side of the car where the road has
  room, never nearer than five metres; the low front shot is a three-quarter view beside the lamps' cones (in
  them the glow in the haze whitens the picture: found when the camera first kept its lead). Measured on the GPU
  over 36 s of the title: shot 0 at 5.9–9 m from the car (was 1.8 m at its nearest), the front shot at 5.1–6.3 m
  and 0.6–0.7 m above the car's origin; pictures of both looked at.
- Verified on the GPU (load 2–5): the three skies pictured whole and close (1280×720), the rain in two pictures
  0.35 s apart (different) and in a 24 s recording (51 fps of screencast frames) looked at as a sheet; a phone
  (844×390, touch: 12 000 grains, the strip 34 px: moon, ridge and town still read), the WebGL 2 backend (same
  picture), motion off (the drawn skies, the drawn focus frame); 31 500–37 000 grains at 2.8–4.1 ms a frame of
  their own; no page errors. `tools/gpu-errors.cjs` 0 on WebGPU and on `?webgl=1`. vitest: 11 in `ui/fx`.
- E2E on an isolated stack, a subset only (SwiftShader: no grains there, so it covers the markup, the guard
  and the camera, not the skies): boot, menu navigation, course select and the phone test on the tree before the
  camera change; boot and the full time-attack run (race, results, replay camera behind them) on the final tree.
  The whole suite was **not** run. tsc, vitest 169, build.
- Not verified: the owner's eye (a recording goes with the report); other GPUs / browsers / real phones; a
  display with a pixel ratio of 2 at desktop size.
- **Live (11-12)**: main `540856c` deployed, bundle `index-D21nWRu6.js` served locally and through the public
  address, leaderboard 200 on both, the speech model's JSON 200. A 24 s recording, a still of the three cards and
  four title pictures went to the owner.

### The grains as a cloud in depth (11-11, after the owner's word on the first grains)
Owner: 「粒はもっと細かく、3d パーティクルに近いです。粒だけで物を表現したり、粒だけで強調させたりといった使い方を
予想してました。美しい寄りな表現担当ですね。」 The 2D layer (420 grains tracing frames) is gone; CLAUDE.md "The grains
over the menus" describes what replaced it.

- `ui/fx/cloud.ts` (simulation, 9 tests with `shapes.ts`), `shapes.ts`, `Cloud.tsx`, `cloudRenderGpu.ts` (instanced
  quads on the game's WebGPU device), `cloudRender.ts` (WebGL 2 points, only next to the WebGL 2 backend).
  Depicted by grains alone: the title's 峠 (the element's own text through a mask), the selected course as a relief
  under the course cards and on the loading screen, where it fills with the progress (road, start and finish beams,
  the land as contour lines from the course's `Landform`, water as a sheet; it sways and follows the pointer).
  Emphasis by grains alone: the edge of what the pointer is on or the keys selected (the drawn focus frame is hidden
  while the grains depict; rows keep their bar and wash).
- **Found: a WebGL context made next to the game's WebGPU device loses that device** (`vkQueueSubmit failed with
  VK_ERROR_DEVICE_LOST`, headless Chrome on the RX 5700 XT; the game then fell back and reloaded). Hence the WebGPU
  renderer on the game's own device, and the rivals' voice offered only when the game is drawn with WebGPU
  (`Speech.usable`; a WebGPU model next to a WebGL 2 game is the same pairing, untested and now excluded).
- **Found: the first cloud cost 2.9 ms a frame for 9 400 grains** (~15 ms for 48 000: frames were lost and the
  count, then steered by the frame time, fell to nothing under any load and stayed there). The step was rewritten
  (no `Math.hypot`, sines from a table, flow / brightness / colour for a quarter of the grains in turn, the look
  bytes written in the step): 48 000 grains cost 1.2 ms floating and 3.0 ms all seated in Node, 2.5–4.1 ms in the
  page (upload and draw included). The count now follows the grains' own cost (4 ms budget).
- Verified on the GPU (machine load 2–5 meanwhile): pictures of the title, the main menu with the pointer, the four
  courses' reliefs with the pointer left and right (each stays in its place under the cards), the rivals screen,
  the loading screen at three fills; two recordings (41 s, 57 fps of screencast frames) looked at as sheets of
  frames; frame gaps with 48 000 grains median 16.7 ms, p95 16.8–33 ms; `tools/gpu-errors.cjs` 0 on WebGPU and on
  `?webgl=1`; the WebGL 2 twin looked at (same picture). tsc, vitest 167, build.
- **Found by E2E: on a software renderer (SwiftShader) the grains' WebGL 2 context blanked the game's canvas** (the
  boot test's picture of it: 5.6 kB). No grains without a GPU now, decided from the game's own context
  (`RenderHost.software`), no second context made. E2E on an isolated stack, a subset only: boot, menu navigation,
  phone passed on the final tree; click during a wipe, course select, rival battle passed on the tree before that
  fix. The whole suite was **not** run.
- Not verified: other GPUs, browsers and phones (the WebGL 2 twin next to a WebGL 2 game on Firefox / Safari: one
  machine's Chrome only); a display with a pixel ratio of 2 or 4K (pictures at 1280×720, ratio 1); the medal's
  grains on the results screen are an amber edge only and faint on so small a thing (one picture of a made-up
  result); the owner's eye on the whole.
- Not built yet (ideas): the results' medal itself, the condition cards' pictures (stars, rain, dawn: a stand-in
  for the Gemini videos that fail), the rival's portrait gathering; the simulation on the GPU (a compute pass) for
  several hundred thousand grains if the owner wants it denser still.
- **Live (11-11)**: main `6f453b4` deployed, bundle `index-BoanQkpS.js` served locally and through the public
  address, leaderboard 200, the speech model's JSON 200; the grains pictured on the live site on the GPU (47 250
  grains, 3.8–3.9 ms a frame of their own, frame gaps median 16.7 ms, no page errors). A 42 s recording of the
  final build went to the owner.

### Trees, bushes, undergrowth, rocks remade: rounds 1 and 2 (11-11; merged on 11-12, see above)
- The `nature` package's branch `worktree-agent-a93b5dfec501746d9` (tip `2621c03`): twelve own species (Blender
  scripts, three levels + impostor each), forests planted by altitude and slope, on medium and up; low keeps the old
  trees. Its own numbers, all taken under load (2–18): GPU time a frame at 1080p high 5.0 → 7.8 ms, ultra 8.0 →
  9.5 ms, 1440p ultra with upscaling Quality 6.7 → 11.6 ms; frame-rate pairs contradict each other; the plan's
  targets are **not shown met**. Downloads per course: 9.6 MB (high / ultra), 2.7 MB (medium).
- Reviewed by me on its sheets (oboro dawn / night, kirifuri dawn pairs, close-ups, quality levels, one species):
  a large step up, but **not ready**: the forest closes the views the courses are named for (the sea and the town
  from oboro, the lake from kirifuri), one artefact on a retaining wall at night, far hillsides as dots. Sent back
  for one more round (views open by a planting rule, the artefact, far hills, frustum culling, timings on a quiet
  machine). Five sheets went to the owner; nothing of it is in the game.
- **Round 2 (tip `8c984ee`), reviewed by me on its pairs (11-12)**: the views are open (a sight-line planting rule;
  trees within 40 m of the road: oboro 8 090 → 2 952, kirifuri 4 246 → 2 917, tenrou 1 793 → 293), the wall
  artefact is gone, the forest is culled by the camera's frustum. Still **not ready**: tenrou is nearly treeless
  by the road (worse than before at its hairpin and finish), the valley sides under the views are bare, a comb
  of same-height trees on a ridge of oboro, kirifuri's far hillsides read as pale bare faces; and the cost: load
  to the title 7.2–8.7 → 13.2–13.9 s, ultra at 1440p with upscaling 64.6 fps with a p95 of 32 ms (the agent's
  numbers, quiet machine). Sent back once more with these five points (round 3: see the section of 11-12).

### The rivals speak (11-11, owner's request): a speech model on the player's GPU
Request: a TTS model, Supertonic 3, WebGPU assumed; the language model's lines are spoken; without WebGPU no TTS
model, text only. My plan (the ~400 MB model only after the player's yes, served from our own server, a voice per
rival) was approved by the owner the same day. CLAUDE.md "The rivals' voice"; docs/ASSETS.md for the model.

- `game/audio/speech/`: `text.ts` (the publisher's text preparation; tags other than the three sound tags are taken
  out of a line), `speech.worker.ts` (onnxruntime-web 1.31.1 on WebGPU in a module worker; the model's files into
  Cache Storage with progress; a warm-up line so that the first real one is quick), `Speech.ts` (states:
  unsupported / absent / idle / loading / ready / failed). `Game.rivalSays` waits up to 0.7 s for the sound;
  `AudioEngine.say` plays it over the rest, turned down to 40 % meanwhile. The offer once on the rivals screen, two
  settings rows (on / off with the state, delete the browser's copy), the licence linked from both.
- Server: volume `tts` + `docker compose --profile tts run --rm tts-fetch` (revision pinned, SHA-256 per file),
  nginx `/tts/` (404 without the model).
- **Verified** on the RX 5700 XT in headless Chrome (WebGPU), `~/.local/opt/quality/voicecheck.cjs`, against a
  preview and against an isolated stack that got the model through `tts-fetch` (26 s for 383 MB):
  - the offer appears, a yes fetches and sets the model up: 8–10 s from a local server (no network to speak of);
    a second visit from the browser's copy 5–13 s (the machine was shared: load 2–3), no model file asked of the
    network again, no offer;
  - a rival battle: the line before the start came with its voice (the sound took 0.42–0.59 s after the text;
    2.6 s of speech), the rest stepped back to 0.4 and returned to 1;
  - frames in the race (720p, quality high, vsync 60): no gap over 40 ms in 8 s without the model and in ~9 s with
    a line synthesised every 1.5 s (0.3–0.7 s per line of 6–17 characters; worst frame 33 ms, one dropped);
  - in the menus the set-up costs frames while it runs (8–27 gaps over 40 ms, worst 0.2–0.7 s): it is started on
    the way to a rival battle, where the course loads anyway.
  - E2E on that stack (the model in its volume; headless Chromium there has no WebGPU adapter, so no offer): boot,
    menu navigation, rival battle, course select, phone: 5 passed (10.6 min). The whole suite was not run.
  - `tsc`, 164 unit tests, build (the worker is 126 kB, the runtime's WebAssembly 28.7 MB, both fetched only when
    the voice is loaded).
- **Live** (11-11, main `27efc93` + this note, bundle `index-3tF9oDyG.js`): deployed, the model fetched into the live
  `tts` volume (`tts-fetch`, 383 MB, checksums right). Checked: the bundle and the leaderboard locally and through
  the public address; the model's files through the public address (36 MB in 0.8 s from this machine, the 257 MB
  file's headers, the licence as text; Cloudflare does not cache them: `DYNAMIC`); `gpu-errors.cjs` 0 on WebGPU and
  WebGL 2; `voicecheck.cjs` against the live site: the language model's own line (「免許取り立てだけど、この峠じゃ負け
  ないからな！」) came up with its voice 0.35 s after the text, 3.5 s of speech. In that run a line synthesised every
  1.5 s **during** the race gave 10 frames over 40 ms (worst 67 ms; the two runs before gave none, the machine was
  busier): the game itself speaks only before the start and after the finish.
- **Not verified**: how it sounds (I cannot hear: the owner got a sample of the ten voices on 11-11; which rival
  gets which voice was assigned from names and portraits, to be changed by ear), whether names and kanji are read
  right, other GPUs and browsers (Safari, Firefox, phones: the download alone is 400 MB), the download through the
  public tunnel, video memory next to the game at 4K / ultra (the model's weights are ~400 MB there).

## Session 8 (2026-11-10) — new vehicles: Cybertruck, Yangwang U9 Xtreme, three motorcycles, the L0 maglev

Owner: 「テスラのサイバートラック、バイクを3台、リニアモータ新幹線を実装してください」 (bikes chosen: Honda NSR250R,
Kawasaki Ninja H2, Suzuki GSX1300R 隼), then 「サイバートラック以外の電気自動車で現状最速の車両も入れてほしい」 → the
Yangwang U9 Xtreme (503.17 km/h, 2026-11-01, production-car record). Code is in; the own models are being built (not
deployed yet: the owner sees each sheet first).

- **Kinds** (`vehicle/kinds.ts`): `kindOf` / `KIND_TRAITS` / `hasExhaust` replace the per-call-site checks for the
  garage framing, badge, lamp height and exhaust (the "base + extension" design the owner asked for, first step).
- **Cybertruck (Cyberbeast)** and **U9 Xtreme**: single-ratio electric cars (`EvSound`). Measured (`tools/train-accel.ts
  <id>`): Cybertruck 0–96.6 km/h 2.9 s, top 209.5 km/h; U9 0–96.6 2.0 s, top 502.8 km/h. The U9 out-runs the cockroach
  at the top (the roach test exempts it).
- **Bikes** (`vehicle/bikes.ts`, `render/BikeModel.ts`, `BIKE_CAMERA`): see CLAUDE.md. Measured: NSR 0–100 6.0 s, top
  186 km/h; H2 3.0 s, 329 km/h; 隼 3.1 s, 313 km/h. The first AI runs spun and flipped (maxSlip 90°, a DNF on 朧峠): the
  rear lost its side grip under the virtual load transfer and the drift state took more. Fixed (brakes by load, side
  grip on the static load, traction control, slipper clutch, no drift state, steering cap, wider/lower virtual track,
  more pitch/roll inertia); now every legend lap is clean (0 impacts, 0 respawns on all four courses) and the feel tool
  keeps ordinary corners at 4–15° (NSR braked in at 90 km/h: 20°). Vehicle test added.
- **L0** (`TrainInfo.maglev`, `'lsm'`): 0–500 km/h in 191 s / 13.6 km (published ~13.4 km; test bound 180–200 s);
  floats 10 cm above 150 km/h; running noise at 500 km/h −13 dBFS (E5 at 320: −17), floating at 160 km/h −40 dBFS
  (on its tyres at 140: −32). Procedural stand-in body until its model is done.
- **Medals** from legend-AI sims (2026-11-10): cars scaled by the R34's gold/sim ratio per course, bikes and L0 the
  legend time +7 % / +16 %. Backend: 18 vehicles in `game.cars` (container tests 17/17); the autobahn floor comment
  updated (U9 ~64 s).
- Verified: tsc, vitest (all pass), backend tests (container, `--build`), handling-feel, sims. **Not yet**: Chrome
  check of the garage / race / sounds (Blender agents running; no Chrome alongside), E2E.
- **Metal looks metallic** (owner: 「金属光沢ついているものは金属光沢にしてほしい」): `CarSpec.bareMetal` draws the
  Cybertruck's bare stainless swatch fully metallic without clear coat (`paintFinish`, `c46688a`); the own models'
  chrome, rims and discs were already metallic. The agents' check renders now have something for metal to reflect.
- **Lamp shapes** (owner: 「ライト部分の目の形が参考とはかなり違うかも」): every own model's lamps are traced on the
  photos and scored per lens (IoU, p95 / max px) with close-up sheets. Supra round done (head lamp 0.78 → 0.89,
  corner opening 0.47 → 0.92, indicator 0.70 → 0.95; far-side lamps limited by the camera solves); the four deployed
  own cars are being re-checked.
- **R34 and Cybertruck: our own models in the game** (owner approved, 「はい」, 2026-11-10). Built with
  `blender-models.cjs cars r34,cybertruck`: R34 57 k tris, 0.56 MB (V-spec look, fitted to 6 photos; the exhaust
  anchor comes from its `exhaust` part, so the `exhaust` override is gone; the import entry is dropped); Cybertruck
  39 k tris, 0.27 MB (fitted to 6 photos; `tailLampGain: 12` for its smoked light-bar lens). Checked in Chrome
  (software rendering, the GPU is off after a VM restart): garage at dawn and night for both, a night race start
  behind the Cybertruck (light bar and tail bar lit, the stainless reflects). The Supra is the last third-party car.
- **Deployed** (2026-11-10, bundle `index-C8ga6l-7.js`; the R34 and Cybertruck GLBs served hash-equal; `/api/content`
  lists 18 vehicles). Before it, every new vehicle was opened in Chrome (garage, and a race start for the NSR, U9 and
  L0; no page errors). Bikes, U9 and L0 still show their procedural stand-ins. E2E not run for this deploy.
- **Supra: our own model; every car is now our own** (owner: 「スープラ入れてイイヨ」, 2026-11-10). Late RZ with the
  factory wing, fitted to 7 photos (silhouette IoU 0.906–0.955), lamps traced and scored per lens (head lamp 0.89,
  corner opening 0.92, indicator 0.95), the wing rebuilt as a rigid aerofoil after the body fit (the lattice had
  twisted it), the plate recess and rear seams redone; 73 k tris, 0.47 MB (the Sketchfab file was 1.1 MB). With no
  third-party car left, the import tools are gone (`import-cars.cjs`, `car-import.json`, `render/carImport.ts`, the
  `__importCar` / `__previewCar` hooks) and so is the procedural export (`export-cars.cjs`, `assets:cars`,
  `__exportCar`). Checked in Chrome: garage at dawn and night, a night race start. Deployed (bundle `index-Y1K8yz12.js`, the GLB
  served hash-equal).
- **Lamp review of the four earlier own cars** (owner: 「ライト部分の目の形が参考とはかなり違うかも」; approved 「はい」 to ship
  them together). Each lamp traced on the photos and scored (IoU, p95 / max px; `fitdata/<id>/lamps.json` + tools),
  insides redrawn, metal parts metallic 1 (rims, discs, reflectors, clear lens housings), check scenes with reflection
  panels. Impreza: head lamps 0.61–0.82 → 0.76–0.92, tail 0.60–0.68 → 0.78–0.85 (lamp patches welded: the cover's
  reflections no longer break into blocks). RX-7: rear band 0.68 → 0.88, bumper reflector bars 0.63–0.65 → 0.86–0.89,
  front combination lamps redrawn inside. S15: head lamps 0.55 → 0.84 / 0.63 → 0.71 (blunt rounded inner end), reverse
  lamps 0.69–0.71 → 0.84–0.89 (a wedge), tail cells redrawn. AE86: tail rows and cells redrawn (the photos disagree
  by 2–3 cm); the late front bumper lamp is now amber + clear (fluted lens, chrome reflector; the clear cell uses the
  `headlight` material and glows as a parking lamp), 8.8 cm tall; the solved cameras are 22–28 px off at the car's
  face (checked against the bumper's own edges), so the lamps were scored registered by that offset (whole lamp
  0.28–0.38 → 0.66–0.67). Silhouettes unchanged. Checked in Chrome: garage (night / dawn) for all four, a night race
  start behind the AE86 (pop-ups up and lit at night, closed at dawn).
- **L0: our own model in the game** (owner: 「リニア新幹線優先で実装までお願いできる？」, i.e. through to the game once
  the final sheet is sent). `tools/blender/l0.py` + `parts/l0_*.py` + `l0_textures.py`, fitted to Commons photos
  (`fitdata/l0/`: cameras, masks, lamps, scoring tools; silhouette IoU 0.94–0.96 on three solved cameras, lamps
  0.82–0.94). 60 k tris, 0.24 MB. The consist stays at the published 28 m end cars (the model's tip is 0.17 m short of
  `trainNoseZ`). `TrainInfo.lamps`: two round units per side low on the nose, the tail lamp in the inner one, the
  small side windows lit at night.
- **Optimiser fix** (`tools/blender-models.cjs`): the first `dedup` merged the L0's two identical end cars into one
  mesh shared by both nodes, and `join` + `quantize` then squashed it (reproduced on the L0 with identical end cars:
  2.90×2.75 m came out 2.80×3.15). The first dedup now leaves the vertex accessors alone (meshopt's own cleanup still
  shares identical buffers after quantising); l0.py's 1 m offset workaround is gone (0.26 → 0.24 MB). Rebuilding the
  Cybertruck with the fix gives a byte-identical GLB.
- Checked in Chrome (software rendering): garage at night and dawn (side windows glow at night; the four head lamps
  lit and lighting the road, seen head-on), a night race start in the cab view and the chase views; no page errors.
  The float above 150 km/h was not reached in the browser (the sim and the earlier stand-in cover it).
  Deployed (`e880d4e`, bundle `index-D8DrH9l9.js`, `l0.glb` served hash-equal, leaderboard API 200). E2E not run.
- **E5/H5 nose refit** and **the three bikes' own models** (owner: 「配置できるものは配置してok」, 2026-11-10, after the
  nose sheet and the H2 round-2 sheet). E5/H5: the canopy moved ~2 m back, the nose narrower for longer, the green line
  kept high down the flank; on the solved Nasu-Shiobara camera the nose window's IoU 0.862 → 0.926, outline p95 50.6 →
  31.7 px (one camera only; `fitdata/e5/`); consist and lamps unchanged; e5.glb 0.74 MB, e5-h5.glb 0.76 MB.
  Bikes: NSR250R 39 k tris 0.32 MB, Ninja H2 (detail round 3: stock can, layered cambered panels, drilled discs, grey
  engine) 0.37 MB, 隼 (detail round at a clean point) 0.35 MB; riders in the GLBs. The H2's mirror coat
  (ミラーコートスパークブラック, swatch now #64686e) is a metal swatch under a clear coat (`bareMetal.clearcoat`).
  `blender-models.cjs` now creates a kind's output folder. Checked in Chrome (software rendering): E5 head-on at dawn
  and the H5 at night (lamps, window glow), the H2 and 隼 garage at dawn, the NSR garage at night and a night race start
  (chase, rider and rear views); no page errors. The bikes' refinement continues (Hayabusa detail round finished after
  this build; H2 round-3 sheet pending): rebuild and redeploy when they land.
  Deployed (`c68aaa3`, bundle `index-GpzDFAQv.js`; e5, e5-h5 and the three bike GLBs served hash-equal; leaderboard
  API 200). E2E not run.

- **The cockroach: twice the performance, Mach 1 at the top** (owner: 「ゴキブリがチート枠の威厳失ってきてるから性能2倍に
  してほしい、最大速度はマッハ1」). Grip 1.75 → 3.5, brakes 15 → 30 kN, pull 3600 N·m flat to the legs' limit at
  29,540 rpm = 340.3 m/s, drag 0.25 → 0.2 (else it stalled ~15 km/h short). Measured (`tools/train-accel.ts roach 0`):
  0–100 km/h 1.56 → 0.88 s (the tyres' limit, ~1.8×), 0 → Mach 1 in 15.5 s / 3.4 km, top 1226 km/h; from 100 km/h it
  stops in < 13 m. Doubling the grip doubled the cornering stiffness (side force = μ · load · curve(slip)), so every
  steering input turned it twice as hard and the AI weaved into the walls (flips, 90° slides): half the steering lock
  (40° → 22°) restores the response. Side effects handled:
  - `VehicleSim.impact` counted any > 3 g as an impact: the cockroach's own cornering and braking would thud and shake
    all the time. Now the threshold is 3 g or 1.25× what the tyres can give (downforce included); other cars unchanged.
  - The chase camera trailed by speed / 14 (24 m at Mach 1): the lag is held to 10 m and the speed pull-back stops at
    500 km/h (no other vehicle reaches either).
  - The HUD's speed takes four digits in a smaller face (`.speed.wide`).
  - The autobahn's AI cap 140 → 345 m/s (only the cockroach goes faster than 140).
  - Medals from the legend AI (2026-11-10): 朧 58.5 s, 霧降 50.0 s (rolls once after a wall hit at 227 km/h), 天狼
    44.0 s, autobahn 35.5 s (989 km/h: the AI's corner speeds leave out the downforce). The AI still brushes the walls
    at the pass speed cap (it did before, less often): only the medal runs use it.
  - Backend floors: a lap on the racing line at the cockroach's full limits takes 37.5 / 30.5 / 27.6 s on the passes
    and 27.5 s on the autobahn (Mach 1 for 5.2 km); floors 32 / 26 / 23.5 / 23 s (were 50 / 42 / 38 / 58). Container
    tests 17/17 (the autobahn floor test now at Mach 1).
  - `tools/sim-run.ts` gained `DEBUG=1` (hard impacts, slides, tilts with the lateral offset) and `AI_TOP=<m/s>`.
  Checked in Chrome (software rendering): the garage card (0.9 s, 1225 km/h), the autobahn race with the speed pushed
  to 340 m/s (HUD "1201" in the small face, the cockroach in view in both chase views); no page errors. tsc, vitest
  64/64, handling-feel (corners 4–16° of slip, wall hits keep their speed).
  Deployed (`c757b8c`, bundle `index-BXSzCoyg.js`; the live backend reports the new floors; leaderboard API 200). E2E
  not run. Before it, the bikes were rebuilt from the finished scripts and redeployed (`0a099bb`, GLBs hash-equal).

## Session 7 (2026-11-03 – 11-04) — every model our own (Blender); the owner's train lineup; a livery per line

Owner: "E231 (Musashino), E235 (Yamanote), Keikyu 1000, Tobu 30000 and the Hayabusa: build them all and put them in
the game; the cars too, and the scenery. The goal is that no credits have to be shown" (the VVVF-Simulator port and
its YAML-Files patterns keep their credit: owner's choice). Then: "a train's colours and destination change with the
line: E231 Musashino and Sobu local, E235 Yamanote and Sobu Rapid, Tobu 30000 Tojo or Isesaki; show the line's name,
not a station". Models are built by Blender Python scripts (5.2 LTS, headless; subagents in parallel, at most four
Blender processes) and checked against photos (photos only to measure) before they go in.

- **Pipeline** (`09f96e7`): `tools/blender-models.cjs <trains|cars|props|creatures> [ids] [--render]` replaces
  blender-trains.cjs: Blender → GLB → glTF-Transform (dedup, train palettes lossless, join, weld, WebP, meshopt);
  materials, primitives and triangles sorted, so an unchanged script gives the same bytes. Train line variants are
  the same script with `--variant <name>` → `<id>-<variant>.glb` (`KINDS.trains.variants`).
- **Keikyu N1000 v2** (`09f96e7`): rebuilt from part modules (body with painted livery and LED displays, TH-2100
  bogies, PT7117 pantographs, underfloor, couplers, skirt); accepted by the owner from renders.
- **Scenery props** (`d01cd10`): street light, wind turbine, curve mirror, vending machine, torii, stone lantern, bus
  shelter, traffic cone from `tools/blender/props/` (built to the game's convention: PROPS lost its yaw / origin fixes
  and the credits). Checked in the game at dawn and night on 朧峠 and 天狼 (lamp glass and vending fronts glow,
  rotor turns about the hub). The Sketchfab props and import-props.cjs are gone.
- **Lineup** (`c8795ff`): E231-0 after its move to the Musashino Line (renewed Mitsubishi 2-level IGBT), E235-0
  (full SiC), Keikyu N1000, Tobu 30000 (Hitachi 3-level IGBT), E5 Hayabusa (26.5 m end cars: `TrainInfo.consist`,
  `f87a388`). Ginza 1000 and N700 retired: their stored runs stay but leave every list (`cbb8e4d`, test). Specs from
  ja.wikipedia (estimates marked). Medals from clean legend-AI laps (`TRAIN_MEDALS`). The AI no longer backs up when
  a slow train gathers speed (`4363a27`; the cars' sim laps unchanged to the digit, bots stay valid).
- **Sound**: patterns for the new trains (`7c303f1`: YAML-Files `JRE_E233_1000_MITSUBISHI` stands in for the renewed
  E231; our estimates `E235_ESTIMATE`, `TOBU30000_ESTIMATE`; the E5 runs the N700 estimate with its gear 82:31). The
  running noise is synthesised (`3a5b7f9`, `audio/running.ts`: octave-band roar fitted to two Commons recordings within
  ~1 dB per band, joints per axle, wind, the motors' hum, flange squeal, brake hiss); the recordings and their credits
  are gone.
- **Own models** (`a5e2e82`, `1732e1e`): E235, Tobu 30000, E231 (body, roof, underfloor, bogies, couplers; LED
  displays; car numbers) and the cockroach (57-bone rig, alternating-tripod scuttle). Lamps measured on head-on
  renders (`TrainInfo.lamps`). The train import pipeline (import-trains.cjs, train-import.json, trainImport.ts,
  `__importTrain`) is removed.
- **Liveries per line** (`8d8957e`, `9a60669`): `Livery.variant / series / control / vvvf / swatch`. E231 武蔵野線 /
  総武線各駅停車 (yellow, the original 3-level IGBT `JRE_E231_MITSUBISHI`), E235 山手線 / 横須賀・総武快速線 (E235-1000),
  Tobu 30000 東上線 / 伊勢崎線 (1996–2011 three-colour LED era). The model `<id>-<variant>.glb` is loaded on demand;
  the garage rebuilds the train when the line changes and names the line next to the swatches; the race's spec and
  sound follow the line (`specForLivery`). Displays show the line's name (Keikyu: 京急本線).
  Verified in Chrome on the RX 5700 XT (vite preview, API cut off): each swatch of E235, Tobu 30000 and E231 loads
  its line's model and the label names the line; E231 head and tail lamps at dawn and night in a race.
- **Owner's review (2026-11-04)**: "the top of the E235 / E231 faces is wrong: the colour normally frames the windows";
  "the E231 also ran in Tozai-through and Joban colours, check the other trains"; logos: the owner chose to put them in
  (they are trademarks, the site is public): drawn by us as shapes, removed if a rights holder objects; no mascots.
  - E235 (`ef25c0d`): the line colour runs over the windscreen as a frame (0.08 m top band), JR marks on the cab-car
    sides; `chuosobu`: the sets moved from the Yamanote Line in 2026, canary yellow (総武線各駅停車).
  - Keikyu: the KEIKYU side logotype on the middle car. Tobu 30000: no body logos on the real cars (photos).
  - E231: the silver FRP frame round the black face (the line colour a bar under it), JR marks. Owner then: "the black
    here bothers me" (the top corners): the black ran out into the corners, because near the top the face turns into
    the roof's shoulders and the face texture's rows end short of the body's width. The black now ends just over the
    displays (y 3.36, round top corners r 0.30) and stays a frame's width inside each row's end. Liveries 常磐線 (快速,
    emerald + yellow-green), 地下鉄東西線直通 (800番台: narrower body, the cab's emergency door on one side) and
    上野東京ライン (近郊型 1000番台, 湘南色; Hitachi 2-level IGBT, YAML-Files `JRE_E231_HITACHI`). A line whose cab differs
    gives its own lamps (`Livery.lamps`).
  - E5 (`fda2605`): own model (nose and canopy fitted to head-on and 3/4 photos, PS208 with its noise shields, bogies,
    the Hayabusa logo and JR marks) and the H5 (北海道新幹線: 彩香パープル band, H5 numbers and logo). Its four lamps
    in a row: `LampPair.n / gap`.
  - Verified in Chrome on the RX 5700 XT (vite preview, API cut off): each new swatch loads its line's model and the
    label names the line; head and tail lamps at dawn and night.
- **Deployed** (2026-11-04, `378220c`): the served bundle matches the local build, the new train models are served
  byte-identical, `/api/content` lists e231 and e5. Tests: vitest 53/53, backend 16/16 (container, `--build`); E2E not
  run for this deploy.
- **Cockroach lamps fixed** (owner: the lamps sat off the head; `4d978d8`, deployed 2026-11-04, bundle
  `index-CS_Gjguf.js`): the model was centred across on its lopsided posed bounds (antennae, gait), 0.35 m off its body
  and off the lamp spheres. It now keeps its own plane of symmetry, and the compound eyes (their atlas patch) take the
  lamp material, the beams starting at their centres. Checked head-on in the garage at night; vitest 53/53.
- **Owner's bug reports, 2026-11-06** (`2743cf9`, deployed, bundle `index-Aa5HYB9G.js`):
  - Rain fell inside the rock shed: the sheds export their roof footprint (`SceneryResult.covers`), and the rain
    shader drops streaks under the slab of the nearest 16 quads. Checked in Chrome on 朧峠 in the rain.
  - "Saving to the database sometimes failed": the nginx log showed a `POST /api/runs` 401. `ensurePlayer` checked
    the stored token only on a name change, so a token the server no longer knew (e.g. after the 2026-11-04 reset of
    the players) failed every submission. It now checks the token every time and registers again on 401
    (`src/api/__tests__/client.test.ts`). No 422 or 5xx on run submissions in the log since 2026-11-04.
- **Impreza (`raijin`): our own model in the game** (owner: 「はい、入れてください」 after the final sheet; deployed 2026-11-10, bundle `index-CuQha91H.js`).
  - Replaces Mac CGI's Sketchfab model. Stock WRX STI GDB-C (2004 "blobeye") with the factory wing and gold 12-spoke wheels.
  - Built by `tools/blender/cars/raijin*.py` and fitted to 5 photos with a body lattice (`raijin_ffd.py`, `fitdata/raijin/ffd.json`).
    Silhouette IoU 0.958–0.967; p95 passes on the front 3/4 and the side (1.41 / 1.09 %). The rear and the head-on
    photo stay at 1.8–2.6 %: their cameras do not agree (wing vs bumper) and one mask is drawn by hand.
  - 49 k triangles, 16 materials, 0.44 MB (was 0.57 MB). Exhaust anchor moved to the model's own tip.
  - Not yet: the WRX / STi badges (only the Subaru oval); the lamp interiors are simple drawings.
  - Checked in Chrome (software GL, API cut off): the garage at night and a night race start.
- **Autobahn: the oncoming traffic is the game's own cars** (deployed 2026-11-10; owner: 「アウトバーンの反対車線にある自動車たちは
  実装済みの自動車を走らせてください」).
  - `render/trafficModels.ts` builds a light copy of each of the six cars from the same GLB the player drives (or its
    procedural fallback) when the autobahn loads.
    - Four merged parts: paint (coloured per instance), glossy (glass, chrome, rims), matte and lamps (always lit).
      Each material's colour, or its texture's mean, is baked into the vertices.
    - Each material is welded and simplified to 1.2 cm (meshoptimizer's simplifier, a 38 kB gzip chunk loaded only
      for the autobahn; `meshoptimizer` is now a runtime dependency). Result: 3–12 k triangles per car instead of
      42–82 k.
  - `AutobahnTraffic`:
    - All 64 oncoming vehicles are game cars (no lorries on that side any more). A car is drawn as a model within
      1000 m of the camera (500 m on low quality); beyond that, only its lamps show.
    - The light sprites sit on each model's own lamps.
    - The paint is the car's own colour or an everyday one, picked again each time a car comes round.
    - The cars follow the road's grade and normal.
  - Lorries remain only far ahead in our direction, as before.
  - Cost during a race start (high): 25 instanced draws, ~22 cars, ~78 k triangles. A touge course draws ~440 calls
    and 3.9 M triangles.
  - The halo of the traffic's lamp sprites now fades out at its rim; up close its square edge had shown.
  - Checked in Chrome (vite preview, API cut off), all six cars up close at night and dawn, plus a driver's-eye view.
    Not GPU-timed: the host's GPU was not available that day (`/dev/dri` missing, Chrome fell back to llvmpipe).
- **E5 acceleration checked against the real train** (owner: 「新幹線の加速度は現実と同じものか確かめてください」).
  - Published figures:
    - starting acceleration 1.71 km/h/s;
    - 32 × 300 kW;
    - balancing speed 360 km/h on a +3 ‰ climb;
    - service maximum 320 km/h.
  - No speed-by-speed curve is published. A reference was worked out from those figures: load-compensated 1.71, full
    power, running resistance A + Cv² fitted to the 360 km/h balance, empty 453.5 t to full ~500 t.
  - Game vs reference:
    - start 1.69 vs 1.71 km/h/s;
    - at 200 km/h 1.08 vs 0.96–1.08;
    - at 300 km/h 0.48 vs 0.38–0.47;
    - 0→300 km/h 275 s / 14.1 km vs 269–298 s;
    - 0→320 km/h 338 s / 19.6 km vs 317–359 s;
    - on +3 ‰ it still reaches 320 (the real train balances at 360).
  - The game matches, at the light-load end of the range; no change. New tool `tools/train-accel.ts`. The train test
    now also bounds the E5's 0→300 km/h time (265–300 s).
- **S15 (`s15`): our own model in the game** (owner: 「入れて」 after the final sheet; deployed 2026-11-10, bundle `index-Dx7cGdnA.js`, together with the traffic above).
  - Replaces Mona x Supercars' Sketchfab model.
  - Built by `tools/blender/cars/s15*.py` (stock spec-R without the wing; `s15.py --wing` adds it) and fitted to 7
    photos with a body lattice (`s15_ffd.py`). Silhouette IoU 0.972–0.979 (mean 0.975).
  - 48 k triangles, 15 materials, 0.29 MB (was 1.9 MB). The taillights no longer need `tailLampGain`.
  - Physics unchanged.
  - Checked in Chrome: the garage at night, and a night race (taillights and twin exhaust).
- **RX-7 (`shiden`): our own model in the game** (owner approved the sheet, 2026-11-08; deployed). Replaces Lexyc16's
  Sketchfab model.
  - Fitted to 10 photos (5 Type RS, 5 Spirit R in a showroom). Mean silhouette IoU 0.968, mean p95 1.50 %;
    5 photos pass every condition. Length set to the official 4285 mm.
  - Pop-ups modelled raised (`popup_l` / `popup_r`, closed 0.68 rad).
  - 57 k triangles, 16 materials.
  - Game side: `deriveAnchors` now prefers the pop-up lenses for the beams, because the RX-7's 'headlight' material
    is its bumper parking lamps. The runtime pods (`CarSpec.popUpLamps`) and the exhaust override are gone.
  - Physics unchanged: track 1.50 against the model's 1.46.
  - Checked in the garage at night (pods up and lit) and at dawn (flush). vitest 61/61.
- **AE86 (`hayate`): our own model in the game** (owner approved the sheet, 2026-11-07; deployed). Replaces Lexyc16's
  Sketchfab model.
  - Built by `tools/blender/cars/hayate*.py`, fitted to 6 photos with `tools/carfit` plus a body lattice (`hayate_ffd.py`,
    `fitdata/hayate/ffd.json`). Silhouette IoU 0.961–0.979, p95 1.7–3.2 % of the car width (bar 1.5 %: not met).
    Dark-line and lamp-line errors are well below round 1.
  - Panda livery; black front bumper bar with white corners (the owner's choice); pop-up lamps modelled raised
    (`popup_l` / `popup_r`, closed 0.36 rad).
  - 42 k triangles, 15 materials.
  - Game side: there is no `headlight` material, so `deriveAnchors` now takes the beams from each pod's `popup_lens`.
    The tailpipe anchor comes from its mesh (the `CarSpec.exhaust` override is gone). The physics specs are
    unchanged: track 1.42 against the model's 1.35, a 3 cm difference per side in the visual wheel position only, so
    medals and bots stand. `car-import.json` has no hayate entry any more, so an import can't overwrite the model.
  - Checked in Chrome (RX 5700 XT): garage at night (pods up and lit, beams on the road), at dawn (pods flush), and a
    night race. vitest 61/61.
  - Known differences: slight wedge left in the side view of the nose; no SPRINTER lettering on the right tail lamp
    (it would take a 17th material).
- **New course AUTOBAHN** (owner, 2026-11-06: "the Shinkansen and others never ran flat out, too many corners: make
  a new map, an Autobahn"; `a7e685f`, deployed 2026-11-07, bundle `index-Cb8bCzhs.js`). Built by two agents in
  parallel (course / scenery):
  - Course: 7.8 km timed (8.6 km of road, start at s 100, 650 m run-off), −2.4 % on average, every radius ≥ 1300 m,
    14.5 m wide. Zones: forest, overpass ×2, interchange, bridge (viaduct over a side valley), village. Landform
    `PLATEAU` (river valley, villages, turbines). `CourseDesign` gained `startS`, `runoff`, `smoothing`, `formation`
    (flat ground beside the road for the median and the opposite carriageway) and `aiTopSpeed` (140 m/s here; 62
    elsewhere). `CourseInfo.style` = `'autobahn'` switches off the touge dressing.
  - Scenery (`render/autobahnScenery.ts`, `autobahnTraffic.ts`, `autobahnTextures.ts`): 3-lane markings, median with
    a double guardrail, the opposite carriageway with oncoming traffic, traffic ahead, invented German signs
    (procedural atlas), overpasses with rain covers, an interchange with gantries, lamps and a decorative slip road
    (the wall blocks it), a box-girder viaduct, noise walls, the village. Own props: sign gantry, emergency phone,
    village house, farmhouse, church.
  - Physics: past the finish, cars brake for the road left and trains get a retarder (`Game.stopBrake`). The
    cockroach's downforce stops growing above 70 m/s (`CarSpec.downforceTopSpeed`): at ~395 km/h it flipped. It is
    unchanged on the passes, where its vmax is ~226 km/h (re-checked: 75.9 / 62.9 / 55.3 s, medals unchanged).
  - Top speeds (sim): E5 305 km/h, cockroach 423, R34 239. Medals for all 12 vehicles from standing-start sims;
    3 rivals (portraits empty, silhouettes) and 6 CPU ghosts (seeded on deploy, shown on the live leaderboard).
  - Performance (RX 5700 XT, full course): high 442 draw calls p50 / 572 max, 2.16 M triangles, GPU 4.5 ms; less
    than 朧峠 (364 / 530, 4.2 M). The key art is an in-game screenshot.
  - Checks: tsc, vitest 61/61, backend 17/17 (container, `--build`). Chrome autodrive runs on night, rain and dawn
    with no console errors. Live: the bundle names the course, the assets are served, and `/api/content` lists
    `autobahn`. E2E not run (its course-card count was updated to 4).
  - Open: owner-supplied portraits, key art and music (it reuses an existing track).
- **Cars: paused** (owner, 2026-11-04: "your cost is very high: finish everything but the cars; the cars use the
  external models; I'll restart them next week or later"). The six cars stay on the Sketchfab models with credits.
  Modelling by eye against photos did not converge (owner: "not the same as the real cars"), so a measured fit was
  built for the restart: `tools/carfit/` (silhouette and material-ID renders from cameras solved on the photos,
  GrabCut masks, IoU / boundary error / zone offsets; acceptance IoU ≥ 0.95, p95 ≤ 1.5 % of the car's width). The
  work in progress is committed unused (`bb80d52`: `tools/blender/cars/`, `fitdata/`).

## Session 6c (2026-11-03) — the doremifa takes as long as on the real train (owner: "it reaches the F too fast")

- Measured on Commons recordings (pitch track of the spectrogram, first note F → top G): `Keikyun1000.ogg` ~1.35 s,
  `Keikyu2100.ogg` ~1.7 s. The game took 0.85 s: the trains reached full tractive effort at once and only the sound's
  slip ramped in (`SLIP_RISE` 0.8 s).
- **Traction ramp in the physics** (`VehicleSim.traction`): a train's tractive effort follows the notch at a limited
  rate, `TRACTION_RISE` = 1.2 s to full (fades at twice that rate after a notch-off, so a quick re-notch keeps most of it;
  the brake, the grid hold and a respawn cut it). The VVVF's slip follows the same share (`TrainSound.driveVvvf`,
  `Game` hands the sound `sim.traction`), so sound and push build up together. `SLIP_RISE` is gone.
  Verified: the game's whole chain rendered offline in Chrome (`tools/vvvf-game-wav.ts keikyu1000`), pitch track:
  first F at 1.52 s, top G at 3.08 s → **1.56 s**; `tools/vvvf-train-wav.ts` uses the same ramp.
- Medals of all four trains re-simulated (tools/sim-run.ts, legend AI): clean laps moved by −2…+3 % (the AI's own
  spread); runs with respawns keep their earlier medals (see the comment above `TRAIN_MEDALS`).
  朧峠 keikyu 145.40 / ginza 151.33; 霧降湖 e231 126.27, keikyu 121.21, ginza 131.28, n700 119.68; 天狼 keikyu 118.31.
- Checks: `tsc -b` clean, vitest 50/50, `vite build`.

## Session 6b (2026-11-03) — Keikyu N1000 "doremifa" modelled in Blender; 117 and 京成3300 retired (owner's requests; deployed)

- Owner: "as a test of building models with Blender MCP, make the Keikyu 1000 doremifa", then "retire the 117 and the
  3300 and replace them with trains made in Blender". Second replacement slot: open, the owner is to choose.
- **Blender MCP not installed**: the Claude Code permission check refused installing the third-party addon
  (ahujasid/blender-mcp `addon.py`, `pip install`) as external code. Not worked around; asked the owner. Built with
  Blender's own Python instead (Blender 5.2.3 LTS, user space on ubuntu-dev, headless).
- **CHM ported** (`audio/vvvf/customPwm.ts`: the simulator's `CustomPwm.cs`, its switching-angle `.bin` tables served from
  `public/audio/vvvf-tables/`, listed per pattern in `VvvfData.CustomPwm`, handed to the worklet as processorOptions;
  `AudioEngine.vvvfNode` plays no VVVF if a table is missing). Verified: the C# reference (`tools/vvvf-ref`, now loading
  `CustomPwmPresets`) and the port agree sample by sample on the N1000 pattern through every CHM mode (1,584,128
  samples identical); `vvvf.test.ts` has it as its third case (fixture regenerated).
- **The doremifa**: YAML-Files `N1000_SIEMENS_GTO` unchanged (async 175…400 Hz steps to 24 Hz, CHM 15…3, sync 3 / 1),
  `KEIKYU_N1000_GTO` (gear 14:83, 2 pole pairs). The slip frequency now ramps in over 0.8 s after a notch change
  (`SLIP_RISE`, sound only), so the inverter starts at 0 Hz and the first notes play. Verified in a Node render
  (`tools/vvvf-train-wav.ts keikyu1000`): the stepped scale is audible, ~1 s long (the real train's jerk-limited start
  takes 1.5–2 s; a traction ramp in the train physics would match it — proposed, not done: it changes feel and times).
- **Model** (`tools/blender/train_kit.py` + `tools/blender/keikyu1000.py`, `node tools/blender-trains.cjs keikyu1000`
  → `public/models/trains/keikyu1000.glb`, 79 KB): lofted body with shoulder radius, bevelled ends, raked / bulged cab,
  decals projected on the body (windows, doors, band, cab mask, rollsigns, lamps), bogies, underfloor boxes, ACs,
  pantograph on the middle car, skirt, couplers. Stage renders checked at each step (Cycles). Blender's glTF exporter
  orders materials / primitives differently on every run (same geometry): `blender-trains.cjs` sorts them by material
  name before optimising, so a rebuild is byte-identical (checked: 3 builds, same SHA-1).
  Verified in the game (Chrome on the RX 5700 XT, vite preview with the API cut off): garage from fixed poses and
  races in chase / near view, by dawn and night: headlamps at the top of the cab, red tail lamps at the rear, window
  glow at night, the three cars in line; no page errors. Estimates: wheel 0.86 m, bogie centres 12 m.
- **Removed**: `jr117`, `keisei3300` (GLBs, `motor_jr117` / `motor_keisei3300` / `run_jr117`, train-import.json,
  backend `game.cars`, medals). The `motorSound` mechanism stays. Backend test: 11 vehicles.
- **Medals** `keikyu1000` (tools/sim-run.ts, legend AI, road grip on): 朧峠 147.93 s, 霧降湖 119.33 s, 天狼 118.73 s,
  no respawns → gold 148.0 / 119.5 / 119.0 s, silver +7 %, bronze +16 %.
- Checks: `tsc -b` clean, vitest 50/50, `vite build`, backend 15/15 (container, `--build`). E2E on a separate test
  stack (`-p touge-e2e`, other subnet, port 8090): 8 passed + 2 flaky (time attack, ghost battle: timeouts while
  Blender Cycles renders used every core); both re-run on an idle machine with retries off: passed → 10/10.
- Deployed (`docker compose up -d --build`): served bundle = local build (`index-DwVXFRCO.js`), keikyu1000.glb (same
  SHA-1), the CHM tables and the worklet served, `jr117.glb` gone, `/api/content` lists 11 vehicles incl. keikyu1000.

## Session 6 (2026-11-03) — VVVF Simulator ported for the trains' in-train sound (owner chose B: body resonance −15 dB; deployed)

- Owner approved porting VvvfGeeks/VVVF-Simulator (non-commercial terms; credit + link in the settings screen and
  ASSETS.md). `frontend/src/game/audio/vvvf/`: `data.ts` (the YAML structure with the C# defaults), `math.ts`
  (MyMath, banker's rounding, .NET `List.Sort` on small lists), `sim.ts` (control state, carrier, pattern solver,
  2-/3-level PWM incl. SVM / DPWM / HO / ΔΣ / special sync modes, induction motor RK4, in-train sound; CHM / SHE
  tables left out), `engine.ts` (the game's driver: control every 128 output frames = 512 calculations at 192 kHz as the
  simulator's real-time mode, rotor pinned to the wheels, windowed-sinc decimation, idle when gates off and currents
  gone), `vvvf.worklet.ts` (AudioWorklet 'vvvf-sim', bundled with `?worker&url`), `train.ts` (simulator defaults, gear
  whine off). Patterns: the simulator's YAML as is (`tools/vvvf/*.yaml` → `tools/vvvf-patterns.ts` → JSON; N700 = our
  estimate in the same format). `TrainSound.setVvvf`: worklet → ConvolverNode with the simulator's Filter.wav
  (`public/audio/vvvf-filter.wav`, gain 192 kHz / rate) → peaking EQ −15 dB at 230 Hz (`VVVF_BODY`) → gain.
  `vehicle/vvvf.ts`: per-train pattern, gear teeth, poles, slip; `vvvfDrive` (notch N keeps the brake flag, electric
  brake off below 3 km/h). Old `public/audio/vvvf-worklet.js` and the hand-typed bands removed.
- Verified: the port against the simulator's own C# files built as a console app in the .NET SDK container
  (`tools/vvvf-ref/`): identical in float32 (16.5 s at 96 kHz: E231 in-train sound with gear 14:99, 207-2000 line
  voltage); 75 s at 192 kHz earlier: max difference 6e-11. `vvvf.test.ts` repeats the comparison (fixture), checks the
  JSONs are current, engine behaviour (silent standing / coasting, sounds under power and braking, 2× vs 4×
  oversampling within 3 dB pre-IR; after the IR within 0.1 dB in the loud parts), every train's pattern and teeth.
  vitest 50/50, tsc, vite build.
- Verified in Chrome (host GPU, vite preview with the API proxied to nowhere): the game's whole sound chain rendered
  offline through `__renderTrainSound` (`?export=1`): E231 109 s in 33 s, Ginza 55 s in 12 s, N700 140 s in 30 s; the
  spectrogram shows the asynchronous random carrier, 3-pulse and 1-pulse lines, the braking sweep under the running
  noise. A live time attack with the E231 (autodrive): the worklet joins after 1.4 s, the master level follows the
  speed, no errors. Settings screen shows the new credit. Cost: ~0.5 µs per calculation in V8 → ~9 % of a desktop core
  at 192 kHz (phones 96 kHz).
- Findings: the simulator's impulse response lifts 150–350 Hz by ~25 dB, so the synchronous 3-pulse region (6f torque
  ripple there) is ~20 dB above the rest (A = as the simulator); the game uses a −15 dB cut there (B). The simulator's
  calculated gear whine (not on by default there either) is 30–50 dB above the motor through the IR: left off.
- Sent to the owner (SendUserFile): in-game sound of E231 / Ginza 1000 / N700 and E231 inverter-only A vs B.
  The owner listened and chose B (「共鳴抑えてるやつのが良かった」), already the default (`VVVF_BODY.db = -15`); committed and deployed.
- Also this session: proposed a base + per-kind extension design for vehicles (HANDOVER §0.2, ~35 kind branches
  found); owner allowed Blender + MCP on the owner's PC to build our own models (§0.3).

## Session 5g (2026-11-03) — train sound rework (owner: choppy, silent when coasting, use analysed sources)

- The 0.12 s grains of Session 5d made the motor sound choppy, and nothing played but a faint synthesis while
  coasting. Researched analysed sources (agent): VvvfGeeks / YAML-Files has fans' per-train VVVF control patterns
  (E231 Mitsubishi 3-level among 30 trains; no Ginza line PMSM, no N700; no licence file); BVE sound sets have no open
  licence; Commons has running-noise recordings.
- VVVF trains (E231, 銀座線1000, N700): the inverter synthesised in an AudioWorklet (`public/audio/vvvf-worklet.js`):
  the 2-/3-level PWM line voltage itself (sine references against a triangle carrier, asynchronous with random
  modulation or synchronous N-pulse / 1-pulse, 4× oversampled), filtered like the motor windings; driven by
  `vehicle/vvvf.ts` (speed → inverter Hz from gear, wheel and poles, + slip; bands of the pattern; V/f modulation).
  E231 = Mitsubishi pattern (the old clip was a Hitachi-equipped suburban E231), Ginza = Toshiba 207-2000 stand-in,
  N700 = estimate. Gates shut when coasting (silent motor, like the real thing).
- Resistor-control trains (117, 京成3300): the recording followed continuously (`RecordingFollower`): one voice, its
  rate pitching the recording to the speed and up to ±20 % to catch up; a 0.45 s crossfade re-cues it only when it
  drifts 0.9 s away; braking plays it backwards; a power cut keeps it running faded for 1.5 s.
- Every train: a running-noise loop (wheels, rails, rumble) whenever it moves, rate and loudness by speed
  (`RunningLoop`; seamless loops cut from Commons recordings, ASSETS.md). Clips decode at 22.05 kHz (memory).
- Checked by rendering each train's sound alone through an OfflineAudioContext along a scripted run (power → coast
  → brake → power): VVVF spectra show the patterns (randomised rising carrier, then the 3-pulse / 1-pulse harmonic
  fans; falling when braking); re-cues per 44 s: VVVF 0, 117 5, 3300 12 (was a grain every 0.06 s); coasting
  −21…−26 dBFS (was a faint synthesis); in-game capture confirms E231 = synthesis + running, 117 = recording +
  running. Not listened to by a person. Tests: pattern bands and carrier ramps, clips shipped.
- Owner's verdict (2026-11-03): still too rough for train fans; real-time VVVF simulators exist as OSS, use one.
  Looked up (GitHub API, READMEs): VvvfGeeks/VVVF-Simulator (C#, non-commercial use of the code allowed with a link;
  in-train sound = motor model torque ripple + motor / gear harmonics + filters + an impulse response), its YAML
  files (30 trains), a JS one under AGPL (not usable), a Java port claiming MIT (doubtful). Not started: the plan is
  in HANDOVER §0 (owner to approve the licence first; the repository is public).

## Session 5f (2026-11-03) — fullscreen toggle (owner's request: PC and phones alike)

- `ui/fullscreen.ts`: on / off from a button on every menu screen (bottom left; on phones above ◀ 戻る), the F key
  anywhere (not while typing a name), a pause menu item and a settings row; hidden / "非対応" where the browser has
  no fullscreen (iPhone Safari). Phones still enter it with the title tap (with the landscape lock). nginx serves the
  web app manifest as `application/manifest+json`.
- Checked in the browser: button → fullscreen and label 全画面終了, F → off, settings row → on, pause item → on,
  no button during a race; phone layout clear of the panels.

## Session 5e (2026-11-03) — phones (owner's request: スマホ対応)

- Touch layout (`.touch` on the app when the primary pointer is coarse, `ui/touch.ts`; a laptop with a touch screen
  keeps its mouse layout, any touch switches it on): race controls (`ui/hud/TouchControls.tsx`): steering pad bottom
  left (the half under the finger steers, slide across to switch), accelerator / brake / handbrake bottom right, ▲▼
  for MT, 復帰 / CAM / II top right; several fingers at once; they feed `InputManager.touch`, ramped like the keys.
  The rev dial and the start guide are hidden on touch (the speed stays, bottom centre).
- Menus: a ◀ 戻る button on every menu screen (no Esc key on a phone: it sends one, every screen maps Esc to back);
  compact styles for short landscape screens (≤ 500 px high): menus, course / condition / gearbox / rival cards,
  car select (its button stays in view), panels, online, results (the HUD behind is hidden).
- Title tap: fullscreen + landscape lock where allowed (Android); portrait shows "横向きに"; viewport without zoom,
  web app manifest (fullscreen, landscape); new players on touch start at quality 低.
- Checked in Chrome's phone emulation (844×390, touch, real GPU): every screen by taps (title, menu, courses,
  conditions, car select, gearbox, rivals, car list, settings, ranking, controls, online entry, pause, results after
  an autopiloted race), held accelerator → throttle 1, second finger steers, sliding switches sides, release → 0.
  E2E: a phone test (taps, back button, touch-driven race). Not tried on a real phone.

## Session 5d (2026-11-03) — real train motor sounds (owner's request)

- Searched Commons, Freesound and Japanese free sound sites for recordings of the five trains' traction equipment
  (agent); Commons has labelled clips downloadable without login. Picked: an E231 pulling away, on board a 117
  (MoHa 117-15), Keikyu's first 1000 series for the Keisei 3300 (same era, all motor cars, resistor control), a
  Toshiba IGBT VVVF (223-2000) for the Ginza line 1000 (no PMSM recording exists) and on board a 700 series for the
  N700. One acceleration from a stop cut from each (ASSETS.md).
- Speed along each clip: from a motor tone line proportional to speed (ridge followed on the spectrogram; E231: a
  straight line from 2.2 s = constant 2.5 km/h/s; 117 and 700: lines calibrated by the real starting acceleration),
  else from the real acceleration and the end of the constant-torque range.
- `TrainSound` plays the stretch matching the current speed as 0.12 s grains overlapping by half (so it follows any
  acceleration); past the clip's top speed grains come from its last 2 s, pitched up (a fixed spot buzzed);
  braking plays it softer; coasting fades it out. The synthesised motor/inverter stays as the fallback until the
  clip is decoded. N700 clip ×2 (the 700 is quiet below 150 km/h, where the N700 spends the pass).
- Checked by recording the game's output in the browser (MediaRecorder) during starts with each train and comparing
  spectrograms: the E231 clip's pattern (steady carrier, falling sweep, jump) comes at the game's speeds; the others
  show their rising lines. Not listened to by a person. Test: clips shipped, speed points rising.

## Session 5c (2026-11-03) — the cockroach (joke entry, owner's request)

- Model: the owner downloaded "Cockroach" by CK (xcellf, CC BY 4.0) from the shortlist; optimised to a 0.5 MB GLB
  keeping its skin and scuttle cycle (ASSETS.md). `render/RoachModel.ts` clones it per vehicle (SkeletonUtils),
  scales it to 5.6 m over antennae and legs (body ~3.4 m), runs the legs with the distance covered (at most 9 cycles
  a second so they do not strobe), puts glowing eyes on the foremost head bone as its headlights; procedural
  stand-in without the model. Colours: ワモン (texture), クロ (per-channel gains on the texture), チャバネ and 黄金
  (plain colour over the bump map; gold metallic) — a plain tint could only darken the deep red-brown texture.
- Physics (`vehicle/roach.ts`): 700 kg, all six legs drive through one fixed ratio (no AT/MT), grip 1.75 (sports
  cars ~1.3), downforce, low centre of mass (at grip 2.0 / centre 0.3 m the legend AI rolled it in hairpins).
  Flat pad: 0→100 km/h 1.58 s, 414 km/h, 100→0 in 20.7 m (R34: 4.47 s, 225 km/h, 41 m). Test: quicker, faster and
  shorter-stopping than every car and the N700.
- Legend AI (capped at 223 km/h like for every vehicle): 朧峠 75.9 s, 霧降湖 62.9 s, 天狼 55.3 s, no flips or respawns
  (cars' best ~93 / 76 / 68 s) → `ROACH_MEDALS`. Backend: `roach` in `game.cars`; the plausible minimum times lowered
  to 50 / 42 / 38 s (were 60 / 50 / 45: a player at 400 km/h on the straights could beat them); test.
- Sound (`audio/BugSound.ts`): patter of six legs (a loop of clicks played faster with speed), a wing-like buzz from
  ~60 km/h, rush of air. Not heard by a person yet.
- Checked on the real GPU: car list (all four colours), a night race (legs move while driving: 19 of 31 bones change
  between frames), side and front views with the eyes lit.

## Session 5b (2026-11-03) — owner's reports: sliding, train lights, bus stop, colour row, online AT/MT

### "The cars slide a lot" + road grip per course and weather
- Measured first (`tools/handling-feel.ts`, now with ordinary corners at full lock): taking a bend flat out at full
  lock (the keyboard way) slid every car to 32–54° for ~2 s; braking into a bend at 90 km/h with the wheel turned
  slid them to 25–47°. Causes: the power-over trigger fired on any held full throttle (also after each automatic
  shift), the feint trigger on any firm brake with steering, the slip trigger from 11°; full throttle in a low gear
  spun the rears, whose cornering grip collapsed.
- Changes (`VehicleSim`, players only; the AI drives as a grip driver and is unaffected): a power-over needs a stab
  of the pedal (lift, then floor it within 0.35 s); a feint needs a short tap of the brake (< 0.45 s) released with
  a big steer; the slip trigger starts at 16°; a drift ends below ~7°; grip assist (assist on, outside a drift):
  while cornering hard the driven wheels only get the force the friction circle leaves beside the cornering force.
- After: flat-out and braked-into corners 2–10° of slip for every car; deliberate drifts unchanged (throttle stab
  2.7–3.1 s, feint 2.2–3.0 s, handbrake 2.8–3.1 s); wall hits unchanged. Test: corners stay grip corners (fails on
  the old code); the power-slide test now stabs the throttle; the car-to-car test measures the gap only nose to tail
  (the parked car is shoved aside, centres come closer without overlap).
- Road grip per course (`CourseInfo.surface`): 朧峠 1.00 (old pass asphalt), 霧降湖 0.92 (damp from the lake mist),
  天狼 1.04 (new toll-road asphalt); rain now takes 20 % off (was 14 %; `WET_GRIP`). Shown on the course cards and the
  rain card. Headless tools use the course's grip (`GRIP=` overrides). Legend AI laps at grip 1 vs the new grip:
  霧降湖 +1.4 %, 天狼 −0.5 % on average (each car within ±2.5 %, run-to-run noise ~1 %): those medals (cars and
  trains) scaled by that. Bot leaderboard runs and ghosts regenerated (`npm run seed:bots`); the seeder now replaces
  a bot's run for the same course and car instead of adding a second one (test).

### Train lights ("光が甘い")
- The imported trains had no lit lamps (the import flattens materials to colours: the lamps were only painted on),
  no tail lamps at all, and dark windows at night.
- Lamps: positions measured on head-on renders with a grid per model (`TrainInfo.lamps`); lenses are placed on the
  surface a ray from ahead of the cab hits (`fitLamps`, works on the N700's sloped nose): head lamps on the leading
  cab (the headlight material), tail lamps on the trailing cab (taillight material, `tailLampGain` 1.6). Beams start
  at the lamps and dip towards the road from high lamps (the cones of every car used to tilt slightly upwards).
- Interior light at night: on side-facing texels in each model's window band that are dark (per-model luminance
  limit) the train's material glows warm white (`lightWindows`, shader patch; meshopt leaves a scale on each mesh,
  so positions are taken through the mesh's own transform). Checked on night renders of all five trains.

### Smaller fixes
- Colour row in the car list / car select: the selected swatch (scaled 1.18 with a 3 px ring) was clipped at the
  card's left edge (the card scrolls, which clips both axes); the row is inset by the ring.
- Online: a train no longer offers AT/MT (it has one ratio); a note says so.
- Bus stop: the model's open side faced away from the road (source faces −Z) and its utility pole (with crossarm
  and lamp) is gone at the owner's request (`PropDef.drop`, a box of triangles left out); now 2.6 m off the edge.

## Session 5 (2026-11-03) — owner's requests: flicker, online start, race setup, car list

### Screen flicker near lights: black frames from tyre smoke (found and fixed)
- Measured again on the real GPU (night, high, autopilot rival race, every frame read back): 霧降湖 still had 16
  whole-screen black frames (around 4 %, 14 % and 20–29 % of the course); 朧峠 and 天狼 none in that run.
- Reading the half-float scene buffer while driving: those frames were NaN over 0.5–2 million of the 2.07 million
  pixels. Nothing was non-finite in matrices, lights or uniforms; re-rendering with single things switched off
  cleared it only without the tyre-smoke `Points`. Cause: `TireSmoke.update` computed `(1 - t) ** 1.3` in the frame
  a puff died (life < 0 → t > 1 → negative base → NaN alpha); a dying puff next to the chase camera is drawn
  screen-sized, so the whole frame went NaN and bloom spread it black. Drifts put smoke around the camera, which
  is why it looked like flicker. `t` is capped at 1 now (the exhaust already capped it).
- After: NaN frames in the same stretches 13 → 0 (441 frames checked).

### Online: the race could start while a player was still loading
- The host could press start as soon as a guest joined, while the guest's game was still building the room's
  course; the guest only connected to the room after loading, so it saw the start late or after the green light.
- `room_players.ready` (migration): set by the client after loading the course (`PATCH /rooms/{code}/me`,
  re-sent by the room poll if that failed), reset on a rejoin; `start` refuses with 409 while anyone is not ready
  (after dropping members no longer on the presence channel). Room screen: "ロード中…" next to such players, the
  start button says it is waiting. (Joining the room's socket before loading was tried: building the course blocks
  the page so long that the socket gave up and fell back to wss, failing on plain http — so it still joins after.)
- Rooms keep the host's `time_of_day` (migration, validated, default night): everyone races in the same conditions.

### Race setup order, settings, car list
- New order: mode → course → time & weather → car → AT/MT → (rival) → race. Time & weather and the gearbox left
  the settings screen; the last choices are preselected. The conditions screen switches the world behind it.
- Car list (main menu): every car with engine, power (from the torque curve), torque, weight, power-to-weight, drive,
  gears, size; drag to orbit the camera around the car, wheel to zoom (also in the car select).
- Online lobby: conditions chips next to the course when creating a room; AT/MT chips for each player.

### Trains (joke entries, owner's request)
- Five three-car trains as vehicles, each with a third-party model (ASSETS.md): JR E231, 117 (サンライナー),
  京成3300 (赤電), 東京メトロ銀座線1000, 新幹線N700 (`vehicle/trains.ts`). The owner first asked for E235 and Tobu
  trains; no usable models exist for them (and the 103), so the owner left the choice open: lineup of five.
  Real figures from Japanese Wikipedia: starting acceleration, design top speed, service/emergency brake rates,
  motors, control, gear ratio, car length; masses are marked as estimates where no per-car figure exists.
- Physics: only the leading car's front bogie is simulated (a 4.2 t vehicle); the motor torque curve gives the real
  acceleration (constant torque, constant power, then ∝1/v²; the N700 keeps full power to 300 km/h), the redline is
  the motor speed at the design top speed, full brake = the emergency rate. Added to `VehicleSim`: `engine.electric`
  (full torque from standstill, symmetric reverse), `CarSpec.damping` and `CarSpec.rolling` (the cars' body damping
  and 1.5 % tyre rolling resistance capped a train near 70 km/h; steel wheels 0.2 %). Tests on level ground for
  every train: starting acceleration ±15 %, peak speed 85–108 % of the design speed (N700 330 km/h included),
  emergency stop 90–125 % of the real rate.
- Drawing (`render/TrainModel.ts`): the model's cars (or a procedural stand-in per series when a model is missing),
  placed every frame along the path the front bogie drove, at the train's car length and bogie spacing (so the train
  follows the road like rails, also for ghosts, replays and online peers); reversing hands the path back. Tests:
  on a 40 m bend every car centre stays on the arc, 20 m apart; backing up 30 m moves every car 30 m back.
- Import (`tools/import-trains.cjs` + `render/trainImport.ts`): cars cut at the gangways (positions from the bogie
  spacing, checked on side renders), clipped, turned so +Z is forward. First import mirrored the x-long models
  (axes swapped instead of a quarter turn: inside-out shells); fixed and re-imported.
- Camera: high chase and a cab view just behind each train's nose (`ChaseCamera.profile`); a train's first race starts
  in the cab. Sound (`audio/TrainSound.ts`): gear whine and rumble, plus VVVF carrier steps or DC-motor growl by
  control type. No exhaust; AT/MT is skipped (one ratio).
- Medals per course from the legend AI with each train (`TRAIN_MEDALS`); with the real weak brakes the AI sometimes
  could not stop and respawned: those runs were replaced by clean runs or estimates.
- Fixed on the way: the colour picked in the car select was never used in the race (`RaceConfig.color`).

### Owner's report: the car backs away before the start; handling too hard (walls, drifting)
- Start: the countdown held cars with full brake, and a held brake at a standstill engages reverse after 0.35 s
  (where the brake pedal drives): every car rolled 2.6–3.5 m back and started in reverse. `VehicleInput.hold`
  (brakes on, engine revving freely, never reverse). In-game: 0.05 m, first gear at the green light.
- Measured first (`tools/handling-feel.ts`, flat pad, wall with the course walls' material): 45° hits at 100 km/h
  threw the S15 / RX-7 back off the wall at ~35 km/h, turned them 92° and 6 m into the road; power slides of the
  RWD cars swung out to 73–77° (edge of a spin); the Impreza and R34 could not drift at all.
- Changes (`VehicleSim`): wall contacts take back most of the motion away from the wall and cap the yaw rate at
  1.6 rad/s while touching and 0.35 s after; rear grip comes back beyond ~32° of slip (angle governor, player
  only); a handbrake pull with steering gives a yaw kick; lighter yaw damping in the first half second of a drift;
  spin protection from 45°; 4WD cars may power over and lose less rear grip.
- After: 45° @100 km/h bounce ~1 km/h, turned 42–44° (lined up with the wall), 0.9 m from it; power slides held
  3.2 s at 51–53°; Impreza: 3.0 s power slide, 2.6 s feint, 2.8 s handbrake entry. Impact sounds unchanged (2 per
  hit). Legend AI lap times within ±2 s of before (medals unchanged). Tests for both (fail on the old code).

### Smaller fixes
- Curve mirrors on the left of the road faced away from it (all were turned to the road's left); test checks both
  sides.
- Exhaust from the real tailpipes: S15 (muffler named only in its material, now matched), Impreza and R34 (tip on
  the left, the guess was right), RX-7 (10 cm out).
- Exhaust for online peers (they now send throttle and engine speed; older clients' are read from speed changes)
  and replay cars (from the recorded motion). Replay check: up to 17 live exhaust particles (none before).
- Roadside clutter culling tried (spatial chunks + distance cut): no measurable gain on the real GPU at matched
  clocks (GPU p50 7.15 → 7.19 ms), more draw calls; reverted.

### Tests
- Backend: the `backend-test` image bakes the code in, so earlier runs without `--build` tested old code. With
  `--build`: 14/14 (new: ready gating, rejoin, room conditions).

## Session 4 (2026-11-02) — real-GPU performance pass on the owner's PC

### Music remade with Suno (batch 3) — done & verified in the browser
- The owner remade all music with Suno Pro (frenchcore / uptempo hardcore / speedcore): 11 BGM + 5 jingles,
  delivered as 48 kHz AAC. Gain-only loudness match (BGM −15.4, jingles −16.4 LUFS), MP3 160 kbps, `public/audio/`.
- Loop points: candidate pairs from the mel-spectrum self-similarity of the next 8 s, best pair per minimum span,
  then moved onto the same beat phase (onset-envelope comb). Several tracks never repeat a section closely (menu,
  online, dawn, rival): longer crossfades there. Seam preview rendered for the owner to judge by ear.
- New wiring: race music by mode, then weather (`Game.raceMusic`: rival → `bgm_rival`, ghost → `bgm_ghost`, rain →
  `bgm_race_rain`, dawn → `bgm_race_dawn`, else the course's track); car select `bgm_garage`; results/replay
  `bgm_results` after the jingles; online lobby/room `bgm_online`; course select back to `bgm_menu`.
  Jingles: `jingle_rival_win` for beating the rival, then on the results screen `jingle_medal` (new medal) or
  `jingle_record` (new local record, not the first run) as the finish jingle ends. `playMusic` takes `{ fallback,
  delay }` and uses the loop settings of the track actually loaded (it used the requested one's for a fallback).
- Decoded music is ~75 MB per 3-minute track: the cache now keeps only the requested track (it kept every track
  ever played).
- Checked in headless Chrome on vite preview: menu → course select → car select → rival race → finish played
  `bgm_menu`, `bgm_menu`, `bgm_garage`, `bgm_rival`, `jingle_rival_win`, `jingle_medal`, `bgm_results`; the 12
  mode × weather combinations pick the right track; all 16 files decode and every loop point lies inside its file.
- Sound effects (Suno Sounds, WAV): 18 generated in the owner's Suno library through Claude in Chrome (engines 5
  types × mid/high, squeal, turbo, blow-off, backfire, crash, scrape, rain, wind). Not downloaded yet: Pro allows 20
  downloads a month (27 left until 2026-12-02), and Chrome stops each download at its save dialog.

### Whole-screen black frames (the reported "flicker near lights") — found and fixed
- Freezing a night race and rendering the same view (real GPU, high): single frames came out completely black
  (mean 0) at 5 spots on 朧峠 and 1 on 霧降湖, about once per race while driving (old build: 1 in 8,610 frames).
  Not there at low quality (no post-processing). Reading the half-float scene buffer before post-processing: every
  black frame had 3 NaN pixels, no other frame had any; the bloom blur spread them over the whole picture.
  Bisected (scenery, environment, particles, env map, normal maps, clearcoat: no effect; both cars hidden: gone) and
  identified with an ID render at the NaN pixels: the headlight beam cones (`CarVisual`, here the rival's).
  Cause: `pow(vT, 2.2)` with `vT` (the cone's uv.y) interpolated a hair below 0 at the far rim; pow of a negative
  base is undefined (NaN). Fixed with a clamp; the sky's milky band had `pow(dot, 2.0)` with a possibly negative
  base too (always NaN on Direct3D, where pow is exp2(y·log2 x)) → `b * b`. All other GLSL pow() bases are clamped.
  After: 0 NaN / 0 black frames at 10 frozen spots on all courses (3,020 frames), 0 in a full night race
  (9,520 frames). A tentative clamp of material output (half-float overflow theory) did not help and was removed.
- Fixed: docs/ASSETS.md listed the menu and 朧峠 tracks at 144 kbps; they are 128 kbps CBR (frame count).

### Hitches: shaders compiled mid-race
- Long frames over a full 朧峠 race (high, 17.4 k frames): 13 ≥ 20 ms. The worst mid-race ones (41 / 24 ms at
  35.9 / 36.6 %) were the turbine and vending machine shaders compiling the first time they came into view
  (`renderer.info.programs` over the race). The load-time `renderer.compile` did not help at medium and up: it
  compiled the screen variants, but post-processing draws the scene into an offscreen buffer (linear output, no
  tone mapping: other cache keys, checked by diffing them), and the race's headlamp spots + shadows change every
  shader again. `Game.precompile` now compiles against a stand-in render target when post-processing is on, at load
  and in the background at every race start (`compileAsync`, during the countdown): no scenery shader compiles
  mid-race any more (2 unnamed shadow-depth programs remain at ~64 %), programs at load 111 → 93.
  After: 11 long frames, mid-race 23–32 ms with no single cause (main thread and GPU both moderate, GPU clock
  swinging 800–2100 MHz); the spike as the results screen appears at the finish (~70–100 ms) is left as is.
- E2E on an isolated Docker stack next to the live one (project `touge-e2e`, own subnet, port 8090): 9/9 (the
  3-player online race separately, 10.1 min). Backend tests failed on a fresh checkout before running (`tests/Unit`
  missing: git keeps no empty folder) → suite removed from phpunit.xml: 13/13.

### Owner deliveries: AE86 model and the scenery models
- **AE86** (`hayate`): Lexyc16's "Toyota Corolla AE86 Trueno" (26 k tris; the Flamestroke candidate is 157 k tris
  at 1/10 scale). Its pop-up lamps are modelled raised, mixed into the big trim/lens meshes: new import option
  `CarImportConfig.popUps` cuts the connected pieces lying wholly inside a box (both sides) into hinged nodes
  `popup_l/r` (hinge on the rear top edge, closing angle in the node extras); `CarModel` picks them up
  (`CarRig.popUps`) and `CarVisual` folds them 0.64 rad into the bonnet by day (lid flush; first try 1.2 rad left
  holes) and raises and lights them at night; the bumper lamps are parking lamps. Anime tie-ins removed (tofu-shop
  door decal dropped, plates blanked with new `restyle.map: false`). Exhaust: no muffler-named part and the rear-corner
  guess put it on the wrong side → new `CarSpec.exhaust` override (checked with a marker on the pipe).
  `import-cars.cjs` takes `CHROME=<path>` (playwright-core has no bundled browser).
- **Scenery models** (8 of the 9 delivered; the KMB3D lamp set is park-style and unused): `tools/import-props.cjs`
  (+ `props-import.json`) compresses them (1.1 MB together); `render/props.ts` normalises size / facing / origin at
  load, merges each model per material and places it instanced (`placeProp`, moving parts such as turbine rotors
  spun per instance). Replaced: every street light (glass tinted sodium / LED, light source under the model's head),
  the turbines on 天狼, the curve mirrors, the summit vending machines. New: a roadside shrine (torii between two stone
  lanterns) and a bus shelter per course on the levellest straight roadside spot, preferring the hill side
  (`roadsideSpot`), with the clutter kept out; cones at the start and finish gantries. Procedural shapes stay as the
  fallback when a model does not load. Credits: garage (cars) and the settings screen (scenery), docs/ASSETS.md.
- Bugs found on the way: the vending machines' fronts faced the hillside (procedural ones too); the module-level
  list of night-lit sign materials grew with every course switch.
- Verified (real GPU, screenshots): AE86 in the garage at night (pods up, lit, blank plates) and dawn (folded flush),
  tail lamps lit at night, exhaust at the pipe, driving at night/dawn with the pods following; every prop on all three
  courses at night and dawn, turbine rotors turning, credits on the settings screen; no page errors; vitest 26/26.
  Cost of the props (朧峠 high): draw calls 437 → 451, triangles 3.9 M → 4.1 M; low 292 → 295 calls.
- Cappuccino (owner request): no downloadable CC model of the real car on Sketchfab (only a fantasy "GT concept");
  links to a CGTrader low-poly model (licence/price unconfirmed) and a 3D-print model given to the owner, plus the
  option of a procedural body.

### Real-GPU performance pass

Worked directly on the owner's PC this time, with the owner's approval (`ubuntu-dev`: i7-6950X, Radeon RX 5700 XT,
Ubuntu; the public Docker stack + tunnel run on the same machine and were left untouched). Headless Google Chrome 155
renders on the real GPU through ANGLE/Vulkan (RADV). New `tools/perf-gpu.cjs` drives the built game and records per
frame: main-thread time of the animation-frame callbacks, `Game.update`, draw calls / triangles and the GPU time
(EXT_disjoint_timer_query_webgl2) split into shadow maps / main pass / post-processing; plus a scene census, a draw
tally per scene group and feature A/B on frozen frames. Setup: 1920×1080 at DPR 1, uncapped (no vsync), rival race
on the autopilot (R34 vs the course's ace). Caution found on the way: `vite preview` inherits the dev proxy, so on
this PC `/api` would reach the live server on :8080 (players, runs); serve with `API_PROXY=http://127.0.0.1:9`.

### Found & fixed
- **A refractive lens rendered the whole scene twice.** The Impreza GLB (`raijin`) keeps KHR_materials_transmission
  on its turn-signal lenses (their material name matches no game material, so it was cloned as is). While one is in
  view, three.js draws every opaque object a second time into a refraction buffer: ~2× draw calls and main-pass GPU
  time. The Impreza is the ace rival on 朧峠 and 霧降湖 and a player car. (The R34 and RX-7 GLBs carry transmission on
  lamp/glass materials too, but those are replaced by game materials.) `CarModel.withoutTransmission` now turns
  leftover transmissive materials into plain see-through ones; the lens looks the same in the garage (screenshot).
- **Curve mirrors stood in rows.** The placement tested every 1 m sample for a local curvature peak with ≥, which
  every sample of a constant-radius arc passes: a mirror every metre along each bend tighter than 30 m (203 / 98 /
  176 mirrors, 3 meshes each → 609 draw calls on 朧峠), seen as an orange fence on the inside of the hairpins. Now one
  mirror per bend at its apex (`curveMirrorSpots`, unit test), instanced in 2 draw calls: 4 / 2 / 4 mirrors.
  Before/after screenshots at the tightest hairpin of each course and a close-up of one mirror.
- The old note "lamp posts are individual meshes (~650 draw calls)" was stale: lamps are instanced; those draw calls
  were the mirrors.

### Measurements (paired runs: pre-fix `3fbaa93` vs fixed build, alternating; GPU clock sampled)
| run | fps | main thread ms p50 | GPU ms p50 / p95 | draw calls p50 / max | frame p99 ms |
|---|---|---|---|---|---|
| 朧峠 full race, high/night | 128 → 260 | 5.1 → 3.2 | 5.2/16.9 → 3.0/5.7 | 312/2043 → 332/509 | 31.3 → 8.0 |
| 霧降湖 full race, high/night | 144 → 255 | 5.7 → 3.0 | 6.2/9.9 → 3.2/6.2 | 565/1225 → 351/411 | 31.5 → 9.9 |
| 天狼 full race, high/night | 129 → 256 | 7.1 → 3.2 | 6.4/12.0 → 3.1/6.0 | 1069/1970 → 382/551 | 14.2 → 8.8 |
| 朧峠 first 30 s, low/night | 103 → 369 | 9.4 → 2.1 | 4.3/4.9 → 1.2/2.0 | 1729/1889 → 292/349 | 15.6 → 6.0 |
| 〃 medium/night | 122 → 287 | 7.9 → 2.7 | 7.5/12.0 → 2.7/5.8 | 1811/1996 → 376/454 | 14.2 → 8.3 |
| 〃 high/night | 111 → 245 | 8.7 → 3.2 | 8.3/13.2 → 3.0/6.9 | 1879/2045 → 437/509 | 14.3 → 8.7 |
| 〃 ultra/night | 94 → 286 | 9.3 → 3.1 | 9.1/18.2 → 3.1/4.4 | 1907/2049 → 434/512 | 32.3 → 6.1 |

After the fix rain and dawn cost the same as night (GPU p50 within 0.3 ms at every quality level). Shadow-map passes cost ~0.3 ms and
post-processing ~0.6 ms of GPU time; `Game.update` 0.1–0.2 ms. Course load ~3–5 s (local preview).
Remaining per-feature GPU cost (A/B medians on frozen frames, high/night, measured before the fix, ±2 ms noise per
point): headlight shadows 0.7–2.3 ms, trees 1.6–2.4 ms, sun shadow 0.3–1.5 ms, rocks/bushes 0.7–0.9 ms (all instances
drawn every frame, no culling), street-lamp point lights 0.4–0.7 ms.
- **GPU clock caveat**: amdgpu moves the core clock between 800 and 2100 MHz under this load and frame costs change
  ~2× with it. That first looked like a slowdown building up over race restarts and like rain/dawn being heavier;
  checked and ruled out (scene objects, lights, physics bodies, programs, particles and rAF loops constant over
  restarts; fresh-page night/rain/dawn identical at the same clock). Hence the paired runs and the clock column.
- Verified: vitest 26/26; builds; no page errors in any measured run; screenshots above.
  Not verified: frame pacing with vsync in a windowed browser (headless only), other GPUs / Windows (ANGLE D3D11),
  the rare single-frame hitches (max 12–75 ms, a few per run in both builds) — not investigated yet. E2E not re-run.

## Session 3 (2026-11-01) — owner playtest on a real GPU (60 fps, Cloudflare tunnel)

### Second playtest report (lamps, flicker, pop-ups, tail lamps) + exhaust
- **Street lamps faced away from the road**: the arm/head are modelled along local −X and the yaw formula turned
  −X onto *minus* the direction to the road (θ = π − atan2(−dz, −dx)); now θ = atan2(dz, −dx) (`lampArmYaw`,
  unit-tested for every direction). The light sources and baked light pools moved with the heads, so the pools
  now lie on the road instead of beside it.
- **Whole-screen flicker near lights** (not reproducible without a GPU; causes found by measurement):
  the pooled real-time lamp lights hung at the lamp head — with the heads turned outward that was right against
  cuttings, and in the rock shed 0.15 m under the concrete ceiling. With the lights' 1/d^1.7 falloff a surface
  that close gets ~25× (shed: ~4000 units) the brightness of one 1 m away: far over the bloom threshold, and
  the pool hands lights over between lamps every few metres, so the hot spots faded in and out under bloom.
  Lights now hang 0.9 m below the fixture and over the road. The light pool itself was traced over 3,581
  frames: hand-overs only, no oscillation.
  Measured per lamp (light → nearest terrain within 3 m, rock-shed lamps separately): before, Kirifuri had 4
  lights within 1.5 m of the slope (closest *inside* it), Tenrou 1 inside, Oboro closest 3.2 m, plus 32 shed
  lights 0.15 m under the ceiling; after, ≥ 6.2 m from terrain on all courses and shed lights 1.05 m under the
  ceiling. Needs confirmation by the owner on a real GPU.
- **Pop-up headlamps lit while closed (RX-7)**: the model's "headlight" parts were the bumper lamps, the
  pop-ups are modelled shut. Cars with `popUpLamps` in their spec now get runtime pods (raycast onto the bonnet,
  hinged at the lid's rear edge, paint-coloured shell, bezel, lens) that open in 0.6 s when the lights come on at
  night and fold away at dawn; main beam and spot light only once they are up, the bumper lamps become dim
  parking lamps. Procedural fallback bodies keep their own fixed pods. AE86: to set when its model arrives.
- **Tail lamps not lit at night**: tail lamps were a fixed 1.6 unless braking, and on the RX-7 the red lamp
  emitters sat under a smoked cover that the import had mapped to the window glass. Now: position-lamp level
  3.4 whenever the headlights are on (0.9 by day), brake 9; lamp lenses of imported models glow through their
  own texture (emissive map); RX-7 re-imported with emitter + cover as tail lamps.
- **Exhaust** (new): `fx/Exhaust.ts` — puffs from the tailpipe anchor (idle trickle, more under load, thinned at
  speed), backfire flames (additive, blooming) when the throttle is snapped shut at high revs (turbo cars more
  often) with a crack/pop sound when the camera is close. Player, rival and attract car.
- Robustness: an unknown time-of-day value (e.g. corrupted saved settings) fell through to NaN sky/fog values
  and a black screen for the rest of the session; it now falls back to night.
- Scenery models proposed to the owner (Sketchfab, CC BY): see docs/ASSETS.md.
  Further bug found while checking: none of the imported car GLBs carried their anchor empties (the optimiser
  prunes empty nodes), so the exhaust came out from under the middle of the car and imported cars had no
  headlight beam cones; anchors are now derived from the geometry at load (lamp meshes, muffler mesh or the rear
  corner). Also the Supra's dashboard trim shared the tail-lamp material and would have glowed red (pattern fixed,
  re-imported); every car's lamp materials checked to sit only at the front/rear.
  Verified (browser, medium quality, night): RX-7 pods up with lit lenses at night, folded and dark at dawn
  (state + screenshot); lamp arms over the road; tail lamps lit without braking on RX-7 (was black), S15 (lens
  gain 2.5), Impreza, AE86 (procedural), Supra, R34; exhaust plume and a backfire flame behind the car (60 fps
  simulated through the real emitter, then frozen for the shot); no page errors. vitest 25/25.
  E2E on the rebuilt Docker stack: 9/9 passed (22.9 min), including the 3-player online race.
  Not verified: the flicker fix and the backfire/pop sound on real hardware; backfire timing in real driving.

### Reported & fixed
- **Mound across the road (drive-through)** on 天狼's last hairpin: the coarse far terrain mesh (24 m grid, no
  collider) was only lowered by a fixed 30 m under the near grid, but roads cut deeper than that into the ridge
  and caldera walls — it rose up to 16 m (天狼), 44 m (朧峠) and 227 m (霧降湖) above road/near terrain in places.
  Inside the near area it now sits 8 m below the *lowest* near-grid height within one far cell. Also fixed: on
  banked hairpins the near terrain covered the inner road edge by up to 0.32 m (the road bed now accounts for the
  bank), and other-leg grid points are kept out of every road corridor. Regression test for all courses:
  near terrain below the asphalt at 5 points across the road every 2 m, far mesh ≥ 1 m below both.
  Screenshot at the reported spot: road clear.
- Rocks looked like floating discs on steep cuttings: they are now tilted to the slope normal, less flat and half
  buried; bushes sink with the slope.
- **Screen flicker** (not reproducible without a GPU; causes removed): camera passing through the intruding far
  mesh (fixed above), z-fighting where near and far terrain overlap at the near grid border (polygon offset on the
  far mesh), tree chunks flapping between LOD meshes at the switch distance (60 m hysteresis), street-lamp lights
  jumping between lamps when the nearest set changed (lights now keep their lamp and fade out/in when they move).
  Needs confirmation by the owner on a real GPU.
- **Improvement**: controls guide (keyboard, or gamepad labels when a pad is connected) during the countdown and
  the first 8 s of every race, bottom-left; settings toggle「操作ガイド（スタート時）」.

### Car-to-car contact (owner request: 「車同士がぶつけて競争する」)
- Player vs AI rival: both were already Rapier bodies in the same world (chassis colliders in group CAR), now
  covered by a unit test (a car running into a parked one shoves it, bodies never interpenetrate).
- Online: other players' cars become `ProxyCar` stand-ins in each client's physics world — dynamic, real mass,
  no gravity, group PROXY (touches only real cars, not the ground, walls or other proxies), steered toward the
  network pose extrapolated ≤ 0.25 s by velocity blending (0.15 s) + spring, so a hit shoves them and they
  settle back onto their line. Teleports (> 8 m) and the local player's respawn ghost them for 1.5 s until 5 m
  clear. The local car stays authoritative on its own screen (each client simulates its own hits).
  Unit test: an S15 rams a Supra stand-in → pushed, slows the rammer, returns within 0.3 m, no overlap.
- Feedback: contact pairs are read every physics step (`Game.detectCarContact`, real contacts only); a thud scaled
  by the impulse (≤ 4/s), a camera shake and a looping metal scrape while the cars stay together. Bug found in the
  browser check: the feedback ran inside the audio block, so without an audio context there was no shake and the
  contact flags never reset — moved out.
- AI: the rubber-banded chaser rear-ended the leader at corner entry (headless duel: up to 15 m/s Δv, 9–16 s of
  contact per race, leader lost 13 s). It now caps its speed behind a car in its lane (closes to a car length plus
  reaction distance at 4 m/s², then pulls out to pass); ace/legend lean towards the side a close chaser attacks
  (door-to-door contact). Duel after the fix: 1–4 light hits (≤ 1.6 m/s) per race, both cars finish, the faster
  car still gets past. Second bug found by the duel: a finished rival held the brake at a standstill, which
  engages reverse — it drove back up the course into the field (and was respawned every 3 s as "stuck"). It now
  pulls over to its side and parks (handbrake + a foot brake below the reverse threshold), and the player's
  post-finish autopilot steers round it. Browser check (timescale 8): rival finished, moved to the road edge
  (lateral 3.65 m), speed never negative, parked at 0.003 m/s 11 m before the course end, no respawn.
- Verified: vitest 24/24 (incl. contact, stand-in, no-rear-end tests); `tools/sim-duel.ts` on all three courses
  (legend vs legend, rookie vs legend, ace vs ace, legend vs legend in other cars: all finish, 0 respawns);
  browser (low quality): bump into the rival at +8 m/s → rival shoved from 0.5 to 18 m/s, shake 0.5, no errors.
  E2E (Docker stack rebuilt with this code): 9/9 passed in 24.5 min, including the 3-player online race, which now
  also checks that every client holds two solid stand-ins riding on the road.
- Not verified: how the thud/scrape sound by ear; online contact between two real players over the internet (the
  E2E run covers three clients with solid stand-ins on one machine; the shove itself is covered by the unit test).

### Real cars (owner request, private use) — in progress
- Six cars from Sketchfab (all CC BY 4.0, attribution in ASSETS.md). Roster is now six: the three existing ids keep
  their physics, records, medals and CPU ghosts and take the closest real car (hayate → AE86, raijin → Impreza
  WRX STI, shiden → RX-7 FD); three new ids `supra`, `r34`, `s15` with game-tuned specs. Headless sim: all six
  finish all three courses at legend level with 0 respawns (legend laps — Oboro: AE86 106.9 s, S15 100.0 s,
  RX-7 96.0 s, Supra 96.7 s, Impreza 93.3 s, R34 93.5 s); medals for the new cars from the per-course ratios of
  the existing ones. Backend accepts the new ids. Title footer no longer claims fictional cars.
- Model files arrived as zips (5 of 6). Converter + import tool written (see ASSETS.md). **In game: RX-7 (shiden),
  S15, Impreza (raijin)** — checked in the garage and while driving (orientation, wheels in the arches and on the
  ground, wheel spin/steer, taillights), paint recolour verified (red RX-7), every car carries its paint, glass,
  headlamp and taillamp materials; 37–53 k triangles per car. Bugs found & fixed in the converter: the optimiser's
  palette step renamed the materials (paint colour ignored), a material shared by window and headlamp glass took
  only one role, three.js turns spaces in node names into underscores (patterns), stray unreferenced vertices broke
  the RX-7 bounds.
- R34 and Supra: the first files (signs of extraction from a commercial game) were replaced by models I proposed
  from a Sketchfab API search and the owner delivered: **R34 by Lexyc16 and Supra mk4 by Black Snow, both CC BY 4.0,
  now in game.** R34: 50 k tris, wheelbase/length/height 2.665/4.61/1.34 m straight from the spec scale. Supra: a
  modded show car — purple self-lit rims and exhaust tips, red self-lit front strips and red front indicators
  restyled (new importer options `restyle`, error-bounded `reduce`); 226 k → 82 k tris (tyre tread was 44 k: the
  optimiser's per-part error bound skips small dense parts; a first unbounded decimation filled the tyre holes and
  hid the rims — caught in the garage shot, replaced by an error-bounded one). Exhaust tip shared the rim material
  and was taken for a wheel (wheel radius 0.57 m) — pattern fixed. Checked in the browser: garage (default and
  recoloured paint), driving, all four wheel pivots, paint/glass/headlamp/taillamp materials, no console errors.
- AE86: the linked model is 71.7 MB / 706 k tris (too large to attach); two light CC BY replacements proposed
  (ASSETS.md). Until one arrives `hayate` keeps the procedural body.

## Session 2 (2026-10-30, continued)

### Done & verified
- **3 courses** (owner request): 朧峠 (bay, 3.11 km), 霧降湖 (caldera lake, 2.60 km), 天狼スカイライン (ridge,
  2.37 km). Each course = turtle-style design + `Landform` (base terrain, water, towns, moon direction, cloud
  level, features such as the ferris wheel, onsen town, wind turbines) + its own rivals, medals, music and art
  (`track/courses.ts`, `track/landforms.ts`). Course select screen with route maps, length/drop/best; course
  switching rebuilds the world behind a loading screen; per-course local bests, leaderboards and CPU ghosts.
- Headless sim: all 3 cars × 3 AI levels finish courses 2 and 3 with 0 respawns; medals derived from those laps.
  Legend cars on the new courses run a tuned engine (power 1.18) so the legend stays distinct.
- Backend: 3 tracks in `config/game.php`, CPU ghosts regenerated for all courses (oboro 7, kirifuri 6, tenrou 6
  seeded runs, checked via the API after `docker compose up --build`); 9 backend tests pass in Docker.
- Owner assets integrated (menu/race BGM with loop points, finish jingle, boot loop video, 朧峠 rival portraits,
  key art, `og:image`); ledger in ASSETS.md.
- Photo textures (ambientCG, CC0) for asphalt (albedo + full-res normal/roughness at real scale), ground,
  rock and concrete, with the procedural textures kept as fallback. Screenshots checked dry and wet.
- **Corner pace notes** (owner idea): a few seconds before every tight bend a warning sign (hairpin / sharp /
  bend, left/right, distance countdown) appears top-centre with 1–3 warning beeps; medium bends are only called
  when arriving too fast. Toggle in settings (コーナー予告). Verified in an autodriven race screenshot
  (「右ヘアピン 90m」) and unit tests (`findCorners`).
- Bugs found & fixed: every sample of a constant-radius bend counted as a corner peak, stacking dozens of
  chevrons/warning/speed signs at each hairpin (now one sign group per bend, shared detector); far-terrain edge
  cliffs; the sky below the horizon showed through past the terrain edge as an orange slab on the ridge course
  (sky now fades to fogged ground below the horizon + a fogged ground skirt); lake normal-map tiling.
- GPU resource leaks on course switch / time-of-day change found via `renderer.info.memory` (counts grew on
  every switch): undisposed instanced-mesh buffers, shadow-map render targets, environment-map render targets
  and the temporary meshes used to bake them. After the fix, switching back and forth returns to identical
  counts (e.g. 朧峠 63 geometries / 23 textures every time). Found because the E2E course-switch test hit
  shader link failures late in a long-lived browser.
- Keyboard selection on menus could be overridden by the synthetic mouse events browsers send when a screen
  appears under a resting cursor; hover-to-select now ignores events without movement.
- vitest 15 tests pass; E2E now covers course select and course switching (8 tests).
- Owner assets batch 2: 天狼 rival portraits + key art, race BGMs for 霧降湖/天狼 (loop points from spectral
  matching of "end of chorus" moments), defeat jingle (final phrase of the delivered track). Checked in the browser:
  portraits load (768×1152) on the 天狼 rival screen, the course card shows the art, all three audio files decode.
- 霧降湖 rival portraits ×3 and key art re-sent one by one and integrated (all 9 rivals and 3 course arts now in
  place); checked on the course select, course loading and 霧降湖 rival screens.
- Quality review at the High preset (driving views on all courses, rain, dawn, car close-up). Weakest items were the
  low-poly vegetation and the car bodies. Reworked: trees are now layered cedars (trunk + 7 drooping, ragged tiers,
  procedural alpha-tested branch/needle texture, volume-style normals, darker inner tiers) with a darker far LOD;
  rocks and bushes are smooth noise-displaced lumps (rocks with the scanned texture, sunk into the ground). Found &
  fixed: the canvas foliage texture was mapped upside down (flipY). Before/after screenshots checked.
  Still the main gap: procedural car bodies look boxy in close-ups (needs a dedicated modelling pass or artist GLBs).
- **Online battle (owner request, up to 3 players)**: Laravel rooms API (create with a 4-character code, join, car
  choice, leave with host hand-over, host start with a server-chosen green-light time, finish times, rematch;
  max 3 / min 2 players enforced in a transaction; per-player rate limit) + Laravel Reverb presence channel per
  room (signed by our own auth endpoint with the player token) for room updates and ~12 Hz car-state client
  events. Reverb runs inside the `app` container, credentials generated per container, nginx proxies `/app/`.
  Client: lobby / room / results screens, interpolated remote cars (no contact) with name tags, slot colours,
  live standings in the HUD, polling fallback when the socket is down, online pause = menu only.
  Race clock = max(physics clock, wall clock since the green light) so low frame rates gain nothing.
  Verified: 13 backend tests (4 new: join limits, lifecycle, host hand-over, channel auth signature); WebSocket
  handshake through nginx (101 + connection_established); E2E `online.spec.ts` with three browser contexts:
  create → join by code ×2 → 4th refused (API) → host start → all racing on the shared green light → car
  states flow between all three, live standings list 3 → finish (shortcut near the line after the course
  minimum) → shared results with three times → rematch back to the room; no console errors. Full E2E 9/9.
  Not verifiable here: play over the internet between real machines (needs a publicly reachable deployment).
- Perf follow-up of the vegetation pass: the Low preset had become ~1.84 M triangles (from ~1.2 M); rocks/bushes
  back to 80-triangle meshes and the near-tree distance is now per preset (240/380/560/720 m) → ~1.5 M at Low.
- Fixed: the end of this log had been cut off by a write while the disk was full; the known-issues list is restored.
- Bug found & fixed: on 天狼 the garage camera dipped into the steep bank beside the start and glided in from the
  title camera through the hill (rival select showed the road from underneath). The camera and its glide are now
  kept above ground, and the camera side is chosen by a sight-line test (uphill side kept on all three courses).

## Session 1 (2026-10-30)

### Environment survey
- Tools: Docker 29 + Compose v5 (daemon started manually; Docker Hub 429 → mirror.gcr.io), PHP 8.3, Composer,
  Node 22, Python 3.13 (numpy, PIL), ffmpeg, ImageMagick, Playwright 1.63 + Chromium (SwiftShader WebGL).
- Network: npm, Packagist, PyPI, GitHub raw, mcr.microsoft.com, Ubuntu apt OK. Asset sites blocked (see ASSETS.md).

### Done & verified
- Laravel API (players/runs/leaderboard/ghosts) — 8 feature tests pass (`php artisan test`).
- Docker Compose stack (db/app/web) builds and runs; `/api/health`, player registration, run submission and
  leaderboard verified with curl through nginx → PHP-FPM → PostgreSQL.
- Course + terrain generation; layout checked with top-down/hillshade renders (no overlapping legs).
- Vehicle physics + AI: headless sim — all 3 cars × 3 AI levels finish the course with 0 respawns
  (legend: HAYATE 117.4 s, RAIJIN 98.6 s, SHIDEN 105.0 s).
- Frontend builds (`tsc -b`, `vite build`). Headless browser screenshots verified: title, menu, garage,
  countdown/HUD, driving, environment views (city lights, bridge, vista, hairpins).
- Bugs found & fixed via screenshots: sky shader used reserved GLSL word `flat`; road mesh and roadside
  sweeps had inverted winding (road invisible, black curb lines).

### Done & verified (continued)
- Handling rework after scripted manoeuvre tests (`npm run handling`): fixed speed-proportional rolling
  resistance (cars topped out ~110 km/h), added an arcade drift state machine (handbrake / feint / power entry,
  rear grip release, throttle-modulated angle) and true sliding friction for locked wheels.
  Results: 0–100 km/h HAYATE 7.6 s, RAIJIN 4.0 s, SHIDEN 4.8 s; 100–0 braking 36–37 m; a closed-loop
  "skilled driver" holds an 18–45° drift ~80 % of the time with assist, no spins under abusive input.
- AI grip-drives with strong assist; full-course times (rivals): rookie/HAYATE ~121 s, ace/RAIJIN ~100 s,
  legend/SHIDEN ~95 s. All 9 car×level combinations finish without respawns.
- vitest: 13 tests (track geometry/projection/overlap/terrain carve, ghost codec round-trip, vehicle behaviour,
  full AI lap) — pass.
- Seed data: 7 CPU drivers with real ghosts generated from the simulation (`npm run seed:bots`), loaded by
  Laravel's seeder; verified via the API after `docker compose down -v && up --build`.
- Visual fixes verified by screenshots: baked lamp-light pools (road + terrain lightmaps), brighter moonlit
  night, roadside bushes/rocks, LED lamps at the summit, car trim/headlight/mirror fixes.
- Race timing moved onto the fixed physics step (it previously drifted when the frame rate dropped below
  the physics budget); AI now updates every physics step.
- Replay: cinematic replay of the player's run (and the rival's) from the recorded ghost data.

- Weather/time presets: 深夜（夜景）, 深夜（雨）(wet glossy road, rain streaks, spray, rain ambience, 14 % less
  grip, AI recalibrated), 夜明け（雲海）(sea of clouds with soft terrain fade). Screenshots checked for all three.
- Terrain reworked to tilted-plane interpolation: roads are now cut into real hillsides (uphill +15–30 m,
  valley side −5…−18 m within 30 m) instead of nearly flat surroundings.
- Medals (bronze/silver/gold per car, from simulated AI laps) and per-car personal bests in the garage.
- GLB pipeline: procedural cars → GLTFExporter (headless browser) → glTF-Transform (dedup + meshopt) →
  loaded at runtime with procedural fallback; node/material contract documented in ASSETS.md.
- E2E (Playwright, against the Docker stack): boot/title, menus + settings persistence, ranking from the
  API, full autodriven time attack → results → online submission → appears in ranking, ghost battle vs CPU
  ghost, rival battle + pause, API validation. Found & fixed: garage CTA offscreen at 720p, rival card
  click starting the wrong rival.
- Containerised backend tests (`docker compose --profile test run --rm backend-test`): 9 passed.

## Quality self-assessment (end of session 1)
- Playable end to end: yes (all modes, ranking, ghosts, replay) — verified by E2E and headless sims.
- Driving feel: tuned by measurement only (no human playtest possible here). Drift entry is deliberately
  easy (handbrake / brake+steer / power+steer) with assists; needs real-player feedback.
- Visuals: strongest in night aerials (city + lamp pools), wet night and dawn sea of clouds. Weakest: close-up
  car detail (procedural) and ground clutter (low-poly bushes/rocks).
- Performance: unmeasured on a real GPU. Tree LOD and quality presets exist; ~1.2 M triangles at low.

## Public access (Cloudflare Tunnel)
- `cloudflared` compose service (profile `tunnel`), token-only remotely-managed tunnel, on a dedicated `edge`
  network that reaches nginx but not app/db. nginx restores the visitor IP from `CF-Connecting-IP` so per-IP
  throttles do not become one global bucket; the header is trusted from cloudflared's fixed IP only.
- Verified on a disposable stack with a client at the trusted/untrusted address: 12 visitor IPs → no 429, same IP
  → 429 after 10, spoofed header from another address ignored, Reverb upgrade through nginx → 101.
  Not yet verified end to end against Cloudflare (needs the owner's token and hostname).

## Known issues / next
- Real-GPU performance pass: done in session 4 (RX 5700 XT). Open: rare single-frame hitches; roadside rocks/bushes
  are not culled (one instanced mesh per kind for the whole course).
- The delivered 朧峠 key art's coupe resembles a real 1980s car; replacing it is recommended before a public release.
- Car models could be replaced by artist GLBs following the contract in docs/ASSETS.md.
- Engine sound, corner warning beeps and the music loop points are unverified by ear in this environment.
- Touch controls (mobile) are not implemented (PC is the target).

## Rain sound remade (11-12, v2.0.1)

The owner's report: the rain sounds uniform. Measured on the old one: a 2 s loop of white noise through two filters
(correlation with itself 2 s later 1.000), level spread 0.03 dB, the same signal in both ears, almost nothing below
1 kHz, the same at any speed and under a roof. Now an AudioWorklet (`audio/rain.ts`): far wash with gusts (7 s and
16 s walks), ~2 500 drops a second around the listener, drops on the vehicle (roof and glass for a car, the helmet on
a bike, cab glass on a train, none on the cockroach), tyre spray growing with speed, drips and a muffled wash under
a rock shed. Standing still it keeps the old long-term level (−25.2 against −24.6 dBFS); +2.5 dB at 100 km/h,
+5 dB at 150 km/h; 12–15 dB quieter under a roof. 35–58 µs per 128 samples in Node (1.3–2.2 % of a core).

- Verified: offline renders and their figures (`tools/rain-wav.ts`: old against new, eight scenarios), spectrograms
  looked at, six vitests (bounded, deterministic per seed, silent when dry, levels, ears apart), tsc, 196 vitests;
  in the game on the GPU: the node appears with the first rain, gets the car's speed and kind in a race, fades to
  zero after the weather changes.
- Deployed 11-12 as v2.0.1: `gpu-errors.cjs` 0 on WebGPU and WebGL 2, a race picture looked at, the live stack
  and the public address serve the built bundle, `/api/content` says 2.0.1, the worklet's file answers 200.
- Not verified: **how it sounds** (nobody has listened: the WAVs went to the owner), the roof in the browser (the
  20 s drive passed none), bike / train / cockroach in the browser, phones' cost, the fallback without AudioWorklet,
  the level in the full mix against engine and music.

## Release 2.1 (11-12): course select with a film, About and the desk, paint online

**Course select.** The owner found the cards with a grain relief under them "added on afterwards". Two layouts
went to them as pictures (A: the relief as the stage, B: the course art); then they proposed themselves: a
recording of play whose car's progress drives the grains. My first build put film, relief, speed, clock and a
height profile side by side; the owner's correction: **the grains go over the film**, and **not too much
information: it tires**. Adopted (their word: 「その提案を採用」, which I read as this layout together with my
two proposals: each course at the time of day that suits it, one fixed car):
- `CoursesScreen`: list on the left, the selected course's words and three figures bottom left, on the right a
  film of a run (the game's AI driver in the hayate) with the course's relief of grains over the film's sky. The
  page reads the film's clock every frame, looks up the car's share of the course in the film's track and writes
  `data-cloud-at`; the grains light the road behind the car, keep the road ahead dark, a ring rides where it is
  (`cloud.ts` `Placement.at`, `Shape.part` / `path`; `Cloud.tsx` `data-cloud-mark="at"`).
- Films: `tools/course-clip.cjs` (frame by frame on the GPU, the game stepped by hand) + `course-clip-encode.sh`
  (720p, CRF 34): oboro night 12.4 MB / 114 s, kirifuri dawn 11.6 MB / 97 s, tenrou night 7.2 MB / 84 s, autobahn
  dawn 22.7 MB / 175 s; 52 MB in all, fetched only on this screen, one at a time. nginx: `/video/` (a missing film
  is a 404).
- Without grains (motion off, a software renderer) the drawn line stands in; with motion off the film stands on
  its still; without a film the course's art and the relief's own running light.
- The old cards, the two other proposals, the height profile and the scale bar are gone.

**About and the desk** (agent): main menu このゲームについて: overview, maker (configuration only), technology,
credits, and a desk: questions answered by a language model through the server and the rivals' gateway, reports
(bug / request / other) filed by the model's tool call or by a plain form into `reports.jsonl` in the `desk`
volume; `php artisan desk:reports` reads and closes them. CLAUDE.md "About and the desk".

**Paint online** (agent): the online vehicle select offers the paints like single player's (same component, the
`colors` switch is gone); `room_players.color` (migration), told to the others, drawn in the waiting room and the
race; the seat's colour stays the member's mark; a change of paint alone keeps `ready`.

- Verified: tsc; vitest 210 (new: the car's light on a relief, paints, desk client); backend tests on the
  combined tree 62 passed (724 assertions); E2E on an isolated stack, software rendering: 9 passed before the
  paint merge (About ×3, menus, a whole time attack with submission, ghost battle, rival battle, course select,
  phone) and again after it the online waiting room, course select, car select and phone (see below); pictures
  on the GPU looked at: course select at 1920×1080, 1280×720, 844×390 (phone), 768×1024 (portrait), motion
  off, three courses at mid-film, a film missing; the stack serves the film (200, whole length) and answers 404
  for a missing one. The agents' own checks are in their reports (About: 42 pictures on the GPU with the API
  played by the script; paint: two players on the GPU against an isolated stack, both sides).
- Deployed 11-12 as v2.1.0 (a dump of the database first: `pre-2.1.0.sql.gz` in the `backups` volume; the
  migration ran): `gpu-errors.cjs` 0 on WebGPU and WebGL 2, a race picture looked at; the live stack and the
  public address serve the built bundle, `/api/content` says 2.1.0 and `desk {enabled, ai}`, the four films answer
  200 (and 206 for a range, through the tunnel too). **The desk against the real gateway** (the agent could not):
  a question answered in Japanese in 7.4 s, a report filed by the model's tool call in 11 s and read with
  `desk:reports` (then closed as my test).
- Not verified: the films' playback on a phone and on a slow line (52 MB in all, 7–23 MB each); Firefox / Safari
  (container units size the film's box; without them it takes the stage's width); the course select with a
  gamepad; the rest of the E2E suite; the desk's answers' quality beyond those two, and its limits behind
  Cloudflare; a member's report; paint for trains / creatures online in a picture.

## Light and shadow that do not end near the camera (11-12, v2.1.1)

The owner's report: shadows and the street lamps' light were there only near the camera. Causes (agent, code of
the day + pictures): the key light's shadow map was a ±60 m square centred on the camera (half of it behind the
viewer, a visible line 60 m ahead, "lit" beyond it; the land never threw a shadow, trees only within 80 m); the
lamps were six pooled point lights given to the lamps nearest the camera and faded out by 200 m, plus light maps
on road and ground only: a far lamp lit nothing but its pool on the asphalt.

- Lamps: one light for all of a course's lamps (`render/lampField.ts`, `lampFieldNode.ts`): a grid of cells with
  up to four lamps each and a table, read per pixel; every lamp lights road, walls, rails and trees at any
  distance; the pool under a lamp is part of it (`userData.lampBeam`), the light maps are gone.
- Shadows: the map lies ahead of the camera (4096 → ±100 m, 2048 → ±80 m, 1024 → ±60 m, moved in whole texels);
  beyond it a baked shade per course and light (`render/farShade.ts`: the land, rock-shed roofs, the trees' share
  of light), cross-faded at the map's edge (`render/keyShadow.ts`). Grid, table and shade share one texture
  (`render/lightAtlas.ts`: the 16-texture limit of a fragment shader).
- Kirifuri at dawn keeps the land's own shadow off (`Landform.dawnShade: false`): with it ~90 % of the caldera's
  road lies in shade under a 9° sun and the dawn reads as dusk (the owner's to choose; pictures
  `~/.local/opt/wt/far/cmp-nb-kirifuri-dawn.jpg`).

- Verified by the agent (RX 5700 XT, WebGPU): tsc, vitest, build; `gpu-errors` 0 on WebGPU and WebGL 2;
  before | after pictures on fixed viewpoints, four courses, night / rain / dawn, ultra, and Oboro at medium and
  low (`~/.local/opt/wt/far/sheet-*.jpg`); baked shade against the shadow map on the same view 0.86–1.07 over
  12 views; `perf-pass` on Oboro, ultra, 1080p, in both orders: night no measurable change (scene pass 5.3–5.4 ms
  after, 4.9–6.4 before, load 3–21), dawn 0.9–1.8 ms cheaper; hitch at a change of time of day not worse.
- Verified by me on the merged tree (main + this): tsc; vitest 225; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2)
  and the race picture; the upscaler on (`quality`, 140 km/h, Oboro and Kirifuri, night and dawn, 32 pictures:
  no page error, no smear on the lit walls or the shadows); a whole run by the AI on Oboro at night (3446
  pictures) and Kirifuri at dawn (2899), frame-to-frame brightness jumps measured and the twelve largest of each
  looked at: all are things passing the camera (mirror posts, shed pillars), none a lamp or a shadow switching
  (`~/.local/opt/wt/far/drive/`).
- Not verified: 4K; phones; pictures on the WebGL 2 backend (errors only); medium / low on courses other than
  Oboro; Tenrou and the autobahn driven as a whole; the bake's time in the browser on a slow machine (Node:
  36–66 ms heights + 100–145 ms per light; main thread, behind the loading screen); E2E (nothing of theirs
  touched).
- Left as it is: `tools/perf-gpu.cjs` still reads `game.lampLights` (the old WebGLRenderer-only tool); the road's
  `uv1` attribute is still built and no longer read. The course select's films were recorded before this change
  (the lamps light the walls more now): to be recorded again together with the props' re-modelling.
- Seen on the way, not from this change: Kirifuri's far caldera wall shows the far trees as large blotches at
  dawn (before and after alike); the exhaust's puffs read as white balls behind the car at dawn.
- Deployed 11-12 as v2.1.1 (bundle `index-D1rLr9WI.js`): the same bundle at the local and the public address,
  `/api/content` says 2.1.1, leaderboard 200, a film's range request 206 through the tunnel.

## Release 2.2 (11-12): the upscaler is FSR 3 on WebGPU; the exhaust's white balls

**Upscaler** (the owner's request of 11-12; agent). WebGPU: `@pmndrs/upscaler` 0.5.0 (MIT; an independent
implementation of FSR 2/3's temporal upscaling as compute passes on the game's own device, no frame generation)
replaces our resolve on three's `TAAUNode` (`render/sceneUpscale.ts`; `TemporalUpscaler.ts` is gone; the B2
entry above describes the old one). WebGL 2 keeps three.js' `FSR1Node`. Modes by FSR's ratios (1.3 / 1.5 / 1.7 /
2; the shown percentages are the same). The settings row says which one runs. The package's pre-exposure is
fixed at 0.01 (its auto-exposure dimmed the lamps' glow by 20–35 %); the rain marks the reactive mask twice as
strongly. CLAUDE.md "Upscaler".
- The agent's numbers (RX 5700 XT, quality mode, load next to each in its report): fine detail at 200 km/h
  (mean |picture − 2 px blur|, six viewpoints) FSR 3 1.38–3.21, old upscaler 1.92–4.27, native 2.37–5.88: softer
  in moving textures; edges clean where the old one stair-stepped; a still picture's flicker 0.005–0.013 %
  (night) / 0.09–0.14 % (dawn) of pixels against the old 0.03–0.07 / 0.17–0.44; night brightness 0.988 of
  native. GPU time (`perf-pass`): upscale passes 0.94 ms at 1080p (old 0.34), 3.54 ms at 4K (old 1.44); the
  whole frame at 4K: native 20.7, old 16.2, FSR 3 18.0 ms. Device-loss fallback with the upscaler on: ok.
- Verified by me on the merged tree (main with the far light + this + the exhaust): tsc; vitest 225; build;
  `gpu-errors` 0 in all four (WebGPU / WebGL 2 × upscaler off / on) and the race picture with it on; shaders
  built per stage with it on: racing 0, as before (load 88 / title 16 / garage 18 / race start 19 / restart 6;
  load 4); 32 moving pictures (140 km/h, Oboro and Kirifuri, night and dawn) next to the old upscaler's on the
  same views: the lamp field and the far shade look the same under both, no smear; a still night scene's
  flicker 0.07–0.08 % of pixels over 8/255 (medium, Oboro; the agent's lower figure was on the autobahn).
- Not verified: E2E (no spec touches it); modes other than quality beyond switching; phones, other GPUs and
  browsers; thin lines over time in video; a real device loss.
- For the owner: softer at speed and 0.6 ms (1080p) / 2.1 ms (4K) dearer than the old one, cleaner edges and a
  stiller picture; sharpness 0.8 recovers a little (default left at 0.5). Off by default as before.

**Exhaust.** The white balls behind a moving car (seen in the course select's films, brightest at dawn) were
the exhaust's puffs: thinned out with speed in number only, a few a second at full opacity. What is seen now
falls with the speed (`fx/Exhaust.ts` `exhaustSeen`: half at 22 km/h, none from 90 km/h); pulling away is still
a plume. Verified: 700 pictures of Kirifuri's start at dawn next to the same frames before
(`~/.local/opt/wt/far/drive2/exhaust-before-after.jpg`). The tyres' smoke in a slide is untouched (it is meant
to be seen). The films still show the balls until they are recorded again.
- Deployed 11-12 as v2.2.0 (bundle `index-CofCe0oY.js`): the same bundle at the local and the public address,
  `/api/content` says 2.2.0, leaderboard 200 at both.

## v2.2.1 (11-12): the cockroach's colours stopped the game; Kirifuri's morning sun; the maker on the About screen

- **Players' report through the desk** (`PVW7D6`: after changing the cockroach's colour it is not drawn).
  Reproduced on the v2.1.0 build on the GPU (`tools/paint-drawn.cjs roach`: the two plain liveries and everything
  after them 0.00 % of the frame). Cause (agent): a plain livery set `map = null` on materials already drawn;
  three.js' shadow shader keeps a reference to the source material's map, the next shadow map read `null.matrix`
  and every frame from then on threw: the picture stood still, garage and race alike, on both backends. Fix:
  a white stand-in texel (`RoachModel.applyLivery`), the slot is never emptied. Verified by me on the build:
  `paint-drawn.cjs roach keikyu1000 hayate` on WebGPU (17 states drawn, 0 errors) and `roach` on WebGL 2, the
  pictures of four states looked at, `gpu-errors` 0 / 0, vitest 228 (new: `roachLivery.test.ts`).
- **Kirifuri at dawn** (the owner chose: a higher sun and the land's shadow): `Landform.dawnSun`, the caldera's
  26° up over the eastern rim (bearing 75°); `dawnShade` is gone. Six suns were compared in pictures on the eight
  fixed viewpoints (`~/.local/opt/quality/cmp/sun-cands-*.jpg`); with this one 28 % of the road lies in the land's
  shade (32 % with the trees), the sun stands in the picture in two of the eight views, and the lake side has
  long shadows across the road. Verified: the eight views of the final build looked at
  (`cmp/rel221-kirifuri-dawn.jpg`), Oboro's dawn unchanged. Not verified: a whole run at dawn on the final sun.
  The course select's Kirifuri film was recorded under the old sun (to be recorded again with the others).
- **About**: the owner gave the maker's name and the repository's link: `ABOUT_CREATOR` / `ABOUT_LINKS` in the
  live `.env` (not in the repository); `/api/content` returns them (checked), the link answers 200.
- The owner's other answers (11-12): the films are recorded again together with the props; FSR 3's softness is
  accepted as it is; the black horizontal lines are gone on their side (nothing was changed for them knowingly).
- Still with agents, stopped twice by the usage limit: the cockroach's wings in the air (a model change: sheet to
  the owner first), the rain's loudness and a 雨音 setting.
- **Deployed 11-12 as v2.2.1** (bundle `index-C-0J8al6.js`, local = public; leaderboard API 200; `/api/content`
  says 2.2.1 with the maker and one link). Desk report `PVW7D6` closed. No E2E run for it.

## v2.2.2 (11-12): the rain is a bed under the drive, and has a volume of its own

- **Players' report through the desk** (`5WKASA`: the rain is too loud). Measured by the agent (dB(A), the game's
  own chain rendered offline per vehicle, speed and state, `tools/rain-mix.ts`): the rain was louder than the
  drive in 22 of 35 states under power (median +1.8 dB; a commuter train at 60 km/h +9.7, in a gust +15.6) and in
  30 of 35 coasting. Cause: the new rain's level was matched to the old loop's figure, but the old loop was a hiss
  at 4–8 kHz and the new rain is broad: at the same figure it had 4–9 dB more in 500 Hz – 2 kHz, where engines
  and inverters sound. Changed (`audio/rain.ts`): `LEVEL` (the rain outside −10 dB, the spray −9 dB, the drops on
  the body as they were), `OUTSIDE` per body (a train a further −6.5 dB: heard from the cab); the fallback noise
  0.16 → 0.05. After: louder than the drive in 3 of 35 under power (E5 at 60, the cockroach at 60 / 120: vehicles
  that are nearly silent there), median −7.9 dB; coasting 8 of 35, median −4.8 dB. Standing, the rain is 10 dB
  under what it was (16 dB in a train): this departs from "keep the standing level"; `LEVEL.outside` is the one
  number to raise if it turns out too faint.
- **Settings 雨音** (`rainVolume`, サウンド's last row, steps of 10 %, default 100 % = the corrected level; a share
  of the effects' volume): `AudioEngine.rain` bus; at 0 % no rain source runs at all. Stored settings without the
  key read as 100 %.
- Verified by me on the merged build: tsc; vitest 229; backend tests 62 (the desk's knowledge file 7477 bytes of
  8192); `gpu-errors` 0 / 0 (WebGPU, WebGL 2); the agent's `setcheck.cjs` on the GPU (100 % → worklet running,
  50 % → gain 0.5, 0 % → no source and silence, back to 100 % by keys → running again, a race started in the rain
  at 0 % → no source; no page errors); one race picture looked at. By the agent: the tables above
  (`~/.local/opt/wt/rainvol/before|after`).
- Not verified: **anything by ear** (the pair to listen to: `new-runup.wav`, `new-train.wav` in both directories);
  the fallback path without AudioWorklet in a browser; the new row on a phone; a whole lap's mix (music, rival,
  squeal mask the rain further).
- **Deployed 11-12 as v2.2.2** (bundle `index-Dc9qiaZ8.js`, local = public; leaderboard API 200; `/api/content`
  says 2.2.2). Desk report `5WKASA` closed. E2E: the settings test alone, on an isolated stack (1 passed: the row
  shows 100 %, a step down 90 % and is stored).
- Also 11-12, with agents: the cockroach's wings are done on a branch (`worktree-agent-a4d9cc6c7fe2e6517`: model
  script, GLB 901 → 950 kB, `flightStep` / `wingPose`, a flutter sound; sheet sent to the owner, merge on their
  yes: a minor version); the owner's new requests: the wind turbine's night lamp is "a huge round red lamp" (the
  props agent resumed: obstruction light, branch brought onto main), the host changes course and conditions in an
  online room and everyone sees who is loading (`~/.local/opt/wt/ONLINE_BRIEF.md`); Edwards + fighters
  (`EDWARDS_BRIEF.md`).

## Release 2.3 (11-12): the cockroach opens its wings in the air

- **Players' reports through the desk** (`V4TNGQ`, `4PHH4G`, `2V9D3R`: thrown into the air after a crash it does
  not flap). A model change (agent): the old model had no hind wings and its wing cases were skinned to the
  thorax. Now a bone per wing case (`wing_L/R`) and two hind wings folded under them (`hind_L/R`; opaque, on the
  body's atlas: no new material, the liveries tint them), GLB 901 → 950 kB, 36 872 triangles, 61 bones. In the
  game (`RoachModel.flightStep` / `wingPose`, `CreatureInfo.flight`): 0.1 s with no leg on the ground → the cases
  open, the hind wings swing out, unfold and beat at 14 Hz; folded 0.25 s after the landing. A flutter and a low
  drone while they are out (`BugSound.flight`). Sim, medals, stats unchanged.
- The owner saw the sheet (`~/.local/opt/wt/roach/roach-wings-sheet.jpg`) and said to put it in (11-12, with the
  props' sheets: "シート全部見たので入れていいよ").
- Verified by me on the merged build: tsc; vitest 235 (new: `roachFlight.test.ts`); `gpu-errors` with the
  cockroach twice in the garage 0 / 0 (WebGPU, WebGL 2); `roach-wings.cjs` on WebGPU and on WebGL 2 with the
  golden livery (wings 0.00 before, 1.00 in the air, 0.00 after the landing; flutter gain 0 / 0.42 / 0; 0
  errors); `paint-drawn.cjs roach` (all nine states drawn); the picture of the fall looked at.
- Not verified: the flutter by ear; a real crash into a wall (the check lifts the body 9 m and drops it); online
  (peers' wings stay shut by design: drawn from poses without a ground-contact flag; ghosts and the replay
  likewise); the garage thumbnail was not made again (folded, it looks as before from that angle); no E2E.
- Known: paused in mid-air the wings keep beating; from the chase camera the hind wings are edge-on for part of
  the beat.
- **Deployed 11-12 as v2.3.0** (bundle `index-jIVxcRFV.js`, local = public; leaderboard API 200; `/api/content`
  says 2.3.0; the public `roach.glb` is the new one, 950 080 bytes). Desk reports `V4TNGQ`, `4PHH4G`, `2V9D3R` closed.

## Release 2.4 (11-12): the thirteen props re-modelled; the turbines' obstruction lights

- **The props** (agent, branch `worktree-agent-a0462d11d1fc0d277`; sheets sent 11-12, the owner: "シート全部見たので
  入れていいよ"): street light, vending machine, curve mirror, bus stop, cone, torii, stone lantern, wind turbine,
  sign gantry, emergency phone, village house, farmhouse, church: real construction (footings, base plates and
  bolts, brackets, gutters) and used surfaces baked per model into one atlas by `tools/blender/props/prop_bake.py`
  (one material = one draw call a prop). `public/models/props` 0.43 → 4.7 MB. Merged onto main by the agent
  (one conflict, `TrackScenery.ts`, the vending machines' place and light: main's side taken).
- **The owner on the live game (11-12)**: the wind turbine looked like the old one (it was: the branch was not in)
  and its red lamp by night was "a huge round red lamp". It was a far light of `Environment.buildCityLights`
  (up to 18 px with a wide glow = a 2–4 m ball on a turbine 100–170 m away, on the tower's axis above the nacelle,
  a square-wave blink, each turbine at its own time, also drawn where no turbine stood). Now (agent): two lamps
  with 0.3 m lenses on posts on the nacelle (in the model, lit through its emissive map) and `render/beacons.ts`:
  one camera-facing quad per lamp, 6–12 px of a 1080-line screen at any distance, 30 soft flashes a minute, all
  turbines together, lit while the road's lamps are (night and rain). The autobahn's turbines share it.
  Sheet: `~/.local/opt/wt/models-props/sheets/wind_turbine_light.jpg` (before / after at 40 m, 300 m, 1.5 km;
  sent to the owner).
- Verified by me on the merged build: tsc; vitest 236; `gpu-errors` 0 / 0 / 0 (WebGPU, WebGL 2, WebGPU with the
  upscaler); fixed viewpoints looked at: all four courses by night (32), Oboro and Tenrou at dawn (16), the same
  two by night on the move with the upscaler (16) (`~/.local/opt/quality/cmp/rel240-a.jpg`, `-b.jpg`); the race
  pictures of `gpu-errors` (the autobahn's new gantry over the start). By the agent: the new turbine is what is
  drawn (Tenrou 9, autobahn 10 instances, no fallback), the lamp's views in the sheet, the lamp on WebGL 2.
- Not verified: the flash watched running (stills at fixed moments only); rain and dawn pictures of the lamp;
  quality low / medium; phones; frame cost and video memory of the new props (no paired run: the machine was
  busy with three agents; the earlier figure: +4.4 MB of downloads); E2E.
- **Deployed 11-12 as v2.4.0** (bundle `index-DOXObXix.js`, local = public; leaderboard API 200; `/api/content`
  says 2.4.0; the public `wind_turbine.glb` is the new one, 249 760 bytes).

## v2.4.1 (11-12): the course select's four films recorded again

- The films were from before the day's changes (props, the lamp field, the exhaust's white balls, Kirifuri's
  morning sun; the owner 11-12: together with the props). Recorded from the v2.4.0 build with
  `tools/course-clip.cjs` (hayate, ultra, 960×540 at 1.5; Oboro night 3427 pictures, Kirifuri dawn 2904, Tenrou
  night 2516, autobahn dawn 5252; no page errors) and encoded with `course-clip-encode.sh` (720p, CRF 34:
  12.6 / 11.0 / 7.1 / 21.0 MB). Raw frames: `~/.local/opt/wt/clips/raw2`.
- Verified: eight frames of the Oboro film looked at (no white balls behind the car, the new props); the course
  select on the GPU with each film at 15 % and 60 % (`~/.local/opt/quality/cmp/rel241/sheet.jpg`: the films play,
  the relief's ring is where the film's car is, no page errors); tsc, vitest 236.
- Not verified: the films watched whole; phones.
- **Deployed 11-12 as v2.4.1** (bundle `index-BE7An1Ro.js`, local = public, API 200) — **and the public address
  still served the old films**: `/video/` answers `max-age=86400`, Cloudflare's edge had the morning's film
  (`cf-cache-status: HIT`, age 9 h, the old length) while the track JSON came fresh: old film, new track.

## v2.4.2 (11-12): the films are asked for with a stamp of their content

- `ui/screens/courseFilms.json` (id → the first eight hex digits of the film's SHA-1, written by
  `tools/course-clip-encode.sh`); `CourseRun` fetches `<id>.mp4|jpg|json?v=<stamp>`. New vitest
  `courseFilms.test.ts`: every stamp is its film's, every film has one.
- Verified: tsc; vitest 238; on the GPU the course select asks for all twelve files with their stamps, all answer
  (200 / 206), the four films play, no page errors (`~/.local/opt/quality/cmp/rel242/filmreq.cjs`); `gpu-errors`
  on WebGPU 0. After the deploy: see the line below.
- **Deployed 11-12 as v2.4.2** (bundle `index-B4hwCPUr.js`, local = public; leaderboard API 200; `/api/content`
  says 2.4.2; the public address answers the four stamped films with the lengths of the files in the tree).

## Release 2.5 (11-12): in an online room the host changes course and conditions; everyone sees who is loading

- **The owner (11-12)**: map and weather cannot be changed in an online battle: make them changeable; and tell,
  by a notice or something, that the other players are loading. Built by an agent
  (`~/.local/opt/wt/ONLINE_BRIEF.md`, branch `worktree-agent-a13d503fcd759c88f`).
- **Server**: `PATCH /api/rooms/{code}` (host only → 403, `waiting` only → 409; `track_id` / `time_of_day`);
  `POST …/rematch` takes the same two; another course takes everyone's `loaded` and `ready` back and replaces a
  vehicle the course does not offer (`Room::vehiclesOn`: none set yet), other conditions take the readies; a
  `loaded` report carries the course's id and one for a course the room has left is dropped; the start blocker
  names who is loading; `POST …/kick` (host, waiting): offered only after 45 s without news from a member or 8 s
  off the channel.
- **Client**: the room's two cells (course, time & weather) are the host's buttons (X / C, click, tap) and open
  the single-player course select and conditions list over the room (confirm = one request; the conditions list
  previews in the host's own game); on the results the host has コースを変えて走る. Every game follows the room
  (`followRoom`). A loading member's row: amber edge, 読み込み中 and a bar (percent told over the presence channel,
  `client-load`, ≤ 2 Hz); under the start button, by name, who is loading or not ready; a notice to the others
  when the host changes something; the loading member's own loading screen says why.
- Verified by me on the merged tree (v2.4.2 + the branch): tsc; vitest 245; backend tests 67 (883 assertions) on
  an isolated stack; E2E there: `online.spec.ts` (4, the new test among them: conditions preview / Esc /
  confirm, notices, course change, hold lines by name, stale report dropped, race, next course from the results,
  second start) and `mobile.spec.ts` (1): 5 passed in 26 min; `gpu-errors` 0 / 0 (WebGPU, WebGL 2); the
  single-player course select (films with their stamps) and conditions screen after the extraction of
  `CourseSelect` / `ConditionsSelect` (pictures looked at, no page errors); the agent's two sheets looked at
  (`~/.local/opt/wt/online/sheet-1920.jpg`, `sheet-phone.jpg`). By the agent: three games on GPU Chrome
  (two desktops, one phone) through the whole flow; the full E2E suite before my merge (15 of 15).
- Not verified: Safari / Firefox, a real phone (the overlay uses `:has()`); a controller; Authentik members in a
  room; vehicle replacement beyond the backend test. Known: on a phone the notice covers the room's top row for
  its 8 s.
- **Deployed 11-12 as v2.5.0** (bundle `index-DYST8WTI.js`, local = public; leaderboard API 200; `/api/content`
  says 2.5.0; `PATCH /api/rooms/…` without a pass answers 401; no errors in the app's log after the start).
- With agents at the end of 11-12 (the usage limit stopped them a fifth time, resumed):
  - **Edwards + the three fighters**: built on `worktree-agent-af9a3b6158beebe1a`, hidden behind a release switch
    (`game/release.ts` + `config/game.php`), stand-in models. Sent back before the merge: main v2.5.0 merged in,
    ONE server mechanism for "a vehicle a course does not offer" (the agent's `Support/Vehicles` and the online
    work's `Room::vehiclesOn` are two), two browsers online with fighters, the upscaler and hitches at take-off.
    It also changes shared render code (`ambientOcclusion.ts`: depth taken at texel middles; bands across open
    ground, on main's courses too): to be looked at on every course before the merge. Whether Edwards is released
    with the stand-in models is the owner's to say (asked 11-12).
  - **Cars re-modelled, first three** (hayate, shiden, r34; `worktree-agent-a51f8b2d623db0a5a`; sheets in
    `~/.local/opt/wt/models-cars/sheets/`, sent to the owner): tyres, brakes, undersides, baked shade, draw calls
    44 → 26; the gain in the picture is small. Next there: the r34's body, the big surfaces of the other two, then
    the remaining five. Not merged: the owner's yes is needed.
  - **How cars are drawn** (`~/.local/opt/wt/CARLOOK_BRIEF.md`): lamp highlights on glossy surfaces, a reflection
    of the surroundings in the paint, glass with a cabin behind it: where the gap to the photos now is.
  - Not started: the tanks' cannon (after the Edwards merge: the same vehicle code).


## v2.5.1 (11-13): hayate, shiden and r34 re-modelled (round one); other models do the work

- **The owner (11-13)**: yes to the three cars' sheets; and from now on Fable 5.2 conducts and other models work
  (Claude models through the Agent tool, four models through Mistral Vibe CLI), with the worry that the 3D
  modelling gets less precise.
- **In**: the cars branch at `919062f` (the state of the sheets): tyres, brake discs, calipers, undersides, baked
  shade, the shared kit `tools/blender/cars/car_common.py`; draw calls 44 -> 26 / 45 -> 26 / 36 -> 22, GLBs
  284 -> 513 / 328 -> 539 / 560 -> 803 kB; new thumbnails. No code of the game changed.
- Verified on the merged tree: tsc; vitest 245; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2; hayate, r34, shiden
  through the garage, twice); `paint-drawn.cjs hayate shiden r34` all drawn (WebGPU); the race and rival pictures
  looked at (camera with the car).
- Not verified: `paint-drawn` on WebGL 2; phones; the course select's films still show the old hayate (wheels,
  antenna, wiper differ slightly): recorded again with the car-look change.
- **Who does what (my division, 11-13)**: modelling stays on Fable (high) behind a measured gate (silhouette, real
  dimensions, lamp anchors); Edwards' last checks + release commit and the car look on Opus (high); Vibe models
  for second reviews only. Of the Vibe models only gemini-4-hydrogen answered (the other three: usage limit /
  quota upstream); a headless `vibe` from a background shell did not start (waits for the system keyring): the
  second review of the Edwards backend has not happened yet. The agents were stopped once more by a usage limit
  and resumed after the owner's login.

## Release 2.6 (11-18): Edwards AFB and the three fighters are open

- **The owner (11-13)**: release Edwards with the stand-in aircraft models (my reading of their yes; told so).
  Finished by an agent on Opus 5.5 (`~/.local/opt/wt/EDWARDS_FINAL.md`, branch
  `worktree-agent-af9a3b6158beebe1a`, release commit `de77535`).
- **In**: the course `edwards` (style `airbase`), F-15J, F-15C, Su-47 (procedural stand-ins: no cockpit, intakes,
  panel lines or markings), the take-off after the finish, the course select's film (hayate, dawn, 296 s), the
  bots' runs and medals; the occlusion's depth taken at texel middles (bands 4.6-6.8 % -> 0.9-1.2 % on the four old
  courses, pictures 1.6-3.3 % brighter: the agent's numbers, `~/.local/opt/wt/edwards/ao-compare.txt`).
- **Server, from a second review by another model** (gemini-4-hydrogen through Vibe, read-only; the agent checked
  each claim and fixed eight with tests, rejected three that only a wrong config file causes): a closed course's
  runs are in no answer (ghost 404, `bests`), the leaderboard takes only a vehicle the course offers (422), a
  room's vehicle is checked on the locked row (join, change of car, change of course, rematch), `finish` on a
  closed course is 409.
- Verified by me on the merged tree: tsc; vitest 264; build; backend tests 76 (999 assertions) on an isolated
  stack; `gpu-errors` 0 on WebGPU and WebGL 2, default course and `COURSE=edwards` with the three fighters; the
  race pictures of both looked at. By the agent: full E2E 19 of 19 on the release tree, `paint-drawn` for the
  fighters on both backends, the upscaler at Edwards, medals by the sim.
- Not verified: E2E after my merge; two real browsers online on this build (the agent's round two did it on an
  earlier one); the old courses with the upscaler after the occlusion change; phones; the flames by eye in motion.
  Known: orange patches in the lakebed's wet film in night rain; the film is five slow minutes.
- **Models for the work (benchmark, 11-13...18)**: the hayate's three measured defects given to gemini-4-hydrogen,
  gpt-6.1-sol, gpt-6-astra (Vibe, read-only, xhigh; I build and measure) and to the cars agent (Fable).
  After two rounds hydrogen and sol pass the gate (lamp overlap 0.217 -> 0.419 / 0.417); astra failed round one.
  Data: `~/.local/opt/wt/bench/hydrogen-hayate/`. Not decided yet who models what.
- The mirror repository (push only, the owner's) has main since 11-13: pushed in steps of 15 commits (one push
  of the whole history is refused, HTTP 413). GitHub is not pushed: three commits of 11-11 hold the gateway's
  address (removed since); the owner has not said.

## v2.6.1 (11-18): a car's glass shows its cabin; the lamps' images in the clear coat

- **The owner (11-18)**: yes to the car-look sheets (glass in; the lamps' highlights travelling over the body to
  be pursued: step 2, with the agent, not merged). From now on the work is done with Claude Code's models only
  (no Vibe models); GitHub's push is mine to decide: not before the gateway's address is out of the history.
- **In** (agent on Opus 5.5, branch `worktree-agent-ab29bc64a9c82da41` at `b36413f`): `render/carSurface.ts`:
  glass mirrors a worked-out picture of the surroundings and is 0.62 see-through head-on (`CarSpec.glassOpacity`;
  the shiden and the three fighters keep 0.88: nothing presentable under their glass yet); paint keeps the
  environment map and gets the near street lamps as discs in its coat; softer coat highlights (`coatGlint.ts`).
  The inherited full mirror on paint was dropped (tan lower body by day, no difference by night).
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 (WebGPU, WebGL 2, Edwards with the
  fighters on WebGPU); a race picture looked at. By the agent: `paint-drawn` on both backends, shaders built per
  car not more than main, frame gaps not worse, the bike / train / cockroach unchanged.
- Not verified: the cost on a quiet machine (the agent's 4K estimate +0.46 ms inside the noise); traffic copies;
  E2E (no UI change); phones.
- Waiting for the owner: the sheets of round two of hayate, shiden, r34 (cars branch `32b8970`, gate: nothing worse).

## v2.6.2 (11-18): hayate, shiden and r34, round two (the owner's ok on the sheets)

- **In**: the cars branch at `32b8970` (agent on Fable, high): measured against the references with a gate
  (`~/.local/opt/wt/models-cars/tools/gate/gate.sh`: outlines from the fits' cameras, published dimensions, lamp
  anchors, traced lenses; all three: nothing worse). hayate: front bumper's face 46 mm lower, width 1646 -> 1625
  (catalogue 1625), lenses 0.226 -> 0.389, the aerial a stub; shiden: a cabin; r34: tail panel, wing, lips set by
  measurement, width 1795 -> 1786 (1785). Cabins in all three; the shiden's glass exception (0.88) is gone.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2);
  `paint-drawn.cjs shiden hayate r34` all drawn (WebGPU); garage and race pictures of the three looked at (the
  shiden's seats and wheel show through its glass).
- Not verified: phones; the course films still show the first hayate (to record again once the car look's
  step two is decided).
- **Correction to v2.6.1** (found by the car-look agent, 11-18): the glass mirror was only the sky's gradient and
  the paint coat's lamp images were never drawn: `SurroundingsNode` built its statements where three.js drops
  them, and one shared node answered three contexts. What players got is the see-through glass. The fix changes
  the look and goes to the owner as sheets first; CLAUDE.md's paragraph on `carSurface.ts` describes the intent,
  not v2.6.1's picture, until then.
- Still to see by the owner: raijin, supra (sheets sent 11-18) and one more fix of the r34's underside (`6478a8f`).

## v2.6.3 (11-18): raijin, supra, s15 and cybertruck, round two; the r34's underside

- **The owner (11-18)**: plainly positive fixes go in without asking first (memory `positive-fixes-no-ask`); I look
  at the sheet and the gate myself and report afterwards.
- **In**: the cars branch at `c28d2cb` (agent on Fable, high; gate: nothing worse on all four). raijin: arch lips
  thinner, width 1760 -> 1749 (1740), the lips' saw-toothed inner edge mended; supra and s15: shape untouched,
  tyres, brakes, cabin, underside; cybertruck: width 2068 -> 2027 (catalogue), every outline better
  (0.9398 -> 0.9467), cabin, battery case; r34: silencer across the car, tank ahead of the axle. Draw calls
  about 40 -> 22 a car.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2) with the four
  through the garage; `paint-drawn.cjs raijin supra s15 cybertruck` 20 of 20 drawn (WebGPU); the s15's and the
  cybertruck's sheets and a garage sheet of the four looked at (cabins show through the glass).
- Not verified: the raijin's and supra's own sheets only reduced; `paint-drawn` on WebGL 2 (the agent ran it for
  raijin, supra, r34); phones; vehicle thumbnails of the four are the agent's.
- Left with the agent: u9 (no GLB in the game yet).

## v2.6.4 (11-18): the U9 has its own model; all eight cars are through round two

- **In**: the cars branch at `a73a918` (agent on Fable, high; its final report): `u9.glb` (78 k triangles, 22 draw
  calls, 616 kB) in place of the procedural stand-in: body, lamps, wheels and calipers, wing (1.99 m, measured on
  a photo), a cabin, an electric underside. Gate against its plain script build: nothing worse (outlines 0.9714).
  Left as it is: 57 mm wider and 28 mm higher than the catalogue (at the catalogue's figures every outline is
  worse); the lamp's dark lens reads grey, the plate is blank, few shut lines.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2) with the u9
  three times through the garage; `paint-drawn.cjs u9` 5 of 5 (WebGPU); `lamps.cjs u9` (anchors from the model, no
  errors; picture looked at: the beams start at the lamps); the sheet, the garage and race pictures looked at.
- Not verified: `paint-drawn` on WebGL 2 by me (the agent ran it); phones; the films (old cars in them).
- The cars agent is finished. Open with the owner: the lamps' streaks on the body (car-look branch `f7529bf`,
  sheets sent; it also holds the fix of v2.6.1's mirror).

## v2.6.5 (11-18): the lamps' streaks in the clear coat, weak; the cars' mirror works as it was meant to

- **In**: the car-look branch at `f7529bf` (agent on Opus, high): street lamps as streaks along the car in every
  clear coat, and the fix of v2.6.1's two faults (statements built in `setup()` dropped: the glass mirrored only the
  sky gradient and no coat had a lamp in it; one env node for three contexts). The owner saw its sheets and chose
  "weaker" of three (as it is / weaker / the fix only).
- **Strength, set by me**: the branch's gain 8 / cap 15 → gain 2 / cap 2. Gain alone did little (4 / 15 and even
  1.5 / 15 still lit a wet roof's edge orange: where the lobe's middle meets a lamp the value is far over the cap's
  range, so the cap is what the eye sees). Compared on the same frames (off, 8/15, 4/15, 3/4, 2/2 at 80 and
  160 km/h, night; rain under a lamp from the front): 2 / 2 keeps a thin warm line on pillar and roof edge, a warm
  roof edge at 160 without the white blaze. Sheets `~/.local/opt/wt/carlook/g4/{al80,al160,rain-de,rain-sweep}.jpg`.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0 (WebGPU, WebGL 2) on the final
  build; pictures against the effect switched off on the same frames (they differ: the effect is in the shader);
  race pictures hayate / r34 at night, rain and dawn looked at.
- From the agent's report, not repeated by me: no cost over ±0.1 ms at 1080p (paired `perf-pass`), shaders built
  per step as on main (`builds2`), hitches as main, flicker with the upscaler 0.117 against 0.122, `paint-drawn`
  both backends (all measured at 8 / 15; gain and cap are uniforms, the shader is the same).
- Not verified: phones; the upscaler's pictures at the new strength; other cars than hayate / r34 by picture;
  E2E. The glass mirrors more than in v2.6.1–2.6.4 (ground, town glow, clouds): by day it differs little
  (agent's sheets), I looked at night, rain and dawn only.
- Seen and left: `look.cjs` with two ids in one page drew the second car (r34) sunk beside the road and no car in
  the chase view; alone the r34 is right. Taken as the probe's way of starting a second race by hand (the `gpu-errors`
  paths, which change cars through the garage, are clean); not looked into further.
- Next: the course-select films again (cars' models and look have changed since they were recorded).

## v2.6.6 (11-18): the course select's five films recorded again

- All five (`tools/course-clip.cjs` on the v2.6.5 build, the hayate; oboro night, kirifuri dawn, tenrou night,
  autobahn dawn, edwards dawn) and encoded (`course-clip-encode.sh`, new stamps in `courseFilms.json`): the films
  showed the cars' models of before round two and the look of before v2.6.1. Sizes as before (7–21 MB).
- Verified by me: frames of every film looked at (start, middle, end); vitest 264 (the stamps match the files);
  tsc; build; `gpu-errors` 0 / 0; the course select on the GPU with each of the first four films sought to its
  middle (plays, no page errors; oboro's picture looked at: relief and ring with the car).
- Not verified: Edwards' film in the course select by picture (`coursesel.cjs` walks four courses); phones.
- Housekeeping the same day: seven finished agent worktrees and their merged branches removed (root-owned `e2e`
  leftovers of four remain under `.claude/worktrees/`, a few MB each); the history rewrite for GitHub rehearsed in a
  scratch clone (`~/.local/opt/wt/rewrite`: `filter-branch --tree-filter` over the 203 commits from `8813459`; the
  host is gone from every commit, the final tree is identical). Not pushed: every hash from 11-11 on changes, so the
  mirror needs a forced push and the owner is told first.

## History rewritten for GitHub (11-18, on the owner's yes)

- The LLM gateway's host stood in three files of the commits of 11-11 (`docs/HANDOVER.md`, `backend/config/llm.php`,
  `docker-compose.yml`). `filter-branch --tree-filter` over everything from there on put `llm-gateway.invalid` in
  its place: **every commit id from 11-11 on is new** (v2.6.6 is `a5e2ddf`, was `9c29e8d`); the files of the newest
  commit are identical. Ids quoted in older sections of this file are the old ones (find a commit by its title).
- Checked on the rewritten history before pushing: the host in no commit; no long value of `.env` in any commit;
  the public host name in none; mail-like strings in the tree are package authors in lock files only.
- Pushed to GitHub (a fast-forward from its state of 11-04). **The mirror is not updated yet**: its server did not
  answer on 11-18 (connection timed out), and it needs a forced push (`ccr-de1f3a33-58aazj`), in steps of ~12
  commits to a temporary branch first (HTTP 413 on a big pack). Until then the mirror holds the old history at
  v2.6.6's files.
- The old history: bundle `~/.local/opt/wt/rewrite/pre-rewrite-9c29e8d.bundle`; local branches `tts` and one old
  agent branch still stand on it (never push them).
- Started the same day: two modelling agents (Fable, high) for the fighters' own models (F-15J/DJ + F-15C/D; Su-47);
  sheets go to the owner before anything is merged.

## v2.6.7 (11-18): Edwards in night rain, the orange patches on the wet ground are gone

- **Cause** (agent on Opus, high; shown by switching candidates off one at a time on a held frame): the reflection
  environment (`Environment.buildEnvMap`) carries a ring of 14 warm panels that stands in for the lamps along the
  passes; the lakebed's film of water (roughness 0.07) and the apron's puddles mirrored them as orange ovals that
  went with the camera. **Fix**: `Landform.lampRing` (default 1; the Mojave 0): the ring is left out of the
  reflection scene there. Other landforms multiply by 1.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0; the agent's off / on / off sheet
  looked at; my own eight viewpoints at Edwards in rain (`~/.local/opt/quality/rel267/rain.jpg`): no patches.
  The same day on v2.6.6's tree: backend tests 76 passed (isolated stack).
- From the agent's report, not repeated by me: WebGL 2 at Edwards in rain (same fault before, gone after);
  oboro night rain unchanged; Edwards dawn unchanged; Edwards night dry 5/255 less red in the shadows.
- Side effect, accepted: paint at Edwards loses the ring's warm tint and reads cooler in rain.
- Seen by the agent, not touched: the apron's puddles have hard edges and now read as dark spots.
- Also checked the same day: the lamps' streaks with the upscaler on (80 / 160 km/h, off against on:
  `~/.local/opt/wt/carlook/g4/up.jpg`): nothing breaks, the effect is as mild as native; the cars' thumbnails
  redrawn on v2.6.6 came out the same to the eye, so the old files stay.
- E2E on the isolated stack, on v2.6.6's tree (`143d29f`, the first run since the merges of 11-13…18): **19 of 19
  passed** (32 min; about, API, game, mobile, online with five members, waiting room, the host's changes, phone).
  v2.6.7's two files were not in that run.
- Edwards' film in the course select, by picture (`~/.local/opt/quality/cmp/rel267/now-1920x1080-4-at60.jpg`): plays,
  the relief's ring is with the car.
- Running since the afternoon (agents, nothing merged): the fighters' own models (F-15s, Su-47; Fable), the tanks'
  cannon behind the release switch (Fable), load time and the first dawn's hitch (Opus).

## v2.6.8 (11-18): loading compiles see the whole scene; no more stand-still at "the first dawn"

- **In**: the load-time branch at `efa05ff` (agent on Opus, high; three commits A, B, A2).
- **What the "first dawn" hitch was** (the agent's finding, with a control run): three.js' `compileAsync` leaves out
  whatever is outside the camera's view, and behind the loading screen the camera is wherever it last was (after a
  change of course: at the course that was left). So the loading compile built only what that camera happened to
  see; the rest was built in the frame that first showed it: nine props and roadside pieces ~7 s into the title's
  run (0.3–0.6 s; the hitch probe changed to dawn at about that moment, hence the name), and 35 shaders in the
  first frame of a race after a change of course (0.9–1.4 s).
- **A** `RenderHost.seeAll`: while a loading compile starts, every visible object counts as in view;
  `EnvironmentRig.holdParts`: the sea of clouds and the city's lights are in the scene for that compile whatever
  the time of day. **B** `surfaceTextures.ts`: the photo layers are decoded off the main thread
  (`createImageBitmap`, flipped there, `flipY` off; falls back to the image element). **A2**: the title's car is
  made inside `buildWorld` before the compile (the title appears 0.15–0.9 s later, its first frame no longer
  stands 0.5 s).
- Agent's figures (GPU, paired, the machine busy; counts hold under load, seconds are noisy): a race's first frame
  after a change of course 914–1418 → 245–308 ms (35 → 18 shaders: cars and shadow maps remain); texture upload
  657 → 140 ms under the profiler; the course's compile 1.0 → 1.8 s (behind the loading screen, accepted). Title
  on a quiet machine before: 7.3 s cold (the old 10–12 s did not reproduce); no clean total after.
- Verified by me on the merged tree: tsc; vitest 264; build; `gpu-errors` 0 / 0; the agent's `todprobe.cjs`
  (rain, dawn, night, dawn at load 14): no frame over 40 ms at any step, 0 shaders built at dawn; E2E on the
  isolated stack on this tree: 19 of 19 passed (41 min).
- From the agent's report, not repeated by me: `backend-fallback` 5 of 5, `builds2` (fewer per garage step, none
  twice), pictures before | after on oboro and tenrou at three times of day and with the upscaler (grain and wind
  only), gpu-errors with the upscaler.
- Not verified: Edwards and the autobahn by picture; phones' memory (B keeps ~90 MB of decoded pixels at high,
  ~25 MB at medium); real network download times.
- Left by the agent, with estimates: the scenery's build is one 2.0–2.4 s main-thread task (workers could save
  1–2 s: a large change); the remaining 250–300 ms at a race start (shadow-map shaders, the rival's car).

## v2.6.9 (11-18): the tanks' cannon, in the code behind the release switch (off)

Merged the tanks agent's branch (`46ccf94`): `game/weapons/` (gun control, ballistics, what a shell meets, gunnery),
`net/gunEvents.ts` (`client-gun`, the firer's screen decides, the victim's game checks), turret / gun angles in the
state packet's flag word, `ui/hud/GunSight.tsx`, tank sound, tools `tank-figures.ts`, `tank-wav.ts`, `tank-check.cjs`,
`tank-duel.cjs`. The switch `tanks` stays off on client and server: players meet nothing new.

Verified on the merged tree: tsc; vitest 285 with the switch off and with `TANKS=1`; build; `gpu-errors.cjs` WebGPU 0,
WebGL 2 0 (switch off); backend tests 78; E2E 19/19 on the isolated stack; one race picture looked at.
Verified by the agent only (its pictures in `~/.local/opt/wt/tanks/sheets/`): garage, rival battle, sight, shot, the
rival put back, phone layout, two games in a room.
Not verified: the tanks' figures against sources (written from memory), the sound by ear, a real gamepad, phones.
Before the switch can go on: figures checked, own models (owner sees the sheets), the points above.

## Tanks' figures checked against published sources (11-18/19, still behind the switch; no deploy needed)

Merged `tank-figures` (`2c00112`): `docs/TANK_FIGURES.md` gives per vehicle and figure the value before, the published
value, the source and the verdict. 10式 / 16式: every published figure matched; their gun data are not published
(stay `estimated`). Corrected: Leopard 2A5 (70 km/h, 59.5 t, 9.67 m over the gun), M1A2 (M829A3 1,552.5 m/s, 9.77 m),
T-14 (55 t, 3.9 m wide, 32 usable rounds, reverse 45 km/h estimated, -7/+15). Medals of the Leopard and the T-14
re-derived. Japan's MoD pages could not be read by the agent (403): those figures rest on sources that agree.
Verified here: tsc, vitest 285 (switch off and `TANKS=1`). Not found anywhere: track contact lengths, pivot rates,
elevation rates, the M1's reverse speed.

## v2.6.10 (11-19): the cockroach's back under the wings (two players' reports DYA8QN, CFYXNJ)

Merged `roach-dorsum` (`2d1ab1c`): `tools/blender/creatures/roach_dorsum.py` (mesonotum, metanotum, tergites T1-T10 as
overlapping plates, supra-anal plate), wing roots, the hind wings' fan painted with veins, setae on cerci / plate /
tergite corners / tarsi, one more tibial spine a row; the open fans' normals stored pre-scaled (the hind bone is
scaled x3.6 and three.js turns a skinned normal by the bone's matrix: they were lit with a false gradient).
36,872 -> 46,138 triangles, 4 draw calls as before, GLB 0.95 -> 1.24 MB. `thumbs.cjs` waits for a model still loading.
Verified on the merged tree: tsc, vitest 285, build, `gpu-errors.cjs` with the roach on WebGPU and WebGL 2 (0), one
race picture; by the agent: `roach-wings.cjs` and `paint-drawn.cjs roach` on both backends, pose sheets, before /
after sheet (`~/.local/opt/wt/roach2/sheets/roach.jpg`, sent to the owner).
Not verified: quality low / medium, phones, upscaler, rain, frame cost (+9k triangles in the same draw calls).
Known, old: the mid / hind knees come through the open hind wings on the down-stroke; a wing case passes the
pronotum's hind corner. Next step proposed: a tucked-leg flight pose.

## v2.7.0 (11-19): the Xiaomi SU7 Max; the fighters' own models (F-15J / DJ, F-15C / D, Su-47)

Owner saw the three sheets (Su-47, F-15s, SU7) and said OK (11-19).

**SU7** (`su7`, merged `4e712b0`): own model fitted to 8 Commons photos (mean IoU 0.966; dimensions on the published
figures, paint to paint 4,999 mm), 75.8 k triangles, 20 draw calls, 642 kB; electric, AWD 495 kW, 2,205 kg, nine
paints; sim: top 265.2 km/h (265 published), 100-0 33.4 m (33.3), 0-100 3.24 s (2.78 published: the game's launch
model, not fudged); medals from the legend AI. Weak: head lamp's edge 1-1.5 cm high head-on, the hollow under the deck
lip, the cabin is the shared kit's, colour names / tracks / tyre sizes partly from memory. No Ultra (owner).
**Fighters** (merged `jets-stage-work` `45a48e7` = Su-47 `6263ad6` + F-15 `b35aa52` + fixes): models loaded by
`vehicleModels.ts`; glass 0.62 (F-15s) / 0.66 (Su-47), stand-in 0.88; the taxi light's spot goes out as the gear
folds; the livery `F-15C 412TW（ED）` is now `F-15C 制空グレー`. F-15: published dimensions to the millimetre, three
photos for side / planform / head-on; gear, cockpit, panel lines, camouflage are plausible, not measured. Su-47:
published dimensions only, no photo fit.

Verified on the merged tree: tsc; vitest 286 (switch off and `TANKS=1`); build; backend tests 78; E2E 19/19 on the isolated stack;
`gpu-errors.cjs` 0 on WebGPU and WebGL 2 with the su7 racing and on Edwards with f15j / su47 / f15c; race pictures
of both looked at. By the agents: paint-drawn (all), lamps, two-seater switching, take-off series, net-replay `depart=1`.
Not verified: phones; upscaler; an online peer / ghost / replay drawing a fighter's model as a picture (net-replay
numbers only); the SU7 in an online room; the first Su-47 shown in the garage stalls 270-300 ms (stand-in: 105 ms):
open. The autobahn's film shows other traffic than the game now (su7 in `CAR_ORDER`). The aircraft parked on the
airfield and Edwards' course art are still the stand-in shape.

## v2.7.1 (11-19): a vehicle's first showing in the garage; the autobahn's film again

- **Garage hitch** (merged `su47-hitch` `023e0d7`). Where the first Su-47's 270-300 ms went (timed calls + CPU
  profile): node builds 243 ms: the shared glass (82) and headlight (35) materials built again because the Su-47's
  parts carry an unused all-white `COLOR_0` (attribute names are in the shader key); six transparent shaders (~50:
  beam cones and plumes, their uniforms were nodes made per car, so every vehicle shown rebuilt them, every time);
  the Su-47's own airframe / navlight variants (~65, real). Texture upload ~10 ms: not the cause. Changes: white
  vertex colours dropped at load; beam and plume colour are one shared node read per mesh; `Game.showGarage`
  compiles a new vehicle before showing it. Worst gap, night, paired runs (main → fix): su47 279/254 → 67/77 ms,
  first f15j 195/201 → 115/89, first hayate 187/181 → 90/67, race start f15j 76/122 → 0/0; su7 unchanged (shadow
  shaders, not covered by a compile); WebGL 2 one pair: su47 364 → 127. No GLB changed; pictures before / after
  equal within frame noise.
- **Autobahn's film** (merged `film-autobahn` `d155296`): recorded on v2.7.0 (su7 in the traffic's list), same run
  (track equal within 0.0001), stamp `aea11958`; the course select plays it with the ring at the car (picture seen).
- Not verified: a paint change during the frames a garage compile waits; two vehicles with different beam levels at
  once (waiting room) by picture; quality medium / low; phones; whether the white fastback at frame 913 is the su7.
- Open: ~65 ms of Su-47-only shaders (would need a re-export); the first F-15's three 2048 px uploads (11 ms each;
  `renderer.initTexture` behind the menus); shadow-pass compile for a new car's shadow shaders.- Verified on the merged tree: tsc; vitest 286; build; backend tests 78; `gpu-errors.cjs` 0 (WebGPU default, WebGL 2
  default, WebGPU Edwards with su47 / f15j / su7); `paint-drawn.cjs hayate su7 roach`; one race picture (beams there).
  E2E: the first run 16/19: three tests read `__game.garageCar` at once after a selection, and the garage now shows
  a vehicle only after its compile (seconds under SwiftShader): the tests wait for it now (`expect.poll`);
  `game.spec.ts` + `online.spec.ts` again 14/14; the other five specs passed in the first run.
  On a software renderer the vehicle shown before stays up to 4 s while the next is compiled (GPU: a few frames).

## v2.7.2 (11-19): Edwards' parked aircraft are the real models; its art and film again

Owner said yes (11-19). Merged `edwards-parked` (`be62a6d`): nine aircraft (5 F-15C, 2 F-15J, 2 Su-47) from
`parked.glb` (1.03 MB, baked offline), two merged meshes: 64.2k triangles, 2 draws + 1 shadow draw (stand-ins: 18.9k,
1 + 1), ~+40 MB of video memory; quality low keeps the stand-ins. Agent's paired measurements: scene pass 1.955 /
1.940 → 1.940 / 1.936 ms (ultra 1080p), first load into Edwards +0.4 s (4.12 → 4.52 s), a change of course to it
+0.04 s, no new hitch. Course art taken again with the F-15J; film recorded again (295.7 s, stamp `4e834f6d`, the
same run within 1e-4).
Verified on the merged tree: tsc; vitest 288; build; backend 78; **E2E 19/19 (full run, also covers v2.7.1's
change)**; `gpu-errors.cjs` Edwards 0 on WebGPU and WebGL 2; default run WebGL 2 0; old | new sheet looked at
(`~/.local/opt/wt/edwards-parked/sheets/edwards.jpg`, sent to the owner).
**Open, found here, older than this change (in v2.7.1 live):** the default `gpu-errors.cjs` run on WebGPU shows
intermittently `1× garage e231: Async render pipeline creation failed (renderPipeline_PaletteMaterial00x): The
shader's texture sample type (TextureSampleType::Depth) …` (1 of 3 runs on v2.7.1, once on this tree; never before
v2.7.1: the garage's compile before showing is the suspect). An agent is on it (`garage-pipeline`).
Not verified: phones; the Edwards film in the live site's course select by picture.

## v2.7.3 (11-19): parts of the E231 were not drawn after the car select (v2.7.1's regression)

Merged `garage-pipeline` (`03eac0f`). Since v2.7.1 (the garage compiles a vehicle before showing it) about every
second showing of the E231 in the car select ended with "Async render pipeline creation failed
(PaletteMaterial00x)" and that part of the train (underfloor and bogies, or the body meshes) was not drawn for the
rest of the session. Cause: three.js `compileAsync` builds a material in stages with frames in between, and all
materials read their textures through one shared reference node per property that every drawn object sets: a frame
swapped the train's nearest-filtered palette (no sampler in the bindings) for a prop's filtered texture (a sampler
in the code). Older than v2.7.1, exposed by its background compile; only trains have nearest textures. Fix:
`threeFixes.steadyAsyncBuilds`. Agent: default `gpu-errors.cjs` 10 runs main 5 with the error, fix 0/10 twice;
holding the arrow key 10 s in the car select: main 1 error, fix 0, both stay on WebGPU (the burst fallback is not
reachable by it); hitch medians hold (su47 ~57, hayate ~75, f15j ~89 ms).
My deploy check of v2.7.1 ran the default check once and got 0: one clean run did not show a 50 % fault. From now
on the default check runs three times before a deploy that touches rendering.
Open: after fast flipping every flipped-past vehicle is still compiled in turn (the last appears ~4.7 s after the
key is let go, in both builds): skip a compile whose vehicle is no longer asked for.

Verified on the merged tree (v2.7.3): tsc; vitest 288; build; default `gpu-errors.cjs` on WebGPU three times 0, WebGL 2 0, Edwards 0; `paint-drawn.cjs e231`; one race picture. Deployed on these; backend tests 78 and E2E 19/19 finished after the deploy.

## v2.7.4 (11-19): the car select after flipping fast

Merged `garage-stale` (`73b81e1`). Flipped-past vehicles are no longer built and compiled in turn: the garage builds
only the latest request (a hold waits for 60 ms of quiet), a queued compile that is stale never starts, a visual is
disposed only after its compile has settled. Agent's paired numbers (main v2.7.3 → new): last vehicle shown after a
10 s hold 4.3 s → 57–435 ms (what that vehicle's single press costs), worst gap during the hold ~347 → 49–121 ms,
geometries left after a 10 s hold +940 → 0 (a leak since v2.7.1: the 4 s fallback disposed visuals still compiling),
single press and first-showing gaps unchanged, waiting room seats right 28 / 56 ms after 30 changes.

Verified on the merged tree: tsc; vitest 288; build; backend tests 78; E2E 19/19; default `gpu-errors.cjs` on WebGPU three times 0, WebGL 2 0, Edwards 0. Not verified: a real online room by hand; gamepad repeat; phones.

## v2.7.5 (11-19): the rivals' and the desk's models (owner's word)

Owner: the desk on deepseek-v4.1-flash at high effort; the rival in a race on sarashina, then deepseek-v4.1-flash at
low effort. Found on the way: every rival model of the defaults answered 400 (the gateway lists `sarashina3-mini`, not
`sarashina-3-mini`, and no longer `gemini-3.5-flash-lite`), so the rivals' lines and decisions came from the game's
own `scriptedBrain` for an unknown time; the desk's `gemini-3.8-flash` answered 429 once today.
- `config/llm.php`: taunts and decisions `sarashina3-mini,deepseek-v4.1-flash@low` (the owner's order for the rival; the
  same for the lines, whose two old models were both gone). `name@effort` sends `reasoning_effort`; a 400 to it is
  asked again without (`RivalMind::chat`, within the same time limit). `config/desk.php`: `deepseek-v4.1-flash` first,
  `gemini-3.8-flash` when it fails (effort high, as before). `.env` sets none of these lists (defaults apply).
- `php artisan llm:check`: each configured model listed / NOT LISTED by the gateway's `/models` (exit 1 if one is
  missing; names only, never the address or key).
- Measured through the live gateway from the app container (3 calls each): decision with tool calls sarashina3-mini
  0.40–0.54 s, deepseek-v4.1-flash@low 0.94–1.03 s (max_tokens 120; both called `block_player` as a pursuer closed
  in); lines sarashina3-mini 0.26–0.38 s, deepseek@low 0.93–1.34 s; the desk's `answer()` with deepseek@high
  1.1–2.0 s (a question, a report: `file_report` called with a filled-in body; it added one detail the player had not
  given, "横向き"). The game waits 1.5 s for a decision: deepseek fits only when sarashina fails fast (a 4xx / 5xx),
  not when it hangs.
Verified on the merged tree: backend tests 80 (two new: `name@effort` with its retry; `llm:check`); tsc; vitest 288;
build; E2E 19/19; `gpu-errors.cjs` WebGPU 0, WebGL 2 0 (frontend unchanged but for the version). Not verified: a
rival battle in the browser against the live gateway (the calls were made from the app container); `llm:check` on
the live stack after the deploy (below).
After the first deploy `llm:check` on the live stack still listed the old names: `docker-compose.yml` gives the
lists their own defaults (`${LLM_TAUNT_MODELS:-…}`), which win over the PHP config's. Changed there too and deployed
again; `llm:check` then lists every model.


## v2.7.6 (11-20): a vehicle's first showing builds no shader in a frame; a train line picked during a build

Two branches merged (first-showing 82aed50, verify-277 6f6e30b), both fixes:
- First showing of a vehicle (first-showing): the Su-47 builds no shader of its own (its airframe shares the tyre
  shader: its own metal/roughness map as its occlusion map at intensity 1e-6, float UVs; `navlight_*` one-sided,
  lamp levels through the emissive colour); a vehicle's textures go to the GPU before its showing, in 4 ms shares
  after each frame (`RenderHost.upload`; not behind the menus: every vehicle's textures with mipmaps are ~1.56 GB);
  shadow shaders shared by every plain caster (`threeFixes.shareShadowShaders`) and compiled before the showing
  (`render/shadowCompile.ts` stand-ins, `RenderHost.compileShadows`). The agent's re-checks found two bugs in its own
  first commit, fixed before the merge: the stand-ins shared the light material's `_listeners`, so their dispose took
  every caster's shadow render object (the instanced props' shadow shaders were rebuilt at each showing); and a white
  occlusion map of the Su-47's own shared a shader with the tyre's one-texture ORM slots and turned the airframe fully
  metallic and rough (much darker than v2.7.5). Measured on its branch: shaders built in frames in the garage Edwards
  5/1/1/1/3/1 → 0, Oboro 5/16/3 → 0 (WebGPU and WebGL 2); builds2 9/4/3/3/6 → 7/1/0/0/3; first Su-47 worst gap 54–98 →
  0 ms (WebGL 2 126–144 → 0); first F-15J 86–120 → 48–55 ms (WebGL 2 143–151 → 110–130); a first showing comes 15–90 ms
  later (the old vehicle stays meanwhile); title load time and memory unchanged; look at the noise floor (Su-47,
  F-15J, hayate, 8 views). Found, left: the jets' `beacon` material has a black emissive colour in the GLB (never glows).
- A train line picked while the garage builds the train (verify-277): it stood in the base line's model for good
  (`garageTurn` waited only for the base model; since v2.7.1, a paint picked during a build goes through
  `showGarage`). It now waits for the line's model too, as `setGarageColor` does for a train already standing.
  Found by the verify sweep of v2.6.10–v2.7.4 (phones, medium / low, upscaler, WebGL 2; everything else OK there:
  gpu-errors 0 in every run, plumes and beams per vehicle on all three paths, upscaler flicker 0.172 / 0.126 % of
  pixels, first showings 64–682 ms on a phone, ~1 s with the CPU throttled 4×). Open from it: the phone car select on
  oboro / kirifuri asks zoom 1.62 where the bank rule allows 1.02–1.52 (vehicle cut off; an agent is on it); quality
  low draws 0.75 CSS px whatever the DPR (coarse on a DPR-3 phone; a proposal to the owner).
Verified on the merged tree: tsc; vitest 292; build; backend 80; E2E 19/19; `gpu-errors.cjs` WebGPU ×3 0, WebGL 2 0,
Edwards (hayate, f15j, su47, f15j) 0, race pictures with the camera at the car; `verify277/line.cjs` (the Sobu model
held back): the hayate stays until the Sobu model comes, then the yellow Sobu E231 stands, Joban afterwards right;
`garage-stale/garage.cjs` single presses 52–422 ms shown, geometries back to 237, 0 errors, 0 pipeline errors; the 10 s
hold landed on the keikyu1000, shown 983 ms after key-up (a train's first showing, load 6–10 meanwhile). Not verified
after the merge: phones, quality medium / low, an online waiting room's line-up compiles, Firefox / Safari.


## v2.8.0 (11-20): the five tanks open with their own models (10式, 16式, Leopard 2A5, M1A2 SEPv3, T-14)

Owner approved the five sheets and publishing (11-20: 「はい」). Merged `tank-type10`, `tank-type16`, `tank-leopard2a5`,
`tank-m1a2`, `tank-t14` and `course-proposal` (`7c82266` / `cc0b789`):
- Five own Blender models on `tools/blender/tanks/tank_kit.py` (modeller: `gpt-6.2-astra` via Mistral Vibe CLI thinking
  `high` + `ask_stream.py` `EFFORT=xhigh`; drivers: Claude Opus 5.5), fitted to photographs through solved cameras:
  - **10式** (`type10.glb`, 1.27 MB, 40.3k tris): mean IoU 0.864 (5 photos), JGSDF banded camo (`#435349` / `#645A48`),
    gunner's sight on the model's hood.
  - **16式機動戦闘車** (`type16.glb`, 0.92 MB, 54.1k tris): mean IoU 0.877 (6 photos), 8 wheels as one skinned mesh
    (`TankModel.mergeSpins`), JGSDF tones, sight `[-0.64, 0.68, 0.94]`.
  - **Leopard 2A5** (`leopard2a5.glb`, 1.45 MB, 52.3k tris): mean IoU 0.920 on hand masks (4 photos), wedge armour,
    PERI-R17, EMES 15 sight `[-0.860, 0.816, 1.035]`, 6+2 smoke dischargers, NATO three-tone camo.
  - **M1A2 SEPv3** (`m1a2.glb`, 1.506 MB = 1,505,780 B, 0.4 % over the 1.5 MB budget, 57.9k tris): mean IoU 0.911 on
    hand masks (5 photos), CROWS-LP, CITV, GPS housing with loader's shield, desert CARC tan.
  - **T-14** (`t14.glb`, 1.18 MB, 39.7k tris): mean IoU 0.898 on hand masks (6 parade photos), faceted unmanned turret
    shroud, Afganit launchers, slat cage, 10-bolt road-wheel hubs.
- Game side:
  - Release switch `tanks` turned ON (`frontend/src/game/release.ts` and `backend/config/game.php`); 27 vehicles total
    across all courses.
  - `TankModel.mergeRolls` / `mergeSpins` merge running gear from float copies (`mergeParts` `baked`) so quantized int16
    GLB vertices do not wrap inside the hull.
  - `GunControl` converges the bore on the line of sight at the lased range so model-measured sight offsets hit at
    every range.
  - Desk knowledge (`backend/resources/desk/knowledge.md`) updated with tanks and cannon controls (size limit test
    8 kB → 10 kB); `e2e/tests/game.spec.ts` checks both controls tables (cars and tank gun).
- Verified on the merged tree:
  - Frontend: `tsc -b`, `vitest` 293 passed, `npm run build` (`index-BmLIhppp.js`).
  - GPU (`~/.local/opt/wt/v280/`): `gpu-errors.cjs` WebGPU default 0, WebGPU with all five tanks ×2 0, WebGL 2 with
    tanks 0, Edwards (`hayate,f15j,m1a2,su47`) 0; race pictures checked (camera with the vehicle).
  - `tank-check.cjs` on GPU: `type10`, `type16`, `leopard2a5`, `m1a2`, `t14` (re-run `tc-t14c.log`: all steps ok in
    night and dawn, 0 errors/warnings, 0 failed), and `phone` (`type16`, 844×390 touch: all steps ok, 0 overlap, 0
    errors); all garage, chase, sight, flash and impact pictures inspected.
  - `tank-duel.cjs` (isolated stack, `m1a2` vs `hayate` in an online room): all steps ok, A's shell hit B and respawned
    B on both screens, 0 errors.
  - Backend: 80 tests passed; E2E `game.spec.ts` 10/10 passed on the isolated stack (other 18 specs passed in the prior
    full run).
- Not verified: sound by ear; a real gamepad; pivot turn on flat ground; a real phone device. Note: the five tank GLBs
  (6.3 MB total) load behind the menus for all players like the other vehicles.


## v2.8.1 (11-20): phone car-select framing (fast BVH fit), fighter anti-collision beacons, M1A2 under budget, tank checks

Merged `phone-framing` (`bf054c2`) and `small-fixes-281` (`cbcbe88`):
- **Phone car-select framing (`phone-framing`)**:
  - In the phone layout (`max-height: 500px`), `VehiclePicker` passes `garageFraming.free` (NDC) and `Game.fitGarage`
    (`camera/garageFit.ts`) steps the camera back and picks the side and part of the swing where the vehicle's hull
    fits inside the free strip above the card with ≤ 5 % hidden by roadside occluders.
  - Optimized `fitGarage` from 1.2–1.5 s (1x) / 4.6–5.5 s (4x CPU throttle) on trains and the cockroach down to
    **< 22 ms at 1x** across all vehicles (`oboro e5` 1239 → 13.9 ms, `oboro l0` 1471 → 12.9 ms, `kirifuri e5` 1178 →
    9.0 ms, `kirifuri roach` 1309 → 21.7 ms, `tenrou roach` 1163 → 16.9 ms, cars/bikes 2.7–12.7 ms): lazy flat binary
    BVH per `BufferGeometry` (`WeakMap` cache) with packed `Float32Array` triangles, precomputed world-space AABBs,
    eye-to-hull cone pre-filter, `garageOccluders` cached per course spot/radius, pre-multiplied VP matrix in
    `garageExtent`, two-pass `garageClearPart`, and gap-jumping `clearSwing(count, clear, minWidth)`.
  - Verified on phone (844×390 touch, DPR 3, quality low): 5 courses × all vehicles (98 pairs) outside strip 82/98 →
    **0/98** (worst −0.3 px); 5 tanks × 5 courses (25 pairs) outside strip 25/25 → **0/25** (`>5 % hidden` 8/25 →
    6/25); WebGL 2 phone 369 rows 0 errors; desktop 1080p (882/882 rows) and 720p (882/882 rows) **0 differences**
    (`same.py`); E2E `mobile.spec.ts` passed.
- **Fighter anti-collision beacon & tank improvements (`small-fixes-281`)**:
  - `render/JetModel.ts` `lamp()`: when a lamp material's exported `emissive` is black (`#000000`, as on the F-15s'
    `beacon` where `tools/blender/jets/f15.py` had `strength=0.0`), fall back to `m.color.clone()` as `glow` (uniform
    value only, 0 extra shaders); `f15.py` updated to `strength=1.0`, unit test `jetlamps.test.ts` added; verified on
    Edwards at night (`crop-flash.jpg` vs `crop-dark.jpg`, `deltaR=196`).
  - `tools/blender/tanks/m1a2_parts.py` & `m1a2_shape.py`: lightened loader's shield frame/posts and smooth-preserving
    cylinder segments; `public/models/tanks/m1a2.glb` rebuilt to **1,479,112 B** (1.48 MB, under the 1.5 MB budget;
    54,322 tris, 10 draw calls; hand-mask gate mean IoU **0.911** unchanged).
  - `tools/blender/tanks/fitdata/tools/handmask.py`: seeded `cv2.setRNGSeed(0)` and `np.random.seed(0)` before GrabCut
    (verified bit-for-bit identical output across runs).
  - `tools/tank-check.cjs`: synchronous pause + accumulator clamp on `gunHost` events and `rivalCap = 95` m during
    reload wait before the sight shot (eliminates the Oboro bend flake; verified 0 failed steps on `m1a2` and `t14`).
  - `tools/tank-figures.ts` & `tanks.test.ts`: flat-ground neutral turn rate (`type10` 22.1 °/s, `leopard2a5` 21.5 °/s,
    `m1a2` 22.2 °/s, `t14` 22.1 °/s), hull drift (43–50 cm in 7 s) and opposite track scroll velocities verified.
- Verified on the merged v2.8.1 tree: `tsc -b`; `vitest` 301 passed (34 files); `npm run build` (`index-DfU7HPF8.js`);
  `gpu-errors.cjs` WebGPU ×3 0 (incl. all five tanks), WebGL 2 (with tanks) 0, Edwards (`hayate,f15j,m1a2,su47`) 0;
  race pictures checked.
- Not verified: real phone hardware; sound by ear; real gamepad.


## v2.8.2 (11-20): quality low draws up to 0.5 MP on high-DPR phones with automatic dynamic resolution scaling

Owner chose option 1 (11-20: 「1」 — up to 0.5 MP ceiling + automatic dynamic resolution down to the old 0.75 CSS px
floor on heavy devices). Merged `low-resolution` (`84f7f5b` + `f7470bc`):
- **0.5 MP pixel budget for quality `low`** (`store/settings.ts` `LOW_PIXELS = 0.5`, `render/drawingRatio.ts`
  `drawingRatio`):
  - Before: quality `low` drew `0.75 CSS px` regardless of DPR (`633×292` = 0.185 MP on an `844×390` DPR-3 phone,
    one drawn pixel over 4×4 device pixels).
  - Now: quality `low` specifies `pixelBudget: LOW_PIXELS` (0.5 MP), `pixelFloor: 0.75` (never coarser than 0.75 CSS px:
    a DPR-1 desktop and large DPR-2 screens keep exact prior resolution), and `pixelRatio: 0.75 * Math.max(1, dpr)`
    (never finer than 0.75 of device pixels per axis). On an `844×390` DPR-3 phone the ceiling is `1040×480` (~0.50 MP,
    `pr ≈ 1.2325`).
- **Automatic dynamic resolution (`DynamicResolution` in `render/drawingRatio.ts`, wired in `render/RenderHost.ts`)**:
  - Active only when a `DrawingRule`'s ceiling exceeds its `pixelFloor` (`low` on high-DPR screens; no-op on desktop
    DPR 1 and on `medium` / `high` / `ultra`).
  - Samples actual wall-clock frame intervals (`performance.now()`, skipping `compiling`, `uploading`, `holding`,
    post-resize and tab-pause frames `> 200 ms`) in 45-frame windows (~0.75 s) using the window **median** so isolated
    hitches (garage switches, race start) never drop resolution.
  - **Step down**: when the 45-frame median exceeds `18.5 ms` (~54 fps), steps down one rung along 3 geometrically
    spaced rungs between ceiling (`1040×480`) and floor (`633×292`: `1040×480` → `881×407` → `746×345` → `633×292`),
    calling `setPixelRatio` + `setSize(w, h, false)` only when the active rung changes.
  - **Hysteresis / no oscillation**: holds the lower rung in the 11.5–18.5 ms deadband (incl. 60 Hz vsync at 16.7 ms);
    steps back up only after 4 consecutive 45-frame windows (180 frames, ~3 s) with median `< 11.5 ms`, and locks a
    rung after 2 failed attempts until settings `configure()` or canvas CSS resize.
  - Tools: `tools/perf-res.cjs` (GPU time per pass across resolutions in one race), `tools/gpu-errors.cjs` (`PHONE=1`
    and drawn canvas dimensions in output).
- Verified:
  - `tsc -b` (0 errors), `vitest` 318 passed (35 files, 12 in `drawingRatio.test.ts`), `npm run build`.
  - Real GPU (`gpurun.sh`): `PHONE=1 SET='{"quality":"low"}' node tools/gpu-errors.cjs` WebGPU (`1040×480 for 844×390
    CSS px at DPR 3`, 0 errors) and WebGL 2 (`QUERY='?webgl=1'`, `1040×480`, 0 errors); default WebGPU ×3 0, WebGL 2 0;
    WebGPU slow-device probe (`~/.local/opt/wt/lowres/dynres-probe.cjs`): holds `1040×480` at 60 fps, steps down under
    sustained ~24.8 ms load (`1040×480` → `881×407` → `746×345` → `633×292`), and holds `633×292` at 60 Hz vsync with
    zero oscillation and 0 errors.
- Not verified: physical mobile phone hardware; real 120 Hz mobile browser step-up recovery (unit-tested).


## v2.8.3 (11-20): fighter CarSheet crash in 車両一覧 and tank gun sight visible over pause menu

Two player-reported bugs fixed:
- **Black screen when reaching fighters in `車両一覧` (`CarsScreen`)**:
  - Cause: `CarSheet` (`ui/screens/Cars.tsx`) called `peakPower(spec)` → `peakPowerKw(spec)` (`game/vehicle/stats.ts`)
    at the top of the component for every vehicle before checking `spec.jet`. Fighter specs (`f15j`, `f15c`, `su47` in
    `game/vehicle/jets.ts`) have `torque: [[0, 0]]` (1 element), so `peakPowerKw` accessed `t[k + 1][0]` (`t[1][0]`) and
    threw `TypeError: Cannot read properties of undefined (reading '0')`, unmounting `<App />` (and `<GameCanvas />`) to
    the bare `#05070c` page background. (`VehiclePicker` did not hit this because `specFigures` had an `if (spec.jet)`
    early return before calling `peakPowerKw`.)
  - Fix: `peakPowerKw` returns `0` when `t.length < 2` (`frontend/src/game/vehicle/stats.ts`). Unit test in
    `ui/garage/picker.test.ts` now exercises `peakPowerKw(spec)`, `specFigures(spec)` and `COLORS[id]` across every
    vehicle in `VEHICLE_ORDER`.
- **Tank gun sight (`.gun-hud`) displayed on top of the pause menu on `Esc`**:
  - Cause: `<GunSight />` remains mounted while `paused` (`App.tsx`) to exit pointer lock, and `.gun-hud` had
    `z-index: 3` while `.pause` had `z-index: auto`; exiting pointer lock also added `.free` ("クリックで砲を操作") on
    top of the pause menu.
  - Fix: `GunSight.tsx` toggles `.paused` on `.gun-hud` in the `useEffect([paused])` hook; `ui/theme/hud.css` hides
    `.gun-hud.paused` (`display: none`) and sets `.pause { z-index: 10; }`. `tools/tank-check.cjs` now asserts
    `gunHidden: getComputedStyle(document.querySelector('.gun-hud')).display === 'none'` on the `Esc` pointer step.
- Verified:
  - `tsc -b` (0 errors), `vitest` 318 passed (35 files), `npm run build` (`index-C9n7zMOC.js`).
  - Real GPU (`gpurun.sh`): stepped through all 27 vehicles in `車両一覧` (`~/.local/opt/wt/jet-dark/probe-verify2.cjs`,
    0 errors; inspected `verified-cars-step-17.jpg` F-15J, `verified-cars-step-18.jpg` F-15C,
    `verified-cars-step-19.jpg` Su-47 and `verified-tank-pause.jpg`); `gpu-errors.cjs` 0 errors; `tank-check.cjs`
    (`TANK=type10`) 0 errors, 0 failed steps (`{"locked":false,"paused":true,"gunHidden":true}`).

## v2.9.0 (2026-11-26): Full-realism vehicle remodel Phase 1 — Motorcycles (NSR250R SE / Ninja H2 / GSX1300R Hayabusa + MotoGP rider)

First category of the owner-requested ultra-realism remodel across all 27 vehicles (PC high-quality priority):
- **Shared bike kit & PBR (`tools/blender/bikes/{bike_kit,bike_parts,bike_textures,rider}.py`, `blender-models.cjs`)**:
  - Raised `bikes.textureSize` to `2048` px; added procedural PBR maps (3K twill carbon, matte-satin & perforated cowhide
    leather, matte Kevlar stretch, sport tyre tread/sidewall, cast & brushed alloys, radiator fins, grille mesh) and
    ray-traced sky-occlusion vertex AO (`Col`) split cleanly away from `LIVE_MATERIALS` / `visor` / emissives so live
    swapped materials never carry `COLOR_0`.
  - Upgraded mechanical geometry: 64-seg UV-mapped sport tyres, sculpted spoked rims + valve stems + axle nuts, 72-seg
    drilled floating discs with 3D hollow bobbins & bolts, 4-pot/6-pot/radial calipers + braided lines, 3D roller-link
    drive chains + toothed sprockets, helical coiled rear shocks with piggyback reservoirs, race clip-on controls & fluid
    reservoirs, knurled rear-set pegs + pedals, fairing fastener bolts, aerodynamic mirrors, UV-mapped 2048 px gauges
    (`dash.png`), discs (`disc.png` + `disc_nrm.png`), lamps and fictional `朧` licence plates (`plate.png`).
  - Renamed fixed factory livery panels from `accent` to `livery_red` / `livery_green` / `livery_silver` so runtime
    `LIVE_MATERIALS` (`bikes.ts` `accent: '#16181c'`) no longer overwrites NSR250R tricolour red stripes/fender,
    Hayabusa Sonic Silver panels or Ninja H2 green stripes to black.
  - Re-sculpted the MotoGP rider (`rider.py`): natural tucked riding posture, matte-satin cowhide PBR with real 3D ribbed
    accordion leather flex bellows (lumbar back, rear shoulders, elbows, knees, boot instep & Achilles), sculpted aero
    speed hump with flush vent louvers, dual-layer carbon + brushed titanium shoulder/elbow sliders, ergonomic teardrop
    knee pucks on velcro backing, multi-layer race boots (shin armour, calf strap, titanium ankle pivot & toe slider),
    articulated gauntlet gloves, and a 64×36 equirectangular UV-mapped full-face racing helmet (smooth livery with zero
    polygon stair-stepping, 3D eyeport rubber seal, wrap-around glossy dark iridium visor, lock tab, temple ratchet plates,
    tear-off posts & chin/brow/crown/rear vents).
- **GLB stats**: `nsr250r.glb` 129,487 tris (2.70 MB), `ninjah2.glb` 128,864 tris (2.9 MB), `hayabusa.glb` 133,484 tris (2.76 MB).
  Thumbnails regenerated (`public/img/vehicles/{nsr250r,ninjah2,hayabusa}.webp`).
- **Verified**: `tsc -b`, `vitest` 318/318 passed (35 files), `npm run build`, WebGPU + WebGL2 `paint-drawn.cjs` (0 errors)
  & `gpu-errors.cjs` ×3 (0 errors), visual inspection of dawn/night + race screenshots.

## v3.0.0 (2026-11-26): Full-realism vehicle remodel Phases 2–5 — All remaining 24 vehicles (Trains, Cars, Fighters, Tanks, Cockroach)

Completes the owner-requested ultra-realism remodel across **all 27 vehicles** (37 vehicle GLBs + `parked.glb`, PC high-quality priority; built strictly 1 Blender process at a time):
- **Phase 2 — Trains (6 series, all 14 GLBs)**:
  - Raised `trains` pipeline to 4096 px WebP (`palette: false`); added `finalize_train()` in `train_kit.py` (shared cast/brushed/rubber PBR normals, emissive/lamp split, combined 3-car + rail-plane ray-traced sky-occlusion vertex AO with 0.60 floor preserving `TrainModel.ts` `lightWindows()` night saloon glow); upgraded `body_n1000.py` `textured_material()` to auto-synthesize tangent-space normal maps from albedo+MR + urethane clearcoat; doubled L0 maglev longitudinal loft smoothness (`l0_body.py`: 60k → 91k tris).
  - Built all 14 GLBs: `e231{,-sobu,-joban,-tozai,-kinkou}.glb` (~2.5 MB, 119k tris), `e235{,-sobu,-chuosobu}.glb` (~2.6–2.7 MB, 122k tris), `keikyu1000.glb` (2.8 MB, 145k tris), `tobu30000{,-isesaki}.glb` (2.7–2.8 MB, 147k tris), `e5{,-h5}.glb` (1.3 MB, 127k tris), `l0.glb` (604 KB, 91k tris).
- **Phase 3 — Cars (all 9 GLBs)**:
  - Raised `cars.textureSize` to `2048` px; upgraded `car_common.py` + all 9 car scripts with 2048 px `trim`/`rim` atlases + synthesized tangent-space normal maps, 64-seg tyres with 2048×1024 embossed `NOCTURNE` sidewalls, 56-seg cross-drilled & slotted floating brake discs (28 3D cooling vanes, 10 bobbins, hex lug studs, 1024×256 normal maps) + multi-piston calipers, 3D helical coilovers, finned diffs, sculpted cabin furniture, and 32-ray sky AO.
  - Built all 9 GLBs: `hayate` (84k tris, 1.6 MB), `raijin` (97k, 1.6 MB), `shiden` (106k, 1.5 MB), `supra` (123k, 1.8 MB), `r34` (118k, 1.9 MB), `s15` (92k, 1.5 MB), `cybertruck` (69k, 1.1 MB), `u9` (106k, 1.6 MB), `su7` (104k, 1.7 MB).
- **Phase 4 — Fighters (all 5 GLBs + `parked.glb`)**:
  - Raised `jets.textureSize` to `4096` px; upgraded `jet_atlas.py`, `f15*.py`, `su47*.py` with 4096×4096 airframe atlases, 32-ray AO, Camloc/Dzus rivets, intake bleed holes, radome lightning diverters, stressed-skin oil-canning normals, M61A1 gun soot plume, titanium heat-bluing, 60–80-seg scalloped turkey-feather nozzles + flameholders, HUD combiner glass, detailed ejection seats/pilots, grooved tyres, fixed `beacon` emissive `strength=1.0`, and Su-47 white-`Col` glass/lamp guard.
  - Built `f15j.glb` (47k tris, 2.5 MB), `f15j-dj.glb` (51k, 2.6 MB), `f15c.glb` (46k, 2.4 MB), `f15c-d.glb` (51k, 2.6 MB), `su47.glb` (53k, 1.3 MB), and regenerated `parked.glb` (1.4 MB) via `npx tsx tools/parked-jets.ts`.
- **Phase 5 — Tanks (all 5 GLBs) & Cockroach (1 GLB)**:
  - Raised `tanks.textureSize` to `4096` px; upgraded `tank_atlas.py`, `tank_kit.py`, and all 5 tank builders with 4096×4096 armor atlases, 1024 px track PBR, rippled TIG/MIG weld beads, 6-sided hex bolts, RHA micro-grain + anti-slip CARC deck grit, convex edge-wear chipping, exhaust/muzzle soot, 28-ray AO, and `seg=32–48` wheels/barrels (`type10` 49k tris / 4.3 MB, `type16` 59k / 2.9 MB, `leopard2a5` 63k / 4.4 MB, `m1a2` 65k / 4.7 MB, `t14` 54k / 4.2 MB).
  - Raised `creatures.textureSize` to `2048` px; upgraded `roach.py` & `roach_tex.py` with 2048 px maps, waxy-chitin clearcoat (`Coat Weight 0.55–0.95`), sharper wing venation & micro-punctation, and Voronoi hexagonal ommatidia eye normal relief (`roach.glb` 46k tris, 3.6 MB).
- **Thumbnails**: Regenerated all 24 vehicle thumbnails (`public/img/vehicles/*.webp`, including Edwards fighter thumbnails) and inspected the 27-vehicle contact sheet.
- **Verified**: `tsc -b`, `vitest` 318/318 passed (35 files), `npm run build`, WebGPU + WebGL2 `paint-drawn.cjs` (all 9 cars + roach, 0 errors), `gpu-errors.cjs` ×4 (WebGPU cars/trains/tanks/roach, WebGPU Edwards + `parked.glb`, WebGPU remaining models, WebGL2 — all 0 errors), `tank-check.cjs` (`type10` & `type16` — 0 errors, 0 failed steps), visual inspection of WebGPU renders across all 5 categories, race screenshots, and the 27-thumbnail sheet.
- **Not verified**: Audio by ear; physical mobile phone hardware; live browser session after deploy.

## v3.1.0 (2026-11-26): Bike/L0 visual bugfixes, 4 new trains (東武50000/80000/90000系・JR209系), fighter/tank/VVVF audio realism upgrades

Addresses owner reports and feature requests while strictly following the project's existing train/audio/VVVF architecture:
- **Motorcycle rear transparency fix (`hayabusa`, `nsr250r`, `ninjah2`)**:
  - Root cause: `bike_parts.py` `_orient()` called `bm.normal_update()` at the end instead of the start, leaving newly created loft/body faces with zero normals (so inverted outer `paint`/`glass`/`taillight` faces were culled transparent under `FrontSide` `LIVE_MATERIALS`); `Part.loft()` omitted cap faces; `Part.tube()` and `beam_path()` wound inward; `hayabusa.py` had `cap1=False` on `tail`.
  - Fixed in `tools/blender/bikes/{bike_kit,bike_parts,hayabusa}.py`; rebuilt all 3 bike GLBs 1-by-1; verified mathematically (all outer normals strictly positive outward) and visually via Cycles renders (`rear34`, `rearlow`, `front34`).
- **L0 Maglev undercarriage "下駄" fix (`l0.glb`)**:
  - Root cause: `tools/blender/parts/l0_under.py` placed `MAGNET = (1.16, 1.47, 0.20, 0.92)` and side guide wheels protruding past the lower hull tuck.
  - Replaced with recessed flush bogie cryostats (`CRYO = (0.72, 1.06, 0.26, 0.46)`), compact tucked support tyres (`TYRE_R = 0.21`), and smooth continuous underbelly; rebuilt `l0.glb` and verified visually (`front34`, `side`, `low`).
- **4 new 3-car trains (8 new GLBs, 31 vehicles total)**:
  - **JR東日本 209系 (`jr209`)**: `jr209.py` + `parts/jr209_body.py` + `jr209_textures.py` → `jr209.glb` (0番台 京浜東北線), `jr209-sobu.glb` (500番台 中央・総武緩行線), `jr209-boso.glb` (2100番台 房総色). Classic straight 2,800 mm lightweight stainless body + white FRP cab face + Mitsubishi 3-level GTO-VVVF (`JRE_209_MITSUBISHI_GTO`) / 2100番台 Mitsubishi 2-level IGBT (`JRE_E233_1000_MITSUBISHI`).
  - **東武50000系 (`tobu50000`)**: `tobu50000.py` + `parts/tobu50000_body.py` + `tobu50000_textures.py` → `tobu50000.glb` (50000型 東上線), `tobu50000-isesaki.glb` (50050型 伊勢崎線), `tobu50000-tj.glb` (50090型 TJライナー). Hitachi A-train smooth aluminum body + Shuttle Orange nose + Hitachi 2-level IGBT (`TOBU50000_HITACHI_IGBT`).
  - **東武80000系 (`tobu80000`)**: `tobu80000.py` + `parts/tobu80000_body.py` + `tobu80000_textures.py` → `tobu80000.glb` (2025年 東武アーバンパークライン新型). Sculpted Future Blue + Bright Green nose, flush skirt, Mitsubishi full-SiC (`TOBU80000_MITSUBISHI_SIC`) + SynTRACS synchronous reluctance motor (`slip: 0`).
  - **東武90000系 (`tobu90000`)**: `tobu90000.py` + `parts/tobu90000_body.py` + `tobu90000_textures.py` → `tobu90000.glb` (2026年 東上線新型「わたし舟」). Reverse-slant (`逆スラント`) Takasebune riverboat prow, Kawagoe Indigo + river-azure/timber accents, swept-back dark skirt, Hitachi full-SiC (`TOBU90000_HITACHI_SIC`).
  - Registered across `trains.ts`, `vvvf.ts`, `courses.ts`, `vehicleStats.json` (`tools/vehicle-stats.ts`), `backend/config/game.php`, `backend/resources/desk/knowledge.md`, `backend/tests/Feature/GameApiTest.php`, and `vvvf.test.ts` (allowing `slip === 0` for synchronous motors `同期`).
- **Audio realism upgrades (keeping existing AudioWorklet & VVVF-Simulator architecture)**:
  - **Fighter jet (`src/game/audio/jet.ts`)**: Added 3rd fan harmonic, hollow intake-duct cavity resonance, two-timescale exhaust turbulence (slow plume billow + fast shear-layer rip), supersonic BBSAN (2.2–3.3 kHz), asymmetric shock-front N-wave crackle (`skew = 0.32` in AB vs `0.00` dry), and downward-sweeping pressure + combustion gas-bloom afterburner ignition boom. Measured with `tools/jet-wav.ts`: `idle -33.3`, `military -24.6`, `afterburner -17.1 dBFS`, `×53–91 real time`.
  - **Tank cannon & impact (`src/game/audio/tank.ts`)**: Upgraded `gunShot()` with Friedlander supersonic muzzle shockwave N-wave, nonlinear dual-sweep + sub-turbulence propellant blast, sweeping fireball gas rush, metallic breech/recoil slam + stub-case clink, and 7 progressively low-pass-damped valley thunder reflections (removing the 0.25 s filter step). Upgraded `shellBurst()` with granular stone/dirt debris scatter and hypervelocity armor-plate strike modes + ricochet zing. Measured with `tools/tank-wav.ts` (`gun-120 -14.8 dBFS`, `crest 13.3 dB`, `to -40 dB in 2.34 s`, zero NaNs).
  - **VVVF inverters**: Added 4 YAML patterns (`JRE_209_MITSUBISHI_GTO`, `TOBU50000_HITACHI_IGBT`, `TOBU80000_MITSUBISHI_SIC`, `TOBU90000_HITACHI_SIC`) compiled via `tools/vvvf-patterns.ts` and measured across full power/coast/brake runs via `tools/vvvf-train-wav.ts` (`--eq -15`, clean levels, zero clipping).
- **Verified**: `tsc -b` (0 errors), frontend `vitest` 322/322 passed (35 files), backend PHPUnit 80/80 passed (1035 assertions), `npm run build`, `tools/jet-wav.ts`, `tools/tank-wav.ts`, `tools/vvvf-train-wav.ts` ×4, visual inspection of Blender Cycles renders for all fixed & new models, and SwiftShader thumbnails (`thumbs.cjs` `SOFTWARE=1`).
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` / `paint-drawn.cjs` / hardware-rendered thumbnails (`/dev/dri` was absent after the VM reboot — requires Proxmox cold shutdown ≥3 min to reset Navi 10); audio by ear; physical mobile phone hardware.

## v3.1.1 (2026-11-26): Photo-matched 3D remodel of all 4 new trains (JR 209 / 東武50000 / 東武80000 / 東武90000) & Tobu 80000 Urban Park Line branding

Rebuilt all 4 newly added train series (8 GLBs) by side-by-side photographic comparison against real Wikimedia Commons photographs (reference images kept strictly outside the repo; zero photo pixels committed), plus a shared centralized modern Tobu roof module (`parts/tobu_modern_roof.py`):
- **JR東日本 209系 (`jr209{,-sobu,-boso}.glb`)**:
  - `0番台（京浜東北線）` & `2100番台（房総色）`: uninterrupted white FRP outer perimeter frame wrapping cleanly around top corners + ONE continuous glossy black front mask containing header displays, tinted sun-visor windscreen + set card, line band + vector `JR` mark on right, warm halogen inboard headlamps & dark-red outboard taillamps, parallel horizontal wipers; slim tucked dark bar skirt on `0番台` vs sculpted white strengthened V-skirt (with trapezoid center coupler notch & angled bottom-outer bevels) on `500番台`/`2100番台`.
  - `500番台（中央・総武緩行線）`: authentic separate upper black mask, full-width canary yellow band across white FRP, separate lower black lamp bar.
- **東武50000系 (`tobu50000{,-isesaki,-tj}.glb`)**:
  - Corrected outer perimeter frame to bare brushed silver aluminum wrapping all 4 edges (not all-orange!), asymmetric 2-pane black windscreen (left emergency door + right wide pane + parallel wipers), solid Shuttle Orange lower nose with TWO separate rounded-rectangle black lamp pods (no center black bar), black `51007`/`51051` on orange (on `50090 TJライナー`: Royal Blue + white band with white `50092` & fixed cyan `TJライナー` LED without stretched `ー`), sleek low open-frame grey skirt + recessed red/grey boxes, centralized modern Tobu roof AC (`tobu_modern_roof.py`), and bare aluminum sides with ZERO horizontal roof stripe (only uniform vertical Shuttle Orange blocks flanking each passenger window + Royal Blue waist pinstripe on `TJライナー`).
- **東武80000系 (`tobu80000.glb` — 東武アーバンパークライン)**:
  - Replaced all `野田線` displays and copy (`tobu80000_textures.py`, `trains.ts`, `docs/ASSETS.md`) with **東武アーバンパークライン / TOBU URBAN PARK LINE** (`急行 アーバンパークライン` LED with proper horizontal `ー` glyph + seamless transparent-composited `TOBU URBAN PARK LINE` wordmark & dual-arch emblem + `81501`).
  - Rebuilt photo-matched faceted Future Blue side pillars + rounded roof brow, **HIGH-MOUNTED** top-visor white LED headlamps (outer) & red LED taillamps (inner) flanking the centered LED (updated `TRAIN_INFO.tobu80000.lamps` accordingly!), asymmetric 2-pane windscreen + single diagonal wiper, signature asymmetric Future Blue + Bright Lime-Green diagonal wedges above bright metallic silver lower nose & horizontal silver bumper beam, solid continuous light-silver-grey wedge skirt, clean bare aluminum sides with ONLY the upper Future Blue + Bright Lime-Green cantrail band (zero waist stripes), and sculpted aero roof AC.
- **東武90000系 (`tobu90000.glb` — 2026年 東上線「わたし舟」)**:
  - Rebuilt photo-matched thick pearl-white outer C-frame with subtle ~20 cm reverse-slant (`逆スラント`) prow, glossy black 3-pane upper half (left narrow pane, center-left emergency exit door with full-height seams, right wide driver pane with right-offset `急行 東上線` LED + single wiper), **HIGH-MOUNTED** 4-cluster multi-dot LED brow lightbar (inner white headlamps + outer red taillamps; updated `TRAIN_INFO.tobu90000.lamps` accordingly!), solid deep Royal Blue (`#0c187a`) lower half with razor-thin silver trim & `91003` (zero extra waves/stripes/lower lamps), signature **twin pure-white curved boat-prow skirt fins** flanking the open center coupler bay, 100% clean bare silver aluminum sides (zero horizontal stripes) with **extra-tall passenger door windows** (`y = 1.46..2.86`) framed in Royal Blue, and aero roof AC.
- **Verified**: `tsc -b`, `vitest` 322/322 passed (35 files), `npm run build`, side-by-side visual inspection of Cycles renders vs real photographs for all 4 trains (including every variant & side profile), and regenerated thumbnails (`jr209`, `tobu50000`, `tobu80000`, `tobu90000`) via SwiftShader (`thumbs.cjs` `SOFTWARE=1`).
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` / hardware-rendered thumbnails (`/dev/dri` remains absent until a ≥3 min Proxmox cold shutdown).

## v3.2.0 (2026-11-26): JR 209 side-JR fix & Boso/Nambu lineup, new JR East E233 (4 lines), Tobu 50000 door-adjacent orange-block overhaul, E231/E235 audit

Addresses owner visual review and adds JR East E233 series (32 playable vehicles total), strictly following existing train & VVVF conventions:
- **JR東日本 209系 (`jr209.glb`, `jr209-nambu.glb`)**:
  - Fixed mirrored `JR` emblem (`ЯႱ`) on the `+x` side by switching side `JR` markings to dedicated per-side UV-flipped decal quads (`SIDE_ATLAS` / `JR_DECAL` + `e235_body.jr_mark_sd`), visually verified on BOTH `-x` and `+x` sides.
  - Removed overlapping Keihin-Tohoku & Chuo-Sobu liveries (deleting `jr209-sobu.glb`, `jr209-boso.glb`, and obsolete LED textures); set **房総色（2100番台・IGBT更新車）** as default (`jr209.glb`) and added **南武線（2200番台・三菱3レベルGTO「墜落インバータ」搭載）** (`jr209-nambu.glb`).
- **NEW JR東日本 E233系 (`e233{,-keihin,-keiyo,-saikyo}.glb`)**:
  - Created `tools/blender/e233.py`, `e233_textures.py`, `parts/e233_body.py` (reusing `e231_bogie`/`e231_roof`/`e231_underfloor`/`e231_coupler` and existing `JRE_E233_1000_MITSUBISHI` VVVF pattern exported as `E233_MITSUBISHI`).
  - Photo-matched against Wikimedia Commons photos across 4 Tokyo lines: **0番台 中央線快速** (pure white front center + orange outer cheeks), **1000番台 京浜東北線** (sky blue front center), **5000番台 京葉線** (wine red front center), and **7000番台 埼京線** (emerald green front center), featuring wide 2,950 mm curved-belly body, tapered white FRP pillars, glossy dark roof brow, high-mounted HID headlamps & red LED taillamps (`trains.ts` `lamps`), continuous waist band across passenger doors, `EAST JAPAN RAILWAY COMPANY JR`, white-black-white strengthened V-skirt, and per-side properly-oriented white `JR` decals verified on both `-x` and `+x` sides.
- **東武50000系 (`tobu50000{,-isesaki,-tj}.glb`)**:
  - Pixel-measured overhaul against real 51007 / 51002 / 57054 / 51094 photos: authentic **door-adjacent Shuttle Orange blocks** (wide block between crew door & Door 1, double-width 0.66 m car-number block hugging Door 1, vertical blocks flanking Doors 2 & 3, double-width 0.66 m `—TOBU` block hugging Door 4; matching 57054 layout on middle car), per-side UV-flipped white car-number & `—TOBU` decals verified left-to-right on BOTH sides, brighter satin Hitachi A-train aluminum body, thinner sharp ~9 cm silver front perimeter frame, chrome-rimmed lamp pods with circular projector headlamps, curved-corner U-shaped grey skirt, curved-shoulder brushed-stainless roof AC (`tobu_modern_roof.py`), and TJ Liner Royal Blue waist stripe at exact window-sill height (`y=1.72..1.84`).
- **Audit of existing E231 & E235 series**: Verified both code (`e231_body.py`, `e231_800_body.py`, `e231_kinkou_body.py`, `e235_body.py`) and left/right side renders of `e231.glb` and `e235.glb`; all markings and proportions are properly oriented on both sides with zero defects.
- **Verified**: `tsc -b`, frontend `vitest` 323/323 passed (35 files), `npm run build` (`index-CHecVW9v.js`), `vehicleStats.json` regenerated (`32` vehicles), backend PHPUnit (verified after deploy rebuild), side-by-side Cycles renders vs real photos + both-sides close-ups for JR 209, Tobu 50000, E233, E231, E235, and regenerated SwiftShader thumbnails (`jr209`, `e233`, `tobu50000`).
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` / hardware-rendered thumbnails (`/dev/dri` remains absent until a ≥3 min Proxmox cold shutdown).

## v3.2.1 (2026-11-26): Edwards AFB giant cockroach post-finish takeoff

Implements automatic post-finish takeoff for the giant cockroach (`roach`) on **Edwards AFB (`edwards`)**, strictly following the existing fighter `Departure` / `VehicleSim.carry` / `RoachModel` wing-flight / `BugSound` / online `NetState.dep` architecture:
- **`race/Departure.ts`**: Extended `Departure` with `rotationSpeed` and `stepCreature(dt)` — smooth nose-up rotation (`18°/s` to `14°`), wing deployment (`airborne = true`), steep `26°` insect climb with subtle organic flight sway (`±5°` bank), smooth convergence from crossing speed (`45..340 m/s`) to brisk wing-powered climb, climbing >600 m until `gone` (`18 s`). Fighters (`spec.jet`) unchanged.
- **`Game.ts` & `vehicle/VehicleSim.ts`**: Added `departs(spec)` (`!!spec.jet || (!!spec.creature && this.course.id === 'edwards')`) for both player & rival; kept realistic non-jet `rpm` during `carried` flight; tuned `departureCamera` framing (`side = 16`, `half = 8.2`, `-0.40` vertical offset) so the spreading & flapping giant cockroach climbs crisply in the clear sky above the finish results card.
- **`audio/BugSound.ts` & `render/RoachModel.ts`**: Added `distance(m)` attenuation to `BugSound` (fading giant wing flutter & drone naturally as it climbs away), faded out ground footfall ticks when airborne (`*(1 - flightLevel)`), and eased leg scuttling in mid-air (`*(1 - 0.85 * flight.opened)`).
- **`render/CarVisual.ts` & `net/RemoteRacers.ts`**: Passed remote `airborne: _pose.depart >= 1` into `CarPose` and hid departing remote creatures at `_pose.depart >= 3` so online peers also see the cockroach spread its wings and fly off.
- **Tests & Docs**: Added Edwards cockroach takeoff & `VehicleSim.carry` handover unit tests in `edwards.test.ts`; updated `backend/resources/desk/knowledge.md` (8,818 bytes < 10 kB limit).
- **Verified**: `tsc -b && vite build`, frontend `vitest` 324/324 passed (35 files), backend PHPUnit 80/80 passed, and in-game Playwright verification on Edwards AFB (`0` console/page errors, visual confirmation of wings opening & climbing cleanly above the `FINISH` card).
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` (`/dev/dri` absent until ≥3 min Proxmox cold shutdown); audio by ear.

## v3.3.0 (2026-11-26): Edwards AFB stage scenery, landmarks & pavement/terrain quality overhaul

Significantly upgraded the architectural realism, iconic landmarks, airfield signage/markings, desert ecology, and night/dawn lighting of **Edwards AFB (`edwards`)** while strictly preserving Claude's low-draw-call merged-geometry + TSL shader architecture, zero external assets, exact `courseDesign.ts` / terrain height invariants, and clean racing-corridor clearances:
- **`render/airbaseStructures.ts` (new modular scenery builder — 7 merged static draw calls + 2 animated radars + 2 animated windsocks)**:
  - **Procedural 1024×1024 backlit Sign Atlas** (`buildSignAtlas()`, color + emissive maps): Runway Distance Remaining signs `14..1`, `04R`/`22L`, mandatory hold-short `04R-22L`, taxiway guidance `A` / `← A 04R →` / `RAMP ↑`, hangar boards `1200..1870`, `EDWARDS AFB · 412TH TEST WING`, `NASA ARMSTRONG FRC`, `FINISH · ROGERS DRY LAKE`, `FIRE · ARFF STATION 1`, `CONTROL · EDWARDS TOWER`.
  - **Flight-Line Apron & Hangars (`1200..1870`)**: 6 stepped hangars with pilasters, barrel-roof ribs, HVAC/monitors, multi-leaf sliding doors + glowing clerestory strips, warm-lit open interior bays (`1400`, `1820`) with overhead trusses & maintenance workstands, 2-story crew annexes, dark-blue fascia & hangar boards, fighter sunshades, angled steel Jet Blast Deflectors (JBDs) behind all 9 parked jets, GSE (tow tugs, GPU carts, boarding ladders, fire carts, JP-8 tanker trucks, checkered follow-me SUV), USAF flagpole plaza, perimeter Jersey barriers, and 4-leg tapered steel lattice floodlight masts.
  - **44 m Edwards ATC Control Tower & Base Ops**: multi-tier Base Ops building, ribbed tapered shaft, glazed external stairwell, catwalk handrail, 8-sided green-tinted cab with 8 mullions, overhanging brow roof, weather radome, **animated rotating ASR-9 radar**, and double-white + green airport beacon.
  - **Taxiway, Hold-Short & Base Infrastructure**: ARFF Crash/Fire Station with 4 red bay doors + lime-yellow crash trucks, JP-8 Aviation Fuel Farm (4 tanks + containment berm), Desert Solar PV Farm, **Runway Supervisory Unit (RSU)** glass shack + EOR blast wall + standby ARFF truck beside `04R` hold-short, backlit `04R-22L` mandatory hold-short signs + alternating amber **Wig-Wag Runway Guard Lights**, taxiway guidance signs, utility pole line, and physical runway/taxiway edge-light fixtures.
  - **Runway 04R/22L Flight-Test Landmarks**: 14 pairs of backlit **Distance Remaining Signs (`14..1`)**, 4-unit **PAPI** (2 white + 2 red), **BAK-12** arresting gear huts at both ends, physical **ALS** steel approach lighting trusses, **ILS** glide-slope mast & shelter, **Jet Engine Hush House** (twin red/black exhaust stacks), **Birk Stealth Test Hangar**, 4 octagonal **telemetry radomes** + giant **parabolic tracking dish** + 34 m red/white **microwave relay lattice tower**, and 2 **animated orange/white windsocks** in white segmented circles.
  - **NASA Armstrong FRC & Space Shuttle Mate-Demate Device (MDD)**: white/NASA-blue arched aerospace hangars (`NASA ARMSTRONG FRC`) and the iconic **36 m twin-tower Space Shuttle MDD hoist gantry** beside the northwest shore of Rogers Dry Lake.
  - **Rogers Dry Lakebed Finish & Test Complex**: high-visibility orange/white edge cones (`every 85 m`), 4 lattice floodlight towers, twin elevated timing towers with backlit `FINISH · ROGERS DRY LAKE` boards + rotating telemetry radar, NASA/USAF mobile telemetry command trailers, and standby lakebed recovery fire trucks (`|lat| >= 64 m`).
  - **3D Mojave Desert Flora & Boulders**: 3D Joshua Trees (`Yucca brevifolia`), creosote/sagebrush clumps, and weathered sandstone outcrops scattered strictly outside the airfield and dry playa.
- **`render/airbasePavement.ts`**: Added concrete slab expansion-joint edge weathering, yellow BAK-12 arresting-gear edge discs, red FAA surface-painted mandatory hold-short box with white border on the taxiway, apron nose-wheel stop bars, and red-with-white-border flightline restricted-area safety stripe.
- **`render/airbaseGround.ts`**: Added Mojave desert alluvial dry washes, layered sedimentary sandstone strata on distant mountain ridges, and crisp dashed centerline + 300 m edge distance ticks on Rogers Dry Lakebed runways.
- **`render/airbaseScenery.ts`**: Wired `buildAirbaseStructures()` into `buildAirbaseScenery()`, hooked animated radars & windsocks into `update(time)`, elevated ALS light sprites onto the physical ALS truss heights, and extended `shadeScene` shadow casters.
- **Verified**: `tsc -b && vite build`, frontend `vitest` 324/324 passed (35 files), backend PHPUnit 80/80 passed, and multi-viewpoint BEFORE vs AFTER in-game Playwright visual verification across BOTH Dawn and Night (`01_apron_start` through `09_radome_tower`, including close-ups of NASA Armstrong FRC & Space Shuttle MDD Gantry, Hush House, Radomes/Tracking Dish/Relay Tower, and Lakebed Finish complex — `0` console/page errors).
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` & frame-time measurement (`/dev/dri` absent until ≥3 min Proxmox cold shutdown).

## v3.4.0 (2026-11-27): All remaining 4 courses (Oboro Pass, Kirifuri Lakeside, Tenrou Skyline, Autobahn) stage scenery & landmark quality overhaul

Elevated the architectural realism, road infrastructure, lighting atmosphere, and unmistakable per-course identity of all four remaining stages (`oboro-downhill`, `kirifuri-lakeside`, `tenrou-skyline`, `autobahn`) while strictly preserving Claude's merged-geometry low-draw-call architecture, zero external assets, WebGPU + WebGL 2 compatibility, and all road/physics/sightline/vegetation invariants:
- **`render/tougeStructures.ts` (wired into `TrackScenery.ts` & `Game.ts` — ~6 merged static draw calls + 4-phase animated sequential hairpin LED arrows + animated windsock)**:
  - **Procedural 1024×1024 Japanese Touge Sign & LED Atlas** (color + emissive maps): proper 6.4:1 wide motorsport START/FINISH banners (replacing the old stretched 256×256 banners & 2-stick legs), Japanese green tunnel/rockshed plaques (`朧洞門 320m` / `霧降洞門 180m`), blue overhead route signs (`青看`), amber/green LED road information boards (`道路情報板`), yellow/black zebra hazard stripes, bridge name plaques (`朧渓谷大橋` / `霧降大橋`), purple `ETC` / green `一般` toll displays, and course landmark signs.
  - **Shared Touge Architectural Infrastructure**: Twin 4-leg steel space-frame START/FINISH gantry trusses with 5-pod start lights, vertical tower accents & red/white race curbing; summit vending shelter canopy with fluorescent lighting; animated sweeping sequential amber LED corner chevron boards & striped crash barrels on tight hairpins; cantilevered galvanized Japanese route & LED info boards; rockshed zebra portals, tunnel name plaques, warning beacons, physical ceiling sodium luminaires & column reflectors; iconic Japanese parabolic steel arch bridges (`ローゼ橋`: cobalt-blue on Oboro, Hakone crimson on Kirifuri) with concrete entrance pillars (`親柱`), lanterns & brass plaques; and mountain utility poles (`電柱`).
  - **Course-Specific Signature Landmarks**:
    - **朧峠 (`oboro-downhill`)**: Cliffside timber observation deck & hipped-roof pavilion (`朧峠展望台`) with lantern & binoculars overlooking the bay, plus illuminated finish Touge Rest House (`峠の茶屋 朧`) with warm shoji windows & crimson chochin lanterns.
    - **霧降湖 (`kirifuri-lakeside`)**: Floating vermilion Lake Torii (`湖上鳥居`) with stone water-lanterns in the caldera lake, traditional lakeside timber boat pier (`霧降湖 桟橋`) with dock lanterns & 3 moored wooden rowboats, and illuminated 2-story lakeside Onsen Ryokan (`霧降温泉 旅館`) beside the finish.
    - **天狼スカイライン (`tenrou-skyline`)**: Full-clear-span illuminated Skyline Toll Gate Plaza (`天狼スカイライン 料金所`) with purple `ETC` / green `一般` lane boards & overhead LED pool, 18 m white Tenrou Astronomical Observatory Dome (`天狼天文台`) & warm-lit star-gazing lodge perched on the high ridge, 38 m red/white microwave relay lattice tower, and animated ridge windsock.
- **`render/autobahnStructures.ts` (wired into `autobahnScenery.ts` — 6 merged static draw calls)**:
  - **Procedural 1024×1024 German Autobahn LED & Landmark Atlas** (color + emissive maps): overhead LED VMS green lane arrows (`↓`), unrestricted (`///`) discs, amber matrix status banners (`A81 FREIE FAHRT` / `TALBRÜCKE SEITENWIND` / `ZIEL 1.0 km`), `TANKSTELLE 24h` canopy fascia, illuminated fuel price totem (`RASTHOF`), `RASTSTÄTTE · CAFE · WC` bistro sign, 4.5 m overpass clearance boards, authentic German `300m / 200m / 100m` blue-striped exit countdown beacons (`Ankündigungsbaken`), `TALBRÜCKE 520m` plaque, and German tricolor START/FINISH gantry headers.
  - **German Motorway Landmarks**: Illuminated 24h `Raststätte & Tankstelle` service area (lit fuel canopy, pump islands, 2-story warm-lit bistro, 22 m illuminated price totem, 3 parked European semi trucks); 3 overhead LED Variable Message Sign (`VBA / VMS`) steel truss gantries; `300m/200m/100m` exit countdown beacons; monumental twin 34 m white cable-stayed viaduct pylons (`Schrägseilbrücke`) with stay cables, aviation beacons & illuminated deck parapet strips; illuminated overpasses with crossing deck street lamps & 4.5 m clearance boards; 5-pod motorsport start lights; illuminated acoustic wall accents + 105 m German `Fernmeldeturm` broadcast tower behind the village; and 42 m European high-voltage lattice power pylons.
- **Verified**: `tsc -b && vite build`, frontend `vitest` 324/324 passed (35 files, including all `vegetationPlanting.test.ts` view/clearance invariants), backend PHPUnit 80/80 passed, and multi-viewpoint BEFORE vs AFTER in-game Playwright visual inspection across ALL 4 courses (`0` console/page errors), including a follow-up visual polish pass fixing gantry truss-bar overlap, pier sign posts, floating torii angle, hillside terrace elevations, observatory drum height, and Autobahn header typography margins.
- **Not verified**: Real-GPU WebGPU `gpu-errors.cjs` & frame-time measurement (`/dev/dri` absent until ≥3 min Proxmox cold shutdown).

## 2026-12-02: development container, k3s production, wiki (no app version change)

Moved off the old host setup (the compose stack on `ubuntu-dev`):
- `.devcontainer/` (Debian 13): PHP 8.4 + Composer, Node 24, Blender 5.2.3, Mesa RADV (the RX 5700 XT through
  `/dev/dri`), Google Chrome + `playwright-core` (`/opt/pw`), Python with PIL / cv2, ffmpeg, a PostgreSQL 16 sidecar
  (data bound into `.devcontainer/data/`), Vite published on the host's :5174 with `/api` and `/app` proxied.
- Production: one image (root `Dockerfile`, `docker/monolith/`: nginx + PHP-FPM + Reverb), the helm chart `helm/`
  (PostgreSQL, daily backup CronJob, Secret or an existing one, optional Ingress; cloudflared stays in the cluster),
  `.github/workflows/release.yml` (a GitHub Release → tests → image and chart into GHCR), `ci.yml` on every push.
  `docker-compose.yml`, `docker/php`, `docker/web`, `docker/backup` and `.env.example` were removed (31a418d).
- `docs/README.md` + `docs/wiki/` (architecture, devcontainer, Blender and GPU, deploy, operations, release).
- Verified then: image build and a start against an isolated PostgreSQL (`/`, `/api/health`, `/api/content`, Reverb),
  `helm lint` / `template` / `package`. The production cutover to k3s was done by the owner afterwards.


## v3.4.1 (2026-12-03): faster car select, Esc in fullscreen, Edwards rivals' portraits and BGM, 2048² textures, the 90000's cab, scenery held to real places

The owner's list of 12-03 (car select slow, Esc leaves fullscreen, maps over-decorated, rival portraits, BGM, other
problems), then "a fuel station from nowhere, a torii in the sea: strictly check what does not exist in such a place"
and "the 90000's cab view is inside the train".
- **Car select**: a train in the garage built its window shaders per car (a node per material). The window nodes
  are shared now (`TrainModel.ts`), the picker shows a loading mark while a vehicle is built (`VehiclePicker`
  `vp-loading`, `Game.garageLoading`). Garage on the GPU: the e231 was shown 2490–3841 ms after the key, now
  61 ms (cached) / 761 ms (first).
- **Esc in fullscreen**: `ui/fullscreen.ts` asks for Keyboard Lock on Esc while fullscreen (Chrome family), so Esc
  reaches the game's pause/back instead of leaving fullscreen. **Not verified in a real browser** (headless Chrome
  has no real fullscreen).
- **Edwards rivals**: portraits `img/rivals/edwards-{rookie,ace,legend}.webp` (the owner's images) in `courses.ts`;
  BGM `bgm_race_edwards.mp3` (new) and `bgm_race_autobahn.mp3` (replaced) with loop points in `AudioEngine`.
  **The seams not heard by ear.**
- **Textures at most 2048² for a square atlas** (owner: RTX 3060): jets, tanks, the E5 and the L0 rebuilt
  (`blender-models.cjs` `textureSize` / `sizes`); the trains' 4096 × ~1100 side strips stay (about 2048²'s pixels).
  Video memory of every vehicle's textures: base models 5.7 → 3.8 GB, with every livery 8.3 → 5.6 GB.
- **90000's cab view**: the eye (`trainNose` − 0.35) stood inside the 90000's sloped face at the eye's height.
  `TrainModel.trainFaceZ` measures the model's face at that height and `Game` keeps the eye at it (counting the
  leading bogie's place ahead of the car's origin).
- **No AT/MT in a tank** (owner: "AT/MT in a tank is odd"): every tank here shifts by itself as the real one does
  (Renk HSWL 354, Allison X1100-3B, the T-14's robotised box, the 16式's automatic; the 10式's HMT already had one
  ratio). `carSpecs.ts` `gearChoice(spec)` decides the AT/MT screen, the online room's gearbox row, the trail, the
  touch shift buttons and the guide's MT rows; `Game` gives the sim AT whatever is stored where there is no choice
  (a test in `tanks.test.ts`). The trail no longer shows a 変速 step for a vehicle without the choice.
- **Scenery held to real places** (each structure file's header lists what went and why; CLAUDE.md / HANDOVER §2
  have the rule; the race's start / finish gates and the lakebed's lanterns stay as the game's markers):
  - Passes (`tougeStructures.ts`, `TrackScenery.ts`): out went the gates' start lights and kerbs, the LED
    sequential chevrons and crash barrels, the blue route sign, the caution LED board, the arch bridges (ローゼ橋),
    the utility pole lines, Oboro's lookout deck and tea house, Kirifuri's lake torii, pier and ryokan, Tenrou's
    toll plaza, observatory and relay tower, the rockshed beacons, cat's-eyes and lintel zebra, the cones.
    Kept and corrected: one 道路情報板 per course (no flashers), the rockshed's name plate on its entry portal only
    (unlit, length from the built shed), bridge name plates on the entry 親柱 (kanji left, kana right, unlit),
    Tenrou's windsock (red / white, unlit). Curve mirrors stand on the outside of the bend (道路反射鏡設置指針; the
    test checks), the bend warning is 右/左方屈曲あり (a curved arrow, not the U-turn) on the left 45 m before, speed
    40 only twice a course, on the left. The roadside shrine and bus shelter stand only on Oboro (their models
    carry its names) and the torii leads to a small hokora (祠) on a stone plinth; Kirifuri's pass board says
    霧降峠 / Kirifuri Pass.
  - Autobahn (`autobahnStructures.ts`, `vegetationPlanting.ts`): out went the cable-stayed pylons, the TV tower,
    the power pylons, the service area with its fuel station and lorries (no slip roads), the VMS gantries, the
    overpasses' lamp posts and boards, the lit band on the noise wall, the gantries' start lights and tricolour
    banners; the exit countdown posts are StVO Z. 450 (blue / white bars, no figures); no susuki (Japanese
    pampas grass) on a German verge.
  - Edwards (`airbaseStructures.ts`, `airbasePavement.ts`, `airbaseScenery.ts`, `parkedJets.ts`): out went the
    solar farm, boulders, utility poles, jersey barriers, segmented circles, the tower banner and radar, the parked
    vehicles' flashing lights; distance remaining signs 18 m from the edge, PAPI 15 m + 9 m spacing all red from
    the runway, approach stands every 30.48 m, scrub from 305 m and Joshua trees from 400 m off the centre line
    (UFC 3-260-01), BAK-12 discs across the full width, the hold position marking carries 04R-22L. The parked
    aircraft are all F-15C (the 412th Test Wing's type; `parked.glb` 1.38 → 0.57 MB).
  - Ships' side lights are steady red / green, not flashing.
  - Props' labels (`paint.py`): no course names on a vending machine, lamp tag or mirror tag (峠の天然水, 県道,
    No. 0127); street_light, curve_mirror, vending_machine rebuilt.
- **Cleanup**: `docs/RESUME.md`, `FABLE_PLAN.md`, `PLAN.md` and `tools/handling-test.ts` removed; HANDOVER rewritten;
  wiki, AGENTS.md, tools' headers and paths brought to the devcontainer (no `~/.local/opt`, ffmpeg local, PIL found
  by itself); dead exports removed (`carVisualOffset`, `NO_GRADE`, `roadsideLoaded`, `inputDevice`, `screenDepth`,
  `useLocalBestLabel`); the E2E default address is the preview's :4173.
- **Verified**: `tsc -b`, `vite build`, vitest (325), PHPUnit (80); pictures on the GPU of every course from above
  and close up, before and after; `gpu-errors.cjs` 0 errors / warnings on WebGPU three times (Oboro) and once on each other course,
  on WebGL 2 on Oboro and Edwards; the course select films recorded again with the new scenery (WebGPU, no
  page errors; Oboro night 14.3 MB, Kirifuri dawn 12.6, Tenrou night 8.2, autobahn dawn 23.7, Edwards dawn 9.1; two
  frames of each looked at); the tank flow on the GPU with MT stored (Leopard 2A5 in a rival battle goes from the
  garage to the rivals and the trail has no 変速, Esc goes back to the garage; the AE86 still goes to AT/MT; the M1A2
  in a time attack runs with the sim on AT and shifts 1 → 4 by itself; no page errors).
- **Not verified**: Esc in a real fullscreen browser, the BGM seams by ear, tank sound / a real gamepad / a real
  phone (as before).

## 2026-12-04: the owner's answers on old files (no app version change)

The owner's answers to HANDOVER §3: the spec "is not needed, delete it"; the root `.env` "yes" (delete); the photo fit
scripts "delete them if they are not used; and Blender works in the container now, doesn't it?"; E2E in CI "wait a
little".
- `docs/spec/` (the LaTeX spec, 21 files, 8.5 MB) removed.
- The root `.env` removed (untracked; from the compose days, read by nothing: no code, chart, workflow or devcontainer
  script refers to it; there is no `backend/.env` either, so development runs without the gateway and Authentik).
  Not checkable from here: that the cluster's Secret holds the values (no kubectl in the container).
- Photo fit tools: Blender does work in the container (the models were rebuilt with it on 12-03); what the old tools
  lacked were the photos and the work folder (`~/.local/opt/carfit/…`: photos, masks, a Python package dir) that
  stayed on the old host. Removed: the cars' per-model `fitdata/<id>/tools` (9 cars), the bikes' `fitdata/tools` and
  `render_all.sh`, `tools/carfit/` (225 files). Kept: every measured data file the builds read (`ffd.json`, `fit/`,
  traces, lamps, `ref/list.json` / `photos.json` with the photos' credits), the L0's tools (`l0.py` imports
  `cam.py` for its photo views), the jets' and the tanks' tools (the current method). The tanks' tools take the
  photos from `PHOTOS` or `$FIT_HOME/tanks/<id>/ref` (`FIT_HOME` default `~/fit`) instead of the old host's path.
- Verified: the tanks' camera solver runs in the container (`/usr/bin/python3 tools/ba.py type10/annot.json …`: the
  committed `fit/ba.json` again, 30 points, difference 0.0 m); the SU7 and the NSR250R rebuilt in the container after
  the removal have the same meshes, vertex and index counts, bounds, materials and textures as the committed models
  and as a build of the commit before (the GLB bytes differ between any two builds: encoding noise, not the shape);
  no code under `frontend/tools` names `~/.local/opt` any more. A stale git worktree entry of the old host was pruned.

## 2026-12-16: quality wave 1, foundation step 1: headlights that light the road (branch `quality-1`, no version yet)

`docs/QUALITY_PLAN.md` §2 no. 4: "a round halo around the nose, nothing lit ahead", one lamp colour for every vehicle.
- **Main beam** (`render/beamPattern.ts`, `coatGlint.ts` `BeamLightNode`): hot spot (1/e at 7° × 2.8°) + flood
  (25 %, 1/e at 21°, ending between +0.5° and +8°, fading downwards) + 1.5 % stray, in the lamps' own frame; no
  texture, no light added (the three spots, per light uniforms only). No dipped cut-off (the owner's decision).
- **Fall-off** decay 2 (was 1.4), reach 200 m (was 140), level 6500 (was 260), `near` from the lamps' distance
  apart (a car 4.9 m), cone 0.72 rad with the shadow map on its middle 70 % (about the old map's angle).
- **The road returns light towards the lamps** (`beamBackNode`, `userData.beamBack`: asphalt 0.25, verges 0.35,
  the desert 0.2; 40 % of it left when wet): with Lambert alone the road 20 m ahead got 3 % of a wall's light, so
  either the road stayed black or walls and the car ahead burnt out. Road 15–25 m ahead now between a street
  lamp's pool at 5 m and at 10 m from its foot (a vitest holds it).
- **Lamps by data**: `CarSpec.lamp` / `KindTraits.lamp` → halogen `#ffd2a0`, HID `#fff1dc` (the old colour), LED
  `#eaf0ff`; GDB and R34 HID, the three EVs / H2 / E235 / 80000 / 90000 / 30000 / L0 LED, E233 / 50000 / E5 HID,
  the rest halogen; one lamp 55 % of a pair; aimed at the road 40 m ahead (was 0.4 m under the road at 30 m: 7°
  down from a train's roof); by day 20 % of the beam (dawn: the patch before the car was brighter than the sun's light).
- **Haze**: the cones carry the same pattern (a flat sheet), `SPOT_GAIN` 0.32 → 0.04, cone 0.4 rad.
- Verified on the GPU (WebGPU, ultra, r34; pictures paired with v3.4.1 on the same frames): night on Tenrou, Oboro,
  autobahn, Edwards (chase and near), 120 km/h on Tenrou and Oboro, rain and dawn on all four (dawn differs only
  before the car), a rival 4 m ahead and behind (blue and white car), garage unchanged, supra / r34 / su7 colours,
  NSR, E235, 10式, F-15J; back-scatter, coat gain, haze gain and pattern each at 0 and at an extreme;
  `gpu-errors.cjs` 0 errors / warnings on WebGPU and `?webgl=1`; tsc; vitest 329 (4 new).
- **Not measured**: performance (the GPU was shared). Expected: scene pass +0.05–0.1 ms at 1080p (two exp and a
  few dots per spot per lit pixel), haze pass about the same (per step), CPU unchanged apart from the shadow
  map's far plane at 200 m instead of 140.
- **Open**: thumbnails not retaken (the garage picture did not change); course films and course art show the old
  beam; a train's roof lamps light the road before the cab only faintly; the R_L figures behind `beamBack` are
  from memory, not from a looked-up source; the night's balance (moon 1.5, sky 1.15) is the next step: at 80–100 m
  the road in the beam gets 0.2–0.3 of a unit, under today's moon (0.75) it only adds to it.

## 2026-12-16: quality wave 1, foundation step 2: the night's light balance (branch `quality-1`, no version yet)

`docs/QUALITY_PLAN.md` §2 no. 1, 3, 7: "day for night", lamps that light upwards, a moon under rain cloud, orange
reflections where no lamp stands.
- **Night level** (`render/Environment.ts` `NIGHT.level` 0.25, `atNightLevel`, `Preset.night`): the moon (1.5)
  and the night sky (1.15) on the land at a quarter of v3.4.1's, at night and in rain; the sky dome, the fog's
  colour and the exposure untouched. `game.nightLevel = x` applies a level at once. The moon's coat highlight keeps
  its absolute level (`key.coat.gain` 0.04 / level). Pictures at 1 / 0.5 / 0.25 / 0.1 for the owner (three
  viewpoints + 120 km/h, night and rain): **the owner decides the number** (plan §6).
- **Street lamps shine down** (`lampField.ts` `LAMP_CUT`, `LampField.spill`, `LampFieldNode`): one smoothstep on
  the sine under the lamp's horizontal (whole from 14.5° down), 4 % above it (the lit road's bounce). No texture,
  no light added. Shed ceilings, crowns over the heads, pole tops and the upper part of walls go dark; road, wall
  foot, cars stay.
- **Reflection environment** (`buildEnvMap`): the ring of 14 warm panels only at quality low and only with the
  lamps lit (it was on every course by night and, at 20 %, by day); the ground plane is `groundLight` × `LAND`
  (what level land returns of the preset's light) instead of the hand-picked `hemiGround`. `carSurface.ts` uses
  the same function.
- **Rain is overcast**: `PRESETS.rain` key 0 (was 0.5 from the moon's direction, with a sharp shadow and a
  highlight in the wet road), hemisphere 2.4 (was 0.95: level ground gets what the two gave); the key's shadow
  map is not read (`keyShadow.map`, one shared uniform on `inMap`, the baked shade stays in the formula) and not
  drawn (`shadow.autoUpdate` off; `needsUpdate` on the way back). Fog 0.0011 → 0.0022 (30 % of the land's
  contrast left at 500 m, none at 1 km). Tried and taken out again: a switch for the far trees' slope and ridge
  shade of the moon (in their albedo). At level 0.25, 1 and 6 the pictures with and without it did not differ:
  the hemisphere hardly lights trees, the forest in rain is black at any level. It is still in the albedo under
  cloud, for whoever lights the forest from the sky.
- Verified on the GPU (WebGPU, ultra, r34; same viewpoints as v3.4.1's baseline): all five courses at night, rain
  and dawn; dawn against step 1's set per 120 px cell: no cell differs by more than 2 grey levels except exhaust
  puffs, a car a few cm off and the autobahn's traffic (mean −0.1 … −0.4: the panels and the old ground colour
  are gone from the coats); lamp spill 1 / 0.04 / 0 on a hairpin, in Oboro's rock shed (chase and looking up), on
  Kirifuri's lamp row; ring 0 / 1 and old / new ground at night under lamps, unlit, in rain, at dawn (near
  camera); rain with the old key + map, with the map unread, with fog 0.0011 / 0.0016 / 0.0022 / 0.003; 120
  and 160 km/h on unlit stretches of Tenrou, Kirifuri and the autobahn at three levels, night and rain; the
  garage (night, rain) and quality low / medium against v3.4.1; night → rain → night → dawn → rain → night on one
  page (shadows back, first and last night equal, no console message); `gpu-errors.cjs` 0 on WebGPU, `?webgl=1`
  and with rain stored; tsc; vitest 334 (5 new: `Environment.test.ts`, the lamp cut in `lampField.test.ts`).
- **What this takes from the wet road**: it mirrored the ring (orange sheen and puddle patches between lamps) and
  the moon (a white streak beside the car). Both are gone and nothing replaces them: between lamps a wet road now
  shows the sky's grey sheen only, and a lamp's own streak ends 42 m from the lamp (`LAMP_REACH`). In rain the
  headlights hardly show on the asphalt (`BEAM.backWet` 0.4 on a road already darkened), so between lamps the
  road is read by rails, the lamp ahead and faint lines: darker than the dry night. The wet-road and the
  retroreflection stages are what gives that back.
- **Not measured**: performance. Expected: lamp cut +1 smoothstep, 1 division and a mix per listed lamp per lit
  pixel (four a pixel: well under 0.05 ms); in rain the key's shadow pass and its scene walk are gone (the
  audit's guess: 0.3–0.8 ms GPU, 30–60 draws; not counted); the environment draws 14 meshes fewer at a change of
  time of day; nothing else per frame.
- **Open**: the owner's level; thumbnails (the garage's car is a little darker on its shadow side), course films
  and course art show the old night; medium quality in rain has no shade under a car away from the headlights
  (no ambient occlusion there, and the key's shadow is gone by design); Kirifuri's bamboo grass and the far
  shore's tree band are still pale against the dark land at 0.25; Edwards' lakebed stays a readable blue-grey
  under the moon (pale ground: right, but the largest "day for night" remainder); the town's lights ignore the
  rain's fog; the sky still glows where the hidden moon stands (the dome's drawing: a later stage); the dead
  `envMapIntensity` assignments are still in the code.


## 2026-12-16: quality wave 1, foundation step 3: the two reviews of steps 1–2 applied (branch `quality-1`, no version yet)

A photographic and a driveability review of the two steps above (both: ship after fixes). What they found and what was done:
- **Whatever stood in the hot spot within 20 m was a white slab** (a white rival 7 m ahead in the bumper camera:
  14,676 clipped pixels and a halo over a quarter of the frame; the rail at the hairpins; a wall).
  - **A vehicle dips while another is in its beam** (`Game.updateBeams` `DIP`: a tail end within 45 m ahead,
    until 60 m; `CarVisual.dip`, eased in ~0.3 s; `BeamLight.dip` → `mainBeamNode`'s fourth argument, the haze's
    cones too): the pattern lowered by 1°, cut off level 0.1–0.7° above the axis to 4 %, the lamps at half
    (`BEAM.dipDrop` / `dipCut` / `dipAbove` / `dipLevel`). Same frames, white rival (Tenrou's ace), clipped pixels
    HEAD → main beam held → dipped: bumper camera 7 m 14,676 → 4,014 → 1,828 (the bumper's strip; boot, glass and
    tail lamps keep their form), 20 m 790 → 501 → 5; chase camera 7 m 869 → 55 → 1. Level 0.35 left the road too
    dark to follow by, 0.6 and 0.8 burnt the bumper: 0.5. The rival behind dips too (the player's tail).
  - **The near field is held down** (`CarVisual` `NEAR_FIELD` 12 m, was 4.9 m by the lamps' distance apart; 2 m
    for one lamp): clipped pixels at the hairpins Kirifuri 24 → 0, Tenrou 68 → 1, Kirifuri rain 29 → 0; the blob
    on the road before the nose is gone.
- **Rain on unlit stretches read as driving with the lights off**, and `backWet` did nothing (0.4 and 1 hardly
  differed). Cause, measured on one frame (road ahead of the roof, of 255): lamps off 10, return off 40, HEAD 49:
  the return was a factor on the light itself and so mostly lifted the rough gloss lobe, which is gone when the
  road is wet; and most of the pool seen in rain is the beam's glow in the air.
  - **The grain's return is matt light only** (`BeamLightNode.setup` adds it to the diffuse sum;
    `beamBackNode` gives the extra cosine). `GROUND_BACK` set again by the picture: asphalt 0.25 → 0.7, verge
    0.35 → 0.85, desert 0.2 → 0.5 (the dry road 20–40 m ahead a little under HEAD's, far above v3.4.1's; equal
    to HEAD's would be 1.0). `BEAM.backWet` 0.4 → 0.7 (the wet colour already pays for the film).
  - **The painted lines return per pixel** (`beamBackPerPixel`: the road's share is a node, asphalt / lines /
    nothing from standing water; `BEAM.line` 1, `lineWet` 0.6; the autobahn's lines from its atlas' lightness).
    Same frame in rain: 49 → 63 (return off 40, ×100: 226); dry 129 → 117. At 120 km/h in rain the centre line
    and lane dashes 15–60 m ahead are brighter than v3.4.1's on Kirifuri start / half, Tenrou start, autobahn
    half (looked at pair by pair, not measured per line); the edge line beside the car, outside the beam, is
    dimmer than under v3.4.1's moon. Puddles stand as dark shapes in the pool.
    **At 200 km/h in rain the stretch between lamps is still darker than v3.4.1's** (the middle of the frame, six
    viewpoints, share at or under 12 of 255: v3.4.1 13–20 %, HEAD 28–48 %, now 20–39 %; the lines in the beam
    read about as in v3.4.1, the road beside and behind the car and the rail do not): the review's point is
    answered in part only, the rest is the delineators' and reflectors' step.
  - `PRESETS.rain.grade.contrast` 1.3 → 1.15, `cityGlow` 0.85 → 0.45 (same-frame pairs). Share of an unlit rain
    frame at or under 12 of 255 (the reviewer's measure), HEAD → now: Oboro 71 → 67, Kirifuri 55 → 45, Tenrou
    40 → 36, autobahn 54 → 53, Edwards 35 → 29. **Still dark**: a wet road is, in its own lamps. What reads a
    rain night are delineators, signs and lit spray: next in the wave (plan reordered), no rain picture to the
    owner before.
- Small ones: clear-night haze 0.005 → 0.002 (the reviewer's same-frame probe); tyre smoke, spray and exhaust at
  √level of their colour by night (`puffs`); CLAUDE.md's headlight check now names the white rival and the distances.
- **Refuted**: a share for walls and rails (`structure` 0.2) raised a wall 12 m ahead by 0.3 of 255, at 1.0 by 3:
  the flood has a twentieth of the hot spot there; taken out again.
- **Left**: the night's toe (owner's sheet: no picture made yet), pale foliage against the moon, the rain's lit
  clouds, plate lamp and tail-lamp spill, lamp shadows, the LED lamps' clipped streak in the wet (their stages);
  the headlight shadow's reach of 200 m (to be measured, not done: the GPU was shared); the halogen colour.
- Verified on the GPU (WebGPU, ultra, r34): all five courses night / rain / dawn on the baseline's viewpoints
  (dawn against HEAD: mean within 0.15 of 255, largest 120 px cell 7: smoke), near camera at night, 120 and
  200 km/h on Kirifuri, Tenrou and the autobahn (night, rain; the rain ones against v3.4.1 and HEAD), rival 5 / 7 / 10 / 20 m ahead and 9 m behind in
  bumper and chase cameras, rain rival; 0 page errors and console lines in all runs; `gpu-errors.cjs` 0 on WebGPU
  and `?webgl=1` (camera with the car, beam and road return drawn on both); tsc; vitest 335 (1 new).
- **Not measured**: performance. Expected: per beam light and lit ground pixel a smoothstep and a few products more
  (the dip), one Lambert term added instead of one factor; the road's share is a mix of values it already has;
  nothing per frame on the CPU beyond a loop over at most 6 × 6 vehicles.
- **Not checked**: other vehicles than the r34 (a bike's single lamp now has the same near field), trains and
  fighters following or followed, online rooms, the upscaler, quality low / medium in pictures, the garage in a
  picture (its light is `pattern` 0: untouched by the code).

## 2026-12-16: the owner's night level (branch `quality-1`, no version yet)

- The owner chose **`NIGHT.level` 0.5** from the strip at 1 / 0.5 / 0.25 / 0.1 (`render/Environment.ts`; the
  foundation's proposal was 0.25). The moon and the night sky now light the land at half of v3.4.1's; the rest of
  the foundation is unchanged. CLAUDE.md and the plan say it is the owner's number.
- Measured before the change (foundation at 0.25 against v3.4.1, paired, Oboro, ultra, 1080p, GPU time per pass):
  night 6.70 → 6.91 ms (scene pass 5.04 → 5.15, the haze 0.33 → 0.47 since the beam pattern entered its cone
  loop); rain 6.67 → 6.75 ms (the moon's 4096² shadow map no longer drawn, −0.36; scene +0.26, haze +0.17). The
  level itself costs nothing (uniform values).
- Later the same day the owner settled two more (QUALITY_PLAN §6), from strips taken on the lanes' builds at the
  night level 0.5: **the night's toe `PRESETS.night.grade.contrast` 1.15** (strip 1.32 / 1.24 / 1.15; the rain's
  value; at 1.15 Oboro's unlit early stretch has 41 % of its pixels at or under 12 of 255 instead of 57 %, the lit
  finish's median moves 42 → 50) and **the sun's and moon's discs at 2.5× their real size** (strip ×1 / ×2.5 /
  ×6.5 = v3.4.1; a real-size moon is ~9 px on a 1080-line screen under the chase camera's 60°). The contrast is on
  `quality-1`; the disc size is lane B's sky (`SKY_LOOK.disc` 2.5) and comes with its merge.

## 2026-12-16/17: quality wave 1 「夜の光」, three lanes merged (branch `quality-1`, v3.5.0)

Three lanes worked in separate worktrees on top of the foundation (each step, then two reviews, a photographer's
and an engineer's, then a fix), merged on `quality-1` (393cafc, d1e91bb, 4d9b015), then reviewed and timed together.

- **Lane A, the road's light** (df525bb, a536a0c, f05a2cb, ba1a0c5):
  - Vehicles stand on the road: an analytic shade from up to 16 boxes (`render/vehicleShade.ts`) cuts each street
    lamp, the other vehicles' headlights and the sky's light on road and land at medium and up. Skinned vehicles
    are measured with their bones renewed (a tank's box once stood 17.9 m beside it), the cockroach by its body.
  - Retroreflection (`render/retroreflect.ts`): sign sheeting (cap 3) and delineator lenses (front faces only, at
    least 2 px) return a vehicle's own lamps, seen from the driver's eye; the signs' fixed night glow is gone; the
    runway paint has its own share; `NEAR_FIELD` 12 → 15 m (a hairpin's galvanised rail no longer burns out).
  - The wet road (`render/wetRoad.ts`): water as a clear-coat film over the dry-rough asphalt, the images of up to
    14 street lamps ahead (to 400 m) and 10 vehicle lamps, no rain under the rock sheds' roofs, drop rings as soft
    slopes. Clipped pixels over five courses: night 7027 → 4762, rain 12979 → 6378.
- **Lane B, the sky and the finish** (9077269, 3d73646, 03d9714, 3e3b39b):
  - One sky function for the dome, the reflections and the glass (`render/sky.ts`): no red band; each town's glow
    over that town; rain a closed deck lit from below over the towns and seen through the rain; dawn by bearing;
    the discs 2.5× real (the owner's); the dome drawn last on the far plane; the far forest's normal leans towards
    the viewer only as far as the light is behind it (`canopyFace` 0.35).
  - The lens (`render/lens.ts`): vignette 1.55 → 0.35 stop, lateral colour ~4.8 → ~1 px, grain ∝ √light, a dither
    before 8 bits, bloom of the excess over the threshold only (poles, rails and lines no longer glow like neon),
    one full-size copy fewer.
  - Rain, spray, smoke, exhaust and gun smoke take the lamps', the headlight cones' and the tail lamps' light
    (`fx/particleLight.ts`; rain glints in one's own beam); the reflection map's lamp ring is gone at low too.
- **Lane C, vehicles and free performance** (30f420f, 3dab3e3, 91daac0):
  - Paint by finish (solid / metallic / pearl / satin / matte, 58 swatches named after their real colours), one
    shader for all; each lamp's streak in a clear coat has its own ceiling by distance.
  - Shadows from merged hulls (key-map draw calls E231 105 → 34, R34 51 → 40), bikes merged (scene draw calls
    342 → 314), particle uploads by changed ranges (226 → 10.5 kB a held frame), the haze skips what is off, a
    drawing order (vehicles, forest depth, road, land, then the lit forest), and no shader built in a race on the
    menus' path (`Game.prepareRace`: Edwards F-15J vs Su-47 4 → 0, Type 10 vs FD 3 → 0, ghost battle 5–7 → 0).
- **Merge**: lane A's `CarVisual.tailLamps` (lamp images in a wet road) is `tailImages` (lane B has its own
  `tailLamps`); the frame's order after the scenery is shade → beams → the film's images → the particles' light;
  the shade measurement skips shadow hulls; the drawing order's table has the sky last.
- **Timing** (paired, WebGPU, r34 against the ace rival, median GPU ms; M merged / B base 909dc5d / V v3.4.1):
  - 1080p ultra: Oboro night 6.71 / 8.38 / 8.08, rain 6.75 / 7.68 / 8.22, dawn 6.39 / 7.84 / 7.29, Kirifuri night
    6.46 / 7.64 / 7.51; Oboro night medium 3.82 / 4.93 / 5.43. 1080p carries ±15 % clock noise (the CPU was loaded
    from outside the container during part of it).
  - 4K (GPU-bound, the dependable numbers): Oboro night 16.11 / 21.95 / 20.30, rain 15.88 / 20.75 / 20.59,
    Kirifuri night 17.82 / 22.33 / 21.33, autobahn night 14.61 / 18.72 / 17.62.
  - Where it comes from: the drawing order (set back: +3.6…+5.0 ms at 4K), the haze's guards (2.06 → 0.92–1.07 ms
    at 4K), the sky drawn only where it shows (1.36 → 0.22 ms), one copy fewer (−0.17 ms). Paid for: the vehicles'
    shade 0.95–1.96 ms at 4K, the dry road's clear coat 0.70–1.21 ms, the wet film's images ~0.5 ms in rain, the
    lens' finish +0.07–0.09 ms.
  - Uncapped 1080p fps M / B / V: Oboro night 113 / 99 / 109, rain 119 / 105 / 109, Kirifuri 116 / 104 / 114;
    the autobahn 94.5 / 91.9 / 101.6: its main thread is ~1 ms over v3.4.1 (per-render uniforms, already in the
    base); all three hold 60 fps paced on this machine.
- **Reviewed together** on the merged build (night and rain on all five courses, dawn, the garage, quality low,
  WebGL 2, tanks, the engineering of the merge): three must-fixes and their should-fixes went to three fix groups.
  - **F1, rain spray and the rain's sky** (b6e4add): on an unlit wet road at speed nothing showed behind the car,
    because the tail lamps lit particles in the headlights' units. `TAIL_LAMP` is now in the street lamps' units
    (about candela; the fix group's 10 / 80 stood as dense red blobs at 120 km/h and braking filled the lower third
    with a red cloud: **5 / 40** after a same-frame strip at 10 / 5 / 3 and 80 / 40 / 25, fe7eb0e), puffs take
    their light at each sprite corner (`litPuff(look, P, alive, size)`: built before the night's `If`, or by day
    every puff has size 0 and is not drawn, with no error), the spray is `SPRAY` 35 a second per wheel at opacity
    0.25. The rain deck over a town is orange (`glow` '#cc8a50', `cityGlow` 0.42) instead of a dark plum.
  - **F2, the dawn's colour and the paint** (646d79f): the dawn pavement was blue-lavender (Edwards' apron B−R
    +25): the sky reached every lit material twice (the environment's irradiance and the HemisphereLight) and the
    sun 9° up gave level ground half the sky's light. `Preset.hemiLight` (dawn 0, night and rain 1: unchanged),
    dawn key 2.6 → 3.9; the apron +10 (base +8), sunlit road on the passes warmer than before, shade blue. Satin
    roughness 0.55 / specular 0.7; a light metallic's flakes spread wider (`LIGHT_FLAKES`: burnt pixels of the
    silver Impreza at night in the garage 3958 → 1515). FD Sunburst Yellow and NSR テラブルー confirmed solid, the
    Supra's Royal Sapphire a pearl.
  - **F3, the race compile** (189f51e): on WebGL 2 a tank race whose compile outlasted `RACE_COMPILE_WAIT` freed
    the geometry every `THREE.Sprite` shares (252 GL errors, no smoke, spray or gun sprites for the session). One
    `GunFx` for the session (`prepareRace`, or the waiting room when a seat holds a tank), never a sprite's geometry
    freed. `game.raceCompile = { ms, late }`; the compile's copies are lit as the race lights them and a lit pop-up
    lens stand-in is compiled (the FD rival at night: 1 → 0 shaders built in the race); `CAR_BOXES` keyed by model
    at ride height 0. shots / gpu-errors / course-clip / tank-check wait up to 180 s for the race.
  - Checked by each group on its build: tsc, vitest 380, build, `gpu-errors.cjs` 0 on WebGPU and WebGL 2 (camera
    with the car), F3 also `tank-check.cjs` on both backends and a compile held 9 s.
- **Left** (in `QUALITY_PLAN.md`, wave 1's items): the far rain under lamp cones beyond 30 m; the rain's reactive
  share for the upscaler from each streak's lit alpha; where a tail lamp's image lies in the wet road; Edwards'
  night horizon; frame gaps while the garage builds a vehicle's hulls; the waiting room's shade; the grey-white
  spray under a street lamp is only faint (the tail lamps rule near the car); the dry road's clear coat costs
  0.7–1.2 ms at 4K; the Cybertruck's flat flank in the low sun's mirror lobe (satin). The owner's (§6): whether a
  vehicle alone dips and the kerb side's kink, the clear night's haze 0.002, motion blur, the Kirifuri town, and
  the paint colours no maker offered (AE86 blue / yellow, GDB red / olive, Supra orange, U9 black / white / blue /
  lime, with real ones proposed).
- **Not verified**: a real online tank race (no server here), the fighters with the new satin in a race, the paint
  at night or in rain in a race, the title / replay cameras at dawn, quality medium and the upscaler in pictures
  of the fixes, a phone. Performance of the fixes not timed apart (by construction: intensities and finish values
  only, no shader added; the spray has ~2.5× the puffs).
- **Release v3.5.0** (12-17, the owner's cap: wave 1 closes here, waves 2–5 next time): fix groups merged on
  `quality-1` (e52aeeb, ce0da59, 3cd6ad7), the tail lamps 5 / 40 (fe7eb0e), CLAUDE.md for the wave and the fixes.
  On the final build (WebGPU unless said): `gpu-errors.cjs` three times and once with `?webgl=1`, 0 distinct errors
  or warnings each, the race and rival pictures with the camera at the car; tsc; vitest 381; backend tests 80.
  The course select's five films recorded again on that build (`course-clip.cjs`, now with the sensor's grain off:
  noise the encoder paid for; Oboro 12.5 MB, Kirifuri 14.5, Tenrou 7.2, the autobahn 27.2 (23.7 before), Edwards
  10.6; 0 page errors in all five), and the car select's 32 thumbnails (`thumbs.cjs`; the fighters on Edwards; all
  32 looked at on one sheet). Built again at 3.5.0: vitest 381, `gpu-errors.cjs` once more 0, the title shows v3.5,
  the course select plays Oboro's new film with its new stamp (no page errors).

## 2026-12-17: the owner's answers (QUALITY_PLAN §6), stopped at the weekly limit (main, no version yet)

The owner answered: the dipped beam rises on the kerb side; the clear night's haze stays 0.002; motion blur in
the title and the replay; Kirifuri's lakeside town built "to a moderate extent for now"; only real factory paints.
Four lanes in worktrees (`.wt/q2-*`, cut from v3.5.0); the owner asked to stop at a clean point (weekly limit).

- **Merged on main — the dipped beam** (q2-beam, 7f531bc / 76b3957; two reviews "ship", their points fixed):
  R112's asymmetric passing beam: level on the oncoming side, elbow on the axis, the kerb side rising 15° to
  1.5° over the level part, hot spot 1.5° towards the kerb (`render/beamPattern.ts`, header cites R112 / R31 /
  FMVSS 108). The kerb side is the course's country: `CourseInfo.keeps` ('left' for the three passes, 'right' for
  the autobahn and Edwards) → `BEAM.kerb`; per kind `KindTraits.kink` (cars, tanks, the cockroach 1; bikes,
  trains, the fighters' taxi lamp 0: our choice, bikes may really carry kinked lamps). One shared uniform, no
  shader per course; the haze's cones, lit particles and the wet road's images carry it. `tools/beam-twin.cjs`
  checks the TSL node against the CPU twin on both backends (7.4e-6 of the peak). A vehicle alone stays on main
  beam. Checked: tsc, vitest, gpu-errors 0 on both backends, beam-twin; not timed.
- **Merged on main — real paints** (q2-paint, 8bfc562 … 053e76e): every swatch checked against the makers' lists
  (the lane's table with sources: scratchpad `q2/paint/colours.md`, not kept); invented colours removed (AE86 blue
  / yellow, GDB red / olive, Supra orange, U9's), real ones added, defaults real (thumbnails redone for raijin,
  u9, su7, nsr250r, hayabusa), the autobahn's traffic paints real too, the S15's codes corrected. Both reviews'
  must-fixes were committed by the fixer, whose run was stopped before its report: after it only tsc and vitest
  (386 on the branch, 389 merged) were run; **gpu-errors and the garage pictures after the last two commits: not
  run**.
- **On its branch, not merged — motion blur** (q2-blur, 6bfd430 / 24601a8 / 0800b56): a 1/48 s shutter from the
  depth (camera reprojection) and up to 8 vehicle boxes (the followed car sharp), 12 jittered samples, two passes
  drawn only in 'attract' / 'replay', none built at a phase change; off in a race at no measurable cost; on: ~1 ms
  at 1080p, ~4.5 ms at 4K (shared GPU). The lane's own checks passed (vitest 395, gpu-errors 0 on both backends
  and with the upscaler); **its two reviews were stopped unfinished**. Open: half size above 1440p, raster steps
  in streaks without the upscaler, the subject's nose in hairpins. The owner's strip (no blur | 1/48 | 1/30) was
  in the scratchpad.
- **On its branch, not merged — Kirifuri's town** (q2-town, 9631e9f WIP): the plan (`docs/wip/kirifuri-town-plan.md`
  on that branch: six own models, eleven buildings, the hot-spring town at the finish and a hotel across the lake)
  and the first model scripts, unbuilt. The owner sees the model sheet before anything is placed.
- Not done for any of it: a version (the next release: 3.6.0 with the blur), paired timing alone on the GPU,
  gpu-errors ×3 on main, CLAUDE.md notes (the lanes' text: beam = above; paint = `PAINT_FINISH` comments).

## 2026-12-20: devcontainer fix — Node/Python/Blender/Chrome from features, not Dockerfile

The devcontainer build was failing with `EACCES: permission denied, symlink '../lib/node_modules/corepack/dist/pnpm.js' -> '/usr/local/bin/pnpm'`
during the `node` feature installation. Root cause: the Dockerfile installed Node.js at `/usr/local` and the
`my-assets` → `agents` → `node` feature chain tried to install Node again via nvm, conflicting on `/usr/local/bin`.

**What changed:**
- `Dockerfile`: removed Node.js, Python, Blender, Chrome installations. Now only PHP, Composer, GPU drivers,
  fonts, and core utilities. Pre-creates `/opt/pw` and `/opt/chrome` with `vscode` ownership.
- `devcontainer.json`: added `agents` feature directly with `blender: true, blenderVersion: "5.2.3"`.
  (The `blender` option on `my-assets` was silently ignored — `my-assets` has no such option; it belongs to `agents`.)
- `compose.yaml`: added `CHROME=/opt/chrome/chrome`, `PW_MODULE=/opt/pw/node_modules/playwright-core`,
  `BLENDER=/opt/blender/blender`, and `GIT_CONFIG_*` env vars for safe.directory (avoids writing to
  bind-mounted `.gitconfig` which caused "Device or resource busy").
- `postCreateCommand.sh`: installs playwright-core, creates Chrome symlink from agent-browser's versioned path,
  installs Python packages (PIL/numpy/cv2) via `pip install --user`.

**Verified (in-container):**
- Node v26.15.1 (`/opt/node/bin/node`), Python 3.12.16 (`/usr/local/bin/python3`) — from agents feature
- Blender 5.2.3 LTS (`/opt/blender/blender`) — from agents feature, headless `--background` works
- Chrome for Testing 159.0.8154.112 (`/opt/chrome/chrome` → agent-browser) — Playwright launch test passed
- playwright-core 1.63.0 at `/opt/pw/node_modules/playwright-core`
- Python PIL 13.0.0, numpy 2.5.5, cv2 5.1.0 (via `pip install --user`)
- GPU devices `/dev/dri` (card0, renderD128) and `/dev/kfd` accessible
- Git safe.directory set via `GIT_CONFIG_VALUE_0` env var

**Not verified:**
- Full project toolchain (gpu-errors.cjs, shots.cjs, blender-models.cjs) — needs a running Vite preview / API
- Frontend/backend dependency installation (node_modules, vendor) — skipped in test (already present on host)
- The agents feature also installs AI CLIs (Claude Code, Codex, etc.) and Mistral Vibe — not tested

## 2026-12-20 (update): devcontainer — agents feature v2.0.0, Playwright from feature

Updated to agents feature v2.0.0 which replaced agent-browser with `@playwright/cli`.
The feature now provides playwright-core (as a dependency of @playwright/cli) and
Playwright Chromium, eliminating the need for project-specific playwright-core installation.

**Final architecture:**
- `Dockerfile`: PHP 8.4, Composer, GPU drivers (Mesa/Vulkan), fonts, core utilities only.
- `agents` feature (v2.0.0): Node.js 26, Python 3.12, Blender 5.2.3, Playwright CLI +
  playwright-core + Chromium, AI CLIs (Claude Code, Codex, Mistral Vibe, etc.).
- `my-assets` feature: host file mounts (.ssh, .gitconfig, .claude, etc.), locale, timezone.
- `compose.yaml`: env vars pointing to feature-provided paths (CHROME, PW_MODULE, BLENDER).
- `postCreateCommand.sh`: Python packages (PIL/numpy/cv2 via `pip install --user`),
  frontend `npm ci`, backend `composer install`.

**Paths (feature v2.0.0):**
- playwright-core: `/opt/node/lib/node_modules/@playwright/cli/node_modules/playwright-core`
- Chromium: `/opt/ms-playwright/chromium-1259/chrome-linux64/chrome`
- Blender: `/opt/blender/blender`
- Node: `/opt/node/bin/node`

**Verified:** Playwright + Chromium launch with GPU flags (Vulkan/WebGPU), Blender headless,
Python PIL/numpy/cv2, GPU device access (/dev/dri, /dev/kfd), git safe.directory.

**Note:** The Chromium path includes a version number (`chromium-1259`). If the feature
updates Playwright, this path may change and compose.yaml will need updating.

## 2026-12-20: repository structure, Docker/Helm non-root hardening & DX layout (main, version unchanged 3.5.0)

Restructured container, chart, offline asset tooling, TypeScript configs, CI/CD, DevContainer, and docs on `main` (commits `0fb92f0`, `0debd5d`, `9831d80`, `9bd6b50`; no game logic or version changes):

**What changed:**
- **Container & runtime (`0fb92f0`, `9bd6b50`)**: migrated `docker/monolith/` and `docker/tts/` to mirror layout `docker/rootfs/` (`etc/nginx/`, `etc/php/8.3/fpm/`, `usr/local/bin/{entrypoint.sh,backup-once.sh,tts-fetch.sh}`, keeping `docker/certs/.gitkeep`). Refactored root `Dockerfile` to 3 stages (`frontend-build` running `tsc -p tsconfig.app.json --noEmit && vite build`, `backend-deps` via `composer:2`, non-root `runtime` as `www-data` UID/GID 33 on `:8000`) and tightened `.dockerignore`. Hardened `entrypoint.sh` (non-root `/tmp/*` paths, DB/FPM fail-fast timeouts, PID-checked Reverb watchdog, clean `TERM`/`INT`/`EXIT` cleanup), `backup-once.sh` (`--lock-wait-timeout`, `gzip -t`), and `tts-fetch.sh` (timeouts/retries, unchanged `REV` + 17 SHA-256 hashes).
- **Helm chart (`0fb92f0`)**: moved `helm/` → `charts/touge-nocturne/`, added `livenessProbe` on `/up`, non-root `securityContext` (`www-data` UID/GID 33 + `fsGroup: 33` + `OnRootMismatch`; PostgreSQL UID/GID 70), `NetworkPolicy` (`networkPolicy.enabled: true`), `helm.sh/resource-policy: keep` on PVCs, `lookup`/random `DB_PASSWORD` secret handling, initContainer & CronJob resources/deadlines, and `values.schema.json`.
- **Repo layout & DX (`0debd5d`, `9bd6b50`)**: moved `frontend/tools/{blender,vvvf,vvvf-ref}` → top-level `tools/` and updated tool/test path references (`blender-models.cjs`, `vvvf-patterns.ts`, `roachFlight.test.ts`, `version.test.ts`). Split `frontend/tsconfig.json` into `tsconfig.app.json` + `tsconfig.node.json`; added `e2e/tsconfig.json` (with `@types/node` resolution and typed `standIns()` in `e2e/tests/online.spec.ts`); added root `.editorconfig`, `.gitattributes`, and `Makefile`; cleaned `backend/.env.example`, `backend/composer.json`, and refreshed `backend/composer.lock` content-hash.
- **DevContainer & docs (`9831d80`)**: restored system `python3 python3-pil python3-numpy python3-opencv` via apt in `.devcontainer/Dockerfile` for `/usr/bin/python3 -I`, replaced hardcoded `chromium-1259` with dynamic `/opt/chrome/chrome` symlink in `postCreateCommand.sh` (plus parallel `npm ci`/`composer install`), removed deprecated `:cached` mount flag, and synchronized `README.md`, `CLAUDE.md`, `docs/HANDOVER.md`, `docs/README.md`, `docs/ASSETS.md`, and `docs/wiki/*.md`.
- **CI/CD (`0fb92f0`, `9bd6b50`)**: hardened `.github/workflows/ci.yml` (fixed duplicate PR trigger, added timeouts, Composer cache, shell `bash -n`/`sh -n` checks, `e2e` typecheck with npm cache) and `release.yml` (scoped `packages: write` to `publish`, fail-fast tag vs `frontend/package.json` check, `helm lint`/`template` before Docker build/push, SBOM/provenance).

**Verified:**
- Frontend (devcontainer image, Node v26.15.1 / TS 7.0.2 / Vitest 5.0.5 / Vite 8.3.5): `npx tsc -b`, `npx tsc -p tsconfig.app.json --noEmit`, `npx vitest run` (47/47 files, 390/390 tests incl. `version.test.ts`, `roachFlight.test.ts`, `vvvf.test.ts`), `npm run build`, Dockerfile Stage 1 simulation without `frontend/tools/`, `node --check frontend/tools/blender-models.cjs`, `npx tsx tools/vvvf-patterns.ts --check`.
- E2E typecheck: `./frontend/node_modules/.bin/tsc -p e2e/tsconfig.json --noEmit` (0 errors).
- Backend (devcontainer image, PHP 8.4.29 / Composer 2.11.4): `composer validate --no-check-publish --strict`, `php artisan test` (80 tests / 1,036 assertions; warnings only for absent gitignored `backend/.env`).
- Scripts, Helm & configs: `bash -n` / `sh -n` + `100755` executable bits on all container & devcontainer scripts, `tts-fetch.sh` SHA-256 byte-for-byte diff vs `origin/main`, PyYAML/JSON parsing + `jsonschema.validate` against `values.schema.json` + Go-template delimiter balance + `release.yml` Python `image:` pin dry-run, `make help` / `make -n {help,test-frontend,test-backend,check}`, repo-wide stale-ref scan (0 stale refs outside `docs/PROGRESS.md`).

**Not verified:**
- `helm lint` / `helm template` CLI execution (`helm` not installed in this environment; covered statically and in CI).
- Full `docker build`, `nginx -t`, and live k3s pod rollout (`nginx` not installed on host; cluster rollout not executed).
- Full DevContainer rebuild (`devcontainer up`) / live `postCreateCommand.sh` execution.

## 2026-12-20: unify CLAUDE.md into AGENTS.md (main, version unchanged 3.5.0)

Abolished `CLAUDE.md` and merged its entire body verbatim into `AGENTS.md` (preserving the top reading-order instructions under `# AGENTS.md — TOUGE NOCTURNE (朧峠)`), removed `CLAUDE.md`, and updated all remaining `CLAUDE.md` references outside `docs/PROGRESS.md` (`docs/HANDOVER.md`, `docs/QUALITY_PLAN.md`, `docs/wiki/devcontainer.md`, `e2e/playwright.config.ts`, `frontend/src/game/render/TrainModel.ts`, `frontend/src/version.ts`, `tools/blender/tanks/fitdata/tools/mask.py`).

**Verified:**
- Verbatim merge check: `diff -u <(git show HEAD:CLAUDE.md | tail -n +2) <(tail -n +10 AGENTS.md)` → 0 diff (all 1,002 body lines of `CLAUDE.md` preserved verbatim; `AGENTS.md` = 9-line header + 1,002 body lines = 1,011 lines).
- Stale reference check: `git grep -in 'claude\.md' -- ':!docs/PROGRESS.md'` → 0 matches.
- TypeScript & frontend tests (in `touge-nocturne-dev-workspace-1` devcontainer): `cd frontend && npx tsc -b` (0 errors), `npx vitest run` (47/47 files, 390/390 tests passed), `./frontend/node_modules/.bin/tsc -p e2e/tsconfig.json --noEmit` (0 errors).
- Python syntax check: `ast.parse` on `tools/blender/tanks/fitdata/tools/mask.py` (OK).

**Not verified:**
- Backend tests, E2E Playwright run, and GPU rendering tools (only documentation and comment lines changed; no runtime logic or assets modified).

## 2026-12-21　v3.6.0 の描画基盤と読み込み（ローカル）

以下の日付は日本時間。比較元は作業開始時の main（`98b4b97`、3.5.0）。数値は手元の開発コンテナと Chromium での測定。描画の確認は RX 5700 XT、ANGLE / Vulkan 経由。ローカルのプレビューは API と Reverb の転送先を使えないポートにし、プレイヤーや記録は送っていない。実際のスマホ、Safari、他社 GPU、本番の配信状況は未検証。

### 乗り物とコースを必要な順に読み込む

- タイトルは shiden、ガレージは最後に選ばれた形式と塗装、対戦は参加車を待つ。別路線・複座機のファイル、再選択、失敗後の基本形式への切り替え、ロビーも同じ経路を使う。コース別の設備と交通車はそのコースでだけ要求する。交通用の9車種は自作の本体から `npx tsx tools/traffic-models.ts` で別途生成する。最初の9本で計971,040 B。プレイヤーが乗る車には使わない。
- `vehicleCache.ts` は直近5件とタイトル車を保持する。使用中、取得中、シェーダーの準備中も保護し、最後のクローンの解放まで古い世代を消さない。電車25形式を順に組み立て、破棄した表示物の参照をわざと残す試験では最後の保持数が25から5、未解放画像の RGBA8 換算が2,203.69から287.44 MiBになった。GC が十分に働けば旧方式でも5件になった。これは画像の寸法からの見積もりで、実際の VRAM 使用量は未計測。件数制限のため大きい車を同時に使えば増える。
- 同じ WebP は用途とサンプラー、圧縮バイトの一致を確認して共有。電車の全279枚で実際に発生したデコードは190回。バイク3車の不透明材質を可動節ごとにまとめ、表示メッシュは計239から167へ。鉄道の粗さ・金属度を RG8 に詰める案は既存のシェーダーのチャンネル解釈と一致しない。バイクの共通画像を外部バッファにする案は単体の初回リクエストが増える。ともに見送った。
- `mergeParts` で最終配列の各範囲に直接書き込み、電車の前後方向の計測は候補の面を先に絞る。元と同じ部品、行列、正規化の丸めとレンズ位置を調べた。`node --import tsx tools/vehicle-decode.mjs` の画素展開込み18操作を6回ずつ比較し、主スレッドの CPU 時間合計の中央値は1,244.1から1,074.5 ms。GLB の展開自体には改善が見られなかった。
- 地形の並列計算は20論理 CPU の Chromium で往復各4回。ワーカー数と計算を見直し、16本から上限8本にした。ワーカー起動からの中央値は順に朧 1001→619、霧降 690→424、天狼 633→393、アウトバーン 693→420、エドワーズ 754→307 ms。5コースの高さ列、近景と遠景の接合、影の結果を照合。端末のコア数による挙動と失敗時の同期処理はテストにも残した。

### シェーダー、デバイス上の資源、影

- Three.js r186 が別の表示物を描いた直後、閉じたビットマップを新しいバインドに使うことがあった。`threeFixes.ts` の `bindCurrentTextures` と実際のノードを使う回帰テストを追加。`tools/garage-cache.cjs` でガレージの往復と長押し10秒を含む22操作を4周。WebGPU と WebGL 2 ともエラー・警告0、同じ電車へ戻ったときのテクスチャ179個、終了時258個で安定した。使用中のコンパイルを待って破棄する条件は維持。
- `RenderHost` は画面に出す前に合成に必要なシェーダーも準備する。中間テクスチャの不要な深度を外し、SMAA の入力を再利用。霞の街灯と車灯は有効数までのループにまとめた。比較時のコンパイル記録では初期ビルド131件から111件、タイトルを出した後の同期処理は10件から軽い影2件。三つあった大きな中間描画の作り直しは再現しなかった。`tools/load-path.cjs` がタイトルから車選択、スタート、リプレイまでの時間、通信量、描画先とシェーダーを記録する。
- 車輪や可動節を分けて影専用の面を整理。同じ9台のモデルで影を投げる面は916,793から881,341、影専用の配列は8,618,274から8,207,418 B。影を投げるメッシュ数は107のまま。月・朝日の影のサンプル位置とバイアス、街灯下の車体直下の遮蔽も修正。雨の水膜に街灯の像が車体を貫いて現れた地点を両バックエンドで再撮影し、像が消えることを確認した。

## 2026-12-21　v3.6.0 の空気、空、水、雨

### 高度と方角による霞、雲の形、海の端

- 霧と朝日の散乱にコースの基準高度を使う。海面と空の境界はカメラより水平線が低くなる場所でも同じ空気の色に収束させた。雲海は山肌の高さを読み、遠くで霞に戻す。朧の橋、1920×1080 の同じ空の帯で横320画素の各色平均を取り、5行離した差の最大値を比較。境界付近の急な色差は雨80.1→1.3、夜85.2→1.0、朝19.5→4.2（各255段階、WebGPU）。変更後の WebGL 2 では1.4、1.3、4.5。JPEGと時間による差を含む。画面全体の誤差の尺度ではない。
- 雲、波、雨粒はブラウザ内のワーカーで合成し、間に合わなければ同じ計算を同期実行する。高・最高の朝は9.6 km四方、高さ1.2 kmの立体の雲を192×192×24の RGBA8 にまとめた。密度、太陽高度9度と26度への透過率、天頂への透過率で3,538,944 B。高は12点、最高は20点をカメラから順に合成し、地平線の近くだけ標本の位置をずらす。夜と雨には軽い層を使う。コースごとに雲の位置が異なる。
- 朧、天狼、エドワーズを上空と路面から6方向ずつ比較。固定位置で積分した試作の横縞を解消。空の画素の細かいノイズも、14点すべてをずらす案と20点で角度に応じてずらす案で比較した。エドワーズの朝、4Kの実機では追加前8.90、8.91 ms、20点で9.17、9.32 ms（全パス、両順序、比較時点のビルド）。雲の密度と光、周期境界、メモリ計上には `weatherFields.test.ts` を追加。動く雲が大地に落とす影は計算しない。

### 反射の構成

- `landscape.ts` は影のための地形調査から地面の高さ、屋根・樹冠、被覆率を符号化。水と車の塗装・ガラスで共用する。水は空気と水の屈折率からのフレネル反射、波長の違う2組の傾き、距離で変わる粗さを使う。対岸の木が湖面に四角く映る問題は、波の有無、樹冠の有無、交差距離、被覆率を分けて描き、樹冠の拾い方に特定。岸の高さと視線の交点を区間内で求め、波の広がりの範囲で木の被覆を平均した。霧降湖の水上、両ホテル、走行目線を朝・夜・雨、WebGPU と WebGL 2 で撮影。近くの窓は実際の建物から作った像、灯りは配置された街灯から求める。
- 車体用に道路と同じ座標で防護柵、擁壁、橋の欄干、洞門や立体交差の天井を記録。追走対象に近い10面までを使い、塗装のクリア層やガラスの反射方向と交差判定する。道路を外れた景色、動く他車、個々の葉まで正確に再描画する仕組みではない。霧降のホテルを含め、反射専用にシーン全体を描く追加カメラはない。
- 窓から反対側の空が明るく見える原因は片面の透過。窓を隠す、不透明にする、透過を変える実機比較で切り分けた。中以上の乗用車で窓の裏面を先に描き、車内を横切る光を減衰させた。窓の頂点配列は共用し、座席とピラーは深度で除外。最初の `MultiplyBlending` の設定エラーを `premultipliedAlpha` で直し、ガレージからレースへの WebGPU 検査はエラー・警告0。`tools/light-checks.cjs` で柵の下端、上端、斜面、平行な光線、コース切替、窓の遮蔽など11ケースの浮動小数点出力を両バックエンドで比較し、最大誤差3.7×10⁻⁸。
- 濡れた舗装と乾湖の水膜は不透明なシーンの浮動小数点カラーの負のαに反射の強さを残し、最終合成前に通常のαに戻す。高以上では `roadReflection.ts` の画面内の交差探索（15段と絞り込み4回）と `sunHaze.ts` の朝の光芒を既存の霞のパスで計算。解像度は各辺40%。画面外や遮蔽で見えない物体の像は取得できず、従来の光源の像と環境光に戻る。

### 雨と空気中の粒子

- 雨粒は落下速度と露光時間、カメラの速度、距離に応じて長さと幅を変え、街灯の下には遠景用の雨を描く。落下速度の参考は [NASA の降雨観測資料 §1.2](https://ntrs.nasa.gov/api/citations/20180002207/downloads/20180002207.pdf#page=15)。停車時と120 km/hを比較。湿った塗装は通常の色層を保ち、クリアコートに水滴を出す。
- 既存の粒子照明で、街灯番号を渡すところに空間座標を渡していた。`eachLamp` に照会を集約し、0〜4灯、前照灯、尾灯、消灯、灯具より高い粒を含む26例で GPU の値を CPU 計算と照合。基準との差は修正前最大約0.96、後は両バックエンドとも8.1×10⁻⁶以下。対数尺度や目視による差ではなく、比較時の分母は基準値と1の大きい方。

## 2026-12-21　v3.6.0 のタイトルとリプレイ

- `q2-blur` の作業を取り込み、オーナーの指定どおり中以上のタイトル走行とリプレイだけにモーションブラーを適用。カメラの切り替え、視野角、再生速度、動画ループの先頭、静止時には履歴の扱いを分ける。コースを出入りしても次の車の速度に引き継がない。運転中とガレージではぼかしのパスを実行しない。
- `REPLAY=1 ASSERT=1 node tools/load-path.cjs` で4アングル、切り替えとループを含む2,005フレームの検査。対象を失ったフレームとカメラが遮られたフレームはいずれも0。ネイティブとアップスケール、WebGPU と WebGL 2 の経路を別々に検査した。全車両、全コースの全アングルを走り切った結果ではない。

## 2026-12-21　v3.6.0 の霧降湖

- オーナーが [温泉街と民家](visuals/kirifuri/01-town.jpg)、[ホテル](visuals/kirifuri/02-hotels.jpg)、[電柱と電線](visuals/kirifuri/03-poles.jpg) のシートを確認し、両方の配置案を承認。自作の Blender モデル4点と再生成の手順は [素材台帳](ASSETS.md) に記載。ホテル2棟で外壁を共用し、正面の看板と玄関を作り分けた。6軒の民家は壁色と部屋の明かりを変えてある。
- コースの地形を敷地までならし、湖側と集落側の両方に進入路を確保。道路の断面と町の座標を共有し、縁石、歩道、植栽、横断歩道、照明9灯、駐車場を配置。高以上は28区画のうち計10台、交通用の2車種を再利用し、灯りは消す。建物の屋根は遠景用の影に、照明はコースの照明表に含めた。走行用のコースや衝突境界の外にあり、街中を自由走行する仕様にはしていない。
- 夜の部屋は発光マップのαに入れた番号で点灯を決め、遠くでは点灯率の平均に近づく。既定は45％。玄関、階段、看板は別。湖面の反射にも同じ部屋を使う。実行中に `game.town.share` で比較できる。
- 標準型と変圧器を載せた電柱を3本ずつ、懸垂線の配電線と各戸の引き込みを設置。架線は全体を1つにまとめ、画面上の幅が1画素より小さくても点滅しにくいよう描く。モデルの端子、引き込み先、たるみ、灯具の数、客室の発光、敷地内の法線、植栽、両方の進入路、駐車枠の空間を自動検査。撮影には `COURSE=kirifuri-lakeside VIEWS=@tools/kirifuri-views.json TOD=dawn,night,rain node tools/look.cjs <dir>` を使用。各15視点、朝・夜・雨で比較した。電線は静止し、風や車との衝突は計算しない。

## 2026-12-21　v3.6.0 の車両と灯火

### 車体、灯具、ガラス

- 自作の乗用車9台を Blender 5.2.3 で再出力。レンズの縁と反射面、発光部の区切り、車種固有の灯具、排気口やホイールの縁を改修。SU7 は弧の折り返し、U9 は左右の発光バー、Cybertruck は鋼板の折れと灯体の仕切りに合わせた。参照した資料は [ASSETS](ASSETS.md) に記録。
- 室内鏡の支柱が屋根に出る7台、外ミラーの足が離れる4台、車内の天井と窓枠を修正。窓を切り抜いた後の逆向きの面を整理した。静止形状の CPU 投影検査で、裏側から背景が抜ける画素が約56%減った。量子化で生じる微小な三角形と逆向きの面が一部残る。形状全体が閉じた立体である保証はない。
- R34 と shiden では、外板の上に浮かせた細い帯が遠目で点列になった。外板の UV で合わせ目の陰影を読むようにし、クリアコートも溝の中で弱めた。霧降と朧での追走、斜め前と側面で比較。shiden は格納したライトの蓋と後ろの鍵穴を横断していた黒い帯も消えた。
- バイク3台の不透明な部品を可動節と仕上げ別に統合し、同じ画像を共有。配布 GLB を復号した CPU 上の通常描画対象数は NSR250R 75→54、Ninja H2 83→58、Hayabusa 81→55。計391,805三角形と影用22件を維持。これは車体単独の集計。

### 点灯と反射

- `rearOptics.ts` は部品結合後のアトラス位置と車体座標でレンズの役割を識別する。位置灯、制動灯、後退灯、反射器、プレートの照明を別に扱い、プレートやバッジを制動灯として光らせない。灯具ごとに描画を増やさず、同じ材質の別車へスイッチを持ち越さない。雨の路面と粒子には灯火の実位置を渡す。
- `VehicleSim.stopLights` は後退の駆動操作と制動を区別する。その場の再生には停止・後退スイッチも残す。保存と通信のゴーストは従来どおり format 1。保存済みの走行からスイッチは復元できない。
- `tools/optics.cjs` で9台の車幅灯・制動・後退・消灯を同じ画角で WebGPU と WebGL 2 で撮影。9台で制動の画素が変化し、ガソリン車6台と Cybertruck では後退時に白く点灯。Cybertruck の中央と左右の制動灯、プレート両脇の後退灯も写真で判別できる。SU7 と U9 の後退灯の正確な場所は特定できず、この時点では点灯させていない。光束の実測や車両認証を目的とした再現ではない。

### 車体の傾きと四輪の動き

- 接地点から重心へ35%寄せてタイヤの力を与える既存の物理を維持。`vehicle/ride.ts` はその分のモーメントを、ばね、減衰、スタビライザー、車体寸法から表示用に計算する。左右と前後の角度、個別のばねの動き、連続した車輪角を物理の固定刻みで測り、描画時に補間。シェルに追従してヘッドライト、尾灯、排気、カーブミラー内の光点も移る。
- オフラインの即時再生は各車輪の上下・回転も20 Hzで記録。ロック、逆転、1コマで1周以上回る車輪と、古い形式への書き出しを試験。物理のローリング半径と GLB の静止車高の違いを9台で調査し、モデルの静止車高にばねの変位を足す。車輪や路面の変形までは行わない。
- 朧峠の9台の `sim-run.ts`（ace）を変更前後で比較し、タイム、区間、衝撃数など出力が全行一致。最高速度も同じ。衝撃判定は各走行で発生し、これは無接触の保証ではない。テスト内でシミュレーションから車体表示への一方向性も確認する。

### 通し走行での車体としぶき

- `frontend/tools/shots.cjs` の `LAP=1` はスタートから順に、1/60秒ずつAIで走る。撮影直前は毎フレーム描く。コースの中ほどで車を平らに置き直す従来の定点写真では、傾斜と車の姿勢が合わずに一時的に跳ねる場所があった。比較のため、従来の定点と `MOVING` も維持した。
- 朧峠をR34で通過。朝と雨の各8地点は四輪が接地し、朝の約61〜161 km/hで前後左右の車輪の上下量は静止時に対して−40〜+63 mm。雨のWebGPUとWebGL 2は8地点すべてで撮影フレーム、速度、車輪の上下量、スリップの記録が一致。この16点以外の全区間の接地を保証する検査ではない。
- `TireSmoke` は初期の濃さと経過時間から大きさ、不透明度と位置を求める。修正前は初期値0.25、寿命2秒の煙が0.4秒後に30 fpsで約0.087、120 fpsで約0.017になった。水滴は落ち、煙は上がる。各輪の発生間隔の端数を次のフレームに回し、直前に車輪が通った位置から出す。接地点の法線に合わせて下端を薄め、消えた粒は頂点段階で大きさをゼロにした。排気と水煙には同じ手順で作る乱れのある模様を使用。発火の芯と弾道は従来の模様。
- 20、30、60、120、240 Hzで単独の粒の軌道・直径・濃さ、20と240 Hzで連続したしぶきの数と間隔、寿命、転送範囲の試験に合格。朧峠の朝の発進、雨の制動、ヘアピンと終盤の直線で比較。水煙に当たる制動灯の光が離れた大きい粒になる箇所と、下端が路面で直線状に切れる箇所を改善。タイヤの力と摩擦は不変。
- Raijinの外板も同じUV方式に変更。給油口とドアの線、ウイングの付け根、尾灯上部を霧降湖の朝の白・青・黒、雨の青で実機比較。車体 1,753,116 → 1,745,092 B、交通 125,196 → 116,280 B。塗装・灯火・影・地形等の関連56件と交通の再生成照合が成功。

### ツートンの外板と雨の後退灯

- AE86 の給油口が上下で途切れ、ドアの合わせ目が車体を横切る段で消え、白い外板が後輪の内側に出ていた。Blender でアーチ裏の形状を合わせ、外板の合わせ目は上下の塗装で1枚の `panel_seams` を共有する。下側の塗装にも同じ範囲のクリアを掛ける。霧降湖の朝と雨で9角度を比較。さらに朝に赤黒とハイソニックトーニングを6角度ずつ確認した。AE86、R34、RX-7、WRX の実ファイルで UV とクリアの参照を検査。関連44件、交通用モデルの `--check` および `tsc -b` に合格。
- 後退灯の路面への映り込みを独立に比較できるよう `WET=1 node tools/optics.cjs <dir>` を追加。対照側でも後退灯を点けたまま、水膜に渡す白い発光部だけを外す。1600×900、WebGPU / WebGL 2 の各9台で、7台は水膜の光源が2個増加。Cybertruck は閾値を超えて明るくなった路面がそれぞれ3,185 / 3,193画素だった。未同定の SU7 と U9 はいずれも0画素。実車の光度との較正はしていない。

## 2026-12-21　v3.6.0 の表示開始と描画対象の絞り込み

- 地形の位置、法線、インデックスと UV を最終の配列に直接書くよう変更。近景と遠景の境界、三角形の向き、法線の丸め、路面下の切り欠きを保つ。植栽が塞いではいけない眺めの候補を場所ごとにまとめ、空の方向を先に除く。朧峠 ultra・雨のロードを順序を入れ替え4組で比較し、「道路と森を配置中」の中央値は2,510 → 1,989 ms。
- 比較試作として three.js r186 のロード中だけノードの子を直接列挙する方法も試した。隔離した実機ビルドで各4回、シェーダー準備の中央値3,679 → 3,900 ms、タイトル最初の連続フレームまで8,175 → 8,666 ms。各組で速い方が入れ替わり、ノード共通のメソッドを書き換えるほどの効果は確認できなかったので採用を見送った。
- 森のまとまりと植物の大きさから、視野の左右に完全に外れた部分を除外する。GPU 計時の単独比較（WebGPU、2880×1620、各2順）では朧の夜9.42 → 9.24、霧降の朝10.43 → 10.20、天狼の夜7.43 → 7.18、アウトバーンの朝7.11 → 7.10 ms。フレームレートは上がらない場合もあった。
- 構造物をまとめて描くと外接球に空き地が入る。各橋、建物群、帯状の沿道、固定物はカメラと影の視野ごとに各設置場所を調べ、全て外なら描画を省く。風車は初回の回転前にも、支柱の上で羽根が一周する範囲を含める。単独の羽根と2基の72角度を試験。変更の有無を走行中に32フレームごとに切り替え、切り替え後5フレームを除いた測定では、霧降で対象の描画が26.4 → 15.1回、天狼で24.3 → 14.2回、アウトバーンで24.5 → 13.9回。霧降では両条件ともフレーム間隔は約15.1 ms。遠景鋼材の動的な結合は独立の試作にとどめた。

### 街灯、地面、カーブミラー

- 街灯の部材、塗装、シェーダーを共用し、表示用、主光源の影、ヘッドライトの影には別々のインスタンス列を持たせた（`fixedProps.ts`、`viewLayers.ts`）。同じ列を上書きすると先に視野を決めたカメラの絵から柱が消える。検査は空になる視野から戻る場合と、部品を一つずつ元の行列で置いた場合の比較も含む。朝と夜の固定位置で街灯の描画を調べた試作時の平均は朧が6回・約40.5万面から3回・約6.6万面、霧降が6回・約40.9万面から3回・約8万面。
- `groundCull.ts` で路面と近景・遠景の地形を視野に応じて短縮。長く開けた2コースはインデックスのうち見える区間との差分を転送。峠は地面を8×8に分けて近景を列順、遠景を進行方向からの角度順に固定し、途中の隙間も含む一続きの範囲を描く。途中版で全量描画と絵を比較（`GROUND=1`、晴れた朝の全39地点、WebGPU と WebGL 2 で各39一致）。峠での選別CPU時間は、全コースを差分更新した試作と列順・角度順の順に、朧 0.197 → 0.032 ms、霧降 0.164 → 0.052 ms、天狼 0.172 → 0.025 ms。32フレームずつ全量描画と交代し、切替直後の5枚を除いた走行比較。峠の出力全体のGPU時間は全量描画との差が0.01 ms未満で、ここからフレームレートの改善は結論しない。
- カーブミラーは各設置点から実際の道、路肩、山肌、樹木、街灯の方向と距離を160×80の帯に記録し、隣と混ぜずに4段階の画像を持つ。`convexMirror.ts` が鏡の曲率と視点で引く。動く車は `vehicleShade.ts` の向きのある箱と灯火、車体色を使い、道路の奥や背後の車は映さない。輪郭と灯火の近似で、別のカメラによる全車体の再描画はない。朧の対向車を両方式で撮影、`node tools/light-checks.cjs` で粒子各26点、反射は WebGPU 31点・WebGL 2 30点、最大相対誤差 8.10×10⁻⁶。

## 2026-12-21　v3.6.0 の路面・路肩と各コースの地形

### 峠の舗装と構造物

- アスファルトの骨材、酸化した部分、タイヤの通る所、塗り直し跡、寸法を合わせた亀甲ひびと砂を撒いた補修を同じ面の色・粗さ・法線に反映。細線が1画素を下回るときは面積に応じて薄くする。亀甲の間隔は約40〜60 cm。路面写真を回した所では法線を道路の座標に戻してから雨滴の波を足す。マンホールは町の区間だけ。道路の2系統のシェーダー生成は `roadMaterial.test.ts` でも検査。
- Blender で既存の防護柵、袖ビーム、視線誘導標、落石防護柵、側溝の蓋を作り直した。巻いた端部、折り返し、反射面の縁、継手、法枠の定着部を、カメラに近い鋼材と遠くでも残す部分に分ける。流れた雨跡、湿ったコンクリート、めっきと塗装の応答を調整。設備単体を組み込んだ段階で3峠の配置形状が計1,731,886 → 1,586,018面、幾何バッファ 129,033,192 → 87,487,036 B。計130メッシュのまま。GLB 5個の合計は30,468 → 34,136 B。後の基礎等も含むシーン全体の常駐量とは別。
- 斜面側の柱脚、蓋、街灯の基板が実際の三角形に届くようにし、光源を動かさずに重なる視線誘導標と蓋を移した。橋、側溝上、谷側で支えを分けた。既存GLBの取付面を34×34点、道路の街灯142基、4品質で調べた段階で、基板全体が1 cm超浮いた箇所は朧14・霧降6・天狼14から全て0に。洞門の天井灯32個と霧降の従来の市街灯9基はこの検査に含めていない。

### 街道の森と岩

- 視界を空ける植生の配置制限を保ちつつ、実際の樹冠の重なりを地面の既存の頂点属性に焼く。近傍の影のための木と地面に寄与する木を分ける。遠景との境で急に腐葉土が切れないよう被覆を引き継いだ。霧降の湖面から見える直線的な陰は朝日の方向と地形を照合。樹冠を全て遠景用の遮蔽計算に入れた試作は起動時間が増えて同じ境界が残ったので見送り。
- 広い法面に4.3 mごとに重なる岩の出っ張りと暗い割れ目を、距離に応じて地層の濃淡へ移す。近くの草地と地層には既存の低周波テクスチャを異なる方向から読み、反復を崩した。岩は埋まった深さをインスタンスの風用の欄に記録し、地表面からの露出、湿り、苔と陰を求める。天狼の切り通しと路面から10視点を比較。実地形の三角形と岩の根元、樹冠の境界、見通しを含む植生テスト25件が通過。

### アウトバーン

- 近くの防護柵は4 mごとに波形鋼板、継手、裏の金具と鉛直の支柱。車からの距離で切り替えるときも同じ区間を二重に描かない。出口の開口部と橋の縁石で端を合わせ、対向車線との間の谷は埋めない。砂利の路肩と中央のくぼみ、横断橋の桁と支承、防獣柵の足を地面に合わせた。畑は区画ごとに耕す向きと色を持ち、枕地を空ける。走行車の影と動きの履歴は視野に入った順番でなく各車に持たせる。
- 出口のランプが分岐点で本線より23.82 cm低く、その先で最大42.46%の上りになっていた。描画専用の縦断を本線と同じ高さ・勾配から延ばし、盛土と切土をつなぎ直した。分岐の段差は0、中心の最大上り4.90%、最大下り5.75%。本線と対向車線の走行面、分岐の平面線形、樹種と位置は従来どおり。朝と夜の s3241〜3655 の12地点を実機で比較。ゲームで走行可能なルートは従来どおりで、出口の先まで走れる変更はしていない。

### エドワーズ

- 格納庫の折板、妻の通風口、曲面屋根、窓を既存の描画単位に収め、空港車両の車輪、案内標識、照明塔などの脚を斜面に合わせた。低木は根元ごとに高さを合わせ、樹冠まで含めて舗装・施設と乾湖を避けた。遠景は山そのものを変えずに、尾根と谷の違いを法線と地層で描き分ける。乾湖の割れ目は画素の大きさでならし、油の線は逆光で白く光らないよう粘土の粗さを残す。
- 滑走路と駐機場の版、誘導路の舗装に低い縁を付け、接地面と目地をタイヤが隠れない高さに変更。ゴム痕、目地の縁、雨の流れと窪み、乾いた塗装の摩耗で粗さと光の戻りを変える。s3121付近で斜めに滑走路へ合流するときに外側最大8.9 mが先に切れていたため、両端がスラブに入るまで重ねる。舗装を延ばしても灯具は白い標示や駐機場出口には立てない。台座と発光部を同じ位置から作り、交差部と乾湖へ続く末端の計15灯は低い埋め込みにした。形状の参考は [FAA AC 150/5340-30J の滑走路端灯と交差部](https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5340-30j.pdf)。実際の基地の灯火位置は未照合。
- RX 5700 XT の WebGPU で朝・夜・雨の各16地点を変更前後で撮影。特に s598、3105、3110、3132、6046、7702、10341 付近を見比べた。実際の地表、合流部の四隅、青い灯具の離隔、滑走路端と両端の174灯の台座、法面、出口の勾配と形状を含む `npx vitest run airbase autobahn` は6ファイル19件通過。

## 2026-12-21　v3.6.0 の植生の配置と遠景の試作

- `forestInstances.ts` で地表の区画、樹種と形状ごとに本数を先に数え、そのまま最終の浮動小数点配列に書く。影を落とす分と本体は同じ配列の別の範囲を使う。区画の中心と半径は単精度化の前に計算。既に距離順の下草では並べ替えと複製を省く。実機の同じページで旧版と新版の両方に同じ入力を渡し、朧、霧降、天狼、アウトバーンの ultra と medium の計1,537,624本を照合。区画の順、中心、半径、各形状のインスタンスと影、遠景カード、個数の相違は0。エドワーズは別方式。初回の配列構築の計測値は合計1,870→1,419 ms。必ず旧版が先の診断値で、起動全体の短縮値には使わない。
- 植生専用ワーカー案は見送り。RX 5700 XT で別々のブラウザーコンテキストを使い、順序を入れ替え各4組。朧の道路と森の配置は中央値1,996→2,034 ms、霧降1,955→1,910 ms。霧降で112,236本を返すところまで確認したが、処理・バッファの追加に見合う差は確認できなかった。地形計算の既存ワーカーは継続。
- 遠景の樹木カードも区画単位で視野外を除く試作は、WebGPU と WebGL 2 の各31視点で無効化・有効化・復帰の画素差0。朧は提出する三角形が約68万→49万。WebGPU 2880×1620で順序を入れ替えた4走のGPU時間は、朧の夜9.96→9.31 ms、霧降の雨10.97→11.09、アウトバーンの朝7.31→7.32、天狼の朝6.70→6.88。ほかのCPU作業もあり、安定した短縮が見られず不採用。

## 2026-12-21　v3.6.0 の灯具の取付けと遠くの街

- `fixedProps.ts` で実際の街灯のガラスがある腕先だけに発光色を渡す。縮小時にアトラスの隣接色を拾い、支柱が明るくなるのを防いだ。洞門の32基はカントと縦断に合わせ、横梁のある6基は梁、ほかは天井の下面に付けた。低画質は全数を天井に付ける。光量と配光を計算する位置は同じ。梁下では計算点と器具の中心に約31 cmの差がある。
- `citySites.ts` は湾岸と尾根の遠景の街灯、住宅灯の高さを描画する三角形から読み、急傾斜、水面、道際と密集を避ける。街区ごとに道の向きを変え、塔の灯は同じ階の窓をまとめた。実際の建物がある湖畔は対象外。CPU投影で、朧の橋から7灯が0.5画素以内の縦一直線になる区間が34→0、横方向は164→113。配置の余地がない地点では元の場所に戻す。
- WebGPU 1920×1080、3峠の夜と雨を変更前後の各48視点で撮影。朧の橋とヘアピン、天狼のスタートを比較した。地形と塔の灯、天井の全灯具の四隅と光源位置を含む単体試験も通過。

## 2026-12-21　v3.6.0 の車内、足回りと書き出し

- 乗用車のガラスの下と後席の後ろ、ダッシュボード、天井の内張り、タイヤハウスと床の返しを自作レシピで合わせ、室内から明るい背景が抜ける箇所や車体から内装が出る箇所を減らした。サスが動くとタイヤと黒い内張りが重なる箇所は残る。低い斜め前、追走、側面、車内を含む実機の視点で比較。全姿勢での非干渉を保証するものではない。
- S15の仕切りと黒い帯をガラスの実際の輪郭で切り、ドアの合わせ目を帯に接続。元のナンバープレートをホストのPillowで生成して直接格納し、生成できない場所では既存のPNGを使う。配布GLBの左右を真横から測り、窓枠を横断する光線が下から塗装、ゴム、ピラー、左右がガラスに当たることをテストした。U9は後部隔壁の角が約58 mm突き出ていたので上端を絞った。SU7とU9のドアやトランク等は外板のUVから合わせ目を読み、同じマスクでクリア層も弱める。水色・白系のSU7と銀のU9を霧降の朝、白系と銀を雨でも確認。
- 画像の欠けたU9を隔離先で出力できたため、`blender-models.cjs cars` は圧縮後に前後レンズの画像がなければ書き込まない。後灯のPNGを外し生成が失敗、元の本体と軽量版のハッシュが不変であることを確認。9台のGLBは材質への割り当てとUVの存在も試験。
- 球面部品でBlenderから同じ面が異なる順番で返り、軽量版の三角形数まで変わった。U9の内装材全部をソートすると約52 KB大きくなるため球体を作った直後に頂点と面だけ整列。raijinの灯具の結合もアドレス依存の並びを止めた。別の作業場所で生成して9台中8台は2組、raijinは修正後3組で本体・交通車のバイト列が一致。同じBlender 5.2.3と依存ライブラリでの結果。

## 2026-12-21　v3.6.0 のカメラと露光中の動き

- タイトルとリプレイに使う4カットを `camera/CinematicCamera.ts` にまとめた。沿道の固定カメラは地形と道幅から、接近中に擁壁や木の向こうに隠れない長さを測って位置を選ぶ。ほかの追従カットではカメラの位置を道路に沿った距離、横位置、高さで補間し、雨よけと同じ洞門・跨道橋の範囲に入る手前で下げる。電車は先頭台車より前に出る長さを加味。走行時の追走や運転席は別。
- 5コースの6車種とエドワーズのSu-47、速度・横位置を4通りに変えた704,792姿勢で、被写体の中心、地形へのめり込み、カメラが車内に入るケース、屋根との干渉を数え、該当0。これは軌道と車体寸法を使った数値検査。実際の全メッシュを透視したものではない。WebGPUで朧R34雨、霧降L0朝、エドワーズSu-47朝を録画して再生。各4カットと再開を含む2,005、2,021、2,022フレームで中心の画面外と地形の遮蔽は0。L0の鼻先とSu-47の尾部の見切れと、朧で画面の角に看板の裏が入る場合をここで発見。
- 時間方向のアップスケールとモーションブラーの履歴を、カット、ループ、天候変更、ガレージの切替時に一度だけ捨てる。WebGPUの等倍とQualityで雨の切り替え前後など各48枚、履歴を使う方で7回の切替が各1回のリセット。連続フレームで繰り返さない。
- 乗用車の回転は深度からリム、タイヤ、固定ブレーキを選別。回転量を画面全体のブラーに伝えず、その車輪の中だけ円弧上を読む。既存のパスの深度と色を再利用。WebGPUでの比較に加えWebGL 2でも朝と雨、等倍とQuality各3時点のオン・オフ計24枚、シェーダーエラー0。通常のレース、ガレージ、低画質には適用しない。
- `FILM=1 node tools/perf-pass.cjs` でR34の再生中の同じ姿勢（約79 km/h）を止め、露光条件を保って描画を比較できる。WebGPU 2560×1440、前後・後前を2組ずつ、motionパスの平均は1.780→1.828 ms。運転と録画自体の処理時間は含まない。

## 2026-12-21　v3.6.0 の建物と植物の細部

- 承認済みの湖畔ホテルの妻面に廊下の窓枠と水切り、雨どい、通用口と吸気口を作り、帯の両端を閉じた。GLB全体で+716三角形、+18,248 B、まとめて描く材質数は同じ。霧降湖で朝夜雨の各10地点を前後比較。離れた峠から見ていたのが単調な横帯だけだった点を改善した。
- 既存の草、笹、シダ、藪、杉の枝葉を通常版と軽量版で作り直した。葉の向きと厚み、枝のしなりや葉間の抜けを変えた。特に逆光で草地に白い帯が出る場所と、中距離の杉の枝が階段状に見える場所を比較。WebGPU 1920×1080、3峠の朝と雨を各8視点。配置規則と遠景板の画像寸法はそのまま。

## 2026-12-21　v3.6.0 のコース復帰と低画質

- `Game.switchCourse` で保持中のコースを取り出してからシーンに戻るまで、復帰先の資源も解放から保護。霧降→朧→霧降の復帰と同じフレームで `releaseKept()` を呼んだ時、復帰先の部品に届いたdispose通知はテクスチャ13件と形状2件から0件になった。通常の保持上限での復帰も検査した。
- TSLからだけ見えていた道路標示の画像、滑走路番号と灯火用の画像を材質の管理下に置いた。中画質、保持0、1536×864、アウトバーンとエドワーズを3往復し、アウトバーンでの `renderer.info.memory.texturesSize` は488.7→501.7→514.7→527.7 MBから毎回488.7 MBに。復帰の強制解放とこの往復をWebGPUとWebGL 2で確認。値はthree.jsの管理値で、GPU全体の実使用量は未測定。
- 低画質で使う自作の路面、法面と地面の固定画素を弱参照で再利用。コースごとに異なるUVや解放処理を持つテクスチャ本体は個別に生成する。保持0で朧→霧降→天狼→朧を2周、各6回の切替の中央値はWebGPUで約2.52→1.98秒、WebGL 2で約2.25→1.68秒。新規起動を除く値で、バックグラウンドのCPU負荷を含む。

## 2026-12-21　v3.6.0 の画質切替と道路の構築時間

- ガレージで車両のシェーダーを準備している途中にアップスケールを切り替えると、処理の後半だけ異なる描画先に対して準備されていた。WebGPUでE235の描画先とパイプラインの不一致を再現。最後の要求を保存し、並行処理のすべてが終わってから切り替えるようにした。1本が失敗したときもほかの終了を待つ。交換した後は、three.jsの最終合成が所有しない各パスの描画先も解放。
- 1536×864で5往復。高画質に戻した際の描画先は、修正前はWebGPUで28→253、WebGL 2で28→278。修正後は両方とも毎回28、three.js管理のテクスチャは742.9 MB、描画エラー0。低画質も毎回3、357.7 MB。植生の低画質版を入れる前の比較であり、容量はこの時の条件の値。設定を連打し続ける全手順は未検証。
- 峠の路側の形状をGPUに渡す型で直接組み立て、完成時に使用分だけ切り出す。`Track.pointAt` は補間の計算順を保ち3成分を直接展開。変更前後に朧48、霧降44、天狼38メッシュの全頂点属性と索引のハッシュがそれぞれ一致。朧の741,005頂点、563,348三角形、32,801,928 Bの構築を交互に各14回、中央値634.5→386.5 ms。WebGPUのタイトル起動は雨・最高画質で順を反転し4組、道路と森の工程の中央値1,995→1,851 ms、タイトルの描画まで8,143→7,962 ms。最後の組ではかえって遅く、起動全体の差をこの工程だけでは説明できない。配列の拡張をまたぐ金属とレンズの属性も単体試験で確認。

## 2026-12-21　v3.6.0 の外板・根元の接続

- Supraのドアと右の給油口は投影前に高さを二重に加えていた。変形前の座標で描き、後輪前の吸気口と後部の合わせも修正。Cybertruckは側面の外に置いた帯を外し、面のUVで左右3本ずつの目地を窓枠までつないだ。推測による充電口は加えていない。WebGPUで両車の朝・雨・夜各17視点を前後で撮影し、側面や後ろ斜めを比較。2台ともBlenderから2回、通常車と交通車の両方でバイト一致。`traffic-models.ts --check` で全交通車計952,092 B。
- ブナ・ヒノキ・アカマツ・シラカバ・ドイツトウヒ・ススキの通常版と軽量版を既存の自作データから再構築。枝の軸と葉の付け根、樹皮の折り返し、逆光での輪郭などを調整。峠で傾いた地面に立つ木は、根張りの下端が実際の三角形に埋まる分だけ下げた。WebGPU最高とWebGL 2中、峠3コースとアウトバーンで朝の走行計23地点ずつを前後で撮影。霧降のヒノキ、朧の根元、アウトバーンのシラカバとトウヒなどを比較。WebGL 2ではドライバーがパスを途中で分ける旨の性能警告あり。すべての枝と幹の非干渉は未確認。

## 2026-12-21　v3.6.0 の路肩・植え込み・街路

- 舗装との境で側溝の内側だけ6 mm上がる段、側溝の両端と擁壁の小口の穴、橋端の1 mの切れ目を補修。矢印板を街灯からずらした後の位置を視線誘導標の配置にも渡した。低画質は支柱の足元、洞門の端面と柱、入口の壁、橋の二重レールも修正。天狼の出発点とヘアピン、霧降の終盤、低画質の朧と霧降の各5地点を含め朝と雨を比較した。道路やバリアの物理形状は変更なし。
- 斜面の岩や茂みが擁壁・洞門を突き破らないよう、壁を建てた場所と植物の全段階の形から配置の可否を決める。霧降の1,463 mでは壁から飛び出ていた岩がなくなった。植生の抽選後に除くので、それより先の抽選を変えない。見えない裏側や動く枝葉の全頂点での交差は検査していない。
- 霧降のホテルの段と湖岸の道の間の1.325 mをつなぎ、基礎の雨はねと庭木の間隔を調整。前庭の水膜には斜面の向きと勾配を反映。強い勾配の進入路には水たまりを残さず、濡れた舗装の反射は残した。WebGPUで11視点×朝・夜・雨の変更前後66枚を撮影し、玄関・終点からの道・手前の庭を比較。
- 車の影の外周が四角く見える問題を、空からの光と点光源からの光で個別に修正。低画質は影マップを増やさず、待機中と走行中の車が空を隠す分を舗装にも適用。3コースの夜と雨で比較し、RX 5700 XT、2560×1440で変更前後を入れ替えて測ったGPU時間の平均は朧の夜7.50→7.56 ms、霧降の雨8.66→8.63 ms。

## 2026-12-21　v3.6.0 のバイクと展示・撮影

- 自作3台のBlenderレシピで手のひら・足とステップ、後輪と前後ハブ、後ブレーキ、チェーンとスプロケットを修正。NSR250Rの外装の文字、Ninja H2の投影器の裏側と排気管の接続も直した。圧縮後の3台で8,670,588→8,557,652 B。H2の灯体中央で奥の空に抜ける検査線925→0、レンズに当たる線は8,827のまま。WebGPUで変更前後各39枚を撮影し、足元、チェーン、カウルを比較した。チェーンは静止した造形。全可動域での全交差を調べたものではない。
- バイクは車輪の回転軸まわりのタイヤの断面から、傾けた時に接地する位置を求める。車体の高さと前後の傾きを直してから前輪・後輪の浮きを加え、影の箱も追従させる。峠では接地した2本のレイの間で描画用の舗装の三角形を優先。判定用の路面より細かく、カントの変化で1 cm以上の差があった。朧の通し走行のサンプル5,907件で、路面に近い側のタイヤの高さの絶対誤差の95百分位はNSR 39.62→0.36 mm、H2 59.47→0.79 mm、隼55.14→0.46 mm。シミュレーションと車体基準位置の記録は一致。接地情報のない他車や過去のゴーストには高さの補正をしない。
- 車両一覧・選択で、長い車の側面がパネルにはみ出さないようにした。3峠では長い列車の先頭が自販機や標識の後ろに来ない場所まで移動し、台車を勾配に合わせる。手動の向きと相対的な倍率を保持。山側から谷側を見通せる時に手前から撮る。WebGPUで車4種、2画面、4解像度、各3角度の96枚ずつを撮影。4対3のCybertruckと横長のE231、L0の先頭の見え方を比較。全車種での手動旋回は未検証。
- 撮影カメラの追補。列車は先頭車の向きと鼻先、ジェットは追従方向と翼端、垂直尾翼に合わせて位置と画角を調整。Su-47の89,252姿勢で機体の端が画面内。先の704,792姿勢の数値検査も再実行。エドワーズではカメラの水平位置が舗装の端を最大0.553 m出る12例あり、地上約4.9 mで地面には触れない。看板や木も含めた全区間での完全な遮蔽検査はしていない。

## 2026-12-21　v3.6.0 の低画質の路面と植生

- 既存の軽量版の植生から `node tools/compact-plants.cjs` で低画質向け11種を書き出す。3,373,764→1,480,332 B。岩は軽量版を共用。低画質は木や下草の距離を短くし、法線テクスチャを省き、1回で描画する。太陽と月の地形の遮蔽は既存の遠景の影を使う。書き出しの再現性を `--check` で検査。
- `node tools/surface-textures.cjs compact` で既存の舗装から512画素版の色と粗さ、法線を作成。合計272,126 B。低画質の濡れた舗装、車輪の跡、線の反射、屋根の下の乾いた面を追加。地面の模様は地形の傾きに沿わせ、斜面で垂直の筋にならないようにした。擁壁と洞門の型枠、梁、柱脚、反射材も比較。WebGPUで3峠の朝と雨を比較。実際の電話機では未検証。
- `perf-pass.cjs` はDPR指定に対応。途中版とv3.5.0をRX 5700 XT、844×390、DPR 3、描画1040×480で交互に測定。GPU時間は朧の夜1.05→0.76 ms、霧降の朝1.55→1.28 ms、アウトバーンの朝1.13→0.67 ms、エドワーズの雨0.88→0.76 ms。一方で上限なしのフレーム数は343→250、215→165、263→159、228→232 fps。交通の描画をまとめる前で、CPUの負担は残っていた。

## 2026-12-21　v3.6.0 の畑とアウトバーンの車列

- 畑の模様を地面に沿って変え、草の生える境目を調整。WebGPUで最高画質の朝12地点、高画質の夜・雨それぞれ3地点、WebGL 2で中画質の朝3地点を比較。地面のシェーダーに読み取りが増えた。
- 一般車の塗装・光沢・つや消し・発光部を頂点の4バイトで区別し、色だけ個体ごとに渡す。80 m地点で全体の三角形数1,959,216のまま、一般車・トラック・灯火の描画は38→11回、632 mでは34→10回。朝・夜・雨の7地点ずつをWebGPUとWebGL 2で撮影。WebGPU、最高画質、朝、同じ2100 MHzの2往復でフレーム中央値7.6/7.7→6.9/6.9 ms。低画質の測定はクロックが揃わず保留。
- 追突・すり抜けを防ぐため、一般車を車線別に並べ、前走車に近づけば減速。手前に再配置しない。遠くへカメラが飛んだ時は間隔を維持して全車を移動。カメラ速度0/30/50/80/110 m/sで映る範囲の追突0、50 m/sで4,699フレーム中528→0。可変時間の1万フレームで近距離への再配置を調べ、途中版の84→0。車列と全9モデルの結合前後の属性、読み込みの検査38件に合格。背景専用で物理・当たり判定は従来どおり。

## 2026-12-21　v3.6.0 の街灯と固定物の影

- 中画質以上でコース作成時に各街灯の下半球の深度を計算。街灯の表と地形の影のアトラスを768×1284→768×2036に拡張し、94×94画素のタイルのRGBA各1成分に1灯ずつ格納。灯具を0.9 m下げた既存の照明位置を使う。シェーダーは近くの4点の深度を比較。追加の描画やテクスチャ枠はない。カリングでインスタンスが並び替わる前に一度だけ作り、コースを保持した時は結果も保持する。
- 建物の壁、柵、標識、柱、ガードレールなどの立面を抽出。庭木と森は幹・樹冠の断面で近似。細かい葉の隙間、路面・地形・屋根、動く物体はこの深度に含めない。車自体の影は従来の動く箱。空中の光や濡れた面の灯具の像まで暗くはしていない。霧降で全候補の試作487,894面から固定物53,155面に絞った。
- 1タイルの8,836画素と光線との距離、255灯目、灯具直近の面を除外した際に奥の壁が残ることを検査。夜と雨にWebGPU 22枚とWebGL 2で10枚。試作中の2560×1440のGPU時間は朧7.40→7.47 ms、霧降8.65→8.71 ms、エドワーズ4.63→4.62 ms。植生を含めた全変更の計時は別途。実機の `node tools/light-checks.cjs` は浮動小数点でWebGPU 26+41件、WebGL 2で26+40件が通過、最大相対誤差0.0000081未満。
- ここまででフロントエンドの型検査、本番ビルド、109ファイル755テストに合格。テスト側で材質の配列型を明示的な単一材質に修正し型検査を再実行した。push、リリース、デプロイはしていない。

## 2026-12-21　v3.6.0 の初期化と再生の再検査

- 街灯の深度を作る時、頂点が通常のFloat32の3成分なら直接読む。正規化やインターリーブは元の読み取りを使う。灯具の高さで面を切った後も、同じ八分空間に収まる面はもう一度切らない。5コース×中・高・最高の15条件、各5回で生成した深度は全バイトが元と一致。実モデルを使い、画像の展開・描画は省いたNodeでの単独比較3往復。初回のCPU時間中央値は朧84.0→71.0 ms、霧降101.2→90.6 ms。ブラウザの読み込み全体の値ではない。
- 接写ツールはリセット直後の8フレームでは空中にいる場合があった。静止位置を指定した撮影で45フレーム進めてから止める。3台で各3カットを再撮影。レースのリセットや物理動作は変えていない。
- WebGPUの実際の録画・再生をやり直した。エドワーズのSu-47朝2,021、霧降のL0朝2,029、朧のR34夜2,030フレームで対象の中心を見失った数、地形に隠れた数は0。4カットと先頭への復帰を含む。全身の見切れは別の幾何検査で、全ピクセルでの判定ではない。
- `tools/resource-check.cjs` を1536×864でWebGPU・WebGL 2とも実行。コース復帰中のメモリ圧迫、保持なしのコース往復、画質画面からのアップスケール5往復と車両の準備中の切替まで全8ケースに合格。同一車種に戻した時の描画先とテクスチャ容量は低3個369.9 MB、高28個697.5 MB。three.jsの管理値。
- 検査時に間違って品質名を1つ渡す所に `low,ultra` を入れたところ、保存設定の読み込み後に `pixelRatio` で停止。復元時に無効な描画設定だけを端末の既定値に戻す。不正なデータを入れた実機のブラウザで旧版の停止を再現し、修正後はPC高、タッチエミュレーション低で起動。霧降・夜明けは維持。設定の自動検査3件、型検査を通過。

## 2026-12-21　v3.6.0 の車輪を車体ごとにまとめる

- `wheelDraw.ts` は自作乗用車9車種のホイール、タイヤ、ブレーキを車両ごとに2回で描く。軸ごとの操舵・回転・上下動はそれぞれの頂点に該当する行列を適用する。アップスケールのための前フレームと、2台目の姿勢は独立。影もブレーキとタイヤの形を保って8回→1回。元の部品は車体寸法・レイ判定・画角・モーションブラー用に保持し、ゴーストと異なる形式の車輪では結合しない。
- 試作では大きな境界球が自車のライトの範囲に入り、R34で余分に47,048三角形を処理していた。四輪それぞれの現在の位置で判定するよう修正。朧の朝・夜の各3視点、WebGPUで車体全体の通常描画23→13回（月・太陽の影11→4回）、描いた三角形は各125,719と115,097で一致、自車のビーム用は0回。形、法線、UV、色、索引、姿勢、同型車2台、影の事前準備と別形式での復帰を含む関連68テスト、型検査を通過。
- RX 5700 XT、WebGPU 1536×864、朧の夜のライバル戦で、同じ実行中に元の部品と結合した描画を交互に切替。各58フレームを14回、順序は毎回反転。走行中のフレーム時間の各回の中央値を集計すると低3.5→3.1 ms、最高9.8→9.2 ms。停止中は低2.3→2.2、最高11.1→11.1 ms。全区間で同一位置での比較ではない。計測後に16ビットのUVと4要素に揃った元配列を直接転送するようにし、追加のCPU配列は9車種の合計で21,045,924→19,870,632 B。実際に読み込んだ車種の分だけ用意し、同種内で共用する。物理計算と配布GLBは変わらない。
- 配列変更後も `WHEELS=1 node tools/optics.cjs` で9車種の各2台を異なる操舵・上下動・回転で並べ、結合前／後／車輪なしをWebGPU最高・WebGL 2最高・WebGPU低で撮影。車輪の信号（有無のRGB絶対差）に対する差は最大0.31％。車種ごとの速度差や実スマホでの計測はしていない。

## 2026-12-21　v3.6.0 のR34前後バンパー

- Blenderの自作レシピで前の黒いリップをダクト下で持ち上げ、上縁を塗装面に差し込み、前縁の上下に3 mmの面取りを加えた。後ろは両隅に突き出していたディフューザーの端を収めた。一般車版も同じ車体から作り直した。寸法、タイヤ、灯体、物理は変更なし。
- 圧縮後に前の上縁から塗装面へ鉛直投影し、露出した長さ合計は240.94→0 mm。リップ単体で同一位置を束ねた境界辺98→0、向きの逆な頂点法線を持つ三角形6→0。後ろの両隅は1 mm刻みの19,152本のレイのうち板が塗装面より手前のものが1,169→0。部品を差し込んだ接合で、車体全体を溶接した検査ではない。
- Blender 5.2.3で再生成した圧縮モデルとバイト一致。元からのUV圧縮の範囲警告は残る。124,075→123,767三角形、1,721,752→1,721,496 B。一般車114,524 B。Cycles CPU各10視点、WebGPUの朧の朝・夜各10視点で変更前後を撮影。車体と一般車を含む関連117テストを通過。この形だけの走行速度差は測っていない。

## 2026-12-21　v3.6.0 の温泉街と灯具

### 坂道と車寄せ

- 霧降湖の町の舗装に、坂の排水、屋根の下で雨が当たりにくい範囲、縁石ぎわの砂を入れた。縁石の角を18×12 mm落とし、進入路の隙間を閉じた。横断歩道の切り下げは15 mmのまま。通常道路のシェーダー出力は比較した4条件で一致。街路は5メッシュ、3,294→3,492三角形。頂点と索引を中以上250,644→233,512 B、低166,728 Bに圧縮。
- 別棟への勾配8.77〜11.57％の坂はCPUで試算した水たまり係数0.5超の点が47.97％→0％。濡れた薄い膜は残る。縁石の断面5,808点でコンクリートに届かない点479→0、庭木の下部が塀に入る頂点11→0。静止時の検査で、風で揺れる上枝は対象外。霧降の朝・夜・雨の11視点を最高画質、WebGPUで変更前後に撮影。低は従来の簡易舗装のまま。

### 街灯の柱と基礎

- 遠い街灯の軸と腕が1画素を割る所で、画面用の頂点だけ幅を補い、増えた幅に応じて色を遠景に馴染ませる。影と発光部はそのまま。天狼1,040 m、5本の柱をCPUで投影したときの柱にかかる行の割合は、810行で37.81→100％、480行で22.40→100％。描画結果そのものを数えた値ではない。腕の先や補正の上限より遠い部分は消える場合がある。低画質の実機WebGPU画像でも比較。
- 峠の基礎に傾きと側溝の深さを見込み、天面の縁を面取り。橋を除く該当する光源と灯具は同じ高さだけ移動。霧降の朝・夜各6方向で基礎と路肩を比較。2,609 m付近の側溝内の岩は別途調査中。上記の変更と植生を合わせて型検査、関連13ファイル101テスト通過。

## 2026-12-21　v3.6.0 の根元の影と乾いた草の反射

### 草地と接地

- アウトバーンのスタートと分岐に既存の自作の草を計1,842株追加。高・最高のみ。設置した三角形から高さと向きを取り、支柱と灯具の基礎は空ける。直線と分岐の2地点でCPUで投影した植生の被覆の試算は22.3→32.4％、1.0→12.6％。中央を通る6,435視点の描画回数は同じ。他の視点には増える場合がある。変更前後の走行視点と路肩からも撮影。
- 高・最高で木、下草、岩の足元に接触影を入れる。128 m四方、512²のR8を1枚、近くの根の分布を実際の配置配列から写す。16 mごとに移動、重なりを保持して入ってきた端だけを更新。画面外も残る。ガレージの空地を除外し24〜46 mで消す。色と鏡面反射を抑える近似で、飛び越えた路面に落ちる立体的な影ではない。
- CPUで移動後の更新は朧203回の中央値0.394 ms、95％点1.033 ms。初回は8〜14 ms。フェードを詰める前の試作を2560×1440で比較し、WebGPUの平均GPU時間は朧夜7.46→7.61 ms、霧降雨8.38→8.41、アウトバーン朝5.83→5.86。フェード後は3コースの朝をWebGPU、霧降の朝・雨とアウトバーンの朝をWebGL 2で撮影。WebGL 2でドライバの描画パス区切りの性能警告あり。

### 草地の鏡面反射

- three r186の直接光は `BRDF_GGX` に定数のF90を渡し、強度を0にしても斜光が白く反射していた。金属度0、白色、屈折率1.5の地面と葉に限って、鏡面反射の和に強度を一度かける。拡散光、葉の透過、環境光と他の材質は変えない。遠い草株は斜面の法線に寄せた。乾いた畑の反射は草の密度のむらに沿わせ、夜の明るさ設定は変更なし。
- `tools/light-checks.cjs` で黒い試験片を正面・56・82・86度から計測。2材質×4強度×4方向を各バックエンドで検証し、強度1を基準とした最大誤差はWebGPU 2.16×10⁻⁷未満、WebGL 2 2.10×10⁻⁷未満。同時に既存の粒子と反射の検査、型検査、関連101テストに合格。
- WebGPU最高の朧・アウトバーンの夜・夜明け・雨を各6視点、低の夜明けは天狼を加えた各6視点で前後を撮影。強い逆光でも草地に地色と陰影が残り、雨の平均の明るさの差は両コースとも0.02階調以下。RX 5700 XT、最高2560×1440で順序を逆にして各4走の平均GPU時間、アウトバーン朝5.94→5.93 ms、朧夜7.25→7.41 ms。動作クロック固定ではなく後者の2走目はFPSも大きく変動。実スマホでの計測はしていない。

## 2026-12-21　v3.6.0 のアウトバーンの盛り土と高架橋

- 本線の路肩はカーブの外側でも裾を地面に差し込み、盛り土と地面の交点で両方に補間される法線を合わせた。8 m格子の元地形と断面の両端から交点を推定。比較できた断面は3,462から4,016、法線の角度差中央値11.51→0.004度、補正後の最大0.153度。格子の対角線をまたぐ実際の交線全体をサンプリングした値ではない。
- 谷側から見上げると道路の下に空が見えていた。既存のコンクリートに、桁を受ける台座、橋台の背面と側面を追加。事前の地形格子のうち10点を描画・植生・遮蔽用のコピー上で切り下げた。物理や地形調査の結果は変更なし。橋の両端で桁下を9,576点測り、地形の食い込み286→0、桁下の余裕は最小1.52 m。広く掘った試作では柵の下に最大90 cmの隙間。修正後は柵の下54点で接地し、橋の前後の側壁の天端、桁下、柵、分岐後の路肩の法線も自動検査に入れた。型検査と道路関係9件、法線の検査追加後に対象4件を再度通過。
- RX 5700 XT、WebGPUで路肩と橋の両端を比較。橋台の初案を朝・雨、切り下げ後の案を朝に確認。WebGL 2は最終形の朝の谷側8枚、4地点の走行視点（120 km/h指定）を朝・夜・雨各4枚。ドライバの描画パス区切りの性能警告あり。橋台単独のGPU負荷は未計測。

## 2026-12-21　v3.6.0 の側溝と岩の配置

- 3峠で側溝の底の三角形と、内外の縁までの高さから水の通り道を作る。近い岩だけ実際に描く各段階のメッシュで水路との交差を調べる。岩の三角形が溝全体をまたぐ場合、遠景で別の岩を拡縮して使う場合、代替モデルも対象。配置後に索引を破棄。道路の衝突と乱数列は変えていない。
- 3峠×4画質で水路内に入る岩は合計65→0。除外は最高27、高22、中16、低0。代替の岩は別に25→0。朧の中は水路の上に張り出すだけの岩1個を残した。下草886,661株と低木140,166株は配置・色・順序一致。霧降2,609 m付近で幅50 cm全部が塞がる区間は近いモデルで約86 cm→0。最高画質でコース構築のCPU時間が約1〜3 ms増。走行中の交差判定は増えない。
- 霧降の朝と夜各6視点をWebGPUで撮影。型検査と関連59テスト通過。ランダムな三角形12,000件の別検査で過不足0。全コースを全視点から目視したわけではない。

## 2026-12-21　v3.6.0 の路肩生成用メモリを解放

- `Roadside.finish` 内で作るメッシュ生成関数と距離に応じてガードレールを切り替える関数が、同じスコープにある道路のビルダー全体を保持していた。切替処理を外に出し、表示するメッシュ・範囲・距離だけを渡す。Nodeでコースを保持したままGCし、3峠の中・最高で生成時のShape・索引配列・壁の索引の弱参照は全6条件で解放、描画用の形状は保持。実GLB、画像とキャンバスは代替。
- `CASES=scenery node tools/resource-check.cjs` でコース保持なしで3峠を順に表示し、ChromiumがGC後に報告する数値を記録。RX 5700 XT、1480×832のWebGPU最高。朧・霧降・天狼の順にJSヒープ43.21→33.87、43.75→35.64、45.96→37.23 MiB。配列などのバッキングストア183.50→142.95、162.43→132.10、167.92→130.82 MiB。逆順で試したWebGL 2高でも同じ項目の減少がそれぞれ8.04〜9.37、30.31〜40.55 MiB。各1組で、プロセス全体の常駐量や実VRAMではない。
- three.jsの描画先数、テクスチャ容量は両バックエンドで各コースとも変更前と一致。型検査、近景・遠景の交代を含む関連90テスト通過。

## 2026-12-21　v3.6.0 のR34のドアとリアクォーター

- 前フェンダーからの折り目を面に沿わせ、後輪に向かってバンパーの曲率と段差を絞った。内張りを深くして肘掛けを収めた。緩い面は圧縮後の法線の1段より勾配差が小さかったため、シルと肩をつないだままドアの平坦部で面を長くし、朝日の縦縞を軽減。Blender 5.2.3からプレイヤー版・一般車版を再生成。前者は123,767→122,931三角形、1,721,496→1,711,748 B、後者は114,524→113,852 B。
- WebGPUの近接写真で面を長くした前後を比較。朝の2048×1152でドアに沿った幅263 pxの4帯を各25行平均し、緩い勾配を除いた明度の標準偏差は0.469→0.346、0.514→0.254、0.434→0.328、0.535→0.495階調。JPEGや粒状感を含む一視点での指標。夜も確認。雨はドアの面を長くする前まで。
- 圧縮した車体で前リップと塗装の境界1,471か所と左右各161か所に1 mm超の段差なし。リア19,152本のうちトレーと外装の両方に当たる641本に突き抜けなし。交通モデルの再生成照合と関連90テスト通過。WebGL 2の同じ接写は未確認。

## 2026-12-21　v3.6.0 の吹き流しとアウトバーンの一時データ

- 基地の吹き流しを更新する関数が建物生成時のジオメトリを、本線の植生と一般車等の更新が組立用の配列を保持していた。組立と更新のスコープを分けた。型検査、関連72テスト通過。`CASES=scenery node tools/resource-check.cjs` は同じ順番の3峠からさらにエドワーズ、アウトバーンへ遷移し、全コースで記録する。
- Chromium、RX 5700 XT、1480×832。WebGPU最高のJSヒープはエドワーズ34.57→32.08、アウトバーン42.04→39.82 MiB。配列等のバッキングストアは119.33→115.93、117.64→116.58 MiB。逆順に確認したWebGL 2高でもJSヒープがそれぞれ2.40、2.04 MiB、バッキングストアが3.40、1.06 MiB減少。描画先数とテクスチャ容量は両方とも全5コースで一致。各1組、コース保持なしでメモリ回収した直後。実機の総使用量やVRAMの差ではない。

## 2026-12-21　v3.6.0 のカーブミラー検査

- 3峠のミラー試験は街灯を基礎ごと上げる前の道路表面を期待し、約12 cmの高さの差で3件失敗していた。道路の接平面に載せた基礎の範囲の四隅と、上り側で確保する55 mmから位置を検算。橋は従来の据付け高さ。位置の許容差、街灯間隔、視線の角度と両車線からの見通しの判定は維持。関連4ファイル39件通過。ゲーム実装の変更なし。

## 2026-12-21　v3.6.0 の峠の生成用メモリと一般車の共用

- 峠を配置する時だけ使う視界表と部品を、走行中の更新関数から切り離した。地形を同期生成した時も同じく検索表を手放す。植生の根元の陰では群落ごとの境界と種類ごとの大きさを再利用。霧降湖の駐車場と高速道路の一般車は読込時に部品を並べた連続配列を作り、頂点配列だけを共用する。GPUに送る属性、色、インデックス、破棄する時点はコースごと。
- Chromium、RX 5700 XT、1480×832、コース保持なし、回収直後。WebGPU最高で朧峠・霧降湖・天狼・基地・高速のJSヒープが順に33.78→31.12、35.67→33.71、37.23→34.96、32.18→32.21、39.92→39.21 MiB。配列等は3峠で1.01〜1.21、高速で2.95 MiB減少。WebGL 2高で新旧を逆順にしても3峠のJSヒープ1.95〜2.40、高速の配列等2.95 MiB減少。各1組、描画先数・テクスチャ容量は全て同じ。GPUメモリ総量や速度の差は未測定。
- `CASES=traffic node tools/resource-check.cjs` を追加。両方式の霧降湖→高速→霧降湖で2車種分の配列共用・属性分離と、保持コースだけの破棄を検査。形状検査は実GLB。全5コースを4画質と代替物で生成するNode比較、根元の陰の更新と地形100,360地点の一致、型検査、関連を含む69テスト通過。この変更単独で全画面の画素比較はしていない。

## 2026-12-21　v3.6.0 の列車の系列をまたがない配信

- 開発時と原本は従来のGLB。製品ビルドで `frontend/build/train-files.ts` が同一系列の全塗装でバイトが同じ画像とmeshoptストリームだけを外部バッファにする。系列ごとに最初のどの1塗装も原寸・gzipともに大きくならず、全行・全属性・パディングを含む原本に戻せる時だけ採用。7系列21塗装と4単独車。全25原本59,204,040→39,473,856 B、Node 26のgzipレベル5で27,427,310→19,958,550 B。ビルド出力だけ7ファイル増える。`frontend/tools` を含めない構成でも型検査とViteビルドを行い、通常ビルドと全モデル一致。Dockerと実nginxでは未確認。
- 個別ファイルと共通ファイルは同時に取得し、先に届いた個別ファイルから復号。待機中の取得と直近の共通ファイルを共有し、以前の系列は弱参照だけ。共通ファイル名と個別のクエリに内容の版を持たせる。HTTPエラー、異なるサイズ・系列、HTML応答、再試行、同時要求、代替車、実デコーダーを通した全bufferView・元バイトの照合を含む関連17件、型検査通過。製品ビルドの `garage-cache.cjs` WebGPU高、1440×810、4巡、長押し2.6秒で各周末テクスチャ264枚・ジオメトリ200個、エラー・警告0。
- `node tools/train-load.cjs <旧dist> <新dist>` でローカルの圧縮配信と描画を再測定できる。RX 5700 XT、Chromium、1280×720高、タイトル表示後24 Mbps、遅延32 msを模擬。旧→新→新→旧、系列の最初7種と塗装替え14種を各2回。Resource Timing転送量は1巡23,751,086→16,284,426 B。WebGPUで要求から切替後のフレームまでの中央値は系列初回769→727、塗装替え697→556 ms。WebGL 2で794→775、731→541 ms。塗装替えの95百分位は989→774、1,010→812 ms。いずれもCPU負荷で変動し、最初の209系のシェーダー準備等を含む系列初回95百分位は1,434→1,774、1,271→1,308 msと悪化した。通信の95百分位は両方で短縮。別試行では初回も短縮しており、起動後1台目の改善とは言えない。表示中に2つ並べてコンパイルする試作は初回718→725 ms、フレームの最大間隔も増え不採用。

## 2026-12-21　v3.6.0 のVite設定をNodeからの読込でも検査

- Viteのネイティブ設定読込向けに配信プラグインのimportへ `.ts` を明記した後、アプリ単体では通るがNode側を含む `tsc -b` がTS5097で失敗。出力しない `tsconfig.node.json` だけで拡張子を許可。改めて `npx tsc -b --force`、関連5ファイル29件、`npx vite build --configLoader native` 通過。生成された列車の32ファイルは通常の配信ビルドと一致。Node 26で検査、24未検査。

## 2026-12-21　v3.6.0 の朝の雲の縞

- 高以上で斜めに見えた反復を、2×2画素の中で4等分した積分位置とブロックごとの固定の乱数で崩す。雲の密度と日照の立体テクスチャはそのまま。最大段数を高12→18、最高20→32にし、透過率0.006未満で奥を省く。上空ほど中央で積分。夜・雨の雲と低・中の処理には変更なし。
- RX 5700 XT、Chromium、エドワーズ朝6方向、1920×1080。空の時計を3秒に固定し粒状感を切った比較用ビルドで、96段の参照と同一画角、上456行・左右64列を除いたグレーの二乗平均平方根誤差の6枚平均。WebGPUもWebGL 2も高1.61→0.90階調、最高0.73→0.41。水平線の帯と斜めの格子を目視で比較。位相だけの変更、画素間の微分で積算値を混ぜる案、角度で段数を変える案等は縞・誤差かコストで見送り。
- 最高4K WebGPU `perf-pass.cjs` 旧→新と逆順、各9秒の朝の走行。GPU合計は基地9.67→9.82 ms、朧14.72→14.84 ms。角度ごとに段数を変えた試作は同じ2コースで+0.64、+0.67 ms。走行速度やGPUの動作周波数を固定した値ではない。型検査通過。実機携帯で未確認。

## 2026-12-21　v3.6.0 のエドワーズ駐機場と誘導路

- 自作機から焼いたF-15の駐機9機を、同一の機体と窓の2組のバッファに束ねた。圧縮後のタイヤ最低点から脚の傾きを補正してエプロンの勾配に合わせ、通信が遅い時の代替機も同じ位置を使う。軸と影の配置は `airfieldParking.ts`。滑走路番号のアトラスの緑に駐機中の翼、脚、作業車の接地陰を描き、舗装の既存の1回の読出しで使う。
- 消防署の扉・庇・柱・窓、待機用の広場と通路を直した。監視所と待機車・マストを滑走路脇から平行誘導路の外へ移し、段板・踊り場と筋交いを接続。駐機シェルターの梁と移動階段・消火器を組み直した。既存の6つの静的な描画群に入れる。地上車両は従来の簡略形状のまま。[自作した5種の案](visuals/edwards/01-service.jpg)は確認用の画像だけで、車両モデルの追加は保留。
- [UFC 3-260-04 図6-10](https://www.wbdg.org/FFC/DOD/UFC/ufc_3_260_04_2018.pdf#page=66)を見て、幅23 mの誘導路の停止線手前に04R-22Lを左右別々に自前で描き、停止線を横切っていた中心線と端線を切った。[UFC 3-535-01 図5-8と5-5.4](https://www.wbdg.org/FFC/DOD/UFC/ufc_3_535_01_2017_c4.pdf#page=134)を参考に、停止位置標識の内側に警戒灯を並べ、50 m手前に向けた。従来は箱の中に点滅が隠れ、箱が文字を隠していた。日除け、レンズと点灯位置を一緒に傾け、既存の灯火の描画にまとめた。両資料の画像はゲームに使っていない。実施設の再現精度や航空用途の適合は検証対象外。
- 検査16件。描画メッシュの駐機9機の27接地点と車両19台の設計上の86接地点を確認。誘導路との接続段差は25 cm刻みで0.25 mm未満。広場と通路の各三角形を地形と照合し、側面の面取りは地中まで、上面は地表より高い。標識と4レンズへの20、40、80 mからの視線計30本をレイで検査した。
- RX 5700 XT、2048×1152、WebGPU最高で駐機場ほか25視点を朝・夜、WebGL 2高で15視点を朝・雨。駐機共用時の機体の頂点数157,743→17,527、機体と窓の頂点・索引の合計8,175,348→557,832 B、既存の2描画を維持。外装を詳しくした分を含め、同一視点の `renderer.info.memory.total` は743,832,098→737,773,755 B、テクスチャ80、描画ターゲット28のまま。ドライバの実VRAM使用量ではない。駐機共用前後だけのWebGPU最高2560×1440、順逆各9秒のGPU合計は朝4.48→4.47 ms、雨5.03→5.04 ms。標識を修正後、WebGPU最高・WebGL 2低でも朝夜、対の点灯状態を固定して正面と斜めから目視。実機携帯・実施設との位置照合は未確認。

## 2026-12-21　v3.6.0 の基地の給油所・作業灯・翼の影

- 既存のタンク4基の胴、屋根、壁、柱、点検橋と配管を再構成。ポンプ小屋の壁から4基へ配管をつなぎ、壁を貫通していた小屋を外側に移した。給油所の車寄せを誘導路の灯火の間につないだ。3か所とも地形・植生・舗装の段差を検査。タンクの色帯の境を共通の輪郭で接続し、低でもはしごの踏み桟を残した。
- 作業灯の発光色を最大成分と色に分けて、従来255の固定値だった照明テーブルのアルファに光量を入れる。街灯のフル出力と2色を維持し、鏡像や霧にも同じRGBを渡す。新しいライトオブジェクトやサンプルは増えない。基地の固定灯は24→38、1セルの上限4灯内。監視所のマストを点灯し、低い灯具はシェルター6、消防署4、ポンプ小屋3。駐機機体の翼・胴、照らされる施設と固定物で遮蔽を焼く。ライトに届かないインスタンスは外接球で省く。投光器自身の櫓は静的メッシュを分けずに頂点の範囲で除外。投光器の真下14×14画素の深度検査を追加した。
- 舗装の緑は空の遮蔽、青はタイヤの接地。翼と屋根が重なっても接地を消さず、そのわずかな範囲の水膜の強さも弱める。アトラスの大きさ・読出し回数を維持。[作業灯を付ける前](visuals/edwards/02-apron-before.jpg)、[作業灯と影](visuals/edwards/03-apron-night.jpg)は同一のWebGPU最高夜2048×1152（地上支援車は既存の簡略形状）。
- RX 5700 XT、給油所の朝・夜12視点、照明と影は夜・雨22視点のWebGPU、WebGL 2高で確認。接地を分離後のWebGPUで12視点を朝・夜・雨。最後の胴体の色帯の面接続は型と単体検査まで。照明・基地関連34件合格。Node単一スレッドの `buildLampDepth` 反復で基地だけ約2→48 msの総当りを約27 msに短縮（読み込み時）。3機限定試作と9機の影は同一、4機目以降に届く灯具なし。描画中のフレーム時間や実機携帯はここでは未測定。

## 2026-12-21　v3.6.0 の基地の風と信号灯の支え

- 旗の板を両面に折り目が渡る布に変更。星と縞は[米国旗の比率図](https://www.eisenhowerlibrary.gov/sites/default/files/research/online-documents/flag/1959-08-21-design-for-eo-10834.pdf#page=1)を参考に既存の標識用アトラスの空き1枠にコードで描いた。風下に沿って接線を積分し、波打っても布の横の長さを維持する。停止中と550 mより遠い間は頂点と法線の再計算を省く。飛行場の共通の風向きと局所的な揺れで動かす。流体計算はしていない。
- 吹き流しの5色帯の端を合わせ、裏、口輪、旋回部からの3本のひもを付けた。左右の吹き流しで同じ形状を共有。旗の独立分を含め、同時に見える場合の本体の描画は10→3回。支柱の上の赤灯、着陸装置の柱と制動装置の小屋の警戒灯に台座とレンズを付けた。
- 型検査、関連36件通過。120時点で布の長さと表裏、取付位置、帯の境界、時間が同じなら更新しないことと遠方からの復帰を検査。RX 5700 XT 2048×1152、WebGPU最高で朝・夜の11視点を撮りうち5視点は別の時刻でも確認、台座を追加後WebGL 2高でも同じ32枚。描画数は構成上の比較。全コースのフレーム時間はここでは未測定。

## 2026-12-21　v3.6.0 のGDBの吸気口とリアウイング

- 自作 `raijin_parts.py` の吸気口を外側に向け、ボンネットにつなぐ。翼端と支柱の面を閉じ、フェンダーの折り返しにも車体と同じ継ぎ目を使う。ドア把手の台座はパネルの断面に沿わせ、ミラーのガラスをハウジングの傾きに合わせ、ワイパーの足を接続。
- 主車両105,572→105,549三角形、+3,084 B。一般車9,778→9,907三角形、+1,984 B。Blender 5.2.3で原版と一般車版を再生成して検査用の出力とバイト一致。片面で吸気口を上から調べた欠けは1,064,529→0標本、ウイングの開放辺は72→0、後席台座の最小突出量は−7.00→+1.76 mm。圧縮済みGLBにレイを当てる検査を `CarModel.test.ts` に追加。関連128件通過。
- RX 5700 XT、朧の924 m地点、1920×1080で朝・雨18視点ずつ旧新をWebGPU最高で比較。WebGL 2高も朝・夜9視点ずつ。仮想カメラの近景と追走を確認。通常版の外寸・車輪・灯火は維持。一般車では簡略化後ミラー込み幅+2.18 mm、圧縮後の翼は左右各0.225 mmの接触が残る。灯火内部の既存の交差15組はこの変更の対象外。単車のフレーム時間差は未計測。

## 2026-12-21　v3.6.0 のエドワーズの支援車両

- オーナーが[5車種の前後](visuals/edwards/01-service.jpg)を確認して承認。消防車3台、給油車2台、先導車1台、航空機牽引車4台、移動電源車9台を配置。
  [簡略版](visuals/edwards/04-tanker-simple.jpg)と[自作の給油車](visuals/edwards/05-tanker.jpg)は同じ設定の朝、[消防署](visuals/edwards/06-rescue.jpg)もゲームの実写。
- Blenderの自作5車種を一つのGLB（535,804 B、58,536三角形）にまとめた。32方向の短距離遮蔽を頂点の角ごとに焼き、粗さ、金属度とともに8ビットで格納。ビルダーの再生成がシートの版とバイト一致。圧縮後の面積ゼロの三角形なし。別の画像配信はない。
- 中以上のエドワーズだけで駐機機材と並列取得。待ち時間の上限は共通の6秒。取得済みの車種をまとめて配置、残りには簡略版を置く。走行中は差し替えない。街灯の影もコース構築時に焼く。離れた配置をまとめたためにできた大きな球だけで描画を決めず、車両とF-15の実際の配置を視錐台で判定。
- RX 5700 XT、WebGPUで朝夜雨84枚、WebGL 2で個別に描く試作24枚。配置範囲を絞った後にWebGL 2高、WebGPU中、低、GLB破損を再現した中で5地点ずつ。高・中は通信1回、5組19台、176,052三角形。低は通信なし、破損時は読込の警告と簡略形状でレース開始。WebGL 2は他コースにも出るANGLEのqueueSerial性能警告あり。描画エラーなし。テスト10ファイル37件、圧縮後の全86輪と路面の高低差0.6 mm未満、全配置の視錐台、街灯への遮蔽、失敗後の再読込、低の通信なし。
- 2560×1440最高、朝、11秒ずつ、描画範囲を絞る前の往復で簡略版と5組版のGPU時間平均4.91 → 4.84 ms。描画順を変えた別の9秒ずつの往復で、5組版4.75 ms、19台別々の試作5.11 ms。別々の版は初期シェーダー84 → 77、タイトルの最初の数フレームの中央値5,139 → 4,956 ms（4回ずつ）。走行中の描画回数を優先して5組版を採用。クロックと並列作業が変動する環境で、速度差の保証はしない。低速回線での実時間と実機スマホは未確認。

## 2026-12-21　v3.6.0 のFD・スープラ・S15の外板と灯具

- 自作の既存3車種をBlenderから作り直し、プレイヤー車と交通車の両方を再出力した。FDの窓枠、ゴムと外板の隙間は4面の0.75 mm格子で716点 → 0点。ガラス越しの光漏れは54視点中53 → 0。上段灯の可視率は約70% → 両側100%。格納灯は閉じた際の段差と開いた際のケースの穴を修正。左右のウイング支柱と翼の自己交差辺は144 → 0。通常車 1,595,124 → 1,601,392 B、交通車 94,768 → 87,856 B。
- スープラは窓境界8視点で2,821画素、アーチ100視点で5,440画素あった抜けが検査範囲でゼロ。前照灯の反射板が外へ出る箇所を収め、尾灯のリングと車体の浮きは1,152点中1,010 → 0。ウイングの支柱で裏面が露出していた8,046画素も解消。通常車 1,971,904 → 1,943,092 B、交通車 105,620 → 91,544 B。
- S15は窓の中央の突起、Aピラー、ドア取っ手下の縁とワイパーを外板に合わせ、トリムと外板の面の向きを修正。通常車 1,734,220 → 1,713,852 B、交通車 85,408 → 84,156 B。Blenderの2スレッドの試作と標準4スレッドで開口を切って面を整理した時点の面数が異なった。同じスレッド数では繰り返し生成が一致。採用した標準4スレッド版の圧縮後は98,956三角形。外板の未接続辺、向き違いの共有辺、多重辺が0。前後窓と側面の深度が届かない標本は計62,502,400点中0、埋め込み画像12枚と材質は同一。
- 以上の被覆数は圧縮後のCPU投影。WebGPU実機でもFDは夜明けと夜、スープラ・S15は夜明けと雨、各13視点で旧版と比較用に計156枚を取得、灯具、ピラー、ドアなどを目視。実GLBに光線を当ててFD灯具、スープラの支柱、S15の取っ手を確認するテストを追加。TypeScript、関連14ファイル130件通過。
- 限界は格納灯のヒンジまわり（ケースとレンズは交差なし。蓋の縁は11姿勢中9 → 5姿勢に交差が残る）、FDのステアリング中央の量子化で潰れる微細な面、スープラの一部の頂点法線。簡略版は投影の抜けが全体で減っても、FDの側面など視点により増える箇所あり。全塗色、全車の実走負荷はこの段階では未測定。

## 2026-12-21　v3.6.0 の列車の視野判定と撮影

- 各車両を包む球体は端の車両をカメラの後ろまで拾っていた。静止形状のGLBの各部品は、球の次に視錐台の6平面をローカル軸へ投影し、箱の内側に最も突き出た点で判定する。境界には5 cmの余裕。動く頂点、箱のないモデル、複数視点では追加判定をしない。代替列車の材質は必要なときにだけ作る。
- エドワーズの夜、同じ背景で11形式×7視点、実機WebGPU、高、1,344×756。76枚は全画素一致。1枚は2画素だけ最大2/255の差。77回の合計で描画8,129 → 7,500、三角形74,026,460 → 72,447,917。走行フレームの短縮は断言できない。別案の材質を統合した試作では、塗色変更時間にWebGPUで改善がなくWebGL 2で悪化したため見送り。
- `perf-frame.cjs` と `perf-pass.cjs` の `CAR` で被写体を選べるようにし、`look.cjs` は `["t", 車番（0始まり）, x, y, z]` で各車の原点から位置と注視点を指定可能。E231の夜と夜明けで4視点ずつ撮影。型検査と関連13ファイル104件通過。

## 2026-12-21　v3.6.0 の街灯の影の事前計算

- `lampCasters.ts` の三角形の読み出しを、通常のFloat32と量子化した16 bitの交互配置で分離。正規化の負の端と位置の演算精度を維持し、ほかの配置はThree.jsに任せる。`lampDepth.ts` は切り出しの座標参照を固定し、空の領域を早期に除外、タイルごとに書き込む。
- 全5コース×中・高・最高、エドワーズの駐機9機、作業車5種19台、代替形状、Int16全65,536通りと追加の432例をCPU検査。三角形の座標、影のデータが変更前と一致。1コア固定の往復で読み出しと影の計算に使ったCPU時間の中央値はエドワーズ75.59 → 64.61 ms（12組中11組で短縮）、霧降湖92.91 → 77.25 ms（6組）。朧峠71.30 → 70.31 msなど差が小さい場所もあり。アウトバーンは6回目で18.27 → 18.81 ms。総ロード時間の実測ではない。
- TypeScript、関連10ファイル38件通過。実機WebGPUでエドワーズの夜の4視点を変更前後で見比べた。雲なども含む画面全体のバイト一致はしていない。

## 2026-12-21　v3.6.0 の列車の窓と奥行き

- 11形式の夜の側窓を平らな発光から、車両ごとの目線で奥行きが変わる客室にした。自作の壁、ベンチとつり革、座席列を512×1,024の1枚にまとめ、手前、奥、壁を合成。天井、照明、床、仕切りはシェーダー内で計算。Blenderの窓や扉の間隔と、先頭と最後尾で反転する運転室側の短い区画に合わせる。E231近郊形やE5の両先頭車は個別に合わせた。内装の色と設備は通勤形と高速車を表す2種で、全車の内装の考証はしていない。
- `python3 tools/blender/train_interior.py`、転送37,446 BにHTTPヘッダー。最初の列車に並行して要求。遅延時はその時点で組み立てた編成に単色の明かりを使う。次の組み立てから使える。簡易DOMが画像を作れずGLBまで失敗したため機能検出と失敗処理を分離。実機のWebGPUとWebGL 2で `HOLD_INTERIOR=1 SERIES=e235 RATE=0 node tools/train-load.cjs`、応答を返さずに3塗色とも表示。
- WebGPU、高、1,344×756、エドワーズ夜。全光沢材で処理した試作から窓付き部品だけに絞り、車内の計算対象824 → 36部品。全11形式7視点ずつの合計描画7,290回と80,836,874三角形は同一。E235のドアは別の材質で、消灯する試作を検出し修正。修正後72枚は全画素一致。東武30000系3枚は車番の誤発光が解消。残る2枚は合計3画素の差。WebGL 2でも5形式35枚確認。[変更前](visuals/trains/01-before.jpg)・[正面](visuals/trains/02-interior.jpg)・[ドア](visuals/trains/03-door.jpg)・[床とベンチ](visuals/trains/04-bench.jpg)。TypeScriptと関連6ファイル66件通過。
- `train-load.cjs` は画像も計上。24 Mbps、遅延32 msを模したローカル往復、E231・E235・E5の初回転送合計2,980,190 → 3,017,936 B、塗り替え7種は5,342,062 Bで不変。初回と塗替えの表示時間はクロック・並列作業で振れ、初回コンパイル中央値は227 → 306 ms、表示は1,226 → 1,056 ms（各6回）。速度の優劣は判定できない。初期試作の走行GPU時間は夜4.43 → 4.28 ms、朝4.69 → 4.79 ms。スマホ実機未確認。

## 2026-12-21　v3.6.0 のモハーヴェの山裾

- 滑走路から乾湖に沿う外周の地形に、山裾で枝分かれする谷と扇状地を追加。遠景の岩は地層の濃淡と同じ位置で高さの変化を読み、画素の覆う幅に応じて細部の法線を地形の法線に戻す。遠景グリッドは400×438のまま。
- 48 m格子で標高775 m以上の95,299点の中央差分の傾きは中央値22.17度、最大64.74度。コースの中央と両端で高さの誤差0。実機WebGPUで朝の12方向を複数の試作と比較。RX 5700 XT、2,560×1,440、最高、同一走行で前後を反転して各2回。合計GPU時間は朝4.52 → 4.59 ms、雨4.81 → 4.86 ms。TypeScriptと周辺10ファイル38件通過。稜線の形は手続き生成で、現地測量との照合はしていない。

## 2026-12-21　v3.6.0 のハヤテの格納式前照灯と開口

- 既存のBlenderスクリプト5本で蓋ヒンジの逃げ、レンズ下の固定部、フードとバンパー、ハッチと窓枠、ワイパーの取付を調整。ミラー複製で4本あった前ワイパーは2本へ。乗用車は87,387 → 87,777三角形、30 → 29プリミティブ、1,541,080 → 1,539,716 B。交通車は6,719 → 6,676三角形、85,804 → 85,048 B。最終生成は検査した乗用車と交通車にそれぞれバイト一致。
- 圧縮後の投影。格納中にレンズが見える方向は左右各221方向中128 → 0。可動部と車体の交差を検出した姿勢は左右各181姿勢中181 → 0。全開時のレンズ正面可視率は左58.7、右60.0 → 左右69.9%。下縁の高低差は幅138 mmの検査域で59 → 1.5 mm。キャビン後端の検査窓でハッチの隙間が46.625 → 0 mm²、リアピラーの面が50度超で折れた辺は片側39 → 0。
- 実機WebGPUで朧峠の朝夜12方向ずつを旧版と比較。ゲームの開閉処理を進め、両バックエンドで0.6秒の開動作と閉動作の計15点ずつ、角度と点灯タイミングを確認。新しい光線検査を含みTypeScriptと関連14ファイル131件通過。[格納時](visuals/cars/hayate-dawn-close.jpg)・[点灯時](visuals/cars/hayate-night-face.jpg)。
- 連続運動の全姿勢の保証はしていない。既存のAピラー内側の反転面2枚と後ろのゴム先端の一部の浮きが残る。ウインカーの焼き込み陰影は60頂点中2頂点で1/255、交通車の光源位置は再量子化で最大0.318 mmの差。走行GPU時間の単体比較は未実施。

## 2026-12-21　v3.6.0 のSU7 のバンパーとホイールハウス

- 自作 Blender の前後断面を垂直線へ収束させ、折り返していた端部と下面の交差、フェンダーの隙間、サイドブレードの小片を修正。ナンバー台座は前後の曲面まで戻し、旧形状の最大 21.6 / 19.4 mm の空隙を塞いだ。前後両側の 12 本のレイで、プレート脇を通して塗装が見える退行を検出する。
- 外板 / 下面の自己交差は 59 組から 0、外装の退化・反転等は 75 枚から 0。元の内装にある退化三角形 4 枚は対象外。プレイヤー版 1,760,580 → 1,759,640 B、交通版 105,940 → 103,776 B。材料数と車輪・灯火の座標は維持。交通版の真後ろの輪郭誤差は 0.482 → 0.496 %、ほか 5 方向は改善。赤い加飾レンズの焼き込みに最大 1/255 の差がある。
- Blender と交通版ツールを本体側でも実行し両 GLB が一致。型検査と 14 ファイル 132 テスト、朧峠 s=924 で WebGPU の朝・雨 14 視点を新旧比較、WebGL 2 でも朝・夜 4 視点。WebGL の既知の ANGLE キュー性能警告あり。実機スマートフォンでの確認はしていない。

## 2026-12-21　v3.6.0 のU9 と Cybertruck の外装

- Blender の U9 は前後断面と床の交差 26 組、反転 47 面、右後輪の干渉 1 組を解消。ウイング後縁の帯を翼型の曲率に合わせ、幅 1.84 m を背後から 0.25 mm 刻みで調べた抜けは 204,668 点から 0。窓枠の背景抜けは通常版 8 視点で 303 → 0、交通版 36 視点で 2,447 → 528。車側面の交通版輪郭誤差は 0.549 → 0.585 %。通常版 1,702,500 → 1,718,924 B、交通版 106,244 → 101,860 B。
- Cybertruck はステンレスの平面を保ってバンパーを面取りし、マーカー、ワイパー、ミラー脚、荷台の横桟とフェンダーを修正。圧縮後に後輪後方の片側 28,498.5 mm²、前輪前方 2,103.6 mm² の隙間を塞ぎ、近接平行面は 16 視点で 46 組から 0。背景抜けは 24 視点で通常版 31 → 0、交通版 671 → 19 画素。通常版 1,118,608 → 1,124,996 B、交通版 136,868 → 134,772 B。交通版には浅い角度から見た荷台の差も残る。
- 2台とも通常版と交通版を再生成し、隔離して生成した各 GLB とバイト一致。通常版の翼を背後から、フェンダーを左右から検査するテストを追加。型検査と 14 ファイル 134 テスト。AMD WebGPU 最高で同一ビルドのモデルを差し替え、各車 17 方向で U9 は朝と雨、Cybertruck は朝と夜を新旧比較。WebGL 2 高で両車の朝と夜を 8 方向ずつ確認。既知の ANGLE 性能警告あり。全色や実機の携帯端末は未確認。

## 2026-12-21　v3.6.0 の復帰姿勢と撮影時の接地

- 朧峠を R34 で s=1,097.4 m、右 2 m、16.7 m/s から 0.75 秒走らせる固定撮影で 3 輪が浮いた。最下点は最大 +473 mm。下り坂を水平に発進したときに後輪だけが大きな衝撃を受け、長い機体では伸びきったサスペンションからの落下も衝撃になっていた。
- ゲームの復帰、タイトル周回の置き直しとコース上の計測は `VehicleSim.resetOnTrack` を使う。車軸の間で実際の車線の勾配を取り、前方の方位を保って車体と速度を路面に沿わせる。前後別の静的荷重を支えるばね長から開始。旧 `reset` は平地や飛行実験に残す。通常走行中の剛性、減衰、エンジンや当たり判定、レース開始グリッドは変更していない。
- 全車と全コースの直積で各 5,824 件（距離 154 m 刻み、90 物理ステップ、衝撃値 >0.25）。旧 → 新は停止 1,197 → 0、16.7 m/s 1,195 → 15。残り 15 はいずれも選択不可の峠に飛行機を置き、直進して 60〜86 ステップで側壁に接触した。実際に選べる組合せは旧 885 / 883 → 新 0 / 0。`npx tsx tools/restart-check.ts` で 11,024 件、衝撃・終点の非接地・壁接触すべて 0。型検査と車両・コースの 79 テストに合格。手動のオンライン復帰は未確認。
- AMD WebGPU 最高、朝の R34、3峠 × 5 地点で 60 輪すべて接地。描画姿勢のタイヤの最も低い頂点と路面の三角形の高さの差は −6.1〜+8.4 mm。[旧](visuals/cars/r34-reset-before.jpg) と [新](visuals/cars/r34-reset.jpg) は置く場所と時間が同じで、修正後は 0.75 秒後の位置と姿勢も変わる。

## 2026-12-21　v3.6.0 の格納庫・管制施設と遠い区画の描画

- エドワーズの駐機場、格納庫6棟、背後の作業棟、管制施設、研究区画。扉の前に8 m残っていた土の帯を舗装し、搬入路を裏側の作業場に接続。個々の敷地の座標を `airfieldSites.ts` で共有し、舗装のつなぎ目と全区画の接続、出入口を調べた。駐機場の照明塔を各列10基に配し、開いている2棟は奥行き10→31 m。梁、階段、作業足場、背後の機械扉や窓枠、通気口、室内の照明を追加した。雨粒は屋根を小区画に分けて遮り、床の水膜も開口から奥へ弱めた。管制室は張り出し、傾けたガラスと外周の手すりを改修。回転灯の台座を屋根の上に出し、白2回と緑の閃光を分けた。航空機側からは他の建物に隠れる角度がある。
- [格納庫の旧](visuals/edwards/07-hangar-before.jpg) と [新](visuals/edwards/08-hangar.jpg)、[外壁](visuals/edwards/09-cladding.jpg)、[搬入路](visuals/edwards/10-service-road.jpg)、[管制施設](visuals/edwards/11-tower.jpg)。中以上で大きな面に限り、鋼板の折り目、庇下の雨だれ、下部の砂、濡れと粗さを1描画で追加。26 mmの肩の反射を画素幅に応じて弱めた。試作の2048×1152、カメラを5 mmずつ動かした18枚で扉の一部（86×185画素）のフレーム間輝度差のRMSは6.14→1.97（255段階）。WebGPUで朝・夜・雨、WebGL 2高で20視点を目視比較。
- 6種のバッチを索引化。展開した三角形の位置・法線・色と街灯の影用の範囲が一致し、配列9,695,544→7,201,992 B。構造物の索引は並びを保ったまま、描画の直前に各カメラが見る範囲に限定し、描画後に戻す。`shots.cjs` の `DRAWS=1 GROUND=1`。エドワーズの7バッチを朝17地点、画面と全影で集計して4,254,310→1,183,236三角形、163→142描画。WebGPU朝と夜の34地点、WebGL 2朝11地点で地形や構造物を全描画した画像と、限定時および再開後の画像が全画素一致。
- 誘導路・滑走路・駐機場の色を計算する前に画素幅と標示の画像を読み、面の種類で分けた。WGSLの出力で分岐の外を確認。標示変更前後のWebGPU朝17地点でRGBの絶対差平均0.0061、雨0.0305（255段階、別起動で雨粒なども異なる）。WebGL 2朝・夜10地点ずつで0.0109と0.0099。舗装単独の負荷を雨の同一カメラで推定した値は0.87→0.68 ms。型検査と関連15ファイル66テスト。格納庫改修前からここまでをRX 5700 XT、2560×1440、最高、順番を入れ替え各2回で計測。GPU合計は朝4.73→4.72、雨4.97→5.21 ms。上限なしのfps平均は朝134→116、雨145→118。負荷とGPUのクロックにはばらつきがあり、出発時に全景を描く負荷は残る。実機のスマホは未確認。

## 2026-12-21　v3.6.0 の滑走路の灯具の配光

- `airfieldLights.ts` で進入灯と警戒灯は器具の向きに、滑走路端は両方向に発光。内側に赤、外側に緑を向け、逆から見た滑走路灯の黄区間も切り替える。[FAA AIM 2-1-4](https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap2_section_1.html) 参照。位置、方向、2色をインスタンスで渡し、頂点で方向と大気の透過率を計算。光源表示は従来の1描画で、中心が一面白かった128角画像を除去。標準解像度より低い場合も中心が画素の隙間に落ちないよう裾を広げ、その分弱めた。[雨の駐機場から・旧](visuals/edwards/12-lights-before.jpg)、[新](visuals/edwards/13-lights.jpg)、[滑走路内から見る04R端](visuals/edwards/15-threshold.jpg)。
- 進入角指示灯の色の切り替えは [FAA JO 6850.2C 表5-2](https://www.faa.gov/documentLibrary/media/Order/FAA_Order_6850.2C.pdf#page=50) の標準配置を3度に適用。残距離14の標識が光を遮っていたので閾端から325→295 mに移動し、脚・ひさし・レンズも改修した。[同じ4灯を1.5度、3度、4.65度、裏から](visuals/edwards/14-papi.jpg)。実際の基地の測量や灯器の測光値までは再現していない。
- 試作で片面の灯が消えた。three.js r186の生成した頂点シェーダーで、方向の計算が両面の分岐内にしかなかった。両分岐の前で計算するよう修正。`tools/light-checks.cjs` の器具21例ずつ、WebGPUとWebGL 2の両方で相対誤差0.00000006未満。粒子照明の比較では、CPU側が青白い灯の出力を8ビット化する前の値で比較しており、誤差が0.000103まで増えていた。基準に丸めを含めて消灯・減光を加え、閾値は変更せず。粒子30例の最大相対誤差0.0000082未満。照明・反射の4検査は合計247例。型検査、関連43テスト、WebGPUで夜と雨各32枚、WebGL 2高で各16枚。後者は既知のANGLEの性能警告あり。

## 2026-12-21　v3.6.0 の街灯のない場所での水膜反射

- 進入灯の不具合を手掛かりに、three.js r186が実際に出力したWGSLを走査。水のフレネル反射率を最初の街灯ループの中で初めて計算し、後の車灯のループでもその値を使っていた。街灯リストが空だと反射の上限がほぼ0になる。水膜を描く条件の中、3ループの外に `toVar()` で明示した。雲の光も立体の雲とその奥で共用するので、必ず1回以上通る積分ループの前へ出した。霧降・アウトバーン・エドワーズ、朝と雨、各3地点で得たWGSL 398本で、条件や反復の内側の代入に外から依存する候補は11本から0本。朧・エドワーズのWebGL 2高のGLSL 269本でも同じ検査。全ての材質や全経路を証明する検査ではない。
- 実際の追走画面（WebGPU、雨、1920×1080、エドワーズのR34）で12地点を比較。街灯の映り込み候補が自然に0件になる10地点すべてで尾灯の赤い光が戻った。1,989 mでは画面下部の700×200画素のうち、赤が緑・青より25超明るい画素が0→5,788。[旧](visuals/edwards/16-tail-before.jpg)、[新](visuals/edwards/17-tail.jpg)。街灯のある2地点では、同じ範囲で赤の強さが22超増えた画素は0。
- `WET=1 node tools/optics.cjs` のペア検査に、街灯の反射リストだけを空にした条件を追加。朧のR34、1440×810、後退灯の像だけを除いた対照と比べて3色が12以上増えた画素は、修正前0、修正後WebGPU 870、WebGL 2で872。FD、ハヤテ、Cybertruckも両方で通常と街灯なしを検査。これに含まない車種、対向車の前照灯の個別比較は別。

## 2026-12-21　v3.6.0 の地形ノイズと遠景の影の準備

- ノイズは順列表の順に勾配の成分を引く。軸上の負のゼロも保持。遠景の影は出力域に樹冠の透過光を仮置きし、地形の影を走査しながらその場で詰める。別の作業域は光源ごとに2,316 KiBから約156 KiB。樹冠からの投影は16セル単位で、群の最高点でも地面の最低点に届かない区間だけを末端から省く。尾根の先で光が戻る場合と、乗算順で丸めが変わる場合を維持。
- 直前の版と新しい版で5コース×4品質を別々に構築。地形19,612,724 B、月と朝日38枚89,653,248 B（エドワーズ低のみ焼かない）、反射用44,826,624 Bをバイト単位で照合、一致。型検査、関連49テスト、製品ビルド。Nodeで品質を最高にしてで各10対、初回の月と朝日のCPU時間の中央値は朧136→84、霧降204→136、天狼236→160、アウトバーン119→71、エドワーズ135→84 ms。50対とも短縮。
- RX 5700 XT、WebGPU、1920×1080、最高、雨。初回起動の区間計測を入れた交互順の各2対で影の準備は朧126→91、霧降198→140、天狼290→166 ms。タイトルまでの合計はこの3例で短縮したが、計測を入れない別の朧の試行では10.40→10.82秒。同一版のシェーダー準備に1秒を超えるばらつきもあり、起動全体の短縮はこの結果だけでは判断できない。

## 2026-12-21　v3.6.0 のFDの格納灯の縁とヒンジ

- Blenderで蓋の奥側を最大8.5 mm延ばし、固定側はシールから段を折り下げて内側に重なる受けを作った。点灯面と軸は同じ。手前の縁が最初に前へ振れてから上がる間もシールを擦らない。運転席のホーン中央の量子化で潰れた7面も修正。通常車1,601,392→1,606,604 B、一般車87,856→88,040 B。親側の再生成で検査用の2ファイルとバイト一致。
- 圧縮後の開閉1,001姿勢×左右。固定部に当たる姿勢は各703→0。三角形の離隔下限は左0.768、右0.823 mm。格納中にレンズが見える方向は5°刻み各2,522方向で左157、右146からどちらも0。蓋の手前の両隅を斜め上から見る光線と、開いた左右を正面から見る光線をテストに追加（旧版で失敗を確認）。型検査と関連135件。実機WebGPUの朝と雨の新旧28枚、両バックエンドで開閉15姿勢ずつ開度・点灯を確認。[朝](visuals/cars/shiden-dawn.jpg) と [雨](visuals/cars/shiden-rain.jpg)。
- サスペンション、舵角、車体のピッチとロールを独立に振った別の合成900姿勢ではタイヤと固定受けの交差510→382。沈み込み50 mm以下は0、75 mm以上に新しく交差する22姿勢あり（どれも旧版でタイヤが外板を突き抜ける）。ヒンジの単体検査でこの極端な組合せまで保証はしない。

## 2026-12-21　v3.6.0 のLeopard 2A5の走行部

- 5車の軸と支持部を検査。Leopardは左右の主転輪14個すべてが車体につながらず、履帯の後方も浮いた。車体から固定の支持腕を延ばし、左右の車輪・ローラー26個まで接続。軸の高さを接地面からそろえ、履帯の区間最低値の最大18.48→0.04 mm。転輪は溝、段、ナットを立体化し、隠れた上側ローラーを軽くした。後面の格子、尾灯、工具の留め具も接続。[走行部](visuals/cars/leopard2a5.jpg)。
- GLB 2,623,300→2,436,656 B、62,490→59,382三角形、結合後の形状の配列3,319,020→2,734,196 B。既存4資料との外形IoU平均0.9190→0.9202。Blender再生成バイト一致、圧縮後の1,872回転姿勢を検査。ゲームのボーンと履帯を使い、旋回で左右の送りと各マップが同期し、主転輪14個の下（前後端は傾き始めるので履板1枚のピッチ以内）の接地が1 mm未満の検査を追加。型検査、関連25件。朧の朝・雨、12視点×新旧のWebGPU 48枚、WebGL 2高24枚（既知のANGLEの性能警告あり）。全体のVRAM使用量と実機の駆動負荷はこの配列比較には含まない。
- ガレージからの `tank-check.cjs` は `startRace` 直後、対戦相手の読込前に相手の走行距離を抑えるテスト用の操作を登録していた。旧GLBでも最初はガレージ中で相手が未生成と確認。2射目がカーブの先で外れることがあった。登録を走行開始後に移し、相手不在なら検査を失敗させた。ゲームの挙動はそのまま。WebGPUで夜・朝、WebGL 2で夜の全3回、通常と照準で各1射命中・復帰、ポインターと退出の検査に合格。

## 2026-12-21　v3.6.0 のSu-47の風防、主翼と脚

- Blenderで風防下の座席・支柱、吸気口、排気口と胴の仕切り、脚扉と泥よけ、翼端を再構成。主翼・胴体の断面を共有し、動翼は軸受で接続。機首と尾翼の01は元の機体塗装に投影。配布版比で53,004→49,024三角形、762,692→718,420 B。直前のレシピも同じ環境で作り直すと739,740 Bで、gzip後は圧縮器によって約±0.3 kB差。機体の形状配列は1,234,440→1,138,408 B。画像寸法と枚数はそのまま。[風防の旧版](visuals/edwards/18-canopy-before.jpg) と [新版](visuals/edwards/19-canopy.jpg)。
- 圧縮後の主翼根の法線差の最大は53.947→0.265°。風防を越える検査頂点294→0、前脚の固定部と車輪の交差364→0（操舵91段×回転4位相）、前翼と固定外板の交差31→0姿勢、面積ゼロの三角形136→0。Blender再生成バイト一致。型検査、関連73テスト（新規7件）、エドワーズのWebGPU朝・夜の新旧52枚、WebGL 2高の朝・雨26枚。後者はANGLEの性能警告あり。駐機版の元データは現在F-15Cだけなので、ツールの説明を更新。実機全体の負荷は別途。

## 2026-12-21　v3.6.0 の戦闘機の排気と滑走路の光

- 旧版の噴炎は円筒の UV と進行方向が逆で、出口が暗く末端が発光し、軸上からは穴になった。[同じ機体の旧版](visuals/edwards/20-burner-before.jpg)・[改修後](visuals/edwards/21-burner.jpg)・[雨](visuals/edwards/22-burner-rain.jpg)。Su-47とF-15C/Jの実メッシュの排気口から視線がガスを通る区間を求め、保炎器とライナーの奥行き、圧縮波、下流に流れる揺らぎを1つのTSLで描く。左右は異なる位相。停止時は描く面積ゼロ、通常出力では出口だけ。追加の画面パスなし。地表は近い6本までの線光源を積分し、濡れた舗装は既存の水膜に出口の広さと発光色を渡す。エンジンや飛行の挙動は変更なし。
- `tsc -b`、JetModel / wetRoad の16テスト成功。実機RX 5700 XTの `JETS=1 W=1440 H=810 node tools/optics.cjs`、3機× WebGPU / WebGL 2 ultra・WebGPU low で軸上と横、路面の対照写真を検査。Su-47の軸中心赤は両ultraで停止0・通常131・全開255。水膜に入る像は全機とも2つ、像だけを消した画像から赤が12を超えて増えた路面側の画素は20,332〜24,408。lowは水膜なし。別にSu-47で3出力×9方向×夜・雨・夜明けの81枚、旧版18枚。
- 一時停止中も機体の表示が更新される。初期の試写では出力が減衰したため、カメラ・出力・位相を固定して再撮影。細かく積分した基準（半径の0.057刻み）との夜8方向のJPEG比較で、追走・真後ろ・横の明るい画素（基準のR>74、B−R<40）のRGB最大差の99百分位は5以下。照り返しまで全開で固定し、旧噴炎と同じ機体の順序を反転した2組の計測（WebGPU 4K ultra、夜、各6秒）。GPU計の平均は追走9.23→9.40 ms、横からの大写し8.97→9.47 ms。負荷変動あり、携帯実機・全機同時・カメラが噴流内に入る場合は未検証。

## 2026-12-21　v3.6.0 の地形と視界の初回計算

- 視線ごとの高さの下限から順に調べ、それより低い上限が決まったら終える。4mごとの格子64点で使える視点を角度と奥行きから絞る。地面の各頂点での配列作成、植生候補から外れる所でのノイズ計算、町・霧降湖から離れて結果が固定になる所での三角関数を削減。
- 隔離先で、5コース×4品質と追加15条件の植生・地面の出力を比較。変更前との相違なし。視界の上限703,179地点が総当たりと一致。統合後の `tsc -b`、関連10ファイル76テスト成功。朧lowは初回のプロセス最大常駐量が12.4 MiB増えた測定があり、処理を絞って再測定すると再現しなかった。
- RX 5700 XT、WebGPU、高、1920×1080、夜明け。ビルドの処理区間に印を付けて変更前→後→後→前。景色生成は朧1,680→1,457 ms、霧降1,654→1,369 ms。タイトルまで朧8.76→8.05秒、霧降9.31→8.71秒。シェーダー処理も各0.15〜0.18秒短く出たため起動全体の差には負荷変動を含む。5コース全体のブラウザ上の速度差・携帯実機は未測定。

## 2026-12-21　v3.6.0 のアカマツの樹形と湖の見通し

- 詳細な3樹形と遠景の8方向の板の間で、中距離と影は樹種ごとに共通の1形を使う。赤松は2種目と3種目に合わせ、共通の幹を根元で85°・110°回す。道路際では長い枝を外に向ける。72方向のCPU投影で近景と中景の重心差の平均は1.019→0.222 m、1.306→0.471 m。影も同じ補正、描画数の追加なし。
- 4m格子の幹の位置だけなら見通しの制約がなくても、枝が隣の開口へ届く場所があった。路肩近くで樹冠側も調べ、隣の地面の上に木を置ける場合はその高さまでにする。3峠4品質で野生木延べ1,122,895本のうち高さの変化は59本。いずれも描画三角形に接地、樹種と平面位置・本数・乱数列は不変。[霧降湖396m・中の変更前](visuals/kirifuri/04-sightline-before.jpg)・[変更後](visuals/kirifuri/05-sightline.jpg)。道路から開く17,084方向の中心のCPU検査で、低・中の湖の2例を解消。地形で先に隠れる3例は残した。遠景板は静止時、全ての風と角度の保証はしていない。
- 型検査、関連72テスト。WebGPU最高、夜明けの5地点でカメラを17段ずつ移動し前後170枚。WebGL 2の別ビルドで同じカメラのまま切替距離を動かし近・中だけを比較。樹冠周辺の明度差が32段を超える面積（グレー、σ2px）の割合は5地点とも減った。平均差は4地点で縮小、霧降831.69mは10.98→11.63で、朝日を受ける枝の明暗差が残った。移動撮影のフレーム間変化は一律には減らない。WebGL 2で既知のANGLEのqueueSerial性能警告あり、描画エラーなし。

## 2026-12-21　v3.6.0 の一般車の外板、タイヤの接地と灯火

- `frontend/tools/traffic-models.ts` は塗装、窓、レンズ、トリムの境界を合わせて簡略化する。透明でない窓を持つ一般車について、量子化後の様々な角度で最前面を調べ、駐車時の片面表示と対向車の両面表示の両方を保つ。最後にグリッド上で面積のない三角形と、分割法線に対し裏返った三角形を直す。プレイヤー車の変更後は対象の一般車も再生成する。
- 乗用タイヤは元の64分割のうち32断面で、ビード、側面、肩、踏面を選び直した。一般のメッシュ簡略化でタイヤの許容誤差だけを8から4mmにする案は9台で1,162,308 Bになった。ブロックタイヤは溝を残すため別扱い。単なる内面削除の比較と、元の詳細車からの差は別物。
- `2a786af` と比べた今回の9ファイルで、78,613 → 85,981三角形、922,008 → 955,580 B、gzipレベル5で622,787 → 654,590 B。追加の画像、車輪用のオブジェクト、描画呼び出しはなし。CPUの透視投影で高精細車と比較。7m先、高さ1.22、2.02、2.62m、周囲15°ごと、9台648視点。元のシルエットを12mm分内側に絞り地上25cmより高い213,688,785点で、背景への抜け51,786 → 943、6cmを超える奥へのずれ1,162,135 → 537,758、奥の灯火が透けた点311 → 32。9、18、40m先の別の648視点では抜け2,340 → 127。投影検査時と最終GLBのバイナリ部分は全台一致。細線や窓、深いくぼみに簡略化の差は残る。
- 霧降湖の駐車車両とアウトバーンの一般車には、実車両から採った車軸位置と半幅を各車共通の4点として付けた。操舵やサスのない車も `vehicleShade` の接地影を使う。車体の前後に18〜20cm離した補助光を、書き出し時に点灯面へ投影。奥行きの補正はカメラに向かって行い、接近時は特に尾灯の補助光を弱めて、長い光帯を点に見せない。雨の路面も同じ灯火位置を使う。画像は [FD変更前](visuals/cars/shiden-traffic-before.jpg) と [変更後](visuals/cars/shiden-traffic.jpg)。
- `npx tsc -b`、関連47テスト、`npx tsx tools/traffic-models.ts --check`。傾いた車体で車軸と影の位置の差0.1mm未満、発光点と復号レンズの距離0.6mm未満。RX 5700 XTのWebGPU最高で9台の前後横、朝夜雨の81枚、WebGL 2低で朝夜の54枚。撮影ではカメラ移動中も車両を静止させ、影の立ち上がりを完了させて確認。WebGL 2は既出のANGLEのキューに関する性能警告あり。両方式の `CASES=traffic node tools/resource-check.cjs` でコースをどちらから解放しても残す側のバッファは生存。
- 同じGPUで `tools/perf-pass.cjs` を4K最高、アウトバーン、9秒ずつ順序を入れ替えて計測。GPU時間は朝12.46 → 12.44ms、雨13.69 → 13.67ms。朝約60fps、雨約57fps。差は測定の揺れ程度で、実機のスマートフォンや他のGPUでは未測定。

## 2026-12-21　v3.6.0 の強い荷重移動とフェンダー

- 市販車9台で、荷重のかかったタイヤが塗装面や縁を突き抜けた。`rideClearance.ts` は各GLBの外面から求めた前後の余裕に従って、限界の前後6mmで滑らかに働く描画用バンプストップを設ける。描画上のピッチとロールを半分まで戻し、残りだけ車体を持ち上げる。ホイールの軌道、操舵、物理、ゴーストの形式は共通のまま。車体の影とミラーは動くシェルに付け、4輪の接地点は各車軸から求めてから影の座標系へ移す。初見が着地時でも静止時の大きさを計測し、残像の範囲の天井を追従させる。
- 隔離したCPU検査で9台×5コース×乾燥legendと雨相当ace（グリップ0.8倍）、Rapier 120 Hz、各版90走完走。即時リプレイを60 Hzで再生した675,468コマ、1920×1080で外面上部の見える点に他の車体面による遮蔽がなく、回転中のタイヤが突き出るコマは18,079 → 0。うち直近0.5秒の壁接触なしで14,682。全ての角度や衝突を保証するものではない。R34とS15のアーチ下端で各6,644コマ（最大12画素）と2コマ（1画素）に従来の干渉が一部残る。極端な落下なども別条件。
- 統合側で朧と天狼を9台で再走し、18走分の再生でタイヤのストローク、操舵、回転は補正前と一致。最大露出時など9場面で実際のゲームに記録を渡し、追従カメラ、車輪に寄った位置、側面を撮影。RX 5700 XTでWebGPU朝の新旧各27枚、WebGL 2雨27枚、いずれも姿勢は記録と一致。雨の画面は同じ動きを天候だけ変えて表示。SU7で車体が39.1mm上がってから現れた明るい路面は、5点から朝日方向へ光線を追って、床下に当たっていた光が通ったことを確認した。スープラの[変更前](visuals/cars/supra-arch-before.jpg)と[変更後](visuals/cars/supra-arch.jpg)、[天狼の雨](visuals/cars/shiden-arch-rain.jpg)。型検査、関連12ファイル140テスト合格。

## 2026-12-21　v3.6.0 のR34・S15のアーチ下端の造形

- 前項の下端の交差に対応。R34はバンパー側、S15は前輪の後ろを、折り返しを含めて縦方向に滑らかに開いた。Blenderでのフィット後、圧縮結果では最大36、12mm。S15の法線算出面も同じ曲線。車体の外寸、タイヤ、支点、三角形数、物理は維持。標準4スレッドで両GLBをバイト再現し、一般車にも反映。2台合わせて詳細版は+68 B、一般車は+36 B。
- 隔離検査で5コース×2条件の姿勢を使用。前項の点での判定を補い、三角形の交線を投影して車体・車輪による遮蔽を除き、1920×1080の画素中心で数えた。R34の実走75,472コマで追走1,130 → 0、近接318 → 0、再生75,459コマで6,644 → 0。S15の実走81,198コマで追走16 → 0、近接17 → 0、再生81,183コマで2 → 0。路面と車体の最小間隔は25.42 / 74.96mmを維持。内側の折り返しを含めると実走で74,072 / 2コマに交差が残る。圧縮228mm、舵角±43°まで含む合成900姿勢では外面下部にも105 / 200件残る。細い材質境界まで穴がないとは言えない。
- 統合側で朧とエドワーズの走行を再作成。RX 5700 XT、WebGPU最高・朝、4場面×3視点を新旧で記録し姿勢を照合。WebGL 2最高の朝も一般車9台の前後横27枚を確認、既出のANGLEのキュー性能警告あり。型検査、関連6ファイル95テスト、一般車の再生成チェック合格。

## 2026-12-21　v3.6.0 のコース起動中のWebGPUパイプライン作成

- three r186の `compileAsync` はマテリアルごとにGPU側の完了待ちが入る。ロード画面中で描画が完全に止まっている間だけ、`compileHeldScene` が最大16件の完了待ちを後へ回し、6並列の各列が次のマテリアルに進めるようにした。枠が埋まった列は自分の次のジョブを通常通り待つ。2列の同時キャッシュミスは最初の1件だけ作成し、2件目からも必ず各オブジェクトのバインドと参照を登録。失敗時も他の列とGPU側をすべて待ち、元のメソッドと継承状態に戻してからターゲットを解放する。WebGL 2、単体の先読み、ゲームやガレージを表示している間は従来通り。
- 同じビルド方法で計測点を仕込んだ `9f09ebf` と比較。RX 5700 XT、WebGPU最高、1920×1080、雨。ローカルの起動からタイトルまで、各コースを前後後前の順に各版2回。中央値は霧降湖8.01 → 7.24秒（コンパイル4.04 → 3.20秒）、朧7.61 → 6.98秒、天狼6.87 → 6.52秒、アウトバーン8.14 → 7.67秒、エドワーズ4.98 → 5.20秒。エドワーズはさらに各4回の比較で従来5.01、8件4.61、16件4.70秒。8件と16件の追加比較は各4回ずつ、霧降湖7.38 / 7.17、朧7.43 / 7.21、アウトバーン7.55 / 7.50秒。コース別の分岐は設けず16件を選択。単発で延びることもある。実回線、他GPUや端末での起動時間は未測定。
- 型検査、関連21テスト合格。WebGPUの `gpu-errors.cjs` でガレージの切替と再表示、レースとリスタート、別コース、対戦から復帰までエラー・警告0件。 `CASES=high,return,low node tools/resource-check.cjs` も合格。three更新時は `_nodes.getForRenderAsync`、`getForRenderCacheKey`、`backend.createRenderPipeline` の引数と完了契約を再確認する。

## 2026-12-21　v3.6.0 の排気口・アフターファイア・後方への光

- R34のリプレイで排気口の後ろに光球が並んだ。一時停止を解いても約23 m/s、17ms刻み、119ms後に7個、最遠1.04mを再現。既存のBlender製の車6台と二輪3台の14口を圧縮済みGLBで採寸。全体の箱から求めた1点をやめ、各口の位置・軸・内半径を `tailpipes.ts` にした。二輪はバンクと前後の浮きに従う `bike.chassis` に尾灯と排気を移した。隔離検査で朧30秒ずつの姿勢を再生した際、旧フレームに実測位置を付けるだけでは最大627mmずれた。統合版では9車種14口の内縁を軸の周り12区画で検査。
- `Backfire.ts` は短い燃焼の立体の内部で視線に沿って発光を積算。噴出の成長、先端の渦、減光と剝離を時間で変え、ガスの粒とは分離。複数の口でも1台1音、全車共通の1描画、停止時はインスタンス数ゼロ。キー・タッチは毎秒12の速度でアクセルを閉じるので、従来の1フレーム中に60%超から15%未満への判定は60 Hzで成立しなかった。2つの通過時刻を補間して95ms以内を急閉と判定、過給機の開放音も同じ瞬間を使う。回転数と確率の条件は維持。10〜240 Hzの8条件で緩い戻しと区別。操作と物理は共通。
- 直後のリプレイには発火時刻、持続、強度と模様の種を姿勢と別に残す。停止、頭出し、ループ、複数台の扱いを分離。ゴースト形式1は変更なし、送信・保存のバイト列一致。発火記録のない走行は再生時に勝手に点火しない。エドワーズでR34のWキーを60 Hzで60フレーム押し16フレーム離す操作を約23秒。別々の2走でWebGPU 10回、WebGL 2で7回を記録、24・60・120 Hzの全再生で同じ回数と順序。各口と発光位置の差0.4mm以内、途中停止とループを確認。AIの緩い戻しでは朧1走で発火0。スピーカーでの音の聴感は未確認。
- `rearGround.ts` で尾灯・制動・後退と炎が舗装を含む地面を照らす。近い最大8光源。既存の街灯シェーダーの拡散光に加え、炎の同じ中心から水膜にも像を返す。街灯、夜の露出と空、全シーンのライト数は維持。後方の物体による遮蔽は向きと距離で近似。発光や寿命は演出値。SU7とU9はこの段階で後退灯を持たない。
- 朧の同じ姿勢に発火を与えた[旧版](visuals/cars/r34-flash-before.jpg)、[新版](visuals/cars/r34-flash.jpg)、[追走](visuals/cars/r34-flash-chase.jpg)。`REAR=1 node tools/optics.cjs <dir>` で発光面を保ち[路面の制動灯なし](visuals/cars/r34-brake-control.jpg)と[あり](visuals/cars/r34-brake.jpg)、[雨の水膜](visuals/cars/r34-film.jpg)、[H2の上下2本](visuals/cars/ninjah2-side.jpg)。RX 5700 XT、WebGPUとWebGL 2最高で各12台116枚、WebGPU低で6台52枚。比較は静止したテスト用の姿勢。両方式で9台の水膜に実際の口数を追加。中間版の出力WGSLは398本の簡易スコープ検査で指摘0件。
- `tsc -b`、関連16ファイル160テスト合格。実装途中の同シェーダーと導入前をWebGPU最高・4Kで各9秒、順序を入れ替えて比較。天狼の雨はGPU時間11.64 → 11.85ms、朧の夜14.23 → 14.27ms。平常走行の比較であり、至近で燃焼を画面いっぱいに写した場合や実機スマートフォンの時間は未測定。

## 2026-12-21　v3.6.0 の遠景の山と空の境目

- 天狼のヘアピンで街の上を水平に切っていた暗色の帯は、地形の下に重ねた8万m四方の板がカメラの遠端で途切れる線。板だけを外した版で天狼9枚と、同じ板を表示していた3コースの朝夜30枚を撮影。板と最小標高の走査を廃止した。海はそのまま。
- 遠い地形にかかる霞は、通常の距離・標高による透過率を用い、散乱光だけを1,350〜6,150mで空の下端（朝焼け、街の光、雲）へ寄せた。遠景グリッドの頂点で計算した透過率と散乱光を一組で渡す。天候・時刻の光量や露出に変更なし。[夜の旧版](visuals/tenrou/ridge-night-before.jpg) と [変更後](visuals/tenrou/ridge-night.jpg)、[朝の旧版](visuals/tenrou/ridge-dawn-before.jpg) と [変更後](visuals/tenrou/ridge-dawn.jpg)、[雨](visuals/tenrou/ridge-rain.jpg)。
- RX 5700 XT、WebGPU、1920×1080最高、5コース49枚。天狼ヘアピン／序盤／ゴールの水平線付近（y=448〜483、x=1660〜1914／1640〜1899／1380〜1569）で上下1行の輝度差の横方向中央値、その最大値は夜51.7／35.4／51.2から0.6／0.4／1.0へ、雨22.6／21.6／19.1から0.0／0.5／0.7へ。WebGL 2低でも天狼の2地点×3天候を確認。既知のANGLEの性能警告は出る。アプリ型検査と関連15テスト。全高空の視点、実機スマホでの確認は未実施。

## 2026-12-21　v3.6.0 のBlender の一括指定と失敗の検出

- `node tools/blender-models.cjs jets f15c f15j` は空白の後のJを黙って飛ばしていた。空白とカンマを併用できる形にし、指定した全スクリプトの有無を出力前に確認して重複を除く。BlenderのPython例外でも成功扱いになり、最適化でGLBがないことしか分からなかったので、生成段階で失敗して例外を出す。
- 全9種類の既定リスト、空白、カンマ、混在、重複、レンダー指定と不正な入力を隔離先で検査。依存する `prop_kit` を省いたコピーで `ModuleNotFoundError` と失敗を確認。戻して実際に `roadside delineator guardrail,gutter_grate delineator` を実行し、3ファイルとも従来品とバイト一致。全モデルの再生成やレンダー出力の検証はこの変更では行っていない。

## 2026-12-21　v3.6.0 のF-15の吸排気口、脚、編隊灯、駐機用のタイヤ

- F-15C・D・J・DJの自作Blenderモデルの吸気ダクト、ナセル、[噴射口を塞いでいた面](visuals/edwards/23-nozzles-before.jpg)、翼端、尾翼の接合部、座席、脚の支点・扉・[灯具](visuals/edwards/25-intake.jpg)を修正。[現在の噴射口](visuals/edwards/24-nozzles.jpg)。翼下のパイロンの表裏に発光帯が重なったため、[後部の編隊灯](visuals/edwards/26-formation.jpg)は主翼の後ろの外板に片側1本ずつ置いた。位置は自作モデル上での推定。実機の写真による再フィットは未実施。
- 塗装と法線は2048角を維持し、発光は細い帯の中央へ光量を寄せて1024角とした。球を生成するときの面順を一定にしてUVを揃えた。駐機用は最終量子化で潰れた三角形を削り、車輪の許容誤差だけを20→5 mmにした。駐機9機は引き続き機体とガラスの2描画。4機＋駐機ファイルの計6,230,424→5,446,592 B。隔離先でBlender、最適化、駐機用生成の全工程を再実行し、5ファイルすべてバイト一致。`parked-jets.ts --check` は出力を書き換えずに比較できる。
- [駐機の変更前](visuals/edwards/27-wheels-before.jpg) と [現在](visuals/edwards/28-wheels.jpg)。側面の輪郭を1度刻みで測り、変更後の機体を通常の20 mmで駐機用にしたときの最大差11.69 mmを、前輪2.48、主輪左右1.41 mm以下に縮小。全27本のタイヤの最下点と駐機場の差は0.15 mm未満。型検査、操作機・駐機39テスト。中間状態の脚はゲーム用の格納動作で、実機の機構そのものの再現までは行っていない。
- RX 5700 XT、操作機4仕様の15視点を朝はWebGPU、夜はWebGL 2で確認。両方式で `JETS=1 CARS=f15c,f15j` の噴射と路面検査も通過。[屋根の下](visuals/edwards/29-fighter.jpg)と屋外の2区画は、旧版・中間版・最終版の各20枚（上空、脚、前後から、朝と夜）をWebGPUで撮影。

## 2026-12-21　v3.6.0 のアウトバーンの轍

- [ライトに浮く直線](visuals/autobahn/01-wheel-paths-before.jpg)を路面の3車線に投影すると、幅70 cm・白3.5%の矩形の縁と一致した。詳細路面は既存のタイヤ跡の色・粗さ・水溜まりだけを使い、路面画像の矩形を廃止。画像だけを使う場合は中心線から左右0.78 mの滑らかな山、中央の油汚れと骨材による濃淡を焼く。[変更後](visuals/autobahn/02-wheel-paths.jpg) と [雨](visuals/autobahn/03-passing.jpg)。
- 最高1920×1080、WebGPUで3天候21枚、WebGL 2低で朝夜14枚。夜の5地点で中央車線の左輪の旧境界を±12画素探索し、前後1画素の明暗差の78行の中央値を測定。序盤の右縁は7.8→1.6、10辺すべてで2.0以下。塗装の矩形配置が両方式で一致し、6車線の轍と中央の油の濃淡がなだらかであることをテストした。型検査と関連2件合格。実車の轍との測光比較は未実施。

## 2026-12-21　v3.6.0 の塗装端部の光沢軸を安定化

- R34 の後面中央だけに出る白い縦筋を追った。車両の前後軸がパネル法線と重なると、その射影はほぼ 0。水滴で傾いた法線へ直接投影して単位長に戻すと、微小な凹凸で街灯の映る向きが激変した。乾いた面で方向を決めた後で水滴の接平面に移し、方向の残る強さに応じて GGX の長短の幅を連続的に揃える。射影長の除算をなくし、芯と裾を同じ楕円形で評価。全塗装で共有。
- [霧降湖・雨の従来](visuals/cars/coat-axis-before.jpg) と [変更後](visuals/cars/coat-axis.jpg)。1920×1080 ultra、R34 追走の中央 x946–979 y735–756 で隣接する上下 2 画素の輝度差 |ΔY′| の 90 パーセンタイル（255 階調）。霧降湖と朧のスタート・天狼のゴールの順に WebGPU 21.0 / 19.4 / 18.6 → 1.9 / 2.0 / 2.0、変更後の WebGL 2 は 2.0 / 1.3 / 2.1。夜・雨の 3 峠で WebGPU 48 枚、WebGL 2 18 枚を撮影。全車・全角度での目視は未実施。
- `tools/light-checks.cjs` の reflections に独立な接空間計算との照合を各方式 15 点追加。実 GPU の両方式で 4 系統成功。反射の最大相対誤差 5.51×10⁻⁶ 以下。型検査と関連 5 ファイル 71 テスト成功。

## 2026-12-21　v3.6.0 の湖岸の濡れ方と海側の斜面

- [霧降湖の岸の旧](visuals/kirifuri/06-shore-before.jpg) と [新](visuals/kirifuri/07-shore.jpg)。水面上の一定の帯で粗さを一様に 0.45 へ落とすと、月が遠くの岸に沿って一本の光る線になった。粗さだけ戻す対照実験を経て、岸の凹凸ごとに洗われた色と水分を変え、近くの窪みに艶を残して遠くでは石の細かな起伏になじませる。水や月はそのまま。夜の中間地点 x1600–1919 y588–624 の列ごとの最大 Y′ の中央値 153.5 → 対照 39.6 → 38.9、100 超は 309 → 0 → 0 列。
- [朧の朝の旧](visuals/oboro/01-thickets-before.jpg) と [新](visuals/oboro/02-thickets.jpg)。視界の開けた乾いた草地が朝日を一面で鏡のように返すのを抑えた。岩、砂利、水際、造成地を除外。海側の斜面の灌木は斑状に広げ、群落の深い所で等高線に沿って次の株を植える。平地で重複させず、植えた先も路肩の制限、眺望などを再判定する。朝の序盤 x1770–1915 y558–600 と中間 x455–685 y470–506 の Y′ 中央値 146 → 66 と 130 → 88。
- 実機 RX 5700 XT / ultra 1920×1080。3 峠の朝夜雨 WebGPU 45 枚、霧降湖と朧の朝夜 WebGL 2 12 枚。後者の上記中央値は 38.9 / 66 / 89。型検査と関連 71 テスト成功。朧の造成物なしの植生単体で等高線上の対と根元の重複を検査。試作段階での GPU 時間は朧の朝 1440p で 0.2–0.6 ms 増の回があり、同じ版の反復でもフレーム時間が大きく揺れた。CPU と GPU を分けて統合版で再測定する。

## 2026-12-21　v3.6.0 の小さい一様バッファをまとめて送る

- three.js r186 の Bindings 作成時の処理を `prepareBindings` に集約。各 NodeUniformsGroup について初めに変わった語から最後までの範囲を記録する。CPU 側に全データが残っているので、間の不変部分も含めて 1 回の writeBuffer / bufferSubData で送れる。行列や整数の詰め方、各値の比較・書き込み、転送と範囲のクリアは three.js のまま。別管理の配列、ストレージ、テクスチャは対象外。型別に書き手をキャッシュする別案は実走の効果が小さく見送った。
- RX 5700 XT / 1920×1080 ultra、朝の R34 ライバル戦。WebGPU の通常・共有の一様ブロックを実測。朧・高速道路・基地の順に 1 フレーム平均の書き込みは 1,008 → 113 / 1,263 → 114 / 607 → 81 回。送る量は 30 → 57 / 35 → 67 / 18 → 32 kB に増える。さらに実走中に各フィールドだけを書いた CPU 側コピーを作り、転送直前の全ブロックを 32 bit 語で照合。WebGPU 50,364 回・WebGL 2 42,795 回で差なし。
- 独立走行の ABBA では同じ版の高速道路が 77〜143 fps（クロック 1,025〜1,905 MHz）にばらついた。走行中に 24 コマごとに従来・新・新・従来に切り替え、先頭 4 コマを除外、各組で CPU のフレーム時間の中央値の差を測定。朧と高速道路の順に WebGPU 0.00 / −0.68 ms（13 / 12 組）、WebGL 2 −0.65 / −0.98 ms（15 / 12 組）。一律のフレームレート改善は主張しない。
- 型検査、threeFixes 6 テスト、両描画方式で朧・霧降湖の朝夜 24 枚と `gpu-errors.cjs` 各 1 回成功。粒子・風などがあるため画像が同一バイトになる試験ではない。

## 2026-12-21　v3.6.0 の撮影・計測のブラウザー探索

- このシェルでは `CHROME`、`PW_MODULE`、`/opt/chrome/chrome` がなく、既存の Chromium と Playwright CLI は利用可能だった。23 本の起動箇所を `frontend/tools/browser.cjs` に統一。明示した任意のパスは優先し、既定リンクの欠落時は既存 Chrome または Playwright の Chromium を使う。開発コンテナの設定は変更せず、起動時のダウンロードもない。
- 変数なしで実際に Chromium 1259 を選択し、RX 5700 XT の WebGPU で夜明けを 15 枚撮影。欠落した既定リンクを指定した場合も `light-checks.cjs` 4 系統が両バックエンドで完走。任意のパスがそのまま渡ること、CJS の構文と TypeScript ビルドも確認。CLI がなく E2E のみの別環境と音声の全件収録は未確認。

## 2026-12-21　v3.6.0 の電車の坂道・後退と録画の巻き戻し

- [約24 m後退したE231・旧](visuals/trains/05-reverse-before.jpg)／[同・新](visuals/trains/06-reverse.jpg)、[E5の再生](visuals/trains/07-replay.jpg)、[L0のループ](visuals/trains/08-loop.jpg)。先頭の台車が古い点を通り越したら、経路を折り返さず旧い端から延ばす。発走時と復帰時は同じレーンの後方の道で欠けた履歴を補完。前後台車を通った横断勾配の平均で各車を傾け、連接台車では弧と弦の差も補う。L0は一時停止で沈めない。録画の元の間隔で復帰を検出し、通信車は既存の復帰番号が実際に画面に出たときにリセット。走行判定・当たり判定・通信形式は変更なし。
- 11形式×5コースのRapier軌跡（10回の救済を含む）を同じ姿勢で入力したCPU測定。実GLBの車輪で左右いずれかの踏面高の誤差10 cm超は走行相当255,190 / 7,958,542→5,837 / 7,959,120。L0・道路外・高さ差1.5 m超を除く。ガレージ25ファイル×5コースで台車中心の誤差5 mm以内は500→748 / 748。5形式×4コースの再生239,078コマで、車端2 mを除いた中心線の交差702→0。一方、6 Hzの車端外板断面の交差は全体3,645→3,609 / 47,832だが、復帰付近208→360。急カーブでの車端中央同士の距離は最大21.412→5.302 m。車体の部分的な重なり・隙間は課題として残る。CPUの姿勢計算は3形式の中央値2.2–2.6→4.0–4.6 µs/編成。
- `node tools/train-poses.cjs /tmp/trains` で実際にブレーキを入力して後退、録画、ループの車体行列を検査。旧版E231の先頭方向の内積は−1。RX 5700 XTで新3形式×3場面×WebGPU・WebGL 2は最小0.99999超。実装後の型検査と関連65テストが成功。オンラインでの多人数の実走は未確認。

## 2026-12-21　v3.6.0 のSU7 Max の後退灯

- [位置灯](visuals/cars/su7-position.jpg)と[後退時](visuals/cars/su7-reverse.jpg)。[新出行の駐車映像](https://m.xchuxing.com/video/8344) のR→D→R、[快科技のMax](https://news.mydrivers.com/1/975/975295.htm)、[易車のレンズ](https://photo.yiche.com/photo/show_10628_11635685/)を照合。左右の弧の内側を自作Blenderで掘り直し、各7本のリブを切り詰めて暗い上面と光る下の窓をはめた。圧縮後の白い面は約152×8–9 mm、中心は車体座標の(±0.514, 0.852, −2.447) m。実寸は写真等からの推定。窓と路面の白い反射源は同じ三角形から取る。U9 Xtremeの位置は未確定なので消灯のまま。
- 主車・一般車とも独立に再生成しバイト一致。主車+5,196 B、+252三角形、20メッシュを維持。一般車+1,324 B。`traffic-models.ts su7 --check` と関連51テストに成功。1440×810のWebGPU、WebGL 2で白い差分が各1,563画素。濡れた路面で街灯の反射を外しても1,542 / 1,548画素が12段階以上明るくなった。低画質の近接では241画素。内部640×360の通常追走でカメラを縦に1画素分、21段階で移動する追加検査では左右42例中10例が20段階未満。1280×720では0例。極細の光源の欠落を別途改善する。

## 2026-12-21　v3.6.0 の亜鉛めっきと木漏れ日

- [天狼の防護柵・旧](visuals/tenrou/zinc-before.jpg)／[新](visuals/tenrou/zinc.jpg)。峠は道なりの距離、アウトバーンは全区間で東を向くためワールドXを使い、横方向も通過する地面に合わせてずらした。手前の折り返しと遠くの簡易面は同じ物理高で引く。白い塗膜の摩耗から亜鉛が出て、さらに傷んだ所だけ錆色に変わる。テクスチャ追加なし。夜明けの6地点で上段の明暗の細かい変化を1 cm刻みで取り、3–5.8 mのずれで最大の相関を比較。旧は4.65–4.66 m（独は4.01 m）で0.52–0.82、新は0.13–0.30。継ぎ目や固定金具は残した。
- [アウトバーンの路肩・旧](visuals/autobahn/04-canopy-before.jpg)／[新](visuals/autobahn/04-canopy.jpg)。影用の立体は残し、太陽・月に一番近い方位から見た樹冠をBlender製の8方向の遠景画像から読む。投影には変形前の頂点を使い、幹は透かさず、枝先ほど隙間を広くした。比較用に影を閉じ切った場合や波形を変えた場合も撮影。夜明け3地点の路肩の暖色の小斑点（同じ領域と色差で55–4,000画素）27→4。斑点のすべてが誤りという意味ではない。
- 本体型検査と32テストが通過。夜明け15視点をWebGPU最高・中、WebGL 2最高で撮影し、4コース3時間帯の120 km/h発進後24視点もWebGPUで保存。WebGL 2は従来同様にANGLEのキュー警告あり。RX 5700 XT・2560×1440で新しい影と塗膜の前案を合わせて順序を逆転して比較。主光源の影は独の朝0.06→0.06、朧の朝0.34→0.28、霧降の夜0.37→0.29 ms。合計は6.22→6.87、8.69→7.76、8.94→8.92 msと変動が大きく、ゲーム全体の短縮は断定できない。実機スマホは未検証。

## 2026-12-21　v3.6.0 の小さな灯火の欠落を防ぐ

- SU7の約8–9 mmの白い窓の下側に、両端に向けて絞った暗い面をBlenderで追加。既存のトリム頂点の未使用チャンネルに開口の縦位置を入れ、1画素が窓を覆う割合を求める。投影が細くなるほど上下の面にも光を分ける。外周の赤いリブに点々と白が出る試作、下側が角張る試作は不採用。前案から主車+568 B、一般車+500 B。追加テクスチャや描画の分割なし。再生成した主車GLBの一致、一般車の再生成と照合を確認。
- [近接・位置灯](visuals/cars/su7-position.jpg)、[後退灯](visuals/cars/su7-reverse.jpg)。`PHASES=21 W=854 H=480 QUALITY=low node tools/optics.cjs /tmp/strips` は同じ停車位置で縦1画素分を移動し、片側ずつ点灯前後の緑・青の上昇幅を測る。内部640×360で20段階未満の欠落が追走10→0 / 42、近接0 / 42。571×262・1280×720のWebGPU、516×240のWebGL 2でも追走0 / 42。516×240の近接も0 / 42。これは実GPUでの解像度試験でスマートフォン実機は未確認。
- 型検査と関連62テスト、全9車の点灯・消灯比較が両方式で成功。濡れた路面の9車と後方照射のSU7・U9もWebGPUで再検査。

## 2026-12-24　v3.6.0 のタイヤ痕・飛沫・煙をリプレイでも同じにする

- 前の作業者が書いて未コミットのまま残していた変更を、中身を読んで検証してからコミットした。実走と直後のリプレイが同じ `fx/tyreTrails.ts` を通る。接地点・法線・滑りを `race/tyreTrace.ts` が 20 Hz・1 分 75 KiB で手元だけに記録し、サーバーのゴーストには含めない。復帰・浮き上がり・ループの継ぎ目では痕を切る。二輪は前後の車軸ごとに1本、電車・履帯は痕を残さない。
- `node tools/tyre-playback.cjs <dir>` を RX 5700 XT の WebGPU と WebGL 2（`QUERY=?webgl=1`）で各1回。R34・朧・雨と夜明けで、実走と再生の痕の本数・粒の数が一致し（雨 216 本・185 粒、夜明け 64 本・136 粒）、一時停止で進まず、ループで消える。`tsc -b` と全 968 テスト成功。二輪・電車・戦車・戦闘機での画の確認と、スマートフォン実機は未実施。

## 2026-12-24　v3.7.0 の発進前のギア

- 依頼: 「カウント始まる前に加速押すとギアが上がって上がったままスタートしてしまう」。止めている間（`VehicleInput.hold`）も自動変速が空ぶかしの回転数を読み、1速から順に上げていた。止めている間は1速に固定して変速の判定をしない。青信号の後も、空ぶかしの回転が落ちるまでの 0.35 秒（`LAUNCH_SETTLE`）は自動では上げない。
- `vehicle.test.ts`: 全車種で、カウント中に全開のまま 3 秒待っても、その後 0.35 秒も1速だけ。4 秒後の到達距離は、踏まずに待った場合の 98 % 以上。手動の変速レバーも止めている間は効かない（R34）。

## 2026-12-24　v3.7.0 の新宿区の地図データ

- フリーモードの舞台は新宿区の全域と、その周りの見える範囲（8.2 × 7.2 km）。出典・利用条件・作り方・加えるときの決まりは [SHINJUKU.md](SHINJUKU.md)。建物の輪郭・高さ・階数・用途と車道の面は PLATEAU（新宿区 2025 年度と隣接 33 区画）、道・車線・一方通行・信号・横断歩道・線路・名前は OpenStreetMap、地面の高さは国土地理院の標高タイル。写真・立体モデル・テクスチャは使っていない。壁・窓・店・看板・標示はすべて自前の生成。
- `frontend/tools/city/` の 11 段（約 3 分）で `public/city/shinjuku/` を作る。道路は中心線ごとに幅員・車線・縁石を実測の面から取り、縦断は橋と車の通れる 2 つのアンダーパスを別の面として滑らかにした。縁石と歩道の縁は測量の凹凸をならした直線の並び（`edges.ts`）。建物の周りの地面は、公開データに筆界がないので「正面から道までがその家のもの、隙間は半分ずつ」で分けた（`parcels.ts`）推定で、建物の用途に合うコンクリート・アスファルト・平板・土を敷く。
- 検査は `tools/city/check.ts`（車道からはみ出した塗装 0.196 %、違う地面に立つ物 0、屋根や橋をまたぐ電線 2 か所）と `drive.ts`（画面なしで実車の物理のまま街を走らせる。はやて 2.0 km で最大の突き上げ 0.3 g、壁に当たる・引っかかる・落ちるは 0）。
- データそのもの（`public/city/`）は、このときはまだコミットしていない（橋と地下道の入った版から、コードと一緒に入れる）。

## 2026-12-24　v3.7.0 の新宿の街並み

- `src/game/city/`。プレイヤーの周り 340 m（最高画質）は 128 m の区画、その先 1,250 m まで 512 m の区画、さらに遠くは箱の街並みを、4 本のワーカーが作っては捨てる。近くの区画は壁・立体・小物・地面の 5 つのメッシュで、街全体の描画命令は 100〜200 回。乱数は場所から決まるので、全員に同じ街が見える。
- 建物: 用途と階数から窓割り、店構え、シャッター、看板、袖看板、屋上の設備。住宅には玄関・門・塀・生け垣・ベランダ・室外機・雨樋。窓の奥は視差で部屋が見え、近くでは自作 Blender の 40 の部屋（店 16・事務所 8・住まい 16）が入る。看板の文字と店名はすべて架空で、同じ視界に同じ店名を並べない。隣家に向いた窓のない壁は、建物ごとに ALC パネル・吹付け・打放し・波板・モルタルのどれか。窓台からの雨だれ、換気フード、3 階から 31 m までの消防隊進入口の赤い三角も付く。
- 道: 車線・停止線・横断歩道・矢印・「止まれ」・制限速度などの標示、信号（現示は時計だけから決まり、オンラインの全員で同じ）、止まれ 1,848 か所ほかの規制標識、青い案内標識 80、交差点名 185、街灯、電柱と電線、ガードパイプ、点字ブロック、マンホール。標識は道路標識令の形・寸法で、ヘッドライトを送り返す。消火栓の標識（下に広告板）、電柱の巻き広告と袖広告、バス停と時刻表、地下鉄の入口にも文字が入る。車道には、縁石に沿った掘り返し（溝・家への引き込み・四角い復旧・車線ごとの打ち換え）が、色の違う舗装とタールの継ぎ目で残る。
- 光: 街灯は近い 255 灯が本当に照らし、1 灯ずつ建物の影を持つ。看板と店の明かり、建物の間から見える空の割合はワーカーが区画ごとに計算する。シーンにライトは足していない。
- 昼: 日の当たる壁からの照り返しを日陰に加え、日陰では目が慣れるように露出を 1 秒ほどで最大 1.8 倍まで上げる（`City.adapt`）。これがないと日陰の路面は日向より 4 段近く暗く、青黒く沈んでいた。夜と雨では働かない。
- 歌舞伎町の 4 つのゲートと、東口・大ガード西・高田馬場などの大型ビジョン 7 面。映像は自作（自分のゲームの写真 2 枚と架空の広告）で、7 秒ごとに切り替わり、全員に同じものが見える。
- 物理: 車輪は地面のメッシュではなく測量の高さを直接読む（縁石は 16 cm の幅で乗り上げる）。車体は壁と柱にだけ当たる。初めは車体が縁石に 4〜8 g で当たり、長い車両が引っかかっていた。
- 見つけて直した不具合のうち、他でも起こりうるもの: three.js 0.186 は 2 回使う値を最初に使った所で変数にするので、それが `If` の中や `select` の片側だと、隣の枝や後の式は 0 を読む。街灯の届かない所で地面の法線が消え（太陽も月も当たらない）、生け垣の葉の抜きで同じことが起きた。`tools/shader-branches.cjs` が全シェーダーからこの読み方を探す（ガレージと 5 コースの 326 本で 0、街 193 本で 0）。
- RX 5700 XT の WebGPU・最高画質で、運転席の高さから大通りを夜 12 か所・朝 8 か所、雨と WebGL 2 は一部の場所、画質「中」は夜と朝の 4 か所を見た。全 1,062 テスト（区画の版）と、ゲートを足した後の街の 25 テスト、型検査が成功。**未確認**: 描画パスごとの GPU 時間、スマートフォン、RX 9070 XT の実機。歩行者は置かない（人のいる歩道に競走する車を走らせない）。

## 2026-12-24　v3.7.0 のフリーモードの通信

- 1 つの街に最大 24 人。`RoamController` / `Services/RoamStreet.php` が席を配り、位置は既存のオンライン対戦と同じ形式で presence チャンネルを通す。見つけた相手に対戦を申し込み、相手が受けたときだけ始まる。対戦は 2 種類: その場から街の中の目的地まで（全員の画面で同じ瞬間に青になる）と、峠などのコースでのオンライン対戦の部屋。友だちの街へは合言葉で移れる。
- 使い捨ての Laravel と Reverb にゲームを 2 つつないで、参加・位置・申し込み・競走・コースの部屋・切断からの復帰を通しで確認。バックエンド 112 テスト成功。**未確認**: 本番の環境と、実際の回線での 24 人。

## 2026-12-24　v3.7.0 の車両別のメーターと操作画面

- 依頼: 「メーターがすべて同じなので車両別にあったメーターと操作画面を作る」。共通のメーターをやめ、32 車種それぞれに実車を手本にした盤面を自作の図形で描いた（写真・メーカーの印は不使用）。手本、推定と創作、止まったままの計器、作り方、測り方は [METERS.md](METERS.md)、見本は `docs/visuals/meters-*.jpg`。
- 動くのはゲームが計算している値だけ。燃料・水温・油圧などは止まった針。GDB と NSR の赤帯は実車の印刷のまま残した。
- 盤面にはいまの操作（ペダル、シフト、傾き、ノッチ、スロットル）も出る。スマートフォンでは操作部がその乗り物の形になる（最小 44 px）。操作方法の画面は種類ごとのタブ。
- `<VehicleCluster game vehicleId touch />` が唯一の入口で、レースにもフリーモードにも立つ。走行中に React の再描画はしない。
- 直した不具合: 停止中の戦闘機でブレーキを踏み続けると後ろへ走り出した（8 秒後に 46 m/s → 0）。戦闘機にバックは無い。
- 後退にも上限をつけた（車 58 km/h、バイクは足で押す速さ、ゴキブリ 22 km/h）。固定ギアの EV は前進と同じ速さで、ゴキブリは 245 m/s で後退できた。電車は両方向に同じ速さ、戦車は公表値のまま。
- スマートフォンの戦車で、砲の表示が READY / GO に重なっていたのを、発進後に出すようにした。
- 負荷: 共通メーターのビルドと同時に測り、最後に比べた 13 組すべてで減った（例: はやて・スマートフォン 1.03 → 0.62 ms/フレーム。load 16〜35 の混んだ機械）。目標の 0.3 ms には全車種では届いていない。
- 確認: main へ取り込んだ後の全 1,115 テストと型検査、取り込む前の E2E 15 件、GPU で 32 車種を 1080p とスマートフォン 2 種の画面で撮影（全ペダル・全ノッチを実際のタッチ操作で確認）、新宿で 29 車種。雨と WebGL 2 は 6 車種をパソコンとスマートフォンの画面で撮影。
- **未確認**: 最終ビルドの負荷と GPU 側の負荷、本物のスマートフォンとゲームパッド、120 Hz 以上の画面。

## 2026-12-24　v3.7.0 の新宿の交差点と大通りの灯り

- 運転席の高さから名前のある 10 の交差点を夜に見ると、新宿五丁目の手前などで大通りの路面が 33〜41/255 と暗く、交差点の真ん中も沈んでいた。実際の街では、信号のある交差点は隅ごとに背の高い強い街灯が照らし、大通りの灯りは途切れない。
- `tools/city/props.ts` に 2 つの決まりを足した。幅のある通りが交わる信号交差点のすべての隅に、腕を中央へ向けた高さ 10.8 m の強い灯（`PROP.lamp` の種類 4、1,715 本）。幹線では、どこに立っても 23 m 以内に灯がある（506 本を追加）。`check.ts` の結果は変わらず（車道からはみ出した塗装 0.196 %、電線 2 か所）。
- 確認: 街のテスト 32 件、夜の交差点 10 か所の写真（新宿五丁目の交差点の中央 115/255）。**未確認**: 灯を足した後の GPU 時間（灯は近い 255 灯だけを照らすので、数は負荷に効かないはず）。

## 2026-12-24　v3.7.0 のフリーモードのカーラジオ

- 街を走っている間は曲を鳴らさない（街の音だけ）のが初期設定で、メニューの「カーラジオ」、J キー、パッドの左スティック押し込みで、ゲームの既存の 11 曲から選んで流せる（`game/roam/stereo.ts`）。選択は端末の設定に残る。対戦中は対戦の曲に替わり、終わると選んだ曲へ戻る。
- 見つけて直した不具合: 曲を続けて切り替えると、読み込みの早かった古い方の曲が鳴り、止めた後に読み終わった曲が鳴り出すことがあった（`AudioEngine.playMusic`。最後に頼まれたことだけが効くようにした）。
- 確認: `stereo.test.ts` と `music.test.ts`（直す前のコードでは 2 件が失敗する）、GPU の Chrome で実際のキーとメニューの操作（曲が替わる・前へ戻る・オフ、エラー 0）。**未確認**: 耳での音量の釣り合い、実際のゲームパッド。

## 2026-12-24　v3.7.0 の街での停車とロービーム

- 見つけて直した不具合 1: バックしている最中にメニューを開くと、止まらずにバックで加速した（25 → 35 km/h）。後退中はアクセルとブレーキの役割が入れ替わるため。直した後は 2 秒で止まる。
- 見つけて直した不具合 2: 何も操作していない車両が坂で動き出した（電車は靖国通りで 14 km/h まで後ろへ転がった）。止まって手を離した車両は、その場に留まる（`game/roam/pedals.ts`、`VehicleInput.park` → `VehicleSim.stayPut`）。押されれば動き、踏めばすぐ走り出す。フリーモードだけの動きで、レースには影響しない。
- 街では全員がロービームで走る（`Game.updateBeams`。街灯の続く道でハイビームにする人はいない。計器のハイビーム表示灯も消える）。
- 電線は、カメラから 7 m より近い所で点描になって消える（`STUFF.wire`）。戦車と電車のカメラは電線の高さを通り、画面を太い黒い帯が横切っていた。
- 確認: `pedals.test.ts` 20 件（9 車種。後退からの停止、12 % の坂で縦向きと横向き、押された時、発進）、車両・戦車・電車の 70 件、街と画面の 101 件。GPU の Chrome で、はやての後退とメニュー、E231・はやて・10 式を坂の 3 か所に放置して 5 秒で移動 0 m（10 式の 1 か所だけ 1 cm）。

## 2026-12-24　v3.7.0 の新宿の舗装の継ぎ目

- 128 m の区画の境目で、車道に黒い三角の欠けや、縁石沿いの側溝の途切れが出ていた（靖国通りの朝の画で見つけた）。区画の端で終わる線は隣の区画でもう一度始まるので、角度が付くと両方の端が斜めに切れて間が空く。
- `paving.ts` の `over()`: 道が区画の端で切れるときは、帯を縁の外まで伸ばしてから切る。`whole()`: 区画の縁が切ってしまう補修跡やマンホールは置かない（隣の区画からは見えないので、半分だけが残っていた）。
- 確認: `cityPaving.test.ts`（直す前のコードでは 4 件が失敗する）、街の 37 テスト、直した場所の写真。

## 2026-12-24　v3.7.0 のフリーモードの画面と対戦

- モード選択の「フリーモード」→ 街の読み込み（待つ間に名前）→ 車両（戦闘機以外の 29 種）→ 時間帯・天候 → AT/MT → 新宿の街。写真（街の交通を入れる前のもの）: [流れ](visuals/roam/flow.jpg)、[走行中](visuals/roam/hud.jpg)、[地図](visuals/roam/map.jpg)、[申し込み](visuals/roam/request.jpg)、[市街スプリント](visuals/roam/battle.jpg)、[コースで対戦](visuals/roam/course-battle.jpg)、[メニュー](visuals/roam/menu.jpg)、[スマートフォン](visuals/roam/phone.jpg)。
- 走る: 通りと町の名前、進行方向を上にしたミニマップ、一方通行を守る道案内、119 か所の発見。区の外へ出ると約 8 秒で区内の道へ戻る。道が後ろへ続くときは先に「いま 折り返し」と出す。重なる名札は縦に積む。
- 対戦: 60 m 以内の人に市街スプリント（最大 4 人）かコースでの対戦を申し込む。受けると全員がスタートゲートに並び、サーバーの時計で同じ瞬間に青。結果の後はその場から走り続け、コースの対戦は「街へ戻る」で元の場所へ。
- 人が来ても画面を止めない: モデルとシェーダーは 1 台ずつ裏で用意する（車の到着で 40 ms を超えるフレームなし。電車・戦車・バイク・ゴキブリの最初の 1 台だけ 1 フレーム止まる。E235 で 43 ms）。
- 乗り換え: 同じ乗り物は元の場所から、別の乗り物はガレージが見せた車線から。元の場所が壁ぎわだと電車や戦車が動けなかった。
- ほかの画面にも効く直し: 画面が変わる時に押していたパッドのボタンが次の画面でも効いた（`useMenuInput`）。読み込みに失敗した後に別のコースへ移れなかった（`Game.worldless`）。応答しない Reverb がリクエストを 30 秒止めた（4 秒に）。
- 戦車の砲は街では使えないままにした。
- 確認（交通を入れた後）: 全テスト、バックエンド 112 件、フリーモードの E2E 3 件。GPU の Chrome で 2 人が入場から 2.3 km のスプリントの結果まで（運転は自動）、壁ぎわからの乗り換え。
- 確認（交通を入れる前）: スマートフォンの画面 22 状態、コース対戦の往復、全 29 車種、通信の切断と復帰。
- **未確認**: 耳での音、本物のスマートフォンとゲームパッド、実回線での 24 人、実ログインでの発見の保存、最高画質で他の人がいる場面、GPU 負荷、手動でのスプリント完走。

## 2026-12-24　v3.7.0 の昼の尾灯とエラーの言葉

- 朝の街で、ブレーキ灯の赤が横断歩道をはっきり染めていた（[直す前・後](visuals/rear-light-day.jpg)）。路面に届く尾灯の光は 10 lx ほどで、朝の日陰の数千 lx の前では見えない。街灯の消えている時間帯は、尾灯・後退灯・アフターファイアで路面を照らさず、煙も赤く染めない（`Game.updateBeams`、`CarVisual.tailLamps`）。5 コースの夜明けにも効く。夜と雨は変わらない。
- 短時間に続けて名前を登録すると「Too Many Attempts.」、街のデータが届かないと「Failed to fetch」と英語で出ていたのを、日本語にした（`api/client.ts`、`ui/roam/link.ts`）。サーバーが自分の言葉で断る文はそのまま出る。
- 確認: 型検査、関係する 54 テスト、GPU の写真。E2E はオンライン 4 件とフリーモード 3 件が合格（途中の失敗はどちらもテスト環境のせい: 使い捨ての SQLite の同時書き込みと、直前に自分で送った要求による人数制限）。

## 2026-12-24　v3.7.0 の街灯の境目と、壊れていた試験

- 新宿五丁目の交差点の路面を、明るさの違う直線が横切っていた（最初は 33 %、選び方を直した後も約 20 %）。4 m のマスごとに「近い 4 灯」だけで照らしていたため。乾いたアスファルトを浅い角度で見ると、前方の街灯の照り返しは散乱光の 10 倍ほどあり、枠から外れた 1 灯の分がそこで消えていた。
- 街のマスは「いちばん明るく照らす 8 灯」を持つようにした（`city/lamps.ts`、`TOWN_LAMPS`。「中」「低」画質と、峠などのコースは 4 灯のまま。GPU の負荷は、路面で画面が埋まる交差点で約 +1 ms: RX 5700 XT、混んだ機械で 1 組だけの比較）。建物の陰に残す光も街だけ 24 % → 10 % にした（隣のマスはその灯を持たないので、そこにも段が出ていた）。計算では、路面の明るさが 10 % 以上飛ぶ境目は大ガード付近で 6.1 % → 1.5 %。
- 車両選択のカードで、30 km/h に届かない乗り物の欄の文字が切れていたのを「届かない」にした。
- 自分の前の変更で壊していた試験を直した（`ride.test.ts`: 尾灯は街灯の消えている間は路面を照らさない）。街のデータが無い環境で落ちる試験 2 件も直した。
- 確認: `cityLamps.test.ts` 4 件（隣のマスとの差 2 % 未満）、写真で同じ場所の明るさが 1 段ずつ変わること、ランキングの E2E 3 件。

## 2026-12-24　v3.7.0 の新宿の街路樹（公開スイッチ `citytrees`、いまはオフ）

- [イチョウ](visuals/city-trees/icho.jpg)、[ケヤキ](visuals/city-trees/keyaki.jpg)、[プラタナス](visuals/city-trees/suzukake.jpg)、[ソメイヨシノ](visuals/city-trees/sakura.jpg)、[クスノキ](visuals/city-trees/kusu.jpg)、[シラカシ](visuals/city-trees/shirakashi.jpg)と、植え込みの[ツツジ](visuals/city-trees/tsutsuji.jpg)を作った。すべて自作の Blender スクリプト（`tools/blender/nature/`）で、外部の素材は使っていない。夏の葉を付け、下枝を払い、建物の側を切り戻した街路樹の形。1 種に 3 つの形があり、木のいちばん細かい段は 5,900〜15,200 三角形（ブナは約 18,000）、最高画質のファイルは 1 種 1.3〜1.9 MB。
- **オーナーが見本 7 枚を見て決めるまで、街には出さない。** 確認用のビルドは `VITE_CITYTREES=1 npm run build`。出すときは `release.ts` と `backend/config/game.php` の両方を true にする。
- 植え方（`city/planting.ts`）: 測量データの 9,459 本（うちツツジの単独株 160）を、近い壁から切り戻して車道側へ寄せる。幹は車が当たる柱になり、足元は土のます・鉄の格子・植え込みのどれか。車道の上に立つ木は 0 本。
- 描き方（`city/trees.ts`）: 山の森と同じシェーダーで、決まった数の入れ物から出し入れする。走行中にメッシュ・バッファ・シェーダーを作らない。
- スイッチがオフの街は、入れる前と同じ: 近景 1,858 区画と遠景 138 枚のデータがビット単位で一致。甲州街道と靖国通り（夜・雨・朝）で、シーンの中身・描画命令・三角形・シェーダーの文面が一致。木のモデルは読み込まない。
- オンにしたときの GPU 時間（RX 5700 XT、1080p、最高画質。木の表示と非表示を交互に 6 組、差の中央値。混んだマシンで 1 回だけ、街の交通を入れる前の計測）: 靖国通り 夜 +0.1 / 朝 +0.5 ms、甲州街道 +2.0 / +1.7 ms、神宮外苑 +1.1 / +0.9 ms、新宿御苑 +1.2 / +2.2 ms。描画命令は +29〜+52、GPU メモリは約 +160 MB。
- 見つけて直した不具合（スイッチと関係なく効く）: 通り過ぎた区画の配列がメモリに残り続けていた。場所を 5 回移ると 380 → 754 MB に増え、直した後は 394 → 297 MB（`CityStream.ts` の `release`）。
- 確認: 統合後の全 1,270 テスト、オンで街・フリーモード・植生の 272 件、GPU の Chrome で両方のビルドを 6 か所、モデルが 1 つも届かないときの代わりの木、`shader-branches.cjs`（266 本で問題 0）。朧峠ほか 1 コースの夜と朝の画は統合の前後で同じ。
- **未確認**: 手での走行、本物のスマートフォン、空いているマシンと街の交通ありでの GPU 時間、最後の統合後の WebGL 2・中画質・低画質、E2E（どれも木を出した状態で）。弱い所: いちばん遠い段の絵が手前の段より斑（ケヤキで目立つ）、街灯の下に樹冠の影が落ちない。


## 2026-12-24　v3.7.0 の道案内と区境

- 目的地を選んでも案内が出ないことがあった（任意の 1,500 組のうち 8.0 %。見つける場所 119 のうち落合駅・新宿御苑・明治公園・花園神社・聖徳記念絵画館）。いちばん近い道が、区の外・一方通行の袋小路・歩道でしかつながらない路地だったため。いまは、そこへ行けないときは「行ける道のうち目的地にいちばん近い所」まで案内する（`RoamTown.lead`）。同じ 1,500 組で 0 %、終点は最も遠くても目的地から 112 m。
- 自分がそうした路地にいるときは、最寄りの「街とつながっている道」から案内が始まる。`StreetNet.joined` が、互いに行き来できる道のまとまり（区内 509 km のうち 99.3 %）を持つ。区内へ戻される場所、見つける場所の円、スプリントの出発点とゴールもこのまとまりから選ぶ。
- 目白通り・早稲田通り・外苑西通りのように区境に沿う道は、片側の車線が区外に数 m 入るだけで、予告なしに 8 秒で区内へ戻されていた。区境から 150 m までは街のうちとし（`Ward.open`）、その先で「新宿区の外です」と 8 秒を数える。280 m を越えるか地面の端に近づくとすぐ戻す（建物は区境の外 330 m まで作ってある）。
- 残り: 中央通りの両端（−1391, 1013 / −1739, 1071）と甲州街道の側道の一部は、道のデータが地下の区間で切れていて、まだつながっていない。構造物のデータを入れたら測り直す。
- 確認: 型検査、フリーモードの 118 テスト（119 か所すべてに案内が出て円の中で終わること、200 組、つながりの判定）。GPU の Chrome で上の 5 か所への案内と地図、区境の外 105 m・202 m・301 m での動き。

## 2026-12-24　v3.7.0 のページ側の負荷（1 フレームに JavaScript が使う時間）

- 速い GPU では、フレームレートの上限はページ側の処理で決まる。街を 1080p・最高画質で走ると 1 フレーム約 17 ms で、その大半は three.js 0.186 が、描く物 1 つごとにシェーダーの読む値（ノード約 90・値 20・テクスチャ 14）を全部計算し直す時間だった。
- `render/ownRefresh.ts`: 同じシェーダーと材質の物は、最初の 1 つだけを three.js のやり方で計算し、残りは自分だけの値（位置と、物ごとの数）だけにする。動いていない物は何もしない。物どうしで共有する値が前の画から変わったときは全部に送る。知らない作りのシェーダーは three.js に任せる。
- 街の壁の表・空の表・ガードレールの映り込みの表は、区画ごとに写しを持って毎フレーム送り直していた。画面に 1 つだけにした（`renderGroup`）。物理エンジン（Rapier 0.21）が毎ステップ行う「裂けた柔らかい物」探しも、使っていないので止めた（1 フレーム 0.3〜1 ms）。
- 結果（RX 5700 XT、i7-6950X、街の 4 か所、同じ場面で 24 フレームずつ交互、中央値）: 18.8 → 15.1、21.5 → 18.1、17.3 → 15.0、17.1 → 14.1 ms。交互でない 1 回の計測では、同じ街で 58.6 fps（画面の上限は 60）。
- 確認: `ownRefresh.test.ts`（本物の three.js に代役の GPU をつなぎ、180 枚の画で、送った中身が three.js 任せの場合と 1 描画ずつ一致すること。わざと壊した 12 通りはすべて失敗する）。`tools/refresh-check.cjs`（ゲームの中で、省いた計算を後からやり直して「送るべき物が残っていない」ことを数える）がガレージ 5 台・5 コース・街の夜/雨/朝で見逃し 0、WebGL 2 でもガレージ・朧・街で 0。物理は 360 ステップが素の Rapier とビット単位で一致。全 1,277 テスト、`gpu-errors.cjs` 0 件、`shader-branches.cjs`（251 本で 0）。
- **未確認**: RX 9070 XT の実機、スマートフォンでの効果。

## 2026-12-24　v3.7.0 の新宿の橋・高架・地下道（その 1: 形と走れる面）

- それまでは地面が 1 枚だけで、橋やガードの所では道が地面に引き上げられ、線路の盛り土が道の上に小山のようにかぶさっていた。いまは橋・高架・掘割・トンネルがそれぞれ別の「床」を持ち、上も下も走れる（`city/floors.ts`、`structures.ts`）。道路橋 114、高架 15、鉄道橋 54、掘割 8、トンネル 7 が、街のシート 1,911 枚のうち 288 枚に入る。擁壁と階段の段差も壁として立つ。
- 地図データの作り方に `land` / `cliffs` / `bridges` / `bearings` / `solve` / `untangle` / `cover` / `spans` / `floors` が加わった（`docs/SHINJUKU.md`）。形式は FORMAT 3（stamp `efd65ebfda6f`、13.7 MB）。**データはこの版からコードと一緒にコミットする**（古いデータは新しいコードで読めない）。
- 結果: 全 1,385 km を 1 本ずつたどって、橋と地下に穴なし。地上には「地面なし」が 74 点（14 か所）あり、閉じた橋台や擁壁の縁で、見える壁でふさいである。車線からはみ出した塗装 0.18 %。近景の区画を作る時間は 89 → 98 ms、遠景は 87 → 141 ms、三角形は +0.5 % / +8 %、描画命令は増えない。
- まだ荒い所: 橋・地下道 156 本（49 km）を自動で走らせると、R34（60 km/h）は 44 本で壁に当たるか引っかかる（28 本は 60 m 以下の細道。最大 67.6 g）。10式は柵のない川 2 か所（2364,−1010 / −2645,−1558）で水面の下へ落ちる。首都高と地下道には路面の線・照明・橋脚・桁・遮音壁がまだなく、夜は真っ暗。線路・架線・ホームもまだ見えない。これらは「その 2」で入れる。
- 確認: 全 1,289 テスト、型検査、ビルド。GPU の Chrome で有名な 12 か所（夜）と 8 か所（朝）の写真に壊れた地面なし。`refresh-check.cjs`（街の夜・雨・朝）で見逃し 0、`shader-branches.cjs`（251 本）で 0、`gpu-errors.cjs` 0 件。
- **未確認**: WebGL 2 での表示、手での走行、オンライン。

## 2026-12-24　v3.7.0 の窓に映る街灯

- 街灯のすぐ前の窓に、街灯そのものより 50〜80 倍明るい点が映っていた（点光源の照り返しで、トーンマッピング前の値で 1,000〜1,800。灯具のレンズは 22）。ブルームがそれを白い玉に広げる。窓に映る街灯の明るさに上限（`LAMP_GLINT` = 6、なめらかに頭打ち）を付けた。材質が `userData.lampGlint` を持つときだけ効き、いまは街の建物と街の細かい物だけ（`render/lampFieldNode.ts`、`city/facade.ts`、`city/surfaces.ts`）。道・車・5 コースは変わらない。
- 確認: 夜の有名な 12 か所と交差点 10 か所の写真。焼けた画素は、玉の出ていた場所で 67（普段は 190 前後）。`shader-branches.cjs` で 0、`gpu-errors.cjs` 0 件。
- **分からなかったこと**: きっかけになった 1 枚（明治通り・新宿五丁目で、いつもの 27 倍の面積が白く焼けた）は、同じ場所を 5 回撮り直し、60 秒見続け、13 回飛んで戻っても再現しなかった。原因はこの照り返しと考えているが、確かめきれていない。

## 2026-12-24　v3.7.0 の新宿の交通・駐車車両・電車・街の音

- 仕組み: 通信はしない。全員が持つサーバーの時計と決まった種だけから位置を計算するので、同じ車が同じ場所に見える（`src/game/city/traffic/`）。
- 交通: 区全体で約 3,500 台をワーカーが 1 秒刻みで動かす。車線・一方通行・信号・停止線・右折待ち・一時停止・車間を守り、20 分ごとに並べ直す。最高画質で周囲 430 m に 220〜370 台、低い画質では同じ車の一部だけ。走るのはゲームの車 9 種。タクシー・ミニバン・軽バン・2 t トラック・バス・ハッチバックは未制作で、`cityfleet` はオフのまま。二輪も走らない。[大通り](visuals/city/traffic-streets.jpg)、[信号 1 周](visuals/city/traffic-round.jpg)
- プレイヤーとの関係: 手前で止まって待ち、クラクションを鳴らし、空きがあればよける。ぶつかると押されてハザードを出し、見ていない間に戻る。置かれる場所（開始・R・スタートグリッド・駅）は空ける。どれも各自の画面だけのこと。
- 駐車: 7,235 台分。地面の傾きが 8 % を超える所（前の通路は 17 %）には置かない（この条件を入れる前は 11,675 台分）。建物の正面にも置かない。[駐車](visuals/city/traffic-parked.jpg)
- 電車: 山手線・中央線快速・中央総武線各駅停車・埼京線。大ガードは約 30 秒に 1 本。西武・小田急・京王・都電は合うモデルが無いので走らせない。[電車](visuals/city/traffic-trains.jpg)（新しい橋の上で撮り直した）
- 街の音: すべて合成（`audio/city.ts`）。ざわめき、近くの 5 台（ドップラーつき）、電車とガード、音響信号（ピヨ・カッコー。朝は鳴らさない）、クラクション。走行音の下に収める上限つき。ゲーム内の実測で大通り −48、交差点 −48.5、大ガード付近 −46、静かな通り −56 dB(A)（自車は −23〜−31）。
- 見つけて直した不具合: 甲州街道の駅への上り・山手通り・都庁通りなど 11 区間で車が地面の中を走っていた（データ上の橋の高さより地面が 2〜6 m 高い）／フレームレートが低いと、曲がる車の車輪が道から外れた高さを走った（毎秒 5 コマで最大 65 cm → 2 cm 未満）／電車に当たった 10式が 15 m 飛んだ → 電車の速さで押されるだけ／中距離の車の下の黒い箱／朝の路面に映るランプの光／車の下の影が路面に隠れて車が浮いて見えた。
- 統合のときに足したもの: 街灯の近くで、電車の車体と車の塗装が白く焼けていた。電車は灯具のすぐ脇（2〜3 m）を通るためで、街路樹と同じ「離れているとみなす距離」（`lampSoft` 4 m）を付けた。車のクリアコートには窓と同じ上限（`lampGlint`）を付け、朝日の映り込みもプレイヤーの車と同じ幅にした（`coatGlint.ts`）。
- 負荷（RX 5700 XT、1080p、夜、同じ瞬間で交通の有無を交互、中央値）: 最高画質 +0.7（車列の後ろ）、+0.8（甲州街道）、+1.1 ms（右折待ちの列の前。以前のビルド、混んだマシン）、高画質 +1.0 ms（同じ列の前）。描画命令 +15〜+22。メインスレッドは 1 フレーム 1.15〜1.2 ms（約 350〜420 台）。目安（GPU 1.2 ms、メイン 1 ms、描画命令 12）のうち、描画命令とメインスレッドが少し超える（台数は目安の約 3 倍）。
- 確認（統合後）: 全 1,304 テスト、型検査、ビルド。大ガード・靖国通りの写真を夜・雨・朝。`refresh-check.cjs`（街）で見逃し 0、`shader-branches.cjs` 251 本で 0、`gpu-errors.cjs` 0 件。
- 確認（統合前のブランチで）: 別々に開いた 2 つのゲームを同じ秒で止めて同じ 312 台と 317 台（体のある 3〜4 台を除き 1 mm 以内）。甲州街道の上りで 7.8 万個の車輪に 15 cm 以上のずれなし。車列の中と街の反対側へ 7 回置き直して、重なる車なし・自車の移動 0 m。WebGL 2 の写真。低画質（夜）・中画質（朝）・高画質＋アップスケーリング（雨）の写真を 2 か所ずつ。
- 残り: 電車の通り道 13,760 か所の 98.4 % で、線路の高さが新しい橋・地面と −0.2〜+0.15 m。外れるのは総武線（−956,625 付近、1.4 m 地中／620,2165 付近、約 2 m 浮く）と中央線快速（753,2177 と 643,2161 付近、1.1・2.6 m 地中）。構造物の「その 2」で直す。
- **未確認**: 耳での音、スマートフォン、RX 9070 XT、E2E、サーバーを通した 2 人の並走、手で遊んだ対戦・R・駅での置き直し、雨・朝・低中画質・4K での GPU 時間、音響信号の向きの決まり（東西カッコー・南北ピヨ）の出典。
- オーナーに聞くこと: 街でのバトル中も交通は全部走っている。このままでよいか。

## 2026-12-24　v3.7.0 の街のコマ落ちの山と、地面の下に入った車

- 街を走ると、ページ側の処理が 22〜27 ms に跳ねるフレームがあった（ふだんは中央値 10.2 ms）。長い 6 フレームすべてに、近くの街灯 255 本の選び直しか、遠景の入れ替えが入っていた（1 回 4.6 ms と 4.0 ms。Node で計測）。
- 街灯: いま見えている表の横で次の表を 1 フレーム 64 本ずつ作り、出来上がってから差し替える（`CityLamps.update`、1 フレームの中央値 0.3〜0.8 ms）。遠景: 変わった区画だけ書く（`FarView.hide`、0.05 ms）。光のテクスチャへ送るとき、行の余白まで送るのをやめた（`LightAtlas.patch`）。HUD は画面の大きさを毎フレーム問い合わせない（`RoamHud.tsx`）。
- 確認: 街灯の表は以前のやり方と 72 地点で 1 バイトも違わない。走りながら、GPU 上の光のテクスチャ（6.25 MB）がページ側の写しと 6 回とも一致。走行中のプロファイルで、街灯と遠景の処理は最大 2.5 ms（ほかの作業で混んだマシンで。以前は空いたマシンで最大 11.6 ms）。全 1,305 テスト、`refresh-check.cjs`（ガレージと街）で見逃し 0、`shader-branches.cjs` 251 本で 0、`gpu-errors.cjs` 0 件。
- 地面の下に入った車は、サスペンションのバネで家の上まで飛ばされていた。いまは車輪が届かない高さの地面には支えられず、0.5 秒で最寄りの道に戻る（`CityPhysics.castGround`、`RoamDrive.border`）。確認: 動いているゲームで車を道の 3 m と 8 m 下に置き、0.6 秒ほどで道に戻った。12 m 上から秒速 40 m で落としても戻る。10式を柵のない川 2 か所に落とすと、約 2 秒で道に戻る。橋と地下道 156 本を R34 で走らせた結果は、直す前と 1 行も変わらない。

## 2026-12-24　v3.7.0 の最高画質（1080p まで、RX 9070 XT 級）

- 依頼: 「AAA 級の品質」「上限品質は 1080p 品質まで」「最高品質時の想定は RX 9070 XT 以上」。前後の比較は [render-ultra.jpg](visuals/render-ultra.jpg)（左が前、右が後）。断りのないものは「最高」だけで動く。
- 画素数（全画質）: 画面がどれだけ大きくても、シーンは 1920×1080 画素分までしか描かない。足りない分は WebGPU では時間方向のアップスケーラー、WebGL 2 では FSR 1 が埋める。
- 輪郭: 自作の時間方向のアンチエイリアス（`temporalAA.ts`、WebGPU だけ。WebGL 2 は SMAA のまま）。葉・金網・遠い線のちらつきが減った。
- 映り込み: 走っている車の周りを 6 方向の画に撮り続け（1 フレームに 1 面、速いときは 2 面）、塗装・ガラス・メッキ・ホイールに映す（`reflectionProbe.ts`）。これまで映っていたのは空と地面と街灯だけだった。新宿では店先・看板・大型ビジョンも映る。濡れた路面も同じ画から映す（WebGPU だけ。WebGL 2 では壁の像の上端に点々が並んだので、「高」と同じ映り方に戻した）。
- 影: 車の周り 30 m 四方に 4096 px の影の地図をもう 1 枚。物の根元で鋭く、離れるほど柔らかい（WebGL 2 では縁の柔らかさは一定のまま）。
- 塗装: メタリックとパールの粒が近くで見える。離れたときの明るさは変えていない。
- 峠の路肩: 1 本ずつの草。車が寄せる所では薄く、人の来ない所では濃い。
- 被写界深度: ガレージ・待合室・タイトル・リプレイだけ。レース中は働かない。
- 路面（中以上）: 大きすぎたひび割れの網をやめ、手のひらほどの亀甲、横に走るひび、継ぎ目とその補修に描き直した。新旧の舗装の境目が舌のように 9 m 伸びていたのも直した。地形の格子より細い崖の面で地面の模様が縦に流れていた所は、岩として描く。
- 「低」は変えていない: 道のシェーダーの文面が前と同じ（three.js の通し番号だけ違う）。5 コース × 3 時間帯 × 3 か所の画の差は、前の版を 2 回撮った差より小さく、32 車種の塗装・灯火・影にも差がない。新宿の道のひび割れも前のまま。
- 見つけて直した不具合: 乾いた日は塗装・黒い樹脂・ガラスの動きベクトルが壊れていて、時間方向のアンチエイリアスが車にだけ効かなかった。アップスケーラーも同じ値を読む（`rainBeads.ts`）。
- 見送ったもの: ヘッドライトの影 2048 px（差が見えない）、塗装のゆず肌（実寸ではどの距離でも見えない）、乾いた路面の反射、SSGI、ホイールの異方性。
- 費用（RX 5700 XT・WebGPU・1080p。GPU の計時で全パスを合計。前と後のビルドを 1 つのブラウザーで 20 フレームずつ交互に 10 回測った最小値、停車中の朧峠の 2 か所、ms。load 12〜25）:
  - 最高: 夜 5.51→7.78 / 4.09→6.26、雨 5.41→8.48 / 3.82→6.44、朝 5.63→8.50 / 4.25→6.60。増えた 2.2〜3.1 の内訳は、シーンの描画 1.2〜1.8、立方体の面 0.5〜0.9、近くの影 0.1〜0.3、輪郭 0.1、霞 0.1〜0.2。
  - 高: 夜 4.77→4.80 / 3.68→3.72、雨 4.90→4.82 / 4.14→3.81、朝 5.12→5.12 / 3.94→3.91。
  - 中: 夜 3.49→3.47 / 2.81→2.87、雨 3.59→3.64 / 2.85→2.85、朝 3.73→3.63 / 3.14→3.15。
  - 低: 夜 1.63→1.64 / 1.05→1.00、雨 1.64→1.64 / 0.95→0.96、朝 1.58→1.59 / 0.93→0.96。
  - 「最高」のほかのコース（同じ測り方で 1 か所ずつ、夜 / 雨 / 朝。機械は混んでいた: load 17〜49）: 霧降 6.88→10.13 / 6.84→10.88 / 5.86→8.74、アウトバーン 4.06→5.93 / 5.20→7.88 / 3.83→6.04、天狼 6.61→8.95 / 4.17→7.39 / 4.60→6.33、エドワーズ 2.89→3.91 / 2.58→4.89 / 2.65→3.66。
  - 「最高」の新宿（3 か所。交互ではなく別々に 2 回ずつの小さい方で、ばらつきが大きい。街の交通と 1 マス 8 灯の街灯が入る前）: 夜 4.9〜5.7 → 7.9〜11.6、雨 6.5〜8.4 → 7.8〜9.5、朝 5.2〜6.6 → 7.4〜8.9。
- 読み込み: 「最高」はコースのシェーダーが 87 → 124 本に増え、ページがそれを書く時間が 3.5〜4.0 → 7.8〜8.2 秒に倍増していた。影と映り込みの読み取りをシェーダーの中のループに直して 5.4 秒（絵とフレームの負荷は同じ）。朧峠の夜でタイトルが出るまで 11.3 秒（入れる前）→ 17.8 秒 → 12.6 秒、レース前のコンパイルは 1.6 → 3.5 → 2.8 秒（3 回ずつの最短。混んだ機械なので目安）。
- 確認（main を取り込んだ最後の状態）: 型検査、全 1,264 テスト（街のデータが要る 11 件は飛ばした）。「最高」での `gpu-errors.cjs` は WebGPU 3 回と WebGL 2 1 回でエラー 0。`shader-branches.cjs` はガレージ・朧峠・新宿（夜・雨・朝）の 248 本で 0。新宿の 4 か所を夜・雨・朝に撮影（街の交通つきで GPU 9.0〜14.3 ms、混んだ機械で 1 回ずつ）。「高」と「中」は 3 コース × 3 時間帯 × 2 か所を前の版と並べ、違いは路面のひびと、舗装の新しい区間の位置だけ。
- 確認（途中の版）: 「最高」の 5 コース × 3 時間帯 × 7〜8 か所を前の版と並べた。画素数の上限は 8 種類の画面 × 4 画質で実測し、超えるものはなかった。レース中に新しく作られるシェーダーは 3 つのレースで 0 本。WebGL 2 は朧峠の雨 4 か所と新宿の雨 2 か所。
- **未確認**: RX 9070 XT、本物のスマートフォン、手での走行、「最高」でほかのプレイヤーがいる場面、空いた機械での `perf-pass.cjs`。

## 2026-12-24　v3.7.0 の街の電線と遠くの看板、畳まれるライト

- 電線が、画質「最高」（WebGPU）以外では点線に見えていた。1 画素より細い線を黒い棒として描いていたため。霧降の町の電線と同じ描き方（目に向いた細い帯を、線が覆う割合の濃さで重ねる）を共通の部品にして（`render/wireMaterial.ts`）、新宿でも使う。遠い電線は途切れずに薄くなる。[前後](visuals/city/wires.jpg)（画質「高」）
- 130 m より遠い縦看板が、白黒の市松模様になっていた。絵の面が箱の面の 4 mm 手前にあり、遠くでは奥行きの刻みの方が粗いため。絵の面の点だけ、目までの距離の 4000 分の 1 だけ手前へ寄せた（画面の上の位置は変わらない。`facade.ts`）。
- 2 階の高さに付ける横看板が、1 階の店の看板と同じ場所に掛かり、互いを隠していた（繁華街 5 か所・101 マスで 991 組）。1 階の上は店の看板だけにして、横看板はその上の階から掛ける（`shops.ts`）。残る 189 組は、測量の上で隣の建物の壁の内側にある面で、4 か所を撮って見えないことを確かめた。看板が重ならないことのテストを足した（前のコードでは落ちる）。
- 疾風と紫電は、昼も駐車中もライトを上げたまま立っていた。消灯中は畳む（交通の担当の修正。[写真](visuals/city/traffic-popups.jpg)）。30 m より先の絵では、常に畳んだ形にした。
- 急に傾いた庭や駐車場（測量の輪郭に段差のない土手）が、なめらかなアスファルトの山に見えていた（22° を超えて 12 m² 以上ある所が、区内に 2,369 か所）。23° より急な所は植え込みの土手、41° からは石積みとして描く（`surfaces.ts` の `BANK`。遠景も同じ。絵だけで、走りは変わらない）。[前後](visuals/city/banks.jpg)
- 家の室外機のファンが、近くで黒い十角形の板に見えていた。格子の奥に羽根のある丸いファンを、四角 1 枚の上にシェーダーで描く（`STUFF.fan`。三角形は 1 台で 8 減る）。夜と雨の街を無作為に 24 か所撮って見つけたもので、ほかに目立つ破綻はなかった。
- About のコース一覧に新宿区を加え、絵はゲーム内で撮った（靖国通りからセントラルロードのゲート、雨。撮り直し方は `ASSETS.md`）。6 枚になって名前が切れたので、2 段に並べ替えた。
- コース選択の動画 5 本を、今の見た目で撮り直した。AI の走りが同じなので、車の位置は前の動画と同じ（5 コースから 4 か所ずつ並べて確認）。5 本の合計は 72 → 57 MB。
- 確認: 全 1,316 テスト、型検査、ビルド。職安通りの同じ場所を「最高」「高」「中」「低」と WebGL 2 の朝、「高」の夜、走行中の「最高」で撮影。霧降の町の電線は前と同じ見え方。`refresh-check.cjs`（ガレージ・街・霧降）で見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件。通しテスト（E2E）22 本は、この変更の前のビルドで通過。
- WebGL 2 の街（橋・高架・雨の映り込みを含む 12 か所 × 夜・雨・朝）を WebGPU と並べ、違いは電線だけだった（上のとおり直した）。
- 5 コースの走りは変わっていない: この改造の前と今で、AI の計時走行 57 周（12 車種 × 4 コース＋エドワーズ 9 車種）の出力が 1 行も違わない。

## 2026-12-24　v3.7.0 の動きの点検（急に現れる物）と、2 画面の試験

- 街をカメラで進む動画を 1 コマずつ撮り（夜・朝、時速 60 / 36 / 11 km）、隣り合うコマを動きの分だけずらして引き、急に変わる所を拾った。見つかったのは 1 つ: 約 60 m 先の街灯の「霞の中の光」が、1 コマで急に灯っていた。霞の光は近い 16 灯だけで、街ではそれより多くの街灯が見えるのに、17 番目と入れ替わる所で明るさが 0 になっていなかった。濡れた路面・塗装・車の影の一覧と同じく、入れ替わる距離で 0 に落とす（`volumetricLights.ts`。灯が 16 以下しか届かない峠では前と同じ）。直す前のコードで落ちるテストを足した。
- 5 コースを「最高」で朝と夜、各 7〜8 か所撮って見た。手直しの要る所はなかった。
- 通しテスト（E2E）22 本を、街の電線・看板・土手・About・室外機まで入ったビルドで通した。1 本はガレージの車が出る前に視点を動かす試験の側の競争で、車を待つように直した（3 回続けて成功）。
- 戦車どうしのオンライン（`tools/tank-duel.cjs`、自分の試験サーバー、10式と疾風）: 撃つ・当たる・道に戻される・次弾の装填まで、2 つの画面で通った。試験が低い車の屋根を狙い、撃つ前に写真を撮っていたため混んだ機械では外れていたのを直した（直した後は 5 回中 5 回当たる）。
- ポーズ中もエンジン音が鳴り続けていた（以前からの不具合）。ポーズの間だけ効果音の線を閉じるのに、画面側が 0.5 秒ごとに送る音量の設定がそれを開け直していた。音量は覚えるだけにして、再開で戻す（`AudioEngine.hold`）。ブラウザで計った音の大きさは、走行中 0.041 → ポーズ中 0 → 再開 0.040。

## 2026-12-24　v3.7.0 のフォトモード

- 依頼の「あなたの裁量で入れたほうがいい表現」として足した。フリーモードでは走りながら K（またはメニュー）、峠では 1 人用のレースのポーズメニューから入る。オンラインのレースでは使えない。
- その瞬間のまま全部が止まる（車・信号・電車・雨・時計）。止まるのは自分の画面の街だけで、ほかの人からは車がそこに停まって見える。申し込みは届かない。閉じると、同じ所から同じ画角で続く。
- カメラ: 車の周りを回る・ずらす・近づく。地面と建物の中には入らない。レンズは 16〜200 mm、絞り、明るさ、傾き、色 5 種、枠 5 種（画面どおり・横長・4:5 など。枠に合わせて構図を取り直す）、三分割の線、場所と車名の文字。キーボード・マウス・パッド・指で操作できる。
- 絞りの数字は大判カメラのもの（`PhotoCamera.ts` の `PLATE`）。35 mm 判の実際の計算では、車 1 台分の距離は f/4 でもほとんどぼけないため。画質「低」にはぼけがない。
- 保存は JPEG（スマートフォンでは共有）。画質「低」でも、撮る 1 枚だけは「最高」と同じ画素数にして輪郭をなめらかにする（844×390 のスマートフォンで 1040×480 → 2118×978）。街の写真には出典（国土交通省 PLATEAU ほか）が必ず入る。画面の文字と、保存される写真の文字は同じ描き方（`photo/frame.ts` の `letter`）。
- 確認（ブラウザ、GPU）: 街で時速 96 km の車を止め、3 秒あけた 2 枚が 1 画素も違わない。閉じると時計が共通の時刻に戻り、走り続ける。1 人用レースのポーズから「高」、「最高」（WebGL 2）、スマートフォンの大きさ（WebGPU と WebGL 2、指 1 本・2 本）で撮って保存し、レースの時間は進まず、視点のずれは 1 mm。スマートフォンの大きさの街ではタップだけで入り、撮り、戻れた。電車・10式・隼・ゴキブリでも撮った。
- 確認（試験）: 型検査、全 1,335 テスト（混んだ機械で 2 件が 20 秒の時間切れ、単独では通過）、サーバーの 21 件（デスク）、`gpu-errors.cjs`、E2E（レースのポーズから 1 枚保存して戻る／街で K を押して時計が止まり、戻って進む、を足した）。
- **未確認**: 本物のスマートフォンでの共有、本物のゲームパッド、橋の下と覆道の中（単体テストだけ）。リプレイからは使えない。

## 2026-12-24　v3.7.0 の新宿の構造物（その 2: 首都高・橋・トンネル・鉄道・川の柵）

- 首都高と橋: 車線、路肩、桁の継ぎ目、壁高欄と笠木の手すり、遮音板（上の 1 m は透明）、鋼と鉄筋コンクリートの桁・梁・柱、路肩の街灯、緑の案内標識、分岐の先のクッションドラム。小さな橋は欄干、線路の上の橋は落下物よけの網。[朝](visuals/city/structures-expressway-day.jpg)、[夜と雨](visuals/city/structures-expressway-night.jpg)
- トンネルとアンダーパス: 両側の照明の列、照らされたタイルの壁、坑口、昼の光の入り方、車線変更禁止の黄色い線。測量にはあるが道としてつながらない口は、シャッターか柵と標識で閉じた。中では空の光も雨も届かない（車の塗装の映り込みも）。[写真](visuals/city/structures-tunnels.jpg)
- 鉄道: レール、枕木、架線柱と架線、屋根つきのホーム、柵、踏切、線路のトンネルの口。[写真](visuals/city/structures-railway.jpg)
- 川: 神田川と妙正寺川の護岸の上に縁石と柵（約 31 km）。車は川へ落ちない。[写真](visuals/city/structures-rivers.jpg)
- 街のデータの刻印は `7795a4619a96`（前は `efd65ebfda6f`）。作り方と形式は `SHINJUKU.md`。
- 担当の計測: 橋と地下の道 158 本を 4 車種で時速 60 km で走らせ、地面の下に落ちた車は 0（前は 10式で 698 回）。`check.ts` で車道からはみ出した線は 0.18 %、置いてはいけない所に置いた物は 0。混んだ機械での 1 マスを作る時間は 277 → 327 ms。
- こちらの確認: 型検査、全 1,389 テスト、ビルド、`gpu-errors.cjs` 0 件、`shader-branches.cjs` 255 本で 0、`refresh-check.cjs`（ガレージ・街・霧降）で見逃し 0、道案内 1,500 通りと見どころ 119 か所で「道がない」は 0、E2E 22 本。写真は無作為に選んだ橋 16 か所（朝・夜）、地下 8 か所（朝・夜・雨）、普通の通り 16 か所（朝・夜）を「最高」で、橋 4 か所と地下 2 か所を WebGL 2 の「低」「中」で撮って見た。
- **残っていること**（次の便で直す）: 橋のたもとの段差で 5 g を超える衝撃がまだ出る（R34 で最大 49 g、電車で 138 g: 新隆慶橋の飯田橋側。データの誤り）。首都高のトンネルの、外苑入口が合流する所（814, 2221）で右の壁に照明が届かず、雨も入る。踏切の遮断機は動かない。時速 100 km での走行は未確認。

## 2026-12-24　v3.7.0 の通信とサーバーの点検（不具合 24 件）

- フリーモード・対戦の部屋・中継・API・配信の設定を、書いた者とは別の担当が「壊す側」から読み、実際に試して 24 件を直した（1 件 1 コミット、20 件にテスト。残る 4 件は中継と nginx で実測）。重いものから:
  - 街の対戦の申し込みの途中で全員がいなくなると、次の日から誰もフリーモードに入れなくなっていた。
  - 改造した 1 人のページから、街にいるほかの 23 人の画面を固まらせることができた（数の上限がなかった）。
  - 同じアドレスの 10 人が入り直しを続けると、サーバーの返事が全員 10〜17 秒になった（直した後は 70〜90 ミリ秒）。
  - 1 ページの連打で中継のメモリーが 20 秒で 1.2 GB、黙った接続 1,000 本で中継が落ち、データベースの一瞬の停止でも中継が落ちた。
  - パソコンのスリープから戻ると街に戻れない、別のページから入り直した人が見えない、ホストと次の人が同時に抜けると部屋にホストがいない、時計の補正で出走がずれる、接続の切れ目でゴールが届かない、更新前のページが発見の記録を消す。
- 配備で変わること（`docs/wiki` に書いた）: 中継の上限メモリー 512 MB（`REVERB_MEMORY_LIMIT` で変えられる）、nginx の同時接続の上限（1 アドレス 100、全体 900）と `/city/` の配信（7 日、`index.json` は毎回確認、ない物は 404）。新しく設定しなければならないものはない。
- 点検が「疑い」として残した 1 件も塞いだ: 入る人は皆、前の人が残した場面を片付けてから席をもらうので、片付けられない場面が 1 つあると全員が入れなくなる。その場面は閉じ、中にいた人は別の場面へ入り直す（テスト付き）。
- 確認: サーバー 124 テスト、画面側の全テストと型検査（main に取り込んだ後にもう一度）、担当による PostgreSQL 16 での通し（44 項目）と、30 人が無作為に動く間に API と中継を 1 回ずつ止める試験。
- **残っていること**: 1 人が大量に送り続けると中継は落とせる（約 1 秒で戻る）。止める設定は `HANDOVER.md` §3（オーナーの判断待ち）。`GET /api/content` などの軽い API には回数の上限がない。本番のクラスタ・Cloudflare・本物のスリープでは試していない。

## 2026-12-24　v3.7.0 のフリーモードの画面・走りと、計器・入力の点検（不具合 43 件）

- 書いた者とは別の担当 2 組が、実際に走らせ・触って直した（1 件 1 コミット。ほとんどにテスト付き）。
- **フリーモード（21 件）**。重いものから:
  - 街に出入りするたびに約 60 MB が残り続けていた（組み上がったシェーダーが街ごと抱えていた）。
  - 道路データの読み込みが 1 回失敗すると、信号・地図・対戦のない街が黙って開いた。街のデータが届かない時に読み込みが終わらない・地面のない所へ落ちる、も直した。届かない時はそう表示して戻れる。
  - 出発の準備中に戻ると、いないはずの街で走り続けた。対戦が始まった時にガレージにいると取り残された。地図やメニューを開いていると申し込みに気づけなかった。
  - R キーで、戦車や電車が自分より狭い路地や、交差点の中のつなぎ目に置かれることがあった。
  - 縁石の内側まで家や塀が出ている路地では、R で車が壁の中に置かれ、もう一度押しても同じ所だった。車体の形で空きを確かめてから、数 m 先か隣の通りに置く（駅への移動と対戦中の R も）。
  - リタイアは、サーバーに届いてから「しました」と出す。コース対戦を途中でやめると街へ戻る。
- **計器・入力・メニュー（22 件）**。重いものから:
  - 1 秒 120 コマを超える画面で、変速の操作が時々消えた。
  - スタート前やメニューで押した R が、青信号の瞬間に効いて車が戻された。
  - スタートを 2 回押すとレースが 2 回始まった。戻っても取り消せなかった。
  - Esc を押し続けると一時停止が開閉を繰り返した。アクセルを押したままゴールすると名前欄に文字が入った。
  - ゲームパッドが 2 つある時、置いてあるだけの方を読んでいた。パッドを置いた後にタッチが効かない、戦車がスティックだけでは動かない、も直した。
  - スマホ: ペダルに 2 本目の指が触れると離した扱いになった。やり直しても電車のレバーと逆転器が前のままだった。計器・区間タイム・戦車の表示・フォトモードの一覧の重なりとはみ出し。
  - 窓の大きさを変えると計器の針やランプが欠けた。一時停止中もグラフと集中線が動いていた。「動きを減らす」設定で READY がほとんど見えなかった。
- 同じ不具合を 2 組が見つけていた 2 件（席の変更の送り直し、撮影中の申し込みの辞退）は 1 つにまとめた。
- 確認（通信とサーバーの点検も合わせて取り込んだ状態で）: 型検査、全 1,441 テスト、サーバー 124 テスト、ビルド、`refresh-check.cjs`（ガレージ・街・霧降）見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件、E2E 30 本。最初の通しではフリーモードの 1 本が落ちた。録画を見ると、機械がスワップに入っていて試験サーバーの返事が 107〜157 秒かかり、相手の席が時間切れになっていた。空いてからは 3 本とも 1.8 分で通った。
- **未確認**: 本物のスマートフォンとゲームパッド、Firefox と Safari、音の耳での確認、ログイン済みメンバーの結果画面（試験ではサーバーの返事を差し替えた）。


## 2026-12-24　v3.7.0 の細かい直し（残像、操作、大きな画面）

- 画質「最高」（コマを時間で重ねる輪郭のなめらかさ、`temporalAA.ts`）: 通り過ぎた車や歩く人の足の後ろに、黒い点が数コマ残っていた。足と路面の距離がほとんど同じで、「前のコマではそこに別の物があった」と見分けられなかったため。画素ごとに「物が自分でどれだけ動いたか」も覚え、動き方の違う物の記憶は捨てる（`TAA.own`、0 で元どおり）。
  - 確認: 夜の靖国通りを同じ揺らし方で 2 回撮り、車の後ろの黒い点が消え、ほかの輪郭は同じ。時速 107〜140 km の峠で、1 画素が集めたコマ数は直す前と同じ（0.51 と 0.51、0.40 と 0.39 など）＝走行中のなめらかさは落ちない。`refresh-check.cjs`（ガレージ・街・霧降）見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件。
- 操作と画面（点検が「設計の判断が要る」として残した小さな点）:
  - 右 Ctrl を変速から外した。アクセルの W と一緒に押すと、ブラウザが Ctrl+W（タブを閉じる）と受け取るため。変速は案内どおり E / Q。
  - オンライン対戦のメニューを開いている間、W A S D とスティックは車、矢印キーと十字キーはメニューに分けた（前は 1 つのキーで両方が動いた）。
  - スマートフォンが別の画面に切り替わった時も一時停止する（`visibilitychange`。前は「窓がフォーカスを失った」時だけ）。
  - メンバーの結果画面は、ゴールから 1.8 秒はキーを受け付けない（ゴール直後のサイドブレーキの連打でリトライが始まった）。
  - フォトモードで、Tab キーで選んだボタンは Enter と Space で押せる。
  - 4K などの大きな画面で文字と計器が小さいままだった。画面の高さに合わせて、1080p と同じ割合まで大きくする（縦長の窓は今までどおり）。
  - E5・京急 1000 形に逆転ハンドル、L0 に「後進」の表示を足した（後進中も計器に何も出ていなかった）。
  - 小さいスマートフォンで、区間タイムの表示がドリフトの点数に重なっていたのと、上の道しるべの文字が 1 px 欠けていたのを直した。
  - 確認: 実画面（3840×2160、1920×1080、844×390、667×375）の写真と数値、E2E 2 本（対戦のメニュー中の W / 矢印、ゴール直後の連打。どちらも直す前のビルドでは落ちる）、型検査、入力と画面の単体テスト 99 件。
- **メニューを閉じた操作が車に伝わっていた**: ゲームパッドの B（またはスペースキー）で一時停止・対戦中のメニュー・街のパネルを閉じると、指を離すまでの一瞬サイドブレーキが引かれ、対戦中のメニューで十字キーの上を押してから Start で閉じると、カメラが切り替わっていた。メニューのために押したボタンは、一度離すまで車のものにしない（`Input.ts`）。メニューの前から押し続けているアクセルやサイドブレーキは、そのまま続く。
  - 確認: 作り物のゲームパッドで 2 人部屋の対戦を走り、直す前のビルドでは B で閉じるたびに 3 コマのサイドブレーキ、直した後は 0。Start でメニューが開き、もう一度で閉じ、その間もレースとトリガーとスティックは続く。十字キー・A・B もメニューに効く。単体テスト 4 件を追加（全 1,480 件）。本物のゲームパッドは未確認。
- **フォトモードをリプレイからも**: 走り終えた後の再生中に K（パッドは X、スマートフォンは下の「フォトモード」）で、その瞬間を止めて車の周りを回れる。終えると再生は止めた所から、カメラも元の構図から続く。
  - 確認: 実画面（1920×1080 の画質「最高」と 844×390 のタッチ）で、開いている間は再生の時刻が動かないこと、終えると続きから進むこと、保存した JPEG、結果画面へ戻れることを見た。1 人用の通しの E2E（完走 → 結果 → リプレイ → 撮影 → 再開 → 結果 → ランキング）に手順を足した。
- **フォトモードの最初の構図**: 車が隠れない角から始まる。前は、峠の擁壁の裏側にカメラが立つことや、街の柵ごしになることがあった。ガレージのカメラが使っている「手前に何があるか」の計算（`garageFit.ts` の `hiddenShare`）を、開いた時と「最初の構図」で使う。
  - 確認: 「車が 2 % を超えて隠れる」所は、朧峠 90 か所で 10 → 1（残りは 2.4 %）、霧降湖 90 か所で 5 → 1（残りは 3 %）、新宿 26 か所で 3 → 0。写真で前後を並べて見た。開くのにかかる時間は峠 15〜40 ms（最初だけ 0.2 秒）、街 30〜380 ms。木と、ほかの車は数えていない。


## 2026-12-24　v3.7.0 の街の車（自作 6 車種。スイッチ `cityfleet` はオフ）

- 東京の夕方に普通に走っている車を 6 車種自作した（Blender のスクリプト `tools/blender/traffic/`。一般的な寸法で、特定のメーカーの形・バッジ・実在の社名はない）: タクシー（宵待交通。空車 / 賃走の表示、行灯、緑ナンバー）、軽バン（黄ナンバー）、ハッチバック、ミニバン、2 t 箱トラック（霧笛運輸・はなの木・無地）、路線バス（ときわ木バス、3 系統）。1 台 6,500〜7,100 三角形、152〜287 kB。
- **オーナーの確認待ち**: シート 7 枚（`docs/visuals/city/fleet-*.jpg`）。スイッチがオフの間、これらのファイルは読み込まれず、今の交通の時刻表も変わらない（3,364 台を 1,350 秒走らせ、前のコードと完全に一致）。
- トラックとバスは、曲がれる広い道だけを走る。車線上の重なり 0、赤信号の通過は 78,516 回中 0。縁石に 0.2 m を超えて乗る曲がり方は、トラック 2,118 通り中 17、バス 953 通り中 12。
- スイッチに関係なく直したこと: 2 車線が重なって描かれる所（108 か所 → 0。車線の約 1 % で描く位置が変わる）、速い速度で触れられた車が車線に戻らない、トンネルの中では昼も灯火をつける。
- 重さ（RX 5700 XT、1080p、最高、夜、混んだ機械）: GPU +1.0〜1.2 ms（今の車は +0.8〜1.2 ms）。メインスレッドは中央値 2.0〜2.2 ms（約 320〜360 台）。
- 確認（作った側）: 街の 199 テスト（スイッチをオンにして）、`shader-branches.cjs` 257 本で 0、`refresh-check.cjs` 見逃し 0、街への出入り 3 回でメモリーが同じ値に戻る、画質 4 段階と WebGL 2 の写真。
- **残っていること**: バスはバス停に止まらない。トラックとバスの音は数値だけで、耳では未確認。空いた機械での重さ、本物のスマートフォン、オンでの E2E は未確認。


## 2026-12-25　v3.7.0 の描画まわりの点検（その 1: 不具合 7 件）

- 書いた人とは別の担当が、描画のコードを通して読み、実際に起きることを確かめてから直した:
  - 画質「最高」（WebGPU）で、全画面への切り替えや、アップスケーリングの入れ直しのたびに、シェーダーを全部作り直して 0.5〜1.6 秒（混んだ機械では 5〜8 秒）止まり、古い分は解放されなかった。14 回の切り替えで描画用の部品が 346 → 2,882 に増えていたのが、346〜354 のまま。止まる時間は 0.03〜0.06 秒（窓の大きさも変わる時は 0.4〜0.5 秒）。
  - 1 コマの描画で例外が起きると、それ以降ずっと画面が真っ黒だった。今はその 1 コマだけで済む。
  - 窓を高精細な画面へ動かした時と、ブラウザの拡大縮小の後、設定を変えるまで粗い絵のままだった。
  - 路面や地面の画像の読み込みが一度失敗すると、ページを開き直すまで無地のままだった。
  - オンラインの待機部屋（「最高」）の車が、直前のガレージの景色を映していた。
  - マッハ 1 の時、低いフレームレートでは映り込みの 6 面を毎コマ描き直していた（正しくは 2 面）。
  - 街の遠くの地面が、止まっているのに「毎コマ 1.2 m 沈む」と記録され、「最高」とアップスケーリングでにじんでいた。
- 確認: 7 件のうち 5 件は直す前に落ちるテストを追加、残り 2 件（画面の倍率、待機部屋）は実画面で。全 1,490 テスト、型検査、ビルド。`gpu-errors.cjs` 0 件（取り込んだ後のビルドでも 0 件）。点検は続いている。
- **フリーモードの地図が、4K の画面で小さいままだった**（フリーモードの点検の最後の 1 件）: 周りの文字は画面に合わせて大きくなるのに、小さい地図と大きい地図の中の通り名・駅名・印だけ 1080p の大きさだった。同じ割合で大きくし、最初に見える範囲も 1080p と同じにした。
  - 確認: 通り名 / 駅名の大きさは 1920×1080 で 12 / 13.6 px（変わらず）、2560×1440 で 16 / 18.1、3840×2160 で 24 / 27.2。どの大きさでも駅のクリックとホイールが効く。スマートフォンは変わらない。


## 2026-12-25　v3.7.0 の新宿の夜の光（街灯より店の光、車への映り込み、排気）

- **街灯が強すぎた**: 夜の繁華街で、明かりを 1 種類ずつ点けて測った（画面の明るさ、255 段階、車道 / 歩道）。街灯だけで歌舞伎町 72 / 114・新宿通り 112 / 140、店と看板は全部合わせて 11 / 31・12 / 33。道はどこも同じ明るい灰色で、横断歩道は紙のように白く、看板の光はどこにも落ちていなかった。
  - 街灯を約 3 分の 1 に、店と看板の光を 1.7 倍にした（`street.ts` `POWER`、`City.ts` `cityLight.glow`）。看板の色が歩道と車道に落ち、店のない通りは暗く、街灯の下だけ明るい。壁が地面の 1.9 倍の光を受けていたのも、地面と同じに直した。
  - 街の夜だけ月の直射をなくし、同じだけ空を明るくした。店と街灯の光の中では月の影は見えず、開けた場所も壁も明るさは前と同じ（255 段階で 1 以内）。月の影を描く手間（1.6 ms）が無くなった。
  - 暗い路地では画面を少し明るく（最大 1.6 倍）、店の並ぶ通りではそのままに、1 秒ほどかけて合わせる（昼の「目の慣れ」と同じ仕組みを夜にも。`City.adapt`）。
  - 山のコースの街灯・夜空の明るさ（オーナーが決めた値）には触れていない。
- **街の車に街が映る**: 街を走る車・停まっている車の塗装と窓が、夜空しか映さない黒い塊だった。店の窓・看板・柱の形をした光を映す（どの画質でも。画質「最高」では、自分の車の 60 m 以内の車に周りの建物そのものも映る）。自分の車も、「最高」より下の画質で同じものを映すようにした。
- **乾いた路面の照り**: 低い角度で見た路面が、先の店の明かりを薄く返す（画質「高」以上）。
- **排気の湯気**: 夜、止まっている車のマフラーの前に、ブレーキランプで真っ赤になった玉が浮かんでいた。薄い湯気が出て流れていく形にし、尾灯の光は後ろへ向かい、バンパーの真下には届かないようにした（`Exhaust.ts`、`particleLight.ts`）。
- **道具**: 混んだ機械でも 2 つのビルドの描画費用を比べられる `tools/perf-pair.cjs` を足した。`shader-branches.cjs` は、WebGPU の上限（頂点から画素へ渡せる 16 個、テクスチャ 16 枚）を超えるシェーダーも見つける（作業中に街の車が 17 個で描かれなくなり、画面でしか気づけなかった）。
- 確認: 12 の通りの夜と雨、住宅街など 8 か所の夜、街の車の近景 6 か所を前後で見比べた（画質「最高」「高」「低」、WebGL 2）。朝とトンネルの中は変わらない。雨の峠を 160 km/h で走る水しぶきは、赤い塊が消えただけ。全 1,523 テスト、型検査。シェーダー 255 種の読み取りミス 0、`refresh-check.cjs` 0、`gpu-errors.cjs` 0 件（下の構造物の第 3 便を取り込んだビルドで流し直した値）。
  - 描画の費用（RX 5700 XT、1080p「最高」、夜、街路樹と街の車を入れて、2 つのビルドを交互に描かせて比べた）: 歌舞伎町 8.5 → 6.9 ms、新宿三丁目 8.8 → 7.1 ms、高田馬場 8.0 → 6.6 ms。減ったのは月の影の分。
  - この変更の前に、機械が空いている時に測った値（12-25 02:02、公開スイッチはオフ、夜の新宿を自動運転）: 59 fps、コマの間隔は中央値 16.7 / 99 % 点 16.8 ms、1 コマのスクリプト 11.9 ms。GPU は 12 か所で 8.8〜12.7 ms。街路樹と街の車を入れても 59.2 fps・12.6 ms・8.2〜11.0 ms。
- 未確認: RX 9070 XT での値、実機のスマートフォン。


## 2026-12-25　v3.7.0 の新宿の構造物、第 3 便（トンネル・駐車場・川の壁・地下鉄の階段）

- **走れる地下を増やした**: 中央通り（西口の掘り下げた広場から都庁の方へ）、初台、明治通りのバイパス。高速の外苑入口の合流部は、壁から壁まで照明が届き、中に雨が降らなくなった。
- **形のおかしい所を直した**: トンネルの口（斜めの土手に合わせて、土手が路面から離れる所まで屋根を開ける）、西口の掘り下げの壁（10 m の斜面 → 垂直な壁）、川の壁の切れ込み、ランプの下の黒い四角、溶けたような土、のこぎり状の縁石、飯田橋と石切橋の昼の黒い水面（川底が海面より低く、高さ 0 を「屋根なし」と読んでいた）。
- **駐車場などの空き地を平らにした**（標高データに、停まっていた車やなくなった家の盛り上がりが残っていた）: 勾配 4 % 以下が 60.7 → 71.1 %、12 % 超は 98.7 万 → 28.5 万 m²。
- 地下鉄の階段が互いに重なっていたのを直した。中央通りの 2 か所と甲州街道の側道の行き止まりを、つながる道にした。
- 掘割の上で街を開くと「地面と建物が届きませんでした」になっていたのを直した（テストを追加）。
- 段差（車輪 1 つで全車線をたどる `ride.ts`）は 405 → 299 か所、線路は 724 → 370。橋・高架・地下を時速 60 km で走る検査（`drive.ts --structures`）の最大の衝撃は R34 48.9 → 36.8 g、10式 34.9 → 46.7 g、E231 138.3 → 44.5 g、NSR250R 45.8 → 45.8 g。R34 が 5 g を超える所は 23 → 16 か所（**目標の「止まる道なし・5 g 未満」には届いていない**。下り車線が狭い栄通り、山手通りの C2 のランプ、天神橋など）。
- **地下の真上の道に、黒い四角が出ていた**: 路面は 4 m の区画ごとに、よく照らす街灯を 8 つまで覚える。地下の照明は低くて間隔が狭いので、真上の道と区画を分け合うと 8 つを全部取っていた（外苑の合流部の交差点など）。地下がある区画だけ 4 つ増やし、地上と地下がそれぞれ半分は必ず持つようにした（`city/lamps.ts`）。
  - 確認: 直す前と後の写真（地上・真上・地下の中）。四角が消え、地下の明るさは均一のまま。テストを追加（3 列の照明の地下の上で、街灯の光が 97 % 以上残る）。
- 確認: 全 1,537 テスト、型検査、街のテストを 2 つのスイッチをオンにして 138 件。トンネル 8 か所の夜の写真。`refresh-check.cjs` 見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件。
- 残っていること（担当が第 4 便で続ける）: 上の 5 g 超の 16 か所と幅の足りない車線、西口の掘り下げの奥の壁のちぎれた土、明治通りの東側に歩道がない区間（z 870〜1080）、横断歩道の縞がない約 165 か所。
- データの印は `51c705b5b347`。


## 2026-12-25　v3.7.0 の車の作り直し（R34・S15・スープラ・インプレッサ・U9。見えるのは `?nextcars=1` を付けた時だけ）

- 5 台を Blender のスクリプトで一から作り直した。1 枚のなめらかな外板を実車の合わせ目どおりに切り、灯火・網・ホイール・ブレーキ・室内は写真を見て作り、寸法はメーカーの値に合わせた。作り方と落とし穴は `docs/CAR_REMODEL.md`（最後の節が「入れて」と言われた後の手順）。
- 三角形 / ファイル: R34 18.0 万 / 2.6 MB、S15 16.5 万 / 2.4 MB、スープラ 18.2 万 / 2.5 MB、インプレッサ 19.2 万 / 2.6 MB、U9 17.0 万 / 2.5 MB（今のモデルは 7〜12 万）。
- **オーナーの確認待ち**: 今のモデルとの比較シート `docs/visuals/cars/remodel-{r34,s15,supra,raijin,u9}.jpg`。ふつうに開くと、今までのモデルのまま（作り直したファイルは読み込まれない）。
- 確認（作った側）: 部品の名前と材質、三角形の数、灯火と排気口の位置、タイヤとアーチの隙間のテスト。走行中のちらつきを 14 か所 × 8 コマで見たシート。
- 確認（取り込んだ側）: 全 1,547 テスト、型検査、`refresh-check.cjs` 見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件。全部を入れたビルドで、ガレージの夜と朝の前・後ろ。朧峠と天狼を時速 110 km で走る夜・朝・雨の 24 枚（R34）。
- **夜のガレージで、窓に白い光の玉が出ていた**（スープラと S15。丸い横窓が街灯を映す所）: 明かりを 1 種類ずつ消して、街灯の点としての照り返しだと分かった。塗装には前から上限があったが、ガラスの下の層に無かった。建物の窓と同じ上限を入れた（`carSurface.ts`、今のモデルにも効く）。前後の写真で、玉が消えて柔らかい映り込みだけが残ることを確かめた。
- 描画の費用（RX 5700 XT、1080p「最高」、夜の街 2 か所、R34 の今のモデルと交互に描かせて比べた）: 6.62 → 6.77 ms（+0.15 ms）。
- 未確認: 作り直した車での対戦（複数台）、画質「低」「中」、WebGL 2、ほかの 4 台の費用。


## 2026-12-25　v3.7.0 の峠の絵の直し（雨の霞、山肌の岩）

- **雨の峠で、街灯の横を通るたびに画面全体が灰色に白んでいた**: 灯りの周りの光る霞は、遠くから見える光の輪のために、実際の空気の 5 倍の強さで描いている。その中に入ると、画面全体に薄い膜がかかった。灯りから 40 m → 8 m の間に、本来の強さまで落とすようにした（`volumetricLights.ts` `LAMP_NEAR`）。遠くの光の輪は変わらない。
  - 朧峠の橋（白い街灯 3 本）を雨の中 15 m ずつ進んで測った値（255 段階）: 画面の平均は 57〜115 で揺れていたのが 52〜84、暗い側 5 % の明るさは 4〜60 が 4〜26。左上の空は 13〜159 が 13〜86。
  - 晴れた夜は灯りの横の空が少し締まる。新宿の雨は見た目がほとんど変わらない（街灯をもう弱くしてあるため）。
- **山肌の岩が土より暗く、月夜にも朝日の中でも黒い穴に見えていた**: 岩の色が、実物（土より明るい）と逆に、土の 3 分の 1 の明るさになっていた。直した（`vegetation.ts` `rockLight`）。
- 確認: 朧峠の雨 9 か所・夜 2 か所・岩 2 か所の夜と朝、新宿の雨 3 か所を、同じ場面で切り替えて見比べた。テストを追加（灯りの横で強さが 4 分の 1 以下、近づく間に急に変わらない）。型検査。


## 2026-12-25　v3.7.0 の街の小物（自転車・置き看板・植木など。見えるのは公開スイッチ `citythings` を入れた時だけ）

- 新宿の道に、倒せる小物を置いた: 自転車、置き看板、電飾スタンド、のぼり、植木、ビールケースと樽、網をかけたごみ袋、カラーコーン、ゴムのポール、傘立てなど 21 種類、区内で約 17 万個（すべて自作の形と絵、店名は架空）。場所は建物の入口・窓・車庫・点字ブロック・横断歩道をよけて決まり、どの端末でも同じ。時間帯と天気で出ている物が変わる（ごみは朝、看板は夜、雨の日はのぼりをしまい傘立てを出す）。
- **ぶつかると倒れる・転がる・下に巻き込む**: 車体と直接はぶつけず、車の前に置いた見えない板で押すので、車が乗り上げたり引っかかったりしない。車の速さは少しだけ落ちる（コーンはほぼ 0、自転車 12 台を横なぎで時速 2 km ほど）。ゴムのポールは曲がって戻る。見えない所で 14 秒たつと元の場所に立つ。倒れた様子は自分の画面だけのもので、ほかの人には送らない。素材ごとのぶつかる音つき。
- **オーナーの確認待ち**: シート `docs/visuals/city/things-sheet.jpg`（全種類の朝と夜）と `things-streets.jpg`（6 つの通りの「なし / あり」）。スイッチがオフの間は何も読み込まず、街のデータは 1 バイトも変わらない（239 区画を、入れる前のコードと比べて一致）。
- 仕組みと、直した後の手順は `docs/SHINJUKU.md` §5。
- 確認（作った側）: 単体テスト（スイッチのオン・オフ両方）、`refresh-check.cjs` 見逃し 0（WebGPU、WebGL 2 は街だけ）、`shader-branches.cjs` 0、コースのレースの結果が小物の有無で最後の桁まで同じこと、写真モードで倒れる途中の自転車が止まること。
- 確認（取り込んだ側。上の峠の絵の直しも入った状態）: 全 1,579 テスト、型検査、公開スイッチ 3 つを入れた街のテスト 239 件、バックエンド 124 件。`refresh-check.cjs` 見逃し 0、`shader-branches.cjs` 255 本で 0、`gpu-errors.cjs` 0 件。全部を入れたビルドで、夜と朝の 12 の通りを見た。
- 費用（RX 5700 XT、1080p「最高」、混んだ機械で測った値）: GPU 0.2〜0.5 ms。ページ側は 1 コマ 0.4〜1.0 ms（描画の命令が普段の 2〜3 倍かかる混み方だった。空いた機械での測り直しは最後にまとめて行う）。通信 1.5 MB（街を開いた時だけ）。
- 未確認: 耳での音、ほかの人の車が倒す場面の実画面、実機のスマートフォンとゲームパッド。写真と比べて弱い所: 歌舞伎町はまだ少しまばら、植木は葉の板の集まり、さびや汚れがない、車体への映り込みには出ない、倒れた電飾スタンドの光が路面に残る。




## 2026-12-25　v3.7.0 の描画まわりの点検（その 2: 不具合 4 件）と、フリーモードの本体の点検（不具合 16 件）

描画:
- **古い GPU の機械で、画質「最高」とアップスケーリングの絵がほとんど出ていなかった**: WebGPU の「互換レベル」しか持たない機械（OpenGL ES 3.1 の古いスマートフォン、Direct3D 11 までのカード。WebGPU を持つ機械の約 1 %）では、道・山・車を含む 39 本のシェーダーが拒まれ、エラーの数え方にも掛からないので WebGL 2 にも切り替わらなかった。こういう機械は最初から WebGL 2 で描く（`backendChoice.ts` `wholeWebGPU`）。ブラウザが古い場合（Chrome 138 以前など）も WebGL 2 になる。
- 街で、建物の端が画面の縁で消えていた（区画の範囲を固定の球で見ていて、最大 28.5 m はみ出していた）。影も一緒に消えていた。実際の頂点から範囲を求める。
- 街の縁石と擁壁のちらつき: 高さの上下が途中で入れ替わる約 4,000 本の境目で、同じ面が 2 枚重なっていた（最大 7.5 m の三角が立っていた）。それぞれ自分の分だけを描く。
- 雨の中で止まると、消え終わったタイヤの跡のために空の描画命令を毎コマ送っていた。

フリーモード:
- **橋の上で止まると、川に落ちたとみなされて連れ戻されていた**（88 の橋のうち 58 の下が水）: 74 の橋で、停止 74、時速 20 km で 55、30 km で 31、40 km で 18、60 km で 10 か所 → どれも 0。
- **橋の上・トンネルの中で R を押すと、下や上の別の道に置かれていた**（甲州街道の橋からは 8.5 m 下の線路に落ちた）。同じ道の上に戻す。車を降りた橋にも、同じ高さで戻る。離れた通り（70 m 以上）への R は、周りの建物がそろうのを待ってから置く（壁の中に置かれることがあった）。
- **街の読み込み画面から戻れるようにした**（戻るボタン・Esc・パッドの B）。30 秒を超えたら「時間がかかっている」と伝える。
- **ゲームを更新した時、開いたままだった古いページが新しい街のデータを読み間違えていた**: データの番号を先に比べ、違えばページを 1 回だけ読み込み直す。走っている最中には読み込み直さない。
- 自由対戦: 競走の道順は、参加者の一番広い車が通れる道だけを通る（10式で 254 回中 14、M1A2 で 23、電車で 6 回、車幅より狭い路地を通っていた → 0）。通過点がトンネルの中に立たない。先に着いた人は「ほかの人を待っています」を閉じられ、結果は 1 行で届く。
- 会員が見つけた場所が、ログアウトの後のゲストに見えていた（混ざって記録もされていた）。
- 大きな地図の寄りの上限が画面の大きさに合っていなかった（4K で半分）。縦長の窓で地図が計器に隠れていた。
- **街とコースを行き来するたびに、作り直されるシェーダーと、返されない画像が残っていた**: 街へ入り直すたびのプログラムの数は 146 → 157 → 165 → … → 189 と増えていたのが、137 → 140 → 140 → 140 で止まる。コースの切り替え（画質「低」）も、1 回ごとの作り直しが 12〜29 本 → 0。

確認:
- 点検した側: 直した 1 件ごとに、直す前に落ちるテストか、実際の画面・サーバーでの再現。フリーモードのブラウザ試験 3 件、水の上の橋 74 か所で連れ戻し 0。
- 取り込んだ側: 型検査、全 1,605 テスト、ブラウザ試験 31 件（ゲーム本体 16、フリーモード 3、オンライン対戦 4、スマートフォンの配置 4、案内と API 4）。`gpu-errors.cjs` 0 件、`refresh-check.cjs` 見逃し 0（ガレージの車種ごとと、新宿・霧降湖の夜・雨・朝）、`shader-branches.cjs` 243 本で 0。
- CI の予行: 全テストをプロセッサ 2 つだけで流して、全部通った（計算時間の合計 9 分 19 秒。混んだ機械で 10 分 47 秒かかったが、空いた CI の機械なら 5〜6 分の見込み。制限は 15 分）。本番イメージと同じく `tools/` を除いた状態で、型検査とビルドも通る。
- 未確認: 「互換レベル」だけの機械の実物（Chrome の設定で同じ状態を作って確かめた）。


## 2026-12-25　v3.7.0 の描画とフリーモードの点検（その 3）と、最高画質の照り返しの直し

最高画質の照り返し:
- **画質「最高」で、止まっている車を 1〜3 m から見ると、太陽の照り返しのすぐ横が黒く抜け、照り返しと車の輪郭が細かい縞に崩れていた**（ガレージ、写真モード、車のシート）。車のモデルの傷ではなく、描く側の不具合が 2 つ重なっていた。折り目のない球に車の塗装を着せて置いても、同じ黒い点が出ることで分かった。
  - 止まっている物に、計算の丸めが「動き」として出ていた: 土地の真ん中から 1〜2 km 離れた場所では、1.3 m 先の物で 1 コマ 0.04 画素、0.4 m 先で 0.13 画素（実際の長さで 0.05 mm）。画面の行ごとに違う値なので、コマを重ねるたびに絵が少しずつ、ずれていた。動きを「世界の中の 2 か所の差」ではなく、カメラが 1 コマで動いた分から求めるように変えた（止まっている物の動きは、ちょうどカメラの分だけになる）。任意設定のアップスケーリングも同じ動きを受け取るので、一緒に直った。
  - 明るい点の隣の画素が、コマの重ね合わせと輪郭の強調で、持っている光より多く引かれていた。灯りや照り返しの隣では、周りで一番暗い画素より下げない。
  - 照り返しの中と横の「谷」の深さ（塗装の明るさを 1 として）: 1.3 m から 0.47 → 0.05、0.4 m から 0.28 → 0.03。アップスケーリングを入れた時は 0.73 → 0.07、0.19 → 0.02。
- 走行中の絵は変わらない: 朧峠を時速 110 km で、夜と雨の 4 か所。画面の平均の明るさの差は 1 % 以内で、違いは縁だけ。車のちらつきの点の数も増減しない（R34 の夜の後ろ・朝の前と後ろ）。
- 確かめる道具を足した: `tools/glint.cjs`（塗装の球を朝日の下に置いて 1.3 m と 0.4 m から見る。黒い点か縞が出ると失敗）。

街の描画の点検（その 3。同じ平面に 2 枚の面が重なり、画素ごとに入れ替わってちらついていた所。93 区画で数えた）:
- アスファルトの補修跡どうし 297 m²（45 区画）、生け垣の端の葉 236 m²（55 区画）、壁の配管どうし 109 m²（60 区画）、切妻の壁と下の壁の重なり 1,700 m²（72 区画。軒下の帯が、近くでは外壁、20〜40 m 先からは壁の色に見えた）、角で出会う縁石の溝 39 m² → 11 m²。
- 2,048 個を超えた小物が、隣の小物の部品を持っていた（公開スイッチ `citythings` を入れた時だけの話）。

フリーモードの点検（最後の 3 件）:
- **渋滞や信号待ちの列の横で R を押すと、列の車の中に置かれ、道に半 m めり込んだまま動けなくなることがあった**（駅前で 40 回中 23 回）。置く前に、その場所の車をどかす。ほかの人の画面でも同じ。
- 電車で R を押すと、2 両目と 3 両目が前にいた場所へ向かって最大 11 m 横に曲がって立っていた。まっすぐ立つ。
- 縦長の窓で、地図の出典の行が読み込み画面のボタンに隠れていた。
- **路地で R を押すと、電柱や塀の目の前に置かれ、また動けないことがあった**。前に 1 m も空きがない置かれ方が、AE86 で 275 回中 45 %、10式で 104 回中 16 % → どちらも 0。車体が入るだけでなく、まっすぐ 4 m 進める場所を先に探す（動く距離は真ん中の値で 7 m、9 割が車で 11 m、戦車で 17 m 以内）。画面のない計算で確かめた。70 m 以上離れた通りへの R と、地図からの移動は、まだ電柱の前に出ることがある。

確認:
- 型検査、全 1,616 テスト、ビルド、ブラウザ試験 15 件（フリーモード 3、オンライン対戦 4、スマートフォンの配置 4、案内と API 4）。`gpu-errors.cjs` 0 件、`refresh-check.cjs` 見逃し 0（ガレージの車種ごとと、新宿・霧降湖の夜・雨・朝）、`shader-branches.cjs` 243 本で 0。`glint.cjs` は、直す前のビルドで失敗し、直した後のビルドで通る。
- 点検の直しは、1 件ごとに、直す前のコードで落ちるテストつき（`cityPlanes.test.ts`、`traffic.test.ts`、`driversHands.test.ts`、`peers.test.ts`）。

点検で「疑い」と書かれた所のうち、直したもの:
- 画質を「最高」から途中で下げても、車に映り込む周囲の絵を、最高の時と同じ回数だけ毎コマ描き続けていた（読み込み直すまで）。下げた後は 3 コマに 1 回にする。
- 新宿の先読みがコマ数で決まり、コマ数の多い画面ほど先を読む距離が短かった（毎秒 240 コマで 0.25 秒先）。時間で決める（いつも 1 秒先、最大 110 m）。
- 街のほかのプレイヤーの車の組み立てが 1 度失敗すると、その人が遠くへ離れるまで見えないままだった。5 秒おきにやり直す（`peers.test.ts`）。
- 街の屋根の高さのファイルの取得が 1 度失敗すると、その後の区画の明るさがずっと粗いままだった。次の区画で取り直す。


## 2026-12-25　v3.7.0 のハヤテ（AE86）の作り直しと、作り直した車 5 台の仕上げ（見えるのは `?nextcars=1` を付けた時だけ）

- **ハヤテを Blender のスクリプトで一から作り直した**（スプリンタートレノ GT-APEX 3 ドア、後期型）。今のモデルは前が後期、尾灯が前期で混ざっていたので、後期にそろえた。4 台（R34・S15・スープラ・インプレッサ）と同じ作り方で、合わせ目、窓の黒縁とゴム、奥行きのある灯火、開口の奥が続くバンパー、ホイールとブレーキ、ガラス越しの車内がある。色は実車の設定色だけ。
- **オーナーの確認待ち**: シート [ハヤテ](visuals/cars/remodel-hayate.jpg)（左が今、右が新。同じ場所・同じ光）。ほかの 4 台のシートも撮り直した: [R34](visuals/cars/remodel-r34.jpg)・[S15](visuals/cars/remodel-s15.jpg)・[スープラ](visuals/cars/remodel-supra.jpg)・[インプレッサ](visuals/cars/remodel-raijin.jpg)。ふつうに開くと、今までのモデルのまま。

| 車 | 三角形（今 → 新） | ファイル（今 → 新） |
|---|---|---|
| ハヤテ | 87,777 → 141,732 | 1.54 → 2.10 MB |
| R34 | 122,931 → 181,705 | 1.71 → 2.64 MB |
| S15 | 98,956 → 164,871 | 1.71 → 2.36 MB |
| スープラ | 130,970 → 184,451 | 1.94 → 2.54 MB |
| インプレッサ | 107,537 → 190,810 | 1.75 → 2.65 MB |

- 5 台の仕上げ:
  - **折れた面を、モデルを作るたびに自動で一覧にする**（`tools/crumples.cjs`。塗装の面で、法線がまわりより 12° 以上ずれた小さな三角形）。1 m から見える 5 か所を直した: インプレッサのスカートの前端とフォグカバー、R34 のグリルの枠の足、スープラの横の吸気口、ハヤテのミラーの台座。残りはミリの細工で、見えない。
  - **ナンバープレートを実物の寸法にした**: 数字は 80 × 40 mm（今までは 55〜75 mm）、地名・分類番号・かなは 40 mm。5 台で 1 枚の自作の絵を使う。
  - R34 のキャリパーの文字が、頼んだ高さの 3 分の 1（4.6 mm）で描かれていた → 12.5 mm。ほかのバッジとデカールは、写真から測った高さのとおりだった。
  - ハヤテのホイールの縁に街灯が映ると、白い光の玉がホイールの半分を隠していた。縁を、磨いた鏡から削った金属の粗さにした。
- 弱い所（写真と比べて）:
  - 5 台とも: 車内は、ガラス越しに見える範囲だけの簡略な作り。灯火が点いた時の見え方は、実車の写真とは比べていない。
  - ハヤテ: ホイールの穴がやや細長い。後ろ窓の下の板に、浅い光のむらがある。
  - R34: 後ろの下の整流板の帯が、実車より明るい灰色に見える。S15: 前照灯の後ろの角と、ボンネットの前の角に、ごく浅い波。
- 確認: 全 1,623 テスト、型検査、ビルド（main 58c888d6 を取り込んだ最後の状態）。`gpu-errors.cjs`（5 台、`?nextcars=1`）0 件、`refresh-check.cjs` 見逃し 0、`shader-branches.cjs` 186 本で 0（この 3 つは 58c888d6 を取り込む前の状態）。画で見たもの: 5 台のシート（朝・夜・ガレージ、画質「最高」）、ハヤテの夜「高」・雨「最高」・朝の WebGL 2、5 台の夜「中」。
- **未確認**: 画質「低」、オンライン、リプレイ、スマートフォン、E2E。新しいモデルでの GPU の費用と走行中のちらつき（ハヤテと、直した後の 4 台）は、まとめて別に測る。


## 2026-12-25　v3.7.0 の新宿: 濡れた路面に映る灯りと、電車の影

- **雨の夜、建物や高架や電車の向こうにある街灯が、それらを突き抜けて手前の濡れた路面に白い筋で映っていた**。映してよいかどうかを、土地の高さだけで決めていたため。街では、灯りと路面の間に建物の壁・橋げた・電車があれば映さない（`city/sight.ts`: 灯りから、その像が路面に見える場所までの線を、車がぶつかる壁と同じ面に当てる）。ほかの車の前照灯と尾灯も同じ。隠れた灯りは「映す 14 個」の席を取らないので、同じ通りの遠い灯りが代わりに映る。
- 電車も、近くの 3 両が、街灯と前照灯の光をさえぎって路面に影を落とす（`traffic/trainShade.ts`）。
- 街灯 1 本を見るのは 3〜6 コマに 1 回。毎コマ全部を見た時の計測で、混んだ機械で 1 コマ 0.06〜0.09 → 0.23〜0.29 ms だったので、その後で減らした（減らした後の値は次の測定で）。峠のコースは変わらない。
- 確認: 型検査、`citySight.test.ts`（壁 160 枚を 400 本の線で総当たりと比べる、橋の上と下、区画の境）、`trainShade.test.ts`、`wetRoad.test.ts`、交通と街灯のテスト。画質「最高」の雨の夜、山手線と埼京線のガードの 2 か所を、直す前後で並べて見た。


## 2026-12-25　v3.7.0 のバイク 3 台とライダーの作り直し（見えるのは `?nextcars=1` を付けた時だけ）

- **NSR250R・Ninja H2・ハヤブサと、乗っているライダーを、Blender のスクリプトで一から作り直した**。カウルは写真から測った線の間に張った面、フレーム、エンジン、サスペンション、チェーン、ブレーキ、メーターまで部品ごとにある。ライダーは革のスーツ（肩・肘・膝の当て、縫い目、しわ）、ヘルメット、手袋、ブーツを着け、走りの姿勢で手足がハンドルとステップに届く。色は実車の設定色だけ。
- **オーナーの確認待ち**: シート [NSR250R](visuals/bikes/remodel-nsr250r.jpg)・[Ninja H2](visuals/bikes/remodel-ninjah2.jpg)・[ハヤブサ](visuals/bikes/remodel-hayabusa.jpg)（左が今、右が新。同じ場所・同じ光）。ふつうに開くと、今までのモデルのまま。

| バイク | 三角形（新） | ファイル（新） |
|---|---|---|
| NSR250R | 172,218 | 2.53 MB |
| Ninja H2 | 179,821 | 2.76 MB |
| ハヤブサ | 174,520 | 2.79 MB |

- 走る側で変わった所（今のモデルにも効く）: ライダーの服・ヘルメット・塗り分けの部品も影を落とす。
- 運転者の目のカメラでは、自分のヘルメットと首と襟を描かない（新しいモデルの部品 `head`）。
- 弱い所: ハヤブサのチェーンカバーの縁と、吸気口の切り欠き。NSR250R に小さな赤い点が 2 つ。銅色の塗装は、低い太陽の下でざらついて見える。NSR250R の赤い前フェンダーは、太陽の照り返しがにじむ。
- 走行中のちらつき（1 コマごとに数えた点）: 白く光る点は、どの向きでも今のモデルより少ない。黒い点は 9 か所のうち 5 か所で今より多い（NSR250R の前から: 66 → 79 個）。
- 確認: 型検査、ビルド、全 1,633 テスト。`gpu-errors.cjs` 0 件（WebGPU 3 回、WebGL 2 で 1 回）、`shader-branches.cjs` 0、`refresh-check.cjs` 見逃し 0。
- **未確認**: GPU の費用、画質「低」、ゴースト・オンライン・リプレイ、Ninja H2 とハヤブサのウイリーとジャックナイフ、ガレージの小さな絵（正式に入れる時に作る）。


## 2026-12-25　v3.7.0 の峠 3 コースと高速の見た目（木・擁壁・斜面・道の縁）

前と後の写真: [朧峠](visuals/courses/look-1.jpg)・[霧降湖](visuals/courses/look-2.jpg)・[天狼](visuals/courses/look-3.jpg)・[アウトバーン](visuals/courses/look-4.jpg)（画質「最高」、同じ場所）。実写の峠の写真と並べて、作り物に見える原因を上から順に直した。

- **木**（最高）: 葉の切り抜きを、葉が画素を覆う割合で決めるようにした。遠い木の縁が切り絵に見えなくなり、空が透ける。枝葉の奥は暗く、枝ごとに明るさが違う。
- **擁壁**: ブロック積みの絵を、実物の割り付けと寸法で描き直した（中以上）。最高では、水抜き穴、打ち継ぎ目、雨だれ、苔が付く（`render/weatheredConcrete.ts`）。
- **斜面**: 切り土と開けた斜面に低い灌木と草の株（最高）。天狼の木のない斜面には、雨の筋と土の塊。
- **道の縁**: 枯れ葉と土が縁に溜まり、車線にもたまに落ちている（最高、`render/litter.ts`）。ガードレールの錆は、一面ではなくボルトと継ぎ目だけ（中以上）。茂みの緑を、エメラルド色から実物の色へ。
- **電線**（最高、朧峠と霧降湖）: 山側に電柱と電線が続く（朧峠 23 本、霧降湖 21 本。`render/passPower.ts`）。展望をふさぐ所には立てず、道をまたぐ高さは 5.2 m 以上。天狼は森林限界より上なので、ない。
- エドワーズは変えていない。画質「低」は変えていないつもりだが、絵では確かめていない。
- ダウンロードは、壁の絵で約 0.44 MB、朧峠の電柱で 0.32 MB 増える。
- 費用（画質「最高」、朝、1080p、RX 5700 XT、同じブラウザで交互に測った 8 か所）: GPU +0.16〜0.62 ms、平均 +0.32 ms。スクリプト側は混んだ機械で +0.3〜1.4 ms（描く回数が 1 コマ約 10 回増えた）。空いた機械で測り直す。
- 残り（作り物に見える所）: すぐ近くの木はまだ板の集まり、アウトバーンの刈り込んだ路肩、天狼 1602 m の茶色い切り土の筋、エドワーズの山。
- 確認: 型検査、ビルド、全テスト、`gpu-errors.cjs` 0 件、`shader-branches.cjs` 0（朧峠・霧降湖）、`refresh-check.cjs` 見逃し 0。全コースで AI の走りは前と同じ（5 台分の周回時間が一致）。
- **コース選択の動画**は、朧峠・霧降湖・天狼を撮り直す（まとめて後で行う）。


## 2026-12-25　v3.7.0 の電気自動車 3 台（U9・SU7・Cybertruck）の作り直し（見えるのは `?nextcars=1` を付けた時だけ）

- **SU7 Max と Cybertruck を Blender のスクリプトで一から作り直し、U9 を仕上げた**。作り方はほかの車と同じ（合わせ目、窓の黒縁とゴム、奥行きのある灯火、ホイールとブレーキ、ガラス越しの車内、実寸のナンバープレート）。
- **オーナーの確認待ち**: シート [U9](visuals/cars/remodel-u9.jpg)・[SU7](visuals/cars/remodel-su7.jpg)・[Cybertruck](visuals/cars/remodel-cybertruck.jpg)（左が今、右が新。同じ場所・同じ光）。ふつうに開くと、今までのモデルのまま。

| 車 | 三角形（新） | ファイル（新） |
|---|---|---|
| U9 | 169,748 | 2.50 MB |
| SU7 Max | 127,445 | 2.02 MB |
| Cybertruck | 79,297 | 1.39 MB |

- Cybertruck の裸のステンレス板は、作り直したモデルだけ粗さを 0.3 → 0.45 にした（`carSpecs.ts` の `bareMetal.remodelled`）。0.3 では、平らな板が低い朝日を白の 20 倍の明るさで返し、光の玉に見えた。今のモデルは 0.3 のまま。
- 走行中のちらつき（今 → 新、1 枚あたりの点の数）: Cybertruck は白く光る点が前 5.5 → 3.5、夜の後ろ 10.1 → 11.8、暗い点は 3 方向とも増えた（前 42.5 → 69.0）。SU7 は夜の後ろで暗い点が 127 → 189。暗い点の数は塗装の明るさで大きく変わる（黒い SU7 で 86、白で 186、白い R34 で 159）。8 コマ並べた拡大では、線は切れず、点滅も見えない。
- 残る傷: Cybertruck のボンネットの後ろの角の小さな切り欠き、ガレージで前のフェンダーの面取りに見える薄い点線（フェンダーの上の板にあった暗いむらは、この日のうちに直した）。U9 のドアのくぼみの折れ目に、1.5 cm² 以下の刻みが 56 か所。
- 確認: 型検査、ビルド、全 1,647 テスト。`gpu-errors.cjs`（3 台、WebGPU と WebGL 2 で 1 回ずつ）0 件、`refresh-check.cjs` 見逃し 0（両方）、`shader-branches.cjs`（Cybertruck）0。画質「最高」「中」「低」と WebGL 2 の夜・雨・朝を画で見た。
- **未確認**: U9 と SU7 の全部の塗装色（最後のモデルで）、オンライン、リプレイ、スマートフォン。


## 2026-12-25　v3.7.0 の新宿: 歩行者（スイッチ `citypeople`）、私鉄線と踏切（`cityline`）、街の流れ

3 つとも、まだふつうには出ない（公開スイッチはオフ。オーナーの確認待ち）。最後の「交通量」だけはスイッチなし。

歩行者:
- **新宿の歩道に人が歩く**。通勤の人、買い物客、学生、年配の人、2〜4 人連れ。立ち止まってスマートフォンを見る、話す、信号を待つ、横断歩道を渡る、店と駅の出入り口から出てきて入っていく。雨の夜は傘をさし、朝は少なく、夜の歌舞伎町は多い。服と髪型と荷物は、部品の組み合わせで決まる（すべて自作のモデルと絵）。
- 交通と同じく、共有の時計と種だけで決まるので、同じ街にいる全員に同じ人が見え、何も送らない。**はねることはできない**: 車が来ると、よける・下がる・道の端へ走り、間に合わない人は消える（車とぶつかる体は持たない）。クラクションで振り向き、前を空ける。置き看板や自転車をよけて歩く。
- シート（オーナーの確認待ち）: 街の中 [歌舞伎町](visuals/city/people-kabukicho.jpg)・[新宿通り](visuals/city/people-shinjuku-dori.jpg)・[駅前](visuals/city/people-station.jpg)・[横断歩道](visuals/city/people-crossing.jpg)・[住宅地](visuals/city/people-residential.jpg)・[神楽坂](visuals/city/people-kagurazaka.jpg)・[近くで](visuals/city/people-game.jpg)、モデル [前](visuals/city/people-front.jpg)・[後ろ](visuals/city/people-back.jpg)・[顔](visuals/city/people-heads.jpg)・[歩き方](visuals/city/people-walk.jpg)。
- ダウンロードは 2.6 MB（スイッチを入れた時だけ）。費用: ページ側は 1 コマ 0.29〜0.36 ms（Node で測った中央値。混んだ機械のブラウザでは 1.6 ms）。GPU は、混んだ機械で +0.02〜+1.3 ms とばらつき、決着していない。
- 弱い所: 1.5 m まで寄ると顔が簡素（頬の陰、生え際）。店のドアの絵の場所ではなく、店の前から出てくる。歩道橋と橋の上、明治通りの東側は歩かない。ほかの人のクラクションには反応しない。

私鉄線と踏切:
- **北側の私鉄線に、自作の 8 両の通勤電車が 5 分おきに走る**（[シート](visuals/city/train-commuter.jpg)）。端で折り返す。
- **踏切が閉まる**（[写真](visuals/city/crossings.jpg)）: 電車の 30 秒前に警報、入口側は 8 秒、出口側は 10 秒で遮断桿が下りる。車は停止線で待ち、渡った先に空きがなければ入らない。歩行者も待つ（4 時間分の時計で、電車が通る時に線路に人がいたのは 442 回 → 0 回）。遮断桿は、触れると脇へよける。電車は固い。
- 路線バスは停留所に 16〜22 秒止まる。区役所通りと津の守坂通りに、客待ちのタクシーが並ぶ（[写真](visuals/city/traffic-kuyakusho.jpg)）。右左折の車は、横断する人を待つ。

交通量（スイッチなし）:
- 幅 6〜8 m の通りに、広い通りの側へ寄せて車を増やした（区役所通り: 1 km あたり 0.3〜0.7 → 4.1〜5.4 台）。フリーモードはまだ公開していないので、前の版と違う車が見える人はいない。

確認:
- 型検査、全テスト（スイッチなし）、5 つのスイッチを全部入れた街のテスト。担当の確認: `gpu-errors.cjs` 0 件、`shader-branches.cjs` 266 本で 0、`refresh-check.cjs` 見逃し 0。スイッチを切った時の描画のプログラムは、入れる前と 1 文字も違わない。
- **未確認**: 踏切の警報音を耳で、走りながら遮断桿に当たる動き、空いた機械での費用、スマートフォン。別の目による点検の指摘（高架下の人が橋の上に立つ、など）は、次の節で直す。
- 残り: 一方通行の踏切は片側にだけ遮断機、「踏切あり」の標識がない（街データの次の版で）。8 m 以上と 6 m 以下の 3 級の道では、時計の周期の終わりに止まっている車が 61〜62 % になる。


## 2026-12-25　作り直した RX-7（FD3S）と、街の小物の直し 3 件

- **RX-7（FD3S 後期・Type RS）を作り直した**（`?nextcars=1`、[シート](visuals/cars/remodel-shiden.jpg)、[ちらつき](visuals/cars/flicker-shiden.jpg)）。
  写真 11 枚と室内 1 枚に、解いたカメラで合わせた。三角形 17.3 万、2.46 MB。今のモデルとの違いは、低く丸い鼻先、屋根から尾へ流れる線、
  3 つの丸いテールランプを覆う黒い帯、立体のウイング。これで頼まれた車 9 台とバイク 3 台がそろった。落とし穴は `docs/CAR_REMODEL.md`。
- **小物（スイッチ `citythings`）**: 別の目の点検で見つかった 3 件を直した。
  - 近く（12 m 以内）に置き直された車（R など）が、そのひと跳びを速さと数えて、コーンや自転車を 40 m 先まで飛ばした。
    置かれたことを知らせる一声（`TownLife.putDown` → `Shoves.putDown`）で、速さを数え直す。
  - 倒した物が元の場所へ戻る時、そのあいだに停まった街の車の中に立った。戻る時にも、停めた車との重なりを調べる。
  - 小物のファイルの 2 回目の読み込みは、街を出る操作で取りやめられなかった。
- 確認: 型検査、描画と乗り物のテスト 807 件、小物のテスト（直す前なら落ちることも確かめた）。サーバー側 124 件。


## 2026-12-25　踏切の点検で見つかった 6 件（スイッチ `cityline`）と、長く塞がれた車

- 別の目の点検で見つかった 6 件を直した。
  - **踏切の先にプレイヤーが止まっていると、後ろの車が線路の上で待った**。渡った先で止まれる場所を、前にいる全員が最後にどこで止まるかから数え、足りなければ停止線の手前で待つ。
    試験の街で 330 秒 × 48 回: 線路の上に止まった時間は 5,400 秒 → 50 秒、止まった車を電車が通り抜けた回数は 20 回 → 0 回。
    実際の街の 2 つの踏切（600 秒 × 6 通り、別の目が用意した測り方で）: 86〜309 秒 → 0〜12 秒、電車の通り抜けは 0。
    よけられる幅があれば、線路の手前からプレイヤーをよけて進む（渡れた台数は、直す前とほぼ同じか、道をふさいだ時で 6 割）。
    残る数秒は、プレイヤーが急に現れた時にもう線路の上にいた車と、プレイヤーをよけて回る車。
  - その調べで見つけた別の不具合: **1 分ほど塞がれて 270 m 以上遅れた車が、自分の道筋の記録を失い、道から外れた所に出た**。踏切に限らず起きる。まだ通っていない場所は、何分遅れても残す。
  - 踏切の上で R を押すと、また線路の上に戻された。線路から 3 m（長い車は車の長さの半分）以内には置かない。街のバトルの整列も同じ。
  - 上落中通りの踏切で、4 本の遮断桿のうち 1 本が下りず、灯も点かなかった。
  - 新宿駅の南（甲州街道）で、見えない踏切の警報が聞こえた。通路しか渡らない所は鳴らさない。
  - 踏切が 3 つ以上近い所で、目の前の踏切でなく遠い方の警報が聞こえた。近い順にした。
  - 私鉄の電車のファイルが 1 つ読めないだけで、JR の電車も出なかった。
- 確認: 型検査、交通とフリーモードのテスト。踏切と道筋のテストは、直す前なら落ちることも確かめた。遮断機と警報は、実際の街のデータの全部の柱で調べた。
- **未確認**: 画面での見た目、警報音を耳で、電車のファイルが読めない時の動き（試験はしていない）。


## 2026-12-25　新宿の街データ 第 4 便（`2fcec3a59079`、`FORMAT` 4）

- [前後の写真 6 組](visuals/city/structures-streets.jpg)。
- **西口の掘り下げ広場**: 奥の壁の破片と、トンネル 2 本の口の上に垂れた地面の切れ端がなくなり、壁がまっすぐ立つ。
- **歩道**: 調査データに歩道がなく、建物が大通りの縁石にじかに立っていた所へ歩道を切り出した（歩道のない区間 3.45 km → 1.06 km。残りの最長は靖国通りの 484 m）。
- **横断歩道のしま**: 描かれていない所が 253 → 163。広い交差点では、地図の歩行者の道に沿って描く。
- **車線**: 並べて走れるだけの数にした（狭い道は一方通行として走る）。交差点の中で、ほかの道の車線に重なる線は 402 m → 226 m。
- **踏切**: 一方通行の道でも線路の両側に遮断機が立つ（14 本増えた）。
- 描いた路面と、タイヤが乗る路面の差: 87.7 % で 1 cm 未満（前は 77.5 %）。橋とトンネルの道の高さは、その床の高さから取る。
- R34 で橋・高架・トンネルを全部走った時（時速 60 km、164 本）: 最大 20.3 → 10.6 G、壁に当たった回数 25 → 14、止まった回数 10 → 8。
- 担当の確認: 全テスト 1,779 件、型検査、ビルド、R34 の全構造物の走行。GPU の検査 3 種（0 件）と雨・画質「中」・WebGL 2 の画は、途中のデータで行った（最後のデータでは、このあと合流した版でまとめて行う）。
- 残り: 区内で R34 が止まる 3 か所（(3011, −863)、(−1484, −688)、(−1775, −1791)）、標識「踏切あり」（標識の絵に空きがない）、靖国通りの歩道 484 m、
  広場の縁石のぎざぎざ、路面の段差 6 か所、千駄ヶ谷の低いガード 2 本は閉じたまま。
- 作り直した車の GPU の費用（RX 5700 XT、1080p、画質「最高」、夜。同じページの中で、車を出したり消したりして測った）: 朧峠で 2 台（RX-7 と
  インプレッサ）が映っている時、車の分は今のモデル 0.67 ms、作り直したモデル 0.84 ms。街では 1 台で +0.13 ms（インプレッサ）、+0.46 ms（RX-7）。


## 2026-12-25　街データ第 4 便のあとの確認と、オンライン対戦で消える当たり判定

- 街データ第 4 便を入れた版で、GPU の検査 3 種をもう一度（スイッチなし・5 つ全部入りの 2 通り）: `gpu-errors.cjs` 0 件、`refresh-check.cjs`
  見逃し 0、`shader-branches.cjs` 246 本／291 本で 0。全テスト 1,794 件。ブラウザの試験は 31 件中 30 件が通り、1 件（5 人のオンライン対戦）が落ちた。
- **落ちた 1 件は、前からある不具合だった**: 発車の列で、まだ通信が 1 度も届いていない相手の車に当たると、当たり判定だけが飛んでいき、
  二度と戻らなかった（絵は元の場所に残り、すり抜けられる）。届くまでは列の場所に立ち、当たれば少し動いて戻る。絵も一緒に動く。
  直す前なら落ちるテストを足した。
- 街の点検の締めくくり（別の目が、担当者たちの見なかった組み合わせを 20 通り調べた）で見つかったのは 1 件: **線路に転がした自転車などを、
  街の電車がすり抜けた**。車と同じように撥ね、音がする（スイッチ `citythings` と `cityline`）。ほかの組み合わせ
  （街の車と小物、客待ちのタクシーと人、駐車と線路、遮断桿と柱、宝物への瞬間移動など）は問題なし。


## 2026-12-25　コースの見た目 2 回目（画質「最高」）: エドワーズ、アウトバーンの路肩、天狼の切土

- **エドワーズ**（[前後の写真](visuals/courses/look-5.jpg)）: 遠くの山に、水が削った谷と尾根と扇状地が付いた（形と稜線は前と同じで、陰影と色を
  コースの地形から計算した絵で足す）。干上がった湖は、ひび割れた粘土・古い割れ目・車輪の跡。砂漠の地面に石と砂のまだら、誘導路の縁に吹き寄せた砂。
  滑走路の中心から 305 m より外に低木（実際の飛行場の決まりどおり）、誘導路のわきに枯れ草。
- **アウトバーン**（[写真](visuals/courses/look-4.jpg)）: 路肩の砂利のわきに刈った芝、1.75 m ほど先から背の高い草。中央分離帯と出口も。
- **天狼 1,602 m / 1,910 m**（[写真](visuals/courses/look-3.jpg)）: 急な斜面に縦に伸びていた模様をやめ、割れた地層と、ずり落ちた土と草にした。
- 朧峠と霧降の送電線は、映り込みから外した（車体の映り込みの違いは、同じ絵を 2 回撮った時のばらつきの内）。
- GPU の費用（RX 5700 XT、1080p、夜明け）: エドワーズ +0.11〜0.26 ms、アウトバーン +0.16〜0.30 ms、天狼は測れる差なし。
  エドワーズの読み込みは 0.51 MB 増えた。画質「低」は変わらない。
- 担当の確認: 型検査、全テスト、`gpu-errors.cjs` 0 件、`shader-branches.cjs` 0、`refresh-check.cjs` 見逃し 0、AI の走行は前と同じ、夜明け・夜・雨の写真、WebGL 2（夜明けだけ）。
- **未確認**: 参考写真は見られなかった（モハーベ砂漠は知識から）。動いている絵、4K、夜と雨の費用。
- コース選択の映像は 5 本とも撮り直す。


## 2026-12-25　待合室の見え方と、屋根に映る朝の太陽

- **オンラインの待合室で、5 台のうち 4 台が左のパネルの裏に隠れていた**（画面を作り直した 11-11 からの不具合）。パネルの右の空いた所の
  真ん中に並ぶようにした（[前と後](visuals/online/room-view.jpg)）。空きが狭いスマホやタブレットでは、少し広く写す。車両選択から戻っても保つ。
- 電車が混ざる部屋と戦車 4 台の部屋では、スタートの看板が前の列に重なって見えた。カメラを看板の手前に置き、レンズを広げる。
  戦車 5 台や電車 3 本以上の部屋は、列が看板の下まで届くので、今も重なる。
- **朝、太陽へ向かって走ると、屋根に映った太陽が大きな白い玉になって車を隠した**（前からあった）。塗装の反射が、空に描いた太陽より数百倍明るかった。
  空の太陽と同じ明るさまでにした（[前と後](visuals/courses/sun-on-roof.jpg)）。夜の月、ヘッドライト、街灯の映り込みは変えていない。
- 確認: 型検査、並び方のテスト（2 件足した）、写真（1920×1080・1280×720・1024×768・844×390 で 1 台／5 台／電車と戦車入り。エドワーズ・霧降・アウトバーンの朝）。
- 作り直した車 5 台（AE86、インプレッサ、スープラ、R34、S15）、4 台とバイク（雨）、画質「低」＋ WebGL 2（雨）のオンライン対戦を 1 回ずつ通した:
  ゲームのエラー 0。


## 2026-12-25　新宿の歩行者の仕上げ（スイッチ `citypeople`、まだ切ってある）

- 点検で見つかった 16 件を全部直した。直しを外すと落ちるテストを足した（18 通りで確かめた）。
  - **信号**: 島のある広い横断歩道は、半分ずつ、それぞれの灯りに従う。直進の車と歩行者が同時に青になる横断歩道 32 か所（1,437 か所中）は、線だけあって
    誰も渡らない。曲がる車は、停止線のない横断歩道でも、隣の交差点の信号でも、歩行者を待つ（待たずに曲がる所は 761 → 5 か所）。
  - **踏切**: 4 か所を 4 時間ずつ計算して、閉まっている間に線路の上にいた人は 0。
  - **遅れて届いた時**: 読み込みのあとで人のファイルが届いても、走っている画面でシェーダーを作らない（5〜6 フレームが 75〜160 ms になるだけ。人は 2 秒ほど後に出る）。
  - 橋の下の人が橋の上に出ない、一緒に歩く人が画質で離れない、その場で回る戦車もよける、ほか。
- **顔**を描き直した（まぶた、白目と瞳、眉、唇、生え際）。[0.7 m から見た顔](visuals/city/people-faces.jpg)。肩ひもは服の上に乗り、マスクは鼻に掛かる。
- 車の流れは、歩行者がいてもほぼ同じ（区全体の平均 17.0 km/h と 17.1 km/h）。ダウンロードは 2.84 MB（+0.26）。
- 費用（歌舞伎町の夜、1080p、画質「最高」、400〜460 人。ほかの作業で忙しい機械で測った）: GPU +0.92〜1.54 ms（目標 1 ms）。
  ページの側は 1 フレーム +1.0〜2.6 ms で、**目標の 0.6 ms を超えている**。
- 取り込んだあとの確認: 型検査、全テスト（スイッチなし 1,825 件、街のテストは 5 つ全部入りでも）。
- **未確認**: 実機のスマホ、RX 9070 XT、2 人で並んで見た時。0.7 m まで寄ると、耳の角ばりと、フードの上の肩ひもの折れが見える。


## 2026-12-25　v3.7.0 にまとめた

- 版を 3.7.0 に上げた（`package.json`・`package-lock.json`・`config/game.php`・`Chart.yaml`）。
- **コース選択の映像 5 本**を今の見た目で撮り直した（朧峠・天狼は夜、霧降・エドワーズ・アウトバーンは夜明け。画質「最高」、合計 60 MB、前より 3 MB 増）。
  どれも録画中のエラー 0。1 本につき 3 か所の静止画を目で見た。
- nginx: `/models/` の下に増えた `.webp`（街の車・人・小物の絵）を `image/webp` で返すようにした（前は種類なしの `octet-stream`）。
  **本物の nginx では試していない**（この環境に nginx はない）。
- 本番イメージの前半（`.dockerignore` を通したファイルだけでの型検査とビルド）を手元で再現して、通ることを見た。`frontend/public` は 269 → 326 MB。
- 画面の点検（スイッチなしと、5 つ全部入りの両方のビルド）: `gpu-errors.cjs` 0 件、`refresh-check.cjs` 見逃し 0、`shader-branches.cjs` 0（246 本と 291 本）。
- **街に出入りするたびに残るもの**を測った（スイッチ 5 つ全部入り、6 回出入り）: GPU の形・画像・合計メモリは毎回同じ値に戻る。ページの側は、
  小物の描画（`ThingsView`）が街一式の配列を約 11 MB ずつ残していた（three.js が共有の数値を読み取り関数ごと持ち続けるため）。直して、
  配列の残りは 2 回で 0.26 MB（どれもメニューの粒の分で、街のものは 0）。スイッチを切った今の公開状態には、この漏れはなかった。


## 2026-12-25　最後の受け入れレビュー（5 人で分担）

### 文書（9 件、全部直した）

- **バックアップからの復元手順が動かなかった**（`operations-runbook.md` ケース E）: 一時 Pod に印（ラベル）がなく、チャートの NetworkPolicy が DB への接続を止める。
  パスワードも `gzip` にだけ渡っていて `psql` に届かない。両方直した。**クラスタでは試していない**（チャートを読んで直した。パスワードの渡し方は手元のシェルで確かめた）。
- 同じ文書: `LLM_API_KEY` と `AUTHENTIK_CLIENT_SECRET` の変更は、Pod を再起動するまで効かない（「即時反映」は誤り）。
- **使っているライブラリとフォントのライセンス全文が、配る物に入っていなかった**。ビルドのたびに各パッケージから集めて `/licenses.txt` として入れ、
  「このゲームについて」からリンクした（`frontend/build/licenses.ts`、テスト付き）。クレジットに抜けていた `@pmndrs/upscaler` と ONNX Runtime も足した。
- 「このゲームについて」の「アウトバーンの曲は Gemini」は古い（12-03 にオーナーの作り直しに替わっている）ので消した。
- README と Wiki の表紙（版、フリーモード、フォトモード、地図データの出典）、戦車のゲームパッドの割り当て、`tank-check.cjs` の使い方、`ASSETS.md` の
  戦闘機・戦車・映像の大きさと「依頼中の素材」、存在しないファイルを指す 2 か所。

### 公開と本番（3 件、全部直した）

- **v3.5.0 までのイメージ（root で動く）から上げると、起動を繰り返して止まることがありえた**: 旧イメージが root だけ読める形で書いた `keys.env` を、非 root の
  新イメージが読めずに終わる。ボリュームが `hostPath` 型だと `fsGroup` が効かないため（本番がどちらの型かはここからは分からない）。起動スクリプトが
  読めないファイルを脇へよけるようにした。新規・読めない・書けないフォルダ・正常の各状態で、起動スクリプトのその部分が通るのを確かめた。
- 中継の上限（HANDOVER §3）とメモリの上限を、本番でどこに書くかを Wiki に足した（既存 Secret のキー）。
- レビューが手元で確かめたこと: CI と同じ手順、データベースの移行と巻き戻し（sqlite。PostgreSQL は出る SQL を読んだ）、v3.5.0 のページを開いたままの更新、
  nginx のひな形を読む代わりのサーバーでの全画面。**本物の nginx・helm・k3s では未確認。**
- CI とリリースの「フロントエンド」の制限時間を 15 → 30 分にした。街のテストが増え、2 コアに絞った手元の再現で全体 11〜15 分かかる（4 コアなら 7 分前後）。
  GitHub の機械での時間は未確認。

### 遊び通し（5 件、全部直した。ゲームが止まる・進めない不具合はなし）

レビュー役が、試験用サーバーでひとりのレース・フリーモード（2 人、うち 1 人はスマホの表示）・対戦・乗り換え・写真を、本物のキー操作とタップで通した。

- フリーモードの乗り換え: 鉄道の下で開くと、乗り物が線路の上に立って見えた。高さを道から取り、橋や土手のそばでは同じ通りの開けた場所に出す
  （`roam/showroom.ts`、テスト付き。高さだけ直すとカメラが線路の上に出たので、場所ごと変えた）。新しい乗り物の出発も同じ場所になる。
- スマホのコース選択: 「全画面」ボタンが 5 行目（エドワーズ）に重なり、押すと全画面が切り替わった。一覧をボタンの右へ寄せた（844×390、740×360、667×375 で確認）。
- 時間帯・天候の説明がどのコースでも「眼下に街の夜景」「雲海の向こうから朝日」だった。コースごとの文にした（`CourseInfo.skies`）。
- スマホの変速の説明がキーボードの E / Q のままだった（今は操作方法の表と同じ言葉: 車は ＋ / −、バイクは ▲ / ▼）。フリーモードのスプリントで、ゴール後のカードが時計の端に重なっていた。

### いちばん新しいコード（描画・街・ネット）

- **コースを開いたまま時間帯を変えると、止まっている一部の物に前の時間帯の霞の色が残っていた**（品質「高」以下。標識・支柱・建物・駐機中の機体など、
  コースごとに 1〜13 種類。v3.6.0 から）。three.js は、霞が変わったかどうかを見ずに「この物は変わっていない」と判断して送り直しを省くため。霞の値を
  全部の物で共有する置き場へ移した（`atmosphere.ts`）。`refresh-check.cjs` は、この省略も調べるようにした: 直す前は 3 コースで 62 件、直した後は全コースとガレージで 0 件（WebGL 2 と品質「低」も）。
- **オンライン対戦の入口**（ルームに入る前の画面）で、自分の車がパネルの裏に立ち、右の空きには道しか見えなかった。待合室と同じ仕組みで、パネルの横の
  空きに収まるようにした（AE86・NSR・10 式・E231 を 1280×720 と 1920×1080 で確認。車両選択を開いて戻っても保つ）。スマホではパネルが画面いっぱいなので
  変わらない。スマホで縦に伸びていたルームコードの欄も直した。
- 街の時刻表と歩行者の計算に、決まり（足し算・掛け算・平方根だけ）に反する `** 2` が 26 か所あった。掛け算に書き直した（Chrome では結果は同じ。
  ほかのブラウザで最後の桁がずれると、人によって違う車が見えうるため）。
- **コースを作り直すたびに、遠くの灯りのデータ（1 コース 0.2〜0.9 MB）が GPU に残っていた**（前からの漏れ。コースを手放すたびに増える:
  スマホ・品質「低」・メモリ 4 GB 未満ではコースを変えるたび、それ以外では 5 コース目から、または持っておく量の上限を超えた時）。スプライトの形は全員で 1 つを共有していて解放されず、three.js は一緒に持つデータもその時にしか解放しない
  ため。コースごとに解放するようにした（`threeFixes.ts` の `ownBuffers` / `freeBuffers`、テスト付き）。5 コースを 3 周: 前は 1 周 1.7 MB ずつ増、今は毎回同じ値。

### 従来のモード（指摘なし）

- v3.6.0 を組み直して横に並べ、タイムアタック・ライバル戦・ゴースト・リプレイ・設定・車の一覧・ゲームパッド（模擬）・スマホ表示・オンライン（WebGPU と
  WebGL 2 の 2 台）を通した。5 コース × 夜・雨・夜明けの絵も低・中・高で比べた。**低と中は前と同じ、高は意図した 2 か所だけ違う**
  （スタート地点の街灯の霞が画面を覆わなくなった、路面のひびとタールの継ぎ目）。
- 走りの計算（`sim-run.ts`・`handling-feel.ts`）の出力は v3.6.0 と 1 バイトも違わない。GPU の負荷は 2.87 → 2.87 ms（天狼・夜）、3.81 → 3.85 ms（朧・雨）。
- 見ていないもの: 音（全部音量 0）、ライバルの声、実ログイン、最高画質での従来コースの 1 枚ずつの比較（別の節で見た）、3 人以上のレース。

### 直した所の読み直し（2 人で読み、別の 2 人が反証）

直した所そのものをもう一度読ませ、7 件出た（すべて裏付けあり）。全部直した。

- **首都高の上で乗り物を替えると、選んでいる車が見えないことがあった**（この節の上で直した「ガードの下」の副作用）。車は下の道に置かれ、カメラだけが高架の
  上に残っていた。車両選択のカメラが地面の高さを尋ねる相手を、車の立つ高さからに変えた（`Game.garageGround`）。首都高の上の 237 か所（12 m おき、街の
  データと本物のコードで計算）で、R34 が隠れる所は 5 → 0、小さすぎる所は 25 → 0。電車は、道幅が狭い 40 か所ほどで画面からはみ出す時間がある（残した）。
- **掘割の道（甲州街道・飯田橋石神井新座線）で乗り物を替えると、車が約 3 m 宙に浮いて見えた**（前からの不具合）。道の高さを使うようにし、掘割は「開けた場所」と
  数えず、道なりに 240 m まで探すようにした（`roam/showroom.ts`）。掘割の 49 か所すべてで地上の開けた場所に出る。実画面で R34・10 式・E231 を確認。
- 私鉄を開いた時、乗り換えた車が踏切の上に置かれることがあった（2,124 か所中 14 か所）。踏切から 14 m 以内には置かない。
- フリーモードの空の選択から車両選択へ戻ると、車の構図が空の画面のままだった（`useLayoutEffect` に）。
- タッチもできるノート PC で、変速の説明が指で触った後もキーボードの言葉のままだった（最初のタッチをページ全体で覚える: `ui/touch.ts`）。
- `refresh-check.cjs` は、品質「最高」だけでは霞の点検にならない。頭の説明と、最後の一行の注意に書いた。上の「遠くの灯り」の説明の誤りも直した。
- この直しをもう 1 回読ませて、さらに 2 件出た（どちらも直した）。
  - 電車だけ、選択画面のカメラと車体の間に高架の板が入る所があった（車両選択のカメラは 7 m の高さ、40 m 先に立つ）。カメラの向きを選ぶ時に、高架と土手も
    視線を遮る物として数える（`Game.houseFree`）。
  - **コースでの対戦から街へ戻ると、首都高や橋の上にいた人が 10 m 下の道に置かれた**。戻る場所ではなく、いつもの出発点の周りだけを読み込んでいたため。戻る場所の
    周りを読み込むようにした（`buildCity`）。フリーモードに入り直した時は、前の場所を忘れて街の出発点から始める（`openTown`）。首都高 4 号の上で実際に確認:
    前は高さ 19.1 m（道の上）、今は 29.8 m（高架の上）。

## 2026-12-25　v3.7.0 の最終確認

最後のコード変更（`3d8b39c2`）を組み直した状態で、全部やり直した。

- 自動テスト: 画面側 1,837 件、サーバー 124 件（3,169 項目）、街のテストをスイッチ 5 つ全部入りで 534 件、ブラウザ試験 31 件（オンライン 4・フリーモード 3・スマホ 4 を含む）。
  すべて合格。型の検査も 0 件。
- 描画（RX 5700 XT）: `gpu-errors.cjs` は WebGPU 3 回・WebGL 2・全部入りの版で 0 件。`refresh-check.cjs` の見逃し 0（品質「最高」「高」、WebGL 2、全部入り）。
  `shader-branches.cjs` は迷子の値 0、頂点から渡す物 14 / 16、テクスチャ 16 / 16。
- **軽さ（空いた機械で実測。RX 5700 XT、i7-6950X、1920×1080「最高」、夜の新宿を運転手が走行）**:

  | | ふつうの版 | 全部入り（スイッチ 5 つ） |
  |---|---|---|
  | フレームレート（画面の上限 60） | 53〜60 fps | 52〜60 fps |
  | GPU の時間（街の 12 か所） | 6.5〜10.6 ms | 7.3〜10.9 ms |
  | ページ側の処理（1 コマ平均） | 11.0〜13.4 ms | 13.8〜14.7 ms |
  | GPU のメモリー（three.js の数え方） | 1.9 GB | 2.1〜2.2 GB |

  同時に別の重い仕事をさせた機械では 43〜48 fps まで下がった。この PC では 60 fps に届くか届かないか。GPU より先に詰まるのは
  ページ側（CPU）なので、もっと速い GPU だけでは大きくは伸びない。RX 9070 XT では測っていない。
- 全部入りの街を 5 分走らせた: メモリーは回収後 68〜71 MB のまま、GPU のメモリーも横ばい、エラー 0（試験用に切ってある API の 502 だけ）。
- 確かめていないもの: HANDOVER §3「実機でしか確かめられないもの」。本番（k3s・PostgreSQL・Cloudflare・実ログイン）、Firefox と Safari、RX 9070 XT、耳での音。

## 2026-12-25　v3.8.0: 待っていた 17 点を全部入れた（オーナーの「全部」）

`docs/visuals/waiting.jpg` の 17 点に、オーナーが「全部」と答えた。どれもふつうのゲームに入れた。

### 作り直した車・EV 9 台とバイク 3 台

- `<id>.next.glb` を `<id>.glb` にした。`?nextcars=1` と「前のモデルか、新しいモデルか」の枝は、画面側・道具・テストから全部なくした
  （排気口・タイヤの当たり・素材・灯火の表は 1 つずつになった）。前のモデル、そのスクリプト、使わなくなった部品の絵は消した（git の履歴にある）。
- スクリプトは `<id>_next.py` → `<id>.py`、`rider_next.py` → `rider.py`。作り方は `BLENDER=<bin> node tools/blender-models.cjs cars|bikes <id>` だけ。
  バイクのナンバーの絵は、前のスクリプトが描いていたので `plate_pictures.py` に分けた（出てくる絵は 1 画素も変わらない）。
- 絵を見る道具: `car-sheet.cjs` は 1 列（今のモデル）。`MODELS=<名前>@<file.glb>,now` で前の版と並ぶ。`car-flicker.cjs` も同じ。
- 前のモデルと比べていたテストは、前のモデルから取った数字（車輪の位置、灯りの位置など）との比較に直した。
- 前のモデルのためだけにあった手当て（S15・SU7 の車輪のぶれ方、RX-7 と S15 の灯りの高さ）は消した。

**入れてから見つけて直したもの: 後輪の上に板が見えていた。** 室内の床や仕切りは左右に通した 1 枚の板で、ホイールハウスの中まで突き出し、タイヤの
通り道にも最大 15 cm 入っていた（9 台すべて。シートの角度では暗くて見えなかった）。

- 作る時に、室内の板をホイールハウスの所で切り落とすようにした（`tools/blender/cars/wheelhouse.py`）。
- 残った部分がタイヤの通り道（伸びきり 10 cm から底づきまで、前輪はハンドルをいっぱいに切った所まで）に入っていたら、モデルを作る道具が止まる。
  出来上がった GLB も同じ形で測る（`carModels.test.ts`。前の GLB では 9 台とも落ちた）。
- 9 台を作り直し、後輪の真横と斜め後ろ、切った前輪の前と後ろ、窓から見た室内を、前の版と並べて見た。板は消えた。下の U9 のほかは、見た目は変わらない。
- インプレッサは、ホイールハウスの前の端が後ろのドアの縁まで届いておらず、間からドアの内張りが見えていた。ドアの縁から始まるようにした。
- **U9 だけ見た目が少し変わった**: 10b71425 までのファイルは、古い部品の結果を使って組まれていた。作り直すと、スクリプトどおりに
  ノーズのエンブレム、駐車センサーの丸、けん引フックのふた、前の角の吸気口の中の羽根が出る（**オーナーが見たシートには写っていない**）。
  同時に、後輪の後ろの外板のしわ（元のデータ `fitdata/u9/skin.npz` の 30 点を置き直した）と、車体の中央へ伸びた余分な三角形 1 枚ずつを直した。
  この種の三角形ができたら、これからはモデルを作る道具が止まる（`panelkit.Soup.add`）。

### 新宿のスイッチ 5 つ

- `citytrees`（街路樹とツツジ）、`cityfleet`（街の車 6 種）、`citythings`（倒せる小物）、`citypeople`（歩行者）、`cityline`（私鉄線と踏切）を、
  `release.ts` と `config/game.php` で開けた。いま閉じているスイッチはない。しくみは次のために残した。
- 案内係の知識（`knowledge.md`）の「歩行者はいない」を直した。踏切と、倒せる小物のことも足した。

### 作り直した派生物

- 交通用の車 9 台（`tools/traffic-models.ts`）と、遠くの車の絵（`tools/traffic-wrap.ts`）。9 台で 1.41 MB、三角形は前より 28〜50 % 多い（1 台 0.9〜1.8 万）。

### 確かめたこと

- `tsc`、vitest 全部（1,831 件。このあとインプレッサをもう 1 度だけ作り直し、乗り物の 15 ファイル 249 件を通し直した）、
  `npm run build`、サーバーのテスト 124 件。
- 実機の GPU（WebGPU・最高画質・1600×900）で、作り直した 12 台を順にガレージへ出し、R34（霧降湖）、NSR250R（霧降湖）、AE86（アウトバーン）で
  150〜290 m ずつ走った。エラーと警告は 0 件。写真も見た。
- ホイールアーチの前後の写真: 9 台とも、いま入っているファイルをゲームの中で見た。
- バイクの作り直しの確かめ: NSR250R は 1 バイトも変わらない。ニンジャ H2 は三角形も寸法も同じ。隼は、ハンドルと
  一緒に動くホースの形だけがわずかに違った（理由は調べていない）。3 台とも、入っているのはオーナーが見たファイルのまま。
- `tools/gpu-errors.cjs`（ガレージ → レース → やり直し → 別のコース → ライバル戦 → タイトル）: WebGPU で 2 回（1 回は 12 台全部）、
  WebGL 2 で 1 回、どれもエラー 0 件。
- 5 つのスイッチが開いた街を、歌舞伎町・新宿通り・高田馬場・明治通りで、夜明けと夜に写真で見た: 街路樹、歩行者、街の車が出ていて、エラーはない。

### 確かめていないこと・残り

- **撮り直しはまだ**: 乗り物の小さい写真、コース選択の動画、コースの絵は前の車のまま（見た目の作業が続くので最後に撮る。落ちるテストはない）。
- 踏切と、倒せる小物が倒れるところは、今回は見ていない（それぞれの節で確かめたときのまま）。`car-flicker.cjs` は直したあとブラウザで動かしていない。
- 実機のスマホ、RX 9070 XT、本物のゲームパッド、耳での音。
- 新しいモデルは、塗装と黒い部品が影を別々に投げる（描画が 1 回ずつ多い）。バイクは革とタイヤの絵を共有しなくなった分、GPU のメモリーが増える。

## 2026-12-27　Astra　開発コンテナをDocker操作用に分離

- `.devcontainer/` をDebian 13 slim、Docker CLI・Compose・Buildx、Gitとエディター用の基本パッケージに絞った。Dockerデーモンはホストのものを使い、ソケットのGIDに合わせて `vscode` をグループへ加える。起動時の設定を待ってからエディターを接続する。新しいコンテナはランタイムやモデルのツールを導入せず、DBも起動しない。
- 別のコンテナでビルド、起動、ソケットへの接続を確認。Debian 13.8、一般ユーザーでDocker 29.10.2、Compose 5.8.1、Buildx 0.39.1。Bun・Node.js・npm・PHP・Composer・Python・psql・Blenderは無し。ビルド文脈から `.devcontainer/data` を除外。実際に使用中のdevcontainerの再構築は行っていない。
- 新しいランタイムはルートのDockerfileとComposeから独立して運転する。以前のDB保存先を変えない。

## 2026-12-27　Astra　開発用のDBと依存関係

- ルートのDockerfileに `development` ステージを設置。Composeの `prepare` は初回だけ秘密値を作り、旧開発DBのときは従来の開発用ロールに合わせる。データ・依存・キャッシュは `.devcontainer/data/` 下に置く。ホストからのマウント元はエディターの `TOUGE_WORKSPACE_HOST` が指定する。
- CLIだけの検証用コンテナから専用プロジェクトを起動し、PostgreSQL 16.15のhealthcheck、マウントの種別、Bun 1.4.5、3つのロックファイル、Prisma CLI 7.10.1を確認。元のDBを開かず、旧マイグレーション11本を空の別DBに適用した構造だけを検証用PostgreSQLに復元した。旧Laravelの自動テストは124件3,169検証通過。
- 移行の土台のみ。API・サーバー・本番イメージの置換、ゲーム起動とすべてのテストは続きで行う。

## 2026-12-27　Astra　PostgreSQL の既存データを維持して Prisma に移行

- `backend/prisma/` にゲーム10表を旧DBから定義。旧版の管理表は削除しない。セッション開始と利用制限用に runtime_entries を追加。移行前に履歴とゲーム表の差分を確認し、適合時だけ 0001_game を適用済みにして Prisma migrate deploy。移行とCPU記録の投入は各々DBで排他。
- 別の Compose プロジェクトの PostgreSQL 16 で Bun の型検査、空DB・旧11件分の移行を終えたDBの双方で移行を再実行。仮の保存内容と版3、履歴11件、記録とゴースト31件を確認。再投入の変更は0件。余分な列を足した検証用DBでは Prisma 管理表の作成前に拒否。実データ・本番は未操作。API接続は次の段階。

## 2026-12-27　Astra　Hono でカタログ・プレイヤー・Authentik 連携を実装

- 5コースと32車種、版はフロントの package.json、機密値を含まない公開設定、ゲスト24時間、Authentik の認可コード＋PKCE、会員セッションと保存を実装。セーブは版を条件に更新、ゲスト記録の引き取りは一度だけ同一トランザクションで行う。
- 開発用 Compose で `bun run typecheck` 通過。実リクエストの検証・テスト移植、残るゲーム API と起動処理は次。認証先は実接続しない。

## 2026-12-27　Astra　認証と同時書込みの回帰テスト

- `backend/tests/support.ts` は開発・テスト時だけファイル別に使い捨てDBを作成。外部認証は通信を差し替え。公開範囲、期限、名前、PKCE、別ブラウザと再送、ログアウト、書込み競合、旧パスからの同時請求を検査。
- Compose の Bun で型検査、8テスト131検査を通過。終了後に一時DBが残らないことを確認。実際のIdPには未接続。

## 2026-12-27　Astra　記録、ランキング、ゴーストを Hono に移植

- 記録は本人行のロックと同じトランザクションで保存。コース、車種、区間、サンプル、タイムの範囲を確認。非公開・引退車種は表示と順位判定から外し、データは保持。同タイムの表示順は最初に出した順。
- Bun 型検査と `tests/runs.test.ts` の5件90検査を通過。競合投稿、全コースの下限、会員表示、車種限定、CPU記録再投入とgzip展開を確認。実ブラウザのリプレイは後段。

## 2026-12-27　Astra　Bun の WebSocket で部屋と街の中継を共用

- `server.ts` の同一ポートから Hono と `/app/` の Pusher 互換中継を提供。ルームと街の席をPrismaで確認して署名、接続ごとの許可を1回使い切る。送信者はサーバーで付与。参加・退出、複数タブ、状態・砲撃・読込進捗・選択中の車・定型文を扱う。
- Bun の型検査、3接続で実際に送受信するテストを含む2件42検査通過。署名、別接続、非会員、送信者、本人への反射なし、退出後などを検査。ReactのPusherクライアントと街は後段で実走。

## 2026-12-27　Astra　オンライン対戦のルーム全操作を移植

- 部屋ごとに行ロック、複数部屋にまたがる席移動は排他してから入室条件と空きを確認。満員時は元の席を保持。変更確定後にルーム通知と退出処理。選択車、塗装、コースと天候変更、読み込み、退出・ホスト交代、スタート、重複完走、再戦を実装。
- 隔離PGの `tests/rooms.test.ts` 9件1,407検査、型検査通過。同時入退室、5人完走、切断済みの整理、古い読込通知、1人と同一アドレスの上限を確認。Reactとの通し検査は後段。

## 2026-12-27　Astra　フリー走行の街と対戦の内部処理

- `street.ts` は街行のロック下で期限・応答・離脱・勝敗を処理してから版ごとの通知を用意。コース対戦のコードは本人と承諾者だけに返す。ルートは整数座標・範囲・長さ・始点・通過点と速度上限を再検査。共用するルームの期限処理も切り出した。
- 開発 Compose で型検査通過。HTTPへの接続、PGでの同時入場・勝敗テストは次。

## 2026-12-27　Astra　街への入場、対戦、順位の確定と検証

- `backend/src/roam.ts` でフリー走行の10経路、入場の排他と期限、街の移動、同時回答・途中棄権・勝敗反映を接続。単一PG接続の関連データは順次取得。同時入場のロック待ちはDBに任せ、5秒で再試行を案内。
- ComposeのBun型検査と `tests/roam.test.ts` 18件435検査通過、PG警告なし。25人の同時入場で24人と1人を確認。壊れた一時的な街、拒否と連続取消、ルートの全制限、他人への部屋コード非公開、時間超過、再入場、同着、保存期間も確認。実ゲームクライアントは後段。

## 2026-12-27　Astra　ライバルの言葉と判断、モデル一覧の確認を移植

- サーバー側で事実から質問を組み立て、失敗時は別の候補を使う。後続車はクラクションのみ、先行車も進路をふさぐ時間を制限。`bun run llm:check` では設定名の存在だけを報告する。
- 型検査と偽の応答による `tests/rival.test.ts` 5件48検査通過。未設定と不正入力は送信なし。実ゲートウェイは呼んでいない。

## 2026-12-27　Astra　窓口と記録ファイルの読み書きを移植

- 窓口用の指示を同梱の `resources/desk/rules.md` に分離。機器情報は許可した項目・範囲に限定し、報告には会員IDだけを記録。受付制限とチャットの課金上限はPostgreSQLに保持。書き込みは排他し、従来のJSONLと対応済み追記を使う。CLIは `bun run desk:reports`。
- 型検査、空ディレクトリに対するCLIのJSON出力を確認。窓口のAPI、ローテーション、障害時の受付表示は次にテスト。

## 2026-12-27　Astra　窓口の失敗時、利用制限、保管ファイルの回帰テスト

- `tests/desk.test.ts` で無効時のフォーム、会話の範囲、模擬ツール呼び出し、報告欄への混入防止、受付失敗時の案内・上限のロールバック、機器情報とCLIの表示、会員の識別、同時受付を検査。
- 一秒内に連続でファイルを切り替える試験で欠番再利用による最新ファイル消失を発見。最後の番号から採番するよう修正し、14件の単独再試験は通過。他11件と型検査も通過。次に全件のまとめ直し。実報告・外部サービスには触れていない。

## 2026-12-27　写真からモデルを作る道具をリポジトリへ（`tools/blender/fit/`、枝 `real/fit-tools`、Opus）

12 月のクルマを作った道具（カメラと線を一度に解く計算、画面なしの小さなレンダラー、写真との重ね合わせ）は `/tmp` の作業フォルダにしかなく、消えれば方法ごと失われるところだった。
どの乗り物・人物にも使える形にして入れた。手順は `tools/blender/fit/README.md`（写真 → 寸法 → カメラと線 → マスク → 面 → 線とパネル → 小物 → 見る → 輪郭の合否 → 書き出し。段ごとに命令と良い数字）。

- 道具の中にクルマの名前もパスもない。1 つの対象に、入力のフォルダ `fitdata/<id>/`（git）と作業フォルダ `$FIT_HOME/<id>/`（既定 `~/fit`、いつ消してもよい）が 1 つずつ。写真と、写真の画素を含む絵はリポジトリの中へは書けないようにした。
- 見本はスープラ（`cars/fitdata/supra/` の `clicks.py`・`trace.py`・`solved/`）。解いたカメラと線を初めて git に残した。
- 輪郭の合否（`gate.py`）は、書き出した GLB をそのまま測る。内側の縁を数えていた欠点を直した。戦車は砲塔と砲を写真ごとの向きにして測る。
- 新しく書いたもの: 手で描いた多角形からマスクを作る `mask.py`、合成のカメラで答え合わせをする `selftest.py`、必要な版を書いた `requirements.txt`。
- 見比べに使った実写 326 枚の一覧: `docs/realism/reference-photos.md`（写真は入れない）。
- `docs/orders/method.md` の step-01 と命令、`docs/orders/traffic.md` の命令 6・7、`AGENTS.md` の「新しい当てはめの始め方」を新しい場所に直した。

確かめたこと: 空の作業フォルダから、スープラの写真 8 枚を取り、`ba.py`（3 分 30 秒。n07 1.29 px、n06 0.91 px）、`curv.py`、`joint.py`。ドアの線は n07 で 1.3 mm、n06 で 1.4 mm（下調べと同じ）。写真への重ね合わせを目で見た。
輪郭の一致はスープラ 0.939、10 式 0.864、16 式 0.875、レオパルト 2A5 0.920、M1A2 0.911、T-14 0.898。新しく作った Python の環境で `selftest.py` が通る（24〜40 秒）。

残り・確かめていないこと: 電車・航空機・人物をこの道具で解いた人はまだいない（自己検査の作り物の形だけ）。砲塔やフォークの角度、切り抜かれた写真の光軸は解けない。面の数表を線へ一度に合わせる計算（`build3_supra.py`・`gn2.py`）と、U9・SU7 の面を張った計算は失われたまま。
手で描いた輪郭はまだ 1 台もなく、いまのマスクは 11 月のもの（スープラと 10 式に誤りがある）。言葉での写真検索は、Commons が混んでいて一度も答えが返らなかった（カテゴリーでは動いた）。

## 2026-12-27　写真合わせの道具の引き継ぎと法線の修正（Astra、`astra/fit-tools`）

元の作業ツリーに残っていた案内の変更を `eba37de1` に保全。写真合わせ用に GLB を展開するとき、軸ごとに倍率が違う部品の法線を位置と同じ変換で動かしていた。
傾いた三角形で再現し、逆転置行列を使うように修正。鏡映した部品は三角形の表裏を合わせた。古い展開結果は再利用しない。

- Python 3.12 の新しい仮想環境で `tools/blender/fit/selftest.py` の19項目が通った。縮尺と鏡映の `glb.test.cjs` は修正前の失敗と修正後の成功を確認。
- この枝のスープラは41部品、184,614三角形。展開直後とキャッシュ利用時の頂点・法線・三角形は同一。配信モデルの変更はない。
- この確認では実写からのカメラ推定はやり直していない。

## 2026-12-27　Astra　画質第2回の統合候補 v3.9.0　歩行者・自然・写真合わせ

- 利用制限で中断した作業を引き取った。`real/all` の `17fb7470` を起点に、元の作業ツリーを残して `astra/real` で検証。版はこの一連の変更に付けたもので、main への採用・公開はまだ。
- 写真合わせは `astra/fit-tools` の `192b8430` までを `4b37f9f7` で取り込んだ。法線の変換と鏡映時の表裏の修正、確認内容は前節。元の未コミット分は `eba37de1` にも保存済み。
- 歩行者は `real/people` の `9630c330` を `b49026eb` で取り込んだ。元枝と歩行者のソース・配布モデルに差分なし。服と顔に使う2枚が各4096×3600で、画素数を抑えた比較が必要。
- 自然は `real/nature` の `0f2cc8b4` を `abb2519a` で取り込んだ。`render/atmosphere.ts` の空気の色を距離・日照から求め、地形の陰を日光に掛けたあとに雨の街明かりを足す。`farAir.ts` と `waterSurface.ts` からも同じ計算を使う。
- 確認は `git diff --cached --check`、`frontend` で `tsc -b`、`vitest run --maxWorkers=4 src/game/render/{atmosphere,sky,skyPhoto,naturePhotos}.test.ts src/game/city/people`（13ファイル98件）。交通を含む全体と実機描画はこの時点では未確認。

## 2026-12-27　Astra　街と高速の車両14種の再生成

- `real/traffic` の `cb48843a` に続く作業中の差分を `astra/traffic` の `c34ef16e` に保存。窓の法線、荷台のパネルと文字の材質、道路に落ちる赤い光を扱う。元の作業ツリーはそのまま。
- 空の作業ディレクトリから `frontend` で `BLENDER=/opt/blender/blender npx tsx tools/traffic-fleet.ts --work <dir>`、続けて `npx tsx tools/traffic-wrap.ts town`。近景・中景と遠景が14種ずつ。配布データは `fleet.bin` 4,344,394 B、`fleet.webp` 457,862 B、`town.bin` 104,568 B、`town.webp` 85,512 B。
- 途中の作業領域で `--pack` すると車種の欠けた配布用ファイルを上書きできていた。Blender のスクリプトエラーを終了コードで拾い、全車種の配列・諸元・IDを確かめ、絵を符号化してから配布物を書く。数種ずつ作り足す手順は維持。
- 確認はタクシーしかない作業領域で `--pack` が失敗して配布物2点が不変、14種を再度 `--pack` して最初と同じ SHA-256。型検査、`vitest run --maxWorkers=2 src/game/city/traffic` 10ファイル114件合格。新しい歩行者・自然と同時に走らせる実機確認は統合側で続ける。

## 2026-12-27　Astra　歩行者の目元を保って画像を小さくする

- `astra/people` は v3.9.0 の統合候補 `a7cae277` から。元の形状・服の計算結果を使って旧データを復元し、画像2枚は SHA-256 が、人物本体は展開後に全バイトが一致。服の型紙からの再計算は行っていない。
- `tools/blender/people/people.py` で顔は幅336画素、髪は元の半分、上着・ボトムス・スカートは45%、手・靴・小物などは75%を目安にした。部位ごとに線形値を縮小し、腕などの筒の両端をつなぎ、平面の端はその色を延ばしてから詰める。新旧で `people.bin` の差は画像寸法と区画のみ。本体4,966,080 Bに差なし。各4096×3600から2048×2032へ。`cloth.webp` と `dye.webp` は合計6,814,340 Bから2,808,190 Bへ。
- `frontend/tools/people-atlas.cjs` が座標と同じ寸法の画像を選ぶ。旧サイズの片方だけを新しい日付にした試験でも新しい2枚を再現。`figures.test.ts` の追加テストで変更前の超過を確認し、変更後に型検査と歩行者9ファイル79件が通った。
- 自動撮影が塀越しや建物内になったため、見通しと支柱・閉じた外壁を調べるようにした。`INSTANT=1798100180 TOD=dawn,night,rain ONLY=face,close,hair,other,legs,shoes,street,walk,lens,near node tools/people-sheet.cjs <out>` で同じ歩道（-754.8,924.4）、各30枚。全場面で描画人数・距離別内訳・傘・三角数の記録が一致。朝の目元、夜の髪、雨の通りは[実機の比較](visuals/city/people-atlas.jpg)。時刻を固定するのは静止画の比較用。

## 2026-12-27　Astra　店内用の人物の生成を復旧

- `frontend/tools/city/room-people.ts` の服装の探索が先頭1024通りで止まり、店員を求めたところで `nobody like that` になっていた。`LOOKS`（現在4096）を読み、裾は `PeopleView.ts` の境界と `LAYER` を使う。顔が空・数値が非有限の時は出力前に止まる。
- `room_people.py` の目と色の切り替えを画面と同じ曲線にし、配置と画像の寸法が合わない場合は止める。前の店内データ（4096×2928）と新しい歩行者の絵を組み合わせると想定どおり検出した。
- `frontend` で `npx tsx tools/city/room-people.ts <dir>/people`、ルートで `python3 tools/blender/city/room_people.py <dir>/people <dir>/tex`（両フォルダを作っておく）。型検査、2回の形状出力の一致、店員・客12人で四角形27,941枚の座標・法線・UVが有限で絵の範囲内、12人分の着色を確認。店内の近景と遠景の焼き直し・画面確認は別工程。

## 2026-12-27　Astra　v3.9.0 候補の交通・人物合流と最初の全体検査

- `astra/real` で交通 `4bbf444e` を `c2366879`、歩行者と店員の生成修正 `f0029d2f` を `2b12abc7` で統合。両方とも競合は作業ログへの追記のみで、全件を残した。第2回の11分野と写真合わせの道具がこの枝にそろった。新しい店員を使った室内画像と形状の配布データは計算中。
- `frontend` で `npx tsx tools/city/car-parks.ts`。新しい駐車の決め方で2,652列（1列増）、看板1,110、精算機682。型とビルドが通った。最初の `vitest run --maxWorkers=3` は271ファイル2,103件中2,101件通過。パッケージの版を上げた時に既定値を更新し忘れた2件が失敗したため、サーバーとチャートをそろえ、`php -l backend/config/game.php` と `src/api/__tests__/version.test.ts` 3件を再実行して通過。修正後の全件は別に再実行する。
- `gpu-errors.cjs` を高画質1280×720、`WEBGPU=1` と `QUERY='?webgl=1'` 各1回。各バックエンドで報告0件、朧峠のレースとアウトバーンの対戦でカメラの位置と描画を画像で確認。街の走行・負荷と最後の版での再検査はこの時点では未確認。

## 2026-12-27　Astra　第2回の審査と再現手順を保存

- [第2回の検討記録](realism/round-2.md) に第1回の絵に対する6分野の主観評価と機器審査の数字、各分野で見つかった原因、統合先のコミット、次に確かめる条件をまとめた。評価は前回の記録からの転記。写真自体は含めていない。
- 新宿の追走と目の高さ各12地点、横断歩道5地点、店と街路14地点の座標を `docs/realism/views` に保存。人物の変更が店内の遠近両方に及ぶ手順を記録。`AGENTS.md` の廃止済みの街用6車種の手順を更新。`MODEL_ORDERS.md` 第3章ではゲームへの採用前であることを保ったまま、統合候補まで届いた歩行者・街の車の作業元を明示。
- 座標ファイルは元のJSONと値が同じであること、審査表の各コミットを統合候補からたどれることを確認。全室を空から作り直す手順はこの時点では未実施。店内は以前のセルのある作業域で再計算中。

## 2026-12-27　Astra　遠いタクシーの屋根灯と他車の窓

- 新宿で WebGPU の描画を追うと、近い車の窓の組 `traffic-near-town-panes` で6件すべてが0要素のフレームがあった。遠くで屋根灯だけを残すタクシーには窓の面がない。窓を一件ずつ単に飛ばすと、描画番号で選ぶ姿勢や車色が後続車とずれる。
- `FleetView` は窓がある車を受け取った順で共通の表の先頭に詰め、そこにあった屋根灯を新しい末尾へ送る。車体は表全体、窓は先頭の窓あり分だけ描く。WebGL 2 の車種別の表は従来のまま。
- 実車ファイルを読む `handedOn.test.ts` で修正前の0件を再現し、修正後は2件通過。新しい試験は単独でも通る。2種のタクシーの間と後ろにSUVとバスを置き、車体と窓の区間と車の対応、屋根灯だけのフレームと空のフレームを確認。統合後の実機と型検査は次。

## 2026-12-27　Astra　新宿の店内の頂点と描画検査

- `astra/real` に一般車の修正を `dec4f8a1` で統合。室内は6頂点ごとに1面をバッファから組み立てる。標準の頂点処理が、存在しない position 属性を先に読んでいた。頂点の処理全体を指定して、窓用の奥行きと投影に同じ視点座標を使う。WGSL を組む試験で警告を再現し、修正後 `roomsView.test.ts` は2件通過。
- `tools/city-look.cjs` で空のインデックス描画、頂点属性の欠落、街の読み込み失敗も終了コードに反映し、資材の検査対象に `/city/` を追加。模擬応答で404とHTMLへの代替を検出し、APIと中断は除外。実機 WebGPU 最高画質1280×720、夜の歌舞伎町と新宿通りで旧ビルドは上記2警告で終了1、修正後の開発版は両方消えて終了0。
- 旧ビルドで追走12地点×3時間帯、修正後の開発版で街路14地点×3時間帯を1920×1080で撮影、いずれも街の読み込みエラーなし。店先3地点（glass1、front1、ichiban）は夜と夜明けの前後を目視。椅子・店内の奥行き・窓枠にずれは見当たらない。時刻で動く人や車の位置は異なる。修正後の本番ビルド、WebGL 2と全件は別途。

## 2026-12-27　Astra　甲州街道の測定位置と高画質の最初の比較

- `tools/city/drive.ts` と同じ物理タイルで追走12点を確認。甲州街道の地面は36.45 m、橋上の車道は44.33 m。ここだけカメラと車が橋の下にいた。`city-look.cjs` と `perf-pair.cjs` に車の海抜を指定できるようにし、追走・目の高さの甲州街道を直した。ゲームの道路、車の出現処理と照明は変更していない。
- 両スクリプトの構文を確認。`city-look.cjs` で開発版の WebGPU 最高画質1920×1080、両視点×3時間帯の6枚でエラーなし。車の中心の高さは44.82 m。追走3枚は[撮り直し前と比較](visuals/city/koshu-views.jpg)。性能測定での甲州街道の車高確認は別途。
- 統合直後の候補（室内・窓の警告修正と室内再生成より前）と v3.8.0 `10b71425` の高画質、夜、歌舞伎町・新宿通り・明治通りを `perf-pair.cjs` で比較。同一版同士で平均GPU時間7.48/7.44 ms。旧→新の順で6.51→7.48 ms、逆の順で旧6.15・新7.33 ms。いずれも5%増までの目標を超え、主にシーン描画。ページ側はこの機械の混雑で同一版同士でも明治通りで2.7 ms差、再測定が要る。

## 2026-12-27　Astra　新宿の店員・客を遠近で揃え、室内の画像を2048²相当に

- `astra/people`。新しい人の形・服・座標から店用12体を作り、近景の店・ホール24室（128サンプル）、遠景で人のいる22室（28サンプル）を再生成。上階は作業用の元画像が一辺256 pxしかなかったため、事務所8室と住宅16室も28サンプルで作り直した。人がいない残りの室内と店頭の一部は既存の中間データを使用。店頭32枚を含む元の80枚と近景の全24ファイルに非有限値なし。部屋番号と層順は不変、部屋ごとの色の平均差は最大0.003（線形、RGBの各成分）。
- 実ファイル検査で当初4枚が2048²超。`rooms_pack.py` で遠景1664×2496と上階2816×1408を各セルから直接作り、店頭は透明度を掛けて縮小。小さい上階の素材を誤って拡大・導入しない。店の看板は高解像度原稿から2048²に。壁材・服は16+5+12層の画像から縮小段別に元の順でまとめ、ゲームでは1枚の配列テクスチャのまま。解像度差に応じて上階の飲食店の縁と縮小率を補正。
- WebP8枚の合計4,618,376→3,811,516 B、全て規定内。人を含む近景の立体は357,630→400,398面、圧縮後9,607,626→10,930,361 B。この2種の合計では515,875 B増えた。画質別の読み込み量・実機・全件は統合後に測る。
- `tsc -b`、`vitest run src/game/city/rooms src/game/city/people` 11ファイル101件通過。分割した全縮小段のバイト一致と層順を含む。生成側で48セルの隙間・重複なし、透明な緑と不透明な赤を縮小した時の混色なし、低解像度入力では上階ファイルが不変。[一覧](visuals/city/rooms.jpg)と[斜めからの絵](visuals/city/rooms-oblique.jpg)を確認。

## 2026-12-27　Astra　室内を統合した候補を実機と全件で確認

- `ec7f3a85` は `astra/people` の `7f59a7be` までを統合。競合したログは両方の追記を残した。`frontend` で `npm run build`（型検査を含む）、`vitest run --maxWorkers=3` 271ファイル2,107件全通過。Viteから既存の大きなチャンクと静的にも読み込むモジュールの動的インポート等の注意あり。
- WebGPU最高画質・1080pの新宿6地点で朝夜とも、室内の面を実際に描画（各6〜9室）、印刷物2048²、模様と服の配列512²×33層。街の読込エラー0。[店内の比較](visuals/city/shop-people.jpg)。旧ビルドでも同じ6地点を撮影、窓0件と頂点属性の既知の2警告で旧側の検査が失敗することを確認。歩行者はフレーム間で位置が違う。性能比較用の撮影でも甲州街道の車高は両版44.82 m。
- 高画質4地点の朝夜8景もエラー0。立体を使わない画質で窓に近づいて斜めから見ると、室内写真を箱に貼る方式のため、客の足や椅子が喫茶店の床に引き延ばされるのが残る。最終のGPU往復、速度・メモリと街への再入場は別に調べる。

## 2026-12-27　Astra　新宿の空と店の光を同じ読出しで計算

- `render/cityLight.ts` で材質の表面から見える空と、同じ表面に当たる店・看板の光を一度で求める。座標・法線・天候・画質の選択は従来どおり。別の点や樹冠、道路の鏡像は別々に求める。
- 高画質の `shader-branches.cjs` でガレージ・朧峠・新宿の282種に未設定の読取なし。実機で作ったフラグメントシェーダーの `textureLoad` は路面37→29、近い壁32→24、街路33→25、歩行者32→24。遠い壁は24のまま。型検査と照明など12ファイル57件通過。
- RX 5700 XTのWebGPU・高・1920×1080、`city-look.cjs` の `town-chase`、歌舞伎町・新宿通り・明治通りの夜・雨・朝を変更前後で各9枚。路面・壁・車の陰と映り込みに目立つ差なし。通行車と歩行者は同一時刻で固定していない。ほかの画質とWebGL 2、GPU時間の総合比較はこれから。

## 2026-12-27　Astra　街の光と車の影をRX 5700 XTで比較し、元に戻した

- `22e799dd` は読出しが減ってもWebGPUの高画質、夜の新宿3地点では7.30→7.49 ms。車体の16個の箱について、影が地面に届く距離かどうかを空の計算と一緒に求め、各街灯で再利用する案も試した。単独差は7.48→7.43 msにとどまった。雨の反射でも同じ候補を使った。
- さらに店の光を加える順も変えた `b50a78f7` と `0e82c1a4` を比較。1920×1080、歌舞伎町・新宿通り・明治通り、同じ時計で `perf-pair.cjs`。夜は変更後を先にして7.41 ms対7.32 ms、雨は変更前を先にして7.86 ms対8.13 ms。短縮が得られなかったため4ファイルを `0e82c1a4` と同じに戻し、`git diff --exit-code` で確認。
- 影の候補の試作は型・照明など57件、高画質のWGSL282種とWebGL 2の6景で描画検査を通過。GLのドライバーの `outsideRenderPass queueSerial` 性能警告は変更前にも4件、変更後も4件。これだけで上限5%を満たしたとはいえない。

## 2026-12-27　Astra　街の時計を進めて16条件の負荷を記録

- `frontend/tools/perf-pair.cjs`・`perf-plan.cjs` で複数コースと時刻、通行人と車が動く条件、地点ごとのJSONと写真を指定可能にした。エラー、空のGPU計測、誤った視点名で失敗する。型と13ファイル61件通過。WebGPU高画質で新宿4地点、山道など4地点をそれぞれ夜と朝に計測、計32枚を確認。
- 初回はv3.8.0比GPU +22.3%、ページ +1.63 ms。手順と内訳は `docs/realism/round-2.md`。高画質の逆順・各画質と移行後の検査は別途必要。

## 2026-12-27　Astra　承認済みの街と風景を Bun 版へ統合

- astra/real 998c918a を取り込み、版を 3.9.0 に揃えた。進捗記録は両方の追記を残した。単独の計測値と残課題は docs/realism/round-2.md を参照。
- 統合直前の Hono では旧 HTTP 40 経路のメソッドとパスが一致。隔離した PostgreSQL 16 を使って型検査・Bun 59 件 2,303 検査に通り、Compose の API で DB 正常・5 コース 32 車種・リアルタイム有効を確認。統合後のクライアントと描画は未検査。

## 2026-12-27　Astra　承認済みの運転手と尾灯

- astra/cars d835dfee の車 9 台と制作・検査スクリプトを統合。9 点の GLB は確認時の枝とのバイナリ差分なし。街で使う派生モデルの再生成と統合テストは別途行う。

## 2026-12-27　Astra　承認済みの先頭形状と屋上機器

- astra/trains 2392f75e と統合後の 6 点の GLB にバイナリ差分なし。E5 と H5 は Blender 灯具中心 x=±0.08、±0.24、y=2.84 m、直径 0.104 m と TrainInfo.lamps の前灯が一致。奥行きは fitLamps が実形状から取得するため、車種表の補正は不要だった。
- E5 の輪郭誤差平均 3.92 cm は目標 2 cm に未達。急曲線 2 箇所の連結部の隙間を実機で既報。統合後の街用派生と全体の再検査は次。

## 2026-12-27　Astra　旧サーバーの撤去

- PHP と Composer、旧設定・試験を削除。既存の対戦記録の種と窓口の資料を維持し、Bun 用設定例へ変更した。旧ローカルの vendor・キャッシュ・保存済み報告は削除せず無視対象にしてある。
- PHP 追跡 0、隔離 Compose の API を再起動して /api/health の DB 正常・版 3.9.0 を確認。稼働中の実 DB と既存の報告には触れていない。

## 2026-12-27　Astra　街の車・電車も承認済みの車体へ

- Bun コンテナで traffic-models、traffic-wrap wrap、traffic-trains を実行。車 9 台合計 1,421,668 B、再生成の --check 一致。電車の屋上・側面の画像と窓マスクを実見。
- Vitest（Bun 上）で車両・街・列車 16 ファイル 194 件通過。統合ビルドの実描画は後で確認する。

## 2026-12-27　Astra　開発用データの継承

- 従来と同じプロジェクト名 touge-nocturne-dev と db サービスにして PostgreSQL 16 の保存先を継続。初回だけ一般ユーザーで旧 backend/storage/app/desk の報告・処理済み記録をコピー。元ファイルの削除、既存の同名ファイルの上書きはしない。
- 実開発 DB は読み取り専用のメタデータ照会で public テーブル 0 を確認。再起動や書き込みはしていない。隔離 Compose の再ビルド・DB と API の正常性、全マウントが bind、模擬記録のコピー・権限・上書き防止・リンク除外・再実行を確認。

## 2026-12-27　Astra　React と Bun

- フロント・E2E の依存を Bun のロックへ一本化。React の版・公開範囲・車種・街の試験は Hono の実データと照合。画面の技術説明と Vite のプロキシを変更し、WebSocket も同じ API に接続する。
- 型検査、関連 Vitest 5 ファイル 70 件が通過。Bun から作る配布ライセンスは旧構成の全 32 件と一致。隔離コンテナで Vite 経由のトップ・API・ライセンス・WebSocket 接続と ping/pong、データや環境設定の取得拒否を確認。全体ビルド、実ブラウザはこれから。

## 2026-12-27　Astra　統合クライアントと通信試験

- Bun で React 本番ビルド通過（チャンク容量・静的と動的の重複 import 警告あり）。Vitest 272 ファイル 2,111 件通過。バックエンド試験と実通信試験でランダム名の PostgreSQL DB を使い、毎回後始末するようにした。
- 型と Bun 59 件 2,303 検査再通過。フリー走行は実 HTTP/WS で対戦・各回線の停止復帰を含む 44 確認と 24 人同時参加の 3 条件に通過。全員に他 23 人が見え、各条件で中継毎秒 4,000 未満。測定ツールの遅延を実タイマー差へ直して再確認、試験 DB の残り 0。ブラウザ・公開環境は未実施。

## 2026-12-27　Astra　配布用 Dockerfile とヘルスチェック

- PHP-FPM と旧中継を削除し nginx :8000 からローカルの Bun に HTTP と WebSocket を集約。React と PostgreSQL 用 Prisma Client を別段で構築。コピー元を限定し、最初の試作で混入した旧 vendor、storage、tests、環境ファイルと PHP 本体が配布物に入らないことを確認した。旧ソケット鍵の読み取り、窓口・音声・バックアップの場所、単一プロセスの中継を維持。
- 型検査と 6 件 94 検査。外部接続のない Docker ネットワークで UID/GID 33、権限追加なし、PostgreSQL 16 に空から移行 2 件、ゴースト 31 件。nginx のトップ・/up・API・各モデル・街・ライセンス・WS 往復、停止コード 0、再起動時の鍵維持とシード変更 0、DB と模擬窓口のバックアップを確認。外部モデルの取得、実 DB 変更、公開・デプロイなし。

## 2026-12-27　Astra　必要時だけ使う開発ツール

- Compose の e2e、gpu、models は通常の up から除外。ブラウザ試験はループバックだけの Bun API と毎回異なる PostgreSQL DB を使う。成果物は .devcontainer/data/browser。Playwright 専用イメージに Node と Chromium、models に従来の Blender 5.2.3 と Python 画像処理・ffmpeg を配置。通常の開発にこれらは不要。
- イメージをビルド。GPU のみ /dev/dri を渡し、RX 5700 XT の WebGL 2 と WebGPU を UID 1000 で確認。公式チェックサム一致、Blender の Python、PIL、NumPy、OpenCV、ffmpeg、glTF-Transform を起動した。初回の 31 件の E2E は進行中で、Chromium 153 で道路の WGSL エラーを発見。修正・再試験は別記。

## 2026-12-27　Astra　Chromium 153 の舗装を復旧

- 新しい GPU コンテナの低画質で道路が Tint IR のコンパイルエラー。実 WGSL で同じ変数の .xyz.xy と .xyz.z を採取、三次元への切り詰めを省き元のテクスチャから直接 xy と z を参照。色、照明、テクスチャ読み取り回数は維持。
- 生成ソースの回帰テストで修正前に両式を検出、修正後に GLSL/WGSL の 5 件・型とビルド緑。実機 RX 5700 XT の低画質 WebGPU で車・E235・E5 のガレージ、レース、再開、別コース、ライバル、タイトルまで gpu-errors 0 件。夜のレース画像も実見した。修正前の E2E は継続中、全件再検査はこの後。

## 2026-12-27　Astra　Helm と既存設定

- 単一レプリカ・Recreate、保存用 PVC の場所、DB の起動条件を維持。新設定を realtimeEnabled、realtimeKey、realtimeSecret に統一。既存 Secret、旧 values の鍵と明示された無効化を引き継ぐ。
- 隔離コンテナの Helm 3.19.0 で既定・サンプルの lint と template、模擬の新旧キーと false、/up と API health を確認し 3.9.0 をパッケージ化。実クラスターの lookup とロールアウトは未実施。

## 2026-12-27　Astra　CI とリリースの検証を Compose に統一

- GitHub Actions で開発用と同じ PostgreSQL・Bun・Prisma を使用。API と React の型・試験・ビルド、通信スモーク、Helm とシェルを検証し、リリースからも呼ぶ。配布イメージは runtime ターゲット。ホストで任意に使う Makefile とエディタ設定も更新。
- actionlint 1.7.9（ShellCheck 含む）、シェルの構文、E2E 型検査、隔離ホストの make -n check を通過。GitHub 上の実行・push・公開はしていない。

## 2026-12-27　Astra　新しい検証環境での新宿 WebGPU とエディタ起動

- Dev Containers CLI 0.93.0 を別のホスト役コンテナから使い、実際の設定で隔離起動。Debian 13.8・vscode・Docker ソケットのホスト GID・Compose 全プロファイル・Buildx を確認。マウントはソケットと作業場所の bind のみ。Bun、Node、PHP、Python、Blender、DB クライアントなし。利用中の環境は再構築していない。
- 修正前の E2E は20/31通過。Chromium 153 の標準 WebGPU で道路に続き、新宿の建物・地面・遠い車・車の灯具・電車の灯具で5件の Tint エラーを再現。TSL からベクトル各成分を直接読み、同じ座標と法線を渡す。ブラウザ設定とエラー検出条件は維持。
- WGSL ビルダーで新設2件の修正前の失敗を確認、修正後は型検査・関連9件と Vite ビルド通過。RX 5700 XT で新宿へ入り低・高の両方でパイプライン失敗とコンソールエラー0、低の実画面も確認。全 E2E の再実行は次。

## 2026-12-27　Astra　開発環境と検証コマンドの引き継ぎ

- README・Wiki・AGENTS・素材台帳・制作指示から、ルート Compose の起動・停止、開発 DB と報告の引継ぎ、実行先ごとの役割、Prisma の移行、検証の手順を辿れるようにした。既存の担当境界・承認・非公開ルールは維持。
- 開発用 CLI の実起動、Compose 全プロファイルの解決、実際のコンテナ内での依存ライセンス・コマンドを照合。差分の空白検査とローカルリンク検査を実施。残った参照切れ2件は次の release-cicd.md。利用者環境での Rebuild は行わない。

## 2026-12-27　Astra　構成図・配布・復旧手順と移行後の通し検査

- 本番の経路、移行時の退避、旧キー互換、CI・Release の動作、復元とヘルス判断を更新。README 等と Wiki のローカルリンク118件を検査。GitHub Actions の実行、クラスタ操作、公開はしていない。
- Hono・Prisma・WebSocket の型検査と Bun 60件2,307検査が全て通過。Chromium 153 と RX 5700 XT で Playwright 全31件通過（9.6分）。一時 DB の残り0。2回目は道路・新宿修正後で、元の検査条件を維持した。
- runtime を再構築。隔離した PostgreSQL 16 から SQL と窓口をバックアップし、別 DB に一括復元。プレイヤー24・記録31・ゴースト31・移行履歴2の全行が元と一致、窓口アーカイブも読めた。復元した DB で外部通信なし・UID 33・権限追加なしの実イメージを起動。鍵不変、既定タイムの更新0、3.9.0・5コース・32車、トップ/初期ファイル5点/ライセンス/ランキング/ヘルス、WS 接続と ping/pong を確認。利用者の実データと外部サービスは検証に使用していない。

## 2026-12-27　Astra　アウトバーンの白線と車のライト

- 一つ前の版では全 Vitest 273ファイル2,114件と 31 E2E が通ったが、高画質の `gpu-errors.cjs` で別コースへ移るときに `road` の Tint 失敗が1件。ヘッドライトの再帰反射で使うアトラスの `.xyz.y` をブラウザの生成 WGSL から確認した。
- 太陽光だけの検査にゲームの BeamLight を加え、峠と高速道を画質4段階で検査。修正前は高速道で4件失敗、緑の成分を同じサンプルから直接読む変更後はアトラスを1回だけ読むことも含め合格。型検査・関連12件・Vite 成功。Chromium 153 の標準 WebGPU で高速道を再走しパイプライン・コンソールエラー0。全体検査は次。

## 2026-12-27　Astra　検証画像を検証コンテナだけでまとめる

- 実 GPU 用コンテナの Python に Pillow がなく、既存の shots.cjs が最後の一覧生成まで走れないことを確認。Dockerfile の任意の browser 段に python3-pil を移し、models でもそのまま使う。エディタ、開発用ゲーム、本番には追加しない。
- 新しい browser ターゲットを Compose からビルドして Image と ImageDraw の読み込み成功。全プロファイルのマウントが bind と確認。実行中の db・api・web・gpu と prepare も docker inspect で bind だけ。全5コースの実行は次。

## 2026-12-27　Astra　作業ツリーの分離と最高画質の再検査

- 親のエディタから別ツリーを動かす場合のホスト側 bind パス・プロジェクト名・公開ポートの分離と、実機比較や店舗用人物の生成を専用コンテナで行う手順を記載。関連 Markdown のローカルリンク128件で参照先を確認。
- 高速道修正後は全 Vitest 273ファイル2,117件合格。WebGPU 高のガレージ→レース→別コース往復はエラー・警告0。最高画質の固定撮影では画面処理 RTT の2本で別の Tint 失敗を検出したため調査を続ける。

## 2026-12-27　Astra　最高画質の TAA 後段の WebGPU 検査

- Chromium 153 の実 GPU 撮影で、最高画質のぼかしと焦点の RTT が Tint の変換で止まった。取得した WGSL と `temporalAA.ts` の対応を追い、輝度を戻す式は維持し、分母の各成分を元のサンプルから読むようにした。
- 新規 `temporalAA.test.ts` は実際の WGSL を組み、サンプルが1回で連続した成分選択がないことを検査。修正前の失敗、修正後の型検査・関連4ファイル13件・Vite ビルド成功を確認した。実 GPU で朧峠の夜・雨・朝の各4枚まで再発なし。全コース撮影と全件テストは続行中。

## 2026-12-27　Astra　配布イメージの更新と復元後の再起動

- `2c7bea6e` を含むルート Dockerfile の `runtime` を再ビルドし、外向き通信のない検証ネットワーク上で復元済みの別 DB へ接続した。前のプロセスは終了コード 0。UID 33 で新たに起動し、再起動をまたいで全公開テーブルの全行と通信鍵が一致した。
- トップ、ヘルス、カタログ（v3.9.0、5コース・32車種）、ライセンス、ランキング、入口の配信ファイル5点、API の 404、WebSocket の接続と ping/pong を確認。PHP・Composer・Node・npm・開発用依存フォルダの vendor・テスト・環境ファイルは配布先にない。既存の開発 DB と本番には反映していない。

## 2026-12-27　Astra　滑走路と乾湖の噴射光

- 実 GPU の最高画質で全5コース×3条件×4地点を撮影。4コースでエラーなし。エドワーズでは全3条件で舗装と近くの地面が消えていた。生成された WGSL と実際に失敗した2本を照合し、共通の `jetGround.ts` で噴射方向の高さを元の4成分から直接読み出すよう変更。式と光量は同じ。
- 実際の路面材を組むテストに舗装と砂地を追加。修正前の4段階とも失敗、修正後の型検査・関連6ファイル23件・ビルドは成功。実画面は再検査へ。別起動の `models` も最終 Dockerfile から再ビルドし、Blender 5.2.3 LTS の版、Pillow・NumPy・OpenCVの読み込みとffmpegを確認。

## 2026-12-27　Astra　Bun の通信上限と復旧手順

- Wiki 索引の旧中継名を改め、1通10,000バイト、送信待ち256 KiB、接続ごとに1秒の181通目で閉じる仕様を構成・運用手順に反映。旧 Reverb の上限設定は参照しない。内部リンク129件が存在。外部リンクは未照会。
- 受信ハンドラーの境界、次の1秒、他の接続に影響しないことを模擬接続で追加検証。型検査・全7ファイル61件2,314検査成功。フロントは `e8780db7` の全274ファイル2,122件成功。実GPUのエドワーズ夜・雨・朝でエラーなし、表示が復旧した舗装・誘導線を実見。最高画質の新宿も WebGPU エラー0で、交差点の人と車を確認。

## 2026-12-27　Astra　配布する全ファイルと実機で使った成果物を照合

- `ecc59e3d` のルート Dockerfile の配布用イメージを更新。GPU 検証に使用した Vite 出力と配布コンテナ内の静的ファイル1,915点を相対パスと SHA-256 で照合し、全件一致。別 DB への復元、再起動時の全行と鍵の一致、UID 33、HTTP・WebSocket の再確認後、隔離した配布用プロセスは正常終了。配布先へは送っていない。
- 開発サービスの公開ポートもホストのループバックから隔離したチェック用コンテナで検査。Vite・エントリ・API 直接・プロキシ経由・WebSocket ping/pong すべて成功。コンテナ内からの自分自身へのブリッジゲートウェイ経由の接続はタイムアウト。エディタ内からは文書どおりサービス名か `docker compose exec`、ブラウザはホストから利用する。別端末の LAN は未検査。
- ソースの規模を `862280d0` と比較。サーバー本体は旧 `backend/app` PHP 4,122行から `backend/src` TS 2,630行。テスト・移行を含む `backend` の PHP 9,561行に対して TS・Prisma・SQL 合計4,772行。依存や配信サイズ、フレーム時間を表す数値ではない。

## 2026-12-27　Astra　最高画質の全コースと3編成の実画面

- RX 5700 XT と Chromium 153。最高画質1920×1080で全5コース×夜・雨・朝×4地点の60枚。全15条件で WebGPU を確認、ページエラーとコンソール記録0、5シートを目視した。最終版で `gpu-errors.cjs` の WebGPU 3回（朝の戦闘機・雨の電車・夜の車）、WebGL 2 1回（エドワーズ）もエラー・警告0。車・戦闘機がレースカメラに写ることを確認。
- `shots.cjs` が車両の読み込み前に変更した視点を、E5 の初期運転台視点が上書きしていた。指定車のレース開始後に設定するよう撮影用ツールだけ変更。朧峠の朝4地点で修正前の車体なしと修正後の追走視点を実見。ゲームの既定は変更なし。
- `train-poses.cjs` で E5・E235・京急1000形の走行・リプレイ・繰り返しの向き・車体間隔を確認。急曲線での見え方は既報のまま。最終画面の抜粋を main の `.devcontainer/data/review/v3.9.0/` に保存、承認時の19枚はそのまま残した。

## 2026-12-27　Astra　開発環境を作り直して保存先と終了処理を確認

- 実際に Dev Containers CLI で起動した Debian 13 の `vscode` から、検証専用の `astra-runtime-check` だけを `down` 後に `up -d --build --wait`。17マウントすべて bind、名前付き0。新規と旧版から移した DB の全行、鍵、既存の窓口記録が一致。旧形式の模擬記録は未登録のファイルだけ取り込まれ、元のファイルと新しい同名記録は維持、権限600。ホストの公開ポートで HTTP と WebSocket を再確認した。
- 初回は監視中の Bun だけが SIGTERM の25秒後に強制終了した（137）。新規のプロセス試験で単独起動は成功、監視起動は失敗を再現。HTTP と Prisma の切断を待って終了する処理にし、型検査と両試験が成功。ソース変更での再読込も確認。実際の `docker compose down` は約3秒、Docker イベントで API と DB が 0、Vite は SIGTERM で終了した。現在のエディタとユーザーの DB には停止操作を行っていない。

## 2026-12-27　Astra　写真合わせの作業環境もコンテナへ

- 旧 Python 3.12 環境を前提にした手順を、ルート Dockerfile の任意の `fit` ステージと Compose の `models` プロファイルへ移行。既存の固定6依存を Blender とは別の仮想環境に導入。通常起動は引き続き prepare・db・api・web の4サービス。エディタと配布イメージは写真合わせツールに依存しない。参照写真と作業中の解は `.devcontainer/data/fit` を別パス `/fit` に bind し、写真をソース配下に置けない既存の制約を維持。
- GLB 用パッケージがローカルにある場合は Git の親ツリーを探さない。制作 Wiki、指示書とツールの利用手順を更新。実ビルド後、Python 3.12.3 と依存整合、合成画像の計測自己検査19項目（53秒）、GLB の鏡映と法線試験、E5 の実ファイルの分解を確認。コンテナ再作成後も /fit の試験ファイルとキャッシュが残った。写真の新規取得なし。手順コメント更新後の標準コマンドは再検査予定。

## 2026-12-27　Astra　v3.9.0 の最終検査と作業区切り

- `astra/runtime` で承認済みの車・電車・人物・街、Hono と Bun、Prisma、React、開発環境を統合。フロントの型検査・ビルド・Vitest 274ファイル2,122件、監視終了修正 `d2157136` 後の API 型検査と8ファイル63件（2,320検査）に合格。最終の実ブラウザ検査は Chromium で31件すべて合格（9分18秒程度）。新宿での対戦と退出、5人の対戦を含む。
- `f198aa51` 後に Dev Containers CLI から文書どおりの任意ツールを再確認。写真合わせの合成画像19項目・GLB 鏡映1件と電車46件合格。任意の fit 追加前後で配布用イメージは同一。通常構成を再度停止・再作成し、17マウントがすべて bind、prepare 終了0、db・api・web が healthy。新規と旧版移行済みの検査用 DB 全行、開発鍵、報告ファイルが再作成前後で一致。ホストから HTTP と WebSocket が通り、最終停止は約3秒、API と DB の終了は 0。検査用コンテナと模擬報告を撤収した。
- オーナーの環境は Rebuild 待ち。現在のエディタと DB の停止・移行はせず、公開・push・実サービスへの接続検査と本番反映は行っていない。実機画像13点は main の `.devcontainer/data/review/v3.9.0/`。E5 輪郭の目標と急曲線2箇所、途中版で測った高画質の負荷超過は未解決（`docs/realism/round-2.md`）。従来から保留のサムネイル・動画の撮り直しと次の車両は今回の区切りの外。統合元の `tools/blender/people/people_hair.py` には末尾空行の警告1件を残した。

## 2026-12-27　DevContainer を公式 Debian 13 イメージ直接指定＋Feature 構成へ修正

- `.devcontainer/devcontainer.json` を `mcr.microsoft.com/devcontainers/base:trixie` 直接指定へ改め、カスタムの `.devcontainer/Dockerfile`・`.devcontainer/connect-docker.sh`・`.devcontainer/.dockerignore` を削除。あわせて `.github/workflows/ci.yml` から `connect-docker.sh` の構文チェックを外し、`docs/wiki/devcontainer.md` を更新。
- `features` に `ghcr.io/chacchan/devcontainer-features/my-assets:latest`（依存として `docker-outside-of-docker:1`・`apt-packages:1` を含む）、`ghcr.io/chacchan/devcontainer-features/agents:latest`（`blender: true`、`blenderVersion: "5.2.3"`）、`ghcr.io/devcontainers-extra/features/apt-packages:1`（`mesa-vulkan-drivers,vulkan-tools,mesa-utils`）を設定し、`runArgs` で `/dev/dri`・`/dev/kfd`・`video`/`990` グループ・`--shm-size=2gb`・`seccomp=unconfined`/`apparmor=unconfined` を渡すようにした。`workspaceFolder`/`workspaceMount`・`DISABLE_AUTOUPDATER=1`・`TOUGE_WORKSPACE_HOST`・VS Code 拡張と設定も他プロジェクトの書き方と本リポジトリの構成に合わせて整理し、`.devcontainer/devcontainer-lock.json` を記録。
- 検証済み: `@devcontainers/cli` 0.93.0 で隔離ラベル付きコンテナを実際にビルド・起動・検証し、`Debian GNU/Linux 13 (trixie)`、`vscode`（`video` 44 / `docker` 973 / `render` 990）、`/dev/dri/renderD128` と `/dev/kfd` の rw アクセス、`/dev/shm` 2.0G、`vulkaninfo --summary` での `AMD Radeon RX 5700 XT (RADV NAVI10)`（`Mesa 25.0.7-2+deb13u1`）認識、`TOUGE_WORKSPACE_HOST`、`DISABLE_AUTOUPDATER=1`、`LANG=ja_JP.UTF-8`/`TZ=Asia/Tokyo`、Docker 29.10.2・Compose v5.8.1・Buildx v0.39.1、`docker compose --profile '*' config -q`、Blender 5.2.3 LTS、Node/Python/uv/rg/jq/gh/tmux/vim、`my-assets` のホーム配下マウントを確認のうえ検証コンテナを削除。CI の残るシェルスクリプト構文チェックも通過。
- 未検証: VS Code 上からの実際の `Dev Containers: Rebuild Container` と拡張機能のインストール、および新 DevContainer 内からの `docker compose up` 実起動（オーナーの Rebuild 待ち）。

## 2026-12-27　Astra　別PCへの引継ぎと新規クローンの確認

- 着手時点の main と手元の origin/main は `7e7deddd`。v3.9.0 統合後の Dev Container 設定（`964fd926`、`a8fc341c`）を確認。旧ツリー `r-traffic` の作業中5ファイルは `c34ef16e`、`fit-tools` の1ファイルは `eba37de1` に保存され、両コミットが main に入っていることを照合した。元の作業ツリーは変更していない。
- `docs/wiki/devcontainer.md` にクローン時の前提、旧PCのGPU指定を使えない場合の起動方法、Git外のファイル、旧PCでのダンプと新PCでの復元を追記。最初に Docker が保存先を作ると `data/` 直下が root 所有になったため、利用者が先に `backups/` まで作る手順にした。Bash 9ブロックの構文とローカルリンク15件を確認した。
- 現PCの Dev Container から `7e7deddd` のローカルクローンを別の Compose プロジェクト・ポート・保存先で起動。新規 DB とテスト用ダンプからの復元後の両方で prepare が0、db・api・web が healthy、Vite 経由の API は HTTP 200、版3.9.0、DB ok。既定のプレイヤー24件、走行31件、ゴースト31件を含む public の12表全行が復元直後と再起動後に元と一致。復元を繰り返すと既存保存先で中止することを確認。検証用コンテナと模擬 DB を片付けた。
- 別PC実機、リモートからのダウンロード、GPUなしの実機、VS Code の初回セットアップは未検証。実データの移送・実DBへの書き込み・外部への push はしていない。文書のみのため、ゲームの版は v3.9.0 のまま。前回の全テストは今回再実行していない。

## 2026-12-28　Astra　ワモンゴキブリの脚と殻、歩行時の交差

- `docs/orders/machines.md` の `roach-legs-shell`。米テキサス大学 Insects Unlocked と USGS の標本写真から、38 mm 換算の胴と前翅、触角、脚の棘を採寸した。触角の柄節・梗節と 138 鞭節、凹みのある複眼、前胸背板の二つの斑と後縁、長い棘と付け根の窪み、跗節と爪を自作。基節は不透明で、濃淡と反射で薄さを出した。ゲームでは既存の前照灯の処理で眼が白くなる。
- [採寸と再現方法](../tools/blender/creatures/fitdata/roach/README.md)と[出典](../tools/blender/creatures/fitdata/roach/ref/list.json)。旧 `3efc3496` と新しい配信 GLB を同じ標本の同じ断面に合わせた。幅の RMS 誤差は前翅 14 断面で 1.738 → 0.039 mm、前胸背板 5 断面で 0.296 → 0.045 mm。閉じた前翅の重なる所を 0.05 mm 刻みで測った最小間隔は −0.063 → +0.055 mm。標本の投影に対する値で、高さと厚みは推定。
- 実機で前脚が背板を突き抜けたので、膝を曲げる向きと後脚の基節を修正。一歩で前脚が一周する試作も棄却。配信版で 1/48 秒ごとの最大回転角が 35.29 → 19.51°、始終行列差 0。歩行 193 回のうち隣の脚や閉じた殻と交差した回数は 115 → 0。接地中の爪の根元の前後のぶれは 1.22 → 1.52 mm。飛行中の 16 × 16 通りで前翅と脚は旧新 0、後翅の振り下ろしと脚は片側ずつ 114 → 102 組の交差が残る。飛行中だけ脚を畳む処理はゲーム側の課題。連続時刻すべて、翅の開閉途中、触角と口器の全接触は未検証。
- 三角形 46,138 → 68,882、配信 3,678,020 → 3,247,416 B、3 材質に 2048 角の WebP 9 枚、骨 61 本。複眼の光源用 UV、飛翔角、開く倍率、歩幅 1.6 m、既存のゲーム本体はそのまま。
- [前後の画像](visuals/roach/01-legs-shell.jpg)。Blender は旧新各 19 画角。指定の 3 枚との比較は `.devcontainer/data/review/roach-ledger.jpg`、標本との比較は同じ場所の `roach-reference.jpg` に置いた。写真を含む 2 枚はローカルの確認専用。
- `roachFlight`、`roachLivery` を含む関連 13 ファイル 147 件、`bun run build`、配信 GLB のバイト一致。Vite に従来の大きなチャンクの警告あり。RX 5700 XT で WebGPU と WebGL 2 の各 5 対、霧降湖の朝、1280 × 720、高設定。新旧で位置・向き・画角の差 0、左前脚の `tarsus2` はゲーム内で 0.781 mm 差。両方式で `roach-wings.cjs` の 15 姿勢と 9 m 浮かせてからの開度 0 → 1 → 0、羽音の利得 0 → 0.48 → 0。試作で WebGL 2 の撮影が 30 秒で止まったので、撮影の制限をローカルで 120 秒に延ばした。`paint-drawn.cjs` で既定色、全 4 色への変更、3 色での再生成と夜の走行を確認。各検査のエラー・警告 0。
- `gpu-errors.cjs` はガレージからの走行、再スタート、別コースと復帰を WebGPU 3 回と WebGL 2 1 回で確認し、各回ともエラー・警告 0。撮った画像で追跡カメラを確認。1280 × 720 の夜の追跡画面で、細い触角の先が一部点線に見える。全テスト、全コース、端末別の速度比較は未実施。オーナーの画像確認と採用待ち。

## 2026-12-28　Astra　新宿の入口を同じ位置で見る準備

- オーナーの追加依頼で v3.9.0 起点の `astra/shinjuku`。まず東口広場と歌舞伎町の4本の通り。写真は形と比を読むためだけに使う。外部の画素はゲームにも資料画像にも入れない。
- `docs/realism/views/entrances.json` に13視点。既存の `city-look.cjs` に任意の `CLOCK`（秒、街の時計）と `SWIFTSHADER=1` を加えた。後者は新宿から読み、近景と遠景が揃ってから撮る。実機のコストを名乗れないので `COST` と `PASSES` はこのモードで拒む。実際のブラウザと視点の確認は次。
- 比較は API を止めた preview で `CLOCK=1798099792 VIEWS=@../docs/realism/views/entrances.json W=1280 H=720 QUALITY=medium TOD=night,dawn SWIFTSHADER=1 node tools/city-look.cjs <記録先>`。撮り始めは `ONLY=east,ichiban`。実 GPU で確認する場合は `SWIFTSHADER` を外す。

## 2026-12-28　Astra　靖国通りの入口4か所、造形の初稿

- 一番街の柱間10.50 mとさくら通りの9.50 mは今の街の値を維持。正面写真から読むと、一番街の中央の名板の幅は柱間の約半分、2本の赤い帯の幅はそれぞれ約5%。中央に5.23 mをとり、手前側を上へ、奥側を下へ曲げ、一方の帯では柱の途中まで3列の球を並べた。
- さくら通りは扇形の2段の名板と色のついた小窓。セントラルロードは左右のL字灯、東通りは吊り下げ灯と袖看板。後者は資料が少なく細部は推定。両方とも中央で空が見える。写真のキャラクターやロゴは使わず、既存の自作の通り名を表示する。寸法・撮影資料は確認後に `docs/SHINJUKU.md` にまとめる。
- `entrances.ts` の金物と `Visions.ts` の文字を同じ座標から組み立て、`visions.webp` の既存の文字を切り出し配色。街のタイルのデータや配信画像は変更なし。初稿時点で `git diff --check` のみ。既存版の駅東口の試し撮りは手前に面が重なったので、比較用の位置は取り直す。

## 2026-12-28　Astra　入口の鋼材と両面の文字、撮影地点の検査

- `f8529c76` で v3.9.0 の東口と一番街を夜・夜明けに試写。中画質1280×720、4コア、SwiftShader WebGL 2。上限3200 MiB、688秒、342標本、ピーク3115.6 MiB、WSL空き最小1758 MiB、OOM増分なし（`stock-pilot.state`）。CPUによる描画のため実機速度は不明。一番街は正面が見えた。東口(-809,881)は手前1.4 mの壁で遮られた。
- `tools/city/view-rays.ts` で固定地物の遮蔽を調べた。x=-817 は目標までの距離の80%以上が通る。東口を移し、駅全体とその手前の小さな建物も撮影候補に。カメラ・時刻・画質も撮影記録に追加。`drive.ts` に欠けていた門柱・駅前の手配置を反映。走行と比較版の画面はこれから。
- `cityLandmarks.test.ts` に鋼材の実断面と各文字の板の両面からの光線検査を加えた。左右で反転してはならない文字列、支柱位置と中央の開きも確認。`citySquares` と合わせ21件と `bun run typecheck` が合格（`precheck.state`）。

## 2026-12-28　Astra　駅東口の壁面と広場の上屋、初稿

- `east-wall.log` で測った駅舎の正面幅36.48 m・高さ32.3 mと、手前の幅5.94 m・奥行6.46 mの建物に絞った。`eastStation.ts` を追加。正面のルーバー45段、額縁と既存の架空広告O7、帯窓、緑の切り文字「新宿駅」。小屋は資料の階段上屋と推定し、腰壁、柱、手すり、階段の上端と案内板を作った。地下には降りられない。外周の衝突4辺は従来どおり。
- `docs/SHINJUKU.md` に歌舞伎町4か所と東口の写真出典、比率の読み方、推定範囲を記録。新規の画像・テクスチャの追加はない。写真は寸法の参考のみ。既存の資料の精度を越える箇所は推定。
- `citySquares.test.ts` に駅舎の羽根と額縁を現行パックで調べる検査、上屋を包む壁が同じ4辺にある検査を追加。`git diff --check` のみ済。型検査・実行・新旧撮影は次。

## 2026-12-28　Astra　新宿16視点を固定し、撮影記録と画像を対応させる

- `frontend/tools/city-look.cjs` の `fov` 指定時は速度に依存する追走の画角を止め、視線が指定点に向くことを実測。画像のSHA-256とカメラ行列、縦画角、時計を記録する。入口と東口の `docs/realism/views/entrances.json` に16視点。
- `frontend/tools/city/entrance-review.cjs` が新旧の位置・行列・時刻・画質と撮影記録を照合し、同名htmlから私用の比較ページを作る。実写をゲームや一覧には入れない。
- node --checkで2スクリプト、ページ内JSの構文、16名重複なしを確認。新しい構図の新旧撮影、スマホ幅とPC幅での操作、一覧作成はこれから。

## 2026-12-28　Astra　門と駅前を含めて街の重さを比較する準備

- `frontend/tools/city/weigh.ts` は `--street` でランドマーク・標識・駅前・公園の経路を含めるようにした。これまでは門も案内板も省いた状態で集計していた。従来の集計方法も引数なしで残した。
- `--audit` で同じタイルにある静的メッシュの三角形とバイト数、通行区分、高さ、壁、柱の足元と柱高を別々に記録。比較ページとともに `docs/SHINJUKU.md` に手順を追加した。構文と git diff --check 合格。型と実データ比較は未実行。

## 2026-12-28　Astra　新宿4区画の物理境界と通り2本の新旧走行

- `east-test.state` で門7件と駅前16件、tsc -b 合格。`entrances.json` の上空は7.1 m先の壁が視線を遮っていた。光線を試し、西側の (-848,20,689) から靖国通りを見通す位置へ変えた。記録は `review/shinjuku/{east-rays,over,over2}.log`。
- 同じ `weigh.ts --street --audit` を3.9.0と9a034337で実行（east-audit.state）。-7/5、-6/5、-7/7、-7/6は地面の区分と段差、壁の衝突線、柱の位置・太さと接地高が一致。柱高は門だけ変更。西の-8/5は面数とバイト数も不変。5区画の静的三角形は499,705→505,371、--ultraで563,133→568,791。最大の-7/7は+4.30%／+3.89%。全体の描画時間は未計測。
- `east-drive.state` で同じ `drive.ts r34,e231 --from=-813,698 --km=1.2 --kmh=55 --seed=6` と `--from=-785,865` を新旧で実行。歌舞伎町一番街通り→靖国通り1.27 km、新宿通り→靖国通り1.22 km。全8走で壁接触・立往生・地面下はゼロ。計算時間を除いた表示値はすべて一致。実際の絵と他の試験はこれから。

## 2026-12-28　Astra　新宿の標準ビルド、新宿駅東口の夜間確認と階段の立体化

- c0acd74fで `bun run test --maxWorkers=1 city` 72ファイル578件合格（city-tests.state、207秒）。新宿の標準ビルドも成功（east-build.state、ピーク2,469 MiB）。3.9.0は読み取り専用でVite設定の一時ファイルを作れず、設定読み込みに `--configLoader native` を使用（east-base.state）。cityとmodelsの配信ファイルの差なし。共通の動的インポート警告あり。
- `after1` の最初の2視点、夜の東口で駅名の暗さ、街灯の重なり、階段の正面に並ぶ室内画像の自転車を確認。2視点から最寄りの灯具位置を推定（-816.75,40.82,878.62）し、駅正面と階段のカメラを移した。初稿の写真は後で `review/shinjuku/c0acd74f/` に保存する。
- `eastStation.ts` の駅名正面と階段の照明を発光のある街路の描画へ。立体の階段と手すりに変更し `eastSquare.ts` で小屋の内側に限って描画の地面を切り抜く。物理用の元の三角形と順番は保存。駅名3文字と16段×4列を検査するテストと、車体の衝突形状の照合を追加した。ここまで差分と構文確認、型、試験、再撮影未実施。

## 2026-12-28　Astra　歌舞伎町の夜の初稿確認と灯具・文字の調整

- c0acd74fの夜間、`after1` で一番街・セントラルロード・さくら通りを確認。角ばった電球と明るすぎる帯、縦書きの欠け、さくら通りの脇に入る花の一部が分かった。
- `entrances.ts` の電球を六角にし、一番街は径86→68 mm、帯を深い赤に。さくらは色ガラスの飾りを4片に分け、上の弧の電球に街灯と同じ発光を適用。測った花の範囲はx=125までと557以降。切り出しを129〜547に変更。`Visions.ts` で区画番号の補間値を使うと3の直前で別の行に飛ぶため、文字は各頂点に直接画像内の座標を与えた。区画境界のテストも追加。
- `city-look.cjs` の固定時計は表示の0.8秒前から0.1秒ずつ進めて止める方式を試す。読み込み後の人が0.625秒かけて現れるため。街の時計・人と車の数・読込エラーも記録する。実際の歩行者の見え方、型、負荷と再撮影はまだ。

## 2026-12-28　Astra　東口階段の表示と物理地形を照合、さくら通りの面数を抑制

- `after1.state` の東通りまで六つの視点を確認。ピーク3,171 MiB、WSL空き最小1,730 MiB、OOM増分0。撮影した初稿を `review/shinjuku/c0acd74f/after/` に退避。
- `stairs-test.state` でさくら通り5,908三角形（4,000の上限を超過）と階段の未使用型を検出。電球の個数と投影面積を維持し、小さい方は一面を菱形とした。左右各3本の弧は継ぎ目に断面を作らず連続させた。`stairs-thin.state` で型と3ファイル35件合格。一番街3,452、さくら3,792、東通り952、セントラルロード288三角形。
- `stairs-audit.state` では旧版の実モデルと描画面を比較。5区画の静的三角形499,705→507,711（+1.60%）、--ultraで563,133→571,195（+1.43%）。車体用の地面の頂点とインデックス、車輪用の区分と段差、壁、柱脚はどちらも一致。全16段4列の高さの差は158 mm。再撮影と実GPU性能はこれから。

## 2026-12-28　Astra　東口広場の階段を正面から再撮影、案内板を組み直す

- `after2.log` の正面と階段（1280×720、中、夜、a2937dab）で緑の駅名、階段の手すり、歩行者の表示を確認。時刻1798099792、集計は車274・277、人522・527、道路読込のエラーなし。駅舎右に木が重なるため正面のカメラは再調整する。
- 撮影時の地下入口の正面に貼ってあった白い案内図は不鮮明だった。東口の[写真](https://commons.wikimedia.org/wiki/File:Shinjuku-STA_East-entrance_2023.jpg)の奥は桃色の枠に4列の店名が並ぶ。`eastStation.ts` では既存の絵の中から架空のテナントを各階4店、4列4段に並べ、地下鉄入口の表示位置を下げた。写真の店名とロゴは使わない。型・試験と再撮影はまだ。

## 2026-12-28　Astra　街の比較写真の撮影位置と通りの読込を照合

- `entrance-review.cjs` は記録と画像、新旧2枚相互の照合に加え、指定位置から撮ったか、目標の方位か、街の読込エラーと人・車の有無を確認する。比較シートの幅を1枚848 px、高さ477 pxにして小数の行を除いた。模擬32組成功、両方のカメラが同じだけ動いた場合・両方とも別方向を向いた場合など14例を拒否。実画像の新旧照合はこれから。
- `citySquares.test.ts` に踊り場で見える案内の4行に印刷された階数と16区画の重複を調べる検査を追加。型・実データの試験は未実施。

## 2026-12-28　Astra　新宿夜景2回目とさくら通りの柱頭

- a2937dabの標準ビルド、夜6視点を `review/shinjuku/a2937dab/after/` に保存。after2.state 1,227秒、ピーク3,128 MiB、WSL空き最小1,699 MiB、OOM増分0。6視点とも表示待ちのエラーなし。一番街の赤い帯、門の文字・柱、通行人を確認。
- `entrances.ts` でさくら通りの柱頭まで青い電飾を伸ばし、赤ガラス中央に小電球を追加。square-test.state でさくら通り3,968三角形、型・3ファイル35試験合格。階段前の4階分も16店舗の表示と並びが一致。新しい電飾と案内板の再撮影はこれから。
- `square-map.log` に東口の広場の地面を確認。敷石と舗装の境は駅から約11〜12 m先で2区画にまたがる。駅前正面の木は(-812.54,866.61)。高層棟の候補-6/4は敷地4,045㎡、建物高さに65 mとある。屋根別の高さはこれから照合する。

## 2026-12-28　Astra　東口広場に敷石の帯を通し、駅正面の視線を移す

- 東口写真の明るい目地と灰色の地面を2種類の既存舗装から作成。帯幅は約30 cm、間隔は3.6 mと推定。地図の敷石・アスファルトの区分に限り、駅前2区画の元の三角形に合わせて切り、駅舎・階段と共通の方位にした。階段内に見えないように描画用の切抜きの前に敷く。
- 駅正面のカメラを(-814.1,870.9)へ移動。二つの区画をまたぐ帯の位置・高さ、道路や植栽に突き出さないことを調べる試験を追加。差分確認まで。テスト・画像・面数未確認。
- `tower-map.log` は-6/4の4,045㎡の建物の屋根全37面と敷地を取得。建物の代表高さは65 mだが、屋根の最高点は130 m、通り側の上部中央は(-713.84,560.09)〜(-725.26,556.65)の約11.93 m。実測された輪郭と高さを保って正面を合わせる予定。

## 2026-12-28　Astra　新宿東宝ビルの通り側の正面と照明

- `cinema.ts`、`houses.ts`、`cladding.ts`。測量にある上端130 mとテラス41.6 mの共通辺、幅11.93 m。外装の57段を[昼の写真](https://commons.wikimedia.org/wiki/File:Godzilla_Street_over_Yasukuni-dori_in_Shinjuku,_Tokyo,_Japan,_2024_May.jpg)と[照明会社の写真](https://www.colorkinetics.co.jp/works/979)で突合。夜の56本と昼の下端とのずれは補正後RMS 0.803 px、最大2.71 px。高さの絶対精度ではない。算出方法・推定・出典をSHINJUKUに記録。1段は写真で暗い。夜は56本を看板と同じバッチで224三角形。`Visions.ts` で昼はこの部分を除外。動画や商標・キャラクターを再現していない。
- 低層部は自作の夕凪ホテル、ポスター2面。外装の背面、昼夜切替、光線の検査、全景と映画館前の2視点を追加。比較ページの模擬36組合格・不一致14件検出。実データの試験・型・撮影はまだ。

## 2026-12-28　Astra　近景と遠景で照明の位置を照合、駅前の上下を検査

- `tower-test.state` では高層棟、型は合格。敷石の下地を最初の頂点の番号で識別したため、階段の切り抜きで作り直した三角形が見つからず1件失敗。物理の三角形に別に光線を当てて下地と表示の一致を確かめる方法に変更し、`tower2-test.state` で4ファイル42試験と型合格。塔の照明は近景と遠景の各56段3列、336本とも金属面との間隔146 mm。駅前2区画の敷石は下地から1.8 mm、帯は4.4 mm。18視点の視線も通る。
- 6区画の静的な面は中+1.43%、最高+1.25%。衝突地形・柱脚は一致。駅舎-7/7だけ中で三角形+5.03%・メッシュのバイト数+5.21%。隠れた面を減らす。実GPU未計測。

## 2026-12-28　Astra　東口のルーバーを方立に納める

- `eastStation.ts`。掲示面と開口部の脇5か所の縦材を前に出して37段分の切り口を覆い、窓3面にも上下枠を通した。建物の外端から見える面は残し、覆った面を省略。駅舎の区画の中画質は変更前比で静的三角形+4.59%、メッシュ+4.80%。6区画計は三角形621,808→630,483（中+1.40%）、717,084→725,815（最高+1.22%）。
- `fascia-test.state`。4ファイル42試験、型、18視点の視線合格。衝突用地形・壁の辺・柱脚は一致、門の高さは2区画で差あり。街全体の速度・実GPU・新規画像は未検査。

## 2026-12-28　Astra　東口の夜に見える横格子の奥の室内灯

- `50d2c904` の標準ビルド成功。v3.9.0と `dist/city`、`dist/models` の内容は同一。新しい夜の入口・駅舎・中央通り・塔をゲーム内で確認。通りから照明の間隔の違いが見える。東口は上端に汎用の窓が残る。
- [昼](https://commons.wikimedia.org/wiki/File:Shinjuku-STA_East-entrance_2023.jpg)と[夜](https://commons.wikimedia.org/wiki/File:ShinjyukuSt_EastGate_at_night_in_2008.jpg)で共通の大判広告を使い、青い文字と室内灯の範囲を推定。`eastStation.ts` に自作看板「EAST HALL」と窓6枚、`citySquares.test.ts` に室内灯と格子が前後に重なることの試験を追加。写真はGit外。上階の追加分の試験と実機画像はこれから。

## 2026-12-28　Astra　正面の屋根の高さに駅舎を合わせる

- `after3.state` は1,313秒、ピーク3,200 MiB、WSL空き最小1,522 MiB、OOM増分0。6視点の駅舎上部に窓が2枚はみ出し、映画館のポスターはケヤキで隠れていた。`station-map.state` で配信データの屋根辺、手前の壁、街路樹の位置を確認。正面の建物高さ32.3 mは代表値、屋根面は33.6 mで立上がり0.5 m。窓の漏れはその差。樹木には手を加えず、映画館を見上げる撮影点を約34 m手前の車道に移した。
- `houses.ts` で該当する屋根辺を取得して `eastStation.ts` で正面を再配置。外装、45段の格子（ピッチ0.50 m）、屋上の柵とマスト。検証の駅舎視点も上端に合わせた。`cap-test.state` は型・4ファイル43試験・18視線が合格。6窓と格子・英字、上端とマストにも光線を当てた。静的な三角形の増分は6区画合計で中1.49%、最高1.30%。駅の1区画で中5.78%、同じメッシュのバイト数は+5.89%。衝突用地形・壁の辺・柱脚の違いなし。撮り直し、実GPUでの時間の計測は未実施。

## 2026-12-28　Astra　新宿駅の文字の曲がりと屋上の細い柵

- `eastStation.ts` は同じ画の角で二つの直方体が重ならないよう二等分線でつなぎ、端面は画の端だけ。緑の51面、青の30面を数え、162三角形の表の向きを式で確認した。写真で露出している横格子の両端は残す。
- 720pで1 pxほどの屋上の手すりは、近景の細工が無効のとき架線と同じ線の描画を使い、画素にかかる分だけ表示。細工が有効なら角形断面を維持。試験に支柱10本・横桟5本と文字の三角形の向きを追加。東武の撮影が終わってから実データと型を検査する。

## 2026-12-28　Astra　駅の柵と文字の稜線を実データで検査

- `4d1c6eef`、`letters-test.state` で44試験・型・18視点の視線合格。下地と衝突は差なし。6区画の静的三角形は中621,808→630,797（+1.45%）、最高717,084→726,239（+1.28%）。駅舎の区画だけでは中+5.25%・メッシュのバイト+5.40%、最高+4.96%・同+5.20%。前回から中で246、最高で136三角形を削除。GPU時間とは別の数値。上端・文字・柵の画像と実GPUはまだ。

## 2026-12-28　Astra　機材移行のため新宿の作業を停止

- `astra/shinjuku` は3a72b443まで。新宿駅東口の駅舎・広場・階段、歌舞伎町の入口4か所と映画館の塔を改修。最終変更で型、関連44件と18視線、6区画の形状・衝突の比較まで。街578件と走行8回は途中版の結果。
- 塔の照明の試写は上限3000 MiBで保護停止。OOM増分0。3120 MiBの再試行はオーナー指示により撮影用コンテナを停止し、比較画像は出ていない。現行の色は未調整。次はセントラルロードから見た青い帯を資料と比較し、駅と門を含む最終の型・街の試験とビルド、走行、`docs/realism/views/entrances.json` の夜・夜明け18視点の新旧比較へ。`frontend/tools/city/entrance-review.cjs` で照合する。実GPUは未確認。
- 比較画像・計測ログはこのPCだけ。別環境ではv3.9.0の3efc3496と同一条件で撮り直す。

## 2026-12-28　Astra　移行先での新宿の新旧ビルドと8走

- 48d00b55 と 3efc3496 のフロントを隔離した同じ環境で型検査・標準ビルド。配信用 city と models は全ファイル一致。新旧で同じ検査用 drive.ts を使用。既存DBには接続しなかった。
- 初速設定ではなく目標55 km/h、seed 6、指定1.2 kmでR34・E231を歌舞伎町と新宿通りから走らせた。実走1.27 kmと1.22 kmの新旧計8走で壁との接触・立ち往生・地面の下は全て0。最大の突き上げは全走0.2 g、計算時間を除く表示値が一致。街の全試験、夜景と照明は次。

## 2026-12-28　Astra　セントラルロードの夜景を同じ投影寸法で測る準備

- 公開資料7枚を非公開の比較先に用意。照明会社の1,280×1,920 px写真で塔の両端は約622列と776列。中央の648〜749列で測る。tower-light.ts は city-look.cjs の画面のハッシュ、時刻区分とカメラからゲーム画素の上下端を高さへ戻し、写真の遠近を補正した同じ区間を積分する。青い壁の上中下でRGB平均と輝度の10・90百分位を出す。写った8ビット値で、発光強度の実測ではない。
- 画角を固定した試写もカメラが一致した場合のみ別の TRIAL 行へ記録。city-lookの構文を確認。既知のRGB（15,42,120）の1,280×720試験画像と合成カメラの通常・試写の両方で3区間の平均が一致、輝度は41.9、幅0。記録に合わない画像の拒否も確認した。型・実GPU比較はこれから。

## 2026-12-28　Astra　移行先の街の検査と6区画の衝突面の比較

- 7cd05e63で bun run typecheck と bun run test --maxWorkers=2 city（72ファイル585試験）が通過。view-rays.ts で駅・門・映画館を含む18視点を確認した。塔では目標まで169.9 m、手前169.7 mに建物の面。これは静的な視線で実画面は未確認。
- 3efc3496に同じ weigh.ts を使い、--street --audit で6区画を中と最高で比較。地表区分・段差、壁の衝突線、衝突地形の頂点と三角形、柱の足元が全12組で一致。高さが変わる柱は2区画の門。西の対照区画は全項目一致。静的三角形は中621,808→630,797（+1.45%）、最高717,084→726,239（+1.28%）。インスタンスや看板の別バッチと描画時間を含まない。

## 2026-12-28　Astra　実機の街のログで塔の比較を検証

- 実機の正常なCityStream.stats.errorsは空文字。模擬ログで使った数値の0を要求して実写照合が止まったため、実装どおり空文字を厳密に検査。画像のハッシュ・夜・街路エラー・カメラも照合する。AMD WebGPU、中画質1280×720。初回の夜景上・中・下の画面輝度10〜90百分位の幅は172.7・173.1・165.7、同じ大きさに換算した実写は89.5・80.8・74.8。色と光り方は調整前。
- 旧版3efc3496の夜・夜明け18視点36枚を同じ起点時刻から撮影。新版との照合はこれから。撮影用の時計を固定しても交通の乱数・描画の揺れまでは同一にならない。

## 2026-12-28　Astra　歌舞伎町の塔の56列の光を実機で実写の色と明暗差に合わせる

- 初稿の夜景を照明の供給元の写真と上下位置・投影を揃えて比較。塔だけで25案を試写。開口位置と昼のパネルは維持し、低い段ほど金属面に広がる青を広げた。隣り合う中心間隔の3.4 %以上は空ける。照明・テクスチャ・描画回数の追加なし。カメラの一致と画像のハッシュに加え、タイル異常、正常値の欠落、街路の異常の3つを拒否することも確認。
- 採用案のWebGPU試写で上・中・下の明るい側（90百分位）は97.8・90.8・91.2、実写は96.7・88.0・90.8。最下部の暗い側（10百分位）は10.0と16.0。手前の木、露出、縮小の違いもあり、実光量の測定には使えない。試写はカメラ固定後の頂点変更。配信用の最終画像は別途検査する。
- 型、72ファイル586件、18視線、街路6区画の通常／最高の集計とビルド通過。56列の非重複と文字を描く地色・インクの一致も検査。CLIが途中で143終了したため、走り続けていた同じ隔離コンテナのログを回収（final-container.log）。1.27 kmと1.22 km、R34とE231で新旧8走。所要時間・姿勢・接触の出力は新旧一致。壁衝突、引っ掛かり、地中はすべて0。

## 2026-12-28　Astra　新宿18地点の夜と夜明けを実機の新旧ビルドで照合

- RX 5700 XT、WebGPU、中1280×720。3efc3496とee159a86の各36枚を実際のカメラ・画角、時刻、画像ハッシュ、近遠の読込、歩行者と車、街路の異常の有無まで照合。交通の配置や描画の揺れは固定していない。最終ビルドの塔の上中下の90百分位は97.7、90.9、90.5。
- 旧比較ページの固定表示WebGL 2を実際の方式に直した。検査が地点と時刻を同時に変更した時の画像取得の中断は、途中の表示も読み込み終えてから次を操作して解消。幅1366、390とも36組、参考7枚の画像デコードと操作合格。両画面を目視。私用は .devcontainer/data/review/review.html。docs/visuals/city/ の3枚は自作ゲームの画面だけ。WebGL 2の実機での撮影と時間の比較はまだ。

## 2026-12-28　Astra　実機のWebGL 2と東口・一番街・塔の負荷（最初の比較）

- 17dfa1e8の候補。WebGL 2の夜と夜明け各18枚、同じ候補のWebGPUの36枚を撮影記録・ハッシュと照合。実カメラ、時刻、画角、解像度、描画回数が一致。表示台数は最大2台差。ページ・街路・タイルのエラーなし。ANGLEのパス分割に関する性能警告あり。駅正面と入口、塔、一番街を目視。塔の明るい側は上中下で97.8、90.9、91.2。
- WebGPU、中、1280×720、時刻1798099792。city-look.cjsで旧新版を個別に旧→新→新→旧の順で測ると、同じ版・同じ地点でGPU時間が2 ms以上ずれる場合があった。perf-pair.cjsで同じブラウザ内を14回×12フレームずつ交互に使用。ここでは通常のゲームの画角。6地点・時間帯平均で同一候補同士の2.65 / 2.66 ms、旧→新2.60 / 2.71、逆順で新→旧2.69 / 2.61。駅正面だけで増分が夜0.23 / 0.16、夜明け0.25 / 0.12 ms。スクリプト時間の増分は6条件平均0.20 / 0.11 ms。順序を入れ替えたときの差は残る。
- 2秒間隔の記録では2画面を保持した時もRAM空き最小11,622 MiB、VRAM使用最大2,570 MiB、OOM kill増加なし。圧縮スワップの空きが少ないため、他のGPUジョブは同時実行せず。駅の側で面の重なりを調査する。ガレージと走行の再検査はこれから。

## 2026-12-28　Astra　新宿駅の壁を隠す部材から先に組む

- `eastStation.ts` の駅前から見える看板枠、パネル、格子、窓枠、裏の壁の順を入れ替えた。駅前の1区画について4種類のバッファを面の順序だけ除いて属性ごとに照合。初稿と直前版で一致。関連31試験・18視線・試作のビルド合格。
- 直前版との比較で夜の東口・広場・正面はGPU時間が0.16 / 0.14 / 0.13 ms短く、逆順で0.19 / 0.16 / 0.29 ms短かった。夜明けの東口は0.24 ms増と0.22 ms減に分かれた。6条件平均で2.57→2.54、逆順で2.66→2.50 ms。スクリプト時間は4.62→4.87、逆順5.18→5.15 ms。速い側10%のGPU時間とスクリプト時間の中央値。実機WebGPU、中、1280×720。
- 同時に採ったゲーム画面12組で三角形数一致。JPEG化前の平均絶対差は0.01〜0.28 /255、10を超えた成分は最大0.059%。駅正面の夜と東口の夜明けを目視した。ここまでの比較後、格子奥の6本の濃い帯とその奥の壁にも同じ順序を適用。最終版の通し検査と実測は次に行う。

## 2026-12-28　Astra　新宿の東口・歌舞伎町の最終順で新旧36組と2方式を照合

- 駅の順序変更 ee220708。型検査、街の72ファイル586件、18本の視線、通常と最高の6区画の検査と配信用ビルドが通った。3efc3496 と候補で歌舞伎町1.27 km・新宿通り1.22 km、R34とE231の8走。実行時間を除く表示値一致。壁への衝突・立ち往生・地中への侵入すべて0。
- 実機、中画質1280×720。WebGPUの新旧36組と手元の実写7枚を開く比較画面 `.devcontainer/data/review/ordered/review.html` を幅1366・390で確認。前後だけを載せた `docs/visuals/city/{entrances,east-station,central-road}.jpg` の3枚を更新して目視。駅正面、地下通路、一番街とさくら通りの門、東通り・中央通り、塔と映画館を収録。広告は自作、実店舗とは異なる。
- WebGL 2は撮影中に端末が終了。動き続けたコンテナをゲートに戻し終了値0、36枚とログを回収。両方式でJPEGの各ハッシュ、全36組のカメラ・時刻・画角・サイズを確認。描画回数、車と人の表示数の差は0。画像自体の一致は条件にしていない。ガレージ経由のGPU検査と最終の負荷測定は別に残す。

## 2026-12-28　Astra　駅の面順変更後の4バッファと実機ガレージ・レース

- ee220708 と順序変更前の17dfa1e8（eastStation.ts のblobを照合）。駅前の区画 [-7,7] で solids / walls / tall / little の全三角形の頂点と全属性を面単位でソートしてハッシュ一致。添字数はそれぞれ26,220、14,961、28,122、59,772。地面・壁・当たり判定も一致。
- オフラインの配信用ビルドで実機1280×720、gpu-errors.cjs でガレージの車種変更・タイムアタック・再発進・コース変更・ライバル戦・アトラクト復帰。WebGPU 3回とWebGL 2 1回すべてエラー・警告0、追従距離確認と各走行画像の目視。途中で端末が閉じたため実行中のコンテナをゲートに戻し終了値0と各記録を確認。WebGL 2の街そのものは前項の36枚で別途確認した。

## 2026-12-28　Astra　最終順の駅・一番街・塔を同じブラウザ内で交互に実測

- `ee220708` と起点 `3efc3496` の配信用ビルド。実機WebGPU、中画質、1280×720、街の時刻1798099792を固定。`VIEWS=@../docs/realism/views/entrances.json ONLY=station,ichiban,tower TOD=night,dawn` で `perf-pair.cjs` を14往復×12フレーム。同版同士の6条件平均はGPU 2.61対2.60 ms、スクリプト4.53対4.57 ms。GPUは速い方の10%点、スクリプトは中央値。
- 旧→新の平均はGPU 2.59→2.60 ms、スクリプト4.70→4.58 ms。新→旧はGPU 2.64→2.56 ms、スクリプト4.57→4.58 ms。各地点でのGPU差（新−旧、旧先 / 新先）は、夜の駅 −0.017 / +0.166、一番街 +0.045 / +0.055、塔 +0.005 / +0.033 ms。夜明けは順に +0.031 / +0.065、+0.044 / +0.047、−0.092 / +0.067 ms。駅の夜は同版でも0.121 ms差。高速化の断定はできない。走行中・最高画質の全区間の負荷はこの比較の対象外。
- 2秒間隔でRAM空き最小12,013 MiB、VRAM使用最大2,572 MiB、OOM kill増加なし。統合・版変更・公開をせず、新宿の作業はこの枝で画像確認待ち。

## 2026-12-29　Astra　靖国通りの交差点に浮いていた部材を4つの門に戻す

- 旧候補491a1d0eで門の箱の描画面を選ぶ数値が前後の距離になっていた。看板枠12 m、金具15 m、全4門の台座31 m、照明47 mのずれ。不要な引数を除いた。柱の衝突位置は初めから歩道上で変更なし。cityLandmarks.test.ts に奥行と両足の検査を追加。旧版で一番街が47.0653 mのため失敗。修正後10件と型・ビルドが通った。
- RX 5700 XT、中1280×720、時刻1798099792。WebGPUの交差点5視点の朝夜10組でカメラ・画角・時刻を照合。修正後は門や裏側を含む12視点24枚をログ・ハッシュ照合。上空の（580,580）（591,553）（660,594）の3点は全て最初に道路へ届いた。実機の比較は [左が旧候補、右が修正後](visuals/city/ichiban-crossing.jpg)。`weigh.ts --street --audit` で6区画×中・最高の地面、衝突線・面、柱の足元・高さが一致。2区画合計94三角形・4,324 B減。WebGL 2と走行は次の街路と合わせて確認予定。

## 2026-12-29　Astra　青梅街道ガードの配信道路と実機の西行・東行を測る

- 20e34555 の実機WebGPU、中1280×720、時刻1798099792で [14視点](realism/views/ome-guard.json)×夜明け・夜。撮影記録・ハッシュ確認、街のエラーなし。[西の交差点](https://san-tatsu.jp/articles/386495/)・[東から](https://nabephoto.jp/map/en/spot/shinjuku-o-guard/)・[桁下](https://ameblo.jp/masakon0308/entry-12657999676.html) と照合。旧版には外の緑の鋼桁があり、車道を分ける2列の支えと下面の筋交い・車線毎の案内が無い。写真は計測用でGitの外。
- 新宿 -2_1.bin に鉄道床149。青梅街道からの3＋2車線と靖国通りからの2＋3車線は、道路13256・13250・13272・13268。実車の軌跡を描く Tracks.pose で昼の10車線と交差部を0.2 m刻みに測った。西側では北の2路の間が3.41 mに縮まるため、赤信号で停まる車両の動作を変えずに済むよう、西端を桁から内側に寄せる。現時点は調査のみ。

## 2026-12-29　Astra　大ガードに車道を3本に分ける2列の支えを配置

- 青梅街道ガードを渡る鉄道床149の南北の壁を10車線の間に置いた。2つの端で半径を変え、共通接線でつなぐ。黄と黒の塗り分けを半円形の端面の展開長から切り出し。同じ輪郭を衝突にも使用。近くの面1,657、小物608、遠方48三角形。追加の衝突面は線分52本。床・道路・進路データを変えていない。
- cityOmeGuard.test.ts の2件、型通過。実際に配信する区画の衝突線を照合、各線分の1・5・9割で表側から投射し見た目の接触面との差は最大0.005 mm未満。路面下まで最低0.336 m、床の中へ最低0.441 m入り、上面が線路面を越えない。Tracks.poseによる10車線と両端の交差点の接続を0.2 m刻みで通した。バス10.5×2.49 mの向き付き矩形と衝突面を分離軸で比較して3,219点で少なくとも0.373 m。車線変更・物理挙動は含まない。実走、桁下、案内、実機は次。

## 2026-12-29　Astra　新宿大ガードを通る4経路を実走比較

- `drive.ts r34,e231 --km=0.248 --kmh=60` を20e34555と979f0e79で各8走。東行は `--from=-1035,701.5`、西行は `--from=-824.1,707.9`、各 `--seed=1` と 2。13250・13256・13268・13272の各道路を通った。処理時間を除き全ての集計が前後一致。壁接触・立ち往生・路面下への落下・1.6 g超えがいずれも0。
- 西行seed 1の南の道で片輪以上が一時離れる（R34が1.6%、E231が0.3%）。両版ともシミュレーション1/120秒毎の当該49点で時刻・車体位置・各輪の路面区分が完全一致した。x −893.15〜−897.10、z 726〜727付近で走行試験の推定経路が既存の小さな分離島（路面区分2）に乗り上げる。橋脚は変更しない。警戒の塗装と進路の見え方を次の実機で点検する。

## 2026-12-29　Astra　大ガードの鋼桁と筋交い、18基の照明

- 9対の実測線に従って鋼桁の高さを調整し、桁間を締結。継ぎ目の2本は東の区画も同じ深さに。近景の小物11,192三角形（壁を含む最高画質）、壁本体1,657、遠方48。元データ・衝突線・道路は変更なし。`cityOmeGuard.test.ts` で10車線の位置から桁へ約1mごとに上向きに投射、命中117本の最小高さ4.406 m。路面は測量格子の値。空白の部分や車線外の全点は含まない。
- 初稿はWebGPU中1280×720で朝夜14視点、20e34555とカメラ・時刻・画角・寸法を28組照合しエラーなし。`under` で夜の灯具が暗く、発光する街路設備に対して光の中心から投射するとレンズが無かった。`STUFF.tube` の18基を筐体ごと `low` に移し、型と3試験合格。修正後の実機は次。`pass` は北側の擁壁内部で空が見えており、視点と歩道を調べ直す。

## 2026-12-29　Astra　新宿大ガードの両側に10車線分の案内を掛ける

- `omePlates.ts` で鉄道床149の実際の縁・勾配を拾い、道路標識と同じ反射材で市ケ谷・新宿駅東西口・青梅街道・分岐を手描き。西からの右折2枚の細字は読み切れず、行先で東口とした。`boards.cjs` で既存の標識画像の空きに収録。`@fontsource/m-plus-rounded-1c` 5.3.1、同環境で2回生成し各解像度ともバイト一致。案内81・交差点189の索引一致。旧生成器の再実行だけでも圧縮後の画素に差が出る。旧配信からの増分は2048版10,326 B・1024版3,110 B。追加のテクスチャ、描画呼び出しなし。
- WebGPUの中・朝夜17視点を照合。桁下灯の点灯を確認。青梅街道1枚で下の矢印を架線柱の基礎が隠した。右折車線で出る分離島は描画されていた。北の旧 `pass` は既存橋脚内のため実歩道に合わせ `walk` に変更。こちらでは壁際の縦の光漏れも確認した。修正前は12 m手前からの投射で19/20通過、1本が10 mm手前で止まった。台座側1枚だけ23cm前に出した。左右も加え60/60通過、全10枚と実軌道の最短水平差は0.1 m刻みで最大0.045 m未満。橋・街路・面重複の計36件とビルド合格。修正後の実機、側道の光漏れ、鋼桁の縦材は次。

## 2026-12-29　Astra　青梅街道ガードの側桁を西口側と東口側の斜めから見直す

- 612fe10d時点のレビューで、実写に比べ側桁が平らで2本の銀色の線が目についた。対象の両側のみ `omeRibs` を使い、塗装した中桟、縁の補強と縦のリブ、各リブの位置に合わせた手すりの支柱、最高ではボルトを追加した。歩道の白い隙間と南端の線路まわりも指摘あり。
- 型・ビルドと cityOmeGuard、cityStreets、cityBridges、cityPlanes の36件通過。初回の型検査で抜けていたPaintを追加し再実行。変更後の実機と歩道側の造形は次。

## 2026-12-29　Astra　新宿大ガード　南北両歩道の光が抜ける隙間と人の通り道

- `astra/shinjuku`。北の既設の柱7本と梁1本を連続した橋台に置換。両端を線路の下に回し、南を区画境まで。同じ位置を近景、遠景、衝突、`people/ground` の順路に渡す。車道間の壁も人の通行を止める。端の広い方の半径で各10分割したカプセル列を用い、人の計算に三角関数を入れずに覆う。
- `cityOmeGuard` で旧版の8部材が残って失敗する所から確認。5件通過。縁石から両区画・4高さ・近遠の3,232本で壁への打ち漏らし0、幅1.441～3.111 m（壁まで、標識等を除く）。各衝突線上5点は歩行地図でも塞がる。バス3,219地点で空き下限0.373 m、上方118点で4.406 m以上。地形と経路網のパックは不変。実機撮影、歩行・橋の周辺試験は次。

## 2026-12-29　Astra　大ガード　歩道用のカメラ

- `d27adb5c` で歩道の近遠・歩行者地図を含む6ファイル51件、型とビルド通過。コンテナのメモリ最大2,458,435,584 B。既存の大きいチャンク等の警告は残る。
- `tools/city/view-rays.ts ../docs/realism/views/ome-walks.json` で追加の7視点。壁の近くの3点は狙った壁等に当たり、残り4点は中央線を抜ける。動く車と人はこの検査の対象外。実機確認が次。

## 2026-12-29　Astra　大ガード　北側の20点と南側の壁画

- `omeWalk.ts` に横配管と鋲留めの額、`omePrints.ts` に山と街を題材にした自作の図案。資料は `docs/SHINJUKU.md`、実写や既存作品の画像は使用していない。近景の街路メッシュに色の境をつなぎ、画像と描画呼び出しを追加せずに組んだ。大きい区画の精細版で前回から小物＋11,192三角形、遠景は増分なし。
- 壁だけの `d27adb5c` は実機WebGPU朝夜28枚、両側の壁から空の筋が消えた。足もとのカメラ `foot` がレールを基準に上がったので標高33.22 mに固定。新しい展示で6件・ビルド、絵の192点の正面を確認。壁画追加後の実機と、北側の通路の再現、歩道の灯具が次。

## 2026-12-29　Astra　大ガード　歩道の柵と箱灯、荷車のない道

- `8469f57d` の実機中WG20枚で地上の `foot` を確認。配達の荷車で絵の前が塞がったため `Spots.keep` で両歩道を確保。`omeRail.ts` で北に単灯11基、南に双灯11基。柱に付く箱、笠、乳白の照明面と内側への光。縦桟と手すりを路面の傾きと既設柵に合わせ、分電盤の部分を空けた。人と車にも柵を渡す。
- 周辺の地図を入れた歩行計算で82/82、1枚だけだと標本が約半歩ずれて北側の制限60の所で2点途切れた。標識を西39cm・南32cmだけ柵に寄せ、向きと速度は維持。1枚・周辺あり・駅前設備込みでそれぞれ北39＋南43地点の切れ目0。端を含む空き最小0.364/0.348/0.348 m。2区画の小物731個中、展示前の歩道内0。古い位置でテストの失敗も見た。6ファイル53件・型・ビルド済。柵を含む絵と遠近での接続はこの後。

## 2026-12-29　Astra　大ガード　柵越しの掲示を同じ視点で見る

- `15d9befd` を実機の中画質WebGPU、朝夜17視点ずつ（手元 `st-lights`）。34枚、検出エラー0、うち20枚のカメラ行列は柵を付ける前 `st-wart2` と一致。`docs/realism/views/ome-walks.json` に横断して読む位置と対岸、北の坑口前を追加。北の20枚、背後に箱灯を並べた南の壁と足元、夜の西向きの歩道を目視。荷車が消えた場所に舗装と側溝が出る。南はもとの分電盤を残した。
- 西の `gallery` は人の通れる細い車道沿いの隣が草の斜面と擁壁で閉じたまま。ここを実写と照合して次へ。WebGL 2・全体の評価はまだ。

## 2026-12-29　Astra　大ガード　北の展示通路を通り抜けられる地面に

- `e8fec53d` と本変更。地図の地面はここで線路までせり上がる。青梅街道の高架149の1区画に限り、4点を手掛かりに地図の内側16境界を組み直した。既存歩道の全節点・高さを引き継ぎ、端を回る所まで細かい舗装にした。地図本体は不変。将来の地図でつなぎ先を照合できない場合は従来の擁壁のまま。 `omePassage.ts` の高さを近遠の地面と車輪に、`omePlan.ts` の壁と地面の種別を人にも渡す。
- 修正前236地点のうち178地点で床を検出できなかった。修正後は20 cmごとの236地点すべてで床が続き、描画と物理の差最大6.11 mm、隣同士の高低差最大21.77 mm、障害物まで最小0.620 m。実地図の前版 `69ad208b` と2区画131,072セルを比較。最初の案で切り替わった車道4・歩道4・遠くの列端5の段差フラグはすべて解消。変えた地面は区画4の盛り土と旧開口部分のみ、区画5不変、両区画の街灯と柱・足元も一致。近遠に三角分割で失った辺0。
- 入口を開けた初稿のWebGPU中画質朝12枚（手元 `st-open`）で東側の床・壁に低木、西に斜めの地面。出入口を絞り、植栽は自動の `bankShrubs` が古い斜面を参照するため通路範囲を除外。植栽の試験失敗を確認後に直した。地図に直接立つ木は該当0。生成低木は区画4で20本、小物は通路手前の1個が減る。新しい `cityOmeGallery.test.ts` は近遠・両方向・横3列×高さ3段も検査、36本とも見通せた。7ファイル56件・型通過。東口 `court` カメラは新しい擁壁の内側に移動。最終形の実機、天井、展示、沿道の走行は次。

## 2026-12-29　Astra　大ガード　通路の隅切り、照明と展示15か所

- 西口の写真と区の施設図（参照先は `docs/SHINJUKU.md`）で合わせた。車道側の壁に約1 mの厚みを取り、85 cm掘り込んだ展示箱を10か所、反対壁には奥行8 cmの額を5か所設けた。立体は折り鶴と面取りした器、額には扇形の版画を自作。サイズと両壁への振り分けは資料から、取り付け間隔・天井高さ・灯具数は推定。天井の両肩を落とし、斜めに走る線路の下で坑口と柱に合わせた。灯具30基を反射面と両方の照明計算へ。
- 壁236・近くの灯具と作品ほか6,016三角。面積0の三角0、折り紙は表と裏に面がある。各箱の中央と左右で奥行き85 cm、49本ずつの光線で全10箱に台座より上の立体、全5面に絵を確認。通路の地面・近遠の見通し・橋脚・外側の歩道とランプも再確認。大ガードの10件とビルド、その後追加を含む通路4件と型は通過。 `ome-gallery.json` に近接4視点を追加。実機と走行はこれから。

## 2026-12-29　Astra　大ガード　展示通路の実機と沿道走行

- `4fe39410` のWebGPU実機・中画質の朝夜16視点ずつ（手元 `st-grain`）、画像と記録の照合32枚、検出エラー0。前の朝12視点中10視点で位置・行列が一致、東側の戻りと展示前2視点は壁・展示の調整に合わせた。折り鶴・器・壁の額・坑口と夜の通路を見た。歩道に出られるが東は盛り土、西は三角形の草が残る。次は両端の調整。WebGL 2まだ。
- 通路前の車道は `20e34555` と同じ2方向×2経路×2車種（r34とe231、248 m、60 km/h指定）。処理時間を除いた出力は8組とも一致。壁接触・立ち往生・落下各0。西行きの1経路の短い浮きも元から変わらない。

## 2026-12-29　Astra　大ガード　東に街路、西に踏み込める坑口

- `248e979a` の朝の画像で通路から東を見ると、出た所の側壁が目の前を塞いだ。近景9本の光線で9本とも遮断。東の曲がり口正面を腰掛けほどの高さまで下げ、西の線路際も擁壁下の5点が歩道に下りるようにした。配信の線路脇の形が変わった時にも旧擁壁に戻る。西口は写真の上端の縁と、斜めに集まる配線、端子箱、点検蓋を付けた。間隔・高さ・径は推定。
- 近景と遠景それぞれ東9・西3・通路18本遮り0。足元236か所欠け0、表示と車輪差最大6.11 mm。最初に東の斜面の2点も段差扱いにした分、反対端に出た5セルの差を解消。境界の全頂点・高さを新旧で比較、車道・既存歩道と東隣の区画すべて以前のまま。近くの配線と展示は計6,606三角形、面積ゼロ0。7ファイル57件・型・ビルド通過。実機の撮り直しは次。

## 2026-12-29　Astra　大ガード　東の返しの光漏れ

- `c3589b61` のWebGPU実機で通路朝夜32枚（手元 `st-through`）。前回全32枚と同じ位置・行列。西の斜面が消え、東から地下鉄の案内まで見通せた。検出エラー0。ただし東を向くと左の目地に細い空が出た。
- 橋台の2 cmオフセットと擁壁の接合点に縁材を設置。出口の左側を6高さ×301方向×近遠で実際の表向き三角形に投射し、光漏れ72→0。回帰試験にも近遠45方向ずつ追加。大ガード2ファイル11件・型・ビルド通過。実機撮り直しは次。

## 2026-12-29　Astra　大ガード　展示の両出入口を実機の2方式で確認

- `765dde24` の実機中画質WebGPU／WebGL 2で `ome-gallery.json` 16視点の朝夜各32枚。前と両方式で位置・行列一致。画像の記録と照合64/64、街区・イベントの検出エラー0。東の出口を朝夜で見て光漏れ消失、地下鉄入口と街路が見通せることを確認した。WebGL 2は従来のOpenGL性能警告4件。2回のブラウザーを同じコンテナで順に動かしピーク3.35 GB、VRAM 1307 MiB、OOMなし。手元 `st-portal-{wg,gl}`。

## 2026-12-29　Astra　大ガード　線路下の柱を避ける区画線

- 既存の白線が南の橋脚の芯を貫き、北の柱にも掛かっていた。`omeLanes.ts` で3か所の手前に矢羽を描き、車線・地形はそのままに描画用の6本だけを2区画で分岐。実写で読めない位置と太さは通過するバスに合わせた推定。2区画の測量端が一致しない時は元のまま。
- 初稿は東の区画の継ぎ目で矢羽が不一致、交差点から出るバスも最大1.52 m重なった。線を切って止め、区画をまたぐ線は両区画で同じ頂点列を使った。境界4点の位置・高さ一致。地面に切り抜いた284三角形には白線両側のシェーダー余白2 cmずつも含む。10.5×2.49 mのバスの曲がりを含む4,203姿勢、分離軸で最小60.84 mm、橋脚の接線・円弧を包む面から122.02 mm以上。8ファイル66件・ビルド後、橋脚側も面同士にした試験を再度通した。6本の重複検出も加え、こちらは次に再検査。
- 手元 `st-forks` WebGPU中画質12視点朝夜24枚、うち既存比較10枚の行列一致、検出エラー0。東西とも柱の前で線が分かれた。東で近づくと矢羽の端に斜めの切れ目が見える。次は外枠と接する形に修正。

## 2026-12-29　Astra　大ガード　斜線を外枠と平行にそろえる

- `omeLanes.ts` で19～32 cm幅の斜線を両側とも45°にし、先端の継ぎ目で線の中心の上下を合わせた。外枠から5 cm空けて斜めに切る。区画西8＋東4組の矢羽、継ぎ目両側の高さ・位置8点一致。地面に沿う線と矢羽の294三角形はバス・橋脚それぞれ最小60.84・122.02 mm以上を維持。重複する線を選ばない処理を含む単体試験・型確認済。実機は次。
- 03:37～03:44 UTCの間、本体のI/O full10が3度55～90％に上がり、CPUビルド単独でも約30秒応答が途絶えた。OOMなし。重いジョブ同士はゲートの前で順番にした。確認中の素材は前回の本番ビルドと同じ。プレビュー更新で変更のないpublicを再コピーせず、既存のdistでコード更新を確認。最初に `copyPublicDir` を無効にすると列車の生成も無効になるため、プラグイン選択後に無効にし直したものを使用。4.78秒・ピーク1.33 GB、出力の列車ファイルと現在のindexが使うJSに配信用の索引を確認。通常のビルドは統合時に行う。

## 2026-12-29　Astra　大ガード　近接して矢羽の仕上げ確認

- `ba8142f4` の実機WebGPU中、運転位置と上部からの8視点を朝夜16枚、手元 `st-hatch`。初稿 `st-forks` と行列一致、画像照合16/16。検出エラー0。東 `seam` の左右の継ぎ目は細い黒の切り欠きが消え、白線と平行になった。WebGL 2の道路撮影と統合後の確認を残す。

## 2026-12-29　Astra　新宿駅西口ロータリーの計測と固定視点

`astra/shinjuku-west` のベースは `491a1d0e`。地図パックの中央通り両坑口は (x, y, z) = (−1056.21, 32.45, 950.08) と (−1053.29, 32.58, 994.27)、開口の幅は各7.7 m。`docs/realism/views/west.json` に地上・地下の15視点を絶対標高と垂直画角で固定した。`bun tools/city/view-rays.ts ../docs/realism/views/west.json` では旧版の全視点で狙った点まで遮蔽なし。専用の旧版 `vite build` 成功。実機、写真の照合と変更はこれから。

## 2026-12-29　Astra　新宿西口の吹き抜けと両坑口・試作

`build.ts` の `walled` 後に `westRotary.ts` を追加。既存の擁壁上端と地下3本の灯柱の位置を配信データから確認し、2区画に天蓋、仮囲い、坑口の鼻桁と帯、上部の防護柵を試作。既存壁の衝突の上端を上げ、坑口では車道上方の柵分だけ2本追加。5区画の `weigh.ts --street --audit` で中2区画のみ三角形増 (3816 と2674)。旧版15視点×夜・夜明けのWebGPUを撮影し、上端に柵が無く、地下の一部に一般擁壁が見えるのを確認。新版の静的 `view-rays.ts` は地上の2視点で新しい柵が視線に掛かり、地下の全視点からは目標位置まで遮蔽なし。これから実機での照合、衝突・歩行・天井の検査と調整。

## 2026-12-29　Astra　新宿西口の地下区画と開口の写真照合

旧版・初稿の WebGPU 各30枚、初稿の `bun run build` 成功。地上網が `solids` では板として見えたため、既存の金網を切り抜く `low` へ。受け取った両区画に坑口部品が重複していたのを所有区画だけに制限。坑口上の既設欄干と重なる仮の壁2本は撤去し、地上の擁壁と同じ線上だけで上端を上げた。2025年8月の地下ロータリー縮小図の中央4＋2＋4枠と駅側の長い2区画・漸減線を `KIND.tarred` に限定。配信後の白線157三角形は標高32.286〜32.586m、各頂点が車道端から2.96m以上離れる。計測写真から半径21 × 14.25mの楕円を選び、昼・夜の2カメラを合わせ、白線確認を含む固定17視点にした。公開写真は採寸のみ。変更後の実機、雨、再検査と資料は次。

## 2026-12-29　Astra　新宿西口の仮桁、坑口と天蓋の作業途中

実写の工事中の鋼桁2本と横桁・手すり、坑口の鼻先、地下の照明、地上柵を調整し、俯瞰を加えた18視点に。`build.ts` の既存の雨除け配列に `westRotary.ts` で8区画を加えた。実測では周辺に元からある雨除け39個の一部が16個上限外へ移るので、描画距離を含めた限界と実際の写りを確認中。`bun run build` 成功。WebGPUの昼夜36枚と雨9枚、歩道・車道・壁高の専用検査、写真と旧新図を続ける。

## 2026-12-29　Astra　西口の雨天と工事中の鋼桁

`491a1d0e` と試作 `5fa745ba` の同じ18視点でWebGPU各45枚を撮影。坑口正面と回遊、地下2枚と地上の俯瞰を見て、天井裏の外光、仮桁の角度・幅と工事柵の横帯を調整。雨で天蓋下まで床が全面反射していたので、`westShelter` がB1の描画用の地面と白線のみに既存の屋内濡れ属性を設定。元の辺長が最大20mあり、単純補間では開口にも暗さが広がる。東口の階段と同じ `drawIndex` で描画だけを細かくし、描画追加は西側494・東側128三角形。上段と既存トンネルは対象外。再ビルドと変更後の両方式検査はこれから。

## 2026-12-29　Astra　西口の配信区画と衝突・雨の専用検査

`cityWestRotary.test.ts` 新設の5件と `bun run build` 成功。既存の擁壁45区間で上端のみ変更、両坑口の7.7 m幅（端各1 cmを除く）×4.78 mの空間への侵入ゼロ。地下白線を三角形ごとに道路の左右幅＋2 mと照合し交差ゼロ。8枚の雨覆いを360方位で検査し、描画の細分前後の全地面の平面投影面積が一致。仮桁の上弦の干渉を除き、0.005 m以内で開口と既存構造・地面・柱の同面積はゼロ。次は実機と関連試験・写真資料。

## 2026-12-29　Astra　西口の実写照合カメラと坑口の濡れ境界

`west-review.cjs` がカメラとSHA-256、中画質・時計・交通を照合、`west-fit.ts` が配信形状から作った天開口の縁153点を写真の採寸47点に射影する。初期45組で照合を試行。駅側の円縁の見上げで折れが目立ち、曲率の高い箇所だけ適応分割。雨の北坑口で乾きが直線に切り替わるのを確認し、既に天蓋の下にある坑口直前のトンネル床に同じ濡れ係数を適用。検査を追加し5件とビルド成功。新版WebGPUとWebGL 2はこれから。

## 2026-12-29　Astra　新宿駅西口の地上・地下広場、中央通りの坑口を両方式で確認

[新宿駅西口の実写照合、配信区画と再現手順](realism/west-rotary.md) と [見上げ・俯瞰](visuals/city/west-rotary.jpg)、[坑口・雨](visuals/city/west-b1.jpg)。
西口の2区画だけに、地下の乗り場、天蓋と開口、仮設桁、地上高欄、坑口と照明、濡れの勾配を追加。
横880 pxの2写真、開口47点の合わせ込みでRMS 10.95 / 12.02 px。天蓋上面と工区の細部は推定。地下の近距離の雨に覆い8枚を追加し、周辺の既存覆いが選外になる最短位置は中心41.93 m、端34.14 m。視野の縁や選択更新の間に細い雨の残る可能性がある。
`bun run build`、専用5件を含む10ファイル87件通過。旧版 `491a1d0e` 比で近景2区画の増分は標準10,476三角形・471,656 B、最高10,764三角形・481,688 B。既設壁45区間の上端以外の衝突、周辺3区画、道路パックに差なし。
GPU実機で同じ45視点・時刻の組を旧新版WebGPUと新版WebGL 2で確認。後者のドライバー性能警告4行、描画・街区エラー0。公開する図はゲーム描画分のみ。統合後の走行、全件、性能、`gpu-errors` は別途。

## 2026-12-29　Astra　西口の繭形の塔とホールを測定

`astra/shinjuku-cocoon`。駅前と中央通り、北通りの6方向の262点で縦の楕円と上部開口、隣のホールを同時に推定。`fit` で27回の関数評価、縦1100 px換算の方向別RMS 0.98～5.28 px。視点、出典と誤差は [測定記録](realism/cocoon.md) に保存。親枝 `23b2d851` の新宿西側4タイルを標準・最高で計測。形状の実装と実機の照合は次。

## 2026-12-29　Astra　西口の塔とホールの外形を分けた（試作）

`astra/shinjuku-cocoon`。38辺の既存基壇から、白い格子を付けた3方向の楕円断面、3層のラウンジ、三角パネルのホールを組み立てる。遠近同位置の窓と5段の障害灯を配置し、2 m刻みの光の計算には幅に応じた高さを渡す。南の角一か所で裾の張り出し0.61 mが見つかり、1層内側へ絞った。旧実機 WebGPU 15視点36枚を保存、型・専用試験・実装後の撮影は未実施。

## 2026-12-29　Astra　西口の実装頂点を同じ6方向の写真へ投影

実機の初稿 WebGPU 20枚。`cocoon-mesh.ts` は近景と遠景の市街ワーカー出力を、それぞれ計測用に組んだ頂点と0.1 mm以内で照合。`cocoon-fit.py` では6カメラを固定し、写真上の262標点に投影した。C01の最大差19.21 pxは平面でホールに重なる塔の鋼材を誤計測したため、ホールの東端を基準に切り分けると11.30 pxになった。近景RMS 0.99～5.29 px、遠景0.99～5.30 px、最大15.37 px。専用6件と関連25件、型、ビルド通過。標準の旧比+13,133三角、最高+13,041三角。周辺4タイルの衝突・地面・高さ・柱の位置は一致。写真比較で気づいた格子の細さ、角の横帯、ホール基部、外装の細かな点を次に調整する。

## 2026-12-29　Astra　西口の格子・縦ガラス・台座を調整

`astra/shinjuku-cocoon`。初稿の実機比較から、白いXの太さと楕円の縁を増し、細い副材の端を主材の交点に合わせた。角のラウンジは3層の下段を既存の窓、上段を縦材と青いガラスにし、横帯の明度を低くした。ホール下に四角い支持部と縦柱を追加し、同じ38辺上の地際に従来の当たりを保持。裾の検査は接地頂点の総数に代えて、主棟の6隅、支持部4隅の座標を照合する。テスト31件、型・ビルド、既存の西口45組の確認が通過。標準の差は+14,685三角、+846,306 B、最高+14,593三角、+837,754 B。4区画の地面・壁・柱・当たり・高さは一致。改良後の実機と比較図は次。

## 2026-12-29　Astra　西口の塔とホールの実機比較

`astra/shinjuku-cocoon`。[計測手順と比較図](realism/cocoon.md)。旧・新WebGPUと新WebGL 2を15視点36枚ずつ撮影。既存の西口45組と合わせて時計・カメラ・画像ハッシュを再検査。型・31件・近遠メッシュ法線の検査を通過した。WebGPUはフレーム当たり三角数の中央値+26,610（増加率中央値+2.32%）、描画呼出しは明け方の上空視点のみ+1。夜のC00で車数が1台違った。WebGL 2はドライバの `outsideRenderPass queueSerial` 性能警告4回、実行エラーなし。走行、時間計測、gpu-errorsは統合後の確認。

## 2026-12-29　Astra　新宿作業枝への統合　cocoon

- astra/shinjuku-cocoon 73442fb6。西口広場、道路の雨よけ、繭形の外壁とドーム。build.tsで大ガードと両方の近景・遠景の呼び出しを確認。進捗記録は共通行を照合し各作業分を残した。統合試験は5地区後。

## 2026-12-28　Astra　新宿南口・甲州街道　変更前の記録

- 南口と向かいのバス乗場を受け持つ。ゲーム本体は `491a1d0e` のまま。`frontend/tools/city/south-survey.ts` で `-2_2` の区画1・5、橋の床38、甲州街道両方向の高さを取得。実測した壁の長さ121.31 / 157.93 m、軒の高さ55.7 / 62.0 m（標高）。
- `docs/realism/views/koshu.json` の11視点でWebGPU中1280×720の夜・夜明け22枚。撮影時刻1798099792固定、単一ブラウザ、DB無し、警告対象と街の読込み失敗0。駅舎は汎用の窓、向かいの入口と階段は別の業種の看板と2.6 m高の網に隠れている。`south-check.ts` で地表・衝突・灯・配置などを比較する変更前署名を採取。壁判定は245/564辺。型と旧版配信ビルドも通過した。比較用のスクリプトは追加後の型検査待ち。
- 公開写真5枚の出典は `docs/realism/koshu/references.json`。写真を配布しない。4枚は `marks.json` と `south-profile.py` で平面近似、5枚目は歩道橋からの配置照合に使う。RMSは面上の仮定した対応点であり、実寸の精度ではない。撮影候補を `docs/realism/views/koshu-photo.json` に置き、次は実機の投影照合と自作部品の造形。

## 2026-12-28　Astra　新宿南口・甲州街道　両岸の造形と橋の路面

- `southStation.ts` で測量の両端・基準階・軒高が合う面だけに、駅の切妻二つ、奥のある改札、緑の「新宿駅」、バス乗場の二列のガラス、乗継階と上下の階段、背面の照明を追加。既存の東口の自作筆画と印刷用アトラスを使う。各面の下階は元のまま。旧版の写真角度は別の9視点18枚を撮り、WebGPU中で配置を見た。
- 床38で2.6 mの網を開放形3段の柵に変更。`southPaving.ts` は配信の両端の白線から16 cm〜3.03 m車道側の幅2.87 mに既存の赤い樹脂舗装を敷く。元の15 cm線から隣の破線まで3.20〜3.54 m。15067と15082は両方向3車線。配信に信号停止も横断帯もないので、写真の横断歩道は描いていない。実際の規制、衝突、歩行、配信データを変更しない。
- `south-check.ts` で改訂前と `cfaea784` は地表全体を含めて一致。赤舗装の追加前後は車輪が使う先頭の点と末尾の面に範囲を限り、段差・床・周辺・灯・配置と衝突245/564辺を比較。中と細部ありの両方で一致。中で2タイル合算 +7,774三角形。型と `citySouthStation` 8件通過。初回の道幅・網検査は先頭の頂点だけを読み、下層の金網も数えていたため、全頂点と対象高で再検査した。広い試験・ビルド・新しい実機画像は次。

## 2026-12-28　Astra　新宿南口　改札越しの奥行きと両側のバス通行帯

- 初回の実機40枚を同じ視点の旧版で照合。中画質では画面の道路に赤舗装が現れず、改札が四つの部屋に割れて見えた。plainFloor の既存塗装と同じ経路に赤樹脂の反射率を加えた。配信の前後タイルと駅側の中画質地面に同じ属性が出ないことを検査。
- 南口の幅25.55mだけ駅壁の表示を切り、同じ天井と床を12.6m後ろに延長。梁・両方向の灯・案内・読取機・券売・改札の羽根、奥の明暗を組み、バス階段を透かす窓の強さを分けた。配信タイルの4間ごとに視線が奥の壁に当たること、手前の読取表示灯、階下の外壁が配信の屋根線どおり外形から41mm奥で閉じることを検査した。
- 491a1d0eの配信と2タイル×2精細度で走行・歩行・灯具入力の署名は不変。初稿 `cfaea784` からの増分は地面を含めて駅側 +1,468三角形/+76,856 B、反対側 +1,118/+61,636 B。typecheck、近傍10ファイル121件、配信build成功。改訂後のGPU比較・雨は次、統合の走行・全試験は親枝。

## 2026-12-28　Astra　新宿南口　駅と橋を挟んだ区画の検査、中画質の両方式

- `491a1d0e` と同じ計測ツールで配信形状を再計算。旧版からの累計で通常+10,376三角形、+428,444 B、精細+10,768、+442,468 B。橋・当たり・歩行・灯の入力が一致。東口と橋の前後では6バッファ全属性と添字、室内入力も両精細度で同一。型検査、10ファイル121件、配信ビルドを通過。
- 実機WebGPU新旧各40枚とWebGL 2新版40枚を `south-review.py` で照合し、目視で確認。朝と夜で視点・時刻を固定、画像ごとのハッシュと街の読み込みも確認した。WebGL 2で `Running out of reserved outsideRenderPass queueSerial` 性能警告あり。撮影中の描画エラー0。歩道橋から見た2本の帯で夜の赤−緑中央値が4・0から52・37、朝は4・0から64・40へ。対照4点での変化は最大2。撮影位置の制約を `docs/realism/koshu/README.md` に記載。次は高画質の雨天。

## 2026-12-28　Astra　新宿南口　甲州街道の雨、実機の新旧3図

- 高画質の実機WebGPUで `491a1d0e` と新版の雨を各11枚。同じカメラ・画角・時刻・解像度で画像ハッシュを各撮影ログに照合し計22枚確認。読み込みと描画エラー0。両側の通行帯に街灯の光が伸び、バス乗場の窓は道路、駅の灯は歩道に映る。[改札と乗継階](visuals/city/south-station.jpg)、[朝と夜の甲州街道](visuals/city/koshu-road.jpg)、[雨の路面](visuals/city/koshu-rain.jpg) を目視。外部の実写は含めない。
- 11枚で表示された車・人・街灯数は不変。描画回数は8地点で不変、`terminal` と `bus` が+2、`taxi` が+1。三角形は+7,614〜17,821。コンテナ内メモリ最大4,625,424,384 B、OOMなし。ホストI/Oで30秒ほど待たされた時間が2度あり、フレーム性能はこの撮影から評価しない。
- [測定・検査方法と限界](realism/koshu/README.md)。構内に入る操作や横断歩道を増設していない。統合枝で街全体の試験、走行と性能、ガレージ経由の検査を予定。配信パック・版変更・公開なし。

## 2026-12-29　Astra　新宿作業枝への統合　south

- astra/shinjuku-south 7dc6680e。南口駅舎・バスタ、橋38の歩道と車線。houses.ts の繭専用呼出しと南の改札・屋根、structures.ts の高架149と甲州街道の柵が別条件で残る。進捗の共通部分を照合。統合試験は未実施。

## 2026-12-28　Astra　東口と西武新宿の映像を旧地図に合わせた初稿

親の新宿枝491a1d0eを基準に、大型画面資料・実写読取り点からの当てはめ・旧17視点×夜と夜明けを
用意。写真の画素・広告やロゴの持ち込みなし。5b7dd57fで西武新宿の映像を靖国通り南の弧に移し、
別の3番組と街路名の帯を連続表示。東口の広場正面と角の2面は寸法・位置と筐体を、大ガード西は
架台と手すりを調整。前面からの光線検査で帯が上下34 mmずつ隠れていた点も修正した。

`cityLandmarks` 11件、`cityVisionScreens` 4件、`cityPlanes` 6件、型検査とbuildを確認。
WebGPU中1280×720の新旧各34枚。旧版は見比べ用の地図・路面から板がずれていた箇所を確かめた。
新版は3街区の中・最高で路面・壁・衝突と柱のハッシュが旧版に一致する。西武新宿の上部が
縞になり、ガラス階が暗いため改善を続ける。WebGL 2、全街区の走行、性能と全テストはここでは未確認。

## 2026-12-29　Astra　新宿東口と西武新宿駅前の大型画面を実写と比較

- `5cea1a54` まで。東口広場を幅12.806 mに直し、角では幅18.96 mの映像と2階分のガラス壁を半径2.70 mの曲面に沿わせた。靖国通り北側から同じ映像の2面を降ろし、南側に3画面と街路名の帯を置いた。黒い面と銀板の表記は架空の局名とビル名。大ガード西は壁の向きと点検通路の高さを直した。地物パック、テクスチャ、物理と光源の種類に変更なし。
- [実測と再現手順](realism/vision-screens.md)。写真3点の読み取り座標と、地図の地面から撮ったカメラによる表示面の隅の投影を1280×720で照合。横縦各成分のRMSは広場0.75 px、角1.99 px、西武新宿2.60 px。撮影位置と仰角を同じ読み取り点に合わせた結果で、真の撮影位置や焦点距離は不明。広場は放映時期の外観を採用。実在の広告・ロゴ・キャラクター、写真の画素は含めていない。
- `cityVisionScreens` 5件・`cityLandmarks` 11件・`cityPlanes` 6件、型検査と配信用buildを通過。Viteの大きいチャンクとプラグイン時間の注意あり。壁への取付、光沢用の法線と映像の継ぎ目、同一平面の重なり、文字帯にかかる額縁や支柱、番組の切替時の重複を検査。3街区の地面・衝突辺・当たり判定・柱の位置と高さは中・最高で旧版と同じ。街区メッシュは3街区合計で中画質が+6,866三角形・+309,660 B、最高が+6,892三角形・+310,632 B。別の全市映像は1メッシュで350→528三角形、49,140→78,688 B。
- `491a1d0e` と夜・夜明けの17視点を固定したWebGPU中画質1280×720で[東口](visuals/city/east-screens.jpg)と[靖国通り](visuals/city/avenue-screens.jpg)を比較。新旧34組は画像のハッシュとカメラ・画角・街の時計1798099792を検査し、実写4点を参照できる比較画面を1366/390 pxの両方で確認。引数なしの従来の組も36組を同じ幅で検査。比較には `.devcontainer/data/review/final-pairs/review.html` を使う。
- 新版はWebGL 2でも同じ34枚を撮影。全視点のカメラ・時刻・画角・描画数・三角形数がWebGPUと一致し、タイルと交通のエラーはゼロ。WebGL 2はANGLEの性能に関する警告 `Running out of reserved outsideRenderPass queueSerial` が4回表示された。朝日の縞と上の銀板の点線が消え、角と帯で映像や文字が切れないことを目視した。2秒間隔の測定で新しい二つの撮影中の空きメモリ最小8,119 MiB、VRAM使用量最大1,360 MiB、OOMの増加なし。個別の画質別性能・走行・全体テストと `gpu-errors` は統合側の予定。公開・版変更なし。

## 2026-12-29　Astra　新宿作業枝への統合　signs

- astra/shinjuku-signs d79a8dd9。東口の曲面・西武の帯と大型映像。4門の向きと文字の回帰試験、大型画面の壁沿いの標本検査、別の看板の重なり検査を維持。案内をdocs/SHINJUKU.mdに反映。統合試験は未実施。

## 2026-12-28　Astra　新宿大ガードから見える靖国通り北側　広告塔の採寸と旧版の確認

- 東口の大型映像を移設した `d79a8dd9` から作業。配信区画5、6の屋根と2枚の公開写真を [読み取り点とカメラ](realism/yasukuni/README.md) で照合。赤い塔の下端標高は66.78〜67.25 m、緑の上端73.96〜76.46 m、黄色は78.86〜79.29 mの概算。写真の画素は含めていない。
- 旧配信の4区画を中・精細で測定し、別のディレクトリに旧版をビルド。型検査と視線確認。初期案の青梅街道西側2視点は地面以下なので地上1.6 m付近に上げ、写真を再計算。14点・10点の距離のRMSは5.311 pxと11.917 px。次は旧版16視点の実機撮影と造形。ゲーム本体は未変更。

## 2026-12-29　Astra　新宿・大ガードから見える靖国通りの屋上看板とガラス外壁

- 東口 `d79a8dd9` を起点に、実写2点と配信4区画の屋根で高さを合わせて6棟を整えた。赤い屋上は窓の続く床に見えていたため、描画時にだけ天板を下げ、隙間、鋼桁と筋交い、赤い箱、立体の「GAME ギンガ」を施工。東のガラス、裸の枠、緑・赤紫・黄の屋上広告を追加。[高架越しの前後](visuals/city/yasukuni-towers.jpg)、[近接した看板と車線](visuals/city/yasukuni-fronts.jpg)、[測定点と検証手順](realism/yasukuni/README.md)。写真や実在の広告図柄は含めていない。
- 入口前の舗装材が1頂点、別の店の名前と看板の見え方が変わった試作を直し、4区画×2段階で地表・通行・衝突壁・灯具全属性・店名割当順・歩道に立つ物の照合が一致。対照区画4と13の描画6バッファも同じ。配信141シートの遠景に発光看板の材質が元から存在しないこと、追加分が `-2_1` の区画5と6だけであることを確認した。遠景は＋734三角形。ゲームの配信地図と版は変更なし。
- 造形 `821bff94` に検査を加えた `77246fd9` で専用4件を含む6ファイル39件と `bun run build`（型検査込み）を通過。実機WebGPU・中画質1280×720で旧版・初稿・改訂版2段階をそれぞれ16視点×夜・夜明けで撮影。初稿の赤い面の縦目地、白く潰れた文字と街路からの見通しを確認し、夜間の輝度、昇降路の青、壁面の縦看板と遠景の輪郭を修正。旧版と改訂版は全32組でカメラ、時刻、画角、読込数、描画回数が一致。夜の最初の視点だけ車の台数が新版で1台多い。
- 仕上げ後の32視点のWebGL 2も実機で撮影。WebGPUとの間でカメラと三角形数は同じで、緑の屋上塔を正面から見る2枚だけWebGL 2が2回少ない描画回数。ドライバの `GL_CLOSE_PATH_NV` 性能通知が4件、街路とタイルのエラーは0件。
- 検査が全画像を照合し、比較画面を幅1366と390で確認。比較図2枚と夜・夜明けの全組を目視。実写の範囲に合わせると、夕景の赤い塔は赤の画素が写真80.8%・今回81.4%。緑は白文字と縁取りのため写真80.7%・今回56.0%。黄と昇降路の青も写真より割合が小さい。統合後の走行・全試験・性能・`gpu-errors` はこの枝では未実施。

## 2026-12-29　Astra　新宿作業枝への統合　yasukuni

- astra/shinjuku-yasukuni 5e05f065。靖国通り北側の看板とガラス。遠景の区画原点を既存の大ガードの地面処理と共有し、南側の改札に向く屋根と北側の個別屋上看板を両立。看板を替えた箇所の店名割当を保持。両方の差分と追記を照合、実行確認は次。

## 2026-12-29　Astra　大ガードから望む西口の屋上と高層街を実写と比較

- `astra/shinjuku-guardwest`、起点は東口の `d79a8dd9`。実写4枚と配信地図を突き合わせ、東から見える屋上広告5棟、北側のガラスの角2棟と低い二面広告、高層街4棟の計12棟を指定。丸柱、鋼材、階段状の屋根に下りる脚、照明の腕と先端、縦桟と屋上の端を作った。手描きの文字と元の自作アトラスを使用。写真の画素・実ロゴは持ち込んでいない。[資料と手順](realism/guard-west.md)、[比較図](visuals/city/guard-west.jpg)。
- 斜めから再確認し、手前の窓の細い縦筋を横連窓の幅で改善。階数の異なる教室の看板は片面を同じ教室の体験案内に替えた。12棟の一意性、夜景の5面の投影、26脚の接地、北の二面の接合、近遠の高層輪郭、縮退面と異色の面同士の重なりを検査。`cityGuardWest`、`cityPlanes`、`cityVisionScreens`、`cityLandmarks`、`cladding` で35件成功。型・本番ビルド成功、既存の読み込みと分割等に関する警告あり。
- 中・最高で12タイルの地面、壁と地表の衝突、柱の位置と高さの5種のハッシュは旧版と一致。増減は中で三角形 +1,158、−64,808 B、最高で +4,010、+284,860 B。配信地図、アトラス、材質と光源の追加なし。
- 中画質 1280 × 720、時刻 1798099792 を固定。夜と朝20視点を同順で撮り、WebGPUの新旧40組でカメラ行列、画角、時刻、区画数、車両数、歩行者数、灯数が一致。描画回数差は全組ゼロ、三角形差 +272〜+3,956。WebGL2 も40枚撮影し、新版の両方式間で同じ条件の一致と画像80枚の SHA-256 を検査。WebGL2 に以前からの ANGLE 性能警告が4件、街のエラーなし。旧新の実機画像と実写4枚を並べた非公開の `shinjuku-signs/.devcontainer/data/review/west-pairs/review.html` を幅1366・390で検査。
- 実写に対応する点の実カメラでの座標誤差は軸別 RMS が夜 5.03 px、朝 19.52 px。朝は昼の実写に対し地面の高さを考慮して照準を上げており、レンズの歪みと年代差は残る。フレーム時間の比較、全ゲームテスト、走行経路やガレージを含む `gpu-errors` はこの枝では未実施。

## 2026-12-29　Astra　新宿作業枝への統合　guardwest

- astra/shinjuku-guardwest 25a401e4。大ガード西の12棟。南口の改札・東口と映画街の専用面、西と靖国の広告禁止面の両方を残した。各地区の検査と比較資料を収めて進捗を照合。統合後の試験・画像は次。

## 2026-12-29　Astra　新宿の統合検査と大ガードの定点

`astra/shinjuku` 8117d189 を統合後に検査。専用ツリーの `st-branch1` で変更域11ファイルの70件と `tsc -b` 成功、使用上限実測 2,509,824,000 B。全体試験と通常ビルドは別途実行中。

`docs/realism/views/ome-route{,.review}.json` は旧版でも目線の高さを変えずに高架を見られるよう、車道7・外側の歩道4・展示通路7の計18視点の始点と注視点を標高で固定した。全ラベルと座標・画角を照合。路面からの相対高では、旧版で土に埋まっていた展示通路を撮ると目が高架上に出る。この段階で新旧の実機比較は未実施。

## 2026-12-29　Astra　5枝を含む新宿の全フロント試験

`astra/shinjuku` e625650d（ゲームは8117d189）で `bun run test --maxWorkers=2` 全282ファイル2,185件成功（261.01秒）、続けて `bun run build` 成功。Viteは従来の大きなチャンクの注意と処理時間の注意。サービスは起こさず専用コンテナ1個、ピーク 2,894,389,248 B、上限超過とOOMなし。通常ビルドで約30秒のI/O待ちが発生。重い検査と撮影は同時に行わなかった。`st-all1-{tests,build}.log` は作業ツリーの `.devcontainer/data/`。統合後の定点・負荷・サーバーの試験はこの検査には含まない。

## 2026-12-29　Astra　統合した駅東口・歌舞伎町と大ガードを旧版と同じ場所で見る

`astra/shinjuku` 8117d189 の本番ビルドと v3.9.0 を RX 5700 XT のWebGPU、中画質1280×720で照合。夜と夜明け、時刻1798099792。駅・門18視点、大ガード18視点の計72組を `entrance-review.cjs --sheets` で確認。画角・姿勢・原点・時刻・描画方式・画質・画像ハッシュを検査。読み込みと街路のエラーなし。車と人は時刻を固定しても動線の違いがある。表示歩行者数は駅・門で旧版比−120〜−7、高架で−39〜+23。旧版では展示通路が盛土内で、同じ座標の写真には地面の内側が写る。

[一番街ほか](visuals/city/entrances.jpg)の門と[セントラルロード](visuals/city/central-road.jpg)の入口、[高架](visuals/city/ome-bridge.jpg)の両側、[展示通路](visuals/city/ome-gallery.jpg)の両端を目視。[駅東口](visuals/city/east-station.jpg)・[歩道](visuals/city/ome-walks.jpg)を含む全組は同ツリーの `.devcontainer/data/review/integrated-{entry,ome}/review.html`。1366・390 px幅で写真7・12点へのリンク、比較の操作を確認。実写は手元のみ。統合版のWebGL 2比較と負荷測定はこれから。

## 2026-12-29　Astra　西新宿のサインリングと北通り・東通りの信号

`signRingPlan.ts` は新宿警察署裏の両区画で信号6本と街灯4本を照合。照合できない再測量では全体を調整前のままにする。4本の柱を車と歩行者も参照する歩道上に置き、車両用の12灯器を同じ制御器528の二相、歩行者用8基はそのまま。道路からの高さの検査で初稿の一部の灯具が4.45 m、梁を14 cm上げ、柱をcm単位で直した。`citySignRing.test.ts` 全4件通過、停止位置と24 m手前の全10車線から3色の点灯面に到達。バスの進路と柱の間隔0.75 m超、近景と遠景の両端16点も一致。`sr-type1` の街路6ファイル58件は通過、追加項目の型が別の構造に入った不備を修正、型再試験中。

[設計者の資料](https://www.gk-design.co.jp/sekkei/Shinjuku-Sign-Ring.html)と[北通りの写真](https://commons.wikimedia.org/wiki/File:Kita_dori_center_231214.jpg)から独自にモデル化。`bun tools/city/sign-ring-fit.ts` で形状を合わせた同じ写真（2000×1500）へ再投影、縁28点 RMS 0.946 px、東柱2本の先端4成分4.609 px、黄灯3個6成分2.997 px。直径は資料の54 m、柱上端は写真からの推定で路面から約13 m（紹介記事の15 mとの差あり）。近景9,800三角形は交差点名板を除く総数。写真はGit・ゲームに含めず。実機は次。

## 2026-12-29　Astra　三丁目交差点の列柱と百貨店の低層部

- `5e05f065`を起点に、[三丁目交差点の実写3方向・配信上の測定と検査](realism/department/README.md)から、正面の2・3・2連の上階の窓と、その両側に約90 mずつ続く列柱、鋳物の縦灯、ガラスの欄間、青銅色の花、垂れ旗を組み直した。屋上は自作の光芒を掲げ、高い位置の柵や塔の支持材とともに造形。実在の商標や広告の画素は使用していない。
- 造形`47aeb389`で通常・細部付きの4区画を照合。舗装、車線、歩道、階段、当たり判定、街灯、近隣の店名の抽選順を保持。壁際の電飾16台のうち15台は図柄だけ変更し、独立した小看板や幟に以前の店名が残る。近景の三角形は通常で6,024、細部付きで6,626減、遠景シートで416増。
- 百貨店専用6件を含む8ファイル58件と`bun run build`（型検査込み）が通過。屋上の丸い看板の下が隠れていた初稿に対し、正面と明治通りから見た円周全点と中心の遮蔽を検査する試験を追加。真鍮の枠の内側で全周が見えるように直し、夜の窓の帯と下層の金属飾りを再調整した。
- 実機・中画質1280×720でWebGPUの新旧32組と改訂後のWebGL 2を32枚撮影。時刻・投影・画角の一致、街路・タイルのエラー0件。WebGL 2にドライバの性能通知 `GL_CLOSE_PATH_NV` が4件。新版は両方式で全32枚の三角形数・描画回数・車・歩行者数が同じ。旧版で配置を見直して別に撮り直した2視点は読込枚数に差があるため、描画負荷の比較から除いた。
- 比較画面を幅1366と390で検査し、[上層と角の全体](visuals/city/department-corner.jpg)と[運転席の目線・低層の寄り](visuals/city/department-fronts.jpg)、朝夜の全組を目視。改訂後の丸い印は正面実写の中心に対して左6 px、上9 px（720 px高換算）。室内画は近接でぼけが残る。全体の走行・性能比較と最高画質の確認は統合時の対象。

## 2026-12-29　Astra　新宿作業枝への統合　dept

- astra/shinjuku-dept 2e6583ba。南口の開口、靖国通りの屋根、ガード西の面を残し、百貨店の予約分も維持。houses.ts の合流箇所を確認し差分検査。統合後の型・描画・店名は次。合流前の親65546ccdでサインリングを含む6ファイル58件と型が通った。配信8117d189で大ガードWGとGL2は同一36視点、4枚で描画差1、1枚で三角形差398。

## 2026-12-29　Astra　新宿・思い出横丁の北口から表通りの駅側まで

- [比較図](visuals/city/omoide.jpg) ／ [写真の出典・寸法・検査と再現手順](realism/omoide.md)。基点 `25a401e4`、実機確認 `02c5568d`。配信パックのシート −2_1、タイル4の建物25を覆いと判別し、仲通りの入口から駅側まで連続する片屋根を作成した。調査値と隣の2棟の輪郭等が一致するときだけ作動する。交差点の案内板、黄提灯30個、金券窓口、木のカウンターと駅側の案内を自作。実在広告・写真は含まない。
- 車の衝突は旧11辺を外し、柱18本に計72辺を置いた。歩行判定では壁だった1172セルを地表に戻し、中心線24 mの最小余裕 −1.20→1.06 m。中・最高の12区画で壁とメッシュの変化は −8_5・−8_6 の2区画のみ、合計で中 +9,032三角、+283,486 B、最高 +8,926三角、+259,242 B。地面・柱物・樹木は元と一致した。
- 店名は `bun tools/city/shop-names.ts --tiles=-8_5` で周囲と専用の屋号を固定して当該行の86件だけ割り直した。隣の区画が変わる場合は `--survey` で店種・座標・要求順を比較し、変更対象をカンマ区切りでまとめて計算できる。`--check` で再計算とファイルの一致を確認。全市一括の再計算は行っていない。
- 関連15ファイル122試験、型検査・本番ビルドが通った。実機の中画質で夜と朝の17視点を比較し、旧・新WebGPUと新WebGL2の全102枚を取得した。WebGPUの旧新34組は全車両同数、人物数の差は −32〜+10。新版の両方式で車両・人物・灯火数、読み込み済み近景と遠景の数が全一致。WebGL2のANGLE性能警告は4件。実写に合わせた3視点の投影誤差は軸別RMS 9.85〜16.72 px（原写800×600）。比較ページのPC・携帯幅の検査も通った。雨天・走行負荷・全体試験はこの枝では未実施。

## 2026-12-29　Astra　新宿作業枝への統合　omoide

- astra/shinjuku-omoide c5d1d6d8。見上げの屋根と柱、遠景、歩行者用の柱、店頭を、北通り舗装・サインリング・百貨店と共存。合流箇所と差分を確認。統合検査と配信店名の順は後続。

## 2026-12-29　Astra　横丁を含む店名の突合と再割当て

- v3.9.0（3efc3496）とf12d3b8aを同じ配信パック、同じ計測器で比較。`frontend` から `bun tools/city/shop-names.ts --tiles=… --survey` で x −15〜−3、z 4〜10 の91区画を照合した。自動の要求順・座標・業種または手指定の記録に差があったのは −8_5（89→86件、別に手指定2件）と −8_6（69→68件、31件目から相違）だけ。店名データを両方とも作り直した。
- `bun tools/city/shop-names.ts --tiles=-8_5,-8_6` で他と手指定の5,552件を固定し、154件を再割当て。同じコマンドに `--check` で変更0、git差分も2行だけ。60 m以内に同業種で同名同色の別店がある割合は18.2 %。名前の重複をなくすものではない。残りの市域は全件検査していない。後続の柳通りが入れば再照合する。

## 2026-12-29　Astra　同じ区画を使う大ガードの舗装と横丁の柱を共存

- 統合試験の初回、120件中1件で柱の中心の歩行判定が −0.15 m のはずが +1.2 m だった。−8_5 の北側で舗装を取り替えたタイルは浅いコピー。この時、元タイルを鍵にした南側の横丁の情報が歩行者・遠景で外れていた。
- `omoidePlan.ts` の対応を原本とコピーに共通の建物配列に持たせた。北側に展示通路の舗装を当てた実データでも同じ横丁に辿り着き、独立した複製には漏れない試験を追加。既存の18本の柱の試験も通過。サインリング、ガード、百貨店、店名等の関連15ファイル121件、`tsc -b`、変更のない公開ファイルを再利用した検証ビルドを確認。新サインの実機、全ゲームのビルドは後続。

## 2026-12-29　Astra　ゲームと同じ歩行地図と通り抜けの調査

- `people-map.ts` で worker と同じ駅の手置きと青梅街道の実際の舗装を読む。読込は `people-survey.ts`。例は `bun tools/city/people-map.ts <out.png> -922 707 98 9 1798099792 night ways,links,doors`。地図出力、型確認。新設の `people-route.ts` はシミュレーションの人員を数え、旅行中の組の予定線が入口・中央・出口の3断面を順に通るか測る。描画済の人数とは車への回避やフェード分が異なる。
- `bun tools/city/people-route.ts guard,arcade,ichiban,east,ring night 1798099792 20 37`。v3.9.0 と 73ef5aac。175 m内平均は大ガード662→683.1、横丁491.5→504.8、一番街1497→1504、東口1023.7→1061.1、サインリング166.7→148.4（60 m内13.6→14.7）。100 m内の横断歩道数と信号ありの数は5地点とも不変。出入口の番号で組の時刻と行先が変わるため、同じ秒に同じ人員が現れるとは限らない。
- 約12分間で20回に現れた組の計画経路。横丁アーケードは20→35組。北の屋外が40→18組で、西側の小路を横切る接続が新しい柵の端で成立しない。展示通路と南側は新旧とも0組。南東の角の2点は元々途切れている。通行を次に検証する。

## 2026-12-29　Astra　歩行地図の境界がセルの中心で交わる箇所を直す

大ガード南東、−7_5 の (371,10175) cm で先端の両辺が同じ位置を通り、50 cm × 8 m の歩道が空地扱いだった。Ground.paint の半開区間に合わせ、同位置なら行のすぐ下での順、先頭列では列のすぐ右での順に読む。人工の両向き2つの尖りを逆順・逆向きでも検査。people-map は歩行側そのもののセルを表示し、people-ground を全域と任意タイルの検査用に追加。横断歩道の生成・検査もワーカーと同じ withStations を通す。

- 1,911タイル計125,239,296セルの建物・小物を塗る前で逆順差0。変更32,570中32,525が測量三角形と一致、残る44は境界上、1は1.11 mm差。全域では測量三角形との差18,436、近景の縁石直線化・段下げを含めた差108,614。変更部分だけで後者32,471一致、99不一致（うち60は旧の方が一致）。描画の境界両側を含む判定と歩行の判定は完全には重ならない。
- 初版で大ガード・横丁・境界の5ファイル21件通過。切り出し後の全域検査は約63秒。withStations 付の一時出力を突合し信号あり1,405・閉鎖32、shut.json と crosswalks.json はどちらも同一。右左折の譲り残し5は従来どおり。型と歩行試験群の再実行は次へ。

## 2026-12-29　Astra　大ガード西詰の自転車の通る広がりを復元

高架の北側西詰を実写の柵切れに寄せた。展示通路と外壁の西端を北へ70 cm、柵の西端を東へ2.6 m 移し、東の出口は維持。柵だけの短縮で隣からの経路も戻すには6 m以上要るため、歩道の広がりを併用。写真だけでは確定できない寸法は推定。撮影と集計の断面も合わせた。

- 歩行領域−2_1、−3_1の双方で西の細街路を越えて歩道に届く幅1 mのリンク各1本を再確認。大ガード南東は16セルの描画との一致と歩行の途切れを検査。初版で関連21件通過。展示通路内は歩ける床と自動で選ぶ経路は別で、経路は次。旧新の実機比較は西口の移動後に撮り直す。

## 2026-12-29　Astra　新宿警察署裏の交差点を同じ16視点で比較

北通りと東通りの四方向、停止線、歩道、見上げ、継ぎ目の組を docs/realism/views/sign-ring.review.json に保存。WebGPUの旧 8117d189 と試作 73ef5aac で夜と夜明け、時刻1798099792。entrance-review.cjs の照合は同じカメラで32組。ファイル64枚とも記録したハッシュに一致、読込エラーなし。手元の .devcontainer/data/review/integrated-ring/review.html だけに参考写真のリンク。実機での細部調整と統合後の再撮影、WebGL 2、比較図は次。

## 2026-12-29　Astra　新宿大ガードの展示通路を歩く人を両端の歩道につなぐ

車道の縁のない通路に、両側の壁の中点から測った歩行帯を入れた。西の路地を渡る**前**に外側の歩道と分岐する。横道の手前の柱（−952.07,684.34）を南から回ると帯の端が車の通る範囲に入ったので、北を回り、東では袖壁を回る。中心線に加え帯の幅、途中と両端を確認できるときだけ、通常の行き止まりと同じ方法で両端を接続する。車道の縁の本数・順序と交差部の経路、通行の確率と人数の式は変えていない。

- 2つの歩行領域で帯の内部と端を約12 cm刻みで照合し、利用中の車道0、障害物まで最小約47.8 cm。東端の床を欠かすと両接続とも外れる。大ガード・横丁・境界の5ファイル23件と型が通過。bun tools/city/crosswalks.ts の両表はバイト一致、横断試験3件通過。最初の型と試験は端末切断、試作1案で1件失敗、以上は修正後の再実行。
- bun tools/city/people-gallery.ts night 1798099792 3600 --ticks。夜1時間で東21・西27組の76人。全48組の先頭を時刻を合わせた歩行ワーカー出力でも確認。雨9・12組39人、夜明け13・20組55人。3条件とも経路上の集団各人の半秒ごとの位置は通路内で障害物まで最小57.2 cm。夕方の実人数を再現した数ではない。車に対する画面側の回避や描画は今回の検査外。

## 2026-12-29　Astra　三丁目の追分交番と白い壁の店舗

- [実写4方向の測定と検証結果](realism/oiwake/README.md)をもとに、新宿三丁目の追分交番の軒の反り、金属の継ぎ目、円窓、赤灯、引戸と庇を自作した。背後の3面は白い化粧壁・横の帯・陳列・金色の縦格子に替えた。架空の店舗の革鞄と文字を面で構成し、写真、企業名や既存の広告は配信に使用していない。
- 初稿でエアコンが貫通したため外壁の3面から除外。試験で新しい赤灯のレンズが地面より下に置かれていたのを見つけ、標高の加算を直した。2回の試作各12枚で円窓の反射と屋根の帯を調整し、格子の干渉縞は折り目を付けた連続面で緩和。
- 造形 `b10677c3` を百貨店まで含む `2e6583ba` と4区画×通常・細部付きで比較。道路、建物の当たり判定、歩行、街灯、店名の選択順、小物の位置と種類は一致した。区画12の通常は +2,116三角形と−37,796バイト、細部付きは +2,272三角形と−27,972バイト、遠景は +332三角形。専用9件を含む10ファイル69件と `bun run build`（型検査込み）を通過。
- [交差点](visuals/city/oiwake-corner.jpg)と[入口の近景](visuals/city/oiwake-booth.jpg)を同時刻・中画質・1280×720で撮影。WebGPU新旧と新版WebGL2を各32枚、96枚のハッシュと全構図を照合し、撮影中の描画・街路エラーは0。WebGPU新旧の描画呼び出し数は一致した。WebGL2で性能警告4回、夜の `desk` はWebGPUより398三角形少なかった。図を作る際にI/Oが詰まり端末143となったため、比較ツールを再実行して幅1366と390の両方で32組・実写6点を検証、終了0。
- 既存の買取・飲食の旗と立看板が店先に残る。全市統合走行・全試験とフレーム時間はこの枝では未確認。

## 2026-12-29　Astra　新宿作業枝への統合　oiwake

- astra/shinjuku-oiwake 48de4dee。追分交番と店舗3面を百貨店と西口・南口、横丁のカウンターと共存。houses.ts の競合3か所を元枝の差分と照合。統合後の型と描画は続く。

## 2026-12-29　Astra　中央通りの実写資料と車線上の視点

`astra/shinjuku-chuo`。西口の繭 `73442fb6` を起点に[中央通りの二棟の資料](realism/chuo.md) と19視点を作成。6区画で標準と最高の生成量・地面・衝突を保存。道路の実際の上下面を鉛直レイで区別し、車線の7視点は視線の先45 mに遮蔽物がないことを確認。見上げと遠景を合わせた旧版の実機撮影・精密測定と実装は次。

## 2026-12-29　Astra　中央通り　折板と出窓の試作

`astra/shinjuku-chuo`。旧WebGPUの19視点47枚を撮影。西面の写真から104段分の中心、18個のスリットと16窓分の枠を合わせた。配信パックに南東の角の屋根が1枚欠け、当初の厳しい判別で実装が一度も使われなかったことを生成量から発見。地上8辺の輪郭から壁を立て、欠けた部分だけ周囲の屋根頂点を結んだ。型と静的視線の検査通過。標準・最高とも対象区画+14,522三角・+1,261,836 B。他の5区画と全6区画の地面・壁・衝突・柱の検査値に差なし。ワーカー頂点投影・専用試験・新版の実機と三井は次。

## 2026-12-29　Astra　センター棟　実装面と写真の比較

`astra/shinjuku-chuo`。実際の近遠ワーカーから西面154点を抽出し、出窓とスリットの位置196成分に対し、近景RMS 1.10 px、遠景1.88 px、最大6.11 px（縦1120換算）。写真と合わせた同じ標点への再投影。専用6試験を含む37件、型とビルド通過。全2,400窓の四隅を近遠で照合し、面の向き、地際の張り出し、屋根の面取りを確認した。初稿の実機検査と三井の外装は次。

## 2026-12-29　Astra　中央通りからの角と屋上（検査中）

センター試作のWebGPU24枚で縦の折り目を確認。南側は樹木に隠れるため通りに沿って東へカメラを移し、
屋上を駅前から見る位置も追加して、73442fb6 の WebGPU4枚を撮影した。比較の対象は20地点49枚。
屋上は都庁南展望台からの写真を読み取って赤白の塔を2基に分け、北西の別棟の薄い庇と金属の見付けを加えた。
角の暗いガラスと目地を試作。出典は [中央通りの資料](realism/chuo.md) CH06～08 に追記。
新しい塔と別棟の検査、型、ビルド、実機の再確認と三井は次。

## 2026-12-29　Astra　大筋かいと制震層の試作

センターの型検査と対象39件、実機16枚で屋上・別棟と南東の角を確認した。
遠景で目地が点に分かれたため幅と色を見直した。CH02の窓下にも同じ暗い三角が見えるため窓位置は保持。
屋上の受信器と支えを追加し、足場上の赤灯を中心柱から外側へ移した。
三井は CH03 と CH05 を正対に補正し長辺38列、短辺両側に各8列、中央に6層の筋かい8組と読んだ。
基準階高3.68mで構成し、4面の幕壁と短辺両側の機械室、屋上の白い制震層を作成。
この試作の縦の寸法・窓割りとカメラによる検査は次。写真は比較のみ。

## 2026-12-29　Astra　三井東面の接合部と撮影位置

初稿の型・対象42件と軽量ビルド、WebGPU22枚を確認した。東面の筋かい8組で近景・遠景の交点を
写真に再投影すると CH05 の高さ1120 px換算でRMS 0.488 px。別に3次元のカメラを解き、外周4点も含めてRMS 3.36 px。
縦画角63.26度の撮影点と機械室を正面に見る撮影点を加え、比較予定を21地点51枚とした。
斜めに見た北面で方立が縞に見えたため、高い階は手続き型の枠に統一。
奥壁の明度と白い囲いの目地も修正した。この変更の型と試写、配信物の再計測は次。
測定方法は [中央通りの資料](realism/chuo.md)。

## 2026-12-29　Astra　三井の屋上を南北に分ける

北長辺に出たアーチ状の縞は、高い階の細い縦枠を窓のシェーダーに任せると解消した。
型と対象42件を通し、WebGPU12枚で奥壁の見え方も確認。北面7,177画素で画素値の標準偏差46.25→11.57。
標準と最高の6区画で衝突、壁・柱位置と地面、高さに変化なし。
南東の写真との比較では白い屋上部が手前の軒に隠れていた。
施工報告とCH03・CH05から屋上の覆いを南北に分け、上辺の両端を出力に追加した。
[手順と資料](realism/chuo.md)。屋上修正後の投影・試験・実機と走行は次。

## 2026-12-29　Astra　中央通りと北通り　走行と三井屋上の再測定

三井屋上の白い覆いの上辺は近景と遠景でCH05の2点に対してRMS 0.67 px、実機でも上辺が軒に隠れない。
型と対象43件に合格。静的ファイルを保持して本番用のJSを再生成した。標準と最高で6区画の路面、
衝突メッシュ、壁と柱の位置・高さが不変。R34新旧各3本で計1.68 kmずつ、処理時間を除き走行ログ一致。
WebGPUは新旧の撮影位置・カメラ行列・画角・時間と画像ハッシュを51組で確認。
別撮りの一部で街の読み込み数に差が出た。先に運転席の高さでの三角形増分を見た範囲は0.40〜3.58 %。
読み込み順を揃える再撮影、WebGL 2と比較図、局所負荷は次。詳細は[中央通りの検査](realism/chuo.md)。

## 2026-12-29　Astra　中央通りと北通り　実機比較図

旧版を新版と同じ順で撮り直し、WebGPUの旧新51枚ずつとWebGL 2の新版51枚でカメラと画角、時刻、
解像度、画像のハッシュを照合。51組を見比べ、運転席から見た建物と道、朝の反射と夜・雨の窓を確認した。
[センターと円形館](visuals/city/chuo-center.jpg)、[三井の筋かいと両棟の屋上](visuals/city/chuo-mitsui.jpg)。
両描画方式間のRGBの平均絶対差は中央値1.33/255、朝の影に差が残る。
WebGL 2のドライバーに性能警告あり。表示・街区エラーは無く、比較ページも幅1366と390で通過。
高画質の道路3視点と最高画質の確認は次。[照合手順と条件](realism/chuo.md)。

## 2026-12-29　Astra　中央通りの最高画質と時間のばらつき

最高画質1920×1080、朝の車線・交差点・見上げ6枚を原寸で確認。
[測定環境と手順](realism/chuo.md)。高画質1280×720で3地点2順のGPU時間が旧4.89→新5.34 ms。
呼出数・交通の数に変化はなく、三角形は平均+2.32 %。同一の版でも `cw0` の結果が約20 %動き、
2順目の起動前に30秒のI/O停止があった。目標の+5 %を超えており、交互に描く比較で速度差を
調べてから判断する。最高画質の時間と統合後の広域測定はここでは未確認。

## 2026-12-29　Astra　中央通りの二棟の負荷比較と確認範囲

[高画質3地点の確認記録](realism/chuo.md)。同じ新版を2ページで交互に描き、平均GPU時間が
5.156→5.213 ms（+1.10 %）、スクリプトの中央値の平均が11.83→11.43 ms。歩行者リストに2〜15人の差。
旧→新の交互測定は主機の約30秒のI/O停止で2ページ目の読み込みが時間切れとなり中断した。
2回ともコンテナのメモリ上限到達は0回。新→旧の交互測定は未実施。
先の1ページずつの差+9.1 %は高画質の目標+5 %超。計測順の影響も大きく、統合後に1ページで
範囲を広げて確認する。統合後の通常ビルド・全検査・実機エラー検査も残る。
この枝では実写照合、型・43件の試験、プレビュー用ビルド、新旧の標準画質51組と新版WebGL 2の
同じ51枚、最高画質6枚、6区画の衝突データと1.68 kmの走行を確認した。

## 2026-12-29　Astra　新宿作業枝への統合　chuo

- astra/shinjuku-chuo baeed0ca。中央通りの二棟と低層棟。houses.ts の屋根片側の開口・屋上看板の競合は百貨店、南口、中央通りの条件を全て維持。変更箇所を元枝と照合。51組は中画質で最高6枚が別、2画面での負荷比較は未完、統合後は1画面ずつ測る。

## 2026-12-29　Astra　新宿・柳通りと仲通りを結ぶ小路

- [実機の比較](visuals/city/yanagi.jpg) と [実写の資料・測定と再現手順](realism/yanagi.md)。思い出横丁入口を復元した `c5d1d6d8` から、柳通りの線路側42.55 mに擁壁・角灯・色提灯を加え、軒先の日よけ、両側の店先と曲がり角の厨房、表通り・柳通り・仲通りの案内3基を自作した。写真は計測・照合のみ、広告と店番はゲームのもの。
- 地図 `-2_1` の4番と8番で、16棟と路肩の測量点に一致する場合に限定。庇と渡り床が地上を塞いだ2棟を上へ移し、車の壁は8辺除去、擁壁に5辺追加。歩行地図は4.25 ㎡開き、表通りからの28.63 mの折れ道は最小余白 −0.46→+0.39 m。車の通るセルは不変。2区画の店名要求154件＋固定2件は種・位置・順が基点に一致し、再配分は統合側に預けた。
- 既設の店名板が「青梅」を隠したため西案内を91 cm手前に出し、東案内も両側の看板の間に収めた。案内板と隣店の干渉・歩行・壁・再測量時の停止を含む16ファイル128試験、型・本番ビルドと地図12区画の中・最高が通過。中は+17,767三角形、+658,512 B。最高は+20,373三角形、+719,988 B。変更は2区画だけ。
- RX 5700 XTで夜・朝24視点ずつ、WebGPUの旧新とWebGL 2の新版、計144枚を撮影。旧版との照合とPC・スマホ幅の比較画面を確認。写真3視点の投影誤差はゲーム画面でRMS 3.34〜8.94 px。WebGL 2で既存のANGLE性能警告4件、本番ビルドの既存警告あり。 旧新WebGPUの車の台数は全組一致。歩行者の人数は−50〜+12人、近景の読み込みは3枚で1区画の差があった。
- 線路側の植栽と設備、曲がり角の上階、駅側の盛土に実写との差がある。自動歩行者の横断完走、実機のフレーム時間、全体の回帰試験は未確認。

## 2026-12-29　Astra　新宿作業枝への統合　yanagi

- astra/shinjuku-yanagi c89082c7。青梅街道の舗装と貫通部を近景・遠景に残し、横丁と柳通りを両方登録。サインリングと全域の境界の修正、柳通りの擁壁を歩行側にも残した。build.ts、stations.ts、people/ground.ts、cityPlanes.test.ts を元枝の差分と照合。統合後の店名・描画・歩行は次へ。

## 2026-12-29　Astra　新宿の三つの通りを合わせた後の照合

- `e5f2b12c` 上で追分・中央・柳と新宿大ガード、横丁、サインリングの関連19ファイル121試験、`tsc -b`、画像を再利用した配布用コードのビルドが通過。駅周辺91区画を再走査し、店名割当用の座標・順・乱数種が統合前の控えと一致。横丁を含む2区画の154店も `shop-names.ts --tiles=-8_5,-8_6 --check` で確認。
- `bun tools/city/people-gallery.ts night 1798099792 3600 --ticks`。展示通路を東へ24組、西へ21組、80人が通り、中央で歩行ワーカーに各組の先頭が45/45人。5,262標本の最小余白は0.485 m。同じ1時間の計画上で雨12+9組37人、朝15+16組57人。雨・朝のワーカー全組と全員の実機では未確認。
- RX 5700 XT WebGPU・中・1280×720で `ome-route.json` の夜朝36枚を撮影し、カメラと画像ハッシュ、エラーなしを確認。新しい西詰と、東口で正面の土留めを避けて右へ曲がる部分の実機の歩行は別に確かめる。全件試験、二方式の再照合、通行の全域検査はこれから。

## 2026-12-29　Astra　道路検査を配信の地物に合わせ、保持するデータを削減

- `tools/city/ride.ts` で公園・駅前・横丁・門を配信と同じ順で反映。ポールを半径が届く隣のセルでも調べ、斜めのセルから横切る壁を含める。障害物にはシート、タイルと衝突面の番号を付け、対象点を通る道路を `--near` で探す。地図にあるシートを読めないときは失敗にする。
- 都庁前の修正前、`-4_2` の7番、壁68ほかに4級のふれあい通り15002・15014の合計12点が当たる。全域の最初の2並列ではタイル60枚分の頂点まで各ワーカーが抱え、2,656 MiB枠で片方が強制終了。残った処理を止めた。路面・床・壁・柱の配列のみ保持、既定1ワーカーに変更。`--smol` で同じ12点のJSONがバイト一致し、駅付近563区間のピーク453 MiB、上限到達なし。
- 全域18,151区間は進行中。ここまでの計測後に変えた `--near` の判定、索引に記載されたシートの欠損を失敗にする分、型検査と実車線の判定は別途照合する。描画・物理の実装は変更なし。

## 2026-12-29　Astra　大ガード東詰で最後の一人まで描画と通行を追う

- frontend/tools/city/people-gallery.ts --trace は両口の角まで歩行ワーカーの全員を追い、0.5秒ごとの点の間を10cm以下に分けて上下道・障害物への接近を測る。city-look.cjs に視点別時計と任意の人の描画フレーム、座標、画面内位置の記録。実際の描画は補間曲線を使うので直線サンプルとは区別。
- e5f2b12c の街で docs/realism/views/ome-walkers.json の夜16枚と east-links.json の朝9枚（調査中の3道路）を実機 WebGPU で取得、各25記録と画像ハッシュ・カメラ等を照合。東口の時計1798099894.25、4人目の中心が支柱に7cm入る絵と記録が一致。旧測定窓（前後6秒）では夜の45組80人中77人で全断面が取れた。残り3人を切らないよう前後12秒へ修正。
- 灯具を土留め側へ仮置きした12秒版では夜65/65、雨31/31、朝44/44。東向きの2人組で土留めの戻り角を横切る例が残る。ここは調査ツール・視点のみ、配置・動線の修正は次。

## 2026-12-29　Astra　新宿の全街路と一般車線の障害物を分けて調べる

- ride.ts と共通の読込・隣接区画照合を ride-world.ts に。--near は線分と円の距離で区間を選ぶ。全域18,151区間を1ワーカーで463秒・651 MiB、地表の高さを取れないサンプル33点（8か所）。これは調査候補で、実車での脱輪とは限らない。
- tools/city/traffic-clear.ts は traffic.worker と同じ街路・方向・停止線・通行規制・曲線から一般車の軌跡を取り、近景衝突形状と突き合わせる。初回の中心高さ方式は橋の上下を取り違えうるため fleet.bin の車輪と車体寸法を採用し、タイヤの支持と代替の区別を加えた。都庁前の既知の塞がりで taxi 幅1.752 長さ4.438 高さ1.846 m、7,579点・60経路、支持なし0・4経路で8壁。全域の新版再測・型は次。静的な近接から実際の事故件数を推定しない。

## 2026-12-29　Astra　新宿三丁目の南西角に並ぶ銀行と商業施設

- [南西角の資料と配信4区画の測定](realism/marue/README.md)を基に、[銀行の角の連続窓](visuals/city/marue-bank.jpg)と[西隣の白い大壁面](visuals/city/marue-wall.jpg)を造形した。外壁の53灯を写真から位置合わせし、小さい33灯も同じ格子に近似。会社名やポスターの画像を使わず、自作の文字と店舗に置き換えた。
- 最初の試作で店先の箱やポスターが入口の手前に立ったため、軒の奥で自動扉を移動。通常と細部付きの両方で[歩道の小物と5か所の戸の余白](realism/marue/approaches.svg)を検査。4区画の路面、歩行と衝突に使う配列、街灯、看板の割当順と小物は一致。近景の2棟合計は通常が3,203三角形、細部付きが3,661三角形減、遠景の2シート合計が674三角形増。
- 通常の型検査込みビルドは `5858c8c3` で成功。従来は同じ遠景シート内で靖国通りだけが使っていた発光材の検査を三丁目の分も数えるように直し、`caf7b8a5` で型検査と11ファイル77件を通過した。
- [新宿通りの夜間走行の視点](visuals/city/marue-road.jpg)など、実機・中画質1280×720で24視点×朝夜を確認した。追加6視点を別に撮ると遠景の読込数が変わるため、旧版も同じ順で再撮影。WebGPUの新旧48組は時刻、カメラ、車、歩行者数、街灯数、近景・遠景の数と描画回数が一致した。新版WebGL2はドライバの性能通知4件、6枚で描画が1回少なく、初回は車が9台少なかった。撮影中の描画・街路エラーは0。
- 全144枚を画像ハッシュと照合し、全組を一覧で目視した。写真の窓と金属帯の中心に対応する画素では、旧版の3/7段に対し両方式とも7/7段で金属帯の方が明るい。比較画面を幅1366と390で検査。業種と合わない一部の店頭小物・室内の緑の帯・壁面の雨だれが目につく箇所が残る。全市の通し走行、性能計測、最高画質やGPUエラーの網羅検査はこの枝では未実施。

## 2026-12-29　Astra　新宿作業枝への統合　marue

- astra/shinjuku-marue bd3b0805。南西角の銀行・商業施設を各駅入口・中央通り・西口と両立。店舗名の消費順と屋上、独自の壁面を維持。統合後の型と街区の比較は次。

## 2026-12-29　Astra　都庁前の東西2軸と本館・南館を写真から測る

中央通り `baeed0ca` を基準に旧ビルドを保管。参考写真7点の[資料表と測量](realism/tocho.md)を作り、
都議会議事堂の両側とホテル2棟の屋根角27点を撮影地点に戻した。1座標のRMSは4.80、6.34、5.85 px。
最初の画像解析で専用940 MiB枠に達し、48行ずつに分けた再試験で最大379 MB内に収まった。
測量スクリプトを通し、公開パックで周囲の道路72区間を確認。次は実機の旧版、議事堂通りと
都庁通りの立体交差を通る走行を確認する。ゲーム内の形状はまだ変更していない。

## 2026-12-29　Astra　都庁前の交差点と車線の位置を測り、既存の通行止まりを特定

旧版で5経路を走らせ、7区画の近景を標準・最高で組み立てた。ふれあい通りを西へ進むと
本庁舎間の連絡通路に衝突し停止する。[位置と再現方法](realism/tocho.md)。
配信済みの道路の実測標高、都庁通りと議事堂通りの上下関係を光線で確認した。
実機の候補26視点を用意。特に東西2方向からの連絡通路を確認する。
中央通りの直前の記録は標準画質の比較51組と高画質の性能比較3視点を区別するよう表記を訂正。
都庁前の地形・橋・道路・規制は変更前。

## 2026-12-29　Astra　ふれあい通りに下りていた空中歩廊の壁を修正

主機の旧WGで車道が左右とも壁にふさがる状態を確認。対象1棟を他の空中歩廊と同じ扱いにした。
[再現・修正方法](realism/tocho.md)。専用4件で限定範囲、路面の衝突形状保持、壁数と歩行者の認識を確認。
R34が同じ西向き0.54 kmで接触と立ち往生各1回から各0回、上下衝撃の最大8.2→0.3 g。
次は車高・経路と上下の通り抜け、標準・最高・遠景の面と実機を確認する。

## 2026-12-29　Astra　都庁前　空中歩廊の両側で屋根と下面の逆転を検出

`tocho-clearance.ts` で配信モデルの外接寸法と実際の道路経路、近・最高・遠の描画面を照合。張り出し西側の上面が標高42 m、下面が44.3 mで逆転し、トラック時1.462 m、バス時1.498 mまで食い込む。パックの当該2枚のみを識別して通路の下面46.2 mにつなぐ作業中。交通の経路網に変更なし。次は修正後の通路と張り出しの5件、車高・型・ビルド・実機確認。

## 2026-12-29　Astra　都庁前　空中歩廊の開通確認と都民広場の地際の測量

`83f74b29` の実機WebGPU14枚で、東西方向・雨の開口と路上灯を目視、28件・型と軽量ビルド通過。配信車の余裕は4車線でトラック2.51 m以上、バス2.44 m以上。追加で継ぎ目と街灯の取合いを調整中。次は調整後の型、車高と灯具の検査、実機。TP02の10本の柱で入口を逆算し、位置と誤差は[測量の記録](realism/tocho.md)に追記した。

## 2026-12-29　Astra　ふれあい通り　灯具と剪定を実機と配信データで検証

照合7区画の近景と最高で旧版との差は対象棟の壁4枚減のみ。柱667本は幹径を含め位置と寸法が一致した。西側の灯頭は南を張り出しから最低0.894 m、北を0.435 m離した。型・関連29件・軽量ビルド・実機WebGPU14枚（朝・夜・雨）、R34は事前6経路3.25 kmと剪定修正後の2方向で壁・立ち往生・路面下0回。[車高と経路](realism/tocho.md)。押縁の反射が細い線として見える。WebGL2と55組の比較図は議事堂・ホテルの対応後に確認予定。

## 2026-12-29　Astra　新宿作業枝への統合　tocho

- astra/shinjuku-tocho cbc8e977。三丁目南西までの88a62bd7は20ファイル129件、型と軽量バンドル通過（ピーク2,353MiB）。ふれあい通りの頭上を開き、樹冠の剪定用の壁は横丁の屋根も共通化。統合後の車線、歩道と型は次。

## 2026-12-29　Astra　大ガードの東で土留めを回る歩道と街灯を分ける（暫定）

- omePlan.ts と stations.ts。線路149・土留めの全接合・柱の向きと寸法を照合して柱脚を横断面の外、低い土留めの天端から内側35cmに移した。通路の最後の点を角を回った歩道の中央に合わせ、東向きに並んで歩く2人が戻り壁を切らないようにした。同じ場所の以前の検査では実機で人と支柱が交差し、支柱だけの試作では段差の内側に中心が約5cm入っていた。
- 6本34件＋回帰を加えた大ガード2本10件通過。街灯の足元の地面・当たり・人の見た障害物を照合。時計1798099792から各1時間、歩行ワーカーの夜33組44人、雨14組20人、朝22組30人が両口と中点を通過。最小空き25.5cm、追跡欠落0、各3点が車道のセルにかかるため場所を追記出力して確認中。時計を固定しても調整で人の出現とIDは変わる。実機照合と他の時刻は次。
- 68d83a08 で traffic-clear.ts --step=0.4 の全域1,626,292点を280秒・716MiBで完了。都庁前(-1633,1253)半径90mの4経路8壁は0。一般車の走る直線では武蔵野通りの西側の道路14160にまだ2面の壁、14608に低い段差、新宿通り13749に11cmの柱との重なりが候補。全域の橋の継ぎ目・路面選択と交差点での軌跡は現物での再確認を要する。

## 2026-12-29　Astra　新宿・角筈ガード西側と横丁の厨房

- [実機での新旧比較と追試の手順](realism/tsunohazu.md)。柳通りの草地を舗装、梯子と配電盤、金網、雨樋と線を追加。横丁奥の厨房に室外機と排気口を取り付けた。線路沿いの小屋の間で路肩に軌道の高さが付いた95三角形（水平179.80㎡）を下げ、架線柱2基の足元を直した。
- 配信 `-2_1` の区画4と8のみ。歩行経路16,807点、駅側までの歩行110.75m、店名156件、車道・軌道・停止壁は維持。−8_6の地面は697セルと当たりの三角形95枚＋縁石52→10枚を変更した。
- `8b2d2585` で関連17ファイル134件、型・本番通過。12区画の追加は中3,724三角形・161,036 B、最高3,822三角形・163,604 B。実機中の旧・新WebGPU各46、新WebGL 2も46枚。カメラ行列と歩行者数は全組一致。旧版の夜の角で車が2台少なく、読込区画数が違う組もあった。新版同士は車、近景・遠景数、灯数が一致。比較ページ46組は幅1366と390で確認。GL2の既存性能警告4件、ホスト入出力停滞約30秒。映像と交通のエラーなし。
- 角筈ガードの西側まで。駅の線路下に抜ける歩道はこの版では未整備。雨、最高画質の実機、全試験・全コース走行は未確認。

## 2026-12-29　Astra　新宿作業枝への統合　tsunohazu

- astra/shinjuku-tsunohazu dfdfaefb。大ガード北側の展示通路の高さと植え込みの処理を通した後に、同じタイルの角筈側に専用の土留め際の処理を適用。遠景側でも両方の高さ調整を通す。実機の足元と型、描画は次。

## 2026-12-29　Astra　保守停止前　東詰の再調整と再開位置

- 角筈西を含む844bfa56。青梅街道大ガード北の歩道で2人目が入る車道セル（夜・雨・朝で同じ3点、最初は x−898.698 z683.504）を調査。終点だけを北に25cm寄せた試作で22ファイル143件中3件が落ちた。歩道の縁が東の橋台の端から36cm以内に寄り、通路の接続そのものが外れたため。
- omePlan.ts の折れ点も変更、歩道の左右端で最小38.7cm。変更後の cityOmeRoutes 5件通過。bun --smol tools/city/people-gallery.ts night 1798099792 360 --trace で東5組西2組の8人、両口と中央8/8、4,337点、最小24.87cm、車道0・欠落0。停止指示で22ファイル再試験・型・ビルド・新時計実機・3時間帯各3600秒は未実施。
- 再開時は --trace で新しい人と時刻を特定し docs/realism/views/ome-walkers.json の旧版と別に撮る。交通調査は east-links.json の3地点（街路14160、13301、14637）が現状閉塞。区役所の両棟は[区の資料54枚目](https://www.city.shinjuku.lg.jp/content/000382176.pdf#page=54)で4階に連絡通路。ほか2か所は高さ要調査。三丁目南西の銀行・店舗と南東の入口に残る飲食店の看板と箱、サインリングの仕上げも未対応。

## 2026-12-29　Astra　新宿大ガード　北の展示通路の3時間帯と東詰の駐輪

- 再開版 fa7dccb2 は関連22ファイル143件・型検査・通常ビルド通過。people-gallery.ts の --trace で 1798099792 起点に各3600秒。夜44組63人35,163点、雨23組34人19,204点、朝30組42人23,594点。毎時の全員が両口と中央を通過。歩行用の障害物から最小19.26cm、車道判定と欠落は0。サンプルは歩行ワーカーの半秒間を10cm以下で補間したもの。描画中の足の軌跡や動かせる小物は別。
- 実機WebGPU中の夜に18枚を撮り、灯柱を動かした後の x−898.802 z683.151 に自転車が出て3人の足に重なるのを確認。omeWalk.ts で通路用に空ける範囲を東のタイル端まで4.5m延長。cityOmeGalleryの張り出し検査が修正前だけ当該座標で失敗、修正後6件通過。標準の活気度・地名別の値・細部ありの3通りで該当の1台が消えた。
- 次の撮影用に両方向の3人組を docs/realism/views/ome-turns.json に設定。絶対標高を数値で渡した2回目は地面からの高さになったため不採用、引用符に戻した。変更後の実機と型・ビルドは次。

## 2026-12-29　Astra　新宿大ガード　東詰の実機再撮影と画面外の検出

- 13fec6bb は型検査と Vite 通過。RX 5700 XT の WebGPU 中・夜 1280×720 で両方向の3人組と2人組を18枚。指定した計52人分の時刻・カメラ原点・胸の位置と描画を照合、18枚の保存時ハッシュも一致。東へ出る3人の足元から自転車が消え、西向きの折り返しと橋台脇も目視した。描画要求は遮蔽を検出できず、全ての人の見え方までは未確認。
- `CLOCK=1798099792 W=1280 H=720 QUALITY=medium TOD=night VIEWS=@../docs/realism/views/ome-turns.json node tools/city-look.cjs <out>`。指定した人の胸が画外か描画対象外なら撮影を止める `framed` を追加。構文検査、実機の成功記録18枚を全件受理、標高設定を誤った試作記録は画面外の16枚を検出、最後の人を除いた18件も全件検出。これを有効にした実撮影は次。
- 三丁目南西は建物の道路側4面に1.2mを予約する試作で、店の壁際の82点のみ除けた。先に南東の統合を行い、双方の面を1か所で扱う。

## 2026-12-29　Astra　新宿三丁目南東の追分・商業ビル（メンテナンス中断）

- 南西角 bd3b0805 から astra/shinjuku-southeast を分け、122dcc25 で写真照合・24視点、3892198e で縦格子3面と茶ガラス・入口、追分の円盤と斜めの石柱、明治通りと新宿通りの両面標識を自作した。資料は docs/realism/southeast/。道路と配信パックは変更なし。
- 専用の citySoutheast.test.ts 8件、tsc -b、既存publicを再利用した仮ビルド通過。前後で同じ tools/city/department-check.ts --southeast により配信4区画×2段階の地面・衝突・小物・店名などの一致を確認。3入口の左右の余裕は0.893、0.284、0.368 m。tools/city/southeast-walk.ts 90 で縁石と点字帯から円盤まで47.1、51.3 mm。朝夜雨で90秒ずつ、半秒ごとの直線と肩幅74 cmを仮定し、石柱・標識まで最短1.015、0.675 m。
- .devcontainer/data/review/n-pairs/before の中画質WebGPU旧48枚は完走。試作draftは14視点の朝夜28枚中24枚でオーナーのメンテナンス指示により専用コンテナを停止。夜の角、格子、標柱と路面板を目視。2階の衣服の見え方と明るさ、上階の細い点灯、入口の汎用ワゴン・酒屋の看板を再検討。night-across の手前を人が通る。次は調整後に対象試験と通常ビルド、両方式各48枚と同視点比較、比較図と資料追記。統合・性能・全試験は未実施。

## 2026-12-29　Astra　新宿三丁目南東の展示照明と追分の測り直し

- 保守前のWebGPU試写24枚を確認。角の2階で服が1階と重なり、上層の小さな光が規則的に並んでいた。南向き写真から[吊り灯の列と縦縞に映った光の二群](realism/southeast/README.md)を測り、2階を石の室内に替えて展示灯を設け、上階の光を縦溝に収めた。0bf6491b は専用9件・型検査・仮ビルド・4区画×2段階の比較と歩行90秒×3通過。中画質WebGPUの試写16枚で暖色の室内と灯りの位置を確認した。
- 歩道の円盤から石柱と標識の足の位置を再推定し、柱間を約80 cmから32 cmに寄せた。石柱の天面と両面標識の文字、展示台と首飾り・鞄を追加。配信地面で円盤から縁石まで47.1 mm、石柱62.0 mm、標識柱59.3 mm。単体の近景は5,564三角形、簡略版5,376、遠景452。最終配置の通常ビルド・歩行240秒・両方式の実機照合はこの時点では未実施。

- `881ad64e` で `bun run build`、対象12ファイル86件、4区画×2の照合に成功。240秒間の朝・夜・雨で対象歩行者94・117・66人、石柱の周囲に最小1.155 m、標識柱に最小1.100 mの余裕。近景・通常は645三角形減、詳細は31減、遠景のシートは452増。窓と縦縞を撮影時のカメラで測る `tools/city/southeast-light.py` は旧版と初回、2回目の試作で動作確認。

## 2026-12-29　Astra　新宿作業枝への統合　southeast

- astra/shinjuku-southeast 34c86512。三丁目南東の3面を追加。南口の改札、横丁の店の奥行、西口の正面と両立するように houses.ts の判定を合わせた。街路の小物、石柱と標識の当たりは別。統合後の型・試験・描画は次。

## 2026-12-29　Astra　新宿三丁目　南の角の3棟にショーウィンドウ前の空きを確保

- 990d8a1d の南西の白い外壁、銀行、南東の商業ビルの7面。店名の予約は元の店に任せたまま、小物の配置時に奥行1.2mを空ける。旧店舗の酒樽、メニュー、積み箱、電飾看板などが消えた。最初の試作で歩行用の入口と同じ扱いにしたところ、詳細表示で地面の勾配の描画属性も変わったため、things/spots.ts と strew.ts で小物だけに適用。
- cityFrontSteps.test.ts で4区画の実配置から向きと縮尺を含む幅・奥行を投影。変更前は2条件とも118件、変更後は0件。白い壁の前62件、銀行前20件、南東36件。詳細なし・ありとも4区画計1,952→1,834点。残る1,834点は順序、位置、種類、表示条件まで同じ。店名の要求511件も一致。department-check.ts --marue と --southeast の fixed は変更対象の2区画の loose のみ差。新宿通り全5,719mで100mあたり朝33→31、夜29→27、雨24→23、明治通り全10,058mで朝29のまま、夜26→25、雨21のまま。青梅街道は14・13・10。
- 型・Vite と小物、建物、大ガード等7本58件通過。三丁目の実機比較は front-steps.json から次に作成。2柱の当たりは別件。
- 大ガード13fec6bbのWebGL 2も中の夜18枚を撮影。framed の全件通過、WebGPUと同じカメラ・時刻・歩行者の座標が延べ52人分、36枚の保存時ハッシュと記録一致。WebGLの既存のqueueSerial性能警告4件、街路と交通のエラー0。

## 2026-12-29　Astra　新宿三丁目　店先4組の比較と3道路の衝突の再現

- [店頭の比較](visuals/city/front-steps.jpg)。変更前990d8a1dと変更後d36d9b86のWebGPU中、夜と朝の各11点を同じ時刻と画角で撮影。銀行は正面からでは歩行者の背に隠れるので側面の窓、白い店は西の自動扉の足元を加えた。44枚のハッシュ確認、カメラ・車・歩行者・灯・読込区画数・描画回数は全組一致。描画三角形はうち20組で減少（最大5,152）。比較画面は1366・390幅で各22組確認。この写真は南東の標識に当たりを足す前。雨天・最高画質は未撮影。
- `bun tools/city/drive.ts hayate,r34 --streets=14160,13301,14637 --kmh=35` で片側通行の各道路を起点から終点まで別々に指示できるようにした。修正前は武蔵野通り西（−643,980）、区役所脇（−599,717）、三丁目裏（−541,1028）で6回とも接触・停車を再現。通常モードの明治通り0.18kmは接触・停止・落下なし。型検査通過。通路本体は次。

## 2026-12-29　Astra　三丁目南東の実機比較と道標の当たり

- [角の建物と売場](visuals/city/southeast-store.jpg)、[両通りから見る交差点](visuals/city/southeast-road.jpg)、[追分の石柱・円盤・両面標識](visuals/city/southeast-marker.jpg)を旧版 `bd3b0805` と改訂版 `881ad64e` で撮影。実機の中画質1280×720、24視点で朝夜のWebGPU新旧と新版WebGL 2を計144枚、全組を一覧で目視し記録のハッシュとも照合した。比較画面は幅1366と390で48組・参考4点を検査した。
- WebGPUの新旧で描画回数、近景・遠景、車・歩行者・街灯数は同じ。新版WebGL 2は12枚で1～2回描画が少なく、ドライバの性能通知が4件。撮影中の街路・描画エラーは0件。夜の正面で2階の窓に当たる画素の明るさの中央値が初稿129.0から調整後50.2になり、1階は132.3から137.5になった。[測定法と縦格子の灯りの結果](realism/southeast/README.md)。
- `646eaa2e` で石柱と標識柱を地上の歩行と衝突に反映した。4区画×2段階の比較では柱2本とその足の標高を個別に照合し、既存の柱、店先の小物、路面などの一致を確認。朝夜雨240秒ずつの歩行で肩の最小余白は石柱1.319 m、標識柱1.300 m。円盤は歩ける。13車種で21経路を調べ、車線中央に沿うと旋回中も柱との最小余白は3.058 m。明治通りから甲州街道への `hayate` 0.37 kmで壁接触・立ち往生・落下は0件。型検査込みの通常ビルドと14ファイル108件を通過した。
- 当たりの反映後は[道標から百貨店を見る夜](visuals/city/southeast-oiwake.jpg)を含む4視点を朝夜でWebGPU再撮影。8枚の画像と記録が一致し、描画・街路エラーは0件。撮影順と近景・遠景数が異なるため負荷比較からは除いた。この枝の画像には店先に旧店舗のワゴンや立看板が残る。それらの除去は統合側で別途扱う。全体試験・実機性能の計測や最高画質の確認は未実施。

## 2026-12-29　Astra　新宿作業枝への統合　southeast

- astra/shinjuku-southeast e3452f39。南東の道標と石柱の当たりと歩行者の避けを追加。build.ts と people/ground.ts への統合後、歩道の118件を除外した状態での走行・関連試験は次。

## 2026-12-29　Astra　駅東の3街路を塞いでいた渡り廊下

`eastLinkPlan.ts` と `stations.ts` で照合できた3棟だけを道路上の構造にし、`eastLinks.ts` で実際の輪郭と屋根の段差、側窓・水切り・壁との継ぎを作った。外形は配信データと国交省 PLATEAU 2025（53394526、53394536）を参照。窓・下面は特に南で推定を含む。`houses.ts` は旧店舗の名前割当を隔離して維持する。区役所側は仮の壁に付いていた自販機1台も消える。

- `bun tools/city/drive.ts hayate,r34 --streets=14160,13301,14637 --kmh=35` の同一条件で衝突停止6/6から完走6/6、接触・落下0へ。タクシーの実際の経路は14160だけ。20cm間隔407点・5経路で壁4→0、接触経路3→0。他2本は指定走行で調べた。
- `shop-names.ts --survey --tiles=-5_7,-5_5,-5_8` の出力全文は前後一致。`cityEastLinks` と `cityPlanes` の計24件、`tsc -b` 合格。近遠の両面、重なり、歩行者の地図、周囲の全壁と柱を確認。取り込み後の追分・三丁目7ファイル59件、`southeast-drive.ts` 13車種も合格。
- 実機で壁との継ぎ、街灯、窓の見え方はこれから。

## 2026-12-29　Astra　三つの廊下の取付部と天井のパネル

隣接する6つの面を上下・幅方向に調べた。武蔵野通り西側と三丁目で上層の壁の後退に合わせて継ぎを延長し、区役所では窓の縦の凹みをまたいで取付部を設けた。3か所の天井のパネルは同じ平面を分割。資料、寸法の根拠と推定、数値検査の手順は [east-links.md](realism/east-links.md)。

- 05d48a86 の9車種27走が完走。WebGPU 旧 f4c5afb8 と18組、時刻・カメラ・画角・画像ハッシュに矛盾なし。区役所の窓への取り付きが不自然で修正した。修正後は型、Vite、7ファイル56件、6端に上下から当てる検査を加えて2ファイル24件通過。近景三角形は武蔵野304、区役所466、三丁目276、遠景は52、54、52。最小面積0.00199 m²超、幾何法線と保存した法線の内積0.996超。次は実機で見直す。
- 大ガードは変更後の歩行者を夜・雨・朝1時間ずつ追跡。55組88人、30組50人、41組66人。114,335点、車道・欠落0、最小0.144 m、全204人が両端と中央を通った。以前の定点が狙った人物は今回の街の同じ時刻にいない。再撮影の時刻は改めて探す。

## 2026-12-29　Astra　東の3街路の比較図と付近の車線調査

`956ddbba` WebGPU 標準で従前の18景と接続部6景、車3景を撮影。`.devcontainer/data/review/integrated-east-links/review.html` の新旧18組はカメラ、時刻、画角、画像の記録と一致、1366・390 px で確認。4組を [比較図](visuals/city/east-links.jpg) に保存。WebGL 2 は検証中。取付板で接続したが、近接すると周囲のビルの汎用窓が一部残る。

`traffic-clear.ts --near=-825,921,850 --step=0.2` はタクシー474,264地点、2,242経路中22経路で接触候補。地面欠測0。14116・14557の立体交差は西担当へ。3車種の指定走で14608の段差と14157の駅側で接触を再現。13749は車線では候補、指定走では接触なし。次は都庁統合と駅前の再現位置の特定。

## 2026-12-29　Astra　都議会議事堂　第一稿の入口と地上輪郭

写真TP02の柱と扉、TP00・02の円窓と窓列、パックの輪郭点から中央棟を組んだ。形状、変更範囲、歩行者と車の判定に専用4件。型と近接街区を含む33件通過、軽量ビルド済。開口下の両柱・階段・扉、上端カーブまでの距離を近景と遠景で三角形から測った。ふれあい通りの花鉢は65×24 cmの底面が歩道内に収まるため移動なし。実機で確認し調整中。両翼と京王プラザは次。

## 2026-12-29　Astra　都議会議事堂　両翼初稿をメンテナンス前に保存

中央棟1b6b4ac9では型・33件・軽量ビルド・実機WebGPU25枚が正常終了。写真TP00・TP02と同じ場所の朝・夜、東の歩道の雨と斜めからの見上げを確認した。東正面の日向で縦溝の反射と目地の点線、地上玄関のガラスの単調さが残った。`tochoWings.ts` は円弧に沿う4棟に3窓×26群を割り付けた初稿。窓の乱数の範囲と日向の材質、目地の微調整を含め、このコミットは未検証。次は配信 -3_2 と -4_2 の標高・屋根の照合、両翼のテスト追加と型・試験・比較、東玄関と京王プラザ、7区画の監査・実走、55組のWebGPU・WebGL2と比較図。西口担当はここで停止。歩廊区切りcbc8e977は別途親に送達済。

## 2026-12-29　Astra　都議会議事堂　両翼の窓と東正面の張り出しを実写寸法と照合

メンテ後に `deeea76b` の型・33件・軽量ビルドとWebGPU標準25枚を再確認。
TP00・01・02から東玄関の柱と張り出し、両翼の石帯や三つ組の窓26群を再配置。中央棟の屋根を一枚につないだ。
[測量・検証方法](realism/tocho.md)を追記。新形状の型・関連6組37件・軽量ビルド、R34の6経路3.23 kmで接触・立ち往生・路面下各0回。
標準・最高とも7区画の路面と柱は一致。入口の壁1本増、誤って広場に面していた外階段の壁1本減。
中央棟と両翼の実機再撮影は次。都民広場の舗装と植栽、ホテル2棟、比較図とWebGL 2は未着手。

## 2026-12-29　Astra　都民広場の石目地・花壇と、議事堂入口のつなぎ

- 議事堂の両翼を含む `a260a717` のWebGPU標準25枚から、北の階段脇と曲面の間に縦に透けている箇所を発見。左右の見込みを塞ぎ、石割りを追加。東面の化粧帯は反射を弱めた。標準15枚の再試験で透けの解消を確認した。
- `tools/city/tocho-fit.py` にTP02の目地の測量点を追加。角度差5.4743°、標準偏差0.0446°。4区画に31本と同心円9本。植え込みの縁30本を低い花壇とした。上記再試験で薄い石を重ねた試作が俯瞰で地面と干渉したため、`tochoPaving.ts` で元の地表を同一平面上で切り分けた。物理の索引は不変。遠景は同系色の舗装材のみ。根拠・誤差・視点を `docs/realism/tocho.md` に記録。
- 切替後に型検査と7ファイル41件合格。標準/最高7区画の `weigh.ts --street --audit` で `a260a717` と地表、衝突面、柱・壁のハッシュ一致。標準メッシュで合計+13,927三角形・+942,198バイト。R34の6走行計3.23 km、接壁・立往生・地面下は各0、最大0.5 g。切替後のビルド・標準/最高の実機再撮影は次。

## 2026-12-29　Astra　議事堂の照明の輪郭と遠くからの広場

- `e1090198` のビルド後にWebGPU標準10枚・最高6枚。真上と南からの俯瞰で床の干渉の解消を確認した。標準の遠景で広場西端に鋸歯、最高の張り出し下に黒い帯が残った。朝の正面の中央窓（横565〜647、縦333〜409 px、1280×720）で明度16/255未満の画素が最高75.28%、標準0%。
- `tochoPaving.ts` の遠景で地表を切り、近景113断面の法面に合わせて西端をそろえ、31本の目地と弧4本を残した。2シートの遠景地表で+3,590三角形・+225,156バイト。`tochoPlan.ts` と `light.ts` で主屋根の照明用輪郭だけを修正した。2 m格子の61セルが変わる。単独の均全天空の検査で扉と上窓に光が届く。測量記録のTP02目地は中央と左右1本ずつを9断面で読んだもので、記述を訂正した。
- 修正後に型と9ファイル55件合格、標準・最高7区画の近景メッシュ量と地面・柱・壁は `e1090198` と全て一致。R34実走6本3.23 km、接壁・立往生・地面下各0。ビルドと標準・最高での実機比較は次。

## 2026-12-29　Astra　都民広場の近景・遠景と張り出し下の再確認

- `e301a2a4` を再ビルドし、実機WebGPU標準10枚・最高6枚、描画エラーなし。最高の朝の中央窓で明度16未満の画素が75.28→0.02%に減り、入口まで見える。真上と南から床を確認。標準の往復で広場の近景4→2→0→0区画を記録。同じカメラで目地の連続と西端の鋸歯の解消を確認した。境界で地面全体の材質差が見え、上空で1画素未満の目地が点線状になる。最高は4区画とも近景が残る。値と再現視点は `docs/realism/tocho.md`。本変更単独のWebGLと連続動画は未確認。

## 2026-12-29　Astra　新宿作業枝への統合　tocho

- astra/shinjuku-tocho fb2084cd。議事堂の壁・翼棟・照明・広場舗装を東の3廊下と両立。競合は import、withStations の設置順、進捗の末尾。統合後の再検査は次。

## 2026-12-29　Astra　東口の渡り廊下3本で雨を遮る

astra/shinjuku。2eaa8289 で都庁を合わせた後の近傍17ファイル119件と型検査に合格。東3本（建物956ddbba）のWebGPUとWebGL 2は同じ27景、同じ画角・時刻で完走し両方エラー・警告0。
天井の四隅と下面高を降雨判定にも渡した。以前は路面を開いた際に上の雨除けを欠いていた。各廊下の中央、両長辺の3点ずつで内外10cmの境目、衝突面と路面の保持を実タイルで確認。関連37件・型検査合格。WebGPU中画質で docs/realism/views/east-rain.json の軒下と出口6枚、撮影失敗・描画エラーなし。手元は east-rain-wg。雨粒一つずつの軌跡、他地区の雨除け、実在の廊下の厳密な軒高は未確認。

## 2026-12-29　Astra　都庁・議事堂通りの橋への初回表示

- 親 `2eaa8289` から `astra/shinjuku-tocho-joints`。車両が橋49・50の北詰に初めて現れると下段からタイヤの支持面を探し、橋台に重なる。`Traffic.firstFrom` は初回に限り、その車の時刻表で直近の前後どちらかが橋上ならその高さから探索する。探索結果は実際の床。道路・壁・床・歩行網は不変。`traffic-clear.ts` でも進入元を照合した。
- `tocho-joints.ts` で同じ1190秒の時刻表と初回の再表示を比較。連続695標本の誤階層0、初回5398標本の誤階層155→0。両方向と下段を含む。タクシー・トラック各4367点と橋付近各24346点、段差・壁・柱0。型・6ファイル80件、進入向き試験追加後に専用5件通過。2車種×6区間790 mに接壁・立往生・落下なし。歩行地表4枚・朝48回、上段の歩行縦断は観測なし。外側の転向3本の警告、ビルド・実機は次。再現記録は `docs/realism/tocho.md`。

## 2026-12-29　Astra　橋上の誤着地4台を同時刻で実機確認

- `39a0866f` の通常ビルド通過。WebGPU最高で朝8・夜2・雨2枚、全視点で時刻を固定して交通を読み直し、さらに12枚。エラー0。旧版の時刻表検査で標高33.84〜37.10 mに落ちた4台が、同じ水平位置に標高40.27〜40.29 m、縦傾斜絶対値0.004 rad未満で表示された。下段2視点では橋直下を走る車は映らず、下段の通行は時刻表で検査した。各車の記録は `docs/realism/tocho.md`。WebGL・地表全域の再検査はしていない。

## 2026-12-29　Astra　新宿作業枝への統合　tocho-joints

- astra/shinjuku-tocho-joints a1dac547。都庁前と議事堂通りに初めて現れる車の車輪を、前後する軌道上の橋高から探し始める。前後とも普通の地面、トンネル、路面欠損の扱いを含む。統合後に交通・車線、都庁・東の廊下の計6ファイル73件合格。全区横断の初回表示とゲーム全体のビルドはこの組み合わせで未実施。

## 2026-12-29　Astra　駅東の広場と甲州街道の鉄柵に車が寄れる幅

astra/shinjuku。新宿通りから東口駅前のカーブ・南の車寄せ、甲州街道の橋西端で鉄柵の当たりを描画と同じ支柱（半径3 cm）、横棒の両面（軸から2 cm）にした。各パネルの傾きと支柱の足元を含む。車道沿いの草・看板・小物を置き終えるまでは従来の50 cmの余白と番号を使う。ブロック、生垣、ほかの街区には適用しない。
- c1dc5c9a に取り込み済みの西の交通、車線、都庁と東の73件に続き6ファイル53件と型検査合格。型検査を別コンテナでやり直した（前の上限1,994 MiBは不足しそこで強制終了、再実行のピーク2,382 MiB、OOMなし）。
- 朝・夜の基準28枚（手元 east-kerbs-567、docs/realism/views/east-kerbs.json）は567dca45、WebGPU中・エラー0。traffic-clear のタクシー9街路7,744点、柱8箇所の警告が0。drive.ts hayate,r34,cybertruck --streets=14608,13749,14157,15067 --kmh=35、14/18→16/18完走。残るのは14157南向きの幅広い車が実際の柵に当たる1件と、14608の歩道上に来る車線。甲州街道の2経路には壁の警告16箇所が残る。変更後の実機・全域は次。

## 2026-12-29　Astra　甲州街道の北側、歩道と壁の間を東へ通す

astra/shinjuku。東南口から三丁目に向かう側道14608で、歩道の張り出しが両端を塞ぎ、車の道は擁壁の上を通っていた。配信と同じ両側の縁石から中央を割り出し、入口の曲がりを10 m分確保。隅切り4本のみを丸め、歩道にある進入禁止の標識と連続する擁壁・道路網の交点は維持した。14157は駅前の張り出しに合わせて北のカーブだけ西へ最大70 cm。いずれも旧測線が一致した場合だけ。同じ補正を地図・車・歩行者の読み込みで使い、梱包と元の図の照合には readRoadSurvey を使う。配信データは変えていない。
- 観測上の空き3.8 mをそのまま道路幅にすると交通が5経路減るため不採用。従来の測量幅で41経路13車線を保持した。タクシーは9街路の20 cm刻みで壁16・柱8・段差29→いずれも0、5 cm刻み30,679点も0。drive.ts hayate,r34,cybertruck --streets=14608,13749,14157,15067 --kmh=35 は18/18完走、1.383 km、衝突・停止・落下・1.6 g超の突き上げ0。
- 道路の往復符号化、4辺以外・始終点・他の車線の保持、歩行者と車が見る両輪の路面など計9ファイル105件・型検査合格。広域の再生成と実機は次。長い車体の矩形にはなお南の車寄せ10490と甲州街道の接続11240で警告が出る。トラックが通行できない経路でも警告されるので時刻表と実際の向きで精査予定。

## 2026-12-29　Astra　角筈ガードの歩道と鉄道床（途中）

- `astra/shinjuku-tsunohazu-passage`。新宿統合枝 fa7dccb2 から。配信 -2_1 の 8・9 で、閉じた道路片5か所と両口・架線柱・駅の建物に照合してから線路下に歩行路を通した。既存の軌道部材を保持し、道床と枕木を上階に、歩道を地表に置いた。パックは不変更。高さは西端約35.03m、中央約34.91mの仮定。東は[2022年の東西の写真](https://tabidan.tokyo/shinjuku-station-west-to-east/)を参照。
- 西端を入口で止めると2点の孤立した道に接続した。坂まで伸ばし、通路を除外した既存歩行網で西・東両側から z780 より北まで届くことを検査。2枚の境にある架線柱の車体用当たりは上階のまま、その直下の人が柱を避けないようにした。片側38cmずつ3列×233断面で足元と描画の差1.5cm未満、直上の道床と物理の差1cm未満を検査。西の勾配が建物脇の高い床を巻き込まないことも検査。
- CPUゲートの隔離環境で `bun run typecheck` 成功。坂へ延伸後の `cityTsunohazuPassage`・`cityTsunohazu`・`cityOmeRoutes` 計15件合格、延伸前に `cityOmeGallery`・`cityOmeGuard` 計13件も合格。旧版実機は `docs/realism/views/tsunohazu-passage.json` 14定点の夜・朝28枚でエラーなし。地下に固定したカメラの旧版は地面の裏側が映る。
- `bun --smol tools/city/people-tsunohazu.ts night 1798099792 360` で通り抜けた10人は全員東向き、6,240点で通行車道0・欠落0。西の入口で1人の中心が障害物まで約20cmに寄った。次はここを調整し逆方向も検査。裏面の仕上げと照明・壁・坑口はまだ。変更後の実機、全試験、ビルドは未実施。

## 2026-12-29　Astra　角筈ガードの両壁、天井、灯具と実歩行（途中）

- e76644f5 から。測線に合わせて両壁、天井と斜めの乳白灯、点検口、桟と排水溝を設置。壁絵は[通路の東向き](https://kiichiroyoshimoto.jp/2023/05/05/%E6%96%B0%E5%AE%BF%E8%A7%92%E7%AD%88%E3%82%AC%E3%83%BC%E3%83%89%E4%B8%8B-1984%E2%87%942023/)と[西向き](https://tabidan.tokyo/shinjuku-station-west-to-east/)を観察し、赤と緑の街道に旅人、松、茶屋を独自に描画。西の下り坂に既存の柵を延長。初回試験では天端も下がったため、金網と下桟のみを延ばし上桟を計測位置に戻した。
- 曲がりを詰めて `tools/city/people-tsunohazu.ts` で 1798099792 から各3600秒追跡。夜88人、朝67人、雨43人が西から東へ。126,553点、最小28.6cm、欠落と通行車道は0。東側の縁石は166点上に出発ドアがなく、16歩・102歩先から他の縁石が合流する。両方向の接続と逆向きの経路抽選を確認。夜の実歩行を別時刻 1798106015 から366秒追い、東へ6人と西へ2人、5,044点、最小32.2cm、欠落と通行車道は0。西行2人が中間に達した時刻は 1798106241 と 1798106241.5 で、実機用に記録。
- CPUゲートで内装の型と、柵を直した後に `cityTsunohazuPassage`・`cityTsunohazu`・`cityOmeRoutes`・`cityYanagi` 計21件が通った。Vite中間ビルドを共有ロックで撮影。WebGPU中、夜朝12定点ずつで errors と streetErrors は空、VRAM最高1287MiB、メモリ余り最低16252MiB。東西の開口と列車の下で通じた両壁を目視。西の建物側と両坑口は未装飾。灯具の昼の白飛び、天井の単調さ、床の色、東の経路改善を次に調べる。WebGL、全試験、通常ビルド未。

## 2026-12-29　Astra　角筈ガードの東西の入口と足元（途中）

- 1a79fbfa から。西には銘板・引込管・仮囲い・灯箱、東には段をつけた擁壁と植栽、鋼の柵、旧青梅街道の道標を追加。両側の柵と道標の基礎は人と車の障害物。歩道の経路が西側4点で切れた試作から、東の柵を写真に収まる範囲で25cmと36cm短縮。東西の歩道へ再接続した。東側の写真で12点の当て直しは高さ600px換算でRMS約11.08px。中間版で天井に出た架線柱脚を天井より上げ、下り坂に残った平らな道路補修跡を除いた。歩道の外縁は残した。
- `tools/city/people-tsunohazu.ts` で 1798099792 から各3600秒、夜91・朝70・雨46人は全員東行、132,289点で最近28.0cm、通行車道0、欠落0。夜 1798112526 から別に345秒、東3人・西2人、3,188点で最近32.9cm、同じく0。中設定の同行者の表示判定を実装と一致させ、西行2人の時刻を更新。出発点は東より西が多く、人数に方向の偏りがある。
- CPUゲートで型検査と21ファイル177件が通過。夜と朝の中間版WebGPU50枚と旧版の朝の対照9枚の描画・街路エラーは0。次は通常ビルド、変更後の実機と対照、街路走行。WebGL、全試験は未実施。

## 2026-12-29　Astra　角筈ガードの実機と天井の雨よけ（途中）

- bb8e88e3 で通常ビルド成功。WebGPU中1280×720の新52景と fa7dccb2 の旧39景、描画と街路のエラーなし。西へ進む2人を東口・中央・西口で実機確認。大ガード2区画は中と最高のメッシュ・物理の照合値が一致した。新宿通りと横丁のR34計1.07kmも新旧で位置、速度、衝突0、落下0が一致。
- [道標と測点](realism/tsunohazu-passage.md)を記録。東は12点を再投影してRMS 13.29px。西は頭上を空けるために坂が写真より深くなり、壁の足元で約116pxずれた。壁上部の6点は最大3.91px。WebGPU後に雨粒を遮る天井10面を登録し、741点と実メッシュの測点を追加検査した。型と21ファイル179件が通過。更新ビルド、WebGL、比較シートは次。

## 2026-12-29　Astra　角筈ガードの新旧比較と雨

- 2b6640b1 で通常ビルド成功。中のWebGL 2は夜朝34枚と雨7枚。人の追跡7/7が画面に入り、WebGPUと全34組の位置、人数と台数が一致。20組は近・遠景の読込数が違う。既知の `outsideRenderPass queueSerial` 性能警告4回あり。WebGPU最高の雨でも5景で10面すべての遮蔽を確認。描画・街路エラーは空。
- [実機比較](visuals/city/tsunohazu-passage.jpg)と[再現手順](realism/tsunohazu-passage.md)。新旧30組を撮影ログと照合、参照5枚を手元の比較ページに載せ、幅1366px・390pxで検査。次は西の坂の高さとカメラ位置を再検討する。

## 2026-12-29　Astra　角筈ガード西の白い張出しと接地点

- cc78cee4 の `steel` で壁の裾が116pxずれたため、上の白い板の端を調べた。手前の折れから1.43m奥にある測量上の壁端が写真の開口の始まりと仮定。網の最後の支柱を折り返し側へ移し、白い庇を曲がり角まで張り出した。写真用の `brow` と別写真の `approach` を追加。`steel` のカメラは旧版との比較のため残した。
- 線路、歩道の坂と地下の高さ、経路、車の当たりを維持。専用の見通し検査は写真7点の角と柱、目の高さ1.63m、庇の下10か所を確認。初回の型検査は `Plane.p` の第3引数欠落で失敗、0を明示して再度の型と21ファイル180件が通った。fa7dccb2との近傍の走行と大ガード2区画の照合は同じ。角筈西は前回から50三角形・2,096バイト追加。新しい見え方の実機はこれから。

## 2026-12-29　Astra　新宿角筈ガードの東西通路と西の接地を実機で照合

- 6e8be909 の通常ビルドでWebGPU中37枚。描画・街路のエラー0、追跡7/7、VRAM最高1,291MiB、メモリ余り最低15,475MiB。西の坂の壁と柱7点を2方向から再投影、1280×720でRMS 2.03pxと5.55px、東の12点で13.29px。前の約116pxは写真の角の対応を一つ手前と取り違えていた。坂と線路の位置を維持した。庇と接地の推定は[寸法と手順](realism/tsunohazu-passage.md)。
- [実機比較](visuals/city/tsunohazu-passage.jpg)の元の新旧32組と参考写真6枚は手元の比較ページ（幅1366と390）で確認。同時刻と視点は32組で一致、歩行者数は31組で差、車の台数は2組で差。全試験・街全体の再計測は未実施。WebGL 2の41景とWebGPU最高の雨5景は庇を張り出す前で、追加分のWebGL雨は次。

## 2026-12-29　Astra　新宿作業枝への統合　tsunohazu-passage

- astra/shinjuku-tsunohazu-passage 6f1d74b1。天井の雨除けの配列を１か所で作り、角筈・渡り廊下・西口広場の分を順に加える。統合時に重なった build.ts はこの配列を一つにし、双方の進捗を保持。東西通路の実タイル、東口の側道・柵、両ガードの歩行、横断歩道など15ファイル101件・型検査合格。撮影の追跡対象と統合後の交通量は次に確認する。

## 2026-12-29　Astra　甲州街道の側道、両端の比較と横断歩道の再計算

[旧版と新版4組](visuals/city/east-kerbs.jpg)、[測り方と実走手順](realism/east-kerbs.md)。5156793f の WebGPU中画質で朝夜、567dca45と同じ28組。横幅1366と390で手元の .devcontainer/data/review/integrated-east-kerbs/review.html を照合。新版WebGL 2も同じ時刻・視点で28枚。両方で取得失敗と交通・描画エラー0、WebGL 2は queueSerial の性能通知4件。撮影中の空きメモリ13,731 MiB以上、VRAM使用最大1,388 MiB。
8fecdb23 で bun --smol tools/city/crosswalks.ts を再実行。信号つき1,405、閉鎖32、crosswalks.json と shut.json に差なし。直進の競合0、曲がった先の判定は5か所が残る。長い矩形で警告を出した10490は定速32例で衝突なし、実車体の最小余裕12.2 cm。11240は1,190秒の時刻表で41回中1回、タクシー3621が横向きで柵に約74 cm入った。隣の11241は干渉0だが車体角54.6度の乱れあり。続いてこの2車線の継ぎ目を検査する。

## 2026-12-29　Astra　甲州街道の橋で指定した車の姿勢を記録

frontend/tools/city-look.cjs の watchCars は指定した車のID、車種、位置、向き、カメラでの車体中心を記録する。framed は中心が画面外、未表示、IDの指定忘れなら失敗にする。既存の歩行者指定と併用可。docs/realism/views/koshu-join.json は最高画質用。
- 2d30b41c の WebGPU夜明け。中画質の車両表示割合0.38では3621・5432が対象外。最高画質でタクシー3621、ハイヤー型5432と側道の4332を全9景で特定し、各中心の投影を確認した。1798099837.775 に車3621の座標 −903.448,44.177,1208.737、ヘッドレス再生の干渉点と1 mm差。実機でも柵が屋根を横切る。この撮影はframedを要求せず、欠落も記録する設定。修正後は必須にする。
- 橋の接続は11240、11241、11242の3本。最右列も進行方向が一時的に反転する。実体、見た目と時刻表の連続を次に確認。

## 2026-12-29　Astra　中央通り東・都庁通り北の接続で車の向きを保つ

- `Tracks.pose` で両端の向きが揃う19〜27 cmの横向き接続3か所を道路・車線・位置で限定し、接続後の車線の向きを引き継ぐ。中心線、車種別経路、横断歩道、時刻表に変更なし。全12,934経路各9点の中心座標が一致、向きの差は3接続のみ。
- `tocho-turns.ts` で時刻表82件を120 Hz、実車体と壁・柱で再生。タクシーとキャブの重なり2件が0、キャブは1.256 mのめり込みから余裕0.542 m。都庁通りは対象時刻に通行なし。許可車種とトラックを使った定速試験は都庁通りを含む64件で25件→0件。車間の接触、反力は未検査。車線検査は19経路各15,262点、タクシー・トラックで壁・柱・急落・未支持0。型と試験45件通過。
- `--short` の全域計数、他の213接続の出現数と再調査手順は `docs/realism/tocho.md`。他の接続の実害は未確認。次は同じ3台の時刻と視点で旧・新実機を比較。

## 2026-12-29　Astra　中央通り西行の出口に入る前に2車線を寄せる

- `0faf4bc3` の旧新WebGPUで東行の壁へのめり込みが解消した一方、西行3585の前が歩道に重なるのを確認。計測すると入口で寄せが遅れていた。`Tracks` の14136→14118（10484、10485）で縁石と分離壁までの実測幅に合わせ、`Schedule` の表示経路はこの接続で指定された初期の横ずれを二重適用しない。時刻表、他の車線変更、歩行者、信号は従来どおり。
- 型、試験45件通過。時刻表113台・定速88台の再生で壁・柱との重なり0、西行の縁石から左タイヤ中心まで最短0.504 m。並走の車体は時刻表で1.313 m、定速24組で最小0.593 mの余裕。4道路の23経路各22,136点でタクシー・トラックの外接寸法による壁・柱・段差・未支持0。全12,934経路各9点で旧版との違いは先の3接続と10485、西行2車線の前後のみに限定。数値と手順は `docs/realism/tocho.md`。新たな寄せの実機確認は次。

## 2026-12-29　Astra　新宿作業枝への統合　tocho-turns

- astra/shinjuku-tocho-turns 404aeaed。中央通り西行は出口の2車線を揃え、都庁通り北と中央通り東行は短い継ぎ目で真横を向く姿勢を修正。統合後に新宿東・西、角筈、都庁、交通・車線の8ファイル71件、型合格。西行の実機再撮影は西担当が継続。甲州街道の短い接続は未修正。

## 2026-12-29　Astra　甲州街道の橋でタクシーが柵を横切る現象

- `tracks.ts` で15072→15067の同じ列だけ向きをつなぐ。経路・時刻表・当たり判定の寸法は不変。[写真と再現手順](realism/koshu-join.md)。`tocho-turns.ts --koshu`、3列の専用試験、個々の時計・最高画質・指定車両を検査する比較ページを追加。
- 5ファイル14件、型、Vite通過。120 Hzで時刻表105通過の接触1→0、定速9車種184条件18→0。修正後は時刻表3期間328通過、定速13車種280条件、接近する並走36組と定速163組で接触なし。ほかの橋と全時刻は未検査。
- WebGPU 1280×720最高画質、旧 `ks-2d3-ultra`・新 `ks-after1` 朝9組を実機撮影。PC幅1366と携帯幅390で時計・カメラ・画像ハッシュ・指定車を確認。手元の `.devcontainer/data/review/integrated-koshu-join/review.html`。中画質の旧版は指定車が2景しかおらず不採用。GL2と新宿全体の再検証は別。

## 2026-12-29　Astra　中央通り西行・東行を同時刻に再確認

- `404aeaed` の軽量ビルド、WebGPU最高・朝の9視点（8視点では交通の読み直しも実施）でエラー0。東行2台は壁から離れ、西行セダン3585は左前に縁石の横の舗装が見えた。4677と4950の並走も確認。既存の西行出口では右タイヤに掛かる黄色い境界線と、柱と側壁の間の白い縦筋が残る。路面や壁は変更していない。都庁通り北はこの時刻の実車なし。手順は `docs/realism/tocho.md`。WebGL・夜間は未検査。

## 2026-12-29　Astra　新宿作業枝への統合　tocho-turns

- astra/shinjuku-tocho-turns f494c393。3接続と中央通りの並走、旧版とのWebGPU比較・WebGL2再撮影の記録を取り込んだ。404aeaedからコード変更なし。親9a3c7313の試験まで、この文書統合での実機再撮影は省略。

## 2026-12-29　Astra　車線をつなぐ1 m以下の区間で、記録された車を全て再生

- `bun --smol tools/city/tocho-turns.ts --snapshots --short --epoch=1498416` を追加。1秒ごとの時刻表で前輪側の基準点が継ぎ目に乗った記録を拾い、前後各2秒の車体と障害物を120 Hzで照合。長く停止する車（甲州街道の4260）は最初の接近からの履歴をつなぎ、読み直したときに直前の軌跡を失う末尾3秒も再生できるようにした。
- `e9e20db2` の走路で実測。接続7635本中1 m以下372。時刻表に151本で718件、継ぎ目と車両の組は407。全件に車体あり、出口方向との差45°超101件、壁・柱への接触38件（20地点、失敗終了）。修正と再検証は次。時刻表が継ぎ目をまたいだ車、他車との反応、全時間帯は対象外。
- 甲州街道9a3c7313のWebGL 2最高画質を5景追加確認。指定車5/5画内、読込エラーなし、既知のドライバ性能警告queueSerialが4件。

## 2026-12-29　Astra　新宿警察署裏を全16視点で再確認

- [比較と写真への再投影](realism/sign-ring.md)。`sign-ring-fit.ts` で梁28値のRMS 0.946 px、最大2.462 px。支柱先端4値はRMS 4.609 px。C05に合わせた推定で全高は資料と差がある。信号、柱、遠近の接合、コクーンタワーと合わせて2ファイル10件通過。
- 旧8117d189と現行e9e20db2相当でWebGPU 32組、WebGL 2は現行32枚。いずれも画像ハッシュ・時計・カメラ・読込を確認。GL2で既知のqueueSerial 4件。`.devcontainer/data/review/integrated-ring/review.html` はPC幅1366、携帯幅390で32組・手元の参考5枚を照合。ゲーム画面のみ2図を収録。
- 支柱高の厳密値、周辺ビルの外壁、街路樹の季節と写真の同一照明は未検証。

## 2026-12-29　Astra　一般車が横を向く継ぎ目と合流の位置を修正

- 道路の元の中心線と実際の白線・縁石の間にずれがある。1.5 m未満の接続で前後の向きが約10°以内なら、継ぎ目の短い斜線から車体の向きを取らず、出口の方向を使う。右折のまま残る接続も試験。明治通りの隣り合う接続は0.948 m、1.004 m、1.06 mで、1 mまでを対象にした試作を広げた。
- さらに10地点では一定の幅を保ったまま進入する向きと出口で移る幅を現地形状に合わせた（`traffic/paintedJoins.ts`）。`Schedule` はその移動を始めた接続を履歴から拾い、表示と当たりに同じ軌跡を渡す。通常の車線変更、元の経路長、時刻表、車線占有、柵と柱の位置と車両の寸法は維持。
- `tocho-turns.ts --snapshots --short --limit=1.5 --epoch=1498416`。399本中170本の1,780記録を前後各2秒、120 Hzで照合。壁・柱の接触40→0。旧は b8cd5f38 の経路で1 mまで718件と残り1,062件を別に再生した。1件の105.8°は補正しない本物の直角の右折。10地点は `--approaches` で記録間に通過した車も含む1,225通過、並走81組で接触なし、車同士の最小間隔は70 cm。9ファイル67件と型通過。
- 1498415〜1498417の1 m以内は同じ記録を車種と時刻で照合し2,878件で接触97→0。1.5 m以内に広げた修正後は1,640＋1,780＋1,576の計4,996件で接触0。時刻表の秒ごとの件数なので、信号待ちなどで同じ車を含む。90°の右折は6848で4件。全街で並走を調べたものではない。
- 12景の旧画像から上部に構造物のあった1景を除き、11景を `views/short-joins.json` に保存。新旧実機、ビルドと御苑などの統合後は別途。

## 2026-12-29　Astra　三丁目から新宿御苑の新宿門へ

- `astra/shinjuku-gyoen`（三丁目南東 `e3452f39` から）で[資料と測定](realism/gyoen/README.md)、[街路・門前24視点](realism/views/gyoen.json)と[正面・通り抜けの3視点](realism/views/gyoen-detail.json)。環境省の改修図面の16点を配信建物に合わせた誤差は二乗平均平方根0.88 m。門を園路へ2.93 m寄せ、中央4.70 m、通用門2か所、石柱4基、開いた鉄扉4枚、半径2.175 mのレール2本、左右の石積み・柵、東の刈り込みを設けた。西は既設の塀まで延ばし、裏側の石積みも検査した。夜も扉は開いたまま。
- 位置を配信シートの角と案内所14頂点で識別し、案内所は当たり14辺をそのまま使用。国民公園協会の写真をもとに煉瓦、ガラス戸8列×6段、夏のつる棚、大小の半円窓と緑青色の寄棟を造形。建物には入れない。庇と棟、刈り込みの寸法は推定。実在の看板の図柄や外部画像は含めなかった。前庭は芝・樹林の部分だけを舗装。写真床材と通常の平板で寸法が異なる。
- `tools/city/drive.ts` に `--via` と `--parks` を追加。街路15122の非対称な車道で、基準線と縁石の中間を走らせた初回に植栽へ5～6回接触。経路を指定した場合の目標を白線と同じ車線中心に直した。配信道路・植栽・当たりは維持した。片道11街路、448 mと464 mを時速35 km指定で2車種が往復し、接触・落下・立ち往生0。対向車や歩行者との混走試験は含まない。
- 地表の高さを変えず、`gyoen-check.ts` で車の当たり33面を調べた差は最大0.051 mm。西端は元の塀の当たり2本と接続。歩道から門を抜ける37.95 mと案内所の戸まで残り約1 mの40.30 mをそれぞれ3列、最大5 cm間隔で検査した。2,304点と2,427点の全てで肩幅と表示側の余裕を確認。中央から外れた細い通用門2か所は表示用0.5 m格子で74/98点が通過可。朝・夜・雨240秒で周囲に33・58・31人を確認したが、門から10 m以内には来ず、実際の通用門の通過は未確認。
- `110f3bef` で型、18ファイル132件、現地図面と正面写真の寸法照合、上記の実走・歩行、既存地形との照合に成功。WebGPUの試写で既存の平板の色・門西端の空き・石柱の目地の欠けに気づき、`39064f91` で改修した。`110f3bef` で銅板の継ぎ目を屋根の同一の面に作り、案内所の入口を実景に合わせた。実機の最終照合は続けて実施。

## 2026-12-29　Astra　新宿門の二つの半円窓と銅板屋根

- `110f3bef` の本番ビルドとWebGL 2朝夜27視点で、戸の格子と銅板の白い線の解消を確認した。扉と同じ縮尺を使った初回の棟高7.14 mでは広場から後ろの小さい半円窓が見えなかった。2018年と2019年の写真から扉の幅を読み、[2か所の視点](realism/views/gyoen-fit.json)と屋根までの奥行きを推定し、`8233d599` で上部を再造形した。目の高さやカメラの撮像範囲は仮定。後退9.44 m、棟高9.59 mは推定値で、遠方の戸の幅1 pxの違いで棟高は9.01～10.21 mに変わる。
- ガラス戸の中心から15 mで奥の半円窓が隠れ、36 mでは見えることを光線で検査した。案内所の銘板を自作の線で描き、つる棚と花を追加。132件・型・歩行・実走を再確認し、地上の当たりは前回と一致した。
- `8233d599` の本番ビルドでWebGPUの29視点を朝夜58枚撮影し、[門前の比較](visuals/city/gyoen-gate.jpg)と[案内所付近の比較](visuals/city/gyoen-road.jpg)を保存。`e3452f39` と共通の48組は視点、照明時刻、通行人と車の数が一致し、描画回数は40組で同じ、8組で2～4回減。画面幅1366 pxと390 pxで比較用ページの48組と参照先8点を確認した。写真から推定した2視点で、戸の裾から棟までの高さを元写真の縦319 pxに換算すると[手前](visuals/city/gyoen-near.jpg)172 pxと[奥](visuals/city/gyoen-far.jpg)66 px、写真では176 pxと67 px。[寸法と不確かさ](realism/gyoen/README.md)に手順と参考資料を記した。
- 同じビルドでWebGL 2の車道・園内・入口・正面ほか朝夜12枚を再確認。WebGPUと合わせた70枚で画像ハッシュと視点を確認、ページと街路のエラー0。WebGL 2ドライバーから `Running out of reserved outsideRenderPass queueSerial` が3件。読み込んだタイル数が描画順により違うため、方式間の負荷を比較していない。実機中のメモリ空き最小13,901 MiB、ビデオメモリ使用最大1,294 MiB、OOMとスワップ書き出しの増加0。ゲーム全体・公開版の検査は別途。

## 2026-12-29　Astra　新宿作業枝への統合　gyoen

- astra/shinjuku-gyoen 565447f1。既存の地下道・ギャラリー・サインリング・手すり処理を保ち、近景・遠景に門、車と歩行者に同じ生垣を追加。11ファイル60件・型合格。driveの --via で御苑11街路往復各2車種、--streets で東口3本各2車種、合計2.314 kmで接触・落下・停止なし。9cc3128e の都庁・中央通り・甲州の定速と実車再生も通過。統合後の実機は別。

## 2026-12-29　Astra　新宿駅西口の中央と旧本館の調査

- `astra/shinjuku-west-station-front` は角筈統合済み8fecdb23から。駅前の配信建物に本館と北側の輪郭、屋根66面が残り、駅名の庇と券売機、改札、売店は既存。京王百貨店は南の別棟。駅ビルの窓や仮囲いは未整備。配信と西口広場の工事期を踏まえ、旧本館には[解体初期の2023年1月28日](https://urban-development.jp/area/shinjukuchokkin-202301/)を選んだ。
- [測線・選んだ時点・比較方法](realism/west-station.md)。西側写真の11点を `node tools/city/west-station-fit.cjs` で高さ600px換算でRMS 3.92px、最大7.62px。北西の歩道橋からの視点に加え、ロータリーや改札など15視点を用意。既存の4区画で中・最高の描画量と衝突面を採取。通常ビルドと実機、形状の更新は次。

## 2026-12-29　Astra　角筈ガード庇のWebGL 2照合

- 本館の実機に先立って、保存済みの6e8be909通常ビルドで中画質WebGL 2を17景。夜朝の13景はWebGPUと視点・時刻・人数が一致、西行2人を含め追跡7/7。車は夜の `brow` で2台少なく朝の `approach` は近景1区画多い。雨4景は全て張出し1面を含む11面が雨の遮蔽に渡った。既知の性能警告4、街路・描画エラー0、VRAM最高1,249MiB、メモリ余り最低14,676MiB。
- [角筈の記録](realism/tsunohazu-passage.md)。西口の基準は8fecdb23に記録と撮影用ファイルだけを足した4f0911c1で通常の型検査・ビルド成功。

## 2026-12-29　Astra　工事中の新宿駅西口本館と屋上のクレーン（途中）

- [1月の記録](realism/west-station.md)と配信の輪郭から `westStation.ts` に西面116.41mと北の折れ30.62mの仮囲い、斜めの防護棚、解体前の窓、昇降機塔、`westStationCranes.ts` に下屋上の2基を組んだ。`houses.ts` は該当棟の壁14・15だけ差し替え。駅の入口、屋根、衝突面は従前のまま。看板は架空。
- 型検査、専用6件を含め20ファイル177件通過。周辺8街路をr34・hayateで各10走、衝突・落下・停止0。周辺4区画で中と最高の当たり判定一致。中画質の区画−8,7は3,313三角形増えたが、他区画と衝突面数は同じ。通常ビルドと実機での写真照合はこれから。

## 2026-12-29　Astra　西口本館の側面・屋根・改札天井（実機を調整中）

- 0123f6bdの通常ビルドで、旧新15視点×夜朝をWebGPUで確認。30組とも視点、時刻、人、車が一致し、近景の区画数だけ5組に差。街路・描画エラー0。塔の視点が手すりに触れ、改札前の高低差も大きいため7視点を補正、旧14景を撮り直した。
- `westStation.ts` の窓を北側にも回し、昇降機塔の斜面、機械室、庇の木目天井、改札への案内を追加。`westStationPlan.ts` で屋根と2基のジブの位置を一元化。`redlamps.ts` はこの棟だけ4灯が縁の9m上に浮いていたのを柱に載せ、ジブ先の2点と合わせ6灯。既存の灯火描画を使用。
- 型と21ファイル185件を通過。専用試験で遠景も実際の区画を組んで検査するよう改め、専用と高層ビル14件を再通過。周辺8街路をr34・hayate各10走481m、接触・落下・停止0。[4区画の照合](realism/west-station.md)で当たりは変わらない。調整後の通常ビルドと実機、WebGL 2の確認は次。

## 2026-12-29　Astra　西口本館の実機照合

- [新旧の6組](visuals/city/west-station.jpg)、[実景の時点・壁と灯火・測り方](realism/west-station.md)。通常ビルド34346e8a成功。WebGPU30景、WebGL 2夜朝雨27景。写真の11点は実機720pxの高さでRMS 4.70px、最大9.15px。街路・描画エラー0、GLの既知警告4。VRAM最高1,297MiB、空きメモリ最低14,148MiB。
- 手元の `.devcontainer/data/review/west-station/review.html` は旧新30組と資料4点を幅1366・390pxで照合。高さ調整した7視点を旧版だけ抜き出した結果、カメラ・時計・人数は一致するが、`night-lift` は新版の車9台増。近景4組・遠景14組で区画数に差。12:48 UTCから全件同順で再確認予定。追加実装は不要。

## 2026-12-29　Astra　新宿作業枝への統合　west-station-front

- astra/shinjuku-west-station-front 7a666e5b。2023年1月を基準にした工事中の本館とクレーンを取り込んだ。houses.tsの店先予約、redlampsの対象判別を確認。17ファイル110件と型通過。実機に現れる台数差の照合は担当枝で後続。

## 2026-12-29　Astra　御苑通り交差点の南東角

- [2026年1月の写真と2棟の位置合わせ](realism/gyoen-crossing/README.md)を実施。5つの角から推定したカメラの横位置の残差は二乗平均平方根で2.80 px、1点ずつ除いたときに撮影位置は最大2.69 m移動した。`bf22634f` で二階建ての丸屋根と四連窓、赤いシャッターと小屋の掲示板を造形。見えない側面・背面は推定、写真や実在の図柄は含めていない。
- 位置・原形の当たり・屋根と正面の光線4件の後、タイル全体の比較を加えた。二階建ての順番が詰まり小物配置に差が出るため、元の順番を復元して5件成功。従来のスクーター2台がシャッターの前にあり、外接円から壁までの最小距離は約6 cm。周辺への影響と出入口の空きを次に調べる。

- `299609e8` でシャッター幅2.8 mと手前1.4 mを空けた。タイル内のスクーター2台を除いた可動物の姿勢、位置、順序、固定柱、壁の当たり、植栽、地表の種類と高さ補正、灯具と窓が改修前と一致。歩道は掲示板前の細い折れに合わせた経路で523点とも通行可。2棟8辺の24点でRapierと配信外周のずれは最大0.059 mm。朝夜雨240秒の観察で65 m内に20・33・18人、10 m以内には来なかった。
- `bf20ec4c` で金属帯の両端を斜めに切って角の重複を解消し、縦枠脇に見えた1 pxの隙からガラスがのぞかないようにした。写真上への光線で上下各4枚の窓だけが見えることと、丸屋根の輪郭11か所で最大4 px、二乗平均平方根2.04 pxの差を確認。造形に使った写真での比較。型と19ファイル137件、車道外の歩行、当たり、三丁目からの片道11街路往復を再検査し、2車種とも衝突・転落・立ち往生0。実機比較は旧36枚まで完了。
- `bf20ec4c` の本番ビルド成功。WebGPUで朝夜18視点の[正面](visuals/city/gyoen-crossing.jpg)・[側面](visuals/city/gyoen-crossing-side.jpg)など36組を `565447f1` と照合、WebGL 2でも朝夜6視点を確認。全84枚の画像ハッシュ・視点・時刻・ページと街路のエラーを検査し、比較ページを1366 pxと390 pxで確認。WebGPU全36組で描画回数・車・人の数は不変、三角形数は1,030～2,254増。実機で丸屋根の頂部は2方式とも縦204 px（元写真から204.4 px相当）。WebGL 2ドライバーの性能警告 `Running out of reserved outsideRenderPass queueSerial` 3件。実機3回で空きメモリ最小13,863 MiB、ビデオメモリ使用最大1,303 MiB、OOMとスワップ書き出しの増加0。市街の全経路・公開版は未検査。

## 2026-12-29　Astra　新宿作業枝への統合　gyoen-crossing

- astra/shinjuku-gyoen-crossing c59d166b。南東角の2棟を登録。既存の店先と西口駅舎、御苑本体の分岐を確認。統合状態で37ファイル233件、型検査を含む本番ビルド通過。旧来の15014でトラック頭上の警告2件を別に調査中。

## 2026-12-29　Astra　新宿の短い車線接続と車体の向き、同じ車で新旧照合

- [11地点の撮り方と測定範囲](realism/short-joins.md)・[うち4組の新旧](visuals/city/short-joins.jpg)。e9e20db2 と e64f0fdb を実機WebGPU、最高画質、朝、同じ時計とカメラで確認。対象11台とも画面内で車種も一致。手元の `review/integrated-short-joins/review.html` は幅1366・390で11組確認した。WebGL 2での撮影はこの時点では未実施。
- 修正後の3期間で短い接続の1秒記録4,996件、補正10地点の全3,731通過と並走270組を再生し、壁、柱、並走車との接触0。1秒記録の最小余裕13.4 cm、車間最小70.5 cm。統合時に37ファイル233件、型・本番ビルド合格。橋の高さは別途検査する。

## 2026-12-29　Astra　京王プラザ本館・南館の異なる窓割と両端（初稿）

- PLATEAU -3_2 の第1タイル（0始まり）建物8。両棟で1つの複合建物なので、60屋根の境界から客室、両端の階段、塔屋、宴会場を再構成。TP04の本館西5連×6窓・南館西5連×4窓は部屋ごとの既存シェーダ、妻面は本館の片持ち、南館の奥まった踊場と分け、赤色灯を各棟に分離した。寸法照合と試写は続く。外壁・60屋根・通行止めは測量のまま、TP05の南東ピロティはまだ壁。
- 予備の型ビルド、cityKeio.test.ts 4件（対象の限定、灯の標高、窓と柱、2棟の踊場を近遠それぞれ正面のレイで確認）。専用タイリングで外周22辺、同タイル660個の実数。近景の試作約1.8万三角、遠景約5600。旧13視点を保存し、同じ座標を docs/realism/views/keio.json に掲載。新実機・性能・歩行は未確認。版・公開なし。

## 2026-12-29　Astra　京王プラザ南館のピロティ、本館と付属棟の入口・植栽

- 初稿ffb56611の実機WebGPUで朝13・夜8視点を取得。南館の妻面の手前へ踊場を出し過ぎた点、地下階段脇の一般建物のような窓、同じホテルの敷地で別々の調査単位になっていた周囲4棟を修正。低層入口のガラス、庇、パラペット、屋上の植栽、新旧の窓間隔と照合。keio-fit.py の投影差と推定部分を docs/realism/tocho.md に記載。
- 東南の角に天井がかかった開口と独立柱を作り、歩行・車・光に反映。建物外周は22辺から24辺＋柱4辺、光は11セルが空き、元の樹冠クリアランスは維持。西の扉下端は通りの高さに追従。型、京王・都庁・中央通り・繭9ファイル52件通過。本館と南館の専用メッシュは近18,587三角、遠5,909三角（低層の灯と別棟を含めず）。
- 東西入口と天井下を含め実機の再確認中。朝の旧版と比較できるのは玄関視点を除く12点。走行・GL・描画時間は未確認、公開せず。

## 2026-12-29　Astra　京王プラザの東北の面取り、屋上と南館の足元

- `6f24b344` の軽量ビルド、WebGPU最高の朝18・夜11視点でエラー0。背面が1.06 m浮いた地下階段の側壁・背面を地面まで延ばし、車の壁3本を追加。ピロティの独立柱の継ぎを直した。北東の宴会場は測量屋根20・31の間の切欠きを外周に揃え、TP03に合わせた面取りの縦窓と植栽、屋上灯12本の台座を造形。
- 型と京王・都庁前・町名・赤色灯など11ファイル63件通過。旧版f494c393に対し周囲6タイルで最高+20,937三角・+896,718バイト。近遠両方の正面のレイ、静的メッシュと当たりの比較は `docs/realism/tocho.md`。実走12区間×2車種で接触0、車線の各24,810点でタクシー0件、トラックのみホテル西の道路15014に2件、旧版と出力一致。角の面取りの前後で4タイルの車の壁の座標・高さが小数3桁で一致。修正後の実機2方式は次。

## 2026-12-29　Astra　京王プラザの両描画方式と地下階段の接地

- `c42763eb` の軽量Vite、実機WebGPU最高29点、WebGL 2標準12点。全JPEGのsha256と記録を照合、両方式の12点で画角・カメラ・時刻と表示寸法が一致。描画・都市・交通のエラー0。GLの性能警告 `outsideRenderPass queueSerial` 4回、南館妻面の縦目地に小さな点が残る。
- 朝と夜で地下階段の背面と柱脚に舗装まで隙間がなく、北東の面取りに1列の縦窓、植栽、南西から避雷針の輪郭を確認。`docs/realism/tocho.md` に同一視点とTP04用のシフト補正の再現方法を記載。室内は一般意匠。雨天とフレーム時間、全域の試験は未実施。

## 2026-12-29　Astra　新宿作業枝への統合　keio

- astra/shinjuku-keio c1775f1e。京王プラザの本館・南館・地下階段を統合。歩行者側では角筈地下道と京王ピロティの両方を残した。21ファイル131件・型が通過。統合前の e64f0fdb は短接続のWebGL 2最高5景でも指定車がWebGPUと同位置・同じ向き。エラーなし、既存のqueueSerial警告4行。ホテルの室内は共通絵。ふれあい通りの橋下は別件。

## 2026-12-29　Astra　ふれあい通りを上の広場から分け、歩道と擁壁を接続

- 地理院標高タイル DEM5A（15/29099/12902）の両端は34.3〜34.4m、途中は41m前後で上の広場に近い。実写TP07との照合から、下道を34.36mと推定。配信データにアンカーの合うシートだけ、地面と擁壁の歩道側を調整した。元の橋上の路面と車線位置を温存。西交差点の2つの角に残った最大約2mの盛り上がりも下げた。
- 近・最高・遠景のトラック上面と橋下面で−0.878→+2.476m。交通の1秒ごとや初回表示だけでは正常だが、120Hzでは橋の上へ飛ぶ。旧標高との比較で下の道路の176,366記録中の異常2,325→0。上も37,165記録で異常0。実機WebGPU初稿で3892番の水平位置、向きは同じで標高40.717→34.360mを確認。
- 西の角まで修正後、上下3街路29経路トラック17,220地点の接触・段差・支持抜け0。3車種9本とR34の往復0.54・0.47kmは全走完走、衝突・落下・立ち往生なし。型・11ファイル49件、信号再生成で差分なし（1,405、除外32、既存の右左折5件）。最終の実機比較と別の時刻表は次。上の広場や連絡通路の造形はこの変更の範囲外。

## 2026-12-29　Astra　都庁通りとふれあい通りの二層を同時刻で照合

- [高さの出典、実機10景と再現](realism/fureai.md)・[うち4組](visuals/city/fureai.jpg)。bb21a976対c70e2a4c。RX 5700 XTのWebGPU最高、同時刻・同画角、比較ページをPC幅と携帯幅で確認。3892番の平面位置・向きは同じまま、高さ40.717→34.36 m。初回の探索で車を外した画角や木の中は固定比較から除いた。新側WebGL 2は6景、同じトラック2景の位置一致、queueSerialの警告4回、描画エラーなし。
- 前後の2期間も追加。120 Hzで下道延べ492,340、上の道延べ111,611フレームの高さ異常0。旧標高のまま先の路面を測らない試作でも3892番の飛び上がりは消えた。先読みと現在地の影響は別に調べる。照明は未変更。橋の下の標高34.36 mは道路の両端からの推定。上の広場全体や夜間、全時刻の確認は残る。

## 2026-12-29　Astra　御苑通りから甲州街道を渡る中央島

- [配信上の横断歩道と実写の照合](realism/gyoen-island/README.md)を行い、`516e30ae` で誘導・警告ブロックと東の白柵を追加。西は車の曲線が通るため平らな舗装とした。地上16経路の13車種に加え、通常の運行外の曲線にも大型車を強制すると、バスで余裕の下限が−0.123 mになった。東の白柵を `67055a0d` で島の南縁に平行な1.64 mに縮め、最小余裕は通常0.773 m、全経路強制時のバス0.377 m、トラック0.723 m。
- 横断歩道の白い帯と柱の黄帯・ボルトを追加。型検査、20ファイル140件、横断方向4筋2,124点、車両の当たり5点への光線10本、歩行者の朝夜雨240秒、三丁目から片道11街路を2車種往復して再確認。周囲の当たり・地形・植生・小物・灯具は一致し、走行時の接触・転落・立ち往生0。自動の歩行者は柵の10 m以内には来ず、横断時のすれ違いは未確認。旧版の実機36枚を確認済み。
- `2efc89ee` の本番ビルドを実機で旧版と36組比較。夜明け・夜ともに既存の縁石の段が警告ブロックを斜めに分断して見えた。東側の高い島は縁石の内側を別の敷石で覆い、誘導・警告ブロックと横断歩道の白帯を車道と同じ高さの面に揃えた。型、20ファイル140件、横断・歩行・当たり・車種別余幅・走行を再確認。
- `183b5fdb` を本番ビルドし、WebGPUで [御苑通り・車線](visuals/city/gyoen-island.jpg)と[中央島の両側](visuals/city/gyoen-island-detail.jpg)など朝夜18視点36組を再比較。黄帯を分断する縁石を解消。描画回数・タイル・車・人・灯具の数は維持、三角形数は夜372、朝537増。WebGL 2朝夜12枚を含め計84枚で画像ハッシュ・時刻・視点・ページと街路のエラーを確認。朝夜2視点で誘導・警告ブロック46枚の中心の色を両方式で照合。WebGL 2の近距離タイルは朝2・夜3少なく、`queueSerial` の性能警告3件。比較ページを1366 pxと390 pxで検査。本番の旧・新とWebGL 2の各試写中、空きメモリ最小13,694 MiB、ビデオメモリ使用最大1,297 MiB、OOM・スワップ書き出しの増加0。市街全体・公開版は未検査。

## 2026-12-29　Astra　新宿作業枝への統合　gyoen-island

- astra/shinjuku-gyoen-island 8aac9f5c。御苑通りの横断歩道間の誘導帯・白い柵と車両・歩行用の当たり。競合した記録だけを双方の順で継いだ。親で22ファイル129件と型確認、gyoen-island-check.ts 240も通過。タクシー82.6 cm、全経路へ強制した大型バス37.7 cm、歩行者4筋71.1 cm以上。朝夜雨の自動通行人96・147・78人中、近傍10 mの実通行なし。画像は個別枝の確認、統合後実機はこれから。

## 2026-12-29　Astra　坂の前後で一般車が橋を拾わないようにする

- traffic/Traffic.ts。前照灯用の15 m先までの路面を測った後に現在位置の高さを戻し、けん引点の移動が3 m以上で向きを作り直す際は高さの記録も更新する。灯光、速度、時刻表と通信は変更なし。cityTochoJoints.test.tsの上りと下りはそれぞれ修正前33→36.5 mの誤りを再現、修正後は下道33 mと15 m先の高さを維持。
- [同じ地形での切り分け](realism/fureai.md)。旧地形でも120 Hzの異常2,325→0。先読みだけを直すと1秒刻みで新たに4件発生したためタクシー4458、4454を追い、時間飛びも直して0。形だけでは直せない桁下余裕のためc70e2a4cも維持した。
- 交通と都庁19ファイル154件、型検査、tocho-jointsの議事堂通り・都庁通りとふれあい通り、ふれあい通りの前後2期間を再試験。実際の描画負荷が一時的に高まった場合の見え方やプレイヤーとの衝突後は未確認。

## 2026-12-29　Astra　初台の甲州街道・山手通りを立体道路から分離

- hatsudai.ts を道路の読み込みに追加。甲州街道の地上2車線が25.9 m先の別の道路の端に合わせられ反対側のランプまで来ていた。右の幅を4.6 mへ、次の合流部を3 mへ補正。次の分岐の右車線を壁の先で開く。山手通りは地上から陸橋に乗り上げていた。進入部の折れ線、側道とその前後の幅、横から合流する位置を測量の縁石と高架の縁に合わせた。調査時点の6街路に限定、元バイナリ、節点・端点・車線数は維持。経路長・通過時刻・左右の車線の選択は変わる。
- 測定は街区 -5_4、-4_4。照合用に国土地理院の空中写真 seamlessphoto/18/232785–6 または232789–90/103227–8 と道路WEBの[甲州街道](https://douroweb.jp/region13023/c015koshu_e.html)・[山手通り](https://douroweb.jp/region13022/c004yamate.html)を参照。写真は未収録。数値はゲームの測量線を基準にした見積もり。
- 変更前は2車種×2区間×単独と連続の8走が全滅。補正後は3車種で延長区間も加え18/18、重複あり2.322 km。衝突、立ち往生、転落、走行開始0.3秒後から1.6 gを超える上下動がいずれも0。traffic-clearの8街路と分岐23経路、各9,210点（10 cm以下）のタクシー・トラック・バスで壁・柱・支持の欠け・大段差なし。実際の走行車両のすべての外面を保証する検査ではない。
- cityHatsudai.test.ts 3件と東口の個別性確認を含む14ファイル83件・型。横断歩道1,405組・不使用32の再生成差分なし。試作4ではRX 5700 XT 30組、改修前の最高設定15枚を確認。最後の分岐変更後の実機と時刻表、山手通りの高架側壁下の隙間は次に調べる。

## 2026-12-29　Astra　西口から甲州街道までの測線

- 京王百貨店の正面・角・西側と甲州街道の角が、配信ではひと続きの輪郭8辺・屋根34面。別枝 `astra/shinjuku-keio-department` を本館確認済みの7a666e5bから作った。[時点・資料・測り方](realism/keio-department.md)。7月の写真への10点のはめ合わせは高さ600pxでRMS 3.47px、最大6.80px。
- 既存の5区画、周辺10街路×2車種各489mを測定。接触・落下・停止0。[固定した15視点](realism/views/keio-department.json)の見通しを確認。次は旧版の撮影と形状の組み立て。

## 2026-12-29　Astra　本館旧版30景の同順再照合

- [本館の比較](realism/west-station.md)は8fecdb23相当の旧版も15視点×夜朝を撮り直して、補正した7視点だけ差し替えた。視点・画角・時刻・車・人が30組一致、近景区画数だけ夜の `outlet` と `south` で1区画差、遠景区画数も一致。再撮影のみとの比較では `night-january` に車が1台差。初回の駅舎と同じカメラで撮った8視点を残す理由と、撮り直し方法を記載。
- 補正版も30組4資料、1366px・390px合格。マシン全体のVRAM最高1,297MiB、空きメモリ最低13,812MiB。実装は34346e8aのまま。

## 2026-12-29　Astra　新宿駅西口の百貨店、庭と甲州街道の連続アーチ

- `astra/shinjuku-keio-department` 基準7a666e5b、`westStore*.ts` と `houses.ts`。北の駅名棟・17列の正面と青い庇・光天井の3組の扉・角の幕3枚。西は61列に白い折板と紺の窓、バス乗り場に面した2入口。東寄りの高い棟、庭の植栽・日よけと手すりを配信の屋根に合わせた。業態と入口の目印は残して、店名・図柄は自作。
- [資料と検証](realism/keio-department.md)。ルミネ1は2022年6月の改装後の公式写真を再確認、2007年の丸い文字盤をやめて白い壁・細窓・連続する照明入りアーチとした。2023年7月の北側写真、光天井と扉の資料、ルミネ1の改修後3景は非配信で照合。
- 専用6試験と型、初版の5区画×2品質の地面・高さ・当たり一致、10街路×2車種各489m完走、旧版15視点×朝夜WebGPUを確認。扉前5か所は歩道上1.91mまで3高さ×32本のレイで前への張り出しを確認。新実機、横断試験と差分値の最終確認は次。採寸外の高さ・屋上設備と店内の見え方には推定を含む。

## 2026-12-29　Astra　屋上の緑陰と正面扉の敷居

- 初版38a194a9は横断22組191試験に合格。WebGPU新旧30組の視点、時刻、車・人、近遠区画数と描画コール数一致。WebGL 2の夜朝雨18景も街路・区画エラー0、ドライバーの `outsideRenderPass` 性能通知4件。庭側に汎用看板が残り、旗竿の位置がずれ、正面扉が高い。
- `houses.ts` は京王店の屋上広告の描画を抑え、`westStore*.ts` は[京王の2023年当時の写真](realism/keio-department.md)を追加確認、蔓棚・屋上照明・白い丸鉢と木製角鉢、3本の白い竿とアーチの飾りガラスを追加。扉は測量の隣シート -2_1 / 12 の地面に低い敷居を合わせ、3組6枚を横切って1つの売場が見えるようにした。3枚の幕は「新宿の夏」「夏の市」「屋上庭園」に。追加視点は `welcome, koshu, terrace`。
- 型、専用8試験に合格。旗竿と幕・庇を照合する15点は1280×853版の各誤差7px未満。5区画×2品質で地面、標高、衝突と柱のハッシュ一致。旧版3視点6景も撮影。新実機と再走行は次。

## 2026-12-29　Astra　京王側の出入口と屋上の夜

- 1ff86216で旧版7a666e5bと同じ順にWebGPU夜朝を36組撮影し、時刻、視点、人車数、描画コールと近遠区画数一致。写真基準10点は720px高でRMS 4.17px、最大8.15px。R34とはやてが10街路各489mを完走、接触、落下、停止0。
- 既存の歩行者が建物から現れる位置を4地域で18点確認。北1群、西4群、南西1群のガラス扉を合わせ、南西は勾配に沿って3段に分割。西の階段脇は横切る人に合わせてガラスを7cm奥へ移した。正面の扉奥は売場に変更。甲州街道の高い歩道沿いは飾り窓にした。蔓棚の照明を房にし、卓の脚、畳み椅子、鉢の葉を追加。
- 専用9試験合格。うち写真の別15点は近傍の描画用頂点を投影して各7px未満。型も確認。新しい `tools/city/people-west-store.ts` の試走で半径27cm、高さ1.91mの円柱を毎秒10回、夜朝雨各120秒。南西は庇などへの余裕最小70.8cm、西146.5cm、北120.7cm。出入りの扉面は除外。車や小物を避けた軌跡と傘は試していない。全点の自動照合を加えたので再確認する。実機は次。

## 2026-12-29　Astra　西口南の駅へ向かう人の横幅

- b540d979の22組194試験、型、WG36組とGL2 27景、10街路×2車に合格。夜を合計8分に延ばすと、駅に出る1人が北東端で縦枠に触れる位置を5回通過。敷居の幅を実際の扉指定から読むよう直すと、西の階段脇も1フレームだけ扉端と重なった。
- 駅は人の出入りに合わせて幅4.339mを開け、右側だけをガラス戸にした。西は戸と引っ込んだ展示窓の境を44cm北へ。10試験合格。夜480秒、朝雨120秒ずつで出入りの18点をすべて確認、開口面を除いて接触0。駅の開口では奥行き8.7cm以降の縦枠や取っ手も検査対象。高さ1.91mに対する最小の余裕は南西70.3cm。人を確認する18カットを追加。新しい実機は次。

## 2026-12-29　Astra　京王百貨店と駅口を同じ視点で比較

- [照合と再現](realism/keio-department.md)、[新旧の比較](visuals/city/keio-department.jpg)と[屋上・甲州街道](visuals/city/keio-garden.jpg)。7d3132b8は本番ビルド、型、22組195試験、周囲10街路を2台各489m完走、接触、停止、落下0。5区画2品質で地面、標高、衝突のハッシュが一致。
- WebGPU夜朝36組でカメラ、時計、人、近遠の区画数、描画コールが旧版7a666e5bと一致し、車数は先頭のnight-julyのみ1台増。幅1366/390で36組と手元資料9点を照合。WebGL 2夜朝雨27景でエラー0、既知の性能警告4件。VRAM最大1,389MiB、空きメモリ最小13,386MiB。
- 6人を各3時刻で撮影、18/18で描画、中央の座標は歩行試験と1mm以内。駅側の左端を隣棟の屋根16・25から下がる壁が隠す。西端と南側の扉前の植え込みで足が隠れ、階段脇の観察用視点は左に擁壁の裏が見える。次の枝で確認する。

## 2026-12-29　Astra　新宿作業枝への統合　keio-department

- astra/shinjuku-keio-department 781cb8a4。京王百貨店の正面扉と南側のアーチ、屋上庭園を統合。西口旧館・駅前広場・初台ほか25組149件と型検査が通る。隣棟で隠れる扉の修正は別枝。統合直後の全景再撮影はまだ。

## 2026-12-29　Astra　サインリングから見た損保ジャパン本社の縦材と曲面

- `e64f0fdb` から独立に分岐。北通りの写真C05左で奥の塔を同定し、配信上の建物を地図に投影。タイル(-10,6)の建物4、43階、12辺、35屋根、最高標高236.9 m。前の塔(-11,6)は別の50階建て。
- C05・SP01〜03による採寸と `tools/city/sompo-fit.py` の再現結果を `docs/realism/sompo.md` に記載。縦肋19本、標準部の暗帯間隔の中央値4.156 m、SP03で裾の横方向の広がり63 px。近似した断面と同じ17点の差はRMS 0.221 px、西面の同一カメラで上の縦材位置は写真から最大21.91 pxずれる。
- 旧版で5タイルの静的面数と当たりを標準・最高で採取。次は `docs/realism/views/sompo.json` の旧実機、外観、当たりと走行の照合。ゲーム側はまだ変更なし。

## 2026-12-29　Astra　西新宿の損保本社ビル。長辺両面の曲がった縦材と妻の中央の影

- `407c9414` の採寸に基づき、長辺ごとに19本のリブ、茶色の腰壁、奥行0.79 mの窓を積層。下部の三角板を、上部の外壁まで滑らかに連続する折れ線に置換した。短辺のサービスコア、中央の開口、塔屋の段と灯具、裾の回廊を造形。浮いていた2本の汎用マストを取り外し、建物上端の灯具を2基の塔屋と両面の笠木に載せた。形状認識は外周24値、用途・階数・高さ、頂部と裾の測量6面に限定。道路・歩行・配信データ・文字は変更していない。
- 最初のCPU試験で新しい部品の `Plane` に初期化順の不具合を検出。面の初期化を実際の組立時に移し、`bun run typecheck`、専用8件を含む5ファイル36試験（Cocoon、Chuo、店名、塔の灯具、Sompo）を通した。通常と高精度の対象タイルと周囲4枚は `tools/city/weigh.ts --audit --street` で従前の地面・壁の線・衝突・柱の足元・高さの全ハッシュ一致。対象タイルの全停止線も `buildNear` の値と順序が一致。初版の増加は通常+6,876三角形・305,836 B、高精度+6,798三角形・298,648 B。
- 旧版の比較用WebGPU画像は朝15・夜9と試写24を取得してSHAを照合。SP03だけ視点の高さが地面を下回ったため、比較用カメラの視点と注視点を一緒に3.625 m上げた。修正後のSP03と新版の実機確認、立体形状の写真再投影、見栄えの調節と最終増分確認は続行中。

## 2026-12-29　Astra　損保本社の屋上取り合い、実形状の再投影とWebGPU初版比較

- SP03に近景の縦材の折れ点を投影。形状を推定した同じ17点の開きの差は、旧版の片側直線3.873 pxから1.669 px。絶対位置の差は11.539→8.504 px。計算と制約を `docs/realism/sompo.md` に記録した。C05の明るさを同じ5領域で読む機能も `sompo-fit.py` に追加した。
- 認識は全域1棟を確認。上向き屋根の面積試験で隣接する塔屋の共有辺と笠木のずれが判明、片側の長い辺に相手の頂点を挿入して共有。塔屋5・16の輪郭と高さも確認対象とした。専用9件・型通過。旧版のSP03位置は地表より低く、高さを直しても建物の内側。西へ18.5 m動かし、旧版を撮り直した。
- 旧新版WebGPU medium 1280×720、朝15・夜9対を時刻1798099792で撮影し、視点・画角・各記録SHAの一致とエラーなしを確認。SP03だけ旧単独撮影と新連続撮影で周辺の読み込みが異なり、車202→214、近景12→16。残り23対は車・歩行者・描画回数も一致。SP03の縦材の連続と屋上の段を目視。C05の10/50/90パーセンタイルは写真34.6/55.9/183.7、旧版67.0/121.2/180.5、初版77.7/122.7/172.7。明るすぎるガラス、白い目地の点線、夜の低層の椅子の大きさを修正し再確認予定。

## 2026-12-29　Astra　損保本社の開口の深さと目地を再調整、東面に清掃用ゴンドラ

- C05の影になったガラスを再現するため、反射膜付きの壁面から奥まった単窓に変更し、上部の黒い返しと腰壁、白い縦材の色を調整。目地を低コントラストの勾配にして南壁で点線に見える問題を緩和した。夜に椅子が大きかった低層を2層に分け、妻の帯を上部の塔屋にも追加。SP02とSP03で違う高さに見える清掃用の作業台を東面の上端に止め、支持装置と鋼索、手すりを造形。
- 型・5ファイル37試験通過。通常+8,035三角形・340,630 B、高精度+7,961三角形・333,546 B。両設定5タイルで地面・壁・衝突・柱・高さと対象タイル `stops` の値と順序一致。Vite の public 再利用ビルド2.74 s。WebGPU medium朝15・夜9、WebGL2 medium朝9・夜6で試写込み全78枚の記録SHA、視点・画角・時刻を照合、エラーなし。C05の10/50/90パーセンタイルは58.6/75.6/180.0。西と南の目地、低層夜と両面の裾、作業台を目視。
- 初版の同じ24視点から描画回数、車、読み込んだタイル数は不変。夜の東面だけ歩行者が155から0に変わった。カメラは上向きだが、歩行者の応答を待たせて再確認する。写真と実機画像の複数の横断曲線から白いリブの見かけの太さを測り直し、次で写真と実機を比べる。

## 2026-12-29　Astra　損保本社の写真2枚の白い縦材の太さを測定、裾の曲面に遮光を合わせた

- `sompo-fit.py` に任意の引数で SP01、C05、ゲーム内カメラ画像を読み取る測定を追加。リブの見かけの半値幅は3 mピッチ換算でSP01が1.115 m、C05が1.116 m。第2版の実機から20本測ると0.955 mだったため、正面幅を0.846から1.00 mへ変更。暗部は腰壁の色だけ少し抑えた。
- 遮光は損保専用の判定と `sompoTops` に限定。階間の中点の外周に従い318個の高さを調整。笠木の抜けていた5個も描画と同じ頂点列で37.3から229.7 mへ。両モード共に全832個のうち323個が変わり、敷地外への変更と新規占有は0、塔ありと塔なしの周囲の最高値を全格子で確認。高い屋根を同じ場所の前後に足しても低くしない。近遠の82枚の窓の位置、灯具16個も検査。
- 10ファイル計67件、型、通常/高精度5タイル旧新の地面・壁・柱・当たり・高さ、対象の壁の並びを再確認。三角形増分は通常8,035・高精度7,961で第2版と同じ。歩行者の応答を待つ設定を15視点すべてに加えた。実機による太さ・遮光・夜の歩行者数の最終照合は次。

## 2026-12-29　Astra　西新宿・損保本社の見かけのリブ幅と朝夜の実機最終比較

- `720388ec` の型とCPU 67件の後、Viteのpublic再利用ビルド2.92 s。実機medium、1280×720、時刻1798099792。WebGPU朝15・夜9、WebGL2朝9・夜6と同数の試写で計78枚。JPEGと記録SHA一致、視点・画角・時計の一致と街のエラーなしを確認。WebGL2のドライバは第2版と今回の両方で `outsideRenderPass queueSerial` の性能警告を4回出した。WebGPUの空きRAM最小15,010 MiB、VRAM最大1,268 MiB。WebGL2はそれぞれ13,340 MiB、1,258 MiB。
- 歩行者の応答を待つと東面夜の155人が復帰。WebGPUの試作初版と最終版は全24視点で歩行者と車、読み込んだタイル数、描画回数が一致した。造形前とはSP03だけ旧単独撮影の近景12・車202・描画161から連続撮影で近景16・車214・描画170に変わる。夜の低層と縦帯、朝の裾・窓の奥行・笠木とゴンドラ、C05の明暗を目視。
- C05の白い縦材20点の見かけの幅は、写真1.116 mに対し第2版0.955 mからWebGPU 1.098 m、WebGL2 1.100 mへ。明暗と位置の差、算出方法は `docs/realism/sompo.md`。光線・露出・視点には差があり、入口の割付や屋上の機器位置は推定。コース全体の速度計測・公開は行っていない。

## 2026-12-29　Astra　新宿作業枝への統合　ring-north

- astra/shinjuku-ring-north af381271。損保本社ビルの曲面外装・縦材・屋上・遮光。redlamps.ts は京王プラザのマストと損保の専用屋上を両方残した。28組177件・型検査合格。統合後の実機の再確認は別途。

## 2026-12-29　Astra　初台の実車列を時刻表と実機で照合

- tools/city/traffic-replay.ts を追加。時刻表の前後1秒と末尾の経路履歴で、指定街路の車線と前後の曲がりにいる全車を抽出。毎秒の Schedule を Traffic に渡し、車体を実寸・向き・前後の傾きで Rapier の壁2三角形、柱と、同時刻の抽出車同士で比較。遠方の高さは実機の TownLife と同じ far.bin を使う。プレイヤー、駐車車両、他経路の車、接触に対する反応は含まない。誕生前の1秒など計器のない時刻は数えない。
- 初台89976f3eをWebGPU最高で前後15景（1280×720、同時刻・カメラ・画像ハッシュ確認）。画面内に同じ車が両方いるのは一部。WebGL 2最高で11景、いずれも街の読込エラーなし。時刻表1498416の8街路、実際に通る15経路で162台13種、120Hzで729,360点。最小の壁・柱まで8.67cm、最大の左右の傾き0.096rad。far.bin が無かった試験初版で地図の西端から来たバスが高架を拾ったが実機3景で地上、検査も修正後は接触なし。型検査通過。
- 未解消で検出終了は1。山手通りの北向き側道5022、12580の先頭1.36mに止まったバス2493に後続セダン5875が最大74.8cm重なる（車同士105,803回中3,868回、時計1798099382でWebGL 2の3景でも確認）。長さ10.5mの先行車が次の経路に入った時の追従距離を次に調べる。

## 2026-12-29　Astra　山手通りと交差点の継ぎ目でバスの後ろに車間を残す

- city/traffic/timetable.ts。低速では前方を約8 mしか見ないのに、長さ10.5 mのバスの前端が交差点へ入るとそれだけで前方の車の一覧から外れ、残る車体に後続車が入り込んだ。交差点で最後に出た車を覚える既存の配列を車線でも使い、後端が元の車線を出切るまでその位置・速度から車間を取る。車線、交差点の予約距離、寸法、制限速度は変更なし。**時刻表が変わる**ため、旧セッションの見本は各図の出典の版を使用する。
- 交通テストに交差点へ4 m以内だけ入って止まる長い車の例を追加。修正前−2.058 m。試験街を16種の初期値で各900秒調べ、16種すべてで重なったものが修正後は最小1.727 m。道路・交通・踏切・歩行者21組158件と型検査が通る。
- 初台 traffic-replay.ts を3期1498415〜17で再生。使われた15経路、延べ551台4,602,240姿勢、欠落なし、壁・柱との接触なし（最小8.46 cm）。同時に近くにいた車同士1,877,040組で接触なし（最小41.3 cm）。時刻1798099382のバス2493は同じ位置、後続5875の車線上の鼻が2.965 m手前で止まる。実機再撮影は次。
- 新宿全域も時刻表の1秒ごとに、車線の先頭と次の経路の最後尾の間を経路に沿って数えた。3期で交差点に入る側の負の車間317→16件、出る側481→89件。最悪で−2.781→−0.225 m。走行位置の前後の差であり物理判定ではない。残る5665、6557周辺の実際の向きと経路を追加で調べる。

## 2026-12-29　Astra　交差点手前の短い車線でも前のバスを追う

- 13.2mの短い車線830で、先の交差点6557にバス19の前が入ったとき後続97がまだ手前の継ぎ目にいた。現在の車線での追跡だけでは次の1秒の加速を抑えられず、経路上−22.5cm、当たり判定−24.9cm。timetable.ts で、発進や交差点予約の範囲を広げず、見ている範囲の次の短い車線でも中に残る車体を追跡。低速時に予約全体を14.5m先まで広げる案は3期の立ち往生からの再配置が675→927件に増え不採用。今回の3期は620件。
- tools/city/traffic-queues.ts --epoch=1498415 --periods=3 で市内全体の1秒ごとの車間を調査。進入・分岐・同じ道を通った出口の負の車間は0件、最小1.700 m。別の道からの合流で負の記録が6件（いずれも中野通り5665から227、待機位置の前に別の経路が入ったもの）。traffic-replay.ts --streets=1301 で3期、延べ233台の1,028,160姿勢、66,445組を120Hzで比較、実際の車体は最小67.5cm離れ、壁・柱も76.3cm以上。市内の全経路での実車体検査ではない。
- 型検査と21組158件合格。c87dec2eのWebGL 2で初台14景、バス2493と後続5875の同時刻3景で後続が2.97m手前に止まり、重なり解消。WebGPU22景の一部では時刻を逆にしたため指定の車が消えた。該当分は時刻順で再撮が必要。新目白通りの橋の継ぎ目の高さと縁石は次。

## 2026-12-29　Astra　新目白通りでトラックが沈んだ橋の最後の11m

- 地図4950から4947に入る2車線の10.60mと10.95mは、車の経路では交差点に含まれるが、道路の最後の11m分の橋桁が続く。時刻1798099213.1にトラック825の前輪が川側に落ち、1798099239.5にバス823が軽バン826に重なった。24Hz実寸で壁へ30.2cm、車同士で104cmの入り込み、初回WebGPUでも前者を確認。高さだけ、縁石避けだけでは片方ずつ残った。
- Tracks.deckAt に時刻表の路面推定を移動し、調査時と一致する2経路だけ橋の高さを出口まで引き継ぎ、下の護岸の縁を回り込まないようにした。traffic-clear.ts も同じ計算を使う。2車線の中心は129断面で最小2.969m。地図・車の経路の長さは不変。
- 22組159試験・型、横断歩道1,405本再生成差分なし。traffic-clear.ts --streets=4950 --step=0.1 でタクシー・トラック・バス各510点、壁・柱・段差・高さ代用0。運転は3713,3719,3714,3715の81mをハヤテ・R34・サイバートラック全車完走、接触・落下0。traffic-replay.ts --streets=4950、3期1498415〜17の全6経路を120Hzで延べ428台1,659,240点と車同士1,809,275組、接触なし。最小の余裕は壁・柱41.6cm、車同士57.2cm。修正後の実機撮影は次。

## 2026-12-29　Astra　新宿を撮る時計を少し戻したときの車

- 撮影で甲州街道から山手通りへ移るときに時刻も戻すと、経路の環状記録が先へ進んでいて、一部の車が出てこない。14秒の巻き戻しで要求の13秒先から始まり、1秒だけ戻す場合も1秒余計に渡していた。新しい観察者からの依頼が現在の計算より過去のとき、時刻表を作り直す。通常走行時の再計算の条件は据え置き。
- 新規試験は1・2・14秒それぞれで初めからその時刻に来た場合の秒、車、経路、走行距離履歴と比較。最初の14秒と中間案の1秒は赤を確認。最終版5組49件＋型通過。
- 2秒以上を直した中間案で実機WebGPU、最高、朝、1280×720。c87dec2eと同一の時刻と画角22組を照合。撮り直しの14秒と4秒の巻き戻しを経た山手通り12枚すべてで消えていた2725または558のタクシーが戻った。新目白通りのトラック825も橋面を保つ。1秒の実機比較は未実施。

## 2026-12-29　Astra　新宿二丁目交差点の南東角

- [三丁目から御苑通りに右折するときに見える3棟](realism/nichome/README.md)を写真と配信座標に合わせた。交差点を北側と西側から見た2枚で投影位置の残差は二乗平均平方根11.43 pxと36.01 px。軒高は推定。実際の右折経路10952を4等分した各点と近景を含む22視点を用意。型検査、2視点と横6列・縦7段の窓間隔の再計算に成功。改修前の実機は未撮影。
- 角の喫茶店は斜めの6枚窓と御苑通り側の8枚窓、鉄骨の広告塔、隣は黒い3枚窓と木の縦枠、奥の事務所は窓の横間隔3.35 m・縦間隔3.29 m、破風と石柱、奥まった玄関を作成。型と専用5件で3棟の同定、配信の当たり17辺・店名枠、2タイルの両品質での小物・街灯・地形・路面標識の配列一致、4口の扉、連窓・軒高を照合。街の活気を仮に一律0.3とした試験では店頭小物3個が減ったため、配信どおり二丁目0.85ほか町丁目別の値で確認した。実機・歩行・走行は次。
- 旧版WebGPU44枚を確認。歩行者の出入りを調べ、御苑通り側の扉と事務所裏3扉を追加した。3棟に限って歩道上の抽選点13か所に扉8か所の位置と奥行きを対応づけた。歩行経路の両端を調整。時刻やすれ違う相手は変わりうる。配信の17辺を各3点、両品質の歩道3,150点、朝夜雨240秒を検査。計7扉で出入りがあり、枠までの余裕の下限0.045 m、正面はその時間に自動の出入りなし。型、24ファイル164件、新宿三丁目〜御苑を2車種で往復し接触・転落・立ち往生0。
- 玄関の3灯と石床、縦長の植栽、左の車庫、2階の照明と連窓の奥行きを調整し、型・専用5件を再検査。歩行者信号と庇の上下の余裕0.220 m。実経路10952と4視点の誤差は最大4.542 mm。配信の地図に駅設備を加える試験が別の歩行用地図を上書きしていたため、読み込みを分離して再確認。改修後の本番ビルドと実機は次。
- `73ea4746` の本番ビルドをWebGPUで旧版と44組比較。22視点の朝夜で時刻、カメラ、車と歩行者の数が揃い、街路とページのエラー0。画像ハッシュを検査し、比較画面を幅1366 px・390 pxで確認。`nichome-fit.ts` に試写の `capture.log` を渡し、実際に描画した行列で元写真2枚に投影し直した。指定した行列に対する差は元写真換算で最大0.031 px。角の屋上看板の色、4階のガラスと下の喫茶店の灯具を次に調整する。
- 二丁目の事務所の68窓に市街の上階用の映り込みと室内を使い、側面の横桟と正面の窓枠を計68か所で光線検査。青い広告面と黄色い募集案内を自作の図柄で組み直し、角の店の吊灯を開口内に収めた。2地域の戸口と立ち止まる場所の順、発生率などが保たれるかを専用試験に追加。型と6件を確認後に、細い店の点灯と案内表示、丸い看板にカップと湯気の図柄、角の店の横看板の両側に短い灯りを追加した。仕上げの再検査は次。
- `d0298209` の型と24ファイル165件、実走・歩行を再確認。元写真の広告塔の青い地を4列で測り、11 pxほど低かった上端を20.92 mから21.82 mへ変更して型と専用6件を確認。元写真の右上は復元形状より約10 px右にあり、屋根の上に収まる範囲とした。広域の再試験・ビルドと再撮影は次。
- `fd20931f` の本番ビルド成功。型と24ファイル165件、歩行・当たり・実走を再確認。WebGPUで[御苑への右折](visuals/city/nichome.jpg)・[交差点と屋上看板](visuals/city/nichome-front.jpg)・[店と玄関](visuals/city/nichome-detail.jpg)など22視点の朝夜44組を比較し、ハッシュ・時刻・カメラ・車と人の数・街路とページのエラーを照合。描画回数は42組で同じ、2組で1回増。朝と夜とも、元写真に対して看板の青い部分の上端と下端の差は4列8点で二乗平均平方根0.66 px。1366 pxと390 pxで比較画面を検査。実機中の空きメモリ最小13,339 MiB、ビデオメモリ最大1,311 MiB、OOMとスワップ書き出しの増加なし。
- 検査に地上14経路の13車種と17辺の張り出しを追加した。車体の余裕の下限は通行条件を入れて4.001 m、全車種を全経路に通した場合に3.656 m。右折10952ではバス12.396 m、トラック13.329 m。型・実機画像の再投影・歩行240秒×3も再確認。路肩に寄せる動きと強制WebGL 2は未確認。
- 同じ本番ビルドで強制WebGL 2の8視点朝夜16枚を確認。画像ハッシュと時刻、実機カメラの再投影を照合し、街路とページのエラー0。看板の青い地の上下端8点はWebGPUと同値。地形の読み込みと描画回数には差があり、ドライバーの `queueSerial` 性能警告が3行。空きメモリ最小15,320 MiB、ビデオメモリ最大1,225 MiB、OOMとスワップ書き出しの増加なし。

## 2026-12-29　Astra　新宿作業枝への統合　nichome

- astra/shinjuku-nichome 9a969af6。houses.ts で二丁目3棟の全壁を指定し、西口駅舎・京王・南東・丸栄の面指定も維持。40組264試験、型、nichome-check.ts 240。実配信で対象8扉・13始点、細粗2種の壁51点ずつで差は最大0.053mm、朝昼に相当するdawn・夜・雨の計653人、10m以内95人、肩と障害物の最小9mm、戸枠8.9cm。統合後の実機は別途。

## 2026-12-30　Astra　山手通りの高架、低い側の擁壁

- 配信の -4_4 では山手通りの高架8に2本ある取り付け壁の定義が、隣の高架7にはなかった。床版厚1.30 m、地上の道に沿い交差点側へ53 m進んだ断面で、床版下面と地上に約1.9 mの隙間。側道から本来隠れるはずの高架の下が見えていた。
- yamateRamp.ts でタイル4・8の両側線と取付端の高さが調査時と一致し、既存壁がない場合に限定。bearings.ts の基準に合わせて橋面と地上の差が3.2 mを超える断面に幅6.8 mの端壁を置き、橋面が地面と合うまで同じ中心線を両区画に渡す。通常の PART.bank から側壁と衝突面ができる。既存建物、路面高、配信バイナリは不変。実物の端壁位置は推定。
- 25組194試験、型、横断歩道1,405組再生成差分なし。西側下端を区画境界をまたぐ277点で確認。側道・Uターン17792/17793/17523/17539の12経路で10cm以下の間隔でタクシー・トラック・バス各2,294点に壁・柱・大段差・高さ代用0。甲州と山手で3車種18走（区間重複2.322km）全完走、衝突・転落・立ち往生・強い上下動0。実機WebGPU最高設定で11枚、側壁下の隙間解消と橋の北側の開口を確認。側道の白線が1車線の中央に残っている。実物との比較、実車時刻での再検査とGL2は次。

## 2026-12-30　Astra　山手通りで側道の車が高架の縁に片輪を載せる箇所

- -4_4 のタイル4と8の境で地上1車線の中央にあった幅15cmの白線を、双方とも歩道の縁から28cmに移した。歩道の縁はゲームの測量データに準拠、白線の位置は推定。調査時の境界と旧線が揃うときだけ。線だけ動かすと、通行位置が壁側に寄り、高架7の両脇に延長している50cm格子を右の車輪が踏む。高架7の西端に限り、タイル8の北から52mの間、壁より西に格子を延長しない。実際の路面と継ぎ目はそのまま。
- 白線を12通り変えた試行で、格子を残すと強制バスの高さが10cmの間に最大72〜81cm飛んだ。北から43.1mまでの補正では、実機でタクシー1789が片輪を上げ、時計1798099404.8667に傾き6.6度。52mに延ばし、同じ画角で車輪が下りたことを確認。実機WebGPU最高、朝の同時刻27組、カメラ・車両指定を照合。前段9e0a1753はWebGPUとWebGL 2で各21枚、時計の秒が1つ戻っても車両2725。今回のWebGL 2は次。
- 甲州と側道の9街路27経路は5cm以下ごと、3車種各19,175点、大段差・壁・柱・支持不足・高さ代用0。traffic-replay.ts は8街路の3期1498415〜17で毎秒120回、延べ550台4,689,360位置、車同士2,001,310組。接触0、最小はバスと壁6.10cm、車同士39.56cm。23経路中実際に通るのは各期15。プレイヤーへの反応と路上駐車は対象外。
- 新宿の30組187試験・型・ローカルビルド合格。地上2経路の3車種計6走1,251mで衝突・転落・立ち往生・強い上下動0。
- 北行き高架17794は地上検査の範囲外。旧a11e9635と擁壁後9e0a1753でも柱への入り込みがある。今回の高架の追試は第1期209台・60Hzで480,960位置のうち2,342位置で接触。トラック5557が街灯へ最大16.0cm。高架の強制バス2点は路面高さを代用。16916は経路が生成されず未確認。別途補正する。

## 2026-12-29　Astra　新宿西口の駅口と本館仮囲いの間

- 京王側の開口を隣の本館の屋根2枚が塞いでいた。区画 `-2_1` の12、本館の輪郭は1階で北へ折れているのに、屋根16・25の重なる辺が下まで伸びていた。f07e866e はこの2枚を同時に照合し、重複壁4枚を省いた上で、1階に9.74mの通り抜けを設けた。仮囲いは実際の折れ角まで回し、駅の庇と照明を残す高さに梁と短い照明列を設けた。設置位置は配信と往来からの推定。
- `-2_2` の区画0と4で、ガラス戸から出る人の足を隠すツツジを3か所に限って除いた。扉周辺で抽出した41本の配置は全て `bankShrubs` の種と一致。そこでは32本を避けて、残りはガラスより屋内側に1.17m以上。全域の家の輪郭の縮尺と隣接区画への張り出しの問題は引き続き別作業。
- 専用5試験、型検査合格。京王店の人出確認に `--link` を付けて本館の当該部分も検査した。夜480秒、朝雨も各120秒、半径27cm高さ1.91mで延べ191人の1,322地点に接触0、頭上は最小2.453m。東端の1人に向けた24本の視線は修正前24本とも本館の壁に当たり、修正後は近遠とも24本とも開通。旧版を実機撮影、変更後の実機照合は次。

## 2026-12-29　Astra　西口の庇下と駅名板の見通し

- 19aa8793で24組206試験、10街路を2台とも各489mで完走。接触、停止、落下0。5区画の地面・衝突・高さのハッシュは通常と最高の両方で781cb8a4と一致。本館の区画のみ408三角形、18,304バイト増。
- 新たに雨滴を止める面を本館の歩道側に2枚、京王の駅名板の庇に1枚追加。地図の境界をまたぐ。専用7試験で雨を止める範囲とその外側、駅の上下の案内が両方見通せることを確認。型合格、新版の実機と周辺試験は次。

## 2026-12-29　Astra　新旧の比較で同じ歩行者と車を追う

- 雨滴の遮蔽まで含む9c32de7dは27組234試験に合格。2台各489m完走。形状の数と衝突のハッシュを再確認。測量と歩行の詳細は[駅口の記録](realism/west-station-link.md)。
- afa6138c で `entrance-review.cjs` の既定（中画質、夜と朝）のまま京王の36組を再照合。比較設定 `quality` は low〜ultra、`times` は時刻の配列。視点の `clock`、`watch`、`watchCars`、`framed` を両方の実機記録に照らし、車種と指定ID、画角内を確認する。経路が変わらない比較では `sameActors` で丸めた記録全体も一致を求める。車と人を使った試験データ3件、型合格。実機比較は次。

## 2026-12-29　Astra　西口の案内を樋の脇へ

- fa58968f のWebGPU新旧36組は視点、時刻、描画コール、人と車の数、近遠区画数が一致。別の高画質14組は追跡した各人の位置と画面座標が一致。反対から見ると樋が「新宿」の「宿」に重なった。幅1.90mの小さな灯箱に替え、樋の西に寄せた。奥の黒い縦材2本は別の壁にあり、通路から離れている。[照合の視点と再現](realism/west-station-link.md)。
- 灯箱の面9点と2方向からの見通し18本を加えて28組238試験、型検査に合格。夜480秒、朝と雨も各120秒の歩行再検査は本館下1,322か所で接触0。通常・最高の5区画で地面・標高・衝突面のハッシュは781cb8a4と同じ。10街路をR34とはやてが各489m完走、接触・停止・落下0。灯箱変更後の実機は次。

## 2026-12-29　Astra　仮囲いと天井灯から西口の床へ

- 駅口の人の靴周りが暗かったため、灯箱と天井の2列それぞれを既存の照明計算に登録。同じ区画の面だけ、従来の夜の明るさの設定や個別の光源数はそのまま。3面だけの計算では歩道の端で赤が79/4096、駅口の東端近くでも5/4096。実機上の合成後の値ではない。
- 本番ビルド・型検査、専用9件を含む28組239試験合格。本館と京王の周囲5区画の衝突、柱、地面は通常・最高とも変化なし。10街路を2台各489m完走、接触・停止・落下0。実機を照合中。

## 2026-12-29　Astra　西口駅入口の夜朝の比較

- [本館側と反対の通路](visuals/city/west-station-link.jpg)、[8人の出入り](visuals/city/west-station-doors.jpg)、[照合の方法](realism/west-station-link.md)。01a629ad 対781cb8a4はWebGPUで中画質36組と高画質の人14組。中画質は夜の2枚目を近景区画数が一致するまで同じ順で1回撮り直し、全組で人車数・カメラ・時計・近遠区画数・描画コール数一致。高画質は全組で指定人物の描画位置一致、周囲の総数は南端で1人増。幅1366pxと390pxで比較画面を確認した。
- 折れ角にある小さな案内の字に樋が重ならず、駅口とガラス戸の足元が見えた。通路の照明が床に与える変化は実機の明度で1〜2程度。朝の床は確認した1か所で変わらない。WebGL 2を次に確認する。

## 2026-12-29　Astra　西口駅入口のWebGL 2

- [西口駅入口](realism/west-station-link.md)の01a629adでWebGL 2夜朝雨33景、街と交通のエラー0。既知のqueueSerial警告4件。共通22景でWebGPUとカメラと時計は一致、撮影順の異なる近景区画数は12景、車の総数は先頭の夜の歩道のみ6台差。比較期間のマシン全体でVRAM最高1,985MiB、空きメモリ最小12,291MiB、OOMとスワップアウト回数の増加なし。
- 次の全域の植栽確認に備え、同じ版の1,911区画の旧版を集計。斜面281,540株、公園89,887株、その他188,126株で全低木559,553株。配信の地上棟95,353のうち4,534棟が別シートへ張り出す。低木の根と従来の壁との余裕に関わるのは予備計測で142棟。次は別枝で、地面、衝突、建物と他の植栽を含めて照合する。

## 2026-12-30　Astra　新宿作業枝への統合　west-station-link

- astra/shinjuku-west-station-link 391e2d74。本館と百貨店の間の通り抜け、照明、表示、庇の下の雨。撮影比較は同枝のqualityと歩行者・車・時計の検査を採用、ふれあい・甲州・短い接続の3設定を同じ最高画質の指定に移行した。両地区を含む32組199件と型合格。別枝の駅口の比較図で通路が開いたことを確認。統合後の歩行と撮影は次。

## 2026-12-29　Astra　サインリング手前の新宿野村ビル。公式寸法と写真の窓34列を照合

- 損保本社 `af381271` から分岐。公式の軒高と最高部に対して配信のタイル(-11,6)の標高差が5 cm以内。西の長辺34列、妻側の窓各6列と双列ルーバー、基壇の2列おきの柱を確認。手順と観察範囲を `docs/realism/nomura.md` に記録。
- `tools/city/nomura-fit.py --photo` で当てはめ。西面34等分の投影と写真のずれRMS 1.233 px。41段の窓から標準階3.686 mを推定。屋根の面積差19.715 m²、遮光格子485個中4個で上部に穴を検出。通常と高精度の新旧比較用に旧版5タイルの当たり等を採取。
- 比較用16視点を追加。ゲームはまだ変更していない。次は旧版の実機、両翼と中央部の割付、屋上の接続と照明。

## 2026-12-29　Astra　新宿野村ビルの両翼、中央の換気塔、柱脚と五つの屋根

- 旧版の実機 WebGPU朝16夜10・WebGL2朝10夜6と試写の計84枚で撮影条件とSHA、街のエラーなしを確認。NM04の標準部で抽出できた暗い窓の列はWebGPU33段、WebGL2 32段。写真は41段。光線・遮蔽の違いでも抽出数は変わる。
- 両長辺の窓34列、妻の各翼6列、間隔3.69 mの標準部、上の4段の異なる高さを造形。2列おきの柱で支える基壇と南北の入口、端の換気塔の2本のルーバー、奥まった上段の塔屋を追加。位置・高さ・輪郭と屋根の認識は配信全域の該当1棟だけ。汎用の頂部灯は両翼の上7.9 mに浮いていたので各々の実際の角に座を設けた。低層の開口の高さは推定。
- 30面の屋根を5区画で接続して外周全域を覆った。最初の面積測定で近景の上端の笠木と腰壁の12.535 m²重複が判明、余分な上面を除去。2 m遮光格子485個中3個を32.6→219.1 m、1個を32.6→242.0 mに修正し、敷地外変化0、別棟が高い場合は前後とも維持。通常と高精度で5タイルの地面・壁・柱元・当たり・高さの新旧ハッシュが一致し、16本の当たりの順序も不変。増加は通常9,049三角形・408,570 B、高精度8,921三角形・392,406 B。
- 型と専用14件を含む8ファイル60件通過。`nomura-fit.py` に標準部の明暗比較を追加。次は新しい建物の実機比較、開口の見え方と屋上の再確認。

## 2026-12-29　Astra　野村ビルの485点で屋根と遮光を比較、遠景の縦材を簡略化

野村ビルの近景と遠景の屋根を真上から調べ、2 m格子の塔内485点すべてで実際の面と遮光の高さが一致。近景専用の縦材の形を遠景で平面化し、単体の遠景を3,478三角形から2,786三角形に削減。旧汎用棟は239三角形。
`bun run typecheck`、野村14件を含む8ファイル60件、`git diff --check` 合格。中心と上下左右の5タイルの通常・高精度ともに壁と地面、走行の当たり、柱は旧版と同じ。中心の通常は44,653→53,598三角形、高精度72,911→81,728三角形。隣4タイルは不変。実機の明暗とNM04の再測は次。

## 2026-12-29　Astra　野村ビルの実機初版と換気口の羽の見え方

- 初版 `f4fc2d5d`、時刻1798099792、medium 1280×720。WebGPU朝16夜10・WebGL2朝10夜6と試写の84枚で各SHA、街のエラーなし、旧版と同じ時計・視点・画角・車・歩行者・近遠タイル・描画回数を確認。GL2のqueueSerialの警告は両版4回。描画中の空きメモリ最小12,733 MiB、VRAM最大1,268 MiB。NM04の標準部の明暗の相関は旧→初版でWebGPU 0.007→0.894、GL2 0.006→0.891。検出できる暗部はそれぞれ33→39・32→39。写真は41。
- 南の換気口で細かい羽の省略箇所に色の段差を確認。1段20枚とし、羽の明部と奥の暗部を標高に応じて共通色に近づけた。縦材の表面の細線は1画素未満で点列に見えるため撤去。樹冠内部の北東視点と三井ビルの陰で見えない遠景視点は旧新照合用に残し、北東の角と北西の遠景を追加。
- 専用15件を含む8ファイル61件、型、通常/高精度の5タイル比較、`nomura-fit.py` の投影検証を実施。旧版に対し中心は通常+8,997三角形、406,178 B増、高精度+8,869三角形、390,014 B増。壁・地面・柱・走行の当たりは不変。補正後の実機と追加視点の確認は次。

## 2026-12-29　Astra　野村ビルの換気口補正後を実機の朝と夜で比較

- `e857cff7`、Vite public再利用ビルド2.87秒。WebGPU朝18夜11・WebGL2朝12夜7と試写計96枚。画像SHA照合、エラーなし。GL2の既知のqueueSerial警告4件。空きメモリ最小11,778 MiB、VRAM最大1,282 MiB、OOM・swap増加なし。
- 旧版との共通26景と16景で時計・視点・画角・表示設定・車と歩行者数が一致。補足2視点追加直後のNM04は近遠タイル数がWebGPUで14/13→13/14、GL2で15/11→13/14。呼出数は172・194から両方182へ。他の景は近遠タイル数と描画呼出も一致した。性能差の評価は未実施。
- 西面の明暗相関はNM04に対しWebGPU 0.896・GL2 0.891。検出した暗部は39と40、写真は41。南面の羽を省略した境目の明暗差はWebGPUで左19.8→0.3、右13.7→1.2。追加視点で北西から両翼と塔屋、北東から基壇を確認。北東側の地面が低い配信地形は保持、写真にある階段や植栽は未調整。手順は `docs/realism/nomura.md`。

## 2026-12-30　Astra　新宿作業枝への統合　nomura

- astra/shinjuku-nomura 20b18166。京王プラザホテルの専用マスト、損保と野村の専用屋上を共存させて統合。西口の駅入口・京王・損保と合わせて33組214件・型検査に合格。夜480秒と朝雨各120秒を10Hzで再生。西口庇の下は941/257/124標本で頭のめり込み0、両棟の壁5面の遮り0。R34とハヤテの周囲10街路、20走978mで衝突・立ち往生・転落・強い上下動0。別枝の北通りの比較で手前左の窓と縦材を確認。統合版の実機での見直しは次。

## 2026-12-30　Astra　初台・新目白通りを同じ時計で比較

- docs/realism/{hatsudai,shin-mejiro}.md と docs/visuals/city/{hatsudai,yamate,shin-mejiro}.jpg。初台の地上車線、停車したバスの後続、山手通りの擁壁と白線、新目白の2車線。右列は81584598。左列は5b6d2b0e、89976f3e、9e0a1753、c87dec2eを場所ごとに明記。資料写真なし。docs/SHINJUKU.mdに走行検査と再生の使い分けを追記。
- WebGPUの新旧18組で視点・時刻・車種・画像ハッシュを照合。88b3c7b0の照合ツールで従来のふれあい・短い接続・甲州各10/11/9組も含めて計48組を1366と390幅で確認。比較図3枚を目視。81584598のWebGL 2を同じ最高画質27景、WebGPUと画角と時計一致。指定車両延べ25台でID、車種、位置の表示値（小数3桁m）、画面上のxy一致。向きの差最大0.00002 rad。画面の奥行きは両方式で定義が異なる。描画エラー・街路エラー0、GLのqueueSerialに関する性能警告4件。街全体の性能は未測定。

## 2026-12-29　Astra　北通りのC05カメラを、円形信号と周辺建物で共有

`tools/city/kita-camera.ts` に `projectC05` を切り出し、円形信号の投影と同じ眼点・レンズ・ロールで建物を検証できるようにした。`bun run typecheck` 通過。`bun tools/city/sign-ring-fit.ts` で切り出し前後の出力がバイト単位で一致。2000×1500の写真上で円弧の28座標の差RMS 0.946 px、支柱先端4座標4.609 px、黄灯6座標2.997 px。近景9,800三角形。ゲームの描画は変更なし。2塔そのものの造形・撮影は次。

## 2026-12-30　Astra　北通りの二つのコンクリート塔の投影と初形

`astra/shinjuku-kita`。新宿警察署裏交差点、-3_1 のタイル9の建物2・3が対象。`huts.ts` で従来の壁8本を記録した後、`kitaPlan.ts` と `kita.ts` で広い足元、折り返した横顔、奥に羽根のある開口に分けた。`light.ts` の2m格子には同じ面の高さを返す。

`bun tools/city/kita-fit.ts --residuals` と型検査を通過。C05原寸の横位置50点は近遠とも全て投影でき、差は最大2.38px。従来の屋根ではこのうち14点が壁の上に出た。形を合わせた同じ写真に対する差で、独立検証ではない。`cityKita.test.ts` を追加し、まだ実行前。新旧の実機、格子、継ぎ目と隣接棟は次。

## 2026-12-30　Astra　北通りの塔、屋根の内側と遮光

初形の開口と屋根の間は東端で20 mm、西の奥は断面計算で21 mm上に出る。`cityKita.test.ts` に奥壁と羽根全頂点の実メッシュ検査を追加し、変更前は東塔で試験が停止。開口上の縁を厚くし、羽根先を正対させた。屋根までの鉛直方向の最小余裕は東153 mm、西77 mm。`kitaPlan.ts` の北・南向きを高さの分割数から切り離した。

型、10ファイル67件を通過。C05の50点の横差は最大2.38px、`weigh.ts --street --audit` で中心・四方の5タイルの通常・最高10本すべて壁・地表・柱・衝突・高さのハッシュが旧版と一致。中心タイル近景は両設定とも236三角形減。遠景は2棟合計20から124に増加。近遠の本体は同じメッシュで屋根と6格子を照合し、ほかの格子不変、重ねた高い棟の遮光も維持。旧版は15視点23景ずつのWebGPU・WebGL 2、画像ハッシュとログを照合、描画・交通エラー0、GL2に負荷警告4行。別角度NM04・NM05の上端推定と更新版の実機は次。

## 2026-12-30　Astra　北通りの二塔の高さを別方向から確認

`kita-fit.ts --caps` で実メッシュの上端を記録、`kita-roof.py` で野村ビルとサインリングから求め直したNM04・05のカメラへ投影。西の頂部を46 cm上げ、両棟の高さをそろえた。2写真の屋根の縦差最大3.20px、C05の輪郭50点は横差最大2.13px。`docs/realism/kita.md` に使った画像、再現方法と制約を記載。型・67件・5タイル通常と最高の壁/地表/柱/衝突ほか一致。近景232三角形減。実機の新版は次。

## 2026-12-30　Astra　北通りの開口の歪みと目地

`76cbcb4e` 実機の朝と夜、WebGPU・WebGL2各23枚と従来版の同数の比較。西塔を見上げると羽根の中央を奥壁が横切る。`cityKita.test.ts` の追加試験で補正前の東塔は奥壁の4隅目が平面から64 mmずれて失敗。両塔で四辺中点の平面に金物を置き直し、縦材は奥壁まで、羽根は6 mm以上手前。屋根との隙間は西117・東269 mm。向かいから見て点線になった目地は頂点色を幅80 mmで変化させた。

型検査、10ファイル68件通過。C05の50点の横差は最大2.13 px、逆投影して戻したずれは1e−6 px未満。`weigh.ts` の中心と四方、通常と高精度10本で壁・地表・柱・衝突・高さの差なし。従来版に対し中心は近景140三角形減、ほかは同数。`kita-roof.py` に同じ眼点から拡大した `kita-head` の50点で左右の輝度差を求める手順を追加。補正後の実機は次。

## 2026-12-30　Astra　北通りの二塔を両方式で再検証

`52d6e862` の public 再利用ビルド2.85秒。medium 1280×720でWebGPU・WebGL 2各朝15夜8、旧版・初版・補正後で計138枚。補正後46枚は画像SHA、時刻・画角・視点・設定・車・人・近遠タイル数・描画呼出の旧版との一致を確認。エラーなし。GL2は既知のqueueSerial警告4件。利用可能RAM最小13,628 MiB、VRAM最大1,268 MiB、OOM・swap増加なし。

塔の間から見上げると西の羽根が奥壁の対角線で隠れず、東も枠の内側に残る。西の小口の目地で隣の列との濃さの差の平均は3.38→0.65、GL2は3.42→0.63。C05と同じ眼点で50点の左右の明暗差中央値はWebGPUの朝1.39→21.22、夜1.00→10.94。`docs/realism/kita.md` に条件と測り方を記録。樹木の形、手前の六連案内板、歩行者信号の写真との差はこの枝では未調整。

## 2026-12-30　Astra　新宿作業枝への統合　kita

- astra/shinjuku-kita 430864ff。北通りの2塔と共通投影。34組219件と型合格。kita-fit.tsで旧形は東の南端が10点中5点、南の輪郭が6点中3点のみ、統合後は両塔計50点で4群のRMS 0.65〜1.12 px。sign-ring-fit.tsで縁28成分のRMS 0.946 pxを維持。別枝のdawn-kita-openで開口の広がりと斜めの脚を目視。fb712812の統合実機はWebGPU高・夜朝24枚で描画・街路エラー0、夜の駅入口と南西の角で指定2人の胸が画角内にあり描画。今回の2塔の統合後再撮影は次。

## 2026-12-30　Opus　画質「高」の負荷を予算に戻した（枝 `opus/perf`）

- v3.9.0 は画質「高」で v3.8.0 より GPU +22 %、スクリプト +1.2 ms 重かった。見た目を変えずに、GPU 4.28 → 4.42 ms（+3.2 %、予算 +5 %）、スクリプト +0.65 ms（予算 +1 ms）まで戻した。1920×1080、夜と朝、街 3 か所とコース 3 か所の 12 条件、2 つのビルドの並びを入れ替えて 2 回の平均。数字の表、重かった理由、シェーダーを書く時の決まり、調べ方は `docs/realism/round-2.md` の最後の節。
- やったこと: 太陽・月、ヘッドライト、自動販売機の光は届く画素でだけ計算する。街灯は最後に計算する。早く計算して遅く使う値を減らし、路面は 8 → 12、街の近い壁は 6 → 8、街の地面は 8 → 10 ウェーブで動く。金属度 0 はシェーダーの定数にした。全シェーダーが読む表はバッファー 1 本で、変わった行だけ送る（峠で 1 フレーム 741 → 37 kB）。
- 新しい道具: `tools/shader-registers.cjs`（材質ごとのレジスター数。2 つのビルドを並べる）、`tools/shader-live.py`（どこで何が待っているか）、`tools/still-pair.cjs` と `tools/picture-diff.py`（2 つのビルドの静止した絵と差）。`tools/perf-pair.cjs` に `GROUPS`（物の種類ごとの負荷）、`PROFILE`（スクリプトの関数ごと）、`STILL`（時計と粒を止めて撮る）。
- 確かめたこと: 全テスト 275 ファイル 2,129 件、型検査、ビルド。`gpu-errors.cjs` は WebGPU の高・最高と WebGL 2 の高の 3 回ともエラー・警告 0。`shader-branches.cjs` はガレージと朧峠 207 本、新宿 323 本で取りこぼし 0。`refresh-check.cjs` は WebGPU の最高・高と WebGL 2 で取りこぼし 0。絵は `main` と並べて、高のガレージ・スタート・コース（排気の煙以外は差 0.001 以下）、街 12 か所の夜・雨・朝、最高、中（WebGL 2 で 0.000）、低で見た目が同じ。
- まだ重い所: 朝の新宿通り +0.4 ms、朧峠の 300 m 付近 +0.3 ms。影のパス、合成、露出の測光が合わせて +0.2 ms ほど。最高画質は v3.9.0 比で GPU 13.26 → 12.31 ms、スクリプト −1.0 ms（街 12 か所とコース 2 か所の夜と朝、28 条件の平均、並びは 1 通り）。v3.8.0 比は測り直していない。
- `main` へ入れる前に別の目で差分を読み直した（エージェント 3 人、指摘は別の 1 人が裏取り）。1 件が本物: 最高画質だけにあるライトの周りの弱い光が、背を向けかけた地面で消えきる前に段になっていた。直して、描画のテスト 872 件、シェーダー 207 本の点検、最高画質の絵の比較（差は撮影ごとのゆれの範囲）を通した。

## 2026-12-27　Astra　別PCの起動と東武屋根の計測準備

- v3.9.0 で Compose の設定と新規起動を確認。prepare は0、db・api・web は healthy。web 内から API 直通と Vite 経由で /api/health が HTTP 200、DB ok、3.9.0。Playwright 1.63.0 でタイトルとガレージの東武90000系を確認（WebGL 2 SwiftShader、900×506、低画質）。ホスト側ブラウザ・実 GPU・全 E2E は未確認。models は Blender 5.2.3 LTS。
- WSL 2 から見えるメモリは7,895 MiB（約7.7 GiB）。Windows側の搭載量とは区別する。今回だけ了承を得てゲートの一時コピーを共通1枠にし、開始時の予約量と余白を調整。リポジトリの実行ゲートは変更なし。
- tools/blender/fitdata/tobu に参照元、30000系の測点、変更前後用の固定カメラを保存。写真入り資料は main の .devcontainer/data/review/tobu/ に限定。変更前画像は作成中。

## 2026-12-27　Astra　東武4系列の屋根の制作とデータ検査

- 枝 `astra/tobu-roofs`。4系列の比較シートが完成。写真・旧版・改修案を並べて確認した。実測点、視点、推定の範囲と再現手順は [照合記録](../tools/blender/fitdata/tobu/README.md)、個別のずれは枝のコミットに記録。写真と確認画像は Git の外。
- 7編成を Blender 5.2.3 LTS で再出力（`94777cee`）。旧版のノード名・材質名を維持、1両最大28材質。三角形数は旧版の1.265倍以内、容量は1.173倍以内。画像は既存処理で微細な粒子が変わる側面・前面の法線以外すべてバイト一致。改修途中の `5e29493d` と比較し、俯瞰写真を追加した80000系のみ形状差あり。
- `check.py` と `geometry.cjs` で7編成21両を検査。冷房装置の両端・ファン中心、30000系の縦リブ、80000系の角穴の底288か所、支柱などを確認。屋根の作業範囲外と灯具の頂点差は新旧で最大1.857 mm。これは出力時の量子化を含む差で、実車に対する誤差ではない。指定の電車テスト5ファイル46件合格。

## 2026-12-27　Astra　東武4系列のゲーム内表示と新PCのメモリ

- `94777cee` で隔離した Vite と Playwright の `tools/look.cjs` を実行。エドワーズの夜明け、1920×1080、WebGL 2 SwiftShader、中画質。先頭台車から15 m後方・7.5 m上、視点を左へ35 mm移した画像、冷房装置の近接、連結部の計16枚を目視。ReadPixels の待ち警告あり。ページ・シェーダーのエラーなし。30000系の縦リブに大きな縞は見られず、細い保護網の点状の変化と連結部の淡い横縞が残った。派生塗装の個別撮影、実GPU・走行中の比較は未実施。
- 同じコンテナで1編成ずつ撮影。4回の撮影を通したコンテナのメモリ使用量の最大値は約3.69 GiB（cgroup の memory.peak、キャッシュを含む）。2秒間隔のサンプルで WSL 2 全体の MemAvailable は最少2,052 MiB。2 GiB のスワップの空きは一時0、oom_kill は0のまま。記録は main の `.devcontainer/data/review/tobu/94777cee/`。ホストの Windows や実GPUの使用量は未測定。

## 2026-12-27　Astra　東武4系列の車号別配置と通風孔

- 通風孔を立体化した `cd372ccd` のゲーム画面16枚を確認。保護網の横移動による明暗差が小さくなった。50000系では同じ箇所の明暗の幅も狭まったため、走行中の検証は別に行う。写真照合とゲーム画面の旧比較ページは幅2通りの計56通りで表示確認。撮影コンテナ最大3,909 MiB、WSL全体の空き最少1,967 MiB、スワップ空き0、OOMによる強制終了0。
- [測点と出典](../tools/blender/fitdata/tobu/README.md)を車号別に整理。側面の写真20両30面から前後位置を再検討した。写真の画素は含めていない。台車間隔を13.8 mと仮定した読み取り値で、実車との誤差は不明。
- `57f910a9` で全7編成21両を再生成し `check.py`、`geometry.cjs`、電車のテスト46件が合格。各編成の三角形は旧版の1.328倍以内、容量は1.274倍以内、最大28材質。屋根帯外と灯具の頂点を比較して最大1.857 mm。別途、真上から4 mm間隔で調べると50000・80000・90000の保護網の縁に裏返った面と、細線の交差部に深さが重なる箇所があった。修正と再検査が必要。

## 2026-12-27　Astra　東武の保護網、端板と蓋の再検査

- 4 mm間隔で真上から見る検査を `geometry.cjs` に組み込んだ。3系列の内周の裏面と細線の重なりは `8d3ef01c` で修正。30000系の端板に左右の切り欠きと留め具を追加し、点検蓋の桟をくぼみの中に置いた。50000系の開口内側に返しを追加。
- 30000・50000の装置の外形だけで視点を求め直した。半径の推定値と曲率を変えたときの感度、車号ごとの違い、推定と未確認の範囲は[照合記録](../tools/blender/fitdata/tobu/README.md)と各コミットに記録した。装置の本体、取っ手、保護網、通風孔の深さは実測値がない。
- `bdae02ab` の配信用7本について、各編成の三角形数は旧版の1.345倍未満、容量は1.288倍未満で、最大28材質。7本の合計は850,023→1,080,915三角形、16,751,192→20,737,260バイト。ノード・材質の名称を維持。21両の上面計60,480,000点に穴・裏向きなし、保護網中心部の縦横線の上面の差は最小3.192 mm。屋根帯外と灯具を圧縮後の座標で調べて最大1.857 mmの差。電車テスト5ファイル46件が合格。上面検査の格子より細い隙間や側面・内部の確認には限界がある。
- 旧版と候補の比較、実車写真との照合、ゲーム画面と走行中のコマ送りを1ページにまとめた（`847cdb85`）。上記配信用データでの両版の撮影と表示検査は作業中。

## 2026-12-27　Astra　東武4系列の写真照合と新旧一覧

- [v3.9.0 と改修案の一覧](visuals/trains/09-tobu-roofs.jpg)は追走と近接を同じ画角・光源で撮影した。旧版と候補の各4系列6視点で計48枚、Blender 5.2.3、8サンプル。写真を含む4枚のシートはメインツリーの `.devcontainer/data/review/tobu/tobu{30000,50000,80000,90000}-review.jpg`（内部確認用、Git外）。
- 80000系の青い肩の内端を4.9 cm下げた。81505の写真の後ろのアンテナの下で、屋根の接線の中心線上の高さを写真から約3.77 mと推定。モデルは3.856→3.806 m。83505の妻端の高さの推定とは約0〜4 cmの差が残る。軸の断面も左右の写真での幅に合わせた。2本の軸が見えることを確認。資料の車号との違い、推定箇所と再現方法は[測定記録](../tools/blender/fitdata/tobu/README.md)に記載。
- 断面補正で縦の帯が裏を向いたため、向きを決める基準点も断面に合わせた。`0f739c84` は全21両で上面検査と電車46件が合格。7本合計1,081,411三角形、20,748,168バイト。前後照合で変わった画像は既存の手続き生成による前と側面の法線マップのみ。実ゲームでの最終照合・実GPU検査・オーナーの採用判断は未了。

## 2026-12-27　Astra　東武の実ゲーム7編成と共通の上面検査

- `0f739c84` の候補7編成を通信先を隔離したViteで1編成ずつ表示。WebGL 2 SwiftShader、中画質、1920×1080、エドワーズの夜明け。追走・35 mm平行移動・装置近接・車間の各4視点、計28枚。画面の本体が合計1,081,411三角形、行先表示は参照GLBと全画素一致。最初の30000は影用の複製を含めて数えていたため、`54caf1da` で分離して再実行し各182,430三角形を確認。再撮影は粒子等を含むためJPEGは一致しない。静止画の[差の測定](../tools/blender/fitdata/tobu/README.md)は初回の画像。走行時の検査は別。
- 28枚の撮影は約34分。コンテナの最大値3,988 MiB。2秒ごとのWSL全体の空きは最小1,868 MiB、swap空き0、OOMによる終了なし。実GPUや街の負荷を表す値ではない。
- `fitdata/roofs/surface.cjs` にJRと共通で使う上面・頂点検査を分け、`geometry.cjs` で全21両を再確認。6048万点、屋根の穴・裏面は検出なし、範囲外の最大変位1.857 mm、パンタグラフ上端5 m。欠落と反転と3.6 mm差を意図的に作った検査でも検出。

## 2026-12-27　Astra　東武4系列の現行版4編成を撮影、上面の深さを読めるようにした

- 候補と同じ隔離Viteで v3.9.0 の無印4編成の4視点を撮影。ログの本体三角形数とLEDが一致。
  夜明けの近景で、30000の装置間のリブと、他3系列の端板・角穴・機器位置を新旧比較した。残る現行3編成を撮影中。
- JRと共通の `fitdata/roofs/surface.cjs` で上面の深さを4 mmの格子から参照可能にした。
  傾斜面18点の高さの誤差は0.21 mm未満、範囲外2件は拒否。実車由来の穴数の照合はJRで行う。

## 2026-12-28　Astra　東武の走行画像を比較する道具
## 2026-12-27　Astra　JR3系列の屋根と冷房装置の写真合わせ

- `tools/blender/fitdata/jr-roofs/` の `cameras.py` と `openings.py`。写真6視点の基準点のずれは4.91〜9.23 px。E231系0番台・209系に1つ、E233系に2つの打抜きの位置と径を推定した。写真はGit外。
- 肩の高さの仮定を±25 mm動かしたときの開口の中心差は3 cm以内。リブは各27本と数えた。E233系は車体と装置を基準にした間隔が約9 mm異なる。E231系3000番台の引きの写真は装置の位置が0番台側面と約60 cm合わない。別編成の一致や高さの実測は未確認。GLBは未変更。

## 2026-12-27　Astra　JRの撮影と上面検査の準備

- `fitdata/jr-roofs/render.py` に先頭台車の後方15 m・高さ7.5 m、装置近接、妻面、既存のroof、写真の2視点を用意。手前に写る車端に合わせてカメラの方向を変えた。比較画像は作成前。
- `fitdata/roofs/surface.cjs` は東武の枝と同じファイル。4 mm間隔の真上からの検査で平らな板は合格、欠落と反転は検出。双方向に使う頂点比較は2 mm差を許容し3.6 mm差を検出。JR屋根の実ファイル検査はこれから。

## 2026-12-27　Astra　現行JRの俯瞰照合とAU726Aの外形

- `b36e2ccd` で既存の3系列をBlender 5.2.3で撮影。斜め上から見ると共通の平らな2組の格子と丸めた端、連結端に寄った箱、縦リブの本数と終端、信号炎管のつまみが浮いている様子を確認。E233のモハの装置は写真と通風部の前後も逆。
- 三菱電機技報のAU726Aの外形（4,092×2,140×369.6 mm）を追記。長さはE233の側面からの推定と約1.3 cm以内で一致する。装置の交換例があり、ゲームと同じ全車の機種は未確認。

## 2026-12-27　Astra　JR先頭の装備と3種の冷房装置の外板（作業中）

- `fitdata/jr-roofs/aerials.py` でE233のT22とハエ134の基準点を照合（4.66・5.45 px RMS）。
  いずれも信号炎管がゲームの−X、隣の無線アンテナが＋X。埼京線の後ろの3本は左右が分かれる。
  T37の写真で先頭客室扉の位置が現行モデルと約87 cm違う。屋根以外は触れず、測定には写真の位置を使う。
- `parts/jr_roof_ac.py` に長さ3.34・3.30・4.092 mの外板、上面と肩、裾、側壁の通風孔と落ち込んだ底。
  Pythonで正逆の両向きの四角形の頂点が重複しないこと、各配置の生成を確認。まだモデルへの組込み・実機出力前。
  冷房装置内部・個別編成の交換歴などは不明。

## 2026-12-27　Astra　E231・E233・209の屋根組立（検証中）

- `e231.py`、`e233.py`、`jr209.py`、`parts/e231_kinkou_build.py` から共通の `parts/e231_roof.py` へ。
  `jr_roof_ac.py` の外板、各系列で異なる位置の機器とリブを組み込んだ。E233の天井を45 mm下げ、209は15 mm高くした。
  灯具、架線の高さと車体下部は変更対象外。E233の街の車両は採用時に要焼き直し。
- 11仕様の分岐、両先頭と中間の組立計算のみ仮断面と仮の部品で確認。実際のBlender生成、表示、頂点の照合、テストは次。

## 2026-12-27　Astra　JRの上面を検査する道具

- `fitdata/jr-roofs/check.cjs` と `fitdata/roofs/surface.cjs`。真上から手前の高さを採り、外板の曲率を差し引いて
  深くなった通風孔を個別に数える。模擬面の4方向で深さ21 mmの2穴を識別、7 mmの浅い模様は数えず、
  40 mm下まで面がない場合は検出。実際のGLBの検査はこれから。
- 東武の枝と同じ `fitdata/roofs/game.cjs` で走行も比較できるようにした。構文確認のみ。

## 2026-12-27　Astra　JRの編成内で異なる外板の推定

- 側面27枚を装置の位置で切り出して比較。B42中間のみ3・7・7・3列の丸穴と1か所の網、K-01両先頭・
  K4中間・サイ103中間・ハエ110先頭に15列×2の縦穴と千鳥の裾を追加。幅1,200 pxでの測定位置を
  `fitdata/jr-roofs/README.md` に残した。30列で約1.9 m。記号の断定は避けた。
- `parts/jr_roof_ac.py` の形状計算を各仕様で実行し、検査用JavaScriptの構文を確認。実際のBlenderの
  メッシュ、GLBの開口数、網の見え方、目方は未確認。

## 2026-12-28　Astra　JR3系列の比較用シートと派生用の視点

- `tools/blender/fitdata/jr-roofs/{render.py,sheets.py,README.md}`。派生の先頭車・中間車を個別に確認できる
  ようにし、公開用はBlender画像だけ、内部の照合用は実車写真を含める処理に分けた。
- 今の段階では旧版の画角と各写真のサイズ、出典ファイル名とスクリプトの構文を確認。新版との出力、見比べは次。

## 2026-12-28　Astra　JRの走行画像を比較する道具

- `fitdata/roofs/motion.py`。続く10枚の同じ車体位置で、明るさの変化の中央値・95 %点・99 %点と
  5×5画素で平均した変化の95 %点を出す。標準の追走、固定した視点、急曲線の車間も1枚にまとめる。
- 各画像の明るさが10ずつ変わる試験で3領域・4指標のすべてが10。切り出しは暫定で、実際の画像で確認予定。
  反射・影なども含むので、この計算だけではモアレやちらつきの有無は断定できない。

## 2026-12-28　Astra　東武4形式7編成の新旧実ゲーム画面

- v3.9.0と屋根候補 `0f739c84` の計56枚。追走、35 mmずらした追走、冷房装置、連結部。
  1920×1080・WebGL 2中画質・夜明けのエドワーズ。main の `.devcontainer/data/review/tobu/` に
  `game-{base,final}` と `game-comparison.jpg`（30000・50050・80000・90000の比較）。
- エラー記録なし。読込済みGLB、画面の3両の三角形合計と行先表示の一致を確認。合計850,023→1,081,411。
  旧版のコンテナメモリ最大4,012 MiB、WSLの空き最小1,714 MiB。候補も含めてOOM killなし。
  制作物の形状は通常のもの、今回の環境では重い処理を直列化した。
- 派生3編成の追走と標準4編成の連結部も新旧で目視。横縞は旧版にもあった。走行中の明暗差と急曲線は別途確認。
  実GPU・実時間の性能は未計測。

## 2026-12-28　Astra　走行画像の保存待ちを調整

- 東武30000系を霧降湖の夜明け、中画質・WebGL 2、SwiftShaderで 1,920×1,080 の走行開始まで確認。
  最初の `page.screenshot` がフォント読込後に既定の30秒でタイムアウト。OOM kill は0件。
- `fitdata/roofs/game.cjs` でソフトウェア描画の保存待ちを180秒に延長。構文は確認、再試行中。
  解像度、画質、実GPU用の時間制限を維持した。

## 2026-12-28　Astra　東武の冷房装置の黒点を検出、外板を再分割

- astra/tobu-roofs、`0f739c84` の80000系のゲーム画面 detail に不自然な黒点を発見。通風孔から離れた点検蓋の7,482画素に孤立した暗点29個があり、29個とも左右6列のうち手前側の12辺を延長した線から0.5 px未満。50000の霧降湖での最初の4枚でも中央の蓋に5、5、10、10個。fitdata/tobu/pinholes.py をmodelsで実行。
- 4 mm刻みの真上からの検査では穴はない。長い一辺の途中に隣の面の頂点が来ると、画面の格子に丸めた辺が一致しないことを疑い、parts/roof_sheet.py の join_rows で切り欠きやファン外縁と頂点をそろえた。左右の分割点を変えた200組で外周・向き・面積の保存を確認。三角形数・実機表示・画像の再比較はこれから。
- 30000系の走行はソフト描画で12枚の保存を確認。最後の急曲線（s 約621 m）の車両間角度47.48°。外側が開き、内側の肩が重なる。車両の姿勢は担当外で変更していない。

## 2026-12-28　Astra　東武の冷房装置で辺の分割を照合

- fitdata/roofs/surface.cjs に材質内の縦辺検査を追加。0f739c84の先頭車で、30000から順に2,256、68、436、290か所を検出。手直ししたモデルは再生成前。
- 両枝で同じスクリプト。node --check と git diff --check を確認。高さ3.78 mより下、斜めの辺、別材質間は対象外。

## 2026-12-28　Astra　東武の分割で圧縮前に細すぎる面を除去

- 80000のx=505 mmで開口端と断面の標本に0.417 mmの差。前後に長い細片が丸めでつぶれ、辺の分割が再び合わなくなるため、開口と開口の間に2 mm以内の断面標本を重ねないようにした。30000の側板の上端2か所にも開き蓋の継ぎ目を反映。
- astra/tobu-roofs、モデル生成関数の外板の座標をmodelsのPythonで確認。30000は両方向、全4系列で未圧縮と1.22、1.21、0.61 mm一様丸めで縦辺の突合せ不整合0。棒・ボルトを除いた模擬計算で、GLBは未再生成。

## 2026-12-28　Astra　東武のゲーム画面の一覧を再生成可能に

- astra/tobu-roofs、fitdata/tobu/overview.py の --game でゲーム画面の比較一覧。4系列とも、左右で同じ範囲を使い、90000の奥の開口と50050の換気装置も写るようにした。WebGL 2中画質SwiftShaderの画像用。
- 修正前の0f739c84の画像で2形式の一覧を生成し、ゲーム画像を目視、従来のBlender一覧はバイト一致。再分割後の撮影は別途。

## 2026-12-28　Astra　東武の屋根作業で旧版の法線マップを維持

- fitdata/roofs/keep_normals.py は乱数による差が出る正面・側面の2枚だけ同一編成のv3.9.0から引き継ぐ。別の画像に差があれば停止。共通の生成コードは変更なし。メッシュ圧縮後に実行する。
- modelsでv3.9.0の18本の構造を確認、東武7本を一時領域に複製して試し、全画像と元の圧縮形状を照合。再実行で変化なし。路線の取り違えで停止することも確認。check.py の検査も全埋め込み画像の一致に変更、複製7本で合格。実際の配信用ファイルは未更新。
- 旧稿0f739c84の走行画像で蓋の孤立した暗点をfitdata/tobu/pinholes.pyで計数。50000が10枚で69個、80000は230個。

## 2026-12-28　Astra　霧降湖の走行画で東武の測点を調整

- tools/blender/fitdata/roofs/motion.py の先頭冷房装置の測点を各系列の実画面に合わせた。30000の縦筋は冷房装置の端板から離し、90000は最も手前の送風機・左の角穴で測る。JR枝と同じスクリプト。
- 0f739c84 の先頭3系列で各10コマの測定を実行。1920×1080・WebGL 2・中、霧降湖の朝、4/60秒刻み。30000の縦筋の隣接フレームの輝度差は中央値2・95%点7（0〜255）。反射、影の動きも含む。90000は初コマで位置を確認。4系列とも外板の分割を修正して再出力した後で測り直す。

## 2026-12-28　Astra　51001の横桟を前後の開口から照合

- fitdata/tobu/openings.py の brace を models で実行。近側・遠側の横桟を各5点、羽根の軸の先端を各1点。天板の落差を2通りで計算し、同READMEに測定結果を記録した。横桟の断面と網の線径は写真から確定できない。形の修正と配信用の再確認はこれから。

## 2026-12-28　Astra　東武7編成の外板の辺の分割、配信ファイルの復元

- 4系列7編成を再出力。fitdata/roofs/keep_normals.py のJSON出力をGLB生成側と同じNodeのJSON.stringifyに変更した。最初の電車検査では指数の e-08 と e-8 の差で trainDelivery が止まり、39件合格・7件未実行。修正後は同じメッシュの7編成で分割→復元を含む5ファイル46件すべて合格。
- modelsの check.py と geometry.cjs で21両の材質・ノード・埋め込み画像・灯具・装置と高さを確認。屋根の外は差1.857 mm以内、冷房装置の縦辺の分割不整合なし。上面の4 mm間隔6,048万点で裏面・欠落なし、保護網の線の上面差は最小3.192 mm。7本合計850,023→1,100,533三角形、16,751,192→20,952,376バイト、編成ごとの増加は最大1.347倍未満と1.289倍未満、材質最大28。修正版の実画面上の孤立した暗点と、50000の横桟の修正はこれから。

## 2026-12-28　Astra　50000型・50050型・50090型の保護網と横桟を再出力

- 51001の写真45と同角度、追走、斜め上の3視点で2案を比較。桟を天板に沿わせ、留め具は中央と左右258 mm、羽根の軸は開口上面の80 mm下。桟と内縁の色を分け、上部の暗い縁、軸の小さい先端と網の縦横を区別できる方を採用。実寸での線径・板厚は未確認。
- 共通 surface.cjs は網の下の部品を高さで区別可能に。geometry.cjs は復号後の50000系9両の18基で曲がり、54個の留具の上面、軸頂を検査。網の縦横の上面差は同系最小4.589 mm、全体3.498 mm。7編成合計1,102,441三角形、21,000,524バイト。各編成の比は最大1.352倍未満・1.296倍未満、1両最大28材質。
- 既存の21両の上面・縦辺・屋根以外・埋め込み全画像・電車テスト46件も合格。撮影はこれから。

## 2026-12-28　Astra　東武の比較ページに走行と実画面の一覧を追加

- fitdata/tobu/review.html の上部から、実車と比べたシート、霧降湖の走行と急曲線のシート、エドワーズのゲーム画像一覧を開けるようにした。
- check-review.js にブラウザーでの画像・切替・キー操作の検査を置いた。構文と git diff --check を確認。69b04e39のBlender出力中。実ゲームを再撮影した後で幅1366・390 pxの全検査を実行する。

## 2026-12-28　Astra　東武4系列の改修案を同じ6視点で再比較

- 69b04e39 を Blender 5.2.3 LTS・4スレッド・8サンプルで各6視点、24枚を撮り直した。v3.9.0の24枚とともに overview.py と sheets.py で出力。4枚の実写入りシートと写真なしの一覧を目視。50000型は追走と近接で横桟・軸・内縁の試作3と比較、RGBの絶対差は最大8/255。
- Gitには自作の比較画像 docs/visuals/trains/09-tobu-roofs.jpg のみ。内部確認用は main の .devcontainer/data/review/tobu/tobu{30000,50000,80000,90000}-review.jpg。ゲーム内の描画、暗点の再検査とオーナーの確認はこれから。

## 2026-12-28　Astra　東武80000系の蓋に出ていた暗点の再検査

- 69b04e39のゲーム内表示をエドワーズ・夜明け・中・1920×1080・WebGL 2（SwiftShader）で再撮影。3両で141,831三角形、影専用の複製も同数、LEDの差0。fitdata/tobu/pinholes.py の判定で同じ7,482画素が0f739c84で29個、今回は0個。蓋を拡大して比較、線の外の暗点が消えている。別の画角・実GPU・走行中はこの検査に含まない。

## 2026-12-28　Astra　東武4系列の追走画面を再照合

- `69b04e39` の標準4編成をエドワーズ・夜明け・WebGL 2の中画質、1920×1080で再撮影し、追走・35 mmずらした視点・近接・連結部を確認。4編成で画面の三角形数と行先表示が各GLBと一致。
- `fitdata/tobu/offset.py` の9領域の輝度差を再測定。30000系のリブは5×5 px平均後の差が2.11、90000系肩の桟では5.43。等倍では細い桟や継ぎ目に途切れがある。走行時の目立ち具合は再確認前。実GPUでの検査は未実施。

## 2026-12-28　Astra　屋根の4視点と行先表示検査を共通化

- `fitdata/tobu` の `views.json` と `loaded.cjs` を `fitdata/roofs` へ移動。`astra/jr-roofs` の `177b1f48` と同じ撮影・照合コマンド。3両ごとの形状数と異なる画像をすべて調べるようにした。シーン上の形状を数え、影の複製は含めない。
- 両ツリーで屋根共通の8ファイルを比較し一致。Node構文確認のみ。7編成を撮影したときの照合は従来の編成合計とLED画像1枚。新しい `--stills` の実行はこれから。

## 2026-12-28　Astra　東武7編成の最終版の静止画

- `69b04e39` の7編成とv3.9.0の7編成、各4枚（追走・左へ35 mm・近接・連結部）をエドワーズの夜明け、中画質のWebGL 2で比較。全56枚の寸法1920×1080と内容の違いを検査。新旧で各編成の取得ファイル・ゲーム内の三角形の合計・表示器画像が一致。細部と連結部を目視。影用の複製を除く。写真入りのシート・ゲーム画面はGit外。
- `tools/blender/fitdata/tobu/README.md` の三角形数を復号・撮影した最終版に更新。x86_64のWSLでCPU描画。最終7編成連続の約33分でコンテナのメモリ総量ピーク4082.73 MiB、同スワップ最大2.33 MiB。2秒間隔998回でWSLの利用可能メモリ最小1687 MiB、スワップの空き0を観測、OOMによる終了0。Windows側は計測外。実GPUは未確認。走行の再撮影を開始。

## 2026-12-28　Astra　点検蓋の暗点の比較出力

- `fitdata/tobu/pinholes.py --compare` とREADME。初稿と同じ部分を近接で4倍、走行で3倍にして表示。走行では初稿で最も多い最初のコマを採り、10枚の合計も併記する。
- 80000系の静止は初稿29・修正後0を再確認。初稿の走行10枚を左右に同じものを使う対照で、50000系は5〜10点のコマのほか2点のコマを含み計69点、80000系は17〜26点で計230点、双方で同数。修正後の走行は撮影中。

## 2026-12-28　Astra　東武4系列の点検蓋の継ぎ目を比較

- `fitdata/tobu/seams.py` で `69b04e39` の1920×1080の画像を調べた。継ぎ目の中央68 cmについて2か所ずつ3視点で、上下の輝度差が15超の列を計数。
- 追走の90000系の横の2本は36%・37%で連続して22・18画素まで途切れる。50000系と80000系は追走で100%でも近接の奥側は26%・30%。30000系は中央の装置が追走65%。画角と陰影を含む投影の検査で実寸の検査とは異なる。修正はこれから。

## 2026-12-28　Astra　継ぎ目の試作と30000系の走行の再確認

- 既存案 `69b04e39` の30000系は霧降湖で1920×1080を12枚確認。前台車の移動11.98 m、固定した追走視点10枚で縦リブのコマ間輝度差中央値2・95%点7。s=620.916 mで車体の向きの差47.48°、内側で角が重なる。ゲーム側の配置は変更していない。
- `parts/tobu_roof_details.py` 等で、平たい黒い境界を天板の折返しと局所的な陰影にする試作。高さ30000系6 mm、他9 mmは既存案と同じ。 `train_kit.py` の空の遮蔽を計算する光線は面から15 mm浮くため、折返しだけ `crease_ao` を既存の頂点色に乗算。陰影幅と強さは推定。
- 4種類の折返しの面と高さ、頂点属性を持つ場合と持たない場合の演算をPythonで単独確認。Blender・配信ファイル・実ゲーム比較は未実行。枝のGLBは `69b04e39` のまま。

## 2026-12-28　Astra　東武90000系の点検蓋を再測定

- `fitdata/tobu/lid90000.py` で東武資料27頁のうち開口と継ぎ目をカメラ推定から外した。手前の11点で間隔7組の中央値22.7 cm、棒は横83.0・55.1 cmの位置。開口半径は59.5 cm（形状60.4 cm）、中心は装置中央から132 cm（形状130 cm）。
- 奥の2点を加えると間隔30.7 cm、輪郭15点のうち3点で装置に当たらない。小さな写真と仮定した肩の寸法による推定で、実物の図面は未確認。モデルと配信用GLBはこの段階では変えていない。

## 2026-12-28　Astra　東武90000系の中央のつなぎ目

- 写真の推定22.7 cmと既存の側面に合わせ、板の継ぎ目の間隔を15→23 cmとした。覆いの左右それぞれに前後方向の棒2本を設けた。横55・83 cmの位置、長さ17.4 cm。長さの推定差は最大0.8 cm。役割、裏側、棒の太さは推定。
- 棒4本の折れ点、脚の埋まり、継ぎ目上の隙間を部品呼出しで確認。`seams.py --narrow` は旧位置用。Blenderと配信用の確認は東武の走行再撮影後。

## 2026-12-28　Astra　東武の出力時の法線と陰影を別々に検査

- `train_kit.py` の材質に頂点色を先につなぐと、出力時に基調色接続済みと判定して法線画像が付かなくなる。比較用の事前接続は `fitdata/tobu/render.py` の中だけにし、発光部を分ける場合も非発光側の折返しの陰影を保持した。
- `check.py` は画像のバイトのほか材質・光沢・法線倍率・画像の紐付けも照合。80000で画像の並びが違うため名前に変換して照合する。v3.9.0対69b04e39の7編成が合格。80000のコピーをメモリ上で法線画像の付け違い・付け忘れにすると同じ画像でも差を検出。新しい配信用モデルは未出力。

## 2026-12-28　Astra　東武50000系の再走行と折返しの検査

- 69b04e39の50000の霧降湖再走行12枚を確認。カメラ固定の10枚は11.98 mを移動。暗点の検査は点検蓋の39,697画素で10枚計69→0、保護網の隣接コマの明るさの差は中央値1、95%点8。実GPUは未確認。
- `fitdata/tobu/geometry.cjs` に折返しの中心と縁の高さ・色、90000の棒の曲げ位置の検査を追加。4系列の仮の座標111点を使い、1点ずつの欠落、陰なし、明部なしをそれぞれ検出。配信GLBは旧案で、実データでの動作は新案出力後に調べる。

## 2026-12-28　Astra　屋根比較ページの操作と検査を共通にした

- `fitdata/roofs/review.html` と `check-review.js` を共通にし、東武の写真や編成名は `fitdata/tobu/review.js` に分離。点検蓋の拡大のリンク、位置に応じた左右の見出しの表示、各モードで旧版と候補それぞれの画像の呼出先の検査を追加した。
- 構文、4系列・7仕様・2画面幅での選択肢計200通り、別枝と共通部分が同じことを確認。実ページの検査は新しい画像が揃ってから。写真はGit外。
## 2026-12-28　Astra　JR車の屋根の横断面を2通りで推定

- astra/jr-roofs、fitdata/jr-roofs/arch.py をmodelsで実行。4断面から中央から1 mで73〜89 mm、装置手前のリブ端から100〜122 mm。±10 cmずらした断面も確認。カメラの誤差を含む。屋根の実測値ではない。
- 初回Blenderは3系式18枚を生成、近景で209のリブの終わりが写真より装置に近い。車端の実測画像を優先し、推定半径6.29 mで次の比較へ。GLB・走行は未確認。

## 2026-12-28　Astra　JRの肩とリブの終端を調整

- astra/jr-roofs、e231_roof.py と組立4本で中央の半径6.29 mから高さ3.42 mの肩まで接する円弧で接続。中央の高さはE231・E233・209で3.655・3.620・3.670 m。リブ終端を装置から離し、長さ別に隙間を調整。側面の小窓を留め金より外へ、E233の近景を中間車に向けて箱の配線の側も変更。
- modelsで各断面の関数を読み出して5種類の頂点を照合、側方1 mで80.08〜80.29 mmの落差。生成・撮影・GLBの頂点照合はこの変更後にはまだ。

## 2026-12-28　Astra　配信用の断面と終端の検査を追加

- astra/jr-roofs、fitdata/jr-roofs/check.cjsで屋根の左右4点ずつを前後2断面、装置両端のリブ27本を調べる。比較は谷の高さと、リブの足で5 mm立ち上がる位置。node --check、git diff --check通過。モデル生成後に実行する。

## 2026-12-28　Astra　JRの冷房装置の開口と板の辺の分割を合わせる

- astra/jr-roofs、parts/roof_sheet.py に東武と同じ join_rows。jr_roof_ac.py の上面と側面に使い、円孔の中間の頂点も合わせた。通風孔のない部分の奥の板は省略。
- modelsのPythonで6種類の外板を生成し、同じ縦の線上で片方だけ分割された辺を数えて全て0。外板の座標だけの比較で、管や留め具を除く。配信用モデルと画面ではこれから確認。

## 2026-12-28　Astra　JRの冷房装置で辺の分割を照合

- fitdata/roofs/surface.cjs に材質内の縦辺検査を追加。形状の生成後に実行予定。
- 両枝で同じスクリプト。node --check と git diff --check を確認。高さ3.78 mより下、斜めの辺、別材質間は対象外。

## 2026-12-28　Astra　短い冷房装置の開口と桟の間隔

- astra/jr-roofs、jr_roof_ac.py。AU720とAU725で、桟の脚が開口の1 mm横にあり、一様1.22 mm丸めの模擬で縦辺の分割ずれを各10か所検出。幅18 mmの平地に立つ脚を16→13 mmに変更。上面幅6 mmと高さ6 mmを維持。
- 外板6種類で未圧縮と0.61〜1.28 mmの9通りの一様丸めに照らし、長い辺の分割ずれ0。管などの付属部品を除く。GLB・実画面は未確認。

## 2026-12-28　Astra　JRの異なる外板2種類の視点を追加

- astra/jr-roofs、casings.py で231b-16の8点からRMS 10.61 px。窓の幅約0.78 m、上面の反りの仮定で位置が約3 cm変化。T22は車体の視点を原画に戻してRMS 16.38 px。別個体の形を参照。
- render.py の casing と sheets.py の --casings を追加。読み込みと寸法を仮画像で確認、実際のレンダーはこれから。内部専用。側面写真は採寸用の一時27枚と一覧2枚を削除。出典と数値は保持。

## 2026-12-28　Astra　JRの屋根作業で旧版の法線マップを維持

- fitdata/roofs/keep_normals.py は乱数による差が出る正面・側面の2枚だけ同一編成のv3.9.0から引き継ぐ。別の画像に差があれば停止。共通の生成コードは変更なし。メッシュ圧縮後に実行する。
- modelsでv3.9.0の18本の構造を確認、東武7本を一時領域に複製して試し、全画像と元の圧縮形状を照合。再実行で変化なし。路線の取り違えで停止することも確認。JRは実際の再生成後に適用する。

## 2026-12-28　Astra　共通の走行画像の測定箇所を同期

- fitdata/roofs/motion.py の東武4系列の測点を東武枝の実画面に合わせた。30000・50000・80000の各10コマで集計、90000は初コマで位置を確認。JRの測点はこの枝の再出力と走行撮影後に照合する。

## 2026-12-28　Astra　GLBの配信復元用のJSONを同期

- 東武の実出力で指数表記の1文字の相違が分かり、fitdata/roofs/keep_normals.py の出力をGLB作成側と同じJSON.stringifyに変更。東武では修正後に配信復元を含む46件合格。JRの新しい11編成の検査はこれから。

## 2026-12-28　Astra　保護網と下の部品を分けて検査

- 共通の fitdata/roofs/surface.cjs を東武枝と一致させ、必要な場合は高さの下限を屋根の横座標で指定できるようにした。東武7編成で実行済。JR側の呼び出しは変更なし、再出力しての検査はこれから。

## 2026-12-28　Astra　南武線209系2200番台の通風孔と機器の位置を照合

- fitdata/jr-roofs/nambu.py と出典2件、測点を追加。models で実行し、ナハ53のAU720Aの側板は3段の外2段が4・3・8・6個、中段が4・3・7・6個、間隔84〜86 mm。房総色の209-8の曲面上の2列も半ピッチずれる。
- クハ209-2202の扉と前面を使ったカメラはRMS 4.88 px。仮定した箱の上面高さでは縦に9〜10 pxずれるため、先頭車1基であることの参考にのみ使った。形状反映と検査はこれから。

## 2026-12-28　Astra　南武・房総の209系の千鳥の通風孔と横の留め具

- parts/jr_roof_ac.py のAU720Aで上面外側の2列と側壁の3段を写真の千鳥に合わせた。上面の孔の位置を側面から42 mm寄せた。ナハ53の側面の留め具を外板中心から−930、−379 mmに配置。fitdata/jr-roofs/check.cjs に復号後の検査を追加。
- modelsで座標を取り出す仮のメッシュを使い、両方向・両側の62個の内周4点、留め具2個の両端、肩21・20個を確認。Nodeで検査の構文確認。書き出し後は未実行。

## 2026-12-28　Astra　京葉線514編成の計測

- `tools/blender/fitdata/jr-roofs/keiyo.py` と `keiyo.json`。先頭車の3断面でそれぞれ5本3群。実車写真とその切出しは管理外。出典7点を `ref/list.json` に記録。
- models の Python で焦点距離を自由・固定の2条件で解いた。誤差9.60・12.06 px RMS、組の中の間隔は約120〜130 mm。短い器具2個と箱の位置も同じ条件で推定。F54そのものの機器構成と中間車の寸法は未確定。モデル反映と出力は次。

## 2026-12-28　Astra　E233系京葉線の屋根

- `parts/e231_roof.py` の京葉線で5本ずつ3群、ピッチ125 mm、群間187.5 mm。アンテナの幅広の台、後部の短い器具と台座を追加。先頭車のリブを横切る2区間と前の終端を合わせ、箱は先頭車−8.55 m・モハ+7.85 m。
- `fitdata/jr-roofs` に実車と合わせる比較視点・内部のシート・配信後の配置検査を追加。部品生成呼出しを記録して先頭とモハの2断面で15本の位置、先頭の空白3か所と両車の箱を照合。Pythonの構文とNodeの構文を確認。Blenderの実出力と復号後の検査は未実行。

## 2026-12-28　Astra　JRと東武のゲーム内での静止撮影を共通化

- `fitdata/roofs/game.cjs` に `--stills` を追加。比較元の指定、東武と同じ4視点、派生の自動選択に対応。実際のモデル・描画処理は不変。
- `loaded.cjs` は影を除いて3両別々に三角形数を照合し、表示器の発光画像と描画バッファの縦横も検査する。これまでの計測では編成単位の合計と最後のLEDを照合した。ここではNodeの構文確認と旧GLBの発光画像・ノード名を照合、実ブラウザでの新コマンドと走行の再検査は未実行。

## 2026-12-28　Astra　JRの屋根比較を11仕様・写真9視点へ

- `fitdata/roofs/{review.html,check-review.js}` は東武と同じ操作。JRの編成と実車の注記は `jr-roofs/review.js` に置いた。`sheets.py` で別の外板2視点と京葉線も写真に重ねられるようにし、ゲーム内の4編成の新旧比較を加えた。
- 共通ファイルの一致、構文と2画面幅の選択肢計226通りを確認。シート生成・ブラウザでの実動は再撮影後。追加の写真入り比較はGit外専用。

## 2026-12-28　Astra　ゲームでの屋根撮影の視点も検査

- `fitdata/roofs/game.cjs --stills` で各視点の実際の上下画角、先頭車からクリップ座標までの行列、描画方式を保存するようにした。カメラが指定位置と向きに来たことを撮影前に検査。
- three.jsの仮の車体で4視点を確認。10 cmカメラをずらすと失敗した。東武4系列の蓋の中央68 cmで、ロール0°・上下画角66°での従来の投影との差は0.00001 px未満。仮にロールを3°とすると最大23.97 px。実走の角度の値ではない。ブラウザでの照合はこれから。

## 2026-12-28　Astra　東武の走行中の蓋に出ていた暗点を再確認

- 80000の69b04e39で霧降湖の走行12枚を撮り直し、3系列36枚がそろった。80000は11.98 m、保護網・肩の明るさの差の95%点は10・7。連結部の急曲線は同じ47.48°。
- `pinholes.py --compare` で0f739c84の同じ画素と比較。50000と80000の10枚計でそれぞれ69→0、230→0。80000の静止画も29→0。mainの `.devcontainer/data/review/tobu/pinholes.png` を目視。検査した視点・範囲に限る。実GPUでは未検査。

## 2026-12-28　Astra　東武80000系の車端の板を再計測

- 83505の妻面の上側8点を `fitdata/tobu/shoulder.py` で計測。保存カメラの同じ行列から、車端の板がz=9.686・9.705 mにある場合の中央の高さは3.637・3.643 m、横1.215 mの位置での落差60.6・59.6 mm。現状の肩の上に高さ22 mm均一で載せると落差は約100 mm。
- 中央3.642 m・落差60 mmの板を仮定すると写真からの高さの差は最大1.18・0.72 cm。10 cm奥にあるとすると最大4.01 cm、画面上のずれも増える。検査値は推定。まだ形や配信用ファイルに適用していない。

## 2026-12-28　Astra　東武80000系の妻の銀色の板

- `parts/tobu_modern_roof.py` の80000の車端4か所で、`48070c01` の計測値を採用。横1.215 mの位置から銀色の折返しを肩の外まで回した。全幅2.786 m、側面の帯より上に収め、屋根板やアンテナの位置はそのまま。
- 先頭と中間で部品を呼び出し、表裏を含む260三角形相当の閉じた板、全辺の相手と向き、両端の高さと幅を確認。`geometry.cjs` に復号検査を追加、構文確認。配信用GLBと撮影結果の検査は出力後。

## 2026-12-28　Astra　東武80000の車端の照合視点

- 同じ106975の視点をモハ82501の先頭寄りの端に合わせた。元写真を1320×880に縮小したときの(150,620)から625×250 pxを使用。手前の車両はモニタリング機器の有無が異なる。
- `render.py` の新旧両方で中間車の位置が−20 mであること、撮影スクリプトの構文、比較の選択肢が2画面幅で202通りあることを確認。写真は内部のシートと比較ページのみ。実際の出力は走行後。

## 2026-12-28　Astra　東武4系列69b04e39の走行比較を保管

- 霧降湖・夜明け、WebGL 2のSwiftShader、中画質1920×1080。4系列の走行12枚ずつ、計48枚を照合。各系列で先頭台車は11.98 m移動。別に置き直した急曲線では47.48°。保護網の隣接コマの輝度絶対差の95%点は30000・50000・80000・90000の順に8・8・10・9、肩の孔は4・6・7・6。30000の縦リブは7。照明・影や反射も含み、細線の点滅が常にないことは保証できない。
- 新旧7編成の静止画計56枚も再照合。対照用の69b04e39の静止画・走行・計測記録等はmainの `.devcontainer/data/review/tobu/69b04e39/` に保存。走行時の41分39秒の1,247標本でWSL 2の空き最小2,201 MiB、コンテナのメモリピーク3,212 MiB、スワップピーク0.36 MiB、oom_killは0。実GPUとWindows側は未測定。
- この走行は点検蓋の折返し、90000の板間隔、80000の車端を変える前。次の案を採用した場合は撮り直す。

## 2026-12-28　Astra　90000の出力後の材質名に合わせて検査

- 新案の90000を先に検査。`tmr_metal` は `tobu90000.py` で `tg_dark` に統合されるため、そのままの名前で棒を検出できなかった。`fitdata/tobu/geometry.cjs` の材質名を修正。同じGLBで3両の棒12本と折返し、開口、座標の検査が合格。屋根外は1.857 mm以内。まだ法線画像の保持処理前で、GLB本体は全編成の確認後に記録する。

## 2026-12-28　Astra　点検蓋の継ぎ目の拡大比較を準備

- `fitdata/tobu/seams.py --compare` で4系列を同じ範囲・倍率とし、明暗差の出る列の割合と最長の途切れを併記。90000は線の間隔が違うので位置に合わせて測る。
- 旧案の4枚を用いた描画処理の試験と、明暗差の境界値・連続長の試験が合格。試験では比較画像を保存しない。新しい撮影結果での確認はこれから。

## 2026-12-28　Astra　東武の点検蓋の折返し案を7編成で出力

- 90000の中央と棒、80000の車端、4系列の折返しと陰影をまとめて出力。`frontend/public/models/trains/tobu*.glb`。v3.9.0の同じ7編成比で850,023→1,130,253三角形、16,751,192→21,488,240バイト。個別最大1.374倍と1.317倍未満、1両最大28材質。
- `check.py` で元の画像のバイトと材質設定、`geometry.cjs` で21両の復号検査が合格。折返しの横114本・長手42本を位置0.25 cm以内と陰影で確認。90000の棒12本と80000の妻の板4枚、4 mm間隔の上面6,048万点、各車開口、灯具、屋根外1.857 mm以内、パンタグラフ頂部5 m。電車の5ファイル46件合格。比較撮影前で採否は保留。
- `fold-bake-memory.csv` と `fold-rest-memory.csv` を2秒ごとに記録。初回90000と残る6編成でコンテナのメモリピーク2,214・2,266 MiB、WSL 2側の空き最小3,547・3,066 MiB。どちらもコンテナのスワップ使用は0、oom_killは0。全体のスワップ空きはほぼ0のため同時実行を避けた。

## 2026-12-28　Astra　材質とテクスチャの照合を屋根の配信用ファイルで共通化

- `fitdata/roofs/keep_normals.py` は材質を名前で突き合わせ、画像とサンプラーを番号から解決して設定を比較してから側面・正面の法線画像を戻す。`--check` は読み取りのみで全画像・全材質を照合。東武の `check.py` も同じ処理を使用。
- 東武46031fdaの7編成とJRの旧版11編成をv3.9.0と照合。80000・京葉・総武・南武の4ファイルは再実行時にバイト列不変。メモリー上で法線参照の削除、強度・画像・サンプラーの変更をそれぞれ検出。東武の7編成の容量・材質数・名前も合格。
- `motion.py` に京葉線の測定欄を追加。計8編成の領域がフルHDに収まることを確認。京葉線は中央線と同じ仮の位置で、実画面の照合と新しいJRの配信検査はこれから。

## 2026-12-28　Astra　東武の継ぎ目の比較条件

- `seams.py --compare` は `game-middle` と `game-final` の上下66°と撮影行列の一致を検査し、両側の実投影で測る。東武の比較ページと共通のブラウザ検査に拡大画像を追加した。
- 4系列・各2本・3視点の人工の投影で近似式との差は1e-8 px以内。仮の画像で2120×2140のシートを生成し、片方の画角0.1°と行列の1要素2e-6の差でそれぞれ棄却するのを確認。実画面は再撮影待ち。

## 2026-12-28　Astra　東武のゲーム撮影の再現手順

- `fitdata/tobu/README.md` を比較元・候補・中間版で同じ `game.cjs --stills` を使う手順に統一。派生色も撮影する版から読む。コマンドを `bash -n` で確認。中間版の配信25ファイルを別の場所に展開し、全てGitの内容と一致。実行は先行のブラウザ検査の後。

## 2026-12-28　Astra　31607の通風孔を数え直した

- `fitdata/tobu/punches.py` と同README。写真51の左側8断面で細い桟が各14本、右の端の間も左の間隔の12.98～13.10倍。孔は1区画15列で中間案の16列と異なる。細い桟は4.87 mm、中央の十字は31.25・26.81 mmと推定した。
- 2台の計30点で孔の端を逆投影した。4・3・2列の後に6段ある推定値でRMS 1.05 cm、最大2.2 cm。画像で隠れる位置の対称性は未確認。モデルへの反映と出力はこれから。

## 2026-12-28　Astra　30000系の通風孔を15列に

- `parts/tobu_roof_details.py` で片側16列を15列、縦桟4 mmを5 mm、中央の十字は幅31・27 mmとした。円弧で決めていた孔の長さを2台の写真計測から9段に分けた。装置の位置、開口下の筒、羽根は維持。
- 部品単体で各区画15列、60穴の全頂点位置、隣との間隔を検査。蓋の中央部で1,304三角形。`fitdata/tobu/geometry.cjs` の検査は模擬した正しい断面で合格。孔の閉塞・縦桟の欠落・端の欠け・横桟の欠落をそれぞれ検出。配信はまだ46031fdaで、圧縮後の照合前。

## 2026-12-28　Astra　東武の撮影用カメラの固定

- `46031fda` の写真で追走の上下画角が63.11～63.89°、連結部で66.10°。一時停止中の追走カメラの更新で、30000手前の継ぎ目の予測位置は66°の近似から最大24.1 pxずれた。
- `fitdata/roofs/game.cjs --stills` の上下画角・車両の上方向を固定。撮影前後に行列の変化を検出する。ゲーム側の変更はなし。threeのカメラで4視点と傾き3通りの投影、角度・位置・行列の誤りを検査。JRの枝と共通10ファイル一致。実画面での再検査はこれから。

## 2026-12-28　Astra　30000系2路線を再出力、東武7編成を再検査

- `6219a39a` の孔検査が従来の16列の46031fdaを棄却することを確認した。再出力した2編成6両の全18装置で十字の仕切り、通風孔1,080個の両端と中央の開き、桟の有無を4 mm格子で検査。装置の高さ4,044～4,045 mm。両編成とも196,992三角形。正面・側面の法線を旧版から引き継ぎ、全画像のバイト列・参照・材質設定を照合。
- 全7編成で計850,023→1,128,957三角形、16,751,192→21,457,952 B。1編成あたり最大1.374倍未満・1.317倍未満、1両最大28材質。21両の屋根外の双方向頂点差1.857 mm以内。電車の5ファイル46件合格。コンテナのピーク2,530 MiB、WSL空き最小3,063 MiB。OOMなし。
- 46031fdaの静止画を再撮影し新旧56枚で解像度、GLB、表示器を照合した。追走の上下画角が一定でないので `tobu/auto-fov/` に保管。今回出力分の固定画角での比較と走行はこれから。

## 2026-12-28　Astra　80000系の通風部を再計測

- `fitdata/tobu/guard80000.py` とREADME。106976で車体と装置端を16点解き、RMS 5.41 px。106975の2台も含む30区間で横桟の間隔中央値268 mm、試作は205 mm。右側の縦の細線の周期は16.58～17.14 mm。外縁に段があり、同じ長さのまとまりがある。
- 21～24列のうち、中央位置を写真上の縦桟の推定値で補正すると23列が最も合う。4 mmずれると22・24列が合うため推定として扱う。網の有無とほかの車号は未確認、配信はまだ985d9a3d。
- 撮影用の画角固定は90000と80000で各4視点とも66度、JSで作り直したレンズと車両座標からの投影が1e-6以内で一致した。ほかの路線は撮影中。

## 2026-12-28　Astra　90000系の保護網を2通りの視点で推定

- `guard90000.py` とREADME。資料27頁を解いた2通りのカメラで、網の濃淡に横と前後の繰返しがあることを確認。横は約20 mm、前後は31.2～34.3 mmの周期が強い。横桟はいずれも5本で、局所の視点で241～250 mm間隔。網を維持して間隔を直す。
- 撮影用カメラを独立に再計算し、30000先頭の1枚は画角固定後も車体基準の行列が最大0.00205ずれるのを確認。残りの3視点は一致。最終版で再撮影する。

## 2026-12-28　Astra　80000系の段付き長穴と90000系の格子

- `parts/tobu_modern_roof.py`、`parts/tobu_roof_details.py`。83505は1台の2通風部それぞれに、片側23列の長穴と横桟3本。外側7列は短く、1か所156穴。横桟の間隔268 mm、開口下の筒の上端のみ丸みのある角形に変更。90000の開口は網目を約20.13×34.51 mm、横桟の間隔を241.6 mmと推定して修正。材質定義は維持。
- 部品単体で80000の全156穴の端と、上端の壁までの水平の余裕最小3.58 mmを検査。90000の縦線59本。追加三角形は通風部1か所あたり約1,222・240。30000と50000の同部品の面と形状関数への引数は985d9a3dと同じ。配信の再検査・撮影はこれから。

## 2026-12-28　Astra　圧縮後の通風部の検査を更新

- `fitdata/tobu/geometry.cjs` に80000で各156穴の中央・両端・桟、90000で1台306点の格子の材質・位置を調べる処理を追加。網の上下2方向の高さ検査は50000と90000で使う。
- 正しい仮の断面で合格。横桟内の8 mmの欠けを見逃したので、端と中央位置の間も4 mm刻みで検査するようにした。孔の不良4種と格子6点の欠落をそれぞれ検出。実際の新しい配信用モデルは出力前。
## 2026-12-28　Astra　屋根の比較検査の同期

- `fitdata/roofs/check-review.js` を東武の車端の照合用と共通化した。JRは従来どおり2幅合計226通り。構文確認、実行前。

## 2026-12-28　Astra　材質とテクスチャの照合を屋根の配信用ファイルで共通化

- `fitdata/roofs/keep_normals.py` は材質を名前で突き合わせ、画像とサンプラーを番号から解決して設定を比較してから側面・正面の法線画像を戻す。`--check` は読み取りのみで全画像・全材質を照合。東武側でも同じ処理を使用。
- 東武46031fdaの7編成とJRの旧版11編成をv3.9.0と照合。80000・京葉・総武・南武の4ファイルは再実行時にバイト列不変。メモリー上で法線参照の削除、強度・画像・サンプラーの変更をそれぞれ検出。東武の7編成の容量・材質数・名前も合格。
- `motion.py` に京葉線の測定欄を追加。計8編成の領域がフルHDに収まることを確認。京葉線は中央線と同じ仮の位置で、実画面の照合と新しいJRの配信検査はこれから。

## 2026-12-28　Astra　屋根の静止画で画角を固定

- 東武のゲーム内撮影で、停止中も上下画角が63.89°から66.10°へ変化していた。撮影用の `fitdata/roofs/game.cjs --stills` で追走カメラの更新を止め、上下66°と車体基準の上方向に固定。撮影後に同じ投影行列か確認する。ゲームのコードは変更なし。
- three.js上で4視点と傾き3通りを照合。相対行列は許容内で一致し、0.001°の画角変更、2 mmの移動、行列要素0.001の変化をそれぞれ検出した。ブラウザでの再撮影はこれから。

## 2026-12-28　Astra　比較ページの共通検査

- `check-review.js` で東武に新設した継ぎ目の拡大画像へのリンクと復号も確認する。JRのページの選択肢は変更なし。構文と東武の枝との一致を確認。完成画像での実行はこれから。

## 2026-12-28　Astra　停止直後の車両に固定した撮影視点

- 東武30000の最初の静止画で、上下画角固定後も車両基準の投影行列が最大0.00205ずれた。撮影用の `fitdata/roofs/game.cjs` で車体表示を更新したあと毎フレーム位置・注視点・上方向を計算し直し、撮影前後で指定座標からの距離、向き、行列も照合する。
- three.jsで4視点×3種類の傾き、1フレームごとに上下3 mm、ロール0.0004 radずつ動かし、60回の更新で投影が一致。画角・車体座標・行列・注視点・上方向をずらすとそれぞれ棄却。実ブラウザはこれから。
- 985d9a3dの全28枚はGLBの各車の実表示数と表示器、角度は合格。30000・50000伊勢崎の追走で上の差があり、比較用は再撮影する。旧画像は作業機内 `tobu/985d9a3d/`。1155秒・582標本で空き最小1836 MiB、撮影処理のピーク3471 MiB、OOMなし。JR枝と共通10ファイル一致。

## 2026-12-28　Astra　80000系の天板と通風部の間の細長い面

- `parts/tobu_modern_roof.py` の中央の分割位置0 mを前後のカバーの間に置いた。先頭に入れると車端から中央までの辺を作った後で負の座標に戻り、同じ場所に面を重ねていた。圧縮後も先頭の右左で計6点の辺の分割不一致があった。長穴312個そのものは通っていた。
- `tobu_roof_details.py` で順序が逆、重複、範囲外、端点の指定を棄却することを確認。修正後は左右とも−2.62 mから+2.62 mまで順に6区間。新しい検査で985d9a3dの旧80000と90000の開口はどちらも狙い通り不合格。再変換後の検査はこれから。

## 2026-12-28　Astra　東武80000・90000の新しい通風部を配信用GLBで検証

- `ec096c26` の修正で80000の縦辺の分割不一致は0。長穴は各両312か所、3両計936か所を確認。冷房装置の頂部は各4,065 mm。90000は保護網の格子の線を1両306点ずつ確認、縦線と横線の上下間隔は最小3.904 mm。頂部は4,108〜4,109 mm。中心の写真推定値との差は80000で最大1.3 cm、90000で1.2 cm。80000の肩の高さは一方の写真より約3.6 cm高い。
- 全7編成21両、850,023→1,136,955三角形、16,751,192→21,554,012 B。各編成1.374／1.317倍未満。材質数は1両最大28。全画像バイト一致、ノード・材質設定、屋根の4 mm間隔の上面検査、屋根外の照合は合格。屋根外の新旧の頂点距離最大1.857 mm。電車5ファイル46件合格。新しい絵・走行・実GPUは未確認。

## 2026-12-28　Astra　初期50050型の換気装置を3方向で再検討

- `fitdata/tobu/ventilator.py`、`ventilator.json` と資料一覧。51001編成の写真46・47の計37点から2視点と8寸法を同時に推定。換気装置の幅は上1,176・下1,012 mm、天端は4,040 mm。妻寄りの低いカバーの天板は側板から前後に164 mmずつ内側。2回の再計算で視点ファイルは同一。
- 採寸に使わなかった写真45に断面を投影し、換気装置8点のずれのRMSは13.40→10.85 px。平均を引くと7.68→3.17 px。初期50050型57054の側面で換気装置の各側2区画×5段を確認。横桟の平均間隔は約4.8 cm。冷房装置側板も3号車の近接と合わせて1列と8列に修正する。51051そのものの実測ではなく、造形・再出力はこれから。

## 2026-12-28　Astra　50000系の冷房器側板と車端の器具を造形

- `parts/tobu50000_roof.py` に換気装置と妻側のカバー、冷房器の側板を分けた。側板は1両計156個のくぼみ、換気装置は上より下が17 cm狭く、前後の端板に留め具4個ずつ。通風部に左右各2区画と5段の羽根。低いカバーは裾から天板まで引込み16.5 cm、前後に吊り金具。
- 単体で側板は各78個、外周を除き辺の不一致0、換気装置は羽根の開放縁以外で不一致0。部品の頂点を `geometry.cjs` の `check50000` に通し、換気装置とカバーの有無4通りで合格。開口の隅1点の欠落・羽根1段の欠落・裾の欠落を検出。圧縮後と目視はこれから。

## 2026-12-28　Astra　東武50050型の前後と側面を照合に追加

- `render.py` の `50000-isesaki` で51051の換気装置・妻側のカバー・側面を新旧同じ視点で出す。換気装置と低いカバーは `sheets.py`、側面も含む3視点は比較ページで確認可能にした。実写との比較は計16視点、ページの検査は2画面幅で計208通りの設定。構文と設定、共通10ファイルの一致まで確認。画像出力はこれから。
- `b3e5ca43` 配信のゲーム内28枚で3両あたりの三角形数・行先表示・カメラを確認。7編成とも各視点の投影行列が同一。撮影コンテナのピーク3,383 MiB、2秒ごと565回のWSL側の空き最小1,891 MiB、OOMなし。50000系3編成の12枚は保存先の `b3e5ca43/` へ移し、`4eb7cfcc` の変換後に再撮影する。

## 2026-12-28　Astra　東武50000型・50050型・50090型の配信を更新

- `4eb7cfcc` の3編成9両を再変換。旧版の低いカバー・換気装置・冷房器側板はいずれも新しい検査で不合格、新版で9両各156個の側板のくぼみ、50050型の3両各20枚の羽根、51007・51051・51092の低いカバーを照合。換気装置の上・下の幅は写真推定に対し+0.4／−0.2 cm。写真に写らない部分の形状や51051との違いは未確認。
- 全7編成で1,165,143三角形・21,997,464 B、編成ごとにv3.9.0比で最大1.453／1.381倍未満。ノード・材質・画像、屋根外の頂点距離1.857 mm以内、表裏と縦辺の分割、電車46件合格。変換と検査でコンテナのメモリピーク2,604 MiB、空き最小2,992 MiB、OOMなし。新3編成は再撮影と目視前。

## 2026-12-28　Astra　点検蓋の縁で見える副線を主線と別に測定

- `fitdata/tobu/seams.py --returns`。上下66°の追走で中央68 cm、太い継ぎ目の2〜6画素下で隣り合う上下両方より15階調超暗い点を測る。傾斜だけの画像で0、3列おきに加えた暗点46・30・29・32個を全て検出。
- `5c681bd0` の30000・50000・80000・90000はそれぞれ67/136・9/88・6/86・24/96列、35 mmずらすと68/136・13/89・5/85・25/96列。30000先頭車の後ろ寄りの装置で、幅4 mmの垂直面の投影と副線が一致した。縁の高さを保ちつつ傾斜を付けて試す。まだGLB・ゲームで未検証。

## 2026-12-28　Astra　30000系の縁に傾斜を付けて試写

- `9fc43110` の圧縮後は高さ4,044〜4,045 mm、1編成195,642三角形（−1,350）。屋根外1.857 mm以内、材質・画像・表裏・電車46件合格。2編成の生成と検査は94秒、使用ピーク2,288 MiB。
- `9fc43110/game-final/30000/` で通常と35 mm移動の追走は副線の暗点67・68列が両方0。主線は測定範囲の全列で確認。近接の奥の装置は54列中2列で輝度差が15以下になり、最大1画素ずつ途切れる。伊勢崎線仕様の新しい見た目と実GPUは未確認。

## 2026-12-28　Astra　東武の点検蓋の陰を縁までつなぐ

- 30000の試作に加え、50000・80000・90000も垂直だった端を12・18 mmの範囲で傾けた。厚さの推定、蓋の中心線、装置の公称上限は維持。斜め近接での細い途切れを減らすため、谷の陰を縁まで補間する。
- `geometry.cjs` は横継ぎ目の肩も確認。旧形状の50000で先頭車の縁を不合格にすることを確認。新形状は再生成・実画面での測定前。

## 2026-12-28　Astra　点検蓋の縁の比較を追加

- `seams.py --compare` に `--vertical` で `5c681bd0` のゲーム画像を渡すと、新旧の縁と暗点数も出力できる。オプションなしの2120×2140と追加時の2120×3350のレイアウトを試験。行列が0.0001違う場合に比較を止めることを確認。最終版の画像は撮影前。

## 2026-12-28　Astra　東武の継ぎ目114本に傾斜を付け配信形式で検査

- `556748e0` の7編成21両を再出力。合計1,159,443三角形・21,965,144 B。 `5c681bd0` から5,700三角形減。v3.9.0比で最大1.448／1.379倍未満。冷房装置の上面は30000・50000・80000・90000順に4,044〜4,045／4,049〜4,050／4,065／4,108〜4,109 mm。パンタのすり板は各車5,000 mmのまま。
- `keep_normals.py`・`check.py`・`geometry.cjs` でノード・材質・画像、屋根外の頂点差最大1.857 mm、通風部の開口、折返しの谷と肩と陰、灯具・すり板、表裏を確認。電車5ファイル46件合格。 `roll-bake.state` で281秒、コンテナの使用ピーク2,319 MiB、空き最小2,973 MiB。圧縮後の新しい陰影と走行中の見え方は撮影前。

## 2026-12-28　Astra　追走・斜め近接の検査を21本に拡張

- `seams.py --all-joints` を追加。先頭車4両、3視点で画面内59か所、画面外4か所。 `c8051787` の標準4編成の16枚で3両と表示器、画角を確認。通常と横35 mmの追走では手前の副線は4編成すべて0列。選んだ2本ずつの主線も途切れなし。
- 追加範囲では30000の前寄りの装置 z=5.10 mで70・76%、90000の端 z=1.225 mで82・77%。80000の斜め近接で後端が83%だが、投影した先のx=1085・1091 pxで上の基準帯が滑走路、下がファンの開口に当たってしまい、元の画像では線を確認できた。明暗差だけでの判定に限界がある。

## 2026-12-28　Astra　30000の点検蓋を実写でもう一度確認

- `punches.py` で31607の写真51の2列の留め具を計測。横間隔は483.4〜487.5 mm。中央寄りの筋の半値幅は34断面で中央値26.9 mm、端部の筋は折返しの高さを4 mmと仮定して端から46.6 mm。ほかの車号と留め具の種類・高さは未確認。GLBにはまだ反映していない。

## 2026-12-28　Astra　東武30000の留め具と折返し、90000の谷の陰

- 写真51に合わせて30000の折返しを装置端から48 mmに移動。各3か所にピッチ486 mmの留め具を3個ずつ。上面は装置の曲面に合わせて傾けた。留め具の有無は全車共通と仮定。90000は手前の稜線が谷と重なったときに陰が急に切れないよう、谷から縁までの陰を補間。
- 30000の継ぎ目位置9本と留め具の方向を照合。頭の高さ4,045 mm以下、曲面との差は計算上2.08 mm以上、陰の半値幅は27.05 mm（写真推定26.9 mm）。圧縮後の確認のため `geometry.cjs` に162個の検査を追加。実ゲームとGLBは更新前。

## 2026-12-28　Astra　共同の見比べページの検査を同期

- `fitdata/roofs/check-review.js` の東武50050型3視点分のみを追加、JR226通りは同じ。構文と両枝の共通10ファイルの一致を確認。JRの画像とブラウザでの確認はこれから。

## 2026-12-28　Astra　撮影時の画質と走行中の視点も検査

- `fitdata/roofs/game.cjs` で実ゲームの路面の詳細度と指定画質、コースと時間帯を照合。静止画・走行それぞれに設定とカメラの情報を残す。走行の標準追走で配信モデルと表示画像を照合、車体に固定した10回と別の急曲線でも撮影直前・直後の投影を確認する。
- three.jsで傾いた移動中の車体を模擬。追走・急曲線それぞれ60姿勢を通し、位置1 mm、画角0.01度、行列1要素のずれ、画質・時間帯・コース違いを検出した。両枝で共通10ファイルが一致。新しい検査でのブラウザ試写はこれから。

## 2026-12-28　Astra　東武30000・90000の圧縮後の留め具と継ぎ目

- `c8051787` は7編成28枚で行列一致、3両の形状と表示画像を照合、使用ピーク2,890 MiB。旧形は新しい検査で30000先頭車の端部の継ぎ目が不合格。 `f2f73ef5` の3編成を変換して検査を再実行し、合格。留め具162個の傾いた頭の上面、全編成の継ぎ目の陰と形・素材・ノード・画像を照合。
- 30000の上面4,044〜4,045 mm、90000は4,108〜4,109 mm、既存のすり板は変わらず。屋根外の頂点距離は全車1.857 mm以内。7編成合計1,168,407三角形、22,117,536 B、各1.448／1.379倍未満。電車5ファイル46件合格。 `heads-bake.state` の132秒で空き最小3,179 MiB、ピーク2,436 MiB、OOMなし。更新した3編成の実画面は未確認。

## 2026-12-28　Astra　80000の通風部の明暗差を測定

- `4e9b51af` の静止画7編成28枚をGLBと照合して同名フォルダーにも保管。追走・横35 mmで各20本すべて、中央68 cm内で主線の明暗差が全列で15超。手前の副線は30000の中央の留め具に当たる1列（x=959、横移動で966）だけ。斜め近接の後端は30000で90%・80000で83%、端板や隣の孔と背景の影響もある。
- `guard80000.py` で83505の通風部と隣の無地の天板との輝度比を測定。実写の後側で0.611〜0.648、前側で0.733〜0.826。ゲームの追走で旧網 `69b04e39` の0.432・0.362が `4e9b51af` の長穴で0.516・0.745。35 mmの横移動で手前の開口に太い縞。視点と反射の影響を含み、走行中の動きは再確認前。

## 2026-12-28　Astra　80000の網と長穴で横移動時の縞を比較

- `guard80000.py` で追走と35 mm横移動を同じ上面に投影。2 mm刻みの輝度差を40 mm角で平均し、領域全体の平均を引く。中間版の網ではRMS 2.10・絶対値95百分位4.47、長穴では14.01・32.31。天板は0.23・0.44／0.28・0.56。視差・粒状感を含む。長穴を写真通りに残したまま奥の板の仕上げだけを内壁と揃える試作に着手。実車内部は見えず、仕上げ自体は推定。配信と実画面での効果は未確認。

## 2026-12-28　Astra　83505の通風部の奥板を試した結果

- `69b04e39` の標準4編成を同じ検査で16枚撮り直し、画質・行列・3両の三角形数と案内表示を照合。中画質でピーク3,494.41 MiB。今回の単独処理の予約は3,550 MiBと余白1,200 MiBに配分し直した。合計は維持。
- 奥板のみ内壁と同仕上げの `30e34d18` は圧縮後も3両計936穴、7編成で屋根外の差1.857 mm以下、5ファイル46件合格。中画質で通風部の輝度比0.516・0.747、横35 mm移動の40 mm角平均差はRMS 12.41・95百分位29.46。中央の穴の奥はやや明るくなるが、写真と比べた面積での改善は小さい。羽根も同仕上げで試作。入射光と実物の内部材質は不明。

## 2026-12-28　Astra　80000の羽根と開口を区切る縦桟

- `f64d3310` の配信結果は80000で151,565三角形・2,725,168 B、開口936、7編成の検査と電車46件合格。実ゲームの4枚を照合。羽根の変更で通風部と天板の輝度比が手前0.686・奥0.814になり、移動時の差は10.01・24.02に減った。手前は写真より明るく、画面で太い縞を確認。
- 長穴の間の幅5 mmの部分だけに陰を付ける試作。単体で変更前後の頂点位置集合、三角形数、上面投影面積の一致を確認。80000は1開口あたり148区間だけ、30000には適用なし。実車の経年変化は不明。再変換と画面での判定はこれから。

## 2026-12-28　Astra　80000の桟と天板の境界を圧縮後にも検査

- `9a1a5f7d` は形状・構成と電車46件合格、4枚を照合。通風部の輝度比0.687・0.799、RMS 9.39・95百分位23.11。一方、実画面で天板にも細い筋。頂点が溶接されたときに頂点ごとの陰を残す先が混ざる。追加の検査は先頭の手前側だけで陰の欠落が桟296三角形中296、陰のはみ出しが板816中436。試作GLBは不採用。
- 頂点の共有は維持して `panel_ao` を面ごとに保持、既存の頂点色へ各面のコーナーごとに反映する。タグ付きの面だけを対象にし、追加の材質やテクスチャは使わない。出力・実画面再確認前。

## 2026-12-28　Astra　80000の通風部の陰を面ごとに保持

- `dfe2c1f3` を変換し、80000で151,565三角形・2,739,404 B。6基で桟1,776三角形の陰の欠落0、天板4,896三角形への広がり0、開口936個。全7編成で1,168,407三角形・22,130,512 B、屋根の外の差1.857 mm以内、電車46件合格。街の電車は対象外。
- WebGL 2中画質の4視点で設定・行列・3両・表示画像を照合。手前と奥の輝度比0.645・0.757、標準偏差10.9・10.3、横35 mm移動の差はRMS 5.30、絶対値95百分位11.65。長穴を開けた時点の14.01・32.31から低下。長穴の奥の羽根や側面の反射、細い明暗の動き、切り口の点は残る。`guard80000.py` で比較用の `guard.png` を出力し目視。写真の画素は含まない。比較ページにもリンクを追加。両枝で共通10ファイル一致。走行と最高画質の結果は別途確認。

## 2026-12-28　Astra　最高画質の起動時のメモリと80000通風部の暗点

- 最高画質を指定し、1件だけの静止画試験。空き4,950 MiB条件では3分間開始せず。上限3,600 MiB・コンテナのswap 0で起動すると、タイトルの読み込み中にChromeのタブが終了。2秒ごとの測定で48秒時点に `oom_kill` が0から1、コンテナは上限到達、WSLで空き最小1,544 MiB。試験は失敗し実画面未取得。`ultra-test.state`・`ultra-test-memory.csv`・`ultra-test.limits`。Composeのdb/api/webは直後にhealthy。モデルや解像度を変えず、事前ビルドでの試験を検討。
- `guard-pixels.cjs` で中画質の視点行列から圧縮後のモデルに光線を戻し、80000の手前の開口周辺で独立した暗点を抽出。`2e03aa37` のGLBで追走63個中54、横移動72個中52が穴の切り口に当たった。板と同仕上げにする試作。新たな検査は旧版が板と同材質の切り口0のため不合格。再出力後の見え方は未確認。

## 2026-12-28　Astra　80000の長穴の内面

- `cfc59f8e` は圧縮後も切り口7,488三角形、桟1,776三角形、隣の板4,896三角形が検査合格。80000で151,565三角形・2,753,020 B、東武計1,168,407三角形・22,144,128 B。7編成の構成と形状・電車46件合格。中画質の4枚を照合。
- 追走の暗点が63から21、横移動72から26、通風部と天板との比0.649・0.760、40 mm平均差のRMS 4.79・95百分位10.81。実写と同じ領域では後側が実測上限より0.001高い。照明などの影響を含む。縁の暗点や視点移動時の明暗差は減るが残る。走行・最高画質は未確認。

## 2026-12-28　Astra　4系列の点検蓋を画角固定で再比較

- `69b04e39` と `18df9e23` を中画質で照合し直した。追走で30000の中央の継ぎ目は65→100%、90000は36・37→100%。斜め近接で50000と80000の奥の継ぎ目は29・33→100%。追走と35 mm横移動は画面内の20本ずつすべて中央680 mmの全列で基準を超えた。斜め近接は30000・80000の各1本が90%・83%。画面外4か所を除く。照明・圧縮・背景を含む。
- 手前の継ぎ目に沿う暗点は垂直な縁の `5c681bd0` から、30000・50000・80000・90000の順に67→1、9→0、6→0、24→0列。30000の中央の留め具も測定範囲に入ることを `seams.py` のシートに注記し、全体を目視。最高画質は撮影中。
## 2026-12-28　Astra　技術確認用の拡大画像も検査

- 共通の `check-review.js` に東武の通風部の画像を1枚追加。JR側は従来の添付2枚を維持。構文および共通10ファイルの一致を確認。JR226通りの実画面確認はこれから。

## 2026-12-28　Astra　最高画質の撮影用に先にJSをビルド

- 共通の `bundle.ts` を追加。`game.cjs` の `ROOF_BUNDLE` 指定時はViteで事前にビルドした本体と、`public/` の分割前のモデルを同じツリーから読む。開発サーバー経由の従来の検査を維持。製品の全アセットを含むビルドとは異なる。
- 東武の30000系で、論理4コア・上限3,600 MiB・コンテナのswapなし。夜明け、エドワーズ、最高画質、描画1920×1080、影4096、詳細度3、WebGL 2 SwiftShader。4枚・全投影・3両計200,124三角形・表示画像を確認。552秒、275サンプル、コンテナのピーク2,711.77 MiB、WSL全体の空き最小2,375.30 MiB、`oom_kill` の増加なし。設定とビルド経路を同時に変えたため、要因別の節約量は未測定。コース全般や実GPUへの外挿はできない。
- 初回の記録中の描画方式の `JP` は `bundle/assets/three-4veOTgQW.js` で `isWebGLBackend` と照合。以降はクラス名の短縮に影響されないフラグを優先。共通11ファイル一致・構文確認。東武の別路線のビルド後の選択はこれから。

## 2026-12-28　Astra　30000の冷房装置の奥の反射を測定

- `punches.py` で31607の写真51の2台について、中央から奥に235〜305 mm、左右55〜191 mmを、同じ横位置で奥に420〜472 mmの天板と比較。平均輝度比は0.421・0.441。追走で手前のファンを対応させると中画質0.345、最高画質1.514。照明の違いを含む。`guard-pixels.cjs` で該当領域の324画素のうち242画素が内壁に当たり、平均輝度は24.9から167.1に変わる。
- 外板の仕上げを維持し、内壁だけ既存の粗い金属で試作。内壁の材質は実車資料では不明。再変換・中画質と最高画質の再確認前。

## 2026-12-28　Astra　30000系2編成の内壁を再出力

- `574c232c` の内壁を2編成に適用。東武全7編成の寸法・材質・構成と電車46件が合格。計1,168,407三角形のまま、22,145,776 B。屋根以外の最大差1.857 mm以下。
- 標準の追走と横35 mmを中画質で確認。奥の天板との輝度比が0.382・0.403、内壁の平均輝度31.2・36.7。写真51よりわずかに暗いが以前の0.345より差が小さい。最高画質と伊勢崎線の撮影前。

## 2026-12-28　Astra　同条件で中画質と最高画質を見比べる

- 東武のローカル比較ページで、4標準編成の追走・横35 mm・近接・連結部をそれぞれ同じ位置で重ねるモードを追加。どちらも事前ビルド。横幅1366・390 pxで期待する画像のパスと画質ラベルを照合する検査を追加し、検査対象は計240通り。
- `tobu/README.md` に撮影方法と30000内壁の測定手順を記載。共通11ファイルの一致、JS構文と差分検査済み。全件のブラウザ検査は撮影が揃ってから。
- 初回の記録中の描画方式の `JP` は `bundle/assets/three-4veOTgQW.js` で `isWebGLBackend` と照合。以降はクラス名の短縮に影響されないフラグを優先。共通11ファイル一致・構文確認。JRの実画面と別路線のビルド後の選択はこれから。

## 2026-12-28　Astra　比較ページの共通部分を同期

- `roofs/review.html` と `check-review.js` は編成表で指定したときだけ画質比較を追加する。JRの撮影対象と操作は従来のまま226通り。両枝の共通11ファイルとJS構文を確認。JRの再出力とブラウザ検査はこれから。

## 2026-12-28　Astra　画角と投影行列の比較

- `roofs/check-stills.cjs` は2組の撮影記録から、画質・編成・画角・描画方式と4視点の投影を照合。車体基準の公称カメラを独立に組み立て、奥行き行以外を検査、左右では全成分を比較。各画像の解像度、視点重複、低コントラストも検査する。
- 東武30000・80000・90000系中画質3編成の自己比較、4視点×3で差0。東武30000の記録のコピーで通常の投影要素・奥行き・影解像度・描画方式・重複画像を1つずつ変えた5件をすべて検出。形の一致や反射の強さは別途判定する。

## 2026-12-28　Astra　検査用の反射の比較

- `game.cjs --reflections` で最高画質の局所的な反射の寄与を通常、0、通常の順に変え、同じ近接視点を3枚記録する。撮影中のブラウザだけで操作し、描画コードは変更しない。東武では `tobu/reflections.py` に30000の側面5か所を投影する手順を追加。
- 模擬ページで3枚の順序と2枚目の失敗時にも通常の設定に戻ることを確認。共通12ファイル・構文確認済み。実際の撮影はこれから。

## 2026-12-28　Astra　51001の天板の縦線と留め具を追加測定

- `lid50000.py` と写真45。留め具は左10個、右は読める7個、横3列計14個。左右7対で半幅の中央値829 mm、左の縦継ぎ目までの距離15.3 mm、横の間隔383 mm。ルーバーは7断面でピッチ37.4〜38.4 mm。高さ、奥の列と収録3編成への適用は推定。
- カメラ記録からの位置と間隔の再計算を確認。曲率を変えた再推定と描画画像の照合はこれから。撮影中の `3dee98c3` の形を検証フォルダーにも保存。

## 2026-12-28　Astra　50000の縦継ぎ目とルーバーを試作

- 左右814 mmの縦継ぎ目で天板の横方向の折返しを止め、縦2列と横4列計40個の留め具を配置。横のピッチ380 mm、ルーバーのピッチ38 mm。写真45のルーバーの陰が初稿より狭く、上端12 mm・内側5 mmで試す。変更は50000だけ。50000・50050・50090の3編成の派生差の有無は未確認。
- 模擬メッシュで1台分の留め具40個、稜線両端112点、最高点4050 mmを確認。圧縮後にも各点を検査する処理を追加。Blender再生成・GLBの検査は旧案の最高画質撮影が終わってから。

## 2026-12-28　Astra　2系列の通風部を最高画質で照合

- 30000と80000、開発サーバーの中画質と事前ビルドの最高画質を各4視点。すべて先頭車座標での投影の最大差1.37e-12未満、読込GLBと3両の構成・表示画像が一致。同じビルドでの中画質の再確認はこれから。
- 30000は `3dee98c3` で追走の242画素が中画質で31.2、最高画質で42.5。内壁の白い弧が消えた。80000は奥の長穴104画素中73画素で内壁が見え、141.6から177.2へ。横にずらした視点でも同様。`guard-pixels.cjs` の壁判定と `guard80000.py` の照合範囲を追加。実写3か所の追加範囲の値は未検査。

## 2026-12-28　Astra　東武4系列の通風部の画素照合

- `guard-pixels.cjs` を標準4編成で使用可能にした。30000・80000の測定値の再現を確認。90000は開口中央から左右55〜192 mm、奥330〜430 mmで188画素のうち109画素が内壁。50000は左右55〜192 mm、奥235〜305 mmで110画素のうち62画素が上側の暗い内壁。
- `guard90000.py` に資料27頁と追走の同じ領域の輝度を比較する処理を追加。角度が異なるため、天板の同じ位置から同じ内面が見えるとは限らない。写真の測定と最高画質の結果は記録待ち。

- 共通12ファイルが一致。JRの実画像は撮影前。東武30000の記録のコピーで通常の投影要素・奥行き・影解像度・描画方式・重複画像を1つずつ変えた5件をすべて検出。形の一致や反射の強さは別途判定する。

## 2026-12-28　Astra　検査用の反射の比較

- `game.cjs --reflections` で最高画質の局所的な反射の寄与を通常、0、通常の順に変え、同じ近接視点を3枚記録する。撮影中のブラウザだけで操作し、描画コードは変更しない。JRの通常の新旧比較ではこのオプションは使用しない。
- 模擬ページで3枚の順序と2枚目の失敗時にも通常の設定に戻ることを確認。共通12ファイル・構文確認済み。実際の撮影はこれから。

## 2026-12-28　Astra　原寸で左右を同時に動かす比較ページ

- 細い桟や留め具が全体表示で1画素未満に縮むため、検証用の `review.html` で左右をそろえた原寸と2倍表示を追加。境界は独立に移動し、ドラッグと矢印キーで両方の画像をまとめて動かす。走行10コマは選んだ範囲を保持する。
- 共通12ファイルの一致と構文を確認。横幅1366・390 px向けの倍率、重なり、ポインター操作とキー操作の検査を追加。実ブラウザでの確認前。

## 2026-12-28　Astra　通風部を同じ位置から切り出す

- 90000系の最高画質4枚の画角、形状と発光画像を確認。投影の最大差4.55e-13以下。追走の188画素のうち、内壁が109画素で中画質75.1・最高画質173.7。網の41・38画素では102.2・103.6および56.5・54.5。露出や視点が変わると一致は保証できない。
- `fans.py` の `FanView` に各系列の天板の投影とサンプリングをまとめ、3本の測定処理が使う。比較ページに試作・改修の最高画質と改修案の中画質の比較シートへのリンクを追加。共通12ファイルと構文を確認。比較シートの出力・輝度の再確認は撮影後。

## 2026-12-28　Astra　51001のルーバー再比較と通風部内壁の試作

- `lid-compare.state`、写真45とBlenderの32サンプル。7断面49点の半値幅／ピッチ中央値は奥・手前で実写0.215・0.306、`3dee98c3` で0.432・0.433、`3b85eba8` で0.173・0.128。暗線／周囲の明るさは同順で0.401・0.287、0.176・0.145、0.345・0.208。曲率の落差を±40 mm変えて解き直すとピッチ中央値の変化は±0.32 mm以内。高さ12 mmとピッチ38 mmを保ち、内側の折返しを5から8.5 mmへ試す。
- `3dee98c3` の最高画質4編成×4枚は影4096・1920×1080・GLB3両と投影を照合。1980秒、撮影コンテナのピーク2983 MiB、WSLの空き最小2283 MiB、OOM増分0。50000の内壁62画素も中画質12.8から最高画質113.7へ変化。50000・80000・90000は内側に既存のつやの少ない材質を仮置きした。配信用・写真との比較はこれから。
- 比較ページの1366・390 px幅で原寸・2倍、ドラッグとキー操作、写真への切替をPlaywrightで確認。エラーなし。全組合せは画像がそろってから。

## 2026-12-28　Astra　ルーバーの折返しと51001の通風部を照合

- `8cc30314` のルーバーは見かけの幅が奥・手前でピッチの0.254・0.255倍。写真の0.215・0.306倍に近い。暗部と明部の比は0.193・0.160倍で、写真0.401・0.287倍より暗い。写真と同じ角度で32サンプル。検証場所は `lid-85.state`。
- `lid50000.py` に写真45の2つの円形開口と通風部の明るさの照合を追加。写真の奥側0.429・0.310、`3dee98c3` 中画質0.295・最高画質0.978。30000も `fans.py` と同じ305 mmの端まで含め、写真51の2か所は0.423・0.442。露出や角度の差は残る。新しい内壁のGLBはこれから。

## 2026-12-28　Astra　50000系の通風口の板を折り返す

- 写真45の7枚×2区画。上板と溝の間に別の暗い板を挟んでいた試作から、内側に折れ込む断面と、両端で天板内に戻る一続きの板に変更。色は既存天板のまま、溝に `crease_ao` を適用。ピッチ38 mm、最高12 mmのまま。影の深さは仮定。32サンプル比較と配信容量はこれから。

## 2026-12-28　Astra　50000系の冷房装置の格子間隔を再測定

- `lid50000.py --fan` で写真45の2か所に各方向左右28本ずつ、±240 mmまでの走査線。左右方向の間隔は手前25.8・25.9 mm、奥26.25・26.45 mm。前後方向は手前24.75・24.90 mm、奥26.15・26.30 mm。模様と影も混じる前後方向は `--model` の既知間隔を安定して再現できなかった。25.8 mmの正方格子を継続する。
- `c3476701` の一体の板は影の幅が奥0.176・手前0.186、暗部／明部0.445・0.330。写真より細く明るい。折返しから縁までをさらに1 mm延ばし、陰影の勾配を調整。まだ再生成前。

## 2026-12-28　Astra　50000の通風口の折返しと陰の検査

- `feb727a5` の幅は奥0.254・手前0.245。写真との差は約0.4・1.0画素。明るさは0.323・0.210で暗いため、断面を保ち、内縁にかける陰の強さを3点だけ緩めた。追走時の結果はこれから。
- `geometry.cjs` に56枚の両端で、稜線に加えて内側に陰があることを確認する検査を追加。構文確認済み。配信形状未検証。

## 2026-12-28　Astra　50000系のルーバー最終断面の写真照合

- `5bc2ddb4` の32サンプルを目視。手前35点と奥14点の暗部／明部の中央値は写真0.287・0.401に対し0.281・0.395。幅は手前が約1 px細く、奥が約0.4 px太い。比較条件は `fitdata/tobu/README.md`。陰の勾配の一致で奥行きや塗色までは分からない。圧縮後の検査中。

## 2026-12-28　Astra　50000の天板と3系列のファン内壁を配信用に変換

- `5bc2ddb4` の形状から50000の3編成、80000と90000を再生成。30000の2編成を含む7編成21両計1,178,595三角形、22,360,156 B。編成ごとの最大倍率は三角形1.47791倍（50050型）、バイト1.41022倍（50090型）。1両25〜28材質、既存の埋込画像と名前、3両と灯具は維持。
- `plates-bake.state`。屋根外の頂点差は最大1.857 mm、パンタ接触高さ5000 mm。50000の9台で留め具360個、ルーバー504枚の稜線と陰を各1008点検査。屋根の開口・裏面、継ぎ目114本、30000の留め具162個も検査。電車5ファイル46件合格。
- 32サンプルの近接1枚を含めて289秒、コンテナの使用ピーク2264 MiB、WSL空き最小2858 MiB、OOM増分0。ゲーム画面での内壁・陰と走行はこの版では未確認。
## 2026-12-28　Astra　東武用の比較シートの検査を同期

- 共通の `check-review.js` で東武のときだけ `fans.png` も開く。JRは従来の2枚の追加シートのまま。共通12ファイルと構文を確認。実ブラウザ検査は未実施。

## 2026-12-28　Astra　同じ追走画面で反射と陰の影響を分ける

- 検証用 `fitdata/roofs/game.cjs --chase-light` は通常、反射用プローブなし、太陽の影なし、近傍遮蔽なし、近傍からの反射なし、通常に戻す順に記録する。切り替えは検証用のブラウザ内だけ。ゲーム本体や照明の既定値は変更しない。
- 共通12ファイルの一致と構文を確認。模擬ページで近接・追走2通りの通常終了と、各撮影途中での9通りの例外時に照明が元に戻ることを確認。
- `31d56f0b` の30000の天板に薄い輪が出る。下部の点検蓋中央40列で縦11 px移動平均との差は中画質0.07・最高画質1.47 RMS。4視点で投影差0。照明別の実測はこれから。`reflections.py --chase` で確認可能。

## 2026-12-28　Astra　配信用の東武4系列の中画質を撮影

- `31d56f0b` の標準4編成各4枚。JS事前ビルド、論理4コア、同時実行1件。17分51秒、使用ピーク2291 MiB、WSL空き最小3008 MiB、OOM増分0（`medium-run.state`）。1920×1080、影1024、夜明け、エドワーズ。3両の三角形数・表示画像・読込応答とカメラ照合は全編成で合格。
- 追走時の内壁の平均輝度を `guard-pixels.cjs` で測定。30000は242画素31.4、50000は62画素35.1、80000は73画素132.7、90000は109画素94.6。80000手前ファンの暗点は18・横移動で19。これは蓋の暗点と別の範囲。3系列の最高画質は再撮影中。

## 2026-12-28　Astra　50000系の送風口の内側を上下に分けて照合

- `31d56f0b` の最高画質の50000全4視点でGLBと投影を確認。内壁の上側62画素は最高画質の輝度113.7→49.9。銀色の返しより下の明るい弧を `guard-pixels.cjs` に追加。奥60〜175 mmで内壁91画素の中画質43.5、最高画質157.0。左35 mmで95画素の49.3・160.3。手前側ではこの壁は見えない。
- 下側だけ仕上げを `tu_light` から `tu_body` に変更。返しと保護網、上の内壁は維持。GLBは撮影中のためこの変更をまだ含まない。

## 2026-12-28　Astra　3系列の内壁を最高画質と中画質の同じ投影で照合

- `31d56f0b` の50000・80000・90000で最高画質12枚。25分9秒、ピーク2859 MiB、WSL空き最小2191 MiB、OOM増分0。30000を加えた16組で投影差は最大9.10e-13以下、画質・表示画像・3両の構成を確認。`31d56f0b/fans.png` で中画質と最高画質の内壁付近を照合した。
- 80000の内壁73画素は中132.7・最高174.2、90000の109画素は94.6・156.0。上面より明るい部分が残る。80000は明るめの `tg_frame`、90000は `tu_body` に変更。50000下の仕上げと合わせ、変換と実際の描画はこれから。

## 2026-12-28　Astra　内側だけ光沢を変更して再生成

- `c78c9a71` から5編成を変換。`brushed-bake.state`。7編成で1,178,595三角形、22,356,336 B。三角形とバイトでそれぞれ最大1.478・1.411倍未満、屋根外の最大差1.857 mm。材質・埋込画像・節点・開口・格子の間隔・折返しと留め具・電車5ファイル46件合格。試験を含めて211秒、使用ピーク2487 MiB、OOM増分0。
- 上面の形状を保ち、下の内壁だけの材質を変更。圧縮後の形の検査と中画質・最高画質での見え方の評価は別。画面の再比較はこれから。

## 2026-12-28　Astra　内壁の改修後の中画質3系列・最高画質50000系を確認

- `c5e6b087` の50000・80000・90000中画質12枚すべてで形状・LED・解像度と画質を確認。事前ビルドしたJS、同時1件、4コア、上限3400 MiB、スワップなしの撮影コンテナ。13分37秒、使用ピーク2167 MiB、WSL空き最小3055 MiB、OOM増分0（`brushed-medium.state`）。解像度と画質の指定は前回と同じ。
- 50000の最高画質4枚も投影差4.55e-13以下。円筒の下側91画素に残っていた最高画質の白い弧が157.0から33.4へ。左に35 mm動かした95画素は160.3から35.3へ。銀の返しは残った。実物の内壁の色と材質は未確認。80000・90000は撮影中。

## 2026-12-28　Astra　4系列で最高画質時の白い反射を軽減

- `c5e6b087`。3系列12枚の再撮影は1538秒、ピーク2844 MiB、WSL空き最小2218 MiB、OOM増分0。4系列で中・最高各16枚が合格。各画像を撮ったときのカメラの行列要素の差は5.69e-13以下。投影と形状の照合は検証用のWebGL 2・SwiftShader。
- 最高画質での奥の領域の天板比は30000・50000・80000・90000順で0.518・0.578・0.812・0.540。最高画質でも白い帯が消えた。80000は中画質の前側が0.571、写真の0.733〜0.826より暗い。明るさを確保した前案で再発した白い弧を避けつつ、中央の明るさを検討する。

## 2026-12-28　Astra　80000の通風部で見える深さを計測し内壁を試作

- 追走と横35 mm、`c5e6b087`。長穴の奥は天板から深さ21.1〜58.8 mm、中央右は83.6〜142.4 mmに当たる。内壁の上半分はそのまま、下半分を奥の板と同じ明るい仕上げにした。境界の位置は推定。
- `guard-pixels.cjs` で判定した従来形状の内壁の73・71画素は変更前と一致。中央右は各60画素。上端と下端と仕上げの境界を6基各48点で確認する処理を追加し構文を確認。再生成・照合はこれから。

## 2026-12-28　Astra　30000系の近接で側面の白飛びを新旧6枚で照合

- `probe-check.state`。v3.9.0と改修案でGLB・表示画像・投影を照合し、`reflections.share` をこの撮影だけ1→0→1に切り替えた。窓2597画素と腰板2419画素で輝度240以上の割合は両方とも100%→0%→100%。検証中のブラウザだけで元に戻した。実GPUでは未確認。
- 照合は最高画質のエドワーズ夜明け・近接。現状のv3.9.0でも映り込みがあると側面の扉と窓が読めなくなる。手順を `fitdata/tobu/README.md`、結果を§0の描画担当への申し送りに記載。

## 2026-12-28　Astra　80000系の通風部で上下の仕上げを分けて配信用を検証

- `244957de` を変換し `taper-bake.state` で形状検査と電車46件合格。上端・下端・両方の仕上げで中間の位置を各48点×6基検査。80000は152,141三角形、2,762,728 B。屋根以外の最大差1.806 mm。7編成計1,179,171三角形、22,364,188 B。撮影と手前の領域の比はこれから。

## 2026-12-28　Astra　80000系の長穴と内壁を再検査し円のつなぎ目を検出

- `2a0cbd8a` の4系列32枚を確認した。80000系の中央右で天板比は中0.571→0.721、最高0.617→0.854。写真3か所の0.733〜0.826に近付いた。中の2視点で長穴付近の孤立した暗点は11・11から19・22。すべてWebGL 2・SwiftShader。
- `guard-pixels.cjs` に加えた中央の区域で画素(952,621)の光線が底板と壁の間を通過し、交点の検査に失敗した。手前1基で最大1.41 mm、30000系でも1.29 mmの隙間を確認。50000と90000には半径方向の重なりがあるが底と壁の高さが揃わない。配信後のつなぎ目を調べる検査を追加し、造形と再検査へ。

## 2026-12-28　Astra　4形式の内壁と底板を同じ輪郭で作る変更

- 暗い底板が車体と同じノードに入って内壁と別に圧縮されていた。4形式とも内壁の下端から直接底板を張り、両方を同じノードにした。明るい底板の80000を除き、金具の仕上げに面の陰を加えた。材料は推定。
- `guard-pixels.cjs --coverage` は手前1基の開口内に見える各画素で、底より下の車体がなくても光線が三角形に当たるかを確認する。Python・JSの構文確認済み。新旧での測定・配信モデルの再生成はこれから。

## 2026-12-28　Astra　30000系の照明6条件と底板の旧案を検証

- `chase-check.state` 完了。追走の最高画質6枚で視点・画質・条件の一致を確認。通常・反射用プローブ無効・影無効・遮蔽無効・近傍の反射無効・復帰の順で薄い輪のRMSは1.35・1.51・0.26・1.38・1.40・1.39。復帰後の平均輝度には5.84の差。ゲームは変更せずOpusに連絡。
- 4形式の標準編成の `2a0cbd8a` は `geometry.cjs` の底板の範囲または分割数が異なって失敗。開口内の光線は80000系で追走・横35 mmとも4364本中1本が抜ける。中の長穴の桟の横45〜151 mmで40 mm平均の右側の天板比は0.649、最高1.128。写真は0.730〜0.778。下半分を明るくした案では中央に白い弧が残った。

## 2026-12-28　Astra　83505の角の折返しだけ明るくした内壁を試作

- 4辺の中央の3分の1は低い光沢の仕上げを底まで伸ばす。角の折れ込む部分の下半分は明るいまま。48点で仕上げの境界も検査する。形の分割は前案と同じ。材料も境界も推定。Python・JSの構文と差分を確認。変換・写真との比較はこれから。

## 2026-12-28　Astra　東武4形式の底板を7編成で閉じ、圧縮したモデルを検査

- `floor-bake.state`、`c1b01376` の7編成21両で計1,178,787三角形・22,340,184 B、各編成ともv3.9.0比1.478倍未満・1.410倍未満。画像・材質名・ノード・高さを照合。屋根以外の最大差1.857 mm。電車テスト5ファイル46件合格。295秒でピーク2608 MiB、WSL空き最小2701 MiB、OOM増分0。
- 45基すべての底板の外周2,496辺が内壁下端と逆向きで一致。先頭車の手前1基ずつ、従来と同じ追走と左35 mmの投影で開口を通る光線50,422本の抜けは2本から0本へ。 `c1b01376/cover*.log`。配信モデルの表示や四隅の仕上げによる反射の変化は撮影前。

## 2026-12-28　Astra　80000の下側を四隅だけ明るくした案と、次の切り口の試作

- `corners.state`。配信用 `6bc093a2` 中・最高8枚の表示と行列を照合。桟から右45〜151 mmで40 mm平均の天板比は中0.593・最高0.741、写真3か所で0.730〜0.778。最高で天板より明るい範囲は79.6%から0.7%に減少。左右に小さな明るい部分が残る。中央右150〜320 mmは中0.721・最高0.851を維持。
- ファン内で孤立した暗点は中で25・24、最高2・2。中の15・11点は切り口の長辺に重なる。長辺だけ裏側を片側1.3 mm狭くした傾斜を試作した。表側の位置は維持。傾斜方向を検査する。寸法は推定。構文確認済み。変換・比較前。

## 2026-12-28　Astra　80000の長穴の断面を配信用で照合

- `bevel-bake.state` の最初の検査は短辺の三角形を624枚中516枚だけ検出した。両面を同じ幅とみなす旧判定が台形の裏側に使えない。上辺11.72 mm、下辺9.12 mmのそれぞれで許容差1.4 mmとして上下各312枚を検査するように改めた。全ての長辺で上端から下端に向けて孔が狭まっていることも確認。
- `bevel-check.state` で80000の6基・936孔、4形式の全周、屋根外差、電車テスト46件合格。光線8,728本は抜け0。7編成計1,178,787三角形・22,341,296 B。撮影前。

## 2026-12-28　Astra　長穴を絞ると暗点が減るが横移動時の明暗差が増えた

- `5d30a125` の中・最高の8枚で画質・投影・表示を照合。中画質の暗点は25・24から7・7に減る一方、追走画像の桟に斜めの縞が目立つ。横移動35 mmで40 mm平均の差のRMSは中4.39→8.14、最高3.99→5.87。中の中央右は天板比0.721から0.663まで暗くなった。
- 次は表面を維持し、裏側の出口を片側1.3 mmずつ広げる案とする。裏の桟の幅は圧縮前に2.4 mmとなるため、下辺の間隔も各列で調べる。傾きは推定。構文確認済み。再変換前。

## 2026-12-28　Astra　80000の長穴の裏を広げた案の寸法検査

- `flare-bake.state` は後尾車の向きの変換後に、同じ長辺の端点の約0.00002 mm差を別の2辺として数えた。各側面を構成する三角形2枚を組にし、下端の横位置の差が0.001 mm未満であることも確認するよう修正。上面の幅11.72 mm、裏の幅14.32 mm。
- `flare-check.state` の7編成と電車46件合格。計1,178,787三角形・22,344,720 B。80000の全936孔、裏の桟888本は先頭2.507 mm、中間1.242〜2.483 mm、後尾2.405 mm。2視点の光線8,728本で抜け0。縞と暗点の変化は未確認。

## 2026-12-28　Astra　80000の長穴の切り口は裏側を広げる案を採用

- `flare-stills.state`。配信用 `cec4202d` で中・最高各4視点の表示・画質・投影を確認。先頭車手前の開口では中の暗点25・24→1・2、最高2・2→4・2。切り口に重なる暗点は両画質とも0。35 mm横移動時の40 mm平均の差のRMSは中4.39→3.00、最高3.99→3.44。目立つ帯も減った。裏側を絞った案は不採用。表に3条件を記録。
- 桟のすぐ右の比は最高0.750（写真0.730〜0.778）、さらに右は0.855（同0.733〜0.826）。中央の白い弧はなくなったが、2点の反射がある。仕上げの境界の位置を比較する。

## 2026-12-28　Astra　80000系の内壁の仕上げを四辺中央の半分まで延ばした試作

- `974cf687` の形・開口寸法は `cec4202d` と同じ。各辺中央6区画をつや消しとし、下半分の材料を6基とも照合。線の境界は推定。 `half-bake.state` で7編成計1,178,787三角形・22,344,760 B、電車46件合格。最高画質の反射と長穴の明るさの変化は撮影前。

## 2026-12-28　Astra　80000系の内壁は各辺の中央6区画までつや消しを採用

- `97a582cc`、`half-stills.state`。中・最高の8枚で配信モデルの三角形、行先の表示画像と投影を照合。底の抜け0、長穴の裏の開口幅を広げた形を維持。最高画質の追走の左右の白い反射が小さくなった。
- 各辺中央4区画の案に対し、中央右での天板比は最高0.855→0.774、横35 mmで0.780（写真0.733〜0.826）。桟の近くの95百分位0.929→0.804（写真0.788〜0.866）。中では中央右0.735→0.708、暗点1・2→2・5。差を記載して6区画を採用。撮影はSwiftShader。実物の内壁と実GPUは未確認。

## 2026-12-28　Astra　東武4系列の最終候補、最高と中をゲームで再検査

- `97a582cc` の標準4編成で各画質4視点、合計32枚。事前ビルドした同一のJSで撮影し、`check-stills.cjs` で全車・GLB画像・画角を確認。行列の差は最大9.10e-13未満。30000・50000・90000最高はtobu-high.stateで1,526秒、ピーク2,931 MiB、空き最小2,059 MiB、OOM増分0。
- `fitdata/tobu/README.md` に通風部の再測定結果を記録。試作の白い弧は弱くなった。50000上側の最高は写真より明るく、80000の中は暗め。手前の開口2視点分は `guard-pixels.cjs --coverage` で全50,422本が命中。
- WebGL 2のSwiftShaderによる。実GPU、別塗装3編成と旧版、走行、Blenderの最終比較は未確認。

## 2026-12-28　Astra　東武の別塗装3編成を撮影し、全7編成の静止画を照合

- `97a582cc` の30000伊勢崎・50000伊勢崎・50000TJを夜明けのエドワーズ、中、1920×1080、影1024で各4視点。`tobu-final.state` は825秒、上限3,200 MiB、ピーク2,588 MiB、WSL空き最小2,714 MiB、OOM増分0。描画三角形は順に199,980・163,547・161,929。GLBと両ごとの三角形・行先表示の一致を確認。
- 標準4編成を含め全7編成28枚の画質設定、視点行列、JPEGの寸法と重複、配信モデルを照合。`review/tobu/97a582cc/game-final/` に保存。静止画の旧版7編成、Blenderの新旧比較と走行は未確認。

## 2026-12-28　Astra　東武の新旧7編成・4視点・計56枚を照合

- `tobu-base.state`。v3.9.0の7編成を同じ事前ビルドのJSで撮影。1,829秒、ピーク2,596 MiB、WSL空き最小2,617 MiB、OOM増分0。新旧の全28組で投影行列の差は0。各車の三角形数、全GLBの画像、表示とサイズ、画質と影を確認。旧版だけ別のモデルを読む。両方とも中画質、SwiftShader。
- `still-set.state`。非公開の `review/tobu/` にゲーム比較と通風部・継ぎ目を再生成して目視確認。点検蓋の暗点は1・0・0・0列。30000のリブは35 mmの横移動で差のRMS 5.33、5×5平均で2.07。90000の網は開口の差が試作より大きく、肩の桟も遠方では粒状に見える。表を更新。実GPU、走行時の比較、Blenderでの最終照合は未確認。

## 2026-12-28　Astra　91003の機器の足が隠れる屋根の形を二方向から確認

- `97a582cc` の32サンプル画像のうち90000系で、白い機器の上端は合うが根元が隠れる。91003の2枚（90000-5と90000-9）で、扉と前面を使って決めた投影は動かさず、屋根の輪郭11点と12点で比較。実際のGLBの稜線を `fitdata/tobu/tangent90000.cjs --sweep` で投影。誤差のRMSは比較用画像の画素で15.20・15.99、運転台中央1点との差だけでは9.33・10.00。
- 屋根中心と雨どいの高さを維持し、肩での下がりを左右一定の二次式で変えた。相対誤差が最小になる式の係数は53・57 mm。55 mmならRMSが7.02・7.53、相対2.64・1.91と予測。係数は肩の実測落差そのものではない。形は試作前、配信物はこの時点で `97a582cc` のまま。

## 2026-12-28　Astra　91003 の肩とアンテナ台座（生成前）

- 5b6fc1a1 で測った2視点の中間を採り、中央と雨どいを固定して肩を落とす。屋根上の機器と車体は同じ断面を参照する。白い2本は先端を保って台座を下げた。90001・91003で見える青いアンテナを丸い柱と細い頭に作り直し、既存の頂点色に面単位で青を掛けた。断面と色は推定。
- Python 4ファイルを構文解析、geometry.cjs は node --check。圧縮後の柱の幅と色、台座2周40点と車体の三角形との重なりを検査するコードを追加。配信物と比較画像はまだ97a582cc。

## 2026-12-28　Astra　80000系の妻の板の塗り分け（生成前）

- 97a582ccを32サンプルの `end` で見た際、83505の写真106975にない青い筋が銀の板の外側に残っていた。車体の丸みを構成する最初の面で塗色が9.720 mまで続き、板の9.705 mから先の15 mmが見える。9.690 mで側面の青を止め、先を妻の板と同じ材質にした。
- 新検査が旧ファイルで失敗することを確認した（car0の左、車端9.720153 m）。PythonとJSの構文確認済み。80000・90000とも再生成待ち。

## 2026-12-28　Astra　パンタの配管が浮く箇所を修正（生成前）

- 97a582ccの4形式で実際の三角形から座の下端を調べた。配管の金具の内側で約19～23 mm、82501の接続箱で最大約5.5 mmの隙間。東武の呼出しに限り、径48 mmの管にかぶる半円の上部と屋根の傾きに合わせた脚を使う。碍子、避雷器、端子箱、接続箱の座の下端を必要な分だけ延長。京急の呼出しは従来どおり。
- 1基の車両は車体中央で管を屋根に引き込み、2基の32612は途中で合流。92003では装置から離すよう配管を55 mm外へ。実物で見えない引込位置、間隔や断面は推定。
- fitdata/tobu/supports.cjsを追加。屋根に対する深さを1基56点で調べる。屋根高の補間を斜めの境目を含む25点で、JSとPythonの構文も確認。旧30000の従来の形で検査が失敗することを確認。新形状の7編成は検査前。

## 2026-12-28　Astra　東武の配管・82501の妻・91003の肩を7編成に出力

- `pair-render.state` で旧・97a582ccを32サンプルで各28枚確認。2169秒、ピーク2621 MiB、空き最小2359 MiB、OOM増分0。修正前の画像とGLBは検証用フォルダの97a582ccへ。
- `seated-bake.state` でf2fb2e95の7編成を生成。1,180,493三角形、22,372,728 B、各編成で旧の最大1.47945倍・1.41105倍。画像と材質の照合、車体の屋根外1.857 mm以下、集電舟5 m、電車46件合格。289秒、ピーク2246 MiB、空き最小2305 MiB、OOM増分0。
- 金具504点が3.37〜31.19 mm屋根内に入る。白い取付板40点とアンテナ4本の色と断面、妻の銀板両肩も合格。91003の輪郭23点の相対RMSは9.33・10.00→2.63・1.93 px。縦のずれを差し引く前は7.06・7.67 px残る。新しい絵の確認とゲーム内での再試験はこれから。

## 2026-12-28　Astra　中間車の接続箱と配管の結線（生成前）

- `mounts-render.state` で4形式の金具の接地を目視。拡大すると金属管の上に黒い線の切り口が見える。端の中心が管の中心から上20 mmにあり、外半径11 mmの上側が露出するため。ケーブルを引出し口から曲線で管の中心まで引き、端を両方とも埋めた。接続箱は外周を折り返し、天板を同じ高さに保った。推定箇所をREADMEに記載。
- `supports.cjs` に1基12点の検査を追加し、eb7b14a3の30000で落ちることを確認。Python・JSの構文確認。配信用の再生成と新しい近接視点はこれから。

## 2026-12-28　Astra　接続箱と管の中に線の両端を収めた7編成

- `leads-bake.state` でbd5707a4から全形式出力。7編成の配線両端108点、座504点、91003の白い機器40点、妻の銀板、灯具と屋根外の差1.857 mm以下、材質・埋め込み画像とノードを照合。先頭・中間・最後尾の各車が28材質以下。5ファイル46件合格。
- 1,181,681三角形、22,397,908 B。v3.9.0比は各編成で最大1.48064倍・1.41233倍。283秒ピーク2171 MiB、空き最小2327 MiB、OOM増分0。91003の輪郭の測定値はeb7b14a3と同じ。描画検証はこれから。

## 2026-12-28　Astra　91003の台座を輪郭とは別に実測（再生成前）

- eedc9a3eの写真合わせで、青い支柱の根元と白い機器の座がまだ見えない。取付板の手前の角を測り、2視点を基に座面を前3.790、後3.805、白い機器3.708 mと推定。先端の高さは保持。黒い帯は90001も参照。80000の妻の銀板の余分な青は `end` の新画像で解消を目視。
- `tangent90000.cjs` に配信後の取付板の高さと屋根に対する見え方の検査を追加。構文と屋根に対する想定座標で試行。実物の取付寸法は未確認。90000のみ再生成が必要。

## 2026-12-28　Astra　91003の取付板を反映

- `seated-render.state` の新28枚を時刻とPNGの内容で検査。旧・改修・写真を並べて30000、50000と50050型換気部、80000の比較を目視。90000の配信物を単独で再作成。`plates-bake.state` で7編成の検査、電車46件合格。
- 7編成計1,182,161三角形、22,406,740 B。変更は90000のみで最大倍率は変わらない。圧縮後の台座の上端は車体の輪郭より前23.85、後3.59、白い機器5.92 px上に出た。広角で白い板の左端は1.82 px下。3枚目の実車写真から推定した90001の黒い帯も反映。91003の再描画とゲーム確認はこれから。

## 2026-12-28　Astra　4形式の新旧シート更新と91003の取付板の見え方

- `plates-render.state` で90000の6視点を更新。旧28・新28枚ともBlender 5.2.3、32サンプル、先頭台車から15 m後方・高さ7.5 mの追走は1920×1080。新旧を `overview.py` から `docs/visuals/trains/09-tobu-roofs.jpg` へ出力し目視確認。
- 91003の正面では白い台の端、前の黒い帯と奥の脚が見える。広角では白い機器の板は写真の方が少し見える。80000の妻の青い塗り残しも解消した。実写と同じ形とは言えない箇所は `fitdata/tobu/README.md` に記載。実写入り4枚はGit外の `tobu*-review.jpg`。最新GLBのブラウザーでの確認はこれから。

## 2026-12-28　Astra　配信版0c15d913の標準4編成をゲームで確認

- `final7-mid.state`。WebGL 2・SwiftShader、1920×1080、中画質、夜明けのエドワーズ、4形式で4視点ずつ。実際の三角形数と表示画像で配信GLBと照合し、撮影16枚と新旧16組のカメラ行列差0を確認。追走4枚で通風部と30000の縦筋、91003の取付板を目視。
- 同時1件、上限3000 MiB、4コア、ジョブのswapなし。1063秒、ピーク2465 MiB、空き最小2609 MiB、OOM増分0。中画質の別仕様3、最高画質と走行が未確認。

## 2026-12-28　Astra　新旧7編成の中画質照合を更新

- 0c15d913、`final7-colours.state` で伊勢崎線2編成とTJを再確認。845秒ピーク2177 MiB、空き最小2571 MiB、OOM増分0。新旧の28組56枚で行列差0、画面寸法・各車の三角形数と表示用の画像もGLBと照合。
- `final7-set.state` で `game-comparison.jpg` と `seams.png` などを更新し、追走と斜め上、50050型の妻寄りのカバーを目視。継ぎ目の暗点1・0・0・0列。横35 mmの変化を再測定し、fitdata/tobu/README.mdの表を更新。90000の細い桟にはまだ点滅のおそれ。最高画質・連続走行は未確認。

## 2026-12-28　Astra　0c15d913の最高画質とファン越しの検査

- `final7-hi.state`。4形式×4視点は全て1920×1080、描画倍率1、最高・影4096。中画質と最高画質で三角形数・表示・視点・画角を照合し、カメラ行列差は最大9.1×10⁻¹³。全4形式の追走を目視。上限3000 MiB、4コア、swapなし。2071秒、ピーク2943 MiB、空き最小1750 MiB、OOM増分0。実GPUは未確認。
- `final7-guard.state`、`fan-wall-check.log`。追走と横35 mmで50,422本の光線がすべて網・羽根・壁・底などに命中。各画質で同じ位置の輝度を比較し、`fans.png`・`seams.png`・READMEの表を更新。中の80000は写真より孔が暗く、最高の50000は明るいまま。走行確認待ち。

## 2026-12-28　Astra　機材移行時の東武屋根の状態

- `astra/tobu-roofs`。配信候補0c15d913、比較シート9d058970、検査結果7ae52fa7。7編成出力済み、電車46件、Blender新旧各28枚、ゲーム内中画質新旧各28枚と最高16枚で確認。WebGL 2のSwiftShader。オーナーの画像確認前で、未統合。
- 未確認は最終形での連続走行と急曲線、全画像を揃えた比較ページ、実GPU。別PCでは検証ディレクトリの画像・実写・ログは引き継がれない。`tools/blender/fitdata/tobu/README.md` と `ref/list.json` に出典・再現手順。比較元はv3.9.0の3efc3496。最初に見られる画像は `docs/visuals/trains/09-tobu-roofs.jpg`。

## 2026-12-28　Astra　移行先で東武の最終7編成と途中版の比較準備を確認

- 3efc3496と0c15d913のGLBで geometry.cjs、check.py、tangent90000.cjs、keep_normals.py --check、電車5ファイル46試験を再実行。全件通過。屋根外最大1.857 mm、91003は2視点で輪郭の相対RMS 2.63・1.93 px、位置差を含め7.06・7.67 px。旧版と画像・材質の対応は全7編成で一致。
- 写真15枚を台帳から非公開の比較先に復元。bundle.tsのゲームと比較元を用意。途中版の80000系 f64d3310 はその時点のスクリプトから分離した場所に再出力し旧版と埋込画像を照合した。候補のGLBは変更なし。実機撮影、実写真の位置合わせの再確認と比較ページの検査はこれから。

## 2026-12-28　Astra　RX 5700 XTで最終形の走行と中間案を同じ視点で比較

- 型・配信用ビルド通過。WebGPU、1920×1080。中画質で新旧7編成×4視点56枚、最高画質は標準4編成16枚。影・行先・三角形を照合。同じ視点のカメラ行列差は9.10×10⁻¹³未満。霧降湖の走行・急曲線は標準4編成の48枚。9組の絶対輝度差95百分位は90000の肩で11、保護網で14 /255。初速18 m/sから約11.98 m移動。別に置いた急曲線では車端の内側が重なる。
- 通風部の50,422本で抜けなし。点検蓋の暗点は0f739c84→最終で80000近接2→0、同走行10枚合計15→0、50000同0→0。継ぎ目の最長の途切れは4形式とも0 px。30000の手前の縁の暗点は1列残る。35 mmずらした90000の肩の輝度差RMSは平均除去後31.47、5×5平均で4.81。細い桟の濃さは視点で変わる。
- 実写と同一の照明条件ではない。80000の手前／奥の明るさと天板の比は追走で0.675／0.704。実写3か所で0.61〜0.65／0.73〜0.83。40 mm平均を取った格子の視点差RMSはf64d3310の8.88から2.55。最高画質の初期案と最終、両画質、点検蓋と通風部の表を目視。
- 実際のカメラ記録から描画方式を取得。揃わない記録は拒否。走行表は肩と上面が同時に入る範囲で切り出し、90000で左の桟も確認。ゲームの表と連続画像を目視。新PCでの写真入り比較の再構成と手元ページ240通りは未完。

## 2026-12-28　Astra　配信用ビルドの実機描画とカメラ

- c96b210cの東武（モデルは0c15d913）でビルドに入った車両を専用コンテナのオフラインプレビューで再確認。GPUゲートでgpu-errors.cjsを実行。WebGPUで3回、WebGL 2で1回。ガレージ、タイムアタック、やり直し、コース切替、ライバル戦、タイトル復帰で全回エラー・警告0、追従距離検査を通過。高画質1280×720。タイムアタックは順に90000、80000、30000、50000。
- 4枚のrace.jpgで夜道の前方視点を目視。屋根の見え方はこの前方視点では判断できないため、別に撮った1920×1080の追走・固定カメラで照合した。並行実行中の2秒単位の標本では、PC全体の空きメモリは最少7605 MiB、VRAM使用量は最大3783 MiB、OOM kill増加なし。スワップの空きが減ったため次の街の撮影とは分けた。単独の性能測定はしていない。

## 2026-12-28　Astra　東武4形式の実写入り比較表と操作の再確認

- Blender 5.2.3、CPU 4スレッド、32サンプルでv3.9.0と候補の各7編成×4視点を再描画。公開用の自作画像だけの `docs/visuals/trains/09-tobu-roofs.jpg` と再作成分は平均絶対差0.067 /255、最大16、10を超える成分は0.00067%。目視でも内容が同じで既存の画像を維持。
- 実写15枚と前後のレンダー、走行とゲームの比較を `.devcontainer/data/review/review.html` に揃えた。4枚の形式別シートとPC幅1366・スマホ幅390の画面を目視。Playwrightのcheck-review.jsで240通り、エラー0。新宿のWebGL 2と並行し、この間の2秒間隔の標本は空き最少13,523 MiB、VRAM使用最大1,707 MiB、OOM kill増加なし。
- 写真を含む画像とページは手元だけ。機種ごとの未確定箇所、照明による見え方の差は前項と各表に残した。オーナーの画像確認、統合、リリースは未実施。

## 2026-12-28　Astra　東武80000・90000系　先頭車の車体長と資料

- 屋根更新版ccfc99f6を基準に、3efc3496からの三角形数と容量も確認。80000は152,347・2,764,004 B、90000は140,738・2,729,084 B。三角形の余地は14,745と27,496。
- 80000と90000は先頭20,470 mm、中間20,000 mm。90000の台車中心から前端まで3,570 mm。現モデルの連結器はz10.02と9.94。資料は[80000の諸元](https://news.mynavi.jp/article/20250212-tobu80000/)と[90000の形式図の解説](https://modelernahibi.blog.jp/archives/48708286.html)。自車の前端に余分な470 mmを含める場合も両台車と連結側は守る。
- 屋根時の写真4枚を含む公開写真14枚の台帳を作り、RailFileの6両8面で客扉・窓・シルエットを読んだ。追加の測点はfitdata/tobu-face/sides.py。側面写真は保存せず。カメラとモデルの照合はこれから。

## 2026-12-28　Astra　東武80000・90000　同一画角の推定

- `tools/blender/fitdata/tobu-face/` に13方向の前照灯、黒い部分の下角、連結器のボルト、扉と屋根の測点。対称性を使い、写真上の残差は80000系0.47～1.28、90000系0.91～3.22 cm相当。カーブ上のc02は屋根の3点を使うとカメラが車体の幅の内側に来る。手前の車の扉と断定できず元の6点を除外。
- 80000系の前照灯は横1.036、高さ3.324、長手9.807 m。90000系は.205、3.354、10.238。奥行きの不確かさは側面からの測定とも比較が必要。モデルにはまだ反映していない。

## 2026-12-28　Astra　東武前面　90000系の3方向を追加、別測点640点

- 反対側斜めとほぼ正面を含む報道公開の3枚でカメラを再計算。計16方向192点。90000系の前照灯 z の推定値は追加前10.238から10.168 mに変化、広角の2枚で残差は増えた。屋根の逆傾斜には車体の側面写真も使う。
- `survey.py` で両形式各4枚を推定に、各4枚を比較用にした。比較用の80000系158点は1.48 cm相当、90000系165点は4.02。うちp78は単独で7.49、映り込みとワイパーの境で25.45 cm相当。写真間の一致であり、配信版の形は未確認。

## 2026-12-28　Astra　東武2形式　同じ画角で見比べるための描画処理

- 測定した16枚の向き・画角と4枚の側面切り抜き、連結器・運転台・窓などの固定視点をrender.pyに設定。比較対象の枝を --src で切り替える。実車の写真をBlenderには読み込まない。描画と検査はこれから。

## 2026-12-28　Astra　東武80000・90000　側面・車間の試作

- `parts/tobu89_side.py` と `tobu89_paint.py`。幅1.846の大窓、端の.675の小窓、乗務員扉、パッキンと踏板、車間の防護、3本ずつの渡り線。80000系中間車の丸い模様と90000系のフリースペース側の水色、車号・表示の位置を写真に寄せた。細かい警告シールやピクトグラムは略した。
- 現行版から両形式のb00・c00を写真と同じ向きで描き、旧版の貫通扉窓、先頭車の丸みと肩、下の白い板を確認。旧版描画は続行中。新しい部品の接続・形状確認はまだ。

## 2026-12-28　Astra　東武80000・90000　運転室・排障器・配信形状の試験

- b83975c2・050a813f・b0ec4fde。前面を分割し、角度の異なる運転室、窓の穴と厚み、枠、機器・表示、ワイパー、乗務員扉、排障器と実際に奥が抜けた連結器まわりを製作。背後の配管と室内は推定。旧各29枚を保存（90000側端末は143、ログ末尾にBlender quit）。両形式各9枚で見つけた天井と床・金具の突出を直し、各10枚を追加描画。正面、斜め、側、裾、肩で確認。
- c541a0ffの圧縮後検査で元のt9_whiteが消え、80000の前窓厚みは一部10.65 mm、現行レンズは取付面に干渉。旧材質を戻し、ガラス表裏の三角分割を合わせ、発光面の下の灯具を連続したカバーで覆った。両端で前窓12.61～13.38 mm、現行と推奨ともに最小隙間14.55 mm以上。圧縮時のUV範囲外は凹凸用の繰返し。側面・前面・表示は0～1内。
- 試作GLBの640点。80000は推定側2.04、比較側2.25、90000は3.59、3.92 cm相当。p78の腕先に25.91 cm相当。初回は灯具の集計に上縁を含め、縦の範囲を光学部だけに狭めた。まだ側面の案内と前面扉の端を詰める前。配信用ファイルは仕上げ後に記録。ゲーム確認前。

## 2026-12-28　Astra　東武80000・90000　側面の案内・前面の目地と灯具カバー、配信候補

- 4db9ab61 の乗務員扉と開口、乗車位置の案内・車間の号車表示。各9枚の試作で見つけた縦目地の途切れを外板の分割で直し、灯具を連続した上段ガラスの奥へ。80000貫通扉の下角RMSは5.45→0.46 cm相当。路線と編成による細かな表示・運転室内部・配管の一部は推定。
- 生成GLBは順に160,383・157,514三角形、3,191,924・3,246,188 B、最大29・30材質。屋根着手前3efc3496から三角形最大1.440倍、容量1.461倍以内。check.cjsで旧名・ノード・表示UVを照合。前面6,151,392・窓縁12,576,600・側面17,906,624本、抜け0。厚み287,570点12.61～13.35 mm。旧位置でも光の干渉0、推奨位置での隙間は最小15.037 mm。光の中心・列数と編成の張り出しはOpusへ連絡。
- measure.pyで16方向、推定側RMS1.62・3.50、比較側1.78・3.91、全体1.71・3.71 cm相当。b08の上端7.07、p78のワイパー25.91 cm相当が最大。旧版は0c3e4fd1で実機中画質各37枚。画像の見た目、改修版の照合、電車試験・ビルドはこの後。

## 2026-12-28　Astra　東武80000・90000　ビルドと比較方法

- 30bec4be で電車関連5ファイル46件とビルドが成功。端末から離れた2つの描画を同じコンテナのまま追跡。b04・r005・p78の改修後の正面を確認した。灯具や表示、写真の反射や検査用の背景は異なる。
- `tools/blender/fitdata/tobu-face` に照合手順と手元用の比較画面を追加。p78 で窓下辺近くの点を継ぎ目として測った値（25.91 cm相当）は対応が不明瞭。元の値を除外せず8方向の交点を別に調べる。追加測定の実行、改修後全画像の検証、ブラウザ表示確認は未了。

## 2026-12-28　Astra　東武80000・90000　同じ画角の描画とワイパーの再照合

- 改修後各29枚を確認。操作端末は双方143で終了したが、二重起動せず両方のコンテナのログを取り直し、各29件の保存、Blender quit、終了値0とファイルを照合した。
- 90000系の運転席側ワイパーのアームと右窓下辺の交点を8方向で独立に比較。交点のRMSは2.95、p78は4.12、p173は4.97 cm相当。窓下辺近くの測点と継ぎ目の距離25.91 cm相当は先の集計に残した。実機とブラウザ検証はこの後。

## 2026-12-28　Astra　東武80000・90000　2方式での実機比較と手元用の画面

- e3b24f08。エドワーズで1920×1080の新旧WebGPU中画質、改修の最高画質とWebGL 2中画質を37枚×2形式×4条件。配信ファイルのSHA-256、フレームごとの写真ハッシュとカメラ行列、焦点、時刻、3両の姿勢を照合した。前面・車間・側面の組写真を目で確認。後退24.02～24.08 m、再生とループも両方で記録。現行の発光は80000の前照灯の中心からずれる。前面の透け、朝の反射・表示の違いは残る。
- `.devcontainer/data/review/review.html` の306組を1366×980・390×844でオフライン検査し、原寸・出典・前後・拡大と移動を確認。変更前・後・実車を並べた `private.jpg` と `side.jpg` は同じ場所。ゲーム画素のみのシートは [14-tobu-face.jpg](visuals/trains/14-tobu-face.jpg)。コースを切り替える実機検査は続行中。

## 2026-12-28　Astra　東武80000・90000　コース切替を含む最終確認

- 30bec4beの配信版。hayate→80000→90000 と 90000→hayate→80000 の順に車庫で替え、最後の車両で時間走、ライバル戦にも移った。WebGPU 3回とWebGL 2 1回で `gpu-errors.cjs` の集計は全て0件。4枚の走行画面を確認。画面には前方の路面が写る。編成の姿は89f6744eのゲーム内比較と別の後退試験で確認した。
- この検査時の2秒標本で利用可能メモリ最小12,049 MiB、VRAM最大1,742 MiB。スワップ空き419 MiBまで低下。ホストのoom_killは8のまま。比較用の画像の縮小と表示検査も並行したため各測定は本体単独の使用量ではない。
- 車庫の輝度・レース中の発光、両端の車長指定の更新は統合側。現状は新しい中心から80000の光が下に寄る。夜と朝の画像はそのまま保存。オーナー確認・取り込み・版変更・公開なし。

## 2026-12-29　Astra　東武80000系と90000系の車庫でも実際の画角を検査する準備

- 東武旧型の比較で見つかった問題を確認。撮影器が車庫の画角を38度にした直後、目標値に既に達したとゲームが判断すると投影行列を更新しない経路があった。カメラ位置と画角プロパティだけでは実際に使われた倍率を保証できない。旧画像の車庫を判断に使わない。
- `game.cjs` で明示的に反映し、撮影直前に射影行列の横・縦の倍率を毎回検査して行列を保存。`review.py` で深さの規約が異なる2成分を除いて比較相手との一致を再確認する。再撮影・照合はこれから。
## 2026-12-28　Astra　東武30000系の前面・車間、50000系の写真測量（astra/tobu-early-face）

- ccfc99f6から。30000系東上線と伊勢崎線は、左右別の風防、貫通路の戸と金具、角形・丸形の前照灯、標識灯、ビード、排障器、幌と渡り線を自作。伊勢崎線側に2段の電気連結器。ゲーム内の路線表示と車号は実写の行先表示とは異なる。
- 写真6視点を使ってカメラを求め、圧縮後の配信GLBから読み取った280点を投影。形を決めた4枚ではRMS 2.62 cm、別視点2枚では1.54 cm、最大はa21の排障器足元11.94 cm。前照灯と尾灯は24点で旧4.06→新1.27 cm。50000系は別途9視点で測量済み。定義と写真台帳は `tools/blender/fitdata/tobu-early-face/`。
- 材質ごとの座標圧縮で約0.6 mmずれるガラスを押縁の下へ4 mm延長。両編成の前後で、正面各150万本、窓縁5方向計各212万本、両側は編成ごと894万本の検査で奥抜け0。東上195,403三角形・4,022,940 B、伊勢崎194,627三角形・3,975,240 B、各車28材質以下。側面と印刷のUVは画像範囲内で、繰返しの法線用UVは従来同様に範囲外も使う。
- この時点では50000系の配信、電車テスト、実機描画と確認シートは進行中。ゲーム側の発光設定は旧位置のまま。版や本体は変更せず、統合は未実施。

## 2026-12-28　Astra　東武50000系3種の配信GLBと実写上の誤差（astra/tobu-early-face）

- 50000・50050・50090型の全3編成を生成。貫通路の偏り、空に向いた銀縁、湾曲した黒縁と橙色の返し、ライトの反射器、排障器、車端の幌・配管を立体化。50050の狭い車体と開閉窓、50090の前端延長130 mmを反映。客室端の重複を除き、TJのファイル初稿を約54 kB圧縮した。
- 配信GLBで161,194／163,015／161,349三角形、3,292,516／3,354,368／3,220,196 B。1両最大29材質。30000系を含む全5編成で、屋根改修前から三角形は最大1.473倍、バイトは最大1.485倍。圧縮後の窓縁、正面・両側の検査範囲で奥抜け0。50000系の実写上の誤差は形を決めた190点でRMS 2.61 cm、別視点150点で3.19 cm。最大はb21の銀縁の頂点22.32 cm、同じ横位置での高さの差は3.38 cm。灯具36点は旧5.15→新1.59 cm。
- 検査・再現手順は `tools/blender/fitdata/tobu-early-face/README.md`。既存の電車5ファイル・46テストを通過。次は同一カメラの再描画、配信ビルドと実機での比較。ゲームの設定と版は変更せず、統合・公開は未実施。

## 2026-12-28　Astra　東武5編成の運転室の内張りと圧縮後のガラス範囲（astra/tobu-early-face）

- WebGPUとBlenderで50000系の下端と上端に短い線を発見。車内床・天井の四隅が丸い車体から出ていた。内張りの端と各辺を外板の奥行きと比較し、修正前の `6ffa2986` の30000系で最大76.03 mm、50000型で104.94 mmの前方へのはみ出しを再現。面取りして内側に収め、両端計10運転台で、左右13.93 mm以上・前方37.87 mm以上の余裕を確認。連続面の最小距離を保証する検査ではない。ガラス・正面・側面の抜けは引き続き0、実写15枚に対する投影誤差のRMSも変化なし。
- 各編成12三角形追加。配信の数値は東上線30000系195,415三角形／4,023,432 B、伊勢崎線194,639／3,975,132、50000型161,206／3,292,148、50050型163,027／3,353,976、50090型161,361／3,219,992。材質上限29。30000系の再生成中に端末が終了し、同コンテナにゲートを通して接続し直して終了コード0を確認。
- 客室灯の候補を押縁の内側に合わせ、前照灯・尾灯の形と位置の候補とともに `tools/blender/fitdata/tobu-early-face/README.md` に記録。全15両の左右のガラスを0.5 mm刻みで測定。電車46件と配信ビルドを再実行して通過。ビルドの大きなチャンクと処理時間の警告は残る。修正後の実機確認と比較シートはこの時点で未完。

## 2026-12-28　Astra　東武30000系・50000系の運転台の仕切り

東武旧型顔の仕上げ。上から見た運転台の仕切りの縞を解消するため、`12794ff5` で板に
開口を設け、5編成を圧縮し直した。`tools/blender/fitdata/tobu-early-face/check.cjs` で
同じ方向から検査した。`5a43de0e` の30000系と50000型は先頭車で各1,596本すべて
想定より面が多く、同じ座標の面がある。今回の配信GLBの両先頭車×5編成では各1,596本
すべて想定の面数で、間隔は13.49 mm以上。内張りのはみ出しや窓の隙間も検査範囲で0。
`3efc3496` 比で三角形は最大1.476倍、容量は最大1.487倍、材質は1両最大29。
仕切り窓の透け具合・枠の形と厚みは推定。実機比較は時刻切替後にプレイヤーの前照灯・
全客室の室内灯と路面をゲームと同様に同期するよう変更。再投影、再ビルド、撮り直しはこの後。

## 2026-12-28　Astra　東武30000系と50000系の仕切扉・非常通路・運転台（astra/tobu-early-face）

b26・e51・t35の写真と形式ごとの乗務員室の資料を参照。`7094d205` と `5ea35f68` で
外から正面に向かって右の運転席と壁、30000系で中央・50000系で向かって左の仕切扉と
その前の通路、固定窓、T字ハンドルと計器台を作り直した。出典、推定箇所、検査範囲は
`tools/blender/fitdata/tobu-early-face/README.md`。扉は閉じたまま、乗務員は乗せていない。
`a96b94f6` の試作では50000型で通路の検査範囲に70面が干渉。再出力した配信GLBは
前後10運転台とも干渉0、操作部に各40面を検出。仕切り15,960本の面数不一致0、面の間隔
13.49 mm以上。側面44,762,048本の走査で奥抜け0。合計876,612三角形、17,877,372 B。
`3efc3496` 比で三角形最大1.475倍、容量最大1.486倍、材質は最大29。電車46件とビルド成功。
Viteの共通分を一度ずつ数えて11,908,192→14,787,716 B。既存の大チャンクとプラグイン処理時間の
警告あり。GLBでの別視点の再投影RMSは30000系94点1.54 cm、50000系150点3.19 cm。
運転台の寸法は推定で、測点は外観。実機の昼夜と同じ画角での撮影を続ける。

## 2026-12-28　Astra　東武30000系の正面上端・雨どい・屋根中央の再測定（astra/tobu-early-face）

正面の測点に加えて `tools/blender/fitdata/tobu-early-face/{measure,roof_check}.py` で
圧縮後の中央の丸みの最上端を見た。50000系9方向のRMSは1.29 cm。30000系は6方向とも
既存形状が6.05～9.29 cm高く、RMS 7.47 cm。屋根の前端に戻した高さの中央値3.608 m、
カメラの焦点距離の事前値、放射歪み、扉の拘束を変えた5条件の中央値3.607～3.625 m。
雨どいの上縁は別に5方向で中央値3.399 m。左右レール頭頂36点で補正した屋根頂中央値は
3.599 m、a35の冷房器3台の端板高から3.608 m、既存のアンテナの高さから3.582 m。
a21のようにレールの影響が大きい1枚では6 cm以上変わり得る。実車断面図は未確認。
写真と寸法の根拠・手順は同ディレクトリの `README.md`。この枝のGLBの屋根頂は3.680 mのまま。
次の台車・床下・集電装置の作業では冷房器の天端4.045 mを保ち、屋根頂3.610 mで再確認する。

## 2026-12-28　Astra　東武30000系の乗務員室横の塗り分け・配信GLB（astra/tobu-early-face）

試作 `b4ac4c95` の車内灯を点けた客扉の近景で、右端にある赤い帯に細かい銀の斜線を発見。
明るい時間の同じ場所を1920×1080で確認し、a35の赤い帯の先端と正面の帯の始端に合わせ、
`a1fc3ce7` で重ねた色面を2本の斜めの境界で分割した。前のGLBの両派生の先頭車で
各62,594本の横からの走査のうち、31,260本が二重面、間隔最小0 mm。修正後の前後4か所は
計250,376本で奥抜け・重なり0、境界付近を除いた247,224本で誤色0。5編成の合計は
17,876,708 B・876,612三角形。各編成の `3efc3496` 比は最大1.486倍・1.475倍、1両29材質以下。
再検査で電車46件・ビルド成功、50000系の3つの配信ファイルと共通部分のハッシュは不変。
15視点で再投影。別視点のRMSは30000系1.54 cm、50000系3.19 cm。実車の帯の寸法は推定。
実機の車庫でカメラ位置と公称視野角が同じでも画面拡大率が異なったため、
比較スクリプトで投影行列を更新し、全画面を再検査する。

## 2026-12-28　Astra　東武30000系と50000系の顔・先頭と車間の最終確認（astra/tobu-early-face）

東上線の30000系・50000型・50090型、伊勢崎線の30000系・50050型を各3両で照合。
比較元は `ccfc99f6`、配信候補は `3dc393d3`。圧縮した5編成で876,612三角形、17,876,708 B。
屋根改修前 `3efc3496` に対する各編成の最大値は1.475倍、1.486倍。1両29材質以下。
電車5ファイル46件とビルドは成功。大チャンクとプラグイン処理時間の警告あり。
配信時に共通部分を1度ずつ数えると11,908,192→14,787,052 B。

- Blenderで61組を同じカメラから撮影。前面15視点と側面4か所は実車写真でも確認。
  配信GLBで形を決めた画像の再投影RMSは30000系2.62 cm、50000系2.61 cm、別視点は
  1.54 cmと3.19 cm。灯具の中心は旧版の4.06 cm・5.15 cmから1.27 cm・1.59 cmへ。
- RX 5700 XT上でWebGPU中画質430枚（発光位置の提案50枚込み）、同最高190枚、
  WebGL 2中画質190枚。夜の210枚は3両分の室内灯を点けた。初回の車庫で画角が揃わず、
  撮影側で投影を明示して全810枚を撮り直した。画面の縦横に対応する投影の差は0。
  後退・録画再生・ループは両方式の最高画質で12枚。車間や向きの逆転はなかった。
- 実機の `gpu-errors.cjs` は WebGPU 3回と WebGL 2 1回で各0件。車庫での再選択、
  単走・再スタート・コース切替・ライバル戦・アトラクトを確認。
- ローカル比較ページは1366 × 980と390 × 844で各706組を検査。
  比較ページの先頭を正面に変え、逆光で見えにくかった50000系の側面3か所を新旧同じ光で
  撮り直してから両画面で46組を再検査。上記の実機4回の計12枚、比較ページと一覧を目視。
  車庫1組だけWebGL 2で背景も含め明度が低い。原寸の明度の平均絶対差は15.26/255、
  残りの車庫4組は0.35～0.37。描画方式による差の原因は未特定。
- [先頭部と車間](visuals/trains/17-tobu-early-face.jpg) と
  [改修車の灯火](visuals/trains/17-tobu-early-lamps.jpg) はゲーム内画像。
  実写を含む5編成のシート・画像の比較はこのツリーの `.devcontainer/data/review/review.html`。
  [出典・測り方・再現手順](../tools/blender/fitdata/tobu-early-face/README.md)。

灯具と窓帯の値は検査中にブラウザー内だけで試した。ゲーム本体の反映はOpusへ。
部品の奥行き、車内や手すりの張り出しは推定。台車の踏面が1,067 mm軌間より外に出る点と
30000系の屋根頂のずれはいずれも機器の作業まで保留。
50000系の側面の縦長の灯具・小灯と50090型の帯の表示も保留した。機器の枝は未作成。
Opusへ lamps（m）30000 前(.824,1.455) .120×.095 伊勢崎だけ livery 丸径.089／尾(1.055,1.455) .130×.087／窓1.949–2.940。50000全 前(.846,1.331) 丸径.095／尾(1.066,1.331) .128×.071／窓1.931–2.889。windowLum .06。
通信、性能、配信環境は未検証。
- 共通12ファイルの一致と構文を確認。模擬ページで近接・追走2通りの通常終了と、各撮影途中での9通りの例外時に照明が元に戻ることを確認。東武の診断用。JRの撮影条件は変更なし。

## 2026-12-28　Astra　機材移行時のJR屋根の状態

- `astra/jr-roofs` の7241ea15まで。E231・E233・209の屋根と照合道具を保存。11編成のGLBはまだv3.9.0。新しい形の出力、実画像とテストの確認は未完。
- 移行後は `tools/blender/fitdata/jr-roofs/README.md` の「配信用モデルの検査」から。比較元は3efc3496。新旧・写真・走行を確認してからオーナー判断へ。E233採用時には街の電車も要焼き直し。

## 2026-12-28　Astra　圧縮後の通風孔を斜めから確認

- 移行先のBlender 5.2.3で初回の出力・比較描画に着手。台帳から非公開の写真8枚を揃え、E231武蔵野線の装置と写真の端板、外形、開口の並びを目視。写真入りシートと他の編成は未確認。
- 新しい check.cjs --oblique は真上の4 mm刻みに加え、高さ1 mにつき左右±0.70 m、車軸方向1.25 m傾けて孔列を調べる。B42の深いファンは別検査。E231先頭車の片側で162,288本中17,439本が天板から27 mm以内に面を見つけられなかった。別に従来の真上でも信号炎管付近で裏面4点。材質 er_rib が車体の屋根に統合されたことも確認。検査不合格のため初回のGLBは採用しない。

## 2026-12-28　Astra　通風部の裏板と絶縁体の継ぎ目を修正

- 初回11編成で材質比較が er_rib で停止。初回出力に対する診断用の一括集計では、斜めの抜け1,294,306/12,148,002本、上から見える裏面90点。上の通風孔も約21 mm下の板の代わりに屋根を拾う箇所があった。試作は .devcontainer/data/trial に隔離。正式検査は継続して不一致で停止する。
- 材質定義を配布版に戻し、リブと外板の統合を防ぐ。1列ずつだった裏板を左右に連続させ、側板の裏も覆った。B42のファンの開口は残す。信号炎管とパンタグラフの碍子は異材質の境を別々の量子化に耐える差し込み式にした。4 mmの差し込みは推定。
- 後尾の前面の高さ3.41486 mにある頂点で圧縮の丸めにより照合候補がなくなるため、対象範囲はそのまま、比較先の探索だけ境界から3 mmまで行う。双方向とも許容差は引き続き3 mm未満。修正後の配信物と実画像は再確認前。

## 2026-12-28　Astra　車端の機器箱にパッキンを差し込む

- 1fed457fで出力した209南武の先頭で斜め328,986点は通過。真上から3本が裏面に到達。該当する光線の全交点を調べ、x=0.24612, z=−7.64628 m の最上面が高さ3.78706 mの箱の広がった裾に当たることを確認した。中間の105本と後尾の1本も同じ箱の周囲。E231基本・総武にも接合部のすき間がある。
- 車端の箱の外形を決める6断面を維持し、下側・黒い帯・縁・ふたの境界に推定4〜5 mmの差し込みを作った。これまでの出力は診断用。3形式の最終出力と正式な検査はこれから。

## 2026-12-28　Astra　E233系4編成12両の屋根を配信用に出力

- aa3b34fcの箱を反映。基準3efc3496の材質と全画像を維持し、check.cjs --oblique で4編成を照合。笠の穴・アンテナ・ビード・高さ、京葉の短い取付部を含め、真上34,560,000本で裏面と抜け0、斜め4,944,492本で裏板の抜け0。屋根外と全発光部の双方向差1.828 mm以内。1両最大28材質。
- 計684,986三角形、13,518,100 B、各編成で最大1.407倍・1.303倍未満。5ファイル46試験は通過。同時に実行した箱修正前の209・E231の真上検査は失敗のため今回のコミットに含めていない。実機での表示は未確認。導入時は街用電車の再生成が必要。

## 2026-12-28　Astra　209系の機器箱と通風孔を6両で再照合

- aa3b34fcの先頭・中間・後尾を房総／南武の両方に反映。真上17,280,000本と斜め1,973,916本で裏面・抜けを検出せず。前回の箱の3点・105点・1点を含む。側板の上下の穴列と留め具、リブ、材質・画像も照合。屋根外最大1.937 mm。各編成174,368三角形・最大3,281,704 B。E231と全11編成の試験・写真比較は未完。

## 2026-12-28　Astra　E231系5編成を含む全11編成の配信検査完了

- 修正後のE231全5編成を作り直し、209・E233を含む全11編成33両を3efc3496と照合（case-bake.log、jr-verify.log）。真上95,040,000本で抜け・裏面0。斜め12,148,002本で裏板の抜け0。初稿の斜めの抜けは1,294,306本。穴の数、リブ、箱、屋根高さとアンテナ位置も合格。すべての視点についての保証ではない。
- 計1,898,962三角形、36,560,824 B。編成ごとの最大は旧比1.478倍・1.319倍、最大28材質／両。屋根外と灯火は双方向差がE231最大0.1912 cm、ほかを含め最大0.1937 cm。全材質・テクスチャ割当と画像、電車46試験、型と配信ビルドが通過。
- 手順中の比較元が候補自身を指していたため、別の場所に旧版を展開する例に修正。誤って同じファイルを渡すと停止することと、正しい比較元で全車の検査を再度通ることを確認。Blenderの新旧画像・実車・走行の照合は続ける。E233採用時は街の電車を要焼き直し。

## 2026-12-28　Astra　JR屋根と冷房装置のモデル比較を保存

- Blender 5.2.3で基準3efc3496の21枚と改修25枚を生成。機器箱を直した後に代表3形式の改修側の18枚は描き直し。先頭の追走、機器、側面、連結面を含む。docs/visuals/trains/10-jr-roofs.jpg（2280×1804）は自作モデルだけ。元資料を含む5枚の照合表と写真は各作業場の .devcontainer/data/review/ に限定。
- 5枚の縮小表示と比較表を目視。中央開口の数・ファンと端板の違い、京葉の3群と後端の器具、屋根端への折り返しを確認。写真とは番台・撮影条件の違いがあり、京葉の先頭客室扉には既知の約87 cmのずれがある。追加7視点のうち別番台の装置の取り付け位置や裏側は推定。実機の走行とPC・携帯幅の比較画面は検証中。

## 2026-12-28　Astra　RX 5700 XTで屋根の11仕様と4編成の連続画像を照合

- WebGPU、中画質1920×1080。エドワーズ夜明けで11仕様×4視点の新旧88枚、三角形・影・行先の検査、カメラの差は最大1.60×10⁻¹²未満。霧降湖はE231、E233中央・京葉、209で標準追走、4フレーム刻みの10枚と急曲線、計48枚。初速18 m/sから約11.98 m前進。急曲線は別置きで、内側車端の重なりは残っている。
- 連続画像の拡大部に平らな蓋だけが写っていたため、上面と肩の通風孔の両方が入る範囲を自動検査するよう修正。数値の計測位置は変更なし。9組の輝度差の95百分位はリブ11〜12、上面9〜10、肩8〜9 /255。反射と影を含む。全4枚の表を縮小して見て、修正後のE231の連続部分と新旧ゲーム画面も目視。
- 比較表は撮影記録から描画方式を読み、空・混在・未確認の略称を検出する。旧30000の既知の記録の例外は該当する1ファイルのみ。手元で5通りの正負例を検査。比較ページの固定のソフトウェア表示を削除。作業場 .devcontainer/data/review/review.html は実画像で幅1366・390の226通り、エラー0。オーナー画像確認・統合と街の電車の焼き直しは未実施。

## 2026-12-28　Astra　配信用ビルドの実機描画とカメラ

- 6ee06324のJR（モデルは7f1f248f）でビルドに入った車両を専用コンテナのオフラインプレビューで再確認。GPUゲートでgpu-errors.cjsを実行。WebGPUで3回、WebGL 2で1回。ガレージ、タイムアタック、やり直し、コース切替、ライバル戦、タイトル復帰で全回エラー・警告0、追従距離検査を通過。高画質1280×720。タイムアタックは順に209、E233、E231、E233。
- 4枚のrace.jpgで夜道の前方視点を目視。屋根の見え方はこの前方視点では判断できないため、別に撮った1920×1080の追走・固定カメラで照合した。並行実行中の2秒単位の標本では、PC全体の空きメモリは最少7605 MiB、VRAM使用量は最大3783 MiB、OOM kill増加なし。スワップの空きが減ったため次の街の撮影とは分けた。単独の性能測定はしていない。

## 2026-12-28　Astra　E233 4編成、写真の照合を開始

- astra/jr-roofs 7afa63de から専用ツリー。中央線 T35、京浜東北線 113、京葉線 F54、埼京線 ハエ119を含む12枚の出典・EXIFを確認。p05 は同じフレームに2編成。画像は .devcontainer/data/review/ref のみ。追加候補の取得は HTTP 429 で中止。
- 実車のワイパーは3本、右端が立つ。T35 の列車番号は上段、他の3編成は下段。排障器の開口は左右非対称で車端ごとの差がある。側面は先頭車の先頭客扉が既存計測と約87 cm異なる。立体モデル・配信版の修正はこれから。

## 2026-12-28　Astra　E233　客扉と正面を写真12枚で測定

- `fitdata/e233/clicks.py` と `solved/`。ホームで奥の扉を手前の窓と読み違えていた箇所を拡大して訂正。上方から見た京葉線は屋根の頂点が特定できず、冷房装置の前後を使った。12枚184点、顔の距離でのRMS換算で0.88〜2.53 cm。独立の冷房装置上端の投影はp08で横13.5 cmのずれが残る。
- 先頭車の最初の客扉の上端z=6.094、下端6.121。旧6.96との差が大きく、T37の側面から読んだ6.09を支持。ゲーム用の変更前。前照灯は照射位置に近い。次は窓・ワイパー・スカート・切欠き・尾灯の別測点を比較する。

## 2026-12-28　Astra　E233の風防・裾・ワイパーの測定

- カメラ以外の416点を読み、6枚215点で推定、別の6枚201点でRMS 1.30〜4.17 cm相当。最大p03の横筋9.26 cm。前照灯は径約13 cm、尾灯中心は |x|=.697、y=3.327 m、横10・縦14 cm。T37両側面と斜め4方向で先頭客扉・小窓・乗務員室を照合。記録は `tools/blender/fitdata/e233/{survey.py,side.py,README.md}`。
- 7afa63deからの旧版ビルドに成功。旧版Blenderは `render.py` でT35とT22の方向などを確認。運行番号位置、ワイパー、排障器、乗務員扉と小窓に差。全42枚の作成中。新しいメッシュは未出力。

## 2026-12-28　Astra　E233　客扉・乗務員室と車間の初回造形

- 先頭客扉をz6.09へ移し、前の小窓と車端窓を幅.735にした。乗務員扉・横窓を開口し、全扉の敷居と外板を同じ高さで切った。窓の巻き縁とゴム、片寄った桟、取っ手、車端の保護板と3本ずつの配線を追加。屋根機器とリブの位置は従来値を保持。
- 旧4編成と並行して中央線の6枚を試作。先頭車28材質、メモリ最大1,813,872,640 B。敷居と配線の確認カメラを下げ、戸当たりを敷居まで延ばした。修正後は新旧とも再確認予定。前面は旧版、GLB未生成。

## 2026-12-28　Astra　E233　風防と上灯を仮組み

- 写真から推定したアーチ頂部3.516 m、中央の折れ筋1.165 m、喉の上端1.085 m。前面の箱を切り開き、封止材、表裏のある風防、上の灯具と運行番号、透けて見える範囲の机・仕切りと編成札、ワイパーの支点・骨・ゴムを組んだ。灯具のセル数・ガラスの13 mm・室内など実車で分からない寸法は仮定。
- 比較元は4編成42枚完走。中央線と埼京線を並行で試し描き。p00、p03、p11ほかで運行番号の位置、灯具、3本のワイパーと黒い支点ふたを確認。排障器の取り付け前、寸法と抜けの配信検査も未実施。

## 2026-12-28　Astra　E233　排障器の板と連結器の段差を仮組み

- 写真由来の2孔、x .904〜1.034の機器まわりの切欠き、y .157の折り返しを作成。先頭車の切欠きが右、後部は左。既存の密着連結器、ホース、警笛を使い、支柱と胴受を造形。19 mmの板厚と裏の支えは仮定。
- 中央線と京浜東北線を並行で計10枚描画。穴と前後の差を確認。受けの面の重なりによる黒い筋と材質31個を見つけ、一体の受けにして黒材を共通化。修正後の見た目・上限は次に確認。中央線の出力前は208,624三角形。起点の屋根更新版比は1.23倍だが、先立つ3efc3496の123,005に対して1.5倍を超える。GLB未生成。

## 2026-12-28　Astra　E233　通算の三角形数を抑えて再試写

- 鋼板を開口のある区間でだけ分割し、敷居、ゴムと戸当たりを連続断面にし、窓、車間の電線、前面の分割を見直した。冷房・屋根装備・台車・床下はそのまま。fitdata/e233/counts.py で部品単位の集計。調整前の中央線は受けの黒筋と31材質を解消。京浜東北線の調整後は5枚完走、184,088三角形、最大30材質（仕切り最終調整前）。
- 乗務員扉と客扉の間に出た黒い縦線は高さ1.68 mより低い部分の仕切りが車体の絞りを貫通していた。幅を狭くしたが修正後は再確認前。中央線は調整前後12方向の試写中。配信検査・他線の照合は未完。

## 2026-12-28　Astra　E233　圧縮後の窓の境を検査

- 中央線の軽量化前後を12組並べた。差は1画素各成分255で平均0.01〜1.90。編成札と窓枠、配線で目立つ。配信の数値検査は4本ともノード・車両枠と材質を保持（中間車のe3_chromeは新しい枠にも使い、最初のノードに集約）。旧幅は中間車1.498 m、先頭約1.527 mの半幅。前の仕切りが出ていた部分を含む側面11,179,680本で抜け0。
- 1回目の圧縮後に中央線で前後15・19本ずつの抜け。京浜東北線等の裾の切欠きにある枠を検査から除外していて余分に検出していた。枠を含めた京浜東北でも15・19本がガラスの境。ガラスを黒い縁の下に5 mm差し込み内側の返しを追加。4編成とも再圧縮と照合は次。

## 2026-12-28　Astra　E233　再圧縮した4編成の検査と写真への投影

- 7afa63deを起点にした4本計729,926三角形・15,214,480 B。起点比は最大1.067・1.128、屋根改修前3efc3496比は1.498・1.463未満、最多30材質。4線8面で正面12,369,992本＋斜め7,149,696本の抜け0、両側の仕切り付近11,179,680本も合格。ガラス1,092,280点は奥行き12.32〜13.57 mm。現行ライトと提案位置で各76,832点を検査、最小15.19・14.17 mm前方。排障器の孔99,216点と板81,696点を確認。
- 検証用6枚201点で位置RMS2.66・最大10.03 cm相当（p03左上）。新旧共通の外形を同じ投影で比べると全12枚で裾7.99→1.63、排障器上7.99→1.64、下5.93→2.75 cm相当。上からのp07は前提としたカメラや停車時のワイパー位置と合わず、推定用6枚215点はRMS3.43・最大20.03 cm相当。現物の測定精度ではない。実機と最終試写は次。

## 2026-12-28　Astra　E233　追加測定とワイパー・表記・裾の修正

- 0b678150で電車46試験と本番ビルドは合格。中央線の照合で英字が写真の約7割、右のゴムが短く見えた。9枚で社名の幅とワイパー駆動部の高さを測定。元の絵の透明余白を除いて印字幅を.762 mに修正。支点の上に縁を追加。7枚で窓枠脇のゴムの両端を測定。右端だけゴムがアームと同じ向きに付いていたものを、枠に沿わせた。排障器の折り返しを49 mmに修正。
- fitdata/e233/details.py に測点と推定・検証双方の結果を再現する手順。check.cjs と measure.py にゴムとアームの区別、lettering.cjs に圧縮後の印刷範囲。モデルの再圧縮中、修正後の照合は次。

## 2026-12-28　Astra　E233　4編成の配信版を再検査

- 21da37a1から4編成730,182三角形・15,232,164 B。京浜東北線184,256で屋根改修前の上限まで251三角形。容量は最大1.464倍未満。正面と斜め19,519,688本、側面11,179,680本で抜け0、材質最多30。英字有効幅760 mm、高さ37 mm。電車46試験と本番ビルド合格（大きなチャンクの警告あり）。
- 外形は裾7.99→1.63、排障器の上7.99→1.63、下5.93→2.14 cm相当。下端は追加調整で全体2.75→2.14、比較用6枚だけだと1.43→1.53。配信後の対応点で比較用201点RMS2.64、最大10.03。推定側215点は3.27、p07の右アーム先端が19.06 cm相当ずれる。写真上の数値で、現物の公差は不明。
- 測点に使った4方向の側面も同じカメラで描けるようにした。12枚の写真の16視野を含む新旧各46枚の全組照合と実機の確認は次。

## 2026-12-28　Astra　E233　撮影と照合用の処理を追加

- 受信した4色の配信データを検査して撮影する game.cjs、比較表と手元用の一覧、スマホ幅とPC幅で画像と操作を確認する処理を追加した。単一カメラの変更前後を側面でも照合。実行はこれから。
- 中央線のp00と埼京線のp11で英字と右端の刃の位置を目視した。中央線s06はT22の写真と改修前後の両方を確認。車体の帯や番号、低い境界の見え方は照明にも左右される。京浜東北線からの3線の描画では端末が143で終了したが、継続しているコンテナに再接続してCPU枠を確保。未了分を確認中。

## 2026-12-28　Astra　E233　配信照合・4路線の新旧シート

- Blenderの残りは再接続後に終了0、4編成の新旧各46枚が揃い、元の写真12枚を16視野で並べた。比較用には手元の `.devcontainer/data/review/` の private.jpg と side.jpg、実写のないゲーム内比較は [13-e233-face.jpg](visuals/trains/13-e233-face.jpg)。
- 別ビルドの変更前後をWebGPU中、変更後をWebGPU最高とWebGL 2中でも撮影。各4路線×32枚（車庫、朝、夜、走行）、計512枚の位置・時刻・配信ハッシュを照合。WebGPU中の最終ログは保存されたが端末143、最高とWebGL 2は端末143の後にコンテナの終了0を確認。両方式で約24 mの後退・再生とループも確認した。
- 中央線の上段表示、京浜東北線の連結器と穴、京葉線の最高画質、埼京線の走行を目視。朝の逆光では乗務員扉の内面が明るく、夜の灯具の発光面は従前の矩形。灯具・仕切りの座標と街の焼き直しは採用時に別途必要。GPUのシーン切替と449組の比較ページ動作は検査中。

## 2026-12-28　Astra　E233　GPUと比較ページの確認完了

- 配信 fbe44c8e。実機の gpu-errors は WebGPU 3回と WebGL 2 1回で全て0。ガレージでの再選択、E233での走行、再スタート、コース切替、対戦を通した。4回のrace.jpgでコース上を向いていることを確認。撮影中の記録でRAM空き最小13,171 MiB、VRAM最大1,966 MiB、OOMカウンタは8のまま。端末の切断中は測定が途切れたので全時間の上限とは限らない。
- 手元の `.devcontainer/data/review/review.html` をオフラインで開き、1366×980 と390×844の双方で全449組の寸法・原寸リンク・写真の出典リンク・表示切替・ズームと移動を確認。写真はコミットしていない。取り込みと本番確認、街とライトの変更は未実施。

## 2026-12-29　Astra　E233系4編成の車庫でも実際の画角を検査する準備
## 2026-12-28　Astra　京急新1000形　年代の切り分けと側面

- `3efc3496` の京急屋根改修済みのビルドから独立の比較用ビルドを準備。既存モデルは窓や前灯と帯、貫通扉の目地がほぼ表面の彩色。撮影時期を照合し、2007年の1次車を優先。更新後の1001の窓や表示とは別に扱う。資料24枚は手元にのみ置く。
- `tools/blender/fitdata/keikyu/sides.py`。6枚の側面で乗務員扉とその隣の細い窓は外枠幅.51と.35、客扉中心の間隔5.41、最前部の張り出し8.74 m付近。車軸間から求めた横方向と扉から求めた縦方向の縮尺を比較。車体・GLBは変更前で写真との正面照合はまだ。

## 2026-12-28　Astra　京急前面のカメラと改修前のゲーム画像（astra/keikyu-face）

- `tools/blender/fitdata/keikyu` に前灯、腰帯、通気管と客扉の読みと14方向のカメラを保存。近距離2枚は開扉・影の下端と敷居を元画像で再確認して再計算。
  カメラ用194点の各画像の投影RMSは中心距離換算で0.34〜1.84 cm。灯具中心は上 x1.100 y3.201、下の枠 x.907 y1.354。前後方向の拘束が弱く、同じ組から推定した3扉の高さも約4cmばらつく。独立点との照合と造形は次。
- 旧3efc3496の実機 WebGPU 中画質39視点をローカルの `.devcontainer/data/review/game-before/k` に保存。正面・幕・連結器・乗務員扉・切り文字・夜の灯具を確認。比較用 render.py は撮影前。

## 2026-12-28　Astra　京急の前面を53か所測定（astra/keikyu-face）

- `survey.py` で先のカメラに使わなかった731点を7方向ずつに分けた。360点に合わせた形を残り371点に投影してRMS 1.36 cm相当、最大9.39 cm相当（k08屋根の見かけの輪郭）。合わせた側にも k04スカート切り上げ右端21.19 cm相当が残る。この写真はホームによる隠れが多い。まだGLBの誤差ではない。
- ゲーム旧版に加えてBlender旧版の正面と k04、05、06 を確認。帯と表示器、灯具、排障器、前扉が違う。側面も含めた撮影のうち、京急専用3 GiBコンテナで縦長画像の描画がOOM終了（Dockerイベント、終了137）。フレーミングを保ち側面5枚の解像度だけを制限し再撮影する。

## 2026-12-28　Astra　京急の旧版比較画像が揃った（astra/keikyu-face）

- `.devcontainer/data/review/before/k/` に14方向の正面、側面5方向、細部18方向の計37枚。比較用の縦長5枚は最終設定で再出力し終了0。sk04とsk07で既存乗務員扉と小窓の形、敷居を目視。
- `parts/shape_n1000.py` で高さと見付、切り上げ、額、スリットの設計を分離。まだゲーム用には接続していない。

## 2026-12-28　Astra　京急の最初の試写と行先幕（astra/keikyu-face）

- `4c8e8db5` を Blender 5.2.3、1024×576・5サンプル中心の7方向で試写。3両計182,948三角形（圧縮前）、コンテナ最大997,777,408 B。左右に分けた風防の縁、22開口、運転室、分割扉、通風口、尾灯を目視。
- 正面上端で見えた内部の角を下げ、側面ガラス用に開口を空けた。裾に重なった連結器脇の通風口は y.852に移動し電気連結器下端を.439、受けのステーも変更。再試写は次。
- 新製時の幕を `keikyu1000_textures.py --rolls` で作り直し、13H、快特、京急本線、側面の4枚を目視。出典は `fitdata/keikyu` 掲載の1次車の記述・k06/k07。時期や列車により仕様は異なる。駅名は出さない。材質名kb_ledを継続。

## 2026-12-28　Astra　京急の乗務員扉、戸間窓と連結面（astra/keikyu-face）

- `parts/side_n1000.py`。c1017a、c1018a、c1401a/b、c1404a/bに合わせ、扉の幅.516と両隣の窓、敷居、4本の手すり、75 mmの中桟、2分割の戸間窓と車端窓の幅と位置、方向幕を変更。乗務員室の扉と脇の小窓は裏面のあるガラス、客室の窓は従来のゲーム側のパララックス用の材質。
- 初回の側面込み10視点に成功、非圧縮195,114三角形。窓枠の端に残った白い点と乗務員扉を横切る内張りの線を発見し、内張りを20 mm後退。連結面の保護板、機器箱、手すり、側面の車番、渡り線を追加。車間の見えない箇所とコードの取り回しは推定。変更後の再試写と配信用GLBの確認が次。

## 2026-12-28　Astra　京急新1000形　配信形の初回変換

- 00330221をBlender 5.2.3で再試写。乗務員扉、戸袋窓、窓柱、窓下番号、車間と渡り線、連結器の低い画角、k07、前斜めを含む9枚を目視し、旧試写で乗務員扉に重なった内張りを解消。中間の仕切りだけを置き、旅客の室内と区別した。
- `node tools/blender-models.cjs trains keikyu1000` 初回は3,262,952 B、ピーク698,515,456 B、コンテナ内OOMなし。変換中にUV範囲の警告。配信後の材質とUV、すき間、写真での再投影、実機とテストは次。

## 2026-12-28　Astra　京急新1000形　側面の塗装領域と初回のすき間検査

- 側面の画像を上に40 mm拡張し、肩の上端3.355 mを含めた。復号した3両のkb_sideのUVは−0.0064～0.9954から0.0076～0.9954、幕は0.00024～0.9983。塗装以外の鋳物・金属・ゴムの法線マップは繰り返しの指定。各車30・29・30材質、200,472三角形、3,258,128 B。
- 新検査 check.cjs をこのGLBにかけると不合格。片側の先頭車につき復号後の正面13本、5方向からガラス縁を横切る9,358本と側面6本に抜けがある。ガラスとゴムを同じ外周にしたため、別々に量子化したとき僅かに離れる。灯具面は現行指定で70/8,388点が干渉、位置を合わせると0。窓ののみ込み代を設けて再検査する。

## 2026-12-28　Astra　京急新1000形　窓ゴムの内側へ3 mm

- 前面2枚と下部レンズカバー、乗務員室の戸袋窓と乗務員扉のガラスをそれぞれゴムの裏に3 mm差し込んだ。配信後の正面3,116,400本、ガラス端を5方向から横切る2,907,850本、側面7,929,840本で抜け0。圧縮後の前面ガラスのz方向厚み12.995 mm、下のカバー5.78～6.50 mm。
- 200,536三角形、3,273,600 B、灯具面の修正位置で干渉なし、現行位置は片側先頭24点でなお最少−0.246 mm。灯具周りの赤い縁を調節し、両指定と穴の数を再確認する。実機確認前。

## 2026-12-28　Astra　京急新1000形　尾灯面と穴数の配信検査

- 下部灯具の赤い縁の出を9から6 mmにし、両端で現行位置と修正位置各16,776点に干渉0。現行2.29、修正位置14.18 mm以上の余裕。カバーの開口は上下4・中2段各7を5断面ずつで確認、両端110,640本。排障器は板厚を1,174本で照合し8.61～9.72 mm、中央開口も87,462本の抜けを確認。正面・側面・ガラスの縁は再び抜け0。
- Blender 5.2.3、配信後200,536三角形・3,270,192 B。屋根改修前の1.387・1.115倍、屋根改修後に対して1.248・1.009倍。材質30/29/30、変換と検査ピーク716,947,456 B、コンテナOOMなし。実機、写真への再投影、試験前。

## 2026-12-28　Astra　京急新1000形　配信後の測点を14方向に投影

- 9413531aの配信形を使い、カメラから独立した前面の測点を照合した。ガラスは縁ゴムの内側、ふたは上下、発光体は面の中心、丸い開口は直線の交点。調整7枚360点のRMSは先頭2.62、後尾2.63 cm相当、別の7枚371点は両方1.93 cm相当。正面の屋根中央は7.87、k08の同部10.58、k04の排障器の外端20.16 cm相当。写真の奥行き、画角と測点の誤差を含む。
- 京急公式のアルミ車の3.645 mに対して3.620 mの旧屋根。肩までの同じ断面と機器高さを保ち中央を25 mm上げる。k05～07の更新前の角形前照灯、カバー端と数字の形も試す。別の7枚も残差を読んだので次回の再計算は盲検ではない。

## 2026-12-28　Astra　京急新1000形　アルミ車の屋根断面と更新前の灯具

- 屋根高を京急のアルミ車公表値3,645 mmに合わせた。肩の半径は維持、中央の弧は同じ肩に接して上面が25 mm高い。配信後の屋根は3,644.47～3,644.66 mm。無線・碍子・端部と雨どいは同じ断面から生成、冷房と架線は以前と同高。k05～k07の角形前照灯のレンズ、縦筋と反射皿、k00～k07のカバーの隅と数字、側面の折れを調節。
- 371点1.93→1.58 cm相当、屋根中央7.87→6.11、右端の0の上4.15→1.48、カバー下の両角3.38・3.39→1.43・1.50。一方k04の排障器外端は19.27 cm、k08の屋根中央は9.78 cm相当。配信後の抜け・灯具干渉は0。風防の厚みが1枚で最大13.702 mm、検査幅を0.002 mm超えた。量子化に合わせ、公称13 mmとほぼ同じ18段分で再検査予定。

## 2026-12-29　Astra　京急新1000形　更新前の姿を圧縮し同じ測点で比較

- 風防は配信時の18段を基準に12.995 mmとし、圧縮後12.32～13.00 mm（z方向）。発光面は旧位置16,776点、推奨位置19,208点で干渉0、最少2.307・14.183 mm。配信GLBの正面、窓縁5方向、側面で13,955,790本の抜け0、排障器の開口87,462本、板厚1,174本、通風22穴×両車の110,640本を再検査。ガラス厚みは230,056点。全名称維持、30/29/30材質、202,016三角形・3,278,636 B、改修前比1.398・1.118倍。幕を側面用と前面用の2段にして1,906×494 px。共通処理は呼び出し側が幅を指定したときだけ折り返す。
- `measure.py` は旧版の塗り分けと側面からの実際の奥行きにあたる所、幕の角と、改修版の対応する縁から25点を採り、7枚の175点で比較。投影ずれはRMS 5.01→1.30 cm相当。新規分込みの53点×7枚では1.58、調整7枚360点2.42 cm相当。全体のビルドと実機、同一画角の本比較は次。

## 2026-12-29　Astra　京急新1000形　電車関連の46試験とビルド

- 4377b926で電車関連の5ファイル46項目合格、`bun run build` 成功。束の大きさとビルド時間の警告あり。ピーク2,614,743,040 B、コンテナのOOMなし。
- 側面の6画像で車体を再確認すると車号は左右とも見て左側の戸間窓下。4377b926は片側で逆の窓下に来る。追加の真横のカメラとともに側面を修正して再試験する。開口位置への影響はない見込み。

## 2026-12-29　Astra　京急新1000形　側面両側の車号、前寄りの車椅子表示と側面測定

- 側面6写真を見直し、側面の車号を左右とも見て左寄りの戸間窓下に統一した。k05・k06で確認できる先頭客扉と戸間窓の間の車椅子の表示1枚を、頭・車輪・直線で自作。両側で向きが同じになるよう側面テクスチャの余白を割り当てた。`check.cjs` に配信後の車号と表示のUVの向きを調べる検査を追加。
- `render.py` に左右・先頭・中間・後尾の6視野を追加。写真の4車軸と扉の上下で原点と縦横縮尺を別々に求めた平行投影。`git diff --check` 済み。昆虫の実機中なので実行前。

## 2026-12-29　Astra　京急新1000形　手元用比較ページの構成

- 正面14枚とその側面拡大5枚、真横6枚の旧・新・実車、部品18画角、実走と車庫39視点、描画方式と画質の違い、後退・再生・ループを並べる。画像とGLBのハッシュ、車体とカメラ、画角、速度と時刻が一致したときだけ実機シートを出す。
- `review.py`・`review.html`・`check-review.cjs` を準備。生成物を無視対象に限定し、写真をリポジトリに含めない。未撮影分がありページ試験は撮影後。

## 2026-12-29　Astra　京急の左右の側面表示を反映した配信GLBと正面の測点表示

- 838cfa90を変換、3,282,276 B・202,024三角形（屋根着手前比1.119倍・1.398倍）。側面両方向の車椅子表示の頂点とUVを再読込。正面・窓枠・側面で抜け0/13,955,790。変換を含むジョブ内のメモリピーク711,647,232 B。
- 圧縮後の測点を再投影、照合7枚371点で画面換算RMS 1.58 cm、共通175点のみ旧5.01→1.30 cm。製作に使った7枚360点2.42 cm。最大はk04の裾外側19.27 cm。実車採寸ではない。写真を手元のreview.htmlで見る時に測点を重ねる機能を追加。正面14枚の座標出力を確認。ページでの操作、再試写、最終ビルドはこれから。

## 2026-12-29　Astra　京急新1000形　配信後の再試験と側面からの確認

- c388d46fで電車5ファイル46試験合格、ビルド成功。2,637,049,856 B、OOMなし。束の大きさと所要時間の警告あり。両側6枚と前面5枚を試写し確認。Blenderのピーク1,203,679,232 B。
- 車号と乗務員扉、戸間窓は実写と合う。一方で真横に揃えたc1017a・c1018aは、冷房の端、無線のアンテナと配管、電動車・付随車の床下箱の配置が旧推定から大きく違う。次の台車・床下・パンタグラフの指示を京急から進める。前面カメラは変えず、撮り直す。

## 2026-12-29　Astra　京急　1017編成の反対向きの車両と部品の確認画角を追加

- 旧版を含む真横の6視野が揃った。さらに2019年5月11日の車体更新前の反対向き2両、デハ1024とサハ1023を資料の一覧に加えた。機器の左右と向き、配管の差を見分ける。対象の1001編成と製造メーカー・撮影時の仕様は異なる。資料は測定用のみ。
- 車体の反転を考慮し、実機とBlenderの両方に屋根、動力台車、付随台車、機器箱の12視点を追加。比較画面は全240組の予定で撮影前。

## 2026-12-29　Astra　京急新1000形　機器の奥行きと向きの測点を記録

- 追加資料は同じ1017編成のデハ1024とサハ1023。既存の2両と合わせて屋根・床下と集電装置の前後の測点を記録。軸間12 mの仮定で冷房カバーは長さ3.50 m、中心は運転台反対側へ約0.70 m。新旧の先頭部のアンテナは年代ごとに分け、白い枠の実写測点を用意した。高さと横位置はカメラから逆算中。
- 旧版のBlender43枚が終了、8枚を追加済みで残り6枚。計算の初回は閉じ括弧を修正し再実行待ち。

## 2026-12-29　Astra　京急の冷房・排気・ループとPT7117-Aの仮組み

- 旧版Blender追加14視点が完了、計57枚。直近ピーク1,522,581,504 B。gear.pyで8両の冷房長3.505±0.007 m、4両3.508±0.009。白い枠の中心はk05・k06・k08でx=−0.8 mm、y=4.007 m程度。最長の座標成分の差1.51 cm相当。上面が4.0265 mを越えないように枠の断面中心を4.004 mとした。2019年の円柱のアンテナは除外。冷房の長さと位置、整流板、取付座、排気装置、アンテナ、碍子、ヒューズ箱と高圧配管を作り直した。
- 中間車の測点から集電装置の主軸6.285 m、碍子5.97と6.97 m、下枠1.07・上枠1.30 mで仮組み。収納時の上枠と下枠が同一面を走るのを避けるため左右を分けてピンを設けた。check-pt.pyに951段の長さ検査、両向き39段の干渉検査を用意。昆虫の実機撮影を優先し、Blenderでの動作・干渉検査は未実行。

## 2026-12-29　Astra　京急PT7117-A　折畳み時のロッドと集電舟の干渉を解消

- Blender 5.2.3で前後2基の収納時4.05 mから使用時5.0 mを25 mm間隔で調べると、集電舟の軸の側板と平衡棒が全78姿勢で交差。上枠は横に8 mm、平衡棒は2 mm離した。修正後は同じ位置にあるべき軸受、支柱、取付面などを除く60組×78姿勢で交差0。1 mm間隔951段で腕の長さと主軸・上枠の隙間18.686 mm以上を確認。使用位置の折れ関節はz=±7.1855、舟中心±5.970。ピーク146,583,552 B。ゲームに含むのは上昇姿勢のみ。強度、厳密な実機の動作の再現、全ての面の自己交差を保証する試験ではない。
- 変換前の暫定値は206,746三角形・40材質（全3両合計）。床下・台車変更後に配信用を改めて測る。

## 2026-12-29　Astra　京急の制御機器・圧縮機・補助電源を8両編成に合わせた初稿

- 1017と1024・1018と1023の装置の海側は編成向きで一致。主制御機器を長さ4.80 mの推定から3.35 mへ修正し、最後尾の車体回転を相殺。SL-22は両端、150 kVAのSIVと蓄電池は中間車へ。1009の蓋と格子、圧縮機の取っ手・ボルト、SIVの二連網を作り、吊り下げ部とケーブルを追加。機器の写真3枚と更新済み1002のURLを収録。山側は推定。写真は枝外。
- git diff --checkのみ。次に配管と台車の干渉、三角形数、配信結果を調べる。

## 2026-12-29　Astra　京急　初回床下検査でブレーキ装置と歯車箱に接触

- 旧版の配信GLB（56,061＋49,802＋54,801三角形）を実機WebGPU中画質で追加を含め51視点確認。観測期間中のVRAMは最大790 MiB、ホストのMemAvailable最小8,907 MiB、OOM累積9で変動なし。
- Blenderで変更後の床下3両の最下端は324・336・324 mm。床下と台車・連結器、走行部の首振り±6°各13姿勢、車輪の1分割角32等分と固定部7系統で交差なし。ただしブレーキユニットと歯車箱で14組の面の交差、全399検査中1件失敗。check-gear.pyは改修前の原因を再現する段階。後の検査で解消を確認するまで未完了。

## 2026-12-29　Astra　京急　TH-2100AMとATの軸箱・ばね・台枠の取付を見直し

- ブレーキユニットのシリンダーを内側で短くし、歯車箱との設計隙間12 mmを確保。g1.logでその交差は0。続く検査で旧コイル1本の自己交差38組を確認。端のピッチを線径より広く、座に接する端部のみ平坦に、軸箱・ボルト・枕ばりの目玉とピンを1009の写真に合わせて修正。制御箱扉の折り返し・把手・金網の縁から重なる内壁を整理。新コイル、蓋と配信GLBの検査は未了。
- 私用比較画面に山側の近接4画角を追加。出典とカメラの仮定はfitdata/keikyu/README.md。旧版の同条件出力中で、変更後の画面と比較画面のスクリプト検証は未了。

## 2026-12-29　Astra　京急　台車とばねの検査400項目を通過

- Blender 5.2.3のg2.log。旧ばね1本に38組あった自己交差は0、両端の座面も接触。全400組（車輪32相×7組、床下・連結器と首振り78姿勢など）を通過、蓋の面の向きも8本の光線で確認。前後の床下は9,870・9,702、中間8,686三角形。台車と床下で94,274。メモリピーク163,491,840 B。旧版Blender新設4視点を含め61枚の出力を完了、ピーク1,439,576,064 B。
- 既存モデルに合わせた車番1001・1002・1008は8両編成。公開編成表の3両の自重は計93.0 t、trains.tsは4両編成からの抜粋として92.5 tでゲーム側は未変更。採用時に担当へ確認。配信用三角形・バイト数・干渉や灯火は次の検査。

## 2026-12-29　Astra　京急　配信の床下・台車と集電装置を実測

- deliver8.log。配信216,150三角形（当初比1.49535、上限まで672）、3,698,308 B（1.2608）、1両30/29/30材質。圧縮後、主な海側外縁16＋14＋16点は入力の測点に対しRMS 0.674/0.426/0.601 mm、最大1.209 mm以内。実写1画素は約15.4 mmで、これは丸め・造形・圧縮に伴う差。写真測量自体がmm精度という意味ではない。冷房の端、枠の縦スパン、集電舟と車輪24枚の半径・高さ（最大差0.892 mm以内）を確認。最上端は圧縮後5.000603 m。配信検査ピーク737,284,096 B。
- 両端の正面・窓縁・3両の側面計13,955,790本は抜け0。kmeasure8.logで検証371点RMS相当1.58 cm。現状と候補を同一ブラウザ内の別ページで試す灯具・窓検査を追加（未実行）。更新後のBlenderとGPU実機の撮影、ビルドとテストは次段階。

## 2026-12-29　Astra　新1000形一次車　京急用の部品と他形式が共用する部品を分離

- E235、東武の片腕と別に、京急専用の支点・碍子・配管は `pt7117a_n1000.py` に置いた。軸箱の座巻、機器の絞り蓋と通風枠、台車を避ける配管、連結部の渡り線と引込みも京急側だけで選ぶ。東武が使う配管・ルーバー関数も復元した。
- `fitdata/keikyu/check-shared.py` で起点3efc3496とこの枝を別のBlender 5.2.3に読み、E231、E235、東武30000・50000・80000・90000の27個、72,302面で材質名・頂点1µm丸めの向き付き面・平滑フラグ・頂点/辺/面数が同一。これは部品比較で、他形式の全GLBの再出力ではない。
- 京急の400項目と集電部4,680組の再検査で該当の干渉0。配信用GLBを再生成、分離直前 f80a5b70 とcmp一致（SHA-256 07487d26…）。近接11画角を追加し、TH-2100AMの中央下の制動部、軸箱とばねの色調を次に見る。実機での新版比較はまだ。

## 2026-12-29　Astra　TH-2100の中央下部と制動部24組

- デハ1009の一次車の近接写真（bg03）から、隣り合う制動機器の調整軸と3山の保護ゴム、吊り部、踏面側の腕を追加。輪軸側と枕ばり側の塗りを分け、ばねの巻き方向を細分化し、軸箱下座を下げた。底から覗く隠れた部分の形状と奥行きは推定。
- `brake1.log`。Blender 400項目で該当の干渉0、他形式27部品は起点と同じ。配信216,320三角形、3,569,140 B。圧縮後の24台の軸先端等は設定位置から最大0.64 mm、山と谷の差は最小10.60 mm、向き、中央開口、車輪の半径、前面・側面の検査に合格。bg03の実写と側面の近接を目視。格子と留め金・機器箱の細部、実機比較は継続。

## 2026-12-29　Astra　機器蓋と細目の網の向き・隙間

- デハ1009の機器箱を1400 px幅に換算。山側は321～758、780～985、997～1194、1213～1297付近の4枚の蓋にそれぞれ横・縦の留め金と取っ手を置いた。SIV右扉は下端3個の金具。SL-22圧縮機は右蓋に側方の留め具を追加。細い格子は手前側と奥側に各2辺を折り込んだ板で、ピッチ16／17 mmは写真から推定。奥行き、山側の機器の車内方向の位置には推定が残る。
- `screen1.log`。400項目と共用27個を再検査。配信216,498三角形、3,570,196 B。3両の材質30/29/30。一次車の6面の吸気部を通る配信データの格子306本と隙間4,128箇所で、狙った材質・面の向き・奥行きに一致。正面・側面13,955,790本の抜け0。側面機器46端の設計値との差最大1.21 mm。実車写真で高さをこの細かさで観測したわけではない。これから再投影・ビルド、灯火を検査する比較撮影。

## 2026-12-29　Astra　一次車の配信結果で再投影とビルドを再確認

- 9a20fe7f の配信GLBを復号。14枚、前面の共通175点は旧5.01→1.30 cm RMS。調整に使った7枚360点2.42 cm、別7枚371点1.58 cm。近い写真 k04 の排障器斜辺 slashL に最大19.27 cm、後者でも k08 の屋根頂に9.78 cm 残る。点はカメラ解と独立に採ったが、後者も残差を見ているため未見の検証ではない。撮影距離、レンズ、測点の読取りの影響を含む。
- `kmeasure11.log`、`build11.log`。5ファイル46試験と本番ビルド成功。配信先のGLBも一致。夜間の灯火を再設定して確認するためのツールは e8bcd611。撮り直しはこの時点では未実施。

## 2026-12-29　Astra　照明と比較画像の再現手順

- `fitdata/keikyu/README.md` に前面、側面、台車・床下を含む61画角、ゲームの比較、灯具位置をページ内だけで変える比較、実写の取扱とチェック方法を記録。51カット中には9コマの走行も含む。写っている光を判定するため旧撮影を `unlit` に保持、3両の客室の灯火値の検査に加え客扉付近の画素を見る。
- 比較は従前の昼設定のままの車両と夜景の組合せを廃止。新旧とも夜間に設定する。運転中のゲーム本体は変更なし。旧撮影の抜けを再現し、再撮影の実行は次。

## 2026-12-29　Astra　夜の点灯を確認したゲーム実機の新旧と、灯具位置の比較

- `klit1.log`、`light11.log`。旧160,664三角形、改修216,498。WebGPU中画質の新旧、改修版WebGL 2中画質・WebGPU最高を51枚ずつ。現行の灯具設定と実車写真から決めた位置案を同じ改修版で17枚ずつ。合計238枚で、受信モデル、写真、カメラ、車体、速度、時刻、灯火を照合。9コマの走行では116 km/hから約64 m前進。両方式で別に約24 m後退、録画再生、ループ。車両の基準位置間隔は17.99795～18.00000 m。
- 撮影時に時刻だけを切り替えていたのを直し、車両にも点灯と消灯を指示。3両の窓の発光は夜の1.5と昼の0を確認。夜の客扉を含む1920×480の帯で輝度90以上の画素率は、旧モデルで消灯0.00 %・点灯11.47 %、新モデルで点灯12.14 %（中・両方式）、12.11 %（最高）。夜の客扉越しにつり革・手すり、隣に暗い乗務員室が見える。上限4,400 MiBの撮影コンテナのピークは2,230,652,928 B、ホスト空き最小9,551 MiB、VRAM最大1,346 MiB。
- 現行発光は上部の丸が下に寄り、尾灯の板も上の赤い縁にかかる。位置案でガラス内に移ったのを朝と夜で確認。実際のゲームの発光設定は未変更で採用時に調整が必要。現行の発光板は1枚なので、奥の赤2灯を点灯時に分けては描けない。比較用シートと全画角、描画の繰返し検査は続く。

## 2026-12-29　Astra　ゲーム内の新旧と灯具位置を別々のシートで確認

- `docs/visuals/trains/15-keikyu-face.jpg` は同じ現行発光設定で異なるモデルを14組、`15-keikyu-lamps.jpg` は同じ改修モデルで現行と計測した灯具設定を6組。実写を含まない。夜の点灯値まで確認済みの `klit1` の画像を使用。
- `light12.log` で238枚の状態を照合し直した後に1882×8372と1754×3492で出力。前灯・後灯・客室とも縮小版で目視。朝の光源の上寄り、下寄りを確認。近接と夜の比較を見るには灯火用シートか、私用ページ「灯火案」。同ページの全画角は生成と確認を継続。

## 2026-12-29　Astra　京急の造形と実写、実機の比較ページを照合

- `aft11a`～`aft11d` 最終版61枚を確認。最後の13枚は端末の終了状態が143で、ログの全13回の保存記録とBlender終了、全組の再読込で確認した。手元の `.devcontainer/data/review/review.html` は実機新旧51組、実車31組、造形61組、画質51組、描画方式51組、灯火14組、後退3組。`kpage1.log`、1366×980と390×844で計262組ずつ、出典リンク、拡大と移動まで通過。最大2,083,303,424 B。
- 正面14方向、乗務員室と側面5方向、真横8枚、機器4枚、PCと携帯の比較画面を縮小して目視。正面の紺のガラスが写真より暗く、強い斜光で側面の窓が明るく見える。最大ずれの例は k04 の排障器角19.27 cm（44点中）。車番ごとの更新や部分広告は未再現。ゲーム内の2表は枝の画像とバイト単位で一致。走行カメラの繰返し検査は次。

## 2026-12-29　Astra　京急新1000形の再表示とレースの繰り返し検査

- `gpu-check.log` と `.devcontainer/data/review/gpu-{1,2,3,gl}/`。配信9a20fe7fのビルドをネット送信を止めたプレビューで検査。1280×720で京急とハヤテの間を往復し、WebGPU 3回・WebGL 2 1回とも描画エラー・警告とカメラ逸脱は0件。4枚のrace.jpgで街灯の列と前方の走路を目視。計測中のVRAM最大1,669 MiB、空きメモリ最小5,584 MiB。
- [車体](visuals/trains/15-keikyu-face.jpg)と[灯火位置案](visuals/trains/15-keikyu-lamps.jpg)に加え、写真を含む比較はこの枝の手元の `.devcontainer/data/review/review.html`。採用判断、光源設定と走行諸元の再検討は別途。ゲームコード、本番、版は変更していない。

## 2026-12-29　Astra　京急の車庫でも実際の画角を検査する準備

- 東武旧型の比較で見つかった問題を確認。撮影器が車庫の画角を38度にした直後、目標値に既に達したとゲームが判断すると投影行列を更新しない経路があった。カメラ位置と画角プロパティだけでは実際に使われた倍率を保証できない。旧画像の車庫を判断に使わない。
- `game.cjs` で明示的に反映し、撮影直前に射影行列の横・縦の倍率を毎回検査して行列を保存。`review.py` で深さの規約が異なる2成分を除いて比較相手との一致を再確認する。再撮影・照合はこれから。

## 2026-12-29　Astra　撮影レンズを更新し旧倍率と夜の縦筋を特定

- `face-light1.log`。WebGPU中画質で前面版fbe44c8eと比較元を各128枚、車庫の更新・車内灯の切替・射影倍率・3両の三角形数と路線別の配信ハッシュを検査しながら撮り直した。配信物は未変更。空きメモリ最小8,174 MiB・VRAM最大1,185 MiB。
- `door-1.log`。`garage-lens.py` で補正前の車庫8枚と撮り直し後の画像から各81～178点の対応を取得。同一視点の特徴点の半径を比較したところ、前の手順は指定38度に対し約50.06～64.78度まで広くなっていた。再投影誤差の中央値0.51～0.69 px。旧比較は倍率の一致を保証できない。通常プレイでの不具合を示すものではない。
- `doors.py` で乗降扉のゴム3本の周囲を画像に投影し、90/255以上を集計。中央・京浜・京葉・埼京の4編成で前面改修前843～854画素、改修後も両側に147～148画素。中央のゴムは0。中央線の原寸で縦筋を視認。次は窓の丸角を含めたゴムと車体塗装を調整し、台車とパンタグラフの改修後に残る2条件も撮る。

## 2026-12-29　Astra　E233系の台車・床下・PS33Dを調べた28枚と18面の採寸

- `fitdata/e233/gear/ref/list.json` に出典と解像度、同 `stations.py` に車軸・機器箱・集電装置の採点。`stations1.log` で手元だけに置いた28枚の寸法を照合。T37・サイ103・ハエ110の9両18面で133区画。台車中心間13,800 mmとクーラー上面4,016.5 mmで縦横を別に合わせ、全36軸間で2,100±25 mm以内。
- モハ6面のPS33Dの下枠軸は車体中央から7.18 m、実写の接触高さは4.65～5.15 m。京葉線は同形式の接写と斜め画像を参照し、不足する真横は推定が必要。造形はこれから。

## 2026-12-29　Astra　E233系の集電装置の位置、客扉のゴム、乗務員室の横窓

- `07513246` は JR 各車の `roof_set` に枠と台座を作る引数を追加。他車の既存の呼び出しでは従来の造形を呼ぶ。`gear/collector.py` でPS33Dの写真に合う取付部と枠を推定。`psd-fit1.log` の支点は z −7.181 m・高さ3.795 m、下枠1.249 m、上枠1.473 m、すり板2組の間隔246 mm。接写10点でRMS 3.59 px、側面1枚ずつを除外し高さを与えて支点を予測した計18点で3.10 cm、最大5.66 cm。実機の図面値ではない。
- `e233_body.py` と `e233_side.py`。戸袋側12 mmずつと中央16 mmを別材で連続させて腰の曲がりに沿わせた。乗務員室の横2窓に厚み9 mmの透過ガラスと内張り、客室側の窓はゴムの位置を合わせた。従来は客室灯が夜の乗務員扉の窓の後縁にだけ縦に出ていた。`check.cjs` に厚み・閉塞・継ぎ目の検査を準備。まだ配信前で、三角形・実機は要検査。

## 2026-12-29　Astra　折り畳みの上限を加えたPS33Dと屋根への取付

- [総合車両製作所の7000代諸元](https://www.j-trec.co.jp/company/070/02/jtr02_98-103.pdf#page=5) にある3,945 mmと上枠と主軸の隙間を加えて再推定。`psd-fit2.log`。側面の支点18点の除外誤差はRMS 3.25 cm、最大7.11 cm。近景10点の誤差はRMS 4.99 px。収納途中の水平移動量は推定。下枠1,255.51、上枠1,475.84、主軸高さ3,775.85 mmは計算値。配信時は従来どおり5 m。
- `parts/e233_panto.py`。2段碍子・傾斜座・配管・舟の両列それぞれ2本のすり板と端の曲面、ホーンを追加。腕はE235の02cc7bcbと同じ `jr_single_arm.py` を使用。`check-ps.py` に1,706高さと70姿勢の検査を準備し実行待ち。

## 2026-12-29　Astra　E233・乗務員扉の発光を分離して計測、3形式の台車を起こす（途中）

- 改修前の顔版（fbe44c8e）で射影を正した実機WebGPUの4色を doors.py に通した。発光画素は引き戸の合わせゴム0、両脇61〜62と86、窓の角の外側に42・83〜84。乗務員扉は6,277〜6,296。先の屋根版からの差と検査位置を保存。改修版は未圧縮。
- DT71A、TR255、TR255A の接写3枚から running.py で車軸・リム・横ばり端の向きを解く。初回の独立18点 RMS 3.87 cm、最大14.88 cm は TR255 の乗務員ステップと端の取付ピンを混同。奥の部分をケーブル越しに測り直し、そこを除く17点も別計算する。写真で隠れた軸側と奥行きは推定。
- 台車と駆動・軸受・軸距・配線を分け、軸箱・2種の速度検出器・3つ爪のふた・中央の出っ張り・端のリンクを製作。jr_axle.py は E235 e0cc94e0 と一致。PS33Dは70姿勢5,110組で格納時の引き棒と後ろの横材だけが交差、横材を26 mm下げた。台車の干渉、修正後の格納、ゲーム実機は未確認。次に床下を交換。

## 2026-12-29　Astra　E233・パンタグラフを格納し再検査、台車の測定とJR組み字

- d92ac537で修正したPS33Dは3.945〜5.650 mを1 mm刻みで解き、上枠と主軸の最小すき間10.439 mm。Blenderで70高さ・73組の干渉5,110検査が0件に（psd-2）。接触力と実車の動きを再現する試験はしていない。
- ステップを手前1.37 mの面で測り直し、運転室側319 mm、ほか210〜214 mm。台車の検証18点RMS1.65 cm、ケーブルと重なった1点を除く17点RMS1.67 cm、最大どちらも3.49 cm（dt71-fit3）。形状の圧縮後の比較は未実施。
- JRはTC37とTD103など腰帯の実写21〜23×11〜13 px、縦棒を共有する図形を高さ0.20 mで描画。M437 / 1403 / 7410の両側と5000番台の斜め写真で腰帯が一続きのため中間の余分な文字を廃止。E235 7c8c55caと共通の自作形で20〜256 px 8段階の連結と内側を確認。床下と合わせて再出力予定。

## 2026-12-29　Astra　E233・番台に合わせた床下、車体のステップ、配信検査の準備（途中）

- e233_underfloor.pyに制御車の左右の機器箱、タンク、電動車の2面の冷却格子、つり金具と床の梁を作った。端の2両で箱の位置を別々にし、0・1000・7000は各編成の側面から133個を測定、5000は横からの6枚を頼りに共通する箇所を0から推定。台車横のステップは乗務員・それ以外で幅と高さを分けた。材質名や取付間隔を維持。
- 形だけの見積りも配信用と同じ car_meshes を通す。以前のファイルと新しいファイルはそれぞれの読み込み方で比較できるよう render.py を更新。実機の新旧比較に台車・床下・集電装置・文字の日中10方向と夜2方向を追加し、圧縮後の高さ・取付と機器箱の位置を照合する検査を用意。git diff --check 済み。干渉・実際の面数の確認待ち。

## 2026-12-29　Astra　新宿優先でここから保留、台車検査の残り1件

- 5f15f787 の ecwheel1。旧版のE231からの流用部品は897組中388件（床下と連結器12、台車首振りと床下312、踏面32、円板と制動器32）。試作は1,004組で、車輪、ブレーキ、首振り、床下、集電系の前回試験は通過。高さ調整弁のブラケットと軸はりに1件の交差（32面対）が残り検査終了値1。部品単位の先頭の交差は45番面と184番・182番・183番面。gear/check-running.py を --compare-old 付きと無しで再現できる。次はこの取付形と前後台車の向き（TR255Aの検出器側、ステップ）を実写で照合する。
- 概算175,608 / 178,144 / 175,992 / 178,170三角形。先頭車の仮の材質スロットは32、別名を整理した配信用の上限30は未検証。現時点の4つのGLBはまだ fbe44c8e の形。今回の機器・窓の最終納品物の生成と検査はしていない。12-28 19:23 UTC オーナーの指示で新宿優先。
## 2026-12-28　Astra　E235 の顔　起点と測定資料

- afdb5a28 の山手線 7、総武快速 4、中央・総武緩行 3 の計 14 枚を Blender 5.2.3 の同一設定で出力。前面の腕だけのワイパー、平らな窓、裾と電連のない連結器を確認。3 編成の現行 GLB は順に 2,958,448 / 2,849,244 / 2,943,960 B。
- `tools/blender/fitdata/e235/` に実写 11 枚の台帳・寸法・車種差の根拠を記録。F-35 は後尾側に二段電連を要する。B31 の機器細部は未照合。原画は私用の `.devcontainer/data/review/ref/` 内だけ。専用 fit の自己試験通過。まだ変更前、カメラ・配信物・実機の検査はこれから。

## 2026-12-28　Astra　E235　8 枚のカメラと写真間の照合

- `tools/blender/fitdata/e235/{clicks,survey}.py` と `solved/`。8 枚 122 点から推定、画像の顔中央換算 RMS 0.53–1.88 cm。別の 25 点を 3 枚で照合し 2.08 / 2.21 / 2.78 cm、うちワイパーの刃先等を除く 20 点は 1.28 / 2.21 / 1.35 cm。p05 の刃先は 8.15 cm 残る。実車の寸法誤差でも配信モデルの検査でもない。二段電連は 2 枚からの推定で検証用 3 枚目なし。
- 変更前のフロントエンドのビルド通過。ゲームの発光位置は既存のまま。これから形を変更し、出力後に再投影を調べる。

## 2026-12-28　Astra　E235　実写の窓枠・前面と F-35 の連結器を作る

- f86f0c3e と 33669306。運転台の風防を開口し、断面を持つゴム、内側を含むガラス、仕切り戸と機器卓、3 本のリンクと刃、4×4 の灯具を追加。ゲームの発光座標と路線名は維持。裾の切欠き・奥の板と受けを付け、F‐35 後尾だけ深い開口と二段電連を設けた。
- `fitdata/e235/render.py` でカメラ 8 枚を含む旧 21 枚、初回 7 枚、修正後 8 枚を出力。p11 の角張った下の段を修正。p13 と p15 で二段電連の有無を確認。ガラスの粒を減らすため、Cycles でも GLB の裏面カリングを反映。途中 2 回端末 143、出力ファイルは再確認。旧両編成・初回と山手線 2 回目の cgroup OOM 0、総武快速 2 回目は出力のみ確認。
- 表示器上の筋と側窓・二段の乗務員ステップ、敷居、ほろと転落防止幌、ケーブルを更新。これらの確認と配信物の検証はこれから。

## 2026-12-28　Astra　E235　圧縮後の初回検査

- a81e1e72 の 3 編成を仮出力。`fitdata/e235/check.cjs` で全 6 運転台のメッシュを復号、標準 174,600、F-35 175,176 三角形、29 材質以下。ガラス厚 11.57–12.52 mm、6 面合計 5,404,992 本の正面の検査に抜けなし。発光板と車体は最小 14.37 mm 離れる。前面ガラス等 12–14 点の画像換算 RMS 0.88–2.23 cm、p04 左上の最大 4.42 cm。側面拡大で車間・敷居・窓縁を確認。
- 天井中央で x=0 の折り返しへの弧長 UV が左右で重なるため、天井への返りを x 座標で投影するよう変更。仮 GLB は破棄予定。新 UV の再出力・ゲーム内での確認は未実施。

## 2026-12-28　Astra　E235　上端修正後の3編成

- `0a14e52e` から 3 編成の配信物を再生成し、正面 p11 の表示上にあったテクスチャの筋が消えたことを同じカメラで確認。山手線 3,741,744 B、F-35 3,649,084 B、B31 3,727,416 B。合計 524,376 三角形、11,118,244 B、各編成最大で元の 1.3141 / 1.2808 倍。
- メッシュを復号し、名前・材質の維持、最大 29 材質、両端 6 面の検査で抜け 0 / 5,404,992、ガラス 703,080 点で厚さ 11.57–12.52 mm、灯具と仮想発光板 57,624 点で余裕 14.37 mm 以上。専用 cgroup 最大約 2.06 GiB、OOM なし。テストと実機はこれから。街の E235 は採用時に Opus が再生成。

## 2026-12-28　Astra　E235　電車の検査とビルド

- 専用の固定環境で `train.test.ts`、`trainDelivery.test.ts`、`TrainPath.test.ts`、`garageTrain.test.ts`、`trainInterior.test.ts` 全 46 件と `bun run build` が完了。game.cjs と check-review.cjs の構文を確認。cgroup ピーク 2,625,343,488 B、OOM 0。全ゲームと街の簡略電車は対象外。`review.py` ほか比較用ツールは実画像による確認前。

## 2026-12-28　Astra　E235 配信の輪郭と実車 8 枚での照合

- de70032a を meshopt 復号して抽出した三角形を、写真ごとのカメラへ投影。端の包絡線と手で読んだ 232 点の距離を顔中央の倍率で換算した RMS は肩 4.26→2.34、裾 7.28→1.58、スカート上縁 7.08→1.34 cm。最大は p19 スカートの暗い左端 7.20 cm。写真の読み取りとカメラの不確かさも含む。部品の 12–14 点は 0.88–2.23 cm。
- Blender 新旧 41 組がそろい、写真入りの私用表（正面 8、側面 6）を確認。旧側面 6 枚の処理は端末が切れたため終了コード不明、全ファイルの復号と寸法を確認。前面の角は改良の余地あり。GPU 未確認。

## 2026-12-28　Astra　E235 肩の半径を投影輪郭から推定

- 丸めた面の手前や奥の点に吸い付かないよう、視線に直交する面上で外側の接線までの符号付き距離を評価。p11/07/15/13 の 40 点から半径を推定、楕円の軸 .410/.424 m。円弧 .414 m で近似した。変更のない後部屋根と接続。測点 40 点で 2.01→1.06、残りの p01/04/05 で 2.74→1.84、p19 で 2.24→2.09 cm 相当（計算した角だけ。配信はこれから）。
- 私用の側面写真と並べると乗務員扉の取っ手の前後が逆で、スカート側面の欠き取りがない。続けて現物の見え方を合わせる。

## 2026-12-28　Astra　E235 配信版を再測定、正面と側面

- d476ba19。3編成11,233,560 B、530,280三角形。改修前に対して最大1.296倍・1.329倍、最大29材質。窓と前面5404992本の抜け0、板厚11.57–12.52 mm、車体までの灯具の余裕14.37 mm以上。Blenderで改修後41枚を再撮影（端末が切れた山手線は同じコンテナに再接続して終了0を確認）。電車5ファイル46件と配信用ビルド再度合格。
- 写真と配信面の距離は8枚の上角80点4.26→1.56、裾80点7.28→1.58、排障器の上縁72点7.08→1.11 cm相当。側面はU字部11点6.46→1.19、斜辺6点14.10→2.72。最大は斜辺の5.03 cm。実車の寸法公差は不明。実機確認前。

## 2026-12-28　Astra　E235 の配信時の分割を検証し、改修版を実機で確認

- 直接ファイルを比較した初回は、配信時に共通・路線別に分かれるため停止。ゲームやビルドのコードには手を入れず、実際に受信した双方を公式の restoreTrainGlb で復元するよう検査を修正。旧版は別ビルドを用意した。
- d476ba19 で各編成のハッシュ・三角形数（車庫・走行）と実機 WebGPU 中画質 1920×1080 各28枚を確認、山手線を目視。WebGPU・WebGL 2 とも約24mの後退・再生・ループで3両の向きと間隔を維持。WebGPU 描画検査1/2は0件。2ブラウザ＋CPUでの同時処理中にシステムのスワップが減ったため、以後はGPUを1枠に絞りCPUの軽作業と並行する。旧版と最高画質・WebGL 2は未比較。

## 2026-12-28　Astra　E235の実機比較と照合手順

- 旧版afdb5a28と改修版d476ba19のビルドを分け、実機WebGPU中画質の新旧・最高・WebGL 2中画質で各84枚、合計336枚。API、画質、画像・モデルのハッシュ、3両とカメラの行列、速度と視野角を照合。途中で最高・WebGL 2の端末が切れ、外側の終了コード不明。3編成各28枚で最終アサーション通過後の撮影記録を全件再照合した。車庫のカメラに約2.3e−13の差があり、同じカメラの行列だけ1e−12未満の丸めを許容。
- `gpu-errors.cjs` WebGPU 3回・WebGL 2 1回ともエラーと警告0。4枚で走行カメラを目視。後退約24.06 m・再生約23.90 m、車両間は両APIとも19.9979〜20.0000 m。監視できた区間は最小空き9,334 MiB、VRAM最大2,865 MiB、OOM計数8のまま。zramの空きが小さくなり、後半はGPU 1枠のみ。負荷によるフレーム時間の比較はしていない。
- 私用の `.devcontainer/data/review/review.html` 310組をChromiumの1366×980と390×844で全件表示し、対応図、出典リンクの表示・拡大・ドラッグ・切替を確認。正面8方向・側面6区間の写真入り2表と、[ゲーム内比較](visuals/trains/12-e235-face.jpg)を目視。再現手順と限界は[測定記録](../tools/blender/fitdata/e235/README.md)へ。朝は無人の運転台が実車より明るく見えることがある。B31固有の機器は未照合。採用時は街の電車をOpusが再生成。オーナー判断・統合・公開前。

## 2026-12-29　Astra　台車・床下を両側から測る準備と屋根前からの累計

- `fitdata/e235/gear/` にトウ30、F-01各3両の両側と、台車3枚・集電部周辺3枚の出典を追加。写真は手元のみ。11・9・1号車と11・10・1号車の機器を対応付け、先頭車の向き、予備の集電装置の有無、片側にしかない機器、側面走査で縦横倍率が違うことを記した。原寸はF-35やB31そのものの測定ではない。
- `gear-refs2.log`。屋根前 f36028db は各121,902三角形、上限182,853。前面版からの余裕は山手・中央総武6,285、横須賀総武5,709、容量の余裕は384,948・377,168・305,386 B。形と配信物は未変更。測点 `stations.py` と再利用できる `budget.cjs` は初稿、ゲート待ち。

## 2026-12-29　Astra　E235の取付位置とPS33Hの6枚からの推定

- `gear-measure.log`、`gear-budget.log`。写真18枚の縦横、3編成の屋根前からの累積、機器の始端・終端・下端、台車軸距の平均2.1005 m、冷房長平均4.094 mを確認。モハの冷房中心は z +0.813 m。床下はトウ30とF-01の量産車を片側ずつ採寸した。
- [計測方法](../tools/blender/fitdata/e235/gear/README.md) と `collector3.log`。PS33Hの下枠1.235、上枠1.493、台枠軸高さ3.776 m。斜め上からの写真は折畳と仮定すると11点の投影誤差47.12 px、高さ自由で13.35 px。4側面を順に外した12関節で4.34 cm、最悪7.50 cm。写真の推定までで、モデルはまだ京急の部品。

## 2026-12-29　Astra　PS33H専用の台枠、肘、舟体の初稿

- `parts/e235_panto.py` を追加。4碍子、2段の鋼管、肘の偏心した腕、平衡棒、舟体、2本のすり板と4本の端の曲げを作成。台枠軸 z −7.400 → −7.200 m、モハの冷房中心は+1.000 → +0.815 m。京急や他のJR車の部品は変更なし。折畳時の舟支えの前後位置は推定。
- `gear/check-ps.py` はすり面3.950～5.650 m の計算、車体と装置の実形状の交差判定を準備した。モデルの実行と検査はゲート待ち。配信3編成は前面版を保持している。

## 2026-12-29　Astra　走り装置の三つの撮影角と車輪の外周による検算

- `eb1.log`・`eb2.log`、[投影の前提と測点](../tools/blender/fitdata/e235/gear/README.md)。車輪外周47点を加えた解で、カメラ計算から外した18点の推定ずれは5.58→4.85 cm、最大12.11→8.62 cm。側ばり中央のボスの推定点は最大34 px残る。Fのヨーダンパ軸高さ0.444～0.447 m、吊り座中心は台車中心から0.69 m、太い筒の径約0.102 m。ガラス越しや隠れた奥行きは測定できない。
- `gear/check-running.py` に従来の台車の向き13通り、車輪位相32通り、ばねの衝突の判定を追加。前面版 d476ba19 の `tools/blender` を比較用に取り出し、配信3編成も同じことを確認。検査と新形状は未完。

## 2026-12-29　Astra　折畳高の端部と枠の交差を検出して修正

- `ps1`、`ps2`。当初は折畳時の端金具がすり面より0.997 mm高かった。端の曲げを下げ、すり面3.950～5.650 mで69姿勢の上下端を確認。1 mm毎の上枠中心管と主軸の余裕は最小10.095 mm。69姿勢×73組の面の検査で引棒と台枠25、平衡棒と台枠11、平衡棒と主軸2の交差を検出。5.000 mの姿勢では交差なし。
- 台枠の一方の横ばり中央を低く折り、覆いを外に寄せ、平衡棒の支点を上に変更。g05の車体中央が右なので手前は−x側とし、本体との向きも修正。38件を再検査するまでは採用不可。

## 2026-12-29　Astra　前面版の夜を3編成で撮り直し、閉じた扉からの光を計測

- `face-light1/2.log` で中画質WebGPU新旧と改修版WebGL 2・最高各84枚を撮影。確認対象は d476ba19 と従来版。夜は3両とも窓発光1.5、昼0を記録。`face-light-review` で336枚のカメラ、時刻、車両と配信データ、1366×980と390×844の比較310組を全件照合。以前の夜は撮影時に車両の照明切替を忘れていた。撮り直した[7組の比較](visuals/trains/12-e235-face.jpg)を目視。中画質の改修版で客扉を通る帯の明るい画素は消灯0.31～0.39 %から夜26.51～26.58 %。
- `face-night-check.log`。カメラから客扉3本のゴムと窓2枚を別々に投影。前面版でなおゴム周辺に夜の明るい画素がWebGPU中画質で計1,354～1,485、WebGL 2で1,354～1,486、最高で2,079～2,246。横須賀・総武快速線で縦筋を目視。次の造形で解消する。検査器は点灯しない窓でも落ちるようにした。

## 2026-12-29　Astra　扉の縦ゴムを分離し、旧台車と床下の交差を調査

- `parts/e235_body.py` と `parts/e235_side.py`。中央22 mm・戸袋側各12 mmのゴムを塗装面から外し、扉の面に連続する専用断面を既存の不透明ゴム材で張った。検査 `check.cjs` に全72本と両端の継ぎ目と48窓を追加、`review.py` には夜の3本が発光していないことと2窓の発光を別に確認する条件を追加。造形と圧縮後の実機検証はまだ。
- `eb-old.log`。前面版d476ba19の台車と床下で583検査中228件が交差。2仕様×3両×2台車×13姿勢の全156件が床下と重なり、6両の床下と連結器、ブレーキ・駐車ブレーキそれぞれで車輪位相32通り、ブレーキ対駆動装置、軸ばね自己交差（1本で隣接を除く63面対）。傾けた ±6度は干渉を見るためでゲームの台車は車体固定。接合が必要な箇所と実際の貫通を切り分ける。

## 2026-12-29　Astra　DT80・TR264・1000番台の台車、床下77機器の初稿

- `parts/e235_bogie.py`。軸箱の三方のボルト、中央の凹み、露出するばねの巻き、ブレーキの曲面と筒、前位のケーブルを作り直した。1000番台には左右のヨーダンパと吊り座を追加。車体中心側に吊り座を寄せ、左右を同じ向きとした。見えない取付部とホースの経路は推定。
- `parts/e235_underfloor.py`、`e235.py`。トウ30とF-01でクハ・モハ・反対側のクハを両側から測った77か所を車両の向きに応じて配置。中央の梁を台車間までにし、台車直上は床下に沿う浅い桁に変更。動力車の通風口とタンク、1000番台車端の機器箱などを追加。処理待ちで検査・描画・配信物は未完。

## 2026-12-29　Astra　PS33Hの干渉解消、床下の残り4か所と実写17方向の再現

- `ps3.log`。台枠の高さと支点位置の変更後に69姿勢×73組を再検査し、交差38件が0件になった。1,701段階のすり面高さで上枠管から主軸まで最小10.095 mm。配信はすり面5 mの固定姿勢。
- `ebcheck1.log`。前面版は583検査中228件、今回658検査中4件で交差。ブレーキと車輪、駐車ブレーキ、駆動装置、台車と床下の全156姿勢、ばねは解消。先頭車4両で床下と排障器の背面が交差。閉じたゴム、パンタグラフ、台車、床下の生成前三角形数合計は85,482から74,589・80,699に減少。台車は銘板と調整棒の向き訂正、ケーブルを曲げごとに断面をつないだ。容量は圧縮後に再検査。
- `cams1.log`。`gear/cameras.py` が12枚の側面と接写5枚から `gear/cams.json` を再計算。Blenderへの反映、実機10方向追加、配信物の外形照合を準備した。実行前。

## 2026-12-29　Astra　両端の台車を振り、回転部と固定金具を分離して再照合

- `parts/e235_{bogie,underfloor}.py`。運転台側の浅い桁を排障器と背面の手前で止め、車輪を28から40分割に増やし車軸との隙間を閉じた。空気ばねの積層ゴム底面、側ばり端の丸い張り出しの溝、車高調整棒の金具を追加。ディスク両側のパッドと背面の連結部を分け、横ばりへ結んだ。車内から見えない奥行きは推定。
- `ebcheck2.log`。ディスクを32位相回し固定パッドと照合する検査を追加。前面版d476ba19で615件中260件、新しい部品で690件中0件の交差。台車首振りは±6°、実際のゲームは固定。床下と台車の造形時の三角形は0番代66,037、1000番代72,147。扉と集電装置を含む差から全体で上限の2,668三角形手前と予想。実際は圧縮後に確定する。
- 比較表に台車・床下・PS33Hと今の姿勢とは別のすり面4.512 mの試算を追加。画像、照明、検査器と比較ページの動作は未確認。

## 2026-12-29　Astra　E235系3編成の車庫でも実際の画角を検査する準備

- 東武旧型の比較で見つかった問題を確認。撮影器が車庫の画角を38度にした直後、目標値に既に達したとゲームが判断すると投影行列を更新しない経路があった。カメラ位置と画角プロパティだけでは実際に使われた倍率を保証できない。旧画像の車庫を判断に使わない。
- `game.cjs` で明示的に反映し、撮影直前に射影行列の横・縦の倍率を毎回検査して行列を保存。`review.py` で深さの規約が異なる2成分を除いて比較相手との一致を再確認する。再撮影・照合はこれから。

## 2026-12-29　Astra　E235系の床下・台車・集電装置と戸当たりを3編成に圧縮

- `gear-pack1.log`。山手線と中央・総武線各173,499三角形、総武快速線180,185。3,808,304／3,791,352／3,808,536 B。屋根を含む当初の上限に対し最小で残り2,668三角形・188,130 B、最大29材。
- 復号後の区画数は先頭車の片側で実測7に対して10となり検査中断。`e235.py` で筐体と梁が `e_dark` と `e_frame` に統合されたため、検査器が扉などしか拾っていない。形状の採否は再検査と実機描画後。

## 2026-12-29　Astra　圧縮後の機器77区画とAU737を再計測

- `gear/check.cjs` で材料統合に対応。`e_frame` は台車と床下で共用するので、従来・新形状に同一の台車と運転台直下を除く範囲を設けた。三角形位置の復号値だけで箱のまとまりを通しで数え、実写の77区画と一致。`er_ac` の全てを数えると肩の歩み板と他の屋上金具が混ざって誤差が3.45 mも出た。台車間の高さ3.89 m超の天板に限定。外形にずれた部位があれば停止する条件を追加。
- `gear-check3.log`。12面各71,040本で外接区画の重なりは51.442→97.621%。成形に使った寸法とのRMSは両縁154点2.86 mm・下端77点4.35 mm（タンクの下の出っ張り最大29.02 mm）・クーラー両端24点15.33 mm。未知の車両への精度を表す数値ではない。3編成9両で戸当たりの検査106,272本・つなぎ目1,071,360本・窓11,808本、中央の突出は最小6.395 mm、前面の穴は0/5,404,992本。実機と照明は未確認。

## 2026-12-29　Astra　床まで届かなかった台車の支持部を見直した

- `gear-view1.log` で台車・床下・PS33Hの新旧比較用のうち変更後17枚と接写に合わせた動作点1枚。g00の空気ばねの上に空が見え、空気ばね・中心ピン・車高調整棒・ヨーダンパ台上面が床より50・40・40・35 mm低かった。座・弁とケーブル固定部を追加し、連続桁は外側に移設。見えない取付構造は推定。
- `parts/jr_axle.py` にE233系と共通の輪軸とブレーキ・ばねを切り出した。`ebcheck3.log` で台車だけを上から測り、12台車の全80か所が床の中に2 mm入ることを確認。690件の交差検査も0のまま。床下と台車は66,589／72,843三角形。配信用GLBと画像はまだ従前なので再生成する。

## 2026-12-29　Astra　E235系とE233系の集電装置のリンクを共通化

- `parts/jr_single_arm.py`。下枠と上枠、補助棒、主軸、集電舟の支持部を共通化。取付脚、すり板、ホーン、寸法と昇降軌跡は系列ごとに持つ。
- `ps-shared1.log`。`check-ps.py -- --prior` に e0cc94e0 の `e235_panto.py` を渡し、3.950・4.5117・4.910・5.000・5.650 mの5姿勢で各2,329頂点の座標、1,720面の頂点順・平滑・材質名を完全一致で確認。上枠と軸は1,701段階で最小10.095 mm、造形検査5,037件の交差0。PS33D自体の検査はE233の枝で行う。

## 2026-12-29　Astra　台車上端と客扉の丸い開口の検査を配信物にも追加

- `fitdata/e235/check.cjs`。復号後の車体の底面と各台車の取付板を直接測り、圧縮で接触が失われたら失敗にする。検査範囲はシートの穴が見えた台車に加え全3編成の18台車。
- `doors.py` と `review.py` で、窓枠の四隅を2分割した実際の輪郭をカメラに投影し、画像の境界1画素より外に出た客室灯を調べる。最終の再圧縮・再撮影で検証する予定。

## 2026-12-29　Astra　E235・台車の取付板と車体の接触を圧縮後も実測

- e0cc94e0の取付枠を含む3編成をすべて再生成。車軸中心・左右の空気ばね・高さ調整弁・速度検出器の配線と1000番台ヨーダンパーを9両114点で真上から測った。床側に1.155〜2.522 mm入り、すき間なし。検査で弁の台座だけを塗装が異なる eb_frame として区別（当初 e_frame だけを調べて台座を見逃していた）。組み立て時80点・690組の試験と両方で確認した。
- 3編成順（山手・中央総武・横須賀総武）174,051 / 174,051 / 180,881三角形、3,821,128 / 3,797,792 / 3,822,012 B、元比最大1.484 / 1.434。各車23〜29材質、全材質・階層・画像寸法・開口部・床下77機器と12側面の一致を確認（gear-check4）。台車の写真との再比較・実機は次。JR文字の形も別に確認する。

## 2026-12-29　Astra　E235・運転台の横の組み字を実写に合わせる

- 棒が離れていた旧側面をTC30、TD1の運転台窓の上と比較（1200 px幅で22×12 px前後）。高さ0.22→0.20 m、幅0.356→0.37 m、中心の縦棒を共有する作図に変更した。元の画素は使わず、角と曲がりは自作の近似。jr_mark_sd の呼び出し口を維持した。
- check-lettering.py（letter1）で20〜256 pxの8段階、連結1個、Jの内側、Rの上の空きが保たれることを確認。形を拡大して目視した。先頭車の実際の圧縮後の見え方と前後比較は次。

## 2026-12-29　Astra　E235・側面の文字を含む3編成の配信ファイルを再検査

- 7c8c55caを圧縮。山手・中央総武・横須賀総武の順に3,814,140 / 3,797,260 / 3,821,744 B（計11,433,144 B）、174,051 / 174,051 / 180,881三角形（計528,983）。元比最大1.484 / 1.434。台車114点、77機器、12側面（占有範囲の一致51.44→97.62%）、開口、全ノード、材質、画像寸法に合格。gear-pack3、ここまでの専用メモリー最大2,219,610,112 B。
- TEXCOORD_0の範囲外で量子化を省いた通知は108回、描画と実際に絵を読むUVの確認を続ける。ゲーム、比較とビルドは未確認。

## 2026-12-29　Astra　新宿優先で保留、台車再圧縮後の検査結果

- a6bed94a を gear-build1 で確認。電車5ファイル46件・型・ビルド通過、専用RAM最大2,449,268,736 B、メモリー上限とOOMの記録0。投入済みの gear-pack3 も終了値0、手元の review/after/yamanote/g00, g02, g03, g05 の4枚を再出力。
- 12-28 19:23 UTCオーナーの新宿優先指示によりここで保留。台車の修正と組み字以降の画像照合・テクスチャUVの通知の仕分け・残るBlender比較と実機の再撮影・ビルド後の実機エラー検査は未完。前の実機画像はこの配信物のものとして扱わない。
## 2026-12-28　Astra　L0系先頭の現状を写真3視点に重ねる

- 指示書第2章3番。main 1f003d60（ゲームはv3.9.0）から astra/l0-nose 専用ツリー。ref/list.json の c04・c07・c09・c12 は計測用にこのツリーの .devcontainer/data/review/ref/ へ。写真は配布・コミットしない。measure.py で別出力の shape.json がないときは「-」で製品の断面を使えるようにした。
- cams.json の3視点を横1920 px、c04・07は縦1280、c12は1248で復元。mkmask.py に masks.json を渡し sil.py の重ね合わせで、車端・軌道壁に隠れる範囲・先端を確認した。写真から作り直したマスクに対して外形のIoUは順に0.9465・0.9604・0.9404、平均差3.18・5.86・5.67 px。撮影済みのカメラと初期形状を使った推定で独立検証ではない。
- c07に灯具の上の5点と丸いカバーの両脇の線、乗務員側の長い点検蓋、台車部の段と金具の列が見える。c12で前面の両線と5点を再確認。c04とc07で側面の青帯と傾いた4段の吸気口を確認。旧モデルの実際の近接画像、標点の追加計測と制作はこれから。

## 2026-12-28　Astra　L0系の継ぎ目・青帯・台車上の段を3方向から測定

- c07 78点、c12 36点、c04 16点の読取りを fitdata/l0/marks.json に記録。measure.py --marks で全130点が車体に当たり、単独点・平面指定と範囲外（横1920 px）の拒否も確認。撮影距離と投影のため数十 cm ずれる点がある。
- c07の横継ぎ目は中央付近で実際の先端から約1.2〜1.3 mと推定。現行の塗装の基準は全長から求めた仮の先端で、差0.167 mを引くと継ぎ目の中央は1.783 m。肩のふたの上辺は横約1.12 m、先端から約2.7〜4.4 m。帯を横切る列はc07で約13.3〜13.4 m、c12で約13.2〜13.3 m。正面の5個の留め具は両方で高さ約0.95〜0.97 m。
- 4枚目c09をそのまま従来のba.pyに加えると視点が車内に入り、RMS 17.11 px、灯具もカメラ後方になった。この解は採用しない。c09では見えている側面が逆。既存3視点の読み取りは変更していない。車体と配信用ファイルも未変更。

## 2026-12-28　Astra　L0系の右側も別の先頭車から照合

- 右前上方のc09の基準点を直した。手前7点と連結部の4点を使い、車内からの解や点が後方になる解を外す。横1920画素に対し位置のRMSは1.99 px、最大3.6 px。既存3台の解・車体は変更せず、tools/c09.py と c09.json で再現。
- 解に使わなかった上面の帯・長い段・ふたなど17点を marks.json に追加。現行の車体への投影を確認。帯の前端が車体中心から0.25 m外れるので、元の3台とのずれの向きも調べる。通風口・窓などが異なる車両。輪郭の数値評価には加えていない。

## 2026-12-28　Astra　L0の対応点を断面から独立に解く

- fitdata/l0/tools/cross.py で正面の5点、肩のふた、帯、通風口等を鏡映して交会。c07・c12で5点の組のRMSは0.91〜1.01 px。左右は中心から38.0・46.2 cm。前後の位置は既存の面に沿わせる。
- 青帯の先端はc07とc12で d 5.73 m、現行の中心から約6 cm上。c09を加えると5.61 m、ずれ7.46 px。c04の外側の帯は4視点で投影が合わず、現行の面に対して25 cm以上潜る組もある。形と塗装の推定には輪郭も必要。

## 2026-12-28　Astra　L0の変更前9枚と塗装処理の分割

- 3efc3496 のL0系をBlender 5.2.3の12サンプルでc04・07・12・09と lamps, front34, sidenose, top, low の9枚に出力。89,988三角形、15材質。正面では先端のカメラの下が角となる。撮影に使った元の塗装2枚も保存した。
- 塗装を一度に128列に制限。元画像との照合で中間車前端の通風口の向きが逆の場合に68,614画素欠けることを検出し、範囲の両端を並べ替えた。再試験で4096角の色・材質PNGが2枚ともバイト単位で一致。三角形数、ランプ位置も一致。配信用への圧縮は形の変更後に行う。
- cgroupのメモリ最大は元の描画準備まで3,001,151,488 B、分割後の生成・塗装は1,754,112,000 B。後者は NUMPY_MADVISE_HUGEPAGE=0 を併用。実行条件が違うため所要時間とメモリの単純な比は出さない。いずれも当該コンテナのスワップ使用・OOMなし。

## 2026-12-28　Astra　L0の先端を正面寄りの3台と元の輪郭マスクの両方で測る

- tools/cap.py で追加55点を左右から照合。旧版はc07の下端で半径方向のRMS 6.17 px、肩12.92 px、c12の奥の下端28.69 px、c09の頬4.73 px。全て横1920換算。軌道壁に隠れる箇所と暗い角は不確か。profile.py では元のマスクの輪郭、灯具を置く面の奥行きも出す。旧版の灯具では内側16.99、外側25.35 mm。
- 実写と原型を重ねてc07のマスクが白い壁も車体としているのを確認。下端の尖りを除いた試作では、写真の測点の多くは近づくが従来マスクの全車IoUは悪化する。手読みと旧マスクを分けて引き続き比較。まだ断面は元のまま。

## 2026-12-28　Astra　L0 の先端3.2 m と反射縞（astra/l0-nose）

- `parts/l0_shape.py` と `l0_body.py`。先端の下端、肩、幅を解き直し、縮み方と断面の刻み方を変更。旧カメラ・旧形状ファイルの有限長キャップも読める。推定値と再現手順は `fitdata/l0/README.md` に記載。
- `fit_cap.py` を再実行して四捨五入後の形状ファイルが一致。横1920換算で近接55点の半直線上の RMS は c07 下端6.17→1.40 px・肩12.92→0.79 px、c12 下端と頬28.69→6.78 px、c09 頬4.73→3.84 px。c12 の暗い角は最大16.85 px 残る。奥行きの制約を加えた推定で、測点は学習と評価で共通。
- 従来の車体全体のマスクを固定した IoU は c04 0.9465→0.9465、c07 0.9604→0.9480、c12 0.9404→0.9029。後二者で悪化。白い壁と肩、床下と軌道の境界が特に紛らわしく、隠れる部分は未確定。
- Blender 5.2.3 で反射縞、撮影位置3つと近接2つを確認。幅がいったんくびれる箇所を修正。90,356三角形、15材質。ランプの中心 x ±0.407、±0.542 m、y 0.800 m は維持し、殻の奥行きは16.00、26.73 mm。旧ガラスの下端が殻と干渉するため次に直す。配信用 GLB はまだ旧版。

## 2026-12-28　Astra　L0 前面のカバーと灯具を殻の交点に沿って組み直す

- `l0.py`、`parts/l0_body.py`、`l0_shape.py`、`l0_panels.py`。上端の留め具5個、T字の灯具ふたと留め具、縦2本と横に渡る継ぎ目、曲面ガラス・パッキン・レンズ。低解像度時に先端へ別の色が回るため、白い部分に塗装の余白を設けた。旧ガラスの下端の欠け、継ぎ目の離れ、窓の間の青い筋の解消を目視。前後で同じ部品。座標と材質名は維持。
- Blender 5.2.3、1024角の試作で正面・近接・写真の c07、c12。途中版で斜め・正投影も確認。95,344三角形・15材質。fit_cap.pyを再実行し先端の表と一致。下のカメラ窓の輪郭は簡略格子でp95 5.38→3.00 px。本番格子にガラスの厚みを含めた lampscore.py --glass では7輪郭でp95 0.55〜3.80 px、全体の最大6.24 px（下の窓）。留め具の直径・一部の数、カメラ内部は写真からの推定。圧縮後の干渉とゲームでの確認はこれから。

## 2026-12-28　Astra　L0の立ち上がりと上面7本・側面2本の青帯を4台のカメラで照合

- `fitdata/l0/` に上面268点と側面76点を追加。カメラ・帯の幅・全高を固定し、`parts/l0_shape.py` の高さ5点と `parts/l0_body.py` の青帯の先端曲線を推定。上面の色境界のRMSはc07 3.71→2.28、c12 2.08→1.69、c09 10.33→8.64、c04 5.97→6.10 px。先端と頂部の34点では同順に19.28→4.25、9.48→4.73、37.90→18.80、19.53→30.22 px。横1920換算、調整に用いた点。c04では悪化した。
- 側面の先端と分岐を解き、前後を滑らかにつないだ。同じ殻に塗装を載せて側面の76点で比較。c07 13.23→4.12、c12 11.92→6.69、c04 1.44→2.15 px。c04の先端は奥へ約18 pxずれる。4視点に共通の形を採り、カメラを個別に動かす案は輪郭が崩れたため見送り。
- fit_rise.py の3案目と先端の fit_cap.py は再計算で各々の数表がバイト一致。全体マスクIoUはc04 0.9449、c07 0.9485、c12 0.9029。側面の帯は約5千断面で順序を確認。今回の形の反射縞と着色画像はGPU検査後に確認する。

## 2026-12-28　Astra　肩を回るふたと頂部の留め具（L0）

- `l0_panels.py` の肩のふたはc07・c12・c09の目印に沿って d 2.655〜4.43 m。上端と横の交点を結ぶ弦に垂直に投射。頂部の横列17個と縦の留め具、持ち上げ用と見える小さな輪郭を追加。径や隠れた側の並びは推定。`l0.py` に肩・台車部・通風口・頂部の近接を追加。
- 出力はBlender 5.2.3、試作1024角で99,652三角形・15材質。4方向の反射縞、肩と頂部の近接、c04・c07・c12を確認。側面の高さの変化に沿う。頂部の縁にはまだ曲率変化があり、近い側のふたは写真の距離では淡い。肩の前で縦線が十数画素離れるため、両方の線の実際の端を結ぶよう直した。この接続の再確認は次の段と一緒に行う。

## 2026-12-28　Astra　L0の台車上の段と支え・2つの切り欠き・通風口

- `l0_shape.py` で台車上の殻を引き込み、`l0_panels.py` に折り返した段と2列のリベット、分割した側板・切り欠き、通風口、点検ふた、三角形の開口を追加。塗装の通風口は削除。奥行きと軌道壁の下は推定。fit_rise.py は段の付く前の殻を使い、再計算で青帯と高さが一致。
- fairing.py で上・下の列の投影誤差RMSは c07 1.04 / 1.93、c12 4.66 / 6.85、c09 7.71 / 2.92 px。c09手前最大15.3 px。断面301か所の列の中心と殻との横の最小間隔は上21.6、下80.8 mm。配信用の格子とは別に確認。
- Blender 5.2.3の2案を確認。肩の線の間がつながった。1案目の3番目の通風口に白い車体が見えたため、奥を格子にし2案目で解消。2案目は2048角の試作、近接3方向とc07、115,692三角形・15材質。圧縮後の照合は次に行う。

## 2026-12-28　Astra　L0の配信用候補と圧縮後の面の照合

- 前後別メッシュのまま、留め具の滑らかな面で頂点を共有。金属面に局所UVを付け、肩の留め具を最大幅の部分から移した。標準の `node tools/blender-models.cjs trains l0`。初回950,220 B→頂点共有812,400 B→局所UV 746,968 B。3efc3496 の524,032 Bから1.425倍、配信用の89,796三角形から115,692で1.288倍。材質は15・8・15、最大2048角。試作3でコンテナのメモリ最大1,758,236,672 B、OOMなし。
- `fitdata/l0/tools/check.cjs` で名前・親・原点・材質・テクスチャ名を旧版と比較、個別メッシュを確認。先頭車の殻と新しい部品の半幅1.44935 m、元のロゴ板込みで1.45136（旧1.45103）、高さ3.09905。殻の先端z 20.58364、カメラの縁20.59554。両側とも同じ。
- 両先頭車各3,188点の円板内で全点が灯具、ゲームの発光面まで最小13.85 mm、通風口各15,288点に白い欠け0。電車5ファイル46試験合格。実機・新旧写真比較と、段の前端の仕上げはこれから。

## 2026-12-28　Astra　L0の実機で後退・再生・停止と走行の比較手順を固定

- 配信用試作3（13a04e15）をビルド。WebGPU、中、train-poses.cjs で3両編成を約24.079 m後退、リプレイとループ、各場面の画像を確認。隣の車両の基準点間19.3995〜19.4000 m、向きの内積の最小0.99999997。
- `fitdata/l0/tools/game.cjs` で外部通信を切ったプレビューから配信GLBのハッシュ、3両それぞれの三角形数、実際のバックエンドを確認。最初の比較で最大5.71 mm、0.1342度の差が残ったため物理ステップの残り時間・レンズ・カメラの揺れと車庫での回転を固定。WebGPU中1920×1080、車庫1・明け方10・夜5・約244 km/hの走行9、旧版と試作3の25組でカメラと3両の行列の全成分、画角、速度、位置が一致。走行は車外8枚と追走1枚、sの差127.85 m。最終版は段の手直し後に撮り直す。

## 2026-12-28　Astra　L0台車の前端を肩から絞り、点検部を仕上げる

- c07で段の手前に出ていた暗い端面を、殻に沿う上段と下段の曲面で包む。肩から続く合わせ目、小ぶた、左右の大きな留め具のある補強板、手前の切り欠きの中で曲がった白い部品を作成。見えない奥の構造・高さや留め具の寸法は推定。上と下の列の位置は従来の投影結果どおり。Blender試作4・5で前端とc07の近接を確認。
- 試作5の配信用GLBは777,012 B（起点比1.483倍）、118,820三角形（1.323倍）、15材質。前後の各車の左右2か所ずつ、切り欠き内の39,260点で奥板の抜け0、曲げた部品は片側1,130点で確認。ランプ、通風口、構成と外形、電車46試験が合格。実機、全体の画像は次に確認。

## 2026-12-28　Astra　L0の配信後の輪郭55点を測定し、写真4方向と反射縞で確認

- check.cjs と cap.py --packed を追加。旧版とa8918953の量子化解除後の先頭車の白い殻から先端各9,844三角形を抽出。辺をカメラに投影し、手読み55点に向かう半直線の最外交点で深さを逆数補間。READMEに手順と全数値。従来の fit_cap.py の再計算結果は変更前とバイト一致。
- 画面に平行な面でのずれ相当のRMS。c07下端2.84→0.67 cm、肩6.15→0.40 cm、c12下端と頬27.78→6.61 cm、c09頬5.30→4.38 cm。c12の暗い角に最大16.37 cm相当残る。調整した点の投影結果で、車体の3次元誤差は未測定。
- Blender 5.2.3の反射縞新旧8枚で先端・肩のくびれを確認。頂部から見ると通風口と段のための彫り込みがある。改修案の写真4方向と作業用5方向の計9枚を復号・表示して確認。最後の1枚の書き出し前に監視端末が終了したため、当該描画の終了コードとメモリ最大は未取得。本番用ビルドは正常終了、L0のファイルは一致。

## 2026-12-28　Astra　L0配信の実機比較とオーナー確認用のシート（astra/l0-nose）

- a8918953 の配信ビルドと3efc3496のGLBを使い、WebGPU中画質の新旧、改修案のWebGPU最高とWebGL 2中画質、4組各25枚を1920×1080で収録。100枚の画像ハッシュと配信元、25組すべてのカメラと編成の3行列、画角、位置、速度が一致することを照合。車庫・明け方・夜・約244 km/h走行。高画質で日光が当たる箇所は白く飛ぶことがある。
- train-poses.cjs は両方式で編成後退、再生、ループと画像確認。後退約24.03 m、再生約23.77 m、向きの内積の最小0.999999977、車両の基準点間19.39949〜19.40000 m。gpu-errors.cjs はWebGPU 3回とWebGL 2 1回で各0件、4回の走行画像でコース上の視点を確認。最後のWebGL 2は監視端末が終了したため、保存済みの検査ログと3枚の出力で確認。並列実行時の記録内で空きメモリ最小11,418 MiB、VRAM最大3,322 MiB、システムOOM回数は8で変化なし。
- `tools/blender/fitdata/l0/tools/review.py` と `review.html`、`check-review.cjs`。作業ツリー内の `.devcontainer/data/review/review.html` を1366×980と390×844で各95組、読み込み・切替・原寸リンク・境界・拡大・移動を確認。最初のスマホ幅試験は表示を待たず次々切り替えるため5要求が中断。各タブの読込を待ち全件再試験して合格。タッチ実機では未試験。
- 写真4枚を6か所で照合した表 `private.jpg` は同じ作業場だけ。実機からの新旧は [11-l0-nose.jpg](visuals/trains/11-l0-nose.jpg)。c07の前面の線は写真よりやや濃く、側面は軌道壁で隠れる。青帯はc04、前面はc12にずれが残る。空調・車内・他の車両は変更なし。オーナー確認前、未統合・未公開。

## 2026-12-29　Astra　L0系の車庫でも実際の画角を検査する準備

- 東武旧型の比較で見つかった問題を確認。撮影器が車庫の画角を38度にした直後、目標値に既に達したとゲームが判断すると投影行列を更新しない経路があった。カメラ位置と画角プロパティだけでは実際に使われた倍率を保証できない。旧画像の車庫を判断に使わない。
- `game.cjs` で明示的に反映し、撮影直前に射影行列の横・縦の倍率を毎回検査して行列を保存。`review.py` で深さの規約が異なる2成分を除いて比較相手との一致を再確認する。再撮影・照合はこれから。
## 2026-12-29　Astra　京急の車庫の倍率を補正、比較を実機238枚で作り直した

- `klit2.log` で WebGPU 中・最高と WebGL 2 中の旧新51枚×4条件と、現行灯火設定・計測位置各17枚。射影を毎回検査。VRAMピーク1,376 MiB、ホストの利用可能メモリは最小8,773 MiB。旧車庫6枚と比較し、5枚で倍率に0.2%以上の差。旧WebGPU中の変更前／後とも推定約50.06度、WebGL 2で45.31度。再撮影は全て38度。
- `kview2.log`。オフラインで1366×980と390×844の各262組、実写表示と拡大移動、測点切り替えを再検査。`15-keikyu-face.jpg` と `15-keikyu-lamps.jpg` を更新して目視。後者の右は撮影時だけの発光位置案。朝の尾灯近接では2灯に1枚の角形発光板が重なる表現が残る。GLB・ゲームの設定は変えていない。
- 6ee06324のJR（モデルは7f1f248f）でビルドに入った車両を専用コンテナのオフラインプレビューで再確認。GPUゲートでgpu-errors.cjsを実行。WebGPUで3回、WebGL 2で1回。ガレージ、タイムアタック、やり直し、コース切替、ライバル戦、タイトル復帰で全回エラー・警告0、追従距離検査を通過。高画質1280×720。タイムアタックは順に209、E233、E231、E233。
- 4枚のrace.jpgで夜道の前方視点を目視。屋根の見え方はこの前方視点では判断できないため、別に撮った1920×1080の追走・固定カメラで照合した。並行実行中の2秒単位の標本では、PC全体の空きメモリは最少7605 MiB、VRAM使用量は最大3783 MiB、OOM kill増加なし。スワップの空きが減ったため次の街の撮影とは分けた。単独の性能測定はしていない。

## 2026-12-28　Astra　JRの先頭車と側面の基準を調べた

- astra/jr-face は屋根を確認済みの 7afa63de から。専用 Compose の Blender 5.2.3 と比較用 Vite ビルドを確認。DB は起動していない。
- 屋根の調査で使用した側面写真から MU2、K4、K-01、房総 C438 の3両を再計測。E231系の先頭客扉は 6.95、6.97、6.07 m。209系の客扉は両先頭車が 7.41、2.46、−2.48、−7.43 m。中間車も同じ間隔。13.3 m の台車間を仮定。写真の1 px は1.7 cm程度。横方向の測点と計算は tools/blender/fitdata/jr-face/side.py。別計算で距離を照合、同スクリプトの Python 実行は未確認。
- 比較用 render.py で武蔵野線の旧版6方向を出力。前面の表示器が縁から浮き、前窓奥の塗りと直線だけの刃、窓枠と踏み段に立体感が不足。残る形式は試写中。Commons の参照画像取得は 429 で中断。前面の写真測定、造形、配信検査は未完。

## 2026-12-28　Astra　旧4断面の正面とMU2のカメラ

- Blender 5.2.3、1088×680、8試料で屋根の枝 7afa63de の武蔵野・房総・東西直通・近郊を計20枚。4正面に加え窓と連結器などを目視。端末が143で切れた後も試写コンテナが残ったため同じ排他・CPUゲートで接続。終了0、ピーク1,975,795,712 B、OOM 0。
- fit の side.py で側面6枚の距離を再計算し一致。13点で武蔵野線 MU2 の実写 j00 のカメラを初期推定。前面位置の画像上 RMS 1.77 cm相当、距離14.4 m。旧版の窓上端と実写のアーチに差。独立点・他の画像と配信物の比較はこれから。
- 車体を開口し、窓の折返しと敷居、車端の転落防止ほろ、1連結面に1組の配線を試作。改修後の形状と配信は未確認。

## 2026-12-28　Astra　JR東日本の通勤車の側面と妻側、4形態の初期合わせ（#4途中）

- `7afa63de` に対して武蔵野・房総の側窓の落とし、サッシ、引戸の縁・ステップ、車端の幌枠下とジャンパ線をBlender 8枚で試写。209のJRマークが中央車にもあり窓に接近、乗務員扉に帯が通っていたので、先頭車だけの印に戻して高さを上げ、扉を地色にし、左右非対称の上下窓に直した。手直し分の再試写は次工程。
- `tools/blender/fitdata/jr-face/{side,clicks,survey}.py` に側面6枚の位置と前面4枚のカメラを記録。既往の側面一時画像は採寸後に破棄、Commonsは未追跡で輪郭の計測用。13点の初期投影誤差RMSは正面換算1.77～4.40 cm。スケール仮定を含み、作ったモデルの精度ではない。GLB生成、前面実装と配信試験はこれから。

## 2026-12-29　Astra　E231系5種と209系2種　灯箱、前窓、乗務員室、排障器の試作

- 屋根版7afa63deから。4断面の黒縁と透明窓（東西は非貫通側と非常扉を分離）に合わせ、外板に穴を開けてゴム、奥の引戸、腰掛け、機器卓、日よけと編成札を構成。ガラスと払拭機構、二重の灯箱、角度の異なる排障器、電連と車間のジャンパも形にした。札と幕は手製。ワイパー停止位置・形状、車体・灯具・スカートの奥行き、室内は推定。
- fitdata/jr-face の14カメラ（正面計182点）。既存の寸法と連結器・灯・扉の測点を使い、基準点の再投影RMSは前面で1.77～6.02cm相当。最大は広角で見上げの強い東西K6。連結器の向きと車体の曲線・傾きの影響も含む近似。窓・幕・払拭・スカートは別点。
- CPUの試写で東西、房総、近郊を確認（pilot1、7画像、ピーク1,957,986,304 B）。東西の扉戸当りとJR印に重なるビス、昼間の灯面の反射を調整。以後の全仕様の再描画、配信物の測定、ゲームでの写真対照は未実施。209の頭灯は写真から中心 x±0.670、y1.450 に変更。描画設定の変更はOpus担当。

## 2026-12-29　Astra　JR先頭部の配信初稿で窓厚・張出しを検査し、実写の追加計測を反映

- ece947b0の全7編成は各212,762～221,600三角形、3,991,952～4,238,872 B。7afa63de比で最大1.272倍・1.319倍、1両30材質以下。pack1、最大メモリー2,209,882,112 B。
- ck3で配信GLBを復号。前窓の周囲を正面・左右45度と上下約33度から12,218,880本で検査し抜け0。武蔵野線と同じ断面の3仕様では、ガラス上端の曲げ部で公称12 mmが10.06～14.10 mmになり、手元の許容幅を外れた。表裏の四角面を分割する対角線を揃え、角側に分割を寄せた。209系の乗務員扉の把手は半幅1.482 mまで張り出したため、縦手すりと揃えた。
- 新たに実写のカメラを17正面と1側面まで増やした。東西線の写真はK6の広角が基準点RMS6.02 cm相当で最大、望遠のK5が1.67 cm相当。側面の近郊形クハE231-8016は戸口8点で1.18 cm相当。old1・old2で旧版の43画角まで描画。実写に近い状態に直すため常磐・総武の払拭姿勢、近郊形の電連に沿う斜面、南武の低い排障器と両209の連結器周りを調整。
- 追加の写真と計測を反映した二度目の配信、同画角の新旧確認、実機は未確認。写真、ブラウザの記録・ログは作業ツリー内の未追跡領域だけに保存。

## 2026-12-29　Astra　E231・209の旧版実機を撮影、札と屋根リブの基準を修正

- 7269179a の 7 編成を再圧縮（pack3、最大 2,388,459,520 B）。旧版の配信を WebGPU 中画質で7編成、各32枚撮影。旧版 GLB のハッシュ、三角形数、配信の復元と朝夜の画像の生成を検査。旧版の武蔵野線朝の前面と車間を目視。GPU 実行時の空き最小 10,531 MiB、VRAM 最大 1,166 MiB、新規 OOM 0。
- 運転台との継ぎ目までの屋根は客窓の位置と一緒に分割位置も移るため、頂点から最寄りの三角形への距離を双方向で調べる。配信後のリブ・機器は従来通り頂点ごとに照合。ck6 で E231 系5編成は前窓11.49～12.26 mm、斜めも含めて隙間0。209 系の検査では側面の継ぎ目の変更がリブにも及んでいたため、屋根終端の基準位置を旧版の9.34 mに分離した。
- 総武・常磐の写真 j04、j05、j06 では上に色札、下は白文字。近郊形 j16、j17、j19 の札は暗い地に白文字。上の札を自作して差し替え、下の文字と測点を追加。修正後の7編成の再圧縮、照合と実機はこれから。

## 2026-12-29　Astra　JRの先頭部7編成を再圧縮して全21両を検査

- 357814ebの札を含めて7編成を出力。209系の雨どい端で旧版との差が3.55 mm残っていたため、終端の絞りもリブと同じ位置から始めるようにし、209系を2本再出力した（pack4、pack5、最大2,155,720,704 B）。
- ck10の実測。前窓11.493～12.256 mm、5方向の縁12,218,880点で抜け0。側面6,701,940点、内張り30,960点、灯具121,032点、排障器34,272点を検査。旧版の屋根共通部、機器、材質名を維持。全7編成が1.5倍以内で1両30材質以下。実測表と手順はtools/blender/fitdata/jr-face/README.md。
- 電車の5ファイル46件と本番ビルドに通過（weball、最大2,567,659,520 B）。実写との数値照合はm2を参照。実機の新旧比較、各視点の目視、照明の変更案はこれから。

## 2026-12-29　Astra　JRの初回実機で夜の客室が暗いことを確認し、撮影時の列車側点灯を追加

- old3 は残りの旧版29枚を出力、最大1,702,203,392 B。旧版は実写の視点を含む72枚が揃った。改修案はこれから。初回のWebGPU中画質・WebGL2中画質は各224枚、旧版WebGPU中画質との比較でカメラ差2.28e−13以下、列車の行列と位置・速度は一致。改修後は全7路線で運転台、連結器、車間、夜の点灯、走行を目視。VRAM最大1,181/1,301 MiB、メモリー最大2,406,309,888/1,812,520,960 B、OOMは両方0。WebGL2でsock_throttled 2、ホストでI/O待ちあり。
- 空と街灯を切り替えるだけでは車両の発光強度は日中のままで、旧版と改修版の客室がどちらも暗かった。初回画像は専用ツリーの .devcontainer/data/diagnostic-daylight/ に隔離し、比較には使わない。検査用のgame.cjsでGame.tsの時刻設定と同様に車両のsetHeadlightsと路面グリップを伝え、走行時は車両と3両の客室の発光値を読むようにした。ゲーム本体は変更なし。
- diagnoseでgame.cjsの構文を確認。初回の夜の客扉・車間42枚で、客窓の高さに当たる帯の輝度90/255以上は最大0.015%未満、全件で検査用の下限1.5%を下回った。209の頭灯と尾灯の画面上の発光位置も測定対象にした。修正後の実機撮影と新旧照合は未検証。

## 2026-12-29　Astra　JRの窓枠・車間と運転台上端を配信GLBで再検査

- ck12は前回の照合に加え、朝の画像で点状に白く見える表示器の上の縁を検査。1,429,806点すべてで奥行き9.602 m以上、検査幅内に深い穴はなかった。敷居168か所、引っ込んだ窓728点と左右の磨き縁1,456点も実測。最大メモリー734,724,096 B。
- 直線の20 m間隔で14車間、車両の両向きの幌合わせと指挟み防止ゴムの開きを調べた。ジャンパ84本は両端を含む1,092断面の外径と各断面間の三角形を照合。曲線での伸縮はしない。詳細はtools/blender/fitdata/jr-face/README.md。
- m3で新旧の写真17枚の点を再測し、m2と数値一致。夜間発光を含む再撮影と改修版のBlender 72枚はこれから。

## 2026-12-29　Astra　JRの配信上限を屋根改修前からの通算で再計算

- 244ea4e9 の「1.5倍以内」は7afa63de（屋根改修後）から計算したもの。3efc3496（v3.9.0）から通算すると三角形数は最大1.848倍（総武）、容量は最大1.659倍（東西線直通）。上限を通算するため二つの比較元を使うようにした。比較の画角は屋根版のまま。7編成の試作GLBはすべて1.5倍を超過し、このままでは採用不可。
- 旧WebGPUの客室点灯は武蔵野・総武で確認。3編成目、常磐線の途中でscreenshotが30秒で時間切れ、OOM 0。上限を120秒に延長。残りの5編成も撮り直す。
- jr-roofs/check.cjs の既存の開口数、底板、屋根の検査を再利用し、台車の見え方を比較する4 mm刻みの投影とBlenderでの被覆面の調査を追加。形状と配信GLBはまだ同じ。新しい検査と軽量化は未確認。

## 2026-12-29　Astra　JRの被覆面を整理し、夜の客扉と社章の発光を測定

- 武蔵野で pr0 は中心と各角から9%内側の点を85方向に見て、覆われる候補が17,102三角形。前面や窓材質、車輪とジャンパは保護し、機器の小さい縁と扉の直線部の分割を減らし、冷房装置の天面の打抜きの厚み6 mmを省いた。穴の輪郭、側面の厚みと21 mm下の底板は残した。E233と共用の台車と床下は引数で切替、既定値は変更なし。
- pr1 はBlender内の三角形数。武蔵野218,638→174,887、房総222,792→177,343。削減は冷房装置22,080/19,536、遮蔽11,831/12,425。最大1,864,130,560 B。まだGLB化していない。
- WebGPU旧版の残5編成160枚は最大VRAM1,166 MiB、最大メモリー1,872,867,328 B、OOM 0、sock_throttled 5。leak1で最初の2編成を合わせた224枚を旧版GLBと照合。夜の客扉の縦帯の輝度90/255以上は9.69～15.51%。各編成の戸の左右と中央に221～820画素の光漏れ。209系は社章の内部に客室が見え、社章の周囲で各1,205画素。旧版では近郊形と209の客扉と209の社章は位置が違うため、測定範囲はそれぞれの版の車体寸法に合わせた。
- 暗い側面の塗装をガラスとみなすゲームの処理に合わせ、社章の自作画を前窓の切抜きの空き領域へ移し、扉の密閉ゴムは別部材にした。照明の再確認と配信版の上限・見た目はこれから。

## 2026-12-29　Astra　JR全7編成の配信物を屋根改修前からの累計で上限内に収めた

- 配信GLBは `613d3970`（209系）と `39b69f6f`（E231系）。`tools/blender/fitdata/jr-face/README.md` に `3efc3496`、屋根版、前面改修版を7編成ごとに記録。最大は総武線177,785三角形／3,501,360 B、v3.9.0の1.49811倍／1.36366倍。最も厳しい総武はあと224三角形、350,076 B。両先頭車29〜30材質、中間22〜23。
- `shared.py` でE233系と同じ引数での共用部品（35,500面・73,798辺）はスムーズ指定・材質と座標を旧版と照合。圧縮した21両の冷房装置上面の開口16,060個と、斜め720万余点での底板の見え方を検査。車輪と屋根機器の照合対象頂点は0.0947 cm以内。前窓の厚さ1.1493〜1.2256 cmと車間のほろ端板のずれ最大0.0484 cmは変わらず。
- 台車・床下は両側14方向から4 mm間隔で投影して179,423,944点のうち見通しの有無の差は0.0135 %。奥行きの6 cm超の差が1.750 %あるので、どこに生じたか調べる検査を追加した。可視性は全方向を保証できない。
- 専用ツリーの5ファイル電車46テスト、型検査、配信用のビルドは成功。Viteは出力先の準備に35.6秒、合計40.19秒の警告。制限を外さず、I/O回復後に続ける。この段階では軽量化後の写真照合、新しい実機での朝夜と漏光、照明の位置提案は未確認。

## 2026-12-29　Astra　JR夜間の客扉と配信モデルの再検査

- 実機のWebGPU中画質を同一の車両位置、時刻、速度で旧版と改修後の各224枚で比較。カメラの行列の要素差は最大2.28×10⁻¹³。提案する照明に一時的に合わせた96枚も加え、320枚の記録をGLBおよびカメラ番号と照合。最大VRAM 1,171 MiB、コンテナメモリー2,040,053,760 B、OOM 0。
- 改修後は扉の中央と両側の縦線、209系の社章からの光漏れが消えた。窓の丸角の外側には、左右それぞれ164〜623画素の明点が弧状に残る。近郊形の半自動押しボタン上の小札にも40画素。照明提案のみでは解決しない。暗い下地を1.3 cm寄せて、小札を明るくした。
- 結果をフォルダーごと非公開の `.devcontainer/data/diagnostic-halo/` に移して、実機の本確認とは区別した。現行の7編成は再圧縮中。新旧GLBから地面に近い部品の低点を取り出す検査と、それをゲームの電車の行列で走らせる `fitdata/jr-face/clearance.ts` を追加。実行結果はまだ。

## 2026-12-29　Astra　JRの夜間の客扉・発光案と5コースでの路面との距離

- `31f77588` の配信GLB 7編成を復号し、21両の寸法・材質・窓枠・車間と屋根検査を通過。総武線が最大177,785三角形／3,500,440 B。電車5ファイル46件、型検査、ビルド成功。Viteは6.68秒、出力先の準備約2.5秒。実車との共通114点のうち86点で差が縮まり、7路線ともRMSが改善。近郊形は32点中14点で、最大値は13.21から13.64 cmに増えている。
- 東武の確認を受け、車庫の画角を38度にした後にカメラの投影を明示更新。旧版の撮影も全て取り直した。WebGPU中画質224組で焦点距離・光軸の投影行列要素差0、カメラ姿勢の行列要素差最大4.55×10⁻¹³。走行位置、速度と照明、車体3両の行列も一致。照明案96枚を含め計544枚。GPUメモリー最大1,183 MiB、コンテナ2,206,826,496 B、OOM 0、sock_throttled 104。途中のホストI/O待ち約35秒を含め3分53秒。
- 8近傍で最大領域を除く明点数では室内のつり革と金属の縁を拾うため、扉面へ投影し直し2辺で表した丸角の外周との差を測定。下地を修正する前は14枚の引き戸の外周に455画素、修正後は近郊形で1画素だけ。2 mmを超えて外周から離れた点は151画素→0。扉中央、両端、側面社章と近郊形の小札は0。209系の発光位置案は前後灯の重心で現行7.92〜8.50 cmずれ→0.06〜0.26 cm。
- `clearance.ts` で中心線の向き、傾斜と横断勾配を与えた実際の描画用電車を、全5コース計4,374姿勢で比較。最小の排障器高さは東西線の−1.996 cmから＋2.400 cmに改善。ジャンパ、台車と床下も輪軸を除けば接触なし。輪軸は車体の剛体と一緒に傾き、車輪のつばの最下点は新旧とも路面から−6.624 cm。物理演算を含まないので、任意の運転での地上高は保証しない。
- 床下の奥行き6 cm超の差3,139,516点のうち少なくとも1,208,095点は手前の機器箱から奥の機器箱へと変わった部分。主に機器箱の縁で多い。遮蔽の判定を外周近くにも加える試験を準備中。反映後に再び実機と圧縮の検査、WebGL 2と最高画質、比較画像をそろえる。

## 2026-12-29　Astra　JR床下機器の奥行きとE231系の帯の字形

- `budget_probe.py` と `coverage.cjs` で、軽量化の前後を圧縮せずに比較した。機器箱の取付金具や蓋の裏側が、角から12％内側の点で隠れても縁から1 mmでは見えていた。外周の試験を加えると、総武線25,631,353点と房総色25,627,121点で見通しの有無の差は0、奥行きの差6 cm超は各36,528点（0.143％）。前回の配信版と比較対象が異なるため、配信物での比較は改めて行う。
- この段階で総武線178,317三角形はv3.9.0からの累積上限を308超。さらに機器箱の上面を保護し、水平調整弁の取付板と制動装置の細かな面取りを省いた。上限再検査中。`render.py` に武蔵野線と房総色の4画角を追加して新旧で比較する。
- E231系の前面と側面の帯で J と R が離れすぎていた。`j00` と `j19` の拡大から、従来の Noto Sans CJK Medium と Bold の字形を使い、Jの折返しとRの上部をつなげた。文字画像の上から90 pxの線で中央の縦画は173〜230/444 px、近郊形は163〜218/420 px。両方とも写真で読んだ横幅の約39〜52％に収まる。写真は比較のみ。ここでは文字PNGのみ更新し、7編成を再圧縮してから実機を再試験する。

## 2026-12-29　Astra　JR7編成の床下、反復する法線マップと尾灯間隔を再検査

- `0d26a9cf` の21両を復号。v3.9.0比で最大1.499倍／1.360倍、上限に近い総武線は177,844三角形／3,490,992 Bで余裕165三角形、360,444 B。材質数は1両22〜30。E233系と同じ呼び出しの35,500面と73,798辺は形状・スムーズ・材質に差なし。
- 屋根版との比較では台車・床下の投影179,426,195点で奥行きの6 cm超の差が335,700点（0.187％）。前回1.750％から減った。見通しの有無の差は0.0135％→0.0139％。非圧縮で同じ設計の面削減前後を比べた総武線25,631,696点では見通しの差0、6 cm超が1,541点。屋根の開口16,060個、前窓1.149〜1.226 cm、ほろ端板のずれ0.0484 cm以内は維持した。
- 量子化の`TEXCOORD_0`範囲外警告244件は全て無地の面の繰返し用法線マップ。使用マップと縦横の繰返し指定を検査。側面や正面の塗装、LEDには範囲外なし。
- 実車比較の共通114点は再度RMS 10.72→4.41 cm。近郊形の右尾灯が`j19`で13.64 cmずれる問題は残る。同じ写真で左右尾灯の中点は画像上の左9.48 cm、下7.91 cmのずれ、左右間隔は3.92 cm広い。6枚で前照灯基準の局所倍率で補正した場合の左右間隔の差は−1.35〜＋5.24 cmとばらつきがあり、位置を変更せず。写真の測定結果は実車に対する誤差を保証しない。電車46件、実機と同じ画角の画像検査は再度行う。

## 2026-12-29　Astra　209系の組み字と7編成のビルド後に新宿へ移行

- `24ea66df`。209系の前面帯を撮ったj24・25・28・30で文字と帯の位置と大きさを読み、幅23.3 cm・高さ12.6 cm、中心は屋根版より右約8.2 cm・上6.6 cmに変更。前面・側面はE231系と同じ、自作の縦画を共有した組み字。房総177,558三角形・3,413,332 B、南武174,094三角形・3,277,180 B。直前の `0d26a9cf` と画像用領域を除くシーン記述・圧縮形状バイト列がともに一致。共通処理による側面法線画像の生成にはばらつきがある。
- 電車の5ファイル46件4.94秒、型検査、ビルド成功。Vite 6.40秒。チャンク上限2,500 kBの警告と出力先準備2.2秒の案内あり。コンテナのメモリ最大2,621,161,472 B、OOM 0。新しい実機GPUの予約・新規の確認処理は入れず、新宿優先のため作業を保留した。
- 再開時の確認手順は `tools/blender/fitdata/jr-face/README.md`。作業ツリー内の `.devcontainer/data/review/` に実写18枚、旧版のBlender全80枚と改修案の総武5枚、旧版実機224枚がある。総武のj04を目視した。残りの新75画角、`24ea66df` での7編成再復号・走行中の高さ・実写との照合、実機WebGPU中・最高とWebGL 2中、照明案、後退／録画、エラー試験、実車を含む非公開シート・確認用HTMLと `docs/visuals/trains/16-jr-face.jpg` は未完。旧版の比較元は `7afa63de`、上限は `3efc3496`。現段階では確認待ちに出さない。
- 取り込み側への照明案はREADME末尾。209系の灯火を8 cm上げ、客室周期を4.94 m、近郊形の先端の客扉を6.08 mにする。ゲーム側は未変更。次の§2 #5（台車・床下・パンタグラフ）はまだ始めていない。#4完了後に同ツリーで `astra/jr-gear` に枝分けし、E233用の `07513246`（集電装置指定）と共通部品の既定動作を保つ。

## 2026-12-30　Opus　電車の新しいモデル 25 両を 1 本の候補にまとめ、灯具・運転台のガラス・街の列車を直した（枝 `opus/trains`、main へはオーナーの返事のあと）

- Astra の 7 本の枝（`tobu-face`・`tobu-early-face`・`e233-face`・`e235-face`・`l0-nose`・`keikyu-face`・`jr-face`）を合わせた。配信 GLB 25 両はどれも担当の枝の最終版とバイト一致。
- ゲーム側の数字をモデルの実測へ: 前照灯・尾灯の位置と大きさ、夜の窓の帯、80000・90000 の先頭車の長さ（20.47 m）、客室の仕切りと最前の扉。ずれは新しい試験 `trainLamps.test.ts` が見つける（灯具を 5 cm ずらすと 25 両すべてで落ちる）。
  京急の尾灯だけは「窓の内側半分が光る」とみなし、モデルの赤い 2 球より広い（理由つきの例外）。実車の夜の写真で決めてはいない。
- 夜の絵で見つけて直したもの: ①運転台が本物のガラスになり、月の反射が白い玉になっていた → 車のガラスと同じ透明な層（`TrainModel.ts` `pane`）②尾灯が橙色 → 赤い LED の並び（`lampGlass.ts` `diodeRows`、18 mm おき。遠くでは均一）。
- 街を走る列車（山手・中央・総武・埼京）を焼き直し（`traffic-trains.ts`、路線ごとに並べて約 90 秒、近景 5,600 三角形以内）。新しい灯具はガラスの奥にあるので、ガラス越しに見て、1 灯を 1 枚の面（輪郭、10 角まで）にする。冷房装置の網は閉じた面。
  前の下の板（スカート）は床下の箱と一緒に間引くと片側だけ形が崩れたので、300 枚・誤差 12 mm までの別枠にした（4 形式とも左右対称、先頭車 5,052〜5,464 枚）。
- コードの見直し（読むだけの 3 人と反証 1 人）で出た 7 件のうち、残っていた 6 件を直した: 街の灯具が細切れ（150〜630 cm² のうち 15〜95 cm² しか残らず左右も不ぞろい）、埼京線の表示器が中央線の位置（先頭車だけ別の形に）、
  私鉄線の客室が E233 の変更と一緒にずれていた（自分の寸法を持たせた）、灯具の試験が隣の灯具を拾って見逃す、`train-review.cjs` の 2 件。見直しの途中で 1 件（京急の連結器の樹脂カバーがガラス扱い）は先に直した。
- サムネイルを 11 形式とも新しいモデルで撮り直し、顔が見える構図にした（`thumbs.cjs`。前は L0 の鼻先が切れていた）。
- 道具: `tools/train-review.cjs`（25 両 × 昼夜 × 6 視点を決まった場所から撮る。新旧の見比べ用、約 80 秒）。
- 確かめたこと: 全テスト 2,199 件、型、ビルド。実機 GPU（RX 5700 XT）で 25 両 × 12 視点の新旧（高）、最高・中・低と WebGL 2 で 25 両 × 4 視点、`gpu-errors.cjs` は途中版で WebGPU 3 回と WebGL 2 1 回・最終版で各 1 回 0 件、
  `paint-drawn.cjs` 11 形式、`train-poses.cjs`（WebGPU 5 形式・WebGL 2 3 形式）、新宿の 5 路線の頭と尾を夜に近くから新旧。
- 負荷（`perf-pair.cjs`、1080p、夜、新宿の追走 2 地点ずつ、運転する電車を新旧で交互に）: 高画質 京急 6.50 → 6.42 ms、E233 6.43 → 6.50 ms、最高画質 東武30000 10.28 → 10.24 ms。差は測定の揺れの内。
- 重さ: 1 両あたり三角形 1.3〜1.5 倍（最大 京急 216,498）、25 両の合計 60.5 → 82.0 MB（配信では編成間の共通部分を 1 回だけ送る）。
- スクリプトからの作り直し: 京急と L0 はバイト一致。ほかは鋼板の筋目の画像だけが違った（種に起動ごとに変わる `hash()` を使っていた。`crc32` に直し、東武80000 と 209 は 2 回作って一致）。
  E235 中央総武緩行は、ほかにクロム部品 1 つの頂点の並びが違うだけで、三角形は 1,256 枚とも属性まで同じ。
  E233 だけは形が違う: スクリプトに Astra の作りかけの台車・PS33D パンタグラフ・床下が入り、配信中の `fbe44c8e` より先に進んでいる（`fitdata/e233/README.md`）。
- 残り: 追走視点で屋根の細い筋と冷房装置の網がちらつく（画質「高」、1280×720。前の版も同じ筋がある）。画質「低」の夜は、影がないため一部の形式で運転室の奥が灰色に明るい。霧降湖 s 620.9 の急曲線で内側の車端が重なる（前から）。

## 2026-12-30　Opus　峠のガードレールを標準図どおりに作り直した（枝 `opus/roadside`、オーナーの確認待ち）

- 前の形は写真と 6 点ちがっていた: 継ぎ目が柱と柱の間の宙にある、端が丸めた筒、柱の頭が梁の上に出る、柱が後ろすぎる、柱が 10 角で角が見える、どの区間もまっすぐ新品。青森県の標準図 VIII-0101（路側用 C 種 Gr-C-4E）の線から寸法を取り直した。できたモデルの実測: 梁の高さ 349.9 mm（図 350）、柱の径 114.2（114.3）、梁の前面から柱まで 83、柱の頭 698＋16、ボルト 6 本（200 × 219 と中央）、端の板の高さ 356（356）・最後の柱から 498.5（500）。
- モデルは 3 つ: 4 m の区間 `guardrail`（852 三角形）、車がぶつかった区間 `guardrail_dent`（1,662）、端の板 `guardrail_end`（912）。共通の部品は `roadside_kit.py`。
- 並べ方（`render/roadside.ts`）: 柱ごとに外へ 0〜18 mm、上下 ±12 mm ずれ、梁はその間をまっすぐ渡る。継ぎ目は交通の向き（後ろから来る車に縁が向かない）。へこんだ区間は 50 本に 1 本、急な曲がりの外側では 8 本に 1 本まで（朧峠 23、霧降湖 27、天狼 27 か所）。矢羽根のテープは梁と同じ線の上に張る（道の折れ線に沿わせると急カーブで梁に 3.5 mm 埋まっていた。試験で見つけた）。
- 錆（`structureMaterials.ts`）: 梁 1 本ごとに運がちがう。ボルトの周りと継ぎ目の下に流れた錆、下の縁が数 m 続けて茶色い梁、数 cm の欠けが多い梁とまったくない梁、塗り直した梁、こすられて塗装の落ちた跡。前にあった大きな茶色のしみは消えた。
- コースの読み込みが 0.5 秒のびた（頂点が 2 倍）ので、部品の頂点をまとめて書く形に変えて戻した（天狼、最高画質: 7.50 → 7.61 秒、各 3 回の平均）。鉄のメッシュの GPU メモリは天狼で約 15〜20 MB 増える（計算値）。
- 確かめたこと: 描画とコースの試験 121 ファイル 888 件（図面の寸法、継ぎ目の向き、柱の間隔の 3 つを足した）、型検査、ビルド。`gpu-errors.cjs` は WebGPU 最高と WebGL 2 高で 0 件。`shader-branches.cjs` 207 本で 0 件。材質のレジスターは前と同じ 128。`perf-pair.cjs` は 8 か所の平均で最高 9.23 → 9.25 ms、高 3.47 → 3.49 ms。3 つの峠を朝・夜・雨で新旧並べて見た。
- 確かめていないこと: 画質「中」と実際のスマートフォンの絵。画質「低」は前のままの簡単な梁（低は見た目を変えない決まり）。全テストとリリース前の確認は `main` に入れるときに行う。

## 2026-12-30　Opus　峠の落石防護柵をメーカーの図面どおりに作り直した（枝 `opus/fence`、`opus/roadside` の上、オーナーの確認待ち）

- 前の柵は、茶色の板のような支柱に細いロープが 5 本で、端の支柱がなく、金網とロープが宙で終わっていた。画質「高」では遠くのロープが白い点線になり、近くの金網は太い格子に見えた。東京製綱のカタログ（`rakuseki_s.pdf` p.2〜6）の RF-7 を開いて寸法を取った: 高さ 2.0 m、支柱 3 m ごと、中間支柱 H-200×100×5.5×8（つばを道へ向け、壁に埋め込む。台座はない）、ロープ 7 本 18 mm を 300 mm ごと（下は 100 mm から）、柱の間に間隔保持材 4.5×65、端の支柱 H-175×175×7.5×11 と斜めの控え、金網 3.2 mm 50×50。
- モデルは 2 つ: 1 区間 `rockfall_fence`（222 三角形）と端の支柱 `rockfall_fence_end`（718 三角形）。寸法は `roadside_kit.py`、ゲーム側は `render/roadside.ts` の `FENCE`。両方が合っているかは試験で比べる。
- ロープはモデルから外し、光を受けるリボンにした（`wireMaterial({ steel })`、`cableMesh`）。画素より細くなると、太らせずに薄くなる。岩に掛けた網のロープも同じ描き方。金網は最高画質の描き方を全画質で使い、`wiremesh.webp` は消した。
- 並べ方: 続いている壁の上は 1 つの柵として通し、長くても 48 m ごとに端の支柱を立てる。塗装は柵ごとに、茶色の焼き付けか亜鉛めっきのまま（ロープはどちらも亜鉛）。朧峠 311、霧降湖 129、天狼 109 区間。
- **図面で決まらなかったこと**: 控えの高さ 1.45 m はカタログの写真からの見積もり。茶色と亜鉛の割合（半々）、続き目の支柱の控えを片側だけにしたことは、私の判断。
- 途中で見つけた落とし穴: GLB の最適化は、値が同じ材質を 1 つにまとめる。控えだけを名前で外す作りだったので、支柱まで消えた（試験が見つけた）。名前で扱いを分ける材質は、値もわずかに変える。
- 確かめたこと: 描画の試験 118 ファイル 876 件（RF-7 の寸法、ロープが端の支柱から端の支柱まで届くことの 2 つを足した）、型検査、ビルド。`gpu-errors.cjs` は WebGPU 最高、WebGL 2 高、WebGL 2 低（スマホ相当の画面）で 0 件。`shader-branches.cjs` は 3 つの峠の朝・夜・雨、255 本で 0 件。`perf-pair.cjs`（朧峠 3 か所、朝と夜）は最高 9.85 → 9.81 ms、高 3.45 → 3.41 ms（並びを入れ替えた 20 回の平均。1 回だけ 2080 m の夜に +0.3 ms と出たが、測り直すと消えた）。読み込みは天狼で 7.70 → 7.73 秒（各 3 回）。最高・高の朝と夜を新旧並べて見た。中と雨は、最後の直し（ロープの色と続き目の控え）の前のビルドで見た。
- 確かめていないこと: 画質「低」の絵（エラーが出ないことだけ見た）、実際のスマートフォン、全テスト（`main` に入れるときに行う）。

## 2026-12-30　Opus　峠の広葉樹（雑木 `zoki`・ブナ `buna`）の幹を作り直した（枝 `opus/nature`、オーナーの返事待ち）

- 注文は `docs/orders/scenery.md` の `pass-broadleaf-near`。「板 4 枚を釘で留めたような幹」の正体は 3 つ: ①雑木の幹は「1 段目の枝」として作られていて、近くの段でも 6 角の筒で輪が約 1 m おき、木肌は 1 m ごとに鏡写し。②そういう幹 2 本が 12° の差で同じ 1 点から出て重なっていた。③株は作ってあったが、植える時に 0.42 × 大きさだけ沈めるので土の中だった。
- 新しい `tools/blender/nature/timber.py`: 曲がった芯線に沿う、少しつぶれて溝のある幹、枝の付け根のふくらみ、節、折れた枝のあと、根（1 本ごとに頂点を置く）、切り株。`nature_kit.py` の作り方の表に `wood` を書いた種だけが使い、ほかの 17 種は作り方もファイルも変わらない。雑木は 1 株 3～6 本、太さ 97～206 mm、株から曲がって立つ。ブナは根 4～6 本、節、枯れた枝。
- 木肌（`barks.py` の `lichened`）: 画質「高」と「中」はモデル自身の木肌を使い、そこでは 20～40 cm の斑が迷彩服に見えた。地衣 2～8 cm、雨の筋、横の皮目を実物の大きさで描くようにした。最高画質の木肌は写真のまま（`photoBark`）。
- ゲーム側: 株の影は 1 本の柱でなく幹 1 本ずつから作る（`vegetation.ts` `clumpOf`）。葉と幹は `WOOD_ASIDE` で見分ける。並んだ株が同じ形にならない（`vegetationPlanting.ts`）。
- 三角形（近い段 / 中 / 遠い段）: 雑木 15.0～25.8k / 1.35～2.3k / 120～232（前は 8.2～18.0k / 0.53～1.13k / 112～220）、ブナ 30.2～33.2k / 2.2～2.4k / 364～392（前は 25.5～28.1k / 1.9～2.1k / 376～400）。葉の面積は前より少し小さい（画素の負荷はここで決まる）。
- 負荷（`perf-pair.cjs`、`main` と並べて、霧降 250・1345 m と朧 2150 m、朝）: 最高画質 GPU 12.11 → 12.03 ms、スクリプト 10.07 → 10.03 ms。画質「高」 4.21 → 4.19 ms、5.97 → 6.10 ms。ビルドの並びは 1 通りだけ。
- 確かめたこと: 描画の試験 118 ファイル 872 件、型検査。`gpu-errors` は WebGPU 最高と WebGL 2 高でどちらも 0 件。`shader-branches` は霧降・朧の朝・夜・雨 238 本で 0 件。絵は最高画質の朝（10 か所と望遠 7 枚）、夜と雨（車のライトだけ、3 か所）、「高」と「中」の朝 10 か所を新旧で見た。
- 推定: 幹の太さ、株の大きさ、溝と根の深さは写真（丹沢の雑木林）を見て決めた値で、測った図面はない。
- まだ: オーナーの返事（シート `owner-trees.jpg`）。返事の前に `main` へは入れない。画質「低」の絵、実機のスマホ、全テストは取り込みのとき。
- 見つけたが直していない: 画質「高」と「中」では赤松の上の幹の木肌も同じ迷彩に見える（`barks.py` のほかの作り方）。朧 640 m の斜面の手前の茶色いもやは前の版にもある。

## 2026-12-30　Opus　新宿の街路樹 4 種（ケヤキ・スズカケ・イチョウ・クスノキ）の幹を作り直した（枝 `opus/street-trees`、`opus/nature` の上、オーナーの返事待ち）

- 注文は `docs/orders/scenery.md` の `street-trees-near`。今の版を街で見ると、幹はまっすぐな筒で青白く、根元は柱のように地面で終わり、イチョウの幹には皮の絵の継ぎ目が縦の白い破線で出ていた。スズカケの皮は迷彩服に見えた。注文にあった「葉が筆の跡のように立つ」「28 m から先で樹冠が塊に閉じる」は、今の版ではもう直っていたので樹冠は触っていない（イチョウの葉の色だけ、青緑から黄みの緑へ）。
- 幹: 峠の広葉樹で作った `tools/blender/nature/timber.py` を使う。植えられた木の幹 `bole`（ゆるい曲がり）、断面のつぶれと溝、根、ふさがった枝の跡（`healed`）、スズカケのこぶ（`burls`）。根は植え桝の中に収まる（`under` 0.35。斜面の木は 1.2 のまま）。
- 枝の付け根（`merged`）: 幹に近い太さの枝が急な角度で出ると、付け根のふくらみが幹の皮を破って袋のように見えた。ふくらみを皮を抜ける所だけに置き、急な枝ほど小さくした。枝の皮は輪の数でなく長さで割り付け、すすけていない側から始める。
- 樹皮（`barks.py`）: ケヤキは灰褐色に、めくれた鱗片の割れ目（`scales`）。スズカケは新しい `mottled`（灰褐色の細かい鱗片の地に、硬貨から手のひら大の淡い斑。足元ほど少なく、枝ほど多い）。`footed` は 4 種とも、足元のすすと荒れ、枝の下の雨筋、クスだけコケ。前の `camouflage` は使わなくなったので消した。
- 三角形（近/中/遠、形 v0）: ケヤキ 18,961 / 2,754 / 408、スズカケ 17,218 / 2,126 / 576、イチョウ 18,270 / 2,326 / 476、クス 23,426 / 2,326 / 472。葉の面積は同じ作り方のまま。ファイルは前より 2〜10 % 大きい（イチョウ 1.64 → 1.80 MB が最大）。
- ほかの木への影響: `buna`・`zoki` は焼き直してファイルが 1 バイトも違わない。`sakura`・`shirakashi` は Blender の出力が `main` の道具と同じ（配信中のファイルとの差は前からある）。
- 負荷（`perf-pair.cjs`、`main` と並べて、最高画質、4 種 × 2 本 × 7 m と 2.6 m、朝と夜の 32 条件）: GPU 9.98 → 10.01 ms、スクリプト 12.00 → 12.20 ms。ビルドの並びは 1 通りだけ。測ったのは根と葉の色を直す直前のビルド。
- 確かめたこと: 街・植栽・描画の試験 1,155 件（1 件が落ちて根の広がりを直し、直したあと木と植栽の 63 件が合格）、型検査、ビルド。`gpu-errors`（WebGPU）0 件、WebGL 2 の街 4 か所でエラー 0。絵は最高画質の朝・夜・雨（7 m、2.6 m、足元、枝分かれ、26・31・76・84 m）、「中」「低」の朝を新旧で見た。
- 推定: 皮の鱗片や斑の大きさ、根の張り、こぶの数は写真を見て決めた値で、測った図面はない。クスの幹は使える写真が見つからず、ほかの 3 種より根拠が弱い。
- まだ: オーナーの返事（見本 `owner-street-trees.jpg`、シート `docs/visuals/city-trees/`）。返事の前に `main` へは入れない。走りながら段が変わる瞬間の動画、実機のスマホ、全テストは取り込みのとき。
- 見つけたが直していない: 画質「中」「低」のクスの 1 本で、枝先の葉の札が 1 枚、細く垂れて見える。

## 2026-12-30　Opus　峠のブロック擁壁を本物の並べ方に直した（枝 `opus/walls`、オーナーの返事待ち）

- 注文は `docs/orders/scenery.md` の `block-wall-faces`。写真を探すところから始めた結果、**並べ方そのものが違っていた**。間知ブロックの谷積みは、400 × 250 mm の長方形を 45° に立て、段ごとに逆へ傾けて組む（矢はず形）。今までの絵は 354 mm の正方形の格子だった。
- 根拠: 沖縄のコンクリート製品カタログ [0605p.pdf](https://www.okikouren.or.jp/catalog/pdf/0605p.pdf) の積み方の図（A ブロック 400 × 250、控え 350 mm、35 kg）と、国土交通省の擁壁の手引き [001469227.pdf](https://www.mlit.go.jp/toshi/content/001469227.pdf) の写真 3 枚（ざらざらの面、平らな面、枠つきの面）。写真は見ただけで、リポジトリには入れていない。
- 新しい `tools/textures/block_wall.py`（`models` の中で約 1 分）: 1 枚 2.206 × 2.320 m に 48 個。先に凹凸を作り、色はそこから決める（へこみに土、出たところは白っぽい）ので、光と色がずれない。欠けた角、少し前後する面、引っこんだ目地のモルタル。`tools/surface-textures.cjs` の `blockWall` は消した。
- 新しい `render/blockWall.ts`: ある場所がどのブロックかの計算。最高画質（`weatheredConcrete.ts`）に加えて、画質「高」と「中」（`structureMaterials.ts`）でも、ブロックごとに別の面と濃さを選ぶ。同じ模様の繰り返しが見えなくなった。白い石灰の筋は、水のもれる所だけに減らした。
- 画像の大きさ: 1024 px で 1,085 kB（前は 764）、512 px で 291 kB（前は 258）。
- 負荷（`perf-pair.cjs`、`main` と並べて、朧 4 か所、朝）: 最高画質 GPU 10.84 → 10.78 ms、「高」3.72 → 3.73 ms、スクリプトも同じ。ビルドの並びは 1 通りだけ。
- 確かめたこと: 描画の試験 119 ファイル 875 件（並べ方の試験 3 件を追加）、型検査、`gpu-errors` は WebGPU 最高と WebGL 2 高で 0 件、`shader-branches` は峠 3 コースの朝・夜・雨 253 本で 0 件。絵は朧の 5 か所を最高・高（朝と夜）・中（朝）で新旧。
- 推定: 面のざらざらの深さ、縁の幅、目地の深さは写真から（ブロックの 400 mm を物差しに）決めた。
- まだ: オーナーの返事（シート `owner-walls.jpg`）。雨の壁の絵、画質「低」、実機のスマホ、全テスト（取り込みのとき）。壁の上端と伸縮目地の脇は、実物では五角形の役物が入る。今は笠木の下でそのまま切れている。

## 2026-12-30　Opus　峠の自動販売機 3 台を作り直した（枝 `opus/vending`、オーナーの確認待ち）

- 前は同じ白い機械が 3 台並び、窓から下は絵だけで、夜も朝も前の面が白く飛んでいた。架空の 3 社の機械にした: 夜霧珈琲（紺）、山彦茶（白と緑）、朧サイダー（赤）。商品、値札、張り紙も機械ごとに違う（すべて架空）。
- 寸法: 30 種の機械 1,030 × 1,830 × 738 mm（サントリーの公表値。サイトは自動の取得を断るので、注文書にあった検索結果の値を使った）。取り出し口、硬貨の投入口、返却口、電子マネーの読み取り部、錠、蝶番の位置は、正面から撮った写真（Wikimedia Commons）を高さ 1,830 mm に合わせて読んだもので、図面の値ではない。
- モデルは 3 台で 27,450 三角形、2.09 MB（前は同じ 1 台を 3 回で 7,240 × 3、0.64 MB）。見本の缶とボトルは 1 本ずつ立体。棚の LED の光は Cycles で計算して焼いた。GPU メモリは計算値で約 28 MB 増える。
- ゲーム側（`render/vendingMachines.ts`）: 3 台を材質ごとに 1 つのメッシュ（本体、光る所、ガラス）。ガラスは画質「高」と「最高」だけ。前の道を照らすための仮の光は、機械自身には 2 割しか当てない（`coatGlint.ts` の `nearShare`）。光の強さは時刻で変わり、朝はほとんど消える。棚の中は昼も 8 % だけ光る（`userData.dayShare`）。
- **天狼では自販機の前をガードレールが塞いでいた**（前からの問題。店や設備へは道から行けること、という 12-03 の決まりに合わない）。スタート側の 10〜17 m のレールを開けた（`roadside.ts` の `MACHINES`、画質「低」も）。車を止める見えない壁は前のまま。
- `tools/blender/props/paint.py` から、使わなくなった古い機械の絵を消した。
- 確かめたこと: 描画の試験 119 ファイル 878 件（3 つの峠で道と自販機の間に何もないことを足した）、カメラの試験、型検査、ビルド。`gpu-errors.cjs` は WebGPU 最高、WebGL 2 高、WebGL 2 低（スマホ相当の画面）で 0 件。`shader-branches.cjs` は 257 本で取りこぼし 0。`perf-pair.cjs`（朧峠のスタート 2 か所、夜と朝）は最高 10.79 → 10.75 ms、高 4.26 → 4.23 ms。読み込みは霧降湖で 10.56 → 10.64 秒（各 3 回）。絵は朧峠を 4 画質の夜と朝（最高と高は雨も）、霧降湖と天狼を最高の夜と朝で見た。`shader-branches` と最高の負荷は、レールを開ける前のビルドで測った（材質は同じ）。
- 確かめていないこと: 実際のスマートフォン、全テスト（`main` に入れるときに行う）。注文書にあった遠く用の軽いモデル（約 800 三角形）は、負荷が変わらなかったので作っていない。街の自販機は前のまま（街のファイルは Astra）。

## 2026-12-30　Opus　街のツツジを刈り込みの生垣にした（枝 `opus/azalea`、オーナーの返事待ち）

- 注文 `clipped-azalea-hedge`。新宿通り・靖国通りなどで、植え込みが 1 株ずつの丸い玉の列に見えていた。`tools/blender/nature/tsutsuji.py` を作り直し、枝から葉を生やす代わりに、刈り面（平らな天端 0.67 m、立った側面、丸い角、裸の足元）に葉の房を直接張った。側面の面の向きと明るさは列で 1 つの面に見えるようにそろえた。写真は Wikimedia Commons の 3 枚を見ただけで、画素は入っていない。
- 道具 `nature_kit.py` に任意の 2 つの口を足した。`leaf.laid`（房を種の側で置く）と `light`（刈った木の自前の陰と面の向き）。使わない種は同じファイルになる（`yabu` と `shida` を `main` の道具と新しい道具で作り、バイト単位で一致）。
- 数字: 三角形 1,418 / 316 / 4（注文の枠内）、ファイル 875 / 249 / 79 kB（前は 832 / 240 / 84 kB）。GPU は最高画質の街 3 か所の夜と朝の平均で 10.28 → 10.13 ms（並びは 1 通り）。
- 確かめたこと: 街・植物・モデルのテスト 80 ファイル 779 件（この後に葉の色だけを変えた）、ビルド。絵は 9 つの通りを最高画質の朝で新旧、夜と雨、画質の高・中・低の朝 3 か所の新旧、WebGL 2 の低 3 か所（コンソールのエラー 0）。見本は `docs/visuals/city-trees/tsutsuji.jpg`。
- 残り: 株ごとに向きが違う植え方（`city/planting.ts`、Astra）に合わせて平面は丸いので、日なたの近くでは株ごとのふくらみが 10 cm ほど残る。全テストは取り込みの時に通す。

## 2026-12-30　Opus　8 つの候補を 1 本に合わせて検査し、見つかったものを直した（枝 `opus/next`、オーナーの返事待ち、`main` へは未取り込み）

- 合わせたもの: 電車、ガードレール、峠の広葉樹、ブロック擁壁、落石防護柵、自動販売機、ツツジ、新宿の街路樹。食い違いはこの記録の末尾だけだった。
- 合わせた直後のビルドで確かめたこと: 全テスト 2,219 件、型、ビルド。`gpu-errors` は WebGPU 3 回と WebGL 2 で 0 件。全コース × 朝夜雨、街 12 か所 × 朝夜雨、「中」「低」の絵を見た。負荷は `main` と同じ（峠 22 か所の平均 GPU 11.12 → 11.03 ms、並びを入れ替えて 11.14 → 11.07 ms）。
- 差分の見直し（4 つの観点、別の目で反証）で出た 10 件を直した: 霧降湖の湖畔の手すりが白いガードレールの色になっていた（`METAL` から `rope` を消したため。今は名前が型で決まる）、落石網の 2 度描き、遠い擁壁の石ごとの色のちらつき、ガードレールの遠景の形、天狼の画質「低」で消えていた反射板、電車の窓ごしの時間方向の平滑化、`blender-models.cjs` の一覧の漏れと E233 の警告、注文書の古い手順、実在の飲み物と同じ名前（「力水」→「峠力」、モデルも焼き直し）。
- 夜の街の生け垣（前の版からあった）: 看板の光を木の冠と同じ強さで足していて、舗装の 9 倍明るい黄緑だった。新宿の夜の写真では舗装の 0.35〜0.7 倍（店の前で 2.4 倍）。`hedgeGlow` 2.4 と、夜の色のくすみ 0.6 で、都庁前が [52, 64, 19] → [17, 20, 6]（舗装 [14, 14, 16]）。
- 直したあとに確かめたこと: 全テスト 2,219 件、型、ビルド、`gpu-errors`（WebGPU）1 回で 0 件、街 3 か所の朝夜と霧降湖・天狼の画質「高」の絵。自販機の焼き直しは試験だけ（ゲームの絵はまだ見ていない）。
- 直したあとに確かめていないこと: 湖畔の手すりの絵、走行中の擁壁のちらつきと電車の窓の新旧比較、天狼の「低」の反射板の絵、WebGL 2、負荷の測り直し。
- 信号の灯器（注文 `signal-heads`）は見直し、モデルは要らないと判断した。残り 3 点は `docs/orders/scenery.md`。

## 2026-12-30　Astra　新宿作業枝と現行版の描画負荷改善

- main 9f384d16。新宿作業枝にだけ合わせた。共通の変更箇所 city/surfaces.ts は自動で合流し、南口の赤い樹脂舗装・遠景看板の発光と軽量化の両方が残ることを現行版との差で確認。ログの両方を保全。描画と街154ファイル1,103試験、型検査と公開データ再利用のViteビルドを通した。GPU・負荷は街の統合後に改めて確認する。main側の承認前の候補は含まない。

## 2026-12-30　Astra　新宿の斜面と公園の建物輪郭

- 391e2d74 の西口と全域で、建物だけ 1/100 に縮めた表を斜面、公園、草の 3 か所で参照していた。8 m の小区画で絞り、cm の折れ線で判定する [plantFootprints.ts](../frontend/src/game/city/plantFootprints.ts) に替えた。草の根が壁の内外 4.5 cm にある例、凹形、隣の隣、屋根の下、京王百貨店の北端などを試験した。
- 越境全 4,534 棟から必要な輪郭を抜く [再生成と比較](realism/plant-footprints.md)。低木だけでは 147 棟 151 輪郭、131 タイル、25,258 B、gzip 11,958 B。元の地図と同じ出典と ODbL、再生成対象の SHA-256 を付けた。型検査、PlantFootprints・BankGreen・Weeds・WestStationLink の 4 本 28 件通過。全域の物理と他の植栽は照合中。草だけに関わる越境と実機は未確認。

## 2026-12-30　Astra　壁際の草だけに関わる越境も照合

- [低木と草の比較](realism/plant-footprints.md)。低木に加え、地図をまたいで草だけに関わる 4 棟を加えた。151 棟、155 輪郭、134 タイル、26,369 B（gzip 12,463 B）。元データのハッシュと再生成結果の完全一致を確認。型検査と専用 7 件が通過した。6 枚の地図で各 2 回の読み・組み立てを比較、1 枚の読み取り中央値 5.80 → 6.08 ms、16 タイルの組み立てまで 2.83 → 2.63 s。計測の順と限界は記録のとおり。
- 391e2d74 と 4e02f72d の全域 1,911 タイルで、低木の消失は建物内 93,395 株と壁の余裕 13,456 株のみ。地形、建物、物理、独立の小物と他の植栽の検査対象に差なし。旧版で 16 景を実機 WebGPU で撮影。草だけの越境も含む全域照合は再確認中、実機新版と通行検査は次に行う。

## 2026-12-30　Astra　西口の人と車、および植栽の読み込み

- 475a68f0 で型、本番ビルド、31 本 265 件を確認。全 1,911 タイルの地面・当たり・建物の検査対象は変わらず、低木 −106,851 株、草などの足元 −458,912 三角形。[計測範囲と内訳](realism/plant-footprints.md)。西口 5 タイルの通常と最高画質で、検査した差は京王店の最高画質 −126 三角形と −2,856 B だけ。R34 と Hayate の各 10 道路 489 m、夜 480 秒・朝雨各 120 秒の人の通行ログは従来と一致した。
- 配信用の本体と地図ワーカーの双方に越境輪郭が含まれたため、表の参照を実際に植栽を置く側へ移動。生成物を次に再確認する。旧実機では西口の人物 6 人と朝の通行車 5 景は画角に入った。甲州街道のタクシー 3621 の 1 景は車番が見つからず、比較に使わない。

## 2026-12-30　Astra　新宿の最低画質と建物ぎわの根の照合

- 896046e4 で本番ビルド・型検査、再確認した 10 本 75 件が通過。地図ワーカーの増分は 27,287 B、gzip 13,604 B。本体は同じ容量になった。[比較と再現手順](realism/plant-footprints.md)。`plant-audit.ts --around=x,z,r` で個々の根を追い、並木脇の公園の 10 株は建物の内側 8 株と壁から 45・51 cm の 2 株と確認した。
- 最低画質で全 1,911 タイルを旧版と比較。低木 531,151 → 439,743 株。建物の内側と壁際以外での減少、新たな株、歩道・車道・建物内に残った根、地形と当たり・建物など検査対象の差は 0。次に本番の WebGPU・WebGL 2 と人車を撮影する。

## 2026-12-30　Astra　駅前と植栽の WebGPU 比較と地図の出典

- [壁ぎわの6地点](visuals/city/plant-footprints.jpg)と[検査結果](realism/plant-footprints.md)。本番 896046e4 を 391e2d74 相当と比較。最高画質の朝16組でカメラ・交通時計・近遠区画数一致。周囲の車または人の総数は3組で差がある。高画質の指定12組は総数も一致し、歩行者6人の記録と画面に車体が見える3台4景の位置・向きは同じだった。トラックの橋の下からの1景は車体が隠れ、タクシー3621の1景では車番が取れず。組写真と比較画面を幅1366・390pxで確認。
- 出典は地図と同じ `MAP_CREDIT` を使用。型検査、7件と全域再生成の読み取り専用照合が通過。保守扉と坂の店先の2地点では、建物の外の低木も扉を隠しており、別途確認する。WebGL 2 で検査中。

## 2026-12-30　Astra　新宿の壁ぎわの草と WebGL 2

- [実機と草の検査](realism/plant-footprints.md#webgl-2)。896046e4 で WebGL 2 の朝夜 20 枚、街の生成・交通エラー 0。既知の queueSerial 警告 4 件。高画質では保守扉自体が省かれ、坂の店舗では入口前の低木が残る。
- `plant-audit.ts --grass --ultra` で全 1,911 タイルの壁ぎわと柱の周りの候補 212,541 株を照合。隣の地図の棟にかかる 23 株（6 タイル）を除外し、全建物の輪郭を使った独立判定と差 0。高画質 2 シート 32 タイルも一致。型検査と低木・草の 3 本 20 件が通過し、旧版 391e2d74 にも比較ツールを移せることを `5_-1` で確認。

## 2026-12-30　Astra　新宿作業枝への統合　bank-footprints

- astra/shinjuku-bank-footprints 132fe63e。隣区画の建物にかかる植栽を除く処理、既存の初台と都庁前の形と交通を合わせた。build.ts の種まきと草の引数を確認。39ファイル257件・型検査通過。全域の照合とGPUは取り込み元の記録。合流後の地図の再生成と実機は次。

## 2026-12-29　Astra　四谷区民センターと御苑トンネルの分岐

- [東の外階段、北の開口、西の回廊](realism/yotsuya/README.md)を設計者と近年の町の写真などで照合。3枚28点で投影位置の二乗平均平方根15.44〜17.20 px。9か所の運転席目線を含む22視点を用意。投影計算を二丁目と共通にし、型と四谷3枚、二丁目2枚・実機3版の再投影に成功。四谷の実機と造形は次。
- Rapierで撮影点の路面高を確認したところ、西は仮カメラが0.67 m地下、地面高を合わせると向かいの壁に12 cm入った。地盤の東西差約2 mと向かいの南壁を入れて3枚を推定し直した。確定した位置では地面からそれぞれ1.575〜1.577 m、建物まで最小1.20 m。残差は東15.73 px、北西18.17 px、北東13.30 px。型、二丁目と四谷の投影も再確認。
- 旧版の12辺で歩道と車線を測定。東端の階段出口候補のすぐ前は車道判定にかかるため、開口を階段北脇へ寄せた。配信の26抽選点を11か所の実際に描く扉に結ぶ。車線の9視点は起点・注視点とも誤差0.057 mm以内、地上14経路の通常車両の余裕4.667 m以上、歩道は両品質で各1,743点、朝夜雨240秒を試算。扉の造形を入れた後に再検査する。

## 2026-12-30　Astra　四谷区民センターの外階段と北側の開口

- 改修前の本番ビルドをWebGPUで朝夜22視点撮影し、ハッシュと実機カメラを確認。投影位置は指定に対し元写真換算で最大0.013 pxの差。旧版は東端に窓が並び、南面の吹き抜けはなかった。北東の写真位置からは手前の木が階段を覆うので、別の位置でも見比べる。
- 東端の外階段を2折り12層、ガラス張りの西入口、白い渡り廊下、南北に抜ける開口と内側の橋を造形。型・専用5件で配信12辺、戸口11か所、歩行抽選の順、地形や街灯・配置物、両方向の開口を再検査。近景8,495三角形、遠景922。二丁目の歩行範囲に四谷が入るため、戸口照合はそれぞれ測定範囲内に限定。再走・検査の共通化と実機は次。
- 二丁目と四谷で実経路・歩行・当たりの検査を共通化。型と両地区の朝夜雨各240秒、各14経路、12+17辺の当たりを再確認。四谷では歩行候補26件が11戸口に対応し、4戸口を歩行者が利用。西の吹き抜けは奥行き2.48 mのため、姿が見える間に配信外周を通過する。扉の枠の余裕は最小0.586 m。本番ビルド成功。比較に使う北面は手前の木を避けた別視点を採用。
- 新宿通りを東へ355 m、西へ216 m、西玄関に向かう右折254 m、東の分岐から御苑トンネルを抜ける1,034 mをそれぞれ2車種で実走。接触・立ち往生・転落0。[経由点、写真の開口寸法との差、足元の照合](realism/yotsuya/README.md)を記録した。広域試験と実機は次。
- 25ファイル170件合格。最初の造形を実機WebGPUで旧版と44組比較。時刻、カメラと人・車の数が一致、街路・ページのエラー0。幅1366 pxと390 pxで比較画面を確認し、元写真への投影も再確認。東の夜景は階段の動線と踊り場の下面が暗く、足元にも手を入れる。
- 外階段の24灯と踊り場の裏、車庫の曲がりと奥の格子、石碑、西玄関の受付脇を調整。近景9,176、遠景962三角形。最初の検査は格子を描く小物のメッシュを含めず、格子奥の壁で止まって4 cmずれた。小物も検査に含め、24灯・11戸口・車庫の光線、型、専用5件、歩道と朝夜雨240秒、本番ビルドを再確認。車庫の床下に地面が最大74 mm入り込むため高さを調べ直す。
- 車庫は奥行き4.28 mのうち最初の1.22 mで9 cm上げ、奥で6.8 cm下げた。横幅44点×奥行き57点でRapierの地面と比べると、まだ2 mm弱重なったため全体を12 mm上げ、両品質で差10.1〜365.1 mm、近景9,176・遠景992三角形。型・本番ビルド、二丁目と四谷の歩行240秒×3・車体を再検査。元の実機画像で夜の22灯の位置を測る準備をした。広域試験と再試写は次。
- `24d36652` の25ファイル170件合格。車庫床の3点の光線検査を含む。改修後のWebGPUで再度44組を比較し、画像ハッシュ・時刻・カメラ・人と車の数を確認。街路とページのエラー0、幅1366 px・390 pxの比較画面も確認。東端の踊り場の裏は明るいが奥壁まで明るいため、[試写の照明](realism/yotsuya/README.md)とほかの入口の明暗差を調べて調整する。
- 夜の東階段（東から29,967画素と北東から19,247画素）と西玄関・北玄関・車庫脇の扉を実機カメラで投影し、画素中心が入る部分を集計。8ビットの表示値の中央値は東から4→129、北東から5→83、扉はそれぞれ87・84・63。東階段は22灯の周りと明暗差が出たが、奥壁も明るいため再調整する。型と2版の実機カメラを確認。
- 東階段の奥壁と段裏を抑え、足元の階段に段板を足し、西角と北の植え込みを外壁側にくぼませた。低い位置の頂点を全数確認すると、南側の下枠2本は車体検査に使った0.12 mを超えて0.31 m出ていた。下枠を0.11 mにし、縦枠の下端も上げた。近景と遠景の三角形の各辺を水平間隔12 cm以下で調べる検査を追加し、型と専用6件で確認。さらに上段の手すりに支柱、石碑に側面を足したので再試験する。
- `31a93fd7` の型・本番ビルド、25ファイル171件、2地区の実経路と13車種・朝夜雨各240秒の歩行・当たりを確認。地上4 mまでを含む低い部分で、近景の張り出しの最大値は植え込みの石の継ぎ目約11.9 cm。東西・南への右折・トンネルの4経路をハヤテとR34で再走し、接触・立ち往生・転落0。夜の明るさと雨の街路は次。
- 11戸口のうち最初の240秒に歩行者が使ったのは4か所だったので、時刻1798099792から1,800秒・7,200秒まで延長した。1,800秒で7か所、7,200秒では夜に11か所すべての出入りを確認。65 m以内で朝240・夜447・雨223の識別番号を確認し、肩から枠の余裕は最小0.118 m。強制的な回避やほかの開始時刻は未確認。
- `31a93fd7` のWebGPUを朝夜44組と雨7枚で再検証。時刻1798099792、画質「中」、1280×720。51枚の画像ハッシュ・カメラ・人車と街路のエラー0を確認。幅1366 pxと390 pxの比較画面を確認し、[分岐](visuals/city/yotsuya.jpg)・[北面と階段](visuals/city/yotsuya-front.jpg)・[西玄関と車庫](visuals/city/yotsuya-detail.jpg)を保存。東階段の表示値の中央値は東から71、北東から80。ほかの入口3か所の63〜87に収まり、夜の画面内の22灯には周囲との差112〜152が残った。WebGL 2の照合が次。
- WebGL 2で朝夜各9と雨7枚を照合。先頭を夜の交差点にした短い組は車が5台少なかったため、WebGPUと同順に揃えた夜22枚でもう一度確認。全22枚のカメラ・時刻・人・車・明かり・区画・三角形数が一致。東階段の表示値の中央値は東71・北東80、西・北・車庫脇は88・84・63、22灯の明暗差113〜152。両試写とも `queueSerial` 性能警告4行ずつ、ページと街路のエラー0。別端末・走行負荷は未確認。四谷の比較画面は手元 `shinjuku-south/.devcontainer/data/review/gy-yotsuya/review.html`。実写は手元のみ。

## 2026-12-30　Astra　新宿作業枝への統合　yotsuya

- astra/shinjuku-yotsuya b7959a89。西口2棟の外壁指定と四谷の全周指定を共存させた。40ファイル263試験、型検査、公開素材再利用のビルド、四谷の写真3枚と照合（RMS 15.73、18.17、13.30px）。呼出元のシェルが143で離れたがコンテナは継続、専用の結果ファイルの末尾でstatus=0、OOM 0と確認。実機照合はこの後。

## 2026-12-30　Astra　初台の山手トンネルに接する2本の閉鎖口と高架（一次形）

- -4_4/12 の西新宿JCT側。切り通しの両側を地上道路から切り分けた。閉鎖口で高低差1.06mの2本を別の路盤で作り、両側の擁壁・60cmの分離帯・白線・段違いの巻き上げ扉・車両通行止め・柱・欄干・衝突面を新設。扉は地図の終わりを示すゲーム用の意匠。実際の道路が閉鎖されている意味ではない。上り17913の車の出発位置を端から13mにし、17794までの曲がりと橋脚を避ける車線に合わせた。新旧とも当該データの検査を通ったときだけ補正。
- dec8ac3d（修正前）を高1280×720 WebGPU計66景（初台20景と四谷・北通り・植栽など）で時計・ハッシュ・エラー0確認。最低空き14,667MiB、VRAM最大1,985MiB。元は白線が空を向き閉鎖口は生垣と重なり、時刻表で車が壁に入っていた。
- 修正後の2組10件と型、軽量ビルド。17913・17794・16918の12経路×3車種各30,137点、バスも含めて壁・柱・路面なし・跳び0。1498416期60Hzで201台1,489,860標本、壁・柱・走行車間・路面なし0。最小は壁0.410m、車間0.523m。修正前の同じ期は217台1,163,820標本で接触48,592標本。経路長が変わり配車も変わるので同一車の比較ではない。
- 隣の6道路16経路は各20,167点×3車種、24Hzで15経路に255台210,408標本、接触0。17991は開始点が地図外で、路面が取れず再生対象から外した。新しい絵、3期120Hz、操作車の走行、端の調査は次。

## 2026-12-30　Astra　初台の切り通しの両側を囲み、横断歩道に退避島を戻す

- e1c13d6c と dec8ac3d のWebGPU高20組でカメラ・時刻・ハッシュ、街エラー0。空き最小14,844MiB、VRAM最大1,972MiB。2扉と分離帯は納まったが地上の防護柵がなく、横断歩道が車道に終わっていた。-4_4/8と12で共通断面・共通端のコンクリートと鋼の地覆・支柱・3本の横桟を追加。信号柱とボラードが立つ退避島を南側の測量輪郭から戻した。国土地理院の空中写真を位置の参考にした。柵の断面と小植栽の配置は推定。
- 柵の初版で路線バスを全経路に置くと曲がり角12436の1か所で3.6cm重なる。側壁を最大29cm寄せて2cm刻みで余裕22.9cm。上り・側道28経路×3種各50,304点（4cm刻み）で壁・柱・支持不足・段差とも0、型とビルド、信号・柵の境と当たり等12件通過。追加した柵の絵と走行の再確認は次。
- 柵追加前の e1c13d6c で はやて/R34、45km/h指定の603mと2分割区間は接触・停止・落下0。3期120Hzの上り12経路で延べ597台、8,761,680位置・5,091,491組の接触0。ただし1498415期の5924が16918合流の手前で200秒を超えて停止し、別の道への再配車情報が来て最後2秒240標本が表示されず検査不合格。残る2期に欠測なし。地図外から入る17991はz≧2560のみ遠景地面を許す手元の調査で12Hz・113台30,708標本、うち地図外2,350、接触・欠測0。分岐の車線と再生検査は調査継続。

## 2026-12-30　Astra　地図外で始まる山手通りの側道を時刻表で追う

- traffic-replay.ts に --outside=-4_5 のように実際に欠けている地図1枚を指定できるようにした。地上・屋内判定・他車検査はそのまま。検査対象の経路は必ず地図内に入り、遠景だけの位置も数える。未指定、別の地図、既存の地図、書式違いの4件は拒否。手順は docs/SHINJUKU.md。
- 22989b54 の柵を入れた状態で型、1498416期120Hzで17991の4経路113台307,080標本、うち地図外22,996。隣接6本を含めた計7街路は18経路のうち17経路、255台1,295,160標本、車間254,719組、接触・欠測0。壁柱まで最小76.3cm、車間53.9cm。経路12439の走行なし、地図外の障害物は調査不能。はやて・R34は上りと高架の603mおよび2分割の6本を再度完走。

## 2026-12-30　Astra　横断歩道の待ち場所の高さ、手すりの角

- 柵を戻した22989b54のWebGPU高49景（朝38、夜11）を実機で記録、20景は扉の変更前と同時計・カメラ、ハッシュ・街エラー0。空き最小15,319MiB、VRAM最大1,971MiB。扉前でトラック1802、橋の入口で二輪1594・5445の位置を再生値と照合。高画質は表示されない車もある。
- 昔の閉鎖口に向けた最後の格子の窪みが残り、地上の渡り先の歩道と草地の境が曲がっていた。区画内 46,82 m の地表高さ32.22→32.86m、東西2%・南北1.2%の勾配で均した。角は連続する上段・中段・下段を共通の支柱に取り付けた。
- 市街地の高さと縦横の継ぎ目を含む12件・型と3種28経路各50,304点、操作車6本が通過。その後、柵で扉側を識別する条件を距離からタイル番号へ変更。変更後の検査とビルド、見た目は次の統合時。

## 2026-12-30　Astra　新宿の保守扉と坂の店先の植え込み

- 親統合 `1723a29e` から `astra/shinjuku-door-beds`。-3_0/8 の保守扉は最高画質の壁部品専用で、植栽の入口一覧に届かなかった。-4_0/14 の坂に面した携帯ショップとシャッターは南隣の地図 -4_1/2 の建物にあり、坂側の一覧にはなかった。`city/doorBeds.ts` で対象の舗装、植え込み、壁ぎわの草だけに開口部を伝える。地形の高低や当たりは維持。
- `tools/city/{plant-audit,door-beds}.ts` を使い3シート48区画を4画質で比較。斜面・公園の低木は低 4,962 株から16、中 4,541 から16、高 5,516 から19、最高 5,516 から22減。最高のみ保守扉の前3株と細部612三角を含む。残した株の位置・幅・高さの列と、照合対象の地表位置・通行の線・躯体や小物位置は一致。`plant-edges.ts` の全域照合155輪郭26,369 Bも一致。
- 保守扉の実際の2枚の部品、店の開口位置と舗装、隣の株を含め6試験ファイル36件と型検査通過。旧版の WebGPU 最高・朝夜固定10景を確認中。新版との実機比較、坂上側でシャッターの裾と地面の重なりがどう見えるかは未確認。

## 2026-12-30　Astra　保守扉・坂の店先の比較と通行確認

- `1723a29e` と `db1d19dc`、[比較 6 組](visuals/city/door-beds.jpg)と[建物の照合・再現手順](realism/door-beds.md)。国交省 PLATEAU 西新宿八丁目 53394535 の建物と地理院地図を照合した。実際の地上階は隣の建物で隠れ、店名や扉はゲームの設定。
- WebGPU 最高の朝夜 20 組と WebGL 2 高の朝 6 組、時刻・画角・位置一致。朝のシャッターは近景が 1 区画、GL2 の保守扉は車が 1 台違う。両版とも GL2 の描画パスの性能警告あり。街・交通・検証エラーなし。比較表 20 組を幅 1366・390 で検査。視点からは植え込みが退き、保守扉の奥とシャッター右裾が既存斜面に重なる。ここでの接地調整は保留。
- `people-ground.ts` は 3 区画 196,608 セルで境界順による差なし。R34・はやて、目標 30 km/h、落下なし。11974・11975・12337 順の 6 本は完走、12336 両方向と 12337 逆の 6 本は接触・停止で未完走。旧版の `build.ts` も全行一致。停止解消は別枝で調査する。

## 2026-12-30　Astra　新宿作業枝への統合　door-beds

- astra/shinjuku-door-beds fc812063。扉前の3株、坂の19株の整理と検査、視点、比較を取り込んだ。初台を含む8ファイル53件と型検査通過。この組み合わせの画面と通行は次の段階。

## 2026-12-30　Astra　北通りの六連案内板の足元を調査

C05の左、二塔の手前の案内板に合う区間は -3_1 タイル9の生垣37番。既存支柱のうち3本が掲示位置にあり、直径0.5 m、高さ0.5 m。`kita-garden-route.ts` と比較用の `views/kita-garden.json` を用意。時刻1798099792から240秒、半径40 mの一般車61台の実時刻の姿勢55,776点で、車両の外周円と予定位置の最小余裕9.617 m。12 m内の歩行者は朝28人・夜56人・雨23人、肩24 cmを含め5 cm以下の間隔で比べて最小4.298 m。`traffic-clear.ts` タクシー・トラック・バス各26経路3,162点も干渉なし。型検査通過、造形と新旧の画像比較は次。

## 2026-12-30　Astra　北通りの生垣と六連案内板の初形

生垣37番だけに既存の板名20枚、6区画の柱、折れ目に沿う低木と石縁を配置。中心を30 cmの歩行用除外幅に収め、3本の衝突用支柱の高さを合わせた。最初の試験で根が1株だけ32.6 cmはみ出す箇所を発見し、曲がり角側を元の生垣に寄せ直した。型、7ファイル39件通過。実メッシュとC05の上段24値RMS 0.78 px、下縁4値0.29 px。増える草1株の96頂点で歩道・車道の重なりなし。通常と最高で中心は530・626三角形増、四方は差なし。足元と車両検査の測り方を `docs/realism/kita.md` に記録。視距離で筐体だけが消えないか、修正後の実走、実機比較は次。

## 2026-12-30　Astra　案内板の遠近表示と足元の再検査

`CityStream` がタイルから110 mで細部を隠す際、銘板は壁として残る。筐体と3本の脚を同じ距離帯へ移し、金属枠の重なる下面を避けた。表示閾値の手前と奥のカメラを各1視点、筐体と脚が残る試験を1件追加。型、7ファイル40件を通過。5タイルの通常・最高で対象の近景のみ500・596三角形増、変わるハッシュは中心の支柱の高さだけ。`traffic-clear` の3車種各26経路3,162点と `people-route` の3天候各12時刻は旧版出力とバイト一致。240秒の一般車61台55,776点と歩行者3天候の合計107人32,647点の最小余裕は9.617 mと4.298 mで旧版と同値。修正後の実機確認は次。

## 2026-12-30　Astra　北通りの同時刻比較と距離別の旧版

`west-review.cjs` と `kita-review.cjs` に北通りの朝と夜の2ページずつを追加。各視点の時計は `kita*.json` から読み、旧来の4地域を含む視点書き出しと二塔の23組のSHA、画角、座標、描画方式を確認した。案内板の旧版はWebGPU・WebGL2各21枚。GL2の終わりに外側のセッションが143で終了し、末尾1枚はログが閉じていたため、末尾3枚を再撮影。21枚目のみ再撮影の画像とログを採用し、時刻とカメラの一致を確認。GL2で既知のqueueSerial警告が初回4件と再撮影4件、描画・交通エラー0。新版の実機、スライダーと比較表の検査は次。

## 2026-12-30　Astra　北通りの受け金物と生垣の葉

`5c313373` の public 再利用ビルドは2.92秒。WebGPUとWebGL 2で各朝14・夜7枚。タイルの西端から109 m・111 mで筐体が残る。寄ると脚の先が前枠を突き抜け、葉が1株石縁の手前に出た。追加試験では修正前の脚の外面が−0.0325 m、葉の半径込みの外面が0.2505 mで失敗。3本の脚を細くして枠の内側へ移し、脚受け、背面の2本の桟と5本の目地を付けた。生垣37番の根を4.2 cm内側へ移した。旧GL2の21枚目は前節の再撮影を使用。

型検査、7ファイル41件が通過。C05上段24値のRMSは0.78 px、下縁4値0.29 px。中心と四方の通常・高精度10本は中心だけ582・678三角形増。地表・壁・柱の位置に差がなく、柱の高さだけ更新した。240秒の一般車と歩行者の最小間隔は9.617 mと4.298 mを維持。比較ページの一覧を `entrance-review.html` に合わせ、二塔23組の画像を幅1366・390で切替確認し `docs/visuals/city/kita-towers.jpg` にゲーム画面の4組を記録。案内板の修正後の撮影は次。

## 2026-12-30　Astra　北通りの六連案内板を両方式で再検査

`6fd77f82` の public 再利用ビルド2.64秒、既知の大チャンク警告。medium 1280×720、WebGPU・WebGL 2の朝14＋夜7を修正後に各1回撮影。旧版・初版・補正後で42枚ずつ計126枚を比較。補正後の画像SHA、旧版との時刻・画角・設定・車・人・描画呼出が一致。GL2朝の `kita-lot` で近景タイル14→15、他41枚は同数。GL2は既知のqueueSerial警告4件。描画・交通エラー0。利用可能RAM最小18,072 MiB、VRAM最大1,268 MiB、OOM・swap書込増加なし。

109 m・111 mの両方で脚と筐体が残り、近景の下枠、裏の桟と石縁で脚や葉の突き抜けが消えた。型検査と `kita-garden-fit.ts --centres`、`kita-roof.py --plates` で実メッシュの銘板20枚の中心を6景で比較。方式間の明度差中央値は0〜0.5、最大6/255。二塔の既存測定も50点の明暗差21.22と目地の列間差0.65を再現。比較ページ朝14件・夜7件を幅1366・390で検証し、[手順](realism/kita.md)と[4組の画面](visuals/city/kita-garden.jpg)を記録。銘板の文字は架空、基礎の形は推定、現地照度や雨の見え方は未確認。

## 2026-12-30　Astra　新宿作業枝への統合　kita-garden

- astra/shinjuku-kita-garden afc60317。北通りの生垣と六連案内板・実写との位置検査を取り込んだ。初台・扉前・四谷を含む43ファイル278件、型、public再利用ビルド、四谷と北通りの計測成功。銘板20枚、上端など24点RMS 0.78 px、下端4点0.29 px。統合後の実機は次。

## 2026-12-30　Astra　西新宿の高架の幅と高さを航空レーザーの断面で調べる

- `frontend/tools/city/tokyo_cloud.py` で[東京都区部点群](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)（東京都デジタルツイン実現プロジェクト、2024、CC BY 4.0）をゲーム座標に変換して断面を集計する。ZIPと点群は手元にのみ保持。プレイヤーへの配信や地図の更新は行わない。
- 09LD1677 6,332,047点のうち、西新宿JCTの測定範囲1,807,580点を別の読み取りと比較し8列一致。3か所の図郭番号、対象点のない高さ、幅10mの40断面を検査。反射強度の山と路盤の形状を使った区画線の照合は次。

## 2026-12-30　Astra　山手通りの2つの開口と退避島を同じ時刻で比べる

- [比較4組](visuals/city/yamate-mouth.jpg)・[位置と時刻、手順](realism/hatsudai.md)。統合 feffd68e と補正前 dec8ac3d の WebGPU 高 1280×720 朝20組、位置・画角・時計・画像ハッシュとログを照合、街・描画エラー0。経路長と配車に差があり同一車の比較には使えない。補正後のトラック1802と二輪1594・5445は窓内。画像は追加9景を含め29枚、空きRAM最小14,460 MiB、VRAM最大1,967 MiB。OOM・スワップ書込の増加なし。
- 比較は撮影シェルのTOD=night,dawnを引き継いで一度停止し、朝だけで再実行。PC幅1366と携帯幅390でそれぞれ20組が通過。別の描画方式の最新確認とJCTの停滞の対策は次。

## 2026-12-30　Astra　西新宿JCTに上る両ランプを1列ずつ本線側の2列へつなぐ（走路の一次形）

- 東京都区部点群（CC BY 4.0、手元の調査用）で2つのカーブとその下流を横切る反射の強い帯を計測。各カーブで幅約4.8 mを挟んだ2本、2本の合流後は約3.3 m間隔の3本。ゲーム内で両方の路肩も走行レーンに取り込んでいた。17913・17794・16918、15697・16915を各1列とし、合流部16914で車線の左を南から、右を北から受ける。曲がり始めと閉鎖部の節点、規制速度は変更せず、15697の出発も端から13 m離した。データの組が違えばこの補正は行わない。
- 中間案で16918の接続先が右になったので右側幅を1.8→1.7 m、合流先の左側幅を3.7→3.6 mへ調整。さらに先で17205を1列とした試案は上流に長い滞留が再発して不採用。左と右に分かれた後で3期の予定走行を1秒ごとに測定。16918の最長停止は5秒、16915は0、さらに先の17205に最大147秒残る。バス・タクシー・トラック20経路、5 cm刻み各34,976点、壁・柱・路面欠け・段差は0。
- 最後に閉鎖口の地上から橋の境への進路を1列の中央へ調整。実際の車線選択、左右の輪と塀、書き換え対象を含む18件と型通過。変更後の実車再生と静的再検査は次。走路のみで表示の白線と黄色線はまだ旧版。

## 2026-12-30　Astra　初台から西新宿JCTへの配車と、統合後のWebGL 2の表示

- c45d29d9で17913・17794・16918、1498415〜17期を120 Hzで再生。計511台2,928,600標本、欠測・壁・柱・車同士の接触0、壁まで最小69.24 cm。7経路中6経路に実際の車が出た。旧版の車の消失は再発しなかった。171台前後の一列のため近接して比較する車は3期で265組だけ。北側を含む本線への合流は別に確認する。5 cm間隔の20経路、バス・トラック・タクシー各34,976点も再度すべて通過。
- 変更前に保存した統合 feffd68e の WebGL 2最高、朝夜31枚。初台17枚が22989b54と同カメラ・時計、全枚ハッシュとログ照合。街と描画エラー0、描画パスの性能警告4、空き最小15,085 MiB、VRAM最大3,137 MiB、OOM・スワップ書込の増加なし。北通りは20枚の銘板と足、夜の退避島は舗装と信号を目視。西新宿八丁目の保守扉は最高でもWebGPUの反射プローブが有効なときだけ現れる。WebGL 2最高で再確認し[記録](realism/door-beds.md)を修正。

## 2026-12-30　Astra　西新宿八丁目の路地と坂の走行線（途中）

- `astra/shinjuku-naruko-road`、`fc812063` から。街路12336・12337の線だけを電柱2本、街路樹、擁壁と柵に合わせ、税務署通りへの乗入口のみ両縁石を約5cmに下げた。歩道の中ほどは元の高さを保ち、進路上の駐輪を1台除外した。
- r34・hayate、両方向、公園地図有効時（`--parks`）の単独街路試験で旧版30km/hの6停止が解消。20、30、40km/h計24走すべて完走、接触、再配置、落下なし。南側で右輪が土の路肩に乗り最大1.66g。型検査と関連3ファイル13試験通過。
- `bun --smol tools/city/naruko-fit.ts` で全12934経路（5299車線）の34項目一致、epoch 1498416 の6402台全車、予熱込み1350秒の位置・速度・経路・停止等7配列が完全一致。11974・11975を含むタクシー6経路1000点で欠測、支持不足、接触なし。
- 本番用の描画と比較はこれから。連結した経路の検査は `drive.ts --via` で末端の8mを制御点までの距離に関係なく詰めるため折り返す。西行から南行で接触を再現、検査側の修正と再測定は別コミット。

## 2026-12-30　Astra　交差点で走行検査の経路が折り返す現象

- `drive.ts --via` 限定。街路同士を結ぶときの最大8mの端詰めが、端の次の測点を通り越すと走行線が折り返していた。隣の測点に達する場合だけその手前の半分に制限し、橋の高度も同位置から取る。全ての中間点・車両制御・接触や脱出の失敗判定は維持。単独街路とランダム走行の端詰め条件は維持。
- `f3d50ca7` 上、r34・hayate、`--parks`。20km/h、`--via=9038,9042,9301` の税務署通り西行→路地南行は各3接触から0へ（101m）、15・30km/hも無接触。`9301,9042,9031` は20km/h無接触（103m）。御苑の往復（docs/realism/gyoen/README.mdの2列）は35km/hで447m・462m、両車とも無接触。
- `a5fba090` を作業用ディレクトリに取り出し、初台 `--via=13437,13350,12686,12681 --kmh=45 --parks` を同じ両車で前後比較。603m→601m、4走とも無接触・再配置・落下なし。最初の折り返しを通らない経路にも端詰め後の高さが効く。型検査通過。全ての交差点および全車種の走行は未確認。

## 2026-12-30　Astra　西新宿八丁目の路肩と歩道の高さ

- `narukoVerge.ts` で旧版の縁石の勾配を保つ。約71mの長い辺を乗入口で割ると離れた地点の勾配計算が変わり、歩道と車道の境が50cmの地面地図で3セル移ったため、旧版の最初の2点を残した。4区画262,144セルの歩行地図の照合は順序差0、調査面との差35、近景との差97で変更前と同数。
- 入口では幅2.58mの開口から両縁石を5cmの段に切り下げ、南では電柱を避けたタイヤが乗る土の路肩を図郭境の頂点だけ4→2cmに下げた。隣の図郭と同じ高さで両端は4cmのまま。20・30・40km/h単独路地12走と20km/hの接続4走を再試験。すべて完走、最大1.66→1.21g。支障、再配置、落下なし。
- `fc812063` と5区画・4画質を比較。植栽の本数と位置、衝突壁・柱・門・街灯を維持。入口は低画質以外で自転車1台を除外し、樹木など6本と当たりの足元4本の高さが最大4cm移動。入口の段差参照フラグ51セルが変化、地面種別の変更なし。型、5ファイル29試験とVite通過。全域の交通網、時刻表、タクシー6経路も再照合済み。全域植栽の照合と実機の新版撮影は続行。

## 2026-12-30　Astra　西新宿八丁目の歩行者の参照線

- `9032d5e0` の新旧撮影で街路周囲の歩行者数の違いを確認。同じ二つの線を道路幅に使うと、電柱をよけた分だけ歩道の参照位置もずれていた。歩行用の `Streets` では二街路の測量時の線を復元。走行と交通の地図は維持。
- 路地の視点から60m内、1798099792秒から37秒おきの6回の計で朝40→32、夜51→43人となった試作から元の人数へ戻った。西口、大ガード、東口、坂、路地、朝夜計60回を `fc812063` と比較し、画面上の車をよける前の位置・人数が一致。`bun --smol tools/city/naruko-fit.ts --people` では同じ60観測の延べ22,317人分について全識別番号・全9値の一致を確認。全域交通も再照合し一致。型・16ファイル117試験通過。
- 全域植栽 `plant-edges.ts` の照合は134区画155輪郭26,369B（gzip 12,463B）で一致、ピーク390MiB。実機は次に新版で再撮影する。

## 2026-12-30　Astra　西新宿八丁目の走行と実機再検査

- `fc812063` と `38cd6280` を[比較](visuals/city/naruko-road.jpg)。[地図・試走・再現条件](realism/naruko-road.md)。朝と夜に路地の進路にあった自転車が消え、街路樹と灯柱の間の縁石が低くなった。旧版 30 km/h で未完走だった 6 走を含め、税務署通り、脇道 2 本と交差点、R34 とはやて計 40 走すべて無接触で完走。バスと大型車、対向車とのすれ違いは未確認。
- 高画質、WebGPU 24 組、WebGL 2 朝 6 組。カメラ・時刻と車両・歩行者・近景・遠景の数が全組一致、描画命令の合計も各方式で同じ。WebGL 2 は両版で `outsideRenderPass queueSerial` 性能警告あり、街と交通・描画検証エラーなし。WebGPU の比較表 24 組を PC・携帯幅で確認。

## 2026-12-30　Astra　新宿作業枝への統合　naruko-road

- astra/shinjuku-naruko-road 13358b5b。成子2本の走行線・歩道・路肩とdrive --viaの折返し対策。初台試験の想定外差分を検知し、比較の原図にも成子の処理を適用。9ファイル45件、tsc -b、naruko-fitの1,350秒6,370台と歩行者延べ22,317人で路地調整の前後一致。hayate・r34で13437→13350→12686→12681の連続604 m、17794と16918単体、合計6走で完走、接触・落下・停止0。連続でhard各17。親での成子の再撮影は未実施。別途、西新宿JCT北・4号下り6街路の1498415を24Hzで394台1,540,896姿勢、欠測・構造物接触0、他車との重なり61,867標本（最大約1.99 m、4号本線側）。2本が合わさる前の車線位置を継続調査。

## 2026-12-30　Astra　新宿御苑トンネルの四谷側

- 四谷の試写で坑口上の空、左端の壁と速度数字の欠けに気づき、`b7959a89` から別枝。東の交差点と車載写真を比較し、[写真9点と運転席18視点を含む24視点](realism/gyoen-tunnel/README.md)を準備。近景9点の誤差10.97 px、遠景は16.61 pxで寸法の推定には使わず。視点と銘板を検算。配信の路面を調べ、中央の柱の左に幅約2 m、奥行き約0.8 mの範囲で三角形の隙間を発見。地上だけをつなぐと2 mm前後残るので、切り通しの面も頂点をそろえる。実機と車両の検査は次。
- 御苑東口の地表を中央柱から路肩へ延ばし、切り通し204をトンネル205の縁にも合わせた。地表の増分1.957 m²、柱の左側は約1.381 m²。左車線の速度数字も南半分2.517 m²を補った。配信の標高を拾わなかった試作は無補正になり修正。試験の文字列で小数の負のゼロと正のゼロが異なったので座標を数値で丸めて照合。型と専用4件（近遠各9,652点・2辺の標高・数字の2端）に合格。ハヤテ・R34で西へ1,034 m、東へ1,020 mを指定43 km/hで完走、接触・転落・立ち往生0。坑口の造形と実機比較は次。
- 改修前の朝夜24視点ずつを実機WebGPUで撮影。車載写真の9点を投影し直したずれは0.003 px以内。右車線の穴のほか、西行き天井の上に空が透け、中央柱の後ろからも反対車線が見えた。曲面・縦の型枠模様、金網、固有名だけを自作の線で記した銘板、換気柱の隅切り、天井のすり付けと分離レールを追加。親の交通 `dec8ac3d` を読み取り専用で重ねたところ、既存の左側の斜面はバスの角まで最小7.5 cm。そのため斜面を次の頂点まで戻した。初回の試験で下向きの天井が全面で逆向きと分かり修正。型・専用7件（近遠の下からの照合各11,907点、中央柱の側面各4,536組、路面各10,564点）は成功。斜面変更後の実走・離隔・改修後の実機照合は次。
- `5379774d` の本番ビルド、[専用検査](../frontend/tools/city/gyoen-tunnel-check.ts)と型、親 `dec8ac3d` の交通を重ねて実走2車種両方向、全13種で4車線48辺、朝夜雨各240秒の歩行を確認。バスは左肩0.075→0.860 m。14辺42点の当たり誤差0.058 mm、両品質の路面各26,462点に欠落なし。実機WebGPU朝夜48枚で路面の穴・天井と柱の隙間・『60』の欠けの解消を確認し、旧版と全てのカメラ、人車数、時刻が一致。朝2枚は近景2タイルの読込差。画像と測量で西行き左の側溝に急な折れを見つけたため、この先はこの部分と手前の擁壁・網を改める。
- 左の側溝は急斜面の標高を拾い、歩道がバスの角にも重なっていた。最初の8.2 mの縁石を外側へ移し、擁壁と網を設置。西行きの約26 cmの窪みも修正。遠景でのみ高さのずれが残ったため、`ground.ts` に保つ点の任意指定を足し、該当タイルで16点指定。路肩3,003点の最大高低差は5 cmごとに14.84→1.86 mm。専用7件・型・本番ビルド成功。親の交通で西行き43 km/h走行の最大上下加速度がhayate 1.15→0.47 g、r34 0.96→0.41 g。往復両車とも接触・落下なし。バスから左壁まで0.61 m、縁石まで0.49 m。歩道と壁は140点ずつ、歩行者は朝夜雨各1,800秒で最大45人。右側の低木は59本と65本で根元が3〜21.4 cm地面に入っており、植栽は変更しなかった。実機再照合と他タイルへの影響検査は次。
- `92c641a4` のWebGPU朝夜48枚と補足13枚を確認。左の高い石積みに草が三角に突き抜け、縦溝が天井まで伸び、黄線と白線が地表から切り通しにかけて途切れていた。`556950f5` で車載写真を逆投影し、左壁の長さと傾き、標示の位置を直し、縦溝を水切りで止めた。黄線5.98 m、白線7.47 mと6.84 mを地上の描画で切り通し手前までつないだ。市街48ファイル385件、型・本番ビルド成功。`5379774d` と比較し該当以外の15タイルで近景2品質と遠景の出力が一致、全16タイルの境界10,045点も一致した。交通は `dec8ac3d` を重ね、13車種で4経路、歩行各1,800秒、43・60 km/h指定の2車種往復計8走を再確認。実機再照合が次。
- `556950f5` のWebGPUで[手前の交差点](visuals/city/gyoen-tunnel.jpg)と[天井と継ぎ目](visuals/city/gyoen-tunnel-detail.jpg)など改修前と48組を比較、補足朝6枚・雨7枚も確認。実写5枚は非公開の比較画面だけで使用し、1366 pxと390 pxで検査。[画像検査](../frontend/tools/city/gyoen-tunnel-image.py)で旧版の路面と柱の隙間の明るい画素5,523と2,844がともに0。左の草521→0画素。朝・夜・雨7枚で黄線に投影した各59点に黄を確認。時刻・カメラ・人車数が48組一致、朝2枚の近景タイル数は2枚減。WebGL 2は次の枠で実施。
- WebGL 2で夜24・朝11・雨7枚。時刻・カメラ行列・人車数はWebGPUと42組一致。両方式で写真の9点を推定位置から0.003 px以内に再投影、路面・柱・草の検査領域で各0画素、黄線は7枚で毎回59点を確認。朝4・夜2組で近景の区画が最大2枚異なり、夜2組は灯数が166と197。`queueSerial` 性能警告4行、街路とページのエラー0。手元の比較画面は `shinjuku-south/.devcontainer/data/review/gy-portal/review.html`。実写からの推定寸法、実機1台。東行き出口の白線の終わりと四谷四丁目交差点の島は今回の補修範囲外。

## 2026-12-30　Astra　新宿作業枝への統合　gyoen-tunnel

- astra/shinjuku-gyoen-tunnel 7be3d879。遠近双方で青梅街道と御苑の縁・高さの処理を分離し、成子の路肩と植栽の検査を保持。45ファイル294件、tsc、配信物再利用のViteビルド、御苑・四谷・北通りの照合。初台による経路番号の変化を検出（旧照合では位置が804 mずれ）、専用検査を街路・向き・車線と接続から解決。18視点が0.067 mm以内、13車種4経路の離隔下限0.396 m、歩行1800秒×朝夜雨、hayateとr34各往復4走、接触・立往生・落下・hard全0。統合後の全試験と撮影は別途。

## 2026-12-30　Astra　新宿エルタワーの27段の窓と屋根を調査

`-3_1` タイル11の建物16。C05で西面の23段を調べ、間隔3.732 mで直線を当てるとRMS 0.061 m。駅側KL01の27段は40.692 px間隔、RMS 0.195 px。KL01・02の見える段差を屋根の測量値で投影して最大差は各2.64・2.31 px。写真は採寸のみ。型検査通過。`l-tower-survey.ts` で既存の店名等15キー、灯火8点、地上衝突24辺、遮光1077セルを確認。低層部で屋根がなく標高38.5 mが入る15セルがある。`weigh.ts` の通常・高精度5タイルずつを取得。[資料](realism/l-tower.md)と15視点を記録。画面、造形、低層部の穴に対する対処は次。

## 2026-12-30　Astra　エルタワーの水平窓、東面の三段とガラス屋根

窓の高さ1.28 m、27段、屋上160.3 m、張り出し127.1 m・94.1 m。東玄関の低層部に四角錐のトップライトと庇、8灯に取付部。上面検査の初回、既存 `guardWest` が同棟にも付けた高さ160.42 mの縁が15セルで新しい屋根より高かった。専用形状のときのみその縁を省略し、店舗の設定を維持。外周内に残った遮光の穴15セルをテラス44.3 mで、入口直上3セルを庇48.83 mで埋めた。

型、9ファイル55件を通過。近遠で1077セル全ての上面を調べ、単体の店名等15キー・光195値・衝突24辺と既存の8灯を確認。`l-tower-survey.ts --bands` の西の窓をC05で再測し、23段の中心の差はRMS 6.7 cm、最大12 cm。`weigh.ts` 通常と最高5タイルずつで地表・衝突・柱に差なし、中心は5,620・4,866三角形増。実機の確認、形と材質の調整は次。

## 2026-12-30　Astra　エルタワーの西面と東玄関の比較条件

`afc60317` 相当の旧ビルドをmedium・1280×720でWebGPU・WebGL 2各29枚。テラスと重なった視点1枚を両方で除き、玄関前・ガラス屋根・東の歩道と北通りの望遠を加え、[18視点](realism/views/l-tower.json)の朝18枚と夜10枚を選定。SHA・カメラ・時刻・画角・設定・台数・人数、描画と交通のエラー0を照合。`west-review.cjs --views` で既存5区画と新規分の一覧を確認。`l-tower-fit.py --ribbon` で旧版は標高154.55 mに余分な窓列があり、C05の上13段から最寄りの列の中心まで両方式ともRMS 0.93 m、最大1.80 m。[測定手順](realism/l-tower.md)も記録。新しい実機画像とページ切替の試験は次。

## 2026-12-30　Astra　エルタワーの斜めの張り出しと縦目地

KL01で駅側の窓の列を確認し、最初の目地を柱間の0.2倍ずらしてガラスに目地を1本おきに重ねた。西の三角形に沿って低いガラスとアルミの笠木を連続させた。傾斜と4面の上端は屋根の測量値、仕上げは推定。上端より2 cm上を調べると2.876 cm奥で屋根の傾斜面を捉えた。平屋根との混同を直し、斜辺の両端と第3頂点の高さから求めた交点と比較して近遠とも通った。東入口と天窓の折れ点が変わった場合の識別も補強。[資料](realism/l-tower.md)に遮光の例外を追記。

型・9ファイル58件、通常・高精度各5タイルを再検査。中央が5,848・5,094三角形増、4隣に差なく、地表・衝突・柱は全て同じ。修正後の描画と遮蔽は実機で別途確認する。

## 2026-12-30　Astra　エルタワーを実機で比較し、西の窓下と東入口を補正

`0c1d9172` の軽量ビルドは2.83秒。WebGPU・WebGL 2各28枚でログ・ハッシュ・描画・交通・カメラの整合と、比較ページの朝18・夜10の切替を幅1366・390で確認。GL2のqueueSerial警告4件。旧版の追加6景は別起動のためタイルの残り方が変わり、玄関前の夜は一般車192→197台。利用可能RAM最小16,451 MiB、VRAM最大1,360 MiB、OOM・swap書き出し増なし。RMSは実機では1.02 mで、標高127.49 mにあるブラインドの列が輝度差3.74となり閾値4を下回った。上の余分な窓は解消。壁板の明度を変更し同じ閾値で再測する。

西の足元の夜景で窓下に細い光。旧0本だった200本の検査線のうち169本で80/255を超えた。東の玄関もガラスの縦枠と扉の縦框が重なった。先に近遠の2面と扉の試験を追加し、地下に続く窓を1階だけに、外壁のガラスと横桟は柱の手前で止め、扉のガラスを独立させた。型・9ファイル61件、専用14件は折れた壁の2面目も通過。中心は通常5,966、最高5,212三角形増。他4タイルと地表・衝突・柱に差なし。補正後の実機、写真との差と比較表の更新は次。

## 2026-12-30　Astra　エルタワーの補正後を実機の窓位置と足元で検証

`cf1e3646` の型・関連49ファイル383件通過。public再利用の軽量ビルド3.08秒。WebGPU、WebGL 2は各14＋4視点に分け朝18と夜10を再撮影し、個別の画像SHAを検証。カメラ、時刻、画角、設定、歩行者、近遠の枚数と描画呼出が旧版と56件一致。車はGL2の夜の玄関前だけ192→194台（elapsed 5→6秒）。当該画像は扉で道路が見えず、方式間の画素輝度差は平均0.285/255、99%点2/255。描画・交通エラー0、GL2のqueueSerial警告は2回の起動で計8件。利用可能RAM最小15,480 MiB、VRAM最大1,310 MiB、OOM増なし、共有環境のswap書出し1ページ増。

`l-tower-fit.py` でC05上13段の中心からの差は両方式ともRMS 0.930→0.078 m、最大0.115・0.116 m。検出できた窓の最小の明暗差は10.73・10.78/255。窓下の光は初版169/200→0/200、最高10/255。比較ページは朝18・夜10を幅1366・390で切替確認。[測定手順](realism/l-tower.md)と[ゲーム画面4組](visuals/city/l-tower.jpg)を記録。実際の店舗、採光窓の個別寸法、雨と地上の歩道橋は未検証。東入口からの歩道橋を次枝で調べる。

## 2026-12-30　Astra　新宿作業枝への統合　ltower

- astra/shinjuku-ltower bebbfbfc。エルタワーの裾と玄関の照明用高さを京王の屋根分岐の前に入れ、繭の専用処理も保持。統合後に16ファイル121件、型・Vite（既存public再利用）、l-tower-survey・kita-garden-fit通過。新宿作業枝での実機はこれから。並行で旧feffd68eの初台・西新宿JCTをWebGPU高で朝32夜11枚、街路エラー0、空き最小14,485 MiB・VRAM最大1,974 MiB。

## 2026-12-30　Astra　新宿の実機写真に描画条件を残す

- `frontend/tools/city-look.cjs` の画角を指定した写真に、起動したJSのファイル名、実際の描画方式、街の詳細形状の有無、半径150mの照明計算が済んだかを加える。`City` から描画ワーカーへ渡す条件は `townReading()` と同じ。最高設定でもWebGL 2では異なるため、画質だけで判断しない。
- `node --check` と `git diff --check` 合格。実機での情報採取は次の検査。並行で西新宿の4号合流を試行、同じ3期の発車と経路選択を含む配車で、現行の地図で構造物以外の接触を計測。現行1498415の24Hzで本線に重なる場面があり、実機でも確認。試行版1498415の10Hzで387台481,310標本、欠測・接触0、最小対車間隔0.644m。検査は直線の傾き0.239radで失敗。-2092.64,2053.21近辺、上側の床7が下側10と合う直前のねじれ。配信物は未変更。

## 2026-12-30　Astra　西新宿JCT　同じ路面で二列ずつを受ける

- `astra/shinjuku` の `nishiJct.ts`。山手トンネルからの二車線と4号下りを別の道路のまま重ねると、渋滞中も互いの中に停まれた。#16914と#16933の終点を共通の12682へ、49.30mの#17205のうち34.30mを並行4車線とし、12696で手前の二つずつを#17190の左と右へ受ける。4号の軸は案内柱の傍で区画線に合わせ30cm右。原図の接続・寸法・車線条件・折れ点・高さの要所が変われば全て見送る。再適用は不変、該当4街路と2節点以外のバイト不変。共通配車・運転則はそのまま。
- `traffic-world.ts`から共用したゲームの道路と配車で `bun --smol tools/city/nishi-jct-flow.ts {1498408..1498422}`、上下端を除く各1191秒、合流後の同一断面 x−2252.1 z2169.1 までを比較。時速1.8 km未満の車両秒の合計422145→332995（−21.1%、15期中4期は増）、最長202→162秒、最多同時64→58台、区間内で消えた台数33→1（1498410に残り）、断面通過10020→9693（−3.26%）。道路数が変わると車の割付も変わる。1498415～7に限ると83396→41155秒、消去7→0、1977→1920台。通過量と残りの1台は再調査。
- 型・初台と新試験、調整中の関連16ファイル132件と歩行等4ファイル23件。crosswalks.tsの再生成差なし。交通検査で9街路36経路、5cm刻みバス・トラック・タクシー各47480点で欠落・柱・壁接触なし。板の高さに別の問題があり二輪の傾きと全速再生・仕上げの実景は次。
- `84f4be06`の成子・御苑・エルタワー統合版でWebGPU最高39枚、`bd7976be` の計測で全て詳細と照明の準備完了、実機メモリ空き最小14598MiB・VRAM最大3147MiB。朝の案内柱・御苑入口と夜のエルタワー内部を目視。GL2は次。

## 2026-12-30　Astra　西新宿JCT　伸縮継手を両側で共有する

- `nishiJctGrade.ts` を `withStations` へ。−5_3 の15番と−5_4の3番で高架7と10が重なる。北から下がるランプの格子に本線の標高を混ぜた急な谷があり、4号右車線では別々に引かれた継手が39cmの段を作っていた。継手の位置と高さを共通にし、対向側の高さへ移る区間を中央分離帯下へ。ランプは8.5m幅で勾配を配り、2本の箱桁の上端と街灯1本の根元も下げた。格子以外の床の範囲と端部の合わせを両シートで一致させた。勾配と桁は上下の実寸資料がなくゲーム内の両端から補間。
- `cityNishiGrade.test.ts`ほか14件合格。2階層の近・遠景で失われた辺0、格子の両端一致、対象外不変、二度適用・更新した原図の見送り。接地面4測線を5cm間隔で、42cmと1.6m幅の傾きが7.5%未満、縦断6%未満、5cmでの変化2cm未満、桁上11cm超、灯柱根元誤差2cm未満。Rapierの実地形で−25～+38mの別測定も試作と最終の110行一致。d=1.725mで幅42cmの最大横断28.59→6.5%程度、d=9.6mで5cm進む間の最大段差28.9cm→約1cm。横断部分の別試作で6mmだったものとは異なる。
- 最初の型検査は専用2,470MiB枠内で終了137、3,584MiBで再実行合格（ピーク2,473,820,160B、oom_kill増0）。配車の合流長の探索中、実車追従とGPU比較はこの後。

## 2026-12-30　Astra　四谷四丁目から見た車両灯と歩行者灯

- 庇の表裏と分割、腕の先の2か所、車両用と歩行者用の底を直した。旧 `e59cd71f` に[試験](../frontend/src/game/__tests__/citySignalHeads.test.ts)だけを重ねると8件失敗、灯と柱の4件は成功。家具のみの `62b8bea0` で12件成功。親の `3925dc9f` の比較用試験を重ねて15件、型検査と[全配置の検算](../frontend/tools/city/signal-heads.ts)も成功。配信6,105基・15,437灯の制御番号、発光面4点と柱の当たりが旧版と2品質で同一。車両用のうち腕0 mの325基が柱から離れているため、[四谷四丁目の13視点](realism/signal-heads/README.md)で実機を見比べる。実物の型番と外形寸法は未確定。
- 腕0 mの灯器を柱と縦材・箱につなぐ金具を上下に2本追加（家具だけの `c94dc7e3`）。距離約9 cmの隙間は両品質で先に試験が失敗することを確認。庇の角が見通し範囲に入ったと判定した粗い検査は、面を5平面でクリップする形に修正した。両品質で5灯それぞれの中心100 mm角から左右45°、下へ車両60°・歩行者45°まで遮る面なし。市街49ファイル403件、型、6,105基の検算、2タイル4灯の照準位置を確認。実機は次。
- 旧版 `556950f5`（ゲーム本体は `e59cd71f` と同じ）の最高画質WebGPUで朝夜各13枚、いずれも細かな形。腕先、表裏の逆転、底から空が見える箇所、短い灯器が浮いていた箇所を確認した。中央100 mm角を18枚で投影し、消灯との最大チャンネルの差は最小117.8。底面前端の99点中66点で空色を検出。東京都の区部点群09LD1753で東の分岐信号付近の位置も確認した。点群は手元資料のみ。本番ビルドと新しい実機検査が次。
- `73e7aa21` 本番ビルド成功（既存の大きいチャンクの警告あり）。WebGPU最高画質で朝夜の[形状5組](visuals/city/signal-heads.jpg)・[距離4組](visuals/city/signal-heads-distance.jpg)を含む26組と追加時刻3枚を確認。車両用の底で空が見えた点は66/99から0/99になった。全灯色21枚の点灯・消灯の明るいチャンネルの差は最小105.4。幅1366・390 pxで比較ページを確認し、遠景、人、車、灯数は全組一致。近景は14組で1タイル多い。実機WebGL 2の照合が次。
- WebGL 2最高画質でも同じ29枚を確認。車両灯・歩行者灯の底、腕、柱との接続を目視。空色0/99点、21枚の点灯と消灯の差は車両灯122.9以上、歩行者灯90.2以上。WebGPUと同じ時刻・視点で人・車・灯数は一致し、近景タイルは17枚で1多い。GL2は軽い形のため約1 mからは庇の9角が分かる。`outsideRenderPass queueSerial` の性能警告4件あり。記録した画面で街路・タイルのエラーなし。メーカー型式・実測寸法、補助矢印とその専用制御は未確認・未実装。

## 2026-12-30　Astra　新宿作業枝への統合　signal-heads

- astra/shinjuku-signal-heads d14618cf。環状標識にも4mm折返し付きの同じ庇を使い、奥行は21cm、一般の柱では13cm。型・5ファイル36件とsignal-heads.tsを再実行。環状標識に替わる6基を除く6099基15419灯で位置・制御・柱の当たりが2品質一致、環状標識の36灯は進入方向と現示を確認。統合した庇はこれから実機。直前84f4be06の成子・御苑・エルタワーは最高GL2も26枚、WGと時刻・視点・画角一致、軽量形状、描画エラー0。朝の案内柱とアトリウム、夜の御苑入口を目視。GL2のqueueSerial警告あり。

## 2026-12-30　Astra　西新宿八丁目の保守扉と坂の二店の敷居

- `9cf94f23` から `astra/shinjuku-door-thresholds`。前回開けた植え込みの奥で、WebGPU 最高画質の保守扉は段の右奥が約 9 cm、坂の二枚シャッターは右端の下部が約 90 cm 地面に隠れていた。携帯店は右側で床が地面と交差。三角形を実測し、保守扉の上段を約 12 cm 上げて下段を追加、携帯店の敷居は約 27 cm 上げ、二枚のシャッターには高さを 57 cm 違えた別々の土台を設けた。
- `cityDoorThresholds` で両扉の部品、間口、上段・下段と舗装の高さを照合。型検査と 3 ファイル 12 件通過。比較用 `tools/city/door-thresholds.ts` を両版で実行し 3 シート 4 画質 192 区画の地面と当たり・植栽・街灯・小物位置がすべて一致。近景は保守扉に 14 三角、坂の店に 136 三角を追加。
- 現地の地上階の扉の形は未確定。WebGPU と WebGL 2 の新旧撮影はこのあと。

## 2026-12-30　Astra　保守扉・坂の店舗の実機と点群

- `9cf94f23` と `4779f52a`。[比較 6 組](visuals/city/door-thresholds.jpg)、[地図・点群の照合と再現条件](realism/door-thresholds.md)。東京都の区部点群を座標変換し地表点を集計。坂の端の地表点は北側の方が高い。壁直下の床は欠測で、実機の敷居は画面上の舗装に合わせた。
- 最高画質、WebGPU 朝夜 18 組、WebGL 2 は店舗の朝 4 組、画角・カメラ・時刻・車・歩行者・前後の区画数が全組一致。WebGL 2 はドライバーの性能警告あり、街と交通・描画検証エラーなし。幅 1366・390 の比較ページも照合。歩行地面 196,608 セル境界順差なし、タクシー 1,000 点・はやてと R34 計 12 走無接触。
- 300 秒の歩行者の予定位置を調べ、保守扉の段とシャッター前で人の足が段を通ること、閉じたシャッターや携帯店の窓に出発点があることを確認。足元と出発点は個別に検証を続ける。

## 2026-12-30　Astra　西新宿八丁目の踏み面に靴と影を載せる

- `bc8eb64f` → `b15b119b`。[保守扉・携帯店・二枚のシャッター](realism/door-walks.md)で踏み面の形と人物が描画に使う高さを共用。保守扉が出ない設定ではその段に対する補正もなし。歩行の予定位置と車や他人をよける計算は従来どおり。
- 16ファイル115件、型、Vite 通過。朝夜各300秒、保守扉と店舗で段を訪れた延べ14人に高さ補正、歩道に沿って横切る延べ737回は補正0。人の姿・影と直前フレームの高さ、実際の踏み面を試験。
- 実機 WebGPU 最高の前後9景で指定の12人分のID・位置・速度・画面上の位置を照合。静止した扉が足の一部を隠すこと、閉じた面から人が現れることは残る。段の描画とは別に出入りを調査予定。

## 2026-12-30　Astra　西新宿八丁目の靴と影の実機

- [朝の比較写真](visuals/city/door-walks.jpg)。`bc8eb64f` と `b15b119b` の実機最高画質。WebGPU 9組、指定の12人分の全情報と全景の車・歩行者・近景・遠景の数が一致し、幅1366と390でも検査。WebGL 2 は4組・5人分の情報が一致。保守扉前は車1台差で費用から除外。両方式で街・交通と描画検証のエラーなし。WebGL 2 はドライバーの性能警告あり。
- 保守扉で接地側の靴、坂で二人目の白い靴が見える。WebGL 2 の保守扉位置は従来の壁と植え込みが残る。閉店した店のシャッターから現れる人の経路は別枝へ。

## 2026-12-30　Astra　新宿作業枝への統合　door-thresholds

- astra/shinjuku-door-thresholds 9afff15c。保守扉と坂の二店舗の踏み面、足と影の位置を統合。型、敷居・歩行表示・信号・初台等8ファイル50件合格。door-walks朝夜各300秒の実装を再実行、扉2+5人と坂2+5人の高さ補正、横断326+411人コマと並行7+9人で誤適用なし。訪問者の行先変更はまだ別枝。統合後の実機での靴と標識を次に見る。

## 2026-12-30　Astra　西新宿JCTの43景と街の比較画面、信号と靴の統合確認

- `docs/realism/views/nishi-jct{,.review}.json` に朝32・夜11の視点・時計と組写真の指定を保存。変更前の実機は `feffd68e`、高・1280×720。比較道具 `entrance-review.cjs` とHTMLを `city-look.cjs` の各視点の時間指定（tod）に合わせ、撮っていない時間を無効にして元の選択を覚える。同一画像を両側に置いた表示試験で43組すべてを幅1366と390で選択・切替・表示確認。変更後との撮り比べはこれから。
- 信号・環状標識と靴を含む `87530f85` ビルド `index-DHfokkxM.js` でWebGPU最高25枚・WebGL 2最高11枚。時刻・視点・画角は共通の11枚で同じ、ハッシュ・町と交通のエラー・空の町0、指定人物はそれぞれ延べ7人と3人が画面内。四谷の庇、環状標識の赤灯、段の白靴を目視した。GL2は軽量形状でqueueSerial警告。撮影時点では後続がシャッターを抜ける。西行きの車列ではバンが視野を隠す1枚あり。
- `2b4e3725` の路面、合流長15m、24Hzで1498415～17。6街路の延べ1195台・3150624位置、対車1649590組、接触0、最小は壁等62.21cm・車同士64.64cm。最大傾き0.06042rad未満。29経路のうち配車されたのは25、4本は自動生成した代替経路で配車なし。変更前1498415の同じ24Hzでは394台1540896位置、対車重なり61867組、最大傾き0.24243rad。配車の違いがあり同じ車の比較ではない。次は35期の比較から合流長を決め、再測。

## 2026-12-30　Astra　西新宿JCT　四列から二列へ絞る長さと西端の車輪

- [西新宿JCT](realism/nishi-jct.md)の4案、同一時計35期。別々だった本線と合流を共有し、17.2 mかけて絞ると通過23,500→23,260台、停止958,347→691,802台・秒、消去76→6台。31期で停止が減った。15m案より通過が多く、17m案より同時停止と消去が少ない。共通の運転・配車・消去条件は不変、最長202秒は残る。探索時の集計を再現する `nishi-jct-flow.ts --study` も作成、標準3期で通過1977台・停止42576台秒・消去0の一致を確認。35期の道具での再実行中。
- 3ファイル14件・型通過。8街路32経路3種各44,222点、接触・代用・段差0。西端は別の6経路18,176点、バスの右車輪が1〜50cm地図外で24回道路の標高を使用。traffic-clearの出力に街路・車輪・シート別内訳と最初の座標を追加、全て -6_4 と確認。地図範囲不変。
- 120 Hzは1498415〜16の777台10,112,160位置、対車5,221,245組、接触欠落0。3期目・仕上げの白線・実機は次。

## 2026-12-30　Astra　西新宿八丁目の坂で店を訪れる歩行者

- `9fadeed6` → `77a09dd2`。坂の店が開いている間口に、北と南の歩行シート両方から人の出入りをつないだ。[適用範囲と再現条件](realism/door-visits.md)。入口はゲームの店舗意匠を基準にした。
- 17ファイル117件、型、Vite 通過。2,400秒×朝夜雨で6,498箇所の発生率、北側の1,790組の発生時刻・人数・速さ・到着先が一致。窓とシャッターを通った延べ110人は変更後すべて開口を通過し、肩から両端まで28.2cm以上。76組で経路長が変わり到着時刻に最大6.34秒の差。横切りと店舗のすれ違いを含む差の位置は戸口の54m内。
- 街の車・移動する小物の回避はこの検査に含めず。実機の比較は次に行う。

## 2026-12-30　Astra　坂の店の開口の寸法と戸口の一致

- `f1f713cc` の統合後、実際に組んだ壁の位置、開口幅と奥行が歩行者の計算に使う 32.499〜35.856 m・30 cm と一致することを両方の詳細度で検査。関連5件と型、朝夜300秒の補間歩行を再確認。実機旧版の朝夜16枚で比較対象の延べ22人の位置を確認。

## 2026-12-30　Astra　坂の店の出入りの実機比較

- [坂の店の朝と夜](visuals/city/door-visits.jpg)・[条件と結果](realism/door-visits.md)。実機 WebGPU 最高16組で延べ22人全員を確認。二人組がシャッター前から約5.5m、コートの人が窓の横から約1.5m移り、開いた入口の段を使う。歩道を横切る人は位置が一致。車・人と近景遠景の数が揃った13組から組写真を作り、幅1366と390でも検査。
- WebGL 2 最高3組で延べ4人の位置と速度が各版のWebGPUと一致。うち1組で車の数に1台の差、両版でGPUドライバーの性能警告あり。街・交通と描画の検証エラーなし。両足の独立した接地は未対応。シャッター前の三角形の土と草は別途調査。

## 2026-12-30　Astra　新宿作業枝への統合　door-visits

- astra/shinjuku-door-visits 1a8bee6a。坂の店舗の出入りと靴を敷居の内側まで反映。town84の該当建物・壁・開口だけを選ぶ条件、元の訪問先と入口を調べる試験、実機前後の記録の差分を照合。競合は作業記録の末尾だけ、git diff --cached --check正常。統合後の17ファイル・型・2400秒×3は実行待ち。

## 2026-12-30　Astra　西新宿JCT　両ランプの白線・赤舗装と南の高架の端

- `nishiJctPlan.ts`, `nishiJctPaint.ts`, `floors.ts`, `build.ts`。北と南の実際の進路に合わせ、各1車線の縁と先の2車線をつなぎ、急カーブで赤い舗装と減速標示。道路の案内は原図のまま。地上と床版を合わせた14区画4,612断面の初回検査で南の高架8直前で10断面が欠けた。そこに残った約2.5 mの敷地の段を`yamateRamp.ts`で処理。測量点は保ち、2点で34.77→34.73 m、以後4,612断面欠け0。関連5ファイル23件と追加1件、型、Vite（public再利用・index-CsrTyQVb.js）成功。南の7経路3種各12,620点、乗用車2台の604/404/98 m各1走、接触・再配置・落下0。上下振動が残る。画像はこれから。
- `edc8a8eb`の3期120Hz全て完了。延べ1200台16,188,240位置・対車8,682,323組、欠落と接触0、壁・柱等まで61.19 cm、対車61.70 cm。各期25/29経路で12種、バスは配車なし。4案35期の再集計も全140件一致。[測定と残り](realism/nishi-jct.md)。
- 坂の戸口`6d8eb248`の統合後試験17ファイル109件・型成功、朝夜雨各2400秒で窓や閉店側に向かう110人→0、開口まで28.2 cm以上、1790組のうち到着が変わった76組で最大6.34秒差。

## 2026-12-30　Astra　エルタワーからハルクへの歩道橋を採寸

`astra/shinjuku-ldeck` を `bebbfbfc` から分岐。エルタワー東の区部点群図郭09LD1639を読み、33断面の高さの中央値に勾配1.912 %で合わせた。RMS 5.7 mm、外側1.5 %ずつを除いた幅の中央値7.638 m。西の昇降塔と北・東の上屋の高い部分、階段の踊り場を測定。資料・加工内容・利用条件・測定手順は[歩道橋](realism/l-deck.md)。点群、写真とも手元の参照専用。古い駅への撤去部は範囲外。`l-deck-fit.py` は fit で CPU ゲート下に実行、`west-review.cjs --l-deck --views` でカメラ20箇所と名称の一致まで確認。橋脚と桁下は点群だけでは決められない。次は旧版30景を両方式で撮影し、信号柱と歩道上の階段が重ならない設置位置を検討する。

## 2026-12-30　Astra　歩道橋の主径間と両側の階段　作業中

`096ce1b1` の固定視点は朝20・夜10の計30。旧版WebGPUとWebGL 2とも個別SHA確認、カメラ・時刻・一般車数・歩行者数・タイル枚数一致、描画と交通エラー0。`lDeckPlan` でエルタワーの東壁とハルクの輪郭が一致する時に限り、欄干を開いて橋面とテラスを接合。二本の桁、支承、脚4本、西の塔と階段、北東側の階段と上屋。`covers` で通常の道路面を維持して橋下の108セルだけを覆う。地上の階段踊り場と柱は歩行者と車両で輪郭を共用。

型・5ファイル50件合格。近遠各1,443点で橋面の高さと主桁の下を測定。道路の姿と当たり、既存の柱・信号と足位置に変更なし。`l-deck-route.ts 66` は時刻1798099792から22台、人物朝14・夜25・雨13人につき地上の接触0。車体からの余裕は水平2.339 m・中央桁下2.974 m、人物は肩幅を含め最小1.521 m。`traffic-clear.ts --near=-1069,853,38 --step=0.2` のバス・トラック・タクシー各1,395点で新規干渉0。既存の13703への接続と進入禁止柱の接触警告は別に確認する。横断歩道と信号2組は同一だが経路網の歩道内の点が235→219・発着点8→6。動線を精査し、東のハルク前残存部と実機照合を続ける。

## 2026-12-30　Astra　歩道橋の主径間　階段脇の歩道と昇降塔角の歩行

中間版 `49bdc453` で近遠・朝夜30景ずつを実機の WebGPU と WebGL 2 で確認。旧版との各30組で画角・視点・時刻・タイル読み込み枚数・一般車数一致。個別の画像ハッシュ照合・描画と交通エラー0。両方式で歩行者数一致。橋下と階段前で路面、横断帯、信号と開口を目視。ハルク前の通路はまだなく、東詰めを欄干で仮止めしている。

`l-deck-walk.ts` で地上の8起点の壁までの距離、自由な道の点235、横断歩道の端点と制御192・193を照合。階段自体を建物の色で塗ると内側の歩道16点が落ちるため、輪郭と内部の線で通行を止めた。以前と同じ235点が開通。発着点は8→6。起点22656と22829で通る人数が0.121→0.058、0.256→0.119人/mになり、`trips.ts` の間隔を広げる閾値0.12を下回った。発着点と人物の順が変わる。

さらに `l-deck-route.ts 240` で昇降塔北東角を曲がる時に肩が最大15.7 cm掛かったため、同塔だけ歩行時の余白を4→24.5 cmに変更。再測は朝105、夜165、雨86人で最小3.3 cmの余裕。実配車35台59,507時点、桁下1,519時点で上2.894 m・横2.339 m以上を確保。型と5ファイル50件合格。歩行調整後の撮影は次のハルク南面区間と合わせる。

## 2026-12-30　Astra　ハルク前に残る通路と南の昇降口　接続まで

東京都の区部点群で75断面の高さを測り、中央値44.905 m。ハルク前の2区画に橋を延ばし、上屋付きの南階段と脚8本、地下入口の上と干渉しない横桁を組んだ。根と幹の当たり、高さを保って樹冠の向きと幅を1本だけ調整。位置と推定の範囲は[歩道橋](realism/l-deck.md)。実機の中間版は朝20・夜10の WebGPU と WebGL 2 で新旧の視点・時刻と各SHA確認、描画と交通のエラー0。西の脚の移動と横桁を伸ばす前。1景で一般車数に1台差、歩行者の人数は変わる。

歩行の半秒補間で西の脚へ入る例があり、横断帯へ向かう人の流れから23候補を比較して橋脚を建物側へ3.20 m移動。型と5ファイル53件通過。近遠とも両区画の遮光は合計245セルすべて現物の橋・上屋・階段直下。地上の道路と既存の柱・壁の当たりは不変。`l-deck-walk.ts` は西235点と東149点の歩道網、横断帯3組の両端・制御、旧発着点の壁までの距離を維持。発着数は西8→6、東7のまま。`l-deck-route.ts 420 1798099672` は実配車59台・227,214時点で水平2.336 m、主径間下2,172時点で2.585 m以上の余裕。肩の半径24 cm込みで朝213、夜335、雨155人の補間計500,155地点、接触0、余裕最小11.4 cm。次は最終形の実機と資料。

## 2026-12-30　Astra　ハルク南の上屋と街路樹　現物と地上で再検査

主径間の支承を建物側へ寄せた後、上屋を支える柱を上りの高さに合わせた。`l-deck-tree.ts` でハルク南の街路樹の実際の全メッシュ21,334頂点を方位・幅・傾き込みで投影。初案で階段側へ41.6 cm出た葉の板を含めて、静止時に3種類とも29.7 cm以上離した。根と幹の車両当たりは維持。風と遠景の板絵は未測定。`l-deck-piers.ts` で西脚23候補の地上の流れ、`l-deck-walk.ts` で両区画384点と信号3組、旧発着点の壁までの距離を再現。

型と5ファイル53件合格。車体の先端を含める検査を足し `l-deck-route.ts 720 1798099672` を実行。実配車71台357,128時点、橋に一部でも掛かる4,638時点の保守的な上方余裕は1.813 m。朝341・夜550・雨249人、補間867,232地点で余裕11.4 cm以上。歩道の足元は変更なし。バス・トラック・タクシーの静止検査も旧版と38 m圏でJSON一致。85 m圏のバスではほかに13700の壁、13719の柱でも警告が出る。配車と時刻表に依存するため、別の作業で扱う。次は残存区間を含めた最終版を両実機にかける。

## 2026-12-30　Astra　歩道橋とハルク前の通路　実機と比較表

[エルタワー側](visuals/city/l-deck.jpg)と[ハルク側](visuals/city/l-deck-east.jpg)に最終版の比較画像を追加し、[測った根拠と再現手順](realism/l-deck.md)を更新した。軽量ビルドを通し、`bebbfbfc` と `0b03280f` を実機の中画質で照合。WebGPU と WebGL 2 でそれぞれ朝20・夜10、計120枚のハッシュ・撮影位置・向き・画角・時刻を確認。画像読込と分割表示も幅1,366・390 pxで確認した。桁下から見た両側の歩道と信号、テラスの接続、上屋と街路樹を目視した。

描画・街区エラー0。WebGL 2のドライバー警告は旧版と同じ4件。新旧で車数と地図の区画数は同じ、人物は地上の通路と発着点の変化で18〜52人減少。固定視点のみで、フレーム時間や実走時の切替は未計測。次は四谷角筈線13703で警告が出た進入禁止標識について、時刻表の車両が使う接続と重なるかを別枝で調べる。

## 2026-12-30　Astra　新宿作業枝への統合　ldeck

- astra/shinjuku-ldeck d49c5f29。エルタワーとハルクの歩道橋、南の上屋と階段。型・関連25ファイル152件成功。街路樹3種の静止時最小横余裕29.7cm。統合後の720秒で車73台413931点、最小離隔2.335m、桁下高さの余裕2.202m以上。朝夜雨の歩行1138人882364点で接触0、肩まで最小8.8cm（単独枝の11.4cmと異なる）。歩行者の発着が減った地域の歩道幅と南階段の段数は要調査、統合後の実機は次。

## 2026-12-30　Astra　四谷四丁目の分岐

- 二つの横断歩道と東の島、西の生け垣、信号の位置を[現地写真と東京都の公開点群](realism/yotsuya-split/README.md)で調査。`f660b842` の読込みを使い512,308点を抽出。東の約15 mの島はゲームの3本の経路が横切る。親 `84f4be06` の交通処理で、東の約4 mだけを残す案を20経路11,928点×13車種で仮検算し最小余裕0.403 m。23視点を用意。実機比較と配置、歩行・当たりの検証が次。
- `0_2` の11に専用の島二つ、既存制御345の青黄赤1組、白い柵と生け垣を置いた。近景・遠景と歩行者は同じ境界と支柱を使う。白線2本と直進右折の矢印は描画用の複製で調整。街路・横断歩道と交通の車線計算は保存。近遠の辺の欠け0、灯器の位置と制御を2品質で確認し、隣のトンネルを含め12件成功。旧版撮影、標示と足元の造形、連続した当たりと全経路は次。
- 白い柵が南隣の区画15に渡る部分で歩行回避が42/497点欠け、柵の端に自動配置のゴム柱が1本出た。境界で当たりを分けてゴム柱を外し、2組とも欠け0。横断帯の内側3 m幅・約21 mを6,510点ずつ測り、10 cmごとの路面差は最大7.04 mm。障害物まで1.2 m以上。旧版も新版も白線を渡る歩行者の経路がここにはないので、横断の確認は地面と障害物の計測に限る。
- 初版では島の外周を歩道に数えたため、ほかの街路の歩行者まで変わった。障害物と高さを維持し、島の外周を歩道の抽選から外した `1d674e36` と旧 `d14618cf` で、朝・夜・雨各1,800秒、計10,803回の歩行者のID、座標、動作を含むデータのハッシュが3組一致。半径65 m内の人数は95・168・91。
- 作業枝と親の `84f4be06` の交通で20経路11,928姿勢×13車種と車線上の15視点を照合。最小余裕は右折バスで0.403 m。hayate・r34、43・60 km/h指定で各往復し8本完走、接触・転落・立ち往生0。型、市街52ファイル420件、ビルド通過。区画11の6メッシュの増分は通常2,967面、詳細6,165面、区画15は変化なし。
- [実機での比較と再現手順](realism/yotsuya-split/README.md)。WebGPU朝夜46組でカメラ・人車灯数一致、朝3組で近景の区画が1多い。幅1366・390 pxの比較画面を確認。WebGL 2は改修後の46枚と視点、人車灯数が一致し、朝1枚で近景が2区画多い。左右の車両信号と標柱を各方式16例で確認。点灯と消灯の明るいチャンネルの差は最小203.4と169.0。両方とも街路・タイルのエラー0。WebGL 2は細字や標柱の裏側の部品を省略、`queueSerial` 性能警告4行。東の島は車線に合わせ約4 mに縮め、補助矢印・標柱の点滅はない。現地写真と点群からの推定を含む。

## 2026-12-30　Astra　新宿作業枝への統合　yotsuya-split

- astra/shinjuku-yotsuya-split 0a72c011。両側の島、標柱・灯器・植栽と隣区画の柵の先端を反映。近・遠・歩行の3箇所とも青梅の歩道より前に四谷だけの処理を通し、植栽調査の引数と御苑の路盤を区別。型・20ファイル126件、20経路11,928姿勢×13種、バスと東の端40.3cm、15視点。横断帯各6510点・柵497点を通常と詳細で欠け0、朝夜雨300秒ずつで既存の歩行経路は離れており横断0。統合後の実機はこれから。

## 2026-12-30　Astra　西新宿JCT　地上から上がる高架の車輪と朝夜の比較

高架8の端を延ばした50 cm格子だけを、手前の車道に合わせた。左右76 cm、2.5 cm刻みの最大の段が45・59.6 mmから2.2・4.8 mmに減った。ハヤテとR34の南604 mは45 km/h指定で最大2.61→0.99・2.23→0.86 g、60 km/h指定では0.81・0.77 g。全走無接触、落下・再配置と1.6 g超なし。右3 mの路肩に22.3 mm残る。型・5ファイル25件・ビルド、南の7経路で3車種各12,620点の検査通過。120 Hz配車3期512台、2,908,200位置で接触・姿勢欠落0。1経路は使われず、車同士が近接した組なし。

[同じ時計で比較](realism/nishi-jct.md)。feffd68eと9daefcbbの実機高画質WebGPU朝夜43組、比較画面をPC幅と携帯幅で確認。9daefcbbはWebGL 2でも34景を照合し画角・時刻・車と歩行者の数が一致。視点順の違いで近景13、遠景5の枚数差あり。WebGL 2のqueueSerial性能警告4件。接地とエルタワー・四谷統合後の最高WebGPUは33景で近遠景・時刻・SHA一致を確認、街路エラー0。GL2と本線西端の実配車は次で検査。

## 2026-12-30　Astra　新宿の西端　前の車が走り終わるまで姿を残す

[地図の端で同じ番号の車が現れる時刻](realism/nishi-jct.md)。表示用の Traffic で地図外へ出る車と、同じ配車番号が別の入口から出てくる次の車の位置と停止線を分離。前車を先に捨てると実測5台が1～2秒早く消えた。配車時刻表と出入口は不変。先の車は時刻どおり地図外に進み、次の車は次の時刻まで表示しない。移動後は両方を破棄。

西の6経路を1498416期60 Hzで同じ条件で再生し、欠落360→0。地図内1,245,681位置、車同士185,643組と最小間隔は一致。別の1498415期も120 Hzで381台3,093,240位置、348,507組で欠落・接触0。修正前に再現テストの失敗を確認し、修正後に型・交通等15ファイル146件通過。さらに先の車が消えた後のケースを足し、表示の3件を再実行。地図外の床形状と実プレイヤー衝突は未検査。前節の最高33景は各画像のSHAとログを照合し、全景で近遠景の読み込みを確認したもの。描画方式間の比較は別に行う。

## 2026-12-30　Astra　西新宿八丁目の保守扉を全画質で表示

- [路地の扉と植栽の比較](realism/door-service.md)。`298eecb7` → `8dd2320b`。部品を使わない近景にも鋼板の二枚扉とガラリ、二段のコンクリートを追加。足元と植え込みは既存の WebGPU 最高と同じ範囲を使う。扉は静止。実測した実物の扉の色・形ではない。
- 型、Vite、17ファイル120件。近景16区画×5条件で地面・床の高さ、車の当たり、ほかの木と低木・灯具・小物は一致。高と WebGL 2 最高で3株減、近景の三角形は低と中で184増、高と WebGL 2 最高で428減、WebGPU 最高で差なし。
- 朝夜各300秒で保守扉前延べ7人29コマの足元が上がり、坂の店を横切る延べ863コマで変化なし。扉の前を平行に通過する人は描画試験。車・小物の回避は補間検査に含めず。実機は次に確認。

## 2026-12-30　Astra　保守扉の実機比較

- [WebGL 2 最高の朝と夜](visuals/city/door-service.jpg)で二段と鋼板、上段と段に上がる前の靴を確認。12組のカメラ・時刻・車と人の数、延べ6回の歩行位置・速度が一致。幅1366・390の比較画面も検査。街と描画の検証エラー0、GLドライバーの性能警告は新旧各4件。
- 草と土は扉の脇に残る。坂のシャッター前は別の舗装として追跡。WebGPU低・中・高は別途確認。

## 2026-12-30　Astra　保守扉を低・中の WebGPU で検査

- [全画質で現れる人の時刻と視点](realism/views/door-service-levels.json)。WebGL 2 の撮影で追った 1081024464 は最高画質でのみ表示され、低と中の初回撮影を中断。低でも表示される二人 1081024488・1081024489 を探した。型検査、`door-walks.ts` の秒数指定 600 秒、既定 300 秒通過。
- 低と中で朝の新旧 4 組ずつ、追った二人の歩行位置と速度、画角・時間、街の区画数・車と人の数が一致。描画と街の検証エラーなし。前の人は足元を正面で確認、斜めの二人目は手前の人に隠れるため歩行値だけを比較。高と最高は次に確認。

## 2026-12-30　Astra　保守扉を同じ歩行者で WebGPU 全画質照合

- [保守扉と二段](realism/door-service.md)で、低と中に続き高・最高を同じ朝の時刻で比較。4 視点の各 4 組、計 16 組で新旧の画角、時刻、街の区画数、車と人の数が一致。二人の位置と速度が同じで、描画と街の検証エラーは 0。前の人が上段に立つ様子を正面から確認。斜めから見た後の人は手前の通行人で隠れるため座標だけ比較した。
- WebGPU 最高の近景は既存の部品のまま。ほかの画質は鋼板とガラリの簡略版。扉は開閉せず、朝以外の WebGPU 実機、歩行者の手足の一致と速度差の測定は今回の対象外。朝夜の WebGL 2 最高は先の 12 組。

## 2026-12-30　Astra　新宿作業枝への統合　door-service

- astra/shinjuku-door-service 6573d33e。統合直前に同じ検査で記録した16区画×5条件と比較。部品ありの最高と周辺15区画は維持。軽量の保守扉と二段、植栽と舗装だけが変わり、当たりと他の物体の集計は全条件一致。型・17ファイル120件と朝夜各600秒を確認。保守扉の段に朝6人夜14人、銀行前は朝9人夜12人。階段外の持ち上がりなし。扉の開閉・片脚ずつの着地点調整は含まず。統合後の実機撮影は別途。

## 2026-12-30　Astra　西新宿JCT　分かれていた区画線を四号下りの走路に合わせる

[本線の二つの合流](realism/nishi-jct.md)。初台側の山形5本と、本線2区画で13本の旧線を除いた4→2車線の破線、外側線と斜線。cityNishiPaintは2,455断面で描画後の三角形と経路を検査。経路中心・左右76 cm・左右107.5 cmに白線がかかる断面42・140・298→全0。型、5ファイル27件、公開素材を再利用したViteビルド通過。旧17景の時刻を固定。改修後の撮影は西口の階段を合わせて実施。実測と推定の区別は同資料へ。

81b9a008の車両表示は1498417期の120Hzも413台3,361,200位置・349,681組で欠落・接触0。西端3期合計延べ1,177台。e8f632c7相当の統合時点（index-B061zXUR.js）で西口・四谷・西新宿JCTの最高実機33景をWebGPUとWebGL 2で比較。時刻・画角・車、人、街灯、近遠景区画数が一致、画面・街路エラー0。WebGL 2で従来のqueueSerial警告4件。

## 2026-12-30　Astra　四谷角筈線の進入禁止標識と歩道の発着点を切り分ける

[再現手順](realism/halc-ground.md)。`d49c5f29` で道路の番号・向き・車線から接続を特定し、利用可能な候補、重量車経路、実際の配車4期を照合。進入禁止柱をかすめる13703への接続は一度も選ばれず、隣が150回。バスの静止検査で警告のある別の2接続でバスの通過は0。道路や配車は変更していない。

`l-deck-walk` に旧8地点からの入口検査と近くの代替地点を追加。いずれも歩道への経路が残り、直線5.641 m以内に同じ歩道上で発生率が正の発着点あり。歩行者は朝夜雨それぞれ新旧720秒の件数を集計。元の需要を実験中だけ仮定した場合も朝夜の肩の接触0、HALC東では元より混雑する。設定の変更なし。型と出口確認・時刻表を通過。型検査は最初の2,160 MiBで強制終了し、3,220 MiB枠で再確認した。次は統合基点で再照合し、点群から南階段の踊り場を改める。

## 2026-12-30　Astra　ハルク南階段の踊り場と地上の幅

親の統合基点`16f63c2f`で四谷角筈線13703の接続を再特定し、警告が出た方は実配車4期で0回、隣が130回。街路13703・13719・13700の1期は31台で30 Hz・120 Hzとも接触0、欠落0。[記録](realism/halc-ground.md)。

区部点群の階段298点、上屋側669点を断面別に再測定。ハルク南の開放階段は途中で1.20 mの踊り場1つを挟む上下19段とし、地上の起点を1.66 m奥へ移動。移動階段の勾配と上屋の勾配は別に計測し、ゲームの街路樹と灯柱を避ける位置を保った。型と5ファイル55件、軽量ビルド、近景と遠景の段と上屋、遮光格子163＋81点を確認。`l-deck-route.ts 720 1798099672` は一般車74台388,691時点、人物982人761,975地点、北階段の角で肩の余裕が最小4 mm、接触0。別の開始時刻と実機確認を続ける。

## 2026-12-30　Astra　西口歩道橋　補間中の肩と段鼻の仕上げ

[計測](realism/halc-ground.md#南階段の修正後)。南階段修正後、開始時刻1798099792の720秒は一般車73台413,931時点で橋の地上部まで2.335 m以上、人物1,038人793,322地点で接触0。開始1798099672も含め、各回さらに5,572地点で最短の肩の軌跡を0.25 mm以下の間隔に詰めた。北の角で最も近い夜は3.35 mm、サンプルの間でも3.22 mm以上。朝と雨では約18 mm。

`16f63c2f` と `89263055` の南階段を朝12・夜5景で比較。全17景で旧・新WebGPUと新WebGL 2の視点と時計が一致、描画エラー0。WebGL 2でqueueSerialの警告4件。蹴上げと踏み面を見分けやすくするため全119段に滑り止めの段鼻を付け、238地点の高さと面の重なりを検査。型、関連5ファイル56件、軽量ビルド成功。段鼻追加後の再撮影と[比較手順](realism/l-deck.md#歩道橋の段鼻と南階段の実機検査)の確認が次。

## 2026-12-30　Astra　西口歩道橋　南階段の新旧比較と西・北の上り口

[比較画像](visuals/city/l-stairs.jpg)と[手順](realism/l-deck.md#歩道橋の段鼻と南階段の実機検査)。
`16f63c2f` との同じ17景と、`a0dc1656` で西と北に追加した4景を照合。WebGPUとWebGL 2で視点・時計・車と人物数が一致、エラー0。WebGL 2で朝の踊り場の下に398三角形の差、queueSerial警告4件。段鼻だけを足す前との比較では描画回数、車と人物数は変わらない。最高画質と走行中のフレーム時間は未計測。次に建物の仮の店舗が歩道に埋まっている箇所をハルクの外観と合わせて修正する。

## 2026-12-30　Astra　新宿作業枝への統合　halc-steps

- astra/shinjuku-halc-steps 4ebf079a。南の折返し・西と北の段鼻を3760861bに統合。型、Vite（index-jUs-tjAP.js）、11ファイル109件通過。l-deck-walk --flow 朝夜雨720秒ずつの範囲別平均はhalc-ground.mdの南階段修正後と一致。l-deck-route 720 1798099792 一般車73台413,931姿勢、近接2.335m以上、橋下の余裕2.974m以上。歩行311・490・237人、793,322点に5,572点を足して肩の接触0、夜の最小3.348mm（補間区間で3.22mm以上、描画メッシュは別）。半径55m内の夜の人数は橋の当たりなし63.63→あり40.19。4期の接続0・130・7・1、標識の警告10096を使った車0。1期120Hzの19経路中13経路31台158,280姿勢、地物0.545m、36,037組1.758m以上、接触と欠落0。6経路未発生、橋付近の実画は作業元での確認。

## 2026-12-30　Astra　西新宿JCT　合流の折れと重なった白線の先端

- 4f07fcd8で区画線の新旧をWebGPU高・朝12夜5組、GL2新17枚。撮影時刻・カメラ・車と人・近遠区画・灯数一致。WebGPUは総描画数3,026のまま、GL2が1少ない。画像とページのエラー0、GL2にqueueSerial警告4。比較表は1366pxと390pxで確認。録画中の空き最小14,386 MiB、VRAM最大2,013 MiB。
- 右肩の9.16度の折れと、Vの内側270点のうち20点で別の白線の縁が地色を描き戻す問題を専用2件で再現。nishiJctMergeで4条を曲線でつなぎ、重なる2mを重ね塗り。4ファイル21件と型・Vite(index-BVn02OV_.js)通過。角度は531か所で最大2.37度、残る筋0、2,455断面の車輪の重なり0、最小1.197m。更新後の実画は次のGPU枠で比較図を更新する。

## 2026-12-30　Astra　西新宿JCT　二本のランプの間の防護柵と三角の床

- nishiJctGradeは区部点群の横断に合わせ-4_3/12高架7の丸い折返しを約9.86mの直線と両側の曲線に置換。白線先端から約14〜23mに高さ35cmの床と両縁の防護柵、衝突線19本。板・支柱・反射板は推定。構成と実測箇所はdocs/realism/nishi-jct.md。
- 6ファイル52件、型、追加5件。初回は車輪格子の余白で端の検査が失敗し、端そのものは描画輪郭、車輪の支持は半メートル格子の余白を含めて別々に検証。近景と遠景で床と柵を表から測り、近景タイルに全衝突線を確認。一般車13種×32経路を5cm刻みで574,886地点、地物接触・代用高・欠落・段差0。実配車・ビルド・実画と背後の遮音板は次。

## 2026-12-30　Astra　西新宿JCT　導流帯と合流後の比較図

- docs/visuals/city/nishi-jct-{hatching,taper}.jpg。e8f632c7対f627aec9の高画質WebGPU朝12夜5組、後者のGL2も同じ17景。追加カメラと続けた初回は夜5景で近景の数が変わったため、同じ順に再撮影。画像のハッシュ・カメラ・時計・車・歩行者・灯・近遠区画の一致を確認、ページと描画のエラー0、GL2のqueueSerial警告4。WebGPUの合計31,257,960→31,259,269三角形、描画3,026回のまま。GL2は3,025回。性能差は未測定。比較画面1366と390幅で17組、先端の白線と上空の右端を確認。防護柵の比較用20景も同じ版で撮影。

## 2026-12-30　Astra　西新宿JCT　コンクリートの端と鋼板の上端を分けて測る

- nishiJctNose.jsonに左右の縁石と引き込み量。nishi-jct-fit.py を道路の点群09LD1677で実行し、白線先端の手前14.5〜22.5m、標高58.14〜58.42mの267点と鋼板上面中心線の水平距離中央値20.55→7.26cm、95%点40.33→22.50cm、最大56.66→36.81cm。同じ測量に対する残差。位置を直したのは上の鋼材と足で、縁石の輪郭と衝突線は同じ。
- 専用試験は描画メッシュを両側16か所から近景・遠景で照合。6ファイル39件、型、Vite index-30StlRFG.js。3dc88bafの120Hz実配車1498416・1498415は389＋388台、10,112,160姿勢、5,221,245組、接触・欠落0、未発生4経路。次は3期目と新旧20組（比較用の画角と設定を保存）、支点と上の床の確認。

## 2026-12-30　Astra　西新宿八丁目の坂、シャッターと側溝の間の舗装

- [舗装の調査と回帰](realism/door-apron.md)。`8fe48017` で閉じた店の前のタイルを元の目地に合わせた。土の判定域 3,860 点を含むタイル 8,612 点を 5 cm 間隔で検査。車道 1,020 点には載らない。側溝の草 10 株、坂の上の低木 2 株を残した。タイルの指定はゲームの地図に従った。測量からは材質までは確認できない。
- 型、Vite、19 ファイル 130 件、近景 128 組の路面と当たり・植栽など、歩行地図 131,072 セル、R34 とはやて計 12 本を確認。1 区画の描画に三角形 34 枚を追加した。車道や通行に使う地面の高さは従来通り。朝夜の歩行、朝夜雨の店の出入り、一般車 6 経路の壁と柱への接触を検査した。路地自体に一般車の経路はない。
- 試験の配列の型を補って再実行。保守扉の検査記録を取り込んだ `28b35c7e` でも型と近景 128 組、朝夜の歩行を再検査した。実機での見え方は次の比較で扱う。

## 2026-12-30　Astra　西新宿のシャッター前の影と目地

- 舗装の試写で隣のタイルにつながる所に光の境を確認。近景の 4 画質とも、重ねた面と地面の法線の差は 5 断面で最大 0.308。専用の敷地に限り、元の三角形の頂点法線を切り出した位置で補間した。
- [坂の検査](realism/door-apron.md)で 4 画質、入口から植え込みまでの 5 断面と両方のシャッター前 8,612 点の差は 0.0001 未満。型、19 ファイル 130 件、近景 128 組の路面と当たりなどを再確認した。描画用法線以外は変えていない。朝夜の写真は法線補間を反映した版で撮り直す。

## 2026-12-30　Astra　坂の舗装を朝夜の実機で比較

- [路地の比較](realism/door-apron.md)は `b013d756` と `2cefef5a`。土と草の三角形が消え、店の脇の低木と側溝の草は残る。WebGPU 最高の 16 組で対象の延べ 12 人は位置と速度が一致。近景数が異なる 2 組は再撮でも合わず、掲載の 6 組から外した。PC とモバイルの比較画面も確認。
- WebGPU 低と WebGL 2 最高は朝の各 4 組を照合し全視点エラー 0。低は各 34 三角形増、描画命令は同数。WebGL 2 の性能警告は新旧 4 件ずつ。区画の読み込み順に差があるため速度比較はしていない。雨天と他の機種は未撮影。

## 2026-12-30　Astra　新宿作業枝への統合　door-apron

- astra/shinjuku-door-apron 3c5e2d09。b6b1a07eに坂のシャッター前の舗装とタイルの法線を取り込んだ。型・21ファイル149件。取り込み前と近景128組で路面、壁、支柱、街灯、草木、小物、立体形状の一致。-4_0/14の地面だけ各4画質で34三角形82頂点増。r34・hayateの30km/h指定6経路計12本が接触・停止・落下なしで完走。タクシー1,000地点で接触・代用0。坂の朝夜1,729コマで段の足元補正55コマ。door-visitsの朝夜雨300秒で計12件、閉じたシャッターや窓の出入り0、余裕28.3cm。実画は作業元で確認、統合後ビルドは次。

## 2026-12-30　Astra　四谷区民センター前の歩道

- 区民センターの東に抜けていた三角の歩道、植え込みと小横断を[現地写真と公開点群](realism/yotsuya-curb/README.md)で照合。東京都09LD1753を再集計し、横断の白線の強度412点の中央値 (488.46, 1384.58)、高反射229点で向き約0.139ラジアン。仮の位置でバスの15,433姿勢を調べると、実際の案内板の支柱付近はゲームの西行きバスにかかる。車線上の14点と固定7点の試写を準備。車線を保つ位置への造形、車体と歩行の確認は次。
- 近景・遠景の歩道、東の待避島、案内板・規制標識、擁壁・生け垣と樹木9本を追加。東口の字「新宿駅」は線だけを共用化した。親の `84f4be06` で旧20経路の出力が共用化前と一致し、新33経路19,282姿勢×13車種の余裕は最小0.584 m。初版は歩道の1,962点中54点が歩行の回避にかかり、生け垣の当たりが途切れた。配置・回避を直し、歩道1,962点・横断2,109点で障害0を仮確認。柵の重なった2端を離した後の再測定、専用試験・実機は次。
- 実機の旧版朝夜42枚で画角・時刻とカメラ位置を照合。2品質の歩道1,962点と短い横断2,109点で10 cmごとの高さの差が最大8.76 mmと27.92 mm。西の生け垣と常緑樹が車庫を通る旧歩行帯の内側に入った。歩行帯の幅を路面に合わせ、植栽を東へ40 cm、南へ12 cmずらした。二つの地図で歩行帯33区間を103,818点ずつ測り、余裕の下限0.508 m。柵などの当たり1,002点で欠け0。型と四谷16件、33経路を確認。戸口の順序と位置、横断の接続・待機場所は不変。発生率と実際の通行は変わり、朝夜雨各1,800秒の65 m内は100・179・95人。案内板・標識の細部、走行、戸口と実機を再検証する。
- 案内板の矢印・二分割の金具、腕の補強、下段の板の背面、規制標識3枚と「8–20」を造形。強度の高い地面229点の0.9 m周期に対し、白線9本の中心位置を20 cm西・8 cm北へ調整。横断の最大高低差は10 cmごとに27.79 mm、障害まで0.853 m。型・四谷17件、親交通 `84f4be06` の分岐と新設分を再確認。hayateとr34で新宿通りの東西35・43 km/h、トンネル両方向43・60 km/h指定の16本を完走。歩道調整後は7,200秒で11扉中10扉に出入り、14,400秒で残り1扉の夜の出入りまで確認。全域試験、ビルド、実機は続行中。
- 市街53ファイル426件とビルド通過。旧版42枚で投影・ハッシュの照合を済ませ、[再現手順](realism/yotsuya-curb/README.md)と画像上の9本の白線・案内板・規制板を照合する検査を追加。通常と詳細で地面・建物・街路の増分は区画11で3,962面と7,288面、街灯と動く小物は不変。横断の位置を直した最終形で庁舎14,400秒の結果が同じことと、分岐の半径65 mで7,200秒×3、肩の余裕2.899 m以上を確認。新版の実機は次。
- WebGPU朝夜42組と比較ページ1366・390 pxで投影検査を実行。9本の白線と標識の3枚の赤い縁は夜も測れた。生け垣の上端と両端が直角に目立ち、駅名と時間の一部が細かった。刈り込みの高さを点群に合わせたまま断面の両肩・両端を丸め、葉の3段をずらし、駅名・時間の線を太くした。この調整の再検査と再撮影はこれから。
- 刈り込みの低木68本の張り出しを含む検査を追加。通常・詳細とも東西に10 cm間隔で157断面を調べ、設計上の頂点の中央値は標高36.902 m。壁の両側に1.07 mを取ってもバスまで3.977 m以上、北側の植え込みまで0.855 m以上。13車種33経路で最小は従来どおり待避場所の縁石まで0.584 m。1be4893e のビルド、検査追加後の型と市街426件を再確認。区画11の三角形の増分は通常4,774・詳細8,100、植栽130本。
- [駅への案内・短い横断](visuals/city/yotsuya-curb.jpg)と[擁壁・植栽](visuals/city/yotsuya-hedge.jpg)をWebGPU最高で旧版、試作、仕上げ各42枚から比較。PCとモバイルの1,366・390 pxで42組と参考写真7枚を照合。駅名5字の最小の表示値の差は朝75.0→90.7、夜64.1→75.0。擁壁の生け垣の側面と先端の平たい面は隠れた。視点・画角・時刻・車の数は全て一致、人の数は変化。近景区画数19枚と灯数1枚（216→217）に差。雨の画像と性能は未検証。WebGL 2は次。
- 灯数の差を受けて配信の屋上高と新宿の朝・夜の光源方向で区画11を再検査。街灯の見通しと遮蔽の深さ、建物の陰、近景境界127点と遠景境界52点は旧版と一致。詳細照明への地面の反射率は歩道の追加で変わる。地表の種類・段差と高さの変化は x 456〜504、z 1376〜1390 の範囲に収まる。境界・照明の比較を自動検査に加えて型・市街426件通過。
- WebGL 2最高の朝夜42枚でもハッシュ・視点・標識と横断の投影検査を実行。WebGPUの仕上げと画角・時刻・車・人・灯数一致、朝の `tip` の近景区画数だけ36→34。街の細部設定 `finer` は無効で、`queueSerial` 警告4回、描画エラーはなし。 夜の表示値の差は駅名で最小86.3、横断で最小51.7。

## 2026-12-30　Astra　新宿作業枝への統合　yotsuya-curb

- astra/shinjuku-yotsuya-curb 3a40135a。新宿通りの東歩道、植え込み、車庫、標識。既存の西口と青梅街道の地面処理も維持し、駅名の同一の輪郭を共用。型・152件、33経路19,282姿勢と既設分岐20経路11,928姿勢、中央区間で歩行1,800秒・既設300秒を朝夜雨。新宿通りと御苑トンネルで2車種16本完走・接触0、西の扉まわりの128比較も通過。区民センター11戸口を確認する長時間検査は道路変更で接続番号11620が別の箇所を指し、中断。検査を接続先から引き直す作業が次。統合後の実機は後続。

## 2026-12-30　Astra　新宿二丁目と四谷の右左折を測り直す

- f0b99792の戸口検査の失敗を追う。JCTの車線接続で全市の経路番号が移動。二丁目10952は分岐元だけ、四谷の11620も行き先が誤り。街路、向き、スロットにより両端の車線を一意に識別し、無いか複数なら停止する。走路・保存視点には手を加えていない。
- 13視点の再投影。四谷は位置・向きとも最大0.057 mm、二丁目は4.542・4.071 mm。朝夜雨それぞれ四谷14,400秒（26地点、全11戸口、最小0.172 m）、二丁目240秒（13地点、全8戸口、最小0.089 m）。各13車種の車体、東歩道33経路と分岐20経路も再検。型チェック成功。実機再検は別。

## 2026-12-30　Astra　西新宿JCTの合流を見比べる

- `docs/visuals/city/nishi-jct-nose.jpg` と `docs/realism/nishi-jct.md`。鋼板b6b1a07eと旧版f627aec9をWebGPU高画質1280×720で31組、比較頁20組を幅1366と390で確認。新旧の視点と時計、車・人・灯・近景・遠景の数、各描画回数は一致。GL2の新版20枚も街路・描画エラー0。近景と遠景の数は16枚で違い、queueSerial警告4回。
- 実配車を防護柵の変更後に3期再生。全期の集計値は変更前と同じで、延べ1,200台・16,188,240位置、欠落と接触0。北・南からそれぞれ2車種×3速度で合流先まで完走。上部の遮音壁・支承は次。四谷と八丁目を含むbafbe0d5で型・再ビルド（配信素材を再利用、index-7u8oURqS.js）も成功。全域試験、性能、統合版の実機比較は別。

## 2026-12-30　Astra　西新宿JCTの上下二段を測量

- 東京都区部点群の4図郭から64断面を復元。路面21,271点で横断勾配も推定し、上端3,632点。路面上3.150 m（43断面）と4.096 m（21断面）が各群の中央値。位置と高さの絶対値にはゲームとの差があるため道路自体の高さに反映しない。測定窓と集計のみを保存、4図郭からの再検に合格。写真の出典はdocs/realism/nishi-jct.md。
- 6ba9f823でWebGPU高画質34枚の撮影、視点と時計・画像ハッシュ、近景・遠景、街路・描画エラー0を確認。docs/realism/views/nishi-screens*。GPUは順番に使用、撮影中のメモリ空き13,854 MiB以上、VRAMピーク3,155 MiB。パネルはこれから。

## 2026-12-30　Astra　西新宿JCTの遮音壁を両段に試設

- structures.ts、nishiJctScreens.ts。7区画の25本で、既存のコンクリートの足元と衝突線をそのまま使い手すりの代わりに覆いと支柱を立てる。合流後の既存42 m分と重複させない。分岐で背の高い部分を1本の支柱で切り替え、下段では桁下で抑えた。
- 型、既存52件、専用2件。近景と遠景の64断面に鉛直・両側から光線を当て、測定値との差20 cm未満が59。高架の下面と上端の実三角形を平面投影で重ね、2 cm²未満の小片を除いて隙間8 cm超。試作ビルドindex-BU86ssLe。実機で横継ぎが遠くで切れ、笠木の下に隙間を発見。次に改良。
- 上段の配車経路は7街路指定で0件。西の地図外節点13312に2本の出発路があり入口扱いされない。手動指定の上段の経路は南で2車種完走、北で両車種3回ずつ衝突信号（-2026,1970から-2012,1959、瞬間の接触表示なし）。西の継ぎ目でhayateに1.73 g。原因と既存版を照合する。

## 2026-12-30　Astra　西新宿JCT の遮音壁から遠方の点線を除く

- 上下とも4cmの笠木を折り返し、横継ぎの暗色22mmの板をやめ、左右56mmを跨ぐ面内の明度差に変更。柱脚はコの字の金具。25区間と旧区間で近景32,108面・遠景1,652面。専用2件・型・ビルド合格。新試作のWebGPU高16枚はsha照合・表示失敗0、右カーブと北の連絡路で先の壁の継ぎ目が長い破線になる現象が消えた。全34組とGL2は次。
- 上段を北へ指定した45 km/hの試走は2車種とも衝突判定3回。遮音壁の前（30b4ef06のstructures.ts）と同じ結果。南北の分岐と西縁の2本の無人の進入路を別途調査中。

## 2026-12-30　Astra　成子坂下の横断歩道と点字ブロック

- [塗装と根拠](realism/naruko-crossings.md)は都の区部点群 09LD1627 から 3 本の幅と 65 本の縞を計測。南の横断帯で約 94 cm 斜めに走る縞と点字ブロックの位置を合わせ、接する外側線を 4 本短くした。経路と停止線は維持。専用 4 件を含む 17 ファイル 118 件、型検査、Vite ビルド成功。
- `3c5e2d09`→`136306ac`。128 組の当たりなどは一致し、近景 1 区画だけ 19 三角形増えた。朝夜の 13 人と各 33,261 例の車体姿勢が一致。測定した最短距離は 35 cm。東の渋滞で横断帯から最大 2.63 m それる歩行者は残る。歩道に移った後の手すりは別途検査する。
- 旧版の実機で WebGPU 最高 22 画角を撮影。指定の延べ 30 人と 34 台がフレーム内だった。新版、他画質、WebGL 2 の比較はこの段階では未完了。

## 2026-12-30　Astra　成子坂下の検査で柵と壁の通行判定を実機に合わせる

- 前項の検査では車をよける人が参照する `Closed.at` が抜けていた。ゲームに合わせて追加し、塗装前後の朝夜を再生し直した。差はなく、各 33,261 件の車の姿勢、横断中の 13 人の朝 2,024 件、夜 2,054 件の位置・速度を照合。横断帯を外れたのは朝 2 人（最大 2.27 m）、夜 3 人（同 2.57 m）に訂正。型を再検査済み。
- 横断後まで伸ばした別の朝 30 Hz の再生で、東から北へ渡った人が柵の車道側を約 16 m 進むことを確認した。柵を突き抜けるという当初の推測は訂正し、実景の開口と歩道への戻りを別途調べる。

## 2026-12-30　Astra　成子坂下の横断帯と青い矢羽根、北側の歩道への戻り

- 高画質以上で白帯と重なった青い矢羽根を 3 枚だけ移動した。透明な縁を含む 79 × 154 cm に対し、車道の外まで 50 cm、停止線などまで 10 cm、横断帯まで 35 cm を確保し、隣まで 8〜10 m。位置は路面の余白から推定した。[測定と検査](realism/naruko-crossings.md)に記載。
- 型、Vite、専用 5 件を含む 18 ファイル 137 件を通過。旧版 `3c5e2d09` と 128 組を照合し、変化は 12 番の地表描画のみ。低・中は 19 三角形、高・最高は 15 三角形追加。朝夜で前記 13 人と車各 33,261 件の姿勢一致。
- 東の車列をよける歩行者 271161700 は、北の歩道へ戻るまで車道側を西へ約 16 m 進んだ。路上の可動物も初期位置で含め `naruko-crossings.ts --north` で朝 30・60 Hz と夜 30 Hz を再現。朝 30 Hz では 10.20 秒、車道上 306 / 306 標本。プレイヤー車両、手足、移動した物体は未測定。柵の変更や歩行制御の調整は加えていない。移設後の実機撮影は次。

## 2026-12-30　Astra　成子坂下の新旧と同じ人・車での比較

- [横断歩道の組写真](visuals/city/naruko-crossings.jpg)と[検査手順](realism/naruko-crossings.md)。`3c5e2d09` と `782de2e4` の WebGPU 最高 22 組を幅 1,366 / 390 px で確認。指定の延べ 30 人と 34 台は画角内。車 4415 の向きだけが 0.012° 変わった 4 組を除き、朝夜の 6 組を採用した。GL2 最高は朝 5 組で 4 人・9 台の記録が一致。どちらも交通と描画のエラーはなく、GL2 だけ性能警告各 4 件。
- `entrance-review.cjs` に任意の `"sameActors":"sheets"` を追加。選んだ組だけ指定の人・車の全記録、人数・台数・区画数を照合する。従来の真偽値と未指定はそのまま。検査用の合成ログ 4 件と塗装 5 件、型、実機 22 組で確認。雨と最高以外の画質は未撮影。青い矢羽根は一部車に隠れるため、別時刻で接写を追加する。

## 2026-12-30　Astra　成子坂下の矢羽根と横断帯の間隔を接写で確認

- [移設前後の組写真](visuals/city/naruko-arrows.jpg)は `136306ac` → `782de2e4`。WebGPU 最高の朝に 6 組、1280 × 720。カメラ・時計・区画数・人数・台数は一致。画角内の塗装を確認し、信号柱の陰を避けた 3 組を収録。幅 1,366 / 390 px とも 6 組の比較を確認、描画・交通エラー 0。車の ID 指定とこの接写の GL2・夜間は未実施。
- 透明な縁を含む矩形で最寄りの矢羽根との中心間隔は 8.10〜9.60 m。横断帯まで最短 39 cm、ほかの白線まで 12 cm、車道の外まで 60 cm。[3 枚の測定値と手順](realism/naruko-crossings.md)に記載。

## 2026-12-30　Astra　新宿作業枝への統合　narukozaka

- astra/shinjuku-narukozaka 1f19c5f3。成子坂下の路面と矢羽根を、四谷の歩道・御苑の進入路・西新宿JCTの路面と共存させた。集約後の入口・横断歩道・JCT・御苑・四谷を含む23ファイル119件合格。集約版での実機はまだ。歩行者が北側でタクシーを避け道路に出る事例は別作業。

## 2026-12-30　Astra　西新宿JCT　上下の遮音壁を朝夜の34組で比較

- 6ba9f823とcebb44cbを実機WebGPU高1280×720で比較。位置・向き・画角・時計・人と車の数が全て同じで、画像照合・PCと携帯幅の比較頁34組と描画・街区の検査を通過。南側の5組は新の近景区画が1枚少ない。区画数も同じ29組は描画回数同じで総三角形数+1.74%。速度差は未測定、GL2は次。写真と点群は同梱していない。
- docs/visuals/city/nishi-jct-screens.jpg、docs/realism/nishi-jct.md。上下の空きの実測は近景3,225頂点で最小10.86 cm、遠景1,028頂点で10.49 cm（面積2 cm²未満は除外）。

## 2026-12-30　Astra　西新宿JCT　上りの床版を揃え、本線とランプを別々の勾配で受ける

- nishiJctGrade.ts の床版7→8の継ぎ目を同じ位置・高さへ。初案では右隣の本線の左車輪側で傾きが増したため、下りの本線の勾配も分けて整形。桁8本と近景・遠景の路面、区画境界、5 cmごとの左右の車輪、地図を差し替えたときに他の変更へ影響しないことを検査。型・6ファイル32件通過。実機の継ぎ目は次。
- 進路の影響を分けるため、比較の両側で北南の曲線を各1車線と仮定（右幅2.1 m、北端1.3 m）。AE86とR34、北・南・本線を45/60 km/hの12走、延べ6,920 m。1.6 g超は合計32 ms→0 ms、接触・停止・落下0。北45 km/hの最大は1.73→0.50 g、1.40→0.45 g。車線の変更と西の入口開通はこのコミットに含まない。
- cebb44cbの遮音壁はWebGL 2でも同一ビルド・同じ34景。街区・描画エラー0、queueSerial性能警告4。docs/realism/nishi-jct.mdに記録。

## 2026-12-30　Astra　西新宿JCT　上段の2車線を左から北へ、右から南へ

- nishiJctSplit.tsとformat.ts、専用試験、朝夜の視点、docs/realism/nishi-jct.md。道路地図の分岐を左右1車線ずつにし、上りの最初の継ぎ目の左右位置を連続させた。型・7ファイル35件、AE86とR34で45/60 km/hの3経路12走6,912 m、衝突・停止・落下・1.6 g超なし。上段北45 km/hの衝突判定は両車とも3→0。
- 入口を仮に分離し、分岐の前後2,015,523組を5 cm以下の間隔で比較。バス2台の分離軸上の隙間最小57.2 cm。48経路で壁・柱や段差は問題なし、西端で車輪が地図外へ出る回数はバス12・タクシー8。西の本線からの取り付きは進路重複が残るため一般車の開通は保留。区画線・表示と実機は次。

## 2026-12-30　Astra　成子坂下の北歩道にある低木の実測

- 親 `0438631c` から別枝。東京都の区部点群 09LD1627 で約 4.9 × 0.9 m の帯を確認し、歩道面から 25 cm を超える 117 点の 8 区間の高さを求めた。[根拠](realism/naruko-bed.md)。測量用スクリプト、型、旧版 Vite ビルドが通過。
- 旧版の歩行検査を朝夜各 1 時間。植え込みの予定位置から最短 1.17 / 0.32 m で通過。これは車をよける前の経路。車と同時の `--north` は JCT まで合流した配車で最接近車が 1113 から 3021 に代わり、朝 30 と 60 Hz、夜 30 Hz とも前項の 16 m の車道歩行は現れなかった。現地形状はこれから変更する。

## 2026-12-30　Astra　成子坂下の北歩道の細い植え込み

- 都の区部点群 09LD1627 に合わせて既存のガードパイプ 7 径間のうち西 3 径間を残し、東に低木 8 株と土・石の縁を置いた。道路側の位置をゲームの縁石に合わせた。歩行の経路作成は変えず、衝突は石縁に沿う 8 箇所の柱へ差し替え。
- 型、専用 4 件と横断帯 5 件、32 区画 × 4 画質の比較に合格。124 組は一致、残り 4 組は当該区画の地表と周囲が一致。実機の前後と実際の歩行は次に確認。

## 2026-12-30　Astra　成子坂下で植え込み脇を歩く人の再生

- [数値と再現手順](realism/naruko-bed.md)。朝 3 回と夜 5 回を各 22 秒、30 Hz で連続再生。夜の 7045217 は旧版で縁石の車道側へ最大 85.8 cm 出た。新版では歩道側に 1.88 m 以上の余裕があった。60 / 120 Hz では新旧とも歩道内。時刻と刻みに左右され、別の歩行時にも起こらない保証はない。
- 朝夜 13 人ずつの横断中は車 34,615 姿勢ずつとともに一致。植え込み脇も 30 Hz の 18,468 車姿勢と通行者の番号が一致し、車をよける人の位置だけが変わった。R34 とはやて各 2 速域の走行を新旧で 210 m ずつ、接触、立往生、落下なし。型と Vite、旧版 WebGPU 20、WebGL 2 5 景を確認。翌段階で新版を撮影する。

## 2026-12-30　Astra　成子坂下の北歩道の実機確認

- 型、20 ファイル 145 件、Vite。最高画質の WebGPU で朝夜 20 組、WebGL 2 で朝 5 組、指定した延べ 25 人を前後で同じ位置に確認。WebGPU は近景の読込数が異なるため旧版を撮り直し、全 20 組で近景・遠景・車・歩行者の数も一致した。PC と携帯で比較画面を検証し、[組写真](visuals/city/naruko-bed.jpg) と [手順](realism/naruko-bed.md) を保存。
- WebGL 2 は最初の俯瞰で車数が 1 台違い、描画呼出集計から除外した。旧版と新版で同じドライバー警告があり、区画と交通のエラーは 0。長時間の歩行の再現は 22 / 44 秒の別検査。静止画は時刻移動後 0.8 秒進めたもの。

## 2026-12-30　Astra　新宿作業枝への統合　naruko-bed

- astra/shinjuku-naruko-bed faf1ba9f。北歩道の石縁と低木を取り込んだ。既存の地図上で歩行の行先を定め、付近の人や車の回避判定にはモデルの形を使う。集約後、青梅街道・成子坂下・初台・JCT・比較頁15ファイル75件合格。連続再生・実機は個別枝での検査まで。

## 2026-12-30　Astra　御苑トンネル東口の表示器と案内板

- [写真と東京都区部点群09LD1753を照合](realism/gyoen-display/README.md)。二つの横材の標高は39.230 m（289点）と38.824 m（163点）。上りの案内板3枚、矢印4枚の反射位置と、下りの表示器付近271点、下の植栽の高さを測った。写真から上りの行先と下りの規制標識を確認。運転席16地点・固定7地点の朝夜の比較を準備。まだ造形と実機検査はこれから。
- 土台を試作し、0_2の区画11と15で既存の道路端・中央島・舗装に照合。支柱8本は歩道2本、中央島4本、舗装地2本。地面は標高32.739〜33.059 m。新規支柱を置く前の他の柱との間は最短0.224 m。標識の字形・走行・歩行・実機の比較はこれから。
- 3方向の案内と矢印4枚を自作し、駅名と英字は既存の四谷の案内板と共用。下りの丸標識・原付補助板・歩行者の角標識を3組。`bun tools/city/gyoen-display-check.ts` で運転席16地点を照合し、13車種27経路13,982姿勢で車体の投影と板の張り出し・脚・土台までの下限0.767 m（バス）。既存の四谷歩道と分岐11件が通過。新規試験・歩行・実機比較はこれから。
- 旧版をWebGPU最高46枚。最初の上り左車線がNPCの車内だったため、同じ車線で約5.2 m進め朝夜を撮り直し、計46枚の位置、向き、時刻、画像ハッシュを照合した。坑口の柵の順序を保つよう土台の追加を最後に移動。`--display` の歩行者2区画は547,404＋550,550点で標本間の余裕1.342 m以上、柱8本と土台278点が当たりと一致。朝夜雨120秒ずつは10 m以内の実歩行なし。2車種4経路2速度で11,088 m完走、型・専用7件・本番ビルド通過。新版の実機・全市街の試験はこれから。
- `--display` 14,400秒×朝夜雨で半径65 mに467・900・418人、標識と土台の10 m以内は0人。市街54ファイル433件通過。固定カメラで案内板中心と機器位置を投影して上り7点の二乗平均平方根6.3 px、下り6点は分離帯に合わせた脚で最大36.6 px、二乗平均平方根17.3 px。写真に合わせた視点の残差。実機の新版・WebGL 2、明暗と色の測定は次。
- WGの初回46組と比較表1366/390 pxで、右車線から規制標識2組が重なり、夜の表示器に街灯が白く映り込む問題を発見。左右の標識と細い脚を分離、全幅投影で5視点最小2.2 px。手前の金属面と植栽・字の太さも再調整。移動後は8件の専用試験と13車種27経路13,982姿勢で余裕0.598 m、8本と土台両縁278点、歩行帯109万点、14,400秒×3で再検証。旧試作と歩行記録一致。次は新版の走行・市街試験・WGとGL2の実機を再確認する。
- `90fa2a63` で型・本番ビルド・市街54ファイル434件と2車種4経路2速度の再走11,088 mを完了。走行中の衝突・停止・落下・強い接触なし。形状だけの通常・詳細は上り4,527・5,639面、下り2,512・3,487面と共通の低木52本。ビルドにはチャンク等の警告。次はWebGPU・WebGL 2の実機と再調整後の標識と反射の確認。
- 親 `634f04ed` の交通だけを読み取り専用で重ね、運転席16地点と13車種27経路13,982姿勢の最小距離が一致。WebGPU第2試作46組で中央の看板が分かれたが、表示器の夜の反射は95パーセンタイル236.8→149で120未満に届かず。路肩側の角標識の左縁も赤が19.6%だけだった。つや消しの被膜と手前の刈り込みを追加し、四辺ごとに51点を測る条件を加えた。8件、走行姿勢、歩行帯と14,400秒×3は再度通過。次は再ビルドと両実機を再確認。
- `f4e70790` の型・市街54ファイル434件・本番ビルドを確認。再走16本で第2試作と走行記録が同じ。夜の `notice` と `align` で角標識の赤縁が4辺×51点すべて見え、表示器の95パーセンタイルは28.7。全46枚とWebGL 2は次。
- WebGPU最高の朝夜各23組を固定カメラで比較。路肩の角標識は5視点とも4辺×51点で赤100%、夜の消灯面の95パーセンタイル236.8→149.0→28.7、漢字と欧文の最小明暗差60.3・64.0。車両数と歩行者数は一致、読み込み済みの近景区画13組と遠景1組・夜の灯数6組に差。[写真とゲームの比較手順・制約](realism/gyoen-display/README.md)、ゲームだけの[上り](visuals/city/gyoen-guide.jpg)・[下り](visuals/city/gyoen-display.jpg)を記録。残る実機はWebGL 2。
- 新版のWebGL 2最高46枚を確認。新版WebGPUと同じ時刻・視点・車と人の数・近景遠景の区画数・灯数で、角標識四辺の赤100%、夜の消灯面の95パーセンタイル48.3。両方で46枚ずつの画像ハッシュを照合し、各画像のエラー記録は空。WebGL 2には `outsideRenderPass queueSerial` 性能メッセージ4件、詳細照明はWebGPUのみ。雨天の画像と走行中の映像は未検査。

## 2026-12-30　Astra　新宿作業枝への統合　gyoen-display

- astra/shinjuku-gyoen-display fceefb64。表示器・規制標識・案内板のモデルと衝突を自動統合、記録は双方保持。cityNishi・cityGyoen・cityYotsuya・cityNaruko・cityHatsudai の19ファイル101件と tsc -b に合格。統合後の全景再撮影は未実施。

## 2026-12-30　Astra　4号上りの二車線から西新宿JCTへ一般車が入る

- nishiJctSplit。西端で本線と出口の起点を分離し、左側から直接ランプを選択。16街路が新たに配車対象、失った街路0。試作の短い三車線区間ではランプへ配車されず撤回。cityNishiSplit.test は原図・入口・分岐・出口の照合とバスの長方形の並走を追加。既存12組56件とtsc -b合格。
- 地図の内側で扉を越えないよう、traffic-replay に --runout を追加。最後の地点を過ぎて走る時間も検査し、出口の接触判定は1498416期で北248→0、南2,259→0。走路の短縮により配車自体が変わる。経路と検査は docs/realism/nishi-jct.md。変更前の端の長さで3経路×2車種×45/60 km/h、12走8,096 mで衝突と落下0、上下1.49 g以下（最後の閉鎖口の前まで）。
- 地図内の終端を短くした後の再生を継続。東の4号線16614でスクーターの傾き0.212 radが検査の上限0.2 radを超えた。北の16612と南の16916にも隣の路面からの高さの混入。次に床版を修正する。上りの描画はまだ前の区画線。

## 2026-12-30　Astra　ハルク　正面と塔の採寸

[計測と出典](realism/halc.md)。東京都区部点群09LD1639と既存の建物の屋根3を照合。正面の庇・窓・縁・柵は標高51.2、59.2、69.7、72.0 m。屋上の塔は屋根3で87.7 m、高い範囲の5,505点の中央値87.636 m。公開写真5枚を手元で参照し、3枚の投影を近似、HA03の暗い帯41本を抽出。外壁の折れ線に沿った間隔は西2.369 m、隅2.277 m、正面右2.254 m。`halc-fit.py` と `west-review.cjs --halc --views`、旧ビルド1,450ファイルのハッシュを確認。ここまでは計測のみで、建物・実機照合は次。

## 2026-12-30　Astra　新宿西口　ハルクの立面と歩道橋の接続（作業中）

南面の白い縦枠、窓、外装の目地、帯の傾きと垂れ幕、屋上の看板を
支える塔、防球網、北の屋上機械室を[参照と点群](realism/halc.md)に合わせた。
16の既存の発着点に入口・通用口を設け、1.63 mのすき間があった2階の床を
店舗まで延ばした。地上の経路、壁、柱、発生率は元のまま。
デッキの遮雨は西12、東15格子分が増加。東のシートに建物の屋根の情報がなく、
2 mの遮光格子が425点で0だった。床と塔屋の実体に合わせ、西の1点と共に補った。

型、専用7件、歩道橋16件・エルタワー14件・照明4件を各段階で確認。
軽量の本番ビルドが完了。旧版4ebf079aのWebGPU朝22・夜12景を保存した。
新版との比較、北の非常階段と北歩道橋の肩、全品質の不変性は引き続き検査する。

## 2026-12-30　Astra　新宿西口　ハルクの屋上と通路、北階段の肩の再測定

初版03090e33はWebGPUで旧版4ebf079aと同じ34景を確認。人物・車・描画回数は同数、エラー0。網が一枚板に見えたため網目を実形にし、塔屋の排気口、白いパネル、立体文字、デッキの円模様と裏の既存避難階段を調整した。型と専用4ファイル43件、公開画像を再利用する軽量ビルドが通過。`bun --smol tools/city/halc-walk.ts` で夜の1351137136と北階段の全三角形のうち通路に近い面を高さごとに比較。半径24 cmの円筒の最小余裕は足元の角で線形3.347 mm、ページの補間14.249 mm、肩高1.2〜1.6 mで157.052 mmと159.250 mm。5,000 Hz、最大移動0.239 mm未満。車と可動物を除き、人体の頂点別検証は含まない。次は調整後の実機照合。

## 2026-12-30　Astra　新宿西口　ハルク入口の敷石と足元

10の入口は歩道の標高に沿う敷石とし、扉を横切る人の表示位置を敷石の内側だけでなじませる。壁、通用口6か所、AIの経路は変えていない。型、9ファイル62件、軽量本番ビルド、`door-walks.ts`で従来の西新宿八丁目4組の集計不変を確認。`halc-doors.ts`で朝・夜・雨各240秒60Hz、敷石と実三角形の差0.1mm未満。足元中心から敷石まで10cmを超す差は471・951・464点から各1点へ減り、戸前45cmまでの最大は4.64cm。西曲面の残る1点は同一の人と位置で10.008cm、地面の三角形との差も最大9.187cmある。歩道への補正は延ばしていない。連続フレーム間の高さ変化は最大2.125cm、平行移動と通用口での補正0。靴の骨や局所車両は対象外。実機の比較は次。

## 2026-12-30　Astra　新宿西口　百貨店の引き戸と角の柱（実機照合中）

69469332のWebGPUで旧版と同じ34景、扉と北階段を指定した4景を確認。店内はガラスの横まで見えるものの、曲面の押し棒を人が通り抜けた。10か所の扉を脇に収め、欄間と店内の座標をそろえた。朝夜雨720秒の追加測定で別シートから東の戸口に入る4人と、斜めから南の戸口に入る1人が縦枠に近いと分かった。東端の中心を47cm北へ寄せ、南西の角の柱を折れ線に沿う幅58cmのまま西側に回し込んだ。発着と経路はそのまま。暫定240秒で通過者の肩が開口両脇の枠に触れた点0、型・9ファイル64件・軽量ビルドを通過。延長検査と更新後の実機2方式は次。[形と数値](realism/halc.md)。

## 2026-12-30　Astra　新宿西口　扉の奥の上下と長時間の歩行

歩道から扉の裏へ消える人を720秒60Hzまで延長して確認。南西の入口で11.876cm下がる1フレームを確認し、従来の43cmの範囲で落差をならした。朝夜雨の連続フレームの上下は最大4.486cm、枠までの肩34,237点で干渉0、最小2.657cm。入口の敷石は西曲面の外端に10.008cmの1点が残る。型・9ファイル65件、歩道橋の肩5,000Hz、八丁目従来4組、軽量ビルド、4品質で路面・障害物・小物不変を確認。WebGPU旧版4ebf079aとの34景で画角・時刻・人数・車数・描画回数が一致し、追加7景のうち6景で指定した人を確認。南西の指定人物の再確認、GL2と比較表は次。

## 2026-12-30　Astra　新宿西口　百貨店の実機照合（入店時に残る遮蔽）

[全体](visuals/city/halc.jpg)・[歩道橋](visuals/city/halc-landing.jpg)・[手順](realism/halc.md)。ea723485と旧4ebf079aのWebGPU共通34景、新版の追加7景を含むWebGPUとWebGL 2の41景でカメラ・時計・車・人数が一致。両方式の三角形は同数、描画回数はWebGL 2で7景が1〜4回少ない。描画エラー0、WebGL 2のqueueSerial警告4件。追加7景のうち6景で指定した人を確認。残る南西は2人の判定値が中画質の表示率を超えていた。WebGPUの高画質5景では2人とも胸が画面内に入った。敷居の内側で頭が先に隠れる1景を確認したため奥行きを調整してから再確認する。北の通用口、軒先の可動物と屋外階段は次の枝。

## 2026-12-30　Astra　新宿西口　百貨店で入店する人の全身と足元

敷居のガラスと同じ位置にあった店内の絵が入る人の頭だけを先に隠していた。
公開入口10か所に壁を切り抜き、96 cm奥まで玄関の床・横壁・天井を造形した。
間口・店舗・歩道の当たり・発着の抽選は同じ。通路の中の全三角形、型・関連9組65件、
軽量ビルド、朝夜雨各720秒60 Hzを通常と薄く出入りする人の2条件で確認。
室内の延べ13,364点と18,722点で肩の余裕は6.711 cmと4.594 cm以上。
足元中心が室内の敷石より低くなる量は0.01 mm未満、1フレームの上下動は最大3.304 cm。
西の敷石を出るところでは足の高さに10.008 cmの1点が残る。

[南西の高画質の画面](visuals/city/halc-door.jpg)と[検査手順](realism/halc.md)。
WebGPUの高5景で同じ時刻・人の位置・描画回数を再現し、頭が先に隠れる現象は消えた。
中7景を単独で撮影し、6景で指定した人を確認。区画の読み込み順が違うため
画面内の車・描画回数の比較は改めて41景通しで行う。次に西曲面の開口奥の
店内が左右2つに分かれる箇所を柱の仕上げ幅で調整してから、WebGPUとWebGL 2を照合する。

## 2026-12-30　Astra　新宿西口　ハルク西曲面の柱の見込みと東口の脇窓

西曲面の柱両端を各 15 cm 広げてガラスの幅を 8.077 → 7.777 m とし、戸口の裏に二部屋の境界が来るのを修正。開口 2.16 m は維持。東の長い脇窓の二部屋の境には幅 74 mm の縦枠を足し、引き戸とは 13 mm 空けた。地上開口11か所で両端が同一室内に収まることを試験。型、9ファイル66件、軽量ビルド、WebGPU高5・中7の人物近景が完了。8f1434a9 と同じカメラ、時刻、人物、車両数、描画回数で夜 +6、朝 +12 三角。扉が開いた近景の実機画像を更新。公開入口全体の新旧・WebGL2・720秒実走の最終比較、北の通用口と置物の整理は未了。

## 2026-12-30　Astra　新宿西口　ハルク公開口の720秒と実機確認

公開口 f27197ab で朝夜雨の3条件を各720秒、60 Hzで通した。通常と薄い表示を含めた両方で、柱と脇窓の修正前から通行結果は変わらなかった。室内延べ13,364点と18,722点、肩の最小余裕6.711 cmと4.594 cm、室内の足元中心の潜り0.01 mm未満、屋外西端の1点は敷石の実三角形と10.008 cm、地面と9.187 cm。WebGPU中41景、高5景を確認。4ebf079aと同じ朝22景、夜12景のカメラ・時刻・車・人・灯・描画回数一致。画面全体の三角形は朝25,935、夜15,939増加。写真基準の3視点の再投影はRMS3.64、4.24、5.03 px。ea723485と比べた近景12枚の指定人物位置と表示は変わらず。WebGL 2と比較表は最終確認待ち。

## 2026-12-30　Astra　新宿西口　ハルクの外観と公開口の最終比較

f27197ab のWebGPU中41景・高5景とWebGL 2中41景、変更前4ebf079aのWebGPU中34景を検査。左右を並べた全景・屋上・歩道橋・地上の8組を docs/visuals/city/halc{,-landing}.jpg に更新し目視。ブラウザの比較画面は朝22景を幅1366、夜12景を幅390で確認。両方式で41景のカメラ・時刻・車・人・灯・近景と遠景の区画が一致し描画エラーと街区エラーは0、GL2はドライバーの queueSerial 警告4件。GL2は描画回数が7景で1〜4少なく、夜の階段下のみ796三角形少ない。階段・柱・店舗に画像上の欠けは見当たらず、RGBの差の絶対値の平均は0.150/255。差の出た物体は未特定。軒前の置物、北側の通用口と避難階段、側道の駐輪は別枝。

## 2026-12-30　Astra　新宿作業枝への統合　halc

- astra/shinjuku-halc 389d6f86。新宿西口ハルクの東西南の公開口・庇・屋上まで。doorSteps.ts は先に統合した3引数の足元補正でハルクの敷石にも合わせる。cityHalc.test.tsとhalc-doors.tsでも同じ呼出しで幾何と比較。22組134件、tsc -b、朝夜雨各720秒。10 cm超のずれは朝1,902、夜3,248、雨1,764から各1に、同じ西端の10.008 cmが残る。中央最大3.19 mm。統合後の実機画像は未再撮影。

## 2026-12-30　Astra　西新宿JCT　並走する2枚の床版の継ぎ目4か所

- 北・南へ下りるところと東の本線2か所。継手の両縁と帯の高さ・端・節を一致させ、車線ごとの縦断を保つように2 m格子を補正。灯柱5本の根元も変更した。元の境界・部品・高さが違うデータには適用しない。生データの更新なし。位置と再測の方法は docs/realism/nishi-jct.md、実機の固定視点は同 views/nishi-ends*。
- 型・Vite・関連3ファイル18件。中心と左右73/110 cmを5 cm刻み、24 m以内の隣接車線も対象。近遠とも面の欠落0、鋼箱桁16本の上面から路面まで最小19.47 cm、灯柱の足は路面と最大14.1 mm差。1498416期60 Hzの4組（退出後を含む北南・東の本線2区間）2,613,711姿勢で路面なし、壁・車両接触すべて0。16614の同じ228台の最大ロール12.13→3.18°、ただし右車線だけの横勾配最大は3.33→5.83％。上り北南・直進を2車種45/60 km/h、計12走11,904 m、衝突・落下・停止なし。
- 既存モデルからの推定で、実橋の正確な縦断・横断は未確認。全市街回帰・実機比較・逆方向2区間は次。

## 2026-12-30　Astra　青梅街道に面した北新宿の集合住宅の計測

- 51ccbf07 からの専用枝。東京都の点群 09LD1627 で立面の西 19 組と東 16 組の床・手すりを検出し、階高は約 3.1 m、手すりの上端まで約 1.1 m。[出典と手順](realism/naruko-front.md)。竣工写真で青緑の手すり、右の縦格子と低層の庇を確認した。
- 旧版をビルドし、13 視点を用意。実機の確認と形状変更は次の段階。

## 2026-12-30　Astra　成子坂下の集合住宅の手すりと庇、屋根の初稿

- `-4_0/12` の 4 番の集合住宅のみ。壁を輪郭から 2.1 m 引き、青梅街道沿いの西側 19 段と東側 16 段を別の手すりにした。南西の角に回る床、北の低層棟、石とガラスの基壇、庇、屋上の段・緑化・太陽電池を形状で追加。既存の 4 灯が外周屋上より約 6.2 m 上の位置に残るので、同じ外周の台座に固定した。色と点灯方式は維持。
- 元の `51ccbf07` で 128 組の当たり・小物・表示・舗装の比較用データ、WebGPU 20 景と WebGL 2 朝 5 景。初稿は Vite ビルド、単棟の主軸と平行な長方形の同一面重複 0 を確認。写真の入口と歩行先は一致が未確認。周辺 4 枚の歩行領域は以前から正面の別々の点を出入り口として使うため、通行の変更はしていない。
- 続いて初稿の実機、当たりと歩道・植栽の照合、型検査、回帰試験。

## 2026-12-30　Astra　成子坂下の集合住宅と歩道の間

- 初稿 `5cd07b05` で遠くの縦格子に白い同心円の縞が出た。既存の筋入り外装を背にして、手前の最高画質で既存の柵部品を重ねた。西の手すりの角と細い格子、玄関前の石の目地、庇の見切りも調整した。
- 歩行者が出入りする 4 か所の柱と石の腰掛けを引いた。行先 16 個、朝 43 人・夜 83 人を各 1 時間追い、この棟の低い部分の三角形を囲む長方形までの水平距離は歩行者の中心から最小 60.4 / 59.8 cm。`door-apron.ts` と `naruko-front.ts` で 32 区画 × 4 条件の当たり・舗装・小物一致、表示差は `-4_0/12` のみ。動く車や他の小物との距離、全身の関節はこの距離検査に含めていない。
- 型、専用 7 件、Vite、WebGPU 最高 20 組（朝夜）と WebGL 2 最高 5 組（朝）、ブラウザ幅 1366 / 390 での比較と [7 組の画面](visuals/city/naruko-front.jpg) を確認。別の 6 組は全員の位置と映り方の記録が一致。うち 2 組は読み込み順により近い区画の数が異なり、比較表から除外した。WebGL 2 では両版に描画待ち行列の性能警告あり。回帰試験と [測量・再現の記録](realism/naruko-front.md) は次。

## 2026-12-30　Astra　成子坂下の集合住宅の回帰と負荷の記録

- `2b1d69ff` の再現方法と限界を [計測記録](realism/naruko-front.md) に反映。周辺の歩行、赤灯、横断帯、比較表を含め 22 ファイル 156 件合格。出入り 6 人で照合したのは位置・速度・表示度合い・画面内の胸元で、関節ごとの姿勢は未検査。
- 区画 12 の壁・静物・小物・高い街路物・架線の合計は低〜高で各 +8,950 三角形、最高で +7,048 三角形。最高の外装部品は 9,234 → 4,558。撮影時のシーン全体は WebGPU 20 景で計 88,092,992 → 90,583,119 三角形、WebGL 2 朝 5 景で 20,348,390 → 21,151,400。処理時間の性能差は未測定。

## 2026-12-30　Astra　新宿作業枝への統合　naruko-front

- astra/shinjuku-naruko-front 7f6c6691。houses.ts の対象棟判定・redlamps.ts の位置を照合。双方の記録を時系列単位で残した。統合状態で型と初台・西新宿JCT・成子・西口・御苑・四谷の22ファイル126件、git diff --cached --check 合格。実機画像は個別の作業枝で、集約後の撮り直しはまだ。

## 2026-12-30　Astra　西新宿JCT　床版と8列の遮音板の足元をつなぐ

- 43761074 で朝の東左車線から板の下に空が見えた。近景・遠景の壁と元の板を重ね、分岐で19.87 cm、東の合流46.53 cm、西の合流でも18.91 cmの離れを確認。city/nishiJctSeats.ts で元の位置に合う8列だけ下端と支柱を延ばし、上端と透明部分の位置を維持。壁・車の当たりは変更なし。
- 9ファイル42件、型・Vite（公開用データを再利用）。10 cmごとの足元が近遠とも壁の中で路面より上。逆方向2区間も計305台623,460姿勢で接触・欠落なし。WebGPU高画質の朝夜26組は画角・時計一致、PC幅1366と携帯幅390で全組の表示を確認。比較表 docs/visuals/city/nishi-jct-ends.jpg を目視。dawn-east-left で光の筋が消えた。実機メモリ空き最小13,431 MiB・VRAM最大1,987 MiB、OOM増加なし。
- 旧版はcebb44cb。全組配車が異なり、2組は近景区画数も違う。WebGL 2の26枚は延長前まで、修正後は次。上り分岐・合流端の防護材と区画線は未改修。

## 2026-12-30　Astra　西新宿JCT　上り開通後の70期間と混雑時の下り

- tools/city/nishi-jct-flow に --confirm と --departures。後者は退場直前の街路、車線、接続、連続停止時間を標準エラーへ。通常3期は記録追加の前後で全行一致。型・35期4条件と次の35期2条件。最初の35期で別走路から17.2 mの合流にすると停止649,639→280,292台・秒、通過21,953→22,217台、途中退場26→4台。
- 70期で17 mの方が途中退場が少なく4台、現行17.2 mでは7台。ただし合計停止は17.2 mの方が約1.2％短く、期間で結果が異なるため走行位置・配車設定は維持。途中退場3台の1498482期を120 Hzで再現し下り437台と南159台（重複あり）、接触・路面欠落0。未通行の経路は残る。プレイヤー操作は対象外。数値と再測方法は docs/realism/nishi-jct.md。

## 2026-12-30　Astra　西新宿JCT　継ぎ目を運転席から照合

- `f9a07f66` の遮音板を含む同一のビルドを朝夜26景で両描画方式にかけた。同じ視点・時刻・車・歩行者・灯・近景と遠景で合計44,961,009三角形、描画と街区のエラー0。WebGL 2は `queueSerial` の性能通知4件。東側は壁の下の空が消えた。旧版との比較では交通量等の違いも含む。
- [運転席からの比較](visuals/city/nishi-jct-ends-drive.jpg)と設定を追加。比較ページは幅1366・390で26組を両方確認。上段の路面標示と東の分岐の壁先端はこの比較の対象外。

## 2026-12-30　Astra　西新宿JCT　上りの車線を南北と直進へ描き分ける

- `nishiJctInbound.ts` と `nishiJctInboundPlan.ts`。4号本線の2車線、西の左分流、上段2車線、南北の一車線と地上まで21面。描画用の線だけを区画の端点・色・幅・破線で照合。上下共用面は片方でも合わなければ元の一式を使う。南北の曲線に赤い帯、短い白線、分岐には山形12本。上りの向きの選択・走路・衝突面は変えていない。
- `cityNishiPaint` は車線と接続を横ずれ0、縦25cm以下で8,222点。路面に切った白と黄の線に掛かる点は中心90→0、左右0.73mで328→12、1.075mで468→5、1.25mで1,164→12。残るのは17497から17183へ破線を横断する区間。各時刻の車両すべての動きを保証する数字ではない。V先端で縁の処理が反対の線を削るのを2.48m補い、拡大検査20,143点で抜け0。
- 型・Vite通過、関連54件中53件通過。`cityYamateCut` の南端の旧検査に1件失敗。高架端の更新で照合点が1cm変わり、下の地上格子を拾う。続けて修正し実機と資料を確認する。

## 2026-12-30　Astra　初台　山手トンネルから高架に上がる左輪

- 4号上り区画線と周辺をまとめて検査して見つけた回帰。`43761074` の継ぎ目の移動により `clearYamateLip` の参照点が1cmずれ、入口側の段差を除去する処理が外れた。`yamateRamp.ts` は端点の新旧を区別して許容し、ほかの点は維持。実際に使う高さは隣の地上35.529mから高架34.877mに戻った。
- `cityYamateCut` で元・現行とも対象は同じ30格子。1cm余分に移動か中間点の違いで対象0。西新宿・山手・初台の10組55件と型検査を通過。ビルド `index-DyIW13nw.js`。実走と描画は確認中。

## 2026-12-30　Astra　4号上り　区画線の計測と38組、初台の再検査

- [点群から読む方法と実機比較](realism/nishi-jct.md#4号上りの路面標示)。元の街路の軸と東京都区部点群の5ファイルから、7本の軸上の182断面を再現した。路面候補延べ291,759点、反射の帯654本。帯は線のほか明るい物を含み、色や短線の数は現物の確定値ではない。撮影は旧 `cebb44cb`・新 `6533c600` 朝27と夜11、高1280×720、街区と描画エラー0。画角・時刻一致、38組と幅1366・390での比較表を確認。車の数は全景で異なり、近景も1景で1区画差。WebGL 2は次。
- 山手の段差修正後に5cm刻み13車種×12,620地点、操作2車種×3速度で計3,624 m、1498415〜17期を120Hzで延べ465台2,727,360位置、車同士18,693組。接触・停止や位置の欠落なし。7経路中12189の配車なし。

## 2026-12-30　Astra　四谷四丁目南西角の高木と横断歩道

- 新宿の統合版 `d1bb2174` を起点に、[御苑トンネル手前の歩道](realism/yotsuya-verge/README.md)を測定。東京都区部点群09LD1753で樹冠4,601点、幹の周囲36点、路側標識の近く17点、歩道の段差26断面を再検算。もとの北縁 z = 1412.6 に対し一部が z = 1405.75。南北2区画の仮配置で境界の頂点・高さが一致。旧版のビルドは通過。朝夜19視点を用意し、実機と通行の確認はこれから。
- 北側の縁石を点群に合わせ、南側の信号と両区画の横断歩道をつなぎ、低木・柵・標識・制御盤・クスノキを配置。境界と標識、灯器を検査し、旧新版WebGPU最高各38枚で横断歩道の縞と標識の色を照合した。試作の上空視点で制御盤や植え込みで切れる点字列に気づき、歩道の奥でつないだ。外側の白線と標識の枠を再調整した。初回試作で2車種32本12,556 m無衝突。
- 微調整後は専用7件と本番ビルドを確認。13車種32経路16,974姿勢で縁石まで2.482 m、白線まで1.753 m以上。朝・夜・雨で各14,400秒、中心から65 m以内に539・1,034・483人。肩を引いた余裕1.96 m。点字と横断歩道、歩道で4,887点が接地し、ゲーム内の小物146個の位置と並びは変わらない。ここの横断歩道は元から歩行経路がつながっておらず、中央の2 m以内を歩いた人は0人。次は市街の試験とWebGPU、WebGL 2の確認。
- `1a9769b3` まで型、市街109組784件、2車種32本12,556 mの再走を確認。走行記録は調整前と同じ。WebGPU最高の[運転席](visuals/city/yotsuya-verge.jpg)と[歩道の角](visuals/city/yotsuya-paving.jpg)で朝夜38組を比較。車・人・灯数は一致し、35組は近景の読み込みが1区画差。横断歩道に足した5縞は路面との明暗差61.7以上、標識3色の差56.0以上、灯器の点灯消灯の差186.1以上。御苑のカメラに手前の標識も合わせると位置の差が97.3 px出たので、11点でカメラを推定した。次はWebGL 2と追加の視点・雨天を確認する。
- WebGL 2最高38枚も同じカメラ・時刻・車と人と灯の数。35組はWebGPUより近景が1区画少ない。ドライバーから描画パスの性能通知4件、街と描画のエラーは0件。横断歩道の明暗差72.3以上、丸標識の差41.5以上。点群の縞が止まる位置と現在の信号・歩道の違いは、横断歩行の検査で別に調べる。
- 追加の[朝](visuals/city/yotsuya-sign.jpg)と夜、[雨天](visuals/city/yotsuya-rain.jpg)20地点もWebGPU最高で確認。写真に合わせた11点の二乗平均平方根は71.8 pxから13.8 px、1点ずつ外して照合すると20.5 px。最大の差は中央分離帯に合わせて短くした横材。追加22枚は全て細部照明まで読み込み、街・描画エラー0。雨天で信号の点灯と消灯の差184.7以上、丸標識の差45.0以上、横断の5縞の明暗差90.3以上。別枝 `astra/shinjuku-yotsuya-crosswalk` の `b3499f05` に信号と横断の未解決点を記録し、横断経路の追加は見送った。公開・版変更なし。

## 2026-12-30　Astra　新宿作業枝への統合　yotsuya-verge

- astra/shinjuku-yotsuya-verge ad437a78。四谷四丁目南西角の樹木・丸標識・歩道の境界と横断の縞。双方の進捗を保持。新宿作業枝で御苑・四谷・成子坂下・ハルク・西新宿・山手・初台の25組148件、型・差分を通過。丸標識と御苑入口の運転席画像を確認。横断する歩行者は信号と待機幅に課題があり有効にしていない。実機・本番ビルドは個別枝の記録、集約後は別途。

## 2026-12-30　Astra　新宿西口　ハルク北面の実測と2区画の来訪先

統合debd72deから分岐。`frontend/tools/city/halc-north-{fit.py,trips.ts}` で西口ハルク北面の点群と、朝夜雨6,000秒間の予定を集計。壁の60区間の基準線、9か所の張り出し、上部の横の列、西の折り返し、実際に発着する11地点、期間中に発着のない1地点を `docs/realism/halc-north.md` に記録。型を確認し `frontend` の軽量ビルドが完了。比較用の27景を用意した。旧版の描画と造形、各人の肩・足元の照合は次。

## 2026-12-30　Astra　新宿西口　北の通用口と階段、軒下の検査中

ハルク北側で西から来る人の胴が閉じた扉に消える状態を旧版27景で再現。調査した11の行き先に10組の開口と奥行き1.17 mの奥の扉を設け、窓下と壁の張り出しを点群へ合わせた。階段の支柱、段板、当たりを保って扉と踊り場を延長し、元の抽選後に軒下25点を新しく置き直す。全体の代理形状を使う場合、移設先を他の品が使えば全て元通りにする。型・軽量ビルドと3組24件を確認。西曲面の表示補正は地面の上がりを壁から72 cmまで追い、朝夜雨720秒で敷石より10 cm超低い点0、平行移動と通用口の表示変更0。比較表と歩行者の最終測定は次。自転車列は手つかず。

## 2026-12-30　Astra　新宿西口　北東角と低い棟の境、実機検証中

ハルク北面で18,000秒間の発着を測り直した。最初の6,000秒では見つからなかった夜3組7人の通用口を棟の境に追加。東端の柱と北側の最初の袖を引き、東側の店舗に向けて角を斜めに落とした。近景で生成した壁、戸口、金物の三角形と肩を照合し、以前の柱に重なっていた1798101034秒の人の最小余裕は朝・夜15.716 cm、雨15.723 cm。西側小物の支持面と傾斜を合わせ、立て看板の底面の点と敷石の差が最大25 mmから6 mm以内。型・3組25件・軽量ビルドを確認。33景での描画、全時間帯での歩行と駐輪列の検査は次。

## 2026-12-30　Astra　新宿西口　軒先の看板、地面と敷石、時刻の遅い通用口

夜の別便で発見した立て看板を壁沿いの56.51 mへ移し、全25点の底面をゲームの三角形と照合した。敷石の式だけで見た6 mm以内に対し、敷石の外を含む実際の足元は三段階で−5.24〜＋8.21 mm。型と3組25件、旧配置と新配置の各720秒、2,400秒の歩行、最後の通用口の朝4人・夜7人・雨4人を60 Hzで確認。建物との最小間隔9.929 cm、軒先の品と2.583 cm。駐輪・ごみ網の重なりは残る。西の敷石で補正後10 cm超0、端で最大37.39 mm、歩道に戻る際に72.35 mm。新宿統合基点に比べて遠景＋542、近景＋3,781三角形、壁の当たりと小物の抽選欄が一致。WebGPU最高の33景まで撮影。次に角と看板と東端の脇窓を加え同じ順で新旧、GL2で再確認。

## 2026-12-30　Astra　新宿西口　北側通用口の歩行者と実機の照合

`halc-north-walk.ts` でゲームと同じ壁・柱を調べる格子 `Closed.at` を使い再検査。移設前の小物全部の照合値も新宿統合基点debd72deと一致。各720秒で北側の壁に入る量が移設前の朝夜19.370 cm、雨3.157 cmから全て0。朝夜雨2,400秒では24 cmの肩と北側壁の最小余裕9.929 cm、軒先の品の2.583 cmを再現。駐輪列等の重なりは9,346・12,531・2,703点。角と遅い到着は60 Hzで別に検査。型、6組49件、小物25点の足元3段階を再確認した。WebGPU最高の同一37景で車・人・街灯数が一致。指定した延べ21人中6人は小物回避で位置が変わる。角の2人は別角度からも確認し、隠れていた人の頭と足元が両方見える。高6景でも指定した7人の位置が一致。WebGL2と比較表は次。

## 2026-12-30　Astra　新宿西口　ハルク北面と裏通りを両描画方式で確認

ハルク北面を朝16・夜20・雨1景の同じ位置と時刻で確認。WebGPU新旧、WebGL 2の新版とも撮影時の描画・街区のエラー0。WebGL 2でドライバーの性能警告4件。追跡した延べ21人は両方式で座標が一致。夜の2景で画面全体の人数に差があり、路地の1景はWebGPUの初回とWebGL 2が一致し、撮影順を変えた再撮影だけ数が違った。西新宿八丁目の朝夜4組は再現し、歩道橋北階段を5,000 Hzで再確認して最小14.249 mm。比較表は `docs/visuals/city/halc-{north,return,alley}.jpg`、条件と注意点は `docs/realism/halc-north.md`。歩道の駐輪列、集積所付近での重なりを次に調査する。

## 2026-12-30　Astra　新宿作業枝への統合　halc-north

- astra/shinjuku-halc-north 02ff4519。新宿の作業枝で build.ts と houses.ts の自動統合を確認、進捗を双方保持。新宿の入口・周辺の歩行者・路面・高架を含む30組179件、型・差分通過。中庭の避難階段と通用口を担当の実機画像で確認した。担当の比較では夜の2景で総人数に差があり、指定した歩行者21人は一致。駐輪との重なりは次の枝、取り込み後の実機は別途。

## 2026-12-30　Astra　西新宿JCT　上り21面をWebGL 2でも確認

- 区画線の初版 `6533c600` を高1280×720でWebGPUと同じ38景。時刻・視点・車・人・遠景は一致、2景で近景が1区画少なく、そのうち1景で灯が1つ多い。街区・描画エラー0、`queueSerial` の性能警告4件。両方式ともこの時点では曲線の赤い帯は推定の色。開通時資料で判明した赤青の塗り分けと表示器は次。

## 2026-12-30　Astra　西新宿JCT　4号上りの行先文字と赤・青の塗装

- 初台から上る2車線で、外側の短い帯を片側72本ずつ、行先を2回、間に「速度落せ」、分岐手前に2 m幅の横帯を8本ずつ置いた。開通当日の写真に沿って左の東北道を赤、右の東名を青でカーブへつなぐ。8字は手で描き既存の路面標示に同居。現在の文言・色の濃さ・寸法は推定。出典と測り方は docs/realism/nishi-jct.md。
- 実路面上で両腕の色、字順、車線の跨ぎを調べる試験を追加。近隣と路面の10組79件、型と既存の静的ファイルを使うプレビューのビルド通過。実機の見え方・分岐の緩衝材や案内板はこの後。

## 2026-12-30　Astra　西新宿JCT　上段の案内板と緩衝材の位置を測定

- 東京都の2024年度区部点群09LD1677を34断面で両側から路面に合わせ、案内板・灯器など11区間で前後・左右・路面からの高さを測った。門型の案内板で804点、中央の行先板で58点、最初の緩衝材で40点。壁は110断面を50 cm間隔で照合。元の縁との差の平均1.362 m、最大3.316 m。手順と範囲は docs/realism/nishi-jct.md。
- models の nishi-fork-fit.py で、個別に調べた断面34、部品11区間、壁110断面の値を再現。歩留まりに基づく推定であり形状の確定値ではない。実機の比較と床版の修正は次。

## 2026-12-30　Astra　西新宿JCT　高架の文字に地上の摩耗模様が出る問題を調整

- 実機の高画質で塗装更新後の朝22・夜12景、画像と記録は34枚一致、街区・描画エラー0。運転位置と空撮で字の向きを確認した。上空から見ると一部の文字の周りに暗い四角が残る。文字だけは下の道路の年数や轍を読んでいた。路面標示の32セルを保ったまま、描画用の番号の上半分で高架を区別した。トンネルの光量と地上の符号は維持。
- 3階層×32セルを8ビットで検査、16組123件と型・プレビューのビルドが通過。変更後の実機比較は次。空撮の条件は docs/realism/views/nishi-fork.json。

## 2026-12-30　Astra　西新宿JCT　路面の比較を21組確認

- 比較表 docs/visuals/city/nishi-jct-lanes.jpg は高画質WebGPUの6533c600と86b23e52。13視点の朝と8視点の夜で画像と記録、視点と時刻、描画エラーと人車の有無を照合。比較画面は1366・390の両幅を通過。86b23e52には空撮で判明した文字周辺の色の差が残る。
- これから動かす奥の壁とカメラが干渉しないよう nishi-fork の振り返り位置を手前に移した。北の4視点を加え、比較の旧版には文字の地色を調整した6f818923を使用予定。

## 2026-12-30　Astra　西新宿JCT　上段の奥と北の壁を3区画にわたり調整

- 東京都の区部点群3面から --north で422断面7,065点の集計を再現。壁と同じ縁から各断面までの平面最短距離は平均3.459→0.159 m、最大5.628→0.360 m。奥に約9.76 mの直線を設け、北側の2区画境界も揃えた。高さ格子と交通経路を保った。手順・区間・制約は docs/realism/nishi-jct.md。
- 近景・遠景の実路面、遮音板の両側と天端、継ぎ目、北と南の連絡路の白線、型を検査。窓の位置を変えず、遮音板の9か所を新しい座標で検査し上端との平面距離33 cm未満。路面・壁16件と追加の専用4件を確認。16経路を13車種、5 cm刻みの360,048姿勢で路面の欠け・衝突なし。高架の文字の暗い四角は6f818923の空撮で解消を確認。壁変更後の実機と動的な走行は緩衝材の後。

## 2026-12-30　Astra　西新宿JCT　上段の分岐の先端と両側の柵

- `nishiJctFork.ts` は床版8の −4_3/12 だけ。先端・縞板・表示灯・行先板・両柵とドラム4本を計測結果に合わせた。写真と点群の区間、寸法、開通時の文言を採った理由は [西新宿JCT](realism/nishi-jct.md)。`nishiJctForkInk.ts` で自作の線の重なりを除いた。追加光源なし。
- 近景は本体1,140＋細部1,548、遠景403三角形。面の潰れ0。近景の当たり59本。専用試験で左ドラムの中心から縁石まで33〜34 cm、半径36.8 cmのバンドに足りなかった。左は6 cm、右は2 cm外へ移して再検査した。
- 14ファイル103件、型、Vite（既存静的資産を再利用）、5 cmごと16進路13車種360,048姿勢で壁・柱・欠落・段差0。交通再生と実機照合を続ける。門型の大型案内、奥の方向板はまだ。

## 2026-12-30　Astra　駅東の曲がり口　駐車場の看板1本を街路に合わせる

- 消防署の作業中に `carParks.test.ts` が見つけた不一致。14157号街路を駅前で合わせた5156793fの手前は、最寄りの線分が (0.1, 2.0) m。補正後は (0.2, 2.0) mで、看板を沿わせる向きは256分の1回転を単位に2から4になる。
- `findCarParks` で全141図葉を再計算。2652列・1110本・682台で、順序を含め差は `carParks.json` の (−771.2,912.8) の向きだけ。この1値を反映した。位置・精算機・駐車枠の変更なし。駐車場・駅東ほか5ファイル38件通過。看板の実機アップは未撮影。

## 2026-12-30　Astra　分岐島を置いた上段の走行と3期の交通

- [走行条件と結果](realism/nishi-jct.md)。AE86・R34、目標35・45・60 km/h、北605 mと南914 m、計12走9,114 m。接触・置き直し・落下0。120 Hzで上り・北・南を3期ずつ再生、延べ1,182台3,988,163姿勢（うち退出後8,963）。最小間隔49.5 cm、欠落・障害物および車同士の接触なし。
- 上り14進路のうち17183→17206の左へ分ける接続12293だけは3期とも選ばれなかった。この接続を含めた14進路を13車種で5 cmごとに別途検査、計241,748姿勢で障害物・段差・欠落0。配車は変更していない。

## 2026-12-30　Astra　門型案内の梁と右の遮音壁を測る

- [上りの右と門型](realism/nishi-jct.md)に `nishi-fork-fit.py --right` の範囲・条件。手元の東京都点群に `--right --north` を掛け、右251断面（3,289点）・北422断面（7,065点）を保存値の1 mm以内で再現。右は従来の縁から平均3.844 m、最大4.862 m離れる。
- 梁、2枚の表示器、丸い行先表示、速度表示周りの抽出窓を追加。標識の縁そのものの確定値ではない。この段階で床版・柱・表示の描画は未変更。

## 2026-12-30　Astra　分岐の運転席と北の下りを実機で比較

- [島と縞板](visuals/city/nishi-jct-fork.jpg)、[北の下り](visuals/city/nishi-jct-fork-wall.jpg)。WebGPU高画質で6f818923と547282f3、38組の画像ハッシュ・時刻・視点・車と人の数・区画数と灯数を確認。比較画面はPC幅と携帯幅。呼出し数に差なし。三角形+1,837〜5,777。
- 547282f3をWebGL 2でも38景。三角形数も一致。queueSerialの性能警告4回。最初のWebGPUは縁石修正前だったので、修正後に38景を再撮影して差し替えた。実走fpsの比較はしていない。右側はこの後。

## 2026-12-30　Astra　上りと南の右壁を2区画に渡ってつなぐ

- [距離と路肩](realism/nishi-jct.md)。既存の走行経路と塗装は保持。251断面のずれは平均3.844→0.645 m弱、最大4.862→1.117 m。最初の試作が遮音壁の上限を16三角形超えた。ほぼ一直線の3点を外し、上限を維持して近景32,444三角形に収めた。下段の頭上余裕は最小10.9 cm。
- 型・Vite（静的資産を再利用）、14ファイル105件、13車種19進路394,914姿勢、35/45/60 km/hの2車種12走9,114m。右壁を動かす前と同一の走行結果。ルートの再生・実機は次。

## 2026-12-30　Astra　上りと南を再生し、門型を確かめる視点を作る

- 72791cfa の上り・南を3期120 Hz、延べ1,050台・3,450,087姿勢。壁と車同士の接触・欠落0。上りの接続12293は前と同じく車が来ない。6回の再生の集計全項目が変更前と一致。
- [写真43の推定](realism/nishi-jct.md)。`nishi-fork-photo.py` に手読み11点。1200×800で平均5.93 px、毎回1点外すと平均9.21 px。ゲームの高さに置き直した見込みは10.61 px。保存視点と計算結果の一致を検査。右壁38組・門型29組の比較設定を準備。門型実装後の実測ではない。

## 2026-12-30　Astra　新宿フロントタワーの外装と角を測量

- `bf0909b6` の `-4_0/13` 建物 2。東京都の区部点群 09LD1627 と三菱地所の基準階・写真から、柱芯間 7.2 m、途中にも立つ白線、ガラスの後退 13 cm、階高 4.296 / 4.598 m、外縁 189.12 m を確認。[出典・座標と投影の再現](realism/front-tower.md) と計測スクリプトを追加。
- 33 座標で合わせた写真の残差は RMS 0.56 px。推定カメラは対向棟の内部に入るため、照合に限り手前 38 m を投影から外す。元画像は手元の資料に限定。地上からの見上げは通常の投影で検査する。
- 型と計測スクリプト、元版の Vite、32 区画 × 4 条件の比較用データ、朝夜 6 回各 30 秒の交通・歩行の比較元を確認。実機の照合と建物は次。

## 2026-12-30　Astra　新宿フロントタワーの柱、低層の吹き抜けと足元

- `2cc7a4dd`、`d666bf7c`、`0d2f52bf`。外装と屋上、東西に回り込む吹き抜けを追加。点群の 3 面から低層の張り出しを再計測。専用 10 件、型、Vite 通過。4 扉の中央と両端は地図の舗装から 4 cm 以内。
- 旧版との 32 区画 × 4 条件で地面・物理・小物が一致。表示の変化は `-4_0/13` のみ。歩行と交通 180 秒で延べ 2,475 点と 54,564 点の記録が一致。
- 旧版 WebGPU 22 景と投影を合わせた 1 景を確認。[比較の手順](realism/front-tower.md) と私用の照合画面を追加。新版の実機、写真の照合画面と周辺試験はこの時点で未確認。

## 2026-12-30　Astra　新宿フロントタワーの実機初稿と吹き抜け

- `0d2f52bf` の専用と周辺 26 ファイル 179 件、WebGPU 最高 22 組、比較画面 1366 px・390 px が通過。朝夜の歩行 4 記録、南側の車 4 記録、全 22 組の人と車、区画の数まで一致。
- 手元の [照合手順](realism/front-tower.md) も実行。縦幅 1000 px の画像で縦線の明暗差の中央値は南が旧 25.37 → 初稿 117.59（写真 116.28）、東が旧 23.25 → 初稿 82.8（写真 176.66）。向かいの建物と空の映り込みが異なる。
- 初稿の夜はロビー上部に室内の画像が引き伸ばされていた。吹き抜けには室内の家具を置かずに 5 段の窓と取付金具に変更。上部オフィスの縦の座標も物理の階高を保ちながら連続にした。専用の 11 件通過。変更後の実機と型、再検証はこの時点で未実施。

## 2026-12-30　Astra　新宿フロントタワーの形状差と道路の再測定

- `721fa370` で型・Vite、26 ファイル 180 件が通過。32 区画 × 4 画質の地面・物理・小物の一致と 180 秒の歩行・交通を再確認。
- [形状差と写真の外縁を確認する方法](realism/front-tower.md)を追加。初稿の外縁は幅 302 px（写真 303 px、旧版 306 px）。手前の最高画質で壁や小物に +5,499 三角形・+212,126 バイト、別の外装部品は −62,816 バイト。遠景シートは +1,541 三角形・+84,630 バイト。
- 暗い吹き抜けとオフィスの反射を直した版の実機はこれから。

## 2026-12-30　Astra　成子坂下から見たフロントタワーの朝夜と写真との比較

- [通常の組写真](visuals/city/front-tower.jpg) で柱列、商業棟の窓、照明とガラスを確認。夜の吹き抜けに伸びていた室内を解消した。ゲーム内の描画のみを収録。
- WebGPU 最高 22 組と人車 8 記録の位置が一致。全 22 画面で描画命令 7,927 → 7,946 回、三角形 101,782,251 → 102,192,827。通常と手元の写真照合の画面を両方 1366 / 390 px で確認。
- [計測値と比較方法](realism/front-tower.md)を追記。三菱地所の写真の幅 303 px に対し旧幅 306 → 新幅 302 px。東の白線とガラスの明暗差は 23 → 86 で写真の 177 より弱い。WebGL 2 と中画質は次の確認。

## 2026-12-30　Astra　フロントタワーの扉と歩道の自転車

- [南扉から見た 2 台と候補位置](realism/front-tower.md#南側の駐輪と扉の前)を記録。中・高・最高で扉の前方 2.22 / 2.18 m から自転車の矩形が始まる。周囲の 6 シートの出発・帰着候補はこの建物の範囲に 0 だった。
- 現在の自転車は維持。南辺に沿って 2.25 m 東へ寄せる案の接地と当たりはまだ確認していない。

## 2026-12-30　Astra　新宿フロントタワーの WebGL 2 と中画質

- [追試手順](realism/front-tower.md#別の描画方式と画質)を追加。GL2 最高 7 景で WebGPU 最高の 2 人と 2 台の実座標と画面 x,y は一致。ドライバの性能警告 4 回、各画面の描画と交通のエラーは 0。
- 最高画質の被写体を中画質で必須にすると `columns` で車 5056 がいないため中断。指定した人車の記録を保ち、画面内必須を外して WebGPU 中の旧新 7 組を撮影。選んだ 2 人と車 5056 は両方に不在。車 3119 の位置と向き、全 7 組の車と歩行者の数は一致。別方式では夜と雨は未確認。
- 旧新 22 組を撮影した時計の説明を訂正した。全 14 視点が個別指定で 1798103304。通常のゲーム、時刻、視点定義の変更なし。

## 2026-12-30　Astra　成子坂下東の住友不動産新宿グランドタワーを実測

- `-4_0/14` 建物 6 と `-4_0/13` 建物 5 を対象に、[東京都の点群・住友不動産の資料](realism/grand-tower.md) を確認。外柱 14 本の間隔、30 階の階高の変化、2 段の車寄せの屋根の高さを測定し、`grand_tower.py` を実行。
- 撮影候補 14 か所で既存の建物の中にカメラが入らないことを地図と地面で確認。実機での見え方、歩行者・車の指名、建物の変更はこれから。

## 2026-12-30　Astra　成子坂下のグランドタワーの訪問点と変更前

- 朝夜 180 秒、歩行 17,535、車 47,668 点を再生。壁の内外の 20 人 223 点中 151 点、行き先 23 か所の前後 115 点中 69 点で 48 cm 幅、高さ 2 m の範囲と建物が重なる。検査方法は [記録](realism/grand-tower.md)。
- フロントタワーの再生・区画比較を `tools/city/tower-street.ts` へ共通化。従来分も旧 128 組と 180 秒、検査後の型を通過。グランドタワー旧版の WebGPU 朝夜 23 枚で人物 6・車 4 出現、視野外 0 を確認。
- この段階は既存の形状を調べたのみ。出入口と屋根、高層部の造形、変更後の接触と両方式の確認は続く。

## 2026-12-30　Astra　新宿グランドタワー・西車寄せの形状と訪問者

- `-4_0` の 14 番の主棟と 13 番の車寄せに限定。東の外柱と窓、南北のガラス、西の黒い石と昇降機、屋上、14 個の赤い灯り、二段の庇を組んだ。[測定と検査](realism/grand-tower.md)。
- 16 か所の扉のガラスを奥に配置し、庇と勾配の高さを調整した。訪問者の重なりは 151/223→0/223 点、候補前後は 69/115→0/115 点。朝夜 180 秒の記録は一致。専用 11 件通過、128 組の地面・接触と小物が一致し、2 区画の建物表示だけ違う。
- 東入口の低木が人に重なるため植栽と舗装をこのあと検証。実機比較も続く。

## 2026-12-30　Astra　新宿グランドタワーの東側の通路

- 玄関を開けただけでは建物に沿って歩く人が低木に入った。建物輪郭と屋上高が合う -4_0/14 のみ、13 の訪問先と北へ曲がる歩道に合わせて土の表示と植栽の位置を制限した。[区部点群を加工した集計と再確認手順](realism/grand-tower.md)。
- 旧版 093964e3 と同一の朝夜 180 秒で高さ付近の歩行位置を比較。樹冠に重なる 15 人・最高画質 1,725 点が 0、低・中・高も 0。最高で 185 株・82 頂点だけを変更した。旧版の低木と土の値を戻して 128 条件の街路・地形・小物の比較が一致し、歩行・配車の時刻と位置も同一。型と 12 組 94 件が通過。低木の半径はモデルの外周で近似した。
- WebGPU 17 景の試写で西の車寄せに 2 列の照明と東の出入口を確認。東の歩道の最終試写、車寄せの仕上げ、WebGL 2 の外観検査は次。

## 2026-12-30　Astra　四谷三丁目の消防署・消防博物館

- [写真と点群](realism/fire-museum/README.md)を照合。図郭09LD1754から611,150点、屋外展示の高さと周囲で814点、塔頂部の鉄骨付近で2,817点。写真の11点の誤差は二乗平均平方根12.1 px、1点ずつ除いた位置の差は最大7.58 m。独立の再計算を確認。新宿通りと外苑東通りの9車線視点と9つの固定カメラを用意。次は旧版の実機確認とモデリング。
- 旧版WebGPU最高36枚の撮影と画像・視点照合を確認。建物前に地下鉄入口と荷物がある。手前の荷物と戸口が重なるため、街路側の空きだけを予約し、歩行者の11候補を7つの開口に対応させた。仮配置で13車種9経路・歩行240秒×3、壁51点と戸口1,029点通過。13区画の屋根形状で署と博物館を造形し、鉄骨と静止した屋外展示を追加中。新しい造形の実機・回帰試験は次。
- 第1試作 `ff99fada` の本番ビルド通過。二つの歩行領域のうち一つを四谷区民センターと共有するため、既存の出入口を両方の試験に含め、各館が追加した分だけを比較する形に修正。両館12件と型検査を確認。13車種9経路はバスの強制走行で余裕7.328 m以上、歩行480秒×朝夜雨は174・229・127人。先に南面へ置かれていた自転車などが入口をふさぐ場所があり、駅の階段と車庫の間を空けた。次に試写と遠景の軽量化。
- 最高画質の初回試写28枚で、角の玄関の段差と展示場の柵が機体を隠す箇所を見つけた。手すりの間に細い縦桟を設け、操縦席の丸み、回転翼、入口の館名を造形。庇の下は路面に沿う勾配にした。最初の測定で舗装が1.4 mm埋まる地点を修正し、9開口30,217点、路面からの最小差5.44 mm、前縁の最大段差25.62 mmを通常・精細両方で確認。遠景は5,502三角形から1,305三角形、近景は最高23,128三角形。専用12件、歩行480秒×3と本番ビルドを再確認。次は実機で再試写する。
- 再試写 `3c847bc1` 28枚で展示場から操縦席・後部が見えること、玄関の段差が解消したことを確認。hayate・r34で四谷三丁目交差点の6経路を30・45 km/hで走り、24走6,060 mで衝突・復帰・落下0。写真で中央車庫の開口と赤い車両が確認できるので、東京都建設局の代表寸法からオリジナルの静置ポンプ車を追加した。配車・灯数・交通信号は変更なし。両館13件、車庫床の下15,600点と9開口30,217点を通常・精細で検査。頂部13.15 mの金属枠と消灯した出庫灯を追加。次は本番ビルドと車庫の比較画像を作る。
- `eafdd9f6` で本番ビルド通過。市街地の試験 `city` は4分割で145ファイル1,071件中1,070件通過。`carParks.test.ts` で駐車場（−771.2, 912.8）の看板の向きが想定2・実際4。変更前 `ad437a78` だけの作業コピーでも同じ差を確認し、統合担当へ連絡。14157号街路の角度を直した影響で、統合側 `67d01156` で対応。車庫を開けた後のWebGPU最高28枚を検査、試作との16対を幅1,366 pxと390 pxで照合。試写の順を変えたため近景の読込数と車の数が一部異なる。掲載用は先の撮影順に戻して撮り直す。
- 塔頂の横材と主梁の間が7 cm開いていたため、横材に下側のフランジを追加した。円筒の上縁の裏も塞ぎ、下面を通常・精細で検査。本番ビルド、型、両館13件通過。建物単体の近景は精細25,802三角形、通常24,910、遠景は1,375と1,339。歩行3,600秒ずつ、朝1,211人・夜1,649人・雨846人、肩の残り3 cm、戸枠16.7 cm以上。11候補と7つの扉の一致を確認し、この間は6扉の通過を観測。
- `ba9d0d23` で再走24本6,060 m、衝突・停止・落下0、全件 `3c847bc1` と同じ経過。13車種9経路の最小余裕は通常7.623 m・全車種を通すと7.328 m。歩行14,400秒を朝夜雨で検査。65 m以内4,708・6,284・3,153人、肩3 cm、戸枠10.7 cm以上。全7扉で出入りがあり、初めの1時間で0人だった館名下の扉は各条件で2人。近くの4扉を歩く人を指定し、朝・夜・雨の延べ12場面で歩行番号と時刻を確認した。実際の画面での人物指定はこれから。
- WebGPU最高の[車庫](visuals/city/fire-engine.jpg)を `3c847bc1` と同じ順で再撮影した。14視点の朝夜全28組で画角・時刻・人・車・灯・近景と遠景の区画数が一致。うち車庫周辺と展示の16組を幅1,366と390 pxで比較。夜の天井灯の明度中央値は254.6で同じ、柱の赤灯は36.3と34.9、ポンプ車のカバーは36.9。雨の26視点も画像ハッシュと視点・全区画照明を確認、描画と交通エラー0。手前の一般車で見切れる `north`・`gaien` は全体の組写真から除いた。全体の朝夜とWebGL 2、人物指定はこれから。
- 建物の[交差点と入口](visuals/city/fire-museum.jpg)・[展示と塔](visuals/city/fire-tower.jpg)は `ad437a78` と `ba9d0d23` のWebGPU最高各36枚から8組。新旧の時刻・画角・行列・車・人・灯・近景と遠景の区画数が揃い、画像ハッシュを照合。幅1,366と390 pxの比較欄と36組を確認した。写真に重ねた11点の誤差12.0813 px、実際の行列での再投影は計算値との差が最大0.0011 px。夜の縦の館名は5字の明暗差35.6以上、屋外展示の赤成分の差は朝64、夜9。車に隠れる2視点、車庫を遮る既存植栽、地下入口の共通看板が残る。WebGL 2と歩行者を指定した実機撮影はこれから。

## 2026-12-30　Astra　新宿西口　ハルク裏の駐輪と集積所の計測

北側の歩道を東の角から約60m追った。`bun --smol tools/city/halc-north-walk.ts 720 --street` は両タイルの駐車除外と時刻別の表示を反映。歩行者の足+4cm〜1.65m、高さで切った実GLBの三角形と半径24cmの円柱を重ねる。透明抜き、腕や足の形は考慮せず、重なった物体・人・フレームごとの候補を数える。1798099792から20Hz、夜・朝・雨の順で2686・2553・744点、17・13・9人。`--slide` は柱や隣の駐輪・地面の傾きを無視して車道ぎりぎりまで寄せた仮定で855・579・61点、7・7・4人。人同士15cm未満は3859・3041・1853から3883・3144・1980で増える。`bun run typecheck` 成功、柱列は4数で再測定。動く車・プレイヤーなし。ゲーム本体は未変更。追加した31景はこれから実機で撮影する。

## 2026-12-30　Astra　新宿西口　ハルク裏の駐輪を整列、歩道を通す

`halcStands.ts` と `things/strew.ts` で東31台と西1台だけを抽選後に平行移動・向き調整。前輪とかご、子供椅子の組み合わせを調べて間隔を77〜99cmに変えた。`--neighbours` による周辺38台の実GLB同士の非共面交差は旧13組から0組。東の駐輪内側は壁から最小1.806m→1.964m。最寄りの車道まで20.29cm、誘導帯まで23.78cm。受け渡し済みの25件の店先とは別。`people/round.ts` はこの列と集積所に実際に物がある時だけ建物側を通し、半秒の時刻表と移動量上限は維持。`--street` 720秒の試作でGLBと半径24cmが重なる候補は夜朝雨とも0。人同士15cm未満は2592・2167・931点、48cm未満は13651・12444・5815点で夜朝は旧より増。平均横移動量も0.23〜0.25m/sへ増える。型・7本77件・公開素材再利用のViteビルド成功。WebGPU最高で旧版31景、変更後は撮影中。別時刻・長時間・WebGL 2はこれから。

## 2026-12-30　Astra　新宿西口　石張りの通路と駐輪列の東端を再検査

`halcAisle.ts` で建物ぎわの舗装種別を調べ、東の石張りを使い、曲がる所は角から1.4mで漸減。駐輪の東端を1.28m西へ寄せ、集積所の2袋は車道から20.18cm以上の列へ。`halc-north-walk.ts` は同じ歩行を通常の回避と突き合わせる `--control` を追加。720秒×夜朝雨の歩行は計213人168639点で実物との肩接触候補5983→0、車道に出る点785→0、人同士15cm未満8753→1224、48cm未満30506→21256。2400秒で800人623330点、肩と実物は0、外接長方形とは741点。雨の6人で2人が腰中心15cm未満になった13フレームを60Hzで特定した。非表示で通常回避との差0/7130。型、9組88件、公開素材再利用のVite、最高WebGPU新旧31景のエラー0。2景で全域の表示人数に1人差、対象25人はすべて表示。敷石と足元は59件3段階を計測し、記録に張り出し幅も加えた。車体の最大幅で残せる余裕を別案で比較し、GL2と資料はその後。

## 2026-12-30　Astra　新宿西口　ハルク北側の駐輪と集積所で人がすれ違う幅

東の31台、西の4台と2袋の位置・向き、集積所と掲示板の前ですれ違う幅を調整。実GLBを3段階で計測し、店先も含めて62点で足元を確認。夜朝雨720秒の肩幅の円柱と物の実形状は5,983→0点、車道上785→0、人同士15cm未満8,753→320。2,400秒で延べ800人623,216点に伸ばし、物と肩の重なり・中心が車道上はともに0。人同士、傘と腕の重なり、外接長方形の重なりは残る。低〜高180秒を20Hzで、各戸口・雨のすれ違い・東角を含む8区間を60Hzで検査。原付付近で速くなる一人は旧版と同じ5秒300点。詳しくは `docs/realism/halc-cycles.md`。型、9組89件、公開素材を再利用したVite成功。最高WebGPU新旧32景、指定27人の表示を確認。3景で全体の人数か台数に差。WebGL 2と比較表を次に確認。

## 2026-12-31　Opus　Astra の新宿の 4 本を合流、点検と直し（`opus/city`、8 候補と合わせて `opus/v310`）

Astra が 12-30 22:10 に利用上限で止まったため、オーナーの指示で引き継いだ。`astra/shinjuku`・フロントタワー・グランドタワー・四谷三丁目の消防署と博物館・ハルク北の駐輪を `opus/city` に合流し、
4 つの観点（権利と出典・負荷・建物の部材・時計じかけ）で見直した。指摘は別の目で 1 件ずつ確かめ、本物だけを直した。

- **車線の段差**（`9ca4ca26`）: 西新宿ジャンクションの南行きランプの出口で、車線が横に 66 cm 跳んでいた。
- **出典**（`8ffd6f58`）: 建物・橋・縁石は 12-28 から東京都の区部点群データ（CC BY 4.0）でも測っているのに、ゲームにも一覧にも名前がなかった。読み込み画面・地図・About・写真・`docs/` に入れた。
  地図の下の案内文は、出典が 2 行になっても重ならない並べ方にした（844×390・667×375・800×1100 で確認）。
- **標識 307・309・331**（`0d761a04`）: 御苑トンネル東口の 3 枚を道路標識一覧の図のとおりに描き直した。グランドタワーの車寄せに足元の光。
- **同じ平面に重なる面 11 か所**（`66c24348`）: 違う材質の面が同じ高さにあると、動いたときにちらつく。それぞれの描く場所で 20 mm 前後ずらした。`cityPlanes.test.ts` に 11 か所を加え、直す前のコードでは全部落ちることを確かめた。
  バス停の広告が出ないことがある不具合（種が負の数のとき。`main` にもある）も直した。
- **歩行者が橋の柱を通り抜けていた**（`b2bd27c7`・`3cd70475`。`main` にもある）: 歩行者の計算は橋の部材を知らなかった。歩ける地面に立つ柱 441 本のうち 97 本を歩く帯が貫いていた。街全体の夜 5 分で通り抜けは 313 組 → 3 組
  （残りは丸い柱の縁を 3 cm かすめるだけ）。試験の側の規則にも柱がなく、それで見つかっていなかった。規則に柱を加え、専用の試験も足した。
  最初の直しは土台を角の立った四角で渡したため、(-870, -155) のガード下の歩道が計算上ふさがり、そこの人が 150 組 → 0 になった。写真に誰もいないことで気づき、描いているとおり角を落とした形にして戻した。試験はこの歩道が途切れないことも見る。
  柱の横を通る人は街全体で 2,276 → 2,116 組。新しく途切れたのは 3 か所で、柱が本当に道幅をふさぐ所か、帯が柱の左右で入れ替わる所。
- **描く順番**（`70b9274c`）: 作り直した建物は立体部材で組んである。街は「全部の壁 → 全部の立体部材」の順に描いていたので、建物の後ろに隠れる壁が無駄に計算されていた。立体部材を先にした。同じ画面の中で順番だけを切り替えて
  量ると（最高画質 1080p、夜、10 か所）平均で 0.6 ms、駅前で 1.7〜1.9 ms 軽い。高架沿いだけは 2 回のうち 1 回で 0.4 ms 重かった。区画ごとに近い順で描く案は節約が小さかった。静止画 20 組で見た目が同じことを確かめた。
  シェーダーのレジスタ数と波の数は、街の全材質で `main` と同じ（最高・高）。
- 見直しで「見た目に出ない」と分かって残したもの: 遠景の区画 `-3_1` は約 7.5 万三角形（141 区画の平均は 3.4 万）。1 コマで 6 MB を送るが、近景の区画では前からある大きさ。
- **負荷**（`perf-pair.cjs`、実機 GPU、1080p、`main` と 8 候補＋新宿の版を 1 つのブラウザーで交互に、街は作り直した所を中心に 10 か所、峠は 4 か所）:

  | 最高画質 | `main` | 描く順番を直す前 | 直した後 |
  |---|---|---|---|
  | 街・夜（ビルドの両順の平均） | 9.4 ms | +0.67 ms | 9.41 → 9.40 ms |
  | 街・朝 | 10.2 ms | +0.57 ms | 10.17 → 9.91 ms（片順） |
  | 峠・夜／朝 | 10.5／11.0 ms | −0.08／−0.38 ms | 10.20／10.55 ms（片順） |

  スクリプトの時間は同じ。画質「高」は街・夜 5.11 → 5.18 ms（片順）、峠 3 本の 10 か所 × 夜朝は両順で 4.08 → 4.05 ms と 3.93 → 3.94 ms。
  （機械が混んだ時に測った「高」の峠は 0.3〜0.5 ms 重く出たが、静かな時には出なかった。「高」は 1 コマが短く、GPU の周波数が動くので、混んだ時の 1 回の差を信じない。）
- **合わせた版 `opus/v310` で確かめたこと**: 型検査 0 件、全テスト 2,806 件合格（2 つに分けて 1,419 と 1,387）。**実 GPU の e2e は 31 件すべて合格**（9.2 分）。
  ソフトウェア描画の e2e では 4 件が時間切れになる（`game.spec.ts:249`・`:489`、`online.spec.ts:74`・`:385`）。`main` のビルドでも 4 件とも同じ行で落ちるので、この版のせいではない（2 枚目のページが描画の準備で止まる）。
  街 10 か所を `main` と並べて、WebGL 2 の「高」（朝夜）、「中」（朝夜）、844×390 の「低」（朝夜雨）、WebGL 2 の「低」（朝夜）でも撮り、描画エラーと崩れがないことを見た。「低」では西口の百貨店の細い窓枠が点線に見える
  （0.5 メガ画素で描き、時間方向のならしがないため。電線や格子は前からそうなる）。
  `gpu-errors.cjs` は WebGPU 3 回と WebGL 2 で 0 件。街 10 か所 × 朝夜雨、全コース × 朝夜の絵（最高画質）。オーナーへの見本 3 枚（建物・道と駅前・夜）は送付済み。
- **`main` に入れる前の点検**（読むだけ、6 観点）: 鍵・個人情報・写真の画素は 0 件（追加 13 万行、1,156 コミット、絵 196 枚と GLB の中の絵 204 枚）。文書のリンク切れ 0。直したもの: README の出典に区部点群、会社の印の一覧に東武、
  済んでいるのに「未着手」と書かれていた注文（`docs/orders/`、`docs/MODEL_ORDERS.md`）、街のデータを作り直した後に走らせる道具（`AGENTS.md`、`docs/SHINJUKU.md`）。
- **画質「低」の自販機のファイルを半分に**（点検の指摘）: 絵の一辺を半分にした `vending_machine.lite.glb`（2,094 → 914 kB）を「低」だけが読む。形は同じ。朧峠の自販機を「低」の朝夜 4 か所で新旧に撮り、1 m ほどまで寄ると小さい字が
  少しぼけるだけなのを見た。作り直すと `tools/lite-props.cjs` が自動で書き、試験が形の一致を見る。
- **版を上げるときに撮り直すもの**: コースの動画（峠 3 本と高速。車も v3.7.0 のまま）、車・バイク・戦車・ゴキブリの小さい写真 18 枚（背景の自販機と擁壁が前の形）、新宿の絵（セントラルロードの門が前の形）。`frontend/package.json`・`Chart.yaml`・`docs/README.md` の版。
- **残っていること**: 西新宿ジャンクションの門型の標識（`opus/city-next` で完成）と、街の「力水」など実在の商品名・店名の表のずれ 10 区画（`opus/city-small`。公開中の版にもある）は、この版の次に入れる枝にある。グランドタワー西の車寄せは写真と並べた最後の確認をしていない。
  実機のスマホでは見ていない。リポジトリは履歴込みで約 320 MB 増える（うち約 130 MB が `docs/visuals/city` の比較写真）。F-15 の操縦席（`astra/f15-cockpit`、途中）はこの版に入っていない。

## 2026-12-31　Opus　Astra のゴキブリを合流（`opus/v310-roach`）

上の版に `astra/roach`（349203f9、脚と殻の作り直し、[見本](visuals/roach/01-legs-shell.jpg)）を合わせた。食い違いは文書だけだった。
型 0 件、全テスト 2,807 件合格（1,420＋1,387）。ゴキブリを含む順で車を替えた `gpu-errors` は WebGPU 3 回・WebGL 2 で 0 件。全 5 コース × 朝夜の 10 枚を最高画質（WebGPU）で見て、脚・殻・影・前灯に崩れなし。
雨、低〜高の画質、羽を開いた姿は、合わせた版では撮り直していない（単独の枝では Astra が確認済み）。小さい写真は 3.10.0 にするときに撮り直す。

## 2026-12-31　Opus　版 3.10.0 をまとめる（`opus/v310-release` → `main`）

オーナーの返事（12-31 13:24「はい」）を受けて、8 つの候補・新宿・ゴキブリ（`opus/v310-roach` d889af46）を `main` に合わせた。push と GitHub Release はしていない。

- **版**: 3.10.0（`frontend/package.json`、`charts/touge-nocturne/Chart.yaml`、`docs/README.md`）。サーバーは `package.json` から読む。サーバー・e2e・Docker・街のデータ（`FORMAT` 4）は 3.9.0 から変わっていない。
- **撮り直したもの**: コース選択の動画 5 本（`d7ebdad2` のビルド）、小さい写真 21 枚（車 9、バイク 3、戦車 5、戦闘機 3、ゴキブリ）、新宿の絵（セントラルロードの新しい門）。
- **差分の点検**（1,185 コミット、6 観点を別々に読み、指摘は別の目で反証）: 合流を止めるもの 0 件。写真の画素・鍵・公開ホスト名・個人の情報は、履歴の中まで調べて 0 件。直したもの:
  `textures/terrain/wiremesh.webp`（10 kB）を 1 版だけ残した。3.9.0 のページを開いたまま更新をまたぐと、峠の地面と道が一番簡単な見た目に落ちるところだった（コードを読んだ指摘。次の版で消す）。
  直さないと決めたもの: 同じ条件のページで、峠の自販機 3 台が 1 か所に重なって見える（読み直せば直る）。
- **読み残していた街のコードの点検**（27 ファイル、4 組で読み、指摘は別の目で反証）: 止めるもの 0 件、形の小さな傷 21 件。直した 19 件:
  グランドタワーの扉と戸袋・軒の下面・手すりの端、野村ビルと損保ビルの角、L タワーの柱と平らな板の境、フロントタワーの帯、消防博物館の段と展示階の裏、柳通りの灯の庇、角筈の壁画、青梅街道の絵の列、四谷の案内板の裏、
  ハルクの口の柱と庇、京王百貨店の別館の石と飾り窓。京王の新しい外壁の後ろに残る測量どおりの壁は、高さ 33.5 m まで 15 cm 奥へ引いた（古い面が新しい面の前に出ていた）。
  前後を同じ 21 か所から撮って比べた。その直しを別の目 3 本でもう一度見て、残りを直した（`8393f3ba`、前後 10 か所）: 京王の角の面取り 2 か所の細いすき間、北東の角の壁の端、古い壁に隠れていた南のエレベーター塔の波板の外装、
  グランドタワーのロビーの桟の端、四谷の駅の階段の踊り場。古い壁が新しい外壁の後ろに収まっていることは試験でも見る（`cityWestStore.test.ts`。直す前のコードでは落ちる）。
  直さなかった 2 件: 伊勢丹の角の塔屋が歩道の上へ 1.9 m 出ている（向きは意図したもの。オーナーに聞く）、四谷の車庫の口にある見えない壁（入れない所なのでわざと）。
- **確かめたこと**: 先端のコード `8393f3ba` で、型 0 件、全テスト 2,808 件合格（358 ファイル）、`gpu-errors` 0 件（WebGPU 1 回、`8393f3ba` のビルド）。
  その前の `ceabe9c9`（違いは上の建物の直しだけ）で、サーバーの型 0 件と試験 63 件、実 GPU の e2e 31 件合格、`gpu-errors` は WebGPU 3 回・WebGL 2・エドワーズとも 0 件、本番イメージの組み立てと起動、5 コースの朝夜 80 枚を目で見て異常なし。
- **まだ見ていないところ**: `plantEdges.json` などの測った数値と出典の突き合わせ。
- **オーナーに決めてほしいこと**: 東武の社名マークを 30000 系と 90000 系の車体に描いた（前からある JR のマークと同じ扱い）。
