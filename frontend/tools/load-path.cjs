// The actual game from first navigation to a moving title, an idle menu, a race in a second vehicle and a replay.
//   node tools/load-path.cjs [out.json]
// URLs: URL=http://127.0.0.1:4173/ (or before@http://…,after@http://…), CHROME, PW_MODULE, QUERY=?webgl=1
// Quality: QUALITY=ultra, COURSE, CAR=r34, TOD=dawn, SET='{"upscale":true}', W=1920 H=1080, IDLE=10 (seconds)
// OUT=<dir> writes photographs. ASSERT=1 also checks post shaders, motion pass gating and on-demand loading.
// BOOT=1 stops after the first animation frames of the title. No inference of display scan-out time.
// REPLAY=1 records a longer drive and samples every cinematic angle for a complete cycle, including the restart.
// API_PROXY=http://127.0.0.1:9 for both previews. No requests to the game's servers. No network data saved.
// ResourceTiming encodedBodySize = compressed response body, independent of header size and HTTP cache. Fresh
// browser context per run. On localhost most time goes to CPU/GPU prep. Not a simulation of a mobile connection.
const fs = require('node:fs');
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const { URL: urls = 'http://127.0.0.1:4173/', QUERY = '', W = 1920, H = 1080, QUALITY = 'ultra',
  COURSE = 'oboro-downhill', CAR = 'r34', TOD = 'dawn', SET = '{}', OUT, IDLE = 10, ASSERT, REPLAY, BOOT } = process.env;
const settings = { courseId: COURSE, timeOfDay: TOD, quality: QUALITY, masterVolume: 0, sfxVolume: 0, musicVolume: 0,
  showGhost: false, controlsGuide: false, cornerGuide: false, ...JSON.parse(SET) };

function init(options) {
  performance.setResourceTimingBufferSize(5000);
  localStorage.setItem('touge-settings', JSON.stringify({ state: options, version: 1 }));
  // Listen from the first loading event. The game's own clock starts long after navigation.
  let game;
  const phases = window.phases = [{ step: 'navigation', ms: 0 }];
  const shaders = window.shaders = [];
  const mark = (step) => phases.push({ step, ms: Math.round(performance.now()) });
  Object.defineProperty(window, '__game', {
    get() { return game; },
    set(g) {
      game = g;
      if (!g) return;
      mark('game');
      g.on((event) => {
        if (event.type === 'loading') mark(event.label);
        if (event.type === 'phase') mark(event.phase);
      });
      // Observe three r186 once per completed shader, including synchronous ones.
      // Do not retain a builder, a reference to its material, or the shader text.
      const nodes = g.renderer._nodes;
      const create = nodes?._createNodeBuilderState;
      if (create) nodes._createNodeBuilderState = function (builder) {
        const state = create.call(this, builder);
        shaders.push({
          ms: Math.round(performance.now()), step: phases.at(-1).step,
          material: builder.material?.name || builder.material?.type,
          nodes: builder.nodes?.size, fragment: builder.fragmentShader?.length,
        });
        return state;
      };
    },
    configurable: true,
  });
}

function snapshot() {
  const g = window.__game;
  const entries = performance.getEntriesByType('resource').filter((x) => x.name.startsWith(location.origin + '/'));
  const bytes = (re) => entries.reduce((total, x) => total + (re.test(x.name) ? x.encodedBodySize : 0), 0);
  const vehicles = /\/models\/(cars|bikes|trains|jets|tanks|roach)\/(?!parked\.glb)/;
  const traffic = /\/models\/traffic\//;
  let replay;
  if (g.phase === 'replay') {
    const car = g.replay.cars[0].visual.root.position;
    const ndc = car.clone().project(g.camera);
    replay = {
      shot: g.cinematic.shot, time: g.replay.t,
      range: g.camera.position.distanceTo(car),
      projectionError: Math.abs(g.replay.proj.s - g.track.project(car.x, car.y, car.z, -1).s),
      centre: ndc.toArray(),
    };
  }
  return {
    replay,
    ms: Math.round(performance.now()), phase: g.phase,
    backend: g.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2',
    bytes: bytes(/./), models: bytes(/\.glb/), vehicles: bytes(vehicles), traffic: bytes(traffic),
    trafficCount: entries.filter((x) => traffic.test(x.name) && x.encodedBodySize > 0).length,
    vehicleCount: entries.filter((x) => vehicles.test(x.name) && x.encodedBodySize > 0).length,
    memory: { ...g.renderer.info.memory }, motion: g.motionNow?.on, boxes: g.motionNow?.boxes,
    shaders: window.shaders.length, draws: { ...window.draws }, raceCompile: g.raceCompile,
  };
}

