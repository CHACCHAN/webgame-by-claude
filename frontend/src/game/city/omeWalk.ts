// The two abutments of 青梅街道ガード are continuous retaining walls.
// Close the gaps between the pack's irregular embankment and the slab.
import type { BridgeOut } from './bridges';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { Plane } from './shops';
import type { Spots } from './things/spots';
import { addGallery } from './omeGallery';
import { litRail } from './omeRail';
import { frieze, portrait } from './omePrints';
import { FOOT, SEAT, Z, type Point, type Walk } from './omePlan';

const WHITE = paint('#d4d2c7', STUFF.paint), SOLE = paint('#948672', STUFF.concrete);
const GREEN = paint('#39816a', STUFF.paint), CAST = paint('#a29c8e', STUFF.concrete);
const LEDGE = paint('#616862', STUFF.concrete);

export function addOmeWalk(o: BridgeOut & { glows: number[]; spots?: Spots }, x0: number, { side, start, from, to, end, rails, gallery }: Walk, far: boolean) {
  const at = (p: Point, h: number): V3 => [p[0] - x0, h, p[1] - Z];
  const face = (a: Point, b: Point, lo: number, hi: number, c: Paint) =>
    o.solids.quad(at(a, lo), at(a, hi), at(b, hi), at(b, lo), c);
  const stop = (a: Point, b: Point) => {
    if (!far) o.stops.push(a[0] - x0, a[1] - Z, b[0] - x0, b[1] - Z, FOOT, SEAT);
  };
  if (start) face(start, from, FOOT, SEAT, CAST), stop(start, from);
  if (end) face(to, end, FOOT, SEAT, CAST), stop(to, end);
  for (const wall of gallery ?? []) for (let k = 1; k < wall.length; k++) {
    const a = wall[k - 1], b = wall[k];
    if (wall.length === 4 && k !== 2) face(a, b, FOOT, SEAT, CAST);
    stop(a, b);
  }
  if (gallery) addGallery(o, gallery, far);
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
  const f = new Plane(from[0] - x0, from[1] - Z, to[0] - x0, to[1] - Z, 0, Math.hypot(from[0] - to[0], from[1] - to[1]));
  // The narrow pavement is the only way past the pictures. A delivery
  // trolley in front of them could take the entire strip.
  // Continue to the tile edge at the subway entrance. A parked
  // bicycle by the end of the bank would block the outside turn.
  if (gallery) o.spots?.keep(f, -6.7, f.L + 7.4, 1.61, -4.53);
  else o.spots?.keep(f, -0.25, f.L + 0.25, north ? 1.61 : 3.14, -0.08);
  exhibition(o.low, f, north);
  for (const row of rails) litRail(o, x0, row, north);
}

// Measured along the plane looking at it, left to right. A positive d
// projects towards the pavement, on either side of the street.
const RAIL = paint('#675e53', STUFF.metal), EDGE = paint('#dbdace', STUFF.metal);
const ENAMEL = paint('#c1c2bd', STUFF.paint), RUST = paint('#9a6947', STUFF.rust);
const DARK = paint('#564f46', STUFF.paint);

function exhibition(out: Solids, f: Plane, north: boolean) {
  const length = f.L;
  const box = (u: number, w: number, lo: number, hi: number, d: number, thick: number, c: Paint, faces = 59) =>
    f.box(out, u - w / 2, u + w / 2, lo, hi, d - thick / 2, d + thick / 2, c, faces);
  // The feeder conduits turn in under the beam at the return walls.
  for (let i = 0; i < 3; i++) {
    const y = 34.685 + i * 0.068;
    box(length / 2, length, y, y + 0.039, 0.059, 0.044, i === 1 ? RAIL : DARK);
  }
  const n = Math.ceil(length / 2.65);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * length / n;
    box(u, 0.055, 34.63, 34.9, 0.044, 0.113, RAIL);
    box(u, 0.037, 34.93, SEAT, 0.006, 0.019, DARK, 11);
  }
  const frame = (x: number, y: number, w: number, h: number) => {
    const mid = x + w / 2;
    box(mid, w + 0.083, y - 0.04, y + h + 0.04, 0.008, 0.033, RAIL);
    box(mid, w + 0.062, y - 0.029, y + h + 0.029, 0.028, 0.019, EDGE);
    return (u: number, v: number) => f.p(x + w * u, y + v, 0.049);
  };
  if (north) {
    // Twenty vertical prints. Allow for the rise towards the western
    // pedestrian crossing. Keep the fixings level within each bay.
    for (let j = 0; j < 20; j++) {
      const u = length * (j + 0.5) / 20;
      const y = 31.54 + 0.65 * (1 - u / length) ** 2;
      const h = y + 0.49;
      box(u, 1.18, y + 0.19, y + 2.46, 0.002, 0.024, ENAMEL);
      box(u, 1.206, y + 0.166, y + 0.19, 0.009, 0.03, j % 3 ? RAIL : RUST);
      const plate = frame(u - 0.48, h, 0.96, 1.64 * 0.96);
      portrait(out, (x, v) => plate(x, v * 0.96), j);
      const fine = out.sides(8) === 8;
      for (const side of [-0.553, 0.553]) {
        for (let i = 0; i <= 8; i += fine ? 1 : 4) {
          const mid = y + 0.234 + i * 0.272;
          box(u + side, 0.027, mid - 0.014, mid + 0.014, 0.02, 0.017, i === 0 && j % 4 === 0 ? RUST : RAIL, fine ? 59 : 8);
        }
      }
    }
  } else {
    // Wide panels on the other wall. No frame spans a seam between
    // tiles, so arrivals from either end see complete pictures.
    const main = length > 30;
    const mural = (left: number, width: number, id: number) => {
      const plate = frame(left, 32.83, width, 1.5);
      frieze(out, (u, v) => plate(u, 1.5 * v), id, width);
    };
    if (main) {
      mural(0.51, 15, 0);
      mural(16.63, 14.8, 1);
      mural(32.6, 4.95, 2);
    } else mural(0.48, 3.54, 3);
  }
}
