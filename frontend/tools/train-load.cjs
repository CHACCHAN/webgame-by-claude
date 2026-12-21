// Time through the first frame of each train paint, including decoding and compilation.
//   node tools/train-load.cjs [dist [second-dist]]     one run, or ABBA in fresh contexts
// RATE (Mbps, 0 for unshaped), LATENCY (ms), SERIES=e231,e5, OUT=report.json,
// CHROME, PW_MODULE, W, H, QUERY=?webgl=1. Local static files only. No API proxy.
// Counts production-size GLBs (gzip 5 on loopback) and the shared cabin texture.
// Set HOLD_INTERIOR=1 to leave that request unanswered for the entire run.
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const { readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { gzipSync } = require('node:zlib');
const { TRAIN_INFO, TRAIN_ORDER, liverySwatch, trainModelKey } =
  require('tsx/cjs/api').require('../src/game/vehicle/trains.ts', __filename);
const { RATE = 24, LATENCY = 32, SERIES, W = 1280, H = 720, QUERY = '', CHROME, OUT } = process.env;
const [a = 'dist', b] = process.argv.slice(2);
const palettes = TRAIN_ORDER.filter(id => !SERIES || SERIES.split(',').includes(id)).map(id => {
  const lines = new Map();
  for (const l of TRAIN_INFO[id].liveries) {
    const key = trainModelKey(id, l);
    if (!lines.has(key)) lines.set(key, { id, key, color: liverySwatch(l) });
  }
  return [...lines.values()];
}).filter(lines => lines.length > 1);

async function serve(dir) {
  const { preview } = await import('vite');
  const bytes = new Map();
  const path = resolve(dir, 'models/trains');
  for (const file of readdirSync(path).filter(name => name.endsWith('.glb'))) {
    bytes.set('/models/trains/' + file, gzipSync(readFileSync(resolve(path, file)), { level: 5 }));
  }
  // A page route would also disable the browser cache. Keep the HTTP behaviour of the GLBs.
  return preview({
    configFile: false, envFile: false, logLevel: 'error',
    build: { outDir: resolve(dir) }, preview: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'train-gzip',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const name = req.url.split('?')[0];
          if (process.env.HOLD_INTERIOR === '1' && name === '/textures/train-interior.webp') return;
          const data = bytes.get(name);
          if (data) {
            res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Encoding': 'gzip',
              'Content-Length': data.length, 'Cache-Control': 'public, max-age=604800' });
            res.end(data);
          } else if (/^\/(api|app|tts|models\/trains)\//.test(name)) res.writeHead(404).end();
          else next();
        });
      },
    }],
  });
}

async function browse(families) {
  const g = window.__game, rows = [];
  const frames = () => g.renderer.info.frame;
  const now = () => performance.now();
  let built, compiling, submitted, complete;
  const build = g.buildGarage.bind(g), compile = g.compileObject.bind(g);
  const submit = g.renderer.compileAsync.bind(g.renderer);
  g.buildGarage = (...args) => { built = now(); return build(...args); };
  g.compileObject = (...args) => { compiling = now(); return compile(...args).finally(() => { complete = now(); }); };
  g.renderer.compileAsync = (...args) => { submitted ??= now(); return submit(...args); };
  for (const family of families) {
    for (const { id, key, color } of family) {
      // Leave the garage's 150 ms key-repeat path before timing a single selection.
      await new Promise(resolve => setTimeout(resolve, 184));
      performance.clearResourceTimings();
      const start = now();
      let frame, last = start, gap = 0;
      built = compiling = submitted = complete = undefined;
      const off = g.on(e => {
        if (e.type === 'garage' && e.carId === id && e.color === color) frame = frames();
      });
      if (id === key) g.showGarage(id, color);
      else g.setGarageColor(color);
      while (last - start < 60000 && !(frames() > frame)) {
        await new Promise(requestAnimationFrame);
        const time = now();
        gap = Math.max(gap, time - last);
        last = time;
      }
      const ms = now() - start;
      off();
      const car = g.garageCar;
      if (!(frames() > frame) || window.__game !== g || !car?.rig.train ||
          car.rig.hullSources.length !== 3 || car.color !== color || !car.root.visible) throw Error('Missing ' + key);
      const requests = performance.getEntriesByType('resource')
        .filter(r => r.name.includes('/models/trains/') || r.name.endsWith('/textures/train-interior.webp'))
        .map(r => ({ file: new URL(r.name).pathname.split('/').pop(), bytes: r.transferSize,
          received: r.responseEnd - start, gzip: r.encodedBodySize < r.decodedBodySize }));
      if (!requests.some(r => r.file === key + '.glb') || requests.some(r => r.file.endsWith('.glb') && !r.gzip)) throw Error('Check ' + key);
      if (key !== id && requests.some(r => r.file.includes('.common-'))) throw Error('Duplicate body for ' + key);
      rows.push({ id, key, ms, gap, http: Math.max(...requests.map(r => r.received)),
        buildStart: built - start, assembly: compiling - built, upload: submitted - compiling,
        compile: complete - submitted, display: now() - complete,
        bytes: requests.reduce((sum, r) => sum + r.bytes, 0), requests });
    }
  }
  return { backend: g.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', rows };
}

async function measure(browser, port) {
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(() => localStorage.setItem('touge-settings', JSON.stringify({ version: 1,
      state: { courseId: 'oboro-downhill', quality: 'high', timeOfDay: 'night', masterVolume: 0 } })));
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (/validation error|pipeline creation failed|shader error|GPU device lost|context lost|out of (video )?memory|destroyed (texture|buffer)|model .*(not loaded|unavailable)/i.test(m.text())) errors.push(m.text());
    });
    await p.goto('http://127.0.0.1:' + port + '/' + QUERY, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 200000 });
    await p.waitForTimeout(800);
    const cdp = await ctx.newCDPSession(p);
    const speed = +RATE * 125000;
    if (speed) await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: +LATENCY, downloadThroughput: speed, uploadThroughput: speed,
    });
    const result = await p.evaluate(browse, palettes);
    await p.waitForTimeout(450);
    if (errors.length) throw Error(errors[0]);
    return result;
  } finally { await ctx.close(); }
}

async function run() {
  if (!palettes.length) throw Error('Choose a train series with multiple models');
  const servers = {}, results = [];
  const browser = await chromium.launch({ executablePath: CHROME || '/usr/bin/google-chrome', headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan,WebGPU', '--enable-unsafe-webgpu'] });
  try {
    servers.A = await serve(a);
    if (b) servers.B = await serve(b);
    for (const label of b ? 'ABBA' : 'A') {
      const result = await measure(browser, servers[label].httpServer.address().port);
      results.push({ label, ...result });
      if (OUT) writeFileSync(OUT, JSON.stringify({ mbps: +RATE, latency: +LATENCY, results }, null, 2));
      for (const first of [true, false]) {
        const rows = result.rows.filter(r => (r.id === r.key) === first);
        const ms = rows.map(r => r.ms).sort((x, y) => x - y), n = ms.length;
        const median = (ms[(n - 1) >> 1] + ms[n >> 1]) / 2;
        console.log(label, result.backend, first ? 'first' : 'repaint', n,
          rows.reduce((s, r) => s + r.bytes, 0), 'B, median', Math.round(median), 'ms');
      }
    }
  } finally {
    await browser.close();
    await Promise.all(Object.values(servers).map(s => s.close()));
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
