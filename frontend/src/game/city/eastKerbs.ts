// The two mouths of the one-way frontage road north of Koshu-kaido.
// A pair of pavement tips almost met at each end of a 3.8 m street.
// Round them back to the shop apron and the foot of the retaining wall.
// Tile-local centimetres. No edit to a height break or to a shared end.
import { KIND, type Border, type Sheet } from './format';

function lip(b: Border | undefined, left: number, right: number, pts: number[]): b is Border {
  return !!b && b.left === left && b.right === right && !b.y && !b.closed &&
    b.pts.length === pts.length && pts.every((v, i) => v === b.pts[i]);
}

export function openKoshu(s: Sheet) {
  if (s.i !== -2 || s.j !== 2) return;
  const { road, pavement } = KIND, west = s.tiles[2]?.borders, east = s.tiles[3]?.borders;
  if (!west || !east) return;
  const a = west[99], b = west[101], c = east[61], d = east[69];
  if (!lip(a, pavement, road, [10306,10753,10299,10919,10323,10995,10419,11106,10504,11176,10673,11252,10700,11225,10693,11187,10608,10903]) ||
      !lip(b, pavement, road, [12800,10836,10788,11269,10744,11282,10730,11325,10751,11412]) ||
      !lip(c, road, pavement, [1852,9867,1885,9993,1877,10148,1845,10266,1789,10370,1713,10447,1674,10448,1661,10410,1636,10200,1602,10140,1605,10109]) ||
      !lip(d, pavement, road, [1757,10807,1715,10749,1690,10538,1671,10497,784,10659,0,10836])) return;
  a.pts = [10306,10753,10311,10810,10350,10878,10412,10913,10493,10929,10564,10921,10608,10903];
  b.pts = [12800,10836,10920,11242,10862,11263,10804,11292,10757,11336,10751,11412];
  c.pts = [1852,9867,1885,9993,1876,10036,1851,10078,1818,10111,1758,10123,1697,10124,1640,10118,1605,10109];
  d.pts = [1757,10807,1722,10720,1681,10602,1624,10554,1551,10529,1502,10531,784,10659,0,10836];
}
