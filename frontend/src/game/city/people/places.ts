// How many people a place has: by how lively its quarter is, by its street, and by what the city is known for (the lanes
// of Kabukichō, the squares before the stations). In persons a square metre of the strip they walk on, by night; less in
// the rain, few at dawn.
import { ROAD, USE, type CityIndex } from '../format';
import { lifeOf } from '../towns';
import { SIDE, far, type Ground } from './ground';
import type { Ways } from './ways';

/** x, z (m), how far round (m), how many more there (a square metre), and how much of a station's crowd it is (0 … 1) */
type Spot = readonly [number, number, number, number, number];
const SPOTS: readonly Spot[] = [
  // Kabukichō: Central Road and the square before the big cinema, the lanes east of them
  [-737, 590, 75, 0.085, 0], [-640, 600, 120, 0.05, 0],
  // Shinjuku station: the square at the east exit, the east side, the south exit, the west side, the corner at Sanchōme
  [-775, 895, 65, 0.08, 0.8], [-840, 1000, 80, 0.05, 1], [-900, 1275, 80, 0.07, 1], [-1015, 1000, 90, 0.04, 1], [-470, 965, 90, 0.045, 0.4], [-640, 905, 100, 0.03, 0.3],
  [-880, -165, 70, 0.06, 0.8], [-1150, -105, 50, 0.03, 0.7], [-495, -1450, 80, 0.065, 1], [-900, 520, 70, 0.045, 0.8], [1815, 1590, 80, 0.035, 1], [3140, -215, 80, 0.035, 1], [-735, 1785, 60, 0.03, 1],
  // the towers in the west: lit, and hardly anybody between them
  [-1560, 930, 330, 0.01, 0.2],
];
/** what a station not named above adds round it */
const STATION: readonly [number, number, number] = [55, 0.012, 0.8];
/** what is left of the night's people in the rain and at dawn; at dawn near a station */
const RAIN = 0.55, DAWN = 0.08, FIRST = 0.35;

/** the share of the night's people that is there at an hour, where so much of the crowd is a station's */
export const hourly = (hour: string, station: number) => (hour === 'rain' ? RAIN : hour === 'dawn' ? DAWN + (FIRST - DAWN) * station : 1);

export class Places {
  /** by quarter: how lively (0 … 1) */
  readonly life: Float64Array;
  private readonly spots: Spot[];
  constructor(index: Pick<CityIndex, 'towns' | 'places'>) {
    this.life = Float64Array.from(index.towns, (t) => lifeOf(t.name));
    this.spots = [...SPOTS];
    for (const p of index.places) if (p.kind === 'station' && !SPOTS.some((s) => s[4] > 0.5 && far(s[0] - p.x, s[1] - p.z) < 160)) this.spots.push([p.x, p.z, ...STATION]);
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
    for (let g = 0; g < n; g++) {
      if (a[g] > b[g]) continue;
      const c = Math.min(M - 1, Math.max(0, Math.floor(z[g] / G))) * M + Math.min(M - 1, Math.max(0, Math.floor(x[g] / G))), L = weight[c] ? sum[c] / weight[c] : 0.1, cls = street[g] < 0 ? ROAD.street : streets.roads.streets[street[g]].cls;
      let d = 0.0015 + L * L * (0.012 + 0.03 * L * L);
      // (the big streets are where one walks)
      d *= cls >= ROAD.secondary ? 2 : cls === ROAD.tertiary ? 1.5 : cls === ROAD.street ? 1 : 0.85;
      let st = 0;
      for (const [sx, sz, r, more, share] of near) {
        const e = far(x[g] + ground.x0 - sx, z[g] + ground.z0 - sz) / r, f = e < 0.7 ? 1 : e < 1.7 ? 1.7 - e : 0;
        (d += more * f), (st = Math.max(st, share * f));
      }
      (many[g] = d * Math.min(6, Math.max(0.8, hi[g] - lo[g] + 0.7))), (station[g] = st);
    }
    return { many, station };
  }
}
