// A small made-up town for the tests: a grid of 7 × 7 crossings 120 m apart, two avenues of four lanes with signals,
// streets with a lane each way, side streets without lines (some one-way) that halt before the bigger ones.
import { HOLD, ROAD, type Controller, type Roads, type Street } from '../format';

const N = 7, STEP = 120;
/** what a row or a column is: ROAD, half its width (m), lanes each way, one-way */
const lines = [
  { cls: ROAD.street, half: 3.2, lanes: 0, oneway: false }, { cls: ROAD.secondary, half: 3.6, lanes: 1, oneway: false }, { cls: ROAD.street, half: 2.6, lanes: 0, oneway: true },
  { cls: ROAD.primary, half: 7.5, lanes: 2, oneway: false }, { cls: ROAD.street, half: 3.2, lanes: 0, oneway: false }, { cls: ROAD.secondary, half: 3.6, lanes: 1, oneway: false }, { cls: ROAD.street, half: 2.6, lanes: 0, oneway: true },
];

export function testTown(): Roads {
  const nodes: Roads['nodes'] = [], streets: Street[] = [], controllers: Controller[] = [{ cycle: 100, offset: 0, split: 0.5 } as Controller], at = new Map<string, number>();
  const big = (k: number) => lines[k].cls >= ROAD.secondary;
  for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) {
    const inside = i >= 0 && j >= 0 && i < N && j < N;
    // (the avenues go on to the edge of the map)
    if (!inside && !((i === 3 || j === 3) && (i >= 0 && i < N || j >= 0 && j < N))) continue;
    let signal = 0;
    if (inside && big(i) && big(j)) (signal = controllers.length), controllers.push({ cycle: 80 + 10 * ((i + j) % 4), offset: (17 * i + 31 * j) % 80, split: j === 3 ? 0.6 : i === 3 ? 0.4 : 0.5 } as Controller);
    at.set(`${i}_${j}`, nodes.length);
    // (two rows not quite straight)
    nodes.push({ x: 10 * (i * STEP + (j === 2 ? 9 : 0)), z: 10 * (j * STEP + (i === 4 ? 12 : 0)), signal });
  }
  const join = (a: [number, number], b: [number, number], own: number, ca: number, cb: number) => {
    const A = at.get(a.join('_')), B = at.get(b.join('_'));
    if (A === undefined || B === undefined) return;
    const w = lines[own], p = nodes[A], q = nodes[B], L = Math.hypot(q.x - p.x, q.z - p.z), wide = (k: number) => (k >= 0 && k < N ? 10 * (lines[k].half + 1.2) : 0), ma = Math.round(wide(ca)), mb = Math.round(wide(cb)), holds: Street['holds'] = [];
    // the lower phase is the rows'
    const phase = (a[1] === b[1] ? 0 : 1) as 0 | 1, row = a[1] === b[1];
    for (const [end, other] of [[0, ca], [1, cb]]) {
      if (other < 0 || other >= N || (w.oneway && !end)) continue;
      const n = nodes[end ? B : A], place = Math.round(end ? L - mb - 30 : ma + 30);
      if (n.signal) holds.push({ at: place, back: !end, kind: HOLD.signal, signal: n.signal, phase });
      else if (!big(own) && (big(other) || (lines[other].cls === w.cls && row))) holds.push({ at: place, back: !end, kind: HOLD.stop, signal: 0, phase: 0 });
    }
    streets.push({
      a: A, b: B, cls: w.cls, link: false, oneway: w.oneway, fwd: w.lanes, back: w.oneway ? 0 : w.lanes, level: 0, limit: w.cls === ROAD.primary ? 50 : w.cls === ROAD.secondary ? 40 : 30, name: 0,
      line: [p.x, p.z, q.x, q.z], l: 10 * w.half, r: 10 * w.half, pl: 20, pr: 20, ma, mb, y: [], turn: [], holds: holds.sort((h, k) => h.at - k.at),
    });
  };
  for (let j = 0; j < N; j++) for (let i = -1; i < N; i++) join([i, j], [i + 1, j], j, i, i + 1);
  for (let i = 0; i < N; i++) for (let j = -1; j < N; j++) join([i, j], [i, j + 1], i, j, j + 1);
  return { nodes, streets, controllers, names: [''] } as unknown as Roads;
}
