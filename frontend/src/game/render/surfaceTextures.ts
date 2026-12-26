import * as THREE from 'three';
import type { CourseInfo } from '../track/courses';
import { asset } from '../../files';

/**
 * Surface textures served from /textures: photo scans (CC0, ambientCG; see docs/ASSETS.md) and our own tiles
 * (tools/surface-textures.cjs). They are optional: anything missing falls back to the procedural textures in
 * textures.ts, and the scenery to its plain materials.
 */
export type SurfaceName =
  | 'asphalt_albedo'
  | 'asphalt_normal'
  | 'asphalt_rough'
  | 'ground_detail'
  | 'ground_normal'
  | 'rock_albedo'
  | 'rock_normal'
  | 'concrete_albedo'
  | 'concrete_normal'
  | LayerName;

/**
 * The layers of the ground and the roadside (textures/terrain/<size>/): `_c` is the colour with the surface's height
 * in alpha (from `HEIGHT_FLOOR` to 1), `_n` its normal map. `cracks`: a road's cracks (r), cell ids (g), grit (b);
 * `roadmarks`: the same in wider cells, for quality low's roads and the town's streets.
 * `macro`: four slow noises. `wiremesh`: a fence's wire net, cut out by its alpha.
 */
export type LayerName =
  | 'asphalt_c' | 'asphalt_n'
  | 'rock_c' | 'rock_n' | 'floor_c' | 'floor_n' | 'moss_c' | 'moss_n' | 'grass_c' | 'grass_n' | 'gravel_c' | 'gravel_n'
  | 'shotcrete_c' | 'shotcrete_n' | 'concrete_c' | 'concrete_n' | 'blockwall_c' | 'blockwall_n' | 'cracks' | 'roadmarks' | 'macro' | 'wiremesh'
  /** the town's asphalt: the same scan without its stains (tools/city/street-texture.cjs) */
  | 'street_c'
  /** Edwards at quality ultra (mojave.ts): the ground underfoot, and the ranges as water has worn them */
  | 'desert_ground' | 'desert_ranges';

/** the alpha a colour texture's lowest point has (tools/surface-textures.cjs) */
export const HEIGHT_FLOOR = 96 / 255;

const ASPHALT: SurfaceName[] = ['asphalt_albedo', 'asphalt_normal', 'asphalt_rough'];
const PLAIN: SurfaceName[] = ['ground_detail', 'ground_normal', 'concrete_albedo', 'concrete_normal'];
const ROCKS: SurfaceName[] = ['rock_albedo', 'rock_normal'];
const BASE = new Set([...ASPHALT, ...PLAIN, ...ROCKS]);
/** layers that lie beside the two sizes' folders: there is one of each */
const ONE_SIZE = new Set<SurfaceName>(['macro', 'wiremesh', 'desert_ground', 'desert_ranges']);

/**
 * Match the inputs of roadMaterial, groundMaterial and the structures built for this course. `scans`: the photographed grounds
 * are there (`naturePhotos.ts`): then only what the far land, the block walls and the stains still read.
 */
function layersFor(course: CourseInfo, detail: number, scans = false): SurfaceName[] {
  if (course.style === 'airbase') return detail >= 3 ? ['desert_ground', 'desert_ranges'] : [];
  // (the town's ground and fronts: `city/surfaces.ts`, `city/facade.ts`)
  if (course.style === 'city') return ['macro', 'roadmarks', 'street_c', 'asphalt_normal', 'concrete_c', 'concrete_n', 'grass_c', 'gravel_c'];
  const touge = course.style === 'touge';
  if (!detail) return touge ? ['asphalt_c', 'asphalt_n', 'macro', 'roadmarks'] : ['asphalt_n', 'macro', 'roadmarks'];
  const grass = !touge || course.landform.treeLine < 1000 ? 'grass' : 'moss';
  if (scans) return ['macro', 'cracks', 'floor_c', `${grass}_c`, ...(touge ? ['blockwall_c', 'blockwall_n', 'wiremesh'] as const : ['rock_c'] as const)];
  const names: SurfaceName[] = [
    'macro', 'cracks', 'rock_c', 'floor_c', 'floor_n', 'gravel_c', `${grass}_c`, `${grass}_n`, 'concrete_c', 'concrete_n',
  ];
  if (detail >= 2) names.push('rock_n', 'gravel_n');
  if (touge) names.push(...ASPHALT, 'shotcrete_c', 'shotcrete_n', 'blockwall_c', 'blockwall_n', 'wiremesh');
  else names.push('asphalt_normal'); // the motorway paints its own road atlas
  return names;
}

/**
 * The pictures: decoded into bitmaps on the browser's
 * other threads while they load, upside down as the textures want them (`flipY` off: the same on both backends;
 * WebGL ignores the flip for a bitmap). As image elements, each was decoded on the main thread when its texture was
 * first uploaded, in the course's compile: 0.6 s of the title's load (measured 11-18). The plain materials draw
 * their pictures into canvases and keep the image elements (`surfaceImage`).
 */
