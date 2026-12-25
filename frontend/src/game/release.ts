/**
 * What is built but not shown to players yet. Each entry is switched on here, in the code, at its release; until
 * then a build can be made with it for checks (`VITE_TANKS=1 npm run build`, `TANKS=1 npx tsx tools/…`,
 * `TANKS=1 npx vitest run`): never by anything a player can set. The server has the same switch
 * (backend/config/game.php `$release`; a vitest compares the two).
 *
 * `edwards`: the Edwards AFB course and the three fighters that run only there (open since 11-13).
 * `tanks`: the five tanks with their guns (vehicle/tanks.ts, weapons/); own models, figures checked against sources
 * (docs/TANK_FIGURES.md); open since 11-20 (v2.8.0, the owner's word after the five sheets).
 * `citytrees`: Shinjuku's street trees and the azaleas along its kerbs (city/trees.ts, city/planting.ts;
 * tools/blender/nature): off until the owner has seen the sheets in docs/visuals/city-trees. Until then its streets
 * have none: no tree, pit or trunk, and the hedges are plain bodies.
 * `cityfleet`: the town's own traffic (taxi, minivan, kei van, truck, bus, hatchback; tools/blender/traffic): off until
 * the owner has seen the sheets in docs/visuals/city (fleet-*.jpg). Until then the game's own cars drive in Shinjuku.
 * `citypeople`: the people in Shinjuku's streets (city/people/, tools/blender/people): off until the owner has seen the
 * sheets docs/visuals/city/people-*.jpg. Until then nothing of them is loaded, worked out or drawn.
 * `cityline`: the private railway line along Shinjuku's north with its commuter train, and the level crossings that shut
 * for it (city/traffic/rails.ts, crossings.ts; tools/blender/traffic/commuter.py): off until the owner has seen the train's
 * sheet (docs/visuals/city/train-commuter.jpg). Until then no train runs there and the crossings' arms stand up.
 * `citythings`: what stands loosely in Shinjuku's streets and can be knocked over (bicycles, boards, plant pots, crates,
 * refuse bags, cones …; city/things/, tools/blender/things): off until the owner has seen the sheets
 * docs/visuals/city/things-*.jpg. Until then the ground before its houses is as it was, to the byte.
 */
/** A check build's switch (`VITE_<NAME>=1` / `<NAME>=1`), for the next entry that is not open yet. */
export const asked = (name: string): boolean => {
  const vite = (import.meta as { env?: Record<string, string | undefined> }).env;
  const node = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return vite?.[`VITE_${name}`] === '1' || node?.[name] === '1';
};

export const RELEASED = {
  edwards: true,
  tanks: true,
  citytrees: asked('CITYTREES'),
  cityfleet: asked('CITYFLEET'),
  citypeople: asked('CITYPEOPLE'),
  cityline: asked('CITYLINE'),
  citythings: asked('CITYTHINGS'),
};
