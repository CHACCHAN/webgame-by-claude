// A set of original prints for 新宿大ガード. The palette, the skyline
// and the hills vary across the frames. Each colour meets the next at
// a shared edge, all in one plane in the street mesh. No overlay texture.
import { hash, paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

type Page = (u: number, y: number) => V3;
const inks = [
  ['#faf0d8', '#e84333', '#ffad28', '#268782', '#173962'],
  ['#193864', '#fdf1c9', '#e35774', '#28a9bc', '#23254d'],
  ['#72cdda', '#ffe976', '#f48760', '#23799b', '#31345c'],
  ['#f9ba70', '#e23a61', '#fff7dc', '#785283', '#322851'],
  ['#ffcbd8', '#b92553', '#ffd04e', '#2aaf8a', '#175a62'],
  ['#3855ab', '#fff8db', '#f47b26', '#53c2a7', '#192958'],
  ['#fae16f', '#fdf7dd', '#e65143', '#574f9c', '#1c3658'],
].map((swatch) => swatch.map((s) => paint(s, STUFF.paint)));

// A sun, a pinwheel or a flower, in the square-ended field above a town.
// Cast rays to points on the four sides in order, including the corners.
function roundel(o: Solids, at: Page, id: number, [sky, light, petal, edge]: Paint[]) {
  const kind = id % 3, cx = 0.33 + 0.34 * hash(id, 20), cy = 1.32;
  const count = 24, rim: V3[] = [], mid: V3[] = [], inner: V3[] = [];
  const centre = at(cx, cy);
  for (let j = 0; j < count; j++) {
    const a = j / 6, x = Math.min(1, Math.max(0, a < 2 ? a : 3 - a));
    const y = 1 + 0.64 * Math.min(1, Math.max(0, a < 3 ? a - 1 : 4 - a));
    const d = Math.hypot(x - cx, y - cy);
    const p = (r: number) => at(cx + r * (x - cx) / d, cy + r * (y - cy) / d);
    rim.push(at(x, y));
    mid.push(p(kind === 1 && j % 2 === 1 ? 0.13 : 0.27));
    inner.push(p(kind === 0 ? 0.236 : 0.092));
  }
  for (let j = 0; j < count; j++) {
    const k = (j + 1) % count;
    o.tri(centre, inner[j], inner[k], light);
    o.quad(inner[j], mid[j], mid[k], inner[k], kind === 0 ? petal : j % 2 ? petal : edge);
    o.quad(mid[j], rim[j], rim[k], mid[k], kind === 2 && j % 2 === 0 ? light : sky);
  }
}

// Rows of buildings reflected in a strip of water. Five colours,
// alternating the faces in the light and the shadowed returns.
function town(o: Solids, at: Page, id: number, n: number, [sky, light, accent, glass, shade]: Paint[]) {
  const strip = (a: number, b: number, lo: number, hi: number, c: Paint) =>
    o.quad(at(a, lo), at(b, lo), at(b, hi), at(a, hi), c);
  for (let j = 0; j < n; j++) {
    const a = j / n, b = (j + 1) / n, mid = a + 0.72 / n;
    const h = 0.42 + hash(id, j, 2) * 0.54, lip = 0.07 + hash(j, id, 6) * 0.19;
    strip(a, b, h, 1, sky);
    strip(a, mid, 0.31, h - 0.055, j % 3 === 0 ? accent : glass);
    strip(a, mid, h - 0.055, h, j % 3 === 1 ? light : shade);
    strip(mid, b, 0.31, h, shade);
    strip(a, b, lip, 0.31, j % 2 ? shade : glass);
    strip(a, b, 0, lip, j % 4 ? glass : light);
  }
}

// A folded ridge above the river and a ribbon of road. The rows never
// cross, even in the long friezes where the panorama has several peaks.
function hills(o: Solids, at: Page, id: number, n: number, [sky, snow, earth, sea, ink]: Paint[]) {
  const profile = (i: number) => {
    const p = i + id, wave = Math.sin(p * 0.63);
    const peak = 0.49 + 0.41 * (1 - Math.abs((p % 8) - 4) / 4) + 0.06 * hash(i, id);
    const shore = 0.18 + 0.1 * wave;
    return [0, shore, shore + 0.045, Math.max(shore + 0.05, 0.353 + 0.046 * Math.cos(p)), peak - 0.076, peak, 1];
  };
  let a = profile(0);
  for (let i = 1; i <= n; i++) {
    const b = profile(i), x = (i - 1) / n, z = i / n;
    const palette = [sea, snow, ink, b[4] > a[4] ? sea : earth, Math.max(a[5], b[5]) > 0.79 ? snow : ink, sky];
    for (let k = 0; k < palette.length; k++)
      o.quad(at(x, a[k]), at(z, b[k]), at(z, b[k + 1]), at(x, a[k + 1]), palette[k]);
    a = b;
  }
}

export function portrait(o: Solids, at: Page, id: number) {
  const ink = inks[(id * 3) % inks.length];
  roundel(o, at, id, ink);
  if (id % 2) town(o, at, id, 6 + id % 5, ink);
  else hills(o, at, id, 9, ink);
}

export function frieze(o: Solids, at: Page, id: number, width: number) {
  const n = Math.round(width / 0.24), ink = inks[(id * 5 + 2) % inks.length];
  if (id % 2) town(o, at, id, n, ink);
  else hills(o, at, id, n, ink);
}
