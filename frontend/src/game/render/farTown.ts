import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, exp, float, floor, fract, fwidth, instancedBufferAttribute, int, ivec2, length, min, mix,
  positionWorld, pow, select, sin, smoothstep, step, textureLoad, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { BAY, type CityDef } from '../track/landforms';
import type { TerrainData } from '../track/terrain';
import { noise2, rng } from '../util/math';
import { lightTransmission } from './atmosphere';
import { citySites } from './citySites';
import { ownBuffers } from './threeFixes';
import { rootingPoint } from './vegetationPlanting';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The towns seen from the passes by night: one light each for the lamps, windows and signs that stand out, and between them the
 * light on the ground, thousands of small ones too faint to be told apart.
 *
 * Until 12-26 a town was some thousands of square dots of 3 to 5 pixels, all about as bright, strewn evenly over ground as black
 * as the woods. On a photograph of a town from a hill the lamps stand in strings along the streets, the blocks between are
 * anything from a black park to a white shopping street, a few lights are a hundred times as bright as the most, and what is
 * far away goes down in the haze.
 *
 * Streets are the lines of a grid of blocks (`BLOCK`), bent as the lie of the land bends them (`bend`, the same for lamps and
 * ground). A small picture per town (`plan`) says of each block how light it is and of each piece of street whether it is lit;
 * the lamps' places and the ground's light both come from it.
 */
const BLOCK = [96, 48] as const;
/** every this many streets one is an avenue: more lamps, brighter ones, never dark */
const AVENUE = [5, 6] as const;
/** m the houses stand high that hide the streets behind them */
const HOUSE = 7;
/** a light whose middle is darker than this is not drawn (the picture's units: well under one step of its dark) */
const LEAST = 0.0005;
/** the light of one street lamp a kilometre away, over the pixels it falls on (the picture's units); live for a probe */
export const TOWN_LIGHT = { points: 3, ground: 1, rain: 0.55 };

export interface TownPlan {
  /** blocks across and along, and where the plan begins in the picture */
  nu: number; nv: number; at: number;
}

/** how a town's streets bend, m, at (ax, az) in its own axes */
export function bend(ax: number, az: number): [number, number] {
  return [ax + 60 * noise2(ax / 620, az / 410) + 14 * noise2(ax / 170 + 5, az / 150), az + 46 * noise2(ax / 480, az / 560 + 12) + 10 * noise2(ax / 140, az / 190 + 31)];
}

/** numbers of a plan: how light a block is (0 … 1), its streets lit or not (the one on its low side across and along), the lamps' colour */
export function planTown(city: CityDef, seed: number) {
  const nu = Math.ceil(city.rx / BLOCK[0]) * 2, nv = Math.ceil(city.rz / BLOCK[1]) * 2;
  const data = new Uint8Array(nu * nv * 4), r = rng(seed);
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const u = i - nu / 2, v = j - nv / 2;
      const d = Math.hypot(((u + 0.5) * BLOCK[0]) / city.rx, ((v + 0.5) * BLOCK[1]) / city.rz);
      // (thinner towards the edge, which is ragged; quarters of a few blocks belong together)
      const quarter = noise2(u / 3.1 + seed, v / 4.3) * 0.5 + 0.5, edge = Math.max(0, 1 - Math.max(0, d - 0.55 - 0.35 * quarter) / 0.3);
      const middle = Math.exp(-((d / (0.12 + 0.22 * city.downtown)) ** 2)) * city.downtown;
      const dice = r(), empty = r() < 0.2 + 0.5 * (1 - quarter) * (1 - middle);
      const o = 4 * (j * nu + i);
      data[o] = Math.round(255 * Math.min(1, (empty ? 0.03 : (0.12 + 0.5 * dice * dice) * (0.4 + quarter) + 0.8 * middle * (0.4 + dice)) * edge));
      const lit = (line: number, every: number) => (line % every === 0 ? 1 : r() < 0.5 + 0.4 * quarter ? 0.3 + 0.3 * r() : 0);
      data[o + 1] = Math.round(255 * lit(u, AVENUE[0]) * edge);
      data[o + 2] = Math.round(255 * lit(v, AVENUE[1]) * edge);
      // (0 sodium … 1 the white of the LED lamps: a street has one kind)
      data[o + 3] = r() < 0.2 ? 40 : 215;
    }
  }
  return { nu, nv, data };
}

