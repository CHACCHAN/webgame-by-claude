// From Shinjuku-dori into Gyoen-dori. Visible street corners and
// dimensions from the photographs, reconstructed backs and interior.
// See tools/city/nichome-fit.ts and docs/realism/nichome.
import { FRONT, HAS } from './fronts';
import { frontRoom, PANE } from './glazing';
import { pack565, type HouseOut } from './houses';
import { ears, paint, STUFF, type Paint, type Solids } from './mesh';
import { NICHOME, type Nichome } from './nichomeLot';
import { bar, disc } from './shapes';
import { Plane, glow } from './shops';
import { HALL, SHOP, type Region } from './signs';
import { raisedLabel } from './yasukuni';

const stone = paint('#b3b2ad', STUFF.stone), grey = paint('#928f88', STUFF.stone);
const ashlar = paint('#abaeae', STUFF.tile), porcelain = paint('#bfbfbb', STUFF.tile);
const cream = paint('#d2ba95', STUFF.plaster), buff = paint('#b39979', STUFF.plaster);
const chalk = paint('#d5d2c9', STUFF.paint), silver = paint('#a4a9aa', STUFF.metal);
const black = paint('#24252a', STUFF.metal), slate = paint('#49494f', STUFF.tile);
const teak = paint('#75513a', STUFF.wood), bronze = paint('#645748', STUFF.metal);
const dark = paint('#272d34', STUFF.glass), ocean = paint('#334854', STUFF.glass);
const blind = paint('#6c787e', STUFF.glass);
const green = paint('#254d4d', STUFF.paint), blue = paint('#234d94', STUFF.board);
const rubber = paint('#676765', STUFF.membrane), zinc = paint('#959a9c', STUFF.galv);
const warm = paint('#d5a26b', STUFF.board), amber = paint('#ab703a', STUFF.board);
const ivory = paint('#b7a78a', STUFF.board), milk = paint('#bcbfc3', STUFF.board);
const laurel = paint('#526639', STUFF.paint), privet = paint('#899757', STUFF.paint);

function face(s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, c: Paint, d = 0) {
  s.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), c);
}
const lights = (o: HouseOut) => o.street?.tall ?? o.solids;

// The four returns meet the frame. Keep the sills and door handles
// inside the original footprint, even at the corner's shallow angle.
function reveal(s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, d: number, c: Paint, outer = 0) {
  s.quad(f.p(a, lo, outer), f.p(a, lo, d), f.p(a, hi, d), f.p(a, hi, outer), c);
  s.quad(f.p(b, lo, d), f.p(b, lo, outer), f.p(b, hi, outer), f.p(b, hi, d), c);
  s.quad(f.p(a, lo, outer), f.p(b, lo, outer), f.p(b, lo, d), f.p(a, lo, d), c);
  s.quad(f.p(a, hi, d), f.p(b, hi, d), f.p(b, hi, outer), f.p(a, hi, outer), c);
}

function room(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, d: number,
  use: number, brightness: number, near: boolean, centre = 0, door = 0, outer = 0) {
  const s = o.solids, w = b - a, h = hi - lo;
  if (!near) return face(s, f, a, b, lo, hi, dark);
  const seed = Math.round(133 + 31 * f.ax + a * 73 + lo * 149);
  reveal(s, f, a, b, lo, hi, d, use === SHOP.cafe ? teak : grey, outer);
  o.walls.pane(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), [0, 0, w, h],
    w, h, seed, use, PANE.hall, brightness, [door ? centre - a : 0, door, 0]);
  frontRoom(o.walls, f, a, lo, d, w, h, seed, use, brightness, door ? { u: centre, w: door } : undefined);
  const light = use === SHOP.cafe ? [1, .68, .4] as const : [1, .96, .88] as const;
  glow(o.glows, f, (a + b) / 2, w / 2, (lo + hi) / 2, d + .05, light, .22 * w * h * brightness, h / 2, brightness, 0);
  for (const x of [a + .027, b - .027]) f.box(s, x - .027, x + .027, lo, hi, d, d + .073, black, 11);
  for (const y of [lo, hi - .065]) f.box(s, a + .054, b - .054, y, y + .065, d, d + .073, black, 56);
  if (door) {
    const left = centre - door / 2, right = centre + door / 2, top = Math.min(lo + 2.21, hi - .13);
    for (const x of [left, right]) f.box(s, x - .04, x + .04, lo, hi, d + .003, d + .089, black, 11);
    f.box(s, left + .04, right - .04, top, top + .085, d + .003, d + .089, black, 56);
    for (const hand of [-1, 1]) {
      const u = centre + hand * .106;
      f.box(s, u - .014, u + .014, lo + .79, lo + 1.41, d + .081, d + .112, silver, 63);
      for (const y of [lo + .84, lo + 1.36]) f.box(s, u - .012, u + .012, y, y + .025, d, d + .081, silver, 51);
    }
  }
}

