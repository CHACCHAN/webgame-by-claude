import * as THREE from 'three';
import { SHOULDER } from '../track/roadGeometry';
import { RIDGE } from '../track/landforms';
import type { TerrainData } from '../track/terrain';
import type { Track } from '../track/Track';
import { clamp, lerp, noise2, rng, smoothstep } from '../util/math';
import type { ForestOptions, PlantLook, PlantModel, Planted } from './vegetation';
import { cityWeight, rootingPoint, vergeGrowth } from './vegetationPlanting';

/**
 * The grass a driver passes at arm's length (quality ultra, `VegetationQuality.blades`): the verge between the asphalt
 * and the first bushes, in blades instead of a photograph of the ground. A mountain road's edge is never a ruled line:
 * weeds stand in the seam of the asphalt and over the lip of the gutter, turf thins out over the gravel where cars
 * pull over and is thick where nobody does.
 *
 * It is one more species of the undergrowth's kind in a `Forest` of its own (`vegetation.ts`: the instances picked by
 * distance and frustum, wind, wet, the light through a leaf, its shade on the ground at its roots), made here instead of
 * in Blender because a blade is five triangles: no cards, nothing cut out of a texture. Its texture holds colours only,
 * a column per kind of blade with the root at v = 0.
 *
 * Two patches: `TURF` (a round one, short blades with a few long ones, seed heads and broad-leaved weeds) and `SEAM`
 * (80 cm long and a hand wide, laid along an edge). Each has three levels: the blades in five triangles, in three, and
 * every fourth of them in one, so much wider that the patch covers as much and a blade stays about a pixel wide.
 *
 * `VergeStrip`s come from the roadside's own ground strips (`Roadside.strips`): the verge there lies over the coarse
 * terrain, so a root has to be put on the strip's own triangles.
 */
export interface VergeStrip {
  side: number;
  /** on top of a retaining wall, or beside the road */
  wall: boolean;
  /** the road's samples it goes along, and how many points it has across */
  rows: readonly number[];
  cols: number;
  /** metres beyond the barrier line, and the places, row by row */
  out: Float32Array;
  at: Float32Array;
  /** a wall's own face, and how many tufts a square metre of it bears at its best: nothing but those is sown there (`sowFaces`) */
  face?: number;
}

const TURF = 0, SEAM = 1;
/** how far from its middle a round patch has roots (m, at scale 1) */
const TURF_RADIUS = 0.33;

export const BLADE_LOOK: PlantLook = { tint: [0.98, 1, 0.9], translucency: 1.05, wind: 0.75 };

/** the forest's options for it: where a level ends, and how many patches each may hold */
export const BLADE_FOREST: ForestOptions = {
  // (the second level, 500 triangles a patch, was the biggest item of a whole picture up to 26 m: half of them from 20 m on)
  ranges: [9, 20, 64],
  shadows: 0,
  undergrowth: true,
  impostors: false,
  capacity: [2200, 5800, 15000, 1],
  strides: [1.5, 3, 6, 8],
  single: [false, false, true, false],
  // (one lit pass: a second one costs the main thread five draws and saves the GPU next to nothing here)
  prepass: false,
};

/**
 * The same for the motorway's verges (`sowBanks`): never nearer to a driver than the hard shoulder is wide, so the
 * turf alone and its two lower levels only, two draws in all.
 */
export const MOTORWAY_GRASS: ForestOptions = { ...BLADE_FOREST, ranges: [0, 13, 60], capacity: [1, 2400, 9000, 1], strides: [8, 3, 7, 8] };

// ------------------------------------------------------------------------------------------------ the blades

/** columns of the colour texture: greens, yellowing blades, straw, a seed head, broad leaves (linear, at half height) */
const HUES: [number, number, number, number][] = [
  [0.07, 0.112, 0.026, 1], [0.082, 0.126, 0.03, 1], [0.094, 0.138, 0.034, 1], [0.06, 0.1, 0.03, 1], [0.105, 0.147, 0.043, 1], [0.076, 0.118, 0.036, 1],
  [0.135, 0.16, 0.046, 1], [0.155, 0.166, 0.05, 1], [0.175, 0.166, 0.062, 0.9],
  [0.27, 0.215, 0.105, 0.55], [0.225, 0.172, 0.082, 0.5], [0.13, 0.092, 0.05, 0.35],
  [0.185, 0.142, 0.092, 0.3],
  [0.072, 0.122, 0.036, 1], [0.084, 0.133, 0.04, 1], [0.104, 0.14, 0.044, 1],
];
const COLS = HUES.length, ACROSS = 8, ALONG = 32;

