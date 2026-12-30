// 09LD1639, the crossing from L Tower to HALC. Positions are in metres
// from tile -3_1/11, with elevations above sea level. The ground walker
// uses the same lines as the vehicle stops. Keep those pure arithmetic.
import type { Tile } from './format';
import { isLTower, L_TOWER } from './lTowerPlan';
import type { V3 } from './mesh';

const HALC = [17045, 8439, 16406, 8827, 16262, 8901, 10154, 7738, 9626, 7492, 9065, 7090,
  8426, 6506, 6717, 4763, 6924, 3898, 10165, 4515, 10384, 3335, 16265, 4506];
const EDGE = [5680, 8776, 5720, 8758, 5889, 11579, 5845, 11540];

export function hasLDeck(x: number, z: number, tile: Tile) {
  if (x !== -1152 || z !== 768) return false;
  const hall = tile.buildings[14], tower = tile.buildings[16];
  return !!hall && !!tower && hall.base === 362 && hall.height === 341 && hall.storeys === 8 &&
    hall.ring.length === HALC.length && HALC.every((v, i) => hall.ring[i] === v) &&
    isLTower(tower) && tower.roofs[14].ring.length === EDGE.length &&
    EDGE.every((v, i) => tower.roofs[14].ring[i] === v);
}

export function axis(x: number, z: number, east: number, south: number) {
  const length = Math.sqrt(east * east + south * south), dx = east / length, dz = south / length;
  return {
    dx, dz,
    p: (u: number, v: number, y: number): V3 => [x + dx * u - dz * v, y, z + dz * u + dx * v],
    u: ([a, , b]: V3) => (a - x) * dx + (b - z) * dz,
    v: ([a, , b]: V3) => (b - z) * dx - (a - x) * dz,
  };
}

export type Axis = ReturnType<typeof axis>;
export const BRIDGE = axis(60.244, 96.935, 24.935, -16.701);
export const HALF = 3.95, END = 36, LEVEL = 44.5, LANDING = 44.89;
export const SPAN = [2.32, 11, 31.25, END];
export const bridgeY = (u: number) => LEVEL + (LANDING - LEVEL) * Math.max(0, Math.min(1, (u - 11) / 20.25));
export const top = (u: number, v: number) => BRIDGE.p(u, v, bridgeY(u));

// Intersect the oblique span with the outside of the low wall on
// L Tower's terrace. The pavement changes height by 20 cm here.
export function threshold(v: number): V3 {
  const p = BRIDGE.p(0, v, L_TOWER.terrace), m = 1.69 / 28.21;
  const t = (57.2 + m * (p[2] - 87.58) - p[0]) / (BRIDGE.dx - m * BRIDGE.dz);
  return BRIDGE.p(t, v, L_TOWER.terrace);
}

// The western tower and stairs stand back from the kerb of the game
// street, which is wider than in the overhead survey. See l-deck.md.
export const LIFT = axis(67.2, 101.58, 10, -.83);
export const LX = 1.74, LZ = 1.78, LIFT_TOP = 48.35;
export const liftCorner = (side: number) => LIFT.p(LX * side, -LZ, LEVEL);
export const liftAt = (side: number) => BRIDGE.u(liftCorner(side));

// Distances along the same axis as the open flight. The beginning and
// end of the canopy's rise differ from the ones under the passengers.
export interface Covered {
  foot: number;
  start: number;
  end: number;
  roofStart: number;
  roofEnd: number;
  roofLip: number;
  // Spring line above each landing. The crown is another 33 cm up.
  low: number;
  high: number;
}
export interface Steps {
  line: Axis;
  half: number;
  // End of each flight, elevation, and number of risers. Flat
  // landings are explicit so no additional riser appears there.
  flights: [number, number, number][];
  top: number;
  covered: Covered | null;
  solid: number;
  arrival?: number;
}
export const WEST: Steps = {
  line: axis(55.914, 79.447, 9.23, 9.41), half: 1.2,
  flights: [[0, 38.01, 0], [3.64, 40.13, 13], [4.58, 40.13, 0],
    [8.36, 42.4, 14], [9.31, 42.4, 0], [12.9, LEVEL, 13]],
  top: LEVEL, covered: null, solid: 8.36,
};
export const NORTH: Steps = {
  line: axis(74.93, 63.38, 9.88, 10.79), half: 2,
  flights: [[0, 38.09, 0], [3.96, 40.35, 14], [5.12, 40.35, 0],
    [9.13, 42.7, 14], [10.19, 42.7, 0], [13.97, LANDING, 13]],
  top: LANDING, solid: 9.13,
  covered: { foot: -2.08, start: 1, end: 12.68, roofStart: .16, roofEnd: 11.87, roofLip: 15.64, low: 3.08, high: 3.06 },
};

// The stairs meet the span at an angle. Clip the top landing to the
// beam, not to a perpendicular line through the middle of the flight.
export function meets(stairs: Steps, v: number) {
  const f = stairs.line;
  const u = (-HALF - BRIDGE.v(f.p(0, v, 0))) / (f.dz * BRIDGE.dx - f.dx * BRIDGE.dz);
  return { u, along: BRIDGE.u(f.p(u, v, stairs.top)) };
}

// The west bearing is tucked back towards the terrace. A pair over
// the middle of this pavement interrupts both signal approaches.
export const SUPPORTS = [4.45, 34.2], BEAMS = [-2.34, 2.34], POST = .43;
export type Edge = (x: number, z: number, u: number, v: number, height: number, buffer?: number) => void;

