import * as THREE from 'three';
import { Fn, If, abs, cameraPosition, float, fwidth, max, min, mix, modelWorldMatrixInverse, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec3 } from './tslNoise';
import { plainValue } from './ownRefresh';
import { asset } from '../../files';

// One original 512 × 1024 sheet (tools/blender/train_interior.py) for the fleet.
// Start with the first train file. A slow or missing sheet never holds the GLB or
// changes a live material. A train built before it arrives uses plain lit glass.
let requested = false;
export let saloonMap: THREE.Texture | undefined;

// The texture painters bind the side windows to the side panels of commuters
// (the E235 has separate door bays) and the body of a high-speed train. Roof gear, bogies and cab
// fittings have no windows, even if a dark inset happens to be in the band.
export const hasSaloonGlass = (name: string) => name === 'e_bay' || /_side(?:_|$)|^(?:e5|l0)_body$/.test(name);

export function loadSaloon() {
  if (requested || typeof globalThis.document?.createElementNS !== 'function') return;
  requested = true;
  void new THREE.TextureLoader().loadAsync(asset('/textures/train-interior.webp')).then((image) => {
    image.flipY = false;
    image.wrapS = THREE.RepeatWrapping;
    image.colorSpace = THREE.SRGBColorSpace;
    image.anisotropy = 4;
    saloonMap = image;
  }).catch(() => { /* keep plain glass even when the browser cannot create an image */ });
}

// Measure each bay in the car frame used by the Blender body scripts. Negative
// width selects seat rows in place of benches.
const pitchByLine: Record<string, number> = {
  jr209: 4.94, e231: 4.94, e233: 4.94, e235: 4.93, keikyu1000: 5.405, commuter: 4.94,
  tobu30000: 4.82, tobu50000: 4.835, tobu80000: 4.82, tobu90000: 4.82,
};
export function saloon(id: string, k: number, width: number) {
  if (id === 'e5' || id === 'l0') {
    const l0 = id === 'l0';
    const pitch = (l0 ? 0.84 : k === 2 ? 1.07 : 1.04) * 4;
    const first = (l0 ? [0.46, 6.42, -0.46] : [-3.25, 6.6, 3.9])[k];
    return new THREE.Vector4(1 / pitch, 0.125 - first / pitch, l0 ? 0.82 : 1.29, -width);
  }
  return new THREE.Vector4(1 / (pitchByLine[id] ?? 4.94), id === 'keikyu1000' ? 0 : 0.5, 1.16, width);
}

// End bulkheads truncate a view down the aisle. The leading bogie is at a
// different distance from the origin on each family, especially the maglev.
// (`commuter`: the town's private line, as tools/blender/traffic/commuter.py builds it)
export function saloonEnds(id: string, k: number, key = id) {
  const suburban = key === 'e231-kinkou';
  const [end, driving] = id === 'l0' ? [k === 1 ? 11.85 : 6.83, 2.22] :
    id === 'e5' ? [12.04, -1.05] : id === 'keikyu1000' ? [8.58, 6.64] :
    [9.56, id === 'e233' || id === 'e235' || suburban ? 7.16 : 7.94];
  // The bay adjoining the driving cab can be shorter than the others.
  // Extend the texture by the missing fraction on just that bay. Reverse
  // the correction on the last car, whose cab faces backwards.
  const lastDoor = suburban || id === 'e235' ? 6.08 : id === 'e233' ? 6.09 : id === 'e231' || id === 'commuter' ? 6.96 : 0;
  const pitch = pitchByLine[id];
  const stretch = lastDoor ? pitch / (lastDoor - pitch / 2) - 1 : 0;
  return new THREE.Vector4(k === 2 ? -driving : -end, k === 0 ? driving : end, k === 0 ? stretch : 0, k === 2 ? stretch : 0);
}

const blank = new THREE.Vector4(0, 0, 0, 3);
const full = new THREE.Vector4(-9.56, 9.56, 0, 0);
const ends = plainValue(uniform(full)).onObjectUpdate(({ object }) => object?.userData.trainWindows?.ends ?? full);
const layout = plainValue(uniform(blank)).onObjectUpdate(({ object }) => object?.userData.trainWindows?.layout ?? blank);

/** Intersect the eye ray with fittings near the glass, the far bank and the wall.
 * Perspective is evaluated independently for every car in the consist. */
