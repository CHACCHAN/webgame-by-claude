import { abs, clamp, float, floor, int, ivec2, mix, smoothstep, textureLoad, vec2 } from 'three/tsl';
import { LAMP_TILE as TILE, LAMP_ACROSS as ACROSS, LAMP_ROW } from './lightAtlas';
import { LAMP_REACH, type LampField } from './lampField';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Fraction shadowed by fixed objects. `to` points from the surface to the
 * lowered fixture, opposite to the projection in lampDepth. Clamp the
 * four depth comparisons to the tile even when grazing its horizon. */
export function lampOcclusion(light: LampField, to: N, d: N, id: N) {
  const slot: N = float(id).sub(1).toVar();
  const tile: N = floor(slot.div(4));
  const channel: N = int(slot.sub(tile.mul(4)));
  const first: N = vec2(tile.mod(ACROSS), floor(tile.div(ACROSS))).mul(TILE).add(vec2(0, LAMP_ROW));
  const span: N = abs(to.x).add(abs(to.z)).add(abs(to.y)).max(0.01);
  const square: N = vec2(to.x.add(to.z).negate(), to.x.sub(to.z)).div(span);
  const local: N = clamp(square.mul(TILE / 2).add((TILE - 1) / 2), 0, TILE - 1.001).toVar();
  const corner: N = floor(local).toVar(), f: N = local.sub(corner);
  const at: N = ivec2(first.add(corner));
  // Half a depth step is 8 cm. Angular uncertainty grows with distance.
  const bias: N = d.mul(0.017).add(0.12);
  const penumbra: N = bias.mul(1.75);
  const tap = (x: number, y: number) => {
    // (each picked out as it is read: four times four numbers waiting for it were the fullest place of the road's shader)
    const value: N = (textureLoad(light.atlas.texture, at.add(ivec2(x, y))) as N).element(channel).toVar();
    return smoothstep(bias, penumbra, d.sub(value.mul(LAMP_REACH))).toVar();
  };
  const mask = mix(mix(tap(0, 0), tap(1, 0), f.x), mix(tap(0, 1), tap(1, 1), f.x), f.y);
  return mask.mul(smoothstep(0.2, 1, to.y));
}
