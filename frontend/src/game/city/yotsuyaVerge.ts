// The sign is painted into the street mesh. The parking worker keeps
// its own map: no new spawn exclusions or signal controllers.
import { KIND, type Tile } from './format';
import { post } from './furniture';
import { roadPanel } from './gyoenDisplayGlyphs';
import { paint, STUFF } from './mesh';
import { MARK, type Layer } from './paving';
import { disc, rounded } from './shapes';
import type { StreetOut } from './street';
import { barrier, cabinet, front, hedge, lowBank, plate } from './yotsuyaVergeLot';

const zinc = paint('#9b9d98', STUFF.galv), rim = paint('#96979a', STUFF.paint);
const lip = paint('#c1c4c2', STUFF.galv);
const shadow = paint('#3b4041', STUFF.worn), graphite = paint('#242426', STUFF.worn);
const white = paint('#ebece7', STUFF.paint), red = paint('#bd2933', STUFF.paint), blue = paint('#1d5790', STUFF.paint);
const enamel = paint('#55453b', STUFF.worn), copper = paint('#715644', STUFF.worn);

// Route the guide behind the planting. The two corner borders meet
// the sheet edge twice and the ordinary 1.5 m offset ends in the hedge.
// Keep the warning at the lowered kerb in the standard crossing pass.
export const promenade = [10963, 704, 12340, 704, 12440, 674, 12525, 674, 12586, 664];
export const spur = [12610, 640, 12598, 592];

export function vergeWalk(walk: Pick<Tile, 'bars' | 'borders'>, layer: Layer, north: boolean) {
  if (north) return { ...walk, borders: walk.borders.filter(b => b !== front) };
  const paving = 1 << KIND.pavement;
  for (const line of [promenade, spur]) layer.strip(line, false, -15, 15, paving, MARK.guide, 0, .5);
  layer.rect(10933, 704, 0, 60, 90, paving, MARK.warn, 0, .8);
  layer.rect(12616, 664, 0, 60, 60, paving, MARK.warn, 0, .8);
  return { ...walk, borders: walk.borders.filter((_, i) => i !== 7 && i !== walk.borders.length - 1) };
}

export function vergeFixture(o: StreetOut, y: (x: number, z: number) => number, north: boolean, stops: number[]) {
  // The three post circles along each hedge and the rail leave gaps.
  // Close the same span for a vehicle and the walking proximity map.
  for (const row of north ? [hedge, barrier] : [lowBank]) {
    const { pts } = row, rail = row === barrier;
    for (let i = 2; i < pts.length; i += 2) {
      const a = pts[i - 2] / 100, b = pts[i - 1] / 100, c = pts[i] / 100, d = pts[i + 1] / 100;
      const lo = Math.min(y(a, b), y(c, d)), hi = Math.max(y(a, b), y(c, d));
      stops.push(a, b, c, d, lo + (rail ? .20 : 0), hi + (rail ? .78 : .5));
    }
  }
  const g = o.tall, fine = o.low;
  if (north) {
    const [x, z, radius] = plate, foot = y(x, z), h = 35.43;
    const s = 3 / Math.sqrt(10), c = -s / 3;
    const { p, rect, stroke, box } = roadPanel(g, x, z, h, s, c);
    post(g, x, foot, z, h + .44 - foot, .054, .048, 12, zinc);
    // Folded frame. From the vehicle the inner wall darkens the
    // recessed face. Turn the outside edge down over the back panel.
    box(0, 0, .107, .673, 1.082, .075, rim);
    const section = (u: number, v: number, d: number) => [
      p(-u, -v, d), p(u, -v, d), p(u, v, d), p(-u, v, d),
    ];
    let previous = section(.3365, .541, .1445);
    for (const [u, v, d, colour] of [
      [.329, .534, .178, rim], [.322, .527, .185, zinc],
      [.291, .470, .185, lip], [.284, .463, .178, rim], [.284, .463, .148, shadow],
    ] as const) {
      const next = section(u, v, d);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        g.quad(previous[i], previous[j], next[j], next[i], colour);
      }
      previous = next;
    }
    rect(-.285, -.464, .285, .464, .148, shadow);
    rect(-.284, -.463, .284, .463, .15, white);
    disc(g, ...p(0, 0, .154), s, c, .219, g.sides(32), red);
    disc(g, ...p(0, 0, .158), s, c, .172, g.sides(32), blue);
    stroke(-.135, .135, .135, -.135, .041, .162, red);
    const detail = roadPanel(fine, x, z, h, s, c);
    for (const v of [-.337, .337]) {
      g.tube(x, z, h + v - .04, h + v + .04, .058, .058, 10, shadow);
      detail.box(0, v, .048, .481, .063, .056, zinc);
      for (const sign of [-1, 1]) {
        detail.box(sign * .075, v, .018, .021, .026, .022, shadow);
        disc(fine, ...p(sign * .306, v, .187), s, c, .007, 6, shadow);
      }
    }
    o.posts.push(x, z, radius, h + .541 - foot);
    return;
  }

  const [x, z, radius] = cabinet, foot = y(x, z);
  const s = 2 / Math.sqrt(5), c = -s / 2;
  const { box } = roadPanel(fine, x, z, foot, s, c);
  rounded(g, x, z, foot - .067, foot + .104, .704, .469, c, -s, .026, shadow);
  rounded(g, x, z, foot + .1, foot + 1.344, .654, .423, c, -s, .012, enamel);
  rounded(g, x, z, foot + 1.329, foot + 1.376, .692, .45, c, -s, .012, copper);
  box(0, .724, .216, .602, 1.125, .012, graphite);
  box(0, .724, .224, .587, 1.105, .009, enamel);
  box(.217, .68, .232, .046, .153, .024, shadow);
  box(.217, .68, .246, .023, .122, .01, zinc);
  for (const v of [.301, 1.12]) {
    box(-.306, v, .219, .028, .083, .029, copper);
    for (let j = 0; j < 4; j++) box(0, v + .022 * j, .234, .272, .012, .015, shadow);
  }
  o.posts.push(x, z, radius, 1.376);
}
