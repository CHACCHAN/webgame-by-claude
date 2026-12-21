// Garage only. Serve a built game with API_PROXY=http://127.0.0.1:9 npx vite preview.
//   OUT=/tmp/garage node tools/garage-cache.cjs
// URL, QUERY (e.g. ?webgl=1), SET (settings JSON), CHROME, PW_MODULE, HEADLESS=0, W, H.
// ROUNDS >= 4 (first round warms the renderer), HOLD_MS >= 1000. OUT is a directory or a .json file.
// The probe observes Game events, template identities and renderer.info. It never requests a race or forces GC.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const { URL: url = 'http://127.0.0.1:4173/', QUERY = '', SET = '{}', OUT, CHROME, HEADLESS = '1',
  W = 1280, H = 720, ROUNDS = 4, HOLD_MS = 10000 } = process.env;
const settings = { courseId: 'oboro-downhill', quality: 'high', timeOfDay: 'night', masterVolume: 0, ...JSON.parse(SET) };
const reportFile = OUT && (OUT.endsWith('.json') ? OUT : path.join(OUT, 'garage-cache.json'));
const report = { rounds: +ROUNDS, holdMs: +HOLD_MS, blockedAPI: 0, samples: [], errors: [], warnings: [], checks: [] };

const train = (id, color, variant) => ({ id, color, key: variant ? id + '-' + variant : id, kind: 'trains' });
const base = train('e231', '#f15a22'), sobu = train('e231', '#ffd400', 'sobu');
const joban = train('e231', '#339999', 'joban'), last = train('e231', '#00b2e5', 'tozai');
const trains = [base, ...['e233', 'e235', 'tobu30000', 'keikyu1000', 'jr209'].map((id) => train(id))];
const bikes = ['nsr250r', 'ninjah2', 'hayabusa'].map((id) => ({ id, key: id, kind: 'bikes' }));
const car = { id: 'r34', key: 'r34', kind: 'cars', color: '#2f4fa6' };
const held = [trains[2], sobu, ...bikes, ...trains, joban, car]; // stop on a different line from every repeat
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];