function panes(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, d: number,
  n: number, near: boolean, c: Paint, shop = false) {
  if (shop) room(o, f, a, b, lo, hi, d, SHOP.cafe, .65, near);
  else {
    if (near) reveal(o.solids, f, a, b, lo, hi, d, grey);
    face(o.solids, f, a, b, lo, hi, c, near ? d : 0);
  }
  if (!near) return;
  for (let i = 1; i < n; i++) {
    const x = a + (b - a) * i / n, r = i % 2 ? .019 : .032;
    f.box(o.solids, x - r, x + r, lo + .014, hi - .014, d + .007, d + .057, silver, 11);
  }
}

// Slim stems and sloped shades behind the transom of the cafe.
function pendants(o: HouseOut, f: Plane, xs: number[], hi: number, d: number) {
  const r = Math.min(.12, -d - .01);
  for (const x of xs) {
    const y = f.zero + hi;
    o.low.tube(f.x(x, d), f.z(x, d), y - .46, y, .009, .009, 4, bronze);
    lights(o).tube(f.x(x, d), f.z(x, d), y - .65, y - .46, r - .002, .47 * r, 8, warm);
    o.low.tube(f.x(x, d), f.z(x, d), y - .672, y - .65, r, r, 8, bronze, false);
  }
}

function sign(o: HouseOut, f: Plane, r: Region, i: number, a: number, b: number, lo: number, hi: number,
  d: number, light: number, c: Paint = black) {
  f.box(o.solids, a, b, lo, hi, d - .122, d, c, 63);
  f.board(o.walls, r, i, a + .032, b - .032, lo + .035, hi - .035, d + .012, light);
}

function awning(o: HouseOut, f: Plane, a: number, b: number, y: number, span: number, c: Paint) {
  const s = o.solids, h = y + .32;
  s.quad(f.p(a, y, span), f.p(b, y, span), f.p(b, h, 0), f.p(a, h, 0), c);
  s.quad(f.p(a, h - .024, 0), f.p(b, h - .024, 0), f.p(b, y - .024, span), f.p(a, y - .024, span), c);
  f.box(s, a, b, y - .15, y, span - .043, span, c);
  for (const u of [a + .107, b - .107]) {
    bar(o.low, f.p(u, h - .05, 0), f.p(u, y - .048, span), .019, .019, 5, silver);
  }
}

function crown(s: Solids, points: number[], height: number) {
  const idx = ears(points), first = s.count;
  for (let i = 0; i < points.length; i += 2) s.vertex(points[i], height, points[i + 1], 0, 1, 0, rubber);
  for (let i = 0; i < idx.length; i += 3) s.index.push3(first + idx[i], first + idx[i + 2], first + idx[i + 1]);
}

