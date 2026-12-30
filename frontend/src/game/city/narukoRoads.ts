// 西新宿八丁目. The network simplifies the lanes to a few long segments.
// Follow the visible strip in decimetres without moving either junction.
import type { Roads, Street } from './format';

const fits = [
  {
    id: 12336, a: 9301, b: 9042, l: 10, r: 15,
    survey: [-15408,3871, -15221,3166, -15199,3089],
    // Past the two poles, then across the pavement onto 税務署通り.
    route: [
      -15408,3871, -15396,3812, -15369,3726, -15344,3639, -15325,3572, -15309,3525,
      -15292,3467, -15263,3361, -15253,3322, -15247,3293, -15245,3262, -15243,3232,
      -15242,3201, -15236,3172, -15229,3147, -15220,3124, -15210,3106, -15199,3089,
    ],
  },
  {
    id: 12337, a: 9302, b: 9303, l: 29, r: 31,
    survey: [-16416,4345, -16748,5108, -16831,5215, -16931,5455, -16962,5527],
    // The shop-side kerb runs along a drop protected by a railing.
    route: [
      -16416,4345, -16691,4978, -16718,5042, -16733,5080, -16740,5098, -16748,5118,
      -16771,5151, -16795,5183, -16814,5206, -16825,5220, -16834,5238, -16851,5274,
      -16872,5320, -16892,5365, -16917,5420, -16932,5457, -16962,5527,
    ],
  },
];

function matches(s: Street | undefined, f: typeof fits[number], line: number[]) {
  return s && !s.level && s.a === f.a && s.b === f.b && s.l === f.l && s.r === f.r &&
    s.line.length === line.length && s.line.every((v, i) => v === line[i]);
}

export function fitNarukoRoads({ streets }: Roads) {
  for (const f of fits) {
    const s = streets[f.id];
    if (matches(s, f, f.survey)) s.line = f.route.slice();
  }
}

// The people worker measures both edges from the survey. Moving that
// reference line around poles changes the available walks and trips.
export function narukoEdges(roads: Roads): Roads {
  let streets = roads.streets;
  for (const f of fits) {
    const s = streets[f.id];
    if (!matches(s, f, f.route)) continue;
    if (streets === roads.streets) streets = streets.slice();
    streets[f.id] = { ...s, line: f.survey.slice() };
  }
  return streets === roads.streets ? roads : { ...roads, streets };
}
