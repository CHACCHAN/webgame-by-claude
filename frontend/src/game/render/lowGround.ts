import * as THREE from 'three';
import {
  cameraViewMatrix, cameraWorldMatrix, dot, fract, mix, normalFlat, normalWorldGeometry,
  normalize, positionView, positionWorld, smoothstep as ramp, step, texture, vec2, vec3, vec4, vertexColor,
} from 'three/tsl';
import { PLATEAU } from '../track/landforms';
import type { HeightGrid, TerrainData } from '../track/terrain';
import { lerp, noise2, rng, smoothstep } from '../util/math';
import { distantAir } from './farAir';
import { SoilMaterial } from './dielectric';
import { SKY } from './sky';
import type { Vec3, Vec4 } from './tslNoise';
import { cityWeight } from './vegetationPlanting';
import { BANK_SEAMS } from './vegetationPlantingBank';

/** The plain grid's colour also marks it for the plain batter in clearRoadbed. RGB is linear
 * (the motorway's fields can still write a crop colour), A is the share of loose gravel.
 * The grid and the clipped vertices need no UVs, even at the foot of a vertical cut. */
export function lowGroundColours(g: HeightGrid, terrain: TerrainData, near: boolean, pos: THREE.BufferAttribute, normals: Float32Array) {
  // On the motorway the separate verge ribbons own the gravel. The grid's
  // formation extends many metres past both carriageways, well into the grass.
  const lf = terrain.landform, edge = near && lf !== PLATEAU ? g.edgeDist : undefined;
  const colours = new Uint8Array(pos.count * 4);
  const c = new THREE.Color(), grass = new THREE.Color('#47602e'), forest = new THREE.Color('#2d4023');
  const soil = new THREE.Color('#544b38'), rock = new THREE.Color('#525557'), gravel = new THREE.Color('#5d605a');
  const meadow = new THREE.Color('#557333'), town = new THREE.Color('#31312f');
  const sand = new THREE.Color('#8a7d63'), seabed = new THREE.Color('#1b2a2c');
  // Most of the grid is nowhere near a town. Bound the rotated ellipses
  // (including cityWeight's 5% fringe) once, keep its exact blend inside.
  const bounds = lf.cities.map(({ x, z, rx, rz, angle }) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return { x, z, w: 1.05 * Math.hypot(rx * c, rz * s), h: 1.05 * Math.hypot(rx * s, rz * c) };
  });
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = normals[3 * i + 1];
    // One broad field for stands and clearings. The smaller patches are in the shared tile.
    const n = noise2((x + y * 0.35) / 42, (z - y * 0.6) / 42);
    const loose = edge && edge[i] < 6 ? smoothstep(3.9, -0.56, edge[i] + 1.4 * n) : 0;
    c.copy(grass).lerp(forest, smoothstep(-0.41, 0.38, n));
    if (y > lf.treeLine - 25) c.lerp(meadow, smoothstep(lf.treeLine - 25, lf.treeLine + 35, y) * 0.84);
    if (ny < 0.95) c.lerp(soil, smoothstep(0.95, 0.68, ny) * smoothstep(-0.28, 0.14, n) * 0.89);
    if (ny < 0.87) c.lerp(rock, smoothstep(0.87, 0.49, ny) * (0.90 + n * 0.19));
    if (loose) c.lerp(gravel, loose * 0.91);
    c.multiplyScalar(1 - n * 0.23);
    for (const b of bounds) {
      if (Math.abs(x - b.x) > b.w || Math.abs(z - b.z) > b.h) continue;
      c.lerp(town, cityWeight(lf, x, z) * 0.9);
      break;
    }
    if (lf.waterLevel !== null && y < lf.waterLevel + 2.5) {
      c.lerp(sand, smoothstep(lf.waterLevel + 2.5, lf.waterLevel + 0.5, y) * 0.8);
      c.lerp(seabed, smoothstep(lf.waterLevel - 0.5, lf.waterLevel - 4, y));
    }
    colours[4 * i] = Math.round(c.r * 255);
    colours[4 * i + 1] = Math.round(c.g * 255);
    colours[4 * i + 2] = Math.round(c.b * 255);
    colours[4 * i + 3] = Math.round(loose * 255);
  }
  return new THREE.BufferAttribute(colours, 4, true);
}

const SIZE = 128;
let cached: WeakRef<Uint8Array> | undefined;

/** A periodic bed of grit. R = stone and soil, G = patches of fine growth,
 * BA = the signed slope of the same relief in the two texture directions.
 * Generated in linear light without requesting any images. */
function grain() {
  const n = SIZE, size = n * n, random = rng(373);
  const at = (x: number, y: number) => (x & (n - 1)) + (y & (n - 1)) * n;
  const field = new Float32Array(size), height = new Float32Array(size);
  const pixels = new Uint8ClampedArray(4 * size);
  for (let i = 0; i < size; i++) field[i] = random() - 0.5;
  const patch = (x: number, y: number, step: number) => {
    const x0 = x & -step, y0 = y & -step;
    const u = smoothstep(0, step, x - x0), v = smoothstep(0, step, y - y0);
    return lerp(lerp(field[at(x0, y0)], field[at(x0 + step, y0)], u),
      lerp(field[at(x0, y0 + step)], field[at(x0 + step, y0 + step)], u), v);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x, y), grit = field[i], clod = patch(x + 3, y, 4);
    const cover = patch(x, y + 9, 16) + patch(x, y, 8) * 0.56 + clod * 0.36;
    // Packed soil between broken clods. A narrow dark rim keeps the
    // brighter faces of the chips from reading as isolated white noise.
    const lump = clod + grit * 0.45;
    const rim = Math.max(0, 1 - Math.abs(lump - 0.18) * 10);
    const stone = smoothstep(0.20, 0.36, lump) * 0.32 - rim * 0.35;
    height[i] = clod + cover * 0.38 + grit * 0.43 + stone;
    pixels[4 * i] = 125 + grit * 118 + clod * 76 + stone * 167;
    pixels[4 * i + 1] = 127 + cover * 152;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = 4 * at(x, y);
    pixels[i + 2] = 127.5 + (height[at(x - 1, y)] - height[at(x + 1, y)]) * 135;
    pixels[i + 3] = 127.5 + (height[at(x, y - 1)] - height[at(x, y + 1)]) * 135;
  }
  return new Uint8Array(pixels.buffer);
}

