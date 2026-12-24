// The two sheets of the loose things in Shinjuku's streets (`src/game/city/things/`), in the game's own picture, on the
// GPU and on a build with `VITE_CITYTHINGS=1`:
//   URL=http://127.0.0.1:4173/ node tools/city/things-sheet.cjs kinds <out.jpg>     every kind close to, by day and by night
//   URL=… node tools/city/things-sheet.cjs streets <out.jpg> [views.json]           six streets without and with them
// A view is [label, time of day, [x, up, z], [x, up, z], optional 'road' | 'walk']: from, at (m), and the ground the eye
// goes to the nearest open place of. Env: QUALITY (ultra), SET (JSON merged into the settings), QUERY ('?webgl=1'),
// ONLY=<rows, from 0>, AT=x,z,heading (where the kinds are laid out by day and by night), RAW=<dir> (also keeps the
// single pictures).
const { chromium, executablePath } = require('../browser.cjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const [what, OUT, list] = process.argv.slice(2);
if (!['kinds', 'streets'].includes(what) || !OUT) {
  console.error('usage: node tools/city/things-sheet.cjs kinds <out.jpg> | streets <out.jpg> [views.json]');
  process.exit(1);
}
const W = 1280, H = 720, SET = process.env.SET ? JSON.parse(process.env.SET) : {}, RAW = process.env.RAW, ONLY = process.env.ONLY?.split(',').map(Number);
/** where the kinds are laid out: the first in the morning's sun (西新宿一丁目), the second among lit shops (歌舞伎町一丁目) */
const PLACE = process.env.AT ? Array(2).fill(process.env.AT.split(',').map(Number)) : [[-998, 726, 5.11], [-571.5, 751.5, -2.92]];
const STREETS = [
  ['新宿二丁目', 'dawn', [-154.7, 1.35, 1140.9], [-188.9, 1.1, 1120.3]],
  ['上落合三丁目', 'dawn', [-2474.8, 1.35, -1370.3], [-2514.8, 1.1, -1371.1]],
  ['歌舞伎町二丁目', 'night', [-603.6, 1.35, 373.6], [-564.4, 1.1, 381.8]],
  ['新宿三丁目', 'night', [-739.3, 1.35, 811.4], [-756.9, 1.1, 847.3]],
  ['大久保一丁目', 'rain', [-618.3, 1.35, -127.3], [-621.5, 1.1, -87.4]],
  ['百人町一丁目', 'rain', [-1136.3, 1.35, 15.6], [-1128.8, 1.1, -23.7]],
];

/** the kinds in rows, as they stand together in a street: [kind, look, m to the right, m away, turned by, m up, size]; how far the eye stands off, and how high */
const ROWS = [
  ['自転車', 4.7, 1.3, [['bicycle', 0, -2.35, 0.1, 0.55], ['bicycle', 1, -1.5, 0, 0.62], ['mama', 0, -0.55, 0.05, 0.5], ['bicycle', 4, 0.35, 0.1, 0.66], ['mama', 2, 1.3, 0, 0.55], ['bicycle', 3, 2.2, 0.1, 0.5]]],
  ['店の前', 5.2, 1.35, [['flag', 0, -2.75, 0.3, 0.1], ['board', 2, -1.75, 0, 0.12], ['poster', 0, -1.0, 0.1, -0.1], ['lit', 3, -0.2, 0.15, 0.1], ['lit', 6, 0.42, 0.25, -0.15], ['umbrellas', 0, 1.15, 0.1, 0.15], ['board', 8, 1.85, 0, -0.2], ['flag', 2, 2.45, 0.35, -0.1]]],
  ['植木', 4.3, 1.2, [['tall', 0, -2.2, 0.35, 0], ['pot', 0, -1.65, 0.05, 0.4], ['pot', 1, -1.25, 0, 1.1], ['pot', 2, -0.85, 0.1, 0], ['tall', 1, -0.4, 0.4, 0.7], ['pot', 4, -0.05, 0, 0.3], ['planter', 0, 0.6, 0, 0.03], ['pot', 5, 1.15, 0.1, 0], ['pot', 6, 1.55, 0, 0.5], ['tall', 2, 1.95, 0.4, 1.2], ['planter', 1, 2.45, 0.02, -0.05]]],
  ['酒場の横', 4.3, 1.25, [['crate', 0, -2.05, 0.1, 0.06], ['crate', 3, -2.03, 0.12, 0.1, 0.314], ['crate', 1, -1.5, 0.05, -0.05], ['crate', 2, -1.0, 0.1, 0.04], ['crate', 4, -1.0, 0.1, -0.02, 0.314], ['keg', 0, -0.5, 0.2, 0], ['keg', 0, -0.2, 0.05, 1], ['bucket', 0, 0.3, 0.15, 0.3], ['box', 0, 0.95, 0.1, 0.05], ['box', 0, 0.96, 0.11, 0.0, 0.2], ['bin', 0, 1.55, 0.25, 0.05], ['bin', 1, 2.0, 0.25, -0.05], ['bucket', 1, 2.5, 0.1, 1]]],
  ['ごみ集積所', 4.2, 1.35, [['net', 0, -0.95, 0.2, 0], ['sack', 0, -1.63, 0.36, 0], ['sack', 1, -1.17, 0.4, 1.7, 0, 1.08], ['sack', 2, -0.69, 0.37, 3.4, 0, 0.98], ['sack', 3, -0.25, 0.34, 5.1, 0, 1.04], ['sack', 0, -1.4, -0.02, 6.8, 0, 0.94], ['sack', 1, -0.92, -0.04, 8.5, 0, 1], ['sack', 2, -0.45, -0.02, 10.2, 0, 0.96], ['sack', 1, 0.65, 0.15, 0.4], ['sack', 0, 1.15, 0.05, 1.1], ['carton', 0, 1.85, 0.1, 0.06], ['sack', 3, 1.0, 0.6, 2]]],
  ['工事・車線分離', 4.8, 1.25, [['cone', 0, -2.3, 0.1, 0.2], ['bar', 0, -1.33, 0.1, 0, 0.555], ['cone', 0, -0.36, 0.1, 0.9], ['cone', 1, 0.35, 0, 0.1], ['cone', 2, 0.95, 0.15, 0.5], ['post', 0, 1.6, 0.05, 0], ['post', 0, 2.05, 0.05, 0], ['post', 0, 2.5, 0.05, 0]]],
];
const NAMES = ['bicycle', 'mama', 'board', 'poster', 'lit', 'flag', 'pot', 'tall', 'planter', 'crate', 'keg', 'bucket', 'sack', 'net', 'box', 'cone', 'bar', 'post', 'umbrellas', 'bin', 'carton'];
const TIMES = { dawn: '朝', night: '夜', rain: '雨' };

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage(), said = new Set();
  const say = (t) => said.has(t.slice(0, 160)) || (said.add(t.slice(0, 160)), console.error(t.slice(0, 1200)), (process.exitCode = 1));
  page.on('pageerror', (e) => say(`PAGE ERROR ${e.stack || e.message}`));
  page.on('console', (m) => !/net::ERR_FAILED|Failed to load resource/.test(m.text()) && (m.type() === 'error' || /validation|invalid|pipeline creation failed/i.test(m.text())) && say(m.text()));
  const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: 'night', masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', controlsGuide: false, cornerGuide: false, showFps: false, ...SET };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto((process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || ''));
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains { display: none !important; } #tag { position: fixed; left: 0; bottom: 0; z-index: 99; padding: 8px 16px; background: rgb(8 10 14 / 0.72); color: #fff; font: 700 22px "Zen Kaku Gothic New", sans-serif; }' });
  await page.evaluate(async () => {
    const g = window.__game;
    await g.switchCourse('shinjuku');
    g.startRoam({ carId: 'r34' });
    document.body.append(Object.assign(document.createElement('div'), { id: 'tag' }));
  });
  await page.waitForFunction(() => window.__game.phase === 'roam', null, { timeout: 180000 });
  if (!(await page.evaluate(() => !!window.__game.city.things))) throw new Error('this build shows no loose things: VITE_CITYTHINGS=1');
  // (the camera behind the vehicle sets its angle of view anew in every frame)
  await page.evaluate((fov) => (Object.defineProperty(window.__game.camera, 'fov', { get: () => fov, set() {}, configurable: true }), window.__game.camera.updateProjectionMatrix()), what === 'kinds' ? 35 : 55);
  /** the picture as it stands, with its label */
  const shoot = async (label, name) => {
    await page.evaluate((t) => (document.getElementById('tag').textContent = t), label);
    const png = await page.screenshot({ type: 'png' });
    if (RAW) fs.mkdirSync(RAW, { recursive: true }), await sharp(png).jpeg({ quality: 90 }).toFile(path.join(RAW, `${name}.jpg`));
    return sharp(png).resize(960, 540, { kernel: 'lanczos3' }).png().toBuffer();
  };
  const rows = [];
  if (what === 'kinds') {
    const now = ROWS.filter((_, i) => !ONLY || ONLY.includes(i));
    const shots = now.map(() => []);
    for (const [k, tod] of ['dawn', 'night'].entries()) {
      await page.evaluate((t) => window.__game.applyTimeOfDay(t), tod);
      await page.evaluate(async ([x, z, head]) => {
        const g = window.__game, V = g.camera.position.constructor, frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); }), y = g.terrain.heightAt(x, z);
        g.setPaused(false), (g.spy = { from: new V(x, y + 2, z), at: new V(x + Math.sin(head), y + 1.5, z + Math.cos(head)) });
        await frames(3);
        await g.city.gather(x, z, g.city.quality.reach.near);
        await frames(60);
        // the town's own things and what drives and is parked there make room; the car stands behind the row, for its size
        for (const { t } of [...g.city.things.tiles.values()]) g.city.things.remove(t);
        g.city.life.group.visible = false;
        const [cx, cz] = [x + Math.sin(head) * 3.4, z + Math.cos(head) * 3.4];
        g.startRoam({ carId: 'r34', at: { x: cx, z: cz, heading: head + Math.PI / 2 } }), g.city.physics.round([{ x: cx, z: cz }]);
      }, PLACE[k]);
      for (const [i, [name, off, up, row]] of now.entries()) {
        const info = await page.evaluate(async ([x, z, head, off, up, row]) => {
          const g = window.__game, V = g.camera.position.constructor, frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
          const s = Math.sin(head), c = Math.cos(head), at = (r, f) => [x - c * r + s * f, z + s * r + c * f], P = g.city.physics, y = (px, pz) => P.surface(px, pz, 1e6), T = 128, tx = Math.floor(x / T) * T, tz = Math.floor(z / T) * T, loose = [];
          for (const [k, look, r, f, turn, lift = 0, size = 1] of row) {
            const [px, pz] = at(r, f), h = y(px, pz), t = head + Math.PI + turn, e = 0.2, a = Math.sin(t), b = Math.cos(t);
            loose.push(k, look, px - tx, h + lift, pz - tz, t, (y(px + a * e, pz + b * e) - y(px - a * e, pz - b * e)) / (2 * e), (y(px + b * e, pz - a * e) - y(px - b * e, pz + a * e)) / (2 * e), 7, 0, size, lift ? 1 : 0);
          }
          const { things } = g.city;
          if (g.__sheet) things.remove(g.__sheet);
          things.add((g.__sheet = { key: 'sheet', x: tx, z: tz, data: { loose: Float32Array.from(loose) } }));
          const [ex, ez] = at(0, -off), [ax, az] = at(0, 0.2), base = y(...at(0, 0));
          g.spy = { from: new V(ex, base + up, ez), at: new V(ax, base + 0.52, az) };
          await frames(50);
          return { fov: g.camera.fov, draws: g.renderer.info.render.drawCalls, ...things.count };
        }, [...PLACE[k], off, up, row.map(([kind, ...r]) => [NAMES.indexOf(kind), ...r])]);
        console.log(tod, name, JSON.stringify(info));
        shots[i].push(await shoot(`${name}  ${TIMES[tod]}`, `kinds-${i}-${tod}`));
      }
    }
    rows.push(...shots);
  } else {
    for (const [n, [label, tod, from, at, on]] of (list ? JSON.parse(fs.readFileSync(list, 'utf8')) : STREETS).entries()) {
      if (ONLY && !ONLY.includes(n)) continue;
      const info = await page.evaluate(async ([tod, f, a, on]) => {
        const g = window.__game, V = g.camera.position.constructor, up = (p) => new V(p[0], g.terrain.heightAt(p[0], p[2]) + p[1], p[2]), frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
        g.applyTimeOfDay(tod), g.setPaused(false), (g.spy = { from: up(f), at: up(a) });
        await frames(3);
        await g.city.gather(f[0], f[2], g.city.quality.reach.near);
        if (on) {
          const kind = { road: 0, walk: 1 }[on], clear = on === 'road' ? 1.5 : 0.5, P = g.city.physics, open = (x, z) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([p, q]) => P.kindAt(x + p * clear, z + q * clear) === kind);
          search: for (let r = 0; r < 60; r += 0.5) for (let k = 0, n = Math.max(1, Math.round(r * 8)); k < n; k++) {
            const x = f[0] + r * Math.cos((k / n) * 2 * Math.PI), z = f[2] + r * Math.sin((k / n) * 2 * Math.PI);
            if (open(x, z)) { f = [x, f[1], z]; break search; }
          }
        }
        g.spy = { from: up(f), at: up(a) };
        await frames(90);
        return { at: f.map((v) => +v.toFixed(1)), ...g.city.things.count };
      }, [tod, from, at, on]);
      console.log(tod, label, JSON.stringify(info));
      const both = [];
      for (const shown of [false, true]) {
        await page.evaluate(async (v) => {
          window.__game.city.things.group.visible = v;
          for (let i = 0; i < 25; i++) await new Promise((r) => requestAnimationFrame(r));
        }, shown);
        both.push(await shoot(`${label}  ${TIMES[tod]}  ${shown ? 'あり' : 'なし'}`, `streets-${n}-${shown ? 'with' : 'without'}`));
      }
      rows.push(both);
    }
  }
  await browser.close();
  await sharp({ create: { width: 1928, height: rows.length * 548 - 8, channels: 3, background: '#0a0c10' } })
    .composite(rows.flatMap((r, j) => r.map((input, i) => ({ input, left: i * 968, top: j * 548 })))).jpeg({ quality: 82, mozjpeg: true }).toFile(OUT);
  console.log(`${OUT}: ${(fs.statSync(OUT).size / 1024).toFixed(0)} kB`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
