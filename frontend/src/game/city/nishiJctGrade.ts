// 西新宿JCT. The south-west ramp (floor 7) descends while Route 4
// (floor 10) climbs. Near the nose the pack has sampled one through
// the other, then changed height by 39 cm inside the right-hand lane.
import { FLOOR, KIND, LATTICE, NONE, PART, SIDE_POINTS, TILE, type Floor, type Sheet, type Tile } from './format';

function sameSurvey(t: Tile, ramp: Floor, main: Floor, north: boolean) {
  const a = ramp.borders, b = main.borders, q = north ? SIDE_POINTS * (SIDE_POINTS - 1) : 0;
  if (ramp.y[q + 43] !== 5582 || main.y[q + 36] !== 5628 ||
      a[2]?.left !== 10 || a[2]?.right !== 0 || a[2]?.closed) return false;
  if (north) {
    return a.length === 5 && b.length === 4 &&
      a[2].pts.join() === '6695,12291,7013,12707,7078,12700,7156,12800' &&
      a[2].y?.join() === '5633,5633,5633,5633,5594,5594,5594,5594' &&
      b[0].pts.slice(-2).join() === '6694,12290' && b[3].pts.slice(0, 2).join() === '6694,12290' &&
      b[2].left === 0 && b[2].right === 10 && b[2].pts.join() === '6694,12290,7085,12800' &&
      b[2].y?.join() === '5633,5633,5633,5633';
  }
  const [left, right] = t.parts.slice(15, 17), lamp = t.parts[35];
  return a.length === 10 && b.length === 3 &&
    a[2].pts.join() === '7156,0,7726,726' && a[2].y?.join() === '5594,5594,5594,5594' &&
    a[3].pts.slice(0, 2).join() === '7726,726' &&
    b[1].left === 0 && b[1].right === 10 && b[1].pts.join() === '7085,0,7339,332,7408,321,7735,738' &&
    b[1].y?.join() === '5633,5633,5633,5633,5594,5594,5594,5594' &&
    left?.t === PART.girder && right?.t === PART.girder && left.p.join() === '0,19,18,1' && right.p.join() === left.p.join() &&
    left.pts.join() === '9670,0,5650,8234,1105,5633,7612,1590,5627,7322,1859,5626,6386,2582,5623' &&
    right.pts.join() === '9000,0,5632,8454,422,5615,7362,1265,5612,7029,1478,5612,6094,2201,5617' &&
    lamp?.t === PART.lamp && lamp.pts.join() === '8370,1172,5670';
}

