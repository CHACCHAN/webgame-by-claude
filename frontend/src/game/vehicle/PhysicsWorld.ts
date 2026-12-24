import RAPIER from '@dimforge/rapier3d-compat';
import type { Track } from '../track/Track';
import { buildRoadCollider, buildWallColliders } from '../track/roadGeometry';

export const PHYSICS_HZ = 120;
export const PHYSICS_DT = 1 / PHYSICS_HZ;

// Collision group bits
export const GROUP_GROUND = 0x0001;
export const GROUP_WALL = 0x0002;
export const GROUP_CAR = 0x0004;
/** stand-ins for other players' cars in online races: they only touch real cars */
export const GROUP_PROXY = 0x0008;
/** the loose things of the town's streets: they meet the ground, walls, each other and what vehicles push before them (`city/things/Shoves.ts`), never a vehicle */
export const GROUP_THING = 0x0010;
export const groups = (membership: number, filter: number) => (membership << 16) | filter;

let initPromise: Promise<void> | null = null;
export function initRapier() {
  if (!initPromise) initPromise = RAPIER.init();
  return initPromise;
}

export { RAPIER };

export interface GroundHit {
  timeOfImpact: number;
  normal: { x: number; y: number; z: number };
}

/** Rapier world holding the static road/wall colliders. Vehicles add their own bodies. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly track: Track;
  /**
   * Only the wheels stand on the ground: a vehicle on its wheels does not touch it with its body (it does once it lies
   * on its side or roof). For ground with kerbs, whose steps the wheels are carried over and an underside would hit.
   */
  readonly wheelsOnly: boolean = false;

  /** `bare`: without the road's and its walls' colliders (the free mode's city brings its own ground: `city/CityPhysics.ts`) */
  constructor(track: Track, bare = false) {
    this.track = track;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = PHYSICS_DT;
    // After every step Rapier (0.21) goes over all bodies and colliders seven times, looking for soft bodies that were
    // torn: 0.3-1 ms a frame in the town, and there are none. (Whatever is removed is taken off its lists at once.)
    this.world.mapNewSoftBodies = () => {};
    if (bare) return;

    const road = buildRoadCollider(track);
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(road.vertices, road.indices)
        .setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR))
        .setFriction(0.9),
    );
    const walls = buildWallColliders(track);
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(walls.vertices, walls.indices)
        .setCollisionGroups(groups(GROUP_WALL, GROUP_CAR))
        .setFriction(0.05)
        .setRestitution(0.15),
    );
    // End caps so nobody can drive off either end of the road.
    for (const s of [0, track.length]) {
      const p = track.pointAt(s);
      const h = track.headingAt(s);
      const w = track.widthAt(s);
      const q = { x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) };
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w / 2 + 3, 3, 0.5)
          .setTranslation(p.x, p.y + 1, p.z)
          .setRotation(q)
          .setCollisionGroups(groups(GROUP_WALL, GROUP_CAR)),
      );
    }
  }

  /**
   * What a wheel stands on: the ground straight down (or along the ray) within `max` m, with the way it faces. The
   * city answers from its survey instead of a collider.
   */
  castGround(ray: RAPIER.Ray, max: number, body: RAPIER.RigidBody): GroundHit | null {
    return this.world.castRayAndGetNormal(ray, max, true, undefined, groups(GROUP_CAR, GROUP_GROUND), undefined, body);
  }

  step() {
    this.world.step();
  }

  dispose() {
    this.world.free();
  }
}
