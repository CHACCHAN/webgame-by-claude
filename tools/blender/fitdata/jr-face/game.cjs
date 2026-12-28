// Offline production preview. Compare the actual delivered E231 and 209 on the
// runway, keeping the game, weather, speed and cameras fixed. Use the
// gpu gate, API_PROXY=http://127.0.0.1:9, URL=http://127.0.0.1:4173/.
// node game.cjs out [models-dir]   QUERY=?webgl=1 to force WebGL 2.
// Preview each build separately. Use the matching public/models/trains directory.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const { restoreTrainGlb } = require(path.join(root, 'build/train-files.ts'));
const { createHash } = require('node:crypto');
const hash = buf => createHash('sha256').update(buf).digest('hex');
// PLAN=1 is a separate capture. Operate on the ephemeral page only.
const plan = process.env.PLAN === '1';
const quality = process.env.QUALITY || 'medium';
const gl = process.env.QUERY === '?webgl=1';
const [folder, dir = path.join(root, 'public/models/trains')] = process.argv.slice(2);
const all = [
  ['musashino', 'e231', '#f15a22'],
  ['sobu', 'e231-sobu', '#ffd400'],
  ['joban', 'e231-joban', '#339999'],
  ['tozai', 'e231-tozai', '#00b2e5'],
  ['kinkou', 'e231-kinkou', '#009900'],
  ['boso', 'jr209', '#0067c0'],
  ['nambu', 'jr209-nambu', '#f26622'],
];
const subset = process.env.LINES?.split(',');
const paints = subset ? all.filter(([n])=>subset.includes(n)) : all;
if (plan) {
  assert(['proposed-wg','proposed-gl'].includes(path.basename(folder)));
  assert.equal(quality,'medium');
  assert(paints.every(([l])=>['kinkou','boso','nambu'].includes(l)));
}
assert(paints.length && (!subset || paints.length === subset.length));
const frame = (page, count=8) => page.evaluate(async n => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, count);

function geometry(garage) {
  const game = window.__game;
  const vis = garage ? game.garageCar : game.player.visual;
  if (!['e231','jr209'].includes(vis.spec.id)) throw Error('wrong vehicle');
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
    // Game.applyTimeOfDay changes the environment. Also follow Game.setTime
    // and createRacer to switch the model's running lights and saloon.
    g.applyTimeOfDay(tod);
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
  const cabins = train.cars.map(c => {
    const glow = new Set();
    c.traverse(o => {
      const w = o.userData.trainWindows;
      if (w) glow.add(w.train.glow);
    });
    if (glow.size !== 1) throw Error('missing or inconsistent saloon lighting');
    return [...glow][0];
  });
  return { phase:g.phase, tod:g.timeOfDay, s:car.proj.s, speed:sim.speed*3.6, fov:g.camera.fov,
    lamps:[visual.lightLevel, ...cabins], projection:g.camera.projectionMatrix.toArray(),
    camera:g.camera.matrixWorld.toArray(), cars:train.cars.map(c=>c.matrixWorld.toArray()), width, height };
}

const views = [
  ['head', [3.92, 2.41, 18.42], [0, 1.94, 9.51], 46],
  ['screen', [-1.42, 2.55, 13.95], [0, 2.74, 9.77], 43],
  ['lamp', [-1.28, 3.12, 11.21], [-.733, 3.287, 9.57], 48],
  ['beam', [.2, 2.42, 21.58], [0, 1.92, 9.8], 60],
  ['coupler', [-1.2, .92, 13.75], [0, .875, 9.696], 46],
  ['corner', [-5., 2.7, 14.78], [0, 1.94, 8.49], 35],
  ['gap', [5.32, 1.88, -9.27], [1.24, 1.85, -10.], 21],
  ['door', [-6.53, 1.97, 6.72], [-1.45, 1.99, 5.96], 29],
  ['crew', [4.52, 2.32, 7.1], [1.45, 2.04, 7.83], 30],
  ['slots', [1.54, 1.1, 12.03], [.69, .69, 9.67], 47],
  ['blade', [1.99, 2.32, 11.85], [.36, 2.28, 9.75], 34],
  ['tail', [-2.85, 2.2, -19.67], [0, 1.86, -9.74], 50, 2],
  ['rear', [-1.2, .82, -13.29], [0, .714, -9.74], 42, 2],
  ['upper', [1.65, 4.33, 14.36], [0, 2.82, 9.68], 42],
];

