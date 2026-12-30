// 4号上り to the two arms of the Central Circular Route.
// The traffic survey keeps the original markings. Only the draw
// layers receive the new taper, shared markings and one-lane bends.
import { GLYPH, KIND, LEVEL, type Line } from './format';
import { inboundWidths, towardsNorth, towardsSouth } from './nishiJctInboundPlan';
import { firstJunctionSlot, junctionSlots, type Letter } from './nishiJctLetters';
import { onRamp, type Ramp } from './nishiJctPlan';
import { LANE_BLUE, LANE_RED, MARK, glyphShade, paintRoad, type Layer } from './paving';

type Span = [number, number];
type Point = { x: number; z: number };
type Cut = { x: number; z: number; id: number; north?: Span; south?: Span; opening?: boolean; main?: boolean; lines: number[][] };

// Same line signatures as the lower ramps. Some sheets carry both
// directions on the same deck. Select both sets before drawing either.
export const inboundCuts: Cut[] = [
  { x: -2304, z: 1408, id: 8, north: [498, 551], lines: [
    [20,0,0,2,3993,12800,3840,12567], [15,60,90,2,3664,12800,3611,12718],
  ] },
  { x: -2304, z: 1536, id: 8, north: [342, 551], lines: [
    [20,0,0,7,11369,12800,3381,70], [20,0,0,3,12010,12800,8902,7690], [20,0,0,5,8639,7265,3993,0],
    [15,60,79,7,11689,12800,3664,0],
  ] },
  { x: -2304, z: 1664, id: 8, north: [330, 440], lines: [
    [20,0,0,3,12800,2369,11369,0], [20,0,0,3,12800,1318,12010,0], [15,60,14,3,12800,1843,11689,0],
  ] },
  { x: -2176, z: 1664, id: 8, north: [198, 419], lines: [
    [20,0,0,13,7147,12800,0,2369], [20,0,0,10,7944,12800,0,1318], [15,60,33,9,7545,12800,0,1843],
  ] },
  { x: -2176, z: 1792, id: 8, north: [119, 283], lines: [
    [20,0,0,7,12800,7091,7147,0], [20,0,0,5,12800,6075,7944,0], [15,60,90,5,12800,6587,7545,0],
  ] },
  { x: -2176, z: 1920, id: 7, main: true, lines: [
    [20,0,0,2,6180,12800,6934,12214], [20,0,0,2,7239,12800,7329,12730], [15,60,45,2,6710,12800,7131,12472],
  ] },
  { x: -2176, z: 1920, id: 8, opening: true, north: [-101, 18], south: [-101, 18], lines: [
    [20,0,0,5,4787,12800,12800,6615], [20,0,0,5,5845,12800,12800,7436], [15,60,54,5,5316,12800,12800,7026],
  ] },
  { x: -2176, z: 1920, id: 10, main: true, lines: [
    [20,0,0,3,6618,12460,12800,7647], [20,0,0,3,7239,12800,12800,8472], [15,60,60,3,6815,12718,12800,8060],
  ] },
  { x: -2304, z: 2048, id: 7, opening: true, lines: [
    [20,0,0,9,2201,12800,8546,8001], [45,30,20,2,8626,7941,12800,4763], [20,0,0,9,3325,12800,12800,5579],
    [15,60,38,10,2768,12800,12800,5170], [20,0,0,10,8495,8036,12800,4171], [15,60,60,6,10172,6765,12800,4583],
  ] },
  { x: -2176, z: 2048, id: 7, opening: true, lines: [
    [45,30,5,2,0,4763,2033,3215], [20,0,0,6,2112,3155,6180,0], [20,0,0,5,0,5579,7239,0], [15,60,98,5,0,5170,6710,0],
    [20,0,0,6,0,4171,3906,720], [20,0,0,3,2159,3123,4332,1211], [15,60,102,6,0,4583,4119,965],
  ] },
  { x: -2176, z: 2048, id: 8, opening: true, lines: [
    [20,0,0,4,3604,981,4787,0], [20,0,0,3,4030,1472,5845,0], [15,60,10,4,3817,1227,5316,0],
  ] },
  { x: -2176, z: 2048, id: 10, main: true, lines: [
    [20,0,0,2,7013,176,7239,0],
  ] },
  { x: -2048, z: 1792, id: 8, north: [38, 205], lines: [
    [20,0,0,14,4540,12800,0,7091], [20,0,0,15,5222,12800,0,6075], [-15,0,0,9,4887,12800,2533,9425],
    [15,60,20,6,2467,9351,0,6587],
  ] },
  { x: -2048, z: 1920, id: 8, north: [-61, 215], south: [-61, 215], lines: [
    [20,0,0,2,0,6615,917,5898], [45,30,11,11,995,5837,4307,3787], [20,0,0,42,4405,3745,12800,11189],
    [20,0,0,54,0,7436,12516,12800], [15,60,99,2,0,7026,801,6400], [-15,0,0,53,880,6338,12800,12573],
    [20,0,0,24,904,5858,4540,0], [20,0,0,16,4383,3765,5222,0], [-15,0,0,21,3423,4216,4887,0],
  ] },
  { x: -1920, z: 1920, id: 8, south: [127, 221], lines: [
    [20,0,0,6,0,11189,367,12800], [-15,0,0,2,0,12573,41,12800],
  ] },
  { x: -2048, z: 2048, id: 8, south: [135, 350], lines: [
    [20,0,0,2,12800,11772,12703,12800], [20,0,0,9,12516,0,12800,2880], [20,0,0,7,12800,4826,12101,12800],
    [15,60,26,4,12800,8768,12402,12800],
  ] },
  { x: -1920, z: 2048, id: 8, south: [135, 350], lines: [
    [20,0,0,20,367,0,0,11772], [20,0,0,7,0,2880,0,4826], [-15,0,0,8,41,0,309,2626], [15,60,21,9,312,2726,0,8768],
  ] },
  { x: -2048, z: 2176, id: 8, south: [262, 493], lines: [
    [20,0,0,8,12703,0,11097,12800], [20,0,0,8,12101,0,10520,12800], [15,60,132,7,12402,0,10808,12800],
  ] },
  { x: -2048, z: 2304, id: 8, south: [400, 550], lines: [
    [20,0,0,10,11097,0,8371,10445], [20,0,0,11,10520,0,7879,10180], [15,60,72,10,10808,0,8109,10360],
  ] },
  { x: -2048, z: 2304, id: 0, south: [527, 595], lines: [
    [20,0,0,5,8498,10060,7572,12800], [20,0,0,3,7972,9898,7879,10180], [15,60,52,5,8235,9979,7281,12800],
  ] },
  { x: -2048, z: 2432, id: 0, south: [527, 645], lines: [
    [20,0,0,14,7572,0,5390,7411], [15,60,50,3,7281,0,7080,640], [20,0,0,14,5064,7354,7136,0],
    [45,30,10,2,7086,64,7105,0],
  ] },
];