// In the browser. Do not keep a reference to a retired visual, template or bitmap in the measurements.
function observe() {
  const game = window.__game, renderer = game.renderer;
  // A stale texture can be uploaded during bind group creation and immediately
  // replaced, leaving the final picture correct and an orphan GPU allocation.
  const textures = renderer._textures;
  const updateTexture = textures.updateTexture.bind(textures);
  textures.updateTexture = (texture, ...args) => {
    if (texture.image instanceof ImageBitmap && !texture.image.width) console.error('closed bitmap upload', texture.name);
    return updateTexture(texture, ...args);
  };
  const ids = new WeakMap();
  let serial = 0, busy = false;
  const idOf = (obj) => {
    if (!obj) return 0;
    if (!ids.has(obj)) ids.set(obj, ++serial);
    return ids.get(obj);
  };
  game.on((e) => { if (e.type === 'busy') busy = !!e.label; });
  const device = renderer.backend.device;
  device?.addEventListener('uncapturederror', (e) => console.error('GPU validation', e.error.message));
  device?.lost.then((info) => {
    if (info.reason !== 'destroyed') console.error('GPU device lost', info.reason, info.message);
  });
  renderer.domElement.addEventListener('webglcontextlost', () => console.error('WebGL context lost'));
  const memory = () => ({ ...renderer.info.memory });
  const frames = () => renderer.info.render.calls;
  const now = () => performance.now();
  const raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Wall time on each side of the last selection. The upload phase includes
  // queueing and frame pacing. Device time belongs to perf-pass.cjs.
  performance.setResourceTimingBufferSize(5000);
  const build = game.buildGarage.bind(game), compile = game.compileObject, prepare = renderer.compileAsync.bind(renderer);
  let timing;
  game.buildGarage = (request) => {
    if (timing) timing.build = now();
    return build(request);
  };
  game.compileObject = (...args) => {
    if (timing) timing.upload = now();
    return compile(...args);
  };
  renderer.compileAsync = (...args) => {
    if (timing && timing.upload) timing.shaders ??= now();
    return prepare(...args);
  };

  window.__measureGarage = async ({ target, paint, tour, holdMs, quiet }) => {
    const start = now(), peak = memory();
    const gaps = [], mismatches = [];
    let requested, sent = 0, shown = 0, event, firstDraw, eventDraws, release;
    let lastFrame = start, idleAt, idleFrames = 0, rendered = frames(), sampling = true;
    const frame = () => {
      if (!sampling) return;
      const t = now();
      gaps.push(t - lastFrame);
      lastFrame = t;
      for (const key of ['geometries', 'textures', 'texturesSize', 'total']) {
        peak[key] = Math.max(peak[key], renderer.info.memory[key]);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const matches = (id, color) => id === requested.id && color === requested.color;
    const off = game.on((e) => {
      if (e.type !== 'garage') return;
      shown++;
      if (!matches(e.carId, e.color)) mismatches.push({ wanted: requested.key, id: e.carId, color: e.color });
      if (release !== undefined) {
        event = { id: e.carId, color: e.color, ms: Math.round(now() - release), visual: idOf(game.garageCar) };
        eventDraws = frames();
        idleAt = undefined;
        idleFrames = 0;
      }
    });

    try {
      if (tour) {
        while (now() - start < holdMs) {
          requested = tour[sent++ % tour.length];
          game.showGarage(requested.id, requested.color);
          await wait(33);
        }
      }
      requested = target;
      const cached = game.vehicleReady(target.id, target.color);
      const before = idOf(game.garageCar);
      release = now();
      timing = {};
      if (paint) game.setGarageColor(target.color);
      else game.showGarage(target.id, target.color);

      // A deadline can put a visual on screen while its compile is still running. Sample the memory only
      // after the queue, background downloads, retiring compiles and at least three rendered frames settle.
      let settled = false;
      while (now() - release < 60000) {
        await raf();
        if (window.__game !== game || game.renderer !== renderer) throw Error('Game or renderer replaced');
        const v = game.garageCar, calls = frames(), t = now();
        const current = event && game.phase === 'garage' && v && matches(v.spec.id, v.color) &&
          v.root.visible && v.root.parent === game.root && !v.disposed && event.visual === idOf(v);
        if (current && calls > eventDraws && firstDraw === undefined) firstDraw = Math.round(t - release);
        if (!busy && !game.garageLoading && !game.garageNext && !game.garageBuild && !game.compiling.size) {
          idleAt ??= t;
          if (calls > rendered) idleFrames++;
          if (idleFrames >= 3 && t - idleAt >= quiet) { settled = true; break; }
        } else {
          idleAt = undefined;
          idleFrames = 0;
        }
        rendered = calls;
      }
      const v = game.garageCar, sources = v?.rig.hullSources ?? [];
      // Check only the actual model, not the generated beams or shadow hulls. Closed ImageBitmaps have size zero.
      const maps = new Set();
      let meshes = 0;
      for (const source of sources) source.clone.traverseVisible((o) => {
        if (!o.isMesh || o.userData.shadowHull) return;
        meshes++;
        for (const mat of [].concat(o.material)) for (const t of Object.values(mat)) if (t?.isTexture) maps.add(t);
      });
      const actual = v && {
        id: v.spec.id, color: v.color, visual: idOf(v), template: idOf(sources[0]?.template),
        model: v.rig.train ? sources.length === 3 : !!v.rig.fromModel,
        visible: v.root.visible && v.root.parent === game.root && !v.disposed,
        meshes, maps: maps.size, closed: [...maps].filter((t) => t.image instanceof ImageBitmap && !t.image.width).length,
      };
      gaps.sort((a, b) => a - b);
      const loads = performance.getEntriesByType('resource')
        .filter((x) => x.responseEnd >= start && new URL(x.name).pathname.endsWith('.glb'))
        .map((x) => ({
          file: new URL(x.name).pathname.split('/').pop(),
          start: Math.round(x.startTime - release), firstByte: Math.round(x.responseStart - release),
          end: Math.round(x.responseEnd - release), bytes: x.encodedBodySize,
        }));
      const marks = Object.fromEntries(Object.entries(timing).map(([name, value]) => [name, Math.round(value - release)]));
      return {
        phase: game.phase, before, cached, event, actual, sent, shown, mismatches, settled, loads, marks,
        heldMs: Math.round(release - start), firstDrawMs: firstDraw, settledMs: Math.round(now() - release),
        frameCount: gaps.length, maxGapMs: Math.round(gaps.at(-1)), p95GapMs: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1]),
        compiling: game.compiling.size, busy, loading: game.garageLoading, memory: memory(),
        peak: { geometries: peak.geometries, textures: peak.textures, texturesSize: peak.texturesSize, total: peak.total },
      };
    } finally {
      timing = undefined;
      sampling = false;
      off();
    }
  };
  const canvas = renderer.domElement;
  return { backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', course: game.course.id,
    canvas: [canvas.width, canvas.height], memory: memory() };
}

