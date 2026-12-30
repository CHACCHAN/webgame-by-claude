// South-west corner of Yotsuya 4-chome. Tokyo ward cloud 09LD1753.
// The step into the footway crosses the seam twice. Share the ends
// in centimetres and only install the pair on a matching sheet.
import { KIND, LEVEL, PROP, RUN, TREE, type Border, type Sheet, type Tile } from './format';
import type { Tree } from './planting';
import { verge } from './yotsuyaSplitLot';

// Use the same model, bend and heading on the near and far workers.
export const crown: Tree = {
  species: TREE.camphor, p: TREE.camphor << 3, x: 116.28, z: 3.43,
  scale: 8.72 / 12.49, girth: 1.13, a: Math.PI * 1.25, lx: -.15, lz: .09,
  strip: true, kerb: null, wall: 6.1,
};

// The parking sign stands in the north tile. The control box
// and tree are south of the seam. Local x and z in metres.
export const plate = [118.45, 126.78, .104] as const;
export const cabinet = [112.84, .82, .43] as const;
export const lowBank = { t: RUN.hedge, level: LEVEL.ground, p: 21, pts: [11390, 356, 11707, 337] };
export const hedge = { t: RUN.hedge, level: LEVEL.ground, p: 8, pts: [12016, 12635, 11856, 12676, 11645, 12722] };
export const barrier = { t: RUN.guard, level: LEVEL.ground, p: 1, pts: [12006, 12693, 11674, 12766] };

// Outside white stripe. Only the drawing tile should follow the
// surveyed kerb into the side road. Traffic reads the original sheet.
export const shoulder = [
  12036, 12517, 11990, 12520, 11790, 12561, 11588, 12614, 11352, 12665,
  11280, 12692, 11229, 12722, 11197, 12748, 11164, 12788,
];

const edge = (pts: number[]): Border => ({ left: KIND.road, right: KIND.pavement, closed: false, pts });
export const west = [10941, 565, 10980, 494, 11003, 410, 11051, 275, 11103, 176, 11155, 90, 11208, 25, 11240, 0];
export const front = edge([
  west[west.length - 2], 12800, 11272, 12772, 11308, 12752, 11372, 12726, 11602, 12676, 11804, 12623,
  11994, 12582, 12040, 12590, 12072, 12609, 12094, 12645, 12112, 12706, 12134, 12800,
]);
// Pin the end of the lowered part one metre before x = 512,
// where the path rises back to its full height on the next sheet.
export const east = edge([
  front.pts[front.pts.length - 2], 0, 12159, 105, 12202, 270, 12245, 377, 12282, 435, 12321, 477, 12376, 503, 12695, 503, 12724, 503, 12800, 489,
]);

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
function surveyed(sheet: Sheet) {
  const a = sheet.tiles[11], b = sheet.tiles[15];
  const stripe = a?.bars[5], kerb = b?.borders[7], row = b?.runs[0];
  if (!a || !b || !stripe?.zebra || stripe.level !== LEVEL.ground || stripe.x !== 12350 || stripe.z !== 12406 ||
    stripe.w !== 1728 || stripe.l !== 400 || stripe.a !== 202 || b.bars.some(t => t.zebra && t.x > 10800 && t.z < 1500) ||
    kerb?.left !== KIND.road || kerb.right !== KIND.pavement || kerb.closed || kerb.y ||
    !same(kerb.pts.slice(20), [10813, 776, 10868, 652, 10941, 565, 11031, 503, 11140, 460,
      11876, 459, 12243, 478, 12376, 503, 12724, 503, 12800, 489]) ||
    row?.t !== RUN.hedge || row.p !== 8 || row.level !== LEVEL.ground ||
    !same(row.pts, [11972, 510, 11769, 519, 11163, 528]) ||
    !b.props.some(p => p.t === PROP.signal && p.x === 12082 && p.z === 513 && p.a === 70 && p.p === 5525) ||
    !b.props.some(p => p.t === PROP.walkSignal && p.x === 12347 && p.z === 571 && p.a === 138) ||
    !b.props.some(p => p.t === PROP.lamp && p.x === 11998 && p.z === 537 && p.p === 4)) return;
  if (a.props.some(p => p.level === LEVEL.ground && p.x >= 11240 && p.x <= 12135 && p.z > 12550) ||
    b.props.some(p => p.level === LEVEL.ground && p.x >= 11100 && p.x < 11950 && p.z < 490)) return;
  return stripe;
}

export function yotsuyaVerge(sheet: Sheet, k: number, t: Tile, paint = false): Tile {
  if (sheet.i !== 0 || sheet.j !== 2 || (k !== 11 && k !== 15)) return t;
  const stripe = surveyed(sheet);
  if (!stripe) return t;
  const borders = t.borders.slice();
  if (k === 11) {
    // Leave the refuge, the short island and its marker in their places.
    if (borders.includes(front)) return t;
    const before = borders.indexOf(verge);
    borders.splice(before < 0 ? borders.length : before, 0, front);
    let lines = t.lines;
    const mark = lines[7];
    if (paint && mark?.level === LEVEL.ground && !mark.colour && !mark.on && mark.width === 15 &&
      same(mark.pts, [11875, 12407, 10903, 12615])) {
      lines = lines.slice();
      lines[7] = { ...mark, pts: shoulder };
    }
    return { ...t, borders, lines, runs: [...t.runs, hedge, barrier] };
  }
  if (borders[7] !== sheet.tiles[15]!.borders[7]) return t;
  borders[7] = edge([...borders[7].pts.slice(0, 24), ...west]);
  borders.push(east);
  // The last 4.4 m of white stripes and the drop at the kerb are
  // south of the seam. Keep a single crossing for the walking worker.
  const bars = paint ? [...t.bars, { ...stripe, z: stripe.z - 12800 }] : t.bars;
  return { ...t, borders, bars, runs: [...t.runs, lowBank] };
}
