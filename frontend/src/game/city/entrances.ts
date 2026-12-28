// Four entrances on 靖国通り. Everything but the words goes into the worker's
// existing solid batch. Local coordinates are right (u), up (y), towards
// the viewer (d), looking from the south. See SHINJUKU.md for estimates.
import type { Gate } from './landmarks';
import type { StreetOut } from './street';
import { panelsOf } from './entranceSigns';
import { paint, STUFF, type Paint, type V3 } from './mesh';

const IRON = paint('#32373f', STUFF.metal), BRIGHT = paint('#bec4c8', STUFF.metal);
const STONE = paint('#908d87', STUFF.stone), BLACK = paint('#1a1c20', STUFF.paint);
const bulb = (hex: string) => paint(hex, STUFF.board);
const AMBER = bulb('#ffe390'), PEARL = bulb('#cfddff'), WATER = bulb('#19a8e5');
type XY = [number, number];
type Rib = [XY, XY]; // a section across a band, lower to upper
const pointOn = ([a, b]: Rib, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

class Frame {
  constructor(readonly g: Gate, readonly out: StreetOut, readonly x: number, readonly z: number) {}

  at([u, h]: XY, d: number): V3 {
    const { nx, nz, y } = this.g;
    return [this.x + nz * u + nx * d, y + h, this.z - nx * u + nz * d];
  }

  box(u: number, bottom: number, top: number, width: number, depth: number, color: Paint, d = 0, faces = 63) {
    const [x, y, z] = this.at([u, bottom], d);
    this.out.tall.box(x, z, y, y + top - bottom, width, depth, this.g.nz, -this.g.nx, color, faces);
  }

  /** Front and back of a panel, seen from either street. */
  faces(a: XY, b: XY, c: XY, e: XY, d: number, color: Paint) {
    this.out.tall.quad(this.at(a, d), this.at(b, d), this.at(c, d), this.at(e, d), color);
    this.out.tall.quad(this.at(b, -d), this.at(a, -d), this.at(e, -d), this.at(c, -d), color);
  }

  edge(a: XY, b: XY, d: number, color: Paint) {
    this.out.tall.quad(this.at(a, -d), this.at(b, -d), this.at(b, d), this.at(a, d), color);
  }

  /** A strip cut to shape with its return edges and end caps. The ribs can
   * follow a bend: adjoining pieces share the exact same cut. */
  band(ribs: Rib[], d: number, front: Paint, sides: Paint) {
    this.edge(ribs[0][1], ribs[0][0], d, sides);
    for (let i = 1; i < ribs.length; i++) {
      const [a, e] = ribs[i - 1], [b, c] = ribs[i];
      this.faces(a, b, c, e, d, front);
      this.edge(a, b, d, sides);
      this.edge(c, e, d, sides);
    }
    const end = ribs[ribs.length - 1];
    this.edge(end[0], end[1], d, sides);
  }

  dot([u, y]: XY, r: number, d: number, c: Paint) {
    // The pin lights along the wires are only a couple of pixels wide.
    // A single diamond per face gives them the same area as the six-sided bulbs.
    if (r < 0.03) {
      const h = r * Math.sqrt(3 * Math.sqrt(3) / 4);
      this.faces([u, y - h], [u + h, y], [u, y + h], [u - h, y], d, c);
      return;
    }
    const w = r * Math.sqrt(3) * 0.5, h = r * 0.5;
    this.faces([u, y - r], [u + w, y - h], [u + w, y + h], [u, y + r], d, c);
    this.faces([u, y + r], [u - w, y + h], [u - w, y - h], [u, y - r], d, c);
  }
}

const rib = (x: number, y: number, dx: number, dy: number): Rib => [[x - dx, y - dy], [x + dx, y + dy]];
const along = (a: XY, b: XY, half: number): Rib[] => {
  const x = b[0] - a[0], y = b[1] - a[1], scale = half / Math.hypot(x, y);
  return [rib(...a, -y * scale, x * scale), rib(...b, -y * scale, x * scale)];
};

// The upper bow runs down to the posts. The lower one turns upwards in
// front of it. Each light band keeps its width on the bend and has three
// rows of bulbs spaced by distance along the centreline.
function ichiban(f: Frame) {
  const radius = 2.64, half = f.g.half, straight = half - radius;
  const ruby = bulb('#950510'), rim = paint('#640e14', STUFF.paint), red = paint('#a90e15', STUFF.paint);
  const incandescent = bulb('#ffa447');
  for (const s of [-1, 1]) {
    const u = s * half;
    f.box(u, 0.33, 3.23, 0.48, 0.50, BRIGHT);
    for (const h of [0.56, 2.97, 3.10]) f.box(u, h, h + 0.06, 0.53, 0.54, IRON, 15);
    f.box(u, 0.86, 2.84, 0.46, 0.57, BLACK);
    // Suspension tabs for the light box, between the two bands.
    for (const u of [s * 1.93, s * 2.46]) f.box(u, 5.77, 7.51, 0.09, 0.11, IRON, 15);
  }
  f.box(0, 6.08, 7.2, 5.42, 0.45, BLACK);
  f.box(0, 6.13, 7.15, 5.33, 0.46, rim, 12);
  for (const sign of [1, -1]) {
    const level = 6.64 + sign * 1.05, d = sign === 1 ? 0.20 : 0.34;
    const arc = radius * Math.PI / 2, end = straight + arc + (sign === 1 ? 1.86 : 0);
    const slice = (s: number, wide: number): Rib => {
      const side = Math.sign(s), a = Math.abs(s) - straight;
      const angle = Math.min(Math.PI / 2, Math.max(0, a) / radius);
      const sin = Math.sin(angle), cos = Math.cos(angle);
      return rib(side * (straight + Math.min(0, a) + radius * sin),
        level - sign * (radius * (1 - cos) + Math.max(0, a - arc)),
        wide * side * sign * sin, wide * cos);
    };
    const steps = 13;
    const right = Array.from({ length: steps + 1 }, (_, k) => straight + arc * k / steps);
    if (sign === 1) right.push(end);
    const cuts = [...right.map((s) => -s).reverse(), ...right];
    f.band(cuts.map((s) => slice(s, 0.305)), d, rim, red);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = slice(cuts[i - 1], 0.252), [c, e] = slice(cuts[i], 0.252);
      f.faces(a, c, e, b, d + 0.009, ruby);
    }
    const count = Math.round(end / 0.303);
    for (let k = -count; k <= count; k++) {
      const row = slice((end - 0.115) * k / count, 0.143);
      for (const t of [0, 0.5, 1]) f.dot(pointOn(row, t), 0.034, d + 0.023, incandescent);
    }
  }
  for (let i = -3; i <= 3; i++) f.box(i * 0.81, 5.254, 5.295, 0.18, 0.19, PEARL, 47);
}

