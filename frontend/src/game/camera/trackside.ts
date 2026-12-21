import { Vector3 } from 'three';
import { EDWARDS_FIELD, edwardsFrame } from '../track/courseDesign';
import { DS, type Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';

type Land = Pick<TerrainData, 'heightAt'>;
const target = new Vector3(), stand = new Vector3();

/** A ray can clear the hillside yet spend most of its length in shrubs,
 * behind a retaining wall or outside the guardrail. Sample it against the
 * swept road as well. Corresponding distances along the road and the ray
 * are deliberately conservative on tight turns. */
export function panClear(track: Track, land: Land, eye: Vector3, at: number, car: Vector3, s: number) {
  const n = Math.max(3, Math.ceil(Math.abs(s - at) / 2));
  for (let k = 1; k < n; k++) {
    const t = k / n, i = Math.round((at + (s - at) * t) / DS);
    const x = eye.x + (car.x - eye.x) * t, z = eye.z + (car.z - eye.z) * t;
    const y = eye.y + (car.y + 0.5 - eye.y) * t;
    const dx = x - track.pos[3 * i], dz = z - track.pos[3 * i + 2];
    const room = track.width[i] / 2 + 0.18;
    if (dx * dx + dz * dz > room * room || y < land.heightAt(x, z) + 0.3) return false;
  }
  return true;
}

/** Hold one viewpoint for the pan. Try both verges at successively closer
 * points, protecting the actual car at the cut and the stretch it will
 * drive through. A long view on the far side of a blind bend is useless. */
export function placePan(track: Track, land: Land, car: Vector3, s: number, eye: Vector3) {
  // A car near a rail seldom returns to the centre within one frame.
  // Keep its current lane through the opening of the shot.
  const i = 3 * Math.round(s / DS);
  track.pointAt(s, 0, target);
  const offset = (car.x - target.x) * track.right[i] + (car.z - target.z) * track.right[i + 2];
  const lane = Math.max(-0.45, Math.min(0.45, offset / track.widthAt(s)));
  let best = -Infinity, chosen = s, previous = -1;
  for (const lead of [70, 50, 34, 22, 12]) {
    const at = Math.min(track.length, s + lead);
    if (at === previous) continue;
    previous = at;
    let arm = track.widthAt(at) / 2 - 0.5, height = 2.9, prefer = 0;
    // On the airfield the drivable width extends past the BAK-12 huts
    // and the finish masts (airbaseStructures). Keep the pan and subject
    // on the same side of them for the whole 70 m approach and 80 m exit.
    const j = Math.round(at / DS), zone = track.zone[j];
    if (zone === 'runway' || zone === 'lakebed') {
      const [a] = edwardsFrame().of(track.pos[j * 3], track.pos[j * 3 + 2]);
      const { length, width } = EDWARDS_FIELD.runway;
      const huts = Math.abs(Math.min(a, length - a) - 460) < 90;
      if (huts || at > track.finishS - 95) {
        if (Math.abs(offset) > width / 2 + (huts ? 19 : 14)) {
          prefer = Math.sign(offset);
          if (huts) height = 7; // the outer verge is only 2 m from the roof
        } else {
          arm = width / 2 - 6.5;
          if (Math.abs(Math.abs(offset) - arm) < 12) prefer = -Math.sign(offset);
        }
      }
    }
    for (const side of [1, -1]) {
      // With the car against this rail, prefer the opposite verge. If
      // the bend rules it out, leave room for the wide end of the pan.
      const rail = !track.design.verge && lane * side > 0.25;
      track.pointAt(at, (rail ? arm - 3 : arm) * side, stand);
      stand.y = Math.max(stand.y + height, land.heightAt(stand.x, stand.z) + 1.4);
      const open = panClear(track, land, stand, at, car, s);
      let seen = 0;
      // Count only the unbroken part of the pan, including the approach.
      for (let d = s + 4; d <= Math.min(track.length, at + 80); d += 4) {
        const across = lane * track.widthAt(d) * Math.min(1, Math.max(0, (s + 44 - d) / 20));
        track.pointAt(d, across, target).y += 0.48;
        if (!panClear(track, land, stand, at, target, d)) break;
        seen += 4;
      }
      // Trade at most 24 m of view for clearance. An open sightline
      // at the cut still beats any view already blocked.
      const tight = rail || side * prefer < 0;
      const score = (open ? 200 : 0) + Math.max(0, seen - (tight ? 24 : 0)) + (at - s) * 0.3;
      if (score > best) {
        best = score;
        chosen = at;
        eye.copy(stand);
      }
    }
    if (best > 200 + lead + 72) break;
  }
  return chosen;
}