// The corner's steelwork stands on the low roof, clear of the wedge
// of the neighbouring shop. The picture uses our own sign sheet.
function hoarding(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, lo = 16.34, hi = 21.82, d = -.37;
  f.box(s, .96, 8.76, lo, hi, d - .17, d, zinc, 63);
  // A blue field with a white header, a timetable and light lettering.
  // Keep the two fictional tenants in the aspect of their printed cells.
  const lit = lights(o);
  face(lit, f, 1.01, 8.71, lo + .05, hi - .05, blue, d + .018);
  f.board(o.walls, 'F', 35, 3.04, 8.23, 19.82, 21.11, d + .048, .35);
  face(lit, f, 1.44, 2.69, 20.3, 20.63, milk, d + .043);
  for (const y of [19.84, 20.63]) face(lit, f, 1.90, 2.23, y, y + .46, milk, d + .043);
  face(lit, f, 1.44, 4.26, 17.34, 19.12, milk, d + .043);
  face(lit, f, 1.01, 8.71, lo + .05, 16.94, milk, d + .043);
  if (near) {
    raisedLabel(o, f, '24h', 6.38, 2.94, 18.26, 1.35, d + .028, milk, .23, .91);
    for (const y of [17.8, 18.32, 18.82]) face(lit, f, 1.58, 4.12, y, y + .05, blue, d + .067);
    for (let i = 0; i < 6; i++) {
      const x = 1.68 + i * .435;
      for (const y of [17.48, 17.99, 18.52]) {
        if (i === 5 && y < 17.9) continue;
        face(lit, f, x, x + .155, y, y + .15, i < 5 ? blue : amber, d + .067);
      }
    }
  }
  for (const x of [1.29, 3.02, 4.85, 6.69, 8.34]) {
    f.box(s, x - .075, x + .075, 13.9, hi - .11, d - .31, d - .17, zinc, 27);
    if (x > 1.5) {
      const back = x < 3.2 ? 1.57 : 2.36;
      f.box(s, x - .09, x + .09, 13.9, 14.14, -back, d - .3, zinc);
      if (near) bar(s, f.p(x, 14.03, -back), f.p(x, hi - .4, d - .25), .055, .055, 5, zinc);
    }
  }
  if (!near) return;
  for (const y of [14.35, 14.85, 15.9]) f.box(s, 1.056, 8.65, y, y + .088, d - .17, d - .069, silver);
  for (const [a, b] of [[1.29, 3.02], [3.02, 4.85], [4.85, 6.69], [6.69, 8.34]]) {
    bar(s, f.p(a, 14.36, d - .105), f.p(b, 15.97, d - .105), .028, .028, 4, zinc);
    bar(s, f.p(a, 15.97, d - .162), f.p(b, 14.36, d - .162), .028, .028, 4, zinc);
  }
  for (const x of [1.65, 3.7, 5.75, 7.8]) {
    bar(s, f.p(x, 15.94, d - .15), f.p(x, lo - .22, d + 1), .026, .026, 5, zinc);
    f.box(s, x - .18, x + .18, lo - .24, lo - .06, d + .87, d + 1.04, slate, 63);
    face(lights(o), f, x - .146, x + .146, lo - .215, lo - .09, milk, d + 1.052);
  }
}