const clamp = (a: number, b: number, t: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
function smooth(a: number, b: number, t: number) {
  const u = clamp(a, b, t);
  return u * u * (3 - 2 * u);
}

function adjust(s: number, d: number, y: number, id: number) {
  // cm. Ease out the difference across the entire 8.5 m slab,
  // then meet the running grade instead of carrying a step across it.
  const outer = 5657 + .019 * Math.max(0, 26 - s) ** 2;
  const drop = 64 * smooth(-16, 6, s) * smooth(25, 6, s);
  const cross = .23 + .77 * clamp(-4, 4.5, d);
  const share = smooth(-22, -14, s) * smooth(28, 17, s) * smooth(6.8, 4.2, d) * smooth(-6, -4, d);
  const h = id === 7 ? y + share * (outer - drop * cross - y) : y;
  // Flatten the joint locally so the half-metre contact cells on
  // opposite sides reach the same height even in the overlap.
  const t = s - 6.15;
  const main = 5601 + 2.75 * Math.sign(t) * Math.max(0, Math.abs(t) - 1.15) + 25 * smooth(10.6, 13.4, d);
  const mix = smooth(-9, 3.5, s) * smooth(19, 11, s) * smooth(4.45, 5.85, d) * smooth(16, 12.6, d);
  return Math.round(h + mix * (main - h));
}

// Floor 7 between the two climbing lanes. The old circular return
// misses the straight back of the raised triangle by up to four metres.
// Keep its abutments at both ends. All coordinates are tile-local cm.
const roundEnd = [
  6891,889, 6994,1282, 7089,1785, 7146,2325, 7142,3170, 7037,3909, 6896,4415,
  6804,4639, 6800,4714, 6816,4744, 6873,4776, 7224,4744, 7865,4759, 8210,4807,
  8712,4961, 9118,5156, 9549,5424, 9917,5707, 10342,6132, 10595,6431, 10842,6784,
];
const straightEnd = [
  6797,714, 6868,1105, 6916,1503, 6945,1908, 6959,2325, 6954,2779, 6923,3221,
  6866,3639, 6787,4022, 6687,4359, 7314,5120, 7766,5111, 8196,5140, 8606,5207,
  8993,5311, 9359,5455, 9702,5639, 10022,5863, 10319,6128, 10592,6435, 10842,6784,
];

function divider(f: Floor, points: number[]) {
  const e = f.borders[0];
  return f.t === FLOOR.viaduct && f.id === 7 && e?.left === KIND.air && e.right === KIND.road &&
    !e.closed && !e.y && e.pts[10] === 6700 && e.pts[11] === 325 &&
    points.every((v,i) => e.pts[i+12] === v) && e.pts[54] === 11559 && e.pts[55] === 8065;
}

export function hasNishiNose(corner: readonly [number, number] | undefined, f: Floor) {
  return corner?.[0] === -2048 && corner[1] === 1920 && divider(f, straightEnd);
}

export function fitNishiGrade(s: Sheet) {
  if (s.i === -4 && s.j === 3) {
    const ramp = s.tiles[12]?.floors.find(f => divider(f, roundEnd));
    ramp?.borders[0].pts.splice(12, roundEnd.length, ...straightEnd);
    return;
  }
  if (s.i !== -5 || s.j !== 3 && s.j !== 4) return;
  const north = s.j === 3, tile = s.tiles[north ? 15 : 3];
  const ramp = tile?.floors.find(f => f.id === 7 && f.t === FLOOR.viaduct);
  const main = tile?.floors.find(f => f.id === 10 && f.t === FLOOR.viaduct);
  if (!tile || !ramp || !main || !sameSurvey(tile, ramp, main, north)) return;

  // Distances along the ramp and to its right, in metres. The row
  // at z = 2048 belongs to both sheets. Leave air and other decks alone.
  for (const f of [ramp, main]) {
    for (let i = 0; i < f.y.length; i++) {
      if (f.y[i] === NONE) continue;
      const x = (i % SIDE_POINTS) * LATTICE - 84.43;
      const z = Math.floor(i / SIDE_POINTS) * LATTICE - (north ? TILE : 0) - 6.56;
      const along = -.791985 * x + .61054 * z, across = -.61054 * x - .791985 * z;
      if (along > -22 && along < 28 && across > -6 && across < 16) f.y[i] = adjust(along, across, f.y[i], f.id);
    }
  }

  // One joint, coincident down to its end points. The change to the
  // camber of the opposing carriageway lies under the central barrier.
  const a = ramp.borders[2], b = main.borders[north ? 2 : 1];
  if (north) {
    a.pts = [6695,12291, 7156,12800];
    a.y = [5633,5633, 5626,5626];
    main.borders[0].pts.splice(-2, 2, 6695, 12291);
    main.borders[3].pts.splice(0, 2, 6695, 12291);
  } else {
    a.pts = [7156,0, 7234,101, 7260,132, 7735,738];
    a.y = [5626,5626, 5617,5617, 5601,5601, 5601,5601];
    ramp.borders[3].pts.splice(0, 2, 7735, 738);
    // The inner box used to cut through the new asphalt. Keep its
    // upper flange below the slab without shifting either end off the supports.
    const left = tile.parts[15].pts, right = tile.parts[16].pts;
    left[5] = 5618;
    left[8] = 5619;
    right[5] = 5607;
    right[8] = 5606;
    right.splice(6, 0, 7844, 893, 5590);
    tile.parts[35].pts[2] = 5649;
  }
  b.pts = a.pts.slice();
  b.y = a.y.slice();
}
