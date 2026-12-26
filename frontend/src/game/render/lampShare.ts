/**
 * How much the lamps of a vehicle count where the player is, beside the street lamps' own level there.
 *
 * On a course a street lamp is drawn with about the light it has (`LAMP_CANDELA`), and what a vehicle's lamps throw is set
 * against that. The town's lamps are drawn with a fifth of it and less, by what else lights their street (`city/street.ts`
 * `POWER` × `city/lampLevel.ts`): that is its exposure. A tail lamp at a course's level is five to twenty-five times too
 * strong beside them: up to 12-26 it stood as a red cloud on the road behind the player's car in every lit street, where a
 * photograph shows nothing red but the lens. `City.update` says the share, 1 where there is no town (`Game.updateBeams`).
 *
 * `rear`: tail and stop lamps, reversing lamps and flames, on the road and on what hangs in the air.
 * `image`: the same lamps' lenses mirrored in the wet road: an image of a lens is as light as the lens, whatever else lights the
 * street; it is held down by less.
 * `beam`: the headlamps. Held up on purpose: a driver sees the road by them in a dark lane, and among shops they hardly count.
 */
export const LAMP_SHARE = { rear: 1, image: 1, beam: 1 };

/** `level`: a street lamp's light beside one of a course, where the player is (null: this is a course) */
export function shareLamps(level: number | null) {
  LAMP_SHARE.rear = level ?? 1;
  LAMP_SHARE.image = level === null ? 1 : level ** 0.7;
  LAMP_SHARE.beam = level === null ? 1 : Math.min(1, Math.sqrt(level) * 1.1);
}