const SODIUM = new THREE.Color('#ffa044'), LED = new THREE.Color('#eef2dc'), WARM = new THREE.Color('#ffcf94'), WHITE = new THREE.Color('#fff0dc');
const COOL = new THREE.Color('#dcebf5'), RED = new THREE.Color('#ff2a1a'), GREEN = new THREE.Color('#38e07a');
const SIGNS = [new THREE.Color('#ff5a7a'), new THREE.Color('#6fc4ff'), new THREE.Color('#ffd34f'), new THREE.Color('#ff7a3a'), new THREE.Color('#8affb0')];

export interface TownLights {
  pos: number[]; col: number[]; power: number[]; anim: number[];
}

/** a bell's roll, for sizes that go by factors */
const bell = (r: () => number) => (r() + r() + r() + r() - 2) * 1.75;

/** the lights that stand out, of all towns, the coast and the ships of a landform (`plans`: `planTown` of each town not `built`) */
export function townLights(terrain: TerrainData, plans: Map<CityDef, ReturnType<typeof planTown>>): TownLights {
  const lf = terrain.landform, water = lf.waterLevel, r = rng(99);
  const out: TownLights = { pos: [], col: [], power: [], anim: [] };
  const push = (x: number, y: number, z: number, c: THREE.Color, power: number, anim = 0) => {
    // (colours of one luminance: `power` alone says how bright)
    const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    out.pos.push(x, y, z);
    out.col.push(c.r / l, c.g / l, c.b / l);
    out.power.push(power);
    out.anim.push(anim);
  };
  const at = (x: number, z: number) => groundAt(terrain, x, z);
  const dry = (x: number, z: number) => terrain.roadDistAt(x, z) > 35 && (water === null || terrain.heightAt(x, z) > water + 1.2);
  for (const [city, { nu, nv, data }] of plans) {
    const ca = Math.cos(city.angle), sa = Math.sin(city.angle);
    const world = (ax: number, az: number) => {
      const [u, v] = bend(ax, az);
      return [city.x + u * ca - v * sa, city.z + u * sa + v * ca] as const;
    };
    const lamp = (ax: number, az: number, c: THREE.Color, power: number) => {
      const [x, z] = world(ax, az);
      if (!dry(x, z)) return;
      const p = at(x, z);
      if (p.steep < 0.6) push(x, p.y + 6.5, z, c, power);
    };
    const sites = citySites(terrain, city);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const o = 4 * (j * nu + i), u = i - nu / 2, v = j - nv / 2, colour = data[o + 3] < 128 ? SODIUM : LED;
        // ---- the lamps along its two streets
        for (const [which, every, long] of [[1, AVENUE[0], BLOCK[1]], [2, AVENUE[1], BLOCK[0]]] as const) {
          const lit = data[o + which] / 255;
          if (lit < 0.08) continue;
          const avenue = (which === 1 ? u : v) % every === 0, step = avenue ? 18 : 30, count = Math.max(1, Math.round(long / step));
          for (let k = 0; k < count; k++) {
            if (r() < 0.12) continue; // (hidden by a house or a tree)
            const along = (k + 0.5) / count, aside = (avenue ? 9 : 3) * (k % 2 ? 1 : -1);
            const c = avenue ? SODIUM : colour, power = (avenue ? 0.95 : 0.4 * lit + 0.12) * Math.exp(0.45 * bell(r));
            if (which === 1) lamp(u * BLOCK[0] + aside, (v + along) * BLOCK[1], c, power);
            else lamp((u + along) * BLOCK[0], v * BLOCK[1] + aside, c, power);
          }
        }
        // ---- its windows, doors and signs: the lighter the block the more, most of them faint, one in fifty blazing
        const light = data[o] / 255, middle = Math.hypot(((u + 0.5) * BLOCK[0]) / city.rx, ((v + 0.5) * BLOCK[1]) / city.rz) < 0.22;
        const homes = Math.round((light < 0.04 ? 0.8 * r() : 30 * light + 4 * r()) * Math.min(1, 0.35 + city.density));
        for (let k = 0; k < homes; k++) {
          const ax = (u + 0.12 + 0.76 * r()) * BLOCK[0], az = (v + 0.16 + 0.68 * r()) * BLOCK[1];
          const [x0, z0] = world(ax, az);
          if (!dry(x0, z0) || at(x0, z0).steep > 0.6) continue;
          const pick = r(), blaze = r() < 0.018, c = blaze ? WHITE : pick < 0.42 ? WARM : pick < 0.72 ? WHITE : COOL;
          const power = 0.09 * Math.exp(1.05 * bell(r)) * (blaze ? 20 : 1);
          const p = sites.window(x0, z0), { x, z } = p;
          let y = p.y;
          const tower = middle && r() < 0.12 * city.downtown ? 14 + r() * 56 * city.downtown ** 2 : 0;
          if (tower) {
            // a tall house: a few floors with a few lit bays each, a red lamp on the highest
            const first = out.pos.length, foot = at(x, z).y;
            y = foot + tower;
            push(x, y, z, c, power);
            for (let h = 6; h < tower; h += 4 + r() * 4) push(x + (r() - 0.5) * 6, foot + h, z + (r() - 0.5) * 6, r() < 0.7 ? c : WHITE, 0.14 * Math.exp(0.8 * bell(r)));
            if (lf === BAY) sites.facade(out.pos, first);
            if (tower > 50) push(x, y + 3, z, RED, 0.7, 2);
          } else push(x, y, z, c, power);
          // … and the many too faint to be told apart: curtains, stairs, a lamp at a door. They are what a town's ground looks like from here
          for (let q = 0; q < 3; q++) {
            const [x2, z2] = world((u + 0.06 + 0.88 * r()) * BLOCK[0], (v + 0.08 + 0.84 * r()) * BLOCK[1]);
            if (dry(x2, z2)) push(x2, at(x2, z2).y + 2 + 5 * r(), z2, r() < 0.7 ? WARM : WHITE, 0.045 * Math.exp(0.7 * bell(r)));
          }
          if (middle && r() < 0.05 * city.downtown) push(x, y + 2, z, SIGNS[Math.floor(r() * SIGNS.length)], 1.4 * Math.exp(0.6 * bell(r)));
        }
      }
    }
  }
  const coast = lf.features.coast;
  if (coast) {
    // the quays' and the shore road's lamps
    for (let x = -3000; x < 4500; x += 27) {
      const z = coast(x) - 40 + 10 * noise2(x / 90, 7);
      if (dry(x, z) && at(x, z).steep < 0.5 && r() > 0.2) push(x, at(x, z).y + 9, z, r() < 0.7 ? SODIUM : WHITE, 1.2 * Math.exp(0.6 * bell(r)));
    }
    if (lf.features.ships) {
      for (let i = 0; i < 18; i++) {
        const x = -1500 + r() * 5000, z = coast(x) + 300 + r() * 2500;
        push(x, 6, z, WARM, 1.6 * Math.exp(0.5 * bell(r)));
        // a side light, steady as ships' navigation lights are: red on the port side, green on the starboard
        // (from the shore a ship shows one of the two)
        push(x + 8, 7, z, i % 2 ? RED : GREEN, 0.35);
      }
    }
  }
  // the big wheel: its rim and its spokes, fine and close (64 lone dots of 3 px until 12-26: a dotted ring over the town)
  const fw = lf.features.ferrisWheel;
  if (fw) {
    const tints = [new THREE.Color('#ff9ac8'), new THREE.Color('#bfe2ff'), new THREE.Color('#ffe7b0')];
    for (let i = 0; i < 168; i++) push(fw[0], 35, fw[1], tints[Math.floor(i / 14) % 3], 0.16, 3 + i / 168);
    for (let i = 0; i < 12; i++) for (let k = 1; k < 9; k++) push(fw[0], 35 * (k / 9), fw[1], tints[2], 0.07, 3 + i / 12);
  }
  // antenna towers carry blinking aviation lights (the wind turbines' are their own: render/beacons.ts)
  for (const [x, z] of lf.features.towers) {
    const y = terrain.heightAt(x, z);
    for (let h = 0; h < 4; h++) push(x, y + 15 + h * 18, z, RED, 2, 2);
  }
  return out;
}

