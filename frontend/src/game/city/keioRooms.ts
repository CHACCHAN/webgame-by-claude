// Cast panels along the two long walls (TP03, TP04). The original
// stair and lift openings belong on the ends, not in the room grid.
import { CLAD } from './cladding';
import { FRONT, HAS, bayKind } from './fronts';
import type { Face } from './houses';
import { paint, STUFF, type Paint } from './mesh';
import type { Plane } from './shops';
import { type Assembly, slab } from './tochoStone';

export const K = {
  china: paint('#e2e1db', STUFF.concrete),
  cast: paint('#d6d6d2', STUFF.concrete),
  flank: paint('#b4b5b1', STUFF.concrete),
  joint: paint('#85867f', STUFF.concrete),
  shade: paint('#615f58', STUFF.concrete),
  dark: paint('#403d39', STUFF.stone),
  frame: paint('#5e5a55', STUFF.metal),
  lip: paint('#abadac', STUFF.metal),
  top: paint('#8f9392', STUFF.membrane),
  glass: paint('#26383f', STUFF.glass),
  sill: paint('#878880', STUFF.stone),
};

// A row of rooms. Keep the shader's inward view, curtain, sash and
// individual lamp. Use the wall's own proportions for the head, sill
// and side margins. Each run stops at the next structural pier.
function row(a: Assembly, f: Plane, x: number, end: number, cols: number, lo: number, step: number, rows: number, seed: number, south: boolean) {
  const w = cols * (south ? 4.21 : 2.86), h = south ? 2.52 : 2.6;
  for (let r = 0; r < rows; r += 12) {
    const count = Math.min(12, rows - r), y = lo + step * r, z = y + step * count;
    // No random blind shaft on a photographed run of six equal bays.
    let id = seed + 13 * r;
    for (let i = 0; i < 64; i++, id++) {
      let clear = true;
      for (let k = 0; k < cols; k++) if (bayKind(FRONT.hotel, id, cols, count, k, 0)) clear = false;
      if (clear) break;
    }
    const face: Face = { front: FRONT.hotel, seed: id, bays: cols, storeys: count, ground: h, storey: h, gap: 7,
      age: 1, has: HAS.home, clad: CLAD.coat, colour: a.code(south ? '#e1e1de' : '#e0dfda') };
    a.out.walls.panel([f.p(x, y, 0), f.p(end, y, 0), f.p(end, z, 0), f.p(x, z, 0)],
      0, 0, w, h * count, w, h * count, face);
  }
}

// Section of a precast rib. Both chamfers turn the actual surface normal.
function rib(a: Assembly, f: Plane, l: number, r: number, lo: number, hi: number, d: number, k: Paint) {
  const cut = Math.min((r - l) * .38, d * .96), s = a.out.solids;
  slab(a.out, f, l + cut, r - cut, lo, hi, k, d);
  if (a.near || r - l > .52) {
    s.quad(f.p(l, lo, 0), f.p(l + cut, lo, d), f.p(l + cut, hi, d), f.p(l, hi, 0), K.cast);
    s.quad(f.p(r - cut, lo, d), f.p(r, lo, 0), f.p(r, hi, 0), f.p(r - cut, hi, d), K.cast);
    s.quad(f.p(l, hi, 0), f.p(l + cut, hi, d), f.p(r - cut, hi, d), f.p(r, hi, 0), K.cast);
    s.quad(f.p(l, lo, 0), f.p(r, lo, 0), f.p(r - cut, lo, d), f.p(l + cut, lo, d), K.flank);
  }
}

/** 5 groups of 6 windows on the main hotel, 5 of 4 on the south one.
 * The short return at each end of the main slab has two groups. */
export function rooms(a: Assembly, f: Plane, south: boolean, groups: number, key: number, base: number) {
  const main = !south, columns = south ? 4 : 6;
  const crest = south ? 165.7 : 203.2;
  const pitch = groups < 5 ? (f.L - .55) / groups : main ? 11.4 : f.L / groups;
  const cell = south ? 1.729 : Math.min(1.714, (pitch - 1.08) / columns);
  const gap = pitch - cell * columns, pad = (f.L - groups * pitch) / 2;
  const lo = south ? 66.04 : 61.48;
  // The main box has an upper restaurant and two levels of service
  // windows set further apart. The south building has a blank attic.
  const n = main ? 39 : 28, step = main ? 3.30 : 3.23, crown = lo + n * step;
  slab(a.out, f, 0, f.L, base, lo, K.cast);
  slab(a.out, f, 0, f.L, crown, crest, K.china);
  for (let k = 0; k < groups; k++) {
    const u = pad + k * pitch + gap / 2, v = u + columns * cell;
    row(a, f, u, v, columns, lo, step, n, key + 41 * k, south);
    // Only the top courses are superimposed on the blank parapet.
    const window = (y: number, height: number) => {
      for (let j = 0; j < columns; j++) {
        const p = u + cell * (j + .5), w = cell * (south ? .334 : .285);
        slab(a.out, f, p - w, p + w, y, y + height, K.glass, .047);
        if (a.near) slab(a.out, f, p - w, p + w, y + .11, y + .16, K.lip, .062);
      }
    };
    if (main) {
      window(191.24, 1.75);
      window(194.95, 1.72);
      window(199.5, 1.46);
      if (base < 49) for (let i = 0; i < 4; i++) window(46.12 + i * 4.07, 2.08);
    } else window(159.13, 1.95);
    if (a.near) for (let j = 1; j < columns; j++) {
      const x = u + cell * j, w = south ? .228 : .335;
      rib(a, f, x - w, x + w, main ? Math.max(base, 44.92) : Math.max(base, 61.45), crest, south ? .168 : .248, K.china);
    }
  }
  for (let k = 0; k <= groups; k++) {
    const x = pad + k * pitch, left = k ? x - gap / 2 : 0, right = k < groups ? x + gap / 2 : f.L;
    slab(a.out, f, left, right, lo, crown, K.cast);
    rib(a, f, left, right, main ? Math.max(44.94, base) : base, crest, south ? .18 : .37, K.china);
    if (a.near && k && k < groups) slab(a.out, f, x - .021, x + .021, Math.max(44.94, base), crest, K.joint, south ? .19 : .38);
  }
}
