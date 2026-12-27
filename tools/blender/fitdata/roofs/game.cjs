// In-game inspection of the delivery roofs at 1920x1080. Run with tools/gate/run.sh gpu.
// Fixed physics steps between samples, as in frontend/tools/train-poses.cjs.
// node game.cjs <output directory> [--stills] [train id ...]. SWIFTSHADER=1 for software WebGL 2.
// --reflections checks the detail view twice with the normal reflections and once without the local probe.
// --chase-light checks a fixed chase view with one live lighting control changed at a time.
// --stills uses the same four train-local camera positions as look.cjs with views.json.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.env.ROOF_FRONTEND || path.join(__dirname, '../../../../frontend'));
const lib = require('node:module').createRequire(path.join(root, 'package.json'));
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));

function capturePose(view) {
  const g = window.__game, { visual, sim } = g.player, t = g.track;
  const train = visual.rig.train, [cab, trailer] = train.cars;
  const V = g.camera.position.constructor, info = sim.spec.train;
  const step = Object.getPrototypeOf(g).update.bind(g);
  const run = n => { for (let i = 0; i < n; i++) step(1 / 60); };
  const angle = (a, b) => a.angleTo(b) * 180 / Math.PI;
  if (view === 'road' || view === 'curve') {
    g.update = () => {};
    g.autoDrive = false;
    g.chase.mode = 'chase';
    g.spy = null;
    let s = 2270;
    if (view === 'curve') {
      let largest = 0;
      for (let i = Math.ceil(t.startS + 100); i < t.finishS - 80; i++) {
        const turn = angle(t.getFwd(i - 10), t.getFwd(i + 10));
        if (turn > largest) {
          largest = turn;
          s = i + (info.bogies + info.carLength) / 2;
        }
      }
    }
    sim.resetOnTrack(s, 0, view === 'road' ? 18 : 0);
    g.player.proj.index = -1;
    g.chase.reset();
    train.startOnTrack(t);
    run(12);
  } else run(4);
  visual.root.updateMatrixWorld(true);
  const point = (car, x, y, z) => new V(x, y, z).applyMatrix4(car.matrixWorld);
  const dir = car => new V(0, 0, 1).transformDirection(car.matrixWorld);
  const pos = point(cab, 0, 0, info.bogies / 2);
  const turn = angle(dir(cab), dir(trailer));
  if (view !== 'road') {
    const joint = view === 'curve';
    const at = joint ? point(cab, 0, 3, -info.carLength/2) : point(cab, 0, 3.15, 5);
    const from = joint ? point(cab, 1.6, 8.6, -info.carLength/2 - 1.7)
                       : point(cab, 0, 7.5, info.bogies/2 - 15);
    g.spy = { from, at };
    g.camera.position.copy(from);
    g.camera.up.set(0, 1, 0).transformDirection(cab.matrixWorld);
    g.camera.lookAt(at);
    g.camera.fov = 360 / Math.PI * Math.atan(36 * 9 / 16 / (2 * (joint ? 26 : 37)));
    g.camera.updateProjectionMatrix();
  }
  const { width, height } = g.renderer.domElement;
  return { pos: pos.toArray(), turn, s: g.player.proj.s, backend: g.renderer.backend.isWebGLBackend ? 'WebGLBackend' :
    g.renderer.backend.isWebGPUBackend ? 'WebGPUBackend' : g.renderer.backend.constructor.name,
    width, height, bogies: info.bogies, length: info.carLength };
}

function motionView(view, { bogies, length }) {
  // Check against the cab in the loaded train, not against the last spy.
  const joint = view === 'curve';
  return {
    from: joint ? ['t', 0, 1.6, 8.6, -length/2 - 1.7] : ['t', 0, 0, 7.5, bogies/2 - 15],
    at: joint ? ['t', 0, 0, 3, -length/2] : ['t', 0, 0, 3.15, 5],
    fov: 360 / Math.PI * Math.atan(36 * 9 / 16 / (2 * (joint ? 26 : 37))),
  };
}

