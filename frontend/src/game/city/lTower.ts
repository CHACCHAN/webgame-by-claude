// Shinjuku L Tower. Keep the original ground-floor fronts, room slots,
// street signs and footprint, then build the three levels above them.
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { HALF, threshold } from './lDeckPlan';
import { atrium } from './lTowerAtrium';
import { joint, L_TOWER, lTowerSides } from './lTowerPlan';
import { edge, elevation, METAL } from './lTowerSkin';
import type { V3 } from './mesh';
import { redLamps } from './redlamps';
import { Assembly, slab } from './tochoStone';

function terrace(a: Assembly, b: Building, outline: number[], starts: number[]) {
  const deck = L_TOWER.terrace, n = b.walls.length;
  const points = Array.from({ length: n }, (_, i): V3 => [outline[2 * i], deck, outline[2 * i + 1]]);
  // The low roof pieces stop short of two edges. Carry a continuous
  // slab under all the steps and out to the surveyed ground-floor walls.
  a.roof(points, METAL.stone);
  const plain = (k: number) => {
    const p = points[k % n], q = points[(k + 1) % n];
    return Math.hypot(p[0] - q[0], p[2] - q[2]) < 3 || starts[k % n] > deck - 2.8;
  };
  for (let i = 0; i < n; i++) {
    const [x, , z] = points[i], [u, , v] = points[(i + 1) % n];
    const f = edge([x, z], [u, v]), low = starts[i];
    const width = f.L;
    if (plain(i)) slab(a.out, f, 0, width, low, deck, METAL.stone);
    else {
      const seats = Math.max(2, Math.round(width / 1.55));
      // The survey takes the wall below ground. Let the stone take
      // that depth. A second room there leaked light below the sill.
      const floor = Math.max(38.58, low);
      a.pane(f, 0, width, floor, deck, seats, 641 + i, -.087, '#354040');
      f.box(a.out.solids, 0, width, low, floor + .72, -.09, 0, METAL.stone, 24);
      f.box(a.out.solids, 0, width, deck - .93, deck, -.093, 0, METAL.stone, 40);
      for (let j = 0; j <= seats; j += a.near ? 1 : seats) {
        const t = width * j / seats;
        // (its end lies in the plane of the stone round the corner: of the same look there)
        const stone = !j && plain(i + 1) || j === seats && plain(i + n - 1);
        f.box(a.out.solids, Math.max(0, t - .12), Math.min(width, t + .12), low, deck - .93, -.092, .024, stone ? METAL.stone : METAL.post, 11);
      }
    }
  }
}

// Continue the lobby glazing around the projecting west bay. A
// continuous transom separates it from the folded metal above. Only
// the last two sides taper, from 51.7 m to 48.4 m at the outside point.
function westBay(a: Assembly, p: V3, q: V3, seed: number) {
  const f = edge([p[0], p[2]], [q[0], q[2]]), y = L_TOWER.terrace;
  const bays = Math.max(1, Math.round(f.L / 1.55)), head = y + 3.34;
  a.pane(f, 0, f.L, y, head, bays, seed, -.078, '#29373d');
  f.box(a.out.solids, 0, f.L, y, y + .52, -.08, 0, METAL.panel, 24);
  f.box(a.out.solids, 0, f.L, head - .08, head, -.08, 0, METAL.sill, 40);
  for (let i = 0; i <= bays; i += a.near ? 1 : bays) {
    const t = i * f.L / bays;
    f.box(a.out.solids, Math.max(0, t - .042), Math.min(f.L, t + .042),
      y + .52, head - .08, -.08, 0, METAL.post, 11);
  }
  const at = (u: number, h: number) => f.p(u, h, 0);
  const l = at(0, q[1] - .17), r = at(f.L, p[1] - .17);
  a.out.solids.quad(at(0, head), at(f.L, head), r, l, METAL.panel);
  a.out.solids.quad(l, r, p, q, METAL.post);
}

