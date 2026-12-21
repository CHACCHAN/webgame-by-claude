// Rear lens test on shipped vehicles. Compare switches at the same pose, including their actual GPU output.
// API_PROXY=http://127.0.0.1:9 npx vite preview
// [WET=1] [QUERY=?webgl=1] [CARS=su7,u9,cybertruck] [QUALITY=ultra] node tools/optics.cjs /tmp/optics
// WHEELS=1 node tools/optics.cjs /tmp/wheels compares the original and batched wheel draws at dawn.
// JETS=1 node tools/optics.cjs /tmp/jets checks the exhaust, spill and rain images at Edwards.
// REAR=1 node tools/optics.cjs /tmp/rear checks tail and exhaust lighting on actual pavement.
// PHASES=21 QUALITY=low W=854 H=480 node tools/optics.cjs /tmp/strips checks the SU7 across one pixel.
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('node:fs');
const path = require('node:path');
const jets = process.env.JETS === '1';
const rear = process.env.REAR === '1';
const phases = Math.floor(Number(process.env.PHASES)) || 0;
const roadCars = 'r34,hayate,shiden,supra,raijin,s15,su7,cybertruck,u9';
const { QUERY = '', W = 1440, H = 810, QUALITY = 'ultra', COURSE = jets ? 'edwards' : 'oboro-downhill',
  CARS = phases ? 'su7' : jets ? 'su47,f15c,f15j' : rear ? roadCars + ',nsr250r,ninjah2,hayabusa' : roadCars,
  URL = 'http://127.0.0.1:4173/' } = process.env;
const dest = process.argv[2];
const wheels = process.env.WHEELS === '1';
if (dest) fs.mkdirSync(dest, { recursive: true });

async function light(state) {
  const g = window.__game, car = g.garageCar;
  const root = car.rig.root, V = g.camera.position.constructor;
  if (state === 'position') {
    g.garageOrbit = { yaw: Math.PI, pitch: 0.093, dist: 4.26 * g.garageScale };
    g.garageFraming = { right: 0, up: 0, zoom: 1 };
    g.garageLens = 1;
    g.camera.fov = 38;
    g.camera.updateProjectionMatrix();
    root.updateWorldMatrix(true, false);
    const z = -car.spec.size.length * 0.5;
    const aim = car.spec.id === 'cybertruck' ? 0.958 : 0.74;
    g.spy = { from: root.localToWorld(new V(0, aim + 0.31, z - 2.07)), at: root.localToWorld(new V(0, aim, z)) };
  }
  car.setHeadlights(state === 'day' ? 0 : 1, true);
  car.setBrakeLights(state === 'stop', state === 'reverse');
  for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame);
  const parts = [];
  car.root.traverse(m => {
    if (m.userData.rearLights) parts.push(m.material.name);
  });
  return { parts, reverse: car.reverseLamps.length };
}

// Read the screenshot outside the rendering context. Compare large differences in the
// lens area to exclude dither, film grain, and the edge of the sky. A stop lens may
// already saturate the red channel, in which case the green or blue channel rises.
async function count(encoded) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const frames = [];
  for (const data of encoded) {
    const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([raw], { type: 'image/jpeg' }));
    canvas.width = image.width;
    canvas.height = image.height;
    ctx.drawImage(image, 0, 0);
    image.close();
    frames.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  }
  const [base, stop, reverse] = frames;
  let brake = 0, white = 0;
  for (let y = Math.floor(canvas.height * 0.08); y < canvas.height * 0.92; y++) {
    for (let x = Math.floor(canvas.width * 0.08); x < canvas.width * 0.92; x++) {
      const i = (y * canvas.width + x) * 4;
      if (stop[i] > 140 && stop[i] > stop[i + 1] + 28 &&
        Math.max(stop[i] - base[i], stop[i + 1] - base[i + 1]) > 24) brake++;
      if (Math.min(reverse[i], reverse[i + 1], reverse[i + 2]) > 140 &&
        Math.min(reverse[i] - base[i], reverse[i + 1] - base[i + 1], reverse[i + 2] - base[i + 2]) > 34) white++;
    }
  }
  return { brake, white };
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--enable-unsafe-webgpu'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
    await ctx.route(u => u.pathname.startsWith('/api/'), route => route.abort());
    const page = await ctx.newPage();
    const errors = [];
    require('./asset-errors.cjs')(page, message => errors.push(message.slice(0, 350)));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if ((m.type() === 'error' || /validation error|pipeline creation failed|shader error|CopyExternalImageToTexture/i.test(m.text())) &&
        !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 350));
    });
    await page.addInitScript(settings => localStorage.setItem('touge-settings', JSON.stringify({ state: settings, version: 1 })),
      { quality: QUALITY, timeOfDay: wheels ? 'dawn' : 'night', masterVolume: 0, courseId: COURSE, showFps: false });
    await page.goto(URL + QUERY);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 180000 });
    console.log(await page.evaluate(() => window.__game.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'));
    await page.addStyleTag({ content: '.overlay,.hud,.grains,.touch-controls{display:none!important;}' });
    for (const id of CARS.split(',')) {
      if (phases > 0) {
        await require('./strip-optics.cjs')(page, id, dest, phases);
        continue;
      }
      await page.evaluate(c => window.__game.showGarage(c), id);
      await page.waitForFunction(c => window.__game.garageCar?.spec?.id === c, id, { timeout: 60000 });
      if (jets) {
        await require('./jet-optics.cjs')(page, id, dest, QUALITY);
        continue;
      }
      if (rear) {
        await require('./rear-optics.cjs')(page, id, dest, QUALITY);
        continue;
      }
      if (wheels) {
        await require('./wheel-check.cjs')(page, id, dest);
        continue;
      }
      const photos = [];
      let rig;
      for (const state of ['position', 'stop', 'reverse', 'day']) {
        rig = await page.evaluate(light, state);
        const file = dest && path.join(dest, id + '-' + state + '.jpg');
        const jpeg = await page.screenshot({ path: file, type: 'jpeg', quality: 97 });
        if (state !== 'day') photos.push(jpeg.toString('base64'));
      }
      const { brake, white } = await page.evaluate(count, photos);
      console.log(id, 'brake', brake, 'reverse', white, 'sockets', rig.reverse, rig.parts);
      if (brake < +W * +H * 0.00004) errors.push(id + ' brake dark');
      if (rig.reverse && white < +W * +H * 0.00001) errors.push(id + ' reverse dark');
    }
    if (process.env.WET === '1') {
      for (const id of CARS.split(',')) await require('./wet-optics.cjs')(page, id, dest);
    }
    if (errors.length) throw Error(errors.slice(0, 10).join('\n'));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