// The second entrance has a fan suspended inside a segmental arch.
// Stained panes sit between dark muntins. The outer ribs carry a finer
// line of cold lamps than the globes set into the coloured glass.
function sakura(f: Frame) {
  const half = f.g.half, crown = 7.94, rise = 2.72;
  const r = (half * half + rise * rise) / (2 * rise), turn = Math.asin(half / r);
  const frame = paint('#586177', STUFF.metal), gold = bulb('#f9df68'), azure = bulb('#124575');
  const orange = bulb('#b05816'), green = bulb('#205434'), ruby = bulb('#c50720');
  const cold = paint('#8390fb', STUFF.lamp), heart = paint('#fdbf44', STUFF.lamp);
  const honey = bulb('#cdaa25'), lead = paint('#322f38', STUFF.metal);
  const arch = (t: number, width: number): Rib => {
    const a = t * turn, sin = Math.sin(a), cos = Math.cos(a);
    return rib(r * sin, crown - r * (1 - cos), width * sin, width * cos);
  };
  const panes = 15, strips = Array.from({ length: panes * 2 + 1 }, (_, i) => arch(i / panes - 1, 0.36));
  f.band(strips, 0.26, IRON, frame);
  for (let i = 0; i < panes; i++) {
    const angle = (2 * i + 1) / panes - 1, left = arch(angle - 0.90 / panes, 0.257), right = arch(angle + 0.90 / panes, 0.257);
    const [a, e] = left, [b, c] = right, center = pointOn(arch(angle, 0), 0);
    const jewel = Math.abs(i - 7) === 2 || Math.abs(i - 7) === 5;
    f.faces(a, b, c, e, 0.274, jewel ? ruby : green);
    if (jewel) {
      f.dot(center, 0.029, 0.285, paint('#d4240d', STUFF.lamp));
      continue;
    }
    // A small rosette of four pieces of glass around each globe.
    const tips: [XY, XY, XY, XY] = [pointOn(left, 0.5), pointOn([a, b], 0.5), pointOn(right, 0.5), pointOn([e, c], 0.5)];
    f.faces(...tips, 0.281, lead);
    for (let k = 0; k < 4; k++) {
      const m = tips[k], near = (j: number) => pointOn([m, tips[(k + j) % 4]], 0.48);
      const cut = (p: XY, t: number) => pointOn([center, p], t);
      f.faces(cut(m, 0.91), cut(near(1), 0.91), cut(m, 0.27), cut(near(3), 0.91), 0.287, k % 2 ? orange : honey);
    }
    f.dot(center, 0.067, 0.298, heart);
  }
  for (let i = -38; i <= 38; i++) for (const p of arch(i / 38, 0.315)) f.dot(p, 0.028, 0.274, cold);

  const fan: Rib[] = [], panel: Rib[] = [];
  for (let k = -12; k <= 12; k++) {
    const t = k / 12, x = 3.13 * t;
    const y = crown - r + Math.sqrt((r - 0.32) ** 2 - x * x);
    fan.push([[2.04 * t, 5.32], [x, y]]);
    panel.push([[1.99 * t, 5.36], [1.99 * t, 5.40 + 0.71 * (1 - t * t)]]);
  }
  f.band(fan, 0.156, azure, IRON);
  f.band(panel, 0.186, gold, IRON);
  f.box(0, 5.27, 5.35, 4.21, 0.42, frame);
  for (let i = -13; i <= 13; i++) f.dot([i * 0.15, 5.31], 0.026, 0.221, cold);
  for (const p of panelsOf(f.g)) {
    // A return behind each letter on the fan, also under the lower name.
    f.box(p.u, p.y - p.h / 2, p.y + p.h / 2, p.w, (p.d - 0.009) * 2, p.label === 'sakura' ? gold : azure);
  }
  for (const s of [-1, 1]) {
    const u = s * half;
    f.box(u, 0.30, 5.24, 0.42, 0.42, frame);
    for (const dx of [-0.19, 0.19]) f.box(u + dx, 0.57, 4.85, 0.049, 0.47, BRIGHT);
    for (const v of [0.48, 4.59, 4.97]) f.box(u, v, v + 0.12, 0.54, 0.54, IRON);
    // Splayed capital and three silver ribs rising to a point at either end.
    f.band([[[u - 0.27, 4.68], [u - 0.52, 5.23]], [[u + 0.27, 4.68], [u + 0.52, 5.23]]], 0.28, frame, IRON);
    f.box(u, 5.17, 5.28, 1.12, 0.62, BRIGHT);
    // The light strings follow the rake of the capital and continue
    // onto the two metal ribs, ending a metre below the collar.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) f.dot([u + side * (0.23 + i * 0.065), 4.73 + 0.15 * i], 0.028, i === 3 ? 0.323 : 0.291, cold);
      for (let i = 0; i < 6; i++) f.dot([u + side * 0.19, 4.50 - i * 0.168], 0.028, 0.246, cold);
    }
    const tip: XY = [s * 1.82, 9.22];
    for (const bend of [0, 0.25, 0.50]) {
      const line = Array.from({ length: 11 }, (_, k): XY => {
        const t = k * 0.1;
        return [tip[0] + s * (half + 0.32 - 1.82) * (1 - t ** (2.3 - bend)), 5.24 + 3.98 * (1 - (1 - t) ** (1.6 - bend))];
      });
      // One continuous sweep, with the end caps only at its ends.
      f.band(line.map(([u, y], k) => {
        const a = line[Math.max(0, k - 1)], b = line[Math.min(10, k + 1)];
        const x = b[0] - a[0], h = b[1] - a[1], scale = 0.033 / Math.hypot(x, h);
        return rib(u, y, -h * scale, x * scale);
      }), 0.096, frame, IRON);
      const lights = bend === 0.25 ? [0.12, 0.38, 0.65, 0.87] : [0.05, 0.28, 0.52, 0.76];
      for (let k = 1; k <= 10; k++) {
        for (const t of lights) f.dot(pointOn([line[k - 1], line[k]], t), 0.028, 0.107, cold);
      }
    }
    for (const t of [0.17, 0.31, 0.43]) {
      const base = arch(s * t, 0.35)[1];
      f.band(along(base, tip, 0.03), 0.092, frame, IRON);
      for (let i = 1; i < 10; i++) f.dot(pointOn([base, tip], i / 10), 0.025, 0.106, cold);
    }
  }
}