const ROAD = 1 << KIND.road;

// Route 4 alongside #17183. Centimetres from (-2176,2048), positive
// towards the south and east. Pair the same dash across the tile seams.
const opening = [
  [
    -10599,12800, -10288,12584, -9965,12354, -8996,11654, -7721,10702, -6457,9734, -5292,8802, -4467,8136,
    -4085,7798, -3795,7519, -3437,7165, -3154,6877, -2795,6524, -2510,6239, -2148,5890, -1703,5485,
    -802,4689, 322,3691, 1395,2790, 2629,1770, 3789,818, 4959,-120,
  ],
  [2005,3167, 2739,2563, 3350,2046, 3807,1656, 4429,1153, 5379,419],
];
const through = [
  [20, 0, 0, [
    2005,3167, 2766,2598, 3799,1809, 4750,1076, 6251,-91, 7600,-1126, 9817,-2836, 12800,-5153,
  ]],
  [20, 0, 0, [
    -9475,12800, -8613,12179, -7408,11279, -6054,10243, -4870,9316, -3929,8570, -2852,7754, -1655,6850,
    -67,5633, 1908,4101, 3493,2881, 5464,1343, 6649,427, 8235,-791, 10216,-2316, 12800,-4328,
  ]],
  [15, 60, 38, [
    -10032,12800, -10021,12792, -8805,11917, -7604,11020, -6255,9989, -5087,9051, -4159,8289, -3553,7829,
    -2987,7418, -1860,6586, -272,5371, 1704,3838, 3288,2618, 5262,1083, 6447,164, 8034,-1053,
    10016,-2577, 12800,-4740,
  ]],
  [45, 30, 0, [-3599,7452, -3115,7089, -2077,6308, -647,5214, 2005,3167]],
] satisfies [number,number,number,number[]][];

