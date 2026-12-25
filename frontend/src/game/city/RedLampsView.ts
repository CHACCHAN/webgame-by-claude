import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, clamp, exp, float, fract, instancedBufferAttribute, max, mix, modelViewMatrix, smoothstep, step, uniform, uv, vec3, vec4 } from 'three/tsl';
import { ownBuffers } from '../render/threeFixes';
import { TOWER } from './cladding';
import { BOX, type FarField } from './far';
import { PER, SHEET, TILE } from './format';
import { RED } from './redlamps';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** how many there can be (the ward has 170 houses over 60 m; `cityRedLamps` counts them), s between two flashes (medium red lamps: 20 to 60 a minute) */
export const MOST = 2048, ROUND = 2.4;
/** the glare's width: metres where that lies between the two limits, pixels of a 1080-line screen */
const HALO = 1.5, LEAST = 3.6, WIDEST = 9, GAIN = 3;

/**
 * The red lamps on the town's high houses (`redlamps.ts` says where): one draw call of points that keep their size on
 * the screen, as `render/beacons.ts` draws a turbine's. Near and in the sheets of bare bodies they sit where the workers
 * measured them; on what is only a box of the skyline, at the box's corners.
 */
export class RedLamps {
  readonly sprite: THREE.Sprite;
  private readonly level = uniform(0);
  private readonly clock = uniform(0);
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * RED), RED);
  private shown = '';
  count = 0;

  constructor(private readonly field: FarField) {
    this.at.setUsage(THREE.StaticDrawUsage);
    const at: N = instancedBufferAttribute(this.at, 'vec4'), mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    mat.name = 'city-red-lamps';
    const p: N = at.xyz.add((cameraPosition as N).sub(at.xyz).normalize().mul(0.5)), dist: N = (modelViewMatrix as N).mul(vec4(p, 1)).z.negate(), projY: N = (cameraProjectionMatrix as N)[1][1];
    mat.positionNode = p;
    mat.sizeAttenuation = false;
    mat.scaleNode = clamp(projY.mul(HALO * 540).div(max(dist, 1)), LEAST, WIDEST).div(1080).mul(2).div(projY);
    const d: N = uv().sub(0.5).length().mul(2), shape: N = exp(d.mul(d).mul(-5.5)).mul(d.oneMinus().saturate());
    const turn: N = fract(this.clock.add(at.w)), flash: N = smoothstep(0, 0.2, turn).mul(smoothstep(0.72, 0.4, turn)).mul(0.94).add(0.06);
    const fade: N = exp(dist.mul(mix(float(-0.0007), float(-0.0003), step(0, at.w)))).mul(0.85).add(0.15);
    mat.colorNode = vec3(...new THREE.Color('#ff1a0a').toArray()).mul(shape).mul(mix(float(0.6), flash, step(0, at.w))).mul(this.level).mul(GAIN).mul(fade);
    const sprite = (this.sprite = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial));
    sprite.name = 'city-red-lamps';
    sprite.frustumCulled = false;
    sprite.count = 1;
    ownBuffers(sprite, at);
  }

  /** the sheets that stand, with their lamps (m from the sheet's corner) and which of their tiles there are */
  show(sheets: Map<string, { name: string; tiles: number; reds: Float32Array }>) {
    let key = '';
    for (const s of sheets.keys()) key += s + ' ';
    if (key === this.shown && this.count) return;
    this.shown = key;
    const out = this.at.array as Float32Array, there = new Map<string, number>();
    let n = 0;
    const put = (x: number, y: number, z: number, when: number) => {
      if (n < MOST) out.set([x, y, z, when], RED * n++);
    };
    for (const { name, tiles, reds } of sheets.values()) {
      const [i, j] = name.split('_').map(Number);
      there.set(name, tiles);
      for (let k = 0; k < reds.length; k += RED) put(reds[k] + i * SHEET, reds[k + 1], reds[k + 2] + j * SHEET, reds[k + 3]);
    }
    const { boxes: b } = this.field;
    for (let k = 0; k < b.length; k += BOX) {
      const [x, z, w, d, a, foot, H] = b.subarray(k, k + BOX);
      if (H <= TOWER) continue;
      const i = Math.floor(x / TILE), j = Math.floor(z / TILE), si = Math.floor(i / PER), sj = Math.floor(j / PER);
      if (((there.get(`${si}_${sj}`) ?? 0) >> ((j - sj * PER) * PER + i - si * PER)) & 1) continue;
      const c = Math.cos(a), s = Math.sin(a), when = H >= 150 ? (k * 0.6180339) % 1 : -1;
      for (const [u, v] of [[-w, -d], [w, -d], [w, d], [-w, d]]) put(x + u * c + v * s, foot + H + 1, z - u * s + v * c, when);
    }
    this.count = n;
    this.sprite.count = Math.max(1, n);
    if (!n) out.fill(0, 0, RED), (out[1] = -1e4);
    this.at.clearUpdateRanges(), this.at.addUpdateRange(0, Math.max(1, n) * RED), (this.at.needsUpdate = true);
  }
  /** `time`: s, everybody's */
  update(time: number) {
    this.clock.value = (time / ROUND) % 1;
  }
  dress(lampsOn: number) {
    this.level.value = lampsOn;
  }
  dispose() {
    (this.sprite.material as THREE.Material).dispose();
  }
}
