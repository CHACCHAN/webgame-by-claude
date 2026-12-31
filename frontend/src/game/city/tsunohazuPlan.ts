// The green strip ends beside the three service sheds. Use their
// positions and the two lips of the railway cut as survey anchors.
// A shifted wall, platform or building leaves the original plan intact.
import { KIND, PART, USE, type Tile } from './format';
import type { GroundMesh, Mesh2 } from './ground';

const sheds = [
  [37,360,49,1,1,[9697,2039,9955,1982,10086,2580,9828,2636]],
  [36,362,77,1,2,[9836,3172,10224,3095,10336,3659,9948,3736]],
  [8,363,38,1,1,[10277,4585,10162,4418,10111,4138,10382,4088,10468,4550]],
] as const;

// The square shoes of the steel masts stop above the lower pavement.
// Each plinth belongs to the existing 0.36 m post, including the one
// right at the bend. Do not add one after a new railway survey.
export const feet = [
  { x:10751, z:7670, y:3709, angle:67, height:81 },
  { x:10393, z:4096, y:3724, angle:71, height:79 },
] as const;

function same(a: number[] | undefined,b?: readonly number[]) {
  return a && b ? a.length === b.length && b.every((v,i)=>a[i]===v) : !a && !b;
}

export function matchesRailway(north: Tile, south: Tile) {
  for (const [id,base,height,build,storeys,ring] of sheds) {
    const b = south.buildings[id];
    if (!b || b.base !== base || b.height !== height || b.build !== build || b.storeys !== storeys ||
        b.town !== 47 || b.use !== USE.transport || b.roofs.length || !same(b.ring,ring)) return false;
  }
  if (!feet.every(({x,z,y,angle,height})=>south.parts.some(part=>part.t===PART.mast &&
      same(part.pts,[x,z,y]) && same(part.p,[angle,height,1])))) return false;
  const lips: [Tile,number,number,number[],number[]?][] = [
    [north,KIND.ballast,KIND.green,[9095,9905,9105,9980],[3745,3745,3745,3745]],
    [north,KIND.ballast,KIND.green,[9105,9980,9625,12800]],
    [north,KIND.green,KIND.lot,[9095,9905,9014,9942],[3721,3720,3719,3718]],
    [north,KIND.green,KIND.lot,[9014,9942,8574,10129]],
    [south,KIND.ballast,KIND.green,[9625,0,9960,1790]],
    [south,KIND.green,KIND.tarred,[9330,1212,9435,1291,9543,1682,9716,1967]],
    [south,KIND.ballast,KIND.lot,[9960,1790,10083,2442]],
    [south,KIND.ballast,KIND.lot,[10083,2442,10092,2483,10100,2525,10133,2691,10150,2808,10155,2845],[3754,3754,3754,3608,3755,3716,3755,3686,3755,3690,3755,3755]],
    [south,KIND.lot,KIND.green,[9960,1790,9716,1967]],
    [south,KIND.ballast,KIND.tarred,[10155,2845,10160,2882,10167,2918,10200,3074,10267,3408,10275,3450,10300,3575],[3755,3755,3755,3695,3755,3673,3755,3659,3756,3719,3756,3756,3756,3756]],
    [south,KIND.ballast,KIND.tarred,[10300,3575,10347,3828]],
    [south,KIND.ballast,KIND.tarred,[10347,3828,10353,3872,10360,3915,10367,3958,10391,4084,10503,4672,10596,5179,10699,6526,10729,7037,10673,7180],[3757,3757,3757,3658,3757,3659,3757,3722,3757,3722,3758,3650,3758,3636,3760,3619,3760,3620,3761,3619]],
    [south,KIND.tarred,KIND.road,[9917,2916,9701,3034,9707,3073,10464,6659,10600,7075]],
    [south,KIND.ballast,KIND.road,[10673,7180,10721,7211,10795,7380,10795,7606,10822,7648,10783,7673,10774,7701],[3761,3616,3761,3617,3761,3617,3762,3617,3762,3617,3762,3617,3762,3617]],
  ];
  return lips.every(([tile,l,r,p,y])=>tile.borders.some(e=>
    !e.closed && e.left===l && e.right===r && same(e.pts,p) && same(e.y,y)));
}

// The matching polygon has separate vertices for each ground material.
// Change only its finish. This leaves the height field, kerb, tyres,
// plants on the track and the routing grid in the original coordinates.
export function paveVerge(g: GroundMesh,north: boolean) {
  const {kind,position:p} = g;
  for (let i=0; i<kind.length; i++) {
    if (kind[i]!==KIND.green) continue;
    const x=p[i*3], z=p[i*3+2];
    if (north ? x>=85.73 && x<=96.26 && z>=99.04 : x>=90.66 && x<=99.61 && z<=19.68) {
      kind[i]=KIND.pavement;
    }
  }
}

// Along the kerb exclude the strip taken up by the retaining wall, the
// projecting pipes and electrical cabinets. Coordinates in cm from tile.
export function pavedBank(north: boolean,kindAt: (x:number,z:number)=>number) {
  return (x: number,z: number) => {
    const k=kindAt(x,z);
    if (k!==KIND.green && k!==KIND.lot && k!==KIND.tarred) return k;
    const w=north ? 8509+(z-9501)*0.18 : 9100+z*0.21;
    if ((north ? z>=9501 : z<=4190) && x>w-106 && x<w+202) return KIND.island;
    return k;
  };
}

// East of the shops, the wire fence has a railway side and a street
// side. A few corners of the three service yards inherited the height
// of the railway: a 1.39 m fin across a drain. Limit the street side to
// the profile of the service doors and kerb. X, Z and elevations in cm.
export function levelApron(m: Mesh2) {
  // Run out the correction under the closed 9 m shed before the first
  // gap. A step right at its end would leave a wedge by the downpipe.
  const profile = [[812,3745],[1190,3672],[1520,3599],[1967,3604],[2450,3618],[2850,3627],
    [3750,3646],[4300,3649],[5179,3636]];
  const cut = new Map<number,number>();
  for (let i=0; i<m.x.length; i++) {
    const x=m.x[i], z=m.z[i];
    if (z<812 || z>=5179 || x<9470+0.184*Math.max(0,z-1520) || x>10600) continue;
    const j=profile.findIndex(([v],j)=>j>0 && z<=v);
    const [a,h]=profile[j-1], [b,k]=profile[j];
    cut.set(i,Math.round(h+(k-h)*(z-a)/(b-a))-m.y[i]);
  }
  const base=m.raise;
  m.raise=(i,k)=>{
    const y=base(i,k);
    if (k!==KIND.lot && k!==KIND.green && k!==KIND.tarred) return y;
    return Math.min(y,cut.get(i) ?? y);
  };
}
