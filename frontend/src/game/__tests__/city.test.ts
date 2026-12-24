import { describe, expect, it } from 'vitest';
import { dashed } from '../../../tools/city/lanes';
import { HOLD, KIND, POINTS, decodeRoads, decodeSheet, emptyTile, encodeRoads, encodeSheet, signalOf, signalP, type Roads, type Sheet } from '../city/format';
import { ALL_RED, light, walk } from '../city/signals';

describe('the city\'s data', () => {
  it('comes back from a sheet as it went in', () => {
    const y = new Int16Array(POINTS * POINTS);
    for (let k = 0; k < y.length; k++) y[k] = 2 * Math.round(1700 + 300 * Math.sin(k / 900) + (k % 257) * 0.7);
    const t = emptyTile(KIND.road);
    t.borders.push({ left: KIND.road, right: KIND.pavement, closed: false, pts: [0, 640, 12800, 655] });
    t.buildings.push({
      ring: [100, 100, 100, 1600, 1300, 1600, 1300, 100], base: 351, height: 312, storeys: 9, use: 1, build: 2, town: 40,
      walls: [{ gap: 0, street: 0, set: 0 }, { gap: 7, street: 5, set: 1 }, { gap: 2, street: 0, set: 0 }, { gap: 4, street: 1, set: 3 }],
      roofs: [{ ring: [100, 100, 100, 900, 1300, 900], y: [312] }, { ring: [100, 900, 100, 1600, 1300, 1600], y: [280, 250, 262] }],
    });
    t.lines.push({ colour: 1, width: 15, on: 50, off: 50, phase: 32, level: 1, pts: [0, 0, 500, -3] });
    t.lines.push({ colour: 0, width: 45, on: 0, off: 0, phase: 0, level: 0, pts: [3, 4, 5, 6] });
    t.bars.push({ zebra: true, x: 5000, z: 6000, a: 200, w: 1300, l: 400, level: 0 });
    t.glyphs.push({ g: 3, x: 1, z: 12800, a: 255, level: 2 });
    t.props.push({ t: 4, x: 700, z: 800, a: 3, p: 1234, level: 0 });
    t.runs.push({ t: 2, p: 3, level: 0, pts: [1, 2, 3000, 4000] });
    const sheet: Sheet = { i: -3, j: 5, y, tiles: Array.from({ length: 16 }, (_, k) => (k === 6 ? t : k % 3 ? emptyTile() : null)) };
    expect(decodeSheet(encodeSheet(sheet))).toEqual(sheet);
  });

  it('comes back from the network as it went in', () => {
    const g: Roads = {
      names: ['', '明治通り'], nodes: [{ x: -100, z: 20, signal: 1 }, { x: 900, z: -400, signal: 0 }], controllers: [{ cycle: 0, offset: 0, split: 0 }, { cycle: 90, offset: 12, split: 0.55 }],
      streets: [{ a: 0, b: 1, cls: 5, link: false, oneway: false, fwd: 2, back: 2, level: 1, limit: 50, name: 1, line: [-100, 20, 300, 25, 900, -400], l: 72, r: 70, pl: 30, pr: 0, ma: 90, mb: 0, y: [3300, 3310, 3290], turn: [9, 6],
        holds: [{ at: 120, back: true, kind: HOLD.stop, signal: 0, phase: 0 }, { at: 700, back: false, kind: HOLD.signal, signal: 1, phase: 1 }] }],
    };
    expect(decodeRoads(encodeRoads(g))).toEqual(g);
  });
});

describe('the city\'s signals', () => {
  const controllers = [{ cycle: 90, offset: 0, split: 0.5 }, { cycle: 120, offset: 47, split: 0.62 }, { cycle: 140, offset: 139, split: 0.42 }];
  it('never let two ways go at once, and give both their turn', () => {
    for (const c of controllers) for (const p of [0, 1] as const) {
      const q = p ? 0 : 1, seen = new Set<string>();
      let since = Infinity;
      // (from before the clock's zero on, over two rounds)
      for (let t = -c.cycle; t < c.cycle; t += 0.25) {
        const mine = light(c, p, t), other = light(c, q, t), people = walk(c, p, t);
        seen.add(mine), seen.add(people);
        if (mine !== 'red') expect(other, `${t}`).toBe('red');
        // people walk beside the traffic of their phase only, and are across before its yellow
        if (people !== 'stop') expect(mine, `${t}`).toBe('green');
        if (mine === 'yellow') expect(people).toBe('stop');
        expect(light(c, p, t + 3 * c.cycle)).toBe(mine);
        // all is red for a moment before the other way may go
        since = mine === 'red' ? since + 0.25 : 0;
        if (other === 'green') expect(since).toBeGreaterThanOrEqual(ALL_RED);
      }
      expect([...seen].sort()).toEqual(['blink', 'green', 'red', 'stop', 'walk', 'yellow']);
    }
  });

  it('keep controller, phase and arm in one number', () => {
    for (const [c, p, a] of [[0, 0, 0], [668, 1, 7], [57, 0, 3]] as const) expect(signalOf(signalP(c, p, a))).toEqual({ controller: c, phase: p, arm: a });
  });
});

describe('a dashed line across the tiles', () => {
  it('goes on in the next tile where it stopped in the one before', () => {
    const pts = [3.3, 5, 90, 31, 170.2, 128, 171, 260.7, 402, 251], on = 5, period = 11, phase = 7.25;
    /** how far along the line a point on it lies */
    const at = (x: number, z: number) => {
      for (let k = 2, s = 0; k < pts.length; k += 2) {
        const dx = pts[k] - pts[k - 2], dz = pts[k + 1] - pts[k - 1], L = Math.hypot(dx, dz), t = ((x - pts[k - 2]) * dx + (z - pts[k - 1]) * dz) / L;
        if (t > -1e-6 && t < L + 1e-6 && Math.abs((x - pts[k - 2]) * dz - (z - pts[k - 1]) * dx) / L < 1e-6) return s + t;
        s += L;
      }
      throw new Error(`(${x}, ${z}) is not on the line`);
    };
    const pieces = dashed(pts, 128, 0, 0, phase, period);
    expect(pieces.length).toBeGreaterThan(5);
    for (const p of pieces) {
      let s = 0;
      for (let k = 2; k < p.pts.length; k += 2) {
        const ax = p.pts[k - 2], az = p.pts[k - 1], dx = p.pts[k] - ax, dz = p.pts[k + 1] - az, L = Math.hypot(dx, dz);
        for (const f of [0.1, 0.37, 0.5, 0.82]) {
          const x = ax + dx * f, z = az + dz * f;
          expect([Math.floor(x / 128), Math.floor(z / 128)]).toEqual([p.i, p.j]);
          expect((p.phase + s + L * f) % period < on).toBe((phase + at(x, z)) % period < on);
        }
        s += L;
      }
    }
    expect(pieces.reduce((s, p) => s + p.length, 0)).toBeCloseTo(at(402, 251), 6);
  });
});
