// The level crossings' arms and lamps, drawn at the posts of the tiles near by (`street.ts` `gate`). How far down an arm is
// and which lamp burns follows from the clock everybody shares (`crossings.ts`). All arms are one mesh, all lamps another;
// nothing is made while driving, and no light is added.
//
// Nobody is stopped by an arm: whoever drives through it pushes it aside (as the ones do that are made not to break), and
// it swings back behind him. That is his own machine's business and nobody is told; only the train is solid.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, cross, dot, exp, float, floor, max, min, mix, mod, normalLocal, normalize, positionGeometry, positionPrevious, saturate, select, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { lightTransmission } from '../../render/atmosphere';
import { citySky } from '../../render/cityLight';
import type { MovingLamps } from '../../render/wetRoad';
import { GATE } from '../street';
import type { LevelCrossings } from './crossings';
import type { Player } from './Traffic';
import { Batch } from './batch';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** posts there is room for: the whole survey has 73 */
const MOST = 96;
/** s a lamp burns until the other one does (50 times a minute each) */
const BLINK = 0.6;
/** an arm that is pushed: rad/s aside and back, how far it goes; it is over whoever is lower than this (m) */
const PUSH = 7, BACK = 1.1, ASIDE = 1.5, UNDER = 1.9;
/** live numbers for a probe: the lamps' light by night, how much more by day; in the wet road */
export const GATE_LAMPS = { night: 3.2, day: 5, wet: 1.6 };
const RED = new THREE.Color(1, 0.045, 0.028);

/** a post: its foot, the way it looks (sin, cos), +1 when its arm goes to the right of whoever waits, the arm's length; its crossing (−1: no train comes there), whether one drives out under it */
interface Gate {
  x: number;
  y: number;
  z: number;
  s: number;
  c: number;
  k: number;
  long: number;
  no: number;
  exit: boolean;
  /** rad it is pushed aside, and to which side */
  aside: number;
  way: number;
  /** where the arm pointed in the last frame */
  was: THREE.Vector3;
}

const data = (name: string): N => attribute(name, 'vec4');

/** An arm: across it (m), along it (0 … 1 of its length; below 0 the weight behind its pivot, m). */
function armShape() {
  const g = new THREE.BufferGeometry(), p: number[] = [], n: number[] = [], index: number[] = [], M = 6;
  const tube = (a: number, b: number, ra: number, rb: number, cap: boolean) => {
    const o = p.length / 3;
    for (const [t, r] of [[a, ra], [b, rb]]) for (let i = 0; i <= M; i++) {
      const w = (2 * Math.PI * i) / M;
      p.push(r * Math.cos(w), t, r * Math.sin(w)), n.push(Math.cos(w), 0, Math.sin(w));
    }
    for (let i = 0; i < M; i++) index.push(o + i, o + i + 1, o + M + 2 + i, o + i, o + M + 2 + i, o + M + 1 + i);
    if (cap) for (const [t, r, e] of [[a, ra, -1], [b, rb, 1]]) {
      const q = p.length / 3;
      for (let i = 0; i < M; i++) p.push(r * Math.cos((2 * Math.PI * i) / M), t, r * Math.sin((2 * Math.PI * i) / M)), n.push(0, e, 0);
      for (let i = 1; i < M - 1; i++) index.push(q, q + i, q + i + 1);
    }
  };
  tube(0, 1, 0.032, 0.02, true), tube(-0.55, -0.02, 0.07, 0.05, true);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)), g.setIndex(index);
  return g;
}
/** the arms: `gateAt` = pivot, length; `gateTo` = the way the arm points; `gateWas` = and did in the last frame */
function armMaterial() {
  const mat = new MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5 });
  mat.name = 'crossing-arm';
  const at = data('gateAt'), to = data('gateTo'), was = data('gateWas'), p: N = positionGeometry, along: N = p.y.mul(select(p.y.greaterThan(0), at.w, float(1)));
  const point = (d: N): N => {
    const u: N = normalize(cross(d, vec3(0, 1, 0))), w: N = cross(u, d);
    return { u, w, at: at.xyz.add(d.mul(along)).add(u.mul(p.x)).add(w.mul(p.z)) };
  };
  mat.positionNode = Fn((builder: NodeBuilder) => {
    const now = point(to.xyz), n: N = attribute('normal', 'vec3');
    normalLocal.assign(now.u.mul(n.x).add(to.xyz.mul(n.y)).add(now.w.mul(n.z)));
    if (builder.renderer.getMRT()?.has('velocity')) positionPrevious.assign(point(was.xyz).at);
    return now.at;
  })();
  // yellow and black by turns, the weight grey
  const t: N = varying(along), field: N = step(0.5, mod(floor(t.div(0.55)), 2));
  mat.colorNode = mix(vec3(0.27, 0.285, 0.29), mix(vec3(0.68, 0.37, 0.012), vec3(0.008, 0.008, 0.009), field), step(0, t)) as never;
  mat.aoNode = citySky() as never;
  return mat;
}
/** The lamps, two before and two behind: `lampAt` = the middle between them, which one burns (0 none, 1 right, 2 left of whoever waits); `lampTo` = the way the post looks. */
function lampMaterial(level: N) {
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  mat.name = 'crossing-lamp';
  const at = data('lampAt'), to = data('lampTo'), k: N = positionGeometry.z, side: N = mix(float(-1), float(1), mod(k, 2)), front: N = mix(float(-1), float(1), step(1.5, k));
  const out: N = vec3(to.x, 0, to.y).mul(front), P: N = at.xyz.add(vec3(to.y, 0, to.x.negate()).mul(side.mul(GATE.apart))).add(out.mul(0.085)).toVar();
  const ray: N = normalize(P.sub(cameraPosition)).toVar(), dist: N = (cameraViewMatrix as N).mul(vec4(P, 1)).z.negate().toVar(), on: N = step(0.5, at.w).mul(step(mix(float(2), float(1), step(0, side)).sub(at.w).abs(), 0.5));
  const bright: N = on.mul(level).mul(smoothstep(0.05, 0.75, dot(out, ray.negate()))), px: N = float(0.1 * 900).div(max(dist, 0.5)), shown: N = bright.greaterThan(0.004).and(dist.greaterThan(0.4));
  // (the lens is a fifth of the picture's half, what shines round it the rest; far away it is two pixels)
  const high: N = select(shown, clamp(px.mul(5), 2, 400).div(1080).mul(2).mul(dist).div((cameraProjectionMatrix as N).element(1).y), float(0));
  mat.positionNode = P.sub(ray.mul(min(0.1, dist.mul(0.05)))).add((cameraWorldMatrix as N).element(0).xyz.mul(positionGeometry.x).add((cameraWorldMatrix as N).element(1).xyz.mul(positionGeometry.y)).mul(high));
  const lit: N = varying(vec3(RED.r, RED.g, RED.b).mul(bright).mul(lightTransmission(P)).mul(saturate(px.mul(5).div(2)))), q: N = varying(positionGeometry.xy), r: N = q.length().mul(2);
  mat.colorNode = vec4(lit.mul(smoothstep(0.24, 0.17, r).add(exp(r.mul(r).mul(-9)).mul(0.1)).mul(saturate(float(1).sub(r)))), 1) as never;
  return mat;
}