function bladeTextures() {
  const w = COLS * ACROSS, colour = new Uint8Array(w * ALONG * 4), normal = new Uint8Array(w * ALONG * 4);
  const srgb = (v: number) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1));
  for (let j = 0; j < ALONG; j++) {
    const t = (j + 0.5) / ALONG;
    for (let i = 0; i < w; i++) {
      const c = Math.floor(i / ACROSS), u = ((i % ACROSS) + 0.5) / ACROSS - 0.5, hue = HUES[c];
      // pale at the sheath, full colour at half height, the tip a little dried; the midrib catches the light
      const k = lerp(0.72, 1, smoothstep(0, 0.35, t)) * (1 + 0.16 * smoothstep(0.55, 1, t)) * (1 + (c >= 13 ? 0.22 : 0.1) * smoothstep(0.2, 0.02, Math.abs(u)));
      const dry = (c < 9 ? 0.3 : 0) * smoothstep(0.72, 1, t) + (c < 9 ? 0.34 : 0) * smoothstep(0.16, 0, t);
      const o = (j * w + i) * 4;
      colour[o] = srgb(lerp(hue[0], 0.2, dry) * k);
      colour[o + 1] = srgb(lerp(hue[1], 0.18, dry) * k);
      colour[o + 2] = srgb(lerp(hue[2], 0.08, dry) * k);
      colour[o + 3] = 255;
      // a blade is a shallow gutter: its two halves face apart
      const a = -u * 1.5;
      normal[o] = Math.round((Math.sin(a) * 0.5 + 0.5) * 255);
      normal[o + 1] = 128;
      normal[o + 2] = Math.round((Math.cos(a) * 0.5 + 0.5) * 255);
      normal[o + 3] = Math.round(hue[3] * 255);
    }
  }
  const texture = (data: Uint8Array, space: THREE.ColorSpace, name: string) => {
    const t = new THREE.DataTexture(data, w, ALONG, THREE.RGBAFormat);
    t.colorSpace = space;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.name = name;
    t.needsUpdate = true;
    return t;
  };
  return { leaf: texture(colour, THREE.SRGBColorSpace, 'blade-colour'), leafN: texture(normal, THREE.NoColorSpace, 'blade-normal') };
}

interface Blade {
  x: number;
  z: number;
  /** which way it leans, how far out its tip is, how high it stands at its highest (m) */
  dir: number;
  reach: number;
  h: number;
  /** 0: straight up … 1.5: the tip hangs */
  droop: number;
  w: number;
  hue: number;
  phase: number;
  /** a thin stalk carrying a head of seeds, or a broad leaf */
  kind: 'blade' | 'stalk' | 'leaf';
}

const pick = (r: () => number, from: number, to: number) => from + Math.floor(r() * (to - from));

/** which column a blade takes its colour from: `dry` 0 … 1 of them are straw */
const hueOf = (r: () => number, dry: number) => (r() < dry ? pick(r, 9, 12) : r() < 0.26 ? pick(r, 6, 9) : pick(r, 0, 6));

