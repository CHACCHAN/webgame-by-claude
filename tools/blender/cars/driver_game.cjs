// node driver_game.cjs <proof-folder> [car ...]
// Look at one batch of delivery GLBs on the road, with API calls disabled.
// The folder holds <id>.glb before or after the change. Run under tools/gate/run.sh gpu.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../frontend');
const lib = require('node:module').createRequire(path.join(root, 'package.json'));
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const lamps = { r34: [.55, .79, -2.16], s15: [.54, .785, -2.08], raijin: [.58, .79, -2.08], supra: [.45, .80, -2.16] };

// Axis convention of the car fits. Focal length in pixels at the original reference width.
function photoPose(id) {
  if (id === 'raijin') return [-1.6, 1.47, -3.48, .681, -.323, .02, 1200, [1280, 921]]; // estimated, r05
  if (id === 'supra') return [-.89, 1.07, -2.98, .447, -.263, -.395, 1830, [1280, 853]]; // detail only, r10
  const [file, key] = id === 'r34' ? ['fit/cams_ffd.json', 'r11'] : ['cams.json', 'r14'];
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fitdata', id, file))).cams[key];
}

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
    for (const tod of process.env.POSE_ONLY ? ['dawn'] : ['dawn', 'night']) {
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
        if (process.env.POSE_ONLY) views.length = 0;
        if (lamps[id] && tod === 'dawn') {
          const [x, y, z, yaw, pitch, roll, f, [w, h]] = photoPose(id);
          views.push(['fit', [x, y, z],
            [x + Math.sin(yaw)*Math.cos(pitch), y + Math.sin(pitch), z + Math.cos(yaw)*Math.cos(pitch)],
            { roll, f, w, h }]);
        }
        for (const [label, eye, at, pose] of views) {
          await page.evaluate(async ([eye, at, pose]) => {
            const g = window.__game, v = g.player.visual.root;
            const world = p => new g.camera.position.constructor(p[0], p[1] - g.player.sim.rideHeight, p[2])
              .applyQuaternion(v.quaternion).add(v.position);
            g.spy = { from: world(eye), at: world(at) };
            // Camera in the local car frame, including the roll of the road.
            if (pose) {
              const c = g.camera, { f, roll, w, h } = pose;
              const focal = f * Math.min(1920 / w, 1080 / h);
              const fov = 360 / Math.PI * Math.atan(540 / focal);
              const base = g.chase.fovBase, original = c.lookAt, near = c.near;
              // In the r14 pose the camera is across the road, with a guardrail
              // between it and the car. Clip the foreground for this view alone.
              if (g.player.sim.spec.id === 's15') c.near = 8;
              g.chase.fovBase = c.fov = fov;
              c.updateProjectionMatrix();
              const up = world([0, 1, 0]).sub(world([0, 0, 0])).normalize();
              c.lookAt = function(target, ...args) {
                if (target !== g.spy?.at) return original.call(this, target, ...args);
                this.up.copy(up);
                original.call(this, target);
                this.rotateZ(roll);
              };
              window.endPose = () => {
                c.lookAt = original;
                c.near = near;
                g.chase.fovBase = c.fov = base;
                c.updateProjectionMatrix();
                c.up.set(0, 1, 0);
              };
            }
            for (let i = 0; i < 35; i++) await new Promise(requestAnimationFrame);
          }, [eye, at, pose]);
          const scale = pose && Math.min(1920 / pose.w, 1080 / pose.h);
          const width = pose ? Math.round(pose.w * scale) : 960;
          const height = pose ? Math.round(pose.h * scale) : 540;
          await page.screenshot({ path: path.join(out, id + '-' + tod + '-' + label + '.png'),
            clip: { x: Math.floor((1920-width)/2), y: Math.floor((1080-height)/2), width, height } });
          if (pose) await page.evaluate(() => { window.endPose(); delete window.endPose; });
        }
      }
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}
run(...process.argv.slice(2)).catch(fail => { console.error(fail); process.exitCode = 1; });
