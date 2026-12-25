// Does a glint hold? A ball in the car's own paint (its shape from sines: no fold in it) stands under the morning sun where
// the car stood, two kilometres from the middle of the land, and the camera stands still: after a hundred frames the
// sun's image on it must be a round dot, its light falling to all sides, and nothing beside it darker than the paint. The
// anti-aliasing over time (quality ultra on WebGPU, `render/temporalAA.ts`) once made black texels there and combed the
// dot into stripes: dips of 0.47 and 0.28 of the paint's light, 0.05 and 0.03 since.
//   URL=http://127.0.0.1:4173/ node tools/glint.cjs [out.png]        (exit 1: it does not hold)
// Env: QUALITY, QUERY ('?webgl=1'), SET (JSON merged into the settings, e.g. '{"upscale":true}'), CHROME, PW_MODULE.
const { chromium, executablePath } = require('./browser.cjs');
const sharp = require('sharp');
const W = 1920, H = 1080, CW = 120, CH = 90, Z = 4, LINE = [...Array(19).keys()].map((i) => i - 9);
/** eye and aim in the car's frame (left, up, forward), and how near that is */
const VIEWS = [['1.3 m', [0.93, 0.94, -3.32], [0.74, 0.55, -2.1]], ['0.4 m', [0.79, 0.65, -2.42], [0.757, 0.53, -2.03]]];

function ball(views) {
  const g = window.__game, V = g.camera.position.constructor, root = g.player.visual.root;
  const place = (q) => new V(q[0], q[1] - g.player.sim.rideHeight, q[2]).applyQuaternion(root.quaternion).add(root.position);
  let paint = null;
  root.traverse((o) => { if (o.material?.name === 'paint' && 'clearcoat' in o.material) paint ??= o; });
  const round = 128, down = 64, at = [], index = [], had = paint.geometry.attributes;
  for (let i = 0; i <= down; i++) for (let j = 0; j <= round; j++) {
    const a = Math.PI * i / down, b = 2 * Math.PI * j / round;
    at.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
  }
  for (let i = 0; i < down; i++) for (let j = 0; j < round; j++) {
    const a = i * (round + 1) + j, c = a + round + 1;
    index.push(a, a + 1, c + 1, a, c + 1, c);
  }
  // (three.js' plain attribute, found through one that is there: the classes have other names in a build. Those with a kind
  // of number in their name go through it, whatever array they are given)
  let Attribute = [...Object.values(had), paint.geometry.index].find((a) => a?.isBufferAttribute).constructor;
  while (!Object.hasOwn(Attribute.prototype, 'applyMatrix4')) Attribute = Object.getPrototypeOf(Attribute);
  const shape = new paint.geometry.constructor(), put = (name, list, size) => shape.setAttribute(name, new Attribute(new Float32Array(list), size));
  put('position', at.map((x) => x * 0.06), 3);
  put('normal', at, 3);
  if (had.uv) put('uv', new Array(at.length / 3 * 2).fill(0), 2);
  shape.setIndex(index);
  const mesh = new paint.constructor(shape, paint.material);
  mesh.receiveShadow = true;
  mesh.layers.mask = paint.layers.mask;
  for (const c of root.children) c.visible = false;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.position.copy(root.worldToLocal(place([0.737, 0.495, -2.01])));
  window.__view = (k) => { g.spy = { from: place(views[k][1]), at: place(views[k][2]) }; };
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage(), tiles = [];
  await page.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort());
  page.on('pageerror', (e) => { console.error('PAGE ERROR', e.message); process.exitCode = 1; });
  const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: 'dawn', masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'kirifuri-lakeside', controlsGuide: false, cornerGuide: false, showFps: false, ...JSON.parse(process.env.SET || '{}') };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
  await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, .fs-toggle { display: none !important; }' });
  await page.evaluate(() => { const g = window.__game; g.startRace({ mode: 'time_attack', carId: 'hayate' }); g.countdownT = 0.01; });
  await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.setPaused(true);
    g.player.sim.resetOnTrack(2270, 0);
    g.player.proj.index = -1;
    g.chase.reset();
    g.setPaused(false);
    for (let i = 0; i < 45; i++) g.update(1 / 60);
    g.setPaused(true);
  });
  // (exposed two stops under the picture: the paint is white in the sun, and a glint on it could not be told from it)
  await page.evaluate(() => {
    const g = window.__game;
    if (g.meter) g.meter.share.value = 0;
    if (g.held) g.held.share.value = 0;
    g.renderer.toneMappingExposure *= 0.25;
  });
  await page.evaluate(ball, VIEWS);
  for (const [k, [name]] of VIEWS.entries()) {
    await page.evaluate((k) => new Promise((done) => { window.__view(k); let i = 0; const f = () => (++i > 100 ? done() : requestAnimationFrame(f)); f(); }), k);
    const cut = sharp(await page.screenshot({ type: 'png' })).extract({ left: (W - CW) / 2, top: (H - CH) / 2, width: CW, height: CH });
    const { data, info } = await cut.clone().greyscale().raw().toBuffer({ resolveWithObject: true });
    const light = (x, y) => (data[(y * CW + x) * info.channels] / 255) ** 2.2;
    let top = [0, 0, 0];
    for (let y = 12; y < CH - 12; y++) for (let x = 12; x < CW - 12; x++) if (light(x, y) > top[0]) top = [light(x, y), x, y];
    // the paint round it, and the deepest dip between two lighter places of a row or a column across it: a round dot has none
    const round = [], across = [];
    for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) if (Math.hypot(x, y) >= 8) round.push(light(top[1] + x, top[2] + y));
    const paint = round.sort((a, b) => a - b)[round.length >> 1];
    for (let k = -6; k <= 6; k++) across.push(LINE.map((i) => light(top[1] + i, top[2] + k)), LINE.map((i) => light(top[1] + k, top[2] + i)));
    const dip = Math.max(...across.flatMap((l) => l.map((v, i) => Math.min(Math.max(0, ...l.slice(0, i)), Math.max(0, ...l.slice(i + 1))) - v))) / paint, holds = top[0] > 1.4 * paint && dip < 0.1;
    console.log(`${name}: a glint of ${(top[0] / paint).toFixed(2)} of the paint's light, the deepest dip in it or beside it ${dip.toFixed(3)}${holds ? '' : ': does not hold'}`);
    if (!holds) process.exitCode = 1;
    tiles.push(await cut.clone().resize(CW * Z, CH * Z, { kernel: 'nearest' }).png().toBuffer());
  }
  await browser.close();
  if (process.argv[2]) await sharp({ create: { width: VIEWS.length * CW * Z, height: CH * Z, channels: 3, background: '#000' } }).composite(tiles.map((input, i) => ({ input, left: i * CW * Z, top: 0 }))).png().toFile(process.argv[2]);
})().catch((e) => { console.error(e); process.exit(1); });
