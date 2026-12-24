import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, ceil, clamp, cos, dFdx, dFdy, exp, exp2, float, floor, fract, fwidth, log2, mat4, max, min, mix, modelWorldMatrix, normalWorldGeometry, positionLocal, positionWorld, renderGroup, select, sin, smoothstep,
  step, texture, uint, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { LAMP_GLINT } from '../render/lampFieldNode';
import { perObject } from '../render/ownRefresh';
import { whileProbing } from '../render/reflectionProbe';
import { retroreflective } from '../render/retroreflect';
import { layerTexture } from '../render/surfaceTextures';
import { wetness } from '../render/weather';
import { citySky } from '../render/cityLight';
import { FRONT, FRONTS, HAS, SKIN } from './fronts';
import ROOMS from './rooms.json';
import { PANE } from './shops';
import { SECOND, THIRD } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The walls of the city. A wall is one flat face; what is on it is worked out per pixel from its building's grid of
 * bays and storeys (`houses.ts`): windows set back into the wall, their frames, the rooms behind them (the view ray is
 * followed into a box and its end looked up in a picture of such a room, `tools/blender/city/interiors.py`), curtains,
 * and what the wall is clad with. The glass fronts of the shops and the boards with their names are faces of the same
 * mesh (`shops.ts`: FRONT.pane, FRONT.board), so a tile's fronts are one draw call. Everything thinner than a pixel is
 * averaged over the pixel (`train`: a row of openings, box-filtered), so a front a kilometre away keeps its brightness
 * and does not flicker.
 */

/** how the lights and the day look in it: set with the time of day (`City.setLook`), live for a probe */
export const FACADE = {
  /** radiance of a lit room's walls, and the share of rooms that are lit (× the front's own) */
  room: uniform(0.9), lit: uniform(1),
  /** light the sky sends into a room by day */
  sky: uniform(new THREE.Color(0, 0, 0)),
  /** lit signs and shop fronts */
  sign: uniform(1.6), shop: uniform(1.5),
  /** the great screens of light (`Visions.ts`): by day they have to be seen against the sky */
  vision: uniform(2),
  /** the street lamps' lenses, and their light on streets too far off for the lamp field */
  lens: uniform(0), street: uniform(0),
  /** a signal's lamp: by day it has to be seen against the sun */
  signal: uniform(3),
  /** in a tunnel: what its road and its walls send back to each other and up to the ceiling; the panes of its lights */
  bounced: uniform(0.1), tube: uniform(6),
};

/** a table all tiles read: one for the picture (`renderGroup`), where three.js would give every tile a copy and send each of them every frame */
const table = (rows: THREE.Vector4[]): N => (uniformArray(rows, 'vec4') as N).setGroup(renderGroup);
const TABLE = table(Array.from({ length: 14 }, (_, k) => FRONTS[k]).flat().map((v) => new THREE.Vector4(...(v as [number, number, number, number]))));

/**
 * The light that comes out of the rooms, from the rooms' picture: [its colour (brightness 1 on average over the kind),
 * what a white ceiling lamp in it instead of its warm ones makes of that] per room, the eight offices first, then the
 * sixteen homes; and the mean over each kind, for windows smaller than a pixel.
 */
const ROOM = (() => {
  const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const of = (kind: string) => {
    const list = ROOMS.filter((r) => r.kind === kind).map((r) => r.mean), level = list.reduce((s, m) => s + lum(m), 0) / list.length;
    return list.map((m) => ({ mean: m.map((c) => c / level), white: m.map((c) => (lum(m) / c) ** 0.55) }));
  };
  const offices = of('office'), homes = of('home'), v = (c: number[]) => new THREE.Vector4(c[0], c[1], c[2], 0);
  const average = (list: typeof homes, white: number) => [0, 1, 2].map((k) => list.reduce((s, r) => s + r.mean[k] * (1 + (r.white[k] - 1) * white), 0) / list.length);
  return {
    mean: table([...offices, ...homes].map((r) => v(r.mean))), white: table([...offices, ...homes].map((r) => v(r.white))),
    office: vec3(...(average(offices, 0) as [number, number, number])) as N, home: vec3(...(average(homes, 0.42) as [number, number, number])) as N,
  };
})();

/** 0 … 1 from whole numbers: the same on both backends */
const rnd = (a: N, b: N = 0, c: N = 0): N => {
  const h: N = uint(a).mul(uint(0x9e3779b1)).bitXor(uint(b).add(uint(0x7f4a7c15)).mul(uint(0x85ebca6b))).bitXor(uint(c).add(uint(0x2545f491)).mul(uint(0xc2b2ae35))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2c1b3c6d)));
  h.assign(h.bitXor(h.shiftRight(uint(12))).mul(uint(0x297a2d39)));
  h.assign(h.bitXor(h.shiftRight(uint(15))));
  return float(h.shiftRight(uint(8))).div(16777216);
};

/** how much of a pixel `w` wide at `x` lies in the openings a … b of a row with period p (box filter) */
const train = (x: N, w: N, p: N, a: N, b: N): N => {
  const I = (q: N): N => {
    const c: N = floor(q.div(p));
    return c.mul(b.sub(a)).add(clamp(q.sub(c.mul(p)).sub(a), 0, b.sub(a)));
  };
  const h: N = max(w, 1e-3);
  return I(x.add(h.mul(0.5))).sub(I(x.sub(h.mul(0.5)))).div(h);
};

