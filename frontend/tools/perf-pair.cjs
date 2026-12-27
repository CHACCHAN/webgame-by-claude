// What builds (or settings) cost at the same places while the machine is busy with other things: all are loaded in one
// browser, one draws FRAMES frames while the others stand, in turn, ROUNDS times. What counts, pass by pass, is what the
// least disturbed tenth of all those frames took (GPU), and the middle frame (the page's script). Measured one after the
// other with perf-pass.cjs the same build came out up to 1.8× apart, because the card picks its clock by what else runs on
// it; taken as the least mean of a round, a build with less to do came out 0.6 ms dearer (12-25, load 25). WebGPU only.
//   URL=before@http://127.0.0.1:4174/,after@http://127.0.0.1:4173/ VIEWS=<JSON or @file> node tools/perf-pair.cjs
// Env: VIEWS (the town's, as city-look.cjs has them: [label, [x, up, z], [x, up, z]], with `{car: [x, z, heading, optional road elevation in metres]}` the
// vehicle put there and the game's own camera) or COURSE with AT=<s,s,…> (metres along the road, the camera 1.3 m over
// it), ONLY (labels), VARIANTS (JSON, name → settings: each build with each), TOD (night), QUALITY (ultra), CAR (r34),
// CLOCK (the second of the shared clock the town's life is held at), ROUNDS (14), FRAMES (12), W / H (1920×1080),
// LIST=1 (every pass, not only those that differ by more than 0.05 ms).
// All pages must fit into the card's memory together (about 2 GB each at `ultra`): one build against itself came out equal
// within 0.1 ms, but 0.7 ms apart at one of three places while others had filled that memory. Measure a build against
// itself first, and take a difference for real only when it comes out the same way round with the builds changed over.
const { chromium, executablePath } = require('./browser.cjs');
const { instrument } = require('./perf-pass.cjs');
const fs = require('fs');

const E = process.env, W = +(E.W || 1920), H = +(E.H || 1080), ROUNDS = +(E.ROUNDS || 14), FRAMES = +(E.FRAMES || 12), CLOCK = +(E.CLOCK || 1798099792);
const COURSE = E.COURSE || (E.VIEWS ? 'shinjuku' : 'oboro-downhill'), TOD = E.TOD || 'night', CAR = E.CAR || 'r34';
let PAGES = (E.URL || '').split(',').filter(Boolean).map((t) => ({ name: t.slice(0, t.indexOf('@')), url: t.slice(t.indexOf('@') + 1), set: {} }));
if (E.VARIANTS) PAGES = PAGES.flatMap((p) => Object.entries(JSON.parse(E.VARIANTS)).map(([name, set]) => ({ name: PAGES.length > 1 ? `${p.name}/${name}` : name, url: p.url, set })));
if (PAGES.length < 2) {
  console.error('usage: URL=before@http://…,after@http://… VIEWS=@views.json node tools/perf-pair.cjs');
  process.exit(1);
}
const VIEWS = E.VIEWS
  ? JSON.parse(E.VIEWS.startsWith('@') ? fs.readFileSync(E.VIEWS.slice(1), 'utf8') : E.VIEWS).filter(([label]) => !E.ONLY || E.ONLY.split(',').includes(label))
  : (E.AT || '200,900,1800').split(',').map((s) => [`s ${s}`, +s, null]);

/** before the page's own scripts: its frames can be held, and what its script takes of each is noted */
function holdable() {
  const raf = window.requestAnimationFrame.bind(window);
  let held = null, stamp = -1, ms = 0;
  const F = (window.__frames = { ms: [] });
  const run = (f) => raf((t) => {
    if (t !== stamp) stamp >= 0 && F.ms.push(ms), (stamp = t), (ms = 0);
    const from = performance.now();
    f(t), (ms += performance.now() - from);
  });
  window.requestAnimationFrame = (f) => (held ? held.push(f) : run(f));
  F.hold = () => void (held ??= []);
  F.go = () => { const h = held; (held = null), h?.forEach(run); };
}

