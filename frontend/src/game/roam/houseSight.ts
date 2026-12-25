import { Vector3 } from 'three';
import { GROUP_CAR, GROUP_WALL, RAPIER, groups } from '../vehicle/PhysicsWorld';

/**
 * Whether the houses let one see from one place to another. Asked of the colliders of their walls (they reach from
 * the ground to the roof and stand round every vehicle: `CityPhysics`); a pole or a sign is no wall and hides nothing.
 */
const WALLS = groups(GROUP_CAR, GROUP_WALL);
const _dir = new Vector3();
const TURN = { x: 0, y: 0, z: 0, w: 1 };
const isWall = (c: RAPIER.Collider) => c.shape.type === RAPIER.ShapeType.TriMesh;
let ball: RAPIER.Ball | null = null, ray: RAPIER.Ray | null = null;

/** how much of the way from `from` to `to` something 60 cm across can go before a wall (0 … 1) */
export function openWay(world: RAPIER.World, from: Vector3, to: Vector3): number {
  ball ??= new RAPIER.Ball(0.3);
  const d = _dir.subVectors(to, from);
  if (d.lengthSq() < 0.01) return 1;
  // (a way as velocity: the time to the hit is the share of it)
  const hit = world.castShape(from, TURN, d, ball, 0, 1, true, undefined, WALLS, undefined, undefined, isWall);
  return hit ? Math.max(0, hit.time_of_impact) : 1;
}

/** no wall between the two (a thin line) */
export function inSight(world: RAPIER.World, from: Vector3, to: Vector3): boolean {
  const d = _dir.subVectors(to, from), far = d.length();
  if (far < 0.1) return true;
  ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  ray.origin = from;
  ray.dir = { x: d.x / far, y: d.y / far, z: d.z / far };
  return world.castRay(ray, far, true, undefined, WALLS, undefined, undefined, isWall) === null;
}

/** nothing that stands (a wall, a post) is where a vehicle's body would be: with its middle `at`, upright, looking along `heading` */
export function standsFree(world: RAPIER.World, body: RAPIER.Shape, at: { x: number; y: number; z: number }, heading: number): boolean {
  return world.intersectionWithShape(at, { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, body, undefined, WALLS) === null;
}

/** … nor in the first `way` metres straight on from there (`rise`: how much higher the ground lies at their end) */
export function goesOn(world: RAPIER.World, body: RAPIER.Shape, at: { x: number; y: number; z: number }, heading: number, way: number, rise = 0): boolean {
  const turn = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
  const along = { x: Math.sin(heading) * way, y: rise, z: Math.cos(heading) * way };
  return world.castShape(at, turn, along, body, 0, 1, true, undefined, WALLS) === null;
}