// No crossbar here: the sight line up the street goes right through the
// gap between the two short arms. Only the street and district names.
function central(f: Frame) {
  for (const s of [-1, 1]) {
    const u = s * f.g.half, end = u - s * 1.55;
    f.box(u, 0.33, 7.30, 0.40, 0.40, IRON);
    f.box(u, 0.46, 1.40, 0.36, 0.425, BRIGHT);
    f.box(u, 1.48, 6.87, 0.32, 0.435, WATER);
    f.box(u - s * 0.845, 6.84, 7.30, 1.27, 0.40, IRON);
    f.box((u + end) / 2, 6.88, 7.23, 1.86, 0.436, WATER);
    f.box(u - s * 0.76, 7.30, 7.34, 2.02, 0.46, BLACK);
    for (const h of [0.53, 1.40, 2.16, 6.78]) f.box(u, h, h + 0.045, 0.424, 0.46, BLACK);
  }
}

function azuma(f: Frame) {
  // Slender iron standards. Two curved arms on each carry lamps over
  // the walk. The small blade signs take the place of a fictitious span.
  const milk = bulb('#ffe3ad');
  for (const s of [-1, 1]) {
    const u = s * f.g.half, [x, y, z] = f.at([u, 0], 0);
    f.out.tall.tube(x, z, y + 0.3, y + 6.37, 0.111, 0.082, 10, IRON);
    f.out.tall.tube(x, z, y + 0.34, y + 0.85, 0.19, 0.14, 10, BLACK);
    f.box(u - s * 0.67, 5.60, 5.94, 1.28, 0.23, IRON);
    for (const e of [-1, 1]) {
      const v = e * s, dx = e === -1 ? 1.03 : 0.49;
      const p: Rib[] = [];
      for (let k = 0; k <= 12; k++) {
        const a = Math.PI * k / 12, t = Math.cos(a);
        p.push(rib(u + v * 0.5 * dx * (1 - t), 6.22 + 0.44 * Math.sin(a), -0.047 * t, 0.047 * v * Math.sin(a)));
      }
      // The longer arm looks inwards. Keep the section perpendicular
      // where the arch meets the stem and the pendant cap.
      f.band(p, 0.048, IRON, IRON);
      const [lx, , lz] = f.at([u + v * dx, 0], 0);
      f.out.tall.tube(lx, lz, y + 6.17, y + 6.27, 0.19, 0.055, 10, BLACK);
      f.out.tall.tube(lx, lz, y + 5.99, y + 6.17, 0.116, 0.153, 10, milk);
      f.out.tall.tube(lx, lz, y + 5.97, y + 6.00, 0.08, 0.131, 10, IRON);
    }
  }
}

