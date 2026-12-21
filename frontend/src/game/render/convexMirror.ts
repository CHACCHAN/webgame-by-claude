import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, abs, atan, cameraPosition, cos, dot, float, fwidth, instanceIndex, log2, materialColor, materialEmissive, materialRoughness, max, mix, normalize, positionGeometry, positionWorld, reflect, sin, smoothstep, texture, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { reflectedVehicle } from './vehicleShade';
import { SKY } from './sky';
import type { Vec4 } from './tslNoise';
import type { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { SHOULDER } from '../track/roadGeometry';
import type { ShadeCaster } from './farShade';
import type { BarrierSurvey } from './barrierReflection';
import type { FieldLamp } from './lampField';

interface Spot { s: number; lateral: number; position: THREE.Vector3; yaw: number }
type Road = Pick<Track, 'pointAt' | 'widthAt' | 'length' | 'headingAt'>;
export interface MirrorScene {
  trees: readonly ShadeCaster[];
  barriers: BarrierSurvey;
  lamps: readonly FieldLamp[];
}

// Horizontal angle measured from across the road towards the exit, vertical sine.
// Each mirror owns one horizontal band. The sky is transparent to the existing PMREM.
const W = 160, H = 80, AZ = 2.8, LEFT = -0.7, UP = 0.50, SPAN = 1.4;
const STRIDE = W * H;
type Point = THREE.Vector3 | THREE.Vector4;
type Edge = { a: Point; b: Point; albedo: number };

// An angular depth buffer shared by the bands during construction only.
class Panorama {
  private depth = new Float32Array(STRIDE);
  private base = 0;

  constructor(readonly data: Uint8Array) {}

  start(tile: number) {
    this.base = tile * STRIDE;
    this.depth.fill(Infinity);
  }

  // R neutral stone, G foliage, B existing lamp spill, A inverse range (0 at 96 m or further).
  put(x: number, y: number, d: number, stone: number, green: number, lamp: number) {
    const i = y * W + x;
    if (d >= this.depth[i]) return;
    this.depth[i] = d;
    const j = (this.base + i) * 4, a = this.data;
    a[j] = stone;
    a[j + 1] = green;
    a[j + 2] = lamp;
    a[j + 3] = Math.max(0, Math.round(255 * (1 - d / 96)));
  }
}

function row(y: number, d: number) {
  return H * (UP - y / Math.sqrt(y * y + d * d)) / SPAN;
}

function column(dx: number, dz: number, f: THREE.Vector4) {
  const angle = Math.atan2(dx * f.x + dz * f.y, (dx * f.y - dz * f.x) * f.z);
  return (angle - LEFT) * (W / AZ);
}

function crowns(p: Panorama, trees: readonly ShadeCaster[], center: THREE.Vector3, f: THREE.Vector4) {
  for (const tree of trees) {
    const dx = tree.x - center.x, dz = tree.z - center.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 140 * 140 || d2 < 1 || tree.r <= 0) continue;
    const d = Math.sqrt(d2), half = Math.min(0.6, 1.25 * tree.r / d) * (W / AZ);
    const mid = column(dx, dz, f);
    if (mid + half < 0 || mid - half > W) continue;
    const top = tree.top - center.y;
    const bottom = Math.min(H, Math.round(row(top - tree.r * 5, d)));
    for (let x = Math.max(0, Math.floor(mid - half)); x < Math.min(W, mid + half); x++) {
      const t = Math.abs((x + 0.5 - mid) / half);
      if (t >= 1) continue;
      const y0 = Math.max(0, Math.round(row(top - t * t * tree.r * 2.2, d)));
      for (let y = y0; y < bottom; y++) p.put(x, y, d, 3 + d * 0.08, 13 + 16 * (1 - t), 0);
    }
  }
}

