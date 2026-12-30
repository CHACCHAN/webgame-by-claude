// Additional run with scheduled vehicles, matching People.meet.
// Do not put a player vehicle on the approach during the survey.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Vector3 } from 'three';
import { decodeFar, farHeight } from '../../src/game/city/far';
import type { Walkers } from '../../src/game/city/people/Walkers';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { Schedule } from '../../src/game/city/traffic/schedule';
import { MODE, Traffic, type Car, type Ground } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { PACK, type World } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

interface Stand {
  x: number; y: number; z: number; name: string; u: number;
  l: number; w: number; s: number; c: number;
}

export async function vehicleSurvey(world: World, eye: Vector3, fps: number) {
  const { roads, web, marks, crossings } = await trafficWorld();
  const models = fleetModels(), dt = 1 / fps;
  const builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
  const far = decodeFar(gunzipSync(readFileSync(PACK + '/far.bin'))), physics = world.physics;
  const ground: Ground = {
    surface: (x, z, h) => physics.surface(x, z, h) ?? farHeight(far, x, z),
    heightAt: (x, z) => physics.heightAt(x, z) ?? farHeight(far, x, z),
    kindAt: (x, z) => physics.kindAt(x, z), indoors: (x, z, y) => physics.indoors(x, z, y),
  };
  return (stands: Stand[]) => {
    const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true,
      crossings.length ? new LevelCrossings(crossings) : null);
    const view = new Traffic(ground, FLEET, builds, roads.controllers);
    const nearby: Car[] = [], seen = new Set<number>(), hash = createHash('sha256');
    const near = new Map<number, { gap: number; who: string }>();
    let minimum = Infinity, closest = '', samples = 0;
    return {
      move(now: number, frame: number, people: Walkers) {
        if (!(frame % fps)) for (const tick of schedule.advance(now, eye.x, eye.z, 1e9, { again: !frame })) view.feed(tick);
        view.update(now, dt, eye, []);
        const { aside } = people;
        aside.begin(eye.x, eye.z);
        nearby.length = 0;
        for (const c of view.shown) {
          if (c.mode === MODE.parked || Math.abs(c.x - eye.x) >= 190 || Math.abs(c.z - eye.z) >= 190) continue;
          aside.add(c, c.x, c.y, c.z, c.heading, c.v, c.kind.length / 2, c.kind.width / 2, c.mode !== MODE.loose, dt);
          if (c.x < -1065 || c.x > -973 || c.z < 782 || c.z > 827) continue;
          nearby.push(c);
          samples++;
          seen.add(c.id);
          // Separation of the two oriented rectangles on their four
          // axes. A positive maximum bounds the true clearance below.
          const s = Math.sin(c.heading), t = Math.cos(c.heading), l = c.kind.length / 2, w = c.kind.width / 2;
          for (const p of stands) {
            if (Math.abs(p.y - c.y) > 2.5) continue;
            const dx = p.x - c.x, dz = p.z - c.z, same = Math.abs(s * p.s + t * p.c), cross = Math.abs(s * p.c - t * p.s);
            const gap = Math.max(
              Math.abs(dx * s + dz * t) - l - p.l * same - p.w * cross,
              Math.abs(dx * t - dz * s) - w - p.w * same - p.l * cross,
              Math.abs(dx * p.s + dz * p.c) - p.l - l * same - w * cross,
              Math.abs(dx * p.c - dz * p.s) - p.w - w * same - l * cross);
            if (gap < (near.get(c.id)?.gap ?? Infinity))
              near.set(c.id, { gap, who: [now, c.kind.id, p.name, p.u.toFixed(3)].join('/') });
          }
          hash.update(JSON.stringify([frame, c.id, c.x, c.y, c.z, c.heading, c.v, c.mode]));
        }
        for (const horn of view.horns) people.horn(horn.x, horn.z);
        aside.end();
      },
      shoulder(x: number, y: number, z: number, id: number, now: number) {
        for (const c of nearby) {
          if (Math.abs(y - c.y) > 2.5) continue;
          const s = Math.sin(c.heading), t = Math.cos(c.heading), dx = x - c.x, dz = z - c.z;
          const a = Math.abs(dx * s + dz * t) - c.kind.length / 2;
          const b = Math.abs(dx * t - dz * s) - c.kind.width / 2;
          const gap = Math.hypot(Math.max(0, a), Math.max(0, b)) + Math.min(0, Math.max(a, b)) - .24;
          if (gap < minimum) {
            minimum = gap;
            closest = [now, c.id, id, x, z].join('/');
          }
        }
      },
      report(hour: string) {
        for (const [id, r] of near) if (r.gap < 6) console.log(hour, 'vehicle', id, r.gap.toFixed(4), r.who);
        console.log(hour, 'traffic', seen.size, samples, minimum.toFixed(4), closest, hash.digest('hex'));
      },
    };
  };
}
