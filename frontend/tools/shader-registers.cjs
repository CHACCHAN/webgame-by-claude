// What the graphics card's compiler makes of the game's shaders (Mesa RADV through Chrome's WebGPU): how many vector registers each needs,
// and so how many waves of its pixels are under way at once. A pixel mostly waits for textures: with twelve waves the card has other work
// meanwhile, with six it stands. On the RX 5700 XT (RDNA 1): up to 72 registers 14 waves, 84 → 12, 100 → 10, 128 → 8, 168 → 6.
// What takes registers is what waits: a value worked out early and used late, across a loop or a branch above all (docs/realism/round-2.md).
//   bun run preview --port 4173 … ; PLACE=shinjuku ONLY=city-walls node tools/shader-registers.cjs
// Env: URL (http://127.0.0.1:4173/; two builds: before@http://…:4174/,after@http://…:4173/), PLACE (oboro-downhill; a course, or shinjuku),
// TOD (night), QUALITY (high), ONLY (regexes over the materials' names, with commas; all), OUT=<dir> (each shader's WGSL and the compiler's
// dump, which `python3 tools/shader-live.py <dump>` reads: what waits where). A shader with less than 900 instructions is left out.
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('fs');
const E = process.env, ARGS = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--enable-webgpu-developer-features'];
const only = (E.ONLY || '.').split(',').map((o) => new RegExp(o)), PLACE = E.PLACE || 'oboro-downhill', TOD = E.TOD || 'night';
const BUILDS = (E.URL || 'http://127.0.0.1:4173/').split(',').map((t) => (/^[^/:]*@/.test(t) ? [t.slice(0, t.indexOf('@')), t.slice(t.indexOf('@') + 1)] : ['', t]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** the pipelines a build makes on the way to a place, as they were asked for */
async function pipelines([build, url]) {
  const browser = await chromium.launch({ executablePath, headless: true, args: ARGS });
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  await page.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort());
  await page.addInitScript((s) => {
    localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 }));
    window.__pipes = [];
    const code = new WeakMap(), D = GPUDevice.prototype, make = D.createShaderModule;
    D.createShaderModule = function (d) {
      const m = make.call(this, d);
      code.set(m, d.code);
      return m;
    };
    for (const k of ['createRenderPipeline', 'createRenderPipelineAsync']) {
      const was = D[k];
      D[k] = function (d) {
        const stage = (s) => s && { ...s, module: undefined, code: code.get(s.module) };
        window.__pipes.push(JSON.stringify({ label: d.label, vertex: stage(d.vertex), fragment: stage(d.fragment), primitive: d.primitive, depthStencil: d.depthStencil, multisample: d.multisample }));
        return was.call(this, d);
      };
    }
  }, { quality: E.QUALITY || 'high', resolutionScale: 1, timeOfDay: TOD, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill' });
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.evaluate(async ([place, tod]) => {
    const g = window.__game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await g.switchCourse(place);
    if (place === 'shinjuku') g.startRoam({ carId: 'r34' });
    else g.startRace({ mode: 'free', carId: 'r34', timeOfDay: tod });
    for (let i = 0; i < 600 && !['roam', 'countdown', 'racing'].includes(g.phase); i++) await wait(200);
    g.applyTimeOfDay(tod);
    await wait(2500);
  }, [PLACE, TOD]);
  const all = (await page.evaluate(() => window.__pipes)).map((s) => JSON.parse(s)), seen = new Set();
  await browser.close();
  return all.filter((p) => p.fragment && only.some((o) => o.test(p.label || '')) && !seen.has(p.fragment.code) && seen.add(p.fragment.code)).map((p) => ({ ...p, build, name: (p.label || '-').replace(/^renderPipeline_/, '').replace(/_\d*$/, '') }));
}

(async () => {
  const pipes = (await Promise.all(BUILDS.map(pipelines))).flat();
  if (E.OUT) fs.mkdirSync(E.OUT, { recursive: true });
  // (each is compiled once more, alone, in a browser whose driver says what it does)
  const server = await chromium.launchServer({ executablePath, headless: true, args: ARGS, env: { ...process.env, RADV_DEBUG: 'shaderstats,nocache' + (E.OUT ? ',shaders' : ''), MESA_SHADER_CACHE_DISABLE: 'true' } });
  let said = '';
  for (const out of [server.process().stderr, server.process().stdout]) out.on('data', (d) => (said += d));
  const browser = await chromium.connect(server.wsEndpoint()), page = await browser.newPage();
  // (an empty page, not the game: it would have its own shaders compiled in between)
  await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<title>shaders</title>' }));
  await page.goto(BUILDS[0][1]);
  await page.evaluate(async () => {
    const a = await navigator.gpu.requestAdapter(), limits = {};
    for (const k in a.limits) if (/^max/.test(k)) limits[k] = a.limits[k];
    window.dev = await a.requestDevice({ requiredFeatures: [...a.features], requiredLimits: limits });
  });
  const rows = [];
  for (const [i, p] of pipes.entries()) {
    await wait(120);
    said = '';
    const failed = await page.evaluate(async (p) => {
      const stage = ({ code, ...rest }) => ({ ...rest, module: window.dev.createShaderModule({ code }) });
      try {
        await window.dev.createRenderPipelineAsync({ layout: 'auto', vertex: stage(p.vertex), fragment: stage(p.fragment), primitive: p.primitive, depthStencil: p.depthStencil, multisample: p.multisample });
      } catch (e) {
        return String(e.message).slice(0, 400);
      }
      return '';
    }, p);
    // (the driver goes on talking after the pipeline is there: until it has said the last figure and then nothing for a while)
    for (let k = 0, was = -1; k < 60 && !(/Pixel Shader[\s\S]*VOPD/.test(said) && said.length === was); k++) (was = said.length), await wait(120);
    if (failed) console.error(p.name, failed);
    if (E.OUT) {
      const file = `${E.OUT}/${[p.build, p.name, i].filter((x) => x !== '').join('-').replace(/[^\w.-]+/g, '_')}`;
      fs.writeFileSync(`${file}.wgsl`, p.fragment.code);
      fs.writeFileSync(`${file}.txt`, said);
    }
    const size = (s) => +(/Code size: *(\d+)/i.exec(s) || [0, 0])[1], part = said.split(/(?=Fragment Shader|Pixel Shader|Vertex Shader)/i).filter((s) => /^(Fragment|Pixel)/i.test(s)).sort((a, b) => size(b) - size(a))[0] || '';
    const get = (k) => +(new RegExp(`${k}: *([\\d.]+)`, 'i').exec(part) || [0, NaN])[1];
    rows.push({ build: p.build, name: p.name, registers: get('VGPRS'), waves: get('Subgroups per SIMD'), code: get('Code size'), instructions: get('Instructions'), cost: get('Inverse Throughput'), spilled: get('Spilled VGPRs') });
  }
  await browser.close();
  await server.close();
  if (rows.some((r) => !(r.cost > 0))) console.error('(a shader without figures: once more)');
  for (const r of rows.filter((r) => !(r.instructions < 900)).sort((a, b) => b.registers - a.registers || a.name.localeCompare(b.name)))
    console.log(`${r.build.padEnd(8)} ${r.name.padEnd(32)} ${String(r.registers).padStart(4)} registers ${String(r.waves).padStart(3)} waves ${String(r.code).padStart(7)} bytes  cost ${String(r.cost).padStart(6)}${r.spilled ? `  spilled ${r.spilled}` : ''}`);
})().catch((e) => (console.error(e), process.exit(1)));