/** the land as drawn at a place */
function groundAt({ near, far }: TerrainData, x: number, z: number) {
  const inside = x >= near.x0 && x <= near.x0 + near.cell * (near.nx - 1) && z >= near.z0 && z <= near.z0 + near.cell * (near.nz - 1);
  return rootingPoint(inside ? near : far, x, z);
}

/** how much of the town's ground light a place gets: none in water, on slopes, and by the course's own road */
function builtUp(terrain: TerrainData, x: number, z: number, steep: number) {
  const water = terrain.landform.waterLevel, road = terrain.roadDistAt(x, z), s = THREE.MathUtils.smoothstep;
  // (`roadDistAt` knows no distance far from the road)
  const clear = Number.isNaN(road) ? 1 : s(road, 45, 160);
  return clear * (1 - s(steep, 0.3, 0.6)) * (water === null ? 1 : s(terrain.heightAt(x, z), water + 1, water + 3));
}

/** a course's towns by night as one object, and what sets them; null uniforms are none of the caller's business */
export function buildFarTowns(terrain: TerrainData) {
  const lf = terrain.landform, plans = new Map<CityDef, ReturnType<typeof planTown>>();
  // (`built`: the lens sees the town's own windows, signs and streets)
  lf.cities.forEach((city, i) => { if (!city.built) plans.set(city, planTown(city, 17 + 31 * i)); });
  const uniforms = { uTime: uniform(0), uIntensity: uniform(1), /** 0 clear … 1 rain: the lights spread in the drops */ uWet: uniform(0) };
  const group = new THREE.Group();
  group.name = 'city';
  const lights = townLights(terrain, plans);
  if (lights.power.length) group.add(lightPoints(lights, lf.features.ferrisWheel, uniforms));
  if (plans.size) group.add(townGround(terrain, plans, uniforms));
  return { object: group, uniforms };
}

