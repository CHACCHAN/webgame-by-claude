// The sheet a car is judged by: the model the game loads, in the game itself, at one place, in one light, through one camera;
// with MODELS several models of it side by side.
//   URL=http://127.0.0.1:4173/ node tools/car-sheet.cjs r34 ../docs/visuals/cars/r34.jpg
//   MODELS=before@/tmp/r34-old.glb,now node tools/car-sheet.cjs r34 /tmp/pair.jpg
// Every picture is a cut of 960×540 pixels, 1:1, out of a 1920×1080 frame at quality ultra: what a player at 1080p has
// on the screen, not a scaled-down beauty shot. By day the car stands at Kirifuri's lake with the morning sun on its
// left front (s 2270); by night 90 m further on under a street lamp (s 2360), its lamps on; the garage as the car
// select has it. The numbers (triangles, draw calls of the frame) go to the console and onto the sheet.
// A bike (an id under public/models/bikes) is taken with its rider, from as near as its size asks for, the rider in rows of his own.
// Views are in the car's own frame (['c', left, up, forward], metres from the ground between the axles; tools/look.cjs);
// a car whose lamps are elsewhere gets its own targets in CARS.
// Env: MODELS (default `now`): comma list of `now` (the file the game loads) or `<name>@<file.glb>` (the page gets that file
// instead), one column each; URL, CHROME, PW_MODULE, QUALITY (ultra), COURSE, STATION, ONLY (labels, comma list),
// RAW=<dir> (keeps the cuts), COLOR (hex, default the car's first swatch). Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`.
const { chromium, executablePath } = require('./browser.cjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const [id, out] = process.argv.slice(2);
if (!id || !out) {
  console.error('usage: node tools/car-sheet.cjs <car id> <out.jpg>');
  process.exit(1);
}
const URL_ = process.env.URL || 'http://127.0.0.1:4173/';
const COURSE = process.env.COURSE || 'kirifuri-lakeside';
const STATION = +(process.env.STATION || 2270), NIGHT_STATION = +(process.env.NIGHT_STATION || 2360);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const MODELS = (process.env.MODELS || 'now').split(',').map((m) => m.split('@'));
const W = 1920, H = 1080, CW = 960, CH = 540;

/** where a car's details are (left side; m from the ground between the axles) */
const CARS = {
  r34: { head: [0.62, 0.62, 1.98], tail: [0.48, 0.70, -2.18], door: [0.86, 0.72, 0.1], wheel: [0.86, 0.34, 1.33] },
  s15: { head: [0.60, 0.615, 1.97], tail: [0.54, 0.785, -2.08], door: [0.84, 0.72, 0.1], wheel: [0.84, 0.32, 1.26] },
  supra: { head: [0.56, 0.63, 1.98], tail: [0.45, 0.80, -2.16], door: [0.86, 0.72, 0.0], wheel: [0.87, 0.34, 1.275] },
  hayate: { head: [0.56, 0.62, 1.96], tail: [0.48, 0.70, -2.12], door: [0.83, 0.72, 0.0], wheel: [0.80, 0.30, 1.20] },
  raijin: { head: [0.60, 0.63, 1.98], tail: [0.58, 0.79, -2.08], door: [0.85, 0.74, -0.05], wheel: [0.86, 0.34, 1.2625] },
  u9: { head: [0.66, 0.56, 2.20], tail: [0.50, 0.86, -2.34], door: [0.92, 0.70, 0.1], wheel: [1.0, 0.36, 1.45] },
  shiden: { head: [0.58, 0.56, 1.88], tail: [0.55, 0.76, -2.08], door: [0.86, 0.66, 0.30], wheel: [0.86, 0.34, 1.2125] },
  su7: { head: [0.72, 0.66, 2.10], tail: [0.50, 0.82, -2.36], door: [0.93, 0.80, 0.1], wheel: [1.0, 0.35, 1.50] },
  cybertruck: { head: [0.72, 0.80, 2.50], tail: [0.62, 0.98, -2.98], door: [1.0, 1.15, 0.6], wheel: [1.02, 0.45, 1.8175] },
};
const at = CARS[id] || { head: [0.6, 0.62, 1.95], tail: [0.5, 0.7, -2.1], door: [0.86, 0.72, 0.1], wheel: [0.86, 0.34, 1.3] };
const near = (p, d) => [['c', p[0] + d[0], p[1] + d[1], p[2] + d[2]], ['c', ...p]];
const KIND = fs.existsSync(path.join(__dirname, `../public/models/bikes/${id}.glb`)) ? 'bikes' : 'cars', BIKE = KIND === 'bikes';
const DAY = BIKE ? [
  ['front34', '前 3/4', ['c', 1.55, 1.15, 2.55], ['c', 0, 0.66, 0.05]],
  ['side', '横（左）', ['c', 3.35, 0.9, -0.05], ['c', 0, 0.68, -0.05]],
  ['side-right', '横（右）', ['c', -3.35, 0.9, -0.05], ['c', 0, 0.68, -0.05]],
  ['rear34', '後ろ 3/4', ['c', 1.5, 1.3, -2.6], ['c', 0, 0.68, -0.05]],
  ['front', '正面', ['c', 0, 0.98, 3.35], ['c', 0, 0.68, 0]],
  ['rear', '真後ろ', ['c', 0, 1.15, -3.3], ['c', 0, 0.70, 0]],
  ['face', '顔', ['c', 0.42, 0.98, 2.0], ['c', 0.02, 0.78, 0.62]],
  ['engine', 'エンジンまわり', ['c', 1.55, 0.72, 0.15], ['c', 0.1, 0.46, 0.0]],
  ['rider', 'ライダー', ['c', 1.35, 1.45, 0.75], ['c', 0.05, 0.98, -0.05]],
  ['back', 'ライダーの背中', ['c', 0.75, 1.75, -1.55], ['c', 0, 0.98, -0.1]],
  ['hands', '手と計器', ['c', 0.62, 1.42, -0.12], ['c', 0.16, 0.93, 0.42]],
] : [
  ['front34', '前 3/4', ['c', 2.7, 1.2, 4.3], ['c', 0, 0.55, 0.35]],
  ['side', '横', ['c', 5.4, 0.9, 0], ['c', 0, 0.62, 0]],
  ['rear34', '後ろ 3/4', ['c', 2.7, 1.3, -4.3], ['c', 0, 0.6, -0.35]],
  ['front', '正面', ['c', 0, 0.95, 5.2], ['c', 0, 0.6, 0]],
  ['rear', '真後ろ', ['c', 0, 1.0, -5.2], ['c', 0, 0.66, 0]],
  ['head', 'ヘッドランプ', ...near(at.head, [0.62, 0.22, 1.15])],
  ['tail', 'テールランプ', ...near(at.tail, [0.45, 0.24, -1.2])],
  ['wheel', '前輪とフェンダー', ...near(at.wheel, [1.25, 0.22, 0.55])],
  ['rearwheel', '後輪とフェンダー', ...near([at.wheel[0], at.wheel[1], -at.wheel[2]], [1.25, 0.10, 0.35])],
  ['door', 'ドア・窓・合わせ目', ...near(at.door, [1.9, 0.5, 0.75])],
];
const NIGHT = BIKE ? [
  ['night-front', '夜 前（灯火点灯）', ['c', 1.55, 1.15, 2.55], ['c', 0, 0.66, 0.05]],
  ['night-rear', '夜 後ろ（灯火点灯）', ['c', 1.5, 1.3, -2.6], ['c', 0, 0.68, -0.05]],
] : [
  ['night-front', '夜 前（灯火点灯）', ['c', 2.7, 1.2, 4.3], ['c', 0, 0.55, 0.35]],
  ['night-rear', '夜 後ろ（灯火点灯）', ['c', 2.7, 1.3, -4.3], ['c', 0, 0.6, -0.35]],
];

async function pictures(browser, [name, file], tod, views, garage) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  if (file) await ctx.route((url) => url.pathname === `/models/${KIND}/${id}.glb`, (r) => r.fulfill({ path: file, contentType: 'model/gltf-binary' }));
  const page = await ctx.newPage();
  const fail = (m) => { console.error(name, tod, m.slice(0, 400)); process.exitCode = 1; };
  require('./asset-errors.cjs')(page, fail);
  page.on('pageerror', (e) => fail('PAGE ERROR ' + e.message));
  page.on('console', (m) => {
    if (/net::ERR_FAILED|Failed to load resource/.test(m.text())) return;
    if (m.type() === 'error' || /validation error|invalid shader|async render pipeline creation failed/i.test(m.text())) fail(m.text());
  });
  const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: tod, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: COURSE, controlsGuide: false, cornerGuide: false, showFps: false };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains, .fs-toggle { display: none !important; }' });
  const cut = async (label, png) => {
    const jpg = await sharp(png).extract({ left: (W - CW) / 2, top: (H - CH) / 2, width: CW, height: CH }).png().toBuffer();
    if (process.env.RAW) fs.writeFileSync(path.join(process.env.RAW, `${id}-${name}-${label}.png`), jpg);
    shots[label] = jpg;
  };
  const shots = {};
  const frames = (n) => page.evaluate((k) => new Promise((res) => {
    let i = 0;
    const f = () => (++i >= k ? res() : requestAnimationFrame(f));
    requestAnimationFrame(f);
  }), n);
  if (garage) {
    await page.evaluate(([vid, color]) => window.__game.showGarage(vid, color), [id, process.env.COLOR]);
    await page.waitForFunction((vid) => window.__game.garageCar && window.__game.garageCar.spec.id === vid, id, { timeout: 120000 });
    await page.evaluate((bike) => {
      const g = window.__game, nose = g.garageCar.root.rotation.y;
      const side = Math.cos(nose + 0.72 - g.garageViewYaw) >= Math.cos(nose - 0.72 - g.garageViewYaw) ? 1 : -1;
      g.garageOrbit = { yaw: nose + side * 0.72 - g.garageViewYaw, pitch: 0.17, dist: 8.6 * g.garageScale * (bike ? 0.8 : 0.62) };
      g.garageFraming = { right: 0, up: 0, zoom: 1 };
    }, BIKE);
    // the camera glides to its place while the model's shaders compile
    const eye = () => page.evaluate(() => window.__game.camera.position.toArray().map((x) => x.toFixed(4)).join());
    for (let still = 0, prev = '', t0 = Date.now(); still < 4 && Date.now() - t0 < 60000; ) {
      await frames(15);
      const now = await eye();
      still = now === prev ? still + 1 : 0;
      prev = now;
    }
    await cut('garage', await page.screenshot({ type: 'png' }));
  }
  await page.evaluate(([car, color]) => {
    const g = window.__game;
    g.startRace({ mode: 'time_attack', carId: car, color });
    g.countdownT = 0.01;
  }, [id, process.env.COLOR]);
  await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
  const count = await page.evaluate((s) => {
    const g = window.__game;
    g.setPaused(true);
    g.player.sim.resetOnTrack(s, 0);
    g.player.proj.index = -1;
    g.chase.reset();
    g.setPaused(false);
    // the tyres settle on the road and the visual suspension catches up
    for (let i = 0; i < 45; i++) g.update(1 / 60);
    g.setPaused(true);
    g.update(1 / 60);
    let triangles = 0, meshes = 0;
    g.player.visual.root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData.shadowHull || !o.layers.test(g.camera.layers)) return;
      meshes++;
      triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    });
    return { triangles, meshes };
  }, tod === 'night' ? NIGHT_STATION : STATION);
  const calls = {};
  for (const [label, , from, to] of views) {
    if (ONLY && !ONLY.includes(label)) continue;
    await page.evaluate(([f, a]) => {
      const g = window.__game, V = g.camera.position.constructor, root = g.player.visual.root;
      const place = (q) => new V(q[1], q[2] - g.player.sim.rideHeight, q[3]).applyQuaternion(root.quaternion).add(root.position);
      g.spy = { from: place(f), at: place(a) };
    }, [from, to]);
    await frames(45);
    calls[label] = await page.evaluate(() => ({ ...window.__game.renderer.info.render }));
    await cut(label, await page.screenshot({ type: 'png' }));
  }
  await ctx.close();
  return { shots, count, calls };
}

