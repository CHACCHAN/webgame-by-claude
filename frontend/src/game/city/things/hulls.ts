// What the streets' loose things are to the physics (`Shoves.ts`): the hull of the outermost corners of a thing's
// coarsest shape, and the blade a vehicle pushes before it. Plain numbers, no DOM.
import { ACROSS, FLAG, LEVELS, PIECE, type Shapes } from './shapes';

/** the directions an outline is asked for: eight round about, level and aslant up and down, straight up, straight down */
const WAYS: readonly (readonly [number, number, number])[] = [
  ...[0, 1, -1].flatMap((y) => Array.from({ length: 8 }, (_, k) => [Math.sin((k * Math.PI) / 4), y, Math.cos((k * Math.PI) / 4)] as const)), [0, 1, 0], [0, -1, 0],
];
/** what is left of a leaf's distance from the middle: it gives way; and of everything's, so that things that stand side by side do not touch */
const LEAF = 0.7, SLACK = 0.97;
const is = (flags: number, bit: number) => (flags >> bit) & 1;

/** A thing's hull at size 1: x, y, z of its corners. A banner's cloth is left out; a net is nothing else. */
export function hullOf(shapes: Shapes, kind: number, look: number): Float32Array {
  const { table, width } = shapes, best = WAYS.map(() => -Infinity), at = WAYS.map(() => [0, 0, 0]), { solid, thin } = shapes.of[kind][look][LEVELS - 1], net = !solid.length;
  for (const piece of net ? thin : solid) for (let k = 0; k < 3 * PIECE; k++) {
    const o = 4 * (Math.floor(piece / ACROSS) * width + (piece % ACROSS) * 6 * PIECE + 2 * k), flags = Math.floor(table[o + 7]);
    if (!net && is(flags, FLAG.cloth)) continue;
    const s = is(flags, FLAG.leaf) ? LEAF : 1, x = table[o] * s, y = table[o + 1], z = table[o + 2] * s;
    WAYS.forEach(([a, b, c], i) => {
      const d = a * x + b * y + c * z;
      if (d > best[i] + 1e-5) (best[i] = d), (at[i] = [x, y, z]);
    });
  }
  const own = at.filter((p, i) => at.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.004) === i);
  return Float32Array.from(own.flatMap(([x, y, z]) => [x * SLACK, y * SLACK, z * SLACK]));
}

/** m a vehicle's blade reaches down below its body: into the ground, so that nothing gets under it */
const DOWN = 0.45;
/**
 * The blade of a vehicle whose body is a box of these half sides (m, about its middle): rounded towards its corners as
 * a nose is, so that what it meets is turned aside and not ploughed up; its foremost line at half its height, where a
 * bumper is, so that what is taller falls over it and what is lower is shoved along.
 */
export function bladeOf(w: number, h: number, l: number): Float32Array {
  const out: number[] = [], back = Math.min(0.42, 0.5 * w), nose = Math.min(0.09, 0.12 * w), ring = (y: number, less: number, slim: number) => {
    for (const s of [1, -1]) for (const [x, z] of [[1, l - back], [0.62, l - nose], [0, l]] as const) for (const m of x ? [1, -1] : [1]) out.push(m * x * (w - slim), y, s * (z - less));
  };
  ring(-h - DOWN, Math.min(0.2, 0.1 * l), 0.03), ring(-0.1 * h, 0, 0), ring(h, Math.min(0.15, 0.08 * l), 0.04);
  return Float32Array.from(out);
}