function hillside(p: Panorama, terrain: Pick<TerrainData, 'heightAt'>, eye: THREE.Vector3, x: number, dx: number, dz: number) {
  let bottom = H;
  for (let d = 3; d < 700 && bottom; d += Math.max(2, d * 0.16)) {
    const y = terrain.heightAt(eye.x + dx * d, eye.z + dz * d) - eye.y;
    const top = Math.max(0, Math.round(row(y, d)));
    if (top >= bottom) continue;
    const haze = Math.min(d * 0.09, 42);
    for (let j = top; j < bottom; j++) p.put(x, j, d, 13 + haze, 23, 0);
    bottom = top;
  }
}

// Only test each shoulder or barrier chord in the columns it crosses.
function edgeBins(track: Road, s: number, eye: THREE.Vector3, f: THREE.Vector4, survey: BarrierSurvey) {
  const bins: Edge[][] = Array.from({ length: W }, () => []);
  const add = (a: Point, b: Point, albedo: number) => {
    const u = column(a.x - eye.x, a.z - eye.z, f), v = column(b.x - eye.x, b.z - eye.z, f);
    const e = { a, b, albedo };
    const seam = Math.abs(u - v) > Math.PI * W / AZ;
    const start = seam ? 0 : Math.max(0, Math.floor(Math.min(u, v)));
    const end = seam ? W : Math.min(W, Math.ceil(Math.max(u, v)));
    for (let x = start; x < end; x++) bins[x].push(e);
  };
  for (const sign of [-1, 1]) {
    let a: THREE.Vector3 | undefined;
    for (let at = Math.max(0, s - 42); at < Math.min(track.length, s + 100); at += 2) {
      const b = track.pointAt(at, sign * (track.widthAt(at) / 2 + SHOULDER));
      if (a) add(a, b, 0);
      a = b;
    }
  }
  for (const panel of survey.panels) {
    if (!panel.axis.w && panel.centre.distanceToSquared(eye) < 90 * 90) add(panel.a, panel.b, panel.albedo * Math.PI);
  }
  return bins;
}

interface Crossing { d: number; y: number; slope: number; spill: number }
function roadside(p: Panorama, edges: Edge[], hits: Crossing[], lamps: readonly FieldLamp[], eye: THREE.Vector3, x: number, dx: number, dz: number) {
  hits.length = 0;
  for (const { a, b, albedo } of edges) {
    const ax = a.x - eye.x, az = a.z - eye.z, bx = b.x - eye.x, bz = b.z - eye.z;
    const u = dx * az - dz * ax, v = dx * bz - dz * bx;
    if ((u < 0) === (v < 0)) continue;
    const t = u / (u - v);
    const d = (ax + (bx - ax) * t) * dx + (az + (bz - az) * t) * dz;
    if (d <= 0.3) continue;
    const y = a.y + (b.y - a.y) * t - eye.y;
    let spill = 0;
    for (const lamp of lamps) {
      const lx = lamp.position.x - eye.x - dx * d, lz = lamp.position.z - eye.z - dz * d;
      const ly = lamp.position.y - eye.y - y;
      if (ly > 0) spill = Math.max(spill, ly * ly / (lx * lx + lz * lz + ly * ly));
    }
    if (albedo) {
      const height = (a as THREE.Vector4).w * (1 - t) + (b as THREE.Vector4).w * t;
      const start = row(y + height, d), end = row(y, d);
      for (let j = Math.max(0, Math.floor(start)); j < Math.min(H, Math.ceil(end)); j++) {
        p.put(x, j, d, albedo * 235, 0, albedo * spill * 185);
      }
    } else hits.push({ d, y: row(y, d), slope: y / d, spill });
  }
  // The returning leg can cross the same bearing twice. Shade each stretch from shoulder to shoulder.
  hits.sort((a, b) => a.d - b.d);
  for (let k = 1; k < hits.length; k += 2) {
    const a = hits[k - 1], b = hits[k];
    if (b.slope <= a.slope) continue; // edge-on or seen from below
    const high = Math.round(b.y), low = Math.round(a.y);
    for (let j = Math.max(0, high); j < Math.min(H, low); j++) {
      // Projected depth is reciprocal in ray slope. The texture stores the sine
      // of elevation, which bends strongly near the foot of the mirror.
      const v = UP - (j + 0.5) * SPAN / H;
      const slope = v / Math.sqrt(1 - v * v);
      const t = (a.slope - slope) / (a.slope - b.slope);
      const d = a.d * b.d / (b.d - (b.d - a.d) * t);
      const edge = Math.max(0, 1 - Math.min(j - high, low - 1 - j) / 2);
      const spill = j - high < low - 1 - j ? b.spill : a.spill;
      p.put(x, j, d, 14 + 43 * edge, 0, spill * (16 + 43 * edge));
    }
  }
}

