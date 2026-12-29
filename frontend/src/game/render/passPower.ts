import * as THREE from 'three';
import type { TerrainData } from '../track/terrain';
import type { Track } from '../track/Track';
import { SHOULDER, type classifySides } from '../track/roadGeometry';
import { clamp } from '../util/math';
import { prop, type PropModel } from './props';
import { catenary } from './townWires';
import { cableMesh, type Cable } from './wireMaterial';
import { rootingPoint } from './vegetationPlanting';

/**
 * The power line along a mountain road (quality ultra; Oboro and Kirifuri: Tenrou lies over the tree line, where the
 * lines are in the ground). What lights the street lamps comes up the pass on concrete poles, and a road in the hills
 * of Japan without them looks like a model of one.
 *
 *  - The poles stand on the side the land rises on, behind the wall's coping, so the views over the valley stay open;
 *    where a lower stretch of road has its hillside in the view from an upper one, a pole that would stand in that
 *    view is left out (`views`, the plants' own limit) and the line ends there: it goes down the pole into the ground.
 *  - From pole to pole at most `SPAN` m, less in a bend, so that the wires leave the road's edge by 1.4 m at most.
 *    Where the hillside changes sides the line crosses the road, never lower than `OVER_ROAD`.
 *  - Trunks keep `CLEAR` m from the line (`corridor`): it is cut free every few years.
 *
 * The poles are the village's (`utility_pole.glb`, its seats: `townWires.ts`). Two meshes of instances: the model for
 * the nearest `NEAR`, and for all of them a plain shape a little thinner than the model, which so hides in it. One mesh
 * for the wires.
 */
type Sides = ReturnType<typeof classifySides>;
export interface Pole { s: number; side: 1 | -1; at: THREE.Vector3; yaw: number }

/** m: from the road's edge to the poles; the longest span; the wires' height over a road; from the line to a trunk; a pole */
const OUT = SHOULDER + 3.6, SPAN = 37, OVER_ROAD = 5.2, CLEAR = 2.7, HEIGHT = 11.3;
const NEAR = 10, REACH = 170;
/** a line of fewer poles is none */
const LEAST = 5;
/** the passes that have a line */
export const POWERED: ReadonlySet<string> = new Set(['oboro-downhill', 'kirifuri-lakeside']);

/** the seats of the wires on the model: x (− towards the road), y, z, the catenary's parameter, the radius (m) */
const HIGH = [[-1.133, 10.63, 0.18], [0, 11.18, 0], [1.133, 10.63, 0.18]] as const;
const LOW = [
  [0.426, 7.181, 0.164, 196, 0.013], [0.454, 7.181, 0.164, 196, 0.013], [0.44, 7.205, 0.164, 196, 0.013],
  [-0.454, 5.806, 0.148, 158, 0.0075], [-0.454, 5.774, 0.148, 158, 0.024],
] as const;

export class PassPower {
  /** poles strung together, in the road's direction */
  runs: Pole[][] = [];

  constructor(
    private readonly track: Track,
    private readonly terrain: TerrainData,
    sides: Sides,
    private readonly views: (x: number, z: number) => number,
  ) {
    const { count } = track;
    // which side the land rises on (+1 right, −1 left, 0: neither, or no place for a pole)
    const hill = new Int8Array(count), p = new THREE.Vector3();
    const rise = (i: number, side: number) => (track.pointAt(i, side * (track.width[i] / 2 + 9), p), terrain.heightAt(p.x, p.z));
    for (let i = Math.round(track.startS) + 90; i < Math.min(track.finishS - 90, count - 90); i++) {
      if (track.zone[i] === 'bridge' || track.zone[i] === 'rockshed') continue;
      const right = !sides.right.valley[i], left = !sides.left.valley[i];
      hill[i] = right && left ? (rise(i, 1) > rise(i, -1) ? 1 : -1) : right ? 1 : left ? -1 : 0;
    }
    const poles: Pole[] = [];
    for (let a = 0; a < count; a++) {
      const side = hill[a];
      if (!side) continue;
      let b = a;
      while (b + 1 < count && hill[b + 1] === side) b++;
      if (b - a >= 40) for (let s = a + 8; s <= b - 8; s += this.span(s)) poles.push(this.stand(s, side as 1 | -1));
      a = b;
    }
    this.string(poles.filter((pole) => this.seen(pole)));
  }

