// Every vehicle's instruments and controls (ui/hud/meters, ui/hud/TouchControls.tsx) in the real game, on the GPU: on
// the grid, at mid-range and near the redline (full notch, full thrust), in a window (1920×1080) and between a phone's
// controls (844×390 with touch).
//   node tools/meters.cjs <outDir> [ids,…]
// Output: <outDir>/<layout>/<id>-<stage>.jpg (whole frames) and <outDir>/<layout>-<kind>.jpg, a sheet per kind with a
// row per vehicle: the instruments' corner at full size (window) or the whole screen (phone).
// Exit code 1 on: an error on the page or in the console, a cluster that does not come, lettering that runs out of its
// box, parts of the race's overlay that lie on each other or outside the screen.
// Env: URL (http://127.0.0.1:4181/), QUERY (e.g. ?webgl=1), LAYOUTS (window,phone), STAGES (idle,mid,top; also brake),
// TOD (dawn | night | rain, default night; several are dealt out over the vehicles), COURSE (oboro-downhill; the
// fighters' is edwards), QUALITY (medium), SET (JSON merged into the stored settings, e.g. '{"autoShift":false}'),
// PAGES (how many pages work at once: 2). Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview --port 4181`;
// /api is also aborted in the browser.
const { chromium, executablePath } = require('./browser.cjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
if (!OUT) {
  console.error('usage: node tools/meters.cjs <outDir> [ids,…]');
  process.exit(1);
}
const STATS = require('../src/game/vehicle/vehicleStats.json').vehicles;
const KINDS = {
  car: ['hayate', 's15', 'shiden', 'supra', 'raijin', 'r34', 'cybertruck', 'u9', 'su7'],
  bike: ['nsr250r', 'ninjah2', 'hayabusa'],
  tank: ['type10', 'type16', 'leopard2a5', 'm1a2', 't14'],
  jet: ['f15j', 'f15c', 'su47'],
  train: ['jr209', 'e231', 'e233', 'e235', 'keikyu1000', 'tobu30000', 'tobu50000', 'tobu80000', 'tobu90000', 'e5', 'l0'],
  creature: ['roach'],
};
const kindOf = (id) => Object.keys(KINDS).find((k) => KINDS[k].includes(id));
const all = Object.values(KINDS).flat();
const missing = Object.keys(STATS).filter((id) => !all.includes(id));
if (missing.length) console.warn(`not in this tool's lists: ${missing.join(', ')}`);
const list = (v, d) => (v ? v.split(',') : d);
const IDS = list(process.argv[3], all);
const LAYOUTS = list(process.env.LAYOUTS, ['window', 'phone']);
const STAGES = list(process.env.STAGES, ['idle', 'mid', 'top']);
const TODS = list(process.env.TOD, ['night']);
const COURSE = process.env.COURSE || 'oboro-downhill';
const URL_ = (process.env.URL || 'http://127.0.0.1:4181/') + (process.env.QUERY || '');
const PAGES = +(process.env.PAGES || 2);
const VIEW = { window: { viewport: { width: 1920, height: 1080 } }, phone: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } };

const faults = [];
const fault = (t) => (faults.push(t), console.log(`FAIL ${t}`));

// ------------------------------------------------------------------------------------------------ in the page

/** Puts the player's vehicle on the course's straightest stretch in the stage's state and stops the game's clock. */
function setStage([stage, top]) {
  const g = window.__game, sim = g.player.sim, spec = sim.spec, t = g.track;
  const step = Object.getPrototypeOf(g).update.bind(g);
  if (stage === 'idle') {
    g.update = () => {};
    return;
  }
  if (g.phase === 'countdown') {
    g.countdownT = 0.001;
    for (let i = 0; i < 4 && g.phase === 'countdown'; i++) step(1 / 60);
  }
  g.update = () => {};
  // where the road turns least over the next stretch
  if (!g.__straight) {
    let best = Infinity;
    const long = Math.min(400, (t.finishS - t.startS) / 6);
    for (let s = t.startS + 200; s < t.finishS - long - 300; s += 20) {
      let sum = 0;
      for (let d = -40; d < long; d += 10) sum = Math.max(sum, Math.abs(t.curvatureAt(s + d)));
      if (sum < best) (best = sum), (g.__straight = s);
    }
  }
  const redline = spec.engine.redline, gears = spec.gears.length;
  const at = (rpm, k) => ((rpm * 2 * Math.PI) / 60 / (spec.gears[k - 1] * spec.finalDrive)) * spec.wheelRadius;
  const geared = gears > 1 && !spec.jet && !spec.train;
  const want = { throttle: 0.72, brake: 0, steer: 0.35 };
  let v, gear = 1, rpm = 0;
  if (stage === 'top') {
    Object.assign(want, { throttle: 1, steer: 0 });
    v = top / 3.6;
    if (geared) {
      // the highest gear that reaches the red within the vehicle's speed
      gear = gears;
      while (gear > 1 && at(redline, gear) > v) gear--;
      rpm = redline * 0.943;
      v = at(rpm, gear);
    }
  } else {
    v = (top / 3.6) * 0.45;
    if (geared) {
      while (gear < gears && at(redline * 0.72, gear) < v) gear++;
      rpm = redline * 0.62;
      v = at(rpm, gear);
    }
    if (stage === 'brake') Object.assign(want, { throttle: 0, brake: 0.6, steer: -0.5 });
  }
  const poll = g.input.poll;
  g.input.poll = (dt, out) => Object.assign(out, want, { handbrake: false, shiftUp: false, shiftDown: false });
  sim.resetOnTrack(g.__straight, 0, v);
  if (geared) (sim.gear = gear), (sim.rpm = rpm);
  g.player.proj.index = -1;
  g.chase.reset();
  // engines and motors need time to come up: they get it before the vehicle is put in its place
  const settle = spec.jet ? 240 : spec.train ? 90 : 0;
  for (let i = 0; i < settle; i++) step(1 / 60);
  if (settle) {
    const keep = [sim.spool, sim.afterburner, sim.traction];
    sim.resetOnTrack(g.__straight, 0, v);
    [sim.spool, sim.afterburner, sim.traction] = keep;
    g.player.proj.index = -1;
    g.chase.reset();
  }
  if (spec.tank && stage === 'mid') for (let i = 0; i < 40; i++) (g.input.touchGun.dx = -9), (g.input.touchGun.dy = -1.2), step(1 / 60);
  // (the fast ones get only as many steps as the straight stretch has room for)
  for (let i = 0, n = Math.min(geared && stage === 'top' ? 9 : 16, Math.max(3, Math.ceil(2700 / Math.max(1, v)))); i < n; i++) step(1 / 60);
  g.input.poll = poll;
}