let step = 'boot';
function issue(message, warning = false) {
  const list = warning ? report.warnings : report.errors;
  const text = String(message).replace(/\s+/g, ' ').slice(0, 320);
  const found = list.find((x) => x.step === step && x.text === text);
  if (found) found.count++;
  else if (list.length < 150) list.push({ step, text, count: 1 });
}

function check(s, templates) {
  const { target, actual, event } = s;
  const same = (x) => x && x.id === target.id && x.color === target.color;
  if (!s.settled || s.phase !== 'garage') issue('garage did not settle in 60s');
  if (!same(event) || !same(actual) || !actual?.visible || !actual.model || !actual.template || !actual.meshes ||
      event.visual !== actual.visual || actual.visual === s.before || !Number.isFinite(s.firstDrawMs)) {
    issue('missing, stale, fallback or undrawn visual for ' + target.key);
  }
  if (!actual?.maps || actual.closed) issue('missing or closed model textures for ' + target.key);
  if (s.mismatches.length) issue('a superseded request was shown');
  if (actual?.template) {
    const other = templates.get(actual.template);
    if (other && other !== target.key) issue('same template for ' + other + ' and ' + target.key);
    templates.set(actual.template, target.key);
  }
  const file = target.kind + '/' + target.key + '.glb';
  if (!s.cached && !s.requests.includes(file)) issue('missing model request for ' + file);
  if (s.cached && s.requests.includes(file)) issue('downloaded a ready model again: ' + file);
  if (s.repeat && (!s.cached || actual?.template !== s.repeat)) issue('same-model repeat lost its template');
  if (!Number.isFinite(s.memory.textures) || !Number.isFinite(s.memory.geometries)) issue('missing renderer memory counters');
  if (s.name === 'stop' && s.sent < s.heldMs / 50) issue('repeat rate below 20/s', s.sent >= 2);
  if (s.firstDrawMs >= 4000) issue('display took at least 4s', true);
}

