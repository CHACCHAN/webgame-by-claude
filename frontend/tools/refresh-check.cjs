// Proves `render/ownRefresh.ts` in the running game: what it leaves out for an object is worked out after all, by
// three.js' own whole refresh, and must find nothing left to send to the GPU. The same for the plain materials at rest
// that three.js leaves alone by itself (it looks at the object, its material and the lights, not at the haze): what they
// read of the scene must lie in `renderGroup`. To be run after a change of that file, of a value set per object
// (`onObjectUpdate`, `perObject`, `plainValue`), of what the fog or a light brings into every shader, and on every
// three.js update.
// Three times: as it is, with QUALITY=high, and with QUERY='?webgl=1' QUALITY=high. At ultra on WebGPU every object is asked
// for its motion vectors, so three.js leaves next to nothing alone by itself there, and that part of the check looks at nothing.
//   URL=http://127.0.0.1:4173/ [PLACES=garage,oboro-downhill,shinjuku] [TOD=night,rain,dawn] [SECONDS=4] [QUERY='?webgl=1']
//     [CAR=r34] [QUALITY=ultra] [WHO=1] node tools/refresh-check.cjs
// PLACES: `garage` (several vehicles and paints), a course's id (a rival battle under power), `shinjuku` (the free mode).
// WHO=1: what is still worked out in full, by material. Exit 1 when something was missed.
const URL_ = process.env.URL || 'http://127.0.0.1:4173/', QUERY = process.env.QUERY || '';
const PLACES = (process.env.PLACES || 'garage,oboro-downhill,shinjuku').split(','), TODS = (process.env.TOD || 'night,rain,dawn').split(',');
const SECONDS = Number(process.env.SECONDS || 4), CAR = process.env.CAR || 'r34', WHO = process.env.WHO === '1';

/** runs in the page: puts three.js' whole refresh behind every shorter one, and keeps count */
function install() {
  const { renderer } = window.__game, { _nodes: nodes, _bindings: bindings, _geometries: geometries, backend } = renderer;
  const SHARED = 1, FULL = 2, OWN = 3, short = nodes.needsRefresh, send = backend.updateBinding, remake = backend.updateBindings;
  const c = (window.__refresh = { frames: 0, full: 0, own: 0, none: 0, theirs: 0, missed: {}, who: {}, on: true });
  /** what a buffer that is always sent held when it was sent last */
  const sent = new WeakMap();
  let open = null, during = null, shares = false;
  const name = (u) => {
    const n = u.nodeUniform?.node;
    return `${n?.name || n?.type || '?'}/${u.itemSize}`;
  };
  const told = (r) => `${r.object.name || r.object.parent?.name || r.object.type}: ${r.material.name || r.material.type}`;
  backend.updateBinding = function (b) {
    // (what all objects share, three.js sends itself in a refresh of that kind)
    if (shares && b.groupNode?.shared) return send.call(this, b);
    if (b.isNodeUniformsGroup) {
      if (open ?? during) for (const u of b.uniforms) if (!b.updateRanges.length || b.updateRanges.some((g) => g.start < u.offset + u.itemSize && g.start + g.count > u.offset)) (open ?? during).push(name(u));
    } else if (b.buffer) {
      const now = b.buffer, last = sent.get(b), n = now.length;
      let other = !last || last.length !== n;
      for (let i = 0; !other && i < n; i++) other = last[i] !== now[i];
      if (open && other && last) open.push(`buffer ${b.name}`);
      if (other) sent.set(b, now.slice());
    }
    return send.call(this, b);
  };
  backend.updateBindings = function (...a) {
    if (open) open.push('textures');
    return remake.apply(this, a);
  };
  const mine = (r) => r[Object.getOwnPropertySymbols(r).find((s) => s.description === 'own refresh')];
  nodes.needsRefresh = function (r) {
    during = [];
    const type = short.call(this, r), changed = during;
    during = null;
    if (!c.on) return type;
    if (type === FULL) {
      c.full++;
      const d = mine(r), why = !d ? 'three.js' : !d.shader ? 'left to three.js' : 'first of its kind', k = `${why} | ${told(r)}`;
      c.who[k] = (c.who[k] || 0) + 1;
      return type;
    }
    const m = r.getMonitor(), theirs = type !== OWN && !(m.hasNode || m.hasAnimation || m.hasDynamicInstancing(r.object) || m.needsVelocity(renderer));
    if (theirs) c.theirs++;
    else if (type === OWN) {
      c.own++;
      const d = mine(r), k = `${d.odd ? 'its own, buffers too' : d.shader.pictures ? 'its own, textures too' : d.shader.rests ? 'its own' : 'its own, never at rest'} | ${told(r)} | ${[...new Set(changed)].join(', ')}`;
      c.who[k] = (c.who[k] || 0) + 1;
    } else c.none++;
    // (a shadow map can be drawn from in here: what its objects send is theirs)
    nodes.updateBefore(r);
    const list = (open = []);
    shares = type === SHARED;
    geometries.updateForRender(r);
    nodes.updateForRender(r);
    bindings.updateForRender(r);
    if (list.length) {
      const k = `${theirs ? 'plain' : type === OWN ? 'own' : 'none'} | ${told(r)} | ${[...new Set(list)].join(', ')}`;
      c.missed[k] = (c.missed[k] || 0) + 1;
    }
    open = null;
    shares = false;
    return type;
  };
  const tick = () => ((c.frames += c.on ? 1 : 0), requestAnimationFrame(tick));
  tick();
}

