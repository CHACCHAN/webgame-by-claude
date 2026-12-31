// Offline production preview. Compare the actual delivered Tobu 80000 and 90000 on the
// runway, keeping the game, weather, speed and cameras fixed. Use the
// gpu gate, API_PROXY=http://127.0.0.1:9, URL=http://127.0.0.1:4173/.
// node game.cjs out [models-dir]   QUERY=?webgl=1 to force WebGL 2.
// Preview each build separately. Use the matching public/models/trains directory.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { trainLights } = require('../train-lights.cjs');
const root = path.resolve(__dirname, '../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const { createHash } = require('node:crypto');
const hash = buf => createHash('sha256').update(buf).digest('hex');
const quality = process.env.QUALITY || 'medium';
const gl = process.env.QUERY === '?webgl=1';
const [folder, dir = path.join(root, 'public/models/trains')] = process.argv.slice(2);
const paints = [
  ['8', 'tobu80000', '#0063d9'],
  ['9', 'tobu90000', '#0c187a'],
];
const frame = (page, count=8) => page.evaluate(async n => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, count);

function geometry({garage,id}) {
  const game = window.__game;
  const vis = garage ? game.garageCar : game.player.visual;
  if (vis.spec.id !== id) throw Error('wrong vehicle');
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
  ['head', [3.92, 2.41, 18.42], [0, 1.94, 9.51], 46],
  ['screen', [-1.42, 2.55, 13.95], [0, 2.74, 9.77], 43],
  ['lamp', [-1.28, 3.12, 11.69], [-.678, 3.311, 9.916], 46],
  ['beam', [.2, 2.42, 21.58], [0, 1.92, 9.8], 60],
  ['coupler', [-1.2, .92, 13.75], [0, .875, 9.696], 46],
  ['corner', [-5., 2.7, 14.78], [0, 1.94, 8.49], 35],
  ['gap', [5.32, 1.88, -9.27], [1.24, 1.85, -10.], 21],
  ['door', [-5.69, 1.97, 7.42], [-1.38, 1.99, 7.16], 32],
  ['crew', [4.62, 2.32, 8.09], [1.38, 2.04, 8.59], 30],
  ['slots', [1.54, 1.1, 12.03], [.69, .69, 9.67], 47],
  ['blade', [1.99, 2.32, 11.85], [.36, 2.28, 9.75], 34],
  ['tail', [-2.85, 2.2, -19.67], [0, 1.86, -9.74], 50, 2],
  ['rear', [-1.2, .82, -13.29], [0, .714, -9.74], 42, 2],
  ['joint', [-3.94, 2.5, -11.35], [-1.38, 2.242, -10.], 21],
  ['gangway', [3.7, .834, -10.78], [1.25, .8, -10.], 39],
  ['accessible', [5.81, 2.625, -6.43], [1.36, 2.307, -7.276], 27],
  ['upper', [1.65, 4.33, 14.36], [0, 2.82, 9.68], 42],
];

async function shoot() {
  const url = new URL((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
  assert(['localhost', '127.0.0.1'].includes(url.hostname));
  fs.mkdirSync(folder, { recursive:true });
  const browser = await chromium.launch({ executablePath, headless:true, args:[
    '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
  ] });
  try {
    const page = await browser.newPage({ viewport:{ width:1920, height:1080 } });
    const errors = new Set(), files = [];
    const fail = message => errors.add(String(message).slice(0, 220));
    require(path.join(root, 'tools/asset-errors.cjs'))(page, fail);
    page.on('pageerror', fail);
    page.on('console', m => {
      const t = m.text();
      if (/net::ERR_FAILED|Failed to load resource|GL Driver Message \(OpenGL, Performance|\[terrain\] built on the main thread/.test(t)) return;
      if (m.type() === 'error' || /validation error|invalid (shader|pipeline)|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(t)) fail(t);
    });
    await page.route(u => /^\/(api|app|tts)\//.test(u.pathname), r => r.abort());
    // Both GLBs are independent deliveries. Check the actual response
    // body, as well as rendered geometry, against the requested build.
    const network = new Map();
    function receive(name) {
      if (!network.has(name)) {
        const request = page.waitForResponse(r => new URL(r.url()).pathname === '/models/trains/'+name && r.ok(),
          { timeout:420000 }).then(r => r.body());
        network.set(name, request);
      }
      return network.get(name);
    }
    for (const [label, id, color] of paints) {
      const source = fs.readFileSync(path.join(dir, id+'.glb'));
      const gltf = JSON.parse(source.subarray(20, 20+source.readUInt32LE(12)));
      const tris = [0, 0, 0];
      for (const n of gltf.nodes) {
        if (n.mesh == null) continue;
        for (const p of gltf.meshes[n.mesh].primitives) tris[Number(n.name[3])] += gltf.accessors[p.indices].count/3;
      }
      const delivery = receive(id+'.glb').then(hash).catch(err=>'unavailable '+err.message);
      files.push({ label, id, color, source, tris, delivery });
    }
    await page.addInitScript(q => localStorage.setItem('touge-settings', JSON.stringify({ state:{
      quality:q, resolutionScale:1, courseId:'edwards', timeOfDay:'dawn',
      masterVolume:0, musicVolume:0, sfxVolume:0, controlsGuide:false, cornerGuide:false,
    }, version:1 })), quality);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout:240000 });
    const api = await page.evaluate(()=>window.__game.renderer.backend.isWebGPUBackend ? 'webgpu':'webgl2');
    assert.equal(api, gl ? 'webgl2' : 'webgpu');
    await page.addStyleTag({ content:'.overlay,.hud,.touch-controls,.grains,.fs-toggle {display:none!important}' });
    for (const { label:line, id, color, source, tris, delivery } of files) {
      const out = path.join(folder, line), photos = [];
      fs.mkdirSync(out, { recursive:true });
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
      await page.evaluate(({ id, color:paint }) => {
        const g = window.__game;
        delete g.update;
        g.spy = g.lastChase = null;
        g.setPaused(false);
        g.camera.up.set(0, 1, 0);
        if (g.timeOfDay !== 'dawn') g.applyTimeOfDay('dawn');
        g.showGarage(id, paint);
      }, { id, color });
      await page.waitForFunction(id => {
        const g = window.__game;
        return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === id;
      }, id, { timeout:180000 });
      assert.equal(await delivery, hash(source));
      assert.equal(await page.evaluate(()=>window.__game.garageCar.color), color);
      assert.deepEqual(await page.evaluate(geometry, { garage:true, id }), tris);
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
      await page.evaluate(({ id,color }) => {
        delete window.__game.update;
        window.__game.startRace({ mode:'time_attack', carId:id, color });
      }, { id,color });
      await page.waitForFunction(id => {
        const g = window.__game;
        if (g.player?.sim.spec.id !== id) return false;
        if (g.phase === 'countdown') g.countdownT = Math.min(g.countdownT, .01);
        return g.phase === 'racing';
      }, id, { timeout:180000 });
      assert.equal(await page.evaluate(()=>window.__game.player.visual.color), color);
      assert.deepEqual(await page.evaluate(geometry, { garage:false, id }), tris);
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
          if (tod === 'night' && !['head','screen','tail','door','gap','crew','lamp','accessible'].includes(name)) continue;
          await take(tod+'-'+name, { eye, at, focal, end, tod, steps:0 });
        }
      }
      let start, last;
      for (let i=0; i<9; i++) {
        const state = await take('motion-'+i, { tod:'dawn', steps:i?15:12, speed:i?undefined:116,
          ...(i === 8 ? {} : { eye:[4.2, 2.97, 17.85], at:[0, 1.85, 8.46], focal:40, end:0 }) });
        if (!i) start = state.s;
        last = state.s;
      }
      assert(last-start > 44, 'moving train');
      assert.deepEqual([...errors], []);
      const result = { api, quality, sha256:hash(source), tris, photos };
      fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(result, null, 2)+'\n');
      console.log(api, quality, line, tris, photos.length, 'views checked');
    }
  } finally {
    await browser.close();
  }
}
shoot().catch(error => { console.error(error); process.exitCode = 1; });