export function deckFeet(put: Edge, inside?: (ring: number[]) => void, core?: Edge) {
  const wall = (f: Axis, a: number, b: number, w: number, y: number, buffer = .04) => {
    const p = f.p(a, -w, y), q = f.p(b, -w, y), r = f.p(b, w, y), t = f.p(a, w, y);
    inside?.([p, q, r, t].flatMap(([x, , z]) => [x, z]));
    // Leave the pavement itself unbroken. Ways looks for a path on
    // either side of what stands there, including the building side.
    // The four edges keep the corners square. Three capsules down the
    // middle close the strip for its full width (also on a diagonal).
    if (core) for (const v of [-w / 2, 0, w / 2]) {
      const l = f.p(a + w / 2, v, 0), h = f.p(b - w / 2, v, 0);
      core(l[0], l[2], h[0], h[2], w / 2);
    }
    for (const [l, h] of [[p, q], [q, r], [r, t], [t, p]]) put(l[0], l[2], h[0], h[2], y, buffer);
  };
  const base = (s: Steps) => {
    const [start, ground] = s.flights[0];
    const [, head] = s.flights.find(([stop]) => stop === s.solid)!;
    wall(s.line, start, s.solid, s.half, head);
    if (s.covered) {
      const foot = s.line.p(s.covered.foot, 1, 0);
      wall(axis(foot[0], foot[2], s.line.dx, s.line.dz), 0, start - s.covered.foot, 1, ground + 1);
    }
  };
  const post = (f: Axis, u: number, v: number, h: number) => {
    // A circumscribed octagon around the foot of each pier.
    const k = POST * (Math.sqrt(2) - 1);
    const rim = [[POST, -k], [POST, k], [k, POST], [-k, POST], [-POST, k], [-POST, -k], [-k, -POST], [k, -POST]];
    const pts = rim.map(([a, b]) => f.p(u + a, v + b, h));
    inside?.(pts.flatMap(([x, , z]) => [x, z]));
    if (core) {
      const [x, , z] = f.p(u, v, h);
      // Pedestrian avoidance applies each repulsion independently.
      // One round body keeps the turn smooth beside a pier. Leave a
      // chord allowance, as for the lift doors.
      core(x, z, x, z, POST + .211);
      return;
    }
    pts.forEach(([a, , b], i) => {
      const [c, , d] = pts[(i + 1) % pts.length];
      put(a, b, c, d, h);
    });
  };
  return { wall, post, base };
}

// Keep the room under the upper flight open. The low part is boxed in.
// Do not add a wall across either carriageway, even up at soffit level.
export function lDeckBodies(put: Edge, inside?: (ring: number[]) => void, core?: Edge) {
  const { wall, post, base } = deckFeet(put, inside, core);
  // Allow for the chords between half-second pedestrian poses around
  // the northeast corner of the lift. The metal housing is square.
  wall(LIFT, -LX, LX, LZ, LIFT_TOP, .245);
  base(WEST);
  base(NORTH);
  for (const u of SUPPORTS) for (const v of BEAMS) post(BRIDGE, u, v, bridgeY(u) - 1.15);
}

// For Covers only. Use the centre of each 2 m cell. The street and its
// wheels still use the original road lattice, including under a landing.
export function lDeckAt(x: number, z: number) {
  const p: V3 = [x, 0, z];
  const u = BRIDGE.u(p), v = BRIDGE.v(p);
  if (Math.abs(v) <= HALF && u <= END) {
    const edge = BRIDGE.u(threshold(v));
    if (u >= edge) {
      if (u >= SPAN[0]) return bridgeY(u);
      // The joint fans out from the north side of the entrance. Use
      // the same diagonal as the pair of top triangles.
      const t = (u - edge) / (SPAN[0] - BRIDGE.u(threshold(-HALF)));
      const q = (u - SPAN[0]) / (SPAN[0] - BRIDGE.u(threshold(HALF)));
      return L_TOWER.terrace + (LEVEL - L_TOWER.terrace) * Math.min(t, 1 + q);
    }
  }
  const a = LIFT.u(p), b = LIFT.v(p);
  if (Math.abs(a) <= LX && Math.abs(b) <= LZ) return LIFT_TOP;
  if (v >= HALF && u >= liftAt(-1) && u <= liftAt(1) && b <= -LZ) return LEVEL;
  return stepsAt(WEST, p) || stepsAt(NORTH, p);
}

export function stepsAt(stair: Steps, p: V3) {
  const { line, flights, half, covered } = stair, w = line.v(p), s = line.u(p);
  if (Math.abs(w) > half) return 0;
  // The short, level roof projects beyond the upper stair on the south.
  if (covered && w >= .17 && w <= 1.93 && s >= covered.foot && s <= covered.roofLip) {
    const low = flights[0][1] + covered.low, high = stair.top + covered.high;
    const t = (s - covered.roofStart) / (covered.roofEnd - covered.roofStart);
    return low + .19 + Math.max(0, Math.min(1, t)) * (high - low);
  }
  if (s < flights[0][0] || s > (stair.arrival ?? meets(stair, w).u)) return 0;
  for (let i = 1; i < flights.length; i++) {
    const [start, foot] = flights[i - 1], [end, head] = flights[i];
    if (s <= end) return foot + (head - foot) * (s - start) / (end - start);
  }
  return stair.top;
}
