// The third-floor passage between the two government buildings crosses
// Fureai-dori. In the current survey the two flanking canopies are
// elevated, but the passage itself closes both carriageways at grade.
import { keepTreeClearance } from './treeCanopy';
import { LEVEL, PROP, USE, type Building, type Sheet } from './format';

const RING = [2371, 7371, 3278, 11978, 2531, 12133, 1611, 7521];

export function isTochoDeck(b: Building) {
  const r = b.ring;
  if (b.build !== 3 || b.use !== USE.other || b.storeys || b.roofs.length || r.length !== 46) return false;
  const sum = r.reduce((s, x, i) => s + x * (i + 1), 0);
  return (b.base === 402 && b.height === 40 && r[0] === 2973 && sum === 7166356)
    || (b.base === 393 && b.height === 27 && r[0] === 1435 && sum === 6248997);
}

/** Same classification for the street, the two drawing distances and people. */
export function raiseTochoLink(s: Sheet) {
  if (s.i !== -4 || s.j !== 2) return;
  const b = s.tiles[7]?.buildings[8];
  if (b?.build === 2 && b.use === USE.public && b.storeys === 7 &&
      b.base === 412 && b.height === 186 && b.roofs.length === 3 &&
      b.ring.length === RING.length && RING.every((v, i) => b.ring[i] === v)) {
    keepTreeClearance(b);
    b.build = 3;
    // The road lights at the two western corners keep their feet and
    // heights. Turn their arms along the kerb to clear the curved wall.
    const { buildings, props } = s.tiles[7]!;
    if (buildings[9] && isTochoDeck(buildings[9])) {
      for (const p of props) {
        if (p.t !== PROP.lamp || p.p !== 0 || p.level !== LEVEL.ground) continue;
        if (p.x === 1371 && p.z === 11005 && p.a === 136) p.a = 160;
        if (p.x === 1050 && p.z === 8910 && p.a === 8) p.a = 240;
      }
    }
  }
}