/** Low-frequency angular silhouettes around the actual mirror centres.
 * Vehicles are drawn in the shader. The static bands contain no screen captures or time-of-day bakes. */
export function bendAtlas(track: Road, terrain: Pick<TerrainData, 'heightAt'>, spots: readonly Spot[], scene: MirrorScene) {
  const data = new Uint8Array(4 * STRIDE * spots.length);
  const p = new Panorama(data), frames: THREE.Vector4[] = [], centres: THREE.Vector3[] = [], hits: Crossing[] = [];
  for (const [tile, spot] of spots.entries()) {
    p.start(tile);
    const { s, position, yaw } = spot, h = track.headingAt(s);
    const eye = position.clone().add(new THREE.Vector3(0.2 * Math.sin(yaw), 3.14, 0.2 * Math.cos(yaw)));
    const f = new THREE.Vector4(Math.sin(h), Math.cos(h), Math.sign(spot.lateral), tile);
    frames.push(f);
    centres.push(eye);
    crowns(p, scene.trees, eye, f);
    const bins = edgeBins(track, s, eye, f, scene.barriers);
    const lamps = scene.lamps.filter((l) => l.position.distanceToSquared(eye) < 80 * 80);
    for (let x = 0; x < W; x++) {
      const az = LEFT + (x + 0.5) * AZ / W, u = Math.sin(az), v = Math.cos(az) * f.z;
      const dx = f.x * u + f.y * v, dz = f.y * u - f.x * v;
      hillside(p, terrain, eye, x, dx, dz);
      roadside(p, bins[x], hits, lamps, eye, x, dx, dz);
    }
  }
  return { data, frames, centres, width: W, height: spots.length * H };
}

