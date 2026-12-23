import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, clamp, float, floor, fract, max, min, mix, mod, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { FACADE } from './facade';
import { FILMS, FILM_CELL, GATE, SCREEN_OUT, SIGN_CELL, type Landmarks } from './landmarks';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** seconds a film stands; the clock is everybody's own computer's, so all players see the same one */
const EACH = 7, ROUND = EACH * FILMS * 100;

/**
 * What the town's screens of light and the gates' signs show (`landmarks.ts` says where they are): one mesh, one
 * picture. A film moves slowly in while it stands and gives way to the next from one side to the other.
 */
export class Visions {
  readonly mesh: THREE.Mesh | null = null;
  private readonly clock = uniform(0);
  private readonly material: MeshStandardNodeMaterial | null = null;

  constructor(marks: Landmarks, map: THREE.Texture) {
    if (!marks.screens.length && !marks.gates.length) return;
    const pos: number[] = [], nor: number[] = [], at: number[] = [], cell: number[] = [], index: number[] = [];
    /** a picture w × h round (x, y, z), looking along n; `c`: 0 a film / 1 a sign, which one, its width, its height; `turned`: it stands on end */
    const face = (x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, c: [number, number, number, number], turned = false) => {
      const o = pos.length / 3, rx = nz, rz = -nx;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(x + rx * w * (u - 0.5), y + h * (v - 0.5), z + rz * w * (u - 0.5)), nor.push(nx, 0, nz), cell.push(...c);
        // (what stands on end is drawn lying, its head to the left)
        turned ? at.push(1 - v, u) : at.push(u, v);
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    for (const s of marks.screens) face(s.x + s.nx * (SCREEN_OUT + 0.01), s.y, s.z + s.nz * (SCREEN_OUT + 0.01), s.nx, s.nz, s.w, s.h, [0, s.film, s.w, s.h]);
    for (const g of marks.gates) for (const o of [-1, 1]) {
      const d = GATE.deep / 2 + 0.012, wide = 2 * (g.half - GATE.post / 2 - 0.1), p = GATE.post / 2 + 0.145;
      face(g.x + g.nx * o * d, g.y + GATE.clear + GATE.sign / 2, g.z + g.nz * o * d, g.nx * o, g.nz * o, wide - 0.16, GATE.sign - 0.22, [1, g.sign, wide - 0.16, GATE.sign - 0.22]);
      for (const e of [-1, 1]) face(g.x + g.nz * e * g.half + g.nx * o * p, g.y + GATE.box.foot + GATE.box.h / 2, g.z - g.nx * e * g.half + g.nz * o * p, g.nx * o, g.nz * o, GATE.box.w, GATE.box.h - 0.06, [1, g.post, GATE.box.h - 0.06, GATE.box.w], true);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2));
    geometry.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 4));
    geometry.setIndex(index);

    const c: N = attribute('cell', 'vec4'), q: N = uv(), sign: N = c.x, turn: N = this.clock.div(EACH).add(sign.oneMinus().mul(c.y.mul(0.31))).toVar(), k: N = floor(turn).add(c.y), f: N = fract(turn).toVar();
    // (a cell keeps its shape: what of it does not fit the screen is cut off on both sides)
    const fit = (cw: number, ch: number): N => {
      const own = (cw * 2048) / (ch * 1024), shape: N = c.z.div(c.w).div(own);
      return vec2(min(shape, 1), min(float(1).div(shape), 1));
    };
    const film = (n: N, near: N): N => {
      const p: N = q.sub(0.5).mul(fit(FILM_CELL.w, FILM_CELL.h)).mul(float(1).sub(near.mul(0.07))).add(0.5), i: N = mod(n, FILMS);
      return texture(map, vec2(mod(i, 3).add(clamp(p.x, 0.004, 0.996)).mul(FILM_CELL.w), float(1).sub(floor(i.div(3)).add(float(1).sub(clamp(p.y, 0.006, 0.994))).mul(FILM_CELL.h)))).rgb;
    };
    const p: N = q.sub(0.5).mul(max(fit(SIGN_CELL.w, SIGN_CELL.h), 0)).add(0.5);
    const name: N = texture(map, vec2(mod(c.y, 3).add(clamp(p.x, 0.004, 0.996)).mul(SIGN_CELL.w), float(1 - SIGN_CELL.top).sub(floor(c.y.div(3)).add(float(1).sub(clamp(p.y, 0.02, 0.98))).mul(SIGN_CELL.h)))).rgb;
    const wipe: N = smoothstep(0, 0.12, float(f).sub(0.9).mul(11.2).sub(q.x)), shown: N = mix(film(k, f), film(k.add(1), float(0)), clamp(wipe, 0, 1));
    // the screen's cabinets, a metre each: no two are equally bright; between them a hair of black
    const box: N = q.mul(c.zw).div(0.96), own: N = fract(floor(box.x).mul(0.754877).add(floor(box.y).mul(0.569840))).mul(0.05).add(0.95);
    const lit: N = mix(shown.mul(own).mul(FACADE.vision), name.mul(FACADE.sign), step(0.5, sign));
    const mat = new MeshStandardNodeMaterial();
    mat.name = 'city-visions';
    mat.colorNode = vec4(vec3(0.02, 0.02, 0.022), 1);
    mat.roughnessNode = float(0.45);
    mat.metalnessNode = float(0);
    mat.emissiveNode = lit;
    this.material = mat;
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = 'city-visions';
    mesh.matrixAutoUpdate = false;
    this.mesh = mesh;
    this.update(Date.now() / 1000);
  }

  /** `time`: seconds, the same for everybody */
  update(time: number) {
    this.clock.value = time % ROUND;
  }
  dispose() {
    this.mesh?.geometry.dispose();
    this.material?.dispose();
  }
}
