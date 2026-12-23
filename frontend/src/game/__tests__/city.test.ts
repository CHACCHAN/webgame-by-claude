import { describe, expect, it } from 'vitest';
import { HOLD, KIND, POINTS, decodeRoads, decodeSheet, emptyTile, encodeRoads, encodeSheet, type Roads, type Sheet } from '../city/format';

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
