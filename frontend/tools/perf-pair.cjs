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
// LIST=1 (every pass), RUNNING=1 (let people and traffic move from CLOCK at each place).
// TOD may list several hours, e.g. night,dawn. COURSES='[["oboro-downhill",[300,1500]],["autobahn",[900]]]'
// measures those roads as well as VIEWS, if given. REPORT=<json file> saves each result as it comes in.
// SNAPS=<directory> saves the last frame at each place (STILL=1: with the game's clock and the grain held, so that two builds' pictures
// can be laid over each other: tools/picture-diff.py). GROUPS='walls=city-walls;people=town-people' says instead what those things
// cost in each build: every place once more without them (a regex over `<mesh name>|<material name>`; NAMES=1 lists both). PROFILE=60 says
// instead where the page's script goes, function by function, over so many frames a round (builds made with `--minify false`). CPU time is the median of all sampled frames.
// All pages must fit into the card's memory together (about 2 GB each at `ultra`): one build against itself came out equal
// within 0.1 ms, but 0.7 ms apart at one of three places while others had filled that memory. Measure a build against
// itself first, and take a difference for real only when it comes out the same way round with the builds changed over.
const { chromium, executablePath } = require('./browser.cjs');
const { instrument } = require('./perf-pass.cjs');
const fs = require('fs'), path = require('path');
const { plan, summary } = require('./perf-plan.cjs');

const E = process.env, W = +(E.W || 1920), H = +(E.H || 1080), ROUNDS = +(E.ROUNDS || 14), FRAMES = +(E.FRAMES || 12), CLOCK = +(E.CLOCK || 1798099792);
const CAR = E.CAR || 'r34';
let PAGES = (E.URL || '').split(',').filter(Boolean).map((t) => ({ name: t.slice(0, t.indexOf('@')), url: t.slice(t.indexOf('@') + 1), set: {} }));
if (E.VARIANTS) PAGES = PAGES.flatMap((p) => Object.entries(JSON.parse(E.VARIANTS)).map(([name, set]) => ({ name: PAGES.length > 1 ? `${p.name}/${name}` : name, url: p.url, set })));
if (PAGES.length < 2) {
  console.error('usage: URL=before@http://…,after@http://… VIEWS=@views.json node tools/perf-pair.cjs');
  process.exit(1);
}
const VIEWS = plan(E, E.VIEWS ? JSON.parse(E.VIEWS.startsWith('@') ? fs.readFileSync(E.VIEWS.slice(1), 'utf8') : E.VIEWS) : null);
const TOD = VIEWS[0].tod;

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
  return { each: P.each, script: F.ms };
}

