// Verify the actual train bodies from the shipped GLBs on the starting grid,
// backing off it, in a replay of that run, and as the replay loops.
//   node tools/train-poses.cjs /tmp/trains
// QUERY=?webgl=1 forces WebGL 2. TRAINS=e231,e5,l0 changes the selection.
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('node:fs');
const path = require('node:path');

const out = process.argv[2];
const ids = (process.env.TRAINS || 'e231,e5,l0').split(',');
const frames = (p, count) => p.evaluate(async n => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, count);

// Freeze the live update, leaving the renderer and all presentation passes on.
// Deliver the normal brake input at 60 Hz, then use the actual recording.
function testRun(mode) {
  const g = window.__game, t = g.track, V = g.camera.position.constructor;
  const dt = 1 / 60;
  const step = Object.getPrototypeOf(g).update.bind(g);
  g.setPaused(false);
  g.update = () => {};
  const fwd = t.getFwd(50);
  const replay = mode !== 'race';
  if (mode === 'replay') {
    const ghost = g.recorder.data();
    if (ghost.frames.length < 12) throw Error('Recording too short');
    g.startReplay({ carId: g.player.sim.spec.id, ghost });
    step(0);
  }
  if (!replay) {
    g.autoDrive = false;
    for (let i = 0; i < 15; i++) step(dt);
  }
  const visual = replay ? g.replay.cars[0].visual : g.player.visual;
  const cars = visual.rig.train.cars, start = visual.root.position.clone();
  let minFacing = 1, minGap = Infinity, maxGap = -Infinity, n = 0;
  const ahead = new V(), here = new V(), previous = new V();
  function inspect() {
    visual.root.updateMatrixWorld(true);
    for (let j = 0; j < cars.length; j++) {
      const m = cars[j].matrixWorld;
      minFacing = Math.min(minFacing, ahead.setFromMatrixColumn(m, 2).normalize().dot(fwd));
      here.setFromMatrixPosition(m);
      if (j) {
        const gap = previous.sub(here).dot(fwd);
        minGap = Math.min(minGap, gap);
        maxGap = Math.max(maxGap, gap);
      }
      previous.copy(here);
    }
    n++;
  }
  function photograph() {
    const mid = new V().setFromMatrixPosition(cars[1].matrixWorld).add(new V(0, 1.5, 0));
    const side = t.getRight(50);
    const from = mid.clone().addScaledVector(side, -54).addScaledVector(fwd, 6).add(new V(0, 6, 0));
    g.spy = { from, at: mid };
    step(0);
    // Use one lens for all phases.
    g.camera.fov = 52;
    g.camera.updateProjectionMatrix();
  }
  if (mode === 'loop') {
    while (g.replay.t > 0) {
      if (n > 300) throw Error('Replay did not loop');
      step(dt);
      inspect();
    }
  } else if (replay) {
    while (g.replay.t < g.replay.duration && n < 2400) {
      step(dt);
      inspect();
    }
  } else {
    g.input.keys.add('KeyS');
    try {
      while (n < 1800 && visual.root.position.distanceTo(start) < 24) {
        step(dt);
        inspect();
      }
    } finally {
      g.input.keys.delete('KeyS');
    }
  }
  const retreat = start.sub(visual.root.position).dot(fwd);
  photograph();
  return { n, minFacing, minGap, maxGap, retreat, mode, phase: g.phase };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: +(process.env.W || 1920), height: +(process.env.H || 1080) } });
    await page.route(url => url.pathname.startsWith('/api/'), r => r.abort());
    const fail = t => { process.exitCode = 1; console.error(t.slice(0, 260)); };
    require('./asset-errors.cjs')(page, fail);
    page.on('pageerror', e => fail(e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource/.test(m.text())) fail(m.text());
    });
    await page.addInitScript(state => localStorage.setItem('touge-settings', JSON.stringify({ state, version: 1 })), {
      quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: 'dawn',
      courseId: 'edwards', masterVolume: 0, sfxVolume: 0, musicVolume: 0, autoShift: true,
    });
    await page.goto((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains { display: none !important; }' });
    console.log(await page.evaluate(() => window.__game.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2'));
    for (const carId of ids) {
      await page.evaluate(carId => {
        const g = window.__game;
        delete g.update;
        g.setPaused(false);
        g.spy = null;
        g.startRace({ mode: 'time_attack', carId });
        g.countdownT = 0.01;
      }, carId);
      await page.waitForFunction(id => window.__game?.phase === 'racing' && window.__game.player.sim.spec.id === id, carId, { timeout: 180000 });
      for (const mode of ['race', 'replay', 'loop']) {
        const m = await page.evaluate(testRun, mode);
        console.log(carId, JSON.stringify(m));
        if (!(m.n && m.minFacing > 0.99 && m.minGap > 10 && m.maxGap < 32 && (mode === 'loop' || m.retreat > 20))) fail(carId + ' ' + mode);
        await frames(page, 20);
        await page.screenshot({ path: path.join(out, carId + '-' + mode + '.jpg'), quality: 95, type: 'jpeg' });
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(String(e).slice(0, 480));
  process.exitCode = 1;
});
