import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Track } from '../track/Track';
import { PHYSICS_DT, PhysicsWorld, initRapier } from './PhysicsWorld';

beforeAll(() => initRapier());

describe('a step without the look for torn soft bodies', () => {
  /** boxes falling on a floor and on each other; some leave on the way, others come: what the free mode does with its tiles, parked cars and peers */
  function run(world: RAPIER.World) {
    const log: number[] = [], bodies: RAPIER.RigidBody[] = [], walls: RAPIER.Collider[] = [];
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20));
    for (let i = 0; i < 360; i++) {
      if (i % 20 === 0) {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation((i % 7) - 3, 4 + (i % 3), (i % 5) - 2));
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.4, 0.9), body);
        world.createCollider(RAPIER.ColliderDesc.ball(0.3).setTranslation(0, 0.5, 0), body);
        bodies.push(body);
        walls.push(world.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 1, 3).setTranslation((i % 11) - 5, 1, 0)));
      }
      if (i % 50 === 49) {
        const gone = bodies.splice(1, 1)[0];
        expect(world.colliders.get(gone.collider(0).handle)).not.toBeNull();
        const inside = [gone.collider(0).handle, gone.collider(1).handle];
        world.removeRigidBody(gone);
        for (const h of inside) expect(world.colliders.get(h) ?? null).toBeNull();
        world.removeCollider(walls.shift()!, true);
      }
      world.step();
      let n = 0;
      world.forEachCollider(() => n++);
      log.push(world.bodies.len(), world.colliders.len(), n);
      for (const b of bodies) {
        const t = b.translation(), v = b.linvel();
        log.push(b.handle, t.x, t.y, t.z, v.x, v.y, v.z);
      }
    }
    return log;
  }

  it('moves everything as the whole step does, and keeps the same lists', () => {
    const plain = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    plain.timestep = PHYSICS_DT;
    const ours = new PhysicsWorld({} as Track, true).world;
    expect(run(ours)).toEqual(run(plain));
  });
});