function chamfer(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids;
  for (const i of [0, 1]) {
    const f = sides[i], front = i === 1, w = f.L, l = front ? .96 : .21, r = front ? w - .96 : w - 2.32;
    const a = front ? 1.38 : .31, b = front ? w - 1.1 : r;
    const entry = front ? NICHOME.main : NICHOME.side, { sill } = entry, head = 3.42;
    face(s, f, 0, a, -1.2, head, cream);
    face(s, f, b, w, -1.2, head, cream);
    face(s, f, a, b, -1.2, sill, grey);
    room(o, f, a, b, sill, head, -entry.depth, SHOP.cafe, .92, near, entry.u, entry.width);
    if (near) {
      // Two bicycles park close to the glass on Gyoen-dori, with
      // the walk signal 36 cm from the chamfer. Do not cover them.
      if (!front) for (const x of [4.55, 5.736, 6.952]) {
        f.box(s, x - .023, x + .023, sill, head, -.102, -.047, bronze, 11);
      }
      pendants(o, f, front ? [2.34, 3.89, 6.68] : [1, 4.03, 5.35, 6.8], head, -.074);
      if (front) {
        // The menu is attached to the fixed lights either side of
        // the door. Keep the door, headroom and the pavement clear.
        f.board(o.walls, 'Q', 10, 3.31, 3.9, 1.083, 1.917, -.118, .16);
        f.board(o.walls, 'Q', 18, 6.37, 6.91, .814, 1.58, -.118, .1);
        f.board(o.walls, 'Y', 3, 5.6, 5.824, 1.237, 1.461, -.117, .26);
        for (const x of [2.716, 6.21]) f.box(s, x - .021, x + .021, sill, head, -.135, -.078, bronze, 11);
      }
      for (const [x, u] of [[a + .05, entry.u - entry.width / 2 - .04], [entry.u + entry.width / 2 + .04, b - .05]]) {
        f.box(s, x, u, .663, .768, -.127, -.047, teak, 56);
      }
      awning(o, f, a - .07, b + .07, front ? 3.75 : 3.21, front ? .83 : .67, green);
      for (const x of [a - .217, b + .217]) {
        f.box(s, x - .096, x + .096, 2.59, 2.65, -.024, .141, bronze);
        face(lights(o), f, x - .077, x + .077, 2.545, 2.601, ivory, .105);
      }
    }
    let y = head;
    for (let j = 0; j < 3; j++) {
      const lo = 4.91 + j * 3.22, hi = lo + 1.94;
      face(s, f, 0, w, y, lo, cream);
      face(s, f, 0, l, lo, hi, cream);
      face(s, f, r, w, lo, hi, cream);
      panes(o, f, l, r, lo, hi, j === 2 ? -.12 : -.31, front ? 6 : 8, near, ocean, j !== 2);
      if (near && !j) {
        const pairs = front ? 3 : 4;
        pendants(o, f, Array.from({ length: pairs }, (_, k) => l + (k + .5) * (r - l) / pairs), hi, -.16);
      }
      if (near) {
        f.box(s, .004, w - .004, lo - .062, lo, -.012, .039, buff, 56);
        f.box(s, .004, w - .004, hi, hi + .059, -.012, .046, buff, 56);
      }
      y = hi;
    }
    face(s, f, 0, w, y, 13.9, chalk);
    f.box(s, 0, w, 13.9, 14.45, -.16, 0, chalk, 27);
    if (front) {
      f.box(s, 1.72, 6.96, 4.104, 4.872, .01, .176, black);
      f.board(o.walls, 'H', 8, 2.809, 5.871, 4.139, 4.837, .188, .91);
      for (const u of [1.835, 5.956]) face(lights(o), f, u, u + .889, 4.383, 4.593, warm, .193);
      f.box(s, .42, w - .42, 13.343, 14.409, 0, .14, chalk);
      f.board(o.walls, 'N', 117, .49, 2.72, 13.397, 14.365, .158, .3);
      f.board(o.walls, 'F', 32, 2.759, w - .49, 13.397, 14.365, .158, .31);
      hoarding(o, f, near);
      if (near) for (const u of [1.271, 7.143]) {
        bar(o.low, f.p(u, 4.41, 0), f.p(u, 4.609, .467), .022, .025, 6, silver);
        bar(o.low, f.p(u, 4.631, .467), f.p(u, 4.464, .473), .09, .126, 9, zinc);
        lights(o).tube(f.x(u, .476), f.z(u, .476), f.zero + 4.432, f.zero + 4.464, .095, .095, 8, ivory);
      }
    } else {
      sign(o, f, 'H', 8, 2.02, 5.9, 3.64, 4.54, .134, .85);
      sign(o, f, 'H', 8, 1.12, 5, 7.2, 8.01, .134, .75);
    }
  }
  for (const f of sides.slice(2)) face(s, f, 0, f.L, -1.2, 13.9, buff);
}

// A cup and three strokes of steam on the two round enamel signs.
function coffeeMark(o: HouseOut, f: Plane, x: number) {
  const y = 5.74, s = lights(o), d = .107;
  const point = (u: number, h: number) => f.p(x + u, y + h, d);
  s.quad(point(-.11, -.132), point(.069, -.132), point(.128, .049), point(-.166, .049), warm);
  face(s, f, x - .163, x + .131, y - .187, y - .161, warm, d);
  for (const [u, a, v, b] of [[.127, .04, .208, .029], [.208, .029, .189, -.049], [.189, -.049, .103, -.083]]) {
    bar(s, point(u, a), point(v, b), .012, .012, 5, warm);
  }
  for (const u of [-.1, -.017, .066]) {
    bar(s, point(u, .085), point(u + .022, .145), .009, .012, 4, ivory);
    bar(s, point(u + .022, .145), point(u, .198), .012, .007, 4, ivory);
  }
}

