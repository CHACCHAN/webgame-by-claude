// Offline A/B of the two game builds, from city-look.cjs. See docs/SHINJUKU.md.
//   node tools/city/entrance-review.cjs <private directory> [--check] [--sheets] [--set=../docs/realism/views/<name>.review.json]
// Only game contact sheets leave the private directory. Optional reference pictures stay there.
// In a review set, e.g. "quality":"ultra","times":["dawn"]. The default is medium, night and dawn.
// Use "sameActors":true for unchanged paths. With "sameActors":"sheets", require identical
// tracked actors and matching car, walker and tile counts in the contact sheets only.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const arg = process.argv.find((a) => a.startsWith('--set='))?.slice(6);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const config = arg ? read(arg) : null;
const views = config ? read(path.resolve(path.dirname(arg), config.views)) : require('../../../docs/realism/views/entrances.json');
const names = config ? config.names : {
  ichiban: ['一番街', 'ichi'], ichiclose: ['一番街の電球', 'ichi'], ichiback: ['一番街の裏から', 'ichi'],
  sakura: ['さくら通り', 'sakura'], sakuback: ['さくら通りの裏から', 'sakura'],
  central: ['セントラルロード', 'central'], azuma: ['東通り', 'azn', 'higashi'],
  tower: ['通りの奥の高層棟', 'central', 'toho_Nacasa_7909'], cinema: ['映画館前', 'central', 'toho_Nacasa_7909'],
  over: ['靖国通りの上空'], ride: ['セントラルロードを北へ'], turn: ['一番街を南へ', 'ichi'],
  station: ['新宿駅の正面', 'east23'], east: ['駅名と出入口', 'east23'], canopy: ['庇の下', 'east23'],
  esquare: ['広場の上空', 'east23'], passage: ['地下への階段', 'east23'], plaza: ['広場から', 'east23'],
};
const title = config?.title ?? '新宿　駅から歌舞伎町へ', previous = config?.before ?? 'v3.9.0';
const hours = { night: '夜', dawn: '夜明け', rain: '雨' };
if (!process.argv[2]) throw Error('Pass the directory with before/ and after/ and the corresponding logs');
const root = path.resolve(process.argv[2]), html = path.join(root, 'review.html');
const sheets = process.argv.includes('--sheets'), check = sheets || process.argv.includes('--check');
const only = process.env.ONLY?.split(',') ?? Object.keys(names);
const presets = config?.times ?? ['night', 'dawn'];
const times = process.env.TOD?.split(',') ?? presets;
const detail = ['low', 'medium', 'high', 'ultra'].indexOf(config?.quality ?? 'medium');
const quality = ['低画質', '中画質', '高画質', '最高画質'][detail];
assert.ok(quality, 'Unknown quality');
assert.ok(Array.isArray(presets) && presets.length && presets.every(t => Object.hasOwn(hours, t)), 'Invalid review times');
assert.ok(times.every(t => Object.hasOwn(hours, t)) && new Set(times).size === times.length, 'Invalid times');
const rows = [];
const paired = config?.sameActors === 'sheets' ? new Set(Object.values(config.sheets ?? {}).flat()) : null;
if (paired) {
  const labels = new Set(presets.flatMap(t => Object.keys(names).map(id => t + '-' + id)));
  assert.ok(paired.size && [...paired].every(key => labels.has(key)), 'Missing or unknown contact sheet row');
}
assert.deepEqual(views.map(([label]) => label).sort(), Object.keys(names).sort());
if (sheets) {
  assert.ok(!process.env.ONLY, 'The full set is required for the sheets');
  assert.deepEqual(times, presets, 'All configured times are required for the sheets');
}

function index(side) {
  const found = new Map();
  for (const log of fs.readdirSync(root)) {
    if (!log.startsWith(side) || !log.endsWith('.log')) continue;
    let backend;
    for (const line of fs.readFileSync(path.join(root, log), 'utf8').split('\n')) {
      const start = /^the town stands after .* s (webgpu|webgl2)$/.exec(line);
      if (start) backend = start[1];
      const match = /^(night|dawn|rain) ([\w-]+) (\{.*\})$/.exec(line);
      if (!match) continue;
      const m = JSON.parse(match[3]);
      if (m.sha256) found.set(match[1] + '-' + match[2] + '-' + m.sha256, { ...m, backend });
    }
  }
  return (key) => {
    const file = path.join(root, side, key + '.jpg');
    const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const meta = found.get(key + '-' + digest);
    assert.ok(meta && !meta.errors && meta.near > 0 && meta.far > 0, 'Missing record, tile error or changed image at ' + file);
    return meta;
  };
}

