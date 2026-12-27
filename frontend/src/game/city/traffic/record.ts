// The record of a vehicle in the vertex stage, and what every way of drawing one shares (`TrafficView.ts`, `fleetView.ts`).
import * as THREE from 'three';
import { MeshPhysicalNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, cross, dot, float, fract, fwidth, max, mix, normalWorld, normalize, positionLocal, positionPrevious, positionWorld, reflect, saturate, select, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { cityFronts } from '../../render/cityLight';
import { footprint, imageShift, noImage } from '../../render/mirrorMotion';
import { probeLevel, probeLight, probeMirror, probeNear, probeTrace, probing, reachAgain } from '../../render/reflectionProbe';
import { LAMP_SHARE } from '../../render/lampShare';
import { wetness } from '../../render/weather';
import { IN_CUBE, OUT_OF_CUBE, trafficSurroundings } from './surroundings';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** numbers a vehicle: its place + how far its wheels have turned, its axis forward + how far they are steered, its axis to
 * the left + the head lamps' level, the same three a frame ago + the tail lamps' level, its kind, its indicators; its
 * paint + how much of a metal that is; nod and lean of the body, the head lamps' tone, how much its tail is lit by the
 * lamps of the one behind */
export const ROOM = 32;
export const RECORD = ['carAt', 'carFwd', 'carLeft', 'carAt0', 'carFwd0', 'carLeft0', 'carPaint', 'carMore'];

/** the lamps as they are drawn (live numbers for a probe): glare of head lamps, tail lamps, brake lights, indicators; light on the road; the dark under a vehicle; what glows on the town's own (a taxi's lamp and display, a bus' boards), and how much brighter a lit cabin is than its windows by day */
export const LAMPS = { head: 2.5, tail: 1.05, brake: 3.2, blink: 1.7, pool: 0.04, stripes: 1.9, red: 0.026, under: 0.95, behind: 0.8, glow: 1.5, cabin: 8 };
/** of a hundred taxis so many have a fare: 賃走, and no light on the roof */
export const TAKEN = 45;
export const HEAD_WARM = new THREE.Color(1, 0.86, 0.66), HEAD_COOL = new THREE.Color(0.9, 0.95, 1), TAIL = new THREE.Color(1, 0.055, 0.03), AMBER = new THREE.Color(1, 0.42, 0.05);

// ---- the record in the vertex stage
export const data = (name: string): N => attribute(name, 'vec4');
export const vary = (node: N): N => varying(node);
/** a live number (`LAMPS`) */
export const level = (key: keyof typeof LAMPS): N => (uniform(0) as N).onRenderUpdate(() => LAMPS[key]);
/** what the tail lamps throw on the road, beside the street lamps' level here (`lampShare.ts`): among shops hardly anything, on a dark motorway all of it */
export const redOnRoad: N = (uniform(0) as N).onRenderUpdate(() => LAMPS.red * Math.sqrt(LAMP_SHARE.rear));
export const at = data('carAt'), fwd = data('carFwd'), left = data('carLeft'), at0 = data('carAt0'), fwd0 = data('carFwd0'), left0 = data('carLeft0'), paint = data('carPaint'), more = data('carMore');
/** a place in the vehicle's frame (+x left, +y up, +z forward), in the world; and where it was a frame ago */
export const now = (p: N): N => at.xyz.add(left.xyz.mul(p.x)).add(cross(fwd.xyz, left.xyz).mul(p.y)).add(fwd.xyz.mul(p.z));
export const before = (p: N): N => at0.xyz.add(left0.xyz.mul(p.x)).add(cross(fwd0.xyz, left0.xyz).mul(p.y)).add(fwd0.xyz.mul(p.z));
export const turned = (n: N): N => left.xyz.mul(n.x).add(cross(fwd.xyz, left.xyz).mul(n.y)).add(fwd.xyz.mul(n.z));
// (the head lamps' level; −1: a taxi that waits, its position lamps on and what glows by night as bright as ever)
export const heads: N = max(left.w, left.w.mul(-0.12)), aglow: N = abs(left.w), tails: N = at0.w, kind: N = fwd0.w, blink: N = left0.w;
/** the lamps' level by the end of the vehicle they are at */
export const burning = (z: N): N => mix(tails, heads, step(0, z));
/** what the dipped lamps of the one behind throw on a vehicle's tail: most of it just under their cut-off, less towards the ground */
export const fromBehind = (n: N, y: N): N => vary(saturate(n.z.negate()).mul(smoothstep(0.92, 0.64, y).mul(smoothstep(0.1, 0.62, y).mul(0.65).add(0.35)).add(0.06)).mul(more.w)).mul(level('behind'));

/** how much of a polished coat's image is left on what works in the streets every day: as clean as a player's car, the black taxis were of chrome */
const USED = 0.7;
/**
 * From afar: the cube's level the *distance* of what is mirrored is read at (some seven degrees wide), and the two rounds it takes. As sharp as the
 * image itself, the distance jumps at every outline, and a car ten metres from the cube's middle had its picture torn to pieces. So blurred the
 * image is bent a little and whole. Near by the ray is walked through the cube to the thing itself (`probeTrace`: the shops in a taxi's panes stand straight).
 */
const FAR_OFF = 5.4, ROUNDS = 2;
/** an image under the rim of a coat burns out softly, as on the player's paint (`carSurface.ts` `RIM`) */
const RIM = 0.4;
/** up to this roughness bright metal shows as sharp an image as a coat */
const BRIGHT = 0.13;
/** the cube's level a wet road is mirrored at: some ten degrees wide */
const WET_ROAD = 6.6;
/**
 * How the vehicle went since the last picture, for the motion of the images in it (`mirrorMotion.ts` `imageShift`, its `way`): round the pixel's own
 * place, so that the numbers stay small. (A turn from one picture to the next is so small that it is a vector.)
 * Two things from the vertices, made here once: `mirrored` is built several times a shader, and made in there each time brought two more, though
 * nobody read them: nineteen, and WebGPU promises sixteen (`varyings.test.ts`).
 */
const went: N = vary((positionLocal as N).sub(positionPrevious));
const turn: N = vary(cross(left0.xyz, left.xyz).add(cross(cross(fwd0.xyz, left0.xyz), cross(fwd.xyz, left.xyz))).add(cross(fwd0.xyz, fwd.xyz)).mul(0.5));
const wayHere = (P: N): { element: (i: number) => N } => {
  const rows = [vec4(0, turn.z, turn.y.negate(), P.x), vec4(turn.z.negate(), 0, turn.x, P.y), vec4(turn.y, turn.x.negate(), 0, P.z), vec4(went, 0)];
  return { element: (i) => rows[i] };
};
/**
 * What paint, glass and bright metal mirror of the lit street (`gloss`: how much of the surface they are): in the traffic
 * round the player what the reflection probe's cube holds (quality ultra), else the fronts beside the street. Without
 * it a dark car in a street of signs was a black shape: the environment map is the night sky. `level`: the cube's, at least
 * (as sharp as the picture can show it: a car twenty metres off is a few dozen pixels, and every edge of it glittered).
 * `whole`: near by; the image is then gathered over time as it moves over the body, not as the body moves (the material says so: `mirrors`).
 * `metal`: what of the surface is bare metal or the flakes in its paint, and how rough. That mirrors in its own colour whichever way one looks, where a
 * coat sends back a twenty-fifth: taken for a coat, chrome, wheels and silver paint were black beside the player (the sky's image goes there: `surroundings.ts`).
 */
export const mirrored = (gloss: N, level: number, whole = true, metal: { colour: N; rough: N } | null = null): N => Fn((builder: NodeBuilder) => {
  const P: N = positionWorld.toVar(), n: N = normalWorld.toVar(), V: N = normalize(cameraPosition.sub(P)).toVar(), g: N = gloss.toVar(), facing: N = dot(n, V).toVar();
  const out: N = vec3(0).toVar(), R: N = reflect(V.negate(), n).toVar(), sharp: N = probing() ? max(probeMirror(R, float(0)), float(level)).toVar() : null;
  const moves = !!sharp && whole && !!builder.renderer.getMRT()?.has('velocity'), foot = moves ? footprint(R) : null, far: N = float(20).toVar();
  // (not in the last pixels before a body turns out of sight: its outline goes with the body)
  const inside: N = foot ? smoothstep(1, 3, facing.abs().div(fwidth(facing).max(1e-5))).toVar() : null;
  if (foot) noImage();
  const bare: N = metal ? vec4(metal.colour, metal.rough).toVar() : null, most: N = metal ? max(bare.x, max(bare.y, bare.z)).toVar() : null;
  If(metal ? g.greaterThan(0.02).or(most.greaterThan(0.01)) : g.greaterThan(0.02), () => {
    const light: N = cityFronts(P, R).toVar(), rim: N = float(1).sub(saturate(facing)).pow(5).mul(0.95).add(0.045).toVar();
    // (a silhouette is one pixel wide and its corners' normals look past it: a whole mirror there was a line of white beads round every car)
    rim.divAssign(rim.mul(0.9).add(1));
    const share: N = float(0).toVar(), body: N = metal ? light.toVar() : null;
    if (sharp) {
      share.assign(probeNear(P, IN_CUBE, OUT_OF_CUBE));
      If(share.greaterThan(0), () => {
        const dim: N = sharp.toVar();
        if (whole) {
          const found: N = probeTrace(P, R, null, true).toVar();
          far.assign(found.x);
          // (a wet road's glare points at whoever looks: taken from the player's place it is a star round the place below him, and a bumper
          // that showed it sharp looked crumpled)
          dim.assign(max(max(sharp, found.y), wetness.mul(smoothstep(0, 0.16, R.y.negate())).mul(WET_ROAD)));
        } else for (let k = 0; k < ROUNDS; k++) far.assign(reachAgain(P, R, far, float(FAR_OFF), true).clamp(2, 200));
        light.assign(mix(light, probeLight(P, R, far, dim, true).mul(USED), share));
        if (metal)
          If(most.greaterThan(0.01), () => {
            // (out of the pictures as they are: those for coats show by night what shines brighter than it is, and metal sends back all of it)
            const wide: N = max(probeLevel(max(bare.w.mul(bare.w).sub(BRIGHT * BRIGHT), 1e-4).sqrt()), dim.sub(0.8)).clamp(0, 8).toVar();
            // (so wide a look takes its distance from as wide a one: with the sharp one's, that jumps at every outline, the blurred image was torn)
            body.assign(mix(body, probeLight(P, R, select(wide.greaterThan(3), reachAgain(P, R, float(20), max(wide, FAR_OFF)).clamp(2, 200), far), wide).mul(USED), share));
          });
      });
    }
    const top: N = max(light.r, max(light.g, light.b)).mul(rim).mul(RIM);
    out.assign(light.mul(rim).div(top.mul(top).add(1).sqrt()).mul(g));
    const sharpest: N = foot ? out.toVar() : null;
    if (metal) {
      body.mulAssign(bare.xyz);
      const burn: N = max(body.r, max(body.g, body.b)).mul(RIM);
      body.divAssign(burn.mul(burn).add(1).sqrt());
      out.addAssign(body);
      // (what is all blur goes with the body)
      if (foot) sharpest.addAssign(body.mul(smoothstep(0.3, BRIGHT, bare.w)));
    }
    if (foot) If(share.greaterThan(0.5), () => imageShift(wayHere(P), P, R, far, foot, sharpest.mul(inside)));
  });
  return out;
})() as N;

/** Lenses shine by themselves where their lamp burns, and are coloured glass in any case. */
export abstract class Shell extends MeshPhysicalNodeMaterial {
  /** what a lens looks like with its lamp on, × how bright that burns (0: no lens, or its lamp is off) */
  protected abstract readonly shine: N;
  /** the street in its paint and panes (`mirrored`) */
  protected abstract readonly image: N;
  constructor(parameters: ConstructorParameters<typeof MeshPhysicalNodeMaterial>[0]) {
    super(parameters);
    this.envNode = trafficSurroundings();
  }
  override setupLighting(builder: NodeBuilder) {
    return (super.setupLighting(builder) as unknown as N).add(this.shine).add(this.image) as never;
  }
}
/**
 * A lens' colour (`skin`: as baked, of a burning lamp). Behind (`front` 0) red glass: a quarter lit, 0.7 braking, and
 * hardly any green or blue; the tone mapping makes pink of a brighter red.
 */
export const shining = (skin: N, front: N, lens: N): N => skin.mul(mix(vec3(0.39, 0.04, 0.04), vec3(1), front)).mul(lens);
/** … and under other lamps, in part the reflector behind it */
export const GLASS = 0.3;

/** 1: this taxi has a fare (its number is the dice all its pictures are drawn by) */
export const taken: N = step(1 - TAKEN / 100, fract(more.z.mul(13.7)));