function inspectSettings({ quality, course }) {
  const { timeOfDay, quality: q, course: actual } = window.__game;
  const { surfaceDetail, shadowMapSize, pixelRatio } = q;
  const requested = ['low', 'medium', 'high', 'ultra'].indexOf(quality);
  if (requested < 0 || surfaceDetail !== requested || actual.id !== course || timeOfDay !== 'dawn')
    throw Error('Unexpected roof preview settings: ' + [surfaceDetail, actual.id, timeOfDay]);
  return { quality, surfaceDetail, shadowMapSize, pixelRatio, course, timeOfDay };
}

async function followCab({ from, at }) {
  const g = window.__game, camera = g.camera, V = camera.position.constructor;
  const cars = g.player.visual.rig.train.cars;
  function point([kind, car, x, y, z]) {
    if (kind !== 't') throw Error('Expected a carriage-local point');
    return cars[car].localToWorld(new V(x, y, z));
  }
  // The visual can move a few mm just after pausing. Re-evaluate both
  // points after that update, immediately before Game applies its spy.
  g.chase.update = () => {
    g.spy = { from: point(from), at: point(at) };
    camera.up.set(0, 1, 0).transformDirection(cars[0].matrixWorld);
  };
  g.chase.update();
  for (let i=0; i<4; i++) await new Promise(requestAnimationFrame);
}

function inspectionCamera({ from, at, fov = 66, matrix: expected }) {
  const g = window.__game, camera = g.camera, cab = g.player.visual.rig.train.cars[0];
  camera.updateMatrixWorld();
  // Check the requested local points, independent of the world-space spy.
  const local = cab.worldToLocal(camera.position.clone());
  const target = cab.worldToLocal(g.spy.at.clone());
  const up = camera.up.clone().set(0, 1, 0).transformDirection(cab.matrixWorld);
  const aim = g.spy.at.clone().project(camera);
  const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
    .multiply(cab.matrixWorld).toArray();
  if (!matrix.every(Number.isFinite) || !(Math.abs(camera.fov - fov) < 1e-8) ||
      from[1] !== 0 || at[1] !== 0 || !(local.distanceTo(local.clone().fromArray(from, 2)) < 1e-6) ||
      !(target.distanceTo(target.clone().fromArray(at, 2)) < 1e-6) ||
      !(camera.up.distanceTo(up) < 1e-6) || !(Math.hypot(aim.x, aim.y) < 1e-6))
    throw Error('Inspection camera missed its target or changed lens');
  if (expected && matrix.some((x, i) => Math.abs(x - expected[i]) > 1e-6))
    throw Error('Inspection camera moved during capture');
  return { fov: camera.fov, matrix, backend: g.renderer.backend.isWebGLBackend ? 'WebGLBackend' :
    g.renderer.backend.isWebGPUBackend ? 'WebGPUBackend' : g.renderer.backend.constructor.name };
}

// The diagnostic changes only live controls in this paused preview.
function lighting(set) {
  const g = window.__game;
  if (set) {
    g.reflections.share = set.probe;
    g.keyShadow.map = set.shadow;
    g.near.strength.value = set.occlusion;
    g.near.bounce.value = set.bounce;
  }
  return { probe: g.reflections.share, shadow: g.keyShadow.map,
    occlusion: g.near.strength.value, bounce: g.near.bounce.value };
}

async function reflections(page, dir, software, chase) {
  const view = chase ? 'chase' : 'detail';
  const [, from, at] = require('./views.json').find(([name]) => name === view);
  const normal = await page.evaluate(lighting);
  if (normal.probe !== 1 || normal.shadow !== 1 || !(normal.occlusion > 0 && normal.bounce > 0))
    throw Error('Expected the normal lighting controls at dawn');
  const cases = { normal, without: { ...normal, probe: 0 } };
  if (chase) {
    for (const key of ['shadow', 'occlusion', 'bounce']) cases[key] = { ...normal, [key]: 0 };
  }
  cases.restored = normal;
  const camera = {};
  try {
    for (const [label, controls] of Object.entries(cases)) {
      await page.evaluate(lighting, controls);
      await page.evaluate(followCab, { from, at });
      const pose = { from, at, matrix: camera.normal?.matrix };
      camera[label] = await page.evaluate(inspectionCamera, pose);
      const file = path.join(dir, 'edwards-dawn-'+view+'-'+label+'.png');
      await page.screenshot({ path: file, timeout: software ? 180000 : 30000 });
      await page.evaluate(inspectionCamera, { from, at, matrix: camera[label].matrix });
      const actual = await page.evaluate(lighting);
      if (Object.keys(controls).some(key => actual[key] !== controls[key]))
        throw Error('Lighting changed during the inspection');
      camera[label].controls = actual;
      console.log(file, JSON.stringify(actual));
    }
  } finally {
    await page.evaluate(lighting, normal);
  }
  return camera;
}