  /** how far on the next pole stands: less in a bend */
  private span(s: number) {
    let k = 1e-3;
    for (let i = s; i < Math.min(s + SPAN, this.track.count); i++) k = Math.max(k, Math.abs(this.track.curvature[i]));
    return Math.round(clamp(Math.sqrt((8 * 1.4) / k), 16, SPAN));
  }

  private stand(s: number, side: 1 | -1): Pole {
    const at = this.track.pointAt(s, side * (this.track.width[s] / 2 + OUT));
    at.y = rootingPoint(this.terrain.near, at.x, at.z).y;
    return { s, side, at, yaw: 0 };
  }

  private seen({ at }: Pole) {
    return this.views(at.x, at.z) > at.y + HEIGHT;
  }

  /** may wires hang between the two? (over the road at `OVER_ROAD`, over the bank clear of the bushes) */
  private spans(a: Pole, b: Pole) {
    const l = Math.hypot(b.at.x - a.at.x, b.at.z - a.at.z);
    if (l > SPAN + 7 || l < 8) return false;
    for (let k = 1; k < 12; k++) {
      const t = k / 12, x = a.at.x + (b.at.x - a.at.x) * t, z = a.at.z + (b.at.z - a.at.z) * t;
      const low = a.at.y + (b.at.y - a.at.y) * t + 5.77 - (t * (1 - t) * l * l) / (2 * 158);
      const road = this.terrain.roadDistAt(x, z) < this.track.width[a.s] / 2 + 0.6;
      if (low - this.terrain.heightAt(x, z) < (road ? OVER_ROAD : 1.9)) return false;
    }
    return true;
  }

  private string(poles: Pole[]) {
    this.runs = [];
    let run: Pole[] = [];
    const end = () => (run.length >= LEAST && this.runs.push(run), (run = []));
    for (const pole of poles) {
      if (run.length && !this.spans(run[run.length - 1], pole)) end();
      run.push(pole);
    }
    end();
    for (const r of this.runs) r.forEach((pole, i) => {
      // the crossarm lies on the bisector of its two spans, the model's −X to the road
      const a = r[Math.max(0, i - 1)].at, b = r[Math.min(r.length - 1, i + 1)].at;
      pole.yaw = Math.atan2(-pole.side * (b.x - a.x), -pole.side * (b.z - a.z));
    });
  }

  /** Is this trunk's place needed for the line? */
  corridor() {
    const lines = this.runs.flatMap((r) => r.slice(1).map((b, i) => [r[i].at, b.at] as const));
    return (x: number, z: number) => lines.some(([a, b]) => {
      const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      return Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < CLEAR;
    });
  }

  /** What was built beside the road since: a pole moves along it out of the way, or is left out. */
  settle(taken: readonly { x: number; z: number; r: number }[]) {
    const free = ({ at }: Pole) => !taken.some((k) => Math.hypot(at.x - k.x, at.z - k.z) < k.r + 0.5);
    this.string(this.runs.flat().flatMap((pole) => {
      for (const d of [0, 2, -2, 4, -4, 6, -6, 8, -8]) {
        const s = pole.s + d, moved = d ? this.stand(s, pole.side) : pole;
        if (free(moved) && this.seen(moved) && this.track.zone[s] !== 'bridge' && this.track.zone[s] !== 'rockshed') return [moved];
      }
      return [];
    }));
  }

