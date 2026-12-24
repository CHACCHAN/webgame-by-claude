/** The land the city's data covers (metres, the game's frame): the ward and what is seen from its edge. */
export const AREA = { x0: -4096, z0: -3584, x1: 4096, z1: 3584 };
/** a tile's side (m); tile (i, j) covers x0 + i·TILE … , z0 + j·TILE … */
export const TILE = 128;