/** in the page: how many of each `<mesh name>|<material name>` are to be seen */
function names1() {
  const n = {};
  window.__game.scene.traverseVisible((o) => {
    if (!(o.isMesh || o.isSprite) || !o.layers.mask) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, k = `${o.name || '-'}|${m?.name || m?.type}`;
    n[k] = (n[k] || 0) + 1;
  });
  return JSON.stringify(n);
}
/** in the page: leaves out what `re` names (null: nothing), says how many that are */
async function without(re) {
  const r = re && new RegExp(re);
  let n = 0;
  window.__game.scene.traverse((o) => {
    if (!(o.isMesh || o.isSprite)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, off = r && r.test(`${o.name || '-'}|${m?.name || m?.type}`);
    o.__mask ??= o.layers.mask;
    o.layers.mask = off ? 0 : o.__mask;
    if (off) n++;
  });
  window.__frames.go();
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  window.__frames.hold();
  return n;
}
/** where the page's script goes in `n` frames, added to what it took before (`p.took`: ms by function, alone and with all it calls) */
async function sampled(p, n) {
  if (!p.cdp) {
    p.cdp = await p.page.context().newCDPSession(p.page);
    await p.cdp.send('Profiler.enable');
    await p.cdp.send('Profiler.setSamplingInterval', { interval: 100 });
    p.took = { self: {}, total: {}, frames: 0 };
  }
  await p.cdp.send('Profiler.start');
  await p.page.evaluate(async (n) => {
    window.__frames.go();
    await new Promise((r) => { const go = () => (n-- ? requestAnimationFrame(go) : r()); go(); });
    window.__frames.hold();
  }, n);
  const { profile } = await p.cdp.send('Profiler.stop'), { self, total } = p.took;
  const by = new Map(profile.nodes.map((q) => [q.id, q])), up = new Map(profile.nodes.flatMap((q) => (q.children || []).map((c) => [c, q.id])));
  const name = (id) => by.get(id).callFrame.functionName || `(line ${by.get(id).callFrame.lineNumber})`;
  p.took.frames += n;
  profile.samples.forEach((id, i) => {
    const ms = profile.timeDeltas[i] / 1000, seen = new Set();
    self[name(id)] = (self[name(id)] || 0) + ms;
    for (let q = id; q !== undefined; q = up.get(q)) seen.add(name(q));
    for (const k of seen) total[k] = (total[k] || 0) + ms;
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--enable-webgpu-developer-features', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const enter = async (page, { course, tod }) => {
    await page.evaluate(async ([course, car, tod]) => {
      const g = window.__game;
      window.__frames.go();
      g.spy = null;
      await g.switchCourse(course);
      if (course === 'shinjuku') g.startRoam({ carId: car });
      else g.startRace({ mode: 'free', carId: car, timeOfDay: tod });
      g.applyTimeOfDay(tod);
    }, [course, CAR, tod]);
    await page.waitForFunction(() => ['roam', 'countdown', 'racing'].includes(window.__game.phase), null, { timeout: 180000 });
    await page.evaluate(() => {
      const g = window.__game;
      if (!g.renderer.backend.isWebGPUBackend) throw Error('WebGPU is required to measure passes');
      if (g.phase === 'countdown') g.countdownT = 1e6;
      window.__frames.hold();
    });
  };
  const open = async (p) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
    const page = (p.page = await ctx.newPage());
    const fail = (message) => {
      console.error(p.name, message.slice(0, 500));
      process.exitCode = 1;
    };
    page.on('pageerror', (e) => fail('PAGE ERROR ' + e.message));
    require('./asset-errors.cjs')(page, fail);
    page.on('console', (m) => {
      const t = m.text();
      if (/net::ERR_FAILED|Failed to load resource/.test(t)) return;
      if (m.type() === 'error' || /validation|invalid|pipeline creation failed|THREE\.(TSL|WebGPU|AttributeNode)|draw with an index count of 0/i.test(t)) fail(t);
    });
    await page.addInitScript(holdable);
    await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), { quality: E.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: TOD, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', controlsGuide: false, cornerGuide: false, showFps: false, ...p.set });
    await page.goto(`${p.url}${p.url.includes('?') ? '&' : '?'}gputime=1`);
    await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, canvas.cloud { display: none !important; }' });
    await enter(page, VIEWS[0]);
    await page.evaluate(instrument);
    // (its own gathering every eight frames would fall into other rounds)
    await page.evaluate(() => { window.__pass.on = false; });
  };
  // (one after the other: two towns built at once take the memory of three)
  for (const p of PAGES) await open(p);
  const results = [], names = PAGES.map((p) => p.name);
  let last = VIEWS[0];
  const inTurn = async (each) => {
    for (let r = 0; r < ROUNDS; r++) for (let k = 0; k < PAGES.length; k++) await each(PAGES[(k + r) % PAGES.length], (k + r) % PAGES.length);
  };
  const measured = async () => {
    const got = PAGES.map(() => []);
    await inTurn(async (p, i) => got[i].push(await p.page.evaluate(round, FRAMES)));
    return got.map(summary);
  };
  const costs = [], groups = (E.GROUPS || '').split(';').filter(Boolean).map((g) => [g.slice(0, g.indexOf('=')), g.slice(g.indexOf('=') + 1)]);
  for (const view of VIEWS) {
    const { course, tod, label, from, at, opt } = view;
    if (course !== last.course) for (const p of PAGES) await enter(p.page, view);
    for (const p of PAGES) await p.page.evaluate(async ([f, a, o, clock, running, hour]) => {
      const g = window.__game, F = window.__frames, V = g.camera.position.constructor, frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
      F.go();
      if (hour) g.applyTimeOfDay(hour);
      if (typeof f === 'number') g.spy = null, g.lookFrom([f, 0, 1.3], [f + 40, 0, 0.8]);
      else {
        const up = (q) => new V(q[0], typeof q[1] === 'string' ? +q[1] : g.terrain.heightAt(q[0], q[2]) + q[1], q[2]), L = g.city.life;
        if (running) {
          const start = performance.now();
          g.city.clock = () => clock * 1000 + performance.now() - start;
        } else if (!L.held) (L.held = true), Object.defineProperty(L, 'now', { get: () => clock, set() {}, configurable: true, enumerable: true }), (g.city.clock = () => clock * 1000);
        g.spy = { from: up(f), at: up(a) };
        await frames(3);
        await g.city.gather(f[0], f[2], g.city.quality.reach.near);
        g.spy = o.car ? null : { from: up(f), at: up(a) };
        if (o.car) g.startRoam({ carId: g.player.sim.spec.id, color: g.player.visual.color, at: { x: o.car[0], z: o.car[1], heading: o.car[2], y: o.car[3] } });
        L.jump(o.car ? o.car[0] : f[0], o.car ? o.car[1] : f[2]);
        if (running || g.city.finer) {
          await frames(40);
          for (const end = performance.now() + 15000; g.city.finer && !g.city.finer.lit(f[0], f[2], 150) && performance.now() < end;) await frames(5);
          if (g.city.finer && !g.city.finer.lit(f[0], f[2], 150)) throw Error('Town lighting did not finish');
        }
      }
      await frames(running && g.city ? 40 : 60);
      F.hold();
    }, [from, at, opt, CLOCK, E.RUNNING === '1', course === last.course && tod !== last.tod ? tod : null]);
    last = view;
    if (E.NAMES) for (const p of PAGES) console.log(label, p.name, await p.page.evaluate(names1));
    if (groups.length) {
      const full = await measured(), cost = (s, i, key) => [key(full[i], /^output/) - key(s, /^output/), key(full[i], /Shadow/) - key(s, /Shadow/), full[i].script[1] - s.script[1]];
      const passes = (s, which) => Object.entries(s.passes).reduce((a, [k, v]) => a + (which.test(k) ? v : 0), 0);
      console.log(`\n${label}: scene pass, shadow maps, script (ms) of ${names.join(' | ')}: ${full.map((s) => [passes(s, /^output/), passes(s, /Shadow/), s.script[1]].map((x) => x.toFixed(2)).join(' ')).join(' | ')}`);
      for (const [name, re] of groups) {
        const count = [];
        for (const p of PAGES) count.push(await p.page.evaluate(without, re));
        const took = (await measured()).map((s, i) => cost(s, i, passes));
        costs.push([name, took]);
        console.log(`  ${name.padEnd(14)} ${took.map((t, i) => `${t.map((x) => x.toFixed(2).padStart(6)).join(' ')} (${count[i]})`).join('  |  ')}`);
      }
      for (const p of PAGES) await p.page.evaluate(without, null);
      continue;
    }
    if (E.PROFILE) {
      await inTurn((p) => sampled(p, +E.PROFILE));
      continue;
    }
    const stats = await measured();
    for (const [i, p] of PAGES.entries()) {
      const counts = await p.page.evaluate(() => {
        const g = window.__game, r = g.renderer.info.render;
        if (g.city?.stream.stats.errors) throw Error(g.city.stream.stats.errors);
        return { draws: r.drawCalls, triangles: r.triangles, walkers: g.city?.people?.walkers.shown.length };
      });
      Object.assign(stats[i], counts);
      if (E.SNAPS) {
        const dir = path.join(E.SNAPS, String(i + 1) + '-' + p.name.replace(/[^a-z0-9_-]/gi, '_'));
        fs.mkdirSync(dir, { recursive: true });
        if (E.STILL) await p.page.evaluate(async () => {
          const g = window.__game;
          (g.timeScale = 1e-7), (g.time = 100), (g.lens.grain.value = 0);
          window.__frames.go();
          await new Promise((r) => { let n = 30; const go = () => (n-- ? requestAnimationFrame(go) : r()); go(); });
          window.__frames.hold();
        });
        await p.page.screenshot({ path: path.join(dir, label.replace(/[^a-z0-9_-]/gi, '_') + '.png') });
      }
    }
    results.push({ view, stats });
    if (E.REPORT) fs.writeFileSync(E.REPORT, JSON.stringify({ names, quality: E.QUALITY || 'ultra', width: W, height: H, rounds: ROUNDS, frames: FRAMES, clock: CLOCK, running: E.RUNNING === '1', results }, null, 1));
    console.log(`${label.padEnd(14)} ${names.map((n, i) => `${n} GPU ${stats[i].gpu.toFixed(2)} ms, script ${stats[i].script[1].toFixed(1)}`).join('  |  ')}`);
    for (const l of new Set(stats.flatMap((s) => Object.keys(s.passes)))) {
      const v = stats.map((s) => s.passes[l] || 0);
      if (E.LIST || Math.max(...v) - Math.min(...v) > 0.05) console.log(`    ${l.padEnd(34)} ${v.map((x) => x.toFixed(2).padStart(6)).join('  ')}`);
    }
  }
  if (costs.length) {
    console.log(`\nmean of ${VIEWS.length} places`);
    for (const [name] of groups) {
      const own = costs.filter((c) => c[0] === name);
      console.log(`  ${name.padEnd(14)} ${names.map((_, i) => [0, 1, 2].map((k) => (own.reduce((a, c) => a + c[1][i][k], 0) / own.length).toFixed(2).padStart(6)).join(' ')).join('  |  ')}`);
    }
    return browser.close();
  }
  if (E.PROFILE) {
    const per = (p, kind, k) => (p.took[kind][k] || 0) / p.took.frames, [a, b] = PAGES;
    for (const kind of ['self', 'total']) {
      console.log(`\n${kind}: ms a frame, ${a.name} | ${b.name}, the largest differences first`);
      const all = [...new Set([a, b].flatMap((p) => Object.keys(p.took[kind])))].map((k) => [k, per(a, kind, k), per(b, kind, k)]).sort((x, y) => Math.abs(y[2] - y[1]) - Math.abs(x[2] - x[1]));
      for (const [k, x, y] of all.slice(0, 40)) console.log(`  ${(y - x >= 0 ? '+' : '') + (y - x).toFixed(3)}  ${x.toFixed(3)} | ${y.toFixed(3)}  ${k}`);
    }
    return browser.close();
  }
  const mean = (i, f) => (results.reduce((s, r) => s + f(r.stats[i]), 0) / results.length).toFixed(2);
  console.log(`\nmean of ${VIEWS.length} places: ${names.map((n, i) => `${n} ${mean(i, (s) => s.gpu)} ms, script ${mean(i, (s) => s.script[1])}`).join(', ')}`);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
