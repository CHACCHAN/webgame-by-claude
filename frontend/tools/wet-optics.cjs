// Paired frames with the white reverse lenses lit in BOTH. Remove only their contribution to the film emitter
// list in the control, leaving any bloom, screen-space reflections and red brake/tail lights undisturbed.
const sharp = require('sharp');
const path = require('node:path');

async function frame({ control, dark }) {
  const g = window.__game, car = g.player.visual;
  const switchValue = car.rearLights.x;
  const street = g.wetRoad.lamps;
  // Leave the street lighting in the scene. Empty only the list of
  // street reflections so that the first loop never runs.
  if (dark) g.wetRoad.lamps = 0;
  if (control) car.rearLights.x = 0;
  try { g.updateFilm(); } finally {
    car.rearLights.x = switchValue;
    g.wetRoad.lamps = street;
  }
  const images = g.wetImages;
  for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame);
  if (dark && images.lamps !== 0) throw new Error('Street reflection loop did not empty');
  return images.tails - images.lamps;
}

module.exports = async function wetOptics(page, id, dest) {
  await page.evaluate(carId => {
    const g = window.__game;
    if (g.timeOfDay !== 'rain') g.applyTimeOfDay('rain');
    g.spy = null;
    g.startRace({ mode: 'time_attack', carId });
    g.countdownT = 0.01;
  }, id);
  await page.waitForFunction(carId => window.__game.phase === 'racing' && window.__game.player?.sim.spec.id === carId, id, { timeout: 180000 });
  const sockets = await page.evaluate(() => {
    const g = window.__game;
    const r = g.player;
    window.__resumeOptics = g.update;
    window.__grain = g.lens.grain.value;
    g.update = () => {};
    g.lens.grain.value = 0;
    g.setPaused(false);
    r.sim.resetOnTrack(g.track.startS, -1);
    r.proj.index = -1;
    g.chase.mode = 'chase';
    g.chase.reset();
    for (let i = 0; i < 85; i++) window.__resumeOptics.call(g, 1 / 60);
    g.setPaused(true);
    // A stationary chase camera crops the road just behind a long vehicle. Set the same viewing
    // geometry from the rear bumper on every model, leaving room for the specular image.
    const body = r.visual.rig.root, V = g.camera.position.constructor;
    const rear = -r.sim.spec.size.length * 0.5;
    body.updateWorldMatrix(true, false);
    g.spy = {
      from: body.localToWorld(new V(0, 2.46, rear - 6.4)),
      at: body.localToWorld(new V(0, 0.38, rear)),
    };
    r.sim.gear = -1;
    window.__resumeOptics.call(g, 1 / 60);
    if (!r.visual.rearLights.x) throw new Error('Reverse lights missing with reverse gear engaged');
    return r.visual.reverseLamps.length;
  });
  const read = async (control, dark) => {
    const tails = await page.evaluate(frame, { control, dark });
    const file = dest && path.join(dest, id + (dark ? '-isolated' : '') + (control ? '-wet-control.png' : '-wet.png'));
    const png = await page.screenshot({ path: file, type: 'png' });
    return { tails, ...await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }) };
  };
  try {
    for (const dark of [false, true]) {
      const a = await read(true, dark);
      const b = await read(false, dark);
      compare(id, sockets, dark, a, b);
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

function compare(id, sockets, dark, a, b) {
  const { width, height } = a.info;
  let brighter = 0, darker = 0, peak = 0, x = 0, y = 0;
  for (let j = Math.floor(height * 0.55); j < height; j++) for (let i = 0; i < width; i++) {
    const k = (width * j + i) * 3;
    const lift = Math.min(b.data[k] - a.data[k], b.data[k + 1] - a.data[k + 1], b.data[k + 2] - a.data[k + 2]);
    if (lift >= 12) {
      brighter++;
      x += i;
      y += j;
    }
    if (lift <= -12) darker++;
    peak = Math.max(peak, lift);
  }
  console.log(id, 'wet road', { dark, sockets, added: b.tails - a.tails, brighter, darker, peak,
    centre: brighter ? [+(x / brighter / width).toFixed(3), +(y / brighter / height).toFixed(3)] : null });
  if (b.tails - a.tails !== sockets) throw new Error(id + ' did not submit the reverse lenses to the wet road');
  if (sockets && brighter < width * height * 0.00002 + 2 * darker) throw new Error(id + ' reverse light missing in wet road');
  if (!sockets && brighter > 10) throw new Error(id + ' unexpected reverse light in wet road');
}