type Picture = HTMLImageElement | ImageBitmap;
const isBitmap = (p: Picture): p is ImageBitmap => typeof (p as ImageBitmap).close === 'function';
const images = new Map<SurfaceName, Picture>();
const textures = new Map<string, THREE.Texture>();
let loadedSize = 0;
let required: SurfaceName[] = [];

/** a picture as an image element (null: missing) */
const asImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** a picture decoded off the main thread, upside down; else (the browser refused the bitmap) as an image element */
const asBitmap = async (src: string): Promise<Picture | null> => {
  let blob: Blob;
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    blob = await res.blob();
  } catch {
    return null;
  }
  try {
    return await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch {
    return asImage(src);
  }
};

async function loadPictures(names: SurfaceName[], size: number) {
  const bitmaps = size > 0 && typeof createImageBitmap === 'function';
  await Promise.all(names.map(async (n) => {
    if (images.has(n)) return;
    const dir = BASE.has(n) ? '' : ONE_SIZE.has(n) ? 'terrain/' : `terrain/${size}/`;
    const src = asset(`/textures/${dir}${n}.webp`);
    // The plain wall's canvas needs an image element even when the layered materials use bitmaps.
    const picture = bitmaps && n !== 'concrete_albedo' ? await asBitmap(src) : await asImage(src);
    if (!picture) return console.warn(`surface texture ${n} unavailable, using procedural fallback`);
    images.set(n, picture);
    // (the town takes its layers without asking whether they came: one made blank then gets its picture now)
    const blank = textures.get(n);
    if (blank && !blank.image) Object.assign(blank, { image: picture, flipY: !isBitmap(picture), needsUpdate: true });
  }));
}

/** Only the old procedural lumps in buildClutter use these, including its missing-vegetation fallback. */
export const loadRockPhotos = () => loadPictures(ROCKS, loadedSize);

/**
 * One set per course build. Kept courses already own their materials. `scans`: whether the photographed grounds came (quality
 * ultra); what they stand in for is fetched only if they did not.
 */
export async function loadSurfaceTextures(course: CourseInfo, detail: number, photos: boolean, scans: Promise<boolean> | null = null) {
  const size = detail <= 1 ? 512 : 1024;
  const bitmaps = size > 0 && typeof createImageBitmap === 'function';
  if (size !== loadedSize) {
    // another size than last time: the old pictures and the textures made from them go (and the base set when it
    // is wanted in the other form)
    for (const [n, p] of images) {
      if (isBitmap(p) !== bitmaps || (!BASE.has(n) && !ONE_SIZE.has(n))) images.delete(n);
    }
    for (const t of textures.values()) t.dispose();
    textures.clear();
    loadedSize = size;
  }
  required = layersFor(course, detail, !!scans);
  await loadPictures(required, size);
  if (scans && !(await scans)) await loadPictures((required = layersFor(course, detail)), size);
  if (photos && course.style === 'touge' && !layersLoaded()) {
    // Plain terrain and walls are only needed on the fallback path. The layered road already asked for asphalt.
    await loadPictures(detail ? PLAIN : [...ASPHALT, ...PLAIN], size);
  }
}

/** a photo as an image element (the plain materials' canvases), or null when it is missing or held as a bitmap */
export function surfaceImage(name: SurfaceName): HTMLImageElement | null {
  const p = images.get(name);
  return p && !isBitmap(p) ? p : null;
}

/** a texture of a loaded picture, the right way up whatever its form */
function pictureTexture(p: Picture | undefined) {
  const t = new THREE.Texture(p);
  if (p && isBitmap(p)) t.flipY = false;
  return t;
}

/** A repeating texture made from a loaded photo, or null when it is missing. */
export function surfaceTexture(name: SurfaceName, srgb: boolean): THREE.Texture | null {
  const img = images.get(name);
  if (!img) return null;
  const t = pictureTexture(img);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** every layer the ground's materials need is there (else the scenery keeps its plain materials) */
export function layersLoaded() {
  return required.length > 0 && required.every((n) => images.has(n));
}

/**
 * A layer's texture, one per name for all materials. They outlive a course: the materials hold them in their
 * nodes, which the scenery's disposal does not walk. `_c` textures are sRGB, the rest data.
 */
export function layerTexture(name: LayerName | 'asphalt_albedo' | 'asphalt_normal' | 'asphalt_rough'): THREE.Texture {
  let t = textures.get(name);
  if (t) return t;
  const img = images.get(name);
  if (!img && required.length && !required.includes(name)) console.warn(`surface layer ${name} is used but not among the course's own (layersFor)`);
  t = pictureTexture(img);
  if (name.endsWith('_c') || name === 'asphalt_albedo' || name === 'wiremesh') t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = name === 'macro' ? 2 : name === 'desert_ground' ? 16 : 8;
  t.needsUpdate = !!img;
  textures.set(name, t);
  return t;
}
