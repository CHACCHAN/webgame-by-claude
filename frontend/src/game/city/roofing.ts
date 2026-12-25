import { Fn, If, abs, clamp, cos, dFdx, dFdy, dot, exp, float, floor, fract, mat4, max, mix, select, sin, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { layerTexture } from '../render/surfaceTextures';
import { rnd, train } from './facadeKit';
import { STUFF } from './mesh';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the town's roofs are covered with, worked out per pixel along and down each slope (`solidMaterial` in `surfaces.ts`):
 *  - `roofTile`: pantiles (桟瓦), 26.5 cm across and 23.5 down: a hollow and a roll, each row lying over the next.
 *  - `slate`: cement slates (化粧スレート), 91 cm wide and 18.2 down, their lower edges notched, faded in streaks.
 *  - `seam`: sheets of coated steel (瓦棒 / 立平), a rib every 45 cm from the ridge to the eaves, rust where it is brown.
 *  - `membrane`: a flat roof's waterproof coat: grey, patched, the rims of the puddles that stood on it.
 * Returns [colour, roughness], [the normal's turn (world), share of all this].
 */
export const roofing = (stuff: N, paint: N, g: N, P: N): N =>
  Fn(() => {
    const macro = layerTexture('macro'), grit = layerTexture('concrete_c');
    const is = (k: number): N => step(abs(stuff.sub(k)), 0.5);
    const out: N = vec4(paint, 0.8).toVar(), turn: N = vec4(0, 0, 0, 0).toVar();
    const flat: N = g.xz.length().toVar(), H: N = select(flat.greaterThan(0.02), g.xz.div(max(flat, 0.02)), vec2(1, 0)).toVar(), T: N = vec2(H.y.negate(), H.x).toVar();
    // m along the eaves, m down the slope
    const at: N = vec2(dot(P.xz, T), dot(P.xz, H).div(max(g.y, 0.3))).toVar(), dx: N = dFdx(at).toVar(), dy: N = dFdy(at).toVar();
    const pa: N = max(abs(dx.x), abs(dy.x)).add(1e-4).toVar(), pd: N = max(abs(dx.y), abs(dy.y)).add(1e-4).toVar();
    const tiled: N = is(STUFF.roofTile).toVar(), slate: N = is(STUFF.slate).toVar(), seam: N = is(STUFF.seam).toVar(), coat: N = is(STUFF.membrane).toVar();
    If(tiled.add(slate).add(seam).add(coat).greaterThan(0.5).and(g.y.greaterThan(0.25)), () => {
      const M = (sx: number, sy: number, o: number): N => (texture(macro, at.div(vec2(sx, sy)).add(o)) as N).grad(dx.div(vec2(sx, sy)), dy.div(vec2(sx, sy)));
      const slow: N = M(9.7, 13.1, 0.13).toVar(), runs: N = M(0.83, 7.3, 0.41).toVar(), fine: N = (texture(grit, at.div(1.7)) as N).grad(dx.div(1.7), dy.div(1.7)).r.toVar();
      const col: N = paint.toVar(), rough: N = float(0.85).toVar(), a: N = float(0).toVar(), b: N = float(0).toVar();
      const u: N = at.x.add(20000).toVar(), v: N = at.y.add(20000).toVar();

      If(tiled.greaterThan(0.5), () => {
        const W = 0.265, D = 0.235, row: N = floor(v.div(D)).toVar(), k: N = floor(u.div(W)).toVar(), x: N = u.div(W).sub(k).toVar();
        const near: N = smoothstep(0.16, 0.05, pa).toVar(), own: N = rnd(k, row, 3).toVar();
        // across: a hollow, then the roll that covers the next one's edge
        const roll: N = step(0.7, x), y: N = clamp(x.sub(0.7).div(0.3), 0, 1), hollow: N = x.div(0.7).mul(2).sub(1);
        a.assign(mix(hollow.mul(0.3), cos(y.mul(Math.PI)).mul(-0.95), roll).mul(near)); // (rises up the hollow's sides, over the roll and down again)
        b.assign(float(-0.09).mul(smoothstep(0.2, 0.06, pd)));
        // the shade under each row's edge, the slit beside the roll; a tile here and there is a shade off, or came later
        const under: N = train(v, pd, float(D), float(0), float(0.02)), slit: N = float(1).sub(train(u, pa, float(W), float(0.006), float(W)));
        const lip: N = train(v, pd, float(D), float(D - 0.016), float(D));
        col.assign(paint.mul(own.sub(0.5).mul(0.3).mul(near).add(1)).mul(float(1).sub(under.mul(0.66))).mul(float(1).sub(slit.mul(0.5))).mul(lip.mul(0.25).add(1)).mul(mix(float(1), float(0.8).add(abs(hollow).mul(0.2)), float(1).sub(roll).mul(near))));
        col.mulAssign(slow.r.mul(0.5).add(0.74)), col.mulAssign(mix(float(1), fine.mul(0.5).add(0.75), 0.7));
        rough.assign(float(0.5).add(slow.b.mul(0.25)).add(own.mul(0.1)));
      });
      If(slate.greaterThan(0.5), () => {
        const W = 0.91, D = 0.182, row: N = floor(v.div(D)).toVar(), k: N = floor(u.div(W).add(fract(row.mul(0.5)))).toVar();
        const near: N = smoothstep(0.3, 0.08, pa).toVar(), own: N = rnd(k, row, 5).toVar();
        // (the lower edge comes in pieces a hand or two wide, every other one drawn up by two centimetres)
        const cut: N = step(0.52, rnd(floor(u.div(0.1517)), row, 6)).mul(0.022).mul(smoothstep(0.04, 0.015, pd)).toVar();
        const under: N = train(v.add(cut), pd, float(D), float(0), float(0.011)), joint: N = train(u.add(fract(row.mul(0.5)).mul(W)), pa, float(W), float(0), float(0.005)).mul(smoothstep(0.05, 0.02, pa));
        b.assign(train(v.add(cut), pd, float(D), float(D - 0.012), float(D)).mul(-0.35).mul(smoothstep(0.06, 0.02, pd)));
        col.assign(paint.mul(own.sub(0.5).mul(0.22).mul(near).add(1)).mul(float(1).sub(under.mul(0.62))).mul(float(1).sub(joint.mul(0.5))));
        // washed out in streaks, the coat gone chalky; green and black where it stays damp
        const pale: N = smoothstep(0.35, 0.8, runs.r.mul(0.55).add(slow.g.mul(0.5))), damp: N = smoothstep(0.5, 0.85, slow.b.mul(0.6).add(runs.g.mul(0.45)));
        const mean: N = dot(paint, vec3(0.3, 0.5, 0.2));
        col.assign(mix(col, col.mul(0.5).add(vec3(0.115, 0.113, 0.107).mul(mean.mul(4).add(0.35))), pale.mul(0.5)));
        col.assign(mix(col, col.mul(vec3(0.55, 0.62, 0.42)), damp.mul(0.7)));
        col.mulAssign(fine.mul(0.5).add(0.75));
        rough.assign(0.9);
      });
      If(seam.greaterThan(0.5), () => {
        const W = 0.455, k: N = floor(u.div(W)).toVar(), x: N = u.sub(k.mul(W)).toVar(), near: N = smoothstep(0.03, 0.01, pa).toVar();
        const rib: N = train(u, pa, float(W), float(0), float(0.034)).toVar(), left: N = train(u, pa, float(W), float(0), float(0.008)), right: N = train(u, pa, float(W), float(0.026), float(0.034)), shade: N = train(u, pa, float(W), float(0.034), float(0.06));
        a.assign(right.sub(left).mul(1.1).mul(near).add(sin(x.div(W).mul(6.283)).mul(0.014)).add(runs.g.sub(0.5).mul(0.02)));
        b.assign(slow.b.sub(0.5).mul(0.03));
        // (sheets of six metres: a lap across them; each sheet took the sun a little differently)
        const lap: N = train(v.add(rnd(k, 7).mul(0.4)), pd, float(5.46), float(0), float(0.012));
        col.assign(paint.mul(rnd(k, 8).sub(0.5).mul(0.12).add(1)).mul(float(1).sub(shade.mul(0.3))).mul(rib.mul(0.12).add(1)).mul(float(1).sub(lap.mul(0.5))).mul(slow.r.mul(0.36).add(0.82)));
        const brown: N = smoothstep(1.25, 1.7, paint.x.div(max(paint.z, 0.01))), rust: N = smoothstep(0.42, 0.8, runs.g.mul(0.55).add(slow.g.mul(0.55)).add(rib.mul(0.12)).add(lap.mul(0.2))).mul(brown.mul(0.75).add(0.12)).toVar();
        col.assign(mix(col, mix(vec3(0.2, 0.085, 0.035), vec3(0.09, 0.045, 0.028), fine), rust)), col.mulAssign(float(1).sub(smoothstep(0.45, 0.9, runs.r).mul(0.22)));
        rough.assign(mix(float(0.46).add(slow.b.mul(0.16)), float(0.92), rust));
      });
      If(coat.greaterThan(0.5), () => {
        const broad: N = (texture(macro, P.xz.div(23.3).add(0.27)) as N).grad(dFdx(P.xz).div(23.3), dFdy(P.xz).div(23.3)).toVar();
        const pond: N = broad.r.mul(0.6).add(slow.b.mul(0.5)).toVar(), rim: N = exp(pond.sub(0.52).div(0.018).pow(2).negate()).add(exp(pond.sub(0.57).div(0.012).pow(2).negate()).mul(0.6)), stood: N = smoothstep(0.51, 0.56, pond);
        // (a second coat from a roller, square by square, where it once leaked)
        const pc: N = vec2(floor(u.div(2.3)), floor(v.div(1.7))).toVar(), patched: N = step(rnd(pc.x, pc.y, 9), 0.07);
        col.assign(paint.mul(slow.g.mul(0.34).add(0.82)).mul(fine.mul(0.45).add(0.77)).mul(float(1).sub(stood.mul(0.2))).mul(float(1).sub(rim.mul(0.24))).mul(patched.mul(0.16).add(1)));
        rough.assign(float(0.86).sub(stood.mul(0.1)));
      });
      out.assign(vec4(col, clamp(rough, 0.2, 1)));
      // (`a` climbs along the eaves, `b` down the slope: the normal leans the other way)
      const down: N = vec3(H.x.mul(g.y), flat.negate(), H.y.mul(g.y));
      turn.assign(vec4(vec3(T.x, 0, T.y).mul(a.negate()).sub(down.mul(b)), 1));
    });
    return mat4(out, turn, vec4(0, 0, 0, 0), vec4(0, 0, 0, 0));
  })();
