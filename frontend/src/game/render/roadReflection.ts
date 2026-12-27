import type * as THREE from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import { Break, Fn, If, Loop, cross, dot, float, int, max, min, mix, normalize, output, reflect, screenCoordinate, select, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { probeLight, probeOn, probeTrace, waterProbing } from './reflectionProbe';
import type { ScreenView } from './screenSpace';
import type { Float, Vec2, Vec3 } from './tslNoise';
import { pastShown } from './vehicleShade';
import { wetness } from './weather';

/**
 * Local images in wet asphalt. Only the road, runway or playa can write a negative alpha to the scene's
 * floating-point colour attachment. The camera is opaque. A value below zero identifies a layer of water and
 * tells how clearly it mirrors. Smoke etc. blended over it weakens the mark. No normal buffer, no capture
 * camera and no extra pass. The scene's RGB is never fed back into itself.
 *
 * In the haze pass the depth supplies both the local road plane and the first object above the plane along
 * the reflected ray. The atmospheric blur also filters the image. The film already receives the sky, and
 * resolves all the real lamps by their radiance, even off screen (wetRoad.ts). This term only contributes
 * nearby objects. Reject the sky and compress intense light sources to avoid a duplicate headlamp.
 *
 * With a reflection probe (quality ultra on WebGPU: `waterProbing`) the film already mirrors what stands round the car
 * (`filmSurroundings.ts`), as softly as the water's roughness has it, from the car's place and without the car. There
 * this term adds only what the cube does not show (`surroundings`): the car itself, whose body the film has left dark,
 * and what stands nearer along the ray than anything in the cube (pipes, posts, a thing on the move). A shop front the
 * cube holds gets nothing from here: its image from the picture is a mirror's, not a wet road's, and taking the film's
 * own away again (the first version) left dark shapes where the two lay a hand apart. The mark is the share of the
 * ground the water covers.
 */
export function filmOutput(cover: Float, puddle: Float) {
  const mark = waterProbing() ? cover.clamp(0, 1) : cover.sqrt().mul(puddle.mul(0.5).add(0.5)).clamp(0, 1);
  return vec4(output.rgb, select(cover.greaterThan(0.04), mark.negate(), float(1)));
}

/** with a probe: the slopes of the water's face (GGX's alpha), where it is a film over the stones and where it stands in a puddle */
const ROUGH = { thin: uniform(0.05), pool: uniform(0.015) };
/** live: `game.reflection` */
export const reflection = { gain: 1.85, rough: ROUGH };
const gain = uniform(1).onRenderUpdate(() => reflection.gain);
/** how a ray is walked: steps, how much wider each is than the last, halvings at the end; the road's distance where the images fade (m) */
const PLAIN = { steps: 15, wider: 1.405, refine: 4, from: 38, to: 65 };
const FULL = { steps: 28, wider: 1.185, refine: 5, from: 80, to: 140 };
/** with a probe: how bright something the cube does not show (a lamp's head) may be in the image: its highlight is the film's own */
const STRANGE = 0.7;

/** The difference on the side with the smaller depth jump. Neither a silhouette nor a tyre is the road normal. */
function tangent(view: ScreenView, p: Vec2, centre: Vec3, step: Vec2) {
  const a = p.add(step), b = p.sub(step);
  const right = view.point(a, view.distance(a)).sub(centre).toVar();
  const left = centre.sub(view.point(b, view.distance(b))).toVar();
  return select(right.z.abs().lessThan(left.z.abs()), right, left);
}

/** Linear depth along the view axis. All vectors are in ScreenView's frame, with z into the frame. */
export function roadReflection(view: ScreenView, scene: TextureNode, surroundings: THREE.PerspectiveCamera | null = null) {
  const way = surroundings ? FULL : PLAIN;
  const toWorld = surroundings && uniform(surroundings.matrixWorld);
  const inWorld = (v: Vec3, w: number) => toWorld!.mul(vec4(v.x, v.y.negate(), v.z.negate(), w)).xyz as Vec3;
  const size = vec2(scene.size(int(0)) as unknown as Node<'ivec2'>);
  return Fn(([where]: [Vec2]) => {
    const light = vec3(0).toVar();
    If(wetness.greaterThan(0).and(gain.greaterThan(0)), () => {
      // Reconstruct at a texel centre even when the fog and scene buffers differ in size.
      const p = where.mul(size).floor().add(0.5).div(size).toVar();
      const mark = scene.sample(p).a.negate().toVar();
      const d = view.distance(p).toVar();
      If(mark.greaterThan(0.025).and(d.lessThan(way.to)), () => {
        const pos = view.point(p, d).toVar();
        const scale = vec2(3).div(size);
        const dx = tangent(view, p, pos, vec2(scale.x, 0));
        const dy = tangent(view, p, pos, vec2(0, scale.y));
        const n = normalize(cross(dy, dx)).toVar();
        const eye = normalize(pos).toVar();
        // A wet road is no mirror: its film follows the stones, and what stands on it is drawn out towards the viewer into a soft
        // streak. Each pixel of a square of five takes a slope of its own (GGX, `ROUGH`, without its last tenth: one steep ray in 25 that
        // meets a lamp is a small square on the road); the haze pass' blur averages just these.
        if (surroundings) {
          const c = screenCoordinate.floor().mod(5), k = c.x.add(c.y.mul(5)), u = k.mul(7).add(3).mod(25).add(0.5).mul(0.9 / 25), turn = k.mul(0.381966).fract().mul(Math.PI * 2);
          const steep = mix(ROUGH.thin, ROUGH.pool, smoothstep(0.85, 1, mark)).mul(u.div(u.oneMinus()).sqrt()).min(0.35).toVar();
          const side = normalize(cross(n, eye)).toVar(), ahead = cross(side, n);
          n.assign(normalize(n.add(side.mul(turn.cos().mul(steep))).add(ahead.mul(turn.sin().mul(steep)))));
        }
        const cosine = dot(n, eye).abs().clamp(0, 1);
        const ray = reflect(eye, n).toVar();
        const hit = vec3(pos).toVar();
        const previous = float(0.02).toVar();
        const span = float(0.13).toVar();
        const lo = float(0).toVar(), hi = float(0).toVar();
        const project = (point: Vec3) => point.xy.div(view.half.mul(point.z)).mul(0.5).add(0.5);
        // Short, nearly uniform steps at contact and increasingly wide ones in the distance.
        Loop(way.steps, () => {
          const now = previous.add(span).toVar();
          const q = pos.add(ray.mul(now)).toVar();
          const uv = project(q).toVar();
          If(max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()).greaterThan(0.5).or(q.z.lessThan(0.3)), () => { Break(); });
          const front = view.distance(uv).toVar();
          If(q.z.sub(front).greaterThan(0.022), () => {
            lo.assign(previous);
            hi.assign(now);
            Break();
          });
          previous.assign(now);
          span.mulAssign(way.wider);
        });
        If(hi.greaterThan(0), () => {
          Loop(way.refine, () => {
            const mid = lo.add(hi).mul(0.5).toVar();
            const q = pos.add(ray.mul(mid)).toVar();
            If(q.z.greaterThan(view.distance(project(q))), () => { hi.assign(mid); }).Else(() => { lo.assign(mid); });
          });
          hit.assign(pos.add(ray.mul(hi)));
          const uv = project(hit).toVar();
          const z = view.distance(uv).toVar();
          // A large jump across the ray is a foreground silhouette. A shallow intersection
          // is the road itself. Fade both out and retain the film's sky and lamp highlights.
          const gap = hit.z.sub(z).abs();
          const tolerance = hi.sub(lo).mul(2.1).add(0.27);
          const valid = smoothstep(0, tolerance, gap).oneMinus().mul(smoothstep(0.07, 0.52, hi.mul(cosine)));
          const edge = float(0.5).sub(max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()));
          const weight = smoothstep(0, 0.06, edge).mul(smoothstep(way.from, way.to, d).oneMinus()).mul(valid);
          const image = scene.sample(uv).toVar();
          if (surroundings) {
            // Each ray stands for a cell of the lobe: four places in it, the brightest left out. (A rain drop before the camera, a thin line
            // that is in the picture and in no depth, was met by one ray in twenty-five and stood on the road as a grey square, 12-26.)
            const cell = hi.div(d.add(hi)).mul(mix(ROUGH.thin, ROUGH.pool, smoothstep(0.85, 1, mark))).mul(0.3).div(view.half.y).toVar();
            const sum = vec3(0).toVar(), top = vec3(0).toVar(), least = image.a.toVar();
            for (const [x, y] of [[-3.5, -1], [-1.2, 0.35], [1.2, -0.35], [3.5, 1]]) {
              const c = scene.sample(uv.add(vec2(float(x).div(size.x), cell.mul(y)))).toVar();
              sum.addAssign(c.rgb.max(0));
              top.assign(max(top, c.rgb));
              least.assign(min(least, c.a));
            }
            image.assign(vec4(sum.sub(top).div(3), least));
          }
          const lit = max(image.rgb.sub(0.003), vec3(0));
          const bright = max(max(lit.x, lit.y), lit.z).toVar();
          if (surroundings) {
            const from = inWorld(pos, 1).toVar(), along = normalize(inWorld(ray, 0)).toVar();
            const held = vec3(0).toVar(), fresh = float(1).toVar();
            If(probeOn.greaterThan(0), () => {
              const past = (pastShown(from, along, hi.add(1), float(0.03)) as Float).toVar();
              fresh.assign(past.oneMinus());
              If(past.greaterThan(0.02), () => {
                const found = (probeTrace(from, along) as Vec3).toVar();
                held.assign((probeLight(from, along, found.x, max(found.y, 2.5)) as Vec3).mul(probeOn).mul(past));
                fresh.assign(max(fresh, smoothstep(0.1, 0.25, found.x.sub(hi).div(hi.add(2)))));
              });
            });
            // (as bright as the cube has it there, a lamp's face that the cube leaves out held down: `filmImages` draws it)
            const top = max(max(max(held.x, held.y), held.z).mul(1.3), STRANGE);
            const seen = lit.mul(min(1, top.div(max(bright, 1e-4))));
            const f = cosine.oneMinus().pow(5).mul(0.96).add(0.04).mul(gain.div(reflection.gain));
            light.assign(max(seen.sub(held), vec3(0)).mul(f).mul(weight).mul(fresh).mul(smoothstep(0, 0.6, image.a)).mul(min(mark, 1)));
            return;
          }
          const knee = float(1).div(bright.mul(2.3).add(1));
          const f = cosine.oneMinus().pow(5).mul(0.98).add(0.02).mul(gain).min(0.8);
          // Prevent secondary images of the film, especially its bright street lamp streaks.
          const surface = smoothstep(0, 0.6, image.a);
          light.assign(lit.mul(knee).mul(f).mul(weight).mul(surface).mul(min(mark, 1)));
        });
      });
    });
    return light;
  });
}
