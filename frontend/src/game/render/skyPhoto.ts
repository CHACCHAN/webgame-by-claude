import * as THREE from 'three';
import { asin, atan, dot, float, fwidth, length, log2, max, normalize, pow, renderGroup, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { CourseId } from '../track/courses';
import { asset } from '../../files';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The dawn's sky at quality high and ultra: a photograph of one (Poly Haven, CC0; `tools/sky-photo.py` brings it into the form
 * read here, docs/ASSETS.md has the sources), turned so that its sun stands where the course's does. Until 12-25 the clouds were
 * marched through a noise in 32 steps a pixel: they never looked like clouds, and cost more than a texture. The game goes
 * on drawing what must hold together with the rest of the picture: the sun's disc and its glare, the haze at the horizon
 * (into which the far land fades), and the whole sky by night and in rain.
 */
interface SkyPicture {
  file: string;
  /** how high the sun stands in the picture (degrees) */
  sun: number;
  /** what the light in it is multiplied by: as light as the preset's own sky, on level ground */
  gain: readonly [number, number, number];
}
export const PICTURES = {
  cumulus: { file: '/textures/sky/cumulus.webp', sun: 7.9, gain: [0.64, 0.62, 0.66] },
  fleece: { file: '/textures/sky/fleece.webp', sun: 16.7, gain: [0.58, 0.56, 0.64] },
  cirrus: { file: '/textures/sky/cirrus.webp', sun: 5.8, gain: [0.46, 0.455, 0.49] },
} satisfies Record<string, SkyPicture>;
type Picture = keyof typeof PICTURES;
/** which of them stands over a course (the others: `cumulus`) */
const OVER: Partial<Record<CourseId, Picture>> = { 'kirifuri-lakeside': 'fleece', edwards: 'cirrus' };

/** a row's place in the file, 0 the horizon … 1 overhead, is (elevation / 90°) to this power (`tools/sky-photo.py` `BEND`) */
const BEND = 0.7, WIDTH = 4096;

/** The power a direction's elevation (0 … 1 of the way overhead) is read with, so that a picture's sun, `sun` degrees up, stands where the course's does (`up`: its height, a sine): the horizon and the zenith stay. */
export const bendTo = (sun: number, up: number) => (Math.log(sun / 90) / Math.log(Math.asin(THREE.MathUtils.clamp(up, 0.02, 0.99)) / (Math.PI / 2))) * BEND;

export interface SkyPhoto extends SkyPicture {
  map: THREE.Texture;
}
const known = new Map<Picture, Promise<SkyPhoto | null>>();

/** The picture for a course; null where it does not come (the drawn clouds stay). */
export function loadSkyPhoto(course: CourseId, detail: number): Promise<SkyPhoto | null> {
  if (detail < 2 || typeof createImageBitmap !== 'function') return Promise.resolve(null);
  const which = OVER[course] ?? 'cumulus';
  let it = known.get(which);
  if (!it) known.set(which, (it = fetchPhoto(PICTURES[which])));
  return it.then((p) => (p ?? known.delete(which), p));
}

async function fetchPhoto(p: SkyPicture): Promise<SkyPhoto | null> {
  try {
    const res = await fetch(asset(p.file));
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
const shown: N = (uniform(0) as N).setGroup(renderGroup), bend: N = (uniform(1) as N).setGroup(renderGroup), gain: N = (uniform(new THREE.Vector3(1, 1, 1)) as N).setGroup(renderGroup);

/** live, for a probe (`game.skyPhoto`): 0 the drawn clouds, 1 the photograph (once there is one); its light */
export const SKY_PHOTO = { shown, gain };

/** `photo` over the course from now on (null: the drawn clouds), its sun at the height of `key` */
export function showSkyPhoto(photo: SkyPhoto | null, key: THREE.Vector3) {
  shown.value = photo ? 1 : 0;
  if (!photo) return;
  const last = picture.value as THREE.Texture;
  if (last !== photo.map) {
    // (one at a time on the graphics card: 22 MB with its smaller copies)
    if (last !== nothing) last.dispose();
    picture.value = photo.map;
  }
  bend.value = bendTo(photo.sun, key.y);
  gain.value.set(...photo.gain);
}

/** whether there is one over the course (a number 0 … 1), and its light in the direction `d`, `key` towards the sun */
export const photographed = shown;
export function photoLight(d: N, key: N): N {
  const flat: N = normalize(vec2(key.x, key.z).add(vec2(1e-5, 0))).toVar();
  // (seen from inside, with the sun in the middle: what lies to its right is to the right in the picture)
  const round: N = atan(dot(d.xz, vec2(flat.y.negate(), flat.x)), dot(d.xz, flat));
  const v: N = pow(asin(max(d.y, 1e-4).min(1)).div(Math.PI / 2), bend).clamp(0.5 / 1024, 1);
  const lod: N = max(log2(max(length(fwidth(d)).mul(WIDTH / (2 * Math.PI)), 1e-3)), 0);
  const t: N = pow(picture.sample(vec2(round.div(2 * Math.PI).add(0.5), float(1).sub(v))).level(lod).rgb, vec3(2.2)).toVar();
  return t.div(t.oneMinus().max(1 / 160)).mul(gain);
}
