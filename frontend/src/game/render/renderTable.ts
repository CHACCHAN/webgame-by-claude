import { Vector4 } from 'three';
import { int, renderGroup, uniformArray } from 'three/tsl';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * One uniform buffer for all the small tables that every object's shader reads alike: lamps, boxes that throw shade, towns,
 * kinds of wall. three.js binds each `uniformArray` as a buffer of its own, and a fragment shader may have twelve of them on any
 * machine (`maxUniformBuffersPerShaderStage`; no card offers more): with a thirteenth the thing is not drawn at all, and only a line
 * on the console says so. The town's walls had eleven before the light, the claddings and the mirrors of 12-25 came.
 *
 * `renderTable(rows)` is what `uniformArray(rows, 'vec4').setGroup(renderGroup)` was: the caller keeps his `Vector4`s and writes into
 * them, they are sent before each picture, `element(i)` reads one. For tables made once for the page (at the top of a module):
 * a place in the buffer is never given back. One that is made anew with a world takes a `name`: it gets the place it had before. What is made with a world, or holds hundreds of rows, keeps a buffer of its own or
 * goes into a texture.
 */
export const ROWS = 1024; // (16 kB, what WebGL 2 promises a block)
const nothing = new Vector4(0, 0, 0, 0);
const rows: Vector4[] = Array.from({ length: ROWS }, () => nothing);
const all: N = (uniformArray(rows, 'vec4') as N).setName('renderTable').setGroup(renderGroup);
let used = 0;
/** where the tables with a name lie, and how many rows each has room for */
const named = new Map<string, { first: number; room: number }>();

export function renderTable(mine: readonly Vector4[], name?: string): { element(i: N): N; array: readonly Vector4[] } {
  const place = name === undefined ? undefined : named.get(name), again = place && place.room >= mine.length;
  if (!again && used + mine.length > ROWS) {
    console.warn(`renderTable: no room for ${mine.length} rows more, they get a buffer of their own`);
    return (uniformArray(mine as Vector4[], 'vec4') as N).setGroup(renderGroup); // (it has its rows as `array` too)
  }
  const first = again ? place.first : used;
  mine.forEach((row, i) => (rows[first + i] = row));
  if (!again) used += mine.length;
  if (name !== undefined && !again) named.set(name, { first, room: mine.length });
  return { array: mine, element: (i: N): N => all.element(typeof i === 'number' ? int(first + i) : int(i).add(first)) };
}
