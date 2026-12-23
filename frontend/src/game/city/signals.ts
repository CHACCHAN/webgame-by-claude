import * as THREE from 'three';
import type { Controller } from './format';

/**
 * The ward's traffic signals. Every junction has a controller; what it shows follows from the wall clock alone, so
 * everybody online sees the same light at the same moment, and the traffic, the lamps and the pedestrians' signals
 * all ask here. Phase 0 is the bigger street's, phase 1 the one across.
 */
export const LIGHT = { green: 0, amber: 1, red: 2 } as const;
/** s: amber, then everything red, before the other phase gets its green */
const AMBER = 3, CLEAR = 2;

/** what a phase shows at a moment (s): the lamp, and how long it still shows it */
export function signalAt(c: Controller, phase: number, t: number): { light: number; left: number } {
  const at = (((t + c.offset) % c.cycle) + c.cycle) % c.cycle, first = c.cycle * c.split;
  const [from, to] = phase === 0 ? [0, first] : [first, c.cycle], u = at < from ? at + c.cycle - from : at - from, L = to - from;
  if (u < L - AMBER - CLEAR) return { light: LIGHT.green, left: L - AMBER - CLEAR - u };
  if (u < L - CLEAR) return { light: LIGHT.amber, left: L - CLEAR - u };
  return { light: LIGHT.red, left: c.cycle - u };
}
/** the pedestrians' lamp beside a phase: 0 walk, 1 blinking, 2 stand */
export function walkAt(c: Controller, phase: number, t: number) {
  const { light, left } = signalAt(c, phase, t);
  return light !== LIGHT.green || left < 3 ? 2 : left < 9 ? 1 : 0;
}

export const SIGNALS_ACROSS = 64, SIGNALS_ROWS = 32;

/** the lamps' states as a small texture for the shader: a texel per controller: lamp of phase 0, of phase 1, walk 0, walk 1 */
export class SignalLamps {
  readonly data = new Uint8Array(SIGNALS_ACROSS * SIGNALS_ROWS * 4);
  readonly texture: THREE.DataTexture;
  private last = -1;

  constructor(private controllers: readonly Controller[]) {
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
    for (let i = 1; i < n; i++) {
      const c = this.controllers[i];
      for (let p = 0; p < 2; p++) {
        const v = signalAt(c, p, t).light, w = walkAt(c, p, t), shown = w === 1 ? blink : w;
        if (d[4 * i + p] !== v) (d[4 * i + p] = v), (changed = true);
        if (d[4 * i + 2 + p] !== shown) (d[4 * i + 2 + p] = shown), (changed = true);
      }
    }
    if (changed) this.texture.needsUpdate = true;
  }
}