export function entrance(g: Gate, out: StreetOut, glows: number[], x0: number, z0: number, over: (x: number, z: number) => number) {
  const f = new Frame(g, out, g.x - x0, g.z - z0);
  const open = g.style === 'azuma' || g.style === 'central';
  const height = { ichiban: 8.23, sakura: 9.25, central: 7.34, azuma: 6.71 }[g.style];
  const width = g.style === 'azuma' ? 0.45 : 0.57;
  for (const s of [-1, 1]) {
    const u = g.half * s, [x, , z] = f.at([u, 0], 0), ground = over(x, z);
    f.box(u, ground - g.y - 0.30, 0.42, width, width, STONE, 31);
    f.box(u, 0.42, 0.47, width - 0.035, width - 0.035, IRON, 31);
    out.posts.push(x, z, 0.36, g.y + height - ground);
  }
  switch (g.style) {
    case 'ichiban': ichiban(f); break;
    case 'sakura': sakura(f); break;
    case 'central': central(f); break;
    case 'azuma': azuma(f); break;
  }

  // Two area samples as before. On the open entrances put one on each
  // post looking inwards. The middle of the road is open sky there.
  const c = { ichiban: bulb('#eb7670'), sakura: bulb('#c3cdf0'), azuma: AMBER, central: WATER }[g.style];
  const [wide, above, high, share] = g.style === 'central' ? [0.35, 4.75, 2.46, 0.86]
    : g.style === 'azuma' ? [0.57, 5.95, 0.24, 0.80] : [g.half - 0.35, 6.60, 1.29, 0.50];
  const flux = wide * high * 2 * share;
  for (const s of [-1, 1]) {
    const [x, y, z] = f.at([open ? s * (g.half - 0.34) : 0, above], open ? 0 : s * 0.4);
    const nx = open ? -g.nz : g.nx, nz = open ? g.nx : g.nz;
    glows.push(x, z, nx * s, nz * s, wide, above, c[0] * flux, c[1] * flux, c[2] * flux, y, high, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8, 1);
  }
}