export function saloonLight(pos: Vec3, toCar: Node<'mat4'>, atlas: THREE.Texture, glow: Float) {
  const camera = varying(toCar.mul(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1))).xyz).setInterpolation('flat');
  const trace = Fn(() => {
    const eye = camera.sub(pos).toVar();
    const dx = max(0.005, abs(eye.x)).toVar();
    const ray = eye.zy.negate().div(dx).toVar();
    const start = vec2(pos.z, pos.y.sub(layout.z)).toVar();
    const width = abs(layout.w).sub(0.28).toVar();
    const row = layout.w.lessThan(0).select(0.5, 0).toVar();
    const along = (z: Float) => min(z.sub(ends.x), ends.y.sub(z));
    const inside = (z: Float) => smoothstep(-0.06, 0.08, along(z));
    // Wrap across the door at both ends of the bay. Keep derivatives continuous.
    const layer = (depth: Float, offset: number) => {
      const p = start.add(ray.mul(depth)).toVar();
      const bays = p.x.mul(layout.x).toVar();
      const u = bays.add(layout.y).add(max(bays.sub(0.5), 0).mul(ends.z)).sub(max(bays.negate().sub(0.5), 0).mul(ends.w));
      const uv = vec2(u, p.y.mul(-1 / 2.2).add(1).clamp(0.025, 0.975).mul(0.25).add(offset).add(row));
      return { hit: p, colour: texture(atlas, uv).toVar() };
    };
    const wall = layer(width, 0);
    const near = layer(width.mul(0.24).toVar(), 0.25);
    const far = layer(width.mul(0.76).toVar(), 0.25);
    const top = float(2.2).sub(start.y).div(max(ray.y, 0.0001)).toVar();
    const strip = min(abs(top.sub(width.mul(0.25))), abs(top.sub(width.mul(0.75)))).toVar();
    const aa = fwidth(min(strip, 3)).mul(0.45).clamp(0.012, 0.18);
    const across = top.div(width).clamp(0, 1);
    const rail = abs(across.sub(0.5)).toVar();
    const atLight = pos.z.add(top.min(width).mul(ray.x)).toVar();
    const fluorescent = smoothstep(aa.negate(), aa, float(0.079).sub(strip)).mul(inside(atLight));
    const ceiling = vec3(0.39, 0.36, 0.31).mul(smoothstep(0.15, 0.47, rail).mul(-0.67).add(1))
      .add(vec3(1.32, 1.23, 1.08).mul(fluorescent));
    const tile = (height: Float) => smoothstep(-0.05, 0.04, height).mul(smoothstep(2.16, 2.23, height).oneMinus());
    const below = start.y.div(max(ray.y.negate(), 0.0001)).div(width).clamp(0, 1);
    const aisle = smoothstep(0.12, 0.35, abs(below.sub(0.5))).oneMinus();
    const floor = vec3(0.096, 0.081, 0.066).mul(aisle.mul(0.83).add(0.2));
    const hull = mix(floor, ceiling, smoothstep(0, 2.2, wall.hit.y));
    const farEnd = (ends.y.sub(pos.z).div(max(ray.x, 0.0001))).min(pos.z.sub(ends.x).div(max(ray.x.negate(), 0.0001))).clamp(0, 5);
    const doorX = abs(farEnd.div(width).sub(0.5));
    const doorY = start.y.add(farEnd.mul(ray.y));
    const endWindow = smoothstep(0.08, 0.132, doorX).oneMinus().mul(smoothstep(0.77, 0.83, doorY))
      .mul(smoothstep(1.63, 1.69, doorY).oneMinus());
    const partition = vec3(0.24, 0.205, 0.164).mul(endWindow.mul(-0.91).add(1)).mul(doorY.mul(0.37).add(0.42).clamp(0.2, 1));
    const back = mix(mix(hull, partition, tile(doorY)), mix(hull, wall.colour.rgb, tile(wall.hit.y)),
      inside(wall.hit.x)).toVar();
    // RGB is already premultiplied. The clear gaps leave the rest of the room visible.
    for (const p of [far, near]) {
      back.addAssign(p.colour.rgb.sub(back.mul(p.colour.a)).mul(tile(p.hit.y)).mul(inside(p.hit.x)));
    }
    // Transmission through tinted glass falls near grazing incidence. At subpixel scale
    // keep the average warmth, without dragging the adjacent panel through a coarse mip.
    const blur = smoothstep(0.07, 0.52, max(fwidth(wall.hit.x), fwidth(wall.hit.y)));
    const incidence = dx.div(max(0.005, eye.length())).toVar();
    const glass = smoothstep(0.025, 0.54, incidence).mul(0.91).add(0.09).mul(0.89);
    return mix(back, vec3(0.225, 0.202, 0.178), blur).mul(glass).mul(inside(pos.z));
  });
  return Fn(() => {
    // Only branch on the whole train's uniform. Derivatives and texture LOD
    // remain well defined at the edge between a window and the paint.
    const light = vec3(0).toVar();
    If(glow.greaterThan(0), () => { light.assign(trace().mul(glow)); });
    return light;
  })();
}
