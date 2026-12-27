// Sheets of the people of the free mode's town (`src/game/city/people/`), as the game draws them, on the GPU: people of
// every kind in a row, near ones, a walk from the side, the levels next to each other, with umbrellas in the rain.
//   npm run build && API_PROXY=http://127.0.0.1:9 npx vite preview --port 4173
//   URL=http://127.0.0.1:4173/ node tools/people-sheet.cjs <out dir>
// Env: TOD (dawn,night), QUALITY (ultra), QUERY ('?webgl=1'), W / H (1600 × 900), ONLY (names in `SHEETS`, or with a time of day: night-street),
// AT ('x,z': where they stand; the nearest open pavement; SUN=1: one the sun or the moon reaches), YAW (which way the camera looks there), FROM (first id),
// HERE ('x,z,yaw;x,z,yaw…': on these very places instead, one after the other, the street cleared of its traffic),
// FOV (degrees), SERIES (so many pictures of each, the camera going aside at the pace of a slow car; '8:street,lens' = of these sheets only), TUNE ('{"soft":0}': live numbers of the view),
// PACE (60: frames a second of their walk), INSTANT (hold the people at this second for a paired picture),
// LIVE ('[["noao","g.occlusion.value=0","g.occlusion.value=1"],…]': the same picture again with this done, then undone; g = the game, t = the view's numbers; a fourth entry: only for these sheets).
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
  const g = window.__game, P = g.city.physics, people = g.city.people, c = Math.cos(yaw), s = Math.sin(yaw), looks = people.view.looks;
  people.posed.length = 0;
  // (`wears`: the first outfit with these shapes, `nth` of them)
  const find = ({ wears, nth = 0 }) => {
    let n = nth;
    const i = looks.findIndex((l) => Object.entries(wears).every(([slot, shape]) => (l.wear[slot]?.shape ?? '') === shape) && n-- === 0);
    return i < 0 ? 0 : i;
  };
  for (const r of rows) {
    const x = at[0] + c * r.x + s * r.d, z = at[1] - s * r.x + c * r.d, look = r.wears ? find(r) : r.look ?? window.__lookOf(r.id, r.kind);
    people.posed.push({ id: r.id, kind: r.kind, look, x, y: P.surface(x, z, 1e4) ?? 0, z, heading: yaw + r.turn, speed: r.speed, mode: r.mode, head: r.head ?? 0, there: 1, far: r.far ?? r.d, drawn: null });
  }
  g.spy = { from: g.camera.position.clone().set(at[0], g.terrain.heightAt(at[0], at[1]) + up[0], at[1]), at: g.camera.position.clone().set(at[0] + s * 10, g.terrain.heightAt(at[0], at[1]) + up[0] + 10 * up[1], at[1] + c * 10) };
}
const PI = Math.PI, walk = 0, wait = 1, phone = 2, talk = 3, look = 4;
const SHEETS = {
  // everybody of a day, coming towards the camera
  row: { up: [1.45, -0.07], rows: Array.from({ length: 14 }, (_, i) => ({ id: FROM + 17 * i, kind: i % 6, x: (i % 7) * 1.05 - 3.15 + (i > 6 ? 0.5 : 0), d: i > 6 ? 6.4 : 4.4, turn: PI + 0.25 * ((i % 3) - 1), speed: i % 4 === 3 ? 0 : 1.3, mode: i % 4 === 3 ? [wait, phone, talk, look][(i >> 2) % 4] : walk })) },
  near: { up: [1.5, -0.03], rows: Array.from({ length: 4 }, (_, i) => ({ id: FROM + 31 * i + 5, kind: [0, 1, 2, 3][i], x: i * 0.8 - 1.2, d: 2.3, turn: PI + 0.4 * (i - 1.5), speed: 0, mode: [wait, talk, phone, look][i] })) },
  // faces from a metre and a half, as the photo mode can go up to somebody
  close: { up: [1.5, -0.03], rows: ['m:a', 'w:a', 'm:d', 'w:c-under', 'm:old'].map((head, i) => ({ id: 4 * i + 2, wears: { head }, nth: 3, kind: 1, mode: [wait, talk, wait, look, wait][i], x: (i - 2) * 0.54, d: 1.5 - 0.06 * Math.abs(i - 2), turn: PI + 0.3 * (i - 2), speed: 0 })) },
  // … and from 70 cm: the nearest a camera gets
  face: { up: [1.52, -0.02], rows: ['m:b', 'w:c', 'w:old-under'].map((head, i) => ({ id: 4 * i + 2, wears: { head }, nth: 1, kind: 1, mode: wait, x: (i - 1) * 0.42, d: 0.72, turn: PI + 0.25 * (i - 1), speed: 0 })) },
  other: { up: [1.52, -0.02], rows: ['m:c', 'w:b-under', 'm:e'].map((head, i) => ({ id: 4 * i + 2, wears: { head }, nth: 2, kind: 1, mode: wait, x: (i - 1) * 0.42, d: 0.72, turn: PI + 0.45 * (1 - i), speed: 0 })) },
  // every haircut, from the side they are told apart by
  hair: { up: [1.62, -0.10], rows: ['m:short', 'm:parted', 'm:messy', 'm:thin', 'm:cap', 'w:bob', 'w:medium', 'w:long', 'w:tied', 'w:bun', 'w:perm', 'w:beanie'].map((hair, i) => ({ id: 4 * i + 2, wears: { hair }, nth: 1, kind: 1, mode: wait, x: ((i % 6) - 2.5) * 0.5, d: i > 5 ? 1.7 : 2.6, turn: PI + (i % 2 ? 0.7 : -0.7), speed: 0 })) },
  // everything that is worn above, and below; and the same from behind
  ...Object.fromEntries([['tops', 0], ['backs', PI]].map(([name, back]) => [name, { up: [1.45, -0.10], rows: ['m:suit', 'm:open', 'm:shirt', 'm:oxford', 'm:knit', 'm:tee', 'm:hoodie', 'm:blouson', 'm:parka', 'm:coat', 'w:jacket', 'w:blouse', 'w:cardigan', 'w:knit', 'w:tee', 'w:hoodie', 'w:coat', 'w:crop'].map((top, i) => ({ id: 4 * i + 2, wears: { top }, nth: 2, kind: 1, mode: wait, x: ((i % 9) - 4) * (i > 8 ? 0.62 : 0.82), d: i > 8 ? 3.4 : 5, turn: PI + back + 0.35 * ((i % 3) - 1), speed: 0 })) }])),
  legs: { up: [0.72, -0.13], rows: [['m:slacks'], ['m:tapered'], ['m:jeans'], ['m:wide'], ['w:slim'], ['w:straight'], ['w:flow'], ['w:bare', 'w:tight'], ['w:bare', 'w:flare'], ['w:bare', 'w:pleats'], ['w:bare', 'w:long']].map(([bottom, skirt], i) => ({ id: 4 * i + 2, wears: { bottom, ...(skirt ? { skirt } : {}) }, nth: 1, kind: 1, mode: i % 2 ? walk : wait, x: (i - 5) * 0.42, d: 2.2, turn: PI + 0.4 * ((i % 3) - 1), speed: i % 2 ? 1.2 : 0 })) },
  skirts: { up: [1.3, -0.10], rows: ['w:tight', 'w:flare', 'w:pleats', 'w:long', 'w:long', 'w:pleats', 'w:flare', 'w:tight'].map((skirt, i) => ({ id: 4 * i + 2, wears: { skirt }, nth: 1 + i, kind: 1, mode: i % 3 ? walk : wait, x: (i - 3.5) * 0.62, d: 3.2, turn: PI + [0.3, -0.5, 1.4, -0.2, 0.6, -1.3, 2.6, 0][i], speed: i % 3 ? 1.25 : 0 })) },
  shoes: { up: [0.55, -0.34], rows: ['m:leather', 'm:sneaker', 'w:pump', 'w:leather', 'w:sneaker', 'w:boot'].map((shoes, i) => ({ id: 4 * i + 2, wears: { shoes }, nth: 1, kind: 1, mode: wait, x: (i - 2.5) * 0.4, d: 1.3, turn: PI + 0.7 * (i - 2.5) / 2.5, speed: 0 })) },
  bags: { up: [1.35, -0.09], rows: ['m:briefcase', 'm:pack', 'm:shoulder', 'm:tote', 'm:shopper', 'm:cube', 'w:tote', 'w:shoulder', 'w:pack', 'w:shopper'].map((bag, i) => ({ id: 4 * i + 2, wears: { bag }, nth: 1, kind: 1, mode: walk, x: (i - 4.5) * 0.56, d: 3.3, turn: PI + (i % 2 ? 1 : -1) * 0.8, speed: 1.3 })) },
  // what somebody at the wheel sees of a pavement: from 3 to 22 m
  street: { up: [1.15, 0.0], rows: Array.from({ length: 26 }, (_, i) => ({ id: FROM + 29 * i, kind: [0, 1, 0, 2, 1, 3, 5][i % 7], x: ((i * 0.618) % 1 - 0.5) * (2.2 + 0.32 * i), d: 3 + 0.74 * i, turn: (i % 3 ? PI : 0) + 0.3 * (((i * 0.37) % 1) - 0.5), speed: i % 5 === 4 ? 0 : 1.1 + 0.4 * ((i * 0.43) % 1), mode: i % 5 === 4 ? phone : walk })) },
  // a crossing from the kerb: they come and go across the picture
  crossing: { up: [1.5, -0.02], rows: Array.from({ length: 40 }, (_, i) => ({ id: FROM + 37 * i, kind: [0, 1, 0, 1, 2, 5, 3, 1][i % 8], x: (((i * 0.618) % 1) - 0.5) * (4 + 0.5 * i), d: 4 + 0.36 * i, turn: (i % 2 ? 1 : -1) * (1.25 + 0.5 * (((i * 0.37) % 1) - 0.5)), speed: 1.1 + 0.4 * ((i * 0.43) % 1), mode: walk })) },
  // … and through a long lens, as photographs of it are taken: from 9 to 24 m
  lens: { up: [1.55, -0.015], fov: 21, rows: Array.from({ length: 44 }, (_, i) => ({ id: FROM + 41 * i, kind: [0, 1, 0, 1, 2, 5, 0, 1][i % 8], x: (((i * 0.618) % 1) - 0.5) * (4.5 + 0.24 * i), d: 9 + 0.34 * i, turn: (i % 2 ? 1 : -1) * (1.25 + 0.7 * (((i * 0.37) % 1) - 0.5)), speed: 1.1 + 0.4 * ((i * 0.43) % 1), mode: walk })) },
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
  // (a picture can take more than half a minute while others use the card)
  page.setDefaultTimeout(180000);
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
  if (!(await page.evaluate(() => !!window.__game.city.people?.view))) throw new Error('this build has no people (release.ts `citypeople`), or their files did not come');
  // an open piece of pavement near the place, 14 m deep the way the camera looks
  const HERE = process.env.HERE?.split(';').map((q) => q.split(',').map(Number));
  const at = HERE ? HERE[0] : await page.evaluate(async ([x0, z0, yaw, sun]) => {
    const g = window.__game, P = g.city.physics, s = Math.sin(yaw), c = Math.cos(yaw), V = g.camera.position.constructor;
    window.__lookOf = g.city.people.lookOf;
    g.spy = { from: new V(x0, g.terrain.heightAt(x0, z0) + 2, z0), at: new V(x0 + s, g.terrain.heightAt(x0, z0) + 2, z0 + c) };
    await new Promise((r) => setTimeout(r, 300));
    await g.city.gather(x0, z0, g.city.quality.reach.near);
    const k = g.env.preset.keyDir, lit = (x, z) => [[0, 3], [-2, 6], [2, 6], [0, 9]].every(([a, d]) => {
      const p = { x: x + c * a + s * d, y: P.surface(x, z, 1e4) + 1.2, z: z - s * a + c * d };
      return g.city.sight.clear(p, { x: p.x + 150 * k.x, y: p.y + 150 * k.y, z: p.z + 150 * k.z }) > 0.9;
    });
    // (and level: on steps or a terrace they would stand on different floors)
    const flat = (x, z, a, d) => Math.abs(P.surface(x + c * a + s * d, z - s * a + c * d, 1e4) - P.surface(x, z, 1e4)) < 0.12 + 0.02 * d;
    // Pavement continues beneath many houses. Their closed chains of walls (houses.ts) can surround
    // the whole group: lines between the camera and the figures alone would find no obstruction there.
    const indoors = (t, x, z) => {
      const w = t.data.stops;
      let start = 0, inside = false;
      for (let i = 0; i < w.length; i += 6) {
        if (i && (w[i] !== w[i - 4] || w[i + 1] !== w[i - 3])) (start = i), (inside = false);
        const ax = w[i], az = w[i + 1], bx = w[i + 2], bz = w[i + 3];
        if (az > z !== bz > z && x < ax + (bx - ax) * ((z - az) / (bz - az))) inside = !inside;
        if (bx === w[start] && bz === w[start + 1]) {
          if (inside) return true;
          start = i + 6;
        }
      }
      return false;
    };
    const visible = (x, z) => {
      const y = g.terrain.heightAt(x, z), eye = { x, y: y + 0.55, z };
      for (const t of g.city.stream.near.values()) {
        if (indoors(t, x - t.x, z - t.z)) return false;
        if (x < t.x - 16 || z < t.z - 16 || x > t.x + 144 || z > t.z + 144) continue;
        // Low garden walls, rails and hedges are lines of posts, outside the walls tested by CitySight.
        const { posts, feet } = t.data;
        for (let i = 0; i < posts.length; i += 4) {
          const dx = t.x + posts[i] - x, dz = t.z + posts[i + 1] - z, d = s * dx + c * dz, r = posts[i + 2];
          if (d < -r || d > 13 + r || Math.abs(c * dx - s * dz) > Math.min(3.5, 0.7 + 0.76 * d) + r) continue;
          if (feet[i / 4] < y + 2 && feet[i / 4] + posts[i + 3] > y + 0.08) return false;
        }
      }
      return [[0, 2], [-2, 4], [2, 4], [0, 6], [-3, 10], [3, 10], [0, 12]].every(([a, d]) =>
        g.city.sight.clear(eye, { x: x + c * a + s * d, y: y + 0.12, z: z - s * a + c * d }) > 0.95);
    };
    const open = (x, z) => [[0, 0], [0, 4], [-3, 5], [3, 5], [0, 8], [-3, 9], [3, 9], [0, 12]].every(([a, d]) => [1, 13].includes(P.kindAt(x + c * a + s * d, z - s * a + c * d)) && flat(x, z, a, d)) && visible(x, z) && (!sun || lit(x, z));
    // (further and further round, a piece of the town at a time)
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
      const X = x0 + 100 * i, Z = z0 + 100 * j;
      if (i || j) await g.city.gather(X, Z, g.city.quality.reach.near);
      for (let r = 0; r < 60; r += 0.7) for (let k = 0, n = Math.max(1, Math.round(r * 6)); k < n; k++) {
        const x = X + r * Math.cos((k / n) * 2 * Math.PI), z = Z + r * Math.sin((k / n) * 2 * Math.PI);
        if (open(x, z)) return [x, z];
      }
    }
    return [x0, z0];
  }, [...AT, YAW, !!process.env.SUN]);
  await page.evaluate(([fov, tune]) => {
    const g = window.__game;
    // (`__fov`: a sheet's own, else the game's)
    let own = g.camera.fov;
    window.__fov = fov;
    Object.defineProperty(g.camera, 'fov', { get: () => window.__fov || own, set: (v) => void (own = v) }), g.camera.updateProjectionMatrix();
    Object.assign(g.city.people.view.tune, tune);
  }, [+(process.env.FOV || 0), JSON.parse(process.env.TUNE || '{}')]);
  if (HERE) await page.evaluate(() => void (window.__game.city.life.view.group.visible = false));
  // they walk on by so much a frame, however long a frame takes here: at five frames a second a foot is half a metre further in each, and no
  // anti-aliasing over time follows that (at the wheel one sees them at PACE = 60)
  await page.evaluate(([pace, instant]) => {
    const p = window.__game.city.people, update = p.update.bind(p);
    let t = NaN;
    p.update = (now, ...rest) => update(Number.isNaN(now) ? now : instant ?? (t = (Number.isNaN(t) ? now : t) + 1 / pace), ...rest);
  }, [+(process.env.PACE || 60), process.env.INSTANT == null ? null : +process.env.INSTANT]);
  const go = ([x, z, yaw]) => page.evaluate(async ([x, z, yaw]) => {
    const g = window.__game, V = g.camera.position.constructor;
    window.__lookOf = g.city.people.lookOf;
    g.spy = { from: new V(x, g.terrain.heightAt(x, z) + 1.5, z), at: new V(x + Math.sin(yaw), g.terrain.heightAt(x, z) + 1.5, z + Math.cos(yaw)) };
    await g.city.gather(x, z, g.city.quality.reach.near);
  }, [x, z, yaw]);
  if (process.env.SUN) await go([...at, YAW]);
  console.log('at', at.map((v) => v.toFixed(1)).join(', '));
  let last = null;
  for (const tod of tods) {
    await page.evaluate((t) => window.__game.applyTimeOfDay(t), tod);
    for (const [n, place] of (HERE ?? [[...at, YAW]]).entries()) for (const [sheet, { rows, up, fov = 0 }] of Object.entries(SHEETS)) {
      if (ONLY && !ONLY.includes(sheet) && !ONLY.includes(`${tod}-${sheet}`)) continue;
      const name = n ? `${sheet}-at${n}` : sheet, YAW = place[2];
      if (HERE && place !== last) (last = place), await go(place);
      await page.evaluate((v) => ((window.__fov = v), window.__game.camera.updateProjectionMatrix()), fov || +(process.env.FOV || 0));
      await page.evaluate(pose, [rows, place, YAW, up]);
      // (as many frames as the anti-aliasing over time needs to forget who stood there before, however slow the machine is just now)
      const since = await page.evaluate(() => window.__game.city.people.view.frame);
      await page.waitForTimeout(1500);
      await page.waitForFunction((n) => window.__game.city.people.view.frame > n + 48, since, { timeout: 15000 }).catch(() => {});
      const [times, moved] = (process.env.SERIES || '0').split(':'), many = !moved || moved.split(',').includes(name) ? +times : 0;
      if (many) await page.evaluate(([c, s]) => {
        const g = window.__game, spy = g.spy, go = () => g.spy === spy && ((spy.from.x += c / 40), (spy.from.z -= s / 40), (spy.at.x += c / 40), (spy.at.z -= s / 40), requestAnimationFrame(go));
        go();
      }, [Math.cos(YAW), Math.sin(YAW)]);
      for (let i = 0; i < (many || 1); i++) await page.screenshot({ path: path.join(OUT, `${tod}-${name}${many ? `-${i}` : ''}.jpg`), type: 'jpeg', quality: 90 });
      for (const [live, on, off, of] of JSON.parse(process.env.LIVE || '[]')) {
        if (of && !of.includes(name)) continue;
        const run = (code) => page.evaluate((c) => void new Function('g', 't', c)(window.__game, window.__game.city.people.view.tune), code);
        await run(on), await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(OUT, `${tod}-${name}-${live}.jpg`), type: 'jpeg', quality: 90 });
        await run(off);
      }
      console.log(tod, name, JSON.stringify(await page.evaluate(() => window.__game.city.people.view.count)));
    }
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