// Three manual reductions. Even the last level has ten rows per mirror. No
// capture or mip generation pass, no sample reaches a neighbouring band.
function reflectionMap(atlas: ReturnType<typeof bendAtlas>) {
  let { data, width, height } = atlas;
  const map = new THREE.DataTexture(data, width, height);
  const levels = [{ data, width, height }];
  for (let k = 0; k < 3; k++) {
    const next = new Uint8Array(data.length / 4);
    const stride = width * 4;
    let j = 0;
    for (let y = 0; y < height; y += 2) for (let x = 0; x < stride; x += 8) {
      let i = y * stride + x;
      for (let c = 0; c < 4; c++, i++) next[j++] = (data[i] + data[i + 4] + data[i + stride] + data[i + stride + 4] + 2) >> 2;
    }
    width /= 2;
    height /= 2;
    data = next;
    levels.push({ data, width, height });
  }
  map.name = 'bend-reflections';
  map.mipmaps = levels;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Keep the prop's one material, ORM, frame and real specular highlights.
 * The stored landscape has no time of day. Read it through the existing sky
 * and weather, leaving the sky and a veil over the lane to the real PMREM. */
export function mirrorMaterial(source: THREE.MeshStandardMaterial, atlas: ReturnType<typeof bendAtlas>) {
  const mat = new MeshStandardNodeMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat, source);
  const map = reflectionMap(atlas);
  const rows = uniformArray(atlas.frames);
  const centres = uniformArray(atlas.centres);
  const projection = varying(Fn(() => {
    // The tilted 370 mm spherical cap in props/curve_mirror.py. Test vertices
    // in the uninstanced model so the rim, hood and rear shell keep their PBR.
    const p = positionGeometry.sub(vec3(0, 3.14, 0.2));
    const c = Math.cos(Math.PI / 30), s = Math.sin(Math.PI / 30);
    const y = p.y.mul(c).add(p.z.mul(s));
    const z = p.z.mul(c).sub(p.y.mul(s));
    const r2 = p.x.mul(p.x).add(y.mul(y));
    const radius = (0.37 ** 2 + 0.024 ** 2) / 0.048;
    const dz = z.add(radius - 0.024);
    const error = abs(r2.add(dz.mul(dz)).sub(radius * radius));
    const toEye = cameraPosition.sub(positionWorld).toVar();
    const hit = vec4(0).toVar();
    If(r2.lessThan(0.371 ** 2).and(error.lessThan(0.004)), () => {
      const frame = rows.element(instanceIndex) as unknown as Vec4;
      const eye = normalize(toEye);
      // In the road's frame, +x looks towards the exit. Use wider optics than
      // the shallow model shell, aimed across the bend and down at its verge.
      const local = vec3(dot(eye.xz, frame.xy), eye.y, dot(eye.xz, vec2(frame.y, frame.x.negate())).mul(frame.z));
      const n = normalize(vec3(p.x.mul(frame.z).negate(), y.sub(0.20), 1.44));
      const ray = reflect(local.negate(), n);
      const u = atan(ray.x, ray.z).sub(LEFT).div(AZ);
      const v = float(UP).sub(ray.y).div(SPAN);
      const edge = max(abs(u.sub(0.5)), abs(v.sub(0.5)));
      hit.assign(vec4(
        u.clamp(0.05, 0.95), v.clamp(0.06, 0.94).add(frame.w).div(atlas.frames.length),
        smoothstep(0.34, 0.45, edge).oneMinus(), smoothstep(-0.04, 0.18, y.negate()),
      ));
    });
    return hit;
  })());
  const impression = Fn(() => {
    const uv = projection.xy;
    const footprint = max(fwidth(uv.x).mul(W), fwidth(uv.y).mul(atlas.height));
    const level = log2(footprint.max(1)).add(0.42).min(3);
    const texel = texture(map, uv).level(level);
    const seen = projection.z.mul(smoothstep(3, 6, footprint).oneMinus());
    const haze = SKY.overcast.mul(0.28).oneMinus();
    const earth = vec3(texel.r).add(texel.g.mul(vec3(0.40, 0.76, 0.34)));
    const daylight = SKY.ground.mul(0.54).mul(earth);
    const warm = vec3(0.25, 0.115, 0.042).mul(texel.b).mul(SKY.isSun.oneMinus());
    const amount = seen.mul(haze);
    const solid = texel.r.add(texel.g).mul(14).saturate().mul(0.91);
    const colour = daylight.add(warm).toVar();
    const coverage = solid.toVar();
    If(seen.greaterThan(0.03), () => {
      const f = rows.element(instanceIndex) as unknown as Vec4;
      const az = uv.x.mul(AZ).add(LEFT);
      const y = float(UP).sub(uv.y.mul(atlas.frames.length).sub(f.w).mul(SPAN));
      const horizontal = f.xy.mul(sin(az)).add(vec2(f.y, f.x.negate()).mul(cos(az)).mul(f.z));
      const reach = texel.a.oneMinus().mul(96);
      const d = vec3(horizontal.x, y.div(y.mul(y).oneMinus().max(0.04).sqrt()), horizontal.y).mul(reach);
      const spread = footprint.mul(AZ / W).mul(0.85);
      const body = reflectedVehicle(centres.element(instanceIndex), d, spread, SKY.ground, warm);
      colour.assign(mix(colour, body.rgb, body.a));
      coverage.assign(max(coverage, body.a));
    });
    return vec4(colour.mul(amount), coverage.mul(amount));
  })();
  // The lower part of the mirror reflects the road at the verge.
  mat.roughnessNode = max(materialRoughness, projection.w.mul(SKY.overcast.mul(0.09).add(0.24)));
  mat.colorNode = materialColor.rgb.mul(impression.a.oneMinus());
  mat.emissiveNode = materialEmissive.add(impression.rgb).add(SKY.ground.mul(projection.w.mul(0.025)));
  return Object.assign(mat, { bendMap: map }); // gpuBytes and disposeWorld
}