/** What lies on what, and what runs out of its box. */
function look() {
  const out = [], W = innerWidth, H = innerHeight;
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5 ? r : null;
  };
  const parts = ['.hud-clock', '.online-standings', '.hud-splits', '.versus', '.ghost-tag', '.minimap-box', '.fps', '.corner-note.show', '.drift', '.start-guide.show', '.hud-br', '.tc-top', '.tc-steer', '.tc-gun', '.tc-pedals'];
  const boxes = parts.flatMap((s) => [...document.querySelectorAll(s)].map((el) => [s, rect(el)])).filter(([, r]) => r);
  const by = Object.fromEntries(boxes);
  if (!by['.hud-br']) return ['no cluster'];
  for (const [s, r] of boxes) if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.push(`${s} leaves the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, p] = boxes[i], [b, q] = boxes[j];
      const x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (x > 1.5 && y > 1.5) out.push(`${a} and ${b} overlap by ${x.toFixed(0)} × ${y.toFixed(0)} px`);
    }
  // the middle of the picture is the road's
  const c = by['.hud-br'];
  if (!document.querySelector('.app.touch') && (c.left < W * 0.5 || c.top < H * 0.66)) out.push(`the cluster reaches into the road (${Math.round(c.left)}, ${Math.round(c.top)})`);
  const board = document.querySelector('.hud-br .mt-board').getBoundingClientRect();
  for (const t of document.querySelectorAll('.hud-br svg text, .touch-controls svg text')) {
    const r = rect(t);
    if (!r || !t.textContent.trim()) continue;
    const figure = t.closest('.mt-figure'), own = t.closest('.touch-controls svg');
    const box = figure ? figure.getBoundingClientRect() : own ? own.getBoundingClientRect() : board;
    // (a text's box is a little wider than its ink)
    const slack = figure ? Math.max(1, r.height * 0.06) : 1;
    // (drums, tapes and clipped dials cut what leaves their window)
    if (t.closest('.mt-drum, .mt-tape, .mt-clip, .mt-cut')) continue;
    // (slanted figures lean over the right edge of theirs by their height's share)
    const lean = /skewX/.test(t.getAttribute('transform') ?? '') ? r.height * 0.24 : 0;
    if (r.left < box.left - slack || r.right > box.right + slack + lean) out.push(`"${t.textContent}" runs out of its box (${(box.left - r.left).toFixed(1)} left, ${(r.right - box.right).toFixed(1)} right)`);
    else if (!figure && (r.top < box.top - r.height * 0.3 || r.bottom > box.bottom + r.height * 0.3)) out.push(`"${t.textContent}" stands over the edge`);
  }
  for (const el of document.querySelectorAll('.touch-controls .tc-word, .start-guide span, .start-guide kbd')) if (rect(el) && el.scrollWidth > el.clientWidth + 1) out.push(`"${el.textContent}" does not fit its button`);
  return out;
}

// ------------------------------------------------------------------------------------------------ the work

async function open(browser, layout, course, tod) {
  const ctx = await browser.newContext(VIEW[layout]);
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage();
  const state = { step: 'boot' };
  require('./asset-errors.cjs')(page, (t) => fault(`${state.step}: ${t}`));
  page.on('pageerror', (e) => fault(`${state.step}: ${e.message.slice(0, 300)}`));
  page.on('console', (m) => {
    const t = m.text();
    if (/net::ERR_FAILED|Failed to load resource|GL Driver Message/.test(t)) return;
    if (m.type() === 'error' || /validation error|pipeline creation failed|shader error/i.test(t)) fault(`${state.step}: ${t.slice(0, 300)}`);
  });
  const settings = { quality: process.env.QUALITY || 'medium', timeOfDay: tod, courseId: course, masterVolume: 0, autoShift: true, showGhost: false, showFps: false, controlsGuide: true, ...JSON.parse(process.env.SET || '{}') };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  return { page, ctx, state };
}

async function vehicle({ page, state }, id, layout, dir) {
  state.step = `${layout} ${id}`;
  await page.evaluate((carId) => {
    const g = window.__game;
    delete g.update;
    window.__app.setState({ mode: 'time_attack', carId, paused: false, result: null });
    g.startRace({ mode: 'time_attack', carId });
    window.__app.setState({ screen: 'race' });
  }, id);
  try {
    await page.waitForFunction((id) => window.__game.phase === 'countdown' && window.__game.currentConfig.carId === id && document.querySelector(`.vc[data-vehicle="${id}"] .mt-board`), id, { timeout: 90000 });
  } catch {
    return fault(`${state.step}: its race or its cluster did not come`);
  }
  const shots = {};
  for (const stage of STAGES) {
    state.step = `${layout} ${id} ${stage}`;
    await page.evaluate(setStage, [stage, STATS[id].topSpeed]);
    // (the instruments' own start: the lamps' check and the sweep take 1.4 s)
    await page.waitForTimeout(stage === 'idle' ? 1650 : 250);
    for (const t of await page.evaluate(look)) fault(`${state.step}: ${t}`);
    const file = path.join(dir, `${id}-${stage}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const box = await page.evaluate(() => {
      const r = document.querySelector('.hud-br').getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    });
    shots[stage] = { file, box };
  }
  return shots;
}

