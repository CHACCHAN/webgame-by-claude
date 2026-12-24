// What the instruments (ui/hud/meters) cost the main thread per frame, in a race on the GPU: every vehicle is driven by
// the autopilot three ways: as it is, without its cluster (the kind's chunk is refused, so nothing of it runs), and
// without the whole overlay on the screen. Out of Chrome's trace, in thread time (what the thread really worked:
// waiting for a busy machine is not in it): each animation-frame callback, and style, layout, paint and commit.
//   node tools/meters-cost.cjs [ids,…]
// Env: URL (http://127.0.0.1:4181/), LAYOUT (window = 1920×1080 | phone = 844×390 with touch), SECONDS (4 per case),
// ROUNDS (2), QUALITY (medium), TOD (night), COURSE (oboro-downhill; the fighters' is edwards), OUT (a JSON file),
// CSS (rules laid over the build's: tries a change of the layers without building it).
// Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview --port 4181`.
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('fs');

const JETS = ['f15j', 'f15c', 'su47'];
const IDS = (process.argv[2] || 'hayate,r34,ninjah2,e233,l0,type10,t14,f15j,roach').split(',');
const URL_ = process.env.URL || 'http://127.0.0.1:4181/';
const SECONDS = +(process.env.SECONDS || 4), ROUNDS = +(process.env.ROUNDS || 2);
const VIEW = process.env.LAYOUT === 'phone' ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1920, height: 1080 } };
/** the steps between a frame's callbacks and the compositor */
const PIPE = ['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'Commit'];

async function page(browser, course, cluster) {
  const ctx = await browser.newContext(VIEW), p = await ctx.newPage();
  await ctx.route((u) => u.pathname.startsWith('/api/') || (!cluster && /\/assets\/(cars|bikes|trains|tanks|jets|creatures)-/.test(u.pathname)), (r) => r.abort());
  await p.addInitScript((s) => {
    localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 }));
    // (a chunk that does not come makes the page load itself again, once a minute: main.tsx)
    sessionStorage.setItem('touge-reloaded', String(Date.now() + 1e9));
  }, {
    quality: process.env.QUALITY || 'medium', timeOfDay: process.env.TOD || 'night', courseId: course, masterVolume: 0, autoShift: true, showGhost: false, showFps: false, controlsGuide: false,
  });
  await p.goto(URL_);
  await p.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
  if (process.env.CSS) await p.addStyleTag({ content: process.env.CSS });
  return p;
}

async function race(p, id, cluster) {
  await p.evaluate((carId) => {
    const g = window.__game;
    window.__app.setState({ mode: 'time_attack', carId, paused: false, result: null });
    g.startRace({ mode: 'time_attack', carId });
    window.__app.setState({ screen: 'race' });
    g.autoDrive = true;
    g.countdownT = Math.min(g.countdownT, 0.2);
  }, id);
  await p.waitForFunction(([id, cluster]) => window.__game.phase === 'racing' && window.__game.currentConfig.carId === id && !!document.querySelector('.hud-br .mt-board') === cluster, [id, cluster], { timeout: 90000 });
  await p.waitForTimeout(2500);
}

/** A few seconds of the page's main thread. */
async function trace(browser, p, hidden) {
  await p.evaluate((h) => (document.querySelector('.overlay').style.display = h ? 'none' : ''), hidden);
  await p.waitForTimeout(300);
  const cdp = await browser.newBrowserCDPSession(), events = [];
  cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'toplevel', '__metadata'], excludedCategories: ['*'] } });
  await p.waitForTimeout(SECONDS * 1000);
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  await cdp.detach();
  await p.evaluate(() => (document.querySelector('.overlay').style.display = ''));
  // the picture's layers: what every frame's commit has to go through
  const layers = await p.evaluate(() => [...document.querySelectorAll('.overlay *')].filter((el) => /transform|opacity/.test(getComputedStyle(el).willChange)).length);
  return { events, layers };
}

const texts = new Map();
/** whose animation-frame callback stands at a place of the built code */
async function whose(p, d) {
  if (!d?.url) return 'other';
  if (!texts.has(d.url)) texts.set(d.url, (await p.evaluate((u) => fetch(u).then((r) => r.text()), d.url)).split('\n'));
  // (both are counted from 1)
  const code = (texts.get(d.url)[d.lineNumber - 1] ?? '').slice(d.columnNumber - 1, d.columnNumber + 700);
  if (process.env.SHOW) console.log(d.url.split('/').pop(), d.lineNumber, d.columnNumber, code.slice(0, 160));
  return /\.sweep=/.test(code) ? 'instruments' : /countdown>0/.test(code) ? 'hud' : `${d.functionName || '?'}@${d.url.split('/').pop()}:${d.columnNumber}`;
}

