// The drawing kit of the town's signs (runs in the browser: `../signs.cjs` puts it on the page before the sheets).
// A sheet is 2048 × 2048; a cell of it is one sign, drawn as its film or paint is: flat colour and lettering, nothing of
// the light behind it, of frames, dirt or age (those come from the game: `src/game/city/boardLook.ts`).
/* global document */
window.KIT = (S = 2048) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#222', g.fillRect(0, 0, S, S);
  const F = {
    kaku: '900 100px "Zen Kaku Gothic New"', kakub: '700 100px "Zen Kaku Gothic New"', mincho: '800 100px "Shippori Mincho"', dela: '400 100px "Dela Gothic One"', reggae: '400 100px "Reggae One"', potta: '400 100px "Potta One"',
    yusei: '400 100px "Yusei Magic"', decol: '700 100px "Kaisei Decol"', brush: '400 100px "Yuji Syuku"', pop: '400 100px "Mochiy Pop One"', antique: '400 100px "Zen Antique"', round: '800 100px "M PLUS Rounded 1c"', rock: '400 100px "RocknRoll One"',
    // what most real ones are set in: heavy and middle gothics, a heavy mincho, a signwriter's brush, figures and Latin letters
    ud: '700 100px "BIZ UDPGothic"', udr: '400 100px "BIZ UDPGothic"', goth: '900 100px "Noto Sans JP"', gothm: '500 100px "Noto Sans JP"', serif: '900 100px "Noto Serif JP"', serifm: '600 100px "Noto Serif JP"', boku: '400 100px "Yuji Boku"', maru: '700 100px "Zen Maru Gothic"',
    tokumin: '800 100px "Kaisei Tokumin"', dot: '400 100px "DotGothic16"', latin: '600 100px "Oswald"', latinl: '400 100px "Oswald"', slim: '600 100px "Barlow Condensed"',
  };
  const rnd = (() => { let s = 7; return () => ((s = (s * 48271) % 2147483647) / 2147483647); })();
  const out = [];
  /**
   * Text set to fill a box, in one line or upright. `stretch`: how far it may be drawn wide or tall to do so (signs are
   * set condensed far more often than wide: that way it may go twice as far); `line`, `thick`: an outline; `glow`; `hollow`: only the outline
   */
  const text = (t, x, y, w, h, font, fill, { line, thick = 0, glow, blur = 14, upright = false, stretch = 1.25, align = 'center', hollow = false, tilt = 0 } = {}) => {
    g.save();
    g.font = F[font];
    g.textBaseline = 'alphabetic', g.textAlign = 'left', g.lineJoin = 'round';
    const paint = (str, bx, by, bw, bh) => {
      const m = g.measureText(str), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      let sx = bw / tw, sy = bh / th;
      if (sx > sy * stretch) sx = sy * stretch;
      if (sy > sx * (1 + (stretch - 1) * 2)) sy = sx * (1 + (stretch - 1) * 2);
      const ox = align === 'left' ? bx : align === 'right' ? bx + bw - tw * sx : bx + (bw - tw * sx) / 2;
      g.save();
      g.translate(ox + m.actualBoundingBoxLeft * sx, by + (bh - th * sy) / 2 + m.actualBoundingBoxAscent * sy);
      if (tilt) g.transform(1, 0, -tilt, 1, 0, 0);
      g.scale(sx, sy);
      if (glow) (g.shadowColor = glow), (g.shadowBlur = blur);
      if (line) (g.strokeStyle = line), (g.lineWidth = thick / Math.min(sx, sy)), g.strokeText(str, 0, 0);
      g.fillStyle = fill;
      if (!hollow) g.fillText(str, 0, 0);
      if (glow && !hollow) g.fillText(str, 0, 0);
      g.restore();
    };
    if (upright) {
      // (a long vowel's bar stands upright in vertical writing)
      const cs = [...t], step = h / cs.length;
      cs.forEach((c, i) => {
        if (c === 'ー' || c === '〜') {
          g.save(), g.translate(x + w / 2, y + step * (i + 0.5)), g.rotate(Math.PI / 2), g.scale(1, -1);
          paint(c, -step * 0.36, -w * 0.08, step * 0.72, w * 0.16), g.restore();
        } else {
          const small = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(c), k = c === '・' ? 0.2 : small ? 0.66 : 0.9, W = w * k, e = Math.min(W, step * k * 1.25), hh = Math.min(step * k, W * 1.3);
          paint(c, x + (w - e) / 2 + (small ? e * 0.12 : 0), y + step * i + (step - hh) / 2, e, hh);
        }
      });
    } else paint(t, x, y, w, h);
    g.restore();
  };
  const fill = (c, x, y, w, h) => ((g.fillStyle = c), g.fillRect(x, y, w, h));
  const disc = (x, y, r, c) => ((g.fillStyle = c), g.beginPath(), g.arc(x, y, r, 0, 7), g.fill());
  const poly = (pts, c) => ((g.fillStyle = c), g.beginPath(), pts.forEach(([x, y]) => g.lineTo(x, y)), g.fill());
  const box = (x, y, w, h, c, thick) => ((g.strokeStyle = c), (g.lineWidth = thick), g.strokeRect(x, y, w, h));
  const round = (x, y, w, h, r, c) => ((g.fillStyle = c), g.beginPath(), g.roundRect(x, y, w, h, r), g.fill());
  const down = (w, h, ...stops) => { const q = g.createLinearGradient(0, 0, 0, h); stops.forEach((c, i) => q.addColorStop(i / (stops.length - 1), c)); g.fillStyle = q, g.fillRect(0, 0, w, h); };
  /** an arrow to the right (or left) `s` px high */
  const arrow = (x, y, w, s, c, left) => { const k = left ? -1 : 1, a = left ? x + w : x; poly([[a, y - s * 0.17], [a + k * (w - s * 0.55), y - s * 0.17], [a + k * (w - s * 0.55), y - s / 2], [a + k * w, y], [a + k * (w - s * 0.55), y + s / 2], [a + k * (w - s * 0.55), y + s * 0.17], [a, y + s * 0.17]], c); };
  /** boards of wood along a sign */
  const wood = (w, h, a, b) => { down(w, h, a, b); for (let k = 0; k < 70; k++) fill(`rgba(${rnd() < 0.5 ? '24,12,4' : '150,100,60'},${0.03 + rnd() * 0.1})`, 0, rnd() * h, w, 1 + rnd() * 2); };
  /** a painter's seal */
  const seal = (x, y, s, t) => { round(x, y, s, s, 3, '#b3201a'), text(t, x + s * 0.14, y + s * 0.1, s * 0.72, s * 0.8, 'boku', '#fbeee0', { upright: [...t].length > 1, stretch: 1.6 }); };

  /** one cell: clipped, its mean colour noted. `spec`: name, lit (0: no light of its own), make (how it is built: `MAKE` in signs.ts), floor, ground (its colour, where the colourings go by it) */
  const cell = (region, i, x, y, w, h, spec, body) => {
    g.save();
    g.beginPath(), g.rect(x, y, w, h), g.clip();
    g.translate(x, y);
    fill(spec.bg ?? '#fff', 0, 0, w, h);
    body(w, h);
    g.restore();
    const d = g.getImageData(x, y, w, h).data, lin = (v) => (v <= 10 ? v / 3294 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
    let r = 0, gr = 0, b = 0;
    for (let k = 0; k < d.length; k += 4) (r += lin(d[k])), (gr += lin(d[k + 1])), (b += lin(d[k + 2]));
    const n = d.length / 4, f = (v) => +(v / n).toFixed(3);
    out.push({ r: region, i, name: spec.name, mean: [f(r), f(gr), f(b)], lit: spec.lit ?? 1, ...(spec.make ? { make: spec.make } : {}), ...(spec.floor ? { floor: spec.floor } : {}), ...(spec.ground ? { ground: spec.ground } : {}) });
  };
  /** the picture, whole and at half its size */
  const done = () => {
    const small = document.createElement('canvas');
    small.width = small.height = S / 2;
    const s = small.getContext('2d');
    s.imageSmoothingQuality = 'high', s.drawImage(canvas, 0, 0, S / 2, S / 2);
    return { cells: out, big: canvas.toDataURL('image/webp', 0.92), small: small.toDataURL('image/webp', 0.9) };
  };
  return { S, canvas, g, rnd, text, fill, disc, poly, box, round, down, arrow, wood, seal, cell, done };
};
window.SHEETS = {};
