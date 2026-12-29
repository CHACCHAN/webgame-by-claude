// The third-floor passage between the two government buildings crosses
// Fureai-dori. In the current survey the two flanking canopies are
// elevated, but the passage itself closes both carriageways at grade.
import { USE, type Sheet } from './format';

const RING = [2371, 7371, 3278, 11978, 2531, 12133, 1611, 7521];

/** Same classification for the street, the two drawing distances and people. */
export function raiseTochoLink(s: Sheet) {
  if (s.i !== -4 || s.j !== 2) return;
  const b = s.tiles[7]?.buildings[8];
  if (b?.build === 2 && b.use === USE.public && b.storeys === 7 &&
      b.base === 412 && b.height === 186 && b.roofs.length === 3 &&
      b.ring.length === RING.length && RING.every((v, i) => b.ring[i] === v)) {
    b.build = 3;
  }
}