const bit = (flags: N, b: number): N => step(0.5, fract(floor(flags.div(b).add(0.001)).mul(0.5)));

/** the reflections' faces are being drawn (`render/reflectionProbe.ts`): fewer tiles stand near there */
let mirroring = false;
whileProbing((on) => void (mirroring = on));

/** a sheet's tiles that are shown near are left out of the far picture (`userData.mask`, `.mirrored` in the reflections; a bit per tile) */
export const farMask = () => {
  const mask: N = perObject((sheet) => (mirroring ? sheet?.userData.mirrored : sheet?.userData.mask) ?? 0);
  const k: N = uint(attribute('tile', 'vec4').x.mul(255).add(0.5));
  const gone: N = uint(mask).shiftRight(k).bitAnd(uint(1)).greaterThan(uint(0));
  return select(gone, vec3(0, -9000, 0), positionLocal) as N;
};

export interface FacadeOptions {
  /** rooms behind the glass, joints, stains, shops and signs; else flat panes */
  near: boolean;
  /** the pictures of the signs and the rooms (`pictures.ts`) */
  signs?: THREE.Texture;
  names?: THREE.Texture;
  boards?: THREE.Texture;
  rooms?: THREE.Texture;
}

/** how the shops' frames are made, by PANE: [colour of the frames, m between the posts, a post's width] */
const FRAMES = table([new THREE.Vector4(0.3, 0.31, 0.32, 1.25), new THREE.Vector4(0.075, 0.04, 0.02, 0.92), new THREE.Vector4(0.3, 0.31, 0.31, 1), new THREE.Vector4(0.04, 0.042, 0.045, 2.1), new THREE.Vector4(0.2, 0.2, 0.2, 9)]);

/**
 * What a ray sees of a room: it enters at `p` (m from the room's lower left corner, in the pane) along `d` (right, up,
 * in); the room is `size` (w, h, depth). The rooms' picture holds each as seen from its axis, as far before the pane
 * as the room is deep: the back wall is the middle half of the cell. Returns the place in the cell, 0 … 1.
 */
const intoRoom = (p: N, d: N, size: N): N => {
  const far = (x: N, dx: N, w: N): N => select(dx.greaterThan(0), w.sub(x), x.negate()).div(select(abs(dx).lessThan(1e-3), select(dx.greaterThan(0), float(1e-3), float(-1e-3)), dx));
  const t: N = max(min(far(p.x, d.x, size.x), min(far(p.y, d.y, size.y), size.z.div(d.z))), 0).toVar();
  const at: N = p.add(d.xy.mul(t)).div(size.xy).sub(0.5), k: N = size.z.div(size.z.add(d.z.mul(t)));
  return clamp(at.mul(k).add(0.5), 0.004, 0.996);
};
/** the same, but no nearer to the cell's edge than half a texel of the smaller picture `lod` reads: beyond it lies the next room */
const inCell = (at: N, lod: N, w: N, h: N): N => {
  const half: N = exp2(ceil(lod)).mul(0.5), m: N = vec2(half.div(w), half.div(h));
  return clamp(at, m, vec2(1, 1).sub(m));
};
/** a lamp in the picture (it stops at white) shines */
const shine = (c: N): N => c.mul(smoothstep(0.82, 1, max(c.x, max(c.y, c.z))).mul(2.6).add(1));