async function main() {
  const { chromium, executablePath } = require('./browser.cjs');
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on('console', (m) => m.type() === 'error' && !/api|net::|Failed to load/.test(m.text()) && errors.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript((s) => localStorage.setItem('touge-settings', JSON.stringify({ state: s, version: 1 })), {
    quality: process.env.QUALITY || 'ultra', resolutionScale: 1, timeOfDay: TODS[0], masterVolume: 0, sfxVolume: 0, musicVolume: 0, courseId: 'oboro-downhill', ...(process.env.SET ? JSON.parse(process.env.SET) : {}),
  });
  await page.goto(URL_ + QUERY);
  await page.waitForFunction(() => window.__game && window.__game.phase === 'attract', null, { timeout: 240000 });
  console.log('backend:', await page.evaluate(() => (window.__game.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2')), ' at work:', await page.evaluate(() => !!window.__game.renderer.ownRefresh?.on));
  await page.evaluate(install);
  let bad = 0, alone = 0;
  const read = async (label) => {
    const c = await page.evaluate(() => {
      const c = window.__refresh, copy = { ...c };
      Object.assign(c, { frames: 0, full: 0, own: 0, none: 0, theirs: 0, missed: {}, who: {} });
      return copy;
    });
    const f = Math.max(1, c.frames), per = (n) => (n / f).toFixed(1), missed = Object.entries(c.missed).sort((a, b) => b[1] - a[1]);
    console.log(`${label}: ${c.frames} frames; an object's refresh, per frame: ${per(c.full)} whole, ${per(c.own)} its own, ${per(c.none)} none (${per(c.theirs)} three.js' own); missed ${missed.length}`);
    for (const [k, n] of missed.slice(0, 12)) console.log(`   MISSED ${n}× ${k}`);
    if (WHO) for (const [k, n] of Object.entries(c.who).sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`   ${per(n)} ${k}`);
    bad += missed.length;
    alone += c.theirs;
  };
  const wait = (ms) => page.waitForTimeout(ms);
  for (const place of PLACES) {
    if (place === 'garage') {
      for (const [id, paint] of [['r34', 1], ['e231', 1], ['nsr250r', 0], ['type10', 0], ['roach', 1]]) {
        await page.evaluate(([v]) => window.__game.showGarage(v), [id]);
        await page.waitForFunction(() => !window.__game.garagePending, null, { timeout: 60000 }).catch(() => {});
        await wait(1500);
        if (paint) await page.evaluate(() => window.__game.setGarageColor('#a02030')).catch(() => {});
        await wait(SECONDS * 500);
        await read(`garage ${id}`);
      }
      continue;
    }
    await page.evaluate(async ([p, tod, car]) => {
      const g = window.__game, later = (ms) => new Promise((r) => setTimeout(r, ms));
      window.__refresh.on = false;
      await g.switchCourse(p);
      if (p === 'shinjuku') g.startRoam({ carId: car });
      else g.startRace({ mode: 'rival', carId: car, rivalLevel: 'legend', timeOfDay: tod });
      for (let i = 0; i < 600 && !['roam', 'countdown', 'racing'].includes(g.phase); i++) await later(200);
      window.__refresh.on = true;
    }, [place, TODS[0], CAR]);
    await page.keyboard.down('ArrowUp');
    for (const tod of TODS) {
      await page.evaluate((t) => window.__game.applyTimeOfDay(t), tod);
      await wait(SECONDS * 1000);
      await read(`${place} ${tod}`);
    }
    await page.keyboard.up('ArrowUp');
  }
  await browser.close();
  console.log(`\n${bad ? `${bad} kinds of values were missed` : 'nothing was missed'}; ${errors.length} errors on the page`);
  for (const e of errors.slice(0, 5)) console.log('  ', e);
  if (alone < 500) console.log(`(three.js left only ${alone} objects alone by itself: whether those keep the haze is not proved by this run; QUALITY=high does that)`);
  process.exitCode = bad || errors.length ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