type Uniforms = ReturnType<typeof buildFarTowns>['uniforms'];

/** one round, soft dot per light: as wide as the lens draws a point (under two pixels), the bright ones wider with their own glare */
function lightPoints({ pos, col, power, anim }: TownLights, wheel: [number, number] | undefined, uniforms: { uTime: N; uIntensity: N; uWet: N }) {
  const n = power.length;
  const buffer = (a: number[], size: number, type: string): N => instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(a), size), type as 'float');
  const aPos = buffer(pos, 3, 'vec3'), aCol = buffer(col, 3, 'vec3'), aPower = buffer(power, 1, 'float'), aAnim = buffer(anim, 1, 'float');
  const mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  // (lights of the ground they stand on: the picture's own history fits them, and keeps the finest from flickering)
  mat.userData.reactive = 0;
  // the big wheel goes round (anim ≥ 3; a light's radius is its height)
  const hub = uniform(new THREE.Vector3(wheel?.[0] ?? 0, 45, wheel?.[1] ?? 0)) as N;
  const angle: N = aAnim.sub(3).mul(Math.PI * 2).add(uniforms.uTime.mul(0.05));
  const p: N = select(aAnim.greaterThanEqual(3), hub.add(vec3(cos(angle), sin(angle), 0).mul(aPos.y)), aPos);
  // aviation lights blink (2 ≤ anim < 3)
  const blink: N = select(aAnim.greaterThanEqual(2).and(aAnim.lessThan(3)), step(0.5, fract(uniforms.uTime.mul(0.5).add(aPos.x.mul(0.01)))), 1);
  const range: N = length(p.sub(cameraPosition));
  // Extinction belongs to the source: no least brightness through a kilometre of haze. (In rain the drops send most of what
  // they take out of the beam on, a little aside: the light goes lost more slowly than the picture of the lamp does.)
  const through: N = lightTransmission(p);
  const seen: N = mix(through, pow(through, TOWN_LIGHT.rain), uniforms.uWet);
  const km: N = float(1000).div(range.max(150));
  const energy: N = aPower.mul(km).mul(km).mul(seen).mul(smoothstep(110, 310, range)).mul(blink).mul(uniforms.uIntensity).mul(TOWN_LIGHT.points);
  // the dot's sigma in pixels of a 1080-line picture
  const sigma: N = clamp(pow(energy.div(3).add(1), 0.36).mul(0.52).mul(mix(1, through.oneMinus().mul(2.2).add(1), uniforms.uWet)), 0.52, 3.2);
  const projY: N = (cameraProjectionMatrix as N)[1][1];
  mat.positionNode = p;
  mat.sizeAttenuation = false;
  const peak: N = energy.div(sigma.mul(sigma).mul(Math.PI * 2));
  // (what is less than one step of the dark at its middle is not drawn: in rain that is nearly the whole town, each light spread over 400 pixels, 1.5 ms of nothing)
  mat.scaleNode = sigma.mul(6 / 1080 * 2).div(projY).mul(step(LEAST, peak));
  const level: N = varying(aCol.mul(peak));
  const r: N = (uv() as N).sub(0.5).mul(6), r2: N = r.dot(r);
  mat.colorNode = vec4(level.mul(exp(r2.mul(-0.5)).sub(0.0111).max(0)), 1);
  const sprite = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial);
  sprite.count = n;
  sprite.frustumCulled = false;
  sprite.name = 'city-lights';
  ownBuffers(sprite, aPos, aCol, aPower, aAnim);
  return sprite;
}