function middle(s: number) {
  const a = onRamp(towardsNorth,s), b = onRamp(towardsSouth,s);
  return { x: (a.x+b.x)/2, z: (a.z+b.z)/2 };
}
const nose = 18;

export function inboundPaint(layer: Layer, cut: Cut) {
  const local = ({ x,z }: Point) => [100*(x-cut.x),100*(z-cut.z)];
  const shift = (pts: number[]) => pts.map((v,i) => v+100*(i%2 ? 2048-cut.z : -2176-cut.x));
  function stripes(lines: Line[]) {
    paintRoad(layer, { lines, bars: [], glyphs: [] }, LEVEL.deck);
  }
  const white = (p: number[]) => layer.strip(p,false,-12,12,ROAD,MARK.white,.2,.4,0,false);
  const start = (north: boolean) => cut.opening ? shift(opening[north ? 0 : 1]) : [];
  const paint = (ramp: Ramp, range?: Span) => {
    const north = ramp === towardsNorth, sign = north ? 1 : -1;
    const outer = start(north), inner: number[] = [];
    if (!range && !cut.opening) return;
    const [lo,hi] = range ?? [-100,-100];
    const startOfColour = 22, endOfColour = north ? 104 : 128, shade = north ? LANE_RED : LANE_BLUE;
    let previous: number[] | undefined;
    for (const {x,z,s,dx,dz} of ramp) {
      if (s < lo || s > hi) continue;
      const [a,b] = inboundWidths(ramp,s);
      const at = (d: number) => local({ x: x-dz*d*sign, z: z+dx*d*sign });
      outer.push(...at(-a));
      if (s >= nose) inner.push(...(s === nose ? local(middle(s)) : at(b)));
      if (s < startOfColour || s > endOfColour) continue;
      const p = [...at(-a+.09),...at(b-.09)];
      if (previous) layer.lay([...previous,p[2],p[3],p[0],p[1]], [0,.01,0,0,0,.01], ROAD,MARK.colour,shade,.295);
      previous = p;
    }
    if (outer.length >= 4) white(outer);
    if (inner.length >= 4) white(inner);
    if (range && lo < 20) approachPaint(layer,ramp,range,local,shade);
  };
  if (cut.main || (cut.opening && cut.id === 7)) {
    stripes(through.map(([width,on,phase,p]) => ({
      width, on, off: on === 60 ? 90 : on, phase, level: LEVEL.deck, colour: 0, pts: shift(p),
    })));
    if (cut.opening && cut.x === -2176) wedgeAtJoint(layer,shift);
  }
  paint(towardsNorth,cut.north);
  paint(towardsSouth,cut.south);
  if (!cut.north || !cut.south) return;
  if (cut.opening) {
    stripes([{ width: 15, on: 60, off: 90, phase: 0, level: LEVEL.deck, colour: 0,
      pts: [-100,-88,-78,-61,-49].flatMap(s => local(middle(s))) }]);
  }
  layer.strip([-40,-20,-12,0,6,12,16,18].flatMap(s => local(middle(s))),
    false,-9.5,9.5,ROAD,MARK.white,.15,.4,0,false);
  if (!cut.opening) forkBars(layer,local);
}

