// 首都高4号上り → 西新宿JCT. Two lanes to the fork, one round each
// bend. The survey counted the shoulders as a second running lane all
// the way into both tunnel mouths. Use these axes for the paint too.
import type { Roads } from './format';

interface Branch {
  id: number;
  a: number;
  b: number;
  level: number;
  kind?: 'exit' | 'main';
  l: number;
  r: number;
  samples: number;
  startY: number;
  endY: number;
  line: number[];
}

// Road coordinates and widths in dm. Vertical samples in cm.
const lengths: Branch[] = [
  { id: 17744, a: 13312, b: 13136, level: 3, l: 44, r: 29, kind: 'main', samples: 96, startY: 5204, endY: 5489, line: [
    -26771,23876, -26271,23601, -25778,23316, -25281,23037, -24989,22879, -24696,22723, -24399,22575,
    -24263,22511, -24127,22449, -23951,22371, -23774,22294, -23577,22214, -23381,22131,
  ] },
  { id: 17747, a: 13312, b: 13316, level: 3, l: 17, r: 26, kind: 'exit', samples: 34, startY: 5204, endY: 4950, line: [
    -26771,23876, -26496,23742, -26220,23613, -26061,23537, -25903,23458, -25745,23373, -25588,23287,
  ] },
  { id: 17497, a: 13136, b: 12898, level: 3, l: 46, r: 27, kind: 'main', samples: 38, startY: 5489, endY: 5662, line: [
    -23381,22131, -23308,22097, -23236,22063, -23165,22027, -23108,21995, -23053,21962, -22998,21928,
    -22944,21894, -22847,21830, -22752,21763, -22629,21675, -22507,21584, -22387,21492, -22276,21402,
    -22166,21312,
  ] },
  { id: 17191, a: 12898, b: 12692, level: 3, l: 36, r: 37, kind: 'main', samples: 66, startY: 5662, endY: 5244, line: [
    -22166,21312, -21147,20519, -20122,19733,
  ] },
  { id: 17183, a: 12898, b: 12899, level: 3, l: 47, r: 26, samples: 30, startY: 5662, endY: 5801, line: [
    -22166,21312, -21946,21125, -21731,20931, -21517,20736, -21299,20546,
  ] },
  { id: 17206, a: 12899, b: 12687, level: 4, l: 43, r: 30, samples: 31, startY: 5801, endY: 6179, line: [
    -21299,20546, -20989,20301, -20674,20062, -20363,19819,
  ] },
  { id: 16928, a: 12687, b: 12452, level: 4, l: 47, r: 26, samples: 27, startY: 6179, endY: 6232, line: [
    -20363,19819, -20278,19751, -20193,19683, -20110,19611, -20080,19583, -20051,19554, -20028,19528,
    -20008,19499, -19993,19470, -19982,19440, -19974,19410, -19969,19379, -19964,19347, -19962,19315,
    -19964,19280, -19970,19246, -19977,19214, -19986,19183, -19998,19154, -20013,19125, -20031,19093,
    -20051,19062, -20076,19028, -20101,18995,
  ] },
  { id: 16617, a: 12452, b: 12443, level: 3, l: 47, r: 26, samples: 33, startY: 6232, endY: 5962, line: [
    -20101,18995, -20186,18893, -20275,18793, -20366,18695, -20454,18594, -20688,18310, -20916,18020,
  ] },
  { id: 16612, a: 12443, b: 12444, level: 2, l: 42, r: 21, samples: 81, startY: 5962, endY: 4895, line: [
    -20916,18020, -21069,17822, -21220,17621, -21366,17419, -21581,17096, -21784,16766, -21983,16433,
    -22186,16103, -22426,15723, -22673,15348,
  ] },
  { id: 16919, a: 12687, b: 12683, level: 4, l: 43, r: 29, samples: 33, startY: 6179, endY: 6128, line: [
    -20363,19819, -20337,19798, -20311,19778, -20284,19759, -20257,19740, -20229,19721, -20201,19703,
    -20173,19686, -20144,19670, -20115,19654, -20079,19634, -20042,19617, -20011,19605, -19980,19595,
    -19946,19586, -19910,19580, -19877,19578, -19843,19580, -19810,19585, -19777,19592, -19741,19602,
    -19705,19616, -19675,19632, -19646,19651, -19619,19673, -19593,19697, -19567,19722, -19541,19749,
    -19520,19775, -19499,19803, -19481,19828, -19464,19854, -19442,19888, -19421,19922, -19403,19952,
    -19385,19982, -19369,20013, -19352,20043,
  ] },
  { id: 16916, a: 12683, b: 12684, level: 1, l: 39, r: 29, samples: 103, startY: 6128, endY: 3510, line: [
    -19352,20043, -19338,20072, -19325,20101, -19312,20130, -19299,20157, -19288,20185, -19277,20213,
    -19266,20241, -19256,20270, -19246,20299, -19236,20332, -19227,20366, -19219,20399, -19211,20433,
    -19204,20468, -19198,20502, -19193,20537, -19189,20571, -19184,20616, -19180,20662, -19177,20707,
    -19175,20752, -19173,20800, -19173,20847, -19173,20895, -19173,20942, -19178,21038, -19184,21133,
    -19205,21385, -19230,21636, -19261,21964, -19293,22293, -19333,22620, -19384,22945, -19409,23074,
    -19436,23203, -19465,23333, -19497,23464, -19531,23593, -19598,23825, -19669,24055,
  ] },
  { id: 17795, a: 12684, b: 13351, level: 0, l: 36, r: 27, samples: 0, startY: 0, endY: 0, line: [
    -19669,24055, -19728,24239, -19791,24421, -19851,24605, -19902,24791, -19927,24897, -19949,25004,
    -19970,25112,
  ] },
];