/** in the page: `n` frames, then it stands again; what each pass took in each of them, and the script's middle */
async function round(n) {
  const F = window.__frames, P = window.__pass;
  F.go();
  await new Promise((r) => { let k = 3; const go = () => (k-- ? requestAnimationFrame(go) : r()); go(); });
  await P.gather();
  (P.sum = {}), (P.n = {}), (P.each = {}), (P.order = []), (P.frames = 0), (F.ms.length = 0);
  await new Promise((r) => { let k = n; const go = () => (k-- ? requestAnimationFrame(go) : r()); go(); });
  F.hold();
  await window.__game.renderer.backend.device.queue.onSubmittedWorkDone();
  await P.gather();
  const ms = [...F.ms].sort((a, b) => a - b);
  return { each: P.each, script: ms[ms.length >> 1] || 0 };
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--enable-webgpu-developer-features', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const open = async (p) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
    const page = (p.page = await ctx.newPage());
    page.on('pageerror', (e) => console.error(p.name, 'PAGE ERROR', e.message));
    await page.addInitScript(holdable);
    await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), { quality: E.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: TOD, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', controlsGuide: false, cornerGuide: false, showFps: false, ...p.set });
    await page.goto(`${p.url}${p.url.includes('?') ? '&' : '?'}gputime=1`);
    await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, canvas.cloud { display: none !important; }' });
    await page.evaluate(async ([course, car, tod]) => {
      const g = window.__game;
      await g.switchCourse(course);
      if (course === 'shinjuku') g.startRoam({ carId: car });
      else g.startRace({ mode: 'free', carId: car, timeOfDay: tod });
      g.applyTimeOfDay(tod);
    }, [COURSE, CAR, TOD]);
    await page.waitForFunction(() => ['roam', 'countdown', 'racing'].includes(window.__game.phase), null, { timeout: 180000 });
    await page.evaluate(instrument);
    // (its own gathering every eight frames would fall into other rounds)
    await page.evaluate(() => { window.__pass.on = false; window.__frames.hold(); });
  };
  // (one after the other: two towns built at once take the memory of three)
  for (const p of PAGES) await open(p);
  const sum = PAGES.map(() => 0);
  for (const [label, from, at, opt = {}] of VIEWS) {
    for (const p of PAGES) await p.page.evaluate(async ([f, a, o, clock]) => {
      const g = window.__game, F = window.__frames, V = g.camera.position.constructor, frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
      F.go();
      if (typeof f === 'number') g.spy = null, g.lookFrom([f, 0, 1.3], [f + 40, 0, 0.8]);
      else {
        const up = (q) => new V(q[0], typeof q[1] === 'string' ? +q[1] : g.terrain.heightAt(q[0], q[2]) + q[1], q[2]), L = g.city.life;
        if (!L.held) (L.held = true), Object.defineProperty(L, 'now', { get: () => clock, set() {}, configurable: true, enumerable: true }), (g.city.clock = () => clock * 1000);
        g.spy = { from: up(f), at: up(a) };
        await frames(3);
        await g.city.gather(f[0], f[2], g.city.quality.reach.near);
        g.spy = o.car ? null : { from: up(f), at: up(a) };
        if (o.car) g.startRoam({ carId: g.player.sim.spec.id, color: g.player.visual.color, at: { x: o.car[0], z: o.car[1], heading: o.car[2], y: o.car[3] } });
        L.jump(o.car ? o.car[0] : f[0], o.car ? o.car[1] : f[2]);
      }
      await frames(60);
      F.hold();
    }, [from, at, opt, CLOCK]);
    const got = PAGES.map(() => []);
    for (let r = 0; r < ROUNDS; r++) for (let k = 0; k < PAGES.length; k++) {
      const i = (k + r) % PAGES.length;
      got[i].push(await PAGES[i].page.evaluate(round, FRAMES));
    }
    // per pass the tenth least of all frames, × the share of the frames it is drawn in
    const cost = got.map((g) => {
      const lists = {};
      for (const x of g) for (const [l, v] of Object.entries(x.each)) (lists[l] ??= []).push(...v);
      const most = Math.max(1, ...Object.values(lists).map((v) => v.length));
      return Object.fromEntries(Object.entries(lists).map(([l, v]) => [l, (v.sort((a, b) => a - b)[Math.floor(v.length / 10)] * v.length) / most]));
    });
    const all = cost.map((c) => Object.values(c).reduce((a, v) => a + v, 0)), script = got.map((g) => g.map((x) => x.script).sort((a, b) => a - b)[g.length >> 1]);
    all.forEach((v, i) => (sum[i] += v));
    console.log(`${label.padEnd(14)} ${PAGES.map((p, i) => `${p.name} GPU ${all[i].toFixed(2)} ms, script ${script[i].toFixed(1)}`).join('  |  ')}`);
    for (const l of new Set(cost.flatMap((c) => Object.keys(c)))) {
      const v = cost.map((c) => c[l] || 0);
      if (E.LIST || Math.max(...v) - Math.min(...v) > 0.05) console.log(`    ${l.padEnd(34)} ${v.map((x) => x.toFixed(2).padStart(6)).join('  ')}`);
    }
  }
  console.log(`\nmean of ${VIEWS.length} places: ${PAGES.map((p, i) => `${p.name} ${(sum[i] / VIEWS.length).toFixed(2)} ms`).join(', ')}`);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
