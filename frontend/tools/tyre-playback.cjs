// Replay the recorded contacts. Include a handbrake slide, a short
// respawn, a pause, the hold at the end and a loop. No public backend.
// node tools/tyre-playback.cjs /tmp/wheels [QUERY=?webgl=1 in the environment]
const { chromium, executablePath } = require('./browser.cjs');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs');
const { W = 1440, H = 810, QUALITY = 'ultra', COURSE = 'oboro-downhill', CAR = 'r34', TOD = 'rain,dawn',
  URL = 'http://127.0.0.1:4173/', QUERY = '' } = process.env;
const dest = process.argv[2];

function drive(action) {
  const g = window.__game, dt = 1 / 60;
  const V = g.camera.position.constructor;
  const step = Object.getPrototypeOf(g).update.bind(g);
  const stats = () => ({
    time: g.replay ? g.replay.t : g.raceClock(),
    alpha: Math.round(g.smoke.alpha.reduce((a, b) => a + b, 0) * 10000),
    puffs: g.smoke.alpha.filter(x => x > 0).length,
    marks: g.skids.used,
    finite: g.smoke.pos.every(Number.isFinite) && g.smoke.alpha.every(Number.isFinite),
  });
  const behind = visual => {
    const from = new V(-1.1, 1.75, -8.4).applyQuaternion(visual.root.quaternion).add(visual.root.position);
    g.spy = { from, at: visual.root.position.clone().add(new V(0, -0.64, 0)) };
    step(0);
    g.camera.fov = 43;
    g.camera.updateProjectionMatrix();
  };
  if (action === 'race') {
    g.update = () => {};
    g.lens.grain.value = 0;
    g.setPaused(false);
    g.autoDrive = false;
    const { sim, visual, proj } = g.player;
    const s = g.track.startS + 22;
    sim.resetOnTrack(s, -1.2, 32);
    proj.index = -1;
    g.chase.reset();
    g.raceStartTime = g.simTime;
    g.recorder.reset();
    g.rivalRecorder.reset();
    g.smoke.clear();
    g.skids.clear();
    for (let i = 0; i < 75; i++) step(dt);
    behind(visual);
    return stats();
  }
  if (action === 'slide') {
    g.spy = null;
    g.input.keys.add('Space');
    try {
      const { sim } = g.player;
      for (let i = 0; i < 34; i++) {
        // A bike's rear brake and the aircraft's wheel brakes cannot lock.
        // A lateral impact still slides the tyres. Let the solver recover.
        if (i === 11 && (sim.spec.bike || sim.spec.jet)) {
          sim.body.setLinvel(sim.velocity.clone().addScaledVector(sim.right, 8.5), true);
        }
        step(dt);
      }
    } finally {
      g.input.keys.delete('Space');
    }
    behind(g.player.visual);
    return stats();
  }
  if (action === 'control' || action === 'marks' || action === 'asphalt') {
    g.smoke.points.visible = false;
    g.skids.mesh.visible = action === 'marks';
    return stats();
  }
  g.smoke.points.visible = true;
  g.skids.mesh.visible = true;
  g.spy = null;
  if (action === 'replay') {
    const carId = g.player.sim.spec.id;
    for (let i = 0; i < 15; i++) step(dt);
    g.respawn(g.player);
    for (let i = 0; i < 75; i++) step(dt);
    const ghost = g.recorder.data();
    if (g.rival && !g.rivalRecorder.data().tyres) throw Error('No opponent contact samples');
    if (!ghost.tyres) throw Error('No contact samples');
    g.startReplay({ carId, ghost, rivalGhost: g.rival ? g.rivalRecorder.data() : undefined,
      rivalCarId: g.rival?.sim.spec.id });
    for (let i = 0; i < 75; i++) step(dt);
    behind(g.replay.cars[0].visual);
    return stats();
  }
  if (action === 'replay-slide') {
    for (let i = 0; i < 34; i++) step(dt);
    behind(g.replay.cars[0].visual);
    return stats();
  }
  if (action === 'freeze') {
    g.setPaused(true);
    const before = stats();
    for (let i = 0; i < 16; i++) step(dt);
    g.setPaused(false);
    if (JSON.stringify(before) !== JSON.stringify(stats())) throw Error('Pause advanced the spray');
    return before;
  }
  if (action === 'loop') {
    let n = 0, longest = 0;
    do {
      if (++n > 360) throw Error('No loop');
      step(dt);
      const { positions, trace, used, mesh } = g.skids;
      for (let i = 0; i < used; i++) {
        const j = mesh.geometry.index.getX(mesh.geometry.drawRange.start + 6 * i) * 3;
        if (!(trace[j / 3 * 4 + 3] > 0)) throw Error('Empty track segment');
        longest = Math.max(longest, Math.hypot(positions[j] - positions[j + 6],
          positions[j + 1] - positions[j + 7], positions[j + 2] - positions[j + 8]));
      }
    } while (g.replay.t > 0);
    return { ...stats(), longest };
  }
}

