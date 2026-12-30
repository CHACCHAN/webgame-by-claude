import { expect, it } from 'vitest';
import { surveyPeople } from '../../../tools/city/people-survey';
import { citySheet } from '../../../tools/city/plant-survey';
import { doorBeds } from '../city/doorBeds';
import { onDoorstep } from '../city/doorSteps';
import { narukoDoor } from '../city/narukoLot';

const corner = [-1792,512], b = citySheet('-4_1').tiles[2]!.buildings[10];
const f = doorBeds([-1792,384],undefined,false)!.kept[0].f;

it('takes only the two neighbouring bays of the slope, not the next window or another side', () => {
  const place = (u: number, wall = 2) => narukoDoor(corner,b,wall,f.x(u),f.z(u)-128,0,0);
  for (const u of [4,24,30.9,43]) expect(place(u)).toBeUndefined();
  for (const u of [31.708,35.507,40.118,42.103]) {
    expect(place(u,1)).toBeUndefined();
    expect(narukoDoor([-1792,384],b,2,f.x(u),f.z(u)-128,0,0)).toBeUndefined();
    expect(narukoDoor(corner,{...b, base:325},2,f.x(u),f.z(u)-128,0,0)).toBeUndefined();
    const door = place(u)!;
    expect(door.depth).toBe(.3);
    expect(door.ux).toBeCloseTo(f.nx,6);
    expect(door.uz).toBeCloseTo(f.nz,6);
    const at = u < 34.18 ? 33.59 : 34.78;
    expect(door.x).toBeCloseTo(f.x(at,-.3),5);
    expect(door.z).toBeCloseTo(f.z(at,-.3)-128,5);
    for (const d of [-.65,-.4,-.3,-.12,.11,.55,1.3]) {
      const y = onDoorstep(f.x(at,d)-1792,33.2,f.z(at,d)+384,false);
      expect(y).toBeCloseTo(d < .25 ? 33.59 : 33.2,5);
    }
  }
});

it('uses the open span for visits from both walking sheets, retaining all four source samples', () => {
  const { cast } = surveyPeople();
  for (const [j,old] of [[0,[31.708,40.118]],[1,[35.507,42.103]]] as const) {
    const r = cast.region(-4,j)!;
    const along = ({x,z}: {x:number;z:number}) =>
      (x + r.ground.x0 + 1792 - f.bx)*f.rx + (z + r.ground.z0 - 384 - f.bz)*f.rz;
    const pair = r.doors.filter(d => d.threshold && Math.abs(d.threshold.x+r.ground.x0+1682) < 2 &&
      Math.abs(d.threshold.z+r.ground.z0-509) < 2);
    expect(pair).toHaveLength(2);
    for (const [i,d] of pair.entries()) {
      expect(along(d)).toBeCloseTo(old[i],3);
      expect(d.rate).toBeGreaterThan(0);
      expect(along(d.threshold!)).toBeGreaterThan(32.5+.5);
      expect(along(d.threshold!)).toBeLessThan(35.85-.5);
    }
  }
},30000);
