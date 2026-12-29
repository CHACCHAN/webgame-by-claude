// The same scenes standing still in two builds, for changes that must not be seen: garage, start grid with a rival, three places of the
// road, the vending machine. The clock and the grain are held, so where nothing has changed the pictures are the same to the last
// value; a hair's difference is a finding (only exhaust smoke is thrown by chance). Then: python3 -I tools/picture-diff.py <OUT>
//   OUT=<dir> node tools/still-pair.cjs        (builds: URL=before@http://127.0.0.1:4174/,after@http://127.0.0.1:4173/)
// Env: QUERY (?webgl=1), QUALITY (high), SET (settings, JSON), COURSE (oboro-downhill), CARS (r34,nsr250r,type10), TODS (night,dawn,rain),
// W / H (1280×720). The town: `SNAPS=<dir> STILL=1 VIEWS=@… node tools/perf-pair.cjs`.
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('fs');
const E = process.env, OUT = E.OUT, CARS = (E.CARS || 'r34,nsr250r,type10').split(','), TODS = (E.TODS || 'night,dawn,rain').split(','), COURSE = E.COURSE || 'oboro-downhill';
const BUILDS = (E.URL || 'before@http://127.0.0.1:4174/,after@http://127.0.0.1:4173/').split(',').map((t, i) => [`${i + 1}-${t.slice(0, t.indexOf('@'))}`, t.slice(t.indexOf('@') + 1)]);
if (!OUT) (console.error('usage: OUT=<dir> node tools/still-pair.cjs'), process.exit(1));
// [name, the camera's place and what it looks at, both [metres along the road, to its side, up]]; without them the game's own camera
const VIEWS = [['chase'], ['ahead', [70, 3, 1.4], [40, 0, 0.8]], ['beside', [48, 6, 1.2], [62, 0, 0.5]], ['far', [260, 1.5, 1.4], [320, 0, 1]]];

async function shoot([dir, url]) {
  fs.mkdirSync(`${OUT}/${dir}`, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const ctx = await browser.newContext({ viewport: { width: +(E.W || 1280), height: +(E.H || 720) } });
  await ctx.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage(), said = new Set();
  page.on('console', (m) => {
    const t = m.text();
    if (['error', 'warning'].includes(m.type()) && !/ERR_FAILED|Failed to load|GL Driver Message|ghost unavail/.test(t) && !said.has(t)) said.add(t), console.log(dir, t.slice(0, 300));
  });
  page.on('pageerror', (e) => console.log(dir, 'PAGE ERROR', String(e).slice(0, 300)));
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), { quality: E.QUALITY || 'high', resolutionScale: 1, timeOfDay: TODS[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: COURSE, controlsGuide: false, cornerGuide: false, showFps: false, uiMotion: false, ...(E.SET ? JSON.parse(E.SET) : {}) });
  await page.goto(`${url}${E.QUERY || ''}`);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '#root > * :not(canvas):not(:has(canvas)) { visibility: hidden !important }' });
  const snap = async (name) => {
    await page.evaluate(async () => {
      const g = window.__game;
      (g.timeScale = 1e-7), (g.time = 100), (g.lens.grain.value = 0);
      for (let i = 0; i < 40; i++) await new Promise(requestAnimationFrame);
    });
    await page.screenshot({ path: `${OUT}/${dir}/${name}.png` });
  };
  for (const car of CARS) {
    await page.evaluate(async (c) => {
      const g = window.__game;
      g.timeScale = 1;
      await g.switchCourse(g.course?.id ?? 'oboro-downhill');
      g.showGarage(c);
      for (let i = 0; i < 300 && (g.garagePending || g.garageCar?.spec?.id !== c); i++) await new Promise((r) => setTimeout(r, 100));
      g.garageOrbit = { yaw: 0.6, pitch: 0.12, dist: 6 * g.garageScale };
    }, car);
    // (the garage's camera glides to its place)
    await page.evaluate(async () => {
      const { camera } = window.__game;
      let at = camera.position.clone();
      for (let still = 0, i = 0; still < 20 && i < 900; i++) {
        await new Promise(requestAnimationFrame);
        still = camera.position.distanceTo(at) < 1e-5 ? still + 1 : 0;
        at = camera.position.clone();
      }
    });
    await page.waitForTimeout(500);
    for (const t of TODS) {
      await page.evaluate((t) => ((window.__game.timeScale = 1), window.__game.applyTimeOfDay(t)), t);
      await page.waitForTimeout(700);
      await snap(`garage-${car}_${t}`);
    }
  }
  await page.evaluate(async ([c, tod]) => {
    const g = window.__game;
    g.timeScale = 1;
    await g.switchCourse(c);
    g.startRace({ mode: 'rival', carId: 'r34', rivalLevel: 'rookie', timeOfDay: tod });
    for (let i = 0; i < 300 && !['countdown', 'racing'].includes(g.phase); i++) await new Promise((r) => setTimeout(r, 50));
    g.timeScale = 0.3;
    await new Promise((r) => setTimeout(r, 4500));
    g.timeScale = 1e-7;
    for (let i = 0; i < 60; i++) await new Promise(requestAnimationFrame);
  }, [COURSE, TODS[0]]);
  const lens = () => ((window.__game.camera.fov = 52), window.__game.camera.updateProjectionMatrix());
  for (const t of TODS) {
    await page.evaluate((t) => window.__game.applyTimeOfDay(t), t);
    await page.waitForTimeout(500);
    for (const [name, from, at] of VIEWS) {
      await page.evaluate(([from, at]) => (from ? window.__game.lookFrom(from, at) : window.__game.lookFrom(null)), [from, at]);
      await page.evaluate(lens);
      await snap(`${name}_${t}`);
    }
    const lit = await page.evaluate(() => {
      const g = window.__game, { position: p, intensity } = g.lights.vending;
      if (intensity > 0) g.spy = { from: p.clone().add({ x: 5, y: 1, z: 4 }), at: p.clone() };
      return intensity > 0;
    });
    if (lit) await page.evaluate(lens), await snap(`vending_${t}`);
    await page.evaluate(() => ((window.__game.spy = null), window.__game.lookFrom(null)));
  }
  console.log(dir, 'done');
  await browser.close();
}
Promise.all(BUILDS.map(shoot)).catch((e) => (console.error(e), process.exit(1)));