function approachPaint(layer: Layer, ramp: Ramp, range: Span, local: (p: Point) => number[], shade: number) {
  const north = ramp === towardsNorth, sign = north ? 1 : -1;
  const [lo,hi] = range;
  const point = (s: number, offset = 0) => {
    const p = onRamp(ramp,s,offset*sign), [x,z] = local(p);
    return { x, z, a: Math.atan2(p.dx,p.dz) };
  };
  // Short edge blocks on the climb. The outer edge of each belongs
  // to the colour of that lane, including on the far side of x=-2048.
  for (let i = 0; i < 72; i++) {
    const s = -98.25 + 1.2*i;
    if (s < lo || s > hi) continue;
    const [outer] = inboundWidths(ramp,s);
    const p = point(s,.385-outer);
    layer.rect(p.x,p.z,p.a,52,67,ROAD,MARK.colour,shade,.295);
  }

  // Eight warning stripes, two metres on, two off. The final three
  // metres precede the solid carpet in each bend.
  for (let s = -10; s < 22; s += 4) {
    if (s < lo || s > hi) continue;
    const cross = (k: number) => {
      const [a,b] = inboundWidths(ramp,k);
      const p = point(k,.1-a), q = point(k,b-.1);
      return [p.x,p.z,q.x,q.z];
    };
    const end = cross(s+1);
    layer.lay([...cross(s-1),end[2],end[3],end[0],end[1]], [0,.01,0,0,0,.01], ROAD,MARK.colour,shade,.295);
  }

  // Each character follows the local grade. The first one in the
  // word is furthest from the driver. The second lane has one fewer.
  const glyph = (s: number, id: number, width: number, length: number) => {
    if (s < lo-3 || s > hi+3) return;
    const p = point(s);
    layer.rect(p.x,p.z,p.a,width,length,ROAD,MARK.glyph,glyphShade(id,LEVEL.deck),.5,true);
  };
  const caption = (s: number, text: Letter[]) => {
    text.forEach((letter,i) => glyph(s-6*i,firstJunctionSlot+junctionSlots.indexOf(letter),124,487));
  };
  const place: Letter[] = north ? ['東','北','道'] : ['東','名'];
  for (const s of [-81,-14]) {
    glyph(s,GLYPH.ahead,237,478);
    caption(s-6,place);
  }
  caption(-46.5,['速','度','落','せ']);
}

// The narrow triangle on Route 4 stops at the break between the
// decks. The broad fork above the other two ramps has paired arms.
function wedgeAtJoint(layer: Layer, shift: (pts: number[]) => number[]) {
  for (const bar of [
    [2788,2540,2874,2498], [2994,2365,3089,2334], [3201,2191,3304,2170], [3407,2016,3518,2006], [3612,1840,3733,1842],
    [3818,1665,3947,1677], [4028,1495,4160,1512],
  ]) layer.strip(shift(bar),false,-18,18,ROAD,MARK.white,.32,.38,0,false);
}

function forkBars(layer: Layer, local: (p: Point) => number[]) {
  // The two 20 cm lines open by 8 cm per metre. Their 2 cm
  // feather would cut an asphalt sliver in the opposite stripe.
  layer.strip([...local(middle(nose)),...local(middle(nose+2.48))],
    false,-9.6,9.6,ROAD,MARK.white,.2,.5,0,false);
  for (let s = 26; s <= 48; s += 2) {
    const a = onRamp(towardsNorth,s,inboundWidths(towardsNorth,s)[1]+.16);
    const b = onRamp(towardsSouth,s,-inboundWidths(towardsSouth,s)[1]-.16);
    const p = middle(s-.44*Math.hypot(b.x-a.x,b.z-a.z));
    layer.strip([...local(a),...local(p),...local(b)],false,-20,20,ROAD,MARK.white,.36,.38,0,false);
  }
}
