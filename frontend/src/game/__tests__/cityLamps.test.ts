import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CityLamps } from '../city/lamps';
import type { CityStream } from '../city/CityStream';
import { SIGHT, SIGHT_BYTES } from '../city/light';
import { INDOORS } from '../city/tunnels';
import { FIELD_LAMPS, LAMP_REACH, TOWN_LAMPS, TOWN_SIZE, UNDER_LAMPS, lampOnGround, type LampField } from '../render/lampField';
import { CELLS_ROW, FIELD_TABLE, TABLE_ROW } from '../render/lightAtlas';

const ROW = 768;
interface Lamp {
  x: number;
  z: number;
  level: number;
  high: number;
  /** hangs in a tunnel */
  hall?: boolean;
}
/** what the shader is told of these lamps when somebody stands at the middle of the place */
function field(lamps: Lamp[], way: [number, number][] = [[0, 0]], most?: number, share?: number) {
  const data = new Uint8Array(ROW * (TABLE_ROW + 4) * 4), frame = { x0: 0, z0: 0 }, shown = { calls: 0, early: 0 };
  const near = { key: 't', x: 0, z: 0, data: { lamps: Float32Array.from(lamps.flatMap((l) => [l.x, l.high, l.z, l.hall ? INDOORS : 1, l.level, l.high])), sights: new Uint8Array(lamps.length * SIGHT_BYTES).fill(255), depths: null } };
  const city = new CityLamps({ near: new Map([['t', near]]) } as unknown as CityStream, most);
  city.reset();
  const to = { atlas: { data, lampShadows: false, patch: () => {} }, adopt: (_: unknown, l: { x0: number; z0: number }) => Object.assign(frame, l) } as unknown as LampField;
  for (const [x, z] of way) for (let before = data.slice(); ; before = data.slice()) {
    shown.calls++;
    if (city.update(new THREE.Vector3(x, 0, z), to, share)) break;
    if (before.some((v, i) => v !== data[i])) shown.early++;
  }
  const word = (o: number) => (data[o] * 256 + data[o + 1]) / 65535, side = TOWN_SIZE * SIGHT;
  // (a lamp's number in the table is its place in the list plus one)
  const of = (id: number): Lamp => {
    const o = 4 * (TABLE_ROW * ROW + id), b = o + 4 * ROW, x = frame.x0 + word(o) * side, z = frame.z0 + word(o + 2) * side;
    return { ...lamps.reduce((a, l) => (Math.hypot(l.x - x, l.z - z) < Math.hypot(a.x - x, a.z - z) ? l : a)), x, z, level: data[b + 3] / 255 };
  };
  const cell = (i: number, j: number) => {
    // (as the shader reads it: four in the cell's texel, four in the one `TOWN_SIZE` columns further on, four in a third)
    const o = 4 * ((CELLS_ROW + j - frame.z0 / SIGHT) * ROW + i - frame.x0 / SIGHT);
    const ids = [0, 1, 2].flatMap((t) => [...data.subarray(o + 4 * TOWN_SIZE * t, o + 4 * TOWN_SIZE * t + FIELD_LAMPS)]), n = ids.indexOf(0) < 0 ? ids.length : ids.indexOf(0);
    expect(n).toBeLessThanOrEqual(TOWN_LAMPS + UNDER_LAMPS);
    expect(ids.slice(n).some(Boolean), 'a gap ends the shader\'s walk').toBe(false);
    return ids.filter(Boolean).map(of);
  };
  return { cell, data, shown };
}
const light = (list: Lamp[], x: number, z: number) => list.reduce((s, l) => {
  const d = Math.hypot(x - l.x, z - l.z);
  return s + (d < LAMP_REACH ? l.level * lampOnGround(d, l.high) : 0);
}, 0);

/** a big junction: a tall lamp at each corner, the avenue's own ones every 23 m on both sides, small ones in the lanes behind */
const junction: Lamp[] = [
  ...[-1, 1].flatMap((a) => [-1, 1].map((b) => ({ x: a * 17, z: b * 15, level: 1, high: 10.7 }))),
  ...[-1, 1].flatMap((b) => [-86, -63, -40, 40, 63, 86].map((x) => ({ x: x + 5 * b, z: b * 14, level: 0.7, high: 9.9 }))),
  ...[-1, 1].flatMap((a) => [-46, -29, 29, 46].map((z) => ({ x: a * 9, z, level: 0.36, high: 5.1 }))),
];

