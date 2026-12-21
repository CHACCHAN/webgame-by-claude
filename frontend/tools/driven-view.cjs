// Runs in the browser, once per course. Hold from the first racing frame and drive a single uninterrupted
// lap. Between viewpoints skip presentation, never simulation. The last quarter second is drawn in full
// to exercise temporal history, moving shadows, spray and wheel poses. Each screenshot sees a moving frame.
module.exports = function drivenView() {
  const g = window.__game;
  const renderer = g.renderer;
  const loop = renderer.getAnimationLoop();
  renderer.setAnimationLoop(null);
  const update = Object.getPrototypeOf(g).update.bind(g);
  g.update = () => {};
  g.setPaused(false);
  g.autoDrive = true;
  let ticks = 0, seed = 2001;
  const rng = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const step = () => {
    if (++ticks > 60 * 600) throw new Error('AI did not reach the next viewpoint within ten minutes');
    const random = Math.random;
    Math.random = rng;
    try { update(1 / 60); } finally { Math.random = random; }
  };

  window.__driveTo = async (s) => {
    const r = g.player, car = r.sim;
    if (s > g.track.finishS) throw new Error('Viewpoint beyond the finish');
    while (s - r.proj.s > Math.max(6, car.speed * 0.30) && !r.finished) {
      step();
      // Let the browser service worker messages, image decoding and page events on long straights.
      if (ticks % 180 === 0) await new Promise(requestAnimationFrame);
    }
    if (r.finished && r.proj.s < s) throw new Error('AI stopped short of the viewpoint');
    return new Promise((resolve, reject) => {
      renderer.setAnimationLoop((ms) => {
        try {
          if (r.proj.s < s && !r.finished) step();
          loop(ms);
          if (r.proj.s < s && !r.finished) return;
          renderer.setAnimationLoop(null);
          const ride = car.ride?.current;
          const mm = x => Math.round(x * 1000);
          resolve({
            frame: ticks, station: +r.proj.s.toFixed(2), lateral: +r.proj.lateral.toFixed(2),
            kmh: +(car.speed * 3.6).toFixed(1), gear: car.gear,
            wheelsDown: car.wheels.map(w => Number(w.grounded)).join(''),
            skid: car.wheels.map(w => +w.skid.toFixed(3)),
            ...(ride && { travelMM: ride.travel.map(mm), rollDeg: +(ride.roll * 180 / Math.PI).toFixed(2), pitchDeg: +(ride.pitch * 180 / Math.PI).toFixed(2) }),
          });
        } catch (e) {
          renderer.setAnimationLoop(null);
          reject(e);
        }
      });
    });
  };
};
