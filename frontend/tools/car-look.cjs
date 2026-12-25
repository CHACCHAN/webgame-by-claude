// Pictures of one vehicle where it is played: the chase camera's view of it and views from beside it, cut out 1:1, in the
// town, on a course and in the garage, by night, rain and dawn, in one browser on the GPU (what its paint, glass, lamps and
// tyres look like there; `car-sheet.cjs` makes the sheet a new model is judged by).
//   URL=http://127.0.0.1:4173/ CAR=r34 PLACES=kabuki,garage TOD=night node tools/car-look.cjs <out dir>
// PLACES: names of the list below (the town's streets), `garage`, or a course and a place on it, `kirifuri-lakeside@2360`.
// VIEWS (default chase,rear34,front34,side): `chase` is the picture as one plays, 1920×1080 whole; the others stand in the
// vehicle's own frame (left, up, forward from the ground between the axles) and are cut to CUT (960x540) round the middle.
// Env: COLOR, QUALITY (ultra), QUERY (?webgl=1), SET (JSON over the settings), TRY (JSON [[name, js], …]: the same views again after each
// piece of code, with `g` the game), PASSES=<s> (GPU time per pass, WebGPU), DRIVE=<n>,<m> (n pictures of each view, the car moved m metres
// on between them), MOTION=<n>,<km/h> (instead: the vehicle rolls, the camera with it, and n frames one after another, a sixtieth of a second
// each: what a picture standing still never shows), EVAL (js run once at the start of each place), PROBE=1 (also the cube the vehicle mirrors, its six layers as raw half floats, and where
// the vehicle and the cube's middle are: <place>-<tod>-probe.{bin,json}, for a render of the same thing elsewhere).
// Output: <out dir>/<place>-<tod>-<view>[-<try>].png. Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`.
const { chromium, executablePath } = require('./browser.cjs');
const { instrument } = require('./perf-pass.cjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT) {
  console.error('usage: CAR=r34 PLACES=kabuki,garage TOD=night node tools/car-look.cjs <out dir>');
  process.exit(1);
}
const env = process.env, list = (s) => s.split(',').filter(Boolean);
const PASSES = +(env.PASSES || 0), QUERY = env.QUERY || '';
const URL_ = (env.URL || 'http://127.0.0.1:4173/') + QUERY + (PASSES ? `${QUERY ? '&' : '?'}gputime=1` : '');
const CAR = env.CAR || 'r34', PLACES = list(env.PLACES || 'kabuki'), TODS = list(env.TOD || 'night'), VIEWS = list(env.VIEWS || 'chase,rear34,front34,side');
const TRY = env.TRY ? JSON.parse(env.TRY) : [], [CW, CH] = (env.CUT || '960x540').split('x').map(Number);
const [ROLL, SPEED] = (env.MOTION || '0,0').split(',').map(Number);
const [STEPS, STEP] = (env.DRIVE || '1,0').split(',').map(Number);
const W = 1920, H = 1080;

