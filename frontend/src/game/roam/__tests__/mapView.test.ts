import { describe, expect, it } from 'vitest';
import { bearing, fitBox, headingUp, onRim, seen, tilesOf, toScreen, toWorld, within, zoomAt, type MapView } from '../mapView';

const view = (more: Partial<MapView> = {}): MapView => ({ x: 100, z: 200, scale: 2, turn: 0, cx: 300, cy: 150, ...more });

describe('a place on the map', () => {
  it('lies east to the right and south below with north up', () => {
    expect(toScreen(view(), 110, 230)).toEqual({ x: 320, y: 210 });
    expect(toWorld(view(), 320, 210)).toEqual({ x: 110, z: 230 });
  });

  it('comes back from the pixel it was drawn at, however the map is turned', () => {
    for (const turn of [0.3, -2, 3.1]) {
      const v = view({ turn }), p = toScreen(v, 37, -12), w = toWorld(v, p.x, p.y);
      expect(w.x).toBeCloseTo(37, 9);
      expect(w.z).toBeCloseTo(-12, 9);
    }
  });

  it('lies above the vehicle when it is ahead of it on the map that turns with it, and to the right when it is to its right', () => {
    for (const h of [0, 1, -2.2, Math.PI]) {
      const v = view({ turn: headingUp(h) });
      const ahead = toScreen(v, v.x + 10 * Math.sin(h), v.z + 10 * Math.cos(h));
      expect(ahead.x).toBeCloseTo(300, 9);
      expect(ahead.y).toBeCloseTo(130, 9);
      // right of a heading is (−cos, sin)
      const right = toScreen(v, v.x - 10 * Math.cos(h), v.z + 10 * Math.sin(h));
      expect(right.x).toBeCloseTo(320, 9);
      expect(right.y).toBeCloseTo(150, 9);
      // its own marker points up, one that looks to its right points right
      expect(bearing(v, h)).toBeCloseTo(0, 9);
      expect(bearing(v, h - Math.PI / 2)).toBeCloseTo(Math.PI / 2, 9);
    }
    // north up: a vehicle heading south points down, one heading east to the right
    expect(Math.abs(bearing(view(), 0))).toBeCloseTo(Math.PI, 9);
    expect(bearing(view(), Math.PI / 2)).toBeCloseTo(Math.PI / 2, 9);
  });

  it('stays under the pointer when the map is zoomed', () => {
    const v = view({ turn: 0.7 }), p = toWorld(v, 500, 40), z = zoomAt(v, 500, 40, 1.7, 0.1, 10), q = toWorld(z, 500, 40);
    expect(z.scale).toBeCloseTo(3.4, 9);
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.z).toBeCloseTo(p.z, 9);
    expect(zoomAt(v, 0, 0, 100, 0.1, 10).scale).toBe(10);
  });
});

describe('the whole town, and parts of it', () => {
  const box = { x0: -100, z0: 0, x1: 300, z1: 200 };
  it('fits the canvas', () => {
    const v = fitBox(box, 440, 440, 20);
    expect(v.scale).toBe(1);
    expect(toScreen(v, -100, 100)).toEqual({ x: 20, y: 220 });
    expect(toScreen(v, 300, 100)).toEqual({ x: 420, y: 220 });
    expect(within({ ...v, x: 900, z: -5 }, box)).toMatchObject({ x: 300, z: 0 });
  });

  it('marks what is out of a round map on its rim', () => {
    const v = view();
    expect(onRim(v, 110, 200, 50)).toEqual({ x: 320, y: 150, off: false });
    expect(onRim(v, 1100, 200, 50)).toEqual({ x: 350, y: 150, off: true });
  });

  it('is cut into pictures: those that cover the view, the middle one first, at about its scale', () => {
    const g = { px: 512, scales: [0.125, 0.5, 2] };
    const v = view({ scale: 0.6, cx: 400, cy: 300 }), tiles = tilesOf(v, 800, 600, g), b = seen(v, 800, 600), size = 1024;
    expect(new Set(tiles.map((t) => t.level))).toEqual(new Set([1]));
    expect(tiles[0]).toEqual({ level: 1, i: 0, j: 0 });
    for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z1], [v.x, v.z]]) expect(tiles.some((t) => x >= t.i * size && x <= (t.i + 1) * size && z >= t.j * size && z <= (t.j + 1) * size)).toBe(true);
    expect(tilesOf(view({ scale: 9 }), 100, 100, g)[0].level).toBe(2);
    expect(tilesOf(view({ scale: 0.01 }), 100, 100, g)[0].level).toBe(0);
  });
});
