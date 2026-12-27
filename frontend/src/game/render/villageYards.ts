import * as THREE from 'three';
import { KIRIFURI_TOWN as town } from '../track/kirifuriTown';
import { rng } from '../util/math';
import { Shape } from './roadside';
import { metalMaterial } from './structureMaterials';
import { PAVING } from './townStreets';

/**
 * What stands in the yards of the village by the lake and beside its hotel: the things a house has out of doors where the winters are long. A steel
 * shed in the back corner, the oil tank of the heating on its legs, a mesh fence or aluminium slats on the plot's back wall, the stands of the
 * washing poles, winter tyres, split wood and an outdoor unit along the end wall, aerials on the ridge, a car's roof on two posts, and behind some of the plots a kitchen garden with canes. By the hotel's east end wall, which one sees
 * from the race's finish: the water tank of plastic panels, the gas tank behind its fence, the kitchen's duct up to the roof and a row of outdoor units.
 * (Until 12-26 the houses stood on a bare lawn.)
 *
 * One mesh of the roadside's steel material (its shader is there already; no texture). Local frames are the models' (`tools/blender/props/town_house_a.py`: +Z the front door; the kitchen's step and the gas bottles lie at x 0.6…6, z −5.5…−4.5).
 */
type Finish = readonly [r: number, g: number, b: number, metalness: number, roughness: number];
const CREAM: Finish = [0.5, 0.47, 0.38, 0, 0.55], OLIVE: Finish = [0.16, 0.19, 0.14, 0, 0.55], SILVER: Finish = [0.4, 0.41, 0.41, 0, 0.6];
const ALU: Finish = [0.24, 0.23, 0.22, 0.4, 0.5], BRONZE: Finish = [0.045, 0.038, 0.032, 0.35, 0.55], DARK: Finish = [0.012, 0.013, 0.014, 0, 0.6];
const GREEN: Finish = [0.035, 0.11, 0.06, 0, 0.6], PANEL: Finish = [0.44, 0.45, 0.41, 0, 0.42], WHITE: Finish = [0.62, 0.62, 0.6, 0, 0.5];
const SOIL: Finish = [0.06, 0.043, 0.03, 0, 0.98], CANE: Finish = [0.26, 0.21, 0.11, 0, 0.8], LEAF: readonly Finish[] = [[0.05, 0.1, 0.03, 0, 0.9], [0.075, 0.125, 0.035, 0, 0.9], [0.035, 0.075, 0.03, 0, 0.9]];
const SMOKE: Finish = [0.05, 0.042, 0.036, 0, 0.2], ZINC: Finish = [0.36, 0.38, 0.38, 0.5, 0.45];

class Yard {
  private readonly c: number;
  private readonly s: number;
  constructor(private readonly shape: Shape, private readonly x: number, private readonly y: number, private readonly z: number, yaw: number) {
    this.c = Math.cos(yaw), this.s = Math.sin(yaw);
  }

  private at(x: number, y: number, z: number) {
    return new THREE.Vector3(this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c);
  }

  /** a box, its top falling from the back (`z0`) to the front by `fall` */
  box(paint: Finish, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, fall = 0, faces = 'fblrt') {
    this.shape.use(paint);
    const p = (i: number) => this.at(i & 1 ? x1 : x0, i & 2 ? (i & 4 ? y1 - fall : y1) : y0, i & 4 ? z1 : z0), inside = this.at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const quad = (a: number, b: number, c: number, d: number) => this.shape.quadFrom(inside, p(a), p(b), p(c), p(d), 0, y0);
    if (faces.includes('f')) quad(4, 5, 7, 6);
    if (faces.includes('b')) quad(0, 1, 3, 2);
    if (faces.includes('l')) quad(0, 4, 6, 2);
    if (faces.includes('r')) quad(1, 5, 7, 3);
    if (faces.includes('t')) quad(2, 3, 7, 6);
    if (faces.includes('u')) quad(0, 1, 5, 4);
  }

