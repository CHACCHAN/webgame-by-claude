import * as THREE from 'three';
import type { Controller } from './format';
import { light, walk } from './signals';

export const SIGNALS_ACROSS = 64, SIGNALS_ROWS = 32;
/** what a texel's bytes say: the lamp of phase 0 and 1 (0 green, 1 yellow, 2 red), the people's beside them (0 walk, 2 stop, 3 dark) */
const LAMPS = { green: 0, yellow: 1, red: 2 } as const;

/** the signals' states (`signals.ts`) as a small texture for the shader, a texel per controller */
export class SignalLamps {
  readonly data = new Uint8Array(SIGNALS_ACROSS * SIGNALS_ROWS * 4);
  readonly texture: THREE.DataTexture;
  private last = -1;

  constructor(private readonly controllers: readonly Controller[]) {
    const t = (this.texture = new THREE.DataTexture(this.data, SIGNALS_ACROSS, SIGNALS_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
  }

  /** `t`: s on the shared clock */
  update(t: number) {
    // (four looks a second: the pedestrians' lamps blink at two a second)
    const tick = Math.floor(t * 4);
    if (tick === this.last) return;
    this.last = tick;
    let changed = false;
    const n = Math.min(this.controllers.length, SIGNALS_ACROSS * SIGNALS_ROWS), d = this.data, blink = (tick & 1) * 3;
    for (let i = 1; i < n; i++) for (const p of [0, 1] as const) {
      const c = this.controllers[i], v = LAMPS[light(c, p, t)], w = walk(c, p, t), shown = w === 'walk' ? 0 : w === 'blink' ? blink : 2;
      if (d[4 * i + p] !== v) (d[4 * i + p] = v), (changed = true);
      if (d[4 * i + 2 + p] !== shown) (d[4 * i + 2 + p] = shown), (changed = true);
    }
    if (changed) this.texture.needsUpdate = true;
  }
}