// Same checkpoints on every lap. Exclude the cold lap; a single spike or a burst's temporary peak is not a leak.
function compare() {
  const warm = report.cycles.slice(1);
  if (warm.length < 3) { issue('incomplete series'); return; }
  const rising = (a) => a.slice(1).every((n, i) => n > a[i]);
  for (const point of ['train-return', 'same-car-2', 'end']) {
    const rows = report.samples.filter((s) => s.name === point && s.round > 1);
    for (const [metric, margin] of [['textures', 4], ['geometries', 16]]) {
      const values = rows.map((s) => s.memory[metric]);
      const drift = values.at(-1) - values[0];
      const sustained = values.slice(-2).every((n) => n > values[0] + margin);
      const bad = rising(values) || sustained;
      report.checks.push({ point, metric, values, drift, bad });
      if (bad || drift > 0) issue(point + ' ' + metric + ' ' + values.join(' → '), !bad);
    }
  }
  for (const metric of ['medianMs', 'p95Ms', 'stopMs']) {
    const values = warm.map((c) => c[metric]);
    const slow = (n) => n > 2 * values[0] && n > values[0] + 250;
    const bad = values.slice(-2).every(slow);
    report.checks.push({ metric, values, bad });
    if (bad || values.some(slow)) issue(metric + ' ' + values.join(' → '), !bad);
  }
}

async function garage(page, requests) {
  const templates = new Map();
  report.cycles = [];
  for (let round = 1; round <= +ROUNDS; round++) {
    const take = async (name, target, { paint, tour, repeat, quiet = 200, shot = false } = {}) => {
      step = round + '/' + name;
      const mark = requests.length;
      const holdMs = tour ? +HOLD_MS : 0;
      // An out-of-page timeout also catches a frozen renderer with no animation callbacks.
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('no response from page during ' + step)), holdMs + 70000);
      });
      const result = await Promise.race([
        page.evaluate((args) => window.__measureGarage(args), { target, paint, tour, holdMs, quiet }), deadline,
      ]).finally(() => clearTimeout(timer));
      const s = { round, name, target, repeat, ...result, requests: requests.slice(mark) };
      report.samples.push(s);
      check(s, templates);
      const m = s.memory;
      console.log(step, target.key, s.cached ? 'cached' : 'cold', s.firstDrawMs + 'ms', m.textures + ' tex',
        m.geometries + ' geo', 'max gap ' + s.maxGapMs + 'ms', tour ? s.sent + ' repeats, ' + s.shown + ' shown' : '');
      if (s.firstDrawMs > 1500 || tour) console.log('  ms from release', s.loads, s.marks, 'shown', s.event?.ms);
      if (!s.settled) throw Error('stalled garage, stopping requests');
      if (shot && OUT && !OUT.endsWith('.json')) {
        await page.screenshot({ path: path.join(OUT, round + '-' + name + '.jpg'), type: 'jpeg', quality: 90, timeout: 30000 });
      }
      return s;
    };

    for (const t of trains) await take('train-' + t.id, t);
    const back = await take('train-return', base);
    await take('same-train', base, { repeat: back.actual?.template });
    await take('sobu', sobu, { paint: true, shot: round === 1 });
    await take('joban', joban, { paint: true, shot: round === 1 });
    await take('base-again', base, { paint: true, repeat: back.actual?.template });
    for (const b of bikes) await take('bike-' + b.id, b);
    const first = await take('car', car);
    await take('same-car-1', car, { repeat: first.actual?.template });
    await take('same-car-2', car, { repeat: first.actual?.template });
    const stop = await take('stop', last, { tour: held, quiet: 1500, shot: true });

    // A burst can visit a different subset on a slower machine. Rebuild the same five-entry working set.
    for (const b of [...bikes, car]) await take('tail-' + b.id, b);
    const end = await take('end', last, { repeat: stop.actual?.template, quiet: 800, shot: true });
    const rows = report.samples.filter((s) => s.round === round);
    const ms = rows.filter((s) => s.name !== 'stop').map((s) => s.firstDrawMs).filter(Number.isFinite);
    report.cycles.push({
      round, textures: end.memory.textures, geometries: end.memory.geometries,
      textureMiB: Math.round(end.memory.texturesSize / 1048576), maxGapMs: Math.max(...rows.map((s) => s.maxGapMs)),
      medianMs: quantile(ms, 0.5), p95Ms: quantile(ms, 0.95), stopMs: stop.firstDrawMs,
      repeats: stop.sent, downloads: rows.reduce((sum, s) => sum + s.requests.length, 0),
    });
  }
  step = 'comparison';
  compare();
}

