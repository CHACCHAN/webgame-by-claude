import type { Berth, RoamTown } from './RoamTown';

/** The town's surfaces (`CityPhysics`): the land at a place, and the highest floor there under a height. */
interface Ground {
  heightAt(x: number, z: number): number | null;
  floorUnder(x: number, z: number, from: number): number | null;
}

/** a bank or a deck stands in the camera's way from this height over the road on, a deck up to that one (m) */
const LOW = 3, HIGH = 9;
/** as far as the camera swings round a tank (m; the same for every vehicle, or the place would change with the choice) */
const REACH = 14;
/** how far along the street an open place is looked for (m) */
const ALONG = [0, 20, -20, 40, -40, 60, -60, 90, -90, 130, -130];

/** nothing but houses round a place, as far as the garage's camera swings: no railway bank, no bridge over it, no cutting */
export function openRound(ground: Ground, at: { x: number; z: number }): boolean {
  const road = ground.heightAt(at.x, at.z);
  if (road === null) return true;
  for (let i = 0; i < 25; i++) {
    const r = i ? (REACH * (1 + ((i - 1) % 2))) / 2 : 0, a = (i * Math.PI) / 12, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
    if ((ground.heightAt(x, z) ?? road) > road + LOW || (ground.floorUnder(x, z, road + HIGH) ?? road) > road + LOW) return false;
  }
  return true;
}

/**
 * Where a vehicle is shown in the town: in a lane of the next street wide enough for a train and for the camera, and
 * not under a bridge while there is an open place along the street (the camera stood on the rails over it).
 */
export function showroom(town: Pick<RoamTown, 'berth'>, ground: Ground, at: { x: number; z: number; heading: number }, width: number): Berth | null {
  let first: Berth | null = null;
  for (const d of ALONG) {
    const b = town.berth(at.x + Math.sin(at.heading) * d, at.z + Math.cos(at.heading) * d, { heading: at.heading, wide: true, inside: true, width });
    if (b && openRound(ground, b)) return b;
    first ??= b;
  }
  return first;
}
