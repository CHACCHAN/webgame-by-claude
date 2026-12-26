// How many people a place has: by how lively its quarter is, by its street, and by what the city is known for (the lanes
// of Kabukichō, the squares before the stations, the streets round Shinjuku station on a Saturday night). In persons a
// square metre of the strip they walk on, by night; half as many in the rain and in the morning, but near the stations.
import { ROAD, USE, type CityIndex, type Roads, type Sheet } from '../format';
import { lifeOf } from '../towns';
import { CLOSED } from '../traffic/fleet';
import { park, strips, type Strip } from '../traffic/parking';
import { SIDE, far, type Ground } from './ground';
import type { Ways } from './ways';

/** x, z (m), how far round (m), how many more there (a square metre), and how much of a station's crowd it is (0 … 1) */
type Spot = readonly [number, number, number, number, number];
const SPOTS: readonly Spot[] = [
  // Kabukichō: Central Road and the square before the big cinema
  [-737, 590, 75, 0.16, 0],
  // Shinjuku station: the square at the east exit, the east side, the south exit, the west side; the corner at Sanchōme
  [-775, 895, 65, 0.15, 0.8], [-840, 1000, 80, 0.12, 1], [-900, 1275, 80, 0.14, 1], [-1015, 1000, 90, 0.12, 1], [-470, 965, 80, 0.08, 0.4],
  [-880, -165, 70, 0.06, 0.8], [-1150, -105, 50, 0.03, 0.7], [-495, -1450, 80, 0.1, 1], [-900, 520, 70, 0.045, 0.8], [1815, 1590, 80, 0.035, 1], [3140, -215, 80, 0.035, 1], [-735, 1785, 60, 0.03, 1],
  // the towers in the west: lit, and hardly anybody between them
  [-1560, 930, 330, 0.026, 0.2],
];
/** open ground where people wait for each other, talk and look at their telephones: before the stations' exits, the square before Kabukichō's big cinema (as above, but people a square metre of it) */
export const SQUARES: readonly Spot[] = [
  [-806, 872, 56, 0.05, 0.8], [-840, 1000, 80, 0.04, 1], [-900, 1275, 80, 0.05, 1], [-1015, 1000, 90, 0.035, 1], [-880, -165, 60, 0.04, 0.8], [-1150, -105, 50, 0.03, 0.7], [-495, -1450, 80, 0.045, 1], [-900, 520, 70, 0.04, 0.8], [1815, 1590, 60, 0.025, 1], [3140, -215, 60, 0.025, 1], [-735, 1785, 60, 0.025, 1],
  [-737, 590, 45, 0.05, 0],
];
/** the streets that are nearly as full as Kabukichō on a Saturday night: the name, from where to where (x, z, m), persons a square metre, how much of them is a station's crowd */
const FULL: readonly (readonly [string, number, number, number, number, number, number])[] = [
  // from the station's east exit to Sanchōme; from the Great Guard to Sanchōme; its crossing with the one from there to the south
  ['新宿通り', -800, 845, -462, 1014, 0.28, 0.3], ['靖国通り', -869, 714, -380, 838, 0.19, 0.1], ['明治通り', -380, 838, -540, 1141, 0.28, 0.2],
  // Takadanobaba, from the station to the crossing with Meiji-dōri: the students' street
  ['早稲田通り', -640, -1524, -200, -1325, 0.15, 0.4],
  // between Ōkubo and Shin-Ōkubo, and on through the Korean quarter
  ['大久保通り', -1167, -190, -660, -146, 0.33, 0.3], ['区役所通り', -591, 760, -496, 463, 0.13, 0],
];
/** m over which that runs out at either end; m beside the carriageway that belong to it */
const OUT = 100, BESIDE = 12;
/** what a station not named above adds round it */
const STATION: readonly [number, number, number] = [55, 0.012, 0.8];
/** what is left of the night's people in the rain and in the morning; in the morning near a station (every shop is open then: at 0.04 the pavements before them were empty) */
const RAIN = 0.5, DAWN = 0.55, FIRST = 1;

/** the share of the night's people that is there at an hour, where so much of the crowd is a station's */
export const hourly = (hour: string, station: number) => (hour === 'rain' ? RAIN : hour === 'dawn' ? DAWN + (FIRST - DAWN) * station : 1);

export class Places {
  /** by quarter: how lively (0 … 1) */
  readonly life: Float64Array;
  private readonly spots: Spot[];
  /** the full streets piece by piece: from (x, z) to (x, z), half as wide as they are with what is beside them, persons a square metre at the one end and at the other, a station's share */
  private readonly full: number[][] = [];
  private readonly shut: Strip[];
  constructor(index: Pick<CityIndex, 'towns' | 'places'> & Partial<Pick<CityIndex, 'tracks'>>, private readonly roads: Roads) {
    this.shut = strips(roads, (index.tracks ?? []).map((t) => t.pts), CLOSED);
    this.life = Float64Array.from(index.towns, (t) => lifeOf(t.name));
    for (const [name, ax, az, bx, bz, much, share] of FULL) {
      const dx = bx - ax, dz = bz - az, L = far(dx, dz), n = roads.names.indexOf(name);
      // (how full it is where: evenly from the one place to the other, and less and less beyond them)
      const at = (x: number, z: number) => {
        const s = ((x - ax) * dx + (z - az) * dz) / L;
        return much * Math.max(0, 1 - Math.max(0, -s, s - L) / OUT);
      };
      if (n >= 0) for (const { name: own, level, line, l, r } of roads.streets) if (own === n && !level) for (let k = 2; k < line.length; k += 2) {
        const [px, pz, qx, qz] = [line[k - 2] / 10, line[k - 1] / 10, line[k] / 10, line[k + 1] / 10], p = at(px, pz), q = at(qx, qz);
        if (p || q) this.full.push([px, pz, qx, qz, Math.max(l, r) / 10 + BESIDE, p, q, share]);
      }
    }
    this.spots = [...SPOTS];
    for (const p of index.places) if (p.kind === 'station' && !SPOTS.some((s) => s[4] > 0.5 && far(s[0] - p.x, s[1] - p.z) < 160)) this.spots.push([p.x, p.z, ...STATION]);
  }