// Use each view's own traffic clock and selected actors. Their IDs
// and kinds are stable across revisions that correct their paths.
// The stricter modes compare the full rounded records for each requested ID.
function actors(a, b, opt, key) {
  const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const ids = opt.watch ?? [], cars = opt.watchCars ?? [];
  const exact = paired ? paired.has(key) : config?.sameActors;
  if (paired && exact) {
    for (const field of ['cars', 'walkers', 'near', 'far']) assert.equal(a[field], b[field], key + ' ' + field);
  }
  assert.ok(!opt.framed || ids.length + cars.length, key + ' framed without IDs');
  for (const [wanted, field] of [[ids, 'watched'], [cars, 'watchedCars']]) {
    assert.ok(Array.isArray(wanted) && wanted.every(Number.isSafeInteger), key + ' ' + field);
    for (const id of wanted) {
      const label = key + ' ' + field + ' ' + id;
      const [left, right] = [a, b].map(m => {
        const matches = m[field]?.filter(v => v.id === id);
        assert.equal(matches?.length, 1, label);
        const actor = matches[0];
        assert.ok(point(actor.position) && point(actor.ndc), label + ' position');
        if (field === 'watchedCars') {
          assert.ok(actor.vehicle && Number.isFinite(actor.heading), label + ' vehicle');
          if (opt.framed) assert.ok(actor.ndc.every(n => Math.abs(n) <= 1), label + ' frame');
        } else if (opt.framed) {
          const [x, y, z] = actor.ndc;
          assert.ok(actor.drawn && actor.there > 0.5 && Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(z) <= 1, label + ' frame');
        }
        return actor;
      });
      if (field === 'watchedCars') assert.equal(left.vehicle, right.vehicle, label + ' kind');
      if (exact) assert.deepEqual(left, right, label);
    }
  }
}

const before = index('before'), after = index('after');
for (const label of only) {
  const [title, ...refs] = names[label], [, from, aim, opt] = views.find(([id]) => id === label);
  // city-look.cjs can restrict a camera to one time of day. Keep
  // every requested pair mandatory, including a lone night detail.
  if (opt.tod !== undefined) {
    assert.ok(Array.isArray(opt.tod) && opt.tod.length && opt.tod.every(t => Object.hasOwn(hours, t)), label + ' times');
    if (sheets) assert.ok(opt.tod.some(t => times.includes(t)), label + ' excluded by the review times');
  }
  for (const time of times) {
    if (opt.tod && !opt.tod.includes(time)) continue;
    assert.ok(/^[\w-]+$/.test(label) && refs.every((id) => /^[a-z0-9_-]+$/i.test(id)), 'Invalid view or reference name');
    const key = time + '-' + label, a = before(key), b = after(key);
    const clock = opt.clock ?? 1798099792;
    assert.ok(a.hour === time && a.detail === detail && a.fov === opt.fov, key + ' preset');
    assert.ok(Number.isFinite(clock) && a.clock === clock, key + ' clock');
    actors(a, b, opt, key);
    assert.deepEqual(a.size, [1280, 720], key);
    for (const m of [a, b]) {
      assert.ok(m.view.length === 16 && m.view.every(Number.isFinite), key);
      // Two old frames can agree yet both miss a camera that was moved.
      // Road shots may shift to the nearest clear point before aiming.
      const x = m.view[12], z = m.view[14], dx = aim[0] - x, dz = aim[2] - z;
      const dist = Math.hypot(dx, dz), yaw = Math.hypot(m.view[8], m.view[10]);
      assert.ok(Math.hypot(x - from[0], z - from[2]) <= (opt.on ? 60 : 0.005), key + ' origin');
      assert.ok(-(dx * m.view[8] + dz * m.view[10]) > 0.999999 * dist * yaw, key + ' direction');
      assert.deepEqual(m.streetErrors, [], key + ' traffic');
      assert.ok(m.cars > 0 && m.walkers > 0, key + ' empty streets');
    }
    assert.ok(a.backend, key + ' missing renderer in capture log');
    for (const field of ['hour', 'detail', 'size', 'at', 'view', 'fov', 'clock', 'backend'])
      assert.deepEqual(a[field], b[field], key + ' ' + field);
    rows.push({
      key, title, label, time, hour: hours[time], fov: a.fov, at: a.at, quality,
      second: opt.clock,
      renderer: a.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2',
      refs: refs.map((id) => id + '.jpg').filter((f) => fs.existsSync(path.join(root, f))),
    });
  }
}
assert.ok(rows.length, 'No cameras at the requested times');
const template = fs.readFileSync(path.join(__dirname, 'entrance-review.html'), 'utf8');
fs.writeFileSync(html, template.replace('<!--manifest-->', () => JSON.stringify({ title, previous, rows }).replaceAll('<', '\\u003c')));
console.log(html, rows.length, 'matched pairs');

