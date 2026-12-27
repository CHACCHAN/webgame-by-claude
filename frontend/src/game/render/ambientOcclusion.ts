import * as THREE from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Fn, cos, cross, dot, float, int, mat2, mix, normalize, screenCoordinate, select, sin, uniform, uv, vec2 } from 'three/tsl';
import { scaledTexture, screenView, surfaceBlur } from './screenSpace';

/**
 * Ambient occlusion from the depth buffer alone: how much of the half-space over each pixel's surface is taken by
 * nearby geometry. Our own, not three's GTAONode: that one cost 3.2 ms of GPU at 4K (half-size target) against the
 * whole scene's 10.9 ms, whatever its sample count, and this is a quarter of that for the same job here (corners,
 * under the cars, kerbs, bushes): the view position comes from the distance and two numbers of the projection
 * instead of a matrix product per tap, and the taps are eight on a spiral instead of horizons searched both ways.
 */
export interface OcclusionOptions {
  /** the occlusion's size as a fraction of the output's, per axis */
  scale: number;
  /** how far geometry occludes (m) */
  radius: number;
  /** the same, as the most it may span on screen (a fraction of the view's half height): taps far apart miss the texture cache */
  maxScreen: number;
  /** taps per pixel */
  samples: number;
  /** how dark full occlusion is (a number, or a uniform to change it live) */
  strength: number | Node<'float'>;
  /** the scene's colour, if something in it may be marked by its alpha as left alone (`spare`) */
  marked?: TextureNode | null;
}

/** the alpha of what the occlusion leaves alone; how much of the occlusion that is */
const SPARED = 8, SPARES = 0.8;
/**
 * The alpha an opaque material gives (`outputNode`) where its surface has its own hollows painted on: a face. The taps lie
 * as far apart there as a nose from an ear, and stood on the people's cheeks as dark blotches. `share`: 0 … 1 of it.
 * (Far over 1, for lights that are added to the picture add their alpha too; under 0 is a wet road's.)
 */
export const spare = (share: Node<'float'>): Node<'float'> => share.mul(SPARED - 1).add(1);

/** … read back from the scene's alpha: how far the occlusion leaves a pixel alone */
export const spared = (alpha: Node<'float'>): Node<'float'> => alpha.sub(SPARED * 0.4).div(SPARED * 0.5).saturate().mul(SPARES);

/** how dark the game's full occlusion is (`RenderHost`'s; live: `game.occlusion`) */
export const occlusionStrength = uniform(1.6);

/** the cosine below which a tap does not count: a flat surface must not occlude itself through the depth's rounding */
const BIAS = 0.12;
/** the turn from one tap of the spiral to the next (the golden angle: no two taps line up) */
const TURN = 2.39996;

/**
 * The occlusion of the scene whose depth buffer is `depth` (1 = open, 0 = closed in), blurred, as a texture of
 * `scale` times the output's size: sample it at the screen's uv.
 */
export function ambientOcclusion(depth: TextureNode, camera: THREE.PerspectiveCamera, o: OcclusionOptions, makeTexture = scaledTexture): TextureNode {
  const view = screenView(depth, camera);
  const { distance, point } = view, uHalf = view.half;

  const raw = Fn(() => {
    // Every point is taken where its depth was written: at the middle of a texel of the depth buffer. A depth read
    // "at" a place between texels is the nearest texel's, and put on the view ray of the place asked for it stands
    // up to a pixel's width over or under the surface it came from: on ground seen at a low angle the innermost
    // taps (9 cm from the centre) then stood high enough over it to occlude, or not, by where they fell between
    // two rows, and since the spiral grows evenly down the screen that came through as even bands across open
    // ground (4.5 % of the light on a runway's concrete and a dry lake, 24 rows apart; faint on dark asphalt).
    const size = vec2(depth.size(int(0)) as unknown as Node<'ivec2'>).toVar();
    const texel = vec2(1).div(size).toVar();
    const middle = (p: Node<'vec2'>) => p.mul(size).floor().add(0.5).mul(texel);
    // (this pass' own pixels lie on the corners of the depth's texels at half size: a quarter texel settles which)
    const at = middle(uv().add(texel.mul(0.25))).toVar();
    const d = distance(at).toVar();
    const P = point(at, d).toVar();
    // the surface's normal from the neighbours, on each axis the one nearer in depth (the other may be another surface)
    const along = (step: Node<'vec2'>) => {
      const a = distance(at.sub(step)).toVar(), b = distance(at.add(step)).toVar();
      return select(a.sub(d).abs().lessThan(b.sub(d).abs()), P.sub(point(at.sub(step), a)), point(at.add(step), b).sub(P));
    };
    const n = normalize(cross(along(vec2(texel.x, 0)), along(vec2(0, texel.y)))).toVar();
    n.assign(select(dot(n, P).greaterThan(0), n.negate(), n));
    // the radius, no wider on screen than `maxScreen` (near the camera a metre is half the picture)
    const reach = float(o.radius).min(d.mul(uHalf.y).mul(o.maxScreen)).toVar();
    const span = reach.div(uHalf.mul(d).mul(2)).toVar();
    // the spiral turned per pixel, in a pattern that repeats every five pixels both ways: the blur's five taps cancel it
    const turn = screenCoordinate.x.floor().add(screenCoordinate.y.floor().mul(2)).mod(5).mul((Math.PI * 2) / 5);
    const dir = vec2(cos(turn), sin(turn)).toVar();
    const next = mat2(Math.cos(TURN), Math.sin(TURN), -Math.sin(TURN), Math.cos(TURN));
    const closed = float(0).toVar();
    for (let i = 0; i < o.samples; i++) {
      const q = middle(at.add(dir.mul(span).mul((i + 0.5) / o.samples))).toVar();
      const v = point(q, distance(q)).sub(P).toVar();
      const vv = dot(v, v).toVar();
      // how high the tap stands over the surface (as a cosine), fading out towards the radius
      const over = dot(v, n).mul(vv.add(1e-6).inverseSqrt()).sub(BIAS).max(0);
      closed.addAssign(over.mul(vv.div(reach.mul(reach)).oneMinus().saturate()));
      dir.assign(next.mul(dir));
    }
    let shade: Node<'float'> = closed.mul(o.strength).mul(1 / o.samples).oneMinus().saturate();
    if (o.marked) shade = mix(shade, 1, spared(o.marked.sample(at).a));
    // (the sky is open)
    return select(depth.sample(at).r.greaterThanEqual(1), 1, shade);
  })();

  const noisy = makeTexture(raw, o.scale, 'occlusion');
  const texel = vec2(1).div(vec2(noisy.size(int(0)) as unknown as Node<'ivec2'>));
  const across = makeTexture(surfaceBlur(noisy, view, vec2(texel.x, 0)).r, o.scale, 'occlusion.across');
  return makeTexture(surfaceBlur(across, view, vec2(0, texel.y)).r, o.scale, 'occlusion.down');
}