async function measure(p, { events, layers }) {
  const time = (e) => (e.tdur ?? e.dur) / 1000;
  const threads = {};
  for (const e of events) if (e.name === 'FireAnimationFrame') threads[`${e.pid}:${e.tid}`] = (threads[`${e.pid}:${e.tid}`] ?? 0) + 1;
  const main = Object.keys(threads).sort((a, b) => threads[b] - threads[a])[0];
  const own = events.filter((e) => e.ph === 'X' && `${e.pid}:${e.tid}` === main).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const calls = {}, count = {}, forced = {}, pipe = Object.fromEntries(PIPE.map((n) => [n, 0]));
  let until = 0, inFrame = 0, inPipe = 0, who = '', tasks = 0, styled = 0;
  for (const e of own) {
    if (e.name === 'FireAnimationFrame') inFrame = e.ts + e.dur;
    if (e.name === 'FunctionCall' && e.ts < inFrame && e.ts >= until) {
      until = e.ts + e.dur;
      who = await whose(p, e.args?.data);
      calls[who] = (calls[who] ?? 0) + time(e);
      count[who] = (count[who] ?? 0) + 1;
    }
    if (pipe[e.name] !== undefined) {
      if (e.name === 'UpdateLayoutTree') styled += e.args?.elementCount ?? 0;
      // (style and layout that a callback asked for in its own time are in that callback's; a step within a step once)
      if (e.ts < until) forced[`${who}: ${e.name}`] = (forced[`${who}: ${e.name}`] ?? 0) + time(e);
      else if (e.ts >= inPipe) (pipe[e.name] += time(e)), (inPipe = e.ts + e.dur);
    }
    if (/RunTask/.test(e.name)) tasks += time(e);
  }
  const frames = Math.max(...Object.values(count));
  const per = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +(v / frames).toFixed(4)]));
  return { frames, calls: per(calls), forced: per(forced), pipe: per(pipe), pipeAll: PIPE.reduce((s, n) => s + pipe[n], 0) / frames, tasks: tasks / frames, styled: styled / frames, layers };
}

(async () => {
  const args = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'];
  const all = [];
  // (both at once, each in a browser of its own: whatever else the machine does, it does to both)
  await Promise.all([true, false].map(async (cluster) => {
    const browser = await chromium.launch({ executablePath, headless: true, args });
    for (const [course, ids] of [[process.env.COURSE || 'oboro-downhill', IDS.filter((i) => !JETS.includes(i))], ['edwards', IDS.filter((i) => JETS.includes(i))]]) {
      if (!ids.length) continue;
      const p = await page(browser, course, cluster);
      for (let round = 0; round < ROUNDS; round++)
        for (const id of ids) {
          await race(p, id, cluster);
          all.push({ id, how: cluster ? 'with' : 'without', ...(await measure(p, await trace(browser, p, false))) });
          if (!cluster) all.push({ id, how: 'bare', ...(await measure(p, await trace(browser, p, true))) });
        }
      await p.context().close();
    }
    await browser.close();
  }));
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(all, null, 1));
  if (process.env.SHOW) console.log(JSON.stringify(all, null, 1));
  const mean = (id, how, f) => {
    const v = all.filter((a) => a.id === id && a.how === how).map(f);
    return v.reduce((s, x) => s + x, 0) / v.length;
  };
  const f = (x, w = 7) => x.toFixed(3).padStart(w);
  console.log(`ms of the main thread per frame (${process.env.LAYOUT === 'phone' ? '844×390, touch' : '1920×1080'}, ${all.reduce((s, a) => s + a.frames, 0)} frames)`);
  console.log(`${'vehicle'.padEnd(12)} cluster's JS | HUD's JS | style…commit: with, without cluster, without overlay | cluster in all | overlay in all`);
  for (const id of IDS) {
    const js = mean(id, 'with', (a) => a.calls.instruments ?? 0), hud = mean(id, 'with', (a) => a.calls.hud ?? 0);
    const [a, b, c] = ['with', 'without', 'bare'].map((h) => mean(id, h, (x) => x.pipeAll));
    console.log(`${id.padEnd(12)} ${f(js, 12)} | ${f(hud, 8)} | ${f(a)} ${f(b)} ${f(c)} | ${f(js + a - b)} | ${f(js + hud + a - c)}`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