/** One tile per course, shared by the two grids. Cache just its bytes for independent disposal. */
export function lowGround(motorway = false) {
  const pixels = cached?.deref() ?? grain();
  cached = new WeakRef(pixels);
  const map = new THREE.DataTexture(pixels, SIZE, SIZE);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 2;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const material = (far: boolean) => {
    const mat = new SoilMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    mat.map = map;
    mat.userData.lowGround = true;
    // Keep the sky from drowning out dry grass in the low morning sun.
    // Night and rain retain the standard specular response.
    mat.specularIntensityNode = SKY.isSun.mul(-0.68).add(1);
    const P = positionWorld;
    // The brighter turf is for daylight. Keep the old low ground's mean
    // diffuse return under lamps, with more light left on exposed stone.
    const shade = motorway ? 0.68 : mix(0.92, 0.58, ramp(0.64, 0.89, normalWorldGeometry.y));
    const scale = mix(shade, 1, SKY.isSun).mul(0.59 * (motorway ? 0.72 : 1));
    let sample: Vec4, relief: Vec3, normal = normalWorldGeometry as Vec3;
    if (far || motorway) {
      sample = texture(map, P.xz.div(far ? 67 : 3.22)) as unknown as Vec4;
      relief = vec3(sample.b.sub(0.5), 0, sample.a.sub(0.5));
    } else {
      // Two projections. On a bank keep the top and the stronger side. Fade
      // the side out at a tie so the texture never flips across a hillside.
      // clearRoadbed drops just the bottom Y of a cut, with the grid normals
      // unchanged. Use both sides and some face lighting on those returns.
      const face = cameraWorldMatrix.mul(vec4(normalFlat, 0)).xyz.toVar();
      const wall = step(0.32, face.y.abs()).oneMinus();
      const bank = ramp(0.36, 0.96, face.y.abs().oneMinus());
      const axis = mix(normal, face, bank);
      const slope = axis.x.mul(axis.x).sub(axis.z.mul(axis.z));
      const across = wall.max(step(0, slope));
      const side = mix(ramp(0.015, 0.66, slope.abs()), face.x.mul(face.x), wall);
      // Project the original derivatives too. A quad straddling a change
      // of axis must not pick a mip from two unrelated coordinates.
      const mainUV = (p: Vec3) => mix(p.xz.div(3.22), p.xy.div(4.3), wall);
      const sideUV = (p: Vec3) => vec2(mix(p.x, p.z, across), p.y).div(4.3);
      const dx = P.dFdx().toVar(), dy = P.dFdy().toVar();
      const a = texture(map, mainUV(P)).grad(mainUV(dx), mainUV(dy)) as unknown as Vec4;
      const b = texture(map, sideUV(P)).grad(sideUV(dx), sideUV(dy)) as unknown as Vec4;
      sample = mix(a, b, side);
      // The signed slopes live in the same two axes as each projection.
      const da = a.ba.sub(0.5), db = b.ba.sub(0.5);
      relief = mix(mix(vec3(da.x, 0, da.y), vec3(da, 0), wall),
        mix(vec3(db, 0), vec3(0, db.y, db.x), across), side);
      normal = normalize(mix(normal, face, bank.mul(0.55))) as Vec3;
    }
    const coarse = sample.g.sub(0.5);
    if (far) {
      mat.colorNode = vec3(coarse.mul(0.43).add(1).mul(scale));
    } else {
      const grit = sample.r.sub(0.5);
      const bank = ramp(0.09, 0.41, normal.y.oneMinus());
      const stone = vertexColor().a.max(bank);
      const tint = mix(vec3(0.18, 0.92, 0.22), vec3(0.64, 0.71, 0.74), stone);
      const light = grit.mul(stone.mul(0.37).add(0.79)).add(1);
      let color = vec3(light).add(tint.mul(coarse)).max(0.1).mul(scale);
      if (!motorway) {
        // The same intersecting beds as the layered banks. Break their edges
        // with the local grain, so short turf collects in the soil pockets.
        const [a, b] = BANK_SEAMS.map(v => fract(dot(P, vec3(...v))).sub(0.5).abs());
        const pocket = ramp(0.26, 0.72, a.add(b).add(coarse.mul(0.80)).add(grit.mul(0.22)));
        const rock = mix(vec3(1.04, 1.08, 1.23), vec3(0.46, 0.79, 0.39), pocket);
        // Once the grain has mip-filtered away the unbroken seams would repeat.
        const close = ramp(28, 93, positionView.z.negate()).oneMinus();
        color = color.mul(mix(vec3(1), rock, bank.mul(vertexColor().a.oneMinus()).mul(close)));
      }
      mat.colorNode = color;
      mat.normalNode = cameraViewMatrix.mul(vec4(normal.add(relief.mul(0.38)), 0)).xyz.normalize();
    }
    if (far) distantAir(mat);
    return mat as unknown as THREE.MeshStandardMaterial;
  };
  return { near: material(false), far: material(true) };
}
