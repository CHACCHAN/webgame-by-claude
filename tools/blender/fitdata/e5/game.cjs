// Check the packed E5 and the H5 paint switch at 1280 px in the actual garage.
// From frontend: /webgame-by-claude/tools/gate/run.sh gpu node ../tools/blender/fitdata/e5/game.cjs OUT
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../../frontend');
const { chromium, executablePath } = require(path.join(root, 'tools/browser.cjs'));
const requireFrontend = require('node:module').createRequire(path.join(root, 'package.json'));

async function main(out) {
  if (!out) throw Error('supply an output directory');
  fs.mkdirSync(out, { recursive: true });
  process.env.API_PROXY = 'http://127.0.0.1:9';
  const { createServer } = await import(requireFrontend.resolve('vite'));
  const server = await createServer({
    root, cacheDir: path.resolve(out, 'vite-cache'), logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null,
      fs: { allow: [root, fs.realpathSync(path.join(root, 'node_modules'))] } },
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ executablePath, headless: true, args: [
      '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU',
    ] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    let h5Loaded = false;
    page.on('response', response => {
      if (response.ok() && new URL(response.url()).pathname.endsWith('/models/trains/e5-h5.glb')) h5Loaded = true;
    });
    await page.route(u => ['/api/', '/app/', '/tts/'].some(prefix => u.pathname.startsWith(prefix)), r => r.abort());
    page.on('pageerror', err => { process.exitCode = 1; console.error(err.message); });
    page.on('console', m => {
      if (/validation error|invalid pipeline|pipeline creation failed|THREE\.(TSL|WebGPU)/i.test(m.text())) {
        console.error(m.text().slice(0, 300));
        process.exitCode = 1;
      }
    });
    await page.addInitScript(() => localStorage.setItem('touge-settings', JSON.stringify({ state: {
      quality: 'high', resolutionScale: 1, timeOfDay: 'dawn', masterVolume: 0, musicVolume: 0,
      sfxVolume: 0, controlsGuide: false, showFps: false,
    }, version: 1 })));
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
    await page.waitForFunction(() => window.__game?.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay,.hud,.touch-controls,.grains,.fs-toggle{display:none!important}' });
    await page.evaluate(() => window.__game.showGarage('e5'));
    await page.waitForFunction(() => window.__game.garageCar?.spec.id === 'e5' && !window.__game.garagePending,
      null, { timeout: 180000 });
    for (const [view, eye, target] of [
      ['front34', [5,2.5,20], [0,1.4,10]], ['head', [.12,1.65,18.8], [0,1.4,12]],
      ['visor', [2.8,3.7,10.7], [0,2.65,6.7]],
      ['h5', [5,2.5,20], [0,1.4,10]],
    ]) {
      if (view === 'h5') {
        await page.evaluate(() => window.__game.setGarageColor('#7a5aa6'));
        await page.waitForFunction(() => {
          const g = window.__game;
          return !g.garagePending && g.garageCar?.color === '#7a5aa6' && g.garageCar.rig.train;
        }, null, { timeout: 60000 });
        if (!h5Loaded) throw Error('H5 selected without the H5 model');
      }
      console.log(view, await page.evaluate(async ([eye, target]) => {
        const g = window.__game, v = g.garageCar, cab = v.rig.train.cars[0];
        cab.updateWorldMatrix(true, false);
        const place = p => new g.camera.position.constructor(...p).applyMatrix4(cab.matrixWorld);
        g.spy = { from: place(eye), at: place(target) };
        for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
        return { backend: g.renderer.backend.constructor.name, meshes: cab.children.length };
      }, [eye, target]));
      await page.screenshot({ path: path.join(out, view+'.png') });
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}
main(process.argv[2]).catch(err => { console.error(err); process.exitCode = 1; });