function narrow(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids, f = sides[1], a = .27, b = f.L - .17;
  for (const i of [0, 2, 3, 4]) {
    const side = sides[i];
    face(s, side, 0, side.L, -1.2, 9.8, i === 0 ? black : slate);
  }
  face(s, f, 0, a, -1.2, 7.28, teak);
  face(s, f, b, f.L, -1.2, 7.28, black);
  const entry = NICHOME.narrow;
  face(s, f, a, b, -1.2, entry.sill, grey);
  room(o, f, a, b, entry.sill, 3.04, -entry.depth, SHOP.cafe, .94, near, entry.u, entry.width);
  face(s, f, a, b, 3.04, 3.76, black);
  panes(o, f, a, b, 3.76, 6.28, -.29, 3, near, ocean, true);
  face(s, f, a, b, 6.28, 7.28, black);
  sign(o, f, 'H', 9, .174, f.L - .076, 6.36, 7.145, .164, 1);
  face(s, f, 0, f.L, 7.28, 7.76, slate);
  face(s, f, 0, .48, 7.76, 9.075, slate);
  face(s, f, f.L - .48, f.L, 7.76, 9.075, slate);
  panes(o, f, .48, f.L - .48, 7.76, 9.075, -.11, 2, near, blind);
  face(s, f, 0, f.L, 9.075, 9.8, slate);
  if (!near) return;
  awning(o, f, a - .08, b + .062, 3.08, .55, black);
  // Slim downlights over the fixed glass, painted menu, opening
  // hours and a notice. Nothing stands out on the pedestrian strip.
  for (const x of [.499, 1.57, 2.687]) {
    f.box(o.low, x - .077, x + .077, 2.988, 3.07, .306, .425, slate);
    f.box(lights(o), x - .058, x + .058, 2.972, 2.99, .326, .405, ivory, 43);
  }
  for (const x of [.503, 1.58, 2.651]) for (const t of [-.044, 0, .044]) {
    face(o.low, f, x + t - .009, x + t + .009, 2.944, 3.068, silver, .556);
  }
  f.board(o.walls, 'Q', 10, 2.466, 2.968, .721, 1.43, -.279, .19);
  f.board(o.walls, 'Y', 3, 2.492, 2.75, 1.747, 2.005, -.279, .11);
  f.board(o.walls, 'Y', 7, 2.767, 2.979, 1.78, 1.992, -.279, .095);
  f.board(o.walls, 'Q', 13, .349, .675, 1.156, 1.617, -.279, .17);
  for (const [l, r] of [[a + .047, .7], [2.44, b - .043]]) f.box(s, l, r, 2.41, 2.495, -.291, -.224, black, 56);
  f.box(s, a + .041, b - .041, 5.847, 5.926, -.282, -.201, black, 56);
  pendants(o, f, [.68, 1.68, 2.69], 6.26, -.147);
  for (let i = 0; i < 16; i++) {
    const h = .37 + i * .395;
    face(o.low, f, .015, a, h, h + .009, black, .006);
  }
  const side = sides[0];
  for (const plane of [side, sides[2]]) {
    const x = plane === side ? .62 : plane.L - .63;
    for (const [d, r, c] of [[.066, .49, silver], [.077, .46, black], [.088, .372, amber], [.098, .317, dark]] as const) {
      disc(s, plane.x(x, d), f.zero + 5.74, plane.z(x, d), plane.nx, plane.nz, r, 18, c);
    }
    coffeeMark(o, plane, x);
  }
}

// A punched office window. The front bays have a central metal stile,
// the windows facing the park have a narrower light above the transom.
// Draw just the glass in the city's upper-storey system, so the panes
// behind those frames reflect the street and show blinds and desks.
function officeWindow(o: HouseOut, f: Plane, u: number, y: number, w: number, h: number, d: number,
  side: boolean, near: boolean, seed: number) {
  const a = u - w / 2, b = u + w / 2, lo = y - h / 2, hi = y + h / 2, s = o.solids;
  const depth = near ? d : 0, ground = 3.4;
  o.walls.add(f.x(b, depth), f.z(b, depth), f.x(a, depth), f.z(a, depth),
    f.zero + lo, f.zero + hi, f.zero + hi, f.zero + lo - .72 - ground, 0, w,
    { front: FRONT.curtain, seed, bays: 1, storeys: 2, ground, storey: 3.29,
      has: HAS.lively, colour: pack565('#365363'), age: 1 });
  if (!near) return;
  reveal(s, f, a, b, lo, hi, d, grey);
  if (side) {
    const q = hi - .63;
    f.box(s, a, b, q - .043, q + .043, d, d + .077, black, 56);
    face(s, f, u - .035, u + .035, q + .046, hi, bronze, d + .045);
  } else {
    f.box(s, u - .031, u + .031, lo, hi, d, d + .056, black, 11);
  }
  f.box(s, a - .03, b + .03, lo - .048, lo + .008, d + .01, .037, silver, 59);
}

