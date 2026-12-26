import { Break, Fn, If, Loop, cameraPosition, dot, float, max, min, mix, normalize, positionWorld, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import type * as THREE from 'three';
import { cloudMap } from './clouds';
import { grain } from './grain';
import { SKY } from './sky';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The sea of clouds under a pass at dawn, as a surface with a shape (quality ultra): banks half a kilometre across with heads of a hundred metres
 * and puffs of twenty on them, sunlit on the sun's side, blue-grey in the hollows between. It was a level sheet with a pattern on it: from
 * the road, at a flat angle, a frozen lake (the judges of 12-26, beside photographs from Mt. Takabotchi and the Yatsugatake).
 *
 * The mesh is a plane at the heads' height (`HEAD` over the layer); each pixel walks on from there through the layer until it is under the clouds' face.
 * Where the land rises into them, they end softly at it.
 */
/** how far over the layer's height the heads reach, and how deep the hollows go under them (m) */
export const HEAD = 24, DEEP = 105;
const STEPS = 16;
/** the sizes a tile of the clouds' map stands for (m), and how much each counts */
const SIZES = [2900, 820, 235] as const, SHARES = [0.6, 0.28, 0.12] as const;

export function cloudSeaColour(o: { ground: THREE.Texture; box: N; level: N; lit: N; shade: N }): N {
  const map = cloudMap();
  return Fn(() => {
    const eye: N = (cameraPosition as N).toVar(), P: N = (positionWorld as N).toVar(), way: N = P.sub(eye).toVar(), far: N = way.length().toVar();
    way.divAssign(far);
    const drift: N = vec2(SKY.time.mul(2.4), SKY.time.mul(1.1)).toVar(), origin: N = (SKY.cloudOrigin as N).mul(SIZES[0]).toVar();
    // (how wide a pixel lies on the clouds: the maps' smaller copies far away; a flat angle does not count whole, or the banks would be smooth from a kilometre on)
    const wide: N = far.mul(0.0011).div(way.y.negate().max(0.02).sqrt()).toVar();
    const at = (p: N, k: number): N => {
      const q: N = p.add(drift.mul(1 + k * 0.4)).add(origin).div(SIZES[k]);
      const turned: N = k === 1 ? vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8))) : k === 2 ? vec2(q.x.mul(0.28).add(q.y.mul(0.96)), q.y.mul(0.28).sub(q.x.mul(0.96))) : q;
      return (texture(map, turned) as N).level(max(wide.mul(256 / SIZES[k]).log2(), 0));
    };
    /** the clouds' face over the hollows' ground (0 … 1); `fine`: with the puffs */
    const face = (p: N, fine: boolean): N => {
      const broad: N = at(p, 0).toVar(), bend: N = broad.ba.sub(0.5).mul(150);
      // (banks where the broad field is high, their heads from the billows)
      const bank: N = smoothstep(0.26, 0.62, broad.r);
      let h: N = broad.g.mul(SHARES[0]).add(at(p.add(bend), 1).g.mul(SHARES[1]));
      if (fine) h = h.add(at(p.add(bend.mul(0.4)), 2).g.mul(SHARES[2]));
      else h = h.add(0.5 * SHARES[2]);
      return h.mul(1.35).sub(0.12).mul(bank.mul(0.62).add(0.38)).clamp(0, 1);
    };
    const top: N = o.level.add(HEAD).toVar(), low = -DEEP;
    // ---- down through the layer until under the face
    const down: N = way.y.negate().max(0.012).toVar(), run: N = float(DEEP / STEPS).div(down).toVar();
    const t: N = far.add(run.mul(grain())).toVar(), before: N = far.toVar(), y: N = float(0).toVar(), gap: N = float(1).toVar(), was: N = float(1).toVar();
    Loop({ start: 0, end: STEPS, type: 'int', condition: '<', name: 'deeper' } as N, () => {
      const p: N = eye.add(way.mul(t)).toVar();
      gap.assign(p.y.sub(top).div(DEEP).add(1).sub(face(p.xz, false)));
      If(gap.lessThan(0), () => {
        Break();
      });
      was.assign(gap);
      before.assign(t);
      t.addAssign(run);
    });
    // (where the way crossed it, between the last two places)
    t.assign(mix(before, t, was.div(was.sub(gap).max(1e-3)).clamp(0, 1)));
    const p: N = eye.add(way.mul(t)).toVar(), h: N = face(p.xz, true).toVar();
    y.assign(top.add(low).add(h.mul(DEEP)));
    // ---- its light
    const step: N = max(wide.mul(2), 7).toVar(), sun: N = normalize(SKY.keyDir).toVar();
    const n: N = normalize(vec3(h.sub(face(p.xz.add(vec2(step, 0)), true)).mul(DEEP), step, h.sub(face(p.xz.add(vec2(0, step)), true)).mul(DEEP))).toVar();
    // (what stands towards the sun: the next head and the next bank)
    const flat: N = max(sun.xz.length(), 0.05), rise: N = sun.y.div(flat).max(0.14), to: N = sun.xz.div(flat).toVar();
    const over = (d: number): N => face(p.xz.add(to.mul(d)), false).sub(h).mul(DEEP).sub(rise.mul(d)).div(d * 0.35).clamp(0, 1);
    const shut: N = max(over(55), over(170)).toVar();
    const facing: N = dot(n, sun).add(0.24).div(1.24).clamp(0, 1).mul(shut.mul(0.85).oneMinus()).toVar();
    // (light goes some way into a cloud: the thin heads before the sun are bright as a whole)
    const through: N = dot(way, sun).clamp(0, 1).pow(6).mul(smoothstep(0.45, 0.9, h)).mul(0.5);
    const open: N = smoothstep(-0.05, 0.75, h).mul(0.62).add(0.38).toVar();
    const light: N = o.shade.mul(open).mul(n.y.mul(0.3).add(0.75)).add(o.lit.mul(facing.add(through).min(1.25)));
    // ---- where there is any: the land rises out of it, and nothing stands before the eye that crosses the layer
    const land: N = (texture(o.ground, p.xz.sub(o.box.xy).div(o.box.z)) as N).r;
    const thick: N = smoothstep(-2, 34, y.sub(land)).mul(smoothstep(28, 160, far)).mul(smoothstep(5200, 11500, far).oneMinus()).mul(smoothstep(0.02, 0.16, h)).toVar();
    return vec4(light, min(thick, 1));
  })();
}
