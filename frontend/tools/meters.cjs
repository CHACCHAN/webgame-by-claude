// Every vehicle's instruments and controls (ui/hud/meters, ui/hud/TouchControls.tsx) in the real game, on the GPU: on
// the grid, at mid-range and near the redline (full notch, full thrust), in a window (1920×1080) and between the
// controls of two phones (844×390 and 667×375 with touch). On a phone real fingers work the controls: the pedals and
// the steering pad are held, every place of every lever is tried, the vehicle runs on what they ask for.
//   node tools/meters.cjs <outDir> [ids,…]
// Output: <outDir>/<layout>/<id>-<tod>-<stage>.jpg (whole frames; mt = with the shift buttons) and
// <outDir>/<layout>-<kind>.jpg, a sheet per kind with a row per vehicle: the instruments' corner at full size (window)
// or the whole screen (phones). The sheets in docs/visuals: SHEETS=<their folder> (docs/METERS.md, section 6).
// Exit code 1 on: an error on the page or in the console, a cluster that does not come (or stays plain SVG, without the
// canvases of meters/stage.ts), lettering that runs out of its box, parts of the race's overlay that lie on each other
// or outside the screen, a control smaller than 44 px, one that does not do what it is for.
// Env: URL (http://127.0.0.1:4181/), QUERY (e.g. ?webgl=1), LAYOUTS (window,phone,small), STAGES (idle,mid,top; also brake),
// TOD (dawn | night | rain, default night; several are dealt out over the vehicles, with EACH=1 every vehicle is
// photographed in each of them, by <tod>:<stages> also in some stages only: "night,dawn:mid"), SHEETS (a folder: the
// sheets go there too, no larger than 500 kB each, as meters-<kind>.jpg and, of a phone, meters-touch.jpg: a vehicle for
// every form of the touch controls), COURSE (oboro-downhill; the fighters' is edwards; shinjuku = the free mode's town,
// without the fighters: a drive from its start), QUALITY (medium), SET (JSON merged into the stored settings, e.g.
// '{"autoShift":false}'), PAGES (how many pages work at once: 2). Serve with `API_PROXY=http://127.0.0.1:9 npx vite preview --port 4181`;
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
/** the ones a player may shift by hand: photographed with the shift buttons too */
const MANUAL = [...KINDS.car.slice(0, 6), ...KINDS.bike];
/** meters-touch.jpg: a vehicle for every form the touch controls take, and the stage it is shown in */
const TOUCH = { hayate: 'mid', r34: 'mt', ninjah2: 'mid', e233: 'mid', keikyu1000: 'brake', e5: 'mid', l0: 'mid', type10: 'mid', m1a2: 'brake', f15j: 'top', su47: 'mid', roach: 'mid' };
const kindOf = (id) => Object.keys(KINDS).find((k) => KINDS[k].includes(id));
const all = Object.values(KINDS).flat();
const missing = Object.keys(STATS).filter((id) => !all.includes(id));
if (missing.length) console.warn(`not in this tool's lists: ${missing.join(', ')}`);
const list = (v, d) => (v ? v.split(',') : d);
const IDS = list(process.argv[3], all);
const LAYOUTS = list(process.env.LAYOUTS, ['window', 'phone', 'small']);
const STAGES = list(process.env.STAGES, ['idle', 'mid', 'top']);
const TODS = list(process.env.TOD, ['night']).map((t) => t.split(':')[0]);
/** the stages of a time of day: all of them, or those named after it */
const stagesAt = (tod) => list(process.env.TOD, ['night']).find((t) => t.split(':')[0] === tod)?.split(':')[1]?.split('+') ?? STAGES;
const EACH = process.env.EACH === '1';
const COURSE = process.env.COURSE || 'oboro-downhill';
const URL_ = (process.env.URL || 'http://127.0.0.1:4181/') + (process.env.QUERY || '');
const PAGES = +(process.env.PAGES || 2);
const hand = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const VIEW = { window: { viewport: { width: 1920, height: 1080 } }, phone: hand(844, 390), small: hand(667, 375) };