function facade(o: HouseOut, f: Plane, near: boolean, side: boolean) {
  const s = o.solids, material = side ? ashlar : porcelain, sill = 9.58, step = 3.29;
  let y = 8.1;
  for (let j = 0; j < 7; j++) {
    const centre = sill + j * step, lo = centre - 1.032, hi = centre + 1.032;
    face(s, f, 0, f.L, y, lo, material);
    let edge = 0;
    for (let i = 0; i < 6; i++) {
      if (!side && !j && (i === 2 || i === 3)) continue;
      const u = side ? (i < 2 ? 3.08 + 2.87 * i : 10.19 + 3.51 * (i - 2)) : 2.077 + 3.35 * i;
      const vent = side && i < 2;
      if (vent && (j < 2 || j > 3)) continue;
      const w = vent ? .955 : side ? 2.416 : 1.91;
      face(s, f, edge, u - w / 2, lo, hi, material);
      if (vent) {
        face(s, f, u - w / 2, u + w / 2, lo, hi, slate);
        if (near) for (let k = 0; k < 10; k++) {
          const v = lo + .137 + k * .2;
          face(o.low, f, u - w / 2, u + w / 2, v, v + .051, silver, .026);
        }
      } else {
        officeWindow(o, f, u, centre, w, hi - lo, -.176, side, near, 186 + j * 31 + i + (side ? 9 : 0));
      }
      edge = u + w / 2;
    }
    face(s, f, edge, f.L, lo, hi, material);
    y = hi;
  }
  face(s, f, 0, f.L, y, 31.75, material);
  f.box(s, .008, f.L - .008, 31.42, 31.75, 0, .179, grey, 59);
  if (!near) return;
  if (side) {
    for (const [i, letter] of [...'GATE'].entries()) {
      raisedLabel(o, f, letter, 1.105, .823, 30.32 - 1.076 * i, .883, .033, silver, .57, .8);
    }
    return;
  }
  for (let i = 0; i <= 6; i++) {
    const x = .402 + 3.35 * i;
    face(o.low, f, x, x + .017, 8.1, 31.42, slate, .013);
  }
  for (let i = 0; i < 7; i++) {
    const v = 8.258 + i * step;
    face(o.low, f, 0, f.L, v, v + .018, grey, .013);
  }
}

function pediment(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, centre = 9.83, lo = 8.1, hi = 9.8;
  const left = 5.883, right = 13.777;
  f.box(s, .01, f.L - .01, 6.27, lo, 0, .22, stone);
  const point = (x: number, y: number) => f.p(x, y, .22);
  s.tri(point(left, lo), point(right, lo), point(centre, hi), stone);
  for (const [x, h, u, k] of [[left, lo, centre, hi], [centre, hi, right, lo]]) {
    s.quad(f.p(x, h, .22), f.p(u, k, .22), f.p(u, k + .135, .22), f.p(x, h + .135, .22), grey);
    s.quad(f.p(x, h + .135, .22), f.p(u, k + .135, .22), f.p(u, k + .135, 0), f.p(x, h + .135, 0), grey);
    if (near) s.quad(f.p(x, h + .116, .258), f.p(u, k + .116, .258),
      f.p(u, k + .206, .258), f.p(x, h + .206, .258), silver);
  }
  if (!near) return;
  for (const [a, b] of [[.03, left], [right, f.L - .03]]) {
    f.box(s, a, b, 8.042, 8.228, .208, .285, grey);
  }
  for (const v of [6.23, 6.39, 6.526]) f.box(s, .041, f.L - .041, v, v + .074, .188, .316, grey, 57);
  for (let j = -2; j <= 2; j++) {
    const x = centre + j * 1.024;
    f.box(s, x - .398, x + .398, 6.911, 7.683, .219, .279, grey);
    f.box(s, x - .327, x + .327, 6.985, 7.603, .279, .29, stone);
    disc(s, f.x(x, .301), f.zero + 7.293, f.z(x, .301), f.nx, f.nz, .195, 12, grey);
  }
  f.box(s, centre - .499, centre + .499, 8.1, 9.014, .218, .305, grey);
  raisedLabel(o, f, 'G', centre, .684, 8.575, .685, .306, chalk, .26, .7);
}