/** streets of the town: x, z, heading */
const TOWN = {
  kabuki: [-758.94, 662.87, 2.855666540860416],
  kuyaku: [-500.92, 477.22, 2.9468148888072303],
  shinjukudori: [-380.43, 1064.63, -2.0891157672148566],
  shinjuku3: [-175.34, 1179.65, -2.086087834581442],
  chuo: [-1263.45, 996.01, -1.4483691734290758],
  tocho: [-1623.35, 1011.38, 0.19040877397584446],
  koshu: [-890.53, 1223.78, -1.2814744564859013],
  kagura: [3074.06, 18.33, -2.0882840677690053],
  meiji: [-388.49, 864.94, -0.4527245081950737],
  shokuan: [-506.2, 194.11, -1.5394866512080159],
};
/** from, at: left, up, forward (m) */
const VIEW = {
  chase: null,
  rear34: [[2.7, 1.3, -4.3], [0, 0.6, -0.35]],
  front34: [[2.7, 1.2, 4.3], [0, 0.55, 0.35]],
  side: [[5.4, 0.9, 0], [0, 0.62, 0]],
  rear: [[0, 1.0, -5.2], [0, 0.66, 0]],
  front: [[0, 0.95, 5.2], [0, 0.6, 0]],
  tail: [[1.1, 0.95, -3.4], [0.45, 0.7, -2.1]],
  head: [[1.2, 0.85, 3.2], [0.6, 0.6, 1.95]],
  wheel: [[2.1, 0.55, 1.85], [0.86, 0.36, 1.3]],
  door: [[2.75, 1.2, 0.85], [0.86, 0.72, 0.1]],
  top: [[1.6, 2.6, -3.6], [0, 0.8, 0]],
  hood: [[-1.4, 1.7, 3.7], [0, 0.7, 0.9]],
  foot: [[1.9, 0.3, 1.5], [0.86, 0.12, 1.3]],
  far: [[4.5, 1.6, -11], [0, 0.8, 0]],
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const args = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', ...(PASSES ? ['--enable-webgpu-developer-features', '--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])];
  const browser = await chromium.launch({ executablePath, headless: true, args });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage(), seen = new Set();
  const say = (t) => {
    if (seen.has(t.slice(0, 160))) return;
    seen.add(t.slice(0, 160)), console.error('ERROR', t.slice(0, 1500)), (process.exitCode = 1);
  };
  page.on('pageerror', (e) => say(e.stack || e.message));
  page.on('console', (m) => {
    const t = m.text();
    if (/net::ERR_FAILED|Failed to load resource/.test(t)) return;
    if (m.type() === 'error' || /validation|invalid|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(t)) say(t);
  });
  const settings = { quality: env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: TODS[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', controlsGuide: false, cornerGuide: false, showFps: false, ...(env.SET ? JSON.parse(env.SET) : {}) };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, .fs-toggle { display: none !important; }' });
  const frames = (n) => page.evaluate((k) => new Promise((res) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : res());
    f();
  }), n);

  const shoot = async (name, tod, visual, tail = '') => {
    for (const view of VIEWS) {
      if (!(view in VIEW) || (name === 'garage' && view === 'chase')) continue;
      for (let k = 0; k < STEPS; k++) {
        await page.evaluate(([v, k, step, garage]) => {
          const g = window.__game, V = g.camera.position.constructor, visual = garage ? g.garageCar : g.player.visual;
          // (nobody walks through a picture of a car; the one as it is played has everybody)
          if (g.city?.people) g.city.people.group.visible = !v;
          const place = (q) => new V(q[0], q[1] - visual.rideHeight, q[2]).applyQuaternion(visual.root.quaternion).add(visual.root.position);
          const off = new V(0, 0, k * step).applyQuaternion(visual.root.quaternion);
          g.spy = v ? { from: place(v[0]).add(off), at: place(v[1]).add(off) } : null;
          if (!v) g.chase.reset?.();
        }, [VIEW[view], k, STEP, name === 'garage']);
        await frames(k ? 3 : view === 'chase' ? 90 : 40);
        const png = await page.screenshot({ type: 'png' });
        const file = path.join(OUT, `${name}-${tod}-${view}${STEPS > 1 ? `-${k}` : ''}${tail}.png`);
        if (view === 'chase') fs.writeFileSync(file, png);
        else await sharp(png).extract({ left: (W - CW) / 2, top: (H - CH) / 2, width: CW, height: CH }).toFile(file);
      }
      if (PASSES) console.log(name, tod, view + tail), await passes(page);
    }
  };

  /** the vehicle on the move, frame by frame: the game's loop is stepped by hand, one step a picture */
  const roll = async (name, tod) => {
    for (const view of VIEWS) {
      if (!(view in VIEW)) continue;
      await page.evaluate(([v, speed]) => {
        const g = window.__game, V = g.camera.position.constructor, sim = g.player.sim, visual = g.player.visual, own = Object.getPrototypeOf(g).update.bind(g);
        if (g.city?.people) g.city.people.group.visible = !v;
        window.__loop ??= g.renderer.getAnimationLoop();
        g.update = () => {};
        g.setPaused(false);
        const way = new V(0, 0, speed).applyQuaternion(visual.root.quaternion);
        sim.body.setLinvel({ x: way.x, y: way.y, z: way.z }, true);
        const place = (q) => new V(q[0], q[1] - visual.rideHeight, q[2]).applyQuaternion(visual.root.quaternion).add(visual.root.position);
        window.__one = (ms) => {
          own(1 / 60);
          g.spy = v ? { from: place(v[0]), at: place(v[1]) } : null;
          window.__loop(ms);
        };
        if (!v) g.chase.reset?.();
        return new Promise((res) => {
          let i = 0;
          g.renderer.setAnimationLoop((ms) => {
            window.__one(ms);
            if (++i >= 40) g.renderer.setAnimationLoop(null), res();
          });
        });
      }, [VIEW[view], SPEED / 3.6]);
      for (let k = 0; k < ROLL; k++) {
        const png = await page.screenshot({ type: 'png' }), file = path.join(OUT, `${name}-${tod}-${view}-m${k}.png`);
        if (view === 'chase') await sharp(png).extract({ left: 660, top: 560, width: 600, height: 400 }).toFile(file);
        else await sharp(png).extract({ left: (W - CW) / 2, top: (H - CH) / 2, width: CW, height: CH }).toFile(file);
        await page.evaluate(() => new Promise((res) => window.__game.renderer.setAnimationLoop((ms) => (window.__one(ms), window.__game.renderer.setAnimationLoop(null), res()))));
      }
      await page.evaluate(() => {
        delete window.__game.update;
        window.__game.renderer.setAnimationLoop(window.__loop);
      });
    }
  };

  let where = null;
  for (const name of PLACES) {
    const t0 = Date.now(), course = name.split('@');
    if (name === 'garage') {
      await page.evaluate(([car, color]) => window.__game.showGarage(car, color), [CAR, env.COLOR]);
      await page.waitForFunction((car) => window.__game.garageCar?.spec.id === car && !window.__game.garagePending, CAR, { timeout: 120000 });
    } else if (TOWN[name]) {
      if (where !== 'town') {
        await page.evaluate(async ([car, color]) => {
          const g = window.__game;
          await g.switchCourse('shinjuku');
          g.startRoam({ carId: car, color });
        }, [CAR, env.COLOR]);
        await page.waitForFunction(() => window.__game.phase === 'roam', null, { timeout: 180000 });
      }
    } else {
      await page.evaluate(async ([id, car, color]) => {
        const g = window.__game;
        await g.switchCourse(id);
        g.startRace({ mode: 'time_attack', carId: car, color });
        g.countdownT = 0.01;
      }, [course[0], CAR, env.COLOR]);
      await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
    }
    where = TOWN[name] ? 'town' : name;
    for (const tod of TODS) {
      await page.evaluate((t) => {
        const g = window.__game;
        g.applyTimeOfDay(t);
        // (a course's vehicle was given its lamps at the start of the race, for the time of day it had then)
        if (g.phase === 'racing') g.player.visual.setHeadlights(g.env.preset.lampsOn > 0.5 ? 1 : 0.6);
      }, tod);
      if (TOWN[name]) {
        await page.evaluate(async ([x, z, heading]) => {
          const g = window.__game, V = g.camera.position.constructor;
          g.setPaused(false);
          g.spy = { from: new V(x, g.terrain.heightAt(x, z) + 3, z), at: new V(x + Math.sin(heading) * 9, g.terrain.heightAt(x, z) + 1, z + Math.cos(heading) * 9) };
          await g.city.gather(x, z, g.city.quality.reach.near);
          g.startRoam({ carId: g.player.sim.spec.id, color: g.player.visual.color, at: { x, z, heading } });
          g.city.physics.round([{ x, z }]);
        }, TOWN[name]);
        await frames(60);
      } else if (name !== 'garage') {
        await page.evaluate((s) => {
          const g = window.__game;
          g.setPaused(true);
          g.player.sim.resetOnTrack(s, 0);
          g.player.proj.index = -1;
          g.chase.reset();
          g.setPaused(false);
          for (let i = 0; i < 45; i++) g.update(1 / 60);
          g.setPaused(true);
          g.update(1 / 60);
        }, +(course[1] || 0));
      }
      if (env.EVAL) console.log(await page.evaluate((code) => new Function('g', code)(window.__game), env.EVAL));
      if (ROLL) {
        await roll(name, tod);
        continue;
      }
      await shoot(name, tod);
      if (env.PROBE) await probe(page, path.join(OUT, `${name}-${tod}-probe`), name === 'garage');
      for (const [label, js] of TRY) {
        const said = await page.evaluate((code) => new Function('g', code)(window.__game), js);
        if (said !== undefined && said !== null) console.log(` ${label}: ${JSON.stringify(said)}`);
        await shoot(name, tod, null, `-${label}`);
      }
    }
    console.log(name, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

/** the reflection probe's cube and how the vehicle stands to it */
async function probe(page, file, garage) {
  const { faces, ...at } = await page.evaluate(async (garage) => {
    const g = window.__game, cube = g.reflections.cube, visual = garage ? g.garageCar : g.player.visual, faces = [];
    if (!cube) return { faces };
    for (let k = 0; k < 6; k++) {
      const a = await g.renderer.readRenderTargetPixelsAsync(cube, 0, 0, cube.width, cube.height, 0, k);
      const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      let s = '';
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      faces.push(btoa(s));
    }
    const root = visual.rig.root;
    root.updateWorldMatrix(true, false);
    return { faces, size: cube.width, middle: g.reflections.middle?.toArray(), vehicle: root.matrixWorld.toArray(), exposure: g.renderer.toneMappingExposure, fov: g.camera.fov, webgpu: !!g.renderer.backend.isWebGPUBackend };
  }, garage);
  fs.writeFileSync(`${file}.bin`, Buffer.concat(faces.map((f) => Buffer.from(f, 'base64'))));
  fs.writeFileSync(`${file}.json`, JSON.stringify(at));
}

/** the GPU's time for each pass of the picture that stands, averaged over PASSES seconds */
async function passes(page) {
  await page.evaluate(instrument);
  await page.waitForTimeout(PASSES * 1000);
  const { n, rows } = await page.evaluate(() => {
    const P = window.__pass, b = window.__game.renderer.backend;
    P.on = false;
    delete b.beginRender; // (the next view wraps it anew)
    const most = Math.max(1, ...P.order.map((l) => P.n[l]));
    return { n: most, rows: P.order.map((l) => [l, P.sum[l] / most, P.n[l] / most]) };
  });
  console.log(`  GPU ${rows.reduce((a, r) => a + r[1], 0).toFixed(2)} ms (${n} frames)`);
  for (const [l, ms, share] of rows.filter((r) => r[1] > 0.02)) console.log(`  ${ms.toFixed(3).padStart(7)} ms  ${l}${share < 0.99 ? `  (${Math.round(share * 100)} % of frames)` : ''}`);
}