// The parapet is a tapered strip between the outside wall and the
// paving. Open both faces and close the short cut ends of the strip.
function parapet(a: Assembly, p: V3[]) {
  const y = L_TOWER.terrace;
  const cut = (v: number): [V3, V3] => {
    const [, , z] = threshold(v);
    const at = (l: V3, r: V3): V3 => [l[0] + (z - l[2]) / (r[2] - l[2]) * (r[0] - l[0]), l[1], z];
    return [at(p[0], p[3]), at(p[1], p[2])];
  };
  const [a0, b0] = cut(-HALF), [a1, b1] = cut(HALF);
  for (const strip of [[p[0], p[1], b0, a0], [a1, b1, p[2], p[3]]]) {
    a.roof(strip, METAL.sill);
    for (let i = 0; i < 4; i++) {
      const l = strip[i], r = strip[(i + 1) % 4];
      const f = edge([l[0], l[2]], [r[0], r[2]]);
      slab(a.out, f, 0, f.L, y, l[1], METAL.joint);
    }
  }
}

function roofs(a: Assembly, b: Building) {
  for (const [k, r] of b.roofs.entries()) {
    if (r.y[0] === 83) continue; // already part of the terrace
    const points = Array.from({ length: r.ring.length / 2 }, (_, i): V3 => {
      const [x, z] = joint(b, k, i);
      return [x, (b.base + (r.y[i] ?? r.y[0])) / 10, z];
    });
    if (k === 14 && a.out.lDeck) {
      parapet(a, points);
      continue;
    }
    // The triangular bay facing west has a sloping roof.
    if (k === 29) a.out.solids.tri(points[0], points[2], points[1], METAL.post);
    else a.roof(points, k === 28 ? METAL.glass : [10, 12, 26, 35].includes(k) ? METAL.membrane : METAL.sill);
    // The two top roofs have deep and shallow wells, 6.5 and 0.4 m.
    const rim = k === 35 || k === 10 ? L_TOWER.roof : k === 12 ? L_TOWER.shoulder : k === 26 ? L_TOWER.step : 0;
    if (rim || r.y[0] === 88) {
      for (let i = 0; i < points.length; i++) {
        const p = joint(b, k, i), q = joint(b, k, (i + 1) % points.length);
        const f = rim ? edge(q, p) : edge(p, q);
        slab(a.out, f, 0, f.L, rim ? points[i][1] : L_TOWER.terrace, rim || points[i][1], METAL.joint);
      }
    }
    if (k !== 4 && k !== 29) continue;
    for (const i of k === 4 ? [1, 3] : [0, 1]) {
      westBay(a, points[i], points[(i + 1) % points.length], 384 + 4 * k + i);
    }
  }
}

// The existing red lights sit 1.2 m above the roof corners or project
// from a joint between two storeys. Give each a physical seat.
function lamps(a: Assembly, b: Building) {
  const lights: number[] = [], s = a.out.solids;
  redLamps(b, lights);
  for (let i = 0; i < lights.length; i += 4) {
    const x = lights[i], y = lights[i + 1], z = lights[i + 2];
    if (y > L_TOWER.roof) {
      s.tube(x, z, L_TOWER.roof - .08, y - .26, .077, .061, 5, METAL.post);
      s.tube(x, z, L_TOWER.roof - .11, L_TOWER.roof + .09, .15, .125, 5, METAL.sill, true);
    }
    s.tube(x, z, y - .3, y - .15, .13, .125, 6, METAL.shade, true);
    s.tube(x, z, y - .15, y - .04, .085, .077, 6, METAL.collar, true);
  }
}

export function addLTower(out: HouseOut, b: Building, outline: number[], starts: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, 0, 0);
  terrace(a, b, outline, starts);
  roofs(a, b);
  atrium(a, b);
  lTowerSides(b).forEach(({ from, to, low, top }, i) => elevation(a, edge(from, to), low, top, 50 * i + 781));
  lamps(a, b);
}
