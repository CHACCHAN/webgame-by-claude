import { Vector2, type PerspectiveCamera } from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Fn, If, Loop, cross, dot, float, fract, int, ivec2, luminance, max, min, mix, normalize, renderGroup, screenCoordinate, select, smoothstep, uint, uniform, vec2, vec3, vec4, countOneBits } from 'three/tsl';
import { scaledTexture, screenView, surfaceBlur, type ScreenView } from './screenSpace';
import { TUCKED, plainMark } from './temporalTargets';
import { cityLight } from './cityLight';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * What the things round a surface take from its light and give back to it (quality ultra on WebGPU, 12-25), in place of
 * `ambientOcclusion.ts`: a kerb's foot, the corner under a sill, the gap behind a sign, the ground between the legs of a
 * bench are dark in reality, and beside something lit or coloured they take its light. The occlusion of the other qualities
 * takes eight taps in a ball and knows one number; here each pixel looks along two lines across the picture (another two in
 * the next frame) and keeps, for each, which thirty-second parts of the half-circle over its surface are covered
 * (a bit mask: Therrien, Levesque and Gilet, "Screen Space Indirect Lighting with Visibility Bitmask", 2023). So:
 *  - what is thin (a pole, a wire, a rail) covers its own part and not all behind it: no dark halos round it;
 *  - what covers a part is seen there with its own light: that light comes back, times the surface's colour;
 *  - the parts are of equal weight for a matt surface (they are even in the sine), so flat ground does not darken itself.
 *
 * It is laid on the scene's picture before the frames are gathered over time (`TemporalAA`): eight taps a line and frame
 * are few, all of the frames' together are many. A surface's own colour is not known here; it is guessed from the pixel's (`TINT`).
 *
 * And by night in the town (`cast`): the shops light the pavement, and whoever stands before a window has his shade on it. Their light
 * is worked out without anything in between (`cityLight.ts`), so people, bicycles and parked cars stood on an evenly lit pavement as if
 * pasted on. A third line looks further out for what is bright by itself and for what stands before it: as much light as is hidden
 * is taken away.
 *
 * Live: `game.near`.
 */
export const NEAR = {
  /** the exponent on what is left open: 1 as worked out (what is out of the picture, and the far side of all that is seen, does not count: a little more) */
  strength: uniform(1.6),
  /** how much of the light that comes back is added; the most a thing may give (linear light: a lamp's own face counts as this) */
  bounce: uniform(1),
  most: uniform(1.5),
  /** … and how much of a signal colour's light (a lit tail lens): all by night; by day the lens is drawn as bright as it looks, but the road beside it sees none of it */
  lamps: uniform(1),
  /** 1: only what faces a surface lights it (0: whatever stands beside it, for a pair) */
  facing: uniform(1),
  /** how far things take part (m), and how much farther per metre of distance */
  reach: uniform(2.5),
  wider: uniform(0.02),
  /** how thick what is seen is taken to be (m) */
  thick: uniform(0.6),
  /** above this light a surface is lit by something else than its surroundings and loses nothing */
  above: uniform(1.6),
  /** how much of what the shops give is taken away where something stands before them (0: nothing); how far a shop's light is looked for (m); what is so light (from, to) lights others, and the most it counts */
  cast: uniform(1),
  shops: uniform(11),
  bright: uniform(new Vector2(0.9, 1.8)),
  brightest: uniform(5),
  else: uniform(0.25),
};
/** lines and taps a side; the widest span on screen (a share of the picture's height); no farther than this (m) */
const LINES = 2, TAPS = 6, SPAN = 0.28, FAR = 600;
/** … and those of the line that looks for the shops */
const SHOP_TAPS = 10, SHOP_SPAN = 0.6;
/** a surface sends back this much of what falls on it, and this much of the guess is the pixel's own colour */
const ALBEDO = 0.32, TINT = 0.8;
/** … if it is at least one part in so many as light as what lights it; a darker one the less */
const DARK = 5;

/** goes on from frame to frame, so that the frames' lines are others */
const beat: N = (uniform(0) as N).setGroup(renderGroup);
/** the shops light the street (by night in the town) */
const lamplit: N = (uniform(0) as N).setGroup(renderGroup);
export function nextNear() {
  beat.value = (beat.value + 0.6180340) % 1;
  lamplit.value = cityLight.on > 0 && cityLight.glow > 1 ? 1 : 0;
}

/** the normal a material left in the third and fourth channel (an octahedron unfolded; three's view has y up and z towards the eye), in screen space */
const unfolded = (m: N): N => {
  const z: N = float(1).sub(m.z.abs()).sub(m.w.abs()).toVar(), t: N = z.negate().max(0).toVar();
  return normalize(vec3(m.z.sub(select(m.z.greaterThanEqual(0), t, t.negate())), m.w.sub(select(m.w.greaterThanEqual(0), t, t.negate())).negate(), z.negate()));
};

