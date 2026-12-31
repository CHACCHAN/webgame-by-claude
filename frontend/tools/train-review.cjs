// Every train in every line's paint, by day and by night, from fixed places round the train: for old and new side by side.
//   node tools/train-review.cjs <out dir> [dist dir]        (in `gpu`; serves the build itself: no API, no preview needed)
// Writes <out>/<model key>/<view>.jpg and <out>/report.json (lens places, lamp levels, errors). LINES=e233,tobu90000-…
// takes some keys only, PART=0/2 every second one (two runs at once), QUERY=?webgl=1 forces WebGL 2, QUALITY (high).
// SHOTS=night-tail,dawn-front takes some pictures only; PROBE='{"dark":["g.nightLevel = 0","g.nightLevel = 0.5"]}' each again
// after such a line, and what undoes it (g = the game).
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, executablePath } = require('./browser.cjs');

const [out, built = path.join(__dirname, '../dist')] = process.argv.slice(2), dist = path.resolve(built);
const quality = process.env.QUALITY || 'high', query = process.env.QUERY || '';
const shots = process.env.SHOTS?.split(','), probes = JSON.parse(process.env.PROBE || '{}');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.glb': 'model/gltf-binary' };

function serve() {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(dist, name === '/' ? 'index.html' : name);
    if (!file.startsWith(path.resolve(dist)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

const TRAINS = ['jr209', 'e231', 'e233', 'e235', 'keikyu1000', 'tobu30000', 'tobu50000', 'tobu80000', 'tobu90000', 'e5', 'l0'];
/** a line of each model there is (the garage knows the trains' paints: no list of its own to fall behind) */
async function linesOf(page) {
  const lines = [];
  for (const id of TRAINS) {
    await page.evaluate((id) => window.__game.showGarage(id), id);
    await page.waitForFunction((id) => { const g = window.__game; return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === id; }, id, { timeout: 180000 });
    const paints = await page.evaluate(() => window.__game.garageCar.spec.train.liveries.map((l) => ({ variant: l.variant, color: l.swatch ?? l.band })));
    for (const { variant, color } of paints) {
      const key = variant ? `${id}-${variant}` : id;
      if (!lines.some((l) => l.key === key)) lines.push({ key, id, color });
    }
  }
  return lines;
}

// eye and aim in the frame of a car (x left, y up, z ahead), measured from its end that faces out (the nose, the tail)
const VIEWS = [
  { name: 'front', car: 0, eye: [3.9, 2.4, 8.8], at: [0, 1.95, -0.4], mm: 46 },
  { name: 'face', car: 0, eye: [0, 2.5, 9.5], at: [0, 2.15, 0], mm: 62 },
  { name: 'tail', car: 2, eye: [-3.4, 2.3, 9.4], at: [0, 1.95, -0.2], mm: 46 },
  { name: 'side', car: 0, eye: [9.5, 2.3, -5.5], at: [1.4, 1.95, -8.5], mm: 30 },
  { name: 'gap', car: 1, eye: [6.4, 2, 3.2], at: [1.2, 1.9, 0.2], mm: 26 },
];

function set({ tod, view, first }) {
  const g = window.__game, V = g.camera.position.constructor, visual = g.player.visual, cars = visual.rig.train.cars;
  const run = Object.getPrototypeOf(g).update.bind(g);
  g.update = () => {};
  g.setPaused(false);
  g.autoDrive = false;
  g.spy = null;
  g.chase.mode = 'chase';
  if (g.timeOfDay !== tod) {
    g.applyTimeOfDay(tod);
    visual.setHeadlights(g.env.preset.lampsOn > 0.5 ? 1 : 0.6);
  }
  if (first) {
    // by day where the road runs towards the sun's side of the sky and lies straight, so that the face is lit; by night
    // where no lamp stands
    const t = g.track, sun = g.env.preset.keyDir;
    let s = 2640, best = -9;
    if (tod !== 'night') for (let at = 300; at < t.length - 400; at += 20) {
      const f = t.getFwd(at), b = t.getFwd(at - 70), toSun = (f.x * sun.x + f.z * sun.z) / Math.hypot(sun.x, sun.z), bend = 1 - (f.x * b.x + f.z * b.z);
      // (a quarter from the side shows the shape better than from straight ahead)
      const worth = -Math.abs(toSun - 0.8) - bend * 40;
      if (worth > best) (best = worth), (s = at);
    }
    g.player.sim.resetOnTrack(s, 0, 0);
    g.chase.reset();
    g.accumulator = 0;
    g.player.proj.index = -1;
    visual.rig.train.startOnTrack?.(g.track);
  }
  for (let i = 0; i < (first ? 20 : 1); i++) run(1 / 60);
  visual.root.updateMatrixWorld(true);
  if (view) {
    // the car's outer end: how far the model reaches along its axis (its lights' cones and glare are not the model)
    const car = cars[view.car], model = car.getObjectByName('car' + view.car), inv = car.matrixWorld.clone().invert(), p = new V();
    let ahead = -99, behind = 99;
    model.traverse((o) => {
      if (!o.isMesh || o.userData.shadowHull) return;
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
      for (const x of [o.geometry.boundingBox.min, o.geometry.boundingBox.max]) (p.copy(x).applyMatrix4(o.matrixWorld).applyMatrix4(inv)), (ahead = Math.max(ahead, p.z)), (behind = Math.min(behind, p.z));
    });
    // (the last car runs turned round: its cab is the end behind)
    const end = view.car === 2 ? behind : ahead, turn = view.car === 2 ? -1 : 1;
    const place = ([x, y, z]) => new V(x * turn, y, end + z * turn).applyMatrix4(car.matrixWorld);
    g.spy = { from: place(view.eye), at: place(view.at) };
    run(0);
    g.camera.fov = (360 / Math.PI) * Math.atan((36 * 9) / 16 / (2 * view.mm));
    g.camera.updateProjectionMatrix();
  }
  return { fov: g.camera.fov, level: visual.lightLevel, tris: cars.map((c) => { let n = 0; c.traverse((o) => { if (o.isMesh && !o.userData.shadowHull) n += (o.geometry.index ?? o.geometry.attributes.position).count / 3; }); return n; }) };
}

(async () => {
  const server = await serve(), url = `http://127.0.0.1:${server.address().port}/${query}`;
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const errors = new Set(), report = { query, quality, lines: {} };
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const fail = (m) => errors.add(String(m).slice(0, 220));
    require('./asset-errors.cjs')(page, fail);
    page.on('pageerror', fail);
    page.on('console', (m) => {
      const t = m.text();
      if (/net::ERR_FAILED|Failed to load resource|GL Driver Message|built on the main thread/.test(t)) return;
      if (m.type() === 'error' || /validation error|invalid (shader|pipeline)|pipeline creation failed|THREE\.(TSL|WebGPU)|not loaded/i.test(t)) fail(t);
    });
    await page.route((u) => /^\/(api|app|tts)\//.test(u.pathname), (r) => r.abort());
    await page.addInitScript((q) => localStorage.setItem('touge-settings', JSON.stringify({ state: { quality: q, resolutionScale: 1, courseId: 'edwards', timeOfDay: 'dawn', masterVolume: 0, musicVolume: 0, sfxVolume: 0, controlsGuide: false, cornerGuide: false }, version: 1 })), quality);
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    report.adapter = await page.evaluate(() => { const b = window.__game.renderer.backend; return b.isWebGPUBackend ? ['webgpu', b.device?.adapterInfo?.description, b.device?.adapterInfo?.architecture].join(' ') : 'webgl2'; });
    console.log(report.adapter);
    await page.addStyleTag({ content: '.overlay,.hud,.touch-controls,.grains,.fs-toggle {display:none!important}' });
    const lines = await linesOf(page);
    const [part, of] = (process.env.PART || '0/1').split('/').map(Number), only = process.env.LINES?.split(',');
    for (const [i, { key, id, color }] of lines.entries()) {
      if (i % of !== part || (only && !only.includes(key))) continue;
      const dir = path.join(out, key), told = (report.lines[key] = {});
      fs.mkdirSync(dir, { recursive: true });
      await page.evaluate(({ id, color }) => { const g = window.__game; delete g.update; g.spy = null; if (g.timeOfDay !== 'dawn') g.applyTimeOfDay('dawn'); g.showGarage(id, color); }, { id, color });
      await page.waitForFunction(({ id, color }) => { const g = window.__game; return g.phase === 'garage' && !g.garageLoading && g.garageCar?.spec.id === id && g.garageCar.color === color; }, { id, color }, { timeout: 180000 });
      await page.evaluate(({ id, color }) => { const g = window.__game; g.startRace({ mode: 'time_attack', carId: id, color }); }, { id, color });
      await page.waitForFunction((id) => { const g = window.__game; if (g.player?.sim.spec.id !== id) return false; if (g.phase === 'countdown') g.countdownT = Math.min(g.countdownT, 0.01); return g.phase === 'racing'; }, id, { timeout: 180000 });
      let first = '';
      for (const tod of ['dawn', 'night']) for (const view of [...VIEWS, null]) {
        const name = `${tod}-${view?.name ?? 'chase'}`;
        if (shots && !shots.includes(name)) continue;
        told[name] = await page.evaluate(set, { tod, view, first: first !== tod });
        first = tod;
        for (const [probe, [line, undo]] of [['', []], ...Object.entries(probes)]) {
          const run = (code) => code && page.evaluate(`{ const g = window.__game; ${code} }`);
          await run(line);
          await page.evaluate(async () => { for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame); });
          await page.screenshot({ path: path.join(dir, `${name}${probe && '@' + probe}.jpg`), type: 'jpeg', quality: 92, timeout: 120000 });
          await run(undo);
        }
      }
      console.log(key, Object.values(told)[0]?.tris.join(' '));
    }
  } finally {
    report.errors = [...errors];
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `report-${(process.env.PART || '0/1').replace('/', '-')}.json`), JSON.stringify(report, null, 1));
    console.log(errors.size ? `ERRORS\n${report.errors.join('\n')}` : 'no errors');
    await browser.close();
    server.close();
  }
  process.exitCode = errors.size ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