  /** The vehicles parked on a sheet, as the traffic's worker finds them: x, z (m, city), heading, dice. */
  parked(sheet: Sheet) {
    return park(sheet, this.roads, this.shut).stands;
  }

  /** Per sample of a window: people a metre of the line by night, and how much of a station's crowd they are. */
  crowd(ground: Ground, ways: Ways): { many: Float32Array; station: Float32Array } {
    const { n, x, z, a, b, lo, hi, street, streets } = ways, many = new Float32Array(n), station = new Float32Array(n), G = 16, M = SIDE / G, sum = new Float64Array(M * M), weight = new Float64Array(M * M);
    // how lively it is, smoothly from quarter to quarter: what stands within 48 m
    ground.houses.forEach((h, i) => {
      const [hx, hz] = ground.middle(i), w = h.use === USE.shop || h.use === USE.mixed ? 2 : 1, life = this.life[h.town] ?? 0.28;
      for (let j = Math.max(0, Math.floor(hz / G) - 3); j <= Math.min(M - 1, Math.floor(hz / G) + 3); j++) for (let k = Math.max(0, Math.floor(hx / G) - 3); k <= Math.min(M - 1, Math.floor(hx / G) + 3); k++) {
        const dx = (k + 0.5) * G - hx, dz = (j + 0.5) * G - hz, f = w / (1 + (dx * dx + dz * dz) / 400);
        (sum[j * M + k] += f * life), (weight[j * M + k] += f);
      }
    });
    const near = this.spots.filter((s) => s[0] > ground.x0 - s[2] * 2 && s[0] < ground.x0 + SIDE + s[2] * 2 && s[1] > ground.z0 - s[2] * 2 && s[1] < ground.z0 + SIDE + s[2] * 2);
    // (the full streets that come through here, by the same cells)
    const full = new Map<number, number[][]>();
    for (const s of this.full) {
      const [px, pz, qx, qz, r] = s, cell = (v: number) => Math.min(M - 1, Math.max(0, Math.floor(v / G)));
      if (Math.max(px, qx) + r < ground.x0 || Math.min(px, qx) - r > ground.x0 + SIDE || Math.max(pz, qz) + r < ground.z0 || Math.min(pz, qz) - r > ground.z0 + SIDE) continue;
      for (let j = cell(Math.min(pz, qz) - r - ground.z0); j <= cell(Math.max(pz, qz) + r - ground.z0); j++) for (let i = cell(Math.min(px, qx) - r - ground.x0); i <= cell(Math.max(px, qx) + r - ground.x0); i++) {
        const at = full.get(j * M + i);
        if (at) at.push(s);
        else full.set(j * M + i, [s]);
      }
    }
    for (let g = 0; g < n; g++) {
      if (a[g] > b[g]) continue;
      const c = Math.min(M - 1, Math.max(0, Math.floor(z[g] / G))) * M + Math.min(M - 1, Math.max(0, Math.floor(x[g] / G))), L = weight[c] ? sum[c] / weight[c] : 0.1, cls = street[g] < 0 ? ROAD.street : streets.roads.streets[street[g]].cls;
      let d = 0.0012 + L * L * (0.012 + 0.025 * L * L);
      // (the big streets are where one walks)
      d *= cls >= ROAD.secondary ? 2 : cls === ROAD.tertiary ? 1.5 : cls === ROAD.street ? 1 : 0.85;
      let st = 0;
      for (const [sx, sz, r, more, share] of near) {
        const e = far(x[g] + ground.x0 - sx, z[g] + ground.z0 - sz) / r, f = e < 0.7 ? 1 : e < 1.7 ? 1.7 - e : 0;
        (d += more * f), (st = Math.max(st, share * f));
      }
      for (const [px, pz, qx, qz, r, p, q, share] of full.get(c) ?? []) {
        const X = x[g] + ground.x0 - px, Z = z[g] + ground.z0 - pz, dx = qx - px, dz = qz - pz, L = dx * dx + dz * dz, f = L ? Math.min(1, Math.max(0, (X * dx + Z * dz) / L)) : 0;
        // (as full to its edge, then less, round the corners of the streets that lead off it)
        const e = far(X - dx * f, Z - dz * f) - r + BESIDE, much = (p + (q - p) * f) * (e < 3 ? 1 : (BESIDE - e) / (BESIDE - 3));
        if (much > d) (d = much), (st = Math.max(st, share));
      }
      (many[g] = d * Math.min(6, Math.max(0.8, hi[g] - lo[g] + 0.7))), (station[g] = st);
    }
    return { many, station };
  }
}
