// Run against the offline production preview once per build. Same race station, gait,
// resolution, pose and lenses on both backends. Browser resources stay local.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const output = process.argv[2];
if (!output) throw Error('usage: node game.cjs <output directory>');

function place(view) {
  const g = window.__game, { visual, sim } = g.player, { rig } = visual;
  const V = g.camera.position.constructor;
  if (view === 'road') {
    g.update = () => {};
    g.autoDrive = false;
    // Start the creature's distance-driven gait at the same instant on both
    // graphics backends. Tick the countdown and the race with a fixed step.
    const step = Object.getPrototypeOf(g).update.bind(g);
    g.countdownT = .025;
    for (let i = 0; i < 3; i++) step(1 / 60);
    if (g.phase !== 'racing') throw Error(g.phase);
    // Clear the last substep and the previous camera's zoom. A wall-clock
    // remainder of 1/120 s moves the visual up to 15 cm at this speed.
    g.accumulator = 0;
    g.chase.mode = 'chase';
    g.chase.shakeT = 0;
    g.chase.impactShake = 0;
    g.camera.fov = g.chase.fovBase;
    g.camera.up.set(0, 1, 0);
    g.camera.updateProjectionMatrix();
    sim.resetOnTrack(2270, 0, 18);
    g.player.proj.index = -1;
    g.chase.reset();
    for (let i = 0; i < 12; i++) step(1 / 60);
  }
  visual.root.updateMatrixWorld(true);
  const matrix = rig.body.matrixWorld;
  if (view !== 'road') {
    const views = {
      back: [[0, 4.91, -6.8], [0, .5, -1.25], 46],
      leg: [[3.8, 1.21, -2.68], [1.03, .31, -2.01], 38],
      head: [[1.61, .98, 1.34], [0, .39, .25], 56],
      wings: [[1.68, 5.2, -6.3], [0, .74, -1.03], 37],
    };
    const [eye, target, lens] = views[view];
    const from = new V(...eye).applyMatrix4(matrix), at = new V(...target).applyMatrix4(matrix);
    g.spy = { from, at };
    g.camera.position.copy(from);
    g.camera.up.set(0, 1, 0).transformDirection(matrix);
    g.camera.lookAt(at);
    g.camera.fov = 360 / Math.PI * Math.atan(36 * 9 / (2 * 16 * lens));
    g.camera.updateProjectionMatrix();
    if (view === 'wings') rig.creature.poseWings(1, .17);
  }
  const bones = [], groups = [], foot = new V();
  rig.root.traverse(o => {
    if (o.isBone) bones.push(o.name);
    if (o.name === 'leg_L1_tarsus2') foot.setFromMatrixPosition(o.matrixWorld);
    if (o.isSkinnedMesh && Array.isArray(o.material) && o.material[0].name === 'roach_body') {
      groups.push(...o.geometry.groups.map(g => g.count / 3));
    }
  });
  return {
    model: rig.fromModel, boneCount: bones.length, groups, s: g.player.proj.s,
    fov: g.camera.fov, from: g.camera.position.toArray(), rotation: g.camera.quaternion.toArray(),
    root: new V().setFromMatrixPosition(matrix).toArray(), foot: foot.toArray(),
  };
}

async function capture(browser, backend) {
  const dir = path.join(output, backend);
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: {width: 1280, height: 720}, deviceScaleFactor: 1 });
  try {
    const errors = [];
    const fail = msg => errors.push(String(msg).replace(/\s+/g, ' ').slice(0, 220));
    let loaded = false;
    page.on('response', r => {
      if (r.ok() && new URL(r.url()).pathname.endsWith('/models/roach/roach.glb')) loaded = true;
    });
    await page.route(u => /^\/(api|app|tts)\//.test(u.pathname), r => r.abort());
    page.on('pageerror', fail);
    page.on('console', m => {
      if (!['error', 'warning'].includes(m.type())) return;
      if (/net::ERR_FAILED|Failed to load resource|GL Driver Message \(OpenGL, Performance/.test(m.text())) return;
      if (/\[terrain\] built on the main thread instead/.test(m.text())) console.log(m.text().slice(0, 130));
      else fail(m.text());
    });
    require(path.join(root, 'tools/asset-errors.cjs'))(page, fail);
    await page.addInitScript(() => localStorage.setItem('touge-settings', JSON.stringify({ state: {
      quality: 'high', timeOfDay: 'dawn', masterVolume: 0, courseId: 'kirifuri-lakeside',
      controlsGuide: false, cornerGuide: false, showFps: false, uiMotion: false,
    }, version: 1 })));
    await page.goto((process.env.URL || 'http://127.0.0.1:4173/') + (backend === 'webgl2' ? '?webgl=1' : ''));
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, {timeout: 240000});
    await page.addStyleTag({content: 'body * { visibility:hidden !important } canvas { visibility:visible !important }'});
    const renderer = await page.evaluate(async () => {
      const r = window.__game.renderer, c = r.domElement;
      let device;
      if (r.backend.isWebGPUBackend) {
        const adapter = await navigator.gpu.requestAdapter();
        device = [adapter?.info?.vendor, adapter?.info?.architecture, adapter?.info?.description].join(' ');
      } else {
        const gl = r.backend.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
        device = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL || gl.RENDERER);
      }
      return { name: r.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', device, size: [c.width, c.height] };
    });
    console.log(renderer);
    assert.equal(renderer.name, backend);
    assert.deepEqual(renderer.size, [1280, 720]);
    assert(!/swiftshader|llvmpipe/i.test(renderer.device), 'software fallback');
    await page.evaluate(() => {
      const g = window.__game;
      const live = g.update.bind(g);
      g.update = dt => {
        if (g.phase !== 'countdown' && g.phase !== 'racing') live(dt);
      };
      g.startRace({mode: 'time_attack', carId: 'roach'});
    });
    await page.waitForFunction(() => {
      const g = window.__game;
      return g.player?.sim.spec.id === 'roach' && g.phase === 'countdown';
    }, null, {timeout: 180000});
    assert(loaded, 'Missing delivery GLB');
    const states = {};
    for (const view of ['road', 'back', 'leg', 'head', 'wings']) {
      const state = await page.evaluate(place, view);
      states[view] = state;
      console.log(backend, view, JSON.stringify(state));
      assert(state.model && state.boneCount >= 61);
      assert(state.groups.length === 2 && state.groups.every(x => x > 100), 'Missing eye material');
      await page.evaluate(async () => {
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
      });
      await page.screenshot({ path: path.join(dir, view + '.png') });
    }
    fs.writeFileSync(path.join(dir, 'poses.json'), JSON.stringify({renderer, states, errors}, null, 2));
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath, headless: true, args: [
    '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
  ]});
  try {
    for (const backend of process.argv.length > 3 ? process.argv.slice(3) : ['webgpu', 'webgl2'])
      await capture(browser, backend);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
