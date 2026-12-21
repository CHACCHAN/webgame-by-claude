// Exercise resource lifetime in the built game. Each case gets a fresh browser context.
// API_PROXY=http://127.0.0.1:9 npx vite preview, then node tools/resource-check.cjs [out.json]
// URL, CHROME, PW_MODULE, W, H, QUERY=?webgl=1, CASES=return,atlas,low,high, OUT=<photo directory>.
// 'return' simulates memory pressure exactly while restoring a kept world.
// 'atlas' checks the unbounded growth formerly seen when no worlds were retained.
// 'traffic' retires parked and moving examples of the same car in both orders.
// 'low' and 'high' use the actual settings controls, including during an async garage compile.
// CASES=scenery samples the JS heap and ArrayBuffer backing storage after collection
// on all five courses (QUALITY=ultra). These numbers do not measure VRAM.
const fs = require('node:fs');
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const { URL: url = 'http://127.0.0.1:4173/', CHROME, QUERY = '', CASES = 'return,atlas,low,high', W = 1536, H = 864, OUT } = process.env;
const cases = {
  scenery: [process.env.QUALITY || 'ultra', 'oboro-downhill'],
  traffic: ['high', 'kirifuri-lakeside'],
  return: ['high', 'kirifuri-lakeside'],
  atlas: ['medium', 'autobahn'],
  low: ['low', 'oboro-downhill'],
  high: ['high', 'oboro-downhill'],
};

async function memory(frames) {
  for (let i = 0; i < frames; i++) await new Promise(requestAnimationFrame);
  const game = window.__game;
  const { renderTargets, textures, texturesSize, geometries } = game.renderer.info.memory;
  return {
    course: game.course.id, model: game.garageCar?.spec.id, renderTargets, textures, texturesSize, geometries,
    upscale: JSON.parse(localStorage.getItem('touge-settings')).state.upscale,
    frame: game.renderer.info.frame, backend: game.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2',
  };
}

async function returning() {
  const g = window.__game;
  const group = g.scenery.group;
  const seen = new Set(), disposed = [];
  const record = ({ target }) => disposed.push(target.name || target.id);
  for (const root of [group, g.env.group]) root.traverse((o) => {
    if (o.geometry) seen.add(o.geometry);
    for (const m of [o.material].flat()) if (m)
      for (const value of Object.values(m)) if (value?.isTexture) seen.add(value);
  });
  for (const part of seen) part.addEventListener('dispose', record);
  try {
    g.keepCourses = 3;
    g.keepBudget = 500;
    const from = g.course.id;
    await g.switchCourse('oboro-downhill');
    g.startAttract();
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    if (!g.keptCourses.some((c) => c.id === from)) throw Error('Starting course was not kept');
    const pending = g.switchCourse(from);
    g.releaseKept();
    await pending;
    g.startAttract();
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    if (g.scenery.group !== group || g.keptCourses.length) throw Error('Expected a cache hit and an empty cache after release');
    if (disposed.length) throw Error('Resources of the returning course were disposed: ' + disposed.slice(0, 20).join(', '));
  } finally {
    for (const part of seen) part.removeEventListener('dispose', record);
  }
}

