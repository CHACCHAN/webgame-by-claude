// The GPU's validation errors (and page errors) over the paths that free models and show them again, on the host GPU:
// garage with several vehicles (one of them twice) → race in the car just shown → restart → another course → garage
// → rival race → back to the first course → attract. A check that starts a race directly misses these: on WebGPU a
// buffer destroyed with one clone of a model and used by the next freezes the picture (render/threeFixes.ts).
// Also reported: a race camera that is not with the car.
//   node tools/gpu-errors.cjs            exit code 1 when anything was reported
// Env: URL (http://localhost:4173/), WEBGPU=1 (Vulkan + WebGPU), QUERY (e.g. ?webgl=1), VEHICLES (comma list shown in the garage),
// SET (JSON merged into the stored settings, e.g. '{"upscale":true,"upscaleMode":"quality"}'),
// OUT (directory for three pictures: race, rival race, attract), CHROME, PW_MODULE,
// COURSE (the first course instead of the stored one; then a rival race is run there too, in the last vehicle against
// the course's legend, e.g. `COURSE=edwards VEHICLES=hayate,f15j,su47,f15j`: fighters, and one as the rival),
// PHONE=1 (a phone: 844×390 CSS px, touch, mobile, DPR 3 or DPR=<n>; with `SET='{"quality":"low"}'` the phones' default).
// Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`; /api is also aborted in the browser.
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const VEHICLES = (process.env.VEHICLES || 'hayate,r34,hayate,e231,nsr250r,roach,hayate').split(',');
const OUT = process.env.OUT;
const COURSE = process.env.COURSE;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan',
      ...(process.env.WEBGPU ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] : ['--enable-features=Vulkan'])],
  });
  const ctx = await browser.newContext(process.env.PHONE
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: +(process.env.DPR || 3) }
    : { viewport: { width: 1280, height: 720 } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage();
  let step = 'boot';
  const seen = {};
  require('./asset-errors.cjs')(page, (t) => { seen[`${step}: ${t}`] = 1; });
  // (not GPU errors: listed apart, never the exit code; the terrain workers' fallback runs on a loaded machine)
  const notes = {};
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    const t = `${step}: ${m.text().slice(0, 160).replace(/\s+/g, ' ')}`;
    // the aborted /api calls; the GL driver's performance notes (WebGL 2 backend on ANGLE/Vulkan)
    if (/net::ERR_FAILED|Failed to load resource|GL Driver Message \(OpenGL, Performance/.test(t)) return;
    const list = /\[terrain\] built on the main thread instead/.test(t) ? notes : seen;
    list[t] = (list[t] || 0) + 1;
  });
  page.on('pageerror', (e) => (seen[`${step}: PAGE ERROR ${e.message.slice(0, 200)}`] = 1));
  const settings = { quality: 'high', timeOfDay: 'night', masterVolume: 0, ...(COURSE ? { courseId: COURSE } : {}), ...JSON.parse(process.env.SET || '{}') };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto((process.env.URL || 'http://localhost:4173/') + (process.env.QUERY || ''));
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  // Direct engine calls leave React at the title. Keep its logo and menu
  // from covering the camera whose position and pictures we are checking.
  if (OUT) await page.addStyleTag({ content: '.overlay,.hud,.touch-controls {display:none!important}' });
  const backend = await page.evaluate(() => (window.__game.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2'));
  // (what the scene is drawn at: device pixels of the canvas against its CSS size)
  const drawn = await page.evaluate(() => {
    const c = window.__game.renderer.domElement;
    return `${c.width}×${c.height} for ${c.clientWidth}×${c.clientHeight} CSS px at DPR ${devicePixelRatio}`;
  });
  const run = async (name, fn, arg, wait = 2500) => {
    step = name;
    await page.evaluate(fn, arg);
    await page.waitForTimeout(wait);
  };
  // a race started: on the road once the countdown is over, however long the machine took (it waited a fixed 9 s,
  // which a loaded machine did not always reach), then as long as before after the green light
  const race = async (name, fn, arg) => {
    step = name;
    await page.evaluate(fn, arg);
    await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
    await page.waitForTimeout(5000);
  };
  const shot = async (name) => OUT && page.screenshot({ path: `${OUT}/${name}.jpg`, quality: 80, type: 'jpeg', timeout: 120000 });
  // the race camera is with the car (it once stayed at the garage while the car drove off: nothing errors then)
  const followed = async () => {
    const d = await page.evaluate(() => window.__game.camera.position.distanceTo(window.__game.player.sim.position));
    if (!(d < 40)) seen[`${step}: the camera is ${Math.round(d)} m from the car`] = 1;
  };
  const last = VEHICLES[VEHICLES.length - 1];
  for (const id of VEHICLES) await run(`garage ${id}`, (c) => window.__game.showGarage(c), id);
  await race(`race ${last}`, (c) => window.__game.startRace({ mode: 'time_attack', carId: c }), last);
  await followed();
  await shot('race');
  await race('restart', () => window.__game.restart(), null);
  await run('other course', () => window.__game.switchCourse('autobahn'), null, 30000);
  await run(`garage ${last} (other course)`, (c) => window.__game.showGarage(c), last);
  await race('rival race', () => window.__game.startRace({ mode: 'rival', carId: 'shiden', rivalLevel: 'legend' }), null);
  await followed();
  await shot('rival');
  await run('first course again', (c) => window.__game.switchCourse(c), COURSE || 'oboro-downhill', 30000);
  if (COURSE) {
    await race('rival race (first course)', (c) => window.__game.startRace({ mode: 'rival', carId: c, rivalLevel: 'legend' }), last);
    await followed();
    await shot('rival-first');
  }
  await run('attract', () => window.__game.startAttract(), null, 5000);
  await shot('attract');
  const lines = Object.entries(seen);
  console.log(`${backend}, drawn ${drawn}: ${lines.length} distinct errors / warnings`);
  for (const [t, c] of lines.slice(0, 30)) console.log(`${c}× ${t}`);
  for (const [t, c] of Object.entries(notes)) console.log(`(not counted) ${c}× ${t}`);
  await browser.close();
  process.exit(lines.length ? 1 : 0);
})().catch((e) => {
  console.error(String(e).slice(0, 400));
  process.exit(1);
});
