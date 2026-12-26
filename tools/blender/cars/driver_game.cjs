// node driver_game.cjs <proof-folder> [car ...]
// Look at one batch of delivery GLBs on the road, with API calls disabled.
// The folder holds <id>.glb before or after the change. Run under tools/gate/run.sh gpu.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../frontend');
const lib = require('node:module').createRequire(path.join(root, 'package.json'));
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const lamps = { r34: [.55, .79, -2.16], s15: [.54, .785, -2.08], raijin: [.58, .79, -2.08], supra: [.45, .80, -2.16] };

async function run(out, ...cars) {
  if (!cars.length) cars = ['r34', 's15', 'raijin', 'supra', 'su7', 'shiden', 'hayate', 'cybertruck', 'u9'];
  out = path.resolve(out);
  const glbs = new Map(cars.map(id => ['/models/cars/' + id + '.glb', fs.realpathSync(path.join(out, id + '.glb'))]));
  process.env.API_PROXY = 'http://127.0.0.1:9';
  const { createServer } = await import(lib.resolve('vite'));
  const server = await createServer({
    root, cacheDir: path.join(out, 'vite-cache'), logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null,
      fs: { allow: [root, fs.realpathSync(path.join(root, 'node_modules'))] } },
  });
  let browser;
  const fail = message => { console.error(String(message).slice(0, 300)); process.exitCode = 1; };
  try {
    await server.listen();
    browser = await chromium.launch({ executablePath, headless: true, args: [
      '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
    ] });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const loaded = new Set();
    await page.route(u => /^\/(api|app|tts)\//.test(u.pathname), r => r.abort());
    await page.route(u => glbs.has(u.pathname), async r => {
      const key = new URL(r.request().url()).pathname;
      await r.fulfill({ path: glbs.get(key), contentType: 'model/gltf-binary' });
      loaded.add(key);
    });
    require(path.join(root, 'tools/asset-errors.cjs'))(page, fail);
    page.on('pageerror', fail);
    page.on('console', m => {
      if (/validation error|invalid (shader|pipeline)|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(m.text())) fail(m.text());
    });
    await page.addInitScript(() => localStorage.setItem('touge-settings', JSON.stringify({ state: {
      quality: 'ultra', resolutionScale: 1, timeOfDay: 'dawn', masterVolume: 0, musicVolume: 0,
      sfxVolume: 0, courseId: 'kirifuri-lakeside', controlsGuide: false, cornerGuide: false, showFps: false,
    }, version: 1 })));
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay,.hud,.touch-controls,.grains,.fs-toggle{display:none!important}' });
    for (const tod of ['dawn', 'night']) {
      for (const id of cars) {
        if (tod === 'night' && id !== 'su7' && !lamps[id]) continue;
        await page.evaluate(([car, light]) => {
          const g = window.__game;
          g.spy = null;
          if (light !== g.timeOfDay) g.applyTimeOfDay(light);
          g.startRace({ mode: 'time_attack', carId: car });
        }, [id, tod]);
        await page.waitForFunction(car => {
          const g = window.__game;
          if (g.player?.sim.spec.id !== car) return false;
          g.countdownT = Math.min(g.countdownT, .015);
          return g.phase === 'racing';
        }, id, { timeout: 180000 });
        if (!loaded.has('/models/cars/' + id + '.glb')) throw Error('missing delivery file ' + id);
        console.log(tod, id, await page.evaluate(s => {
          const g = window.__game;
          g.setPaused(true);
          g.player.sim.resetOnTrack(s, 0);
          g.player.proj.index = -1;
          g.chase.reset();
          g.setPaused(false);
          for (let i = 0; i < 45; i++) g.update(1 / 60);
          g.setPaused(true);
          g.update(1 / 60);
          if (!g.player.visual.rig.driver?.visible) throw Error('no seated driver');
          return g.renderer.backend.constructor.name;
        }, tod === 'night' ? 2360 : 2270));
        const views = [];
        if (tod === 'dawn' || ['su7', 'r34'].includes(id)) {
          views.push(['near', [0, 1.32, 3], [0, 1.04, 0]]);
          if (['su7', 'r34'].includes(id)) views.push(['far', [0, 1.32, 6], [0, 1.04, 0]]);
        }
        if (lamps[id]) {
          const [x, y, z] = lamps[id];
          views.push(['tail', [x + .45, y + .24, z - 1.2], [x, y, z]],
                     ['rear34', [2.7, 1.3, -4.3], [0, .6, -.35]]);
        }
        for (const [label, eye, at] of views) {
          await page.evaluate(async ([eye, at]) => {
            const g = window.__game, v = g.player.visual.root;
            const world = p => new g.camera.position.constructor(p[0], p[1] - g.player.sim.rideHeight, p[2])
              .applyQuaternion(v.quaternion).add(v.position);
            g.spy = { from: world(eye), at: world(at) };
            for (let i = 0; i < 35; i++) await new Promise(requestAnimationFrame);
          }, [eye, at]);
          await page.screenshot({ path: path.join(out, id + '-' + tod + '-' + label + '.png'),
            clip: { x: 480, y: 270, width: 960, height: 540 } });
        }
      }
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}
run(...process.argv.slice(2)).catch(fail => { console.error(fail); process.exitCode = 1; });
