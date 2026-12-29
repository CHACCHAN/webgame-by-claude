import type * as THREE from 'three';
import type { NodeBuilder } from 'three/webgpu';
import { Fn, If, Loop, abs, clamp, cos, float, floor, ivec2, max, mix, normalWorld, normalWorldGeometry, positionWorld, renderGroup, select, shadow, sin, smoothstep, step, texture, textureLoad, uniform, vec2, vec3 } from 'three/tsl';
import { grain } from './grain';
import type { Vec3, Float } from './tslNoise';
import type { FarShade } from './farShade';
import { cityShade } from './cityLight';
import { SHADE_SIZE } from './lightAtlas';
import { X } from '../x';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** where the shadow map lies this frame (`LightRig.aimKey`): its middle, its two axes on the ground of the light, half its side */
export interface KeyMapFrame {
  at: THREE.Vector3;
  x: THREE.Vector3;
  y: THREE.Vector3;
  half: number;
}

/** the shadow map gives way to the baked shade over this share of its half side, at its edge */
const EDGE = 0.18;
/** … and the near map to the far one */
const NEAR_EDGE = 0.2;

/** The square round the shown car that has a map of its own (quality ultra): what throws it is no light, only a place (`LightRig.near`). */
export interface NearKey {
  light: THREE.Object3D & { target: THREE.Object3D; shadow: THREE.DirectionalLightShadow };
  map: KeyMapFrame;
}

/**
 * `map`: how much of the shadow map is read (1; 0 under closed cloud, `Preset.overcast`: nothing throws a sharp
 * shadow then, the map is not drawn either, and what is left is the baked shade of land, roofs and trees, which is
 * as soft as its cells are wide). Set it to 0 before the map stops being drawn (`Game.applyTimeOfDay`): the map
 * then holds whatever it held.
 * `soft`: how fast a shadow's edge grows wide with the distance from what throws it (`contactFilter`): the tangent
 * of half the sun's width in the sky. The real sun has 0.0047; a thin veil over it, as it is at dawn, has more.
 * `near`: how much of the near map is read (0: the far one everywhere, for a pair).
 */
export const keyShadow = { map: 1, soft: 0.006, near: 1 };

/**
 * How much of the sun reaches the AIR at P (`farAir.ts`): the height the land's shadow stands to there, passed softly, over `soft` metres up and down.
 * The few places a ray is asked at would else print the shadow's edge into the haze, once for each of them, like cut paper before the hills.
 */
export function shadeInAir(shade: FarShade, P: N, soft: number): N {
  const frame: N = uniform(shade.frame).setGroup(renderGroup), scale: N = uniform(shade.scale).setGroup(renderGroup);
  const g: N = P.xz.sub(frame.xy).mul(frame.zw).sub(0.5);
  const i: N = floor(g).toVar(), f: N = g.sub(i).toVar();
  const read = (dx: number, dz: number): N => {
    const t: N = textureLoad(shade.atlas.texture, ivec2(clamp(i.add(vec2(dx, dz)), 0, SHADE_SIZE - 1) as N));
    return t.r.mul(256).add(t.g).mul(255);
  };
  const top: N = mix(mix(read(0, 0), read(1, 0), f.x), mix(read(0, 1), read(1, 1), f.x), f.y).mul(scale.y.div(65535)).add(scale.x);
  return mix(1, smoothstep(-soft, soft, P.y.sub(top)), scale.w);
}

/**
 * How much of the baked shade's light a point gets: x from the land alone, y from the land, the roofs and the trees
 * (`render/farShade.ts`). Four texels read and blended by hand: the land's height is 16 bits in two bytes, which no
 * sampler can blend.
 */
export function bakedShade(shade: FarShade, P: N = positionWorld): N {
  const frame: N = uniform(shade.frame).setGroup(renderGroup), scale: N = uniform(shade.scale).setGroup(renderGroup);
  const g: N = P.xz.sub(frame.xy).mul(frame.zw).sub(0.5);
  const i: N = floor(g).toVar(), f: N = g.sub(i).toVar();
  // per texel: the land's shadow height (as 0 … 65535), the roofs' above it (m), the trees' light
  const read = (dx: number, dz: number): N => {
    const t: N = textureLoad(shade.atlas.texture, ivec2(clamp(i.add(vec2(dx, dz)), 0, SHADE_SIZE - 1) as N));
    return vec3(t.r.mul(256).add(t.g).mul(255), t.b.mul(shade.roofStep), t.a);
  };
  const here: N = mix(mix(read(0, 0), read(1, 0), f.x), mix(read(0, 1), read(1, 1), f.x), f.y).toVar();
  const land: N = here.x.mul(scale.y.div(65535)).add(scale.x);
  // (level ground just clear of a shadow is one cell's drop above it: fully lit)
  const lit: N = smoothstep(0, 1, P.y.sub(vec2(land, land.add(here.y))).mul(scale.z).add(0.25));
  return mix(vec2(1, 1), vec2(lit.x, lit.y.mul(here.z)), scale.w);
}

