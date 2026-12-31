// Offline production preview. Compare the actual delivered L0 on the
// runway, keeping the game, weather, speed and cameras fixed. Use the
// gpu gate, API_PROXY=http://127.0.0.1:9, URL=http://127.0.0.1:4173/.
// node game.cjs out [old.glb]   QUERY=?webgl=1 to force WebGL 2.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { trainLights } = require('../../train-lights.cjs');
const root = path.resolve(__dirname, '../../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const { createHash } = require('node:crypto');
const hash = buf => createHash('sha256').update(buf).digest('hex');
const quality = process.env.QUALITY || 'medium';
const gl = process.env.QUERY === '?webgl=1';
const [out, reference] = process.argv.slice(2);
const source = fs.readFileSync(reference || path.join(root, 'public/models/trains/l0.glb'));
const gltf = JSON.parse(source.subarray(20, 20+source.readUInt32LE(12)));
const tris = [0, 0, 0];
for (const n of gltf.nodes) {
  if (n.mesh == null) continue;
  for (const p of gltf.meshes[n.mesh].primitives) tris[Number(n.name[3])] += gltf.accessors[p.indices].count/3;
}
const frame = (page, count=8) => page.evaluate(async n => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, count);

function geometry(garage) {
  const game = window.__game;
  const vis = garage ? game.garageCar : game.player.visual;
  if (vis.spec.id !== 'l0') throw Error('wrong vehicle');
  return vis.rig.train.cars.map((car, index) => {
    let count = 0;
    const model = car.getObjectByName('car'+index);
    if (!model) throw Error('Missing car '+index);
    model.traverse(o => {
      if (o.isMesh && !o.userData.shadowHull) count += (o.geometry.index ?? o.geometry.attributes.position).count/3;
    });
    return count;
  });
}

// The spy lens leaves the real rig, road, light and shadow updates in
// place. 'chase' is the player's normal view, without a camera override.
function aim({ eye, at, focal, tod, steps, speed, end }) {
  const g = window.__game, car = g.player, sim = car.sim;
  const { visual } = car, train = visual.rig.train;
  const run = Object.getPrototypeOf(g).update.bind(g);
  g.autoDrive = false;
  g.update = () => {};
  g.setPaused(false);
  // A close-up must not become the starting lens/eye of the next
  // tracking shot. Carry the player's own view through the sequence.
  if (g.spy && g.lastChase) {
    g.camera.copy(g.lastChase, false);
  }
  g.spy = null;
  g.camera.up.set(0, 1, 0);
  g.chase.mode = 'chase';
  if (g.timeOfDay !== tod) {
    g.applyTimeOfDay(tod);
    // Follow Game.setTime in the drive callbacks. This includes dawn
    // again for the moving series immediately after the night close-ups.
    sim.gripScale = g.roadGrip;
    visual.setHeadlights(g.env.preset.lampsOn > .5 ? 1 : .6);
  }
  if (speed !== undefined) {
    sim.resetOnTrack(2640, 0, speed/3.6);
    g.accumulator = 0;
    car.proj.index = -1;
    g.chase.reset();
    g.chase.shakeT = 0;
    g.chase.impactShake = 0;
    g.camera.fov = g.chase.fovBase;
    g.camera.updateProjectionMatrix();
    train.startOnTrack(g.track);
  }
  for (let i = 0; i < steps; ++i) run(1/60);
  visual.root.updateMatrixWorld(true);
  const V = g.camera.position.constructor;
  function point(index, a) {
    return new V(...a).applyMatrix4(train.cars[index].matrixWorld);
  }
  if (eye) {
    g.lastChase = g.camera.clone(false);
    g.spy = { from: point(end, eye), at: point(end, at) };
    run(0);
    g.camera.fov = 360/Math.PI * Math.atan(36*9/16/(2*focal));
    g.camera.updateProjectionMatrix();
  }
  g.camera.updateMatrixWorld();
  const { width, height } = g.renderer.domElement;
  return { phase:g.phase, tod:g.timeOfDay, s:car.proj.s, speed:sim.speed*3.6, fov:g.camera.fov,
    camera:g.camera.matrixWorld.toArray(), cars:train.cars.map(c=>c.matrixWorld.toArray()), width, height };
}

const views = [
  ['head', [4.2, 2.25, 27.4], [0, 1.16, 17.25], 47],
  ['lamps', [.68, 1.09, 24.3], [0, .82, 20.58], 61],
  ['hatch', [4., 3.08, 20.2], [1.16, 1.27, 16.74], 51],
  ['lip', [3.75, 2.12, 17.20], [1.34, 1.30, 14.06], 57],
  ['bay', [7.75, 2.24, 12.35], [1.33, 1.50, 11.05], 29],
  ['vent', [4.8, 2.36, 11.62], [1.38, 1.64, 8.82], 56],
  ['top', [3.2, 6.55, 21.65], [0, 2.05, 10.66], 56],
  ['tail', [-3.4, 2.2, -27.1], [0, 1.17, -17.1], 48, 2],
  ['saloon', [-5.8, 2.06, -1.22], [-1.44, 1.925, -1.22], 32],
  ['side', [-10, 2.8, 10.9], [0, 1.39, 11.82], 19],
];

async function shoot() {
  const url = new URL((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
  assert(['localhost', '127.0.0.1'].includes(url.hostname));
  fs.mkdirSync(out, { recursive:true });
  const browser = await chromium.launch({ executablePath, headless:true, args:[
    '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
  ] });
  try {
    const page = await browser.newPage({ viewport:{ width:1920, height:1080 } });
    const errors = new Set(), photos = [];
    const fail = message => errors.add(String(message).slice(0, 220));
    require(path.join(root, 'tools/asset-errors.cjs'))(page, fail);
    page.on('pageerror', fail);
    page.on('console', m => {
      const t = m.text();
      if (/net::ERR_FAILED|Failed to load resource|GL Driver Message \(OpenGL, Performance|\[terrain\] built on the main thread/.test(t)) return;
      if (m.type() === 'error' || /validation error|invalid (shader|pipeline)|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(t)) fail(t);
    });
    await page.route(u => /^\/(api|app|tts)\//.test(u.pathname), r => r.abort());
    const asset = u => u.pathname === '/models/trains/l0.glb';
    if (reference) await page.route(asset, r => r.fulfill({ body:source, contentType:'model/gltf-binary' }));
    const delivery = page.waitForResponse(r => asset(new URL(r.url())) && r.ok(), { timeout:240000 })
      .then(r => r.body()).then(hash).catch(() => 'missing');
    await page.addInitScript(q => localStorage.setItem('touge-settings', JSON.stringify({ state:{
      quality:q, resolutionScale:1, courseId:'edwards', timeOfDay:'dawn',
      masterVolume:0, musicVolume:0, sfxVolume:0, controlsGuide:false, cornerGuide:false,
    }, version:1 })), quality);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout:240000 });
    const api = await page.evaluate(()=>window.__game.renderer.backend.isWebGPUBackend ? 'webgpu':'webgl2');
    assert.equal(api, gl ? 'webgl2' : 'webgpu');
    await page.addStyleTag({ content:'.overlay,.hud,.touch-controls,.grains,.fs-toggle {display:none!important}' });
    async function shot(label, state) {
      const file = label+'.jpg';
      await frame(page);
      state.lights = await trainLights(page, label);
      state.projection = await page.evaluate(() => window.__game.camera.projectionMatrix.toArray());
      const focal = 1 / Math.tan(state.fov*Math.PI/360);
      assert(Math.abs(state.projection[5]-focal) < 1e-9 && Math.abs(state.projection[0]-focal*9/16) < 1e-9,
             'stale projection '+label+' '+state.fov+' '+state.projection);
      const data = await page.screenshot({ path:path.join(out, file), type:'jpeg', quality:97, timeout:120000 });
      console.log(label, state?.s?.toFixed(3) ?? 'garage', state?.speed?.toFixed(2) ?? '');
      photos.push({ file, sha256:hash(data), ...state });
    }
    await page.evaluate(() => { window.__game.showGarage('l0'); });
    await page.waitForFunction(() => {
      const g = window.__game;
      return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === 'l0';
    }, null, { timeout:180000 });
    assert.equal(await delivery, hash(source));
    assert.deepEqual(await page.evaluate(geometry, true), tris);
    const garage = await page.evaluate(() => {
      const g = window.__game;
      g.garageAngle = .6;
      // Let the garage fit the actual model, at the same drag angle
      // every time. This view is checked separately from the runway.
      g.garageOrbit = { ...g.orbitFromSwing(), moved:true };
      g.garageFitFor.car = null;
      g.camera.fov = 38;
      // This is already the garage target, so the normal easing can skip a refresh.
      g.camera.updateProjectionMatrix();
      g.update(0);
      g.update = () => {};
      g.garageCar.root.updateMatrixWorld(true);
      g.camera.updateMatrixWorld();
      return { phase:g.phase, tod:g.timeOfDay, fov:g.camera.fov, camera:g.camera.matrixWorld.toArray(),
        cars:g.garageCar.rig.train.cars.map(c=>c.matrixWorld.toArray()) };
    });
    await shot('garage', garage);
    await page.evaluate(() => {
      delete window.__game.update;
      window.__game.startRace({ mode:'time_attack', carId:'l0' });
    });
    await page.waitForFunction(() => {
      const g = window.__game;
      if (g.player?.sim.spec.id !== 'l0') return false;
      if (g.phase === 'countdown') g.countdownT = Math.min(g.countdownT, .01);
      return g.phase === 'racing';
    }, null, { timeout:180000 });
    assert.deepEqual(await page.evaluate(geometry, false), tris);
    const take = async (label, options) => {
      const state = await page.evaluate(aim, options);
      assert.equal(state.phase, 'racing');
      assert.equal(state.tod, options.tod);
      assert.deepEqual([state.width, state.height], [1920,1080]);
      await shot(label, state);
      return state;
    };
    for (const tod of ['dawn', 'night']) {
      await take(tod+'-chase', { tod, steps:12, speed:0 });
      for (const [name, eye, at, focal, end=0] of views) {
        if (tod === 'night' && !['head', 'lamps', 'tail', 'vent', 'saloon'].includes(name)) continue;
        await take(tod+'-'+name, { eye, at, focal, end, tod, steps:0 });
      }
    }
    let start, last;
    for (let i=0; i<9; i++) {
      const state = await take('motion-'+i, { tod:'dawn', steps:i?15:12, speed:i?undefined:245,
        ...(i === 8 ? {} : { eye:[4, 2.97, 26], at:[0, 1.35, 15], focal:40, end:0 }) });
      if (!i) start = state.s;
      last = state.s;
    }
    assert(last-start > 90, 'moving train');
    assert.deepEqual([...errors], []);
    const result = { api, quality, sha256:hash(source), tris, photos };
    fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(result, null, 2)+'\n');
    console.log(api, quality, tris, photos.length, 'views checked');
  } finally {
    await browser.close();
  }
}
shoot().catch(error => { console.error(error); process.exitCode = 1; });
