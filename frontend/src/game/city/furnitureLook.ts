import { Fn, If, abs, atan, clamp, dFdx, dFdy, float, floor, fract, max, min, mix, select, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { gathering, grain } from '../render/grain';
import { layerTexture } from '../render/surfaceTextures';
import { STUFF } from './mesh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the furniture of the streets (`furniture.ts`) is made of, for `solidMaterial` in surfaces.ts: the spun concrete of the poles with the
 * seams of its mould, what the rain has run down it, the drivers' black and yellow sleeve; zinc with its flowers, dull and
 * streaked; paint on steel, knocked off down to the rust where cars, bicycles and bags have met it; and the signals' lamps, a round field
 * of diodes or the figure of one who stands or walks.
 */
const band = (v: N, a: N, b: N, w: N): N => smoothstep(w.negate(), w, v.sub(a)).mul(smoothstep(w, w.negate(), v.sub(b)));

interface Look {
  /** the attribute (0 … 1 each), its fourth number read out, the paint it stands for */
  look: N;
  stuff: N;
  paint: N;
  /** the face's normal, the place in its tile (m) and the steps of it from pixel to pixel */
  g: N;
  L: N;
  Lx: N;
  Ly: N;
  /** what other solid parts have there */
  albedo: N;
  rough: N;
  metal: N;
}
/** what takes the place of `albedo`, `rough` and `metal` on what is made of `STUFF.pole`, `galv` or `worn` */
export function furnitureLook(q: Look): { albedo: N; rough: N; metal: N } {
  // (rgb, and in one number the roughness and tenths of metal: a function of the shader gives one value back)
  const packed: N = (Fn(() => {
    const albedo: N = (q.albedo as N).toVar(), rough: N = (q.rough as N).toVar(), metal: N = (q.metal as N).toVar();
    drawn({ ...q, albedo, rough, metal });
    return vec4(albedo, floor(metal.mul(10).add(0.5)).add(clamp(rough, 0, 0.99)));
  }) as N)().toVar();
  return { albedo: packed.xyz, rough: fract(packed.w), metal: floor(packed.w).div(10) };
}
function drawn({ look, stuff, paint, g, L, Lx, Ly, albedo, rough, metal }: Look): void {
  const macro = layerTexture('macro'), concrete = layerTexture('concrete_c');
  // round a pole: the bearing (0 … 1), and its steps, which run on over the seam where it begins again
  const own: N = look.mul(255).toVar(), h: N = own.x.mul(16 / 255).toVar(), t: N = atan(g.x, g.z).div(6.28318).toVar(), whole = (v: N): N => fract(v.add(0.5)).sub(0.5);
  const dx: N = vec2(whole(dFdx(t)), dFdx(h)).toVar(), dy: N = vec2(whole(dFdy(t)), dFdy(h)).toVar(), px: N = max(max(abs(dx.x), abs(dy.x)), max(abs(dx.y), abs(dy.y))).add(1e-5).toVar();
  // (round a post the one side's place gives way to the other's by chance, a hand's breadth: at one bearing there was a line down every post)
  const level: N = abs(g.y).greaterThan(0.7), east: N = abs(g.x).greaterThan(abs(g.z).add(grain().sub(0.5).mul(gathering).mul(0.5))), on = (v: N): N => select(level, v.xz, select(east, v.zy, v.xy));
  const p: N = on(L).toVar(), qx: N = vec2(0, 0).toVar(), qy: N = vec2(0, 0).toVar();
  // (what goes only into `.grad` must be set by hand before the branches, or the second one reads 0)
  qx.assign(on(Lx)), qy.assign(on(Ly));
  const m = (size: number, off = 0): N => (texture(macro, p.div(size).add(off)) as N).grad(qx.div(size), qy.div(size));
  // (drawn out downwards: what the rain has run down there)
  const down = (size: number, off: number, by: number): N => (texture(macro, p.mul(vec2(1 / size, by / size)).add(off)) as N).grad(qx.mul(vec2(1 / size, by / size)), qy.mul(vec2(1 / size, by / size)));
  // what one sees of metal and paint within reach of the hand: dust and pores of half a millimetre (−1 … 1), and hairlines where keys, handlebars and ladders went along
  const close = (): [N, N] => {
    const far: N = max(qx.length(), qy.length()), dust: N = clamp((texture(concrete, p.div(0.55)) as N).grad(qx.div(0.55), qy.div(0.55)).r.sub(0.724).mul(26), -1, 1).toVar();
    return [dust, smoothstep(0.022, 0.004, abs(down(0.13, 0.77, 0.07).b.sub(0.56))).mul(smoothstep(0.55, 0.8, m(0.37, 0.15).r)).mul(smoothstep(0.0022, 0.0007, far)).toVar()];
  };
  If(abs(stuff.sub(STUFF.pole)).lessThan(0.5), () => {
    const seed: N = floor(own.y.add(0.5)).toVar(), which: N = own.z, s: N = seed.mul(0.137);
    const at = (a: number, b: number, off: N): N => (texture(macro, vec2(t.mul(a), h.div(b)).add(vec2(off, off.mul(2.3)))) as N).grad(dx.mul(vec2(a, 1 / b)), dy.mul(vec2(a, 1 / b)));
    const run: N = at(3, 11, s).toVar(), blot: N = at(1, 1.7, s).toVar(), fine: N = (texture(concrete, vec2(t.mul(1), h.mul(0.9))) as N).grad(dx.mul(vec2(1, 0.9)), dy.mul(vec2(1, 0.9))).r.sub(0.725).mul(5).toVar();
    If(which.lessThan(0.5), () => {
      // ---- concrete, spun in a mould of two halves: a ridge down either side; darker where the rain runs, and at its foot
      const c: N = mix(vec3(0.33, 0.325, 0.305), vec3(0.42, 0.41, 0.385), fract(s.mul(3.7))).mul(fine.mul(0.55).add(1)).toVar();
      c.mulAssign(blot.r.mul(0.16).add(0.92)), c.mulAssign(float(1).sub(smoothstep(0.52, 0.85, run.g).mul(0.42)));
      const q: N = fract(t.sub(s).mul(2)), off: N = min(q, float(1).sub(q)).mul(0.48).toVar();
      c.mulAssign(float(1).add(smoothstep(px.add(0.004), 0.002, off).mul(0.22)).sub(smoothstep(px.add(0.006), 0, abs(off.sub(0.011))).mul(0.3)));
      // (rust from the steps and the bands, in thin runs)
      const rust: N = smoothstep(0.7, 0.92, at(5, 7, s.add(0.4)).b).mul(smoothstep(1.2, 2.6, h)).mul(0.5);
      c.assign(mix(c, vec3(0.2, 0.115, 0.06), rust));
      const foot: N = smoothstep(1.5, 0, h.add(blot.g.mul(0.7)));
      albedo.assign(c.mul(float(1).sub(foot.mul(0.5)))), rough.assign(0.86), metal.assign(0);
    }).ElseIf(which.lessThan(1.5), () => {
      // ---- the drivers' sleeve: bands of yellow and black, level or winding round it, on a sheet with studs that no bill sticks to
      const wind: N = step(100, seed), v: N = h.div(0.3).add(t.mul(3).mul(wind)).toVar(), w: N = max(abs(dx.y).add(abs(dy.y)).div(0.3).add(abs(dx.x).add(abs(dy.x)).mul(3).mul(wind)), 0.004).mul(0.7).toVar();
      const f: N = fract(v).toVar(), black: N = band(f, 0, 0.5, w).add(smoothstep(w.negate(), w, f.sub(1))).toVar();
      const worn: N = smoothstep(0.62, 0.8, blot.g.mul(0.55).add(at(4, 0.31, s).r.mul(0.6))).toVar();
      const c: N = mix(vec3(0.72, 0.42, 0.018), vec3(0.018, 0.018, 0.019), black).mul(blot.r.mul(0.3).add(0.8)).toVar();
      c.assign(mix(c, vec3(0.2, 0.18, 0.14), worn.mul(0.55)));
      const stud: N = vec2(fract(t.mul(40)).sub(0.5), fract(h.mul(38)).sub(0.5)).length(), near: N = smoothstep(0.012, 0.004, px);
      c.mulAssign(float(1).add(smoothstep(0.36, 0.22, stud).mul(0.3).sub(smoothstep(0.1, 0, abs(stud.sub(0.42))).mul(0.25)).mul(near)));
      const foot: N = smoothstep(0.95, 0.4, h.add(blot.b.mul(0.3)));
      albedo.assign(c.mul(float(1).sub(foot.mul(0.35)))), rough.assign(mix(float(0.42), float(0.75), worn)), metal.assign(0);
    }).Else(() => {
      // ---- the grey one
      const stud: N = vec2(fract(t.mul(40)).sub(0.5), fract(h.mul(38)).sub(0.5)).length(), near: N = smoothstep(0.012, 0.004, px);
      const c: N = vec3(0.27, 0.285, 0.275).mul(blot.r.mul(0.35).add(0.78)).mul(float(1).sub(smoothstep(0.5, 0.85, run.g).mul(0.3))).toVar();
      c.mulAssign(float(1).add(smoothstep(0.36, 0.22, stud).mul(0.28).sub(smoothstep(0.1, 0, abs(stud.sub(0.42))).mul(0.25)).mul(near)));
      const q: N = abs(whole(t.sub(s)));
      albedo.assign(c.mul(float(1).sub(smoothstep(px.add(0.006), 0.003, q).mul(0.6)))), rough.assign(0.55), metal.assign(0);
    });
  }).ElseIf(abs(stuff.sub(STUFF.galv)).lessThan(0.5), () => {
    // ---- zinc: its flowers have gone dull, a little dirt runs down it; rust only here and there, a finger's breadth. (Until 12-26 the
    // slow noise weighed more than the fine one: whole patches a third of a sign's back across were rust.)
    const a: N = m(0.21).toVar(), b: N = m(1.9, 0.3).toVar();
    const spots: N = smoothstep(0.955, 1, a.b.mul(0.72).add(b.b.mul(0.28))).toVar(), wet: N = smoothstep(0.62, 1, down(0.27, 0.55, 0.07).g).toVar();
    albedo.assign(mix(paint.mul(a.r.mul(0.14).add(0.9)).mul(b.g.mul(0.1).add(0.93)).mul(float(1).sub(wet.mul(0.16))), vec3(0.2, 0.13, 0.08), spots.mul(0.5)));
    const [dust, line] = close();
    albedo.mulAssign(dust.mul(0.13).add(1).add(line.mul(0.3)));
    rough.assign(clamp(a.g.mul(0.18).add(0.42).add(spots.mul(0.3)).add(dust.mul(0.09)).sub(line.mul(0.12)), 0.2, 0.95)), metal.assign(float(0.55).mul(float(1).sub(spots)));
  }).ElseIf(abs(stuff.sub(STUFF.worn)).lessThan(0.5), () => {
    // ---- paint: thin and dull on what is turned to the sky, chipped, the rust creeping under its edges, grime where nobody wipes
    const a: N = m(0.27).toVar(), b: N = m(0.083, 0.2).toVar(), slow: N = m(2.3, 0.6).toVar(), wet: N = down(0.31, 0.4, 0.09).g.toVar();
    // (what is red is a post box, a hydrant's sign: looked after, painted anew)
    const kept: N = smoothstep(0.2, 0.4, paint.r.sub(paint.g)).mul(0.1);
    // (one chip in a few hundred of its surface, a centimetre across. Until 12-26 it was one in twenty, in heaps as wide as a hand: a cabinet
    // looked shot at)
    const n: N = a.b.mul(0.42).add(b.g.mul(0.42)).add(slow.b.mul(0.16)).sub(kept).toVar(), chip: N = smoothstep(0.908, 0.925, n).toVar(), creep: N = smoothstep(0.87, 0.92, n).toVar();
    const c: N = paint.mul(slow.r.mul(0.14).add(0.92)).mul(a.r.mul(0.05).add(0.975)).toVar();
    c.assign(mix(c, vec3(0.13, 0.115, 0.095), smoothstep(0.5, 1, wet.mul(0.7).add(slow.g.mul(0.42))).mul(0.3)));
    c.assign(mix(c, vec3(0.26, 0.14, 0.07), creep.mul(0.4)));
    c.assign(mix(c, mix(vec3(0.16, 0.075, 0.04), vec3(0.3, 0.29, 0.27), smoothstep(0.45, 0.7, b.r)), chip));
    const [dust, line] = close();
    c.mulAssign(dust.mul(0.08).add(1)), c.assign(mix(c, c.mul(0.7).add(0.1), line.mul(0.5)));
    albedo.assign(c), rough.assign(mix(clamp(a.g.mul(0.22).add(0.32).add(dust.mul(0.08)).add(line.mul(0.15)), 0.2, 0.9), float(0.82), max(chip, creep.mul(0.5)))), metal.assign(0);
  });
}

/** the nearest a point is to a stroke from a to b, `r` thick: < 0 inside */
const stroke = (p: N, ax: number, ay: number, bx: number, by: number, r: number): N => {
  const a: N = vec2(ax, ay), ba: N = vec2(bx - ax, by - ay), pa: N = p.sub(a), k: N = clamp(pa.dot(ba).div(Math.max(1e-6, (bx - ax) ** 2 + (by - ay) ** 2)), 0, 1);
  return pa.sub(ba.mul(k)).length().sub(r);
};
/** one who stands, one who walks (−1 … 1 to the right and up) */
const standing = (p: N): N => min(min(min(stroke(p, 0, 0.64, 0, 0.64, 0.14), stroke(p, 0, 0.3, 0, 0.02, 0.19)), min(stroke(p, -0.25, 0.32, -0.27, -0.12, 0.06), stroke(p, 0.25, 0.32, 0.27, -0.12, 0.06))), min(stroke(p, -0.1, 0, -0.1, -0.76, 0.085), stroke(p, 0.1, 0, 0.1, -0.76, 0.085)));
const walking = (p: N): N => min(min(min(stroke(p, -0.06, 0.66, -0.06, 0.66, 0.14), stroke(p, 0, 0.34, 0.04, 0, 0.14)), min(stroke(p, -0.04, 0.36, -0.36, 0.06, 0.055), stroke(p, 0.06, 0.36, 0.34, 0.08, 0.055))), min(min(stroke(p, 0, -0.04, -0.2, -0.38, 0.085), stroke(p, -0.2, -0.38, -0.36, -0.76, 0.075)), min(stroke(p, 0.06, -0.04, 0.2, -0.4, 0.085), stroke(p, 0.2, -0.4, 0.42, -0.7, 0.075))));

/**
 * A signal's lamp: `at` the place on its square (0 … 1), `which` lamp it is, `on` whether it shines, `tone` its colour, `px` a
 * pixel's share of the square. Gives rgb = the share of the light that comes from here (the diodes' own, for near), w = how much of it is the case's front.
 */
export const signalFace = Fn(([at, which, tone, px]: N[]) => {
  const p: N = at.sub(0.5).mul(2).toVar(), w: N = px.mul(2).add(1e-4).toVar(), r: N = p.length(), person: N = step(2.5, which).toVar();
  // (24 diodes across the round lamp, 20 across the square one, every second row half a step on)
  const across: N = mix(float(24), float(20), person), row: N = floor(at.y.mul(across)), cell: N = vec2(fract(at.x.mul(across).add(row.mod(2).mul(0.5))), fract(at.y.mul(across))).sub(0.5);
  const seen: N = smoothstep(0.5, 0.18, px.mul(across)), dots: N = mix(float(1), smoothstep(0.42, 0.2, cell.length()).mul(3.2), seen);
  const inside: N = smoothstep(w, w.negate(), r.sub(0.9)), pane: N = smoothstep(w, w.negate(), max(abs(p.x), abs(p.y)).sub(0.93));
  const figure: N = smoothstep(w.mul(1.2), w.mul(-1.2), mix(walking(p), standing(p), step(3.5, which)).add(0.01));
  const lit: N = mix(inside.mul(smoothstep(1.15, 0.2, r).mul(0.35).add(0.75)), figure.mul(pane).mul(1.25), person);
  return vec4((tone as N).mul(lit).mul(dots), float(1).sub(mix(inside, pane, person)));
}) as unknown as (at: N, which: N, tone: N, px: N) => N;