function entranceFinish(o: HouseOut, f: Plane) {
  const s = o.low, y = NICHOME.lobby.sill + .006;
  // Dark diamond inserts in the stone, and the three light panels
  // along the ceiling leading to the pair of glazed doors.
  for (let k = 0; k < 9; k++) {
    const u = 6.647 + k * .8;
    s.quad(f.p(u - .071, y, -.46), f.p(u, y, -.386), f.p(u + .071, y, -.46), f.p(u, y, -.534), slate);
    f.box(s, u - .004, u + .004, y - .004, y - .002, -.94, 0, grey, 16);
  }
  for (const x of [7.18, 8.143, 9.104]) {
    f.box(s, x - .479, x + .479, 3.289, 3.394, -.905, -.181, black);
    f.box(lights(o), x - .428, x + .428, 3.274, 3.293, -.885, -.24, ivory, 32);
  }
  f.box(s, 6.304, 6.559, 1.237, 1.902, -.902, -.831, silver, 11);
  for (let k = 0; k < 7; k++) {
    const bottom = 1.27 + k * .09;
    face(s, f, 6.331, 6.531, bottom, bottom + .056, k === 5 ? amber : grey, -.822);
  }
  // Planting in the slim vertical reveal, in lapped sprays.
  for (let i = 0; i < 35; i++) {
    const h = .545 + .159 * i, x = 11.582 + ((i * 17) % 7 - 3) * .073, d = -.839 + (i % 4) * .015;
    const sign = x > 11.58 ? -1 : 1, leaf = i % 3 ? laurel : privet;
    s.tri(f.p(x - .086, h + .15, d), f.p(x + .273 * sign, h - .161, d + .049), f.p(x + .087, h + .132, d), leaf);
    s.tri(f.p(x - .082, h + .094, d), f.p(x - .099 * sign, h - .195, d + .096), f.p(x + .068, h + .125, d), laurel);
  }
}

function officeEntrance(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids, a = 6.276, b = 13.428;
  const { lobby, pharmacy } = NICHOME, { sill } = lobby;
  // Recessed lobby and a tall split panel by its planting.
  face(s, f, a, b, -1.2, sill, grey);
  if (near) {
    reveal(s, f, a, b, sill, 6.27, -.94, grey);
    face(s, f, a, a + .397, sill, 6.27, black, -.94);
    room(o, f, a + .397, 9.585, sill, 3.282, -lobby.depth, HALL.stone, .57, near, lobby.u, lobby.width, -.94);
    face(s, f, a + .397, 9.585, 3.282, 6.27, black, -.94);
    face(s, f, 9.585, b, sill, 6.27, black, -.94);
    face(s, f, 11.228, 11.932, .43, 6.171, green, -.896);
    entranceFinish(o, f);
    for (const x of [7.18, 8.143, 9.104]) face(lights(o), f, x - .431, x + .431, 3.295, 3.546, ivory, -.905);
    for (const x of [10.596, 12.45]) face(s, f, x, x + .023, sill, 6.27, bronze, -.919);
  } else face(s, f, a, b, sill, 6.27, dark);

  // The grooved piers, two of them on either side of the chemist.
  const piers = [[0, 1.025], [5.302, a], [b, 14.425], [20.117, f.L]];
  for (const [x, u] of piers) {
    face(s, f, x, u, -1.2, 6.27, stone);
    if (!near) continue;
    f.box(s, x, u, .313, 5.846, 0, .079, stone);
    for (let i = 0; i < 8; i++) {
      const v = x + (u - x) * (.08 + i * .12);
      face(o.low, f, v, v + .021, .887, 5.693, grey, .097);
    }
    f.box(s, x - .024, u + .024, .151, .86, 0, .118, grey);
    for (const h of [.88, 5.768, 5.912, 6.043]) f.box(s, x - .042, u + .042, h, h + .133, 0, .164, stone);
    const m = (x + u) / 2;
    disc(s, f.x(m, .14), f.zero + 5.082, f.z(m, .14), f.nx, f.nz, .256, 10, bronze);
    disc(lights(o), f.x(m, .165), f.zero + 5.082, f.z(m, .165), f.nx, f.nz, .197, 10, warm);
  }
  const left = 1.025, right = 5.302;
  face(s, f, left, right, -1.2, .221, grey);
  face(s, f, left, right, .221, 4.513, slate, near ? -2.7 : 0);
  face(s, f, left, right, 4.513, 6.27, stone);
  if (near) {
    reveal(s, f, left, right, .221, 4.513, -2.7, grey);
    for (const d of [-.89, -2.07]) f.box(lights(o), 2.58, 3.81, 4.466, 4.511, d - .094, d + .094, ivory, 59);
    for (let i = 0; i < 23; i++) {
      const v = .415 + i * .172;
      face(o.low, f, left, right, v, v + .024, black, -2.678);
    }
  }
  const l = 14.425, r = 20.117;
  face(s, f, l, r, -1.2, pharmacy.sill, grey);
  room(o, f, l, r, pharmacy.sill, 3.62, -pharmacy.depth, SHOP.drugs, 1, near, pharmacy.u, pharmacy.width);
  face(s, f, l, r, 3.62, 4.871, black);
  sign(o, f, 'H', 3, l + .018, r - .018, 3.654, 4.848, .128, .9);
  panes(o, f, l, r, 4.871, 6.27, -.094, 3, near, dark);
}

