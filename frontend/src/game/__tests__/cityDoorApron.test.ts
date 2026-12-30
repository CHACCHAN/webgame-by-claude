import { expect, it } from 'vitest';
import { cityIndex, citySheet, PACK, readCity } from '../../../tools/city/plant-survey';
import { buildNear, type NearTile } from '../city/build';
import { slopeShops } from '../city/doorBeds';
import { decodeRoads, decodeTops, KIND } from '../city/format';
import { landmarksOf } from '../city/landmarks';
import { WAY_LEVEL, YARD_LEVEL } from '../city/mounds';
import { MARK } from '../city/paving';
import { boardsOf } from '../city/signs';
import { BANK } from '../city/streetFloor';
import { lifeOf } from '../city/towns';

const tops = decodeTops(readCity('tops')), roads = decodeRoads(readCity('roads'));
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const front = slopeShops([-1792, 384])!.f, way = Math.round(255 * WAY_LEVEL);
const along = (x: number, z: number) => (x - front.bx) * front.rx + (z - front.bz) * front.rz;
const out = (x: number, z: number) => (x - front.bx) * front.nx + (z - front.bz) * front.nz;

// Ground and paint in wall coordinates. The last n.solid indices and first n.points
// vertices still belong to the surface the wheels and the walkers use.
function surfaces(n: NearTile) {
  const { attributes, index } = n.ground, p = attributes.position.array, a = attributes.area.array;
  const normal = attributes.normal.array, uv = attributes.at.array;
  const point = (i: number) => ({
    i, u: along(p[3*i], p[3*i+2]), d: out(p[3*i], p[3*i+2]), y: p[3*i+1],
    nx: normal[3*i], ny: normal[3*i+1], nz: normal[3*i+2], shade: a[4*i+2],
  });
  type Hit = { kind: number; mark: number; ground: boolean; paved: boolean; y: number; normal: number[]; steep: boolean; angle: number; look: number };
  const faces: ((u: number, d: number) => Hit | undefined)[] = [];
  for (let q = 0; q < index.length; q += 3) {
    const r = point(index[q]), s = point(index[q+1]), t = point(index[q+2]);
    if (Math.max(r.u, s.u, t.u) < 32 || Math.min(r.u, s.u, t.u) > 46 ||
        Math.max(r.d, s.d, t.d) < 0 || Math.min(r.d, s.d, t.d) > 5) continue;
    const du = s.u-r.u, dd = s.d-r.d, eu = t.u-r.u, ed = t.d-r.d, det = du*ed-dd*eu;
    if (Math.abs(det) < 1e-6) continue;
    const kind = a[4*r.i], mark = a[4*r.i+1], ground = q >= index.length - n.solid;
    const paved = !ground && kind === KIND.tiled && mark === MARK.none && r.shade === way;
    if (paved) for (const v of [r, s, t]) {
      expect(v.i).toBeGreaterThanOrEqual(n.points);
      expect(v.shade).toBe(way);
      expect(v.u).toBeGreaterThanOrEqual(33.1999);
      expect(v.u).toBeLessThanOrEqual(43.3101);
      expect(v.d).toBeGreaterThanOrEqual(-.0001);
      expect(v.d).toBeLessThanOrEqual(4.2501);
    }
    faces.push((u: number, d: number) => {
      const x = ((u-r.u)*ed-(d-r.d)*eu)/det, z = ((d-r.d)*du-(u-r.u)*dd)/det;
      if (x < -1e-6 || z < -1e-6 || x+z > 1.000001) return;
      const mix = (k: 'y' | 'nx' | 'ny' | 'nz' | 'shade') => r[k] + x*(s[k]-r[k]) + z*(t[k]-r[k]);
      const ny = mix('ny') / Math.hypot(mix('nx'), mix('ny'), mix('nz'));
      // streetFloor's slope test before the texture term.
      const told = Math.min(1, mix('shade') / (255 * YARD_LEVEL) - 1);
      const grass = BANK.grass + Math.max(0, told)*(BANK.mound-BANK.grass) + Math.min(0, told)*(BANK.grass-BANK.door);
      return { kind, mark, ground, paved, y: mix('y'), normal: [mix('nx'), mix('ny'), mix('nz')], steep: ny < grass, angle: uv[2*r.i], look: uv[2*r.i+1] };
    });
  }
  return (u: number, d: number) => {
    const hits = faces.map(f => f(u,d)).filter(v => !!v).sort((a,b) => b.y-a.y);
    return { top: hits[0], base: hits.find(h => h.ground)! };
  };
}

it.each(['low', 'medium', 'high', 'ultra'])('keeps the tiled slope to both shutters clear at %s', quality => {
  const relief = quality === 'ultra', detail = relief || quality === 'high';
  const plants: [string, number, number][] = [];
  const n = buildNear(citySheet('-4_0'), 14, i => life[i] ?? .3, { tops, key: [-.5, .45, .6], depths: false, finer: relief },
    boards, true, quality !== 'low', relief, detail ? { roads } : undefined, (kind, x, z) => {
      const u = along(x, z), d = out(x, z);
      if (u > 33 && u < 45 && d >= 0 && d < 4.3) plants.push([kind, u, d]);
    })!;
  const at = surfaces(n);
  // At the clipped ends the tiles on the steeper bit have to catch
  // light like the same slabs underneath, including beside the hedge.
  let tilt = 0;
  for (const u of [33.21, 37.24, 40.03, 42.81, 43.30]) {
    for (let d = .05; d < 4.25; d += .05) {
      const { top, base } = at(u,d);
      if (!top.paved) continue;
      tilt = Math.max(tilt, Math.hypot(...top.normal.map((v,i) => v - base.normal[i])));
    }
  }
  expect(tilt).toBeLessThan(.0001);
  for (const [first,last,nTiles,nBanks] of [[37.2418,40.0261,4300,1398],[40.0261,42.8104,4312,2462]]) {
    let steep = 0, paving = 0, road = 0, misplaced = 0;
    for (let u = first+.025; u < last; u += .05) for (let d = .025; d < 4.3; d += .05) {
      const { base, top } = at(u,d);
      if (base.kind === KIND.road) {
        road++;
        if (top.paved) misplaced++;
      } else if (base.kind === KIND.tiled) {
        paving++;
        if (base.steep) steep++;
        if (!top.paved || top.angle !== base.angle || top.look !== base.look ||
            Math.abs(top.y-base.y-.0035) > .00005 ||
            Math.hypot(...top.normal.map((v,i) => v - base.normal[i])) > .0001) misplaced++;
      }
    }
    if (detail) expect(steep).toBe(nBanks);
    expect(paving).toBe(nTiles);
    expect(road + paving).toBe(4816);
    expect(misplaced).toBe(0);
  }
  if (detail) {
    expect(plants.filter(([k]) => k === 'grass')).toHaveLength(10);
    expect(plants.filter(([k]) => k === 'bank')).toHaveLength(2);
  }
  for (const [kind,u,d] of plants) {
    const { top } = at(u,d);
    if (kind === 'grass') expect(top.mark).toBe(MARK.gutter);
    else {
      expect(u).toBeGreaterThan(43.31);
      expect(top.paved).toBe(false);
    }
  }
});
