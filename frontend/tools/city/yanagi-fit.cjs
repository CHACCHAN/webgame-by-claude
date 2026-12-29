// Compare the same corners of the suspended signs in the original
// 800 x 600 photographs and the aligned game cameras. See yanagi.md.
const { report } = require('./omoide-fit.cjs');

// The casing surrounding the sign, including its thin steel frame.
function corners([x,z], [u,v], low, high, image) {
  const w = Math.hypot(u-x,v-z), d = (u-x)/w, e = (v-z)/w;
  return [[-0.034,high],[w+0.034,high],[w+0.034,low],[-0.034,low]].map(([a,y],i) =>
    [x+a*d-0.054*e,y,z+a*e+0.054*d,...image[i]]);
}
const w = Math.hypot(2.24,0.27), h = 34.65+3.23, e = 34.42+3.36;
const west = [-963.37,763.88], south = [-963.64,766.12];
report({
  guide: {
    prior: [-965.46,765.27,91,24,690,36.25], sigma: [0.8,0.9,12,6,105,0.24],
    marks: [
      ...corners(west,south,h-0.036,h+0.32*w+0.036,[[82,125],[592,63],[628,245],[68,293]]),
      ...corners(west,south,h-0.16-0.325*w,h-0.088,[[61,310],[630,264],[645,472],[54,505]]),
    ],
  },
  notice: {
    prior: [-937.7,761.4,266,4,559,36.21], sigma: [1.4,0.88,8,7,92,0.22],
    marks: [
      ...corners([-942.40,763.41],[-942.76,760.82],e-0.036,e+0.261*Math.hypot(0.36,2.59)+0.036,
        [[161,97],[515,90],[510,185],[159,188]]),
    ],
  },
  festoons: {
    prior: [-939.03,741.21,167,4,675,34.45], sigma: [0.64,2.2,4,5,98,0.24],
    marks: [
      // Centres of the three successive square lamps, plus the ends
      // of the first two arms. The height above the grade is approximate.
      [-937.43,37.36,747.76,426,121],
      [-936.66,37.85,752.89,492,215],
      [-935.89,38.29,758.03,524,257],
      [-936.69,37.95,747.64,376,91],
      [-935.92,38.44,752.78,466,188],
      [-937.57,37.95,747.79,431,91],
      [-936.8,38.44,752.9,501,188],
    ],
  },
});
