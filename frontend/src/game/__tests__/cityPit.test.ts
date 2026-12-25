import { describe, expect, it } from 'vitest';
import { steps } from '../../../tools/city/cliffs';
import type { Edge } from '../../../tools/city/network';
import { MOUTH, Pit } from '../../../tools/city/pit';
import { KIND } from '../city/format';

/** a pit of 60 × 50 m, 7 m deep, as the survey's five metre grid shows it: its walls a slope of ten metres */
const DEEP = 32, HIGH = 39, X0 = -30, X1 = 30, Z0 = -25, Z1 = 25;
const m = { x0: -200, z0: -200, cell: 2.5, nx: 160, nz: 160 }, data = new Float32Array(m.nx * m.nz);
for (let j = 0; j < m.nz; j++) for (let i = 0; i < m.nx; i++) {
  const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, inside = Math.min(x - X0, X1 - x, z - Z0, Z1 - z);
  data[j * m.nx + i] = HIGH + (DEEP - HIGH) * Math.min(1, Math.max(0, (inside + 5) / 10));
}
// (a vent on its floor, which the model shows as a heap of three metres)
data[80 * m.nx + 80 + 5] = 36;
const edge = (id: number, way: number, level: number, line: number[], a: number, b: number) => ({ id, way, level, line, a, b, fwd: 2, back: 0, cls: 'secondary', name: '', oneway: true }) as unknown as Edge;
// (its loop comes out of a tunnel in the west wall and goes back into it; a street runs along the north rim, an arm of it over the edge of the slope)
const edges = [
  edge(0, 1, -1, [-120, -10, -29, -10], 1, 2),
  edge(1, 264976789, 0, [-29, -10, 5, -12, 5, 12], 2, 3),
  edge(2, 1365718073, 0, [5, 12, -29, 10], 3, 4),
  edge(3, 1, -1, [-29, 10, -120, 10], 4, 5),
  edge(4, 9, 0, [-90, -29, 90, -29], 6, 7),
];
const y = edges.map((e) => Array.from({ length: 60 }, () => (e.id === 4 ? HIGH : DEEP) * 100));