function office(o: HouseOut, sides: Plane[], near: boolean) {
  const s = o.solids, f = sides[0], side = sides[7];
  officeEntrance(o, f, near);
  pediment(o, f, near);
  facade(o, f, near, false);
  face(s, side, 0, side.L, -1.2, 8.1, ashlar);
  facade(o, side, near, true);
  for (const p of sides.slice(1, 6)) face(s, p, 0, p.L, -1.2, 31.75, grey);
  const back = sides[6];
  face(s, back, 0, back.L, 2.65, 31.75, grey);
  let edge = 0;
  for (const entry of [NICHOME.rear, NICHOME.delivery, NICHOME.stair]) {
    const a = entry.u - entry.width / 2 - .16, b = entry.u + entry.width / 2 + .16;
    face(s, back, edge, a, -1.2, 2.65, grey);
    face(s, back, a, b, -1.2, entry.sill, slate);
    room(o, back, a, b, entry.sill, 2.65, -entry.depth, HALL.stone, .19, near, entry.u, entry.width);
    if (near) back.box(s, a, b, 2.65, 2.76, 0, .406, zinc);
    edge = b;
  }
  face(s, back, edge, back.L, -1.2, 2.65, grey);
  // The last storey steps back from both cornices. The survey gives
  // the ridge height. Glass occupies the upper part of its dark walls.
  f.box(s, .572, f.L - .59, 31.75, 34.9, -30.107, -.675, slate, 31);
  const top = (p: Plane, start: number, step: number, count: number, d: number) => {
    for (let i = 0; i < count; i++) {
      const a = start + i * step;
      face(s, p, a, a + 2.245, 32.37, 33.897, ocean, d);
      if (near) face(s, p, a + 1.108, a + 1.142, 32.37, 33.897, black, d + .028);
    }
  };
  top(f, 2.65, 3.31, 5, -.642);
  top(side, 9.1, 3.52, 4, -.545);
}

export function addNichome(out: HouseOut, kind: Nichome, points: number[], zero: number, near: boolean) {
  const sides = [];
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length, ax = points[i], az = points[i + 1], bx = points[j], bz = points[j + 1];
    sides.push(new Plane(ax, az, bx, bz, zero, Math.hypot(ax - bx, az - bz)));
  }
  crown(out.solids, points, zero + (kind === 'office' ? 31.75 : kind === 'narrow' ? 9.8 : 13.9));
  if (kind === 'office') office(out, sides, near);
  else if (kind === 'narrow') narrow(out, sides, near);
  else chamfer(out, sides, near);
}