  /** a lying or standing round body along x (or y), its ends flat */
  round(paint: Finish, x: number, y: number, z: number, r: number, l: number, upright = false, sides = 10, ends: readonly number[] = [0, 1]) {
    this.shape.use(paint);
    const ring = (k: number, end: number) => {
      const a = (2 * Math.PI * k) / sides, u = Math.cos(a) * r, v = Math.sin(a) * r;
      return upright ? this.at(x + u, y + end * l, z + v) : this.at(x + end * l, y + u, z + v);
    };
    const mid = upright ? this.at(x, y + l / 2, z) : this.at(x + l / 2, y, z);
    for (let k = 0; k < sides; k++) this.shape.quadFrom(mid, ring(k, 0), ring(k + 1, 0), ring(k + 1, 1), ring(k, 1));
    // the ends: a fan of quads over every second corner
    for (const end of ends) for (let k = 1; k < sides - 2; k += 2) this.shape.quadFrom(mid, ring(0, end), ring(k, end), ring(k + 1, end), ring(k + 2, end));
  }
}

function shed(g: Yard, x: number, z: number, w: number, d: number, paint: Finish) {
  g.box(DARK, x + 0.03, x + w - 0.03, 0, 0.1, z + 0.03, z + d - 0.03);
  g.box(paint, x, x + w, 0.1, 1.9, z, z + d, 0.07);
  // the roof's rim, the two doors on their rail, a pull each
  g.box(ALU, x - 0.03, x + w + 0.03, 1.88, 1.95, z - 0.03, z + d + 0.07, 0.04, 'fblrtu');
  g.box(DARK, x + w / 2 - 0.012, x + w / 2 + 0.012, 0.16, 1.8, z + d, z + d + 0.006, 0, 'f');
  for (const u of [0.42, 0.58]) g.box(DARK, x + w * u - 0.02, x + w * u + 0.02, 0.8, 1.05, z + d, z + d + 0.012, 0, 'f');
  for (const u of [0.25, 0.75]) for (let k = -1; k < 2; k++) g.box(paint, x + w * u + k * 0.12 - 0.035, x + w * u + k * 0.12 + 0.035, 0.2, 1.78, z + d, z + d + 0.015, 0, 'flr');
}

/** the oil tank for the heating: a flat round-ended body on four legs, its gauge on top */
function oil(g: Yard, x: number, z: number) {
  g.box(CREAM, x, x + 0.44, 0.72, 1.4, z, z + 1.05, 0, 'fblrtu');
  g.box(CREAM, x + 0.07, x + 0.37, 0.64, 1.48, z + 0.02, z + 1.03, 0, 'fblrtu');
  for (const u of [0.04, 0.36]) for (const v of [0.08, 0.93]) g.box(CREAM, x + u, x + u + 0.04, 0, 0.75, z + v, z + v + 0.04);
  g.round(SILVER, x + 0.22, 1.48, z + 0.3, 0.04, 0.1, true, 6);
}

/** a car's roof on two posts at one side: arms and panels of smoked plastic, falling to the posts */
function carport(g: Yard, x: number, z: number, w: number, d: number) {
  for (const v of [0.12, 0.88]) {
    g.box(ALU, x, x + 0.1, 0, 2.35, z + d * v - 0.05, z + d * v + 0.05);
    g.box(ALU, x, x + w, 2.3, 2.4, z + d * v - 0.04, z + d * v + 0.04, 0, 'fblrtu');
  }
  for (let i = 0; i < 6; i++) {
    const a = x - 0.1 + ((w + 0.15) * i) / 6;
    g.box(SMOKE, a + 0.015, a + (w + 0.15) / 6 - 0.015, 2.41 + i * 0.03, 2.425 + i * 0.03, z, z + d, 0, 'fblrtu');
    g.box(ALU, a - 0.015, a + 0.015, 2.4 + i * 0.03, 2.45 + i * 0.03, z, z + d, 0, 'fblrtu');
  }
  g.box(ALU, x - 0.14, x - 0.06, 2.33, 2.45, z, z + d, 0, 'fblrtu');
}

/** the washing poles on their two stands */
function poles(g: Yard, x: number, z: number, l: number) {
  for (const u of [0.25, l - 0.25]) {
    g.box(SILVER, x + u - 0.2, x + u + 0.2, 0, 0.1, z - 0.2, z + 0.2), g.box(ZINC, x + u - 0.02, x + u + 0.02, 0.1, 1.85, z - 0.02, z + 0.02);
    g.box(ZINC, x + u - 0.02, x + u + 0.02, 1.6, 1.64, z - 0.32, z + 0.32, 0, 'fblrtu');
  }
  for (const v of [-0.27, 0.27]) g.box(ZINC, x, x + l, 1.65, 1.685, z + v - 0.017, z + v + 0.017, 0, 'fblrtu');
}