/** In-page observation of the actual replay, including cuts between the sampled photographs. */
function watchCameras() {
  const g = window.__game;
  const probe = window.replayCheck = { angles: {}, blocked: 0, lost: 0, maxBlocked: 0, maxError: 0, loop: false };
  let t = -1, blocked = 0;
  // Independent of the camera's corridor test, including all moving shots.
  const groundClear = (eye, car) => {
    const steps = Math.max(4, Math.ceil(Math.hypot(car.x - eye.x, car.z - eye.z) / 3));
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const ground = g.terrain.heightAt(eye.x + (car.x - eye.x) * t, eye.z + (car.z - eye.z) * t);
      if (ground > eye.y + (car.y + 0.7 - eye.y) * t - 0.25) return false;
    }
    return true;
  };
  const check = () => {
    if (g.phase !== 'replay') return;
    if (g.replay.t < t) {
      probe.loop = true;
      return;
    }
    const dt = t < 0 ? 0 : g.replay.t - t;
    t = g.replay.t;
    const shot = g.cinematic.shot;
    const car = g.replay.cars[0].visual.root.position, eye = g.camera.position;
    const ndc = car.clone().project(g.camera);
    const range = eye.distanceTo(car);
    const err = Math.abs(g.replay.proj.s - g.track.project(car.x, car.y, car.z, -1).s);
    if (!(err < 1 && range < 180 && Math.abs(ndc.x) < 1.03 && Math.abs(ndc.y) < 1.03 && Math.abs(ndc.z) < 1.01)) probe.lost++;
    probe.maxError = Math.max(probe.maxError, err);
    const a = probe.angles[shot] ??= { seconds: 0, nearest: 1e4, farthest: 0, frames: 0 };
    a.frames++;
    a.seconds += dt;
    a.nearest = Math.min(a.nearest, range);
    a.farthest = Math.max(a.farthest, range);
    if (!groundClear(eye, car)) {
      probe.blocked++;
      blocked += dt;
      probe.maxBlocked = Math.max(probe.maxBlocked, blocked);
    } else blocked = 0;
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

async function run(browser, label, url) {
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
  try {
    await ctx.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort());
    await ctx.addInitScript(init, settings);
    const page = await ctx.newPage();
    const errors = [];
    require('./asset-errors.cjs')(page, message => errors.push(message.slice(0, 240)));
    page.on('pageerror', (err) => errors.push(err.message.slice(0, 200)));
    page.on('console', (msg) => {
      const t = msg.text();
      if ((msg.type() === 'error' || /validation error|pipeline creation failed|shader error|CopyExternalImageToTexture/i.test(t)) &&
        !/net::ERR_FAILED|Failed to load resource/.test(t)) errors.push(t.slice(0, 240));
    });
    const result = { label, errors, stages: {} };
    const wait = (phase) => page.waitForFunction((p) => window.__game?.phase === p, phase, { timeout: 180000 });
    async function finish() {
      result.phases = await page.evaluate(() => window.phases.map((p, i, a) => ({ ...p, duration: a[i + 1]?.ms - p.ms || 0 })));
      result.shaders = await page.evaluate(() => window.shaders);
      const rtt = result.shaders.filter((s) => s.material === 'RTT');
      const late = rtt.filter((s) => s.step === 'attract');
      console.log(label, 'shaders', result.stages.boot.shaders, 'at boot,', result.shaders.length,
        'total,', rtt.length, 'RTT,', late.length, 'built during attract');
      if (ASSERT && (!result.stages.boot.shaders || (settings.quality !== 'low' && !rtt.length)))
        errors.push('shader observer did not see the expected builds');
      if (ASSERT && late.length) errors.push('post shaders built after loading ' + JSON.stringify(late));
      console.table(result.phases);
      if (errors.length) {
        console.error(label, errors.length, 'errors', errors.slice(0, 4));
        process.exitCode = 1;
      }
      return result;
    }
    async function take(name, seconds, expected) {
      await page.evaluate(() => { window.draws = {}; });
      await page.waitForTimeout(seconds * 1000);
      const data = result.stages[name] = await page.evaluate(snapshot);
      const on = expected && settings.quality !== 'low';
      if (ASSERT && (data.motion !== on || !!data.draws.motion !== on || !!data.draws['motion.tiles'] !== on))
        errors.push(name + ' expected motion ' + on + ', got ' + JSON.stringify(data.draws));
      if (ASSERT && data.replay && (data.replay.projectionError > 1 || data.replay.range > 180 || data.replay.centre.some((v) => !Number.isFinite(v) || Math.abs(v) > 1.03)))
        errors.push(name + ' lost the followed car ' + JSON.stringify(data.replay));
      console.log(label, name, data.phase, data.ms + 'ms', Math.round(data.vehicles / 1000) + 'kB vehicles', data.draws);
      if (OUT) {
        const dir = OUT + '/' + label;
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 95, type: 'jpeg' });
      }
      return data;
    }
    await page.goto(url + QUERY);
    await wait('attract');
    result.stages.boot = await page.evaluate(snapshot);
    if (BOOT === '1') {
      result.titleFrameMs = await page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round(performance.now()))))));
      console.log(label, result.stages.boot.backend, 'title frames after', result.titleFrameMs + 'ms');
      if (OUT) {
        const dir = OUT + '/' + label;
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: dir + '/boot.jpg', quality: 95, type: 'jpeg' });
      }
      return await finish();
    }
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls { display:none!important }' });
    await page.evaluate(() => {
      const backend = window.__game.renderer.backend;
      const begin = backend.beginRender.bind(backend);
      window.draws = {};
      backend.beginRender = (context) => {
        begin(context);
        const name = context.renderTarget?.texture?.name;
        if (name === 'motion' || name === 'motion.tiles' || !context.renderTarget)
          window.draws[name || 'frames'] = (window.draws[name || 'frames'] || 0) + 1;
      };
    });
    const title = await take('title', +IDLE, true);
    if (ASSERT && title.vehicleCount !== 1)
      errors.push('title loaded ' + title.vehicleCount + ' vehicles');
    const expectedTraffic = COURSE === 'autobahn' ? 9 :
      COURSE === 'kirifuri-lakeside' && ['high', 'ultra'].includes(settings.quality) ? 2 : 0;
    if (ASSERT && title.trafficCount !== expectedTraffic)
      errors.push('title loaded ' + title.trafficCount + ' traffic models, expected ' + expectedTraffic);
    await page.evaluate((id) => window.__game.showGarage(id), CAR);
    await wait('garage');
    await page.waitForFunction((id) => window.__game.garageCar?.spec.id === id, CAR, { timeout: 60000 });
    await take('garage', 0.8, false);
    await page.evaluate((carId) => {
      window.__game.autoDrive = true;
      window.__game.startRace({ mode: 'time_attack', carId });
    }, CAR);
    await wait('racing');
    await take('race', 6, false);
    if (REPLAY) await page.waitForFunction(() => window.__game.recorder.data().frames.length >= 648, null, { timeout: 180000 });
    await page.evaluate((carId) => {
      const g = window.__game;
      g.startReplay({ carId, ghost: g.recorder.data() });
    }, CAR);
    await wait('replay');
    if (REPLAY) await page.evaluate(watchCameras);
    await take('replay', 3, true);
    if (REPLAY) {
      for (let k = 1; k <= 3; k++) {
        await page.waitForFunction((shot) => (window.replayCheck.angles[shot]?.seconds ?? 0) > 0.6 || window.replayCheck.loop, k, { timeout: 90000 });
        await take('shot-' + k, 0.35, true);
      }
      await page.waitForFunction(() => window.replayCheck.loop, null, { timeout: 90000 });
      result.replay = await page.evaluate(() => window.replayCheck);
      console.log('cameras', JSON.stringify(result.replay));
      if (ASSERT && (result.replay.lost || result.replay.maxBlocked > 0.3 || Object.keys(result.replay.angles).length !== 4))
        errors.push('check the replay cameras');
    }
    await take('loop', REPLAY ? 0.6 : 6, true);
    return await finish();
  } finally { await ctx.close(); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan,WebGPU', '--enable-unsafe-webgpu'] });
  try {
    const data = [];
    for (const item of urls.split(',')) {
      const [label, url] = item.includes('@') ? item.split('@') : ['build', item];
      data.push(await run(browser, label, url));
      if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify({ settings, data }, null, 2));
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(String(e).slice(0, 400)); process.exitCode = 1; });