function turf(seed: number): Blade[] {
  const r = rng(seed), blades: Blade[] = [];
  const add = (x: number, z: number, b: Partial<Blade>) => {
    const h = b.h ?? 0.1;
    blades.push({ x, z, dir: r() * 6.283, reach: h * (0.25 + 0.65 * r()), h, droop: 0.5 + r() * 0.9, w: 0.0038 + 0.003 * r(), hue: hueOf(r, 0.13), phase: (x * 0.9 + z * 0.6 + 2 + r() * 0.12) % 1, kind: 'blade', ...b });
  };
  // shoots stand in small groups, the groups in a disc that thins out towards its rim
  for (let g = 0; g < 42; g++) {
    const a = r() * 6.283, d = TURF_RADIUS * r() ** 0.6, gx = Math.cos(a) * d, gz = Math.sin(a) * d;
    const tall = r() < 0.2 ? 1.8 : 1, n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const h = (0.06 + 0.08 * r()) * tall * (1.15 - d);
      add(gx + (r() - 0.5) * 0.035, gz + (r() - 0.5) * 0.035, { h, w: 0.0036 + 0.0028 * r() * tall });
    }
  }
  // a few stalks with their heads (メヒシバ, スズメノカタビラ)
  for (let k = 0; k < 5; k++) {
    const a = r() * 6.283, d = 0.24 * Math.sqrt(r()), h = 0.2 + 0.14 * r();
    add(Math.cos(a) * d, Math.sin(a) * d, { h, reach: h * (0.2 + 0.4 * r()), droop: 0.35 + 0.4 * r(), w: 0.0034, hue: 12, kind: 'stalk' });
  }
  // low broad-leaved weeds between them, their leaves nearly on the ground (オオバコ)
  for (let g = 0; g < 2; g++) {
    const a = r() * 6.283, d = 0.1 + 0.18 * r(), n = 6 + Math.floor(r() * 3), turn = r() * 6;
    for (let k = 0; k < n; k++) {
      const len = 0.05 + 0.045 * r();
      add(Math.cos(a) * d, Math.sin(a) * d, { dir: turn + (k / n) * 6.283 + (r() - 0.5) * 0.5, h: 0.018 + 0.03 * r(), reach: len, droop: 0.9 + 0.5 * r(), w: len * (0.32 + 0.12 * r()), hue: pick(r, 13, 16), kind: 'leaf' });
    }
  }
  return blades;
}

function seam(seed: number): Blade[] {
  const r = rng(seed), blades: Blade[] = [];
  // tufts one after the other along z, uneven in size, leaning out over both edges
  for (let z = -0.4; z < 0.4; z += 0.025 + 0.05 * r()) {
    const x = (r() - 0.5) * 0.05, size = 0.45 + 0.8 * r() ** 1.6, n = 5 + Math.floor(6 * size);
    if (r() < 0.16) {
      const leaves = 5 + Math.floor(r() * 3), turn = r() * 6;
      for (let k = 0; k < leaves; k++) {
        const len = 0.035 + 0.04 * r();
        blades.push({ x, z, dir: turn + (k / leaves) * 6.283, reach: len, h: 0.012 + 0.03 * r(), droop: 1 + 0.4 * r(), w: len * 0.4, hue: pick(r, 13, 16), phase: r(), kind: 'leaf' });
      }
      continue;
    }
    for (let k = 0; k < n; k++) {
      const h = (0.055 + 0.085 * r()) * size;
      blades.push({
        x: x + (r() - 0.5) * 0.03, z: z + (r() - 0.5) * 0.045, dir: r() * 6.283, reach: h * (0.45 + 0.85 * r()), h, droop: 0.7 + r() * 0.8,
        w: 0.0038 + 0.0028 * r(), hue: hueOf(r, 0.2), phase: (z + 1 + r() * 0.12) % 1, kind: 'blade',
      });
    }
    if (r() < 0.12) {
      const h = 0.16 + 0.1 * r();
      blades.push({ x, z, dir: r() * 6.283, reach: h * 0.5, h, droop: 0.6, w: 0.0034, hue: 12, phase: z + 1, kind: 'stalk' });
    }
  }
  return blades;
}

/**
 * The blades as triangles: `cuts` = where along a blade it has a pair of vertices (its tip is one more), `wide` = how
 * much wider than it grows, `deep` = the light left at its foot (little in the turf, half beside bare ground).
 */