/**
 * The sun's / moon's shadow on anything that takes shadows (`light.shadow.shadowNode`): the shadow map where it
 * reaches, darkened by the land's own shade (the map has no terrain in it), and towards the map's edge the baked
 * shade of land, roofs and trees instead, so that shadows do not end at a line some way ahead of the camera. (In the
 * free mode's town: its houses' shade, `cityLight.ts`.)
 */
export function keyShadowNode(light: THREE.DirectionalLight, shade: FarShade, map: KeyMapFrame, near: NearKey | null = null): N {
  const P: N = positionWorld;
  const read: N = (uniform(1) as N).setGroup(renderGroup).onRenderUpdate(() => keyShadow.map);
  /** how far inside its square a point is: 1 inside, 0 at its edge */
  const within = (m: KeyMapFrame, edge: number): N => {
    const rel: N = P.sub(uniform(m.at).setGroup(renderGroup));
    const off: N = max(abs(rel.dot(uniform(m.x).setGroup(renderGroup))), abs(rel.dot(uniform(m.y).setGroup(renderGroup)))).div(m.half);
    return smoothstep(float(1), float(1 - edge), off);
  };
  const far: N = shadow(light);
  if (!near) {
    if (X('shadowold')) {
      const baked: N = bakedShade(shade, P).toVar();
      return mix(baked.y.mul(cityShade(P)), far.mul(baked.x), within(map, EDGE).mul(read));
    }
    return Fn(() => {
      const baked: N = bakedShade(shade, P).toVar(), inMap: N = within(map, EDGE).mul(read).toVar();
      // (asked for before the branches, as below)
      const normal: N = vec3(0).toVar();
      normal.assign(normalWorldGeometry);
      normal.assign(normalWorld);
      const lit: N = float(0).toVar();
      If(inMap.greaterThan(0), () => {
        lit.assign(far.mul(baked.x));
      });
      If(inMap.lessThan(1), () => {
        lit.assign(mix(baked.y.mul(cityShade(P)), lit, inMap));
      });
      return lit;
    })();
  }
  const close: N = shadow(near.light as unknown as THREE.Light, near.light.shadow);
  const share: N = (uniform(1) as N).setGroup(renderGroup).onRenderUpdate(() => keyShadow.near);
  return Fn(() => {
    const baked: N = bakedShade(shade, P).toVar();
    const inFar: N = within(map, EDGE).mul(read).toVar(), inNear: N = within(near.map, NEAR_EDGE).mul(share).toVar();
    // three.js keeps the normals in variables of the whole shader and sets each where it is first asked for: in a
    // branch below, that left every light after this one a normal of zero beyond the map. So they are asked for here,
    // by an assignment: a `.toVar()` nobody reads is not written into the shader.
    const normal: N = vec3(0).toVar();
    normal.assign(normalWorldGeometry);
    normal.assign(normalWorld);
    const lit: N = float(1).toVar();
    If(inFar.greaterThan(0), () => {
      If(inNear.lessThan(1), () => {
        lit.assign(far);
      });
      If(inNear.greaterThan(0), () => {
        lit.assign(mix(lit, close, inNear));
      });
    });
    return mix(baked.y.mul(cityShade(P)), lit.mul(baked.x), inFar);
  })();
}

/** A world-space bias tied to a texel. At 4096 the previous constant depth offset displaced an
 * occluder 24 cm along the light ray before the 4 cm normal offset. A low sun lifts shadows off the
 * tyres and barrier feet with that much normal bias. Keep the projected footprint below one texel. */
export function keyBias(size: number, half: number, depth: number) {
  const texel = 2 * half / size;
  return { bias: -0.7 * texel / depth, normalBias: texel * 0.42 };
}

/** the turn from one point of Vogel's spiral to the next: points spread evenly over a disc */
const GOLDEN = { c: Math.cos(2.39996), s: Math.sin(2.39996) };

/**
 * A shadow as the sun throws it (quality ultra): sharp where a thing stands on the ground, softer the further away
 * what throws it is (`keyShadow.soft`): a tyre's edge is a line, a tree's crown thirty metres off a blur of a hand's
 * width. The map says how far off the thrower is (`look` readings round the point, up to `reach` metres away), and
 * `taps` comparisons spread over a disc of that width.
 *  - On the ground under a low sun the map's plane stands almost upright over the ground: a point half a metre away
 *    there is three metres further from the sun. So every reading is compared with the surface's own plane there.
 *  - Few points turned from pixel to pixel (`grain.ts`), averaged by the anti-aliasing over time. The WebGL 2 backend
 *    has none, nor can it read a comparing depth texture's own values: it keeps the plain filter.
 * The readings are loops of the shader, not of this function: written out one by one they were a quarter of all shader
 * code of a course, and three.js needs its time for every node (a course's shaders at ultra: 7.8 s of the page's time,
 * 5.4 s with these loops and those of `reflectionProbe.ts`).
 * `size`: the map's side (px), `depth`: what its 0 … 1 stands for (m).
 */
