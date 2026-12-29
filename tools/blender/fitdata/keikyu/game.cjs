// Offline production preview. Compare the actual delivered first-batch Keikyu 1000 on the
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
// Additional comparison. This setting lives in one discarded page only.
// No edit to vehicles, sim, renderer, application bundle or saved settings.
const check = process.env.K_LIGHTS || '';
assert(['','proposal','current'].includes(check));
const suggested = {
  head: { x:1.100, y:3.201, w:.166, h:.113 },
  tail: { x:.833, y:1.354, w:.170, h:.120 },
  windows: [1.944,2.860], windowLum:.06,
};
const targeted = new Set(['head','lamp','tail','window','crew','nose-lamp','red-lamp']);
const paints = [['k', 'keikyu1000', '#d2192b']];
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
  ['head', [3.92, 2.41, 17.05], [0, 1.93, 8.22], 46],
  ['screen', [-1.54, 2.65, 12.66], [0, 2.54, 8.43], 43],
  ['lamp', [-1.89, 3.10, 10.44], [-.724, 3.13, 8.48], 51],
  ['beam', [0, 2.40, 20.15], [0, 1.925, 8.38], 60],
  ['coupler', [-1.2, .92, 12.35], [0, .86, 8.56], 46],
  ['corner', [-5., 2.7, 13.63], [0, 1.94, 7.95], 35],
  ['gap', [5.32, 1.88, -8.27], [1.24, 1.85, -9.], 21],
  ['door', [-5.69, 1.97, 5.43], [-1.38, 1.99, 5.41], 32],
  ['crew', [4.62, 2.32, 7.34], [1.38, 2.04, 7.12], 30],
  ['slots', [1.32, 1.81, 10.37], [.707, 1.86, 8.68], 43],
  ['low', [1.13, 1.18, 10.19], [.902, 1.407, 8.63], 59],
  ['tail', [-2.85, 2.2, -18.3], [0, 1.86, -8.5], 50, 2],
  ['rear', [-1.2, .82, -12.28], [0, .714, -8.64], 42, 2],
  ['joint', [-3.94, 2.5, -10.35], [-1.38, 2.24, -9.], 21],
  ['gangway', [3.7, .834, -9.78], [1.25, .8, -9.], 39],
  ['window', [5.81, 2.625, -2.32], [1.36, 2.303, -2.631], 30],
  ['upper', [1.65, 4.33, 13.12], [0, 2.81, 8.40], 42],
  ['radio', [2.65, 5.3, 9.4], [-0.1, 3.79, 6.2], 36, 0],
  ['vent', [-2.11, 5.15, 4.2], [-0.16, 3.76, 3.58], 36, 0],
  ['cu', [3.32, 5.66, 3.36], [0, 3.75, -0.42], 32, 0],
  ['guide', [2.02, 5.52, -3.1], [0.15, 3.82, -1.31], 42, 0],
  ['pan', [4, 4.62, 6.04], [0, 4.25, 6.72], 41, 1],
  ['wire', [-2.84, 5.73, -9.72], [0, 3.8, -6.96], 31, 1],
  ['motor', [4.73, 1.15, 7.4], [1, 0.62, 6.3], 30, 0],
  ['springs', [2.77, 0.69, 4.02], [1.04, 0.46, 4.98], 57, 0],
  ['bracket', [-2.97, 0.52, 6.45], [-1.19, 0.63, 6.02], 49, 1],
  ['power', [5.22, 0.79, 1.47], [1.14, 0.58, 0.55], 33, 0],
  ['battery', [5.74, 0.71, -0.42], [1.16, 0.57, -0.05], 28, 1],
  ['equipment', [-6.84, 1.08, 1.47], [-1.17, 0.59, -0.51], 22, 2],
];

if (check) views.push(
  ['nose-lamp', [1.44,3.108,9.429], [1.10,3.196,8.238], 47, 0],
  ['red-lamp', [-1.165,1.267,-9.759], [-.858,1.36,-8.66], 53, 2],
);