function bladeGeometry(blades: Blade[], cuts: number[], wide: number, deep: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], veg: number[] = [], idx: number[] = [];
  const at = new THREE.Vector3(), up = new THREE.Vector3(), across = new THREE.Vector3(), n = new THREE.Vector3();
  const vertex = (b: Blade, t: number, side: number, half: number) => {
    pos.push(at.x + across.x * side * half, at.y, at.z + across.z * side * half);
    nor.push(n.x, n.y, n.z);
    uv.push((b.hue + 0.5 + side * 0.42) / COLS, 0.02 + 0.96 * t);
    // shaded at the foot of the turf; how far the wind takes it; its flutter; when
    veg.push(
      255 * (b.kind === 'leaf' ? 0.85 : lerp(deep, 1, smoothstep(-0.01, 0.1, at.y))), 255 * clamp(t * t * b.h * 2, 0, 1), 255 * clamp(t * b.h * 1.6, 0, 0.5), 255 * (b.phase % 1),
    );
    return pos.length / 3 - 1;
  };
  for (const b of blades) {
    const sin = Math.sin(b.dir), cos = Math.cos(b.dir);
    across.set(cos, 0, -sin);
    // the arc rises to `h` at its highest, wherever along it that is
    const peak = b.droop > 1 ? (1 + b.droop) ** 2 / (4 * b.droop) : 1;
    const curve = (t: number) => {
      at.set(b.x + sin * b.reach * t ** 1.5, (b.h * t * (1 + b.droop - b.droop * t)) / peak, b.z + cos * b.reach * t ** 1.5);
      // its face looks up and back: across the way it grows, half turned to the sky (soft light, as turf has it)
      up.set((sin * b.reach * 1.5 * Math.sqrt(t + 0.02)), (b.h * (1 + b.droop - 2 * b.droop * t)) / peak, cos * b.reach * 1.5 * Math.sqrt(t + 0.02));
      n.crossVectors(up, across).normalize();
      if (n.y < 0) n.negate();
      n.y += 0.55;
      n.normalize();
    };
    const w = (b.w * wide) / 2;
    const leaf = b.kind === 'leaf', stalk = b.kind === 'stalk';
    const width = (t: number) => (leaf ? w * Math.sin(Math.PI * Math.min(0.97, 0.12 + 0.8 * t)) : stalk ? w : w * Math.min(1, (1 - t) * 1.9) * (0.7 + 0.3 * Math.min(1, t * 5)));
    let last: [number, number] | null = null;
    for (const t of cuts) {
      curve(t);
      const half = width(t), now: [number, number] = [vertex(b, t, -1, half), vertex(b, t, 1, half)];
      if (last) idx.push(last[0], last[1], now[0], last[1], now[1], now[0]);
      last = now;
    }
    curve(1);
    if (!stalk) {
      const tip = vertex(b, 1, 0, 0);
      idx.push(last![0], last![1], tip);
      continue;
    }
    // the head: a long lozenge that goes on where the stalk ends
    const foot = vertex(b, 1, 0, 0), len = 0.045 + 0.02 * (b.phase % 1), half = 0.0042 * Math.max(1, wide * 0.7);
    idx.push(last![0], last![1], foot);
    const dir = up.normalize().multiplyScalar(len);
    at.addScaledVector(dir, 0.4);
    const l = vertex(b, 0.8, -1, half), rr = vertex(b, 0.8, 1, half);
    at.addScaledVector(dir, 0.6);
    const top = vertex(b, 1, 0, 0);
    idx.push(foot, rr, l, l, rr, top);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('veg', new THREE.BufferAttribute(Uint8Array.from(veg, (v) => Math.round(clamp(v, 0, 255))), 4, true));
  g.setIndex(idx);
  return g;
}

/** every `step`-th blade, the stalks and broad leaves of the patch left out where they are no longer told apart */
const thinned = (blades: Blade[], step: number) => blades.filter((b) => b.kind === 'blade').sort((a, b) => b.h - a.h).filter((_, i) => i % step === (step >> 1));

let model: PlantModel | null = null;

/** The patches as a plant of the vegetation's kind. One for the session: courses share it. */
export function bladeGrass(): PlantModel {
  if (model) return model;
  const { leaf, leafN } = bladeTextures();
  const variants = [turf(4127), seam(881)].map((blades, k) => ({
    lods: [
      bladeGeometry(blades, [0, 0.38, 0.72], 1.1, k ? 0.62 : 0.32),
      bladeGeometry(thinned(blades, 1), [0, 0.5], 1.7, k ? 0.62 : 0.36),
      bladeGeometry(thinned(blades, 4), [0], 7, 0.45),
    ],
    impostor: null,
    hull: null,
  }));
  return (model = { id: 'nogusa', variants, leaf, leafN, imp: null, impN: null, tris: variants.map((v) => v.lods.map((g) => g.index!.count / 3)) });
}

