// The western face of the old west station building, 28 Jan 2023.
// In frontend, node tools/city/west-station-fit.cjs [city-look.log].
// The 1200 × 800 picture stays with its photographer. The buried lower
// edge is deliberately absent. Locations and sources: docs/realism/west-station.
const { report } = require('./omoide-fit.cjs');

const L = Math.hypot(23.11,114.09);
const marks = [
  // Changes of roof height on the surveyed face and the two edges of the lift shaft.
  [0,35.1,314,410], [42.32,50,630,326],
  [86.55,64.7,914,253], [105.07,64.7,997,262], [L,50,1071,367],
  // The top line of the gridded elevation, below the parapet.
  [42.32,32.6,633,447], [86.55,32.6,927,453],
  [105.07,32.6,1021,461], [L,32.6,1083,463],
  [86.55,50,917,350], [105.07,50,1008,362],
];
report({ january: {
  prior: [-1085,851,116,12,785,45],
  sigma: [30,20,15,11,210,.65],
  marks: marks.map(([s,y,u,v]) => [-949.53-23.11*s/L,37.5+y,879.92+114.09*s/L,400+(u-600)*.75,v*.75]),
}});