async function stills(page, out, id, software, settings, compare) {
  const key = id.replace(/^tobu/, '');
  const dir = path.join(out, key);
  fs.mkdirSync(dir, { recursive: true });
  await page.evaluate(() => {
    const g = window.__game;
    g.setPaused(true);
    // The chase camera keeps easing its FOV with the game paused. Leave
    // the scene update running for the lighting at each new viewpoint.
    g.chase.update = () => {};
    g.camera.fov = 66;
    g.camera.updateProjectionMatrix();
  });
  const audit = await page.evaluate(require('./loaded.cjs'), id);
  console.log('MODEL_AUDIT', JSON.stringify(audit));
  if (!audit.ok) throw Error('Wrong train, sign or drawing buffer: '+id);
  if (compare) {
    const cameras = await reflections(page, dir, software, compare === 'chase-light');
    fs.writeFileSync(path.join(dir, compare+'.json'), JSON.stringify({ id, settings, cameras }, null, 2)+'\n');
    await page.evaluate(() => { delete window.__game.chase.update; });
    return;
  }
  const cameras = {};
  for (const [name, from, at] of require('./views.json')) {
    await page.evaluate(followCab, { from, at });
    cameras[name] = await page.evaluate(inspectionCamera, { from, at });
    const file = path.join(dir, 'edwards-dawn-'+name+'.jpg');
    await page.screenshot({ path:file, type:'jpeg', quality:95, timeout:software ? 180000 : 30000 });
    await page.evaluate(inspectionCamera, { from, at, matrix:cameras[name].matrix });
    console.log(file);
  }
  fs.writeFileSync(path.join(dir, 'edwards-dawn.json'), JSON.stringify({ id, settings, cameras }, null, 2)+'\n');
  await page.evaluate(() => { delete window.__game.chase.update; });
}