// ------------------------------------------------------------------------------------------------ where it grows

/** patches per square metre where the turf is thickest, and how far from the barrier line it is sown (m) */
const THICK = 6.8, REACH = 11;

export interface VergeOptions {
  keepOut: readonly { x: number; z: number; r: number }[];
  /** the lamps' footings: nothing grows through a concrete plinth */
  bases: readonly { position: THREE.Vector3 }[];
  /** the terrain's triangles the roadside has not cut away (`Roadside.finish`) */
  keepRoot?: (p: Planted) => boolean;
}

/** Sow the verges of a mountain road. `species`: its place in the forest's list. */
export function sowVerge(track: Track, terrain: TerrainData, strips: readonly VergeStrip[], opts: VergeOptions, species = 0): Planted[] {
  const out: Planted[] = [];
  const r = rng(60217);
  const lf = terrain.landform;
  const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  const corner = Array.from({ length: 4 }, () => new THREE.Vector3());
  const near = (list: readonly { x: number; z: number; r: number }[]) => list.some((k) => (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < k.r * k.r);
  // (looked through per stretch of a strip, not per blade)
  const plinths = opts.bases.map(({ position: { x, z } }) => ({ x, z, r: 0.56 }));
  const around = (list: readonly { x: number; z: number; r: number }[], x: number, z: number, reach: number) =>
    list.filter((k) => Math.hypot(k.x - x, k.z - z) < k.r + reach);

  /** what the soil at `p` bears there: 0 bare … 1 overgrown (the ground's own swathes, broken up at a pace's scale) */
  // (above the tree line nothing shades the verge: grass stands to the asphalt nearly everywhere, bare only where cars pull over)
  const sunny = lf === RIDGE ? 0.3 : 0.1;
  const vigour = () => clamp(sunny + (1 - sunny) * vergeGrowth(p.x, p.z) + 0.34 * noise2(p.x / 1.9 + 31, p.z / 1.9 - 7), 0, 1);
  /** `inner`: how far the root is from what is paved (m), `outwards` the way off it: a patch is no wider than that */
  const root = (variant: number, growth: number, scale: number, yaw: number, slope: { x: number; y: number; z: number }, inner = 9, outwards?: THREE.Vector3) => {
    const girth = (0.9 + 0.35 * r()) / Math.max(0.8, scale) ** 0.4, spread = TURF_RADIUS * scale * girth * 0.86;
    if (inner < spread && outwards) p.addScaledVector(outwards, spread - inner);
    out.push({
      species, variant, x: p.x, y: p.y - 0.012, z: p.z, yaw, scale, girth,
      nx: slope.x, nz: slope.z, tint: clamp(0.78 - 0.5 * growth + (r() - 0.5) * 0.4, 0, 1), seed: r(), casts: false,
    });
  };

  for (const strip of strips) {
    const { rows, cols, side, wall } = strip;
    if (strip.face) continue;
    const load = (row: number, col: number, to: THREE.Vector3) => to.fromArray(strip.at, (row * cols + col) * 3);
    let seamAt = rows[0];
    for (let row = 1; row < rows.length; row++) {
      const s0 = rows[row - 1], s1 = rows[row];
      const zone = track.zone[s0];
      if (zone === 'rockshed' || zone === 'bridge') continue;
      load(row - 1, 0, p);
      if (lf.cities.length && cityWeight(lf, p.x, p.z) > 0.55) continue;
      const blocked = around(opts.keepOut, p.x, p.z, s1 - s0 + REACH), feet = around(plinths, p.x, p.z, s1 - s0 + 2);

      // weeds in the seam: along the asphalt's edge, the gutter's outer lip or a wall's coping. They come in runs of
      // some metres where the joint has opened, with bare stretches between them: a sprig here and there looks lost
      load(row - 1, 0, corner[0]);
      load(row, 0, corner[1]);
      const len = corner[0].distanceTo(corner[1]), heading = Math.atan2(corner[1].x - corner[0].x, corner[1].z - corner[0].z);
      load(row - 1, 1, corner[2]);
      e.subVectors(corner[2], corner[0]).setY(0).normalize();
      for (; seamAt < s1; seamAt += 0.52) {
        const u = (seamAt - s0) / (s1 - s0);
        if (u < 0) continue;
        p.lerpVectors(corner[0], corner[1], u);
        const growth = vigour();
        const run = noise2(seamAt / 9 + side * 31, strip.out[0] * 7 + 3) + 0.55 * noise2(seamAt / 2.6 - 11, side * 17);
        const open = smoothstep(-0.12, 0.3, run + (growth - 0.5) * 0.75);
        if (open < 0.12 || len > 4 * (s1 - s0)) continue;
        p.addScaledVector(e, 0.03 + 0.03 * r());
        if (near(feet) || near(blocked)) continue;
        root(SEAM, growth, (0.5 + 0.7 * open) * (0.75 + 0.5 * r()), heading + (r() - 0.5) * 0.12 + (r() < 0.5 ? Math.PI : 0), n.set(0, 1, 0));
      }

      // turf on the strip's own triangles, the slope of the one it stands on under its roots
      for (let col = 0; col < cols - 1; col++) {
        const o0 = strip.out[(row - 1) * cols + col], o1 = strip.out[(row - 1) * cols + col + 1];
        load(row - 1, col, corner[0]);
        load(row - 1, col + 1, corner[1]);
        load(row, col, corner[2]);
        load(row, col + 1, corner[3]);
        q.subVectors(corner[1], corner[0]).normalize();
        const area = corner[0].distanceTo(corner[1]) * ((corner[0].distanceTo(corner[2]) + corner[1].distanceTo(corner[3])) / 2);
        for (let k = Math.floor(area * THICK * (wall ? 0.45 : 1) + r()); k > 0; k--) {
          const u = r(), v = r(), inner = lerp(o0, o1, v) - strip.out[(row - 1) * cols], away = wall ? inner : lerp(o0, o1, v);
          const first = u + v <= 1, a = first ? corner[0] : corner[3];
          e.subVectors(first ? corner[1] : corner[2], a);
          f.subVectors(first ? corner[2] : corner[1], a);
          p.copy(a).addScaledVector(e, first ? v : 1 - v).addScaledVector(f, first ? u : 1 - u);
          const growth = vigour();
          // thin over the gravel by the asphalt, where wheels and the mower keep it down
          const cover = lerp(0.05 + 0.9 * growth ** 1.4, 0.24 + 0.76 * growth, smoothstep(0.15, 1.1, away));
          if (r() > cover) continue;
          n.crossVectors(e, f).normalize();
          if (n.y < 0) n.negate();
          const ground = rootingPoint(terrain.near, p.x, p.z);
          if (ground.y > p.y) {
            p.y = ground.y;
            n.set(ground.nx, 1, ground.nz);
          }
          if (near(feet) || near(blocked)) continue;
          root(TURF, growth, (0.62 + 0.5 * growth + 0.28 * r()) * lerp(0.68, 1.12, smoothstep(0.1, 1.6, away)), r() * 6.283, n, inner, q);
        }
      }

      // beyond the strip, over the open ground up to the first bushes (over a wall as well: its brow is at eye level)
      const last = strip.out[(row - 1) * cols + cols - 1], reach = wall ? last + 6 : REACH;
      for (let k = Math.floor((s1 - s0) * (reach - last) * THICK * (wall ? 0.32 : 0.6) + r()); k > 0; k--) {
        const s = lerp(s0, s1, r()), away = last - 0.5 + (reach - last + 0.5) * r() ** 1.25;
        track.pointAt(s, side * (track.widthAt(s) / 2 + SHOULDER + away), p);
        const height = p.y, growth = vigour(), edge = reach - 3.2 + 3.2 * noise2(p.x / 9 - 4, p.z / 9 + 13);
        if (r() > (0.22 + 0.78 * growth) * smoothstep(edge + 1.5, edge - 1.5, away)) continue;
        // (inside a hairpin the other leg of the road may lie here)
        if (terrain.roadDistAt(p.x, p.z) < track.widthAt(s) / 2 + SHOULDER + 1.2) continue;
        const ground = rootingPoint(terrain.near, p.x, p.z);
        if (ground.steep > (wall ? 1.5 : 1.15) || Math.abs(ground.y - height) > (wall ? 14 : 8) || (lf.waterLevel !== null && ground.y < lf.waterLevel + 0.4)) continue;
        if (lf.flats?.some((site) => site.distance(p.x, p.z, 0.5) <= 0.5) || near(blocked)) continue;
        q.set(ground.nx, 1, ground.nz);
        p.y = ground.y;
        const count = out.length;
        root(TURF, growth, 0.85 + 0.45 * growth + 0.35 * r(), r() * 6.283, q);
        if (opts.keepRoot && !opts.keepRoot(out[count])) out.length = count;
      }
    }
  }
  sowFaces(track, strips, species, out);
  return out;
}

/**
 * What takes hold on the face of a cutting: grass in the planted fields of a frame, and here and there a tuft in a crack of the
 * mortar, in the joints of the blocks, on the ledges of the rock. In runs of blades along the face, rooted a finger behind it: they
 * hang over one another like thatch, and what lies behind them is the wall's own picture of soil.
 */
function sowFaces(track: Track, strips: readonly VergeStrip[], species: number, out: Planted[]) {
  const r = rng(90533), corner = Array.from({ length: 4 }, () => new THREE.Vector3()), [a, b, c, d] = corner;
  const n = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const { rows, cols, side, at, face } of strips) {
    if (!face) continue;
    // (a field is grown over, with bare places; a wall has its few where water comes out, metres apart)
    const field = face > 1;
    for (let row = 1; row < rows.length; row++) for (let col = 1; col < cols; col++) {
      if (track.zone[rows[row]] === 'rockshed') continue;
      corner.forEach((to, k) => to.fromArray(at, ((row - 1 + (k & 1)) * cols + col - 1 + (k >> 1)) * 3));
      const area = a.distanceTo(b) * a.distanceTo(c), heading = Math.atan2(b.x - a.x, b.z - a.z);
      n.crossVectors(p.subVectors(b, a), q.subVectors(c, a)).normalize();
      if (n.y < 0) n.negate();
      for (let k = Math.floor(area * face + r()); k > 0; k--) {
        const u = r(), v = r(), s = lerp(rows[row - 1], rows[row], u) + side * 977, h = col - 1 + v;
        const growth = clamp(0.5 + 0.62 * noise2(s / 3.1, h / 1.7 + 5) + 0.34 * noise2(s / 0.9, h * 1.3 - 9), 0, 1);
        if (r() > (field ? smoothstep(0.1, 0.42, growth) : smoothstep(0.52, 0.8, growth))) continue;
        p.lerpVectors(a, b, u).lerp(q.lerpVectors(c, d, u), v).addScaledVector(n, -0.03);
        const scale = (field ? 1.15 + 1.05 * growth : 0.65 + 0.75 * growth) * (0.75 + 0.5 * r());
        out.push({
          species, variant: SEAM, x: p.x, y: p.y, z: p.z, yaw: heading + (r() - 0.5) * 0.5 + (r() < 0.5 ? Math.PI : 0), scale, girth: 0.8 + 0.35 * r(),
          nx: n.x, nz: n.z, tint: clamp(0.82 - 0.5 * growth + (r() - 0.5) * 0.5, 0, 1), seed: r(), casts: false,
        });
      }
    }
  }
}