const faults = [];
const fault = (t) => (faults.push(t), console.log(`FAIL ${t}`));

// ------------------------------------------------------------------------------------------------ in the page

/** Puts the player's vehicle on the course's straightest stretch in the stage's state and stops the game's clock. */
function setStage([stage, top, touch]) {
  const g = window.__game, sim = g.player.sim, spec = sim.spec, t = g.track;
  const step = Object.getPrototypeOf(g).update.bind(g);
  if (stage === 'idle') {
    g.update = () => {};
    return;
  }
  if (g.city) {
    // the free mode: down the street from where it stands
    g.update = () => {};
    const poll = g.input.poll;
    if (!touch) g.input.poll = (dt, out) => Object.assign(out, { throttle: stage === 'brake' ? 0 : stage === 'top' ? 1 : 0.7, brake: stage === 'brake' ? 0.6 : 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false });
    for (let i = 0; i < (stage === 'brake' ? 20 : 200); i++) step(1 / 60);
    g.input.poll = poll;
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
  // (on a phone the fingers ask)
  const poll = g.input.poll;
  if (!touch) g.input.poll = (dt, out) => Object.assign(out, want, { handbrake: false, shiftUp: false, shiftDown: false });
  const place = () => {
    sim.resetOnTrack(g.__straight, 0, v);
    g.player.proj.index = -1;
    g.chase.reset();
  };
  place();
  if (geared) (sim.gear = gear), (sim.rpm = rpm);
  // engines and motors need time to come up: they get it on the same stretch again and again (a fighter is past its
  // runway's end before its engines are at full power)
  for (let i = 1, n = spec.jet ? 480 : spec.train ? 90 : 0; i <= n; i++) {
    step(1 / 60);
    if (i % 40 && i < n) continue;
    const keep = [sim.spool, sim.afterburner, sim.traction];
    place();
    [sim.spool, sim.afterburner, sim.traction] = keep;
  }
  if (spec.tank && stage === 'mid' && !touch) for (let i = 0; i < 40; i++) (g.input.touchGun.dx = -9), (g.input.touchGun.dy = -1.2), step(1 / 60);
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
  const targets = ['.tc-btn', '.tc-pedal', '.tc-half', '.tc-lever'];
  const parts = ['.hud-clock', '.online-standings', '.hud-splits', '.versus', '.ghost-tag', '.minimap-box', '.fps', '.corner-note.show', '.drift', '.start-guide.show', '.hud-br', '.tc-top', '.tc-steer', '.tc-gun', '.tc-cab', '.tc-pedals', ...targets];
  const boxes = parts.flatMap((s) => [...document.querySelectorAll(s)].map((el) => [s, rect(el), el])).filter(([, r]) => r);
  const by = Object.fromEntries(boxes);
  if (!by['.hud-br']) return ['no cluster'];
  for (const [s, r] of boxes) if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.push(`${s} leaves the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, p, ea] = boxes[i], [b, q, eb] = boxes[j];
      if (ea.contains(eb) || eb.contains(ea)) continue;
      const x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (x > 1.5 && y > 1.5) out.push(`${a} and ${b} overlap by ${x.toFixed(0)} × ${y.toFixed(0)} px`);
    }
  // a thumb's width each
  for (const [s, r] of boxes) if (targets.includes(s) && Math.min(r.width, r.height) < 44) out.push(`${s} is only ${r.width.toFixed(0)} × ${r.height.toFixed(0)} px`);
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
  // (a colour its set does not have leaves a part black or unseen)
  const gone = new Set();
  for (const el of document.querySelectorAll('.hud-br, .hud-br *, .touch-controls *')) {
    const named = [...el.attributes].flatMap((a) => a.value.match(/--m-[\w-]+/g) ?? []);
    for (const n of named) if (!getComputedStyle(el).getPropertyValue(n).trim()) gone.add(n);
  }
  for (const n of gone) out.push(`${n} is not among this vehicle's colours`);
  for (const el of document.querySelectorAll('.touch-controls .tc-word, .start-guide span, .start-guide kbd')) if (rect(el) && el.scrollWidth > el.clientWidth + 1) out.push(`"${el.textContent}" does not fit its button`);
  return out;
}

/** What the controls ask of the vehicle, and where each of them is on the screen. */
function controls() {
  const at = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const one = (s) => (document.querySelector(s) ? at(document.querySelector(s)) : null);
  // (a lever's way runs over its drawing)
  const levers = [...document.querySelectorAll('.tc-lever')].map((el) => ({ ...at(el.querySelector('.mt-board') ?? el), along: el.classList.contains('along-x') ? 'x' : 'y' }));
  return { ask: { ...window.__game.input.touch }, steer: one('.tc-steer'), gas: one('.tc-pedal.gas'), brake: one('.tc-pedal.brake'), side: one('.tc-pedal.side'), way: one('.tc-pedal.way'), up: one('.tc-shift .up'), levers };
}

// ------------------------------------------------------------------------------------------------ a phone's fingers

/** Fingers on the glass, by name; what they do reaches the page as it does on a phone. */
async function fingers(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const down = new Map(), ids = {};
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [...down].map(([name, [x, y]]) => ({ id: (ids[name] ??= Object.keys(ids).length + 1), x, y })) });
  return {
    put: (name, x, y) => (down.set(name, [x, y]), send('touchStart')),
    slide: (name, x, y) => (down.set(name, [x, y]), send('touchMove')),
    // (the points still sent are the fingers still down)
    lift: (name) => (down.delete(name) ? send(down.size ? 'touchMove' : 'touchEnd') : undefined),
    clear: () => (down.size ? (down.clear(), send('touchEnd')) : undefined),
  };
}

