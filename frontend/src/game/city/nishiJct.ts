// 西新宿JCT → 首都高4号下り. At the far end of the hatched wedge the
// two surveyed axes coincide. Ending two *independent* pairs of lanes
// there lets the queues stand inside one another for most of the taper.
// Share a run where the deck still has room for four cars side by side.
import type { Roads, Street } from './format';

function pair(s: Street | undefined, a: number, b: number, left: number, right: number, slip: boolean,
              line: number[], count: number, first: number, last: number) {
  return s && s.a === a && s.b === b && s.oneway && s.fwd === 2 && !s.back &&
    s.cls === 7 && s.level === (a === 12681 ? 4 : 3) && s.name === (slip ? 0 : 236) && s.link === slip && s.limit === (slip ? 40 : 60) &&
    s.l === left && s.r === right && !s.pl && !s.pr && !s.ma && !s.mb && !s.turn.length && !s.holds.length &&
    s.line.length === line.length && line.every((v, i) => s.line[i] === v) &&
    s.y.length === count && s.y[0] === first && s.y[count - 1] === last;
}

// Apply only after the feeder lanes from both bends have been fitted.
// Do not move a junction if a replacement survey connects another road to it.
export function fitNishiMerge({ streets, nodes }: Roads) {
  const slip = streets[16914], main = streets[16933], shared = streets[17205], west = streets[17190];
  const start = nodes[12682], end = nodes[12696];
  if (!start || !end || start.signal || end.signal || start.x !== -21138 || start.z !== 20717 ||
      end.x !== -22335 || end.z !== 21549 || !pair(slip, 12681, 12682, 36, 37, true,
        [-20170,19971, -20495,20216, -20815,20468, -21138,20717], 32, 5747, 5655) ||
      !pair(main, 12695, 12696, 36, 37, false, [-20067,19787, -21196,20674, -22335,21549], 73, 5242, 5640) ||
      !pair(shared, 12682, 12696, 42, 31, true, [
        -21138,20717, -21457,20951, -21779,21181, -22106,21402, -22164,21439, -22222,21474, -22279,21510, -22335,21549,
      ], 37, 5655, 5640) ||
      !pair(west, 12696, 12904, 35, 38, false, [
        -22335,21549, -22521,21691, -22711,21829, -22859,21930, -23009,22029, -23169,22130, -23330,22228,
        -23489,22319, -23649,22408, -24412,22808, -25176,23205, -25663,23480, -26147,23762, -26637,24032,
        -26726,24080, -26816,24126,
      ], 130, 5640, 5204) ||
      main.y[49] !== 5676 || shared.y[14] !== 5669 || shared.y[26] !== 5664 ||
      streets.some(s => (s.a === 12682 || s.b === 12682 || s.a === 12696 || s.b === 12696) &&
        s !== slip && s !== main && s !== shared && s !== west)) return;

  // The first two slots take the ramp. The other two continue Route 4.
  // Its lane paint is 38 cm right of the axis beside the guide column.
  start.x = -21599;
  start.z = 21018;
  end.x = -21986;
  end.z = 21323;
  slip.line.push(-21428,20930, start.x,start.z);
  main.b = slip.b;
  main.line = [-20067,19787, -21196,20674, -21465,20880, start.x,start.z];
  main.l = 33;
  main.r = 40;
  slip.mb = main.mb = 265;
  shared.line = [start.x,start.z, -21838,21197, end.x,end.z];
  shared.fwd = 4;
  shared.l = 63;
  shared.r = 64;
  // About 32 m of full lanes, then a 17.2 m taper into the two receiving lanes.
  shared.mb = 172;
  shared.limit = main.limit;
  shared.link = false;
  shared.name = main.name;
  west.line.unshift(end.x, end.z);

  // Reuse the measured four-metre profile, sharing one sample at each
  // joint. The two surfaces are already at the same level here.
  const h = shared.y;
  slip.y.push(...h.slice(1, 15));
  main.y = [...main.y.slice(0, 50), h[14]];
  shared.y = h.slice(14, 27);
  west.y.unshift(...h.slice(26, -1));
}
