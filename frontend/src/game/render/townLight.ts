import * as THREE from 'three';
import { StorageTexture, type NodeBuilder } from 'three/webgpu';
import { If, cameraPosition, float, max, mix, normalWorld, positionWorld, reflect, renderGroup, roughness, smoothstep, step, texture, uniform, vec3, wgslFn } from 'three/tsl';
import { groundHeight } from './cityLight';
import { gpuRoom } from './gpuRoom';
import type { LightAtlas } from './lightAtlas';
import { waterProbing, whileProbing } from './reflectionProbe';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * How light travels through the free mode's town, as every lit material reads it (quality ultra on WebGPU). The city's
 * light workers say per tile what arrives at each place from everywhere (`city/transport.ts`: 2 m cells at eight heights,
 * colour and side of the light, how much of the sky is open) and which shop fronts and signs a place sees (as upright
 * rectangles, each with its real shape); `city/TownLight.ts` puts it here. Then a pavement before a shop has the edge
 * of its light, a wall is lit by the sign opposite, whoever walks by has a bright side and a dark one, a lane by day is
 * blue from the sky and warm from the sunlit wall over it, and what mirrors at a flat angle mirrors the lit fronts.
 *
 * One texture of 32-bit words, read word by word (`textureLoad`: a material's sixteen samplers are all in use), 1024²:
 *  - rows 0 … 511: the light. The town goes round every 512 m; level k lies at ((k & 3) · 256, (k >> 2) · 256).
 *  - rows 512 … 1023, columns 0 … 511: per cell 2 × 2 texels, the rectangles that light it by themselves.
 *  - columns 512 … 1023: from row 512 the rectangles (16 tiles of 1024, a texel each: `packRect`; room for twice as many), from row 576 a table of how a
 *    rough surface smears a straight-edged light (`LTC`, 64 × 64, eight half floats a texel) and beside it, from column
 *    640, who stands about (`city/Bystanders.ts`: 32 × 32 cells of two texels).
 * What is far from the eye, high up or under the ground has the old light (`cityLight.ts`): `townShare` says how much of
 * each. Where it is 0 (a course, another quality) nothing else of this is read.
 */
export const TOWN_LIGHT = { size: 1024, lists: 512, rects: 512, table: 576, stand: 640 };

/** live numbers (a probe can change them) */
export const townLight = {
  /** 0: as if it were not there */
  on: 0,
  /** x, z of the eye, how far from it the light is whole, and where it ends (m) */
  frame: new THREE.Vector4(0, 0, 150, 185),
  /** how much of the light of each tile is there, by its place in the texture (column by column: tile x & 3) */
  tiles: new THREE.Matrix4().multiplyScalar(0),
  /** the light in the cells, what the rectangles give a surface, and their image on rough ground */
  fill: 1,
  near: 1,
  streak: 1.8,
  /** how many of the rectangles a place sees are worked out, the strongest first: the picture, and what the cars mirror */
  most: { picture: 16, mirror: 4 },
  /** a rectangle that gives a face less than this (r + g + b of its light) is left out: by day more of them than by night (`TownLight.dress`) */
  least: 0.012,
  /**
   * What the camera's white balance makes of the light in a street by night (r, g, b; by day 1). Shops, signs and lamps together
   * are light of about 2900 K; seen as it is every road and wall was brown (green over red 0.75 in the dark of the
   * picture, where photographs of the same avenue have 0.9 to 1.2: a camera takes most of that out). What shines keeps its colour.
   */
  white: new THREE.Vector3(1, 1, 1),
};
/** ... by night */
export const BY_NIGHT = new THREE.Vector3(0.86, 1.03, 1.22);
let mirror = false;
whileProbing((on) => (mirror = on));
/** the hemisphere light's own light: it is part of the sky the workers know, so it is taken off where their light is */
let hemi: THREE.HemisphereLight | null = null;

let data: StorageTexture | null = null, atlasOf: LightAtlas | null = null;
/** whether the shaders of this renderer read it (`waterProbing`: quality ultra on WebGPU) */
export const townReading = () => waterProbing() && gpuRoom.textures >= 24;
export function townTexture(): StorageTexture {
  if (!data) {
    const t = (data = new StorageTexture(TOWN_LIGHT.size, TOWN_LIGHT.size));
    (t.format = THREE.RGBAIntegerFormat), (t.type = THREE.UnsignedIntType);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.name = 'town-light';
  }
  return data;
}
/** `LightRig` hands over its hemisphere light and the light texture that knows the ground's height */
export function townLightFrom(light: THREE.HemisphereLight, atlas: LightAtlas) {
  (hemi = light), (atlasOf = atlas);
}

const value = (read: () => number): N => (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(read);
const _sky = new THREE.Color(), _ground = new THREE.Color();
let shared: { least: N; on: N; frame: N; tiles: N; gain: N; white: N; sky: N; ground: N } | null = null;
const _gain = new THREE.Vector4();
const u = () =>
  (shared ??= {
    on: value(() => townLight.on),
    least: value(() => townLight.least),
    frame: (uniform(townLight.frame) as N).setGroup(renderGroup),
    tiles: (uniform(townLight.tiles) as N).setGroup(renderGroup),
    gain: (uniform(_gain) as N).setGroup(renderGroup).onRenderUpdate(() => _gain.set(townLight.fill, townLight.near, townLight.streak, mirror ? townLight.most.mirror : townLight.most.picture)),
    white: (uniform(townLight.white) as N).setGroup(renderGroup),
    sky: (uniform(_sky) as N).setGroup(renderGroup).onRenderUpdate(() => (hemi ? _sky.copy(hemi.color).multiplyScalar(hemi.intensity) : _sky)),
    ground: (uniform(_ground) as N).setGroup(renderGroup).onRenderUpdate(() => (hemi ? _ground.copy(hemi.groundColor).multiplyScalar(hemi.intensity) : _ground)),
  });

/** how much of a place's light is the workers': none where nothing is known, far off, on the tall houses' upper floors, in a tunnel */
const shareOf = wgslFn(/* wgsl */ `
fn townShareOf(P: vec3<f32>, over: f32, on: f32, frame: vec4<f32>, tiles: mat4x4<f32>) -> f32 {
  let d = length(P.xz - frame.xy);
  if (on < 0.5 || d >= frame.w) { return 0.0; }
  // (a place beside a tile that is not there yet would be blended with what stands in its stead)
  let a = vec2<i32>(floor((P.xz - 1.0) / 128.0)) & vec2<i32>(3);
  let b = vec2<i32>(floor((P.xz + 1.0) / 128.0)) & vec2<i32>(3);
  let there = min(min(tiles[a.x][a.y], tiles[b.x][b.y]), min(tiles[a.x][b.y], tiles[b.x][a.y]));
  return there * (1.0 - smoothstep(frame.z, frame.w, d)) * smoothstep(-3.0, -1.5, over) * (1.0 - smoothstep(34.0, 52.0, over));
}`);

const lightOf = wgslFn(/* wgsl */ `
fn townLightOf(T: texture_2d<u32>, P: vec3<f32>, N: vec3<f32>, R: vec3<f32>, V: vec3<f32>, over: f32, rough: f32, streak: f32, floor_: f32, gain: vec4<f32>, least: f32) -> mat4x4<f32> {
  // ---- what arrives in the cells round a place a little before the surface
  let at = (P.xz + N.xz * 1.4) * 0.5 - 0.5;
  let i = vec2<i32>(floor(at));
  let f = at - floor(at);
  let up = clamp(log2(max(1.0, (over + 0.3 * N.y - 0.3) * 0.5 + 1.0)) / 0.6, 0.0, 6.999);
  let k = i32(up);
  let g = up - f32(k);
  var m = vec3<f32>(0.0);
  var x = vec3<f32>(0.0);
  var y = vec3<f32>(0.0);
  var z = vec3<f32>(0.0);
  var open = 0.0;
  for (var e = 0; e < 8; e++) {
    let a = e & 1;
    let b = (e >> 1) & 1;
    let c = e >> 2;
    let w = select(1.0 - f.x, f.x, a == 1) * select(1.0 - f.y, f.y, b == 1) * select(1.0 - g, g, c == 1);
    // (a floor asks the lowest level only)
    if (w < 0.004) { continue; }
    let l = k + c;
    let t = textureLoad(T, vec2<i32>(((i.x + a) & 255) + (l & 3) * 256, ((i.y + b) & 255) + (l >> 2) * 256), 0);
    let mean = w * exp2(f32(t.x >> 27u) - 24.0) * vec3<f32>(f32(t.x & 511u), f32((t.x >> 9u) & 511u), f32((t.x >> 18u) & 511u));
    m += mean;
    x += mean * townSigned(t.y);
    y += mean * townSigned(t.z);
    z += mean * townSigned(t.w);
    open += w * f32((t.y >> 30u) | ((t.z >> 30u) << 2u) | ((t.w >> 30u) << 4u)) / 63.0;
  }
  let lean = sqrt(x * x + y * y + z * z) + 1e-9;
  let r = min(vec3<f32>(0.98), lean / max(m, vec3<f32>(1e-9)));
  let p = 1.0 + 2.0 * r;
  let even = (1.0 - r) / (1.0 + r);
  var light = m * (even + (1.0 - even) * (p + 1.0) * pow(clamp(0.5 + 0.5 * (x * N.x + y * N.y + z * N.z) / lean, vec3<f32>(0.0), vec3<f32>(1.0)), p)) * 3.14159265 * gain.x;
  var mirrored = vec3<f32>(0.0);
  if (rough < 0.99) { mirrored = m * (even + (1.0 - even) * (p + 1.0) * pow(clamp(0.5 + 0.5 * (x * R.x + y * R.y + z * R.z) / lean, vec3<f32>(0.0), vec3<f32>(1.0)), p)) * gain.x; }

  // ---- the shop fronts and signs it sees, each by its shape
  var image = vec3<f32>(0.0);
  let cell = vec2<i32>(floor(P.xz * 0.5));
  let inner = fract(P.xz * 0.5);
  let home = vec2<i32>((cell.x & 255) * 2, 512 + (cell.y & 255) * 2);
  let tile = vec2<i32>(floor(P.xz / 128.0));
  let slot = ((tile.y & 3) * 4 + (tile.x & 3)) * 2048;
  let q = P - vec3<f32>(f32(tile.x) * 128.0, 0.0, f32(tile.y) * 128.0);
  var words = textureLoad(T, home, 0);
  // (nothing shines on most places of the town)
  let most = select(0, i32(gain.w), words.x != 0u);
  // (how the surface smears what it mirrors: a table by roughness and the angle it is looked at)
  var smear = mat3x3<f32>();
  var strength = 0.0;
  let nv = clamp(dot(N, V), 0.0, 1.0);
  // (looked at from above a rough floor shows none of it)
  let lying = streak * (1.0 - smoothstep(0.35, 0.5, nv));
  if (lying > 0.0 && most > 4) {
    let s = vec2<f32>(rough, sqrt(1.0 - nv)) * 63.0;
    let si = min(vec2<i32>(s), vec2<i32>(62));
    let sf = s - vec2<f32>(si);
    var t1 = vec4<f32>(0.0);
    var t2 = vec4<f32>(0.0);
    for (var e = 0; e < 4; e++) {
      let w = select(1.0 - sf.x, sf.x, (e & 1) == 1) * select(1.0 - sf.y, sf.y, e > 1);
      let t = textureLoad(T, vec2<i32>(512 + si.x + (e & 1), 576 + si.y + (e >> 1)), 0);
      t1 += w * vec4<f32>(unpack2x16float(t.x), unpack2x16float(t.y));
      t2 += w * vec4<f32>(unpack2x16float(t.z), unpack2x16float(t.w));
    }
    let side = normalize(V - N * dot(V, N) + vec3<f32>(1e-4, 0.0, 0.0));
    let turned = cross(N, side);
    smear = mat3x3<f32>(vec3<f32>(t1.x, 0.0, t1.y), vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(t1.z, 0.0, t1.w)) * transpose(mat3x3<f32>(side, turned, N));
    strength = lying * (0.04 * t2.x + 0.96 * t2.y);
  }
  // (who stands about: eight at most, each an upright round. No array of them: one that is asked by number lies in the card's
  // memory, and alone cost every pixel of the town more than all the rectangles)
  var about = vec4<u32>(0u);
  var more = vec4<u32>(0u);
  let place = vec2<i32>(floor(P.xz * 0.25));
  let origin = vec2<f32>(place) * 4.0 - 8.0 - P.xz;
  if (floor_ > 0.0 && most > 4) {
    about = textureLoad(T, vec2<i32>(640 + (place.x & 31) * 2, 576 + (place.y & 31)), 0);
    if (about.w != 0u) { more = textureLoad(T, vec2<i32>(641 + (place.x & 31) * 2, 576 + (place.y & 31)), 0); }
  }
  let small = least * select(1.0, 0.3, strength > 0.0);
  for (var e = 0; e < most; e++) {
    if (e > 0 && (e & 3) == 0) { words = textureLoad(T, home + vec2<i32>((e >> 2) & 1, e >> 3), 0); }
    let word = words.x;
    words = words.yzwx;
    if (word == 0u) { break; }
    let sees = mix(mix(f32((word >> 16u) & 15u), f32((word >> 20u) & 15u), inner.x), mix(f32((word >> 24u) & 15u), f32(word >> 28u), inner.x), inner.y) / 15.0;
    if (sees < 0.004) { continue; }
    let row = slot + i32(word & 0xffffu) - 1;
    let r = textureLoad(T, vec2<i32>(512 + (row & 511), 512 + (row >> 9)), 0);
    let to = q - vec3<f32>(f32(r.x & 65535u) / 341.0 - 32.0, f32(r.y & 16383u) * 0.02 - 20.0, f32(r.x >> 16u) / 341.0 - 32.0);
    let turn = f32((r.y >> 14u) & 4095u) * (3.14159265 / 2048.0);
    let way = vec2<f32>(cos(turn), sin(turn));
    let before = dot(to.xz, way);
    let range = f32(r.y >> 26u) * 0.25;
    let off = dot(to, to);
    let far = off / (range * range);
    if (before <= 0.02 || far >= 1.0) { continue; }
    let whole = 1.0 - far * far;
    let size = unpack2x16float(r.w);
    let along = vec3<f32>(-way.y * size.x, 0.0, way.x * size.x);
    let colour = exp2(f32(r.z >> 27u) - 24.0) * vec3<f32>(f32(r.z & 511u), f32((r.z >> 9u) & 511u), f32((r.z >> 18u) & 511u));
    // (all of it behind the face; or too little to be seen: at most its size as one looks at it from here)
    if (abs(dot(N, along)) + abs(N.y) * size.y <= dot(N, to)) { continue; }
    // (it goes out softly; a floor that shows fronts as streaks sees weaker ones too)
    let clear = sees * whole * whole * (colour.x + colour.y + colour.z) * 4.0 * size.x * size.y * before / (off * sqrt(off) * small) - 1.0;
    if (clear <= 0.0) { continue; }
    let high = vec3<f32>(0.0, size.y, 0.0);
    let c0 = -along - high - to;
    let c1 = along - high - to;
    let c2 = along + high - to;
    let c3 = high - along - to;
    // (what a body hides of it: as wide as it looks from here on the rectangle's face, up to where the head comes)
    var free = 1.0;
    let beside = dot(to.xz, vec2<f32>(-way.y, way.x));
    var who = about;
    var next = more;
    for (var b = 0; b < 8; b++) {
      let w = who.x;
      if (w == 0u) { break; }
      who = vec4<u32>(who.yzw, next.x);
      next = vec4<u32>(next.yzw, 0u);
      // (x and z from here, how high, how wide)
      let o = vec4<f32>(origin + vec2<f32>(f32(w & 1023u), f32((w >> 10u) & 1023u)) * (20.0 / 1023.0), f32((w >> 20u) & 63u) * 0.1, f32(w >> 26u) * 0.03);
      let ahead = -dot(o.xy, way);
      if (ahead <= 0.0 || ahead >= before) { continue; }
      let s = before / max(ahead, 0.04);
      let at_ = beside + dot(o.xy, vec2<f32>(-way.y, way.x)) * s;
      let wide = max(0.0, min(at_ + o.w * s, size.x) - max(at_ - o.w * s, -size.x)) / (2.0 * size.x);
      let tall = clamp((o.z * s + to.y + size.y) / (2.0 * size.y), 0.0, 1.0);
      free *= 1.0 - wide * tall * floor_ * (1.0 - smoothstep(3.0, 5.0, length(o.xy)));
    }
    // (a parked car can stand where a lit sign stands before a shop: against the sign's own face it would blaze, with the sign's
    // width as a dark band between the two sides. Nothing but a floor is lit from so near)
    let much = min(1.0, clear) * mix(smoothstep(0.0, 0.7, before), 1.0, max(floor_, step(0.6, N.y))) * free * sees * whole * whole * colour;
    let straight = townFace(c0, c1, c2, c3);
    // (either way round: it faces us)
    let round = sign(dot(straight, -to));
    let n = straight * round;
    let l = length(n);
    light += much * (3.14159265 * gain.y * max(0.0, (l * l + dot(n, N)) / (l + 1.0)));
    if (strength > 0.0 && e < 8) {
      let s = townFace(smear * c0, smear * c1, smear * c2, smear * c3);
      let ls = length(s);
      image += much * (strength * max(0.0, (ls * ls + s.z * round) / (ls + 1.0)));
    }
  }
  return mat4x4<f32>(vec4<f32>(light, open), vec4<f32>(mirrored, 0.0), vec4<f32>(image, 0.0), vec4<f32>(0.0));
}
fn townSigned(w: u32) -> vec3<f32> {
  return vec3<f32>(f32(w & 1023u), f32((w >> 10u) & 1023u), f32((w >> 20u) & 1023u)) / 511.5 - 1.0;
}
// (Heitz et al., "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines")
fn townEdge(a: vec3<f32>, b: vec3<f32>) -> vec3<f32> {
  let x = dot(a, b);
  let y = abs(x);
  let v = (0.8543985 + (0.4965155 + 0.0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y);
  return cross(a, b) * select(0.5 * inverseSqrt(max(1.0 - x * x, 1e-7)) - v, v, x > 0.0);
}
fn townFace(a: vec3<f32>, b: vec3<f32>, c: vec3<f32>, d: vec3<f32>) -> vec3<f32> {
  let p = normalize(a);
  let q = normalize(b);
  let r = normalize(c);
  let s = normalize(d);
  return townEdge(p, q) + townEdge(q, r) + townEdge(r, s) + townEdge(s, p);
}`);

const here = (P: N): { over: N; share: N } => {
  const { on, frame, tiles } = u(), over: N = P.y.sub(groundHeight(P)).toVar();
  return { over, share: (shareOf as N)(P, over, on, frame, tiles).toVar() };
};
/** how much of the light at a place is this file's: the rest is `cityLight.ts`'s */
export const townShare = (P: N): N => (townReading() ? here(P).share : float(0));

const DONE = Symbol('town light');
/**
 * Puts it into a material (`LampFieldNode`, for every lit one). It is laid in when all light from around is known: what
 * the reflection map and the hemisphere light give goes in the same measure as this comes. `ground`: a floor, which
 * shows the lit fronts as broad streaks (`LTC`).
 */
export function lightFromTown(builder: NodeBuilder, ground: boolean) {
  if (!townReading() || !atlasOf) return;
  const context = builder.context as unknown as { irradiance: N; iblIrradiance: N; radiance: N; lightingModel: { indirect(b: NodeBuilder): void; [DONE]?: boolean; dfg?: N }; reflectedLight: { indirectSpecular: N } };
  const model = context.lightingModel, own = ((builder.material as { envNode?: { type?: string } | null }).envNode?.type ?? '') === 'CarSurroundingsNode';
  if (model[DONE]) return;
  model[DONE] = true;
  const before = model.indirect;
  // (asked for before the `If` that uses them)
  // (a matt material has no roughness of its own)
  const { isMeshStandardNodeMaterial: glossy } = builder.material as { isMeshStandardNodeMaterial?: boolean };
  const P: N = positionWorld, n: N = (normalWorld as N).toVar(), V: N = (cameraPosition as N).sub(P).normalize().toVar(), rough: N = glossy ? (max(roughness as N, 0.04).toVar() as N) : float(1);
  model.indirect = function (b: NodeBuilder) {
    const { gain, least, frame, white, sky, ground: below } = u(), { over, share } = here(P);
    const image: N = vec3(0).toVar();
    If(share.greaterThan(0.002), () => {
      const R: N = mix(reflect(V.negate(), n), n, rough.mul(rough).mul(rough).mul(rough)).normalize().toVar();
      // (whoever stands on the street, seen from near by)
      const stood: N = float(1).sub(smoothstep(36, 46, P.xz.sub(frame.xy).length())).mul(step(over.abs(), 1.5));
      const all: N = (lightOf as N)(texture(townTexture()), P, n, R, V, over, rough, ground ? step(0.6, n.y).mul(gain.z) : float(0), ground ? stood.mul(step(0.6, n.y)) : float(0), gain, least).toVar(), light: N = all.element(0).toVar(), mirrored: N = all.element(1).toVar(), left: N = float(1).sub(share).toVar();
      context.iblIrradiance.mulAssign(left);
      context.irradiance.assign(max(context.irradiance.sub(mix(below, sky, n.y.mul(0.5).add(0.5)).mul(share)), vec3(0)).add(light.xyz.mul(white).mul(share)));
      if (!own && glossy) {
        // (what it mirrors: the open sky over the houses, under their edge the light in the street)
        const edge: N = float(1).sub(light.w), soft: N = rough.mul(0.5).add(0.12), clear: N = smoothstep(edge.sub(soft), edge.add(soft), R.y);
        context.radiance.assign(mix(context.radiance, mix(mirrored.xyz.mul(white), context.radiance, clear), share));
      }
      image.assign(all.element(2).xyz.mul(share));
    });
    before.call(this, b);
    if (ground) context.reflectedLight.indirectSpecular.addAssign(image);
  };
}

/** what a rough surface makes of a straight-edged light (Heitz et al. 2016), as three.js has it: 64 × 64 texels of four words */
export async function smearTable(): Promise<Uint32Array> {
  const { RectAreaLightTexturesLib: lib } = await import('three/examples/jsm/lights/RectAreaLightTexturesLib.js');
  lib.init();
  const { LTC_HALF_1: a, LTC_HALF_2: b } = lib as unknown as Record<string, THREE.DataTexture>, one = a.image.data as unknown as Uint16Array, two = b.image.data as unknown as Uint16Array, out = new Uint32Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) for (let e = 0; e < 2; e++) {
    out[4 * i + e] = (one[4 * i + 2 * e] | (one[4 * i + 2 * e + 1] << 16)) >>> 0;
    out[4 * i + 2 + e] = (two[4 * i + 2 * e] | (two[4 * i + 2 * e + 1] << 16)) >>> 0;
  }
  return out;
}