function liveLenses() {
  const v=window.__game.player.visual;
  const {cars}=v.rig.train;
  const hit=c=>c.children.filter(o=>o.isMesh && !o.userData.shadowHull &&
      ['PlaneGeometry','CircleGeometry'].includes(o.geometry.type)).map(o=>({
    local:o.position.toArray(), normal:o.position.clone().set(0,0,1).applyQuaternion(o.quaternion).toArray(),
    kind:o.geometry.type, width:o.geometry.parameters.width, height:o.geometry.parameters.height,
  }));
  const bands=new Map();
  for (const [i,car] of cars.entries()) {
    car.traverse(o=>{
      const side=o.userData.trainWindows;
      if (side) bands.set(i, side.train.band.toArray());
    });
  }
  return {head:hit(cars[0]), tail:hit(cars[2]), bands:[...bands.values()], config:v.spec.train.lamps};
}

function verifyLenses(data) {
  if (check==='proposal') assert.deepEqual(data.config,suggested);
  for (const id of ['head','tail']) {
    const lens=data.config[id];
    assert.equal(data[id].length,2);
    for (const item of data[id]) {
      const d=id==='head'?1:-1;
      const [x,y,z]=item.local.map((v,i)=>v-.015*item.normal[i]);
      assert(Math.abs(Math.abs(x)-lens.x)<1.e-6 && Math.abs(y-lens.y)<1.e-6);
      assert(d*z>8.1 && d*item.normal[2]>.5);
      assert.equal(item.kind,lens.round?'CircleGeometry':'PlaneGeometry');
      if (!lens.round) assert.deepEqual([item.width,item.height],[lens.w,lens.h]);
    }
  }
  assert.equal(data.bands.length,3);
  for (const row of data.bands) assert.deepEqual(row,[...data.config.windows,data.config.windowLum]);
}

async function shoot() {
  const url = new URL((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
  assert(['localhost', '127.0.0.1'].includes(url.hostname));
  fs.mkdirSync(folder, { recursive:true });
  const browser = await chromium.launch({ executablePath, headless:true, args:[
    '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
  ] });
  try {
    const page = await browser.newPage({ viewport:{ width:1920, height:1080 } });
    page.setDefaultTimeout(120000);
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
        const data = await page.screenshot({ path:path.join(out, file), type:'jpeg', quality:97 });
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
      if (check==='proposal') {
        await page.evaluate(configuration=>{
          const spec=window.__game.garageCar.spec;
          if (spec.id!=='keikyu1000') throw Error('unexpected consist');
          spec.train.lamps=configuration;
        },suggested);
      }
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
      const lenses=check ? await page.evaluate(liveLenses) : undefined;
      if (lenses) {
        console.log('runtime',JSON.stringify(lenses));
        verifyLenses(lenses);
      }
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
          if (check && !targeted.has(name)) continue;
          if (!check && tod === 'night' && !['head','screen','tail','door','gap','crew','lamp','window','low','slots'].includes(name)) continue;
          await take(tod+'-'+name, { eye, at, focal, end, tod, steps:0 });
        }
      }
      let start, last;
      for (let i=0; !check && i<9; i++) {
        const state = await take('motion-'+i, { tod:'dawn', steps:i?15:12, speed:i?undefined:116,
          ...(i === 8 ? {} : { eye:[4.2, 2.97, 16.56], at:[0, 1.85, 7.84], focal:40, end:0 }) });
        if (!i) start = state.s;
        last = state.s;
      }
      if (!check) assert(last-start > 44, 'moving train');
      assert.deepEqual([...errors], []);
      const result = { api, quality, sha256:hash(source), tris, photos, check, lenses };
      fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(result, null, 2)+'\n');
      console.log(api, quality, line, tris, photos.length, 'views checked');
    }
  } finally {
    await browser.close();
  }
}
shoot().catch(error => { console.error(error); process.exitCode = 1; });