(async () => {
  if (process.env.RAW) fs.mkdirSync(process.env.RAW, { recursive: true });
  const args = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'];
  const browser = await chromium.launch({ executablePath, headless: true, args });
  const all = async (tod, views, garage) => {
    const made = [];                                                        // (two pages at a time)
    for (let i = 0; i < MODELS.length; i += 2) made.push(...await Promise.all(MODELS.slice(i, i + 2).map((m) => pictures(browser, m, tod, views, garage))));
    return made;
  };
  let day, night;
  try {
    const wantNight = !ONLY || ONLY.some((l) => /night|garage/.test(l));
    [day, night] = [await all('dawn', DAY, false), wantNight ? await all('night', NIGHT, true) : null];
  } finally {
    await browser.close();
  }
  const size = (f) => (fs.statSync(f).size / 1e6).toFixed(2);
  const n = (x) => Math.round(x).toLocaleString('en');
  const heads = MODELS.map(([name, file], i) => `${name === 'now' ? id : `${name}  ${id}`}  ${size(file ?? path.join(__dirname, '../public/models', KIND, `${id}.glb`))} MB・三角形 ${n(day[i].count.triangles)}`);
  for (const [i, [name]] of MODELS.entries()) {
    console.log(name, 'triangles', n(day[i].count.triangles), 'meshes', day[i].count.meshes, 'frame:', Object.entries(day[i].calls).map(([l, c]) => `${l} ${c.drawCalls ?? c.calls} calls ${n(c.triangles)} tris`).join(', '));
  }
  // the sheet: a head line, then one row per view, one column per model
  const rows = [...DAY, ...NIGHT, ['garage', 'ガレージ（夜）']].filter(([l]) => (day[0].shots[l] || night?.[0].shots[l]) && (!ONLY || ONLY.includes(l)));
  const GAP = 8, TOP = 54;
  const width = MODELS.length * (CW + GAP) + GAP, height = TOP + rows.length * (CH + GAP);
  const text = (x, y, s, px, fill) => `<text x="${x}" y="${y}" font-family="Noto Sans CJK JP, IPAGothic, sans-serif" font-size="${px}" fill="${fill}">${s}</text>`;
  const layers = [];
  let svg = heads.map((s, i) => text(GAP * (i + 1) + CW * i + 6, 36, s, 24, '#e9edf5')).join('');
  rows.forEach(([label, name], r) => {
    MODELS.forEach((_, i) => {
      const left = GAP + i * (CW + GAP), top = TOP + r * (CH + GAP);
      layers.push({ input: day[i].shots[label] || night[i].shots[label], left, top });
      svg += `<rect x="${left}" y="${top}" width="${name.length * 20 + 24}" height="32" fill="#0b111c" fill-opacity="0.62"/>` + text(left + 10, top + 23, name, 19, '#e9edf5');
    });
  });
  layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${svg}</svg>`), left: 0, top: 0 });
  await sharp({ create: { width, height, channels: 3, background: '#0b111c' } }).composite(layers).jpeg({ quality: 84, mozjpeg: true }).toFile(out);
  console.log(`${out}: ${width}×${height}, ${n(fs.statSync(out).size / 1024)} kB`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