/** how much of the land the roofs of a town hide where it is built up, and what they show of the night by themselves */
const ROOFS = 0.92, UNLIT = [0.0009, 0.00095, 0.0011] as const;

/**
 * The towns' ground: a sheet over the land, light along the lit streets and in the lit blocks. Between them it hides the land: the
 * woods, fields and screes of the hills' ground, seen from here at three degrees, lay under the lights as level blue slivers, and
 * the town stood on rippled water. (The sheet stands in the air like any ground: its fog is the scene's.)
 */
function townGround(terrain: TerrainData, plans: Map<CityDef, ReturnType<typeof planTown>>, uniforms: { uIntensity: N; uWet: N }) {
  // ---- the plans, one after another in one picture
  const width = Math.max(...[...plans.values()].map((p) => p.nu)), height = [...plans.values()].reduce((s, p) => s + p.nv, 0);
  const data = new Uint8Array(width * height * 4);
  const pos: number[] = [], cell: number[] = [], index: number[] = [];
  let row = 0;
  for (const [city, plan] of plans) {
    for (let j = 0; j < plan.nv; j++) data.set(plan.data.subarray(4 * j * plan.nu, 4 * (j + 1) * plan.nu), 4 * (row + j) * width);
    const ca = Math.cos(city.angle), sa = Math.sin(city.angle);
    // (two steps a block: the sheet lies a few metres over the land, which is drawn in cells of 24 m out there)
    const first = pos.length / 3, su = plan.nu * 2, sv = plan.nv;
    const lit: number[] = [];
    for (let j = 0; j <= sv; j++) {
      for (let i = 0; i <= su; i++) {
        const u = i / 2, v = j, [x1, z1] = bend((u - plan.nu / 2) * BLOCK[0], (v - plan.nv / 2) * BLOCK[1]);
        const x = city.x + x1 * ca - z1 * sa, z = city.z + x1 * sa + z1 * ca, p = groundAt(terrain, x, z);
        const share = i === 0 || j === 0 || i === su || j === sv ? 0 : builtUp(terrain, x, z, p.steep);
        pos.push(x, p.y + 5, z);
        cell.push(u, v + row, share, city.angle);
        lit.push(share);
      }
    }
    for (let j = 0; j < sv; j++) {
      for (let i = 0; i < su; i++) {
        const a = j * (su + 1) + i, b = a + 1, c = a + su + 1, d = c + 1;
        if (lit[a] + lit[b] + lit[c] + lit[d] > 0) index.push(first + a, first + c, first + b, first + b, first + c, first + d);
      }
    }
    row += plan.nv;
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 4));
  geometry.setIndex(index);
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.userData.reactive = 0;
  mat.map = map; // (seen by the course cache and by `disposeWorld`; read by texel below)
  const through: N = varying(lightTransmission(positionWorld as N) as N), range: N = length((positionWorld as N).sub(cameraPosition));
  mat.colorNode = Fn(() => {
    const c: N = (varying(attribute('cell', 'vec4') as N) as N).toVar();
    // metres of the ground a pixel covers, across the streets of each way
    const wide: N = fwidth(c.xy).mul(vec3(BLOCK[0], BLOCK[1], 0).xy).toVar();
    const f: N = fract(c.xy).toVar(), i: N = floor(c.xy).toVar();
    const plan = (x: N, y: N): N => textureLoad(map, ivec2(int(clamp(x, 0, width - 1)), int(clamp(y, 0, height - 1)))) as N;
    const block: N = plan(i.x, i.y).toVar();
    const near: N = step(0.5, f).toVar();
    const across: N = plan(i.x.add(near.x), i.y).toVar(), along: N = plan(i.x, i.y.add(near.y)).toVar();
    // From a hill one looks along a street or over the roofs beside it: of one that runs across the view the houses before it leave
    // glimpses only. What they hide of its width: their height by how flat the view is.
    const eye: N = (positionWorld as N).sub(cameraPosition).toVar(), flat: N = length(eye.xz).max(1).toVar(), tilt: N = eye.y.negate().max(1).div(flat).toVar();
    const way: N = eye.xz.div(flat).toVar(), over: N = vec2(way.x.mul(cos(c.w)).add(way.y.mul(sin(c.w))), way.y.mul(cos(c.w)).sub(way.x.mul(sin(c.w)))).abs().toVar();
    const open = (across: N): N => clamp(float(1).sub(across.mul(HOUSE / 15).div(tilt)), 0.1, 1);
    // a street's light, some four metres to each side; wider where a pixel covers more (and as much fainter). No pools under its
    // lamps: from here they are a ladder with even rungs, and between house fronts nobody sees them
    const strip = (metres: N, pixel: N, lit: N, spacing: number): N => {
      const s: N = pixel.mul(0.45).add(2.4).min(spacing * 0.4).toVar();
      return exp(metres.div(s).pow(2).mul(-0.5)).mul(float(5).div(s)).mul(lit);
    };
    const u: N = strip(min(f.x, f.x.oneMinus()).mul(BLOCK[0]), wide.x, across.y, BLOCK[0]).mul(open(over.x)).toVar();
    const v: N = strip(min(f.y, f.y.oneMinus()).mul(BLOCK[1]), wide.y, along.z, BLOCK[1]).mul(open(over.y)).toVar();
    const lamps: N = mix(vec3(1.25, 0.86, 0.36), vec3(1.05, 1, 0.84), step(0.5, block.w));
    // what the windows, the yards and the lanes between them leave on the houses round them: soft from block to block, no pattern of its
    // own (each house as a patch of its own lay there as level slivers at this flat angle: the town stood on rippled water). On
    // photographs from such a hill the ground between the lights is all but black
    const q: N = c.xy.sub(0.5).toVar(), q0: N = floor(q).toVar(), g: N = smoothstep(0, 1, fract(q)).toVar();
    const live: N = mix(mix(plan(q0.x, q0.y).x, plan(q0.x.add(1), q0.y).x, g.x), mix(plan(q0.x, q0.y.add(1)).x, plan(q0.x.add(1), q0.y.add(1)).x, g.x), g.y);
    const light: N = lamps.mul(u.add(v).mul(0.012)).add(vec3(1.12, 0.93, 0.66).mul(live.pow(1.3)).mul(0.011));
    // (the scene's fog takes `through` of it: in rain the drops send part of that on, as for the lamps)
    const kept: N = mix(1, pow(through.max(0.001), TOWN_LIGHT.rain - 1), uniforms.uWet);
    const share: N = c.z.mul(smoothstep(140, 420, range)).mul(uniforms.uIntensity.mul(1.25).min(1)).mul(ROOFS);
    return vec4(light.mul(kept).mul(uniforms.uIntensity).mul(TOWN_LIGHT.ground / ROOFS).add(vec3(...UNLIT)), share);
  })();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'city-ground';
  mesh.renderOrder = -0.5;
  mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}

export type { Uniforms as TownUniforms };
