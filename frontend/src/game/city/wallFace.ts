import * as THREE from 'three';
import {
  If, abs, clamp, dFdx, dFdy, exp, float, floor, fract, log2, max, min, mix, select, sin, smoothstep, step, texture, uint, vec2, vec3, vec4,
} from 'three/tsl';
import type { WallSet } from './wallSet';
import { wetness } from '../render/weather';
import { X } from '../x';
import { CLAD, CLADS, LINTEL, OPENINGS, SURFACES, UNDER, openingsOf } from './cladding';
import { FACADE, ROOM, TABLE, bell, inCell, int4, intoRoom, keyOn, rnd, roomWay, shine, table, townGlow, train } from './facadeKit';
import { BARE, FANLIGHT, FRONT, HAS, ORDER, SCREEN, STAIRS, orderOf } from './fronts';
import { ROOM_ROWS } from './rooms/fronts';
import { ACROSS, streetOpposite } from './streetMirror';
import { DINER, dinerCell, filmAt, filmOf } from './windowFilm';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * A wall of the town, worked out per pixel from its building's grid of bays and storeys (`houses.ts`).
 *  - **What it is made of** (`cladding.ts`): a surface of the set `walls` (photographed, or made to the measures of the real
 *    thing), its small tiles each with a tone and a tilt of their own, its joints where the building has them.
 *  - **What the weather made of it**, from the wall's own shape: rain runs off the coping, off the ends of every sill and
 *    out of the storeys' joints and takes the dirt along; the foot is splashed, corners that no rain washes go grey, the
 *    north side green, iron rusts. How far depends on the building's age and on the cladding.
 *  - **Its windows** set back into it: the ray is followed to the reveal's side, the frame (its leaves slide past each
 *    other in two planes), the pane and the room or curtain behind it. The sun reaches into the opening as far as its
 *    edges let it (`sunny`, which the material's shadow takes: `facade.ts`), and the panes mirror the street
 *    (`streetMirror.ts`), each hung at an angle of its own.
 * Everything finer than a pixel is averaged over it, so a front far off keeps its tone and does not flicker.
 */

/** what a ground floor or a wall gives back to `facade.ts` */
export interface WallOut {
  albedo: N;
  rough: N;
  emit: N;
  metal: N;
  /** the surface's normal in the wall's frame: along, up (the rest looks out) */
  slope: N;
  /** how open it is to the light from all round */
  open: N;
  /** how much of the sun the wall's own shape lets through */
  sunny: N;
  /** share of glass; what it mirrors: [light, share of the ray] */
  glass: N;
  mirror: N;
  /** what throws headlights back */
  sheeting: N;
}
export interface WallIn {
  u: N;
  v: N;
  L: N;
  /** the height of its top here, and how that climbs along it (`climb`) */
  H: N;
  rise: N;
  face: N;
  grid: N;
  front: N;
  seed: N;
  /** a pixel's size along and up (m) */
  pu: N;
  pv: N;
  /** the view ray: right, up, in; as it is, and with at least a little of „in“ */
  ray: N;
  d: N;
  nor: N;
  /** the place on the wall, and how it changes from pixel to pixel */
  dx: N;
  dy: N;
}

const V4 = (v: readonly number[]) => new THREE.Vector4(v[0], v[1], v[2], v[3]);
const ROWS = 6;
/** `CLADS` for the shader, with what the pictures say of themselves; near and far walls read the same rows, and so does the next stay in the town (each had its own place: two pipelines more with every stay) */
const cladTable = (set: WallSet) =>
  table(Array.from({ length: 32 }, (_, k) => CLADS[k] ?? CLADS[0]).flatMap((c, k) => {
    const s = set.layers[set.at(c.surface)], tiled = c.surface === 'mosaic' || c.surface === 'longs';
    return [
      [set.at(c.surface), 1 / s.metres, c.look[0], c.look[1]], c.tile, c.joint, c.age, [1 / s.mean[0], 1 / s.mean[1], 1 / s.mean[2], c.look[2]],
      [tiled ? 1 : 0, k === CLAD.panel ? 0.35 : k === CLAD.curtain ? 0.45 : k === CLAD.rib ? 0.2 : 0, s.metres, k === CLAD.brick ? 0.3 : k === CLAD.border || k === CLAD.slab ? 0.5 : 1],
    ];
  }).map(V4), 'claddings');
const linear = (hex: string) => new THREE.Color(hex);
const UNDERS = table(UNDER.map((h) => { const c = linear(h); return new THREE.Vector4(c.r, c.g, c.b, 0); }));
const OPEN = table(OPENINGS.flat().map(V4));
/** per front: [row of `OPENINGS` or −1, is it a house of wood or light steel, may its stairs stand behind glass blocks, are its windows all frosted (1) + how it orders its bays (`ORDER`)] */
const KINDS = table(Array.from({ length: 17 }, (_, f) => new THREE.Vector4(openingsOf(f), f === FRONT.siding || f === FRONT.mortar ? 1 : 0, f === FRONT.office || f === FRONT.mixed || f === FRONT.small ? 1 : 0, (f === FRONT.gallery ? 1 : 0) + orderOf(f))));
const WIDE = table(ACROSS.map((d) => new THREE.Vector4(d, 0, 0, 0)));
/** what offices are lit with: daylight tubes, panels of diodes, old tubes gone green, the warm white of a tenant who wants it homely */
const TUBES = table([[0.84, 1, 1.24, 0], [0.92, 1, 1.1, 0], [0.98, 1, 1.02, 0], [0.88, 1.03, 1.02, 0], [0.93, 1.05, 0.9, 0], [1.04, 1, 0.93, 0], [1.13, 0.98, 0.78, 0], [1.3, 0.93, 0.58, 0]].map(V4));
/** what an office's light looks like where its windows are smaller than a pixel */
const OFFICE = mix(vec3(1, 1, 1), ROOM.office, 0.2) as N;
/** share of the light outside that comes back out through the pane from a cloth close behind it: twice through the glass, and a little shaded by the frame */
const BEHIND = 0.6;
/** the frames: aluminium as it is, bronze, black, white */
const FRAME = table([[0.4, 0.405, 0.41, 0.42], [0.062, 0.047, 0.036, 0.4], [0.026, 0.026, 0.028, 0.42], [0.62, 0.62, 0.6, 0.5], [0.42, 0.425, 0.42, 0.42], [0.05, 0.043, 0.038, 0.4], [0.3, 0.29, 0.26, 0.42], [0.03, 0.03, 0.032, 0.42]].map(V4));

/** share of the pixel `w` wide at `x` that lies in a … b */
const within = (x: N, w: N, a: N, b: N): N => clamp(min(x.add(w.mul(0.5)), b).sub(max(x.sub(w.mul(0.5)), a)), 0, w).div(w);
/** share of it that a line `half` to either side of 0 covers, `x` from its middle */
const thin = (x: N, half: N | number, w: N): N => within(x, w, float(0).sub(half), float(half));
const yes = (c: N): N => select(c, float(1), float(0));
const FLOOR = 96 / 255;

/** the packed numbers of a wall (`Walls.add`) */
export function unpack(face: N, grid: N) {
  const a: N = uint(face.z.add(0.5)).toVar(), b: N = uint(face.w.add(0.5)).toVar(), has: N = uint(grid.z.add(0.5)).toVar();
  const bits = (q: N, at: number, n: number): N => q.shiftRight(uint(at)).bitAnd(uint(n));
  return {
    bays: float(bits(a, 0, 511)).toVar(), clad: bits(a, 9, 31).toVar(), under: bits(a, 14, 31).toVar(),
    storeys: float(bits(b, 0, 127)).toVar(), gap: bits(b, 7, 7).toVar(), corners: bits(b, 10, 3).toVar(), age: float(bits(b, 12, 7)).div(7).toVar(), tone: bits(b, 15, 31).toVar(), eaves: float(bits(b, 20, 1)).toVar(),
    has: (flag: number): N => yes(has.bitAnd(uint(flag)).greaterThan(uint(0))),
  };
}
/** a wall's colour out of its 5:6:5 (linear, near enough) */
export const colourOf = (grid: N): N => {
  const packed: N = floor(grid.w.add(0.5)), rgb: N = vec3(floor(packed.div(2048)).div(31), fract(floor(packed.div(32)).div(64)).mul(64 / 63), fract(packed.div(32)).mul(32 / 31));
  return rgb.mul(rgb.mul(rgb.mul(0.305).add(0.682)).add(0.0125));
};
/**
 * A front its owner has lit by night (`HAS.washed`): lamps on the canopy, one to a pillar, whose light runs up the wall and into one another, or from the coping down; the
 * white of the house or, where people go out, a colour; some have a line of light along the coping and over the shops as well. [light on the wall, light of the line]
 */
export function washOf({ seed, u, v, L, H, ground, lively, pv }: { seed: N; u: N; v: N; L: N; H: N; ground: N; lively: N; pv: N }): { on: N; line: N } {
  const a: N = rnd(seed, 97).toVar(), b: N = fract(a.mul(61.7)).toVar(), c: N = fract(a.mul(911.3)).toVar();
  const n: N = max(floor(L.div(3.4).add(0.5)), 1), gap: N = L.div(n), x: N = fract(u.div(gap)).sub(0.5).mul(gap).toVar(), down: N = step(0.72, b);
  const way: N = max(mix(v.sub(ground).sub(0.2), H.sub(v).sub(0.1), down), 0).toVar(), beam: N = bell(x.div(way.mul(0.34).add(0.32))), run: N = smoothstep(1.2, 6.5, way);
  const light: N = mix(beam.mul(1.5), float(0.72), run).mul(exp(way.div(-13))).mul(step(ground, v)).mul(smoothstep(0, 0.5, way).mul(0.6).add(0.4));
  const white: N = mix(mix(vec3(1.1, 0.8, 0.5), vec3(1, 0.93, 0.8), step(0.45, c)), vec3(0.82, 0.97, 1.16), step(0.78, c)), coloured: N = mix(vec3(0.16, 0.38, 1.5), vec3(1.25, 0.2, 0.75), step(0.5, c));
  const tint: N = mix(white, coloured, step(a, lively.mul(0.2))).toVar();
  const edge: N = max(thin(H.sub(v).sub(0.16), 0.045, pv), thin(v.sub(ground).sub(0.1), 0.045, pv)).mul(step(0.6, fract(a.mul(173.1))));
  return { on: tint.mul(light).mul(FACADE.lens).mul(0.021), line: tint.mul(edge).mul(FACADE.lens).mul(0.1) };
}
/** the opening in a bay and storey: [left, right, foot, top] (m in them) and [is there one of its own kind (else the front's), leaves, frosted, wide enough] */
export function openingAt(front: N, seed: N, col: N, row: N, bw: N, h: N, row0: N, row1: N): { at: N; how: N } {
  const cell: N = seed.mul(97).add(col), its: N = KINDS.element(front.toInt()).toVar(), kind: N = its.x, own: N = kind.greaterThan(-0.5);
  const o: N = OPEN.element(max(kind, 0).mul(8).add(min(floor(rnd(cell, row, 12).mul(8)), 7)).toInt()).toVar();
  const width: N = min(o.x, bw.sub(0.3)).toVar(), y1: N = min(h.sub(0.35), LINTEL).toVar(), mid: N = bw.mul(0.5).add(rnd(cell, row, 13).sub(0.5).mul(bw.sub(0.3).sub(width))).toVar();
  const at: N = select(own, vec4(mid.sub(width.mul(0.5)), mid.add(width.mul(0.5)), max(y1.sub(o.y), 0.1), y1), vec4(row0.x, bw.sub(row0.y), row0.z, h.sub(row0.w))).toVar();
  const frosted: N = step(rnd(cell, row, 14), o.w);
  const how: N = select(own, vec4(1, o.z, frosted, yes(width.greaterThanEqual(0.35).and(y1.greaterThanEqual(1)))), vec4(0, row1.z, its.w.mod(2), yes(at.y.sub(at.x).greaterThan(0.5).and(at.w.sub(at.z).greaterThan(0.2))))).toVar();
  return { at, how };
}

/** `bayKind` and `sideWindow` (`fronts.ts`) for the shader: what orders a wall's bays, asked once; `lay` then changes the opening of one bay and storey to what it is */
const within1 = (n: N, [a, b]: readonly number[]): N => step(a - 0.5, n).mul(step(n, b + 0.5));
const planOf = (front: N, seed: N, bays: N, storeys: N) => {
  const flags: N = uint(KINDS.element(front.toInt()).w.add(0.5)).toVar(), flag = (f: number): N => yes(flags.bitAnd(uint(f)).greaterThan(uint(0)));
  const a: N = rnd(seed, 67).toVar(), part = (k: number): N => fract(a.mul(k)), end: N = part(913.3).toVar();
  const at: N = select(end.lessThan(0.5), step(0.25, end).mul(bays.sub(1)), floor(end.sub(0.5).mul(2).mul(bays))).toVar(), some: N = flag(ORDER.varied).mul(step(3.5, bays)).mul(step(part(61.7), 0.6)).toVar(), stair: N = step(part(173.1), 0.55).toVar();
  const plant: N = flag(ORDER.tower).mul(step(14.5, storeys)).toVar(), half: N = floor(storeys.mul(part(3571.3).mul(0.16).add(0.42))).toVar(), column: N = flag(ORDER.column).toVar(), side: N = yes(front.greaterThan(FRONT.blank - 0.5).and(front.lessThan(FRONT.blank + 0.5))).toVar();
  const screen: N = flag(ORDER.screen).mul(within1(bays, SCREEN.bays)).mul(within1(storeys, SCREEN.storeys)).mul(step(part(4211.9), SCREEN.share)).toVar();
  return {
    /** the slats go from floor to floor, not only between two bands of wall */
    screen,
    /** a row of low panes over the sliding ones: a school's, and a third of the shops' and offices' whose windows are high enough */
    fanlight: max(flag(ORDER.fanlight), flag(ORDER.varied).mul(step(part(7129.3), 0.3))),
    /** the storey a throw is made for */
    key: (row: N): N => row.mul(float(1).sub(column)),
    lay: ({ at: hole, how }: { at: N; how: N }, col: N, row: N, bw: N, h: N) => {
      const shaft: N = some.mul(max(step(abs(col.sub(at)), 0.5), step(13.5, bays).mul(step(abs(bays.sub(1).sub(at).sub(col)), 0.5)))).toVar(), louvre: N = max(plant.mul(max(step(abs(row.add(1).sub(storeys)), 0.5), step(abs(row.sub(half)), 0.5))), screen).mul(step(0.5, row)).toVar(), stairs: N = shaft.mul(stair).mul(float(1).sub(louvre)).toVar();
      const r: N = rnd(seed.mul(97).add(col), 0, 15).toVar(), w: N = min(r.mul(0.36).add(0.25), bw.mul(0.5).sub(0.35)).toVar(), mid: N = bw.mul(0.5);
      hole.assign(mix(hole, vec4(mid.sub(w), mid.add(w), min(fract(r.mul(97.3)).mul(0.5).add(0.95), h.sub(1.25)), h.sub(0.7)), side));
      hole.assign(mix(hole, vec4(mid.sub(STAIRS.half), mid.add(STAIRS.half), STAIRS.foot, min(h.sub(0.35), STAIRS.top)), stairs));
      how.z.assign(max(how.z, stairs));
      how.w.assign(mix(mix(how.w, step(0.2, w), side), float(1), stairs).mul(float(1).sub(max(louvre, shaft.mul(float(1).sub(stair))))));
      return { at: hole, how, louvre };
    },
  };
};
/** a floor of machines: slats from side to side, dark between them ([how much of the place they are, their shade]); `edge`: the band of wall under and over them (m) */
const slats = (louvre: N, fx: N, fy: N, bw: N, h: N, pu: N, pv: N, edge: N): { on: N; shade: N } => ({
  on: louvre.mul(within(fx, pu, float(0.06), bw.sub(0.06))).mul(within(fy, pv, edge, h.sub(edge))),
  shade: mix(float(0.62), smoothstep(0.02, 0.14, fract(fy.div(0.16)).mul(0.16)).mul(0.8).add(0.2), smoothstep(0.12, 0.04, pv)),
});

/** … and their colour: aluminium in a tone of the wall it stands in, a stop darker with what lies behind (black ones were bars drawn across every white tower) */
const slatted = (wall: N): N => mix(wall.mul(0.62), vec3(0.2, 0.203, 0.208), 0.4);

/** how much the wall's top climbs per metre along it (`H`: its height over a place) */
export const climb = (H: N, dx: N, dy: N): N => {
  const k: N = clamp((dFdx(H) as N).mul(dx.x).add((dFdy(H) as N).mul(dy.x)).div(max(dx.x.mul(dx.x).add(dy.x.mul(dy.x)), 1e-9)), -3, 3);
  return k.mul(step(0.02, abs(k)));
};
/** a flat's window without a balcony is one to lean out of (`BARE`; `windows` in `homes.ts` says the same) */
const leaning = (hole: N, front: N, balcony: N, bw: N) => {
  const bare: N = yes(abs(front.sub(FRONT.flats)).lessThan(0.5)).mul(float(1).sub(balcony)), mid: N = bw.mul(0.5);
  hole.assign(mix(hole, vec4(max(hole.x, mid.sub(BARE.half)), min(hole.y, mid.add(BARE.half)), max(hole.z, BARE.foot), max(min(hole.w, BARE.head), BARE.foot)), bare));
};
/**
 * The edge of a storey's floor where it shows in the wall, `on` it: painted with the wall in half of them, else paler or darker than it.
 * (Until 12-26 one grey for all: a stripe of something see-through on every block of flats and every school.)
 */
const edgeOf = (seed: N, on: N): N => {
  const a: N = rnd(seed, 71).toVar();
  return mix(vec3(1, 1, 1), mix(vec3(1.2, 1.2, 1.19), vec3(0.6, 0.595, 0.59), step(0.34, a)), on.mul(step(a, 0.5)));
};
/** no window reaches into the last hand's width under a wall's top: its head comes down, or there is none (`there`) */
const lowered = (H: N, rise: N, fx: N, y0: N, hole: N, there: N) => {
  hole.w.assign(min(hole.w, H.add(min(rise.mul(hole.x.sub(fx)), rise.mul(hole.y.sub(fx)))).sub(y0).sub(0.32)));
  there.mulAssign(step(0.42, hole.w.sub(hole.z)));
};

/** what the surfaces and the rooms are read from, and how much of all this is drawn (`surfaceDetail`: 1 … 3) */
export interface WallLook {
  set: WallSet;
  /** the sheets of the signs: one of them is what the businesses upstairs have on their windows (`windowFilm.ts`) */
  signs?: THREE.Texture;
  rooms: THREE.Texture;
  detail: number;
}

/**
 * Behind a window: which room it belongs to (offices take several bays, and start elsewhere on every floor), whether there is
 * light in it, which of the rooms' pictures it shows, how strong its lamp is and of what tint.
 *  - **Offices** go dark floor by floor: where one still works the floor is lit from end to end, or from one end as far as somebody
 *    sits; on the others hardly a window. A floor is one tenant: his tubes (blue-white to warm, `TUBES`) and how bright he has it are the
 *    same in all its windows and another's on the next. One bay of a tower is its stairs or its lift hall, dim and lit on every floor.
 *    (`lively`: where people go out in the evening more floors are open.)
 *  - **Homes** are lit one by one, most of them dimly; some have a white ceiling lamp instead of the picture's warm ones.
 * (Throws are dear, 10 whole-number products each: they are cut up here.)
 */
const tenant = (seed: N, col: N, bays: N, storeys: N, row: N, row2: N, office: N, lively: N) => {
  // (by day an office has its tubes on; at home hardly a lamp burns)
  const litShare: N = row2.x.add(lively.mul(office).mul(0.13)).mul(FACADE.lit).mul(mix(FACADE.lit, float(1), office)).toVar(), house: N = rnd(seed, 59).toVar(), floor1: N = rnd(seed, row, 22).toVar();
  const along: N = col.add(floor(fract(floor1.mul(97.3)).mul(row2.w)).mul(office)).toVar(), room: N = floor(along.div(row2.w)).toVar(), who: N = seed.mul(97).add(room).toVar();
  const a: N = rnd(who, row, 21).toVar(), b: N = rnd(who, row, 31).toVar(), strength: N = fract(a.mul(61.7)).toVar();
  const core: N = office.mul(step(12, storeys)).mul(step(abs(col.sub(floor(house.mul(bays)))), 0.5)).mul(step(0.2, litShare)).toVar();
  // (how far into the floor this room lies, from the end where somebody sits; every other floor of a tower and most of a small house's are lit end to end)
  const into: N = clamp(room.mul(row2.w).div(bays), 0, 1), from: N = mix(into, float(0.999).sub(into), step(0.5, fract(floor1.mul(53.3)))), whole: N = step(fract(floor1.mul(613.1)), mix(float(0.72), float(0.5), step(8.5, bays)));
  const busy: N = mix(float(0.035), mix(mix(float(0.07), float(0.95), step(from, fract(floor1.mul(211.7)).mul(0.6).add(0.15))), float(0.98), whole), step(floor1, litShare));
  const lamp: N = max(mix(step(a, litShare), step(fract(a.mul(411.3)), busy), office), core).toVar();
  const which: N = floor(b.mul(mix(float(16), float(8), office))).toVar(), known: N = which.add(mix(float(8), float(0), office)).toInt();
  const its: N = fract(floor1.mul(1291.7)).toVar(), hue: N = fract(mix(house.mul(317.3), its.mul(37.1), step(its, 0.45))).toVar();
  const tubes: N = TUBES.element(floor(hue.mul(8)).toInt()).xyz.div(mix(vec3(1, 1, 1), ROOM.mean.element(known).xyz, 0.85));
  const tint: N = mix(mix(vec3(1, 1, 1), ROOM.white.element(known).xyz, step(fract(b.mul(173.3)), row2.y.add(0.2))), tubes, office).toVar();
  const floorLevel: N = fract(floor1.mul(3571.3)).toVar();
  const level: N = mix(strength.mul(strength).mul(1.15).add(0.26), mix(floorLevel.mul(floorLevel).mul(1.05).add(0.3).mul(strength.mul(0.24).add(0.88)), strength.mul(0.12).add(0.42), core), office).toVar();
  // (all of a wall's rooms together: `far`)
  return { litShare: litShare.mul(mix(float(1), float(0.8), office)) as N, lamp, which, known, tint, level, inRoom: along.sub(room.mul(row2.w)) as N, dim: fract(a.mul(877.3)) as N };
};
/** the light of a wall whose windows are smaller than pixels: room by room as long as one can tell those apart, then all of them together */
const together = (litShare: N, lamp: N, level: N, pu: N, pv: N, wide: N, h: N): N => mix(lamp.mul(level), litShare.mul(0.64), smoothstep(0.35, 0.9, max(pu.div(wide), pv.div(h))));
/** what a pane mirrors where it is too small to show it: up to the roofs opposite those houses, over them the sky ([light, share of the ray]) */
const meanOpposite = (v: N, H: N, D: N, r: N, back: N): N => {
  const y: N = v.add(r.y.div(max(r.z, 0.06)).mul(D)), roofs: N = max(H.mul(0.6), 6);
  return vec4(vec3(0.42, 0.39, 0.35).mul(FACADE.sky.mul(0.3).add(FACADE.sun.mul(back).mul(0.2))).add(vec3(1, 0.8, 0.56).mul(FACADE.room).mul(FACADE.lit).mul(0.03)), smoothstep(roofs.add(5), roofs.sub(3), y));
};

export function nearWall(look: WallLook) {
  const { set, signs, rooms, detail } = look, full = detail >= 3, fine = detail >= 2;
  const CL = cladTable(set), grime = set.at(SURFACES[SURFACES.length - 1]);
  // the rooms' picture: how many rows it has, in which the offices and the homes begin, how wide an office is and how high (px)
  const upper = full ? set.upper : null, pictures = upper ?? rooms, rows = upper ? 4 : ROOM_ROWS, first = upper ? [0, 2] : [4, 6], wide = ((pictures.image as { width?: number } | undefined)?.width ?? 2048) / 4, tall = wide / 2;
  // The restaurant picture stays in the shop atlas. Its cells are smaller than the upper-floor ones.
  const dinerHeight = ((rooms.image as { width?: number } | undefined)?.width ?? 2048) / 8;

  return (q: WallIn, o: WallOut) => {
    const { u, v, L, H, front, seed, pu, pv, d, ray, nor, dx, dy } = q, { albedo, rough, emit, metal, slope, open, sunny, glass, mirror, sheeting } = o;
    const { bays, clad: main, under, storeys, gap, corners, age, tone, eaves, has } = unpack(q.face, q.grid);
    const ground: N = q.grid.x, storey: N = q.grid.y, px: N = max(pu, pv).toVar();
    const row0: N = TABLE.element(int4(front, 0)).toVar(), row1: N = TABLE.element(int4(front, 1)).toVar(), row2: N = TABLE.element(int4(front, 2)).toVar(), row3: N = TABLE.element(int4(front, 3)).toVar();
    const house: N = KINDS.element(front.toInt()).y.toVar();

    // ---- which bay and storey
    const upper: N = step(ground, v).toVar(), roomy: N = max(upper, has(HAS.home)).toVar();
    const bw: N = L.div(bays).toVar(), col: N = clamp(floor(u.div(bw)), 0, bays.sub(1)).toVar(), row: N = upper.mul(floor(v.sub(ground).div(storey)).add(1)).toVar();
    const y0: N = select(upper.greaterThan(0.5), ground.add(row.sub(1).mul(storey)), float(0)).toVar(), h: N = select(upper.greaterThan(0.5), storey, ground).toVar();
    const fx: N = u.sub(col.mul(bw)).toVar(), fy: N = v.sub(y0).toVar(), cell: N = seed.mul(97).add(col).toVar();
    const roofed: N = step(row, storeys.sub(0.5)).mul(step(0, v)).toVar();
    /** the height over some floor's level */
    const up: N = v.sub(ground).add(storey.mul(40)).toVar();
    // the way to the sun in the wall's frame: along, up, out
    const key: N = keyOn(nor).toVar();

    // ---- what it is made of
    const footing: N = house.mul(step(v, 0.32)).mul(roofed).toVar(), low: N = step(v, ground).mul(float(1).sub(footing)).toVar();
    const clad: N = select(footing.greaterThan(0.5), uint(CLAD.paint), select(low.greaterThan(0.5), under, main)).toVar();
    const base: N = float(clad).mul(ROWS).toVar(), of = (k: number): N => CL.element(base.add(k).toInt());
    const c0: N = of(0).toVar(), tile: N = of(1).toVar(), joint: N = of(2).toVar(), wears: N = of(3).toVar(), c4: N = of(4).toVar(), c5: N = of(5).toVar();
    const paint: N = select(footing.greaterThan(0.5), vec3(0.27, 0.262, 0.245), select(low.greaterThan(0.5).and(tone.greaterThan(uint(0))), UNDERS.element(max(float(tone).sub(1), 0).toInt()).xyz, colourOf(q.grid))).toVar();
    // (small tiles begin at the wall's corner; what has no grid begins anywhere)
    const start: N = rnd(seed, 71), shift: N = select(tile.x.greaterThan(0), floor(start.mul(37)).mul(tile.x), start.mul(c5.z)).toVar();
    const at: N = vec2(u.add(shift), v).mul(c0.y).toVar(), gx0: N = dx.mul(c0.y).toVar(), gy0: N = dy.mul(c0.y).toVar();
    const photo: N = (texture(set.colour, at) as N).depth(c0.x.toInt()).grad(gx0, gy0).toVar();
    // (a photograph's own hues only as far as they suit the colour it is given)
    const tones: N = photo.rgb.mul(c4.xyz).toVar(), own: N = mix(vec3(1, 1, 1), mix(vec3(tones.dot(vec3(0.3, 0.5, 0.2))), tones, c5.w), c0.z).toVar(), solid: N = mix(float(1), clamp(photo.a.sub(FLOOR).div(1 - FLOOR), 0, 1), c5.x).toVar();
    const skin: N = fine && !X('noskin') ? ((texture(set.surface, at) as N).depth(c0.x.toInt()).grad(gx0, gy0) as N).toVar() : vec4(0.5, 0.5, 0.6, 1);
    const bump: N = vec2(0, 0).toVar(), dull: N = (fine ? skin.z : row3.z).mul(c4.w).toVar(), sees: N = float(1).toVar(), dirt: N = float(0).toVar();
    if (fine) bump.assign(skin.xy.mul(2).sub(1).mul(c0.w)), sees.assign(mix(float(1), skin.w, 0.85));

    // each small tile its own tone, and its own angle to the light
    const tr: N = floor(v.div(max(tile.y, 0.01))).toVar(), tc: N = floor(u.add(shift).div(max(tile.x, 0.01)).add(fract(tr.mul(0.5)).mul(2).mul(tile.z))).toVar();
    const dice: N = rnd(tc.add(4096), tr.add(4096), seed).toVar(), single: N = smoothstep(tile.y.mul(0.85), tile.y.mul(0.3), px).mul(step(1e-3, tile.x)).toVar();
    const slab: N = float(1).add(dice.sub(0.5).mul(2).mul(tile.w).mul(single)).toVar();
    if (full) {
      // … and patches that were laid anew, a shade off
      const pc: N = floor(u.div(0.9)), pr: N = floor(v.div(0.65)), patched: N = rnd(pc, pr.add(64), seed.add(9)).toVar();
      slab.mulAssign(float(1).add(step(patched, age.mul(0.045)).mul(step(1e-3, tile.x)).mul(fract(patched.mul(977)).sub(0.62)).mul(0.3)));
      bump.addAssign(vec2(fract(dice.mul(57.3)), fract(dice.mul(341.7))).sub(0.5).mul(0.05).mul(single).mul(c5.x));
    }
    albedo.assign(paint.mul(own).mul(slab));
    // the grout between them: grey whatever the tiles are, darker the older
    albedo.assign(mix(mix(vec3(0.33, 0.32, 0.3), paint, 0.25).mul(float(1).sub(age.mul(0.45))), albedo, solid));

    // ---- joints: at the storeys, at some bays, between panels
    const ju: N = select(joint.x.lessThan(0), bw.mul(joint.x.negate()), joint.x).toVar(), jv: N = select(joint.y.lessThan(0), storey, joint.y).toVar();
    const row3v: N = select(joint.y.lessThan(0), up, v.add(200)).toVar();
    const inU: N = float(1).sub(train(u, pu, max(ju, 0.2), joint.z.mul(0.5), max(ju, 0.2).sub(joint.z.mul(0.5)))).mul(step(1e-3, ju)).toVar(), inV: N = float(1).sub(train(row3v, pv, max(jv, 0.2), joint.z, max(jv, 0.2))).mul(step(1e-3, jv)).toVar();
    const seam: N = max(inU, inV).mul(float(1).sub(footing)).toVar();
    albedo.mulAssign(float(1).sub(seam.mul(joint.w)));
    dull.assign(mix(dull, 0.8, seam.mul(0.7)));
    if (full) {
      // (the joint's lower edge catches the light, its upper one lies in the shade)
      const below: N = row3v.sub(floor(row3v.div(max(jv, 0.2))).mul(max(jv, 0.2)));
      bump.y.addAssign(thin(below.sub(joint.z), 0.004, pv).sub(thin(below, 0.004, pv)).mul(step(1e-3, jv)).mul(0.5));
    }
    // a house: the flashing over its footing, the band between two claddings
    If(house.greaterThan(0.5), () => {
      const two: N = yes(under.notEqual(main)), band: N = thin(v.sub(ground), 0.075, pv).mul(two).toVar(), drip: N = thin(v.sub(0.335), 0.016, pv).toVar();
      albedo.assign(mix(albedo, mix(vec3(0.55, 0.54, 0.51), vec3(0.07, 0.065, 0.06), step(0.5, fract(seed.mul(0.137)))), band));
      albedo.assign(mix(albedo, vec3(0.2, 0.2, 0.2), drip.mul(0.8)));
      sees.mulAssign(float(1).sub(thin(v.sub(0.30), 0.022, pv).mul(0.45)).mul(float(1).sub(thin(v.sub(ground).add(0.095), 0.02, pv).mul(two).mul(0.5))));
      // (the corner's trim)
      albedo.mulAssign(float(1).sub(max(thin(u.sub(0.045), 0.003, pu), thin(L.sub(0.045).sub(u), 0.003, pu)).mul(0.45).mul(yes(clad.equal(uint(CLAD.lap))))));
    });

    // ---- the edges of the storeys' floors, where the front shows them
    const band: N = row3.y, floorLine: N = train(up, pv, storey, float(0), max(band, 1e-3)).mul(step(1e-3, band)).mul(upper).toVar();
    albedo.mulAssign(edgeOf(seed, floorLine));
    metal.assign(c5.y);

    // ---- the windows: this one, and the one over the wall under it
    const plan = planOf(front, seed, bays, storeys), { at: hole, how, louvre } = plan.lay(openingAt(front, seed, col, row, bw, h, row0, row1), col, row, bw, h), high: N = how.w.mul(roofed).toVar();
    lowered(H, q.rise, fx, y0, hole, high);
    // (from afar a flat's windows end at its balcony's parapet)
    hole.z.assign(max(hole.z, has(HAS.balcony).mul(upper).mul(1.12)));
    leaning(hole, front, has(HAS.balcony), bw);
    const m0: N = hole.x, m1: N = hole.y, sill: N = hole.z, head: N = hole.w;
    // (whose sill the water runs from: this one's, over a window the next one's. It is worked out here and not where it is needed: whatever waits meanwhile
    // takes registers, and from 129 on the card has six waves of this wall's pixels under way instead of eight)
    const below: N = step(fy, sill).toVar(), its: N = row.add(1).sub(below).toVar();
    const hers = plan.lay(openingAt(front, seed, col, its, bw, storey, row0, row1), col, its, bw, storey), s0: N = select(below.greaterThan(0.5), m0, hers.at.x).toVar(), s1: N = select(below.greaterThan(0.5), m1, hers.at.y).toVar();
    const fall: N = select(below.greaterThan(0.5), sill.sub(fy), h.sub(fy).add(hers.at.z)).toVar();
    const sills: N = step(rnd(cell, plan.key(its), 11), row3.w).mul(step(its, storeys.sub(0.5))).mul(step(select(below.greaterThan(0.5), y0, y0.add(h)).add(hers.at.z).add(0.74), H)).mul(roomy).mul(hers.how.w).mul(yes(main.notEqual(uint(CLAD.curtain)))).toVar();
    const far0: N = rnd(cell, its, 61).toVar(), far1: N = fract(far0.mul(71.3));
    const has0: N = high.mul(roomy).toVar(), there: N = step(rnd(cell, plan.key(row), 11), row3.w).mul(has0).toVar();
    const blur: N = smoothstep(0.35, 0.9, max(pu.div(bw), pv.div(h))).toVar();
    const mean: N = m1.sub(m0).mul(head.sub(sill)).div(bw.mul(h)).mul(row3.w).mul(has0);
    const share: N = mix(within(fx, pu, m0, m1).mul(within(fy, pv, sill, max(head, sill))).mul(there), mean, blur).toVar();

    const vents = slats(louvre.mul(roofed), fx, fy, bw, h, pu, pv, mix(float(0.3), float(0.03), plan.screen));
    albedo.assign(mix(albedo, slatted(albedo).mul(vents.shade), vents.on)), dull.assign(mix(dull, 0.6, vents.on));
    // ---- what the weather made of it
    const G = (x: N, y: N, sx: number, sy: number, l: number): N => (texture(set.surface, vec2(x.div(sx).add(seed.mul(0.371)), y.div(sy).add(seed.mul(0.173)))) as N).depth(l).grad(dx.div(vec2(sx, sy)), dy.div(vec2(sx, sy)));
    const near0: N = X('nogrime') ? vec4(0.4, 0, 0.5, 0.3).toVar() : G(u, v, 3.1, 8.3, grime).toVar(), wider: N = (X('nogrime') ? near0 : fine ? G(u, v, 13.7, 17.9, grime) : near0).toVar();
    const runs: N = near0.x.toVar(), cloud: N = near0.z.mul(0.45).add(wider.z.mul(0.55)).toVar();
    const old: N = age.mul(0.8).add(0.2).toVar(), drop: N = H.sub(v).max(0).toVar();
    // from the coping: the first hand's width is black, below it the runs thin out
    const top: N = exp(drop.div(-0.28)).mul(0.5).add(exp(drop.div(-2.4)).mul(smoothstep(0.08, 0.6, runs)).mul(0.95)).mul(cloud.mul(0.9).add(0.45)).mul(float(1).sub(eaves.mul(0.85)));
    dirt.assign(top.mul(wears.y).add(smoothstep(0.35, 0.95, runs).mul(exp(drop.div(-9)).mul(0.35).mul(float(1).sub(eaves)).add(0.12)).mul(wears.y)));
    // (under the eaves there is little sky)
    sees.mulAssign(float(1).sub(eaves.mul(exp(drop.div(-0.55))).mul(0.5)));
    // the sills: from their ends one thick run each, thinner ones between them
    const run1 = (x: N, long: N): N => bell(x.div(0.028)).add(bell(x.div(0.09)).mul(runs.mul(1.2).add(0.15)).mul(0.6)).mul(exp(fall.div(long.mul(1.3).add(0.35)).negate()));
    const wash: N = run1(fx.sub(s0).add(0.02), far0).add(run1(fx.sub(s1).sub(0.02), far1)).mul(0.62).add(step(s0, fx).mul(step(fx, s1)).mul(exp(fall.div(-0.9))).mul(smoothstep(0.05, 0.5, runs)).mul(0.7)).mul(sills).mul(float(1).sub(within(fx, pu, m0, m1).mul(within(fy, pv, sill, head)).mul(there))).toVar();
    dirt.addAssign(wash.mul(cloud.mul(0.8).add(0.5)).mul(wears.y));
    // what stands in the storeys' joints creeps out under them
    const joints: N = up.sub(floor(up.div(storey)).mul(storey)), under1: N = storey.sub(joints);
    dirt.addAssign(exp(under1.div(-0.16)).mul(runs.mul(0.8).add(0.1)).mul(step(joint.y, -0.5)).mul(upper).mul(0.4).mul(wears.y));
    // the foot, splashed by every rain; the corners into which none gets; and what the air left everywhere
    const foot: N = smoothstep(float(0.35).add(cloud.mul(1.1)), 0.02, v).toVar();
    dirt.addAssign(foot.mul(0.55).add(exp(v.max(0).div(-0.1)).mul(0.35)).mul(step(-3, v)));
    const inner0: N = yes(corners.bitAnd(uint(1)).greaterThan(uint(0))), inner1: N = yes(corners.bitAnd(uint(2)).greaterThan(uint(0)));
    const nook: N = exp(u.div(-0.45)).mul(inner0).add(exp(L.sub(u).div(-0.45)).mul(inner1)).toVar();
    dirt.addAssign(nook.mul(0.35));
    dirt.addAssign(smoothstep(0.42, 0.85, wider.z).mul(0.2));
    const stain: N = clamp(dirt.mul(old).mul(wears.x), 0, 0.9).toVar();
    albedo.mulAssign(mix(vec3(1, 1, 1), vec3(0.285, 0.28, 0.26), stain).mul(wider.z.sub(0.5).mul(0.1).mul(wears.x).add(1)));
    dull.assign(mix(dull, 0.92, stain.mul(0.75)));
    // green on the side the sun never reaches and between houses, from the foot up; paint gone pale on the south side
    const shady: N = smoothstep(-0.1, -0.7, nor.z).mul(0.7).add(yes(gap.lessThan(uint(3))).mul(0.6)).toVar();
    const moss: N = clamp(smoothstep(0.25, 0.8, near0.w.add(foot.mul(0.6)).add(wider.w.mul(0.3))).mul(foot.mul(0.9).add(top.mul(0.45))).mul(shady).mul(old).mul(wears.x), 0, 0.75);
    albedo.assign(mix(albedo, vec3(0.085, 0.1, 0.05), moss));
    if (full) {
      const crack: N = near0.y.mul(smoothstep(0.4, 0.8, age)).mul(wears.w).toVar();
      albedo.mulAssign(float(1).sub(crack.mul(0.55)));
      const iron: N = smoothstep(0.35, 0.9, wider.w.mul(0.6).add(runs.mul(0.55)).add(near0.w.mul(0.35)).add(exp(v.div(-0.5)).mul(0.25))).mul(wears.z).mul(smoothstep(0.15, 0.9, age)).toVar();
      albedo.assign(mix(albedo, mix(vec3(0.23, 0.1, 0.04), vec3(0.12, 0.055, 0.03), cloud), iron.mul(0.85)));
      dull.assign(mix(dull, 0.9, iron)), metal.mulAssign(float(1).sub(iron));
    }
    // no light gets into a corner, nor down to the foot of a wall
    sees.mulAssign(float(1).sub(exp(u.div(-0.55)).mul(inner0).add(exp(L.sub(u).div(-0.55)).mul(inner1)).mul(0.42)).mul(float(1).sub(exp(v.max(0).div(-0.35)).mul(0.3))));

    // ---- beside a window of a home the round hood of its fan, and what has run out of it
    If(px.lessThan(0.06).and(row2.w.lessThan(2.5)).and(there.greaterThan(0.5)), () => {
      const s: N = vec2(fx.sub(m0).add(0.27), fy.sub(h).add(0.5)).toVar(), hood: N = step(0.49, m0).mul(step(rnd(cell, row, 51), 0.45)).mul(smoothstep(0.06, 0.02, px)).toVar(), off: N = s.length();
      const soot: N = smoothstep(0.07, 0.01, abs(s.x)).mul(step(s.y, -0.05)).mul(exp(s.y.add(0.05).div(0.7))).mul(0.6).mul(old).add(smoothstep(0.14, 0.07, vec2(s.x.sub(0.015), s.y.add(0.05)).length()).mul(0.45));
      albedo.mulAssign(float(1).sub(soot.mul(hood)));
      const disc: N = smoothstep(float(0.075).add(pu.mul(0.5)), float(0.075).sub(pu.mul(0.5)), off).mul(hood).toVar();
      albedo.assign(mix(albedo, mix(vec3(0.02, 0.02, 0.02), vec3(0.42, 0.42, 0.41), smoothstep(-0.045, -0.02, s.y)), disc)), dull.assign(mix(dull, 0.4, disc));
      if (fine) bump.assign(mix(bump, s.div(0.09), disc));
    });

    rough.assign(dull), slope.assign(bump), open.assign(sees);

    // ---- the windows themselves
    const office: N = step(2.5, row2.w).toVar();
    const mark: N = float(0).toVar(), shown: N = vec3(0, 0, 0).toVar();

    if (!X('nowin')) If(share.greaterThan(0.004), () => {
      // where the ray meets the pane, set back in the wall; what of the opening is its side
      const deep: N = row1.x.toVar(), back: N = deep.div(d.z).toVar();
      const gx: N = fx.add(d.x.mul(back)).toVar(), gy: N = fy.add(d.y.mul(back)).toVar();
      const inX: N = min(gx.sub(m0), m1.sub(gx)), inY: N = min(gy.sub(sill), head.sub(gy)), rim: N = min(inX, inY).toVar();
      const pane: N = clamp(rim.div(px).add(0.5), 0, 1).mul(float(1).sub(blur)).add(blur).toVar();

      // ---- the reveal: which side the ray meets, how deep in
      const tx: N = select(d.x.greaterThan(0), m1.sub(fx), fx.sub(m0)).div(max(abs(d.x), 1e-3)), ty: N = select(d.y.greaterThan(0), head.sub(fy), fy.sub(sill)).div(max(abs(d.y), 1e-3));
      const byX: N = tx.lessThan(ty), run: N = clamp(min(tx, ty), 0, back).toVar(), z: N = run.mul(d.z).toVar();
      const level0: N = yes(byX.not()).mul(step(d.y, 0)).toVar();
      const facing: N = select(byX, vec2(select(d.x.greaterThan(0), float(-1), float(1)), 0), vec2(0, select(d.y.greaterThan(0), float(-1), float(1)))).toVar();
      // the sun into the opening: the ray to it leaves through the hole, or meets its edge
      const sunAt = (x: N, y: N, depth: N): N => {
        const k: N = depth.div(max(key.z, 0.03)), sx: N = x.add(key.x.mul(k)), sy: N = y.add(key.y.mul(k)), soft: N = px.add(depth.mul(0.012)).add(0.002);
        return clamp(min(sx.sub(m0), m1.sub(sx)).div(soft).add(0.5), 0, 1).mul(clamp(min(sy.sub(sill), head.sub(sy)).div(soft).add(0.5), 0, 1));
      };
      const depth: N = mix(z, deep, pane), sx: N = mix(fx.add(d.x.mul(run)), gx, pane), sy: N = mix(fy.add(d.y.mul(run)), gy, pane);
      if (fine) sunny.assign(mix(float(1), sunAt(sx, sy, depth).mul(step(0, key.z)), share.mul(float(1).sub(blur))));
      const side: N = share.mul(float(1).sub(pane)).toVar();
      // (a sill of aluminium or cement, dirty at its back; jambs as the wall is)
      albedo.assign(mix(albedo, mix(albedo.mul(0.9), vec3(0.36, 0.355, 0.34).mul(float(1).sub(cloud.mul(old).mul(0.5))), level0.mul(0.7)), side));
      slope.assign(mix(slope, facing, side.mul(0.96)));
      open.assign(mix(open, float(0.72).sub(z.div(max(deep, 0.02)).mul(0.32)), side));
      metal.mulAssign(float(1).sub(side));

      // ---- the frame: round the opening, then its leaves, every other one a plane further in
      const n: N = max(how.y, 1).toVar(), pw: N = m1.sub(m0).div(n).toVar(), slides: N = step(1.5, n).mul(step(1e-3, row1.y)).toVar();
      // (the stairs of some blocks stand behind glass blocks, 19 cm square: one bay at the wall's end)
      const blocks: N = full ? step(rnd(seed, 57), 0.11).mul(step(abs(col.sub(step(0.5, rnd(seed, 58)).mul(bays.sub(1)))), 0.5)).mul(step(2.5, bays)).mul(KINDS.element(front.toInt()).z).mul(float(1).sub(blur)).toVar() : float(0);
      const leaf0: N = clamp(floor(gx.sub(m0).div(pw)), 0, n.sub(1)).toVar(), inner: N = fract(leaf0.mul(0.5)).mul(2).mul(slides).toVar();
      const px2: N = gx.add(d.x.div(d.z).mul(inner.mul(0.032))).toVar(), py2: N = gy.add(d.y.div(d.z).mul(inner.mul(0.032))).toVar();
      const lx: N = px2.sub(m0).sub(leaf0.mul(pw)).toVar(), edgeX: N = min(lx, pw.sub(lx)).toVar(), fw: N = row1.y.toVar(), metalled: N = step(1e-3, fw).mul(float(1).sub(blocks)).toVar();
      const outer: N = clamp(fw.mul(0.62).sub(rim).div(px).add(0.5), 0, 1).mul(min(fw.mul(1.2).div(px), 1)).mul(metalled).toVar();
      // (in some a row of low panes over them: `ORDER.fanlight`)
      const over: N = plan.fanlight.mul(step(1.6, head.sub(sill))).mul(fw).mul(1.1).toVar();
      const stile: N = clamp(fw.mul(0.62).sub(edgeX).div(pu).add(0.5), 0, 1).mul(min(fw.mul(1.25).div(pu), 1)), rail: N = clamp(max(max(fw.mul(1.7).sub(py2.sub(sill)), fw.mul(1.35).sub(head.sub(py2))), over.sub(abs(gy.sub(head).add(FANLIGHT)))).div(pv).add(0.5), 0, 1).mul(min(fw.mul(1.6).div(pv), 1));
      const frame: N = max(outer, max(stile, rail).mul(metalled)).mul(float(1).sub(blur)).toVar();
      const kind: N = FRAME.element(floor(rnd(seed, 5).mul(8)).toInt()).toVar();
      const clear: N = share.mul(pane).toVar();
      // (a frame is a hollow bar: its edges are round and catch the light, the gasket at the pane is black)
      const bar: N = rim.sub(fw.mul(0.62)), gasket: N = max(thin(edgeX.sub(fw.mul(0.62)), 0.004, pu), thin(bar, 0.004, px)).mul(metalled);
      albedo.assign(mix(albedo, kind.xyz.mul(float(1).sub(gasket.mul(0.7))).mul(float(1).sub(cloud.mul(old).mul(0.3))), clear.mul(frame)));
      rough.assign(mix(rough, kind.w, clear.mul(frame))), metal.mulAssign(float(1).sub(clear.mul(frame)));
      const bevel: N = fine ? vec2(thin(edgeX, 0.006, pu).mul(select(lx.lessThan(pw.mul(0.5)), float(-0.7), float(0.7))), thin(head.sub(gy).sub(0.004), 0.006, pv).mul(0.7).sub(thin(gy.sub(sill).sub(0.004), 0.006, pv).mul(0.7))) : vec2(0, 0);
      slope.assign(mix(slope, bevel, clear.mul(frame)));
      open.assign(mix(open, float(0.82).sub(exp(rim.max(0).div(-0.03)).mul(0.25)), clear));
      const pure: N = clear.mul(float(1).sub(frame)).toVar();

      // ---- who is behind it
      const { litShare, lamp, which, known, tint, level, inRoom, dim: leftOn } = tenant(seed, col, bays, storeys, row, row2, office, has(HAS.lively));
      // what is on its panes (`windowFilm.ts`): who has his windows printed is open at night, most of them
      const whose = filmOf({ seed, col, row, bays, front, street: has(HAS.street), lively: has(HAS.lively), shop: has(HAS.trade), rnd }), film: N = whose.film.toVar(), printed: N = vec4(0, 0, 0, 0).toVar();
      const dines = dinerCell(whose.diner.toVar(), col), diner: N = dines.yes;
      lamp.assign(max(lamp, step(-0.5, film).mul(step(0.5, FACADE.lit)).mul(step(rnd(seed.mul(97).add(col.sub(inRoom)), row, 26), 0.85))));
      // (or a place to eat, open all night)
      lamp.assign(max(lamp, diner.mul(step(0.5, FACADE.lit)))), level.assign(mix(level, level.mul(0.3).add(DINER.level - 0.2), diner)), tint.assign(mix(tint, vec3(1, 1, 1), diner));
      const average: N = mix(ROOM.home, OFFICE, office).mul(together(litShare, lamp, level, pu, pv, bw.mul(row2.w), h)).mul(FACADE.room).mul(0.53).add(FACADE.sky.mul(0.03));

      // ---- the room behind it: one of the picture's, offices across several bays, a home's behind each window
      // (or a place to eat: `windowFilm.ts`)
      const span: N = mix(row2.w, float(2), diner).mul(bw).toVar(), rx: N = gx.add(mix(inRoom, dines.before, diner).mul(bw)).toVar();
      const spot: N = intoRoom(vec2(rx, gy), d, vec3(span, h, mix(mix(float(4), float(8), office), float(5.5), diner))).toVar();
      spot.x.assign(mix(spot.x, float(1).sub(spot.x), diner.mul(dines.turned)));
      const large: N = max(office, diner), across: N = mix(float(8), float(4), large), at0: N = vec2(fract(which.div(across)), mix(float(first[1]), float(first[0]), office).add(floor(which.div(across))).div(rows));
      const ch: N = upper ? mix(float(tall), float(dinerHeight), diner).toVar() : float(tall), cw: N = ch.mul(large.add(1));
      const lod: N = max(log2(max(pu.div(span).mul(cw), pv.div(h).mul(ch))).sub(0.3), 0).toVar();
      spot.assign(inCell(spot, lod, cw, ch));
      const shot: N = (texture(pictures, vec2(at0.x.add(spot.x.div(across)), float(1).sub(at0.y).sub(float(1).sub(spot.y).div(rows)))) as N).level(lod).rgb.toVar();
      // (the places to eat are among the shops' pictures: those are in the one of the usual size only)
      If(diner.greaterThan(0.5), () => {
        shot.assign((texture(rooms, vec2(dines.corner.x.add(spot.x.div(4)), float(1).sub(dines.corner.y).sub(float(1).sub(spot.y).div(ROOM_ROWS)))) as N).level(lod).rgb);
      });
      const picture: N = shine(shot).toVar();
      // (by day hardly any light comes out through glass blocks)
      const lampLight: N = level.mul(max(lamp.mul(float(1).sub(blocks)), blocks.mul(FACADE.lit))).mul(FACADE.room).toVar();
      // (nowhere is it quite dark by night: a lamp left on in the corridor, the green of a way out, on the lower floors the street's light on the ceiling)
      const dim: N = leftOn.toVar(), exit: N = step(0.86, dim).toVar(), faint: N = mix(vec3(1, 0.95, 0.86), vec3(0.62, 1.08, 0.8), exit).mul(mix(dim.mul(dim).mul(0.034), float(0.007), exit).add(0.004)).add(vec3(1, 0.84, 0.6).mul(exp(max(v, 0).div(-8))).mul(0.022)).mul(step(0.5, FACADE.lit)).mul(FACADE.room).toVar();
      const seen: N = picture.mul(tint.mul(lampLight).mul(1.7).add(faint.mul(1.7)).add(tint.mul(FACADE.sky).mul(0.12))).toVar();
      // what hangs and stands just behind the pane: the light of the street, the sky and the sun falls on it as on the wall (`held`: its colour and how much
      // of the pixel it covers, handed on as the surface's own), and the lamps' comes through from behind it (`from`)
      const held: N = vec4(0, 0, 0, 0).toVar(), aside: N = abs(gx.sub(m0.add(m1).mul(0.5))).div(m1.sub(m0).mul(0.5)).toVar();
      const hang = (colour: N, cover: N) => held.assign(mix(held, vec4(colour, 1), cover));
      const mean: N = mix(ROOM.mean.element(known).xyz as N, DINER.light, diner).toVar();
      const from: N = mix(vec3(1, 1, 1), mean, 0.6).mul(tint).mul(lampLight).mul(gy.div(h).mul(0.35).add(0.24)).mul(float(1).sub(aside.mul(aside).mul(0.35))).toVar();
      const throw1: N = rnd(cell, row, 41).toVar(), drawn: N = step(throw1, row2.z).mul(float(1).sub(diner)).toVar(), part: N = rnd(cell, row, 42).toVar(), third: N = fract(part.mul(37.7)).toVar();
      if (full) {
        // things on the sill, here and there: files, a carton, a pot; bottles and a radio in a kitchen
        const wide1: N = part.mul(0.2).add(0.24), box: N = floor(gx.div(wide1)).toVar(), die: N = rnd(box.add(512), cell, row).toVar(), sort: N = fract(die.mul(91)).toVar(), size: N = wide1.mul(fract(die.mul(37)).mul(0.5).add(0.36)).toVar();
        const high: N = mix(sort.mul(0.17).add(0.06), mix(float(0.31), sort.mul(0.34).add(0.1), step(0.45, sort)), office).toVar(), lx1: N = gx.sub(box.mul(wide1)).sub(wide1.mul(0.05)).toVar();
        const some: N = step(fract(throw1.mul(331.7)), mix(float(0.3), float(0.2), office)).mul(step(die, 0.4)).mul(step(sill, 1.3)).mul(clamp(min(lx1, size.sub(lx1)).div(pu).add(0.5), 0, 1)).toVar();
        const hue: N = mix(mix(vec3(0.34, 0.24, 0.15), vec3(0.42, 0.42, 0.4), step(0.4, fract(sort.mul(17)))), vec3(0.1, 0.14, 0.2), step(0.8, fract(sort.mul(29))));
        const round: N = clamp(lx1.div(size.max(0.05)), 0, 1).mul(0.5).add(0.7).toVar(), stands: N = some.mul(clamp(sill.add(high).sub(gy).div(pv).add(0.5), 0, 1)).toVar();
        seen.assign(mix(seen, hue.mul(from.add(faint).mul(0.35)).mul(round), stands)), hang(hue.mul(round).mul(0.8), stands);
      }
      // curtains: to the sides, more to one than to the other, or half across, a net all over; in offices blinds let down some way
      const gap: N = abs(gx.sub(m0.add(m1).mul(0.5)).div(m1.sub(m0).mul(0.5)).sub(fract(part.mul(11.9)).sub(0.5).mul(1.1)));
      const cloth: N = mix(step(part.mul(1.4).sub(0.2), gap), step(head.sub(head.sub(sill).mul(part.mul(0.85).add(0.1))), gy), office).mul(drawn).toVar();
      const slats: N = sin(gy.mul(mix(float(78), float(130), third))).mul(0.2).mul(smoothstep(0.03, 0.008, pv)), folds: N = sin(gx.mul(34).add(part.mul(20)).add(sin(gx.mul(11)).mul(1.6))).mul(0.17);
      const fold: N = mix(folds, slats, office).add(0.84).toVar();
      const linen: N = mix(mix(vec3(0.7, 0.67, 0.6), mix(vec3(0.5, 0.42, 0.33), vec3(0.4, 0.45, 0.42), step(0.5, third)), step(0.62, part).mul(float(1).sub(office))), vec3(0.6, 0.6, 0.58), office).mul(fold);
      const net: N = step(third, 0.62).mul(float(1).sub(office)).mul(step(fract(throw1.mul(97.3)), row2.z)).mul(float(1).sub(cloth)).mul(float(1).sub(diner)).toVar();
      const net1: N = vec3(0.74, 0.74, 0.72).mul(folds.mul(0.6).add(0.9)).toVar();
      seen.assign(mix(seen, net1.mul(from.add(faint)), net.mul(0.66))), hang(net1, net.mul(0.6));
      seen.assign(mix(seen, linen.mul(from.add(faint.mul(0.7))), cloth)), hang(linen, cloth);
      // frosted panes: only the light comes through them
      const frosted: N = max(how.z, blocks).toVar();
      const milk: N = from.mul(1.1).add(faint).toVar(), matt: N = vec3(0.4, 0.425, 0.415).toVar();
      if (full) {
        // (a bath's or a lavatory's: what stands on the sill shows as soft shapes of its colour, bottles, a box, a plant; the room is darker towards its ceiling)
        const slot: N = floor(gx.div(0.088)).toVar(), die: N = rnd(slot.add(700), cell, row).toVar(), sort: N = fract(die.mul(53)).toVar(), high: N = fract(die.mul(19)).mul(0.17).add(0.07);
        const shape: N = smoothstep(0.044, 0.02, abs(gx.sub(slot.add(0.5).mul(0.088)))).mul(smoothstep(0.02, -0.014, gy.sub(sill).sub(high))).mul(step(die, 0.62)).mul(step(fract(part.mul(71.3)), 0.75)).mul(how.z).mul(smoothstep(0.05, 0.015, px));
        const hue: N = mix(mix(vec3(0.62, 0.62, 0.6), vec3(0.16, 0.3, 0.5), step(0.42, sort)), mix(vec3(0.5, 0.2, 0.2), vec3(0.2, 0.33, 0.16), step(0.84, sort)), step(0.68, sort));
        const deeper: N = smoothstep(-0.2, 1.1, head.sub(gy).div(max(head.sub(sill), 0.1))).mul(0.5).add(0.72).toVar();
        milk.mulAssign(deeper), matt.mulAssign(deeper);
        milk.assign(mix(milk, hue.mul(from.mul(0.5)), shape.mul(0.8))), matt.assign(mix(matt, hue.mul(0.6), shape.mul(0.8)));
      }
      seen.assign(mix(seen, milk, frosted.mul(0.94))), hang(matt, frosted.mul(0.94));
      const brick: N = vec2(fract(gx.sub(m0).div(0.2)), fract(gy.sub(sill).div(0.2))).sub(0.5).toVar(), laid: N = min(float(0.5).sub(abs(brick.x)).mul(0.2).div(pu), float(0.5).sub(abs(brick.y)).mul(0.2).div(pv)).toVar(), mortar: N = float(0).toVar();
      if (full) {
        // glass blocks: each a thick lens with a dark rim, its light the stairs' lamp or the sky's from behind; grey mortar between them
        const lens: N = brick.length().toVar(), own1: N = rnd(floor(gx.sub(m0).div(0.2)).add(cell.mul(16)), floor(gy.sub(sill).div(0.2)), row).toVar(), near1: N = smoothstep(0.12, 0.03, px).mul(blocks).toVar();
        mortar.assign(clamp(float(1).sub(laid.sub(float(0.006).div(px))), 0, 1).mul(min(float(0.012).div(px), 1)).mul(blocks));
        seen.mulAssign(float(1).add(own1.sub(0.5).mul(0.5).add(smoothstep(0.62, 0.3, lens).mul(0.7)).sub(0.4).mul(near1)));
        seen.assign(mix(seen, seen.mul(vec3(0.82, 1.02, 0.98)), blocks)), seen.mulAssign(float(1).sub(mortar)), held.mulAssign(float(1).sub(mortar));
      }
      // (the frame's own shade on what is behind it)
      // (behind the pane, before the curtain: the room's light comes through the film)
      if (signs) If(film.greaterThan(-0.5), () => {
        printed.assign(filmAt(signs, film, gx.sub(m0.add(m1).mul(0.5)), gy.sub(sill), m1.sub(m0), head.sub(sill), pu, pv).mul(float(1).sub(blur)));
        seen.assign(seen.mul(float(1).sub(printed.w)).add(printed.xyz.mul(mean).mul(tint).mul(lampLight.mul(whose.through).add(FACADE.sky.mul(0.1))))), held.mulAssign(float(1).sub(printed.w));
      });
      // (a curtain, a print and frosted glass are where the pane is)
      roomWay.mulAssign(step(max(max(cloth, net), max(frosted, printed.w)), 0.5));
      if (fine) {
        const shaded: N = float(1).sub(exp(max(min(edgeX, inY).sub(fw.mul(0.62)), 0).div(-0.03)).mul(0.4).mul(metalled).mul(smoothstep(0.03, 0.01, px))).toVar();
        seen.mulAssign(shaded), held.mulAssign(vec4(vec3(shaded), 1));
      }
      shown.assign(mix(seen, average, blur)), held.assign(mix(held, vec4(vec3(0.55, 0.53, 0.49).mul(row2.z).mul(0.45), row2.z.mul(0.45)), blur));
      // (the pane reflects more the flatter one looks at it, and shows less of the room)
      const passes: N = float(1).sub(float(1).sub(clamp(d.z, 0, 1)).pow(5).mul(0.9)).toVar();
      shown.mulAssign(passes);

      // ---- the pane: smooth, a coated one mirrors like metal; on one leaf of a home's window a fly screen
      const coat: N = row1.w.toVar(), screen: N = step(fract(part.mul(211.3)), 0.42).mul(float(1).sub(office)).mul(slides).mul(step(leaf0, 0.5)).mul(float(1).sub(blur)).toVar();
      albedo.assign(mix(albedo, mix(vec3(0.012, 0.014, 0.015).mul(float(1).sub(held.w)).add(held.xyz.mul(passes).mul(BEHIND)), vec3(0.32, 0.38, 0.42), coat).mul(float(1).sub(printed.w)).add(printed.xyz.mul(0.8)), pure));
      metal.assign(mix(metal, coat.mul(float(1).sub(printed.w)), pure));
      rough.assign(mix(rough, mix(mix(float(0.055), float(0.32), frosted), 0.1, blocks), pure));
      shown.mulAssign(float(1).sub(screen.mul(0.5)));
      if (fine) {
        // hung a little askew, and never quite flat: what it mirrors shifts from pane to pane and sways across it
        const own2: N = rnd(cell.mul(3).add(leaf0), row, 47).toVar(), lean: N = vec2(own2, fract(own2.mul(263.1))).sub(0.5).mul(0.02), belly: N = vec2(lx.div(max(pw, 0.1)).sub(0.5), gy.sub(sill).div(max(head.sub(sill), 0.1)).sub(0.5)).mul(0.013);
        const wave: N = vec2(sin(gy.mul(5.1).add(gx.mul(2.3)).add(part.mul(9))), sin(gx.mul(4.3).sub(gy.mul(1.7)).add(part.mul(17)))).mul(0.0011);
        const tilt: N = lean.add(belly).add(wave).add(brick.mul(blocks).mul(0.3).mul(smoothstep(0.12, 0.03, px))).mul(float(1).sub(blur)).toVar();
        slope.assign(mix(slope, tilt, pure));
        const r: N = vec3(ray.x.add(tilt.x.mul(2).mul(ray.z)), ray.y.add(tilt.y.mul(2).mul(ray.z)), ray.z).toVar();
        const D: N = WIDE.element(gap.toInt()).x.toVar(), back: N = key.z.negate().max(0).toVar(), shops: N = has(HAS.lively).mul(0.7).add(0.3).mul(float(1).sub(house)).toVar();
        // (from sixty metres on a pane is a dozen pixels: the mean of all that will do)
        mirror.assign(meanOpposite(v, H, D, r, back));
        if (!X('nomirror')) If(px.lessThan(0.08), () => {
          mirror.assign(mix(mirror, streetOpposite({ u, v, r, D, H, seed, px, key, shops }), smoothstep(0.08, 0.045, px)));
        });
        mirror.mulAssign(pure);
        // (the mirror image stands before the screen's mesh and is lost in it)
        const lost: N = screen.mul(0.75);
        glass.assign(pure.mul(float(1).sub(lost)));
        albedo.assign(mix(albedo, vec3(0.045, 0.045, 0.047), pure.mul(screen).mul(0.55))), rough.assign(mix(rough, 0.6, pure.mul(screen)));
      } else glass.assign(pure);
      if (full) {
        albedo.assign(mix(albedo, vec3(0.3, 0.295, 0.28), pure.mul(mortar))), rough.assign(mix(rough, 0.85, pure.mul(mortar))), mirror.mulAssign(float(1).sub(mortar)), glass.mulAssign(float(1).sub(mortar));
      }
      share.assign(pure);
      // the way in for the fire brigade: from the third floor to 31 m a red triangle on a pane every ten metres
      const every: N = max(floor(float(10).div(bw).add(0.5)), 1), its1: N = step(abs(col.sub(every.mul(floor(col.div(every)))).sub(floor(rnd(seed, 53).mul(every)))), 0.5);
      const t: N = vec2(gx.sub(m0).sub(pw.mul(0.5)), gy.sub(max(sill, 0.5)).sub(0.42)).toVar();
      const in3: N = min(float(0.058).sub(t.y), t.y.add(0.115).mul(0.5).sub(abs(t.x).mul(0.866)));
      mark.assign(smoothstep(pu.mul(-0.5), pu.mul(0.5), in3).mul(its1).mul(has(HAS.street)).mul(step(1.5, row)).mul(step(v, 31)).mul(share).mul(smoothstep(0.12, 0.05, pu)));
      emit.addAssign(shown.mul(share).mul(float(1).sub(coat.mul(0.35))).mul(float(1).sub(mark)));
      albedo.assign(mix(albedo, vec3(0.5, 0.012, 0.014), mark)), metal.mulAssign(float(1).sub(mark)), rough.assign(mix(rough, 0.35, mark)), sheeting.assign(mark.mul(0.35));
    });

    const wet: N = wetness;
    albedo.mulAssign(float(1).sub(wet.mul(0.25).mul(float(1).sub(share))));
    rough.mulAssign(float(1).sub(wet.mul(0.3)));
    emit.addAssign(albedo.mul(open).mul(townGlow(v)));
    If(has(HAS.washed).greaterThan(0.5).and((FACADE.lens as N).greaterThan(0.01)), () => {
      const { on, line } = washOf({ seed, u, v, L, H, ground, lively: has(HAS.lively), pv });
      emit.addAssign(albedo.mul(on).mul(float(1).sub(share.mul(0.5))).add(line));
    });
  };
}

/**
 * The same wall from some hundred metres on (the sheets, `far.ts` their boxes): its colour, grout and dirt as they average
 * out, the same windows in the same places, the ground floor's band of light under its band of signs.
 */
export function farWall(set: WallSet) {
  const CL = cladTable(set), grime = set.at(SURFACES[SURFACES.length - 1]);
  return (q: WallIn, o: WallOut) => {
    const { u, v, L, H, front, seed, pu, pv, d, ray, nor, dx, dy } = q, { albedo, rough, emit, metal, slope, open, glass, mirror } = o;
    const { bays, clad: main, under, storeys, gap, age, tone, eaves, has } = unpack(q.face, q.grid);
    const ground: N = q.grid.x, storey: N = q.grid.y;
    const row0: N = TABLE.element(int4(front, 0)).toVar(), row1: N = TABLE.element(int4(front, 1)).toVar(), row2: N = TABLE.element(int4(front, 2)).toVar(), row3: N = TABLE.element(int4(front, 3)).toVar();
    const upper: N = step(ground, v).toVar(), roomy: N = max(upper, has(HAS.home)).toVar();
    const bw: N = L.div(bays).toVar(), col: N = clamp(floor(u.div(bw)), 0, bays.sub(1)).toVar(), row: N = upper.mul(floor(v.sub(ground).div(storey)).add(1)).toVar();
    const y0: N = select(upper.greaterThan(0.5), ground.add(row.sub(1).mul(storey)), float(0)).toVar(), h: N = select(upper.greaterThan(0.5), storey, ground).toVar();
    const fx: N = u.sub(col.mul(bw)).toVar(), fy: N = v.sub(y0).toVar(), cell: N = seed.mul(97).add(col).toVar(), roofed: N = step(row, storeys.sub(0.5)).mul(step(0, v)).toVar();

    const low: N = float(1).sub(upper), clad: N = select(low.greaterThan(0.5), under, main).toVar(), base: N = float(clad).mul(ROWS).toVar(), of = (k: number): N => CL.element(base.add(k).toInt());
    const wears: N = of(3).toVar(), c5: N = of(5).toVar(), c4: N = of(4).toVar();
    albedo.assign(select(low.greaterThan(0.5).and(tone.greaterThan(uint(0))), UNDERS.element(max(float(tone).sub(1), 0).toInt()).xyz, colourOf(q.grid)));
    albedo.assign(mix(albedo, mix(vec3(0.33, 0.32, 0.3), albedo, 0.25).mul(float(1).sub(age.mul(0.45))), c5.x.mul(0.13)));
    rough.assign(c4.w.mul(0.65)), metal.assign(c5.y);
    const G: N = (texture(set.surface, vec2(u.div(13.7).add(seed.mul(0.371)), v.div(17.9).add(seed.mul(0.173)))) as N).depth(grime).grad(dx.div(vec2(13.7, 17.9)), dy.div(vec2(13.7, 17.9))).toVar();
    const drop: N = H.sub(v).max(0), old: N = age.mul(0.8).add(0.2);
    const stain: N = exp(drop.div(-0.28)).mul(0.5).add(exp(drop.div(-2.4)).mul(0.38)).mul(float(1).sub(eaves.mul(0.85))).add(G.x.mul(exp(drop.div(-9)).mul(0.35).add(0.12))).mul(wears.y).mul(G.z.mul(0.9).add(0.45)).add(smoothstep(0.9, 0.02, v).mul(0.4)).add(0.1);
    albedo.mulAssign(mix(vec3(1, 1, 1), vec3(0.3, 0.275, 0.24), clamp(stain.mul(old).mul(wears.x), 0, 0.9)).mul(G.z.sub(0.5).mul(0.24).mul(wears.x).add(1)));
    const band: N = row3.y;
    albedo.mulAssign(edgeOf(seed, train(v.sub(ground).add(storey.mul(40)), pv, storey, float(0), max(band, 1e-3)).mul(step(1e-3, band)).mul(upper)));

    const plan = planOf(front, seed, bays, storeys), { at: hole, how, louvre } = plan.lay(openingAt(front, seed, col, row, bw, h, row0, row1), col, row, bw, h), high: N = how.w.mul(roofed).toVar();
    lowered(H, q.rise, fx, y0, hole, high);
    const vents = slats(louvre.mul(roofed), fx, fy, bw, h, pu, pv, mix(float(0.3), float(0.03), plan.screen));
    albedo.assign(mix(albedo, slatted(albedo).mul(vents.shade), vents.on));
    // (from afar a flat's windows end at its balcony's parapet)
    hole.z.assign(max(hole.z, has(HAS.balcony).mul(upper).mul(1.12)));
    leaning(hole, front, has(HAS.balcony), bw);
    const m0: N = hole.x, m1: N = hole.y, sill: N = hole.z, head: N = hole.w;
    const has0: N = high.mul(roomy).toVar(), throw0: N = rnd(cell, plan.key(row), 11).toVar(), there: N = step(throw0, row3.w).mul(has0).toVar(), blur: N = smoothstep(0.35, 0.9, max(pu.div(bw), pv.div(h))).toVar();
    const share: N = mix(within(fx, pu, m0, m1).mul(within(fy, pv, sill, max(head, sill))).mul(there), m1.sub(m0).mul(head.sub(sill)).div(bw.mul(h)).mul(row3.w).mul(has0), blur).toVar();
    const office: N = step(2.5, row2.w).toVar(), { litShare, lamp, known, tint, level, inRoom } = tenant(seed, col, bays, storeys, row, row2, office, has(HAS.lively));
    const whose = filmOf({ seed, col, row, bays, front, street: has(HAS.street), lively: has(HAS.lively), shop: has(HAS.trade), rnd }), film: N = whose.film.toVar(), diner: N = step(-0.5, whose.diner).toVar();
    lamp.assign(max(lamp, step(-0.5, film).mul(step(0.5, FACADE.lit)).mul(step(rnd(seed.mul(97).add(col.sub(inRoom)), row, 26), 0.85))));
    lamp.assign(max(lamp, diner.mul(step(0.5, FACADE.lit)))), level.assign(mix(level, level.mul(0.3).add(DINER.level - 0.2), diner));
    const light: N = mix((ROOM.mean.element(known).xyz as N).mul(tint), DINER.light, diner).toVar();
    // (a drawn curtain is paler by day than an empty room; the frames take a tenth of the opening)
    const drawn: N = mix(step(rnd(cell, row, 41), row2.z), row2.z, blur).mul(0.5).toVar(), day: N = FACADE.sky.mul(0.03).add(vec3(1, 0.9, 0.74).mul(FACADE.glow as N).mul(0.12));
    const average: N = mix(ROOM.home, OFFICE, office).mul(together(litShare, lamp, level, pu, pv, bw.mul(row2.w), h)).mul(FACADE.room).mul(0.53).add(day), shown: N = mix(light.mul(level).mul(lamp).mul(FACADE.room).mul(0.55).mul(float(1).sub(drawn.mul(0.7))).add(day), average, blur);
    const coat: N = row1.w.toVar(), pure: N = share.mul(0.88).toVar();
    albedo.assign(mix(albedo, mix(vec3(0.012, 0.014, 0.015).add(vec3(0.55, 0.53, 0.49).mul(drawn).mul(BEHIND)), vec3(0.32, 0.38, 0.42), coat), pure));
    metal.assign(mix(metal, coat, pure)), rough.assign(mix(rough, 0.09, pure));
    emit.addAssign(shown.mul(pure).mul(float(1).sub(coat.mul(0.35))));
    glass.assign(pure);
    // (each pane hangs a little askew: the sun flashes in some of them, it is no ball on the wall)
    slope.assign(vec2(fract(throw0.mul(613.7)), fract(throw0.mul(97.1))).sub(0.5).mul(0.022).mul(pure).mul(float(1).sub(blur)));
    mirror.assign(meanOpposite(v, H, WIDE.element(gap.toInt()).x, ray, keyOn(nor).z.negate().max(0)).mul(pure));
    open.assign(float(1).sub(pure.mul(0.2)));

    // (further off than the lamp field reaches: the street's light on the lower storeys)
    emit.addAssign(albedo.mul((FACADE.street as N).mul(exp(v.max(0).div(-13))).mul(0.8).add(townGlow(v))));
    If(has(HAS.washed).greaterThan(0.5).and((FACADE.lens as N).greaterThan(0.01)), () => {
      const { on, line } = washOf({ seed, u, v, L, H, ground, lively: has(HAS.lively), pv });
      emit.addAssign(albedo.mul(on).mul(float(1).sub(pure.mul(0.5))).add(line));
    });
    // ---- the ground floor from further off: a band of light under a band of signs (near, `shops.ts` builds it)
    If(upper.lessThan(0.5).and(v.greaterThan(0)), () => {
      const shop: N = has(HAS.shop), lobby: N = has(HAS.lobby), shut: N = has(HAS.shutter), lively: N = has(HAS.lively);
      const unit: N = max(L.div(max(floor(L.div(5.6).add(0.5)), 1)), 1.5).toVar(), n: N = floor(u.div(unit)).toVar(), x: N = u.sub(n.mul(unit)).toVar(), id: N = seed.mul(31).add(n).toVar();
      const fascia: N = ground.sub(0.95), way: N = max(shop, max(lobby, shut));
      const gate: N = smoothstep(pu.negate(), pu, min(x.sub(0.16), unit.sub(0.16).sub(x))).mul(smoothstep(pv.negate(), pv, min(v.sub(0.12), min(fascia, 2.9).sub(v)))).mul(way);
      const hue: N = rnd(id, 7), pick: N = rnd(id, 8);
      const board: N = mix(mix(vec3(0.45, 0.06, 0.04), vec3(0.04, 0.12, 0.38), step(0.25, hue)), mix(mix(vec3(0.6, 0.36, 0.04), vec3(0.05, 0.26, 0.12), step(0.6, hue)), vec3(0.62, 0.6, 0.55), step(0.75, hue)), step(0.5, hue)).toVar();
      const onBoard: N = max(shop, shut).mul(smoothstep(pv.negate(), pv, v.sub(fascia))).mul(smoothstep(pv.negate(), pv, ground.sub(0.12).sub(v))).mul(smoothstep(pu.negate(), pu, min(x.sub(0.06), unit.sub(0.06).sub(x))));
      albedo.assign(mix(albedo, board, onBoard));
      emit.addAssign(board.mul(FACADE.sign).mul(onBoard).mul(step(pick, lively.mul(0.45).add(0.4))).mul(float(1).sub(shut)));
      const glow: N = mix(vec3(1, 0.74, 0.46), vec3(0.95, 0.98, 1), step(0.45, rnd(id, 9)));
      albedo.assign(mix(albedo, mix(vec3(0.02, 0.02, 0.02), vec3(0.3, 0.3, 0.3), shut), gate));
      emit.addAssign(glow.mul(FACADE.shop).mul(0.34).mul(gate).mul(float(1).sub(shut)));
    });
    const wet: N = wetness;
    albedo.mulAssign(float(1).sub(wet.mul(0.25).mul(float(1).sub(pure)))), rough.mulAssign(float(1).sub(wet.mul(0.3)));
    void d;
  };
}
