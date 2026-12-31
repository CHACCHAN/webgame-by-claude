// Offline production preview. Compare the actual delivered Tobu 30000, 50000, 50050 and 50090 on the
// runway, keeping the game, weather, speed and cameras fixed. Use the
// gpu gate, API_PROXY=http://127.0.0.1:9, URL=http://127.0.0.1:4173/.
// node game.cjs out [models-dir]   QUERY=?webgl=1 to force WebGL 2.
// Preview each build separately with its public/models/trains directory.
// LINES=3,3i,5,5i,5t or a subset. LAMPS=1 repeats a few close-ups after
// changing only this page's in-memory lamp table, then restores it.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const { restoreTrainGlb } = require(path.join(root, 'build/train-files.ts'));
const { createHash } = require('node:crypto');
const hash = buf => createHash('sha256').update(buf).digest('hex');
const quality = process.env.QUALITY || 'medium';
const gl = process.env.QUERY === '?webgl=1';
const [folder, dir = path.join(root, 'public/models/trains')] = process.argv.slice(2);
const paints = [
  ['3', 'tobu30000', '#b91848'],
  ['3i', 'tobu30000-isesaki', '#b9184a'],
  ['5', 'tobu50000', '#f26522'],
  ['5i', 'tobu50000-isesaki', '#e85a1c'],
  ['5t', 'tobu50000-tj', '#1c47a3'],
].filter(([label]) => !process.env.LINES || process.env.LINES.split(',').includes(label));
assert(paints.length);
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
  // The preset alone changes the environment. Keep the actual player's
  // road grip, lamp level and passenger interiors in sync (Game.roamStage).
  if (g.timeOfDay !== tod) {
    g.applyTimeOfDay(tod);
    sim.gripScale = g.roadGrip;
  }
  visual.setHeadlights(g.env.preset.lampsOn > .5 ? 1 : .6);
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
  ['lamp', [-1.37, 1.49, 11.71], [-.924, 1.447, 9.777], 48],
  ['beam', [.2, 2.42, 21.58], [0, 1.92, 9.8], 60],
  ['coupler', [-1.2, .92, 13.75], [0, .875, 9.696], 46],
  ['corner', [-5., 2.7, 14.78], [0, 1.94, 8.49], 35],
  ['gap', [5.32, 1.88, -9.27], [1.24, 1.85, -10.], 21],
  ['door', [-5.69, 1.97, 7.42], [-1.38, 1.99, 7.16], 32],
  ['crew', [4.62, 2.32, 8.09], [1.38, 2.04, 8.59], 30],
  ['slots', [1.54, 1.1, 12.03], [.69, .69, 9.67], 47],
  ['blade', [1.99, 2.32, 11.85], [.36, 2.28, 9.75], 34],
  ['tail', [-2.85, 2.2, -19.67], [0, 1.86, -9.74], 50, 2],
  ['red', [1.36, 1.40, -11.85], [.95, 1.436, -9.74], 51, 2],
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
    // The host may block on unrelated disk writes beyond the default
    // 30 s during a screenshot. Keep the same pose and expose only once.
    page.setDefaultTimeout(180000);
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
    // Watch the response bodies, including the common portion used by
    // several variants. The reconstructed GLB must match the local one.
    const network = new Map();
    function receive(name) {
      if (!network.has(name)) {
        const request = page.waitForResponse(r => new URL(r.url()).pathname === '/models/trains/'+name && r.ok(),
          { timeout:420000 }).then(r => r.body());
        network.set(name, request);
      }
      return network.get(name);
    }
    for (const [label, variant, color] of paints) {
      const id = variant.split('-')[0];
      const source = fs.readFileSync(path.join(dir, variant+'.glb'));
      const gltf = JSON.parse(source.subarray(20, 20+source.readUInt32LE(12)));
      const tris = [0, 0, 0];
      for (const n of gltf.nodes) {
        if (n.mesh == null) continue;
        for (const p of gltf.meshes[n.mesh].primitives) tris[Number(n.name[3])] += gltf.accessors[p.indices].count/3;
      }
      const line = fs.readFileSync(path.resolve(dir, '../../../dist/models/trains', variant+'.glb'));
      const uri = JSON.parse(line.subarray(20, 20+line.readUInt32LE(12))).buffers[2]?.uri;
      if (uri) {
        assert(/^tobu[35]0000\.common-[a-f0-9]{8}\.glb$/.test(uri), uri);
        assert(uri.startsWith(id+'.'));
      }
      const delivery = Promise.all([receive(variant+'.glb'), uri && receive(uri)])
        .then(([actual, common]) => {
          assert(actual.equals(line), 'wrong preview for '+variant);
          return {
            hash:hash(common ? restoreTrainGlb(actual, common) : actual),
            line:actual.length, common:common?.length ?? 0, uri,
          };
        }).catch(err => 'unavailable '+err.message);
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
    const gpu = await page.evaluate(() => {
      const { renderer } = window.__game;
      if (renderer.backend.isWebGPUBackend) {
        const info = renderer.backend.device?.adapterInfo;
        if (info?.isFallbackAdapter) throw Error('fallback adapter');
        return [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ');
      }
      const gl = renderer.domElement.getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    assert(!/swiftshader|software|llvmpipe/i.test(gpu), 'software renderer '+gpu);
    console.log('renderer', api, gpu);
    await page.addStyleTag({ content:'.overlay,.hud,.touch-controls,.grains,.fs-toggle {display:none!important}' });
    for (const { label:line, id, color, source, tris, delivery } of files) {
      const out = path.join(folder, line), photos = [];
      fs.mkdirSync(out, { recursive:true });
      async function shot(label, state) {
        const file = label+'.jpg';
        await frame(page);
        const lighting = await page.evaluate(() => {
          const g = window.__game;
          const visual = g.phase === 'garage' ? g.garageCar : g.player.visual;
          const interiors = visual.rig.train.cars.map(car => {
            const levels = new Set();
            car.traverse(o => {
              const windows = o.userData.trainWindows;
              if (windows) levels.add(windows.train.glow);
            });
            if (levels.size !== 1) throw Error('ambiguous saloon lighting');
            return [...levels][0];
          });
          return {
            lightLevel:visual.lightLevel, interiors,
            projection:g.camera.projectionMatrix.toArray(), view:g.camera.matrixWorld.toArray(),
          };
        });
        const night = state.tod === 'night';
        assert.equal(lighting.lightLevel, night ? 1 : state.phase === 'garage' ? .5 : .6, label);
        assert.deepEqual(lighting.interiors, Array(3).fill(night ? 1.5 : 0), label);
        const { projection, view } = lighting;
        assert(view.every((v,i)=>Math.abs(v-state.camera[i])<1e-12), 'camera moved before '+label);
        // Check the live projection used by the renderer. Setting just
        // the fov field does not refresh the lens on a Three camera.
        const scale = 1/Math.tan(state.fov*Math.PI/360);
        assert(Math.abs(projection[5]-scale)<1e-12 && Math.abs(projection[0]-scale*9/16)<1e-12,
          'stale projection '+label+' at '+state.fov+' deg: '+projection);
        assert(projection[8]===0 && projection[9]===0, 'off-centre projection '+label);
        delete lighting.view;
        const data = await page.screenshot({ path:path.join(out, file), type:'jpeg', quality:97, timeout:180000 });
        console.log(label, state?.s?.toFixed(3) ?? 'garage', state?.speed?.toFixed(2) ?? '');
        photos.push({ file, sha256:hash(data), ...state, ...lighting });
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
      const bytes = await delivery;
      assert.equal(bytes.hash, hash(source), typeof bytes === 'string' ? bytes : line);
      console.log('delivery', line, bytes.line, '+', bytes.common, 'bytes', bytes.uri || 'direct');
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
          if (tod === 'night' && !['head','screen','tail','door','gap','crew','lamp','red'].includes(name)) continue;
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
      if (process.env.LAMPS === '1') {
        // Keep these separate from the unmodified production frames.
        // The live table belongs only to this disposable browser page.
        const lampTable = id === 'tobu30000' ? {
          head:line === '3i' ? { x:.824, y:1.455, w:.089, h:.089, round:true }
            : { x:.824, y:1.455, w:.12, h:.095 },
          tail:{ x:1.055, y:1.455, w:.13, h:.087 }, windows:[1.949,2.94],
        } : {
          head:{ x:.846, y:1.331, w:.095, h:.095, round:true },
          tail:{ x:1.066, y:1.331, w:.128, h:.071 }, windows:[1.931,2.889],
        };
        await page.evaluate(({ id, color, lampTable }) => {
          const g = window.__game;
          delete g.update;
          g.spy = g.lastChase = null;
          g.camera.up.set(0,1,0);
          g.trainInfo = g.player.visual.spec.train;
          g.priorLayout = g.trainInfo.lamps;
          g.trainInfo.lamps = { ...g.trainInfo.lamps, ...lampTable };
          g.showGarage(id, color);
        }, { id, color, lampTable });
        await page.waitForFunction(id => {
          const g = window.__game;
          return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === id;
        }, id, { timeout:180000 });
        await page.evaluate(({id, color}) => {
          window.__game.startRace({ mode:'time_attack', carId:id, color });
        }, {id, color});
        await page.waitForFunction(id => {
          const g = window.__game;
          if (g.player?.sim.spec.id !== id) return false;
          if (g.phase === 'countdown') g.countdownT = Math.min(g.countdownT, .01);
          return g.phase === 'racing';
        }, id, {timeout:180000});
        assert.deepEqual(await page.evaluate(geometry, { garage:false, id }), tris);
        const { lenses, bands } = await page.evaluate(() => {
          const g = window.__game;
          const cars = g.player.visual.rig.train.cars;
          g.trainInfo.lamps = g.priorLayout;
          const bands = cars.map(car => {
            const values = new Set();
            car.traverse(o => {
              const windows = o.userData.trainWindows;
              if (windows) values.add(windows.train.band.toArray().join(','));
            });
            return [...values];
          });
          const lenses = [0,2].map(i => cars[i].children.filter(o =>
            o.isMesh && ['CircleGeometry','PlaneGeometry'].includes(o.geometry.type) &&
            Math.abs(o.position.z) > 9.5).map(o => o.position.toArray()));
          return { lenses, bands };
        });
        assert.deepEqual(bands, Array(3).fill([[...lampTable.windows,.06].join(',')]));
        for (const [i, l] of lenses.entries()) {
          const part = i ? lampTable.tail : lampTable.head;
          assert.equal(l.filter(([x,y]) => Math.abs(Math.abs(x)-part.x)<.005 &&
            Math.abs(y-part.y)<.005).length, 2, JSON.stringify(l));
        }
        console.log('proposed lamps', line, JSON.stringify(lenses));
        for (const tod of ['dawn','night']) {
          await page.evaluate(aim, { tod, steps:12, speed:0 });
          for (const [name, eye, at, focal, end=0] of views) {
            if (['head','lamp','red','tail'].includes(name) || (tod === 'night' && ['door','gap'].includes(name)))
              await take('aligned-'+tod+'-'+name, { eye, at, focal, end, tod, steps:0 });
          }
        }
      }
      assert.deepEqual([...errors], []);
      const result = { api, gpu, quality, sha256:hash(source), delivery:bytes, tris, photos };
      fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(result, null, 2)+'\n');
      console.log(api, quality, line, tris, photos.length, 'views checked');
    }
  } finally {
    await browser.close();
  }
}
shoot().catch(error => { console.error(error); process.exitCode = 1; });