/**
 * Sow a motorway's verges at quality ultra, on the triangles the ground beside the asphalt is drawn with (`banks`: its
 * `surf.x` says how far beyond the edge a place is). In front of the rail and round its posts the grass is kept short and
 * thin over the gravel; a pace behind it the mower's edge runs, and from there on it stands knee-high until the summer's cut.
 * `beyond`: the open ground on the right of the banks, lateral offsets along `track`, where `free(s)`.
 */
export function sowBanks(
  banks: THREE.BufferGeometry, near: TerrainData['near'], roadDistAt: TerrainData['roadDistAt'], limit: number, keepOut: VergeOptions['keepOut'],
  beyond: { track: Track; from: number; to: number; free(s: number): boolean },
): Planted[] {
  const out: Planted[] = [], r = rng(30071);
  const stops = new Map<number, typeof keepOut[number][]>(), cell = (v: number) => Math.floor(v / 32), key = (i: number, j: number) => i * 65536 + j;
  for (const k of keepOut) {
    if (roadDistAt(k.x, k.z) > limit + k.r) continue;
    for (let i = cell(k.x - k.r); i <= cell(k.x + k.r); i++) for (let j = cell(k.z - k.r); j <= cell(k.z + k.r); j++) {
      const at = stops.get(key(i, j));
      if (at) at.push(k);
      else stops.set(key(i, j), [k]);
    }
  }
  const at = banks.getAttribute('position'), surf = banks.getAttribute('surf'), idx = banks.index!;
  const a = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
  const root = (off: number, slope: { x: number; z: number }) => {
    const growth = clamp(vergeGrowth(p.x, p.z) + 0.3 * noise2(p.x / 2.3 + 31, p.z / 2.3 - 7), 0, 1);
    const mower = 1.75 + 0.35 * noise2(p.x / 7, p.z / 7), tall = smoothstep(mower - 0.12, mower + 0.35, off);
    // (bare gravel by the asphalt, then turf, then hay that stands in clumps)
    if (r() > lerp(smoothstep(0.02, 1, off) * (0.35 + 0.65 * growth), 0.42 + 0.4 * growth, tall)) return;
    if (stops.get(key(cell(p.x), cell(p.z)))?.some((k) => (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < k.r * k.r)) return;
    const scale = lerp(0.6 + 0.2 * growth + 0.16 * r(), 1.45 + 0.5 * growth + 0.75 * r() ** 2, tall);
    out.push({
      species: 0, variant: TURF, x: p.x, y: p.y - 0.012 * scale, z: p.z, yaw: r() * 6.283, scale, girth: (1 + 0.35 * r()) / Math.max(0.8, scale) ** 0.45,
      nx: slope.x, nz: slope.z, tint: clamp(0.74 - 0.5 * growth + 0.16 * tall + (r() - 0.5) * 0.4, 0, 1), seed: r(), casts: false,
    });
  };
  for (let t = 0; t < idx.count; t += 3) {
    const i = idx.getX(t), j = idx.getX(t + 1), k = idx.getX(t + 2);
    const [u0, u1, u2] = [i, j, k].map((v) => surf.getX(v) * 34 - 2);
    if (Math.min(u0, u1, u2) > 4.6) continue;
    a.fromBufferAttribute(at, i);
    e.fromBufferAttribute(at, j).sub(a);
    f.fromBufferAttribute(at, k).sub(a);
    p.copy(a).addScaledVector(e, 1 / 3).addScaledVector(f, 1 / 3);
    if (roadDistAt(p.x, p.z) > limit) continue;
    n.crossVectors(e, f);
    const area = n.length() / 2;
    n.normalize();
    if (n.y < 0) n.negate();
    if (n.y < 0.6) continue;
    for (let c = Math.floor(area * 3.3 + r()); c > 0; c--) {
      let u = r(), v = r();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      p.copy(a).addScaledVector(e, u).addScaledVector(f, v);
      const ground = rootingPoint(near, p.x, p.z), under = ground.y > p.y;
      if (under) p.y = ground.y;
      root(u0 + (u1 - u0) * u + (u2 - u0) * v, under ? { x: ground.nx, z: ground.nz } : { x: n.x / n.y, z: n.z / n.y });
    }
  }
  const { track, from, to } = beyond;
  for (let s = 0; s < track.count - 1; s++) {
    if (!beyond.free(s)) continue;
    for (let c = Math.floor((to - from) * 0.95 + r()); c > 0; c--) {
      const lat = from + (to - from) * r() ** 1.4;
      track.pointAt(s + r(), lat, p);
      const ground = rootingPoint(near, p.x, p.z);
      if (ground.steep > 1 || Math.abs(ground.y - p.y) > 6) continue;
      p.y = ground.y;
      root(4, { x: ground.nx, z: ground.nz });
    }
  }
  return out;
}
