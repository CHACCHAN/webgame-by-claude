// NM04 and NM05 give 34 bays on the broad sides; NM01 gives two
// groups of six on the ends. Single strips of glass run behind the
// fins. Each projecting post therefore shades both adjacent windows.
import { NOMURA } from './nomuraPlan';
import { C } from './nomuraRoof';
import type { Plane } from './shops';
import { slab, type Assembly } from './tochoStone';

const PLINTH = 34.72, LOBBY = 40.08;
const GLASS = -.239, SPANDREL = -.153;

function arcade(a: Assembly, f: Plane, bays: number, seed: number) {
  // The two long elevations are mostly blind below the band of windows.
  // At the ends NM07 shows a lit return set back under stone lintels.
  const { L } = f, s = a.out.solids, spans = bays / 2, w = L / spans;
  const door = bays === NOMURA.end, rear = door ? -.77 : -.54, foot = 30.23;
  const head = LOBBY - 1.24, sill = PLINTH + .32;
  slab(a.out, f, 0, L, NOMURA.base - 1.2, foot, C.slot);
  // The eastern side of the lot lies one storey lower. A dark skirting
  // and a second run of blocks close that face to the ground.
  slab(a.out, f, 0, L, foot, PLINTH, C.shadow);
  if (a.near) {
    for (let i = 1; i < spans; i++)
      slab(a.out, f, w * i - .026, w * i + .026, foot, PLINTH, C.vent, .018);
    for (let i = 0; i < 3; i++) {
      const y = foot + i * 1.5;
      slab(a.out, f, 0, L, y, y + .034, C.vent, .018);
    }
  }
  f.box(s, 0, L, PLINTH, sill, rear, 0, C.slot, 24);
  if (door) {
    a.pane(f, 0, L, sill, head, bays, seed, rear, '#344746');
    f.box(s, 0, L, sill, sill + .68, rear, -.21, C.rim, 24);
    if (a.near) for (let i = 0; i < spans; i++) {
      const u = (i + .5) * w;
      f.box(s, u - .046, u + .046, sill + .68, head, rear, rear + .17, C.shade, 11);
      f.box(s, u - .25, u + .25, sill + 1.52, sill + 1.56, rear + .14, rear + .22, C.rim, 59);
    }
  } else {
    slab(a.out, f, 0, L, sill, head, C.shade, rear);
    if (a.near) {
      for (let i = 0; i < spans; i++) {
        const u = (i + .5) * w;
        slab(a.out, f, u - .019, u + .019, sill, head, C.vent, rear + .022);
      }
      for (const y of [sill + 1.25, sill + 2.48])
        slab(a.out, f, 0, L, y, y + .032, C.shadow, rear + .026);
    }
  }
  f.box(s, 0, L, head, LOBBY, rear, -.035, C.stone, 56);
  for (let i = 0; i <= spans; i++) {
    const x = i * w, l = Math.max(0, x - .36), r = Math.min(L, x + .36);
    f.box(s, l, r, PLINTH + .075, LOBBY, rear - .005, 0, C.stone, 27);
    if (!a.near) continue;
    f.box(s, l, r, PLINTH + .09, LOBBY, 0, .025, C.shadow, 11);
    for (const y of [sill + 1.25, sill + 2.48, head + .19]) {
      slab(a.out, f, l, r, y, y + .031, C.slot, .046);
    }
    for (const side of [-1, 1]) {
      const u = x + side * .192;
      if (u <= 0 || u >= L) continue;
      slab(a.out, f, u - .155, u + .155, PLINTH + .09, LOBBY, C.stone, .031);
    }
    if (i < spans) {
      f.box(s, x + .33, x + w - .33, head - .22, head, rear, -.115, C.rim, 59);
      slab(a.out, f, x + w / 2 - .016, x + w / 2 + .016, head, LOBBY, C.shadow, 0);
    }
  }
}

// The stone returns are deeper on the west side than on the east.
// The surveyed wings differ by half a metre. Span their actual widths.
export function elevation(a: Assembly, f: Plane, bays: number, seed: number) {
  const { L } = f, s = a.out.solids, { sill, regular, pitch, eaves } = NOMURA;
  const w = L / bays, officeTop = sill + regular * pitch;
  arcade(a, f, bays, seed);

  // One taller row over the entrance, followed by groups of 12.
  // Holding the groups below 15 avoids unmeasured mechanical floors.
  const colour = '#234045';
  a.pane(f, 0, L, LOBBY, sill, bays, seed + 1, GLASS, colour);
  for (let row = 0; row < regular; row += 12) {
    const y = sill + row * pitch;
    a.pane(f, 0, L, y, y + 12 * pitch, bays, seed + 2 + row, GLASS, colour, 12);
  }
  const upper = [officeTop, 227.74, 232, 236.01, eaves];
  for (let i = 0; i + 1 < upper.length; i++)
    a.pane(f, 0, L, upper[i], upper[i + 1], bays, seed + 60 + i, GLASS, colour);

  // The spandrels cover the joint between the glass groups. NM07's
  // upper pane occupies about 56 percent of one regular storey.
  function course(lo: number, hi: number) {
    slab(a.out, f, 0, L, lo, hi, C.panel, SPANDREL);
    if (a.near) {
      s.quad(f.p(0, lo, GLASS), f.p(L, lo, GLASS), f.p(L, lo, SPANDREL), f.p(0, lo, SPANDREL), C.shade);
      // The last edge meets the coping directly. A second top face
      // here would overlap 12.5 square metres of its roof.
      if (hi < eaves) s.quad(f.p(0, hi, SPANDREL), f.p(L, hi, SPANDREL), f.p(L, hi, GLASS), f.p(0, hi, GLASS), C.rim);
    }
  }
  course(LOBBY, LOBBY + .72);
  let head = sill - .83;
  for (let i = 0; i < regular; i++) {
    const y = sill + (i + .5) * pitch;
    course(head, y - 1.025);
    head = y + 1.025;
  }
  // Two high public floors and the two rows of openings above them.
  for (const [centre, half] of [[225.62, 1.32], [229.86, 1.26], [234.14, .93], [237.70, .88]]) {
    course(head, centre - half);
    head = centre + half;
  }
  course(head, eaves);
  f.box(s, 0, L, eaves - .43, eaves, GLASS, 0, C.rim, 40);

  for (let i = 0; i <= bays; i++) {
    const x = i * w, half = .14 * w;
    const l = Math.max(0, x - half), r = Math.min(L, x + half);
    // The 43 mm step of the aluminium cap is below a pixel on a
    // distant sheet. Retain its outside plane in one continuous post.
    f.box(s, l, r, LOBBY, eaves, GLASS - .012, a.near ? -.043 : 0, C.panel, 11);
    if (!a.near) continue;
    const left = Math.max(0, x - .102), right = Math.min(L, x + .102);
    f.box(s, left, right, LOBBY, eaves, -.043, 0, C.sash, 11);
    slab(a.out, f, Math.max(0, x - .026), Math.min(L, x + .026), LOBBY, eaves, C.seam, .018);
    // NM01 and NM05 show dark seats on every second rib near the crown.
    if (i % 2) for (const y of [227.86, 232.05]) {
      f.box(s, x - .177, x + .177, y, y + .34, -.03, .24, C.slot, 59);
      f.box(s, x - .129, x + .129, y - .11, y, 0, .15, C.shade, 43);
    }
  }
}
