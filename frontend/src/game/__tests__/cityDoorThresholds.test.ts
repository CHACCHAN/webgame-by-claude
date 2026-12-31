import { expect, it, vi } from 'vitest';
import { cityIndex, citySheet, PACK, readCity } from '../../../tools/city/plant-survey';
import { buildNear } from '../city/build';
import { doorBeds } from '../city/doorBeds';
import { onDoorstep } from '../city/doorSteps';
import { decodeRoads, decodeTops } from '../city/format';
import { PANE } from '../city/glazing';
import { Walls } from '../city/houses';
import { landmarksOf } from '../city/landmarks';
import type { Buffers } from '../city/mesh';
import { PART, PUT, SCALE } from '../city/relief/parts';
import type { Plane } from '../city/shops';
import { boardsOf } from '../city/signs';
import { lifeOf } from '../city/towns';

const tops = decodeTops(readCity('tops')), roads = decodeRoads(readCity('roads'));
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const near = (name: string, k: number, relief = true) => buildNear(citySheet(name), k, i => life[i] ?? .3,
  { tops, key: [-.5, .45, .6], depths: false, finer: relief }, boards, true, true, relief, { roads })!;

// Cast down onto the actual earthen bank and the treads. The floor
// function of the shop's tile cannot see the slope on the other sheet.
function below(mesh: Buffers, f: Plane, ceiling: number, dz = 0) {
  const p = mesh.attributes.position.array, indices = mesh.drawIndex ?? mesh.index;
  return (u: number, o: number) => {
    const x = f.x(u, o), z = f.z(u, o) + dz;
    let top = -Infinity;
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i], b = 3 * indices[i+1], c = 3 * indices[i+2];
      if (p[a+1] > ceiling || p[b+1] > ceiling || p[c+1] > ceiling) continue;
      const dx = x - p[a], dz = z - p[a+2], bx = p[b] - p[a], bz = p[b+2] - p[a+2];
      const cx = p[c] - p[a], cz = p[c+2] - p[a+2], det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-8) continue;
      const m = (dx * cz - dz * cx) / det, n = (dz * bx - dx * bz) / det;
      if (m >= -1e-5 && n >= -1e-5 && m+n <= 1.00001)
        top = Math.max(top, p[a+1] + m * (p[b+1] - p[a+1]) + n * (p[c+1] - p[a+1]));
    }
    if (!Number.isFinite(top)) throw Error(`No surface at ${x}, ${z}`);
    return top;
  };
}

it.each(['low','medium','high','ultra'])('keeps both leaves and the two clear treads at %s', quality => {
  const relief = quality === 'ultra', fine = relief || quality === 'high';
  const f = doorBeds([-1536, 256], undefined)!.kept[0].f, garden: number[][] = [];
  const n = buildNear(citySheet('-3_0'), 8, i => life[i] ?? .3,
    { tops, key: [-.5,.45,.6], depths: false, finer: relief }, boards, true, quality !== 'low', relief,
    fine ? { roads } : undefined, (_,x,z) => {
      const dx = x-f.bx, dz = z-f.bz;
      garden.push([dx*f.rx+dz*f.rz,dx*f.nx+dz*f.nz]);
    })!;
  expect(garden.filter(([u,d]) => u > 2.279 && u < 4.039 && d >= 0 && d < 1.6)).toHaveLength(0);
  const earth = below(n.ground, f, 37), step = below(n.solids, f, 36);
  const a = n.relief ?? new Uint32Array(0), pos = new Float32Array(a.buffer, a.byteOffset, a.length);
  let leaves = 0;
  for (let i = 0; i < a.length; i += PUT) {
    if ((a[i+3] & 255) !== PART.shaft || (a[i+4] >>> 16) !== Math.round(1.02*SCALE)) continue;
    const dx = pos[i] + 1536 - f.bx, dz = pos[i+2] - 256 - f.bz;
    if (Math.abs(dx*f.nx + dz*f.nz) > .001 || Math.hypot(dx, dz) > 5) continue;
    expect(pos[i+1] - step(dx*f.rx + dz*f.rz, .1)).toBeCloseTo(.03, 4);
    leaves++;
  }
  expect(leaves).toBe(relief ? 2 : 0);
  // The plain leaves replace the model at the same centres. The
  // inner faces stop 30 mm above the top step, flush at their heel.
  const p = n.solids.attributes.position.array, edges = new Set<number>();
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - f.bx, dz = p[i+2] - f.bz;
    if (Math.abs(dx*f.nx + dz*f.nz - .029) > .0001 || Math.abs(p[i+1] - 35.81) > .0001) continue;
    edges.add(Math.round((dx*f.rx + dz*f.rz)*10000));
  }
  expect([...edges].sort((a,b)=>a-b)).toEqual(relief ? [] : [24015,31165,32015,39165]);
  // Two grilles of seven louvres and a plate on each leaf. Count
  // the thin faces at their own heights and depths above the panels.
  const detail = n.little.attributes.position.array;
  let blades = 0, plates = 0;
  for (let i = 0; i < detail.length; i += 3) {
    const dx = detail[i]-f.bx, dz = detail[i+2]-f.bz;
    const u = dx*f.rx+dz*f.rz, d = dx*f.nx+dz*f.nz, h = detail[i+1]-35.78;
    if (u < 2.279 || u > 4.039) continue;
    if (Math.abs(d-.038) < .0001 && (Math.abs(h-.275) < .087 || Math.abs(h-1.764) < .087)) blades++;
    if (Math.abs(d-.033) < .0001 && Math.abs(h-1.418) < .019) plates++;
  }
  expect(blades).toBe(relief ? 0 : 2*2*7*4);
  expect(plates).toBe(relief ? 0 : 2*4);
  for (let k = 0; k <= 12; k++) {
    const u = 2.3 + 1.71*k/12;
    const top = step(u,.1), first = step(u,.45);
    expect(top).toBeCloseTo(35.78, 4);
    expect(top - first).toBeCloseTo(.145, 4);
    expect(top - earth(u,0)).toBeGreaterThan(.02);
    expect(first - earth(u,.35)).toBeGreaterThan(.005);
    expect(first - earth(u,.58)).toBeLessThan(.23);
    for (const o of [.1, .4, .65, 1.25]) {
      const x = f.x(u,o) - 1536, z = f.z(u,o) + 256, y = earth(u,o);
      expect(onDoorstep(x,y,z)).toBeCloseTo(o < .59 ? step(u,o) : y, 4);
    }
  }
});

