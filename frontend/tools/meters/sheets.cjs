// The sheets of docs/visuals, out of the pictures tools/meters.cjs takes (SHEETS=<folder>): meters-<group>.jpg with every
// vehicle of a group, the instruments' corner by night and by day, and meters-touch.jpg with a phone's whole screen for
// every form of the touch controls.
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

/** a little of the picture round the instruments (px) */
const MARGIN = 26;
/** no sheet is wider than this (px) or larger than this (bytes) */
const WIDEST = 1600, LARGEST = 700_000;
/** a vehicle for every form the touch controls take, and the stage it is shown in */
const TOUCH = { hayate: 'top', r34: 'mt', ninjah2: 'mt', e233: 'top', keikyu1000: 'brake', e5: 'top', l0: 'top', type10: 'top', m1a2: 'brake', f15j: 'top', su47: 'top', roach: 'top' };

const label = (text) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="20"><text x="5" y="14" font-family="monospace" font-size="12" fill="#ff0" stroke="#000" stroke-width="3" paint-order="stroke">${text}</text></svg>`);

/** The size a corner needs for all the pictures (`shots`: { file, box: [x, y, w, h] of the cluster in the frame }). */
const cornerOf = (shots) => [2, 3].map((k) => Math.max(...shots.map((s) => Math.ceil(s.box[k]))) + 2 * MARGIN);

/** The instruments' corner out of a whole frame, `w` × `h`. */
async function corner({ file, box }, w, h) {
  const img = sharp(file), { width: W, height: H } = await img.metadata();
  const left = Math.max(0, Math.min(W - w, Math.round(box[0] - MARGIN))), top = Math.max(0, Math.min(H - h, Math.round(box[1] + box[3] + MARGIN - h)));
  return img.extract({ left, top, width: w, height: h }).toBuffer();
}

/** Pictures laid side by side: `tiles` = { input, text, x, y, over } (px; the text stands in the picture, or `over` it). */
const lay = (width, height, tiles) =>
  sharp({ create: { width, height, channels: 3, background: '#000' } })
    .composite(tiles.flatMap(({ input, text, x, y, over = 0 }) => [{ input, left: x, top: y }, { input: label(text), left: x, top: y - over }]))
    .png({ compressionLevel: 1 })
    .toBuffer();

async function write(whole, file) {
  const { width } = await sharp(whole).metadata();
  for (let scale = Math.min(1, WIDEST / width); ; scale *= 0.9)
    for (const quality of [82, 78, 74]) {
      const out = await sharp(whole).resize(Math.round(width * scale)).jpeg({ quality, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      if (out.data.length > LARGEST) continue;
      fs.writeFileSync(file, out.data);
      return console.log(`${file}: ${out.info.width} × ${out.info.height}, ${Math.round(out.data.length / 1000)} kB, quality ${quality}`);
    }
}

/**
 * One group: `rows` = [{ id, shots: { '<tod> <stage>': shot } }]. A vehicle's pictures stand in one row, those of a wide
 * board two by two.
 */
async function groupSheet(name, rows, dir) {
  const [w, h] = cornerOf(rows.flatMap((r) => Object.values(r.shots))), gap = 4, between = 12;
  const most = Math.max(...rows.map((r) => Object.keys(r.shots).length)), across = most * w <= 1.25 * WIDEST ? most : 2;
  const tiles = [];
  let y = 0;
  for (const { id, shots } of rows) {
    // (the night's first, in whatever order they were taken)
    const each = Object.entries(shots).sort(([a], [b]) => +b.startsWith('night') - +a.startsWith('night'));
    for (const [i, [stage, shot]] of each.entries()) tiles.push({ input: await corner(shot, w, h), text: `${id} / ${stage}`, x: (i % across) * (w + gap), y: y + Math.floor(i / across) * (h + gap) });
    y += Math.ceil(each.length / across) * (h + gap) - gap + between;
  }
  await write(await lay(across * (w + gap) - gap, y - between, tiles), path.join(dir, `meters-${name}.jpg`));
}

/** The touch controls, two screens beside each other (`rows` as above, of a phone). */
async function touchSheet(rows, dir, w = 844, h = 390) {
  const tiles = [], over = 20;
  for (const [id, stage] of Object.entries(TOUCH))
    for (const [key, shot] of Object.entries(rows.find((r) => r.id === id)?.shots ?? {}))
      if (key.endsWith(` ${stage}`)) tiles.push({ input: await sharp(shot.file).resize(w, h).toBuffer(), text: id, x: (tiles.length % 2) * (w + 6), y: Math.floor(tiles.length / 2) * (h + over) + over, over });
  if (tiles.length) await write(await lay(2 * w + 6, Math.ceil(tiles.length / 2) * (h + over), tiles), path.join(dir, 'meters-touch.jpg'));
}

module.exports = { corner, cornerOf, groupSheet, label, touchSheet };
