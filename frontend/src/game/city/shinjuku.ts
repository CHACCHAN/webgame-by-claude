import type { Landform } from '../track/landforms';
import { lineDesign, type RoutePoint } from './route';

/** where the packed city lies (`tools/city/pack.ts`) */
export const CITY_BASE = '/city/shinjuku';

/**
 * 靖国通り, eastbound past 歌舞伎町 (from the survey: the street's own line, heights from the ground): the one road
 * the game knows of before the city is there. The vehicles are chosen on it (`Game.placeGarage`).
 */
const YASUKUNI: RoutePoint[] = [
  [-622.8, 33.24, 749.1], [-585, 33.39, 762.2], [-547.1, 33.65, 775.1], [-509.2, 33.9, 787.8], [-471.2, 34.16, 800.4], [-433.2, 34.44, 812.9], [-395.2, 34.76, 825.3], [-357.1, 34.89, 837.5],
  [-319.3, 34.71, 850.7], [-281.6, 34.32, 864], [-243.9, 33.76, 877.3], [-205.9, 33.08, 889.9], [-167.8, 32.36, 902.1], [-128.3, 31.94, 908.2], [-88.7, 32.18, 913.9], [-49.2, 33.24, 919.8],
  [-9.6, 34.3, 925.9], [30, 35.06, 931], [69.6, 35.27, 936.5], [109.2, 35.09, 942.5], [148.7, 34.55, 948.5], [188.3, 33.9, 954.4], [227.9, 33.43, 960.4], [267.4, 33.24, 966.3], [307, 32.92, 971.6],
];
export const SHINJUKU = lineDesign('shinjuku', YASUKUNI, 9.6, { startS: 310, runoff: 200 });

/** Shinjuku's place under the sky. Its ground is surveyed (`CityStream`), so this only says what lies round it. */
export const SHINJUKU_LAND: Landform = {
  base: () => 30,
  relief: () => 0,
  waterLevel: null,
  treeLine: 0,
  // (no town to be seen from afar: one stands in it. Its light on the air is the sky's own colour in `looks`)
  cities: [],
  looks: {
    // A clear night over Tokyo: the air sends the town's light back from everywhere, grey-brown at the horizon, never
    // black; a handful of stars. The moon stands in it and lights nothing: the land's light from above is that sky's.
    // (Until 12-25 the moon had 0.42 of 1.5 and the sky 1.3. Nobody sees its shadows between the shops' light and the
    // lamps', and this sky gives open ground and walls as much as both together: so no shadow map is read or drawn,
    // `Game.applyTimeOfDay`, 1.6 ms of a frame.)
    night: {
      zenith: '#090a0f', horizon: '#2a2320', fog: '#1f1b1b', fogDensity: 0.00042, haze: 0.0018,
      keyColor: '#c9ccd2', keyIntensity: 0, hemiSky: '#565059', hemiGround: '#33291f', hemiIntensity: 3, hemiLight: 1,
      clouds: 0.45, cloudColor: '#2d2726', stars: 0.2, exposure: 1.05,
    },
    // the same light on a closed deck of cloud a few hundred metres up: pale, warm grey, and the houses dark against it (on photographs of
    // rainy nights here the sky stands at 24 to 80 of 255; it was at 22 until 12-26, at 45 now)
    rain: { zenith: '#302c2b', horizon: '#4e4741', fog: '#322e2c', fogDensity: 0.0017, haze: 0.006, hemiSky: '#524b48', hemiGround: '#2a231d', hemiIntensity: 2.6, cloudColor: '#514a46', exposure: 1.1 },
    // a bright winter morning, the sun over the roofs
    dawn: {
      zenith: '#3a6fb5', horizon: '#dbe2ea', horizonAway: '#b4c6dc', belt: '#000000', fog: '#b4c1d0', fogDensity: 0.00026, haze: 0.0008,
      // ('#ffe6c8' × 4.6 until 12-26: sunlit asphalt was sand, blue over red 0.73, and the shade before a brick house rust. On sixteen photographs
      // of streets it is 0.76 to 1.46, 1.0 in the middle: cameras take the sun of such an hour for nearly white. As bright as before.)
      keyColor: '#fff5e9', keyIntensity: 4.1, hemiSky: '#a9c2e2', hemiGround: '#5a5348', clouds: 0.3, cloudColor: '#dfe3ea', seaOfClouds: 0, lampsOn: 0, exposure: 0.9,
      // (no blue added to the shadows: most of a street is one)
      grade: { contrast: 1.16, saturation: 1.04, shadows: '#030100', highlights: '#050300' },
    },
  },
  moonDir: [0.45, 0.62, -0.64],
  dawnSun: [0.8, 0.42, 0.42],
  cloudLevel: -400,
  cloudOrigin: [0.31, 0.64],
  features: { towers: [] },
};