/** a fence of slats or of mesh with its posts on a wall: from (x0, z) to (x1, z) over `y` */
function fence(g: Yard, x0: number, x1: number, z: number, y: number, high: number, slats: boolean) {
  const n = Math.max(1, Math.round((x1 - x0) / 1.9)), paint = slats ? BRONZE : GREEN;
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
    g.box(paint, x - 0.03, x + 0.03, y, y + high, z - 0.03, z + 0.03);
  }
  const rows = slats ? 6 : 3;
  for (let i = 0; i < rows; i++) {
    const h = slats ? 0.085 : 0.03, a = y + 0.06 + ((high - h - 0.08) * i) / (rows - 1);
    g.box(paint, x0, x1, a, a + h, z + 0.03, z + 0.045, 0, 'fbtu');
  }
}

/** what leans on a house's end wall (x −4.55, away from the front door's side): the pipes of the upper outdoor unit, one more on the ground, winter tyres, split wood under a sheet of tin, a tap on a post */
function endWall(g: Yard, i: number) {
  const x = -4.55, wood: Finish = [0.2, 0.14, 0.085, 0, 0.9];
  g.box(CREAM, x - 0.07, x, 3.5, 4.95, 2.12, 2.2, 0, 'fblt'), g.box(CREAM, x - 0.085, x, 4.9, 5.02, 2.09, 2.23, 0, 'fbltu');
  g.box(SILVER, x - 0.52, x - 0.1, 0.02, 0.09, 2.3, 3.2);
  g.box(CREAM, x - 0.45, x - 0.15, 0.09, 0.66, 2.36, 3.14), g.box(DARK, x - 0.456, x - 0.45, 0.14, 0.6, 2.42, 2.86, 0, 'l');
  for (const y of [0.25, 0.37, 0.49]) g.box(CREAM, x - 0.463, x - 0.456, y - 0.008, y + 0.008, 2.42, 2.86, 0, 'l');
  g.box(CREAM, x - 0.07, x, 0.3, 2.35, 3.22, 3.3, 0, 'fblt'), g.box(CREAM, x - 0.085, x, 2.3, 2.42, 3.19, 3.33, 0, 'fbltu');
  // four tyres in a pile, one or two piles
  for (let k = 0; k <= i % 2; k++) for (let j = 0; j < 4; j++) g.round(DARK, x - 0.62, 0.02 + j * 0.205, -0.95 - k * 0.72, 0.325, 0.195, true, 12, j === 3 ? [1] : []);
  // split wood between two posts, its ends outwards (where one drives by)
  if (i % 3 === 2) {
    const a = -3.5, b = -2.1;
    for (const z of [a, b]) for (const u of [0.16, 0.5]) g.box(BRONZE, x - u - 0.03, x - u + 0.03, 0, 1.42 - u * 0.25, z - 0.025, z + 0.025, 0, 'fblr');
    for (let row = 0; row < 7; row++) for (let k = 0; k < 8; k++) {
      const h = ((row * 7 + k * 13 + i * 5) % 9) / 9, z = a + 0.1 + k * 0.17 + (row & 1) * 0.05;
      g.round([wood[0] * (0.7 + 0.6 * h), wood[1] * (0.7 + 0.55 * h), wood[2] * (0.7 + 0.5 * h), 0, 0.9], x - 0.53 - 0.05 * h, 0.17 + row * 0.155, z, 0.074 + 0.012 * h, 0.4, false, 6, [0]);
    }
    g.box(ZINC, x - 0.72, x - 0.04, 1.3, 1.33, a - 0.12, b + 0.12, 0, 'fblrtu');
  }
  // the tap and its basin
  g.box(SILVER, x - 0.98, x - 0.9, 0, 0.72, 1.02, 1.1), g.box(ZINC, x - 1.06, x - 0.98, 0.58, 0.6, 1.045, 1.075, 0, 'fbltu'), g.box(SILVER, x - 1.42, x - 0.98, 0, 0.13, 0.84, 1.28);
}