/** Tries every control of a phone once at a standstill; what is wrong with them comes back, and the levers' ways. */
async function tryHands(p, id) {
  const { page, hand } = p, wrong = [];
  const read = () => page.evaluate(controls);
  const c = await read(), mid = (r, fx = 0.5, fy = 0.5) => [r.x + r.w * fx, r.y + r.h * fy];
  const is = async (what, test) => {
    const { ask } = await read();
    if (!test(ask)) wrong.push(`${what}: the controls ask for ${JSON.stringify(ask)}`);
  };
  for (const [side, sign] of [[0.2, 1], [0.8, -1]]) {
    await hand.put('steer', ...mid(c.steer, side));
    await is(`steering at ${side}`, (a) => Math.sign(a.steer) === (sign > 0 ? -1 : 1));
    await hand.lift('steer');
  }
  for (const [key, field] of [['gas', 'throttle'], ['brake', 'brake'], ['side', 'handbrake']]) {
    if (!c[key]) continue;
    await hand.put(key, ...mid(c[key]));
    await is(key, (a) => +a[field] === 1);
    // slid upwards the finger eases a pedal
    if (key !== 'side') {
      await hand.slide(key, c[key].x + c[key].w / 2, c[key].y + c[key].h / 2 - 28 - c[key].h * 0.14);
      await is(`${key} eased`, (a) => a[field] > 0.6 && a[field] < 0.8);
    }
    await hand.lift(key);
    await is(`${key} let go`, (a) => +a[field] === 0);
  }
  // every place on every lever: what each asks for
  const ways = [];
  for (const [i, l] of c.levers.entries()) {
    const at = (u) => (l.along === 'y' ? [l.x + l.w / 2, l.y + l.h * u] : [l.x + l.w * u, l.y + l.h / 2]);
    const way = [];
    // (put down off the grip and drawn along from there: the lever is under the finger)
    await hand.put('lever', ...at(0.995));
    for (let u = 0.995; u > 0; u -= 0.012) {
      await hand.slide('lever', ...at(u));
      const { ask } = await read();
      way.push({ u, value: ask.throttle - ask.brake });
    }
    await hand.lift('lever');
    ways.push(way);
    const values = [...new Set(way.map((w) => +w.value.toFixed(3)))].sort((a, b) => a - b);
    console.log(`  ${id} lever ${i}: ${values.length > 24 ? `${values.length} places, ${values[0]} … ${values.at(-1)}` : values.join(' ')}`);
    if (values.length < 5) wrong.push(`lever ${i} knows only ${values}`);
  }
  const values = ways.flat().map((w) => w.value);
  if (ways.length && Math.max(...values) !== 1) wrong.push(`the levers reach ${Math.max(...values)} of the power`);
  if (ways.length && !c.brake && Math.min(...values) !== -1) wrong.push(`the levers reach ${Math.min(...values)} of the brake`);
  if (c.way) {
    for (const want of [-1, 1]) {
      await page.touchscreen.tap(...mid(c.way));
      await is('the reverser', (a) => a.way === want);
    }
  }
  await restLevers(p, ways);
  return { wrong, ways };
}