/** the surface's normal in screen space (`ScreenView`), from the scene pass (`temporalTargets.ts`) or, where a material leaves none, from the depth */
function surfaceNormal(motion: N, view: ScreenView, texel: N, at: N, p: N, d: N, P: N): N {
  const m: N = plainMark(motion.load(p).toVar()).toVar(), n: N = vec3(0).toVar();
  If(m.z.greaterThan(TUCKED), () => {
    const along = (step: N): N => {
      const a: N = view.distance(at.sub(step)).toVar(), b: N = view.distance(at.add(step)).toVar();
      return select(a.sub(d).abs().lessThan(b.sub(d).abs()), P.sub(view.point(at.sub(step), a)), (view.point(at.add(step), b) as N).sub(P));
    };
    n.assign(normalize(cross(along(vec2(texel.x, 0)), along(vec2(0, texel.y)))));
  }).Else(() => {
    n.assign(unfolded(m));
  });
  return select(dot(n, P).greaterThan(0), n.negate(), n);
}

/**
 * `colour` (the scene's light as drawn) with its near surroundings' shade and light, as a node for a pass of the scene's size.
 * `scaled`: makes a texture of a share of that size.
 */
export function nearLight(colour: TextureNode, depth: TextureNode, motion: TextureNode, camera: PerspectiveCamera, marked: (alpha: N) => N, scaled: typeof scaledTexture): Node<'vec4'> {
  const view = screenView(depth, camera), scene = colour as N, D = depth as N;
  const raw = Fn(() => {
    const full: N = ivec2(D.size(int(0))).toVar(), size: N = vec2(full).toVar(), texel: N = vec2(1).div(size).toVar();
    const p: N = (ivec2(screenCoordinate.xy) as N).mul(2).min(full.sub(1)).toVar(), at: N = vec2(p).add(0.5).mul(texel).toVar();
    const middle = (q: N): N => q.mul(size).floor().add(0.5).mul(texel);
    const d: N = view.distance(at).toVar(), P: N = view.point(at, d).toVar(), out: N = vec4(0, 0, 0, 1).toVar();
    If(d.lessThan(FAR), () => {
      const n: N = surfaceNormal(motion, view, texel, at, p, d, P).toVar(), V: N = normalize(P).negate().toVar();
      // how far things take part, and that on the screen (pixels of the scene)
      const metre: N = size.y.div(view.half.y.mul(d).mul(2)).toVar();
      const reach: N = min(NEAR.reach.add(NEAR.wider.mul(d)), size.y.mul(SPAN).div(metre)).toVar(), span: N = reach.mul(metre).toVar();
      const thick: N = NEAR.thick.add(d.mul(0.01)).toVar();
      // (a pattern that repeats every five pixels both ways: the blur's five taps gather one of each)
      const c: N = screenCoordinate.floor().toVar();
      const turn: N = c.x.add(c.y.mul(2)).mod(5).div(5).add(beat), start: N = c.x.mul(2).add(c.y).mod(5).div(5).add(beat.mul(3)).fract().toVar(), round: N = fract(c.x.mul(0.754877).add(c.y.mul(0.569840)).add(beat.mul(7))).toVar();
      const light: N = vec3(0).toVar(), open: N = float(0).toVar(), weights: N = float(1e-4).toVar();
      /** the line across the picture at the angle `a`: its way, how much it counts, and which part (0 … 1) of the half-circle over the surface lies towards `v`, a direction on its `side` */
      const lineAt = (a: N) => {
        const way: N = vec2(a.cos(), a.sin()).toVar();
        const axis: N = normalize(cross(vec3(way, 0), V)).toVar(), T: N = cross(V, axis).toVar();
        const flat: N = n.sub(axis.mul(dot(n, axis))).toVar(), weight: N = flat.length().max(1e-4).toVar();
        const cosN: N = dot(flat, V).div(weight).toVar(), sinN: N = dot(flat, T).div(weight).toVar();
        // (the sine of the angle from the surface's normal)
        const part = (v: N, side: N): N => {
          const cosV: N = dot(v, V).clamp(-1, 1).toVar(), sinV: N = cosV.mul(cosV).oneMinus().max(0).sqrt().mul(side).toVar();
          const s: N = sinV.mul(cosN).sub(cosV.mul(sinN)), up: N = cosV.mul(cosN).add(sinV.mul(sinN));
          return select(up.greaterThan(0), s, side).mul(0.5).add(0.5);
        };
        return { way, weight, part };
      };
      /** the thirty-second parts between the two ends of what covers a surface */
      const bitsOf = (front: N, back: N, some: (bits: N) => void) => {
        const from: N = uint(min(front, back).mul(32).add(round).min(32)).toVar(), until: N = uint(max(front, back).mul(32).add(round).min(32)).toVar();
        If(until.greaterThan(from), () => some(uint(0xffffffff).shiftRight(uint(32).sub(until.sub(from))).shiftLeft(from).toVar()));
      };
      Loop({ start: 0, end: LINES, type: 'int', name: 'line' } as N, ({ line }: N) => {
        const { way, part, weight } = lineAt(float(line).add(turn).mul(Math.PI / LINES));
        const taken: N = uint(0).toVar();
        Loop({ start: 0, end: TAPS * 2, type: 'int', name: 'tap' } as N, ({ tap }: N) => {
          const side: N = select(tap.lessThan(TAPS), float(1), float(-1)).toVar(), i: N = float(tap.mod(TAPS)).add(start).div(TAPS).toVar();
          const q: N = middle(at.add(way.mul(side).mul(i.mul(i).mul(span).add(1.5).mul(texel)))).toVar();
          If(q.greaterThan(0).all().and(q.lessThan(1).all()), () => {
            const far: N = view.distance(q).toVar(), to: N = (view.point(q, far) as N).sub(P).toVar(), length: N = to.length().max(1e-4).toVar();
            const near: N = smoothstep(reach.mul(0.55), reach.mul(1.15), length).oneMinus().toVar();
            If(near.greaterThan(0).and(far.lessThan(FAR)), () => {
              // (from its front to its back)
              const front: N = part(to.div(length), side).toVar(), back: N = part(normalize(to.sub(V.mul(thick))), side).toVar();
              bitsOf(front, mix(front, back, near), (bits) => {
                const more: N = bits.bitAnd(taken.bitNot()).toVar();
                taken.assign(taken.bitOr(bits));
                If(more.notEqual(uint(0)), () => {
                  const c2: N = scene.load(ivec2(q.mul(size))).rgb.max(0).toVar(), top: N = max(c2.x, max(c2.y, c2.z)).max(1e-4);
                  // (what is seen of a thing gives its light to what it faces. A red car's sunlit flank lit the road under the car, which it has its back
                  // to: pure red, where a photograph has the darkest place of the picture)
                  const m: N = plainMark(motion.load(ivec2(q.mul(size))).toVar()).toVar(), faces: N = select(m.z.greaterThan(TUCKED), 1, smoothstep(-0.02, 0.25, dot(unfolded(m), to.div(length)).negate())).toVar();
                  const lens: N = smoothstep(0.8, 0.95, float(1).sub(min(c2.x, min(c2.y, c2.z)).div(top))).mul(smoothstep(0.5, 1, top));
                  light.addAssign(c2.mul(min(1, NEAR.most.div(top))).mul(mix(1, NEAR.lamps, lens)).mul(mix(1, faces, NEAR.facing)).mul(float(countOneBits(more) as N)).mul(weight));
                });
              });
            });
          });
        });
        open.addAssign(float(uint(32).sub((countOneBits(taken) as N))).mul(weight));
        weights.addAssign(weight);
      });
      const hidden: N = float(0).toVar();
      If(lamplit.mul(NEAR.cast).greaterThan(0).and(d.lessThan(60)), () => {
        const { way, part, weight } = lineAt(turn.add(round.mul(0.2)).mul(Math.PI));
        const span: N = min(NEAR.shops, size.y.mul(SHOP_SPAN).div(metre)).mul(metre).toVar();
        const shining: N = uint(0).toVar(), shut: N = uint(0).toVar(), given: N = float(0).toVar(), gives: N = float(0).toVar(), away: N = float(0).toVar();
        // (from the far end inwards: first what shines, then what stands before it)
        Loop({ start: 0, end: SHOP_TAPS * 2, type: 'int', name: 'tap' } as N, ({ tap }: N) => {
          const side: N = select(tap.lessThan(SHOP_TAPS), float(1), float(-1)).toVar(), i: N = float(int(SHOP_TAPS - 1).sub(tap.mod(SHOP_TAPS))).add(start).div(SHOP_TAPS).toVar();
          If(tap.equal(int(SHOP_TAPS)), () => {
            away.assign(0);
          });
          const q: N = middle(at.add(way.mul(side).mul(i.mul(i).mul(span).add(1.5).mul(texel)))).toVar();
          If(q.greaterThan(0).all().and(q.lessThan(1).all()), () => {
            const far: N = view.distance(q).toVar();
            If(far.lessThan(FAR), () => {
              const to: N = (view.point(q, far) as N).sub(P).toVar(), length: N = to.length().max(1e-4).toVar(), front: N = part(to.div(length), side).toVar();
              const y: N = luminance(scene.load(ivec2(q.mul(size))).rgb).toVar(), own: N = smoothstep(NEAR.bright.x, NEAR.bright.y, y).mul(smoothstep(NEAR.shops.mul(0.6), NEAR.shops, length).oneMinus()).toVar();
              If(own.greaterThan(0.02), () => {
                // (a shop's window goes down to the street, and what stands before it hides that part from the camera as from the
                // ground: seen from the pavement a light up to a storey high is taken to reach down to it)
                const down: N = n.y.lessThan(-0.6).and(dot(to, n).lessThan(5));
                bitsOf(front, select(down, side.mul(0.5).add(0.5), part(normalize(to.sub(V.mul(thick))), side)), (bits) => {
                  gives.assign(own.mul(y.min(NEAR.brightest)));
                  away.assign(length);
                  given.addAssign(gives.mul(float(countOneBits(bits.bitAnd(shining.bitNot())) as N)));
                  shining.assign(shining.bitOr(bits));
                });
              }).ElseIf(length.lessThan(away.mul(0.8)), () => {
                bitsOf(front, part(normalize(to.sub(V.mul(thick))), side), (bits) => {
                  const more: N = bits.bitAnd(shining).bitAnd(shut.bitNot()).toVar();
                  hidden.addAssign(gives.mul(float(countOneBits(more) as N)));
                  shut.assign(shut.bitOr(more));
                });
              });
            });
          });
        });
        // (of all the light there is: the shops' and, `else`, what comes from elsewhere)
        hidden.assign(hidden.div(given.add(NEAR.else.mul(32))).mul(weight.min(1)).mul(NEAR.cast).mul(smoothstep(35, 60, d).oneMinus()));
      });
      const share: N = smoothstep(FAR * 0.6, FAR, d).oneMinus();
      out.assign(vec4(light.div(weights.mul(32)).mul(share), mix(1, open.div(weights.mul(32)).sub(hidden), share)));
    });
    return out;
  })();
  const noisy = scaled(raw, 0.5, 'near', true) as N, half: N = vec2(1).div(vec2(noisy.size(int(0))));
  const across = scaled(surfaceBlur(noisy, view, vec2(half.x, 0) as N), 0.5, 'near.across', true) as N;
  const soft = scaled(surfaceBlur(across, view, vec2(0, half.y) as N), 0.5, 'near.down', true) as N;
  return Fn(() => {
    const full: N = ivec2(D.size(int(0))).toVar(), p: N = ivec2(screenCoordinate.xy).toVar(), c: N = scene.load(p).toVar();
    const d: N = view.distance(vec2(p).add(0.5).div(vec2(full))).toVar();
    // the four of the half-size picture round the pixel, each as far as it lies on the same surface
    const s: N = vec2(p).mul(0.5).toVar(), base: N = ivec2(s.floor()).toVar(), f: N = s.fract().toVar(), last: N = ivec2(soft.size(int(0))).sub(1).toVar();
    const sum: N = vec4(0).toVar(), weights: N = float(0).toVar();
    Loop({ start: 0, end: 4, type: 'int', name: 'corner' } as N, ({ corner }: N) => {
      const o: N = ivec2(corner.mod(2), corner.div(2)).toVar(), q: N = base.add(o).min(last).toVar();
      const w: N = mix(f.x.oneMinus(), f.x, float(o.x)).mul(mix(f.y.oneMinus(), f.y, float(o.y))).add(0.02);
      const off: N = view.distance(vec2(q.mul(2)).add(0.5).div(vec2(full))).sub(d).abs().div(d.mul(0.03).add(0.03));
      const k: N = w.mul(off.mul(off).add(0.02).reciprocal()).toVar();
      sum.addAssign(soft.load(q).mul(k));
      weights.addAssign(k);
    });
    const it: N = sum.div(weights).toVar();
    const y: N = luminance(c.rgb).max(1e-4).toVar(), lit: N = max(smoothstep(NEAR.above.mul(0.5), NEAR.above.mul(2), y), marked(c.a)).toVar();
    const left: N = mix(it.a.max(0.12).pow(NEAR.strength), 1, lit);
    // (what is far darker than what lights it is dark by itself: a tyre, fresh asphalt. It takes little: without this tyres stood brown
    // beside a sunlit road, and the road before a yellow car had orange smears)
    const from: N = luminance(it.rgb).div(it.a.oneMinus().max(0.05)).toVar(), dark: N = y.mul(DARK).div(from.add(1e-4)).clamp(0.06, 1);
    const own: N = mix(vec3(1), c.rgb.div(y).min(2.5), TINT).mul(dark.mul(ALBEDO));
    return vec4(c.rgb.max(0).mul(left).add(own.mul(it.rgb).mul(NEAR.bounce).mul(lit.oneMinus())), c.a);
  })() as Node<'vec4'>;
}
