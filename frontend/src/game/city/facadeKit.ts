import * as THREE from 'three';
import { abs, clamp, ceil, exp, exp2, float, floor, fract, max, min, mix, property, select, smoothstep, step, uint, uniform, vec2, vec3 } from 'three/tsl';
import { renderTable } from '../render/renderTable';
import { FRONTS } from './fronts';
import ROOMS from './rooms.json';
import { STREET, WHITE, strengthOf } from './rooms/fronts';

// What the facade's shader is put together from: the numbers of the time of day, the tables, dice, box filters and the way
// a view ray takes into a room (`facade.ts` the fronts and boards, `wallFace.ts` the walls, `streetMirror.ts` what a pane shows).

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** how the lights and the day look in it: set with the time of day (`City.setLook`), live for a probe */
export const FACADE = {
  /** radiance of a lit room's walls, and the share of rooms that are lit (× the front's own) */
  room: uniform(0.9), lit: uniform(1),
  /** light the sky sends into a room by day */
  sky: uniform(new THREE.Color(0, 0, 0)),
  /** the way to the sun or moon, and the sun's light on what faces it (0 by night) */
  key: uniform(new THREE.Vector3(0, 1, 0)), sun: uniform(new THREE.Color(0, 0, 0)),
  /** lit signs and shop fronts */
  sign: uniform(1.6), shop: uniform(1.5),
  /** 1 by day */
  day: uniform(0),
  /** the great screens of light (`Visions.ts`): by day they have to be seen against the sky */
  vision: uniform(2),
  /** the street lamps' lenses, and their light on streets too far off for the lamp field */
  lens: uniform(0), street: uniform(0),
  /** what the whole lit town throws on its walls by night, over the lamps too (no light of the scene stands for it) */
  glow: uniform(0),
  /** a signal's lamp: by day it has to be seen against the sun */
  signal: uniform(3),
  /** in a tunnel: what its road and its walls send back to each other and up to the ceiling; the panes of its lights */
  bounced: uniform(0.1), tube: uniform(6),
};

/** the town's light on a wall `v` m over the street: little between the houses, all of it over their roofs, less again far up */
export const townGlow = (v: N): N => vec3(1, 0.83, 0.62).mul(FACADE.glow as N).mul(smoothstep(0, 24, v).mul(0.8).add(0.2)).mul(exp(max(v, 0).div(-160)).mul(0.7).add(0.3));

/** a table all tiles read: one for the picture (`renderGroup`), where three.js would give every tile a copy and send each of them every frame */
export const table = renderTable;
export const TABLE = table(Array.from({ length: 17 }, (_, k) => FRONTS[k] ?? FRONTS[0]).flat().map((v) => new THREE.Vector4(...(v as [number, number, number, number]))));

const STRENGTH = table(WHITE.map((w, c) => new THREE.Vector4(strengthOf(c, false), strengthOf(c, true), STREET / w, 0)));
/** a shop's or a hall's light against its picture's (`rooms/fronts.ts` `strengthOf`), and what the street sends in by night, in its picture's measure (`STREET`) */
export const roomStrength = (cell: N): N => {
  const k: N = STRENGTH.element(cell).toVar();
  return vec2(mix(k.x, k.y, FACADE.day as N), k.z.mul(float(1).sub(FACADE.day as N)));
};

/**
 * The light that comes out of the rooms, from the rooms' picture: [its colour (brightness 1 on average over the kind),
 * what a white ceiling lamp in it instead of its warm ones makes of that] per room, the eight offices first, then the
 * sixteen homes; and the mean over each kind, for windows smaller than a pixel.
 */
export const ROOM = (() => {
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
export const rnd = (a: N, b: N = 0, c: N = 0): N => {
  const h: N = uint(a).mul(uint(0x9e3779b1)).bitXor(uint(b).add(uint(0x7f4a7c15)).mul(uint(0x85ebca6b))).bitXor(uint(c).add(uint(0x2545f491)).mul(uint(0xc2b2ae35))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x2c1b3c6d)));
  h.assign(h.bitXor(h.shiftRight(uint(12))).mul(uint(0x297a2d39)));
  h.assign(h.bitXor(h.shiftRight(uint(15))));
  return float(h.shiftRight(uint(8))).div(16777216);
};

/** how much of a pixel `w` wide at `x` lies in the openings a … b of a row with period p (box filter) */
export const train = (x: N, w: N, p: N, a: N, b: N): N => {
  const I = (q: N): N => {
    const c: N = floor(q.div(p));
    return c.mul(b.sub(a)).add(clamp(q.sub(c.mul(p)).sub(a), 0, b.sub(a)));
  };
  const h: N = max(w, 1e-3);
  return I(x.add(h.mul(0.5))).sub(I(x.sub(h.mul(0.5)))).div(h);
};

/** e^(−x²): never `pow`, which knows no numbers below 0 */
export const bell = (x: N): N => exp((x.mul(x) as N).negate());

export const bit = (flags: N, b: number): N => step(0.5, fract(floor(flags.div(b).add(0.001)).mul(0.5)));

/**
 * What a ray sees of a room: it enters at `p` (m from the room's lower left corner, in the pane) along `d` (right, up,
 * in); the room is `size` (w, h, depth). The rooms' picture holds each as seen from its axis, as far before the pane
 * as the room is deep: the back wall is the middle half of the cell. Returns the place in the cell, 0 … 1.
 */
/** how far behind the pane the ray last asked for ends (m; 0: nothing asked): a room's picture is gathered over time as what stands there (`facade.ts`) */
export const roomWay = property('float', 'roomWay') as N;
export const intoRoom = (p: N, d: N, size: N): N => {
  const far = (x: N, dx: N, w: N): N => select(dx.greaterThan(0), w.sub(x), x.negate()).div(select(abs(dx).lessThan(1e-3), select(dx.greaterThan(0), float(1e-3), float(-1e-3)), dx));
  const t: N = max(min(far(p.x, d.x, size.x), min(far(p.y, d.y, size.y), size.z.div(d.z))), 0).toVar();
  roomWay.assign(t);
  const at: N = p.add(d.xy.mul(t)).div(size.xy).sub(0.5), k: N = size.z.div(size.z.add(d.z.mul(t)));
  return clamp(at.mul(k).add(0.5), 0.004, 0.996);
};
/** the same, but no nearer to the cell's edge than half a texel of the smaller picture `lod` reads: beyond it lies the next room */
export const inCell = (at: N, lod: N, w: N, h: N): N => {
  const half: N = exp2(ceil(lod)).mul(0.5), m: N = vec2(half.div(w), half.div(h));
  return clamp(at, m, vec2(1, 1).sub(m));
};
/** a lamp in the picture (it stops at white) shines */
export const shine = (c: N): N => c.mul(smoothstep(0.82, 1, max(c.x, max(c.y, c.z))).mul(2.6).add(1));

/** the way to the sun or moon in the frame of a wall that looks along `nor`: along it, up, out */
export const keyOn = (nor: N): N => {
  const k: N = FACADE.key;
  return vec3(k.x.mul(nor.z).sub(k.z.mul(nor.x)), k.y, k.dot(nor));
};

/** the table's row `k` of a front */
export const int4 = (front: N, k: number): N => front.mul(4).add(k).toInt();
