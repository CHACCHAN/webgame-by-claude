import { expect, it } from 'vitest';
import { emptyTile, KIND, type Border, type Sheet } from '../format';
import { Ground, Streets } from './ground';
import { village } from './testVillage';

// Both wedges point at a cell centre. One tests the row through the tip,
// the other the first column which supplies rows without intersections.
it('paints a pointed boundary independently of border order and direction', () => {
  const triangular = (x: number, z: number, u: number, v: number, a: number, b: number): Border[] =>
    [[x,z,u,v], [u,v,a,b], [a,b,x,z]].map(pts => ({ left: KIND.pavement, right: KIND.void, closed: false, pts }));
  const rows = triangular(325, 325, 425, 625, 225, 625);
  const side = triangular(25, 925, 225, 825, 225, 1025);
  const source = village(), streets = new Streets(source.roads);
  const kind = (borders: Border[]) => {
    const tile = { ...emptyTile(KIND.pavement), borders };
    const s: Sheet = { ...source.sheet(0, 0)!, tiles: [tile] };
    const g = new Ground(0, 0, (i, j) => i || j ? null : s, streets);
    return (x: number, z: number) => g.kindAt(x - g.x0, z - g.z0);
  };
  const all = rows.concat(side);
  for (const b of [all, all.slice().reverse(), all.map(({ left, right, pts: p }) => ({
    left: right, right: left, closed: false, pts: p.slice(2).concat(p.slice(0, 2)),
  }))]) {
    const at = kind(b);
    expect(at(3.25, 4.75)).toBe(KIND.void);
    expect(at(1.75, 9.25)).toBe(KIND.void);
    expect(at(1.75, 3.25)).toBe(KIND.pavement);
    expect(at(6.25, 3.25)).toBe(KIND.pavement);
    expect(at(6.25, 12.25)).toBe(KIND.pavement);
  }
});
