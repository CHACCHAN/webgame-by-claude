// Keep each world loaded until all its times and places have been measured.
function plan(env, town) {
  const hours = (env.TOD || 'night').split(',');
  if (hours.some((t) => !['night', 'rain', 'dawn'].includes(t))) throw Error('TOD must list night, rain or dawn');
  const courses = env.COURSES ? JSON.parse(env.COURSES) : town ? [] : [[env.COURSE || 'oboro-downhill', (env.AT || '200,900,1800').split(',').map(Number)]];
  const many = hours.length > 1 || !!env.COURSES;
  const places = [];
  if (town) {
    const labels = env.ONLY?.split(',');
    if (labels) for (const name of labels) if (!town.some(([label]) => label === name)) throw Error('Unknown town view ' + name);
    for (const tod of hours) for (const [name, from, at, opt = {}] of town) {
      if ((labels && !labels.includes(name)) || (opt.tod && !opt.tod.includes(tod))) continue;
      places.push({ course: 'shinjuku', tod, label: many ? name + ' ' + tod : name, from, at, opt });
    }
  }
  for (const [course, distances] of courses) {
    if (!course || course === 'shinjuku' || !Array.isArray(distances) || !distances.length || !distances.every(Number.isFinite)) {
      throw Error('Expected course id and distances in metres. Use VIEWS for Shinjuku');
    }
    for (const tod of hours) for (const from of distances) {
      places.push({ course, tod, label: many ? [course, from, tod].join(' ') : 's ' + from, from });
    }
  }
  if (!places.length) throw Error('No places to measure');
  return places;
}

/** Per pass the low decile of the frames drawing it, weighted by its frequency.
 * The CPU samples include every round, even ones in which a pass did not run. */
function summary(rounds) {
  const lists = {}, script = [];
  for (const x of rounds) {
    for (const [l, v] of Object.entries(x.each)) (lists[l] ??= []).push(...v);
    script.push(...x.script);
  }
  const most = Math.max(0, ...Object.values(lists).map((v) => v.length));
  if (!most || !script.length) throw Error('Missing GPU or frame timing samples');
  const passes = {};
  for (const [name, v] of Object.entries(lists)) {
    if (!v.length) continue;
    v.sort((a, b) => a - b);
    passes[name] = (v[Math.floor(v.length / 10)] * v.length) / most;
  }
  script.sort((a, b) => a - b);
  const gpu = Object.values(passes).reduce((a, v) => a + v, 0);
  if (!Number.isFinite(gpu) || gpu <= 0) throw Error('Invalid GPU timings');
  return { gpu, script: [0.1, 0.5, 0.9].map((q) => script[Math.floor(script.length * q)]), passes };
}

module.exports = { plan, summary };
