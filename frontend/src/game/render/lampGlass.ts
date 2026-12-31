import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, cameraViewMatrix, clamp, dot, float, fract, fwidth, materialEmissive, max, mix, normalView, positionViewDirection, pow, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import { asset } from '../../files';
import { plainValue } from './ownRefresh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What burns behind a vehicle's lenses.
 *
 * A lamp is a bulb or a row of light-emitting diodes in a bowl behind ribbed glass. Lit, it is not a disc of one colour: the glass
 * right before the bulb burns out, the ribs between carry its image as thin bright lines, and what is left of the lens is a deep, dark red.
 * Everything at one level came out salmon pink, for the picture's tone curve takes the colour out of whatever is bright. So:
 *  - `redGlow`: a picture of the lens' light (`tools/blender/cars/lens_glow.py`) says how much comes through where. The dim parts
 *    keep less than their share and stay red, the bright ones more, and burn towards orange (all three of a camera's colours fill
 *    up there, not red alone).
 *  - most of the light goes along the vehicle: from the side a lens is a third as bright.
 *    Diodes are red themselves and none of them is a bulb's white-hot wire: `led` keeps such a lamp red (an SU7's band was amber).
 *  - `whiteGlow` for the headlamps: whoever stands in the beam looks into the bulb, from beside it the bowl is lit glass with
 *    dark ribs.
 * One node each for all lenses; what a lamp is switched to is its material's `emissiveIntensity` as before (`CarVisual`).
 */

/** live, for a probe */
export const LENS = { level: 0.9, curve: 1.5, orange: 0.18, aside: 0.35, bowl: 5.5, knee: 0.8, beam: 40, led: 0.38 };

const facing = (): N => clamp(dot(normalView as N, positionViewDirection), 0, 1);

/** red light of the strength `c`: deep red up to white's level, from there on towards orange */
export const burning = (c: N): N => vec3(c, c.mul(0.006).add(max(c.sub(0.7), 0).mul(LENS.orange)), c.mul(0.002).add(max(c.sub(2.5), 0).mul(0.02)));

/** … of red diodes: hardly over white's level however strong they are, then a little paler, never orange */
export const diodes = (c: N): N => vec3(c, c.mul(0.012).add(max(c.sub(1.5), 0).mul(0.05)), c.mul(0.01).add(max(c.sub(1.5), 0).mul(0.03)));

/** `light`: what the lens' texture lets through of its lamp (its colour's red is how bright it is); `led`: of diodes, not of a bulb */
export const redGlow = (light: N = materialEmissive, led = false): N =>
  Fn(() => {
    const x: N = max(light.r, 0).mul(mix(float(LENS.aside), 1, facing().pow(2))).toVar();
    const c: N = pow(max(x, 1e-4), LENS.curve).mul(LENS.level).toVar();
    return led ? diodes(c.sqrt().mul(LENS.led).toVar()) : burning(c);
  })() as N;

const ahead = new WeakMap<THREE.Object3D, THREE.Vector3>();
const NOWHERE = new THREE.Vector3(0, 1, 0);
/** the way the lamp shines (world): its mesh's own +Z, as our models have it (and their parts, whatever scale they carry) */
const beamWay: N = plainValue(uniform(new THREE.Vector3(0, 0, 1)) as N).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
  if (!object) return NOWHERE;
  let way = ahead.get(object);
  if (!way) ahead.set(object, (way = new THREE.Vector3()));
  const e = object.matrixWorld.elements;
  return way.set(e[8], e[9], e[10]).normalize();
});

const whiteGlow = (): N =>
  Fn(() => {
    const e: N = (materialEmissive as N).toVar(), x: N = max(e.r, 0).toVar();
    const way: N = (cameraViewMatrix as N).mul(vec4(beamWay, 0)).xyz.normalize();
    const into: N = pow(clamp(dot(way, positionViewDirection), 0, 1), 24).mul(LENS.beam);
    // (from the side too the bowl's bright ribs burn out, all to about one level; what is dark between them stays dark)
    return e.mul(x.mul(LENS.bowl).div(x.mul(x).add(LENS.knee)).add(into));
  })() as N;

/**
 * … a train's tail lamp seen from near: rows of diodes behind a red cover, each a hot point in a dimmer field. The lens' uv counts diodes
 * (`TrainModel.fitLamps`: one every `DIODE_PITCH`); where a pixel holds more than about one of them it is their even light.
 */
export const DIODE_PITCH = 0.018;
const diodeRows = (): N =>
  Fn(() => {
    const at: N = uv().toVar(), pixel: N = max(fwidth(at.x), fwidth(at.y));
    const points: N = smoothstep(0.55, 0.08, fract(at).sub(0.5).length()).mul(2.3).add(0.25);
    return redGlow(undefined, true).mul(mix(points, 1, smoothstep(0.25, 0.7, pixel)));
  })() as N;

let red: N = null, redLed: N = null, redRows: N = null, white: N = null;

/** a tail lamp's lens: dark red glass, smooth outside (the street mirrors in it), what burns behind it as above */
export function tailLens(led = false, rows = false): THREE.MeshStandardMaterial {
  const mat = new MeshStandardNodeMaterial({ color: '#4a0505', emissive: '#ff1a10', emissiveIntensity: 1.2, roughness: 0.07 });
  mat.emissiveNode = rows ? (redRows ??= diodeRows()) : led ? (redLed ??= redGlow(undefined, true)) : (red ??= redGlow());
  return mat as unknown as THREE.MeshStandardMaterial;
}

/** a headlamp's bowl and bulb behind their cover */
export function headLens(): THREE.MeshStandardMaterial {
  const mat = new MeshStandardNodeMaterial({ color: '#dfe6ee', emissive: '#fff4e0', emissiveIntensity: 0, roughness: 0.1, metalness: 0.4 });
  mat.emissiveNode = white ??= whiteGlow();
  return mat as unknown as THREE.MeshStandardMaterial;
}

/** vehicles whose lit tail lenses are painted (`tools/blender/cars/lens_glow.py`): the bulb's image in every rib and pillow */
export const GLOWING: ReadonlySet<string> = new Set(['r34', 'hayate', 's15', 'shiden', 'supra', 'raijin', 'cybertruck', 'ninjah2', 'nsr250r', 'hayabusa']);

export async function lensGlow(id: string): Promise<THREE.Texture | null> {
  if (!GLOWING.has(id)) return null;
  const loader = new THREE.ImageBitmapLoader();
  loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const bitmap = await loader.loadAsync(asset(`/textures/lamps/${id}.webp`)).catch(() => null);
  if (!bitmap) return null;
  const t = new THREE.Texture(bitmap);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** What burns behind the tail lenses, on the template's own material (whose textures go when the model goes, `vehicleCache.ts`). */
export function lightLenses(scene: THREE.Object3D, glow: THREE.Texture | null) {
  scene.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (mat?.name === 'taillight' && mat.map) mat.emissiveMap = glow ?? ownGlow(mat.map);
  });
}

const twins = new WeakMap<THREE.Texture, THREE.Texture>();
/**
 * The lens' own colour as its light, where nothing is painted for it. A texture of its own, never the same twice: three.js lets
 * two slots with one texture share a binding, and its shader's key does not tell such a lens from one with two.
 */
export function ownGlow(map: THREE.Texture) {
  let twin = twins.get(map);
  if (!twin) {
    twin = map.clone();
    twin.needsUpdate = true;
    twins.set(map, twin);
  }
  return twin;
}