  cables(): Cable[] {
    const cables: Cable[] = [];
    for (const run of this.runs) {
      const frames = run.map(({ at, yaw }) => new THREE.Matrix4().makeRotationY(yaw).setPosition(at));
      const seat = (i: number, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(frames[i]);
      for (let i = 1; i < run.length; i++) {
        // (over the road the two crossarms look at each other: the wires keep their order)
        const turn = run[i].side === run[i - 1].side ? 1 : -1;
        for (const [x, y, z] of HIGH) cables.push({ points: catenary(seat(i - 1, x, y, z), seat(i, x * turn, y, z), 258), radius: 0.013 });
        for (const [x, y, z, a, radius] of LOW) cables.push({ points: catenary(seat(i - 1, x, y, z), seat(i, x, y, z), a), radius });
      }
      // at both ends the line goes down the pole into the ground
      for (const i of [0, run.length - 1]) {
        const z = (i ? -1 : 1) * -run[i].side * 0.27;
        for (const [x, y] of HIGH) cables.push({ radius: 0.013, points: [seat(i, x, y, 0.18), seat(i, x * 0.8, 10.1, z), seat(i, x * 0.1, 9.45, z)] });
        cables.push({ radius: 0.064, points: [seat(i, 0, 9.5, z), seat(i, 0, 4, z), seat(i, 0, -0.3, z)] });
      }
    }
    return cables;
  }

  /** the poles and the wires; null without the model (wires must not hang in the air) */
  build(shadows: boolean) {
    const model = prop('utilityPole'), poles = this.runs.flat();
    if (!model || !poles.length) return null;
    const group = new THREE.Group();
    group.name = 'pass-power';
    const frames = poles.map(({ at, yaw }) => new THREE.Matrix4().makeRotationY(yaw).setPosition(at));
    const { geometry, material } = model.pieces[0];
    const far = new THREE.InstancedMesh(plainPole(model), material, poles.length);
    frames.forEach((m, k) => far.setMatrixAt(k, m));
    const near = new THREE.InstancedMesh(geometry, material, Math.min(NEAR, poles.length));
    far.name = 'pass-poles-far';
    near.name = 'pass-poles';
    near.castShadow = shadows;
    for (const mesh of [near, far]) {
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const wires = cableMesh(this.cables());
    wires.name = 'pass-wires';
    group.add(wires);

    // which poles have the model: the nearest ones; the buffer is sent only when they change
    let shown = '';
    const order = poles.map((_, k) => k), away = new Float32Array(poles.length);
    const update = (eye: THREE.Vector3) => {
      poles.forEach(({ at }, k) => (away[k] = Math.hypot(at.x - eye.x, at.z - eye.z)));
      const chosen = order.filter((k) => away[k] < REACH).sort((a, b) => away[a] - away[b]).slice(0, NEAR).sort((a, b) => a - b);
      const key = chosen.join();
      near.visible = chosen.length > 0;
      if (key === shown || !chosen.length) return;
      shown = key;
      chosen.forEach((k, slot) => near.setMatrixAt(slot, frames[k]));
      near.count = chosen.length;
      near.instanceMatrix.needsUpdate = true;
    };
    update(poles[0].at);
    return { group, update };
  }
}

/**
 * The pole from far off: a shaft, the arms and their insulators, 92 triangles. Each part takes the colour the model has
 * there, one place of its texture.
 */
function plainPole(model: PropModel) {
  const { geometry } = model.pieces[0];
  const from = geometry.getAttribute('position'), map = geometry.getAttribute('uv');
  const xyz: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  const colourAt = (x: number, y: number, z: number) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < from.count; i++) {
      const d = (from.getX(i) - x) ** 2 + (from.getY(i) - y) ** 2 + (from.getZ(i) - z) ** 2;
      if (d < least) (least = d), (best = i);
    }
    return [map.getX(best), map.getY(best)];
  };
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const base = xyz.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal'), c = colourAt(x, y, z);
    for (let i = 0; i < p.count; i++) {
      xyz.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(c[0], c[1]);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(base + g.index!.getX(i));
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), x, y + h / 2, z + d / 2);
  // (the model's taper: 181 mm at the ground, 95 mm at the top)
  add(new THREE.CylinderGeometry(0.09, 0.176, 11.1, 10, 1, true).translate(0, 5.25, 0), -0.14, 3.6, 0);
  box(0, 10.23, 0.1, 2.5, 0.06, 0.05);
  for (const [x, y, z] of HIGH) box(x, y - 0.12, z * 0.9, 0.06, 0.2, 0.06);
  box(0.36, 7.13, 0.12, 0.2, 0.05, 0.05);
  box(-0.36, 5.72, 0.12, 0.2, 0.05, 0.05);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}
