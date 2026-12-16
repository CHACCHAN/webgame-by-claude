// The dipped beam's shader against its CPU twin (`render/beamPattern.ts`: `mainBeamNode` and `mainBeam`, which must
// stay in step; vitest can only run the CPU one): the node, directly and unpacked through `dipKinkNode` as the haze's
// cones and a wet road's images get it, at 131 072 directions per case (kerb ±1 × dip 0 / 0.5 / 1 × kink 0 / 1,
// `BEAM.kink` 0, and a changed kinkTop / kinkSlope / dipAside) on WebGPU and on the WebGL 2 backend.
//   node tools/beam-twin.cjs     exit code 1 when a point is off by more than 1e-4 of the peak, kerb ±1 are not each
//                                other's mirror, the kink does not act, or `BEAM.kink` 0 is not the level cut
// Env: CHROME, PW_MODULE. No preview needed: `beam-twin.entry.ts` is bundled with esbuild into a temporary folder.
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const esbuild = require('esbuild');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beam-twin-'));
esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'beam-twin.entry.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outfile: path.join(dir, 'twin.js'),
  logLevel: 'warning',
});
fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><body><script type="module" src="twin.js"></script></body></html>');

const TOLERANCE = 1e-4;
const near = (a, b) => Math.abs(a - b) <= 1e-5 * Math.max(Math.abs(a), Math.abs(b), 1);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'],
  });
  const failed = [];
  for (const webgl of [false, true]) {
    const page = await browser.newPage();
    page.on('pageerror', (e) => failed.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 200)); });
    // (served from the temporary folder under localhost, never asked of the network: WebGPU needs a secure context)
    await page.route('http://localhost:1/**', (r) => {
      const file = path.join(dir, path.basename(new URL(r.request().url()).pathname) || 'index.html');
      r.fulfill({ body: fs.readFileSync(file), contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html' });
    });
    await page.goto('http://localhost:1/index.html');
    await page.waitForFunction(() => typeof window.run === 'function');
    const { backend, out } = await page.evaluate((w) => window.run(w), webgl);
    const ahead = backend === 'webgpu' ? !webgl : webgl;
    if (!ahead) failed.push(`asked for ${webgl ? 'WebGL 2' : 'WebGPU'}, got ${backend}`);
    console.log(`${backend}: largest difference / peak, direct and unpacked; the kerb's half and the other half`);
    for (const c of out) {
      const name = `kerb ${c.kerb > 0 ? '+1' : '-1'} dip ${c.dip} kink ${c.kink}${c.global ? '' : ' (BEAM.kink 0)'}${c.shape ? ' (shape changed)' : ''}`;
      console.log(`  ${name.padEnd(44)} ${c.direct.toExponential(2)} ${c.unpacked.toExponential(2)}   ${c.kerbHalf.toFixed(1)} / ${c.otherHalf.toFixed(1)}`);
      if (!(c.direct <= TOLERANCE) || !(c.unpacked <= TOLERANCE)) failed.push(`${backend} ${name}: off by ${c.direct.toExponential(2)} / ${c.unpacked.toExponential(2)} of the peak (${c.worst})`);
    }
    const find = (kerb, dip, kink, global = 1) => out.find((c) => c.kerb === kerb && c.dip === dip && c.kink === kink && c.global === global && !c.shape);
    for (const dip of [0, 0.5, 1]) for (const kink of [0, 1]) {
      const a = find(1, dip, kink), b = find(-1, dip, kink);
      if (!near(a.kerbHalf, b.kerbHalf) || !near(a.otherHalf, b.otherHalf)) failed.push(`${backend} dip ${dip} kink ${kink}: kerb ±1 are not mirrors`);
      const level = kink === 0 || dip === 0;
      if (level !== near(a.kerbHalf, a.otherHalf)) failed.push(`${backend} dip ${dip} kink ${kink}: the halves should ${level ? '' : 'not '}be equal`);
    }
    const off = find(1, 1, 1, 0), flat = find(1, 1, 0);
    if (!near(off.kerbHalf, flat.kerbHalf) || !near(off.otherHalf, flat.otherHalf)) failed.push(`${backend}: BEAM.kink 0 is not the level cut`);
    await page.close();
  }
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of failed) console.log('FAILED', f);
  console.log(failed.length ? `${failed.length} failure(s)` : 'node and CPU twin agree');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