export function fitNishiSplit({ streets, nodes }: Roads) {
  // Fit the fork as a whole. A changed alignment, new side road or
  // different direction invalidates the offsets on both sides.
  for (const q of lengths) {
    const s = streets[q.id], start = nodes[q.a], finish = nodes[q.b];
    const link = q.kind !== 'main';
    if (!s || !start || !finish || s.a !== q.a || s.b !== q.b ||
        !s.oneway || s.link !== link || s.cls !== 7 || s.name !== (link ? 0 : 236) || s.limit !== (link ? 60 : 50) || s.level !== q.level ||
        s.fwd !== (q.kind === 'exit' ? 1 : 2) || s.back || s.l !== q.l || s.r !== q.r || s.pl || s.pr || s.ma || s.mb ||
        s.turn.length || s.holds.length || s.line.length !== q.line.length || s.line.some((v,i) => v !== q.line[i]) ||
        s.y.length !== q.samples || (s.y[0] ?? 0) !== q.startY || (s.y.at(-1) ?? 0) !== q.endY ||
        start.signal || finish.signal || start.x !== q.line[0] || start.z !== q.line[1] ||
        finish.x !== q.line.at(-2) || finish.z !== q.line.at(-1)) return;
  }
  if (streets[17744].y[14] !== 5135) return;
  const local = new Set(lengths.map(q => q.a));
  for (const q of lengths) if (!q.kind) local.add(q.b);
  if (streets.some((s,i) => (local.has(s.a) || local.has(s.b)) && !lengths.some(q => q.id === i))) return;

  // The two incoming roads start at the same point outside the
  // pack. With two outgoing edges there, neither qualifies as an
  // inlet. Begin Route 4 at its next survey point, still 67 m outside.
  // Keep the exit's original roadside connection and every street ID.
  const west = streets[17744];
  west.line = west.line.slice(2);
  west.y = west.y.slice(14);
  west.a = nodes.push({ x: west.line[0], z: west.line[1], signal: 0 }) - 1;

  // Slot 0 can leave or stay. Slot 1 continues. A short three-lane
  // run here would force a lane change inside the solid line and no
  // car would actually take the ramp. Give the two movements 28 m
  // to separate. The first ramp lane is 5.5 m left of the main axis
  // once the hard shoulder has opened out, then it fans into two.
  const ramp = streets[17183];
  ramp.fwd = 1;
  ramp.l = 32;
  ramp.r = 21;
  ramp.line = [
    -22166,21312, -22025,21135, -21908,21041, -21696,20874, -21555,20762, -21432,20659, -21299,20546,
  ];
  ramp.ma = streets[17191].ma = 280;
  ramp.mb = 110;
  streets[17206].ma = 160;

  // Keep the two lane centres continuous at the expansion joint, then
  // send the left slot north and the right one south. The northern
  // retaining wall pinches in again on the last straight.
  streets[17206].l = 39;
  streets[17206].r = 34;
  for (const [id,r] of [[16928,16],[16617,16],[16612,13],[16919,24],[16916,21],[17795,21]]) {
    const s = streets[id];
    s.fwd = 1;
    s.l = 32;
    s.r = r;
  }
  // Both old axes meet at the fork and follow nearly the same
  // tangent for the next 20 m. Fair the centres apart there. At
  // 21 m the northern path is 45 cm left, the southern path
  // 1.25 m right. Blend back into the survey over the next 49 m.
  streets[16928].line.splice(2,20,
    -20279,19749, -20196,19680, -20113,19608, -20082,19581, -20053,19552, -20030,19527,
    -20010,19498, -19994,19469, -19983,19440, -19975,19410,
  );
  streets[16919].line.splice(2,36,
    -20336,19799, -20309,19780, -20281,19764, -20252,19747, -20223,19730, -20194,19714,
    -20167,19697, -20138,19681, -20109,19664, -20074,19643, -20038,19625, -20008,19612,
    -19978,19601, -19945,19591, -19910,19584, -19877,19581, -19843,19582, -19810,19586,
  );

  // Traffic continues up to 20 m beyond the last scheduled pose. Leave
  // room for that motion, a long vehicle and the closed portal itself.
  // The end margin is capped at 28 m. Shorten the last survey segment
  // too (8 m north, one 11 m segment south). Neither end is shared.
  const north = streets[16612], south = streets[17795];
  north.mb = 260;
  north.line.splice(-2,2,-22629,15415);
  north.y.length -= 2;
  south.mb = 280;
  south.line.length -= 2;
  for (const s of [north,south]) {
    nodes[s.b].x = s.line.at(-2)!;
    nodes[s.b].z = s.line.at(-1)!;
  }
}
