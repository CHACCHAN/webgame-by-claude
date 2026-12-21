// Pictures of a place, from where you say (`game.spy`, the camera `game.lookFrom` holds), on the host GPU: the same
// frames on every build, so two builds' pictures pair up by file name (scenery checks: "look at it from the road and
// from above before keeping it", AGENTS.md).
//   URL=http://127.0.0.1:4173/ COURSE=kirifuri-lakeside TOD=night,dawn VIEWS=<JSON or @file> node tools/look.cjs <out dir>
// A view is [label, from, at, optional [station, lateral]]; a point is ['s', s, side, up] in the road's terms (metres along, + = right of the
// centre line, metres over the road there; `Track.pointAt`), ['w', x, y, z] in the world or ['c', left, up, forward]
// relative to the player's chassis (up in metres from the nominal road plane). On a train use
// ['t', car, left, up, forward] relative to carriage 0, 1 or 2 at its current point on the curve. The game starts a time
// attack (HUD hidden), pauses, and holds the camera at each view for FRAMES frames (default 45) before the picture.
// Env: QUALITY (ultra), W / H / DPR (1600×900 at 1), CAR (hayate), COLOR (hex), SET (JSON merged into the stored settings),
// QUERY (e.g. '?webgl=1': the WebGL 2 backend), ONLY (labels, comma list), SHARE (town occupancy), PW_MODULE, CHROME.
// Output: <out dir>/<course>-<tod>-<label>.jpg. Fail on page, console or GPU errors.
// Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview`; /api is also aborted in the browser.
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT || !process.env.VIEWS) {
  console.error('usage: VIEWS=<JSON or @file> [COURSE=…] [TOD=night,dawn] node tools/look.cjs <out dir>');
  process.exit(1);
}
const URL_ = (process.env.URL || 'http://127.0.0.1:4173/') + (process.env.QUERY || '');
const COURSE = process.env.COURSE || 'oboro-downhill';
const TODS = (process.env.TOD || 'night,dawn').split(',');
const W = +(process.env.W || 1600), H = +(process.env.H || 900), DPR = +(process.env.DPR || 1);
const FRAMES = +(process.env.FRAMES || 45);
const SET = process.env.SET ? JSON.parse(process.env.SET) : {};
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const VIEWS = JSON.parse(process.env.VIEWS.startsWith('@') ? fs.readFileSync(process.env.VIEWS.slice(1), 'utf8') : process.env.VIEWS);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const args = ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'];
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args });
  for (const tod of TODS) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
    const page = await ctx.newPage();
    const fail = (message) => { console.error(tod, message.slice(0, 400)); process.exitCode = 1; };
    require('./asset-errors.cjs')(page, fail);
    page.on('pageerror', (e) => fail('PAGE ERROR ' + e.message));
    page.on('console', (m) => {
      if (/net::ERR_FAILED|Failed to load resource/.test(m.text())) return;
      if (m.type() === 'error' || /validation error|invalid shader|async render pipeline creation failed/i.test(m.text())) fail(m.text());
      else if (m.type() === 'warning') console.warn(tod, m.text().slice(0, 300));
    });
    const settings = { quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: tod, masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: COURSE, controlsGuide: false, cornerGuide: false, showFps: false, ...SET };
    await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
    await page.goto(URL_);
    await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
    await page.addStyleTag({ content: '.overlay, .hud, .touch-controls, .grains { display: none !important; }' });
    await page.evaluate(([car, color]) => {
      const g = window.__game;
      g.startRace({ mode: 'time_attack', carId: car, color });
      g.countdownT = 0.01;
    }, [process.env.CAR || 'hayate', process.env.COLOR]);
    // (a loaded machine takes long to the green light)
    await page.waitForFunction(() => window.__game.phase === 'racing', null, { timeout: 180000 });
    console.log(COURSE, tod, await page.evaluate((share) => {
      const g = window.__game;
      g.setPaused(true);
      if (share !== undefined) g.town.share = Number(share);
      return g.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
    }, process.env.SHARE));
    for (const [label, from, at, pose] of VIEWS) {
      if (ONLY && !ONLY.includes(label)) continue;
      await page.evaluate(([f, a, station]) => {
        const g = window.__game, V = g.camera.position.constructor, t = g.track;
        if (station) {
          const [s, lateral = 0] = station;
          g.player.sim.reset(t.pointAt(s, lateral), t.headingAt(s), 0);
          g.player.proj.index = -1;
          g.chase.reset();
          g.setPaused(false);
          // A reset starts the chassis 8 cm in the air. Give both axles
          // time to settle before a close-up, especially on a grade.
          for (let i = 0; i < 45; i++) g.update(1 / 60);
          g.setPaused(true);
          g.update(1 / 60);
        }
        const place = (q) => {
          if (q[0] === 'w') return new V(q[1], q[2], q[3]);
          if (q[0] === 't') {
            const car = g.player.visual.rig.train?.cars[q[1]];
            if (!car) throw Error(`Missing train carriage ${q[1]}`);
            return car.localToWorld(new V(q[2], q[3], q[4]));
          }
          if (q[0] === 'c') {
            const root = g.player.visual.root;
            return new V(q[1], q[2] - g.player.sim.rideHeight, q[3]).applyQuaternion(root.quaternion).add(root.position);
          }
          if (q[0] !== 's') throw Error(`Unknown coordinate system ${q[0]}`);
          const p = t.pointAt(Math.max(0, Math.min(q[1], t.count - 1)), q[2], new V());
          p.y += q[3];
          return p;
        };
        g.spy = { from: place(f), at: place(a) };
      }, [from, at, pose]);
      await page.evaluate((n) => new Promise((res) => {
        let i = 0;
        const k = () => (++i >= n ? res() : requestAnimationFrame(k));
        requestAnimationFrame(k);
      }), FRAMES);
      const file = path.join(OUT, `${COURSE}-${tod}-${label}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
      console.log(file);
    }
    await ctx.close();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
