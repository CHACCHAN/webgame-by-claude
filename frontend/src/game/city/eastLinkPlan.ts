// Three single spans in the pack have walls all the way to the road.
// Recognise the individual surveys, never a building by its use alone.
// See docs/realism/east-links.md for the sources and vertical estimates.
import { USE, type Building, type Sheet } from './format';
import { keepTreeClearance } from './treeCanopy';

const spans = [
  { name: 'musashino', j: 1, tile: 15, at: 13, base: 378, height: 154, original: 1, use: USE.shop, floors: 1,
    ring: [-186, 8788, -35, 7942, 424, 8016, 275, 8855], roof: [162, 162, 157] },
  { name: 'annex', j: 1, tile: 7, at: 28, base: 320, height: 160, original: 2, use: USE.public, floors: 8,
    ring: [4576, 6784, 4785, 6861, 4382, 8258, 4172, 8187], roof: [] },
  { name: 'south', j: 2, tile: 3, at: 15, base: 371, height: 229, original: 1, use: USE.shop, floors: 1,
    ring: [9639, 555, 9344, 383, 9641, -142, 9936, 29], roof: [] },
] as const;

export type EastLink = (typeof spans)[number]['name'];
// As with the tree envelope, this annotation stays with a cloned tile.
interface Raised extends Building {
  span?: EastLink;
}

export function eastLink(b: Raised) {
  return b.build === 3 ? b.span : undefined;
}

/** Called as part of decoding for the scene, pedestrians and traffic. */
export function raiseEastLinks(s: Sheet) {
  if (s.i !== -2) return;
  for (const p of spans) {
    if (s.j !== p.j) continue;
    const b: Raised | undefined = s.tiles[p.tile]?.buildings[p.at];
    if (!b || b.build !== p.original || b.use !== p.use || b.storeys !== p.floors ||
        b.base !== p.base || b.height !== p.height || b.walls.length !== 4 ||
        b.roofs.length !== p.roof.length || b.ring.length !== p.ring.length ||
        !p.ring.every((v, i) => b.ring[i] === v) ||
        !p.roof.every((v, i) => b.roofs[i].y.length === 1 && b.roofs[i].y[0] === v)) continue;
    keepTreeClearance(b);
    b.span = p.name;
    b.build = 3;
  }
}
