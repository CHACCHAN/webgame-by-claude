import { abs, cos, float, floor, fract, max, mix, sin, smoothstep, step, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from './tslNoise';

/**
 * Fallen leaves on a road, drawn by the shader of what they lie on: single leaves of 5–7 cm in cells of 13 cm, two
 * sheets of them, each with its own place, turn, size and brown. A road under trees has them along its edge, where the
 * wheels' wind leaves them, and here and there one on the lane; a road without any was swept the same morning.
 * Further away than a leaf is a pixel or two wide they are only their share of the ground's colour.
 */
export const LITTER = uniform(1);

const CELL = 0.13;
/** the share of a sheet its leaves cover, one in every cell */
const FULL = 0.05;

/** four numbers 0 … 1 for a cell */
export const numbers = (cell: Vec2): Vec4 => {
  const p = fract(vec4(cell.x, cell.y, cell.x, cell.y).mul(vec4(0.1031, 0.103, 0.0973, 0.1099)));
  const q = p.add(p.dot(p.wzxy.add(33.33)));
  return fract(vec4(q.x.add(q.y), q.x.add(q.z), q.y.add(q.z), q.z.add(q.w)).mul(q.zywx)) as unknown as Vec4;
};

/**
 * `at`: metres on the surface; `amount`: 0 … 1, the share of cells with a leaf; `pixel`: metres of a pixel there.
 * Gives how much of the pixel a leaf covers, and its colour.
 */
export function litter(at: Vec2, amount: Float, pixel: Float): { cover: Float; colour: Vec3 } {
  const soft = max(pixel.mul(0.7), 0.0012);
  const sheet = (shift: number) => {
    const g = at.div(CELL).add(shift), id = floor(g);
    const n = numbers(id.add(shift * 37 + 5) as Vec2);
    const d = fract(g).sub(0.5).sub(n.xy.sub(0.5).mul(0.42)).mul(CELL);
    const a = n.z.mul(6.2832), c = cos(a), s = sin(a);
    const u = d.x.mul(c).add(d.y.mul(s)), v = d.y.mul(c).sub(d.x.mul(s));
    const long = n.x.mul(0.009).add(0.026), wide = long.mul(n.y.mul(0.18).add(0.36));
    // a blade pointed at both ends, a little curled: its rib is a line, one half lies in the other's shade
    const inside = wide.mul(float(1).sub(u.div(long).pow(2))).sub(abs(v.add(u.mul(u).mul(5))));
    const cover = smoothstep(soft.negate(), soft, inside).mul(step(n.w, amount)) as Float;
    const hue = fract(n.z.mul(7.7));
    const tint = mix(mix(vec3(0.085, 0.043, 0.02), vec3(0.17, 0.086, 0.032), hue), vec3(0.3, 0.19, 0.055), step(0.82, hue));
    return { cover, colour: tint.mul(smoothstep(-0.004, 0.004, v).mul(0.35).add(0.75)).mul(smoothstep(0.0008, 0.002, abs(v)).mul(0.25).add(0.75)) as unknown as Vec3 };
  };
  const under = sheet(0), above = sheet(0.5);
  const far = smoothstep(0.014, 0.034, pixel);
  const cover = mix(max(under.cover, above.cover), amount.mul(FULL * 2), far).mul(LITTER) as Float;
  const colour = mix(mix(under.colour, above.colour, above.cover), vec3(0.14, 0.075, 0.03), far) as unknown as Vec3;
  return { cover, colour };
}

/** `pixel` for `litter` from the surface's metres */
export const footprint = (at: Vec2): Float => {
  const x = at.dFdx(), y = at.dFdy();
  return max(vec2(x.x, y.x).length(), vec2(x.y, y.y).length()) as unknown as Float;
};