/** Moves the lever that can to the place that asks for `value` (throttle − brake). */
async function setLever(p, ways, value) {
  let best = null;
  for (const [i, way] of ways.entries()) for (const w of way) if (!best || Math.abs(w.value - value) < Math.abs(best.value - value) - 1e-6) best = { i, ...w };
  if (!best) return;
  const l = (await p.page.evaluate(controls)).levers[best.i];
  // (from a place beside the grip: the lever comes to the finger)
  const at = (u) => (l.along === 'y' ? [l.x + l.w / 2, l.y + l.h * u] : [l.x + l.w * u, l.y + l.h / 2]);
  const off = best.u > 0.5 ? 0.02 : 0.98;
  await p.hand.put('lever', ...at(off));
  await p.hand.slide('lever', ...at(best.u));
}
const restLevers = async (p, ways) => {
  if (!ways.length) return;
  await setLever(p, ways, 0);
  await p.hand.lift('lever');
};

/** The fingers for a stage: a steady corner under part throttle, flat out, on the brakes. */
async function hold(p, ways, stage) {
  await p.hand.clear();
  const c = await p.page.evaluate(controls), mid = (r, fx = 0.5, fy = 0.5) => [r.x + r.w * fx, r.y + r.h * fy];
  if (stage === 'idle') return restLevers(p, ways);
  if (stage === 'mid' || stage === 'mt') await p.hand.put('steer', ...mid(c.steer, 0.8));
  if (stage === 'brake') {
    if (c.brake) await p.hand.put('brake', ...mid(c.brake));
    else await setLever(p, ways, -0.6);
  } else if (ways.length) await setLever(p, ways, stage === 'top' ? 1 : 0.6);
  else {
    await p.hand.put('gas', ...mid(c.gas));
    if (stage !== 'top') await p.hand.slide('gas', c.gas.x + c.gas.w / 2, c.gas.y + c.gas.h / 2 - 28 - c.gas.h * 0.14);
  }
}

// ------------------------------------------------------------------------------------------------ the work

async function open(browser, { layout, course, tod, set }) {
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
  const town = course === 'shinjuku';
  const settings = { quality: process.env.QUALITY || 'medium', timeOfDay: tod, courseId: town ? 'oboro-downhill' : course, masterVolume: 0, autoShift: true, showGhost: false, showFps: false, controlsGuide: true, ...JSON.parse(process.env.SET || '{}'), ...set };
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), settings);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  if (town) await page.evaluate(() => window.__game.switchCourse('shinjuku'));
  return { page, ctx, state, hand: VIEW[layout].hasTouch ? await fingers(ctx, page) : null };
}

