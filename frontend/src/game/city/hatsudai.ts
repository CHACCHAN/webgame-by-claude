// Survey offsets where a frontage road and a ramp share a boundary in
// plan. Decimetres. Keep the original ends and directions.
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

  // Both approaches to the westbound lanes of the Nishi-shinjuku JCT.
  // Match the entire fork first. Its two mouths are far apart and the
  // network must not change just one of them when we replace the survey.
  const streets = roads.streets, mouth = streets[17913];
  if (!same(mouth, 13437, 13350, 2, 30, 33, 0, 0, [
    -20020, 25106, -20006, 25027, -19990, 24948, -19974, 24887, -19956, 24826,
    -19938, 24766, -19901, 24642, -19863, 24519, -19786, 24283, -19711, 24046,
  ]) || !link(mouth, 60)) return;

  const climb = streets[17794], fromSouth = streets[16918], rise = streets[15697], fromNorth = streets[16915], join = streets[16914];
  if (!ramp(climb, 13350, 12686, 43, 30, 1, 60, 72, '-19711,24046,-19645,23817', '-19363,20097,-19380,20059', 102, 3476, 5626) ||
      !ramp(fromSouth, 12686, 12681, 46, 27, 3, 60, 60, '-19380,20059,-19398,20026', '-20109,19927,-20170,19971', 26, 5626, 5747) ||
      !ramp(rise, 11736, 11737, 40, 23, 2, 60, 44, '-22633,15328,-22367,15737', '-19895,19225,-19878,19267', 121, 4930, 5726) ||
      !ramp(fromNorth, 11737, 12681, 36, 35, 3, 30, 48, '-19878,19267,-19865,19304', '-20144,19952,-20170,19971', 22, 5726, 5747) ||
      !ramp(join, 12681, 12682, 40, 33, 4, 40, 8, '-20170,19971,-20495,20216', '-20815,20468,-21138,20717', 32, 5747, 5655)) return;

  // A single stripe of traffic on each slip, with striped shoulders.
  // Both lanes remain open on the shared deck. The left one receives
  // the southern approach. Leave room at each start for a whole bus.
  mouth.ma = rise.ma = 130;
  for (const s of [mouth, climb, fromSouth, rise, fromNorth]) {
    s.fwd = 1;
    s.l = 34;
    s.r = 19;
  }
  rise.r = fromSouth.r = 17;
  fromNorth.r = 21;
  // Blend the lanes into the shared carriageway from the nose.
  fromSouth.mb = fromNorth.mb = 280;
  join.l = 36;
  join.r = 37;
}

function link(s: Street, limit: number) {
  return s.cls === 7 && s.link && s.oneway && s.fwd === 2 && !s.back && !s.ma && !s.mb &&
    !s.holds.length && !s.turn.length && s.limit === limit;
}

function ramp(s: Street | undefined, a: number, b: number, left: number, right: number, level: number, limit: number,
              count: number, start: string, end: string, heights: number, from: number, to: number) {
  return !!s && link(s, limit) && s.a === a && s.b === b && s.l === left && s.r === right && s.level === level &&
    s.line.length === count && s.line.slice(0, 4).join() === start && s.line.slice(-4).join() === end &&
    s.y.length === heights && s.y[0] === from && s.y[heights - 1] === to;
}
