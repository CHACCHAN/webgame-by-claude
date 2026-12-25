import type * as THREE from 'three';
import { TempNode, type NodeBuilder } from 'three/webgpu';
import { Fn, If, clamp, context, float, floor, fract, max, mix, pmremTexture, positionWorld, roughness, smoothstep, step, vec3, vec4 } from 'three/tsl';
import { paneImage } from '../render/paneMirror';
import { probing } from '../render/reflectionProbe';
import { FACADE, rnd } from './facadeKit';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the panes of the town mirror. The game's reflection environment is the open sky over level ground; a window in a
 * street shows the sky only over the roofs of the houses opposite, and under them those houses, with the sun on their
 * upper storeys, and the street. Which houses stand there the shader does not know: they are thrown from the wall's own
 * dice, a street's width (`D`) away, and stay where they are, so that they pass by behind each pane as one drives.
 *  - `streetOpposite` is that picture for one ray: its light, and how much of the ray it takes (the rest is the sky, which
 *    is the environment's own);
 *  - `StreetSurroundings` lays it over the environment for the mirror image alone (the light on the matt wall stays
 *    what it was): three.js weighs both with the pane's own Fresnel, so nothing is counted twice.
 */

/** m from a wall to what stands opposite, by its gap's class (`Wall.gap`) */
export const ACROSS = [1.2, 1.2, 1.5, 3, 5, 9, 17, 38] as const;

export interface Ray {
  /** where on the wall it starts (m along, m over the ground there) */
  u: N;
  v: N;
  /** its way: along the wall, up, away from it (> 0) */
  r: N;
  /** m to the houses opposite, the height of the own house (m), its dice */
  D: N;
  H: N;
  seed: N;
  /** a pixel's size on the wall (m) */
  px: N;
  /** the way to the sun or moon in the same frame */
  key: N;
  /** how many of the houses there have a shop in them, 0 … 1 (0: a street of homes) */
  shops: N;
}

/** [light, share of the ray] */
export function streetOpposite({ u, v, r, D, H, seed, px, key, shops }: Ray): N {
  const t: N = D.div(max(r.z, 0.06)).toVar(), a: N = u.add(r.x.mul(t)).add(seed.mul(3.71)).toVar(), y: N = v.add(r.y.mul(t)).toVar();
  // how coarse the picture is there: the pixel's own size seen on, and the panes' unevenness
  const w: N = px.mul(1.5).add(t.mul(0.006)).add(0.04).toVar();
  const lot: N = floor(a.div(8.3)).toVar(), x: N = a.sub(lot.mul(8.3)).toVar(), id: N = lot.add(8192).toVar();
  const one: N = rnd(id, seed, 81).toVar(), two: N = fract(one.mul(61.7)).toVar(), three: N = fract(one.mul(911.3)).toVar();
  const top: N = mix(float(5.5), max(H.mul(1.05), 8).add(3), one).toVar();
  const under: N = smoothstep(w, w.negate(), y.sub(top)).toVar();
  // ---- its light: the sky's on all of it, the sun's (it comes from behind this house) over this house's own shadow
  const sun: N = max(key.z.negate(), 0).toVar(), edge: N = H.sub(D.mul(max(key.y, 0)).div(max(key.z.negate(), 0.05)));
  const lit: N = smoothstep(edge.sub(0.6), edge.add(0.6), y).mul(sun).toVar();
  const light: N = FACADE.sky.mul(0.34).mul(mix(float(0.55), float(1.25), clamp(y.div(max(top, 1)), 0, 1))).add(FACADE.sun.mul(lit).div(Math.PI)).toVar();
  const wall: N = mix(mix(vec3(0.56, 0.53, 0.47), vec3(0.36, 0.33, 0.3), step(0.45, two)), mix(vec3(0.24, 0.16, 0.12), vec3(0.62, 0.61, 0.58), step(0.5, three)), step(0.72, two)).toVar();
  // ---- its windows: a grid of its own, dark by day with some sky in them, some lit by night
  const n: N = floor(three.mul(3)).add(2), bw: N = float(8.3).div(n).toVar(), col: N = floor(x.div(bw)).toVar(), st: N = two.mul(0.5).add(3).toVar(), row: N = floor(y.sub(4).div(st)).toVar();
  const fx: N = x.sub(col.mul(bw)), fy: N = y.sub(4).sub(row.mul(st));
  const box = (q: N, lo: number, hi: N): N => smoothstep(w.negate(), w, q.sub(lo)).mul(smoothstep(w.negate(), w, hi.sub(q)));
  const window: N = box(fx, 0.45, bw.sub(0.45)).mul(box(fy, 0.9, st.sub(0.5))).mul(step(4, y)).toVar();
  const dice: N = rnd(id.mul(7).add(col), row.add(64), seed).toVar(), room: N = step(dice, shops.mul(0.2).add(0.24)).mul(fract(dice.mul(57.1)).pow(2).mul(0.95).add(0.2));
  const pane: N = FACADE.sky.mul(0.3).add(mix(vec3(1, 0.72, 0.42), vec3(0.95, 0.95, 0.9), step(0.6, fract(dice.mul(391.7)))).mul(FACADE.room).mul(FACADE.lit).mul(room).mul(0.5));
  // ---- the ground floor: shops, lit by night, or a home's window and door; the gap between two houses
  const shop: N = box(x, 0.4, float(7.9)).mul(box(y, 0.2, float(2.7))).toVar(), sign: N = box(x, 0.3, float(8)).mul(box(y, 3, float(3.8))).toVar();
  const goods: N = mix(vec3(1, 0.78, 0.5), vec3(0.9, 0.96, 1), step(0.5, two)).mul(FACADE.shop).mul(0.42).mul(one.mul(0.8).add(0.3));
  const hue: N = mix(vec3(0.75, 0.1, 0.06), mix(vec3(0.1, 0.25, 0.65), vec3(0.7, 0.68, 0.6), step(0.6, three)), step(0.35, three));
  const c: N = wall.mul(light).toVar(), sells: N = step(float(1).sub(shops.mul(0.75)), three).toVar();
  c.assign(mix(c, pane, window));
  c.assign(mix(c, goods.add(light.mul(0.06)), shop.mul(sells)));
  c.assign(mix(c, hue.mul(light.mul(0.8).add(FACADE.sign.mul(0.22))), sign.mul(sells)));
  c.assign(mix(c, vec3(0.05, 0.045, 0.04).mul(FACADE.sky.mul(3)).add(pane.mul(0.5)), box(x, 1.2, float(3)).add(box(x, 5.1, float(6.1))).mul(box(y, 0.35, float(2.15))).mul(float(1).sub(sells))));
  c.mulAssign(mix(float(1), float(0.45), smoothstep(0.5, 0.1, x.min(float(8.3).sub(x))).mul(step(0.5, fract(two.mul(13))))));
  // ---- the street before it
  const road: N = smoothstep(w, w.negate(), y).toVar();
  c.assign(mix(c, light.mul(0.12).add(FACADE.shop.mul(0.02)), road));
  // (what stands far down the street lies in the air: a mean of all of it)
  return vec4(c, under);
}

/** the material's environment: three.js' own, and over the mirror image of the glass what `mirror` says ([light, share of the ray taken], both 0 where there is no glass) */
export class StreetSurroundings extends TempNode {
  static get type() {
    return 'StreetSurroundingsNode';
  }
  private readonly sharp: StreetSurroundings | null;

  constructor(private readonly mirror: N, private readonly image = false) {
    super('vec3');
    this.sharp = image ? null : new StreetSurroundings(mirror, true);
  }

  /** (three.js: `envNode.context(createRadianceContext(roughness, …))` for the mirror image, another one for the light) */
  context(value: { getTextureLevel?: () => N }): N {
    return context(this.sharp && value?.getTextureLevel?.() === roughness ? this.sharp : this, value as never);
  }

  override setup(builder: NodeBuilder): N {
    const env = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    if (!env) return this.image ? this.mirror.xyz : vec3(0);
    let node = skies.get(env);
    if (!node) skies.set(env, (node = pmremTexture(env)));
    if (!this.image) return node;
    const thrown: N = node.mul(float(1).sub(this.mirror.w)).add(this.mirror.xyz);
    const ctx = builder.context as unknown as { getUV?: (n: unknown, b: NodeBuilder) => N };
    if (!probing() || !ctx.getUV) return thrown;
    // (near the shown car what really stands there, `paneMirror.ts`)
    const way: N = ctx.getUV(this, builder);
    return Fn(() => {
      const light: N = vec3(thrown).toVar(), D: N = way.toVar(), P: N = positionWorld.toVar(), glass: N = this.mirror.w.toVar();
      If(glass.greaterThan(0.02), () => {
        const real: N = paneImage(P, D).toVar();
        light.assign(mix(light, real.xyz, real.w));
      });
      return light;
    })();
  }
}
const skies = new WeakMap<THREE.Texture, N>();