describe("the station's pit (tools/city/pit.ts)", () => {
  const pit = Pit.find(edges, y, { ...m, data })!;
  const cells = (f: (x: number, z: number, on: number) => void) => {
    for (let x = -50.25; x < 50; x += 0.5) for (let z = -45.25; z < 45; z += 0.5) f(x, z, pit.on(x, z));
  };

  it('is one floor within its walls, the vent on it filled', () => {
    let floor = 0;
    cells((x, z, on) => {
      const inside = Math.min(x - X0, X1 - x, z - Z0, Z1 - z);
      if (on === 1) floor++;
      if (inside > 3) expect(on).toBe(1);
      if (inside < -3) expect(on).toBe(0);
    });
    // (without the ground over its two mouths)
    expect(Math.abs(floor / 4 - (3000 - 2 * MOUTH * 9.6))).toBeLessThan(250);
  });
  it('has the ground above over a tunnel from a little before its end on, though the model lies low there', () => {
    // (the loop comes out of its tunnel eight metres before the wall)
    const line = [-120, -10, -22, -10], out = [-22, -10, 5, -12, 5, 12], es = edges.map((e) => (e.id === 0 ? { ...e, line } : e.id === 1 ? { ...e, line: out } : e)), p = Pit.find(es, y, { ...m, data })!;
    for (let x = -40; x < 0; x += 0.5) for (let z = -14; z < -6; z += 0.5) if (Math.abs(x + 22 - MOUTH) > 0.6) expect(p.on(x + 0.1, z + 0.1)).toBe(x < -22 + MOUTH ? 0 : 1);
    expect(p.on(-26, 0)).toBe(1);
  });
  it('has its wall straight across the end of a tunnel\'s roof, a little before it, for the whole width of the opening', () => {
    const l = Math.hypot(1, 0.3), t = { x: -24, z: -10, dx: 1 / l, dz: 0.3 / l, half: 4.3 }, p = Pit.find(edges, y, { ...m, data }, [t])!;
    for (let a = -3.5; a < 3; a += 0.5) for (let b = -5; b <= 5; b += 0.5) if (Math.abs(a - 0.4) > 0.36) expect(p.on(t.x + t.dx * a - t.dz * b, t.z + t.dz * a + t.dx * b)).toBe(a < 0.4 ? 0 : 1);
  });
  it("keeps a yard beside the loop's road and leaves the street above its strip and what lies behind the tunnel's mouth", () => {
    cells((x, z, on) => {
      if (Math.abs(z + 29) < 4.9) expect(on).toBe(0);
      if (x < -31.5) expect(on).toBe(0);
      if (Math.abs(x - 5) < 4.9 && Math.abs(z) < 12) expect(on).toBe(1);
    });
  });
  it('leaves nothing between the floor and the ground above', () => {
    const out = pit.stepped({ ...m, data });
    for (let j = 20; j < 140; j++) for (let i = 20; i < 140; i++) {
      const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, h = out[j * m.nx + i], on = pit.on(x, z);
      if (on === 1) expect(h).toBeCloseTo(DEEP, 3);
      else expect(h).toBeCloseTo(on === 0 ? HIGH : data[j * m.nx + i], 1);
    }
    expect(pit.floor(0, 0)).toBeCloseTo(DEEP, 3);
  });
  it("has the top of a wall all round, on the upper side, and none of it on the floor", () => {
    const nx = 16384, rim = new Set(pit.rim());
    let missing = 0;
    cells((x, z, on) => {
      const k = Math.floor((z + 3584) * 2) * nx + Math.floor((x + 4096) * 2);
      if (on === 1) expect(rim.has(k)).toBe(false);
      else if ([[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => pit.on(x + a, z + b) === 1) && !rim.has(k)) missing++;
    });
    expect(missing).toBe(0);
  });
  it('has its floor level up to the foot of the wall, also where a kerb ends there', () => {
    // (on the way south the floor lies on the left of its west wall)
    let x0 = 0;
    while (pit.on(x0 - 0.25, 0) === 1) x0 -= 0.5;
    const kerb = Array.from({ length: 13 }, (_, i) => [x0 + 6 - i * 0.5, 0]).flat(), rim = Array.from({ length: 21 }, (_, i) => [x0, -5 + i * 0.5]).flat();
    const sides = { pit, lattice: () => HIGH, side: (_k: number, _o: number, x: number, z: number, dx: number, dz: number, down = false) => (down ? pit.floor(x, z) : pit.on(x + dx, z + dz) === 1 ? DEEP + 3 : HIGH) };
    const [a, b] = steps([{ left: KIND.road, right: KIND.tarred, closed: false, pts: kerb }, { left: KIND.road, right: KIND.wall, closed: false, pts: rim }], sides as never);
    for (const h of [...a.l, ...a.r, ...b.l]) expect(h).toBeCloseTo(DEEP, 3);
    for (const h of b.r) expect(h).toBeCloseTo(HIGH, 3);
    // (a kerb on the ground above that ends before the wall: from the square on that has a corner on the floor it has heights of its own)
    const above = Array.from({ length: 12 }, (_, i) => [x0 - 6 + i * 0.5, 1]).flat(), [c] = steps([{ left: KIND.road, right: KIND.tarred, closed: false, pts: above }], sides as never), from = Math.floor(x0 / 2) * 2;
    c.told.forEach((t, i) => (expect(t).toBe(c.x[i] + 0.3 >= from ? 1 : 0), t && (expect(c.l[i]).toBeCloseTo(HIGH, 3), expect(c.r[i]).toBeCloseTo(HIGH, 3))));
    expect(c.told.at(-1)).toBe(1);
    const [dx, dz] = pit.off(x0 + 0.2, 0)!;
    expect(pit.on(x0 + 0.2 + dx, dz)).toBe(0);
    expect(pit.off(0, 0)).toBeNull();
  });
});
