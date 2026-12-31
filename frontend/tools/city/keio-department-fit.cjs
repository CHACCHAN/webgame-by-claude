// Camera above the rotary, 12 July 2023. Coordinates and limitations:
// docs/realism/keio-department.md. Use with an optional city-look.cjs log.
const { report } = require('./omoide-fit.cjs');

const length = Math.hypot(21.83,194.46);
// [south along wall 2, height from 37.5 m, offset west, column, row].
// Both ends of the bevel and the east end of the main entrance elevation.
// The kerb hides the bottom of the latter, so use two corners at the foot.
const marks = [
  [0,33,0,755,337], [-8.138,33,-4.959,634,323], [-21.448,33,-43.706,150,343],
  [0,35.1,0,755,314], [-8.138,35.1,-4.959,634,298], [-21.448,35.1,-43.706,150,321],
  [-8.138,2.31,-4.959,630,728], [0,2.33,0,757,728],
  // The end screen on the eastern wing behind the garden.
  [-21.448,44.7,-43.706,154,214], [-16.574,44.7,-29.519,328,201],
];

report({ july: {
  prior: [-1049,945,149,10,956,40.6], sigma: [45,45,22,13,430,.6],
  marks: marks.map(([s,h,d,u,v]) => [
    -1011.65+(21.83*s-194.46*d)/length, 37.5+h, 1029.11+(194.46*s+21.83*d)/length,
    400+(u-640)*600/853,v*600/853,
  ]),
}});
