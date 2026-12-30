// Survey offsets where a frontage road and a ramp share a boundary in
// plan. Decimetres. Keep all the nodes, turns and lane counts intact.
import type { Roads, Street } from './format';

function same(s: Street | undefined, a: number, b: number, fwd: number, l: number, r: number, ma: number, mb: number, line: number[]): s is Street {
  return !!s && s.a === a && s.b === b && s.fwd === fwd && s.oneway && !s.back &&
    s.level === 0 && !s.y.length && !s.holds.length && !s.turn.length &&
    s.l === l && s.r === r && s.ma === ma && s.mb === mb &&
    s.line.length === line.length && line.every((v, i) => v === s.line[i]);
}

export function fitHatsudai(roads: Roads) {
  const koshu = roads.streets[17484];
  // Between Honmachi and the elevated motorway. The measurement to a
  // kerb across the ramps put both eastbound lanes in westbound traffic.
  if (same(koshu, 13124, 12885, 2, 14, 259, 36, 36, [-24732, 22698, -24388, 22523])) koshu.r = 46;

  const after = roads.streets[17485];
  // Keep the right tyres off the kerbed nose where the lanes converge.
  if (same(after, 12885, 13126, 1, 13, 37, 30, 49, [-24388, 22523, -24018, 22351])) after.r = 30;

  // The next right lane opens only beyond the nose of the parapet.
  const split = roads.streets[17499];
  if (same(split, 12890, 12891, 2, 29, 74, 30, 39, [-23461, 22099, -23203, 21961, -22978, 21826])) {
    split.ma = 170;
    split.r = 54;
  }

  // Yamate-dori, heading north. One surface lane between the pavement
  // and the wall of the rising road. The other stripe leads onto the ramp.
  const south = roads.streets[17792], side = roads.streets[17793], north = roads.streets[17523];
  if (same(south, 13348, 13349, 1, 34, 34, 50, 50, [-19733, 23907, -19623, 23520]) &&
      same(side, 13349, 13153, 1, 24, 36, 209, 39, [-19623, 23520, -19555, 23257, -19518, 23050, -19485, 22818]) &&
      same(north, 13153, 13154, 1, 31, 29, 39, 19, [-19485, 22818, -19472, 22712])) {
    // Bow the approach round the rising edge without relocating the junctions.
    south.r = 31;
    south.line = [-19733, 23907, -19725, 23800, -19702, 23739, -19666, 23614, -19623, 23520];
    side.ma = 140;
    side.l = 28;
    side.r = 17;
    north.r = 20;
  }

  // From the closed Yamate mouth to the westbound fork. The survey
  // measured a different shoulder on each successive deck. Two equal
  // lane spacings also let a vehicle take both short joints straight.
  const mouth = roads.streets[17913], ramp = roads.streets[17794], fork = roads.streets[16918];
  if (same(mouth, 13437, 13350, 2, 30, 33, 0, 0, [
    -20020, 25106, -20006, 25027, -19990, 24948, -19974, 24887, -19956, 24826,
    -19938, 24766, -19901, 24642, -19863, 24519, -19786, 24283, -19711, 24046,
  ]) && ramp && fork && [mouth, ramp, fork].every(s =>
    s.cls === 7 && s.link && s.oneway && s.fwd === 2 && !s.back && !s.ma && !s.mb &&
    !s.holds.length && !s.turn.length && s.limit === 60) &&
    ramp.a === mouth.b && ramp.b === 12686 && ramp.l === 43 && ramp.r === 30 && ramp.level === 1 &&
    ramp.line.length === 72 && ramp.line.slice(0, 4).join() === '-19711,24046,-19645,23817' &&
    ramp.line.slice(-4).join() === '-19363,20097,-19380,20059' &&
    ramp.y.length === 102 && ramp.y[0] === 3476 && ramp.y[101] === 5626 &&
    fork.a === ramp.b && fork.b === 12681 && fork.l === 46 && fork.r === 27 && fork.level === 3 &&
    fork.line.length === 60 && fork.line.slice(0, 4).join() === '-19380,20059,-19398,20026' &&
    fork.line.slice(-4).join() === '-20109,19927,-20170,19971' &&
    fork.y.length === 26 && fork.y[0] === ramp.y[101] && fork.y[25] === 5747) {
    // The opening is 5.8 m from the original node. Allow room for
    // the tail of the longest vehicle to clear the shutter and jambs.
    mouth.ma = 130;
    for (const s of [mouth, ramp, fork]) {
      s.l = 34;
      s.r = 29;
    }
  }
}