/** m from the crossing's edge within which a post is one of its own (where a street leads over the rails aslant, one stands further out) */
export const BESIDE = 4;

const _u = new THREE.Vector3(), _p = new THREE.Vector3(), _f = new THREE.Vector3();

export class CrossingGates {
  readonly group = new THREE.Group();
  readonly tune = GATE_LAMPS;
  /** live numbers for a probe */
  readonly count = { posts: 0, down: 0, lit: 0 };
  private readonly tiles = new Map<string, Gate[]>();
  private readonly arms: Batch;
  private readonly lamps: Batch;
  private readonly bright = { value: 1 };

  constructor(private readonly crossings: LevelCrossings) {
    this.group.name = 'crossing-gates';
    this.arms = new Batch('crossing-arms', armShape(), armMaterial(), 12, MOST, ['gateAt', 'gateTo', 'gateWas']);
    const g = new THREE.BufferGeometry(), p: number[] = [], q: number[] = [];
    for (let k = 0; k < 4; k++) p.push(-0.5, -0.5, k, 0.5, -0.5, k, 0.5, 0.5, k, -0.5, 0.5, k), q.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setIndex(q);
    this.lamps = new Batch('crossing-lamps', g, lampMaterial((uniform(1) as N).onRenderUpdate(() => this.bright.value)), 8, MOST, ['lampAt', 'lampTo']);
    this.lamps.mesh.renderOrder = 3;
    this.group.add(this.arms.mesh, this.lamps.mesh);
  }

  /** a tile has come, its corner and its posts (`NearTile.gates`), or goes */
  add(key: string, x0: number, z0: number, list: Float32Array) {
    if (!list.length) return;
    const gates: Gate[] = [];
    for (let i = 0; i < list.length; i += 5) {
      const x = x0 + list[i], z = z0 + list[i + 2], a = list[i + 3], p = list[i + 4];
      gates.push({ x, y: list[i + 1], z, s: Math.sin(a), c: Math.cos(a), k: p & 1 ? -1 : 1, long: Math.min(GATE.most, (p >> 1) / 10), no: this.crossings.at(x, z, BESIDE), exit: (p & 1) === 1, aside: 0, way: 1, was: new THREE.Vector3(0, 0, 0) });
    }
    this.tiles.set(key, gates);
  }
  remove(key: string) {
    this.tiles.delete(key);
  }