async function check(page, name, rows, errors) {
  const sample = async (action, frames = 30) => {
    const row = { action, ...await page.evaluate(memory, frames) };
    if (row.frame <= rows.at(-1)?.frame) errors.push(action + ' stopped drawing or reloaded');
    if (row.backend === 'webgl2' && rows[0]?.backend === 'webgpu') errors.push('Unexpected fallback');
    rows.push(row);
    return row;
  };
  await sample('start');
  if (name === 'scenery') {
    const cdp = await page.context().newCDPSession(page);
    for (const course of ['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline', 'edwards', 'autobahn']) {
      await page.evaluate(async (id) => {
        const g = window.__game;
        g.keepBudget = 0;
        if (g.course.id === id) return;
        await g.switchCourse(id);
        g.startAttract();
      }, course);
      const row = await sample(course, 45);
      if (row.course !== course) throw Error('Wrong course after switch');
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
      if (!usedSize || !backingStorageSize) throw Error('Missing browser heap counters');
      Object.assign(row, { usedSize, backingStorageSize });
      const mib = n => (n / 1048576).toFixed(2);
      console.log(course, 'JS heap', mib(usedSize), 'MiB, backing storage', mib(backingStorageSize), 'MiB');
    }
    await cdp.detach();
    return;
  }
  if (name === 'traffic') {
    for (const course of ['autobahn', 'kirifuri-lakeside']) {
      const count = await page.evaluate(async (id) => {
        const g = window.__game;
        const cars = () => ['raijin', 'r34'].map(car => {
          const prefix = g.course.id === 'autobahn' ? 'traffic-' : 'town-parked-';
          const mesh = g.scenery.group.getObjectByName(prefix + car);
          if (!mesh) throw Error('No ' + prefix + car);
          return mesh.geometry;
        });
        g.keepCourses = 1;
        g.keepBudget = 1024;
        const old = cars(), disposed = new Set();
        await g.switchCourse(id);
        g.startAttract();
        const active = cars();
        if (g.keptCourses.length !== 1) throw Error('Previous course not cached');
        for (let i = 0; i < 2; i++) {
          for (const name of ['position', 'normal']) {
            const a = old[i].attributes[name], b = active[i].attributes[name];
            if (a === b || a.array !== b.array) throw Error('Expected shared storage but separate attributes');
          }
        }
        for (const mesh of [...old, ...active]) mesh.addEventListener('dispose', ({ target }) => disposed.add(target));
        for (let n = 0; n < 15; n++) await new Promise(requestAnimationFrame);
        g.releaseKept();
        if (!old.every((m) => disposed.has(m)) || active.some((m) => disposed.has(m))) throw Error('Wrong traffic geometry retired');
        return active.reduce((sum, m) => sum + m.attributes.position.count, 0);
      }, course);
      const row = await sample(course + '-retained');
      if (row.course !== course || !count) throw Error('Traffic scene did not survive collection');
      row.trafficVertices = count;
    }
    return;
  }
  if (name === 'return') {
    await page.evaluate(returning);
    await sample('restored');
    return;
  }
  if (name === 'atlas') {
    const last = new Map();
    for (let i = 0; i < 3; i++) for (const id of ['edwards', 'autobahn']) {
      await page.evaluate(async (id) => {
        const g = window.__game;
        g.keepBudget = 0;
        await g.switchCourse(id);
        g.startAttract();
        if (g.course.id !== id || g.keptCourses.length) throw Error('Wrong course or cache');
      }, id);
      const row = await sample(id + '-' + i, 8);
      const previous = last.get(id);
      if (previous && (row.texturesSize > previous.texturesSize || row.textures > previous.textures))
        errors.push(id + ' gained ' + (row.texturesSize - previous.texturesSize) + ' texture bytes');
      last.set(id, row);
    }
    return;
  }
  await page.evaluate(() => window.__app.getState().go('settings'));
  const button = page.locator('.sl-row', { hasText: 'アップスケーリング' }).locator('button[aria-label="increase"]');
  for (let i = 0; i < 10; i++) {
    await button.click();
    const row = await sample('change-' + i);
    if (row.upscale !== (i % 2 === 0)) errors.push('Settings did not change');
    const last = rows.at(-3);
    if (last && (row.renderTargets > last.renderTargets || row.texturesSize > last.texturesSize))
      errors.push('Settings accumulated resources on change ' + i);
  }

  // Wait until the garage compile actually has the old render target bound.
  await page.evaluate(() => {
    const g = window.__game, renderer = g.renderer;
    const compile = renderer.compileAsync;
    renderer.compileAsync = function (...args) {
      renderer.compileAsync = compile;
      const result = compile.apply(this, args);
      const row = Array.from(document.querySelectorAll('.sl-row')).find((e) => e.textContent.includes('アップスケーリング'));
      row.querySelector('button[aria-label="increase"]').click();
      return result;
    };
    g.showGarage('e235');
  });
  await page.waitForFunction(() => window.__game?.garageCar?.spec.id === 'e235', null, { timeout: 90000 });
  if (!(await sample('compile')).upscale) errors.push('Did not change settings during compilation');
  await button.click();
  const end = await sample('garage');
  if (end.upscale || end.model !== 'e235') errors.push('Lost the garage model or settings');
}

async function run(browser, name) {
  const [quality, courseId] = cases[name];
  const settings = { quality, courseId, timeOfDay: 'dawn', masterVolume: 0, sfxVolume: 0, musicVolume: 0, upscale: false, upscaleMode: 'quality' };
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
  const rows = [], errors = [];
  const fail = (msg) => { if (errors.length < 16) errors.push(msg.slice(0, 280)); };
  try {
    await ctx.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort());
    await ctx.addInitScript((state) => localStorage.setItem('touge-settings', JSON.stringify({ state, version: 1 })), settings);
    const page = await ctx.newPage();
    page.setDefaultTimeout(180000);
    require('./asset-errors.cjs')(page, fail);
    page.on('pageerror', (err) => fail(err.message));
    page.on('console', (msg) => {
      const t = msg.text();
      if ((msg.type() === 'error' || /validation error|pipeline creation failed|shader error|CopyExternalImageToTexture|GPUDeviceLost/i.test(t)) &&
          !/net::ERR_FAILED|Failed to load resource/.test(t)) fail(t);
    });
    await page.goto(url + QUERY);
    await page.waitForFunction(() => window.__game?.phase === 'attract');
    await check(page, name, rows, errors);
    if (OUT) await page.screenshot({ path: OUT + '/' + name + '.jpg', type: 'jpeg', quality: 93 });
  } catch (err) {
    fail(String(err));
  } finally {
    await ctx.close();
  }
  if (errors.length) process.exitCode = 1;
  console.log(name, rows[0]?.backend, rows.map((r) => r.renderTargets + '/' + (r.texturesSize / 1e6).toFixed(1)).join(' '), errors);
  return { name, settings, rows, errors };
}

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME || '/usr/bin/google-chrome', headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan,WebGPU', '--enable-unsafe-webgpu'] });
  try {
    console.log('Render targets / texture MB');
    const data = [];
    for (const name of CASES.split(',')) {
      if (!Object.hasOwn(cases, name)) throw Error('Unknown case ' + name);
      data.push(await run(browser, name));
      if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(data, null, 2));
    }
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(String(err).slice(0, 400)); process.exitCode = 1; });
