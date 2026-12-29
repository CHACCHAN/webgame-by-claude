import type { Building } from './format';

// An upper wall can still bound a tree crown even when the foot of
// the building is open to a street. This copy lives only in the decoded
// tile and travels with the building if the tile is cloned.
interface WithUpperWall extends Building {
  upperWall?: number[];
}

/** Before opening a passage or setting back the ground floor. */
export function keepTreeClearance(b: WithUpperWall) {
  b.upperWall ??= b.ring.slice();
}

export function crownWall(b: WithUpperWall) {
  return b.upperWall ?? (b.build === 3 ? null : b.ring);
}