  /** A frame: `now` = s of the clock everybody shares. */
  update(now: number, dt: number, players: readonly Player[]) {
    const { arms, lamps, crossings, count } = this, lit = 1 + (Math.floor(now / BLINK) & 1);
    (arms.n = lamps.n = 0), (count.posts = count.down = count.lit = 0);
    for (const gates of this.tiles.values()) for (const g of gates) {
      count.posts++;
      const shut = g.no >= 0 && crossings.shut(g.no, now), down = g.no >= 0 ? crossings.arm(g.no, now, g.exit) : 0;
      // (the motor sets off and stops gently)
      const lean = GATE.lean + (Math.PI / 2 - GATE.lean) * down * down * (3 - 2 * down), px = g.x + g.c * GATE.beside * g.k + g.s * GATE.before, pz = g.z - g.s * GATE.beside * g.k + g.c * GATE.before;
      if (down > 0) count.down++;
      const touched = down > 0.1 && this.touched(g, px, pz, lean, players);
      g.aside = Math.max(0, Math.min(ASIDE, g.aside + (touched ? PUSH : -BACK) * dt));
      // the arm's way: up and beside the post, turned round the pivot by whoever pushes it
      const o = arms.add(), r = arms.data, turn = g.aside * g.way, along = Math.sin(lean) * Math.cos(turn) * g.k, ahead = Math.sin(lean) * Math.sin(turn);
      if (o < 0) continue;
      _u.set(g.c * along + g.s * ahead, Math.cos(lean), -g.s * along + g.c * ahead);
      if (g.was.lengthSq() < 0.5) g.was.copy(_u);
      (r[o] = px), (r[o + 1] = g.y + GATE.high), (r[o + 2] = pz), (r[o + 3] = g.long);
      _u.toArray(r, o + 4), g.was.toArray(r, o + 8), (r[o + 7] = r[o + 11] = 0), g.was.copy(_u);
      if (!shut) continue;
      const l = lamps.add(), q = lamps.data;
      if (l < 0) continue;
      count.lit++;
      (q[l] = g.x), (q[l + 1] = g.y + GATE.lamp), (q[l + 2] = g.z), (q[l + 3] = lit), (q[l + 4] = g.s), (q[l + 5] = g.c), (q[l + 6] = q[l + 7] = 0);
    }
    arms.commit(), lamps.commit();
  }

  /** whether a vehicle is in an arm's way (which then goes the way the vehicle does) */
  private touched(g: Gate, px: number, pz: number, lean: number, players: readonly Player[]) {
    // (as far as it hangs low enough to be met)
    const reach = Math.min(g.long, lean > 1.5 ? g.long : Math.max(0, UNDER - GATE.high) / Math.max(1e-3, Math.cos(lean))) * Math.sin(lean), turn = g.aside * g.way, along = Math.cos(turn) * g.k, ahead = Math.sin(turn), dx = g.c * along + g.s * ahead, dz = -g.s * along + g.c * ahead;
    for (const p of players) {
      const rx = px - p.x, rz = pz - p.z;
      if (rx * rx + rz * rz > (reach + p.halfLength + 1) ** 2) continue;
      const s = Math.sin(p.heading), c = Math.cos(p.heading), a = rx * s + rz * c, b = rx * c - rz * s, da = (dx * s + dz * c) * reach, db = (dx * c - dz * s) * reach;
      // the arm in the vehicle's frame, clipped at its sides
      let t0 = 0, t1 = 1;
      for (const [o, d, h] of [[a, da, p.halfLength + 0.05], [b, db, p.halfWidth + 0.05]]) {
        if (Math.abs(d) < 1e-6) {
          if (Math.abs(o) > h) t1 = -1;
          continue;
        }
        const u = (-h - o) / d, v = (h - o) / d;
        (t0 = Math.max(t0, Math.min(u, v))), (t1 = Math.min(t1, Math.max(u, v)));
      }
      if (t0 > t1) continue;
      if (g.aside < 0.05) g.way = (s * g.s + c * g.c) * (p.speed < 0 ? -1 : 1) < 0 ? -1 : 1;
      return true;
    }
    return false;
  }

  /** the lamps that burn, for their images in a wet road */
  readonly movingLamps: MovingLamps = (eye, reach, add) => {
    const { lamps } = this, q = lamps.data;
    for (let i = 0; i < lamps.n; i++) {
      const l = 8 * i, side = (q[l + 3] === 1 ? 1 : -1) * GATE.apart, s = q[l + 4], c = q[l + 5];
      _p.set(q[l] + c * side, q[l + 1], q[l + 2] - s * side);
      if (_p.distanceTo(eye) > reach) continue;
      // (the side one looks at)
      const f = (eye.x - _p.x) * s + (eye.z - _p.z) * c < 0 ? -1 : 1;
      add(false, _p, _f.set(s * f, 0, c * f), RED, GATE_LAMPS.wet);
    }
  };

  /** the time of day: by day a lamp has to be seen against the sky */
  dress(p: { lampsOn: number }) {
    this.bright.value = p.lampsOn > 0.5 ? GATE_LAMPS.night : GATE_LAMPS.day;
  }

  dispose() {
    for (const { mesh } of [this.arms, this.lamps]) mesh.geometry.dispose(), (mesh.material as THREE.Material).dispose();
    this.group.clear();
  }
}
