// Render known lighting and reflection cases in floating point, on both backends.
// node tools/light-checks.cjs   CHROME, PW_MODULE as for beam-twin.cjs. No preview required.
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const path = require('node:path');
function bundle(entry) {
  return require('esbuild').buildSync({ entryPoints: [path.join(__dirname, entry + '.entry.ts')],
    format: 'esm', bundle: true, write: false, target: 'es2022' }).outputFiles[0].contents;
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  try {
    for (const suite of ['particle-light', 'reflections', 'grazing', 'field-lights']) {
      const js = bundle(suite);
      for (const webgl of [false, true]) {
        const page = await browser.newPage();
        page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
        page.on('console', m => {
          if (m.type() === 'error' || /validation error|pipeline creation failed/i.test(m.text())) {
            console.error(m.text().slice(0, 400));
            process.exitCode = 1;
          }
        });
        await page.route('http://localhost:1/**', r => r.fulfill(r.request().url().endsWith('.js')
          ? { body: Buffer.from(js), contentType: 'text/javascript' }
          : { body: '<!doctype html><script type="module" src="lamp.js"></script>', contentType: 'text/html' }));
        await page.goto('http://localhost:1/index.html');
        const { backend, out } = await page.evaluate(w => window.run(w), webgl);
        const worst = out.sort((a, b) => b.error - a.error)[0];
        console.log(suite, backend, out.length, 'samples, worst relative error', worst.error);
        if (backend !== (webgl ? 'webgl2' : 'webgpu') || !out.every(c => c.error !== null && c.error < 1e-4)) {
          console.error(worst);
          process.exitCode = 1;
        }
        await page.close();
      }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