/** One picture per kind: a row per vehicle, a column per stage. */
async function sheet(layout, kind, rows, file) {
  const phone = layout === 'phone', margin = 26;
  const w = phone ? 844 : Math.max(...rows.flatMap((r) => Object.values(r.shots).map((s) => Math.ceil(s.box[2])))) + 2 * margin;
  const h = phone ? 390 : Math.max(...rows.flatMap((r) => Object.values(r.shots).map((s) => Math.ceil(s.box[3])))) + 2 * margin;
  const parts = [];
  for (const [j, r] of rows.entries())
    for (const [i, stage] of STAGES.entries()) {
      const s = r.shots[stage];
      if (!s) continue;
      const img = sharp(s.file);
      const { width: W, height: H } = await img.metadata();
      const tile = phone
        ? await img.resize(w, h).toBuffer()
        : await img.extract({ left: Math.max(0, Math.min(W - w, Math.round(s.box[0] - margin))), top: Math.max(0, Math.min(H - h, Math.round(s.box[1] + s.box[3] + margin - h))), width: w, height: h }).toBuffer();
      const name = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="20"><text x="5" y="14" font-family="monospace" font-size="12" fill="#ff0" stroke="#000" stroke-width="3" paint-order="stroke">${r.id} / ${stage} / ${r.tod}</text></svg>`);
      parts.push({ input: tile, left: i * w, top: j * h }, { input: name, left: i * w, top: j * h });
    }
  await sharp({ create: { width: w * STAGES.length, height: h * rows.length, channels: 3, background: '#000' } }).composite(parts).jpeg({ quality: 90 }).toFile(file);
  return file;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  // a page keeps its course and its time of day: the vehicles are dealt out over them
  const jobs = [];
  for (const layout of LAYOUTS) {
    fs.mkdirSync(path.join(OUT, layout), { recursive: true });
    for (const tod of TODS) {
      const mine = IDS.filter((_, i) => TODS.length === 1 || TODS[i % TODS.length] === tod);
      for (const [course, ids] of [[COURSE, mine.filter((id) => kindOf(id) !== 'jet')], ['edwards', mine.filter((id) => kindOf(id) === 'jet')]]) if (ids.length) jobs.push({ layout, tod, course, ids });
    }
  }
  const rows = [];
  const worker = async () => {
    for (let job; (job = jobs.shift()); ) {
      const p = await open(browser, job.layout, job.course, job.tod);
      for (const id of job.ids) {
        const shots = await vehicle(p, id, job.layout, path.join(OUT, job.layout));
        if (shots) rows.push({ id, layout: job.layout, tod: job.tod, shots });
        console.log(`${job.layout} ${job.tod} ${id}`);
      }
      await p.ctx.close();
    }
  };
  await Promise.all(Array.from({ length: PAGES }, worker));
  await browser.close();
  for (const layout of LAYOUTS)
    for (const [kind, ids] of Object.entries(KINDS)) {
      const mine = ids.map((id) => rows.find((r) => r.id === id && r.layout === layout)).filter(Boolean);
      if (mine.length) console.log(`sheet ${await sheet(layout, kind, mine, path.join(OUT, `${layout}-${kind}.jpg`))}`);
    }
  console.log(faults.length ? `${faults.length} faults` : `ok: ${rows.length} vehicle × layout runs, no faults`);
  process.exit(faults.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