(async () => {
  fs.mkdirSync(dest, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--enable-unsafe-webgpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: +W, height: +H } });
    await page.route(u => u.pathname.startsWith('/api/'), route => route.abort());
    const fail = t => { process.exitCode = 1; console.error(t.slice(0, 300)); };
    require('./asset-errors.cjs')(page, fail);
    page.on('pageerror', e => fail(e.message));
    page.on('console', m => {
      if ((m.type() === 'error' || /validation error|pipeline creation failed|shader error/i.test(m.text())) &&
        !/ERR_FAILED|Failed to load resource/.test(m.text())) fail(m.text());
    });
    await page.addInitScript(settings => localStorage.setItem('touge-settings', JSON.stringify({ state: settings, version: 1 })),
      { quality: QUALITY, timeOfDay: TOD.split(',')[0], masterVolume: 0, courseId: COURSE, autoShift: true });
    await page.goto(URL + QUERY);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    console.log(await page.evaluate(() => window.__game.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'));
    await page.addStyleTag({ content: '.overlay,.hud,.grains,.touch-controls{display:none!important;}' });
    for (const tod of TOD.split(',')) {
      await page.evaluate(({ carId, tod, rival }) => {
        const g = window.__game;
        delete g.update;
        g.setPaused(false);
        g.applyTimeOfDay(tod);
        g.startRace({ mode: rival ? 'rival' : 'time_attack', carId, rivalLevel: 'ace' });
        g.countdownT = 0.01;
      }, { carId: CAR, tod, rival: process.env.RIVAL === '1' });
      await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
      let tracks;
      for (const step of ['race', 'slide', 'replay', 'control', 'replay-slide', 'marks', 'asphalt', 'freeze', 'loop']) {
        const state = await page.evaluate(drive, step);
        console.log(tod, step, JSON.stringify(state));
        if (!state.finite || step.endsWith('slide') && !(state.puffs && state.marks) ||
            step === 'replay' && tod === 'rain' && state.puffs < 10 ||
            step === 'loop' && (state.puffs || state.marks || state.longest >= 2)) fail(tod + ' ' + step);
        if (step === 'freeze' || step === 'loop') continue;
        await page.evaluate(async () => { for (let n = 0; n < 15; n++) await new Promise(requestAnimationFrame); });
        const file = path.join(dest, tod + '-' + step);
        if (step === 'marks' || step === 'asphalt') {
          const png = await page.screenshot({ path: file + '.png', type: 'png' });
          const rgb = await sharp(png).removeAlpha().raw().toBuffer();
          if (step === 'marks') tracks = rgb;
          else {
            let dimmer = 0, brighter = 0;
            for (let i = 0; i < tracks.length; i += 3) {
              const delta = rgb[i] - tracks[i] + rgb[i + 1] - tracks[i + 1] + rgb[i + 2] - tracks[i + 2];
              if (delta >= 18) dimmer++;
              if (delta <= -18) brighter++;
            }
            console.log(tod, 'painted pixels', { dimmer, brighter });
            if (tod === 'dawn' && (dimmer < 0.001 * W * H || brighter > 0.1 * dimmer)) fail('Missing or glowing tyre tracks');
          }
        } else await page.screenshot({ path: file + '.jpg', type: 'jpeg', quality: 96 });
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
