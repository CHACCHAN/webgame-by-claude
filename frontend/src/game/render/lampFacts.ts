// The lamps' numbers that workers need too (no three.js here).

/** how far a street lamp's light reaches (m) */
export const LAMP_REACH = 42;
/**
 * The point light hangs this far below the fixture, never right against it: a point light a few cm from the
 * rock-shed ceiling or a cutting made a blinding hot spot that flooded the screen with bloom.
 */
export const LAMP_LIGHT_DROP = 0.9;
/** a lamp's depth map: texels along its side (`lampDepth.ts`) */
export const LAMP_TILE = 94;
/** a town's streets: what a full texel of the light that sunlit walls send down means, as a share of the sun's (`city/light.ts`) */
export const BOUNCE_MOST = 0.36;
