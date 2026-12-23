// Where the city's data lies on the ground: JGD2011 latitude / longitude (PLATEAU, GSI) and WGS 84 (OpenStreetMap;
// the two agree within the survey's accuracy) → metres in the plane rectangular system IX (Tokyo, EPSG:6677) → the
// game's metres round the city's origin: +X east, +Z south, as everywhere in the game (+Y up, heading 0 = +Z).
const A = 6378137, F = 1 / 298.257222101;
const LAT0 = 36, LON0 = 139 + 50 / 60, K0 = 0.9999;
const rad = Math.PI / 180;

const n = F / (2 - F);
const alpha = [
  0,
  n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180,
  (13 * n ** 2) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440,
  (61 * n ** 3) / 240 - (103 * n ** 4) / 140,
  (49561 * n ** 4) / 161280,
];
const aBar = (A * K0 / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const conformal = (2 * Math.sqrt(n)) / (1 + n);
/** the meridian's length from the equator to latitude `phi` (rad), scaled */
const meridian = (phi: number) => {
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - conformal * Math.atanh(conformal * Math.sin(phi)));
  const xi = Math.atan(t);
  let s = xi;
  for (let j = 1; j <= 4; j++) s += alpha[j] * Math.sin(2 * j * xi);
  return aBar * s;
};
const S0 = meridian(LAT0 * rad);

/** Gauss–Krüger (Kawase's series, as the Geospatial Information Authority computes it): [east, north] in metres. */
export function project(lat: number, lon: number): [number, number] {
  const phi = lat * rad, dl = (lon - LON0) * rad;
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - conformal * Math.atanh(conformal * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let north = xi, east = eta;
  for (let j = 1; j <= 4; j++) {
    north += alpha[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    east += alpha[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  return [aBar * east, aBar * north - S0];
}

/** The city's origin (the middle of Shinjuku ward): what the game calls (0, 0). */
export const ORIGIN = { lat: 35.7, lon: 139.71 };
const [E0, N0] = project(ORIGIN.lat, ORIGIN.lon);

/** Latitude / longitude → the game's [x, z]. */
export function toCity(lat: number, lon: number): [number, number] {
  const [e, no] = project(lat, lon);
  return [e - E0, N0 - no];
}

/** The game's [x, z] → latitude / longitude (Newton on `project`: millimetres after three rounds). */
export function toLatLon(x: number, z: number): [number, number] {
  let lat = ORIGIN.lat - z / 110950, lon = ORIGIN.lon + x / (111320 * Math.cos(ORIGIN.lat * rad));
  for (let i = 0; i < 4; i++) {
    const [px, pz] = toCity(lat, lon);
    lat -= (z - pz) / 110950;
    lon += (x - px) / (111320 * Math.cos(lat * rad));
  }
  return [lat, lon];
}
