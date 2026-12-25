// Sheets of the people of the free mode's town (`src/game/city/people/`), as the game draws them, on the GPU: people of
// every kind in a row, near ones, a walk from the side, the levels next to each other, with umbrellas in the rain.
//   VITE_CITYPEOPLE=1 npm run build && API_PROXY=http://127.0.0.1:9 npx vite preview --port 4173
//   URL=http://127.0.0.1:4173/ node tools/people-sheet.cjs <out dir>
// Env: TOD (dawn,night), QUALITY (ultra), QUERY ('?webgl=1'), W / H (1600 × 900), ONLY (row, near, close, face, other, walk, levels, kinds),
// AT ('x,z': where they stand; the nearest open pavement), YAW (which way the camera looks there), FROM (first id).
const { chromium, executablePath } = require('./browser.cjs');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT) {
  console.error('usage: [URL=…] [TOD=dawn,night] node tools/people-sheet.cjs <out dir>');
  process.exit(1);
}
const URL_ = (process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''), W = +(process.env.W || 1600), H = +(process.env.H || 900);
const ONLY = process.env.ONLY?.split(','), AT = (process.env.AT || '-775,895').split(',').map(Number), YAW = +(process.env.YAW || 0), FROM = +(process.env.FROM || 1);

/** in the page: people in a frame of their own before the camera (x to its right, d m ahead of it) */
function pose([rows, at, yaw, up]) {
  const g = window.__game, P = g.city.physics, people = g.city.people, c = Math.cos(yaw), s = Math.sin(yaw);
  people.posed.length = 0;
  for (const r of rows) {
    const x = at[0] + c * r.x + s * r.d, z = at[1] - s * r.x + c * r.d, look = r.look ?? window.__lookOf(r.id, r.kind);
    people.posed.push({ id: r.id, kind: r.kind, look, x, y: P.surface(x, z, 1e4) ?? 0, z, heading: yaw + r.turn, speed: r.speed, mode: r.mode, head: r.head ?? 0, there: 1, far: r.far ?? r.d, drawn: null });
  }
  g.spy = { from: g.camera.position.clone().set(at[0], g.terrain.heightAt(at[0], at[1]) + up[0], at[1]), at: g.camera.position.clone().set(at[0] + s * 10, g.terrain.heightAt(at[0], at[1]) + up[0] + 10 * up[1], at[1] + c * 10) };
}
const PI = Math.PI, walk = 0, wait = 1, phone = 2, talk = 3, look = 4;
const SHEETS = {
  // everybody of a day, coming towards the camera
  row: { up: [1.45, -0.07], rows: Array.from({ length: 14 }, (_, i) => ({ id: FROM + 17 * i, kind: i % 6, x: (i % 7) * 1.05 - 3.15 + (i > 6 ? 0.5 : 0), d: i > 6 ? 6.4 : 4.4, turn: PI + 0.25 * ((i % 3) - 1), speed: i % 4 === 3 ? 0 : 1.3, mode: i % 4 === 3 ? [wait, phone, talk, look][(i >> 2) % 4] : walk })) },
  near: { up: [1.5, -0.03], rows: Array.from({ length: 4 }, (_, i) => ({ id: FROM + 31 * i + 5, kind: [0, 1, 2, 3][i], x: i * 0.8 - 1.2, d: 2.3, turn: PI + 0.4 * (i - 1.5), speed: 0, mode: [wait, talk, phone, look][i] })) },
  // faces from a metre and a half, as the photo mode can go up to somebody: hair tied back, glasses, a bun, a parting, grey hair
  close: { up: [1.5, -0.03], rows: [[1, 2, wait], [13, 1, wait], [9, 0, talk], [3, 1, look], [8, 3, wait]].map(([id, kind, mode], i) => ({ id, kind, mode, x: (i - 2) * 0.54, d: 1.5 - 0.06 * Math.abs(i - 2), turn: PI + 0.3 * (i - 2), speed: 0 })) },
  // … and from 70 cm: the nearest a camera gets
  face: { up: [1.52, -0.02], rows: [[1, 2, wait], [13, 1, wait], [8, 3, wait]].map(([id, kind, mode], i) => ({ id, kind, mode, x: (i - 1) * 0.42, d: 0.72, turn: PI + 0.25 * (i - 1), speed: 0 })) },
  other: { up: [1.52, -0.02], rows: [[3, 1, wait], [9, 0, wait], [21, 2, wait]].map(([id, kind, mode], i) => ({ id, kind, mode, x: (i - 1) * 0.42, d: 0.72, turn: PI + 0.45 * (1 - i), speed: 0 })) },
  // one and the same in as many moments of the walk; a line below: older, quicker, running
  walk: { up: [1.3, -0.09], rows: [1.3, 0.8, 1.9, 3].flatMap((v, j) => Array.from({ length: 8 }, (_, i) => ({ id: FROM + 1000 * j + 7 * i, look: 40 + 5 * j, kind: j === 1 ? 3 : 0, x: i * (1 + 0.28 * j) - 3.5 * (1 + 0.28 * j), d: 4.4 + 1.6 * j, turn: PI / 2, speed: v, mode: walk }))) },
  // the four levels of the same person side by side, at a distance where all can be seen
  levels: { up: [1.3, -0.09], rows: [0, 1, 2].flatMap((j) => [2, 20, 45, 100].map((far, i) => ({ id: FROM + 50 * j, kind: [0, 1, 2][j], x: i * 0.95 + (j - 1) * 0.12 - 1.4, d: 3.4 + 1.7 * j, turn: PI + 0.5, speed: 0, mode: wait, far }))) },
  kinds: { up: [1.7, -0.12], rows: Array.from({ length: 60 }, (_, i) => ({ id: FROM + 13 * i, kind: Math.floor(i / 10), x: (i % 10) * 0.9 - 4.05, d: 5 + 1.5 * Math.floor(i / 10), turn: PI, speed: 0, mode: wait })) },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage(), seen = new Set(), tods = (process.env.TOD || 'dawn,night').split(',');
  const say = (t) => !seen.has(t.slice(0, 160)) && (seen.add(t.slice(0, 160)), console.error(t.slice(0, 2000)), (process.exitCode = 1));
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.stack || e.message}`));
  page.on('console', (m) => /net::ERR_FAILED|Failed to load resource/.test(m.text()) || ((m.type() === 'error' || /validation|invalid|pipeline creation failed|THREE\.(TSL|WebGPU)|no people/i.test(m.text())) && say(`${m.type()} ${m.text()}`)));
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: tods[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, controlsGuide: false, cornerGuide: false, showFps: false });
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains { display: none !important; }' });
  await page.evaluate(async () => {
    await window.__game.switchCourse('shinjuku');
    window.__game.startRoam({ carId: 'r34' });
  });
  await page.waitForFunction(() => window.__game.phase === 'roam', null, { timeout: 180000 });
  if (!(await page.evaluate(() => !!window.__game.city.people?.view))) throw new Error('this build has no people (VITE_CITYPEOPLE=1), or their files did not come');
  // an open piece of pavement near the place, 14 m deep the way the camera looks
  const at = await page.evaluate(async ([x0, z0, yaw]) => {
    const g = window.__game, P = g.city.physics, s = Math.sin(yaw), c = Math.cos(yaw), V = g.camera.position.constructor;
    window.__lookOf = g.city.people.lookOf;
    g.spy = { from: new V(x0, g.terrain.heightAt(x0, z0) + 2, z0), at: new V(x0 + s, g.terrain.heightAt(x0, z0) + 2, z0 + c) };
    await new Promise((r) => setTimeout(r, 300));
    await g.city.gather(x0, z0, g.city.quality.reach.near);
    const open = (x, z) => [[0, 0], [0, 4], [-3, 5], [3, 5], [0, 8], [-3, 9], [3, 9], [0, 12]].every(([a, d]) => [1, 13].includes(P.kindAt(x + c * a + s * d, z - s * a + c * d)));
    for (let r = 0; r < 60; r += 0.7) for (let k = 0, n = Math.max(1, Math.round(r * 6)); k < n; k++) {
      const x = x0 + r * Math.cos((k / n) * 2 * Math.PI), z = z0 + r * Math.sin((k / n) * 2 * Math.PI);
      if (open(x, z)) return [x, z];
    }
    return [x0, z0];
  }, [...AT, YAW]);
  console.log('at', at.map((v) => v.toFixed(1)).join(', '));
  for (const tod of tods) {
    await page.evaluate((t) => window.__game.applyTimeOfDay(t), tod);
    for (const [name, { rows, up }] of Object.entries(SHEETS)) {
      if (ONLY && !ONLY.includes(name)) continue;
      await page.evaluate(pose, [rows, at, YAW, up]);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, `${tod}-${name}.jpg`), type: 'jpeg', quality: 90 });
      console.log(tod, name, JSON.stringify(await page.evaluate(() => window.__game.city.people.view.count)));
    }
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