async function run(out, ids) {
  const compare = ['--reflections', '--chase-light'].includes(ids[0]) ? ids[0].slice(2) : '';
  const freeze = compare || ids[0] === '--stills';
  if (freeze) ids.shift();
  const software = process.env.SWIFTSHADER === '1';
  const quality = process.env.QUALITY || 'ultra';
  if (compare && quality !== 'ultra') throw Error('--'+compare+' requires ultra quality');
  if (!out) throw Error('Usage: node game.cjs <output directory> [--stills|--reflections|--chase-light] [train id ...]');
  if (!ids.length) ids = ['e235', 'keikyu1000'];
  if (!ids.every(id => /^[a-z][a-z0-9]+(-[a-z0-9]+)?$/.test(id))) throw Error('Expected train ids');
  fs.mkdirSync(out, { recursive: true });
  process.env.API_PROXY = 'http://127.0.0.1:9';
  // A separate build keeps the module transformer out of the browser
  // measurement. bundle.ts links to the same source models as the dev server.
  const built = process.env.ROOF_BUNDLE;
  const { createServer, preview } = await import(lib.resolve('vite'));
  const server = built ? await preview({
    root, configFile: false, logLevel: 'error', build: { outDir: path.resolve(built) },
    preview: { host: '127.0.0.1', port: 0 },
  }) : await createServer({
    root, cacheDir: path.resolve(out, 'vite-cache'), logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null,
      fs: { allow: [root, fs.realpathSync(path.join(root, 'node_modules'))] } },
  });
  let browser;
  const fail = msg => { console.error(String(msg).slice(0, 400)); process.exitCode = 1; };
  try {
    if (!built) await server.listen();
    const args = software ? [
      '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
    ] : [
      '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
    ];
    browser = await chromium.launch({
      executablePath: software ? chromium.executablePath() : executablePath, headless: true, args,
    });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const loaded = new Set();
    require(path.join(root, 'tools/asset-errors.cjs'))(page, fail);
    page.on('response', r => { if (r.ok()) loaded.add(new URL(r.url()).pathname); });
    await page.route(u => /^\/(api|app|tts)\//.test(u.pathname), r => r.abort());
    page.on('pageerror', fail);
    page.on('console', m => {
      if (/net::ERR_FAILED|Failed to load resource/.test(m.text())) return; // blocked API
      if (m.type() === 'error' || /validation error|invalid (shader|pipeline)|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(m.text())) fail(m.text());
    });
    await page.addInitScript(([quality, courseId]) => localStorage.setItem('touge-settings', JSON.stringify({ state: {
      quality, resolutionScale: 1, timeOfDay: 'dawn', masterVolume: 0, musicVolume: 0,
      sfxVolume: 0, courseId, controlsGuide: false, cornerGuide: false, showFps: false,
    }, version: 1 })), [quality, freeze ? 'edwards' : 'kirifuri-lakeside']);
    console.log('Roof inspection', quality, software ? 'SwiftShader' : 'GPU', ids.join(', '));
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + (software ? '/?webgl=1' : '/'));
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay,.hud,.touch-controls,.grains,.fs-toggle{display:none!important}' });
    for (const id of ids) {
      const request = await page.evaluate(async ({id, palette}) => {
        const [carId, variant] = id.split('-');
        const g = window.__game;
        let color;
        if (variant) {
          // Use the garage palette from this same Vite preview.
          const { TRAIN_INFO } = await import(palette);
          const line = TRAIN_INFO[carId].liveries.find(l => l.variant === variant);
          if (!line) throw Error('Unknown train livery: '+id);
          color = line.swatch || line.band;
        }
        delete g.update;
        g.spy = null;
        g.camera.up.set(0, 1, 0);
        g.setPaused(false);
        g.startRace({ mode: 'time_attack', carId, color });
        return {carId, color};
      }, { id, palette: built ? '/lines.js' : '/src/game/vehicle/trains.ts' });
      await page.waitForFunction(({carId, color}) => {
        const g = window.__game;
        if (g.player?.sim.spec.id !== carId || g.config?.color !== color) return false;
        g.countdownT = Math.min(g.countdownT, .01);
        return g.phase === 'racing';
      }, request, { timeout: 180000 });
      if (!loaded.has('/models/trains/' + id + '.glb')) throw Error('No delivery GLB for ' + id);
      const settings = await page.evaluate(inspectSettings, { quality, course: freeze ? 'edwards' : 'kirifuri-lakeside' });
      console.log('INSPECTION_SETTINGS', JSON.stringify(settings));
      if (freeze) {
        await stills(page, out, id, software, settings, compare);
        continue;
      }
      const cameras = {};
      let start;
      for (const view of ['road', ...Array.from({ length: 10 }, (_, i) => String(i)), 'curve']) {
        const state = await page.evaluate(capturePose, view);
        if (view === 'road') {
          start = state.pos;
          const audit = await page.evaluate(require('./loaded.cjs'), id);
          console.log('MODEL_AUDIT', JSON.stringify(audit));
          if (!audit.ok) throw Error('Wrong train, sign or drawing buffer: '+id);
        }
        const moved = Math.hypot(...state.pos.map((v, i) => v - start[i]));
        console.log(id, view, state.backend, state.width, state.height, 's', state.s, 'angle', state.turn, 'moved', moved);
        if (state.width !== 1920 || state.height !== 1080) fail('Unexpected drawing buffer size');
        if (view === '9' && !(moved > 8)) fail('Train did not move far enough');
        if (view === 'curve' && !(state.turn > 5)) fail('Consist did not bend');
        await page.evaluate(async n => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); }, software ? 3 : 6);
        const pose = view === 'road' ? null : motionView(view, state);
        if (pose) cameras[view] = await page.evaluate(inspectionCamera, {
          ...pose, matrix: view === 'curve' ? undefined : cameras[0]?.matrix,
        });
        // On SwiftShader the readback itself can outlast the default 30 s
        // even with the simulation held and the font promises resolved.
        await page.screenshot({
          path: path.join(out, id + '-' + view + '.png'), timeout: software ? 180000 : 30000,
        });
        if (pose) await page.evaluate(inspectionCamera, { ...pose, matrix: cameras[view].matrix });
      }
      fs.writeFileSync(path.join(out, id+'.json'), JSON.stringify({ id, settings, cameras }, null, 2)+'\n');
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}
run(process.argv[2], process.argv.slice(3)).catch(e => { console.error(e); process.exitCode = 1; });