/** the aerials on a house's ridge: a mast in a foot of angle iron, the comb for the high band over the longer one that nobody took down */
function aerial(g: Yard, x: number) {
  const top = 9.75;
  g.box(ALU, x - 0.018, x + 0.018, 7.95, top, -0.018, 0.018, 0, 'fblrt');
  g.box(ALU, x - 0.3, x + 0.3, 8.12, 8.15, -0.02, 0.02), g.box(ALU, x - 0.02, x + 0.02, 8.12, 8.15, -0.34, 0.34);
  for (const [y, long, n, half] of [[top - 0.12, 1.15, 9, 0.15], [top - 0.62, 1.7, 6, 0.42]] as const) {
    g.box(ALU, x - 0.3, x - 0.3 + long, y - 0.01, y + 0.01, -0.01, 0.01, 0, 'fbtu');
    for (let k = 0; k < n; k++) {
      const u = x - 0.28 + (k * (long - 0.04)) / (n - 1), w = half * (1.12 - (0.3 * k) / n);
      g.box(ALU, u - 0.007, u + 0.007, y - 0.007, y + 0.007, -w, w, 0, 'lrtu');
    }
  }
}

/** ridges of dug soil with rows of plants on some, canes with a line over others */
function garden(g: Yard, x0: number, x1: number, z0: number, z1: number, random: () => number) {
  g.box(SOIL, x0 - 0.35, x1 + 0.35, -0.1, 0.03, z0 - 0.4, z1 + 0.4);
  const n = Math.round((z1 - z0) / 1.05);
  for (let i = 0; i < n; i++) {
    const z = z0 + ((i + 0.5) * (z1 - z0)) / n, kind = i % 3;
    g.box(SOIL, x0, x1, 0, 0.17, z - 0.3, z + 0.3, 0, 'fblrt');
    if (kind === 1) {
      // canes in pairs, a pole over them
      for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.85) for (const v of [-0.2, 0.2]) g.box(CANE, x - 0.012, x + 0.012, 0.1, 1.75, z + v - 0.012, z + v + 0.012, 0, 'fblr');
      g.box(CANE, x0 + 0.1, x1 - 0.1, 1.6, 1.625, z - 0.21, z - 0.185, 0, 'fbtu'), g.box(CANE, x0 + 0.1, x1 - 0.1, 1.6, 1.625, z + 0.185, z + 0.21, 0, 'fbtu');
    }
    if (kind === 2) continue;
    const leaf = LEAF[(i + Math.floor(random() * 3)) % 3];
    for (let x = x0 + 0.25; x < x1 - 0.2; x += kind ? 0.85 : 0.42) {
      if (random() < 0.14) continue;
      const r = (kind ? 0.2 : 0.13) * (0.8 + 0.5 * random()), h = (kind ? 0.75 : 0.16) * (0.7 + 0.6 * random()), u = x + (random() - 0.5) * 0.08;
      g.box(leaf, u - r, u + r, 0.15, 0.17 + h, z - r, z + r, h * 0.3 * random());
    }
  }
}

