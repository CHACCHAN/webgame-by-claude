import * as THREE from 'three';
import { asin, atan, dot, float, fwidth, length, log2, luminance, max, mix, normalize, pow, renderGroup, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { CourseId } from '../track/courses';
import { asset } from '../../files';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The sky of the dawn and of the night at quality high and ultra: a photograph of one (Poly Haven, CC0; `tools/sky-photo.py`
 * brings it into the form read here, docs/ASSETS.md has the sources), turned so that its sun stands where the course's sun or
 * moon does. (Moonlight is sunlight, and the air and the clouds scatter it alike: a moonlit sky is a day's, four hundred thousand
 * times as dark.) Until 12-25 the clouds were made of noise: they never looked like clouds, and cost more than a texture. The game
 * goes on drawing what must hold together with the rest of the picture: the sun's or moon's disc and its glare, the stars where
 * the sky is clear, the towns' light on the clouds and in the air, the haze at the horizon (into which the far land fades), and the
 * whole sky in rain.
 */
interface SkyPicture {
  file: string;
  /** how high the sun stands in the picture (degrees) */
  sun: number;
  /** what the light in it is multiplied by: as light as the preset's own sky, on level ground */
  gain: readonly [number, number, number];
  /**
   * the light of its own air at the horizon (by day), away from the sun and towards it: the mean of the picture 2 to 8 degrees up,
   * times `gain`, as a constant and the square of the cosine from the sun. The game's haze takes these colours, and so do the far hills in it: with the
   * preset's they stood as a wall of brown cardboard before a grey-blue sky. (Fleece: a bank of cloud lies low under its sun; what is lighter
   * than that bank made white hills before a dark sky)
   */
  air?: { away: Light; toward: Light };
  /**
   * by night over the middle of a town: the light of its own lamps on a white cloud, in place of `gain`. That light comes from below and lies over
   * the moon's, on the clouds and on the air between them: on photographs from Shinjuku's streets the sky is (9, 10, 14) or (7, 7, 7) of 255, under
   * cloud (31, 28, 23), and never the deep blue of a moonlit pass
   */
  town?: number;
  /**
   * how much of its light things are lit by (`Environment.buildEnvMap`, in the town `townSky.ts`; not the sky itself nor what mirrors it sharply): left out,
   * all of it. The dome is all that light knows; in a street half of what lights the shade is sunlit walls, on a mountain road the sunlit slope across the
   * valley, and a camera's white balance takes its part: shaded asphalt has a B/R of 0.64 to 1.2 on photographs, and had 1.3 on Oboro, 1.5 in the town.
   * Live: `game.skyPhoto.now.things = […]`, then the time of day again
   */
  things?: Light;
}
type Light = readonly [number, number, number];
export const PICTURES = {
  cumulus: { file: 'cumulus', sun: 7.9, gain: [0.63, 0.63, 0.65], air: { away: [0.264, 0.286, 0.316], toward: [0.72, 0.513, 0.347] }, things: [1.07, 1, 0.84] },
  // (over the town: from a street in the shade the sky at its end is two stops lighter than the road and blue or white, B/R 1.05 to 1.76 on photographs of
  // Shinjuku; with the passes' gain it was a cream grey, 0.75 to 1. The street itself is lit as strongly as before: `things`)
  cumulusTown: { file: 'cumulus', sun: 7.9, gain: [0.76, 0.86, 1.1], air: { away: [0.318, 0.39, 0.535], toward: [0.87, 0.7, 0.587] }, things: [0.93, 0.733, 0.39] },
  fleece: { file: 'fleece', sun: 16.7, gain: [0.58, 0.575, 0.61], air: { away: [0.247, 0.316, 0.376], toward: [0.55, 0.57, 0.56] } },
  cirrus: { file: 'cirrus', sun: 5.8, gain: [0.455, 0.46, 0.475], air: { away: [0.13, 0.138, 0.17], toward: [1.033, 0.869, 0.693] } },
  // (the night's: a day's, by the light the drawn sky had, as white as the preset's moon is)
  moonlitCumulus: { file: 'moonlit-cumulus', sun: 43.1, gain: [0.0133, 0.0153, 0.0226] },
  moonlitTown: { file: 'moonlit-cumulus', sun: 43.1, gain: [0.0133, 0.0153, 0.0226], town: 0.014 },
  moonlitFleece: { file: 'moonlit-fleece', sun: 37.8, gain: [0.0144, 0.0165, 0.0245] },
} satisfies Record<string, SkyPicture>;
type Picture = keyof typeof PICTURES;
/** its address, with the stamp of what is in it */
export const skyFile = (name: string) => asset(`/textures/sky/${name}.webp`);
/** which of them stands over a course, at dawn and by night (the others: the cumulus) */
const OVER: Partial<Record<CourseId, { dawn: Picture; night: Picture }>> = { 'kirifuri-lakeside': { dawn: 'fleece', night: 'moonlitFleece' }, edwards: { dawn: 'cirrus', night: 'moonlitFleece' }, shinjuku: { dawn: 'cumulusTown', night: 'moonlitTown' } };

/** a row's place in the file, 0 the horizon … 1 overhead, is (elevation / 90°) to this power (`tools/sky-photo.py` `BEND`) */
const BEND = 0.7, WIDTH = 4096;

/** The power a direction's elevation (0 … 1 of the way overhead) is read with, so that a picture's sun, `sun` degrees up, stands where the course's does (`up`: its height, a sine): the horizon and the zenith stay. */
export const bendTo = (sun: number, up: number) => (Math.log(sun / 90) / Math.log(Math.asin(THREE.MathUtils.clamp(up, 0.02, 0.99)) / (Math.PI / 2))) * BEND;

export interface SkyPhoto extends SkyPicture {
  map: THREE.Texture;
}
const known = new Map<Picture, Promise<SkyPhoto | null>>();

export interface SkyPhotos {
  dawn: SkyPhoto | null;
  night: SkyPhoto | null;
}

/** The pictures for a course; null where one does not come (the drawn clouds stay). */
export async function loadSkyPhotos(course: CourseId, detail: number): Promise<SkyPhotos> {
  if (detail < 2 || typeof createImageBitmap !== 'function') return { dawn: null, night: null };
  const [dawn, night] = await Promise.all([one(OVER[course]?.dawn ?? 'cumulus'), one(OVER[course]?.night ?? 'moonlitCumulus')]);
  return { dawn, night };
}

function one(which: Picture): Promise<SkyPhoto | null> {
  let it = known.get(which);
  if (!it) known.set(which, (it = fetchPhoto(PICTURES[which])));
  return it.then((p) => (p ?? known.delete(which), p));
}

async function fetchPhoto(p: SkyPicture): Promise<SkyPhoto | null> {
  try {
    const res = await fetch(skyFile(p.file));
    if (!res.ok) return null;
    const map = new THREE.Texture(await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    map.name = 'sky-photo';
    map.flipY = false;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return { ...p, map };
  } catch {
    return null;
  }
}

const nothing = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
nothing.needsUpdate = true;
const picture = texture(nothing) as N;
const shown: N = (uniform(0) as N).setGroup(renderGroup), most: N = (uniform(1 / 160) as N).setGroup(renderGroup), bend: N = (uniform(1) as N).setGroup(renderGroup), gain: N = (uniform(new THREE.Vector3(1, 1, 1)) as N).setGroup(renderGroup);

/** `SkyPicture.town`, 0 where there is none */
const town: N = (uniform(0) as N).setGroup(renderGroup);

/** live, for a probe (`game.skyPhoto`): 0 the drawn clouds, 1 the photograph (once there is one); its light, and a town's on it */
export const SKY_PHOTO = { shown, gain, town, now: null as SkyPhoto | null };
/** `SkyPicture.things` of the picture that is shown */
export const skyOnThings = new THREE.Color(1, 1, 1);

/** `photo` over the course from now on (null: the drawn clouds), its sun at the height of `key`, by day or as a night's (`sun` false) */
export function showSkyPhoto(photo: SkyPhoto | null, key: THREE.Vector3, sun: boolean) {
  shown.value = photo ? 1 : 0;
  SKY_PHOTO.now = photo;
  skyOnThings.setRGB(...(photo?.things ?? ([1, 1, 1] as const)));
  if (!photo) return;
  const last = picture.value as THREE.Texture;
  if (last !== photo.map) {
    // (one at a time on the graphics card: 22 MB with its smaller copies)
    if (last !== nothing) last.dispose();
    picture.value = photo.map;
  }
  bend.value = bendTo(photo.sun, key.y);
  gain.value.set(...photo.gain);
  town.value = photo.town ?? 0;
  // (the glare round the picture's sun is wider than the moon: by night it stays under the moon's own disc)
  most.value = sun ? 1 / 160 : 1 / 6;
}

/**
 * whether there is one over the course (a number 0 … 1), and in the direction `d` its light and how much cloud there is (0 the
 * clear sky … 1; `w`), `key` towards the sun
 */
export const photographed = shown;
export function photoLight(d: N, key: N): N {
  const flat: N = normalize(vec2(key.x, key.z).add(vec2(1e-5, 0))).toVar();
  // (seen from inside, with the sun in the middle: what lies to its right is to the right in the picture)
  const round: N = atan(dot(d.xz, vec2(flat.y.negate(), flat.x)), dot(d.xz, flat));
  const v: N = pow(asin(max(d.y, 1e-4).min(1)).div(Math.PI / 2), bend).clamp(0.5 / 1024, 1);
  const lod: N = max(log2(max(length(fwidth(d)).mul(WIDTH / (2 * Math.PI)), 1e-3)), 0);
  const t: N = pow(picture.sample(vec2(round.div(2 * Math.PI).add(0.5), float(1).sub(v))).level(lod).rgb, vec3(2.2)).toVar();
  // (a cloud is white, the sky beside it blue)
  const cloud: N = smoothstep(0.42, 0.85, t.r.div(t.b.max(1e-3))).toVar(), light: N = t.div(t.oneMinus().max(most)).toVar();
  // (lit from below the clouds stand out less than in the moon's light: they are all as near to the lamps. Warm on the cloud, nearly grey between)
  const below: N = mix(vec3(0.93, 0.97, 1.13), vec3(1.08, 0.98, 0.9), cloud).mul(pow(luminance(light), 0.55)).mul(town);
  return vec4(select(town.greaterThan(0), below, light.mul(gain)), cloud);
}
