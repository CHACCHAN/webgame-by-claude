import * as THREE from 'three';
import { If, dot, float, log2, max, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { KIRIFURI_F1, KIRIFURI_TOWN } from '../track/kirifuriTown';
import { airLight, throughAir } from './atmosphere';
import { roomGlow } from './lakesideTown';
import type { FieldLamp } from './lampField';
import { prop, type PropModel } from './props';
import type { Float, Vec3 } from './tslNoise';

/**
 * The lake only sees the hotels from the front. Project each real model orthographically onto
 * its lake face at load time. The back of a balcony is dark, its railing occludes the curtains,
 * each hotel has its own sign, and the room IDs are the ones that light the full geometry.
 * The four tiles (day A and B, night A and B) occupy 128 K texels including their empty margins.
 * No other camera, render target, download or per-frame update.
 */
const W = 256, H = 128, SCALE = 4;
const FACADES = [KIRIFURI_TOWN.hotel, KIRIFURI_F1.hotel];
type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>;

/** Project only the four exposed fixtures beside the lake. The radius combines the bowl
 * itself and the unresolved waves. A wider highlight has a lower peak. The visible ripple
 * pattern comes from the exact same normals and clock that distort the hotel windows. */
export function reflectedLamps(lamps: readonly FieldLamp[], start: Vec3, ray: Vec3, width: Float, shore: Float) {
  const light = vec3(0).toVar();
  for (const { position, color } of lamps) {
    const delta = vec3(position.x, position.y, position.z).sub(start).toVar();
    const d = dot(delta, ray).toVar();
    const miss = delta.sub(ray.mul(d));
    const r2 = width.mul(d).mul(0.55).pow2().add(0.12).toVar();
    const lobe = float(1).sub(dot(miss, miss).div(r2.mul(8))).max(0).pow4();
    const visible = smoothstep(1, 4, d).mul(smoothstep(14, 0, d.sub(shore)));
    // At grazing angles a cut-off street light is dimmer than it is from directly below.
    const cutoff = smoothstep(0, 0.25, ray.y).mul(0.96).add(0.04);
    light.addAssign(vec3(color.r, color.g, color.b).mul(lobe.mul(cutoff).mul(visible).mul(1.55).div(r2)));
  }
  return light;
}

function pixels(image: unknown): Pixels | null {
  if (!(image instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap))) return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  canvas.width = image.width;
  canvas.height = image.height;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function sample(image: Pixels, u: number, v: number, rgba: Uint8Array, at: number, mask: boolean) {
  const x = Math.max(0, Math.min(image.width - 1, Math.floor(u * image.width)));
  const y = Math.max(0, Math.min(image.height - 1, Math.floor(v * image.height)));
  const j = (x + image.width * y) * 4;
  // Approximate linear light in the mip chain. The last byte is always data.
  for (let c = 0; c < 3; c++) rgba[at + c] = Math.round(image.data[j + c] ** 2 / 255);
  rgba[at + 3] = mask ? image.data[j + 3] : 255;
}

export function bakeLakeFaces(model: PropModel, day: Pixels, night: Pixels) {
  const rgba = new Uint8Array(W * H * 4 * 4);
  const depth = new Float32Array(W * H * 2).fill(-Infinity);
  for (const { geometry, sign } of model.pieces) {
    const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const index = geometry.index!.array;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const ax = W / 2 + p.getX(a) * SCALE, ay = p.getY(a) * SCALE;
      const bx = W / 2 + p.getX(b) * SCALE, by = p.getY(b) * SCALE;
      const cx = W / 2 + p.getX(c) * SCALE, cy = p.getY(c) * SCALE;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-5) continue;
      const xmin = Math.max(0, Math.floor(Math.min(ax, bx, cx))), xmax = Math.min(W, Math.ceil(Math.max(ax, bx, cx)));
      const ymin = Math.max(0, Math.floor(Math.min(ay, by, cy))), ymax = Math.min(H, Math.ceil(Math.max(ay, by, cy)));
      for (let y = ymin; y < ymax; y++) for (let x = xmin; x < xmax; x++) {
        const du = x + 0.5 - ax, dv = y + 0.5 - ay;
        const kb = (du * (cy - ay) - dv * (cx - ax)) / area;
        const kc = ((bx - ax) * dv - (by - ay) * du) / area;
        const ka = 1 - kb - kc;
        if (Math.min(ka, kb, kc) < -1e-6) continue;
        const z = ka * p.getZ(a) + kb * p.getZ(b) + kc * p.getZ(c);
        const u = ka * uv.getX(a) + kb * uv.getX(b) + kc * uv.getX(c);
        const v = ka * uv.getY(a) + kb * uv.getY(b) + kc * uv.getY(c);
        for (let site = 0; site < 2; site++) {
          if (sign !== undefined && sign !== site) continue;
          const i = x + W * (y + site * H);
          if (depth[i] >= z) continue;
          depth[i] = z;
          sample(day, u, v, rgba, 4 * i, false);
          sample(night, u, v, rgba, 4 * (i + 2 * W * H), true);
        }
      }
    }
  }
  return rgba;
}

