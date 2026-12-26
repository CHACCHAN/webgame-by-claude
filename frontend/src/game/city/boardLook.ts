import * as THREE from 'three';
import { If, abs, clamp, cos, exp, float, floor, fract, log2, luminance, max, min, mix, select, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { layerTexture } from '../render/surfaceTextures';
import { wetness } from '../render/weather';
import { CASE, MAKE } from './signs';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * How the town's signs look (the faces `Walls.board` makes; `facade.ts` calls `boardLook` for them). The sheets
 * (`tools/city/signs.cjs`) hold only what is printed or painted on a sign. What it is made of is worked out here from
 * the place on it in metres: a box of acrylic is brighter before its tubes than between them, a tube has aged or gone, the light
 * falls off to the frame, the panels meet in a dark seam, dust lies on the bottom inside, the sun has taken the red out of
 * it; a painted board has the pools of its lamps; letters that shine have a halo on their ground; diodes are dots from
 * nearby; a plate has bolts and what rust has run out of them.
 */
export const BOARDS = {
  /** the share of the lit signs that are on by day too */
  byDay: uniform(0.3),
  /** how uneven the tubes, how bright a painted board's lamps, a halo, neon: for a probe */
  tubes: uniform(1), lamps: uniform(1.15), halo: uniform(1), neon: uniform(3.2),
  /** how much purer than its print a lit sign's colour is by night: the tone curve makes what is bright pale, on photographs a red or green sign stays as strong as paint */
  dye: uniform(0.35),
};

export interface BoardOut {
  albedo: N;
  rough: N;
  metal: N;
  emit: N;
  slope: N;
  sheeting: N;
}
export interface BoardIn {
  /** the walls' attributes: [u, v on the sheets, x, y (m)], [FRONT.board, a number of its own, light, MAKE + 8 × CASE], [width, height (m), wear, its colouring (`signs.ts` `TINT`)] */
  wall: N;
  face: N;
  grid: N;
  /** per pixel: the way on the sheet, and metres on the board (taken before any branch) */
  dx: N;
  dy: N;
  px: N;
  /** the sheets, one a layer */
  sheets: THREE.Texture;
  /** `FACADE.sign`: how bright signs are at this time of day */
  level: N;
  /** 0 … 1 from whole numbers */
  rnd: (a: N, b?: N, c?: N) => N;
}

/** 1 on a line `half` wide to either side of 0, its share of the pixel where it is thinner than that */
const line = (off: N, half: number | N, px: N): N => {
  const h: N = float(half);
  return clamp(h.sub(off).div(px).add(0.5), 0, 1).mul(min(h.mul(2).div(px), 1));
};

export function boardLook({ wall, face, grid, dx, dy, px, sheets, level, rnd }: BoardIn, out: BoardOut): void {
  const sheet: N = floor(wall.x.mul(0.5)).toVar(), at: N = vec2(wall.x.sub(sheet.mul(2)), wall.y).toVar(), x: N = wall.z, y: N = wall.w, W: N = grid.x, H: N = grid.y, wear: N = grid.z;
  const seed: N = floor(face.y.add(0.5)).toVar(), lit: N = face.z, made: N = floor(face.w.add(0.5)).toVar(), box: N = floor(made.div(8)).toVar(), make: N = made.sub(box.mul(8)).toVar();
  const c: N = ((texture(sheets, at) as N).depth(sheet.toInt()) as N).grad(dx, dy).rgb.toVar();
  // (the same picture in other colours: `turned` in `signs.ts`)
  const dark: N = step(5.5, grid.w).toVar(), way: N = floor(grid.w.add(0.5)).sub(dark.mul(6)).toVar(), swap: N = step(2.5, way).toVar(), round: N = way.sub(swap.mul(3)).toVar();
  const turn = (v: N): N => {
    const p: N = mix(v, v.grb, swap).toVar(), q: N = mix(mix(p, p.brg, step(0.5, round)), p.gbr, step(1.5, round)).toVar(), own: N = step(0.5, way);
    const green: N = max(q.y.sub(max(q.x, q.z)), 0).mul(own), blue: N = max(q.z.sub(max(q.x, q.y)), 0).mul(own);
    return q.add(vec3(0, blue.mul(0.09).sub(green.mul(0.5)), green.mul(0.09).sub(blue.mul(0.4))));
  };
  c.assign(turn(c)), c.assign(mix(c, c.add(float(0.96).sub(max(c.x, max(c.y, c.z))).sub(min(c.x, min(c.y, c.z)))).max(0.004), dark));
  const macro = layerTexture('macro'), day: N = step(level, 1).toVar(), night: N = float(1).sub(day);
  // (by day most are off: which, is the sign's own; a board of diodes says nothing when it is off, and is on)
  const on: N = max(lit, 0).mul(mix(step(rnd(seed, 5), mix(float(BOARDS.byDay), 0.94, step(abs(make.sub(MAKE.led)), 0.5))), 1, night)).toVar();
  const edge: N = min(min(x, W.sub(x)), min(y, H.sub(y))).toVar();
  const run: N = texture(macro, vec2(x.div(1.3).add(seed.mul(0.137)), y.div(8).add(seed.mul(0.31)))).toVar(), blot: N = texture(macro, vec2(x, y).div(1.9).add(seed.mul(0.217))).toVar();
  // ---- what the years did: the red has gone first; rain has run down it
  const fade: N = wear.mul(wear).mul(rnd(seed, 11)).toVar();
  c.addAssign(vec3(0.1, 0.17, 0.15).mul(vec3(1, 1, 1).sub(c)).mul(fade));
  const streak: N = smoothstep(0.5, 0.85, run.g.mul(0.75).add(blot.b.mul(0.25))).mul(wear).toVar();
  const grime: N = streak.mul(0.3).add(exp(y.div(-0.05)).mul(blot.r.mul(1.4)).mul(wear).mul(0.45)).add(exp(H.sub(y).div(-0.04)).mul(wear).mul(0.25)).toVar();
  out.albedo.assign(c.mul(0.72).mul(float(1).sub(clamp(grime, 0, 0.7))));

  If(make.lessThan(0.5).or(make.equal(MAKE.letters)).or(make.equal(MAKE.neon)).or(make.equal(MAKE.led)), () => {
    // ---- in a case with a frame round its face
    const fw: N = min(H.mul(0.05).add(0.006), 0.03), frame: N = clamp(fw.sub(edge).div(px).add(0.5), 0, 1).mul(smoothstep(0.03, 0.012, px).mul(0.75).add(0.25)).toVar();
    out.rough.assign(0.2);
    const shines: N = vec3(0).toVar();
    If(make.lessThan(0.5), () => {
      // ---- tubes along the longer side, one row every 36 cm, each 1.2 m long (a sign put up lately has diodes: even)
      const flat: N = step(H, W), A: N = mix(y, x, flat), B: N = mix(x, y, flat), LA: N = max(W, H), LB: N = min(W, H);
      const rows: N = max(floor(LB.div(0.36).add(0.5)), 1), r: N = B.div(LB).mul(rows), row: N = floor(r), n: N = max(floor(LA.div(1.24).add(0.5)), 1), q: N = A.div(LA).mul(n).sub(0.5).toVar(), k: N = floor(q).toVar(), f: N = q.sub(k).toVar();
      const uneven: N = select(rnd(seed, 7).greaterThan(0.35), float(1), float(0.3)).mul(BOARDS.tubes).mul(smoothstep(0.16, 0.06, px)).toVar();
      // (how bright each still is: one in twenty has gone, some are at their end)
      const own = (i: N): N => {
        const a: N = rnd(seed.mul(31).add(row), i.add(2), 13);
        return select(a.lessThan(0.05), float(0.25), select(a.lessThan(0.14), float(0.62), a.mul(0.22).add(0.86)));
      };
      const tube: N = mix(own(k), own(k.add(1)), smoothstep(0.32, 0.68, f)).toVar();
      const profile: N = cos(fract(r).sub(0.5).mul(6.2832)).mul(0.5).add(0.5), gap: N = smoothstep(0.13, 0, abs(f.sub(0.5)).mul(LA.div(n)));
      // (thin or yellowed acrylic shows its tubes: bands half as bright again as what lies between them)
      const bands: N = rnd(seed, 31).mul(0.55).add(0.22);
      const bright: N = mix(1, profile.mul(bands).add(float(0.91).sub(bands.mul(0.5))).mul(tube).mul(float(1).sub(gap.mul(0.16))), uneven).toVar();
      // (towards the frame it is darker, and darkest in the corners; the ends of the tubes are brown)
      bright.mulAssign(smoothstep(-0.01, 0.13, x.min(W.sub(x))).mul(0.3).add(0.7).mul(smoothstep(-0.01, 0.09, y.min(H.sub(y))).mul(0.28).add(0.72)));
      // the panels it is put together from: a dark joint, each a little different
      const long: N = step(2.3, W), side: N = x.sub(W.mul(0.5)).div(1.82).add(0.5), joint: N = line(min(fract(side), float(1).sub(fract(side))).mul(1.82), 0.003, px).mul(long);
      bright.mulAssign(mix(1, rnd(seed, floor(side).add(40), 17).mul(0.1).add(0.93), long).mul(float(1).sub(joint.mul(0.75))));
      // dust, and what has died in there, on the floor of the case
      const dust: N = exp(y.sub(fw).max(0).div(-0.045)).mul(blot.g.mul(1.6).sub(0.25).clamp(0, 1)).mul(wear);
      bright.mulAssign(float(1).sub(clamp(dust.mul(0.75).add(streak.mul(0.22)), 0, 0.8)));
      // (tubes of another white than next door's; the old cover has gone the colour of tea)
      const hue: N = rnd(seed, 29), warm: N = mix(vec3(1, 1, 1), vec3(1.05, 0.93, 0.68), rnd(seed, 19).mul(wear)).mul(select(hue.lessThan(0.25), vec3(0.9, 0.98, 1.1), select(hue.greaterThan(0.78), vec3(1.08, 0.98, 0.82), vec3(1, 1, 1))));
      shines.assign(c.mul(warm).mul(bright));
      out.albedo.mulAssign(float(1).sub(joint.mul(0.7)));
    }).ElseIf(make.equal(MAKE.led), () => {
      // ---- diodes, 10 mm apart: dots while one can see them; the picture's own black is a black mask
      const dot: N = vec2(fract(x.div(0.01)).sub(0.5), fract(y.div(0.01)).sub(0.5)).length(), seen: N = smoothstep(0.007, 0.003, px);
      const dots: N = mix(1, smoothstep(0.4, 0.22, dot).mul(3.1), seen);
      shines.assign(c.mul(c).mul(dots).mul(2.4));
      out.albedo.assign(vec3(0.012, 0.012, 0.013)), out.rough.assign(0.55);
    }).Else(() => {
      // ---- letters or tubes that shine themselves, and their halo on the ground behind (the sheet, blurred)
      const lod: N = max(log2(max(max(abs(dx.x), abs(dx.y)), max(abs(dy.x), abs(dy.y))).mul(2048)), 0).toVar(), neon: N = step(abs(make.sub(MAKE.neon)), 0.5);
      const soft = (l: number): N => turn((texture(sheets, at) as N).depth(sheet.toInt()).level(max(lod, l)).rgb.toVar());
      const inside: N = smoothstep(0, 0.09, edge), near: N = soft(2.6), wide: N = soft(4.4).mul(inside);
      const strong: N = smoothstep(0.1, 0.42, max(c.x, max(c.y, c.z))).toVar();
      const core: N = c.mul(strong).mul(mix(float(0.85), BOARDS.neon, neon)).toVar();
      const halo: N = near.mul(near).mul(0.5).add(wide.mul(wide).mul(1.1)).add(wide.mul(0.04)).mul(mix(float(0.7), float(1.6), neon)).mul(BOARDS.halo);
      shines.assign(core.add(halo.mul(float(1).sub(strong.mul(0.7)))));
      // (a channel letter is dimmer at its rim; a glass tube shows where it is held)
      out.rough.assign(mix(mix(float(0.45), float(0.25), strong), 0.3, neon));
    });
    shines.mulAssign(on.mul(level));
    shines.assign(max(shines.add(shines.sub(luminance(shines)).mul(BOARDS.dye.mul(night))), 0));
    // the frame: brushed or painted metal, its edges turned; a little of the sign's light on it
    const alu: N = select(box.lessThan(0.5), vec3(0.46, 0.47, 0.48), select(box.lessThan(1.5), vec3(0.62, 0.61, 0.58), select(box.lessThan(2.5), vec3(0.035, 0.036, 0.038), vec3(0.1, 0.075, 0.055)))).toVar();
    const inX: N = step(x.min(W.sub(x)), y.min(H.sub(y))), way: N = mix(vec2(0, select(y.lessThan(H.mul(0.5)), float(1), float(-1))), vec2(select(x.lessThan(W.mul(0.5)), float(1), float(-1)), 0), inX);
    out.slope.assign(way.mul(smoothstep(0.35, 0.95, edge.div(fw)).mul(0.55).sub(smoothstep(0.3, 0, edge.div(fw)).mul(0.5))).mul(frame));
    out.albedo.assign(mix(out.albedo, alu.mul(float(1).sub(clamp(grime.mul(1.2), 0, 0.6))), frame));
    out.emit.assign(shines.mul(float(1).sub(frame)).add(shines.mul(frame).mul(0.05)));
    out.metal.assign(frame.mul(step(box, 0.5)).mul(0.6)), out.rough.assign(mix(out.rough, 0.42, frame));
  }).ElseIf(make.equal(MAKE.panel), () => {
    // ---- a painted board and the lamps on arms before it, one every 1.3 m or so, throwing pools down it
    const n: N = max(floor(W.div(1.3).add(0.5)), 1), gap: N = W.div(n), f: N = fract(x.div(gap)).sub(0.5).mul(gap).toVar(), low: N = H.sub(y).add(0.1).toVar();
    const pool = (off: N): N => { const d2: N = off.mul(off).add(low.mul(low)).add(0.13); return float(0.36 * 0.13).div(d2.mul(d2.sqrt())); };
    const light: N = pool(f).add(pool(f.add(gap))).add(pool(f.sub(gap))).toVar();
    // (a big one, `bigBoards.ts`: floodlights a metre before its foot, one every 2.6 m: bright over each of them, evenly dim at its head)
    const tall: N = step(2.3, H), across: N = cos(x.div(W.div(max(floor(W.div(2.6).add(0.5)), 1))).sub(0.5).mul(6.2832)).mul(exp(y.div(-1.1))).mul(0.4);
    light.assign(mix(light, exp(y.div(-5.2)).mul(1.25).mul(smoothstep(-0.5, 0.9, y)).mul(across.add(1)), tall));
    const warm: N = mix(vec3(1, 0.74, 0.46), vec3(1, 0.95, 0.88), step(0.55, rnd(seed, 23)));
    out.rough.assign(0.6);
    out.emit.assign(out.albedo.mul(light).mul(warm).mul(on).mul(level).mul(BOARDS.lamps));
    const rim: N = line(edge, 0.012, px);
    out.albedo.mulAssign(float(1).sub(rim.mul(0.5)));
  }).ElseIf(make.equal(MAKE.vinyl), () => {
    // ---- vinyl, strung tight at its eyes and never quite flat
    // (in a white case: paper or film, stuck flat on glass or a wall, the shop's light through it)
    const pane: N = step(3.5, box).toVar(), flat: N = max(step(abs(box.sub(1)), 0.5), pane).toVar();
    const pull: N = sin(x.mul(5.3).add(blot.r.mul(4)).add(seed)).mul(0.09).add(blot.g.sub(0.5).mul(0.35));
    out.slope.assign(vec2(pull, sin(y.mul(4.1).add(blot.b.mul(5))).mul(0.07))), out.rough.assign(mix(0.36, 0.62, flat));
    out.slope.mulAssign(float(1).sub(flat.mul(0.85)));
    out.emit.assign(c.mul(mix(on, max(lit, 0), flat)).mul(level));
    // (in a bronze one: a paper lantern, its lamp a little under the middle; its width says where on it this ring begins, its age how high the ring is)
    const hung: N = step(abs(box.sub(CASE.bronze)), 0.5).toVar(), up: N = W.add(y.div(H).mul(wear)).sub(0.43).div(0.3);
    // (the hoops the paper is glued on, one every 3 cm)
    const hoop: N = fract(W.add(y.div(H).mul(wear)).mul(H).div(max(wear, 0.05)).div(0.03)).toVar(), ribs: N = line(min(hoop, float(1).sub(hoop)).mul(0.03), 0.0014, px).mul(hung).toVar();
    out.emit.assign(mix(out.emit, c.mul(vec3(1.25, 0.95, 0.72)).mul(exp(up.mul(up).negate()).mul(1.05).add(0.22)).mul(float(1).sub(ribs.mul(0.45))).mul(on).mul(level), hung));
    out.albedo.mulAssign(float(1).sub(ribs.mul(0.3)));
    out.rough.assign(mix(mix(out.rough, 0.7, hung), 0.07, pane)), out.slope.mulAssign(float(1).sub(max(hung, pane)));
  }).ElseIf(make.equal(MAKE.plate), () => {
    // ---- enamelled metal: a turned edge, a bolt in each corner, rust that has begun there and at the rim
    const cx: N = x.min(W.sub(x)), cy: N = y.min(H.sub(y)), inset: N = min(min(W, H).mul(0.14), 0.045);
    const top: N = step(H.mul(0.5), y), bolt: N = vec2(cx.sub(inset), cy.sub(inset)).length().toVar(), sees: N = smoothstep(0.012, 0.004, px).toVar();
    const below: N = mix(inset, H.sub(inset), top).sub(y), drip: N = smoothstep(0.02, 0.004, abs(cx.sub(inset).add(run.b.sub(0.5).mul(0.012)))).mul(step(0, below)).mul(exp(below.div(-0.14)));
    const rust: N = max(smoothstep(0.026, 0.006, bolt.sub(blot.g.sub(0.5).mul(0.02))), drip.mul(0.8)).add(smoothstep(0.012, 0, edge.sub(blot.r.sub(0.62).mul(0.03)))).clamp(0, 1).mul(wear).mul(smoothstep(0.03, 0.008, px)).toVar();
    out.albedo.assign(mix(out.albedo, vec3(0.17, 0.075, 0.035).mul(blot.b.mul(0.8).add(0.6)), rust.mul(0.85)));
    const head: N = smoothstep(0.0075, 0.0055, bolt).mul(sees);
    out.albedo.assign(mix(out.albedo, vec3(0.24, 0.23, 0.22), head)), out.metal.assign(head.mul(0.5));
    out.slope.assign(vec2(select(x.lessThan(W.mul(0.5)), float(-1), float(1)).mul(smoothstep(0.012, 0.002, cx)), select(y.lessThan(H.mul(0.5)), float(-1), float(1)).mul(smoothstep(0.012, 0.002, cy))).mul(0.6).mul(sees));
    out.rough.assign(mix(mix(float(0.34), float(0.5), streak), 0.9, rust));
    out.emit.assign(c.mul(on).mul(level).mul(0.9));
  }).Else(() => {
    // ---- a traffic sign: sheeting, that sends headlights back; the rain has left its marks on it
    out.rough.assign(0.36), out.sheeting.assign(float(1).sub(blot.g.mul(0.25)));
    out.albedo.assign(c.mul(0.72).mul(blot.r.mul(0.2).add(0.86)));
  });
  out.rough.assign(mix(out.rough, 0.12, (wetness as N).mul(0.6)));
}