// Reproduce the two parametric corrections in the browser's own data.
// The light meshes are built by the game at race entry. For the saloon,
// update the same per-object values the material reads on every draw.
async function verifyPlan(page, line) {
  const train = line==='kinkou' ? 'e231' : 'jr209';
  const values = await page.evaluate(train => {
    const g = window.__game, cars = g.player.visual.rig.train.cars;
    if (train==='jr209') {
      g.original.train.lamps = g.original.lamps;
      delete g.original;
    }
    return cars.map((car,i) => {
      const windows = [];
      car.traverse(o => {
        const w = o.userData.trainWindows;
        if (!w) return;
        if (train==='jr209') w.layout.x = 1/4.94;
        else if (i!==1) w.ends[i===0?'z':'w'] = 4.94/(6.08-4.94/2)-1;
        windows.push([w.layout.x,w.ends.z,w.ends.w,...w.train.band.toArray()]);
      });
      const lenses = car.children
        .filter(o=>o.isMesh && o.geometry.type==='PlaneGeometry' && Math.abs(o.position.z)>9.5)
        .map(o=>[...o.position.toArray(),o.geometry.parameters.width,o.geometry.parameters.height]);
      return { windows, lenses };
    });
  },train);
  for (const [i,{ windows,lenses }] of values.entries()) {
    const stretch = train==='e231' ? 4.94/(6.08-4.94/2)-1 : 0;
    const band = train==='e231' ? [1.95,2.90,.06] : [1.92,2.86,.06];
    assert(windows.length);
    for (const w of windows) assert.deepEqual(w,[1/4.94,i===0?stretch:0,i===2?stretch:0,...band]);
    if (i===1 || train!=='jr209') continue;
    const [x,w,h] = i===0 ? [.670,.190,.130] : [.910,.161,.126];
    assert.equal(lenses.length,2);
    assert(lenses[0][0]*lenses[1][0]<0);
    for (const [cx,cy,cz,width,height] of lenses) {
      assert(Math.abs(cz-(i===0 ? 9.854 : -9.848))<.002,'209 lens depth '+cz);
      assert(Math.abs(Math.abs(cx)-x)<.005 && Math.abs(cy-1.45)<.005, JSON.stringify(lenses));
      assert.deepEqual([width,height],[w,h]);
    }
  }
  console.log('proposed layout',line,JSON.stringify(values.map(v=>[v.windows[0],v.lenses])));
  return values.map(v=>v.lenses);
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
    // Production sends each line with one shared buffer. Keep the actual HTTP
    // bodies and reconstruct the standalone export before comparing its digest.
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
      const line = fs.readFileSync(path.resolve(dir, '../../../dist/models/trains', id+'.glb'));
      const uri = JSON.parse(line.subarray(20, 20+line.readUInt32LE(12))).buffers[2]?.uri;
      if (uri) assert(/^(?:e231|jr209)\.common-[a-f0-9]{8}\.glb$/.test(uri), uri);
      const delivery = Promise.all([receive(id+'.glb'), uri && receive(uri)])
        .then(([actual, common]) => {
          assert(actual.equals(line), 'wrong preview for '+id);
          return hash(common ? restoreTrainGlb(actual, common) : actual);
        }).catch(err => 'unavailable '+err.message);
      files.push({ label, carId:id.split('-')[0], color, source, tris, delivery });
    }
    await page.addInitScript(q => localStorage.setItem('touge-settings', JSON.stringify({ state:{
      quality:q, resolutionScale:1, courseId:'edwards', timeOfDay:'dawn',
      masterVolume:0, musicVolume:0, sfxVolume:0, controlsGuide:false, cornerGuide:false,
    }, version:1 })), quality);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout:240000 });
    const api = await page.evaluate(()=>window.__game.renderer.backend.isWebGPUBackend ? 'webgpu':'webgl2');
    assert.equal(api, gl ? 'webgl2' : 'webgpu');
    const adapter = await page.evaluate(() => {
      const render = window.__game.renderer;
      if (render.backend.isWebGPUBackend) {
        const card = render.backend.device?.adapterInfo;
        if (card?.isFallbackAdapter) throw Error('fallback WebGPU adapter');
        return [card?.vendor, card?.architecture, card?.description].filter(Boolean).join(' ');
      }
      const context = render.domElement.getContext('webgl2');
      const code = context.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL;
      return context.getParameter(code ?? context.RENDERER);
    });
    console.log(api, quality, 'adapter', adapter);
    assert(!/llvmpipe|swiftshader|software/i.test(adapter), adapter);
    await page.addStyleTag({ content:'.overlay,.hud,.touch-controls,.grains,.fs-toggle {display:none!important}' });
    for (const { label:line, carId, color, source, tris, delivery } of files) {
      const out = path.join(folder, line), photos = [];
      fs.mkdirSync(out, { recursive:true });
      async function shot(label, state) {
        // Matrix zoom and optical axis matter even with the same world
        // transform. Depth coordinates differ between WebGPU and WebGL.
        const focal = 1 / Math.tan(state.fov*Math.PI/360);
        assert(Math.abs(state.projection[5]-focal)<1e-10, 'vertical angle '+label);
        assert(Math.abs(state.projection[0]-focal*9/16)<1e-10, 'horizontal angle '+label);
        assert(Math.abs(state.projection[8])+Math.abs(state.projection[9])<1e-10);
        const file = label+'.jpg';
        await frame(page);
        const data = await page.screenshot({ path:path.join(out, file), timeout:120000, type:'jpeg', quality:97 });
        console.log(label, state?.s?.toFixed(3) ?? 'garage', state?.speed?.toFixed(2) ?? '');
        photos.push({ file, sha256:hash(data), ...state });
      }
      await page.evaluate(({ carId, color }) => {
        const g = window.__game;
        delete g.update;
        g.spy = g.lastChase = null;
        g.setPaused(false);
        g.camera.up.set(0, 1, 0);
        if (g.timeOfDay !== 'dawn') g.applyTimeOfDay('dawn');
        g.showGarage(carId, color);
      }, { carId, color });
      await page.waitForFunction(({ carId, color }) => {
        const g = window.__game;
        return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === carId && g.garageCar.color === color;
      }, { carId, color }, { timeout:180000 });
      assert.equal(await delivery, hash(source));
      assert.equal(await page.evaluate(()=>window.__game.garageCar.color), color);
      assert.deepEqual(await page.evaluate(geometry, true), tris);
      const garage = await page.evaluate(() => {
        const g = window.__game;
        g.garageAngle = .6;
        // Let the garage fit the actual model, at the same drag angle
        // every time. This view is checked separately from the runway.
        g.garageOrbit = { ...g.orbitFromSwing(), moved:true };
        g.garageFitFor.car = null;
        g.camera.fov = 38;
        g.camera.updateProjectionMatrix();
        g.update(0);
        g.update = () => {};
        g.garageCar.root.updateMatrixWorld(true);
        g.camera.updateMatrixWorld();
        return { phase:g.phase, tod:g.timeOfDay, fov:g.camera.fov, camera:g.camera.matrixWorld.toArray(),
          projection:g.camera.projectionMatrix.toArray(),
          cars:g.garageCar.rig.train.cars.map(c=>c.matrixWorld.toArray()) };
      });
      await shot('garage', garage);
      await page.evaluate(({ carId, color, plan }) => {
        const g = window.__game;
        delete g.update;
        if (plan && carId==='jr209') {
          const train = g.garageCar.spec.train;
          g.original = {train, lamps:train.lamps};
          train.lamps = { ...train.lamps,
            head:{ x:.670, y:1.45, w:.19, h:.13 }, tail:{ x:.91, y:1.45, w:.161, h:.126 } };
        }
        g.startRace({ mode:'time_attack', carId, color });
      }, { carId, color, plan });
      await page.waitForFunction(carId => {
        const g = window.__game;
        if (g.player?.sim.spec.id !== carId) return false;
        if (g.phase === 'countdown') g.countdownT = Math.min(g.countdownT, .01);
        return g.phase === 'racing';
      }, carId, { timeout:180000 });
      assert.equal(await page.evaluate(()=>window.__game.player.visual.color), color);
      assert.deepEqual(await page.evaluate(geometry, false), tris);
      const proposedLenses = plan ? await verifyPlan(page, line) : undefined;
      const take = async (label, options) => {
        const state = await page.evaluate(aim, options);
        assert.equal(state.phase, 'racing');
        assert.equal(state.tod, options.tod);
        assert.deepEqual(state.lamps, options.tod==='night' ? [1,1.5,1.5,1.5] : [.6,0,0,0]);
        assert.deepEqual([state.width, state.height], [1920,1080]);
        await shot(label, state);
        return state;
      };
      for (const tod of ['dawn', 'night']) {
        await take(tod+'-chase', { tod, steps:12, speed:0 });
        for (const [name, eye, at, focal, end=0] of views) {
          if (tod === 'night' && !['head','screen','tail','door','gap','crew'].includes(name)) continue;
          const y = carId === 'jr209' ? 1.45 : line === 'tozai' ? 1.439 : 1.367;
          const lens = name !== 'lamp' ? {} : line === 'kinkou' ?
            { eye:[-1.45,3.07,11.14], at:[-.91,3.317,9.72] } :
            { eye:[-1.54,1.71,11.27], at:[-.88,y,9.73] };
          await take(tod+'-'+name, { eye, at, focal, end, tod, steps:0, ...lens });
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
      const result = { api, adapter, quality, plan, proposedLenses, sha256:hash(source), tris, photos };
      fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(result, null, 2)+'\n');
      console.log(api, quality, line, tris, photos.length, 'views checked');
    }
  } finally {
    await browser.close();
  }
}
shoot().catch(error => { console.error(error); process.exitCode = 1; });