async function verify() {
  const { chromium } = require('../browser.cjs');
  const browser = await chromium.launch({ executablePath: chromium.executablePath(), headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => errors.push([r.url(), r.failure()?.errorText]));
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: width > 400 ? 900 : 844 });
      await page.goto(pathToFileURL(html).href);
      const count = await page.evaluate(async (rows) => {
        const find = (id) => document.getElementById(id);
        const check = (ok) => { if (!ok) throw Error('Registration or layout failure at ' + find('place').value); };
        const change = (select, value) => {
          select.value = value;
          select.dispatchEvent(new Event('change'));
        };
        // A place change also loads the current hour. Let it finish before
        // asking for the next hour or Chromium cancels two requests.
        const settle = () => Promise.all([find('before').decode(), find('after').decode()]);
        const references = new Set();
        await settle();
        for (const row of rows) {
          if (find('place').value !== row.label) {
            change(find('place'), row.label);
            await settle();
          }
          for (const button of document.querySelectorAll('#times button:not(#zoom)')) {
            const available = rows.some(r => r.label === row.label && r.time === button.id);
            check(button.disabled === !available);
          }
          if (find(row.time).getAttribute('aria-pressed') !== 'true') find(row.time).click();
          for (const side of ['before', 'after']) {
            const img = find(side);
            await img.decode();
            check(img.src.endsWith('/' + side + '/' + row.key + '.jpg'));
            check(img.naturalWidth === 1280 && img.naturalHeight === 720);
          }
          check(find('renderer').textContent === row.renderer);
          check(find('quality').textContent === row.quality);
          if (row.second !== undefined) check(find('info').textContent.includes(String(row.second)));
          const links = [...find('refs').querySelectorAll('a')];
          check(links.length === row.refs.length);
          for (const [i, link] of links.entries()) {
            check(link.getAttribute('href') === row.refs[i]);
            if (references.has(link.href)) continue;
            const ref = new Image();
            ref.src = link.href;
            await ref.decode();
            references.add(link.href);
          }
          check(document.documentElement.scrollWidth <= innerWidth);
          check(find('before').width === find('after').width);
        }
        for (const [value, hide] of [[0, 100], [50, 50], [100, 0]]) {
          find('split').value = value;
          find('split').dispatchEvent(new Event('input'));
          check(find('before').style.clipPath.includes(hide + '%'));
        }
        find('zoom').click();
        check(find('frame').scrollWidth >= 1280 && document.documentElement.scrollWidth <= innerWidth);
        find('zoom').click();
        return { pairs: rows.length, references: references.size };
      }, rows);
      console.log(width, count, 'PC/mobile comparisons checked');
      await page.reload();
      await page.locator('#after').evaluate((img) => img.decode());
      await page.screenshot({ path: path.join(root, 'review-' + width + '.png'), fullPage: true });
    }
    assert.deepEqual(errors, []);
    if (!sheets) return;
    const out = path.resolve(__dirname, '../../../docs/visuals/city');
    for (const [name, ids] of Object.entries(config ? config.sheets : {
      entrances: ['night-ichiban', 'night-sakura', 'night-central', 'dawn-azuma', 'dawn-ichiclose'],
      'central-road': ['night-tower', 'dawn-tower', 'night-cinema', 'dawn-ride'],
      'east-station': ['dawn-station', 'night-east', 'dawn-passage', 'night-esquare'],
    })) {
      assert.ok(/^[a-z0-9_-]+$/i.test(name) && ids?.length && ids.every((key) => rows.some((r) => r.key === key)), 'Invalid contact sheet ' + name);
      const w = 848, h = w * 9 / 16, head = 44;
      await page.setViewportSize({ width: 2 * w, height: Math.ceil((head + h) * ids.length) });
      // Have Chromium draw the game's frames at file: URLs. Reference images never enter the sheet.
      await page.evaluate(async ({ rows, ids, w, h, head, previous }) => {
        const c = document.createElement('canvas');
        c.width = 2 * w;
        c.height = Math.ceil((head + h) * ids.length);
        const g = c.getContext('2d');
        g.fillStyle = '#10171f';
        g.fillRect(0, 0, c.width, c.height);
        g.font = 'bold 20px sans-serif';
        g.imageSmoothingQuality = 'high';
        for (const [n, id] of ids.entries()) {
          const row = rows.find(({ key }) => key === id), top = Math.round(n * (h + head));
          for (const [i, side] of ['before', 'after'].entries()) {
            const img = new Image();
            img.src = side + '/' + id + '.jpg';
            await img.decode();
            g.fillStyle = i ? '#baf3e1' : '#c1cbd6';
            g.fillText((i ? 'AFTER' : previous) + '   /   ' + row.label.toUpperCase() + '    ·    ' + row.time, i * w + 18, top + 29);
            g.drawImage(img, i * w, top + head, w, Math.round(h));
          }
        }
        document.body.replaceChildren(c);
        document.body.style = 'margin:0;padding:0;max-width:none;display:block';
      }, { rows, ids, w, h, head, previous });
      await page.locator('canvas').screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 93 });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
if (check) verify().catch((e) => { console.error(e); process.exitCode = 1; });