export function contactFilter(o: { size: number; depth: number; reach: number; look: number; taps: number }, map: KeyMapFrame) {
  const x: N = uniform(map.x).setGroup(renderGroup), y: N = uniform(map.y).setGroup(renderGroup);
  const soft: N = (uniform(0) as N).setGroup(renderGroup).onRenderUpdate(() => keyShadow.soft);
  const texel = (2 * map.half) / o.size;
  return (input: { depthTexture: THREE.DepthTexture; shadowCoord: Vec3 }): N =>
    Fn((builder: NodeBuilder) => {
      if (!(builder.renderer as unknown as { backend: { isWebGPUBackend?: boolean } }).backend.isWebGPUBackend) return tentFilter(o.size)(input);
      const at: N = (input.shadowCoord as N).toVar();
      const lit = (p: N, z: N): N => (texture(input.depthTexture, p) as N).compare(z);
      // (a depth texture gets its comparing sampler only if the first node that reads it compares)
      const middle: N = lit(at.xy, at.z).toVar();
      // how much further from the light the surface is, per metre along the map's two axes
      const n: N = normalWorldGeometry, l: N = x.cross(y), facing: N = n.dot(l);
      const slope: N = vec2(n.dot(x), n.dot(y)).div(max(abs(facing), 0.07).mul(select(facing.lessThan(0), -1, 1))).div(o.depth).toVar();
      // (not on paint and glass: the sun's image there is forty times white, and one reading in sixteen that sees it, another one in the next pixel,
      // was a hard white dot. A shade's edge goes over a bonnet as so many fine lines instead, twice as many of them, and those the frames smooth.)
      const { lampImage, lampGlint } = (builder.material?.userData ?? {}) as { lampImage?: boolean; lampGlint?: number };
      const smooth = !!(lampImage || lampGlint), taps = smooth ? 2 * o.taps : o.taps;
      const angle: N = (smooth ? float(0.37) : grain()).mul(Math.PI * 2).toVar(), first: N = vec2(cos(angle), sin(angle)).toVar();
      /** reads `n` points of a disc of `wide` metres' radius, turned from pixel to pixel: (where in the map, how far from the light the surface is there) */
      const spread = (n: number, wide: N, read: (q: N) => void) => {
        const way: N = first.toVar(), range: N = { start: 0, end: n, name: 'point', type: 'int', condition: '<' };
        Loop(range, ({ point }: Record<string, N>) => {
          const m: N = way.mul(float(point).add(0.5).div(n).sqrt().mul(wide)).toVar();
          read(vec3(at.x.add(m.x.div(2 * map.half)), at.y.sub(m.y.div(2 * map.half)), at.z.add(dot2(slope, m))).toVar());
          way.assign(vec2(way.x.mul(GOLDEN.c).sub(way.y.mul(GOLDEN.s)), way.x.mul(GOLDEN.s).add(way.y.mul(GOLDEN.c))));
        });
      };
      const found: N = float(0).toVar(), gap: N = float(0).toVar();
      const look = (q: N) => {
        const d: N = q.z.sub((textureLoad(input.depthTexture, ivec2(clamp(q.xy.mul(o.size), 0, o.size - 1) as N)) as N).x).toVar();
        const blocked: N = step(1e-6, d).toVar();
        found.addAssign(blocked);
        gap.addAssign(blocked.mul(d));
      };
      look(at);
      spread(o.look, float(o.reach), look);
      const sum: N = middle.toVar();
      If(found.greaterThan(0), () => {
        const wide: N = clamp(gap.div(found).mul(o.depth).mul(soft), 0.6 * texel, o.reach).toVar();
        sum.assign(0);
        spread(taps, wide, (q) => sum.addAssign(lit(q.xy, q.z)));
        sum.divAssign(taps);
      });
      return sum;
    })();
}
const dot2 = (a: N, b: N): N => a.x.mul(b.x).add(a.y.mul(b.y));

/** Stable tent PCF for the orthographic sun and moon. Each axis of the 1:2:1 kernel at the receiver's
 * fractional texel f spans four texels of weights 1−f, 2−f, 1+f, f. Merge each pair into one
 * hardware comparison with bilinear filtering. Four comparisons cover the footprint; the penumbra
 * stays attached to the shadowing edge as the camera pans past it. At grazing incidence it naturally
 * stretches across the ground. No per-pixel rotation of taps on thin rails and branches. */
export function tentFilter(size: number) {
  return ({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: Vec3 }) => {
    const at = shadowCoord.xy.mul(size).sub(0.5).toVar();
    const base = floor(at).toVar();
    const f = at.sub(base).toVar();
    const low = f.mul(-2).add(3).toVar(), high = f.mul(2).add(1).toVar();
    const a = base.add(0.5).add(f.sub(1).div(low)).div(size).toVar();
    const b = base.add(1.5).add(f.div(high)).div(size).toVar();
    const sample = (x: Float, y: Float) => texture(depthTexture, vec2(x, y)).compare(shadowCoord.z);
    return sample(a.x, a.y).mul(low.x).mul(low.y)
      .add(sample(b.x, a.y).mul(high.x).mul(low.y))
      .add(sample(a.x, b.y).mul(low.x).mul(high.y))
      .add(sample(b.x, b.y).mul(high.x).mul(high.y)).mul(1 / 16);
  };
}