const cache = new WeakMap<PropModel, THREE.DataTexture>();
export function hotelFaces() {
  const model = prop('townHotel');
  if (!model || typeof document === 'undefined') return null;
  const found = cache.get(model);
  if (found) return found;
  const m = model.pieces[0].material;
  if (!m.map || !m.emissiveMap) return null;
  const day = pixels(m.map.image), night = pixels(m.emissiveMap.image);
  if (!day || !night) return null;
  const map = new THREE.DataTexture(bakeLakeFaces(model, day, night), W, H * 4);
  map.name = 'hotel-lake-faces';
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  cache.set(model, map);
  return map;
}

/** Trace the same wave-tilted ray as the hills. The buildings rise over the nearest shore.
 * Use explicit mip levels: the neighbouring pixel's wave can be looking at another hotel. */
export function reflectHotels(map: THREE.DataTexture, start: Vec3, ray: Vec3, width: Float, ground: Vec3, shore: Float, behind: Vec3) {
  const result = vec3(behind).toVar();
  for (const [i, hotel] of FACADES.entries()) {
    const c = Math.cos(hotel.yaw), s = Math.sin(hotel.yaw);
    const front = vec2(s, c);
    const at = start.xz.sub(vec2(hotel.x, hotel.z));
    const facing = dot(ray.xz, front).negate();
    const d = dot(at, front).sub(6).div(max(facing, 0.001)).toVar();
    const x = dot(at.add(ray.xz.mul(d)), vec2(c, -s));
    const y = start.y.sub(hotel.y).add(ray.y.mul(d));
    const inFront = facing.greaterThan(0.05).and(d.greaterThan(0)).and(d.lessThan(shore.mul(1.2).add(12)));
    If(inFront.and(x.abs().lessThan(28)).and(y.greaterThan(0)).and(y.lessThan(31)), () => {
      const uv = vec2(x.mul(SCALE / W).add(0.5), y.mul(SCALE / (4 * H)).add(i / 4));
      const lod = log2(max(1, width.mul(d).mul(SCALE * 0.29))).clamp(0, 4);
      const base = texture(map, uv).level(lod).toVar();
      const cell = texture(map, uv.add(vec2(0, 0.5))).level(lod).toVar();
      const glow = roomGlow(cell, float(i * 97 / 255), smoothstep(1.7, 3.8, lod));
      const transmitted = throughAir(d, start.y.add(ray.y.mul(d).mul(0.5)));
      const light = base.rgb.mul(ground).mul(3.4).add(glow);
      const image = mix(airLight(ray).mul(base.a), light, transmitted);
      result.assign(result.mul(base.a.oneMinus()).add(image));
    });
  }
  return result;
}
