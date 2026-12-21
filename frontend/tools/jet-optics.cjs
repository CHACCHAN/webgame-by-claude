// JETS=1 node tools/optics.cjs [pictures]. Compare an axial sight line
// through the exhaust and isolate each kind of return on the pavement.
const sharp = require('sharp');
const path = require('node:path');

async function frame({ view, power, control }) {
  const g = window.__game, { root, jet } = g.player.visual.rig;
  const nozzles = jet.nozzles;
  const { pos, radius } = nozzles[0];
  const at = (x, y, z) => root.localToWorld(pos.clone().set(x * radius, pos.y + y * radius, pos.z + z * radius));
  const axial = view === 'axial', side = view === 'side';
  const x = pos.x / radius;
  g.spy = axial ? { from: at(x, 0, -13), at: at(x, 0, 0) } : side ?
    { from: at(10, 0.8, -4.5), at: at(0, 0, -4.5) } :
    { from: at(0, 2.4, -14), at: at(0, -1.1, 0) };
  window.__resumeOptics.call(g, 1 / 60);
  // Freeze the simulation. Every pair has the same flame phase, camera
  // and high-frequency detail. The controls suppress only one return.
  const fuel = (n) => {
    for (const { flame, pos } of nozzles) {
      flame.ab = n === 2 ? 1 : 0;
      flame.mil = n === 1 ? 1 : 0;
      flame.time = pos.x > 0 ? 0.75 : 0.54;
    }
  };
  fuel(control && view === 'pavement' ? 0 : power);
  g.updateBeams(0);
  fuel(control && view === 'film' ? 0 : power);
  g.updateFilm();
  fuel(power);
  const images = g.wetImages;
  for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  return images.tails - images.lamps;
}

module.exports = async function jetOptics(page, id, dest, quality) {
  await page.evaluate(carId => {
    const g = window.__game;
    if (g.timeOfDay !== 'night') g.applyTimeOfDay('night');
    g.startRace({ mode: 'time_attack', carId });
    g.countdownT = 0.01;
  }, id);
  await page.waitForFunction(c => window.__game.phase === 'racing' && window.__game.player?.sim.spec.id === c, id, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game, r = g.player;
    window.__resumeOptics = g.update;
    window.__grain = g.lens.grain.value;
    g.update = () => {};
    g.lens.grain.value = 0;
    g.setPaused(false);
    r.sim.resetOnTrack(1989);
    r.proj.index = -1;
    g.chase.reset();
    for (let i = 0; i < 60; i++) window.__resumeOptics.call(g, 1 / 60);
    g.setPaused(true);
    const { jet } = r.visual.rig;
    if (jet?.nozzles.length !== 2 || !r.visual.rig.fromModel) throw Error('Jet did not load');
  });
  const read = async (view, power, control = false) => {
    const tails = await page.evaluate(frame, { view, power, control });
    const file = dest && path.join(dest, [id, view, control ? 'control' : power].join('-') + '.png');
    const png = await page.screenshot({ path: file, type: 'png' });
    return { tails, ...await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }) };
  };
  try {
    const axis = [];
    for (let n = 0; n <= 2; n++) {
      const { data, info: { width, height } } = await read('axial', n);
      let sum = 0, count = 0;
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
        sum += data[3 * ((Math.floor(height / 2) + y) * width + Math.floor(width / 2) + x)];
        count++;
      }
      axis.push(Math.round(sum / count));
    }
    console.log(id, 'axial red channel', axis);
    if (axis[1] - axis[0] < 10 || axis[2] - axis[1] < 60) throw Error(id + ' exhaust dark on axis');
    const before = await read('side', 0), after = await read('side', 2);
    const { width, height } = after.info;
    let source = 0, tip = 0;
    for (let j = Math.floor(height * 0.45); j < height * 0.55; j++) {
      for (let i = 0; i < width; i++) {
        const k = (width * j + i) * 3;
        const delta = Math.max(0, after.data[k] - before.data[k]);
        if (i < width / 2) source += delta;
        else tip += delta;
      }
    }
    console.log(id, 'side red channel', source, tip);
    if (source <= 1.5 * tip || source < width * height) throw Error(id + ' emission strongest at wrong end');
    for (const view of quality === 'low' ? ['pavement'] : ['pavement', 'film']) {
      if (view === 'film') await page.evaluate(() => window.__game.applyTimeOfDay('rain'));
      const a = await read(view, 2, true), b = await read(view, 2);
      let brighter = 0, darker = 0;
      for (let k = 3 * width * Math.floor(height * 0.55); k < b.data.length; k += 3) {
        const d = b.data[k] - a.data[k];
        if (d > 12) brighter++;
        if (d < -12) darker++;
      }
      console.log(id, view, { brighter, darker, added: b.tails - a.tails });
      if (view === 'film' && b.tails - a.tails !== 2) throw Error(id + ' exhaust missing in wet road');
      if (brighter < 2 * darker + 0.00005 * width * height) throw Error(id + ' dark ' + view);
    }
  } finally {
    await page.evaluate(() => {
      const g = window.__game;
      g.spy = null;
      g.lens.grain.value = window.__grain;
      g.update = window.__resumeOptics;
      g.setPaused(false);
    });
  }
};
