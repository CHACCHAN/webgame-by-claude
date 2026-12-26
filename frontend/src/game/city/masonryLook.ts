import { Fn, If, abs, clamp, dFdx, dFdy, float, floor, mat3, max, min, mix, mod, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { layerTexture } from '../render/surfaceTextures';
import { rnd } from './facadeKit';
import { STUFF } from './mesh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Concrete close by, on what is built of `Solids` (garden walls, steps, slabs, ledges, copings, plinths; `solidMaterial` in
 * `surfaces.ts`, at the best quality):
 *  - `block`: blocks of 390 × 190 mm in mortar joints of 10, the joints struck back; each block out of its own batch, a
 *    few of them bleeding lime; dark runs from the coping down.
 *  - `concrete`: what the boards left of it: a skin with pores and clouds, dark where the rain runs.
 * `q`: m along and up a wall, x and z on what lies flat. Returns [colour's factor], [the normal's turn (world)], [roughness on top, –, –].
 */
export const masonry = (stuff: N, g: N, q: N, flat: N): N =>
  Fn(() => {
    const macro = layerTexture('macro'), c = layerTexture('concrete_c'), n = layerTexture('concrete_n');
    const is = (k: number): N => step(abs(stuff.sub(k)), 0.5);
    const tone: N = vec3(1, 1, 1).toVar(), turn: N = vec3(0, 0, 0).toVar(), more: N = float(0).toVar();
    const at: N = q.toVar(), dx: N = dFdx(at).toVar(), dy: N = dFdy(at).toVar(), px: N = max(max(abs(dx.x), abs(dy.x)), max(abs(dx.y), abs(dy.y))).add(1e-5).toVar();
    const block: N = is(STUFF.block).toVar(), cast: N = is(STUFF.concrete).toVar(), up: N = vec3(g).toVar();
    If(block.add(cast).greaterThan(0.5).and(px.lessThan(0.2)), () => {
      const read = (map: N, sx: number, sy: number, o: number): N => (texture(map, at.div(vec2(sx, sy)).add(o)) as N).grad(dx.div(vec2(sx, sy)), dy.div(vec2(sx, sy)));
      const skin: N = read(c, 0.9, 0.9, 0.31).r.toVar(), cloud: N = read(c, 3.1, 3.1, 0.07).r.toVar(), bump: N = read(n, 0.9, 0.9, 0.31).xy.mul(2).sub(1).mul(float(1).sub(flat.mul(0.4))).toVar();
      // (a run on a cast wall begins somewhere and gives out again within a metre or two: drawn as long as on a wall of blocks, a
      // parapet of one metre was a bar code)
      const runs: N = mix(read(macro, 0.87, 2.3, 0.17), read(macro, 0.61, 6.3, 0.17), block).toVar(), wide: N = read(macro, 2.9, 11, 0.53).toVar(), slope: N = vec2(bump.x, bump.y).mul(0.55).toVar();
      const damp: N = mix(smoothstep(0.36, 0.66, cloud.mul(0.5).add(wide.b.mul(0.5))).mul(0.8).add(0.1), 1, block).toVar();
      const wet: N = smoothstep(0.42, 0.8, runs.g.mul(0.55).add(wide.r.mul(0.45))).mul(damp).mul(float(1).sub(flat.mul(0.6))).toVar();
      tone.assign(vec3(skin.mul(0.75).add(cloud.mul(0.55)).add(0.36)));
      If(block.greaterThan(0.5).and(flat.lessThan(0.5)), () => {
        const v: N = at.y.div(0.2).add(4000).toVar(), row: N = floor(v).toVar(), u: N = at.x.div(0.4).add(20000).add(mod(row, 2).mul(0.5)).toVar(), k: N = floor(u).toVar();
        const x: N = u.sub(k).sub(0.5).mul(0.4).toVar(), y: N = v.sub(row).sub(0.5).mul(0.2).toVar(), ex: N = float(0.2).sub(abs(x)).toVar(), ey: N = float(0.1).sub(abs(y)).toVar();
        const own: N = rnd(k, row, 11).toVar(), near: N = smoothstep(0.02, 0.004, px).toVar();
        const line = (d: N): N => clamp(float(0.005).sub(d).div(max(px, 0.003)).add(0.5), 0, 1).mul(min(float(1), float(0.012).div(px)));
        const joint: N = max(line(ex), line(ey)).toVar();
        // (the edge is broken: where the joint begins wanders by a millimetre or two, and falls in over three)
        const rim = (d: N): N => smoothstep(0.0125, 0.0055, d.add(skin.sub(0.5).mul(0.006))).mul(smoothstep(0.001, 0.004, d));
        slope.assign(slope.mul(float(1).sub(joint.mul(0.6))).add(vec2(rim(ex).mul(x.sign()), rim(ey).mul(y.sign())).mul(near).mul(0.75)));
        tone.mulAssign(own.mul(0.26).add(0.86).add(step(0.94, own).mul(0.12)));
        // light grey mortar in some, dark with moss in most
        tone.assign(mix(tone, vec3(0.5, 0.5, 0.47).mul(skin.mul(0.6).add(0.7)), joint.mul(0.85)));
        // lime that came out of a joint, run down over the block under it
        const lime: N = step(0.965, rnd(k, row, 12)).mul(smoothstep(0.07, 0.02, abs(x.add(runs.r.sub(0.5).mul(0.05))))).mul(smoothstep(-0.1, 0.09, y));
        tone.assign(mix(tone, vec3(1.5, 1.5, 1.46), lime.mul(0.55)));
      });
      // what the rain leaves: nearly black where it always runs, a breath of green in the damp
      tone.mulAssign(mix(vec3(1, 1, 1), vec3(0.42, 0.42, 0.4), wet.mul(mix(float(0.55), float(0.95), block))));
      tone.mulAssign(mix(vec3(1, 1, 1), vec3(0.9, 0.98, 0.82), smoothstep(0.5, 0.75, wide.b).mul(0.6)));
      more.assign(wet.mul(0.06).add(skin.oneMinus().mul(0.05)));
      const fade: N = smoothstep(0.03, 0.004, px);
      // (along the wall, up it; on what lies flat x and z)
      turn.assign(mix(vec3(up.z.mul(slope.x), slope.y, up.x.mul(slope.x).negate()), vec3(slope.x, 0, slope.y), flat).mul(fade));
    });
    return mat3(tone, turn, vec3(more, 0, 0));
  })();
