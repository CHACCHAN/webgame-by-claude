// Pictures of the free mode's town from where you say, on the GPU, and what it costs there.
//   URL=http://127.0.0.1:4173/ TOD=night,dawn VIEWS=<JSON or @file> node tools/city-look.cjs <out dir>
// A view is [label, [x, up, z], [x, up, z], optional {car: [x, z, heading, optional road elevation in metres], on: 'road' | 'walk'}]: from, at, metres from
// the town's origin (+x east, +z south), `up` over the ground there, in quotes ("32.5") over the sea: on a bridge, in a
// tunnel. With `fov` (degrees, vertical) the spy keeps the same projection even if a car rolls. With `on` the eye goes to the nearest open place of
// that kind of ground; with `tod` (['night']) it is taken at those times of day only. With `car` the vehicle is put there first (else it stands where it was). Env: QUALITY (ultra), W / H (1600×900), CAR (r34), COLOR, SET (JSON merged into the settings), QUERY
// ('?webgl=1'), ONLY (labels), COST=1 (frame time per view), PASSES=<seconds> (GPU time per pass and view, WebGPU), TRY (JSON [[name, js], …]: another picture of each view
// after each piece of code, with `g` the game and `t` = `g.city.tune`; what it returns is printed), PICK='x,y x,y' (what stands at these pixels: the
// nearest faces with their mesh, distance, place, and a wall's `face` and `grid`).
// CLOCK=1798099792 fixes the street traffic clock, as in perf-pair.cjs.
// A view can override CLOCK with `clock` in seconds. `watch` lists walker IDs to locate in that frame.
// Both require CLOCK. With `framed` every watched walker must be drawn with the chest inside the frame.
// With `watchCars` the selected traffic IDs report their positions and headings (rad).
// The entry module, renderer and finer flag identify the asset and which
// street mesh was built. On WebGL 2 even ultra uses the simpler geometry.
// Still check the picture for occlusion by a wall, another vehicle or a person.
// SWIFTSHADER=1 runs Chromium via WebGL 2 and waits for all requested tiles instead of idling for 120 frames. No GPU timings.
// Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`; /api is also aborted in the browser.
const { chromium, executablePath } = require('./browser.cjs');
const { instrument } = require('./perf-pass.cjs');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT || !process.env.VIEWS) {
  console.error('usage: VIEWS=<JSON or @file> [TOD=night,dawn] node tools/city-look.cjs <out dir>');
  process.exit(1);
}
const software = process.env.SWIFTSHADER === '1', clock = process.env.CLOCK === undefined ? null : Number(process.env.CLOCK);
if (clock !== null && !Number.isFinite(clock)) throw Error('CLOCK must specify seconds');
const PASSES = +(process.env.PASSES || 0), QUERY = process.env.QUERY || (software ? '?webgl=1' : '');
const URL_ = (process.env.URL || 'http://127.0.0.1:4173/') + QUERY + (PASSES ? `${QUERY ? '&' : '?'}gputime=1` : '');
const W = +(process.env.W || 1600), H = +(process.env.H || 900), SET = process.env.SET ? JSON.parse(process.env.SET) : {};
const PICK = (process.env.PICK || '').split(' ').filter(Boolean).map((p) => p.split(',').map(Number));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null, COST = !!process.env.COST;
const TRY = process.env.TRY ? JSON.parse(process.env.TRY) : [];
const VIEWS = JSON.parse(process.env.VIEWS.startsWith('@') ? fs.readFileSync(process.env.VIEWS.slice(1), 'utf8') : process.env.VIEWS);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (software && (PASSES || COST)) throw Error('Use a hardware browser to time the town');
  const args = software ? [
    '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
  ] : ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', ...(PASSES ? ['--enable-webgpu-developer-features', '--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])];
  const browser = await chromium.launch({ executablePath: software ? chromium.executablePath() : executablePath, headless: true, args });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.route((url) => /^\/(?:api|app|tts)(?:\/|$)/.test(url.pathname), (r) => r.abort());
  const page = await ctx.newPage(), seen = new Set();
  if (software) page.setDefaultTimeout(180000);
  const say = (kind, t) => {
    const k = t.slice(0, 160);
    if (seen.has(k)) return;
    seen.add(k), console.error(kind, t.slice(0, 1500)), (process.exitCode = 1);
  };
  require('./asset-errors.cjs')(page, (t) => say('ASSET', t));
  page.on('pageerror', (e) => say('PAGE ERROR', e.stack || e.message));
  page.on('console', (m) => {
    const t = m.text();
    if (/net::ERR_FAILED|Failed to load resource/.test(t)) return;
    if (m.type() === 'error' || /validation|invalid|pipeline creation failed|THREE\.(TSL|WebGPU|AttributeNode)|draw with an index count of 0/i.test(t)) say(m.type(), t);
    else if (m.type() === 'warning') console.warn(t.slice(0, 300));
  });
  const tods = (process.env.TOD || 'night').split(',');
  const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: tods[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: software ? 'shinjuku' : 'oboro-downhill', controlsGuide: false, cornerGuide: false, showFps: false, ...SET };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  const entry = await page.evaluate(() => {
    const src = document.querySelector('script[type="module"][src]')?.src;
    return src ? new URL(src).pathname.split('/').pop() : null;
  });
  if (software) console.log('SwiftShader', W, H, settings.quality, 'clock', clock);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: software ? 600000 : 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains { display: none !important; }' });
  const t0 = Date.now();
  await page.evaluate(async ([car, color, tick]) => {
    const g = window.__game;
    await g.switchCourse('shinjuku');
    if (tick !== null) {
      window.__streetSecond = tick;
      Object.defineProperty(g.city.life, 'now', { get: () => window.__streetSecond, set() {}, configurable: true });
      g.city.clock = () => window.__streetSecond * 1000;
    }
    g.startRoam({ carId: car, color });
  }, [process.env.CAR || 'r34', process.env.COLOR, clock]);
  await page.waitForFunction(() => window.__game.phase === 'roam', null, { timeout: 180000 });
  console.log(`the town stands after ${((Date.now() - t0) / 1000).toFixed(1)} s`, await page.evaluate(() => (window.__game.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2')));
  for (const tod of tods) {
    await page.evaluate((t) => window.__game.applyTimeOfDay(t), tod);
    for (const [label, from, at, opt = {}] of VIEWS) {
      if ((ONLY && !ONLY.includes(label)) || (opt.tod && !opt.tod.includes(tod))) continue;
      if (opt.clock !== undefined && (clock === null || !Number.isFinite(opt.clock))) throw Error('Per-view clock needs seconds and CLOCK');
      if (opt.watch !== undefined && (clock === null || !Array.isArray(opt.watch) || !opt.watch.every(Number.isSafeInteger)))
        throw Error('watch needs walker IDs and CLOCK');
      if (opt.watchCars !== undefined && (clock === null || !Array.isArray(opt.watchCars) || !opt.watchCars.every(Number.isSafeInteger)))
        throw Error('watchCars needs vehicle IDs and CLOCK');
      if (opt.framed && !opt.watch?.length && !opt.watchCars?.length) throw Error('framed needs walker or vehicle IDs');
      const started = Date.now();
      const info = await page.evaluate(async ([f, a, o, cost, swift, tick]) => {
        const hold = tick !== null;
        const g = window.__game, V = g.camera.position.constructor, up = (p) => new V(p[0], typeof p[1] === 'string' ? +p[1] : g.terrain.heightAt(p[0], p[2]) + p[1], p[2]);
        const frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
        g.setPaused(false);
        if (window.__cityChase) {
          g.chase.update = window.__cityChase;
          delete window.__cityChase;
        }
        if (o.fov !== undefined) {
          if (!(o.fov >= 10 && o.fov <= 110)) throw Error('Invalid vertical field of view');
          window.__cityChase = g.chase.update;
          g.chase.update = () => {
            g.camera.up.set(0, 1, 0);
            if (g.camera.fov !== o.fov) {
              g.camera.fov = o.fov;
              g.camera.updateProjectionMatrix();
            }
          };
          g.chase.update();
        }
        g.spy = { from: up(f), at: up(a) };
        await frames(3);
        const { near, far } = g.city.quality.reach;
        if (hold) {
          // A walker reported after the initial gather fades in over 0.625 s.
          // Starting at the final time would leave those people invisible.
          window.__streetSecond = tick - 0.8;
          g.city.life.jump(f[0], f[2]);
          g.city.people?.jump(f[0], f[2], window.__streetSecond);
          if (o.watch) await frames(2); // let the frame observe the clock jump before gathering
        }
        // CityStream.progress counts up to r near and 2r far, each clamped to the preset.
        const radius = swift ? Math.max(near, far / 2) : near;
        await g.city.gather(f[0], f[2], radius);
        if (o.on) {
          const kind = { road: 0, walk: 1 }[o.on], clear = o.on === 'road' ? 1.5 : 0.5, P = g.city.physics;
          const open = (x, z) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => P.kindAt(x + a * clear, z + b * clear) === kind);
          search: for (let r = 0; r < 60; r += 0.5) for (let k = 0, n = Math.max(1, Math.round(r * 8)); k < n; k++) {
            const x = f[0] + r * Math.cos((k / n) * 2 * Math.PI), z = f[2] + r * Math.sin((k / n) * 2 * Math.PI);
            if (open(x, z)) { f = [x, f[1], z]; break search; }
          }
        }
        g.spy = { from: up(f), at: up(a) };
        if (swift && o.on && g.city.stream.progress(f[0], f[2], radius)[0]) await g.city.gather(f[0], f[2], radius);
        if (o.car) {
          g.startRoam({ carId: g.player.sim.spec.id, color: g.player.visual.color, at: { x: o.car[0], z: o.car[1], heading: o.car[2], y: o.car[3] } });
          g.city.physics.round([{ x: o.car[0], z: o.car[1] }]);
        }
        if (o.watch) {
          const p = g.city.people;
          if (!p?.view || p.posed.length) throw Error('No live people in this view');
          const until = performance.now() + 10000;
          while (p.heard !== p.serial && performance.now() < until && !p.stats.error) await frames(2);
          if (p.heard !== p.serial) throw Error('No answer from the pedestrian worker');
        }
        if (hold) for (let k = 7; k >= 0; k--) {
          window.__streetSecond = tick - k / 10;
          await frames(1);
        }
        await frames(swift ? (hold ? 1 : 6) : 70);
        // (the finer light of quality ultra comes from its own workers, tile by tile)
        for (const end = performance.now() + 15000; g.city.finer && !g.city.finer.lit(f[0], f[2], 150) && performance.now() < end; ) await frames(5);
        await frames(swift ? (hold ? 1 : 4) : 50);
        if (swift && g.city.stream.progress(f[0], f[2], radius)[0]) throw Error('Missing tiles at the camera');
        const out = { at: [Math.round(f[0]), Math.round(f[2])], near: g.city.stream.near.size, far: g.city.stream.far.size, lamps: g.city.lamps.list.length, reach: Math.round(g.city.lamps.reach), draws: g.renderer.info.render.drawCalls, triangles: g.renderer.info.render.triangles, errors: g.city.stream.stats.errors, worst: Math.round(g.city.stream.stats.worst) };
        if (swift || hold || o.fov !== undefined) {
          if (g.camera.position.distanceTo(g.spy.from) > 0.005 || g.phase !== 'roam') throw Error('Camera missed the requested view');
          g.camera.updateMatrixWorld();
          const target = g.spy.at.clone().project(g.camera);
          if (o.fov !== undefined && (g.camera.fov !== o.fov || Math.hypot(target.x, target.y) > 0.0001))
            throw Error('Camera registration failed');
          Object.assign(out, {
            backend: g.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2',
            finer: !!g.city.finer, lit: g.city.finer?.lit(f[0], f[2], 150) ?? null,
            detail: g.quality.surfaceDetail, size: [g.renderer.domElement.width, g.renderer.domElement.height],
            hour: g.timeOfDay, view: g.camera.matrixWorld.elements.map((n) => +n.toFixed(6)), fov: g.camera.fov,
          });
        }
        if (hold) {
          const { life, people } = g.city;
          out.clock = life.now;
          out.cars = life.traffic?.shown.length ?? 0;
          out.walkers = people?.walkers.shown.filter((w) => w.there > 0.5).length ?? 0;
          const xyz = v => [v.x, v.y, v.z].map(n => +n.toFixed(3));
          if (o.watchCars) {
            out.watchedCars = life.traffic.shown.filter(c => o.watchCars.includes(c.id)).map(c => {
              const centre = new V(c.x, c.y + c.build.height / 2, c.z).project(g.camera);
              return { id: c.id, vehicle: c.kind.id, position: xyz(c), heading: +c.heading.toFixed(5), ndc: xyz(centre) };
            });
          }
          if (o.watch) {
            out.watched = people.walkers.shown.filter(w => o.watch.includes(w.id)).map(w => {
              const chest = new V(w.x, w.y + 1, w.z).project(g.camera);
              return { id: w.id, position: xyz(w), speed: +w.speed.toFixed(3), there: +w.there.toFixed(2),
                drawn: w.drawnAt === people.view.frame, ndc: xyz(chest) };
            });
          }
          out.streetErrors = [life.stats.error, life.stats.noTrains, people?.stats.error].filter(Boolean);
          if (out.clock !== tick || g.city.clock() !== tick * 1000) throw Error('Missed the traffic clock');
          if (out.streetErrors.length) throw Error(out.streetErrors.join(', '));
        }
        if (o.car?.[3] !== undefined) out.vehicleY = +g.player.sim.position.y.toFixed(2);
        if (cost) {
          const t = performance.now();
          await frames(120);
          out.ms = +((performance.now() - t) / 120).toFixed(2);
        }
        return out;
      }, [from, at, opt, COST, software, opt.clock ?? clock]);
      if (software && (info.hour !== tod || info.detail !== ['low', 'medium', 'high', 'ultra'].indexOf(settings.quality)))
        throw Error('Incorrect town preset or hour');
      if (opt.framed) for (const id of opt.watchCars ?? []) {
        const car = info.watchedCars.find(c => c.id === id);
        if (!car || !car.ndc.every(n => Math.abs(n) <= 1))
          throw Error(`${tod}/${label}: vehicle ${id} missed the frame ${JSON.stringify(car)}`);
      }
      if (opt.framed) for (const id of opt.watch ?? []) {
        const w = info.watched.find(w => w.id === id);
        if (!w?.drawn || !(w.there > 0.5 && Math.abs(w.ndc[0]) < 1 && Math.abs(w.ndc[1]) < 1 && Math.abs(w.ndc[2]) <= 1))
          throw Error(`${tod}/${label}: walker ${id} missed the frame ${JSON.stringify(w)}`);
      }
      const file = path.join(OUT, `${tod}-${label}.jpg`);
      const jpeg = await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
      if (opt.fov !== undefined) {
        info.entry = entry;
        info.elapsed = Math.round((Date.now() - started) / 1000);
        info.sha256 = require('node:crypto').createHash('sha256').update(jpeg).digest('hex');
      }
      console.log(tod, label, JSON.stringify(info));
      if (info.errors) say('CITY STREAM', info.errors);
      if (PASSES) await passes(page);
      for (const [x, y] of PICK) console.log(`  at ${x},${y}:`, (await page.evaluate(pick, [(x / W) * 2 - 1, 1 - (y / H) * 2])).map((h) => `\n    ${h}`).join(''));
      for (const [name, js] of TRY) {
        const said = await page.evaluate(async (code) => {
          const r = await new (async () => {}).constructor('g', 't', code)(window.__game, window.__game.city.tune);
          for (let i = 0; i < 25; i++) await new Promise((r) => requestAnimationFrame(r));
          return r;
        }, js);
        if (said !== undefined && said !== null) console.log(` ${name}: ${JSON.stringify(said)}`);
        const trial = await page.screenshot({ path: path.join(OUT, `${tod}-${label}-${name}.jpg`), type: 'jpeg', quality: 88 });
        // Compare lighting trials only if the view is still the same.
        // Keep these records distinct from the unmodified game frames.
        if (info.sha256) {
          const camera = await page.evaluate(() => {
            const g = window.__game;
            return [g.camera.fov, g.renderer.domElement.width, g.renderer.domElement.height,
              ...g.camera.matrixWorld.elements.map((n) => +n.toFixed(6))];
          });
          const expected = [info.fov, ...info.size, ...info.view];
          if (camera.every((n, i) => n === expected[i])) {
            const sha256 = require('node:crypto').createHash('sha256').update(trial).digest('hex');
            console.log('TRIAL', tod, label, JSON.stringify({ ...info, name, sha256 }));
          }
        }
        if (PASSES) console.log(` ${name}`), await passes(page);
      }
    }
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

/** in the page: the nearest faces of the city's meshes behind a place in the picture (−1 … 1), both sides of them */
function pick([nx, ny]) {
  const g = window.__game, cam = g.camera, V = cam.position.constructor, hits = [], to = new V(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
  g.city.scenery.group.traverseVisible((m) => {
    const p = m.geometry?.attributes.position, q = m.geometry?.index;
    if (!m.isMesh || m.isInstancedMesh || !p || !q || p.isInstancedBufferAttribute) return;
    const back = m.matrixWorld.clone().invert(), o = cam.position.clone().applyMatrix4(back), d = to.clone().transformDirection(back), P = p.array, S = p.isInterleavedBufferAttribute ? p.data.stride : p.itemSize;
    for (let i = m.geometry.drawRange.start, end = Math.min(q.count, i + m.geometry.drawRange.count); i + 2 < end; i += 3) {
      const a = q.array[i] * S, b = q.array[i + 1] * S, c = q.array[i + 2] * S;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const hx = d.y * vz - d.z * vy, hy = d.z * vx - d.x * vz, hz = d.x * vy - d.y * vx, det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-9) continue;
      const sx = o.x - P[a], sy = o.y - P[a + 1], sz = o.z - P[a + 2], u = (sx * hx + sy * hy + sz * hz) / det;
      if (u < 0 || u > 1) continue;
      const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, v = (d.x * kx + d.y * ky + d.z * kz) / det, t = (vx * kx + vy * ky + vz * kz) / det;
      if (v < 0 || u + v > 1 || t < 0.05) continue;
      const of = (n) => { const A = m.geometry.attributes[n]; return A ? ` ${n} ${[0, 1, 2, 3].map((e) => +(A.isInterleavedBufferAttribute || A.itemSize > e ? A.getComponent(q.array[i], e) : 0).toFixed(2)).join(' ')}` : ''; };
      hits.push([t, `${t.toFixed(1)} m ${det > 0 ? 'front' : 'back'} ${m.name || m.parent.name} (${m.material.name}) at ${cam.position.clone().addScaledVector(to, t).toArray().map((e) => e.toFixed(1)).join(', ')}${of('face')}${of('grid')}${of('area')}`]);
    }
  });
  return hits.sort((a, b) => a[0] - b[0]).slice(0, 5).map((h) => h[1]);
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
