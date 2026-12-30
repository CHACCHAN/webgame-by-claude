import { KIND } from './format';
import type { Footing } from './people/aside';

// Surveyed north face, from the east corner towards the west.
// The kerb varies from 3.24 m to 2.90 m away. Bicycles and refuse
// on its edge leave a passage only on the side of the building.
const length = Math.hypot(58.81, 11.71), rx = -58.81 / length, rz = -11.71 / length;
const along = (x: number, z: number) => (x + 989.35) * rx + (z - 813.06) * rz;
const depth = (x: number, z: number) => (z - 813.06) * rx - (x + 989.35) * rz;

/** A displacement to the walker's left, or zero to use the ordinary
 * choice. b is the obstacle centre to the left, room its half-width
 * plus shoulder room. Round supplies the same approach and exit fade. */
export function halcAisle(x: number, z: number, s: number, c: number, tx: number, tz: number,
  w: number, l: number, b: number, room: number, limit: number, ground: Footing): number {
  if (tx < -1049 || tx > -989 || tz < 798 || tz > 812 || w === l) return 0;
  const u = along(tx, tz), d = depth(tx, tz), h = s * rx + c * rz;
  if (u < 1 || u > length || d < 1.7 || d > 2.7 || Math.abs(h) < (u < 4 ? .55 : .7)) return 0;
  // Dimensions come from the live standing list. That excludes objects
  // which have not appeared in this hour and lifted items on top of others.
  // A fallen item presents a square instead. Leave it to the ordinary pass.
  const cycle = w === .28 && (l === .90 || l === .91);
  const refuse = (w === 1.05 && l === .525) || (w === .31 && l === .23) ||
    (w >= .18 && w <= .30 && Math.abs(l / w - .88) < .001);
  if ((!cycle || (u > 31 && u < 51)) && (!refuse || u < 32 || u > 41)) return 0;
  const at = depth(x, z);
  if (at < .56 || at > 3.1) return 0;
  const side = h > 0 ? 1 : -1;
  // Along the east ranks there are no shop fittings. Map the usual
  // 1.2–2.5 m offsets to the 0.57–1.51 m aisle. Two abreast keep 72%
  // of their separation until one reaches a wall or the row of baskets.
  // Project that small change of depth onto the walker's own lateral axis.
  // Along a continuous rank use the depth of the wheels relative to
  // the wall, even when the walker has turned to leave the street.
  // .96 = .28 cos(.48) + .91 sin(.48) for the bike, plus .29 body.
  const avoid = u < 31 ? (at - d + .96) / Math.abs(h) : side * b + room;
  const share = u < 31 ? Math.min(at - .56, at * .28 + .295) : 0;
  const by = side * Math.min(limit, Math.max(avoid, share / Math.abs(h)));
  if (by * side <= 0) return 0;
  // The east side of that pavement is tiled next to the shop wall.
  const kind = ground.kindAt?.(x + c * by, z - s * by);
  if (ground.closed?.(x + c * by, z - s * by) ||
    (kind !== KIND.pavement && !(u < 31 && kind === KIND.tiled))) return 0;
  // The rank ends at the east corner, ahead of the turning pavement.
  if (u < 5) {
    const t = Math.max(0, Math.min(1, (along(x, z) - .12) / 1.28));
    return by * t * t * (3 - 2 * t);
  }
  return by;
}
