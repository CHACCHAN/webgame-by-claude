import { expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { AutobahnTraffic } from './autobahnTraffic';

interface Car {
  s: number;
  lat: number;
  dir: number;
  speed: number;
  half: number;
}

it('keeps the traffic in travel order through overtakes, camera cuts and long frames', () => {
  const track = new Track(COURSES.autobahn.design);
  const traffic = new AutobahnTraffic(track, [-18, -22, -26], [-4, 0, 4]);
  const { lanes, vehicles } = traffic as unknown as { lanes: Map<number, Car[]>; vehicles: Car[] };
  let gap = Infinity, nearestInsert = Infinity, reversals = 0, resets = 0, unordered = 0;
  let elapsed = 0;
  for (let tick = 0, s = 0; tick < 3600; tick++) {
    const dt = [1 / 30, 1 / 60, 1 / 120, 0.11, 0.19][tick % 5];
    const cut = tick % 135 === 0;
    s = cut ? (tick * 37.87) % (track.finishS - 1400) + 32 : s + 64 * dt;
    const before = vehicles.map((v) => v.s);
    elapsed += dt;
    traffic.update(elapsed, track.pointAt(s));
    let count = 0;
    for (const [lat, lane] of lanes) {
      count += lane.length;
      for (let i = 0; i < lane.length; i++) {
        const v = lane[i], leader = lane[i - 1];
        if (v.lat !== lat || !Number.isFinite(v.s) || v.speed < 0) unordered++;
        if (leader) gap = Math.min(gap, (leader.s - v.s) * v.dir - leader.half - v.half);
      }
    }
    if (count !== vehicles.length) unordered++;
    if (!cut) vehicles.forEach((v, i) => {
      const delta = (v.s - before[i]) * v.dir;
      if (Math.abs(delta) > 6) {
        nearestInsert = Math.min(nearestInsert, v.s - s);
        resets++;
      } else if (delta < -1e-5) reversals++;
    });
  }
  expect(unordered).toBe(0);
  expect(gap).toBeGreaterThanOrEqual(3 - 1e-5);
  expect(resets).toBeGreaterThan(100);
  expect(nearestInsert).toBeGreaterThan(1000);
  expect(reversals).toBe(0);
});