describe('the lamps round the player', () => {
  it('a piece of ground has those that light it most', () => {
    const { cell } = field(junction);
    for (let j = -20; j < 20; j++) for (let i = -20; i < 20; i++) {
      const x = (i + 0.5) * SIGHT, z = (j + 0.5) * SIGHT, best = junction.map((l) => light([l], x, z)).sort((a, b) => b - a).slice(0, TOWN_LAMPS);
      expect(light(cell(i, j), x, z)).toBeGreaterThanOrEqual(0.995 * best.reduce((s, v) => s + v, 0));
    }
  });

  it('the road is as bright on both sides of a line where the lamps change', () => {
    const { cell } = field(junction);
    let worst = 0;
    for (let j = -6; j < 6; j++) for (let i = -20; i < 20; i++) {
      const here = cell(i, j);
      for (const [a, b] of [[1, 0], [0, 1]]) for (const t of [0.1, 0.5, 0.9]) {
        const x = (i + (a ? 1 : t)) * SIGHT, z = (j + (b ? 1 : t)) * SIGHT, p = light(here, x, z), q = light(cell(i + a, j + b), x, z);
        worst = Math.max(worst, Math.abs(p - q) / Math.max(p, q));
      }
    }
    // (with the four nearest: 0.28, the four that give most: 0.06)
    expect(worst).toBeLessThan(0.02);
  });

  it('on the lower qualities a cell has the first four of them', () => {
    const { cell } = field(junction, undefined, FIELD_LAMPS), whole = field(junction).cell;
    for (let j = -12; j < 12; j++) for (let i = -12; i < 12; i++) expect(cell(i, j).map((l) => l.x)).toEqual(whole(i, j).slice(0, FIELD_LAMPS).map((l) => l.x));
  });

  // a tunnel of three lanes that run into one another, a lamp every 13 m over each: ten of them reach into a cell
  const hall: Lamp[] = [-1, 0, 1].flatMap((b) => Array.from({ length: 13 }, (_, i) => ({ x: (i - 6) * 13 + 4 * b, z: 7 * b, level: 0.42, high: 7, hall: true })));

  it.each([[TOWN_LAMPS, 0.9], [FIELD_LAMPS, 0.68]])('a street over a tunnel keeps its lamps, and the tunnel its own (%d a cell)', (most, least) => {
    const { cell } = field([...hall, ...junction], undefined, most), alone = field(junction, undefined, most).cell;
    for (let j = -3; j < 3; j++) for (let i = -20; i < 20; i++) {
      const x = (i + 0.5) * SIGHT, z = (j + 0.5) * SIGHT, list = cell(i, j), all = (of: Lamp[]) => light(of, x, z);
      // (of the street's own the weakest at most have gone)
      expect(all(list.filter((l) => !l.hall)), `${x} ${z}`).toBeGreaterThanOrEqual((most === TOWN_LAMPS ? 0.97 : 1) * all(alone(i, j)) - 1e-9);
      expect(all(list.filter((l) => l.hall)), `${x} ${z}`).toBeGreaterThan(least * all(hall));
    }
  });

  it('nothing of the place left behind stays in the grid', () => {
    const tunnel = field([...hall, ...junction], [[0, 0], [400, 0], [800, 0]]);
    for (let j = 0; j < 128; j++) for (let i = 72; i < 328; i++) expect(tunnel.cell(i, j - 64)).toHaveLength(0);

    const there = field(junction, [[-160, 40], [-100, 0], [0, 0]]), here = field(junction);
    for (let j = -64; j < 64; j++) for (let i = -64; i < 64; i++) {
      const p = there.cell(i, j), q = here.cell(i, j), x = (i + 0.5) * SIGHT, z = (j + 0.5) * SIGHT;
      expect(p.length).toBe(q.length);
      // (of two that give a place the same either may be the one it keeps)
      expect(Math.abs(light(p, x, z) - light(q, x, z))).toBeLessThanOrEqual(0.005 * light(q, x, z));
    }
  });

  it('while driving it is made a few lamps at a time, and what is shown stays whole until the new one is', () => {
    const way: [number, number][] = [[-100, 0], [-60, 0], [0, 0]], { data, shown } = field(junction, way, undefined, 5), at = field(junction, way);
    expect(data.every((v, i) => v === at.data[i])).toBe(true);
    expect(shown.early).toBe(0);
    // (the first comes at once; then the choice, 24 lamps by fives, and the frame that shows them)
    expect(shown.calls).toBe(1 + 2 * (1 + 5 + 1));
    expect(at.shown.calls).toBe(3);
  });

  it('a lamp whose light does not reach a place is not listed there, and the table holds what the shader reads', () => {
    const { cell, data } = field([{ x: 3, z: -5, level: 0.7, high: 10 }]);
    expect(cell(0, 0)).toHaveLength(1);
    expect(cell(0, 0)[0].level).toBeCloseTo(0.7, 2);
    expect(Math.hypot(cell(0, 0)[0].x - 3, cell(0, 0)[0].z + 5)).toBeLessThan(0.05);
    expect(cell(14, 0)).toHaveLength(0);
    expect(data.subarray(4 * TABLE_ROW * ROW, 4 * TABLE_ROW * ROW + 4)).toEqual(new Uint8Array(4));
    expect(FIELD_TABLE).toBe(256);
  });
});