async function vehicle(p, id, { layout, stages, tod }, dir) {
  const { page, state, hand } = p;
  state.step = `${layout} ${id}`;
  await page.evaluate((carId) => {
    const g = window.__game;
    delete g.update;
    window.__app.setState({ mode: 'time_attack', carId, paused: false, result: null });
    if (g.city) g.startRoam({ carId });
    else g.startRace({ mode: 'time_attack', carId });
    window.__app.setState({ screen: 'race' });
  }, id);
  try {
    await page.waitForFunction((id) => ['countdown', 'roam'].includes(window.__game.phase) && window.__game.driven === id && window.__game.hud.speedKmh < 1 && document.querySelector(`.vc[data-vehicle="${id}"] .mt-board`), id, { timeout: 90000 });
  } catch {
    return fault(`${state.step}: its race or its cluster did not come`);
  }
  const shots = {};
  let ways = [];
  if (hand) {
    await page.waitForFunction(() => document.querySelector('.touch-controls .tc-steer .mt-board'), null, { timeout: 20000 }).catch(() => fault(`${state.step}: its controls did not come`));
    // (the clock stands still meanwhile: a vehicle under way locks its reverser)
    await page.evaluate(() => void (window.__game.update = () => {}));
    const tried = await tryHands(p, id);
    ways = tried.ways;
    for (const t of tried.wrong) fault(`${state.step}: ${t}`);
  }
  for (const stage of stages) {
    state.step = `${layout} ${id} ${stage}`;
    if (hand) await hold(p, ways, stage);
    await page.evaluate(setStage, [stage === 'mt' ? 'mid' : stage, STATS[id].topSpeed, !!hand]);
    // (the instruments' own start: the lamps' check and the sweep take 1.4 s, then their moving parts go on canvases)
    await page.waitForTimeout(stage === stages[0] ? 1650 : 250);
    // (a board without a turning part, as some have on a phone, needs none)
    const drawn = () => !!document.querySelector('.hud-br canvas.mt-stage') || ![...document.querySelectorAll('.hud-br .mt-layer.mt-moving')].some((e) => !e.querySelector('text'));
    if (stage === stages[0] && !(await page.waitForFunction(drawn, null, { timeout: 8000 }).catch(() => null))) fault(`${state.step}: its canvases did not come`);
    for (const t of await page.evaluate(look)) fault(`${state.step}: ${t}`);
    const file = path.join(dir, `${id}-${tod}-${stage}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const box = await page.evaluate(() => {
      const r = document.querySelector('.hud-br').getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    });
    shots[`${tod} ${stage}`] = { file, box };
  }
  if (hand) await hand.clear();
  return shots;
}

/** One picture per kind: a row per vehicle, a column per stage (and time of day, when each vehicle has several). */
async function sheet(layout, kind, rows, file) {
  const phone = !!VIEW[layout].hasTouch, margin = 26, size = VIEW[layout].viewport;
  const cells = (r) => (EACH ? r.shots : Object.fromEntries(Object.entries(r.shots).map(([k, s]) => [k.split(' ')[1], s])));
  const stages = [...(EACH ? TODS.flatMap((t) => [...STAGES, 'mt'].map((s) => `${t} ${s}`)) : [...STAGES, 'mt'])].filter((s) => rows.some((r) => cells(r)[s]));
  const w = phone ? size.width : Math.max(...rows.flatMap((r) => Object.values(r.shots).map((s) => Math.ceil(s.box[2])))) + 2 * margin;
  const h = phone ? size.height : Math.max(...rows.flatMap((r) => Object.values(r.shots).map((s) => Math.ceil(s.box[3])))) + 2 * margin;
  const parts = [];
  for (const [j, r] of rows.entries())
    for (const [i, stage] of stages.entries()) {
      const s = cells(r)[stage];
      if (!s) continue;
      const img = sharp(s.file);
      const { width: W, height: H } = await img.metadata();
      const tile = phone
        ? await img.resize(w, h).toBuffer()
        : await img.extract({ left: Math.max(0, Math.min(W - w, Math.round(s.box[0] - margin))), top: Math.max(0, Math.min(H - h, Math.round(s.box[1] + s.box[3] + margin - h))), width: w, height: h }).toBuffer();
      parts.push({ input: tile, left: i * w, top: j * h }, { input: label(`${r.id} / ${stage}${EACH ? '' : ` / ${r.tod}`}`), left: i * w, top: j * h });
    }
  const whole = await sharp({ create: { width: w * stages.length, height: h * rows.length, channels: 3, background: '#000' } }).composite(parts).png({ compressionLevel: 1 }).toBuffer();
  await sharp(whole).jpeg({ quality: 90 }).toFile(file);
  if (process.env.SHEETS && !phone) await small(whole, path.join(process.env.SHEETS, `meters-${kind}.jpg`));
  return file;
}
const label = (text) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="20"><text x="5" y="14" font-family="monospace" font-size="12" fill="#ff0" stroke="#000" stroke-width="3" paint-order="stroke">${text}</text></svg>`);

/** The whole screen of a phone for every form of the touch controls, three beside each other. */
async function touchSheet(rows) {
  const { width: w, height: h } = VIEW.phone.viewport, parts = [], shots = [];
  for (const [id, stage] of Object.entries(TOUCH)) for (const [k, s] of Object.entries(rows.find((r) => r.id === id && r.layout === 'phone')?.shots ?? {})) if (k.endsWith(` ${stage}`)) shots.push([id, s.file]);
  if (!shots.length) return;
  for (const [i, [id, file]] of shots.entries()) {
    const at = { left: (i % 3) * (w + 6), top: Math.floor(i / 3) * (h + 6) };
    parts.push({ input: await sharp(file).resize(w, h).toBuffer(), ...at }, { input: label(id), ...at });
  }
  await small(await sharp({ create: { width: 3 * (w + 6) - 6, height: Math.ceil(shots.length / 3) * (h + 6) - 6, channels: 3, background: '#000' } }).composite(parts).png({ compressionLevel: 1 }).toBuffer(), path.join(process.env.SHEETS, 'meters-touch.jpg'));
}

/** The picture in at most 500 kB: first with less quality, then smaller. */
async function small(whole, file) {
  const { width } = await sharp(whole).metadata();
  for (let scale = 1; ; scale *= 0.9)
    for (const quality of [84, 78, 72, 66]) {
      const out = await sharp(whole).resize(Math.round(width * scale)).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (out.length > 500_000) continue;
      fs.writeFileSync(file, out);
      return console.log(`${file}: ${Math.round(out.length / 1000)} kB, quality ${quality}, ${Math.round(scale * 100)} %`);
    }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  // a page keeps its course and its time of day: the vehicles are dealt out over them
  const jobs = [];
  for (const layout of LAYOUTS) {
    fs.mkdirSync(path.join(OUT, layout), { recursive: true });
    for (const tod of TODS) {
      const mine = IDS.filter((_, i) => EACH || TODS[i % TODS.length] === tod);
      for (const [course, ids] of [[COURSE, mine.filter((id) => kindOf(id) !== 'jet')], ['edwards', COURSE === 'shinjuku' ? [] : mine.filter((id) => kindOf(id) === 'jet')]]) if (ids.length) jobs.push({ layout, tod, course, ids, stages: stagesAt(tod) });
      const manual = VIEW[layout].hasTouch ? mine.filter((id) => MANUAL.includes(id)) : [];
      if (manual.length) jobs.push({ layout, tod, course: COURSE, ids: manual, stages: ['mt'], set: { autoShift: false } });
    }
  }
  const rows = [];
  const worker = async () => {
    for (let job; (job = jobs.shift()); ) {
      const p = await open(browser, job);
      for (const id of job.ids) {
        const shots = await vehicle(p, id, job, path.join(OUT, job.layout));
        const row = rows.find((r) => r.id === id && r.layout === job.layout);
        if (row) Object.assign(row.shots, shots);
        else if (shots) rows.push({ id, layout: job.layout, tod: job.tod, shots });
        console.log(`${job.layout} ${job.tod} ${id}${job.set ? ' MT' : ''}`);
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
  if (process.env.SHEETS) await touchSheet(rows);
  console.log(faults.length ? `${faults.length} faults` : `ok: ${rows.length} vehicle × layout runs, no faults`);
  process.exit(faults.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
