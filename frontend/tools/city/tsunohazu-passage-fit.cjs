// Calibrate the approach on the east side of 角筈ガード. The six
// parameters, in the order expected by omoide-fit, are camera x,z,
// bearing, inclination, focal length (in the 600 px high crop), eye y.
// Only manually measured corners, in the 750 × 500 2022 photograph.
const { report } = require('./omoide-fit.cjs');
const Y = 35.06147 + .092*(36.2-30.77);
const marks = [
  // From the beam before the opening, and its lower corners.
  [-865.09,37.527,842.63,355,264],
  [-866.48,37.527,839.08,467,263],
  [-865.09,37.127,842.63,355,281],
  [-866.48,37.127,839.08,467,279],
  // Corners on the front edge of the sign and its base.
  [-859.542,Y+2.985,838.16,520,75],
  [-859.542,Y+2.985,837.44,606,66],
  [-859.542,Y+1.282,838.16,519,290],
  [-859.542,Y+1.282,837.44,607,291],
  [-859.62,Y+.063,838.113,528,472],
  [-859.62,Y+.063,837.487,608,478],
  // Head and foot of the first post beside the marker.
  [-859.28,36.655,838.61,448,319],
  [-859.28,35.62,838.61,446,478],
];
// Centre the reference in the 800 × 600 frame, keeping the scale.
// The 1214 × 971 west photograph used in tsunohazu-fit.cjs. Its
// apparent mouth is the projecting brow over the turn. The last
// wire panel turns the corner of the bank before reaching it.
const west = [
  [-917.27,35.1398,839.80,450,695],
  [-917.27,38.394,839.80,451,356],
  [-917.27,39.35,839.80,451,258],
  [-916.984,37.573,834.831,132,434],
  [-916.894,37.449,836.369,249,453],
  [-916.803,37.326,837.906,330,462],
  [-916.983,37.234,838.886,394,478],
];
// Re-use exactly the same seven points, including the stepped post
// heights, for the second 2025 picture (portrait, 1108 × 1477).
const portrait = [[495,835],[494,576],[493,502],[383,604],[425,642],[451,655],[471,665]];
report({ approach: {
  prior: [-921.5,828,162,-5,440,37.45],
  sigma: [1.8,2,8,5,170,.16],
  marks: west.map(([x,y,z],i) => [x,y,z,400+(portrait[i][0]-554)*600/1477,portrait[i][1]*600/1477]),
}, brow: {
  prior: [-920.88,828.65,169,-1.5,740,37.45],
  sigma: [1.2,2,7,4,160,.12],
  marks: west.map(([x,y,z,u,v]) => [x,y,z,400+(u-607)*600/971,v*600/971]),
}, oldroad: {
  prior: [-854.36,840.34,267,-5,732,37.19],
  sigma: [1.2,1.2,9,6,135,.16],
  marks: marks.map(([x,y,z,u,v]) => [x,y,z,400+(u-375)*1.2,v*1.2]),
}});
