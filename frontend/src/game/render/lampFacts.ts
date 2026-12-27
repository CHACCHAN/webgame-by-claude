// The lamps' numbers that workers need too (no three.js here).

/** how far a street lamp's light reaches (m) */
export const LAMP_REACH = 42;
/**
 * … and a tunnel's (m, along the ground): they hang every 12 m in two rows, and a cell of the town's grid has room for eight of
 * them (their light ends two metres before this: eight at most are within it). With the street lamps' reach seven of each row counted, the last ones of two rows dropped out from one cell to the
 * next while they still gave a twentieth of the light: a hard upright step in the brightness of the wall.
 */
export const HALL_REACH = 24;
/**
 * The point light hangs this far below the fixture, never right against it: a point light a few cm from the
 * rock-shed ceiling or a cutting made a blinding hot spot that flooded the screen with bloom.
 */
export const LAMP_LIGHT_DROP = 0.9;
/** a lamp's depth map: texels along its side (`lampDepth.ts`) */
export const LAMP_TILE = 94;
/** a town's streets: what a full texel of the light that sunlit walls send down means, as a share of the sun's (`city/light.ts`) */
export const BOUNCE_MOST = 0.36;
/** a street lamp's light to all sides: how it falls off, how bright (cd, × the preset's `lampsOn`) */
export const LAMP_DECAY = 1.7, LAMP_CANDELA = 170;
/**
 * The pool under a lamp: what its reflector throws down, ∝ cos² of the angle from straight down, as light on a
 * surface (the old light map's numbers: 17 × 55 cos³ / (d² + 4) on level ground, capped where it would saturate).
 * A material takes `userData.lampBeam` of it (the road 1, verges less, anything else none unless it says so).
 */
export const LAMP_BEAM = 17, BEAM_SHAPE = 55;
/**
 * A street lamp is a cut-off luminaire: its reflector throws the light down and to the sides, and next to nothing
 * above its own horizontal. `sine`: the light is whole from this far below the horizontal (the sine of the angle:
 * 0.25 = 14.5°, a cut-off head's 75° from straight down) and falls to `spill` at the horizontal and above it. `spill` is
 * not the fixture's own stray light but what the lit road under it sends back up (a tenth to a fifth of the pool,
 * seen from a ceiling over it under a third of the half-space): a rock shed's ceiling is dim, not black. As a bare
 * bulb (`spill` 1, until v3.4.1) the lamps lit crowns to their tops, shed ceilings and pole tops as brightly as the road.
 * `LampField.spill` is live for a probe.
 */
export const LAMP_CUT = { sine: 0.25, spill: 0.04 };
/** the share of a lamp's light that goes where `below` is the sine of the angle under its horizontal (what the shader works out: for tests) */
export function lampCut(below: number, spill = LAMP_CUT.spill) {
  const t = Math.min(1, Math.max(0, below / LAMP_CUT.sine));
  return spill + (1 - spill) * t * t * (3 - 2 * t);
}
/** What a lamp of full output gives level ground `d` m from its foot, `high` m under it: the shader's sum, in its units. */
export function lampOnGround(d: number, high: number) {
  const up = high - LAMP_LIGHT_DROP, far = Math.hypot(d, up), r2 = d * d + high * high;
  const edge = Math.max(0, 1 - (far / LAMP_REACH) ** 4), sine = up / far;
  return LAMP_CANDELA * far ** -LAMP_DECAY * edge * edge * lampCut(sine) * sine + LAMP_BEAM * Math.min(1, (BEAM_SHAPE * (high / Math.sqrt(r2)) ** 3) / (r2 + 4));
}