export function facadeMaterial({ near, signs, names, boards, rooms }: FacadeOptions): MeshStandardNodeMaterial {
  const mat = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  mat.name = near ? 'city-walls' : 'city-walls-far';
  mat.userData.lampBeam = 1;
  mat.userData.lampGlint = LAMP_GLINT;
  // (what a board is painted on lies 4 mm behind it, and from 130 m on the depth cannot tell the two apart: they came
  // through each other in a pattern. So its points stand a little nearer on their way to the eye, which moves nothing
  // in the picture)
  if (!near) mat.positionNode = farMask();
  else mat.positionNode = positionLocal.add((cameraPosition as N).sub((modelWorldMatrix as N).mul(vec4(positionLocal, 1)).xyz).mul(step(abs((attribute('face', 'vec4') as N).x.sub(FRONT.board)), 0.5).mul(2.5e-4)));
  const macro = layerTexture('macro'), concrete = layerTexture('concrete_c');
  // (a cell of the rooms' picture in pixels: a shop or an office takes a quarter of its width, a home an eighth)
  const wide = ((rooms?.image as { width?: number } | undefined)?.width ?? 2048) / 4, tall = wide / 2;

  // [albedo, roughness], [emitted, metalness], [normal's slopes along and up, 0, 0], [the share of it that throws headlights back, 0, 0, 0]
  const surface = Fn(() => {
    const wall: N = attribute('wall', 'vec4'), face: N = attribute('face', 'vec4'), grid: N = attribute('grid', 'vec4');
    const u: N = wall.x.toVar(), v: N = wall.y.toVar(), L: N = wall.z;
    const front: N = floor(face.x.add(0.5)).toVar(), seed: N = floor(face.y.add(0.5)).toVar();
    const pu: N = fwidth(u).max(1e-5).toVar(), pv: N = fwidth(v).max(1e-5).toVar();
    const albedo: N = vec3(0.3, 0.3, 0.3).toVar(), rough: N = float(0.6).toVar(), metal: N = float(0).toVar(), emit: N = vec3(0, 0, 0).toVar(), slope: N = vec2(0, 0).toVar(), sheeting: N = float(0).toVar();

    // ---- the view ray in the wall's own frame: right, up, in
    const nor: N = normalWorldGeometry;
    const eye: N = positionWorld.sub(cameraPosition).normalize();
    const d: N = vec3(eye.x.mul(nor.z).sub(eye.z.mul(nor.x)), eye.y, max(eye.x.mul(nor.x).add(eye.z.mul(nor.z)).negate(), 0.04)).toVar();
    const facing: N = clamp(d.z, 0, 1);

    const wallFace = () => {
      const bays: N = floor(face.z.add(0.5)), storeys: N = floor(face.w.add(0.5));
      const ground: N = grid.x, storey: N = grid.y, has: N = floor(grid.z.add(0.5)), packed: N = floor(grid.w.add(0.5));
      // 5:6:5 → linear, near enough
      const rgb: N = vec3(floor(packed.div(2048)).div(31), fract(floor(packed.div(32)).div(64)).mul(64 / 63), fract(packed.div(32)).mul(32 / 31));
      const paint: N = rgb.mul(rgb.mul(rgb.mul(0.305).add(0.682)).add(0.0125)).toVar();
      const row0: N = TABLE.element(int4(front, 0)), row1: N = TABLE.element(int4(front, 1)), row2: N = TABLE.element(int4(front, 2)), row3: N = TABLE.element(int4(front, 3));

      // ---- which bay and storey
      const upper: N = step(ground, v).toVar();
      // (the storeys that have windows: all but the ground floor, a home's that too)
      const open: N = max(upper, bit(has, HAS.home)).toVar();
      const bw: N = L.div(bays).toVar();
      const col: N = clamp(floor(u.div(bw)), 0, bays.sub(1)).toVar();
      const row: N = upper.mul(floor(v.sub(ground).div(storey)).add(1)).toVar();
      const y0: N = select(upper.greaterThan(0.5), ground.add(row.sub(1).mul(storey)), float(0)).toVar(), h: N = select(upper.greaterThan(0.5), storey, ground).toVar();
      const fx: N = u.sub(col.mul(bw)).toVar(), fy: N = v.sub(y0).toVar();
      const cell: N = seed.mul(97).add(col).toVar();
      const roofed: N = step(row, storeys.sub(0.5)).mul(step(0, v)).toVar();

      // ---- cladding
      const clad: N = row3.x.toVar();
      rough.assign(row3.z), albedo.assign(paint);
      const slow: N = texture(macro, vec2(u.div(17), v.div(23)).add(seed.mul(0.37))).toVar();
      const run: N = texture(macro, vec2(u.div(2.1), v.div(37)).add(seed.mul(0.71))).toVar();
      albedo.mulAssign(slow.r.mul(0.2).add(0.88));
      const age: N = rnd(seed, 3).mul(0.75).add(0.25).toVar();
      if (near) {
        const joint = (x: N, p: number | N, w: number, px: N): N => float(1).sub(train(x, px, float(p), float(w), float(p)));
        /** the height over some floor's level */
        const up: N = v.sub(ground).add(storey.mul(40)).toVar();
        If(clad.equal(1), () => {
          // small glazed tiles, two in a row with a joint between
          const row2: N = floor(v.div(0.05)), odd: N = fract(row2.mul(0.5)).mul(0.1);
          const seen: N = smoothstep(0.035, 0.008, max(pu, pv));
          const tone: N = rnd(floor(u.add(odd).div(0.1)).add(4096), row2.add(4096), seed);
          albedo.mulAssign(mix(1, tone.mul(0.16).add(0.92), seen));
          const j: N = max(joint(u.add(odd), 0.1, 0.007, pu), joint(v, 0.05, 0.007, pv));
          // (the wall can move at every floor and every other bay: a sealed joint)
          const wide: N = max(joint(up, storey, 0.016, pv), joint(u, bw.mul(2), 0.016, pu));
          albedo.mulAssign(float(1).sub(j.mul(0.45)).mul(float(1).sub(wide.mul(0.3))));
          rough.assign(mix(rough, 0.9, max(j, wide)));
        }).ElseIf(clad.equal(2), () => {
          const j: N = max(joint(v, 0.152, 0.01, pv).mul(0.8), joint(u, 3.03, 0.012, pu));
          albedo.mulAssign(float(1).sub(j.mul(0.5)));
          slope.y.assign(smoothstep(0.03, 0.006, pv).mul(fract(v.div(0.152)).sub(0.5).mul(0.12)));
        }).ElseIf(clad.equal(3), () => {
          const c: N = texture(concrete, vec2(u, v).div(2.4)).rgb;
          albedo.assign(c.mul(0.42).mul(slow.r.mul(0.3).add(0.85)));
          const j: N = max(joint(u, 1.8, 0.012, pu), joint(v, 0.9, 0.012, pv));
          albedo.mulAssign(float(1).sub(j.mul(0.4)));
        }).ElseIf(clad.equal(4), () => {
          const j: N = max(float(1).sub(train(u, pu, bw, float(0.012), bw)), joint(v.sub(ground).add(200), 0.9, 0.012, pv));
          albedo.mulAssign(float(1).sub(j.mul(0.55)));
          rough.addAssign(run.b.sub(0.5).mul(0.14));
        }).ElseIf(clad.equal(7), () => {
          const c: N = texture(concrete, vec2(u, v).div(3.1).add(0.3)).r.toVar(), skin: N = floor(has.div(HAS.skin)).toVar();
          If(skin.equal(SKIN.panels), () => {
            const j: N = max(joint(u, 0.6, 0.01, pu).mul(0.8), joint(up, storey, 0.016, pv)), tone: N = rnd(floor(u.div(0.6)).add(4096), row, seed);
            albedo.mulAssign(c.mul(0.2).add(0.9).mul(mix(1, tone.mul(0.07).add(0.965), smoothstep(0.3, 0.1, pu))).mul(float(1).sub(j.mul(0.42))));
          }).ElseIf(skin.equal(SKIN.sprayed), () => {
            const j: N = max(joint(up, storey, 0.022, pv), joint(u, bw, 0.02, pu));
            albedo.mulAssign(c.mul(0.3).add(0.85).mul(float(1).sub(j.mul(0.4))));
          }).ElseIf(skin.equal(SKIN.cast), () => {
            // (the forms' joints, a joint at every storey, the holes their ties have left)
            const j: N = max(max(joint(u, 1.8, 0.008, pu), joint(up, 0.9, 0.008, pv)).mul(0.6), joint(up, storey, 0.02, pv));
            const tie: N = vec2(fract(u.div(0.6)).sub(0.5).mul(0.6), fract(up.div(0.45)).sub(0.5).mul(0.45)).length();
            albedo.mulAssign(c.mul(0.75).add(0.58).mul(float(1).sub(j.mul(0.5))).mul(float(1).sub(smoothstep(0.018, 0.011, tie).mul(smoothstep(0.022, 0.008, max(pu, pv))).mul(0.6))));
          }).ElseIf(skin.equal(SKIN.sheets), () => {
            // (ribs every 13 cm, a lap every nine of them, a row of sheets every 2.4 m)
            const rib: N = fract(u.div(0.13)).toVar(), seen: N = smoothstep(0.06, 0.015, pu);
            slope.x.assign(smoothstep(0.08, 0.16, rib).sub(smoothstep(0.24, 0.32, rib)).sub(smoothstep(0.58, 0.66, rib)).add(smoothstep(0.74, 0.82, rib)).mul(-0.55).mul(seen));
            albedo.mulAssign(float(1).sub(max(joint(u, 1.17, 0.012, pu), joint(up, 2.4, 0.014, pv)).mul(0.4)).mul(smoothstep(0.24, 0.32, rib).mul(smoothstep(0.66, 0.58, rib)).mul(seen).mul(0.12).add(0.94)));
            albedo.assign(mix(albedo, vec3(0.16, 0.085, 0.05), smoothstep(0.62, 0.82, run.b.mul(0.65).add(slow.g.mul(0.35))).mul(age).mul(0.75)));
            rough.assign(0.5);
          }).Else(() => {
            albedo.mulAssign(c.mul(0.35).add(0.8));
          });
        });
        // rain has run down from the top; the foot is splashed
        const streak: N = smoothstep(0.5, 0.85, run.g.mul(0.72).add(slow.b.mul(0.28))).mul(age);
        const foot: N = smoothstep(0.9, 0, v.add(run.r.sub(0.5).mul(0.7))).mul(age);
        albedo.mulAssign(float(1).sub(streak.mul(select(clad.equal(5), float(0.08), float(0.3)))).mul(float(1).sub(foot.mul(0.35))));
      }
      // a slab's edge shows as a paler line at each floor
      const band: N = row3.y;
      const floorLine: N = train(v.sub(ground).add(storey.mul(40)), pv, storey, float(0), max(band, 1e-3)).mul(step(1e-3, band)).mul(upper);
      albedo.assign(mix(albedo, vec3(0.42, 0.41, 0.39), floorLine.mul(0.55)));
      metal.assign(select(clad.equal(5), float(0.45), float(0)));
      // (the opaque glass of a curtain wall in front of its floors)
      If(clad.equal(5), () => {
        albedo.assign(mix(paint, vec3(0.05, 0.06, 0.07), 0.7));
      });

      // ---- the windows of the upper floors
      const m0: N = row0.x, m1: N = bw.sub(row0.y), sill: N = row0.z, head: N = h.sub(row0.w);
      const there: N = step(rnd(cell, row, 11), row3.w).mul(roofed).mul(open).mul(step(0.5, m1.sub(m0))).toVar();
      // (bigger than the pixel: this one's own; smaller: the share of them)
      const blur: N = smoothstep(0.35, 0.9, max(pu.div(bw), pv.div(h))).toVar();
      const over: N = mix(v.add(h.mul(40)), v.sub(ground).add(storey.mul(40)), upper);
      const cover: N = train(u, pu, bw, m0, m1).mul(train(over, pv, h, sill, max(head, sill))).mul(open).mul(roofed).toVar();
      const share: N = cover.mul(mix(there, row3.w, blur)).toVar(), mark: N = float(0).toVar();
      if (near) {
        // ---- what the rain washes off a sill runs down the wall from its ends
        const under: N = step(fy, sill).toVar(), its: N = row.add(1).sub(under).toVar(), drop: N = select(under.greaterThan(0.5), sill.sub(fy), h.sub(fy).add(sill)).toVar();
        const sills: N = step(rnd(cell, its, 11), row3.w).mul(step(its, storeys.sub(0.5))).mul(open).mul(step(0.5, m1.sub(m0))).mul(select(clad.greaterThan(3.5).and(clad.lessThan(5.5)), float(0), float(1)));
        const ends: N = smoothstep(0.12, 0.01, abs(fx.sub(m0).sub(0.06))).add(smoothstep(0.12, 0.01, abs(m1.sub(fx).sub(0.06)))), between: N = step(m0, fx).mul(step(fx, m1));
        const wash: N = exp(drop.div(-1.1)).mul(ends).mul(0.5).add(exp(drop.div(-0.4)).mul(between).mul(0.2)).mul(run.r.mul(1.3).add(0.25)).mul(sills).mul(age);
        albedo.mulAssign(float(1).sub(clamp(wash, 0, 0.65)));
        // ---- beside a window the round hood of the room's fan, and what has run out of it
        const q: N = vec2(fx.sub(m0).add(0.27), fy.sub(h).add(0.44)).toVar(), off: N = q.length().toVar();
        const hood: N = step(0.49, m0).mul(step(row2.w, 2.5)).mul(step(rnd(cell, row, 51), 0.6)).mul(roofed).mul(open).mul(smoothstep(0.07, 0.025, max(pu, pv))).toVar();
        const soot: N = smoothstep(0.06, 0.01, abs(q.x)).mul(step(q.y, -0.05)).mul(exp(q.y.add(0.05).div(0.8))).mul(0.45).mul(age).add(smoothstep(0.13, 0.075, vec2(q.x.sub(0.015), q.y.add(0.05)).length()).mul(0.4));
        albedo.mulAssign(float(1).sub(soot.mul(hood)));
        const disc: N = smoothstep(float(0.075).add(pu.mul(0.5)), float(0.075).sub(pu.mul(0.5)), off).mul(hood);
        albedo.assign(mix(albedo, mix(vec3(0.03, 0.03, 0.03), vec3(0.42, 0.42, 0.41), smoothstep(-0.045, -0.02, q.y)), disc)), rough.assign(mix(rough, 0.4, disc));
      }

      const litShare: N = row2.x.mul(FACADE.lit);
      // offices are lit floor by floor, homes one by one
      const office: N = step(2.5, row2.w);
      const room: N = floor(col.div(row2.w)).toVar();
      const lamp: N = mix(step(rnd(seed.mul(97).add(room), row, 21), litShare), step(rnd(seed, row, 22), litShare).mul(step(rnd(seed.mul(97).add(room), row, 23), 0.88)), office).toVar();
      // which of the picture's rooms it is; some homes have a white ceiling lamp instead of the picture's warm ones
      const which: N = floor(rnd(seed.mul(97).add(room), row, 31).mul(mix(float(16), float(8), office))).toVar(), known: N = which.add(mix(float(8), float(0), office)).toInt();
      const tint: N = mix(vec3(1, 1, 1), ROOM.white.element(known).xyz, step(rnd(seed.mul(97).add(room), row, 24), row2.y.add(0.2)).mul(float(1).sub(office))).toVar();
      // (no two rooms are equally bright: a lamp by the bed, a full ceiling of tubes)
      const strength: N = rnd(seed.mul(97).add(room), row, 25), level: N = strength.mul(strength).mul(1.15).add(0.3).toVar(), light: N = (ROOM.mean.element(known).xyz as N).mul(tint).toVar();

      const glass: N = vec3(0, 0, 0).toVar();
      If(share.greaterThan(0.004), () => {
        const average: N = mix(ROOM.home, ROOM.office, office).mul(litShare).mul(FACADE.room).mul(0.34).add(FACADE.sky.mul(0.05));
        if (!near) {
          glass.assign(mix(light.mul(level).mul(lamp).mul(FACADE.room).mul(0.55).add(FACADE.sky.mul(0.05)), average, blur));
          return;
        }
        // where the ray meets the pane, set back in the wall; what of the opening is its side
        const back: N = row1.x.div(d.z);
        const gx: N = fx.add(d.x.mul(back)).toVar(), gy: N = fy.add(d.y.mul(back)).toVar();
        const inX: N = min(gx.sub(m0), m1.sub(gx)), inY: N = min(gy.sub(sill), head.sub(gy));
        const pane: N = smoothstep(pu.mul(-0.5), pu.mul(0.5), inX).mul(smoothstep(pv.mul(-0.5), pv.mul(0.5), inY)).mul(float(1).sub(blur)).add(blur).toVar();
        // frames: round the opening and between the panes
        const pw: N = m1.sub(m0).div(row1.z), fw: N = row1.y;
        const inPane: N = abs(fract(gx.sub(m0).div(pw)).sub(0.5)).mul(-1).add(0.5).mul(pw);
        const frame: N = float(1).sub(smoothstep(fw.sub(pu.mul(0.5)), fw.add(pu.mul(0.5)), min(inPane, inY))).mul(smoothstep(0.09, 0.03, pu)).mul(step(1e-3, fw)).toVar();

        // ---- the room behind it: one of the picture's, offices across several bays, a home's behind each window
        const span: N = row2.w.mul(bw), rx: N = gx.add(col.sub(room.mul(row2.w)).mul(bw)).toVar();
        const at: N = intoRoom(vec2(rx, gy), d, vec3(span, h, mix(float(4), float(8), office))).toVar();
        const across: N = mix(float(8), float(4), office), at0: N = vec2(fract(which.div(across)), mix(float(6), float(4), office).add(floor(which.div(across))).div(8));
        const cw: N = mix(float(wide / 2), float(wide), office), lod: N = max(log2(max(pu.div(span).mul(cw), pv.div(h).mul(tall))).sub(0.3), 0).toVar();
        at.assign(inCell(at, lod, cw, float(tall)));
        const picture: N = shine((texture(rooms!, vec2(at0.x.add(at.x.div(across)), float(1).sub(at0.y).sub(float(1).sub(at.y).div(8)))) as N).level(lod).rgb).toVar();
        const lampLight: N = level.mul(lamp).mul(FACADE.room).toVar();
        const seen: N = picture.mul(tint).mul(lampLight.mul(1.7).add(FACADE.sky.mul(0.12))).toVar();

        // curtains and blinds stand just behind the pane
        const drawn: N = step(rnd(cell, row, 41), row2.z), part: N = rnd(cell, row, 42);
        const aside: N = abs(gx.sub(m0.add(m1).mul(0.5))).div(m1.sub(m0).mul(0.5));
        const cloth: N = mix(step(part.mul(1.4).sub(0.25), aside), step(head.sub(head.sub(sill).mul(part.mul(0.85).add(0.1))), gy), office).mul(drawn).toVar();
        const fold: N = mix(sin(gx.mul(38).add(part.mul(20))).mul(0.16).add(0.84), smoothstep(0.02, 0.06, pv).mul(0.12).add(sin(gy.mul(80)).mul(0.12).mul(smoothstep(0.05, 0.02, pv))).add(0.84), office);
        const linen: N = mix(vec3(0.72, 0.68, 0.6), vec3(0.62, 0.52, 0.42), step(0.7, part)).mul(fold);
        // (lit from the room's middle: brighter towards the top, darker at the sides)
        const curtain: N = linen.mul(mix(vec3(1, 1, 1), ROOM.mean.element(known).xyz, 0.6).mul(tint).mul(lampLight).mul(gy.div(h).mul(0.35).add(0.24)).mul(float(1).sub(aside.mul(aside).mul(0.35))).add(FACADE.sky.mul(0.2)));
        seen.assign(mix(seen, curtain, cloth));
        glass.assign(mix(seen, average, blur));
        // (the pane reflects more the flatter one looks at it, and shows less of the room)
        glass.mulAssign(float(1).sub(float(1).sub(facing).pow(5).mul(0.9)));

        const side: N = albedo.mul(0.42);
        const open: N = float(1).sub(pane);
        albedo.assign(mix(albedo, side, share.mul(open)));
        const steel: N = mix(vec3(0.05, 0.05, 0.052), vec3(0.42, 0.42, 0.41), step(0.55, rnd(seed, 5)));
        const clear: N = share.mul(pane).toVar();
        albedo.assign(mix(albedo, steel, clear.mul(frame)));
        rough.assign(mix(rough, 0.45, clear.mul(frame)));
        share.assign(clear.mul(float(1).sub(frame)));
        // the way in for the fire brigade: from the third floor to 31 m a red triangle on a pane every ten metres
        const every: N = max(floor(float(10).div(bw).add(0.5)), 1), its: N = step(abs(col.sub(every.mul(floor(col.div(every)))).sub(floor(rnd(seed, 53).mul(every)))), 0.5);
        const t: N = vec2(gx.sub(m0).sub(pw.mul(0.5)), gy.sub(max(sill, 0.5)).sub(0.42)).toVar();
        const in3: N = min(float(0.058).sub(t.y), t.y.add(0.115).mul(0.5).sub(abs(t.x).mul(0.866)));
        mark.assign(smoothstep(pu.mul(-0.5), pu.mul(0.5), in3).mul(its).mul(bit(has, HAS.street)).mul(step(1.5, row)).mul(step(v, 31)).mul(share).mul(smoothstep(0.12, 0.05, pu)));
      });
      // glass: dark, smooth, a coated one mirrors like metal
      const mirror: N = row1.w;
      albedo.assign(mix(albedo, mix(vec3(0.012, 0.014, 0.015), vec3(0.32, 0.38, 0.42), mirror), share));
      metal.assign(mix(metal, mirror, share));
      rough.assign(mix(rough, 0.07, share));
      emit.addAssign(glass.mul(share).mul(float(1).sub(mirror.mul(0.35))).mul(float(1).sub(mark)));
      albedo.assign(mix(albedo, vec3(0.5, 0.012, 0.014), mark)), metal.mulAssign(float(1).sub(mark)), rough.assign(mix(rough, 0.35, mark)), sheeting.assign(mark.mul(0.35));
      // (further off than the lamp field reaches: the street's light on the lower storeys)
      if (!near) emit.addAssign(albedo.mul(FACADE.street).mul(exp(v.max(0).div(-13))).mul(0.8));

      // ---- the ground floor from further off: a band of light under a band of signs (near, `shops.ts` builds it)
      if (!near) If(upper.lessThan(0.5).and(v.greaterThan(0)), () => {
        const shop: N = bit(has, HAS.shop), lobby: N = bit(has, HAS.lobby), shut: N = bit(has, HAS.shutter), lively: N = bit(has, HAS.lively);
        const unit: N = max(L.div(max(floor(L.div(5.6).add(0.5)), 1)), 1.5).toVar(), n: N = floor(u.div(unit)).toVar(), x: N = u.sub(n.mul(unit)).toVar(), id: N = seed.mul(31).add(n).toVar();
        const fascia: N = ground.sub(0.95), open: N = max(shop, max(lobby, shut));
        const hole: N = smoothstep(pu.negate(), pu, min(x.sub(0.16), unit.sub(0.16).sub(x))).mul(smoothstep(pv.negate(), pv, min(v.sub(0.12), min(fascia, 2.9).sub(v)))).mul(open);
        const hue: N = rnd(id, 7), pick: N = rnd(id, 8);
        const board: N = mix(mix(vec3(0.45, 0.06, 0.04), vec3(0.04, 0.12, 0.38), step(0.25, hue)), mix(mix(vec3(0.6, 0.36, 0.04), vec3(0.05, 0.26, 0.12), step(0.6, hue)), vec3(0.62, 0.6, 0.55), step(0.75, hue)), step(0.5, hue)).toVar();
        const onBoard: N = max(shop, shut).mul(smoothstep(pv.negate(), pv, v.sub(fascia))).mul(smoothstep(pv.negate(), pv, ground.sub(0.12).sub(v))).mul(smoothstep(pu.negate(), pu, min(x.sub(0.06), unit.sub(0.06).sub(x))));
        albedo.assign(mix(albedo, board, onBoard));
        emit.addAssign(board.mul(FACADE.sign).mul(onBoard).mul(step(pick, lively.mul(0.45).add(0.4))).mul(float(1).sub(shut)));
        const glow: N = mix(vec3(1, 0.74, 0.46), vec3(0.95, 0.98, 1), step(0.45, rnd(id, 9)));
        albedo.assign(mix(albedo, mix(vec3(0.02, 0.02, 0.02), vec3(0.3, 0.3, 0.3), shut), hole));
        emit.addAssign(glow.mul(FACADE.shop).mul(0.34).mul(hole).mul(float(1).sub(shut)));
      });
      const wet: N = wetness;
      albedo.mulAssign(float(1).sub(wet.mul(0.25).mul(float(1).sub(share))));
      rough.mulAssign(float(1).sub(wet.mul(0.3)));
    };
    if (!near) wallFace();
    else {
      // (set, not only declared: three.js does not see what only `grad` uses and would make it inside the first branch)
      const place: N = vec2(u, v).toVar(), dx: N = vec2(0, 0).toVar(), dy: N = vec2(0, 0).toVar();
      dx.assign(dFdx(place)), dy.assign(dFdy(place));
      If(front.equal(FRONT.board), () => {
        // ---- a board: a cell of one of the three pictures, lit from within; or the sheeting of a traffic sign
        const c: N = vec3(0).toVar(), lit: N = face.z;
        If(u.greaterThan(THIRD - 0.5), () => {
          c.assign((texture(boards!, vec2(u.sub(THIRD), v)) as N).grad(dx, dy).rgb);
        }).ElseIf(u.greaterThan(SECOND - 0.5), () => {
          c.assign((texture(names!, vec2(u.sub(SECOND), v)) as N).grad(dx, dy).rgb);
        }).Else(() => {
          c.assign((texture(signs!, place) as N).grad(dx, dy).rgb);
        });
        albedo.assign(c.mul(0.75)), rough.assign(0.32);
        emit.assign(c.mul(max(lit, 0)).mul(FACADE.sign));
        sheeting.assign(step(lit, -0.5));
      }).ElseIf(front.equal(FRONT.pane), () => {
        // ---- a shop's glass front, or its shutter
        const w: N = wall.z, h: N = wall.w, shop: N = floor(face.z.add(0.5)), made: N = floor(face.w.add(0.5)).toVar(), light: N = grid.x;
        const kit: N = FRAMES.element(made.toInt()).toVar(), slatted: N = made.equal(PANE.shutter), airy: N = step(3.5, made);
        const m: N = max(floor(w.div(kit.w).add(0.5)), 1), pitch: N = w.div(m).toVar(), bay: N = floor(u.div(pitch)).toVar(), x: N = u.sub(bay.mul(pitch)).toVar();
        // one room behind the front, or several side by side behind a long one
        const parts: N = max(floor(w.div(7.5).add(0.6)), 1), span: N = w.div(parts), k: N = clamp(floor(u.div(span)), 0, parts.sub(1)), W: N = max(span, 3.6), rx: N = u.sub(k.mul(span)).add(W.sub(span).mul(0.5));
        const at: N = intoRoom(vec2(rx, v), d, vec3(W, h, 5.5)).toVar(), lod: N = max(log2(max(pu.div(W).mul(wide), pv.div(h).mul(tall))).sub(0.4), 0).toVar();
        at.assign(inCell(at, lod, float(wide), float(tall)));
        const picture: N = shine((texture(rooms!, vec2(fract(shop.div(4)).add(at.x.div(4)), float(1).sub(floor(shop.div(4)).add(float(1).sub(at.y)).div(8)))) as N).level(lod).rgb).toVar();
        const seen: N = picture.mul(FACADE.shop.mul(light).mul(1.9).add(FACADE.sky.mul(0.16))).mul(rnd(seed, 61).mul(0.5).add(0.75)).toVar();
        // frames: posts, a rail over the doors, the foot; a lattice of wood before some panes
        const line = (q: N, half: N, px: N): N => float(1).sub(smoothstep(half.sub(px.mul(0.5)), half.add(px.mul(0.5)), q)).mul(min(half.mul(2).div(px), 1));
        const post: N = select(made.equal(PANE.hall), float(0.012), float(0.028));
        const edge: N = min(x, pitch.sub(x)), rail: N = min(abs(v.sub(2.12)), min(v, h.sub(v)));
        const frame: N = max(line(edge, post, pu), line(rail, select(made.equal(PANE.hall), float(0.012), float(0.034)), pv)).mul(float(1).sub(airy)).toVar();
        const some: N = step(rnd(seed, bay, 62), 0.45).mul(made.equal(PANE.lattice).select(float(1), float(0)));
        frame.assign(max(frame, line(abs(fract(x.div(0.11)).sub(0.5)).mul(0.11), float(0.013), pu).mul(some).mul(step(0.6, v)).mul(step(v, 2.1))));
        // papers on some panes: a menu, a notice, an offer
        const px0: N = pitch.mul(rnd(seed, bay, 63).mul(0.3).add(0.12)), size: N = rnd(seed, bay, 64).mul(0.16).add(0.24), py0: N = rnd(seed, bay, 65).mul(0.5).add(0.75);
        const q: N = vec2(x.sub(px0), v.sub(py0)).div(size), paper: N = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)).mul(step(rnd(seed, bay, 66), 0.32)).mul(step(made, 1.5)).toVar();
        const tile: N = floor(rnd(seed, bay, 67).mul(32));
        const sheet: N = (texture(signs!, vec2(fract(tile.div(16)).add(clamp(q.x, 0.02, 0.98).div(16)), float(1).sub(float(1664).add(floor(tile.div(16)).mul(128)).add(float(1).sub(clamp(q.y, 0.02, 0.98)).mul(128)).div(2048)))) as N).grad(dx.div(size.mul(16)), dy.div(size.mul(16))).rgb;
        const slats: N = sin(v.mul(78)).mul(smoothstep(0.05, 0.012, pv)), stain: N = texture(macro, vec2(u.div(3), v.div(5)).add(seed.mul(0.31))).r;
        If(slatted, () => {
          albedo.assign(vec3(0.33, 0.34, 0.34).mul(slats.mul(0.12).add(0.9)).mul(stain.mul(0.5).add(0.7)).mul(rnd(seed, 71).mul(0.5).add(0.6)));
          rough.assign(0.5), metal.assign(0.25), slope.y.assign(cos(v.mul(78)).mul(0.25).mul(smoothstep(0.05, 0.012, pv)));
        }).Else(() => {
          const solid: N = max(frame, paper);
          albedo.assign(mix(mix(vec3(0.012, 0.013, 0.014), kit.xyz, frame), sheet.mul(0.7), paper));
          rough.assign(mix(mix(float(0.05), float(1), airy), 0.5, solid));
          emit.assign(mix(seen.mul(float(1).sub(frame)).mul(float(1).sub(float(1).sub(facing).pow(5).mul(float(1).sub(airy)).mul(0.9))), sheet.mul(FACADE.shop).mul(light).mul(0.22), paper));
        });
      }).Else(wallFace);
    }
    return mat4(vec4(albedo, clamp(rough, 0.05, 1)), vec4(emit, metal), vec4(slope, 0, 0), vec4(sheeting, 0, 0, 0));
  })().toVar('cityWall') as N;

  mat.colorNode = vec4(surface.element(0).xyz, 1);
  mat.roughnessNode = surface.element(0).w;
  mat.emissiveNode = surface.element(1).xyz;
  mat.metalnessNode = surface.element(1).w;
  if (near) {
    mat.aoNode = citySky();
    retroreflective(mat, 'sheet', surface.element(3).x);
    const g: N = normalWorldGeometry, s: N = surface.element(2).xy;
    mat.normalNode = (g.add(vec3(g.z, 0, g.x.negate()).mul(s.x)).add(vec3(0, s.y, 0)).normalize() as N).transformDirection(cameraViewMatrix);
  }
  return mat;
}
/** the table's row `k` of a front */
const int4 = (front: N, k: number): N => front.mul(4).add(k).toInt();