it.each([false,true])('steps each shutter down to its own sill with relief %s', relief => {
  const f = doorBeds([-1792,384], undefined)!.kept[0].f;
  const earth = below(near('-4_0', 14, relief).ground, f, 37);
  const spy = vi.spyOn(Walls.prototype, 'pane');
  try {
    const step = below(near('-4_1', 2, relief).solids, f, 35, -128);
    const panes = spy.mock.calls.filter(([a,,,,,,,,,kind,,door]) =>
      a[0] > 108 && a[0] < 114 && a[2] < 0 && a[2] > -12 && a[1] < 35 &&
      (kind === PANE.shutter || (kind === PANE.open && door?.[2] === 1)));
    expect(panes.map(c => c[9])).toEqual([PANE.open, PANE.shutter, PANE.shutter]);
    const along = ([x,,z]: number[]) => (x - f.bx)*f.rx + (z + 128 - f.bz)*f.rz;
    for (const [i, [a,b,c]] of panes.entries()) {
      expect(c[1] - a[1]).toBeGreaterThan(2.1);
      const start = along(a), end = along(b);
      if (i === 0) {
        // The walking worker uses the actual span and recess of this
        // open bay, including when it comes from the other sheet.
        expect(start).toBeCloseTo(32.499,3);
        expect(end).toBeCloseTo(35.856,3);
        expect((a[0]-f.bx)*f.nx + (a[2]+128-f.bz)*f.nz).toBeCloseTo(-.3,4);
      }
      for (let k = 0; k <= 16; k++) {
        const u = start + .03 + (end - start - .06)*k/16;
        expect(step(u,.1)).toBeCloseTo(a[1], 4);
        expect(a[1] - earth(u,0)).toBeGreaterThan(.025);
        const rise = (o: number) => onDoorstep(f.x(u,o)-1792, earth(u,o), f.z(u,o)+384);
        expect(rise(.075)).toBeCloseTo(a[1], 4);
        // The slope buries the high end of some of the lower treads.
        for (const o of i === 2 ? [.33,.61] : [.33]) expect(rise(o)).toBeCloseTo(Math.max(earth(u,o),step(u,o)),4);
        for (const o of [.72,1.1,1.9]) expect(rise(o)).toBe(earth(u,o));
      }
      const u = start + .16, first = step(u,.38);
      expect(a[1] - first).toBeCloseTo(i === 0 ? .175 : .17, 4);
      const last = i === 2 ? step(u,.64) : first;
      if (i === 2) expect(first - last).toBeCloseTo(.17, 4);
      expect(last - earth(u, [.5, .43, .7][i])).toBeGreaterThan(.02);
      expect(last - earth(u, [.5, .43, .7][i])).toBeLessThan(.24);
    }
  } finally {
    spy.mockRestore();
  }
});