export function villageYards(shadows: boolean): THREE.Mesh {
  const steel = new Shape('metal'), grade = town.level + PAVING, random = rng(611);
  for (const [i, house] of town.houses.entries()) {
    const g = new Yard(steel, house.x, grade, house.z, house.yaw), deep = i === 0 || i === 1 || i === 3, width = deep ? 6.9 : 6.45, wall = deep ? 0.54 : 0.4;
    if (i % 3 !== 2) fence(g, -width + 0.2, 0.34, -6.19, wall, i % 2 ? 0.95 : 0.75, i % 2 === 0), fence(g, 2.06, width - 0.2, -6.19, wall, i % 2 ? 0.95 : 0.75, i % 2 === 0);
    shed(g, -width + 0.35, -5.9, i % 2 ? 1.75 : 2.25, 0.95, [OLIVE, SILVER, CREAM][i % 3]);
    if (i !== 2) oil(g, 5.05, -2.1 + 0.6 * (i % 2));
    poles(g, -3.4, -4.75, 2.9);
    if (deep) carport(g, -width + 0.3, 2.2, 2.9, 5.1);
    endWall(g, i), aerial(g, i % 2 ? 0.55 : -0.4);
    // (the last house shows that side to the race's finish: slats on the wall of its plot)
    if (i === town.houses.length - 1) fence(new Yard(steel, house.x, grade, house.z, house.yaw + Math.PI / 2), -3.4, 5.9, -width + 0.06, 0.34, 0.95, true);
  }
  // the kitchen gardens, in the grass behind the plots
  for (const [i, x0, x1, z0, z1] of [[2, -5.6, 3.4, -12.6, -7.6], [4, -4.6, 5, -13.4, -8.1], [3, -5, 1.2, -10.4, -7.3]] as const) {
    const house = town.houses[i];
    garden(new Yard(steel, house.x, grade - 0.06, house.z, house.yaw), x0, x1, z0, z1, random);
  }
  // By the hotel's end wall. In the hotel's frame (+Z the lake) the east end is at −x.
  const h = town.hotel, g = new Yard(steel, h.x, grade - 0.06, h.z, h.yaw), e = -23.2;
  // the water tank: panels of plastic a metre square in a steel frame, on two beams, a ladder (beyond the path along the end wall)
  const tx = e - 7.4, tz = -2.4;
  g.box(SILVER, tx - 0.2, tx + 2.2, 0, 0.35, tz - 0.2, tz + 0.2), g.box(SILVER, tx - 0.2, tx + 2.2, 0, 0.35, tz + 2.8, tz + 3.2);
  g.box(PANEL, tx, tx + 2, 0.42, 2.42, tz, tz + 3, 0, 'fblrtu');
  for (let k = 0; k <= 3; k++) g.box(PANEL, tx - 0.03, tx + 2.03, 0.42, 2.45, tz + k - 0.025, tz + k + 0.025, 0, 'lrtfb');
  for (let k = 0; k <= 2; k++) g.box(PANEL, tx - 0.03, tx + 2.03, 0.4 + k, 0.45 + k, tz - 0.03, tz + 3.03, 0, 'fblrtu'), g.box(PANEL, tx + k - 0.025, tx + k + 0.025, 0.42, 2.45, tz - 0.03, tz + 3.03, 0, 'fblrt');
  for (const v of [0.4, 0.75]) g.box(ZINC, tx - 0.12, tx - 0.09, 0, 2.9, tz + v - 0.015, tz + v + 0.015);
  for (let k = 0; k < 8; k++) g.box(ZINC, tx - 0.12, tx - 0.09, 0.3 + k * 0.3, 0.325 + k * 0.3, tz + 0.4, tz + 0.75, 0, 'lrtu');
  // the kitchen's duct, up the end wall between the corridor's windows and the fans and over the parapet; the bands that hold it
  g.box(ZINC, e - 0.62, e - 0.07, 2.75, 25.2, 1.1, 1.7, 0, 'fblrtu'), g.box(ZINC, e - 0.75, e + 0.1, 25.2, 25.75, 1, 1.8, 0, 'fblrtu');
  for (let y = 4; y < 24.5; y += 3.15) g.box(ALU, e - 0.65, e - 0.02, y, y + 0.06, 1.07, 1.73, 0, 'fblrtu');
  // a row of outdoor units on a plinth, beyond the service door
  g.box(SILVER, e - 1.45, e - 0.4, 0, 0.12, 3.75, 6.95);
  for (let k = 0; k < 3; k++) {
    const z = 3.85 + k * 1.02;
    g.box(CREAM, e - 1.3, e - 0.55, 0.12, 1.75, z, z + 0.92);
    for (const y of [0.32, 1.02]) g.box(DARK, e - 1.306, e - 1.3, y, y + 0.58, z + 0.17, z + 0.75, 0, 'l'), g.box(ZINC, e - 1.32, e - 1.3, y + 0.27, y + 0.31, z + 0.17, z + 0.75, 0, 'l');
  }
  // the gas tank near the street: a white lying cylinder on two feet behind a mesh fence, a red band round it
  const gx = e - 9, gz = -8.2;
  g.round(WHITE, gx, 1.15, gz, 0.55, 3.2, false, 12);
  g.round([0.42, 0.025, 0.02, 0, 0.5], gx + 1.5, 1.15, gz, 0.556, 0.16, false, 12);
  for (const u of [0.5, 2.5]) g.box(SILVER, gx + u, gx + u + 0.2, 0, 0.75, gz - 0.4, gz + 0.4);
  fence(g, gx - 0.6, gx + 3.8, gz - 1.1, 0, 1.6, false), fence(g, gx - 0.6, gx + 3.8, gz + 1.1, 0, 1.6, false);
  const mesh = new THREE.Mesh(steel.geometry()!, metalMaterial());
  mesh.name = 'town-yards', mesh.castShadow = shadows, mesh.receiveShadow = true;
  return mesh;
}