const api = (u) => /^\/(?:api|broadcasting|tts)(?:\/|$)/.test(u.pathname);
const vehicle = (u) => new URL(u).pathname.match(/^\/models\/((?:trains|cars|bikes)\/[^/]+\.glb)$/)?.[1];

async function run() {
  if (!Number.isInteger(+ROUNDS) || +ROUNDS < 4 || !Number.isInteger(+HOLD_MS) || +HOLD_MS < 1000)
    throw Error('Use ROUNDS >= 4 and HOLD_MS >= 1000');
  const target = new URL(url);
  for (const [k, v] of new URLSearchParams(QUERY)) target.searchParams.set(k, v);
  const browser = await chromium.launch({
    executablePath: CHROME || '/usr/bin/google-chrome', headless: !/^(0|false)$/i.test(HEADLESS),
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan,WebGPU', '--enable-unsafe-webgpu'],
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, serviceWorkers: 'block' });
    await ctx.route(api, (route) => {
      report.blockedAPI++;
      return route.abort('blockedbyclient');
    });
    await ctx.routeWebSocket?.('**/app/**', (socket) => socket.close());
    await ctx.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
    const page = await ctx.newPage();
    const requests = [];
    page.on('pageerror', (err) => issue('JS ' + err.message));
    page.on('crash', () => issue('page crashed'));
    page.on('request', (r) => {
      const file = vehicle(r.url());
      if (file && r.method() === 'GET') requests.push(file);
    });
    page.on('requestfailed', (r) => {
      const file = vehicle(r.url());
      if (file) issue(file + ' ' + r.failure()?.errorText);
    });
    page.on('response', (r) => {
      const file = vehicle(r.url());
      if (file && r.status() >= 400) issue(file + ' HTTP ' + r.status());
      if (file && /text\/html/i.test(r.headers()['content-type'])) issue(file + ' returned HTML');
    });
    page.on('console', (msg) => {
      const text = msg.text(), location = msg.location().url;
      if (/net::ERR_FAILED|Failed to load resource/.test(text) && location && api(new URL(location, target))) return;
      if (!location && report.blockedAPI && text.includes('net::ERR_BLOCKED_BY_CLIENT')) return;
      if (/GL Driver Message \(OpenGL, Performance/.test(text)) return;
      const gpu = /validation error|GPUValidationError|pipeline creation failed|shader error|GPU device lost|context lost|out of (video )?memory|destroyed (texture|buffer)|WebGPU.*(fail|error)/i.test(text);
      if (gpu || msg.type() === 'error' || /model .*(not loaded|unavailable)/i.test(text)) issue(text);
      else if (msg.type() === 'warning') issue(text, true);
    });
    await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls { display:none!important }' });
    report.boot = await page.evaluate(observe);
    report.boot.quality = settings.quality;
    console.log('garage', report.boot.backend, report.boot.canvas.join('x'), report.boot.course, settings.quality);
    await garage(page, requests);
    await page.waitForTimeout(500); // late browser validation messages
  } finally {
    await browser.close();
  }
}

run().catch((error) => issue(error.message)).finally(() => {
  if (report.cycles?.length) console.table(report.cycles);
  for (const item of [...report.warnings, ...report.errors]) {
    console.error(report.errors.includes(item) ? 'ERROR' : 'WARN', item.step, item.count + 'x', item.text);
  }
  report.ok = !report.errors.length && report.cycles?.length === +ROUNDS;
  if (reportFile) {
    fs.mkdirSync(path.dirname(reportFile), { recursive: true });
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
    console.log('report', reportFile);
  }
  console.log(report.ok ? 'PASS' : 'FAIL', report.errors.length, 'errors,', report.warnings.length, 'warnings');
  if (!report.ok) process.exitCode = 1;
});
