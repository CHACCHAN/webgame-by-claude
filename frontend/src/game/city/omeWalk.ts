// The two abutments of 青梅街道ガード are continuous retaining walls.
// Close the gaps between the pack's irregular embankment and the slab.
import type { BridgeOut } from './bridges';
import { paint, STUFF, type Paint, type V3 } from './mesh';
import { FOOT, SEAT, Z, type Point, type Walk } from './omePlan';

const WHITE = paint('#d4d2c7', STUFF.paint), SOLE = paint('#948672', STUFF.concrete);
const GREEN = paint('#39816a', STUFF.paint), CAST = paint('#a29c8e', STUFF.concrete);
const LEDGE = paint('#616862', STUFF.concrete);

export function addOmeWalk(o: BridgeOut, x0: number, { side, start, from, to, end }: Walk, far: boolean) {
  const at = (p: Point, h: number): V3 => [p[0] - x0, h, p[1] - Z];
  const face = (a: Point, b: Point, lo: number, hi: number, c: Paint) =>
    o.solids.quad(at(a, lo), at(a, hi), at(b, hi), at(b, lo), c);
  const stop = (a: Point, b: Point) => {
    if (!far) o.stops.push(a[0] - x0, a[1] - Z, b[0] - x0, b[1] - Z, FOOT, SEAT);
  };
  if (start) face(start, from, FOOT, SEAT, CAST), stop(start, from);
  if (end) face(to, end, FOOT, SEAT, CAST), stop(to, end);
  if (far) {
    face(from, to, FOOT, SEAT, WHITE);
    return;
  }
  stop(from, to);
  const north = side === 'north', top = north ? 32.03 : 32.53;
  face(from, to, FOOT, top, north ? SOLE : GREEN);
  face(from, to, top, 34.87, WHITE);
  face(from, to, 34.87, 35.08, LEDGE);
  face(from, to, 35.08, SEAT, CAST);
}
